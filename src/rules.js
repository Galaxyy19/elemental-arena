export const E = {
  fire: { name: 'Fire', title: 'Inferno', glyph: '🔥', color: '#ffaf59', desc: 'Powerful bursts and burning damage.', role: 'Burn damage', damage: 22, cd: .50, shield: .46, special: 'Flame wave' },
  water: { name: 'Water', title: 'Frost', glyph: '❄', color: '#72ddff', desc: 'Fast ice shards slow the enemy attack cycle.', role: 'Slow enemies', damage: 17, cd: .39, shield: .38, special: 'Tidal burst' },
  earth: { name: 'Earth', title: 'Titan', glyph: '◆', color: '#a5e78d', desc: 'Heavy rocks and the strongest shield.', role: 'Strong shield', damage: 31, cd: .74, shield: .22, special: 'Ground slam' },
  lightning: { name: 'Lightning', title: 'Storm', glyph: 'ϟ', color: '#d0a3ff', desc: 'Rapid bolts chain to a second nearby enemy.', role: 'Chain damage', damage: 15, cd: .32, shield: .52, special: 'Chain shock' }
};
export const D = { casual: { damage: .65, hp: .82, pace: .8 }, normal: { damage: 1, hp: 1, pace: 1 }, master: { damage: 1.3, hp: 1.18, pace: 1.2 } };
export const U = [
  { id: 'power', name: 'Arcane Force', desc: '+20% basic spell damage', apply: g => g.power += .2 },
  { id: 'haste', name: 'Quick Casting', desc: '15% faster basic spells', apply: g => g.haste *= .85, ok: g => g.haste > .45 },
  { id: 'vital', name: 'Vital Heart', desc: '+20 max health and heal 25', apply: g => {
    g.maxHp += 20;
    g.hp = Math.min(g.maxHp, g.hp + 25);
  }}, { id: 'guard', name: 'Iron Ward', desc: '25% less shield energy loss', apply: g => g.guard *= .75, ok: g => g.guard > .3 },
  { id: 'focus', name: 'Elemental Focus', desc: '+25% special charge gained', apply: g => g.focus += .25 },
  { id: 'mastery', name: 'Element Mastery', desc: 'Strengthens your unique elemental effect', apply: g => g.mastery++, ok: g => g.mastery < 4 }
];
