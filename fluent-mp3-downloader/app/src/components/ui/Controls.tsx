import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CheckIcon, type LucideIcon } from "lucide-react";
import { useI18n } from "../../lib/i18n";

/** ToggleSwitch của Fluent: 40×20, nút tròn 12px; bật → nền màu nhấn. */
export function Switch({ checked, onChange, label, showLabel }: { checked: boolean; onChange: (v: boolean) => void; label: string; showLabel?: boolean }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-3">
      {showLabel && <span className="min-w-[1.5rem] text-right text-body text-fg">{checked ? t("on") : t("off")}</span>}
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={`group relative h-5 w-10 flex-none rounded-full border transition-colors duration-100 ${checked ? "border-acc bg-acc hover:bg-acc/90" : "border-strong bg-ctl hover:bg-ctl-h"}`}>
        <span className={`absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all duration-150 ease-out group-hover:scale-110 group-active:scale-x-[1.35] ${checked ? "left-[22px] bg-on-acc" : "left-[4px] bg-fg-2"}`} />
      </button>
    </span>
  );
}

export interface ChoiceOpt<T extends string> { value: T; label: string; icon?: LucideIcon }
interface CProps<T extends string> { value: T; options: ChoiceOpt<T>[]; onChange: (v: T) => void; label: string; small?: boolean; className?: string }

type Box = { x: number; y: number; w: number; h: number };
/** Đo phần tử đang chọn để "thanh trượt" di chuyển mượt tới đó (và đo lại khi đổi cỡ chữ / cỡ cửa sổ). */
function useSlider(value: string, deps: unknown[]) {
  const wrap = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const first = useRef(true);
  const measure = useCallback(() => {
    const el = wrap.current?.querySelector<HTMLElement>('[aria-checked="true"],[aria-selected="true"]');
    if (el) setBox({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  }, []);
  useLayoutEffect(() => { measure(); requestAnimationFrame(() => { first.current = false; }); }, [value, measure, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [measure]);
  return { wrap, box, animate: !first.current };
}

/** Nhóm lựa chọn đơn kiểu Segmented: mục chọn là một "viên" trượt mượt giữa các lựa chọn, có vạch nhấn ở đáy. */
export function Segmented<T extends string>({ value, options, onChange, label, small, className = "" }: CProps<T>) {
  const { wrap, box, animate } = useSlider(value, [options.length]);
  const key = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange(options[n].value);
    (wrap.current?.querySelectorAll("button")[n] as HTMLElement)?.focus();
  };
  return (
    <div ref={wrap} role="radiogroup" aria-label={label} className={`relative inline-flex max-w-full flex-wrap gap-0.5 rounded-ctl border border-stroke bg-hov p-0.5 ${className}`}>
      {box && (
        <span aria-hidden className={`pointer-events-none absolute left-0 top-0 rounded-[3px] bg-card shadow-knob ring-1 ring-card-line ${animate ? "transition-[transform,width,height] duration-200 ease-out" : ""}`}
          style={{ width: box.w, height: box.h, transform: `translate(${box.x}px,${box.y}px)` }}>
          <span className="absolute bottom-[1px] left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-acc" />
        </span>)}
      {options.map((o, i) => {
        const sel = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={sel} tabIndex={sel ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={(e) => key(e, i)}
            className={`relative z-[1] inline-flex items-center justify-center gap-1.5 rounded-[3px] px-3 transition-colors duration-150 ${small ? "h-6 text-cap" : "h-7 text-body"} ${sel ? "font-semibold text-fg" : "text-fg-2 hover:text-fg"}`}>
            {o.icon && <o.icon className="h-4 w-4" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** SelectorBar / Pivot của Fluent: các tab chữ, vạch nhấn trượt dưới tab đang chọn. */
export function Tabs<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const { wrap, box, animate } = useSlider(value, [options.length]);
  return (
    <div ref={wrap} role="tablist" aria-label={label} className="relative -mx-1 flex gap-1 overflow-x-auto px-1">
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <button key={o.value} type="button" role="tab" aria-selected={sel} onClick={() => onChange(o.value)}
            className={`h-9 flex-none rounded-ctl px-3 text-body transition-colors duration-150 hover:bg-hov active:bg-prs ${sel ? "font-semibold text-fg" : "text-fg-2 hover:text-fg"}`}>{o.label}</button>
        );
      })}
      {box && <span aria-hidden className={`pointer-events-none absolute bottom-0 left-0 h-[3px] w-4 rounded-full bg-acc ${animate ? "transition-transform duration-200 ease-out" : ""}`} style={{ transform: `translateX(${box.x + box.w / 2 - 8}px)` }} />}
    </div>
  );
}

interface TFProps {
  label: string; value: string; onChange: (v: string) => void; leading?: ReactNode; trailing?: ReactNode; inputRef?: RefObject<HTMLInputElement>;
  size?: "md" | "lg"; invalid?: boolean; placeholder?: string; maxLength?: number; mono?: boolean; onEnter?: () => void; className?: string; header?: string;
}
/** TextBox của Fluent: nền control, viền đáy đậm hơn; focus → viền đáy 2px màu nhấn. */
export function TextField({ label, header, value, onChange, leading, trailing, inputRef, size = "md", invalid, placeholder, maxLength, mono, onEnter, className = "" }: TFProps) {
  return (
    <label className={`block ${className}`}>
      {header && <span className="mb-1 block text-body text-fg">{header}</span>}
      <span className={`flex items-center gap-2 rounded-ctl border transition-colors focus-within:bg-card focus-within:shadow-[inset_0_-1px_0_rgb(var(--acc))] ${size === "lg" ? "h-11 pl-3.5 pr-1.5" : "h-8 pl-3 pr-1"} ${invalid ? "border-err bg-ctl shadow-[inset_0_-1px_0_rgb(var(--err))]" : "border-stroke border-b-strong bg-ctl hover:bg-ctl-h focus-within:border-b-acc"}`}>
        {leading && <span className="flex-none text-fg-2">{leading}</span>}
        <input ref={inputRef} value={value} onChange={(e) => onChange(e.target.value)} maxLength={maxLength} aria-label={label} placeholder={placeholder ?? label} spellCheck={false} autoComplete="off"
          onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }}
          className={`min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-3 ${size === "lg" ? "text-lead" : "text-body"} ${mono ? "font-mono" : ""}`} />
        {trailing && <span className="flex flex-none items-center gap-0.5">{trailing}</span>}
      </span>
    </label>
  );
}

/** Ô đánh dấu của Fluent (chỉ hiển thị, dùng bên trong hàng bấm được). */
export function CheckBox({ checked }: { checked: boolean }) {
  return (
    <span className={`grid h-5 w-5 flex-none place-items-center rounded-ctl border transition-colors ${checked ? "border-acc bg-acc text-on-acc" : "border-strong bg-ctl"}`}>
      {checked && <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />}
    </span>
  );
}

/** Nhãn nhỏ (Tag / Badge). */
export function Tag({ children, accent, className = "" }: { children: ReactNode; accent?: boolean; className?: string }) {
  return <span className={`inline-flex h-5 items-center gap-1 rounded-ctl px-1.5 text-cap ${accent ? "bg-acc text-on-acc" : "border border-stroke bg-ctl text-fg-2"} ${className}`}>{children}</span>;
}

/** Tiêu đề trang của Fluent: Title 28px + mô tả phụ. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="flex items-end gap-4">
      <div className="min-w-0 flex-1"><h1 className="truncate text-title font-semibold">{title}</h1>{subtitle && <p className="mt-1 text-body text-fg-2">{subtitle}</p>}</div>
      {actions}
    </header>
  );
}
