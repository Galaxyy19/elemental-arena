import { clamp } from './shared.js';

export function visible(pose, index, confidence = 0.5) {
  const point = pose?.[index];
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.visibility ?? 1) >= confidence && (point.presence ?? 1) >= confidence
    && point.x > -0.05 && point.x < 1.05 && point.y > -0.05 && point.y < 1.05;
}

const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function features(pose, aspect, mirror) {
  if (!(aspect > 0) || !Number.isFinite(aspect)) return null;
  if (![11, 12, 23, 24].every(index => visible(pose, index, 0.55))) return null;

  const point = index => ({
    x: (mirror ? 1 - pose[index].x : pose[index].x) * aspect,
    y: pose[index].y
  });
  const ls = point(11), rs = point(12);
  const sc = midpoint(ls, rs), hc = midpoint(point(23), point(24));
  const width = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const torso = Math.hypot(sc.x - hc.x, sc.y - hc.y);
  if (width < 0.045 || torso < 0.065) return null;

  function arm(shoulder, elbow, wrist) {
    if (!visible(pose, elbow, 0.45) || !visible(pose, wrist, 0.45)) return null;
    const el = point(elbow), wr = point(wrist);
    const ax = shoulder.x - el.x, ay = shoulder.y - el.y;
    const bx = wr.x - el.x, by = wr.y - el.y;
    const cosine = (ax * bx + ay * by) / Math.max(0.00001, Math.hypot(ax, ay) * Math.hypot(bx, by));
    const side = Math.sign(shoulder.x - sc.x) || 1;
    return { wr, reach: (wr.x - shoulder.x) * side / width, straight: cosine < -0.35 };
  }

  return { sc, hc, width, torso, ls, rs, l: arm(ls, 13, 15), r: arm(rs, 14, 16), lean: (sc.x - hc.x) / width };
}

export function calibrationSample(pose) {
  if (!pose?.l || !pose.r) return null;
  const { sc, hc, torso, l, r, lean, width } = pose;
  if (Math.min(l.wr.y, r.wr.y) <= sc.y + torso * 0.15 || Math.abs(lean) >= 0.35) return null;
  // Crossed or touching hands at chest height are a shield, not rest.
  if (classify(pose, pose, 50, 'neutral', false) !== 'neutral') return null;
  return { x: sc.x, hipX: hc.x, hipY: hc.y, torso, lean, width };
}

// `tolerance` is how far (as a fraction of shoulder width) a sample may drift before
// calibration restarts. With `average`, samples are compared to the running mean rather
// than the first (noisy) sample. Single player keeps the original 0.2 and first-sample anchor.
export function createCalibration(tolerance = 0.2, { average = false } = {}) {
  let first, started, count, totalX, totalHipX, totalHipY, totalTorso, totalLean, totalWidth;
  reset();

  function reset() {
    first = null;
    started = count = totalX = totalHipX = totalHipY = totalTorso = totalLean = totalWidth = 0;
  }

  function mean() {
    return { x: totalX / count, hipX: totalHipX / count, lean: totalLean / count,
      width: totalWidth / count, hipY: totalHipY / count, torso: totalTorso / count };
  }

  function observe(sample, time) {
    const anchor = average && count >= 3
      ? mean()
      : first;
    if (anchor && (Math.abs(sample.x - anchor.x) > anchor.width * tolerance
      || Math.abs(sample.hipX - anchor.hipX) > anchor.width * tolerance
      || Math.abs(sample.hipY - anchor.hipY) > anchor.torso * tolerance
      || Math.abs(sample.torso - anchor.torso) > anchor.torso * tolerance
      || Math.abs(sample.lean - anchor.lean) > 0.12 * (tolerance / 0.2)
      || Math.abs(sample.width - anchor.width) > anchor.width * tolerance)) reset();
    if (!first) {
      first = sample;
      started = time;
    }
    count++;
    totalX += sample.x;
    totalHipX += sample.hipX;
    totalHipY += sample.hipY;
    totalTorso += sample.torso;
    totalLean += sample.lean;
    totalWidth += sample.width;
    const progress = Math.min(100, (time - started) / 15);
    const baseline = progress === 100 && count >= 8
      ? mean()
      : null;
    return { progress: baseline ? 100 : Math.min(99, progress), baseline };
  }

  return { reset, observe };
}

const sensitivityFactor = sensitivity => 1 + (50 - sensitivity) * 0.006;
const initialLaneBounds = { left: 1 / 3, right: 2 / 3 };

export function cameraLaneBounds(baseline, aspect, sensitivity = 50) {
  if (!baseline || !aspect) return initialLaneBounds;
  const center = baseline.hipX / aspect;
  const distance = Math.min(0.27, baseline.width / aspect * 0.40 * sensitivityFactor(sensitivity));
  return { left: center - distance, right: center + distance };
}

export function cameraLane(pose, baseline, aspect, bounds, activeLane = null) {
  if (!pose || !baseline || !aspect) return null;
  const center = baseline.hipX / aspect;
  const left = activeLane === 0 ? center + (bounds.left - center) * 0.72 : bounds.left;
  const right = activeLane === 2 ? center + (bounds.right - center) * 0.72 : bounds.right;
  const hips = pose.hc.x / aspect;
  // Calibrated shoulder alignment rejects a lean across a line with fixed hips.
  const shoulders = (pose.sc.x - baseline.x + baseline.hipX) / aspect;
  const lane = position => position < left ? 0 : position > right ? 2 : 1;
  const hipLane = lane(hips);
  return hipLane === lane(shoulders) ? hipLane : null;
}

export function createCameraLaneTracker() {
  let candidate, since, lane, target;
  reset();

  function interrupt() {
    candidate = target = null;
  }

  function reset() {
    interrupt();
    lane = null;
  }

  function observe(next, time) {
    if (next !== candidate) {
      candidate = next;
      since = time;
    }
    if (next === null || next === lane || time - since < 18) return;
    lane = target = next;
  }

  return { reset, interrupt, observe, clearTarget() { target = null; },
    get lane() { return lane; }, get target() { return target; } };
}

// Versus tests lean only after resolving arm gestures. Do not run the
// comparatively expensive wrist and shield tests a second time for idle poses.
export function classifyLean(pose, baseline, sensitivity, active) {
  const shoulderShift = (pose.sc.x - baseline.x) / Math.max(baseline.width, 0.045);
  const lean = pose.lean - baseline.lean + clamp(shoulderShift * 0.18, -0.12, 0.12);
  const threshold = 0.23 * sensitivityFactor(sensitivity);
  if (lean < -threshold * (active === 'left' ? 0.72 : 1)) return 'left';
  if (lean > threshold * (active === 'right' ? 0.72 : 1)) return 'right';
  return Math.abs(lean) > threshold * .65 ? 'uncertain' : 'neutral';
}

export function classify(pose, baseline, sensitivity = 50, active = 'neutral', allowLean = true) {
  if (!pose || !baseline) return 'uncertain';
  const { l, r, sc, width, torso } = pose;
  const factor = sensitivityFactor(sensitivity);
  const out = (arm, reach = .53) => arm && arm.reach > reach * factor && arm.straight
    && Math.abs(arm.wr.y - sc.y) < torso * 0.48;
  const up = arm => arm && arm.wr.y < sc.y - torso * 0.35;
  const near = arm => Math.abs(arm.wr.y - (sc.y + torso * 0.28)) < torso * 0.58;

  if (up(l) && up(r)) return 'confirm';
  // Shield: wrists crossed in front of the chest. The pose model often swaps or hides a
  // wrist when arms cross, so two wrists brought together at the chest also count, and so
  // does a single visible wrist that has crossed the body's midline at chest height.
  const central = arm => Math.abs(arm.wr.x - sc.x) < width * 0.65;
  if (l && r && near(l) && near(r) && central(l) && central(r)
    && ((l.wr.x - r.wr.x) * (pose.ls.x - pose.rs.x) < -width * width * 0.018
      || (Math.hypot(l.wr.x - r.wr.x, l.wr.y - r.wr.y) < width * 0.42
        && Math.max(l.wr.y, r.wr.y) < sc.y + torso * 0.6))) return 'block';
  const crossed = (arm, shoulder) => arm && near(arm) && central(arm)
    && (arm.wr.x - sc.x) * Math.sign(shoulder.x - sc.x) < -width * 0.12;
  if ((!l || !r) && (crossed(l, pose.ls) || crossed(r, pose.rs))) return 'block';
  if (out(l) && out(r)) return 'special';

  const movement = allowLean ? classifyLean(pose, baseline, sensitivity, active) : 'neutral';
  if (movement === 'left' || movement === 'right') return movement;
  if (!l || !r) return 'uncertain';
  // Apply a small exit margin only to an uninterrupted basic cast. Never
  // lower the entry threshold for a special or classify a two-arm lift as cast.
  const reach = active === 'cast' ? .48 : .53;
  if (out(l, reach) || out(r, reach)) {
    return Math.max(l.wr.y, r.wr.y) < sc.y + torso * .20 ? 'uncertain' : 'cast';
  }
  // Transition frames cannot rearm a one-shot gesture.
  if (movement === 'uncertain' || up(l) || up(r)
    || Math.min(l.wr.y, r.wr.y) <= sc.y + torso * 0.10) return 'uncertain';
  return 'neutral';
}

// A fast action still needs two matching samples. Retain the longer dwell for
// arming, menu navigation and one-shot specials.
const dwell = { confirm: 750, neutral: 130, block: 18, cast: 18, left: 110, right: 110, special: 160 };

export function createGestureTracker() {
  let candidate, since, active, ready, armed;
  reset();

  function reset(neutral = false) {
    candidate = 'uncertain';
    active = neutral ? 'neutral' : 'uncertain';
    since = 0;
    ready = armed = neutral;
  }

  function observe(gesture, time) {
    if (active === 'cast' && gesture !== 'cast') active = 'uncertain';
    if (gesture !== candidate) {
      candidate = gesture;
      since = time;
    }
    if (gesture === 'uncertain' || time - since < dwell[gesture]) return null;
    if (!ready && gesture !== 'neutral') return null;
    active = gesture;
    if (gesture === 'neutral') {
      ready = armed = true;
      return gesture;
    }
    if (gesture === 'block' || gesture === 'cast') return gesture;
    if (!armed) return null;
    armed = false;
    return gesture;
  }

  return { reset, observe, get active() { return active; }, get ready() { return ready; },
    get phase() {
      if (!ready) return 'wait for neutral';
      if (candidate === 'uncertain') return 'unclear';
      if (candidate !== active) return 'holding pose';
      return armed ? 'armed' : 'one-shot spent';
    }
  };
}
