import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import { CrossCover } from './Cover';
import { Button, Icon, IconButton, Segmented } from './ui';
import { WavePlayer } from './WaveSeek';
import { AudioPanel } from './AudioPanel';
import { LoadingIndicator } from './Fluent';
import { SeekBar, TransportControls } from './PlayerControls';
import { QueuePanel } from './QueuePanel';
import { WindowControls } from './TitleBar';
import { useCurrent, useStore } from '../lib/store';
import { engine } from '../lib/audio';
import { fetchLyricsOnline, readLyrics, writeTextFile, type OnlineLyrics } from '../lib/tauri';
import { activeLine, parseLyrics, type Lyrics } from '../lib/lrc';
import { EMPHASIZED, flipTransform, playClose, playOpen, prefersReducedMotion, type MorphTargets } from '../lib/morph';
import type { VizStyle } from '../lib/types';
import { CoverBackdrop } from './CoverBackdrop';

/** Spectrum -> 0..1 level for band i of n (log-ish spread so the bass does not hog the whole width) */
const band = (spec: Uint8Array, i: number, n: number) => spec[Math.min(spec.length - 1, Math.floor(Math.pow(i / n, 1.35) * spec.length * 0.8))] / 255;

const toRgb = (v: string): [number, number, number] => {
  const p = v.trim().split(/\s+/).map(Number);
  return p.length === 3 && p.every((x) => Number.isFinite(x)) ? [p[0], p[1], p[2]] : [96, 165, 250];
};

/**
 * Full-screen visualizer. Four looks, chosen in Settings (and shared by one drawing loop):
 *  - capsules: round glass pills mirrored around a centre line
 *  - wave: two soft glossy curves rising from a baseline
 *  - aurora: translucent ribbons of light that sway with bass, mids and treble
 *  - bubbles: glass bubbles that rise faster and bigger the louder it gets
 *  - dots: a grid of round lights, lit from the bottom like an old equalizer
 *  - bars: classic spectrum bars with peak caps and a reflection
 * Drawn at 30 fps, and not at all while hidden, while the columns are being resized, or once everything has settled at rest.
 */
export function Visualizer({ dprCap = 2 }: { dprCap?: number } = {}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    const M = 80;
    const vals = new Float32Array(M);
    const slow = new Float32Array(M);
    const sm = new Float32Array(M);
    const peaks = new Float32Array(M);
    const fall = new Float32Array(M);
    let raf = 0;
    let phase = 0;
    let last = 0;
    let style: VizStyle = 'capsules';
    let colA: [number, number, number] = [96, 165, 250];
    let colB: [number, number, number] = [96, 165, 250];
    let colAt = -1e9;
    let settled = false; // paused and fully at rest: the last frame stays on screen and nothing is redrawn
    const mix = (a: number[], b: number[], t: number) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
    const IDLE = 0.03;
    const sizes: Record<VizStyle, number> = { bars: 56, wave: 48, capsules: 26, aurora: 24, bubbles: 12, dots: 30 };
    type Bub = { x: number; y: number; r: number; vy: number; sw: number; ph: number; life: number };
    let bubs: Bub[] = [];

    /** Smooth curve through the points (quadratic segments through the midpoints) */
    const trace = (xs: number[], ys: number[], move: boolean) => {
      if (move) ctx.moveTo(xs[0], ys[0]); else ctx.lineTo(xs[0], ys[0]);
      for (let i = 1; i < xs.length - 1; i++) ctx.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2);
      ctx.lineTo(xs[xs.length - 1], ys[ys.length - 1]);
    };

    const drawBars = (w: number, h: number, n: number) => {
      const gap = Math.max(3, Math.round(w * 0.006));
      const bw = (w - gap * (n - 1)) / n;
      const base = h * 0.76;
      const maxH = base - 12;
      const refl = Math.min(h - base - 6, maxH * 0.42);
      for (let i = 0; i < n; i++) {
        if (vals[i] >= peaks[i]) { peaks[i] = vals[i]; fall[i] = 0; }
        else { fall[i] += 0.0012; peaks[i] = Math.max(vals[i], peaks[i] - fall[i]); }
      }
      ctx.fillStyle = `rgba(${colA.join(',')},0.25)`;
      ctx.fillRect(0, base + 1, w, 1);
      for (let i = 0; i < n; i++) {
        const x = i * (bw + gap);
        const v = vals[i];
        const bh = Math.max(4, v * maxH);
        const col = mix(colA, colB, i / (n - 1)).join(',');
        const g = ctx.createLinearGradient(0, base - bh, 0, base);
        g.addColorStop(0, `rgba(${col},1)`);
        g.addColorStop(1, `rgba(${col},${0.45 + v * 0.3})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x, base - bh, bw, bh, [bw / 2, bw / 2, 2, 2]);
        ctx.fill();
        const py = base - Math.max(bh, peaks[i] * maxH) - 7;
        ctx.fillStyle = `rgba(${col},0.9)`;
        ctx.beginPath();
        ctx.roundRect(x, py, bw, 3, 1.5);
        ctx.fill();
        if (refl > 8) {
          const rh = Math.min(refl, bh * 0.42);
          const rg = ctx.createLinearGradient(0, base + 3, 0, base + 3 + rh);
          rg.addColorStop(0, `rgba(${col},0.3)`);
          rg.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.roundRect(x, base + 3, bw, rh, [2, 2, bw / 2, bw / 2]);
          ctx.fill();
        }
      }
    };

    const drawCapsules = (w: number, h: number, n: number) => {
      const gap = Math.max(6, Math.round(w * 0.012));
      const bw = Math.min(34, (w * 0.92 - gap * (n - 1)) / n);
      const x0 = (w - (n * bw + (n - 1) * gap)) / 2;
      const cy = h / 2;
      const maxH = h * 0.86;
      for (let i = 0; i < n; i++) {
        // the middle ones are the loudest, so the row reads as one soft hill
        const v = vals[i];
        const hh = Math.max(bw, v * maxH);
        const x = x0 + i * (bw + gap);
        const y = cy - hh / 2;
        const col = mix(colA, colB, i / (n - 1)).join(',');
        const g = ctx.createLinearGradient(0, y, 0, y + hh);
        g.addColorStop(0, `rgba(${col},0.78)`);
        g.addColorStop(1, `rgba(${col},0.34)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x, y, bw, hh, bw / 2);
        ctx.fill();
        // glass rim and a thin gloss down the left side
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.stroke();
        if (hh > bw * 1.5) {
          ctx.fillStyle = 'rgba(255,255,255,0.32)';
          ctx.beginPath();
          ctx.roundRect(x + bw * 0.2, y + bw * 0.32, bw * 0.14, hh - bw * 0.64, bw * 0.07);
          ctx.fill();
        }
      }
    };

    const avg = (a: Float32Array, from: number, to: number) => {
      let s = 0, c = 0;
      for (let i = Math.floor(from); i < Math.floor(to); i++) { s += a[i]; c++; }
      return c ? s / c : 0;
    };

    /** Aurora: three translucent ribbons that sway with the bass, the mids and the treble, blended like light */
    const drawAurora = (w: number, h: number, n: number) => {
      const bands = [avg(vals, 0, n * 0.25), avg(vals, n * 0.25, n * 0.6), avg(vals, n * 0.6, n)];
      const defs = [
        { f: 1.1, sp: 0.8, th: 0.3, c: colA, a: 0.5 },
        { f: 1.7, sp: -1.1, th: 0.22, c: mix(colA, colB, 0.5), a: 0.42 },
        { f: 2.6, sp: 1.5, th: 0.16, c: colB, a: 0.4 },
      ];
      const cy = h * 0.5;
      const pts = 36;
      const xs = Array.from({ length: pts }, (_, i) => (i / (pts - 1)) * w);
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        const d = defs[k];
        const e = 0.1 + bands[k] * 0.95;
        const amp = h * 0.3 * e;
        const top: number[] = [];
        const bot: number[] = [];
        for (let i = 0; i < pts; i++) {
          const u = i / (pts - 1);
          const env = Math.pow(Math.sin(Math.PI * u), 0.8);
          const y = cy + (Math.sin(u * Math.PI * 2 * d.f + phase * d.sp) + 0.28 * Math.sin(u * Math.PI * 5 + phase * d.sp * 0.7)) * amp * env;
          const t = h * d.th * (0.3 + e) * env + 1.5;
          top.push(y - t);
          bot.push(y + t);
        }
        const col = d.c.join(',');
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, `rgba(${col},0)`);
        g.addColorStop(0.2, `rgba(${col},${d.a})`);
        g.addColorStop(0.8, `rgba(${col},${d.a})`);
        g.addColorStop(1, `rgba(${col},0)`);
        ctx.beginPath();
        trace(xs, top, true);
        trace([...xs].reverse(), [...bot].reverse(), false);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
        ctx.beginPath();
        trace(xs, top, true);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    /** Bubbles: glass bubbles rise from the bottom; the louder the music the more and the bigger (and the faster) they come */
    const drawBubbles = (w: number, h: number, n: number, playing: boolean) => {
      const e = avg(vals, 0, n);
      const bass = avg(vals, 0, 3);
      if (playing && bubs.length < 42 && Math.random() < 0.05 + e * 0.9) {
        const r = 6 + Math.random() * 16 + bass * 26;
        bubs.push({ x: Math.random() * w, y: h + r, r, vy: 0.7 + Math.random() * 1.3, sw: 8 + Math.random() * 22, ph: Math.random() * 6.28, life: 0 });
      }
      for (const b of bubs) { b.y -= b.vy * (1 + e * 2.2) * 1.6; b.life++; }
      bubs = bubs.filter((b) => b.y > -b.r * 2);
      const col = colA.join(',');
      for (const b of bubs) {
        const x = b.x + Math.sin(b.ph + b.y * 0.012) * b.sw;
        const a = Math.min(1, b.life / 15) * Math.min(1, (b.y + b.r) / (h * 0.25));
        const g = ctx.createRadialGradient(x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.1, x, b.y, b.r);
        g.addColorStop(0, `rgba(255,255,255,${0.32 * a})`);
        g.addColorStop(0.6, `rgba(${col},${0.1 * a})`);
        g.addColorStop(1, `rgba(${col},${0.3 * a})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = `rgba(255,255,255,${0.5 * a})`;
        ctx.stroke();
        ctx.fillStyle = `rgba(255,255,255,${0.55 * a})`;
        ctx.beginPath();
        ctx.ellipse(x - b.r * 0.34, b.y - b.r * 0.4, b.r * 0.2, b.r * 0.12, -0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    /** Dots: a grid of round glass lights, lit from the bottom like an old equalizer, with a falling peak dot */
    const drawDots = (w: number, h: number, n: number) => {
      const rows = 12;
      const cw = Math.min(w / n, 44);
      const x0 = (w - cw * n) / 2;
      const ch = Math.min((h * 0.86) / rows, cw * 1.05);
      const y0 = (h - ch * rows) / 2;
      const rad = Math.min(cw, ch) * 0.36;
      for (let i = 0; i < n; i++) {
        if (vals[i] >= peaks[i]) { peaks[i] = vals[i]; fall[i] = 0; }
        else { fall[i] += 0.0012; peaks[i] = Math.max(vals[i], peaks[i] - fall[i]); }
      }
      // the dark (unlit) dots are one path
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const lit = Math.round(vals[i] * rows);
        for (let r = lit; r < rows; r++) {
          const cx = x0 + (i + 0.5) * cw, cy = y0 + (rows - r - 0.5) * ch;
          ctx.moveTo(cx + rad, cy);
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        }
      }
      ctx.fill();
      for (let i = 0; i < n; i++) {
        const lit = Math.round(vals[i] * rows);
        const col = mix(colA, colB, i / (n - 1)).join(',');
        const cx = x0 + (i + 0.5) * cw;
        if (lit > 0) {
          ctx.fillStyle = `rgba(${col},0.88)`;
          ctx.strokeStyle = 'rgba(255,255,255,0.4)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let r = 0; r < lit; r++) {
            const cy = y0 + (rows - r - 0.5) * ch;
            ctx.moveTo(cx + rad, cy);
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
        }
        const pr = Math.min(rows - 1, Math.round(peaks[i] * rows));
        if (pr > lit) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(cx, y0 + (rows - pr - 0.5) * ch, rad * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const drawWave = (w: number, h: number, n: number) => {
      for (let i = 0; i < n; i++) sm[i] = (vals[Math.max(0, i - 1)] + vals[i] * 2 + vals[Math.min(n - 1, i + 1)]) / 4;
      const base = h * 0.72;
      const maxH = base - 14;
      const xs = Array.from({ length: n }, (_, i) => (i / (n - 1)) * w);
      // both ends sink exactly to the baseline so the shape closes cleanly
      const taper = Array.from({ length: n }, (_, i) => Math.pow(Math.sin((Math.PI * i) / (n - 1)), 0.6));
      const hue = ctx.createLinearGradient(0, 0, w, 0);
      hue.addColorStop(0, `rgb(${colA.join(',')})`);
      hue.addColorStop(1, `rgb(${colB.join(',')})`);
      const layer = (arr: Float32Array, amp: number, flip: boolean) => {
        const ys = xs.map((_, i) => {
          const hh = arr[i] * taper[i] * maxH * amp + 2 * taper[i];
          return flip ? base + hh : base - hh;
        });
        ctx.beginPath();
        ctx.moveTo(xs[0], base);
        trace(xs, ys, false);
        ctx.lineTo(xs[n - 1], base);
        ctx.closePath();
        return ys;
      };
      const refl = Math.min(h - base - 4, maxH * 0.4);
      if (refl > 10) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, base + 1, w, refl);
        ctx.clip();
        layer(sm, 1, true);
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = hue;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      layer(slow, 1.1, false);
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = hue;
      ctx.fill();
      ctx.globalAlpha = 1;
      const ys = layer(sm, 1, false);
      const body = ctx.createLinearGradient(0, base - maxH, 0, base);
      body.addColorStop(0, 'rgba(255,255,255,0.5)');
      body.addColorStop(0.55, 'rgba(255,255,255,0.08)');
      body.addColorStop(1, 'rgba(255,255,255,0.02)');
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = hue;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = body;
      ctx.fill();
      ctx.beginPath();
      trace(xs, ys, true);
      const rim = ctx.createLinearGradient(0, 0, w, 0);
      rim.addColorStop(0, 'rgba(255,255,255,0.15)');
      rim.addColorStop(0.5, 'rgba(255,255,255,0.85)');
      rim.addColorStop(1, 'rgba(255,255,255,0.15)');
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rim;
      ctx.stroke();
      ctx.fillStyle = `rgba(${colA.join(',')},0.3)`;
      ctx.fillRect(0, base, w, 1);
    };

    const draw = (now = 0) => {
      raf = requestAnimationFrame(draw);
      // nothing is drawn while the window is hidden or while the columns are being dragged (the canvas is only stretched meanwhile)
      if (document.hidden || document.documentElement.dataset.npDrag || now - last < 32) return;
      last = now;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = c.clientWidth, h = c.clientHeight;
      if (w < 10 || h < 10) return;
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; settled = false; }
      const want = useStore.getState().settings.npViz;
      if (want !== style) { style = want; settled = false; bubs = []; }
      if (now - colAt > 400) {
        const st = getComputedStyle(document.documentElement);
        const a = toRgb(st.getPropertyValue('--fl-primary'));
        if (a.join() !== colA.join()) settled = false;
        colA = a;
        colB = toRgb(st.getPropertyValue('--fl-tertiary'));
        colAt = now;
      }
      const spec = engine.getSpectrum();
      const playing = !engine.audio.paused;
      if (settled && !playing) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      phase += 0.05;
      const n = sizes[style];
      for (let i = 0; i < n; i++) {
        // without Web Audio data the picture idles with a soft motion so the screen is never frozen
        const target = spec ? band(spec, i, n) : playing ? 0.3 + 0.22 * Math.sin(phase + i * 0.35) + 0.12 * Math.sin(phase * 1.7 + i * 0.17) : IDLE;
        vals[i] += (target - vals[i]) * (target > vals[i] ? 0.55 : 0.15);
        slow[i] += (vals[i] - slow[i]) * 0.06;
      }
      let rest = !playing;
      if (rest) for (let i = 0; i < n; i++) if (Math.abs(vals[i] - IDLE) > 0.004 || Math.abs(slow[i] - IDLE) > 0.004) { rest = false; break; }
      if (style === 'bars') drawBars(w, h, n);
      else if (style === 'capsules') drawCapsules(w, h, n);
      else if (style === 'aurora') drawAurora(w, h, n);
      else if (style === 'bubbles') drawBubbles(w, h, n, playing);
      else if (style === 'dots') drawDots(w, h, n);
      else drawWave(w, h, n);
      if (style === 'bubbles' && bubs.length > 0) rest = false; // let the last bubbles float away
      settled = rest;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="w-full h-full" />;
}

/** − / + 0.1 s correction for the timing of the lyrics (saved per song) */
function OffsetControl({ id }: { id: string }) {
  const ms = useStore((s) => s.lyricOffsets[id] ?? 0);
  const setOffset = useStore((s) => s.setLyricOffset);
  const label = `${ms > 0 ? '+' : ''}${(ms / 1000).toFixed(1)}s`;
  return (
    <div className="inline-flex items-center gap-0.5 h-9 pl-3 pr-1 rounded-lg bg-ctl border border-card-stroke text-label-lg animate-fade-in">
      <Icon name="timer" size={18} className="text-on-surface-variant mr-1" />
      <IconButton icon="remove" size="sm" title={tr('lyricsEarlier')} onClick={() => setOffset(id, ms - 100)} />
      <span className="tabular-nums w-12 text-center" aria-live="polite">{label}</span>
      <IconButton icon="add" size="sm" title={tr('lyricsLater')} onClick={() => setOffset(id, ms + 100)} />
      <IconButton icon="restart" size="sm" title={tr('lyricsOffsetReset')} disabled={ms === 0} onClick={() => setOffset(id, 0)} />
    </div>
  );
}

/** Lyrics found online during this session (null = looked up, nothing found); `autoTried` stops automatic lookups from repeating */
const lyricsCache = new Map<string, OnlineLyrics | null>();
const autoTried = new Set<string>();

/** One lyric line. Memoised: while a song plays only the lines whose distance to the sung line changed are re-rendered.
 *  Only opacity and transform animate (both run on the GPU); a blur filter on every line was the cause of the choppy, washed-out look. */
const LyricLine = memo(function LyricLine({ text, synced, focus, dist, current, onClick, setRef }: { text: string; synced: boolean; focus: boolean; dist: number; current: boolean; onClick: () => void; setRef: (el: HTMLDivElement | null) => void }) {
  const style = focus ? { opacity: current ? 1 : Math.max(0.42, 0.8 - dist * 0.12), transform: current ? 'scale(1.08)' : 'scale(1)' } : undefined;
  return (
    <div
      ref={setRef} style={style} onClick={onClick}
      className={`py-2 origin-center will-change-transform transition-[opacity,transform,color] duration-slower ease-decel ${synced ? 'cursor-pointer text-title-lg hover:!opacity-100' : 'text-body-lg text-on-surface'} ${current ? 'text-primary font-semibold' : synced ? 'text-on-surface' : ''}`}
    >
      {text || '♪'}
    </div>
  );
});

function LyricsPane() {
  const t = useCurrent();
  const position = useStore((s) => s.position);
  const offsetMs = useStore((s) => (t ? s.lyricOffsets[t.id] ?? 0 : 0));
  const seek = useStore((s) => s.seek);
  const [lyrics, setLyrics] = useState<Lyrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState<{ raw: string; saved: boolean; source: string } | null>(null);
  const autoLyrics = useStore((s) => s.settings.autoLyrics);
  const [searching, setSearching] = useState(false);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const scroller = useRef<HTMLDivElement>(null);

  const show = (res: OnlineLyrics) => {
    const raw = res.synced.trim() ? res.synced : res.plain;
    const parsed = parseLyrics(raw);
    setLyrics(parsed);
    setOnline({ raw, saved: false, source: [res.artist, res.title].filter(Boolean).join(' – ') });
  };

  /** `silent` = started by the "find lyrics automatically" setting: no toast when nothing is found */
  const searchOnline = async (silent = false) => {
    if (!t || searching) return;
    const toast = useStore.getState().showToast;
    setSearching(true);
    try {
      const noArtist = t.artist === tr('unknownArtist');
      const res = await fetchLyricsOnline(t.title, noArtist ? '' : t.artist, t.album || '', t.duration);
      const raw = res ? (res.synced.trim() ? res.synced : res.plain) : '';
      if (res && raw.trim()) {
        lyricsCache.set(t.id, res);
        show(res);
      } else {
        lyricsCache.set(t.id, null);
        if (!silent) toast(tr('lyricsNotFoundOnline'), undefined, undefined, 'warning');
      }
    } catch (e) {
      // network / server problems are not "not found": offer to try again
      if (!silent) toast(tr('lyricsOnlineFailed', { e: String(e) }), tr('retry'), () => void searchOnline(false), 'error');
    } finally {
      setSearching(false);
    }
  };

  const saveLrc = async () => {
    if (!t || !online) return;
    const toast = useStore.getState().showToast;
    try {
      await writeTextFile(t.path.replace(/\.[^.\\/]+$/, '.lrc'), online.raw);
      setOnline({ ...online, saved: true });
    } catch (e) {
      toast(tr('lyricsSaveFailed', { e: String(e) }), undefined, undefined, 'error');
    }
  };

  useEffect(() => {
    if (!t) return;
    let alive = true;
    setLoading(true);
    setLyrics(null);
    setOnline(null);
    readLyrics(t.path)
      .then((raw) => alive && setLyrics(raw ? parseLyrics(raw) : null))
      .catch(() => alive && setLyrics(null))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [t?.id]);

  // no saved lyrics: show what was already found for this song, or look it up when the setting is on
  useEffect(() => {
    if (!t || loading || (lyrics && lyrics.lines.length)) return;
    const hit = lyricsCache.get(t.id);
    if (hit) show(hit);
    else if (autoLyrics && hit === undefined && !autoTried.has(t.id)) {
      autoTried.add(t.id);
      void searchOnline(true);
    }
     
  }, [t?.id, loading, lyrics, autoLyrics]);

  const active = useMemo(() => (lyrics?.synced ? activeLine(lyrics.lines, position + offsetMs / 1000) : -1), [lyrics, position, offsetMs]);
  useEffect(() => {
    // scroll only the lyrics box: scrollIntoView would also scroll the (overflow: hidden) page around it and push the whole screen up
    const box = scroller.current;
    const el = refs.current[active];
    if (active < 0 || !box || !el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    box.scrollTo({ top: box.scrollTop + (r.top - b.top) - b.height * 0.38 + r.height / 2, behavior: 'smooth' });
  }, [active]);

  if (loading) return <div className="h-full flex flex-col gap-3 items-center justify-center text-on-surface-variant"><LoadingIndicator size={40} />{tr('lyricsLoading')}</div>;
  if (!lyrics || !lyrics.lines.length)
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-on-surface-variant gap-2 px-10">
        <Icon name="lyrics" size={48} />
        <div className="text-title-md text-on-surface">{tr('noLyrics')}</div>
        <div className="text-body-md">{tr('noLyricsHelp')}</div>
        <Button variant="tonal" icon="cloud_download" className="mt-2" disabled={searching} onClick={() => void searchOnline(false)}>{searching ? tr('lyricsSearching') : tr('lyricsSearchOnline')}</Button>
        <div className="text-body-sm">{tr('lyricsOnlineNote')}</div>
      </div>
    );
  return (
    <div ref={scroller} className="h-full overflow-y-auto overflow-x-hidden overscroll-contain text-center [mask-image:linear-gradient(to_bottom,black_calc(100%-96px),transparent)]">
      {(online || (lyrics.synced && t)) && (
        <div className="sticky top-0 z-10 h-0">
          <div className="absolute top-2 inset-x-4 flex flex-wrap items-center justify-between gap-2">
            {lyrics.synced && t && <OffsetControl id={t.id} />}
            {online && (
              <div className="flex items-center gap-2 animate-fade-in">
                <span title={online.source} className="px-3 h-8 max-w-[180px] inline-flex items-center rounded-lg bg-ctl border border-card-stroke text-label-md text-on-surface-variant"><span className="truncate">{tr('lyricsFromOnline')}{online.source ? ` · ${online.source}` : ''}</span></span>
                {!online.saved && <Button variant="tonal" icon="save" onClick={saveLrc}>{tr('lyricsSaveLrc')}</Button>}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="px-8 pt-24 pb-[60vh]">
      {lyrics.lines.map((l, i) => (
        <LyricLine
          key={i} text={l.text} synced={lyrics.synced} focus={lyrics.synced && active >= 0}
          dist={lyrics.synced && active >= 0 ? Math.abs(i - active) : 0} current={i === active}
          onClick={() => lyrics.synced && seek(l.time)} setRef={(el) => (refs.current[i] = el)}
        />
      ))}
      </div>
    </div>
  );
}

export function NowPlaying({ open = true, onClosed }: { open?: boolean; onClosed?: () => void }) {
  const t = useCurrent();
  const rootRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const opening = useRef<{ cancel: () => void } | null>(null);
  const closing = useRef(false);

  const targets = (): MorphTargets | null => {
    const root = rootRef.current;
    if (!root) return null;
    return { root, cover: coverRef.current, items: [...root.querySelectorAll<HTMLElement>('[data-np]')] };
  };

  // opens: the player bar grows into this view (before the first paint, so there is no flash)
  useLayoutEffect(() => {
    const tg = targets();
    if (!tg || prefersReducedMotion()) return;
    opening.current = playOpen(tg);
    return () => opening.current?.cancel();
     
  }, []);

  // closes: the same movement backwards, then the parent unmounts the view
  useEffect(() => {
    if (open || closing.current) return;
    closing.current = true;
    const tg = targets();
    opening.current?.cancel();
    if (!tg || prefersReducedMotion()) { onClosed?.(); return; }
    void playClose(tg).then(() => onClosed?.());
     
  }, [open]);
  const liked = useStore((s) => (t ? !!s.liked[t.id] : false));
  // the side dock opens one panel at a time (lyrics or queue); the effect is a background layer that is switched on and off
  const [panel, setPanel] = useState<'lyrics' | 'queue' | 'eq' | null>(() => { const v = useStore.getState().settings.npTab; return v === 'lyrics' || v === 'queue' ? v : null; });
  const [viz, setViz] = useState(() => useStore.getState().settings.npTab === 'viz');
  const layout = useStore((s) => s.settings.npLayout);
  const pstyle = useStore((s) => s.settings.npPlayer);
  const [tab, setTab] = useState<'lyrics' | 'viz' | 'queue'>(() => { const v = useStore.getState().settings.npTab; return v === 'none' ? 'lyrics' : v; });
  const flatPanel = useStore((s) => s.settings.npPanel) === 'flat';
  const panelOp = useStore((s) => s.settings.npPanelOpacity);
  // when a panel opens or closes the cover and the controls glide to their new place (First-Last-Invert-Play, quick)
  const snap = useRef<{ cover: DOMRect | null; ctl: DOMRect | null } | null>(null);
  const withFlip = (fn: () => void) => {
    snap.current = { cover: coverRef.current?.getBoundingClientRect() ?? null, ctl: rootRef.current?.querySelector('.np-ctrl, .np-wave')?.getBoundingClientRect() ?? null };
    fn();
  };
  useLayoutEffect(() => {
    const sn = snap.current;
    snap.current = null;
    const root = rootRef.current;
    if (!sn || !root || prefersReducedMotion()) return;
    const cover = coverRef.current;
    if (cover && sn.cover) {
      const to = cover.getBoundingClientRect();
      if (Math.abs(sn.cover.width - to.width) + Math.abs(sn.cover.left - to.left) + Math.abs(sn.cover.top - to.top) > 1) {
        cover.style.transformOrigin = '0 0';
        cover.animate({ transform: [flipTransform(sn.cover, to), 'none'] }, { duration: 280, easing: EMPHASIZED });
      }
    }
    const ctl = root.querySelector<HTMLElement>('.np-ctrl, .np-wave');
    if (ctl && sn.ctl) {
      const to = ctl.getBoundingClientRect();
      ctl.animate({ transform: [`translate(${sn.ctl.left - to.left}px, ${sn.ctl.top - to.top}px)`, 'none'], opacity: [0.35, 1] }, { duration: 280, easing: EMPHASIZED });
    }
  }, [panel]);
  const togglePanel = (p: 'lyrics' | 'queue' | 'eq') => withFlip(() => setPanel((c) => (c === p ? null : p)));
  const playing = useStore((s) => s.isPlaying);
  const fx = useStore((s) => s.settings.npEffect);
  const bg = useStore((s) => s.settings.npBg);
  const bgMove = useStore((s) => s.settings.npBgMove);
  const bgSpeed = useStore((s) => s.settings.npBgSpeed);
  const bgBlur = useStore((s) => s.settings.npBgBlur);
  const split = useStore((s) => s.settings.npSplit);
  const gridRef = useRef<HTMLDivElement>(null);
  const clampSplit = (v: number) => Math.min(70, Math.max(30, Math.round(v * 10) / 10));
  const dragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const root = document.documentElement;
    root.dataset.npDrag = '1'; // the visualizer stops redrawing while the columns move
    root.classList.add('np-dragging');
    el.classList.add('on');
    let cur = split;
    let pending = false;
    let x = e.clientX;
    // the layout is changed by writing CSS variables straight onto the grid (once per frame), so React never re-renders while dragging
    const apply = () => {
      pending = false;
      const g = gridRef.current;
      if (!g) return;
      const r = g.getBoundingClientRect();
      const pad = 48; // px-12 on each side
      cur = clampSplit(((x - r.left - pad - 20) / (r.width - pad * 2 - 40)) * 100);
      g.style.setProperty('--np-l', `${cur}fr`);
      g.style.setProperty('--np-r', `${100 - cur}fr`);
    };
    const move = (ev: PointerEvent) => {
      x = ev.clientX;
      if (!pending) { pending = true; requestAnimationFrame(apply); }
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      delete root.dataset.npDrag;
      root.classList.remove('np-dragging');
      el.classList.remove('on');
      useStore.getState().updateSettings({ npSplit: cur });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      useStore.getState().updateSettings({ npSplit: clampSplit(split + (e.key === 'ArrowRight' ? 2 : -2)) });
    }
  };
  const st = useStore.getState();
  if (!t) return null;
  const side = layout === 'side';
  // the controls sit under the cover in the classic layout and, in the side layout, while a panel is open (so the panel has the whole right column)
  const under = !side || !!panel;
  const coverEl = <CrossCover track={t} className={`np-cover ${fx ? 'np-cover-fx' : ''} w-full h-full rounded-2xl shadow-2xl transition-transform duration-slower ease-decel ${playing ? '' : 'scale-95'}`} iconSize={96} />;
  const player = pstyle === 'wave' ? (
    <WavePlayer track={t} liked={liked} compact={under} />
  ) : (
    <div data-np className={`np-ctrl ${under ? 'w-[clamp(280px,calc(100vh-320px),720px)] max-w-full' : 'w-full max-w-[580px]'}`}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className={`truncate ${under ? 'text-headline-sm' : 'text-headline-md'}`}>{t.title}</div>
          <div className="truncate text-body-lg text-on-surface-variant">{t.artist} • {t.album}</div>
        </div>
        <IconButton icon="favorite" active={liked} fill={liked} pop title={`${tr('favorite')} (L)`} onClick={() => st.toggleLike(t.id)} />
      </div>
      <SeekBar className="mt-3" />
      <div className="flex justify-center mt-3 mb-1"><TransportControls size="lg" /></div>
    </div>
  );
  const handle = (
    <div data-np className="np-handle hidden md:flex items-center justify-center">
      {/* only this small bar resizes the columns (no tooltip, no wide invisible area) */}
      <div
        role="separator" aria-orientation="vertical" aria-label={tr('npResize')} tabIndex={0} className="np-grip focus-ring"
        onPointerDown={dragStart} onKeyDown={handleKey} onDoubleClick={() => useStore.getState().updateSettings({ npSplit: 50 })}
      ><i /></div>
    </div>
  );
  return (
    <div ref={rootRef} data-np-bg={bg} data-np-tab={!side ? tab : viz ? 'viz' : panel ?? 'none'} className={`np-root fixed inset-0 z-40 bg-surface overflow-clip flex flex-col ${playing ? 'np-playing' : ''}`} style={{ pointerEvents: open ? undefined : 'none' }}>
      {/* opaque base + a soft glow in the accent (which follows the cover): no full-screen blur to repaint */}
      {bg !== 'glow' && <CoverBackdrop cover={t.cover} mode={bg} move={bgMove} blur={bgBlur} speed={bgSpeed} />}
      <div className="absolute inset-0 pointer-events-none np-glow" />
      {side && viz && <div className="absolute inset-0 pointer-events-none opacity-70"><Visualizer dprCap={1} /></div>}
      {fx && <div className="np-fx" aria-hidden><i /><i /><i /></div>}
      <div data-np data-tauri-drag-region className="relative h-12 shrink-0 flex items-center justify-between pl-2">
        <IconButton icon="expand_more" title={`${tr('collapse')} (Esc)`} onClick={() => st.set({ showNowPlaying: false })} />
        <div className="text-title-sm text-on-surface-variant pointer-events-none">{tr('nowPlaying')}</div>
        <WindowControls />
      </div>
      <div ref={gridRef} className="relative flex-1 min-h-0 np-grid px-12 pb-8" style={{ ['--np-l' as string]: `${split}fr`, ['--np-r' as string]: `${100 - split}fr` }}>
        {under ? (
          <div className="flex flex-col items-center justify-center min-h-0 min-w-0 gap-5">
            <div ref={coverRef} className="w-[clamp(280px,calc(100vh-320px),720px)] max-w-full aspect-square">{coverEl}</div>
            {player}
          </div>
        ) : (
          <div className="flex items-center justify-center min-h-0 min-w-0">
            <div ref={coverRef} className="np-cover-box">{coverEl}</div>
          </div>
        )}
        {handle}
        {side ? (
          panel ? (
            <div className="min-h-0 min-w-0 animate-slide-left" style={{ animationDuration: '240ms' }}>
              <div className={`h-full relative flex flex-col overflow-hidden fl-card !shadow-none ${flatPanel ? 'np-flat-panel !rounded-[14px]' : 'np-panel np-solid rounded-2xl !bg-surface-container-low'}`} style={flatPanel ? { ['--np-panel-op' as string]: panelOp } : undefined}>
                <div className="relative z-10 flex items-center gap-2 h-14 pl-5 pr-2 shrink-0">
                  <Icon name={panel === 'lyrics' ? 'lyrics' : panel === 'eq' ? 'tune' : 'queue_music'} size={20} className="text-on-surface-variant" />
                  <div className="flex-1 text-title-sm">{panel === 'lyrics' ? tr('tabLyrics') : panel === 'eq' ? tr('audioTitle') : tr('tabQueue')}</div>
                  <IconButton icon="close" title={tr('close')} onClick={() => withFlip(() => setPanel(null))} />
                </div>
                <div className="relative flex-1 min-h-0">
                  {panel === 'lyrics' && <LyricsPane />}
                  {panel === 'queue' && <QueuePanel embedded />}
                  {panel === 'eq' && <div className="h-full overflow-y-auto px-5 pb-5"><AudioPanel /></div>}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center min-h-0 min-w-0">{player}</div>
          )
        ) : (
          <div data-np className="np-panel relative min-h-0 min-w-0 flex flex-col rounded-2xl fl-card !shadow-none !bg-surface-container-low overflow-hidden">
            {/* the visualizer takes the whole panel and the tabs float above it, so nothing is cut off at the top or the bottom */}
            {tab === 'viz' && <div className="absolute inset-0"><Visualizer /></div>}
            <div className="relative z-10 p-4 flex justify-center shrink-0">
              <Segmented value={tab} onChange={setTab} options={[{ value: 'lyrics', label: tr('tabLyrics'), icon: 'lyrics' }, { value: 'viz', label: tr('tabEffects'), icon: 'equalizer' }, { value: 'queue', label: tr('tabQueue'), icon: 'queue_music' }]} />
            </div>
            <div className="relative flex-1 min-h-0">
              {tab === 'lyrics' && <LyricsPane />}
              {tab === 'queue' && <QueuePanel embedded />}
            </div>
          </div>
        )}
      </div>
      {/* side dock: only icons, stuck to the right edge and centred; each one opens its panel when pressed */}
      {side && (
        <div className="absolute right-0 top-12 bottom-0 z-20 flex items-center pointer-events-none">
          <div data-np className="np-dock">
            {([['lyrics', 'lyrics', tr('tabLyrics')], ['viz', 'equalizer', tr('tabEffects')], ['eq', 'tune', tr('audioEq')], ['queue', 'queue_music', tr('tabQueue')]] as const).map(([k, icon, label]) => {
              const on = k === 'viz' ? viz : panel === k;
              return (
                <button key={k} type="button" title={label} aria-label={label} aria-pressed={on} className="np-dock-btn focus-ring" onClick={() => (k === 'viz' ? setViz((v) => !v) : togglePanel(k))}>
                  <Icon name={icon} size={22} fill={on} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
