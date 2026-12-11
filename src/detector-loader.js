// Share one detector across camera sessions. A failed or timed-out attempt never
// occupies the cache, and a detector that arrives after timeout is disposed.
export function createDetectorLoader(load, timeoutMs = 45000) {
  let current;

  function getDetector(...options) {
    if (current) return current.promise;
    const request = { cancelled: false };
    current = request;
    const cancellation = new Promise((_, reject) => {
      request.cancel = message => {
        request.cancelled = true;
        reject(new Error(message));
      };
    });
    const timer = setTimeout(() => request.cancel('Model load timeout'), timeoutMs);
    const loading = Promise.resolve().then(() => load(...options)).then(detector => {
      if (request.cancelled) detector.close?.();
      else request.detector = detector;
      return detector;
    });
    request.promise = Promise.race([loading, cancellation])
      .catch(error => {
        if (current === request) current = null;
        throw error;
      })
      .finally(() => clearTimeout(timer));
    return request.promise;
  }

  getDetector.reset = () => {
    const previous = current;
    current = null;
    if (!previous) return;
    if (previous.detector) previous.detector.close?.();
    else previous.cancel('Model selection changed');
  };
  return getDetector;
}
