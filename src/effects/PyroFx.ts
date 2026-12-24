import * as THREE from 'three';
import { createSeededRandom } from '../config/constants';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import { createHazePuffTexture } from '../stage/textures';
import type { AudioFrameState } from '../types/stage';

export interface PyroFxController {
  group: THREE.Group;
  triggerFireworks: (volleyCount?: number, preAgedSec?: number) => void;
  triggerSparks: (durationSec?: number) => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

interface FireworkShell {
  active: boolean;
  age: number;
  burstTime: number;
  duration: number;
  launchPos: THREE.Vector3;
  burstPos: THREE.Vector3;
  primaryColor: THREE.Color;
  secondaryColor: THREE.Color;
  burstSpeed: number;
  ringStyle: boolean;
}

interface SparkParticle {
  active: boolean;
  age: number;
  life: number;
  nozzleIdx: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  seed: number;
}

function createDynamicQuadInstGeo(count: number) {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;
  geo.instanceCount = count;
  return geo;
}

export function createPyroFx(enableInitialPyro = false): PyroFxController {
  const group = new THREE.Group();
  group.name = 'PyroFxGroup';

  const rand = createSeededRandom(202699);

  // --- 1. GRAND SKY FIREWORKS SYSTEM (1,416 Glowing Willow Sparks + 12 Core Flashes) ---
  const SHELL_COUNT = 12;
  const BURST_SPARKS_PER_SHELL = 108;
  const TRAIL_SPARKS_PER_SHELL = 10;
  const SPARKS_PER_SHELL = BURST_SPARKS_PER_SHELL + TRAIL_SPARKS_PER_SHELL;
  const TOTAL_FW_PARTICLES = SHELL_COUNT * SPARKS_PER_SHELL;

  const fwGeo = createDynamicQuadInstGeo(TOTAL_FW_PARTICLES);
  const fwPosArr = new Float32Array(TOTAL_FW_PARTICLES * 3);
  const fwVelArr = new Float32Array(TOTAL_FW_PARTICLES * 3);
  const fwColArr = new Float32Array(TOTAL_FW_PARTICLES * 3);
  const fwMetaArr = new Float32Array(TOTAL_FW_PARTICLES * 3);

  const fwPosAttr = new THREE.InstancedBufferAttribute(fwPosArr, 3).setUsage(THREE.DynamicDrawUsage);
  const fwVelAttr = new THREE.InstancedBufferAttribute(fwVelArr, 3).setUsage(THREE.DynamicDrawUsage);
  const fwColAttr = new THREE.InstancedBufferAttribute(fwColArr, 3).setUsage(THREE.DynamicDrawUsage);
  const fwMetaAttr = new THREE.InstancedBufferAttribute(fwMetaArr, 3).setUsage(THREE.DynamicDrawUsage);

  fwGeo.setAttribute('aPos', fwPosAttr);
  fwGeo.setAttribute('aVel', fwVelAttr);
  fwGeo.setAttribute('aColor', fwColAttr);
  fwGeo.setAttribute('aMeta', fwMetaAttr);

  const fwUniforms = { uTime: { value: 0 }, uHigh: { value: 0.25 } };
  const fwMat = new THREE.ShaderMaterial({
    uniforms: fwUniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aPos;
      attribute vec3 aVel;
      attribute vec3 aColor;
      attribute vec3 aMeta;

      uniform float uTime;
      uniform float uHigh;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vUv = uv;
        vColor = aColor;
        float size = aMeta.x;
        float alpha = aMeta.y;
        float seed = aMeta.z;

        if (alpha <= 0.001 || size <= 0.001) {
          vAlpha = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float twinkle = 0.74 + 0.26 * sin(uTime * 19.5 + seed * 43.0) + uHigh * 0.28;
        vAlpha = alpha * twinkle;

        vec3 toCam = cameraPosition - aPos;
        vec3 viewDir = toCam / max(1e-4, length(toCam));
        float spd = length(aVel);
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

        vec3 velDir = spd > 0.12 ? aVel / spd : camUp;
        vec3 projVel = velDir - viewDir * dot(velDir, viewDir);
        float projLen = length(projVel);
        vec3 streakAxis = projLen > 0.05 ? projVel / projLen : camUp;
        vec3 rawPerp = cross(viewDir, streakAxis);
        float perpLen = length(rawPerp);
        vec3 perpAxis = perpLen > 1e-4 ? rawPerp / perpLen : camRight;

        float streakLen = size * (1.35 + clamp(spd * 0.30, 0.0, 5.8));
        vec3 worldPos = aPos + perpAxis * (position.x * size * 0.94) + streakAxis * (position.y * streakLen);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float rSq = p.x * p.x * 1.45 + p.y * p.y * 0.80;
        float glow = exp(-rSq * 4.0);
        float core = exp(-rSq * 14.5);

        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.96), core * 0.74) * (1.55 * glow + 1.25 * core);
        float a = clamp((glow * 0.96 + core * 0.68) * vAlpha, 0.0, 1.0);
        if (a < 0.005) discard;
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const fwMesh = new THREE.Mesh(fwGeo, fwMat);
  fwMesh.name = 'SkyFireworksMesh';
  fwMesh.frustumCulled = false;
  fwMesh.renderOrder = 9;
  group.add(fwMesh);

  // Luminous Radial Burst Core Flashes
  const flashGeo = createDynamicQuadInstGeo(SHELL_COUNT);
  const flashPosArr = new Float32Array(SHELL_COUNT * 3);
  const flashColArr = new Float32Array(SHELL_COUNT * 3);
  const flashMetaArr = new Float32Array(SHELL_COUNT * 2);

  const flashPosAttr = new THREE.InstancedBufferAttribute(flashPosArr, 3).setUsage(THREE.DynamicDrawUsage);
  const flashColAttr = new THREE.InstancedBufferAttribute(flashColArr, 3).setUsage(THREE.DynamicDrawUsage);
  const flashMetaAttr = new THREE.InstancedBufferAttribute(flashMetaArr, 2).setUsage(THREE.DynamicDrawUsage);
  flashGeo.setAttribute('aPos', flashPosAttr);
  flashGeo.setAttribute('aColor', flashColAttr);
  flashGeo.setAttribute('aMeta', flashMetaAttr);

  const radialFlashMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec3 aPos;
      attribute vec3 aColor;
      attribute vec2 aMeta;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vColor = aColor;
        float sz = aMeta.x;
        float al = aMeta.y;
        vAlpha = al;
        if (al <= 0.002 || sz <= 0.002) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = aPos + camRight * (position.x * sz) + camUp * (position.y * sz);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float halo = exp(-r2 * 4.2) * (1.0 - r2);
        float core = exp(-r2 * 18.0);
        float star = (exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 3.2) + exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 3.2)) * 0.28;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.96), clamp(core * 0.85 + star * 0.4, 0.0, 1.0));
        float energy = (halo * 0.95 + core * 1.35 + star) * vAlpha;
        if (energy < 0.004) discard;
        gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const flashMesh = new THREE.Mesh(flashGeo, radialFlashMat);
  flashMesh.name = 'SkyFireworkCoreFlashes';
  flashMesh.frustumCulled = false;
  flashMesh.renderOrder = 10;
  group.add(flashMesh);

  const sparkDirs: THREE.Vector3[][] = [];
  const sparkSpeedMul: number[][] = [];
  const sparkSeeds: number[][] = [];
  const sparkIsSecondary: boolean[][] = [];

  for (let s = 0; s < SHELL_COUNT; s++) {
    const dirs: THREE.Vector3[] = [];
    const muls: number[] = [];
    const seeds: number[] = [];
    const secs: boolean[] = [];
    for (let k = 0; k < BURST_SPARKS_PER_SHELL; k++) {
      const golden = Math.PI * (3 - Math.sqrt(5));
      const y = 1 - (k / (BURST_SPARKS_PER_SHELL - 1)) * 2;
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * k + rand() * 0.32;
      dirs.push(
        new THREE.Vector3(
          Math.cos(theta) * rad + (rand() - 0.5) * 0.14,
          y + (rand() - 0.5) * 0.14,
          Math.sin(theta) * rad + (rand() - 0.5) * 0.14
        ).normalize()
      );
      muls.push(k % 3 === 0 ? 0.58 + rand() * 0.24 : 0.9 + rand() * 0.28);
      seeds.push(rand());
      secs.push(k % 3 === 0);
    }
    sparkDirs.push(dirs);
    sparkSpeedMul.push(muls);
    sparkSeeds.push(seeds);
    sparkIsSecondary.push(secs);
  }

  const palettes: [number, number][] = [
    [0x28f8ff, 0xf2fbff],
    [0xffc644, 0xfff6dc],
    [0xff2868, 0xffd0e2],
    [0x26f5ff, 0xffc654],
    [0xfff2d2, 0xffb83c]
  ];

  const shells: FireworkShell[] = Array.from({ length: SHELL_COUNT }, () => ({
    active: false,
    age: 0,
    burstTime: 0.52,
    duration: 3.15,
    launchPos: new THREE.Vector3(),
    burstPos: new THREE.Vector3(),
    primaryColor: new THREE.Color(0x28f8ff),
    secondaryColor: new THREE.Color(0xffffff),
    burstSpeed: 12.2,
    ringStyle: false
  }));

  let nextShellIdx = 0;
  let paletteCursor = 0;

  const spawnShell = (tx: number, ty: number, tz: number, palIdx: number, preAged = 0) => {
    const sh = shells[nextShellIdx];
    nextShellIdx = (nextShellIdx + 1) % SHELL_COUNT;
    const [c1, c2] = palettes[palIdx % palettes.length];
    sh.active = true;
    sh.burstTime = 0.46 + rand() * 0.14;
    sh.duration = sh.burstTime + 2.55 + rand() * 0.55;
    sh.age = preAged;
    sh.launchPos.set(tx + (rand() - 0.5) * 2.4, 16.5, tz);
    sh.burstPos.set(tx, ty, tz);
    sh.primaryColor.setHex(c1);
    sh.secondaryColor.setHex(c2);
    sh.burstSpeed = 10.6 + rand() * 3.8;
    sh.ringStyle = rand() < 0.18;
  };

  const triggerFireworks = (volleyCount = 5, preAgedSec = 0) => {
    const count = Math.max(1, Math.min(8, volleyCount));
    if (count === 5) {
      spawnShell(-23.8 + (rand() - 0.5) * 2.2, 24.8 + rand() * 2.4, -23.4, 0, preAgedSec + 0.04);
      spawnShell(-11.8 + (rand() - 0.5) * 2.4, 28.0 + rand() * 2.4, -24.4, 1, preAgedSec + 0.14);
      spawnShell(0.4 + (rand() - 0.5) * 2.6, 30.2 + rand() * 2.2, -25.2, 3, preAgedSec + 0.08);
      spawnShell(12.2 + (rand() - 0.5) * 2.4, 27.6 + rand() * 2.4, -24.2, 2, preAgedSec + 0.18);
      spawnShell(24.0 + (rand() - 0.5) * 2.2, 24.6 + rand() * 2.4, -23.2, 4, preAgedSec);
    } else if (count === 3) {
      spawnShell(-16.0 + (rand() - 0.5) * 2.8, 26.0 + rand() * 2.6, -23.6, 0, preAgedSec);
      spawnShell(0.4 + (rand() - 0.5) * 2.8, 29.4 + rand() * 2.4, -24.8, 1, preAgedSec + 0.1);
      spawnShell(16.2 + (rand() - 0.5) * 2.8, 25.8 + rand() * 2.6, -23.4, 2, preAgedSec + 0.05);
    } else {
      for (let i = 0; i < count; i++) {
        spawnShell(
          -24.0 + ((i + 0.5) / count) * 48.0 + (rand() - 0.5) * 3.8,
          24.5 + rand() * 7.2,
          -22.5 - rand() * 3.6,
          paletteCursor++,
          preAgedSec + i * 0.05
        );
      }
    }
  };

  // --- 2. 6 SPARKULAR COLD-SPARK FOUNTAINS + NOZZLE GLOWS ---
  const nozzleXs = [-15.0, -9.5, -4.5, 4.5, 9.5, 15.0];
  const nozzleZ = 1.8;

  const nozzleInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.32, 0.24, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.65, roughness: 0.45 }),
    nozzleXs.length
  );
  const tmpMat = new THREE.Matrix4();
  for (let i = 0; i < nozzleXs.length; i++) {
    tmpMat.makeTranslation(nozzleXs[i], 0.12, nozzleZ);
    nozzleInst.setMatrixAt(i, tmpMat);
  }
  nozzleInst.instanceMatrix.needsUpdate = true;
  setReflectorVisibility(nozzleInst, false);
  group.add(nozzleInst);

  const baseGlowGeo = createDynamicQuadInstGeo(nozzleXs.length);
  const baseGlowPosArr = new Float32Array(nozzleXs.length * 3);
  const baseGlowColArr = new Float32Array(nozzleXs.length * 3);
  const baseGlowMetaArr = new Float32Array(nozzleXs.length * 2);
  for (let i = 0; i < nozzleXs.length; i++) {
    baseGlowPosArr[i * 3 + 0] = nozzleXs[i];
    baseGlowPosArr[i * 3 + 1] = 0.36;
    baseGlowPosArr[i * 3 + 2] = nozzleZ;
    baseGlowColArr[i * 3 + 0] = 1.0;
    baseGlowColArr[i * 3 + 1] = 0.86;
    baseGlowColArr[i * 3 + 2] = 0.48;
    baseGlowMetaArr[i * 2 + 0] = 1.45;
  }
  const baseGlowMetaAttr = new THREE.InstancedBufferAttribute(baseGlowMetaArr, 2).setUsage(THREE.DynamicDrawUsage);
  baseGlowGeo.setAttribute('aPos', new THREE.InstancedBufferAttribute(baseGlowPosArr, 3));
  baseGlowGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(baseGlowColArr, 3));
  baseGlowGeo.setAttribute('aMeta', baseGlowMetaAttr);

  const baseGlowMesh = new THREE.Mesh(baseGlowGeo, radialFlashMat);
  baseGlowMesh.name = 'SparkularNozzleGlows';
  baseGlowMesh.frustumCulled = false;
  baseGlowMesh.renderOrder = 10;
  group.add(baseGlowMesh);

  const TOTAL_SPARKS = 720;
  const spGeo = createDynamicQuadInstGeo(TOTAL_SPARKS);
  const spPosArr = new Float32Array(TOTAL_SPARKS * 3);
  const spVelArr = new Float32Array(TOTAL_SPARKS * 3);
  const spColArr = new Float32Array(TOTAL_SPARKS * 3);
  const spMetaArr = new Float32Array(TOTAL_SPARKS * 3);

  const spPosAttr = new THREE.InstancedBufferAttribute(spPosArr, 3).setUsage(THREE.DynamicDrawUsage);
  const spVelAttr = new THREE.InstancedBufferAttribute(spVelArr, 3).setUsage(THREE.DynamicDrawUsage);
  const spColAttr = new THREE.InstancedBufferAttribute(spColArr, 3).setUsage(THREE.DynamicDrawUsage);
  const spMetaAttr = new THREE.InstancedBufferAttribute(spMetaArr, 3).setUsage(THREE.DynamicDrawUsage);
  spGeo.setAttribute('aPos', spPosAttr);
  spGeo.setAttribute('aVel', spVelAttr);
  spGeo.setAttribute('aColor', spColAttr);
  spGeo.setAttribute('aMeta', spMetaAttr);

  const spMesh = new THREE.Mesh(spGeo, fwMat);
  spMesh.name = 'ColdSparkFountainsMesh';
  spMesh.frustumCulled = false;
  spMesh.renderOrder = 9;
  group.add(spMesh);

  const sparks: SparkParticle[] = Array.from({ length: TOTAL_SPARKS }, (_, i) => ({
    active: false,
    age: 0,
    life: 0.9,
    nozzleIdx: i % nozzleXs.length,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    size: 0.16,
    seed: rand()
  }));

  // --- 3. 4 STAGE-TINTED CO2 CRYO JETS ---
  const cryoXs = [-12.5, -6.8, 6.8, 12.5];
  const cryoHeights = [5.8, 7.6, 7.2, 5.5];
  const cryoZ = 2.1;
  const PUFFS_PER_JET = 24;
  const TOTAL_CRYO_PUFFS = cryoXs.length * PUFFS_PER_JET;

  const cryoGeo = createDynamicQuadInstGeo(TOTAL_CRYO_PUFFS);
  const cryoOriginArr = new Float32Array(TOTAL_CRYO_PUFFS * 3);
  const cryoPhaseArr = new Float32Array(TOTAL_CRYO_PUFFS);
  const cryoRandArr = new Float32Array(TOTAL_CRYO_PUFFS);
  const cryoMaxHArr = new Float32Array(TOTAL_CRYO_PUFFS);
  const cryoTintArr = new Float32Array(TOTAL_CRYO_PUFFS * 3);

  const leftCyanTint = new THREE.Color(0x36f4ff);
  const rightGoldTint = new THREE.Color(0xffbe52);
  let cIdx = 0;
  for (let j = 0; j < cryoXs.length; j++) {
    const tint = cryoXs[j] < 0 ? leftCyanTint : rightGoldTint;
    for (let p = 0; p < PUFFS_PER_JET; p++) {
      cryoOriginArr[cIdx * 3 + 0] = cryoXs[j];
      cryoOriginArr[cIdx * 3 + 1] = 0.08;
      cryoOriginArr[cIdx * 3 + 2] = cryoZ;
      cryoPhaseArr[cIdx] = p / PUFFS_PER_JET;
      cryoRandArr[cIdx] = rand();
      cryoMaxHArr[cIdx] = cryoHeights[j];
      cryoTintArr[cIdx * 3 + 0] = tint.r;
      cryoTintArr[cIdx * 3 + 1] = tint.g;
      cryoTintArr[cIdx * 3 + 2] = tint.b;
      cIdx++;
    }
  }

  cryoGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(cryoOriginArr, 3));
  cryoGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(cryoPhaseArr, 1));
  cryoGeo.setAttribute('aRand', new THREE.InstancedBufferAttribute(cryoRandArr, 1));
  cryoGeo.setAttribute('aMaxH', new THREE.InstancedBufferAttribute(cryoMaxHArr, 1));
  cryoGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(cryoTintArr, 3));

  const cryoUniforms = {
    uMap: { value: createHazePuffTexture() },
    uTime: { value: 0 },
    uJetPower: { value: 0 }
  };

  const cryoMat = new THREE.ShaderMaterial({
    uniforms: cryoUniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute float aPhase;
      attribute float aRand;
      attribute float aMaxH;
      attribute vec3 aTint;
      uniform float uTime;
      uniform float uJetPower;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeightT;
      varying vec3 vTint;

      void main() {
        vUv = uv;
        vTint = aTint;
        if (uJetPower <= 0.005) {
          vAlpha = 0.0;
          vHeightT = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float t = fract(aPhase + uTime * (1.75 + aRand * 0.25));
        vHeightT = t;
        float height = pow(max(1e-4, t), 0.84) * (aMaxH + aRand * 0.85) * (0.68 + 0.32 * uJetPower);
        float turb = t * t;
        vec3 center = aOrigin + vec3(
          (sin(uTime * 3.4 + aRand * 19.0 + t * 5.0) * 0.55 + (aRand - 0.5) * 0.42) * turb,
          height,
          cos(uTime * 2.8 + aRand * 14.0 + t * 4.0) * 0.42 * turb
        );
        float width = (0.24 + pow(max(1e-4, t), 1.32) * 2.15) * (0.85 + 0.30 * aRand);
        float stretchY = mix(1.95, 1.12, smoothstep(0.0, 0.55, t));

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = center + camRight * (position.x * width) + camUp * (position.y * width * stretchY);
        float env = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.42, 1.0, t));
        vAlpha = env * mix(1.55, 0.72, smoothstep(0.0, 0.38, t)) * uJetPower * 0.26;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vHeightT;
      varying vec3 vTint;

      void main() {
        if (vAlpha <= 0.002) discard;
        vec4 tex = texture2D(uMap, vUv);
        vec2 p = vUv * 2.0 - 1.0;
        float coreRadial = exp(-dot(p, p) * 5.2);
        float tintMix = smoothstep(0.08, 0.62, vHeightT) * (1.0 - coreRadial * 0.42);
        vec3 col = mix(vec3(0.95, 0.99, 1.0), mix(vec3(0.88, 0.94, 1.0), vTint, 0.76), tintMix);
        float nozzleCore = (1.0 - smoothstep(0.0, 0.28, vHeightT)) * coreRadial * 0.55;
        float a = clamp((tex.a + nozzleCore) * vAlpha, 0.0, 0.85);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const cryoMesh = new THREE.Mesh(cryoGeo, cryoMat);
  cryoMesh.name = 'Co2CryoJetsMesh';
  cryoMesh.frustumCulled = false;
  cryoMesh.renderOrder = 8;
  group.add(cryoMesh);

  let sparkTimer = 0;
  let cryoTimer = 0;

  const triggerSparks = (durationSec = 3.2) => {
    sparkTimer = Math.max(sparkTimer, durationSec);
    cryoTimer = Math.max(cryoTimer, Math.min(2.4, durationSec * 0.75));
  };

  const sampleFannedSparkVel = (outVel: THREE.Vector3) => {
    const vy = 6.8 + rand() * 3.8;
    const fanMag = vy * (0.04 + Math.pow(rand(), 0.78) * 0.215);
    const az = rand() * Math.PI * 2;
    outVel.set(Math.cos(az) * fanMag, vy, Math.sin(az) * fanMag * 0.88);
  };

  const preWarmSparks = () => {
    sparkTimer = 4.4;
    cryoTimer = 2.6;
    const v0 = new THREE.Vector3();
    for (let i = 0; i < TOTAL_SPARKS; i++) {
      const sp = sparks[i];
      const nx = nozzleXs[sp.nozzleIdx];
      sp.active = true;
      sp.life = 0.78 + rand() * 0.46;
      sp.age = rand() * sp.life * 0.86;
      sampleFannedSparkVel(v0);
      sp.vel.set(v0.x, v0.y - 7.8 * sp.age, v0.z);
      sp.pos.set(
        nx + v0.x * sp.age * 0.92,
        Math.max(0.24, 0.24 + v0.y * sp.age - 0.5 * 7.8 * sp.age * sp.age),
        nozzleZ + v0.z * sp.age * 0.92
      );
      sp.size = 0.15 + rand() * 0.13;
    }
  };

  let initialPyroFired = false;
  let autoFireworkTimer = 2.8;
  if (enableInitialPyro) {
    initialPyroFired = true;
    triggerFireworks(5, 0.78);
    preWarmSparks();
  }

  const tmpVec = new THREE.Vector3();
  const goldWarm = new THREE.Color(0xffd260).multiplyScalar(1.24);
  const goldWhite = new THREE.Color(0xfff9e2).multiplyScalar(1.3);

  const update = (time: number, dt: number, audio?: AudioFrameState) => {
    const safeDt = Math.max(0.0001, Math.min(0.06, dt));
    fwUniforms.uTime.value = time;
    fwUniforms.uHigh.value = audio ? audio.high : 0.25;
    cryoUniforms.uTime.value = time;

    if (audio?.dropTrigger) {
      triggerFireworks(5, 0);
      triggerSparks(2.8);
      autoFireworkTimer = 5.0;
    }

    autoFireworkTimer -= safeDt;
    if (autoFireworkTimer <= 0) {
      if (enableInitialPyro && !initialPyroFired) {
        initialPyroFired = true;
        triggerFireworks(5, 0.45);
        triggerSparks(3.5);
      } else {
        triggerFireworks(rand() < 0.55 ? 5 : 3, 0);
      }
      autoFireworkTimer = 4.6 + rand() * 2.2;
    }

    const fwGravity = 4.2;
    const fwDrag = 1.24;

    for (let s = 0; s < SHELL_COUNT; s++) {
      const sh = shells[s];
      const baseIdx = s * SPARKS_PER_SHELL;

      if (!sh.active) {
        for (let k = 0; k < SPARKS_PER_SHELL; k++) fwMetaArr[(baseIdx + k) * 3 + 1] = 0;
        flashMetaArr[s * 2 + 1] = 0;
        continue;
      }

      sh.age += safeDt;
      if (sh.age >= sh.duration) {
        sh.active = false;
        for (let k = 0; k < SPARKS_PER_SHELL; k++) fwMetaArr[(baseIdx + k) * 3 + 1] = 0;
        flashMetaArr[s * 2 + 1] = 0;
        continue;
      }

      if (sh.age < sh.burstTime) {
        const u = sh.age / sh.burstTime;
        const easeU = 1 - (1 - u) * (1 - u);
        flashMetaArr[s * 2 + 1] = 0;
        for (let k = 0; k < BURST_SPARKS_PER_SHELL; k++) fwMetaArr[(baseIdx + k) * 3 + 1] = 0;

        for (let tIdx = 0; tIdx < TRAIL_SPARKS_PER_SHELL; tIdx++) {
          const pIdx = baseIdx + BURST_SPARKS_PER_SHELL + tIdx;
          const lag = Math.max(0, easeU - tIdx * 0.028);
          tmpVec.lerpVectors(sh.launchPos, sh.burstPos, lag);
          tmpVec.x += Math.sin(lag * 8.0 + s) * 0.25;

          fwPosArr[pIdx * 3 + 0] = tmpVec.x;
          fwPosArr[pIdx * 3 + 1] = tmpVec.y;
          fwPosArr[pIdx * 3 + 2] = tmpVec.z;
          fwVelArr[pIdx * 3 + 0] = (sh.burstPos.x - sh.launchPos.x) * 1.4;
          fwVelArr[pIdx * 3 + 1] = (sh.burstPos.y - sh.launchPos.y) * 1.8;
          fwVelArr[pIdx * 3 + 2] = 0;
          fwColArr[pIdx * 3 + 0] = 1.0;
          fwColArr[pIdx * 3 + 1] = 0.9;
          fwColArr[pIdx * 3 + 2] = 0.68;

          const headFade = 1.0 - tIdx / TRAIL_SPARKS_PER_SHELL;
          fwMetaArr[pIdx * 3 + 0] = 0.36 * (0.45 + 0.55 * headFade);
          fwMetaArr[pIdx * 3 + 1] = headFade * 0.95;
          fwMetaArr[pIdx * 3 + 2] = tIdx * 0.13 + s;
        }
      } else {
        const bt = sh.age - sh.burstTime;
        const lifeNorm = Math.min(1, bt / (sh.duration - sh.burstTime));
        const flashDuration = 0.62;
        if (bt < flashDuration) {
          const fu = bt / flashDuration;
          flashPosArr[s * 3 + 0] = sh.burstPos.x;
          flashPosArr[s * 3 + 1] = sh.burstPos.y - 0.15 * bt;
          flashPosArr[s * 3 + 2] = sh.burstPos.z;
          flashColArr[s * 3 + 0] = sh.primaryColor.r;
          flashColArr[s * 3 + 1] = sh.primaryColor.g;
          flashColArr[s * 3 + 2] = sh.primaryColor.b;
          flashMetaArr[s * 2 + 0] = (3.4 + fu * 5.6) * (0.85 + 0.25 * (sh.burstSpeed / 12.0));
          flashMetaArr[s * 2 + 1] = Math.min(1, bt / 0.055) * Math.pow(Math.max(0, 1 - fu), 1.65) * 1.15;
        } else {
          flashMetaArr[s * 2 + 1] = 0;
        }

        const dragFactor = (1 - Math.exp(-fwDrag * bt)) / fwDrag;
        const velDecay = Math.exp(-fwDrag * bt);
        const alpha = Math.pow(Math.max(0, 1 - lifeNorm), 1.4) * Math.min(1, bt * 14.0);
        const dirs = sparkDirs[s];
        const muls = sparkSpeedMul[s];
        const seeds = sparkSeeds[s];
        const secs = sparkIsSecondary[s];

        for (let k = 0; k < BURST_SPARKS_PER_SHELL; k++) {
          const pIdx = baseIdx + k;
          const dir = dirs[k];
          const spd0 = sh.burstSpeed * muls[k];
          const vx0 = dir.x * spd0;
          const vy0 = dir.y * spd0 * (sh.ringStyle ? 0.48 : 1.0);
          const vz0 = dir.z * spd0;

          fwPosArr[pIdx * 3 + 0] = sh.burstPos.x + vx0 * dragFactor;
          fwPosArr[pIdx * 3 + 1] = sh.burstPos.y + vy0 * dragFactor - 0.5 * fwGravity * bt * bt;
          fwPosArr[pIdx * 3 + 2] = sh.burstPos.z + vz0 * dragFactor;
          fwVelArr[pIdx * 3 + 0] = vx0 * velDecay;
          fwVelArr[pIdx * 3 + 1] = vy0 * velDecay - fwGravity * bt;
          fwVelArr[pIdx * 3 + 2] = vz0 * velDecay;

          const col = secs[k] ? sh.secondaryColor : sh.primaryColor;
          fwColArr[pIdx * 3 + 0] = col.r;
          fwColArr[pIdx * 3 + 1] = col.g;
          fwColArr[pIdx * 3 + 2] = col.b;
          fwMetaArr[pIdx * 3 + 0] = (secs[k] ? 0.36 : 0.48) * (0.68 + 0.32 * (1 - lifeNorm));
          fwMetaArr[pIdx * 3 + 1] = alpha * (0.86 + 0.14 * Math.sin(bt * 15 + seeds[k] * 12));
          fwMetaArr[pIdx * 3 + 2] = seeds[k];
        }
        for (let tIdx = 0; tIdx < TRAIL_SPARKS_PER_SHELL; tIdx++) {
          fwMetaArr[(baseIdx + BURST_SPARKS_PER_SHELL + tIdx) * 3 + 1] = 0;
        }
      }
    }

    fwPosAttr.needsUpdate = true;
    fwVelAttr.needsUpdate = true;
    fwColAttr.needsUpdate = true;
    fwMetaAttr.needsUpdate = true;
    flashPosAttr.needsUpdate = true;
    flashColAttr.needsUpdate = true;
    flashMetaAttr.needsUpdate = true;

    if (sparkTimer > 0) sparkTimer = Math.max(0, sparkTimer - safeDt);
    const nozzlePower = sparkTimer > 0 ? Math.min(1, sparkTimer * 2.2) : 0;
    for (let n = 0; n < nozzleXs.length; n++) {
      const flicker = 0.84 + 0.16 * Math.sin(time * 28.0 + n * 2.3);
      baseGlowMetaArr[n * 2 + 0] = 1.35 + 0.32 * flicker;
      baseGlowMetaArr[n * 2 + 1] = nozzlePower * flicker * 0.92;
    }
    baseGlowMetaAttr.needsUpdate = true;

    for (let i = 0; i < TOTAL_SPARKS; i++) {
      const sp = sparks[i];
      if (sp.active) {
        sp.age += safeDt;
        if (sp.age >= sp.life || sp.pos.y < 0.05) {
          sp.active = false;
        } else {
          sp.vel.y -= 7.8 * safeDt;
          sp.vel.x *= 1 - safeDt * 0.38;
          sp.vel.z *= 1 - safeDt * 0.38;
          sp.pos.addScaledVector(sp.vel, safeDt);
        }
      }
      if (!sp.active && sparkTimer > 0 && rand() < 0.54) {
        sp.active = true;
        sp.age = 0;
        sp.life = 0.76 + rand() * 0.48;
        sp.pos.set(nozzleXs[sp.nozzleIdx] + (rand() - 0.5) * 0.12, 0.24, nozzleZ + (rand() - 0.5) * 0.12);
        sampleFannedSparkVel(sp.vel);
        sp.size = 0.15 + rand() * 0.13;
      }
      if (sp.active) {
        const u = sp.age / sp.life;
        const alpha = Math.pow(Math.max(0, 1 - u), 1.28) * Math.min(1, sp.age * 18.0);
        spPosArr[i * 3 + 0] = sp.pos.x;
        spPosArr[i * 3 + 1] = sp.pos.y;
        spPosArr[i * 3 + 2] = sp.pos.z;
        spVelArr[i * 3 + 0] = sp.vel.x;
        spVelArr[i * 3 + 1] = sp.vel.y;
        spVelArr[i * 3 + 2] = sp.vel.z;
        const c = u < 0.38 ? goldWhite : goldWarm;
        spColArr[i * 3 + 0] = c.r;
        spColArr[i * 3 + 1] = c.g;
        spColArr[i * 3 + 2] = c.b;
        spMetaArr[i * 3 + 0] = sp.size;
        spMetaArr[i * 3 + 1] = alpha * 0.98;
        spMetaArr[i * 3 + 2] = sp.seed;
      } else {
        spMetaArr[i * 3 + 1] = 0;
      }
    }
    spPosAttr.needsUpdate = true;
    spVelAttr.needsUpdate = true;
    spColAttr.needsUpdate = true;
    spMetaAttr.needsUpdate = true;

    if (cryoTimer > 0) cryoTimer = Math.max(0, cryoTimer - safeDt);
    const targetJet = cryoTimer > 0 ? Math.min(1, cryoTimer * 1.8) : 0;
    cryoUniforms.uJetPower.value += (targetJet - cryoUniforms.uJetPower.value) * Math.min(1, safeDt * 9.0);
  };

  return { group, triggerFireworks, triggerSparks, update };
}
