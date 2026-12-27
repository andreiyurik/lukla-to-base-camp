const FORMANTS = {
  o: [[420, 1], [780, 0.6], [2400, 0.09], [3300, 0.04]],
  a: [[690, 1], [1120, 0.62], [2450, 0.16], [3400, 0.07]],
  i: [[290, 1], [2050, 0.24], [2750, 0.15], [3500, 0.07]],
  e: [[430, 1], [1820, 0.34], [2480, 0.17], [3400, 0.07]],
  u: [[330, 1], [720, 0.42], [2300, 0.05], [3200, 0.02]],
  m: [[250, 0.62], [1050, 0.07], [2150, 0.035], [3000, 0.01]],
  n: [[270, 0.56], [1450, 0.08], [2350, 0.04], [3000, 0.01]],
  stop: [[250, 0.04], [900, 0.004], [2300, 0.002], [3000, 0.001]],
};
const BANDWIDTHS = [75, 105, 150, 210];
export const SYLLABLES = [
  { text: 'ом', sounds: [['o', 0.56], ['m', 0.44]] },
  { text: 'ма', sounds: [['m', 0.2], ['a', 0.8]] },
  { text: 'ни', sounds: [['n', 0.2], ['i', 0.8]] },
  { text: 'пад', sounds: [['stop', 0.09], ['a', 0.66], ['stop', 0.25]] },
  { text: 'ме', sounds: [['m', 0.2], ['e', 0.8]] },
  { text: 'хум', sounds: [['stop', 0.1], ['u', 0.46], ['m', 0.44]] },
];
const SINGERS = [
  { ratio: 1, size: 1, late: 0, pan: 0, level: 1 },
  { ratio: 1.004, size: 0.96, late: 0.028, pan: -0.45, level: 0.8 },
  { ratio: 0.996, size: 1.05, late: 0.045, pan: 0.5, level: 0.8 },
  { ratio: 0.5, size: 1.08, late: 0.02, pan: 0.1, level: 0.7 },
  { ratio: 1.4983, size: 0.93, late: 0.06, pan: -0.2, level: 0.42 },
];

export class Voices {
  constructor(context, noiseBuffer) {
    this.context = context;
    this.noiseBuffer = noiseBuffer;
    this.glottis = this.buildGlottis();
  }

  buildGlottis() {
    const size = 48;
    const real = new Float32Array(size);
    const imaginary = new Float32Array(size);
    for (let n = 1; n < size; n++) imaginary[n] = (1 / n ** 1.25) * (n % 2 ? 1 : 0.82);
    return this.context.createPeriodicWave(real, imaginary);
  }

  sing({ sounds, frequency, at, duration, volume, output, size = 1, pan = 0, wobble = 0.006, glideFrom = frequency, air = 0.05 }) {
    const { context } = this;
    const release = Math.min(0.22, duration * 0.4);
    const stop = at + duration + release + 0.05;
    const source = context.createOscillator();
    source.setPeriodicWave(this.glottis);
    source.frequency.setValueAtTime(glideFrom, at);
    source.frequency.exponentialRampToValueAtTime(frequency, at + Math.min(0.12, duration * 0.3));
    const vibrato = context.createOscillator();
    vibrato.frequency.value = 4.3 + Math.random() * 1.1;
    const depth = context.createGain();
    depth.gain.setValueAtTime(frequency * wobble * 0.25, at);
    depth.gain.linearRampToValueAtTime(frequency * wobble, at + duration * 0.7);
    vibrato.connect(depth);
    depth.connect(source.frequency);
    const drift = context.createOscillator();
    drift.frequency.value = 0.7 + Math.random() * 0.8;
    const driftDepth = context.createGain();
    driftDepth.gain.value = frequency * wobble * 0.8;
    drift.connect(driftDepth);
    driftDepth.connect(source.frequency);
    const breath = context.createBufferSource();
    breath.buffer = this.noiseBuffer;
    breath.loop = true;
    const breathLevel = context.createGain();
    breathLevel.gain.value = air;
    breath.connect(breathLevel);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(volume, at + Math.min(0.07, duration * 0.25));
    envelope.gain.setValueAtTime(volume, at + duration * 0.8);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration + release);
    BANDWIDTHS.forEach((bandwidth, index) => {
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      const level = context.createGain();
      let start = at;
      sounds.forEach(([sound, share], position) => {
        const [center, strength] = FORMANTS[sound][index];
        const tuned = center * size;
        if (position === 0) {
          filter.frequency.setValueAtTime(tuned, at);
          filter.Q.setValueAtTime(tuned / bandwidth, at);
          level.gain.setValueAtTime(strength, at);
        } else {
          filter.frequency.setTargetAtTime(tuned, start - 0.02, 0.028);
          filter.Q.setTargetAtTime(tuned / bandwidth, start - 0.02, 0.028);
          level.gain.setTargetAtTime(strength, start - 0.02, 0.024);
        }
        start += share * duration;
      });
      source.connect(filter);
      breathLevel.connect(filter);
      filter.connect(level);
      level.connect(envelope);
    });
    const panner = context.createStereoPanner();
    panner.pan.value = pan;
    envelope.connect(panner);
    panner.connect(output);
    for (const node of [source, vibrato, drift]) {
      node.start(at);
      node.stop(stop);
    }
    breath.start(at, Math.random() * 2);
    breath.stop(stop);
  }

  chant({ index, frequency, at, duration, volume, output, singers }) {
    const { sounds } = SYLLABLES[index];
    for (const { ratio, size, late, pan, level } of SINGERS.slice(0, singers)) {
      this.sing({
        sounds, frequency: frequency * ratio * (1 + (Math.random() - 0.5) * 0.004), at: at + late * (0.6 + Math.random() * 0.8), duration: duration * 0.94,
        volume: (volume * level) / Math.sqrt(singers), output, size, pan: singers === 1 ? 0 : pan,
      });
    }
  }

  hum({ notes, seconds, at, volume, output }) {
    let previous = notes[0].frequency * 0.94;
    for (const { frequency, start, length } of notes) {
      const imperfect = frequency * 2 ** (((Math.random() - 0.5) * 34) / 1200);
      const open = length >= 3;
      this.sing({
        sounds: open ? [['m', 0.24], ['o', 0.4], ['m', 0.36]] : [['m', 0.4], ['o', 0.6]], frequency: imperfect, glideFrom: previous,
        at: at + start * seconds + Math.random() * 0.03, duration: length * seconds * 0.9, volume, output, size: 1.02, wobble: 0.009, air: 0.09,
      });
      previous = imperfect;
    }
  }
}
