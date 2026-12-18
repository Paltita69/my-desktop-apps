import { useEffect, useRef, useState } from 'react';
import { coverUrlOf, loadCover, restoreCover, useCover } from '../lib/cover';
import { useStore } from '../lib/store';
import { assetUrl } from '../lib/tauri';
import type { Track } from '../lib/types';
import { Icon } from './ui';

/** Cover art. Loads when it scrolls into view, fades in, and repairs itself if the cached image file is missing. */
export function Cover({ track, className = '', iconSize = 24, round = false, eager = false }: { track?: Track; className?: string; iconSize?: number; round?: boolean; eager?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(eager);
  const [override, setOverride] = useState<{ id: string; url: string } | null>(null);
  // state is keyed by the image URL, so a cached image that finishes loading early can never be "reset" back to the skeleton
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const tried = useRef('');

  useEffect(() => {
    if (eager || !ref.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setVisible(true), io.disconnect()), { rootMargin: '160px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [eager]);

  const url = useCover(track, visible);
  const src = override && override.id === track?.id ? override.url : url;
  const failed = !!src && failedSrc === src;
  const loaded = !!src && loadedSrc === src;

  const onError = () => {
    if (!track || tried.current === track.id) return setFailedSrc(src);
    tried.current = track.id;
    // the cached file is gone (cache cleaned / library imported from an older build): extract it again
    void restoreCover(track).then((file) => {
      if (!file) return setFailedSrc(src);
      useStore.getState().setTrackCover(track.id, file);
      setOverride({ id: track.id, url: assetUrl(file) });
    });
  };

  return (
    <div ref={ref} className={`relative overflow-hidden ${loaded ? '' : 'bg-secondary-container'} text-on-secondary-container flex items-center justify-center shrink-0 ${round ? 'rounded-full' : ''} ${className}`}>
      {!(src && !failed) ? (
        <Icon name="music_note" size={iconSize} fill />
      ) : (
        <>
          {!loaded && <div className="absolute inset-0 skeleton" />}
          <img
            key={`${track?.id}-${src}`} src={src} alt="" decoding="async" draggable={false} ref={(el) => { if (el && el.complete && el.naturalWidth > 0) setLoadedSrc(src); }}
            onLoad={() => setLoadedSrc(src)} onError={onError}
            className={`absolute -inset-px w-[calc(100%+2px)] h-[calc(100%+2px)] max-w-none object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          />
        </>
      )}
    </div>
  );
}

/**
 * Cover for the big full-screen view: when the song changes the old picture stays until the new one is loaded and decoded,
 * then the new one fades in over it. So there is never a grey box or a skeleton in between.
 */
export function CrossCover({ track, className = '', iconSize = 96 }: { track: Track; className?: string; iconSize?: number }) {
  const seq = useRef(0);
  // `url` is set only when the picture is already decoded: those layers are a plain <img> (no loading state, so nothing can flash)
  const [layers, setLayers] = useState<{ key: number; track: Track; url: string | null; fresh: boolean }[]>(() => [{ key: 0, track, url: null, fresh: false }]);
  const cleanup = useRef(0);
  useEffect(() => {
    let alive = true;
    const direct = coverUrlOf(track);
    void (direct !== undefined ? Promise.resolve(direct) : loadCover(track)).then(async (u) => {
      let ready: string | null = null;
      if (u) {
        const img = new Image();
        img.src = u;
        try { await img.decode(); ready = u; } catch { /* missing file: the Cover below repairs it */ }
      }
      if (!alive) return;
      setLayers((l) => (l[l.length - 1]?.track.id === track.id && l[l.length - 1]?.track.cover === track.cover && l.length === 1 ? l : [...l.slice(-1), { key: ++seq.current, track, url: ready, fresh: true }]));
      window.clearTimeout(cleanup.current);
      cleanup.current = window.setTimeout(() => setLayers((l) => l.slice(-1)), 420);
    });
    return () => { alive = false; };
  }, [track.id, track.cover]);
  useEffect(() => () => window.clearTimeout(cleanup.current), []);
  return (
    <div className={`relative overflow-hidden ${className}`}>
      {layers.map((l) => (
        <div key={l.key} className={`absolute inset-0 ${l.fresh ? 'np-xfade' : ''}`}>
          {l.url ? (
            <img src={l.url} alt="" draggable={false} className="absolute -inset-px w-[calc(100%+2px)] h-[calc(100%+2px)] max-w-none object-cover" />
          ) : (
            <Cover track={l.track} eager iconSize={iconSize} className="w-full h-full" />
          )}
        </div>
      ))}
    </div>
  );
}
