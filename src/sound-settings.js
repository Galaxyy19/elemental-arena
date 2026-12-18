// Sound on/off and the three volume levels, saved per browser. Sound stays off until the
// player turns it on; once on, it is remembered (it still waits for a tap to unlock).
const STORAGE = 'elementalArenaSound';
export const SOUND_DEFAULTS = Object.freeze({ on: false, master: .8, effects: 1, music: .7 });

const level = (value, fallback) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;

export function normalizeSoundSettings(raw = {}) {
  return {
    on: raw.on === true,
    master: level(raw.master, SOUND_DEFAULTS.master),
    effects: level(raw.effects, SOUND_DEFAULTS.effects),
    music: level(raw.music, SOUND_DEFAULTS.music)
  };
}

export function readSoundSettings(storage = globalThis.localStorage) {
  try {
    return normalizeSoundSettings(JSON.parse(storage?.getItem(STORAGE)) ?? {});
  } catch {
    return normalizeSoundSettings();
  }
}

export function saveSoundSettings(settings, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE, JSON.stringify(normalizeSoundSettings(settings)));
  } catch { /* Storage is optional. */ }
}
