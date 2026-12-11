import test from 'node:test';
import assert from 'node:assert/strict';
import { spiritOffers, buyWithSpirits, enemySpirits, waveSpirits } from '../src/rules.js';
import { recordSpecial, specialEvent, specialWorld } from '../src/presentation.js';

test('Spirits can be saved, spent on multiple purchases, and cannot go negative', () => {
  const game = { spirits: 27, spiritPurchases: {}, upgrades: 0, specialLevel: 1 };
  assert.equal(buyWithSpirits(game, 'fire', 'special'), true);
  assert.equal(game.spirits, 7);
  assert.equal(game.specialLevel, 2);
  assert.equal(buyWithSpirits(game, 'fire', 'special'), false);
  assert.equal(buyWithSpirits(game, 'fire', 'power'), false);
  game.spirits += 51;
  game.power = 1;
  assert.equal(buyWithSpirits(game, 'fire', 'power'), true);
  assert.equal(spiritOffers(game, 'fire').find(item => item.id === 'power').cost, 11);
  assert.equal(buyWithSpirits(game, 'fire', 'special'), true);
  assert.equal(game.spirits, 0);
  assert.equal(game.specialLevel, 3);
  assert.equal(game.upgrades, 3);
  assert.equal(spiritOffers(game, 'fire').some(item => item.id === 'special'), false);
  assert.deepEqual(['caster', 'heavy', 'guardian'].map(enemySpirits), [2, 3, 10]);
  assert.equal(waveSpirits, 5);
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
