import { clamp, lerp, seededRandom, smoothstep } from '../util.js';
import { sprite } from './props.js';

export const OUTFITS = {
  player: { jacket: '#b4452c', jacketLight: '#d9694a', pants: '#2c3340', pantsLight: '#465166', hat: '#d9c7a0', hatShade: '#a08c66', skin: '#c99775', pack: '#27485f', packLight: '#3f6f8e', boots: '#33261e' },
  trader: { jacket: '#6a2f45', jacketLight: '#93506a', pants: '#3a3230', pantsLight: '#564a46', hat: '#c48b34', hatShade: '#8a5c1f', skin: '#a8734f', boots: '#2c211b' },
  porter: { jacket: '#2f5b56', jacketLight: '#4d8479', pants: '#4a4032', pantsLight: '#6b5d49', hat: '#9b3530', hatShade: '#6a211e', skin: '#9c6845', boots: '#2c211b' },
  father: { jacket: '#5b6b3a', jacketLight: '#82934f', pants: '#3a3630', pantsLight: '#575148', hat: '#7d3a2c', hatShade: '#542519', skin: '#c99775', boots: '#2c211b', beard: '#6b5745' },
  shade: { jacket: '#171a22', jacketLight: '#232833', pants: '#12151c', pantsLight: '#1b1f29', hat: '#1b1f28', hatShade: '#12151c', skin: '#262a33', boots: '#0e1015' },
  elder: { jacket: '#6f2622', jacketLight: '#97403a', pants: '#54201d', pantsLight: '#7a322e', hat: '#cfa04a', hatShade: '#96702c', skin: '#a5714e', boots: '#2c211b', beard: '#dcd8d0' },
};

const joint = (x0, y0, x1, y1, a, b, bend) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const reach = Math.min(Math.hypot(dx, dy), a + b - 0.1) || 0.1;
  const angle = Math.atan2(dy, dx) + bend * Math.acos(clamp((a * a + reach * reach - b * b) / (2 * a * reach), -1, 1));
  return [x0 + Math.cos(angle) * a, y0 + Math.sin(angle) * a];
};

function limb(context, points, width, shade, light) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const [color, thickness, shift] of [[shade, width, 0], [light, width * 0.45, -width * 0.17]]) {
    context.strokeStyle = color;
    context.lineWidth = thickness;
    context.beginPath();
    points.forEach(([x, y], i) => (i ? context.lineTo(x + shift, y + shift) : context.moveTo(x + shift, y + shift)));
    context.stroke();
  }
}

function drawPole(context, hand, tip) {
  context.strokeStyle = '#1e2126';
  context.lineWidth = 2.6;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(...hand);
  context.lineTo(lerp(hand[0], tip[0], 0.22), lerp(hand[1], tip[1], 0.22));
  context.stroke();
  context.strokeStyle = '#aab4bd';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(lerp(hand[0], tip[0], 0.2), lerp(hand[1], tip[1], 0.2));
  context.lineTo(...tip);
  context.stroke();
  context.strokeStyle = '#c33d2c';
  context.beginPath();
  context.moveTo(lerp(hand[0], tip[0], 0.45), lerp(hand[1], tip[1], 0.45));
  context.lineTo(lerp(hand[0], tip[0], 0.6), lerp(hand[1], tip[1], 0.6));
  context.stroke();
}

function drawAxe(context, x, y, angle) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.strokeStyle = '#3c6a8b';
  context.lineWidth = 3;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(-10, 0);
  context.lineTo(36, 0);
  context.stroke();
  context.fillStyle = '#c4ccd3';
  context.beginPath();
  context.moveTo(33, -3);
  context.quadraticCurveTo(39, 8, 32, 19);
  context.lineTo(38, 6);
  context.lineTo(40, -4);
  context.lineTo(39, -12);
  context.lineTo(33, -11);
  context.fill();
  context.restore();
}

export function drawThermos(context, x, y, angle = 0, scale = 1) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.scale(scale, scale);
  const steel = context.createLinearGradient(-4, 0, 4, 0);
  steel.addColorStop(0, '#dfe5e8');
  steel.addColorStop(0.4, '#9ba6ad');
  steel.addColorStop(1, '#525d66');
  context.fillStyle = steel;
  context.beginPath();
  context.roundRect(-4, -7, 8, 15, 2);
  context.fill();
  context.fillStyle = '#a5332a';
  context.fillRect(-4, 0, 8, 3);
  context.fillStyle = '#2b2f34';
  context.fillRect(-3.2, -11, 6.4, 5);
  context.restore();
}

export function drawHuman(context, pose, outfit) {
  const { stride = 0, motion = 0, run = 0, crouch = 0, chest = 0, tired = 0, action = null, item = null, load = false, touch = 0, sit = 0, time = 0, mug = false, walkingPoles = false } = pose;
  const idle = Math.sin(time * 1.7) * 0.7;
  const low = Math.max(crouch, sit);
  const hip = [low * -4, -45 + low * (sit ? 29 : 21) + Math.abs(Math.sin(stride)) * 2.6 * motion];
  const lean = 0.07 + motion * 0.07 + run * 0.24 + tired * 0.2 + crouch * 0.3 - chest * 0.1 - sit * 0.03;
  const spine = 29 + chest * 1.4;
  const shoulder = [hip[0] + Math.sin(lean) * spine, hip[1] - Math.cos(lean) * spine + idle * 0.4];
  const headLean = lean * 0.6 + tired * 0.3 - chest * 0.18;
  const head = [shoulder[0] + Math.sin(headLean) * 13 + 1.5, shoulder[1] - Math.cos(headLean) * 13.5];
  const swing = lerp(16, 27, run) * motion;
  const lift = lerp(7, 15, run) * motion;
  const foot = (phase, rest) => {
    if (sit) return [rest > 0 ? 27 : 22, -3];
    return [lerp(rest, -Math.cos(phase) * swing, motion), -3 - Math.max(0, Math.sin(phase)) * lift];
  };
  const near = foot(stride, 5);
  const far = foot(stride + Math.PI, -6);
  const drawLeg = ([x, y], shaded) => {
    const knee = joint(hip[0], hip[1], x - 1, y - 2, 22, 22, -1);
    limb(context, [hip, knee, [x - 1, y - 3]], 10, shaded ? '#1d222c' : outfit.pants, shaded ? '#2b313d' : outfit.pantsLight);
    context.fillStyle = outfit.boots;
    context.beginPath();
    context.roundRect(x - 6, y - 5, 14, 8.5, [3, 4, 2, 2]);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,.16)';
    context.fillRect(x - 5, y - 4.6, 7, 1.4);
  };
  const armPhase = Math.cos(stride) * motion;
  let nearHand = [shoulder[0] + 9 + armPhase * 12, shoulder[1] + 23 - run * 7];
  let farHand = [shoulder[0] + 9 - armPhase * 12, shoulder[1] + 23 - run * 7];
  if (walkingPoles && !run) {
    nearHand = [shoulder[0] + 14 + armPhase * 8, shoulder[1] + 17];
    farHand = [shoulder[0] + 14 - armPhase * 8, shoulder[1] + 17];
  }
  if (chest > 0) {
    nearHand = [lerp(nearHand[0], shoulder[0] + 9, 0.8), lerp(nearHand[1], shoulder[1] + 19 - chest * 2, 0.8)];
  }
  if (crouch) {
    nearHand = [hip[0] + 20, hip[1] - 6];
    farHand = [hip[0] + 23, hip[1] - 4];
  }
  if (sit) {
    nearHand = [shoulder[0] + 17, shoulder[1] + 17 - mug * 2 + idle];
    farHand = [shoulder[0] + 19, shoulder[1] + 18 + idle];
  }
  if (touch) nearHand = [lerp(nearHand[0], shoulder[0] + 27, touch), lerp(nearHand[1], shoulder[1] + 6, touch)];
  let axeAngle = 1.15 + armPhase * 0.2;
  let thrust = 0;
  if (action) {
    const t = action.progress;
    if (action.kind === 'poles') {
      thrust = Math.sin(clamp(t * 1.15, 0, 1) * Math.PI);
      nearHand = [shoulder[0] + 8 + thrust * 20, shoulder[1] + 11 - thrust * 3];
    } else {
      const wind = smoothstep(0, 0.38, t);
      const strike = smoothstep(0.4, 0.56, t);
      const angle = lerp(lerp(1.1, -2.3, wind), 0.55, strike);
      nearHand = [shoulder[0] + Math.cos(angle) * 25, shoulder[1] + Math.sin(angle) * 25];
      axeAngle = angle + lerp(-0.4, 0.35, strike);
    }
  }
  const drawArm = (hand, shaded) => {
    const elbow = joint(shoulder[0], shoulder[1] + 3, hand[0], hand[1], 14.5, 14.5, 1);
    limb(context, [[shoulder[0], shoulder[1] + 3], elbow, hand], 8.4, shaded ? '#5e2519' : outfit.jacket, shaded && outfit.pack ? '#7c3422' : outfit.jacketLight);
    context.fillStyle = '#23262b';
    context.beginPath();
    context.arc(hand[0], hand[1], 4, 0, 7);
    context.fill();
  };
  const poleTip = (hand, phase) => [hand[0] - 6 + Math.max(0, Math.sin(phase)) * 13 * motion, -1 - Math.max(0, Math.sin(phase)) * 5 * motion];

  if (item === 'poles' && !sit) drawPole(context, farHand, crouch ? [farHand[0] + 8, -1] : poleTip(farHand, stride));
  drawArm(farHand, true);
  drawLeg(far, true);

  if (outfit.pack && !sit) {
    context.save();
    context.translate(hip[0], hip[1]);
    context.rotate(lean);
    const pack = context.createLinearGradient(-24, 0, -4, 0);
    pack.addColorStop(0, outfit.packLight);
    pack.addColorStop(1, outfit.pack);
    context.fillStyle = pack;
    context.beginPath();
    context.roundRect(-23, -39, 19, 37, [8, 4, 4, 7]);
    context.fill();
    context.fillStyle = 'rgba(0,0,0,.25)';
    context.fillRect(-23, -27, 19, 1.5);
    context.beginPath();
    context.roundRect(-25, -20, 9, 15, 3);
    context.fill();
    context.fillStyle = '#c4a23f';
    context.beginPath();
    context.roundRect(-24, -46, 21, 8, 4);
    context.fill();
    context.fillStyle = 'rgba(0,0,0,.2)';
    context.fillRect(-18, -46, 1.5, 8);
    context.fillRect(-10, -46, 1.5, 8);
    if (item !== 'axe') {
      context.save();
      context.translate(-20, -8);
      context.scale(0.8, 0.8);
      drawAxe(context, 0, 0, -1.65);
      context.restore();
    }
    if (load) {
      context.fillStyle = '#8c6b3d';
      context.beginPath();
      context.roundRect(-33, -76, 36, 32, 5);
      context.fill();
      context.strokeStyle = 'rgba(50,34,16,.6)';
      context.lineWidth = 1.4;
      for (let i = 1; i < 5; i++) {
        context.beginPath();
        context.moveTo(-33, -76 + i * 6.4);
        context.lineTo(3, -76 + i * 6.4);
        context.stroke();
      }
      context.strokeStyle = '#d8cdb2';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-24, -76);
      context.lineTo(-24, -44);
      context.moveTo(-6, -76);
      context.lineTo(-6, -44);
      context.stroke();
    }
    context.restore();
  }
  drawLeg(near, false);

  context.save();
  context.translate(hip[0], hip[1]);
  context.rotate(lean);
  const coat = context.createLinearGradient(-11, -30, 12, 4);
  coat.addColorStop(0, outfit.jacketLight);
  coat.addColorStop(0.55, outfit.jacket);
  coat.addColorStop(1, '#2d1712');
  context.fillStyle = coat;
  const girth = 1 + chest * 0.12;
  context.beginPath();
  context.moveTo(-9, 5);
  context.bezierCurveTo(-13 * girth, -8, -12 * girth, -24, -7, -spine - 3);
  context.lineTo(7, -spine - 3);
  context.bezierCurveTo(14 * girth, -22, 13 * girth, -8, 10, 5);
  context.closePath();
  context.fill();
  context.strokeStyle = 'rgba(30,8,4,.24)';
  context.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    context.beginPath();
    context.moveTo(-10, -4 - i * 7);
    context.quadraticCurveTo(1, -1.5 - i * 7, 11, -4 - i * 7);
    context.stroke();
  }
  if (outfit.pack) {
    context.strokeStyle = '#1b2e3c';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-3, -spine - 2);
    context.quadraticCurveTo(8, -20, -5, -8);
    context.stroke();
  }
  context.restore();

  context.save();
  context.translate(head[0], head[1]);
  context.rotate(headLean * 0.7);
  context.fillStyle = outfit.jacket;
  context.beginPath();
  context.ellipse(-1.5, 8, 7, 4.6, 0, 0, 7);
  context.fill();
  const face = context.createLinearGradient(-6, -4, 7, 5);
  face.addColorStop(0, outfit.skin);
  face.addColorStop(1, '#7d5139');
  context.fillStyle = face;
  context.beginPath();
  context.ellipse(0.5, 0, 7.4, 8.6, 0, 0, 7);
  context.fill();
  context.beginPath();
  context.moveTo(6.6, -1);
  context.lineTo(9.7, 2);
  context.lineTo(6.6, 3.4);
  context.fill();
  if (outfit.beard) {
    context.fillStyle = outfit.beard;
    context.beginPath();
    context.moveTo(7, 3);
    context.quadraticCurveTo(8, 14, 2, 16);
    context.quadraticCurveTo(-3, 10, -2, 4);
    context.fill();
    context.fillStyle = '#2a1c14';
    context.fillRect(4, -1.6, 2.6, 1.2);
  } else if (outfit.pack) {
    context.fillStyle = '#17191d';
    context.beginPath();
    context.roundRect(1.4, -3.4, 7.4, 4.8, 2);
    context.fill();
    context.fillStyle = 'rgba(150,190,220,.6)';
    context.fillRect(3, -2.7, 3.2, 1.3);
    context.fillRect(-6, -2.2, 8, 1.2);
  } else {
    context.fillStyle = '#2a1c14';
    context.fillRect(4, -1.8, 2.4, 1.7);
  }
  const hat = context.createLinearGradient(-7, -12, 8, -2);
  hat.addColorStop(0, outfit.hat);
  hat.addColorStop(1, outfit.hatShade);
  context.fillStyle = hat;
  context.beginPath();
  context.moveTo(-8.2, 1);
  context.bezierCurveTo(-10, -14, 8, -16, 8.8, -3.6);
  context.lineTo(-4, -2.6);
  context.lineTo(-5, 3.4);
  context.closePath();
  context.fill();
  context.fillStyle = outfit.hatShade;
  context.fillRect(-8, -4.6, 16.6, 2.4);
  context.beginPath();
  context.arc(-1, -12.6, 2.7, 0, 7);
  context.fill();
  context.restore();

  if (item === 'poles' && !sit) {
    if (action?.kind === 'poles') drawPole(context, nearHand, [nearHand[0] + 48 + thrust * 4, nearHand[1] + 12 - thrust * 7]);
    else drawPole(context, nearHand, crouch ? [nearHand[0] + 9, -1] : poleTip(nearHand, stride + Math.PI));
  }
  if (item === 'axe') drawAxe(context, nearHand[0], nearHand[1], axeAngle);
  if (item === 'thermos') drawThermos(context, nearHand[0] + 2, nearHand[1] + 1, 0.2);
  if (mug) {
    context.fillStyle = '#b8c0c5';
    context.fillRect(nearHand[0] + 1, nearHand[1] - 8, 8, 9);
    context.strokeStyle = '#b8c0c5';
    context.lineWidth = 1.5;
    context.strokeRect(nearHand[0] + 9, nearHand[1] - 6, 3, 5);
  }
  drawArm(nearHand, false);
}

export function drawGnome(context, gnome, time) {
  const { state, seed } = gnome;
  const striking = state === 'lunge';
  const step = Math.sin(time * 17 + gnome.phase);
  const walk = gnome.moving && state === 'chase' ? 1 : 0;
  const hop = Math.abs(step) * 2.4 * walk;
  const legs = [[-4, 1], [4, -1]];
  context.lineCap = 'round';
  for (const [x, sign] of legs) {
    context.strokeStyle = '#2f2a25';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(x * 0.8, -11 - hop);
    context.lineTo(x + step * 4 * sign * walk, -2 - Math.max(0, step * sign) * 3 * walk);
    context.stroke();
    context.fillStyle = '#1f1b18';
    context.beginPath();
    context.ellipse(x + 1.5 + step * 4 * sign * walk, -1.6 - Math.max(0, step * sign) * 3 * walk, 4.4, 2.3, 0, 0, 7);
    context.fill();
  }
  context.save();
  context.translate(0, -hop);
  context.rotate(state === 'stun' ? Math.sin(time * 14) * 0.24 : striking ? 0.3 : 0.08);
  const pick = state === 'windup' ? -2.35 : striking ? 0.5 : state === 'dig' ? -0.7 + Math.sin(time * 15) * 1.1 : -1.15 + step * 0.16 * walk;
  const body = context.createRadialGradient(-5, -21, 2, 0, -15, 15);
  body.addColorStop(0, '#8d8370');
  body.addColorStop(0.55, '#5d5547');
  body.addColorStop(1, '#2d2923');
  context.fillStyle = body;
  context.beginPath();
  context.moveTo(-9, -8);
  context.bezierCurveTo(-13, -18, -10, -25, -2, -26);
  context.bezierCurveTo(8, -27, 12, -18, 10, -8);
  context.bezierCurveTo(5, -4, -5, -4, -9, -8);
  context.fill();
  const random = seededRandom(seed * 7 + 11);
  for (let i = 0; i < 11; i++) {
    const x = (random() - 0.5) * 17;
    const y = -8 - random() * 17;
    context.fillStyle = i % 3 ? `rgba(${88 + random() * 30},${96 + random() * 24},56,.75)` : 'rgba(168,158,140,.5)';
    context.beginPath();
    context.ellipse(x, y, 1.4 + random() * 2.7, 1 + random() * 1.5, random() * 3, 0, 7);
    context.fill();
  }
  context.fillStyle = '#2b2118';
  context.fillRect(-9.6, -13, 19.4, 2.6);
  const skull = context.createRadialGradient(-1, -34, 1, 1, -29, 11);
  skull.addColorStop(0, '#9c8d77');
  skull.addColorStop(1, '#44392f');
  context.fillStyle = skull;
  context.beginPath();
  context.moveTo(-8, -29);
  context.bezierCurveTo(-9, -38, 6, -40, 9, -33);
  context.lineTo(13.5, -28.5);
  context.lineTo(8.5, -26.5);
  context.bezierCurveTo(7, -20, -6, -20, -8, -29);
  context.fill();
  context.beginPath();
  context.moveTo(-6, -31);
  context.lineTo(-14, -34);
  context.lineTo(-7, -26);
  context.fill();
  context.fillStyle = '#4a4135';
  context.beginPath();
  context.moveTo(-9, -31);
  context.quadraticCurveTo(-8, -45, -13, -47);
  context.quadraticCurveTo(5, -48, 9.5, -33);
  context.quadraticCurveTo(0, -36, -9, -31);
  context.fill();
  context.strokeStyle = '#7b7567';
  context.lineWidth = 1.6;
  for (let i = 0; i < 6; i++) {
    context.beginPath();
    context.moveTo(-3 + i * 1.9, -24);
    context.lineTo(-4 + i * 2, -17 + (i % 2) * 2);
    context.stroke();
  }
  context.fillStyle = '#17130f';
  context.beginPath();
  context.ellipse(2.4, -30.5, 2.8, 2.2, 0, 0, 7);
  context.ellipse(8, -30.5, 2, 2, 0, 0, 7);
  context.fill();
  const gleam = 0.65 + Math.sin(time * 3 + gnome.phase) * 0.2;
  context.fillStyle = `rgba(214,178,74,${gleam * 0.3})`;
  context.beginPath();
  context.arc(5, -30.5, 7, 0, 7);
  context.fill();
  context.fillStyle = `rgba(232,200,98,${gleam})`;
  context.beginPath();
  context.arc(2.8, -30.4, 1.25, 0, 7);
  context.arc(8, -30.4, 1.05, 0, 7);
  context.fill();
  context.fillStyle = '#1b130e';
  context.fillRect(3, -24.6, 6, 1.3);
  const hand = [Math.cos(pick) * 11 + 2, Math.sin(pick) * 11 - 18];
  context.save();
  context.translate(...hand);
  context.rotate(pick + 0.35);
  context.strokeStyle = '#6a4c2f';
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(-7, 0);
  context.lineTo(18, 0);
  context.stroke();
  context.strokeStyle = '#8f979d';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(12.5, -11);
  context.quadraticCurveTo(21, 0, 12.5, 12);
  context.stroke();
  context.restore();
  context.strokeStyle = '#4b4236';
  context.lineWidth = 4.6;
  context.beginPath();
  context.moveTo(4, -20);
  context.lineTo(...hand);
  context.stroke();
  context.restore();
}

function fur(context, { cx, cy, rx, ry, count, length, seed, tilt = 0, dark = 0, shadow = [66, 74, 92], lit = [238, 241, 244] }) {
  const random = seededRandom(seed);
  const strokes = [];
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(random());
    strokes.push([Math.cos(angle) * radius, Math.sin(angle) * radius, random(), random()]);
  }
  strokes.sort((a, b) => b[1] - a[1]);
  context.lineCap = 'round';
  for (const [nx, ny, tone, wobble] of strokes) {
    const light = clamp(0.56 - nx * 0.3 - ny * 0.36 + (tone - 0.5) * 0.34 - dark, 0.08, 1);
    const x = cx + nx * rx;
    const y = cy + ny * ry;
    const reach = length * (0.6 + wobble * 0.7);
    context.strokeStyle = `rgb(${shadow.map((value, i) => lerp(value, lit[i], light)).join(',')})`;
    context.lineWidth = 1.4 + tone * 1.8;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + nx * reach * 0.5 + tilt * reach * 0.3, y + reach * 0.45, x + nx * reach * 0.3 + tilt * reach + (wobble - 0.5) * 7, y + reach);
    context.stroke();
  }
}

export class YetiPainter {
  constructor() {
    this.torso = sprite(170, 190, (c) => {
      fur(c, { cx: 84, cy: 104, rx: 54, ry: 66, count: 2600, length: 24, seed: 1, dark: 0.08 });
      fur(c, { cx: 88, cy: 54, rx: 62, ry: 36, count: 2300, length: 27, seed: 2 });
    });
    this.head = sprite(96, 104, (c) => this.paintHead(c));
    this.upperArm = sprite(64, 110, (c) => fur(c, { cx: 32, cy: 42, rx: 19, ry: 36, count: 1300, length: 21, seed: 3 }));
    this.foreArm = sprite(70, 126, (c) => {
      fur(c, { cx: 34, cy: 42, rx: 17, ry: 37, count: 1300, length: 23, seed: 4 });
      c.fillStyle = '#39363a';
      c.beginPath();
      c.ellipse(35, 93, 13, 14, 0, 0, 7);
      c.fill();
      c.strokeStyle = '#2b292d';
      c.lineCap = 'round';
      c.lineWidth = 6;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.moveTo(26 + i * 6, 99);
        c.quadraticCurveTo(24 + i * 7.4, 110, 28 + i * 6.4, 118);
        c.stroke();
      }
      fur(c, { cx: 34, cy: 74, rx: 15, ry: 7, count: 260, length: 17, seed: 5 });
    });
    this.leg = sprite(84, 124, (c) => {
      fur(c, { cx: 40, cy: 50, rx: 25, ry: 44, count: 1700, length: 22, seed: 6, dark: 0.06 });
      c.fillStyle = '#2f2d32';
      c.beginPath();
      c.ellipse(47, 114, 25, 8, 0, 0, 7);
      c.fill();
      fur(c, { cx: 40, cy: 92, rx: 20, ry: 11, count: 420, length: 15, seed: 7, dark: 0.08 });
    });
    this.shaded = { leg: this.shade(this.leg), upperArm: this.shade(this.upperArm), foreArm: this.shade(this.foreArm) };
  }

  shade(image) {
    return sprite(image.width, image.height, (context) => {
      context.filter = 'brightness(.68)';
      context.drawImage(image.canvas, 0, 0, image.width, image.height);
    });
  }

  paintHead(context) {
    fur(context, { cx: 44, cy: 42, rx: 29, ry: 33, count: 1500, length: 19, seed: 8 });
    const face = context.createRadialGradient(56, 46, 3, 58, 50, 25);
    face.addColorStop(0, '#5a5353');
    face.addColorStop(0.7, '#343034');
    face.addColorStop(1, 'rgba(40,38,44,.0)');
    context.fillStyle = face;
    context.beginPath();
    context.ellipse(59, 51, 20, 25, 0.08, 0, 7);
    context.fill();
    context.fillStyle = '#4a4444';
    context.beginPath();
    context.moveTo(44, 40);
    context.quadraticCurveTo(60, 30, 77, 40);
    context.quadraticCurveTo(62, 40, 44, 45);
    context.fill();
    context.fillStyle = '#0c0b0d';
    context.beginPath();
    context.ellipse(54, 45, 5, 3.6, 0.1, 0, 7);
    context.ellipse(70, 45, 4.2, 3.4, -0.1, 0, 7);
    context.fill();
    context.fillStyle = 'rgba(206,214,220,.85)';
    context.beginPath();
    context.arc(55.4, 44.6, 1.1, 0, 7);
    context.arc(70.6, 44.6, 1, 0, 7);
    context.fill();
    context.fillStyle = '#1d1a1c';
    context.beginPath();
    context.ellipse(64, 54, 3.4, 2.4, 0, 0, 7);
    context.fill();
    context.beginPath();
    context.ellipse(63, 64, 9, 3.6, 0.04, 0, 7);
    context.fill();
    context.fillStyle = '#b9b1a0';
    for (const x of [57, 69]) {
      context.beginPath();
      context.moveTo(x - 1.6, 62);
      context.lineTo(x, 67);
      context.lineTo(x + 1.6, 62);
      context.fill();
    }
    fur(context, { cx: 48, cy: 24, rx: 25, ry: 9, count: 420, length: 15, seed: 9 });
    fur(context, { cx: 56, cy: 76, rx: 17, ry: 6, count: 320, length: 17, seed: 10, dark: 0.1 });
  }

  part(context, image, x, y, angle, pivotX, pivotY) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.drawImage(image.canvas, -pivotX, -pivotY, image.width, image.height);
    context.restore();
  }

  draw(context, yeti, time) {
    const { phase, state, timer } = yeti;
    const gait = state === 'chase' ? 1 : 0.2;
    const sway = Math.sin(phase) * gait;
    const bob = Math.abs(Math.cos(phase)) * 5 * gait + Math.sin(time * 1.6) * 1.6;
    let near = sway * 0.42 - 0.08;
    let nearBend = -0.35;
    let lean = 0.12;
    if (state === 'windup') {
      const t = smoothstep(0.95, 0.25, timer);
      near = lerp(near, -2.75, t);
      nearBend = lerp(nearBend, -0.5, t);
      lean = lerp(lean, -0.1, t);
    } else if (state === 'strike') {
      const t = smoothstep(0.5, 0.36, timer);
      near = lerp(-2.75, -0.55, t);
      nearBend = -0.15;
      lean = 0.38;
    } else if (state === 'stun') {
      lean = -0.12 + Math.sin(time * 9) * 0.03;
      near = -1.3;
      nearBend = -1.6;
    }
    const hipY = -104 + bob;
    const shoulderX = Math.sin(lean) * 92;
    const shoulderY = hipY - Math.cos(lean) * 74;
    const arm = (angle, bend, dx, parts = this) => {
      const elbowX = shoulderX + dx - Math.sin(angle) * 66;
      const elbowY = shoulderY + Math.cos(angle) * 66;
      this.part(context, parts.foreArm, elbowX, elbowY, angle + bend, 34, 14);
      this.part(context, parts.upperArm, shoulderX + dx, shoulderY, angle, 32, 16);
    };
    arm(-sway * 0.42 - 0.12, -0.35, 22, this.shaded);
    this.part(context, this.shaded.leg, 16, hipY + 4 - Math.max(0, -sway) * 7, sway * 0.33, 40, 14);
    this.part(context, this.leg, -12, hipY + 4 - Math.max(0, sway) * 7, -sway * 0.33, 40, 14);
    this.part(context, this.torso, 0, hipY + 24, lean, 84, 168);
    this.part(context, this.head, shoulderX + 24, shoulderY - 4, lean * 0.5 + Math.sin(time * 1.1) * 0.03, 36, 68);
    arm(near, nearBend, -20);
  }
}

export class YakPainter {
  constructor() {
    this.bodies = [0, 1].map((variant) => sprite(210, 150, (c) => this.paintBody(c, variant)));
  }

  paintBody(context, variant) {
    const dark = variant ? 0.02 : 0.16;
    const coat = { shadow: [18, 13, 12], lit: variant ? [128, 92, 66] : [92, 72, 60] };
    fur(context, { cx: 108, cy: 74, rx: 60, ry: 30, count: 2300, length: 30, seed: 21 + variant, dark, ...coat });
    fur(context, { cx: 160, cy: 62, rx: 27, ry: 25, count: 900, length: 26, seed: 23 + variant, dark, ...coat });
    fur(context, { cx: 46, cy: 78, rx: 6, ry: 15, count: 260, length: 34, seed: 25, dark, ...coat });
    fur(context, { cx: 184, cy: 76, rx: 15, ry: 13, count: 420, length: 13, seed: 26, dark: dark + 0.08, ...coat });
    context.fillStyle = '#5d5550';
    context.beginPath();
    context.ellipse(197, 87, 8, 7, 0.3, 0, 7);
    context.fill();
    context.fillStyle = '#0d0b0b';
    context.beginPath();
    context.arc(189, 73, 2.1, 0, 7);
    context.arc(201, 86, 1.4, 0, 7);
    context.fill();
    context.strokeStyle = '#cfc4ae';
    context.lineCap = 'round';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(178, 60);
    context.quadraticCurveTo(200, 52, 196, 30);
    context.stroke();
    context.lineWidth = 2.4;
    context.beginPath();
    context.moveTo(197, 36);
    context.lineTo(194, 24);
    context.stroke();
    const load = variant ? ['#2f6a9b', '#c9a03a'] : ['#a8362c', '#d8cdb2'];
    context.fillStyle = load[1];
    context.beginPath();
    context.roundRect(76, 36, 66, 13, 4);
    context.fill();
    context.fillStyle = load[0];
    context.beginPath();
    context.roundRect(70, 45, 37, 38, 7);
    context.roundRect(110, 43, 35, 38, 7);
    context.fill();
    context.fillStyle = 'rgba(0,0,0,.28)';
    context.fillRect(70, 63, 75, 3);
    context.strokeStyle = '#a8362c';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(163, 56);
    context.quadraticCurveTo(158, 82, 168, 98);
    context.stroke();
    context.fillStyle = '#d2a640';
    context.beginPath();
    context.arc(168, 101, 6, 0, 7);
    context.fill();
  }

  draw(context, { stride, variant }) {
    context.lineCap = 'round';
    for (const [x, phase, shade] of [[-40, 0, '#17130f'], [42, 2, '#17130f'], [-32, 3.1, '#2b241e'], [50, 5.1, '#2b241e']]) {
      const swing = Math.sin(stride + phase) * 8;
      context.strokeStyle = shade;
      context.lineWidth = 9;
      context.beginPath();
      context.moveTo(x, -40);
      context.quadraticCurveTo(x + swing * 0.2, -20, x + swing, -4 - Math.max(0, Math.cos(stride + phase)) * 5);
      context.stroke();
    }
    context.drawImage(this.bodies[variant].canvas, -108, -124 + Math.abs(Math.sin(stride)) * 2, 210, 150);
  }
}

export function drawHelicopter(context, time, power = 1) {
  const body = context.createLinearGradient(0, -80, 0, -14);
  body.addColorStop(0, '#d8483a');
  body.addColorStop(0.55, '#b02e25');
  body.addColorStop(0.56, '#ecebe6');
  body.addColorStop(1, '#8f9399');
  context.strokeStyle = '#4b4f55';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(-46, -4);
  context.lineTo(52, -4);
  context.quadraticCurveTo(64, -4, 67, -12);
  context.moveTo(-24, -4);
  context.lineTo(-17, -20);
  context.moveTo(34, -4);
  context.lineTo(28, -20);
  context.stroke();
  context.fillStyle = body;
  context.beginPath();
  context.moveTo(-52, -52);
  context.lineTo(-176, -66);
  context.lineTo(-178, -58);
  context.lineTo(-48, -28);
  context.fill();
  context.beginPath();
  context.moveTo(-60, -56);
  context.bezierCurveTo(-40, -86, 26, -86, 52, -62);
  context.bezierCurveTo(76, -44, 80, -24, 58, -17);
  context.lineTo(-30, -17);
  context.bezierCurveTo(-54, -22, -64, -38, -60, -56);
  context.fill();
  context.fillStyle = '#1f2f3b';
  context.beginPath();
  context.moveTo(26, -72);
  context.quadraticCurveTo(66, -58, 72, -36);
  context.lineTo(34, -38);
  context.fill();
  context.beginPath();
  context.roundRect(-14, -68, 32, 26, 4);
  context.fill();
  context.fillStyle = 'rgba(190,220,240,.28)';
  context.beginPath();
  context.moveTo(34, -66);
  context.lineTo(48, -58);
  context.lineTo(42, -40);
  context.lineTo(36, -40);
  context.fill();
  context.fillStyle = '#b02e25';
  context.beginPath();
  context.moveTo(-170, -62);
  context.lineTo(-190, -96);
  context.lineTo(-176, -96);
  context.lineTo(-154, -62);
  context.fill();
  context.fillStyle = '#3a3d42';
  context.fillRect(-6, -94, 8, 14);
  context.fillStyle = `rgba(40,44,50,${0.2 + 0.1 * Math.sin(time * 60)})`;
  context.beginPath();
  context.ellipse(-2, -95, 148 * power, 6, 0, 0, 7);
  context.fill();
  context.strokeStyle = 'rgba(30,33,38,.75)';
  context.lineWidth = 2.6;
  const blade = Math.cos(time * 34) * 146 * power;
  context.beginPath();
  context.moveTo(-2 - blade, -95);
  context.lineTo(-2 + blade, -95);
  context.stroke();
  context.fillStyle = 'rgba(40,44,50,.3)';
  context.beginPath();
  context.arc(-182, -84, 17, 0, 7);
  context.fill();
}
