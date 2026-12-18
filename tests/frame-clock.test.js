import assert from 'node:assert/strict';
import test from 'node:test';
import { createCombatStepper, createFrameClock } from '../src/frame-clock.js';
import { castPose, recordCast, recordSpecial } from '../src/presentation.js';
import { frameCamera } from '../src/three/camera-rig.js';

test('30 minutes of visible combat ticks agree across 10, 30, 60, 120, and 144 Hz', () => {
  for (const rate of [10, 30, 60, 120, 144]) {
    const frame = createFrameClock();
    const simulation = createCombatStepper();
    let ticks = 0;
    for (let i = 0; i <= rate * 1800; i++) {
      simulation.advance(frame.advance(i * 1000 / rate), () => { ticks++; return true; });
    }
    assert.equal(ticks, 108000, `at ${rate} Hz`);
    assert.ok(Math.abs(frame.presentationTime - 1800) < 1e-6);
  }
});

test('foreground gaps are bounded and background time is excluded', () => {
  const frame = createFrameClock();
  assert.equal(frame.advance(100), 0);
  assert.equal(frame.advance(200), .1);
  assert.equal(frame.advance(950), .25);
  frame.reset();
  assert.equal(frame.advance(50000), 0);
  assert.equal(frame.advance(50100), .1);
  assert.ok(Math.abs(frame.presentationTime - .45) < 1e-8);
  const stepper = createCombatStepper();
  let ticks = 0;
  stepper.advance(.25, () => { ticks++; return false; });
  assert.equal(ticks, 1);
  stepper.advance(0, () => { ticks++; return true; });
  assert.equal(ticks, 1);
});

test('casting has its own presentation envelope after the projectile lands', () => {
  const game = { time: 3, shots: [] };
  assert.equal(castPose(game), 0);
  recordCast(game);
  assert.ok(castPose(game) > 0);
  game.time = 3.21;
  assert.ok(castPose(game) > 0);
  game.time = 3.33;
  assert.equal(castPose(game), 0);
  assert.equal(castPose({ time: 3.21 }), 0);
});

function mockCamera() {
  return {
    aspect: 1, zoom: 1, position: { set(...p) { this.xyz = p; } },
    lookAt(...target) { this.target = target; this.roll = 0; },
    rotateZ(roll) { this.roll = roll; },
    updateProjectionMatrix() {},
    updateMatrixWorld() {}
  };
}

test('boss camera holds on pause, reframes on resize, and restores zoom and roll', () => {
  const settings = { reduced: false, shake: true };
  const camera = mockCamera();
  const game = { mode: 'boss', time: 2, hit: 0, specialFx: 0, enemies: [{ y: 135 }] };
  const snapshot = { game, state: 'play' };
  frameCamera(camera, 16 / 9, snapshot, settings);
  const standard = [...camera.position.xyz, camera.zoom, camera.roll];
  for (const phase of [2, 3]) {
    game.bossAwakening = { phase, elapsed: 0, duration: 4 };
    frameCamera(camera, 16 / 9, snapshot, settings);
    assert.deepEqual([...camera.position.xyz, camera.zoom, camera.roll], standard);
    game.bossAwakening.elapsed = 1;
    assert.equal(frameCamera(camera, 16 / 9, snapshot, settings), 'awakening');
    const cinematic = [...camera.position.xyz, camera.zoom, camera.roll];
    assert.notDeepEqual(cinematic, standard);
    snapshot.state = 'paused';
    frameCamera(camera, 16 / 9, snapshot, settings);
    assert.deepEqual([...camera.position.xyz, camera.zoom, camera.roll], cinematic);
    frameCamera(camera, .6, snapshot, settings);
    assert.equal(camera.aspect, .6);
    assert.equal(frameCamera(camera, 16 / 9, snapshot, { ...settings, reduced: true }), 'awakening-steady');
    assert.deepEqual([...camera.position.xyz, camera.zoom, camera.roll], standard);
    game.bossAwakening.elapsed = 4;
    frameCamera(camera, 16 / 9, snapshot, settings);
    assert.deepEqual([...camera.position.xyz, camera.zoom, camera.roll], standard);
  }
});

test('special camera push is bounded, reversible, and respects reduced motion and shake', () => {
  const camera = mockCamera();
  const game = { mode: 'waves', time: 3, hit: 0, specialFx: 0, x: 480 };
  const sample = (state = 'play', shake = true, reduced = false) => {
    frameCamera(camera, 16 / 9, { game, state }, { shake, reduced });
    return camera.position.xyz;
  };
  const base = sample();
  for (const rank of [1, 2, 3]) {
    recordSpecial(game, 'fire', rank, []);
    assert.deepEqual(sample(), base);
    game.specialFx *= .5;
    const peak = sample();
    assert.deepEqual(peak.slice(0, 2), base.slice(0, 2));
    assert.ok(base[2] - peak[2] > 0 && base[2] - peak[2] < .2);
    assert.deepEqual(sample('paused'), peak);
    assert.deepEqual(sample('play', false), base);
    assert.deepEqual(sample('play', true, true), base);
    game.specialFx = 0;
    assert.deepEqual(sample(), base);
  }
});
