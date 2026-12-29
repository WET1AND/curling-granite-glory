// Visual effects: polished brush trail streaks on the ice, ice spray particles,
// camera micro-shake, floating callouts and ambient light sparkles.

import { toScreenX, toScreenY } from './config.js';

export class Effects {
  constructor(rng) {
    this.rng = rng;
    this.trail = [];        // polished brush streaks: { x1, y1, x2, y2 (world), life, maxLife, width, pinned }
    this.particles = [];    // ice crystals: { sx, sy, vx, vy, life, maxLife, size, color }
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.callouts = [];     // { text, sx, sy, life, color }
  }

  clearTrails() {
    this.trail.length = 0;
  }

  clearAll() {
    this.trail.length = 0;
    this.particles.length = 0;
    this.callouts.length = 0;
    this.shakeMag = 0;
  }

  addBrushStreak(x1, y1, x2, y2, width = 26, life = 15, pinned = false) {
    this.trail.push({ x1, y1, x2, y2, width, life, maxLife: life, pinned });
    if (this.trail.length > 1800) this.trail.splice(0, this.trail.length - 1800);
  }

  spawnSprayWorld(wx, wy, count = 10, speed = 3.5, dirAngle = null) {
    const sx = toScreenX(wx);
    const sy = toScreenY(wy);
    for (let i = 0; i < count; i++) {
      const a = dirAngle === null ? this.rng.float(0, Math.PI * 2) : dirAngle + this.rng.float(-0.9, 0.9);
      const sp = this.rng.float(30, speed * 60);
      const life = this.rng.float(0.35, 0.95);
      this.particles.push({
        sx,
        sy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life,
        maxLife: life,
        size: this.rng.float(1.2, 3.4),
        color: this.rng.next() < 0.3 ? '#bff6ff' : '#ffffff',
      });
    }
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  }

  collisionBurst(wx, wy, impact) {
    const n = Math.min(55, Math.round(14 + impact * 10));
    this.spawnSprayWorld(wx, wy, n, Math.min(8, 3 + impact));
    this.shakeMag = Math.min(8, Math.max(this.shakeMag, impact * 1.35));
    if (impact > 2.4) {
      this.callouts.push({
        text: impact > 4 ? 'CRACK!' : 'CLACK!',
        sx: toScreenX(wx),
        sy: toScreenY(wy) - 26,
        life: 0.75,
        color: '#ffd76a',
      });
    }
  }

  update(dt, pinTrails = false) {
    if (!pinTrails) {
      for (let i = this.trail.length - 1; i >= 0; i--) {
        const t = this.trail[i];
        if (!t.pinned) t.life -= dt;
        if (t.life <= 0) this.trail.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.sx += p.vx * dt;
      p.sy += p.vy * dt;
      const damp = Math.exp(-5.5 * dt);
      p.vx *= damp;
      p.vy *= damp;
    }
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.sy -= 22 * dt;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }
    if (this.shakeMag > 0.05) {
      this.shakeX = this.rng.float(-this.shakeMag, this.shakeMag);
      this.shakeY = this.rng.float(-this.shakeMag, this.shakeMag);
      this.shakeMag *= Math.exp(-14 * dt);
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }
}
