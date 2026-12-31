// Match state machine and gameplay orchestration.
// Phases: title -> aim/charging -> delivery -> sliding -> (aiThinking) ... -> endSummary -> gameOver.

import {
  STONES_PER_TEAM, FGZ_COUNT, RELEASE_X, HACK_X, THROWER_START_X, HOG_X,
  SCALE, toScreenX, toScreenY, DEFAULT_MATCH, BUTTON_POWER, releaseSpeedForPower, HOUSE_R, DIFFICULTIES,
} from './config.js';
import { SeededRandom } from './random.js';
import {
  createStone, stepPhysics, areStonesMoving, stoneSpeed, predictStonePath,
} from './physics.js';
import {
  snapshotPositions, markImmediateOutOfBounds, applyHogLineRule,
  findFreeGuardZoneViolations, restorePreDeliveryAndRemoveDelivered,
  computeEndScore, computeNextHammer, otherTeam, distanceToButton, isBitingHouse,
} from './rules.js';
import { chooseAIShot, updateAISweeping } from './ai.js';
import { SoundEngine } from './audio.js';
import { Effects } from './fx.js';
import { cachedTrajectory } from './trajectory.js';

export const WEIGHT_PRESETS = [
  { id: 'guard', label: 'Guard', power: 0.22, target: { x: -5.2, y: 0.1 }, note: 'Guard weight' },
  { id: 'draw', label: 'Draw to Button', power: BUTTON_POWER, target: { x: 0.0, y: 0.0 }, note: 'Draw weight' },
  { id: 'takeout', label: 'Takeout', power: 0.62, target: { x: 0.0, y: 0.0 }, note: 'Normal takeout' },
  { id: 'peel', label: 'Peel', power: 0.9, target: { x: 0.0, y: 0.0 }, note: 'Peel' },
];

export class Game {
  constructor(seed = 20261228) {
    this.baseSeed = seed >>> 0;
    this.rng = new SeededRandom(this.baseSeed);
    this.fx = new Effects(this.rng);
    this.sound = new SoundEngine(false);

    this.config = { ...DEFAULT_MATCH };
    this.phase = 'title';
    this.paused = false;
    this.showHelp = false;
    this.shotMode = null;       // non-null when rendering ?shot= presets
    this.time = 0;              // total visual clock (always advances)
    this.fastForward = false;
    this.fastHeldButton = false;

    this.stones = [];
    this.scores = { crimson: 0, teal: 0 };
    this.hammer = 'crimson';
    this.nextHammer = 'crimson';
    this.endNumber = 1;
    this.matchEnds = this.config.ends;
    this.thrown = { crimson: 0, teal: 0 };
    this.history = [];          // { end, crimson, teal, hammer, blank }

    this.mouseSX = 760;
    this.mouseSY = 348;
    this.keys = new Set();

    this.aimAngle = 0;
    this.curlTurn = 1;
    this.power = BUTTON_POWER;
    this.suggestedPower = BUTTON_POWER;
    this.chargeTime = 0;
    this.powerLocked = false;
    this._trajectoryCache = null;

    this.deliveredStone = null;
    this.preDeliverySnapshot = [];
    this.stonesDeliveredBefore = 0;
    this.deliveryProgress = 0;
    this.releaseXCurrent = RELEASE_X;
    this.sweeping = false;
    this.aiSweeping = false;
    this.wiggleSweepTimer = 0;
    this.sweepStamina = 1;      // gentle stamina shown on HUD (regenerates quickly)
    this.aiShot = null;
    this.aiTimer = 0;
    this.aiPlanLabel = '';

    this.endResult = null;
    this.measureTime = 0;
    this.winner = null;
    this.banner = null;
    this.lastThrowInfo = null;
    this.hogRemovedCount = 0;
    this.fgzPenaltyCount = 0;
    this.trailEmitAccum = 0;
    this.prevBroomMid = null;
    this.howToReturn = 'title';
    this._statusText = '';
  }

  get trajectory() {
    if (this.phase !== 'aim' && this.phase !== 'charging') return null;
    const power = this.phase === 'charging' ? this.powerFromCharge(this.chargeTime) : this.power;
    this._trajectoryCache = cachedTrajectory(
      this.stones, this.aimAngle, power, this.curlTurn, this._trajectoryCache,
    );
    return this._trajectoryCache.guide;
  }

  setStatus(text) {
    if (this._statusText === text) return;
    this._statusText = text;
    if (typeof document === 'undefined') return;
    const el = document.getElementById('status');
    if (el) el.textContent = text;
  }

  setBanner(text, subtext = '', color = '#ffd34d', duration = 4.5, persistent = false) {
    this.banner = { text, subtext, color, timer: duration, duration, persistent };
  }

  // ---------------- Match lifecycle ----------------

  startMatch(overrides = {}) {
    Object.assign(this.config, overrides);
    this.matchEnds = this.config.ends;
    this.sound.unlock();
    this.resetMatchState();
    this.beginEnd(true);
  }

  resetMatchState() {
    this.rng = new SeededRandom(this.baseSeed);
    this.fx.rng = this.rng;
    this.fx.clearAll();
    this.scores = { crimson: 0, teal: 0 };
    this.hammer = this.rng.next() < 0.5 ? 'crimson' : 'teal';
    this.nextHammer = this.hammer;
    this.endNumber = 1;
    this.history = [];
    this.winner = null;
    this.endResult = null;
    this.paused = false;
    this.showHelp = false;
    this.stones = [];
    this.banner = null;
    this.hogRemovedCount = 0;
    this.fgzPenaltyCount = 0;
  }

  beginEnd(first = false) {
    this.hammer = this.nextHammer;
    this.stones = [];
    this.thrown = { crimson: 0, teal: 0 };
    this.deliveredStone = null;
    this.endResult = null;
    this.measureTime = 0;
    this.aiShot = null;
    this.sweeping = false;
    this.aiSweeping = false;
    this.sweepStamina = 1;
    this.fx.clearTrails();
    this.power = BUTTON_POWER;
    this.suggestedPower = BUTTON_POWER;
    this.aimAngle = 0;
    this.curlTurn = 1;

    // Opening stones of an end start with a fresh guard/draw setup.
    if (!first) {
      const h = this.hammer === 'crimson' ? 'Crimson' : 'Teal';
      this.setBanner(`End ${this.endNumber} — ${h} has hammer`, 'Last rock advantage on the house', '#7ef3f2', 4);
    }

    // Hammer team throws second in each pair; non-hammer team delivers first.
    if (this.nextDeliveryTeam() === 'teal') this.beginAIThinking();
    else {
      this.phase = 'aim';
      this.preparePlayerAim();
    }
    this.updateStatusText();
  }

  preparePlayerAim() {
    this.aimAngle = this.computeSuggestedAngle(this.power, this.curlTurn);
    this.setStatus(`Your turn: aim with mouse, hold Space or mouse button for power.`);
  }

  nextDeliveryTeam() {
    const total = this.thrown.crimson + this.thrown.teal;
    if (total >= STONES_PER_TEAM * 2) return null;
    const nonHammer = otherTeam(this.hammer);
    return total % 2 === 0 ? nonHammer : this.hammer;
  }

  stonesRemaining(team) {
    return Math.max(0, STONES_PER_TEAM - this.thrown[team]);
  }

  // ---------------- Player input actions ----------------

  setCurlTurn(turn) {
    if (this.phase !== 'aim' && this.phase !== 'charging') return;
    this.curlTurn = turn >= 0 ? 1 : -1;
    this.sound.uiClick();
  }

  fineAim(deltaAngle) {
    if (this.phase !== 'aim' && this.phase !== 'charging') return;
    this.aimAngle = Math.max(-0.3, Math.min(0.3, this.aimAngle + deltaAngle));
  }

  updateAimFromMouse() {
    if (this.phase !== 'aim') return;
    const sx = Math.max(this.mouseSX, toScreenX(RELEASE_X) + 40);
    const wx = (sx - toScreenX(0)) / SCALE;
    const wy = (this.mouseSY - toScreenY(0)) / SCALE;
    const dx = wx - RELEASE_X;
    const dy = wy - 0;
    this.aimAngle = Math.max(-0.3, Math.min(0.3, Math.atan2(dy, Math.max(0.5, dx))));
  }

  applyWeightPreset(preset) {
    if (this.phase !== 'aim') return;
    this.power = preset.power;
    this.suggestedPower = preset.power;
    this.powerLocked = true;
    this.aimAngle = this.computeSuggestedAngle(preset.power, this.curlTurn, preset.target);
    this.setBanner(`Selected: ${preset.note}`, 'Hold Space or mouse on ice and release to deliver', '#7ef3f2', 2.5);
    this.sound.uiClick();
  }

  computeSuggestedAngle(power, turn, target = { x: 0, y: 0 }) {
    const v = releaseSpeedForPower(power);
    let angle = Math.atan2(target.y, target.x - RELEASE_X);
    for (let i = 0; i < 3; i++) {
      const res = predictStonePath(this.stones, RELEASE_X, 0, angle, v, turn, false);
      const missY = target.y - res.endY;
      if (Math.abs(missY) < 0.02) break;
      angle += (missY / 10.5) * 1.1;
    }
    return Math.max(-0.3, Math.min(0.3, angle));
  }

  startCharging() {
    if (this.phase !== 'aim' || this.paused || this.showHelp) return;
    this.sound.unlock();
    this.phase = 'charging';
    this.chargeTime = 0;
    this.powerLocked = false;
    this.suggestedPower = this.power;
  }

  releaseDelivery() {
    if (this.phase !== 'charging' && this.phase !== 'aim') return;
    if (this.phase === 'charging') this.power = this.powerFromCharge(this.chargeTime);
    this.startDelivery(this.power, this.aimAngle, this.curlTurn, 'crimson');
  }

  powerFromCharge(t) {
    const u = (t * 0.95) % 2;
    const tri = u < 1 ? u : 2 - u;
    return 0.03 + tri * 0.97;
  }

  startDelivery(power, angle, turn, team) {
    this.power = Math.max(0.02, Math.min(1, power));
    this.aimAngle = angle;
    this.curlTurn = turn;
    this.deliveryTeam = team;
    this.phase = 'delivery';
    this._trajectoryCache = null;
    this.deliveryProgress = 0;
    this.sweeping = false;
    this.aiSweeping = false;
    this.prevBroomMid = null;
    this.powerLocked = false;
    this.setBanner(
      team === 'crimson' ? 'Crimson delivery' : `Teal: ${this.aiShot ? this.aiShot.label : 'Delivering'}`,
      team === 'crimson' ? 'Get ready to sweep as it crosses the hog line' : 'Watch the skip target at the house',
      team === 'crimson' ? '#ff7b8e' : '#7ef3f2',
      3.2,
    );
    this.updateStatusText();
  }

  releaseFromHack() {
    const speed = releaseSpeedForPower(this.power);
    const stone = createStone({
      id: this.nextStoneId(),
      team: this.deliveryTeam,
      x: RELEASE_X,
      y: 0,
      vx: Math.cos(this.aimAngle) * speed,
      vy: Math.sin(this.aimAngle) * speed,
      turn: this.curlTurn,
      spin: this.curlTurn * (this.power < 0.5 ? 2.6 : 1.7),
    });
    stone.isDelivered = true;
    this.stones.push(stone);
    this.deliveredStone = stone;
    this.thrown[stone.team] += 1;
    this.preDeliverySnapshot = this._snapshotTakenBefore;
    this.stonesDeliveredBefore = this._thrownBefore;
    this.lastThrowInfo = {
      team: stone.team,
      power: this.power,
      startTime: this.time,
      label: this.weightLabelForPower(this.power),
    };

    this.phase = 'sliding';
    this.slideElapsed = 0;
    this.sound.releaseWhoosh();
    this.fx.spawnSprayWorld(RELEASE_X, 0, 16, 2.5, Math.PI);

    if (stone.team === 'crimson') {
      const isLast = this.thrown.crimson + this.thrown.teal === STONES_PER_TEAM * 2;
      this.setBanner(
        isLast ? 'Last rock of the end!' : this.weightLabelForPower(this.power),
        'Hold mouse / Space (or wiggle mouse) to SWEEP!',
        '#ffd34d',
        5,
      );
    }
    this.updateStatusText();
  }

  nextStoneId() {
    let max = 0;
    for (const s of this.stones) if (s.id > max) max = s.id;
    return max + 1;
  }

  weightLabelForPower(p) {
    if (p < 0.14) return 'Heavy guard / light draw';
    if (p < 0.30) return 'Guard weight';
    if (p < 0.50) return 'Draw weight';
    if (p < 0.63) return 'Control takeout';
    if (p < 0.80) return 'Normal takeout';
    return 'Peel';
  }

  // ---------------- AI ----------------

  beginAIThinking(keepBanner = false) {
    this.phase = 'aiThinking';
    this.aiTimer = 0;
    this.sweeping = false;
    this.aiSweeping = false;
    this.aiShot = chooseAIShot({
      stones: this.stones,
      aiTeam: 'teal',
      hammer: this.hammer,
      stonesThrownThisEnd: this.thrown.crimson + this.thrown.teal,
      totalStones: STONES_PER_TEAM * 2,
      scores: this.scores,
      endNumber: this.endNumber,
      totalEnds: this.matchEnds,
    }, this.config.difficulty, this.rng);
    this.curlTurn = this.aiShot.turn;
    this.aimAngle = this.aiShot.angle;
    this.power = this.aiShot.power;
    if (!keepBanner) {
      this.setBanner('AI is thinking…', `Teal skip calls: ${this.aiShot.label}`, '#7ef3f2', 3);
    }
    this.updateStatusText();
  }

  // ---------------- Per-frame update ----------------

  update(rawDt) {
    this.time += rawDt;
    const helpFreeze = this.showHelp || (this.paused && !this.shotMode);
    const dt = helpFreeze ? 0 : Math.min(0.05, rawDt);

    // Hold arrow keys for smooth fine aiming during player's turn.
    if (!helpFreeze && (this.phase === 'aim' || this.phase === 'charging')) {
      if (this.keys.has('ArrowLeft')) this.fineAim(-0.22 * rawDt);
      if (this.keys.has('ArrowRight')) this.fineAim(0.22 * rawDt);
    }

    this.fastForward = (this.keys.has('KeyF') || this.fastHeldButton) && !helpFreeze;

    if (this.banner && !this.banner.persistent && dt > 0) {
      this.banner.timer -= dt * (this.fastForward && this.phase === 'sliding' ? 2.2 : 1);
      if (this.banner.timer <= 0) this.banner = null;
    }

    if (dt > 0) {
      switch (this.phase) {
        case 'title':
          this.fx.update(dt, true);
          break;
        case 'aim':
          this.fx.update(dt);
          break;
        case 'charging':
          this.chargeTime += dt;
          this.power = this.powerFromCharge(this.chargeTime);
          this.fx.update(dt);
          break;
        case 'aiThinking': {
          const mult = this.fastForward ? 3 : 1;
          this.aiTimer += dt * mult;
          this.fx.update(dt);
          if (this.aiTimer >= 1.15) {
            this.startDelivery(this.aiShot.power, this.aiShot.angle, this.aiShot.turn, 'teal');
          }
          break;
        }
        case 'delivery': {
          const mult = this.fastForward ? 3 : 1;
          this.deliveryProgress += (dt * mult) / 0.85;
          this.fx.update(dt);
          if (this.deliveryProgress >= 1) {
            this.deliveryProgress = 1;
            this._thrownBefore = this.thrown.crimson + this.thrown.teal;
            this._snapshotTakenBefore = snapshotPositions(this.stones);
            this.releaseFromHack();
          }
          break;
        }
        case 'sliding':
          this.updateSliding(dt);
          break;
        case 'endSummary':
          this.measureTime += dt;
          this.fx.update(dt, true);
          break;
        case 'gameOver':
          this.fx.update(dt, true);
          break;
        default:
          break;
      }
    }

    // Audio loops follow current slide/sweep intensity.
    let maxSpeed = 0;
    for (const s of this.stones) if (s.inPlay) maxSpeed = Math.max(maxSpeed, stoneSpeed(s));
    const sweepActive = (this.sweeping && this.deliveredStone && this.deliveredStone.inPlay) || this.aiSweeping;
    this.sound.updateLoops(this.phase === 'sliding' ? maxSpeed : 0, !!sweepActive, this.fastForward);
  }

  updateSliding(dt) {
    const mult = this.fastForward ? 4 : 1;
    const steps = this.fastForward ? 4 : 2;
    const subDt = (dt * mult) / steps;
    this.slideElapsed = (this.slideElapsed || 0) + dt * mult;

    const d = this.deliveredStone;
    const playerStoneActive = d && d.inPlay && d.team === 'crimson' && stoneSpeed(d) > 0.05;

    // Player sweeping input: hold mouse / Space, or wiggle mouse.
    const wantsSweep = this.mouseDown || this.keys.has('Space') || this.wiggleSweepTimer > 0;
    this.sweeping = !!(playerStoneActive && wantsSweep && this.sweepStamina > 0.03);
    if (this.wiggleSweepTimer > 0) this.wiggleSweepTimer -= dt;
    if (this.sweeping) this.sweepStamina = Math.max(0.05, this.sweepStamina - dt * 0.045);
    else this.sweepStamina = Math.min(1, this.sweepStamina + dt * 0.25);

    // AI sweeps its own stone when light (and sometimes on takeouts).
    if (d && d.inPlay && d.team === 'teal' && stoneSpeed(d) > 0.05) {
      this.aiSweeping = updateAISweeping(d, this.aiShot, this.aiSweeping, this.rng);
    } else {
      this.aiSweeping = false;
    }

    const sweepingIds = new Set();
    if (this.sweeping && d) sweepingIds.add(d.id);
    if (this.aiSweeping && d) sweepingIds.add(d.id);

    const allEvents = [];
    for (let i = 0; i < steps; i++) {
      const events = stepPhysics(this.stones, subDt, sweepingIds);
      for (const ev of events) allEvents.push(ev);
      markImmediateOutOfBounds(this.stones);
    }

    for (const ev of allEvents) {
      this.sound.clack(ev.impact);
      this.fx.collisionBurst(ev.x, ev.y, ev.impact);
    }

    // Brush trail + ice spray from sweepers' brooms on active swept stones.
    const sweepingActive = this.sweeping || this.aiSweeping;
    if (sweepingActive && d && d.inPlay) {
      this.emitSweepTrail(d, dt * (this.fastForward ? 2 : 1));
    } else {
      this.prevBroomMid = null;
    }

    // Occasional faint ice spray behind fast sliding stone.
    if (d && d.inPlay && stoneSpeed(d) > 2.4 && this.rng.next() < 0.35) {
      this.fx.spawnSprayWorld(d.x, d.y + (this.rng.next() < 0.5 ? 0.25 : -0.25), 1, 1.2);
    }

    this.fx.update(dt * (this.fastForward ? 2 : 1), this.shotMode !== null);

    if (!areStonesMoving(this.stones)) {
      // Small grace timer so simultaneous settling never cuts a slow roller early.
      this.restTimer = (this.restTimer || 0) + dt;
      if (this.restTimer > 0.28) {
        this.restTimer = 0;
        this.finishShot();
      }
    } else {
      this.restTimer = 0;
    }
  }

  computeBroomGeometry(stone, time) {
    const speed = Math.hypot(stone.vx, stone.vy);
    const dx = speed > 0.02 ? stone.vx / speed : Math.cos(this.aimAngle);
    const dy = speed > 0.02 ? stone.vy / speed : Math.sin(this.aimAngle);
    const px = -dy;
    const py = dx;
    const sweepOn = (stone.team === 'crimson' && this.sweeping) || (stone.team === 'teal' && this.aiSweeping);
    const s1 = Math.sin(time * 36) * 0.14;
    const s2 = Math.cos(time * 39) * 0.14;
    // Broom heads ahead of stone; sweeper bodies offset to either side.
    const b1 = { wx: stone.x + dx * 0.72 + px * (-0.12 + s1), wy: stone.y + dy * 0.72 + py * (-0.12 + s1) };
    const b2 = { wx: stone.x + dx * 0.86 + px * (0.12 + s2), wy: stone.y + dy * 0.86 + py * (0.12 + s2) };
    const p1 = { wx: stone.x + dx * 0.32 + px * 0.82, wy: stone.y + dy * 0.32 + py * 0.82 };
    const p2 = { wx: stone.x + dx * 0.48 - px * 0.82, wy: stone.y + dy * 0.48 - py * 0.82 };
    return { b1, b2, p1, p2, mid: { wx: (b1.wx + b2.wx) / 2, wy: (b1.wy + b2.wy) / 2 }, sweepOn };
  }

  emitSweepTrail(stone, dt) {
    const g = this.computeBroomGeometry(stone, this.time);
    const curSX = toScreenX(g.mid.wx);
    const curSY = toScreenY(g.mid.wy);
    if (this.prevBroomMid) {
      this.fx.addBrushStreak(this.prevBroomMid.sx, this.prevBroomMid.sy, curSX, curSY, 28, 16, false);
    }
    this.prevBroomMid = { sx: curSX, sy: curSY };
    // Ice crystals kicked sideways off the broom heads.
    if (this.rng.next() < 0.85) {
      this.fx.spawnSprayWorld(g.b1.wx, g.b1.wy, 2, 2.4, Math.PI * 0.5);
      this.fx.spawnSprayWorld(g.b2.wx, g.b2.wy, 2, 2.4, -Math.PI * 0.5);
    }
  }

  // ---------------- End of shot / end of end ----------------

  finishShot() {
    const d = this.deliveredStone;
    this.sweeping = false;
    this.aiSweeping = false;

    // 1. Far hog line rule (applies to delivered stone if it touched nothing).
    const hog = applyHogLineRule(this.stones, d);
    let bannerText = '';
    let bannerSub = '';
    let bannerColor = '#7ef3f2';
    if (hog) {
      bannerText = 'Hogged rock — removed!';
      bannerSub = 'Stone failed to cross the far hog line without touching another rock';
      bannerColor = '#ff9d6b';
      this.hogRemovedCount += 1;
    } else if (d && !d.inPlay && d.outReason === 'side') {
      bannerText = 'Wide! Out off the sideline';
      bannerSub = 'Ricocheted out of play';
      bannerColor = '#ff9d6b';
    } else if (d && !d.inPlay && d.outReason === 'back') {
      bannerText = 'Heavy — through the back line!';
      bannerSub = 'Too much weight, stone out of play';
      bannerColor = '#ff9d6b';
    } else if (d && d.inPlay && isBitingHouse(d)) {
      const dist = distanceToButton(d);
      bannerText = dist < 0.45 ? 'Right on the button!' : 'In the house!';
      bannerSub = `Came to rest ${(dist * 0.5).toFixed(2)} m from the pin`;
      bannerColor = d.team === 'crimson' ? '#ff7b8e' : '#7ef3f2';
    } else {
      const label = this.lastThrowInfo ? this.lastThrowInfo.label : 'Shot';
      bannerText = label === 'Guard weight' ? 'Guard placed in front of the house' : `${label} complete`;
      bannerSub = '';
    }

    // Track opponent rocks removed by this delivery (for Takeout callouts).
    const deliveredTeam = d ? d.team : 'crimson';
    let removedOpponents = 0;
    for (const snap of this.preDeliverySnapshot || []) {
      if (snap.team !== deliveredTeam) {
        const cur = this.stones.find((s) => s.id === snap.id);
        if (!cur || !cur.inPlay) removedOpponents += 1;
      }
    }
    if (!hog && removedOpponents > 0 && !(d && !d.inPlay && d.outReason === 'hog')) {
      bannerText = removedOpponents === 1 ? 'Takeout!' : removedOpponents === 2 ? 'Double takeout!' : `${removedOpponents} rocks taken out!`;
      bannerSub = d && d.inPlay ? 'Shot rock stays in play — beautiful hit' : 'Clean removal';
      bannerColor = deliveredTeam === 'crimson' ? '#ff7b8e' : '#7ef3f2';
    } else if (!hog && d && d.inPlay && isBitingHouse(d) && distanceToButton(d) < 0.42) {
      bannerText = 'Draw to the button!';
      bannerSub = 'Perfect draw weight — right on the pin';
      bannerColor = deliveredTeam === 'crimson' ? '#ff7b8e' : '#7ef3f2';
    }

    // 2. Free Guard Zone penalty: first 5 stones of the end.
    const violations = findFreeGuardZoneViolations(
      this.preDeliverySnapshot, this.stones, deliveredTeam, this.stonesDeliveredBefore,
    );
    let importantResult = false;
    if (violations.length > 0 && d) {
      restorePreDeliveryAndRemoveDelivered(this.preDeliverySnapshot, this.stones, d);
      bannerText = 'Free Guard Zone violation!';
      bannerSub = 'Early guard removed — all rocks restored and delivered rock taken out';
      bannerColor = '#ffd34d';
      this.fgzPenaltyCount += 1;
      this.setBanner(bannerText, bannerSub, bannerColor, 5.5);
      importantResult = true;
    } else {
      this.setBanner(bannerText, bannerSub, bannerColor, 4.5);
      importantResult = Boolean(hog || removedOpponents > 0 || (d && d.inPlay && isBitingHouse(d)));
    }

    const totalThrown = this.thrown.crimson + this.thrown.teal;
    if (totalThrown >= STONES_PER_TEAM * 2) {
      this.completeEnd();
      return;
    }

    this.deliveredStone = null;
    const nextTeam = this.nextDeliveryTeam();
    if (nextTeam === 'teal') this.beginAIThinking(importantResult);
    else {
      this.phase = 'aim';
      this.preparePlayerAim();
      if (this.thrown.crimson === STONES_PER_TEAM - 1 && this.thrown.teal === STONES_PER_TEAM) {
        this.setBanner('Last rock of the end!', bannerText || 'Crimson hammer — make it count!', '#ffd34d', 5);
      }
    }
    this.updateStatusText();
  }

  completeEnd() {
    this.endResult = computeEndScore(this.stones);
    const { scoringTeam, points } = this.endResult;
    this.scores[scoringTeam || 'crimson'] += scoringTeam ? points : 0;

    const hammerBefore = this.hammer;
    this.nextHammer = computeNextHammer(this.hammer, scoringTeam);
    this.history.push({
      end: this.endNumber,
      crimson: scoringTeam === 'crimson' ? points : 0,
      teal: scoringTeam === 'teal' ? points : 0,
      hammer: hammerBefore,
      blank: !scoringTeam,
    });

    this.measureTime = 0;
    this.phase = 'endSummary';
    let headline;
    if (!scoringTeam) {
      headline = 'Blanked end — hammer stays';
      this.setBanner('Blanked end', 'No score — hammer stays put', '#e8f4ff', 12, true);
    } else {
      const name = scoringTeam === 'crimson' ? 'Crimson' : 'Teal';
      const isSteal = scoringTeam !== hammerBefore;
      headline = isSteal ? `Steal of ${points}!` : `${name} scores ${points}!`;
      this.setBanner(
        headline,
        this.nextHammer !== hammerBefore ? `Hammer passes to ${this.nextHammer === 'crimson' ? 'Crimson' : 'Teal'}` : 'Hammer retained',
        scoringTeam === 'crimson' ? '#ff7b8e' : '#7ef3f2',
        12,
        true,
      );
    }
    this.sound.endHorn(scoringTeam === 'crimson' || scoringTeam === null);
    this.updateStatusText();
  }

  // Advances from end summary to next end, extra end, or final result.
  continueAfterEndSummary() {
    if (this.phase !== 'endSummary') return;
    this.sound.uiClick();
    if (this.endNumber >= this.matchEnds) {
      if (this.scores.crimson !== this.scores.teal) {
        this.winner = this.scores.crimson > this.scores.teal ? 'crimson' : 'teal';
        this.phase = 'gameOver';
        this.setBanner(
          `${this.winner === 'crimson' ? 'Crimson' : 'Teal'} wins ${this.scores.crimson}–${this.scores.teal}!`,
          'What a match on the Granite & Glory ice',
          '#ffd34d',
          999,
          true,
        );
        this.sound.endHorn(this.winner === 'crimson');
        this.updateStatusText();
        return;
      }
      // Tied after regulation: extra end. Hammer follows normal rule (already in nextHammer).
      this.endNumber += 1;
      this.beginEnd();
      this.setBanner('Extra end!', 'Tied after regulation — next score wins or carries on', '#ffd34d', 5);
      return;
    }
    this.endNumber += 1;
    this.beginEnd();
  }

  restartMatch() {
    this.sound.uiClick();
    this.startMatch({ ...this.config });
  }

  togglePause(force) {
    if (this.phase === 'title' || this.phase === 'gameOver') return;
    this.paused = force === undefined ? !this.paused : force;
    this.sound.uiClick();
  }

  openHelp(from) {
    this.howToReturn = from || (this.phase === 'title' ? 'title' : 'game');
    this.showHelp = true;
    this.sound.uiClick();
  }

  closeHelp() {
    this.showHelp = false;
    this.sound.uiClick();
  }

  updateStatusText() {
    const map = {
      title: 'Title screen: Granite and Glory Curling Club',
      aim: `End ${this.endNumber}. Your delivery. Score Crimson ${this.scores.crimson}, Teal ${this.scores.teal}.`,
      charging: 'Charging power. Release to deliver.',
      delivery: 'Delivering from the hack.',
      sliding: 'Stone sliding. Hold Space or mouse to sweep.',
      aiThinking: 'AI opponent is thinking.',
      endSummary: `End ${this.endNumber} complete.`,
      gameOver: `Match over. Crimson ${this.scores.crimson}, Teal ${this.scores.teal}.`,
    };
    this.setStatus(map[this.phase] || 'Curling match in progress');
  }
}
