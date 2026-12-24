/**
 * Option A (100% Pure Real-Time Math) Studio Ghibli / Gouache Summer Sky,
 * Billowing Cumulus Clouds & Elevated Coastal Theme Park GLSL module.
 * Shared noise, SDF, and color helpers are declared here for `rollerCoasterShader.ts`.
 * 100% NaN-safe (never pow(<=0, y), guarded normalize/atan), locked 60+ FPS.
 */
export const COASTER_BACKDROP_GLSL = /* glsl */ `
const float RC_ASPECT = 2.04;

float rcHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float rcNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(rcHash21(i), rcHash21(i + vec2(1.0, 0.0)), u.x),
    mix(rcHash21(i + vec2(0.0, 1.0)), rcHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float rcFbm3(vec2 p) {
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += a * rcNoise(p);
    p = rot * p * 2.03 + vec2(11.3, 7.1);
    a *= 0.50;
  }
  return v;
}

float rcFbm4(vec2 p) {
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * rcNoise(p);
    p = rot * p * 2.02 + vec2(13.7, 5.9);
    a *= 0.50;
  }
  return v;
}

float rcSegDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(1e-5, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

float rcRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float rcGauss(float x) {
  return exp(-(x * x));
}

vec3 rcToLinear(vec3 srgb) {
  return pow(max(srgb, vec3(1e-4)), vec3(2.2));
}

// Sculpted cumulus density field for Option A pure-math gouache clouds
float rcCloudField(vec2 p, float drift) {
  vec2 q = p;
  q.x = mod(q.x + drift, 1.38) - 0.14;

  float d = 0.0;
  // Towering sunlit cumulus thunderhead behind the coaster crest & right sun
  d = max(d, 1.0 - length((q - vec2(0.51, 0.65)) * vec2(3.6, 3.0)));
  d = max(d, 1.0 - length((q - vec2(0.56, 0.80)) * vec2(4.4, 3.5)));
  d = max(d, 1.0 - length((q - vec2(0.62, 0.56)) * vec2(3.5, 3.1)));
  d = max(d, 1.0 - length((q - vec2(0.76, 0.84)) * vec2(3.2, 2.5)));
  d = max(d, 1.0 - length((q - vec2(0.84, 0.74)) * vec2(3.6, 3.0)));
  d = max(d, 1.0 - length((q - vec2(0.78, 0.53)) * vec2(3.4, 3.2)));
  d = max(d, 1.0 - length((q - vec2(0.68, 0.42)) * vec2(3.8, 4.2)));
  // Drifting coastal horizon puff banks
  d = max(d, 0.84 - length((q - vec2(0.19, 0.36)) * vec2(4.5, 7.0)));
  d = max(d, 0.78 - length((q - vec2(0.32, 0.41)) * vec2(5.1, 7.6)));
  d = max(d, 0.76 - length((q - vec2(0.95, 0.37)) * vec2(4.8, 7.0)));

  vec2 nUv = vec2(p.x * RC_ASPECT + drift * 1.4, p.y) * 3.15;
  float billows = rcFbm4(nUv) * 0.58 + rcNoise(nUv * 2.8) * 0.16;
  return d + billows - 0.54;
}

// Option A: 100% Pure Real-Time Math Gouache Summer Sky, Clouds & Coastal Theme Park
vec3 rcRenderMathBackdrop(vec2 uv, float time, float brush, float fineGrain) {
  float y = uv.y;

  // 1. Cerulean-azure summer sky gradient + warm horizon peach band
  vec3 skyZenith = vec3(0.149, 0.518, 0.729);  // #2684BA
  vec3 skyMid    = vec3(0.325, 0.694, 0.855);  // #53B1DA
  vec3 skyHoriz  = vec3(0.784, 0.922, 0.949);  // #C8EBF2
  vec3 peachBand = vec3(1.000, 0.886, 0.784);  // #FFE2C8

  vec3 col = mix(skyHoriz, skyMid, smoothstep(0.26, 0.60, y));
  col = mix(col, skyZenith, smoothstep(0.56, 1.00, y));
  float peachMask = rcGauss((y - 0.268) / 0.026);
  col = mix(col, peachBand, peachMask * 0.88);

  // Painterly diagonal cirrus dry-brush wisps in upper-left sky
  vec2 wispP = vec2(uv.x * 0.78 + uv.y * 0.62, -uv.x * 0.62 + uv.y * 0.78);
  float wisp = rcNoise(wispP * vec2(3.8, 26.0) + vec2(time * 0.04, 1.2));
  float wispMask = smoothstep(0.55, 0.84, wisp) * smoothstep(0.68, 0.08, uv.x) * smoothstep(0.42, 0.94, y);
  col = mix(col, vec3(0.84, 0.93, 0.97), wispMask * 0.34);

  // 2. Billowing Gouache Cumulus Clouds (3 authentic gouache tones: cream, peach-apricot, periwinkle)
  if (y > 0.24) {
    float drift = time * 0.012;
    float cField = rcCloudField(uv, drift);
    float edgeJitter = (brush - 0.5) * 0.11 + (fineGrain - 0.5) * 0.045;
    float cloudMask = smoothstep(0.01, 0.13, cField + edgeJitter) * smoothstep(0.255, 0.31, y);

    if (cloudMask > 0.002) {
      vec2 toSun = vec2(0.865, 0.805) - uv;
      vec2 sunDir = toSun * inversesqrt(max(1e-5, dot(toSun, toSun)));
      float cSun = rcCloudField(uv + sunDir * vec2(0.018, 0.026), drift);
      float shade = clamp(0.54 + (cField - cSun) * 2.5 + (y - 0.45) * 0.45 + (uv.x - 0.5) * 0.25, 0.0, 1.0);
      float stepped = floor(shade * 4.5 + brush * 0.55) / 4.5;
      shade = mix(shade, stepped, 0.26);

      vec3 cShadow = vec3(0.624, 0.722, 0.871); // #9FB8DE periwinkle-lavender underside
      vec3 cMid    = vec3(0.969, 0.796, 0.698); // #F7CBB2 warm peach-apricot midtone
      vec3 cLight  = vec3(1.000, 0.969, 0.910); // #FFF7E8 sunlit cream highlight

      vec3 cloudCol = mix(cShadow, cMid, smoothstep(0.14, 0.56, shade));
      cloudCol = mix(cloudCol, cLight, smoothstep(0.52, 0.88, shade));
      float nearSun = exp(-length((uv - vec2(0.865, 0.805)) * vec2(RC_ASPECT, 1.0)) * 2.6);
      cloudCol = mix(cloudCol, vec3(1.0, 0.95, 0.80), nearSun * 0.45);
      col = mix(col, cloudCol, cloudMask);
    }
  }

  // 3. Elevated Coastal Theme Park Panorama (lower 26.5%)
  if (y < 0.268) {
    float parkScroll = time * 0.018;
    float px = uv.x + parkScroll;

    vec3 oceanDeep = vec3(0.245, 0.585, 0.745);
    vec3 oceanTurq = vec3(0.306, 0.659, 0.784); // #4EA8C8
    vec3 oceanFoam = vec3(0.760, 0.905, 0.945);
    vec3 bayCol = mix(oceanTurq, oceanDeep, smoothstep(0.15, 0.255, y));
    bayCol = mix(bayCol, oceanFoam, smoothstep(0.245, 0.266, y) * 0.65);

    // Warm peach cloud reflections across the calm lagoon bay
    float refl = rcNoise(vec2(px * 11.0, y * 48.0));
    float lagoonBand = smoothstep(0.14, 0.21, y) * smoothstep(0.25, 0.19, y);
    bayCol = mix(bayCol, vec3(0.97, 0.86, 0.78), lagoonBand * smoothstep(0.42, 0.78, refl) * 0.55);

    // Animated sunlight sparkles on turquoise water
    float glint = rcNoise(vec2(px * 52.0 + time * 0.6, y * 155.0 - time * 0.9));
    bayCol += vec3(0.24, 0.22, 0.14) * smoothstep(0.84, 0.97, glint) * smoothstep(0.13, 0.24, y);

    // Far coastal sandbar separating outer sea & inner lagoon
    float sandbarY = 0.212 + 0.008 * sin(px * 5.2);
    float sandbar = smoothstep(0.010, 0.003, abs(y - sandbarY));
    bayCol = mix(bayCol, vec3(0.42, 0.64, 0.45), sandbar * 0.85);

    // Rolling coastal forest peninsula (left) & sunlit park grounds (right)
    float coastEdge = 0.185 - 0.048 * smoothstep(0.26, 0.58, uv.x)
      + 0.022 * sin(px * 6.5) + (rcFbm3(vec2(px * 14.0, y * 18.0)) - 0.5) * 0.032;
    float landMask = smoothstep(coastEdge + 0.008, coastEdge - 0.008, y);

    if (landMask > 0.002) {
      float foliageTex = rcFbm3(vec2(px * 28.0, y * 42.0));
      float dabs = rcNoise(vec2(px * 74.0, y * 92.0));
      vec3 forestDark  = vec3(0.169, 0.427, 0.322); // #2B6D52 emerald
      vec3 forestLight = vec3(0.471, 0.651, 0.353); // #78A65A sunlit olive-lime
      vec3 parkLawn    = vec3(0.560, 0.755, 0.520);
      vec3 sandPath    = vec3(0.945, 0.890, 0.785);

      vec3 landCol = mix(forestDark, forestLight, smoothstep(0.32, 0.76, foliageTex * 0.75 + dabs * 0.35));
      float parkZone = smoothstep(0.36, 0.56, uv.x);
      landCol = mix(landCol, parkLawn, parkZone * 0.62);

      // Sunlit sandy park walkways
      float pathA = smoothstep(0.014, 0.004, abs((uv.x - 0.48) * 0.45 - (y - 0.06)));
      float pathB = smoothstep(0.011, 0.003, abs(y - (0.095 + 0.018 * sin(px * 10.0))));
      landCol = mix(landCol, sandPath, clamp((pathA + pathB) * parkZone, 0.0, 1.0) * 0.88);

      // Scrolling theme park landmarks in distant parallax
      float tileX = mod(uv.x + parkScroll * 0.85, 1.12);

      // Geometric white resort buildings along the waterfront
      for (int b = 0; b < 3; b++) {
        float fb = float(b);
        vec2 bPos = vec2(0.53 + fb * 0.095, 0.118 + mod(fb, 2.0) * 0.012);
        vec2 bSize = vec2(0.016 + mod(fb, 2.0) * 0.005, 0.022 + fb * 0.008);
        vec2 bp = vec2(tileX - bPos.x, y - bPos.y);
        float bMask = step(abs(bp.x), bSize.x) * step(abs(bp.y), bSize.y);
        if (bMask > 0.5) {
          float sunSide = smoothstep(-0.002, 0.002, bp.x);
          vec3 bCol = mix(vec3(0.76, 0.83, 0.90), vec3(0.98, 0.95, 0.89), sunSide);
          float win = step(0.55, fract(bp.y * 190.0)) * step(0.35, fract(bp.x * 260.0));
          bCol = mix(bCol, vec3(0.45, 0.62, 0.74), win * 0.45);
          landCol = bCol;
        }
      }

      // Live Rotating White Ferris Wheel (analytical polar math!)
      vec2 fwCenter = vec2(0.565, 0.078);
      vec2 fwRel = vec2((tileX - fwCenter.x) * RC_ASPECT, y - fwCenter.y);
      float fwR = length(fwRel);
      float fwRadius = 0.050;
      if (fwR < fwRadius + 0.015) {
        float legL = rcSegDist(fwRel, vec2(0.0, 0.0), vec2(-0.026, -0.068));
        float legR = rcSegDist(fwRel, vec2(0.0, 0.0), vec2(0.026, -0.068));
        float legs = smoothstep(0.0038, 0.0014, min(legL, legR));
        landCol = mix(landCol, vec3(0.84, 0.89, 0.94), legs);

        float rim = smoothstep(0.0032, 0.0010, abs(fwR - fwRadius));
        float innerRim = smoothstep(0.0024, 0.0008, abs(fwR - fwRadius * 0.62));
        float hub = smoothstep(0.006, 0.002, fwR);

        float ang = atan(fwRel.y, fwRel.x + 1e-6) + time * 0.42;
        float spokeSector = abs(fract(ang * (12.0 / 6.2831853)) - 0.5) * (6.2831853 / 12.0);
        float spokes = smoothstep(0.0018, 0.0005, spokeSector * fwR) * step(fwR, fwRadius);

        float wheelWhite = clamp(rim + innerRim * 0.7 + spokes * 0.75 + hub, 0.0, 1.0);
        landCol = mix(landCol, vec3(0.99, 0.98, 0.95), wheelWhite);

        float cabAngle = floor(ang * (12.0 / 6.2831853) + 0.5) * (6.2831853 / 12.0) - time * 0.42;
        vec2 cabPos = vec2(cos(cabAngle), sin(cabAngle)) * fwRadius;
        float cabMask = smoothstep(0.0052, 0.0024, length(fwRel - cabPos));
        vec3 cabCol = mix(vec3(0.98, 0.78, 0.42), vec3(0.96, 0.56, 0.58), step(0.5, fract(cabAngle * 2.0)));
        landCol = mix(landCol, cabCol, cabMask * 0.92);
      }

      // Pastel Striped Carousel Tent
      vec2 ctCenter = vec2(0.755, 0.072);
      vec2 ctRel = vec2((tileX - ctCenter.x) * RC_ASPECT, y - ctCenter.y);
      if (abs(ctRel.x) < 0.068 && abs(ctRel.y) < 0.048) {
        float wall = smoothstep(0.003, 0.0, abs(ctRel.x) - 0.050)
          * step(-0.022, ctRel.y) * step(ctRel.y, 0.002);
        landCol = mix(landCol, vec3(0.90, 0.93, 0.95), wall);
        float roofTop = 0.028 * (1.0 - abs(ctRel.x) / 0.056);
        float roof = step(0.0, ctRel.y) * step(ctRel.y, roofTop) * step(abs(ctRel.x), 0.056);
        if (roof > 0.5) {
          float stripe = step(0.5, fract(ctRel.x * 78.0));
          vec3 roofCol = mix(vec3(0.92, 0.46, 0.40), vec3(0.99, 0.95, 0.89), stripe);
          landCol = mix(landCol, roofCol, 0.95);
        }
      }

      bayCol = mix(bayCol, landCol, landMask);
    }

    col = mix(col, bayCol, smoothstep(0.268, 0.258, y));
  }

  col += (fineGrain - 0.5) * 0.024 + (brush - 0.5) * 0.014;
  return rcToLinear(clamp(col, 0.0, 1.0));
}
`;
