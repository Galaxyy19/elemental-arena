import test from 'node:test';
import assert from 'node:assert/strict';
import { BLENDS, blendDamage, blendOptions, blendVictims, selectBlend } from '../src/blends.js';
import { recordBlend, specialEvent, specialWorld } from '../src/presentation.js';

test('all six elemental pairs are selectable once per run from either constituent', () => {
  assert.equal(Object.keys(BLENDS).length, 6);
  const combinations = new Set();
  for (const [id, blend] of Object.entries(BLENDS)) {
    combinations.add([...blend.elements].sort().join('+'));
    for (const element of blend.elements) {
      const game = { blendUnlocked: false, blend: null };
      assert.equal(blendOptions(element).length, 3);
      assert.equal(selectBlend(game, element, id), false);
      game.blendUnlocked = true;
      assert.equal(selectBlend(game, element, 'constructor'), false);
      assert.equal(selectBlend(game, element, id), true);
      assert.equal(selectBlend(game, element, id), false);
    }
  }
  assert.equal(combinations.size, 6);
  assert.equal(selectBlend({ blendUnlocked: true }, 'earth', 'steam'), false);
});

test('hybrid range and damage respect their targets and enemy types', () => {
  const enemies = [{ lane: 0, type: 'caster' }, { lane: 1, type: 'heavy' }, { lane: 2, type: 'guardian' }];
  assert.deepEqual(blendVictims(BLENDS.glacier, enemies, enemies[0]), [enemies[0]]);
  assert.deepEqual(blendVictims(BLENDS.magma, enemies, enemies[0]), enemies.slice(0, 2));
  assert.equal(blendDamage(BLENDS.plasma, enemies[1], false), 54);
  assert.equal(blendDamage(BLENDS.quake, enemies[2], false), 96);
});

test('blend visuals carry both elements and outlast the impact without spending special charge', () => {
  const game = { time: 1, x: 480, charge: 65 };
  recordBlend(game, BLENDS.steam, [{ x: 300, y: 200 }]);
  assert.equal(specialEvent(game).blend.name, 'Steam Nova');
  assert.equal(game.charge, 65);
  game.time = 2.5;
  game.specialFx = 0;
  assert.deepEqual(specialWorld(game).elements, ['fire', 'water']);
  game.time = 5;
  assert.equal(specialWorld(game), null);
});
