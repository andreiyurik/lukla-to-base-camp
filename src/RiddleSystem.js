import { RIDDLES } from './config.js';

export class RiddleSystem {
  constructor(game) {
    this.game = game;
    this.solved = {};
    this.variants = {};
    for (const id of Object.keys(RIDDLES)) {
      this.variants[id] = Math.floor(game.random() * RIDDLES[id].variants.length);
    }
  }

  available(zoneId) {
    return zoneId in RIDDLES && !(zoneId in this.solved);
  }

  current(zoneId) {
    return { ...RIDDLES[zoneId].variants[this.variants[zoneId]], reward: RIDDLES[zoneId].reward };
  }

  answer(zoneId, option) {
    if (!this.available(zoneId)) return null;
    const riddle = this.current(zoneId);
    const correct = option === riddle.answer;
    this.solved[zoneId] = correct;
    if (correct) {
      this.game.money.earn(riddle.reward);
      this.game.events.emit('message', `Загадка решена: +${riddle.reward} NPR`);
    } else {
      this.game.events.emit('message', 'Старик качает головой. Второй попытки не будет.');
    }
    this.game.checkpoint.save();
    return { correct, answer: riddle.answer };
  }
}
