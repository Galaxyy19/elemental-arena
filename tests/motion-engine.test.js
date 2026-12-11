import assert from 'node:assert/strict';
import test from 'node:test';
import { createMotionEngine, createMovementMachine } from '../src/motion-engine.js';
import { createMotionHistory } from '../src/motion-history.js';

const make = values => Array.from({ length: 33 }, (_, i) => {
  const [x, y, z = 0] = values[i] ?? [.5, .5];
  return { x, y, z, visibility: 1, presence: 1 };
});
const neutral = make({ 11: [.41, .34], 12: [.59, .34], 13: [.39, .48], 14: [.61, .48],
  15: [.39, .61], 16: [.61, .61], 23: [.44, .59], 24: [.56, .59] });
const worldNeutral = make({ 11: [-.17, -.40], 12: [.17, -.40], 13: [-.19, -.22], 14: [.19, -.22],
  15: [-.19, -.01], 16: [.19, -.01], 23: [-.12, 0], 24: [.12, 0] });

function modify(pose, edits) {
  return pose.map((point, i) => ({ ...point, ...edits[i] }));
}

function sequence(drill, { withWorld = true, smoothing = 42, mirror = false } = {}) {
  const engine = createMotionEngine();
  const events = [];
  let time = 100, pose = neutral, world = worldNeutral;
  function frame(next = pose, nextWorld = world, options = {}) {
    pose = next;
    world = nextWorld;
    time += options.dt ?? 35;
    const result = engine.observe({ pose, world: withWorld ? world : undefined, mirror, time,
      relaxed: Boolean(pose && pose[15].y > .40 && pose[16].y > .40), ...options }, { drill, smoothing });
    if (result?.event) events.push(result.event.id);
    return result;
  }
  function stay(n) { for (let i = 0; i < n; i++) frame(); }
  function move(points, depth = {}, steps = 8) {
    const from = pose, fromWorld = world;
    for (let i = 1; i <= steps; i++) {
      const interpolate = (original, edits) => original.map((point, index) => {
        const target = edits[index];
        if (!target) return point;
        const copy = { ...point };
        for (const axis of Object.keys(target)) copy[axis] += (target[axis] - point[axis]) * i / steps;
        return copy;
      });
      frame(interpolate(from, points), interpolate(fromWorld, depth));
    }
  }
  stay(55);
  return { engine, frame, move, stay, events, get time() { return time; } };
}

test('timestamped ring bounds memory and tracks position, velocity, direction and acceleration', () => {
  const history = createMotionHistory(5);
  for (let i = 0; i < 12; i++) {
    history.push({ time: i * 40, pose: modify(neutral, { 15: { x: .39 + i * i / 1000 } }) }, { smoothing: 0 });
  }
  assert.equal(history.size, 5);
  assert.equal(history.read('leftWrist', 4).time, 280);
  assert.equal(history.read('leftWrist', 5), null);
  const last = history.read('leftWrist');
  assert.ok(Math.abs(last.velocity[0] - .525) < 1e-6);
  assert.ok(Math.abs(last.acceleration[0] - 1.25) < 1e-6);
  assert.deepEqual(last.direction, [1, 0, 0]);
  assert.equal(history.push({ time: 440, pose: neutral }), null);
  history.push({ time: 1000, pose: neutral });
  assert.deepEqual(history.read('leftWrist').velocity, [0, 0, 0]);
  for (const name of ['rightWrist', 'leftElbow', 'rightShoulder', 'torso']) assert.equal(history.read(name).confidence, 1);
  history.clear();
  assert.equal(history.read('leftWrist'), null);
});

test('configurable movement machine exposes progression, timeout, cancellation and cooldown', () => {
  const machine = createMovementMachine({ begin: start => start && {}, timeout: () => 200,
    advance: (_, ready) => ready ? { result: 'test' } : { progress: .5 }, cooldown: 300 });
  assert.equal(machine.observe(true, 0, false).phase, 'ready');
  assert.equal(machine.observe(true, 20).phase, 'started');
  assert.equal(machine.observe(false, 90).progress, .5);
  assert.equal(machine.observe(false, 240).phase, 'cancelled');
  assert.equal(machine.observe(true, 360).phase, 'started');
  assert.equal(machine.observe(true, 500).result, 'test');
  assert.equal(machine.observe(true, 750).phase, 'cooldown');
  assert.equal(machine.observe(true, 810).phase, 'started');
});

test('recognizes horizontal and vertical strokes, including mirrored horizontal motion', () => {
  const sweep = sequence('sweep', { mirror: true });
  sweep.move({ 15: { y: .43 } }, {}, 13);
  sweep.move({ 15: { x: .20 } });
  assert.deepEqual(sweep.events, ['sweep']);
  const rise = sequence('rise', { withWorld: false });
  rise.move({ 15: { y: .28 } });
  assert.deepEqual(rise.events, ['rise']);
  const slam = sequence('slam');
  slam.move({ 15: { y: .20 } }, {}, 34);
  slam.stay(8);
  slam.move({ 15: { y: .45 } });
  assert.deepEqual(slam.events, ['slam']);
});

test('detects thrusts using relative world depth and rejects image-only motion', () => {
  for (const withWorld of [true, false]) {
    const punch = sequence('punch', { withWorld });
    punch.move({ 15: { y: .42 } }, { 13: { y: -.31, z: -.04 }, 15: { y: -.37, z: -.10 } }, 17);
    punch.stay(6);
    punch.move({}, { 13: { y: -.36, z: -.17 }, 15: { y: -.36, z: -.37 } });
    assert.deepEqual(punch.events, withWorld ? ['punch'] : []);
  }
  const turned = sequence('punch');
  turned.move({}, { 11: { z: -.15 }, 12: { z: .15 } });
  turned.move({}, { 13: { z: -.22 }, 15: { z: -.48 } });
  assert.deepEqual(turned.events, []);
});

test('alternating strikes require two different hands and beat their single-stroke prefix', () => {
  const combined = sequence('all');
  combined.move({ 15: { y: .48 }, 16: { y: .48 } }, {}, 24);
  combined.move({ 15: { x: .20 } });
  combined.move({ 16: { x: .80 } });
  assert.deepEqual(combined.events, ['alternate']);
  const expired = sequence('alternate');
  expired.move({ 15: { y: .44 } }, {}, 15);
  expired.move({ 15: { x: .20 } });
  expired.stay(28);
  assert.deepEqual(expired.events, []);
});

test('charges only after a stable hold and completes a two-arm release without also sweeping', () => {
  const charge = sequence('all');
  charge.move({ 15: { x: .43, y: .40 }, 16: { x: .57, y: .40 } }, {}, 37);
  charge.stay(18);
  charge.move({ 15: { x: .27 }, 16: { x: .73 } });
  assert.deepEqual(charge.events, ['charge']);
  const tooFast = sequence('charge');
  tooFast.move({ 15: { x: .43, y: .40 }, 16: { x: .57, y: .40 } }, {}, 10);
  tooFast.move({ 15: { x: .27 }, 16: { x: .73 } });
  assert.deepEqual(tooFast.events, []);
});

test('rejects jitter, symmetric conflicts, whole-body translation and occlusion', () => {
  const sweep = sequence('sweep');
  for (let i = 0; i < 10; i++) sweep.frame(modify(neutral, { 15: { x: .39 + .014 * (i % 2) } }));
  sweep.move({ 15: { x: .21 }, 16: { x: .79 } });
  assert.deepEqual(sweep.events, []);
  const shift = sequence('sweep');
  const moved = Object.fromEntries([11, 12, 13, 14, 15, 16, 23, 24].map(i => [i, { x: neutral[i].x + .15 }]));
  shift.move(moved);
  assert.deepEqual(shift.events, []);
  const lost = sequence('sweep');
  lost.move({ 15: { x: .34 } }, {}, 3);
  assert.equal(lost.frame(modify(neutral, { 15: { presence: .2 } })).phase, 'lost');
  lost.frame(modify(neutral, { 15: { x: .20 } }), worldNeutral, { dt: 490 });
  lost.stay(14);
  assert.deepEqual(lost.events, []);
  lost.frame(neutral, worldNeutral);
  lost.stay(15);
  lost.move({ 15: { x: .20 } });
  assert.deepEqual(lost.events, ['sweep']);
});

test('calibration rejects changing stance, adapts to arm length, and learns optional reach', () => {
  const engine = createMotionEngine();
  for (let i = 0; i < 55; i++) engine.observe({ pose: neutral, time: i * 35, relaxed: i < 36 });
  assert.equal(engine.baseline, null);
  const training = sequence('sweep');
  assert.ok(training.engine.baseline.scale[0] > .25 && training.engine.baseline.scale[0] < .34);
  assert.ok(training.engine.baseline.worldScale[0] > .35);
  assert.equal(training.engine.beginRange(training.time), true);
  training.move({ 15: { x: .28, y: .40 }, 16: { x: .72, y: .40 } });
  training.stay(102);
  assert.ok(training.engine.baseline.range.every(range => range >= .65 && range < 1));
  assert.deepEqual(training.events, []);
});
