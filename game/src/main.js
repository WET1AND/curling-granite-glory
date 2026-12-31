// Granite & Glory — Curling Club entry point.
// Boots the canvas, game state machine, renderer, input and fixed-step loop.
// Supports ?seed=N for deterministic AI randomness and ?shot=cover|aim|impact|house|final
// for rich mid-game showcase renders without user input.

import { WIDTH, HEIGHT } from './config.js';
import { Game } from './game.js';
import { Renderer } from './render.js';
import { InputController } from './input.js';
import { applyShotPreset, setupTitleBackdrop, updateShotPresetFX } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = params.get('seed');
const seed = seedParam !== null && seedParam.trim() !== '' && Number.isFinite(Number(seedParam))
  ? (Number(seedParam) >>> 0)
  : 20261228;
const shot = params.get('shot');

const canvas = document.getElementById('game');
canvas.width = WIDTH;
canvas.height = HEIGHT;

const game = new Game(seed);
const renderer = new Renderer(canvas);
const input = new InputController(canvas, game, renderer);

if (shot && ['cover', 'aim', 'impact', 'house', 'final'].includes(shot)) {
  applyShotPreset(game, shot);
} else {
  setupTitleBackdrop(game);
}

// Expose for console inspection and automated play-testing.
window.__graniteGame = game;

let lastTime = performance.now();
let accumulator = 0;
const FIXED_DT = 1 / 60;

function frame(now) {
  const elapsed = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (game.shotMode) {
    updateShotPresetFX(game, elapsed);
  } else {
    accumulator += elapsed;
    let guard = 0;
    while (accumulator >= FIXED_DT && guard < 8) {
      game.update(FIXED_DT);
      accumulator -= FIXED_DT;
      guard += 1;
    }
    if (guard >= 8) accumulator = 0;
  }

  renderer.render(game);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
void input;
