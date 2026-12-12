// Local Versus in 3D: two opposed warriors keyed by stable player ID.
// Reads the match snapshot only; never mutates it.
import { PLAYER_Z, worldX, worldZ } from './colosseum.js';

// P1 fights from the near side with their back to the camera; P2 faces them from
// across the arena. Same depths as the Classic 2D duel (y 397 and 185).
export const DUEL_Z = Object.freeze({ p1: PLAYER_Z, p2: worldZ(185) });
export const TEAM = Object.freeze({ p1: 0x8ee6ee, p2: 0xff9db9 });
const TEAM_CSS = { p1: '#8ee6ee', p2: '#ff9db9' };

export function createDuelStage(T, art, container) {
  // One warrior per player and element, so a mirror match gets two distinct rigs.
  const actors = new Map();
  const state = {
    p1: { lane: 1, side: 0 },
    p2: { lane: 1, side: 0 }
  };
  const tags = Object.fromEntries(Object.keys(DUEL_Z).map(id => {
    const tag = document.createElement('div');
    tag.className = 'combat-label duel-tag';
    tag.dataset.player = id;
    tag.style.setProperty('--team', TEAM_CSS[id]);
    const name = document.createElement('strong');
    name.textContent = id.toUpperCase();
    const callout = document.createElement('span');
    callout.className = 'duel-callout';
    tag.append(name, callout);
    tag.hidden = true;
    container.append(tag);
    return [id, { tag, callout }];
  }));
  const point = new T.Vector3();

  function actorFor(id, element) {
    const key = `${id}:${element}`;
    let actor = actors.get(key);
    if (!actor) {
      actor = art.warrior(element);
      actors.set(key, actor);
    }
    return actor;
  }

  function hide() {
    for (const actor of actors.values()) actor.root.visible = false;
    for (const { tag } of Object.values(tags)) tag.hidden = true;
  }

  // Positions and poses both fighters, and returns the roots to batch this frame.
  function sync(match, seconds, settings, pose, resultAt) {
    const reduced = settings.reduced;
    const roots = [];
    for (const actor of actors.values()) actor.root.visible = false;
    for (const player of match.players) {
      const actor = actorFor(player.id, player.element);
      const memory = state[player.id];
      if (player.lane !== memory.lane) {
        memory.side = Math.sign(player.lane - memory.lane);
        memory.lane = player.lane;
      }
      const facing = player.id === 'p1' ? Math.PI : 0;
      // P2 faces the camera, so a step to its own right reads as a step left on screen.
      const side = player.id === 'p1' ? memory.side : -memory.side;
      const dodge = reduced ? 0 : side * player.dodge / .22;
      actor.root.visible = true;
      actor.root.scale.setScalar(1);
      actor.root.position.set(worldX(player.x), .045, DUEL_Z[player.id]);
      actor.root.rotation.y = facing + (reduced ? 0 : dodge * .3);
      const result = match.result;
      const lost = result && result.winner !== player.id && player.hp <= 0;
      const won = result && result.winner === player.id;
      const sinceResult = Math.max(0, seconds - resultAt);
      pose(actor, {
        time: match.time, idle: reduced || match.paused ? 0 : 1,
        cast: player.castFlash > 0 ? 1 - player.castFlash / (player.castKind === 'special' ? .32 : .16) : 0,
        special: player.castKind === 'special' && player.castFlash > 0 ? Math.sin(player.castFlash / .32 * Math.PI) : 0,
        guard: player.block, dodge, hit: player.hit / .23,
        win: won ? Math.min(1, sinceResult * 3) : 0,
        fall: lost ? Math.min(1, sinceResult * (reduced ? 20 : 2.15)) : 0
      });
      roots.push(actor.root);
    }
    return roots;
  }

  // Team tags above each fighter, with the latest callout (Dodge, Blocked, −13).
  function labels(match, camera, width, height, reduced) {
    for (const player of match.players) {
      const { tag, callout } = tags[player.id];
      // The duel camera looks down over P1's shoulders, so both tags fit overhead.
      point.set(worldX(player.x), player.id === 'p1' ? 2.75 : 3.05, DUEL_Z[player.id]).project(camera);
      const hidden = point.z < -1 || point.z > 1;
      if (tag.hidden !== hidden) tag.hidden = hidden;
      if (hidden) continue;
      const showing = player.feedbackTime > 0 ? player.feedback : '';
      if (callout.textContent !== showing) callout.textContent = showing;
      const kind = !showing ? '' : showing.startsWith('−') ? 'hit' : showing.startsWith('Perfect') ? 'perfect' : 'info';
      if (callout.dataset.kind !== kind) callout.dataset.kind = kind;
      const pop = reduced || !showing ? 1 : 1 + Math.max(0, player.feedbackTime - .5) * 3;
      tag.style.transform = `translate3d(${(point.x * .5 + .5) * width}px,${(.5 - point.y * .5) * height}px,0) translate(-50%,-100%) scale(${pop.toFixed(2)})`;
    }
  }

  function dispose() {
    for (const { tag } of Object.values(tags)) tag.remove();
  }

  return { sync, labels, hide, dispose };
}
