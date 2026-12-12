import { buddyMaxRank, buddyProfile, buddyUpgrade } from './buddies.js';

export const E = {
  fire: { name: 'Fire', title: 'Inferno', glyph: '🔥', color: '#ffaf59', desc: 'Powerful bursts and burning damage.', role: 'Burn damage', damage: 24, cd: .50, shield: .46 },
  water: { name: 'Water', title: 'Frost', glyph: '❄', color: '#72ddff', desc: 'Fast ice shards slow the enemy attack cycle.', role: 'Slow enemies', damage: 17, cd: .39, shield: .38 },
  earth: { name: 'Earth', title: 'Titan', glyph: '◆', color: '#a5e78d', desc: 'Heavy rocks and the strongest shield.', role: 'Strong shield', damage: 31, cd: .74, shield: .22 },
  lightning: { name: 'Lightning', title: 'Storm', glyph: 'ϟ', color: '#d0a3ff', desc: 'Rapid bolts chain to a second nearby enemy.', role: 'Chain damage', damage: 14, cd: .36, shield: .52 }
};
export const SPECIALS = {
  fire: [
    { name: 'Flame Wave', damage: 60, burn: 5 },
    { name: 'Magma Eruption', damage: 72, burn: 7, description: 'Eruptions burst under enemies and burn them for 7 seconds.' },
    { name: 'Phoenix Inferno', damage: 84, burn: 9, description: 'A flaming phoenix sweeps the arena and burns enemies for 9 seconds.' }
  ],
  water: [
    { name: 'Tidal Burst', damage: 60, slow: 5, delay: 3 },
    { name: 'Glacial Surge', damage: 72, slow: 7, delay: 3.7, description: 'Ice spikes interrupt attacks and slow enemies for 7 seconds.' },
    { name: 'Crystal Storm', damage: 84, slow: 9, delay: 4.5, description: 'Jagged crystal crowns interrupt attacks and slow enemies for 9 seconds.' }
  ],
  earth: [
    { name: 'Ground Slam', damage: 78, heal: 6 },
    { name: 'Faultline', damage: 94, heal: 10, description: 'Rising stone fractures the arena, restores your shield, and heals 10 health.' },
    { name: 'Monolith Rise', damage: 110, heal: 14, description: 'Emerald monoliths erupt, restore your shield, and heal 14 health.' }
  ],
  lightning: [
    { name: 'Chain Shock', damage: 48, delay: 2.2 },
    { name: 'Thunderfall', damage: 58, delay: 3, description: 'Thunderbolts strike every enemy and delay their next windup.' },
    { name: 'Tempest Conduit', damage: 68, delay: 4, description: 'A web of lightning links enemies and delays their next windup further.' }
  ]
};

export function specialUpgrade(element, level) {
  const next = SPECIALS[element][level];
  if (!next) return null;
  return {
    id: 'special',
    cost: level === 1 ? 20 : 50,
    name: `Special Lv. ${level + 1} · ${next.name}`,
    desc: `${next.damage} base damage. ${next.description}`,
    apply: game => { game.specialLevel = level + 1; }
  };
}

export const D = { casual: { damage: .65, hp: .82, pace: .8 }, normal: { damage: 1, hp: 1, pace: 1 }, master: { damage: 1.3, hp: 1.18, pace: 1.2 } };
const ranks = (g, id) => g.spiritPurchases[id] ?? 0;
export const U = [
  { id: 'power', cost: 8, name: 'Arcane Force', max: 8, desc: '+20% basic spell damage', apply: g => g.power += .2, ok: g => ranks(g, 'power') < 8 },
  { id: 'haste', cost: 9, name: 'Quick Casting', max: 5, desc: '15% faster basic spells', apply: g => g.haste *= .85, ok: g => g.haste > .45 },
  { id: 'vital', cost: 9, name: 'Vital Heart', max: 6, ok: g => ranks(g, 'vital') < 6, desc: '+20 max health and heal 25', apply: g => {
    g.maxHp += 20;
    g.hp = Math.min(g.maxHp, g.hp + 25);
  }}, { id: 'guard', cost: 8, name: 'Iron Ward', max: 5, desc: '25% less shield energy loss', apply: g => g.guard *= .75, ok: g => g.guard > .3 },
  { id: 'focus', cost: 10, name: 'Elemental Focus', max: 3, desc: '+25% special charge gained', apply: g => g.focus += .25, ok: g => ranks(g, 'focus') < 3 },
  { id: 'mastery', cost: 12, name: 'Element Mastery', max: 4, desc: 'Strengthens your unique elemental effect', apply: g => g.mastery++, ok: g => g.mastery < 4 }
];

export const waveSpirits = 3;

export function enemySpirits(type) {
  if (type === 'guardian') return 7;
  return type === 'heavy' ? 2 : 1;
}

export function spiritOffers(game, element) {
  const buddy = buddyUpgrade(game);
  const evolution = specialUpgrade(element, game.specialLevel);
  const blessings = U.filter(upgrade => !upgrade.ok || upgrade.ok(game)).map(upgrade => ({
    ...upgrade,
    cost: upgrade.cost + (game.spiritPurchases[upgrade.id] ?? 0) * 3
  }));
  return [buddy, evolution].filter(Boolean).concat(blessings);
}

export function spiritSkills(game, element) {
  const offers = new Map(spiritOffers(game, element).map(offer => [offer.id, offer]));
  const buddy = buddyProfile(game);
  const skills = [{ id: 'special', name: 'Special', current: SPECIALS[element][game.specialLevel - 1].name,
    level: game.specialLevel, max: SPECIALS[element].length, color: E[element].color }];
  if (buddy) skills.unshift({ id: 'buddy', name: buddy.name, current: buddy.passive, color: buddy.color,
    level: game.buddyLevel || 1, max: buddyMaxRank(game.buddy) });
  for (const { id, name, max } of U) {
    skills.push({ id, name, level: id === 'mastery' ? game.mastery : game.spiritPurchases[id] ?? 0, max });
  }
  return skills.map(skill => ({ ...skill, offer: offers.get(skill.id) }));
}

export function buyWithSpirits(game, element, id) {
  const offer = spiritOffers(game, element).find(upgrade => upgrade.id === id);
  if (!offer || game.spirits < offer.cost) return false;
  game.spirits -= offer.cost;
  offer.apply(game);
  game.spiritPurchases[id] = (game.spiritPurchases[id] ?? 0) + 1;
  game.upgrades++;
  return true;
}
