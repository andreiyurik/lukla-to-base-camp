import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/Game.js';
import { LEGENDS, PAGES, PORTER_TALK, PROLOGUE } from '../src/config.js';
import { createGame, advance } from './bot.js';

test('the prologue plays through and starts the chosen difficulty', () => {
  const game = new Game();
  game.prologue.begin('survival');
  const total = PROLOGUE.reduce((sum, shot) => sum + shot.seconds, 0);
  advance(game, total - 1);
  assert.equal(game.mode, 'prologue');
  advance(game, 1.5);
  assert.equal(game.mode, 'play');
  assert.equal(game.difficultyId, 'survival');
});

test('all seven pages can be found, survive death and change the finale', () => {
  const game = createGame();
  const before = game.ending.lines.length;
  for (const prop of game.map.props.filter(({ type }) => type === 'page')) {
    game.player.place(prop.x);
    assert.equal(game.interaction().label, 'поднять страницу дневника');
    game.interact();
    game.closeDialog();
  }
  assert.equal(game.pages.length, Object.keys(PAGES).length);
  assert.equal(game.ending.lines.length, before + 1);
  game.player.damage(999, 'yeti');
  game.respawn();
  assert.equal(game.pages.length, 7);
});

test('every porter talks and every elder has a legend', () => {
  const game = createGame();
  for (const { role, zoneIndex } of game.map.npcs) {
    const { id } = game.map.zones[zoneIndex];
    if (role === 'porter') assert.ok(PORTER_TALK[id], id);
    if (role === 'elder') assert.ok(LEGENDS[id], id);
  }
});

const beforeAvalanche = () => {
  const game = createGame(2, 'survival');
  const [site] = game.encounters.avalancheSites;
  game.player.place(site.x - 300);
  game.player.oxygenLevel = 100;
  advance(game, 0.1);
  assert.ok(game.encounters.avalanche);
  return { game, site };
};

test('an avalanche spares whoever crouches behind the rock', () => {
  const { game, site } = beforeAvalanche();
  while (game.player.x < site.x - 30) advance(game, 0.1, { move: 1 });
  advance(game, 8, { crouch: true });
  assert.equal(game.player.health, 100);
});

test('an avalanche crushes whoever stays in the open', () => {
  const { game, site } = beforeAvalanche();
  game.player.place(site.x - 190);
  advance(game, 8);
  assert.ok(game.player.health < 60);
});

test('yaks strike once and then leave the bridge free', () => {
  const game = createGame();
  const [bridge] = game.encounters.caravanBridges;
  game.player.place(bridge.start - 100);
  let hits = 0;
  game.events.on('hit', () => { hits += 1; });
  advance(game, 14, { move: 1 });
  assert.equal(hits, 1);
  assert.ok(game.player.x > bridge.start);
});

test('a yeti demands two more calm breaths however far the sequence was', () => {
  const game = createGame();
  game.player.place(game.map.zones[5].start + 1900);
  game.breath.press();
  game.breath.rhythm = 2;
  game.monsters.spawnYeti();
  assert.equal(game.breath.needed - game.breath.rhythm, 2);
  assert.ok(game.monsters.yetiActive);
});
