import test from 'node:test';
import assert from 'node:assert/strict';
import { guardState, protecting, raiseGuard, breakGuard, playerContact, recoil, castPose, recordCast } from '../src/presentation.js';

test('guard contacts are directional, bounded and independent of perfect block age', () => {
  const g = { time: 1, block: true, shield: 15, shieldLock: 0 };
  raiseGuard(g);
  g.blockAge = 99;
  for (const x of [480, 300, 660]) playerContact(g, { x, tx: 480 }, x === 300 ? 'perfect' : 'block');
  assert.deepEqual(guardState(g).contacts.map(c => [c.side, c.perfect]), [[-1, true], [1, false]]);
  assert.equal(guardState(g).raised, 1);
  assert.equal(recoil(g), 0);
  assert.equal(protecting(g), true);
  g.shield = 0;
  breakGuard(g);
  assert.equal(protecting(g), false);
  g.time = 3;
  raiseGuard(g);
  assert.equal(guardState(g).contacts.length, 0);
  assert.equal(guardState(g).broken, -Infinity);
  assert.equal(guardState({}), undefined);
});

test('recoil and cast run together and sample the same envelope at 30 and 60 Hz', () => {
  function sample(rate) {
    const g = { time: 0, hit: .25, maxHp: 100 };
    recordCast(g);
    playerContact(g, { x: 660, tx: 480 }, 'hurt', 100);
    g.time = .05;
    playerContact(g, { x: 300, tx: 480 }, 'hurt', 2);
    assert.equal(guardState(g).hit.side, -1);
    assert.ok(recoil(g) > .5 && recoil(g) <= 1);
    const values = [];
    for (let i = 0; i <= rate; i += rate / 30) {
      g.time = .05 + i / rate;
      values.push([recoil(g), castPose(g)]);
    }
    assert.deepEqual(values.at(-1), [0, 0]);
    return values;
  }
  assert.deepEqual(sample(30), sample(60));
});

test('the casting arc leaves the gauntlet and converges on the original target', async () => {
  const { HAND_OFFSET, spellX, spellY } = await import('../src/three/spell-path.js');
  const shot = { kind: 'player', x: 480, tx: 660 };
  assert.equal(spellX(shot, 0), -HAND_OFFSET);
  assert.equal(spellX(shot, 1), 3.6);
  assert.ok(spellY(.4) > spellY(0));
  assert.equal(spellX({ ...shot, kind: 'enemy' }, 0), 0);
});
