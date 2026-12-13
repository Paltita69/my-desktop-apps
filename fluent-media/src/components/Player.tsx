import { useCallback, useEffect, useRef, useState } from 'react';
import { useCurrent, useStore } from '../lib/store';
import { useT } from '../lib/useT';
import { win } from '../lib/window';
import { Controls } from './Controls';
import { QueuePanel } from './QueuePanel';
import { VideoSurface } from './VideoSurface';
import { WindowControls } from './TitleBar';
import { IconButton, openMenuAt } from './ui';
import { buildVideoMenu } from '../lib/videoMenu';

export function Player() {
  const t = useT();
  const cur = useCurrent();
  const playing = useStore((s) => s.playing);
  const hideDelay = useStore((s) => s.settings.hideDelay);
  const showQueue = useStore((s) => s.showQueue);
  const mini = useStore((s) => s.mini);
  const liquid = useStore((s) => s.settings.backdrop === 'liquid');
  // very high bitrate video: the blur behind the bar is dropped (it would have to be redone for every frame of a heavy picture)
  const heavyVideo = useStore((s) => { const c = s.queue[s.index]; return !!c && s.duration > 0 && (c.size * 8) / s.duration > 25_000_000; });
  // leaving the player (back to the library, closing the video) also leaves full screen
  useEffect(() => () => { if (useStore.getState().fullscreen) void useStore.getState().toggleFullscreen(); }, []);
  const blocked = useStore((s) => !!s.dialog || !!s.menu);
  const [visible, setVisible] = useState(true);
  const timer = useRef<number>();
  const overUi = useRef(false);

  const wake = useCallback(() => {
    setVisible(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!overUi.current) setVisible(false);
    }, hideDelay);
  }, [hideDelay]);

  useEffect(() => {
    wake();
    return () => window.clearTimeout(timer.current);
  }, [wake, playing, blocked]);

  const show = visible || !playing || blocked;
  const st = useStore.getState();

  return (
    <div className="h-full flex bg-black" onMouseMove={wake} style={{ cursor: show ? undefined : 'none' }}>
      <div className="relative flex-1 min-w-0 h-full overflow-hidden" onContextMenu={(e) => openMenuAt(e, buildVideoMenu())}>
        <VideoSurface onActivity={wake} />

        {/* top overlay */}
        <div
          data-tauri-drag-region
          className={`absolute top-0 inset-x-0 h-16 pl-2 pr-0 flex items-start pt-0 gap-1 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          onMouseEnter={() => (overUi.current = true)} onMouseLeave={() => (overUi.current = false)}
        >
          {!mini && <IconButton icon="arrow_back" size="sm" className="mt-1" onDark title={t('back')} onClick={st.closeVideo} />}
          <div className="flex-1 min-w-0 pt-1.5 pl-1 pointer-events-none">
            <div className={`truncate text-white ${mini ? 'text-caption' : 'text-body'}`}>{cur?.name}</div>
          </div>
          {mini ? (
            <>
              <IconButton icon="open_in_full" size="sm" onDark title={t('exitMini')} onClick={() => void st.toggleMini()} />
              <IconButton icon="close" size="sm" onDark title={t('close')} onClick={() => void win().close()} />
            </>
          ) : (
            <WindowControls light />
          )}
        </div>

        {/* bottom overlay */}
        {liquid && !mini ? (
          // Liquid Glass: a floating glass pill; only the pill takes clicks, the rest of the strip lets them through to the video
          <div className={`absolute bottom-0 inset-x-0 px-6 pb-5 pt-10 pointer-events-none transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0'}`}>
            <div
              className={`lg-bar ${heavyVideo ? 'lg-lite' : ''} mx-auto max-w-[1040px] ${show ? 'pointer-events-auto' : 'pointer-events-none'}`}
              onMouseEnter={() => (overUi.current = true)} onMouseLeave={() => (overUi.current = false)}
              onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
            >
              <Controls glass />
            </div>
          </div>
        ) : (
          <div
            className={`absolute bottom-0 inset-x-0 pt-16 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-300 ${show ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            onMouseEnter={() => (overUi.current = true)} onMouseLeave={() => (overUi.current = false)}
            onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          >
            <Controls compact={mini} />
          </div>
        )}
      </div>
      {showQueue && !mini && <QueuePanel />}
    </div>
  );
}
