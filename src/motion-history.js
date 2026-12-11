export const JOINTS = {
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24, torso: -1
};
const names = Object.keys(JOINTS);
const components = ['x', 'y', 'z'];
const torsoIndices = [11, 12, 23, 24];
export const MAX_POSE_GAP = 190;

function confidence(point, depth = false) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return 0;
  if (depth ? !Number.isFinite(point.z) : point.x < -.05 || point.x > 1.05 || point.y < -.05 || point.y > 1.05) return 0;
  const quality = Math.min(point.visibility ?? 1, point.presence ?? 1);
  return Number.isFinite(quality) ? Math.max(0, Math.min(1, quality)) : 0;
}

const vector = () => ({ x: 0, y: 0, z: 0 });

export function createMotionHistory(capacity = 48) {
  const stride = 14;
  const timestamps = new Float64Array(capacity);
  const ring = new Float32Array(capacity * names.length * stride);
  const joints = Object.fromEntries(names.map(name => [name, {
    position: vector(), velocity: vector(), acceleration: vector(), direction: vector(), confidence: 0, depthConfidence: 0
  }]));
  let cursor = 0, size = 0, previousTime = -Infinity;

  function clear() {
    cursor = size = 0;
    previousTime = -Infinity;
    // Erase numeric samples as well as dropping access to them on a session reset.
    ring.fill(0);
    timestamps.fill(0);
    for (const joint of Object.values(joints)) {
      joint.confidence = joint.depthConfidence = 0;
      for (const axis of components) {
        joint.position[axis] = joint.velocity[axis] = joint.acceleration[axis] = joint.direction[axis] = 0;
      }
    }
  }

  function push({ pose, world, time, aspect = 1, mirror = false }, { smoothing = 42, minimum = .56 } = {}) {
    if (!Number.isFinite(time) || time <= previousTime || !Number.isFinite(aspect) || aspect <= 0) return null;
    const gap = size > 0 && time - previousTime > MAX_POSE_GAP;
    const dt = Math.max(.012, (time - previousTime) / 1000);
    const alpha = smoothing ? 1 - Math.exp(-dt * 1000 / smoothing) : 1;
    const torsoConfidence = Math.min(...torsoIndices.map(index => confidence(pose?.[index])));
    const worldConfidence = Math.min(...torsoIndices.map(index => confidence(world?.[index], true)));
    const torsoPoint = axis => torsoConfidence >= minimum ? torsoIndices.reduce((sum, index) => sum + pose[index][axis], 0) / 4 : 0;
    const torsoZ = worldConfidence >= minimum ? torsoIndices.reduce((sum, index) => sum + world[index].z, 0) / 4 : 0;
    const yawOK = worldConfidence >= minimum && Math.abs(world[11].z - world[12].z)
      <= .55 * Math.hypot(world[11].x - world[12].x, world[11].y - world[12].y);
    timestamps[cursor] = time;
    names.forEach((name, i) => {
      const index = JOINTS[name], joint = joints[name];
      const torso = index < 0;
      const point = pose?.[index];
      const quality = torso ? torsoConfidence : confidence(point);
      const depthQuality = torso ? worldConfidence : Math.min(worldConfidence, confidence(world?.[index], true));
      const oldQuality = joint.confidence, oldDepth = joint.depthConfidence;
      joint.confidence = quality;
      joint.depthConfidence = depthQuality;
      const x = (torso ? torsoPoint('x') : point?.x) ?? 0;
      const y = (torso ? torsoPoint('y') : point?.y) ?? 0;
      const values = [(mirror ? 1 - x : x) * aspect, -y, torso ? -torsoZ : torsoZ - (world?.[index]?.z ?? 0)];
      let offset = (cursor * names.length + i) * stride;
      components.forEach((axis, component) => {
        const depth = axis === 'z';
        const valid = (depth ? Math.min(quality, depthQuality) : quality) >= minimum;
        const continuous = size && !gap && valid && oldQuality >= minimum && (!depth || oldDepth >= minimum);
        const oldPosition = joint.position[axis], oldVelocity = joint.velocity[axis];
        const pos = valid ? (continuous ? oldPosition + (values[component] - oldPosition) * alpha : values[component]) : 0;
        const velocity = continuous ? (pos - oldPosition) / dt : 0;
        const acceleration = continuous ? (velocity - oldVelocity) / dt : 0;
        ring[offset++] = joint.position[axis] = pos;
        ring[offset++] = joint.velocity[axis] = velocity;
        ring[offset++] = joint.acceleration[axis] = acceleration;
      });
      const { x: vx, y: vy, z: vz } = joint.velocity;
      // Screen and world axes have different scales. XY direction is a unit
      // vector in the image plane and depth direction is reported separately.
      const speed = Math.hypot(vx, vy);
      joint.direction.x = speed ? vx / speed : 0;
      joint.direction.y = speed ? vy / speed : 0;
      joint.direction.z = Math.sign(vz);
      ring[offset++] = joint.direction.x;
      ring[offset++] = joint.direction.y;
      ring[offset++] = joint.direction.z;
      ring[offset++] = quality;
      ring[offset] = depthQuality;
    });
    cursor = (cursor + 1) % capacity;
    size = Math.min(size + 1, capacity);
    previousTime = time;
    // The joints view is reused. Use read() to obtain a copy of a past sample.
    return { joints, time, gap, yawOK };
  }

  function read(name, age = 0) {
    const index = names.indexOf(name);
    if (index < 0 || age < 0 || age >= size) return null;
    const slot = (cursor - 1 - age + capacity) % capacity;
    const offset = (slot * names.length + index) * stride;
    const values = ring.slice(offset, offset + stride);
    return { time: timestamps[slot], position: [values[0], values[3], values[6]],
      velocity: [values[1], values[4], values[7]], acceleration: [values[2], values[5], values[8]],
      direction: [values[9], values[10], values[11]], confidence: values[12], depthConfidence: values[13] };
  }

  return { push, read, clear, get size() { return size; } };
}
