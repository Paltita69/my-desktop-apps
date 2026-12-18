import { memo, useEffect, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import { IconButton } from './ui';
import { TransportExtras } from './WaveExtras';
import { useStore } from '../lib/store';
import { readAudioRaw } from '../lib/tauri';
import { fmtTime } from '../lib/utils';
import type { Track } from '../lib/types';

const BARS = 96;
const cache = new Map<string, Float32Array>();
/** even bars, for songs whose waveform cannot be read (too long / unreadable): they still "form" like the real ones */
const FLAT = new Float32Array(BARS).fill(0.3);

/** Loudness of the song in BARS slices (0..1). Decoded at a low sample rate so it stays light; the result is kept for the session. */
function usePeaks(t: Track): Float32Array | null {
  const [p, setP] = useState<Float32Array | null>(() => cache.get(t.id) ?? null);
  useEffect(() => {
    const hit = cache.get(t.id);
    setP(hit ?? null);
    if (hit) return;
    if (!t.duration || t.duration > 25 * 60 || t.size > 120e6) { setP(FLAT); return; }
    let off = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const raw = await readAudioRaw(t.path);
          let ac: AudioContext;
          try { ac = new AudioContext({ sampleRate: 22050 }); } catch { ac = new AudioContext(); }
          const b = await ac.decodeAudioData(raw);
          void ac.close();
          if (off) return;
          const d = b.getChannelData(0);
          const out = new Float32Array(BARS);
          const size = d.length / BARS;
          let max = 0;
          for (let i = 0; i < BARS; i++) {
            const a = Math.floor(i * size), z = Math.min(d.length, Math.floor((i + 1) * size));
            let sum = 0, c = 0;
            for (let j = a; j < z; j += 2) { sum += d[j] * d[j]; c++; }
            out[i] = c ? Math.sqrt(sum / c) : 0;
            max = Math.max(max, out[i]);
          }
          if (max > 0) for (let i = 0; i < BARS; i++) out[i] = Math.pow(out[i] / max, 0.75);
          cache.set(t.id, out);
          if (cache.size > 40) cache.delete(cache.keys().next().value as string);
          setP(out);
        } catch { if (!off) setP(FLAT); }
      })();
    }, 500);
    return () => { off = true; clearTimeout(timer); };
  }, [t.id]);
  return p;
}

/** Bars start as little dots: while the waveform is being read they ripple, and when it is ready they grow into their heights one after the other */
const Bars = memo(function Bars({ peaks, color, wait }: { peaks: Float32Array | null; color: string; wait?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(false);
    if (!peaks) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setOn(true)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [peaks]);
  return (
    <div className="absolute inset-0 flex items-center gap-[2px]" style={{ color }}>
      {Array.from({ length: BARS }, (_, i) => (
        <i
          key={i} className={`np-bar flex-1 min-w-[2px] rounded-full bg-current ${!peaks && wait ? 'np-bar-wait' : ''}`}
          style={{ height: `${on && peaks ? Math.round(8 + peaks[i] * 92) : 6}%`, transitionDelay: on ? `${i * 4}ms` : '0ms', animationDelay: `${i * -35}ms` }}
        />
      ))}
    </div>
  );
});

/** Waveform seek bar: the song's loud and quiet parts as bars, the played part in the accent colour, the buttons on top, time chips below */
export function WaveSeek({ track, compact }: { track: Track; compact: boolean }) {
  const peaks = usePeaks(track);
  const position = useStore((s) => s.position);
  const duration = useStore((s) => s.duration);
  const isPlaying = useStore((s) => s.isPlaying);
  const seek = useStore((s) => s.seek);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const val = scrub ?? position;
  const pct = duration > 0 ? Math.min(100, Math.max(0, (val / duration) * 100)) : 0;
  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))) * duration;
  };
  const st = useStore.getState();
  const jump = (d: number) => st.seek(Math.min(duration, Math.max(0, useStore.getState().position + d)));
  return (
    <div className="w-full">
      <div
        ref={box} role="slider" aria-label={tr('seekBar')} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(val)}
        className={`relative w-full touch-none cursor-pointer ${compact ? 'h-[88px]' : 'h-[140px]'}`}
        onPointerDown={(e) => { if (duration <= 0) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); setScrub(at(e)); }}
        onPointerMove={(e) => { if (dragging.current) setScrub(at(e)); }}
        onPointerUp={(e) => { if (!dragging.current) return; dragging.current = false; seek(at(e)); setScrub(null); }}
        onPointerCancel={() => { dragging.current = false; setScrub(null); }}
      >
        <Bars peaks={peaks} color="rgb(var(--fl-on-surface) / 0.26)" wait />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}><Bars peaks={peaks} color="rgb(var(--fl-primary))" /></div>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
            <IconButton icon="skip_previous" fill variant="tonal" size={compact ? 'md' : 'lg'} title={`${tr('previous')} (Ctrl+←)`} onClick={st.prev} />
            <IconButton icon="fast_rewind" fill variant="tonal" size={compact ? 'md' : 'lg'} title={tr('seekBack10')} onClick={() => jump(-10)} />
            <IconButton icon={isPlaying ? 'pause' : 'play_arrow'} variant="filled" fill pop size={compact ? 'lg' : 'xl'} title={`${isPlaying ? tr('pause') : tr('play')} (Space)`} onClick={st.togglePlay} />
            <IconButton icon="fast_forward" fill variant="tonal" size={compact ? 'md' : 'lg'} title={tr('seekFwd10')} onClick={() => jump(10)} />
            <IconButton icon="skip_next" fill variant="tonal" size={compact ? 'md' : 'lg'} title={`${tr('next')} (Ctrl+→)`} onClick={() => st.next(false)} />
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between mt-2">
        <span className="px-3 h-7 inline-flex items-center rounded-full bg-ctl border border-card-stroke text-label-lg tabular-nums">{fmtTime(val)}</span>
        <span className="px-3 h-7 inline-flex items-center rounded-full bg-ctl border border-card-stroke text-label-lg tabular-nums">{fmtTime(duration)}</span>
      </div>
    </div>
  );
}

/** The whole player block in waveform style: title, waveform with the buttons, and a small row with favourite, shuffle and repeat */
export function WavePlayer({ track, liked, compact }: { track: Track; liked: boolean; compact: boolean }) {
  const st = useStore.getState();
  const shuffle = useStore((s) => s.shuffle);
  const repeat = useStore((s) => s.repeat);
  return (
    <div data-np className={`np-wave flex flex-col ${compact ? 'w-[clamp(280px,calc(100vh-320px),720px)] max-w-full gap-2' : 'w-full max-w-[640px] gap-4'}`}>
      <div key={track.id} className="min-w-0 animate-fade-in">
        <div className={`truncate ${compact ? 'text-title-lg font-semibold' : 'text-headline-md'}`}>{track.title}</div>
        <div className="truncate text-body-lg text-on-surface-variant">{track.artist} • {track.album}</div>
      </div>
      <WaveSeek track={track} compact={compact} />
      <div className="flex items-center justify-between gap-2">
        <IconButton icon="favorite" active={liked} fill={liked} pop title={`${tr('favorite')} (L)`} onClick={() => st.toggleLike(track.id)} />
        <TransportExtras shuffle={shuffle} repeat={repeat} />
      </div>
    </div>
  );
}
