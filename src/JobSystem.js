export class JobSystem {
  constructor(game) {
    this.game = game;
    this.activeJob = null;
    this.taken = [];
  }

  get carryLoad() {
    return this.activeJob ? 10 : 0;
  }

  offerAt(zoneIndex) {
    const zone = this.game.map.zones[zoneIndex];
    if (!zone.job || this.activeJob || this.taken.includes(zoneIndex)) return null;
    return { fromZone: zoneIndex, toZone: zone.job.to, reward: zone.job.reward };
  }

  take(zoneIndex) {
    const offer = this.offerAt(zoneIndex);
    if (!offer) return;
    this.activeJob = offer;
    this.taken.push(zoneIndex);
    const target = this.game.map.zones[offer.toZone].name;
    this.game.events.emit('load');
    this.game.events.emit('message', `Груз 10 кг: ${target}, ${offer.reward} NPR. Бросить груз — G.`);
    this.game.checkpoint.save();
  }

  deliver() {
    const { reward } = this.activeJob;
    this.activeJob = null;
    this.game.stats.deliveries += 1;
    this.game.money.earn(reward);
    this.game.events.emit('message', `Груз доставлен: +${reward} NPR`);
    this.game.checkpoint.save();
  }

  drop(reason = 'Груз брошен, оплаты не будет') {
    if (!this.activeJob) return;
    this.activeJob = null;
    this.game.events.emit('message', reason);
  }
}
