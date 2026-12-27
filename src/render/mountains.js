import { clamp, smoothstep } from '../util.js';
import { gradientNoise, ridged } from './noise.js';

const LIGHT = [-0.62, 0.62, -0.48];

export function renderRange({
  width, height, seed, period, depth = 1.6, steps = 340, amplitude, tilt = 60, octaves = 6, envelope, feature = null,
  snowLine, rock, snow = [240, 244, 250], snowShade = [112, 134, 172], forest = null, forestLine = 0, glacier = null, mist = 0.4,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const pixels = image.data;
  const noise = gradientNoise(seed);
  const scale = period / width;
  const relief = (u, v) => ridged(noise, u, v, octaves, period) * envelope(v, u) + (feature ? feature(u, v, noise) : 0);
  const epsilon = 0.006;
  for (let x = 0; x < width; x++) {
    let top = height;
    const u = x * scale;
    for (let s = 0; s < steps && top > 0; s++) {
      const v = (s / steps) * depth;
      const h = relief(u, v);
      const y = Math.floor(height - h * amplitude - (v / depth) * tilt);
      if (y >= top) continue;
      const slopeU = (relief(u + epsilon, v) - h) / epsilon;
      const slopeV = (relief(u, v + epsilon) - h) / epsilon;
      const steep = 0.62;
      const length = Math.hypot(slopeU * steep, 1, slopeV * steep);
      const lambert = clamp((-slopeU * steep * LIGHT[0] + LIGHT[1] - slopeV * steep * LIGHT[2]) / length, 0, 1);
      const flat = 1 / length;
      const grain = noise(u * 46, v * 60 + h * 24, 256);
      const cover = smoothstep(snowLine - 0.09, snowLine + 0.09, h + grain * 0.07) * smoothstep(0.2, 0.42, flat + grain * 0.14);
      const lit = 0.3 + lambert * 0.95;
      let r = rock[0] * lit * (1 + grain * 0.3);
      let g = rock[1] * lit * (1 + grain * 0.3);
      let b = rock[2] * (lit * 0.92 + 0.08) * (1 + grain * 0.3);
      if (forest) {
        const trees = smoothstep(forestLine + 0.07, forestLine - 0.07, h + grain * 0.1);
        const shade = (0.42 + lambert * 0.72) * (1 + grain * 0.6);
        r += (forest[0] * shade - r) * trees;
        g += (forest[1] * shade - g) * trees;
        b += (forest[2] * shade - b) * trees;
      }
      const sun = smoothstep(0.12, 0.72, lambert + grain * 0.06);
      r += (snowShade[0] + (snow[0] - snowShade[0]) * sun - r) * cover;
      g += (snowShade[1] + (snow[1] - snowShade[1]) * sun - g) * cover;
      b += (snowShade[2] + (snow[2] - snowShade[2]) * sun - b) * cover;
      if (glacier) {
        const ice = glacier(u, v);
        if (ice > 0) {
          const serac = 0.62 + lambert * 0.5 + noise(u * 70, v * 50, 256) * 0.35;
          r += (206 * serac - r) * ice;
          g += (224 * serac - g) * ice;
          b += (240 * serac - b) * ice;
        }
      }
      for (let row = Math.max(0, y); row < top; row++) {
        const i = (row * width + x) * 4;
        pixels[i] = r;
        pixels[i + 1] = g;
        pixels[i + 2] = b;
        pixels[i + 3] = 255 * (1 - smoothstep(1 - mist, 1, row / height));
      }
      top = Math.max(0, y);
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

export const RANGES = {
  far: () => renderRange({
    width: 2400, height: 460, seed: 12, period: 5, amplitude: 372, tilt: 34, depth: 1.5, mist: 0.55,
    envelope: (v) => smoothstep(0.05, 1.1, v) * (1 - smoothstep(1.25, 1.5, v)), snowLine: 0.3, rock: [104, 100, 108],
  }),
  forest: () => renderRange({
    width: 2000, height: 330, seed: 29, period: 4, amplitude: 235, tilt: 50, depth: 1.3, octaves: 5, mist: 0.4,
    envelope: (v) => 0.1 + 0.8 * smoothstep(0, 0.9, v), snowLine: 0.9, rock: [122, 112, 96], forest: [62, 80, 54], forestLine: 0.56,
  }),
  rock: () => renderRange({
    width: 2000, height: 330, seed: 53, period: 4, amplitude: 245, tilt: 50, depth: 1.3, octaves: 6, mist: 0.4,
    envelope: (v) => 0.1 + 0.82 * smoothstep(0, 0.9, v), snowLine: 0.47, rock: [122, 112, 106], snowShade: [128, 146, 176],
  }),
  nearForest: () => renderRange({
    width: 1800, height: 220, seed: 77, period: 6, amplitude: 150, tilt: 70, depth: 1.2, octaves: 5, steps: 240, mist: 0.3,
    envelope: (v) => 0.78 * smoothstep(0, 0.35, v), snowLine: 2, rock: [120, 106, 80], forest: [70, 82, 48], forestLine: 0.36,
  }),
  nearRock: () => renderRange({
    width: 1800, height: 220, seed: 91, period: 6, amplitude: 150, tilt: 70, depth: 1.2, octaves: 6, steps: 240, mist: 0.3,
    envelope: (v) => 0.78 * smoothstep(0, 0.35, v), snowLine: 0.5, rock: [130, 122, 116], snowShade: [150, 165, 190],
  }),
  everest: () => {
    const cone = (u, v, cu, cv, width, tall, sharp = 1) => {
      const d = Math.hypot((u - cu) / width, (v - cv) / (width * 0.8));
      return Math.max(0, 1 - d) ** sharp * tall;
    };
    const fall = (u, v) => smoothstep(0.42, 0.2, Math.abs(u - 2.55 - v * 0.28)) * smoothstep(1.1, 0.75, v);
    return renderRange({
      width: 2000, height: 620, seed: 8, period: 6, amplitude: 345, tilt: 66, depth: 1.9, steps: 360, octaves: 6, mist: 0.42,
      envelope: (v, u) => (0.16 + 0.62 * smoothstep(0.1, 1.1, v)) * (1 - 0.72 * fall(u, v)) * (1 - smoothstep(1.5, 1.8, v)),
      feature: (u, v, noise) =>
        cone(u, v, 3.02, 1.5, 0.95, 0.86, 1.05) + cone(u, v, 1.35, 1.0, 1.05, 0.42) + cone(u, v, 4.35, 0.95, 1.1, 0.5) +
        fall(u, v) * (0.05 + v * 0.2 + Math.abs(noise(u * 26, v * 22)) * 0.05),
      snowLine: 0.42, rock: [96, 90, 96], snowShade: [104, 126, 164], glacier: fall,
    });
  },
};
