import { Score } from './Music.js';
import { Samples } from './Samples.js';
import { Voices } from './Voices.js';
import { clamp, lerp, smoothstep } from './util.js';

const OPEN_AIR = 19000;
const CLIFF_ECHO_SECONDS = 0.46;

export class GameAudio {
  constructor(game) {
    this.game = game;
    this.context = null;
    this.muted = false;
    this.levels = { music: 1, sound: 1 };
    this.clarity = 0;
    this.syllable = null;
    this.chantTimer = 0;
    this.steps = 0;
    this.wasInDanger = false;
    this.heartTimer = 0;
    this.listen();
  }

  start() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const limiter = context.createDynamicsCompressor();
    this.master.connect(limiter);
    limiter.threshold.value = -14;
    limiter.ratio.value = 5;
    const ceiling = context.createDynamicsCompressor();
    ceiling.threshold.value = -5;
    ceiling.knee.value = 0;
    ceiling.ratio.value = 20;
    ceiling.attack.value = 0.001;
    ceiling.release.value = 0.12;
    const trim = context.createGain();
    trim.gain.value = 0.82;
    limiter.connect(ceiling);
    ceiling.connect(trim);
    trim.connect(context.destination);
    this.output = trim;
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = buffer.getChannelData(0);
    const pink = [0, 0, 0];
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      pink[0] = 0.99765 * pink[0] + white * 0.099046;
      pink[1] = 0.963 * pink[1] + white * 0.2965164;
      pink[2] = 0.57 * pink[2] + white * 1.0526913;
      data[i] = (pink[0] + pink[1] + pink[2] + white * 0.1848) * 0.42;
    }
    this.noiseBuffer = buffer;
    this.veil = context.createBiquadFilter();
    this.veil.type = 'lowpass';
    this.veil.frequency.value = OPEN_AIR;
    this.veil.Q.value = 0.4;
    this.veil.connect(this.master);
    this.soundBus = context.createGain();
    this.soundBus.gain.value = this.levels.sound;
    this.soundBus.connect(this.veil);
    this.musicBus = context.createGain();
    this.musicBus.gain.value = this.levels.music;
    this.musicBus.connect(this.veil);
    this.body = context.createGain();
    this.body.gain.value = this.levels.sound;
    this.body.connect(this.master);
    this.effects = context.createGain();
    this.effects.connect(this.soundBus);
    this.reverb = this.buildReverb(this.soundBus, 2.2);
    this.send = context.createGain();
    this.send.gain.value = 0.32;
    this.send.connect(this.reverb);
    this.buildEcho();
    this.samples = new Samples(context);
    this.voices = new Voices(context, buffer);
    this.score = new Score(context, this.musicBus, this.buildReverb(this.musicBus, 3.2), buffer, this.samples, this.voices);
    this.windSides = [-0.75, 0.75].map((pan) => ({
      low: this.loop('bandpass', 130, 0.6, 0, pan), body: this.loop('bandpass', 420, 0.7, 0, pan), whistle: this.loop('bandpass', 980, 14, 0, pan), swell: 0.5, target: 0.5, timer: 0,
    }));
    this.hiss = this.loop('highpass', 5200, 0.4);
    this.tinnitus = this.buildTinnitus();
    this.murmur = context.createGain();
    this.murmur.gain.value = 0;
    this.murmur.connect(this.soundBus);
    this.murmur.connect(this.send);
    this.chantOutput = context.createGain();
    this.chantOutput.gain.value = 1;
    this.chantOutput.connect(this.soundBus);
    this.chantOutput.connect(this.send);
    this.flags = this.loop('highpass', 2400, 0.5, 9);
    this.rotor = this.loop('lowpass', 240, 1, 12);
    this.river = this.loop('bandpass', 700, 0.5);
    this.water = context.createGain();
    this.water.gain.value = 0;
    this.water.connect(this.soundBus);
    this.samples.ready.then(() => this.startRiver());
    this.slide = this.loop('lowpass', 130, 0.8);
    this.breathTimer = 1;
    this.inhaling = true;
    this.bellTimer = 4;
  }

  startRiver() {
    if (!this.samples.has('river')) return;
    const source = this.context.createBufferSource();
    source.buffer = this.samples.seamless('river');
    source.loop = true;
    source.connect(this.water);
    source.start();
  }

  buildEcho() {
    const { context } = this;
    this.echo = context.createGain();
    this.echo.gain.value = 0;
    const delay = context.createDelay(1);
    delay.delayTime.value = CLIFF_ECHO_SECONDS;
    const feedback = context.createGain();
    feedback.gain.value = 0.38;
    const distance = context.createBiquadFilter();
    distance.type = 'lowpass';
    distance.frequency.value = 1700;
    this.send.connect(this.echo);
    this.echo.connect(delay);
    delay.connect(distance);
    distance.connect(feedback);
    feedback.connect(delay);
    distance.connect(this.soundBus);
  }

  buildTinnitus() {
    const { context } = this;
    const gain = context.createGain();
    gain.gain.value = 0;
    for (const [frequency, level] of [[6150, 1], [6171, 0.7], [8240, 0.25]]) {
      const oscillator = context.createOscillator();
      oscillator.frequency.value = frequency;
      const mix = context.createGain();
      mix.gain.value = level;
      oscillator.connect(mix);
      mix.connect(gain);
      oscillator.start();
    }
    gain.connect(this.body);
    return gain;
  }

  setLevel(name, value) {
    this.levels[name] = value;
    if (!this.context) return;
    const now = this.context.currentTime;
    const buses = name === 'music' ? [this.musicBus] : [this.soundBus, this.body];
    for (const bus of buses) bus.gain.setTargetAtTime(value, now, 0.05);
  }

  sample(name, { volume, rate = 1, pan = 0, delay = 0 }) {
    if (!this.context || !this.samples.has(name)) return false;
    const source = this.context.createBufferSource();
    source.buffer = this.samples.pick(name);
    source.playbackRate.value = rate;
    const gain = this.context.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    this.place(gain, pan);
    source.start(this.context.currentTime + delay);
    return true;
  }

  footstep(running, tile) {
    const { player, jobs, inventory, map } = this.game;
    const foot = (this.steps += 1) % 2 ? -0.09 : 0.09;
    const force = (running ? 1.45 : 1) * (0.85 + Math.random() * 0.3);
    if (tile === 'ladder') {
      this.metal(430 + Math.random() * 120, 0.07 * force, foot);
      this.tone({ frequency: 95, to: 60, duration: 0.12, volume: 0.1 * force, pan: foot });
    } else if (tile === 'bridge') {
      this.noise({ duration: 0.12, volume: 0.2 * force, from: 420, to: 160, quality: 2.4, pan: foot });
      this.tone({ frequency: 118 + Math.random() * 30, to: 72, duration: 0.13, volume: 0.13 * force, pan: foot });
      if (Math.random() < 0.45) this.creak(foot);
    } else if (map.zoneAt(player.x).snow > 0.35 && this.sample('snow', { volume: 0.55 * force, rate: 0.88 + Math.random() * 0.24, pan: foot })) {
      this.tone({ frequency: 82, to: 48, duration: 0.09, volume: 0.07 * force, pan: foot });
    } else {
      this.tone({ frequency: 105 + Math.random() * 20, to: 52, duration: 0.08, volume: 0.13 * force, pan: foot });
      for (let i = 0; i < 5; i++) this.noise({ duration: 0.03 + Math.random() * 0.03, volume: (0.05 + Math.random() * 0.09) * force, from: 1500 + Math.random() * 2600, quality: 2.5, attack: 0.002, delay: Math.random() * 0.09, pan: foot });
    }
    this.noise({ duration: 0.16, volume: 0.022 * force, type: 'highpass', from: 3200, to: 2300, attack: 0.05, delay: 0.06, pan: -foot });
    if (inventory.selected === 'poles' && !running && this.steps % 2 && tile !== 'bridge') this.metal(2100 + Math.random() * 260, 0.016, foot * 4, 0.05);
    if (jobs.carryLoad && this.steps % 2) this.creak(-foot);
  }

  creak(pan) {
    this.tone({ frequency: 190 + Math.random() * 130, to: 260 + Math.random() * 170, duration: 0.2 + Math.random() * 0.16, volume: 0.016, type: 'sawtooth', attack: 0.07, pan });
  }

  iceGroan(pan) {
    const pitch = 70 + Math.random() * 50;
    this.tone({ frequency: pitch * 1.6, to: pitch, duration: 2.6, volume: 0.13, type: 'triangle', attack: 0.5, pan });
    this.tone({ frequency: 1900, to: 240, duration: 0.3, volume: 0.06, attack: 0.002, delay: 0.9 + Math.random(), pan });
    this.noise({ duration: 0.12, volume: 0.16, from: 2600, to: 500, quality: 1.4, attack: 0.002, delay: 0.9, pan });
  }

  villageLife(pan) {
    const kind = Math.random();
    if (kind < 0.35) for (let i = 0; i < 4; i++) this.metal(1500 + (i % 2) * 40, 0.014, pan, i * 0.55);
    else if (kind < 0.7) for (let i = 0; i < 6; i++) this.voices.sing({ sounds: [[['a', 'e', 'o', 'u'][Math.floor(Math.random() * 4)], 1]], frequency: 120 + Math.random() * 60, at: this.context.currentTime + i * 0.2, duration: 0.15, volume: 0.05, output: this.send, pan });
    else this.metal(1180 + Math.random() * 300, 0.03, pan);
  }

  buildReverb(output, seconds) {
    const { context } = this;
    const length = Math.floor(context.sampleRate * seconds);
    const impulse = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      let smooth = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        smooth = lerp(Math.random() * 2 - 1, smooth, 0.25 + t * 0.6);
        data[i] = smooth * (1 - t) ** 2.6;
      }
    }
    const reverb = context.createConvolver();
    reverb.buffer = impulse;
    reverb.connect(output);
    return reverb;
  }

  place(gain, pan, inner = false) {
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    panner.connect(inner ? this.body : this.effects);
    if (!inner) panner.connect(this.send);
  }

  side(x) {
    return clamp((x - this.game.player.x) / 620, -0.9, 0.9);
  }

  metal(frequency, volume, pan = 0, delay = 0) {
    for (const [ratio, level, seconds] of [[1, 1, 1.3], [2.76, 0.5, 0.8], [5.4, 0.26, 0.4]]) this.tone({ frequency: frequency * ratio, duration: seconds, volume: volume * level, attack: 0.002, pan, delay });
  }

  growl({ volume, duration, frequency, pan = 0 }) {
    if (!this.context) return;
    const { context } = this;
    const at = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + duration * 0.22);
    gain.gain.setValueAtTime(volume, at + duration * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    const rasp = context.createGain();
    rasp.gain.value = 0.55;
    const flutter = context.createOscillator();
    flutter.type = 'triangle';
    flutter.frequency.setValueAtTime(23, at);
    flutter.frequency.linearRampToValueAtTime(34, at + duration * 0.4);
    flutter.frequency.linearRampToValueAtTime(15, at + duration);
    const depth = context.createGain();
    depth.gain.value = 0.45;
    flutter.connect(depth);
    depth.connect(rasp.gain);
    for (const [center, quality, level] of [[210, 3, 1], [520, 4, 0.8], [1150, 5, 0.35]]) {
      const formant = context.createBiquadFilter();
      formant.type = 'bandpass';
      formant.Q.value = quality;
      formant.frequency.setValueAtTime(center * 0.7, at);
      formant.frequency.linearRampToValueAtTime(center * 1.35, at + duration * 0.35);
      formant.frequency.linearRampToValueAtTime(center * 0.6, at + duration);
      const mix = context.createGain();
      mix.gain.value = level;
      formant.connect(mix);
      mix.connect(rasp);
      for (const ratio of [1, 1.03, 0.503]) {
        const voice = context.createOscillator();
        voice.type = 'sawtooth';
        voice.frequency.setValueAtTime(frequency * ratio, at);
        voice.frequency.linearRampToValueAtTime(frequency * ratio * 1.5, at + duration * 0.35);
        voice.frequency.exponentialRampToValueAtTime(frequency * ratio * 0.6, at + duration);
        voice.connect(formant);
        voice.start(at);
        voice.stop(at + duration + 0.05);
      }
      const air = context.createBufferSource();
      air.buffer = this.noiseBuffer;
      air.connect(formant);
      air.start(at, Math.random());
      air.stop(at + duration + 0.05);
    }
    flutter.start(at);
    flutter.stop(at + duration + 0.05);
    rasp.connect(gain);
    this.place(gain, pan);
  }

  loop(type, frequency, quality, flutter = 0, pan = 0) {
    const { context } = this;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = quality;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    if (flutter) {
      const chop = context.createGain();
      chop.gain.value = 0.5;
      const oscillator = context.createOscillator();
      oscillator.frequency.value = flutter;
      const depth = context.createGain();
      depth.gain.value = 0.5;
      oscillator.connect(depth);
      depth.connect(chop.gain);
      oscillator.start();
      filter.connect(chop);
      chop.connect(gain);
    } else {
      filter.connect(gain);
    }
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    panner.connect(this.soundBus);
    source.start(0, Math.random() * 3);
    return { filter, gain };
  }

  noise({ duration, volume, type = 'bandpass', from, to = from, quality = 1, attack = 0.01, delay = 0, pan = 0, inner = false }) {
    if (!this.context) return;
    const { context } = this;
    const at = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = quality;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(gain);
    this.place(gain, pan, inner);
    source.start(at, Math.random() * 3);
    source.stop(at + duration + 0.05);
  }

  tone({ frequency, to = frequency, duration, volume, type = 'sine', attack = 0.01, delay = 0, pan = 0, inner = false }) {
    if (!this.context) return;
    const { context } = this;
    const at = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(gain);
    this.place(gain, pan, inner);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.05);
  }

  listen() {
    const { events, map } = this.game;
    events.on('step', ({ running, tile }) => this.context && this.footstep(running, tile));
    events.on('inhale', () => this.noise({ duration: 1.5, volume: 0.17, from: 500, to: 1500, quality: 1.6, attack: 0.9, inner: true }));
    events.on('exhale', ({ good }) => {
      if (good) this.clarity = 2.6;
      this.noise({ duration: good ? 1.3 : 0.5, volume: 0.2, from: 1100, to: 320, quality: 1.2, attack: 0.08, inner: true });
    });
    events.on('breathComplete', () => {
      this.clarity = 6;
      this.score?.bowl(293.7, this.context.currentTime + 0.1, 0.13);
      this.score?.feature(18);
    });
    events.on('mantra', () => this.score?.hush(14));
    events.on('gnomeWindup', ({ x }) => this.tone({ frequency: 420, to: 760, duration: 0.5, volume: 0.09, type: 'triangle', attack: 0.25, pan: this.side(x) }));
    events.on('parry', ({ x }) => {
      this.metal(880, 0.2, this.side(x));
      this.score?.bowl(587.3, this.context.currentTime, 0.12);
    });
    events.on('swing', ({ kind }) => this.noise({ duration: kind === 'axe' ? 0.34 : 0.16, volume: 0.16, from: kind === 'axe' ? 400 : 900, to: kind === 'axe' ? 1300 : 2200, quality: 1.5, attack: kind === 'axe' ? 0.2 : 0.04, delay: kind === 'axe' ? 0.16 : 0 }));
    events.on('strike', ({ kind }) => {
      this.noise({ duration: 0.16, volume: 0.3, type: 'lowpass', from: kind === 'axe' ? 700 : 1300, to: 120 });
      if (kind === 'axe') this.tone({ frequency: 1300, to: 900, duration: 0.24, volume: 0.05, type: 'triangle' });
    });
    events.on('hit', ({ amount }) => {
      this.tone({ frequency: 130, to: 42, duration: 0.3, volume: clamp(0.2 + amount * 0.014, 0, 0.6) });
      this.heart(0.5);
    });
    events.on('dig', () => {
      for (let i = 0; i < 7; i++) {
        this.noise({ duration: 0.08, volume: 0.13, from: 2100, to: 700, quality: 4, delay: 0.1 + i * 0.17 + Math.random() * 0.06 });
        this.tone({ frequency: 1700 + Math.random() * 700, to: 1100, duration: 0.07, volume: 0.028, type: 'square', delay: 0.1 + i * 0.17 });
      }
    });
    events.on('yeti', () => {
      const pan = this.side(this.game.monsters.yeti?.x ?? this.game.player.x);
      this.growl({ volume: 0.5, duration: 2.9, frequency: 66, pan });
      this.tone({ frequency: 48, to: 27, duration: 3.2, volume: 0.6, attack: 0.04 });
    });
    events.on('reveal', () => this.score?.hush(2.4));
    events.on('zone', () => this.score?.arrival());
    events.on('start', () => this.score?.reset());
    events.on('page', () => {
      this.noise({ duration: 0.35, volume: 0.1, type: 'highpass', from: 2400, to: 5200, attack: 0.06 });
      this.score?.playFatherSong(this.game.pages.length);
    });
    events.on('avalanche', () => {
      this.score?.hush(5);
      this.noise({ duration: 1.1, volume: 0.65, type: 'lowpass', from: 2600, to: 70, attack: 0.004, pan: 0.6 });
    });
    events.on('caravan', () => {
      this.score?.feature(24);
      [0, 0.5, 0.9, 1.5].forEach((delay, i) => this.metal(620 + (i % 2) * 130, 0.06, 0.6, delay));
    });
    events.on('yetiStep', ({ x, distance }) => {
      const volume = clamp(1 - distance / 900, 0.15, 1);
      const pan = this.side(x);
      this.tone({ frequency: 68, to: 27, duration: 0.42, volume: 0.62 * volume, pan });
      this.noise({ duration: 0.3, volume: 0.24 * volume, from: 900, to: 300, attack: 0.03, pan });
    });
    events.on('yetiStrike', () => {
      this.growl({ volume: 0.42, duration: 0.9, frequency: 92 });
      this.noise({ duration: 0.5, volume: 0.5, type: 'lowpass', from: 900, to: 70 });
    });
    events.on('smoke', ({ size }) => this.noise({ duration: 0.9 + size * 0.2, volume: 0.1 + size * 0.03, from: 1700, to: 260, quality: 0.7, attack: 0.1 }));
    events.on('splash', () => {
      this.noise({ duration: 1.5, volume: 0.18, type: 'highpass', from: 3600, to: 1900, attack: 0.02 });
      this.tone({ frequency: 920, to: 610, duration: 0.3, volume: 0.09, type: 'triangle' });
    });
    events.on('clink', () => this.tone({ frequency: 1450, to: 1080, duration: 0.24, volume: 0.07, type: 'triangle' }));
    events.on('pickup', () => this.tone({ frequency: 520, to: 780, duration: 0.18, volume: 0.09, type: 'triangle' }));
    events.on('load', () => this.noise({ duration: 0.3, volume: 0.28, type: 'lowpass', from: 420, to: 110 }));
    events.on('sip', () => [0, 0.26].forEach((delay) => this.tone({ frequency: 230, to: 330, duration: 0.12, volume: 0.13, delay })));
    events.on('eat', () => [0, 0.2, 0.4].forEach((delay) => this.noise({ duration: 0.09, volume: 0.13, from: 1300, to: 600, delay })));
    events.on('money', ({ amount }) => [0, 0.08].forEach((delay, i) => this.tone({ frequency: (amount > 0 ? [1180, 1570] : [1180, 890])[i], duration: 0.26, volume: 0.06, type: 'triangle', delay })));
    events.on('inject', () => {
      this.noise({ duration: 0.22, volume: 0.13, type: 'highpass', from: 5200, to: 3300 });
      this.tone({ frequency: 196, to: 392, duration: 1.7, volume: 0.13, attack: 0.5, delay: 0.15 });
    });
    events.on('phoneToggle', () => this.tone({ frequency: 860, duration: 0.07, volume: 0.05 }));
    events.on('dial', () => [941, 1336, 697, 1209].forEach((frequency, i) => this.tone({ frequency, duration: 0.11, volume: 0.06, delay: i * 0.14 })));
    events.on('ring', () => this.tone({ frequency: 425, duration: 0.42, volume: 0.05, attack: 0.03 }));
    events.on('callEnd', () => [0, 0.24, 0.48].forEach((delay) => this.tone({ frequency: 425, duration: 0.15, volume: 0.06, delay })));
    events.on('bless', () => [880, 1174.7, 1760].forEach((frequency, i) => this.tone({ frequency, duration: 2.8, volume: 0.045, delay: i * 0.05 })));
    events.on('falseStep', ({ closeness }) => this.noise({ duration: 0.2, volume: 0.07 + closeness * 0.15, from: 1300, to: 520, quality: 0.8, attack: 0.04 }));
    events.on('whisper', () => {
      for (let i = 0; i < 9; i++) {
        this.noise({ duration: 0.14 + Math.random() * 0.16, volume: 0.06 + Math.random() * 0.06, from: 1500 + Math.random() * 1900, to: 1100 + Math.random() * 1300, quality: 5, attack: 0.05, delay: i * 0.21 + Math.random() * 0.09 });
      }
    });
    events.on('gust', () => this.noise({ duration: 3.6, volume: 0.24, from: 300, to: 950, quality: 1.6, attack: 1.4 }));
    events.on('death', () => this.tone({ frequency: 98, to: 36, duration: 3.6, volume: 0.34, attack: 0.2 }));
    events.on('finale', () => this.score?.beginFinale());
  }

  heart(volume) {
    this.tone({ frequency: 66, to: 40, duration: 0.15, volume, inner: true });
    this.tone({ frequency: 57, to: 36, duration: 0.17, volume: volume * 0.72, delay: 0.19, inner: true });
  }

  updateScore({ zone, paused, dt }) {
    const { player, monsters, visions, ending, mode, dexamethasone, encounters, prologue } = this.game;
    const clear = dexamethasone.effect > 0 || mode !== 'play';
    const thin = clear ? 0 : smoothstep(52, 14, player.oxygenLevel);
    const threats = monsters.threats.some((monster) => monster.state !== 'scattered');
    const danger = threats && mode === 'play';
    if (this.wasInDanger && !danger && mode === 'play') this.score.relief();
    this.wasInDanger = danger;
    this.score.update({
      scripted: ['title', 'prologue', 'ended'].includes(mode),
      place: mode === 'title' ? 'title' : mode === 'prologue' ? (prologue.shot.place === 'father' ? 'gorakshep' : 'title') : zone.id, paused: paused || Boolean(encounters.avalanche) || mode === 'dead',
      dread: Math.max(thin, visions.current && !clear ? 0.5 : 0, prologue.shot?.eyes ? 0.8 : 0), danger, yeti: monsters.yetiActive,
      finale: ending.kind === 'stone', settled: mode === 'ended',
    }, dt);
  }

  playAmbience(dt, { set, zone, paused }) {
    const { map, player, encounters, mode, monsters } = this.game;
    const bridge = map.spans.reduce((best, span) => (span.kind === 'bridge' ? Math.min(best, Math.max(span.start - player.x, player.x - span.end, 0)) : best), 9999);
    const gorge = smoothstep(900, 0, bridge);
    const inside = map.isSafe(player.x) ? 1 : 0;
    const recorded = this.samples.has('river');
    set(this.water.gain, 0.85 * gorge * paused * (zone.index < 5 ? 1 : 0.35));
    set(this.river.gain.gain, (recorded ? 0.03 : 0.15) * gorge * paused);
    set(this.send.gain, 0.2 + gorge * 0.22 + (inside ? 0 : zone.index * 0.03));
    set(this.echo.gain, 0.1 + gorge * 0.35 - inside * 0.1);
    set(this.slide.gain.gain, encounters.rumble * 0.5 * paused);
    set(this.slide.filter.frequency, 90 + Math.max(0, encounters.front ?? 0) * 620);
    if (mode !== 'play') return;
    this.bellTimer -= dt;
    if (this.bellTimer > 0) return;
    if (encounters.caravan.length) {
      const [yak] = encounters.caravan;
      this.bellTimer = 0.42 + Math.random() * 0.2;
      this.metal(560 + Math.random() * 190, 0.075 * clamp(1 - Math.abs(yak.x - player.x) / 1100, 0.1, 1), this.side(yak.x));
      return;
    }
    this.bellTimer = 5 + Math.random() * 9;
    const pan = Math.random() * 1.6 - 0.8;
    if (monsters.threats.length) return;
    if (inside && zone.index < 7) this.villageLife(pan);
    else if (zone.night > 0.3) this.iceGroan(pan);
    else if (zone.index > 1) {
      const calls = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < calls; i++) this.sample('chough', { volume: 0.09 + Math.random() * 0.07, rate: 0.95 + Math.random() * 0.12, pan: clamp(pan + i * 0.15, -1, 1), delay: i * (0.5 + Math.random() * 0.4) });
    } else {
      for (let i = 0; i < 5; i++) this.tone({ frequency: 2600 + Math.random() * 900, to: 3300, duration: 0.09, volume: 0.022, delay: i * 0.12 + Math.random() * 0.05, pan });
    }
  }

  sing(dt, zone) {
    const { mantra, player, mode, monsters } = this.game;
    const now = this.context.currentTime;
    const { syllable } = mantra;
    if (syllable !== null && syllable !== this.syllable) {
      this.voices.chant({ index: syllable, frequency: this.score.frequency(-12), at: now + 0.02, duration: 0.5, volume: 0.95, output: this.chantOutput, singers: mantra.singers });
    }
    this.syllable = syllable;
    const distance = mantra.monastery ? Math.abs(player.x - mantra.monastery.x) : 9999;
    const near = mode === 'play' && zone.index === 3 && !monsters.threats.length ? smoothstep(1000, 160, distance) : 0;
    this.murmur.gain.setTargetAtTime(near * 0.5 * (syllable === null ? 1 : 0.3), now, 0.8);
    if (near <= 0) return;
    this.chantTimer -= dt;
    if (this.chantTimer > 0) return;
    const seconds = 0.62;
    this.chantTimer = seconds * 6.4;
    for (let i = 0; i < 6; i++) this.voices.chant({ index: i, frequency: this.score.frequency(-15), at: now + 0.05 + i * seconds, duration: seconds, volume: 0.9, output: this.murmur, singers: 3 });
  }

  updatePerception(dt, set) {
    const { player, mode, dexamethasone, stone } = this.game;
    this.clarity = Math.max(0, this.clarity - dt);
    const impaired = mode === 'play' && !stone.calm && dexamethasone.effect <= 0 ? smoothstep(42, 6, player.oxygenLevel) * (1 - smoothstep(0, 2, this.clarity) * 0.8) : mode === 'dead' ? 1 : 0;
    set(this.veil.frequency, OPEN_AIR * (620 / OPEN_AIR) ** impaired);
    set(this.tinnitus.gain, 0.011 * impaired ** 1.6);
  }

  updateWind(dt, { zone, set, quiet, paused }) {
    const { player, weather, breath, mantra } = this.game;
    const focus = breath.active ? 0.4 : mantra.monastery && zone.index === 3 ? 1 - 0.55 * smoothstep(1000, 160, Math.abs(player.x - mantra.monastery.x)) : 1;
    const shelter = focus * (player.sheltered ? 0.42 : player.crouching ? 0.75 : 1);
    const strength = (0.12 + zone.wind * 0.75 + weather.gust * 0.9) * quiet * paused * shelter;
    for (const side of this.windSides) {
      side.timer -= dt;
      if (side.timer <= 0) {
        side.timer = 0.8 + Math.random() * 3.4;
        side.target = 0.25 + Math.random() ** 1.6 * 0.95;
      }
      side.swell += (side.target - side.swell) * Math.min(1, dt * 0.9);
      const swell = Math.max(side.swell, weather.gust * 0.9);
      set(side.low.gain.gain, strength * swell * 0.13);
      set(side.body.gain.gain, strength * swell * 0.22);
      set(side.body.filter.frequency, 260 + swell * 420 + weather.gust * 380);
      set(side.whistle.gain.gain, Math.max(0, strength - 0.28) * swell ** 2 * 0.5);
      set(side.whistle.filter.frequency, 640 + swell * 620);
    }
    set(this.hiss.gain.gain, zone.snowfall * 0.035 * shelter * quiet * paused);
  }

  playBreathing(dt) {
    const { player, breath } = this.game;
    const effort = Math.max(player.running ? 0.55 : 0, smoothstep(60, 12, player.oxygenLevel));
    if (breath.active || effort < 0.12) return;
    this.breathTimer -= dt;
    if (this.breathTimer > 0) return;
    this.breathTimer = lerp(1.35, 0.52, effort);
    const duration = this.breathTimer * 0.85;
    if (this.inhaling) this.noise({ duration, volume: 0.03 + effort * 0.09, from: 900, to: 2100, quality: 1.8, attack: duration * 0.6, inner: true });
    else this.noise({ duration, volume: 0.04 + effort * 0.11, from: 1300, to: 480, quality: 1.3, attack: duration * 0.2, inner: true });
    this.inhaling = !this.inhaling;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.context.currentTime, 0.05);
    return this.muted;
  }

  update(dt) {
    if (!this.context) return;
    const { game } = this;
    const { player, map, weather, phone, ending, stone, mode, dexamethasone } = game;
    const now = this.context.currentTime;
    const set = (parameter, value) => parameter.setTargetAtTime(value, now, 0.35);
    const zone = map.zoneAt(player.x);
    const quiet = stone.calm ? 0.4 : 1;
    const paused = mode === 'paused' ? 0.3 : 1;
    this.updateWind(dt, { zone, set, quiet, paused });
    this.playAmbience(dt, { set, zone, paused });
    const nearest = map.props.reduce((best, prop) => (['flagline', 'chorten', 'stone', 'monastery'].includes(prop.type) ? Math.min(best, Math.abs(prop.x - player.x)) : best), 9999);
    set(this.flags.gain.gain, 0.045 * smoothstep(560, 60, nearest) * (0.4 + zone.wind) * paused);
    let rotor = 0;
    if (phone.arrival !== null && mode === 'play') rotor = 0.08 + (5 - phone.arrival) * 0.03;
    if (ending.kind === 'evacuation' && mode === 'cutscene') rotor = 0.32 * (1 - smoothstep(8, 12, ending.time));
    set(this.rotor.gain.gain, rotor);
    this.updateScore({ zone, paused: mode === 'paused', dt });
    this.sing(dt, zone);
    this.updatePerception(dt, set);
    if (mode !== 'play' || stone.calm || dexamethasone.effect > 0) return;
    this.playBreathing(dt);
    const strain = Math.max(smoothstep(36, 4, player.oxygenLevel), smoothstep(30, 5, player.health));
    if (strain <= 0) return;
    this.heartTimer -= dt;
    if (this.heartTimer > 0) return;
    this.heartTimer = 1.05 - strain * 0.52;
    this.heart(0.14 + strain * 0.34);
  }
}
