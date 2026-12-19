import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const M = 8; // lề tối thiểu so với mép cửa sổ

/** ToolTip của Fluent: hiện sau khi rê chuột hoặc focus; tự đo kích thước để không bao giờ bị cắt ở mép cửa sổ. */
export function Tooltip({ label, children, disabled }: { label: string; children: ReactNode; disabled?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const show = () => {
    if (disabled || !label) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { const r = ref.current?.getBoundingClientRect(); if (r) setAnchor(r); }, 450);
  };
  const hide = () => { clearTimeout(timer.current); setAnchor(null); setPos(null); };

  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const t = tip.current.getBoundingClientRect();
    const x = Math.max(M, Math.min(anchor.left + anchor.width / 2 - t.width / 2, window.innerWidth - t.width - M));
    let y = anchor.bottom + 6;                                              // ưu tiên phía dưới (như Windows)
    if (y + t.height > window.innerHeight - M) y = anchor.top - t.height - 6; // hết chỗ → lên trên
    setPos({ x, y: Math.max(M, y) });
  }, [anchor, label]);

  return (
    <span ref={ref} className="inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onPointerDown={hide}>
      {children}
      {anchor && createPortal(
        <div ref={tip} role="tooltip" style={{ left: pos?.x ?? 0, top: pos?.y ?? 0, visibility: pos ? "visible" : "hidden" }}
          className={`pointer-events-none fixed z-[700] max-w-[260px] rounded-ctl border border-flyout-line bg-flyout px-2.5 py-1.5 text-cap text-fg shadow-fly ${pos ? "animate-pop" : ""}`}>
          {label}
        </div>, document.body)}
    </span>
  );
}
