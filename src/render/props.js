import { clamp, lerp, seededRandom, smoothstep } from '../util.js';
import { gradientNoise, textureIndex } from './noise.js';

const SHARPNESS = 2;
export const FLAG_COLORS = ['#2f5fa3', '#e9e6dc', '#b8352f', '#3f7d4c', '#d9a830'];

export function sprite(width, height, paint, scale = SHARPNESS) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  paint(context, width, height);
  return { canvas, width, height };
}

export function bakeRock(textures, { width, height, seed, tint, snow = 0, rough = 1, scale = 1.5, lumpy = 0.34 }) {
  const w = Math.ceil(width * scale);
  const h = Math.ceil(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  const image = context.createImageData(w, h);
  const noise = gradientNoise(seed);
  const { fbm, edge, slopeX, slopeY, tone } = textures;
  const cx = w / 2;
  const cy = h * 0.66;
  const shift = seed * 67;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x - cx) / (w * 0.43);
      const ny = (y - cy) / (h * 0.57);
      const angle = Math.atan2(ny, nx);
      const reach = 1 + noise(Math.cos(angle) * 1.6 + 9, Math.sin(angle) * 1.6 + 9) * lumpy + noise(Math.cos(angle) * 6 + 30, Math.sin(angle) * 6 + 30) * 0.07;
      const r = (Math.abs(nx) ** 2.5 + Math.abs(ny) ** 2.5) ** 0.4 / reach;
      if (r > 1) continue;
      const px = Math.floor((x / scale) * 0.62) + shift;
      const py = Math.floor((y / scale) * 0.62) + shift;
      const k = textureIndex(px, py);
      const f = textureIndex(Math.floor(x / scale * 1.4) + shift, Math.floor(y / scale * 1.4));
      const bumpX = fbm[f] - fbm[textureIndex(Math.floor(x / scale * 1.4) + shift + 2, Math.floor(y / scale * 1.4))];
      const bumpY = fbm[f] - fbm[textureIndex(Math.floor(x / scale * 1.4) + shift, Math.floor(y / scale * 1.4) + 2)];
      const facetX = slopeX[k] * 0.55 + (tone[k] - 0.5) * 0.9;
      const facetY = slopeY[k] * 0.5 + (((tone[k] * 7.3) % 1) - 0.5) * 0.8;
      let vx = nx * 0.8 + (facetX + bumpX * 1.9) * rough * 0.62;
      let vy = ny * 0.8 + (facetY + bumpY * 1.9) * rough * 0.62;
      let vz = Math.sqrt(Math.max(0.03, 1 - r * r)) * 0.95;
      const length = Math.hypot(vx, vy, vz);
      vx /= length;
      vy /= length;
      vz /= length;
      const lambert = clamp(-vx * 0.5 - vy * 0.72 + vz * 0.42, 0, 1);
      let light = 0.32 + lambert * 0.98;
      light *= 0.86 + fbm[f] * 0.5;
      if (edge[k] < 0.05) light *= 0.55 + edge[k] * 9;
      light *= 1 - smoothstep(0.35, 1, ny) * 0.45;
      const warm = 1 + fbm[textureIndex(px >> 1, py >> 1)] * 0.16;
      let red = tint[0] * light * warm;
      let green = tint[1] * light;
      let blue = tint[2] * light / warm;
      const cover = snow > 0 ? smoothstep(0.62 - snow * 0.5, 0.78 - snow * 0.5, -ny * 0.95 - vy * 0.3 + fbm[f] * 0.3 - 0.1) : 0;
      const white = 0.72 + lambert * 0.36;
      red = lerp(red, 232 * white, cover);
      green = lerp(green, 239 * white, cover);
      blue = lerp(blue, 250 * white, cover);
      const i = (y * w + x) * 4;
      image.data[i] = red;
      image.data[i + 1] = green;
      image.data[i + 2] = blue;
      image.data[i + 3] = 255 * smoothstep(1, 0.985, r);
    }
  }
  context.putImageData(image, 0, 0);
  return { canvas, width, height };
}

function grain(context, width, height, textures, strength = 0.2) {
  const layer = document.createElement('canvas');
  layer.width = 256;
  layer.height = 256;
  const painter = layer.getContext('2d');
  const image = painter.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const value = 128 + textures.fbm[textureIndex(x * 2, y * 2)] * 190;
      const i = (y * 256 + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  painter.putImageData(image, 0, 0);
  context.save();
  context.globalAlpha = strength;
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = context.createPattern(layer, 'repeat');
  context.fillRect(0, 0, width, height);
  context.restore();
}

function stoneWall(context, x, y, width, height, random, tones, course = 9) {
  context.fillStyle = tones.gap;
  context.fillRect(x, y, width, height);
  for (let row = 0; row * course < height; row++) {
    let offset = -random() * 14;
    while (offset < width) {
      const stone = 9 + random() * 19;
      const left = Math.max(0, offset) + 0.6;
      const right = Math.min(width, offset + stone) - 0.6;
      if (right > left) {
        const tall = Math.min(course, height - row * course) - 1;
        const [r, g, b] = tones.stone;
        const shade = 0.78 + random() * 0.38;
        context.fillStyle = `rgb(${r * shade},${g * shade},${b * shade})`;
        context.beginPath();
        context.roundRect(x + left, y + row * course + 0.5, right - left, Math.max(1, tall), 2);
        context.fill();
        context.fillStyle = 'rgba(255,255,255,.14)';
        context.fillRect(x + left + 1, y + row * course + 0.7, right - left - 2, 1);
      }
      offset += stone;
    }
  }
}

function snowCap(context, points, thickness, random) {
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  for (let i = points.length - 1; i > 0; i--) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i - 1];
    for (let t = 0; t <= 1; t += 0.12) context.lineTo(lerp(ax, bx, t), lerp(ay, by, t) + thickness * (0.5 + random() * 0.8));
  }
  context.closePath();
  context.fillStyle = '#e6ecf3';
  context.fill();
}

function paintHouse(context, width, height, variant, snowy, textures) {
  const random = seededRandom(variant * 31 + 5);
  const roofColor = ['#3e6d94', '#8c3b33', '#4b7a5b', '#6e7378'][variant];
  const frame = ['#2f6f8f', '#a34a35', '#2d6a55', '#c28f3d'][variant];
  const wallTop = 66;
  const wallLeft = 16;
  const wallWidth = width - 32;
  const wallHeight = height - wallTop;
  const whitewashed = variant % 2 === 0;
  stoneWall(context, wallLeft, wallTop, wallWidth, wallHeight, random, whitewashed ? { gap: '#a7a196', stone: [214, 207, 193] } : { gap: '#4d4740', stone: [138, 127, 113] });
  const shade = context.createLinearGradient(wallLeft, 0, wallLeft + wallWidth, 0);
  shade.addColorStop(0, 'rgba(255,240,210,.10)');
  shade.addColorStop(0.6, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(15,20,35,.34)');
  context.fillStyle = shade;
  context.fillRect(wallLeft, wallTop, wallWidth, wallHeight);
  const floors = variant === 3 ? 1 : 2;
  const spacing = wallWidth / 4;
  for (let floor = 0; floor < floors; floor++) {
    for (let column = 0; column < 4; column++) {
      const door = floor === floors - 1 && column === 1;
      const x = wallLeft + spacing * (column + 0.5);
      const y = wallTop + 16 + floor * 58;
      const w = door ? 25 : 24;
      const h = door ? wallHeight - (y - wallTop) : 30;
      context.fillStyle = frame;
      context.fillRect(x - w / 2 - 3, y - 3, w + 6, h + (door ? 3 : 6));
      const glass = context.createLinearGradient(0, y, 0, y + h);
      const warm = !door && random() < 0.45;
      glass.addColorStop(0, door ? '#5b3f2a' : warm ? '#f0bd6b' : '#32424e');
      glass.addColorStop(1, door ? '#3a281c' : warm ? '#b8773a' : '#1b252d');
      context.fillStyle = glass;
      context.fillRect(x - w / 2, y, w, h);
      context.strokeStyle = door ? 'rgba(0,0,0,.35)' : frame;
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x, y + h);
      if (!door) {
        context.moveTo(x - w / 2, y + h * 0.42);
        context.lineTo(x + w / 2, y + h * 0.42);
      }
      context.stroke();
      context.fillStyle = 'rgba(0,0,0,.28)';
      context.fillRect(x - w / 2 - 3, y - 3, w + 6, 3);
      if (!door) {
        context.fillStyle = '#d8d0bf';
        context.fillRect(x - w / 2 - 5, y + h + 3, w + 10, 3);
      }
    }
  }
  const roof = [[2, wallTop + 6], [30, 18], [width - 30, 18], [width - 2, wallTop + 6]];
  context.beginPath();
  roof.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
  context.fillStyle = roofColor;
  context.fill();
  context.save();
  context.clip();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    context.strokeStyle = i % 2 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.2)';
    context.lineWidth = 1.6;
    context.beginPath();
    context.moveTo(lerp(30, width - 30, t), 16);
    context.lineTo(lerp(2, width - 2, t), wallTop + 6);
    context.stroke();
  }
  const rust = seededRandom(variant + 90);
  for (let i = 0; i < 14; i++) {
    context.fillStyle = `rgba(92,52,30,${0.08 + rust() * 0.14})`;
    context.beginPath();
    context.ellipse(rust() * width, 20 + rust() * 50, 6 + rust() * 22, 3 + rust() * 7, 0, 0, 7);
    context.fill();
  }
  context.restore();
  for (let i = 0; i < 6; i++) {
    context.fillStyle = '#857b70';
    context.beginPath();
    context.ellipse(24 + i * ((width - 48) / 5), wallTop + 1 - (i % 2) * 3, 5, 3.4, 0, 0, 7);
    context.fill();
  }
  context.fillStyle = 'rgba(10,12,20,.42)';
  context.fillRect(wallLeft, wallTop + 6, wallWidth, 6);
  context.fillStyle = '#6a6259';
  context.fillRect(width - 74, 4, 13, 20);
  if (snowy) {
    snowCap(context, [[2, wallTop + 4], [30, 16], [width - 30, 16], [width - 2, wallTop + 4]], 15, random);
  }
  grain(context, width, height, textures, 0.16);
}

function paintPine(context, width, height, seed, snowy) {
  const random = seededRandom(seed);
  const cx = width / 2;
  context.strokeStyle = '#43352a';
  context.lineCap = 'round';
  context.lineWidth = 7;
  context.beginPath();
  context.moveTo(cx, height);
  context.quadraticCurveTo(cx + 3, height * 0.5, cx, 10);
  context.stroke();
  const tiers = 26;
  for (let i = tiers; i >= 0; i--) {
    const t = i / tiers;
    const y = 8 + t * (height * 0.82);
    const reach = (6 + t * width * 0.44) * (0.75 + random() * 0.35);
    for (const side of [-1, 1]) {
      const strokes = 7 + Math.floor(t * 13);
      for (let s = 0; s < strokes; s++) {
        const f = s / strokes;
        const x = cx + side * reach * f;
        const drop = f * f * 17 + random() * 7;
        const light = clamp(0.62 + side * -0.16 + (1 - f) * -0.12 + random() * 0.32, 0.3, 1.1);
        context.strokeStyle = `rgb(${48 * light + 8},${70 * light + 8},${46 * light + 6})`;
        context.lineWidth = 2.4 + random() * 1.6;
        context.beginPath();
        context.moveTo(x, y + drop * 0.6);
        context.lineTo(x + side * (5 + random() * 8), y + drop + 7 + random() * 8);
        context.stroke();
      }
      if (snowy && random() < 0.8) {
        context.strokeStyle = `rgba(228,236,244,${0.65 + random() * 0.3})`;
        context.lineWidth = 2.6 + random() * 2.6;
        context.beginPath();
        context.moveTo(cx + side * reach * 0.12, y + 1);
        context.quadraticCurveTo(cx + side * reach * 0.6, y + 4, cx + side * reach * 0.92, y + 15);
        context.stroke();
      }
    }
  }
}

function paintRhododendron(context, width, height, seed, snowy) {
  const random = seededRandom(seed);
  const tips = [];
  const branch = (x, y, angle, length, thickness) => {
    const ex = x + Math.cos(angle) * length;
    const ey = y + Math.sin(angle) * length;
    context.strokeStyle = thickness > 3 ? '#5a4234' : '#6b4c3a';
    context.lineWidth = thickness;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo((x + ex) / 2 + (random() - 0.5) * 9, (y + ey) / 2, ex, ey);
    context.stroke();
    if (thickness < 2) return tips.push([ex, ey]);
    const forks = 2 + (random() < 0.45);
    for (let i = 0; i < forks; i++) branch(ex, ey, angle + (random() - 0.5) * 1.35, length * (0.66 + random() * 0.2), thickness * 0.66);
  };
  branch(width / 2, height, -Math.PI / 2 + (random() - 0.5) * 0.3, height * 0.27, 8);
  for (const [x, y] of tips) {
    for (let i = 0; i < 26; i++) {
      const light = 0.55 + random() * 0.65;
      context.fillStyle = `rgb(${54 * light},${72 * light},${44 * light})`;
      context.beginPath();
      context.ellipse(x + (random() - 0.5) * 46, y + (random() - 0.5) * 34, 6, 2.3, random() * 3, 0, 7);
      context.fill();
    }
    if (random() < 0.42) {
      for (let i = 0; i < 6; i++) {
        context.fillStyle = ['#a82f3f', '#c44a58', '#86202f'][i % 3];
        context.beginPath();
        context.arc(x + (random() - 0.5) * 10, y + (random() - 0.5) * 9, 2.6, 0, 7);
        context.fill();
      }
    } else if (snowy && random() < 0.6) {
      context.fillStyle = 'rgba(230,238,245,.85)';
      context.beginPath();
      context.ellipse(x, y - 8, 11, 3, 0, 0, 7);
      context.fill();
    }
  }
}

function paintChorten(context, width, height, snowy, textures) {
  const random = seededRandom(64);
  const cx = width / 2;
  const block = (w, y, h) => {
    stoneWall(context, cx - w / 2, y, w, h, random, { gap: '#8c867b', stone: [214, 208, 196] }, 8);
    const shade = context.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    shade.addColorStop(0.3, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(20,24,40,.36)');
    context.fillStyle = shade;
    context.fillRect(cx - w / 2, y, w, h);
  };
  block(120, height - 32, 32);
  block(98, height - 52, 20);
  block(78, height - 70, 18);
  const dome = context.createRadialGradient(cx - 14, height - 104, 4, cx, height - 88, 44);
  dome.addColorStop(0, '#f2eee4');
  dome.addColorStop(1, '#a49d92');
  context.fillStyle = dome;
  context.beginPath();
  context.moveTo(cx - 34, height - 70);
  context.bezierCurveTo(cx - 40, height - 128, cx + 40, height - 128, cx + 34, height - 70);
  context.fill();
  context.fillStyle = '#d2a640';
  context.fillRect(cx - 15, height - 133, 30, 22);
  context.fillStyle = '#2a2320';
  for (const side of [-1, 1]) {
    context.beginPath();
    context.ellipse(cx + side * 6.5, height - 123, 4, 1.9, side * 0.12, 0, 7);
    context.fill();
  }
  context.strokeStyle = '#2a2320';
  context.lineWidth = 1.2;
  context.beginPath();
  context.arc(cx, height - 117, 1.8, 0, 5);
  context.stroke();
  for (let i = 0; i < 9; i++) {
    context.fillStyle = i % 2 ? '#c0913a' : '#dfb552';
    context.fillRect(cx - 11 + i * 1.1, height - 138 - i * 4.6, 22 - i * 2.2, 4.2);
  }
  context.fillStyle = '#b98b35';
  context.beginPath();
  context.arc(cx, height - 180, 3.4, 0, 7);
  context.fill();
  if (snowy) {
    snowCap(context, [[cx - 60, height - 32], [cx - 48, height - 34], [cx - 48, height - 32]], 5, random);
    snowCap(context, [[cx + 40, height - 33], [cx + 60, height - 32]], 6, random);
    snowCap(context, [[cx - 26, height - 104], [cx - 8, height - 113], [cx + 14, height - 112]], 6, random);
  }
  grain(context, width, height, textures, 0.18);
}

function paintMonastery(context, width, height, textures) {
  const random = seededRandom(4);
  const tier = (x, y, w, h) => {
    stoneWall(context, x, y, w, h, random, { gap: '#96897c', stone: [206, 192, 176] }, 10);
    context.fillStyle = '#6d2a26';
    context.fillRect(x - 3, y, w + 6, 18);
    context.fillStyle = '#c99a3c';
    for (let i = 0; i * 22 < w; i++) {
      context.beginPath();
      context.arc(x + 11 + i * 22, y + 9, 3, 0, 7);
      context.fill();
    }
    const windows = Math.floor(w / 46);
    for (let i = 0; i < windows; i++) {
      const wx = x + (i + 0.5) * (w / windows);
      context.fillStyle = '#1f1a1a';
      context.beginPath();
      context.moveTo(wx - 13, y + 62);
      context.lineTo(wx - 10, y + 27);
      context.lineTo(wx + 10, y + 27);
      context.lineTo(wx + 13, y + 62);
      context.fill();
      context.fillStyle = i % 2 ? '#d49a4a' : '#3b4a52';
      context.fillRect(wx - 8, y + 30, 16, 29);
      context.fillStyle = '#8d3b2f';
      context.fillRect(wx - 13, y + 24, 26, 4);
    }
    const shade = context.createLinearGradient(x, 0, x + w, 0);
    shade.addColorStop(0.4, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(20,16,36,.4)');
    context.fillStyle = shade;
    context.fillRect(x, y, w, h);
  };
  const roof = (cx, y, w) => {
    context.fillStyle = '#b5852f';
    context.beginPath();
    context.moveTo(cx - w / 2 - 16, y);
    context.quadraticCurveTo(cx - w * 0.3, y - 10, cx - w * 0.2, y - 30);
    context.lineTo(cx + w * 0.2, y - 30);
    context.quadraticCurveTo(cx + w * 0.3, y - 10, cx + w / 2 + 16, y);
    context.fill();
    context.fillStyle = 'rgba(255,232,160,.35)';
    context.fillRect(cx - w * 0.2, y - 30, w * 0.4, 3);
  };
  tier(16, height - 100, width - 32, 100);
  tier(70, height - 178, width - 140, 78);
  roof(width / 2, height - 100, width - 150);
  tier(130, height - 236, width - 260, 62);
  roof(width / 2, height - 236, width - 240);
  context.fillStyle = '#d9ad4b';
  context.fillRect(width / 2 - 3, height - 292, 6, 28);
  context.beginPath();
  context.arc(width / 2, height - 292, 6, 0, 7);
  context.fill();
  context.fillStyle = '#5a2723';
  context.fillRect(width / 2 - 26, height - 62, 52, 62);
  context.fillStyle = '#2c1614';
  context.fillRect(width / 2 - 19, height - 55, 38, 55);
  snowCap(context, [[8, height - 101], [66, height - 102]], 7, random);
  snowCap(context, [[width - 70, height - 102], [width - 10, height - 101]], 7, random);
  snowCap(context, [[128, height - 266], [width / 2 + 60, height - 266]], 6, random);
  grain(context, width, height, textures, 0.17);
}

function paintTent(context, width, height, variant) {
  const [base, light, dark] = [['#d8a021', '#f0c24b', '#8f6512'], ['#cf5a22', '#ea8246', '#83330f'], ['#2f6a9b', '#5490bf', '#173b5b']][variant % 3];
  const gradient = context.createLinearGradient(0, 0, width, 0);
  gradient.addColorStop(0, light);
  gradient.addColorStop(0.5, base);
  gradient.addColorStop(1, dark);
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(8, height);
  context.bezierCurveTo(16, height * 0.2, width * 0.36, 5, width * 0.5, 5);
  context.bezierCurveTo(width * 0.66, 5, width - 18, height * 0.25, width - 8, height);
  context.fill();
  context.strokeStyle = 'rgba(0,0,0,.28)';
  context.lineWidth = 1.5;
  for (const t of [0.24, 0.72]) {
    context.beginPath();
    context.moveTo(width * 0.5, 5);
    context.quadraticCurveTo(width * (t < 0.5 ? 0.26 : 0.75), height * 0.3, width * t, height);
    context.stroke();
  }
  context.fillStyle = 'rgba(18,20,28,.72)';
  context.beginPath();
  context.moveTo(width * 0.4, height);
  context.quadraticCurveTo(width * 0.42, height * 0.36, width * 0.5, height * 0.32);
  context.quadraticCurveTo(width * 0.59, height * 0.36, width * 0.61, height);
  context.fill();
  context.fillStyle = light;
  context.beginPath();
  context.moveTo(width * 0.61, height);
  context.quadraticCurveTo(width * 0.6, height * 0.45, width * 0.52, height * 0.33);
  context.quadraticCurveTo(width * 0.68, height * 0.5, width * 0.67, height);
  context.fill();
  context.strokeStyle = 'rgba(230,225,210,.6)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(width * 0.2, height * 0.45);
  context.lineTo(0, height);
  context.moveTo(width * 0.82, height * 0.45);
  context.lineTo(width, height);
  context.stroke();
  context.fillStyle = 'rgba(234,240,246,.9)';
  context.beginPath();
  context.ellipse(width * 0.47, 9, width * 0.13, 4, -0.05, 0, 7);
  context.fill();
}

function paintStall(context, width, height, variant, textures) {
  const random = seededRandom(variant + 200);
  context.fillStyle = '#57432f';
  context.fillRect(10, 18, 6, height - 18);
  context.fillRect(width - 16, 18, 6, height - 18);
  const cloth = context.createLinearGradient(0, 4, 0, 40);
  const tone = [['#9d3a32', '#c65a48'], ['#2e5f80', '#4f88ab'], ['#a87a27', '#d2a548'], ['#47684a', '#6b8f68']][variant];
  cloth.addColorStop(0, tone[1]);
  cloth.addColorStop(1, tone[0]);
  context.fillStyle = cloth;
  context.beginPath();
  context.moveTo(14, 5);
  context.lineTo(width - 14, 5);
  context.lineTo(width, 32);
  for (let x = width; x > 0; x -= width / 9) context.quadraticCurveTo(x - width / 18, 42, x - width / 9, 32);
  context.fill();
  context.fillStyle = '#6b5138';
  context.fillRect(6, height - 40, width - 12, 40);
  for (let i = 0; i < 9; i++) {
    context.fillStyle = `rgba(0,0,0,${0.08 + random() * 0.16})`;
    context.fillRect(6 + i * ((width - 12) / 9), height - 40, 2, 40);
  }
  context.fillStyle = '#8a6b4a';
  context.fillRect(2, height - 45, width - 4, 6);
  const goods = ['#c4483a', '#d9b24a', '#4f7fa3', '#e6dfd0', '#7d9a5c', '#a65f32'];
  for (let i = 0; i < 11; i++) {
    context.fillStyle = goods[Math.floor(random() * goods.length)];
    const w = 6 + random() * 6;
    const h = 8 + random() * 11;
    context.fillRect(14 + i * ((width - 34) / 11), height - 45 - h, w, h);
  }
  context.fillStyle = '#b9bcc0';
  context.beginPath();
  context.ellipse(width - 28, height - 55, 10, 11, 0, 0, 7);
  context.fill();
  context.fillRect(width - 31, height - 70, 6, 6);
  grain(context, width, height, textures, 0.16);
}

function paintPlane(context, width, height) {
  const body = context.createLinearGradient(0, 40, 0, 96);
  body.addColorStop(0, '#f3f3ef');
  body.addColorStop(0.55, '#dcdcd8');
  body.addColorStop(1, '#8d9096');
  context.fillStyle = '#c9cbcb';
  context.beginPath();
  context.moveTo(12, 6);
  context.lineTo(40, 6);
  context.lineTo(66, 58);
  context.lineTo(26, 62);
  context.fill();
  context.fillStyle = '#b8342c';
  context.fillRect(13, 10, 32, 11);
  context.fillStyle = body;
  context.beginPath();
  context.moveTo(14, 58);
  context.quadraticCurveTo(120, 40, 232, 44);
  context.quadraticCurveTo(284, 48, 304, 74);
  context.quadraticCurveTo(300, 92, 256, 95);
  context.lineTo(130, 95);
  context.quadraticCurveTo(60, 84, 14, 66);
  context.fill();
  context.fillStyle = '#b8342c';
  context.fillRect(70, 73, 214, 5);
  context.fillStyle = '#26333d';
  for (let i = 0; i < 6; i++) {
    context.beginPath();
    context.roundRect(118 + i * 21, 57, 11, 11, 3);
    context.fill();
  }
  context.beginPath();
  context.moveTo(256, 52);
  context.lineTo(278, 56);
  context.lineTo(287, 67);
  context.lineTo(258, 67);
  context.fill();
  context.fillStyle = '#d7d8d5';
  context.beginPath();
  context.moveTo(120, 36);
  context.lineTo(236, 34);
  context.lineTo(232, 43);
  context.lineTo(124, 45);
  context.fill();
  context.fillStyle = '#80858b';
  context.fillRect(206, 38, 38, 13);
  context.strokeStyle = 'rgba(40,40,45,.5)';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(246, 14);
  context.lineTo(246, 74);
  context.stroke();
  context.strokeStyle = '#6a6d72';
  context.beginPath();
  context.moveTo(168, 94);
  context.lineTo(162, 116);
  context.moveTo(276, 90);
  context.lineTo(280, 116);
  context.stroke();
  context.fillStyle = '#1d1e21';
  for (const x of [161, 280]) {
    context.beginPath();
    context.arc(x, height - 9, 9, 0, 7);
    context.fill();
  }
}

function paintTerrace(context, width, height, textures) {
  const random = seededRandom(17);
  const bands = [[70, 14, width - 140], [30, 52, width - 60], [0, 90, width]];
  for (const [x, y, w] of bands) {
    context.fillStyle = '#7d7449';
    context.beginPath();
    context.ellipse(x + w / 2, y + 7, w / 2, 11, 0, 0, 7);
    context.fill();
    stoneWall(context, x + 14, y + 7, w - 28, 44, random, { gap: '#4f4a41', stone: [132, 121, 104] });
  }
  grain(context, width, height, textures, 0.2);
}

function paintCairn(context, width, height, textures, rocks) {
  let y = height;
  const sizes = [60, 48, 40, 30, 22, 13];
  sizes.forEach((size, i) => {
    const rock = rocks[i % rocks.length];
    y -= size * 0.42;
    context.drawImage(rock.canvas, width / 2 - size / 2 + (i % 2 ? 3 : -2), y - size * 0.16, size, size * 0.72);
  });
}

function paintFinalStone(context, width, height, textures) {
  const rock = bakeRock(textures, { width, height, seed: 23, tint: [122, 117, 116], snow: 0.2, rough: 0.72, scale: 2, lumpy: 0.12 });
  context.drawImage(rock.canvas, 0, 0, width, height);
  const letters = document.createElement('canvas');
  letters.width = width * 2;
  letters.height = height * 2;
  const painter = letters.getContext('2d');
  painter.scale(2, 2);
  painter.translate(width / 2 + 6, height * 0.45);
  painter.rotate(-0.035);
  painter.textAlign = 'center';
  painter.textBaseline = 'middle';
  const write = (text, y, size) => {
    painter.font = `800 ${size}px "Sofia Sans Extra Condensed", "Arial Narrow", Impact, sans-serif`;
    painter.lineWidth = 5;
    painter.lineJoin = 'round';
    painter.strokeStyle = 'rgba(226,222,212,.88)';
    painter.strokeText(text, 0, y);
    painter.fillStyle = '#a3241f';
    painter.fillText(text, 0, y);
  };
  write('EVEREST', -32, 50);
  write('BASE CAMP', 12, 50);
  write('5364 m', 50, 30);
  painter.setTransform(1, 0, 0, 1, 0, 0);
  painter.globalCompositeOperation = 'destination-out';
  const random = seededRandom(9);
  for (let i = 0; i < 900; i++) {
    painter.fillStyle = `rgba(0,0,0,${random() * 0.42})`;
    painter.beginPath();
    painter.ellipse(random() * letters.width, random() * letters.height, random() * 4, random() * 2.4, random() * 3, 0, 7);
    painter.fill();
  }
  context.drawImage(letters, 0, 0, width, height);
  const plaques = [[76, 176, 'ПАСАНГ', '2011', -0.08], [width - 116, 166, 'MAYA & TOM', '05.2019', 0.06], [148, 200, 'АННА, 62', '2024', 0.03], [width - 156, 205, 'DAWA', '1998', -0.05]];
  for (const [x, y, name, date, tilt] of plaques) {
    context.save();
    context.translate(x, y);
    context.rotate(tilt);
    context.fillStyle = 'rgba(0,0,0,.4)';
    context.fillRect(1.5, 2, 42, 19);
    const metal = context.createLinearGradient(0, 0, 42, 19);
    metal.addColorStop(0, '#b8b3a6');
    metal.addColorStop(1, '#7f7b72');
    context.fillStyle = metal;
    context.fillRect(0, 0, 42, 19);
    context.fillStyle = '#2b2927';
    context.textAlign = 'center';
    context.font = '700 6.5px sans-serif';
    context.fillText(name, 21, 8);
    context.font = '6px sans-serif';
    context.fillText(date, 21, 15.5);
    context.restore();
  }
}

export class PropLibrary {
  constructor(textures) {
    this.textures = textures;
    this.cache = new Map();
    this.rocks = [0, 1, 2, 3].map((i) => bakeRock(textures, { width: 150, height: 104, seed: 3 + i * 5, tint: [128, 122, 116] }));
    this.snowRocks = [0, 1, 2, 3].map((i) => bakeRock(textures, { width: 150, height: 104, seed: 3 + i * 5, tint: [120, 119, 122], snow: 0.62 }));
  }

  get(prop, snowy) {
    const key = `${prop.type}:${prop.variant}:${snowy}`;
    if (!this.cache.has(key)) this.cache.set(key, this.create(prop, snowy));
    return this.cache.get(key);
  }

  create({ type, variant }, snowy) {
    const { textures } = this;
    const rocks = snowy ? this.snowRocks : this.rocks;
    switch (type) {
      case 'house': return sprite(246, 190, (c, w, h) => paintHouse(c, w, h, variant, snowy, textures));
      case 'pine': return sprite(150, 300, (c, w, h) => paintPine(c, w, h, variant * 13 + 3, snowy), 1.5);
      case 'rhododendron': return sprite(210, 190, (c, w, h) => paintRhododendron(c, w, h, variant * 17 + 2, snowy));
      case 'boulder': return rocks[variant];
      case 'foreground': return sprite(270, 200, (c) => {
        c.filter = 'brightness(.36) blur(2px)';
        c.drawImage(rocks[(variant + 1) % 4].canvas, 15, 12, 240, 176);
      }, 1);
      case 'chorten': return sprite(140, 190, (c, w, h) => paintChorten(c, w, h, snowy, textures));
      case 'monastery': return sprite(460, 304, (c, w, h) => paintMonastery(c, w, h, textures));
      case 'tent': return sprite(170, 92, (c, w, h) => paintTent(c, w, h, variant));
      case 'stall': return sprite(150, 116, (c, w, h) => paintStall(c, w, h, variant, textures));
      case 'plane': return sprite(310, 126, (c, w, h) => paintPlane(c, w, h));
      case 'terrace': return sprite(1120, 150, (c, w, h) => paintTerrace(c, w, h, textures), 1.25);
      case 'cairn': return sprite(76, 120, (c, w, h) => paintCairn(c, w, h, textures, rocks));
      case 'stone': return sprite(360, 260, (c, w, h) => paintFinalStone(c, w, h, textures), 2);
      case 'wall': return sprite(210, 66, (c, w, h) => {
        const random = seededRandom(variant + 60);
        stoneWall(c, 6, 9, w - 12, h - 9, random, { gap: '#3f3b38', stone: [134, 126, 118] }, 10);
        const shade = c.createLinearGradient(0, 0, 0, h);
        shade.addColorStop(0, 'rgba(255,255,255,.08)');
        shade.addColorStop(1, 'rgba(10,10,20,.4)');
        c.fillStyle = shade;
        c.fillRect(6, 9, w - 12, h - 9);
        if (snowy) snowCap(c, [[4, 7], [w / 2, 4], [w - 4, 7]], 8, random);
        grain(c, w, h, textures, 0.2);
      });
      default: return null;
    }
  }
}

export function drawFlagLine(context, x0, y0, x1, y1, sag, time, wind, size = 13) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const count = Math.max(3, Math.floor(length / (size * 1.25)));
  const point = (t) => [lerp(x0, x1, t), lerp(y0, y1, t) + Math.sin(t * Math.PI) * sag + Math.sin(time * 2.2 + t * 7) * 2 * wind];
  context.strokeStyle = 'rgba(60,55,50,.8)';
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 0; i <= 20; i++) context.lineTo(...point(i / 20));
  context.stroke();
  for (let i = 0; i < count; i++) {
    const [ax, ay] = point((i + 0.1) / count);
    const [bx, by] = point((i + 0.9) / count);
    const flap = Math.sin(time * (4 + wind * 5) + i * 1.7) * (2 + wind * 5);
    const lift = -(0.12 + wind * 0.34) * size * (0.6 + 0.4 * Math.sin(time * 3 + i));
    const drift = -wind * size * 0.8;
    context.fillStyle = FLAG_COLORS[i % 5];
    context.beginPath();
    context.moveTo(ax, ay);
    context.lineTo(bx, by);
    context.quadraticCurveTo(bx + flap * 0.5, by + size * 0.55, bx + drift + flap * 0.4, by + size + lift);
    context.quadraticCurveTo((ax + bx) / 2 + drift, ay + size + lift + flap * 0.4, ax + drift + flap * 0.4, ay + size + lift);
    context.quadraticCurveTo(ax + flap * 0.5, ay + size * 0.55, ax, ay);
    context.fill();
    context.fillStyle = `rgba(0,0,0,${0.08 + 0.09 * (1 + Math.sin(time * 5 + i * 1.7))})`;
    context.fill();
  }
}
