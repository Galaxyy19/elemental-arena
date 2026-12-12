import { buddyAttackStatus, buddyProfile } from './buddies.js';
import { E, SPECIALS } from './rules.js';

export const SKILL_GROUP = {
  power: 'spellSkills', haste: 'spellSkills',
  vital: 'survivalSkills', guard: 'survivalSkills',
  special: 'elementSkills', focus: 'elementSkills', mastery: 'elementSkills',
  buddy: 'shopBuddyOffers'
};

const rounded = value => Number(value.toFixed(1));
const seconds = value => `${Number(value.toFixed(2))}s`;
const percent = value => `${Math.round(100 * value)}%`;
const basicDamage = (game, element) => rounded(E[element].damage * game.power * (buddyProfile(game)?.spellPower ?? 1));
const specialDamage = (game, element) => rounded(SPECIALS[element][game.specialLevel - 1].damage * (1 + game.mastery * .15));

const traits = {
  fire(g) { return `${rounded(7 + g.mastery * 2.5)} burn DPS · ${seconds(2.2 + g.mastery * .5)} burn`; },
  water(g) { return `${seconds(2.4 + g.mastery * .7)} slow`; },
  earth(g) { return `${percent(E.earth.shield * Math.max(.55, 1 - g.mastery * .10))} damage through shield`; },
  lightning(g) { return `${rounded((5 + g.mastery * 2) * g.power * (buddyProfile(g)?.spellPower ?? 1))} chain damage · ${g.mastery >= 3 ? '2 follow-up targets' : '1 follow-up target'}`; }
};

const readouts = {
  power: (g, e) => `${basicDamage(g, e)} damage`,
  haste: (g, e) => seconds(E[e].cd * g.haste),
  vital: g => `${g.maxHp} max health`,
  guard: g => `${percent(g.guard)} shield drain`,
  focus: g => `${percent(g.focus)} charge gained`,
  mastery: (g, e) => `${specialDamage(g, e)} special damage`,
  special: (g, e) => `${specialDamage(g, e)} special damage`,
  buddy: g => {
    const buddy = buddyProfile(g);
    return `${buddy.damage} damage / ${buddy.interval}s`;
  }
};

export function skillReadout(game, element, { id, offer }) {
  const read = readouts[id];
  const current = read(game, element);
  if (!offer) return { current, effect: id === 'mastery' ? traits[element](game) : '' };

  // Upgrade effects apply to the copy, so preview and purchase use the same rules.
  const next = { ...game };
  offer.apply(next);
  let effect = '';
  if (id === 'vital') effect = `Heals ${Math.ceil(next.hp) - Math.ceil(game.hp)} now`;
  if (id === 'mastery') effect = `${traits[element](game)} → ${traits[element](next)}`;
  if (id === 'special') {
    const special = SPECIALS[element][next.specialLevel - 1];
    effect = `${special.name} · ${special.description}`;
  }
  if (id === 'buddy') {
    const buddy = buddyProfile(next);
    effect = `${offer.name} · ${buddy.passive} · ${buddyAttackStatus(buddy)}`;
  }
  return { current, next: read(next, element), effect };
}
