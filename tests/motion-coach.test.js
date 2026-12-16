import test from 'node:test';
import assert from 'node:assert/strict';
import { features, classify } from '../src/gestures.js';
import {
  LESSONS, createLessonPlan, fittedSensitivity, framingReport, lessonHint, readCoachRecord,
  saveCoachRecord, stanceTip
} from '../src/motion-coach.js';

// Same synthetic body as the browser tests: a player centred about two metres back.
function makePose(kind = 'neutral', shift = 0) {
  const points = [];
  const set = (id, x, y) => { points[id] = { x, y, visibility: 1, presence: 1 }; };
  set(0, .5, .2);
  set(11, .60, .35); set(12, .40, .35);
  set(23, .58, .65); set(24, .42, .65);
  set(13, .62, .48); set(14, .38, .48);
  set(15, .62, .63); set(16, .38, .63);
  if (kind === 'cast' || kind === 'special') { set(13, .71, .35); set(15, .84, .35); }
  if (kind === 'short-cast') { set(13, .645, .35); set(15, .69, .35); }
  if (kind === 'bent-cast') { set(13, .70, .35); set(15, .70, .22); }
  if (kind === 'special') { set(14, .29, .35); set(16, .16, .35); }
  if (kind === 'block') { set(15, .44, .45); set(16, .56, .45); }
  if (kind === 'half-confirm') set(15, .61, .09);
  if (kind === 'confirm') { set(15, .61, .09); set(16, .39, .09); }
  if (kind === 'raised') { set(15, .62, .30); set(16, .38, .30); }
  for (const point of points) if (point) point.x += shift;
  return points;
}
const ASPECT = 4 / 3;
const body = (kind, shift) => features(makePose(kind, shift), ASPECT, true);
const BASELINE = { x: .5 * ASPECT, hipX: .5 * ASPECT, lean: 0, width: .2 * ASPECT };

test('framing passes a centred, fully visible player', () => {
  const report = framingReport(makePose(), ASPECT);
  assert.equal(report.ok, true);
  assert.equal(report.tip, '');
  assert.deepEqual(report.checks.map(check => check.ok), [true, true, true, true]);
});

test('framing gives one specific correction at a time', () => {
  assert.match(framingReport([], ASPECT).tip, /Step into the camera view/);
  const noHips = makePose();
  noHips[23].visibility = noHips[24].visibility = .1;
  assert.match(framingReport(noHips, ASPECT).tip, /hips are in view/);
  // Very close: a tall torso fills the picture.
  const close = makePose();
  for (const id of [23, 24]) close[id].y = .9;
  for (const id of [11, 12]) close[id].y = .3;
  assert.match(framingReport(close, ASPECT).tip, /too close/);
  assert.match(framingReport(makePose('neutral', -.3), ASPECT).tip, /middle of the picture \(to your right\)/);
  assert.match(framingReport(makePose('neutral', .3), ASPECT).tip, /middle of the picture \(to your left\)/);
  const handsOut = makePose();
  handsOut[15].visibility = .1;
  const report = framingReport(handsOut, ASPECT);
  assert.equal(report.ok, false);
  assert.match(report.tip, /both hands in view/);
  // Wide shoulders near the edge leave no room to reach out.
  const cramped = makePose();
  cramped[11].x = .72; cramped[12].x = .28;
  assert.match(framingReport(cramped, ASPECT).tip, /room to reach out/);
});

test('stance tips walk the player into a calibration pose', () => {
  assert.match(stanceTip(null), /shoulders and hips/);
  assert.match(stanceTip(body('raised')), /arms hang relaxed/);
  assert.match(stanceTip(body()), /Hold still/);
});

test('lesson hints measure how close each pose is and name the fix', () => {
  const cast = LESSONS.find(lesson => lesson.id === 'cast');
  assert.equal(lessonHint(cast, body('cast'), BASELINE).progress, 1);
  const short = lessonHint(cast, body('short-cast'), BASELINE);
  assert.ok(short.progress > .6 && short.progress < 1, short.progress);
  assert.match(short.tip, /farther out/);
  assert.match(lessonHint(cast, body('bent-cast'), BASELINE).tip, /Straighten your elbow/);

  const special = LESSONS.find(lesson => lesson.id === 'special');
  assert.match(lessonHint(special, body('cast'), BASELINE).tip, /other arm out/);
  assert.equal(lessonHint(special, body('special'), BASELINE).progress, 1);

  const block = LESSONS.find(lesson => lesson.id === 'block');
  assert.ok(lessonHint(block, body('block'), BASELINE).progress > lessonHint(block, body(), BASELINE).progress);

  const confirm = LESSONS.find(lesson => lesson.id === 'confirm');
  assert.match(lessonHint(confirm, body('half-confirm'), BASELINE).tip, /other hand/);
  assert.equal(lessonHint(confirm, body('confirm'), BASELINE).progress, 1);

  // Mirrored preview: stepping to the player's left moves the hips left in the picture.
  const left = LESSONS.find(lesson => lesson.id === 'left');
  assert.ok(lessonHint(left, body('neutral', .11), BASELINE).progress > .9);
  assert.equal(lessonHint(left, body('neutral', -.11), BASELINE).progress, 0);
});

test('a near miss fits sensitivity to the player but never makes gestures harder', () => {
  assert.equal(fittedSensitivity(1, 50), 50);
  assert.equal(fittedSensitivity(0, 50), 50);
  const fitted = fittedSensitivity(.8, 50);
  assert.ok(fitted > 50 && fitted <= 82, fitted);
  // At the fitted level, the same short reach now casts.
  assert.equal(classify(body('short-cast'), BASELINE, fittedSensitivity(
    lessonHint(LESSONS[0], body('short-cast'), BASELINE).progress, 50)), 'cast');
  assert.notEqual(classify(body('short-cast'), BASELINE, 50), 'cast');
  assert.equal(fittedSensitivity(.3, 80), 82);
});

test('lesson plan counts clean repetitions and rearms on neutral', () => {
  const plan = createLessonPlan();
  let time = 1000;
  const step = (accepted, lane = 1, hint) => plan.observe({ accepted, lane, hint, time: time += 50 });
  assert.equal(plan.lesson.id, 'cast');
  assert.deepEqual(step('cast'), { rep: true });
  // Holding Cast is one repetition, not many.
  assert.deepEqual(step('cast'), {});
  step('neutral');
  assert.deepEqual(step('cast'), { rep: true, next: true, done: false });
  assert.equal(plan.lesson.id, 'block');
  step('block'); step('neutral'); step('block');
  assert.equal(plan.lesson.id, 'left');
  assert.deepEqual(step(null, 0), { rep: true, next: true, done: false });
  assert.equal(step(null, 2).next, true);
  step('special');
  assert.equal(plan.lesson.id, 'confirm');
  assert.equal(step('confirm').done, true);
  assert.equal(plan.done, true);
  assert.deepEqual(plan.observe({ accepted: 'cast', lane: 1, time }), { done: true });
});

test('lesson plan tunes sensitivity once after sustained near misses', () => {
  const plan = createLessonPlan();
  const hint = { progress: .8, tunable: true };
  assert.deepEqual(plan.observe({ accepted: 'neutral', lane: 1, hint, time: 100 }), {});
  assert.deepEqual(plan.observe({ accepted: 'neutral', lane: 1, hint, time: 3000 }), {});
  const tuned = plan.observe({ accepted: 'neutral', lane: 1, hint, time: 6200, sensitivity: 50 });
  assert.ok(tuned.sensitivity > 50, JSON.stringify(tuned));
  assert.deepEqual(plan.observe({ accepted: 'neutral', lane: 1, hint, time: 9000 }), {});
  // Far misses are not near misses: no tuning.
  const far = createLessonPlan();
  far.observe({ accepted: null, hint: { progress: .3, tunable: true }, time: 100 });
  assert.deepEqual(far.observe({ accepted: null, hint: { progress: .3, tunable: true }, time: 7000 }), {});
});

test('skipping lessons moves through the plan', () => {
  const plan = createLessonPlan();
  for (let i = 0; i < LESSONS.length - 1; i++) assert.equal(plan.skip(), false);
  assert.equal(plan.skip(), true);
  plan.reset();
  assert.equal(plan.lesson.id, 'cast');
});

test('coach progress is saved and tolerates broken storage', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.deepEqual(readCoachRecord(storage), {});
  saveCoachRecord({ lessons: 'done' }, storage);
  saveCoachRecord({ sensitivity: 64 }, storage);
  assert.deepEqual(readCoachRecord(storage), { lessons: 'done', sensitivity: 64 });
  values.set('elementalArenaMotionCoach', '{oops');
  assert.deepEqual(readCoachRecord(storage), {});
  const failing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(readCoachRecord(failing), {});
  assert.deepEqual(saveCoachRecord({ lessons: 'done' }, failing), { lessons: 'done' });
});
