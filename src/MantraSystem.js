const MONASTERY_ZONE = 3;
const EARSHOT = 520;
const SYLLABLE_SECONDS = 0.5;

export class MantraSystem {
  constructor(game) {
    this.game = game;
    this.heard = false;
    this.monastery = game.map.props.find(({ type }) => type === 'monastery');
  }

  get known() {
    return this.heard || this.game.map.zoneAt(this.game.player.x).index > MONASTERY_ZONE;
  }

  get solitary() {
    return this.game.map.zoneAt(this.game.player.x).index >= 6;
  }

  get syllable() {
    const { breath, monsters, stone, mode } = this.game;
    if (mode !== 'play' || !breath.active || !this.known || stone.calm || monsters.threats.length) return null;
    if (breath.expanding && !breath.armed) return null;
    return Math.min(5, Math.floor(breath.time / SYLLABLE_SECONDS));
  }

  get singers() {
    return this.solitary ? 1 : Math.min(5, 1 + this.game.breath.rhythm * 2);
  }

  update() {
    if (this.heard || !this.monastery || Math.abs(this.game.player.x - this.monastery.x) > EARSHOT) return;
    this.heard = true;
    this.game.events.emit('mantra');
    this.game.events.emit('thought', 'За стеной поют вполголоса. Шесть слогов: три на вдох, три на выдох.');
  }
}
