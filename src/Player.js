import { BALANCE } from './config.js';
import { approach, clamp } from './util.js';

const RATES = BALANCE.oxygen;
const atAltitude = ([base, slope], thinness) => base + slope * thinness;

export class Player {
  constructor(game) {
    this.game = game;
    this.x = 0;
    this.facing = 1;
    this.velocity = 0;
    this.health = 100;
    this.oxygenLevel = 100;
    this.stamina = 100;
    this.stride = 0;
    this.running = false;
    this.crouching = false;
    this.exhausted = false;
    this.suffocation = 0;
    this.invulnerable = 0;
    this.runBuff = 0;
    this.teaTimer = 0;
    this.ladderRun = 0;
    this.sheltered = false;
  }

  get y() {
    return this.game.map.walkY(this.x);
  }

  get altitude() {
    return this.game.map.altitudeAt(this.x);
  }

  get thinness() {
    return clamp((this.altitude - 2600) / 2764, 0, 1);
  }

  get still() {
    return Math.abs(this.velocity) < 4;
  }

  place(x) {
    this.x = x;
    this.velocity = 0;
    this.facing = 1;
    this.suffocation = 0;
    this.ladderRun = 0;
  }

  update(dt) {
    const { controls, breath, jobs, weather, map } = this.game;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.runBuff = Math.max(0, this.runBuff - dt);
    const rooted = breath.active;
    this.crouching = controls.crouch && !rooted;
    const direction = rooted || this.crouching ? 0 : controls.move;
    if (this.stamina <= 0) this.exhausted = true;
    if (this.stamina > 22) this.exhausted = false;
    this.running = direction !== 0 && controls.run && !this.exhausted;
    if (direction) this.facing = direction;

    let speed = this.running ? BALANCE.runSpeed : BALANCE.walkSpeed;
    if (this.running && this.runBuff > 0) speed *= 1.1;
    if (jobs.carryLoad) speed *= BALANCE.load.speed;
    if (this.oxygenLevel < 20) speed *= 0.8;
    if (this.game.inventory.action) speed *= 0.55;
    this.velocity = approach(this.velocity, direction * speed, 700 * dt);

    this.sheltered = Boolean(map.shelterAt(this.x));
    const push = this.sheltered || this.crouching || map.isSafe(this.x) ? 0 : weather.gust * -52;
    const before = this.x;
    this.x = clamp(this.x + (this.velocity + push) * dt, 70, map.stoneX + 90);
    this.game.stats.distance += Math.abs(this.x - before);
    const previousStride = this.stride;
    this.stride += Math.abs(this.velocity) * dt * (this.running ? 0.052 : 0.064);
    if (Math.floor(previousStride / Math.PI) !== Math.floor(this.stride / Math.PI)) {
      this.game.events.emit('step', { running: this.running, tile: map.tileAt(this.x) });
    }

    this.updateStamina(dt);
    this.updateOxygen(dt);
    this.updateLadder(dt);
  }

  updateStamina(dt) {
    const rate = this.running
      ? -BALANCE.stamina.run * (this.game.jobs.carryLoad ? BALANCE.load.stamina : 1)
      : this.crouching ? BALANCE.stamina.crouch : this.still ? BALANCE.stamina.stand : BALANCE.stamina.walk;
    this.changeStamina(rate * dt);
  }

  updateOxygen(dt) {
    const { inventory, dexamethasone, jobs, stone, breath } = this.game;
    if (stone.calm) {
      this.changeOxygen(26 * dt);
      this.suffocation = 0;
      return;
    }
    const thin = this.thinness;
    let rate;
    if (!this.still) {
      rate = -atAltitude(this.running ? RATES.runDrain : RATES.walkDrain, thin);
      rate *= this.game.difficulty.drain;
      if (this.running && this.runBuff > 0) rate *= 0.75;
      if (jobs.carryLoad) rate *= BALANCE.load.oxygen;
      if (dexamethasone.effect > 0) rate *= BALANCE.dexamethasone.drain;
      if (inventory.inWarmCloud(this.x)) rate *= 0.5;
    } else {
      rate = atAltitude(this.crouching ? RATES.crouchRecovery : RATES.standRecovery, thin);
      if (breath.active) rate = 0.6;
      if (this.crouching && this.sheltered) rate *= RATES.shelterBonus;
      if (inventory.thermosState !== 'hands') rate *= RATES.withoutThermos;
    }
    if (this.teaTimer > 0) {
      this.teaTimer = Math.max(0, this.teaTimer - dt);
      rate += BALANCE.tea.oxygen / BALANCE.tea.seconds;
    }
    this.changeOxygen(rate * dt);
    if (this.oxygenLevel <= 0) {
      this.suffocation += dt;
      if (this.suffocation >= RATES.suffocationSeconds) this.game.ending.die('hypoxia');
    } else {
      this.suffocation = 0;
    }
  }

  updateLadder(dt) {
    const span = this.game.map.spanAt(this.x);
    if (span?.kind !== 'ladder' || !this.running) {
      this.ladderRun = 0;
      return;
    }
    this.ladderRun += dt;
    if (this.ladderRun < 0.3) return;
    this.place(this.facing > 0 ? span.start - 24 : span.end + 24);
    this.changeOxygen(-8);
    this.game.events.emit('message', 'Бегом по лестнице нельзя. Ты сорвался и чудом выбрался.');
    this.damage(18, 'fall');
  }

  changeOxygen(amount) {
    this.oxygenLevel = clamp(this.oxygenLevel + amount, 0, 100);
  }

  changeStamina(amount) {
    this.stamina = clamp(this.stamina + amount, 0, 100);
  }

  heal(amount) {
    this.health = clamp(this.health + amount, 0, 100);
  }

  damage(amount, cause) {
    if (this.invulnerable > 0 || this.game.mode !== 'play') return false;
    const suffered = cause === 'fall' ? amount : amount * this.game.difficulty.damage;
    this.health = Math.max(0, this.health - suffered);
    this.invulnerable = 0.4;
    this.game.phone.interrupt();
    this.game.events.emit('hit', { amount: suffered, cause });
    if (this.health <= 0) this.game.ending.die(cause);
    return true;
  }
}
