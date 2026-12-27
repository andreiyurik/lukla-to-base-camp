import { BALANCE } from './config.js';

export class MoneySystem {
  constructor(game) {
    this.game = game;
    this.amount = BALANCE.startMoney;
    this.earned = 0;
    this.spent = 0;
  }

  earn(amount) {
    this.amount += amount;
    this.earned += amount;
    this.game.events.emit('money', { amount });
  }

  pay(amount) {
    if (this.amount < amount) {
      this.game.events.emit('message', 'Недостаточно рупий');
      return false;
    }
    this.amount -= amount;
    this.spent += amount;
    this.game.events.emit('money', { amount: -amount });
    return true;
  }
}
