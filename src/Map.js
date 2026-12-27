import { TILE, ZONES, PIXELS_PER_METRE, BASE_ALTITUDE, STONE_OFFSET, START_OFFSET } from './config.js';
import { clamp, lerp, seededRandom, smoothstep } from './util.js';

const GAP_DEPTH = { bridge: 235, ladder: 330 };
const GAP_WALL = { bridge: 260, ladder: 26 };

export class TrekMap {
  constructor(seed = 8848) {
    this.zones = [];
    let start = 0;
    for (const [index, zone] of ZONES.entries()) {
      this.zones.push({ ...zone, index, start, end: start + zone.length });
      start += zone.length;
    }
    this.length = start;
    this.stoneX = this.zones.at(-1).start + STONE_OFFSET;
    this.maxX = this.stoneX + 420;
    this.spans = this.zones.flatMap((zone) =>
      zone.features.map((feature) => {
        const from = Math.round((zone.start + feature.at) / TILE);
        return {
          kind: feature.kind, first: from, last: from + feature.columns,
          start: from * TILE, end: (from + feature.columns) * TILE, zoneIndex: zone.index,
        };
      }),
    );
    this.buildColumns(seed);
    this.props = [];
    this.npcs = [];
    this.populate(seededRandom(seed + 1));
  }

  buildColumns(seed) {
    const random = seededRandom(seed);
    const count = Math.ceil(this.length / TILE) + 40;
    this.heights = new Float32Array(count + 1);
    this.tiles = new Array(count).fill('trail');
    const waves = Array.from({ length: 5 }, (_, i) => ({
      frequency: 0.00042 * 1.75 ** i, phase: random() * 7, amplitude: 30 / 1.5 ** i,
    }));
    for (let i = 0; i <= count; i++) {
      const x = i * TILE;
      const zone = this.zoneAt(x);
      const local = x - zone.start;
      const relief = smoothstep(zone.safeLength, zone.safeLength + 500, local) * smoothstep(0, 400, zone.end - x) * smoothstep(650, 1100, Math.abs(this.stoneX - x));
      const amplitude = zone.dunes ? 1.7 : 1;
      let bump = 0;
      for (const wave of waves) bump += Math.sin(x * wave.frequency * 6.28 + wave.phase) * wave.amplitude;
      this.heights[i] = -(this.altitudeAt(x) - BASE_ALTITUDE) * PIXELS_PER_METRE + bump * relief * amplitude;
      if (i < count && local < zone.safeLength) this.tiles[i] = 'village';
    }
    for (const span of this.spans) {
      for (let i = span.first; i < span.last; i++) this.tiles[i] = span.kind;
      const from = this.heights[span.first];
      if (span.kind === 'stairs') {
        this.regrade(span, Math.min(this.heights[span.last], from - (span.last - span.first) * 7));
        continue;
      }
      if (span.kind === 'ladder') {
        this.regrade(span, from);
        continue;
      }
      const to = this.heights[span.last];
      for (let i = span.first; i <= span.last; i++) {
        const t = (i - span.first) / (span.last - span.first);
        const sag = span.kind === 'bridge' ? Math.sin(t * Math.PI) * 30 : 0;
        this.heights[i] = lerp(from, to, t) + sag;
      }
    }
  }

  regrade(span, top) {
    const blend = 14;
    const from = this.heights[span.first];
    const correction = top - this.heights[span.last];
    for (let i = span.first; i <= span.last; i++) this.heights[i] = lerp(from, top, (i - span.first) / (span.last - span.first));
    for (let i = 1; i < blend; i++) this.heights[span.last + i] += correction * smoothstep(blend, 0, i);
  }

  zoneAt(x) {
    return this.zones.find((zone) => x < zone.end) ?? this.zones.at(-1);
  }

  altitudeAt(x) {
    const zone = this.zoneAt(x);
    const next = this.zones[zone.index + 1];
    if (!next) return zone.altitude;
    const t = clamp((x - zone.start - zone.safeLength) / (zone.length - zone.safeLength), 0, 1);
    return lerp(zone.altitude, next.altitude, smoothstep(0, 1, t) * 0.4 + t * 0.6);
  }

  isSafe(x) {
    const zone = this.zoneAt(x);
    return x - zone.start < zone.safeLength;
  }

  tileAt(x) {
    return this.tiles[clamp(Math.floor(x / TILE), 0, this.tiles.length - 1)];
  }

  spanAt(x) {
    return this.spans.find((span) => span.kind !== 'stairs' && x > span.start && x < span.end) ?? null;
  }

  walkY(x) {
    const position = clamp(x / TILE, 0, this.tiles.length - 0.001);
    const i = Math.floor(position);
    const f = position - i;
    const t = this.tiles[i] === 'stairs' ? clamp((f - 0.72) / 0.28, 0, 1) : f;
    return lerp(this.heights[i], this.heights[i + 1], t);
  }

  solidY(x) {
    const span = this.spanAt(x);
    if (!span) return this.walkY(x);
    const wall = Math.min(x - span.start, span.end - x) / GAP_WALL[span.kind];
    return this.walkY(x) + smoothstep(0, 1, wall) * GAP_DEPTH[span.kind];
  }

  checkpointX(zoneIndex) {
    return this.zones[zoneIndex].start + (zoneIndex === 0 ? START_OFFSET : 90);
  }

  shelterAt(x) {
    return this.props.find((prop) => prop.shelter && Math.abs(prop.x - x) < prop.shelter) ?? null;
  }

  isFree(x, margin) {
    return !this.spans.some((span) => x > span.start - margin && x < span.end + margin);
  }

  populate(random) {
    const add = (type, x, extra = {}) => this.props.push({ type, x, variant: Math.floor(random() * 4), scale: 1, depth: 2, ...extra });
    for (const zone of this.zones) {
      const at = (offset) => zone.start + offset;
      this.populateVillage(zone, at, add);
      this.populateTrail(zone, random, add);
    }
    add('stone', this.stoneX);
    for (const [offset, color] of [[-1050, 1], [-880, 0], [-700, 2], [-520, 0], [330, 1], [470, 2], [610, 0]]) {
      add('tent', this.stoneX + offset, { variant: color, scale: 0.95 + random() * 0.2 });
    }
    this.props.sort((a, b) => a.depth - b.depth || Number(b.dim ?? 0) - Number(a.dim ?? 0) || a.x - b.x);
  }

  populateVillage(zone, at, add) {
    const npc = (role, offset) => this.npcs.push({ role, x: at(offset), zoneIndex: zone.index });
    if (zone.id === 'lukla') add('plane', at(150));
    if (zone.id === 'basecamp') {
      for (const [offset, variant] of [[120, 0], [420, 1], [620, 2]]) add('tent', at(offset), { variant });
      npc('porter', 300);
      return;
    }
    if (zone.id === 'tengboche') add('monastery', at(1220));
    const houses = { lukla: [560, 850, 1130, 1400], phakding: [330, 640, 960], namche: [230, 470, 720, 960, 1210], tengboche: [250, 520, 800], dingboche: [300, 620, 960, 1240], lobuche: [280, 640, 940], gorakshep: [300, 650, 980] }[zone.id];
    houses.forEach((offset, i) => add('house', at(offset), { variant: (zone.index + i) % 4, scale: zone.index > 4 ? 0.9 : 1 }));
    if (zone.id === 'namche') {
      add('house', at(350), { variant: 3, scale: 0.78, lift: 92, depth: 0, dim: true });
      add('house', at(600), { variant: 1, scale: 0.78, lift: 104, depth: 0, dim: true });
      add('house', at(860), { variant: 2, scale: 0.78, lift: 98, depth: 0, dim: true });
      add('terrace', at(610), { depth: 1 });
      add('tent', at(1370), { variant: 1 });
    }
    if (zone.index >= 4) add('wall', at(1120), { shelter: 75 });
    add('flagline', at(zone.id === 'lukla' ? 700 : 480), { span: 330 });
    if (zone.shop) {
      add('stall', at(640), { variant: zone.index % 4 });
      npc('trader', 690);
    }
    if (zone.shop || zone.id === 'phakding') npc('porter', 900);
    if (zone.elder) npc('elder', 1130);
    add('sign', at(zone.safeLength - 60), { text: this.zones[zone.index + 1]?.name ?? '' });
  }

  populateTrail(zone, random, add) {
    const from = zone.start + zone.safeLength + 120;
    const to = zone.end - 100;
    for (let x = from; x < to; x += 70 + random() * 120) {
      if (!this.isFree(x, 70) || x > this.stoneX - 1150 && zone.id === 'basecamp') continue;
      const roll = random();
      if (roll < zone.trees * 0.85) {
        add(zone.id === 'tengboche' && random() < 0.5 ? 'rhododendron' : 'pine', x, { scale: 0.75 + random() * 0.55, snowy: zone.snow > 0.3 });
      } else if (roll > 0.82) {
        add('boulder', x, { scale: 0.35 + random() * 0.4 });
      } else if (zone.id === 'lobuche' && roll > 0.6) {
        add('cairn', x, { scale: 0.8 + random() * 0.5 });
      }
    }
    for (let x = zone.start + 60; x < zone.start + zone.safeLength && zone.trees > 0; x += 210 + random() * 200) {
      add('pine', x, { scale: 0.7 + random() * 0.4, snowy: zone.snow > 0.3, dim: true });
    }
    const landmarks = zone.id === 'basecamp' ? [0.12, 0.36] : zone.index >= 4 ? [0.18, 0.44, 0.7, 0.9] : [0.25, 0.55, 0.85];
    landmarks.forEach((t, i) => {
      let x = lerp(from, to, t);
      while (!this.isFree(x, 110)) x += 40;
      if (i % 2 === 0) add('boulder', x, { scale: 1.15, shelter: 85 });
      else if (zone.index >= 4 || zone.index === 0) add('wall', x, { shelter: 85 });
      else add('chorten', x, { flags: true });
    });
    if (zone.index < 7) {
      let x = lerp(from, to, 0.34);
      while (!this.isFree(x, 60)) x += 40;
      add('page', x, { zoneId: zone.id });
    }
    if (zone.index >= 4) {
      let x = lerp(from, to, zone.id === 'basecamp' ? 0.5 : 0.58);
      while (!this.isFree(x, 110)) x += 40;
      add('chorten', x, { flags: true });
    }
    for (let x = from; x < to; x += 700 + random() * 900) {
      if (this.isFree(x, 60)) add('foreground', x, { scale: 0.7 + random() * 0.8, front: true });
    }
  }
}
