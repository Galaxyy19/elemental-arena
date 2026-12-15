import test from 'node:test';
import assert from 'node:assert/strict';
import { reducedMotionOverride, resolveReducedMotion } from '../src/graphics-preferences.js';

test('animations are on unless the player explicitly chose Reduced motion', () => {
  assert.equal(resolveReducedMotion({}), false);
  assert.equal(resolveReducedMotion({ mode: '3d', quality: 'low', shake: false }), false);
  assert.equal(resolveReducedMotion({ reduced: true }), true);
  assert.equal(resolveReducedMotion({ reduced: false }), false);
  // Anything other than a saved boolean is not a choice.
  assert.equal(resolveReducedMotion({ reduced: 'true' }), false);
  assert.equal(reducedMotionOverride({ reduced: null }), undefined);
});
