import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance } from './bot.js';

const breathingAt = (zoneIndex, offset = 2100) => {
  const game = createGame();
  game.player.place(game.map.zones[zoneIndex].start + offset);
  game.player.oxygenLevel = 80;
  game.monsters.calmTimer = 99;
  game.breath.press();
  return game;
};

test('the mantra is learned at the monastery', () => {
  const game = createGame();
  assert.equal(game.mantra.known, false);
  let announced = 0;
  game.events.on('mantra', () => { announced += 1; });
  game.player.place(game.mantra.monastery.x);
  advance(game, 1);
  assert.ok(game.mantra.known);
  assert.equal(announced, 1);
});

test('three syllables fall on the inhale and three on the exhale', () => {
  const game = breathingAt(4);
  const heard = [];
  for (let t = 0; t < 2.95; t += 1 / 60) {
    advance(game, 1 / 60);
    const { syllable } = game.mantra;
    if (syllable !== null && heard.at(-1) !== syllable) heard.push(syllable);
  }
  assert.deepEqual(heard, [0, 1, 2, 3, 4, 5]);
});

test('the mantra is silent below the monastery, near monsters and at the stone', () => {
  assert.equal(breathingAt(1).mantra.syllable, null);
  const haunted = breathingAt(4);
  haunted.monsters.spawnYeti();
  assert.equal(haunted.mantra.syllable, null);
  const arrived = breathingAt(7);
  arrived.stone.calm = true;
  assert.equal(arrived.mantra.syllable, null);
});

test('good breaths gather a choir, and the last night leaves one voice', () => {
  const game = breathingAt(4);
  assert.equal(game.mantra.singers, 1);
  game.breath.rhythm = 2;
  assert.equal(game.mantra.singers, 5);
  const night = breathingAt(6);
  night.breath.rhythm = 2;
  assert.equal(night.mantra.singers, 1);
});
