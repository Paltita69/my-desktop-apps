import { useEffect, useRef, useState } from "react";
import { useToasts, type ToastItem } from "../../lib/stores";
import { Button } from "./Button";
import { InfoBar } from "./InfoBar";

function Toast({ item }: { item: ToastItem }) {
  const dismiss = useToasts((s) => s.dismiss);
  const [leaving, setLeaving] = useState(false);
  const [hover, setHover] = useState(false);
  const left = useRef(item.duration);
  const close = () => { setLeaving(true); setTimeout(() => dismiss(item.id), 180); };
  // Đếm ngược; rê chuột vào thì tạm dừng để kịp đọc / bấm nút
  useEffect(() => {
    if (hover || leaving) return;
    const start = Date.now();
    const id = setTimeout(close, left.current);
    return () => { clearTimeout(id); left.current = Math.max(1200, left.current - (Date.now() - start)); };
  }, [hover]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      style={{ animation: leaving ? "toast-out .18s ease-in forwards" : "toast-in .3s cubic-bezier(0,0,0,1) both" }}
      className="pointer-events-auto w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-ctl shadow-fly">
      <InfoBar severity={item.type} onClose={close} className="!border-flyout-line"
        actions={item.action && <Button size="sm" onClick={() => { item.action!.fn(); close(); }}>{item.action.label}</Button>}>
        <span className="line-clamp-3 break-words" title={item.text}>{item.text}</span>
      </InfoBar>
    </div>
  );
}

export function ToastHost() {
  const items = useToasts((s) => s.items);
  return <div className="pointer-events-none fixed bottom-4 right-4 z-[600] flex flex-col items-end gap-2">{items.map((i) => <Toast key={i.id} item={i} />)}</div>;
}
