/**
 * The app's own animations follow Windows ("Animation effects") by default, but they can be forced on or off here, so they can run
 * in the app even when Windows animations are off. The CSS reads `html[data-motion='reduce']`, the scripts call `reducedMotion()`.
 */
export type MotionPref = 'system' | 'on' | 'off';

let pref: MotionPref = 'system';
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

export const reducedMotion = () => pref === 'off' || (pref === 'system' && !!media?.matches);

export function applyMotion(p: MotionPref) {
  pref = p;
  document.documentElement.dataset.motion = reducedMotion() ? 'reduce' : 'full';
}

// follow Windows when its setting changes while the app is open
media?.addEventListener('change', () => applyMotion(pref));
