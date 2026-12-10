import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrationSample, classify, createCalibration, createGestureTracker, features } from '../src/gestures.js';

function pose(kind = 'neutral') {
  const points = [];
  const set = (id, x, y) => { points[id] = { x, y, visibility: 1, presence: 1 }; };
  set(11, .60, .35); set(12, .40, .35);
  set(23, .58, .65); set(24, .42, .65);
  set(13, .62, .48); set(14, .38, .48);
  set(15, .62, .63); set(16, .38, .63);
  if (kind === 'cast' || kind === 'special') { set(13, .71, .35); set(15, .84, .35); }
  if (kind === 'special') { set(14, .29, .35); set(16, .16, .35); }
  if (kind === 'block') { set(15, .44, .45); set(16, .56, .45); }
  if (kind === 'confirm') { set(15, .61, .09); set(16, .39, .09); }
  if (kind === 'step-left' || kind === 'step-right') {
    for (const id of [11, 12, 13, 14, 15, 16, 23, 24]) {
      points[id].x += kind === 'step-left' ? .11 : -.11;
    }
  }
  if (kind === 'left' || kind === 'right') {
    for (const id of [11, 12, 13, 14, 15, 16]) points[id].x += kind === 'left' ? .08 : -.08;
  }
  return points;
}

const baseline = calibrationSample(features(pose(), 4 / 3, true));

test('recognizes all supported gestures and mirrors lean direction', () => {
  for (const gesture of ['neutral', 'cast', 'block', 'left', 'right', 'special', 'confirm']) {
    assert.equal(classify(features(pose(gesture), 4 / 3, true), baseline), gesture);
  }
  const unmirrored = calibrationSample(features(pose(), 4 / 3, false));
  assert.equal(classify(features(pose('left'), 4 / 3, false), unmirrored), 'right');
});

test('combat sidesteps require both shoulders and hips to travel', () => {
  const stepGesture = (kind, active = 'neutral') =>
    classify(features(pose(kind), 4 / 3, true), baseline, 50, active, 'step');

  assert.equal(stepGesture('step-left'), 'left');
  assert.equal(stepGesture('step-right'), 'right');
  assert.equal(stepGesture('left'), 'uncertain');
  assert.equal(stepGesture('right'), 'uncertain');
  assert.equal(stepGesture('neutral', 'left'), 'neutral');
  assert.equal(stepGesture('cast'), 'cast');
  assert.equal(stepGesture('block'), 'block');
  const unmirrored = calibrationSample(features(pose(), 4 / 3, false));
  assert.equal(classify(features(pose('step-left'), 4 / 3, false), unmirrored, 50, 'neutral', 'step'), 'right');
});

test('holding a step does not repeat it, and returning to center only rearms', () => {
  const tracker = createGestureTracker();
  const observe = (kind, time) => tracker.observe(
    classify(features(pose(kind), 4 / 3, true), baseline, 50, tracker.active, 'step'), time
  );

  observe('neutral', 0);
  assert.equal(observe('neutral', 130), 'neutral');
  observe('step-left', 150);
  assert.equal(observe('step-left', 260), 'left');
  assert.equal(observe('step-left', 600), null);
  assert.equal(observe('neutral', 620), null);
  assert.equal(observe('neutral', 750), 'neutral');
  observe('step-right', 780);
  assert.equal(observe('step-right', 890), 'right');
});

test('occluded wrists cannot trigger cast or count as a neutral stance', () => {
  const partial = pose('cast');
  partial[16].visibility = 0.2;
  assert.equal(classify(features(partial, 4 / 3, true), baseline), 'uncertain');
  assert.equal(calibrationSample(features(partial, 4 / 3, true)), null);
  partial[23].presence = 0.2;
  assert.equal(features(partial, 4 / 3, true), null);
});

test('calibration requires stable samples and restarts on stance changes', () => {
  const calibration = createCalibration();
  for (let time = 0; time < 1000; time += 100) {
    assert.equal(calibration.observe(baseline, time).baseline, null);
  }
  const shifted = { ...baseline, x: baseline.x + baseline.width * .3 };
  assert.equal(calibration.observe(shifted, 1000).progress, 0);
  for (let time = 1100; time < 2500; time += 100) {
    assert.equal(calibration.observe(shifted, time).baseline, null);
  }
  const settled = calibration.observe(shifted, 2500).baseline;
  assert.ok(Math.abs(settled.x - shifted.x) < 1e-12);
  assert.ok(Math.abs(settled.hipX - shifted.hipX) < 1e-12);
});

test('one-shot actions require dwell and confirmed neutral after use or reset', () => {
  const tracker = createGestureTracker();
  assert.equal(tracker.observe('special', 0), null);
  assert.equal(tracker.observe('special', 200), null);
  tracker.observe('neutral', 250);
  assert.equal(tracker.observe('neutral', 380), 'neutral');
  tracker.observe('special', 400);
  assert.equal(tracker.observe('special', 559), null);
  assert.equal(tracker.observe('special', 560), 'special');
  assert.equal(tracker.observe('special', 700), null);
  tracker.observe('uncertain', 800);
  tracker.observe('left', 1000);
  assert.equal(tracker.observe('left', 1200), null);
  tracker.reset();
  tracker.observe('confirm', 1300);
  assert.equal(tracker.observe('confirm', 2100), null);
});

test('reset requires confirmed neutral before cast or shield, even after full dwell', () => {
  const tracker = createGestureTracker();
  tracker.observe('cast', 0);
  assert.equal(tracker.observe('cast', 200), null);
  tracker.observe('block', 210);
  assert.equal(tracker.observe('block', 400), null);
  tracker.observe('neutral', 410);
  assert.equal(tracker.observe('neutral', 540), 'neutral');
  tracker.observe('cast', 560);
  assert.equal(tracker.observe('cast', 670), 'cast');
  tracker.observe('block', 680);
  assert.equal(tracker.observe('block', 750), 'block');
  tracker.reset();
  tracker.observe('block', 800);
  assert.equal(tracker.observe('block', 900), null);
});
