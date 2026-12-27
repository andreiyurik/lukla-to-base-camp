import { FALSE_SIGNS, VISION_THOUGHTS } from './config.js';
import { clamp, lerp } from './util.js';

const THRESHOLD = 62;
const FADE = 0.8;
const KINDS = ['silhouette', 'steps', 'whisper', 'sign', 'trader'];
const LIFETIMES = { silhouette: 11, steps: 6, whisper: 4, sign: 16, trader: 20 };
const DISTANCES = { silhouette: 430, sign: 480, trader: 520 };

export class VisionSystem {
  constructor(game) {
    this.game = game;
    this.current = null;
    this.timer = 2.5;
    this.lastKind = null;
  }

  get possible() {
    const { player, map, dexamethasone, stone } = this.game;
    return player.oxygenLevel < THRESHOLD && map.zoneAt(player.x).index > 0 && !map.isSafe(player.x)
      && !stone.calm && dexamethasone.effect <= 0;
  }

  get opacity() {
    if (!this.current) return 0;
    const { age, leaving } = this.current;
    return leaving === null ? clamp(age / FADE, 0, 1) : clamp(leaving / FADE, 0, 1);
  }

  get trader() {
    return this.current?.kind === 'trader' && this.current.leaving === null ? this.current : null;
  }

  update(dt) {
    if (this.current) this.updateCurrent(dt);
    else if (this.possible) {
      this.timer -= dt;
      if (this.timer <= 0) this.appear();
    }
  }

  appear(kind = this.pickKind()) {
    const { player, map, random, events, stats } = this.game;
    const distance = DISTANCES[kind] ?? 0;
    const side = kind === 'silhouette' && random() < 0.35 ? -1 : 1;
    const x = player.x + side * player.facing * distance;
    this.timer = lerp(6, 14, clamp(player.oxygenLevel / THRESHOLD, 0, 1)) * (0.8 + random() * 0.4);
    if (distance && (map.spans.some((span) => x > span.start - 120 && x < span.end + 120) || map.isSafe(x) || x < 100 || x > map.stoneX - 900)) return;
    this.lastKind = kind;
    this.current = {
      kind, x, age: 0, leaving: null, prints: [], nextPrint: 0, variant: Math.floor(random() * 4),
      text: FALSE_SIGNS[Math.floor(random() * FALSE_SIGNS.length)],
    };
    stats.visions += 1;
    if (kind === 'whisper') {
      events.emit('whisper');
      events.emit('thought', VISION_THOUGHTS.whisper[Math.floor(random() * VISION_THOUGHTS.whisper.length)]);
    }
  }

  pickKind() {
    const options = KINDS.filter((kind) => kind !== this.lastKind);
    return options[Math.floor(this.game.random() * options.length)];
  }

  updateCurrent(dt) {
    const vision = this.current;
    vision.age += dt;
    if (vision.leaving !== null) {
      vision.leaving -= dt;
      if (vision.leaving <= 0) this.current = null;
      return;
    }
    const { player, map } = this.game;
    if (vision.kind === 'steps') this.follow(vision, dt);
    if (vision.kind === 'silhouette' && Math.abs(player.x - vision.x) < 230) this.dismiss('silhouette');
    else if (vision.kind === 'sign' && player.x > vision.x + 40) this.dismiss('sign');
    else if (vision.age > LIFETIMES[vision.kind] || map.isSafe(player.x)) this.dismiss();
  }

  follow(vision, dt) {
    vision.nextPrint -= dt;
    if (vision.nextPrint > 0) return;
    const { player, map, events } = this.game;
    const x = player.x - player.facing * lerp(150, 34, clamp(vision.age / LIFETIMES.steps, 0, 1));
    vision.nextPrint = 0.42;
    if (!map.spanAt(x)) vision.prints.push(x);
    events.emit('falseStep', { closeness: clamp(vision.age / LIFETIMES.steps, 0, 1) });
  }

  approachTrader() {
    if (!this.trader) return;
    this.game.player.changeOxygen(-5);
    this.dismiss('trader');
  }

  dismiss(reason = null) {
    if (!this.current || this.current.leaving !== null) return;
    this.current.leaving = FADE;
    const { events } = this.game;
    if (reason) events.emit('thought', VISION_THOUGHTS[reason]);
    if (reason === 'trader' || reason === 'silhouette') events.emit('smoke', { x: this.current.x, size: 0.8 });
  }
}
