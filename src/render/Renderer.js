import { clamp, lerp, smoothstep } from '../util.js';
import { buildTextures } from './noise.js';
import { RANGES } from './mountains.js';
import { GroundPainter, CHUNK } from './ground.js';
import { PropLibrary, drawFlagLine } from './props.js';
import { Effects } from './Effects.js';
import { SYLLABLES } from '../Voices.js';
import { Lighting, lampFlicker } from './Lighting.js';
import { OUTFITS, YakPainter, YetiPainter, drawGnome, drawHelicopter, drawHuman, drawThermos } from './figures.js';

const VIEW_HEIGHT = 720;
const EYE = 0.745;
const BASE_ZOOM = 1.16;
const REVEAL_SECONDS = 2.6;
const parseColor = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const css = (color, alpha = 1) => `rgba(${color.map(Math.round).join(',')},${alpha})`;

export class Renderer {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.context = canvas.getContext('2d', { alpha: false });
    this.game = game;
    this.time = 0;
    this.camera = { x: game.player.x, y: game.player.y, zoom: 1 };
    this.ranges = {};
    this.palette = game.map.zones.map((zone) => ({ sky: zone.sky.map(parseColor), light: parseColor(zone.light) }));
    this.crouch = 0;
    this.motion = 0;
    this.tired = 0;
    this.touch = window.matchMedia('(pointer: coarse)').matches;
    this.lighting = new Lighting();
    this.freeze = 0;
    this.reveal = 0;
    this.revealed = false;
    const { events } = game;
    events.on('strike', () => { this.freeze = 0.055; });
    events.on('parry', () => { this.freeze = 0.14; });
    events.on('hit', ({ amount }) => { this.freeze = amount > 12 ? 0.12 : 0.05; });
    events.on('yeti', () => {
      if (this.revealed) return;
      this.revealed = true;
      this.reveal = REVEAL_SECONDS;
      events.emit('reveal');
    });
    events.on('start', () => {
      this.reveal = 0;
      this.freeze = 0;
      if (game.time === 0) this.revealed = false;
    });
  }

  get cinematic() {
    return this.reveal > 0 && this.game.mode === 'play';
  }

  timeScale(dt) {
    if (this.game.mode !== 'play') return 1;
    this.reveal = Math.max(0, this.reveal - dt);
    this.freeze = Math.max(0, this.freeze - dt);
    if (this.freeze > 0) return 0.05;
    return this.reveal > 0 ? 0.22 : 1;
  }

  framing() {
    const { game } = this;
    const { player, ending, breath, monsters, encounters, map, stone } = game;
    if (game.mode === 'title') return 1.05;
    if (game.mode === 'prologue') return 1.02 + (game.prologue.time / game.prologue.shot.seconds) * 0.2 + (game.prologue.shot.place === 'father' ? 0.4 : 0);
    if (ending.epilogue) return 1.3;
    if (ending.kind === 'stone') return BASE_ZOOM * ending.zoom;
    if (ending.kind === 'evacuation') return 1;
    if (this.cinematic) return 1.42;
    if (encounters.avalanche) return 0.94;
    if (breath.active) return monsters.yetiActive ? 1.16 : 1.38;
    if (monsters.yetiActive) return 1.02;
    if (map.spanAt(player.x)?.kind === 'bridge' || encounters.caravan.length || stone.calm) return 0.96;
    return BASE_ZOOM + smoothstep(38, 8, player.oxygenLevel) * 0.2;
  }

  async prepare(onProgress) {
    const pause = () => new Promise((resolve) => setTimeout(resolve));
    const names = Object.keys(RANGES);
    const total = names.length + 2;
    let done = 0;
    const advance = async () => {
      done += 1;
      onProgress(done / total);
      await pause();
    };
    this.textures = buildTextures();
    await advance();
    for (const name of names) {
      this.ranges[name] = RANGES[name]();
      await advance();
    }
    this.ground = new GroundPainter(this.game.map, this.textures);
    this.library = new PropLibrary(this.textures);
    this.yeti = new YetiPainter();
    this.yak = new YakPainter();
    this.effects = new Effects(this.game);
    this.resize();
    await advance();
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { clientWidth, clientHeight } = this.canvas;
    const cap = Math.min(1, 1920 / (clientWidth * ratio));
    this.canvas.width = Math.max(1, Math.round(clientWidth * ratio * cap));
    this.canvas.height = Math.max(1, Math.round(clientHeight * ratio * cap));
    const aspect = this.canvas.width / this.canvas.height;
    this.height = aspect < 0.95 ? VIEW_HEIGHT * Math.min(0.95 / aspect, 1.75) : VIEW_HEIGHT;
    this.width = this.height * aspect;
    this.scale = this.canvas.height / this.height;
  }

  environment(x) {
    const { map } = this.game;
    const located = map.zoneAt(x);
    const final = located.index === 7;
    const zone = final ? map.zones[6] : located;
    const next = map.zones[zone.index + 1] ?? zone;
    const t = final ? smoothstep(located.start + 500, map.stoneX - 700, x) : zone.index === 6 ? 0 : smoothstep(zone.end - 1300, zone.end, x);
    const a = this.palette[zone.index];
    const b = this.palette[next.index];
    const mix = (key) => lerp(zone[key], next[key], t);
    return {
      sky: a.sky.map((color, i) => color.map((value, j) => lerp(value, b.sky[i][j], t))),
      light: a.light.map((value, i) => lerp(value, b.light[i], t)),
      snowfall: mix('snowfall'), fog: mix('fog'), wind: mix('wind'), snow: mix('snow'), night: mix('night'), glow: mix('glow'),
      barren: smoothstep(map.zones[4].start - 1500, map.zones[4].start + 300, x),
      finale: smoothstep(map.zones[7].start - 900, map.zones[7].start + 500, x),
    };
  }

  moveCamera(dt) {
    const { game, camera } = this;
    const { player, ending, map } = game;
    let x = player.x + player.facing * 70 + player.velocity * 0.32;
    let y = map.walkY(player.x);
    let speed = 2.6;
    if (game.mode === 'title') {
      x = map.zones[3].start + 1240 + Math.sin(this.time * 0.07) * 130;
      y = map.walkY(x);
      speed = 1000;
    } else if (game.mode === 'prologue') {
      x = game.prologue.anchor + 120 - game.prologue.time * 7;
      y = map.walkY(game.prologue.anchor);
      speed = 1000;
    } else if (ending.epilogue) {
      x = map.stoneX - 430;
      y = map.walkY(x);
      speed = 1000;
    } else if (this.cinematic && game.monsters.yeti) {
      x = lerp(player.x, game.monsters.yeti.x, 0.72);
      speed = 3.4;
    } else if (ending.kind === 'stone') {
      x = map.stoneX - (game.mode === 'ended' && this.width > 900 ? 430 : 30);
      speed = 1.2;
    }
    const jump = Math.abs(x - camera.x) > 1400 || game.mode === 'prologue';
    const blend = jump ? 1 : 1 - Math.exp(-speed * dt);
    const before = { ...camera };
    camera.x = Math.min(lerp(camera.x, x, blend), map.maxX - this.width * 0.2);
    camera.x = Math.max(camera.x, this.width / 2 + 10);
    camera.y = lerp(camera.y, y, jump ? 1 : 1 - Math.exp(-speed * 1.5 * dt));
    camera.zoom = lerp(camera.zoom, this.framing(), jump ? 1 : 1 - Math.exp(-(this.cinematic ? 3 : 1.5) * dt));
    return jump ? { dx: 0, dy: 0 } : { dx: camera.x - before.x, dy: camera.y - before.y };
  }

  draw(dt) {
    const { game, context, camera, effects } = this;
    const { player } = game;
    this.time += dt;
    const moved = this.moveCamera(dt);
    const env = this.environment(camera.x);
    const view = { ...env, ...moved, width: this.width, height: this.height, gust: game.map.isSafe(game.player.x) ? game.weather.gust * 0.3 : game.weather.gust, gold: game.ending.epilogue ? 0.35 : game.ending.gold };
    effects.update(dt, view);
    const jitter = effects.shake + (game.mode === 'play' ? clamp((12 - game.player.oxygenLevel) / 12, 0, 1) * 1.8 : 0);
    context.setTransform(this.scale, 0, 0, this.scale, (Math.random() - 0.5) * jitter * this.scale, (Math.random() - 0.5) * jitter * this.scale);
    this.drawSky(env);
    this.drawRanges(env);
    context.save();
    const { zoom } = camera;
    context.translate(this.width / 2, this.height * EYE);
    context.scale(zoom, zoom);
    context.translate(-camera.x, -camera.y);
    const reach = this.width / 2 / zoom + 20;
    const bounds = { left: camera.x - reach, right: camera.x + reach, bottom: camera.y + (this.height * (1 - EYE)) / zoom + 30 };
    this.drawWorld(env, view, bounds);
    context.restore();
    this.drawFog(env, view);
    effects.drawSnow(context, view, this.time);
    this.drawAvalanche();
    this.drawLighting(env);
    this.drawPost(env, view);
    this.drawAttackCues();
    if (game.breath.active) {
      context.save();
      context.translate(...this.screen(player.x, player.y));
      context.scale(camera.zoom, camera.zoom);
      context.translate(-player.x, -player.y);
      this.drawBreathCircle(player);
      context.restore();
    }
    if (this.time % 0.4 < dt) this.ground.prepare(camera.x + reach + CHUNK * 0.7);
  }

  drawSky(env) {
    const { context, width, height } = this;
    const [top, middle, low] = env.sky;
    const sky = context.createLinearGradient(0, 0, 0, height * 0.78);
    sky.addColorStop(0, css(top));
    sky.addColorStop(0.55, css(middle));
    sky.addColorStop(1, css(low));
    context.fillStyle = sky;
    context.fillRect(-20, -20, width + 40, height + 40);
    this.lighting.drawStars(context, width, height, smoothstep(0.5, 1, env.night), this.time, this.effects.discs.fog);
    const sunY = height * lerp(0.16, 0.4, env.glow);
    const sun = context.createRadialGradient(width * 0.2, sunY, 0, width * 0.2, sunY, height * lerp(0.75, 1.05, env.glow));
    sun.addColorStop(0, css(env.light, (0.6 + env.glow * 0.4) * (1 - env.fog) * (1 - env.night)));
    sun.addColorStop(0.12, css(env.light, (0.26 + env.glow * 0.34) * (1 - env.fog) * (1 - env.night)));
    sun.addColorStop(1, css(env.light, 0));
    context.fillStyle = sun;
    context.fillRect(-20, -20, width + 40, height + 40);
    const { fog } = this.effects.discs;
    context.globalAlpha = (0.34 + env.fog * 0.3) * (1 - env.night * 0.8);
    for (let i = 0; i < 9; i++) {
      const span = 340 + ((i * 97) % 260);
      const drift = (((i * 311 + this.time * (4 + (i % 3) * 2.4) - this.camera.x * 0.012) % (width + span * 2)) + width + span * 2) % (width + span * 2);
      context.drawImage(fog, drift - span, height * (0.1 + ((i * 37) % 30) / 100), span, 34 + ((i * 53) % 40));
    }
    context.globalAlpha = 1;
  }

  drawLayer(image, parallax, bottom, alpha, scale = 1) {
    if (alpha <= 0.01) return;
    const { context, camera, width } = this;
    const w = image.width * scale;
    const h = image.height * scale;
    let x = -((((camera.x * parallax) % w) + w) % w);
    context.globalAlpha = alpha;
    for (; x < width + 20; x += w - 0.5) context.drawImage(image, x, bottom - h, w, h);
    context.globalAlpha = 1;
  }

  drawRanges(env) {
    const { context, ranges, width, height, camera } = this;
    const { map } = this.game;
    const horizon = height * 0.85;
    const low = css(env.sky[2]);
    this.drawLayer(ranges.far, 0.045, horizon - 24, 0.84 * (1 - env.finale), 1.05);
    if (env.finale > 0) {
      const image = ranges.everest;
      const w = image.width * 0.98;
      const h = image.height * 0.98;
      const x = width * 0.6 - w * 0.5 - (camera.x - map.stoneX) * 0.05;
      context.globalAlpha = env.finale;
      context.drawImage(image, x, horizon - h + 14, w, h);
      if (x > 0) context.drawImage(image, x - w + 2, horizon - h + 14, w, h);
      if (x + w < width) context.drawImage(image, x + w - 2, horizon - h + 14, w, h);
      context.globalAlpha = 1;
    }
    if (env.glow > 0.02) {
      const alpenglow = context.createLinearGradient(0, height * 0.08, 0, height * 0.72);
      alpenglow.addColorStop(0, `rgba(255,150,92,${env.glow * 0.7})`);
      alpenglow.addColorStop(0.5, `rgba(255,128,108,${env.glow * 0.5})`);
      alpenglow.addColorStop(1, 'rgba(96,92,168,.25)');
      context.save();
      context.globalCompositeOperation = 'soft-light';
      context.fillStyle = alpenglow;
      context.fillRect(-20, 0, width + 40, height * 0.8);
      context.restore();
    }
    const veil = context.createLinearGradient(0, height * 0.3, 0, horizon);
    veil.addColorStop(0, css(env.sky[2], 0));
    veil.addColorStop(1, css(env.sky[2], 0.5 + env.fog * 0.4));
    context.fillStyle = veil;
    context.fillRect(-20, height * 0.3, width + 40, height);
    this.drawLayer(ranges.forest, 0.13, horizon + 22, 1 - env.barren);
    this.drawLayer(ranges.rock, 0.13, horizon + 22, env.barren * (1 - env.finale * 0.92));
    const mist = context.createLinearGradient(0, horizon - 200, 0, horizon + 40);
    mist.addColorStop(0, css(env.sky[2], 0));
    mist.addColorStop(1, css(env.sky[2], 0.75));
    context.fillStyle = mist;
    context.fillRect(-20, horizon - 200, width + 40, height);
    this.drawLayer(ranges.nearForest, 0.34, horizon + 54, 1 - env.barren);
    this.drawLayer(ranges.nearRock, 0.34, horizon + 54, env.barren);
    context.fillStyle = low;
    context.globalAlpha = 0.35;
    context.fillRect(-20, horizon + 40, width + 40, height);
    context.globalAlpha = 1;
  }

  drawWorld(env, view, bounds) {
    const { context, game, effects, ground } = this;
    const { map, player, inventory, monsters } = game;
    const visible = map.props.filter((prop) => prop.x > bounds.left - 620 && prop.x < bounds.right + 620);
    for (const span of map.spans) {
      if (span.kind !== 'stairs' && span.end > bounds.left && span.start < bounds.right) this.drawGap(span, env);
    }
    for (const prop of visible) if (!prop.front) this.drawProp(prop, view);
    this.drawVisionBackdrop(view);
    ground.draw(context, bounds.left, bounds.right, bounds.bottom);
    for (const span of map.spans) {
      if (span.kind !== 'stairs' && span.end > bounds.left && span.start < bounds.right) this.drawCrossing(span, view);
    }
    this.drawFootprints();
    this.drawVisionFigure();
    for (const npc of map.npcs) if (npc.x > bounds.left - 60 && npc.x < bounds.right + 60) this.drawNpc(npc);
    for (const monster of monsters.list) if (monster.type === 'yeti') this.drawMonster(monster);
    if (game.ending.epilogue) this.drawEpiloguePlayer();
    else if (game.mode === 'prologue') this.drawFather();
    else if (game.mode !== 'title') this.drawPlayer(player);
    for (const monster of monsters.list) if (monster.type === 'gnome') this.drawMonster(monster);
    this.drawCairns(bounds);
    this.drawCaravan(bounds);
    if (inventory.thermos) {
      const { x, y, spin, flying } = inventory.thermos;
      drawThermos(context, x, y, flying ? spin : 1.45, 1.3);
    }
    this.drawEvacuation(player);
    effects.drawPuffs(context);
    for (const prop of visible) if (prop.front) this.drawForeground(prop, bounds.bottom);
  }

  drawGap(span, env) {
    const { context, game } = this;
    const { map } = game;
    if (span.kind === 'ladder') {
      const y = map.walkY(span.start);
      const ice = context.createLinearGradient(0, y, 0, y + 330);
      ice.addColorStop(0, '#7fb0cd');
      ice.addColorStop(0.22, '#2f6488');
      ice.addColorStop(0.7, '#0b1c2c');
      ice.addColorStop(1, '#05090f');
      context.fillStyle = ice;
      context.beginPath();
      for (let x = span.start - 20; x <= span.end + 20; x += 10) context.lineTo(x, map.walkY(x) + 16);
      context.lineTo(span.end + 20, y + 420);
      context.lineTo(span.start - 20, y + 420);
      context.fill();
      return;
    }
    const middle = (span.start + span.end) / 2;
    const y = map.solidY(middle) - 58;
    const bank = context.createLinearGradient(0, y - 200, 0, y + 4);
    bank.addColorStop(0, 'rgba(74,84,56,0)');
    bank.addColorStop(0.55, 'rgba(74,80,58,.95)');
    bank.addColorStop(1, '#3a3c33');
    context.fillStyle = bank;
    context.fillRect(span.start + 20, y - 200, span.end - span.start - 40, 204);
    const river = context.createLinearGradient(0, y, 0, y + 90);
    river.addColorStop(0, '#9cc4c6');
    river.addColorStop(0.3, '#5f9a9f');
    river.addColorStop(1, '#28505a');
    context.fillStyle = river;
    context.fillRect(span.start + 40, y, span.end - span.start - 80, 130);
    for (let i = 0; i < 46; i++) {
      const lane = i % 9;
      const run = ((i * 137 + this.time * (60 + lane * 16)) % (span.end - span.start - 120)) + span.start + 60;
      context.strokeStyle = `rgba(240,250,250,${0.2 + (i % 4) * 0.14})`;
      context.lineWidth = 1.2 + (lane % 3);
      context.beginPath();
      context.moveTo(run, y + 4 + lane * 7);
      context.quadraticCurveTo(run + 14, y + 1 + lane * 7 + Math.sin(this.time * 4 + i) * 2, run + 26 + lane * 3, y + 4 + lane * 7);
      context.stroke();
    }
    context.fillStyle = css(env.sky[2], 0.22);
    context.fillRect(span.start + 40, y, span.end - span.start - 80, 20);
  }

  bridgeSway(span, x) {
    const { player, map } = this.game;
    const on = map.spanAt(player.x) === span;
    const strength = on ? (player.running ? 6 : Math.min(2.2, Math.abs(player.velocity) * 0.02)) : 0.8;
    const t = (x - span.start) / (span.end - span.start);
    return Math.sin(this.time * (on && player.running ? 9 : 3) + t * 7) * strength * Math.sin(t * Math.PI);
  }

  drawCrossing(span, view) {
    const { context, game } = this;
    const { map } = game;
    if (span.kind === 'ladder') {
      const y0 = map.walkY(span.start);
      const y1 = map.walkY(span.end);
      context.save();
      context.translate(span.start - 26, y0);
      context.rotate(Math.atan2(y1 - y0, span.end - span.start));
      const length = span.end - span.start + 52;
      context.fillStyle = '#59636c';
      for (let x = 10; x < length; x += 15) context.fillRect(x, -3, 3.4, 9);
      const rail = context.createLinearGradient(0, -5, 0, 1);
      rail.addColorStop(0, '#e3e9ed');
      rail.addColorStop(1, '#87929b');
      context.fillStyle = rail;
      context.fillRect(0, -4, length, 4);
      context.fillStyle = '#6f7a83';
      context.fillRect(0, 5, length, 3.4);
      context.strokeStyle = '#c0452f';
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(6, -46);
      context.quadraticCurveTo(length / 2, -30, length - 6, -46);
      context.stroke();
      context.strokeStyle = '#8b949b';
      context.lineWidth = 2.6;
      context.beginPath();
      context.moveTo(6, 4);
      context.lineTo(6, -48);
      context.moveTo(length - 6, 4);
      context.lineTo(length - 6, -48);
      context.stroke();
      context.restore();
      return;
    }
    const deck = (x) => map.walkY(x) + this.bridgeSway(span, x);
    const cable = (x) => {
      const t = (x - span.start) / (span.end - span.start);
      return deck(x) - 50 - (1 - Math.sin(t * Math.PI)) * 26;
    };
    const line = (height, color, width) => {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.beginPath();
      for (let x = span.start - 8; x <= span.end + 8; x += 20) context.lineTo(x, height(x));
      context.stroke();
    };
    context.strokeStyle = 'rgba(70,74,78,.75)';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = span.start; x <= span.end; x += 20) {
      context.moveTo(x, cable(x));
      context.lineTo(x, deck(x));
    }
    context.stroke();
    line(cable, '#54585c', 3);
    for (let x = span.start; x < span.end; x += 9) {
      context.fillStyle = (x / 9) % 3 < 1 ? '#7d8286' : '#6a6f73';
      context.fillRect(x, deck(x) - 1, 8, 6);
    }
    line((x) => deck(x) + 6, '#3b3e42', 3);
    for (const x of [span.start - 6, span.end + 6]) {
      const y = map.walkY(x);
      context.fillStyle = '#77716a';
      context.fillRect(x - 11, y - 20, 22, 30);
      context.fillStyle = '#4c5054';
      context.fillRect(x - 4, y - 88, 8, 72);
    }
    for (let x = span.start + 20; x < span.end - 160; x += 220) {
      const to = Math.min(x + 210, span.end - 10);
      drawFlagLine(context, x, cable(x) - 2, to, cable(to) - 2, 5, this.time, view.wind * 0.8 + 0.12, 11);
    }
  }

  drawProp(prop, view) {
    const { context, game } = this;
    const { map } = game;
    const y = map.solidY(prop.x) - (prop.lift ?? 0);
    const snowy = prop.snowy ?? map.zoneAt(prop.x).snow > 0.3;
    if (prop.type === 'flagline') {
      const top = y - 170;
      context.fillStyle = '#5b4a39';
      context.fillRect(prop.x - 2, top, 5, 175);
      const farY = map.solidY(prop.x + prop.span);
      context.fillRect(prop.x + prop.span - 2, farY - 150, 5, 155);
      drawFlagLine(context, prop.x, top + 4, prop.x + prop.span, farY - 148, 34, this.time, view.wind + 0.1);
      return;
    }
    if (prop.type === 'page') {
      if (game.pages.includes(prop.zoneId)) return;
      const flutter = Math.sin(this.time * 7) * 0.09;
      context.save();
      context.translate(prop.x, y - 14);
      context.fillStyle = '#7a736b';
      context.beginPath();
      context.ellipse(0, 12, 26, 11, 0, 0, 7);
      context.fill();
      context.rotate(-0.16 + flutter);
      context.fillStyle = '#f3e8c9';
      context.fillRect(-13, -14, 26, 19);
      context.fillStyle = 'rgba(70,54,30,.6)';
      for (let i = 0; i < 4; i++) context.fillRect(-10, -11 + i * 4, 20 - (i % 2) * 6, 1.3);
      context.restore();
      return;
    }
    if (prop.type === 'sign') {
      context.fillStyle = '#5b4732';
      context.fillRect(prop.x - 3, y - 72, 6, 78);
      context.fillStyle = '#d9b23a';
      context.beginPath();
      context.moveTo(prop.x - 48, y - 80);
      context.lineTo(prop.x + 44, y - 80);
      context.lineTo(prop.x + 60, y - 65);
      context.lineTo(prop.x + 44, y - 50);
      context.lineTo(prop.x - 48, y - 50);
      context.fill();
      context.fillStyle = '#26211a';
      context.font = '700 19px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(prop.text, prop.x - 2, y - 64);
      return;
    }
    const image = this.library.get(prop, snowy);
    if (!image) return;
    const w = image.width * prop.scale;
    const h = image.height * prop.scale;
    const sink = { boulder: h * 0.2, stone: 34, plane: -1, tent: 5, cairn: 6 }[prop.type] ?? 8;
    if (prop.type === 'stone') this.drawStoneFlags(prop.x, y, view, true);
    context.drawImage(image.canvas, prop.x - w / 2, y - h + sink, w, h);
    if (prop.type === 'chorten') {
      const touched = game.blessed.has(prop);
      drawFlagLine(context, prop.x, y - 172, prop.x - 150, map.solidY(prop.x - 150) - 8, 16, this.time, view.wind + 0.1, 11);
      drawFlagLine(context, prop.x, y - 172, prop.x + 150, map.solidY(prop.x + 150) - 8, 16, this.time, view.wind + (touched ? 0.45 : 0.1), 11);
    }
    if (prop.type === 'monastery') {
      drawFlagLine(context, prop.x, y - 284, prop.x - 330, y - 30, 40, this.time, view.wind + 0.1);
      drawFlagLine(context, prop.x, y - 284, prop.x + 330, y - 30, 40, this.time, view.wind + 0.1);
    }
    if (prop.type === 'stone') {
      this.drawDedication(prop.x, y);
      this.drawStoneFlags(prop.x, y, view, false);
    }
  }

  drawStoneFlags(x, y, view, behind) {
    const { context } = this;
    const wind = 0.22 + view.wind * 0.45;
    if (behind) {
      context.fillStyle = '#6a5a48';
      context.fillRect(x - 312, y - 178, 5, 186);
      context.fillRect(x + 300, y - 196, 5, 204);
      drawFlagLine(context, x - 310, y - 174, x - 40, y - 214, 40, this.time, wind, 14);
      drawFlagLine(context, x + 302, y - 192, x + 30, y - 212, 38, this.time + 2, wind, 14);
      return;
    }
    drawFlagLine(context, x - 60, y - 196, x + 118, y - 176, 9, this.time + 1, wind * 0.6, 12);
    drawFlagLine(context, x + 100, y - 184, x + 236, y - 4, 20, this.time + 3, wind, 12);
    drawFlagLine(context, x - 90, y - 176, x - 246, y - 4, 22, this.time + 5, wind, 12);
    const gear = [[-196, '#c2562b', 24, 16], [-222, '#2d5f86', 18, 22], [196, '#d3a32e', 26, 15], [226, '#51585f', 15, 21]];
    for (const [dx, color, w, h] of gear) {
      const base = this.game.map.solidY(x + dx) + 5;
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(x + dx - w / 2, base - h, w, h, 4);
      context.fill();
      context.fillStyle = 'rgba(0,0,0,.25)';
      context.fillRect(x + dx - w / 2, base - h * 0.45, w, 2);
    }
  }

  drawForeground(prop, bottom) {
    const { context, game } = this;
    const image = this.library.get(prop, game.map.zoneAt(prop.x).snow > 0.3);
    const shift = (prop.x - this.camera.x) * 0.25;
    const w = image.width * prop.scale;
    const h = image.height * prop.scale;
    context.drawImage(image.canvas, prop.x + shift - w / 2, bottom - h * 0.72, w, h);
  }

  drawShadow(x, y, radius, alpha = 0.3) {
    const { context } = this;
    context.fillStyle = `rgba(16,18,30,${alpha})`;
    context.beginPath();
    context.ellipse(x + radius * 0.3, y + 3, radius, 4.4, 0, 0, 7);
    context.fill();
  }

  drawVisionBackdrop(view) {
    const { context, game } = this;
    const vision = game.visions.current;
    if (!vision || !['sign', 'trader'].includes(vision.kind)) return;
    context.save();
    context.globalAlpha = game.visions.opacity * 0.94;
    const type = vision.kind === 'sign' ? 'sign' : 'stall';
    this.drawProp({ type, x: vision.x, text: vision.text, variant: vision.variant, scale: 1 }, view);
    context.restore();
  }

  drawVisionFigure() {
    const { context, game } = this;
    const vision = game.visions.current;
    if (!vision) return;
    const { map, player, visions } = game;
    context.save();
    context.globalAlpha = visions.opacity;
    if (vision.kind === 'steps') {
      context.fillStyle = 'rgba(38,48,72,.62)';
      vision.prints.forEach((x, i) => {
        context.beginPath();
        context.ellipse(x, map.walkY(x) + 4 + (i % 2) * 4, 8, 2.6, 0, 0, 7);
        context.fill();
      });
    } else if (vision.kind === 'silhouette' || vision.kind === 'trader') {
      const trader = vision.kind === 'trader';
      const x = vision.x + (trader ? 50 : 0);
      if (!trader) context.globalAlpha *= 0.82;
      context.translate(x, map.walkY(x) + 4);
      context.scale(player.x > x ? 1 : -1, 1);
      drawHuman(context, { time: trader ? this.time : 0 }, trader ? OUTFITS.trader : OUTFITS.shade);
    }
    context.restore();
  }

  drawFootprints() {
    const { context, effects, game } = this;
    for (const { x, life } of effects.footprints) {
      context.fillStyle = `rgba(70,92,128,${Math.min(0.5, life * 0.07)})`;
      context.beginPath();
      context.ellipse(x, game.map.solidY(x) + 5, 26, 5, 0, 0, 7);
      context.fill();
    }
  }

  drawNpc(npc) {
    const { context, game } = this;
    const y = game.map.walkY(npc.x);
    this.drawShadow(npc.x, y + 2, 17);
    context.save();
    context.translate(npc.x, y + 4);
    if (npc.role === 'elder') {
      context.fillStyle = '#5c4a38';
      context.fillRect(-16, -15, 26, 15);
    }
    context.scale(game.player.x > npc.x ? 1 : -1, 1);
    drawHuman(context, { time: this.time + npc.x, sit: npc.role === 'elder' ? 1 : 0, mug: npc.role === 'elder' }, OUTFITS[npc.role]);
    context.restore();
    if (npc.role !== 'porter') return;
    const waiting = game.jobs.activeJob?.toZone === npc.zoneIndex || game.jobs.offerAt(npc.zoneIndex);
    if (!waiting) return;
    context.fillStyle = '#8c6b3d';
    context.beginPath();
    context.roundRect(npc.x + 24, y - 24, 32, 30, 4);
    context.fill();
    context.strokeStyle = '#d8cdb2';
    context.lineWidth = 2;
    context.strokeRect(npc.x + 32, y - 24, 16, 30);
  }

  drawPlayer(player) {
    const { context, game } = this;
    const { inventory, breath, ending, jobs } = game;
    if (ending.kind === 'evacuation' && ending.time > 5.4) return;
    const speed = Math.min(1, Math.abs(player.velocity) / 70);
    this.motion = lerp(this.motion, speed, 0.25);
    this.crouch = lerp(this.crouch, player.crouching ? 1 : 0, 0.22);
    this.tired = lerp(this.tired, smoothstep(45, 8, player.oxygenLevel), 0.05);
    const span = game.map.spanAt(player.x);
    const sway = span?.kind === 'bridge' ? this.bridgeSway(span, player.x) : 0;
    const y = player.y + sway;
    if (!span) this.drawShadow(player.x, y + 2, 18);
    context.save();
    context.translate(player.x, y + (span ? 1 : 4));
    if (game.mode === 'dead') {
      const fall = smoothstep(0, 0.9, ending.time);
      context.rotate(-1.45 * fall * player.facing);
      context.translate(0, 6 * fall);
    }
    context.scale(player.facing, 1);
    const item = ending.kind ? null : inventory.selected === 'thermos' && inventory.thermosState !== 'hands' ? null : inventory.selected;
    drawHuman(context, {
      stride: player.stride, motion: this.motion, run: player.running ? 1 : 0, crouch: this.crouch > 0.03 ? this.crouch : 0,
      chest: breath.active ? breath.radius : 0, tired: this.tired * (breath.active ? 0.3 : 1), item, walkingPoles: item === 'poles',
      action: inventory.action && { kind: inventory.action.kind, progress: inventory.action.time / inventory.action.duration },
      load: jobs.carryLoad > 0, touch: ending.handOnStone ? smoothstep(1.4, 2.4, ending.time) : 0, time: this.time,
    }, OUTFITS.player);
    context.restore();
  }

  drawEpiloguePlayer() {
    const { context, game } = this;
    const x = game.map.stoneX - 430;
    const y = game.map.walkY(x);
    this.drawShadow(x, y + 2, 22);
    context.fillStyle = '#c4742f';
    context.beginPath();
    context.roundRect(x - 18, y - 14, 30, 18, 4);
    context.fill();
    context.save();
    context.translate(x, y + 4);
    drawHuman(context, { sit: 1, mug: true, time: this.time * 0.7 }, { ...OUTFITS.player, pack: null });
    context.restore();
    if (Math.random() < 0.12) this.effects.puff('white', x + 23, y - 45, { vx: 3, vy: -13, size: 4, life: 1.8, alpha: 0.4 });
  }

  drawMonster(monster) {
    const { context, game } = this;
    if (monster.hidden || monster.state === 'scattered') return;
    const ground = game.map.walkY(monster.x);
    const gnome = monster.type === 'gnome';
    const fade = monster.state === 'dissolve' ? clamp(monster.timer / monster.fade, 0, 1) : 1;
    const appear = gnome ? 1 : clamp(monster.age / 1.6, 0, 1);
    const rise = monster.state === 'dig' ? clamp(monster.timer / 1.1, 0, 1) : 0;
    context.save();
    context.globalAlpha = monster.opacity * fade * appear;
    if (!rise) this.drawShadow(monster.x, ground + 2, gnome ? 12 : 56);
    context.translate(monster.x, ground + 5 - (1 - fade) * 20);
    if (rise) {
      context.beginPath();
      context.rect(-40, -80, 80, 80);
      context.clip();
      context.translate(0, rise * 44);
    }
    const size = gnome ? monster.size * 0.94 : 1;
    context.scale(monster.facing * size, size);
    if (gnome) drawGnome(context, { ...monster, seed: monster.id }, this.time);
    else this.yeti.draw(context, monster, this.time);
    context.restore();
    if (rise && Math.random() < 0.3) {
      const snowy = game.map.zoneAt(monster.x).snow > 0.3;
      this.effects.puff(snowy ? 'white' : 'dust', monster.x + (Math.random() - 0.5) * 24, ground, { vx: (Math.random() - 0.5) * 60, vy: -40, size: 9, life: 0.6 });
    }
    if (rise) {
      context.fillStyle = game.map.zoneAt(monster.x).snow > 0.3 ? '#dbe4ee' : '#6e604d';
      context.beginPath();
      context.ellipse(monster.x, ground + 5, 21, 5 + (1 - rise) * 3, 0, 0, 7);
      context.fill();
    }
  }

  drawEvacuation(player) {
    const { context, game } = this;
    const { phone, ending } = game;
    let position = null;
    if (phone.arrival !== null && game.mode === 'play') {
      const t = 1 - phone.arrival / 5;
      position = [lerp(1500, 420, t), lerp(-620, -360, t)];
    } else if (ending.kind === 'evacuation') {
      const t = ending.time;
      const down = smoothstep(0, 4, t);
      const up = smoothstep(6.2, 12, t);
      position = [lerp(420, 128, down) + up * up * 1500, lerp(-360, 2, down) - up * 620];
      if (t > 1.5 && t < 7.5 && Math.random() < 0.7) {
        this.effects.puff('white', player.x + 128 + (Math.random() - 0.5) * 180, player.y - 4, { vx: (Math.random() - 0.5) * 420, vy: -20, size: 22, life: 1 });
      }
      if (t > 3 && t < 5.4) {
        player.x += 0.55;
        player.stride += 0.06;
      }
    }
    if (!position) return;
    context.save();
    context.translate(player.x + position[0], player.y + position[1]);
    context.scale(-1, 1);
    drawHelicopter(context, this.time);
    context.restore();
  }

  drawBreathCircle(player) {
    const { context, game } = this;
    const { breath } = game;
    const x = player.x;
    const y = player.y - 150;
    const color = breath.expanding ? '#bfe3f2' : '#f0cf93';
    context.fillStyle = 'rgba(14,22,34,.5)';
    context.beginPath();
    context.arc(x, y, 52, 0, 7);
    context.fill();
    context.fillStyle = breath.armed ? color : `${color}88`;
    context.beginPath();
    context.arc(x, y, 9 + breath.radius * 33, 0, 7);
    context.fill();
    context.strokeStyle = '#f5f2e8';
    context.lineWidth = 2.4;
    context.beginPath();
    context.arc(x, y, 44, 0, 7);
    context.stroke();
    for (let i = 0; i < breath.needed; i++) {
      const angle = -Math.PI / 2 + (i - (breath.needed - 1) / 2) * 0.42;
      context.fillStyle = i < breath.rhythm ? '#f5f2e8' : 'rgba(245,242,232,.3)';
      context.beginPath();
      context.arc(x + Math.cos(angle) * 62, y + Math.sin(angle) * 62, 5.4, 0, 7);
      context.fill();
    }
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.strokeStyle = 'rgba(10,16,26,.75)';
    context.fillStyle = '#ffffff';
    const label = (text, size, dy) => {
      context.font = `700 ${size}px "Sofia Sans", system-ui, sans-serif`;
      context.lineWidth = 4;
      context.strokeText(text, x, y + dy);
      context.fillText(text, x, y + dy);
    };
    const order = breath.expanding ? (breath.armed ? 'вдох, держи' : 'нажми и держи') : breath.armed ? 'выдох: отпусти' : 'жди';
    label(order, 17, -88);
    if (breath.feedbackTimer > 0) label(breath.feedback, 14, -110);
    if (game.mantra.syllable !== null) this.drawSyllables(game.mantra.syllable, x, y + 74);
  }

  drawFather() {
    const { context, game } = this;
    const { shot, anchor } = game.prologue;
    if (shot.place !== 'father') return;
    const y = game.map.walkY(anchor);
    context.fillStyle = '#6b665f';
    context.beginPath();
    context.roundRect(anchor - 20, y - 14, 30, 20, 6);
    context.fill();
    context.save();
    context.translate(anchor, y + 4);
    drawHuman(context, { sit: 1, tired: 0.8, time: this.time * 0.6 }, OUTFITS.father);
    context.restore();
  }

  drawSyllables(current, x, y) {
    const { context } = this;
    const first = current < 3 ? 0 : 3;
    context.font = '500 25px "Caveat", cursive';
    SYLLABLES.slice(first, first + 3).forEach(({ text }, i) => {
      context.globalAlpha = first + i === current ? 1 : 0.45;
      context.strokeText(text, x + (i - 1) * 44, y);
      context.fillText(text, x + (i - 1) * 44, y);
    });
    context.globalAlpha = 1;
  }

  drawDedication(x, y) {
    const { context, game } = this;
    if (!game.dedication || game.ending.kind !== 'stone') return;
    const width = 66;
    context.save();
    context.globalAlpha = smoothstep(1.4, 3, game.ending.time);
    context.translate(x + 71, y - 33);
    context.rotate(-0.03);
    context.fillStyle = 'rgba(0,0,0,.4)';
    context.fillRect(1.5, 2, width, 22);
    context.fillStyle = '#c9c4b6';
    context.fillRect(0, 0, width, 22);
    context.fillStyle = '#2b2927';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    let size = 14;
    do {
      context.font = `700 ${size}px "Sofia Sans", sans-serif`;
      size -= 0.5;
    } while (context.measureText(game.dedication).width > width - 8 && size > 5);
    context.fillText(game.dedication, width / 2, 11.5);
    context.restore();
  }

  drawCairns(bounds) {
    const { context, game } = this;
    for (const { x, stones } of game.monsters.cairns) {
      if (x < bounds.left - 40 || x > bounds.right + 40) continue;
      const ground = game.map.walkY(x) + 5;
      this.drawShadow(x, ground - 2, 11);
      for (let i = 0; i < stones; i++) {
        const width = 11 - i * 1.7;
        const y = ground - 4 - i * 7;
        const shift = Math.sin(i * 2.4 + x) * 1.5;
        const tone = context.createLinearGradient(0, y - 4, 0, y + 4);
        tone.addColorStop(0, '#b3aca1');
        tone.addColorStop(1, '#4c4742');
        context.fillStyle = tone;
        context.beginPath();
        context.ellipse(x + shift, y, width, 4.2, 0, 0, 7);
        context.fill();
      }
    }
  }

  drawAttackCues() {
    const { context, game, camera } = this;
    if (game.mode !== 'play') return;
    for (const monster of game.monsters.threats) {
      if (monster.state !== 'windup') continue;
      const yeti = monster.type === 'yeti';
      const ready = game.monsters.canParry(monster);
      const left = clamp(monster.timer / (yeti ? 0.95 : monster.windup), 0, 1);
      const [x, y] = this.screen(monster.x, game.map.walkY(monster.x) - (yeti ? 250 : 74));
      const radius = 17 * Math.max(1, camera.zoom * 0.95);
      const color = yeti ? '#ff7a63' : ready ? '#ffcf4a' : '#f5f2e8';
      context.save();
      context.fillStyle = ready ? color : 'rgba(12,20,34,.82)';
      context.beginPath();
      context.arc(x, y, radius, 0, 7);
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 3.5;
      context.beginPath();
      context.arc(x, y, radius + 3 + left * 34, 0, 7);
      context.stroke();
      context.fillStyle = ready ? '#1d1a12' : '#ffffff';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = `800 ${radius * 1.15}px "Sofia Sans", sans-serif`;
      context.fillText(yeti ? '!' : 'F', x, y + 1);
      if (yeti || this.touch) {
        const label = yeti ? 'Отойди' : 'Удар';
        context.font = '700 17px "Sofia Sans", sans-serif';
        context.lineWidth = 4;
        context.strokeStyle = 'rgba(10,16,26,.8)';
        context.strokeText(label, x, y - radius - 48);
        context.fillStyle = '#ffffff';
        context.fillText(label, x, y - radius - 48);
      }
      context.restore();
    }
  }

  drawCaravan(bounds) {
    const { context, game } = this;
    for (const member of game.encounters.caravan) {
      if (member.x < bounds.left - 150 || member.x > bounds.right + 150) continue;
      const span = game.map.spanAt(member.x);
      const y = game.map.walkY(member.x) + (span?.kind === 'bridge' ? this.bridgeSway(span, member.x) : 0);
      if (!span) this.drawShadow(member.x, y + 2, member.type === 'yak' ? 62 : 17);
      context.save();
      context.translate(member.x, y + 4);
      context.scale(-1, 1);
      if (member.type === 'yak') this.yak.draw(context, member);
      else drawHuman(context, { stride: member.stride * 1.2, motion: 0.8, time: this.time }, OUTFITS.porter);
      context.restore();
    }
  }

  screen(x, y) {
    const { camera, width, height } = this;
    return [width / 2 + (x - camera.x) * camera.zoom, height * EYE + (y - camera.y) * camera.zoom];
  }

  drawAvalanche() {
    const { context, game, width, height, effects } = this;
    const { encounters } = game;
    const { front } = encounters;
    if (front === null) return;
    if (Math.random() < 0.7) effects.shake = Math.max(effects.shake, encounters.rumble * 6);
    if (front < -0.35) return;
    const edge = lerp(width * 1.35, -width * 1.1, clamp((front + 0.35) / 1.35, 0, 1.3));
    const fade = clamp(2 - front, 0, 1);
    context.save();
    for (let i = 0; i < 46; i++) {
      const column = i % 9;
      const size = 330 + ((i * 83) % 260);
      const x = edge + column * 150 + Math.sin(this.time * 2.6 + i) * 34 + ((i * 47) % 80);
      const y = height * (0.98 - ((i * 29) % 84) / 100) + Math.sin(this.time * 3.1 + i * 2) * 26 + (column === 0 ? 90 : 0);
      if (x > width + size || x < -size) continue;
      context.globalAlpha = 0.93 * fade;
      context.drawImage(effects.discs.white, x - size / 2, y - size / 2, size, size);
    }
    const whiteout = smoothstep(0.3, 0.52, front) * (1 - smoothstep(0.8, 1.6, front));
    context.globalAlpha = whiteout * 0.93;
    context.fillStyle = '#e9eff6';
    context.fillRect(-20, -20, width + 40, height + 40);
    context.restore();
  }

  drawLighting(env) {
    if (env.night < 0.03) return;
    const { game, camera, width, height, context } = this;
    const { map, player, monsters, ending } = game;
    const { zoom } = camera;
    const sources = [];
    const reach = width / zoom / 2 + 300;
    const near = (x) => Math.abs(x - camera.x) < reach;
    let lamp = null;
    for (const prop of map.props) {
      if (!near(prop.x) || !['house', 'tent', 'stall', 'chorten'].includes(prop.type)) continue;
      const tent = prop.type === 'tent';
      const [x, y] = this.screen(prop.x, map.solidY(prop.x) - (tent ? 34 : 72));
      const flicker = 0.9 + Math.sin(this.time * 5 + prop.x) * 0.06;
      sources.push({ x, y, radius: (tent ? 110 : prop.type === 'chorten' ? 90 : 165) * zoom, color: tent ? '255,190,110' : '255,176,92', power: (prop.type === 'chorten' ? 0.4 : 0.85) * flicker });
    }
    if (game.mode === 'prologue' && game.prologue.shot.place === 'father') {
      const [x, y] = this.screen(game.prologue.anchor, map.walkY(game.prologue.anchor) - 45);
      lamp = { x: x + 8 * zoom, y, facing: 1, tilt: 0.3, power: lampFlicker(this.time, game.prologue.shot.eyes ? 13 : 60) * 1.3, reach: 420 * zoom };
      sources.push({ x, y: y + 20 * zoom, radius: 95 * zoom, color: '255,214,160', power: 0.6 });
    }
    const playing = !['title', 'prologue'].includes(game.mode) && !ending.epilogue && !(ending.kind === 'evacuation' && ending.time > 5.4);
    if (playing) {
      const [x, y] = this.screen(player.x + player.facing * 9, player.y - (player.crouching ? 60 : 84));
      const flicker = lampFlicker(this.time, player.oxygenLevel);
      lamp = { x, y, facing: player.facing, tilt: 0.13 + (player.crouching ? 0.12 : 0) + Math.sin(player.stride) * 0.018, power: flicker * 1.5, reach: 640 * zoom };
      sources.push({ x, y: y + 30 * zoom, radius: 125 * zoom, color: '210,214,240', power: 0.42 * flicker });
    }
    this.lighting.apply(context, { width: width + 20, height: height + 20, night: env.night, sources, lamp });
    context.save();
    context.globalCompositeOperation = 'lighter';
    const watchers = game.mode === 'prologue' && game.prologue.shot.eyes
      ? [-250, -205, 235, 290, 330, -320, 390].map((dx, id) => ({ id, type: 'gnome', state: 'chase', size: 1 + (id % 3) * 0.12, facing: -Math.sign(dx), x: game.prologue.anchor + dx })).slice(0, Math.max(0, Math.floor(game.prologue.time * 1.3 - 1)))
      : monsters.threats;
    for (const monster of watchers) {
      if (['scattered', 'dig'].includes(monster.state)) continue;
      const yeti = monster.type === 'yeti';
      const blink = Math.sin(this.time * 0.9 + monster.id * 2.1) > 0.97 ? 0 : 1;
      const [x, y] = this.screen(monster.x + monster.facing * (yeti ? 47 : 5), map.walkY(monster.x) - (yeti ? 200 : 26 * monster.size));
      for (const side of [-1, 1]) {
        const radius = (yeti ? 11 : 7) * zoom;
        const ex = x + side * (yeti ? 8 : 2.7) * zoom;
        const glow = context.createRadialGradient(ex, y, 0, ex, y, radius);
        const color = yeti ? '214,232,255' : '255,206,92';
        glow.addColorStop(0, `rgba(${color},${env.night * blink})`);
        glow.addColorStop(0.25, `rgba(${color},${env.night * blink * 0.45})`);
        glow.addColorStop(1, `rgba(${color},0)`);
        context.fillStyle = glow;
        context.fillRect(ex - radius, y - radius, radius * 2, radius * 2);
      }
    }
    context.restore();
  }

  drawFog(env, view) {
    const { context, width, height, effects } = this;
    const density = env.fog * (1 - view.gold * 0.7) * (1 - env.night * 0.45);
    for (let i = 0; i < 7; i++) {
      const span = 620 + ((i * 173) % 420);
      const travel = width + span * 2;
      const x = ((((i * 421 - this.time * (16 + i * 5 + env.wind * 40) - this.camera.x * (0.5 + i * 0.09)) % travel) + travel) % travel) - span;
      context.globalAlpha = density * (0.4 + (i % 3) * 0.14);
      context.drawImage(effects.discs.fog, x, height * (0.42 + ((i * 29) % 36) / 100), span, 200);
    }
    context.globalAlpha = 1;
  }

  drawPost(env, view) {
    const { context, width, height, effects, game } = this;
    const { player, ending, dexamethasone, mode } = game;
    context.globalCompositeOperation = 'multiply';
    context.fillStyle = css(env.light, 0.42);
    context.fillRect(-20, -20, width + 40, height + 40);
    context.globalCompositeOperation = 'source-over';
    const playing = ['play', 'dead', 'paused'].includes(mode);
    const clear = dexamethasone.effect > 0;
    const hypoxia = playing && !clear ? smoothstep(42, 4, player.oxygenLevel) : 0;
    if (hypoxia > 0.02) {
      context.globalCompositeOperation = 'saturation';
      context.fillStyle = `rgba(128,128,128,${hypoxia * 0.72})`;
      context.fillRect(-20, -20, width + 40, height + 40);
      context.globalCompositeOperation = 'source-over';
      if (hypoxia > 0.45) {
        context.globalAlpha = (hypoxia - 0.45) * 0.5;
        const drift = Math.sin(this.time * 1.7) * 13 * hypoxia;
        context.drawImage(this.canvas, 0, 0, this.canvas.width, this.canvas.height, drift, Math.cos(this.time * 1.3) * 4, width, height);
        context.globalAlpha = 1;
      }
    }
    const pulse = hypoxia * (0.5 + 0.5 * Math.sin(this.time * 7.5)) * 0.1;
    const dark = lerp(0.36, 0.95, hypoxia) + pulse;
    const inner = height * lerp(0.52, 0.16, hypoxia);
    const vignette = context.createRadialGradient(width / 2, height * 0.55, inner, width / 2, height * 0.55, Math.hypot(width, height) * 0.58);
    vignette.addColorStop(0, 'rgba(8,10,18,0)');
    vignette.addColorStop(1, `rgba(8,10,18,${Math.min(0.97, dark) * (1 - view.gold)})`);
    context.fillStyle = vignette;
    context.fillRect(-20, -20, width + 40, height + 40);
    const red = playing ? Math.max(effects.redness, clear ? 0 : smoothstep(30, 0, player.health) * 0.4) : 0;
    if (red > 0.02) {
      const blood = context.createRadialGradient(width / 2, height / 2, height * 0.22, width / 2, height / 2, Math.hypot(width, height) * 0.56);
      blood.addColorStop(0, 'rgba(120,10,12,0)');
      blood.addColorStop(1, `rgba(134,12,14,${red * 0.85})`);
      context.fillStyle = blood;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
    if (effects.flash > 0) {
      context.fillStyle = `rgba(236,246,252,${effects.flash * 0.6})`;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
    if (ending.dim > 0 && !ending.epilogue) {
      context.fillStyle = `rgba(10,14,24,${ending.dim})`;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
    if (view.gold > 0) {
      const warmth = context.createLinearGradient(0, 0, width, height);
      warmth.addColorStop(0, `rgba(255,236,190,${view.gold * 0.34})`);
      warmth.addColorStop(1, `rgba(255,222,170,${view.gold * 0.08})`);
      context.fillStyle = warmth;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
    if (mode === 'prologue') {
      context.fillStyle = `rgba(4,6,11,${1 - game.prologue.visibility * 0.84})`;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
    if (mode === 'dead') {
      context.fillStyle = `rgba(6,8,14,${smoothstep(0.4, 2.6, ending.time) * 0.72})`;
      context.fillRect(-20, -20, width + 40, height + 40);
    }
  }
}

