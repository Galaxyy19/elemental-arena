// `lighting`: spell lights lit at once (of the shader's fixed pool), their reach, glow
// cards, torch glow, and environment-reflection and rim strength (env 0: none). Budgets come from measured frame
// times (docs/lighting.md); they never change the shader, so switching causes no compile.
export const GRAPHICS_PROFILES = Object.freeze({
  low: { tier: 0, pixels: 380000, dpr: .79, lighting: { lights: 1, reach: .8, cards: 10, torches: false, env: 0, rim: .8 } },
  medium: { tier: 1, pixels: 790000, dpr: 1, lighting: { lights: 2, reach: .8, cards: 16, torches: false, env: 1, rim: 1 } },
  high: { tier: 2, pixels: 1450000, dpr: 1.45, lighting: { lights: 3, reach: 1, cards: 32, torches: true, env: 1, rim: 1 } },
  ultra: { tier: 2, pixels: 3600000, dpr: 2, lighting: { lights: 4, reach: 1.05, cards: 40, torches: true, env: 1.1, rim: 1.05 } }
});

const AUTO = ['low', 'medium', 'high'];
const WINDOW_MS = 1500;

export function createAdaptiveQuality({ cores, memoryGB, maxTextureSize } = {}) {
  // Only start conservatively on positive signals. Safari often omits memoryGB.
  const constrained = cores <= 2 || memoryGB <= 2 || maxTextureSize <= 4096;
  let trimmed;
  let level, scale, mean, previous, start, intervals, slowWindows, fastWindows;

  function reset() {
    level = constrained ? 0 : 1;
    trimmed = false;
    scale = 1;
    mean = 0;
    previous = start = undefined;
    intervals = slowWindows = fastWindows = 0;
  }
  reset();

  function observe(time, active, tracking) {
    const interval = time - previous;
    previous = time;
    if (!active || !(interval > 0 && interval <= 500)) {
      start = time;
      intervals = slowWindows = fastWindows = 0;
      return;
    }
    start ??= time;
    intervals++;
    if (time - start < WINDOW_MS) return;
    const sample = (time - start) / intervals;
    start = time;
    intervals = 0;
    mean = mean ? mean * .5 + sample * .5 : sample;
    slowWindows = mean > (level === 0 || tracking ? 36 : 23) ? slowWindows + 1 : 0;
    fastWindows = mean < 18.5 ? fastWindows + 1 : 0;

    // Trim the stands, drifting motes and decorative lights before combat detail.
    if (slowWindows) trimmed = true;
    if (slowWindows >= 2 || sample > 48) {
      if (!tracking && level > 0) level--;
      else scale = Math.max(.55, scale * .82);
      slowWindows = fastWindows = 0;
    } else if (fastWindows >= 4) {
      trimmed = false;
      if (scale < 1) scale = Math.min(1, scale + .12);
      else if (!tracking && level < 2) level++;
      fastWindows = slowWindows = 0;
    }
  }

  return {
    observe, reset,
    profile(tracking) { return tracking ? 'low' : AUTO[level]; },
    get trimmed() { return trimmed || scale < 1; },
    get scale() { return scale; },
    get interval() { return mean; }
  };
}
