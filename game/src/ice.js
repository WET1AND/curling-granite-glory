// Pre-rendered static arena and curling sheet surfaces: pebble droplet texture,
// painted house rings, line markings, hack, glowing LED sponsor boards and crowd.

import {
  WIDTH, HEIGHT, SCALE, toScreenX, toScreenY,
  HOUSE_RINGS, SHEET_HALF_WIDTH, SHEET_LEFT_X, SHEET_RIGHT_X,
  HACK_X, NEAR_HOG_X, HOG_X, TEE_X, BACK_LINE_X, HOUSE_R, FONTS,
} from './config.js';
import { SeededRandom } from './random.js';
import { roundRectPath } from './sprites.js';

const SPONSORS = [
  { text: 'GRANITE & GLORY', fg: '#ffd568', bg: '#141f31' },
  { text: 'BUTTON CLUB', fg: '#65f2f0', bg: '#0e1c2b' },
  { text: 'NORTHSTAR ICE', fg: '#e8f4ff', bg: '#1b2d45' },
  { text: 'PEBBLE & PINE', fg: '#9ef5b8', bg: '#12252b' },
  { text: 'CURLING CLUB', fg: '#ff8a98', bg: '#231626' },
  { text: 'SILVER BROOM', fg: '#d8e9ff', bg: '#162338' },
];

export function buildArenaCanvas() {
  const c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = HEIGHT;
  const ctx = c.getContext('2d');
  const rng = new SeededRandom(77123);

  // Arena bowl floor and ambient light falloff.
  const bg = ctx.createLinearGradient(0, 88, 0, HEIGHT);
  bg.addColorStop(0, '#0b1626');
  bg.addColorStop(0.5, '#152840');
  bg.addColorStop(1, '#0a1422');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 88, WIDTH, HEIGHT - 88);

  // Crowd silhouettes above and below the boards, lit by arena glows.
  drawCrowdBand(ctx, rng, 90, 126, false);
  drawCrowdBand(ctx, rng, 574, 628, true);

  // Light halo pools on arena floor.
  for (const lx of [380, 660, 960, 1180]) {
    const g = ctx.createRadialGradient(lx, 140, 10, lx, 140, 260);
    g.addColorStop(0, 'rgba(130,210,255,0.075)');
    g.addColorStop(1, 'rgba(130,210,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(lx - 260, 88, 520, 460);
  }

  // LED sponsor boards (top and bottom runs).
  drawSponsorRun(ctx, 264, 128, 1012, 34, 0);
  drawSponsorRun(ctx, 264, 536, 1012, 34, 3);

  // Padded board walls with top rail bordering the sheet.
  ctx.fillStyle = '#243a52';
  ctx.fillRect(258, 162, 1018, 26);
  ctx.fillStyle = '#3d5b7c';
  ctx.fillRect(258, 162, 1018, 4);
  ctx.fillStyle = '#243a52';
  ctx.fillRect(258, 510, 1018, 26);
  ctx.fillStyle = '#3d5b7c';
  ctx.fillRect(258, 532, 1018, 4);

  // Left & right end bumpers behind the sheet.
  ctx.fillStyle = '#1b2d42';
  ctx.fillRect(250, 162, 12, 374);
  ctx.fillRect(1158, 162, 12, 374);

  // Arena overhead lamps along top corners.
  for (const x of [285, 520, 760, 1000, 1235]) {
    ctx.fillStyle = '#0b1420';
    ctx.fillRect(x - 18, 112, 36, 7);
    ctx.fillStyle = '#e9fbff';
    ctx.fillRect(x - 14, 117, 28, 3);
  }

  return c;
}

function drawCrowdBand(ctx, rng, y0, y1, flip) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(240, y0, 1040, y1 - y0);
  ctx.clip();
  const coats = ['#223650', '#2c2f52', '#3b2745', '#1c4250', '#4b2435', '#2d3d33', '#5c4623'];
  for (let row = 0; row < 3; row++) {
    const yy = flip ? y1 - row * 13 : y0 + 8 + row * 13;
    for (let x = 246 + (row % 2) * 8; x < 1275; x += 15) {
      const jx = x + rng.float(-2.5, 2.5);
      ctx.fillStyle = rng.pick(coats);
      ctx.beginPath();
      ctx.ellipse(jx, yy + (flip ? 5 : -4), 8.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `hsl(${rng.int(20, 38)}, 38%, ${rng.int(38, 66)}%)`;
      ctx.beginPath();
      ctx.arc(jx, yy - 3, 4.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Keep the crowd in the background of the broadcast exposure.
  ctx.fillStyle = 'rgba(5,12,22,0.65)';
  ctx.fillRect(240, y0, 1040, y1 - y0);
  ctx.restore();
}

function drawSponsorRun(ctx, x, y, w, h, offset) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 5);
  ctx.fillStyle = '#070d16';
  ctx.fill();
  ctx.strokeStyle = '#456482';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const count = 6;
  const segW = w / count;
  for (let i = 0; i < count; i++) {
    const sp = SPONSORS[(i + offset) % SPONSORS.length];
    const sx = x + i * segW;
    ctx.save();
    roundRectPath(ctx, sx + 3, y + 3, segW - 6, h - 6, 3);
    ctx.clip();
    ctx.fillStyle = sp.bg;
    ctx.fillRect(sx + 3, y + 3, segW - 6, h - 6);
    // Subtle LED scanlines.
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let ly = y + 4; ly < y + h - 4; ly += 3) ctx.fillRect(sx, ly, segW, 1);
    ctx.font = `bold 14px ${FONTS.bold}`;
    ctx.fillStyle = sp.fg;
    ctx.globalAlpha *= 0.62;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sp.text, sx + segW / 2, y + h / 2 + 1);
    ctx.restore();
  }
  ctx.restore();
}

export function buildIceCanvas() {
  const c = document.createElement('canvas');
  c.width = WIDTH;
  c.height = HEIGHT;
  const ctx = c.getContext('2d');
  const rng = new SeededRandom(42071);

  const ix = toScreenX(SHEET_LEFT_X);
  const ir = toScreenX(SHEET_RIGHT_X);
  const itop = toScreenY(-SHEET_HALF_WIDTH);
  const ibot = toScreenY(SHEET_HALF_WIDTH);
  const iw = ir - ix;
  const ih = ibot - itop;

  // Sheet ice base with cool centre and arena reflection gradient.
  const iceGrad = ctx.createLinearGradient(0, itop, 0, ibot);
  iceGrad.addColorStop(0, '#c5e3f2');
  iceGrad.addColorStop(0.12, '#e3f4fc');
  iceGrad.addColorStop(0.5, '#f2fbff');
  iceGrad.addColorStop(0.88, '#e1f2fb');
  iceGrad.addColorStop(1, '#bdddee');
  ctx.fillStyle = iceGrad;
  ctx.fillRect(ix, itop, iw, ih);

  // Longitudinal pebble & skate sheen streaks along the sheet direction.
  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, itop, iw, ih);
  ctx.clip();
  for (let i = 0; i < 260; i++) {
    const y = rng.float(itop, ibot);
    const x = rng.float(ix, ir - 160);
    const len = rng.float(60, 380);
    ctx.strokeStyle = rng.next() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(140,195,222,0.08)';
    ctx.lineWidth = rng.float(0.6, 1.8);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + rng.float(-1.2, 1.2));
    ctx.stroke();
  }
  // Pebble droplets: tiny shadow + specular dot per pebble.
  for (let i = 0; i < 7200; i++) {
    const px = rng.float(ix, ir);
    const py = rng.float(itop, ibot);
    ctx.fillStyle = 'rgba(95,155,185,0.14)';
    ctx.beginPath();
    ctx.arc(px + 0.6, py + 0.8, 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(px, py, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }

  // House glow halo ("glowing house") beneath the painted rings.
  const hx = toScreenX(0);
  const hy = toScreenY(0);
  const halo = ctx.createRadialGradient(hx, hy, HOUSE_RINGS[0].r * SCALE * 0.7, hx, hy, 150);
  halo.addColorStop(0, 'rgba(80,210,255,0.13)');
  halo.addColorStop(0.55, 'rgba(110,225,255,0.07)');
  halo.addColorStop(1, 'rgba(110,225,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(hx - 160, hy - 160, 320, 320);

  // Line helper across sheet width.
  const drawCrossLine = (wx, width, color, label = null) => {
    const sx = toScreenX(wx);
    ctx.fillStyle = color;
    ctx.fillRect(sx - width / 2, itop, width, ih);
    if (label) {
      ctx.save();
      ctx.fillStyle = 'rgba(35,80,110,0.72)';
      ctx.font = `bold 9px ${FONTS.bold}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, sx, itop + 11);
      ctx.restore();
    }
  };

  // Near hog line, far hog line, tee line, back line.
  drawCrossLine(NEAR_HOG_X, 3, 'rgba(205,42,62,0.55)');
  drawCrossLine(HOG_X, 6, '#d9273e', 'HOG LINE');
  drawCrossLine(TEE_X, 3.5, '#d9273e');
  drawCrossLine(BACK_LINE_X, 4, '#d9273e', 'BACK LINE');

  // Centre line running down the length of the sheet.
  ctx.fillStyle = 'rgba(210,35,58,0.8)';
  ctx.fillRect(ix, hy - 1.4, iw, 2.8);

  // Sidelines.
  ctx.fillStyle = '#23568c';
  ctx.fillRect(ix, itop, iw, 3);
  ctx.fillRect(ix, ibot - 3, iw, 3);

  // FGZ subtle boundary ticks on sidelines between hog and tee lines.
  const fgStart = toScreenX(HOG_X);
  const fgEnd = toScreenX(TEE_X - HOUSE_R);
  ctx.fillStyle = 'rgba(210,145,25,0.55)';
  for (let fx = fgStart; fx < fgEnd; fx += 18) {
    ctx.fillRect(fx, itop + 3, 9, 2);
    ctx.fillRect(fx, ibot - 5, 9, 2);
  }
  ctx.save();
  ctx.fillStyle = 'rgba(40,100,135,0.42)';
  ctx.font = `bold 10px ${FONTS.bold}`;
  ctx.textAlign = 'center';
  ctx.fillText('FREE GUARD ZONE', (fgStart + fgEnd) / 2, itop + 24);
  ctx.fillText('FREE GUARD ZONE', (fgStart + fgEnd) / 2, ibot - 18);
  ctx.restore();

  // House rings painted on top of lines (authentic: tee line visible faintly over rings).
  for (const ring of HOUSE_RINGS) {
    const rr = ring.r * SCALE;
    ctx.beginPath();
    ctx.arc(hx, hy, rr, 0, Math.PI * 2);
    ctx.fillStyle = ring.color;
    ctx.shadowColor = 'rgba(10,30,55,0.16)';
    ctx.shadowBlur = ring.r === HOUSE_R ? 5 : 0;
    ctx.shadowOffsetY = ring.r === HOUSE_R ? 1 : 0;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(8,34,66,0.55)';
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = ring.edge;
    ctx.stroke();
    // Crisp inner highlight for a painted-on-ice feel.
    ctx.beginPath();
    ctx.arc(hx, hy, rr - 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.44)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Keep the tee reference visible without tinting the centre pin.
  ctx.fillStyle = 'rgba(210,35,58,0.24)';
  ctx.fillRect(hx - 1, hy - HOUSE_R * SCALE, 2, HOUSE_R * SCALE * 2);

  // Centre pin dot on button.
  ctx.beginPath();
  ctx.arc(hx, hy, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#143e76';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Hack rubber blocks (two footholds straddling the centre line).
  const hackSX = toScreenX(HACK_X);
  for (const dy of [-13, 7]) {
    ctx.fillStyle = 'rgba(8,20,32,0.3)';
    roundRectPath(ctx, hackSX - 11, hy + dy + 2, 24, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#1c2733';
    roundRectPath(ctx, hackSX - 12, hy + dy, 24, 8, 2);
    ctx.fill();
    ctx.fillStyle = '#4b5d70';
    ctx.fillRect(hackSX - 10, hy + dy + 1, 20, 2);
  }

  // Outer edge shadow of sheet on boards.
  ctx.strokeStyle = 'rgba(20,60,90,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ix + 1, itop + 1, iw - 2, ih - 2);

  ctx.restore();
  return { canvas: c, bounds: { ix, ir, itop, ibot } };
}

// Animated arena light sheen sweeping across the ice (drawn per frame, additive).
export function drawIceSheen(ctx, time, bounds) {
  const { ix, ir, itop, ibot } = bounds;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ix, itop, ir - ix, ibot - itop);
  ctx.clip();
  const sweepX = ix + ((time * 55) % ((ir - ix) + 500)) - 250;
  const g = ctx.createLinearGradient(sweepX - 120, itop, sweepX + 120, ibot);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.065)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(ix, itop, ir - ix, ibot - itop);
  ctx.restore();
}
