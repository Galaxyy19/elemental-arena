import { features, classify, calibrationSample, createCalibration, createGestureTracker } from './gestures.js';
import { PLAYER_IDS } from './versus-rules.js';

export const DUAL_SOURCE = 'dual-motion';
export const DUAL_TIMING = Object.freeze({ gap: 250, loss: 500, calibrationGap: 550, neutral: 130, castDwell: 100 });
export const DUAL_ZONES = Object.freeze([
  Object.freeze({ min: .08, max: .43, reachMin: .015, reachMax: .49 }),
  Object.freeze({ min: .57, max: .92, reachMin: .51, reachMax: .985 })
]);

function inRange(value, min, max) { return value >= min && value <= max; }

function isContinuous(body, anchor, last, aspect) {
  if (!anchor) return true;
  return Math.abs(body.hc.x - anchor.hipX) <= Math.max(.045 * aspect, anchor.width * .65)
    && Math.abs(body.hc.y - anchor.hipY) <= Math.max(.11, anchor.torso * .55)
    && inRange(body.width / anchor.width, .65, 1.55)
    && inRange(body.torso / anchor.torso, .6, 1.65)
    && (!last || Math.abs(body.hc.x - last.hc.x) <= Math.max(.04 * aspect, last.width * .6)
      && Math.abs(body.hc.y - last.hc.y) <= Math.max(.08, last.torso * .42));
}

// Player identity is a calibrated home slot. Array order carries no identity.
// Reject ambiguous geometry instead of assigning a body through a crossing.
function inspectPoses(poses, aspect, mirror, slots) {
  const readings = [null, null];
  if (!Array.isArray(poses) || !Number.isFinite(aspect) || aspect <= 0) return { readings };
  const claimed = [false, false];
  let unsafe = false;
  for (const pose of poses) {
    const body = features(pose, aspect, mirror);
    if (!body) continue;
    const x = body.hc.x / aspect;
    const index = DUAL_ZONES.findIndex(zone => inRange(x, zone.min, zone.max));
    if (index < 0 || claimed[index]) { unsafe = true; continue; }
    claimed[index] = true;
    const zone = DUAL_ZONES[index], slot = slots[index];
    if (!isContinuous(body, slot.baseline, slot.lastBody, aspect)
      || !inRange(body.ls.x / aspect, zone.reachMin, zone.reachMax)
      || !inRange(body.rs.x / aspect, zone.reachMin, zone.reachMax)) {
      unsafe = true;
      continue;
    }
    if (!body.l || !body.r) continue;
    const elbowX = i => mirror ? 1 - pose[i].x : pose[i].x;
    if (![body.l.wr.x / aspect, body.r.wr.x / aspect, elbowX(13), elbowX(14)]
      .every(value => inRange(value, zone.reachMin, zone.reachMax))) continue;
    readings[index] = { body, pose };
  }
  return { readings, unsafe };
}

function relaxedArms(body) {
  return Math.min(body.l.wr.y, body.r.wr.y) > body.sc.y + body.torso * .36;
}

const MOVE_OR_SPECIAL = ['left', 'right', 'special'];

export function createDualTracking({ send, clear, fault }) {
  const slots = PLAYER_IDS.map(id => ({
    id, calibration: createCalibration(), tracker: createGestureTracker(), baseline: null,
    lastBody: null, progress: 0, gesture: 'uncertain', castSince: null
  }));
  let lastSample = null, lastPair = null, lastValidSample = null, missingSince = null, neutralSince = null;
  let fighting = false, armed = false, needsReset = false, visible = [false, false], reason = '';
  const calibrated = () => slots.every(slot => slot.baseline);

  function disarm() {
    clear(DUAL_SOURCE);
    armed = false;
    neutralSince = null;
    for (const slot of slots) {
      slot.tracker.reset();
      slot.gesture = 'uncertain';
      slot.castSince = null;
    }
  }

  function reset() {
    disarm();
    for (const slot of slots) {
      slot.calibration.reset();
      slot.baseline = slot.lastBody = null;
      slot.progress = 0;
    }
    lastSample = lastPair = lastValidSample = missingSince = null;
    needsReset = false;
    visible = [false, false];
    reason = '';
  }

  function setFighting(value) {
    if (value === fighting) return;
    fighting = value;
    if (!fighting) disarm();
    else {
      // Keep only the neutral stance earned before the round/resume.
      for (const slot of slots) slot.tracker.reset(armed);
    }
  }

  function invalid(time, message = 'Keep both players and their arms within their own zones.', hard = false) {
    if (needsReset) return;
    if (missingSince === null || armed) disarm();
    visible = [false, false];
    reason = message;
    missingSince ??= lastPair ?? time;
    for (const slot of slots) {
      if (slot.baseline) continue;
      slot.calibration.reset();
      slot.progress = 0;
    }
    if (calibrated() && (hard || time - missingSince >= DUAL_TIMING.loss)) {
      needsReset = true;
      fault(reason);
    }
  }

  function tick(time) {
    const gap = calibrated() ? DUAL_TIMING.gap : DUAL_TIMING.calibrationGap;
    if (lastValidSample !== null && time - lastValidSample >= gap) {
      invalid(time, 'Camera frames stopped or arrived too late.');
    }
  }

  function sample(poses, aspect, mirror, time, captureAge = 0) {
    if (needsReset || !Number.isFinite(time) || (lastSample !== null && time <= lastSample)) return null;
    tick(time);
    if (needsReset) return null;
    lastSample = time;
    if (fighting && captureAge >= DUAL_TIMING.gap) {
      invalid(time, 'Camera processing is too slow for live controls.');
      return null;
    }
    lastValidSample = time;
    const { readings, unsafe } = inspectPoses(poses, aspect, mirror, slots);
    if (unsafe && calibrated()) {
      invalid(time, 'Players crossed, overlapped, or changed positions.', true);
      return null;
    }
    if (!calibrated()) {
      visible = readings.map(Boolean);
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i], body = readings[i]?.body;
        if (slot.baseline) continue;
        const neutral = !unsafe && body && relaxedArms(body) && calibrationSample(body);
        if (!neutral) {
          slot.calibration.reset();
          slot.progress = 0;
          continue;
        }
        const result = slot.calibration.observe(neutral, time);
        slot.progress = result.baseline ? 100 : Math.min(99, Math.round(result.progress));
        if (result.baseline) {
          slot.baseline = { ...result.baseline, hipY: body.hc.y, torso: body.torso };
          slot.lastBody = body;
        }
      }
      if (calibrated() && readings.every(Boolean)) lastPair = time;
      if (missingSince !== null) missingSince = null;
      reason = unsafe ? 'Keep players on separate sides of the preview.' : '';
      return readings;
    }
    if (!readings.every(Boolean)) {
      invalid(time);
      return null;
    }
    if (missingSince !== null && time - missingSince >= DUAL_TIMING.loss) {
      invalid(time, 'Tracking was interrupted.');
      return null;
    }
    missingSince = null;
    reason = '';
    lastPair = time;
    visible = [true, true];
    const gestures = readings.map(({ body }, i) => {
      const slot = slots[i];
      slot.lastBody = body;
      // A lit arm pose takes priority over a shoulder lean made during that pose.
      const arms = classify(body, slot.baseline, 50, slot.tracker.active, false);
      if (arms === 'cast' && Math.max(body.l.wr.y, body.r.wr.y) < body.sc.y + body.torso * .20) return 'uncertain';
      if (arms !== 'neutral') return arms;
      const movement = classify(body, slot.baseline, 50, slot.tracker.active);
      return movement === 'neutral' && !relaxedArms(body) ? 'uncertain' : movement;
    });
    if (!fighting || !armed) {
      if (gestures.every(gesture => gesture === 'neutral')) {
        neutralSince ??= time;
        if (!armed && time - neutralSince >= DUAL_TIMING.neutral) {
          armed = true;
          for (const slot of slots) slot.tracker.reset(true);
        }
      } else if (neutralSince !== null || armed) disarm();
      slots.forEach((slot, i) => { slot.gesture = gestures[i]; });
      return readings;
    }

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i], gesture = gestures[i];
      slot.gesture = gesture;
      const accepted = slot.tracker.observe(gesture, time);
      if (gesture === 'cast') slot.castSince ??= time;
      else slot.castSince = null;
      const cast = accepted === 'cast' && time - slot.castSince >= DUAL_TIMING.castDwell;
      send(slot.id, 'cast', cast, DUAL_SOURCE);
      send(slot.id, 'shield', accepted === 'block', DUAL_SOURCE);
      if (MOVE_OR_SPECIAL.includes(accepted)) {
        send(slot.id, accepted, true, DUAL_SOURCE);
        send(slot.id, accepted, false, DUAL_SOURCE);
      }
    }
    return readings;
  }

  return {
    sample, reset, tick, invalid, setFighting,
    get calibrated() { return calibrated(); },
    get ready() { return armed && !needsReset; },
    get needsReset() { return needsReset; },
    get reason() { return reason; },
    get status() { return slots.map(({ id, progress, gesture }, i) => ({ id, progress, gesture, visible: visible[i] })); }
  };
}
