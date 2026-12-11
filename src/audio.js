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
  }

  function envelope(source, at, duration, volume) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
    source.connect(gain);
    gain.connect(master);
    return gain;
  }

  function oscillator(shape, from, to, at, duration, volume) {
    const source = context.createOscillator();
    source.type = shape;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + duration);
    envelope(source, at, duration, volume);
    source.start(at);
    source.stop(at + duration);
  }

  function texture(voice, at, duration, volume) {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = voice.filter;
    filter.frequency.setValueAtTime(voice.cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(voice.cutoff * .58, at + duration);
    source.connect(filter);
    envelope(filter, at, duration, volume * voice.grit);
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

  return { setEnabled, tone, spell };
}
