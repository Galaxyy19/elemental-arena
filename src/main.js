import { advanceCombat, duelSound, enterVersus, getGameState, leaveVersus, playerActions } from './game.js';
import { createRendererManager } from './renderer-manager.js';
import { createMotionControls } from './motion.js';
import { playOpening } from './opening.js';
import { createVersusUI } from './versus-ui.js';
import { createFrameClock } from './frame-clock.js';
import { createPerformanceOverlay } from './performance-overlay.js';
import { setupFullscreen } from './fullscreen.js';

const renderer = createRendererManager();
const motion = createMotionControls(playerActions, getGameState);
const versus = createVersusUI({ enter: enterVersus, leave: leaveVersus, stopMotion: motion.suspend, playSound: duelSound });

const release = '0.5.2';
document.documentElement.dataset.release = release;
const releaseLabel = document.getElementById('releaseLabel');
const pageRelease = document.querySelector('meta[name=arena-release]')?.content;
releaseLabel.textContent = pageRelease === release ? `v${release}` : `v${release} runtime · Reload for v${pageRelease}`;
setupFullscreen();
const diagnostics = createPerformanceOverlay(() => versus.state ? versus.cameraDiagnostics() : motion.diagnostics());
const frameClock = createFrameClock();
let reported = false;
document.addEventListener('visibilitychange', () => {
  frameClock.reset();
  diagnostics.reset();
});
function frame(time) {
  // Schedule first so one thrown error cannot stop the loop for the rest of the session.
  requestAnimationFrame(frame);
  if (document.hidden) return;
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
    renderer.render(time, snapshot, cameraActive);
    diagnostics.frame(time, snapshot);
  } catch (error) {
    if (!reported) console.error('Frame failed', error);
    reported = true;
  }
}
playOpening(() => requestAnimationFrame(frame), renderer.reduced);
