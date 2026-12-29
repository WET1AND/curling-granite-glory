// AI opponent: reads the house and guards, picks a tactical shot (draw, guard,
// freeze, takeout, peel or hit-and-roll), solves aim angle to compensate for curl,
// applies difficulty-scaled error, and decides when to sweep a light stone.

import {
  DIFFICULTIES, RELEASE_X, PHYSICS, POWER_MAP, STONE_R, HOUSE_R, HOG_X, FGZ_COUNT,
} from './config.js';
import { predictStonePath, stoneSpeed } from './physics.js';
import { distanceToButton, isBitingHouse, isInFreeGuardZone, otherTeam } from './rules.js';

export const AI_SHOT_LABELS = {
  draw: 'Draw to the button',
  guard: 'Centre-line guard',
  freeze: 'Freeze to shot rock',
  takeout: 'Takeout',
  peel: 'Peel takeout',
  'hit-and-roll': 'Hit and roll',
};

const CARRY_A = PHYSICS.frictionDecel;
const CARRY_B = PHYSICS.linearDrag;
function carryForSpeed(v) {
  if (v <= 0) return 0;
  return v / CARRY_B - (CARRY_A / (CARRY_B * CARRY_B)) * Math.log(1 + (CARRY_B * v) / CARRY_A);
}
function speedForPower(power) {
  return Math.sqrt(2 * CARRY_A * (POWER_MAP.baseD + POWER_MAP.spanD * power * power));
}
// Inverts the exact slide distance (including viscous drag) to a meter power.
function powerForCarryDistance(dist) {
  const target = Math.max(0, dist);
  let lo = 0;
  let hi = Math.max(0.2, Math.sqrt(2 * CARRY_A * target) * 1.5 + 0.2);
  while (carryForSpeed(hi) < target) hi *= 1.5;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (carryForSpeed(mid) < target) lo = mid; else hi = mid;
  }
  const v = (lo + hi) / 2;
  const p = Math.sqrt(Math.max(0, (v * v / (2 * CARRY_A) - POWER_MAP.baseD) / POWER_MAP.spanD));
  return Math.max(0.04, Math.min(1, p));
}

// Finds initial launch angle so a stone finishes with lateral coordinate close to targetY.
// Non-contact shots solve on the free path so obstacles cannot fake a solution.
function solveCurlAngle(stones, sx, sy, targetX, targetY, turn, power, avoidObstacles = false) {
  const speed = speedForPower(power);
  const dist = Math.hypot(targetX - sx, targetY - sy);
  const obstacles = avoidObstacles ? [] : stones;
  let angle = Math.atan2(targetY - sy, targetX - sx);
  for (let iter = 0; iter < 4; iter++) {
    const res = predictStonePath(obstacles, sx, sy, angle, speed, turn, false);
    const missY = targetY - res.endY;
    if (Math.abs(missY) < 0.02) break;
    angle += (missY / Math.max(4, dist)) * 1.15;
  }
  return angle;
}

// Checks if a clear straight lane exists from release to a target stone (for hits).
function hasClearLane(stones, sx, sy, tx, ty, ignoreId) {
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.hypot(dx, dy);
  for (const s of stones) {
    if (!s.inPlay || s.id === ignoreId) continue;
    const t = ((s.x - sx) * dx + (s.y - sy) * dy) / (len * len);
    if (t <= 0.04 || t >= 0.96) continue;
    const px = sx + t * dx;
    const py = sy + t * dy;
    if (Math.hypot(s.x - px, s.y - py) < STONE_R * 2.5) return false;
  }
  return true;
}

export function analyzeSituation(stones, aiTeam) {
  const opp = otherTeam(aiTeam);
  const live = stones.filter((s) => s.inPlay);
  const oppStones = live.filter((s) => s.team === opp);
  const myStones = live.filter((s) => s.team === aiTeam);

  const oppInHouse = oppStones.filter(isBitingHouse).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const myInHouse = myStones.filter(isBitingHouse).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const oppGuards = oppStones.filter(isInFreeGuardZone).sort((a, b) => b.x - a.x);
  const myGuards = myStones.filter(isInFreeGuardZone);

  return {
    oppShotRock: oppInHouse[0] || null,
    myShotRock: myInHouse[0] || null,
    oppInHouseCount: oppInHouse.length,
    myInHouseCount: myInHouse.length,
    oppGuards,
    myGuards,
  };
}

export function chooseAIShot(context, difficultyKey, rng) {
  const { stones, aiTeam, hammer, stonesThrownThisEnd, totalStones, scores, endNumber, totalEnds } = context;
  const diff = DIFFICULTIES[difficultyKey] || DIFFICULTIES.League;
  const sit = analyzeSituation(stones, aiTeam);
  const isHammer = hammer === aiTeam;
  const lastRock = stonesThrownThisEnd >= totalStones - 1;
  const fgzActive = stonesThrownThisEnd < FGZ_COUNT;
  const fgzGuarded = fgzActive && sit.oppGuards.length > 0;
  const diffScore = (scores[aiTeam] || 0) - (scores[otherTeam(aiTeam)] || 0);
  const startY = 0;

  let type = 'draw';
  let targetX = 0;
  let targetY = 0;
  let desiredPower = powerForCarryDistance(10.55); // calibrated draw to the tee
  let turn = rng.next() < 0.5 ? 1 : -1;

  const hitPowerForArrival = (stoneX, stoneY, arrivalSpeed) => {
    const distToTarget = Math.hypot(stoneX - RELEASE_X, stoneY - startY);
    const extraCarry = carryForSpeed(arrivalSpeed);
    return powerForCarryDistance(distToTarget + extraCarry);
  };

  const roll = rng.next();

  if (lastRock && sit.oppShotRock) {
    // Last stone: take out opponent shot rock unless ours is already counting well.
    const lane = hasClearLane(stones, RELEASE_X, startY, sit.oppShotRock.x, sit.oppShotRock.y, sit.oppShotRock.id);
    if (lane || roll < diff.smartPick) {
      type = 'takeout';
      targetX = sit.oppShotRock.x;
      targetY = sit.oppShotRock.y;
      desiredPower = hitPowerForArrival(targetX, targetY, 3.0);
    } else {
      type = 'draw';
      targetX = -0.4;
      targetY = rng.float(-0.7, 0.7);
      desiredPower = powerForCarryDistance(Math.hypot(targetX - RELEASE_X, targetY - startY) + 0.05);
    }
  } else if (!fgzGuarded && sit.oppShotRock && roll < (isHammer ? 0.56 : (stonesThrownThisEnd < 5 ? 0.2 : 0.44)) * (0.5 + 0.5 * diff.smartPick)) {
    // Opponent rock in/near house: mostly take it out, sometimes hit-and-roll.
    const target = sit.oppShotRock;
    const lane = hasClearLane(stones, RELEASE_X, startY, target.x, target.y, target.id);
    if (lane || roll < 0.5 * diff.smartPick) {
      const canRoll = Math.abs(target.y) > 0.35 && Math.abs(target.y) < HOUSE_R * 1.2 && target.x > -1.2;
      if (canRoll && rng.next() < 0.32) {
        type = 'hit-and-roll';
        // Aim slightly off-centre so striker deflects toward the house centre.
        const side = target.y > 0 ? 1 : -1;
        targetY = target.y + side * (STONE_R * 0.85);
        targetX = target.x;
        desiredPower = hitPowerForArrival(targetX, targetY, 2.6);
      } else {
        type = 'takeout';
        targetX = target.x;
        targetY = target.y;
        desiredPower = hitPowerForArrival(targetX, targetY, 2.9);
      }
      // Attack from the side of the centre line that gives an open lane.
      turn = target.y >= 0 ? -1 : 1;
    }
  }

  if (type === 'draw') {
    // Strategy by hammer and end situation.
    if (!isHammer && (stonesThrownThisEnd < 4 || sit.myGuards.length < 2) && rng.next() < 0.55) {
      // Non-hammer team opens with guards or corner guards in the FGZ.
      type = 'guard';
      targetX = rng.float(HOG_X + 2.2, -3.2);
      targetY = rng.next() < 0.65 ? rng.float(-0.28, 0.28) : rng.float(-1.2, 1.2);
      turn = targetY >= 0 ? 1 : -1; // curl gently toward guard line
      desiredPower = powerForCarryDistance(Math.hypot(targetX - RELEASE_X, targetY - startY) + 0.05);
    } else if (sit.oppShotRock && rng.next() < 0.3 * diff.smartPick && hasClearLane(stones, RELEASE_X, startY, sit.oppShotRock.x, sit.oppShotRock.y, sit.oppShotRock.id)) {
      // Freeze close in front of opponent's shot rock.
      type = 'freeze';
      targetX = sit.oppShotRock.x - STONE_R * 2.1;
      targetY = sit.oppShotRock.y;
      const carry = Math.hypot(targetX - RELEASE_X, targetY - startY);
      desiredPower = powerForCarryDistance(carry + 0.05);
    } else if (!fgzGuarded && !isHammer && sit.oppGuards.length >= 1 && sit.myGuards.length === 0 && rng.next() < 0.5) {
      // Peel a loose opponent guard when we don't want it sitting there.
      type = 'peel';
      const g = sit.oppGuards[0];
      targetX = g.x;
      targetY = g.y;
      desiredPower = hitPowerForArrival(targetX, targetY, 4.3);
      turn = targetY >= 0 ? 1 : -1;
    } else {
      // Draw into the house: button or a quiet spot on the four-foot.
      const spotRoll = rng.next();
      if (spotRoll < 0.55) {
        targetX = rng.float(-0.35, 0.35);
        targetY = rng.float(-0.35, 0.35);
      } else {
        const a = rng.float(0, Math.PI * 2);
        const rr = rng.float(0.45, 0.95);
        targetX = Math.cos(a) * rr;
        targetY = Math.sin(a) * rr;
      }
      const carry = Math.hypot(targetX - RELEASE_X, targetY - startY);
      desiredPower = powerForCarryDistance(carry + 0.05);
      turn = targetY >= 0 ? -1 : 1; // curl inward toward the target from outside
      if (Math.abs(targetY) < 0.15) turn = rng.next() < 0.5 ? 1 : -1;
    }
  }

  // Curl-compensated aim angle. Draws, guards and freezes must not clip a rock.
  const contact = type === 'takeout' || type === 'peel' || type === 'hit-and-roll';
  let angle = solveCurlAngle(stones, RELEASE_X, startY, targetX, targetY, turn, desiredPower, !contact);
  const blocked = (a, p, t) => !!predictStonePath(stones, RELEASE_X, startY, a, speedForPower(p), t, false).collided;
  if (!contact && blocked(angle, desiredPower, turn)) {
    const altAngle = solveCurlAngle(stones, RELEASE_X, startY, targetX, targetY, -turn, desiredPower, true);
    if (!blocked(altAngle, desiredPower, -turn)) {
      turn = -turn;
      angle = altAngle;
    } else {
      const guardSpots = [[-8.2, 0], [-8.2, 1.4], [-8.2, -1.4], [-8.2, 2.2], [-8.2, -2.2], [-6.5, 0], [-5.5, 0.9], [-5.5, -0.9], [-4, 1], [-4, -1]];
      const houseSpots = [[0, 0], [-0.25, 0.45], [-0.25, -0.45], [0.45, 0], [-0.5, 0.2], [-0.5, -0.2], [0.25, 0.6], [0.25, -0.6]];
      const spots = type === 'guard' ? guardSpots.concat(houseSpots) : houseSpots.concat(guardSpots);
      for (const [tx, ty] of spots) {
        const p = powerForCarryDistance(Math.hypot(tx - RELEASE_X, ty - startY) + 0.05);
        let found = false;
        for (const t of [turn, -turn]) {
          const a = solveCurlAngle(stones, RELEASE_X, startY, tx, ty, t, p, true);
          if (!blocked(a, p, t)) {
            targetX = tx; targetY = ty; desiredPower = p; turn = t; angle = a;
            type = tx < -3.5 ? 'guard' : 'draw';
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
  }
  const solvedAngle = angle;

  // Difficulty-scaled execution error (Championship is tight; Club sprays shots).
  const aimSigma = diff.aimSigma * (type === 'peel' || type === 'takeout' ? 0.85 : 1);
  angle += rng.normal(aimSigma);
  const powerErr = rng.normal(diff.powerSigma);
  let power = Math.max(0.03, Math.min(1, desiredPower + powerErr));
  if (fgzActive && !contact && blocked(angle, power, turn)) {
    angle = solvedAngle;
    power = desiredPower;
  }

  // Decide up front whether this AI curler will chase sweeping on light draws.
  // First-five-stone draws stay unswept so they cannot drift into a protected guard.
  const sweepSkill = fgzActive && !contact ? 0 : diff.sweepSkill;
  const sweepEnthusiasm = rng.next() < sweepSkill;

  return {
    type,
    label: AI_SHOT_LABELS[type] || 'Draw',
    angle,
    power,
    turn,
    target: { x: targetX, y: targetY },
    startY,
    sweepEnthusiasm,
    sweepSkill,
    contextInfo: { endNumber, diffScore },
  };
}

// Continuous decision while an AI stone slides: sweep when running light of the
// intended target and still moving well enough to benefit.
export function updateAISweeping(stone, shot, sweepingNow, rng) {
  if (!shot || !stone || stoneSpeed(stone) < 0.35) return false;
  const distToTarget = Math.hypot(shot.target.x - stone.x, shot.target.y - stone.y);
  const remainingCarry = carryForSpeed(stoneSpeed(stone));
  const isLight = remainingCarry < distToTarget - 0.3;
  const heavyDrawsOnly = shot.type === 'draw' || shot.type === 'freeze' || shot.type === 'guard';
  if (!isLight && !(heavyDrawsOnly && remainingCarry < distToTarget - 0.05)) return false;
  // Once sweeping, keep sweeping; otherwise commit based on sweep enthusiasm.
  return sweepingNow || shot.sweepEnthusiasm || rng.next() < 0.02 * shot.sweepSkill;
}
