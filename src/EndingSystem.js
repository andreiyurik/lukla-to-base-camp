import { FINALE_LINES, PAGES, PAGES_FINALE_LINE } from './config.js';
import { approach, clamp, smoothstep } from './util.js';

const LINE_SECONDS = 4.6;
const TEXT_START = 7;
const GOLD_SECONDS = 7;

export class EndingSystem {
  constructor(game) {
    this.game = game;
    this.kind = null;
    this.time = 0;
    this.cause = null;
    this.epilogue = false;
  }

  get lines() {
    const { pages, dedication } = this.game;
    const personal = [];
    if (pages.length === Object.keys(PAGES).length) personal.push(PAGES_FINALE_LINE);
    if (dedication) personal.push(`Ты говоришь вслух: «${dedication}». Имя остаётся здесь.`);
    return [...FINALE_LINES.slice(0, -2), ...personal, ...FINALE_LINES.slice(-2)];
  }

  get textEnd() {
    return TEXT_START + this.lines.length * LINE_SECONDS;
  }

  get zoom() {
    return this.kind === 'stone' ? 1 - 0.26 * smoothstep(1.5, 12, this.time) : 1;
  }

  get handOnStone() {
    return this.kind === 'stone' && this.time > 1.4;
  }

  get dim() {
    if (this.kind === 'stone') return 0.62 * smoothstep(TEXT_START - 2.5, TEXT_START, this.time) * (1 - smoothstep(this.textEnd, this.textEnd + 2.5, this.time));
    if (this.kind === 'evacuation') return smoothstep(9, 11.5, this.time) * (this.game.mode === 'ended' ? 0.3 : 1);
    return 0;
  }

  get gold() {
    return this.kind === 'stone' ? smoothstep(this.textEnd, this.textEnd + 4, this.time) : 0;
  }

  get line() {
    if (this.kind !== 'stone') return null;
    const position = (this.time - TEXT_START) / LINE_SECONDS;
    if (position < 0 || position >= this.lines.length) return null;
    const local = (position % 1) * LINE_SECONDS;
    return {
      text: this.lines[Math.floor(position)],
      opacity: Math.min(smoothstep(0, 0.9, local), 1 - smoothstep(LINE_SECONDS - 0.8, LINE_SECONDS, local)),
    };
  }

  reachStone() {
    this.begin('stone');
    this.game.events.emit('finale');
  }

  evacuate() {
    this.game.jobs.drop('Груз остался в деревне');
    this.begin('evacuation');
  }

  begin(kind) {
    this.kind = kind;
    this.time = 0;
    this.game.mode = 'cutscene';
    this.game.phone.open = false;
    this.game.breath.cancel();
  }

  die(cause) {
    if (this.game.mode !== 'play') return;
    this.kind = 'death';
    this.cause = cause;
    this.time = 0;
    this.game.mode = 'dead';
    this.game.stats.deaths += 1;
    this.game.phone.open = false;
    this.game.breath.cancel();
    this.game.events.emit('death', { cause });
  }

  skip() {
    if (this.kind !== 'stone' || this.time < TEXT_START || this.time >= this.textEnd) return;
    const next = Math.floor((this.time - TEXT_START) / LINE_SECONDS) + 1;
    this.time = TEXT_START + next * LINE_SECONDS;
  }

  update(dt) {
    this.time += dt;
    const { player, map, events } = this.game;
    if (this.kind === 'stone') {
      const target = map.stoneX - 118;
      const before = player.x;
      player.x = approach(player.x, target, 70 * dt);
      player.velocity = (player.x - before) / Math.max(dt, 0.001);
      player.stride += Math.abs(player.x - before) * 0.064;
      player.facing = player.still ? 1 : Math.sign(player.velocity);
      player.changeOxygen(20 * dt);
      if (this.time > this.textEnd + GOLD_SECONDS) this.finish();
    } else if (this.kind === 'evacuation') {
      player.velocity = 0;
      if (this.time > 12) this.finish();
    }
    events.emit('cutscene', { progress: clamp(this.time / (this.textEnd + GOLD_SECONDS), 0, 1) });
  }

  finish() {
    this.game.mode = 'ended';
    this.game.checkpoint.clear();
    this.game.events.emit('ended', { kind: this.kind });
  }
}
