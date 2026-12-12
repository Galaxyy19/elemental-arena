import assert from 'node:assert/strict';
import test from 'node:test';
import { BOSS_BUDGET, BOSS_DIFFICULTIES, BOSS_FORMS, beginAwakening, bossAppearance,
  bossWarnings, makeColossus, tickColossus } from '../src/boss.js';
import { awakeningShot, bossAtmosphere } from '../src/boss-cinematic.js';

const normal = BOSS_DIFFICULTIES.normal;

test('an interrupted phase opener is retried before the pattern advances', () => {
  const boss = makeColossus('hard');
  boss.hp = boss.max * .66;
  beginAwakening(boss);
  assert.equal(tickColossus(boss, 0, 1, normal).move, 'eruption');
  boss.wind = 0;
  boss.timer = 0;
  assert.equal(tickColossus(boss, 2, .01, normal).move, 'eruption');
  assert.deepEqual(tickColossus(boss, 2, 2, normal).shots.map(shot => shot.lane), [2, 1]);
  assert.equal(tickColossus(boss, 1, 3, normal).move, 'singularity');
});

test('Rift Cleave locks two lanes and does not retarget during its windup', () => {
  const boss = makeColossus();
  assert.equal(BOSS_BUDGET, 150);
  assert.equal(tickColossus(boss, 1, 1.7, normal).move, 'cleave');
  assert.deepEqual(boss.targets, [1, 0]);
  const { shots } = tickColossus(boss, 2, 1.2, normal);
  assert.deepEqual(shots.map(shot => shot.lane), [1, 0]);
  assert.ok(boss.timer > 0);
});

test('Meteor Crown schedules three staggered strikes and warns about the first threat', () => {
  const boss = makeColossus();
  boss.sequence = 1;
  assert.equal(tickColossus(boss, 2, 1.7, normal).move, 'meteor');
  const game = { mode: 'boss', enemies: [boss], shots: [] };
  assert.deepEqual(bossWarnings(game), [Infinity, Infinity, boss.wind]);
  game.shots = tickColossus(boss, 1, 1.3, normal).shots;
  assert.deepEqual(game.shots.map(shot => shot.lane), [2, 0, 1]);
  assert.ok(game.shots[0].duration < game.shots[1].duration);
  assert.ok(game.shots[1].duration < game.shots[2].duration);
  assert.deepEqual(bossWarnings(game), [Infinity, Infinity, game.shots[0].duration]);
});

test('Singularity sends one shieldable impact for the arena and clears the cue when removed', () => {
  const boss = makeColossus('easy');
  boss.hp = boss.max * .55;
  beginAwakening(boss);
  boss.sequence = 1;
  assert.equal(tickColossus(boss, 0, 1.7, normal).move, 'singularity');
  assert.equal(boss.phase, 2);
  const { shots } = tickColossus(boss, 2, 1.5, normal);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].lane, null);
  assert.deepEqual(bossWarnings({ mode: 'boss', enemies: [boss], shots }), Array(3).fill(shots[0].duration));
  assert.deepEqual(bossWarnings({ mode: 'boss', enemies: [], shots: [] }), Array(3).fill(Infinity));
});

test('66% and 33% each clamp burst damage and reveal the next look during their own cinematic', () => {
  const boss = makeColossus();
  const game = { mode: 'boss', enemies: [boss], shots: [] };
  assert.equal(beginAwakening(boss), null);
  for (const index of [1, 2]) {
    const form = BOSS_FORMS[index];
    boss.hp = boss.max * form.threshold + .01;
    assert.equal(beginAwakening(boss), null);
    boss.hp -= boss.max;
    const shift = beginAwakening(boss);
    game.bossAwakening = shift;
    assert.equal(shift.phase, index + 1);
    assert.equal(boss.hp, boss.max * form.threshold);
    assert.equal(boss.wind, 0);
    assert.equal(bossAppearance(game), index);
    assert.equal(awakeningShot(shift), null);
    shift.elapsed = shift.duration * .60;
    assert.equal(bossAppearance(game), index + 1);
    assert.ok(awakeningShot(shift).push > .9);
    assert.equal(beginAwakening(boss), null);
    assert.equal(tickColossus(boss, 1, 1, normal).move, form.attack);
  }
});

test('both cinematics sustain the close-up, replace the sky, and return to the gameplay camera', () => {
  const boss = makeColossus();
  const game = { mode: 'boss', enemies: [boss] };
  for (const phase of [2, 3]) {
    boss.hp = boss.max * BOSS_FORMS[phase - 1].threshold;
    const shift = beginAwakening(boss);
    game.bossAwakening = shift;
    assert.ok(shift.duration >= 2);
    assert.deepEqual(bossAtmosphere(game), { from: phase - 1, to: phase, mix: 0, pulse: null });
    shift.elapsed = shift.duration * .23;
    const opening = awakeningShot(shift);
    assert.ok(phase === 2 ? opening.side < 0 && opening.height < -1 : opening.side > 0);
    assert.ok(bossAtmosphere(game).mix > 0 && bossAtmosphere(game).mix < 1);
    shift.elapsed = shift.duration * .58;
    const reveal = bossAtmosphere(game);
    assert.ok(awakeningShot(shift).push > .9);
    assert.equal(reveal.mix, 1);
    assert.ok(reveal.pulse > 0 && reveal.pulse < 1);
    shift.elapsed = shift.duration;
    assert.equal(awakeningShot(shift), null);
    game.bossAwakening = null;
    assert.deepEqual(bossAtmosphere(game), { from: phase, to: phase, mix: 1, pulse: null });
  }
  assert.equal(bossAtmosphere({ mode: 'boss', enemies: [makeColossus()] }).to, 1);
  assert.equal(bossAtmosphere({ mode: 'waves' }), null);
});

test('the new moves lock distinct patterns and difficulty settings scale health, telegraphs and pace', () => {
  for (const [key, hp] of [['easy', 960], ['normal', 1420], ['hard', 1880]]) {
    const boss = makeColossus(key);
    assert.equal(boss.max, hp);
    assert.equal(tickColossus(boss, 1, 2, BOSS_DIFFICULTIES[key]).move, 'cleave');
    assert.equal(boss.wind, 1.09 * BOSS_DIFFICULTIES[key].telegraph);
  }
  const boss = makeColossus();
  boss.hp = 650;
  beginAwakening(boss);
  assert.equal(tickColossus(boss, 1, 1, normal).move, 'eruption');
  const eruption = tickColossus(boss, 0, 2, normal).shots;
  assert.deepEqual(eruption.map(shot => shot.lane), [1, 0]);
  assert.ok(eruption[0].duration < eruption[1].duration);
  boss.hp = 200;
  beginAwakening(boss);
  assert.equal(tickColossus(boss, 1, 1, normal).move, 'void');
  const crossfire = tickColossus(boss, 2, 2, normal).shots;
  assert.deepEqual(crossfire.map(shot => shot.lane), [0, 2, 1]);
  assert.equal(crossfire[0].duration, crossfire[1].duration);
  assert.ok(crossfire[2].duration > crossfire[1].duration);
  assert.ok(crossfire[0].damage > eruption[0].damage);
});
