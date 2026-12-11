export const BLEND_WAVE = 15;
export const BLEND_COOLDOWN = 12;

export const BLENDS = {
  steam: {
    name: 'Steam Nova', elements: ['fire', 'water'], damage: 62, burn: 3, slow: 3.5, clear: 'all',
    description: 'Scalds and slows every enemy. Steam clears incoming attacks.',
    colors: { sky: '#65536a', floor: '#765457', accent: '#ffd6ac', light: '#ffdcd7' }
  },
  magma: {
    name: 'Magma Bastion', elements: ['fire', 'earth'], damage: 88, burn: 6, shield: 45, range: 1,
    description: 'Erupts under your target and nearby lanes. Restores 45 shield.',
    colors: { sky: '#6d2e22', floor: '#712d1d', accent: '#ffc15b', light: '#ff9951' }
  },
  plasma: {
    name: 'Plasma Chain', elements: ['fire', 'lightning'], damage: 96, falloff: .56, burn: 4, delay: 1.5,
    description: 'Hits your target hardest, then arcs to the others. Burns and interrupts.',
    colors: { sky: '#592448', floor: '#602c5a', accent: '#ffa6e8', light: '#ff99ce' }
  },
  glacier: {
    name: 'Glacier Wall', elements: ['water', 'earth'], damage: 76, slow: 6, shield: 100, range: 0, clear: 'lane',
    description: 'Crushes and slows the target lane, fully restores your shield, and clears shots aimed at you.',
    colors: { sky: '#52878c', floor: '#346e67', accent: '#c8fff0', light: '#a4f5dc' }
  },
  tempest: {
    name: 'Tempest Surge', elements: ['water', 'lightning'], damage: 68, slow: 4, delay: 3,
    description: 'A charged tide hits every enemy, slowing them and interrupting their attacks.',
    colors: { sky: '#354c8f', floor: '#333d83', accent: '#a4caff', light: '#a5b7ff' }
  },
  quake: {
    name: 'Thunderquake', elements: ['earth', 'lightning'], damage: 72, heavyBonus: 24, delay: 2.2, shield: 22,
    description: 'Shakes every lane, interrupts attacks, restores 22 shield, and hits heavy foes harder.',
    colors: { sky: '#4b3c5e', floor: '#49416b', accent: '#dac6ff', light: '#c9b0fa' }
  }
};

export function blendOptions(element) {
  return Object.entries(BLENDS).filter(([, blend]) => blend.elements.includes(element));
}

export function selectBlend(game, element, id) {
  const blend = BLENDS[id];
  if (!game.blendUnlocked || game.blend || !blend?.elements?.includes(element)) return false;
  game.blend = id;
  return true;
}

export function blendVictims(blend, enemies, target) {
  return [target, ...enemies.filter(enemy =>
    enemy !== target && Math.abs(enemy.lane - target.lane) <= (blend.range ?? 2)
  )];
}

export function blendDamage(blend, enemy, isTarget) {
  const heavy = enemy.type === 'heavy' || enemy.type === 'guardian';
  return Math.round(blend.damage * (isTarget ? 1 : blend.falloff ?? 1)) + (heavy ? blend.heavyBonus ?? 0 : 0);
}
