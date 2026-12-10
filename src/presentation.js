// Read-only renderer events keyed by run. A replay releases the previous queue.
const arcs = new WeakMap();

export function recordChain(game, from, to) {
  let queue = arcs.get(game);
  if (!queue) arcs.set(game, queue = []);
  if (queue.length === 12) queue.shift();
  queue.push({ from, to, time: game.time });
}

export const chainEvents = game => arcs.get(game) ?? [];
