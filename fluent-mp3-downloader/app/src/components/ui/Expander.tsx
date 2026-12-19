import { useId, useState, type ReactNode } from "react";
import { ChevronDownIcon, type LucideIcon } from "lucide-react";

/** Expander của Fluent: hàng tiêu đề + nội dung gập mở mượt (grid-rows 0fr → 1fr), gom các tuỳ chọn nâng cao. */
export function Expander({ icon: Icon, title, desc, children, defaultOpen }: { icon: LucideIcon; title: ReactNode; desc?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const id = useId();
  return (
    <div className="overflow-hidden rounded-ctl border border-card-line bg-card">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="flex min-h-[56px] w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-card-h active:bg-ctl-p">
        <Icon className="h-5 w-5 flex-none" />
        <span className="min-w-0 flex-1"><span className="block text-body">{title}</span>{desc && <span className="block text-cap text-fg-2">{desc}</span>}</span>
        <ChevronDownIcon className={`h-5 w-5 flex-none text-fg-2 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={id} className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className={`divide-y divide-line border-t border-line transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`} {...(!open ? ({ inert: "" } as object) : {})}>{children}</div>
        </div>
      </div>
    </div>
  );
}
