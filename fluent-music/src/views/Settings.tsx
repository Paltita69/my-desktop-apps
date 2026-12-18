import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { getActiveLang, tr } from '../lib/i18n';
import { Button, Chip, Icon, Logo, Segmented, Select, Slider, Switch } from '../components/ui';
import { engine } from '../lib/audio';
import { backdropSupport, getBackupDir, openFolder, scrobbleValidate, type BackdropSupport } from '../lib/tauri';
import { ACCENT_COLORS, SYSTEM_ACCENT, resolveAccent } from '../lib/theme';
import { BACKDROPS, type BackdropKind } from '../lib/types';
import { useDerived, useStore } from '../lib/store';
import { fmtSize } from '../lib/utils';
import { ScrollPage } from '../components/ScrollPage';

/* ───────────── building blocks ───────────── */

function Section({ id, title, icon, children }: { id: string; title: string; icon: string; children: ReactNode }) {
  return (
    <section id={`set-${id}`} className="mb-6">
      <h2 className="flex items-center gap-2 px-1 mb-3 text-title-md"><Icon name={icon} size={20} className="text-primary" />{title}</h2>
      <div className="fl-card overflow-hidden divide-y divide-card-stroke">{children}</div>
    </section>
  );
}

/** A settings row: title + description on the left, control on the right (wraps below on narrow windows) */
function Row({ title, desc, children, tone }: { title: string; desc?: string; children?: ReactNode; tone?: 'danger' }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-2.5 min-h-[56px] ${tone === 'danger' ? 'bg-error-container/40' : ''}`}>
      <div className="flex-1 min-w-[220px]">
        <div className={`text-body-lg ${tone === 'danger' ? 'text-error' : 'text-on-surface'}`}>{title}</div>
        {desc && <div className="text-body-md text-on-surface-variant mt-0.5">{desc}</div>}
      </div>
      {children && <div className="shrink-0 flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** A row whose whole surface toggles the switch (bigger click target, keyboard friendly) */
function ToggleRow({ title, desc, checked, onChange }: { title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation(); // Space must not start / pause the music here
      onChange(!checked);
    }
  };
  return (
    <div
      role="switch" aria-checked={checked} aria-label={title} tabIndex={0} onClick={() => onChange(!checked)} onKeyDown={onKey}
      className="flex items-center gap-6 px-4 py-2.5 min-h-[56px] cursor-default select-none outline-none transition-colors duration-fast hover:bg-subtle active:bg-subtle-2 focus-visible:bg-subtle"
    >
      <div className="flex-1 min-w-0">
        <div className="text-body-lg text-on-surface">{title}</div>
        {desc && <div className="text-body-md text-on-surface-variant mt-0.5">{desc}</div>}
      </div>
      <Switch checked={checked} decorative />
    </div>
  );
}

/** Row with a full-width control underneath (colour grid, font list…) */
function BlockRow({ title, desc, aside, children }: { title: string; desc?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="min-w-0">
          <div className="text-body-lg text-on-surface">{title}</div>
          {desc && <div className="text-body-md text-on-surface-variant mt-0.5">{desc}</div>}
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
};

const accentName = (c: { en: string; vi: string; es: string }) => { const l = getActiveLang(); return l === 'vi' ? c.vi : l === 'es' ? c.es : c.en; };

const colorName = (hex: string) => {
  const c = ACCENT_COLORS.find((m) => m.hex.toLowerCase() === hex.toLowerCase());
  return c ? accentName(c) : tr('customColor');
};

function Stat({ value, label, icon }: { value: string | number; label: string; icon: string }) {
  return (
    <div className="rounded-lg bg-ctl border border-card-stroke px-3 py-2.5 flex items-center gap-3 min-w-0">
      <span className="w-8 h-8 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center shrink-0"><Icon name={icon} size={16} /></span>
      <div className="min-w-0">
        <div className="text-title-sm truncate tabular-nums">{value}</div>
        <div className="text-body-sm text-on-surface-variant truncate">{label}</div>
      </div>
    </div>
  );
}

/** Audio output picker: lists the devices the system offers and follows plug / unplug */
function OutputDevice() {
  const device = useStore((st) => st.settings.audioDevice);
  const update = useStore((st) => st.updateSettings);
  const [list, setList] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void engine.listOutputDevices().then((l) => alive && setList(l));
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => { alive = false; navigator.mediaDevices?.removeEventListener?.('devicechange', load); };
  }, []);
  const options = list.some((d) => d.id === '') ? list : [{ id: '', label: tr('deviceDefault') }, ...list];
  // the saved device may be unplugged right now: keep it visible instead of silently showing another one
  const known = options.some((d) => d.id === device);
  const all = known ? options : [...options, { id: device, label: tr('deviceMissing') }];
  return <Select label={tr('audioOutput')} icon="speaker" value={device} onChange={(v) => update({ audioDevice: v })} options={all.map((d) => ({ value: d.id, label: d.label }))} minWidth={260} />;
}


/** A small picture of each window effect (a mini app window over a wallpaper), so the choice is visible before it is applied */
function MaterialPreview({ kind }: { kind: BackdropKind }) {
  const wall = 'linear-gradient(120deg, #2f6fdc 0%, #7a4fc4 52%, #ef7f5c 100%)';
  const dim = 'linear-gradient(120deg, #17284d 0%, #2a1a40 52%, #4a2a22 100%)';
  const line = 'absolute h-1.5 rounded-full bg-white/35';
  const text = (
    <>
      <span className="absolute left-[7%] top-[26%] w-[3px] h-2.5 rounded-full bg-primary" />
      <span className={line} style={{ left: '17%', top: '26%', width: '46%' }} />
      <span className={line} style={{ left: '17%', top: '42%', width: '30%' }} />
      <span className={line} style={{ left: '17%', top: '58%', width: '38%' }} />
    </>
  );
  const blobs = (
    <>
      <span className="absolute w-7 h-7 rounded-full bg-[#f5b72e] blur-[7px]" style={{ left: '22%', top: '34%' }} />
      <span className="absolute w-6 h-6 rounded-full bg-[#10b981] blur-[7px]" style={{ right: '16%', top: '48%' }} />
    </>
  );
  return (
    <span className="block h-[92px] rounded-lg overflow-hidden relative border border-card-stroke" style={{ background: kind === 'smoke' ? dim : wall }} aria-hidden>
      {kind === 'mica' && <span className="absolute left-[7%] right-0 top-[11%] bottom-0 rounded-tl-lg bg-[#2b2b2b]/75 dark:bg-[#202020]/80 border border-white/10 overflow-hidden"><span className="absolute inset-x-0 top-0 h-3 bg-black/20" />{text}</span>}
      {kind === 'mica-alt' && <span className="absolute left-[7%] right-[7%] top-[11%] bottom-0 rounded-t-lg bg-[#2b2b2b]/85 border border-white/10 shadow-md overflow-hidden"><span className="absolute inset-x-0 top-0 h-3 bg-black/35" />{text}<span className="absolute inset-0 -z-10 bg-black/30" /></span>}
      {kind === 'acrylic' && <>{blobs}<span className="absolute left-[7%] right-0 top-[11%] bottom-0 rounded-tl-lg bg-white/15 backdrop-blur-[3px] border border-white/30 overflow-hidden"><span className="absolute inset-x-0 top-0 h-3 bg-white/10" />{text}</span></>}
      {kind === 'liquid' && <>{blobs}<span className="absolute left-[7%] right-[7%] top-[14%] bottom-[10%] rounded-2xl bg-gradient-to-br from-white/45 to-white/10 backdrop-blur-[3px] border border-white/60 shadow-[inset_0_1.5px_0_rgba(255,255,255,.8)] overflow-hidden">{text}</span></>}
      {kind === 'smoke' && <span className="absolute left-[14%] right-[14%] top-[18%] bottom-[16%] rounded-lg bg-[#2a2a2a]/95 border border-white/10 shadow-[0_8px_18px_rgba(0,0,0,.5)] overflow-hidden">{text}</span>}
    </span>
  );
}

/** Window effect picker: four cards, each with a preview, a short description and a check on the chosen one */
function BackdropRow() {
  const kind = useStore((st) => st.settings.backdrop);
  const applied = useStore((st) => st.backdropApplied);
  const update = useStore((st) => st.updateSettings);
  const [support, setSupport] = useState<BackdropSupport | null>(null);
  useEffect(() => { void backdropSupport().then(setSupport); }, []);
  const names: Record<BackdropKind, string> = { mica: tr('backdropMica'), 'mica-alt': tr('backdropMicaAlt'), acrylic: tr('backdropAcrylic'), liquid: tr('backdropLiquid'), smoke: tr('backdropSmoke') };
  const hints: Record<BackdropKind, string> = { mica: tr('backdropHintMica'), 'mica-alt': tr('backdropHintMicaAlt'), acrylic: tr('backdropHintAcrylic'), liquid: tr('backdropHintLiquid'), smoke: tr('backdropHintSmoke') };
  const ok = (k: BackdropKind) => !support || (k === 'mica' ? support.mica : k === 'mica-alt' ? support.micaAlt : k === 'acrylic' || k === 'liquid' ? support.acrylic || support.blur : true);
  const note = applied === 'none'
    ? tr('backdropFallback', { kind: names[kind] })
    : kind === 'mica-alt' && applied === 'mica' ? `${tr('backdropFallback', { kind: names[kind] }).split('.')[0]}. ${tr('backdropAppliedAs', { kind: names.mica })}` : '';
  return (
    <BlockRow title={tr('backdropTitle')} desc={tr('backdropDesc')}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label={tr('backdropTitle')}>
        {BACKDROPS.map((k) => {
          const on = kind === k;
          return (
            <button
              key={k} type="button" role="radio" aria-checked={on} onClick={() => update({ backdrop: k })} disabled={!ok(k)}
              className={`relative text-left rounded-xl border p-2.5 transition-colors duration-fast focus-ring disabled:opacity-40 ${on ? 'border-primary bg-primary-container/60' : 'border-card-stroke bg-ctl hover:bg-ctl-hover'}`}
            >
              <MaterialPreview kind={k} />
              {on && <span className="absolute top-4 right-4 w-5 h-5 rounded-full bg-primary text-on-primary flex items-center justify-center animate-pop"><Icon name="check" size={14} /></span>}
              <span className="flex items-center gap-2 mt-2.5 px-0.5">
                <span className="text-body-lg font-semibold">{names[k]}</span>
                {k === 'mica' && <span className="fl-badge !bg-primary-container !text-on-primary-container">{tr('default')}</span>}
              </span>
              <span className="block text-body-md text-on-surface-variant mt-0.5 px-0.5">{hints[k]}</span>
            </button>
          );
        })}
      </div>
      {note && <div className="mt-3 rounded-lg bg-warning-container text-on-surface px-3 py-2 flex gap-2 text-body-md"><Icon name="info" size={16} className="shrink-0 mt-0.5 text-warning" />{note}</div>}
    </BlockRow>
  );
}

/** ListenBrainz token field + test button */
function ScrobbleToken() {
  const token = useStore((st) => st.settings.scrobbleToken);
  const update = useStore((st) => st.updateSettings);
  const [busy, setBusy] = useState(false);
  const test = async () => {
    const toast = useStore.getState().showToast;
    setBusy(true);
    try {
      const user = await scrobbleValidate(token);
      toast(tr('scrobbleOk', { u: user || '✓' }), undefined, undefined, 'success');
    } catch {
      toast(tr('scrobbleBad'), undefined, undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <input
        type="password" value={token} onChange={(e) => update({ scrobbleToken: e.target.value.trim() })} placeholder={tr('scrobbleToken')} aria-label={tr('scrobbleToken')}
        autoComplete="off" spellCheck={false}
        className="fl-input w-[260px] max-w-full text-body-lg select-text"
      />
      <Button variant="tonal" icon="check_circle" disabled={busy || !token} onClick={test}>{tr('scrobbleTest')}</Button>
    </>
  );
}

/* ───────────── page ───────────── */

const AUTHOR = 'minhtrong67';


const JUMPS: { id: string; icon: string; label: () => string }[] = [
  { id: 'general', icon: 'settings', label: () => tr('generalSection') },
  { id: 'appearance', icon: 'palette', label: () => tr('appearance') },
  { id: 'playback', icon: 'graphic_eq', label: () => tr('playbackSection') },
  { id: 'library', icon: 'library_music', label: () => tr('librarySection') },
  { id: 'online', icon: 'radio', label: () => tr('scrobbleSection') },
  { id: 'about', icon: 'info', label: () => tr('aboutSection') },
];

const TAB_KEY = 'fm-settings-tab';
const loadTab = () => { try { const v = localStorage.getItem(TAB_KEY); return JUMPS.some((j) => j.id === v) ? (v as string) : 'general'; } catch { return 'general'; } };

/** Category list (left on wide windows, a chip row on narrow ones) */
function SettingsNav({ tab, onTab }: { tab: string; onTab: (id: string) => void }) {
  return (
    <>
      <nav aria-label={tr('navSettings')} className="hidden md:flex w-56 shrink-0 flex-col gap-0.5 pt-1">
        {JUMPS.map((j) => {
          const on = tab === j.id;
          return (
            <button
              key={j.id} type="button" aria-current={on ? 'page' : undefined} onClick={() => onTab(j.id)}
              className={`relative h-10 px-3 rounded-lg flex items-center gap-3 text-body-lg text-left transition-colors duration-fast focus-ring ${on ? 'bg-subtle text-on-surface font-medium' : 'text-on-surface hover:bg-subtle'}`}
            >
              {on && <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-primary" />}
              <Icon name={j.icon} size={18} className={on ? 'text-primary' : 'text-on-surface-variant'} />
              <span className="truncate">{j.label()}</span>
            </button>
          );
        })}
      </nav>
      <nav aria-label={tr('navSettings')} className="md:hidden flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none]">
        {JUMPS.map((j) => <Chip key={j.id} icon={j.icon} selected={tab === j.id} onClick={() => onTab(j.id)}>{j.label()}</Chip>)}
      </nav>
    </>
  );
}

export function SettingsView() {
  const [tab, setTabState] = useState(loadTab);
  const setTab = (id: string) => { setTabState(id); try { localStorage.setItem(TAB_KEY, id); } catch { /* ignore */ } };
  const s = useStore((st) => st.settings);
  const update = useStore((st) => st.updateSettings);
  const st = useStore.getState();
  const { all, albums, artists } = useDerived();
  const playlists = useStore((x) => x.playlists);
  const size = all.reduce((a, t) => a + t.size, 0);
  const isSystem = s.seedColor === SYSTEM_ACCENT;
  const seed = isSystem ? SYSTEM_ACCENT : s.seedColor.toUpperCase();
  const isCustom = !isSystem && !ACCENT_COLORS.some((c) => c.hex.toLowerCase() === seed.toLowerCase());

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-7 pb-3 shrink-0">
        <h1 className="text-headline-lg">{tr('navSettings')}</h1>
        <p className="text-body-md text-on-surface-variant mt-0.5">{tr('settingsSub')}</p>
      </div>
      <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-x-6 px-8 pb-2">
        <SettingsNav tab={tab} onTab={setTab} />
        <div className="flex-1 min-w-0 min-h-0">
        <ScrollPage className="pr-2">
      <div key={tab} className="max-w-3xl pb-10 animate-fade-in">

        {/* General */}
        {tab === 'general' && <Section id="general" title={tr('generalSection')} icon="settings">
          <Row title={tr('language')} desc={tr('languageDesc')}>
            <Segmented value={s.language} onChange={(v) => update({ language: v })} options={[{ value: 'auto', label: tr('langAuto') }, { value: 'en', label: 'English' }, { value: 'vi', label: 'Tiếng Việt' }, { value: 'es', label: 'Español' }]} />
          </Row>
          <Row title={tr('startMode')} desc={tr('startModeDesc')}>
            <Segmented value={s.startMode} onChange={(v) => update({ startMode: v })} options={[{ value: 'remember', label: tr('startModeRemember'), icon: 'straighten' }, { value: 'maximized', label: tr('startModeMaximized'), icon: 'fit_screen' }]} />
          </Row>
          <ToggleRow title={tr('closeToTray')} desc={tr('closeToTrayDesc')} checked={s.closeToTray} onChange={(v) => update({ closeToTray: v })} />
          <ToggleRow title={tr('alwaysOnTop')} desc={tr('alwaysOnTopDesc')} checked={s.alwaysOnTop} onChange={(v) => update({ alwaysOnTop: v })} />
        </Section>}

        {/* Appearance */}
        {tab === 'appearance' && <Section id="appearance" title={tr('appearance')} icon="palette">
          <Row title={tr('colorMode')} desc={tr('themeModeDesc')}>
            <Segmented value={s.themeMode} onChange={(v) => update({ themeMode: v })} options={[{ value: 'system', label: tr('themeSystem'), icon: 'brightness_auto' }, { value: 'light', label: tr('themeLight'), icon: 'light_mode' }, { value: 'dark', label: tr('themeDark'), icon: 'dark_mode' }]} />
          </Row>

          <BlockRow
            title={tr('themeColor')} desc={tr('themeColorDesc')}
            aside={
              <span className="shrink-0 inline-flex items-center gap-2 h-8 pl-2 pr-3 rounded-lg bg-ctl border border-card-stroke text-body-lg">
                <span className="w-4 h-4 rounded-full ring-1 ring-outline-variant" style={{ background: resolveAccent(seed) }} />
                {isSystem ? tr('accentSystem') : colorName(seed)}
              </span>
            }
          >
            <button
              type="button" aria-pressed={isSystem} onClick={() => update({ seedColor: SYSTEM_ACCENT })}
              className={`w-full flex items-center gap-3 rounded-lg border px-3 py-2.5 mb-3 text-left transition-colors duration-fast focus-ring ${isSystem ? 'bg-primary-container border-primary/60' : 'bg-ctl border-card-stroke hover:bg-ctl-hover'}`}
            >
              <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-white" style={{ background: resolveAccent(SYSTEM_ACCENT) }}><Icon name="window" size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-body-lg font-medium">{tr('accentSystem')}</span>
                <span className="block text-body-sm text-on-surface-variant">{tr('accentSystemDesc')}</span>
              </span>
              {isSystem && <Icon name="check_circle" fill size={18} className="text-primary shrink-0" />}
            </button>
            <div className="grid grid-cols-8 gap-2.5">
              {ACCENT_COLORS.map((c) => {
                const on = !isSystem && c.hex.toLowerCase() === seed.toLowerCase();
                const name = accentName(c);
                return (
                  <button
                    key={c.hex} type="button" title={name} aria-label={name} aria-pressed={on}
                    onClick={() => update({ seedColor: c.hex })} style={{ background: c.hex }}
                    className={`relative aspect-square rounded-lg flex items-center justify-center transition-transform duration-fast hover:scale-105 active:scale-95 focus-ring ${on ? 'ring-2 ring-offset-2 ring-offset-surface-container-lowest ring-on-surface' : ''}`}
                  >
                    {on && <Icon name="check" size={18} className={`animate-pop ${isLight(c.hex) ? 'text-black/80' : 'text-white'}`} />}
                  </button>
                );
              })}
              <label
                title={tr('customColor')}
                className={`relative aspect-square rounded-lg border flex items-center justify-center cursor-default transition-transform duration-fast hover:scale-105 focus-within:outline focus-within:outline-2 ${isCustom ? 'border-transparent ring-2 ring-offset-2 ring-offset-surface-container-lowest ring-on-surface' : 'border-outline text-on-surface-variant hover:bg-subtle'}`}
                style={isCustom ? { background: seed } : undefined}
              >
                <Icon name="colorize" size={16} className={isCustom ? (isLight(seed) ? 'text-black/80' : 'text-white') : ''} />
                <input type="color" className="absolute inset-0 opacity-0 cursor-default" aria-label={tr('customColor')} value={resolveAccent(seed).toLowerCase()} onChange={(e) => update({ seedColor: e.target.value.toUpperCase() })} />
              </label>
            </div>
          </BlockRow>

          <Row title={tr('motion')} desc={tr('motionDesc')}>
            <Segmented value={s.motion} onChange={(v) => update({ motion: v })} options={[{ value: 'system', label: tr('themeSystem') }, { value: 'on', label: tr('motionOn') }, { value: 'off', label: tr('motionOff') }]} />
          </Row>
          <Row title={tr('textSize')} desc={tr('textSizeDesc')}>
            <Segmented value={s.textSize} onChange={(v) => update({ textSize: v })} options={[{ value: 'small', label: tr('sizeSmall') }, { value: 'medium', label: tr('sizeMedium') }, { value: 'large', label: tr('sizeLarge') }]} />
          </Row>
          <BackdropRow />
          <ToggleRow title={tr('dynamicColor')} desc={tr('dynamicColorDesc')} checked={s.dynamicColor} onChange={(v) => update({ dynamicColor: v })} />
          <ToggleRow title={tr('npEffect')} desc={tr('npEffectDesc')} checked={s.npEffect} onChange={(v) => update({ npEffect: v })} />
          <Row title={tr('npViz')} desc={tr('npVizDesc')}>
            <Select value={s.npViz} onChange={(v) => update({ npViz: v })} label={tr('npViz')} icon="equalizer" minWidth={170} options={[{ value: 'capsules', label: tr('vizCapsules') }, { value: 'wave', label: tr('vizWave') }, { value: 'aurora', label: tr('vizAurora') }, { value: 'bubbles', label: tr('vizBubbles') }, { value: 'dots', label: tr('vizDots') }, { value: 'bars', label: tr('vizBars') }]} />
          </Row>
          <Row title={tr('npBg')} desc={tr('npBgDesc')}>
            <Segmented value={s.npBg} onChange={(v) => update({ npBg: v })} options={[{ value: 'glow', label: tr('bgGlow') }, { value: 'blur', label: tr('bgBlur') }, { value: 'cover', label: tr('bgCover') }]} />
          </Row>
          <ToggleRow title={tr('npBgMove')} desc={tr('npBgMoveDesc')} checked={s.npBgMove} onChange={(v) => update({ npBgMove: v })} />
          <Row title={tr('npBgSpeed')} desc={tr('npBgSpeedDesc')}>
            <div className="w-[220px]"><Slider min={1} max={10} step={1} value={s.npBgSpeed} onChange={(v) => update({ npBgSpeed: v })} label={tr('npBgSpeed')} format={(v) => `${v}`} /></div>
          </Row>
          <Row title={tr('npBgBlur')} desc={tr('npBgBlurDesc')}>
            <div className="w-[220px]"><Slider min={0} max={10} step={1} value={s.npBgBlur} onChange={(v) => update({ npBgBlur: v })} label={tr('npBgBlur')} format={(v) => `${v}`} /></div>
          </Row>
          <ToggleRow title={tr('uiCoverBg')} desc={tr('uiCoverBgDesc')} checked={s.uiCoverBg} onChange={(v) => update({ uiCoverBg: v })} />
          <ToggleRow title={tr('opaque')} desc={tr('opaqueDesc')} checked={s.opaque} onChange={(v) => update({ opaque: v })} />
          <Row title={tr('npTab')} desc={tr('npTabDesc')}>
            <Segmented value={s.npTab} onChange={(v) => update({ npTab: v })} options={[{ value: 'none', label: tr('npTabNone'), icon: 'close' }, { value: 'lyrics', label: tr('tabLyrics'), icon: 'lyrics' }, { value: 'viz', label: tr('tabEffects'), icon: 'equalizer' }, { value: 'queue', label: tr('tabQueue'), icon: 'queue_music' }]} />
          </Row>
          <Row title={tr('npLayout')} desc={tr('npLayoutDesc')}>
            <Segmented value={s.npLayout} onChange={(v) => update({ npLayout: v })} options={[{ value: 'side', label: tr('npLayoutSide') }, { value: 'classic', label: tr('npLayoutClassic') }]} />
          </Row>
          <Row title={tr('npPlayer')} desc={tr('npPlayerDesc')}>
            <Segmented value={s.npPlayer} onChange={(v) => update({ npPlayer: v })} options={[{ value: 'glass', label: tr('npPlayerGlass') }, { value: 'wave', label: tr('npPlayerWave') }]} />
          </Row>
          <Row title={tr('npPanel')} desc={tr('npPanelDesc')}>
            <Segmented value={s.npPanel} onChange={(v) => update({ npPanel: v })} options={[{ value: 'flat', label: tr('npPanelFlat') }, { value: 'glass', label: tr('npPanelGlass') }]} />
          </Row>
          {s.npPanel === 'flat' && (
            <Row title={tr('npPanelOpacity')} desc={tr('npPanelOpacityDesc')}>
              <div className="w-[220px]"><Slider min={30} max={100} step={2} value={s.npPanelOpacity} onChange={(v) => update({ npPanelOpacity: v })} label={tr('npPanelOpacity')} format={(v) => `${v}%`} /></div>
            </Row>
          )}
        </Section>}

        {/* Playback */}
        {tab === 'playback' && <Section id="playback" title={tr('playbackSection')} icon="graphic_eq">
          <ToggleRow title={tr('restoreSession')} desc={tr('restoreSessionDesc')} checked={s.restoreSession} onChange={(v) => update({ restoreSession: v })} />
          <ToggleRow title={tr('gapless')} desc={tr('gaplessDesc')} checked={s.gapless} onChange={(v) => update({ gapless: v })} />
          <Row title={tr('crossfade')} desc={tr('crossfadeDesc')}>
            <Segmented value={String(s.crossfade)} onChange={(v) => update({ crossfade: Number(v) })} options={[0, 3, 6, 10].map((n) => ({ value: String(n), label: n ? tr('cfSec', { n }) : tr('cfOff') }))} />
          </Row>
          <Row title={tr('replayGain')} desc={tr('replayGainDesc')}>
            <Segmented value={s.replayGain} onChange={(v) => update({ replayGain: v })} options={[{ value: 'off', label: tr('rgOff') }, { value: 'track', label: tr('rgTrack') }, { value: 'album', label: tr('rgAlbum') }]} />
          </Row>
          <ToggleRow title={tr('globalMediaKeys')} desc={tr('globalMediaKeysDesc')} checked={s.globalMediaKeys} onChange={(v) => update({ globalMediaKeys: v })} />
          <ToggleRow title={tr('globalHotkeys')} desc={tr('globalHotkeysDesc')} checked={s.globalHotkeys} onChange={(v) => update({ globalHotkeys: v })} />
          <Row title={tr('audioOutput')} desc={tr('audioOutputDesc')}>
            <OutputDevice />
          </Row>
          <ToggleRow title={tr('sleepFade')} desc={tr('sleepFadeDesc')} checked={s.sleepFade} onChange={(v) => update({ sleepFade: v })} />
          <Row title={tr('audioEq')} desc={tr('audioEqDesc')}>
            <Button variant="tonal" icon="tune" onClick={() => st.openDialog({ type: 'audio' })}>{tr('open')}</Button>
          </Row>
          <Row title={tr('sleepTitle')} desc={tr('sleepDesc')}>
            <Button variant="tonal" icon="bedtime" onClick={() => st.openDialog({ type: 'sleep' })}>{tr('setTimer')}</Button>
          </Row>
        </Section>}

        {/* Library */}
        {tab === 'library' && <Section id="library" title={tr('librarySection')} icon="library_music">
          <div className="px-4 py-3 grid gap-2 grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
            <Stat icon="music_note" value={all.length} label={tr('songsTitle')} />
            <Stat icon="album" value={albums.length} label="Album" />
            <Stat icon="person" value={artists.length} label={tr('navArtists')} />
            <Stat icon="queue_music" value={playlists.length} label={tr('playlists')} />
            <Stat icon="storage" value={fmtSize(size)} label={tr('infoSize')} />
          </div>
          <ToggleRow title={tr('autoScanMusic')} desc={tr('autoScanMusicDesc')} checked={s.autoScanMusic} onChange={(v) => update({ autoScanMusic: v })} />
          <ToggleRow title={tr('watchFolders')} desc={tr('watchFoldersDesc')} checked={s.watchFolders} onChange={(v) => update({ watchFolders: v })} />
          <BlockRow title={tr('supportedFormats')} desc={tr('supportedFormatsDesc')}>
            <div className="flex flex-wrap gap-2">
              {['MP3', 'FLAC', 'WAV', 'OGG', 'Opus', 'M4A', 'AAC'].map((f) => <span key={f} className="fl-badge !h-7 !px-3 !text-body-md">{f}</span>)}
            </div>
          </BlockRow>
          <Row title={tr('importGroup')} desc={tr('importGroupDesc')}>
            <Button icon="create_new_folder" onClick={st.importFolder}>{tr('addFolder')}</Button>
            <Button icon="audio_file" variant="tonal" onClick={st.importFiles}>{tr('addFiles')}</Button>
          </Row>
          <Row title={tr('maintainGroup')} desc={tr('maintainDesc')}>
            <Button icon="sync" variant="tonal" onClick={() => st.syncLibrary(false, true)}>{tr('rescanLibrary')}</Button>
            <Button icon="link_off" variant="tonal" onClick={st.removeMissing}>{tr('removeMissing')}</Button>
          </Row>
          <Row title={tr('dupTitle')} desc={tr('dupDesc')}>
            <Button icon="merge" variant="tonal" onClick={() => st.nav({ name: 'duplicates' })}>{tr('dupOpen')}</Button>
          </Row>
          <Row title={tr('autoBackup')} desc={tr('autoBackupDesc')}>
            <Button icon="folder_open" variant="tonal" onClick={() => void getBackupDir().then((d) => d ? openFolder(d) : undefined).catch(() => st.showToast(tr('openFolderFail'), undefined, undefined, 'error'))}>{tr('openFolder')}</Button>
          </Row>
          <Row title={tr('backupGroup')} desc={tr('backupDesc')}>
            <Button icon="download" variant="outlined" onClick={st.backup}>{tr('backup')}</Button>
            <Button icon="upload" variant="outlined" onClick={st.restore}>{tr('restore')}</Button>
          </Row>
        </Section>}

        {/* Online */}
        {tab === 'online' && <Section id="online" title={tr('scrobbleSection')} icon="radio">
          <ToggleRow title={tr('autoLyrics')} desc={tr('autoLyricsDesc')} checked={s.autoLyrics} onChange={(v) => update({ autoLyrics: v })} />
          <ToggleRow title={tr('scrobbleTitle')} desc={tr('scrobbleDesc')} checked={s.scrobble} onChange={(v) => update({ scrobble: v })} />
          <Row title={tr('scrobbleToken')} desc={tr('scrobbleTokenDesc')}>
            <ScrobbleToken />
          </Row>
        </Section>}

        {/* About */}
        {tab === 'about' && <Section id="about" title={tr('aboutSection')} icon="info">
          <div className="px-4 py-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Logo size={64} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-title-lg">Fluent Music</span>
                <span className="fl-badge">{tr('version')} {__APP_VERSION__}</span>
              </div>
              <div className="text-body-md text-on-surface-variant mt-0.5">{tr('aboutTagline')}</div>
            </div>
          </div>
          <Row title={tr('aboutAuthor')} desc={AUTHOR}>
            <span className="w-8 h-8 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center"><Icon name="person" fill size={18} /></span>
          </Row>
          <Row title={tr('aboutAi')} desc={tr('aboutAiName')}>
            <span className="w-8 h-8 rounded-lg bg-primary-container text-on-primary-container flex items-center justify-center"><Icon name="auto_awesome" fill size={18} /></span>
          </Row>
          <Row title={tr('shortcutsBtn')} desc={tr('shortcutsDesc')}>
            <Button variant="tonal" icon="keyboard" onClick={() => st.openDialog({ type: 'shortcuts' })}>{tr('open')}</Button>
          </Row>
        </Section>}
      </div>
        </ScrollPage>
        </div>
      </div>
    </div>
  );
}
