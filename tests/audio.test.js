import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameAudio } from '../src/audio.js';
import { SOUND_DEFAULTS, normalizeSoundSettings, readSoundSettings, saveSoundSettings } from '../src/sound-settings.js';

// A minimal Web Audio stand-in that records what each sound schedules and checks that every
// automation value is valid (exponential ramps must stay above zero).
function fakeAudio() {
  const log = { contexts: 0, sources: [], panners: [], gains: [], errors: [] };
  class Param {
    constructor(value = 0) { this.value = value; this.events = []; }
    check(name, value, time) {
      if (!Number.isFinite(value) || !Number.isFinite(time)) log.errors.push(`${name}(${value}, ${time})`);
    }
    setValueAtTime(v, t) { this.check('set', v, t); this.events.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.check('linear', v, t); this.events.push(['linear', v, t]); }
    exponentialRampToValueAtTime(v, t) {
      this.check('exp', v, t);
      if (v <= 0) log.errors.push(`exponential ramp to ${v}`);
      this.events.push(['exp', v, t]);
    }
    setTargetAtTime(v, t, c) { this.check('target', v, t); this.events.push(['target', v, t, c]); }
    cancelScheduledValues() {}
  }
  class Node {
    constructor() { this.outputs = []; }
    connect(node) { this.outputs.push(node); return node; }
    disconnect() { this.outputs = []; }
  }
  class Source extends Node {
    constructor(kind) { super(); this.kind = kind; this.frequency = new Param(440); this.detune = new Param(); }
    start(at = 0) { if (!Number.isFinite(at)) log.errors.push('start'); this.at = at; log.sources.push(this); }
    stop(at = 0) { if (!(at >= (this.at ?? 0))) log.errors.push('stop before start'); }
  }
  class Context {
    constructor() { log.contexts++; this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = new Node(); }
    resume() { return Promise.resolve(); }
    createGain() { const node = new Node(); node.gain = new Param(1); log.gains.push(node); return node; }
    createOscillator() { const node = new Source('oscillator'); node.type = 'sine'; return node; }
    createBufferSource() { return new Source('noise'); }
    createBiquadFilter() { const node = new Node(); node.frequency = new Param(350); node.Q = new Param(1); return node; }
    createWaveShaper() { return new Node(); }
    createDynamicsCompressor() {
      const node = new Node();
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) node[key] = new Param();
      return node;
    }
    createStereoPanner() { const node = new Node(); node.pan = new Param(); log.panners.push(node); return node; }
    createBuffer(channels, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
  }
  return { Context, log };
}

function setup(options = {}) {
  const { Context, log } = fakeAudio();
  let now = 0;
  const audio = createGameAudio({ AudioContext: Context, random: () => .5, clock: () => now, ...options });
  return { audio, log, advance: seconds => { now += seconds; } };
}

const EVERY_SOUND = audio => {
  for (const element of ['fire', 'water', 'earth', 'lightning']) {
    for (const cue of ['cast', 'impact', 'special', 'spirit']) audio.spell([element], cue, { lane: 0 });
  }
  audio.spell(['fire', 'water'], 'blend', { lane: 2 });
  audio.hit({ lane: 1 });
  audio.block({ lane: 1 });
  audio.perfect({ lane: 1 });
  audio.dodge({ from: 0, to: 2 });
  audio.shieldBreak({ lane: 1 });
  for (const type of ['caster', 'charger', 'heavy', 'guardian', 'colossus']) audio.kill(type, { lane: 1 });
  audio.specialReady();
  audio.heartbeat();
  audio.combo(20);
  audio.cheer();
  audio.tone(550, .18);
  audio.victory();
  audio.setMusic(.5);
  audio.opening()?.();
};

test('nothing is created or played while sound is off', () => {
  const { audio, log } = setup();
  EVERY_SOUND(audio);
  assert.equal(log.contexts, 0);
  assert.equal(log.sources.length, 0);
});

test('every sound schedules valid audio when sound is on', () => {
  const { audio, log, advance } = setup();
  audio.setEnabled(true);
  const original = Math.random;
  // Sound variation has its own generator, so seeded game runs are unaffected by sound.
  Math.random = () => { throw new Error('audio used Math.random'); };
  try {
    for (const sound of [EVERY_SOUND]) { sound(audio); advance(5); }
  } finally {
    Math.random = original;
  }
  assert.equal(log.contexts, 1);
  assert.ok(log.sources.length > 150, log.sources.length);
  assert.deepEqual(log.errors, []);
});

test('each element has its own signature', () => {
  const signatures = {};
  for (const element of ['fire', 'water', 'earth', 'lightning']) {
    const { audio, log } = setup();
    audio.setEnabled(true);
    audio.spell([element], 'cast');
    signatures[element] = log.sources.map(source => source.kind === 'noise' ? 'noise' : source.type).join(',');
  }
  assert.equal(new Set(Object.values(signatures)).size, 4, JSON.stringify(signatures));
  assert.match(signatures.fire, /sawtooth/);
  assert.match(signatures.lightning, /square/);
});

test('sounds are panned to their lane and dodges travel between lanes', () => {
  const { audio, log } = setup();
  audio.setEnabled(true);
  audio.spell(['fire'], 'cast', { lane: 0 });
  audio.spell(['water'], 'cast', { lane: 1 });
  audio.spell(['earth'], 'cast', { lane: 2 });
  assert.deepEqual(log.panners.map(node => node.pan.value), [-.45, 0, .45]);
  audio.dodge({ from: 2, to: 0 });
  const dodge = log.panners.at(-1).pan;
  assert.equal(dodge.value, .45);
  assert.deepEqual(dodge.events.at(-1).slice(0, 2), ['linear', -.45]);
});

test('voice limits cap repeats and busy mixes, but player feedback always plays', () => {
  const { audio, log, advance } = setup();
  audio.setEnabled(true);
  const voices = () => log.panners.length;
  audio.spell(['fire'], 'impact');
  audio.spell(['fire'], 'impact');
  assert.equal(voices(), 1, 'the same sound does not restart within a few milliseconds');
  // Eight more within one impact's length (0.36 s): only five may overlap.
  for (let i = 0; i < 8; i++) {
    advance(.045);
    audio.spell(['fire'], 'impact');
  }
  assert.equal(voices(), 5, 'at most five impacts at once');
  advance(1);
  audio.spell(['fire'], 'impact');
  assert.equal(voices(), 6, 'room again once they end');

  // Fill the mix to its 24-voice limit with many kinds of sound.
  const fill = setup();
  fill.audio.setEnabled(true);
  const kinds = [['cast', 4], ['impact', 5], ['special', 3], ['blend', 2], ['spirit', 2], ['kill', 3], ['combo', 1], ['dodge', 2], ['ui', 3]];
  for (const [kind, count] of kinds) {
    for (let i = 0; i < count; i++) {
      fill.advance(.2);
      if (kind === 'kill') fill.audio.kill(['caster', 'charger', 'heavy'][i]);
      else if (kind === 'combo') fill.audio.combo(5);
      else if (kind === 'dodge') fill.audio.dodge({ from: 0, to: 1 });
      else if (kind === 'ui') fill.audio.tone(400 + i);
      else fill.audio.spell([['fire', 'water', 'earth', 'lightning', 'fire'][i]], kind);
    }
  }
  const before = fill.log.panners.length;
  fill.audio.hit({ lane: 1 });
  assert.equal(fill.log.panners.length, before + 1, 'a hit is never dropped');
});

test('volumes, muting and ducking reach the mixer', () => {
  const { audio, log } = setup();
  audio.setVolume({ master: .5, effects: .4, music: .2 });
  assert.deepEqual(audio.getVolume(), { master: .5, effects: .4, music: .2 });
  audio.setEnabled(true);
  const [master, effects, ui, duck, music] = log.gains;
  assert.equal(master.gain.value, .5);
  assert.ok(Math.abs(effects.gain.value - .4 * .55) < 1e-9);
  assert.ok(Math.abs(ui.gain.value - .4 * .55 * .8) < 1e-9);
  assert.equal(music.gain.value, .2);
  audio.setVolume({ master: 2, effects: -1 });
  assert.deepEqual(audio.getVolume(), { master: 1, effects: 0, music: .2 });
  audio.hit({ lane: 1 });
  assert.ok(Math.abs(duck.gain.events.find(event => event[0] === 'target')[1] - .45) < 1e-9, 'music ducks under a hit');
  audio.setEnabled(false);
  assert.deepEqual(master.gain.events.at(-1).slice(0, 2), ['target', 0]);
  const played = log.sources.length;
  audio.hit({ lane: 1 });
  assert.equal(log.sources.length, played);
});

test('sound settings are normalized, saved and read back', () => {
  assert.deepEqual(normalizeSoundSettings(), SOUND_DEFAULTS);
  assert.deepEqual(normalizeSoundSettings({ on: 'yes', master: 3, effects: -1, music: 'loud' }),
    { on: false, master: 1, effects: 0, music: SOUND_DEFAULTS.music });
  const store = new Map();
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  assert.deepEqual(readSoundSettings(storage), SOUND_DEFAULTS);
  saveSoundSettings({ on: true, master: .3, effects: .55, music: 0 }, storage);
  assert.deepEqual(readSoundSettings(storage), { on: true, master: .3, effects: .55, music: 0 });
  store.set('elementalArenaSound', '{broken');
  assert.deepEqual(readSoundSettings(storage), SOUND_DEFAULTS);
  assert.deepEqual(readSoundSettings({ getItem() { throw new Error('blocked'); } }), SOUND_DEFAULTS);
});
