// Sliding stone physics and equal-mass collisions.
// Coordinates are world units (see config.js); velocities in units/s.
// All motion uses a semi-implicit Euler step; game loop calls with fixed dt.

import { PHYSICS, STONE_R } from './config.js';

export function createStone({ id, team, x, y, vx = 0, vy = 0, turn = 1, spin = null }) {
  return {
    id,
    team,
    x,
    y,
    vx,
    vy,
    angle: (id * 1.7) % (Math.PI * 2),
    spin: spin === null ? turn * 2.3 : spin,
    turn,                 // +1 curls toward +y (in-turn arc on default line), -1 toward -y
    active: true,         // sliding on the ice
    inPlay: true,         // still in play (false once removed / out of bounds)
    isDelivered: false,   // currently delivered stone of this end
    touchedStone: false,  // set true after any collision (exempts hog-line removal)
    outReason: null,
  };
}

export function stoneSpeed(s) {
  return Math.hypot(s.vx, s.vy);
}

// Advances a single stone's velocity and position for dt, ignoring collisions.
export function integrateStone(s, dt, sweeping = false) {
  const speed = stoneSpeed(s);
  if (speed <= 0) return;

  const decel = PHYSICS.frictionDecel * (sweeping ? PHYSICS.sweepFrictionMult : 1);
  const drag = PHYSICS.linearDrag * speed;
  const nextSpeed = Math.max(0, speed - (decel + drag) * dt);

  // Curl: lateral acceleration perpendicular to travel that grows as speed drops.
  const speedRatio = Math.min(1, speed / PHYSICS.curlSpeedRef);
  const curlFactor = (1 - speedRatio) ** 1.25 * (sweeping ? PHYSICS.sweepCurlMult : 1);
  const latAccel = s.turn * PHYSICS.curlAccel * curlFactor;
  const nx = -s.vy / speed;
  const ny = s.vx / speed;

  s.vx += nx * latAccel * dt;
  s.vy += ny * latAccel * dt;

  // Scale back along direction of travel to apply friction deceleration.
  const afterLat = Math.hypot(s.vx, s.vy);
  if (afterLat > 1e-8) {
    const scale = nextSpeed / afterLat;
    s.vx *= scale;
    s.vy *= scale;
  }
  if (nextSpeed < PHYSICS.stopSpeed) {
    s.vx = 0;
    s.vy = 0;
  }

  s.x += s.vx * dt;
  s.y += s.vy * dt;

  // Stone body rotates slowly with the handle turn, decaying as it slows.
  const spinRatio = Math.min(1, nextSpeed / 2.5);
  s.angle += s.spin * (0.25 + 0.75 * spinRatio) * dt;
}

// Resolves equal-mass pairwise collisions with restitution and overlap separation.
// Returns impact events for sound, ice spray and camera shake.
export function resolveCollisions(stones) {
  const events = [];
  const live = stones.filter((s) => s.inPlay);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i];
      const b = live[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = STONE_R * 2;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist) continue;

      const d = Math.sqrt(d2);
      const nx = d > 1e-9 ? dx / d : 1;
      const ny = d > 1e-9 ? dy / d : 0;
      const overlap = minDist - d;
      a.x -= nx * overlap * 0.5;
      a.y -= ny * overlap * 0.5;
      b.x += nx * overlap * 0.5;
      b.y += ny * overlap * 0.5;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue;

      const e = PHYSICS.restitution;
      const impulse = (-(1 + e) * vn) / 2; // equal masses: m = 1
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;

      a.touchedStone = true;
      b.touchedStone = true;
      a.spin *= 0.6;
      b.spin = (b.spin || 0) + a.turn * 0.5;
      events.push({
        x: a.x + nx * STONE_R,
        y: a.y + ny * STONE_R,
        nx,
        ny,
        impact: -vn,
        teams: [a.team, b.team],
      });
    }
  }
  return events;
}

// Steps all in-play stones forward; sweepingIds is a Set of stone ids being swept.
export function stepPhysics(stones, dt, sweepingIds = new Set()) {
  for (const s of stones) {
    if (s.inPlay) integrateStone(s, dt, sweepingIds.has(s.id));
  }
  return resolveCollisions(stones);
}

export function areStonesMoving(stones) {
  for (const s of stones) {
    if (s.inPlay && stoneSpeed(s) > 0) return true;
  }
  return false;
}

// Read-only first contact during a preview substep. Use the same strict
// overlap test as resolveCollisions, then clip the segment to contact.
export function firstPathContact(x, y, next, stones) {
  const dx = next.x - x;
  const dy = next.y - y;
  const len2 = dx * dx + dy * dy;
  const r2 = (STONE_R * 2) ** 2;
  let first = Infinity;
  for (const s of stones) {
    if (!s.inPlay) continue;
    const ox = s.x - x, oy = s.y - y;
    const c = ox * ox + oy * oy - r2;
    if (c < 0) return { x, y };
    if ((s.x - next.x) ** 2 + (s.y - next.y) ** 2 >= r2) continue;
    const dot = ox * dx + oy * dy;
    const disc = Math.max(0, dot * dot - len2 * c);
    const t = len2 > 0 ? (dot - Math.sqrt(disc)) / len2 : 0;
    first = Math.min(first, Math.max(0, t));
  }
  return first === Infinity ? null : { x: x + dx * first, y: y + dy * first };
}

// Predicts the path of a lone stone (stopping early if it contacts an existing stone)
// using the exact same integrator as live play. Used for the dotted aim preview.
export function predictStonePath(stones, startX, startY, angle, speed, turn, sweeping = false) {
  const ghost = createStone({ id: 0, team: 'crimson', x: startX, y: startY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, turn });
  const points = [{ x: ghost.x, y: ghost.y }];
  const obstacles = stones.filter((s) => s.inPlay);
  const dt = 1 / 60;
  let collided = null;
  for (let step = 0; step < 60 * 30; step++) {
    integrateStone(ghost, dt, sweeping);
    if (step % 5 === 0) points.push({ x: ghost.x, y: ghost.y });
    if (stoneSpeed(ghost) <= 0) break;
    for (const o of obstacles) {
      if (Math.hypot(ghost.x - o.x, ghost.y - o.y) < STONE_R * 2) {
        collided = o;
        points.push({ x: ghost.x, y: ghost.y });
        step = 999999;
        break;
      }
    }
  }
  return { points, endX: ghost.x, endY: ghost.y, collided };
}
