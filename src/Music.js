import { clamp, smoothstep } from './util.js';

const BOWL_PITCH = 661.6;
const SONG_SECONDS = 0.46;
const SONG_REST = 15;
const PENTATONIC = [0, 2, 4, 7, 9];
const CHORDS = [[-3, 4, 11, 12], [-7, 0, 5, 9], [-12, 0, 7, 16], [-5, 2, 9, 14]];
const PHRASES = [
  [[5, 0, 3], [6, 3, 1], [7, 4, 4], [8, 8, 3], [7, 11, 1], [6, 12, 4]],
  [[7, 0, 3], [6, 3, 1], [5, 4, 4], [3, 8, 2], [4, 10, 2], [5, 12, 4]],
  [[9, 0, 4], [10, 4, 2], [9, 6, 2], [8, 8, 3], [7, 11, 1], [5, 12, 4]],
  [[5, 0, 2], [7, 2, 2], [9, 4, 6], [8, 10, 2], [7, 12, 4]],
];
const MOODS = {
  title: { root: 0, tempo: 62, pluck: 0.55, flute: 0.75, drone: 0.4, pad: 1 },
  lukla: { root: 0, tempo: 76, pluck: 0.85, flute: 0.6, drone: 0.05, pad: 0.8 },
  phakding: { root: 0, tempo: 74, pluck: 0.75, flute: 0.55, drone: 0.1, pad: 0.8 },
  namche: { root: 2, tempo: 78, pluck: 0.9, flute: 0.55, drone: 0.15, pad: 0.8 },
  tengboche: { root: -2, tempo: 60, pluck: 0.35, flute: 0.6, drone: 1, pad: 1 },
  dingboche: { root: -3, tempo: 64, pluck: 0.4, flute: 0.4, drone: 0.45, pad: 0.9 },
  lobuche: { root: -5, tempo: 56, pluck: 0.16, flute: 0.25, drone: 0.8, pad: 0.8 },
  gorakshep: { root: -7, tempo: 52, pluck: 0.1, flute: 0.3, drone: 0.9, pad: 0.7 },
  basecamp: { root: 0, tempo: 60, pluck: 0.3, flute: 0.4, drone: 0.4, pad: 1 },
};

export class Score {
  constructor(context, output, reverb, noiseBuffer, samples, voices) {
    this.context = context;
    this.samples = samples;
    this.voices = voices;
    this.presence = 0;
    this.sceneTimer = 40;
    this.restTimer = 0;
    this.noiseBuffer = noiseBuffer;
    this.bus = context.createGain();
    this.bus.gain.value = 0.9;
    this.bus.connect(output);
    this.wet = context.createGain();
    this.wet.gain.value = 0.75;
    this.wet.connect(this.bus);
    this.space = context.createGain();
    this.space.connect(reverb);
    this.strings = new Map();
    this.step = 0;
    this.nextTime = 0;
    this.silence = 0;
    this.finaleStart = null;
    this.phrase = 0;
    this.drone = this.buildDrone();
  }

  frequency(semitone) {
    return 146.83 * 2 ** ((semitone + (this.mood?.root ?? 0)) / 12);
  }

  degree(index) {
    return PENTATONIC[((index % 5) + 5) % 5] + 12 * Math.floor(index / 5);
  }

  buildDrone() {
    const { context } = this;
    const gain = context.createGain();
    gain.gain.value = 0;
    const formants = [[205, 2.2, 0.8], [620, 6, 0.8], [1250, 12, 0.6]].map(([frequency, quality, level]) => {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = quality;
      const mix = context.createGain();
      mix.gain.value = level;
      filter.connect(mix);
      mix.connect(gain);
      return filter;
    });
    const voices = [-24, -23.93, -17, -12.05].map((semitone) => {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.value = 146.83 * 2 ** (semitone / 12);
      for (const filter of formants) oscillator.connect(filter);
      oscillator.start();
      return { oscillator, semitone };
    });
    gain.connect(this.bus);
    gain.connect(this.space);
    return { gain, formants, voices };
  }

  route(node, wet = 0.6, pan = 0) {
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    node.connect(panner);
    panner.connect(this.bus);
    const send = this.context.createGain();
    send.gain.value = wet;
    panner.connect(send);
    send.connect(this.space);
  }

  envelope(at, attack, hold, release, volume) {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + attack);
    gain.gain.setValueAtTime(volume, at + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
    return gain;
  }

  pad(frequencies, at, length, volume, brightness = 700) {
    const { context } = this;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(brightness * 0.5, at);
    filter.frequency.linearRampToValueAtTime(brightness, at + length * 0.5);
    filter.frequency.linearRampToValueAtTime(brightness * 0.45, at + length * 1.4);
    const gain = this.envelope(at, length * 0.4, length * 0.35, length * 0.75, volume);
    for (const frequency of frequencies) {
      for (const detune of [-7, 6]) {
        const oscillator = context.createOscillator();
        oscillator.type = 'sawtooth';
        oscillator.frequency.value = frequency;
        oscillator.detune.value = detune;
        oscillator.connect(filter);
        oscillator.start(at);
        oscillator.stop(at + length * 1.55);
      }
    }
    filter.connect(gain);
    this.route(gain, 0.8);
  }

  stringBuffer(frequency) {
    const key = Math.round(frequency * 4);
    if (this.strings.has(key)) return this.strings.get(key);
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, Math.floor(sampleRate * 2.2), sampleRate);
    const data = buffer.getChannelData(0);
    const period = Math.max(2, Math.round(sampleRate / frequency));
    for (let i = 0; i < period; i++) data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin((i / period) * Math.PI));
    const decay = 0.4985 - Math.min(0.004, frequency / 400000);
    for (let i = period; i < data.length; i++) data[i] = (data[i - period] + data[i - period + 1]) * decay;
    this.strings.set(key, buffer);
    return buffer;
  }

  pluck(frequency, at, volume, pan = 0) {
    const source = this.context.createBufferSource();
    source.buffer = this.stringBuffer(frequency);
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    const gain = this.envelope(at, 0.003, 0.3, 1.8, volume);
    source.connect(filter);
    filter.connect(gain);
    this.route(gain, 0.45, pan);
    source.start(at);
    source.stop(at + 2.2);
  }

  flute(frequency, at, length, volume, bend = 0) {
    const { context } = this;
    const gain = this.envelope(at, Math.min(0.16, length * 0.3), length * 0.55, length * 0.5 + 0.25, volume);
    const vibrato = context.createOscillator();
    vibrato.frequency.value = 5.1;
    const depth = context.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(frequency * 0.011, at + Math.min(0.9, length));
    vibrato.connect(depth);
    vibrato.start(at);
    vibrato.stop(at + length * 1.6 + 0.4);
    for (const [ratio, level, type] of [[1, 1, 'sine'], [2, 0.23, 'sine'], [3, 0.07, 'triangle']]) {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency * ratio * 0.965, at);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * ratio, at + 0.11);
      if (bend) oscillator.frequency.linearRampToValueAtTime(frequency * ratio * 2 ** (bend / 12), at + length * 1.3);
      depth.connect(oscillator.frequency);
      const mix = context.createGain();
      mix.gain.value = level;
      oscillator.connect(mix);
      mix.connect(gain);
      oscillator.start(at);
      oscillator.stop(at + length * 1.6 + 0.4);
    }
    const breath = context.createBufferSource();
    breath.buffer = this.noiseBuffer;
    breath.loop = true;
    const tone = context.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = frequency * 2;
    tone.Q.value = 2.5;
    const air = context.createGain();
    air.gain.value = 0.16;
    breath.connect(tone);
    tone.connect(air);
    air.connect(gain);
    breath.start(at, Math.random() * 2);
    breath.stop(at + length * 1.6 + 0.4);
    this.route(gain, 0.95, 0.18);
  }

  bowl(frequency, at, volume) {
    if (this.samples.has('bowl')) {
      const source = this.context.createBufferSource();
      source.buffer = this.samples.pick('bowl');
      source.playbackRate.value = frequency / BOWL_PITCH;
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(volume * 1.7, at);
      gain.gain.setTargetAtTime(0, at + 2.5, 2.2);
      source.connect(gain);
      this.route(gain, 0.7, -0.2);
      source.start(at);
      source.stop(at + 15);
      return;
    }
    for (const [ratio, level, seconds] of [[1, 1, 8], [1.006, 0.7, 8], [2.71, 0.42, 5], [5.15, 0.18, 2.6]]) {
      const oscillator = this.context.createOscillator();
      oscillator.frequency.value = frequency * ratio;
      const gain = this.envelope(at, 0.012, 0.01, seconds, volume * level);
      oscillator.connect(gain);
      this.route(gain, 0.8, -0.2);
      oscillator.start(at);
      oscillator.stop(at + seconds + 0.1);
    }
  }

  drum(at, volume, frequency = 74) {
    const oscillator = this.context.createOscillator();
    oscillator.frequency.setValueAtTime(frequency * 1.9, at);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.6, at + 0.24);
    const gain = this.envelope(at, 0.004, 0.03, 0.55, volume);
    oscillator.connect(gain);
    this.route(gain, 0.35);
    oscillator.start(at);
    oscillator.stop(at + 0.7);
    const skin = this.context.createBufferSource();
    skin.buffer = this.noiseBuffer;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const slap = this.envelope(at, 0.002, 0.005, 0.09, volume * 0.5);
    skin.connect(filter);
    filter.connect(slap);
    this.route(slap, 0.3);
    skin.start(at, Math.random());
    skin.stop(at + 0.15);
  }

  horn(at, length, volume, semitone = -24) {
    const { context } = this;
    const base = this.frequency(semitone);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(90, at);
    filter.frequency.exponentialRampToValueAtTime(620, at + length * 0.5);
    filter.frequency.exponentialRampToValueAtTime(110, at + length);
    const gain = this.envelope(at, length * 0.35, length * 0.25, length * 0.5, volume);
    for (const ratio of [1, 1.007, 1.5]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(base * ratio * 0.94, at);
      oscillator.frequency.linearRampToValueAtTime(base * ratio, at + length * 0.3);
      oscillator.connect(filter);
      oscillator.start(at);
      oscillator.stop(at + length * 1.2);
    }
    filter.connect(gain);
    this.route(gain, 0.9);
  }

  pulse(frequency, at, volume) {
    const oscillator = this.context.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = frequency;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, at);
    filter.frequency.exponentialRampToValueAtTime(170, at + 0.2);
    const gain = this.envelope(at, 0.008, 0.05, 0.2, volume);
    oscillator.connect(filter);
    filter.connect(gain);
    this.route(gain, 0.25);
    oscillator.start(at);
    oscillator.stop(at + 0.35);
  }

  hush(seconds) {
    this.silence = seconds;
    const now = this.context.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(0.0001, now, 0.06);
    this.bus.gain.setTargetAtTime(0.9, now + seconds, 0.4);
  }

  feature(seconds) {
    this.sceneTimer = Math.max(this.sceneTimer, seconds);
  }

  relief() {
    const at = this.context.currentTime + 0.4;
    this.bowl(this.frequency(12), at, 0.07);
    this.pad([-12, 0, 7, 16].map((n) => this.frequency(n)), at, 5, 0.03, 900);
    this.feature(16);
  }

  followScene(state, dt) {
    this.sceneTimer = Math.max(0, this.sceneTimer - dt);
    if (this.sceneTimer > 0) this.restTimer = 34 + Math.random() * 26;
    else {
      this.restTimer -= dt;
      if (this.restTimer <= 0) this.sceneTimer = 26;
    }
    const wanted = state.danger || state.finale || state.scripted ? 1 : this.sceneTimer > 0 ? 1 : state.dread > 0.45 ? 0.6 : 0;
    this.presence += (wanted - this.presence) * Math.min(1, dt * (wanted > this.presence ? 0.9 : 0.35));
  }

  arrival() {
    this.feature(38);
    const at = this.context.currentTime + 0.05;
    this.horn(at, 4.2, 0.11);
    this.bowl(this.frequency(12), at + 0.3, 0.075);
  }

  beginFinale() {
    this.finaleStart = this.context.currentTime;
    this.step = 0;
    this.nextTime = this.finaleStart + SONG_REST;
    this.hush(3.5);
    this.playFatherSong(6, this.finaleStart + 5.5, 0.62);
  }

  reset() {
    this.sceneTimer = 40;
    this.finaleStart = null;
  }

  update(state, dt) {
    const now = this.context.currentTime;
    this.followScene(state, dt);
    this.mood = MOODS[state.place];
    const droneLevel = state.finale ? 0 : (this.mood.drone * 0.05 + state.dread * 0.08) * (state.paused ? 0.4 : 1) * (state.dread * 0.4 + this.presence * 0.6);
    this.drone.gain.gain.setTargetAtTime(droneLevel, now, 1.2);
    this.drone.formants[1].frequency.setTargetAtTime(620 + Math.sin(now * 0.23) * 210, now, 0.3);
    this.drone.formants[2].frequency.setTargetAtTime(1350 + Math.sin(now * 0.41) * 420, now, 0.3);
    this.drone.voices.forEach(({ oscillator, semitone }, i) => {
      oscillator.frequency.setTargetAtTime(this.frequency(semitone + (i === 2 ? -state.dread : 0)), now, 1.5);
    });
    if (this.nextTime < now - 0.5) this.nextTime = now + 0.1;
    while (this.nextTime < now + 0.25) {
      const seconds = 30 / (state.danger ? 96 : this.mood.tempo);
      if (state.finale) this.playFinale(this.nextTime, seconds, state);
      else if (!state.paused && this.presence > 0.12) this.playStep(this.nextTime, seconds, state);
      this.nextTime += seconds;
      this.step += 1;
    }
  }

  playStep(at, seconds, state) {
    const inBar = this.step % 8;
    const bar = Math.floor(this.step / 8);
    const chord = CHORDS[bar % 4];
    const { mood } = this;
    const warmth = 1 - state.dread;
    if (inBar === 0) {
      if (state.dread > 0.55) this.pad([-24, -12, -11, -6].map((n) => this.frequency(n)), at, seconds * 8, 0.034, 420);
      else this.pad(chord.map((n) => this.frequency(n)), at, seconds * 8, 0.024 * mood.pad * (0.5 + warmth * 0.5), 480 + warmth * 520);
    }
    if (state.danger) {
      const riff = [0, 0, 1, 0, 0, 3, 1, 0][inBar];
      this.pulse(this.frequency(-24 + riff), at, 0.1);
      if (state.yeti ? [0, 3, 4, 6].includes(inBar) : [0, 3, 6].includes(inBar)) this.drum(at, inBar === 0 ? 0.42 : 0.25, state.yeti ? 58 : 82);
      if (state.yeti && inBar === 0 && bar % 2 === 0) this.horn(at, seconds * 9, 0.13, -23);
      return;
    }
    if (Math.random() < mood.pluck * warmth * [1, 0.35, 0.7, 0.5, 0.85, 0.35, 0.7, 0.4][inBar]) {
      const note = chord[(inBar * 3 + bar) % 4];
      this.pluck(this.frequency(note + 12), at + Math.random() * 0.014, 0.17 * (inBar === 0 ? 1.2 : 0.9), Math.sin(this.step) * 0.4);
    }
    if (this.step % 32 === 0 && (mood.drone > 0.3 || state.dread > 0.3)) this.bowl(this.frequency(state.dread > 0.5 ? 13 : 12), at, 0.05);
    if (this.step % 16 === 0 && Math.random() < mood.flute * (0.55 + warmth * 0.45)) {
      this.playPhrase(PHRASES[this.phrase++ % 4], at, seconds, 0.075, state.dread > 0.45 ? -1 : 0);
    }
  }

  playFatherSong(noteCount, at = this.context.currentTime + 0.5, volume = 0.5) {
    const notes = PHRASES[0].slice(0, noteCount).map(([degree, start, length]) => ({ frequency: this.frequency(this.degree(degree) - 12), start, length }));
    const output = this.context.createGain();
    this.route(output, 0.5, -0.12);
    this.voices.hum({ notes, seconds: SONG_SECONDS, at, volume, output });
  }

  playPhrase(phrase, at, seconds, volume, bend = 0, octave = 0) {
    for (const [degree, start, length] of phrase) this.flute(this.frequency(this.degree(degree) + octave), at + start * seconds, length * seconds, volume, bend);
  }

  playFinale(at, seconds, state) {
    const t = at - this.finaleStart - SONG_REST + 4;
    const inBar = this.step % 8;
    const bar = Math.floor(this.step / 8);
    const swell = smoothstep(4, 30, t);
    const chord = state.settled && bar % 4 === 0 ? CHORDS[2] : CHORDS[bar % 4];
    if (inBar === 0) {
      this.pad(chord.map((n) => this.frequency(n)), at, seconds * 8, 0.022 + swell * 0.024, 520 + swell * 1300);
      if (swell > 0.7) this.pad(chord.slice(1).map((n) => this.frequency(n + 12)), at, seconds * 8, 0.014, 1900);
      if (bar % 4 === 0) this.bowl(this.frequency(12), at, 0.07);
      if (swell > 0.5) this.drum(at, 0.12 + swell * 0.14, 62);
    }
    if (swell > 0.12 && Math.random() < clamp(0.3 + swell, 0, 0.95)) this.pluck(this.frequency(chord[(inBar * 3 + bar) % 4] + 12), at, 0.09 + swell * 0.08, Math.sin(this.step) * 0.5);
    if (this.step % 16 === 0 && bar >= 2) {
      const phrase = PHRASES[(bar / 2 - 1) % 4];
      this.playPhrase(phrase, at, seconds, 0.07 + swell * 0.02);
      if (swell > 0.8) this.playPhrase(phrase, at, seconds, 0.03, 0, 12);
    }
  }
}
