import { Game } from './Game.js';
import { GameAudio } from './Audio.js';
import { UI } from './UI.js';
import { Input } from './Input.js';
import { Renderer } from './render/Renderer.js';

const canvas = document.getElementById('scene');
const game = new Game();
const audio = new GameAudio(game);
const ui = new UI(game, audio);
const renderer = new Renderer(canvas, game);
const input = new Input(game, ui, audio, canvas);

globalThis.lukla = { game, renderer, ui, input, audio };

let previous = 0;

function frame(now) {
  const dt = Math.min((now - previous) / 1000, 0.1);
  previous = now;
  if (!lukla.frozen) {
    game.update(dt * renderer.timeScale(dt));
    renderer.draw(dt);
  }
  document.body.classList.toggle('prologue', game.mode === 'prologue');
  document.body.classList.toggle('finished', game.mode === 'ended');
  ui.letterbox(renderer.cinematic || ['cutscene', 'prologue'].includes(game.mode));
  ui.update(dt);
  audio.update(dt);
  requestAnimationFrame(frame);
}

document.fonts?.load('800 50px "Sofia Sans Extra Condensed"', 'EVEREST Лукла').catch(() => {});

renderer.prepare((value) => ui.progress(value)).then(() => {
  window.addEventListener('resize', () => renderer.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.mode === 'play') game.togglePause();
  });
  ui.showTitle();
  previous = performance.now();
  requestAnimationFrame(frame);
});
