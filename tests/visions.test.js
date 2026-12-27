import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, breathe } from './bot.js';

const hypoxic = (difficulty = 'trek') => {
  const game = createGame(3, difficulty);
  const zone = game.map.zones[4];
  game.player.place(zone.start + zone.safeLength + 500);
  game.step(0.001);
  game.weather.timer = 999;
  game.monsters.calmTimer = 999;
  game.player.oxygenLevel = 28;
  return game;
};

test('visions need thin air and never come in Lukla or villages', () => {
  const clear = hypoxic();
  clear.player.oxygenLevel = 90;
  advance(clear, 12);
  assert.equal(clear.stats.visions, 0);
  const village = createGame();
  for (let i = 0; i < 15; i++) {
    village.player.oxygenLevel = 20;
    advance(village, 1);
  }
  assert.equal(village.stats.visions, 0);
  const trail = hypoxic();
  for (let i = 0; i < 20; i++) {
    trail.player.oxygenLevel = 20;
    advance(trail, 1);
  }
  assert.ok(trail.stats.visions > 0);
});

test('the false trader looks like a shop, sells nothing and vanishes', () => {
  const game = hypoxic();
  game.visions.appear('trader');
  assert.ok(game.visions.trader);
  game.player.place(game.visions.trader.x);
  assert.equal(game.interaction().label, 'магазин');
  game.interact();
  assert.equal(game.mode, 'play');
  assert.equal(game.money.amount, 3500);
  assert.equal(game.visions.trader, null);
  advance(game, 1);
  assert.equal(game.visions.current, null);
});

test('a silhouette disappears when approached', () => {
  const game = hypoxic();
  game.visions.appear('silhouette');
  game.player.place(game.visions.current.x - 200);
  advance(game, 1);
  assert.equal(game.visions.current, null);
});

test('steady breathing and an injection both end a vision', () => {
  for (const cure of [breathe, (game) => game.dexamethasone.inject()]) {
    const game = hypoxic();
    game.visions.appear('sign');
    assert.ok(game.visions.current);
    cure(game);
    assert.ok(game.visions.current === null || game.visions.current.leaving !== null);
  }
});

test('survival drains faster, hurts more and forgives no early release', () => {
  const outcome = (difficulty) => {
    const game = hypoxic(difficulty);
    game.player.oxygenLevel = 100;
    advance(game, 2, { move: 1 });
    const { oxygenLevel } = game.player;
    game.player.damage(20, 'yeti');
    advance(game, 0.5);
    game.breath.press();
    while (game.breath.time < 1.3) game.step(0.01);
    game.breath.release();
    return { oxygenLevel, health: game.player.health, rhythm: game.breath.rhythm };
  };
  const trek = outcome('trek');
  const survival = outcome('survival');
  assert.ok(survival.oxygenLevel < trek.oxygenLevel);
  assert.equal(trek.health, 87);
  assert.equal(survival.health, 75);
  assert.equal(trek.rhythm, 1);
  assert.equal(survival.rhythm, 0);
});

test('difficulty survives saving, resuming and respawning', () => {
  const game = createGame(1, 'survival');
  const save = JSON.parse(JSON.stringify(game.checkpoint.snapshot));
  const resumed = createGame();
  resumed.start(save);
  assert.equal(resumed.difficultyId, 'survival');
  resumed.player.damage(999, 'fall');
  resumed.respawn();
  assert.equal(resumed.difficultyId, 'survival');
  const { difficultyId, ...older } = save;
  assert.equal(difficultyId, 'survival');
  const legacy = createGame();
  legacy.start(older);
  assert.equal(legacy.difficultyId, 'trek');
});
