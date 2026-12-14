// Read the newest frame the main thread can afford. Never queue earlier poses.
const MIN_INTERVAL = 26;
const RENDER_GAP = 7;

export function createInferencePacer() {
  let lastStart = -Infinity;
  let nextStart = -Infinity;

  function begin(time) {
    if (time < nextStart) return false;
    lastStart = time;
    nextStart = lastStart + MIN_INTERVAL;
    return true;
  }

  function finish(cost) {
    // Reserve time after the actual inference. Resume at full camera cadence
    // immediately when inference gets faster, without waiting for an average to decay.
    nextStart = lastStart + Math.max(MIN_INTERVAL, cost + RENDER_GAP);
  }

  return { begin, finish };
}
