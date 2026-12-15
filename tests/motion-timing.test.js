import test from 'node:test';
import assert from 'node:assert/strict';
import { createInferencePacer } from '../src/motion-timing.js';

test('fast inference can keep up with fresh 30 FPS video frames', () => {
  const pacer = createInferencePacer();
  assert.equal(pacer.begin(0), true);
  pacer.finish(8);
  assert.equal(pacer.begin(16), false);
  assert.equal(pacer.begin(33), true);
  pacer.finish(8);
  assert.equal(pacer.begin(66), true);
});

test('medium inference costs fit inside the normal camera interval', () => {
  const pacer = createInferencePacer();
  for (const time of [0, 33, 66, 100]) {
    assert.equal(pacer.begin(time), true);
    pacer.finish(24);
  }
});

test('expensive inference leaves room for rendering and recovers after faster samples', () => {
  const pacer = createInferencePacer();
  assert.equal(pacer.begin(0), true);
  pacer.finish(48);
  assert.equal(pacer.begin(33), false);
  assert.equal(pacer.begin(66), true);
  pacer.finish(8);
  assert.equal(pacer.begin(99), true);
  pacer.finish(8);
  assert.equal(pacer.begin(132), true);
});

test('a slow inference still reserves time for input and rendering', () => {
  const pacer = createInferencePacer();
  assert.equal(pacer.begin(0), true);
  pacer.finish(133);
  assert.equal(pacer.begin(134), false);
  assert.equal(pacer.begin(139), false);
  assert.equal(pacer.begin(140), true);
});
