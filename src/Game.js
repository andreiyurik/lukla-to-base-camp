import { Events } from './util.js';
import { DIFFICULTIES, LEGENDS, PORTER_TALK, ROUTE_KILOMETRES } from './config.js';
import { TrekMap } from './Map.js';
import { Player } from './Player.js';
import { BreathSystem } from './BreathSystem.js';
import { MonsterSystem } from './MonsterSystem.js';
import { Inventory } from './Inventory.js';
import { PhoneSystem } from './PhoneSystem.js';
import { DexamethasoneSystem } from './DexamethasoneSystem.js';
import { MoneySystem } from './MoneySystem.js';
import { ShopSystem } from './ShopSystem.js';
import { JobSystem } from './JobSystem.js';
import { RiddleSystem } from './RiddleSystem.js';
import { WishStoneSystem } from './WishStoneSystem.js';
import { EndingSystem } from './EndingSystem.js';
import { CheckpointSystem } from './CheckpointSystem.js';
import { VisionSystem } from './VisionSystem.js';
import { MantraSystem } from './MantraSystem.js';
import { PrologueSystem } from './PrologueSystem.js';
import { EncounterSystem } from './EncounterSystem.js';
import { WeatherSystem } from './WeatherSystem.js';

const MAX_STEP = 1 / 30;

export class Game {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.events = new Events();
    this.map = new TrekMap();
    this.controls = { move: 0, run: false, crouch: false };
    this.mode = 'title';
    this.difficultyId = 'trek';
    this.dedication = '';
    this.prologue = new PrologueSystem(this);
    this.createSystems();
    this.player.place(this.map.checkpointX(0));
  }

  createSystems() {
    this.time = 0;
    this.dialog = null;
    this.blessed = new Set();
    this.stats = { distance: 0, injections: 0, breaths: 0, dispelled: 0, deliveries: 0, deaths: 0, helicopterCalls: 0, visions: 0, parries: 0, cairns: 0 };
    this.player = new Player(this);
    this.breath = new BreathSystem(this);
    this.monsters = new MonsterSystem(this);
    this.inventory = new Inventory(this);
    this.phone = new PhoneSystem(this);
    this.dexamethasone = new DexamethasoneSystem(this);
    this.money = new MoneySystem(this);
    this.shop = new ShopSystem(this);
    this.jobs = new JobSystem(this);
    this.riddles = new RiddleSystem(this);
    this.stone = new WishStoneSystem(this);
    this.ending = new EndingSystem(this);
    this.checkpoint = new CheckpointSystem(this);
    this.weather = new WeatherSystem(this);
    this.visions = new VisionSystem(this);
    this.encounters = new EncounterSystem(this);
    this.mantra = new MantraSystem(this);
    this.pages = [];
  }

  get difficulty() {
    return DIFFICULTIES[this.difficultyId];
  }

  start(snapshot = null, difficultyId = snapshot?.difficultyId ?? this.difficultyId) {
    this.difficultyId = difficultyId in DIFFICULTIES ? difficultyId : 'trek';
    this.createSystems();
    this.mode = 'play';
    this.events.emit('start');
    if (!snapshot) {
      this.player.place(this.map.checkpointX(0));
      this.checkpoint.enter(0);
      return;
    }
    this.checkpoint.apply(snapshot, { keepJob: true });
    this.stats = { ...this.stats, ...snapshot.stats };
    this.time = snapshot.time;
    this.events.emit('zone', this.map.zones[snapshot.zoneIndex]);
  }

  respawn() {
    const { snapshot } = this.checkpoint;
    const { stats, time } = this;
    this.createSystems();
    this.stats = stats;
    this.time = time;
    this.checkpoint.apply(snapshot, { keepJob: false });
    this.mode = 'play';
    this.events.emit('start');
    this.events.emit('zone', this.map.zones[snapshot.zoneIndex]);
  }

  get distanceKilometres() {
    return (this.stats.distance / (this.map.stoneX - this.map.checkpointX(0))) * ROUTE_KILOMETRES;
  }

  interaction() {
    if (this.mode !== 'play' || this.breath.active) return null;
    const { player, inventory, stone, map, jobs, riddles } = this;
    if (stone.reachable) return { label: 'подойти к камню', run: () => stone.touch() };
    if (inventory.canReachThermos()) return { label: 'поднять термос', run: () => inventory.takeThermos() };
    const npc = map.npcs.find((candidate) => Math.abs(candidate.x - player.x) < 62);
    if (npc) {
      const zone = map.zones[npc.zoneIndex];
      if (npc.role === 'trader') return { label: 'магазин', run: () => this.openDialog({ type: 'shop' }) };
      if (npc.role === 'porter') {
        if (jobs.activeJob?.toZone === zone.index) return { label: 'сдать груз', run: () => jobs.deliver() };
        const offer = jobs.offerAt(zone.index);
        if (offer) {
          return { label: `взять груз до: ${map.zones[offer.toZone].name}, ${offer.reward} NPR`, run: () => jobs.take(zone.index) };
        }
        return { label: 'поговорить', run: () => this.events.emit('thought', PORTER_TALK[zone.id]) };
      }
      if (npc.role === 'elder' && riddles.available(zone.id)) {
        return { label: 'ответить на загадку', run: () => this.openDialog({ type: 'riddle', zoneId: zone.id }) };
      }
      if (npc.role === 'elder' && zone.id in LEGENDS) {
        return { label: 'послушать старика', run: () => this.openDialog({ type: 'legend', zoneId: zone.id }) };
      }
    }
    const page = map.props.find((prop) => prop.type === 'page' && !this.pages.includes(prop.zoneId) && Math.abs(prop.x - player.x) < 55);
    if (page) return { label: 'поднять страницу дневника', run: () => this.readPage(page.zoneId) };
    if (this.visions.trader && Math.abs(this.visions.trader.x - player.x) < 90) {
      return { label: 'магазин', run: () => this.visions.approachTrader() };
    }
    const shrine = map.props.find((prop) => prop.flags && !this.blessed.has(prop) && Math.abs(prop.x - player.x) < 60);
    if (shrine) return { label: 'коснуться молитвенных флагов', run: () => this.bless(shrine) };
    return null;
  }

  interact() {
    this.interaction()?.run();
  }

  readPage(zoneId) {
    this.pages.push(zoneId);
    this.checkpoint.savePages();
    this.events.emit('page');
    this.openDialog({ type: 'page', zoneId });
  }

  bless(shrine) {
    this.blessed.add(shrine);
    this.player.changeStamina(25);
    this.player.changeOxygen(5);
    this.monsters.breathPulse();
    this.events.emit('bless');
    this.events.emit('message', 'Ткань хлопает под ладонью. Сил стало больше.');
  }

  openDialog(dialog) {
    this.dialog = dialog;
    this.mode = 'dialog';
    this.events.emit('dialog', dialog);
  }

  closeDialog() {
    if (this.mode !== 'dialog') return;
    this.dialog = null;
    this.mode = 'play';
    this.events.emit('dialog', null);
  }

  togglePause() {
    if (this.mode === 'play') this.mode = 'paused';
    else if (this.mode === 'paused') this.mode = 'play';
    else return;
    this.events.emit('pause', this.mode === 'paused');
  }

  update(elapsed) {
    let remaining = Math.min(elapsed, 0.25);
    while (remaining > 0) {
      const dt = Math.min(remaining, MAX_STEP);
      remaining -= dt;
      this.step(dt);
    }
  }

  step(dt) {
    if (this.mode === 'prologue') {
      this.prologue.update(dt);
      return;
    }
    if (this.mode === 'cutscene') {
      this.ending.update(dt);
      return;
    }
    if (this.mode === 'dead') this.ending.time += dt;
    if (this.mode !== 'play') return;
    this.time += dt;
    this.weather.update(dt);
    this.breath.update(dt);
    this.player.update(dt);
    this.inventory.update(dt);
    this.dexamethasone.update(dt);
    this.checkpoint.update();
    this.stone.update();
    this.monsters.update(dt);
    this.visions.update(dt);
    this.encounters.update(dt);
    this.mantra.update();
    this.phone.update(dt);
  }
}
