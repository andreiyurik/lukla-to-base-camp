import test from 'node:test';
import assert from 'node:assert/strict';
import { playthrough } from './bot.js';

for (const [name, options] of Object.entries({
  'careful walker': { breatheBelow: 45 },
  'working porter': { breatheBelow: 45, porter: true },
  'reckless runner': { runShare: 1, breatheBelow: 12 },
})) for (const difficulty of ['trek', 'survival']) {
  test(`${name} can reach the stone on ${difficulty}`, () => {
    const { game } = playthrough(7, { ...options, difficulty });
    assert.equal(game.ending.kind, 'stone');
    assert.ok(game.stats.deaths <= 4);
  });
}
