import { useEffect, useState } from "react";
import { create } from "zustand";
import { invoke, inTauri } from "./tauri";

export type Mode = "auto" | "light" | "dark";

/** Bảng 48 màu nhấn của Windows (đúng thứ tự trong Settings → Cá nhân hoá → Màu). */
export const PRESETS: string[] = [
  "#FFB900", "#FF8C00", "#F7630C", "#CA5010", "#DA3B01", "#EF6950", "#D13438", "#FF4343",
  "#E74856", "#E81123", "#EA005E", "#C30052", "#E3008C", "#BF0077", "#C239B3", "#9A0089",
  "#0078D4", "#0063B1", "#8E8CD8", "#6B69D6", "#8764B8", "#744DA9", "#B146C2", "#881798",
  "#0099BC", "#2D7D9A", "#00B7C3", "#038387", "#00B294", "#018574", "#00CC6A", "#10893E",
  "#7A7574", "#5D5A58", "#68768A", "#515C6B", "#567C73", "#486860", "#498205", "#107C10",
  "#767676", "#4C4A48", "#69797E", "#4A5459", "#647C64", "#525E54", "#847545", "#7E735F",
];
export const DEFAULT_SEED = "#0078D4";
type RGB = [number, number, number];
const hexToRgb = (hex: string): RGB => { const n = parseInt(hex.replace("#", ""), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
const lum = ([r, g, b]: RGB) => { const c = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b); };
/** Chữ trắng nếu đủ tương phản (≥ 4:1), ngược lại chữ đen. */
const onRgb = (fill: RGB): RGB => (1.05 / (lum(fill) + 0.05) >= 4 ? [255, 255, 255] : [0, 0, 0]);

/** Màu nhấn theo quy tắc của Windows: sáng dùng "Dark 1", tối dùng "Light 2"; chữ nhấn dùng Dark 2 / Light 3. */
export function accentFor(seed: string, dark: boolean) {
  const [h, s, l] = rgbToHsl(hexToRgb(seed));
  const fill = hslToRgb(h, s, dark ? l + (1 - l) * 0.4 : l * 0.9);
  const text = hslToRgb(h, s, dark ? l + (1 - l) * 0.7 : l * 0.78);
  return { fill, text, on: onRgb(fill) };
}
export const onColor = (hex: string) => { const c = onRgb(hexToRgb(hex)); return c[0] === 255 ? "#ffffff" : "#000000"; };

export const prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

/** Theo dõi chủ đề hệ thống để chế độ "Hệ thống" tự đổi sáng/tối. */
export function useDark(mode: Mode) {
  const [sys, setSys] = useState(prefersDark);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const fn = () => setSys(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return mode === "dark" || (mode === "auto" && sys);
}

/** Màu nhấn hiện tại của Windows (null nếu không đọc được). */
export const useSysAccent = create<{ color: string | null }>(() => ({ color: null }));
export async function refreshSysAccent() {
  if (!inTauri) return;
  try {
    const c = await invoke<string | null>("get_accent_color");
    if (c !== useSysAccent.getState().color) useSysAccent.setState({ color: c || null });
  } catch { /* giữ màu cũ */ }
}

/** Gán màu nhấn + chủ đề sáng/tối lên <html>; phần màu trung tính nằm trong index.css. */
export function applyTheme(seed: string, dark: boolean) {
  const a = accentFor(seed, dark);
  const root = document.documentElement;
  const next = dark ? "dark" : "light";
  if (root.dataset.scheme !== next) {
    // Tắt transition trong lúc đổi sáng/tối để màu không "trượt" từng phần tử
    root.classList.add("no-anim");
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-anim")));
  }
  root.style.setProperty("--acc", a.fill.join(" "));
  root.style.setProperty("--acc-text", a.text.join(" "));
  root.style.setProperty("--on-acc", a.on.join(" "));
  root.dataset.scheme = next;
}

/** Màn hình hẹp → thanh điều hướng tự thu gọn (giống NavigationView của WinUI). */
export function useNarrow(px: number) {
  const [n, setN] = useState(() => matchMedia(`(max-width: ${px}px)`).matches);
  useEffect(() => {
    const mq = matchMedia(`(max-width: ${px}px)`);
    const fn = () => setN(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [px]);
  return n;
}

export type FontSize = "small" | "medium" | "large";
export const FONT_SCALE: Record<FontSize, string> = { small: "87.5%", medium: "100%", large: "112.5%" };
export const applySize = (size: FontSize) => { document.documentElement.style.fontSize = FONT_SCALE[size]; };
