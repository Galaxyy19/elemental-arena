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

test('expensive inference leaves room for rendering and recovers after faster samples', () => {
  const pacer = createInferencePacer();
  assert.equal(pacer.begin(0), true);
  pacer.finish(40);
  assert.equal(pacer.begin(33), false);
  assert.equal(pacer.begin(66), true);
  pacer.finish(8);
  assert.equal(pacer.begin(99), false);
  assert.equal(pacer.begin(132), true);
  pacer.finish(8);
  assert.equal(pacer.begin(198), true);
  pacer.finish(8);
  assert.equal(pacer.begin(264), true);
  pacer.finish(8);
  assert.equal(pacer.begin(297), true);
});
