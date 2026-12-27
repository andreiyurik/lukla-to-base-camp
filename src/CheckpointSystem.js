export class CheckpointSystem {
  constructor(game) {
    this.game = game;
    this.zoneIndex = -1;
    this.snapshot = null;
  }

  update() {
    const zone = this.game.map.zoneAt(this.game.player.x);
    if (zone.index > this.zoneIndex) this.enter(zone.index);
  }

  enter(zoneIndex) {
    this.zoneIndex = zoneIndex;
    const zone = this.game.map.zones[zoneIndex];
    this.game.inventory.returnThermosInVillage();
    this.save();
    this.game.events.emit('zone', zone);
    this.game.events.emit('thought', zone.intro);
  }

  save() {
    const { phone, money, dexamethasone, riddles, jobs, inventory, player, stats, time } = this.game;
    this.snapshot = structuredClone({
      difficultyId: this.game.difficultyId, zoneIndex: this.zoneIndex, battery: phone.battery, money: money.amount, earned: money.earned, spent: money.spent,
      dexamethasone: dexamethasone.count, solved: riddles.solved, variants: riddles.variants, taken: jobs.taken,
      activeJob: jobs.activeJob, sips: inventory.sips, health: player.health, stats, time, pages: this.game.pages,
    });
    this.game.events.emit('checkpoint', this.snapshot);
  }

  savePages() {
    if (!this.snapshot) return;
    this.snapshot = { ...this.snapshot, pages: [...this.game.pages] };
    this.game.events.emit('checkpoint', this.snapshot);
  }

  apply(snapshot, { keepJob }) {
    const { phone, money, dexamethasone, riddles, jobs, inventory, player, map } = this.game;
    const saved = structuredClone(snapshot);
    this.snapshot = snapshot;
    this.zoneIndex = saved.zoneIndex;
    phone.battery = saved.battery;
    money.amount = saved.money;
    money.earned = saved.earned;
    money.spent = saved.spent;
    dexamethasone.count = saved.dexamethasone;
    this.game.pages = saved.pages ?? [];
    riddles.solved = saved.solved;
    riddles.variants = saved.variants;
    jobs.taken = saved.taken;
    jobs.activeJob = keepJob ? saved.activeJob : null;
    inventory.sips = saved.sips;
    player.health = Math.max(60, saved.health);
    player.oxygenLevel = 80;
    player.place(map.checkpointX(saved.zoneIndex));
  }

  clear() {
    this.snapshot = null;
    this.game.events.emit('checkpoint', null);
  }
}
