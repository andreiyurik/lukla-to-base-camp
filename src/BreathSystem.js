import { BALANCE } from './config.js';

const EXPAND = 1.5;
const CONTRACT = 1.5;
const CYCLE = EXPAND + CONTRACT;

export class BreathSystem {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.time = 0;
    this.rhythm = 0;
    this.needed = 3;
    this.armed = false;
    this.pressedThisCycle = false;
    this.idleCycles = 0;
    this.feedback = null;
    this.feedbackTimer = 0;
  }

  get expanding() {
    return this.time < EXPAND;
  }

  get radius() {
    const t = this.expanding ? this.time / EXPAND : 1 - (this.time - EXPAND) / CONTRACT;
    return 0.5 - Math.cos(t * Math.PI) / 2;
  }

  press() {
    if (this.game.mode !== 'play') return;
    if (!this.active) {
      this.active = true;
      this.time = 0;
      this.rhythm = 0;
      this.idleCycles = 0;
      this.needed = this.game.player.oxygenLevel < 15 ? 4 : 3;
      this.arm();
    } else if (this.expanding) {
      this.arm();
    } else {
      this.say('Жди, пока круг начнёт расти');
    }
  }

  arm() {
    this.armed = true;
    this.pressedThisCycle = true;
    this.game.events.emit('inhale');
  }

  release() {
    if (!this.active || !this.armed) return;
    this.armed = false;
    if (this.time < EXPAND - this.game.difficulty.earlyRelease) this.fail('Рано: выдыхай, когда круг сжимается');
    else this.succeed();
  }

  succeed() {
    const { player, monsters, events } = this.game;
    this.rhythm += 1;
    this.idleCycles = 0;
    player.changeOxygen(BALANCE.oxygen.breathCycle);
    monsters.breathPulse();
    events.emit('exhale', { good: true });
    this.say('Хорошо');
    if (this.rhythm >= this.needed) this.complete();
  }

  complete() {
    const { player, monsters, stats, events } = this.game;
    player.changeOxygen(BALANCE.oxygen.breathComplete);
    stats.breaths += 1;
    monsters.disperseAll('breath');
    this.game.visions.dismiss();
    this.active = false;
    this.say('Дыхание выровнялось');
    events.emit('breathComplete');
  }

  fail(reason) {
    this.rhythm = Math.max(0, this.rhythm - 1);
    this.say(reason);
    this.game.events.emit('exhale', { good: false });
  }

  startle() {
    if (!this.active) return;
    this.rhythm = Math.min(this.rhythm, this.needed - 2);
    this.say('Не сбейся. Ещё два ровных выдоха');
  }

  cancel() {
    this.active = false;
    this.armed = false;
  }

  say(text) {
    this.feedback = text;
    this.feedbackTimer = 1.4;
  }

  update(dt) {
    this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
    if (!this.active) return;
    if (!this.armed && (this.game.controls.move || this.game.controls.crouch)) {
      this.cancel();
      return;
    }
    this.time += dt;
    if (this.time < CYCLE) return;
    this.time -= CYCLE;
    if (this.armed) {
      this.armed = false;
      this.fail('Поздно: отпусти до конца сжатия');
    }
    this.idleCycles = this.pressedThisCycle ? 0 : this.idleCycles + 1;
    this.pressedThisCycle = false;
    if (this.idleCycles >= 2) this.cancel();
  }
}
