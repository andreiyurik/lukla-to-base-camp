const CALM_DISTANCE = 470;
const TOUCH_DISTANCE = 190;

export class WishStoneSystem {
  constructor(game) {
    this.game = game;
    this.calm = false;
    this.wishStoneTouched = false;
  }

  get reachable() {
    const { player, map } = this.game;
    return !this.wishStoneTouched && Math.abs(player.x - map.stoneX) < TOUCH_DISTANCE;
  }

  touch() {
    if (!this.reachable) return;
    this.wishStoneTouched = true;
    this.game.ending.reachStone();
  }

  update() {
    if (this.calm) return;
    const { player, map, events, monsters } = this.game;
    if (map.stoneX - player.x > CALM_DISTANCE) return;
    this.calm = true;
    monsters.disperseAll('arrival');
    events.emit('arrival');
    events.emit('thought', 'Тихо. Впервые за много дней в голове тихо.');
  }
}
