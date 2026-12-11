// Take the newest frame the main thread can afford. Never queue old poses.
export function createInferencePacer() {
  let lastStart = -Infinity;
  let averageCost = 0;

  function begin(time) {
    const interval = Math.max(28, Math.min(115, averageCost * 1.55));
    if (time - lastStart < interval) return false;
    lastStart = time;
    return true;
  }

  function finish(cost) {
    averageCost = averageCost ? averageCost * 0.75 + cost * 0.25 : cost;
  }

  return { begin, finish };
}
