import * as THREE from 'three';
import { createSeededRandom, PERF_BUDGETS } from '../../config/constants';
import { setReflectorVisibility } from '../../core/GeometryOptimizer';
import type { AudioFrameState, CrowdWaveMode } from '../../types/stage';
import { HERO_FAN_PLACEMENTS } from '../HeroFans';
import {
  buildLod1CrowdArchetypes,
  buildProceduralCrowdArchetypes,
  CROWD_ARCHETYPE_NAMES,
  loadCrowdHeroArchetypes
} from './CrowdArchetypes';
import { CROWD_CHOREOGRAPHY_GLSL, CROWD_WAVE_INDEX } from './CrowdChoreography';

export interface CrowdController {
  group: THREE.Group;
  ready?: Promise<void>;
  setWaveMode: (mode: CrowdWaveMode) => CrowdWaveMode;
  getWaveMode: () => CrowdWaveMode;
  setDensityScale: (scale: number) => number;
  getCrowdCount: () => number;
  update: (time: number, audio?: AudioFrameState, sunset?: number) => void;
}

interface FanInstanceRecord {
  mat: THREE.Matrix4;
  skin: THREE.Color;
  top: THREE.Color;
  hair: THREE.Color;
  pants: THREE.Color;
  phase: number;
  sway: number;
  heightScale: number;
  xyloBias: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  archetypeIdx: number;
}

interface ArchetypeBatch {
  mesh: THREE.InstancedMesh;
  skinAttr: THREE.InstancedBufferAttribute;
  topAttr: THREE.InstancedBufferAttribute;
  hairAttr: THREE.InstancedBufferAttribute;
  pantsAttr: THREE.InstancedBufferAttribute;
  animMetaAttr: THREE.InstancedBufferAttribute;
}

const TOTAL_CROWD_COUNT = PERF_BUDGETS.crowdCount; // Exact 2,500 fans
const LOD0_CROWD_COUNT = 700; // Closest 700 fans (175 x 4 full 3x-detail Blender GLB archetypes)
const PRIME_PIT_ROWS = 30;
const PRIME_PIT_COLS = 45; // 30 x 45 = 1,350 densely & symmetrically packed prime pit fans (z = 3.1..18.5m)
const BACK_BOWL_ROWS = 23;
const BACK_BOWL_COLS = 50; // 23 x 50 = 1,150 back amphitheater fans (z = 18.5..33.0m) -> exact 2,500 total
const SMARTPHONE_COUNT = 650;

// 6 realistic matte-calibrated skin tones (fair East Asian -> deep espresso)
const SKIN_PALETTE_HEX = [0xe2be9f, 0xd4a988, 0xbc8c67, 0xa2714f, 0x7e5237, 0x513324] as const;

// 16 Coachella / Seoul / Tokyo trendy night-integrated streetwear top colorways
const TOP_PALETTE_HEX = [
  0x232833, // Charcoal techwear
  0xd6d9df, // Bone white
  0x84c94b, // Cyber lime
  0x269cb8, // Electric cyan
  0xc4675c, // Dusty coral
  0x8d79b3, // Pastel lilac
  0x2f5da8, // Cobalt
  0xa6533a, // Terracotta
  0x5c7c68, // Sage green
  0x6b2638, // Burgundy
  0x14171f, // Obsidian
  0xcfc4ae, // Cream varsity
  0x3e526b, // Slate denim
  0xab977a, // Warm sand
  0x5e3470, // Electric plum
  0xb87235  // Burnt amber
] as const;

// 8 grounded streetwear pants / cargo / sneaker palettes
const PANTS_PALETTE_HEX = [
  0x151820,
  0x222733,
  0x2e3540,
  0x3b352e,
  0x26332c,
  0x1c2536,
  0x45413b,
  0x111319
] as const;

// 10 trendy hair / bucket-hat / cat-beanie colors
const HAIR_PALETTE_HEX = [
  0x14161e, // Jet black
  0xd6dde8, // Frost white
  0x281c16, // Espresso
  0x523121, // Warm chestnut
  0xa99272, // Ash blonde
  0x8e72a8, // Pastel lilac
  0x2b7e88, // Cyber teal
  0x612436, // Burgundy
  0x4b573b, // Olive bucket
  0xa89982  // Beige cap
] as const;

/**
 * Outdoor festival amphitheater ground rake matching WetDeck pit slope:
 * - Front pit frames bottom ~14-18% of Hero view without EVER blocking RANDOM.JO booth logo
 * - Gentle amphitheater rise behind Hero camera creates a colossal packed stadium bowl
 *   from High Wide (Key 5), Rear Booth (Key 6), and Left/Right Side (Keys 3-4).
 */
function amphitheaterFloorY(x: number, z: number): number {
  const baseSlope =
    z <= 21.0
      ? -1.84 + (z - 3.1) * 0.116
      : 0.2364 + (z - 21.0) * 0.098;

  const wingBowl = THREE.MathUtils.smoothstep(Math.abs(x), 7.5, 28.0) * 0.30;

  // Subtle FOH crane-rail dip around z=22.8, |x|<4.5 so Hero Crane Sweep never clips raised hands
  const craneDist = Math.hypot(x * 0.30, (z - 22.8) * 0.45);
  const craneDip = (1.0 - THREE.MathUtils.smoothstep(craneDist, 0.45, 1.45)) * 0.22;

  return baseSlope + wingBowl - craneDip;
}

/**
 * Fan InstancedMesh ShaderMaterial — STRICT <= 12 WebGL2 vertex attribute budget:
 *   position (1) + normal (1) + color (1) + instanceMatrix (4)
 *   + aSkinColor (1) + aTopColor (1) + aHairColor (1) + aPantsColor (1) + aAnimMeta (1)
 *   = 12 attribute slots total!
 */
function createCrowdMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uKick: { value: 0.28 },
      uKickHit: { value: 0.0 },
      uSunset: { value: 0.0 },
      uWaveMode: { value: 0.0 },
      uCyanRim: { value: new THREE.Color(0x36f6ff) },
      uGoldRim: { value: new THREE.Color(0xffc25c) },
      uCrimsonRim: { value: new THREE.Color(0xff3a5e) },
      uSunsetRim: { value: new THREE.Color(0xff9c58) },
      uBarrierStrobe: { value: new THREE.Color(0xc8fbff) }
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute vec3 aSkinColor;
      attribute vec3 aTopColor;
      attribute vec3 aHairColor;
      attribute vec3 aPantsColor;
      attribute vec4 aAnimMeta;

      uniform float uTime;
      uniform float uKick;
      uniform float uKickHit;
      uniform float uWaveMode;

      varying vec3 vAlbedo;
      varying vec3 vXyloColor;
      varying float vXyloEmissive;
      varying float vShapeMask;
      varying float vPartId;
      varying float vShadeAO;
      varying float vArmWeight;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${CROWD_CHOREOGRAPHY_GLSL}

      void main() {
        float partId = color.r;
        float armWeight = color.g;
        float shadeAO = max(0.38, color.b);

        float phase = aAnimMeta.x;
        float swayAmp = aAnimMeta.y;
        float heightScale = aAnimMeta.z;
        float xyloBias = aAnimMeta.w;

        // Decode vertex part channel from GLB/procedural/LOD1 vertex color:
        //   <0.18 skin | 0.18..0.43 streetwear top | 0.43..0.68 pants/shoes | 0.68..0.90 hair/hats | >=0.90 xyloband/visor
        vec3 baseCol = aTopColor;
        if (partId < 0.18) {
          baseCol = aSkinColor;
        } else if (partId < 0.43) {
          baseCol = aTopColor;
        } else if (partId < 0.68) {
          baseCol = aPantsColor;
        } else if (partId < 0.90) {
          baseCol = aHairColor;
        } else {
          baseCol = vec3(1.0);
        }

        // Instance world anchor at feet (0, 0, 0) for spatial macro formations
        vec3 baseWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        ChoreographySample ch = computeCrowdChoreography(
          baseWorld.xz,
          uTime,
          uKick,
          uKickHit,
          uWaveMode,
          phase,
          xyloBias
        );

        // Beat-synced 130 BPM jump + unmistakable +0.32m formation crest lift + arm raise + torso sway
        float beatAngle = uTime * 6.807 + phase;
        float sBeat = max(0.0, sin(beatAngle));
        float hopAmp = 0.022 + ch.jumpBoost * 0.064;
        float hop = sBeat * sBeat * hopAmp * (1.0 + uKick * 0.58 + uKickHit * 0.48);
        float crestLift = ch.shapeMask * (0.24 + 0.08 * sBeat * sBeat + uKick * 0.05);

        float upperMask = smoothstep(0.42, 0.98, armWeight);
        float armLiftY = upperMask * (ch.armLift * 0.19 + ch.shapeMask * 0.09)
          + upperMask * sin(beatAngle) * 0.026 * (0.5 + ch.jumpBoost * 0.5);

        float swayMask = clamp(armWeight * 1.25 + max(0.0, position.y - 0.85) * 0.42, 0.0, 1.35);
        float indivSway = sin(uTime * 2.15 + phase * 1.65) * swayAmp;
        float macroSway = ch.swaySync * 0.068;

        vec3 localPos = position;
        localPos.x += (indivSway + macroSway) * swayMask;
        localPos.y += (hop + crestLift) / max(0.75, heightScale) + armLiftY;
        localPos.z -= upperMask * (uKickHit * 0.032 + ch.armLift * 0.018);

        vec4 worldPos = modelMatrix * (instanceMatrix * vec4(localPos, 1.0));
        vWorldPos = worldPos.xyz;

        vec3 wn = mat3(modelMatrix) * (mat3(instanceMatrix) * normal);
        float wnLen = length(wn);
        vWorldNormal = wnLen > 1e-4 ? wn / wnLen : vec3(0.0, 1.0, 0.0);

        vAlbedo = baseCol * shadeAO;
        vXyloColor = ch.xyloColor;
        vXyloEmissive = clamp(ch.xyloGlow * (0.92 + 0.14 * xyloBias), 0.0, 1.10);
        vShapeMask = clamp(ch.shapeMask, 0.0, 1.0);
        vPartId = partId;
        vShadeAO = shadeAO;
        vArmWeight = armWeight;

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uKick;
      uniform float uKickHit;
      uniform float uSunset;
      uniform vec3 uCyanRim;
      uniform vec3 uGoldRim;
      uniform vec3 uCrimsonRim;
      uniform vec3 uSunsetRim;
      uniform vec3 uBarrierStrobe;

      varying vec3 vAlbedo;
      varying vec3 vXyloColor;
      varying float vXyloEmissive;
      varying float vShapeMask;
      varying float vPartId;
      varying float vShadeAO;
      varying float vArmWeight;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = vWorldNormal / max(1e-4, length(vWorldNormal));
        vec3 toCam = cameraPosition - vWorldPos;
        vec3 V = toCam / max(1e-4, length(toCam));
        float ndotv = clamp(dot(N, V), 0.0, 1.0);

        // Far back-row atmospheric valley horizon haze (z = 27m .. 33m) matching SkySystem dusk mist
        float backRowHaze = smoothstep(27.0, 33.0, vWorldPos.z);
        vec3 horizonHazeCol = mix(
          vec3(0.048, 0.068, 0.135),
          vec3(0.420, 0.235, 0.295),
          clamp(uSunset, 0.0, 1.0)
        );

        // --- CHANNEL 4: XYLOBAND WRISTBANDS & CYBER-VISORS (vPartId >= 0.90) ---
        // Crisp 0.90-1.10 peak emissive strictly driven by vXyloEmissive (preserves low-glow inner fills & dark troughs!)
        if (vPartId >= 0.90) {
          float xyloDrive = clamp(vXyloEmissive, 0.0, 1.10);
          float peakBoost = mix(0.90, 1.04 + uKick * 0.04 + uKickHit * 0.02, clamp(xyloDrive, 0.0, 1.0));
          float sunsetTame = mix(1.0, 0.86, clamp(uSunset, 0.0, 1.0));
          float crestEmissive = clamp(max(0.08, xyloDrive * peakBoost) * sunsetTame, 0.08, 1.10);
          float lensCore = 0.90 + 0.10 * ndotv;
          vec3 xyloRgb = vXyloColor * crestEmissive * lensCore;
          xyloRgb = mix(xyloRgb, horizonHazeCol, backRowHaze * 0.78);
          gl_FragColor = vec4(xyloRgb, 1.0);
          return;
        }

        // Spatial amphitheater depth & LOD0 front-pit focus factors
        float depthFrac = clamp((vWorldPos.z - 3.1) / 29.0, 0.0, 1.0);
        float depthDarken = mix(1.0, 0.50, depthFrac);
        float pitFrontFactor = exp(-max(0.0, vWorldPos.z - 3.1) * 0.145);
        float detailFade = 1.0 - smoothstep(10.0, 26.0, vWorldPos.z);
        float rimTop = smoothstep(-0.22, 0.85, N.y) * 0.78 + 0.22;

        // --- MULTI-DIRECTIONAL COACHELLA / FESTIVAL STAGE LIGHTING RIG ---
        // 1) Stage key light sweeping across the panoramic truss & DJ booth
        vec3 stageDir = normalize(vec3(-vWorldPos.x * 0.032, 0.58, -0.81));
        float stageDot = dot(N, stageDir);
        float stageNdotL = clamp(stageDot, 0.0, 1.0);

        float xNorm = clamp(vWorldPos.x / 24.0, -1.0, 1.0);
        vec3 stageTint = mix(uCyanRim, uGoldRim, smoothstep(-0.58, 0.42, xNorm));
        stageTint = mix(stageTint, uCrimsonRim, smoothstep(0.72, 1.15, xNorm) * 0.28);

        // 2) Overhead panoramic LED screen color-bleed bounce
        vec3 ledDir = normalize(vec3(0.0, 0.55, -0.85));
        float ledDot = dot(N, ledDir);
        float ledNdotL = clamp(ledDot, 0.0, 1.0);
        float ledWrap = clamp((ledDot + 0.50) / 1.50, 0.0, 1.0);
        vec3 ledBounceCol = mix(mix(uCyanRim, uGoldRim, 0.45 + 0.25 * xNorm), uSunsetRim, uSunset * 0.45);
        vec3 ledBleed = ledBounceCol * (ledNdotL * 0.26 + ledWrap * 0.14) * (0.92 + uKick * 0.24);

        // 3) Warm golden-peach sunset rim raking across the festival amphitheater (bloom-safe!)
        vec3 sunsetDir = normalize(vec3(0.46, 0.36, -0.81));
        float sunsetNdotL = clamp(dot(N, sunsetDir), 0.0, 1.0);
        vec3 warmPeach = mix(vec3(1.0, 0.70, 0.42), uSunsetRim, 0.55);
        float sunsetWeight = 0.14 + 0.72 * uSunset;
        vec3 sunsetLight = warmPeach * (sunsetNdotL * 0.30 + smoothstep(-0.15, 0.82, N.y) * 0.11) * sunsetWeight;

        // 4) Front barrier strobe uplight illuminating the 700 LOD0 front-pit fans
        vec3 uplightDir = normalize(vec3(-vWorldPos.x * 0.02, -0.42, -0.90));
        float upCatch = clamp(dot(N, uplightDir), 0.0, 1.0) * 0.55 + smoothstep(-0.35, 0.65, N.y) * 0.45;
        float strobePulse = (0.32 + uKick * 0.48 + uKickHit * 0.55) * pitFrontFactor;
        vec3 barrierUplight = uBarrierStrobe * (strobePulse * upCatch * 0.42);

        // 5) Hemispherical twilight sky & warm stage-deck ambient bounce
        vec3 skyAmb = mix(vec3(0.155, 0.195, 0.290), vec3(0.320, 0.195, 0.255), uSunset);
        vec3 deckAmb = mix(vec3(0.085, 0.115, 0.165), vec3(0.185, 0.115, 0.130), uSunset);
        vec3 hemiAmbient = mix(deckAmb, skyAmb, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * (0.68 + 0.32 * rimTop);

        // --- PROCEDURAL MICRO-DETAIL PER MATERIAL CHANNEL (vPartId) ---
        vec3 baseAlbedo = vAlbedo;
        vec3 diffuseLight = hemiAmbient + ledBleed + sunsetLight + barrierUplight;
        vec3 specAndRim = vec3(0.0);
        float isSkin = 0.0;

        if (vPartId < 0.18) {
          // CHANNEL 1: SKIN — Wrap-diffuse subsurface scattering + warm rose-peach terminator tint
          isSkin = 1.0;
          baseAlbedo = vAlbedo * 0.66;

          float skinWrap = clamp((stageDot + 0.45) / 1.45, 0.0, 1.0);
          float ledSkinWrap = clamp((ledDot + 0.45) / 1.45, 0.0, 1.0);
          float sssTerm = smoothstep(-0.38, 0.18, stageDot) * (1.0 - smoothstep(0.12, 0.68, stageDot));
          vec3 sssTint = vec3(0.18, 0.06, 0.04);
          vec3 sssScatter = sssTint * (sssTerm * 1.15 + skinWrap * 0.38 + ledSkinWrap * 0.28) * (1.0 + uSunset * 0.35);

          diffuseLight += stageTint * (skinWrap * 0.46) + sssScatter;

          vec3 hStageRaw = stageDir + V;
          vec3 H_stage = hStageRaw / max(1e-4, length(hStageRaw));
          float skinSpec = pow(max(1e-4, clamp(dot(N, H_stage), 0.0, 1.0)), 18.0) * 0.13 * vShadeAO;
          float skinFresnel = pow(max(1e-4, 1.0 - ndotv), 3.3);
          vec3 skinRimCol = mix(mix(stageTint, warmPeach, 0.42 + uSunset * 0.35), uBarrierStrobe, pitFrontFactor * 0.30);
          specAndRim = skinRimCol * (skinSpec + skinFresnel * rimTop * 0.26 * (0.85 + uKick * 0.30));

        } else if (vPartId < 0.68) {
          // CHANNEL 2: STREETWEAR TOPS & PANTS — High-frequency fabric-weave micro-roughness + velvet Fresnel sheen
          bool isTop = vPartId < 0.43;
          float weave = sin(vWorldPos.x * 110.0) * sin(vWorldPos.y * 110.0) * 0.04;
          float clothFold = sin(vWorldPos.x * 22.0 + vWorldPos.y * 16.0 + vWorldPos.z * 19.0) * 0.032;
          float microDetail = (weave + clothFold) * detailFade;

          float albedoGain = isTop ? 0.64 : 0.56;
          baseAlbedo = vAlbedo * albedoGain * (1.0 + microDetail);

          float fabricWrap = clamp((stageDot + 0.22) / 1.22, 0.0, 1.0);
          float foldShade = 1.0 + weave * 1.45 * detailFade;
          diffuseLight += stageTint * (stageNdotL * 0.40 + fabricWrap * 0.15) * foldShade;

          float velvetSheen = pow(max(1e-4, 1.0 - ndotv), 3.2);
          float sheenWeight = isTop ? 0.56 : 0.34;
          vec3 sheenCol = mix(mix(stageTint, ledBounceCol, 0.35), warmPeach, 0.18 + uSunset * 0.48);
          sheenCol = mix(sheenCol, uBarrierStrobe, pitFrontFactor * 0.32);
          specAndRim = sheenCol * (velvetSheen * rimTop * sheenWeight * (0.95 + uKick * 0.38 + pitFrontFactor * 0.24))
            * (0.62 + 0.38 * baseAlbedo) * (1.0 + weave * 2.0 * detailFade);

        } else {
          // CHANNEL 3: HAIR / HATS / CAT-EAR BEANIES — Anisotropic Kajiya-Kay shifted-tangent crown specular band
          baseAlbedo = vAlbedo * 0.62;
          float hairWrap = clamp((stageDot + 0.28) / 1.28, 0.0, 1.0);
          diffuseLight += stageTint * (stageNdotL * 0.36 + hairWrap * 0.14);

          vec3 upVec = abs(N.y) < 0.94 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 bitanRaw = cross(upVec, N);
          vec3 bitan = bitanRaw / max(1e-4, length(bitanRaw));
          vec3 tangRaw = cross(N, bitan);
          vec3 T = tangRaw / max(1e-4, length(tangRaw));

          float strandShift = sin(vWorldPos.x * 92.0 + vWorldPos.z * 92.0) * 0.08 * detailFade;
          vec3 t1Raw = T + N * (0.18 + strandShift);
          vec3 T1 = t1Raw / max(1e-4, length(t1Raw));
          vec3 t2Raw = T + N * (-0.14 + strandShift * 0.6);
          vec3 T2 = t2Raw / max(1e-4, length(t2Raw));

          vec3 hStageRaw = stageDir + V;
          vec3 H_stage = hStageRaw / max(1e-4, length(hStageRaw));
          vec3 hLedRaw = ledDir + V;
          vec3 H_led = hLedRaw / max(1e-4, length(hLedRaw));

          float tdoth1 = clamp(dot(T1, H_stage), -1.0, 1.0);
          float sinTH1 = sqrt(max(1e-4, 1.0 - tdoth1 * tdoth1));
          float kajiyaStage = pow(max(1e-4, sinTH1), 28.0);

          float tdothLed = clamp(dot(T1, H_led), -1.0, 1.0);
          float sinTHLed = sqrt(max(1e-4, 1.0 - tdothLed * tdothLed));
          float kajiyaLed = pow(max(1e-4, sinTHLed), 22.0);

          float tdoth2 = clamp(dot(T2, H_stage), -1.0, 1.0);
          float sinTH2 = sqrt(max(1e-4, 1.0 - tdoth2 * tdoth2));
          float kajiyaSecondary = pow(max(1e-4, sinTH2), 11.0);

          float crownMask = smoothstep(-0.20, 0.72, N.y) * vShadeAO;
          vec3 crownSpecCol = mix(mix(stageTint, vec3(1.0, 0.96, 0.92), 0.35), warmPeach, 0.22 + uSunset * 0.45);
          vec3 anisoSpec = crownSpecCol * (kajiyaStage * 0.42 + kajiyaLed * 0.24) * crownMask
            + (baseAlbedo + vec3(0.10)) * crownSpecCol * (kajiyaSecondary * 0.36) * crownMask;

          float hairFresnel = pow(max(1e-4, 1.0 - ndotv), 2.9);
          vec3 hairRim = mix(stageTint, warmPeach, 0.25 + uSunset * 0.45) * hairFresnel * rimTop * 0.48 * (0.95 + uKick * 0.35);

          specAndRim = anisoSpec + hairRim;
        }

        vec3 resolved = (baseAlbedo * diffuseLight + specAndRim) * (0.70 + 0.30 * depthDarken);

        // --- STRICT XYLOBAND ISOLATION (ZERO STREETWEAR WASHOUT!) ---
        // 1) Peak Xyloband emissive (0.90-1.10) restricted STRICTLY to raised hands (vArmWeight > 0.78)
        //    so torsos, jackets, hoodies & heads stay 100% crisp and un-washed-out!
        float raisedHandMask = smoothstep(0.78, 0.94, vArmWeight);
        float wristTipMask = smoothstep(0.86, 0.99, vArmWeight);
        float xyloDrive = clamp(vXyloEmissive, 0.0, 1.10);
        float sunsetXyloTame = mix(1.0, 0.78, clamp(uSunset, 0.0, 1.0));
        float handGlowStrength = min(
          1.10,
          raisedHandMask * mix(0.60, 0.96 + uKick * 0.08 + uKickHit * 0.06, wristTipMask) * sunsetXyloTame
        );
        resolved += vXyloColor * xyloDrive * handGlowStrength * mix(1.0, 0.92, depthFrac);

        // 2) Subtle directional shoulder/hair neon rim bounce strictly capped <= 0.16 (edge-only!)
        float shoulderHairMask = smoothstep(0.32, 0.56, vArmWeight) * (1.0 - raisedHandMask);
        vec3 xyloBounceDir = normalize(vec3(0.0, 0.78, -0.32));
        float xyloTopBounce = clamp(dot(N, xyloBounceDir) * 0.55 + 0.45, 0.0, 1.0);
        float edgeCatch = clamp(pow(max(1e-4, 1.0 - ndotv), 2.35) * 0.78 + xyloTopBounce * 0.22, 0.0, 1.0);
        float rimBounceAmt = min(0.16, mix(0.04, 0.16, edgeCatch)) * shoulderHairMask * mix(1.0, 0.48, isSkin);
        resolved += vXyloColor * clamp(xyloDrive, 0.0, 1.0) * rimBounceAmt * sunsetXyloTame * mix(1.0, 0.84, depthFrac);

        // 3) Dissolve far back-row fans (z = 27m .. 33m) gently into warm twilight Coachella valley haze
        resolved = mix(resolved, horizonHazeCol, backRowHaze * 0.78);

        gl_FragColor = vec4(resolved, 1.0);
      }
    `
  });
}

/**
 * 650 Glowing Swaying Smartphones ShaderMaterial — reads exact same uWaveMode,
 * uTime, uKick, uKickHit uniforms so phones rise, sway, and ignite with every wave!
 * Strictly 8 vertex attributes total.
 */
function createSmartphoneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uKick: { value: 0.28 },
      uKickHit: { value: 0.0 },
      uSunset: { value: 0.0 },
      uWaveMode: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      attribute vec4 aPhoneMeta;
      attribute vec3 aTint;

      uniform float uTime;
      uniform float uKick;
      uniform float uKickHit;
      uniform float uSunset;
      uniform float uWaveMode;

      varying vec2 vUv;
      varying vec3 vScreenCol;
      varying float vPhase;
      varying float vPhoneGlow;
      varying float vWorldZ;

      ${CROWD_CHOREOGRAPHY_GLSL}

      void main() {
        float phase = aPhoneMeta.x;
        float swayAmp = aPhoneMeta.y;
        float xyloBias = aPhoneMeta.z;
        float baseBright = aPhoneMeta.w;

        vec3 baseWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        ChoreographySample ch = computeCrowdChoreography(
          baseWorld.xz,
          uTime,
          uKick,
          uKickHit,
          uWaveMode,
          phase,
          xyloBias
        );

        float beatAngle = uTime * 6.807 + phase;
        float sBeat = max(0.0, sin(beatAngle));
        float hop = sBeat * sBeat * (0.025 + ch.jumpBoost * 0.055) * (1.0 + uKick * 0.65);

        // Sway in unified stadium sea during Phone Sway & follow fan hand lift closely (zero mid-air float)
        float swayX = sin(uTime * 2.1 + phase * 1.5) * swayAmp + ch.swaySync * 0.105;
        float crestLift = ch.shapeMask * 0.26;
        float liftY = hop + crestLift + ch.armLift * 0.19 + max(0.0, ch.phoneLift - 1.0) * 0.06;

        // Slight phone tilt following sway arc
        float tilt = clamp(ch.swaySync * 0.34, -0.45, 0.45);
        float cT = cos(tilt);
        float sT = sin(tilt);
        vec3 pos = position;
        // Scale phone subtly larger ONLY during Phone Sway
        float isPhoneSway = smoothstep(1.10, 1.38, ch.phoneLift);
        float sizeScale = 1.0 + isPhoneSway * 0.22;
        pos.xy *= sizeScale;
        vec2 rotXY = vec2(pos.x * cT - pos.y * sT, pos.x * sT + pos.y * cT);
        pos.xy = rotXY;
        pos.x += swayX;
        pos.y += liftY;

        vUv = uv;
        vPhase = phase;
        vWorldZ = baseWorld.z;

        // Tamed twinkling brightness: strictly capped at 0.72 peak in Rear Booth sunset (zero yellow-white blowout!)
        float activeCrest = clamp(ch.xyloGlow, 0.0, 1.0);
        float boostFactor = max(isPhoneSway, activeCrest * 0.75);
        float sunsetMix = clamp(uSunset, 0.0, 1.0);
        float peakCap = mix(0.92, 0.72, sunsetMix);
        float idleBright = baseBright * mix(1.0, 0.78, sunsetMix);
        float targetBright = min(peakCap, mix(idleBright, peakCap, boostFactor));

        vec3 warmGold = vec3(1.0, 0.86, 0.62);
        vec3 crestTint = mix(aTint, ch.xyloColor * 0.45 + aTint * 0.55, activeCrest * 0.38);
        vec3 phoneCol = mix(crestTint, warmGold, isPhoneSway * 0.72);
        vScreenCol = phoneCol * targetBright;
        vPhoneGlow = 1.0 + uKickHit * 0.06 * boostFactor * (1.0 - sunsetMix * 0.65);

        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSunset;

      varying vec2 vUv;
      varying vec3 vScreenCol;
      varying float vPhase;
      varying float vPhoneGlow;
      varying float vWorldZ;

      void main() {
        float mask = step(0.10, vUv.x) * step(vUv.x, 0.90) * step(0.06, vUv.y) * step(vUv.y, 0.94);
        float twinkle = 0.86 + 0.14 * sin(uTime * 4.2 + vPhase * 3.7);
        float grad = smoothstep(0.14, 0.78, vUv.y);
        vec3 screenRgb = mix(vScreenCol * 0.84, vScreenCol * 1.0, grad) * twinkle * vPhoneGlow;

        // Hard safety ceiling at 0.72 in sunset mode so smartphones NEVER form a blown-out stripe
        float sunsetMix = clamp(uSunset, 0.0, 1.0);
        float maxLum = mix(1.0, 0.72, sunsetMix);
        float peakChan = max(screenRgb.r, max(screenRgb.g, screenRgb.b));
        if (peakChan > maxLum) {
          screenRgb *= maxLum / peakChan;
        }

        vec3 bezelRgb = vec3(0.015, 0.02, 0.03);
        vec3 phoneRgb = mix(bezelRgb, screenRgb, mask);

        // Gently dissolve far back-row smartphones (z = 27m .. 33m) into Coachella twilight valley haze
        float backRowHaze = smoothstep(27.0, 33.0, vWorldZ);
        vec3 horizonHazeCol = mix(
          vec3(0.048, 0.068, 0.135),
          vec3(0.420, 0.235, 0.295),
          sunsetMix
        );
        phoneRgb = mix(phoneRgb, horizonHazeCol, backRowHaze * 0.82);

        gl_FragColor = vec4(phoneRgb, 1.0);
      }
    `,
    side: THREE.DoubleSide
  });
}

function buildArchetypeInstancedBatch(
  name: string,
  geo: THREE.BufferGeometry,
  material: THREE.ShaderMaterial,
  records: readonly FanInstanceRecord[]
): ArchetypeBatch {
  const count = records.length;
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.name = `CrowdArchetype_${name}`;

  const skinArr = new Float32Array(count * 3);
  const topArr = new Float32Array(count * 3);
  const hairArr = new Float32Array(count * 3);
  const pantsArr = new Float32Array(count * 3);
  const animMetaArr = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    mesh.setMatrixAt(i, r.mat);

    skinArr[i * 3 + 0] = r.skin.r;
    skinArr[i * 3 + 1] = r.skin.g;
    skinArr[i * 3 + 2] = r.skin.b;

    topArr[i * 3 + 0] = r.top.r;
    topArr[i * 3 + 1] = r.top.g;
    topArr[i * 3 + 2] = r.top.b;

    hairArr[i * 3 + 0] = r.hair.r;
    hairArr[i * 3 + 1] = r.hair.g;
    hairArr[i * 3 + 2] = r.hair.b;

    pantsArr[i * 3 + 0] = r.pants.r;
    pantsArr[i * 3 + 1] = r.pants.g;
    pantsArr[i * 3 + 2] = r.pants.b;

    animMetaArr[i * 4 + 0] = r.phase;
    animMetaArr[i * 4 + 1] = r.sway;
    animMetaArr[i * 4 + 2] = r.heightScale;
    animMetaArr[i * 4 + 3] = r.xyloBias;
  }

  const skinAttr = new THREE.InstancedBufferAttribute(skinArr, 3);
  const topAttr = new THREE.InstancedBufferAttribute(topArr, 3);
  const hairAttr = new THREE.InstancedBufferAttribute(hairArr, 3);
  const pantsAttr = new THREE.InstancedBufferAttribute(pantsArr, 3);
  const animMetaAttr = new THREE.InstancedBufferAttribute(animMetaArr, 4);

  geo.setAttribute('aSkinColor', skinAttr);
  geo.setAttribute('aTopColor', topAttr);
  geo.setAttribute('aHairColor', hairAttr);
  geo.setAttribute('aPantsColor', pantsAttr);
  geo.setAttribute('aAnimMeta', animMetaAttr);

  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;

  return { mesh, skinAttr, topAttr, hairAttr, pantsAttr, animMetaAttr };
}

export function createCrowdSystem(): CrowdController {
  const group = new THREE.Group();
  group.name = 'FestivalCrowdGroup';
  setReflectorVisibility(group, false);

  const rand = createSeededRandom(20261208);
  let currentWaveMode: CrowdWaveMode = 'auto';

  const skinPalette = SKIN_PALETTE_HEX.map((h) => new THREE.Color(h));
  const topPalette = TOP_PALETTE_HEX.map((h) => new THREE.Color(h));
  const pantsPalette = PANTS_PALETTE_HEX.map((h) => new THREE.Color(h));
  const hairPalette = HAIR_PALETTE_HEX.map((h) => new THREE.Color(h));

  // Build 4 immediate sculpted LOD0 fallback archetypes + 4 ultra-clean LOD1 (~150-162 tri) amphitheater archetypes
  const fallbackArchetypes = buildProceduralCrowdArchetypes();
  const lod1Archetypes = buildLod1CrowdArchetypes();

  // Generate 2,500 densely & symmetrically balanced festival fan positions:
  //   - 1,350 fans in prime visible pit (z = 3.1m .. 18.5m, x = -26m .. +26m) with ZERO front-edge dark gap
  //   - 1,150 fans in back amphitheater (z = 18.5m .. 33.0m, x = -32m .. +32m) for endless Rear Booth sea
  const rawPositions: Array<{ x: number; z: number }> = [];

  // Zone A: 1,350 prime pit fans (30 depth rows x 45 symmetric columns)
  for (let r = 0; r < PRIME_PIT_ROWS; r++) {
    const rowT = (r + 0.5) / PRIME_PIT_ROWS;
    // Slight front-barricade compression so the stage lip feels packed wall-to-wall
    const zBase = 3.1 + Math.pow(rowT, 1.06) * (18.5 - 3.1);
    const rowSpanZ = (18.5 - 3.1) / PRIME_PIT_ROWS;
    const xHalf = THREE.MathUtils.lerp(25.6, 26.2, rowT);

    for (let c = 0; c < PRIME_PIT_COLS; c++) {
      const colT = (c + 0.5) / PRIME_PIT_COLS;
      const colSpanX = (xHalf * 2) / PRIME_PIT_COLS;
      const xBase = -xHalf + colT * (xHalf * 2);

      // Organic full-cell jitter + subtle wave micro-clumping (preserves 100% left-right balance!)
      const jitterX = (rand() - 0.5) * colSpanX * 0.96;
      const jitterZ = (rand() - 0.5) * rowSpanZ * 0.92;
      const clumpShiftX = Math.sin(zBase * 0.55 + xBase * 0.24) * 0.24;
      const clumpShiftZ = Math.cos(xBase * 0.31 - zBase * 0.42) * 0.16;

      const x = THREE.MathUtils.clamp(xBase + jitterX + clumpShiftX, -26.0, 26.0);
      const z = THREE.MathUtils.clamp(zBase + jitterZ + clumpShiftZ, 3.1, 18.5);
      rawPositions.push({ x, z });
    }
  }

  // Zone B: 1,150 back amphitheater fans (23 depth rows x 50 symmetric columns)
  for (let r = 0; r < BACK_BOWL_ROWS; r++) {
    const rowT = (r + 0.5) / BACK_BOWL_ROWS;
    const zBase = 18.5 + rowT * (33.0 - 18.5);
    const rowSpanZ = (33.0 - 18.5) / BACK_BOWL_ROWS;
    const xHalf = THREE.MathUtils.lerp(26.2, 32.0, Math.pow(rowT, 0.78));

    for (let c = 0; c < BACK_BOWL_COLS; c++) {
      const colT = (c + 0.5) / BACK_BOWL_COLS;
      const colSpanX = (xHalf * 2) / BACK_BOWL_COLS;
      const xBase = -xHalf + colT * (xHalf * 2);

      const jitterX = (rand() - 0.5) * colSpanX * 0.96;
      const jitterZ = (rand() - 0.5) * rowSpanZ * 0.94;
      const clumpShiftX = Math.sin(zBase * 0.42 - xBase * 0.21) * 0.30;
      const clumpShiftZ = Math.cos(xBase * 0.26 + zBase * 0.35) * 0.22;

      const x = THREE.MathUtils.clamp(xBase + jitterX + clumpShiftX, -32.0, 32.0);
      const z = THREE.MathUtils.clamp(zBase + jitterZ + clumpShiftZ, 18.5, 33.0);
      rawPositions.push({ x, z });
    }
  }

  // Tight Hero camera lens clearance (radius <= 1.5m around (0, 22.8)) + Pit POV lens clearance (1.35, 9.4)
  // + clean tight pockets around the 7 Front-Row Hero Fans & Crowd Faces sightline (keeping exact 2,500 fans!)
  const HERO_FAN_CLEAR_RADIUS = 0.78;
  for (let i = 0; i < rawPositions.length; i++) {
    const p = rawPositions[i];

    // 1. Hero camera lens pocket
    const dx = p.x;
    const dz = p.z - 22.8;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.45) {
      const pushAng = dist > 1e-4 ? Math.atan2(dz, dx) : rand() * Math.PI * 2;
      const pushR = 1.52 + rand() * 0.32;
      p.x = THREE.MathUtils.clamp(Math.cos(pushAng) * pushR, -32.0, 32.0);
      p.z = THREE.MathUtils.clamp(22.8 + Math.sin(pushAng) * pushR, 18.5, 33.0);
    }

    // 2. Pit POV (Key 8) eye-level lens clearance at (1.35, 9.4)
    const pitDx = p.x - 1.35;
    const pitDz = p.z - 9.4;
    const pitDist = Math.hypot(pitDx, pitDz);
    if (pitDist < 1.15) {
      const pushAng = pitDist > 1e-4 ? Math.atan2(pitDz, pitDx) : rand() * Math.PI * 2;
      const pushR = 1.22 + rand() * 0.25;
      p.x = THREE.MathUtils.clamp(1.35 + Math.cos(pushAng) * pushR, -26.0, 26.0);
      p.z = THREE.MathUtils.clamp(9.4 + Math.sin(pushAng) * pushR, 3.1, 18.5);
    }

    // 3. Narrow Crowd Faces (Key 7) sightline strip right in front of the 7 Hero Fans (z < 4.92, |x| < 2.0)
    if (p.z < 4.92 && Math.abs(p.x) < 2.0) {
      p.z = THREE.MathUtils.clamp(6.65 + rand() * 1.45, 6.65, 18.5);
      p.x = THREE.MathUtils.clamp(p.x + (rand() - 0.5) * 1.4, -26.0, 26.0);
    }

    // 4. Tight clearance pockets (r < 0.78m) around each of the 7 Front-Row Hero Fans (2 passes)
    for (let pass = 0; pass < 2; pass++) {
      let overlapsHeroFan = false;
      for (let h = 0; h < HERO_FAN_PLACEMENTS.length; h++) {
        const hf = HERO_FAN_PLACEMENTS[h];
        if (Math.hypot(p.x - hf.x, p.z - hf.z) < HERO_FAN_CLEAR_RADIUS) {
          overlapsHeroFan = true;
          break;
        }
      }
      if (!overlapsHeroFan) break;
      p.z = THREE.MathUtils.clamp(6.65 + rand() * 1.65, 6.65, 18.5);
      p.x = THREE.MathUtils.clamp(p.x + (rand() - 0.5) * 1.8, -26.0, 26.0);
    }
  }

  // Sort strictly by distance from stage front (z ascending) for exact 2-tier spatial LOD split:
  //   - First 700 closest fans -> LOD0 (175 x 4 full 3x-detail Blender GLB archetypes)
  //   - Remaining 1,800 fans   -> LOD1 (450 x 4 sculpted ~150-162 tri LOD1 archetypes)
  rawPositions.sort((a, b) => a.z - b.z);

  const lod0Buckets: FanInstanceRecord[][] = CROWD_ARCHETYPE_NAMES.map(() => []);
  const lod1Buckets: FanInstanceRecord[][] = CROWD_ARCHETYPE_NAMES.map(() => []);
  const allFans: FanInstanceRecord[] = [];

  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  for (let i = 0; i < TOTAL_CROWD_COUNT; i++) {
    const { x, z } = rawPositions[i];
    const yFeet = amphitheaterFloorY(x, z) + (rand() - 0.5) * 0.12;
    const isLod0 = i < LOD0_CROWD_COUNT;
    const tierIndex = isLod0 ? i : i - LOD0_CROWD_COUNT;
    const archetypeIdx = tierIndex % CROWD_ARCHETYPE_NAMES.length;
    const heightScale = 0.88 + rand() * 0.22; // 1.52m .. 1.90m realistic human height spread

    // Face naturally toward the DJ booth / panoramic LED stage at (0, -4.0) with slight social turn
    const angleToStage = Math.atan2(-x, -4.0 - z) + Math.PI;
    const yaw = angleToStage + (rand() - 0.5) * 0.56;

    tmpPos.set(x, yFeet, z);
    tmpEuler.set((rand() - 0.5) * 0.08, yaw, (rand() - 0.5) * 0.07);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(heightScale * (0.94 + rand() * 0.12), heightScale, heightScale * (0.95 + rand() * 0.10));

    const skin = skinPalette[Math.floor(rand() * skinPalette.length)]
      .clone()
      .multiplyScalar(0.95 + rand() * 0.10);
    const top = topPalette[Math.floor(rand() * topPalette.length)]
      .clone()
      .multiplyScalar(0.90 + rand() * 0.20);
    const hair = hairPalette[Math.floor(rand() * hairPalette.length)]
      .clone()
      .multiplyScalar(0.90 + rand() * 0.20);
    const pants = pantsPalette[Math.floor(rand() * pantsPalette.length)]
      .clone()
      .multiplyScalar(0.90 + rand() * 0.20);

    const record: FanInstanceRecord = {
      mat: new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale),
      skin,
      top,
      hair,
      pants,
      phase: rand() * Math.PI * 2,
      sway: 0.016 + rand() * 0.018,
      heightScale,
      xyloBias: 0.25 + rand() * 0.75,
      worldX: x,
      worldY: yFeet,
      worldZ: z,
      yaw,
      archetypeIdx
    };

    if (isLod0) {
      lod0Buckets[archetypeIdx].push(record);
    } else {
      lod1Buckets[archetypeIdx].push(record);
    }
    allFans.push(record);
  }

  const crowdMat = createCrowdMaterial();
  const phoneMat = createSmartphoneMaterial();

  // LOD0: 4 InstancedMesh draw calls for the 700 closest front-pit fans (175 per Hero GLB archetype)
  const lod0Batches: ArchetypeBatch[] = [];
  for (let a = 0; a < CROWD_ARCHETYPE_NAMES.length; a++) {
    const spec = fallbackArchetypes[a];
    const batch = buildArchetypeInstancedBatch(`LOD0_${spec.name}`, spec.geometry, crowdMat, lod0Buckets[a]);
    lod0Batches.push(batch);
    group.add(batch.mesh);
  }

  // LOD1: 4 InstancedMesh draw calls for the 1,800 mid/back amphitheater fans (450 per ~150-162 tri LOD1 silhouette)
  const lod1Batches: ArchetypeBatch[] = [];
  for (let a = 0; a < CROWD_ARCHETYPE_NAMES.length; a++) {
    const spec = lod1Archetypes[a];
    const batch = buildArchetypeInstancedBatch(`LOD1_${spec.name}`, spec.geometry, crowdMat, lod1Buckets[a]);
    lod1Batches.push(batch);
    group.add(batch.mesh);
  }

  // 1 InstancedMesh draw call for 650 crisp twinkling smartphones (Total Crowd = 8 + 1 = 9 DC!)
  const phoneGeo = new THREE.PlaneGeometry(0.092, 0.162);
  const phoneMetaArr = new Float32Array(SMARTPHONE_COUNT * 4);
  const phoneTintArr = new Float32Array(SMARTPHONE_COUNT * 3);
  const phoneMesh = new THREE.InstancedMesh(phoneGeo, phoneMat, SMARTPHONE_COUNT);
  phoneMesh.name = 'CrowdSmartphones';

  // Gently tinted warm-gold & cool-white smartphone screens (zero harsh white bloom stripe)
  const phonePalette = [0xffe7b8, 0xf8e2b0, 0xe4f3ff, 0xffe0a3, 0xdceeff, 0xfff0d2].map(
    (h) => new THREE.Color(h)
  );
  const phoneAnchorWorld = new THREE.Vector3();
  const phoneMat4 = new THREE.Matrix4();

  for (let p = 0; p < SMARTPHONE_COUNT; p++) {
    const fanIdx = Math.floor(((p + 0.5) * allFans.length) / SMARTPHONE_COUNT);
    const fan = allFans[fanIdx];
    const anchor = fallbackArchetypes[fan.archetypeIdx].phoneAnchor;

    phoneAnchorWorld.copy(anchor).applyMatrix4(fan.mat);
    // Seat phone flush inside the fan's raised hand (eliminates mid-air float in Camera 7 Crowd Faces)
    phoneAnchorWorld.y -= 0.24 * fan.heightScale;

    tmpEuler.set(
      -0.12 + (rand() - 0.5) * 0.18,
      fan.yaw + (rand() - 0.5) * 0.35,
      (rand() - 0.5) * 0.16
    );
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.setScalar(0.90 + rand() * 0.24);
    phoneMat4.compose(phoneAnchorWorld, tmpQuat, tmpScale);
    phoneMesh.setMatrixAt(p, phoneMat4);

    phoneMetaArr[p * 4 + 0] = fan.phase;
    phoneMetaArr[p * 4 + 1] = fan.sway;
    phoneMetaArr[p * 4 + 2] = fan.xyloBias;
    phoneMetaArr[p * 4 + 3] = 0.55 + rand() * 0.17; // Crisp 0.55-0.72 idle brightness!

    const tint = phonePalette[Math.floor(rand() * phonePalette.length)];
    phoneTintArr[p * 3 + 0] = tint.r;
    phoneTintArr[p * 3 + 1] = tint.g;
    phoneTintArr[p * 3 + 2] = tint.b;
  }

  phoneGeo.setAttribute('aPhoneMeta', new THREE.InstancedBufferAttribute(phoneMetaArr, 4));
  phoneGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(phoneTintArr, 3));
  phoneMesh.instanceMatrix.needsUpdate = true;
  phoneMesh.frustumCulled = false;
  group.add(phoneMesh);

  // Ensure every child inherits reflection skip so WetDeck skips reflecting 2,500 fans!
  setReflectorVisibility(group, false);

  // Self-contained async upgrade of LOD0 ONLY (700 closest fans) to Blender sculpted 3x-detail GLB archetypes!
  const ready = loadCrowdHeroArchetypes(fallbackArchetypes).then((glbArchetypes) => {
    if (!glbArchetypes) return;

    for (let a = 0; a < lod0Batches.length; a++) {
      const batch = lod0Batches[a];
      const nextGeo = glbArchetypes[a].geometry;
      const oldGeo = batch.mesh.geometry;

      // Re-attach the exact 5 instanced attributes onto the loaded GLB geometry (<= 12 total slots)
      nextGeo.setAttribute('aSkinColor', batch.skinAttr);
      nextGeo.setAttribute('aTopColor', batch.topAttr);
      nextGeo.setAttribute('aHairColor', batch.hairAttr);
      nextGeo.setAttribute('aPantsColor', batch.pantsAttr);
      nextGeo.setAttribute('aAnimMeta', batch.animMetaAttr);

      batch.mesh.geometry = nextGeo;
      oldGeo.dispose();
    }

    setReflectorVisibility(group, false);
  });

  const setWaveMode = (mode: CrowdWaveMode): CrowdWaveMode => {
    currentWaveMode = mode;
    const idx = CROWD_WAVE_INDEX[mode] ?? 0;
    crowdMat.uniforms.uWaveMode.value = idx;
    phoneMat.uniforms.uWaveMode.value = idx;
    return currentWaveMode;
  };

  let activeCrowdCount: number = TOTAL_CROWD_COUNT;
  const setDensityScale = (rawScale: number): number => {
    const s = THREE.MathUtils.clamp(rawScale, 0.35, 1.0);
    let total = 0;
    for (let a = 0; a < lod0Batches.length; a++) {
      const nextCount = Math.max(24, Math.round(lod0Buckets[a].length * Math.min(1, s * 1.15)));
      lod0Batches[a].mesh.count = Math.min(lod0Buckets[a].length, nextCount);
      total += lod0Batches[a].mesh.count;
    }
    for (let a = 0; a < lod1Batches.length; a++) {
      const nextCount = Math.max(40, Math.round(lod1Buckets[a].length * s));
      lod1Batches[a].mesh.count = Math.min(lod1Buckets[a].length, nextCount);
      total += lod1Batches[a].mesh.count;
    }
    phoneMesh.count = Math.max(120, Math.round(SMARTPHONE_COUNT * s));
    activeCrowdCount = total;
    return activeCrowdCount;
  };

  // Pure O(1) GPU uniform update — ZERO per-frame JS loops over 2,500 instances!
  const update = (time: number, audio?: AudioFrameState, sunset = 0) => {
    const kick = audio ? Math.max(audio.kick, audio.drums * 0.95) : 0.28;
    const kickHit = audio ? audio.kickHit : 0.0;
    const vocals = audio ? audio.vocals : 0.0;
    const s = THREE.MathUtils.clamp(sunset, 0, 1);

    crowdMat.uniforms.uTime.value = time;
    crowdMat.uniforms.uKick.value = Math.min(1.0, kick + vocals * 0.14);
    crowdMat.uniforms.uKickHit.value = kickHit;
    crowdMat.uniforms.uSunset.value = s;

    phoneMat.uniforms.uTime.value = time;
    phoneMat.uniforms.uKick.value = Math.min(1.0, kick + vocals * 0.28);
    phoneMat.uniforms.uKickHit.value = kickHit;
    phoneMat.uniforms.uSunset.value = s;
  };

  return {
    group,
    ready,
    setWaveMode,
    getWaveMode: () => currentWaveMode,
    setDensityScale,
    getCrowdCount: () => activeCrowdCount,
    update
  };
}
