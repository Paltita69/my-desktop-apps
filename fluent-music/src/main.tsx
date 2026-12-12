import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { applyBackdropAttr, applyTextSize, applyTheme, DEFAULT_SEED, setForceDark, setNativeAccent } from './lib/theme';
import { BACKDROPS } from './lib/types';
import { appReady } from './lib/tauri';

// Apply the last used theme before the first paint (no light/dark flash)
try {
  const saved = JSON.parse(localStorage.getItem('app-theme') ?? 'null') as { seed?: string; mode?: 'system' | 'light' | 'dark'; backdrop?: string; text?: string; accent?: string } | null;
  setNativeAccent(saved?.accent ?? null); // the last Windows accent, so the first frame already has the right colour
  setForceDark(saved?.backdrop === 'smoke');
  applyTheme(saved?.seed ?? DEFAULT_SEED, saved?.mode ?? 'system');
  applyTextSize(saved?.text === 'small' || saved?.text === 'large' ? saved.text : 'medium');
  // assume the saved material is applied (the backend does it before the window is shown); App corrects this if the OS refuses
  applyBackdropAttr(BACKDROPS.find((b) => b === saved?.backdrop) ?? 'mica', 'os');
} catch {
  applyTheme(DEFAULT_SEED, 'system');
  applyBackdropAttr('mica', 'os');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

// The window is created hidden; reveal it once the first frame has been painted (no white screen).
// A fatal error before that point still reveals it so the error is visible.
// the window is revealed by App once the library is ready (no splash screen); this is only a safety net for a slow start
window.setTimeout(() => void appReady(), 2500);
window.addEventListener('error', () => void appReady());
window.addEventListener('unhandledrejection', () => void appReady());
