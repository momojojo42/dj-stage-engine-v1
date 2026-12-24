import * as THREE from 'three';
import type { AudioFrameState } from '../../types/stage';
import { buildCoastalThemePark } from './coasterPark';
import {
  COMMON_GLSL,
  createGerstnerOceanMaterial,
  createGhibliSkyMaterial
} from './coasterShaders';
import { computeIslandHeight, SUN_DIRECTION } from './coasterSpline';

export interface CoasterEnvironmentController {
  group: THREE.Group;
  drawCalls: number;
  update: (timeSec: number, dtSec: number, audio: AudioFrameState) => void;
  dispose: () => void;
}

/**
 * AAA Procedural PBR Coastal Island Terrain Shader:
 * - Wet dark glossy sand (y < 0.7m) -> warm sunlit golden beach sand (0.7..2.3m) with micro-grain
 * - Steep slopes (normal.y < 0.78) -> striated volcanic basalt & mossy Hawaiian coastal cliff rock
 * - Upper ridges -> variegated sunlit tropical canopy moss & emerald grass + resort boardwalk plaza
 * - Matching atmospheric horizon distance mist
 */
export function createIslandTerrainMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${COMMON_GLSL}

      void main() {
        vec3 baseN = normalize(vWorldNormal);
        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.0001);
        vec3 L = normalize(uSunDir);

        vec2 xz = vWorldPos.xz;
        float y = vWorldPos.y;

        // Multi-scale procedural rock, sand micro-grain, and tropical canopy variation
        float nMacro = cNoise(xz * 0.09);
        float nMid   = cNoise(xz * 0.32 + vec2(4.2, -3.1));
        float nFine  = cNoise(xz * 1.45 - vec2(1.7, 5.3));
        float nGrain = cNoise(xz * 4.20);

        // Procedural cliff strata + rock bump normal perturbation
        float strata = sin(y * 5.2 + nMid * 3.8 + nMacro * 2.4) * 0.5 + 0.5;
        float rockH0 = cNoise(xz * 0.55 + vec2(y * 0.65, -y * 0.45));
        float rockHx = cNoise(xz * 0.55 + vec2(0.18 + y * 0.65, -y * 0.45));
        float rockHz = cNoise(xz * 0.55 + vec2(y * 0.65, 0.18 - y * 0.45));
        vec3 rockBump = vec3(rockH0 - rockHx, 0.0, rockH0 - rockHz) * 1.85;

        // Steep slopes (normal.y < 0.78) automatically reveal striated volcanic basalt cliffs
        float cliffMask = smoothstep(0.84, 0.64, baseN.y + (nMid - 0.5) * 0.08);
        vec3 N = normalize(baseN + rockBump * (0.14 + cliffMask * 0.55));

        // 1. Wet dark sand (y < 0.7m) -> warm golden beach sand (0.7m..2.3m) with fine micro-grain
        vec3 colWetSand  = cToLin(vec3(0.45, 0.37, 0.27));
        vec3 colGoldSand = cToLin(vec3(0.91, 0.79, 0.58)) * (0.94 + nGrain * 0.12);
        float wetMask = 1.0 - smoothstep(0.32, 0.85, y + (nFine - 0.5) * 0.16);
        vec3 sandCol = mix(colGoldSand, colWetSand, wetMask);

        // 2. Variegated tropical canopy moss & emerald grass on upper ridges
        vec3 colDeepMoss = cToLin(vec3(0.11, 0.33, 0.21));
        vec3 colEmerald  = cToLin(vec3(0.20, 0.50, 0.27));
        vec3 colSunMoss  = cToLin(vec3(0.47, 0.69, 0.29));
        float canopyVar = clamp(nMacro * 0.52 + nMid * 0.32 + nFine * 0.16, 0.0, 1.0);
        vec3 grassCol = mix(colDeepMoss, colEmerald, smoothstep(0.18, 0.62, canopyVar));
        grassCol = mix(grassCol, colSunMoss, smoothstep(0.55, 0.92, canopyVar + clamp((y - 2.0) * 0.12, 0.0, 0.35)));

        // Sunlit coastal resort boardwalk plaza around (-6, -24)
        vec2 pRel = (xz + vec2(6.0, 24.0)) / vec2(18.0, 14.0);
        float plazaMask = exp(-dot(pRel, pRel) * 2.1);
        vec3 colPlaza = cToLin(vec3(0.92, 0.87, 0.76)) * (0.95 + nFine * 0.08);
        grassCol = mix(grassCol, colPlaza, smoothstep(0.36, 0.78, plazaMask) * 0.85);

        float grassMask = smoothstep(1.25, 2.35, y + (nMid - 0.5) * 0.45);
        vec3 surfaceCol = mix(sandCol, grassCol, grassMask);

        // 3. Striated volcanic basalt & mossy coastal cliff rock on steep faces
        vec3 colBasalt = cToLin(vec3(0.16, 0.18, 0.21));
        vec3 colTuff   = cToLin(vec3(0.34, 0.30, 0.26));
        vec3 colCliffMoss = cToLin(vec3(0.20, 0.38, 0.22));
        vec3 cliffCol = mix(colBasalt, colTuff, clamp(strata * 0.72 + nFine * 0.28, 0.0, 1.0));
        float ledgeMoss = smoothstep(0.45, 0.82, baseN.y) * smoothstep(0.42, 0.80, nMid);
        cliffCol = mix(cliffCol, colCliffMoss, ledgeMoss * 0.65);

        vec3 albedo = mix(surfaceCol, cliffCol, cliffMask);

        // Ambient occlusion in valleys & cliff crevices
        float ao = clamp(0.68 + smoothstep(0.5, 4.5, y) * 0.22 + nMid * 0.16 - cliffMask * (1.0 - strata) * 0.18, 0.48, 1.05);

        // Hemisphere sky/sand + golden sun + warm bounce + wet-sand/basalt specular sheen
        float NdotL = max(dot(N, L), 0.0);
        vec3 hemiCol = mix(cToLin(vec3(0.84, 0.72, 0.55)), cToLin(vec3(0.56, 0.82, 0.96)), N.y * 0.5 + 0.5);
        vec3 sunCol = cToLin(vec3(1.00, 0.95, 0.83)) * 1.48;
        vec3 bounceCol = cToLin(vec3(1.00, 0.78, 0.62)) * max(dot(N, normalize(vec3(-0.6, 0.25, 0.7))), 0.0) * 0.34;

        vec3 H = normalize(L + V);
        float specPow = mix(24.0, 96.0, wetMask);
        float specAmp = wetMask * 0.42 + cliffMask * 0.10 + (1.0 - grassMask) * 0.06;
        float spec = pow(max(dot(N, H), 0.0001), specPow) * specAmp * smoothstep(0.0, 0.25, NdotL);

        vec3 color = albedo * (hemiCol * 0.62 * ao + sunCol * NdotL + bounceCol) + cToLin(vec3(1.0, 0.96, 0.86)) * spec;

        // Matching Atmospheric Horizon Distance Mist
        float fogFactor = clamp(1.0 - exp(-dist * dist * 0.000018), 0.0, 1.0);
        float sunAhead = pow(max(dot(-V, L) * 0.5 + 0.5, 0.0001), 2.4);
        vec3 fogCol = mix(
          cToLin(vec3(0.796, 0.902, 0.937)),
          cToLin(vec3(1.000, 0.886, 0.769)),
          clamp(0.32 + sunAhead * 0.68, 0.0, 1.0)
        );
        color = mix(color, fogCol, fogFactor);

        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}

/**
 * Builds the 3D AAA Coastal Environment in strictly 5 Draw Calls (zero clay-sphere cloud meshes!):
 *  1. Sky Dome + 16-Step Volumetric Raymarched Cumulus Clouds + Sun God-Rays & Rainbow (1 DC)
 *  2. 3D Surfing-Demo Optical Gerstner Ocean with 6-Octave Ripples & Cellular Foam (1 DC)
 *  3. 3D Procedural PBR Coastal Island Terrain: Wet Sand, Volcanic Basalt Cliffs & Canopy (1 DC)
 *  4. 3D Coastal Theme Park Static Props: resort buildings, carousel, pavilion, trees (1 DC)
 *  5. 3D Live-Spinning White Ferris Wheel + 16 Pastel Gondolas (1 DC)
 */
export function createCoasterEnvironment(): CoasterEnvironmentController {
  const group = new THREE.Group();
  group.name = 'Coaster3DEnvironment';

  const disposables: Array<{ dispose: () => void }> = [];

  // Warm golden-summer coastal daylight rig (paired with sky-sun PMREM IBL in Coaster3DWorld)
  const hemiLight = new THREE.HemisphereLight(0x8cd2fa, 0xd8b88a, 0.92);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4d8, 1.95);
  sunLight.position.copy(SUN_DIRECTION).multiplyScalar(180);
  group.add(sunLight);

  const bounceLight = new THREE.DirectionalLight(0xffc6a2, 0.48);
  bounceLight.position.set(-80, 28, 95);
  group.add(bounceLight);

  // --- 1. Sky Dome + True Volumetric Raymarched Cumulus Clouds (1 DC) ---
  const skyGeo = new THREE.SphereGeometry(420, 32, 20);
  const skyMat = createGhibliSkyMaterial();
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);
  disposables.push(skyGeo, skyMat);

  // --- 2. Surfing-Demo Photorealistic Optical Ocean (1 DC, 64x64 Gerstner mesh) ---
  const oceanGeo = new THREE.PlaneGeometry(680, 680, 64, 64);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createGerstnerOceanMaterial();
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = 0;
  group.add(oceanMesh);
  disposables.push(oceanGeo, oceanMat);

  // --- 3. AAA Procedural PBR Coastal Island Terrain (1 DC: Wet Sand, Volcanic Cliffs, Canopy) ---
  const islandGeo = new THREE.PlaneGeometry(176, 152, 80, 72);
  islandGeo.rotateX(-Math.PI / 2);
  islandGeo.translate(-14, 0, -24);

  const iPos = islandGeo.getAttribute('position');
  for (let i = 0; i < iPos.count; i++) {
    const x = iPos.getX(i);
    const z = iPos.getZ(i);
    iPos.setY(i, computeIslandHeight(x, z));
  }
  islandGeo.computeVertexNormals();

  const islandMat = createIslandTerrainMaterial();
  const islandMesh = new THREE.Mesh(islandGeo, islandMat);
  group.add(islandMesh);
  disposables.push(islandGeo, islandMat);

  // Deterministic pseudo-random helper for coastal theme park foliage placement
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // --- 4 & 5. Coastal Theme Park Props & Live-Spinning Ferris Wheel (2 DC, IBL-lit PBR) ---
  const parkPbrMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.66,
    metalness: 0.08
  });
  disposables.push(parkPbrMat);

  const { parkMesh, ferrisWheelMesh, disposables: parkDisposables } = buildCoastalThemePark(
    parkPbrMat,
    rand
  );
  group.add(parkMesh);
  group.add(ferrisWheelMesh);
  disposables.push(...parkDisposables);

  const update = (timeSec: number, dtSec: number, audio: AudioFrameState) => {
    skyMat.uniforms.uTime.value = timeSec;
    skyMat.uniforms.uKick.value = audio.kick;
    skyMat.uniforms.uKickHit.value = audio.kickHit;
    skyMat.uniforms.uPitchHue.value = audio.pitchHue;
    skyMat.uniforms.uToneEnergy.value = audio.toneEnergy;

    oceanMat.uniforms.uTime.value = timeSec;
    oceanMat.uniforms.uKick.value = audio.kick;
    oceanMat.uniforms.uKickHit.value = audio.kickHit;

    // Live-spinning white Ferris wheel (accelerates subtly with music energy)
    ferrisWheelMesh.rotation.z -= dtSec * (0.26 + audio.energy * 0.18);
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    drawCalls: 5,
    update,
    dispose
  };
}
