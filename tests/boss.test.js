import assert from 'node:assert/strict';
import test from 'node:test';
import { BOSS_BUDGET, bossWarnings, makeColossus, tickColossus } from '../src/boss.js';

test('Rift Cleave locks two lanes and does not retarget during its windup', () => {
  const boss = makeColossus(1);
  assert.equal(BOSS_BUDGET, 150);
  assert.equal(tickColossus(boss, 1, 1.7, 1).move, 'cleave');
  assert.deepEqual(boss.targets, [1, 0]);
  const { shots } = tickColossus(boss, 2, 1.2, 1);
  assert.deepEqual(shots.map(shot => shot.lane), [1, 0]);
  assert.ok(boss.timer > 0);
});

test('Meteor Crown schedules three staggered strikes and warns about the first threat', () => {
  const boss = makeColossus(1);
  boss.hp = boss.max * .3;
  assert.equal(tickColossus(boss, 2, 1.7, 1).move, 'meteor');
  assert.equal(boss.phase, 3);
  const game = { mode: 'boss', enemies: [boss], shots: [] };
  assert.deepEqual(bossWarnings(game), [Infinity, Infinity, boss.wind]);
  game.shots = tickColossus(boss, 1, 1.3, 1).shots;
  assert.deepEqual(game.shots.map(shot => shot.lane), [2, 0, 1]);
  assert.ok(game.shots[0].duration < game.shots[1].duration);
  assert.ok(game.shots[1].duration < game.shots[2].duration);
  assert.deepEqual(bossWarnings(game), [Infinity, Infinity, game.shots[0].duration]);
});

test('Singularity sends one shieldable impact for the arena and clears the cue when removed', () => {
  const boss = makeColossus(.82);
  boss.hp = boss.max * .55;
  assert.equal(tickColossus(boss, 0, 1.7, .8).move, 'singularity');
  assert.equal(boss.phase, 2);
  const { shots } = tickColossus(boss, 2, 1.5, .8);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].lane, null);
  assert.deepEqual(bossWarnings({ mode: 'boss', enemies: [boss], shots }), Array(3).fill(shots[0].duration));
  assert.deepEqual(bossWarnings({ mode: 'boss', enemies: [], shots: [] }), Array(3).fill(Infinity));
});
