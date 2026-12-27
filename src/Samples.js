const SAMPLE_FILES = {
  snow: ['sounds/snow-1.mp3', 'sounds/snow-2.mp3', 'sounds/snow-3.mp3', 'sounds/snow-4.mp3', 'sounds/snow-5.mp3', 'sounds/snow-6.mp3'],
  chough: ['sounds/chough-1.mp3', 'sounds/chough-2.mp3', 'sounds/chough-3.mp3', 'sounds/chough-4.mp3', 'sounds/chough-5.mp3'],
  bowl: ['sounds/bowl.mp3'],
  river: ['sounds/river.mp3'],
};
const LOOP_BLEND_SECONDS = 1.5;
const LOOP_TRIM_SECONDS = 0.1;

export class Samples {
  constructor(context) {
    this.context = context;
    this.buffers = {};
    this.last = {};
    this.ready = Promise.all(Object.entries(SAMPLE_FILES).map(([name, files]) => this.load(name, files)));
  }

  async load(name, files) {
    const loaded = await Promise.all(files.map(async (file) => {
      try {
        const response = await fetch(file);
        return response.ok ? await this.context.decodeAudioData(await response.arrayBuffer()) : null;
      } catch {
        return null;
      }
    }));
    this.buffers[name] = loaded.filter(Boolean);
  }

  has(name) {
    return Boolean(this.buffers[name]?.length);
  }

  pick(name) {
    const buffers = this.buffers[name];
    let index = Math.floor(Math.random() * buffers.length);
    if (buffers.length > 1 && index === this.last[name]) index = (index + 1) % buffers.length;
    this.last[name] = index;
    return buffers[index];
  }

  seamless(name) {
    const [source] = this.buffers[name];
    const { sampleRate, numberOfChannels } = source;
    const trim = Math.floor(LOOP_TRIM_SECONDS * sampleRate);
    const blend = Math.floor(LOOP_BLEND_SECONDS * sampleRate);
    const length = source.length - trim * 2 - blend;
    const loop = this.context.createBuffer(numberOfChannels, length, sampleRate);
    for (let channel = 0; channel < numberOfChannels; channel++) {
      const input = source.getChannelData(channel);
      const output = loop.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const t = i / blend;
        output[i] = t < 1 ? input[trim + i] * Math.sqrt(t) + input[trim + length + i] * Math.sqrt(1 - t) : input[trim + i];
      }
    }
    return loop;
  }
}
