import { useEffect, useRef } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';

/**
 * The cover as a background (full-screen player, or the whole window).
 *  - blur: the cover is drawn into a small canvas (with a blur whose amount is a setting) and stretched by the browser. The soft picture
 *    is made in a few milliseconds from the cover file each time the song or the amount changes; it is not saved anywhere, and
 *    there is no full-screen blur filter to repaint.
 *  - cover: the cover as it is, under a dim layer in the colour of the surface (darker in dark themes).
 * With `move` the picture drifts slowly (a transform animation that runs on the GPU and is paused while nothing plays).
 * `base` puts an opaque layer under it, so nothing of the desktop shows through the window.
 */
export function CoverBackdrop({ cover, mode, move, blur, speed, base, className = '' }: {
  cover?: string; mode: 'blur' | 'cover'; move: boolean; blur: number; speed: number; base?: boolean; className?: string;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (mode !== 'blur' || !cover) return;
    let off = false;
    const img = new Image();
    img.onload = () => {
      const c = cv.current;
      const g = c?.getContext('2d');
      if (off || !c || !g) return;
      const S = c.width;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      g.clearRect(0, 0, S, S);
      const px = Math.max(0, blur) * 1.5;
      g.filter = px > 0 ? `blur(${px}px)` : 'none';
      const bleed = Math.ceil(px * 1.5); // draw a little past the edges so the blur does not fade out there
      g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, -bleed, -bleed, S + bleed * 2, S + bleed * 2);
    };
    img.src = convertFileSrc(cover);
    return () => { off = true; };
  }, [cover, mode, blur]);
  if (!cover) return null;
  return (
    <div className={`np-bg ${move ? 'np-bg-move' : ''} ${className}`} aria-hidden>
      {base && <div className="np-bg-base" />}
      <div className="np-bg-pan" style={{ ['--np-bg-dur' as string]: `${70 / Math.max(1, speed)}s` }}>
        {mode === 'blur'
          ? <canvas key={cover} ref={cv} width={96} height={96} className="np-bg-img" />
          : <img key={cover} src={convertFileSrc(cover)} alt="" draggable={false} className="np-bg-img" />}
      </div>
      <div className="np-bg-dim" />
    </div>
  );
}
