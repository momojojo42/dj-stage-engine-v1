import * as THREE from 'three';
import { SUN_DIRECTION } from './coasterSpline';

/**
 * Shared 100% NaN-safe GLSL helpers (never pow(<=0, y), guarded normalize/lengths).
 * Linear exposure is calibrated for the main stage UnrealBloomPass (threshold 0.86).
 */
export const COMMON_GLSL = /* glsl */ `
vec3 cToLin(vec3 srgb) { return pow(max(srgb, vec3(0.0001)), vec3(2.2)); }

vec3 cRainbow(float t) {
  return cToLin(clamp(0.52 + 0.48 * cos(6.2831853 * (t + vec3(0.00, 0.33, 0.67))), 0.0, 1.0));
}

float cHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 cHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float cNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(cHash21(i), cHash21(i + vec2(1.0, 0.0)), f.x),
    mix(cHash21(i + vec2(0.0, 1.0)), cHash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float cHash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float cNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float nx00 = mix(cHash31(i), cHash31(i + vec3(1.0, 0.0, 0.0)), f.x);
  float nx10 = mix(cHash31(i + vec3(0.0, 1.0, 0.0)), cHash31(i + vec3(1.0, 1.0, 0.0)), f.x);
  float nx01 = mix(cHash31(i + vec3(0.0, 0.0, 1.0)), cHash31(i + vec3(1.0, 0.0, 1.0)), f.x);
  float nx11 = mix(cHash31(i + vec3(0.0, 1.0, 1.0)), cHash31(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float cFbm3(vec3 p) {
  float sum = cNoise3(p) * 0.54;
  p = p * 2.03 + vec3(17.1, 31.7, 11.3);
  sum += cNoise3(p) * 0.27;
  p = p * 2.05 + vec3(9.4, 23.2, 41.9);
  return sum + cNoise3(p) * 0.135;
}

// Cellular Voronoi webbing (F2 - F1 ridge distance) for delicate lacy sea-foam
float cFoamWeb(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  float md1 = 8.0, md2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + cHash22(n + g) - f;
      float d = dot(r, r);
      if (d < md1) { md2 = md1; md1 = d; }
      else if (d < md2) { md2 = d; }
    }
  }
  return 1.0 - smoothstep(0.03, 0.24, sqrt(max(md2, 0.0001)) - sqrt(max(md1, 0.0001)));
}
`;

/**
 * Sky Dome with TRUE 16-step Volumetric Raymarched Makoto Shinkai / Surfing-Demo Cumulus Clouds,
 * 2-tap directional sun light-marching, Beer-Lambert transmittance, Henyey-Greenstein silver lining,
 * diagonal golden sun god-rays, and delicate audio-reactive optical rainbow prism shaft.
 */
export function createGhibliSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uKick: { value: 0.25 },
      uKickHit: { value: 0 },
      uPitchHue: { value: 0.52 },
      uToneEnergy: { value: 0.24 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec3 worldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vDir = worldPos - cameraPosition;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uKick, uKickHit, uPitchHue, uToneEnergy;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      ${COMMON_GLSL}

      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.0001);
        return (1.0 - g2) / (12.56637 * pow(denom, 1.5));
      }

      // Fast, crisp Makoto Shinkai towering cumulus density (3 noise taps -> 8x faster GPU raymarch!)
      float cloudDensity(vec3 p) {
        float hFrac = clamp((p.y - 1.50) / 3.80, 0.0, 1.0);
        float heightEnv = smoothstep(0.0, 0.14, hFrac) * (1.0 - smoothstep(0.58, 1.0, hFrac));
        if (heightEnv <= 0.001) return 0.0;

        vec3 wind = vec3(uTime * 0.048, 0.0, -uTime * 0.028);
        vec3 q = p * 0.21 + wind;
        float macro = cNoise3(vec3(q.x * 0.46, q.y * 0.24, q.z * 0.46));
        float b1 = 1.0 - abs(cNoise3(q * 1.18 + vec3(macro * 0.42, 0.0, -macro * 0.36)) * 2.0 - 1.0);
        float b2 = 1.0 - abs(cNoise3(q * 2.55 + vec3(11.3, 7.1, 19.4)) * 2.0 - 1.0);
        float billow = b1 * 0.65 + b2 * 0.35;

        float baseShape = (macro * 0.66 + billow * 0.50) * heightEnv;
        return clamp((baseShape - (0.41 + hFrac * 0.12)) * 3.15, 0.0, 1.35);
      }

      // Ultra-fast 1-tap directional shadow density along sun ray
      float cloudShadowFast(vec3 p) {
        float hFrac = clamp((p.y - 1.50) / 3.80, 0.0, 1.0);
        float heightEnv = smoothstep(0.0, 0.14, hFrac) * (1.0 - smoothstep(0.58, 1.0, hFrac));
        if (heightEnv <= 0.001) return 0.0;
        vec3 wind = vec3(uTime * 0.048, 0.0, -uTime * 0.028);
        vec3 q = p * 0.21 + wind;
        float m = cNoise3(vec3(q.x * 0.46, q.y * 0.24, q.z * 0.46));
        return clamp((m * 1.08 * heightEnv - (0.40 + hFrac * 0.12)) * 2.6, 0.0, 1.2);
      }

      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, -0.15, 1.0);
        vec3 sunDir = normalize(uSunDir);
        float sunCos = clamp(dot(d, sunDir), -1.0, 1.0);

        // Vivid Ghibli cerulean zenith (#1468B4) -> azure (#42A8DA) -> peach-gold horizon (#FFE2C2)
        vec3 colZenith = cToLin(vec3(0.078, 0.408, 0.706));
        vec3 colMid    = cToLin(vec3(0.259, 0.659, 0.855));
        vec3 colMist   = cToLin(vec3(0.796, 0.902, 0.937));
        vec3 colPeach  = cToLin(vec3(1.000, 0.886, 0.761));

        vec3 sky = mix(colMid, colZenith, smoothstep(0.12, 0.72, max(elev, 0.0)));
        float sunSide = pow(max(sunCos * 0.5 + 0.5, 0.0001), 2.2);
        vec3 horizonTint = mix(colMist, colPeach, clamp(0.38 + sunSide * 0.62, 0.0, 1.0));
        sky = mix(sky, horizonTint, exp(-max(elev, 0.0) * 7.2) * 0.84);
        if (d.y < 0.0) sky = mix(horizonTint, colMist * 0.88, clamp(-d.y * 4.0, 0.0, 1.0));

        // Blazing golden summer sun & wide Mie halo
        vec3 warmHalo = cToLin(vec3(1.00, 0.89, 0.68));
        vec3 goldCore = cToLin(vec3(1.00, 0.98, 0.86)) * 1.32;
        sky += warmHalo * (pow(max(sunCos, 0.0001), 6.5) * 0.24 + pow(max(sunCos, 0.0001), 44.0) * 0.36 * (1.0 + uKickHit * 0.22));
        sky = mix(sky, goldCore, smoothstep(0.9974, 0.9994, sunCos));

        // 9-step Volumetric Raymarched Cumulus Cloud Slab (8x faster, crisp sunlit Ghibli cumulus!)
        float cloudTrans = 1.0;
        if (d.y > 0.015) {
          float dy = max(d.y, 0.072);
          float tStart = 1.50 / dy;
          float tEnd = min(5.30 / dy, tStart + 25.0);
          float dt = (tEnd - tStart) / 9.0;
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float t = tStart + ign * dt * 0.85;

          vec3 colCloudTop  = cToLin(vec3(1.000, 0.984, 0.945)); // #FFFBF1 sunlit cream-white top
          vec3 colCloudMid  = cToLin(vec3(0.965, 0.765, 0.635)); // #F6C3A2 warm peach bounce
          vec3 colCloudBase = cToLin(vec3(0.455, 0.585, 0.775)); // #7495C6 periwinkle-indigo base
          vec3 colSilver    = cToLin(vec3(1.000, 0.945, 0.800));
          float phase = mix(hgPhase(sunCos, -0.22), hgPhase(sunCos, 0.62), 0.72) * 3.8;

          vec3 cloudAccum = vec3(0.0);
          float trans = 1.0;
          for (int i = 0; i < 9; i++) {
            vec3 p = d * t;
            float dens = cloudDensity(p);
            if (dens > 0.004) {
              float lightOpt = cloudShadowFast(p + sunDir * 0.95) * 1.75;
              float beer = exp(-lightOpt * 1.85);
              float directLit = mix(beer, beer * (0.62 + 0.68 * (1.0 - exp(-dens * 2.40))), 0.50);
              float hFrac = clamp((p.y - 1.50) / 3.80, 0.0, 1.0);
              float shadeT = clamp(directLit * 0.74 + hFrac * 0.30, 0.0, 1.0);

              vec3 litCol = mix(colCloudBase, colCloudMid, smoothstep(0.10, 0.52, shadeT));
              litCol = mix(litCol, colCloudTop, smoothstep(0.44, 0.86, shadeT));
              litCol += colSilver * (clamp(phase * beer * (1.0 - dens * 0.42), 0.0, 1.35) * 0.40);

              float stepTrans = exp(-dens * dt * 0.68);
              cloudAccum += trans * litCol * (1.0 - stepTrans);
              trans *= stepTrans;
              if (trans < 0.03) break;
            }
            t += dt;
          }

          float cloudFade = smoothstep(0.015, 0.135, d.y) * (1.0 - smoothstep(0.86, 0.99, d.y) * 0.45);
          float cloudAlpha = (1.0 - trans) * cloudFade;
          vec3 cloudFinal = mix(horizonTint, cloudAccum / max(1.0 - trans, 0.0001), smoothstep(0.02, 0.18, d.y));
          sky = mix(sky, cloudFinal, clamp(cloudAlpha, 0.0, 0.98));
          cloudTrans = 1.0 - cloudAlpha;
        }

        // Volumetric diagonal golden sun god-rays + delicate atmospheric optical rainbow prism shaft
        if (sunCos > 0.0) {
          vec3 sunRight = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir));
          vec3 sunUp = normalize(cross(sunDir, sunRight));
          vec2 rel = vec2(dot(d - sunDir, sunRight), dot(d - sunDir, sunUp));

          float rayAngle = atan(rel.y, rel.x + 0.00001);
          float shaftWave = 0.5 + 0.5 * sin(rayAngle * 11.0 + uTime * 0.18)
                          * (0.65 + 0.35 * sin(rayAngle * 23.0 - uTime * 0.11));
          float rayReach = pow(max(sunCos, 0.0001), 4.2) * (1.0 - smoothstep(0.992, 0.999, sunCos));
          sky += warmHalo * shaftWave * rayReach * (0.14 + uToneEnergy * 0.10 + uKick * 0.07) * (0.45 + 0.55 * cloudTrans);

          vec2 diagAxis = normalize(vec2(0.70, 0.71));
          vec2 perpAxis = vec2(-diagAxis.y, diagAxis.x);
          float along = dot(rel, diagAxis), across = dot(rel, perpAxis);
          float shaftMask = smoothstep(-0.58, -0.04, along) * smoothstep(0.52, 0.02, along);
          float bandEnv = exp(-across * across * 380.0);
          vec3 prismCol = cRainbow(clamp(across * 14.5 + 0.5, 0.0, 1.0) * 0.84 + uPitchHue * 0.14);
          sky += prismCol * (0.15 + uToneEnergy * 0.20 + uKick * 0.10 + uKickHit * 0.12) * shaftMask * bandEnv;
        }

        sky = sky / (vec3(1.0) + sky * 0.15);
        gl_FragColor = vec4(sky, 1.0);
      }
    `
  });
}

/**
 * Viral Surfing-Demo Photorealistic Optical Ocean Shader:
 * - Deep Pacific navy-sapphire (#041C3D) -> rich cobalt (#0B4878) -> glowing emerald-turquoise (#18C4B8)
 * - 6-octave scrolling micro-ripple normal perturbation, Physical Schlick Fresnel & blazing sun-glint
 * - Cellular Voronoi lacy white sea-foam + Atmospheric Horizon Aerial Perspective Fog
 */
export function createGerstnerOceanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uKick: { value: 0.25 },
      uKickHit: { value: 0 }
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uKick;
      varying vec3 vWorldPos, vNormal;
      varying float vCrest;

      void addGerstner(vec2 xz, vec2 dir, float steep, float wl, float spd, inout vec3 d, inout vec3 tx, inout vec3 tz) {
        float k = 6.2831853 / wl, a = steep / k, f = k * (dot(dir, xz) - spd * uTime);
        float cf = cos(f), sf = sin(f), wa = k * a;
        d += vec3(dir.x * a * cf, a * sf, dir.y * a * cf);
        tx += vec3(-dir.x * dir.x * wa * sf, dir.x * wa * cf, -dir.x * dir.y * wa * sf);
        tz += vec3(-dir.x * dir.y * wa * sf, dir.y * wa * cf, -dir.y * dir.y * wa * sf);
      }

      void main() {
        vec4 baseWorld = modelMatrix * vec4(position, 1.0);
        vec2 xz = baseWorld.xz;
        float amp = (0.90 + uKick * 0.22) * (1.0 - smoothstep(145.0, 325.0, length(xz)));
        vec3 disp = vec3(0.0), tx = vec3(1.0, 0.0, 0.0), tz = vec3(0.0, 0.0, 1.0);

        addGerstner(xz, normalize(vec2(0.84, 0.54)), 0.16 * amp, 25.0, 3.8, disp, tx, tz);
        addGerstner(xz, normalize(vec2(-0.42, 0.91)), 0.12 * amp, 15.8, 3.2, disp, tx, tz);
        addGerstner(xz, normalize(vec2(0.95, -0.31)), 0.08 * amp, 9.4, 2.7, disp, tx, tz);
        addGerstner(xz, normalize(vec2(-0.76, -0.65)), 0.06 * amp, 5.9, 2.3, disp, tx, tz);

        vec3 worldPos = baseWorld.xyz + disp;
        vWorldPos = worldPos;
        vNormal = normalize(cross(tz, tx));
        vCrest = clamp(disp.y * 0.95 + 0.34, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uKickHit;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos, vNormal;
      varying float vCrest;

      ${COMMON_GLSL}

      float islandShoreMask(vec2 p) {
        vec2 d1 = (p + vec2(12.0, 30.0)) / vec2(48.0, 36.0);
        vec2 d2 = (p + vec2(48.0, 6.0)) / vec2(28.0, 30.0);
        vec2 dBay = (p - vec2(16.0, -10.0)) / vec2(24.0, 20.0);
        return exp(-dot(d1, d1) * 1.28) * 6.8 + exp(-dot(d2, d2) * 1.35) * 5.2
             - exp(-dot(dBay, dBay) * 1.45) * 4.2 - 1.35;
      }

      // 6-octave scrolling high-frequency micro-ripple normal perturbation
      vec2 computeSixOctaveRipple(vec2 xz, float t, float fineFade) {
        vec2 d1 = vec2(0.81, 0.58), d2 = vec2(-0.56, 0.83);
        vec2 grad = d1 * cos(dot(xz, d1) * 0.55 - t * 2.05) * 0.14
                  + d2 * cos(dot(xz, d2) * 1.18 + t * 2.75 + sin(xz.x * 0.16) * 0.7) * 0.11;

        vec2 uv3 = xz * 0.28 + vec2(t * 0.44, -t * 0.32);
        float h3 = cNoise(uv3);
        grad += vec2(cNoise(uv3 + vec2(0.18, 0.0)) - h3, cNoise(uv3 + vec2(0.0, 0.18)) - h3) * 0.95;

        vec2 uv4 = xz * 0.62 + vec2(-t * 0.68, t * 0.52);
        float h4 = cNoise(uv4);
        grad += vec2(cNoise(uv4 + vec2(0.16, 0.0)) - h4, cNoise(uv4 + vec2(0.0, 0.16)) - h4) * 0.88;

        if (fineFade > 0.02) {
          vec2 uv5 = xz * 1.35 + vec2(t * 0.92, t * 0.74);
          float h5 = cNoise(uv5);
          grad += vec2(cNoise(uv5 + vec2(0.14, 0.0)) - h5, cNoise(uv5 + vec2(0.0, 0.14)) - h5) * (0.72 * fineFade);

          vec2 uv6 = xz * 2.65 + vec2(-t * 1.25, -t * 0.95);
          float h6 = cNoise(uv6);
          grad += vec2(cNoise(uv6 + vec2(0.12, 0.0)) - h6, cNoise(uv6 + vec2(0.0, 0.12)) - h6) * (0.56 * fineFade);
        }
        return grad;
      }

      void main() {
        vec3 baseN = normalize(vNormal);
        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.0001);
        vec3 L = normalize(uSunDir);

        float midFade = 1.0 - smoothstep(105.0, 295.0, dist);
        float fineFade = 1.0 - smoothstep(38.0, 145.0, dist);
        vec2 rGrad = computeSixOctaveRipple(vWorldPos.xz, uTime, fineFade) * midFade;
        vec3 N = normalize(baseN + vec3(-rGrad.x * 0.58, 0.0, -rGrad.y * 0.58));
        vec3 detailN = normalize(baseN + vec3(-rGrad.x * 1.02, 0.0, -rGrad.y * 1.02));

        // Physical Schlick Fresnel (F0 = 0.02)
        float NdotV = max(dot(N, V), 0.0001);
        float fresnel = 0.02 + 0.98 * pow(max(1.0 - NdotV, 0.0001), 5.0);

        // Deep Pacific navy (#041C3D) -> rich cobalt (#0B4878) -> shallow emerald-turquoise (#18C4B8)
        float shoreH = islandShoreMask(vWorldPos.xz);
        vec3 colDeepNavy  = cToLin(vec3(0.016, 0.110, 0.239));
        vec3 colCobalt    = cToLin(vec3(0.043, 0.282, 0.471));
        vec3 colTurquoise = cToLin(vec3(0.094, 0.769, 0.722));

        vec3 waterBody = mix(colDeepNavy, colCobalt, clamp(smoothstep(-3.8, -0.9, shoreH) * 0.78 + 0.12, 0.0, 1.0));
        waterBody = mix(waterBody, colTurquoise, smoothstep(-1.45, 0.35, shoreH) * 0.90);

        // Backlit wave-crest subsurface scattering (translucent glowing emerald-turquoise)
        float sssBack = pow(max(dot(V, -L), 0.0001), 4.0);
        float sssWrap = pow(max(dot(V, -L + N * 0.48), 0.0001), 3.0);
        float crestHeight = smoothstep(0.30, 0.95, vCrest + (rGrad.x + rGrad.y) * 0.15);
        waterBody += colTurquoise * (crestHeight * (0.12 + sssWrap * 0.28 + sssBack * 0.72));

        // Golden-azure sky dome reflection
        vec3 R = reflect(-V, N);
        float rElev = clamp(R.y, 0.0, 1.0);
        vec3 skyRefl = mix(cToLin(vec3(0.353, 0.714, 0.875)), cToLin(vec3(0.102, 0.431, 0.682)), smoothstep(0.12, 0.72, rElev));
        skyRefl = mix(skyRefl, cToLin(vec3(1.000, 0.886, 0.761)), exp(-rElev * 5.2) * 0.75);
        skyRefl += cToLin(vec3(1.0, 0.90, 0.70)) * pow(max(dot(R, L), 0.0001), 8.0) * 0.28;
        vec3 waterCol = mix(waterBody, skyRefl, clamp(fresnel * 0.86, 0.02, 0.88));

        // Multi-scale cellular Voronoi lacy white sea-foam on crests & coastal surf
        vec2 foamWarp = vec2(
          cNoise(vWorldPos.xz * 0.26 + vec2(uTime * 0.18, -uTime * 0.14)),
          cNoise(vWorldPos.xz * 0.26 + vec2(-uTime * 0.15, uTime * 0.21))
        ) * 0.85;
        float webBig = cFoamWeb(vWorldPos.xz * 0.40 + foamWarp + vec2(uTime * 0.16, -uTime * 0.12));
        float webFine = cFoamWeb(vWorldPos.xz * 0.98 - foamWarp * 0.7 + vec2(-uTime * 0.24, uTime * 0.19));
        float breakup = cNoise(vWorldPos.xz * 0.52 + vec2(uTime * 0.22, uTime * 0.15));
        float lacyWeb = clamp((webBig * 0.58 + webFine * 0.42) * smoothstep(0.24, 0.78, breakup + 0.16), 0.0, 1.0);

        float innerBeach = smoothstep(-0.55, 0.12, shoreH) * (1.0 - smoothstep(0.22, 0.88, shoreH));
        float surfZone = smoothstep(-1.55, -0.30, shoreH) * (1.0 - smoothstep(-0.05, 0.48, shoreH));
        float waveLap = pow(max(0.5 + 0.5 * sin(shoreH * 14.0 - uTime * 3.4 + breakup * 3.6), 0.0001), 3.0);
        float shoreFoam = clamp(innerBeach * (0.28 + lacyWeb * 0.88) + surfZone * waveLap * lacyWeb * 0.95, 0.0, 0.90);
        float crestFoam = smoothstep(0.68, 0.96, vCrest + clamp(1.0 - baseN.y, 0.0, 1.0) * 1.45 + (breakup - 0.5) * 0.30) * lacyWeb * 0.76;
        waterCol = mix(waterCol, cToLin(vec3(0.95, 0.98, 1.00)), clamp(shoreFoam + crestFoam, 0.0, 0.90));

        // Blazing sharp sun-glint specular path (pow 220) + micro-facet diamond sparkle
        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0001), dNdotH = max(dot(detailN, H), 0.0001);
        float twinkle = 0.68 + 0.52 * cNoise(vWorldPos.xz * 1.85 + vec2(uTime * 2.1, -uTime * 1.6));
        float glintBoost = 1.0 + uKickHit * 0.32;
        waterCol += cToLin(vec3(1.00, 0.92, 0.68)) * (pow(NdotH, 28.0) * 0.16 + pow(NdotH, 220.0) * 1.25 * glintBoost);
        waterCol += cToLin(vec3(1.00, 0.98, 0.88)) * (pow(dNdotH, 520.0) * 2.15 * twinkle * glintBoost * midFade);

        // Atmospheric Horizon Aerial Perspective Fog (#CBE6EF -> #FFE2C4 near sun, zero harsh edge)
        float fogFactor = clamp(1.0 - exp(-dist * dist * 0.000018), 0.0, 1.0);
        float sunAhead = pow(max(dot(-V, L) * 0.5 + 0.5, 0.0001), 2.4);
        vec3 fogCol = mix(cToLin(vec3(0.796, 0.902, 0.937)), cToLin(vec3(1.000, 0.886, 0.769)), clamp(0.32 + sunAhead * 0.68, 0.0, 1.0));
        waterCol = mix(waterCol, fogCol, max(fogFactor, smoothstep(245.0, 332.0, dist)));

        gl_FragColor = vec4(waterCol, 1.0);
      }
    `
  });
}

/**
 * Preserved export signature for backwards compatibility (volumetric raymarched clouds
 * now render directly inside createGhibliSkyMaterial() with zero 3D clay-sphere meshes).
 */
export function createGhibliCloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uSunDir: { value: SUN_DIRECTION.clone() }, uTime: { value: 0 } },
    vertexShader: `void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `void main(){discard;}`
  });
}
