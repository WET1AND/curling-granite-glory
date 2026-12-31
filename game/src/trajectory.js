// Read-only, unswept aiming guide. All coordinates are world coordinates.
// Output: { points: [{ x, y }], ghost: { x, y } | null, stop: string }.

import { RELEASE_X, releaseSpeedForPower } from './config.js';
import { createStone, integrateStone, stoneSpeed, firstPathContact } from './physics.js';
import { markImmediateOutOfBounds, applyHogLineRule } from './rules.js';

// Normal play: 60 fixed updates/sec, two physics substeps per update.
const DT = 1 / 120;
const MAX_STEPS = 120 * 30;
const SAMPLE_EVERY = 8;

export function predictTrajectory(stones, angle, power, turn) {
  const speed = releaseSpeedForPower(power);
  const stone = createStone({
    id: 0,
    team: 'crimson',
    x: RELEASE_X,
    y: 0,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    turn,
    spin: turn * (power < 0.5 ? 2.6 : 1.7),
  });
  stone.isDelivered = true;

  // Only this private stone is passed to mutating physics/rule functions.
  const isolated = [stone];
  const points = [Object.freeze({ x: stone.x, y: stone.y })];

  function append(x, y) {
    const last = points[points.length - 1];
    if (last.x !== x || last.y !== y) {
      points.push(Object.freeze({ x, y }));
    }
  }

  function finish(stop, endpoint = stone) {
    append(endpoint.x, endpoint.y);
    return Object.freeze({
      points: Object.freeze(points),
      ghost: stop === 'rest' ? points[points.length - 1] : null,
      stop,
    });
  }

  for (let step = 1; step <= MAX_STEPS; step++) {
    const x = stone.x;
    const y = stone.y;
    integrateStone(stone, DT, false);

    // Match live ordering: integration, collision, immediate removal.
    // Never resolve an impact or simulate any post-impact motion.
    const contact = firstPathContact(x, y, stone, stones);
    if (contact) return finish('collision', contact);

    markImmediateOutOfBounds(isolated);
    if (!stone.inPlay) return finish('out');

    if (stoneSpeed(stone) === 0) {
      if (applyHogLineRule(isolated, stone) || !stone.inPlay) {
        return finish('hog');
      }
      return finish('rest');
    }

    if (step % SAMPLE_EVERY === 0) append(stone.x, stone.y);
  }

  // A safety cutoff must never produce a false resting ghost.
  return finish('limit');
}

// Retain only numeric inputs and detached obstacle positions.
// Unchanged reads perform no integration or new allocations.
export function cachedTrajectory(stones, angle, power, turn, cache) {
  power = Math.max(0.02, Math.min(1, power));

  if (cache && cache.angle === angle && cache.power === power &&
      cache.turn === turn && cache.layout.length === stones.length) {
    let unchanged = true;
    for (let i = 0; i < stones.length; i++) {
      const a = cache.layout[i];
      const b = stones[i];
      if (a.inPlay !== b.inPlay || a.x !== b.x || a.y !== b.y) {
        unchanged = false;
        break;
      }
    }
    if (unchanged) return cache;
  }

  const layout = stones.map(({ x, y, inPlay }) => ({ x, y, inPlay }));
  return {
    angle,
    power,
    turn,
    layout,
    guide: predictTrajectory(layout, angle, power, turn),
  };
}
