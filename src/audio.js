// Original synthesized effects. No samples or audio downloads are needed.
//
// Mixer: every sound plays into a bus (effects, ui or music), the buses feed the master
// volume, and a limiter sits before the speakers so busy waves never clip. Music runs
// through a duck that dips under hits and specials. Sounds are panned to their lane, vary
// slightly in pitch and level each time, and a voice manager caps how many of a kind can
// sound at once (player feedback always gets through).

// Lanes 0, 1 and 2 are left, centre and right.
const LANE_PAN = [-.45, 0, .45];
// [voices of this kind at once, seconds before the same sound may restart]
const LIMITS = {
  cast: [4, .03], impact: [5, .04], special: [3, .1], blend: [2, .15], spirit: [2, .08],
  hit: [2, .06], block: [2, .05], perfect: [2, .05], dodge: [2, .06], shield: [1, .3],
  kill: [3, .03], ready: [1, .5], heart: [1, .3], combo: [1, .1], ui: [3, .03]
};
// These always play, even when the mix is full.
const PRIORITY = new Set(['hit', 'block', 'perfect', 'shield', 'heart', 'ready']);
const MAX_VOICES = 24;
const CUE = {
  cast: { level: .9, length: .3 },
  impact: { level: .8, length: .36 },
  special: { level: 1, length: 1.25 },
  blend: { level: .75, length: 1.35 },
  spirit: { level: .6, length: .32 }
};
// Each element's layers differ in loudness, so this evens them out per cue (measured
// offline in sound-lab.html): casts quiet, impacts firmer, specials big but under a hit.
const SPELL_LEVELS = {
  fire: { cast: 2.5, impact: 2.1, special: .48 },
  water: { cast: 2.2, impact: 3.3, special: 1.8 },
  earth: { cast: .8, impact: .53, special: .64 },
  lightning: { cast: 3.5, impact: 4, special: 2.5 }
};
// Effects sit a little under unity so the limiter rarely has to work.
const EFFECTS_TRIM = .55;

// Sound variation uses its own generator so it never consumes the game's Math.random
// sequence (seeded runs and captures stay identical with sound on or off).
function soundRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The voice manager uses the wall clock: an audio context's own clock stands still while it
// is suspended (before the first tap on iPhone), which would block every repeat.
const wallClock = () => (globalThis.performance?.now() ?? Date.now()) / 1000;

export function createGameAudio({ AudioContext: Ctor, random = soundRandom(Date.now()), clock = wallClock } = {}) {
  let enabled = false;
  const volume = { master: .8, effects: 1, music: .7 };
  let context, limiter, master, effects, ui, musicIn, duck, noise;
  const shapers = new Map();
  const active = [], last = new Map();
  let unlockBound = false;

  const vary = amount => 1 + (random() * 2 - 1) * amount;

  function gainNode(value) {
    const node = context.createGain();
    node.gain.value = value;
    return node;
  }

  function ready() {
    if (!enabled) return false;
    try {
      if (!context) {
        const Audio = Ctor || globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return false;
        context = new Audio();
        limiter = context.createDynamicsCompressor();
        for (const [param, value] of [['threshold', -10], ['knee', 6], ['ratio', 12], ['attack', .003], ['release', .25]]) {
          if (limiter[param]) limiter[param].value = value;
        }
        limiter.connect(context.destination);
        master = gainNode(volume.master);
        master.connect(limiter);
        effects = gainNode(volume.effects * EFFECTS_TRIM);
        effects.connect(master);
        ui = gainNode(volume.effects * EFFECTS_TRIM * .8);
        ui.connect(master);
        duck = gainNode(1);
        duck.connect(master);
        musicIn = gainNode(volume.music);
        musicIn.connect(duck);
      }
      if (context.state === 'suspended') context.resume?.()?.catch?.(() => {});
      return true;
    } catch {
      return false;
    }
  }

  // iPhone Safari only starts audio inside a tap or key press, so the first gesture after
  // sound is turned on unlocks it with a silent sample.
  function unlock() {
    if (!ready()) return;
    try {
      const silent = context.createBufferSource();
      silent.buffer = context.createBuffer(1, 1, 22050);
      silent.connect(master);
      silent.start(0);
    } catch { /* Sound is optional. */ }
    if (context.state === 'running') unbindUnlock();
  }
  const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'];
  function bindUnlock() {
    if (unlockBound || !globalThis.document) return;
    unlockBound = true;
    for (const type of UNLOCK_EVENTS) document.addEventListener(type, unlock, true);
  }
  function unbindUnlock() {
    if (!unlockBound) return;
    unlockBound = false;
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, unlock, true);
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    if (enabled) {
      // Only start the audio engine inside a gesture; a remembered "on" waits for the first tap.
      if (globalThis.navigator?.userActivation?.hasBeenActive !== false) ready();
      bindUnlock();
    }
    if (master) master.gain.setTargetAtTime(enabled ? volume.master : 0, context.currentTime, .012);
    if (!enabled) setMusic(0);
  }

  function setVolume(levels = {}) {
    for (const key of ['master', 'effects', 'music']) {
      if (Number.isFinite(levels[key])) volume[key] = Math.min(1, Math.max(0, levels[key]));
    }
    if (!context) return;
    const at = context.currentTime;
    master.gain.setTargetAtTime(enabled ? volume.master : 0, at, .03);
    effects.gain.setTargetAtTime(volume.effects * EFFECTS_TRIM, at, .03);
    ui.gain.setTargetAtTime(volume.effects * EFFECTS_TRIM * .8, at, .03);
    musicIn.gain.setTargetAtTime(volume.music, at, .03);
  }

  const getVolume = () => ({ ...volume });

  // ---- Voice management ----------------------------------------------------------------

  function admit(kind, key, length) {
    const now = clock();
    for (let i = active.length - 1; i >= 0; i--) if (active[i].end <= now) active.splice(i, 1);
    const [cap, gap] = LIMITS[kind] ?? [4, .03];
    const previous = last.get(key);
    if (previous !== undefined && now - previous < gap) return false;
    let same = 0;
    for (const voice of active) if (voice.kind === kind) same++;
    if (same >= cap) return false;
    if (!PRIORITY.has(kind) && active.length >= MAX_VOICES) return false;
    last.set(key, now);
    active.push({ kind, end: now + length });
    return true;
  }

  // One output per sound: level (with a little variation) and lane panning, into a bus.
  function voice(bus, { lane, pan, level = 1 } = {}) {
    const out = gainNode(level * vary(.1));
    const place = Number.isFinite(pan) ? pan : LANE_PAN[lane] ?? 0;
    if (context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = place;
      out.connect(panner);
      panner.connect(bus);
      out.panner = panner;
    } else {
      out.connect(bus);
    }
    return out;
  }

  function release(out, seconds) {
    setTimeout(() => {
      try {
        out.disconnect();
        out.panner?.disconnect();
      } catch { /* Already gone. */ }
    }, (seconds + .4) * 1000);
  }

  // Music steps back for a moment so a big sound reads clearly.
  function duckMusic(depth, hold) {
    if (!duck) return;
    const at = context.currentTime;
    duck.gain.cancelScheduledValues(at);
    duck.gain.setTargetAtTime(1 - depth, at, .02);
    duck.gain.setTargetAtTime(1, at + hold, .25);
  }

  // ---- Building blocks -----------------------------------------------------------------

  function envelope(param, at, duration, peak, { attack = .004, shape = 'hit', peakAt = .3 } = {}) {
    param.setValueAtTime(.0001, at);
    if (shape === 'swell') param.exponentialRampToValueAtTime(Math.max(peak, .0002), at + duration * peakAt);
    else param.linearRampToValueAtTime(peak, at + attack);
    param.exponentialRampToValueAtTime(.0001, at + duration);
  }

  function filter(out, type, hz, q = .7) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    node.connect(out);
    return node;
  }

  // Soft-clipping drive for grit: stone crunches and fire roars.
  function drive(out, amount) {
    if (!shapers.has(amount)) {
      const curve = new Float32Array(1024);
      for (let i = 0; i < curve.length; i++) {
        const x = i / (curve.length - 1) * 2 - 1;
        curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
      }
      shapers.set(amount, curve);
    }
    const node = context.createWaveShaper();
    node.curve = shapers.get(amount);
    node.connect(out);
    return node;
  }

  // A pitched layer: an oscillator gliding from `from` to `to`, optionally frequency
  // modulated (buzz), filtered or driven.
  function tonal(out, type, from, to, at, duration, peak, options = {}) {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    if (to !== from) source.frequency.exponentialRampToValueAtTime(to, at + duration);
    let target = out;
    if (options.filter) target = filter(target, ...options.filter);
    if (options.drive) target = drive(target, options.drive);
    const amp = context.createGain();
    envelope(amp.gain, at, duration, peak, options);
    source.connect(amp);
    amp.connect(target);
    const nodes = [source];
    if (options.fm) {
      const [hz, depth] = options.fm;
      const mod = context.createOscillator();
      mod.frequency.value = hz;
      const modDepth = gainNode(depth);
      mod.connect(modDepth);
      modDepth.connect(source.frequency);
      nodes.push(mod);
    }
    for (const node of nodes) {
      node.start(at);
      node.stop(at + duration + .02);
    }
  }

  function noiseBuffer() {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = random() * 2 - 1;
    }
    return noise;
  }

  // A noise layer through a sweeping filter: whooshes, splashes, crunches and rumbles.
  function hiss(out, type, from, to, at, duration, peak, options = {}) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer();
    source.loop = true;
    const shaped = context.createBiquadFilter();
    shaped.type = type;
    shaped.Q.value = options.q ?? .8;
    shaped.frequency.setValueAtTime(from, at);
    if (options.mid) shaped.frequency.exponentialRampToValueAtTime(options.mid, at + duration * (options.peakAt ?? .4));
    shaped.frequency.exponentialRampToValueAtTime(to, at + duration);
    let target = out;
    if (options.drive) target = drive(target, options.drive);
    const amp = context.createGain();
    envelope(amp.gain, at, duration, peak, options);
    source.connect(shaped);
    shaped.connect(amp);
    amp.connect(target);
    const nodes = [source];
    if (options.tremolo) {
      const [hz, depth] = options.tremolo;
      const lfo = context.createOscillator();
      lfo.frequency.value = hz;
      const swing = gainNode(peak * depth);
      lfo.connect(swing);
      swing.connect(amp.gain);
      nodes.push(lfo);
    }
    nodes[0].start(at, random() * .5);
    for (const node of nodes.slice(1)) node.start(at);
    for (const node of nodes) node.stop(at + duration + .02);
  }

  // Tiny clicks scattered over time from one noise source: embers, gravel and glass.
  function crackle(out, at, duration, count, peak, hz, type = 'highpass') {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer();
    source.loop = true;
    const shaped = filter(out, type, hz, .9);
    const amp = context.createGain();
    amp.gain.setValueAtTime(0, at);
    const times = Array.from({ length: count }, () => at + random() * duration).sort((a, b) => a - b);
    let free = at;
    for (const t of times) {
      if (t < free) continue;
      const length = .004 + random() * .012;
      amp.gain.setValueAtTime(peak * (.45 + random() * .55), t);
      amp.gain.exponentialRampToValueAtTime(.0001, t + length);
      amp.gain.setValueAtTime(0, t + length + .0005);
      free = t + length + .001;
    }
    source.connect(amp);
    amp.connect(shaped);
    source.start(at, random() * .5);
    source.stop(at + duration + .05);
  }

  // Rising sine chirps: bubbles.
  function bubbles(out, at, duration, count, peak, pitch) {
    for (let i = 0; i < count; i++) {
      const t = at + (i + random() * .8) * duration / count;
      const hz = (650 + random() * 700) * pitch;
      tonal(out, 'sine', hz, hz * (1.6 + random() * .5), t, .05 + random() * .04, peak * (.6 + random() * .4));
    }
  }

  // ---- The four elements ---------------------------------------------------------------

  const ELEMENTS = {
    // Fire: a rising whoosh with embers; a thumping burst; a roaring blaze that ends in a boom.
    fire: {
      cast(o, at, p) {
        hiss(o, 'bandpass', 450 * p, 2600 * p, at, .26, .22, { q: 1.1, shape: 'swell', peakAt: .35 });
        tonal(o, 'sawtooth', 170 * p, 85 * p, at, .2, .06, { filter: ['lowpass', 900] });
        crackle(o, at + .03, .2, 6, .09, 2600);
      },
      impact(o, at, p) {
        tonal(o, 'sine', 140 * p, 45, at, .24, .26);
        hiss(o, 'lowpass', 2800 * p, 280, at, .32, .22);
        crackle(o, at + .02, .34, 9, .1, 3000);
      },
      special(o, at, p) {
        hiss(o, 'bandpass', 260 * p, 380, at, 1.05, .26, { q: .8, mid: 1500 * p, shape: 'swell', peakAt: .45 });
        tonal(o, 'sawtooth', 72 * p, 52, at, 1.05, .08, { filter: ['lowpass', 650], drive: 18, shape: 'swell', peakAt: .4 });
        tonal(o, 'sawtooth', 108 * p, 76, at + .02, 1, .05, { filter: ['lowpass', 900], shape: 'swell', peakAt: .4 });
        crackle(o, at + .05, 1, 18, .1, 2800);
        tonal(o, 'sine', 95, 34, at + .55, .55, .28);
        hiss(o, 'lowpass', 1600, 180, at + .55, .55, .2);
      }
    },
    // Water: a rising bloop; a splash with bubbles; a rolling wave that crests and sprays.
    water: {
      cast(o, at, p) {
        tonal(o, 'sine', 320 * p, 1000 * p, at, .13, .14);
        hiss(o, 'bandpass', 3200 * p, 1700, at, .15, .07, { q: 1.6 });
        bubbles(o, at + .04, .18, 3, .06, p);
      },
      impact(o, at, p) {
        hiss(o, 'bandpass', 2300 * p, 650, at, .32, .26, { q: .9 });
        hiss(o, 'highpass', 5200, 3000, at, .12, .08);
        tonal(o, 'sine', 190 * p, 85, at, .13, .12);
        bubbles(o, at + .05, .3, 5, .06, p);
      },
      special(o, at, p) {
        hiss(o, 'lowpass', 300 * p, 450, at, 1, .3, { q: 1.2, mid: 2800 * p, shape: 'swell', peakAt: .45 });
        tonal(o, 'sine', 62 * p, 50, at, .95, .14, { shape: 'swell', peakAt: .45 });
        bubbles(o, at + .2, .75, 12, .06, p);
        hiss(o, 'highpass', 4200, 2600, at + .35, .5, .08, { shape: 'swell', peakAt: .3 });
      }
    },
    // Earth: a hurled stone; a heavy crunch with gravel; a quake that rumbles and cracks.
    earth: {
      cast(o, at, p) {
        tonal(o, 'triangle', 210 * p, 70 * p, at, .17, .16);
        hiss(o, 'lowpass', 1500 * p, 380, at, .13, .14, { drive: 14 });
        hiss(o, 'highpass', 3200, 3000, at, .018, .1, { attack: .001 });
      },
      impact(o, at, p) {
        tonal(o, 'sine', 105 * p, 36, at, .32, .3);
        hiss(o, 'lowpass', 1900 * p, 260, at, .22, .26, { drive: 22 });
        crackle(o, at + .04, .26, 8, .1, 900, 'lowpass');
      },
      special(o, at, p) {
        hiss(o, 'lowpass', 220 * p, 140, at, 1.15, .34, { tremolo: [9, .45], shape: 'swell', peakAt: .2 });
        tonal(o, 'sine', 50 * p, 31, at, 1.15, .24, { shape: 'swell', peakAt: .2 });
        for (const t of [.08, .34, .6]) hiss(o, 'lowpass', 1600 * p, 240, at + t, .2, .2, { drive: 22 });
        crackle(o, at + .1, .9, 14, .09, 800, 'lowpass');
      }
    },
    // Lightning: a buzzing zap; a sharp snap that sizzles; a thunderclap and its rumble.
    lightning: {
      cast(o, at, p) {
        tonal(o, 'square', 1700 * p, 520 * p, at, .14, .045, { fm: [75, 320], filter: ['highpass', 350] });
        hiss(o, 'highpass', 6500, 3200, at, .05, .16, { attack: .001 });
        tonal(o, 'sine', 2600 * p, 1300, at, .08, .03);
      },
      impact(o, at, p) {
        hiss(o, 'highpass', 4200 * p, 3800, at, .04, .32, { attack: .001 });
        tonal(o, 'square', 950 * p, 160, at, .15, .05, { fm: [55, 220] });
        hiss(o, 'bandpass', 2200, 800, at + .01, .2, .09, { q: 1.4 });
      },
      special(o, at, p) {
        hiss(o, 'highpass', 3600 * p, 3000, at, .07, .36, { attack: .001 });
        tonal(o, 'sawtooth', 310 * p, 120, at, .5, .065, { fm: [37, 160], filter: ['lowpass', 2400] });
        hiss(o, 'highpass', 2600, 2200, at + .13, .05, .2, { attack: .001 });
        hiss(o, 'lowpass', 420, 110, at + .05, 1.2, .28, { attack: .05 });
        tonal(o, 'sine', 56 * p, 34, at + .06, 1, .14);
      }
    }
  };

  // elements: one element, or two for a blend. cue: cast, impact, special, blend or spirit.
  // lane (optional) places the sound left, centre or right.
  function spell(elements, cue, { lane } = {}) {
    if (!ready()) return;
    const { level, length } = CUE[cue] ?? CUE.cast;
    try {
      if (!admit(cue, `${cue}:${elements.join('+')}`, length)) return;
      const at = context.currentTime + .005;
      const out = voice(effects, { lane, level: level / Math.sqrt(elements.length) });
      elements.forEach((element, index) => {
        const sounds = ELEMENTS[element];
        if (!sounds) return;
        const t = at + index * .07, p = vary(.05);
        const levels = SPELL_LEVELS[element];
        const part = gainNode(levels[cue === 'blend' ? 'special' : cue === 'spirit' ? 'cast' : cue]);
        part.connect(out);
        if (cue === 'spirit') {
          // A lighter, higher echo of the element, with a chime: the companion's voice.
          sounds.cast(part, t, p * 1.3);
          tonal(out, 'sine', 1318 * p, 1318 * p, t + .02, .26, .05);
          tonal(out, 'sine', 1760 * p, 1760 * p, t + .07, .22, .035);
        } else if (cue === 'blend') {
          sounds.special(part, t, p);
        } else {
          sounds[cue](part, t, p);
        }
      });
      if (cue === 'blend') {
        // The two elements are tied together by a swelling open fifth.
        tonal(out, 'triangle', 392, 392, at, .9, .035, { shape: 'swell', peakAt: .4 });
        tonal(out, 'triangle', 587, 587, at + .04, .86, .028, { shape: 'swell', peakAt: .4 });
      }
      if (cue === 'special' || cue === 'blend') duckMusic(.45, .7);
      release(out, length + elements.length * .07);
    } catch { /* Sound is optional. */ }
  }

  // ---- Defence and feedback ------------------------------------------------------------

  function play(kind, key, length, bus, placement, build, after) {
    if (!ready()) return;
    try {
      if (!admit(kind, key, length)) return;
      const at = context.currentTime + .005;
      const out = voice(bus, placement);
      build(out, at, vary(.04));
      after?.(out, at);
      release(out, length);
    } catch { /* Sound is optional. */ }
  }

  // Taking a hit: a heavy body blow, a gritty smack and a sour sting. The loudest feedback.
  function hit({ lane } = {}) {
    play('hit', 'hit', .4, effects, { lane, level: 1.3 }, (o, at, p) => {
      tonal(o, 'sine', 165 * p, 42, at, .34, .34);
      hiss(o, 'lowpass', 2400 * p, 380, at, .18, .26, { drive: 16 });
      tonal(o, 'square', 233 * p, 220 * p, at + .01, .15, .035, { filter: ['lowpass', 1300] });
      tonal(o, 'square', 247 * p, 233 * p, at + .01, .15, .03, { filter: ['lowpass', 1300] });
    });
    duckMusic(.55, .3);
  }

  // A normal block: a solid shield thud with a short metal ring.
  function block({ lane } = {}) {
    play('block', 'block', .25, effects, { lane, level: 2.7 }, (o, at, p) => {
      tonal(o, 'triangle', 250 * p, 165, at, .13, .18);
      hiss(o, 'lowpass', 1200 * p, 320, at, .09, .16);
      tonal(o, 'sine', 780 * p, 770 * p, at + .005, .2, .035);
      tonal(o, 'sine', 1170 * p, 1150 * p, at + .005, .16, .022);
    });
  }

  // Perfect block: a two-partial bell with a bright shimmer.
  function perfect({ lane } = {}) {
    play('perfect', 'perfect', .45, effects, { lane, level: 3.2 }, (o, at) => {
      tonal(o, 'sine', 1046, 1040, at, .42, .09);
      tonal(o, 'sine', 1568, 1560, at + .015, .34, .055);
      tonal(o, 'triangle', 2093, 2600, at + .03, .16, .022);
      hiss(o, 'highpass', 6500, 5000, at + .01, .22, .04);
    });
  }

  // Changing lanes: a quick whoosh that travels from the old lane to the new one.
  function dodge({ from, to } = {}) {
    const start = LANE_PAN[from] ?? 0, end = LANE_PAN[to] ?? start;
    play('dodge', 'dodge', .22, effects, { pan: start, level: 2.1 }, (o, at, p) => {
      hiss(o, 'bandpass', 700 * p, 2900 * p, at, .2, .13, { q: 1.4, shape: 'swell', peakAt: .45 });
    }, (o, at) => {
      o.panner?.pan.setValueAtTime(start, at);
      o.panner?.pan.linearRampToValueAtTime(end, at + .18);
    });
  }

  // The shield breaks: a glassy crack, falling shards and a dull thud.
  function shieldBreak({ lane } = {}) {
    play('shield', 'shield', .4, effects, { lane, level: 3.4 }, (o, at, p) => {
      hiss(o, 'highpass', 2900 * p, 1500, at, .15, .22, { attack: .001 });
      tonal(o, 'triangle', 1700 * p, 600, at, .3, .06);
      tonal(o, 'sine', 300 * p, 80, at, .2, .12);
      crackle(o, at + .02, .26, 8, .1, 5000);
    });
  }

  // Each enemy breaks differently: crystal for casters, a snap for chargers, stone for
  // heavies and a toppling statue for the guardian.
  const KILLS = {
    caster(o, at, p) {
      hiss(o, 'highpass', 4200 * p, 3000, at, .18, .16, { attack: .001 });
      tonal(o, 'sine', 2100 * p, 1900 * p, at + .01, .26, .04);
      tonal(o, 'sine', 2800 * p, 2600 * p, at + .03, .2, .025);
      crackle(o, at + .02, .16, 6, .1, 5000);
      tonal(o, 'sine', 140 * p, 60, at, .12, .1);
    },
    charger(o, at, p) {
      hiss(o, 'highpass', 3000 * p, 2600, at, .05, .24, { attack: .001 });
      hiss(o, 'bandpass', 1800 * p, 480, at + .02, .26, .12, { q: 1.2 });
      tonal(o, 'sawtooth', 230 * p, 70, at, .22, .06, { filter: ['lowpass', 900] });
      tonal(o, 'sine', 120 * p, 50, at, .16, .14);
    },
    heavy(o, at, p) {
      tonal(o, 'sine', 82 * p, 32, at, .46, .3);
      hiss(o, 'lowpass', 950 * p, 150, at, .45, .24, { drive: 20 });
      crackle(o, at + .05, .5, 12, .1, 700, 'lowpass');
    },
    guardian(o, at, p) {
      hiss(o, 'highpass', 2600 * p, 1800, at, .4, .2, { attack: .002 });
      tonal(o, 'sine', 62 * p, 28, at, .85, .34);
      hiss(o, 'lowpass', 650 * p, 100, at + .03, .85, .24, { drive: 16 });
      tonal(o, 'triangle', 900 * p, 300, at + .02, .5, .05);
      crackle(o, at + .1, .8, 16, .1, 700, 'lowpass');
    }
  };
  const KILL_LEVELS = { caster: 2.8, charger: 2.3, heavy: .58, guardian: .72 };
  function kill(type = 'caster', { lane } = {}) {
    const big = type === 'guardian';
    const kind = KILLS[type] ? type : 'caster';
    play('kill', `kill:${kind}`, big ? .95 : .55, effects, { lane, level: KILL_LEVELS[kind] }, KILLS[kind]);
    if (big || type === 'heavy') duckMusic(big ? .5 : .3, big ? .5 : .25);
  }

  // The special meter is full: a rising two-note chime with a shimmer.
  function specialReady() {
    play('ready', 'ready', .6, effects, { level: 2.4 }, (o, at) => {
      tonal(o, 'triangle', 784, 784, at, .3, .07);
      tonal(o, 'triangle', 1175, 1175, at + .11, .42, .07);
      tonal(o, 'sine', 1568, 1580, at + .14, .38, .03);
    });
  }

  // Low health: a soft, low double heartbeat. The game calls it about once a second.
  function heartbeat() {
    play('heart', 'heart', .4, effects, { level: .8 }, (o, at, p) => {
      tonal(o, 'sine', 64 * p, 44, at, .15, .28, { filter: ['lowpass', 260] });
      tonal(o, 'sine', 60 * p, 42, at + .19, .14, .2, { filter: ['lowpass', 260] });
    });
  }

  // Interface beeps (menus and the shop) until they get their own sounds.
  function tone(hz = 440, duration = .08, shape = 'sine') {
    play('ui', `ui:${hz}`, duration, ui, { level: 1 }, (o, at) => tonal(o, shape, hz, hz, at, duration, .09));
  }

  // ---- Carried over: combo, crowd, victory, music and the opening score -----------------

  function oscillator(shape, from, to, at, duration, volume, out = effects) {
    tonal(out, shape, from, to, at, duration, volume, { attack: .012 });
  }

  function texture(voice, at, duration, volume, out = effects) {
    hiss(out, voice.filter, voice.cutoff, voice.cutoff * .58, at, duration, volume * voice.grit, { attack: .012 });
  }

  // Combo milestones climb a pentatonic arpeggio; longer streaks add notes.
  function combo(count) {
    if (!ready()) return;
    try {
      if (!admit('combo', 'combo', .4)) return;
      const notes = [523, 659, 784, 1046, 1318];
      const length = count >= 20 ? 5 : count >= 10 ? 4 : 3;
      for (let i = 0; i < length; i++) {
        oscillator('triangle', notes[i], notes[i], context.currentTime + i * .06, .14, .055);
      }
    } catch { /* Sound is optional. */ }
  }

  // Wave clear: the stands roar, a filtered noise swell that rises and fades.
  function cheer() {
    if (!ready()) return;
    try {
      hiss(effects, 'bandpass', 700, 700, context.currentTime, 1.7, .11, { q: .6, shape: 'swell', peakAt: .2 });
    } catch { /* Sound is optional. */ }
  }

  // Adaptive score: a low drone and a pulsing bass that brighten with intensity (0 = off).
  let music, musicLevel = 0;
  function setMusic(level) {
    level = Math.round(Math.max(0, Math.min(1, level)) * 20) / 20;
    if (level === musicLevel) return;
    musicLevel = level;
    if (!level) {
      if (music) {
        const old = music;
        old.out.gain.setTargetAtTime(0, context.currentTime, .4);
        setTimeout(() => { try { old.stop(); } catch { /* Already stopped. */ } }, 2500);
        music = null;
      }
      return;
    }
    if (!ready()) return;
    try {
      if (!music) {
        const now = context.currentTime;
        const out = context.createGain();
        out.gain.setValueAtTime(0, now);
        out.connect(musicIn);
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 3;
        filter.connect(out);
        const nodes = [];
        for (const [hz, type] of [[55, 'sawtooth'], [82.4, 'sawtooth'], [110.6, 'triangle']]) {
          const osc = context.createOscillator();
          osc.type = type;
          osc.frequency.value = hz;
          osc.connect(filter);
          osc.start(now);
          nodes.push(osc);
        }
        // Heartbeat bass: a sine whose gain is pulsed by a slow square LFO.
        const bass = context.createOscillator();
        bass.frequency.value = 41;
        const pulse = context.createGain();
        pulse.gain.value = 0;
        const lfo = context.createOscillator();
        lfo.type = 'square';
        const depth = context.createGain();
        lfo.connect(depth);
        depth.connect(pulse.gain);
        bass.connect(pulse);
        pulse.connect(out);
        bass.start(now);
        lfo.start(now);
        nodes.push(bass, lfo);
        music = { out, filter, lfo, depth, stop: () => nodes.forEach(node => node.stop()) };
      }
      const now = context.currentTime;
      music.out.gain.setTargetAtTime(.018 + level * .03, now, .8);
      music.filter.frequency.setTargetAtTime(180 + level * 900, now, .8);
      music.lfo.frequency.setTargetAtTime(1.6 + level * 1.4, now, .8);
      music.depth.gain.setTargetAtTime(level * .5, now, .8);
    } catch { /* Sound is optional. */ }
  }

  // Boss victory: a rumble while the Colossus cracks, then a bright major chord as it shatters.
  function victory() {
    if (!ready()) return;
    try {
      const at = context.currentTime;
      duckMusic(.6, 2.4);
      oscillator('sawtooth', 48, 30, at, 1.25, .05);
      hiss(effects, 'lowpass', 420, 252, at, 1.25, .045, { attack: .012 });
      hiss(effects, 'highpass', 2600, 1508, at + 1.25, .5, .06, { attack: .012 });
      oscillator('sine', 60, 32, at + 1.25, .7, .09);
      [523, 659, 784, 1046].forEach((hz, i) => oscillator('triangle', hz, hz, at + 1.3 + i * .07, 1.4, .035));
    } catch { /* Sound is optional. */ }
    cheer();
  }

  // The 50 ms scheduling lead places the collision at 1.52 s and the title at 2.04 s.
  function opening() {
    if (!ready()) return null;
    const bus = context.createGain();
    bus.connect(musicIn);
    const at = context.currentTime + .05;
    try {
      for (const hz of [55, 55.6, 82.4]) {
        const source = context.createOscillator();
        source.type = hz > 80 ? 'triangle' : 'sine';
        source.frequency.setValueAtTime(hz, at);
        const gain = context.createGain();
        gain.gain.setValueAtTime(.0001, at);
        gain.gain.linearRampToValueAtTime(hz > 80 ? .02 : .045, at + .32);
        gain.gain.linearRampToValueAtTime(hz > 80 ? .035 : .07, at + 1.31);
        gain.gain.exponentialRampToValueAtTime(.0001, at + 1.55);
        source.connect(gain);
        gain.connect(bus);
        source.start(at);
        source.stop(at + 1.6);
      }
      const riser = context.createBufferSource();
      riser.buffer = noiseBuffer();
      riser.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 6;
      band.frequency.setValueAtTime(300, at + .4);
      band.frequency.exponentialRampToValueAtTime(3200, at + 1.44);
      const swell = context.createGain();
      swell.gain.setValueAtTime(.0001, at + .4);
      swell.gain.exponentialRampToValueAtTime(.06, at + 1.39);
      swell.gain.exponentialRampToValueAtTime(.0001, at + 1.5);
      riser.connect(band);
      band.connect(swell);
      swell.connect(bus);
      riser.start(at + .4);
      riser.stop(at + 1.54);
      oscillator('sine', 90, 28, at + 1.47, 1.2, .14, bus);
      texture({ filter: 'lowpass', cutoff: 900, grit: 1 }, at + 1.47, .9, .07, bus);
      texture({ filter: 'highpass', cutoff: 2600, grit: 1 }, at + 1.49, .5, .04, bus);
      const rush = context.createBufferSource();
      rush.buffer = noiseBuffer();
      rush.loop = true;
      const air = context.createBiquadFilter();
      air.type = 'bandpass';
      air.Q.value = 2;
      air.frequency.setValueAtTime(500, at + 1.65);
      air.frequency.exponentialRampToValueAtTime(2400, at + 1.96);
      const fall = context.createGain();
      fall.gain.setValueAtTime(.0001, at + 1.65);
      fall.gain.exponentialRampToValueAtTime(.05, at + 1.94);
      fall.gain.exponentialRampToValueAtTime(.0001, at + 2);
      rush.connect(air);
      air.connect(fall);
      fall.connect(bus);
      rush.start(at + 1.65);
      rush.stop(at + 2.04);
      oscillator('sine', 110, 30, at + 1.985, 1.1, .16, bus);
      texture({ filter: 'lowpass', cutoff: 700, grit: 1 }, at + 1.985, 1, .08, bus);
      texture({ filter: 'highpass', cutoff: 3000, grit: 1 }, at + 1.99, .35, .035, bus);
      [196, 294, 392, 494].forEach((hz, i) => oscillator('triangle', hz, hz, at + 2.04 + i * .05, 1.34, .03, bus));
      [1175, 1568].forEach((hz, i) => oscillator('sine', hz, hz * 1.01, at + 2.48 + i * .12, .91, .012, bus));
    } catch { /* Sound is optional. */ }
    return () => {
      try {
        bus.gain.setTargetAtTime(0, context.currentTime, .04);
        setTimeout(() => bus.disconnect(), 400);
      } catch { /* Sound is optional. */ }
    };
  }

  return {
    setEnabled, setVolume, getVolume, unlock, tone, spell, kill, hit, block, perfect, dodge, shieldBreak,
    specialReady, heartbeat, combo, cheer, setMusic, victory, opening
  };
}
