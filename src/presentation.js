// Read-only renderer events keyed by run. A replay releases the previous queue.
const arcs = new WeakMap();

export function recordChain(game, from, to) {
  let queue = arcs.get(game);
  if (!queue) arcs.set(game, queue = []);
  if (queue.length === 12) queue.shift();
  queue.push({ from, to, time: game.time });
}

export const chainEvents = game => arcs.get(game) ?? [];

const colossusImpacts = new WeakMap();

export function recordBossImpact(game, shot) {
  let events = colossusImpacts.get(game);
  if (!events) colossusImpacts.set(game, events = []);
  if (events.length === 6) events.shift();
  events.push({ move: shot.move, lane: shot.lane, x: shot.tx, y: shot.ty, time: game.time });
}

export const bossImpacts = game => colossusImpacts.get(game) ?? [];

const buddyAttacks = new WeakMap();

export function recordBuddyAttack(game, primary, victims) {
  buddyAttacks.set(game, {
    id: game.buddy, time: game.time, duration: 1.15, x: game.x,
    primary: { x: primary.x, y: primary.y }, targets: victims.map(({ x, y }) => ({ x, y }))
  });
}

export function buddyAttack(game) {
  const event = buddyAttacks.get(game);
  return event && game.time - event.time < event.duration ? event : undefined;
}

// One snapshot per cast keeps the effect anchored even if the player dodges
// or the impact removes every enemy before the next render.
const specials = new WeakMap();
const specialDurations = [.55, .80, 1];
const worldDurations = [1.1, 2.6, 4.2];
const worldStrength = [.24, .63, 1];

export const SPECIAL_WORLDS = {
  fire: { sky: '#7d2e1f', floor: '#80361f', accent: '#ff8042', light: '#ffb16e' },
  water: { sky: '#6996af', floor: '#3a87ab', accent: '#b2efff', light: '#adf2ff' },
  earth: { sky: '#425b3f', floor: '#3f6844', accent: '#a8e77e', light: '#b4db8b' },
  lightning: { sky: '#25163e', floor: '#3e347d', accent: '#d8a4ff', light: '#b897ff' }
};

export function recordSpecial(game, element, level, victims) {
  const duration = specialDurations[level - 1];
  specials.set(game, { element, level, duration, time: game.time, x: game.x, targets: victims.map(({ x, y }) => ({ x, y })) });
  game.specialFx = duration;
}

export function recordBlend(game, blend, victims) {
  const duration = 1.16;
  specials.set(game, { blend, element: blend.elements[0], level: 2, duration, time: game.time,
    x: game.x, targets: victims.map(({ x, y }) => ({ x, y })) });
  game.specialFx = duration;
}

export const specialEvent = game => game.specialFx > 0 ? specials.get(game) : undefined;

export function specialWorld(game) {
  const event = game && specials.get(game);
  if (!event) return null;
  const tier = event.level - 1;
  const elapsed = game.time - event.time;
  const duration = event.blend ? 3.6 : worldDurations[tier];
  if (elapsed >= duration) return null;
  // Sustain the change, then restore the arena without flashes or a hard cut.
  const intensity = (event.blend ? .92 : worldStrength[tier]) * Math.max(0, Math.min(1, elapsed / .22, (duration - elapsed) / .65));
  return { element: event.element, elements: event.blend?.elements, level: event.blend ? 3 : event.level,
    intensity, time: elapsed, colors: event.blend?.colors ?? SPECIAL_WORLDS[event.element] };
}

// Kills and perfect blocks, for shatter bursts, camera punch and crowd reactions.
// Recorded at the gameplay impact; renderers only read them.
const moments = new WeakMap();

export function recordMoment(game, kind, x, y, type) {
  let queue = moments.get(game);
  if (!queue) moments.set(game, queue = []);
  if (queue.length === 8) queue.shift();
  queue.push({ kind, x, y, type, time: game.time });
}

export const recentMoments = game => (game && moments.get(game)) ?? [];

// Player spell impacts (including chain arcs), for element-specific hit effects.
const impacts = new WeakMap();

export function recordImpact(game, element, x, y, chained = false) {
  let queue = impacts.get(game);
  if (!queue) impacts.set(game, queue = []);
  if (queue.length === 12) queue.shift();
  queue.push({ element, x, y, chained, time: game.time });
}

export const recentImpacts = game => (game && impacts.get(game)) ?? [];

// Keep the casting pose through projectile impact, including short Lightning shots.
const casts = new WeakMap();

export function recordCast(game) {
  casts.set(game, game.time);
}

export const lastCastTime = game => casts.get(game);

export function castPose(game) {
  const time = casts.get(game);
  if (time === undefined) return 0;
  const age = game.time - time;
  if (age < 0 || age >= .32) return 0;
  return age < .065 ? .35 + age / .1 : (1 - (age - .065) / .255) ** 1.4;
}

// Presentation only. A run owns one damage envelope and the two newest
// guard contacts. The simulation clock stops these envelopes during pause.
const defenses = new WeakMap();
function defense(game) {
  if (!defenses.has(game)) defenses.set(game, { raised: -Infinity, broken: -Infinity, contacts: [] });
  return defenses.get(game);
}
export const guardState = game => defenses.get(game);
export const protecting = game => game.block && game.shield > 0 && game.shieldLock <= 0;
export function raiseGuard(game) {
  const state = defense(game);
  state.raised = game.time;
  state.broken = -Infinity;
  state.contacts.length = 0;
}
export function breakGuard(game) {
  defense(game).broken = game.time;
}
export function playerContact(game, shot, kind, damage = 0) {
  const state = defense(game);
  const side = Math.sign(shot.x - shot.tx) || 0;
  if (kind === 'hurt') {
    const strength = Math.min(1, .46 + damage / game.maxHp * 2.4);
    state.hit = { time: game.time, side, strength: Math.max(strength, recoil(game)) };
  } else {
    if (state.contacts.length === 2) state.contacts.shift();
    state.contacts.push({ time: game.time, side, perfect: kind === 'perfect' });
  }
}
export function recoil(game) {
  const hit = guardState(game)?.hit;
  return hit && game.hit > 0 ? hit.strength * Math.max(0, 1 - (game.time - hit.time) / .24) ** 2 : 0;
}
