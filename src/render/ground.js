import { clamp, lerp, smoothstep } from '../util.js';
import { TILE } from '../config.js';
import { textureIndex } from './noise.js';

export const CHUNK = 480;
const SKIRT = 380;
const MARGIN = 26;
export const DEEP = [26, 26, 31];

const MATERIALS = {
  lukla: { soil: [112, 92, 70], grass: 1 },
  phakding: { soil: [102, 88, 66], grass: 1 },
  namche: { soil: [124, 104, 82], grass: 0.7 },
  tengboche: { soil: [112, 98, 82], grass: 0.45 },
  dingboche: { soil: [126, 114, 100], grass: 0.12 },
  lobuche: { soil: [116, 113, 112], grass: 0 },
  gorakshep: { soil: [152, 136, 116], grass: 0 },
  basecamp: { soil: [112, 118, 126], grass: 0 },
};

export class GroundPainter {
  constructor(map, textures) {
    this.map = map;
    this.textures = textures;
    this.cache = new Map();
  }

  materialAt(x) {
    const zone = this.map.zoneAt(x);
    const next = this.map.zones[zone.index + 1] ?? zone;
    const t = smoothstep(zone.end - 700, zone.end, x);
    const a = MATERIALS[zone.id];
    const b = MATERIALS[next.id];
    return {
      soil: a.soil.map((value, i) => lerp(value, b.soil[i], t)),
      grass: lerp(a.grass, b.grass, t), snow: lerp(zone.snow, next.snow, t),
    };
  }

  chunk(index) {
    let entry = this.cache.get(index);
    if (entry) {
      this.cache.delete(index);
    } else {
      entry = this.paint(index);
      if (this.cache.size > 11) this.cache.delete(this.cache.keys().next().value);
    }
    this.cache.set(index, entry);
    return entry;
  }

  paint(index) {
    const { map, textures } = this;
    const left = index * CHUNK;
    const tops = new Float32Array(CHUNK);
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < CHUNK; i++) {
      tops[i] = map.solidY(left + i + 0.5);
      low = Math.min(low, tops[i]);
      high = Math.max(high, tops[i]);
    }
    const originY = Math.floor(low) - MARGIN;
    const height = Math.ceil(high - low) + SKIRT;
    const canvas = document.createElement('canvas');
    canvas.width = CHUNK;
    canvas.height = height;
    const context = canvas.getContext('2d');
    const image = context.createImageData(CHUNK, height);
    const pixels = image.data;
    const { fbm, edge, slopeX, slopeY, tone } = textures;
    for (let i = 0; i < CHUNK; i++) {
      const x = left + i;
      const { soil, grass, snow } = this.materialAt(x);
      const tile = map.tileAt(x);
      const crevasse = map.spanAt(x)?.kind === 'ladder';
      const gorge = map.spanAt(x)?.kind === 'bridge';
      const wide = fbm[textureIndex(x >> 1, 90)];
      const drift = tile === 'stairs' ? 0.35 : 1;
      const snowDepth = gorge ? 0 : clamp(snow * 1.25 + wide * 1.1 - 0.12, 0, 1.2) * Math.min(1, snow * 7) * 17 * drift + (snow > 0.9 ? 8 : 0);
      const turf = grass * (4 + 5 * clamp(wide + 0.6, 0, 1.4)) * (tile === 'stairs' || gorge ? 0 : 1);
      const slope = map.solidY(x + 3) - map.solidY(x - 3);
      const facing = clamp(1 + slope * 0.045, 0.7, 1.25);
      const step = ((x % TILE) + TILE) % TILE;
      for (let j = 0; j < height; j++) {
        const y = originY + j;
        const fine = fbm[textureIndex(x, y)];
        const depth = y - tops[i] + fine * (tile === 'stairs' ? 1.2 : 3.4);
        if (depth < 0) continue;
        const k = textureIndex(Math.floor(x * 1.7), Math.floor(y * 1.7) + 211);
        const broad = fbm[textureIndex(x >> 2, y >> 2)];
        let light = (0.86 + fine * 0.62 + broad * 0.36) * facing;
        const stony = smoothstep(0.02, 0.24, broad) * 0.75;
        if (edge[k] > 0.1) light *= lerp(1, 0.94 + tone[k] * 0.3 - slopeX[k] * 0.32 - slopeY[k] * 0.5, stony);
        else light *= lerp(1, 0.5 + edge[k] * 3.4, stony);
        let [r, g, b] = soil;
        if (tile === 'stairs' && depth < 74) {
          const level = ((y % 17) + 17) % 17;
          const course = Math.floor(y / 17);
          const joint = level < 1.8 || (step + (course & 1) * 20) % TILE < 1.6;
          light = joint ? 0.42 : 0.86 + fine * 0.3 + (Math.abs(course * 37 + Math.floor((x + (course & 1) * 20) / TILE) * 53) % 10) * 0.022;
          if (depth < 3) light *= 1.24;
          r = 140;
          g = 134;
          b = 125;
        } else if (depth < 5 && !crevasse) {
          light *= 1.16;
        }
        if (crevasse) {
          const ice = clamp(1.2 - (tops[i] - map.walkY(x)) / 330, 0.12, 1);
          r = 118 * ice;
          g = 164 * ice;
          b = 196 * ice;
          light = 0.8 + broad * 0.7;
        }
        r *= light;
        g *= light;
        b *= light;
        if (depth < turf + fine * 5) {
          const blade = 0.72 + fine * 0.7 + (1 - depth / 10) * 0.3;
          r = 104 * blade;
          g = 108 * blade;
          b = 58 * blade;
        }
        const crust = snowDepth + fine * 9 + broad * 6;
        if (snowDepth > 1 && depth < crust && !crevasse) {
          const t = clamp(depth / Math.max(crust, 1), 0, 1);
          const cover = smoothstep(crust, crust - 2.5, depth);
          const glow = 1 + fine * 0.07;
          r = lerp(r, lerp(240, 164, t * t) * glow, cover);
          g = lerp(g, lerp(244, 182, t * t) * glow, cover);
          b = lerp(b, lerp(250, 208, t * t) * glow, cover);
        }
        const fade = smoothstep(20, SKIRT - MARGIN - 60, depth);
        const p = (j * CHUNK + i) * 4;
        pixels[p] = lerp(r, DEEP[0], fade);
        pixels[p + 1] = lerp(g, DEEP[1], fade);
        pixels[p + 2] = lerp(b, DEEP[2], fade);
        pixels[p + 3] = 255 * clamp(depth * 0.8 + 0.2, 0, 1);
      }
    }
    context.putImageData(image, 0, 0);
    return { canvas, x: left, y: originY, height };
  }

  draw(context, from, to, bottom) {
    const first = Math.floor(from / CHUNK);
    const last = Math.floor(to / CHUNK);
    for (let index = first; index <= last; index++) {
      const { canvas, x, y, height } = this.chunk(index);
      context.fillStyle = `rgb(${DEEP.join(',')})`;
      if (y + height - 2 < bottom) context.fillRect(x, y + height - 2, CHUNK + 1, bottom - y - height + 2);
      context.drawImage(canvas, 0, 0, CHUNK, height, x, y, CHUNK + 0.6, height);
    }
  }

  prepare(x) {
    const index = Math.floor(x / CHUNK);
    if (!this.cache.has(index)) this.chunk(index);
  }
}
