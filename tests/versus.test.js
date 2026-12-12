import test from 'node:test';
import assert from 'node:assert/strict';
import { createVersusMatch } from '../src/versus.js';
import { createVersusBindings } from '../src/versus-bindings.js';
import { VERSUS_RULES } from '../src/versus-rules.js';

function duel(elements = ['fire', 'fire'], rules = {}) {
  const match = createVersusMatch(rules);
  match.select('p1', elements[0]);
  match.select('p2', elements[1]);
  match.ready('p1', true);
  match.ready('p2', true);
  match.update(rules.countdownSeconds ?? VERSUS_RULES.countdownSeconds);
  assert.equal(match.state.phase, 'fight');
  return match;
}

function tap(match, id, action) {
  assert.equal(match.setAction(id, action, true), true);
  match.setAction(id, action, false);
}

test('unique player IDs and independent states support two selections of the same element', () => {
  const match = createVersusMatch();
  const [p1, p2] = match.state.players;
  assert.deepEqual([p1.id, p2.id], ['p1', 'p2']);
  assert.equal(match.select('p2', 'fire'), true);
  match.ready('p1', true);
  assert.equal(match.select('p1', 'water'), false);
  assert.equal(match.state.phase, 'setup');
  match.ready('p2', true);
  assert.equal(match.state.phaseTime, 3);
  assert.deepEqual([p1.element, p2.element], ['fire', 'fire']);
  assert.deepEqual([p1.hp, p2.hp, p1.shield, p2.shield, p1.charge, p2.charge], [100, 100, 100, 100, 0, 0]);
  assert.notEqual(p1.input.held.cast, p2.input.held.cast);
  assert.notEqual(p1.spiritPurchases, p2.spiritPurchases);
  assert.equal(match.setAction('p1', 'cast', true), false);
});

test('both players launch on the same tick and projectiles keep their owner and locked lane', () => {
  const match = duel(['lightning', 'earth']);
  const [p1, p2] = match.state.players;
  tap(match, 'p2', 'cast');
  tap(match, 'p1', 'cast');
  match.update(1 / 60);
  const projectiles = match.state.shots.map(shot => [shot.ownerId, shot.targetId, shot.element, shot.lane]);
  assert.deepEqual(projectiles, [['p1', 'p2', 'lightning', 1], ['p2', 'p1', 'earth', 1]]);
  assert.ok(p1.cd < p2.cd);
  assert.equal(match.state.remaining < 90, true);
  assert.equal(p1.hp, 100);
  assert.equal(p2.hp, 100);
});

test('held sources are independently released and only the attacker accrues hit charge', () => {
  const match = duel(['fire', 'water']);
  const [p1, p2] = match.state.players;
  match.setAction('p1', 'cast', true, 'keyboard');
  match.setAction('p1', 'cast', true, 'touch');
  match.setAction('p1', 'cast', false, 'keyboard');
  match.update(.80);
  assert.equal(p1.hp, 100);
  assert.equal(p1.burn, 0);
  assert.ok(p2.hp < 88 && p2.burn > 0);
  assert.ok(p1.charge >= 11);
  assert.equal(p2.charge, 0);
  assert.ok(match.state.shots.length > 0);
  match.setAction('p1', 'cast', false, 'touch');
  const launches = p1.castCount;
  match.update(.9);
  assert.equal(p1.castCount, launches);
  tap(match, 'p2', 'cast');
  match.update(.75);
  assert.ok(p1.slow > 0);
  assert.equal(p2.slow, 0);
});

test('lane movement is simultaneous and a sidestep evades a locked shot', () => {
  const match = duel();
  const [p1, p2] = match.state.players;
  tap(match, 'p1', 'cast');
  match.update(.53);
  tap(match, 'p1', 'left');
  tap(match, 'p2', 'right');
  match.update(.34);
  assert.deepEqual([p1.lane, p2.lane], [0, 2]);
  assert.equal(p2.hp, 100);
  assert.equal(p2.feedback, 'Dodge');
  assert.ok(p2.charge > 0);
  tap(match, 'p2', 'right');
  match.update(.5);
  assert.equal(p2.lane, 2);
  assert.equal(p2.dodge, 0);
});

test('perfect blocks prevent damage, held shields wear out and regenerate after release', () => {
  const match = duel();
  const [p1, p2] = match.state.players;
  tap(match, 'p1', 'cast');
  match.update(.63);
  match.setAction('p2', 'shield', true);
  match.update(.18);
  assert.equal(p2.perfect, 1);
  assert.equal(p2.hp, 100);
  assert.ok(p2.shield < 100 && p2.charge > p1.charge);
  tap(match, 'p1', 'cast');
  match.update(.83);
  assert.equal(p2.perfect, 1);
  assert.equal(p2.feedback, 'Blocked');
  assert.ok(p2.hp < 100 && p2.hp > 87);
  match.update(6);
  assert.equal(p2.shield, 0);
  assert.equal(p2.block, false);
  match.setAction('p2', 'shield', false);
  match.update(1);
  assert.ok(p2.shield > 0);
  assert.equal(p1.shield, 100);
});

test('all elemental specials consume only the caster charge and leave an escape lane', () => {
  for (const element of ['fire', 'water', 'earth', 'lightning']) {
    const match = duel([element, 'earth']);
    const [p1, p2] = match.state.players;
    p1.shield = 40;
    p1.charge = 100;
    p2.charge = 32;
    tap(match, 'p1', 'special');
    match.update(1 / 60);
    const shot = match.state.shots[0];
    assert.equal(shot.special, true);
    assert.equal(shot.ownerId, 'p1');
    assert.ok(shot.laneMask > 0 && shot.laneMask < 7);
    assert.equal(p1.charge, 0);
    assert.equal(p2.charge, 32);
    if (element === 'earth') assert.ok(p1.shield >= 60);
    match.update(1.2);
    assert.ok(p2.hp < 75);
    if (element === 'fire') assert.ok(p2.burn > 0);
    if (element === 'water') assert.ok(p2.slow > 0);
    assert.equal(p1.hp, 100);
  }
});

test('simultaneous lethal hits draw and replay the same round with fresh temporary state', () => {
  const match = duel(undefined, { countdownSeconds: .5, roundBreakSeconds: .5 });
  const [p1, p2] = match.state.players;
  p1.hp = p2.hp = 10;
  tap(match, 'p1', 'cast');
  tap(match, 'p2', 'cast');
  match.update(.8);
  assert.deepEqual([p1.hp, p2.hp], [0, 0]);
  assert.deepEqual(match.state.result, { winner: null, reason: 'knockout', round: 1 });
  assert.deepEqual([p1.wins, p2.wins], [0, 0]);
  match.update(1);
  assert.equal(match.state.phase, 'fight');
  assert.equal(match.state.round, 1);
  assert.deepEqual([p1.hp, p2.hp, p1.charge, p2.charge, p1.burn, p2.burn], [100, 100, 0, 0, 0, 0]);
  assert.equal(match.state.shots.length, 0);
});

test('timeouts compare health percentages and exact ties replay without a point', () => {
  const tied = duel(undefined, { roundSeconds: .5 });
  const [a, b] = tied.state.players;
  a.hp = 50;
  b.hp = 80;
  b.maxHp = 160;
  tied.update(.5);
  assert.deepEqual(tied.state.result, { winner: null, reason: 'time', round: 1 });

  const close = duel(undefined, { roundSeconds: .5 });
  const [p1, p2] = close.state.players;
  p1.hp = 50;
  p2.hp = 75;
  p2.maxHp = 200;
  close.update(.5);
  assert.equal(close.state.result.winner, 'p1');
  assert.equal(close.state.remaining, 0);
});

test('first to two points wins a best-of-three and can rematch with the same player IDs', () => {
  const match = duel(undefined, { countdownSeconds: .5, roundBreakSeconds: .5 });
  const [p1, p2] = match.state.players;
  for (const [winner, loser] of [[p1, p2], [p2, p1], [p1, p2]]) {
    loser.hp = 1;
    tap(match, winner.id, 'cast');
    match.update(.8);
    if (match.state.phase !== 'finished') match.update(1);
  }
  assert.deepEqual([p1.wins, p2.wins], [2, 1]);
  assert.equal(match.state.phase, 'finished');
  assert.equal(match.state.winner, 'p1');
  assert.equal(match.rematch(), true);
  assert.equal(match.state.phase, 'countdown');
  assert.deepEqual([match.state.round, p1.wins, p2.wins, p1.hp, p2.hp], [1, 0, 0, 100, 100]);
  assert.equal(match.state.players[0], p1);
});

test('pause freezes the round and clears pending and held input before resume', () => {
  const match = duel();
  const [p1, p2] = match.state.players;
  match.setAction('p1', 'cast', true);
  match.setAction('p2', 'shield', true);
  match.update(.1);
  assert.equal(p2.block, true);
  tap(match, 'p2', 'left');
  match.pause(true);
  const previous = [match.state.remaining, match.state.shots[0].life];
  match.update(5);
  assert.deepEqual([match.state.remaining, match.state.shots[0].life], previous);
  assert.equal(p2.block, false);
  assert.equal(match.setAction('p1', 'cast', true), false);
  match.pause(false);
  match.update(1);
  assert.equal(p1.castCount, 1);
  assert.equal(p2.lane, 1);
  assert.equal(p2.block, false);
});

test('changing elements after a result restores setup and requires both confirmations', () => {
  const match = duel(undefined, { bestOf: 1, roundSeconds: .5 });
  match.state.players[1].hp = 90;
  match.update(.5);
  assert.equal(match.changeElements(), true);
  assert.equal(match.state.phase, 'setup');
  assert.equal(match.select('p2', 'earth'), true);
  match.ready('p1', true);
  assert.equal(match.state.phase, 'setup');
  match.ready('p2', true);
  assert.equal(match.state.phase, 'countdown');
  assert.equal(match.state.result, null);
});

test('rebinding grants a key to exactly one player and restores persisted custom keys', () => {
  const keys = createVersusBindings();
  assert.ok(keys.bind('p2', 'cast', 'KeyF'));
  assert.equal(keys.bind('p2', 'cast', 'KeyZ'), '');
  assert.equal(keys.owner('KeyL'), undefined);
  assert.deepEqual(keys.owner('KeyZ'), { id: 'p2', action: 'cast' });
  assert.equal(keys.bind('p1', 'cast', 'KeyL'), '');
  const restored = createVersusBindings(keys.bindings);
  assert.deepEqual(restored.owner('KeyL'), { id: 'p1', action: 'cast' });
  keys.reset();
  assert.deepEqual(keys.owner('KeyL'), { id: 'p2', action: 'cast' });
});
