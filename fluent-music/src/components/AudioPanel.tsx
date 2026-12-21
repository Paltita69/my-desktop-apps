import { tr, type Key } from '../lib/i18n';
import { Chip, Slider, Switch } from './ui';
import { useStore } from '../lib/store';
import { EQ_LABELS, EQ_PRESETS, engine } from '../lib/audio';

/** Playback speed and equalizer controls: used by the Sound dialog and by the equalizer panel of the full-screen player */
export function AudioPanel() {
  const s = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const setGain = (i: number, v: number) => { const g = [...s.eqGains]; g[i] = v; update({ eqGains: g, eqPreset: 'custom' }); };
  const fx = engine.fxAvailable;
  return (
    <>
      <div className="mb-5">
        <div className="flex items-center justify-between mb-1"><span className="text-title-md">{tr('playbackSpeed')}</span><span className="text-label-lg text-primary">{s.playbackRate.toFixed(2)}×</span></div>
        <Slider min={0.5} max={2} step={0.05} value={s.playbackRate} onChange={(v) => update({ playbackRate: v })} label={tr('playbackSpeed')} format={(v) => `${v.toFixed(2)}×`} />
        <div className="flex gap-2 mt-2">{[0.75, 1, 1.25, 1.5, 2].map((r) => <Chip key={r} selected={s.playbackRate === r} onClick={() => update({ playbackRate: r })}>{r}×</Chip>)}</div>
      </div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-title-md">{tr('eqTitle')}</span>
        <Switch checked={s.eqEnabled} onChange={(v) => update({ eqEnabled: v })} />
      </div>
      {!fx && <div className="mb-3 p-3 rounded-xl bg-error-container text-on-error-container text-body-md">{tr('eqUnavailable')}</div>}
      <div className={`${s.eqEnabled && fx ? '' : 'opacity-50 pointer-events-none'} transition-opacity`}>
        <div className="flex gap-2 flex-wrap mb-4">
          {Object.keys(EQ_PRESETS).map((p) => <Chip key={p} selected={s.eqPreset === p} onClick={() => update({ eqGains: EQ_PRESETS[p], eqPreset: p })}>{p === 'custom' ? tr('eqCustom') : tr(`eq_${p}` as Key)}</Chip>)}
        </div>
        <div className="flex justify-between gap-1 px-2">
          {EQ_LABELS.map((l, i) => (
            <div key={l} className="flex flex-col items-center gap-2">
              <span className="text-label-md text-on-surface-variant tabular-nums w-8 text-center">{s.eqGains[i] > 0 ? '+' : ''}{s.eqGains[i]}</span>
              <div className="relative w-6 h-36">
                <div className="absolute left-1/2 top-1/2 w-36 h-6 -translate-x-1/2 -translate-y-1/2 -rotate-90">
                  <Slider size="sm" min={-12} max={12} step={1} value={s.eqGains[i]} onChange={(v) => setGain(i, v)} label={tr('band', { l })} />
                </div>
              </div>
              <span className="text-label-md text-on-surface-variant">{l}</span>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <div className="flex justify-between"><span className="text-title-sm">Preamp</span><span className="text-label-lg text-primary">{s.preamp > 0 ? '+' : ''}{s.preamp} dB</span></div>
          <Slider min={-12} max={12} step={1} value={s.preamp} onChange={(v) => update({ preamp: v })} label="Preamp" format={(v) => `${v > 0 ? '+' : ''}${v} dB`} />
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-title-md">{tr('limiter')}</div>
          <div className="text-body-sm text-on-surface-variant">{tr('limiterDesc')}</div>
        </div>
        <Switch checked={s.limiter} onChange={(v) => update({ limiter: v })} />
      </div>
    </>
  );
}
