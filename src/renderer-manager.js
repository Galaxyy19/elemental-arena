import { $ } from './shared.js';
import { createCanvasRenderer } from './render.js';
import { createElementalMenu } from './elemental-menu.js';

export const THREE_URL = 'https://unpkg.com/three@0.170.0/build/three.module.min.js';

export function createRendererManager() {
  const canvas2d = $('arena');
  const stage = canvas2d.parentElement;
  const labels = $('combatLabels');
  const select = $('rendererChoice');
  const quality = $('graphicsQuality');
  const reduce = $('reduceVisualMotion');
  const shake = $('cameraShake');
  const fallback = createCanvasRenderer(canvas2d);
  const menuArt = createElementalMenu($('elementalMenuArt'));
  const vignette = $('combatVignette');
  let vignetteHurt = '0', vignetteReady = '0';
  let active = fallback;
  let canvas = $('arena3d');
  let request = 0;
  let removeLossListener;
  let settings = read();
  select.value = settings.mode;
  quality.value = settings.quality;
  reduce.checked = settings.reduced;
  shake.checked = settings.shake;

  function read() {
    const defaults = {
      mode: '3d', quality: 'auto',
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, shake: true
    };
    try {
      const saved = JSON.parse(localStorage.getItem('elementalArenaGraphics')) ?? {};
      if (['2d', '3d'].includes(saved.mode)) defaults.mode = saved.mode;
      if (['auto', 'low', 'medium', 'high'].includes(saved.quality)) defaults.quality = saved.quality;
      if (typeof saved.reduced === 'boolean') defaults.reduced = saved.reduced;
      if (typeof saved.shake === 'boolean') defaults.shake = saved.shake;
    } catch { /* Storage is optional. */ }
    return defaults;
  }

  function configure() {
    settings = { mode: select.value, quality: quality.value, reduced: reduce.checked, shake: shake.checked };
    try { localStorage.setItem('elementalArenaGraphics', JSON.stringify(settings)); } catch { /* Storage is optional. */ }
  }

  function show(mode, message = '') {
    stage.dataset.renderer = mode;
    canvas.hidden = mode === '2d';
    canvas2d.hidden = mode === '3d';
    labels.hidden = mode === '2d';
    $('graphicsSummary').textContent = mode === '3d' ? '· 3D' : '· 2D';
    $('graphicsStatus').textContent = message;
  }

  function release() {
    removeLossListener?.();
    removeLossListener = undefined;
    active.dispose?.();
    active = fallback;
    // A WebGL context is bound to its canvas. Retry on a fresh node.
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
  }

  function fail(message) {
    request++;
    release();
    select.value = '2d';
    show('2d', message);
  }

  async function switchTo(mode) {
    const id = ++request;
    if (active !== fallback) release();
    show('2d', mode === '3d' ? 'Loading 3D graphics…' : '');
    if (mode === '2d') return;
    try {
      const [THREE, { createThreeRenderer }] = await Promise.all([
        import(THREE_URL), import('./three/renderer.js')
      ]);
      if (id !== request) return;
      const onLoss = event => {
        event.preventDefault();
        if (id === request) fail('WebGL context lost. Classic 2D is active. Select 3D to retry.');
      };
      canvas.addEventListener('webglcontextlost', onLoss);
      removeLossListener = () => canvas.removeEventListener('webglcontextlost', onLoss);
      active = createThreeRenderer(THREE, canvas, labels);
      show('3d');
    } catch {
      if (id === request) fail('3D could not start. Classic 2D is active. Select 3D to retry.');
    }
  }

  select.addEventListener('change', () => { configure(); void switchTo(select.value); });
  for (const input of [quality, reduce, shake]) input.addEventListener('change', configure);
  show('2d');
  void switchTo(settings.mode);

  // Renderer-independent screen-edge feedback, shared by 3D and Classic 2D.
  function edgeFeedback(time, { state, game }) {
    let hurt = 0, ready = 0;
    if (game && (state === 'play' || state === 'paused') && !game.bossAwakening) {
      const health = game.hp / game.maxHp;
      const beat = settings.reduced ? .5 : .5 + .5 * Math.sin(time * .0075);
      const low = health < .3 && game.hp > 0 ? .25 + (.3 - health) / .3 * (.3 + .35 * beat) : 0;
      hurt = Math.max(game.hit / .25 * .9, low);
      ready = game.charge >= 100 ? (settings.reduced ? .55 : .4 + .25 * beat) : 0;
    }
    const nextHurt = hurt.toFixed(2), nextReady = ready.toFixed(2);
    if (nextHurt !== vignetteHurt) vignette.style.setProperty('--hurt', vignetteHurt = nextHurt);
    if (nextReady !== vignetteReady) vignette.style.setProperty('--ready', vignetteReady = nextReady);
  }

  return {
    render(time, snapshot, motionActive) {
      menuArt(time, snapshot.state === 'mode', settings.reduced);
      edgeFeedback(time, snapshot);
      try {
        active.render(time, snapshot, settings, motionActive);
      } catch (error) {
        if (active === fallback) throw error;
        console.warn('3D render failed', error);
        fail('3D rendering stopped. Classic 2D is active.');
        fallback.render(time, snapshot, settings);
      }
    }
  };
}
