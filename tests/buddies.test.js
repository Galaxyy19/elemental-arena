import assert from 'node:assert/strict';
import test from 'node:test';
import { BUDDIES, BUDDY_FIRST_ATTACK, BUDDY_WAVE, buddyProfile, buddyTargets, chooseBuddy } from '../src/buddies.js';
import { BLEND_WAVE } from '../src/blends.js';
import { buddyAttack, recordBuddyAttack, recordSpecial, specialEvent } from '../src/presentation.js';
import { buyWithSpirits, spiritOffers } from '../src/rules.js';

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
  assert.equal(game.buddyLevel, 1);
  assert.equal(game.buddyTimer, BUDDY_FIRST_ATTACK);
  assert.equal(game.spirits, 25);
});

test('all buddies use the Spirit wallet and cap at level 3, with stronger passives and shorter intervals', () => {
  for (const [id, passive] of [['cinderfox', 'spellPower'], ['moonjelly', 'shieldRecovery'], ['thornback', 'damageTaken']]) {
    const game = { buddyUnlocked: true, spirits: 19, spiritPurchases: {}, upgrades: 0, specialLevel: 1 };
    const buy = () => buyWithSpirits(game, 'fire', 'buddy');
    assert.equal(buy(), false);
    assert.equal(chooseBuddy(game, id), true);
    const first = buddyProfile(game);
    assert.equal(spiritOffers(game, 'fire')[0].cost, 20);
    assert.equal(buy(), false);
    assert.equal(game.spirits, 19);
    game.spirits = 65;
    game.buddyTimer = first.interval;
    assert.equal(buy(), true);
    assert.equal(game.buddyLevel, 2);
    assert.equal(game.spirits, 45);
    assert.equal(spiritOffers(game, 'fire')[0].cost, 45);
    const second = buddyProfile(game);
    assert.equal(game.buddyTimer, second.interval);
    game.buddyTimer = .5;
    assert.equal(buy(), true);
    assert.equal(game.buddyTimer, .5);
    const third = buddyProfile(game);
    assert.ok(third.damage > second.damage && second.damage > first.damage);
    assert.ok(third.interval < second.interval && second.interval < first.interval);
    if (id === 'thornback') assert.ok(third[passive] < second[passive] && second[passive] < first[passive]);
    else assert.ok(third[passive] > second[passive] && second[passive] > first[passive]);
    assert.equal(game.spirits, 0);
    assert.equal(game.upgrades, 2);
    assert.equal(game.buddyLevel, 3);
    game.spirits = 100;
    assert.equal(buy(), false);
    assert.equal(game.spirits, 100);
  }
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
