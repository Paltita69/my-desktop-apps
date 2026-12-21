import { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import { Button, IconButton, Modal, Segmented, Slider, Switch } from './ui';
import { useStore } from '../lib/store';
import { engine } from '../lib/audio';
import { deleteAudioFile, encodeFlacBytes, readAudioRaw, reveal, saveAudioBytes, trimMp3, trimTargetPath } from '../lib/tauri';

const MAX_SECONDS = 30 * 60;
const MIN_SEL = 0.05;
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();

type Keep = [number, number][];
interface Pcm { pcm: Int16Array; ch: number; rate: number }

/** 16-bit interleaved PCM (stereo at most) of the kept ranges of a decoded song, one after the other */
function toPcm16(buf: AudioBuffer, keep: Keep): Pcm {
  const rate = buf.sampleRate;
  const ch = Math.min(2, buf.numberOfChannels);
  const ranges = keep
    .map(([a, b]) => [Math.max(0, Math.floor(a * rate)), Math.min(buf.length, Math.ceil(b * rate))] as const)
    .filter(([a, b]) => b > a);
  const n = ranges.reduce((sum, [a, b]) => sum + (b - a), 0);
  const pcm = new Int16Array(n * ch);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 0;
  for (const [a, b] of ranges) {
    for (let i = a; i < b; i++) {
      for (let c = 0; c < ch; c++) {
        const v = Math.max(-1, Math.min(1, chans[c][i]));
        pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
    }
  }
  return { pcm, ch, rate };
}

/** A WAV file around that PCM */
function wavBytes(p: Pcm): Uint8Array {
  const data = new Uint8Array(p.pcm.buffer, p.pcm.byteOffset, p.pcm.byteLength);
  const out = new Uint8Array(44 + data.length);
  const dv = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + data.length, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, p.ch, true); dv.setUint32(24, p.rate, true);
  dv.setUint32(28, p.rate * p.ch * 2, true); dv.setUint16(32, p.ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

/** The loudest sample of each of 8192 equal slices of the song: the zoomed-out waveform is made from these, so it stays fast */
function buildPyramid(buf: AudioBuffer): Float32Array {
  const N = 8192;
  const out = new Float32Array(N);
  const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c));
  const size = buf.length / N;
  for (let i = 0; i < N; i++) {
    let m = 0;
    const a = Math.floor(i * size), b = Math.min(buf.length, Math.floor((i + 1) * size));
    for (const d of chans) for (let j = a; j < b; j += 4) m = Math.max(m, Math.abs(d[j]));
    out[i] = m;
  }
  return out;
}

/** Waveform of the visible part: one value per pixel column (from the pyramid when zoomed out, from the samples when zoomed in) */
function columnPeaks(buf: AudioBuffer, pyr: Float32Array, v0: number, v1: number, cols: number): Float32Array {
  const sr = buf.sampleRate;
  const s0 = v0 * sr, s1 = v1 * sr;
  const per = (s1 - s0) / cols;
  const bucket = buf.length / pyr.length;
  const out = new Float32Array(cols);
  if (per >= bucket * 2) {
    for (let i = 0; i < cols; i++) {
      const b0 = Math.floor((s0 + i * per) / bucket), b1 = Math.ceil((s0 + (i + 1) * per) / bucket);
      let m = 0;
      for (let b = Math.max(0, b0); b < Math.min(pyr.length, b1); b++) m = Math.max(m, pyr[b]);
      out[i] = m;
    }
  } else {
    const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c));
    const stride = Math.max(1, Math.floor(per / 48));
    for (let i = 0; i < cols; i++) {
      const a = Math.max(0, Math.floor(s0 + i * per)), b = Math.min(buf.length, Math.ceil(s0 + (i + 1) * per));
      let m = 0;
      for (const d of chans) for (let j = a; j < b; j += stride) m = Math.max(m, Math.abs(d[j]));
      out[i] = m;
    }
  }
  return out;
}

/**
 * Small editor to cut a part out of a song: drag on the waveform to select a part (anywhere in the song), drag its edges to adjust it,
 * zoom in to be precise, listen to the selection, and save it as a new WAV next to the original (or replace the original).
 */
export function TrimDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useStore((s) => s.byId[id]);
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  const [err, setErr] = useState('');
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [view, setView] = useState<[number, number]>([0, 0]);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<'keep' | 'cut'>('keep'); // keep the selection, or delete it and keep the rest
  const [replace, setReplace] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ mode: 'start' | 'end' | 'new'; anchor: number; prev: [number, number]; x0: number } | null>(null);
  const player = useRef<{ ac: AudioContext; src: AudioBufferSourceNode } | null>(null);
  const live = useRef({ view, range, dur: 0 });
  live.current = { view, range, dur: buf?.duration ?? 0 };

  const stopPreview = () => {
    const p = player.current;
    player.current = null;
    if (p) { try { p.src.onended = null; p.src.stop(); } catch { /* already stopped */ } void p.ac.close().catch(() => undefined); }
    setPlaying(false);
  };

  useEffect(() => {
    let off = false;
    void (async () => {
      if (!t) return;
      if (t.duration > MAX_SECONDS) { setErr(tr('trimTooLong')); return; }
      try {
        const raw = await readAudioRaw(t.path);
        let ac: AudioContext;
        try { ac = new AudioContext({ sampleRate: t.sampleRate > 0 ? t.sampleRate : undefined }); } catch { ac = new AudioContext(); }
        const b = await ac.decodeAudioData(raw);
        void ac.close();
        if (off) return;
        setBuf(b);
        setRange([0, b.duration]);
        setView([0, b.duration]);
      } catch {
        if (!off) setErr(tr('trimFailed'));
      }
    })();
    return () => { off = true; stopPreview(); };
  }, []);

  const pyr = useMemo(() => (buf ? buildPyramid(buf) : null), [buf]);

  // ----- drawing -----
  useEffect(() => {
    const c = cv.current;
    const g = c?.getContext('2d');
    if (!c || !g || !pyr || !buf) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const st = getComputedStyle(document.documentElement);
    const rgb = st.getPropertyValue('--fl-primary').trim().replace(/\s+/g, ',') || '96,165,250';
    const fg = st.getPropertyValue('--fl-on-surface').trim().replace(/\s+/g, ',') || '128,128,128';
    const cols = Math.max(50, Math.floor(w));
    const peaks = columnPeaks(buf, pyr, view[0], view[1], cols);
    const span = view[1] - view[0];
    const xOf = (tt: number) => ((tt - view[0]) / span) * w;
    const x0 = xOf(range[0]), x1 = xOf(range[1]);
    const bw = w / cols;
    const ruler = 14; // room for the time labels
    const wh = h - ruler;
    for (let i = 0; i < cols; i++) {
      const x = i * bw;
      const inside = x + bw >= x0 && x <= x1;
      const kept = mode === 'keep' ? inside : !inside;
      g.fillStyle = kept ? `rgb(${rgb})` : `rgba(${rgb},0.25)`;
      const bh = Math.max(1.5, peaks[i] * wh * 0.92);
      g.fillRect(x, (wh - bh) / 2, Math.max(1, bw - 0.3), bh);
    }
    g.fillStyle = `rgb(${rgb})`;
    if (x0 >= 0 && x0 <= w) g.fillRect(Math.max(0, x0 - 1), 0, 3, wh);
    if (x1 >= 0 && x1 <= w) g.fillRect(Math.min(w - 3, x1 - 1), 0, 3, wh);
    // time labels
    g.fillStyle = `rgba(${fg},0.6)`;
    g.font = '10px system-ui, sans-serif';
    g.textBaseline = 'bottom';
    for (let k = 0; k <= 4; k++) {
      const tt = view[0] + (span * k) / 4;
      const label = fmt(tt);
      g.textAlign = k === 0 ? 'left' : k === 4 ? 'right' : 'center';
      g.fillText(label, (w * k) / 4 + (k === 0 ? 2 : k === 4 ? -2 : 0), h - 1);
    }
  }, [pyr, buf, range, view, mode]);

  // ----- zoom (mouse wheel and buttons) -----
  const zoomAt = (factor: number, centre: number) => {
    const { view: v, dur } = live.current;
    const span = v[1] - v[0];
    const ns = clamp(span / factor, Math.min(1, dur), dur);
    const k = (centre - v[0]) / span;
    let n0 = centre - k * ns;
    n0 = clamp(n0, 0, dur - ns);
    setView([n0, n0 + ns]);
  };
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const { view: v } = live.current;
      const centre = v[0] + ((e.clientX - r.left) / r.width) * (v[1] - v[0]);
      zoomAt(e.deltaY < 0 ? 1.4 : 1 / 1.4, centre);
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, [buf]);

  // ----- selecting with the mouse -----
  const timeAt = (clientX: number) => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    const { view: v, dur } = live.current;
    return clamp(v[0] + ((clientX - r.left) / r.width) * (v[1] - v[0]), 0, dur);
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!buf) return;
    stopPreview();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { view: v, range: rg } = live.current;
    const r = e.currentTarget.getBoundingClientRect();
    const xOf = (tt: number) => ((tt - v[0]) / (v[1] - v[0])) * r.width;
    const x = e.clientX - r.left;
    const tt = timeAt(e.clientX);
    const nearStart = Math.abs(xOf(rg[0]) - x) < 9, nearEnd = Math.abs(xOf(rg[1]) - x) < 9;
    // when both edges are close together (zoomed far out) pick the nearer one
    const mode = nearStart && nearEnd ? (Math.abs(xOf(rg[0]) - x) <= Math.abs(xOf(rg[1]) - x) ? 'start' : 'end') : nearStart ? 'start' : nearEnd ? 'end' : 'new';
    drag.current = { mode, anchor: tt, prev: rg, x0: e.clientX };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) {
      // cursor: resize arrows near an edge, a cross elsewhere
      const { view: v, range: rg } = live.current;
      const r = e.currentTarget.getBoundingClientRect();
      const xOf = (tt: number) => ((tt - v[0]) / (v[1] - v[0])) * r.width;
      const x = e.clientX - r.left;
      e.currentTarget.style.cursor = Math.abs(xOf(rg[0]) - x) < 9 || Math.abs(xOf(rg[1]) - x) < 9 ? 'ew-resize' : 'crosshair';
      return;
    }
    const tt = timeAt(e.clientX);
    const [s, en] = live.current.range;
    if (d.mode === 'start') setRange([Math.min(tt, en - MIN_SEL), en]);
    else if (d.mode === 'end') setRange([s, Math.max(tt, s + MIN_SEL)]);
    else if (Math.abs(e.clientX - d.x0) > 3) setRange([Math.min(d.anchor, tt), Math.max(Math.max(d.anchor, tt), Math.min(d.anchor, tt) + MIN_SEL)]);
  };
  const onUp = () => { drag.current = null; };

  if (!t) return null;
  const dur = buf?.duration ?? 0;
  const span = view[1] - view[0];
  const zoomed = dur > 0 && span < dur - 0.01;
  const sameFormat = /\.(mp3|flac|wav)$/i.test(t.path);

  const keepList = (): Keep =>
    (mode === 'keep' ? [[range[0], range[1]]] : [[0, range[0]], [range[1], dur]] as Keep).filter(([a, b]) => b - a > 0.02) as Keep;
  const keptSeconds = keepList().reduce((sum, [a, b]) => sum + (b - a), 0);

  const togglePreview = () => {
    if (!buf) return;
    if (playing) { stopPreview(); return; }
    engine.pause(); // the player and the preview must not play together
    const ac = new AudioContext();
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.onended = () => stopPreview();
    // the kept parts are played one after the other, as they will sound in the saved song
    const parts = keepList();
    if (!parts.length) { void ac.close(); return; }
    let when = ac.currentTime + 0.05;
    let last = src;
    parts.forEach(([a, b], i) => {
      const node = i === 0 ? src : ac.createBufferSource();
      if (i > 0) { node.buffer = buf; node.connect(ac.destination); }
      node.start(when, a, b - a);
      when += b - a;
      last = node;
    });
    last.onended = () => stopPreview();
    src.onended = null;
    player.current = { ac, src: last };
    setPlaying(true);
  };

  const save = async () => {
    if (!buf) return;
    if (replace && !confirming) { setConfirming(true); return; }
    const keep = keepList();
    if (!keep.length) { useStore.getState().showToast(tr('trimFailed'), undefined, undefined, 'error'); return; }
    stopPreview();
    setBusy(true);
    const st = useStore.getState();
    try {
      const sameFormat = /\.(mp3|flac|wav)$/i.test(t.path); // these are saved in their own format; the others as WAV
      let target = await trimTargetPath(t.path, replace);
      // an MP3 is always cut as an MP3 (never turned into a huge WAV)
      if (/\.mp3$/i.test(t.path) && !/\.mp3$/i.test(target)) target = target.replace(/\.[^./\\]+$/, '.mp3');
      const overwrite = replace && sameFormat; // the target is then the original file itself
      const ext = (target.split('.').pop() ?? '').toLowerCase();
      // Windows will not replace or delete a file that is still open: let go of it if it is the song that is playing
      const cur = st.byId[st.queue[st.index]];
      if (replace && cur?.id === t.id) engine.release();
      if (ext === 'mp3') {
        await trimMp3(t.path, target, keep, overwrite); // cut at frame boundaries, no re-encoding, tags and cover copied
      } else if (ext === 'flac') {
        const p = toPcm16(buf, keep);
        await encodeFlacBytes(target, new Uint8Array(p.pcm.buffer, p.pcm.byteOffset, p.pcm.byteLength), p.rate, p.ch, overwrite, t.path);
      } else {
        await saveAudioBytes(target, wavBytes(toPcm16(buf, keep)), overwrite, t.path);
      }
      await st.openPaths([target], false); // the library reads the new file (or the new length of the replaced one)
      const name = target.split(/[\\/]/).pop() ?? target;
      if (replace && !sameFormat) {
        // the new file takes over the favourites, play counts and playlists of the old one, and the old file is removed
        const fresh = Object.values(useStore.getState().byId).find((x) => norm(x.path) === norm(target));
        if (!fresh) throw new Error('the new file was not added');
        useStore.getState().mergeDuplicates([[fresh.id, t.id]]);
        await deleteAudioFile(t.path);
      }
      if (replace) useStore.getState().showToast(tr('trimReplaced', { name }), undefined, undefined, 'success');
      else useStore.getState().showToast(tr('trimDone', { name }), tr('showInFolder'), () => { void reveal(target); });
      onClose();
    } catch {
      useStore.getState().showToast(tr('trimFailed'), undefined, undefined, 'error');
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <Modal
      title={tr('trimTitle')} wide onClose={onClose}
      actions={
        <>
          <Button variant="text" onClick={onClose} disabled={busy}>{tr('cancel')}</Button>
          <Button icon="content_cut" onClick={save} disabled={!buf || busy}>{confirming ? tr('trimConfirmReplace') : replace ? tr('trimSaveReplace') : tr('trimSave')}</Button>
        </>
      }
    >
      <div className="text-title-md truncate">{t.title}</div>
      <div className="text-body-sm text-on-surface-variant truncate mb-3">{t.artist}</div>
      {err ? (
        <div className="py-8 text-center text-on-surface-variant">{err}</div>
      ) : !buf ? (
        <div className="py-8 text-center text-on-surface-variant">{tr('trimLoading')}</div>
      ) : (
        <div className="space-y-3">
          <canvas
            ref={cv} className="w-full h-32 rounded-xl bg-surface-container touch-none select-none" style={{ cursor: 'crosshair' }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          />
          {zoomed && (
            <Slider
              min={0} max={Math.max(0.1, dur - span)} step={Math.max(0.01, span / 200)} value={view[0]} label={tr('trimPan')}
              onChange={(v) => setView([v, v + span])}
            />
          )}
          <Segmented value={mode} onChange={(v) => { stopPreview(); setMode(v); }} options={[{ value: 'keep', label: tr('trimModeKeep'), icon: 'content_cut' }, { value: 'cut', label: tr('trimModeCut'), icon: 'delete' }]} />
          <div className="flex items-center gap-1 flex-wrap">
            <IconButton icon="zoom_out" title={tr('trimZoomOut')} onClick={() => zoomAt(1 / 1.6, (view[0] + view[1]) / 2)} disabled={!zoomed && false} />
            <IconButton icon="zoom_in" title={tr('trimZoomIn')} onClick={() => zoomAt(1.6, (view[0] + view[1]) / 2)} />
            <Button variant="text" onClick={() => { const p = Math.max(0.5, (range[1] - range[0]) * 0.15); const a = clamp(range[0] - p, 0, dur), b = clamp(range[1] + p, 0, dur); setView([a, Math.max(b, a + 0.5)]); }}>{tr('trimZoomSel')}</Button>
            <Button variant="text" onClick={() => setView([0, dur])}>{tr('trimFit')}</Button>
            <Button variant="text" onClick={() => { stopPreview(); setRange([0, dur]); }}>{tr('trimSelectAll')}</Button>
          </div>
          <div className="flex items-center gap-4 flex-wrap text-body-md tabular-nums">
            <span>{tr('trimStart')}: <b>{fmt(range[0])}</b></span>
            <span>{tr('trimEnd')}: <b>{fmt(range[1])}</b></span>
            <span className="text-on-surface-variant">{tr('trimLength', { t: fmt(keptSeconds) })}</span>
            <div className="ml-auto"><Button variant="tonal" icon={playing ? 'pause' : 'play_arrow'} onClick={togglePreview}>{playing ? tr('trimStopPreview') : tr('trimPreview')}</Button></div>
          </div>
          <p className="text-body-sm text-on-surface-variant">{tr('trimDrag')}</p>
          <div className="flex items-center gap-3">
            <Switch checked={replace} onChange={(v) => { setReplace(v); setConfirming(false); }} label={tr('trimReplace')} />
            <span className="text-body-md">{tr('trimReplace')}</span>
          </div>
          {replace && <p className="text-body-sm text-error">{tr('trimReplaceWarn')}</p>}
          {!sameFormat && <p className="text-body-sm text-on-surface-variant">{tr('trimWavNote')}</p>}
          {!replace && <p className="text-body-sm text-on-surface-variant">{tr('trimNote')}</p>}
        </div>
      )}
    </Modal>
  );
}
