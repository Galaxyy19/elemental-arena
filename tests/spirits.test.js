import test from 'node:test';
import assert from 'node:assert/strict';
import { spiritOffers, spiritSkills, buyWithSpirits, enemySpirits, waveSpirits } from '../src/rules.js';
import { recordSpecial, specialEvent, specialWorld } from '../src/presentation.js';
import { skillReadout } from '../src/shop-display.js';

test('shop previews use the same purchase effects without changing the run', () => {
  const game = { spirits: 150, spiritPurchases: {}, upgrades: 0, specialLevel: 1, mastery: 2,
    hp: 55, maxHp: 100, power: 1, haste: 1, focus: 1, guard: 1, buddy: 'cinderfox', buddyLevel: 1, buddyTimer: 5 };
  const before = structuredClone(game);
  const read = (element, id) => skillReadout(game, element, spiritSkills(game, element).find(skill => skill.id === id));
  assert.equal(read('lightning', 'mastery').effect, '10.3 chain damage · 1 follow-up target → 12.6 chain damage · 2 follow-up targets');
  assert.equal(read('fire', 'vital').effect, 'Heals 25 now');
  assert.equal(read('fire', 'buddy').next, '64 damage / 7s');
  assert.equal(read('fire', 'power').next, '33.1 damage');
  assert.deepEqual(game, before);
  const projected = read('water', 'special').next;
  assert.equal(buyWithSpirits(game, 'water', 'special'), true);
  assert.equal(read('water', 'special').current, projected);
});

test('Spirits can be saved, spent on multiple purchases, and cannot go negative', () => {
  const game = { spirits: 35, spiritPurchases: {}, upgrades: 0, specialLevel: 1 };
  assert.equal(buyWithSpirits(game, 'fire', 'special'), true);
  assert.equal(game.spirits, 7);
  assert.equal(game.specialLevel, 2);
  assert.equal(buyWithSpirits(game, 'fire', 'special'), false);
  assert.equal(buyWithSpirits(game, 'fire', 'power'), false);
  game.spirits += 66;
  game.power = 1;
  assert.equal(buyWithSpirits(game, 'fire', 'power'), true);
  assert.equal(spiritOffers(game, 'fire').find(item => item.id === 'power').cost, 11);
  assert.equal(buyWithSpirits(game, 'fire', 'special'), true);
  assert.equal(game.spirits, 0);
  assert.equal(game.specialLevel, 3);
  assert.equal(game.upgrades, 3);
  assert.equal(spiritOffers(game, 'fire').some(item => item.id === 'special'), false);
});

test('Waves pay three Spirits per clear and favor heavy enemies and Guardians', () => {
  assert.deepEqual(['caster', 'charger', 'heavy', 'guardian'].map(enemySpirits), [1, 1, 2, 7]);
  assert.equal(3 * enemySpirits('caster') + waveSpirits, 6);
  assert.equal(enemySpirits('guardian') + waveSpirits, 10);
});

test('the skill chart retains earned ranks after their last purchase', () => {
  const game = { spirits: 150, spiritPurchases: {}, upgrades: 0, specialLevel: 3,
    buddy: 'moonjelly', buddyLevel: 3, power: 1, haste: 1, guard: 1, mastery: 4 };
  const skills = () => new Map(spiritSkills(game, 'fire').map(skill => [skill.id, skill]));
  for (const [id, level] of [['special', 3], ['buddy', 3], ['mastery', 4]]) {
    assert.equal(skills().get(id).level, level);
    assert.equal(skills().get(id).max, level);
    assert.equal(skills().get(id).offer, undefined);
  }
  assert.equal(skills().get('power').max, 8);
  assert.equal(buyWithSpirits(game, 'fire', 'power'), true);
  assert.equal(skills().get('power').level, 1);
  assert.equal(skills().get('power').offer.cost, 11);
  for (const id of ['haste', 'guard']) {
    game.spirits = 150;
    for (let rank = 0; rank < 5; rank++) assert.equal(buyWithSpirits(game, 'fire', id), true);
    assert.equal(skills().get(id).level, skills().get(id).max);
    assert.equal(skills().get(id).offer, undefined);
  }
});

test('higher tiers transform the environment more strongly and for longer than the attack', () => {
  const game = { x: 480, time: 0 };
  const intensities = [1, 2, 3].map(level => {
    game.time = 0;
    recordSpecial(game, 'fire', level, []);
    game.time = .5;
    return specialWorld(game).intensity;
  });
  assert.ok(intensities[0] < intensities[1] && intensities[1] < intensities[2]);
  recordSpecial(game, 'water', 3, []);
  game.specialFx = 0;
  game.time = 3;
  assert.equal(specialEvent(game), undefined);
  assert.equal(specialWorld(game).element, 'water');
  game.time = 5;
  assert.equal(specialWorld(game), null);
});

test('power, vital and focus ranks are capped', () => {
  const game = { spirits: 9999, spiritPurchases: {}, upgrades: 0, specialLevel: 3,
    power: 1, haste: 1, guard: 1, focus: 1, maxHp: 100, hp: 100, mastery: 4 };
  for (const [id, cap] of [['power', 8], ['vital', 6], ['focus', 3]]) {
    let bought = 0;
    while (buyWithSpirits(game, 'fire', id)) bought++;
    assert.equal(bought, cap);
  }
  assert.equal(game.focus, 1.75);
});
