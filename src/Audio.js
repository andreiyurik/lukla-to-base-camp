import { Score } from './Music.js';
import { clamp, lerp, smoothstep } from './util.js';

export class GameAudio {
  constructor(game) {
    this.game = game;
    this.context = null;
    this.muted = false;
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
    limiter.connect(context.destination);
    this.output = limiter;
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    this.effects = context.createGain();
    this.effects.connect(this.master);
    this.reverb = this.buildReverb();
    this.send = context.createGain();
    this.send.gain.value = 0.32;
    this.send.connect(this.reverb);
    this.score = new Score(context, this.master, this.reverb, buffer);
    this.wind = this.loop('bandpass', 420, 0.7);
    this.howl = this.loop('bandpass', 900, 7);
    this.flags = this.loop('highpass', 2400, 0.5, 9);
    this.rotor = this.loop('lowpass', 240, 1, 12);
    this.river = this.loop('bandpass', 700, 0.5);
    this.slide = this.loop('lowpass', 130, 0.8);
    this.breathTimer = 1;
    this.inhaling = true;
    this.bellTimer = 4;
  }

  buildReverb() {
    const { context } = this;
    const length = Math.floor(context.sampleRate * 3.4);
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
    reverb.connect(this.master);
    return reverb;
  }

  place(gain, pan) {
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner);
    panner.connect(this.effects);
    panner.connect(this.send);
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

  loop(type, frequency, quality, flutter = 0) {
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
    gain.connect(this.master);
    source.start(0, Math.random() * 3);
    return { filter, gain };
  }

  noise({ duration, volume, type = 'bandpass', from, to = from, quality = 1, attack = 0.01, delay = 0, pan = 0 }) {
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
    this.place(gain, pan);
    source.start(at, Math.random() * 3);
    source.stop(at + duration + 0.05);
  }

  tone({ frequency, to = frequency, duration, volume, type = 'sine', attack = 0.01, delay = 0, pan = 0 }) {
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
    this.place(gain, pan);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.05);
  }

  listen() {
    const { events, map } = this.game;
    events.on('step', ({ running, tile }) => {
      const volume = running ? 0.2 : 0.11;
      if (tile === 'ladder') this.tone({ frequency: 520 + Math.random() * 90, to: 300, duration: 0.16, volume: volume * 0.7, type: 'triangle' });
      else if (tile === 'bridge') this.noise({ duration: 0.13, volume: volume * 1.3, from: 380, to: 170, quality: 3 });
      else if (map.zoneAt(this.game.player.x).snow > 0.35) this.noise({ duration: 0.17, volume, from: 1500, to: 700, quality: 0.8, attack: 0.03 });
      else this.noise({ duration: 0.1, volume, from: 900, to: 260, quality: 0.9 });
    });
    events.on('inhale', () => this.noise({ duration: 1.5, volume: 0.17, from: 500, to: 1500, quality: 1.6, attack: 0.9 }));
    events.on('exhale', ({ good }) => this.noise({ duration: good ? 1.3 : 0.5, volume: 0.2, from: 1100, to: 320, quality: 1.2, attack: 0.08 }));
    events.on('breathComplete', () => [293.7, 440, 587.3].forEach((frequency, i) => this.tone({ frequency, duration: 2.4, volume: 0.09, attack: 0.3, delay: i * 0.13 })));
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
      [0, 4, 7, 11].forEach((step, i) => this.score?.pluck(293.7 * 2 ** (step / 12), this.context.currentTime + 0.2 + i * 0.16, 0.16));
    });
    events.on('avalanche', () => {
      this.score?.hush(5);
      this.noise({ duration: 1.1, volume: 0.65, type: 'lowpass', from: 2600, to: 70, attack: 0.004, pan: 0.6 });
    });
    events.on('caravan', () => [0, 0.5, 0.9, 1.5].forEach((delay, i) => this.metal(620 + (i % 2) * 130, 0.06, 0.6, delay)));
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
    this.tone({ frequency: 66, to: 40, duration: 0.15, volume });
    this.tone({ frequency: 57, to: 36, duration: 0.17, volume: volume * 0.72, delay: 0.19 });
  }

  updateScore({ zone, paused }) {
    const { player, monsters, visions, ending, mode, dexamethasone, encounters, prologue } = this.game;
    const clear = dexamethasone.effect > 0 || mode !== 'play';
    const thin = clear ? 0 : smoothstep(52, 14, player.oxygenLevel);
    const threats = monsters.threats.some((monster) => monster.state !== 'scattered');
    this.score.update({
      place: mode === 'title' ? 'title' : mode === 'prologue' ? (prologue.shot.place === 'father' ? 'gorakshep' : 'title') : zone.id, paused: paused || Boolean(encounters.avalanche) || mode === 'dead',
      dread: Math.max(thin, visions.current && !clear ? 0.5 : 0, prologue.shot?.eyes ? 0.8 : 0), danger: threats && mode === 'play', yeti: monsters.yetiActive,
      finale: ending.kind === 'stone', settled: mode === 'ended',
    });
  }

  playAmbience(dt, { set, zone, paused }) {
    const { map, player, encounters, mode, monsters } = this.game;
    const bridge = map.spans.reduce((best, span) => (span.kind === 'bridge' ? Math.min(best, Math.max(span.start - player.x, player.x - span.end, 0)) : best), 9999);
    set(this.river.gain.gain, 0.15 * smoothstep(900, 0, bridge) * paused);
    set(this.slide.gain.gain, encounters.rumble * 1.5 * paused);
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
    if (map.isSafe(player.x) && zone.index < 7) this.metal(1180 + Math.random() * 300, 0.022, pan);
    else if (zone.night > 0.3) this.tone({ frequency: 330 + Math.random() * 60, to: 250, duration: 2.6, volume: 0.03, attack: 0.9, pan });
    else if (zone.index > 1) {
      for (let i = 0; i < 3; i++) this.noise({ duration: 0.24, volume: 0.05, from: 1300, to: 820, quality: 9, attack: 0.03, delay: i * 0.34, pan });
    } else {
      for (let i = 0; i < 4; i++) this.tone({ frequency: 2600 + Math.random() * 900, to: 3300, duration: 0.11, volume: 0.022, delay: i * 0.13, pan });
    }
  }

  playBreathing(dt) {
    const { player, breath } = this.game;
    const effort = Math.max(player.running ? 0.55 : 0, smoothstep(60, 12, player.oxygenLevel));
    if (breath.active || effort < 0.12) return;
    this.breathTimer -= dt;
    if (this.breathTimer > 0) return;
    this.breathTimer = lerp(1.35, 0.52, effort);
    const duration = this.breathTimer * 0.85;
    if (this.inhaling) this.noise({ duration, volume: 0.03 + effort * 0.09, from: 900, to: 2100, quality: 1.8, attack: duration * 0.6 });
    else this.noise({ duration, volume: 0.04 + effort * 0.11, from: 1300, to: 480, quality: 1.3, attack: duration * 0.2 });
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
    const quiet = stone.calm ? 0.55 : 1;
    const paused = mode === 'paused' ? 0.3 : 1;
    const swell = 0.75 + Math.sin(now * 0.37) * 0.18 + Math.sin(now * 0.91) * 0.1;
    set(this.wind.gain.gain, (0.05 + zone.wind * 0.2 + weather.gust * 0.3) * swell * quiet * paused);
    set(this.wind.filter.frequency, 330 + zone.wind * 300 * swell + weather.gust * 420);
    set(this.howl.gain.gain, (zone.wind * 0.06 + weather.gust * 0.16) * swell * quiet * paused);
    set(this.howl.filter.frequency, 640 + Math.sin(now * 0.6) * 190 + weather.gust * 330);
    this.playAmbience(dt, { set, zone, paused });
    const nearest = map.props.reduce((best, prop) => (['flagline', 'chorten', 'stone', 'monastery'].includes(prop.type) ? Math.min(best, Math.abs(prop.x - player.x)) : best), 9999);
    set(this.flags.gain.gain, 0.045 * smoothstep(560, 60, nearest) * (0.4 + zone.wind) * paused);
    let rotor = 0;
    if (phone.arrival !== null && mode === 'play') rotor = 0.2 + (5 - phone.arrival) * 0.07;
    if (ending.kind === 'evacuation' && mode === 'cutscene') rotor = 0.75 * (1 - smoothstep(8, 12, ending.time));
    set(this.rotor.gain.gain, rotor);
    this.updateScore({ zone, paused: mode === 'paused' });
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
