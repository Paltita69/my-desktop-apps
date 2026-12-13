import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DEFAULT_ACCENT, DEFAULT_BACKDROP, applyTheme, isDarkMode } from './lib/theme';
import { useStore } from './lib/store';
import { applyBackdrop } from './lib/window';
import { appReady } from './lib/tauri';
import { applyMotion } from './lib/motion';
import type { Backdrop, ThemeMode } from './lib/types';

applyMotion('system'); // until the saved preference is loaded

// Apply the last used colors + window material before the first paint (no light/dark flash, no un-tinted window)
let backdropReady: Promise<unknown> = Promise.resolve();
try {
  const saved = JSON.parse(localStorage.getItem('app-theme') ?? 'null') as { accent?: string; mode?: ThemeMode; backdrop?: Backdrop; opaque?: boolean } | null;
  const mode = saved?.mode ?? 'system';
  applyTheme(saved?.accent ?? DEFAULT_ACCENT, mode);
  backdropReady = applyBackdrop(saved?.backdrop ?? DEFAULT_BACKDROP, isDarkMode(mode), mode, saved?.opaque ?? false);
} catch {
  applyTheme(DEFAULT_ACCENT, 'system');
  backdropReady = applyBackdrop(DEFAULT_BACKDROP, isDarkMode('system'), 'system');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

// The window is created hidden. Reveal it once the saved state is loaded, the first real frame is painted and the
// window material is applied: no white / transparent flash and no loading screen. A fatal error (or a very slow
// start) still reveals it so the problem is visible.
const stateReady = new Promise<void>((resolve) => {
  if (useStore.getState().ready) return resolve();
  const off = useStore.subscribe((s) => { if (s.ready) { off(); resolve(); } });
});
// opened with a video: wait until it shows its first frame, so the window never shows the home screen first
const launchDone = stateReady.then(
  () => new Promise<void>((resolve) => {
    if (!useStore.getState().launching) return resolve();
    const off = useStore.subscribe((s) => { if (!s.launching) { off(); resolve(); } });
  }),
);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reveal = () => requestAnimationFrame(() => requestAnimationFrame(() => void appReady()));
void Promise.race([Promise.all([launchDone, Promise.race([backdropReady, wait(1500)])]), wait(7000)]).then(reveal, reveal);
window.addEventListener('error', () => void appReady());
