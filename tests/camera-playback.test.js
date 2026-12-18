import test from 'node:test';
import assert from 'node:assert/strict';
import { playCamera } from '../src/camera-playback.js';

function stalledCamera(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = { active: true };
  const video = {
    readyState: 0, calls: 0,
    play() {
      this.calls++;
      return this.calls === 1 ? new Promise(() => {}) : Promise.resolve();
    }
  };
  return { video, stream, playback: playCamera(video, stream) };
}

test('stalled startup rebinds the same live stream once', async t => {
  const {video, stream, playback} = stalledCamera(t);
  t.mock.timers.tick(2000);
  await playback;
  assert.equal(video.calls, 2);
  assert.equal(video.srcObject, stream);
});

test('a cancelled startup cannot steal a newer camera', async t => {
  const {video, playback} = stalledCamera(t);
  const replacement = { active: true };
  video.srcObject = replacement;
  t.mock.timers.tick(2000);
  await assert.rejects(playback, {name:'AbortError'});
  assert.equal(video.calls, 1);
  assert.equal(video.srcObject, replacement);
});

test('metadata in flight keeps its existing pipeline and the original five second deadline', async t => {
  const {video, playback} = stalledCamera(t);
  video.readyState = 1;
  t.mock.timers.tick(2000);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(3000);
  await assert.rejects(playback, {name:'NotReadableError'});
  assert.equal(video.calls, 1);
});
