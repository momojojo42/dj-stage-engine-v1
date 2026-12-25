import * as THREE from 'three';
import type { AudioFrameState, EpisodeId, SkyMode } from '../types/stage';

export interface SkySystemController {
  readonly skyMode: SkyMode;
  readonly sunsetMix: number;
  readonly effectiveSunset: number;
  setSkyMode: (mode: SkyMode, instant?: boolean) => SkyMode;
  setEpisode: (episode: EpisodeId, instant?: boolean) => void;
  setCustomSkybox: (sourceUrl: string, isHdr: boolean, label: string) => Promise<void>;
  clearCustomSkybox: () => void;
  getCustomSkyboxLabel: () => string;
  update: (timeSec: number, dtSec: number, audio?: AudioFrameState) => void;
}

export function createSkySystem(
  scene: THREE.Scene,
  initialSkyMode: SkyMode = 'sunset',
  initialEpisode: EpisodeId = 'ep07'
): SkySystemController {
  let currentSkyMode: SkyMode = initialSkyMode;
  let currentEpisode: EpisodeId = initialEpisode;
  let currentSunsetMix = currentSkyMode === 'sunset' ? 1.0 : 0.0;
  let targetSunsetMix = currentSunsetMix;
  let currentEp08Mix = currentEpisode === 'ep08' ? 1.0 : 0.0;
  let targetEp08Mix = currentEp08Mix;

  const nightBgColor = new THREE.Color(0x03060f);
  const sunsetBgColor = new THREE.Color(0x160e1f);
  const ep08BgColor = new THREE.Color(0x0a1632);

  const nightFogColor = new THREE.Color(0x04070e);
  const sunsetFogColor = new THREE.Color(0x1c1222);
  const ep08FogColor = new THREE.Color(0x0e1d3e);

  scene.background = new THREE.Color(0x03060f);
  const sceneFog = new THREE.FogExp2(0x04070e, 0.0066);
  scene.fog = sceneFog;

  const skyUniforms = {
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uSunset: { value: currentSunsetMix },
    uEp08: { value: currentEp08Mix },
    uZenithCol: { value: new THREE.Color(0x03060f) },
    uMidSkyCol: { value: new THREE.Color(0x0b1830) },
    uBacklightCol: { value: new THREE.Color(0x14284a) },
    uLeftCyanGlow: { value: new THREE.Color(0x0d5c78) },
    uRightAmberGlow: { value: new THREE.Color(0x6e3a18) },
    uSunsetZenith: { value: new THREE.Color(0x141534) },
    uSunsetMagenta: { value: new THREE.Color(0x5c284e) },
    uSunsetCoral: { value: new THREE.Color(0xd96446) },
    uSunsetHorizon: { value: new THREE.Color(0xffbe6b) }
  };

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(185, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uKick;
        uniform float uSunset;
        uniform float uEp08;
        uniform vec3 uZenithCol;
        uniform vec3 uMidSkyCol;
        uniform vec3 uBacklightCol;
        uniform vec3 uLeftCyanGlow;
        uniform vec3 uRightAmberGlow;
        uniform vec3 uSunsetZenith;
        uniform vec3 uSunsetMagenta;
        uniform vec3 uSunsetCoral;
        uniform vec3 uSunsetHorizon;

        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm1d(float x) {
          float sum = 0.0;
          float amp = 0.52;
          float freq = 1.0;
          for (int i = 0; i < 4; i++) {
            sum += amp * vnoise(vec2(x * freq, 1.7 + float(i) * 3.1));
            freq *= 2.08;
            amp *= 0.48;
          }
          return sum;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float behindStage = smoothstep(-0.10, -0.72, dir.z);

          // MODE 0: Deep midnight-indigo festival sky
          float lowerBand = 1.0 - smoothstep(0.0, 0.56, elev);
          float gDist = (elev - 0.19) / 0.18;
          float gantryBand = exp(-(gDist * gDist));
          vec3 nightCol = mix(uZenithCol, uMidSkyCol, lowerBand);
          nightCol = mix(nightCol, uBacklightCol, gantryBand * behindStage * 0.62);

          float hDist = (elev - 0.09) / 0.16;
          float horizonBand = exp(-(hDist * hDist)) * behindStage;
          float leftMask = smoothstep(0.18, -0.58, dir.x);
          float rightMask = smoothstep(-0.18, 0.58, dir.x);
          float audioPulse = 1.0 + uKick * 0.20;
          nightCol += uLeftCyanGlow * horizonBand * leftMask * 0.34 * audioPulse;
          nightCol += uRightAmberGlow * horizonBand * rightMask * 0.26 * audioPulse;

          vec2 cloudUv = dir.xz / (elev + 0.32) * 1.4 + vec2(uTime * 0.008, -uTime * 0.004);
          float c1 = vnoise(cloudUv);
          float c2 = vnoise(cloudUv * 2.3 + vec2(4.2, 1.9));
          float wisps = (c1 * 0.65 + c2 * 0.35);
          float cloudMask = smoothstep(0.04, 0.32, elev) * (1.0 - smoothstep(0.45, 0.85, elev));
          nightCol *= (0.90 + wisps * 0.22 * cloudMask);

          // MODE 1: Coachella golden-hour sunset sky
          vec3 sunsetCol = mix(uSunsetHorizon, uSunsetCoral, smoothstep(0.02, 0.17, elev));
          sunsetCol = mix(sunsetCol, uSunsetMagenta, smoothstep(0.14, 0.38, elev));
          sunsetCol = mix(sunsetCol, uSunsetZenith, smoothstep(0.32, 0.72, elev));

          vec3 sunDir = normalize(vec3(-0.14, 0.085, -0.986));
          float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
          float sunHalo = pow(max(1e-4, sunDot), 6.0) * 0.42 + pow(max(1e-4, sunDot), 28.0) * 0.32;
          sunsetCol += uSunsetHorizon * sunHalo * (0.75 + 0.25 * smoothstep(0.32, 0.0, elev));

          vec2 sunsetCloudUv = (dir.xz / (elev + 0.24)) * vec2(0.85, 2.35) + vec2(uTime * 0.009, -uTime * 0.003);
          float sc1 = vnoise(sunsetCloudUv);
          float sc2 = vnoise(sunsetCloudUv * 2.4 + vec2(3.7, 2.1));
          float sc3 = vnoise(sunsetCloudUv * 5.2 - vec2(1.4, 4.6));
          float bandNoise = sc1 * 0.56 + sc2 * 0.30 + sc3 * 0.14;
          float sunsetCloudMask = smoothstep(0.05, 0.22, elev) * (1.0 - smoothstep(0.42, 0.74, elev));
          float cloudStreak = smoothstep(0.38, 0.76, bandNoise) * sunsetCloudMask;

          vec3 cloudShadow = mix(uSunsetMagenta, uSunsetZenith, 0.45);
          vec3 cloudGlow = mix(uSunsetCoral, uSunsetHorizon, 0.62);
          float rimCatch = smoothstep(0.32, 0.06, elev) * (0.55 + 0.45 * behindStage);
          sunsetCol = mix(sunsetCol, cloudShadow, cloudStreak * 0.24);
          sunsetCol += cloudGlow * cloudStreak * rimCatch * 0.24 * (0.94 + uKick * 0.10);
          sunsetCol *= 0.84;

          float sunsetFactor = clamp(uSunset, 0.0, 1.0);
          vec3 ep07Col = mix(nightCol, sunsetCol, sunsetFactor);

          // EP.08 framing sky: deep festival-blue / pastel-dusk so sunlit LED wall & 3D marshmallows pop
          vec3 ep08Zenith = vec3(0.025, 0.055, 0.145);
          vec3 ep08Mid = vec3(0.075, 0.165, 0.340);
          vec3 ep08Horizon = vec3(0.18, 0.25, 0.42);
          vec3 ep08Col = mix(ep08Horizon, ep08Mid, smoothstep(0.02, 0.28, elev));
          ep08Col = mix(ep08Col, ep08Zenith, smoothstep(0.24, 0.74, elev));
          ep08Col += vec3(0.18, 0.48, 0.66) * horizonBand * leftMask * 0.38 * audioPulse;
          ep08Col += vec3(0.62, 0.26, 0.46) * horizonBand * rightMask * 0.36 * audioPulse;
          ep08Col *= (0.92 + wisps * 0.16 * cloudMask);

          float ep08Factor = clamp(uEp08, 0.0, 1.0);
          vec3 col = mix(ep07Col, ep08Col, ep08Factor);

          // --- AUDIENCE-SIDE COACHELLA DESERT FESTIVAL HORIZON (dir.z > 0.15, +0 DC!) ---
          // Renders layered desert mountain silhouettes, festival palm crowns, distant FOH delay towers
          // with pulsing red/amber aviation beacons, and a golden-violet atmospheric valley haze band.
          float audienceMask = smoothstep(0.15, 0.38, dir.z) * (1.0 - ep08Factor * 0.75);
          if (audienceMask > 0.001 && dir.y < 0.18) {
            float az = atan(dir.x, max(0.001, dir.z));

            // 1) Far Coachella mountain range silhouette (San Jacinto / Santa Rosa ridges)
            float farRidge = 0.044 + 0.068 * fbm1d(az * 2.15 + 1.35) + 0.016 * fbm1d(az * 6.2 - 0.8);
            float farMtnMask = 1.0 - smoothstep(farRidge - 0.0024, farRidge + 0.0024, dir.y);
            vec3 farMtnNight = vec3(0.032, 0.046, 0.092);
            vec3 farMtnSunset = vec3(0.225, 0.138, 0.255);
            vec3 farMtnCol = mix(farMtnNight, farMtnSunset, sunsetFactor);
            float farCrestDelta = (dir.y - farRidge) / 0.007;
            float farCrestGlow = exp(-(farCrestDelta * farCrestDelta)) * sunsetFactor;
            farMtnCol += vec3(0.45, 0.20, 0.18) * farCrestGlow * 0.42;

            // 2) Closer desert foothill ridge in deep twilight violet-indigo (#1d142c)
            float nearRidge = 0.030 + 0.042 * fbm1d(az * 3.15 + 7.4) + 0.011 * fbm1d(az * 8.6 + 2.1);
            float nearMtnMask = 1.0 - smoothstep(nearRidge - 0.0018, nearRidge + 0.0018, dir.y);
            vec3 nearMtnNight = vec3(0.020, 0.028, 0.058);
            vec3 nearMtnSunset = vec3(0.114, 0.078, 0.173); // #1d142c
            vec3 nearMtnCol = mix(nearMtnNight, nearMtnSunset, sunsetFactor);
            float nearCrestRim = smoothstep(nearRidge - 0.012, nearRidge, dir.y) * nearMtnMask * sunsetFactor;
            nearMtnCol += vec3(0.22, 0.11, 0.16) * nearCrestRim * 0.45;

            vec3 horizonLayer = mix(col, farMtnCol, farMtnMask * 0.90);
            horizonLayer = mix(horizonLayer, nearMtnCol, nearMtnMask * 0.95);

            // 3) Silhouetted Coachella festival palm tree crowns along the valley perimeter
            float palmScale = 24.0;
            float palmCell = floor(az * palmScale);
            float palmSeed = hash21(vec2(palmCell, 5.13));
            float palmMask = 0.0;
            if (palmSeed > 0.42) {
              float palmCenterAz = (palmCell + 0.22 + 0.56 * hash21(vec2(palmCell, 11.7))) / palmScale;
              float palmTopY = 0.040 + 0.025 * hash21(vec2(palmCell, 19.3));
              float lean = (hash21(vec2(palmCell, 27.9)) - 0.5) * 0.008;
              float trunkProgress = clamp((dir.y - 0.015) / max(0.005, palmTopY - 0.015), 0.0, 1.0);
              float trunkAz = palmCenterAz + lean * trunkProgress * trunkProgress;
              float trunkWidth = mix(0.0016, 0.0007, trunkProgress);
              float trunkHit = (1.0 - smoothstep(trunkWidth * 0.65, trunkWidth * 1.45, abs(az - trunkAz)))
                * step(0.012, dir.y) * step(dir.y, palmTopY);

              // Starburst drooping palm frond crown
              vec2 crownD = vec2((az - (palmCenterAz + lean)) * 1.0, (dir.y - palmTopY) * 1.15);
              float crownR = length(crownD);
              float crownAng = atan(crownD.y, crownD.x);
              float frondWave = 0.5 + 0.5 * cos(crownAng * 7.0 + palmSeed * 6.2831);
              float frondReach = 0.0065 + 0.0055 * pow(max(1e-4, frondWave), 1.6) * (0.75 + 0.25 * smoothstep(0.4, -0.7, sin(crownAng)));
              float crownHit = 1.0 - smoothstep(frondReach - 0.0014, frondReach + 0.0014, crownR);
              palmMask = max(trunkHit, crownHit);
            }

            vec3 silNight = vec3(0.012, 0.018, 0.038);
            vec3 silSunset = vec3(0.086, 0.055, 0.135);
            vec3 silCol = mix(silNight, silSunset, sunsetFactor);
            horizonLayer = mix(horizonLayer, silCol, palmMask * 0.96);

            // 4) Distant FOH delay-tower silhouettes + pulsing red/amber aviation beacon pinpoints
            float towerMask = 0.0;
            vec3 beaconGlow = vec3(0.0);
            for (int t = 0; t < 5; t++) {
              float tf = float(t);
              float tAz = -0.64 + tf * 0.33 + 0.04 * sin(tf * 2.7);
              float tTop = 0.068 + 0.014 * fract(tf * 0.618 + 0.25);
              float dx = abs(az - tAz);

              // Slender vertical lattice mast + PA speaker hang crossbar near top
              float mastW = mix(0.0032, 0.0015, clamp((dir.y - 0.015) / max(0.01, tTop - 0.015), 0.0, 1.0));
              float mastHit = (1.0 - smoothstep(mastW * 0.6, mastW * 1.4, dx)) * step(0.010, dir.y) * step(dir.y, tTop);
              float barHit = (1.0 - smoothstep(0.005, 0.0085, dx))
                * (1.0 - smoothstep(0.0012, 0.0024, abs(dir.y - (tTop - 0.009))));
              towerMask = max(towerMask, max(mastHit, barHit));

              // Top red aviation warning beacon pinpoint + soft halo
              float dBeacon = length(vec2(az - tAz, dir.y - (tTop + 0.002)));
              float blink = 0.45 + 0.55 * smoothstep(-0.2, 0.6, sin(uTime * 2.4 + tf * 1.75));
              float dBeaconCore = dBeacon / 0.0016;
              float dBeaconHalo = dBeacon / 0.0058;
              float corePt = exp(-(dBeaconCore * dBeaconCore));
              float haloPt = exp(-(dBeaconHalo * dBeaconHalo)) * 0.34;
              beaconGlow += vec3(1.0, 0.16, 0.12) * (corePt * 1.15 + haloPt) * blink;

              // Warm amber FOH delay-tower worklight / festival beacon mid-shaft
              float dAmber = length(vec2(az - tAz, dir.y - (tTop - 0.014)));
              float dAmberCore = dAmber / 0.0018;
              float dAmberHalo = dAmber / 0.0065;
              float amberPt = exp(-(dAmberCore * dAmberCore)) + exp(-(dAmberHalo * dAmberHalo)) * 0.25;
              beaconGlow += vec3(1.0, 0.68, 0.28) * amberPt * 0.72;
            }
            horizonLayer = mix(horizonLayer, silCol * 0.85, towerMask * 0.96);
            horizonLayer += beaconGlow;

            // 5) Soft warm golden-violet atmospheric ground-haze band blending crowd perimeter into valley
            float hazeDelta = (dir.y - 0.028) / 0.036;
            float hazeBand = exp(-(hazeDelta * hazeDelta));
            float lowMist = 1.0 - smoothstep(0.015, 0.068, dir.y);
            vec3 nightHaze = vec3(0.048, 0.068, 0.135);
            vec3 sunsetHaze = mix(vec3(0.420, 0.235, 0.295), vec3(0.720, 0.415, 0.295), 0.34);
            vec3 valleyHazeCol = mix(nightHaze, sunsetHaze, sunsetFactor);
            horizonLayer = mix(horizonLayer, valleyHazeCol, clamp(hazeBand * 0.42 + lowMist * 0.48, 0.0, 0.78));

            col = mix(col, horizonLayer, audienceMask);
          }

          float floorCutoff = mix(smoothstep(-0.08, 0.02, dir.y), smoothstep(-0.18, -0.02, dir.y), audienceMask);
          col *= floorCutoff;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    })
  );
  skyDome.name = 'MidnightAtmosphericSkyDome';
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // Switchable Night / Golden-Hour / EP.08 Stage Fill & Low-Angle Rim Key Light
  const nightHemiSky = new THREE.Color(0x314e74);
  const sunsetHemiSky = new THREE.Color(0xff9d6e);
  const ep08HemiSky = new THREE.Color(0x66c4ee);

  const nightHemiGnd = new THREE.Color(0x05080f);
  const sunsetHemiGnd = new THREE.Color(0x241326);
  const ep08HemiGnd = new THREE.Color(0x1c152c);

  const hemiFill = new THREE.HemisphereLight(0x314e74, 0x05080f, 0.56);
  scene.add(hemiFill);

  const nightFrontKeyCol = new THREE.Color(0x88d4f0);
  const sunsetFrontKeyCol = new THREE.Color(0xffc27e);
  const ep08FrontKeyCol = new THREE.Color(0xffeef8);

  const frontSpecKey = new THREE.DirectionalLight(0x88d4f0, 0.44);
  frontSpecKey.position.set(-6.0, 14.0, 18.0);
  scene.add(frontSpecKey);

  const sunsetRimKey = new THREE.DirectionalLight(0xff9a52, 0.0);
  sunsetRimKey.position.set(-10.0, 6.8, -26.0);
  scene.add(sunsetRimKey);

  const tmpBg = new THREE.Color();
  const tmpFog = new THREE.Color();
  const tmpHemiSky = new THREE.Color();
  const tmpHemiGnd = new THREE.Color();
  const tmpFrontCol = new THREE.Color();

  let customSkyboxTex: THREE.Texture | null = null;
  let customSkyboxLabel = '';
  const skyTexLoader = new THREE.TextureLoader();

  const applySkyLighting = (s: number, e8: number) => {
    const clampedS = THREE.MathUtils.clamp(s, 0, 1);
    const clampedE8 = THREE.MathUtils.clamp(e8, 0, 1);
    skyUniforms.uSunset.value = clampedS;
    skyUniforms.uEp08.value = clampedE8;

    tmpBg.copy(nightBgColor).lerp(sunsetBgColor, clampedS).lerp(ep08BgColor, clampedE8);
    if (!customSkyboxTex && scene.background instanceof THREE.Color) {
      scene.background.copy(tmpBg);
    }

    tmpFog.copy(nightFogColor).lerp(sunsetFogColor, clampedS).lerp(ep08FogColor, clampedE8);
    sceneFog.color.copy(tmpFog);
    const ep07Density = THREE.MathUtils.lerp(0.0066, 0.0085, clampedS);
    sceneFog.density = THREE.MathUtils.lerp(ep07Density, 0.0056, clampedE8);

    tmpHemiSky.copy(nightHemiSky).lerp(sunsetHemiSky, clampedS).lerp(ep08HemiSky, clampedE8);
    tmpHemiGnd.copy(nightHemiGnd).lerp(sunsetHemiGnd, clampedS).lerp(ep08HemiGnd, clampedE8);
    hemiFill.color.copy(tmpHemiSky);
    hemiFill.groundColor.copy(tmpHemiGnd);
    hemiFill.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.56, 0.78, clampedS),
      0.74,
      clampedE8
    );

    tmpFrontCol
      .copy(nightFrontKeyCol)
      .lerp(sunsetFrontKeyCol, clampedS)
      .lerp(ep08FrontKeyCol, clampedE8);
    frontSpecKey.color.copy(tmpFrontCol);
    frontSpecKey.intensity = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.44, 0.54, clampedS),
      0.48,
      clampedE8
    );

    sunsetRimKey.intensity = clampedS * 0.95 * (1.0 - clampedE8 * 0.65);
  };

  applySkyLighting(currentSunsetMix, currentEp08Mix);

  const setSkyMode = (mode: SkyMode, instant = false): SkyMode => {
    currentSkyMode = mode;
    targetSunsetMix = mode === 'sunset' ? 1.0 : 0.0;
    if (instant) {
      currentSunsetMix = targetSunsetMix;
      applySkyLighting(currentSunsetMix, currentEp08Mix);
    }
    return currentSkyMode;
  };

  const setEpisode = (episode: EpisodeId, instant = true) => {
    currentEpisode = episode;
    targetEp08Mix = episode === 'ep08' ? 1.0 : 0.0;
    if (instant) {
      currentEp08Mix = targetEp08Mix;
      applySkyLighting(currentSunsetMix, currentEp08Mix);
    }
  };

  const update = (timeSec: number, dtSec: number, audio?: AudioFrameState) => {
    let dirty = false;
    if (Math.abs(currentSunsetMix - targetSunsetMix) > 0.0005) {
      const rate = 1.0 - Math.exp(-dtSec * 4.2);
      currentSunsetMix = THREE.MathUtils.lerp(currentSunsetMix, targetSunsetMix, rate);
      if (Math.abs(currentSunsetMix - targetSunsetMix) <= 0.001) {
        currentSunsetMix = targetSunsetMix;
      }
      dirty = true;
    }
    if (Math.abs(currentEp08Mix - targetEp08Mix) > 0.0005) {
      const rate = 1.0 - Math.exp(-dtSec * 5.0);
      currentEp08Mix = THREE.MathUtils.lerp(currentEp08Mix, targetEp08Mix, rate);
      if (Math.abs(currentEp08Mix - targetEp08Mix) <= 0.001) {
        currentEp08Mix = targetEp08Mix;
      }
      dirty = true;
    }
    if (dirty) {
      applySkyLighting(currentSunsetMix, currentEp08Mix);
    }

    skyUniforms.uTime.value = timeSec;
    skyUniforms.uKick.value = audio ? audio.kick : 0.25;
  };

  const clearCustomSkybox = () => {
    if (customSkyboxTex) {
      customSkyboxTex.dispose();
      customSkyboxTex = null;
    }
    customSkyboxLabel = '';
    skyDome.visible = true;
    scene.background = tmpBg.clone();
    applySkyLighting(currentSunsetMix, currentEp08Mix);
  };

  const setCustomSkybox = async (sourceUrl: string, isHdr: boolean, label: string): Promise<void> => {
    let loadedTex: THREE.Texture;
    if (isHdr) {
      const { RGBELoader } = await import('three/examples/jsm/loaders/RGBELoader.js');
      const rgbeLoader = new RGBELoader();
      loadedTex = await new Promise<THREE.Texture>((resolve, reject) => {
        rgbeLoader.load(
          sourceUrl,
          (tex) => {
            tex.mapping = THREE.EquirectangularReflectionMapping;
            resolve(tex);
          },
          undefined,
          () => reject(new Error('Failed to load HDR skybox'))
        );
      });
    } else {
      loadedTex = await new Promise<THREE.Texture>((resolve, reject) => {
        skyTexLoader.load(
          sourceUrl,
          (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.mapping = THREE.EquirectangularReflectionMapping;
            resolve(tex);
          },
          undefined,
          () => reject(new Error('Failed to load panoramic skybox image'))
        );
      });
    }

    if (customSkyboxTex) {
      customSkyboxTex.dispose();
    }
    customSkyboxTex = loadedTex;
    customSkyboxLabel = label;
    skyDome.visible = false;
    scene.background = loadedTex;
  };

  return {
    get skyMode() {
      return currentSkyMode;
    },
    get sunsetMix() {
      return currentSunsetMix;
    },
    get effectiveSunset() {
      return currentEpisode === 'ep08' ? 0.0 : currentSunsetMix;
    },
    setSkyMode,
    setEpisode,
    setCustomSkybox,
    clearCustomSkybox,
    getCustomSkyboxLabel: () => customSkyboxLabel,
    update
  };
}
