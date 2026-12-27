import { LOW_OXYGEN_THOUGHTS, YETI_THOUGHTS } from './config.js';
import { clamp, lerp } from './util.js';

const GNOME = { health: 30, speed: 128, frenzy: 196, reach: 34, digSeconds: 1.1, windup: 0.8, lessonWindup: 1.5, parryShare: 0.62, waitDistance: 82, pause: 0.45 };
const LESSON_PARRIES = 2;
const YETI = { speed: 64, frenzy: 98, reach: 104, damage: 28, windup: 0.95 };
const GNOME_LIMIT = 9;

export class MonsterSystem {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.spawnTimer = 2;
    this.calmTimer = 0;
    this.yetiCooldown = 22;
    this.thoughtTimer = 0;
    this.nextId = 1;
    this.attackPause = 0;
    this.cairns = [];
  }

  get attacker() {
    return this.list.find((monster) => monster.type === 'gnome' && ['windup', 'lunge'].includes(monster.state)) ?? null;
  }

  canParry(gnome) {
    return gnome.type === 'gnome' && gnome.state === 'windup' && gnome.timer <= gnome.windup * GNOME.parryShare;
  }

  urgentTarget(x, reach) {
    const near = this.threats.filter((monster) => !['scattered', 'dig'].includes(monster.state) && Math.abs(monster.x - x) < reach);
    return near.find((monster) => monster.state === 'windup') ?? near.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0] ?? null;
  }

  get yeti() {
    return this.list.find((monster) => monster.type === 'yeti' && monster.state !== 'dissolve') ?? null;
  }

  get yetiActive() {
    return this.yeti !== null;
  }

  get threats() {
    return this.list.filter((monster) => monster.state !== 'dissolve');
  }

  update(dt) {
    const { player, map, dexamethasone, stone } = this.game;
    const safe = map.isSafe(player.x) || stone.calm;
    this.calmTimer = Math.max(0, this.calmTimer - dt);
    this.thoughtTimer = Math.max(0, this.thoughtTimer - dt);
    if (!safe) this.yetiCooldown = Math.max(0, this.yetiCooldown - dt / this.game.difficulty.interval);
    if (safe && this.threats.length) this.disperseAll('shelter');
    if (!safe && this.calmTimer === 0 && dexamethasone.effect <= 0) this.spawn(dt);
    this.attackPause = Math.max(0, this.attackPause - dt);
    for (const monster of this.list) {
      if (monster.type === 'yeti') this.updateYeti(monster, dt);
      else this.updateGnome(monster, dt);
    }
    this.list = this.list.filter((monster) => !monster.gone);
  }

  spawn(dt) {
    const { player, map } = this.game;
    const zone = map.zoneAt(player.x);
    const oxygen = player.oxygenLevel;
    const rules = zone.gnomes;
    if (rules && oxygen < rules.below && (!rules.onlyRunning || player.running || oxygen < 30)) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = lerp(4.5, 8.5, clamp(oxygen / 30, 0, 1)) * this.game.difficulty.interval;
        this.spawnGroup(rules, oxygen);
      }
    }
    const summoned = oxygen < 15 && zone.index > 0;
    const haunting = zone.yeti && oxygen < 60;
    if (this.yetiActive || !(summoned || haunting)) return;
    if (this.yetiCooldown === 0 || (summoned && this.yetiCooldown < 12)) this.spawnYeti();
  }

  spawnGroup(rules, oxygen) {
    const { random, player, map } = this.game;
    const severity = 1 - clamp(oxygen / rules.below, 0, 1);
    const wanted = Math.round(lerp(rules.group[0], rules.group[1], clamp(severity + random() * 0.4, 0, 1)));
    const room = GNOME_LIMIT - this.list.filter((monster) => monster.type === 'gnome').length;
    for (let i = 0; i < Math.min(wanted, room); i++) {
      const side = i % 3 === 2 ? -player.facing : player.facing;
      let x = player.x + side * (120 + random() * 210);
      if (map.spanAt(x)) x = player.x + side * 90;
      this.list.push({
        id: this.nextId++, type: 'gnome', x, facing: -side, state: 'dig', timer: GNOME.digSeconds + random() * 0.7,
        health: GNOME.health, velocity: 0, cooldown: 0.6 + random(), phase: random() * 6, size: 0.88 + random() * 0.3,
        damage: rules.damage, opacity: rules.opacity, offset: (random() - 0.5) * 34, animation: 0,
      });
    }
    this.game.events.emit('dig', { count: wanted });
    this.think(LOW_OXYGEN_THOUGHTS);
  }

  spawnYeti() {
    const { random, player } = this.game;
    const side = random() < 0.6 ? -1 : 1;
    this.list.push({
      id: this.nextId++, type: 'yeti', x: Math.max(120, player.x + side * 600), facing: -side, state: 'chase', timer: 0,
      velocity: 0, cooldown: 0.5, phase: 0, size: 1, damage: YETI.damage, opacity: 1, animation: 0, offset: 0, age: 0,
    });
    this.yetiCooldown = 55;
    this.game.breath.startle();
    this.game.events.emit('yeti');
    this.think(YETI_THOUGHTS, true);
  }

  think(lines, force = false) {
    if (this.thoughtTimer > 0 && !force) return;
    this.thoughtTimer = 14;
    this.game.events.emit('thought', lines[Math.floor(this.game.random() * lines.length)]);
  }

  settleStates(monster, dt) {
    monster.animation += dt;
    monster.timer -= dt;
    if (monster.state === 'dissolve') {
      if (monster.timer <= 0) monster.gone = true;
      return true;
    }
    if (monster.state === 'stun') {
      monster.x += monster.velocity * dt;
      monster.velocity *= Math.exp(-6 * dt);
      if (monster.timer <= 0) monster.state = 'chase';
      return true;
    }
    return false;
  }

  updateGnome(gnome, dt) {
    if (this.settleStates(gnome, dt)) return;
    const { player } = this.game;
    const distance = player.x + gnome.offset - gnome.x;
    if (Math.abs(distance) > 1100) {
      gnome.gone = true;
      return;
    }
    if (gnome.state === 'dig') {
      if (gnome.timer <= 0) gnome.state = 'chase';
      return;
    }
    if (gnome.state === 'scattered') {
      if (gnome.timer > 0) return;
      gnome.x = player.x + (this.game.random() < 0.5 ? -1 : 1) * (130 + this.game.random() * 120);
      gnome.health = GNOME.health;
      gnome.state = 'dig';
      gnome.timer = GNOME.digSeconds;
      return;
    }
    if (gnome.state === 'windup') {
      if (gnome.timer <= 0) {
        gnome.state = 'lunge';
        gnome.timer = 0.24;
        gnome.struck = false;
      }
      return;
    }
    if (gnome.state === 'lunge') {
      gnome.x += gnome.facing * 210 * dt;
      if (!gnome.struck && Math.abs(player.x - gnome.x) < GNOME.reach) {
        gnome.struck = true;
        player.damage(gnome.damage, 'gnomes');
      }
      if (gnome.timer <= 0) {
        gnome.state = 'chase';
        gnome.cooldown = 1.1 + this.game.random() * 1.3;
        this.attackPause = GNOME.pause;
      }
      return;
    }
    gnome.cooldown -= dt;
    gnome.facing = Math.sign(player.x - gnome.x) || 1;
    const speed = player.running ? GNOME.frenzy : GNOME.speed;
    const waiting = Boolean(this.attacker) || this.attackPause > 0 || gnome.cooldown > 0.5;
    const gap = waiting ? GNOME.waitDistance + (gnome.id % 3) * 17 : 26;
    if (Math.abs(distance) > gap) {
      const jitter = 0.8 + Math.sin(gnome.animation * 5 + gnome.phase) * 0.35;
      gnome.x += Math.sign(distance) * speed * jitter * dt;
      gnome.moving = true;
    } else {
      gnome.moving = false;
    }
    if (gnome.cooldown <= 0 && !this.attacker && this.attackPause === 0 && Math.abs(player.x - gnome.x) < 58) {
      gnome.state = 'windup';
      gnome.windup = this.game.stats.parries < LESSON_PARRIES ? GNOME.lessonWindup : GNOME.windup;
      gnome.timer = gnome.windup;
      this.game.events.emit('gnomeWindup', { x: gnome.x });
    }
  }

  updateYeti(yeti, dt) {
    yeti.age += dt;
    if (this.settleStates(yeti, dt)) return;
    const { player, events } = this.game;
    const distance = player.x - yeti.x;
    if (yeti.state === 'windup') {
      if (yeti.timer <= 0) {
        yeti.state = 'strike';
        yeti.timer = 0.5;
        events.emit('yetiStrike');
        if (Math.abs(distance) < YETI.reach + 14) player.damage(yeti.damage, 'yeti');
      }
      return;
    }
    if (yeti.state === 'strike') {
      if (yeti.timer <= 0) {
        yeti.state = 'chase';
        yeti.cooldown = 1.3;
      }
      return;
    }
    yeti.cooldown -= dt;
    yeti.facing = Math.sign(distance) || 1;
    if (Math.abs(distance) > YETI.reach * 0.7) {
      const speed = player.running ? YETI.frenzy : YETI.speed;
      yeti.x += yeti.facing * speed * dt;
      const before = yeti.phase;
      yeti.phase += speed * dt * 0.034;
      if (Math.floor(before / Math.PI) !== Math.floor(yeti.phase / Math.PI)) {
        events.emit('yetiStep', { x: yeti.x, distance: Math.abs(distance) });
      }
    }
    if (Math.abs(distance) < YETI.reach && yeti.cooldown <= 0) {
      yeti.state = 'windup';
      yeti.timer = YETI.windup;
    }
    if (Math.abs(distance) > 1500) yeti.gone = true;
  }

  stun(monster, seconds, push = 0) {
    if (['dissolve', 'scattered', 'dig'].includes(monster.state)) return;
    monster.state = 'stun';
    monster.timer = seconds;
    monster.velocity = push;
  }

  strike(monster, damage, seconds, push) {
    if (monster.type === 'yeti') {
      this.stun(monster, seconds, 0);
      return;
    }
    monster.health -= damage;
    this.stun(monster, seconds, push);
    if (monster.health <= 0) {
      monster.state = 'scattered';
      monster.timer = 6;
      this.game.events.emit('smoke', { x: monster.x, size: 0.6 });
    }
  }

  parry(gnome) {
    const { player, stats, events } = this.game;
    gnome.state = 'dissolve';
    gnome.timer = 0.7;
    gnome.fade = gnome.timer;
    stats.parries += 1;
    stats.dispelled += 1;
    player.changeOxygen(4);
    player.changeStamina(6);
    this.attackPause = GNOME.pause;
    events.emit('smoke', { x: gnome.x, size: 0.6 });
    events.emit('parry', { x: gnome.x });
    if (!this.threats.length) this.calmTimer = Math.max(this.calmTimer, 8);
  }

  leaveCairn() {
    const { map, stats, events } = this.game;
    const gnomes = this.threats.filter((monster) => monster.type === 'gnome' && monster.state !== 'scattered' && !map.spanAt(monster.x));
    if (!gnomes.length) return;
    this.cairns.push({ x: gnomes[0].x, stones: Math.min(5, gnomes.length + 1) });
    stats.cairns += 1;
    if (stats.cairns === 1) events.emit('thought', 'Они ушли тихо. На тропе остались сложенные камешки.');
  }

  targets(x, facing, reach) {
    return this.threats
      .filter((monster) => !['scattered', 'dig'].includes(monster.state))
      .filter((monster) => {
        const ahead = (monster.x - x) * facing;
        const width = monster.type === 'yeti' ? 45 : 14;
        return ahead > -22 - width && ahead < reach + width;
      })
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  }

  breathPulse() {
    const { player } = this.game;
    for (const monster of this.threats) {
      const away = Math.sign(monster.x - player.x) || 1;
      if (monster.type === 'yeti') this.stun(monster, 1.3);
      else this.stun(monster, 1, away * 280);
    }
  }

  disperseAll(cause) {
    const { events, stats } = this.game;
    if (cause === 'breath') this.leaveCairn();
    for (const monster of this.threats) {
      if (monster.state !== 'scattered') events.emit('smoke', { x: monster.x, size: monster.type === 'yeti' ? 3 : 1 });
      if (cause !== 'shelter') stats.dispelled += 1;
      if (monster.type === 'yeti') this.yetiCooldown = cause === 'breath' ? 32 : 60;
      monster.hidden = monster.state === 'scattered';
      monster.state = 'dissolve';
      monster.timer = monster.type === 'yeti' ? 1.4 : 0.7;
      monster.fade = monster.timer;
    }
    if (cause === 'breath') this.calmTimer = 13;
    this.spawnTimer = 2;
  }
}
