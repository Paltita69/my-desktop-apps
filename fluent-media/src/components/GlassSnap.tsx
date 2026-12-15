import { useEffect, useRef } from 'react';
import { engine } from '../lib/engine';

/**
 * Frosted background for the playback bar without any live blur: a very small picture (48x8 px) of the part of the video that lies
 * behind the bar is redrawn a few times a second and stretched by the browser, which smooths it (that stretch is the "blur").
 * The dark tint is painted into the same tiny picture. The cost is one tiny drawImage about four times a second, and nothing at all while
 * the bar is hidden (this component is not mounted then) or the video is paused (it is drawn once).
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
    c.width = 48;
    c.height = 8;
    ctx.imageSmoothingQuality = 'high';
    let timer = 0;

    const paint = () => {
      const bar = c.parentElement;
      if (!bar || document.hidden || !v.videoWidth) return;
      const P = bar.getBoundingClientRect();
      const V = v.getBoundingClientRect();
      if (P.width < 2 || V.width < 2) return;
      // where the picture really is inside the video element (object-fit)
      const fit = getComputedStyle(v).objectFit;
      const ar = v.videoWidth / v.videoHeight;
      let fw = V.width, fh = V.height;
      if (fit === 'contain' || fit === 'scale-down') { if (V.width / V.height > ar) fw = V.height * ar; else fh = V.width / ar; }
      else if (fit === 'cover') { if (V.width / V.height > ar) fh = V.width / ar; else fw = V.height * ar; }
      const fl = V.left + (V.width - fw) / 2, ft = V.top + (V.height - fh) / 2;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, c.width, c.height);
      const x0 = Math.max(P.left, fl), y0 = Math.max(P.top, ft), x1 = Math.min(P.right, fl + fw), y1 = Math.min(P.bottom, ft + fh);
      if (x1 > x0 && y1 > y0) {
        ctx.filter = 'saturate(1.5)';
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
    const start = () => { window.clearInterval(timer); timer = window.setInterval(paint, 250); };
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
