import test from 'node:test';
import assert from 'node:assert/strict';
import { createDetectorLoader } from '../src/detector-loader.js';

test('detector loads are shared and a rejected load can be retried', async () => {
  let attempts = 0;
  const detector = {};
  const getDetector = createDetectorLoader(() => {
    if (++attempts === 1) throw new Error('network failed');
    return detector;
  });
  const first = getDetector();
  assert.equal(getDetector(), first);
  await assert.rejects(first, /network failed/);
  assert.equal(await getDetector(), detector);
  assert.equal(await getDetector(), detector);
  assert.equal(attempts, 2);
});

test('timeout frees the retry slot and closes a detector that finishes late', async () => {
  let resolveFirst;
  let attempts = 0;
  let closed = false;
  const replacement = {};
  const getDetector = createDetectorLoader(() => {
    if (++attempts === 1) return new Promise(resolve => { resolveFirst = resolve; });
    return replacement;
  }, 20);
  await assert.rejects(getDetector(), /Model load timeout/);
  assert.equal(await getDetector(), replacement);
  resolveFirst({ close() { closed = true; } });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(closed, true);
  assert.equal(await getDetector(), replacement);
});

test('switching variants disposes a loaded graph and cancels an in-flight one', async () => {
  const callbacks = {}, closed = [];
  const getDetector = createDetectorLoader(model => new Promise(resolve => { callbacks[model] = resolve; }));
  const first = getDetector('lite');
  await Promise.resolve();
  getDetector.reset();
  const second = getDetector('full');
  await Promise.resolve();
  callbacks.lite({ close() { closed.push('lite'); } });
  callbacks.full({ close() { closed.push('full'); } });
  await assert.rejects(first, /Model selection changed/);
  assert.equal(await getDetector('full'), await second);
  assert.deepEqual(closed, ['lite']);
  getDetector.reset();
  assert.deepEqual(closed, ['lite', 'full']);
});
