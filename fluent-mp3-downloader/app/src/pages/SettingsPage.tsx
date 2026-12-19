import { useEffect, useState, type ReactNode } from "react";
import { ALargeSmallIcon, AppWindowIcon, BellIcon, BellRingIcon, CheckIcon, ClipboardPasteIcon, CloudDownloadIcon, CropIcon, DownloadIcon, ExternalLinkIcon, FileTextIcon, FolderIcon, GaugeIcon, GlobeIcon, LanguagesIcon, MoonIcon, PaletteIcon, PipetteIcon, RefreshCwIcon, RotateCcwIcon, ScaleIcon, ShieldCheckIcon, SparklesIcon, TerminalIcon, TextCursorInputIcon, UserIcon, VideoIcon, Volume2Icon, WrenchIcon, type LucideIcon } from "lucide-react";
import { open as pickFolder } from "@tauri-apps/plugin-dialog";
import { getVersion } from "@tauri-apps/api/app";
import { toast, useSettings, useTools, type DupPolicy, type NameTpl, type Quality } from "../lib/stores";
import { DEFAULT_SEED, PRESETS, onColor, useSysAccent, type FontSize, type Mode } from "../lib/theme";
import { IS_WINDOWS, inTauri, invoke } from "../lib/tauri";
import { checkYtdlpUpdate, installTools, useToolState, type ToolId } from "../lib/tools";
import { useI18n } from "../lib/i18n";
import { Button, IconButton } from "../components/ui/Button";
import { PageHeader, Segmented, Switch, Tabs, Tag, TextField } from "../components/ui/Controls";
import { Expander } from "../components/ui/Expander";
import { Select } from "../components/ui/Select";
import { ConfirmDialog } from "../components/ui/Overlay";
import { ProgressBar } from "../components/ui/Progress";

export type SettingsTab = "general" | "downloads" | "tools" | "shortcuts" | "about";

/* ───────── khối dựng chung: Card · Line · Group ───────── */
const Card = ({ children }: { children: ReactNode }) => <div className="overflow-hidden rounded-ctl border border-card-line bg-card">{children}</div>;

/** Một dòng cài đặt: [icon] tiêu đề + mô tả ở trái, điều khiển ở phải. `inner` = dòng nằm trong Expander (thụt vào, không icon). */
function Line({ icon: Icon, title, desc, children, inner }: { icon?: LucideIcon; title: ReactNode; desc?: ReactNode; children?: ReactNode; inner?: boolean }) {
  return (
    <div className={`flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-2 py-3 pr-4 ${inner ? "pl-[52px]" : "pl-4"}`}>
      <div className="flex min-w-[200px] flex-1 items-center gap-4">
        {Icon && !inner && <Icon className="h-5 w-5 flex-none" />}
        <div className="min-w-0"><div className="text-body">{title}</div>{desc && <div className="text-cap text-fg-2">{desc}</div>}</div>
      </div>
      {children && <div className="flex flex-none items-center gap-3">{children}</div>}
    </div>
  );
}
const Row = (p: Parameters<typeof Line>[0]) => <Card><Line {...p} /></Card>;
const Group = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="mb-6">{title && <h2 className="mb-2 px-1 text-body font-semibold">{title}</h2>}<div className="stagger flex flex-col gap-1">{children}</div></section>
);

/* ───────── công cụ (yt-dlp / ffmpeg / Deno) ───────── */
function ToolRow({ id, icon, name, hint }: { id: ToolId; icon: LucideIcon; name: ReactNode; hint?: string }) {
  const { t } = useI18n();
  const tools = useTools((s) => s.tools);
  const { installing, progress, outdated } = useToolState();
  const ver = tools ? tools[id] : undefined;
  const ok = tools != null && ver != null;
  const p = progress[id];
  return (
    <Card>
      <Line icon={ok ? ShieldCheckIcon : icon} title={name}
        desc={<span className={ok ? "text-ok" : ""}>{!tools ? t("tool.checking") : ok ? (ver ? t("tool.installed", { v: ver }) : t("tool.installedNoVer")) : (hint ?? t("tool.missing"))}{id === "ytdlp" && outdated ? ` · → ${outdated.latest}` : ""}</span>}>
        {tools && (!ok || id === "ytdlp") && <Button variant={ok ? "standard" : "accent"} icon={ok ? RefreshCwIcon : DownloadIcon} disabled={installing} onClick={() => installTools([id])}>{ok ? t("tool.update") : t("tool.install")}</Button>}
      </Line>
      {p != null && <div className="animate-expand px-4 pb-3 pl-[52px]"><ProgressBar value={p} indeterminate={p >= 100} /></div>}
    </Card>
  );
}

const Kbd = ({ k }: { k: string }) => <kbd className="inline-grid h-6 min-w-6 place-items-center rounded-ctl border border-stroke border-b-strong bg-ctl px-1.5 text-cap">{k}</kbd>;

export default function SettingsPage({ tab, onTab }: { tab: SettingsTab; onTab: (t: SettingsTab) => void }) {
  const { t, tr } = useI18n();
  const { s, set, reset } = useSettings();
  const sysAccent = useSysAccent((x) => x.color);
  const checking = useToolState((x) => x.checking);
  const [hex, setHex] = useState(s.seed);
  const [hexBad, setHexBad] = useState(false);
  const [winMode, setWinMode] = useState("remember");
  const [confirmReset, setConfirmReset] = useState(false);
  const [version, setVersion] = useState("0.5.0");
  useEffect(() => { invoke<string>("get_window_mode").then(setWinMode).catch(() => {}); if (inTauri) getVersion().then(setVersion).catch(() => {}); }, []);
  useEffect(() => { setHex(s.seed); }, [s.seed]);

  const onHex = (v: string) => {
    setHex(v);
    let x = v.trim(); if (x && !x.startsWith("#")) x = "#" + x;
    const ok = /^#[0-9a-f]{6}$/i.test(x);
    setHexBad(!!v && !ok);
    if (ok) set({ seed: x.toUpperCase(), accentAuto: false });
  };
  const pickDir = async () => {
    try { const d = await pickFolder({ directory: true, multiple: false, defaultPath: s.outDir || undefined }); if (typeof d === "string") set({ outDir: d }); }
    catch (e) { toast.error(tr(e)); }
  };
  const setWin = async (v: string) => { const prev = winMode; setWinMode(v); try { await invoke("set_window_mode", { mode: v }); } catch (e) { setWinMode(prev); toast.error(tr(e)); } };

  const tabs: { value: SettingsTab; label: string }[] = [
    { value: "general", label: t("tab.general") }, { value: "downloads", label: t("set.downloads") }, { value: "tools", label: t("set.tools") },
    { value: "shortcuts", label: t("tab.shortcuts") }, { value: "about", label: t("tab.about") },
  ];
  const shortcuts: [string[], string][] = [
    [["Ctrl", "K"], t("sc.focus")], [["/"], t("sc.focus")], [["Ctrl", "V"], t("sc.paste")], [["Enter"], t("sc.add")],
    [["Ctrl", "1 · 2 · 3"], t("sc.nav")], [["Ctrl", ","], t("sc.settings")], [["?"], t("sc.help")], [["Esc"], t("sc.close")],
  ];
  const accentNow = s.accentAuto ? sysAccent ?? DEFAULT_SEED : s.seed;

  return (
    <div>
      <PageHeader title={t("set.title")} subtitle={t("set.subtitle")} />
      <div className="mb-5 mt-4 border-b border-line"><Tabs label={t("set.title")} value={tab} onChange={onTab} options={tabs} /></div>

      <div key={tab} className="animate-enter">
        {tab === "general" && (<>
          <Group title={t("set.appearance")}>
            <Row icon={MoonIcon} title={t("set.mode")} desc={t("set.modeDesc")}>
              <Segmented<Mode> label={t("set.mode")} value={s.mode} onChange={(v) => set({ mode: v })} options={[{ value: "auto", label: t("mode.auto") }, { value: "light", label: t("mode.light") }, { value: "dark", label: t("mode.dark") }]} />
            </Row>
            <Card>
              <Line icon={PaletteIcon} title={t("set.color")} desc={s.accentAuto ? t("set.colorAutoDesc") : t("set.colorDesc")}>
                <span className="h-5 w-5 flex-none rounded-full border border-card-line transition-colors duration-300" style={{ background: accentNow }} aria-hidden />
                <Segmented<"auto" | "custom"> label={t("set.color")} value={s.accentAuto ? "auto" : "custom"}
                  onChange={(v) => set(v === "auto" ? { accentAuto: true } : { accentAuto: false, seed: sysAccent ?? s.seed })}
                  options={[{ value: "auto", label: t("set.sysColor") }, { value: "custom", label: t("set.custom") }]} />
              </Line>
              {!s.accentAuto && (
                <div className="animate-expand flex flex-wrap items-start gap-x-8 gap-y-4 border-t border-line px-4 py-4">
                  <div className="grid w-fit grid-cols-8 gap-1" role="radiogroup" aria-label={t("set.color")}>
                    {PRESETS.map((h) => { const on = h.toLowerCase() === s.seed.toLowerCase(); return (
                      <button key={h} type="button" role="radio" aria-checked={on} aria-label={h} title={h} onClick={() => set({ seed: h })} style={{ background: h, color: onColor(h) }}
                        className={`grid h-7 w-7 place-items-center rounded-ctl transition-transform duration-100 hover:scale-110 active:scale-95 ${on ? "outline outline-2 outline-offset-1 outline-fg" : ""}`}>{on && <CheckIcon className="h-4 w-4" strokeWidth={3} />}</button>); })}
                  </div>
                  <div className="flex flex-col gap-3">
                    <label className="flex cursor-pointer items-center gap-3 text-body">
                      <span className="relative grid h-7 w-7 place-items-center overflow-hidden rounded-ctl text-white [background:conic-gradient(#e81123,#ffb900,#10893e,#0078d4,#881798,#ea005e,#e81123)]">
                        <PipetteIcon className="h-4 w-4 drop-shadow" />
                        <input type="color" value={s.seed.toLowerCase()} onChange={(e) => set({ seed: e.target.value.toUpperCase(), accentAuto: false })} aria-label={t("set.pick")} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                      </span>{t("set.pick")}
                    </label>
                    <TextField label={t("set.hex")} placeholder="#0078D4" value={hex} onChange={onHex} invalid={hexBad} maxLength={7} mono className="w-[150px]" />
                  </div>
                </div>)}
            </Card>
            <Row icon={ALargeSmallIcon} title={t("set.fontSize")} desc={t("set.fontSizeDesc")}>
              <Segmented<FontSize> label={t("set.fontSize")} value={s.fontSize} onChange={(v) => set({ fontSize: v })} options={[{ value: "small", label: t("fs.small") }, { value: "medium", label: t("fs.medium") }, { value: "large", label: t("fs.large") }]} />
            </Row>
          </Group>
          <Group title={t("tab.general")}>
            <Row icon={LanguagesIcon} title={t("set.lang")} desc={t("set.langDesc")}>
              <Segmented label={t("set.lang")} value={s.lang} onChange={(v) => set({ lang: v })} options={[{ value: "auto", label: t("lang.auto") }, { value: "en", label: t("lang.en") }, { value: "vi", label: t("lang.vi") }]} />
            </Row>
            <Row icon={AppWindowIcon} title={t("set.startup")} desc={t("set.startupDesc")}>
              <Segmented label={t("set.startup")} value={winMode} onChange={setWin} options={[{ value: "remember", label: t("win.rememberShort") }, { value: "maximized", label: t("win.maximizedShort") }]} />
            </Row>
            <Row icon={RotateCcwIcon} title={t("set.reset")} desc={t("set.resetDesc")}><Button onClick={() => setConfirmReset(true)}>{t("b.reset")}</Button></Row>
          </Group>
        </>)}

        {tab === "downloads" && (
          <Group>
            <Row icon={Volume2Icon} title={t("set.quality")} desc={t("set.qualityDesc")}>
              <Select<Quality> label={t("set.quality")} value={s.quality} onChange={(v) => set({ quality: v })} options={(["best", "320", "256", "192", "128"] as Quality[]).map((q) => ({ value: q, label: q === "best" ? t("q.best") : q + " kbps" }))} />
            </Row>
            <Row icon={FolderIcon} title={t("set.folder")} desc={<span className="selectable block max-w-[340px] truncate" dir="rtl" style={{ textAlign: "left" }}>{"\u200E" + s.outDir}</span>}>
              <Button onClick={pickDir}>{t("set.change")}</Button>
              <IconButton icon={ExternalLinkIcon} label={t("set.open")} onClick={() => invoke("open_folder", { path: s.outDir }).catch((e) => toast.error(tr(e)))} />
            </Row>
            <Expander icon={TextCursorInputIcon} title={t("set.grpNames")} desc={t("set.grpNamesDesc")}>
              <Line inner title={t("set.naming")}><Select<NameTpl> label={t("set.naming")} value={s.nameTpl} onChange={(v) => set({ nameTpl: v })} options={(["artist-title", "title", "title-artist", "artist-album-title"] as NameTpl[]).map((v) => ({ value: v, label: t("tpl." + v) }))} /></Line>
              <Line inner title={t("set.artistFolder")} desc={t("set.artistFolderDesc")}><Switch showLabel checked={s.artistFolder} onChange={(v) => set({ artistFolder: v })} label={t("set.artistFolder")} /></Line>
              <Line inner title={t("set.dup")}><Select<DupPolicy> label={t("set.dup")} value={s.dup} onChange={(v) => set({ dup: v })} options={(["rename", "skip", "overwrite"] as DupPolicy[]).map((v) => ({ value: v, label: t("dup." + v) }))} /></Line>
            </Expander>
            <Expander icon={GaugeIcon} title={t("set.grpSpeed")} desc={t("set.grpSpeedDesc")}>
              <Line inner title={t("set.parallel")} desc={t("set.parallelDesc")}><Select label={t("set.parallel")} value={String(s.parallel)} onChange={(v) => set({ parallel: Number(v) })} options={["1", "2", "3", "4"].map((v) => ({ value: v, label: v }))} className="!min-w-[120px]" /></Line>
              <Line inner title={t("set.speed")}><Select label={t("set.speed")} value={s.speed} onChange={(v) => set({ speed: v })} options={[{ value: "", label: t("speed.none") }, ...["500K", "1M", "2M", "5M"].map((v) => ({ value: v, label: v + "B/s" }))]} className="!min-w-[160px]" /></Line>
            </Expander>
            <Expander icon={GlobeIcon} title={t("set.network")} desc={t("set.grpNetDesc")}>
              <Line inner title={t("set.cookies")} desc={t("set.cookiesDesc")}><Select label={t("set.cookies")} value={s.cookies} onChange={(v) => set({ cookies: v })} options={[{ value: "", label: t("ck.none") }, ...["chrome", "edge", "firefox", "brave", "opera"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))]} className="!min-w-[160px]" /></Line>
              <Line inner title={t("set.proxy")} desc={t("set.proxyDesc")}><TextField label="http://host:port" value={s.proxy} onChange={(v) => set({ proxy: v.trim() })} className="w-[240px]" /></Line>
            </Expander>
            <Row icon={CropIcon} title={t("set.crop")} desc={t("set.cropDesc")}><Switch showLabel checked={s.crop} onChange={(v) => set({ crop: v })} label={t("set.crop")} /></Row>
            <Row icon={ClipboardPasteIcon} title={t("set.clipWatch")} desc={t("set.clipWatchDesc")}><Switch showLabel checked={s.clipWatch} onChange={(v) => set({ clipWatch: v })} label={t("set.clipWatch")} /></Row>
            <Row icon={s.notify ? BellRingIcon : BellIcon} title={t("set.notify")} desc={t("set.notifyDesc")}><Switch showLabel checked={s.notify} onChange={(v) => set({ notify: v })} label={t("set.notify")} /></Row>
          </Group>)}

        {tab === "tools" && (
          <Group>
            <p className="px-1 pb-1 text-cap text-fg-2">{t("set.toolsDesc")}</p>
            <ToolRow id="ytdlp" icon={CloudDownloadIcon} name="yt-dlp" />
            <ToolRow id="ffmpeg" icon={VideoIcon} name="ffmpeg" />
            <ToolRow id="deno" icon={TerminalIcon} name={<span className="inline-flex items-center gap-2">Deno <Tag accent>{t("tool.recommended")}</Tag></span>} hint={t(IS_WINDOWS ? "tool.denoHint" : "tool.denoHintOther")} />
            <Row icon={WrenchIcon} title={t("set.updates")} desc={t("set.updatesDesc")}>
              <Button icon={RefreshCwIcon} disabled={checking} onClick={() => checkYtdlpUpdate(true)}>{checking ? t("tool.checkingNow") : t("b.check")}</Button>
              <Switch showLabel checked={s.checkUpdates} onChange={(v) => set({ checkUpdates: v })} label={t("set.updates")} />
            </Row>
          </Group>)}

        {tab === "shortcuts" && (
          <Card>
            <ul className="divide-y divide-line">
              {shortcuts.map(([keys, label], i) => (
                <li key={i} className="flex min-h-[48px] items-center justify-between gap-4 px-4 py-2">
                  <span className="text-body">{label}</span>
                  <span className="flex flex-none items-center gap-1">{keys.map((k, j) => <span key={j} className="flex items-center gap-1">{j > 0 && <span className="text-cap text-fg-3">+</span>}<Kbd k={k} /></span>)}</span>
                </li>))}
            </ul>
          </Card>)}

        {tab === "about" && (
          <Group>
            <Card>
              <div className="flex items-center gap-5 p-5">
                <img src="/app-icon.png" alt="" width={72} height={72} className="h-[72px] w-[72px] flex-none" />
                <div className="min-w-0">
                  <h2 className="text-subtitle font-semibold">{t("about.name")}</h2>
                  <p className="text-body text-fg-2">{t("about.version", { v: version })}</p>
                  <p className="mt-1 text-body">{t("about.desc")}</p>
                </div>
              </div>
            </Card>
            <Row icon={UserIcon} title={t("about.author")}><Tag>minhtrong67</Tag></Row>
            <Row icon={SparklesIcon} title={t("about.ai")}><Tag>Claude Sonnet 5.5</Tag></Row>
            <Row icon={ScaleIcon} title={t("about.licenseTitle")} desc={t("about.license")}><Tag accent>MIT</Tag></Row>
            <Row icon={FileTextIcon} title={t("set.footnote")} />
          </Group>)}
      </div>

      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} destructive title={t("cf.reset.t")} body={t("cf.reset.b")} confirmLabel={t("b.reset")}
        onConfirm={() => { reset(); toast.success(t("toast.reset")); }} />
    </div>
  );
}
