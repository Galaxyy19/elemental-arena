import { clamp, lanes } from './shared.js';

export function createCombatant({ id = 'p1', element = 'fire', health = 100, shield = 100 } = {}) {
  return {
    id, element, hp: health, maxHp: health, shield, maxShield: shield,
    lane: 1, x: lanes[1], cd: 0, dodge: 0, hit: 0, charge: 0,
    block: false, blockAge: 99, shieldLock: 0, perfect: 0,
    power: 1, haste: 1, guard: 1, focus: 1, mastery: 0, specialLevel: 1,
    upgrades: 0, spirits: 0, spiritPurchases: {}
  };
}

export function updateShield(player, held, dt, recovery, drain = 27, breakTime = 1.6) {
  player.blockAge += dt;
  player.shieldLock = Math.max(0, player.shieldLock - dt);
  player.block = held && player.shield > 0 && player.shieldLock <= 0;
  player.shield = clamp(player.shield + (player.block ? -drain * player.guard : held ? 0 : recovery) * dt,
    0, player.maxShield);
  if (player.block && player.shield === 0) {
    player.shieldLock = breakTime;
    player.block = false;
  }
}

export function usePerfectBlock(player, window = .26) {
  if (player.blockAge > window) return false;
  player.blockAge = 99;
  player.perfect++;
  return true;
}

export function spendShield(player, amount, breakTime = 1.6) {
  player.shield = Math.max(0, player.shield - amount * player.guard);
  if (player.shield === 0) player.shieldLock = breakTime;
}

// Keep order and remove every arrival before any impact can alter the shot list.
export function collectArrivals(shots, arrivals, dt) {
  let active = 0;
  for (const shot of shots) {
    shot.life += dt;
    if (shot.life >= shot.duration) arrivals.push(shot);
    else if (shot.life < shot.duration) shots[active++] = shot;
  }
  shots.length = active;
}
