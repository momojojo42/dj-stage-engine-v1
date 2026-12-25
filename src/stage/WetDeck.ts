import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { STAGE_BOUNDS } from '../config/constants';
import { isSkippedInReflection, setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState, EpisodeId } from '../types/stage';
import { sampleCoasterPalette } from './shaders/rollerCoasterShader';
import { createWetDeckMaskTexture } from './textures';

export interface WetDeckController {
  group: THREE.Group;
  refreshReflectionCache: (scene: THREE.Scene) => void;
  setActPalette: (actIndex: number, episode: EpisodeId, instant?: boolean) => void;
  setCoasterMode: (enabled: boolean, instant?: boolean) => void;
  update: (time: number, dt: number, audio?: AudioFrameState, sunset?: number) => void;
}

interface DeckActPalette {
  left: number;
  center: number;
  right: number;
}

const EP07_DECK_PALETTES: readonly DeckActPalette[] = [
  // Scene 1: Distant Signals — Midnight cyan
  { left: 0x16d0ff, center: 0x66ebff, right: 0x387cff },
  // Scene 2: Behind The Glass — Tense cyan-to-crimson glass tension
  { left: 0x22e4ff, center: 0xff6680, right: 0xff284c },
  // Scene 3: Teaming Up — Intense crimson red-alert firewall
  { left: 0xff1638, center: 0xff4054, right: 0xff6e38 },
  // Scene 4: Breaking Free — Explosive turquoise + molten-gold drop
  { left: 0x20f8ff, center: 0xfff2c8, right: 0xffb438 },
  // Scene 5: Fingertip Union — Radiant golden sunrise
  { left: 0xffb446, center: 0xffe296, right: 0xffcf6a },
  // Scene 6: Shared Horizon — Twilight dusk cooling back into midnight cyan
  { left: 0x38c2ff, center: 0x9ad4ff, right: 0xd888ff }
];

const EP08_DECK_PALETTE: DeckActPalette = {
  left: 0x5ce1ff,
  center: 0xffc4e2,
  right: 0xff7eb8
};

const SKIPPED_GROUP_NAMES = new Set(['FestivalCrowdGroup', 'SlantedRainStreaks']);

export function createWetDeck(): WetDeckController {
  const group = new THREE.Group();
  group.name = 'WetStageDeckGroup';

  const { deckWidth, deckMinZ, deckMaxZ, deckY } = STAGE_BOUNDS;
  const deckDepth = deckMaxZ - deckMinZ; // 21.5m
  const deckCenterZ = (deckMinZ + deckMaxZ) * 0.5; // -7.75m

  // 1. Real-time planar mirror Reflector with zero-allocation reflection-cull cache!
  const reflector = new Reflector(new THREE.PlaneGeometry(deckWidth, deckDepth), {
    clipBias: 0.003,
    textureWidth: 768,
    textureHeight: 768,
    color: 0x647f9c
  });
  reflector.rotation.x = -Math.PI * 0.5;
  reflector.position.set(0, deckY, deckCenterZ);
  reflector.name = 'WetDeckReflector';

  const cachedSkipObjects: THREE.Object3D[] = [];
  const cachedPrevVis: boolean[] = [];
  let cacheBuilt = false;

  const refreshReflectionCache = (scene: THREE.Scene) => {
    cachedSkipObjects.length = 0;
    cachedPrevVis.length = 0;

    // Walk top-down and stop descending once a whole parent subtree is marked skipped!
    const collect = (obj: THREE.Object3D) => {
      if (obj === reflector) return;
      if (SKIPPED_GROUP_NAMES.has(obj.name) || isSkippedInReflection(obj)) {
        cachedSkipObjects.push(obj);
        cachedPrevVis.push(obj.visible);
        return;
      }
      const children = obj.children;
      for (let i = 0; i < children.length; i++) {
        collect(children[i]);
      }
    };
    collect(scene);
    cacheBuilt = true;
  };

  const originalOnBeforeRender = reflector.onBeforeRender;
  reflector.onBeforeRender = (renderer, scene, camera, geometry, material, renderGroup) => {
    if (!cacheBuilt) {
      refreshReflectionCache(scene);
    }

    const n = cachedSkipObjects.length;
    for (let i = 0; i < n; i++) {
      const obj = cachedSkipObjects[i];
      cachedPrevVis[i] = obj.visible;
      obj.visible = false;
    }

    try {
      originalOnBeforeRender.call(reflector, renderer, scene, camera, geometry, material, renderGroup);
    } finally {
      for (let i = 0; i < n; i++) {
        cachedSkipObjects[i].visible = cachedPrevVis[i];
      }
    }
  };
  group.add(reflector);

  // 2. Photorealistic dark wet brushed concert deck coat (100% NaN-safe GLSL)
  const maskTex = createWetDeckMaskTexture();
  maskTex.repeat.set(4.6, 1.85);

  const wetCoatUniforms = {
    uMask: { value: maskTex },
    uTime: { value: 0 },
    uKick: { value: 0.28 },
    uSunset: { value: 0.0 },
    uLeftCyan: { value: new THREE.Color(0x28e8ff) },
    uCenterGold: { value: new THREE.Color(0xffc060) },
    uRightCrimson: { value: new THREE.Color(0xff3852) },
    uSunsetTint: { value: new THREE.Color(0xff9c58) }
  };

  const wetCoatMat = new THREE.ShaderMaterial({
    uniforms: wetCoatUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMask;
      uniform float uTime;
      uniform float uKick;
      uniform float uSunset;
      uniform vec3 uLeftCyan;
      uniform vec3 uCenterGold;
      uniform vec3 uRightCrimson;
      uniform vec3 uSunsetTint;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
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

      float wetAsphaltMicro(vec2 worldXZ) {
        return vnoise(worldXZ * 0.65 + vec2(1.7, 3.1)) * 0.45
          + vnoise(worldXZ * 2.40 + vec2(8.3, 2.4)) * 0.35
          + vnoise(worldXZ * 8.80 + vec2(4.1, 6.9)) * 0.20;
      }

      float brushedDeckGrain(vec2 worldXZ, out float panelVar) {
        vec2 panelId = floor(worldXZ * vec2(0.75, 0.38));
        panelVar = hash21(panelId);
        float streakFine = sin(worldXZ.x * 38.0 + panelVar * 12.0 + sin(worldXZ.y * 2.0) * 1.1) * 0.5 + 0.5;
        float plankBand = hash11(floor(worldXZ.x * 2.2));
        float crossMicro = sin(worldXZ.y * 10.0 + plankBand * 6.2831) * 0.5 + 0.5;
        return mix(streakFine, crossMicro, 0.32) * 0.68 + panelVar * 0.32;
      }

      void main() {
        vec2 tiledUv = vUv * vec2(4.6, 1.85);
        vec3 m = texture2D(uMask, tiledUv).rgb;
        float rawPuddle = smoothstep(0.16, 0.84, m.r);
        float seam = m.g;
        float grit = m.b;

        float panelVar = 0.5;
        float grain = brushedDeckGrain(vWorldPos.xz, panelVar);
        float microRough = wetAsphaltMicro(vWorldPos.xz);
        float puddle = clamp(rawPuddle * (0.78 + panelVar * 0.26) + (microRough - 0.5) * 0.32, 0.0, 1.0);

        vec3 toCam = cameraPosition - vWorldPos;
        float distCam = max(1e-4, length(toCam));
        float ndotv = clamp(toCam.y / distCam, 0.0, 1.0);
        float fresnel = pow(max(1e-4, 1.0 - ndotv), 2.7);

        vec3 darkAsphalt = mix(vec3(0.008, 0.011, 0.018), vec3(0.019, 0.012, 0.019), uSunset)
          * (0.72 + grain * 0.26 + grit * 0.16 + microRough * 0.14)
          * (1.0 - seam * 0.45);

        float xNorm = clamp(vWorldPos.x / 24.0, -1.0, 1.0);
        vec3 stageTint = mix(uLeftCyan, uCenterGold, smoothstep(-0.78, 0.18, xNorm));
        stageTint = mix(stageTint, uRightCrimson, smoothstep(0.48, 1.05, xNorm) * 0.45);
        stageTint = mix(stageTint, uSunsetTint, uSunset * 0.34);

        float bx = vWorldPos.x * 0.28;
        float bz = (vWorldPos.z + 0.15) * 0.52;
        float boothFrontGlow = exp(-(bx * bx + bz * bz));

        float lipDz = (vWorldPos.z - 2.35) * 0.65;
        float frontStrobeSheen = exp(-(lipDz * lipDz)) * smoothstep(31.5, 22.0, abs(vWorldPos.x));
        float subtleShimmer = 0.94 + 0.06 * sin(uTime * 1.5 + vWorldPos.x * 0.38 + microRough * 3.0);

        vec3 dampSheen = stageTint * (0.032 + fresnel * 0.068) * (0.48 + grain * 0.36 + puddle * 0.32);
        dampSheen += uSunsetTint * uSunset * (0.018 + fresnel * 0.082) * (0.35 + puddle * 0.65);
        dampSheen += uLeftCyan * boothFrontGlow * (0.095 + puddle * 0.075) * subtleShimmer;
        dampSheen += uLeftCyan * frontStrobeSheen * (0.065 + uKick * 0.105) * (0.5 + puddle * 0.72);

        float wingFade = smoothstep(32.0, 22.0, abs(vWorldPos.x));
        vec3 finalRgb = (darkAsphalt + dampSheen) * (0.48 + 0.52 * wingFade);

        float frontLipBand = exp(-(lipDz * lipDz) * 0.45);
        float puddleAlpha = mix(0.73, 0.20, puddle) - frontLipBand * puddle * 0.08;
        float boothRoughBoost = boothFrontGlow * (0.04 + (1.0 - microRough) * 0.07);
        float alpha = clamp(
          puddleAlpha - fresnel * 0.10 + seam * 0.10 + (1.0 - microRough) * 0.06 + boothRoughBoost,
          0.24,
          0.84
        );

        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: false
  });

  const wetCoatMesh = new THREE.Mesh(new THREE.PlaneGeometry(deckWidth, deckDepth), wetCoatMat);
  wetCoatMesh.rotation.x = -Math.PI * 0.5;
  wetCoatMesh.position.set(0, deckY + 0.005, deckCenterZ);
  wetCoatMesh.name = 'WetDeckCoatOverlay';
  setReflectorVisibility(wetCoatMesh, false);
  group.add(wetCoatMesh);

  // 3. Elevated Front Stage Riser Skirt, Lip Bar & Raked Festival Pit Ground (all y <= 0 -> skipReflection!)
  const frontSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth, 3.0, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.35, roughness: 0.74 })
  );
  frontSkirt.position.set(0, -1.5, deckMaxZ - 0.14);
  setReflectorVisibility(frontSkirt, false);
  group.add(frontSkirt);

  const frontLip = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth, 0.06, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x26303d, metalness: 0.88, roughness: 0.26 })
  );
  frontLip.position.set(0, -0.028, deckMaxZ + 0.015);
  setReflectorVisibility(frontLip, false);
  group.add(frontLip);

  const pitGeo = new THREE.PlaneGeometry(98, 28, 1, 1);
  pitGeo.rotateX(-Math.PI * 0.5);
  const pitGroundMat = new THREE.MeshBasicMaterial({ color: 0x030508 });
  const pitGround = new THREE.Mesh(pitGeo, pitGroundMat);
  pitGround.position.set(0, -1.35, 14.5);
  pitGround.rotation.x = -0.1;
  setReflectorVisibility(pitGround, false);
  group.add(pitGround);

  const nightPitCol = new THREE.Color(0x030508);
  const sunsetPitCol = new THREE.Color(0x110a15);
  const targetLeftCol = wetCoatUniforms.uLeftCyan.value.clone();
  const targetCenterCol = wetCoatUniforms.uCenterGold.value.clone();
  const targetRightCol = wetCoatUniforms.uRightCrimson.value.clone();
  const coasterLeftCol = new THREE.Color();
  const coasterCenterCol = new THREE.Color();
  const coasterRightCol = new THREE.Color();
  const blendedLeftCol = new THREE.Color();
  const blendedCenterCol = new THREE.Color();
  const blendedRightCol = new THREE.Color();
  let coasterMix = 0;
  let targetCoasterMix = 0;

  const setCoasterMode = (enabled: boolean, instant = false) => {
    targetCoasterMix = enabled ? 1.0 : 0.0;
    if (instant) {
      coasterMix = targetCoasterMix;
    }
  };

  const setActPalette = (actIndex: number, episode: EpisodeId, instant = false) => {
    const safeIdx = THREE.MathUtils.clamp(
      Number.isFinite(actIndex) ? Math.round(actIndex) : 0,
      0,
      EP07_DECK_PALETTES.length - 1
    );
    const pal = episode === 'ep08' ? EP08_DECK_PALETTE : EP07_DECK_PALETTES[safeIdx];
    targetLeftCol.setHex(pal.left);
    targetCenterCol.setHex(pal.center);
    targetRightCol.setHex(pal.right);

    if (instant && coasterMix < 0.01) {
      wetCoatUniforms.uLeftCyan.value.copy(targetLeftCol);
      wetCoatUniforms.uCenterGold.value.copy(targetCenterCol);
      wetCoatUniforms.uRightCrimson.value.copy(targetRightCol);
    }
  };

  const update = (time: number, dt: number, audio?: AudioFrameState, sunset = 0) => {
    const safeDt = Math.max(0.0001, Math.min(0.1, dt));
    if (Math.abs(coasterMix - targetCoasterMix) > 0.0005) {
      const step = safeDt / 0.95;
      coasterMix =
        coasterMix < targetCoasterMix
          ? Math.min(targetCoasterMix, coasterMix + step)
          : Math.max(targetCoasterMix, coasterMix - step);
    } else {
      coasterMix = targetCoasterMix;
    }

    const lerpRate = 1.0 - Math.exp(-safeDt * 3.5);
    if (coasterMix > 0.002) {
      const smoothMix = coasterMix * coasterMix * (3.0 - 2.0 * coasterMix);
      sampleCoasterPalette(
        audio ? audio.pitchHue : 0.52,
        coasterCenterCol,
        coasterLeftCol,
        coasterRightCol,
        audio ? audio.kick : 0.25,
        audio ? audio.toneEnergy : 0.24
      );
      blendedLeftCol.copy(targetLeftCol).lerp(coasterLeftCol, smoothMix);
      blendedCenterCol.copy(targetCenterCol).lerp(coasterCenterCol, smoothMix);
      blendedRightCol.copy(targetRightCol).lerp(coasterRightCol, smoothMix);
      wetCoatUniforms.uLeftCyan.value.lerp(blendedLeftCol, lerpRate);
      wetCoatUniforms.uCenterGold.value.lerp(blendedCenterCol, lerpRate);
      wetCoatUniforms.uRightCrimson.value.lerp(blendedRightCol, lerpRate);
    } else {
      wetCoatUniforms.uLeftCyan.value.lerp(targetLeftCol, lerpRate);
      wetCoatUniforms.uCenterGold.value.lerp(targetCenterCol, lerpRate);
      wetCoatUniforms.uRightCrimson.value.lerp(targetRightCol, lerpRate);
    }

    const s = THREE.MathUtils.clamp(sunset, 0, 1);
    wetCoatUniforms.uTime.value = time;
    wetCoatUniforms.uKick.value = audio ? Math.max(audio.subBass * 1.05, audio.kick * 0.88) : 0.28;
    wetCoatUniforms.uSunset.value = s;
    pitGroundMat.color.copy(nightPitCol).lerp(sunsetPitCol, s);
  };

  return { group, refreshReflectionCache, setActPalette, setCoasterMode, update };
}
