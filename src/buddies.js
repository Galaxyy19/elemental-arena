export const BUDDY_WAVE = 15;
export const BUDDY_FIRST_ATTACK = 2.5;

export const BUDDIES = {
  cinderfox: {
    name: 'Cinderfox', color: '#ffad68', glyph: '✦', element: 'fire',
    passive: '+15% basic spell damage', spellPower: 1.15,
    attack: 'Ember Pounce', description: 'Burns one enemy',
    interval: 8, damage: 48, burn: 3.5, range: 0
  },
  moonjelly: {
    name: 'Moonjelly', color: '#96f0ff', glyph: '☾', element: 'water',
    passive: '+30% shield regeneration', shieldRecovery: 1.30,
    attack: 'Moon Tide', description: 'Slows all enemies',
    interval: 11, damage: 28, slow: 4, range: 2
  },
  thornback: {
    name: 'Thornback', color: '#b7ed83', glyph: '◆', element: 'earth',
    passive: '18% less health damage from enemy attacks', damageTaken: .82,
    attack: 'Runestone Crash', description: 'Interrupts nearby lanes',
    interval: 12, damage: 34, delay: 1.5, range: 1
  }
};

const BUDDY_TIERS = {
  cinderfox: [BUDDIES.cinderfox,
    { ...BUDDIES.cinderfox, passive: '+20% basic spell damage', spellPower: 1.20, damage: 64, interval: 7, burn: 4.5 },
    { ...BUDDIES.cinderfox, passive: '+25% basic spell damage', spellPower: 1.25, damage: 84, interval: 6, burn: 5.5 }],
  moonjelly: [BUDDIES.moonjelly,
    { ...BUDDIES.moonjelly, passive: '+40% shield regeneration', shieldRecovery: 1.40, damage: 39, interval: 10, slow: 4.6 },
    { ...BUDDIES.moonjelly, passive: '+50% shield regeneration', shieldRecovery: 1.50, damage: 52, interval: 9, slow: 5.2 }],
  thornback: [BUDDIES.thornback,
    { ...BUDDIES.thornback, passive: '22% less health damage from enemy attacks', damageTaken: .78, damage: 46, interval: 11, delay: 2 },
    { ...BUDDIES.thornback, passive: '26% less health damage from enemy attacks', damageTaken: .74, damage: 60, interval: 10, delay: 2.5 }]
};

const BUDDY_COSTS = [30, 60];

export function buddyProfile(game) {
  return BUDDY_TIERS[game.buddy]?.[(game.buddyLevel || 1) - 1];
}

export function buddyMaxRank(id) {
  return BUDDY_TIERS[id]?.length ?? 0;
}

export function buddyAttackSummary(buddy) {
  return `${buddy.damage} damage / ${buddy.interval}s · ${buddyAttackStatus(buddy)}`;
}

export function buddyAttackStatus(buddy) {
  if (buddy.burn) return `burn ${buddy.burn}s`;
  if (buddy.slow) return `slow ${buddy.slow}s`;
  return `delay ${buddy.delay}s`;
}

export function buddyUpgrade(game) {
  const level = (game.buddyLevel || 1) + 1;
  const next = BUDDY_TIERS[game.buddy]?.[level - 1];
  if (!next) return null;
  return {
    id: 'buddy', name: `${next.name} · Lv. ${level}`, color: next.color,
    desc: `${next.passive} · ${buddyAttackSummary(next)}`,
    cost: BUDDY_COSTS[level - 2],
    apply(game) {
      game.buddyLevel = level;
      game.buddyTimer = Math.min(game.buddyTimer, next.interval);
    }
  };
}

export function chooseBuddy(game, id) {
  if (!game.buddyUnlocked || game.buddy || !Object.prototype.hasOwnProperty.call(BUDDIES, id)) return false;
  game.buddy = id;
  game.buddyLevel = 1;
  game.buddyTimer = BUDDY_FIRST_ATTACK;
  return true;
}

export function buddyTargets(buddy, enemies, primary) {
  return enemies.filter(enemy => Math.abs(enemy.lane - primary.lane) <= buddy.range);
}

// Simulation-space offset shared by both renderers.
export const BUDDY_OFFSET = 63;
