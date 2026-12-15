const STORAGE = 'elementalArenaGraphics';

export function readGraphicsPreferences() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE)) ?? {};
  } catch {
    return {};
  }
}

export function saveGraphicsPreferences(settings) {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(settings));
  } catch { /* Storage is optional. */ }
}

export function reducedMotionOverride(preferences) {
  return typeof preferences.reduced === 'boolean' ? preferences.reduced : undefined;
}

// Animations are on unless the player turns on Reduced motion in the game. The operating
// system's reduced-motion setting is often off-by-default on laptops (Windows "Animation
// effects", battery saver, remote sessions) and silently froze the menu, intro and combat,
// so it only produces a hint now (see renderer-manager.js), never a default.
export function resolveReducedMotion(preferences) {
  return reducedMotionOverride(preferences) ?? false;
}

export function applyReducedMotion(reduced) {
  document.documentElement.toggleAttribute('data-reduced-motion', reduced);
}
