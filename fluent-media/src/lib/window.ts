import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import type { Backdrop, ThemeMode } from './types';

let saved: { w: number; h: number; maximized: boolean } | null = null;

export const win = () => getCurrentWindow();

export async function enterMini() {
  const w = win();
  const maximized = await w.isMaximized();
  if (maximized) await w.unmaximize();
  const f = await w.scaleFactor();
  const s = (await w.innerSize()).toLogical(f);
  saved = { w: s.width, h: s.height, maximized };
  await w.setMinSize(new LogicalSize(320, 180));
  await w.setSize(new LogicalSize(480, 270));
  await w.setAlwaysOnTop(true);
}

export async function exitMini(alwaysOnTop: boolean) {
  const w = win();
  await w.setSize(new LogicalSize(saved?.w ?? 1280, saved?.h ?? 780));
  await w.setMinSize(new LogicalSize(800, 500));
  await w.setAlwaysOnTop(alwaysOnTop);
  if (saved?.maximized) await w.maximize(); // back to the state the window had before the mini player
}

export async function setWindowFullscreen(on: boolean) {
  await win().setFullscreen(on);
}

/**
 * Window material (Windows 11 backdrop). The backend falls back Mica Alt -> Mica -> Acrylic when the OS lacks a material
 * and reports what was really applied; 'none' means no material is available, so the UI switches to opaque layers.
 */
export type AppliedBackdrop = Backdrop | 'none';

export async function applyBackdrop(kind: Backdrop, dark: boolean, mode: ThemeMode, opaque = false): Promise<AppliedBackdrop> {
  const root = document.documentElement;
  try {
    // keep the Windows window theme in step with the app theme so the material is tinted light / dark correctly
    await win().setTheme(mode === 'system' ? null : mode);
  } catch { /* ignore */ }
  // Liquid Glass does not depend on Windows' own transparency: when "Transparency effects" is off in Windows (or the user asked for an
  // opaque window) the interface paints its own base colour and keeps the glass layers on top of it
  let systemTransparent = true;
  try { systemTransparent = await invoke<boolean>('get_transparency_enabled'); } catch { /* assume on */ }
  const forceOpaque = opaque || (kind === 'liquid' && !systemTransparent);
  root.dataset.opaque = forceOpaque ? 'true' : 'false';
  try {
    const applied = await invoke<string>('set_backdrop', { kind, dark });
    root.dataset.solid = 'false';
    root.dataset.backdrop = applied;
    return applied as Backdrop;
  } catch {
    if (kind === 'liquid') { // no material at all: Liquid Glass still works over its own opaque base
      root.dataset.solid = 'false';
      root.dataset.backdrop = 'liquid';
      root.dataset.opaque = 'true';
      return 'liquid';
    }
    root.dataset.solid = 'true';
    root.dataset.backdrop = 'none';
    return 'none';
  }
}
