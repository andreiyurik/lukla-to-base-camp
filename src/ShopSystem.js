import { BALANCE, SHOP_ITEMS } from './config.js';

export class ShopSystem {
  constructor(game) {
    this.game = game;
  }

  buy(id) {
    const { money, player, inventory, checkpoint, events } = this.game;
    const item = SHOP_ITEMS.find((candidate) => candidate.id === id);
    if (!item || !money.pay(item.price)) return false;
    if (id === 'tea') {
      player.teaTimer = BALANCE.tea.seconds;
      if (inventory.thermosState === 'hands') inventory.sips = BALANCE.tea.sips;
      events.emit('sip');
    } else if (id === 'dalbhat') {
      player.changeStamina(30);
      player.heal(20);
      player.changeOxygen(6);
      events.emit('eat');
    } else {
      player.changeStamina(15);
      player.runBuff = 25;
      events.emit('eat');
    }
    checkpoint.save();
    return true;
  }
}
