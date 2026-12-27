import { BALANCE } from './config.js';
import { clamp } from './util.js';

export const ITEMS = ['poles', 'axe', 'thermos'];
const ACTIONS = {
  poles: { duration: 0.36, hitAt: 0.12, reach: 74 },
  axe: { duration: 0.95, hitAt: 0.42, reach: 82 },
  thermos: { duration: 0.45, hitAt: 0.2 },
};
const THROW = { range: 400, lift: -270, flightSeconds: 0.77 };

export class Inventory {
  constructor(game) {
    this.game = game;
    this.selected = 'poles';
    this.thermosState = 'hands';
    this.thermos = null;
    this.sips = BALANCE.tea.sips;
    this.sipCooldown = 0;
    this.action = null;
    this.cloud = null;
    this.pickedTimer = 0;
  }

  get thermosLabel() {
    if (this.pickedTimer > 0) return 'подобран';
    return { hands: 'в руках', thrown: 'брошен', lost: 'улетел в пропасть' }[this.thermosState];
  }

  select(item) {
    if (ITEMS.includes(item) && !this.action) this.selected = item;
  }

  use(facing) {
    const { player, jobs, events, breath, monsters } = this.game;
    if (this.action || breath.active) return;
    const kind = this.selected;
    if (kind === 'thermos' && this.thermosState !== 'hands') {
      events.emit('message', 'Термос не в руках. Подойди к нему и нажми E.');
      return;
    }
    const cost = { poles: BALANCE.stamina.poles, axe: BALANCE.stamina.axe, thermos: BALANCE.stamina.throw }[kind];
    if (player.stamina < cost) {
      events.emit('message', 'Нет сил. Присядь и отдохни.');
      return;
    }
    const urgent = kind === 'thermos' ? null : monsters.urgentTarget(player.x, 130);
    if (facing) player.facing = facing;
    else if (urgent && Math.abs(urgent.x - player.x) > 6) player.facing = Math.sign(urgent.x - player.x);
    player.changeStamina(-cost);
    const slow = kind === 'axe' && jobs.carryLoad ? BALANCE.load.axe : 1;
    const action = ACTIONS[kind];
    this.action = { kind, time: 0, duration: action.duration * slow, hitAt: action.hitAt * slow, done: false };
    events.emit('swing', { kind });
  }

  resolveAction() {
    const { player, monsters, events, random } = this.game;
    const { kind } = this.action;
    if (kind === 'thermos') {
      this.throwThermos();
      return;
    }
    const targets = monsters.targets(player.x, player.facing, ACTIONS[kind].reach);
    if (kind === 'poles') {
      for (const target of targets.slice(0, 3)) {
        if (target.type === 'yeti') events.emit('thought', 'Палки уходят в шерсть, как в сугроб.');
        else if (monsters.canParry(target)) monsters.parry(target);
        else monsters.strike(target, 10, 0.5 + random() * 0.5, player.facing * 430);
      }
    } else {
      const missChance = clamp((40 - player.oxygenLevel) / 60, 0, 0.6);
      if (targets.length && random() < missChance) {
        events.emit('message', 'Голова кружится: удар мимо');
        events.emit('miss');
        return;
      }
      for (const target of targets.slice(0, 2)) {
        const seconds = target.type === 'yeti' ? 1 + random() * 0.5 : 1.5 + random() * 0.5;
        monsters.strike(target, 30, seconds, player.facing * 300);
      }
    }
    if (targets.length) events.emit('strike', { kind, x: targets[0].x });
  }

  throwThermos() {
    const { player, monsters } = this.game;
    const target = monsters.targets(player.x, player.facing, THROW.range)[0];
    const distance = target ? clamp((target.x - player.x) * player.facing - 18, 30, THROW.range) : THROW.range * 0.75;
    this.thermosState = 'thrown';
    this.thermos = {
      x: player.x + player.facing * 18, y: player.y - 66,
      vx: (player.facing * distance) / THROW.flightSeconds, vy: THROW.lift, flying: true, hit: false, spin: 0,
    };
  }

  updateThermos(dt) {
    const thermos = this.thermos;
    if (!thermos?.flying) return;
    const { map, monsters, weather, events } = this.game;
    thermos.vy += 900 * dt;
    thermos.vx -= weather.gust * 90 * dt;
    thermos.x = clamp(thermos.x + thermos.vx * dt, 40, map.maxX);
    thermos.y += thermos.vy * dt;
    thermos.spin += thermos.vx * dt * 0.03;
    if (!thermos.hit) {
      const target = monsters.threats.find((monster) => {
        if (['scattered', 'dig'].includes(monster.state)) return false;
        const height = map.walkY(monster.x) - thermos.y;
        return monster.type === 'yeti'
          ? Math.abs(monster.x - thermos.x) < 55 && height < 240
          : Math.abs(monster.x - thermos.x) < 30 && height < 48;
      });
      if (target) this.burst(thermos, target);
    }
    const ground = map.solidY(thermos.x);
    if (thermos.y < ground - 6) return;
    if (ground > map.walkY(thermos.x) + 60) {
      this.loseThermos();
      return;
    }
    if (!thermos.hit) this.burst(thermos, null);
    thermos.y = ground - 6;
    thermos.flying = false;
    events.emit('clink');
  }

  burst(thermos, target) {
    const { monsters, events } = this.game;
    thermos.hit = true;
    thermos.vx *= -0.18;
    thermos.vy = -120;
    this.cloud = { x: thermos.x, y: thermos.y, time: 3 };
    this.sips = Math.max(0, this.sips - 1);
    const caught = monsters.threats.filter((monster) => Math.abs(monster.x - thermos.x) < 115);
    for (const monster of caught) monsters.strike(monster, 8, 2, 0);
    events.emit('splash', { x: thermos.x, y: thermos.y, hit: Boolean(target) });
  }

  loseThermos() {
    const { checkpoint, map, events } = this.game;
    const x = map.checkpointX(checkpoint.zoneIndex);
    this.thermosState = 'lost';
    this.sips = 0;
    this.thermos = { x, y: map.walkY(x) - 6, flying: false, hit: true, spin: 0 };
    events.emit('message', 'Термос улетел в пропасть. Пустым он ждёт на последнем чекпоинте или в следующей деревне.');
  }

  takeThermos() {
    this.thermosState = 'hands';
    this.thermos = null;
    this.pickedTimer = 2.5;
    this.game.events.emit('pickup');
  }

  returnThermosInVillage() {
    if (this.thermosState === 'hands') return;
    this.sips = 0;
    this.takeThermos();
    this.game.events.emit('message', 'Портеры принесли твой термос. Он пуст.');
  }

  canReachThermos() {
    const { player } = this.game;
    return Boolean(this.thermos && !this.thermos.flying && Math.abs(this.thermos.x - player.x) < 46);
  }

  sip() {
    const { player, events } = this.game;
    if (this.thermosState !== 'hands') return events.emit('message', 'Чай остался в брошенном термосе');
    if (this.sips <= 0) return events.emit('message', 'Термос пуст. Чай продают в деревнях.');
    if (this.sipCooldown > 0) return events.emit('message', `Чай слишком горячий: ещё ${Math.ceil(this.sipCooldown)} с`);
    this.sips -= 1;
    this.sipCooldown = BALANCE.tea.cooldown;
    player.teaTimer = BALANCE.tea.seconds;
    events.emit('sip');
  }

  inWarmCloud(x) {
    return Boolean(this.cloud && Math.abs(this.cloud.x - x) < 170);
  }

  update(dt) {
    this.sipCooldown = Math.max(0, this.sipCooldown - dt);
    this.pickedTimer = Math.max(0, this.pickedTimer - dt);
    if (this.cloud) {
      this.cloud.time -= dt;
      if (this.cloud.time <= 0) this.cloud = null;
    }
    if (this.action) {
      this.action.time += dt;
      if (!this.action.done && this.action.time >= this.action.hitAt) {
        this.action.done = true;
        this.resolveAction();
      }
      if (this.action.time >= this.action.duration) this.action = null;
    }
    this.updateThermos(dt);
  }
}
