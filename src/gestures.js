import { clamp } from './shared.js';

export function visible(pose, index, confidence = 0.5) {
  const point = pose?.[index];
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y)
    && (point.visibility ?? 1) >= confidence && (point.presence ?? 1) >= confidence
    && point.x > -0.05 && point.x < 1.05 && point.y > -0.05 && point.y < 1.05;
}

const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function features(pose, aspect, mirror) {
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
  return { x: sc.x, hipX: hc.x, lean, width };
}

export function createCalibration() {
  let first, started, count, totalX, totalHipX, totalLean, totalWidth;
  reset();

  function reset() {
    first = null;
    started = count = totalX = totalHipX = totalLean = totalWidth = 0;
  }

  function observe(sample, time) {
    if (first && (Math.abs(sample.x - first.x) > first.width * 0.2
      || Math.abs(sample.hipX - first.hipX) > first.width * 0.2
      || Math.abs(sample.lean - first.lean) > 0.12
      || Math.abs(sample.width - first.width) > first.width * 0.2)) reset();
    if (!first) {
      first = sample;
      started = time;
    }
    count++;
    totalX += sample.x;
    totalHipX += sample.hipX;
    totalLean += sample.lean;
    totalWidth += sample.width;
    const progress = Math.min(100, (time - started) / 15);
    const baseline = progress === 100 && count >= 8
      ? { x: totalX / count, hipX: totalHipX / count, lean: totalLean / count, width: totalWidth / count }
      : null;
    return { progress, baseline };
  }

  return { reset, observe };
}

export function classify(pose, baseline, sensitivity = 50, active = 'neutral', movement = 'lean') {
  if (!pose || !baseline) return 'uncertain';
  const { l, r, sc, width, torso } = pose;
  const factor = 1 + (50 - sensitivity) * 0.006;
  const out = arm => arm && arm.reach > 0.53 * factor && arm.straight
    && Math.abs(arm.wr.y - sc.y) < torso * 0.48;
  const up = arm => arm && arm.wr.y < sc.y - torso * 0.35;
  const near = arm => Math.abs(arm.wr.y - (sc.y + torso * 0.28)) < torso * 0.58;

  if (up(l) && up(r)) return 'confirm';
  if (l && r && near(l) && near(r)
    && (l.wr.x - r.wr.x) * (pose.ls.x - pose.rs.x) < -width * width * 0.018
    && Math.abs(l.wr.x - sc.x) < width * 0.65 && Math.abs(r.wr.x - sc.x) < width * 0.65) return 'block';
  if (out(l) && out(r)) return 'special';

  const baseWidth = Math.max(baseline.width, 0.045);
  const shoulderShift = (sc.x - baseline.x) / baseWidth;
  const hipShift = (pose.hc.x - baseline.hipX) / baseWidth;
  const lean = pose.lean - baseline.lean + clamp(shoulderShift * 0.18, -0.12, 0.12);
  const stepping = movement === 'step';
  const threshold = (stepping ? 0.40 : 0.23) * factor;
  // A step moves both landmarks in the same direction. A shoulder-only lean
  // remains useful in menus but cannot trigger a combat dodge.
  const left = stepping ? Math.max(shoulderShift, hipShift) : lean;
  const right = stepping ? Math.min(shoulderShift, hipShift) : lean;
  if (left < -threshold * (active === 'left' ? 0.72 : 1)) return 'left';
  if (right > threshold * (active === 'right' ? 0.72 : 1)) return 'right';
  if (!l || !r) return 'uncertain';
  if (out(l) || out(r)) return 'cast';
  // Transition frames cannot rearm a one-shot gesture.
  const offCenter = stepping ? Math.max(Math.abs(shoulderShift), Math.abs(hipShift)) : Math.abs(lean);
  if (offCenter > threshold * 0.65 || up(l) || up(r)
    || Math.min(l.wr.y, r.wr.y) <= sc.y + torso * 0.10) return 'uncertain';
  return 'neutral';
}

const dwell = { confirm: 750, neutral: 130, block: 70, cast: 110, left: 110, right: 110, special: 160 };

export function createGestureTracker() {
  let candidate, since, active, ready, armed;
  reset();

  function reset() {
    candidate = active = 'uncertain';
    since = 0;
    ready = armed = false;
  }

  function observe(gesture, time) {
    if (gesture !== candidate) {
      candidate = gesture;
      since = time;
    }
    if (gesture === 'uncertain' || time - since < dwell[gesture]) return null;
    active = gesture;
    if (gesture === 'neutral') {
      ready = armed = true;
      return gesture;
    }
    if (!ready) return null;
    if (gesture === 'block' || gesture === 'cast') return gesture;
    if (!armed) return null;
    armed = false;
    return gesture;
  }

  return { reset, observe, get active() { return active; } };
}
