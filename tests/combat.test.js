import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance } from './bot.js';
import { cardText } from '../src/ShareCard.js';

const ambush = (count, seed = 3, difficulty = 'trek') => {
  const game = createGame(seed, difficulty);
  game.player.place(game.map.zones[4].start + 2100);
  game.player.oxygenLevel = 60;
  game.monsters.calmTimer = 99;
  game.monsters.spawnGroup({ below: 30, group: [count, count], damage: 5, opacity: 1 }, 5);
  return game;
};

const until = (game, condition, limit = 12) => {
  for (let t = 0; t < limit && !condition(); t += 1 / 60) advance(game, 1 / 60);
  assert.ok(condition());
};

test('gnomes attack one at a time', () => {
  const game = ambush(5);
  for (let t = 0; t < 15; t += 1 / 60) {
    advance(game, 1 / 60);
    assert.ok(game.monsters.list.filter(({ state }) => ['windup', 'lunge'].includes(state)).length <= 1);
  }
});

test('a strike on the yellow ring dispels the gnome for good and returns air', () => {
  const game = ambush(1);
  until(game, () => game.monsters.list.some((gnome) => game.monsters.canParry(gnome)));
  const { oxygenLevel, health } = game.player;
  game.inventory.use();
  advance(game, 1.2);
  assert.equal(game.stats.parries, 1);
  assert.equal(game.monsters.threats.length, 0);
  assert.ok(game.player.oxygenLevel > oxygenLevel);
  assert.equal(game.player.health, health);
});

test('a strike turns to the attacker behind the back', () => {
  const game = ambush(1);
  until(game, () => game.monsters.attacker);
  const side = Math.sign(game.monsters.attacker.x - game.player.x);
  game.player.facing = -side;
  game.inventory.use();
  assert.equal(game.player.facing, side);
});

for (const difficulty of ['trek', 'survival']) {
  test(`answering every yellow ring beats five gnomes on ${difficulty}`, () => {
    const game = ambush(5, 8, difficulty);
    for (let t = 0; t < 45 && game.monsters.list.length; t += 1 / 60) {
      if (game.monsters.list.some((gnome) => game.monsters.canParry(gnome))) game.inventory.use();
      advance(game, 1 / 60);
    }
    assert.equal(game.monsters.list.length, 0);
    assert.ok(game.player.health > 80);
  });
}

test('doing nothing still hurts', () => {
  const game = ambush(5);
  advance(game, 20);
  assert.ok(game.player.health < 90);
});

test('gnomes calmed by breath leave a cairn', () => {
  const game = ambush(3);
  advance(game, 2);
  game.breath.complete();
  assert.equal(game.monsters.cairns.length, 1);
  assert.equal(game.stats.cairns, 1);
});

test('a dedication is spoken at the stone and written on the card', () => {
  const game = createGame();
  const before = game.ending.lines.length;
  game.dedication = 'Мама';
  assert.equal(game.ending.lines.length, before + 1);
  game.ending.kind = 'stone';
  assert.equal(cardText(game).name, 'Мама');
  game.ending.kind = 'death';
  assert.match(cardText(game).message, /Гора остановила/);
});
