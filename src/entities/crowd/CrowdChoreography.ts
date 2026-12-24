import type { CrowdWaveMode } from '../../types/stage';

export const CROWD_WAVE_INDEX: Record<CrowdWaveMode, number> = {
  auto: 0,
  'stadium-wave': 1,
  'neon-heart': 2,
  'radial-ripple': 3,
  'star-spiral': 4,
  'phone-sway': 5,
  'drop-mosh': 6
};

/**
 * Shared 100% NaN-safe GLSL choreography module used by BOTH the 2,500-fan
 * InstancedMesh crowd shader and the 650-smartphone InstancedMesh shader.
 *
 * Modes:
 *   0 = auto          (cycles smoothly through 1..6 every 14 seconds)
 *   1 = stadium-wave  (sweeping left-to-right + diagonal Mexican stadium wave)
 *   2 = neon-heart    (giant pulsing Neon Pink + Electric Cyan Xyloband Heart)
 *   3 = radial-ripple (concentric cyan-gold shockwave rings radiating from booth)
 *   4 = star-spiral   (rotating 5-arm rainbow-cyan-gold galaxy star spiral)
 *   5 = phone-sway    (unified gentle sway + 650 glowing golden smartphones raised)
 *   6 = drop-mosh     (Baile Funk overdrive mosh pockets + rapid strobe bursts)
 */
export const CROWD_CHOREOGRAPHY_GLSL = /* glsl */ `
struct ChoreographySample {
  float armLift;
  float jumpBoost;
  float swaySync;
  float xyloGlow;
  vec3 xyloColor;
  float phoneLift;
  float shapeMask;
};

ChoreographySample blendChoreography(ChoreographySample a, ChoreographySample b, float t) {
  ChoreographySample r;
  r.armLift = mix(a.armLift, b.armLift, t);
  r.jumpBoost = mix(a.jumpBoost, b.jumpBoost, t);
  r.swaySync = mix(a.swaySync, b.swaySync, t);
  r.xyloGlow = mix(a.xyloGlow, b.xyloGlow, t);
  r.xyloColor = mix(a.xyloColor, b.xyloColor, t);
  r.phoneLift = mix(a.phoneLift, b.phoneLift, t);
  r.shapeMask = mix(a.shapeMask, b.shapeMask, t);
  return r;
}

ChoreographySample evalCrowdFormation(
  int modeId,
  vec2 worldXZ,
  float time,
  float kick,
  float kickHit,
  float phase,
  float xyloBias
) {
  ChoreographySample s;
  s.armLift = 0.20;
  s.jumpBoost = 0.24;
  s.swaySync = 0.0;
  s.xyloGlow = 0.18;
  s.xyloColor = vec3(0.220, 0.973, 1.0);
  s.phoneLift = 0.22;
  s.shapeMask = 0.0;

  vec3 colCyan = vec3(0.140, 0.960, 1.0);       // #24f5ff vivid electric cyan
  vec3 colGold = vec3(1.0, 0.760, 0.180);       // #ffc22e saturated solar gold
  vec3 colHotPink = vec3(1.0, 0.141, 0.533);    // #ff2488 vivid Coldplay hot-pink/magenta
  vec3 colJewelCyan = vec3(0.078, 0.722, 0.831);// #14b8d4 subtle jewel-cyan inner fill
  vec3 colViolet = vec3(0.46, 0.18, 0.94);      // deep night electric violet
  vec3 colWarmWhite = vec3(1.0, 0.89, 0.64);    // warm amber-gold peak glint (never pale white!)
  vec3 colAmbientDark = vec3(0.045, 0.070, 0.195); // deep contrasting dark-navy/indigo outer crowd

  if (modeId == 1) {
    // 1. STADIUM WAVE: High-contrast sweeping Mexican wave left -> right + diagonal
    float diagCoord = worldXZ.x * 0.095 + (worldXZ.y - 12.5) * 0.032 - time * 1.92;
    float waveRaw = 0.5 + 0.5 * sin(diagCoord * 2.10);
    float crest = pow(max(1e-4, waveRaw), 3.6);
    float subCrest = pow(max(1e-4, 0.5 + 0.5 * sin(worldXZ.x * 0.070 - worldXZ.y * 0.042 - time * 2.55)), 4.6) * 0.30;
    float waveMask = clamp(crest * 1.12 + subCrest, 0.0, 1.0);

    vec3 crestCol = mix(colCyan, colGold, smoothstep(0.28, 0.86, crest));
    crestCol = mix(crestCol, colWarmWhite, smoothstep(0.86, 1.0, crest) * 0.10);

    s.shapeMask = waveMask;
    s.armLift = 0.14 + waveMask * 1.32 + kickHit * 0.24;
    s.jumpBoost = 0.14 + waveMask * 1.36 + kick * 0.30 + kickHit * 0.32;
    s.swaySync = sin(diagCoord * 2.10 + 0.65) * 0.72;
    s.xyloColor = mix(colAmbientDark, crestCol, clamp(waveMask * 1.30, 0.0, 1.0));
    s.xyloGlow = clamp(0.05 + waveMask * (0.96 + kickHit * 0.10), 0.05, 1.10);
    s.phoneLift = 0.18 + waveMask * 0.90;
    return s;
  }

  if (modeId == 2) {
    // 2. NEON HEART: Razor-crisp vivid #ff2488 outline + subtle jewel-cyan (#14b8d4, 0.38) inner fill
    //    over deep contrasting dark-navy/indigo outer crowd, framed 100% inside High Wide (centerZ=10.6m)
    float beatPulse = 1.0 + kick * 0.045 + kickHit * 0.070 + 0.020 * sin(time * 3.4035);
    float hx = worldXZ.x / (9.2 * beatPulse);
    // Negative Z points toward stage (screen-UP in High Wide & Hero), so flip Y for right-side-up heart
    float hy = -(worldXZ.y - 10.6) / (4.9 * beatPulse);
    float a = hx * hx + hy * hy - 1.0;
    float heartF = a * a * a - hx * hx * (hy * hy * hy);

    // Analytical gradient-normalized SDF for uniform-thickness razor-crisp outline around lobes & bottom tip
    float dfdx = 6.0 * a * a * hx - 2.0 * hx * hy * hy * hy;
    float dfdy = 6.0 * a * a * hy - 3.0 * hx * hx * hy * hy;
    float gradLen = max(0.35, length(vec2(dfdx, dfdy)));
    float heartSdf = heartF / gradLen;

    float insideHeart = 1.0 - smoothstep(-0.04, 0.03, heartSdf);
    float outlineU = heartSdf / 0.118;
    float heartOutline = exp(-(outlineU * outlineU));
    float innerFillMask = insideHeart * (1.0 - smoothstep(0.26, 0.70, heartOutline));
    float heartDist = length(vec2(hx, hy));
    float corePulse = 0.88 + 0.12 * sin(time * 6.807 - heartDist * 4.2);

    float activeMask = clamp(max(insideHeart * 0.48, heartOutline), 0.0, 1.0);

    vec3 outsideTint = mix(colAmbientDark, colViolet * 0.24, 0.25 + 0.25 * sin(time * 1.4 + phase));
    vec3 outlineColor = mix(colHotPink, vec3(1.0, 0.22, 0.62), kickHit * 0.20);
    vec3 fillColor = colJewelCyan * (0.94 + 0.10 * corePulse);

    vec3 heartColor = mix(outsideTint, fillColor, innerFillMask);
    heartColor = mix(heartColor, outlineColor, clamp(heartOutline * 1.18, 0.0, 1.0));

    // Crisp contrast hierarchy: outer crowd 0.04, inner fill ~0.38, hot-pink outline 0.96-1.08
    float xyloGlow = 0.04
      + innerFillMask * (0.34 * corePulse + kickHit * 0.04)
      + heartOutline * (0.98 + kickHit * 0.08);

    s.shapeMask = activeMask;
    s.armLift = 0.08 + innerFillMask * 0.56 + heartOutline * (1.18 + kick * 0.24);
    s.jumpBoost = 0.08 + innerFillMask * 0.46 + heartOutline * (1.16 + kick * 0.28 + kickHit * 0.36);
    s.swaySync = sin(time * 2.25 + heartDist * 0.85) * (0.24 + activeMask * 0.36);
    s.xyloColor = heartColor;
    s.xyloGlow = clamp(xyloGlow, 0.04, 1.10);
    s.phoneLift = 0.10 + innerFillMask * 0.34 + heartOutline * 0.78;
    return s;
  }

  if (modeId == 3) {
    // 3. RADIAL RIPPLE: Crisp concentric electric-cyan & gold shockwave rings radiating from DJ booth (0, 2.0)
    float dist = length(worldXZ - vec2(0.0, 2.0));
    float rPhase = dist * 0.44 - time * 4.25;
    float ringPrimary = pow(max(1e-4, 0.5 + 0.5 * sin(rPhase)), 3.6);
    float ringEcho = pow(max(1e-4, 0.5 + 0.5 * sin(dist * 0.88 - time * 6.4)), 4.6) * 0.36;
    float rippleMask = clamp(ringPrimary * 1.12 + ringEcho * (0.45 + kick * 0.65), 0.0, 1.0);

    float edgeTint = smoothstep(-0.30, 0.65, cos(rPhase));
    vec3 ringCol = mix(colCyan, colGold, edgeTint);

    s.shapeMask = rippleMask;
    s.armLift = 0.14 + rippleMask * 1.28 + kickHit * 0.28;
    s.jumpBoost = 0.14 + rippleMask * 1.32 + kick * 0.32 + kickHit * 0.40;
    s.swaySync = sin(rPhase) * 0.48;
    s.xyloColor = mix(colAmbientDark, ringCol, clamp(rippleMask * 1.30, 0.0, 1.0));
    s.xyloGlow = clamp(0.05 + rippleMask * (0.96 + kickHit * 0.12), 0.05, 1.10);
    s.phoneLift = 0.16 + rippleMask * 0.88;
    return s;
  }

  if (modeId == 4) {
    // 4. STAR SPIRAL: Rotating 5-arm luminous neon galaxy spiral centered cleanly in visible pit (z = 12.8m)
    vec2 sp = vec2(worldXZ.x * 0.84, (worldXZ.y - 12.8) * 1.14);
    float rad = length(sp);
    float ang = rad > 1e-4 ? atan(sp.y, sp.x) : 0.0;
    float spiralPhase = 5.0 * ang - rad * 0.26 - time * 2.15;
    float armBand = pow(max(1e-4, 0.5 + 0.5 * sin(spiralPhase)), 3.2);
    float starCore = exp(-rad * 0.26) * (0.90 + kick * 0.40);
    float starMask = clamp(armBand * 1.08 + starCore * 0.85, 0.0, 1.0);

    float hueStep = fract((ang / 6.2831853) + time * 0.14 + rad * 0.015);
    vec3 galCol = mix(colCyan, colHotPink, smoothstep(0.0, 0.35, hueStep));
    galCol = mix(galCol, colGold, smoothstep(0.35, 0.70, hueStep));
    galCol = mix(galCol, colCyan, smoothstep(0.70, 1.0, hueStep));
    galCol = mix(galCol, colGold, clamp(starCore * 0.52, 0.0, 0.58));
    galCol = mix(galCol, colWarmWhite, clamp(starCore * 0.22, 0.0, 0.24));

    s.shapeMask = starMask;
    s.armLift = 0.14 + starMask * 1.24 + kickHit * 0.24;
    s.jumpBoost = 0.14 + starMask * 1.22 + kick * 0.32;
    s.swaySync = sin(spiralPhase + 1.1) * 0.82;
    s.xyloColor = mix(colAmbientDark, galCol, clamp(starMask * 1.30, 0.0, 1.0));
    s.xyloGlow = clamp(0.05 + starMask * (0.96 + kickHit * 0.12), 0.05, 1.10);
    s.phoneLift = 0.16 + starMask * 0.86;
    return s;
  }

  if (modeId == 5) {
    // 5. PHONE SWAY: Emotional sunset / breakdown — unified gentle sway & warm golden twinkling smartphones
    float swayWave = sin(time * 1.58 - worldXZ.x * 0.032 - worldXZ.y * 0.016);
    float twinkle = 0.5 + 0.5 * sin(time * 2.4 + phase * 2.3 + worldXZ.x * 0.14);

    s.shapeMask = 0.22 + twinkle * 0.20;
    s.armLift = 0.76 + 0.15 * sin(time * 1.58 + phase * 0.35);
    s.jumpBoost = 0.10 + kick * 0.14;
    s.swaySync = swayWave * 1.18;
    s.xyloColor = mix(vec3(1.0, 0.68, 0.24), colWarmWhite, twinkle * 0.45);
    s.xyloGlow = 0.44 + twinkle * 0.42 + kick * 0.14;
    s.phoneLift = 1.42;
    return s;
  }

  // 6. DROP MOSH: Full Baile Funk overdrive — explosive bounce pockets & rapid strobe Xyloband bursts
  float moshA = sin(worldXZ.x * 0.38 + time * 3.45) * cos(worldXZ.y * 0.42 - time * 2.95);
  float moshB = sin((worldXZ.x - worldXZ.y) * 0.28 + time * 4.85);
  float pocket = clamp(0.56 + 0.44 * moshA + 0.30 * moshB, 0.0, 1.25);
  float strobeFlash = 0.48 + 0.52 * sin(time * 15.5 + phase * 2.6 + pocket * 3.2);
  float colorCycle = fract(floor(time * 7.5 + xyloBias * 3.0) * 0.37 + pocket * 0.42);

  vec3 moshCol = mix(colCyan, colHotPink, smoothstep(0.18, 0.52, colorCycle));
  moshCol = mix(moshCol, colGold, smoothstep(0.58, 0.88, colorCycle));

  s.shapeMask = clamp(pocket * strobeFlash * 0.78, 0.0, 1.0);
  s.armLift = 0.62 + pocket * 0.64 + kick * 0.40 + kickHit * 0.54;
  s.jumpBoost = 0.68 + pocket * 0.84 + kick * 0.62 + kickHit * 0.82;
  s.swaySync = sin(time * 5.6 + phase * 1.9) * 0.76;
  s.xyloColor = moshCol;
  s.xyloGlow = clamp(0.24 + strobeFlash * (0.72 + kick * 0.16 + kickHit * 0.18), 0.20, 1.10);
  s.phoneLift = 0.26 + pocket * 0.48 + kickHit * 0.38;
  return s;
}

ChoreographySample computeCrowdChoreography(
  vec2 worldXZ,
  float time,
  float kick,
  float kickHit,
  float waveMode,
  float phase,
  float xyloBias
) {
  if (waveMode < 0.5) {
    // Auto mode: cycle seamlessly through all 6 formations every 14.0 seconds with a 1.4s crossfade
    float segmentDur = 14.0;
    float totalCycle = segmentDur * 6.0;
    float wrapped = mod(max(0.0, time), totalCycle);
    float segF = wrapped / segmentDur;
    int idxA = int(floor(segF));
    int modeA = idxA + 1;
    int modeB = (idxA == 5) ? 1 : (modeA + 1);
    float segFrac = fract(segF);
    float blendT = smoothstep(0.90, 1.0, segFrac);

    ChoreographySample sampleA = evalCrowdFormation(modeA, worldXZ, time, kick, kickHit, phase, xyloBias);
    if (blendT <= 0.001) {
      return sampleA;
    }
    ChoreographySample sampleB = evalCrowdFormation(modeB, worldXZ, time, kick, kickHit, phase, xyloBias);
    return blendChoreography(sampleA, sampleB, blendT);
  }

  int exactMode = int(floor(waveMode + 0.5));
  return evalCrowdFormation(exactMode, worldXZ, time, kick, kickHit, phase, xyloBias);
}
`;
