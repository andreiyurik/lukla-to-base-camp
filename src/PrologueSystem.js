import { PROLOGUE } from './config.js';
import { smoothstep } from './util.js';

const SHOT_FADE = 1.1;

export class PrologueSystem {
  constructor(game) {
    this.game = game;
    this.index = 0;
    this.time = 0;
    this.difficultyId = 'trek';
  }

  get shot() {
    return this.game.mode === 'prologue' ? PROLOGUE[this.index] : null;
  }

  get anchor() {
    const { map } = this.game;
    return {
      father: map.zones[6].start + map.zones[6].safeLength + 820,
      stone: map.stoneX - 60,
      monastery: map.zones[3].start + 1240,
      lukla: map.zones[0].start + 640,
    }[this.shot.place];
  }

  get visibility() {
    return Math.min(smoothstep(0, SHOT_FADE, this.time), 1 - smoothstep(this.shot.seconds - SHOT_FADE, this.shot.seconds, this.time));
  }

  get line() {
    if (!this.shot) return null;
    const { seconds, text } = this.shot;
    return { text, opacity: Math.min(smoothstep(0.7, 1.9, this.time), 1 - smoothstep(seconds - 1.2, seconds - 0.2, this.time)) };
  }

  begin(difficultyId) {
    this.index = 0;
    this.time = 0;
    this.difficultyId = difficultyId;
    this.game.mode = 'prologue';
    this.game.events.emit('prologue');
  }

  next() {
    this.index += 1;
    this.time = 0;
    if (this.index >= PROLOGUE.length) this.finish();
    else if (this.shot.eyes) this.game.events.emit('dig', { count: 3 });
  }

  finish() {
    this.game.start(null, this.difficultyId);
  }

  update(dt) {
    this.time += dt;
    if (this.time >= this.shot.seconds) this.next();
  }
}
