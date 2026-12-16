import { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../lib/i18n';
import { Button, Modal, Slider } from './ui';
import { useStore } from '../lib/store';
import { engine } from '../lib/audio';
import { readAudioRaw, reveal, saveAudioBytes, trimTargetPath } from '../lib/tauri';

const MAX_SECONDS = 30 * 60;
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** 16-bit PCM WAV of the part [from, to] of a decoded song (stereo at most) */
function encodeWav(buf: AudioBuffer, from: number, to: number): Uint8Array {
  const sr = buf.sampleRate;
  const ch = Math.min(2, buf.numberOfChannels);
  const i0 = Math.floor(from * sr);
  const n = Math.max(0, Math.min(buf.length, Math.ceil(to * sr)) - i0);
  const out = new Uint8Array(44 + n * ch * 2);
  const dv = new DataView(out.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i0 + i]));
      dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return out;
}

/** Small editor to cut a part out of a song: pick start and end on the waveform, listen to it, save it as a new WAV next to the original */
export function TrimDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useStore((s) => s.byId[id]);
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  const [err, setErr] = useState('');
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const player = useRef<{ ac: AudioContext; src: AudioBufferSourceNode } | null>(null);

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
        const ac = new AudioContext();
        const b = await ac.decodeAudioData(raw);
        void ac.close();
        if (off) return;
        setBuf(b);
        setRange([0, b.duration]);
      } catch {
        if (!off) setErr(tr('trimFailed'));
      }
    })();
    return () => { off = true; stopPreview(); };
  }, []);

  // one bar per pixel column of the waveform
  const peaks = useMemo(() => {
    if (!buf) return null;
    const N = 700;
    const out = new Float32Array(N);
    const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c));
    const step = Math.max(1, Math.floor(buf.length / N));
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (const d of chans) for (let j = i * step; j < Math.min(buf.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(d[j]));
      out[i] = m;
    }
    return out;
  }, [buf]);

  useEffect(() => {
    const c = cv.current;
    const g = c?.getContext('2d');
    if (!c || !g || !peaks || !buf) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const rgb = getComputedStyle(document.documentElement).getPropertyValue('--fl-primary').trim().replace(/\s+/g, ',') || '96,165,250';
    const x0 = (range[0] / buf.duration) * w, x1 = (range[1] / buf.duration) * w;
    const bw = w / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const x = i * bw;
      const inside = x + bw >= x0 && x <= x1;
      g.fillStyle = inside ? `rgb(${rgb})` : `rgba(${rgb},0.25)`;
      const bh = Math.max(2, peaks[i] * h * 0.9);
      g.fillRect(x, (h - bh) / 2, Math.max(1, bw - 0.5), bh);
    }
    g.fillStyle = `rgb(${rgb})`;
    g.fillRect(Math.max(0, x0 - 1), 0, 2, h);
    g.fillRect(Math.min(w - 2, x1 - 1), 0, 2, h);
  }, [peaks, buf, range]);

  if (!t) return null;
  const dur = buf?.duration ?? 0;
  const setStart = (v: number) => { stopPreview(); setRange(([, e]) => [Math.min(v, e - 0.2), e]); };
  const setEnd = (v: number) => { stopPreview(); setRange(([s]) => [s, Math.max(v, s + 0.2)]); };

  const togglePreview = () => {
    if (!buf) return;
    if (playing) { stopPreview(); return; }
    engine.pause(); // the player and the preview must not play together
    const ac = new AudioContext();
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(ac.destination);
    src.onended = () => stopPreview();
    src.start(0, range[0], range[1] - range[0]);
    player.current = { ac, src };
    setPlaying(true);
  };

  const save = async () => {
    if (!buf) return;
    stopPreview();
    setBusy(true);
    try {
      const target = await trimTargetPath(t.path);
      await saveAudioBytes(target, encodeWav(buf, range[0], range[1]));
      const st = useStore.getState();
      await st.openPaths([target], false); // the new file joins the library
      const name = target.split(/[\\/]/).pop() ?? target;
      st.showToast(tr('trimDone', { name }), tr('showInFolder'), () => { void reveal(target); });
      onClose();
    } catch {
      useStore.getState().showToast(tr('trimFailed'), undefined, undefined, 'error');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={tr('trimTitle')} wide onClose={onClose}
      actions={<><Button variant="text" onClick={onClose} disabled={busy}>{tr('cancel')}</Button><Button icon="content_cut" onClick={save} disabled={!buf || busy}>{tr('trimSave')}</Button></>}
    >
      <div className="text-title-md truncate">{t.title}</div>
      <div className="text-body-sm text-on-surface-variant truncate mb-3">{t.artist}</div>
      {err ? (
        <div className="py-8 text-center text-on-surface-variant">{err}</div>
      ) : !buf ? (
        <div className="py-8 text-center text-on-surface-variant">{tr('trimLoading')}</div>
      ) : (
        <div className="space-y-4">
          <canvas ref={cv} className="w-full h-28 rounded-xl bg-surface-container" />
          <div className="grid grid-cols-2 gap-6">
            <div>
              <div className="flex justify-between text-label-md mb-1"><span>{tr('trimStart')}</span><span className="tabular-nums">{fmt(range[0])}</span></div>
              <Slider min={0} max={dur} step={0.1} value={range[0]} onChange={setStart} label={tr('trimStart')} />
            </div>
            <div>
              <div className="flex justify-between text-label-md mb-1"><span>{tr('trimEnd')}</span><span className="tabular-nums">{fmt(range[1])}</span></div>
              <Slider min={0} max={dur} step={0.1} value={range[1]} onChange={setEnd} label={tr('trimEnd')} />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="tonal" icon={playing ? 'pause' : 'play_arrow'} onClick={togglePreview}>{playing ? tr('trimStopPreview') : tr('trimPreview')}</Button>
            <span className="text-body-md tabular-nums text-on-surface-variant">{tr('trimLength', { t: fmt(range[1] - range[0]) })}</span>
          </div>
          <p className="text-body-sm text-on-surface-variant">{tr('trimNote')}</p>
        </div>
      )}
    </Modal>
  );
}
