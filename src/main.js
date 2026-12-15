import { duelSound, enterVersus, getGameState, leaveVersus, playerActions, update } from './game.js';
import { createRendererManager } from './renderer-manager.js';
import { createMotionControls } from './motion.js';
import { playOpening } from './opening.js';
import { createVersusUI } from './versus-ui.js';
import { createFrameClock } from './frame-clock.js';

const renderer = createRendererManager();
const motion = createMotionControls(playerActions, getGameState);
const versus = createVersusUI({ enter: enterVersus, leave: leaveVersus, stopMotion: motion.suspend, playSound: duelSound });

const frameClock = createFrameClock();
let reported = false;
document.addEventListener('visibilitychange', () => frameClock.reset());
function frame(time) {
  // Schedule first so one thrown error cannot stop the loop for the rest of the session.
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const elapsed = frameClock.advance(time);
  const presentationTime = frameClock.presentationTime;
  try {
    if (versus.state) {
      versus.update(elapsed);
      renderer.render(time, { state: 'versus', versus: versus.state, presentationTime }, versus.cameraActive);
    } else {
      update(elapsed);
      renderer.render(time, { ...getGameState(), presentationTime }, motion.active());
    }
  } catch (error) {
    if (!reported) console.error('Frame failed', error);
    reported = true;
  }
}
playOpening(() => requestAnimationFrame(frame));
