// Curling rules: house membership, out-of-play bounds, far hog line rule,
// free guard zone (FGZ) penalty with full snapshot restoration, scoring and hammer.

import {
  STONE_R, HOUSE_R, HOG_X, TEE_X, BACK_LINE_X, SHEET_HALF_WIDTH, FGZ_COUNT, FGZ_X_MIN, FGZ_X_MAX,
} from './config.js';

export function distanceToButton(s) {
  return Math.hypot(s.x, s.y);
}

// A stone is in the house if any part of it touches the 12-foot ring.
export function isBitingHouse(s) {
  return distanceToButton(s) - STONE_R <= HOUSE_R;
}

// Free guard zone: between far hog line and tee line, outside the house.
// Stone's trailing edge must have fully cleared the hog line and its leading edge
// must not cross the tee line, and it must not touch the house.
export function isInFreeGuardZone(s) {
  if (!s.inPlay) return false;
  if (!isBitingHouse(s) && s.x + STONE_R <= TEE_X) {
    return s.x - STONE_R > HOG_X && s.x < FGZ_X_MAX && s.x > FGZ_X_MIN;
  }
  return false;
}

export function isOutOfBounds(s) {
  if (Math.abs(s.y) + STONE_R > SHEET_HALF_WIDTH) return 'side';
  if (s.x + STONE_R > BACK_LINE_X) return 'back';
  return null;
}

// Called continuously while stones slide so stones leave play immediately on crossing lines.
export function markImmediateOutOfBounds(stones) {
  const removed = [];
  for (const s of stones) {
    if (!s.inPlay) continue;
    const reason = isOutOfBounds(s);
    if (reason) {
      s.inPlay = false;
      s.active = false;
      s.vx = 0;
      s.vy = 0;
      s.outReason = reason;
      removed.push({ stone: s, reason });
    }
  }
  return removed;
}

// Called once all stones have come to rest. Enforces the far hog line rule on the
// delivered stone (stones that failed to cross must have touched another stone).
export function applyHogLineRule(stones, deliveredStone) {
  if (!deliveredStone || !deliveredStone.inPlay) return null;
  if (!deliveredStone.touchedStone && deliveredStone.x - STONE_R <= HOG_X) {
    deliveredStone.inPlay = false;
    deliveredStone.outReason = 'hog';
    return { stone: deliveredStone, reason: 'hog' };
  }
  return null;
}

export function snapshotPositions(stones) {
  return stones
    .filter((s) => s.inPlay)
    .map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y, angle: s.angle, spin: s.spin }));
}

// Returns ids of opponent stones that were in the FGZ before delivery and have since
// been removed from play. Only active for the first FGZ_COUNT stones of an end.
export function findFreeGuardZoneViolations(snapshot, stones, deliveredTeam, deliveredBeforeThisShot) {
  if (deliveredBeforeThisShot >= FGZ_COUNT) return [];
  const violations = [];
  for (const snap of snapshot) {
    if (snap.team === deliveredTeam) continue;
    const proxy = { x: snap.x, y: snap.y, inPlay: true };
    if (!isInFreeGuardZone(proxy)) continue;
    const current = stones.find((s) => s.id === snap.id);
    if (!current || !current.inPlay) violations.push(snap.id);
  }
  return violations;
}

// Official FGZ penalty: restore every stone to its pre-delivery position and
// remove the delivered stone from play.
export function restorePreDeliveryAndRemoveDelivered(snapshot, stones, deliveredStone) {
  const byId = new Map(stones.map((s) => [s.id, s]));
  for (const s of stones) {
    if (s !== deliveredStone) s.inPlay = false;
  }
  for (const snap of snapshot) {
    const s = byId.get(snap.id);
    if (!s) continue;
    s.x = snap.x;
    s.y = snap.y;
    s.angle = snap.angle;
    s.spin = snap.spin;
    s.vx = 0;
    s.vy = 0;
    s.inPlay = true;
    s.outReason = null;
  }
  if (deliveredStone) {
    deliveredStone.inPlay = false;
    deliveredStone.outReason = 'fgz';
  }
}

export function otherTeam(team) {
  return team === 'crimson' ? 'teal' : 'crimson';
}

// Computes end result: only stones biting the house can score. Closest stone's
// team scores 1 point for each of its stones closer than the opponent's nearest.
export function computeEndScore(stones) {
  const inHouse = stones
    .filter((s) => s.inPlay && isBitingHouse(s))
    .map((s) => ({ stone: s, dist: distanceToButton(s) }))
    .sort((a, b) => a.dist - b.dist);

  if (inHouse.length === 0) {
    return { scoringTeam: null, points: 0, countingStones: [], ranked: [], bestId: null };
  }
  const scoringTeam = inHouse[0].stone.team;
  const opponentBest = inHouse.find((e) => e.stone.team !== scoringTeam);
  const limit = opponentBest ? opponentBest.dist : Infinity;
  const counting = inHouse.filter((e) => e.stone.team === scoringTeam && e.dist < limit);
  const ranked = inHouse.slice(0, 6).map((e) => ({ id: e.stone.id, team: e.stone.team, dist: e.dist }));
  if (counting.length === 0) {
    return { scoringTeam: null, points: 0, countingStones: [], ranked, bestId: inHouse[0].stone.id };
  }

  return {
    scoringTeam,
    points: counting.length,
    countingStones: counting.map((e) => e.stone),
    ranked,
    bestId: inHouse[0].stone.id,
  };
}

// Blank end keeps hammer; otherwise hammer passes to the team that did not score.
export function computeNextHammer(currentHammer, scoringTeam) {
  if (!scoringTeam) return currentHammer;
  return otherTeam(scoringTeam);
}
