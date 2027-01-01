// The game aims and resolves in lane coordinates. The visible release, trail
// samples and point light share this rear-camera arc, ending at the target.
import { worldX } from './colosseum.js';

export const HAND_OFFSET = 1.19;

export function spellX(shot, p) {
  const x = worldX(shot.x + (shot.tx - shot.x) * p);
  return shot.kind === 'player' ? x - HAND_OFFSET * (1 - p) ** 2 : x;
}

export function spellY(p) {
  return 1.11 + Math.sin(p * Math.PI) * .96 + .69 * (1 - p) ** 2;
}
