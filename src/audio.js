// Original synthesized effects. No samples or audio downloads are needed.
const VOICES = {
  fire: { wave: 'sawtooth', from: 210, to: 92, filter: 'lowpass', cutoff: 1050, grit: .70 },
  water: { wave: 'sine', from: 410, to: 780, filter: 'bandpass', cutoff: 1750, grit: .23, echo: 1.42 },
  earth: { wave: 'triangle', from: 130, to: 46, filter: 'lowpass', cutoff: 420, grit: .94 },
  lightning: { wave: 'square', from: 970, to: 270, filter: 'highpass', cutoff: 2200, grit: .72, echo: 1.7 }
};

const CUES = {
  cast: { duration: .20, volume: .050, pitch: 1 },
  impact: { duration: .14, volume: .036, pitch: .70 },
  special: { duration: .62, volume: .084, pitch: .74 },
  blend: { duration: .68, volume: .076, pitch: .85 },
  spirit: { duration: .41, volume: .065, pitch: 1.24 }
};

export function createGameAudio() {
  let enabled = false;
  let context, master, noise;

  function ready() {
    if (!enabled) return false;
    try {
      if (!context) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return false;
        context = new Audio();
        master = context.createGain();
        master.connect(context.destination);
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  function setEnabled(value) {
    enabled = value;
    if (value) ready();
    if (master) master.gain.setTargetAtTime(value ? 1 : 0, context.currentTime, .012);
    if (!value) setMusic(0);
  }

  function envelope(source, at, duration, volume, out = master) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(gain);
    gain.connect(out);
    return gain;
  }

  function oscillator(shape, from, to, at, duration, volume, out) {
    const source = context.createOscillator();
    source.type = shape;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + duration);
    envelope(source, at, duration, volume, out);
    source.start(at);
    source.stop(at + duration);
  }

  function noiseBuffer() {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    }
    return noise;
  }

  function texture(voice, at, duration, volume, out) {
    const source = context.createBufferSource();
    source.buffer = noiseBuffer();
    const filter = context.createBiquadFilter();
    filter.type = voice.filter;
    filter.frequency.setValueAtTime(voice.cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(voice.cutoff * .58, at + duration);
    source.connect(filter);
    envelope(filter, at, duration, volume * voice.grit, out);
    source.start(at, Math.random() * .2);
    source.stop(at + duration);
  }

  function tone(hz = 440, duration = .08, shape = 'sine') {
    if (!ready()) return;
    try {
      oscillator(shape, hz, hz, context.currentTime, duration, .045);
    } catch { /* Sound is optional. */ }
  }

  function spell(elements, cue) {
    if (!ready()) return;
    const { duration, volume, pitch } = CUES[cue];
    try {
      elements.forEach((element, index) => {
        const voice = VOICES[element];
        const at = context.currentTime + index * .073;
        const amplitude = volume / Math.sqrt(elements.length);
        oscillator(voice.wave, voice.from * pitch, voice.to * pitch, at, duration, amplitude);
        texture(voice, at, duration, amplitude);
        if (voice.echo) {
          oscillator('sine', voice.to * voice.echo, voice.from * voice.echo, at + .035, duration * .66, amplitude * .43);
        }
      });
    } catch { /* Sound is optional. */ }
  }

  // Short noise burst through a filter: crowd swells, shatter grit and whooshes.
  function hiss(type, hz, at, duration, volume) {
    texture({ filter: type, cutoff: hz, grit: 1 }, at, duration, volume);
  }

  // Glass-and-armor shatter: a bright noise crack plus a falling metallic ping.
  function kill(type = 'caster') {
    if (!ready()) return;
    try {
      const at = context.currentTime;
      const big = type === 'guardian' || type === 'heavy';
      hiss('highpass', big ? 1800 : 3200, at, big ? .32 : .2, big ? .05 : .035);
      oscillator('triangle', big ? 520 : 1240, big ? 180 : 620, at + .01, .22, .028);
      oscillator('sine', big ? 70 : 120, 40, at, big ? .38 : .18, big ? .07 : .04);
    } catch { /* Sound is optional. */ }
  }

  // Perfect block: a two-partial bell with a short shimmer.
  function perfect() {
    if (!ready()) return;
    try {
      const at = context.currentTime;
      oscillator('sine', 1046, 1040, at, .42, .05);
      oscillator('sine', 1568, 1560, at + .015, .34, .03);
      oscillator('triangle', 2093, 2600, at + .03, .16, .012);
    } catch { /* Sound is optional. */ }
  }

  // Combo milestones climb a pentatonic arpeggio; longer streaks add notes.
  function combo(count) {
    if (!ready()) return;
    try {
      const notes = [523, 659, 784, 1046, 1318];
      const length = count >= 20 ? 5 : count >= 10 ? 4 : 3;
      for (let i = 0; i < length; i++) {
        oscillator('triangle', notes[i], notes[i], context.currentTime + i * .06, .14, .03);
      }
    } catch { /* Sound is optional. */ }
  }

  // Wave clear: the stands roar, a filtered noise swell that rises and fades.
  function cheer() {
    if (!ready()) return;
    try {
      const at = context.currentTime;
      const source = context.createBufferSource();
      source.buffer = noiseBuffer();
      source.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(700, at);
      band.Q.value = .6;
      const gain = context.createGain();
      gain.gain.setValueAtTime(.0001, at);
      gain.gain.exponentialRampToValueAtTime(.06, at + .35);
      gain.gain.exponentialRampToValueAtTime(.0001, at + 1.7);
      source.connect(band);
      band.connect(gain);
      gain.connect(master);
      source.start(at);
      source.stop(at + 1.75);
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
        out.connect(master);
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
      oscillator('sawtooth', 48, 30, at, 1.25, .05);
      hiss('lowpass', 420, at, 1.25, .045);
      hiss('highpass', 2600, at + 1.25, .5, .06);
      oscillator('sine', 60, 32, at + 1.25, .7, .09);
      [523, 659, 784, 1046].forEach((hz, i) => oscillator('triangle', hz, hz, at + 1.3 + i * .07, 1.4, .035));
    } catch { /* Sound is optional. */ }
    cheer();
  }

  // The opening's score, timed to opening.css: a drone, each element as it ignites, a riser
  // into the core's burst, a rush and an impact as the title slams down (7.5 s) and a chord
  // under it. Returns a stop function for Skip.
  function opening() {
    if (!ready()) return null;
    const bus = context.createGain();
    bus.connect(master);
    const at = context.currentTime + .05;
    try {
      for (const hz of [55, 55.6, 82.4]) {
        const source = context.createOscillator();
        source.type = hz > 80 ? 'triangle' : 'sine';
        source.frequency.setValueAtTime(hz, at);
        const gain = context.createGain();
        gain.gain.setValueAtTime(.0001, at);
        gain.gain.linearRampToValueAtTime(hz > 80 ? .02 : .045, at + 3);
        gain.gain.linearRampToValueAtTime(hz > 80 ? .035 : .07, at + 5.8);
        gain.gain.exponentialRampToValueAtTime(.0001, at + 6.1);
        source.connect(gain);
        gain.connect(bus);
        source.start(at);
        source.stop(at + 6.2);
      }
      for (const [element, time] of [['fire', .48], ['water', 1.08], ['earth', 1.68], ['lightning', 2.29]]) {
        const voice = VOICES[element];
        oscillator(voice.wave, voice.from, voice.to, at + time, .7, .05, bus);
        texture(voice, at + time, .6, .05, bus);
        if (voice.echo) oscillator('sine', voice.to * voice.echo, voice.from * voice.echo, at + time + .05, .5, .02, bus);
      }
      const riser = context.createBufferSource();
      riser.buffer = noiseBuffer();
      riser.loop = true;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 6;
      band.frequency.setValueAtTime(300, at + 3.4);
      band.frequency.exponentialRampToValueAtTime(3200, at + 5.9);
      const swell = context.createGain();
      swell.gain.setValueAtTime(.0001, at + 3.4);
      swell.gain.exponentialRampToValueAtTime(.06, at + 5.85);
      swell.gain.exponentialRampToValueAtTime(.0001, at + 6);
      riser.connect(band);
      band.connect(swell);
      swell.connect(bus);
      riser.start(at + 3.4);
      riser.stop(at + 6.05);
      oscillator('sine', 90, 28, at + 5.95, 1.2, .14, bus);
      texture({ filter: 'lowpass', cutoff: 900, grit: 1 }, at + 5.95, .9, .07, bus);
      texture({ filter: 'highpass', cutoff: 2600, grit: 1 }, at + 5.97, .5, .04, bus);
      const rush = context.createBufferSource();
      rush.buffer = noiseBuffer();
      rush.loop = true;
      const air = context.createBiquadFilter();
      air.type = 'bandpass';
      air.Q.value = 2;
      air.frequency.setValueAtTime(500, at + 7.1);
      air.frequency.exponentialRampToValueAtTime(2400, at + 7.48);
      const fall = context.createGain();
      fall.gain.setValueAtTime(.0001, at + 7.1);
      fall.gain.exponentialRampToValueAtTime(.05, at + 7.46);
      fall.gain.exponentialRampToValueAtTime(.0001, at + 7.52);
      rush.connect(air);
      air.connect(fall);
      fall.connect(bus);
      rush.start(at + 7.1);
      rush.stop(at + 7.55);
      oscillator('sine', 110, 30, at + 7.49, 1.1, .16, bus);
      texture({ filter: 'lowpass', cutoff: 700, grit: 1 }, at + 7.49, 1, .08, bus);
      texture({ filter: 'highpass', cutoff: 3000, grit: 1 }, at + 7.5, .35, .035, bus);
      [196, 294, 392, 494].forEach((hz, i) => oscillator('triangle', hz, hz, at + 7.55 + i * .05, 2.6, .03, bus));
      [1175, 1568].forEach((hz, i) => oscillator('sine', hz, hz * 1.01, at + 8.2 + i * .12, 1.6, .012, bus));
    } catch { /* Sound is optional. */ }
    return () => {
      try {
        bus.gain.setTargetAtTime(0, context.currentTime, .04);
        setTimeout(() => bus.disconnect(), 400);
      } catch { /* Sound is optional. */ }
    };
  }

  return { setEnabled, tone, spell, kill, perfect, combo, cheer, setMusic, victory, opening };
}
