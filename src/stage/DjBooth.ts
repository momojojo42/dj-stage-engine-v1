import * as THREE from 'three';
import { STAGE_BOUNDS } from '../config/constants';
import {
  createInstancedBatch,
  mergeStaticMeshGroup,
  setReflectorVisibility
} from '../core/GeometryOptimizer';
import type { AudioFrameState, BoothFinishId, EpisodeId } from '../types/stage';
import {
  applyWorldScaleBoxUVs,
  createDdjMetalMaps,
  createPowderCoatBoothMaps
} from './stagePbrTextures';
import {
  createBoothLogoTexture,
  createDdj400FrontBrandTexture,
  createDdj400TopTexture,
  createDjLaptopScreenTexture
} from './textures';

export interface DjBoothController {
  group: THREE.Group;
  setBoothTheme: (episode: EpisodeId) => void;
  setBoothFinish: (finish: BoothFinishId) => BoothFinishId;
  getBoothFinish: () => BoothFinishId;
  setStageName: (stageName: string) => string;
  getStageName: () => string;
  setCustomLogoImage: (sourceUrl: string, label: string) => Promise<void>;
  clearCustomLogoImage: () => void;
  getCustomLogoLabel: () => string;
  setSignageColors: (primaryHex: string, secondaryHex: string) => void;
  setVocalSpotlightEnabled: (enabled: boolean) => void;
  update: (time: number, audio?: AudioFrameState) => void;
}

interface PerforatedGrilleMaps {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Crisp procedural perforated-steel hex-mesh speaker grille (512x512 color + bump + roughness)
 * with subtle recessed coaxial woofer/tweeter depth behind the steel perforations.
 */
function createPerforatedSteelGrilleMaps(): PerforatedGrilleMaps {
  const size = 512;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base satin powder-coated gunmetal steel surface
  cCtx.fillStyle = '#364150';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#e8e8e8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, size);

  // Subtle recessed woofer + compression horn shadow peeking behind the mesh
  const cx = size * 0.5;
  const cy = size * 0.5;
  const wooferGrad = cCtx.createRadialGradient(cx, cy + 26, 18, cx, cy + 26, 178);
  wooferGrad.addColorStop(0.0, 'rgba(6, 9, 14, 0.72)');
  wooferGrad.addColorStop(0.32, 'rgba(18, 24, 34, 0.42)');
  wooferGrad.addColorStop(0.76, 'rgba(10, 14, 20, 0.62)');
  wooferGrad.addColorStop(0.92, 'rgba(42, 52, 66, 0.16)');
  wooferGrad.addColorStop(1.0, 'rgba(30, 38, 48, 0.0)');
  cCtx.fillStyle = wooferGrad;
  cCtx.fillRect(0, 0, size, size);

  // Staggered hexagonal perforated-steel circular punch pattern inside stamped border
  const border = 26;
  const pitchX = 14;
  const pitchY = 12.124; // pitchX * sqrt(3) / 2
  const holeR = 4.55;

  cCtx.fillStyle = '#05070b';
  bCtx.fillStyle = '#121212';
  rCtx.fillStyle = '#f2f2f2';

  let row = 0;
  for (let y = border + 8; y <= size - border - 8; y += pitchY) {
    const xOff = (row % 2) * (pitchX * 0.5);
    for (let x = border + 8 + xOff; x <= size - border - 8; x += pitchX) {
      cCtx.beginPath();
      cCtx.arc(x, y, holeR, 0, Math.PI * 2);
      cCtx.fill();

      bCtx.beginPath();
      bCtx.arc(x, y, holeR + 0.45, 0, Math.PI * 2);
      bCtx.fill();

      rCtx.beginPath();
      rCtx.arc(x, y, holeR, 0, Math.PI * 2);
      rCtx.fill();
    }
    row++;
  }

  // Crisp metallic catch-light lip on top-edge of every perforated hole (subtle 3D steel thickness)
  cCtx.strokeStyle = 'rgba(130, 152, 178, 0.24)';
  cCtx.lineWidth = 1.0;
  row = 0;
  for (let y = border + 8; y <= size - border - 8; y += pitchY) {
    const xOff = (row % 2) * (pitchX * 0.5);
    for (let x = border + 8 + xOff; x <= size - border - 8; x += pitchX) {
      cCtx.beginPath();
      cCtx.arc(x, y, holeR + 0.6, Math.PI * 1.15, Math.PI * 1.85);
      cCtx.stroke();
    }
    row++;
  }

  // Stamped outer steel perimeter frame + corner mounting screw dimples
  cCtx.strokeStyle = '#1b222c';
  cCtx.lineWidth = 10;
  cCtx.strokeRect(border * 0.5, border * 0.5, size - border, size - border);
  cCtx.strokeStyle = '#4f5d70';
  cCtx.lineWidth = 2.5;
  cCtx.strokeRect(border, border, size - border * 2, size - border * 2);

  bCtx.strokeStyle = '#606060';
  bCtx.lineWidth = 6;
  bCtx.strokeRect(border, border, size - border * 2, size - border * 2);

  for (const sx of [border * 0.55, size - border * 0.55]) {
    for (const sy of [border * 0.55, size - border * 0.55]) {
      cCtx.beginPath();
      cCtx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      cCtx.fillStyle = '#0c1017';
      cCtx.fill();
      cCtx.strokeStyle = '#5c6b7e';
      cCtx.lineWidth = 1.5;
      cCtx.stroke();

      bCtx.beginPath();
      bCtx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      bCtx.fillStyle = '#282828';
      bCtx.fill();
    }
  }

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 8;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 8;
  roughnessMap.needsUpdate = true;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Builds a strictly positive-winding (CCW) stage wedge monitor enclosure for left (-1) or right (+1)
 * so merged static meshes NEVER suffer negative-scale backface inversion, with normalized UVs.
 */
function buildWedgeMonitorGeometry(side: -1 | 1): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (side > 0) {
    shape.moveTo(-0.42, 0.0);
    shape.lineTo(0.42, 0.0);
    shape.lineTo(0.37, 0.16);
    shape.lineTo(-0.16, 0.49);
    shape.lineTo(-0.42, 0.43);
  } else {
    // Mirrored across X while preserving strict counter-clockwise winding!
    shape.moveTo(-0.42, 0.0);
    shape.lineTo(0.42, 0.0);
    shape.lineTo(0.42, 0.43);
    shape.lineTo(0.16, 0.49);
    shape.lineTo(-0.37, 0.16);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.56,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2
  });
  geo.translate(0, 0, -0.28);
  geo.computeVertexNormals();

  // Tri-planar world-scale UVs so touring matte powder-coat texture never stretches on wedge faces
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const uvScale = 1.65;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (az >= ax && az >= ay) {
      uv.setXY(i, px * uvScale, py * uvScale);
    } else if (ax >= ay) {
      uv.setXY(i, pz * uvScale, py * uvScale);
    } else {
      uv.setXY(i, px * uvScale, pz * uvScale);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function createDjBooth(): DjBoothController {
  const group = new THREE.Group();
  group.name = 'DjBoothGroup';

  const { boothZ, boothWidth, boothHeight, boothDepth } = STAGE_BOUNDS;
  const deckTopY = boothHeight; // 1.65m — solid enclosed front shell hides DJ legs 100%
  const frontZ = boothDepth * 0.5; // local +0.66m -> world z = -1.14m

  const boothRoot = new THREE.Group();
  boothRoot.position.set(0, 0, boothZ);
  group.add(boothRoot);

  const boothMaps = createPowderCoatBoothMaps();
  const ddjMaps = createDdjMetalMaps();

  // Consolidated shared hardware materials (keeps merged DjBooth <= 15 draw calls!)
  // Touring matte-black powder-coated aluminum (roughness 0.42..0.74 via roughnessMap, metalness 0.35)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: boothMaps.colorMap,
    roughnessMap: boothMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.35,
    bumpMap: boothMaps.bumpMap,
    bumpScale: 0.0085
  });
  const gearChassisMat = new THREE.MeshStandardMaterial({
    color: 0x0d121a,
    metalness: 0.48,
    roughness: 0.56,
    roughnessMap: ddjMaps.anodizedRoughnessMap,
    bumpMap: ddjMaps.anodizedBumpMap,
    bumpScale: 0.0022
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x222b3a,
    metalness: 0.78,
    roughness: 0.34,
    roughnessMap: ddjMaps.anodizedRoughnessMap,
    bumpMap: ddjMaps.anodizedBumpMap,
    bumpScale: 0.002
  });
  const bevelHighlightMat = new THREE.MeshStandardMaterial({
    color: 0x6c829e,
    metalness: 0.92,
    roughness: 0.22,
    roughnessMap: ddjMaps.anodizedRoughnessMap,
    bumpMap: ddjMaps.anodizedBumpMap,
    bumpScale: 0.0024
  });
  const laptopAluminumMat = new THREE.MeshPhysicalMaterial({
    color: 0xa6b6c8,
    metalness: 0.88,
    roughness: 0.26,
    roughnessMap: ddjMaps.anodizedRoughnessMap,
    bumpMap: ddjMaps.anodizedBumpMap,
    bumpScale: 0.0022,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22
  });
  const grilleMaps = createPerforatedSteelGrilleMaps();
  const speakerGrilleMat = new THREE.MeshStandardMaterial({
    map: grilleMaps.colorMap,
    bumpMap: grilleMaps.bumpMap,
    bumpScale: 0.014,
    roughnessMap: grilleMaps.roughnessMap,
    roughness: 1.0,
    color: 0xd0dce8,
    metalness: 0.68
  });
  const silverJogMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.88,
    roughness: 0.22,
    roughnessMap: ddjMaps.roughnessMap,
    bumpMap: ddjMaps.bumpMap,
    bumpScale: 0.0034,
    clearcoat: 0.82,
    clearcoatRoughness: 0.14
  });

  // Collect ALL static booth + hardware meshes here, then merge cleanly by material & reflection tag!
  const staticRaw = new THREE.Group();
  staticRaw.name = 'DjBoothStatic';

  // --- 1. SOLID ENCLOSED MONOLITHIC POWDER-COATED ALUMINUM BOOTH SHELL (100% opaque, reflected!) ---
  const plinthW = boothWidth - 0.14;
  const plinthH = 0.07;
  const plinthD = boothDepth - 0.12;
  const plinth = new THREE.Mesh(
    applyWorldScaleBoxUVs(new THREE.BoxGeometry(plinthW, plinthH, plinthD), plinthW, plinthH, plinthD, 1.55),
    bodyMat
  );
  plinth.position.y = 0.035;
  staticRaw.add(plinth);

  const mainBodyH = deckTopY - 0.13;
  const mainBody = new THREE.Mesh(
    applyWorldScaleBoxUVs(new THREE.BoxGeometry(boothWidth, mainBodyH, boothDepth), boothWidth, mainBodyH, boothDepth, 1.6),
    bodyMat
  );
  mainBody.position.y = 0.07 + mainBodyH * 0.5;
  staticRaw.add(mainBody);

  const topSlab = new THREE.Mesh(
    new THREE.BoxGeometry(boothWidth + 0.1, 0.06, boothDepth + 0.08),
    gearChassisMat
  );
  topSlab.position.y = deckTopY - 0.03;
  staticRaw.add(topSlab);

  // Crisp metallic beveled corner & horizontal trim rails catching cyan & golden rim lights (0 extra DC!)
  const topBevelFront = new THREE.Mesh(
    new THREE.BoxGeometry(boothWidth + 0.12, 0.018, 0.018),
    bevelHighlightMat
  );
  topBevelFront.position.set(0, deckTopY - 0.008, frontZ + 0.052);
  topBevelFront.rotation.x = Math.PI * 0.25;
  staticRaw.add(topBevelFront);

  const subSlabTrimFront = new THREE.Mesh(
    new THREE.BoxGeometry(boothWidth + 0.04, 0.014, 0.014),
    bevelHighlightMat
  );
  subSlabTrimFront.position.set(0, deckTopY - 0.064, frontZ + 0.012);
  staticRaw.add(subSlabTrimFront);

  const plinthBevelFront = new THREE.Mesh(
    new THREE.BoxGeometry(boothWidth + 0.02, 0.018, 0.018),
    bevelHighlightMat
  );
  plinthBevelFront.position.set(0, 0.076, frontZ + 0.01);
  plinthBevelFront.rotation.x = Math.PI * 0.25;
  staticRaw.add(plinthBevelFront);

  const cornerRailGeo = new THREE.BoxGeometry(0.034, mainBodyH + 0.02, 0.034);
  const logoFrameRailGeo = new THREE.BoxGeometry(0.014, mainBodyH - 0.26, 0.012);
  const sideKickTrimGeo = new THREE.BoxGeometry(0.016, 0.018, boothDepth + 0.02);

  for (const side of [-1, 1]) {
    const topBevelSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.018, boothDepth + 0.1),
      bevelHighlightMat
    );
    topBevelSide.position.set(side * (boothWidth * 0.5 + 0.056), deckTopY - 0.008, 0);
    topBevelSide.rotation.z = Math.PI * 0.25;
    staticRaw.add(topBevelSide);

    const sideKickTrim = new THREE.Mesh(sideKickTrimGeo, bevelHighlightMat);
    sideKickTrim.position.set(side * (boothWidth * 0.5 + 0.008), 0.076, 0);
    staticRaw.add(sideKickTrim);

    // 45-degree chamfered vertical touring corner rails (front & rear corners)
    for (const zSign of [-1, 1]) {
      const cornerRail = new THREE.Mesh(cornerRailGeo, bevelHighlightMat);
      cornerRail.position.set(
        side * (boothWidth * 0.5 + 0.004),
        0.07 + mainBodyH * 0.5,
        zSign * (frontZ + 0.004)
      );
      cornerRail.rotation.y = Math.PI * 0.25;
      staticRaw.add(cornerRail);
    }

    // Subtle metallic vertical framing rails flanking the RANDOM.JO logo bay
    const logoFrameRail = new THREE.Mesh(logoFrameRailGeo, bevelHighlightMat);
    logoFrameRail.position.set(side * 2.46, 0.07 + mainBodyH * 0.5, frontZ + 0.008);
    staticRaw.add(logoFrameRail);

    const sideSlatGeo = new THREE.BoxGeometry(0.028, 0.042, boothDepth - 0.44);
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(sideSlatGeo, trimMat);
      slat.position.set(side * (boothWidth * 0.5 + 0.014), 0.46 + s * 0.19, 0);
      staticRaw.add(slat);
    }
  }

  // --- 2. EPISODE-THEMED & CUSTOMIZABLE GLOWING FRONT SIGNAGE (reflected!) ---
  let currentStageName = 'RANDOM.JO';
  let currentLogoTex = createBoothLogoTexture(currentStageName);
  let customBoothLogoLabel = '';

  const logoMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: currentLogoTex },
      uIntensity: { value: 1.08 },
      uTime: { value: 0 },
      uKick: { value: 0.25 },
      uEp08Mix: { value: 0.0 },
      uCustomColorMix: { value: 0.0 },
      uImageLogoMix: { value: 0.0 },
      uPrimaryColor: { value: new THREE.Color('#38f8ff') },
      uSecondaryColor: { value: new THREE.Color('#ff7eb8') }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uIntensity;
      uniform float uTime;
      uniform float uKick;
      uniform float uEp08Mix;
      uniform float uCustomColorMix;
      uniform float uImageLogoMix;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      varying vec2 vUv;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.02) discard;

        float shimmer = 0.985 + 0.015 * sin(uTime * 2.4);
        float kickBoost = 1.0 + uKick * 0.30;

        if (uImageLogoMix > 0.5) {
          vec3 imgCol = tex.rgb * (1.02 + uKick * 0.22) * shimmer;
          gl_FragColor = vec4(imgCol, tex.a);
          return;
        }

        float coreMask = smoothstep(0.28, 0.92, tex.r);
        vec3 ep07Col = mix(vec3(0.22, 0.97, 1.0), vec3(0.62, 0.99, 1.0), coreMask);

        float gradT = smoothstep(0.10, 0.90, vUv.x);
        vec3 skyBlue = vec3(0.36, 0.88, 1.0);
        vec3 pastelMid = vec3(0.84, 0.92, 1.0);
        vec3 strawPink = vec3(1.0, 0.49, 0.72);
        vec3 ep08Grad = gradT < 0.5
          ? mix(skyBlue, pastelMid, gradT * 2.0)
          : mix(pastelMid, strawPink, (gradT - 0.5) * 2.0);
        vec3 ep08Col = mix(ep08Grad, mix(ep08Grad, vec3(1.0, 0.97, 0.99), 0.34), coreMask);

        vec3 episodeCol = mix(ep07Col, ep08Col, clamp(uEp08Mix, 0.0, 1.0));
        vec3 customGrad = mix(uPrimaryColor, uSecondaryColor, gradT);
        vec3 customCol = mix(customGrad, mix(customGrad, vec3(1.0), 0.32), coreMask);

        vec3 col = mix(episodeCol, customCol, clamp(uCustomColorMix, 0.0, 1.0)) * uIntensity * shimmer * kickBoost;
        gl_FragColor = vec4(col, tex.a);
      }
    `,
    transparent: true,
    depthWrite: false
  });

  const logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.15, 1.04), logoMaterial);
  logoMesh.name = 'RandomJoLogo';
  logoMesh.position.set(0, 0.97, frontZ + 0.014);
  boothRoot.add(logoMesh);

  const lowDeckGlow = new THREE.PointLight(0x38f8ff, 1.6, 5.8, 1.9);
  lowDeckGlow.position.set(0, 0.2, frontZ + 1.35);
  boothRoot.add(lowDeckGlow);

  // Dedicated warm vocal spotlight over the Hero DJ (pulses with 300Hz-3.2kHz vocal prominence)
  let vocalSpotlightEnabled = true;
  const vocalSpotlight = new THREE.PointLight(0xffdfb0, 0.35, 6.2, 1.8);
  vocalSpotlight.position.set(0, deckTopY + 1.85, -0.35);
  boothRoot.add(vocalSpotlight);

  // --- 3. PIONEER DDJ-400 + OPEN 15" REKORDBOX LAPTOP + CORNER WEDGES ---
  const ddjW = 0.94;
  const ddjH = 0.062;
  const ddjD = 0.48;
  const ddjZ = -0.2;
  const ddjTopY = deckTopY + 0.008 + ddjH;

  const ddjChassisGroup = new THREE.Group();
  ddjChassisGroup.position.set(0, deckTopY, ddjZ);
  staticRaw.add(ddjChassisGroup);

  const ddjChassis = new THREE.Mesh(new THREE.BoxGeometry(ddjW, ddjH, ddjD), gearChassisMat);
  ddjChassis.position.y = 0.008 + ddjH * 0.5;
  ddjChassisGroup.add(ddjChassis);

  const footGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.008, 10);
  for (const fx of [-0.42, 0.42]) {
    for (const fz of [-0.2, 0.2]) {
      const foot = new THREE.Mesh(footGeo, bodyMat);
      foot.position.set(fx, 0.004, fz);
      ddjChassisGroup.add(foot);
    }
  }

  // Faceplates & micro controls skipped in floor reflection (saves reflection pass draw calls!)
  const ddjTopPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(ddjW - 0.016, ddjD - 0.016),
    new THREE.MeshStandardMaterial({
      map: createDdj400TopTexture(),
      roughness: 0.46,
      roughnessMap: ddjMaps.anodizedRoughnessMap,
      metalness: 0.42,
      bumpMap: ddjMaps.anodizedBumpMap,
      bumpScale: 0.0018
    })
  );
  ddjTopPlate.rotation.x = -Math.PI * 0.5;
  ddjTopPlate.position.set(0, ddjTopY + 0.0015, ddjZ);
  setReflectorVisibility(ddjTopPlate, false);
  boothRoot.add(ddjTopPlate);

  const ddjFrontPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(ddjW - 0.012, ddjH - 0.006),
    new THREE.MeshStandardMaterial({
      map: createDdj400FrontBrandTexture(),
      roughness: 0.42,
      roughnessMap: ddjMaps.anodizedRoughnessMap,
      metalness: 0.38,
      bumpMap: ddjMaps.anodizedBumpMap,
      bumpScale: 0.0015
    })
  );
  ddjFrontPlate.position.set(0, deckTopY + 0.008 + ddjH * 0.5, ddjZ + ddjD * 0.5 + 0.0015);
  setReflectorVisibility(ddjFrontPlate, false);
  boothRoot.add(ddjFrontPlate);

  // Tiny DDJ-400 knobs, faders, crossfader & matte rubber pad bezels (tagged skipReflection and merged cleanly)
  const microKnobsGroup = new THREE.Group();
  microKnobsGroup.position.set(0, deckTopY, ddjZ);
  const rotaryGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.02, 10);
  const padBezelGeo = new THREE.BoxGeometry(0.042, 0.0045, 0.034);
  const relTopY = 0.008 + ddjH;

  for (const side of [-1, 1]) {
    const pitchKnob = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.016, 0.018), gearChassisMat);
    pitchKnob.position.set(side * 0.418, relTopY + 0.008, 0.018);
    microKnobsGroup.add(pitchKnob);

    // Tactile recessed rubber bezels framing each of the 16 performance pads (0 extra DC!)
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        const bezel = new THREE.Mesh(padBezelGeo, gearChassisMat);
        bezel.position.set(side * 0.285 + (c - 1.5) * 0.047, relTopY + 0.0022, -0.132 - r * 0.04);
        microKnobsGroup.add(bezel);
      }
    }
  }
  for (const chX of [-0.062, 0.062]) {
    for (let k = 0; k < 4; k++) {
      const pot = new THREE.Mesh(rotaryGeo, gearChassisMat);
      pot.position.set(chX, relTopY + 0.01, 0.022 + k * 0.052);
      microKnobsGroup.add(pot);
    }
    const volFader = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.018), gearChassisMat);
    volFader.position.set(chX, relTopY + 0.009, -0.095 + (chX < 0 ? 0.018 : -0.01));
    microKnobsGroup.add(volFader);
  }
  const crossfader = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.028), gearChassisMat);
  crossfader.position.set(0.008, relTopY + 0.009, -0.186);
  microKnobsGroup.add(crossfader);
  setReflectorVisibility(microKnobsGroup, false);
  staticRaw.add(microKnobsGroup);

  // Batch ALL static glowing DDJ-400 pads, buttons, caps & laptop logo into 1 InstancedMesh (skipReflection!)
  const ledMatrices: THREE.Matrix4[] = [];
  const ledColors: THREE.Color[] = [];
  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();

  const cCyan = new THREE.Color(0x2cf8ff).multiplyScalar(1.38);
  const cMagenta = new THREE.Color(0xff3b9a).multiplyScalar(1.3);
  const cAmber = new THREE.Color(0xffb444).multiplyScalar(1.32);
  const cLime = new THREE.Color(0x4aff8c).multiplyScalar(1.26);
  const cRed = new THREE.Color(0xff3048).multiplyScalar(1.35);
  const cWhite = new THREE.Color(0xeaf2fb);

  const pushLedBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, col: THREE.Color) => {
    tmpPos.set(x, y, z);
    tmpQuat.identity();
    tmpScale.set(sx, sy, sz);
    ledMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
    ledColors.push(col);
  };

  for (const side of [-1, 1]) {
    const padCols =
      side < 0
        ? [cCyan, cMagenta, cAmber, cLime, cCyan, cAmber, cMagenta, cCyan]
        : [cAmber, cCyan, cLime, cMagenta, cAmber, cMagenta, cCyan, cLime];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        pushLedBox(
          side * 0.285 + (c - 1.5) * 0.047,
          ddjTopY + 0.004,
          ddjZ - 0.132 - r * 0.04,
          0.038,
          0.008,
          0.03,
          padCols[r * 4 + c]
        );
      }
    }
    pushLedBox(side * 0.422, ddjTopY + 0.004, ddjZ - 0.172, 0.028, 0.008, 0.028, cLime);
    pushLedBox(side * 0.422, ddjTopY + 0.004, ddjZ - 0.128, 0.028, 0.008, 0.028, cAmber);
  }
  for (const chX of [-0.062, 0.062]) {
    for (let k = 0; k < 4; k++) {
      pushLedBox(chX, ddjTopY + 0.021, ddjZ + 0.025 + k * 0.052, 0.003, 0.004, 0.011, k === 0 ? cCyan : cWhite);
    }
    pushLedBox(chX, ddjTopY + 0.019, ddjZ - 0.095 + (chX < 0 ? 0.018 : -0.01), 0.022, 0.003, 0.003, cWhite);
  }

  const sharedLedMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  // Crisp matte rubberized backlit silicone performance pads (diffuse matte sheen + per-instance LED glow)
  const rubberPadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.04,
    bumpMap: boothMaps.bumpMap,
    bumpScale: 0.0014
  });
  rubberPadMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.68;'
    );
  };
  rubberPadMat.customProgramCacheKey = () => 'ddj400-rubber-backlit-pads-v1';

  const staticLedsInst = createInstancedBatch(new THREE.BoxGeometry(1, 1, 1), rubberPadMat, ledMatrices, ledColors);
  staticLedsInst.name = 'Ddj400StaticLeds';
  setReflectorVisibility(staticLedsInst, false);
  boothRoot.add(staticLedsInst);

  // 12 live animated stereo VU LEDs in 1 InstancedMesh (skipReflection!)
  const vuMatrices: THREE.Matrix4[] = [];
  const vuColors: THREE.Color[] = [];
  const vuBasePositions: THREE.Vector3[] = [];
  for (const colX of [-0.014, 0.014]) {
    for (let seg = 0; seg < 6; seg++) {
      const p = new THREE.Vector3(colX, ddjTopY + 0.0035, ddjZ - 0.118 + seg * 0.024);
      vuBasePositions.push(p);
      vuMatrices.push(new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
      vuColors.push(seg < 3 ? cLime : seg < 5 ? cAmber : cRed);
    }
  }
  const vuInst = createInstancedBatch(new THREE.BoxGeometry(0.011, 0.005, 0.014), sharedLedMat, vuMatrices, vuColors);
  vuInst.name = 'Ddj400VuMeter';
  setReflectorVisibility(vuInst, false);
  boothRoot.add(vuInst);

  // 2 Spinning Jog Wheels merged into 1 single vertex-colored InstancedMesh (1 DC, skipReflection!)
  const paintGeoColor = (geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const count = nonIdx.attributes.position.count;
    const col = new THREE.Color(hex);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    nonIdx.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (nonIdx !== geo) geo.dispose();
    return nonIdx;
  };

  const jogOuterGeo = new THREE.CylinderGeometry(0.114, 0.124, 0.022, 32);
  jogOuterGeo.translate(0, 0.011, 0);
  const jogRingGeo = new THREE.TorusGeometry(0.056, 0.0032, 8, 28);
  jogRingGeo.rotateX(Math.PI * 0.5);
  jogRingGeo.translate(0, 0.0285, 0);
  const jogDarkGeo = new THREE.CylinderGeometry(0.096, 0.099, 0.007, 32);
  jogDarkGeo.translate(0, 0.024, 0);
  const jogCueGeo = new THREE.BoxGeometry(0.007, 0.003, 0.034);
  jogCueGeo.translate(0, 0.029, -0.072);

  // Merge each color part into one non-indexed geometry with vertex colors & concentric radial UVs
  const jogColoredParts = [
    paintGeoColor(jogOuterGeo, 0xd4e0ee),
    paintGeoColor(jogRingGeo, 0xe2ecf8),
    paintGeoColor(jogDarkGeo, 0x131924),
    paintGeoColor(jogCueGeo, 0x38f8ff)
  ];
  const jogTotalVerts = jogColoredParts.reduce((s, g) => s + g.attributes.position.count, 0);
  const jogPos = new Float32Array(jogTotalVerts * 3);
  const jogNorm = new Float32Array(jogTotalVerts * 3);
  const jogUv = new Float32Array(jogTotalVerts * 2);
  const jogCol = new Float32Array(jogTotalVerts * 3);
  const invJogDiam = 1 / (0.126 * 2);
  let jOff = 0;
  for (const part of jogColoredParts) {
    const p = part.attributes.position;
    const n = part.attributes.normal;
    const c = part.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const py = p.getY(i);
      const pz = p.getZ(i);
      jogPos[(jOff + i) * 3] = px;
      jogPos[(jOff + i) * 3 + 1] = py;
      jogPos[(jOff + i) * 3 + 2] = pz;
      jogNorm[(jOff + i) * 3] = n.getX(i);
      jogNorm[(jOff + i) * 3 + 1] = n.getY(i);
      jogNorm[(jOff + i) * 3 + 2] = n.getZ(i);
      jogUv[(jOff + i) * 2] = THREE.MathUtils.clamp(0.5 + px * invJogDiam, 0, 1);
      jogUv[(jOff + i) * 2 + 1] = THREE.MathUtils.clamp(0.5 + pz * invJogDiam, 0, 1);
      jogCol[(jOff + i) * 3] = c.getX(i);
      jogCol[(jOff + i) * 3 + 1] = c.getY(i);
      jogCol[(jOff + i) * 3 + 2] = c.getZ(i);
    }
    jOff += p.count;
    part.dispose();
  }
  const mergedJogGeo = new THREE.BufferGeometry();
  mergedJogGeo.setAttribute('position', new THREE.Float32BufferAttribute(jogPos, 3));
  mergedJogGeo.setAttribute('normal', new THREE.Float32BufferAttribute(jogNorm, 3));
  mergedJogGeo.setAttribute('uv', new THREE.Float32BufferAttribute(jogUv, 2));
  mergedJogGeo.setAttribute('color', new THREE.Float32BufferAttribute(jogCol, 3));

  const jogPlattersInst = new THREE.InstancedMesh(mergedJogGeo, silverJogMat, 2);
  jogPlattersInst.name = 'Ddj400JogPlatters';
  setReflectorVisibility(jogPlattersInst, false);
  boothRoot.add(jogPlattersInst);

  const jogBasePositions = [
    new THREE.Vector3(-0.285, ddjTopY, ddjZ + 0.032),
    new THREE.Vector3(0.285, ddjTopY, ddjZ + 0.032)
  ];

  // Open 15" Rekordbox Brushed-Aluminum Unibody Laptop on Low Stand (x = -0.82m, skipReflection!)
  const laptopStandGroup = new THREE.Group();
  laptopStandGroup.position.set(-0.82, deckTopY, -0.16);
  laptopStandGroup.rotation.y = -THREE.MathUtils.degToRad(24);
  staticRaw.add(laptopStandGroup);

  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.01, 0.24), laptopAluminumMat);
  standBase.position.y = 0.005;
  laptopStandGroup.add(standBase);

  for (const sx of [-0.11, 0.11]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.092, 0.026), laptopAluminumMat);
    strut.position.set(sx, 0.052, 0.055);
    strut.rotation.x = -0.22;
    laptopStandGroup.add(strut);
  }

  const laptopPivot = new THREE.Group();
  laptopPivot.position.set(0, 0.096, 0);
  laptopPivot.rotation.x = -0.14;
  laptopStandGroup.add(laptopPivot);

  const lapW = 0.38;
  const lapD = 0.255;
  const lapBase = new THREE.Mesh(new THREE.BoxGeometry(lapW, 0.013, lapD), laptopAluminumMat);
  lapBase.position.y = 0.0065;
  laptopPivot.add(lapBase);

  const keyRecess = new THREE.Mesh(new THREE.BoxGeometry(lapW - 0.044, 0.003, 0.118), gearChassisMat);
  keyRecess.position.set(0, 0.0135, 0.024);
  laptopPivot.add(keyRecess);

  const lidHinge = new THREE.Group();
  lidHinge.position.set(0, 0.013, lapD * 0.5 - 0.006);
  lidHinge.rotation.x = -THREE.MathUtils.degToRad(16);
  laptopPivot.add(lidHinge);

  const lidH = 0.245;
  const lidShell = new THREE.Mesh(new THREE.BoxGeometry(lapW, lidH, 0.008), laptopAluminumMat);
  lidShell.position.set(0, lidH * 0.5, 0);
  lidHinge.add(lidShell);

  const laptopScreenMat = new THREE.MeshBasicMaterial({
    map: createDjLaptopScreenTexture(),
    color: new THREE.Color(0xdceeff)
  });
  const laptopScreen = new THREE.Mesh(new THREE.PlaneGeometry(lapW - 0.018, lidH - 0.02), laptopScreenMat);
  laptopScreen.rotation.y = Math.PI;
  laptopScreen.position.set(0, lidH * 0.5 + 0.002, -0.0052);
  lidHinge.add(laptopScreen);
  setReflectorVisibility(laptopStandGroup, false);

  // Twin Angled Corner Wedge Stage Monitors (reflected, +0 extra DC!)
  // Positive-winding CCW enclosures + beveled matte rubber edge trim + perforated-steel speaker grille & bump
  const wedgeGeoLeft = buildWedgeMonitorGeometry(-1);
  const wedgeGeoRight = buildWedgeMonitorGeometry(1);
  const grilleLen = 0.52;
  const grilleDepth = 0.48;
  const wedgeGrilleGeo = new THREE.BoxGeometry(grilleLen, 0.014, grilleDepth);
  const trimLongBarGeo = new THREE.BoxGeometry(grilleLen + 0.044, 0.024, 0.028);
  const trimShortBarGeo = new THREE.BoxGeometry(0.028, 0.024, grilleDepth + 0.044);
  const cornerBumperGeo = new THREE.BoxGeometry(0.042, 0.030, 0.042);
  const baseSkidGeo = new THREE.BoxGeometry(0.84, 0.022, 0.038);
  const rearEdgeTrimGeo = new THREE.BoxGeometry(0.032, 0.43, 0.034);
  const wedgeSideBadgeGeo = new THREE.BoxGeometry(0.26, 0.10, 0.014);
  const slopeNx = 0.5286;
  const slopeNy = 0.8489;
  const slopeTilt = Math.atan2(slopeNx, slopeNy);

  for (const side of [-1, 1] as const) {
    const wedgeGroup = new THREE.Group();
    wedgeGroup.position.set(side * 2.48, deckTopY, 0.14);
    wedgeGroup.rotation.y = -side * THREE.MathUtils.degToRad(32);

    // Matte textured Duratex touring cabinet (bodyMat, proper outward winding for BOTH left & right!)
    const wedge = new THREE.Mesh(side > 0 ? wedgeGeoRight : wedgeGeoLeft, bodyMat);
    wedgeGroup.add(wedge);

    // Angled driver-face assembly: crisp perforated-steel hex grille framed by beveled matte rubber edge trim
    const facePivot = new THREE.Group();
    facePivot.position.set(side * (0.105 + slopeNx * 0.024), 0.325 + slopeNy * 0.024, 0);
    facePivot.rotation.z = -side * slopeTilt;

    const grille = new THREE.Mesh(wedgeGrilleGeo, speakerGrilleMat);
    facePivot.add(grille);

    // 4-sided beveled matte rubber perimeter frame around the perforated steel grille (gearChassisMat -> +0 DC!)
    for (const zSign of [-1, 1]) {
      const longRail = new THREE.Mesh(trimLongBarGeo, gearChassisMat);
      longRail.position.set(0, 0.004, zSign * (grilleDepth * 0.5 + 0.012));
      longRail.rotation.x = zSign * 0.18;
      facePivot.add(longRail);
    }
    for (const xSign of [-1, 1]) {
      const shortRail = new THREE.Mesh(trimShortBarGeo, gearChassisMat);
      shortRail.position.set(xSign * (grilleLen * 0.5 + 0.012), 0.004, 0);
      shortRail.rotation.z = -xSign * 0.18;
      facePivot.add(shortRail);
    }
    // 4 beveled rubber corner bumper caps framing the speaker face
    for (const xSign of [-1, 1]) {
      for (const zSign of [-1, 1]) {
        const cornerCap = new THREE.Mesh(cornerBumperGeo, gearChassisMat);
        cornerCap.position.set(
          xSign * (grilleLen * 0.5 + 0.014),
          0.006,
          zSign * (grilleDepth * 0.5 + 0.014)
        );
        cornerCap.rotation.y = Math.PI * 0.25;
        facePivot.add(cornerCap);
      }
    }
    wedgeGroup.add(facePivot);

    // Bottom matte rubber shock-skids & vertical rear cabinet bumper rails (gearChassisMat -> +0 DC!)
    for (const zSign of [-1, 1]) {
      const baseSkid = new THREE.Mesh(baseSkidGeo, gearChassisMat);
      baseSkid.position.set(0, 0.011, zSign * 0.292);
      wedgeGroup.add(baseSkid);

      const rearEdge = new THREE.Mesh(rearEdgeTrimGeo, gearChassisMat);
      rearEdge.position.set(-side * 0.425, 0.22, zSign * 0.285);
      rearEdge.rotation.y = Math.PI * 0.25;
      wedgeGroup.add(rearEdge);
    }

    // Recessed dual-side carry-handle plates (front & back sides, trimMat -> +0 DC!)
    for (const zSign of [-1, 1]) {
      const sidePort = new THREE.Mesh(wedgeSideBadgeGeo, trimMat);
      sidePort.position.set(-side * 0.14, 0.18, zSign * 0.304);
      wedgeGroup.add(sidePort);
    }

    staticRaw.add(wedgeGroup);
  }

  // Flanking Floor Laser Emitters (x = +/-3.65m, housings merged + 2 lenses in 1 InstancedMesh!)
  const emitterHousingGeo = new THREE.BoxGeometry(0.26, 0.12, 0.26);
  const emitterFootGeo = new THREE.BoxGeometry(0.3, 0.02, 0.3);
  const emitterBezelGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.018, 12);
  const emitterLensGeo = new THREE.CircleGeometry(0.028, 12);
  emitterLensGeo.rotateX(-Math.PI * 0.5);

  const emitterLensMatrices: THREE.Matrix4[] = [];
  const emitterLensColors = [
    new THREE.Color(0x26f7ff).multiplyScalar(1.75),
    new THREE.Color(0xff2244).multiplyScalar(1.75)
  ];

  for (const side of [-1, 1]) {
    const beacon = new THREE.Group();
    beacon.position.set(side * 3.65, 0.0, 0.36);

    const foot = new THREE.Mesh(emitterFootGeo, bodyMat);
    foot.position.y = 0.01;
    beacon.add(foot);

    const housing = new THREE.Mesh(emitterHousingGeo, bodyMat);
    housing.position.y = 0.06;
    beacon.add(housing);

    const aperturePivot = new THREE.Group();
    aperturePivot.position.set(side * 0.06, 0.105, 0.0);
    aperturePivot.rotation.z = -side * 0.88;
    aperturePivot.rotation.x = -0.15;
    aperturePivot.add(new THREE.Mesh(emitterBezelGeo, trimMat));
    beacon.add(aperturePivot);
    staticRaw.add(beacon);

    beacon.updateMatrixWorld(true);
    const lensLocal = new THREE.Matrix4().makeTranslation(0, 0.01, 0);
    emitterLensMatrices.push(new THREE.Matrix4().multiplyMatrices(aperturePivot.matrixWorld, lensLocal));
  }

  const emitterLensInst = createInstancedBatch(
    emitterLensGeo,
    sharedLedMat,
    emitterLensMatrices,
    emitterLensColors
  );
  emitterLensInst.name = 'BoothEmitterLenses';
  boothRoot.add(emitterLensInst);

  // Merge all static booth, wedges, laptop & emitter hardware cleanly by material!
  boothRoot.add(mergeStaticMeshGroup(staticRaw));

  let useCustomSignageColors = false;
  let currentBoothFinish: BoothFinishId = 'touring-carbon';

  const setBoothFinish = (finish: BoothFinishId): BoothFinishId => {
    currentBoothFinish = finish;
    if (finish === 'brushed-titanium') {
      bodyMat.color.setHex(0xc8d2de);
      bodyMat.metalness = 0.62;
      bodyMat.roughness = 0.72;
      trimMat.color.setHex(0x64748b);
      bevelHighlightMat.color.setHex(0xb8c8dc);
    } else if (finish === 'obsidian-gold') {
      bodyMat.color.setHex(0x8a8278);
      bodyMat.metalness = 0.42;
      bodyMat.roughness = 0.88;
      trimMat.color.setHex(0x3a2e1a);
      bevelHighlightMat.color.setHex(0xd8a84e);
    } else if (finish === 'studio-slate') {
      bodyMat.color.setHex(0x9eb0c4);
      bodyMat.metalness = 0.22;
      bodyMat.roughness = 0.94;
      trimMat.color.setHex(0x394658);
      bevelHighlightMat.color.setHex(0x7dd3fc);
    } else {
      // Default CNC powder-coated matte black touring booth
      bodyMat.color.setHex(0xffffff);
      bodyMat.metalness = 0.35;
      bodyMat.roughness = 1.0;
      trimMat.color.setHex(0x222b3a);
      bevelHighlightMat.color.setHex(0x6c829e);
    }
    return currentBoothFinish;
  };

  const setBoothTheme = (episode: EpisodeId) => {
    const isEp08 = episode === 'ep08';
    logoMaterial.uniforms.uEp08Mix.value = isEp08 ? 1.0 : 0.0;
    if (!useCustomSignageColors) {
      lowDeckGlow.color.setHex(isEp08 ? 0x9ce6ff : 0x38f8ff);
    }

    emitterLensInst.setColorAt(0, new THREE.Color(isEp08 ? 0x5ce1ff : 0x26f7ff).multiplyScalar(1.65));
    emitterLensInst.setColorAt(1, new THREE.Color(isEp08 ? 0xff7eb8 : 0xff2244).multiplyScalar(1.65));
    if (emitterLensInst.instanceColor) emitterLensInst.instanceColor.needsUpdate = true;
  };

  const setStageName = (rawName: string): string => {
    const next = (rawName.trim() || 'RANDOM.JO').slice(0, 32).toUpperCase();
    if (next === currentStageName && !customBoothLogoLabel) return currentStageName;
    currentStageName = next;
    if (!customBoothLogoLabel) {
      const prevTex = currentLogoTex;
      currentLogoTex = createBoothLogoTexture(currentStageName);
      logoMaterial.uniforms.uMap.value = currentLogoTex;
      logoMaterial.uniforms.uImageLogoMix.value = 0.0;
      prevTex.dispose();
    }
    return currentStageName;
  };

  const setCustomLogoImage = (sourceUrl: string, label: string): Promise<void> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 256;
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const padX = 48;
        const padY = 20;
        const maxW = canvas.width - padX * 2;
        const maxH = canvas.height - padY * 2;
        const ratio = Math.min(maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
        const drawW = img.width * ratio;
        const drawH = img.height * ratio;
        const dx = (canvas.width - drawW) * 0.5;
        const dy = (canvas.height - drawH) * 0.5;

        ctx.shadowColor = 'rgba(255, 255, 255, 0.38)';
        ctx.shadowBlur = 14;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        const nextTex = new THREE.CanvasTexture(canvas);
        nextTex.colorSpace = THREE.SRGBColorSpace;
        nextTex.anisotropy = 8;
        nextTex.needsUpdate = true;

        const prevTex = currentLogoTex;
        currentLogoTex = nextTex;
        customBoothLogoLabel = label || 'Custom Booth Logo';
        logoMaterial.uniforms.uMap.value = nextTex;
        logoMaterial.uniforms.uImageLogoMix.value = 1.0;
        prevTex.dispose();
        resolve();
      };
      img.onerror = () => reject(new Error('Unable to load booth logo image. Use PNG, SVG, or WebP.'));
      img.src = sourceUrl;
    });

  const clearCustomLogoImage = () => {
    if (!customBoothLogoLabel) return;
    customBoothLogoLabel = '';
    const prevTex = currentLogoTex;
    currentLogoTex = createBoothLogoTexture(currentStageName);
    logoMaterial.uniforms.uMap.value = currentLogoTex;
    logoMaterial.uniforms.uImageLogoMix.value = 0.0;
    prevTex.dispose();
  };

  const setSignageColors = (primaryHex: string, secondaryHex: string) => {
    useCustomSignageColors = true;
    logoMaterial.uniforms.uPrimaryColor.value.set(primaryHex);
    logoMaterial.uniforms.uSecondaryColor.value.set(secondaryHex);
    logoMaterial.uniforms.uCustomColorMix.value = 1.0;
    lowDeckGlow.color.set(primaryHex);
  };

  const zeroScale = new THREE.Vector3(0, 0, 0);
  const oneScale = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);
  let lastVuLevel = -1;

  const update = (time: number, audio?: AudioFrameState) => {
    const kick = audio ? audio.kick : 0.28;
    const subBass = audio ? audio.subBass : kick;
    const vocals = audio ? audio.vocals : 0.2;
    const mid = audio ? audio.mid : 0.3;
    const beatPhase = audio ? audio.bpmPhase : time * ((130 / 60) * Math.PI * 2);

    logoMaterial.uniforms.uTime.value = time;
    logoMaterial.uniforms.uKick.value = Math.max(kick, subBass * 0.95);

    // Spin Pioneer DDJ-400 jog wheels
    const angle0 = -time * 1.9 + Math.sin(beatPhase * 0.5) * 0.12;
    const angle1 = -time * 1.9;
    for (let i = 0; i < 2; i++) {
      tmpQuat.setFromAxisAngle(yAxis, i === 0 ? angle0 : angle1);
      tmpMat.compose(jogBasePositions[i], tmpQuat, oneScale);
      jogPlattersInst.setMatrixAt(i, tmpMat);
    }
    jogPlattersInst.instanceMatrix.needsUpdate = true;

    // Live stereo VU meter LEDs (only upload when level changes!)
    const vuLevel = Math.min(6, Math.max(1, Math.round((kick * 0.65 + mid * 0.55) * 6.5)));
    if (vuLevel !== lastVuLevel) {
      lastVuLevel = vuLevel;
      tmpQuat.identity();
      for (let i = 0; i < vuBasePositions.length; i++) {
        const seg = i % 6;
        tmpMat.compose(vuBasePositions[i], tmpQuat, seg < vuLevel ? oneScale : zeroScale);
        vuInst.setMatrixAt(i, tmpMat);
      }
      vuInst.instanceMatrix.needsUpdate = true;
    }

    lowDeckGlow.intensity = 1.3 + subBass * 1.65 + kick * 0.4;
    vocalSpotlight.intensity = vocalSpotlightEnabled ? 0.12 + vocals * 2.45 : 0;
  };

  return {
    group,
    setBoothTheme,
    setBoothFinish,
    getBoothFinish: () => currentBoothFinish,
    setStageName,
    getStageName: () => currentStageName,
    setCustomLogoImage,
    clearCustomLogoImage,
    getCustomLogoLabel: () => customBoothLogoLabel,
    setSignageColors,
    setVocalSpotlightEnabled: (enabled: boolean) => {
      vocalSpotlightEnabled = enabled;
      if (!enabled) vocalSpotlight.intensity = 0;
    },
    update
  };
}
