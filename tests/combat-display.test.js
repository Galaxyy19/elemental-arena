import test from 'node:test';
import assert from 'node:assert/strict';
import { healthPercent } from '../src/combat-display.js';

test('health percentages stay readable near zero and show damage immediately', () => {
  assert.deepEqual([110, 100, 99.7, 59.9, .2, 0, -1].map(hp => healthPercent({ hp, max: 100 })),
    [100, 100, 99, 59, 1, 0, 0]);
});
