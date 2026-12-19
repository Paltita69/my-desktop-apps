import { inTauri, invoke, IS_WINDOWS } from "./tauri";

let seq = 0;
/** Bật nền Mica cho cửa sổ (Windows 11). Trả về false khi không hỗ trợ → giao diện dùng nền đặc kiểu Fluent. */
export async function applyMica(dark: boolean, followSystem: boolean): Promise<boolean> {
  const me = ++seq;
  let ok = false;
  if (inTauri && IS_WINDOWS) {
    try { await invoke("set_mica", { dark, followSystem }); ok = true; } catch { /* Windows 10 hoặc bị từ chối */ }
  }
  if (me === seq) document.documentElement.dataset.fx = ok ? "on" : "off";
  return ok;
}
