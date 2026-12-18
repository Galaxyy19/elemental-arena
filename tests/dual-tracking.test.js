import test from 'node:test';
import assert from 'node:assert/strict';
import { createDualTracking, DUAL_TIMING } from '../src/dual-tracking.js';
import { createVersusMatch } from '../src/versus.js';
import { dualPose, random } from './fixtures/dual-poses.js';

const IDS = ['p1', 'p2'];
const FRAME = 1000 / 30;
const pair = (left, right = left, options = {}) => [dualPose(.25, left, options), dualPose(.75, right, options)];

function harness(match) {
  const events = [], faults = [];
  let time = 0;
  const tracker = createDualTracking({
    send(id, action, down, source) {
      if (down) events.push([id, action]);
      match?.setAction(id, action, down, source);
    },
    clear(source) { match?.clearSource(source); },
    fault(reason) { faults.push(reason); match?.pause(true); }
  });
  function frame(poses, dt = FRAME, age = 0, mirror = false) {
    time += dt;
    tracker.sample(poses, 4 / 3, mirror, time, age);
  }
  function feed(poses, count = 6, dt = FRAME) {
    for (let i = 0; i < count; i++) frame(poses, dt);
  }
  function calibrate(poses = pair('neutral')) {
    feed(poses, 58);
    assert.equal(tracker.calibrated, true);
    assert.equal(tracker.ready, true);
  }
  return { tracker, events, faults, frame, feed, calibrate, get time() { return time; } };
}

function startMatch(options) {
  const match = createVersusMatch(options);
  match.select('p2', 'fire');
  for (const id of IDS) match.ready(id, true);
  match.update(match.state.rules.countdownSeconds);
  return match;
}

test('calibration is independent while combat is gated on both players being neutral', () => {
  const h = harness();
  h.feed(pair('neutral', 'block'), 55);
  assert.deepEqual(h.tracker.status.map(slot => slot.progress), [100, 0]);
  h.feed([dualPose(.75, 'neutral')], 54);
  assert.deepEqual(h.tracker.status.map(slot => slot.progress), [100, 100]);
  assert.equal(h.tracker.ready, false);
  h.tracker.setFighting(true);
  h.feed(pair('cast'), 10);
  assert.deepEqual(h.events, []);
  h.feed(pair('neutral'), 7);
  assert.equal(h.tracker.ready, true);
  h.feed(pair('cast'), 5);
  assert.ok(h.events.some(([id, action]) => id === 'p1' && action === 'cast'));
  assert.ok(h.events.some(([id, action]) => id === 'p2' && action === 'cast'));
});

test('detector array order and mirror setting cannot swap gesture ownership', () => {
  for (const mirrored of [false, true]) {
    const h = harness();
    for (let i = 0; i < 58; i++) {
      const poses = pair('neutral', 'neutral', { mirrored });
      h.frame(i % 2 ? poses.reverse() : poses, FRAME, 0, mirrored);
    }
    h.tracker.setFighting(true);
    for (let i = 0; i < 8; i++) {
      const poses = pair('cast', 'block', { mirrored });
      h.frame(i % 2 ? poses.reverse() : poses, FRAME, 0, mirrored);
    }
    assert.deepEqual([...new Set(h.events.map(event => event.join(':')))].sort(), ['p1:cast', 'p2:shield']);
    assert.deepEqual(h.faults, []);
  }
});

test('different body proportions calibrate separately and a changed silhouette cannot take over a slot', () => {
  const h = harness();
  const near = { scale: 1.17, y: .04 }, far = { scale: .66, y: -.06 };
  h.calibrate([dualPose(.25, 'neutral', near), dualPose(.75, 'neutral', far)]);
  h.tracker.setFighting(true);
  h.feed([dualPose(.25, 'cast', near), dualPose(.75, 'block', far)], 7);
  assert.deepEqual([...new Set(h.events.map(event => event.join(':')))].sort(), ['p1:cast', 'p2:shield']);
  h.events.length = 0;
  h.frame([dualPose(.25, 'cast', far), dualPose(.75, 'block', near)]);
  assert.equal(h.tracker.needsReset, true);
  assert.deepEqual(h.events, []);
});

test('same-side overlap, crossing, and sudden body swaps all latch a fault', () => {
  for (const poses of [
    [dualPose(.24, 'special'), dualPose(.30, 'block')],
    [dualPose(.49, 'cast'), dualPose(.75)],
    [dualPose(.25, 'cast', { y: .18 }), dualPose(.75)]
  ]) {
    const h = harness();
    h.calibrate();
    h.tracker.setFighting(true);
    h.frame(poses);
    assert.equal(h.tracker.needsReset, true);
    assert.equal(h.faults.length, 1);
    h.feed(pair('neutral'), 80);
    h.feed(pair('special'), 12);
    assert.deepEqual(h.events, []);
    assert.equal(h.tracker.ready, false);
    h.tracker.reset();
    h.calibrate();
  }
});

test('bad frames clear queued camera actions while preserving other inputs until a real pause', () => {
  const match = startMatch();
  const h = harness(match);
  h.calibrate();
  h.tracker.setFighting(true);
  h.feed(pair('cast'), 5);
  match.setAction('p1', 'cast', true, 'keyboard');
  match.setAction('p2', 'shield', true, 17);
  h.frame([dualPose(.75)]);
  assert.equal(match.state.paused, false);
  match.update(1 / 60);
  assert.deepEqual(match.state.shots.map(shot => shot.ownerId), ['p1']);
  assert.equal(match.state.players[1].block, true);
  h.feed([dualPose(.75)], 18);
  assert.equal(match.state.paused, true);
  assert.equal(match.state.players[1].block, false);
  for (const player of match.state.players) for (const sources of Object.values(player.input.held)) assert.equal(sources.size, 0);
});

test('recovery gates both players and drops stale or duplicate observations', () => {
  const h = harness();
  h.calibrate();
  h.tracker.setFighting(true);
  h.frame(pair('partial'));
  h.feed(pair('cast', 'neutral'), 7);
  assert.deepEqual(h.events, []);
  h.feed(pair('neutral'), 7);
  assert.equal(h.tracker.ready, true);
  h.feed(pair('special'), 5);
  for (let i = 0; i < 20; i++) h.tracker.sample(pair('special'), 4 / 3, false, h.time);
  assert.deepEqual(h.events, []);
  h.frame(pair('special'), FRAME, DUAL_TIMING.gap);
  assert.equal(h.tracker.ready, false);
  h.tracker.tick(h.time + DUAL_TIMING.loss + 1);
  assert.equal(h.tracker.needsReset, true);
  assert.deepEqual(h.events, []);
});

test('simultaneous camera casts, shields, dodges and specials resolve through the real duel', () => {
  const match = startMatch();
  const h = harness(match);
  h.calibrate();
  h.tracker.setFighting(true);
  const both = (gesture, count) => {
    for (let i = 0; i < count; i++) {
      h.frame(pair(gesture));
      match.update(1 / 30);
    }
  };
  both('cast', 6);
  assert.deepEqual(match.state.shots.map(shot => shot.ownerId), IDS);
  both('block', 6);
  assert.ok(match.state.players.every(player => player.block));
  both('neutral', 7);
  both('left', 5);
  assert.deepEqual(match.state.players.map(player => player.lane), [0, 0]);
  both('neutral', 13);
  both('right', 5);
  assert.deepEqual(match.state.players.map(player => player.lane), [1, 1]);
  both('neutral', 7);
  for (const player of match.state.players) player.charge = 100;
  both('special', 7);
  assert.deepEqual(match.state.shots.filter(shot => shot.special).map(shot => shot.ownerId), IDS);
  assert.deepEqual(match.state.players.map(player => player.charge), [0, 0]);
  assert.equal(h.faults.length, 0);
});

test('raising both arms for a special does not leak a basic cast', () => {
  const h = harness();
  h.calibrate();
  h.tracker.setFighting(true);
  h.feed(pair('special-start'), 9);
  assert.deepEqual(h.events, []);
  h.feed(pair('special'), 8);
  assert.deepEqual(h.events, [['p1', 'special'], ['p2', 'special']]);
});

test('seeded jitter, reorder, occlusion, and one-frame spikes do not cast or dodge', () => {
  const rng = random(318071);
  const h = harness();
  h.calibrate();
  h.tracker.setFighting(true);
  const gestures = ['cast', 'block', 'left', 'right', 'special', 'partial'];
  const options = { jitter: () => (rng() - .5) * .007 };
  for (let i = 0; i < 1000; i++) {
    h.feed(pair('neutral', 'neutral', options), 7, 27 + 10 * rng());
    const poses = pair(gestures[Math.floor(rng() * gestures.length)], gestures[Math.floor(rng() * gestures.length)], options);
    if (rng() < .5) poses.reverse();
    h.frame(poses, 27 + 10 * rng());
  }
  assert.deepEqual(h.events, []);
  assert.deepEqual(h.faults, []);
});

test('12 seeded six-minute camera duels stay bounded through rounds and recoveries', () => {
  const gestures = ['neutral', 'neutral', 'cast', 'cast', 'block', 'left', 'right', 'special'];
  let attacks = 0, rounds = 0, recoveries = 0, specials = 0;
  const seen = new WeakSet();
  for (let seed = 1; seed <= 12; seed++) {
    const rng = random(seed);
    const match = startMatch();
    const tracker = createDualTracking({
      send(id, action, down, source) { match.setAction(id, action, down, source); },
      clear(source) { match.clearSource(source); },
      fault() { match.pause(true); }
    });
    let poses = pair('neutral'), lastResult = null, recovering = false;
    for (let step = 1; step <= 6 * 60 * 30; step++) {
      if (match.state.phase === 'finished') match.rematch();
      const inFight = match.state.phase === 'fight' && !match.state.paused;
      tracker.setFighting(inFight);
      if (step % 2603 === 0 && inFight) {
        poses = [dualPose(.49), dualPose(.75)];
        recovering = true;
      } else if (step % 9 === 0) {
        poses = recovering || !tracker.ready || !inFight
          ? pair('neutral')
          : pair(gestures[Math.floor(rng() * gestures.length)], gestures[Math.floor(rng() * gestures.length)]);
      }
      tracker.sample(step % 2 ? poses : [...poses].reverse(), 4 / 3, false, step * FRAME);
      if (tracker.needsReset) {
        tracker.reset();
        recoveries++;
      }
      if (recovering && tracker.ready) {
        match.pause(false);
        recovering = false;
      }
      match.update(1 / 30);
      if (match.state.result && match.state.result !== lastResult) {
        rounds++;
        lastResult = match.state.result;
      }
      assert.ok(match.state.shots.length < 10);
      for (const shot of match.state.shots) {
        assert.ok(IDS.includes(shot.ownerId) && IDS.includes(shot.targetId) && shot.ownerId !== shot.targetId);
        if (!seen.has(shot)) {
          seen.add(shot);
          attacks++;
          if (shot.special) specials++;
        }
      }
      for (const player of match.state.players) {
        assert.ok(player.hp >= 0 && player.hp <= player.maxHp);
        assert.ok(player.charge >= 0 && player.charge <= 100);
        assert.ok(player.shield >= 0 && player.shield <= player.maxShield);
        assert.ok(player.lane >= 0 && player.lane <= 2);
        assert.ok(Object.values(player.input.held).every(sources => sources.size <= 1));
      }
    }
  }
  assert.ok(attacks > 1000 && rounds > 50 && recoveries > 20 && specials > 30, { attacks, rounds, recoveries, specials });
});

test('a problem on one side does not restart the other player calibration', () => {
  const h = harness();
  // P2 drifts into the middle band and reaches across; P1 keeps calibrating regardless.
  for (let i = 0; i < 58; i++) h.frame([dualPose(.25, 'neutral'), dualPose(i % 2 ? .5 : .62, 'cast')]);
  const [p1, p2] = h.tracker.status;
  assert.equal(p1.progress, 100);
  assert.equal(p1.hint, 'ready');
  assert.equal(p2.progress, 0);
  assert.notEqual(p2.hint, 'ready');
  h.feed([dualPose(.25, 'neutral'), dualPose(.75, 'neutral')], 58);
  assert.equal(h.tracker.calibrated, true);
});

test('calibration explains what each player must fix', () => {
  const h = harness();
  const noHips = dualPose(.75, 'neutral');
  noHips[23].visibility = noHips[24].visibility = .1;
  h.feed([dualPose(.25, 'cast'), noHips], 3);
  assert.deepEqual(h.tracker.status.map(slot => slot.hint), ['relax', 'hips']);
  h.feed([dualPose(.47, 'neutral')], 3);
  assert.equal(h.tracker.status[0].hint, 'middle');
  assert.equal(h.tracker.status[1].hint, 'missing');
  h.feed([dualPose(.25, 'neutral'), dualPose(.75, 'neutral')], 3);
  assert.deepEqual(h.tracker.status.map(slot => slot.hint), ['hold', 'hold']);
});

test('far-away players calibrate through realistic landmark jitter', () => {
  const h = harness();
  // Smaller bodies (players standing back) with noise around a fifth of shoulder width.
  const noise = random(7);
  const jitter = () => (noise() - .5) * .022; // about ±1% of the frame per landmark
  for (let i = 0; i < 90 && !h.tracker.calibrated; i++) {
    h.frame([dualPose(.25, 'neutral', { scale: .8, jitter }), dualPose(.75, 'neutral', { scale: .8, jitter })]);
  }
  assert.equal(h.tracker.calibrated, true);
});

test('a portrait camera frame asks to turn the device sideways', () => {
  const tracker = createDualTracking({ send() {}, clear() {}, fault() {} });
  tracker.sample([dualPose(.25), dualPose(.75)], .75, false, 1000, 0);
  assert.match(tracker.reason, /sideways/);
});

test('one player at a time: a lone player calibrates and fights without the other side', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setIndependent(true);
  h.tracker.setFighting(true);
  h.feed([dualPose(.25, 'neutral')], 58);
  assert.equal(h.tracker.ready, true);
  assert.deepEqual(h.tracker.status.map(slot => slot.hint), ['ready', 'missing']);
  h.feed([dualPose(.25, 'cast')], 8);
  assert.ok(h.events.some(([id, action]) => id === 'p1' && action === 'cast'));
  assert.ok(!h.events.some(([id]) => id === 'p2'));
  assert.deepEqual(h.faults, []);
  assert.equal(match.state.paused, false);
});

test('one player at a time: stepping out releases only that player, and return needs neutral', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setIndependent(true);
  h.tracker.setFighting(true);
  const holding = (i, action) => match.state.players[i].input.held[action].has('dual-motion');
  h.feed(pair('neutral'), 58);
  h.feed(pair('block'), 8);
  assert.ok(holding(0, 'shield') && holding(1, 'shield'));
  h.feed([dualPose(.75, 'block')], 4);
  assert.equal(holding(0, 'shield'), false);
  assert.equal(holding(1, 'shield'), true);
  assert.equal(h.tracker.status[0].hint, 'away');
  assert.deepEqual(h.faults, []);
  h.events.length = 0;
  h.feed(pair('cast', 'block'), 6);
  assert.ok(!h.events.some(([id, action]) => id === 'p1' && action === 'cast'));
  h.feed(pair('neutral', 'block'), 6);
  h.feed(pair('cast', 'block'), 8);
  assert.ok(h.events.some(([id, action]) => id === 'p1' && action === 'cast'));
});

test('one player at a time: a crowded side is released without pausing the other', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setIndependent(true);
  h.tracker.setFighting(true);
  h.feed(pair('neutral'), 58);
  h.feed(pair('block'), 8);
  assert.ok(match.state.players[0].input.held.shield.has('dual-motion'));
  h.feed([dualPose(.2, 'block'), dualPose(.32, 'block')], 6);
  assert.equal(match.state.players[0].input.held.shield.has('dual-motion'), false);
  assert.deepEqual(h.faults, []);
  assert.equal(match.state.paused, false);
});

test('the default shared camera still pauses when a calibrated player leaves', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setFighting(true);
  h.calibrate();
  h.feed([dualPose(.75, 'neutral')], 20);
  assert.equal(h.faults.length, 1);
  assert.equal(match.state.paused, true);
});

// Shield poses the pose model actually produces when arms cross.
function shieldVariant(x, kind) {
  const pose = dualPose(x, 'block');
  if (kind === 'hidden') pose[16].visibility = .1; // one wrist hidden behind the other
  if (kind === 'together') { pose[15].x = x; pose[16].x = x; } // wrists swapped or touching
  if (kind === 'apart') { pose[15].x = x + .07; pose[16].x = x - .07; } // mid-cross, unclear
  if (kind === 'belly') { pose[15].x = pose[16].x = x; pose[15].y = pose[16].y = .6; } // hands resting low
  return pose;
}

test('the shield holds through brief unclear frames while crossing arms', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setFighting(true);
  h.calibrate();
  const shielding = () => match.state.players[0].input.held.shield.has('dual-motion');
  h.feed(pair('block', 'neutral'), 4);
  assert.ok(shielding());
  h.feed([shieldVariant(.25, 'apart'), dualPose(.75)], 2);
  assert.ok(shielding(), 'two unclear frames must not drop the shield');
  h.feed(pair('block', 'neutral'), 2);
  assert.ok(shielding());
  h.feed(pair('neutral'), 2);
  assert.equal(shielding(), false, 'a clear relaxed pose lowers it at once');
  h.feed([shieldVariant(.25, 'apart'), dualPose(.75)], 12);
  assert.equal(shielding(), false, 'unclear frames alone never raise it');
});

test('a wrist hidden by the crossed arm still shields without pausing', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setFighting(true);
  h.calibrate();
  h.feed([shieldVariant(.25, 'hidden'), dualPose(.75)], 10);
  assert.ok(match.state.players[0].input.held.shield.has('dual-motion'));
  assert.deepEqual(h.faults, []);
  assert.equal(match.state.paused, false);
});

test('wrists brought together at the chest shield; hands resting low do not', () => {
  const match = startMatch();
  const h = harness(match);
  h.tracker.setFighting(true);
  h.calibrate();
  const shielding = () => match.state.players[0].input.held.shield.has('dual-motion');
  h.feed([shieldVariant(.25, 'together'), dualPose(.75)], 6);
  assert.ok(shielding());
  h.feed(pair('neutral'), 6);
  h.feed([shieldVariant(.25, 'belly'), dualPose(.75)], 12);
  assert.equal(shielding(), false);
});

test('deliberate shield release cancels grace before the next unclear frame', () => {
  const match = startMatch(), h = harness(match);
  h.calibrate();
  h.tracker.setFighting(true);
  h.feed(pair('block'), 4);
  h.frame(pair('neutral'));
  h.frame([shieldVariant(.25,'apart'), shieldVariant(.75,'apart')]);
  for (const p of match.state.players) assert.equal(p.input.held.shield.size, 0);
});

test('a hidden wrist does not excuse the visible elbow entering the other player zone', () => {
  const h = harness();
  h.calibrate();
  h.tracker.setFighting(true);
  const pose = shieldVariant(.25,'hidden');
  pose[14].x = .6;
  h.feed([pose, dualPose(.75,'cast')], 7);
  assert.equal(h.tracker.ready, false);
  assert.deepEqual(h.events, []);
});

test('one-player practice expires one calibrated side at the combat gap and resets pending samples', () => {
  const h = harness();
  h.tracker.setIndependent(true);
  h.feed([dualPose(.25)],60);
  h.tracker.setFighting(true);
  h.feed(pair('cast','neutral'),8);
  assert.ok(h.tracker.readyFor(0));
  h.tracker.tick(h.time + DUAL_TIMING.gap);
  assert.equal(h.tracker.readyFor(0),false);
  assert.equal(h.tracker.status[1].progress,0);
  h.feed([dualPose(.25)],8);
  h.tracker.setFighting(false);
  h.tracker.setFighting(true);
  h.events.length = 0;
  h.feed([dualPose(.25,'cast')],8);
  assert.deepEqual(h.events, []);
});

test('fractional video timestamps do not delay a 100 ms two-player cast by an extra frame', () => {
  const h = harness();
  h.calibrate();
  h.tracker.setFighting(true);
  h.frame(pair('cast'));
  h.frame(pair('cast'), DUAL_TIMING.castDwell - 1e-10);
  assert.deepEqual(h.events, [['p1','cast'],['p2','cast']]);
});
