import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getSharedGltfLoader } from '../../utils/gltfLoader';
import { ASSETS } from '../../config/assets';

export const CROWD_ARCHETYPE_NAMES = [
  'Fan_StreetHoodie',
  'Fan_TwinBunRaver',
  'Fan_BucketHatVibe',
  'Fan_CatBeanieCyber'
] as const;

export type CrowdArchetypeName = (typeof CROWD_ARCHETYPE_NAMES)[number];

export interface CrowdArchetypeSpec {
  name: CrowdArchetypeName;
  geometry: THREE.BufferGeometry;
  /** Local-space raised hand anchor (at heightScale = 1) where smartphones can attach */
  phoneAnchor: THREE.Vector3;
}

interface SculptPart {
  geo: THREE.BufferGeometry;
  partId: number; // color.r: 0.05 skin, 0.30 top, 0.55 pants/shoes, 0.80 hair/hat, 1.00 xyloband/visor
  armWaveWeight: number | ((x: number, y: number, z: number) => number); // color.g
  shadeAO: number | ((x: number, y: number, z: number) => number); // color.b
}

const PART_SKIN = 0.05;
const PART_TOP = 0.30;
const PART_PANTS = 0.55;
const PART_HAIR = 0.80;
const PART_XYLO = 1.00;

function mergeSculptParts(parts: SculptPart[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const part of parts) {
    const src = part.geo;
    if (!src.attributes.normal) {
      src.computeVertexNormals();
    }
    const pos = src.attributes.position;
    const norm = src.attributes.normal;
    const vCount = pos.count;

    for (let i = 0; i < vCount; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      positions.push(x, y, z);
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));

      const armW =
        typeof part.armWaveWeight === 'function'
          ? part.armWaveWeight(x, y, z)
          : part.armWaveWeight;
      const ao =
        typeof part.shadeAO === 'function'
          ? part.shadeAO(x, y, z)
          : part.shadeAO;

      colors.push(
        THREE.MathUtils.clamp(part.partId, 0, 1),
        THREE.MathUtils.clamp(armW, 0, 1),
        THREE.MathUtils.clamp(ao, 0.35, 1)
      );
    }

    if (src.index) {
      const idx = src.index;
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertexOffset);
      }
    } else {
      for (let i = 0; i < vCount; i++) {
        indices.push(vertexOffset + i);
      }
    }

    vertexOffset += vCount;
    src.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function makeCapsuleSegment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rTop: number,
  rBot: number,
  radialSegs = 8
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-3, dir.length());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize()
  );
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

function addLegsAndSneakers(
  parts: SculptPart[],
  opts: { wideLeg: boolean; skirt?: boolean; stanceX: number }
): void {
  const { wideLeg, skirt, stanceX } = opts;
  const rHip = wideLeg ? 0.108 : 0.088;
  const rKnee = wideLeg ? 0.098 : 0.072;
  const rAnkle = wideLeg ? 0.092 : 0.062;

  for (const side of [-1, 1] as const) {
    // Upper thigh
    const thigh = makeCapsuleSegment(
      new THREE.Vector3(side * (stanceX * 0.85), 0.90, 0.0),
      new THREE.Vector3(side * stanceX, 0.48, -0.015),
      rHip,
      rKnee,
      8
    );
    parts.push({
      geo: thigh,
      partId: skirt ? PART_SKIN : PART_PANTS,
      armWaveWeight: 0.0,
      shadeAO: (_, y) => THREE.MathUtils.clamp(0.58 + y * 0.25, 0.52, 0.85)
    });

    // Lower shin
    const shin = makeCapsuleSegment(
      new THREE.Vector3(side * stanceX, 0.49, -0.015),
      new THREE.Vector3(side * (stanceX * 1.02), 0.09, 0.0),
      rKnee * 0.96,
      rAnkle,
      8
    );
    parts.push({
      geo: shin,
      partId: skirt ? PART_PANTS : PART_PANTS,
      armWaveWeight: 0.0,
      shadeAO: (_, y) => THREE.MathUtils.clamp(0.52 + y * 0.28, 0.48, 0.78)
    });

    // Chunky streetwear sneaker grounded cleanly at y = 0.0
    const shoe = new THREE.BoxGeometry(0.115, 0.095, 0.235);
    shoe.translate(side * (stanceX * 1.02), 0.048, -0.042);
    parts.push({
      geo: shoe,
      partId: PART_PANTS,
      armWaveWeight: 0.0,
      shadeAO: 0.62
    });
  }

  // Pelvis / Skirt
  if (skirt) {
    const skirtGeo = new THREE.CylinderGeometry(0.148, 0.235, 0.34, 12, 1);
    skirtGeo.scale(1.06, 1.0, 0.82);
    skirtGeo.translate(0, 0.86, 0);
    parts.push({
      geo: skirtGeo,
      partId: PART_PANTS,
      armWaveWeight: (_, y) => THREE.MathUtils.smoothstep(y, 0.78, 1.05) * 0.16,
      shadeAO: (_, y) => THREE.MathUtils.clamp(0.68 + (y - 0.7) * 0.6, 0.64, 0.90)
    });
  } else {
    const pelvis = new THREE.CylinderGeometry(0.185, 0.195, 0.22, 10);
    pelvis.scale(1.08, 1.0, 0.76);
    pelvis.translate(0, 0.90, 0);
    parts.push({
      geo: pelvis,
      partId: PART_PANTS,
      armWaveWeight: (_, y) => THREE.MathUtils.smoothstep(y, 0.82, 1.02) * 0.12,
      shadeAO: 0.72
    });
  }
}

function addSculptedTorsoAndHead(
  parts: SculptPart[],
  opts: {
    waistR: number;
    chestR: number;
    shoulderR: number;
    scaleX: number;
    scaleZ: number;
    cropped?: boolean;
    oversized?: boolean;
  }
): void {
  const { waistR, chestR, shoulderR, scaleX, scaleZ, cropped, oversized } = opts;

  if (cropped) {
    const midriff = new THREE.CylinderGeometry(waistR * 0.96, waistR * 1.04, 0.11, 10);
    midriff.scale(scaleX, 1.0, scaleZ);
    midriff.translate(0, 1.02, 0);
    parts.push({
      geo: midriff,
      partId: PART_SKIN,
      armWaveWeight: 0.16,
      shadeAO: 0.84
    });
  }

  const botY = cropped ? 1.07 : oversized ? 0.90 : 0.97;
  const torsoProfile = [
    new THREE.Vector2(0.01, botY),
    new THREE.Vector2(oversized ? waistR * 1.15 : waistR, botY + 0.02),
    new THREE.Vector2((waistR + chestR) * 0.52, botY + (1.28 - botY) * 0.5),
    new THREE.Vector2(chestR, 1.30),
    new THREE.Vector2(shoulderR, 1.42),
    new THREE.Vector2(0.085, 1.465),
    new THREE.Vector2(0.01, 1.47)
  ];
  const torso = new THREE.LatheGeometry(torsoProfile, 12);
  torso.scale(scaleX, 1.0, scaleZ);
  parts.push({
    geo: torso,
    partId: PART_TOP,
    armWaveWeight: (_, y) => THREE.MathUtils.clamp((y - 0.92) / 1.15, 0.08, 0.44),
    shadeAO: (_, y) => THREE.MathUtils.clamp(0.72 + (y - 0.95) * 0.55, 0.68, 0.98)
  });

  // Neck
  const neck = new THREE.CylinderGeometry(0.052, 0.064, 0.12, 8);
  neck.translate(0, 1.49, -0.008);
  parts.push({
    geo: neck,
    partId: PART_SKIN,
    armWaveWeight: 0.36,
    shadeAO: 0.68
  });

  // Sculpted head (slightly oval human cranium + jawline)
  const head = new THREE.SphereGeometry(0.118, 12, 10);
  head.scale(0.92, 1.12, 0.98);
  head.translate(0, 1.615, -0.012);
  parts.push({
    geo: head,
    partId: PART_SKIN,
    armWaveWeight: 0.42,
    shadeAO: (_, y) => THREE.MathUtils.clamp(0.76 + (y - 1.50) * 0.95, 0.72, 0.98)
  });
}

function addArticulatedArm(
  parts: SculptPart[],
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3,
  opts: {
    sleevedUpper: boolean;
    sleevedLower: boolean;
    rShoulder: number;
    rElbow: number;
    rWrist: number;
    hasXyloband: boolean;
    waveBase: number;
    waveTip: number;
  }
): void {
  const { sleevedUpper, sleevedLower, rShoulder, rElbow, rWrist, hasXyloband, waveBase, waveTip } = opts;

  // Shoulder cap sphere for smooth silhouette join
  const cap = new THREE.SphereGeometry(rShoulder * 1.05, 8, 6);
  cap.translate(shoulder.x, shoulder.y, shoulder.z);
  parts.push({
    geo: cap,
    partId: sleevedUpper ? PART_TOP : PART_SKIN,
    armWaveWeight: waveBase,
    shadeAO: 0.88
  });

  // Upper arm
  const upper = makeCapsuleSegment(shoulder, elbow, rShoulder, rElbow, 8);
  parts.push({
    geo: upper,
    partId: sleevedUpper ? PART_TOP : PART_SKIN,
    armWaveWeight: (_, y) =>
      THREE.MathUtils.lerp(
        waveBase,
        (waveBase + waveTip) * 0.5,
        THREE.MathUtils.clamp((y - shoulder.y) / Math.max(0.15, Math.abs(elbow.y - shoulder.y)), 0, 1)
      ),
    shadeAO: 0.86
  });

  // Forearm
  const lower = makeCapsuleSegment(elbow, wrist, rElbow * 0.94, rWrist, 8);
  parts.push({
    geo: lower,
    partId: sleevedLower ? PART_TOP : PART_SKIN,
    armWaveWeight: (waveBase + waveTip) * 0.5 + (waveTip - waveBase) * 0.35,
    shadeAO: 0.92
  });

  // Prominent Coldplay/Coachella Xyloband glowing LED wristband cuff!
  if (hasXyloband) {
    const dir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
    const cuffCenter = wrist.clone().addScaledVector(dir, -0.032);
    const cuff = new THREE.CylinderGeometry(rWrist * 1.38, rWrist * 1.34, 0.068, 10);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    cuff.applyMatrix4(new THREE.Matrix4().compose(cuffCenter, q, new THREE.Vector3(1, 1, 1)));
    parts.push({
      geo: cuff,
      partId: PART_XYLO,
      armWaveWeight: waveTip,
      shadeAO: 1.0
    });
  }

  // Hand / fist
  const handDir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
  const handPos = wrist.clone().addScaledVector(handDir, 0.045);
  const hand = new THREE.SphereGeometry(rWrist * 1.18, 8, 6);
  hand.scale(0.92, 1.25, 0.78);
  hand.translate(handPos.x, handPos.y, handPos.z);
  parts.push({
    geo: hand,
    partId: PART_SKIN,
    armWaveWeight: waveTip,
    shadeAO: 0.94
  });
}

/** 1. Fan_StreetHoodie: Oversized streetwear hoodie, wide cargos, crossbody bag, right cheer arm + left fist pump */
function buildStreetHoodieArchetype(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLegsAndSneakers(parts, { wideLeg: true, stanceX: 0.125 });
  addSculptedTorsoAndHead(parts, {
    waistR: 0.195,
    chestR: 0.228,
    shoulderR: 0.236,
    scaleX: 1.12,
    scaleZ: 0.78,
    oversized: true
  });

  // Draped oversized hoodie cowl collar around neck/back
  const cowl = new THREE.TorusGeometry(0.112, 0.048, 7, 12);
  cowl.rotateX(Math.PI * 0.44);
  cowl.scale(1.15, 0.85, 1.25);
  cowl.translate(0, 1.47, 0.032);
  parts.push({ geo: cowl, partId: PART_TOP, armWaveWeight: 0.36, shadeAO: 0.86 });

  // Textured messy streetwear hair cap
  const hair = new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hair.scale(0.96, 1.06, 1.04);
  hair.translate(0, 1.635, 0.002);
  parts.push({ geo: hair, partId: PART_HAIR, armWaveWeight: 0.42, shadeAO: 0.92 });

  // Right arm: raised high cheering with Xyloband!
  addArticulatedArm(
    parts,
    new THREE.Vector3(0.24, 1.38, 0.0),
    new THREE.Vector3(0.35, 1.66, -0.05),
    new THREE.Vector3(0.28, 2.02, -0.09),
    {
      sleevedUpper: true,
      sleevedLower: true,
      rShoulder: 0.068,
      rElbow: 0.056,
      rWrist: 0.044,
      hasXyloband: true,
      waveBase: 0.45,
      waveTip: 1.0
    }
  );

  // Left arm: energetic fist-pump at head level with Xyloband!
  addArticulatedArm(
    parts,
    new THREE.Vector3(-0.24, 1.38, 0.0),
    new THREE.Vector3(-0.34, 1.56, -0.08),
    new THREE.Vector3(-0.26, 1.84, -0.12),
    {
      sleevedUpper: true,
      sleevedLower: true,
      rShoulder: 0.068,
      rElbow: 0.056,
      rWrist: 0.044,
      hasXyloband: true,
      waveBase: 0.42,
      waveTip: 0.92
    }
  );

  return {
    name: 'Fan_StreetHoodie',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.28, 2.06, -0.11)
  };
}

/** 2. Fan_TwinBunRaver: Cropped rave tech top, pleated skirt, twin space buns, both arms raised sky-high! */
function buildTwinBunRaverArchetype(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLegsAndSneakers(parts, { wideLeg: false, skirt: true, stanceX: 0.105 });
  addSculptedTorsoAndHead(parts, {
    waistR: 0.145,
    chestR: 0.184,
    shoulderR: 0.182,
    scaleX: 0.98,
    scaleZ: 0.68,
    cropped: true
  });

  // Base hair crown + bangs
  const hairCrown = new THREE.SphereGeometry(0.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.68);
  hairCrown.scale(0.95, 1.08, 1.02);
  hairCrown.translate(0, 1.63, 0.0);
  parts.push({ geo: hairCrown, partId: PART_HAIR, armWaveWeight: 0.42, shadeAO: 0.92 });

  // Twin space buns!
  for (const side of [-1, 1] as const) {
    const bun = new THREE.SphereGeometry(0.066, 10, 8);
    bun.translate(side * 0.108, 1.755, 0.015);
    parts.push({ geo: bun, partId: PART_HAIR, armWaveWeight: 0.44, shadeAO: 0.98 });
  }

  // Sleek glowing cyber shades on front face (-Z)
  const visor = new THREE.CylinderGeometry(0.122, 0.122, 0.036, 10, 1, true, Math.PI * 0.65, Math.PI * 0.70);
  visor.translate(0, 1.62, -0.015);
  parts.push({ geo: visor, partId: PART_XYLO, armWaveWeight: 0.42, shadeAO: 1.0 });

  // Both arms raised high in classic festival euphoria with dual glowing Xylobands!
  for (const side of [-1, 1] as const) {
    addArticulatedArm(
      parts,
      new THREE.Vector3(side * 0.19, 1.38, 0.0),
      new THREE.Vector3(side * 0.30, 1.69, -0.04),
      new THREE.Vector3(side * 0.24, 2.06, -0.07),
      {
        sleevedUpper: false,
        sleevedLower: false,
        rShoulder: 0.048,
        rElbow: 0.040,
        rWrist: 0.034,
        hasXyloband: true,
        waveBase: 0.46,
        waveTip: 1.0
      }
    );
  }

  return {
    name: 'Fan_TwinBunRaver',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.24, 2.10, -0.09)
  };
}

/** 3. Fan_BucketHatVibe: Iconic festival bucket hat, boxy vintage tee/jersey, wide trousers, groovy asymmetric raise */
function buildBucketHatVibeArchetype(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLegsAndSneakers(parts, { wideLeg: true, stanceX: 0.12 });
  addSculptedTorsoAndHead(parts, {
    waistR: 0.184,
    chestR: 0.214,
    shoulderR: 0.222,
    scaleX: 1.08,
    scaleZ: 0.74
  });

  // Back hair beneath hat
  const backHair = new THREE.SphereGeometry(0.122, 10, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.45);
  backHair.translate(0, 1.61, 0.01);
  parts.push({ geo: backHair, partId: PART_HAIR, armWaveWeight: 0.40, shadeAO: 0.78 });

  // Sculpted Bucket Hat crown + sloped downward brim!
  const hatCrown = new THREE.CylinderGeometry(0.108, 0.128, 0.115, 14);
  hatCrown.translate(0, 1.725, -0.008);
  parts.push({ geo: hatCrown, partId: PART_HAIR, armWaveWeight: 0.44, shadeAO: 0.96 });

  const hatBrim = new THREE.CylinderGeometry(0.128, 0.192, 0.056, 14, 1, false);
  hatBrim.translate(0, 1.655, -0.008);
  parts.push({ geo: hatBrim, partId: PART_HAIR, armWaveWeight: 0.43, shadeAO: 0.84 });

  // Right arm: raised high waving to the DJ with Xyloband
  addArticulatedArm(
    parts,
    new THREE.Vector3(0.225, 1.38, 0.0),
    new THREE.Vector3(0.34, 1.66, -0.04),
    new THREE.Vector3(0.30, 2.01, -0.08),
    {
      sleevedUpper: true,
      sleevedLower: false,
      rShoulder: 0.062,
      rElbow: 0.048,
      rWrist: 0.038,
      hasXyloband: true,
      waveBase: 0.44,
      waveTip: 1.0
    }
  );

  // Left arm: relaxed rhythmic groove sway at chest height with subtle Xyloband
  addArticulatedArm(
    parts,
    new THREE.Vector3(-0.225, 1.38, 0.0),
    new THREE.Vector3(-0.30, 1.24, -0.04),
    new THREE.Vector3(-0.24, 1.48, -0.14),
    {
      sleevedUpper: true,
      sleevedLower: false,
      rShoulder: 0.062,
      rElbow: 0.048,
      rWrist: 0.038,
      hasXyloband: true,
      waveBase: 0.34,
      waveTip: 0.72
    }
  );

  return {
    name: 'Fan_BucketHatVibe',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.30, 2.05, -0.10)
  };
}

/** 4. Fan_CatBeanieCyber: Iconic RANDOM.JO cat-ear knit beanie, cropped bomber jacket, cyber LED visor, double pump! */
function buildCatBeanieCyberArchetype(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLegsAndSneakers(parts, { wideLeg: false, stanceX: 0.115 });
  addSculptedTorsoAndHead(parts, {
    waistR: 0.172,
    chestR: 0.210,
    shoulderR: 0.218,
    scaleX: 1.05,
    scaleZ: 0.74
  });

  // Knit Beanie dome + folded cuff rib
  const beanie = new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.60);
  beanie.scale(1.0, 1.08, 1.03);
  beanie.translate(0, 1.645, -0.004);
  parts.push({ geo: beanie, partId: PART_HAIR, armWaveWeight: 0.43, shadeAO: 0.94 });

  const beanieCuff = new THREE.TorusGeometry(0.122, 0.024, 6, 14);
  beanieCuff.rotateX(Math.PI * 0.5);
  beanieCuff.translate(0, 1.665, -0.005);
  parts.push({ geo: beanieCuff, partId: PART_HAIR, armWaveWeight: 0.43, shadeAO: 0.88 });

  // Sculpted Cat Ears on beanie!
  for (const side of [-1, 1] as const) {
    const ear = new THREE.ConeGeometry(0.044, 0.095, 6);
    ear.rotateZ(-side * 0.26);
    ear.translate(side * 0.078, 1.775, 0.0);
    parts.push({ geo: ear, partId: PART_HAIR, armWaveWeight: 0.45, shadeAO: 0.98 });
  }

  // Glowing Cyberpunk LED visor strip
  const visor = new THREE.BoxGeometry(0.185, 0.036, 0.055);
  visor.translate(0, 1.615, -0.105);
  parts.push({ geo: visor, partId: PART_XYLO, armWaveWeight: 0.42, shadeAO: 1.0 });

  // Left & Right raised hype arms with twin Xyloband cuffs
  addArticulatedArm(
    parts,
    new THREE.Vector3(0.22, 1.38, 0.0),
    new THREE.Vector3(0.32, 1.68, -0.05),
    new THREE.Vector3(0.25, 2.04, -0.09),
    {
      sleevedUpper: true,
      sleevedLower: true,
      rShoulder: 0.064,
      rElbow: 0.052,
      rWrist: 0.040,
      hasXyloband: true,
      waveBase: 0.45,
      waveTip: 1.0
    }
  );
  addArticulatedArm(
    parts,
    new THREE.Vector3(-0.22, 1.38, 0.0),
    new THREE.Vector3(-0.33, 1.66, -0.04),
    new THREE.Vector3(-0.27, 1.98, -0.08),
    {
      sleevedUpper: true,
      sleevedLower: true,
      rShoulder: 0.064,
      rElbow: 0.052,
      rWrist: 0.040,
      hasXyloband: true,
      waveBase: 0.45,
      waveTip: 0.96
    }
  );

  return {
    name: 'Fan_CatBeanieCyber',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.25, 2.08, -0.11)
  };
}

/**
 * Builds immediate high-detail procedural fallback archetypes with the EXACT
 * vertex-color `(partId, armWaveWeight, shadeAO)` contract so the crowd renders
 * cleanly on frame 0 even before async Blender GLB archetypes finish loading.
 */
export function buildProceduralCrowdArchetypes(): CrowdArchetypeSpec[] {
  return [
    buildStreetHoodieArchetype(),
    buildTwinBunRaverArchetype(),
    buildBucketHatVibeArchetype(),
    buildCatBeanieCyberArchetype()
  ];
}

export function countGeometryTriangles(geo: THREE.BufferGeometry): number {
  if (geo.index) return Math.floor(geo.index.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

function makeLod1Limb(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rTop: number,
  rBot: number,
  radialSegs = 4
): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-3, dir.length());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, radialSegs, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  geo.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return geo;
}

function addLod1BaseBody(
  parts: SculptPart[],
  opts: {
    stanceX: number;
    wideLeg: boolean;
    waistR: number;
    chestR: number;
    shoulderR: number;
    scaleX: number;
    scaleZ: number;
    botY: number;
    skirt?: boolean;
  }
): void {
  const { stanceX, wideLeg, waistR, chestR, shoulderR, scaleX, scaleZ, botY, skirt } = opts;
  const rHip = wideLeg ? 0.106 : 0.084;
  const rAnkle = wideLeg ? 0.086 : 0.062;

  // 2 clean 4-sided tapered legs grounded at y = 0.0 (16 tris total)
  for (const side of [-1, 1] as const) {
    const leg = makeLod1Limb(
      new THREE.Vector3(side * (stanceX * 0.92), 0.94, 0.0),
      new THREE.Vector3(side * (stanceX * 1.02), 0.0, -0.01),
      rHip,
      rAnkle,
      4
    );
    parts.push({
      geo: leg,
      partId: skirt ? PART_SKIN : PART_PANTS,
      armWaveWeight: 0.0,
      shadeAO: (_, y) => THREE.MathUtils.clamp(0.54 + y * 0.30, 0.50, 0.84)
    });
  }

  if (skirt) {
    const skirtGeo = new THREE.CylinderGeometry(0.15, 0.235, 0.34, 5, 1, true);
    skirtGeo.scale(1.06, 1.0, 0.82);
    skirtGeo.translate(0, 0.86, 0);
    parts.push({
      geo: skirtGeo,
      partId: PART_PANTS,
      armWaveWeight: (_, y) => THREE.MathUtils.smoothstep(y, 0.78, 1.05) * 0.16,
      shadeAO: 0.76
    });
  }

  // Sculpted 5-radial 3-band Lathe torso (30 tris)
  const torsoProfile = [
    new THREE.Vector2(waistR * 1.02, botY),
    new THREE.Vector2(chestR, 1.28),
    new THREE.Vector2(shoulderR, 1.43),
    new THREE.Vector2(0.055, 1.48)
  ];
  const torso = new THREE.LatheGeometry(torsoProfile, 5);
  torso.scale(scaleX, 1.0, scaleZ);
  parts.push({
    geo: torso,
    partId: PART_TOP,
    armWaveWeight: (_, y) => THREE.MathUtils.clamp((y - 0.92) / 1.15, 0.08, 0.44),
    shadeAO: (_, y) => THREE.MathUtils.clamp(0.72 + (y - 0.95) * 0.55, 0.68, 0.98)
  });

  // Clean Icosahedron cranium (20 tris)
  const head = new THREE.IcosahedronGeometry(0.118, 0);
  head.scale(0.92, 1.12, 0.98);
  head.translate(0, 1.615, -0.012);
  parts.push({
    geo: head,
    partId: PART_SKIN,
    armWaveWeight: 0.42,
    shadeAO: (_, y) => THREE.MathUtils.clamp(0.76 + (y - 1.50) * 0.95, 0.72, 0.98)
  });
}

function addLod1Arm(
  parts: SculptPart[],
  shoulder: THREE.Vector3,
  elbow: THREE.Vector3,
  wrist: THREE.Vector3,
  opts: {
    sleevedUpper: boolean;
    sleevedLower: boolean;
    rShoulder: number;
    rElbow: number;
    rWrist: number;
    waveBase: number;
    waveTip: number;
  }
): void {
  const { sleevedUpper, sleevedLower, rShoulder, rElbow, rWrist, waveBase, waveTip } = opts;

  // Upper arm (8 tris)
  parts.push({
    geo: makeLod1Limb(shoulder, elbow, rShoulder, rElbow, 4),
    partId: sleevedUpper ? PART_TOP : PART_SKIN,
    armWaveWeight: (waveBase + waveTip) * 0.48,
    shadeAO: 0.86
  });

  // Forearm (8 tris)
  parts.push({
    geo: makeLod1Limb(elbow, wrist, rElbow * 0.95, rWrist, 4),
    partId: sleevedLower ? PART_TOP : PART_SKIN,
    armWaveWeight: (waveBase + waveTip) * 0.5 + (waveTip - waveBase) * 0.35,
    shadeAO: 0.92
  });

  // Bold glowing Xyloband cuff readable across 12m..33m amphitheater (8 tris)
  const dir = new THREE.Vector3().subVectors(wrist, elbow).normalize();
  const cuffCenter = wrist.clone().addScaledVector(dir, -0.032);
  const cuff = new THREE.CylinderGeometry(rWrist * 1.64, rWrist * 1.58, 0.092, 4, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  cuff.applyMatrix4(new THREE.Matrix4().compose(cuffCenter, q, new THREE.Vector3(1, 1, 1)));
  parts.push({
    geo: cuff,
    partId: PART_XYLO,
    armWaveWeight: waveTip,
    shadeAO: 1.0
  });

  // Sculpted hand fist (8 tris)
  const handPos = wrist.clone().addScaledVector(dir, 0.046);
  const hand = new THREE.OctahedronGeometry(rWrist * 1.24, 0);
  hand.scale(0.92, 1.22, 0.80);
  hand.translate(handPos.x, handPos.y, handPos.z);
  parts.push({
    geo: hand,
    partId: PART_SKIN,
    armWaveWeight: waveTip,
    shadeAO: 0.94
  });
}

function buildLod1StreetHoodie(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLod1BaseBody(parts, {
    stanceX: 0.125,
    wideLeg: true,
    waistR: 0.215,
    chestR: 0.228,
    shoulderR: 0.236,
    scaleX: 1.12,
    scaleZ: 0.78,
    botY: 0.88
  });

  const cowl = new THREE.CylinderGeometry(0.155, 0.205, 0.11, 5, 1, true);
  cowl.scale(1.12, 1.0, 0.92);
  cowl.translate(0, 1.47, 0.015);
  parts.push({ geo: cowl, partId: PART_TOP, armWaveWeight: 0.36, shadeAO: 0.86 });

  const hair = new THREE.ConeGeometry(0.136, 0.135, 5, 1, true);
  hair.translate(0, 1.71, 0.0);
  parts.push({ geo: hair, partId: PART_HAIR, armWaveWeight: 0.42, shadeAO: 0.92 });

  addLod1Arm(
    parts,
    new THREE.Vector3(0.24, 1.38, 0.0),
    new THREE.Vector3(0.35, 1.66, -0.05),
    new THREE.Vector3(0.28, 2.02, -0.09),
    { sleevedUpper: true, sleevedLower: true, rShoulder: 0.068, rElbow: 0.056, rWrist: 0.044, waveBase: 0.45, waveTip: 1.0 }
  );
  addLod1Arm(
    parts,
    new THREE.Vector3(-0.24, 1.38, 0.0),
    new THREE.Vector3(-0.34, 1.56, -0.08),
    new THREE.Vector3(-0.26, 1.84, -0.12),
    { sleevedUpper: true, sleevedLower: true, rShoulder: 0.068, rElbow: 0.056, rWrist: 0.044, waveBase: 0.42, waveTip: 0.92 }
  );

  return {
    name: 'Fan_StreetHoodie',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.28, 2.06, -0.11)
  };
}

function buildLod1TwinBunRaver(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLod1BaseBody(parts, {
    stanceX: 0.105,
    wideLeg: false,
    waistR: 0.148,
    chestR: 0.184,
    shoulderR: 0.182,
    scaleX: 0.98,
    scaleZ: 0.68,
    botY: 1.02,
    skirt: true
  });

  // Twin space buns! (16 tris)
  for (const side of [-1, 1] as const) {
    const bun = new THREE.OctahedronGeometry(0.068, 0);
    bun.translate(side * 0.108, 1.755, 0.015);
    parts.push({ geo: bun, partId: PART_HAIR, armWaveWeight: 0.44, shadeAO: 0.98 });
  }

  // Glowing cyber visor strip (6 tris)
  const visor = new THREE.CylinderGeometry(0.125, 0.125, 0.044, 3, 1, true, Math.PI * 0.65, Math.PI * 0.70);
  visor.translate(0, 1.62, -0.015);
  parts.push({ geo: visor, partId: PART_XYLO, armWaveWeight: 0.42, shadeAO: 1.0 });

  for (const side of [-1, 1] as const) {
    addLod1Arm(
      parts,
      new THREE.Vector3(side * 0.19, 1.38, 0.0),
      new THREE.Vector3(side * 0.30, 1.69, -0.04),
      new THREE.Vector3(side * 0.24, 2.06, -0.07),
      { sleevedUpper: false, sleevedLower: false, rShoulder: 0.048, rElbow: 0.040, rWrist: 0.034, waveBase: 0.46, waveTip: 1.0 }
    );
  }

  return {
    name: 'Fan_TwinBunRaver',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.24, 2.10, -0.09)
  };
}

function buildLod1BucketHatVibe(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLod1BaseBody(parts, {
    stanceX: 0.12,
    wideLeg: true,
    waistR: 0.186,
    chestR: 0.214,
    shoulderR: 0.222,
    scaleX: 1.08,
    scaleZ: 0.74,
    botY: 0.94
  });

  // Bucket hat crown + top + wide sloped brim (30 tris)
  const hatCrown = new THREE.CylinderGeometry(0.108, 0.130, 0.115, 5, 1, true);
  hatCrown.translate(0, 1.725, -0.008);
  parts.push({ geo: hatCrown, partId: PART_HAIR, armWaveWeight: 0.44, shadeAO: 0.96 });

  const hatCap = new THREE.ConeGeometry(0.110, 0.025, 5, 1, true);
  hatCap.translate(0, 1.792, -0.008);
  parts.push({ geo: hatCap, partId: PART_HAIR, armWaveWeight: 0.45, shadeAO: 0.98 });

  const hatBrim = new THREE.CylinderGeometry(0.128, 0.194, 0.056, 5, 1, true);
  hatBrim.translate(0, 1.655, -0.008);
  parts.push({ geo: hatBrim, partId: PART_HAIR, armWaveWeight: 0.43, shadeAO: 0.84 });

  addLod1Arm(
    parts,
    new THREE.Vector3(0.225, 1.38, 0.0),
    new THREE.Vector3(0.34, 1.66, -0.04),
    new THREE.Vector3(0.30, 2.01, -0.08),
    { sleevedUpper: true, sleevedLower: false, rShoulder: 0.062, rElbow: 0.048, rWrist: 0.038, waveBase: 0.44, waveTip: 1.0 }
  );
  addLod1Arm(
    parts,
    new THREE.Vector3(-0.225, 1.38, 0.0),
    new THREE.Vector3(-0.30, 1.24, -0.04),
    new THREE.Vector3(-0.24, 1.48, -0.14),
    { sleevedUpper: true, sleevedLower: false, rShoulder: 0.062, rElbow: 0.048, rWrist: 0.038, waveBase: 0.34, waveTip: 0.72 }
  );

  return {
    name: 'Fan_BucketHatVibe',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.30, 2.05, -0.10)
  };
}

function buildLod1CatBeanieCyber(): CrowdArchetypeSpec {
  const parts: SculptPart[] = [];
  addLod1BaseBody(parts, {
    stanceX: 0.115,
    wideLeg: false,
    waistR: 0.174,
    chestR: 0.210,
    shoulderR: 0.218,
    scaleX: 1.05,
    scaleZ: 0.74,
    botY: 0.94
  });

  // Knit beanie cap (10 tris) + sculpted cat ears (16 tris) + cyber visor (6 tris)
  const beanie = new THREE.ConeGeometry(0.132, 0.135, 5, 1, true);
  beanie.translate(0, 1.715, -0.004);
  parts.push({ geo: beanie, partId: PART_HAIR, armWaveWeight: 0.43, shadeAO: 0.94 });

  for (const side of [-1, 1] as const) {
    const ear = new THREE.ConeGeometry(0.046, 0.098, 4, 1, true);
    ear.rotateZ(-side * 0.26);
    ear.translate(side * 0.078, 1.778, 0.0);
    parts.push({ geo: ear, partId: PART_HAIR, armWaveWeight: 0.45, shadeAO: 0.98 });
  }

  const visor = new THREE.CylinderGeometry(0.126, 0.126, 0.044, 3, 1, true, Math.PI * 0.65, Math.PI * 0.70);
  visor.translate(0, 1.615, -0.015);
  parts.push({ geo: visor, partId: PART_XYLO, armWaveWeight: 0.42, shadeAO: 1.0 });

  addLod1Arm(
    parts,
    new THREE.Vector3(0.22, 1.38, 0.0),
    new THREE.Vector3(0.32, 1.68, -0.05),
    new THREE.Vector3(0.25, 2.04, -0.09),
    { sleevedUpper: true, sleevedLower: true, rShoulder: 0.064, rElbow: 0.052, rWrist: 0.040, waveBase: 0.45, waveTip: 1.0 }
  );
  addLod1Arm(
    parts,
    new THREE.Vector3(-0.22, 1.38, 0.0),
    new THREE.Vector3(-0.33, 1.66, -0.04),
    new THREE.Vector3(-0.27, 1.98, -0.08),
    { sleevedUpper: true, sleevedLower: true, rShoulder: 0.064, rElbow: 0.052, rWrist: 0.040, waveBase: 0.45, waveTip: 0.96 }
  );

  return {
    name: 'Fan_CatBeanieCyber',
    geometry: mergeSculptParts(parts),
    phoneAnchor: new THREE.Vector3(0.25, 2.08, -0.11)
  };
}

/**
 * Builds 4 ultra-clean low-poly (~150-162 tris each) sculpted LOD1 silhouettes
 * for the 1,800 mid/back amphitheater fans (z = 12.2m..33.0m), carrying the
 * EXACT same `color` (partId, armWaveWeight, shadeAO) contract & GPU shader!
 */
export function buildLod1CrowdArchetypes(): CrowdArchetypeSpec[] {
  return [
    buildLod1StreetHoodie(),
    buildLod1TwinBunRaver(),
    buildLod1BucketHatVibe(),
    buildLod1CatBeanieCyber()
  ];
}

/**
 * Normalizes a GLB BufferGeometry to contain ONLY `position`, `normal`, and `color`
 * (Float32 vec3), grounded at y = 0, centered in XZ, and strictly within our
 * WebGL2 <= 12 attribute budget.
 */
function normalizeGlbArchetypeGeometry(
  mesh: THREE.Mesh,
  fallbackPhoneAnchor: THREE.Vector3
): { geometry: THREE.BufferGeometry; phoneAnchor: THREE.Vector3 } | null {
  const src = mesh.geometry;
  const posAttr = src.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const working = src.clone();
  mesh.updateWorldMatrix(true, false);
  working.applyMatrix4(mesh.matrixWorld);

  // Compute bounds so feet ground cleanly at y = 0 and X/Z center around 0
  working.computeBoundingBox();
  const box = working.boundingBox;
  if (!box) {
    working.dispose();
    return null;
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Normalize height if exported at unexpected scale (target ~1.98m including raised hands)
  const height = Math.max(1e-3, size.y);
  const scaleFactor = height < 1.25 || height > 2.65 ? 1.98 / height : 1.0;

  const normMatrix = new THREE.Matrix4()
    .makeScale(scaleFactor, scaleFactor, scaleFactor)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  working.applyMatrix4(normMatrix);

  const normPos = working.getAttribute('position');
  const vCount = normPos.count;

  // Rebuild clean Float32 position array
  const posOut = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    posOut[i * 3 + 0] = normPos.getX(i);
    posOut[i * 3 + 1] = normPos.getY(i);
    posOut[i * 3 + 2] = normPos.getZ(i);
  }

  // Ensure smooth Float32 normals
  if (!working.getAttribute('normal')) {
    working.computeVertexNormals();
  }
  const normAttr = working.getAttribute('normal');
  const normOut = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    normOut[i * 3 + 0] = normAttr.getX(i);
    normOut[i * 3 + 1] = normAttr.getY(i);
    normOut[i * 3 + 2] = normAttr.getZ(i);
  }

  // Extract & normalize COLOR_0 whether Float32, normalized Uint16, or normalized Uint8
  const colAttr = working.getAttribute('color');
  const colOut = new Float32Array(vCount * 3);

  if (colAttr && colAttr.count === vCount) {
    const arr = colAttr.array;
    const isUint16 = arr instanceof Uint16Array;
    const isUint8 = arr instanceof Uint8Array;
    const div = colAttr.normalized ? 1.0 : isUint16 ? 65535.0 : isUint8 ? 255.0 : 1.0;

    for (let i = 0; i < vCount; i++) {
      // Three.js BufferAttribute.getX/Y/Z automatically normalizes when normalized=true
      let r = colAttr.getX(i) / div;
      let g = colAttr.getY(i) / div;
      let b = colAttr.getZ(i) / div;
      // Guard against accidental unnormalized > 1.0 values
      if (r > 1.05 || g > 1.05 || b > 1.05) {
        const denom = Math.max(r, g, b) > 255 ? 65535.0 : 255.0;
        r /= denom;
        g /= denom;
        b /= denom;
      }
      colOut[i * 3 + 0] = THREE.MathUtils.clamp(r, 0, 1);
      colOut[i * 3 + 1] = THREE.MathUtils.clamp(g, 0, 1);
      colOut[i * 3 + 2] = THREE.MathUtils.clamp(b, 0.35, 1);
    }
  } else {
    // Procedural fallback encoding if GLB lacked COLOR_0
    working.computeBoundingBox();
    const maxY = Math.max(1.5, working.boundingBox?.max.y ?? 1.95);
    for (let i = 0; i < vCount; i++) {
      const vx = posOut[i * 3 + 0];
      const vy = posOut[i * 3 + 1];
      const yFrac = vy / maxY;
      const isArm = Math.abs(vx) > 0.21 && vy > 1.25;
      let partId = PART_PANTS;
      if (isArm && vy > maxY * 0.88) partId = PART_XYLO;
      else if (yFrac > 0.84) partId = PART_HAIR;
      else if (yFrac > 0.74) partId = PART_SKIN;
      else if (yFrac > 0.48) partId = PART_TOP;
      const armW = isArm ? THREE.MathUtils.clamp((vy - 1.25) / 0.7, 0.5, 1.0) : THREE.MathUtils.clamp((yFrac - 0.45) * 0.8, 0, 0.42);
      const ao = THREE.MathUtils.clamp(0.55 + yFrac * 0.42, 0.5, 0.98);
      colOut[i * 3 + 0] = partId;
      colOut[i * 3 + 1] = armW;
      colOut[i * 3 + 2] = ao;
    }
  }

  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
  clean.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
  clean.setAttribute('color', new THREE.Float32BufferAttribute(colOut, 3));
  if (working.index) {
    clean.setIndex(working.index.clone());
  }
  clean.computeBoundingBox();
  clean.computeBoundingSphere();

  // Locate highest right-side hand vertex for natural smartphone placement
  const phoneAnchor = fallbackPhoneAnchor.clone();
  let bestScore = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const vx = posOut[i * 3 + 0];
    const vy = posOut[i * 3 + 1];
    const vz = posOut[i * 3 + 2];
    const score = vy + (vx > 0.08 ? 0.25 : 0.0);
    if (score > bestScore) {
      bestScore = score;
      phoneAnchor.set(vx, vy + 0.04, vz - 0.02);
    }
  }

  working.dispose();
  return { geometry: clean, phoneAnchor };
}

async function tryLoadGlb(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  try {
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  } catch {
    return null;
  }
}

/**
 * Asynchronously loads Blender-sculpted crowd hero archetypes from
 * `ASSETS.models.crowdHeroKit` (with fallback probe to `./assets/models/crowd_hero_archetypes.glb`).
 * Returns `null` if no GLB is available yet so the procedural archetypes continue running seamlessly.
 */
export async function loadCrowdHeroArchetypes(
  fallbacks: readonly CrowdArchetypeSpec[]
): Promise<CrowdArchetypeSpec[] | null> {
  const loader = getSharedGltfLoader();
  const candidateUrls = Array.from(
    new Set([ASSETS.models.crowdHeroKit, './assets/models/crowd_hero_archetypes.glb'])
  );

  let root: THREE.Group | null = null;
  for (const url of candidateUrls) {
    root = await tryLoadGlb(loader, url);
    if (root) break;
  }
  if (!root) return null;

  const meshByName = new Map<string, THREE.Mesh>();
  const allMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      allMeshes.push(obj);
      meshByName.set(obj.name.toLowerCase(), obj);
    }
  });

  if (allMeshes.length === 0) return null;

  const result: CrowdArchetypeSpec[] = [];
  for (let i = 0; i < CROWD_ARCHETYPE_NAMES.length; i++) {
    const targetName = CROWD_ARCHETYPE_NAMES[i];
    const matched =
      meshByName.get(targetName.toLowerCase()) ??
      allMeshes.find((m) => m.name.toLowerCase().includes(targetName.toLowerCase())) ??
      allMeshes[i % allMeshes.length];

    const normalized = matched
      ? normalizeGlbArchetypeGeometry(matched, fallbacks[i].phoneAnchor)
      : null;

    if (!normalized) {
      // Dispose any already-built geometries on partial failure and keep fallbacks
      for (const item of result) item.geometry.dispose();
      return null;
    }

    result.push({
      name: targetName,
      geometry: normalized.geometry,
      phoneAnchor: normalized.phoneAnchor
    });
  }

  return result;
}
