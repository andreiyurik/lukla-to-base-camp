import { clamp, lerp, seededRandom, smoothstep } from '../util.js';

const SCALE = 0.25;

export class Lighting {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d');
    const random = seededRandom(108);
    this.stars = Array.from({ length: 420 }, (_, i) => {
      const band = i > 210;
      const x = random();
      const y = band ? 0.06 + x * 0.4 + (random() + random() - 1) * 0.12 : random() * 0.62;
      return { x, y, size: 0.4 + random() ** 4 * 1.7, phase: random() * 7 };
    });
  }

  drawStars(context, width, height, night, time, disc) {
    if (night < 0.05) return;
    context.save();
    context.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      context.globalAlpha = night * (0.07 + 0.05 * Math.sin(i * 2.3));
      const size = 190 + ((i * 71) % 110);
      context.drawImage(disc, t * width - size / 2, height * (0.06 + t * 0.4) - size / 3, size, size * 0.7);
    }
    context.fillStyle = '#eef3ff';
    for (const star of this.stars) {
      context.globalAlpha = night * (0.5 + 0.4 * Math.sin(time * 1.8 + star.phase));
      context.beginPath();
      context.arc(star.x * width, star.y * height, star.size, 0, 7);
      context.fill();
    }
    context.globalAlpha = night;
    const moon = context.createRadialGradient(width * 0.82, height * 0.17, 0, width * 0.82, height * 0.17, 190);
    moon.addColorStop(0, 'rgba(226,234,255,.85)');
    moon.addColorStop(0.1, 'rgba(190,206,246,.26)');
    moon.addColorStop(1, 'rgba(150,175,230,0)');
    context.fillStyle = moon;
    context.fillRect(width * 0.82 - 190, height * 0.17 - 190, 380, 380);
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#eef1f7';
    context.beginPath();
    context.arc(width * 0.82, height * 0.17, 17, 0, 7);
    context.fill();
    context.restore();
  }

  apply(target, { width, height, night, sources, lamp }) {
    if (night < 0.03) return;
    const w = Math.ceil(width * SCALE);
    const h = Math.ceil(height * SCALE);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const { context } = this;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    const shade = (color) => `rgb(${color.map((value) => Math.round(lerp(255, value, night))).join(',')})`;
    const ambient = context.createLinearGradient(0, 0, 0, h);
    ambient.addColorStop(0, shade([255, 255, 255]));
    ambient.addColorStop(0.3, shade([150, 168, 214]));
    ambient.addColorStop(0.56, shade([62, 78, 124]));
    ambient.addColorStop(0.74, shade([34, 43, 76]));
    ambient.addColorStop(1, shade([20, 25, 46]));
    context.fillStyle = ambient;
    context.fillRect(0, 0, w, h);
    context.scale(SCALE, SCALE);
    context.globalCompositeOperation = 'lighter';
    for (const { x, y, radius, color, power } of sources) {
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(${color},${power * night})`);
      glow.addColorStop(0.4, `rgba(${color},${power * night * 0.4})`);
      glow.addColorStop(1, `rgba(${color},0)`);
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    if (lamp) this.castLamp(lamp, night);
    target.save();
    target.globalCompositeOperation = 'multiply';
    target.imageSmoothingEnabled = true;
    target.drawImage(this.canvas, 0, 0, w, h, 0, 0, w / SCALE, h / SCALE);
    target.restore();
  }

  castLamp({ x, y, facing, tilt, power, reach }, night) {
    const { context } = this;
    context.save();
    context.translate(x, y);
    context.scale(facing, 1);
    context.rotate(tilt);
    for (const [spread, strength] of [[0.36, 0.1], [0.33, 0.13], [0.3, 0.15], [0.265, 0.17], [0.23, 0.17], [0.19, 0.17], [0.14, 0.18]]) {
      const beam = context.createRadialGradient(0, 0, 6, 0, 0, reach);
      beam.addColorStop(0, `rgba(255,238,204,${strength * power * night})`);
      beam.addColorStop(0.55, `rgba(255,232,196,${strength * power * night * 0.66})`);
      beam.addColorStop(1, 'rgba(255,228,190,0)');
      context.fillStyle = beam;
      context.beginPath();
      context.moveTo(0, 0);
      context.arc(0, 0, reach, -spread, spread);
      context.fill();
    }
    context.restore();
  }
}

export const lampFlicker = (time, oxygen) => {
  const failing = smoothstep(34, 8, oxygen);
  const stutter = Math.sin(time * 31) * Math.sin(time * 12.7) * Math.sin(time * 5.3);
  return clamp(1 - failing * 0.35 - (stutter > 0.32 ? failing * 0.6 : 0), 0.1, 1);
};
