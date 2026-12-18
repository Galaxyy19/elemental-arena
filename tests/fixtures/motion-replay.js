// Synthetic inputs only. Time is the detector timestamp, independent of playback speed.
import { dualPose, random } from './dual-poses.js';
import { calibrationSample, features, classify, createGestureTracker, cameraLane, cameraLaneBounds,
  createCameraLaneTracker } from '../../src/gestures.js';

export const scenarios = {
  cast: [['cast', 350]], block: [['block', 350]], special: [['special', 420]],
  blend: [['confirm', 950]], transition: [['special-start', 180], ['special', 400]],
  idle: [['neutral', 600]], partial: [['partial', 400]],
  jitter: [['cast', 180], ['edge', 400]], recovery: [['missing', 220], ['cast', 400]],
  repeat: [['special', 500], ['neutral', 300], ['special', 450]],
  steps: [['step-left', 300], ['neutral', 300], ['step-right', 300]]
};

export function* sequence(name, { fps = 30, seed = 127, mirror = false, scale = 1, right = false, noise = 0 } = {}) {
  const rng = random(seed);
  let i = 0;
  for (const [kind, ms] of [['neutral', 300], ...scenarios[name]]) {
    for (let n = 0; n < Math.ceil(ms * fps / 1000); n++, i++) {
      const x = .5 + (kind === 'step-left' ? -.1 : kind === 'step-right' ? .1 : 0);
      const pose = dualPose(x, kind === 'edge' ? 'cast' : kind);
      if (kind === 'edge') pose[15].x = .56 + .12 * (n % 2 ? .545 : .515);
      if (kind === 'confirm') pose[15].y = pose[16].y = .12;
      if (right) for (const j of [11, 13, 15, 23]) {
        [pose[j], pose[j+1]] = [pose[j+1], pose[j]];
        for (const k of [j,j+1]) pose[k].x = 2*x - pose[k].x;
      }
      for (const p of pose) if (p) {
        p.x = x + (p.x - x) * scale + noise * (rng() - .5);
        p.y = .5 + (p.y - .5) * scale + noise * (rng() - .5);
        if (mirror) p.x = 1 - p.x;
      }
      yield { pose: kind === 'missing' ? null : pose, time: i * 1000 / fps, kind, mirror };
    }
  }
}

// Combat primitives, with a known neutral baseline. No detector, DOM or game actions.
export function* replay(name, options = {}) {
  const tracker = createGestureTracker(), lanes = createCameraLaneTracker();
  let baseline;
  for (const frame of sequence(name, options)) {
    const { time, mirror, pose, kind } = frame;
    const body = features(pose, 4 / 3, mirror);
    baseline ??= calibrationSample(body);
    if (!body) { tracker.reset(); lanes.interrupt(); }
    const gesture = classify(body, baseline, 50, tracker.active, false);
    const accepted = tracker.observe(gesture, time);
    lanes.observe(cameraLane(body, baseline, 4 / 3, cameraLaneBounds(baseline, 4 / 3), lanes.lane), time);
    yield { time, kind, gesture, accepted, lane: lanes.lane };
  }
}
