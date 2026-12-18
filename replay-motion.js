// node replay-motion.js [scenario] [fps] [speed|step]
import { replay, scenarios } from './tests/fixtures/motion-replay.js';
import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline/promises';

const [scenario, hz = '30', speed] = process.argv.slice(2);
const fps = Number(hz);
if (![15,24,30,60].includes(fps) || (scenario && !Object.hasOwn(scenarios, scenario))
  || (speed && speed !== 'step' && !(Number(speed) > 0))) throw Error('Expected scenario, 15/24/30/60 and optional positive speed or step');
const expected = { cast:'cast', block:'block', special:'special', blend:'confirm', transition:'special',
  idle:'', partial:'', jitter:'cast', recovery:'', repeat:'special,special', steps:'' };
const keys = scenario ? [scenario] : Object.keys(scenarios);
const reader = speed === 'step' ? createInterface({ input: process.stdin, output: process.stdout }) : null;
try {
  for (const key of keys) {
    const actions = [], lanes = [];
    let previous, start, latency;
    for (const frame of replay(key, { fps })) {
      if (reader) await reader.question('Next frame [enter] ');
      else if (speed) await delay(1000 / fps / Number(speed));
      if (scenario) console.log(frame);
      if (frame.kind !== 'neutral') start ??= frame.time;
      if (frame.lane !== null && lanes.at(-1) !== frame.lane) lanes.push(frame.lane);
      const action = frame.accepted;
      if (action && action !== 'neutral' && action !== previous) {
        actions.push(action);
        latency ??= Math.round(frame.time - start);
      }
      previous = action;
    }
    const pass = actions.join() === expected[key] && (key !== 'steps' || lanes.join() === '1,0,1,2');
    console.log({ key, fps, expected: expected[key], actual: actions.join(), lanes, latency, pass });
    if (!pass) process.exitCode = 1;
  }
} finally { reader?.close(); }
