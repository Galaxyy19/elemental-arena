import { getGameState, playerActions, update } from './game.js';
import { createRendererManager } from './renderer-manager.js';
import { createMotionControls } from './motion.js';
import { playOpening } from './opening.js';

const renderer = createRendererManager();
const motionActive = createMotionControls(playerActions, getGameState);

let lastFrame, reported = false;
function frame(time) {
  // Schedule first so one thrown error cannot stop the loop for the rest of the session.
  requestAnimationFrame(frame);
  const elapsed = lastFrame === undefined ? 0 : Math.min(0.05, (time - lastFrame) / 1000);
  lastFrame = time;
  try {
    if (getGameState().state === 'play') update(elapsed);
    renderer.render(time, getGameState(), motionActive());
  } catch (error) {
    if (!reported) console.error('Frame failed', error);
    reported = true;
  }
}
playOpening(() => requestAnimationFrame(frame));
