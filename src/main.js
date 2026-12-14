import { duelSound, enterVersus, getGameState, leaveVersus, playerActions, update } from './game.js';
import { createRendererManager } from './renderer-manager.js';
import { createMotionControls } from './motion.js';
import { playOpening } from './opening.js';
import { createVersusUI } from './versus-ui.js';

const renderer = createRendererManager();
const motion = createMotionControls(playerActions, getGameState);
const versus = createVersusUI({ enter: enterVersus, leave: leaveVersus, stopMotion: motion.suspend, playSound: duelSound });

let lastFrame, reported = false;
function frame(time) {
  // Schedule first so one thrown error cannot stop the loop for the rest of the session.
  requestAnimationFrame(frame);
  const elapsed = lastFrame === undefined ? 0 : (time - lastFrame) / 1000;
  lastFrame = time;
  try {
    if (versus.state) {
      versus.update(elapsed);
      renderer.render(time, { state: 'versus', versus: versus.state }, versus.cameraActive);
    } else {
      let snapshot = getGameState();
      if (snapshot.state === 'play') {
        update(Math.min(.05, elapsed));
        snapshot = getGameState();
      }
      renderer.render(time, snapshot, motion.active());
    }
  } catch (error) {
    if (!reported) console.error('Frame failed', error);
    reported = true;
  }
}
playOpening(() => requestAnimationFrame(frame));
