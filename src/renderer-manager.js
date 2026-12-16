import { $ } from './shared.js';
import { createCanvasRenderer } from './render.js?v=0.5.7';
import { createElementalMenu } from './elemental-menu.js?v=0.5.7';
import { waveSpirits } from './rules.js';
import { BOSS_DIFFICULTIES } from './boss.js';
import { GRAPHICS_PROFILES } from './graphics-quality.js';
import { applyReducedMotion, readGraphicsPreferences, reducedMotionOverride, resolveReducedMotion, saveGraphicsPreferences } from './graphics-preferences.js?v=0.5.7';

export const THREE_URL = 'https://unpkg.com/three@0.170.0/build/three.module.min.js';
const COMBO_POP = [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }];
const BANNER_POP = [{ transform: 'translate(-50%, -50%) scaleX(.2)' }, { transform: 'translate(-50%, -50%) scaleX(1)' }];
const BANNER_TITLE = [{ transform: 'scaleX(1.25)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }];

export function createRendererManager({ deferStart = false } = {}) {
  const canvas2d = $('arena');
  const stage = canvas2d.parentElement;
  const labels = $('combatLabels');
  const select = $('rendererChoice');
  const quality = $('graphicsQuality');
  const reduce = $('reduceVisualMotion');
  const enableAnimations = $('enableMenuMotion');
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
  let active = fallback, started = false;
  let canvas = $('arena3d');
  let request = 0;
  let removeLossListener;
  const saved = readGraphicsPreferences();
  let motionOverride = reducedMotionOverride(saved);
  let settings = {
    mode: ['2d', '3d'].includes(saved.mode) ? saved.mode : '3d',
    quality: saved.quality === 'auto' || Object.hasOwn(GRAPHICS_PROFILES, saved.quality) ? saved.quality : 'auto',
    reduced: resolveReducedMotion(saved),
    shake: saved.shake !== false
  };
  let versus = false, singleMode = '2d', singleMessage = '';
  select.value = settings.mode;
  quality.value = settings.quality;
  shake.checked = settings.shake;
  syncMotion();

  function syncMotion() {
    reduce.checked = settings.reduced;
    stage.toggleAttribute('data-reduced', settings.reduced);
    applyReducedMotion(settings.reduced);
    if (enableAnimations) enableAnimations.hidden = !settings.reduced;
    // The system preference is a hint only: point to the in-game setting, never apply it.
    const hint = $('reducedMotionHint');
    if (hint) hint.hidden = settings.reduced || motionOverride !== undefined || !reducedMotion.matches;
  }

  function configure() {
    settings = { mode: select.value, quality: quality.value, reduced: settings.reduced, shake: shake.checked };
    saveGraphicsPreferences({ ...settings, reduced: motionOverride });
  }

  function setReducedMotion(value) {
    motionOverride = value;
    settings = { ...settings, reduced: value };
    syncMotion();
    saveGraphicsPreferences({ ...settings, reduced: motionOverride });
  }

  // A system change only updates the hint; it never switches animations off.
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', syncMotion);
  else reducedMotion.addListener?.(syncMotion);

  function show(mode, message = '') {
    singleMode = mode;
    singleMessage = message;

    stage.dataset.renderer = mode;
    canvas.hidden = mode === '2d';
    canvas2d.hidden = mode === '3d';
    labels.hidden = mode === '2d';
    $('graphicsSummary').textContent = `${mode === '3d' ? '· 3D' : '· 2D'}${versus ? ' Versus' : ''}`;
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
        import(THREE_URL), import('./three/renderer.js?v=0.5.7')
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

  select.addEventListener('change', () => {
    started = true;
    configure();
    void switchTo(select.value);
  });
  for (const input of [quality, shake]) input.addEventListener('change', configure);
  reduce.addEventListener('change', () => setReducedMotion(reduce.checked));
  show('2d');
  if (!deferStart) start();

  function start() {
    if (started) return;
    started = true;
    void switchTo(settings.mode);
  }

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
    return !settings.reduced;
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
    get reduced() { return settings.reduced; },
    enableMotion() { setReducedMotion(false); },
    start,
    render(time, snapshot, motionActive) {
      const duel = Boolean(snapshot.versus);
      if (duel !== versus) {
        versus = duel;
        show(singleMode, singleMessage);
      }
      const menuTime = snapshot.presentationTime === undefined ? time : snapshot.presentationTime * 1000;
      menuArt(menuTime, snapshot.state === 'mode', settings.reduced, snapshot.chosen);
      edgeFeedback(time, snapshot);
      comboFeedback(snapshot);
      bannerFeedback(snapshot);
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
