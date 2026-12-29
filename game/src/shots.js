// Deterministic showcase states for URL params:
//   ?shot=cover | delivery | house | final   (plus optional &seed=N)
// Every preset renders the full top-down sheet with the house, both teams' stones,
// bright polished brush trails, sweepers/ice spray and END + HAMMER + SCORE HUD,
// without requiring any user input, and holds the pose for headless capture.

import { STONE_R, toScreenX, toScreenY, TEAM_INFO } from './config.js';
import { createStone } from './physics.js';
import { computeEndScore, computeNextHammer, distanceToButton } from './rules.js';
import { WEIGHT_PRESETS } from './game.js';

function put(game, team, x, y, angle = 0.5) {
  const s = createStone({ id: game.stones.length + 1, team, x, y, turn: 1 });
  s.angle = angle;
  s.vx = 0;
  s.vy = 0;
  game.stones.push(s);
  return s;
}

// Adds a bright pinned curved brush streak from world start to end via control point.
function curvedTrail(game, sx, sy, cx, cy, ex, ey, width = 28, steps = 90) {
  let prevX = sx;
  let prevY = sy;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const wx = mt * mt * sx + 2 * mt * t * cx + t * t * ex;
    const wy = mt * mt * sy + 2 * mt * t * cy + t * t * ey;
    const nx = toScreenX(wx);
    const ny = toScreenY(wy);
    game.fx.addBrushStreak(toScreenX(prevX), toScreenY(prevY), nx, ny, width, 1000, true);
    prevX = wx;
    prevY = wy;
  }
}

export function setupTitleBackdrop(game) {
  game.stones = [];
  game.fx.clearAll();
  const coords = [
    ['crimson', -0.1, 0.1], ['teal', 0.38, -0.25], ['crimson', -0.55, -0.5],
    ['teal', -0.65, 0.62], ['crimson', 0.82, 0.48], ['teal', 0.95, -0.85],
    ['crimson', -1.2, 0.35], ['teal', -3.8, 0.2], ['teal', -6.6, -0.35],
  ];
  for (const [team, x, y] of coords) put(game, team, x, y, x * 3 + y);
  curvedTrail(game, -12.8, -0.8, -6.0, -1.6, -0.2, 0.1, 28, 110);
  game.endNumber = 1;
  game.matchEnds = game.config.ends;
  game.hammer = 'crimson';
  game.scores = { crimson: 0, teal: 0 };
  game.history = [];
  game.thrown = { crimson: 0, teal: 0 };
  game.phase = 'title';
}

export function applyShotPreset(game, name) {
  game.shotMode = name;
  game.paused = false;
  game.showHelp = false;
  game.matchEnds = 4;
  game.config.ends = 4;
  game.config.difficulty = name === 'house' ? 'Championship' : 'League';
  game.stones = [];
  game.fx.clearAll();
  game.history = [];
  game.endResult = null;
  game.winner = null;
  game.showFollowThrough = false;
  game.showAimOverlay = false;
  game.throwerOverride = null;
  game.sweepersAlwaysActive = false;
  game.shotFreeze = true;

  if (name === 'cover') {
    game.endNumber = 3;
    game.hammer = 'crimson';
    game.nextHammer = 'crimson';
    game.history = [
      { end: 1, crimson: 2, teal: 0, hammer: 'crimson', blank: false },
      { end: 2, crimson: 0, teal: 1, hammer: 'teal', blank: false },
    ];
    game.scores = { crimson: 2, teal: 1 };
    game.thrown = { crimson: 7, teal: 8 };

    // Crowded house: both teams mixed on button, 4-foot, 8-foot and 12-foot rings.
    put(game, 'crimson', -0.16, 0.1, 0.4);
    put(game, 'teal', 0.32, 0.34, 1.8);
    put(game, 'teal', -0.38, -0.52, 2.6);
    put(game, 'crimson', 0.64, -0.56, 0.9);
    put(game, 'teal', -1.18, 0.62, 4.1);
    put(game, 'crimson', 0.95, 0.78, 5.2);
    put(game, 'crimson', -0.92, 0.88, 3.3);
    put(game, 'teal', 1.38, -0.32, 1.1);
    // Guards in front of the house (in the FGZ).
    put(game, 'teal', -4.6, 0.42, 0.7);
    put(game, 'crimson', -7.4, -0.52, 2.1);
    put(game, 'teal', -2.5, -1.05, 3.8);

    // Sliding crimson hammer rock with sweepers and a bright curved brush trail.
    const d = put(game, 'crimson', -4.3, -0.48, 0.6);
    d.vx = 2.05;
    d.vy = 0.28;
    d.turn = -1;
    d.isDelivered = true;
    d.touchedStone = false;
    game.deliveredStone = d;
    game.deliveryTeam = 'crimson';
    game.phase = 'sliding';
    game.slideElapsed = 3.4;
    game.sweeping = true;
    game.sweepersAlwaysActive = true;
    game.power = 0.38;
    game.aimAngle = 0.04;
    game.curlTurn = -1;
    game.lastThrowInfo = { team: 'crimson', power: 0.38, startTime: 0, label: 'Draw weight' };
    curvedTrail(game, -13.2, -1.05, -7.4, -1.15, d.x, d.y, 30, 120);
    curvedTrail(game, -9.8, -0.92, -5.6, -0.8, -1.4, -0.18, 20, 60);
    game.setBanner('Last rock of the end!', 'Crimson hammer rock curling into a packed house — sweep!', '#ffd34d', 999, true);
  } else if (name === 'delivery') {
    game.endNumber = 2;
    game.hammer = 'teal';
    game.nextHammer = 'teal';
    game.scores = { crimson: 2, teal: 0 };
    game.history = [{ end: 1, crimson: 2, teal: 0, hammer: 'crimson', blank: false }];
    game.thrown = { crimson: 3, teal: 3 };

    // Guards in front of house (FGZ) + house stones + earlier rocks.
    put(game, 'teal', -5.9, 0.18, 1.2);
    put(game, 'crimson', -3.7, -0.38, 0.4);
    put(game, 'teal', -2.2, 0.72, 2.4);
    put(game, 'teal', -0.24, 0.26, 3.0);
    put(game, 'crimson', 0.56, -0.42, 4.2);
    put(game, 'teal', 1.12, 0.62, 5.1);
    put(game, 'crimson', -6.8, -1.55, 2.0);

    const d = put(game, 'crimson', -5.35, -0.55, 0.8);
    d.vx = 3.3;
    d.vy = 0.24;
    d.turn = 1;
    d.isDelivered = true;
    d.touchedStone = false;
    game.deliveredStone = d;
    game.deliveryTeam = 'crimson';
    game.phase = 'sliding';
    game.slideElapsed = 2.2;
    game.sweeping = true;
    game.sweepersAlwaysActive = true;
    game.showFollowThrough = true;
    game.throwerOverride = { x: -7.5, y: -0.35 };
    game.showAimOverlay = true;
    game.power = 0.63;
    game.aimAngle = 0.04;
    game.curlTurn = 1;
    game.lastThrowInfo = { team: 'crimson', power: 0.63, startTime: 0, label: 'Normal takeout' };
    curvedTrail(game, -9.9, -0.15, -7.6, -0.82, d.x, d.y, 30, 100);
    curvedTrail(game, -8.4, 1.35, -6.6, 0.6, -4.9, 0.15, 18, 50);
    game.setBanner('Normal takeout — drivers up!', 'Thrower away clean, sweepers polishing a line to the guard', '#7ef3f2', 999, true);
  } else if (name === 'house') {
    game.endNumber = 4;
    game.hammer = 'teal';
    game.history = [
      { end: 1, crimson: 1, teal: 0, hammer: 'teal', blank: false },
      { end: 2, crimson: 0, teal: 2, hammer: 'teal', blank: false },
      { end: 3, crimson: 2, teal: 0, hammer: 'crimson', blank: false },
      { end: 4, crimson: 2, teal: 0, hammer: 'teal', blank: false },
    ];
    game.scores = { crimson: 5, teal: 2 };
    game.thrown = { crimson: 8, teal: 8 };

    // Close crowded house after a takeout.
    put(game, 'crimson', -0.1, 0.08, 0.3);   // 0.128 — shot rock
    put(game, 'crimson', -0.34, -0.3, 1.7);  // 0.45 — second counting
    put(game, 'teal', 0.62, 0.28, 2.9);      // 0.68 — opponent closest
    put(game, 'teal', -0.2, -0.88, 4.0);     // 0.90
    put(game, 'crimson', -0.66, 0.62, 0.8);  // 0.90
    put(game, 'teal', 0.98, -0.62, 1.3);     // 1.16
    put(game, 'crimson', -1.22, -0.52, 5.4); // 1.33
    put(game, 'teal', 1.42, 0.58, 2.2);      // 1.53 biting 12ft
    put(game, 'crimson', -2.4, 1.35, 0.2);   // outside house after takeout
    put(game, 'teal', -5.4, -0.3, 1.5);      // leftover guard

    const d = put(game, 'crimson', -1.05, -0.72, 0.4);
    d.inPlay = false; // takeout thrower rock slid through out of the house; trail remains
    game.deliveredStone = null;
    game.phase = 'endSummary';
    game.measureTime = 0.25;
    game.endResult = computeEndScore(game.stones);
    game.nextHammer = computeNextHammer(game.hammer, game.endResult.scoringTeam);
    curvedTrail(game, -11.8, -1.45, -5.6, -1.15, 0.65, 0.42, 32, 120);
    curvedTrail(game, -9.6, 1.6, -4.2, 1.15, 1.3, 0.72, 22, 80);
    game.setBanner('Steal of 2!', 'Crimson steals two in the house — measuring from the button', '#ffd34d', 999, true);
  } else if (name === 'final') {
    game.endNumber = 4;
    game.hammer = 'crimson';
    game.scores = { crimson: 6, teal: 4 };
    game.history = [
      { end: 1, crimson: 2, teal: 0, hammer: 'teal', blank: false },
      { end: 2, crimson: 0, teal: 2, hammer: 'teal', blank: false },
      { end: 3, crimson: 0, teal: 2, hammer: 'crimson', blank: false },
      { end: 4, crimson: 4, teal: 0, hammer: 'crimson', blank: false },
    ];
    game.nextHammer = 'teal';
    game.thrown = { crimson: 8, teal: 8 };

    // Stones remaining on the sheet around the house from the final end.
    put(game, 'crimson', -0.14, -0.06, 0.2);
    put(game, 'crimson', 0.44, -0.32, 1.9);
    put(game, 'crimson', -0.52, 0.56, 3.1);
    put(game, 'crimson', 0.72, 0.64, 4.4);
    put(game, 'teal', 0.18, 0.36, 2.5);
    put(game, 'teal', -0.86, -0.68, 5.0);
    put(game, 'teal', 1.28, -0.22, 1.2);
    put(game, 'teal', -3.2, 0.85, 0.6);
    put(game, 'crimson', -6.4, -0.42, 2.8);

    const d = put(game, 'crimson', -1.95, -0.15, 0.5);
    d.vx = 0.8;
    d.vy = 0.05;
    d.isDelivered = true;
    game.deliveredStone = d;
    game.deliveryTeam = 'crimson';
    game.sweeping = true;
    game.sweepersAlwaysActive = true;
    game.phase = 'gameOver';
    game.winner = 'crimson';
    game.endResult = computeEndScore(game.stones);
    curvedTrail(game, -12.4, -0.75, -7.0, 0.55, d.x, d.y, 32, 120);
    curvedTrail(game, -10.4, 1.8, -4.8, 1.3, 0.3, 0.4, 24, 90);
    game.setBanner('Crimson wins 6–4!', 'Championship hammer finish — what a final end!', '#ffd34d', 999, true);
  } else {
    setupTitleBackdrop(game);
    game.shotMode = null;
    game.shotFreeze = false;
  }
}

// Per-frame FX animation for shot presets: keeps the composition frozen for capture
// while bristles scrub, spray sparkles, glow rings pulse and measuring rings sweep.
export function updateShotPresetFX(game, dt) {
  game.time += dt;
  game.measureTime += dt;
  game.fx.update(dt, true);

  const d = game.deliveredStone;
  if (d && d.inPlay && (game.shotMode === 'cover' || game.shotMode === 'delivery' || game.shotMode === 'final')) {
    // Hold stone in place (velocity kept for sweeper orientation) and emit lively spray.
    if (game.rng.next() < 0.9) {
      const g = game.computeBroomGeometry(d, game.time);
      game.fx.spawnSprayWorld(g.b1.wx, g.b1.wy, 2, 2.6, Math.PI * 0.5);
      game.fx.spawnSprayWorld(g.b2.wx, g.b2.wy, 2, 2.6, -Math.PI * 0.5);
    }
  }
  void STONE_R;
  void TEAM_INFO;
  void WEIGHT_PRESETS;
  void distanceToButton;
}
