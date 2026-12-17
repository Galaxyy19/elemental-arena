// Animation timeline for the Waves enemies, shared by the 3D and Classic 2D renderers.
// Pure and DOM-free: each frame derives the pose from gameplay state plus a few remembered
// times, so wind-ups track the real attack timer and nothing here can change combat.
//
// Lore: the Rift-touched are fallen Colosseum champions corrupted by shards of the
// shattered Elemental Core. Every one carries a violet core shard; deeper waves show more.

// Seconds for each beat. Spawn and defeat are presentation only: the enemy is already
// active on its first frame and removed from play the frame it falls.
export const RIFT_TIMING = {
  caster: { spawn: .7, recover: .45, defeat: .7, lean: 0 },
  charger: { spawn: .55, recover: .4, defeat: .6, lean: .34 },
  heavy: { spawn: .9, recover: .6, defeat: .9, lean: .06 },
  guardian: { spawn: 1.6, recover: .7, defeat: 1.2, lean: 0 }
};

// Corruption tiers by wave: 1–5 plain, 6–11 crystal growths, 12–19 elite armour,
// 20+ ascendant. Guardians arrive at waves 5, 10, 15, 20…, so each looks grander.
export const RIFT_TIERS = [6, 12, 20];
export function riftTier(wave = 1) {
  let tier = 0;
  for (const threshold of RIFT_TIERS) if (wave >= threshold) tier++;
  return tier;
}

const clamp01 = value => Math.min(1, Math.max(0, value));
export const easeOut = value => 1 - (1 - clamp01(value)) ** 3;

// Remember when the enemy appeared and when its last attack left. Call once per frame
// per enemy; `memory` is a plain object the renderer keeps with its actor.
export function trackRift(memory, enemy, time) {
  if (memory.born === undefined) memory.born = time;
  const winding = enemy.wind > 0;
  // The gameplay update fires the shot on the same frame the wind-up reaches zero.
  if (memory.winding && !winding) memory.released = time;
  memory.winding = winding;
  return memory;
}

export function forgetRift(memory) {
  memory.born = memory.released = undefined;
  memory.winding = false;
  return memory;
}

// Pose inputs, each 0..1 unless noted:
//   spawn   entrance progress (1 = settled)
//   wind    attack wind-up, exactly the gameplay timer's progress
//   strike  follow-through after the attack leaves, fading over `recover`
//   hit     flinch from the last hit
//   phase   idle clock in seconds, offset per lane so a line-up never moves in step
// Fills `out` (reused per actor, so posing allocates nothing) and returns it.
export function riftPose(memory, enemy, time, motion = true, out = {}) {
  const timing = RIFT_TIMING[enemy.type] ?? RIFT_TIMING.caster;
  const age = time - (memory.born ?? time);
  const wind = enemy.wind > 0 ? 1 - Math.min(1, enemy.wind / (enemy.windMax || 1.2)) : 0;
  const since = memory.released === undefined ? Infinity : time - memory.released;
  const strike = since >= 0 && since < timing.recover ? (1 - since / timing.recover) ** 2 : 0;
  out.spawn = motion ? clamp01(age / timing.spawn) : 1;
  out.wind = wind;
  out.strike = wind > 0 ? 0 : strike;
  out.hit = clamp01((enemy.flash ?? 0) / .13);
  out.phase = motion ? time + enemy.lane * 1.37 : 0;
  return out;
}

// Defeat progress for an enemy that left play at `removed`; >= 1 means fully gone.
export function riftDefeat(type, removed, time, motion = true) {
  if (!motion) return 1;
  return (time - removed) / (RIFT_TIMING[type] ?? RIFT_TIMING.caster).defeat;
}
