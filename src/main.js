import { getGameState, playerActions, update } from './game.js';
import { createRendererManager } from './renderer-manager.js';
import { createMotionControls } from './motion.js';

const renderer = createRendererManager();
const motionActive = createMotionControls(playerActions, getGameState);

let lastFrame;
function frame(time) {
  const elapsed = lastFrame === undefined ? 0 : Math.min(0.05, (time - lastFrame) / 1000);
  lastFrame = time;
  if (getGameState().state === 'play') update(elapsed);
  renderer.render(time, getGameState(), motionActive());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
