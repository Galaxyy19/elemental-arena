import { $ } from './shared.js';
import { getGameState, playerActions, update } from './game.js';
import { createCanvasRenderer } from './render.js';
import { createMotionControls } from './motion.js';

const renderer = createCanvasRenderer($('arena'));
createMotionControls(playerActions, getGameState);

let lastFrame;
function frame(time) {
  const elapsed = lastFrame === undefined ? 0 : Math.min(0.05, (time - lastFrame) / 1000);
  lastFrame = time;
  if (getGameState().state === 'play') update(elapsed);
  renderer.render(time, getGameState());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
