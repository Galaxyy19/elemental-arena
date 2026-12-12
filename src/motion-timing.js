// Take the newest frame the main thread can afford. Never queue old poses.
export function createInferencePacer() {
  let lastStart = -Infinity;
  let averageCost = 0;

  function begin(time) {
    // Preserve a short main-thread gap without dropping every other 30 Hz
    // frame when inference fits within the camera's frame budget.
    const interval = Math.max(26, Math.min(115, averageCost + 7));
    if (time - lastStart < interval) return false;
    lastStart = time;
    return true;
  }

  function finish(cost) {
    averageCost = averageCost ? averageCost * 0.75 + cost * 0.25 : cost;
  }

  return { begin, finish };
}
