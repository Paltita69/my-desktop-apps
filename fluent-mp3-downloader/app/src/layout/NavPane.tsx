import { useLayoutEffect, useRef, useState } from "react";
import { DownloadIcon, HistoryIcon, MenuIcon, SettingsIcon, type LucideIcon } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { Tooltip } from "../components/ui/Tooltip";

export type Page = "download" | "history" | "settings";

interface ItemProps { icon: LucideIcon; label: string; active: boolean; onClick: () => void; badge?: number; open: boolean; page: Page }
function Item({ icon: Icon, label, active, onClick, badge, open, page }: ItemProps) {
  return (
    <Tooltip label={label} disabled={open}>
      <button type="button" data-page={page} onClick={onClick} aria-current={active ? "page" : undefined} aria-label={label}
        className={`relative flex h-10 w-full items-center gap-3 rounded-ctl px-[13px] text-left text-body text-fg transition-colors duration-150 hover:bg-hov active:bg-prs ${active ? "bg-hov" : ""}`}>
        <span className="relative flex-none">
          <Icon className={`h-5 w-5 transition-[color,stroke-width] duration-150 ${active ? "text-acc-text [stroke-width:2.25]" : ""}`} />
          {!!badge && !open && <span className="animate-pop absolute -right-1.5 -top-1.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-acc px-1 text-[9px] font-semibold leading-none text-on-acc">{badge}</span>}
        </span>
        <span className={`min-w-0 flex-1 truncate transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`}>{label}</span>
        {!!badge && open && <span className="animate-pop grid h-5 min-w-5 flex-none place-items-center rounded-full bg-acc px-1.5 text-cap font-semibold text-on-acc">{badge}</span>}
      </button>
    </Tooltip>
  );
}

/** NavigationView của Fluent: mở rộng 240px hoặc thu gọn 52px; vạch nhấn trượt mượt tới mục đang chọn. */
export function NavPane({ page, onPage, badge, open, onToggle, forcedCompact }: {
  page: Page; onPage: (p: Page) => void; badge: number; open: boolean; onToggle: () => void; forcedCompact: boolean;
}) {
  const { t } = useI18n();
  const nav = useRef<HTMLElement>(null);
  const [y, setY] = useState<number | null>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    if (el) { setY(el.offsetTop + 12); requestAnimationFrame(() => { first.current = false; }); }
  }, [page, open]);
  return (
    <nav ref={nav} aria-label="Navigation" className={`relative flex flex-none flex-col px-1.5 pb-2 transition-[width] duration-200 ease-out ${open ? "w-[240px]" : "w-[52px]"}`}>
      {y !== null && <span aria-hidden className={`pointer-events-none absolute left-1.5 top-0 z-[1] h-4 w-[3px] rounded-full bg-acc ${first.current ? "" : "transition-transform duration-200 ease-out"}`} style={{ transform: `translateY(${y}px)` }} />}
      <Tooltip label={t("nav.toggle")} disabled={open}>
        <button type="button" onClick={onToggle} disabled={forcedCompact} aria-label={t("nav.toggle")} aria-expanded={open}
          className="mb-1 grid h-10 w-10 flex-none place-items-center rounded-ctl text-fg transition-colors hover:bg-hov active:bg-prs disabled:pointer-events-none disabled:opacity-50"><MenuIcon className="h-5 w-5" /></button>
      </Tooltip>
      <div className="flex flex-col gap-0.5">
        <Item page="download" open={open} icon={DownloadIcon} label={t("nav.download")} active={page === "download"} onClick={() => onPage("download")} badge={badge} />
        <Item page="history" open={open} icon={HistoryIcon} label={t("nav.history")} active={page === "history"} onClick={() => onPage("history")} />
      </div>
      <div className="mt-auto flex flex-col gap-0.5">
        <Item page="settings" open={open} icon={SettingsIcon} label={t("nav.settings")} active={page === "settings"} onClick={() => onPage("settings")} />
      </div>
    </nav>
  );
}
