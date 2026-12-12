import assert from 'node:assert/strict';
import test from 'node:test';
import { beginWaveAttack, releaseWaveAttack, waveThreats } from '../src/wave-attacks.js';
import { recordWaveImpact, waveImpacts } from '../src/presentation.js';

const opponent = type => ({ type, x: 480, y: 145 });

test('Chargers and Heavies lock distinct sequences without retargeting', () => {
  const charger = opponent('charger');
  beginWaveAttack(charger, 1, 2);
  assert.equal(charger.waveMove, 'rush');
  beginWaveAttack(charger, 0, 4);
  assert.equal(charger.waveMove, 'return');
  assert.deepEqual(releaseWaveAttack(charger).map(shot => [shot.lane, shot.duration]), [[0, .43], [2, .94]]);

  const heavy = opponent('heavy');
  beginWaveAttack(heavy, 2, 4);
  assert.equal(heavy.waveMove, 'hammer');
  beginWaveAttack(heavy, 2, 4);
  assert.equal(heavy.waveMove, 'fault');
  assert.deepEqual(releaseWaveAttack(heavy).map(shot => [shot.lane, shot.duration]), [[2, .60], [1, 1.12]]);
});

test('the first Guardian uses two moves and later Guardians add a shieldable arena pulse', () => {
  const first = opponent('guardian');
  const later = opponent('guardian');
  for (let i = 0; i < 3; i++) {
    beginWaveAttack(first, 0, 5);
    beginWaveAttack(later, 0, 10);
  }
  assert.equal(first.waveMove, 'sweep');
  assert.equal(later.waveMove, 'pulse');
  assert.deepEqual(releaseWaveAttack(later).map(shot => shot.lane), [null]);
  assert.deepEqual(waveThreats({ mode: 'waves', enemies: [later], shots: [] }).warnings, Array(3).fill(later.wind));
});

test('staggered warnings show each lane close to the real impact', () => {
  const guardian = opponent('guardian');
  guardian.attackSequence = 1;
  beginWaveAttack(guardian, 1, 10);
  assert.equal(guardian.waveMove, 'volley');
  const game = { mode: 'waves', enemies: [guardian], shots: [] };
  assert.deepEqual(waveThreats(game).warnings, [Infinity, guardian.wind, Infinity]);
  guardian.wind = 0;
  game.shots = releaseWaveAttack(guardian);
  assert.deepEqual(waveThreats(game).warnings, [Infinity, .59, Infinity]);
  game.shots.shift();
  game.shots.forEach(shot => { shot.life = .50; });
  assert.ok(Number.isFinite(waveThreats(game).warnings[0]));
  assert.equal(waveThreats(game).warnings[2], Infinity);
  assert.equal(waveThreats(game).featured.name, 'Rune Volley');
});

test('impact snapshots remain anchored and bounded across a replay', () => {
  const game = { time: 1 };
  const shot = { waveMove: 'hammer', tx: 480, ty: 365 };
  for (let i = 0; i < 15; i++) recordWaveImpact(game, shot);
  shot.tx = 300;
  assert.equal(waveImpacts(game).length, 10);
  assert.equal(waveImpacts(game)[0].x, 480);
  assert.deepEqual(waveImpacts({}), []);
});
