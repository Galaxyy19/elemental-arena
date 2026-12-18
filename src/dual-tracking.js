import { features, classify, classifyLean, calibrationSample, createCalibration, createGestureTracker, visible as seen } from './gestures.js';
import { PLAYER_IDS } from './versus-rules.js';

export const DUAL_SOURCE = 'dual-motion';
export const DUAL_TIMING = Object.freeze({ gap: 250, loss: 500, calibrationGap: 800, neutral: 130, castDwell: 100, shieldGrace: 300 });
// Two bodies at a distance jitter more than one close player, so calibration tolerates more drift.
export const DUAL_CALIBRATION_TOLERANCE = .3;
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

// Why a zone has no usable player, for on-screen guidance (most actionable first).
export const DUAL_HINTS = Object.freeze({
  missing: 'not detected. Stand in your half of the preview, upper body and hips in view.',
  hips: 'step back until your hips are in view.',
  middle: 'move further toward your side, out of the middle.',
  crowded: 'only one person per side.',
  reach: 'take a step outward. Your arms cross into the middle.',
  arms: 'keep both arms in view.',
  relax: 'lower both arms and stand still.',
  hold: 'hold still…',
  away: 'out of view. Step back into your half to use camera controls.',
  ready: 'ready.'
});

const zoneOf = x => DUAL_ZONES.findIndex(zone => inRange(x, zone.min, zone.max));

// Player identity is a calibrated home slot. Array order carries no identity.
// Reject ambiguous geometry instead of assigning a body through a crossing.
// `unsafeZones` names the zones involved so calibration can keep the other side going.
function inspectPoses(poses, aspect, mirror, slots) {
  const readings = [null, null], hints = ['missing', 'missing'];
  const unsafeZones = new Set();
  if (!Array.isArray(poses) || !Number.isFinite(aspect) || aspect <= 0) return { readings, hints, unsafeZones, unsafe: false };
  const claimed = [false, false];
  let unsafe = false;
  const flag = (index, hint) => {
    unsafe = true;
    if (index >= 0) { unsafeZones.add(index); hints[index] = hint; }
  };
  for (const pose of poses) {
    const body = features(pose, aspect, mirror);
    if (!body) {
      // Shoulders but no hips: the player is too close to the camera.
      if (seen(pose, 11, .55) && seen(pose, 12, .55)) {
        const x = (mirror ? 1 - (pose[11].x + pose[12].x) / 2 : (pose[11].x + pose[12].x) / 2);
        const index = zoneOf(x);
        if (index >= 0 && hints[index] === 'missing') hints[index] = 'hips';
      }
      continue;
    }
    const x = body.hc.x / aspect;
    const index = zoneOf(x);
    if (index < 0) {
      // In the middle band: guide whichever side it leans toward.
      flag(-1);
      const near = x < .5 ? 0 : 1;
      if (hints[near] === 'missing' || hints[near] === 'hips') hints[near] = 'middle';
      continue;
    }
    if (claimed[index]) { flag(index, 'crowded'); continue; }
    claimed[index] = true;
    const zone = DUAL_ZONES[index], slot = slots[index];
    if (!isContinuous(body, slot.baseline, slot.lastBody, aspect)) { flag(index, 'middle'); continue; }
    if (!inRange(body.ls.x / aspect, zone.reachMin, zone.reachMax)
      || !inRange(body.rs.x / aspect, zone.reachMin, zone.reachMax)) { flag(index, 'reach'); continue; }
    // Crossed arms often hide one wrist or elbow. A calibrated body with one arm hidden
    // still counts only while the visible arm is crossed over the chest (a shield). Any
    // other partial body is tracking loss, exactly as before.
    const partial = !body.l || !body.r;
    if (partial && (!slot.baseline || (!body.l && !body.r)
      || classify(body, slot.baseline, 50, 'neutral', false) !== 'block')) { hints[index] = 'arms'; continue; }
    // Check every visible joint, even if an occluded wrist would otherwise
    // allow a one-arm shield. Never borrow an elbow from the other zone.
    let outside = false;
    for (let j = 13; j <= 16; j++) {
      if (seen(pose, j, .45) && !inRange(mirror ? 1 - pose[j].x : pose[j].x, zone.reachMin, zone.reachMax)) {
        outside = true;
        break;
      }
    }
    if (outside) { hints[index] = 'reach'; continue; }
    hints[index] = 'ready';
    readings[index] = { body, pose };
  }
  return { readings, hints, unsafeZones, unsafe };
}

function relaxedArms(body) {
  return Math.min(body.l.wr.y, body.r.wr.y) > body.sc.y + body.torso * .36;
}

const MOVE_OR_SPECIAL = ['left', 'right', 'special'];

export function createDualTracking({ send, clear, fault }) {
  const slots = PLAYER_IDS.map(id => ({
    id, calibration: createCalibration(DUAL_CALIBRATION_TOLERANCE, { average: true }), tracker: createGestureTracker(), baseline: null,
    lastBody: null, progress: 0, gesture: 'uncertain', castSince: null, hint: 'missing',
    armed: false, neutralSince: null, shieldAt: -Infinity
  }));
  // One player at a time (for practice or testing alone): each side calibrates, arms and
  // sends actions on its own, and an empty side never pauses the duel. Ambiguity on a side
  // still releases that side's camera actions until its player is neutral again.
  let independent = false;
  let lastSample = null, lastPair = null, lastValidSample = null, missingSince = null, neutralSince = null;
  let fighting = false, armed = false, needsReset = false, visible = [false, false], reason = '';
  const calibrated = () => slots.every(slot => slot.baseline);

  const hasCalibration = () => independent ? slots.some(slot => slot.baseline) : calibrated();

  function disarm() {
    clear(DUAL_SOURCE);
    armed = false;
    neutralSince = null;
    for (const slot of slots) {
      slot.tracker.reset();
      slot.gesture = 'uncertain';
      slot.castSince = null;
      slot.armed = false;
      slot.neutralSince = null;
      slot.shieldAt = -Infinity;
    }
  }

  // Release one player's held camera actions without touching the other player.
  function release(slot) {
    if (slot.armed || slot.castSince !== null) {
      send(slot.id, 'cast', false, DUAL_SOURCE);
      send(slot.id, 'shield', false, DUAL_SOURCE);
    }
    slot.tracker.reset();
    slot.armed = false;
    slot.neutralSince = null;
    slot.castSince = null;
    slot.shieldAt = -Infinity;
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
    if (!fighting) {
      disarm();
    } else {
      // Keep only the neutral stance earned before the round/resume.
      for (const slot of slots) slot.tracker.reset(independent ? slot.armed : armed);
    }
  }

  function setIndependent(value) {
    if (Boolean(value) === independent) return;
    independent = Boolean(value);
    reset();
  }

  function invalid(time, message = 'Keep both players and their arms within their own zones.', hard = false) {
    if (needsReset) return;
    if (independent) {
      // Stale or slow frames release every camera action, but never pause the duel.
      for (const slot of slots) if (!slot.baseline) {
        slot.calibration.reset();
        slot.progress = 0;
      }
      disarm();
      visible = [false, false];
      reason = message;
      return;
    }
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
    const gap = hasCalibration() ? DUAL_TIMING.gap : DUAL_TIMING.calibrationGap;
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
    const { readings, hints, unsafeZones, unsafe } = inspectPoses(poses, aspect, mirror, slots);
    if (independent) return sampleIndependent(readings, hints, unsafeZones, aspect, time);
    if (unsafe && calibrated()) {
      invalid(time, 'Players crossed, overlapped, or changed positions.', true);
      return null;
    }
    if (!calibrated()) {
      visible = readings.map(Boolean);
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (slot.baseline) { slot.hint = 'ready'; continue; }
        // Only a problem on this player's own side restarts their calibration.
        calibrateSlot(slot, i, readings[i]?.body, hints, unsafeZones, time);
      }
      if (calibrated() && readings.every(Boolean)) lastPair = time;
      if (missingSince !== null) missingSince = null;
      reason = unsafe ? 'Keep players on separate sides of the preview.' : '';
      // One person on each side is needed for two pose slots; a portrait frame is too narrow.
      if (aspect < 1) reason = 'Turn the device sideways so both players fit side by side.';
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
    const gestures = readings.map(({ body }, i) => gestureOf(slots[i], body));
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

    for (let i = 0; i < slots.length; i++) dispatch(slots[i], gestures[i], time);
    return readings;
  }

  function gestureOf(slot, body) {
    slot.lastBody = body;
    // A lit arm pose takes priority over a shoulder lean made during that pose.
    const arms = classify(body, slot.baseline, 50, slot.tracker.active, false);
    if (arms !== 'neutral') return arms;
    const movement = classifyLean(body, slot.baseline, 50, slot.tracker.active);
    return movement === 'neutral' && !relaxedArms(body) ? 'uncertain' : movement;
  }

  function dispatch(slot, gesture, time) {
    slot.gesture = gesture;
    const accepted = slot.tracker.observe(gesture, time);
    if (gesture === 'cast') slot.castSince ??= time;
    else slot.castSince = null;
    // Fractional 30/60 Hz timestamps can subtract to 99.999999999 ms.
    const cast = accepted === 'cast' && time - slot.castSince >= DUAL_TIMING.castDwell - 1e-6;
    send(slot.id, 'cast', cast, DUAL_SOURCE);
    // Hold the shield through brief unclear frames: dropping it would cost energy and
    // a re-raise delay in Versus. Any clear different pose still lowers it at once.
    if (accepted === 'block') slot.shieldAt = time;
    else if (gesture !== 'uncertain' && gesture !== 'block') slot.shieldAt = -Infinity;
    const shield = time - slot.shieldAt <= DUAL_TIMING.shieldGrace;
    send(slot.id, 'shield', shield, DUAL_SOURCE);
    if (MOVE_OR_SPECIAL.includes(accepted)) {
      send(slot.id, accepted, true, DUAL_SOURCE);
      send(slot.id, accepted, false, DUAL_SOURCE);
    }
  }

  function calibrateSlot(slot, i, body, hints, unsafeZones, time) {
    const relaxed = body && relaxedArms(body);
    const neutral = !unsafeZones.has(i) && relaxed && calibrationSample(body);
    slot.hint = neutral ? 'hold' : body ? 'relax' : hints[i];
    if (!neutral) {
      slot.calibration.reset();
      slot.progress = 0;
      return;
    }
    const result = slot.calibration.observe(neutral, time);
    slot.progress = result.baseline ? 100 : Math.min(99, Math.round(result.progress));
    if (result.baseline) {
      slot.baseline = result.baseline;
      slot.lastBody = body;
      slot.hint = 'ready';
    }
  }

  function sampleIndependent(readings, hints, unsafeZones, aspect, time) {
    visible = readings.map(Boolean);
    reason = aspect < 1 ? 'Turn the device sideways so each player fits in their half.' : '';
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i], body = readings[i]?.body;
      if (!slot.baseline) {
        release(slot);
        calibrateSlot(slot, i, body, hints, unsafeZones, time);
        continue;
      }
      // Missing or ambiguous: this side gets no camera input until it is neutral again.
      if (!body || unsafeZones.has(i)) {
        release(slot);
        slot.gesture = 'uncertain';
        slot.hint = body ? hints[i] : 'away';
        continue;
      }
      slot.hint = 'ready';
      const gesture = gestureOf(slot, body);
      if (!fighting || !slot.armed) {
        slot.gesture = gesture;
        if (gesture === 'neutral') {
          slot.neutralSince ??= time;
          if (!slot.armed && time - slot.neutralSince >= DUAL_TIMING.neutral) {
            slot.armed = true;
            slot.tracker.reset(true);
          }
        } else if (slot.neutralSince !== null || slot.armed) release(slot);
        continue;
      }
      dispatch(slot, gesture, time);
    }
    return readings;
  }

  return {
    sample, reset, tick, invalid, setFighting, setIndependent,
    phaseFor(index) { return fighting ? slots[index].tracker.phase : 'armed'; },
    readyFor(index) { return !needsReset && (independent ? slots[index].armed : armed); },
    get independent() { return independent; },
    get calibrated() { return hasCalibration(); },
    get ready() { return (independent ? slots.some(slot => slot.armed) : armed) && !needsReset; },
    get needsReset() { return needsReset; },
    get reason() { return reason; },
    get status() { return slots.map(({ id, progress, gesture, hint }, i) => ({ id, progress, gesture, hint, visible: visible[i] })); }
  };
}
