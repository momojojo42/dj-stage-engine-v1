import * as THREE from 'three';
import { COASTER_BACKDROP_GLSL } from './coasterBackdropGlsl';

export const ROLLER_COASTER_MAX_STEPS = 48;

// Warm sunlit Ghibli summer sky triad for stage bounce lights & WetDeck sheen:
// Left: cerulean-sky (0x5ec8f2), Center: peach-gold (0xffcf7a), Right: coral-pink (0xff8b6b)
const COASTER_LEFT_BASE = new THREE.Color(0x5ec8f2);
const COASTER_CENTER_BASE = new THREE.Color(0xffcf7a);
const COASTER_RIGHT_BASE = new THREE.Color(0xff8b6b);
const COASTER_SKY_AQUA = new THREE.Color(0x7be0ff);
const COASTER_WARM_GOLD = new THREE.Color(0xffe49e);
const COASTER_PEACH_ROSE = new THREE.Color(0xffa48c);

export function sampleCoasterPalette(
  pitchHue: number,
  centerOut: THREE.Color,
  leftOut: THREE.Color,
  rightOut: THREE.Color,
  kick = 0.25,
  toneEnergy = 0.24
): void {
  const hueWave = 0.5 + 0.5 * Math.sin(pitchHue * Math.PI * 2.0);
  const pulse = THREE.MathUtils.clamp(kick * 0.28 + toneEnergy * 0.36, 0, 0.55);

  leftOut.copy(COASTER_LEFT_BASE).lerp(COASTER_SKY_AQUA, pulse * 0.55 + hueWave * 0.16);
  centerOut.copy(COASTER_CENTER_BASE).lerp(COASTER_WARM_GOLD, pulse * 0.65 + (1.0 - hueWave) * 0.14);
  rightOut.copy(COASTER_RIGHT_BASE).lerp(COASTER_PEACH_ROSE, pulse * 0.55 + hueWave * 0.18);
}

/**
 * Studio Ghibli / Gouache Summer Sky Roller Coaster GLSL Shader
 * Supports live A/B comparison:
 *  - Option A (`coasterHybrid < 0.5`): 100% Pure Real-Time Math Gouache Sky, Cumulus Clouds & Coastal Theme Park
 *  - Option B (`coasterHybrid >= 0.5`): Hand-Painted Gouache Backdrop (`coasterBgMap`) + Real-Time Math Coaster, Sun & Riders
 * 100% NaN-safe (never pow(<=0, y), guarded normalize/atan), Bloom-calibrated for UnrealBloomPass (0.86), locked 60+ FPS.
 */
export const ROLLER_COASTER_GLSL = /* glsl */ `
${COASTER_BACKDROP_GLSL}

// Audio-reactive sweeping roller-coaster spline: arches high across center sky (0.56..0.64),
// plunges steeply toward lower-right (0.08..0.22), scrolling continuously over endless hills!
float rcTrackY(float x, float scroll, float kick, float mid, float pitchHue, float toneEnergy) {
  float wx = x * 2.95 + scroll * 2.05;
  float hillArch = 0.445 + 0.148 * sin(x * 2.92 + 0.24) - 0.315 * smoothstep(0.45, 1.03, x);
  float wave = 0.056 * sin(wx) + 0.026 * cos(wx * 1.85 + 0.85);
  float amp = 0.88 + mid * 0.28 + kick * 0.18;
  float toneBend = toneEnergy * 0.024 * sin(x * 4.5 + pitchHue * 6.2831853 - scroll * 0.6);
  return clamp(hillArch + wave * amp + toneBend, 0.06, 0.72);
}

// Shared Layer 4: Articulated 6-car sunny yellow coaster train + cheering riders (halo-free linear blend!)
void rcRenderTrain(
  vec2 uv,
  float time,
  float scroll,
  float kick,
  float kickHit,
  float mid,
  float pitchHue,
  float toneEnergy,
  inout vec3 colLinear
) {
  float trainLeadX = 0.575 + 0.032 * sin(time * 0.46) + 0.010 * sin(time * 1.15);
  float eps = 0.004;

  // Wispy sunlit speed-lines & golden sparkle motes trailing behind the train on drops
  float leadSlope = (rcTrackY(trainLeadX + eps, scroll, kick, mid, pitchHue, toneEnergy)
    - rcTrackY(trainLeadX - eps, scroll, kick, mid, pitchHue, toneEnergy)) / (2.0 * eps);
  float dropBoost = clamp(-leadSlope * 0.95, 0.0, 1.0);
  if (uv.x < trainLeadX + 0.02 && uv.x > trainLeadX - 0.44) {
    float tyHere = rcTrackY(uv.x, scroll, kick, mid, pitchHue, toneEnergy);
    float dyTrail = uv.y - (tyHere + 0.042);
    if (abs(dyTrail) < 0.065) {
      float tailFade = smoothstep(trainLeadX - 0.42, trainLeadX - 0.05, uv.x);
      float streak = smoothstep(0.0032, 0.0005, abs(fract(dyTrail * 34.0 + 0.5) - 0.5) * 0.029)
        * rcNoise(vec2(uv.x * 16.0 + time * 5.0, dyTrail * 38.0));
      float spark = smoothstep(0.87, 0.98, rcNoise(vec2(uv.x * 68.0 + time * 7.0, dyTrail * 95.0)));
      float energy = (0.35 + dropBoost * 0.45 + kickHit * 0.45 + toneEnergy * 0.35) * tailFade;
      colLinear = mix(colLinear, rcToLinear(vec3(1.0, 0.97, 0.88)), clamp(streak * energy * 0.52, 0.0, 0.62));
      colLinear = mix(colLinear, rcToLinear(vec3(1.0, 0.92, 0.56)), clamp(spark * energy * 0.85, 0.0, 0.85));
    }
  }

  float cx = trainLeadX;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float cy = rcTrackY(cx, scroll, kick, mid, pitchHue, toneEnergy);
    float cSlope = (rcTrackY(cx + eps, scroll, kick, mid, pitchHue, toneEnergy)
      - rcTrackY(cx - eps, scroll, kick, mid, pitchHue, toneEnergy)) / (2.0 * eps);
    float isoSlope = cSlope / RC_ASPECT;
    float invSlopeLen = inversesqrt(1.0 + isoSlope * isoSlope);

    if (abs(uv.x - cx) <= 0.056) {
      float ang = atan(isoSlope);
      float ca = cos(ang);
      float sa = sin(ang);

      vec2 rel = vec2((uv.x - cx) * RC_ASPECT, uv.y - cy);
      vec2 loc = vec2(rel.x * ca + rel.y * sa, -rel.x * sa + rel.y * ca);
      loc.y -= 0.017; // sit cleanly on top of upper running rail

      if (loc.y >= -0.012 && loc.y <= 0.095) {
        // 1. Coupler bar & dark steel wheels gripping the rail
        float coupler = step(0.5, fi) * smoothstep(0.003, 0.001, rcRoundBox(loc - vec2(0.054, 0.010), vec2(0.012, 0.0036), 0.001));
        float wheelF = smoothstep(0.0068, 0.0044, length(loc - vec2(0.030, 0.003)));
        float wheelB = smoothstep(0.0068, 0.0044, length(loc - vec2(-0.030, 0.003)));
        float bogieMask = clamp(coupler + wheelF + wheelB, 0.0, 1.0);
        if (bogieMask > 0.005) {
          colLinear = mix(colLinear, rcToLinear(vec3(0.20, 0.24, 0.30)), bogieMask);
        }

        // 2. Two cute stylized cheering riders behind the open yellow car sidewall
        float slopeThrill = clamp(-cSlope * 0.85, 0.0, 1.0);
        for (int r = 0; r < 2; r++) {
          float fr = float(r);
          float rx = (r == 0) ? -0.018 : 0.016;
          float riderSeed = fi * 2.0 + fr;
          float waveOsc = sin(time * 9.5 + fi * 1.4 + fr * 2.3) * 0.22;
          float handsUp = clamp(0.46 + slopeThrill * 0.55 + kickHit * 0.45 + toneEnergy * 0.35 + waveOsc, 0.18, 1.15);

          float sh = fract(riderSeed * 0.29 + 0.12);
          vec3 shirtCol = (sh < 0.25) ? vec3(0.97, 0.53, 0.56)
            : (sh < 0.50) ? vec3(0.42, 0.82, 0.96)
            : (sh < 0.75) ? vec3(0.56, 0.88, 0.68)
            : vec3(0.98, 0.95, 0.90);

          vec2 shL = vec2(rx - 0.005, 0.036);
          vec2 shR = vec2(rx + 0.005, 0.036);
          float armSway = 0.0035 * sin(time * 10.5 + riderSeed * 1.7);
          vec2 hdL = vec2(rx - 0.011 + armSway, 0.044 + 0.025 * handsUp);
          vec2 hdR = vec2(rx + 0.011 - armSway, 0.044 + 0.025 * handsUp);
          float armMask = smoothstep(0.0034, 0.0014, min(rcSegDist(loc, shL, hdL), rcSegDist(loc, shR, hdR)));
          if (armMask > 0.005) {
            colLinear = mix(colLinear, rcToLinear(vec3(0.99, 0.82, 0.69)), armMask);
          }

          float torsoMask = smoothstep(0.0022, 0.0, rcRoundBox(loc - vec2(rx, 0.036), vec2(0.0085, 0.010), 0.004));
          if (torsoMask > 0.005) {
            colLinear = mix(colLinear, rcToLinear(shirtCol), torsoMask);
          }

          float headMask = smoothstep(0.0084, 0.0064, length(loc - vec2(rx, 0.052)));
          if (headMask > 0.005) {
            colLinear = mix(colLinear, rcToLinear(vec3(1.00, 0.84, 0.72)), headMask);
          }
          float hairMask = smoothstep(0.0092, 0.0068, length((loc - vec2(rx - 0.003, 0.055)) * vec2(0.88, 1.05)))
            * step(0.049, loc.y + (rx - loc.x) * 0.45);
          if (hairMask > 0.005) {
            vec3 hairCol = (mod(riderSeed, 3.0) < 1.0) ? vec3(0.52, 0.30, 0.22) : vec3(0.36, 0.22, 0.19);
            colLinear = mix(colLinear, rcToLinear(hairCol), hairMask * 0.88);
          }
        }

        // 3. Sunny Yellow Coaster Car Body (#FFDF42) with lead aerodynamic nose cone
        float bodySdf;
        if (i == 0) {
          float noseLimit = mix(0.062, 0.036, smoothstep(0.006, 0.034, loc.y));
          vec2 bCenter = vec2((noseLimit - 0.048) * 0.5, 0.019);
          vec2 bHalf = vec2((noseLimit + 0.048) * 0.5, 0.0145);
          bodySdf = rcRoundBox(loc - bCenter, bHalf, 0.0055);
        } else {
          bodySdf = rcRoundBox(loc - vec2(0.0, 0.019), vec2(0.048, 0.0145), 0.0045);
        }

        float bodyMask = smoothstep(0.0022, -0.0010, bodySdf);
        if (bodyMask > 0.005) {
          vec3 yRim    = vec3(1.000, 0.960, 0.620);
          vec3 yBody   = vec3(1.000, 0.875, 0.259); // #FFDF42 sunny coaster yellow
          vec3 yShadow = vec3(0.900, 0.605, 0.160);
          float vNorm = clamp((loc.y - 0.005) / 0.028, 0.0, 1.0);
          vec3 carCol = mix(yShadow, yBody, smoothstep(0.10, 0.55, vNorm));
          carCol = mix(carCol, yRim, smoothstep(0.76, 0.98, vNorm));

          float trimLine = smoothstep(0.0032, 0.0010, abs(loc.y - 0.010));
          carCol = mix(carCol, vec3(0.18, 0.36, 0.48), trimLine * 0.72);
          if (i == 0) {
            float noseStripe = smoothstep(0.0042, 0.0012, abs(loc.y - 0.019)) * smoothstep(0.018, 0.032, loc.x);
            carCol = mix(carCol, vec3(0.95, 0.34, 0.26), noseStripe);
          }

          colLinear = mix(colLinear, rcToLinear(carCol), bodyMask);
        }
      }
    }

    // Arc-length step to next articulated trailing car (zero stretching on steep drops!)
    cx -= 0.056 * invSlopeLen;
  }
}

vec3 renderRollerCoaster(
  vec2 uv,
  float time,
  float kick,
  float kickHit,
  float mid,
  float high,
  float pitchHue,
  float toneEnergy,
  float coasterHybrid,
  sampler2D coasterBgMap,
  float coasterBgLoaded
) {
  float scroll = time * 0.24;
  float brush = rcNoise(uv * vec2(120.0, 28.0) + vec2(3.1, 1.7));
  float fineGrain = rcNoise(uv * vec2(220.0, 150.0));

  // --- Shared Layer 1: Background (Option A Pure Math vs Option B Painterly Hybrid) ---
  float hybridMix = clamp(coasterHybrid, 0.0, 1.0) * clamp(coasterBgLoaded, 0.0, 1.0);
  vec3 col = vec3(0.0);

  if (hybridMix < 0.998) {
    col = rcRenderMathBackdrop(uv, time, brush, fineGrain);
  }
  if (hybridMix > 0.002) {
    // Seamless gentle cinematic drift inside [0.004..0.996] — ZERO horizontal wrap seam ever!
    vec2 bgUv = vec2(
      clamp(0.04 + uv.x * 0.92 + 0.035 * sin(time * 0.15), 0.002, 0.998),
      clamp(0.02 + uv.y * 0.96 + 0.014 * cos(time * 0.11), 0.002, 0.998)
    );
    vec3 paintedLinear = texture2D(coasterBgMap, bgUv).rgb;
    float shimmer = 0.985 + 0.025 * sin(time * 2.1 + uv.x * 7.5 + uv.y * 4.0) * (0.4 + mid * 0.6);
    float waterBand = smoothstep(0.11, 0.19, uv.y) * smoothstep(0.28, 0.21, uv.y);
    float sparkle = smoothstep(0.86, 0.98, rcNoise(vec2(uv.x * 62.0 + time * 0.8, uv.y * 160.0 - time * 0.7)));
    paintedLinear = paintedLinear * shimmer + vec3(0.18, 0.16, 0.10) * sparkle * waterBand;
    col = mix(col, paintedLinear, hybridMix);
  }

  // --- Shared Layer 2: Diagonal Golden Sunburst & Prismatic Rainbow Light-Shaft ---
  vec2 sunPos = vec2(0.865, 0.805);
  vec2 dSun = (uv - sunPos) * vec2(RC_ASPECT, 1.0);
  float sunDist = max(1e-4, length(dSun));
  float sunAng = atan(dSun.y, dSun.x + 1e-6);

  vec2 beamDir = normalize(vec2(-0.78 * RC_ASPECT, -0.62));
  vec2 beamNorm = vec2(-beamDir.y, beamDir.x);
  float alongBeam = dot(dSun, beamDir);
  float perpBeam = dot(dSun, beamNorm);
  float beamSpan = smoothstep(-0.38, -0.10, alongBeam) * smoothstep(1.05, 0.08, alongBeam);
  float specCoord = perpBeam / 0.064;
  vec3 rainbow = vec3(0.0);
  rainbow += vec3(1.00, 0.30, 0.24) * rcGauss((specCoord + 0.80) * 2.8);
  rainbow += vec3(1.00, 0.72, 0.18) * rcGauss((specCoord + 0.36) * 2.9);
  rainbow += vec3(0.36, 0.94, 0.56) * rcGauss((specCoord - 0.06) * 2.9);
  rainbow += vec3(0.22, 0.76, 1.00) * rcGauss((specCoord - 0.46) * 2.9);
  rainbow += vec3(0.68, 0.38, 1.00) * rcGauss((specCoord - 0.84) * 2.8);
  float rainbowShimmer = 0.88 + 0.12 * sin(alongBeam * 16.0 - time * 2.6 + pitchHue * 6.2831853);
  float rainbowStrength = beamSpan * (0.42 + toneEnergy * 0.26 + kickHit * 0.18) * rainbowShimmer;
  col += rcToLinear(clamp(rainbow, 0.0, 1.0)) * rainbowStrength;

  // --- Shared Layer 3: Tall Sunlit Support Pillars + Coral-Gold Lattice X-Truss Track ---
  float eps = 0.0035;
  float ty = rcTrackY(uv.x, scroll, kick, mid, pitchHue, toneEnergy);
  float slope = (rcTrackY(uv.x + eps, scroll, kick, mid, pitchHue, toneEnergy)
    - rcTrackY(uv.x - eps, scroll, kick, mid, pitchHue, toneEnergy)) / (2.0 * eps);
  float isoSlope = slope / RC_ASPECT;
  float invLen = inversesqrt(1.0 + isoSlope * isoSlope);
  float dPerp = (uv.y - ty) * invLen;

  // Scrolling tapered vertical support columns reaching from ground up into track lower girder
  float pillarPeriod = 0.335;
  float pScroll = uv.x + scroll * 0.62;
  float pillarCell = floor(pScroll / pillarPeriod);
  float pillarCenter = (pillarCell + 0.5) * pillarPeriod - scroll * 0.62;
  float pTrackTop = rcTrackY(pillarCenter, scroll, kick, mid, pitchHue, toneEnergy) - 0.016;
  float pDx = uv.x - pillarCenter;
  float hRatio = clamp(uv.y / max(0.08, pTrackTop), 0.0, 1.0);
  float halfW = mix(0.0105, 0.0064, hRatio);
  if (uv.y < pTrackTop + 0.005 && abs(pDx) < halfW + 0.004) {
    float pMask = smoothstep(halfW + 0.0018, halfW - 0.0012, abs(pDx))
      * smoothstep(pTrackTop + 0.003, pTrackTop - 0.004, uv.y);
    float sideLit = smoothstep(-halfW * 0.25, halfW * 0.55, pDx);
    vec3 pShade = vec3(0.941, 0.447, 0.369); // #F0725E coral-salmon shaded left
    vec3 pSun   = vec3(1.000, 0.847, 0.420); // #FFD86B sunlit yellow-gold right
    vec3 pillarCol = mix(pShade, pSun, sideLit);
    pillarCol = mix(pillarCol, vec3(0.97, 0.86, 0.72), (1.0 - smoothstep(0.0, 0.16, uv.y)) * 0.24);
    col = mix(col, rcToLinear(pillarCol), pMask);
  }

  // Exact Analytical Coral-Gold Lattice X-Truss Track (uniform perpendicular thickness!)
  if (abs(dPerp) < 0.044) {
    float sArc = (uv.x * RC_ASPECT + scroll * 1.24) * (1.0 + 0.14 * min(1.6, isoSlope * isoSlope));
    float sTang = sArc + (uv.y - ty) * isoSlope * invLen;
    float uBay = fract(sTang * 12.0);

    float handrail = smoothstep(0.0028, 0.0008, abs(dPerp - 0.0285));
    float posts = step(0.015, dPerp) * step(dPerp, 0.0285)
      * smoothstep(0.095, 0.035, min(fract(sTang * 24.0), 1.0 - fract(sTang * 24.0)));

    float upperRail = smoothstep(0.0046, 0.0016, abs(dPerp - 0.016));
    float lowerRail = smoothstep(0.0052, 0.0018, abs(dPerp + 0.022));

    float insideTruss = step(-0.022, dPerp) * step(dPerp, 0.016);
    float vBay = clamp((dPerp + 0.022) / 0.038, 0.0, 1.0);
    float diagA = smoothstep(0.095, 0.038, abs(uBay - vBay));
    float diagB = smoothstep(0.095, 0.038, abs((1.0 - uBay) - vBay));
    float vertWeb = smoothstep(0.085, 0.030, min(uBay, 1.0 - uBay));
    float lattice = clamp(diagA + diagB + vertWeb, 0.0, 1.0) * insideTruss;

    float trackMask = clamp(upperRail + lowerRail + lattice + handrail * 0.85 + posts * 0.72, 0.0, 1.0);
    if (trackMask > 0.005) {
      float sunBias = smoothstep(0.30, 0.88, uv.x);
      vec3 coralTruss = vec3(0.922, 0.420, 0.345); // #EB6B58 coral-orange
      vec3 goldTruss  = vec3(1.000, 0.788, 0.341); // #FFC957 sunlit golden-yellow
      vec3 railTopLit = vec3(1.000, 0.935, 0.620);

      vec3 trackCol = mix(coralTruss, goldTruss, sunBias * 0.78 + (upperRail + handrail) * 0.38);
      trackCol = mix(trackCol, railTopLit, smoothstep(0.014, 0.021, dPerp) * 0.65);
      trackCol = mix(trackCol, vec3(0.78, 0.30, 0.28), smoothstep(-0.019, -0.026, dPerp) * (1.0 - sunBias * 0.55) * 0.55);
      trackCol += (brush - 0.5) * 0.04;
      col = mix(col, rcToLinear(clamp(trackCol, 0.0, 1.0)), trackMask);
    }
  }

  // --- Shared Layer 4: Articulated 6-Car Sunny Yellow Roller Coaster Train + Cheering Riders ---
  rcRenderTrain(uv, time, scroll, kick, kickHit, mid, pitchHue, toneEnergy, col);

  // Strict Bloom Calibration: scale lush gouache scene to ~0.75 linear (below 0.86 UnrealBloomPass -> ZERO whiteout!)
  col *= (0.745 + kick * 0.024 + high * 0.012);

  // Blazing golden sun core + painterly sunburst star-rays in linear space
  // ONLY the golden sun core (~1.05..1.10 linear) peaks past 0.86 to catch a dreamy soft solar bloom halo!
  float rayWave = 0.56 + 0.44 * cos(sunAng * 6.0 + time * 0.25)
    + 0.28 * cos(sunAng * 12.0 - time * 0.4);
  float rayFalloff = exp(-sunDist * 4.3) * (0.34 + 0.66 * clamp(rayWave, 0.0, 1.2));
  float sunHalo = exp(-sunDist * 6.2) * (0.42 + kick * 0.16 + toneEnergy * 0.12);
  float sunCore = smoothstep(0.095, 0.018, sunDist);

  vec3 warmGold = vec3(1.00, 0.86, 0.48);
  vec3 hotCream = vec3(1.07, 0.98, 0.80);
  col += warmGold * (rayFalloff * (0.24 + kick * 0.10) + sunHalo * 0.35);
  col = mix(col, hotCream * (1.02 + kick * 0.05), sunCore * 0.88);

  col = clamp(col, vec3(0.0), vec3(1.15));
  return col;
}
`;
