import { playthrough } from './bot.js';

for (const [name, options] of Object.entries({
  careful: { breatheBelow: 45 },
  porter: { breatheBelow: 45, porter: true },
  mixed: { runShare: 0.35, breatheBelow: 35 },
  reckless: { runShare: 1, breatheBelow: 12 },
})) {
  for (const difficulty of ['trek', 'survival']) for (const seed of [1, 2]) {
    const { game, zones, minimumHealth } = playthrough(seed, { ...options, difficulty });
    console.log(name, difficulty, 'visions', game.stats.visions, seed, game.ending.kind, `${(game.time / 60).toFixed(1)}min`, 'deaths', game.stats.deaths, 'minHP', minimumHealth.toFixed(0),
      'dex', game.dexamethasone.count, 'breaths', game.stats.breaths, 'dispelled', game.stats.dispelled, 'money', game.money.amount, zones.map((z) => z.time).join('/'));
  }
}
