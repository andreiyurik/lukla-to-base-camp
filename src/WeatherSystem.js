import { approach } from './util.js';

export class WeatherSystem {
  constructor(game) {
    this.game = game;
    this.gust = 0;
    this.gusting = false;
    this.timer = 12;
  }

  update(dt) {
    const { map, player, random, events } = this.game;
    const zone = map.zoneAt(player.x);
    this.timer -= dt;
    if (!zone.gusts) this.gusting = false;
    else if (this.timer <= 0) {
      this.gusting = !this.gusting;
      this.timer = this.gusting ? 3.5 + random() * 2 : 12 + random() * 9;
      if (this.gusting && !map.isSafe(player.x)) events.emit('gust');
    }
    this.gust = approach(this.gust, this.gusting ? 1 : 0, dt * 0.9);
  }
}
