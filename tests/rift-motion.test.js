import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetRift, RIFT_TIERS, RIFT_TIMING, riftDefeat, riftPose, riftTier, trackRift } from '../src/rift-motion.js';

const enemy = (type, extra = {}) => ({ type, lane: 1, wind: 0, windMax: { caster: .8, charger: .65, heavy: .8, guardian: 1.15 }[type], flash: 0, ...extra });

test('every Waves enemy type has a spawn, recovery and defeat beat', () => {
  for (const type of ['caster', 'charger', 'heavy', 'guardian']) {
    const timing = RIFT_TIMING[type];
    assert.ok(timing.spawn > 0 && timing.recover > 0 && timing.defeat > 0, type);
  }
  // The Guardian's entrance and defeat are the longest: it marks a milestone.
  for (const type of ['caster', 'charger', 'heavy']) {
    assert.ok(RIFT_TIMING.guardian.spawn > RIFT_TIMING[type].spawn);
    assert.ok(RIFT_TIMING.guardian.defeat > RIFT_TIMING[type].defeat);
  }
});

test('corruption tiers follow the wave and never change gameplay', () => {
  assert.deepEqual(RIFT_TIERS, [6, 12, 20]);
  assert.deepEqual([1, 5, 6, 11, 12, 19, 20, 40].map(riftTier), [0, 0, 1, 1, 2, 2, 3, 3]);
  // Guardians arrive every fifth wave, so each looks grander than the last.
  assert.deepEqual([5, 10, 15, 20].map(riftTier), [0, 1, 2, 3]);
});

test('the wind-up pose is exactly the gameplay wind-up progress', () => {
  const memory = {}, foe = enemy('heavy');
  trackRift(memory, foe, 0);
  for (const left of [.8, .6, .4, .2, .01]) {
    foe.wind = left;
    trackRift(memory, foe, 1);
    const pose = riftPose(memory, foe, 1);
    assert.ok(Math.abs(pose.wind - (1 - left / .8)) < 1e-9, left);
    assert.equal(pose.strike, 0, 'no follow-through during the wind-up');
  }
});

test('the follow-through starts on the frame the attack leaves and fades by the recovery time', () => {
  const memory = {}, foe = enemy('caster', { wind: .1 });
  trackRift(memory, foe, 2);
  foe.wind = 0; // gameplay fired the shot this update
  trackRift(memory, foe, 2.016);
  assert.equal(memory.released, 2.016);
  assert.equal(riftPose(memory, foe, 2.016).strike, 1);
  const mid = riftPose(memory, foe, 2.016 + RIFT_TIMING.caster.recover / 2).strike;
  assert.ok(mid > 0 && mid < 1);
  assert.equal(riftPose(memory, foe, 2.016 + RIFT_TIMING.caster.recover).strike, 0);
  // A new wind-up cancels any remaining follow-through.
  foe.wind = .7;
  assert.equal(riftPose(memory, foe, 2.05).strike, 0);
});

test('spawns ease in from the first frame the enemy is seen; reduced motion skips them', () => {
  const memory = {}, foe = enemy('guardian');
  trackRift(memory, foe, 10);
  assert.equal(riftPose(memory, foe, 10).spawn, 0);
  assert.ok(Math.abs(riftPose(memory, foe, 10 + RIFT_TIMING.guardian.spawn / 2).spawn - .5) < 1e-9);
  assert.ok(riftPose(memory, foe, 10 + RIFT_TIMING.guardian.spawn).spawn > 1 - 1e-9);
  assert.equal(riftPose(memory, foe, 12).spawn, 1);
  assert.equal(riftPose(memory, foe, 10, false).spawn, 1);
  assert.equal(riftPose(memory, foe, 13, false).phase, 0, 'no idle motion when reduced');
  forgetRift(memory);
  trackRift(memory, foe, 20);
  assert.equal(memory.born, 20, 'a pooled actor starts a fresh entrance');
});

test('hits flinch for the flash time; defeats end within their beat', () => {
  const memory = {};
  assert.equal(riftPose(memory, enemy('charger', { flash: .13 }), 0).hit, 1);
  assert.equal(riftPose(memory, enemy('charger', { flash: 0 }), 0).hit, 0);
  assert.equal(riftDefeat('heavy', 5, 5), 0);
  assert.ok(Math.abs(riftDefeat('heavy', 5, 5 + RIFT_TIMING.heavy.defeat) - 1) < 1e-9);
  assert.equal(riftDefeat('heavy', 5, 5.1, false), 1, 'reduced motion removes the defeated at once');
});

test('posing reuses the caller\'s object', () => {
  const memory = {}, out = {}, foe = enemy('caster');
  assert.equal(riftPose(memory, foe, 1, true, out), out);
  assert.equal(riftPose(memory, foe, 2, true, out), out);
});
