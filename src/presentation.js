// Read-only renderer events keyed by run. A replay releases the previous queue.
const arcs = new WeakMap();

export function recordChain(game, from, to) {
  let queue = arcs.get(game);
  if (!queue) arcs.set(game, queue = []);
  if (queue.length === 12) queue.shift();
  queue.push({ from, to, time: game.time });
}

export const chainEvents = game => arcs.get(game) ?? [];


// One snapshot per cast keeps the effect anchored even if the player dodges
// or the impact removes every enemy before the next render.
const specials = new WeakMap();
const specialDurations = [.55, .80, 1];

export function recordSpecial(game, element, level, victims) {
  const duration = specialDurations[level - 1];
  specials.set(game, { element, level, duration, x: game.x, targets: victims.map(({ x, y }) => ({ x, y })) });
  game.specialFx = duration;
}

export const specialEvent = game => game.specialFx > 0 ? specials.get(game) : undefined;
