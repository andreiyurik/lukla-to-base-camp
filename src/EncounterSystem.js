import { clamp } from './util.js';

const AVALANCHE = { warning: 5.6, sweep: 3, damage: 42 };
const YAK_SPEED = 84;

export class EncounterSystem {
  constructor(game) {
    this.game = game;
    this.avalanche = null;
    this.caravan = [];
    this.finished = new Set();
    this.avalancheSites = [5].map((zone) => this.findShelter(zone)).filter(Boolean);
    this.caravanBridges = [1, 3].map((zone) => game.map.spans.filter((span) => span.kind === 'bridge' && span.zoneIndex === zone).at(-1));
  }

  findShelter(zoneIndex) {
    const { map } = this.game;
    return map.props.find((prop) => prop.shelter && map.zoneAt(prop.x).index === zoneIndex && !map.isSafe(prop.x - 420)
      && !map.spans.some((span) => span.end > prop.x - 420 && span.start < prop.x + 120));
  }

  get rumble() {
    if (!this.avalanche) return 0;
    const { time } = this.avalanche;
    return time < AVALANCHE.warning ? 0.15 + (time / AVALANCHE.warning) * 0.65 : clamp(1 - (time - AVALANCHE.warning - AVALANCHE.sweep) / 2.5, 0, 1);
  }

  get front() {
    if (!this.avalanche) return null;
    return (this.avalanche.time - AVALANCHE.warning) / AVALANCHE.sweep;
  }

  update(dt) {
    this.watchAvalanche(dt);
    this.watchCaravan(dt);
  }

  watchAvalanche(dt) {
    const { player, monsters, events, weather } = this.game;
    if (!this.avalanche) {
      const site = this.avalancheSites.find((candidate) => !this.finished.has(candidate) && player.x > candidate.x - 350 && player.x < candidate.x - 200);
      if (!site) return;
      this.finished.add(site);
      this.avalanche = { site, time: 0, struck: false };
      monsters.disperseAll('shelter');
      events.emit('avalanche');
      events.emit('message', 'Лавина! За камень и присесть (S)!');
      return;
    }
    const slide = this.avalanche;
    slide.time += dt;
    monsters.calmTimer = Math.max(monsters.calmTimer, 5);
    weather.timer = Math.max(weather.timer, 6);
    if (!slide.struck && this.front > 0.5) {
      slide.struck = true;
      const covered = player.sheltered;
      const damage = covered && player.crouching ? 0 : covered ? AVALANCHE.damage * 0.4 : AVALANCHE.damage;
      if (damage) player.damage(damage, 'avalanche');
      else events.emit('thought', 'Белое прошло надо мной. Я ещё здесь.');
      events.emit('avalancheHit', { damage });
    }
    if (slide.time > AVALANCHE.warning + AVALANCHE.sweep + 2.5) this.avalanche = null;
  }

  watchCaravan(dt) {
    const { player, events, map } = this.game;
    if (!this.caravan.length) {
      const bridge = this.caravanBridges.find((span) => span && !this.finished.has(span) && player.x > span.start - 300 && player.x < span.start - 30);
      if (!bridge) return;
      this.finished.add(bridge);
      const lead = bridge.start + (bridge.end - bridge.start) * 0.42;
      this.caravan = [
        { type: 'yak', x: lead, variant: 0 }, { type: 'yak', x: lead + 135, variant: 1 }, { type: 'herder', x: lead + 235, variant: 0 },
      ].map((member) => ({ ...member, bridge, stride: member.x }));
      events.emit('caravan');
      events.emit('message', 'Караван яков. На мосту не разойтись, пропусти их.');
      return;
    }
    for (const member of this.caravan) {
      member.x -= YAK_SPEED * dt;
      member.stride += YAK_SPEED * dt * 0.06;
      const onBridge = map.spanAt(player.x) === member.bridge;
      if (member.type === 'yak' && !member.struck && onBridge && Math.abs(member.x - player.x) < 62) {
        for (const yak of this.caravan) yak.struck = true;
        player.place(member.bridge.start - 40);
        player.damage(9, 'yak');
        events.emit('message', 'Як даже не заметил тебя.');
      }
      if (member.type === 'herder' && !member.greeted && Math.abs(member.x - player.x) < 70) {
        member.greeted = true;
        events.emit('thought', '«Намасте. Бистари, бистари». Медленно, медленно.');
      }
    }
    this.caravan = this.caravan.filter((member) => member.x > Math.min(player.x, member.bridge.start) - 900);
  }
}
