import { BALANCE } from './config.js';

const RULES = BALANCE.dexamethasone;

export class DexamethasoneSystem {
  constructor(game) {
    this.game = game;
    this.count = RULES.count;
    this.effect = 0;
  }

  inject() {
    const { player, monsters, stats, events } = this.game;
    if (this.count <= 0) {
      events.emit('message', 'Уколов больше нет');
      return;
    }
    this.count -= 1;
    stats.injections += 1;
    monsters.disperseAll('dexamethasone');
    this.game.visions.dismiss();
    events.emit('inject');
    if (player.oxygenLevel > RULES.partialAbove) {
      events.emit('message', 'Укол потрачен почти впустую: кислорода хватало');
      return;
    }
    player.changeOxygen(Math.max(0, RULES.oxygen - player.oxygenLevel));
    player.suffocation = 0;
    this.effect = RULES.seconds;
    events.emit('message', 'Дексаметазон: 90 секунд ясной головы');
  }

  update(dt) {
    if (this.effect <= 0) return;
    this.effect = Math.max(0, this.effect - dt);
    if (this.effect === 0) this.game.events.emit('message', 'Действие укола закончилось');
  }
}
