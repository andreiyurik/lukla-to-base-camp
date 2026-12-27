import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, breathe } from './bot.js';

const onTrail = (zoneIndex, seed = 1, offset = 700) => {
  const game = createGame(seed);
  const zone = game.map.zones[zoneIndex];
  let x = zone.start + zone.safeLength + offset;
  while (game.map.spanAt(x)) x += 40;
  game.player.place(x);
  game.step(0.001);
  game.weather.timer = 999;
  return game;
};
const withGnomes = (game, count = 3) => {
  game.monsters.spawnGroup({ below: 30, group: [count, count], damage: 5, opacity: 1 }, 5);
  for (const gnome of game.monsters.list) Object.assign(gnome, { state: 'chase', cooldown: 99 });
  return game.monsters.list;
};
const withYeti = (game, distance = 60) => {
  game.monsters.spawnYeti();
  Object.assign(game.monsters.yeti, { x: game.player.x + distance, cooldown: 99 });
  return game.monsters.yeti;
};

test('running drains oxygen several times faster than walking', () => {
  const walk = onTrail(3);
  const run = onTrail(3);
  walk.player.oxygenLevel = run.player.oxygenLevel = 100;
  advance(walk, 3, { move: 1 });
  advance(run, 3, { move: 1, run: true });
  assert.ok(100 - run.player.oxygenLevel > 3 * (100 - walk.player.oxygenLevel));
});

test('no monsters ever appear in Lukla', () => {
  const game = onTrail(0);
  for (let i = 0; i < 20; i++) {
    game.player.oxygenLevel = 5;
    advance(game, 1);
  }
  assert.equal(game.monsters.list.length, 0);
});

test('gnomes come below thirty percent oxygen in groups', () => {
  const game = onTrail(4);
  game.player.oxygenLevel = 60;
  advance(game, 6);
  assert.equal(game.monsters.list.length, 0);
  game.player.oxygenLevel = 20;
  advance(game, 3);
  const { length } = game.monsters.list.filter((monster) => monster.type === 'gnome');
  assert.ok(length >= 3 && length <= 6);
});

test('yeti comes below fifteen percent oxygen but not in a village', () => {
  const trail = onTrail(3);
  trail.monsters.yetiCooldown = 0;
  trail.player.oxygenLevel = 10;
  advance(trail, 0.2);
  assert.ok(trail.monsters.yetiActive);
  const village = createGame();
  village.player.place(village.map.zones[5].start + 500);
  village.monsters.yetiCooldown = 0;
  village.player.oxygenLevel = 10;
  advance(village, 0.5);
  assert.ok(!village.monsters.yetiActive);
});

test('three good breaths disperse every monster and restore oxygen', () => {
  const game = onTrail(4);
  game.player.oxygenLevel = 25;
  withGnomes(game);
  withYeti(game, 400);
  breathe(game);
  assert.equal(game.monsters.threats.length, 0);
  assert.equal(game.stats.breaths, 1);
  assert.equal(game.stats.dispelled, 4);
  assert.ok(game.player.oxygenLevel > 55);
});

test('releasing on the inhale does not count as a breath', () => {
  const game = onTrail(4);
  game.breath.press();
  advance(game, 0.5);
  game.breath.release();
  assert.equal(game.breath.rhythm, 0);
});

test('injection clears monsters, lifts oxygen to sixty and blocks spawns', () => {
  const game = onTrail(5);
  game.player.oxygenLevel = 8;
  withYeti(game);
  game.dexamethasone.inject();
  assert.equal(game.player.oxygenLevel, 60);
  assert.equal(game.dexamethasone.effect, 90);
  assert.equal(game.monsters.threats.length, 0);
  game.monsters.yetiCooldown = 0;
  game.player.oxygenLevel = 10;
  advance(game, 8);
  assert.equal(game.monsters.threats.length, 0);
});

test('injection above fifty percent oxygen is wasted and only three exist', () => {
  const game = onTrail(5);
  game.player.oxygenLevel = 80;
  for (let i = 0; i < 4; i++) game.dexamethasone.inject();
  assert.equal(game.dexamethasone.effect, 0);
  assert.equal(game.dexamethasone.count, 0);
  assert.equal(game.stats.injections, 3);
});

test('poles push gnomes but not the yeti, axe stuns both', () => {
  const game = onTrail(4);
  game.player.oxygenLevel = 90;
  const [gnome] = withGnomes(game, 1);
  gnome.x = game.player.x + 40;
  const yeti = withYeti(game);
  game.inventory.use(1);
  advance(game, 0.25);
  assert.equal(gnome.state, 'stun');
  assert.notEqual(yeti.state, 'stun');
  advance(game, 0.4);
  game.inventory.select('axe');
  game.inventory.use(1);
  advance(game, 0.5);
  assert.equal(yeti.state, 'stun');
});

test('thrown thermos stuns, lies on the ground and can be picked up', () => {
  const game = onTrail(4);
  game.player.oxygenLevel = 90;
  const [gnome] = withGnomes(game, 1);
  gnome.x = game.player.x + 150;
  game.inventory.select('thermos');
  game.inventory.use(1);
  advance(game, 1.5);
  assert.equal(game.inventory.thermosState, 'thrown');
  assert.equal(gnome.state, 'stun');
  game.inventory.sip();
  assert.equal(game.player.teaTimer, 0);
  advance(game, 1);
  game.player.place(game.inventory.thermos.x);
  assert.equal(game.interaction().label, 'поднять термос');
  game.interact();
  assert.equal(game.inventory.thermosState, 'hands');
});

test('thermos lost in a crevasse waits empty at the checkpoint', () => {
  const game = createGame();
  const ladder = game.map.spans.find((span) => span.kind === 'ladder');
  game.player.place(ladder.start - 60);
  game.step(0.001);
  game.inventory.thermosState = 'thrown';
  game.inventory.thermos = { x: ladder.start + 80, y: game.player.y - 40, vx: 0, vy: 0, flying: true, hit: true, spin: 0 };
  advance(game, 2);
  assert.equal(game.inventory.thermosState, 'lost');
  assert.equal(game.inventory.sips, 0);
  assert.equal(game.inventory.thermos.x, game.map.checkpointX(game.checkpoint.zoneIndex));
});

test('helicopter needs signal, ten still seconds and five more to arrive', () => {
  const trail = onTrail(4);
  trail.phone.call();
  assert.equal(trail.phone.callProgress, null);
  const game = createGame();
  game.phone.call();
  advance(game, 5);
  advance(game, 0.3, { move: 1 });
  assert.equal(game.phone.callProgress, null);
  advance(game, 1);
  game.phone.call();
  advance(game, 10.2);
  assert.ok(game.phone.arrival > 4);
  advance(game, 18);
  assert.equal(game.mode, 'ended');
  assert.equal(game.ending.kind, 'evacuation');
});

test('a hit interrupts the call', () => {
  const game = createGame();
  game.phone.call();
  advance(game, 2);
  game.player.damage(3, 'gnomes');
  assert.equal(game.phone.callProgress, null);
});

test('shop refuses without money and applies food', () => {
  const game = createGame();
  game.player.health = 50;
  game.player.stamina = 40;
  assert.ok(game.shop.buy('dalbhat'));
  assert.equal(game.money.amount, 3000);
  assert.equal(game.player.health, 70);
  assert.equal(game.player.stamina, 70);
  game.money.amount = 100;
  assert.equal(game.shop.buy('tea'), false);
  assert.equal(game.money.amount, 100);
});

test('a porter job slows, pays once and is never offered again', () => {
  const game = createGame();
  game.jobs.take(0);
  assert.equal(game.jobs.carryLoad, 10);
  advance(game, 1, { move: 1 });
  assert.equal(Math.round(game.player.velocity), 84);
  const receiver = game.map.npcs.find((npc) => npc.role === 'porter' && npc.zoneIndex === 1);
  game.player.place(receiver.x);
  game.step(0.001);
  assert.equal(game.interaction().label, 'сдать груз');
  game.interact();
  assert.equal(game.money.amount, 4300);
  assert.equal(game.jobs.offerAt(0), null);
});

test('every job destination has a porter to receive the load', () => {
  const game = createGame();
  for (const zone of game.map.zones.filter((candidate) => candidate.job)) {
    assert.ok(game.map.npcs.some((npc) => npc.role === 'porter' && npc.zoneIndex === zone.job.to), zone.name);
  }
});

test('riddles pay once and a wrong answer uses them up', () => {
  const game = createGame();
  const right = game.riddles.current('namche').answer;
  assert.ok(game.riddles.answer('namche', right).correct);
  assert.equal(game.riddles.answer('namche', right), null);
  assert.equal(game.money.amount, 3800);
  const wrong = (game.riddles.current('tengboche').answer + 1) % 4;
  assert.ok(!game.riddles.answer('tengboche', wrong).correct);
  assert.equal(game.riddles.available('tengboche'), false);
  assert.equal(game.money.amount, 3800);
});

test('five seconds without oxygen kill and respawn restores the checkpoint', () => {
  const game = onTrail(4);
  game.monsters.calmTimer = 99;
  game.jobs.activeJob = { fromZone: 4, toZone: 5, reward: 1300 };
  game.dexamethasone.count = 2;
  game.inventory.thermosState = 'lost';
  for (let i = 0; i < 48; i++) {
    game.player.oxygenLevel = 0;
    game.player.teaTimer = 0;
    game.controls.move = 1;
    game.update(1 / 10);
    game.player.x = game.map.zones[4].start + 2000;
  }
  assert.equal(game.mode, 'play');
  while (game.mode === 'play') {
    game.player.oxygenLevel = 0;
    game.update(1 / 10);
  }
  assert.equal(game.ending.cause, 'hypoxia');
  game.respawn();
  assert.equal(game.player.x, game.map.checkpointX(4));
  assert.equal(game.inventory.thermosState, 'hands');
  assert.equal(game.jobs.activeJob, null);
  assert.equal(game.dexamethasone.count, 3);
  assert.equal(game.stats.deaths, 1);
});

test('running on a ladder means a fall, walking does not', () => {
  const game = createGame();
  const ladder = game.map.spans.find((span) => span.kind === 'ladder');
  const cross = (run) => {
    game.player.place(ladder.start - 30);
    game.player.health = 100;
    game.player.oxygenLevel = 100;
    game.weather.timer = 999;
    advance(game, 1.6, { move: 1, run });
    return game.player.health;
  };
  assert.equal(cross(false), 100);
  assert.ok(cross(true) < 100);
});

test('monsters vanish at the stone and touching it finishes the journey', () => {
  const game = createGame();
  game.player.place(game.map.stoneX - 460);
  game.player.oxygenLevel = 12;
  game.step(0.001);
  assert.equal(game.monsters.threats.length, 0);
  advance(game, 4);
  assert.equal(game.player.oxygenLevel, 100);
  game.player.place(game.map.stoneX - 150);
  assert.equal(game.interaction().label, 'подойти к камню');
  game.interact();
  advance(game, 45);
  assert.equal(game.mode, 'ended');
  assert.equal(game.ending.kind, 'stone');
  assert.equal(game.checkpoint.snapshot, null);
});

test('a saved journey resumes with the same money and unfinished load', () => {
  const game = createGame();
  game.jobs.take(0);
  const save = JSON.parse(JSON.stringify(game.checkpoint.snapshot));
  const resumed = createGame(5);
  resumed.start(save);
  assert.equal(resumed.jobs.activeJob.reward, 800);
  assert.equal(resumed.player.x, resumed.map.checkpointX(0));
});
