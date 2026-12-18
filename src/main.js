import { advanceCombat, duelSound, enterVersus, getGameState, leaveVersus, openingScore, playerActions } from './game.js';
import { createRendererManager } from './renderer-manager.js?v=0.5.14';
import { createMotionControls } from './motion.js?v=0.5.14';
import { playOpening } from './opening.js?v=0.5.14';
import { createVersusUI } from './versus-ui.js';
import { createFrameClock } from './frame-clock.js';
import { createPerformanceOverlay } from './performance-overlay.js';
import { setupFullscreen } from './fullscreen.js';
import { applyReducedMotion, readGraphicsPreferences, resolveReducedMotion } from './graphics-preferences.js?v=0.5.14';

function startGame() {
  const renderer = createRendererManager({ deferStart: true });
  const debug = new URLSearchParams(location.search).get('motionDebug') === '1' ? {} : null;
  if (debug) import('./motion-debug.js').then(({ createMotionDebug }) => {
    Object.assign(debug, createMotionDebug());
  }).catch(() => console.warn('Optional motion diagnostics unavailable.'));
  const motion = createMotionControls(playerActions, getGameState, debug);
  const versus = createVersusUI({ debug, enter: enterVersus, leave: leaveVersus, stopMotion: motion.suspend, playSound: duelSound });

  const release = '0.5.14';
  document.documentElement.dataset.release = release;
  const releaseLabel = document.getElementById('releaseLabel');
  const pageRelease = document.querySelector('meta[name=arena-release]')?.content;
  releaseLabel.textContent = pageRelease === release ? `v${release}` : `v${release} runtime · Reload for v${pageRelease}`;
  setupFullscreen();
  const diagnostics = createPerformanceOverlay(() => versus.state ? versus.cameraDiagnostics() : motion.diagnostics());
  const frameClock = createFrameClock();
  let reported = false, replaying = false;
  const replayButton = document.getElementById('replayOpening');
  const enableAnimations = document.getElementById('enableMenuMotion');
  function replayOpening() {
    if (getGameState().state !== 'mode' || replaying) return;
    replaying = true;
    replayButton.closest('details').open = false;
    playOpening(() => {
      replaying = false;
      frameClock.reset();
    }, renderer.reduced, { score: openingScore });
  }
  replayButton.addEventListener('click', replayOpening);
  enableAnimations.addEventListener('click', () => {
    renderer.enableMotion();
    replayOpening();
  });
  document.addEventListener('visibilitychange', () => {
    frameClock.reset();
    diagnostics.reset();
  });
  function frame(time) {
    // Schedule first so one thrown error cannot stop the loop for the rest of the session.
    requestAnimationFrame(frame);
    if (document.hidden || replaying) return;
    const elapsed = frameClock.advance(time);
    const presentationTime = frameClock.presentationTime;
    try {
      let snapshot, cameraActive;
      if (versus.state) {
        versus.update(elapsed);
        snapshot = { state: 'versus', versus: versus.state, presentationTime };
        cameraActive = versus.cameraActive;
      } else {
        advanceCombat(elapsed);
        snapshot = { ...getGameState(), presentationTime };
        cameraActive = motion.active();
      }
      const hideReplay = snapshot.state !== 'mode';
      if (replayButton.hidden !== hideReplay) replayButton.hidden = hideReplay;
      renderer.render(time, snapshot, cameraActive);
      diagnostics.frame(time, snapshot);
      debug?.frame?.(time, snapshot);
    } catch (error) {
      if (!reported) console.error('Frame failed', error);
      reported = true;
    }
  }
  requestAnimationFrame(frame);
  // Let the menu paint before setting up any WebGL resources.
  requestAnimationFrame(() => requestAnimationFrame(renderer.start));
}

// Animations start on; only an explicit in-game Reduced motion choice turns them off.
const reduced = resolveReducedMotion(readGraphicsPreferences());
applyReducedMotion(reduced);
playOpening(startGame, reduced);
