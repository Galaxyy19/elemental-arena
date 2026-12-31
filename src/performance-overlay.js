import { castPose } from './presentation.js';
import { $ } from './shared.js';

const PROFILE = { low: 'Performance', medium: 'Balanced', high: 'High', ultra: 'Ultra' };

function animation(snapshot) {
  const player = snapshot.versus?.players;
  if (player) {
    const pose = fighter => fighter.hit > 0 ? 'hit'
      : fighter.block ? 'shield' : fighter.dodge > 0 ? 'dodge'
        : fighter.castFlash > 0 ? fighter.castKind : 'idle';
    return `P1 ${pose(player[0])} · P2 ${pose(player[1])}`;
  }
  const { game, state } = snapshot;
  if (!game || state !== 'play') return state;
  if (game.bossAwakening) return `Boss transformation ${game.bossAwakening.phase - 1}`;
  if (game.specialFx > 0) return 'Elemental effect';
  if (game.block) return 'Shield';
  if (game.dodge > 0) return 'Dodge';
  if (game.hit > 0) return 'Hit';
  return castPose(game) ? 'Cast' : 'Idle';
}

// Query only when the player opens diagnostics. Never store the GPU name.
export function softwareRenderer(gl) {
  try {
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    if (!debug) return false;
    const name = gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
    return /\b(?:swiftshader|llvmpipe|softpipe|Microsoft Basic Render Driver)\b/i.test(name);
  } catch {
    return false;
  }
}

export function createPerformanceOverlay(readTracking) {
  const checkbox = $('showPerformance'), panel = $('performanceOverlay');
  const readout = $('performanceReadout'), graph = $('performanceGraph'), ctx = graph.getContext('2d');
  const software = new WeakMap();
  const intervals = new Float32Array(240);
  const sorted = new Float32Array(intervals.length);
  let previous, drawn = -Infinity, cursor = 0, count = 0;
  const agent = navigator.userAgent;
  const browser = agent.match(/Edg\/[\d.]+|Firefox\/[\d.]+|Chrome\/[\d.]+|Version\/[\d.]+/)?.[0] ?? 'Browser';
  const stage = document.querySelector('.stage');

  function reset() {
    previous = undefined;
    drawn = -Infinity;
    cursor = count = 0;
  }

  checkbox.addEventListener('change', () => {
    panel.hidden = !checkbox.checked;
    reset();
  });
  $('closePerformance').addEventListener('click', () => {
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    document.querySelector('.graphics summary').focus({ preventScroll: true });
  });

  function frame(time, snapshot) {
    if (panel.hidden) return;
    if (previous !== undefined && time > previous) {
      intervals[cursor] = time - previous;
      cursor = (cursor + 1) % intervals.length;
      count = Math.min(count + 1, intervals.length);
    }
    previous = time;
    if (time - drawn < 250) return;
    drawn = time;
    const start = (cursor - count + intervals.length) % intervals.length;
    let total = 0;
    if (ctx) {
      ctx.clearRect(0, 0, graph.width, graph.height);
      ctx.fillStyle = '#536b63';
      ctx.fillRect(0, graph.height - 16.7 / 2, graph.width, 1);
      ctx.fillRect(0, graph.height - 33.3 / 2, graph.width, 1);
    }
    for (let i = 0; i < count; i++) {
      const ms = intervals[(start + i) % intervals.length];
      sorted[i] = ms;
      total += ms;
      if (!ctx) continue;
      const height = Math.min(graph.height, ms / 2);
      ctx.fillStyle = ms > 33.4 ? '#f7a58c' : '#9edcc6';
      ctx.fillRect(graph.width - count + i, graph.height - height, 1, height);
    }
    sorted.subarray(0, count).sort();
    const tail = Math.ceil(count * .01);
    let worst = 0;
    for (let i = 0; i < tail; i++) worst += sorted[count - i - 1];
    const rate = ms => ms > 0 ? Math.round(1000 / ms) : '—';
    const mode = stage.dataset.renderer;
    const canvas = $(mode === '3d' ? 'arena3d' : 'arena');
    if (mode === '3d' && !software.has(canvas)) {
      software.set(canvas, softwareRenderer(canvas.getContext('webgl2')));
    }
    const tracking = readTracking();
    const { tier, camera, drawCalls, triangles, renderFps, geometries, textures, lights, lightRequests, glowCards, programs } = canvas.dataset;
    readout.textContent = [
      `FPS ${count ? rate(intervals[(cursor - 1 + intervals.length) % intervals.length]) : '—'}  ·  Avg ${rate(total / count)}  ·  Draw ${renderFps ?? '—'}`,
      `Avg ${count ? (total / count).toFixed(1) : '—'} ms · 1% low ${rate(worst / tail)} FPS · GPU ${canvas.dataset.gpuMs || '—'} ms`,
      `${mode === '3d' ? 'Three.js · WebGL 2' : 'Classic 2D'}${tier ? ' · ' + (PROFILE[tier] ?? tier) : ''} · ${canvas.width} × ${canvas.height} · DPR ${devicePixelRatio}`,
      ...(software.get(canvas) ? ['Software WebGL detected · Check browser graphics acceleration'] : []),
      `Calls ${drawCalls ?? '—'}  ·  Triangles ${triangles ?? '—'} · Particles/FX ${canvas.dataset.particles ?? '—'}`,
      `Geometries ${geometries ?? '—'}  ·  Textures ${textures ?? '—'}  ·  Shaders ${programs ?? '—'}`,
      ...(mode === '3d' && lights ? [`Spell lights ${lights} (${lightRequests} requested)  ·  Glow ${glowCards}`] : []),
      tracking ? `Tracking ${tracking.fps} FPS · Inference ${tracking.inferenceMs.toFixed(1)} ms` : 'Tracking idle',
      `${animation(snapshot)} · Camera ${camera ?? (snapshot.game?.bossAwakening ? 'awakening' : 'standard')}`,
      `${browser} · v${document.documentElement.dataset.release}`
    ].join('\n');
  }

  return { frame, reset };
}
