import { features, classify, calibrationSample, createCalibration, createGestureTracker } from './gestures.js';

export const DUAL_IDS = ['p1', 'p2'];
export const DUAL_TIMING = Object.freeze({ gap: 220, loss: 250, castDwell: 100 });
const HOLD = ['cast', 'shield'];

// Screen-space home zones deliberately reject crossings. No biometric identity
// is inferred. Detector array order is never used for assignment.
export function assignDualPoses(poses, aspect, mirror, anchors = [null, null]) {
  if (!Array.isArray(poses) || poses.length !== 2 || !Number.isFinite(aspect) || aspect <= 0) return null;
  const result = [null, null];
  for (const pose of poses) {
    const body = features(pose, aspect, mirror);
    if (!body?.l || !body.r) return null;
    const x = body.hc.x / aspect;
    const i = x >= .08 && x <= .43 ? 0 : x >= .57 && x <= .92 ? 1 : -1;
    if (i < 0 || result[i]) return null;
    const bound = i === 0 ? [.015, .49] : [.51, .985];
    // Reject bodies/arms outside their zone instead of guessing through overlap.
    for (const p of [body.sc, body.ls, body.rs, body.l.wr, body.r.wr]) {
      if (p.x / aspect < bound[0] || p.x / aspect > bound[1]) return null;
    }
    const a = anchors[i];
    if (a && (Math.abs(body.hc.x - a.hipX) > Math.max(.035 * aspect, a.width * .55)
      || body.width / a.width < .62 || body.width / a.width > 1.6)) return null;
    result[i] = body;
  }
  return result.every(Boolean) ? result : null;
}

export function createDualTracking({ send, fault, clear = () => {} }) {
  const slots = DUAL_IDS.map(id => ({ id, calibration: createCalibration(), tracker: createGestureTracker(),
    baseline: null, progress: 0, gesture: 'uncertain', castSince: null }));
  let lastValid = null, badSince = null, lastTime = null, phase = '', ready = false, needsReset = false;
  const release = slot => {
    for (const action of HOLD) send(slot.id, action, false, 'dual-motion');
    slot.castSince = null;
  };
  const resetGestures = () => {
    for (const s of slots) { release(s); s.tracker.reset(); s.gesture = 'uncertain'; }
    ready = false;
  };
  function reset() {
    resetGestures();
    for (const s of slots) { s.calibration.reset(); s.baseline = null; s.progress = 0; }
    lastValid = badSince = lastTime = null;
    phase = '';
    needsReset = false;
  }
  function invalid(time, reason = 'Both players must remain in their own camera zones.') {
    if (badSince === null) clear();
    resetGestures();
    for (const s of slots) if (!s.baseline) { s.calibration.reset(); s.progress = 0; }
    badSince ??= lastValid ?? time;
    if (!needsReset && time - badSince >= DUAL_TIMING.loss && slots.some(s => s.baseline)) {
      needsReset = true;
      fault(reason);
    }
  }
  function tick(time) {
    if (lastValid !== null && time - lastValid > DUAL_TIMING.gap)
      invalid(time, 'Camera frames or player tracking stopped. Recalibrate both players.');
  }
  function sample(poses, aspect, mirror, time, context = {}) {
    if (!Number.isFinite(time) || (lastTime !== null && time <= lastTime)) return;
    if (lastTime !== null && time - lastTime > DUAL_TIMING.gap) invalid(time);
    lastTime = time;
    if (needsReset) return;
    const bodies = assignDualPoses(poses, aspect, mirror, slots.map(s => s.baseline));
    if (!bodies) { invalid(time); return; }
    if (badSince !== null && time - badSince >= DUAL_TIMING.loss && slots.some(s => s.baseline)) {
      needsReset = true; fault('Tracking interrupted. Return to original sides and recalibrate.'); return;
    }
    badSince = null;
    lastValid = time;
    const key = context.phase + ':' + Boolean(context.paused);
    if (key !== phase) { resetGestures(); phase = key; }
    // Both players calibrate together, with uninterrupted neutral samples.
    if (slots.some(s => !s.baseline)) {
      const samples = bodies.map(calibrationSample);
      if (samples.some(s => !s)) { for (const s of slots) { s.calibration.reset(); s.baseline = null; s.progress = 0; } return; }
      const results = slots.map((s, i) => s.calibration.observe(samples[i], time));
      slots.forEach((s,i) => { s.progress = results[i].progress; });
      if (results.every(r => r.baseline)) slots.forEach((s,i) => { s.baseline = results[i].baseline; s.progress = 100; });
      return;
    }
    const fighting = context.phase === 'fight' && !context.paused;
    slots.forEach((s,i) => {
      const gesture = classify(bodies[i], s.baseline, context.sensitivity ?? 50, s.tracker.active);
      s.gesture = gesture;
      const accepted = s.tracker.observe(gesture, time);
      if (gesture !== 'cast') { s.castSince = null; send(s.id, 'cast', false, 'dual-motion'); }
      else s.castSince ??= time;
      if (gesture !== 'block') send(s.id, 'shield', false, 'dual-motion');
      if (!fighting) { release(s); return; }
      if (accepted === 'cast' && time - s.castSince >= DUAL_TIMING.castDwell)
        send(s.id, 'cast', true, 'dual-motion');
      if (accepted === 'block') send(s.id, 'shield', true, 'dual-motion');
      if (['left', 'right', 'special'].includes(accepted)) {
        send(s.id, accepted, true, 'dual-motion');
        send(s.id, accepted, false, 'dual-motion');
      }
    });
    ready = slots.every(s => s.tracker.ready);
  }
  return { reset, sample, tick, invalid, get ready() { return ready && !needsReset; },
    get needsReset() { return needsReset; }, get calibrated() { return slots.every(s => s.baseline); },
    get status() { return slots.map(s => ({ id: s.id, progress: Math.round(s.progress), gesture: s.gesture, ready: s.tracker.ready })); } };
}
