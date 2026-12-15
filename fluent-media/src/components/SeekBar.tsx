import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { mediaUrl } from '../lib/tauri';
import { useCurrent, useStore } from '../lib/store';
import { fmtTime, pathKey } from '../lib/utils';

/**
 * Seek bar: buffered range, A-B markers, drag to scrub, hover time + frame preview.
 * The moving parts are updated straight on the DOM from one animation-frame loop (no React re-render per frame),
 * and the preview <video> only exists while the pointer is over the bar, so it never competes with playback.
 */
export function SeekBar() {
  const cur = useCurrent();
  const duration = useStore((s) => s.duration);
  const loopA = useStore((s) => s.loopA);
  const marks = useStore((s) => { const c = s.queue[s.index]; return c ? s.bookmarks[pathKey(c.path)] : undefined; });
  const loopB = useStore((s) => s.loopB);
  const bar = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const buf = useRef<HTMLDivElement>(null);
  const prev = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hovering, setHovering] = useState(false);
  const hoveringRef = useRef(false);
  const tip = useRef<HTMLDivElement>(null);
  const tipText = useRef<HTMLDivElement>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [previewOn, setPreviewOn] = useState(false);
  // a second decoder on a very high bitrate file (4K / HEVC / 10-bit) would steal the decoder from playback:
  // above ~25 Mbps the bar shows only the time tooltip
  const previewEnabled = useStore((s) => s.settings.seekPreview);
  const heavy = !previewEnabled || (!!cur && duration > 0 && (cur.size * 8) / duration > 25_000_000);
  const scrubRef = useRef<number | null>(null);
  const seekTimer = useRef<number>();
  const offTimer = useRef<number>();
  const hoverTimer = useRef<number>();
  const wantT = useRef<number | null>(null);

  scrubRef.current = scrub;

  // progress + buffered range, written directly to the DOM
  useEffect(() => {
    let raf = 0;
    let lastBuf = 0;
    let lastPaint = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // ~20 updates a second are plenty for a 900 px bar (dragging stays at full speed), and nothing is touched while the bar is hidden
      if (scrubRef.current === null && now - lastPaint < 50) return;
      lastPaint = now;
      if (bar.current?.closest('.lg-hide')) return;
      const el = engine.el;
      const d = el && isFinite(el.duration) ? el.duration : 0;
      if (el && d > 0) {
        const t = scrubRef.current ?? el.currentTime;
        const pct = `${Math.min(100, (t / d) * 100)}%`;
        if (fill.current) fill.current.style.width = pct;
        if (knob.current) knob.current.style.left = pct;
        if (buf.current && now - lastBuf > 250) {
          lastBuf = now;
          const b = el.buffered;
          let end = 0;
          for (let i = 0; i < b.length; i++) if (b.start(i) <= el.currentTime + 0.5) end = Math.max(end, b.end(i));
          buf.current.style.width = `${Math.min(100, (end / d) * 100)}%`;
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // the preview video is created lazily (only while hovering) and torn down shortly after
  useEffect(() => {
    const v = prev.current;
    if (!previewOn || !v || !cur) return;
    let stale = false;
    void mediaUrl(cur.path).then((u) => {
      if (!stale) v.src = u;
    });
    return () => {
      stale = true;
      v.removeAttribute('src');
      v.load();
    };
  }, [previewOn, cur?.path]);

  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - r.left, 0), r.width);
    return { x, t: (x / r.width) * duration };
  };

  /** Moves the time tooltip with the pointer. It is written straight to the DOM (no React render in between), so it can never lag behind
   *  the mouse, even while the preview decoder is busy. */
  const placeTip = (x: number, t: number) => {
    const el = tip.current;
    if (!el) return;
    const w = bar.current?.clientWidth ?? 0;
    el.style.display = 'flex';
    el.style.transform = `translateX(${Math.min(Math.max(x, 100), Math.max(100, w - 100))}px) translateX(-50%)`;
    if (tipText.current) tipText.current.textContent = fmtTime(t);
  };

  /** Ask the preview decoder for the most recently wanted time (one seek at a time) */
  const seekPreview = () => {
    const v = prev.current;
    const t = wantT.current;
    if (!v || t === null || !isFinite(t) || v.readyState < 1 || v.seeking || engine.el?.seeking) return;
    wantT.current = null;
    v.currentTime = t;
  };

  // hovering again: paint the last frame of the decoder into the canvas
  useEffect(() => { if (hovering) drawPreview(); }, [hovering]);

  const drawPreview = () => {
    const v = prev.current, c = canvas.current;
    if (!v || !c || !v.videoWidth) return;
    c.width = 192;
    c.height = Math.round((192 * v.videoHeight) / v.videoWidth);
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!duration) return;
    const h = timeAt(e.clientX);
    if (!hoveringRef.current) { hoveringRef.current = true; setHovering(true); }
    placeTip(h.x, scrub ?? h.t);
    if (scrub !== null) setScrub(h.t);
    window.clearTimeout(offTimer.current);
    if (!heavy && !previewOn && scrub === null && !hoverTimer.current) hoverTimer.current = window.setTimeout(() => { hoverTimer.current = undefined; setPreviewOn(true); }, 280);
    // the picture changes only once the pointer has rested a moment (220 ms), not on every movement; it never runs while dragging,
    // and it waits while the main video itself is seeking
    if (scrub !== null) return;
    wantT.current = h.t;
    window.clearTimeout(seekTimer.current);
    seekTimer.current = window.setTimeout(() => { seekTimer.current = undefined; seekPreview(); }, 220);
  };

  const onLeave = () => {
    if (scrub !== null) return;
    hoveringRef.current = false;
    setHovering(false);
    if (tip.current) tip.current.style.display = 'none';
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = undefined;
    window.clearTimeout(offTimer.current);
    offTimer.current = window.setTimeout(() => setPreviewOn(false), 1200);
  };

  const onDown = (e: React.PointerEvent) => {
    if (!duration) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setScrub(timeAt(e.clientX).t);
    // release the preview decoder before the real seek starts
    window.clearTimeout(seekTimer.current);
    seekTimer.current = undefined;
    setPreviewOn(false);
  };
  const onUp = (e: React.PointerEvent) => {
    if (scrub === null) return;
    useStore.getState().seek(timeAt(e.clientX).t);
    setScrub(null);
  };

  return (
    <div
      ref={bar} className="group relative h-6 flex items-center cursor-pointer touch-none"
      onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerLeave={onLeave}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {previewOn && !heavy && <video
        ref={prev} muted preload="auto" crossOrigin="anonymous" className="absolute w-px h-px opacity-0 pointer-events-none"
        onLoadedMetadata={seekPreview} onSeeked={drawPreview} onLoadedData={() => { drawPreview(); seekPreview(); }}
      />}
      <div className="relative w-full h-1 rounded-full bg-white/30">
        <div ref={buf} className="absolute inset-y-0 left-0 rounded-full bg-white/35" />
        <div ref={fill} className="absolute inset-y-0 left-0 rounded-full bg-accent-ondark" />
        {duration > 0 && marks?.map((m) => <div key={m} className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-mark ring-2 ring-black/40 z-10 pointer-events-none" style={{ left: `calc(${(m / duration) * 100}% - 4px)` }} />)}
        {loopA !== null && duration > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 bg-mark" style={{ left: `${(loopA / duration) * 100}%` }} />}
        {loopB !== null && duration > 0 && <div className="absolute -top-1 -bottom-1 w-0.5 bg-mark" style={{ left: `${(loopB / duration) * 100}%` }} />}
        {loopA !== null && loopB !== null && duration > 0 && (
          <div className="absolute inset-y-0 bg-mark/60" style={{ left: `${(loopA / duration) * 100}%`, width: `${((loopB - loopA) / duration) * 100}%` }} />
        )}
        <div ref={knob} className="absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-accent-ondark shadow-md scale-0 group-hover:scale-100 transition-transform duration-200 ease-fluent" />
      </div>
      <div ref={tip} className="absolute bottom-7 left-0 flex-col items-center gap-1 pointer-events-none" style={{ display: 'none' }}>
        <canvas ref={canvas} className="rounded-lg shadow-xl border border-white/25 bg-black max-w-[192px]" style={{ display: previewOn && !heavy ? undefined : 'none' }} />
        <div ref={tipText} className="px-2 py-0.5 rounded bg-black/80 acrylic text-white text-caption tabular-nums" />
      </div>
    </div>
  );
}
