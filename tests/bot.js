import { Game } from '../src/Game.js';
import { seededRandom } from '../src/util.js';

const STEP = 1 / 60;

export function createGame(seed = 1, difficultyId = 'trek') {
  const game = new Game({ random: seededRandom(seed) });
  game.start(null, difficultyId);
  return game;
}

export function advance(game, seconds, controls = {}) {
  Object.assign(game.controls, { move: 0, run: false, crouch: false }, controls);
  for (let t = 0; t < seconds; t += STEP) game.update(STEP);
}

export function breathe(game) {
  const { breath } = game;
  Object.assign(game.controls, { move: 0, run: false, crouch: false });
  breath.press();
  let held = true;
  for (let t = 0; t < 40 && breath.active && game.mode === 'play'; t += STEP) {
    game.update(STEP);
    if (held && !breath.expanding && breath.time > 1.9) {
      breath.release();
      held = false;
    } else if (!held && breath.active && breath.expanding && breath.time > 0.2) {
      breath.press();
      held = true;
    }
  }
}

export function playthrough(seed, { runShare = 0, breatheBelow = 40, porter = false, useInjections = true, difficulty = 'trek' } = {}) {
  const game = createGame(seed, difficulty);
  const report = { zones: [], minimumHealth: 100 };
  game.events.on('zone', (zone) => report.zones.push({ id: zone.id, time: Math.round(game.time), health: Math.round(game.player.health) }));
  while (game.time < 3600) {
    if (game.mode === 'dead') {
      if (game.stats.deaths > 12) break;
      game.respawn();
    }
    if (game.mode === 'cutscene' || game.mode === 'ended') break;
    const { player } = game;
    report.minimumHealth = Math.min(report.minimumHealth, player.health);
    const action = game.interaction();
    const { avalanche, caravan, front } = game.encounters;
    if (avalanche && front < 1) {
      const gap = avalanche.site.x - player.x;
      if (Math.abs(gap) > 40) advance(game, 0.1, { move: Math.sign(gap), run: true });
      else advance(game, 0.3, { crouch: true });
    } else if (caravan.some((member) => member.type === 'yak' && member.x > player.x - 80) && player.x < caravan[0].bridge.start) advance(game, 0.3);
    else if (action?.label === 'подойти к камню') action.run();
    else if (porter && action && /груз/.test(action.label)) action.run();
    else if (useInjections && player.oxygenLevel < 14 && game.monsters.yetiActive && game.dexamethasone.count) game.dexamethasone.inject();
    else if (player.oxygenLevel < breatheBelow) breathe(game);
    else {
      const onLadder = game.map.spans.some((span) => span.kind === 'ladder' && player.x > span.start - 60 && player.x < span.end + 20);
      advance(game, 0.5, { move: 1, run: !onLadder && game.random() < runShare });
    }
  }
  report.game = game;
  return report;
}
