// Championship Broadcast — deterministic showcase compositions.
// ?shot=cover | aim | impact | house | final
//
// Stone positions remain frozen. Cover retains animated sweeping,
// house retains measuring animation, and aim/impact hold exact poses.

import {
  STONE_R, RELEASE_X, toScreenX, toScreenY,
} from './config.js';
import { createStone } from './physics.js';
import { computeEndScore, computeNextHammer } from './rules.js';

const C = 'crimson';
const T = 'teal';
const GOLD = '#ffd34d';
const STEP = 1 / 60;

function put(game, team, x, y, angle = x * 3 + y) {
  const s = createStone({
    id: game.stones.length + 1,
    team, x, y, turn: 1,
  });

  Object.assign(s, { angle, vx: 0, vy: 0 });
  game.stones.push(s);
  return s;
}

function place(game, rows) {
  for (const row of rows) put(game, ...row);
}

function streak(game, x1, y1, x2, y2, width) {
  game.fx.addBrushStreak(
    toScreenX(x1), toScreenY(y1),
    toScreenX(x2), toScreenY(y2),
    width, 1000, true,
  );
}

function curvedTrail(game, sx, sy, cx, cy, ex, ey, width = 28, steps = 90) {
  let px = sx;
  let py = sy;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * sx + 2 * u * t * cx + t * t * ex;
    const y = u * u * sy + 2 * u * t * cy + t * t * ey;

    streak(game, px, py, x, y, width);
    px = x;
    py = y;
  }
}

// Signed end scores: positive = Crimson, negative = Teal.
// Derive the scoreboard and hammer progression from the same history.
function scoreboard(game, results, firstHammer = C, complete = false) {
  let hammer = firstHammer;

  game.history = [];
  game.scores = { crimson: 0, teal: 0 };

  results.forEach((points, i) => {
    const crimson = Math.max(0, points);
    const teal = Math.max(0, -points);

    game.history.push({
      end: i + 1, crimson, teal, hammer, blank: points === 0,
    });

    game.scores.crimson += crimson;
    game.scores.teal += teal;

    if (points !== 0) {
      hammer = computeNextHammer(hammer, points > 0 ? C : T);
    }
  });

  game.endNumber = results.length + (complete ? 0 : 1);
  game.hammer = complete
    ? game.history[game.history.length - 1].hammer
    : hammer;
  game.nextHammer = hammer;
}

function delivered(game, x, y, vx, vy, power, label, turn = 1) {
  const d = put(game, C, x, y, 0.6);

  Object.assign(d, {
    vx, vy, turn,
    isDelivered: true,
    touchedStone: false,
  });

  Object.assign(game, {
    deliveredStone: d,
    deliveryTeam: C,
    phase: 'sliding',
    power,
    curlTurn: turn,
    lastThrowInfo: { team: C, power, startTime: 0, label },
  });

  return d;
}

function banner(game, title, subtitle = '') {
  game.setBanner(title, subtitle, GOLD, 999, true);
}

function broomSpray(game) {
  const b = game.computeBroomGeometry(game.deliveredStone, game.time);

  game.fx.spawnSprayWorld(b.b1.wx, b.b1.wy, 2, 2.6, Math.PI / 2);
  game.fx.spawnSprayWorld(b.b2.wx, b.b2.wy, 2, 2.6, -Math.PI / 2);
}

export function setupTitleBackdrop(game) {
  game.stones = [];
  game.fx.clearAll();

  place(game, [
    [C, -0.10,  0.10],
    [T,  0.46, -0.34],
    [C, -0.50, -0.57],
    [T, -0.61,  0.69],
    [C,  0.77,  0.47],
    [T,  1.06, -0.88],
    [C, -1.24,  0.18],
    [T, -3.80,  0.20],
    [T, -6.60, -0.35],
  ]);

  curvedTrail(game, -12.8, -0.8, -6.0, -1.6, -0.2, 0.1, 28, 110);

  Object.assign(game, {
    endNumber: 1,
    matchEnds: game.config.ends,
    hammer: C,
    nextHammer: C,
    scores: { crimson: 0, teal: 0 },
    history: [],
    thrown: { crimson: 0, teal: 0 },
    deliveredStone: null,
    shotMode: null,
    shotFreeze: false,
    phase: 'title',
  });
}

// 01 — LAST ROCK
// Crimson already lies one. A draw into the open upper pocket
// beats the closest Teal stone and scores the second point.
function cover(game) {
  scoreboard(game, [1, -2]);

  Object.assign(game, {
    thrown: { crimson: 7, teal: 8 },
    stonesDeliveredBefore: 15,
    slideElapsed: 3.4,
    sweeping: true,
    sweepersAlwaysActive: true,
    aimAngle: -0.12,
  });

  place(game, [
    // Crimson owns the button. Open upper-left pocket for two.
    [C,  0.08,  0.14, 0.4],
    [T,  1.10, -0.39, 1.8],
    [T, -0.80,  0.94, 2.6],
    [C,  0.85,  0.90, 0.9],
    [C,  0.40, -1.44, 5.2],
    [C, -1.32,  0.25, 3.3],
    [T,  1.40,  0.34, 1.1],
    [C, -0.04,  1.47, 2.2],

    [T, -4.85,  0.64, 0.7],
    [C, -7.50, -1.80, 2.1],
    [T, -2.65, -1.87, 3.8],
  ]);

  const d = delivered(
    game, -4.30, -0.80, 1.30, 0.08, 0.393, 'Draw weight',
  );

  // The main polished lane ends at the moving hammer rock.
  curvedTrail(game, RELEASE_X, 0, -7.15, -1.00, d.x, d.y, 15, 76);

  // Populate the spray before the first captured frame.
  for (let i = 0; i < 6; i++) {
    broomSpray(game);
    game.fx.update(STEP, true);
  }

  banner(game, 'LAST ROCK', 'Draw for two');
}

// 02 — DRAW BEHIND THE GUARD
// No delivered stone, no sweep marks, no simulated delivery.
// The renderer receives a real aim state and owns the guide/ghost.
function aim(game) {
  scoreboard(game, [1]);

  Object.assign(game, {
    phase: 'aim',
    deliveryTeam: C,
    thrown: { crimson: 3, teal: 3 },
    stonesDeliveredBefore: 6,
    showAimOverlay: true,
    power: 0.421,
    aimAngle: 0,
    curlTurn: 1,
  });

  // Probe the unobstructed guide when it exposes world-space points.
  // Compensate for the actual curl handedness and displacement.
  // The nominal angle is also usable without a readable guide result.
  const guide = typeof game.trajectory === 'function'
    ? game.trajectory()
    : game.trajectory;

  const path = guide?.points ?? guide?.path ?? guide;
  const tip = guide?.stop ?? path?.[path.length - 1];

  let angle = -0.065;

  if (
    Number.isFinite(tip?.x) &&
    Number.isFinite(tip?.y) &&
    Math.abs(tip.x) < 1.2 &&
    Math.abs(tip.y) < 2
  ) {
    // Break toward positive world Y, passing above the guard.
    game.curlTurn = tip.y < 0 ? -1 : 1;
    angle = -Math.atan2(Math.abs(tip.y) + 0.10, tip.x - RELEASE_X);
  }

  game.aimAngle = Math.max(-0.14, Math.min(-0.065, angle));

  // Bring the guard close to the actual curling lane, without
  // obstructing the simulated stone.
  const gx = -4.55;
  let gy = 0.45;
  const preview = typeof game.trajectory === 'function'
    ? game.trajectory()
    : game.trajectory;
  const pts = preview?.points ?? preview?.path ?? preview;

  if (Array.isArray(pts)) {
    const near = pts.filter(p =>
      Number.isFinite(p?.y) && Math.abs(p.x - gx) < 0.80
    );

    if (near.some(p => Math.abs(p.x - gx) < 0.15)) {
      gy = Math.min(gy,
        Math.max(...near.map(p => p.y)) + 2 * STONE_R + 0.07);
    }
  }

  place(game, [
    // Centre-line guard: screens the destination, not the curling lane.
    [T, gx, gy, 1.2],

    // Clear button and upper approach for the predicted ghost.
    [T,  1.05,  0.63, 2.9],
    [T, -0.95,  1.01, 4.2],
    [C, -1.30, -1.35, 0.4],

    // Wide guards frame the tactical situation.
    [C, -7.20,  1.31, 2.0],
    [C, -3.12, -1.64, 5.1],
  ]);

  banner(game, 'DRAW TO THE BUTTON');
}

// 03 — TAKEOUT
// Glancing hit, frozen after the two rocks have visibly separated.
// Incoming velocity (2.96, 0), collision normal (0.8, -0.6).
function impact(game) {
  scoreboard(game, [1, -2]);

  Object.assign(game, {
    thrown: { crimson: 5, teal: 6 },
    stonesDeliveredBefore: 11,
    slideElapsed: 3.50,
    aimAngle: -0.018,
    sweeping: false,
    sweepersAlwaysActive: false,
  });

  // Keep the collision silhouette clear.
  place(game, [
    [C, -1.24, -1.24, 4.2],
    [T, -3.40,  1.32, 2.0],
    [C, -6.37, -1.15, 4.8],
  ]);

  const tx = 0.03;
  const ty = -0.27;
  const sx = tx - 2 * STONE_R * 0.80;
  const sy = ty + 2 * STONE_R * 0.60;

  // Teal exits upper-right; Crimson rolls lower-right.
  const target = put(game, T, 1.38, -1.28, 4.6);

  Object.assign(target, {
    vx: 1.64,
    vy: -1.23,
    touchedStone: true,
  });

  const d = delivered(
    game, sx + 0.90, sy + 0.99,
    1.09, 1.20, 0.67, 'Normal takeout',
  );

  d.touchedStone = true;

  // Incoming stem and two distinct outgoing branches.
  curvedTrail(game, -2.70, sy, -1.60, sy,
    sx, sy, 10, 22);
  curvedTrail(game, sx, sy, sx + 0.45, sy + 0.495,
    d.x, d.y, 16, 18);
  curvedTrail(game, tx, ty, 0.705, -0.775,
    target.x, target.y, 16, 20);

  const fx = (sx + tx) / 2;
  const fy = (sy + ty) / 2;

  game.fx.spawnSprayWorld(fx, fy, 9, 2.8, -0.65);
  game.fx.spawnSprayWorld(fx, fy, 8, 2.4, 1.05);

  for (let i = 0; i < 7; i++) game.fx.update(STEP, true);

  banner(game, 'TAKEOUT', 'Hit & roll');
}

// 04 — STEAL OF 2
// The same legal house geometry also supports the optional final preset.
function house(game, final = false) {
  if (final) {
    scoreboard(game, [2, -2, -2, 4], T, true);
  } else {
    scoreboard(game, [1, -2, 2, 2], C, true);
  }

  place(game, [
    [C,             -0.20,  0.12, 0.3], // 0.233
    [C,              0.28, -0.47, 1.7], // 0.547
    [final ? C : T,  0.57,  0.42, 2.9], // 0.708
    [final ? C : T, -0.47, -0.73, 4.0], // 0.868
    [T,             -0.51,  0.91, 0.8], // 1.043
    [T,              1.12, -0.35, 1.3], // 1.173
    [C,             -1.24, -0.24, 5.4], // 1.263
    [T,              1.18,  1.04, 2.2], // 1.573
    [C,             -2.65,  1.25, 0.2],
    [T,             -5.45, -0.45, 1.5],
  ]);

  Object.assign(game, {
    thrown: { crimson: 8, teal: 8 },
    stonesDeliveredBefore: 16,
    phase: final ? 'gameOver' : 'endSummary',
    measureTime: 0.25,
    winner: C,
    deliveryTeam: game.hammer,
  });

  // Let the real rules engine supply counting stones and scoring data.
  // The existing renderer can highlight them without fabricated IDs.
  game.endResult = computeEndScore(game.stones);
  game.nextHammer = computeNextHammer(
    game.hammer, game.endResult.scoringTeam,
  );

  if (final) {
    banner(game, 'CRIMSON WINS', '6–4');
  } else {
    banner(game, 'STEAL OF 2');
  }
}

export function applyShotPreset(game, name) {
  if (!['cover', 'aim', 'impact', 'house', 'final'].includes(name)) {
    setupTitleBackdrop(game);
    return;
  }

  game.fx.clearAll();
  game.config.ends = 4;
  game.config.difficulty = ['house', 'final'].includes(name)
    ? 'Championship'
    : 'League';

  Object.assign(game, {
    shotMode: name,
    shotFreeze: true,
    paused: false,
    showHelp: false,
    matchEnds: 4,
    stones: [],
    history: [],
    time: 0,
    measureTime: 0,
    slideElapsed: 0,
    endResult: null,
    winner: null,
    deliveredStone: null,
    deliveryTeam: C,
    lastThrowInfo: null,
    preDeliverySnapshot: [],
    aiShot: null,
    sweeping: false,
    aiSweeping: false,
    sweepersAlwaysActive: false,
    showFollowThrough: false,
    showAimOverlay: false,
    throwerOverride: null,
    fastForward: false,
    power: 0,
    aimAngle: 0,
    curlTurn: 1,
    shotFXAccumulator: 0,
  });

  switch (name) {
    case 'cover':  cover(game); break;
    case 'aim':    aim(game); break;
    case 'impact': impact(game); break;
    case 'house':  house(game); break;
    case 'final':  house(game, true); break;
  }
}

// Never advance gameplay physics during showcase capture.
// Fixed FX ticks keep seeded particle emission independent of frame rate.
export function updateShotPresetFX(game, dt) {
  const mode = game.shotMode;

  // Preserve the guide pose and the prewarmed collision burst.
  if (mode === 'aim' || mode === 'impact') return;

  game.shotFXAccumulator += dt;

  while (game.shotFXAccumulator >= STEP) {
    game.shotFXAccumulator -= STEP;
    game.time += STEP;

    if (mode === 'cover') {
      game.fx.update(STEP, true);

      if (game.rng.next() < 0.9) broomSpray(game);
    } else if (mode === 'house' || mode === 'final') {
      game.measureTime += STEP;
    }
  }
}
