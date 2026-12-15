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
