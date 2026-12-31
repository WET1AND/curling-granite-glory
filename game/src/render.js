// Canvas 2D renderer for Granite & Glory. Draws the arena, sheet, polished brush
// trails, stones, sweepers/throwers/skip, top scoreboard (END / HAMMER / SCORE),
// delivery sidebar, end-by-end scorecard and all menu/overlay screens.

import {
  WIDTH, HEIGHT, SCALE, STONE_R, HOUSE_R, HOG_X, TEE_X, BACK_LINE_X, HACK_X,
  THROWER_START_X, RELEASE_X, FGZ_COUNT, STONES_PER_TEAM, WEIGHT_ZONES, BUTTON_POWER,
  TEAM_INFO, DIFFICULTIES, FONTS, toScreenX, toScreenY, releaseSpeedForPower,
} from './config.js';
import { buildArenaCanvas, buildIceCanvas, drawIceSheen } from './ice.js';
import {
  drawStone, drawBroom, drawSweeper, drawThrower, drawSkipAtHouse,
  drawHammerIcon, drawCurlArrowIcon, drawTrophy, roundRectPath,
} from './sprites.js';
import { predictStonePath, stoneSpeed } from './physics.js';
import { computeEndScore, otherTeam } from './rules.js';
import { WEIGHT_PRESETS } from './game.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.arenaCanvas = buildArenaCanvas();
    const ice = buildIceCanvas();
    this.iceCanvas = ice.canvas;
    this.iceBounds = ice.bounds;
    this.buttons = [];
  }

  buttonAt(sx, sy) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return b;
    }
    return null;
  }

  render(game) {
    const ctx = this.ctx;
    this.buttons = [];
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    this.drawArenaAndSheet(game);

    if (game.phase === 'title') {
      this.drawTopScoreboard(game);
      this.drawTitleScreen(game);
    } else {
      this.drawBrushTrailsAndPath(game);
      this.drawSkipAndBroomTarget(game);
      this.drawStones(game);
      if (game.phase === 'endSummary') {
        this.drawMeasuringEffects(game);
      }
      this.drawActors(game);
      this.drawParticlesAndCallouts(game);
      this.drawTopScoreboard(game);
      this.drawDeliverySidebar(game);
      this.drawBottomBar(game);
      this.drawBroadcastBanner(game);
      this.drawFastBadge(game);

      if (game.phase === 'endSummary') this.drawEndSummaryPanel(game);
      if (game.phase === 'gameOver') this.drawFinalPanel(game);
      if (game.paused) this.drawPauseOverlay(game);
    }

    if (game.showHelp) this.drawHowToPlay(game);
    if (this.cursorOnButton(game)) {
      this.canvas.style.cursor = 'pointer';
    } else {
      this.canvas.style.cursor = game.phase === 'aim' || game.phase === 'charging' ? 'crosshair' : 'default';
    }
  }

  cursorOnButton(game) {
    const mx = game.mouseSX;
    const my = game.mouseSY;
    return this.buttons.some((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  }

  // ---------------- Arena, ice and trails ----------------

  drawArenaAndSheet(game) {
    const ctx = this.ctx;
    const sx = game.fx.shakeX;
    const sy = game.fx.shakeY;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.drawImage(this.arenaCanvas, 0, 0);
    ctx.drawImage(this.iceCanvas, 0, 0);
    drawIceSheen(ctx, game.time, this.iceBounds);
    ctx.restore();
  }

  drawBrushTrailsAndPath(game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(game.fx.shakeX, game.fx.shakeY);
    ctx.lineCap = 'round';

    // Polished brush trail: cyan ice sheen halo + bright white core (round-joined),
    // then continuous fine bristle streaks drawn with butt joins for smooth lines.
    ctx.lineCap = 'round';
    for (const t of game.fx.trail) {
      const ratio = t.pinned ? 1 : Math.min(1, t.life / t.maxLife);
      const a = Math.min(1, ratio * 1.4);
      ctx.strokeStyle = `rgba(64,205,255,${0.22 * a})`;
      ctx.lineWidth = t.width + 6;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(250,254,255,${0.92 * a})`;
      ctx.lineWidth = t.width * 0.8;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    for (const t of game.fx.trail) {
      const ratio = t.pinned ? 1 : Math.min(1, t.life / t.maxLife);
      const a = Math.min(1, ratio * 1.4);
      ctx.strokeStyle = `rgba(95,215,250,${0.9 * a})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1 - t.width * 0.28);
      ctx.lineTo(t.x2, t.y2 - t.width * 0.28);
      ctx.moveTo(t.x1, t.y1 + t.width * 0.28);
      ctx.lineTo(t.x2, t.y2 + t.width * 0.28);
      ctx.stroke();
      ctx.strokeStyle = `rgba(210,245,255,${0.7 * a})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
    }
    ctx.lineCap = 'round';

    // Championship trajectory; retain the legacy preset overlay outside aiming.
    const aiming = game.phase === 'aim' || game.phase === 'charging';
    if (aiming) {
      this.drawTrajectory(game.trajectory, game.deliveryTeam || 'crimson', game.shotMode);
    } else if (game.showAimOverlay) {
      const speed = releaseSpeedForPower(game.power);
      const ox = game.phase === 'sliding' && game.deliveredStone ? game.deliveredStone.x : RELEASE_X;
      const oy = game.phase === 'sliding' && game.deliveredStone ? game.deliveredStone.y : 0;
      const previewObstacles = game.phase === 'sliding' ? [] : game.stones;
      const preview = predictStonePath(previewObstacles, ox, oy, game.aimAngle, speed, game.curlTurn, false);
      this.drawDottedPreview(preview.points, game.curlTurn, game.phase === 'sliding' ? 280 : 230);
    }

    if (aiming || game.showAimOverlay) {
      // Aim line ray from release out to 140px with arrow head.
      const rx = toScreenX(RELEASE_X);
      const ry = toScreenY(0);
      const ex = rx + Math.cos(game.aimAngle) * 150;
      const ey = ry + Math.sin(game.aimAngle) * 150;
      ctx.strokeStyle = 'rgba(30,120,180,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  drawTrajectory(path, team, shotMode) {
    if (!path?.points?.length) return;
    const { points, ghost, stop } = path;
    const ctx = this.ctx;
    const ink = '#103765';
    const light = 'rgba(248,253,255,0.94)';
    const color = TEAM_INFO[team].color;
    const isPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
    const end = isPoint(stop) ? stop : points[points.length - 1];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(toScreenX(points[0].x), toScreenY(points[0].y));
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(toScreenX(points[i].x), toScreenY(points[i].y));
    }
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = light;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    if (shotMode === 'aim') {
      ctx.lineWidth = Math.max(ctx.lineWidth, 4);
      ctx.setLineDash([13, 7]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(toScreenX(end.x), toScreenY(end.y), 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = light;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (ghost) {
      const p = isPoint(ghost) ? ghost : end;
      const r = STONE_R * SCALE;
      ctx.translate(toScreenX(p.x), toScreenY(p.y));
      ctx.save();
      ctx.globalAlpha *= 0.72;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#bccedd';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, 0);
      ctx.lineTo(r * 0.35, 0);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(r + 2, 0);
        ctx.lineTo(r + 8, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.strokeStyle = light;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawDottedPreview(points, turn, maxPixels = 230) {
    const ctx = this.ctx;
    if (!points || points.length < 2) return;
    // Resample along polyline every 11px.
    const spacing = 11;
    let carry = 0;
    let distAcc = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const x1 = toScreenX(a.x);
      const y1 = toScreenY(a.y);
      const x2 = toScreenX(b.x);
      const y2 = toScreenY(b.y);
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      if (segLen < 0.001) continue;
      let pos = carry;
      while (pos < segLen) {
        const t = pos / segLen;
        const sx = x1 + (x2 - x1) * t;
        const sy = y1 + (y2 - y1) * t;
        const alpha = Math.max(0.06, 0.95 - distAcc / (maxPixels * 0.85));
        if (distAcc > maxPixels) return;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(8,40,78,${alpha * 0.55})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = turn > 0 ? `rgba(0,150,215,${alpha})` : `rgba(235,45,80,${alpha})`;
      ctx.fill();
        pos += spacing;
        distAcc += spacing;
      }
      carry = pos - segLen;
    }
  }

  drawSkipAndBroomTarget(game) {
    if (game.phase === 'endSummary' || game.phase === 'gameOver') return;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(game.fx.shakeX, game.fx.shakeY);
    const oppTeam = otherTeam(game.deliveryTeam || (game.phase === 'aiThinking' ? 'teal' : 'crimson'));
    // Skip belongs to non-delivering (house) side when aiming, or calls opponent's target.
    const skipTeam = game.phase === 'aiThinking' || (game.phase === 'delivery' && game.deliveryTeam === 'teal') ? 'crimson' : (game.phase === 'sliding' ? otherTeam(game.deliveryTeam) : 'teal');
    const teamColor = TEAM_INFO[skipTeam].color;

    // Target point for broom on the ice at the tee line.
    let targetX = 0;
    let targetY = 0;
    if (game.aiShot && (game.phase === 'aiThinking' || game.phase === 'delivery' || game.phase === 'sliding') && game.deliveryTeam !== 'crimson') {
      targetX = game.aiShot.target.x;
      targetY = game.aiShot.target.y;
    } else if (game.phase === 'aim' || game.phase === 'charging') {
      // Intersect aim ray with tee line (x = 0).
      targetX = 0;
      targetY = Math.tan(game.aimAngle) * (0 - RELEASE_X);
    }
    const bx = toScreenX(Math.min(0.4, Math.max(-1.2, targetX)) + 0.55);
    const by = toScreenY(targetY);

    drawBroom(ctx, bx, by, -Math.PI * 0.5, 0.95);

    // Pulsing target ring on the ice.
    ctx.beginPath();
    ctx.arc(bx, by, 16 + Math.sin(game.time * 5) * 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = game.deliveryTeam === 'teal' ? 'rgba(20,150,165,0.65)' : 'rgba(210,40,65,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Skip figure standing behind the back line near the target side.
    drawSkipAtHouse(ctx, toScreenX(2.55), toScreenY(Math.max(-2.6, Math.min(2.6, targetY * 0.65))), skipTeam, game.time);
    ctx.restore();
    void oppTeam;
    void teamColor;
  }

  drawStones(game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(game.fx.shakeX, game.fx.shakeY);

    // Title backdrop or preset glow under shot rock / counting stones.
    const countingIds = new Set();
    if ((game.phase === 'endSummary' || game.phase === 'gameOver') && game.endResult) {
      for (const s of game.endResult.countingStones) countingIds.add(s.id);
    } else if (game.shotMode === 'house') {
      const res = computeEndScore(game.stones);
      for (const s of res.countingStones) countingIds.add(s.id);
    }

    const pxR = STONE_R * SCALE;
    const ordered = game.stones.filter((s) => s.inPlay && !s.isDelivered).concat(
      game.stones.filter((s) => s.inPlay && s.isDelivered),
    );

    for (const s of ordered) {
      const sx = toScreenX(s.x);
      const sy = toScreenY(s.y);
      if (countingIds.has(s.id)) {
        const pulse = 0.5 + 0.5 * Math.sin(game.time * 5);
        ctx.beginPath();
        ctx.arc(sx, sy, pxR + 8 + pulse * 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,211,77,0.22)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffd34d';
        ctx.stroke();
      }
      drawStone(ctx, s, sx, sy, pxR, game.time, {
        highlight: s === game.deliveredStone && s.inPlay,
        highlightColor: s.team === 'crimson' ? '#ffb3c0' : '#a5ffff',
      });
    }

    // Stone held by thrower at the hack before delivery.
    if (game.phase === 'aim' || game.phase === 'charging' || game.phase === 'aiThinking') {
      const team = game.phase === 'aiThinking' ? 'teal' : 'crimson';
      const hsx = toScreenX(THROWER_START_X + 0.62);
      const hsy = toScreenY(0);
      drawStone(ctx, { team, angle: game.time * 0.2 }, hsx, hsy, pxR, game.time);
    }
    ctx.restore();
  }

  drawMeasuringEffects(game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(game.fx.shakeX, game.fx.shakeY);
    const cx = toScreenX(0);
    const cy = toScreenY(0);

    // Pulsing rings radiating from the button.
    for (let k = 0; k < 3; k++) {
      const t = ((game.measureTime * 0.55 + k / 3) % 1);
      const r = HOUSE_R * SCALE + t * 135;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,200,40,${0.9 * (1 - t)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - t)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Measure lines from pin to counting stones with offset cm labels.
    if (game.endResult && game.endResult.countingStones.length) {
      const list = game.endResult.countingStones;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const sx = toScreenX(s.x);
        const sy = toScreenY(s.y);
        ctx.strokeStyle = 'rgba(255,205,40,0.95)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);

        // Place pill beyond the stone along radial line (or fanned to the side if near pin).
        const dx = sx - cx;
        const dy = sy - cy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const px = -uy;
        const py = ux;
        const reach = len + 38 + i * 20;
        const perpOff = i === 0 ? -20 : 22;
        const mx = cx + ux * reach + px * perpOff;
        const my = cy + uy * reach + py * perpOff;
        ctx.strokeStyle = 'rgba(255,205,40,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(mx, my);
        ctx.stroke();

        const cm = Math.max(1, Math.round(Math.hypot(s.x, s.y) * 110));
        const label = `${cm} cm`;
        ctx.font = `bold 13px ${FONTS.bold}`;
        const w = ctx.measureText(label).width + 16;
        ctx.fillStyle = 'rgba(12,24,38,0.94)';
        roundRectPath(ctx, mx - w / 2, my - 12, w, 24, 6);
        ctx.fill();
        ctx.strokeStyle = '#ffd34d';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = '#ffd34d';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, mx, my + 0.5);
      }
    }
    ctx.restore();
  }

  drawActors(game) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(game.fx.shakeX, game.fx.shakeY);

    // Thrower in hack or sliding out before release.
    if (game.phase === 'aim' || game.phase === 'charging' || game.phase === 'aiThinking') {
      const team = game.phase === 'aiThinking' ? 'teal' : 'crimson';
      drawThrower(ctx, toScreenX(THROWER_START_X - 0.2), toScreenY(0), team, 0, 'hack', 0);
    } else if (game.phase === 'delivery') {
      const u = 1 - (1 - game.deliveryProgress) ** 2;
      const wx = THROWER_START_X + (RELEASE_X - THROWER_START_X) * u;
      const team = game.deliveryTeam || 'crimson';
      // Hack slide groove on the ice.
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(toScreenX(THROWER_START_X), toScreenY(0) + 6);
      ctx.lineTo(toScreenX(wx), toScreenY(0) + 6);
      ctx.stroke();
      drawThrower(ctx, toScreenX(wx - 0.55), toScreenY(0), team, game.aimAngle, 'slide', u);
    } else if (game.phase === 'sliding' && (game.slideElapsed < 1.4 || game.showFollowThrough)) {
      const alpha = game.showFollowThrough ? 1 : Math.max(0, 1 - game.slideElapsed / 1.4);
      const tx = game.throwerOverride ? game.throwerOverride.x : RELEASE_X - 0.65;
      const ty = game.throwerOverride ? game.throwerOverride.y : 0;
      ctx.save();
      ctx.globalAlpha = alpha;
      drawThrower(ctx, toScreenX(tx), toScreenY(ty), game.deliveryTeam || 'crimson', game.aimAngle, 'follow', game.showFollowThrough ? 0.2 : game.slideElapsed);
      ctx.restore();
    }

    // Sweepers around any actively moving delivered stone (furious when sweeping).
    const d = game.deliveredStone;
    if (game.shotMode !== 'impact' && (game.phase === 'sliding' || game.shotMode === 'cover' || game.shotMode === 'delivery' || game.shotMode === 'final') && d && d.inPlay && stoneSpeed(d) > 0.05) {
      const g = game.computeBroomGeometry(d, game.time);
      const active = (d.team === 'crimson' ? game.sweeping : game.aiSweeping) || game.sweepersAlwaysActive;
      const animTime = active ? game.time : game.time * 0.08;
      const geom = active ? g : game.computeBroomGeometry(d, animTime);
      const b1x = toScreenX(geom.b1.wx);
      const b1y = toScreenY(geom.b1.wy);
      const b2x = toScreenX(geom.b2.wx);
      const b2y = toScreenY(geom.b2.wy);
      drawSweeper(ctx, toScreenX(geom.p1.wx), toScreenY(geom.p1.wy), b1x, b1y, d.team, animTime, 1);
      drawSweeper(ctx, toScreenX(geom.p2.wx), toScreenY(geom.p2.wy), b2x, b2y, d.team, animTime, -1);
    }
    ctx.restore();
  }

  drawParticlesAndCallouts(game) {
    const ctx = this.ctx;
    ctx.save();
    for (const p of game.fx.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.sx + game.fx.shakeX, p.sy + game.fx.shakeY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const c of game.fx.callouts) {
      ctx.globalAlpha = Math.min(1, c.life * 2);
      ctx.font = `bold 20px ${FONTS.display}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(15,25,40,0.8)';
      ctx.fillText(c.text, c.sx + 1, c.sy + 2);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.sx, c.sy);
    }
    ctx.restore();
  }

  // ---------------- HUD: Top scoreboard ----------------

  drawTopScoreboard(game) {
    const ctx = this.ctx;
    // Dark broadcast bar with metallic trim.
    const g = ctx.createLinearGradient(0, 0, 0, 88);
    g.addColorStop(0, '#15263b');
    g.addColorStop(1, '#0b1624');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, 88);
    ctx.fillStyle = '#d4a437';
    ctx.fillRect(0, 85, WIDTH, 2);
    ctx.fillStyle = 'rgba(90,210,255,0.35)';
    ctx.fillRect(0, 87, WIDTH, 1);

    // Club crest.
    ctx.save();
    ctx.beginPath();
    ctx.arc(34, 42, 21, 0, Math.PI * 2);
    const cg = ctx.createLinearGradient(15, 20, 52, 64);
    cg.addColorStop(0, '#ffe98a');
    cg.addColorStop(1, '#b57d18');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff5cc';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(34, 44, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#1c63d8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(34, 44, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f5fbff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(34, 44, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#dc1f38';
    ctx.fill();
    ctx.restore();

    text(ctx, 'GRANITE & GLORY', 60, 30, `bold 14px ${FONTS.display}`, '#ffd968');
    text(ctx, 'CURLING CLUB', 60, 52, `bold 11px ${FONTS.bold}`, '#7ef3f2');
    text(ctx, game.config.difficulty.toUpperCase(), 60, 70, `bold 9px ${FONTS.bold}`, '#8fa9c4');

    // END block.
    this.panel(212, 8, 112, 72, { accent: '#25c4c8', border: 'transparent' });
    text(ctx, 'END', 224, 23, `bold 12px ${FONTS.bold}`, '#ffd968');
    const endLabel = game.endNumber > game.matchEnds ? `EE` : `${game.endNumber}`;
    text(ctx, endLabel, 224, 53, `bold 34px ${FONTS.display}`, '#ffffff');
    text(ctx, game.endNumber > game.matchEnds ? 'EXTRA' : `of ${game.matchEnds}`, 268, 54, `bold 14px ${FONTS.bold}`, '#7ef3f2');

    // Hammer ownership shares the corresponding scorecard's team identity.
    const holder = TEAM_INFO[game.hammer];
    this.panel(330, 8, 150, 72, { accent: holder.color, border: 'transparent' });
    text(ctx, 'HAMMER', 342, 23, `bold 12px ${FONTS.bold}`, '#9fbad2');
    drawHammerIcon(ctx, 354, 53, 0.95, holder.light);
    text(ctx, game.hammer.toUpperCase(), 374, 54, `bold 17px ${FONTS.bold}`, holder.light);

    // SCORE block: two team cards with hammer icon beside team name + stone pips.
    text(ctx, 'SCORE', 496, 15, `bold 10px ${FONTS.bold}`, '#afc5dc');
    this.drawTeamScoreCard(game, 'crimson', 492, 21, 196, 59);
    this.drawTeamScoreCard(game, 'teal', 696, 21, 196, 59);

    // Whose-turn / phase indicator.
    this.panel(900, 8, 210, 72, { accent: game.phase === 'sliding' && game.deliveredStone ? TEAM_INFO[game.deliveredStone.team].color : '#25c4c8', border: 'transparent' });
    let turnTitle = 'CURLING';
    let turnSub = '';
    if (game.phase === 'title') {
      turnTitle = 'CLUBHOUSE';
      turnSub = 'Select ends & difficulty';
    } else if (game.phase === 'aim' || game.phase === 'charging') {
      turnTitle = 'YOUR TURN';
      turnSub = 'Crimson • aim & deliver';
    } else if (game.phase === 'aiThinking') {
      turnTitle = 'AI THINKING…';
      turnSub = 'Teal skip calling the shot';
    } else if (game.phase === 'delivery') {
      turnTitle = 'DELIVERING';
      turnSub = `${game.deliveryTeam === 'crimson' ? 'Crimson' : 'Teal'} from the hack`;
    } else if (game.phase === 'sliding') {
      turnTitle = game.sweeping || game.aiSweeping ? 'SWEEPING!' : 'STONE SLIDING';
      turnSub = game.deliveredStone && game.deliveredStone.team === 'crimson' ? 'Hold Space / mouse to sweep' : 'AI stone on the ice';
    } else if (game.phase === 'endSummary') {
      turnTitle = 'MEASURING';
      turnSub = `End ${game.endNumber} complete`;
    } else if (game.phase === 'gameOver') {
      turnTitle = 'FINAL';
      turnSub = `${game.winner === 'crimson' ? 'Crimson' : 'Teal'} wins the match`;
    }
    text(ctx, turnTitle, 1005, 34, `bold 17px ${FONTS.display}`, '#ffffff', 'center');
    text(ctx, turnSub, 1005, 60, `bold 12px ${FONTS.bold}`, '#9fd8ef', 'center');

    // Utility buttons: M sound, P pause, F fast.
    this.uiButton(game, 'sound', 1118, 14, 46, 48, '', { small: true });
    drawSpeakerIcon(ctx, 1141, 38, !game.sound.muted);
    text(ctx, 'M', 1141, 73, `bold 10px ${FONTS.bold}`, '#9fbad2', 'center');

    this.uiButton(game, 'pause', 1170, 14, 46, 48, '', { small: true });
    ctx.fillStyle = '#e8f6ff';
    ctx.fillRect(1188, 29, 4, 18);
    ctx.fillRect(1197, 29, 4, 18);
    text(ctx, 'P', 1193, 73, `bold 10px ${FONTS.bold}`, '#9fbad2', 'center');

    this.uiButton(game, 'fast', 1222, 14, 48, 48, '', { small: true, active: game.fastForward });
    text(ctx, '»', 1246, 37, `bold 28px ${FONTS.display}`, game.fastForward ? '#ffd34d' : '#e8f6ff', 'center');
    text(ctx, 'F', 1246, 73, `bold 10px ${FONTS.bold}`, '#9fbad2', 'center');
  }

  drawTeamScoreCard(game, team, x, y, w, h) {
    const ctx = this.ctx;
    const info = TEAM_INFO[team];
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 7);
    ctx.fillStyle = team === 'crimson' ? '#2b1320' : '#0e2830';
    ctx.fill();

    ctx.fillStyle = info.color;
    roundRectPath(ctx, x, y, 7, h, 3);
    ctx.fill();

    // Fixed hammer slot; reserve the existing right edge for large numerals.
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `bold 14px ${FONTS.bold}`;
    ctx.fillStyle = info.light;
    ctx.fillText(info.name.toUpperCase(), x + 14, y + 18, 88);
    if (game.hammer === team) drawHammerIcon(ctx, x + 118, y + 18, 0.86, '#ffd968');

    ctx.textAlign = 'center';
    ctx.font = `bold 40px ${FONTS.display}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(game.scores[team]), x + w - 24, y + 21, 44);

    // Stones remaining pips (8 circles: bright = remaining, dim = thrown).
    const rem = game.stonesRemaining(team);
    for (let i = 0; i < STONES_PER_TEAM; i++) {
      const px = x + 18 + i * 16;
      const py = y + 42;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = i < rem ? info.color : 'rgba(255,255,255,0.09)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = i < rem ? info.light : 'rgba(255,255,255,0.25)';
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------- Left delivery sidebar ----------------

  drawDeliverySidebar(game) {
    const ctx = this.ctx;
    const X = 10, Y = 98, W = 234, H = 520;
    this.panel(X, Y, W, H, { accent: '#d4a437' });
    text(ctx, 'DELIVERY CONTROL', X + 16, Y + 22, `bold 13px ${FONTS.display}`, '#ffd968');
    const throwTeam = game.phase === 'aiThinking' || (game.deliveryTeam === 'teal' && game.phase !== 'aim' && game.phase !== 'charging') ? 'teal' : 'crimson';
    ctx.fillStyle = TEAM_INFO[throwTeam].color;
    ctx.beginPath();
    ctx.arc(X + W - 22, Y + 22, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = TEAM_INFO[throwTeam].light;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Curl turn buttons.
    text(ctx, 'CURL TURN', X + 16, Y + 48, `bold 10px ${FONTS.bold}`, '#9fbad2');
    const interactive = game.phase === 'aim' || game.phase === 'charging';
    this.uiButton(game, 'curl:1', X + 14, Y + 60, 100, 40, '', { selected: game.curlTurn === 1, disabled: !interactive });
    drawCurlArrowIcon(ctx, X + 33, Y + 80, 1, game.curlTurn === 1 ? '#7ef3f2' : '#89a3bd');
    text(ctx, 'In-turn', X + 77, Y + 80, `bold 12px ${FONTS.bold}`, '#ffffff', 'center');

    this.uiButton(game, 'curl:-1', X + 120, Y + 60, 100, 40, '', { selected: game.curlTurn === -1, disabled: !interactive });
    drawCurlArrowIcon(ctx, X + 139, Y + 80, -1, game.curlTurn === -1 ? '#ff8da0' : '#89a3bd');
    text(ctx, 'Out-turn', X + 184, Y + 80, `bold 12px ${FONTS.bold}`, '#ffffff', 'center');
    text(ctx, 'A / Q  in-turn      D / E  out-turn', X + W / 2, Y + 113, `11px ${FONTS.bold}`, '#8fb4cf', 'center');

    // Target-weight readout box (label on first row, value + % cleanly separated).
    const label = game.phase === 'sliding' && game.lastThrowInfo ? game.lastThrowInfo.label : game.weightLabelForPower(game.power);
    if (game.shotMode !== 'house' && game.shotMode !== 'final') {
      ctx.save();
      roundRectPath(ctx, X + 14, Y + 126, W - 28, 60, 7);
      ctx.fillStyle = '#0c1e30';
      ctx.fill();
      ctx.strokeStyle = '#2a7ea6';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(ctx, 'TARGET WEIGHT', X + 24, Y + 138, `bold 9px ${FONTS.bold}`, '#7ef3f2');
      text(ctx, `${Math.round(game.power * 100)}%`, X + W - 26, Y + 139, `bold 12px ${FONTS.bold}`, '#ffffff', 'right');
      let lpx = 19;
      ctx.font = `bold ${lpx}px ${FONTS.bold}`;
      while (ctx.measureText(label).width > W - 62 && lpx > 12) {
        lpx -= 1;
        ctx.font = `bold ${lpx}px ${FONTS.bold}`;
      }
      ctx.fillStyle = '#ffd968';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, X + 24, Y + 164);
      ctx.restore();
    }

    // Weight preset chips.
    const presets = [
      { id: 'guard', label: 'Guard' },
      { id: 'draw', label: 'Draw' },
      { id: 'takeout', label: 'Hit' },
      { id: 'peel', label: 'Peel' },
    ];
    for (let i = 0; i < presets.length; i++) {
      const bx = X + 14 + i * 52;
      this.uiButton(game, `preset:${presets[i].id}`, bx, Y + 194, 48, 26, presets[i].label, {
        small: true, selected: label.toLowerCase().startsWith(presets[i].id), disabled: game.phase !== 'aim',
      });
    }

    // Power meter with draw / takeout / peel zones and button-weight marker.
    text(ctx, 'POWER / WEIGHT METER', X + 16, Y + 233, `bold 10px ${FONTS.bold}`, '#9fbad2');
    const mx = X + 16;
    const my = Y + 258;
    const mw = W - 32;
    const mh = 30;
    ctx.save();
    roundRectPath(ctx, mx, my, mw, mh, 5);
    ctx.clip();
    for (const z of WEIGHT_ZONES) {
      ctx.fillStyle = z.color;
      ctx.globalAlpha = 0.32;
      ctx.fillRect(mx + z.from * mw, my, (z.to - z.from) * mw, mh);
    }
    ctx.globalAlpha = 1;
    // Current fill level.
    const fillG = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    fillG.addColorStop(0, 'rgba(37,196,200,0.85)');
    fillG.addColorStop(0.5, 'rgba(242,118,45,0.85)');
    fillG.addColorStop(1, 'rgba(227,53,76,0.9)');
    ctx.fillStyle = fillG;
    ctx.fillRect(mx, my, game.power * mw, mh);

    // Suggested target notch on meter.
    const bxTick = mx + BUTTON_POWER * mw;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bxTick - 1, my, 2, mh);

    // Zone separators and labels.
    for (const z of WEIGHT_ZONES) {
      if (z.from > 0) {
        ctx.fillStyle = 'rgba(10,20,32,0.8)';
        ctx.fillRect(mx + z.from * mw - 1, my, 2, mh);
      }
      text(ctx, z.short, mx + ((z.from + z.to) / 2) * mw, my + mh / 2, `bold 9px ${FONTS.display}`, '#ffffff', 'center');
    }
    ctx.restore();

    // Outer meter border and needle.
    ctx.strokeStyle = game.phase === 'charging' ? '#ffd34d' : '#4d7fa3';
    ctx.lineWidth = game.phase === 'charging' ? 2.5 : 1.2;
    roundRectPath(ctx, mx, my, mw, mh, 5);
    ctx.stroke();
    const nx = mx + game.power * mw;
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(nx, my - 6);
    ctx.lineTo(nx - 6, my - 14);
    ctx.lineTo(nx + 6, my - 14);
    ctx.closePath();
    ctx.fill();

    text(ctx, 'Button target ▲', bxTick, my + mh + 12, `bold 9px ${FONTS.bold}`, '#bceeff', 'center');

    // Sweeping section.
    text(ctx, 'SWEEPING', X + 16, Y + 314, `bold 10px ${FONTS.bold}`, '#9fbad2');
    const canSweepNow = game.phase === 'sliding' && game.deliveredStone && game.deliveredStone.team === 'crimson' && game.deliveredStone.inPlay;
    ctx.save();
    roundRectPath(ctx, X + 14, Y + 324, W - 28, 52, 7);
    ctx.fillStyle = game.sweeping ? 'rgba(20,120,150,0.45)' : '#0d1e30';
    ctx.fill();
    ctx.strokeStyle = game.sweeping ? '#7ef3f2' : (canSweepNow ? '#ffd34d' : '#294f6e');
    ctx.lineWidth = game.sweeping || canSweepNow ? 2 : 1;
    ctx.stroke();
    text(
      ctx,
      game.sweeping ? 'BRUSHING HARD!' : canSweepNow ? 'HOLD SPACE TO SWEEP' : 'Sweep to carry & straighten',
      X + W / 2, Y + 342, `bold 12px ${FONTS.display}`, game.sweeping || canSweepNow ? '#ffd34d' : '#cfe9f8', 'center',
    );
    // Stamina bar.
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(X + 28, Y + 359, W - 56, 6);
    ctx.fillStyle = '#25c4c8';
    ctx.fillRect(X + 28, Y + 359, (W - 56) * game.sweepStamina, 6);
    ctx.restore();

    // Key legend.
    const legend = [
      ['Mouse / ← →', 'Aim line'],
      ['Space / LMB', 'Hold power, sweep'],
      ['F (hold)', 'Fast-forward slide'],
      ['P / Esc', 'Pause'],
      ['R', 'Restart match'],
    ];
    for (let i = 0; i < legend.length; i++) {
      const yy = Y + 398 + i * 23;
      text(ctx, legend[i][0], X + 16, yy, `bold 11px ${FONTS.bold}`, '#7ef3f2');
      text(ctx, legend[i][1], X + 104, yy, `11px ${FONTS.bold}`, '#c4dcee');
    }
  }

  // ---------------- Bottom bar: status + end-by-end scorecard ----------------

  drawBottomBar(game) {
    const ctx = this.ctx;
    // Left status & FGZ info card.
    this.panel(10, 630, 624, 80, { accent: '#25c4c8' });
    const fgActive = game.thrown.crimson + game.thrown.teal < FGZ_COUNT;
    const fgPipsX = 26;
    text(ctx, fgActive ? 'FREE GUARD ZONE ACTIVE' : 'FREE GUARD ZONE COMPLETE', fgPipsX, 650, `bold 11px ${FONTS.bold}`, fgActive ? '#ffd34d' : '#7d9bb8');
    for (let i = 0; i < FGZ_COUNT; i++) {
      ctx.beginPath();
      ctx.arc(fgPipsX + 8 + i * 18, 671, 5.5, 0, Math.PI * 2);
      const used = i < Math.min(FGZ_COUNT, game.thrown.crimson + game.thrown.teal);
      ctx.fillStyle = used ? '#25c4c8' : 'rgba(255,211,77,0.85)';
      ctx.fill();
    }
    text(
      ctx,
      fgActive ? 'First 5 rocks: guards between hog & tee (outside house) are protected.' : 'After 5 rocks, guards may be taken out freely.',
      fgPipsX + 106, 671, `11px ${FONTS.bold}`, '#c5e1f2',
    );

    // Instruction / last throw line.
    let hint = 'Aim with mouse • hold Space or mouse to charge power • release to throw';
    if (game.phase === 'sliding' && game.deliveredStone && game.deliveredStone.team === 'crimson') {
      hint = game.sweeping ? 'Sweeping reduces friction and straightens the curl!' : 'Hold Space / mouse button or wiggle mouse to sweep!';
    } else if (game.phase === 'aiThinking') hint = `Teal is reading the ice (${game.config.difficulty})…`;
    else if (game.phase === 'endSummary') hint = 'Check the counting stones — click Next End to continue';
    else if (game.phase === 'gameOver') hint = 'Press R for a rematch or click Rematch on the trophy card';
    text(ctx, hint, fgPipsX, 695, `bold 11px ${FONTS.bold}`, '#e8f6ff');

    // End-by-end scorecard table on right.
    this.drawEndByEndTable(game, 646, 630, 624, 80, false);
  }

  drawEndByEndTable(game, x, y, w, h, compact = true) {
    const ctx = this.ctx;
    this.panel(x, y, w, h, { accent: '#d4a437' });
    const labelW = Math.min(156, w * 0.25);
    const maxCols = Math.max(game.matchEnds, ...game.history.map((e) => e.end), game.endNumber > game.matchEnds ? game.endNumber : 0);
    const cols = [];
    for (let e = 1; e <= maxCols; e++) cols.push(e);
    const tailW = 58;
    const colW = Math.min(48, (w - labelW - tailW - 16) / Math.max(1, cols.length));
    const startX = x + 8;
    const colStart = startX + labelW;

    text(ctx, 'END', startX + 8, y + 16, `bold 10px ${FONTS.bold}`, '#ffd968');
    for (let i = 0; i < cols.length; i++) {
      const e = cols[i];
      const cx = colStart + i * colW + colW / 2;
      if (e === game.endNumber && game.phase !== 'gameOver') {
        ctx.fillStyle = 'rgba(37,196,200,0.16)';
        ctx.fillRect(colStart + i * colW, y + 6, colW, h - 12);
      }
      text(ctx, e > game.matchEnds ? 'EE' : String(e), cx, y + 16, `bold 11px ${FONTS.bold}`, e === game.endNumber ? '#7ef3f2' : '#ffd968', 'center');
    }
    text(ctx, 'SCORE', x + w - tailW / 2 - 4, y + 16, `bold 10px ${FONTS.bold}`, '#ffd968', 'center');

    const teams = ['crimson', 'teal'];
    for (let r = 0; r < 2; r++) {
      const team = teams[r];
      const ry = y + (compact ? 32 + r * 20 : 42 + r * 28);
      const info = TEAM_INFO[team];
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.arc(startX + 12, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      const tName = info.name.toUpperCase();
      text(ctx, tName, startX + 23, ry, `bold 12px ${FONTS.bold}`, '#ffffff');
      if (game.hammer === team) {
        ctx.font = `bold 12px ${FONTS.bold}`;
        drawHammerIcon(ctx, startX + 35 + ctx.measureText(tName).width, ry, 0.62);
      }

      for (let i = 0; i < cols.length; i++) {
        const e = cols[i];
        const entry = game.history.find((h) => h.end === e);
        const cx = colStart + i * colW + colW / 2;
        const val = entry ? (entry[team] === 0 ? '–' : String(entry[team])) : (e === game.endNumber && game.phase !== 'title' && game.phase !== 'gameOver' ? '•' : '');
        text(ctx, val, cx, ry, `bold 13px ${FONTS.bold}`, entry ? '#ffffff' : '#6d8cab', 'center');
      }
      text(ctx, String(game.scores[team]), x + w - tailW / 2 - 4, ry, `bold 16px ${FONTS.display}`, info.light, 'center');
    }
  }

  drawBroadcastBanner(game) {
    const b = game.banner;
    if (!b) return;
    const ctx = this.ctx;
    const alpha = b.persistent ? 1 : Math.min(1, b.timer / 0.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    const x = 456, y = 95, w = 548, h = 50;
    const compactWidth = ({
      cover: 252,
      aim: 360,
      impact: 240,
      house: 236,
    })[game.shotMode];
    const bannerW = compactWidth ? Math.min(w, compactWidth) : w;
    const centerX = x + w / 2;
    const bannerX = centerX - bannerW / 2;
    const compact = !!compactWidth;
    const accentX = compact ? bannerX : x;
    const iconX = compact ? bannerX + 26 : x + 30;
    const cx = compact ? bannerX + bannerW / 2 + 18 : centerX + 10;
    ctx.fillStyle = 'rgba(8,20,34,0.92)';
    roundRectPath(ctx, bannerX, y, bannerW, h, 10);
    ctx.fill();
    ctx.fillStyle = b.color;
    roundRectPath(ctx, accentX, y, 7, h, 3);
    ctx.fill();
    drawHammerIcon(ctx, iconX, y + 25, 0.95, b.color);

    // Short broadcast headline; retain overflow and existing secondary copy.
    const limit = bannerW - 86;
    const words = b.text.trim().split(/\s+/);
    let headline = words.shift();
    ctx.font = `bold 21px ${FONTS.display}`;
    while (words.length) {
      if (/^[—–•|]$/.test(words[0])) {
        words.shift();
        break;
      }
      const next = `${headline} ${words[0]}`;
      if (ctx.measureText(next.toUpperCase()).width > limit) break;
      headline = next;
      words.shift();
    }
    const detail = [words.join(' '), b.subtext].filter(Boolean).join('  •  ');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headline.toUpperCase(), cx, y + 18, limit);
    ctx.font = `bold 11px ${FONTS.bold}`;
    ctx.fillStyle = '#d6ecfa';
    ctx.fillText(detail, cx, y + 37, limit);
    ctx.restore();
  }

  drawFastBadge(game) {
    if (!game.fastForward) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#ffd34d';
    roundRectPath(ctx, 1018, 554, 120, 30, 8);
    ctx.fill();
    text(ctx, '» FAST 4x', 1078, 569, `bold 15px ${FONTS.display}`, '#102030', 'center');
    ctx.restore();
  }

  // ---------------- Panels & overlays ----------------

  panel(x, y, w, h, opts = {}) {
    const ctx = this.ctx;
    ctx.save();
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(20,38,58,0.95)');
    g.addColorStop(1, 'rgba(11,23,38,0.96)');
    roundRectPath(ctx, x, y, w, h, opts.radius || 9);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = opts.border || '#2d5678';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    if (opts.accent) {
      ctx.fillStyle = opts.accent;
      roundRectPath(ctx, x + 1, y, w - 2, 4, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  uiButton(game, id, x, y, w, h, label, opts = {}) {
    const ctx = this.ctx;
    this.buttons.push({ id, x, y, w, h, disabled: !!opts.disabled });
    const hover = !opts.disabled && game.mouseSX >= x && game.mouseSX <= x + w && game.mouseSY >= y && game.mouseSY <= y + h;
    ctx.save();
    ctx.globalAlpha = opts.disabled ? 0.45 : 1;
    roundRectPath(ctx, x, y, w, h, opts.radius || 6);
    if (opts.primary) {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, '#ffe17d');
      g.addColorStop(1, '#d99b20');
      ctx.fillStyle = g;
    } else if (opts.selected || opts.active) {
      ctx.fillStyle = opts.selected ? '#1b6d8c' : '#2b4d68';
    } else {
      ctx.fillStyle = hover ? '#274a6b' : '#172e46';
    }
    ctx.fill();
    ctx.strokeStyle = opts.primary ? '#fff4c4' : (opts.selected || opts.active) ? '#7ef3f2' : '#3d6a90';
    ctx.lineWidth = opts.primary ? 2 : 1.2;
    ctx.stroke();

    if (label) {
      let fs = opts.fontSize || 12;
      ctx.font = `${opts.bold === false ? '' : 'bold '}${fs}px ${FONTS.bold}`;
      while (ctx.measureText(label).width > w - 8 && fs > 9) {
        fs -= 1;
        ctx.font = `${opts.bold === false ? '' : 'bold '}${fs}px ${FONTS.bold}`;
      }
      ctx.fillStyle = opts.primary ? '#1a1204' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
    }
    ctx.restore();
  }

  drawEndSummaryPanel(game) {
    const ctx = this.ctx;
    const x = 266, y = 196, w = 328, h = 340;
    this.panel(x, y, w, h, { accent: '#ffd34d', border: '#ffd34d', radius: 12 });
    const end = game.history[game.history.length - 1];
    const res = game.endResult || { scoringTeam: null, points: 0, ranked: [] };
    text(ctx, `END ${game.endNumber} COMPLETE`, x + w / 2, y + 28, `bold 14px ${FONTS.display}`, '#ffd968', 'center');

    const headline = res.scoringTeam
      ? (res.scoringTeam !== end?.hammer ? `Steal of ${res.points}!` : `${TEAM_INFO[res.scoringTeam].name} scores ${res.points}!`)
      : 'Blanked end!';
    text(ctx, headline, x + w / 2, y + 60, `bold 24px ${FONTS.display}`, res.scoringTeam ? TEAM_INFO[res.scoringTeam].light : '#ffffff', 'center');

    text(ctx, res.scoringTeam ? 'Counting stones highlighted on ice' : 'Nothing biting the house — hammer stays', x + w / 2, y + 86, `12px ${FONTS.bold}`, '#c7e4f5', 'center');

    // Ranked stones table.
    text(ctx, 'CLOSEST TO THE BUTTON', x + 22, y + 110, `bold 10px ${FONTS.bold}`, '#8fb4cf');
    const ranked = res.ranked || [];
    if (ranked.length === 0) {
      text(ctx, 'No stones in the house', x + 22, y + 134, `13px ${FONTS.bold}`, '#7d9bb8');
    }
    for (let i = 0; i < Math.min(4, ranked.length); i++) {
      const item = ranked[i];
      const ry = y + 132 + i * 25;
      const info = TEAM_INFO[item.team];
      ctx.beginPath();
      ctx.arc(x + 32, ry, 7, 0, Math.PI * 2);
      ctx.fillStyle = info.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
      text(ctx, `${info.name} stone`, x + 48, ry, `bold 13px ${FONTS.bold}`, '#ffffff');
      if (res.countingStones.some((s) => s.id === item.id)) {
        text(ctx, 'COUNTS', x + 198, ry, `bold 9px ${FONTS.bold}`, '#ffd34d');
      }
      text(ctx, `${Math.max(1, Math.round(item.dist * 110))} cm`, x + w - 22, ry, `bold 13px ${FONTS.mono}`, info.light, 'right');
    }

    // Hammer pass line.
    ctx.fillStyle = 'rgba(255,211,77,0.1)';
    roundRectPath(ctx, x + 18, y + 238, w - 36, 34, 6);
    ctx.fill();
    drawHammerIcon(ctx, x + 40, y + 255, 0.8);
    const hammerMsg = game.shotMode === 'house'
      ? `Crimson wins ${game.scores.crimson}–${game.scores.teal}`
      : !res.scoringTeam
        ? `${TEAM_INFO[game.hammer].name} keeps hammer (blank)`
        : game.nextHammer === game.hammer
          ? `${TEAM_INFO[game.hammer].name} retains hammer`
          : `Hammer passes to ${TEAM_INFO[game.nextHammer].name}`;
    text(ctx, hammerMsg, x + 60, y + 255, `bold 13px ${FONTS.bold}`, '#ffd968');

    // Next button label.
    let btnLabel = 'Next End →';
    if (game.endNumber >= game.matchEnds) {
      btnLabel = game.scores.crimson === game.scores.teal ? 'Extra End →' : 'Final Result →';
    }
    this.uiButton(game, 'nextEnd', x + 34, y + 286, w - 68, 40, btnLabel, { primary: true, fontSize: 15 });
  }

  drawFinalPanel(game) {
    const ctx = this.ctx;
    const x = 262, y = 154, w = 384, h = 452;
    this.panel(x, y, w, h, { accent: '#ffd34d', border: '#ffd34d', radius: 14 });

    drawTrophy(ctx, x + w / 2, y + 88, 1.18, game.time);

    const winName = TEAM_INFO[game.winner || 'crimson'].name.toUpperCase();
    text(ctx, `${winName} WINS!`, x + w / 2, y + 180, `bold 32px ${FONTS.display}`, '#ffd34d', 'center');
    text(ctx, `${game.scores.crimson}  –  ${game.scores.teal}`, x + w / 2, y + 224, `bold 42px ${FONTS.display}`, '#ffffff', 'center');
    text(ctx, `CRIMSON vs TEAL • ${game.history.length} ENDS PLAYED`, x + w / 2, y + 254, `bold 11px ${FONTS.bold}`, '#9fd8ef', 'center');

    // Final score table inside trophy panel.
    const tx = x + 22, ty = y + 274, tw = w - 44;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRectPath(ctx, tx, ty, tw, 98, 8);
    ctx.fill();
    const cols = game.history.length;
    const labelW = 96;
    const cw = (tw - labelW - 46) / Math.max(1, cols);
    text(ctx, 'TEAM', tx + 10, ty + 16, `bold 10px ${FONTS.bold}`, '#ffd968');
    for (let i = 0; i < cols; i++) {
      text(ctx, game.history[i].end > game.matchEnds ? 'EE' : String(game.history[i].end), tx + labelW + i * cw + cw / 2, ty + 16, `bold 10px ${FONTS.bold}`, '#ffd968', 'center');
    }
    text(ctx, 'PTS', tx + tw - 24, ty + 16, `bold 10px ${FONTS.bold}`, '#ffd968', 'center');

    ['crimson', 'teal'].forEach((team, r) => {
      const ry = ty + 44 + r * 32;
      const info = TEAM_INFO[team];
      const fn = info.name.toUpperCase();
      text(ctx, fn, tx + 10, ry, `bold 12px ${FONTS.bold}`, info.light);
      if (game.hammer === team) {
        ctx.font = `bold 12px ${FONTS.bold}`;
        drawHammerIcon(ctx, tx + 21 + ctx.measureText(fn).width, ry, 0.58);
      }
      for (let i = 0; i < cols; i++) {
        const v = game.history[i][team];
        text(ctx, v ? String(v) : '–', tx + labelW + i * cw + cw / 2, ry, `bold 14px ${FONTS.bold}`, '#ffffff', 'center');
      }
      text(ctx, String(game.scores[team]), tx + tw - 24, ry, `bold 18px ${FONTS.display}`, info.light, 'center');
    });

    this.uiButton(game, 'rematch', x + 28, y + 392, w - 56, 40, 'Rematch (R)', { primary: true, fontSize: 15 });
  }

  drawPauseOverlay(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,10,20,0.7)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const x = 440, y = 170, w = 400, h = 380;
    this.panel(x, y, w, h, { accent: '#ffd34d', border: '#ffd34d' });
    text(ctx, 'PAUSED', x + w / 2, y + 50, `bold 38px ${FONTS.display}`, '#ffd34d', 'center');
    text(ctx, 'Granite & Glory Curling Club', x + w / 2, y + 84, `13px ${FONTS.bold}`, '#9fd8ef', 'center');

    this.uiButton(game, 'resume', x + 50, y + 116, w - 100, 44, 'Resume (P / Esc)', { primary: true, fontSize: 15 });
    this.uiButton(game, 'restart', x + 50, y + 172, w - 100, 40, 'Restart Match (R)', { fontSize: 14 });
    this.uiButton(game, 'help', x + 50, y + 222, w - 100, 40, 'How to Play (H)', { fontSize: 14 });
    this.uiButton(game, 'sound', x + 50, y + 272, w - 100, 40, `Sound: ${game.sound.muted ? 'OFF' : 'ON'} (M)`, { fontSize: 14 });
  }

  drawHowToPlay(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,10,20,0.84)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const x = 110, y = 54, w = 1060, h = 612;
    this.panel(x, y, w, h, { accent: '#25c4c8', border: '#25c4c8', radius: 14 });

    text(ctx, 'HOW TO PLAY CURLING', x + w / 2, y + 38, `bold 32px ${FONTS.display}`, '#ffd34d', 'center');
    text(ctx, 'Granite & Glory Clubhouse Guide — Crimson (you) vs Teal (AI)', x + w / 2, y + 72, `14px ${FONTS.bold}`, '#9fd8ef', 'center');

    const colW = 310;
    const cols = [x + 28, x + 376, x + 724];

    // Column 1: Delivery controls.
    drawCurlArrowIcon(ctx, cols[0] + 24, y + 114, 1, '#7ef3f2');
    text(ctx, 'DELIVERY CONTROLS', cols[0] + 48, y + 114, `bold 16px ${FONTS.display}`, '#7ef3f2');
    const c1 = [
      ['Mouse', 'Move over the ice to aim your throw.'],
      ['← / → arrows', 'Fine-tune the aim angle line.'],
      ['A / Q  &  D / E', 'Pick in-turn or out-turn curl (or click buttons).'],
      ['Hold Space / click', 'Charges the oscillating power meter.'],
      ['Release', 'Thrower slides out of the hack and delivers.'],
      ['Weight presets', 'Click Guard / Draw / Hit / Peel to line up.'],
      ['Draw to button', 'Land inside the rings for the best position.'],
    ];
    drawHelpBullets(ctx, c1, cols[0], y + 148, colW);

    // Column 2: Sweeping & physics.
    drawBroom(ctx, cols[1] + 18, y + 116, -0.2, 0.85);
    text(ctx, 'SWEEPING & ICE', cols[1] + 48, y + 114, `bold 16px ${FONTS.display}`, '#7ef3f2');
    const c2 = [
      ['Hold Space / mouse', 'While your stone slides to SWEEP it.'],
      ['Wiggle mouse', 'Also triggers sweeping for quick bursts.'],
      ['What sweeping does', 'Cuts friction ~24% and straightens curl.'],
      ['Watch the trail', 'Bright polished streaks show swept ice.'],
      ['Takeouts', 'Hit rocks hard: equal-mass collisions fly.'],
      ['Hog line rule', 'Short rocks that touched nothing are out.'],
      ['Side & back lines', 'Stones touching them are removed.'],
      ['Fast-forward', 'Hold F (or » button) for 4x slide speed.'],
    ];
    drawHelpBullets(ctx, c2, cols[1], y + 148, colW);

    // Column 3: Scoring, hammer and FGZ.
    drawHammerIcon(ctx, cols[2] + 24, y + 112, 1.1);
    text(ctx, 'SCORING & RULES', cols[2] + 48, y + 114, `bold 16px ${FONTS.display}`, '#7ef3f2');
    const c3 = [
      ['8 stones per team', 'Alternate throws; hammer team throws last.'],
      ['Scoring an end', 'Only stones touching the rings can score.'],
      ['Who scores', 'Closest rock scores 1 pt per stone closer.'],
      ['Hammer advantage', 'Blank end = keep hammer. Score = give it.'],
      ['Free Guard Zone', 'First 5 rocks protect guards in the FGZ.'],
      ['What is the FGZ?', 'Hog-to-tee zone outside the house rings.'],
      ['FGZ penalty', 'Removed guard: reset rocks, pull shot rock.'],
      ['Winning', 'Most points after 2/4/6 ends. Tie = extra.'],
    ];
    drawHelpBullets(ctx, c3, cols[2], y + 148, colW);

    this.uiButton(game, 'helpClose', x + w / 2 - 170, y + h - 64, 340, 42, 'Back to the Ice (Esc / H)', { primary: true, fontSize: 15 });
  }

  drawTitleScreen(game) {
    const ctx = this.ctx;
    // Soft dark vignette over the arena backdrop so the typography pops.
    const vg = ctx.createLinearGradient(0, 88, 0, HEIGHT);
    vg.addColorStop(0, 'rgba(5,14,26,0.48)');
    vg.addColorStop(0.55, 'rgba(5,14,26,0.6)');
    vg.addColorStop(1, 'rgba(5,14,26,0.72)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 88, WIDTH, HEIGHT - 88);

    // Big metallic headline over the ice.
    text(ctx, 'GRANITE & GLORY', WIDTH / 2 + 3, 170 + 4, `bold 78px ${FONTS.display}`, 'rgba(0,0,0,0.55)', 'center');
    const tg = ctx.createLinearGradient(0, 128, 0, 205);
    tg.addColorStop(0, '#fff6c9');
    tg.addColorStop(0.45, '#ffd34d');
    tg.addColorStop(1, '#c98b16');
    text(ctx, 'GRANITE & GLORY', WIDTH / 2, 170, `bold 78px ${FONTS.display}`, tg, 'center');
    text(ctx, 'C U R L I N G   C L U B', WIDTH / 2, 226, `bold 26px ${FONTS.display}`, '#7ef3f2', 'center');

    // Menu card.
    const mx = 330, my = 262, mw = 620, mh = 426;
    this.panel(mx, my, mw, mh, { accent: '#25c4c8', border: '#3d7ea6', radius: 16 });

    // Match length.
    text(ctx, 'MATCH LENGTH', mx + 34, my + 32, `bold 13px ${FONTS.display}`, '#9fd8ef');
    [2, 4, 6].forEach((n, i) => {
      this.uiButton(game, `ends:${n}`, mx + 34 + i * 126, my + 48, 114, 40, `${n} Ends`, { selected: game.config.ends === n, fontSize: 15 });
    });
    text(ctx, 'Ends in match', mx + 470, my + 68, `italic 12px ${FONTS.bold}`, '#9fbad2', 'center');

    // Difficulty.
    text(ctx, 'AI DIFFICULTY', mx + 34, my + 110, `bold 13px ${FONTS.display}`, '#9fd8ef');
    ['Club', 'League', 'Championship'].forEach((d, i) => {
      this.uiButton(game, `diff:${d}`, mx + 34 + i * 168, my + 126, 156, 40, d, { selected: game.config.difficulty === d, fontSize: 15 });
    });

    // Sound & help row.
    this.uiButton(game, 'sound', mx + 34, my + 186, 180, 38, `Sound: ${game.sound.muted ? 'Off' : 'On'} (M)`, { fontSize: 14 });
    this.uiButton(game, 'help', mx + 226, my + 186, 180, 38, 'How to Play (H)', { fontSize: 14 });
    text(ctx, 'Seed: offline', mx + 540, my + 205, `11px ${FONTS.bold}`, '#7d9bb8', 'center');

    // CTA button.
    this.uiButton(game, 'startMatch', mx + 34, my + 246, mw - 68, 58, 'PLAY MATCH  —  HIT THE ICE', { primary: true, fontSize: 20 });

    text(ctx, 'Crimson vs Teal  •  Mouse + Keyboard  •  100% offline, original WebAudio sound', WIDTH / 2, my + 334, `12px ${FONTS.bold}`, '#b8d8ee', 'center');
    text(ctx, 'Aim: mouse / ← →    Curl: A D / Q E    Power & Sweep: Space or hold click', WIDTH / 2, my + 360, `bold 13px ${FONTS.bold}`, '#7ef3f2', 'center');

    // Footer hint outside card.
    text(ctx, 'Press Enter or click Play to hit the ice', WIDTH / 2, my + mh + 20, `bold 14px ${FONTS.bold}`, '#ffd34d', 'center');
  }
}

function text(ctx, str, x, y, font, color, align = 'left') {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
}

function drawSpeakerIcon(ctx, x, y, on) {
  ctx.save();
  ctx.fillStyle = on ? '#7ef3f2' : '#7d93a8';
  ctx.beginPath();
  ctx.moveTo(x - 9, y - 4);
  ctx.lineTo(x - 4, y - 4);
  ctx.lineTo(x + 2, y - 9);
  ctx.lineTo(x + 2, y + 9);
  ctx.lineTo(x - 4, y + 4);
  ctx.lineTo(x - 9, y + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = on ? '#7ef3f2' : '#7d93a8';
  ctx.lineWidth = 2;
  if (on) {
    ctx.beginPath();
    ctx.arc(x + 3, y, 6, -0.8, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 3, y, 10, -0.8, 0.8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 5, y - 5);
    ctx.lineTo(x + 12, y + 5);
    ctx.moveTo(x + 12, y - 5);
    ctx.lineTo(x + 5, y + 5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHelpBullets(ctx, items, x, y, width) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const rowH = 47;
  for (let i = 0; i < items.length; i++) {
    const [head, desc] = items[i];
    const yy = y + i * rowH;
    ctx.font = `bold 13px ${FONTS.bold}`;
    ctx.fillStyle = '#ffd968';
    ctx.fillText(head, x, yy);
    ctx.font = `12px ${FONTS.bold}`;
    ctx.fillStyle = '#dceefb';
    let d = desc;
    while (ctx.measureText(d).width > width - 10 && d.length > 8) d = d.slice(0, -2);
    ctx.fillText(d, x + 4, yy + 19);
  }
}
