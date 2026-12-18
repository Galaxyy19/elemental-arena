import test from 'node:test';
import assert from 'node:assert/strict';
import { replay } from './fixtures/motion-replay.js';
import { dualPose, random } from './fixtures/dual-poses.js';
import { features, createCalibration, calibrationSample, classify } from '../src/gestures.js';
import { createDualTracking } from '../src/dual-tracking.js';

for (const fps of [15,24,30,60]) {
  test('single-player gestures and held-cast edge jitter at ' + fps + ' Hz', () => {
    for (let i = 0; i < 100; i++) {
      const options = {fps, mirror: !!(i%2), right: !!(i%4 < 2), noise: .002, scale: .65 + (i%10)*.08, seed: 43+i};
      const frames = name => [...replay(name, options)];
      const actions = name => frames(name).map(f => f.accepted).filter(a => a && a !== 'neutral');
      for (const name of ['idle','partial','recovery']) assert.deepEqual(actions(name), []);
      assert.deepEqual(actions('transition'), ['special']);
      assert.deepEqual(actions('repeat'), ['special','special']);
      assert.deepEqual(actions('blend'), ['confirm']);
      assert.deepEqual(new Set(frames('steps').map(f => f.lane).filter(l => l !== null)), new Set([0,1,2]));
      for (const action of ['block','cast']) {
        const list = frames(action).filter(f => f.kind === action);
        assert.equal(list[0].accepted, null);
        assert.equal(list[Math.ceil(18 * fps / 1000)].accepted, action);
      }
      for (const frame of frames('jitter')) if (frame.kind === 'edge') assert.equal(frame.accepted,'cast');
    }
  });

  test('simultaneous and staggered combat, reorder and dropped frames at ' + fps + ' Hz', () => {
    const rng = random(75 + fps), events = [], dt = 1000 / fps;
    let t = 0;
    const tracker = createDualTracking({
      send(id, action, down) { if (down) events.push({id,action,t}); },
      clear() {}, fault(reason) { assert.fail(reason); }
    });
    function feed(a,b,count,drop = false) {
      for (let i = 0; i < count; i++) {
        t += dt;
        if (drop && i%7 === 4) continue;
        const poses = [dualPose(.25,a,{scale:.84}),dualPose(.75,b,{scale:1.11})];
        tracker.sample(rng() > .5 ? poses : poses.reverse(), 4/3, false, t);
      }
    }
    feed('neutral','neutral',2*fps);
    tracker.setFighting(true);
    for (const kind of ['cast','special','block','left','right']) {
      feed('neutral','neutral',Math.ceil(fps*.35));
      events.length = 0;
      feed(kind,kind,Math.ceil(fps*.45),true);
      assert.deepEqual(events.slice(0,2).map(e => e.id), ['p1','p2']);
      assert.equal(events[0].t,events[1].t);
      assert.ok(events.every(e => e.action === (kind === 'block' ? 'shield' : kind)));
    }
    feed('neutral','neutral',fps);
    events.length = 0;
    feed('cast','neutral',Math.ceil(fps*.3));
    feed('cast','block',Math.ceil(fps*.4));
    assert.deepEqual(new Set(events.map(e => e.id + e.action)), new Set(['p1cast','p2shield']));
  });
}

test('shield cannot calibrate, sparse samples stay below 100%, vertical drift restarts', () => {
  const read = p => calibrationSample(features(p,4/3,false));
  assert.equal(read(dualPose(.5,'block')),null);
  const cal = createCalibration();
  const stance = read(dualPose(.5));
  for (let i = 0; i < 7; i++) assert.ok(cal.observe(stance, i*300).progress < 100);
  assert.equal(cal.observe(read(dualPose(.5,'neutral',{y:.12})),2100).progress,0);
  assert.equal(cal.observe(stance,2200).progress,0);
  assert.equal(cal.observe({...stance,torso:.2},2300).progress,0);
  assert.equal(features(dualPose(.5),Infinity,false),null);
  const seated = dualPose(.5);
  seated[23].y = seated[24].y = .54;
  assert.ok(read(seated));
});

test('release margin never initiates a cast and invalid confidence cannot complete one', () => {
  const pose = dualPose(.5,'cast'), base = calibrationSample(features(dualPose(.5),1,false));
  pose[15].x = .62;
  assert.equal(classify(features(pose,1,false),base), 'uncertain');
  assert.equal(classify(features(pose,1,false),base,50,'cast'), 'cast');
  pose[15].visibility = .1;
  assert.equal(classify(features(pose,1,false),base,50,'cast'), 'uncertain');
});
