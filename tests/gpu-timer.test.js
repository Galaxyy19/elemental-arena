import test from 'node:test';
import assert from 'node:assert/strict';
import { createGpuTimer } from '../src/three/gpu-timer.js';

test('GPU timing is optional, asynchronous, bounded and ignores disjoint samples', () => {
  const unsupported = createGpuTimer({ getExtension: () => null });
  assert.equal(unsupported.begin(0), false);
  let created = 0, deleted = 0, available = false, disjoint = false;
  const timer = createGpuTimer({
    getExtension: () => ({}), isContextLost: () => false, getQuery: () => null,
    createQuery: () => ++created, deleteQuery: () => ++deleted,
    beginQuery() {}, endQuery() {}, getParameter: () => disjoint,
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
    getQueryParameter: (_, k) => k === 1 ? available : 5120000
  });
  assert.ok(timer.begin(0));
  timer.end();
  assert.equal(timer.begin(600), false);
  available = true;
  assert.ok(timer.begin(620));
  assert.equal(timer.ms, 5.12);
  timer.end();
  disjoint = true;
  assert.equal(timer.begin(660), false);
  assert.equal(timer.ms, undefined);
  assert.equal(created, 1);
  timer.reset();
  timer.reset();
  assert.equal(deleted, 1);
});
