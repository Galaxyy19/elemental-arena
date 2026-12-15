// Keep a bounded catch-up window. Browser suspension resets the clock explicitly.
export const MAX_FRAME_SECONDS = .25;
export const COMBAT_STEP = 1 / 60;

export function createFrameClock() {
  let previous;
  let presentation = 0;

  return {
    advance(time) {
      const seconds = previous === undefined ? 0
        : Math.max(0, Math.min(MAX_FRAME_SECONDS, (time - previous) / 1000));
      previous = time;
      presentation += seconds;
      return seconds;
    },
    reset() { previous = undefined; },
    get presentationTime() { return presentation; }
  };
}

export function createCombatStepper() {
  let remainder = 0;
  return {
    advance(seconds, step) {
      remainder += Math.max(0, Math.min(MAX_FRAME_SECONDS, seconds));
      while (remainder + 1e-8 >= COMBAT_STEP) {
        remainder -= COMBAT_STEP;
        if (!step(COMBAT_STEP)) {
          remainder = 0;
          break;
        }
      }
    },
    reset() { remainder = 0; }
  };
}
