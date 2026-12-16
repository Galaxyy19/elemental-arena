// Camera coach: framing checks, lesson order and near-miss tips for new motion players.
// Pure functions of pose landmarks and `features()` output, so it runs without the DOM
// or MediaPipe and is tested with synthetic frames. Nothing here dispatches game actions.
import { clamp } from './shared.js';
import { visible } from './gestures.js';

export const COACH_STORAGE_KEY = 'elementalArenaMotionCoach';

export const LESSONS = [
  { id: 'cast', gesture: 'cast', reps: 2, title: 'Cast',
    how: 'Reach one arm straight out to the side at shoulder height.' },
  { id: 'block', gesture: 'block', reps: 2, title: 'Shield',
    how: 'Cross your wrists in front of your chest. Hold it to keep the shield up.' },
  { id: 'left', lane: 0, reps: 1, title: 'Move left',
    how: 'Take a full step to your left until the Left zone lights up.' },
  { id: 'right', lane: 2, reps: 1, title: 'Move right',
    how: 'Step across to the Right zone. Move your feet, not just your shoulders.' },
  { id: 'special', gesture: 'special', reps: 1, title: 'Special',
    how: 'Stretch both arms straight out to the sides, like the letter T.' },
  { id: 'confirm', gesture: 'confirm', reps: 1, title: 'Hands up',
    how: 'Raise both hands above your head and hold for a moment. This picks menu items and starts a game.' }
];

const sensitivityFactor = sensitivity => 1 + (50 - sensitivity) * 0.006;
const MAX_COACHED_SENSITIVITY = 82;

// --- Framing -----------------------------------------------------------------------------

// Checks a raw landmark list against what tracking needs. `pose` uses MediaPipe's image
// coordinates (0–1); `aspect` is video width / height.
export function framingReport(pose, aspect = 4 / 3) {
  const shoulders = visible(pose, 11, .55) && visible(pose, 12, .55);
  const hips = visible(pose, 23, .55) && visible(pose, 24, .55);
  const hands = [15, 16].every(index => visible(pose, index, .45)) && [13, 14].every(index => visible(pose, index, .45));
  const checks = [
    { id: 'body', label: 'Shoulders and hips in view', ok: shoulders && hips },
    { id: 'hands', label: 'Both hands in view', ok: hands },
    { id: 'room', label: 'Room to reach out', ok: false },
    { id: 'center', label: 'Standing in the middle', ok: false }
  ];
  const result = (tip, extra = {}) => ({ ok: checks.every(check => check.ok), checks, tip, ...extra });
  if (!pose?.length || (!shoulders && !hips)) return result('Step into the camera view so your whole upper body shows.');
  if (!shoulders) return result('Step back or tilt the camera up so both shoulders are in view.');
  if (!hips) return result('Step back or tilt the camera down until your hips are in view.');

  const torso = Math.abs((pose[23].y + pose[24].y) / 2 - (pose[11].y + pose[12].y) / 2);
  const shoulderWidth = Math.abs(pose[11].x - pose[12].x);
  const centre = (pose[23].x + pose[24].x) / 2;
  // An outstretched arm reaches about 1.6 shoulder widths past the shoulder.
  const reach = shoulderWidth * 1.6;
  const roomLeft = Math.min(pose[11].x, pose[12].x) - reach, roomRight = Math.max(pose[11].x, pose[12].x) + reach;
  checks[2].ok = roomLeft > -0.02 && roomRight < 1.02 && torso < .42;
  checks[3].ok = centre > 1 / 3 && centre < 2 / 3;
  const confidence = Math.min(...[11, 12, 23, 24].map(index => Math.min(pose[index].visibility ?? 1, pose[index].presence ?? 1)));
  const scale = { torso, close: torso >= .42, far: torso < .11 };

  if (scale.close) return result('You are too close. Take one or two steps back.', scale);
  if (scale.far) return result('You are far away. Take a step toward the camera.', scale);
  if (!checks[3].ok) return result(centre < 1 / 3 ? 'Move toward the middle of the picture (to your right).'
    : 'Move toward the middle of the picture (to your left).', scale);
  if (!checks[1].ok) return result('Keep both hands in view. Let your arms hang by your sides.', scale);
  if (!checks[2].ok) return result('Take a step back so your arms have room to reach out.', scale);
  if (confidence < .7) return result('Tracking is struggling. More light in front of you will help.', scale);
  return result('', scale);
}

// Calibration wants a still, relaxed stance. `body` is features() output or null.
export function stanceTip(body) {
  if (!body) return 'Stand where the camera can see your shoulders and hips.';
  if (!body.l || !body.r) return 'Keep both elbows and wrists in view.';
  if (Math.abs(body.lean) >= .3) return 'Stand up straight and face the camera.';
  if (Math.min(body.l.wr.y, body.r.wr.y) <= body.sc.y + body.torso * .15) return 'Let both arms hang relaxed by your sides.';
  return 'Great. Hold still for a moment.';
}

// --- Lessons -----------------------------------------------------------------------------

function bestArm(body) {
  return [body?.l, body?.r].filter(Boolean).sort((a, b) => b.reach - a.reach)[0];
}

// How close the player is to a lesson's pose (0–1) and the single most useful correction.
// `progress` for Cast, Special and steps scales with the sensitivity threshold, so it can
// also suggest a sensitivity that fits the player's comfortable reach.
export function lessonHint(lesson, body, baseline, sensitivity = 50, aspect = 4 / 3) {
  if (!body) return { progress: 0, tip: 'Step back into view so your shoulders and hips show.' };
  const { sc, torso, width } = body;
  const factor = sensitivityFactor(sensitivity);
  const armTip = arm => {
    if (!arm.straight) return 'Straighten your elbow.';
    if (arm.wr.y < sc.y - torso * .48) return 'Lower your hand to shoulder height.';
    if (arm.wr.y > sc.y + torso * .48) return 'Raise your hand up to shoulder height.';
    return 'Reach a little farther out to the side.';
  };
  switch (lesson.id) {
    case 'cast': {
      const arm = bestArm(body);
      if (!arm) return { progress: 0, tip: 'Keep both hands in view.' };
      const progress = clamp(arm.reach / (.53 * factor), 0, 1);
      return { progress, tip: progress < .3 ? lesson.how : armTip(arm), tunable: true };
    }
    case 'special': {
      if (!body.l || !body.r) return { progress: 0, tip: 'Keep both hands in view.' };
      const [low, high] = [body.l, body.r].sort((a, b) => a.reach - b.reach);
      const progress = clamp(low.reach / (.53 * factor), 0, 1);
      if (high.reach > .45 && low.reach < .25) return { progress, tip: 'Now lift the other arm out too.', tunable: true };
      return { progress, tip: progress < .3 ? lesson.how : armTip(low), tunable: true };
    }
    case 'block': {
      if (!body.l && !body.r) return { progress: 0, tip: 'Keep your hands in view.' };
      if (!body.l || !body.r) return { progress: .5, tip: 'Cross your wrists in the middle of your chest.' };
      const gap = Math.hypot(body.l.wr.x - body.r.wr.x, body.l.wr.y - body.r.wr.y) / width;
      const chest = sc.y + torso * .28;
      const height = Math.max(Math.abs(body.l.wr.y - chest), Math.abs(body.r.wr.y - chest)) / torso;
      const progress = clamp(1 - Math.max(gap - .42, 0) / 1.2, 0, 1) * clamp(1.3 - height, 0, 1);
      if (height > .58) return { progress, tip: body.l.wr.y > chest ? 'Lift both hands up to your chest.' : 'Lower your hands to your chest.' };
      return { progress, tip: 'Bring your wrists together and cross them.' };
    }
    case 'confirm': {
      if (!body.l || !body.r) return { progress: 0, tip: 'Keep both hands in view.' };
      const target = sc.y - torso * .35;
      const lowest = Math.max(body.l.wr.y, body.r.wr.y);
      const progress = clamp((sc.y + torso * .6 - lowest) / (torso * .95), 0, 1);
      if (Math.min(body.l.wr.y, body.r.wr.y) < target && lowest >= target) return { progress, tip: 'Now raise the other hand too.' };
      return { progress, tip: progress < .3 ? lesson.how : 'Higher. Both hands above your head.' };
    }
    case 'left': case 'right': {
      if (!baseline) return { progress: 0, tip: lesson.how };
      const centre = baseline.hipX / aspect;
      const distance = Math.min(.27, baseline.width / aspect * .40 * factor);
      const moved = (body.hc.x / aspect - centre) * (lesson.id === 'left' ? -1 : 1);
      const progress = clamp(moved / distance, 0, 1);
      const leaning = (body.sc.x - body.hc.x) / width * (lesson.id === 'left' ? -1 : 1);
      if (progress < .35 && leaning > .2) return { progress, tip: 'Move your feet. Leaning alone does not change lanes.', tunable: distance < .27 };
      return { progress, tip: progress < .5 ? lesson.how : 'A little farther.', tunable: distance < .27 };
    }
    default: return { progress: 0, tip: lesson.how };
  }
}

// Sensitivity that puts the threshold at 90% of the player's best attempt. It only ever
// makes gestures easier, and stays within the slider's comfortable range.
export function fittedSensitivity(bestProgress, sensitivity) {
  if (!(bestProgress > 0) || bestProgress >= 1) return sensitivity;
  const factor = sensitivityFactor(sensitivity) * bestProgress * .9;
  const fitted = Math.round(50 - (factor - 1) / .006);
  return clamp(Math.max(fitted, sensitivity), 0, MAX_COACHED_SENSITIVITY);
}

const TUNE_AFTER_MS = 6000;

// Lesson order and repetitions. `observe` takes the accepted gesture and current lane each
// tracked frame plus the latest hint, and reports what changed. Holds only the current
// lesson's counters: no motion history.
export function createLessonPlan(lessons = LESSONS) {
  let index, reps, rearmed, started, best, tuned;
  reset();

  function reset() {
    index = 0;
    startLesson(0);
  }

  function startLesson(time) {
    reps = 0;
    rearmed = true;
    started = time;
    best = 0;
    tuned = false;
  }

  function observe({ accepted, lane, hint, time, sensitivity = 50 }) {
    const lesson = lessons[index];
    if (!lesson) return { done: true };
    if (started === 0) started = time;
    const hit = lesson.lane !== undefined ? lane === lesson.lane : accepted === lesson.gesture;
    if (!hit && (accepted === 'neutral' || (lesson.lane !== undefined && lane === 1))) rearmed = true;
    if (hint?.tunable && hint.progress < 1) best = Math.max(best, hint.progress);
    if (hit && rearmed) {
      rearmed = false;
      reps++;
      if (reps >= lesson.reps) {
        index++;
        startLesson(time);
        return { rep: true, next: true, done: index >= lessons.length };
      }
      return { rep: true };
    }
    // Several near misses with no success: fit the threshold to this player's reach.
    if (!tuned && reps === 0 && time - started >= TUNE_AFTER_MS && best >= .6) {
      tuned = true;
      const fitted = fittedSensitivity(best, sensitivity);
      if (fitted > sensitivity) return { sensitivity: fitted };
    }
    return {};
  }

  function skip(time = 0) {
    index = Math.min(lessons.length, index + 1);
    startLesson(time);
    return index >= lessons.length;
  }

  return {
    reset, observe, skip,
    get lesson() { return lessons[index]; },
    get index() { return index; },
    get reps() { return reps; },
    get rearmed() { return rearmed; },
    get done() { return index >= lessons.length; },
    get count() { return lessons.length; }
  };
}

// --- Saved progress ------------------------------------------------------------------------

export function readCoachRecord(storage = globalThis.localStorage) {
  try {
    const record = JSON.parse(storage?.getItem(COACH_STORAGE_KEY) ?? 'null');
    return record && typeof record === 'object' ? record : {};
  } catch {
    return {};
  }
}

export function saveCoachRecord(changes, storage = globalThis.localStorage) {
  const record = { ...readCoachRecord(storage), ...changes };
  try {
    storage?.setItem(COACH_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Private browsing or storage full: the coach simply runs again next time.
  }
  return record;
}
