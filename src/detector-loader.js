// Share one detector across camera sessions. A failed or timed-out attempt never
// occupies the cache, and a detector that arrives after timeout is disposed.
export function createDetectorLoader(load, timeoutMs = 45000) {
  let pending;

  return function getDetector() {
    if (pending) return pending;
    let timedOut = false;
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new Error('Model load timeout'));
      }, timeoutMs);
    });
    const loading = Promise.resolve().then(load).then(detector => {
      if (timedOut) detector.close?.();
      return detector;
    });
    pending = Promise.race([loading, timeout])
      .catch(error => {
        pending = null;
        throw error;
      })
      .finally(() => clearTimeout(timer));
    return pending;
  };
}
