import { useEffect, useRef } from 'react';
import { engine } from '../lib/engine';

/**
 * Frosted background for the playback bar without any live blur of the screen: a very small picture (64 px wide) of the part of the video
 * that lies behind the bar is drawn WITH a real blur (cheap, because the picture is tiny) and then stretched by the browser, so what
 * you see is soft colour, not a low-resolution copy of the image. The dark tint is painted into the same tiny picture. It is redrawn
 * ten times a second while the video plays, once when paused, and not at all while the bar is hidden (this component is not mounted then).
 */
export function GlassSnap() {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cv.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    let tries = 0;
    let cleanup: (() => void) | undefined;
    // the video element may not be attached yet on the very first frame: look for it for a second or so
    const find = window.setInterval(() => {
      const el = engine.el;
      if (el || ++tries > 10) {
        window.clearInterval(find);
        if (el) cleanup = run(c, ctx, el);
      }
    }, 100);
    return () => { window.clearInterval(find); cleanup?.(); };
  }, []);
  return <canvas ref={cv} className="lg-snap" aria-hidden />;
}

function run(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D, v: HTMLVideoElement): () => void {
  {
    c.width = 64;
    ctx.imageSmoothingQuality = 'high';
    let timer = 0;

    const paint = () => {
      const bar = c.parentElement;
      if (!bar || document.hidden || !v.videoWidth) return;
      const P = bar.getBoundingClientRect();
      const V = v.getBoundingClientRect();
      if (P.width < 2 || V.width < 2) return;
      const ch = Math.max(4, Math.round((c.width * P.height) / P.width));
      if (c.height !== ch) c.height = ch; // (same proportions as the bar)
      // where the picture really is inside the video element (object-fit)
      const fit = getComputedStyle(v).objectFit;
      const ar = v.videoWidth / v.videoHeight;
      let fw = V.width, fh = V.height;
      if (fit === 'contain' || fit === 'scale-down') { if (V.width / V.height > ar) fw = V.height * ar; else fh = V.width / ar; }
      else if (fit === 'cover') { if (V.width / V.height > ar) fh = V.width / ar; else fw = V.height * ar; }
      const fl = V.left + (V.width - fw) / 2, ft = V.top + (V.height - fh) / 2;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, c.width, c.height);
      // the source area is a little larger than the bar, so the blur has picture to take colour from at the edges
      const gx = P.width * 0.08, gy = P.height * 0.4;
      const x0 = Math.max(P.left - gx, fl), y0 = Math.max(P.top - gy, ft), x1 = Math.min(P.right + gx, fl + fw), y1 = Math.min(P.bottom + gy, ft + fh);
      if (x1 > x0 && y1 > y0) {
        ctx.filter = 'blur(1.8px) saturate(1.4)';
        ctx.drawImage(
          v,
          ((x0 - fl) / fw) * v.videoWidth, ((y0 - ft) / fh) * v.videoHeight, ((x1 - x0) / fw) * v.videoWidth, ((y1 - y0) / fh) * v.videoHeight,
          ((x0 - P.left) / P.width) * c.width, ((y0 - P.top) / P.height) * c.height, ((x1 - x0) / P.width) * c.width, ((y1 - y0) / P.height) * c.height,
        );
        ctx.filter = 'none';
      }
      ctx.fillStyle = 'rgba(20,20,26,0.5)'; // tint
      ctx.fillRect(0, 0, c.width, c.height);
    };
    const start = () => { window.clearInterval(timer); timer = window.setInterval(paint, 100); };
    const stop = () => window.clearInterval(timer);
    const onPause = () => { stop(); paint(); };
    paint();
    if (!v.paused) start();
    v.addEventListener('play', start);
    v.addEventListener('pause', onPause);
    v.addEventListener('seeked', paint);
    return () => {
      stop();
      v.removeEventListener('play', start);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('seeked', paint);
    };
  }
}
