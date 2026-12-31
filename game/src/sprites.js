// Pre-rendered granite stone sprites and vector helpers for curlers, brooms,
// hammer icon, curl arrows and the championship trophy.

import { TEAM_INFO, FONTS } from './config.js';
import { SeededRandom } from './random.js';

const spriteCache = new Map();

export function getStoneBodySprite(team) {
  if (spriteCache.has(team)) return spriteCache.get(team);
  const size = 140;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const R = 62;
  const info = TEAM_INFO[team];

  // Outer polished granite rim / running band.
  const rimGrad = ctx.createRadialGradient(cx - 18, cy - 20, R * 0.2, cx, cy, R);
  rimGrad.addColorStop(0, '#6d7f8e');
  rimGrad.addColorStop(0.82, '#354656');
  rimGrad.addColorStop(0.91, '#879baa');
  rimGrad.addColorStop(1, '#101c29');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Rich team-tinted granite body with radial bevel.
  const bodyR = R - 7;
  const bodyGrad = ctx.createRadialGradient(cx - 16, cy - 20, 6, cx, cy, bodyR);
  if (team === 'crimson') {
    bodyGrad.addColorStop(0, '#f24760');
    bodyGrad.addColorStop(0.55, '#c91933');
    bodyGrad.addColorStop(1, '#7d0b1d');
  } else {
    bodyGrad.addColorStop(0, '#2ad7d5');
    bodyGrad.addColorStop(0.55, '#0f9ea3');
    bodyGrad.addColorStop(1, '#065159');
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, bodyR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, size, size);

  // Granite mineral speckles (deterministic seed so every load looks identical).
  const rng = new SeededRandom(team === 'crimson' ? 9142 : 5517);
  const tones = team === 'crimson'
    ? ['rgba(40,4,12,0.5)', 'rgba(255,190,200,0.4)', 'rgba(120,10,30,0.45)', 'rgba(255,255,255,0.22)']
    : ['rgba(2,36,44,0.5)', 'rgba(205,255,255,0.4)', 'rgba(6,90,98,0.45)', 'rgba(255,255,255,0.22)'];
  for (let i = 0; i < 950; i++) {
    const a = rng.float(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next()) * bodyR;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    ctx.fillStyle = tones[i % tones.length];
    const s = rng.float(0.8, 2.6);
    ctx.fillRect(px, py, s, s * rng.float(0.7, 1.4));
  }
  ctx.restore();

  // Inner ring plate mount shadow.
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fill();

  spriteCache.set(team, c);
  return c;
}

export function drawStone(ctx, s, sx, sy, pxRadius, time = 0, options = {}) {
  const { highlight = false, highlightColor = '#ffd34d', alpha = 1, ghost = false } = options;
  const R = pxRadius;
  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft contact shadow.
  if (!ghost) {
    const x = sx + R * 0.22, y = sy + R * 0.3;
    const contact = ctx.createRadialGradient(x, y, 0, x, y, R * 1.12);
    contact.addColorStop(0, 'rgba(5,19,35,0.62)');
    contact.addColorStop(0.72, 'rgba(7,26,46,0.44)');
    contact.addColorStop(1, 'rgba(12,38,62,0)');
    ctx.beginPath();
    ctx.ellipse(sx + R * 0.22, sy + R * 0.3, R * 1.12, R * 1.02, 0, 0, Math.PI * 2);
    ctx.fillStyle = contact;
    ctx.fill();
  }

  // Outer dark separating outline so stones read against any ring colour.
  ctx.beginPath();
  ctx.arc(sx, sy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(5,14,26,0.9)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Granite body rotated with stone angle so spin is visible.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(s.angle || 0);
  const body = getStoneBodySprite(s.team);
  ctx.drawImage(body, -R * 1.13, -R * 1.13, R * 2.26, R * 2.26);

  // Curved handle: neck stem + grip bar + chrome bolt.
  const info = TEAM_INFO[s.team];
  ctx.save();
  ctx.rotate(Math.PI * 0.15);
  ctx.fillStyle = 'rgba(3,12,22,0.58)';
  roundRectPath(ctx, -R * 0.62, -R * 0.2 + 2, R * 1.24, R * 0.4, R * 0.18);
  ctx.fill();
  const hGrad = ctx.createLinearGradient(0, -R * 0.24, 0, R * 0.24);
  hGrad.addColorStop(0, '#ffffff');
  hGrad.addColorStop(0.24, info.light);
  hGrad.addColorStop(0.58, info.color);
  hGrad.addColorStop(1, info.dark);
  ctx.fillStyle = hGrad;
  roundRectPath(ctx, -R * 0.64, -R * 0.22, R * 1.28, R * 0.44, R * 0.2);
  ctx.fill();
  ctx.strokeStyle = '#091929';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Highlight stripe along handle grip.
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  roundRectPath(ctx, -R * 0.48, -R * 0.15, R * 0.96, R * 0.1, 2);
  ctx.fill();
  ctx.restore();

  // Chrome bolt in handle centre.
  const bolt = ctx.createRadialGradient(-1, -1, 0.5, 0, 0, R * 0.16);
  bolt.addColorStop(0, '#ffffff');
  bolt.addColorStop(0.6, '#b9c8d4');
  bolt.addColorStop(1, '#566674');
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = bolt;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,28,43,0.88)';
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.restore();

  // Fixed arena specular highlight (light from upper-left).
  const spec = ctx.createRadialGradient(sx - R * 0.36, sy - R * 0.4, 0.5, sx - R * 0.36, sy - R * 0.4, R * 0.75);
  spec.addColorStop(0, 'rgba(255,255,255,0.23)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.beginPath();
  ctx.arc(sx, sy, R * 0.93, 0, Math.PI * 2);
  ctx.fillStyle = spec;
  ctx.fill();

  if (highlight) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    ctx.beginPath();
    ctx.arc(sx, sy, R + 4 + pulse * 2, 0, Math.PI * 2);
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.restore();
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function strokeShaft(ctx, width) {
  ctx.strokeStyle = '#112339';
  ctx.lineWidth = width + 1.8;
  ctx.stroke();
  ctx.strokeStyle = '#ffcf57';
  ctx.lineWidth = width;
  ctx.stroke();
}

// Top-down curling broom lying at target point (or held by a sweeper).
export function drawBroom(ctx, sx, sy, angle, scale = 1) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  // Shaft
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(38, -6);
  strokeShaft(ctx, 2.6);
  // Broom head shadow + pad
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRectPath(ctx, -10, -4, 22, 10, 3);
  ctx.fill();
  ctx.fillStyle = '#ffbf22';
  roundRectPath(ctx, -11, -5, 22, 7, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#112339';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#101e30';
  ctx.fillRect(-10, 1, 20, 3.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-9, -4, 18, 1.5);
  ctx.restore();
}

// Sweeper figure positioned beside a broom head; bristles scrub rapidly.
export function drawSweeper(ctx, sx, sy, broomSX, broomSY, team, time, side = 1) {
  const info = TEAM_INFO[team];
  const scrub = Math.sin(time * 44 + side * 2) * 6;
  const bx = broomSX;
  const by = broomSY + scrub;

  // Spray of ice directly at broom head handled by FX; draw broom first under hands.
  ctx.save();
  ctx.save();
  ctx.translate(bx, by);
  ctx.scale(1, 0.4);
  const shine = ctx.createRadialGradient(0, 0, 0, 0, 0, 32);
  shine.addColorStop(0, 'rgba(255,255,255,0.96)');
  shine.addColorStop(0.44, 'rgba(240,255,255,0.76)');
  shine.addColorStop(0.68, 'rgba(98,206,246,0.28)');
  shine.addColorStop(1, 'rgba(98,206,246,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(-32, -32, 64, 64);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(sx, sy + side * 4);
  ctx.lineTo(bx, by);
  strokeShaft(ctx, 3);

  ctx.fillStyle = '#ffbf22';
  roundRectPath(ctx, bx - 10, by - 3.5, 20, 7, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#102239';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fff9d7';
  ctx.fillRect(bx - 8, by - 2.6, 16, 1.4);
  ctx.fillStyle = '#101e30';
  ctx.fillRect(bx - 9, by + 1, 18, 3);
  ctx.restore();

  // Curler torso leaning in from the side.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(8,20,35,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 6, 12, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const angle = Math.atan2(by - sy, bx - sx);
  ctx.rotate(angle);
  // Legs / stance
  ctx.fillStyle = '#1b2635';
  roundRectPath(ctx, -16, -7, 12, 5, 2);
  ctx.fill();
  roundRectPath(ctx, -16, 2, 12, 5, 2);
  ctx.fill();

  // Jersey torso
  const g = ctx.createRadialGradient(-3, -4, 1, 0, 0, 13);
  g.addColorStop(0, info.light);
  g.addColorStop(0.45, info.color);
  g.addColorStop(1, info.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#102237';
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // White shoulder stripe
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-3, -9, 2.5, 18);

  // Head with cap
  ctx.fillStyle = '#f1c29b';
  ctx.beginPath();
  ctx.arc(5, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = info.dark;
  ctx.beginPath();
  ctx.arc(4, 0, 5.2, Math.PI * 0.4, Math.PI * 1.6);
  ctx.fill();

  // Arms reaching toward broom
  ctx.beginPath();
  ctx.moveTo(3, -7);
  ctx.lineTo(14, -3);
  ctx.moveTo(3, 7);
  ctx.lineTo(14, 3);
  ctx.strokeStyle = '#102237';
  ctx.lineWidth = 5.6;
  ctx.stroke();
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

// Thrower sliding out of the hack with the stone (or in follow-through pose).
export function drawThrower(ctx, sx, sy, team, aimAngle, phase = 'slide', progress = 0) {
  const info = TEAM_INFO[team];
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(aimAngle);

  ctx.fillStyle = 'rgba(8,20,35,0.25)';
  ctx.beginPath();
  ctx.ellipse(-4, 5, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trailing leg extended behind on the slider.
  ctx.fillStyle = '#1a2534';
  const trailLen = phase === 'hack' ? 10 : 22;
  roundRectPath(ctx, -12 - trailLen, 4, trailLen + 8, 7, 3);
  ctx.fill();
  ctx.fillStyle = '#dce6ef';
  roundRectPath(ctx, -14 - trailLen, 5, 5, 7, 2);
  ctx.fill();

  // Leading foot forward.
  ctx.fillStyle = '#1a2534';
  roundRectPath(ctx, 8, 8, 11, 6, 2);
  ctx.fill();

  // Torso leaning forward.
  const g = ctx.createLinearGradient(-12, -10, 14, 10);
  g.addColorStop(0, info.light);
  g.addColorStop(0.5, info.color);
  g.addColorStop(1, info.dark);
  ctx.fillStyle = g;
  roundRectPath(ctx, -11, -10, 26, 20, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, -9, 3, 18);

  // Head / cap at front of shoulders.
  ctx.fillStyle = '#f1c29b';
  ctx.beginPath();
  ctx.arc(14, -1, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = info.dark;
  ctx.beginPath();
  ctx.arc(13, -1, 5.6, Math.PI * 0.45, Math.PI * 1.55);
  ctx.fill();

  // Balance broom held out to the left side.
  ctx.strokeStyle = '#e2bc73';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(10, -9);
  ctx.lineTo(30, -30);
  ctx.stroke();
  ctx.fillStyle = '#f4b62a';
  ctx.save();
  ctx.translate(30, -30);
  ctx.rotate(-0.5);
  ctx.fillRect(-8, -2, 16, 4);
  ctx.restore();

  // Throwing arm reaching forward to stone handle.
  if (phase !== 'follow' || progress < 0.4) {
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(8, 7);
    ctx.lineTo(24, 2);
    ctx.stroke();
  }
  ctx.restore();
}

// Skip figure standing at the house holding a broom upright (top-down with signal arm).
export function drawSkipAtHouse(ctx, sx, sy, team, time) {
  const info = TEAM_INFO[team];
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(8,20,35,0.25)';
  ctx.beginPath();
  ctx.ellipse(3, 5, 13, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body facing the sheet (left).
  const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, 13);
  g.addColorStop(0, info.light);
  g.addColorStop(1, info.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(-2, -10, 3, 20);

  // Head & cap
  ctx.fillStyle = '#efc19b';
  ctx.beginPath();
  ctx.arc(-5, 0, 5.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = info.dark;
  ctx.beginPath();
  ctx.arc(-4.5, 0, 5.3, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.fill();

  // Signal arm pointing toward target line + broom upright beside skip.
  const wave = Math.sin(time * 2.4) * 3;
  ctx.strokeStyle = info.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-4, -8);
  ctx.lineTo(-19, -16 + wave);
  ctx.stroke();
  ctx.strokeStyle = '#d8b16a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(4, 8);
  ctx.lineTo(8, -22);
  ctx.stroke();
  ctx.fillStyle = '#f4b62a';
  ctx.fillRect(3, -26, 10, 5);
  ctx.restore();
}

export function drawHammerIcon(ctx, x, y, scale = 1, color = '#ffd34d') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(-0.55);
  ctx.fillStyle = '#c98a3c';
  roundRectPath(ctx, -2.5, -2, 5, 22, 2);
  ctx.fill();
  const g = ctx.createLinearGradient(-11, -10, 11, 0);
  g.addColorStop(0, '#fff1a8');
  g.addColorStop(0.5, color);
  g.addColorStop(1, '#b57d18');
  ctx.fillStyle = g;
  roundRectPath(ctx, -11, -9, 22, 10, 3);
  ctx.fill();
  ctx.strokeStyle = '#6e4b0b';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawCurlArrowIcon(ctx, cx, cy, turn, color = '#7ef3f2') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.62, 0.62);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Path travelling right then curving up (turn -1) or down (turn +1).
  ctx.moveTo(-26, -turn * 12);
  ctx.quadraticCurveTo(2, -turn * 12, 24, turn * 10);
  ctx.stroke();
  const ex = 24;
  const ey = turn * 10;
  const a = Math.atan2(turn * 22, 22);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ex + Math.cos(a) * 7, ey + Math.sin(a) * 7);
  ctx.lineTo(ex + Math.cos(a + 2.5) * 7, ey + Math.sin(a + 2.5) * 7);
  ctx.lineTo(ex + Math.cos(a - 2.5) * 7, ey + Math.sin(a - 2.5) * 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawTrophy(ctx, cx, cy, scale = 1, time = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Radiant glow behind cup.
  const glow = ctx.createRadialGradient(0, -10, 5, 0, -10, 95);
  glow.addColorStop(0, 'rgba(255,210,80,0.42)');
  glow.addColorStop(1, 'rgba(255,210,80,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-100, -110, 200, 210);

  // Sparkles around cup.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + time * 0.6;
    const r = 68 + Math.sin(time * 3 + i) * 6;
    const sx = Math.cos(a) * r;
    const sy = Math.sin(a) * r - 10;
    ctx.fillStyle = i % 2 ? '#fff6c4' : '#ffd34d';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const gold = ctx.createLinearGradient(-40, 0, 40, 0);
  gold.addColorStop(0, '#b57d18');
  gold.addColorStop(0.28, '#ffe27a');
  gold.addColorStop(0.52, '#fff6c9');
  gold.addColorStop(0.78, '#e5b42e');
  gold.addColorStop(1, '#9c6b10');

  // Handles
  ctx.strokeStyle = gold;
  ctx.lineWidth = 7;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * 28, -26, 16, side === -1 ? Math.PI * 0.5 : -Math.PI * 0.5, side === -1 ? Math.PI * 1.5 : Math.PI * 0.5, false);
    ctx.stroke();
  }

  // Cup bowl
  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.moveTo(-32, -48);
  ctx.lineTo(32, -48);
  ctx.bezierCurveTo(34, -16, 20, 0, 8, 4);
  ctx.lineTo(-8, 4);
  ctx.bezierCurveTo(-20, 0, -34, -16, -32, -48);
  ctx.closePath();
  ctx.fill();

  // Stem & base
  ctx.fillRect(-5, 2, 10, 16);
  roundRectPath(ctx, -24, 16, 48, 11, 3);
  ctx.fill();
  roundRectPath(ctx, -28, 25, 56, 7, 2);
  ctx.fillStyle = '#7a4e0e';
  ctx.fill();

  // Tiny curling stone emblem on cup
  ctx.fillStyle = '#9c6b10';
  ctx.beginPath();
  ctx.arc(0, -25, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3b8';
  ctx.beginPath();
  ctx.arc(0, -25, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
