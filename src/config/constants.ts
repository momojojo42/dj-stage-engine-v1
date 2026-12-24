export const PERF_BUDGETS = {
  targetFps: 60,
  maxDrawCalls: 220,
  crowdCount: 2500
} as const;

export const STAGE_BOUNDS = {
  // Colossal Panoramic Curved LED Monolith (radius 48m, center at z = +32m -> screen center at z = -16m)
  // Arc width ~38.0m (halfAngle = 0.3958 rad -> edges at x = +/-18.51m, z = -12.29m), height = 18.6m
  ledCenterZ: 32.0,
  ledRadius: 48.0,
  ledHalfAngle: 0.3958,
  ledBottomY: 1.0,
  ledTopY: 19.6,
  ledHeight: 18.6,

  // Tall Industrial Steel Cross-Braced Overhead Gantry above LED screen (open night sky y = 22.4..36m)
  gantryBottomY: 19.8,
  gantryTopY: 22.4,
  gantryZ: -15.4,
  gantryHalfWidth: 19.6,

  // 4 Free-Standing Vertical Side Strobe & Speaker Towers (2 Left, 2 Right)
  innerTowerX: 22.4,
  innerTowerZ: -14.2,
  innerTowerHeight: 20.5,
  outerTowerX: 27.8,
  outerTowerZ: -12.8,
  outerTowerHeight: 21.2,

  // Full-Width Front-Barrier LED Strobe Bar along front stage lip
  frontStrobeZ: 2.8,
  frontStrobeY: 0.08,
  frontStrobeHalfWidth: 26.0,
  frontStrobeCount: 36,

  // Proportional Solid Enclosed Matte-Black RANDOM.JO DJ Booth (hides legs 100% from front/hero/crowd!)
  boothZ: -1.80,
  boothWidth: 6.40,
  boothHeight: 1.65,
  boothDepth: 1.32,
  boothFrontZ: -1.14,
  boothBackZ: -2.46,

  // Full-Body Grounded Neo-Low-Poly Hero DJ Avatar standing firmly at y = 0 behind solid booth
  djZ: -2.74,
  djMinY: 0.0,
  djMaxY: 3.05,

  // Extended Wet Stage Deck (62m wide x 21.5m deep)
  deckWidth: 62.0,
  deckMinZ: -18.5,
  deckMaxZ: 3.0,
  deckY: 0.0,

  // 3D Spillover Halo Ring crowning over the colossal LED wall
  haloY: 11.4,
  haloZ: -13.2,
  haloRadius: 9.65
} as const;

// Exact 16:9 Hero frustum rays from (0, 2.55, 22.5) -> (0, 8.8, -16.0) at FOV 48 deg
// Pitch = atan2(6.25, 38.5) = +9.22 deg; halfV = 24 deg -> top=+33.22 deg (tan=0.6549), bot=-14.78 deg (tan=-0.2638)
export function heroFrustumYTop(z: number): number {
  return 2.55 + (22.5 - z) * 0.6549;
}

export function heroFrustumYBot(z: number): number {
  return 2.55 - (22.5 - z) * 0.2638;
}

export function heroFrustumXHalf(z: number): number {
  return (22.5 - z) * 0.8018;
}

// Deterministic Mulberry32 PRNG for reproducible crowd, rain, pyro, and haze layouts
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
