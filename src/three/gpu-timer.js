// Optional WebGL 2 timer. Never wait on a GPU fence or queue a second query.
// Drop disjoint results (clock changes are common on phones).
export function createGpuTimer(gl) {
  let ext, query, pending = false, next = 0, ms;
  function reset() {
    if (query) gl.deleteQuery(query);
    query = ms = undefined;
    pending = false;
    next = 0;
  }
  function begin(time) {
    if (pending) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return false;
      ms = gl.getParameter(ext.GPU_DISJOINT_EXT) ? undefined
        : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      pending = false;
    }
    if (time < next || ext === null) return false;
    next = time + 500;
    ext ??= gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext || gl.isContextLost() || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return false;
    query ??= gl.createQuery();
    if (!query) return false;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    return true;
  }
  return {
    begin, reset,
    end() { gl.endQuery(ext.TIME_ELAPSED_EXT); pending = true; },
    get ms() { return ms; }
  };
}
