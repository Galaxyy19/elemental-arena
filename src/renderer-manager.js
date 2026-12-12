import { $ } from './shared.js';
import { createCanvasRenderer } from './render.js';
import { createElementalMenu } from './elemental-menu.js';
import { waveSpirits } from './rules.js';
import { BOSS_DIFFICULTIES } from './boss.js';

export const THREE_URL = 'https://unpkg.com/three@0.170.0/build/three.module.min.js';
const COMBO_POP = [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }];
const BANNER_POP = [{ transform: 'translate(-50%, -50%) scaleX(.2)' }, { transform: 'translate(-50%, -50%) scaleX(1)' }];
const BANNER_TITLE = [{ transform: 'scaleX(1.25)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }];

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
  const combo = $('comboMeter'), comboCount = $('comboCount');
  const banner = $('waveBanner');
  const bannerTitle = $('waveBannerTitle');
  let shownCombo = 0, bannerKey = '', bannerOpacity = '';
  let comboPop, bannerPop, titlePop;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let stageReduced;
  let active = fallback;
  let canvas = $('arena3d');
  let request = 0;
  let removeLossListener;
  let settings = read();
  let versus = false, singleMode = '2d', singleMessage = '';
  select.value = settings.mode;
  quality.value = settings.quality;
  reduce.checked = settings.reduced;
  shake.checked = settings.shake;

  function read() {
    const defaults = {
      mode: '3d', quality: 'auto',
      reduced: reducedMotion.matches, shake: true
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
    singleMode = mode;
    singleMessage = message;
    if (versus) {
      mode = '2d';
      message = 'Local Versus uses Classic 2D.';
    }
    stage.dataset.renderer = mode;
    canvas.hidden = mode === '2d';
    canvas2d.hidden = mode === '3d';
    labels.hidden = mode === '2d';
    $('graphicsSummary').textContent = versus ? '· 2D Versus' : mode === '3d' ? '· 3D' : '· 2D';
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

  function canAnimateFeedback() {
    return !settings.reduced && !reducedMotion.matches;
  }

  function animateFeedback(previous, node, frames, duration, easing) {
    previous?.cancel();
    return node.animate?.(frames, { duration, easing });
  }

  function comboFeedback({ state, game }) {
    const value = game && (state === 'play' || state === 'paused') && !game.bossAwakening ? game.combo : 0;
    const hidden = value < 2;
    if (hidden !== combo.hidden) combo.hidden = hidden;
    if (comboPop && (hidden || !canAnimateFeedback())) {
      comboPop.cancel();
      comboPop = undefined;
    }
    if (value === shownCombo) return;
    if (value >= 2) {
      comboCount.textContent = `${value}×`;
      combo.dataset.tier = value >= 20 ? 4 : value >= 10 ? 3 : value >= 5 ? 2 : 1;
      if (value > shownCombo && canAnimateFeedback()) comboPop = animateFeedback(comboPop, combo, COMBO_POP, 220, 'ease-out');
    }
    shownCombo = value;
  }

  // Title cards for a new wave, a cleared wave and the start of the boss duel.
  function bannerFeedback({ state, game }) {
    let card = null;
    if (game && state === 'play' && !game.bossAwakening) {
      if (game.mode === 'boss' && game.time < 1.5) {
        card = { key: `boss:${game.bossDifficulty}`, kind: 'guardian', kicker: 'Boss battle', title: 'Rift Colossus',
          detail: `${BOSS_DIFFICULTIES[game.bossDifficulty].name} · Watch the marked lanes`, fade: (1.5 - game.time) * 2.4 };
      } else if (game.breakTimer > 0) {
        card = { key: `clear:${game.wave}`, kind: 'clear', kicker: `Wave ${game.wave}`, title: 'Cleared',
          detail: `+12 health · +${waveSpirits} Spirits`, fade: game.breakTimer * 2.2 };
      } else if (game.waveText > 0 && game.mode !== 'boss') {
        card = { key: `wave:${game.wave}`, kind: game.bossWave ? 'guardian' : 'wave',
          kicker: game.bossWave ? 'Guardian wave' : 'Incoming', title: `Wave ${game.wave}`,
          detail: game.bossWave ? 'The Colosseum Guardian strikes two lanes' : `${game.spawnLeft + game.enemies.length} enemies · watch the marked lanes`,
          fade: (game.waveText - .9) * 2.2 };
      }
    }
    if (banner.hidden !== !card) banner.hidden = !card;
    const animate = card && canAnimateFeedback();
    if (bannerPop && !animate) {
      bannerPop.cancel();
      titlePop?.cancel();
      bannerPop = titlePop = undefined;
    }
    if (!card) { bannerKey = ''; return; }
    if (card.key !== bannerKey) {
      bannerKey = card.key;
      banner.dataset.kind = card.kind;
      $('waveBannerKicker').textContent = card.kicker;
      bannerTitle.textContent = card.title;
      $('waveBannerDetail').textContent = card.detail;
      if (animate) {
        bannerPop = animateFeedback(bannerPop, banner, BANNER_POP, 450, 'cubic-bezier(.2, 1.4, .4, 1)');
        titlePop = animateFeedback(titlePop, bannerTitle, BANNER_TITLE, 550, 'ease-out');
      }
    }
    const opacity = Math.min(1, Math.max(0, card.fade)).toFixed(2);
    if (opacity !== bannerOpacity) banner.style.setProperty('--banner', bannerOpacity = opacity);
  }

  return {
    render(time, snapshot, motionActive) {
      const duel = Boolean(snapshot.versus);
      if (duel !== versus) {
        versus = duel;
        select.disabled = duel;
        show(singleMode, singleMessage);
      }
      menuArt(time, snapshot.state === 'mode', settings.reduced, snapshot.chosen);
      if (stageReduced !== settings.reduced) stage.toggleAttribute('data-reduced', stageReduced = settings.reduced);
      edgeFeedback(time, snapshot);
      comboFeedback(snapshot);
      bannerFeedback(snapshot);
      if (duel) {
        fallback.render(time, snapshot, settings);
        return;
      }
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
