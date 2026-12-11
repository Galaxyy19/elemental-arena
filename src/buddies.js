export const BUDDY_WAVE = 15;
export const BUDDY_FIRST_ATTACK = 2.5;

export const BUDDIES = {
  cinderfox: {
    name: 'Cinderfox', color: '#ffad68', glyph: '✦', element: 'fire',
    passive: '+15% basic spell damage', spellPower: 1.15,
    attack: 'Ember Pounce', description: 'A fiery claw strike burns the most threatening enemy.',
    interval: 8, damage: 48, burn: 3.5, range: 0
  },
  moonjelly: {
    name: 'Moonjelly', color: '#96f0ff', glyph: '☾', element: 'water',
    passive: '+30% shield regeneration', shieldRecovery: 1.30,
    attack: 'Moon Tide', description: 'An expanding lunar tide damages and slows every enemy.',
    interval: 11, damage: 28, slow: 4, range: 2
  },
  thornback: {
    name: 'Thornback', color: '#b7ed83', glyph: '◆', element: 'earth',
    passive: '18% less health damage from enemy attacks', damageTaken: .82,
    attack: 'Runestone Crash', description: 'Runestones erupt in the target and adjacent lanes, interrupting windups.',
    interval: 12, damage: 34, delay: 1.5, range: 1
  }
};

export function chooseBuddy(game, id) {
  if (!game.buddyUnlocked || game.buddy || !Object.prototype.hasOwnProperty.call(BUDDIES, id)) return false;
  game.buddy = id;
  game.buddyTimer = BUDDY_FIRST_ATTACK;
  return true;
}

export function buddyTargets(buddy, enemies, primary) {
  return enemies.filter(enemy => Math.abs(enemy.lane - primary.lane) <= buddy.range);
}

// Simulation-space offset shared by both renderers.
export const BUDDY_OFFSET = 63;
