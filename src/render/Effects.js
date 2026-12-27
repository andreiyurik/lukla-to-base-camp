import { clamp } from '../util.js';

const softDisc = (color) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `rgba(${color},.75)`);
  gradient.addColorStop(0.45, `rgba(${color},.32)`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return canvas;
};

export class Effects {
  constructor(game) {
    this.game = game;
    this.puffs = [];
    this.flakes = Array.from({ length: 420 }, () => ({ x: Math.random(), y: Math.random(), z: 0.25 + Math.random() ** 2 * 1.1, phase: Math.random() * 6 }));
    this.footprints = [];
    this.shake = 0;
    this.redness = 0;
    this.flash = 0;
    this.discs = { smoke: softDisc('58,58,68'), white: softDisc('232,238,244'), warm: softDisc('246,214,160'), gold: softDisc('246,206,112'), dust: softDisc('168,152,130'), fog: softDisc('214,224,232') };
    this.listen();
  }

  listen() {
    const { events, map } = this.game;
    const ground = (x) => map.walkY(x);
    events.on('smoke', ({ x, size }) => {
      for (let i = 0; i < 9 * size + 5; i++) {
        this.puff('smoke', x + (Math.random() - 0.5) * 34 * size, ground(x) - Math.random() * 46 * size - 5, { vx: (Math.random() - 0.5) * 44, vy: -18 - Math.random() * 46, size: 22 + Math.random() * 24 * Math.sqrt(size), life: 1 + Math.random() * 1.1 });
      }
    });
    events.on('step', ({ running, tile }) => {
      const { player } = this.game;
      const snowy = map.zoneAt(player.x).snow > 0.35;
      if (tile === 'bridge' || tile === 'ladder') return;
      if (running || snowy) this.puff(snowy ? 'white' : 'dust', player.x - player.facing * 6, player.y - 3, { vx: -player.facing * 16, vy: -14, size: running ? 13 : 8, life: 0.6 });
    });
    events.on('yetiStep', ({ x, distance }) => {
      this.shake = Math.max(this.shake, 5.5 * clamp(1 - distance / 700, 0, 1));
      this.footprints.push({ x, life: 14 });
      for (let i = 0; i < 5; i++) this.puff('white', x + (Math.random() - 0.5) * 50, ground(x) - 4, { vx: (Math.random() - 0.5) * 80, vy: -22, size: 20, life: 0.8 });
    });
    events.on('yetiStrike', () => { this.shake = Math.max(this.shake, 9); });
    events.on('hit', ({ amount }) => {
      this.shake = Math.max(this.shake, 5 + amount * 0.45);
      this.redness = Math.min(1, this.redness + 0.35 + amount * 0.03);
    });
    events.on('splash', ({ x, y }) => {
      for (let i = 0; i < 16; i++) this.puff('warm', x + (Math.random() - 0.5) * 110, y - Math.random() * 50, { vx: (Math.random() - 0.5) * 34, vy: -14 - Math.random() * 14, size: 46 + Math.random() * 38, life: 2.2 + Math.random() });
    });
    events.on('parry', ({ x }) => {
      for (let i = 0; i < 14; i++) this.puff('gold', x, ground(x) - 26, { vx: (Math.random() - 0.5) * 260, vy: -30 - Math.random() * 150, size: 7 + Math.random() * 8, life: 0.5 + Math.random() * 0.4 });
    });
    events.on('avalancheHit', () => { this.shake = Math.max(this.shake, 16); });
    events.on('exhale', () => this.vapour(9));
    events.on('inject', () => {
      this.flash = 1;
      this.shake = 0;
      this.redness = 0;
    });
    events.on('breathComplete', () => { this.redness = 0; });
    events.on('start', () => {
      this.puffs = [];
      this.redness = 0;
      this.shake = 0;
    });
  }

  vapour(count) {
    const { player } = this.game;
    for (let i = 0; i < count; i++) {
      this.puff('white', player.x + player.facing * 15, player.y - 78 + (player.crouching ? 20 : 0), { vx: player.facing * (20 + Math.random() * 46), vy: -6 - Math.random() * 10, size: 7 + Math.random() * 9, life: 0.9 + Math.random() * 0.5, alpha: 0.45 });
    }
  }

  puff(kind, x, y, { vx = 0, vy = 0, size = 20, life = 1, alpha = 0.8 }) {
    if (this.puffs.length > 260) this.puffs.shift();
    this.puffs.push({ kind, x, y, vx, vy, size, life, age: 0, alpha });
  }

  update(dt, view) {
    this.shake *= Math.exp(-5.5 * dt);
    this.redness = Math.max(0, this.redness - dt * 0.55);
    this.flash = Math.max(0, this.flash - dt * 1.4);
    for (const puff of this.puffs) {
      puff.age += dt;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.vx *= Math.exp(-1.2 * dt);
    }
    this.puffs = this.puffs.filter((puff) => puff.age < puff.life);
    for (const print of this.footprints) print.life -= dt;
    this.footprints = this.footprints.filter((print) => print.life > 0).slice(-14);
    const wind = view.wind * 190 + view.gust * 620;
    const calm = 1 - view.gold;
    for (const flake of this.flakes) {
      flake.x -= ((wind * calm + 14) * flake.z * dt + view.dx * flake.z * 0.9) / view.width;
      flake.y += ((52 + 58 * flake.z) * calm + 9) * flake.z * dt / view.height - (view.dy * flake.z * 0.9) / view.height;
      flake.x = ((flake.x % 1) + 1) % 1;
      flake.y = ((flake.y % 1) + 1) % 1;
    }
  }

  drawPuffs(context) {
    for (const puff of this.puffs) {
      const t = puff.age / puff.life;
      const size = puff.size * (1 + t * 1.7);
      context.globalAlpha = puff.alpha * (1 - t) * Math.min(1, t * 9 + 0.2);
      context.drawImage(this.discs[puff.kind], puff.x - size, puff.y - size, size * 2, size * 2);
    }
    context.globalAlpha = 1;
  }

  drawSnow(context, view, time) {
    const amount = Math.max(view.snowfall, view.gold * 0.8, view.gust * 0.8 * Math.min(1, view.snowfall * 3));
    const visible = Math.floor(this.flakes.length * clamp(amount, 0, 1));
    const streak = 1 + view.gust * 4.5 + view.wind * 0.9;
    for (let i = 0; i < visible; i++) {
      const flake = this.flakes[i];
      const x = flake.x * view.width + Math.sin(time * 1.3 + flake.phase) * 9;
      const y = flake.y * view.height;
      const size = 0.7 + flake.z * 1.25;
      if (view.gold > 0.02) {
        const glow = size * (2 + view.gold * 3.4);
        context.globalAlpha = view.gold * (0.45 + 0.4 * Math.sin(time * 1.5 + flake.phase));
        context.drawImage(this.discs.gold, x - glow, y - glow, glow * 2, glow * 2);
      }
      context.globalAlpha = (0.35 + flake.z * 0.45) * (1 - view.gold * 0.85);
      context.fillStyle = '#f4f8fc';
      context.beginPath();
      context.ellipse(x, y, size * streak, size, -0.24 * view.wind, 0, 7);
      context.fill();
    }
    context.globalAlpha = 1;
  }
}
