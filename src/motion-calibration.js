import { clamp } from './shared.js';

export const ARMS = ['left', 'right'];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function limbDistance(a, b) {
  if (!a || !b) return 0;
  const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return Number.isFinite(length) ? length : 0;
}

export function createMovementCalibration() {
  const reach = ARMS.map(() => new Float32Array(64));
  let baseline, anchor, sums, count, started, reachStart, reachCount;
  reset();

  function resetPending() {
    anchor = null;
    count = 0;
    sums = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  function reset() {
    baseline = null;
    reachStart = null;
    reachCount = 0;
    reach.forEach(values => values.fill(0));
    resetPending();
  }

  function observe(frame, world, relaxed, minimum) {
    if (baseline) return 100;
    const j = frame.joints;
    if (!relaxed || frame.gap || Object.values(j).some(point => point.confidence < minimum)) {
      resetPending();
      return 0;
    }
    const center = j.torso.position;
    const shoulderWidth = distance(j.leftShoulder.position, j.rightShoulder.position);
    const hipCenter = { x: (j.leftHip.position.x + j.rightHip.position.x) / 2, y: (j.leftHip.position.y + j.rightHip.position.y) / 2 };
    const torso = distance(center, hipCenter) * 2;
    if (shoulderWidth < .045 || torso < .065) {
      resetPending();
      return 0;
    }
    if (anchor && (distance(anchor, center) > torso * .16 || Math.abs(anchor.width - shoulderWidth) > shoulderWidth * .2)) resetPending();
    if (!anchor) {
      anchor = { x: center.x, y: center.y, width: shoulderWidth };
      started = frame.time;
    }
    sums[0] += shoulderWidth;
    sums[1] += torso;
    ARMS.forEach((side, i) => {
      const [s, e, w] = ['Shoulder', 'Elbow', 'Wrist'].map(part => j[side + part]);
      const screenArm = clamp(distance(s.position, e.position) + distance(e.position, w.position), torso * .58, torso * 1.8);
      sums[i + 2] += screenArm;
      sums[6 + i * 2] += (w.position.x - s.position.x) / screenArm;
      sums[7 + i * 2] += (w.position.y - s.position.y) / screenArm;
      const arm = s.depthConfidence >= minimum && e.depthConfidence >= minimum && w.depthConfidence >= minimum
        ? limbDistance(world?.[11 + i], world?.[13 + i]) + limbDistance(world?.[13 + i], world?.[15 + i]) : 0;
      sums[i + 4] += arm >= .18 && arm <= 1.05 ? arm : 0;
    });
    count++;
    if (count < 8 || frame.time - started < 1450) return Math.min(99, (frame.time - started) / 14.5);
    const average = sums.map(value => value / count);
    baseline = {
      shoulderWidth: average[0], torso: average[1], scale: average.slice(2, 4),
      worldScale: average.slice(4, 6).map(length => length >= .18 ? length : 0), range: [1, 1],
      rest: [{ x: average[6], y: average[7] }, { x: average[8], y: average[9] }]
    };
    return 100;
  }

  function beginReach(time) {
    if (!baseline) return false;
    reachStart = time;
    reachCount = 0;
    return true;
  }

  function updateReach(frame, minimum) {
    if (reachStart === null) return null;
    if (frame.time - reachStart >= 3500) {
      const count = Math.min(reachCount, reach[0].length);
      // One brief tracking spike should not set a player's movement range.
      if (count >= 8) baseline.range = reach.map(values => {
        const sorted = values.slice(0, count).sort();
        return clamp((sorted[Math.floor((count - 1) * .87)] || .65) / .70, .65, 1.2);
      });
      reachStart = null;
      return 100;
    }
    const j = frame.joints;
    if (Object.values(j).every(point => point.confidence >= minimum)) {
      ARMS.forEach((side, i) => {
        const p = j[side + 'Wrist'].position, shoulder = j[side + 'Shoulder'].position;
        // Use only the lift and lateral reach, not the long arm at rest.
        reach[i][reachCount % reach[i].length] = Math.hypot(p.x - shoulder.x, Math.max(0, p.y - shoulder.y)) / baseline.scale[i];
      });
      reachCount++;
    }
    return clamp((frame.time - reachStart) / 35, 0, 99);
  }

  return { reset, resetPending, observe, beginReach, updateReach,
    cancelReach() { reachStart = null; reachCount = 0; }, get baseline() { return baseline; } };
}
