import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { useStore } from '../lib/store';
import { activeCues, toRich, type RichSeg } from '../lib/subtitles';
import type { Cue } from '../lib/types';

function renderSegs(lines: RichSeg[][]) {
  return lines.map((segs, li) => (
    <div key={li}>
      {segs.map((s, i) => (
        <span key={i} style={{ fontStyle: s.i ? 'italic' : undefined, fontWeight: s.b ? 700 : undefined, textDecoration: s.u ? 'underline' : undefined }}>{s.text}</span>
      ))}
    </div>
  ));
}

/** Subtitle overlay: synced to the video with a light 10 Hz check (the video's own timeupdate only fires 4 times a second) */
export function SubtitleOverlay({ compact }: { compact?: boolean }) {
  const cues = useStore((s) => s.subCues);
  const delay = useStore((s) => s.subDelay);
  const style = useStore((s) => s.settings.sub);
  const playing = useStore((s) => s.playing);
  const [active, setActive] = useState<Cue[]>([]);
  const lastKey = useRef('');

  useEffect(() => {
    lastKey.current = '';
    if (!cues.length) { setActive([]); return; }
    let timer = 0;
    const tick = () => {
      const t = (engine.el?.currentTime ?? 0) - delay / 1000;
      const list = activeCues(cues, t);
      const key = list.map((c) => c.start).join(',');
      if (key !== lastKey.current) {
        lastKey.current = key;
        setActive(list);
      }
      // ten checks a second while playing (a subtitle can be off by at most 100 ms); paused, only seeks matter so a slow poll is enough
      timer = window.setTimeout(tick, playing ? 100 : 200);
    };
    tick();
    return () => clearTimeout(timer);
  }, [cues, delay, playing]);

  if (!active.length) return null;
  const size = (compact ? 1.1 : 2.1) * (style.size / 100);
  const bg = style.bg === 'box' ? `rgba(0,0,0,${style.opacity})` : 'transparent';
  const shadow = style.bg === 'none' ? 'none' : '0 0 4px #000, 0 0 8px #000, 1px 1px 2px #000, -1px -1px 2px #000';
  return (
    <div className="absolute inset-x-0 flex justify-center pointer-events-none px-[8%]" style={{ bottom: `${style.bottom}%` }}>
      <div className="text-center leading-snug rounded-lg" style={{ fontSize: `${size}vw`, color: style.color, background: bg, textShadow: shadow, padding: style.bg === 'box' ? '0.15em 0.5em' : 0 }}>
        {active.map((c, i) => <div key={i}>{renderSegs(toRich(c.text))}</div>)}
      </div>
    </div>
  );
}
