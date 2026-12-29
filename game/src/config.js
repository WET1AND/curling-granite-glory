// Shared constants: logical screen layout, world geometry, physics and rule tuning.
// World coordinates use origin at the tee (button centre), +x toward the back line,
// +y toward the bottom of the screen. 1 world unit = SCALE pixels on screen.

export const WIDTH = 1280;
export const HEIGHT = 720;
export const SCALE = 44;
export const TEE_SCREEN_X = 1000;
export const TEE_SCREEN_Y = 348;

export function toScreenX(wx) { return TEE_SCREEN_X + wx * SCALE; }
export function toScreenY(wy) { return TEE_SCREEN_Y + wy * SCALE; }
export function toWorldX(sx) { return (sx - TEE_SCREEN_X) / SCALE; }
export function toWorldY(sy) { return (sy - TEE_SCREEN_Y) / SCALE; }

export const HOUSE_R = 1.68;
export const HOUSE_RINGS = [
  { r: HOUSE_R, color: '#1c63d8', edge: '#134aa6' },
  { r: 1.12, color: '#f5fbff', edge: '#cfe3ef' },
  { r: 0.56, color: '#dc1f38', edge: '#a81529' },
  { r: 0.19, color: '#f8fdff', edge: '#bfd9e8' },
];
export const STONE_R = 0.31;
export const SHEET_HALF_WIDTH = 3.6;
export const SHEET_LEFT_X = -16.86;
export const SHEET_RIGHT_X = 3.4;
export const HACK_X = -15.6;
export const NEAR_HOG_X = -14.6;
export const HOG_X = -10.0;          // far hog line: stones must fully cross this line
export const TEE_X = 0;
export const BACK_LINE_X = 1.82;     // stones touching beyond back line are out
export const THROWER_START_X = -15.2;
export const RELEASE_X = -10.55;     // stone centre at release from the slide

export const STONES_PER_TEAM = 8;
export const FGZ_COUNT = 5;          // free guard zone protects first 5 delivered stones
export const FGZ_X_MIN = HOG_X;      // FGZ lies between hog line and tee line, outside house
export const FGZ_X_MAX = TEE_X;

export const PHYSICS = {
  frictionDecel: 0.26,          // Coulomb friction deceleration (world units / s^2)
  linearDrag: 0.012,            // small viscous term so stones settle cleanly
  sweepFrictionMult: 0.76,      // sweeping reduces friction by ~24%
  sweepCurlMult: 0.58,          // sweeping straightens curl by ~42%
  curlAccel: 0.05,              // peak lateral curl acceleration at low speed
  curlSpeedRef: 3.2,            // curl grows as speed drops below this reference
  restitution: 0.86,            // equal-mass collision restitution (slight energy loss)
  stopSpeed: 0.025,             // below this speed stones are brought to rest
};

// Power meter maps p in [0,1] to equivalent free-slide carry distance D (world units).
// Release speed is sqrt(2 * frictionDecel * D). Marked zones on the HUD meter:
export const POWER_MAP = { baseD: 0.4, spanD: 62 };
export const WEIGHT_ZONES = [
  { id: 'guard', label: 'Guard weight', short: 'GUARD', from: 0.0, to: 0.30, color: '#e0a52e' },
  { id: 'draw', label: 'Draw weight', short: 'DRAW', from: 0.30, to: 0.50, color: '#25c4c8' },
  { id: 'takeout', label: 'Normal takeout', short: 'TAKEOUT', from: 0.50, to: 0.80, color: '#f2762d' },
  { id: 'peel', label: 'Peel', short: 'PEEL', from: 0.80, to: 1.0, color: '#e3354c' },
];

export function carryDistanceForPower(p) {
  return POWER_MAP.baseD + POWER_MAP.spanD * Math.max(0, Math.min(1, p)) ** 2;
}
export function releaseSpeedForPower(p) {
  return Math.sqrt(2 * PHYSICS.frictionDecel * carryDistanceForPower(p));
}
export const BUTTON_POWER = Math.sqrt(((10.55 - POWER_MAP.baseD) / POWER_MAP.spanD));

export const TEAM_INFO = {
  crimson: { name: 'Crimson', color: '#e02844', dark: '#8d1326', light: '#ff7b8e', glow: 'rgba(255,70,100,0.5)' },
  teal: { name: 'Teal', color: '#12a7ab', dark: '#075b63', light: '#7ef3f2', glow: 'rgba(40,225,225,0.5)' },
};

export const DIFFICULTIES = {
  Club: { label: 'Club', aimSigma: 0.038, powerSigma: 0.048, sweepSkill: 0.55, smartPick: 0.5 },
  League: { label: 'League', aimSigma: 0.017, powerSigma: 0.024, sweepSkill: 0.8, smartPick: 0.78 },
  Championship: { label: 'Championship', aimSigma: 0.007, powerSigma: 0.012, sweepSkill: 0.94, smartPick: 0.96 },
};

export const DEFAULT_MATCH = { ends: 4, difficulty: 'League', sound: true };

export const FONTS = {
  display: '"Arial Black", Impact, "Segoe UI", sans-serif',
  bold: '"Segoe UI", Arial, Helvetica, sans-serif',
  mono: '"Consolas", "Courier New", monospace',
};
