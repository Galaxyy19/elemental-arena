import { clamp } from './shared.js';
import { createMotionHistory } from './motion-history.js';
import { ARMS, createMovementCalibration } from './motion-calibration.js';

export const DRILLS = {
  all: { name: 'All drills', cue: 'Return to a relaxed stance between gestures. Try one movement at a time.' },
  punch: { name: 'Forward thrust', cue: 'Bring one hand near your chest, then press it gently toward the camera. Keep your feet planted.' },
  sweep: { name: 'Horizontal sweep', cue: 'Sweep one hand to the side at chest height, then relax.' },
  rise: { name: 'Upward sweep', cue: 'Sweep one hand upward from a relaxed position. A short lift is enough.' },
  slam: { name: 'Downward slam', cue: 'Raise one hand slowly, then lower it in a short, controlled stroke.' },
  alternate: { name: 'Alternating strikes', cue: 'Make two short sideways strokes, first with one hand and then the other.' },
  charge: { name: 'Charge and release', cue: 'Hold both hands near your chest, then gently move them outward together.' }
};

// The rule decides what each phase means. The machine owns expiry, cancellation
// and cooldown, so new drills can plug into it without touching combat input.
export function createMovementMachine({ begin, advance, timeout, cooldown = 260 }) {
  let context, started = 0, until = 0;
  function reset() { context = undefined; started = until = 0; }
  function observe(input, time, armed = true) {
    if (time < until) return { phase: 'cooldown' };
    if (!context) {
      context = armed ? begin(input) : undefined;
      if (!context) return { phase: 'ready' };
      started = time;
      return { phase: 'started', progress: 0 };
    }
    const elapsed = time - started;
    const sample = elapsed > timeout(context) ? { cancel: true } : advance(context, input, elapsed);
    if (sample.result || sample.cancel) {
      context = undefined;
      until = time + (sample.result ? cooldown : 100);
      return { ...sample, phase: sample.result ? 'complete' : 'cancelled' };
    }
    return { ...sample, phase: 'progressing' };
  }
  return { observe, reset, get active() { return Boolean(context); } };
}

const STROKES = {
  sweep: { axis: 'x', distance: .41, speed: .77, min: 82, max: 680 },
  rise: { axis: 'y', sign: 1, distance: .35, speed: .72, min: 82, max: 720 },
  slam: { axis: 'y', sign: -1, distance: .38, speed: .81, min: 82, max: 690 },
  punch: { axis: 'z', sign: 1, distance: .25, speed: .76, min: 82, max: 640 }
};
const axes = ['x', 'y', 'z'];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ALTERNATE_WINDOW = 790;

function jointDot(s, e, w) {
  if (!s || !e || !w) return 0;
  const a = [e.x - s.x, e.y - s.y, e.z - s.z];
  const b = [w.x - e.x, w.y - e.y, w.z - e.z];
  return (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.max(.00001, Math.hypot(...a) * Math.hypot(...b));
}

function readArms(frame, baseline, world, minimum) {
  const j = frame.joints;
  return ARMS.map((side, i) => {
    const shoulder = j[side + 'Shoulder'], elbow = j[side + 'Elbow'], wrist = j[side + 'Wrist'];
    const scale = baseline.scale[i], worldScale = baseline.worldScale[i];
    const depth = Boolean(frame.yawOK && worldScale && [shoulder, elbow, wrist].every(p => p.depthConfidence >= minimum));
    const point = {}, velocity = {};
    for (const axis of axes) {
      const divisor = axis === 'z' ? worldScale : scale;
      point[axis] = axis === 'z' && !depth ? 0 : (wrist.position[axis] - shoulder.position[axis]) / divisor;
      velocity[axis] = axis === 'z' && !depth ? 0 : (wrist.velocity[axis] - shoulder.velocity[axis]) / divisor;
    }
    return { point, velocity, depth, scale, side: Math.sign(shoulder.position.x - j.torso.position.x) || 1,
      elbowDepth: depth ? (wrist.position.z - elbow.position.z) / worldScale : 0,
      straight: depth ? jointDot(world[11 + i], world[13 + i], world[15 + i]) : 0 };
  });
}

function makeStroke(specs) {
  return createMovementMachine({
    begin({ arm, previous, torso, factor, drill }) {
      if (!previous) return null;
      for (const [id, method] of Object.entries(specs)) {
        if (drill !== 'all' && drill !== id && !(drill === 'alternate' && id === 'sweep')) continue;
        const axis = method.axis, speed = arm.velocity[axis];
        const sign = method.sign ?? Math.sign(speed);
        if (sign * speed < method.speed * factor) continue;
        if (Math.abs(speed) < Math.max(...axes.filter(other => other !== axis).map(other => Math.abs(arm.velocity[other]))) * 1.24) continue;
        if (id === 'slam' && previous.point.y < .23) continue;
        if (id === 'punch' && (!arm.depth || !previous.depth || previous.point.z > .58)) continue;
        return { id, method, axis, sign, origin: previous.point, torso, depth: previous.depth, goal: method.distance * factor, peak: 0 };
      }
      return null;
    },
    advance(context, { arm, torso }, elapsed) {
      const { axis, id, method, origin, sign, goal, peak } = context;
      const travel = (arm.point[axis] - origin[axis]) * sign;
      const offAxis = Math.max(...axes.filter(other => other !== axis && (other !== 'z' || (context.depth && arm.depth)))
        .map(other => Math.abs(arm.point[other] - origin[other])));
      if ((axis === 'z' && !arm.depth) || travel < -.075 || peak - travel > .14 || distance(torso, context.torso) > arm.scale * .35) return { cancel: true };
      context.peak = Math.max(peak, travel);
      const progress = clamp(travel / goal, 0, 1);
      if (travel >= goal && elapsed >= method.min) {
        if (offAxis > travel * .77 || (id === 'slam' && arm.point.y > .14)) return { cancel: true };
        if (id === 'rise' && arm.point.y < -.08) return { progress: .92 };
        if (id === 'punch' && (arm.elbowDepth < .10 || arm.straight < .46)) return { progress: .92 };
        return { result: id, progress: 1, score: travel / goal - offAxis / travel };
      }
      return { progress };
    },
    timeout: context => context.method.max
  });
}

const prepared = ({ point }) => Math.abs(point.x) < .43 && point.y < -.055 && point.y > -.40;

function makeCharge() {
  return createMovementMachine({
    begin({ arms, torso }) {
      return arms.every(arm => prepared(arm) && Math.hypot(arm.velocity.x, arm.velocity.y) < .42)
        ? { origins: arms.map(arm => arm.point.x), torso, held: false } : null;
    },
    advance(context, { arms, torso, factor }, elapsed) {
      if (distance(torso, context.torso) > arms[0].scale * .35) return { cancel: true };
      if (!context.held) {
        if (!arms.every(prepared)) return { cancel: true };
        context.held = elapsed >= 430;
        return { progress: Math.min(.64, elapsed / 670), cue: context.held ? 'Release both hands outward' : 'Hold at your chest' };
      }
      if (arms.some(arm => Math.abs(arm.point.y) > .54)) return { cancel: true };
      const spread = Math.min(...arms.map((arm, i) => (arm.point.x - context.origins[i]) * arm.side));
      if (spread >= .25 * factor) return { result: 'charge', progress: 1 };
      return { progress: clamp(.64 + spread, .64, .98), cue: 'Release both hands outward' };
    },
    timeout: () => 1950,
    cooldown: 440
  });
}

export function createMotionEngine({ strokes = STROKES, cooldown = 320 } = {}) {
  const history = createMotionHistory(), calibration = createMovementCalibration();
  const hands = ARMS.map(() => makeStroke(strokes));
  const charge = makeCharge();
  let previousArms, neutralSince, armed, pending, lastTime = -Infinity, capturing = false, cooldownUntil = 0;

  function interrupt() {
    hands.forEach(machine => machine.reset());
    charge.reset();
    pending = previousArms = neutralSince = undefined;
    armed = false;
    if (capturing) calibration.cancelReach();
    capturing = false;
  }

  function reset() {
    interrupt();
    history.clear();
    calibration.reset();
    lastTime = -Infinity;
    cooldownUntil = 0;
  }

  function complete(id, time, quality, depth) {
    interrupt();
    cooldownUntil = time + cooldown;
    return { phase: 'complete', progress: 1, event: { id, time, confidence: quality }, confidence: quality, depth };
  }

  function observe(input, { drill = 'all', sensitivity = 50, smoothing = 42 } = {}) {
    const { time, world, relaxed } = input;
    if (!Number.isFinite(time) || time <= lastTime) return null;
    lastTime = time;
    const active = hands.some(hand => hand.active) || charge.active || pending;
    const minimum = active ? .52 : .59;
    // Apply a fixed confidence floor to kinematics. The recognizer uses a
    // higher entry threshold and the lower floor only for a live movement.
    const frame = history.push(input, { minimum: .52, smoothing });
    if (!frame) return null;
    const quality = Math.min(...Object.values(frame.joints).map(joint => joint.confidence));
    if (frame.gap || quality < minimum) {
      interrupt();
      calibration.resetPending();
      return { phase: 'lost', confidence: quality, depth: false };
    }
    if (!calibration.baseline) {
      const progress = calibration.observe(frame, world, relaxed, minimum);
      return { phase: 'calibrating', progress: progress / 100, confidence: quality, depth: false };
    }
    if (capturing) {
      const progress = calibration.updateReach(frame, minimum);
      capturing = progress < 100;
      return { phase: capturing ? 'range' : 'rearm', progress: progress / 100, confidence: quality, depth: false };
    }
    const base = calibration.baseline;
    const arms = readArms(frame, base, world, minimum), depth = arms.some(arm => arm.depth);
    if (time < cooldownUntil) return { phase: 'cooldown', confidence: quality, depth };
    const still = arms.every(arm => Math.hypot(arm.velocity.x, arm.velocity.y, arm.velocity.z) < .48);
    if (!armed) {
      if (relaxed && still && arms.every((arm, i) => distance(arm.point, base.rest[i]) < .29)) neutralSince ??= time;
      else neutralSince = undefined;
      if (neutralSince !== undefined && time - neutralSince >= 160) armed = true;
    }
    const previous = previousArms;
    previousArms = arms;
    if (!armed) return { phase: 'rearm', confidence: quality, depth };
    const torso = { ...frame.joints.torso.position };
    const factor = 1 + (50 - sensitivity) * .006;

    if (drill === 'all' || drill === 'charge') {
      const state = charge.observe({ arms, torso, factor }, time, !hands.some(hand => hand.active) && !pending);
      if (state.result) return complete(state.result, time, quality, depth);
      if (charge.active || drill === 'charge') return { ...state, confidence: quality, depth };
    }

    const results = hands.map((machine, i) => machine.observe({
      arm: arms[i], previous: previous?.[i], torso, drill, factor: factor * base.range[i]
    }, time));
    const completed = results.map((result, hand) => ({ ...result, hand })).filter(result => result.result);
    if (completed.length > 1 && Math.abs(completed[0].score - completed[1].score) < .20) {
      interrupt();
      return { phase: 'conflict', confidence: quality, depth };
    }
    completed.sort((a, b) => b.score - a.score);
    const hit = completed[0];
    if (hit && completed.length === 1) {
      const axis = strokes[hit.result].axis;
      const opposite = arms[1 - hit.hand].velocity;
      const synchronized = Math.abs(opposite[axis]) >= Math.max(.48, Math.abs(arms[hit.hand].velocity[axis]) * .63)
        && axes.every(other => Math.abs(opposite[axis]) >= Math.abs(opposite[other]));
      if ((results[1 - hit.hand].progress ?? 0) >= .66 || synchronized) {
        interrupt();
        return { phase: 'conflict', confidence: quality, depth };
      }
    }
    if (hit?.result === 'sweep' && (drill === 'all' || drill === 'alternate')) {
      if (pending && pending.hand !== hit.hand && time - pending.time >= 115 && time - pending.time <= ALTERNATE_WINDOW) {
        return complete('alternate', time, Math.min(quality, pending.confidence), depth);
      }
      if (!pending) pending = { hand: hit.hand, time, confidence: quality };
    } else if (hit && !pending) return complete(hit.result, time, quality, depth);
    if (pending && time - pending.time > ALTERNATE_WINDOW) {
      if (drill === 'all') return complete('sweep', time, Math.min(quality, pending.confidence), depth);
      interrupt();
      return { phase: 'cancelled', confidence: quality, depth };
    }
    if (pending) return { phase: 'progressing', progress: .5, cue: 'Now sweep with the other hand', confidence: quality, depth };
    const priority = state => state.progress ?? (state.phase === 'cancelled' ? 0 : -1);
    const best = results.reduce((a, b) => priority(a) >= priority(b) ? a : b);
    return { ...best, confidence: quality, depth };
  }

  function beginRange(time) {
    interrupt();
    capturing = calibration.beginReach(time);
    return capturing;
  }

  return { observe, reset, interrupt, beginRange, history, get baseline() { return calibration.baseline; } };
}
