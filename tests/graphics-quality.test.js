import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdaptiveQuality, GRAPHICS_PROFILES } from '../src/graphics-quality.js';

test('sustained slow frames lower quality and recovery needs four consistent windows', () => {
  const quality = createAdaptiveQuality();
  let time = 0;
  function feed(duration, interval, active = true, tracking = false) {
    const until = time + duration;
    while (time < until) {
      time += interval;
      quality.observe(time, active, tracking);
    }
  }
  feed(2000, 27);
  assert.equal(quality.profile(false), 'medium');
  feed(1800, 27);
  assert.equal(quality.profile(false), 'low');
  feed(2700, 16.7);
  assert.equal(quality.profile(false), 'low');
  feed(9000, 16.7);
  assert.equal(quality.profile(false), 'medium');
  feed(3000, 27, false);
  assert.equal(quality.profile(false), 'medium');
});

test('active camera caps Auto detail and can reduce resolution without changing effects logic', () => {
  const quality = createAdaptiveQuality();
  for (let time = 0; time < 11000; time += 52) quality.observe(time, true, true);
  assert.equal(quality.profile(true), 'low');
  assert.ok(quality.scale >= .55 && quality.scale < 1);
  assert.ok(GRAPHICS_PROFILES.ultra.pixels > GRAPHICS_PROFILES.high.pixels);
  assert.equal(GRAPHICS_PROFILES.ultra.tier, GRAPHICS_PROFILES.high.tier);
});
