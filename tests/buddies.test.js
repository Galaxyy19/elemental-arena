import assert from 'node:assert/strict';
import test from 'node:test';
import { BUDDIES, BUDDY_FIRST_ATTACK, BUDDY_WAVE, buddyTargets, chooseBuddy } from '../src/buddies.js';
import { BLEND_WAVE } from '../src/blends.js';
import { buddyAttack, recordBuddyAttack, recordSpecial, specialEvent } from '../src/presentation.js';

test('a run can choose one of three buddies after its own unlock milestone', () => {
  const game = { buddyUnlocked: false, spirits: 25 };
  assert.equal(BLEND_WAVE, 10);
  assert.equal(BUDDY_WAVE, 15);
  assert.equal(Object.keys(BUDDIES).length, 3);
  assert.equal(chooseBuddy(game, 'cinderfox'), false);
  game.buddyUnlocked = true;
  assert.equal(chooseBuddy(game, 'constructor'), false);
  assert.equal(chooseBuddy(game, 'cinderfox'), true);
  assert.equal(chooseBuddy(game, 'moonjelly'), false);
  assert.equal(game.buddy, 'cinderfox');
  assert.equal(game.buddyTimer, BUDDY_FIRST_ATTACK);
  assert.equal(game.spirits, 25);
});

test('Ember Pounce isolates one lane, Moon Tide reaches all lanes, and Runestone Crash reaches adjacent lanes', () => {
  const enemies = [0, 1, 2].map(lane => ({ lane }));
  const [left, center] = enemies;
  assert.deepEqual(buddyTargets(BUDDIES.cinderfox, enemies, left), [left]);
  assert.deepEqual(buddyTargets(BUDDIES.moonjelly, enemies, left), enemies);
  assert.deepEqual(buddyTargets(BUDDIES.thornback, enemies, left), [left, center]);
  assert.deepEqual(buddyTargets(BUDDIES.thornback, enemies, center), enemies);
});

test('buddy effects capture damage locations and expire independently of the elemental special', () => {
  const game = { buddy: 'moonjelly', time: 1, x: 480 };
  const victim = { x: 300, y: 146 };
  recordSpecial(game, 'fire', 2, [victim]);
  recordBuddyAttack(game, victim, [victim]);
  victim.x = 660;
  assert.deepEqual(buddyAttack(game).targets, [{ x: 300, y: 146 }]);
  assert.equal(buddyAttack(game).primary.x, 300);
  assert.equal(buddyAttack(game).id, 'moonjelly');
  assert.equal(specialEvent(game).element, 'fire');
  assert.equal(game.specialFx, .8);
  game.time = 2.16;
  assert.equal(buddyAttack(game), undefined);
  assert.equal(buddyAttack({ ...game }), undefined);
});
