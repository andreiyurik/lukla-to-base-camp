import { seededRandom } from '../util.js';

const SIZE = 256;
const MASK = SIZE - 1;

export function gradientNoise(seed) {
  const random = seededRandom(seed);
  const gx = new Float32Array(SIZE * SIZE);
  const gy = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < gx.length; i++) {
    const angle = random() * Math.PI * 2;
    gx[i] = Math.cos(angle);
    gy[i] = Math.sin(angle);
  }
  return (x, y, periodX = SIZE, periodY = SIZE) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const ax = (((x0 % periodX) + periodX) % periodX) & MASK;
    const bx = ((((x0 + 1) % periodX) + periodX) % periodX) & MASK;
    const ay = ((((y0 % periodY) + periodY) % periodY) & MASK) * SIZE;
    const by = ((((y0 + 1) % periodY) + periodY) % periodY & MASK) * SIZE;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = gx[ay + ax] * fx + gy[ay + ax] * fy;
    const b = gx[ay + bx] * (fx - 1) + gy[ay + bx] * fy;
    const c = gx[by + ax] * fx + gy[by + ax] * (fy - 1);
    const d = gx[by + bx] * (fx - 1) + gy[by + bx] * (fy - 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
  };
}

export function ridged(noise, x, y, octaves, periodX = 256) {
  let sum = 0;
  let amplitude = 0.5;
  let previous = 1;
  let frequency = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise(x * frequency, y * frequency + i * 17.3, periodX * frequency));
    n *= n;
    sum += n * amplitude * previous;
    previous = n;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum;
}

export const TEXTURE_SIZE = 512;

export function buildTextures(seed = 41) {
  const noise = gradientNoise(seed);
  const random = seededRandom(seed + 7);
  const total = TEXTURE_SIZE * TEXTURE_SIZE;
  const fbm = new Float32Array(total);
  const edge = new Float32Array(total);
  const slopeX = new Float32Array(total);
  const slopeY = new Float32Array(total);
  const tone = new Float32Array(total);
  const cells = 16;
  const cell = TEXTURE_SIZE / cells;
  const points = Array.from({ length: cells * cells }, () => [random(), random(), random()]);
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const i = y * TEXTURE_SIZE + x;
      let sum = 0;
      let amplitude = 0.5;
      for (let f = 8; f <= 128; f *= 2) {
        sum += noise((x / TEXTURE_SIZE) * f, (y / TEXTURE_SIZE) * f, f, f) * amplitude;
        amplitude *= 0.62;
      }
      fbm[i] = sum;
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      let first = 9;
      let second = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const point = points[((cy + oy + cells) % cells) * cells + ((cx + ox + cells) % cells)];
          const dx = x / cell - (cx + ox + point[0]);
          const dy = (y / cell - (cy + oy + point[1])) * 1.35;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance < first) {
            second = first;
            first = distance;
            slopeX[i] = dx;
            slopeY[i] = dy;
            tone[i] = point[2];
          } else if (distance < second) {
            second = distance;
          }
        }
      }
      edge[i] = second - first;
    }
  }
  return { fbm, edge, slopeX, slopeY, tone };
}

export const textureIndex = (x, y) => ((y & 511) << 9) | (x & 511);
