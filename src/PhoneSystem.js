import { BALANCE } from './config.js';

export class PhoneSystem {
  constructor(game) {
    this.game = game;
    this.battery = 100;
    this.open = false;
    this.callProgress = null;
    this.arrival = null;
  }

  get signalStrength() {
    const { map, player, time } = this.game;
    const zone = map.zoneAt(player.x);
    if (!map.isSafe(player.x)) return 0;
    if (zone.unstableSignal) return time % 21 < 15 ? 1 : 0;
    return zone.signal;
  }

  get canCall() {
    return this.battery > 0 && this.signalStrength > 0 && this.callProgress === null && this.arrival === null;
  }

  toggle() {
    this.open = !this.open;
    this.game.events.emit('phoneToggle');
  }

  call() {
    if (!this.canCall) return;
    this.callProgress = 0;
    this.game.breath.cancel();
    this.game.events.emit('dial');
  }

  interrupt(reason = 'Тебя сбили: вызов прерван') {
    if (this.callProgress === null) return;
    this.callProgress = null;
    this.game.events.emit('message', reason);
    this.game.events.emit('callEnd');
  }

  update(dt) {
    this.battery = Math.max(0, this.battery - BALANCE.phone.drainPerSecond * dt);
    if (this.arrival !== null) {
      this.arrival -= dt;
      if (this.arrival <= 0) this.game.ending.evacuate();
      return;
    }
    if (this.callProgress === null) return;
    if (!this.game.player.still) {
      this.interrupt('Вызов прерван: нужно стоять на месте');
      return;
    }
    if (this.battery <= 0) {
      this.interrupt('Телефон разрядился');
      return;
    }
    if (this.signalStrength === 0) return;
    const second = Math.floor(this.callProgress);
    this.callProgress += dt;
    if (Math.floor(this.callProgress) !== second) this.game.events.emit('ring');
    if (this.callProgress < BALANCE.phone.callSeconds) return;
    this.callProgress = null;
    this.arrival = BALANCE.phone.arrivalSeconds;
    this.game.stats.helicopterCalls += 1;
    this.game.events.emit('helicopter');
    this.game.events.emit('message', 'Вертолёт вылетел. Оставайся на месте.');
  }
}
