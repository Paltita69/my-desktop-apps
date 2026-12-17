import { useEffect, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';

/** One picture of the background (a blurred canvas or the plain cover); it fades in when it appears */
function Layer({ cover, mode, blur }: { cover: string; mode: 'blur' | 'cover'; blur: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (mode !== 'blur') return;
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
  return mode === 'blur'
    ? <canvas ref={cv} width={96} height={96} className="np-bg-img" />
    : <img src={convertFileSrc(cover)} alt="" draggable={false} className="np-bg-img" />;
}

/**
 * The cover as a background (full-screen player, or the whole window).
 *  - blur: the cover is drawn into a small canvas (with a blur whose amount is a setting) and stretched by the browser. The soft picture
 *    is made in a few milliseconds from the cover file each time the song or the amount changes; it is not saved anywhere, and
 *    there is no full-screen blur filter to repaint.
 *  - cover: the cover as it is, under a dim layer in the colour of the surface (darker in dark themes).
 * When the song changes the new picture fades in over the old one (a cross-fade) instead of replacing it at once.
 * With `move` the picture wanders slowly (a transform animation that runs on the GPU and is paused while nothing plays).
 * `base` puts an opaque layer under it, so nothing of the desktop shows through the window.
 */
export function CoverBackdrop({ cover, mode, move, blur, speed, base, className = '' }: {
  cover?: string; mode: 'blur' | 'cover'; move: boolean; blur: number; speed: number; base?: boolean; className?: string;
}) {
  const seq = useRef(0);
  const [layers, setLayers] = useState<{ key: number; cover: string }[]>(() => (cover ? [{ key: 0, cover }] : []));
  useEffect(() => {
    if (!cover) { setLayers([]); return; }
    setLayers((l) => (l[l.length - 1]?.cover === cover ? l : [...l.slice(-1), { key: ++seq.current, cover }]));
    // once the new picture has faded in, the old one goes
    const id = window.setTimeout(() => setLayers((l) => l.slice(-1)), 1100);
    return () => window.clearTimeout(id);
  }, [cover]);
  if (!cover) return null;
  return (
    <div className={`np-bg ${move ? 'np-bg-move' : ''} ${className}`} aria-hidden>
      {base && <div className="np-bg-base" />}
      <div className="np-bg-pan" style={{ ['--np-bg-dur' as string]: `${160 / Math.max(1, speed)}s`, ['--np-bg-steps' as string]: Math.max(30, Math.round((160 / Math.max(1, speed) / 4) * 15)) }}>
        {layers.map((l) => <Layer key={l.key} cover={l.cover} mode={mode} blur={blur} />)}
      </div>
      <div className="np-bg-dim" />
    </div>
  );
}
