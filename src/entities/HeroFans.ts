import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../config/assets';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState } from '../types/stage';
import {
  ensureBoxUvs,
  getCottonJerseyMaps,
  getHairStrandMaps,
  getRipstopCargoMaps,
  getSkinPbrMaps
} from './characterPbrTextures';

export type HeroFanArchetypeName =
  | 'HeroFan_HappyGirl'
  | 'HeroFan_HypeGuy'
  | 'HeroFan_CoolViber'
  | 'HeroFan_PhoneRecorder';

export type HeroFanColorway = 'default' | 'warm' | 'altA' | 'altB';

export interface HeroFanPlacement {
  readonly archetype: HeroFanArchetypeName;
  readonly x: number;
  readonly z: number;
  readonly yawOffsetDeg: number;
  readonly scale: number;
  readonly groovePhase: number;
  readonly colorway: HeroFanColorway;
}

export interface HeroFansController {
  readonly group: THREE.Group;
  readonly ready: Promise<void>;
  update: (time: number, audio?: AudioFrameState, sunset?: number) => void;
}

/**
 * 7 Front-Row Hero Fans in an organic 2-row festival barricade cluster facing RANDOM.JO (0, 0, -2.5).
 * Exported & shared with CrowdSystem.ts so instanced fans never clip into them.
 */
export const HERO_FAN_PLACEMENTS: readonly HeroFanPlacement[] = [
  { archetype: 'HeroFan_HappyGirl', x: -1.28, z: 5.16, yawOffsetDeg: -9, scale: 0.99, groovePhase: 0.25, colorway: 'default' },
  { archetype: 'HeroFan_HypeGuy', x: -0.42, z: 5.06, yawOffsetDeg: 7, scale: 1.03, groovePhase: 1.4, colorway: 'default' },
  { archetype: 'HeroFan_CoolViber', x: 0.46, z: 5.1, yawOffsetDeg: -8, scale: 1.01, groovePhase: 2.65, colorway: 'default' },
  { archetype: 'HeroFan_PhoneRecorder', x: 1.36, z: 5.2, yawOffsetDeg: 10, scale: 1.0, groovePhase: 3.9, colorway: 'default' },
  { archetype: 'HeroFan_CoolViber', x: -1.65, z: 5.85, yawOffsetDeg: 11, scale: 1.02, groovePhase: 0.95, colorway: 'warm' },
  { archetype: 'HeroFan_PhoneRecorder', x: -0.84, z: 5.9, yawOffsetDeg: -6, scale: 0.98, groovePhase: 4.85, colorway: 'altA' },
  { archetype: 'HeroFan_HappyGirl', x: 1.02, z: 5.92, yawOffsetDeg: 8, scale: 0.99, groovePhase: 2.1, colorway: 'altB' }
];

type FanBucketKey = 'skin' | 'eyes' | 'shades' | 'hair' | 'cottonTops' | 'ripstopBottoms' | 'xyloGlow' | 'phoneScreen';
type PivotSlot = 0 | 1 | 2 | 3 | 4; // 0 Lower, 1 Upper, 2 Head, 3 ArmL, 4 ArmR

const ARCHETYPE_NAMES: readonly HeroFanArchetypeName[] = [
  'HeroFan_HappyGirl',
  'HeroFan_HypeGuy',
  'HeroFan_CoolViber',
  'HeroFan_PhoneRecorder'
];
const BUCKET_KEYS: readonly FanBucketKey[] = [
  'skin',
  'eyes',
  'shades',
  'hair',
  'cottonTops',
  'ripstopBottoms',
  'xyloGlow',
  'phoneScreen'
];

interface ExtractedSlice {
  geo: THREE.BufferGeometry;
  bucket: FanBucketKey;
  color: THREE.Color;
  pivot: PivotSlot;
}
interface ExtractedArchetype {
  slices: ExtractedSlice[];
  pivots: { upper: THREE.Vector3; head: THREE.Vector3; armL: THREE.Vector3; armR: THREE.Vector3 };
}
interface AnimatedFanBones {
  archetype: HeroFanArchetypeName;
  groovePhase: number;
  baseY: number;
  baseYaw: number;
  lower: THREE.Bone;
  upper: THREE.Bone;
  head: THREE.Bone;
  armL: THREE.Bone;
  armR: THREE.Bone;
}
type HeroFanMaterials = Record<FanBucketKey, THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial>;

const COLORWAY_SHIFTS: Record<
  Exclude<HeroFanColorway, 'default'>,
  { top: number; bottom: number; hair: number; xylo: number; shades?: number; skinHsl: [number, number, number] }
> = {
  warm: { top: 0xff9a5c, bottom: 0x52322a, hair: 0x4a2c1c, xylo: 0xffc25c, shades: 0xffa642, skinHsl: [-0.01, 0.04, -0.05] },
  altA: { top: 0x9a78e8, bottom: 0x1f2b3d, hair: 0xd2dae6, xylo: 0xff68c8, skinHsl: [0.01, -0.02, 0.03] },
  altB: { top: 0x42e0c8, bottom: 0x2d2438, hair: 0xff84b6, xylo: 0x68ff9a, skinHsl: [0, 0.02, -0.03] }
};

/** Exact match to CrowdSystem.ts amphitheaterFloorY(x, z) for the center front pit (|x| < 7.5, z <= 21). */
function frontPitFloorY(z: number): number {
  return -1.84 + (z - 3.1) * 0.116;
}

function createHeroFanMaterials(): HeroFanMaterials {
  const skinMaps = getSkinPbrMaps();
  const hairMaps = getHairStrandMaps();
  const cottonMaps = getCottonJerseyMaps();
  const ripstopMaps = getRipstopCargoMaps();

  return {
    skin: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_SkinPBR', color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.0,
      roughnessMap: skinMaps.roughnessMap, bumpMap: skinMaps.bumpMap, bumpScale: 0.0035,
      sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffbfa4),
      emissive: new THREE.Color(0x321e16), emissiveIntensity: 0.16, envMapIntensity: 0.9
    }),
    eyes: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_EyesPBR', color: 0xffffff, vertexColors: true, roughness: 0.14, metalness: 0.02,
      clearcoat: 1.0, clearcoatRoughness: 0.04, emissive: new THREE.Color(0x202228), emissiveIntensity: 0.12, envMapIntensity: 1.4
    }),
    shades: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_ShadesPBR', color: 0xffffff, vertexColors: true, roughness: 0.08, metalness: 0.14,
      clearcoat: 1.0, clearcoatRoughness: 0.03, transparent: true, opacity: 0.72, envMapIntensity: 1.55
    }),
    hair: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_HairPBR', color: 0xffffff, vertexColors: true, roughness: 0.52, metalness: 0.04,
      roughnessMap: hairMaps.roughnessMap, bumpMap: hairMaps.bumpMap, bumpScale: 0.015,
      sheen: 0.3, sheenRoughness: 0.48, sheenColor: new THREE.Color(0xffe0c8), envMapIntensity: 0.7
    }),
    cottonTops: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_CottonPBR', color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0.0,
      map: cottonMaps.map ?? null, roughnessMap: cottonMaps.roughnessMap, bumpMap: cottonMaps.bumpMap, bumpScale: 0.018,
      sheen: 0.24, sheenRoughness: 0.84, sheenColor: new THREE.Color(0xdce8f5), envMapIntensity: 0.5
    }),
    ripstopBottoms: new THREE.MeshPhysicalMaterial({
      name: 'HeroFan_RipstopPBR', color: 0xffffff, vertexColors: true, roughness: 0.68, metalness: 0.08,
      roughnessMap: ripstopMaps.roughnessMap, bumpMap: ripstopMaps.bumpMap, bumpScale: 0.0065,
      sheen: 0.22, sheenRoughness: 0.74, sheenColor: new THREE.Color(0x7c96ba), envMapIntensity: 0.85
    }),
    xyloGlow: new THREE.MeshStandardMaterial({
      name: 'HeroFan_XyloGlow', color: 0xffffff, vertexColors: true,
      emissive: new THREE.Color(0x38f6ff), emissiveIntensity: 1.35, roughness: 0.24, metalness: 0.1
    }),
    phoneScreen: new THREE.MeshStandardMaterial({
      name: 'HeroFan_PhoneScreen', color: 0xe8f8ff, vertexColors: true,
      emissive: new THREE.Color(0x7ce6ff), emissiveIntensity: 1.15, roughness: 0.12, metalness: 0.05
    })
  };
}

function classifyFanMaterial(mat: THREE.Material | undefined, meshName: string): { bucket: FanBucketKey; color: THREE.Color } {
  const color = new THREE.Color(0xc8d2df);
  const key = `${mat?.name ?? ''} ${meshName}`.toLowerCase();

  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    color.copy(mat.color);
    const emLum = mat.emissive.r * 0.2126 + mat.emissive.g * 0.7152 + mat.emissive.b * 0.0722;
    if (/phonescreen|phone.*screen/.test(key)) {
      if (emLum > 0.05) color.copy(mat.emissive).lerp(mat.color, 0.35);
      return { bucket: 'phoneScreen', color };
    }
    if (/xylo|wristband/.test(key) || (key.includes('glow') && !key.includes('eye'))) {
      if (emLum > 0.05) color.copy(mat.emissive).lerp(mat.color, 0.3);
      return { bucket: 'xyloGlow', color };
    }
    if (/shade|sunglass|glasses|lens|visor/.test(key) || (mat.transparent && mat.opacity < 0.95)) return { bucket: 'shades', color };
    if (/eye|sclera|iris|pupil|teeth|smile|highlight/.test(key)) return { bucket: 'eyes', color };
    if (/skin|face|cheek|blush|lip|mouth/.test(key)) return { bucket: 'skin', color };
    if (/hair|bun|bang|braid|brow|lash/.test(key)) return { bucket: 'hair', color };
    if (/jacket|ripstop|cargo|pant|short|skirt|shoe|sneaker|boot|hat|cap|beanie|bag|phone|metal/.test(key)) {
      return { bucket: 'ripstopBottoms', color };
    }
    return { bucket: 'cottonTops', color };
  }
  if (mat instanceof THREE.MeshBasicMaterial) {
    color.copy(mat.color);
    return { bucket: key.includes('phone') ? 'phoneScreen' : 'xyloGlow', color };
  }
  return { bucket: 'cottonTops', color };
}

function findChildByPattern(root: THREE.Object3D, exact: string, aliases: readonly string[]): THREE.Object3D | null {
  const direct = root.getObjectByName(exact);
  if (direct) return direct;
  const targets = [exact.toLowerCase(), ...aliases];
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && obj !== root && targets.some((t) => obj.name.toLowerCase().includes(t))) found = obj;
  });
  return found;
}

function resolvePivotSlot(
  mesh: THREE.Object3D,
  root: THREE.Object3D,
  p: { upper: THREE.Object3D | null; head: THREE.Object3D | null; armL: THREE.Object3D | null; armR: THREE.Object3D | null }
): PivotSlot {
  for (let cur: THREE.Object3D | null = mesh; cur && cur !== root; cur = cur.parent) {
    if (cur === p.head) return 2;
    if (cur === p.armL) return 3;
    if (cur === p.armR) return 4;
    if (cur === p.upper) return 1;
  }
  const n = mesh.name.toLowerCase();
  if (/head|face|hair|eye|shade|hat|cap|smile/.test(n)) return 2;
  if (/arml|arm_l|handl|leftarm/.test(n)) return 3;
  if (/armr|arm_r|handr|rightarm|phone/.test(n)) return 4;
  if (/upper|torso|chest|top|jacket|hoodie/.test(n)) return 1;
  return 0;
}

function sliceNonIndexed(src: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  const norm = src.getAttribute('normal');
  const uv = src.getAttribute('uv');
  const safeStart = Math.max(0, start);
  const safeCount = Math.min(count, pos.count - safeStart);
  const out = new THREE.BufferGeometry();
  if (safeCount <= 0) return out;

  const pArr = new Float32Array(safeCount * 3);
  const nArr = new Float32Array(safeCount * 3);
  const uArr = new Float32Array(safeCount * 2);
  for (let i = 0; i < safeCount; i++) {
    const k = safeStart + i;
    pArr[i * 3] = pos.getX(k); pArr[i * 3 + 1] = pos.getY(k); pArr[i * 3 + 2] = pos.getZ(k);
    nArr[i * 3] = norm.getX(k); nArr[i * 3 + 1] = norm.getY(k); nArr[i * 3 + 2] = norm.getZ(k);
    uArr[i * 2] = uv.getX(k); uArr[i * 2 + 1] = uv.getY(k);
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uArr, 2));
  return out;
}

function extractGlbArchetype(templateRoot: THREE.Object3D): ExtractedArchetype {
  templateRoot.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(templateRoot);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = size.y > 0.25 && (size.y < 1.35 || size.y > 2.15) ? 1.74 / size.y : 1.0;
  const normMat = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));

  const pivotNodes = {
    upper: findChildByPattern(templateRoot, 'UpperBodyPivot', ['upperbody', 'torso']),
    head: findChildByPattern(templateRoot, 'HeadPivot', ['headpivot', 'head']),
    armL: findChildByPattern(templateRoot, 'ArmLPivot', ['armlpivot', 'arml', 'arm_l']),
    armR: findChildByPattern(templateRoot, 'ArmRPivot', ['armrpivot', 'armr', 'arm_r'])
  };
  const pivotLocal = (node: THREE.Object3D | null, fb: [number, number, number]): THREE.Vector3 =>
    node ? node.getWorldPosition(new THREE.Vector3()).applyMatrix4(normMat) : new THREE.Vector3(...fb);

  const slices: ExtractedSlice[] = [];
  const meshWorldToNorm = new THREE.Matrix4();

  templateRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry.getAttribute('position')?.count) return;
    const pivot = resolvePivotSlot(obj, templateRoot, pivotNodes);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nonIdx = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    if (!nonIdx.getAttribute('normal')) nonIdx.computeVertexNormals();
    meshWorldToNorm.multiplyMatrices(normMat, obj.matrixWorld);
    nonIdx.applyMatrix4(meshWorldToNorm);
    const uvReady = ensureBoxUvs(nonIdx, 2.8);
    if (uvReady !== nonIdx) nonIdx.dispose();

    const totalVerts = uvReady.getAttribute('position').count;
    if (Array.isArray(obj.material) && obj.geometry.groups.length > 0) {
      for (const grp of obj.geometry.groups) {
        const partGeo = sliceNonIndexed(uvReady, grp.start, Number.isFinite(grp.count) ? grp.count : totalVerts - grp.start);
        if (!partGeo.getAttribute('position')?.count) { partGeo.dispose(); continue; }
        const { bucket, color } = classifyFanMaterial(mats[grp.materialIndex ?? 0], obj.name);
        slices.push({ geo: partGeo, bucket, color, pivot });
      }
      uvReady.dispose();
    } else {
      const { bucket, color } = classifyFanMaterial(mats[0], obj.name);
      slices.push({ geo: uvReady, bucket, color, pivot });
    }
  });

  return {
    slices,
    pivots: {
      upper: pivotLocal(pivotNodes.upper, [0, 0.96, 0]),
      head: pivotLocal(pivotNodes.head, [0, 1.46, 0]),
      armL: pivotLocal(pivotNodes.armL, [-0.22, 1.38, 0]),
      armR: pivotLocal(pivotNodes.armR, [0.22, 1.38, 0])
    }
  };
}

function applySlotColorway(base: THREE.Color, bucket: FanBucketKey, colorway: HeroFanColorway): THREE.Color {
  const col = base.clone();
  if (colorway === 'default' || bucket === 'eyes' || bucket === 'phoneScreen') return col;
  const shift = COLORWAY_SHIFTS[colorway];
  if (bucket === 'cottonTops') col.lerp(new THREE.Color(shift.top), 0.56);
  else if (bucket === 'ripstopBottoms') col.lerp(new THREE.Color(shift.bottom), 0.42);
  else if (bucket === 'hair') col.lerp(new THREE.Color(shift.hair), 0.46);
  else if (bucket === 'xyloGlow') col.setHex(shift.xylo);
  else if (bucket === 'shades' && shift.shades !== undefined) col.lerp(new THREE.Color(shift.shades), 0.55);
  else if (bucket === 'skin') col.offsetHSL(...shift.skinHsl);
  return col;
}

/** Combines all 7 articulated Hero Fans into <= 8 SkinnedMesh draw calls driven by a 35-bone rigid rig. */
function buildSkinnedEnsemble(
  archetypes: Record<HeroFanArchetypeName, ExtractedArchetype>,
  mats: HeroFanMaterials
): { ensembleGroup: THREE.Group; animatedFans: AnimatedFanBones[] } {
  const ensembleGroup = new THREE.Group();
  ensembleGroup.name = 'HeroFansSkinnedEnsemble';
  const bonesRoot = new THREE.Group();
  ensembleGroup.add(bonesRoot);

  const allBones: THREE.Bone[] = [];
  const animatedFans: AnimatedFanBones[] = [];

  for (let i = 0; i < HERO_FAN_PLACEMENTS.length; i++) {
    const slot = HERO_FAN_PLACEMENTS[i];
    const arch = archetypes[slot.archetype];
    const yFeet = frontPitFloorY(slot.z);
    const baseYaw = Math.atan2(-slot.x, -2.5 - slot.z) + THREE.MathUtils.degToRad(slot.yawOffsetDeg);

    const lower = new THREE.Bone();
    lower.position.set(slot.x, yFeet, slot.z);
    lower.rotation.set(0, baseYaw, 0);
    lower.scale.setScalar(slot.scale);

    const upper = new THREE.Bone();
    upper.position.copy(arch.pivots.upper);
    const head = new THREE.Bone();
    head.position.copy(arch.pivots.head).sub(arch.pivots.upper);
    const armL = new THREE.Bone();
    armL.position.copy(arch.pivots.armL).sub(arch.pivots.upper);
    const armR = new THREE.Bone();
    armR.position.copy(arch.pivots.armR).sub(arch.pivots.upper);

    lower.add(upper);
    upper.add(head, armL, armR);
    bonesRoot.add(lower);
    allBones.push(lower, upper, head, armL, armR);
    animatedFans.push({ archetype: slot.archetype, groovePhase: slot.groovePhase, baseY: yFeet, baseYaw, lower, upper, head, armL, armR });
  }

  ensembleGroup.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(allBones, allBones.map((b) => b.matrixWorld.clone().invert()));

  const builders = Object.fromEntries(
    BUCKET_KEYS.map((k) => [k, { pos: [] as number[], norm: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[], wt: [] as number[] }])
  ) as Record<FanBucketKey, { pos: number[]; norm: number[]; uv: number[]; col: number[]; idx: number[]; wt: number[] }>;

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  for (let i = 0; i < HERO_FAN_PLACEMENTS.length; i++) {
    const slot = HERO_FAN_PLACEMENTS[i];
    const fanWorldMat = animatedFans[i].lower.matrixWorld;
    normalMat.getNormalMatrix(fanWorldMat);

    for (const slice of archetypes[slot.archetype].slices) {
      const b = builders[slice.bucket];
      const posAttr = slice.geo.getAttribute('position');
      const normAttr = slice.geo.getAttribute('normal');
      const uvAttr = slice.geo.getAttribute('uv');
      const col = applySlotColorway(slice.color, slice.bucket, slot.colorway);
      const boneIdx = i * 5 + slice.pivot;

      for (let v = 0; v < posAttr.count; v++) {
        tmpPos.fromBufferAttribute(posAttr, v).applyMatrix4(fanWorldMat);
        tmpNorm.fromBufferAttribute(normAttr, v).applyMatrix3(normalMat).normalize();
        b.pos.push(tmpPos.x, tmpPos.y, tmpPos.z);
        b.norm.push(tmpNorm.x, tmpNorm.y, tmpNorm.z);
        b.uv.push(uvAttr.getX(v), uvAttr.getY(v));
        b.col.push(col.r, col.g, col.b);
        b.idx.push(boneIdx, 0, 0, 0);
        b.wt.push(1, 0, 0, 0);
      }
    }
  }

  const identityBind = new THREE.Matrix4();
  for (const key of BUCKET_KEYS) {
    const b = builders[key];
    if (b.pos.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(b.idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b.wt, 4));
    geo.computeBoundingSphere();

    const skinned = new THREE.SkinnedMesh(geo, mats[key]);
    skinned.name = `HeroFans_${key}`;
    skinned.bind(skeleton, identityBind);
    skinned.frustumCulled = false;
    ensembleGroup.add(skinned);
  }

  setReflectorVisibility(ensembleGroup, false);
  return { ensembleGroup, animatedFans };
}

/** Graceful procedural smiling fallback if hero_fans_kit.glb is not yet exported. */
function buildProceduralFallbackArchetypes(): Record<HeroFanArchetypeName, ExtractedArchetype> {
  const push = (slices: ExtractedSlice[], raw: THREE.BufferGeometry, bucket: FanBucketKey, hex: number, pivot: PivotSlot) => {
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g !== raw) raw.dispose();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const uvGeo = ensureBoxUvs(g, 2.8);
    if (uvGeo !== g) g.dispose();
    slices.push({ geo: uvGeo, bucket, color: new THREE.Color(hex), pivot });
  };

  const makeFan = (spec: {
    skin: number; top: number; pants: number; hair: number; xylo: number;
    buns?: boolean; cap?: boolean; shades?: boolean; phone?: boolean; handsUp?: boolean;
  }): ExtractedArchetype => {
    const s: ExtractedSlice[] = [];
    for (const side of [-1, 1]) {
      push(s, new THREE.CylinderGeometry(0.085, 0.075, 0.86, 10).translate(side * 0.11, 0.48, 0), 'ripstopBottoms', spec.pants, 0);
      push(s, new THREE.BoxGeometry(0.12, 0.07, 0.22).translate(side * 0.11, 0.035, 0.04), 'ripstopBottoms', 0xe2e8f0, 0);
    }
    push(s, new THREE.CylinderGeometry(0.18, 0.19, 0.2, 10).scale(1.12, 1, 0.78).translate(0, 0.92, 0), 'ripstopBottoms', spec.pants, 0);
    push(s, new THREE.CylinderGeometry(0.21, 0.18, 0.48, 12).scale(1.14, 1, 0.76).translate(0, 1.22, 0), 'cottonTops', spec.top, 1);
    push(s, new THREE.CylinderGeometry(0.052, 0.058, 0.12, 8).translate(0, 1.49, 0), 'skin', spec.skin, 2);
    push(s, new THREE.SphereGeometry(0.145, 14, 12).scale(0.96, 1.06, 0.98).translate(0, 1.63, 0.01), 'skin', spec.skin, 2);
    push(s, new THREE.SphereGeometry(0.155, 12, 10).scale(1.02, 0.92, 1.04).translate(0, 1.68, -0.02), 'hair', spec.hair, 2);
    if (spec.buns) {
      for (const side of [-1, 1]) push(s, new THREE.SphereGeometry(0.07, 10, 8).translate(side * 0.15, 1.79, -0.01), 'hair', spec.hair, 2);
    }
    if (spec.cap) {
      push(s, new THREE.CylinderGeometry(0.15, 0.155, 0.08, 12).translate(0, 1.74, -0.01), 'ripstopBottoms', 0x1d2638, 2);
      push(s, new THREE.BoxGeometry(0.16, 0.022, 0.11).translate(0, 1.71, -0.15), 'ripstopBottoms', 0x1d2638, 2);
    }
    for (const side of [-1, 1]) {
      push(s, new THREE.SphereGeometry(0.024, 8, 6).translate(side * 0.048, 1.645, 0.132), 'eyes', 0xf6f9ff, 2);
      push(s, new THREE.SphereGeometry(0.015, 8, 6).translate(side * 0.048, 1.645, 0.148), 'eyes', 0x14121c, 2);
      push(s, new THREE.SphereGeometry(0.026, 8, 6).scale(1.2, 0.7, 0.4).translate(side * 0.082, 1.605, 0.125), 'skin', 0xf4a29c, 2);
    }
    push(s, new THREE.TorusGeometry(0.036, 0.011, 6, 10, Math.PI).rotateZ(Math.PI).translate(0, 1.585, 0.135), 'eyes', 0xfff8f5, 2);
    if (spec.shades) {
      for (const side of [-1, 1]) push(s, new THREE.BoxGeometry(0.068, 0.042, 0.016).translate(side * 0.05, 1.645, 0.158), 'shades', 0xff6a88, 2);
      push(s, new THREE.BoxGeometry(0.034, 0.012, 0.014).translate(0, 1.65, 0.158), 'ripstopBottoms', 0x202632, 2);
    }
    for (const [side, pivot, raised, holdPhone] of [
      [-1, 3, spec.handsUp === true, false],
      [1, 4, spec.handsUp === true || spec.phone === true, spec.phone === true]
    ] as const) {
      const m = new THREE.Matrix4()
        .makeTranslation(side * 0.25, 1.39, 0)
        .multiply(new THREE.Matrix4().makeRotationX(holdPhone ? -1.35 : raised ? -2.45 : -0.95))
        .multiply(new THREE.Matrix4().makeRotationZ(holdPhone ? -0.18 : side * (raised ? 0.22 : 0.14)));
      push(s, new THREE.CylinderGeometry(0.048, 0.04, 0.44, 8).translate(0, -0.22, 0).applyMatrix4(m), 'cottonTops', spec.top, pivot);
      push(s, new THREE.TorusGeometry(0.042, 0.014, 6, 12).rotateX(Math.PI * 0.5).translate(0, -0.41, 0).applyMatrix4(m), 'xyloGlow', spec.xylo, pivot);
      push(s, new THREE.SphereGeometry(0.046, 8, 6).translate(0, -0.46, 0).applyMatrix4(m), 'skin', spec.skin, pivot);
      if (holdPhone) {
        push(s, new THREE.BoxGeometry(0.088, 0.165, 0.014).translate(0, -0.53, 0.04).applyMatrix4(m), 'ripstopBottoms', 0x161a22, pivot);
        push(s, new THREE.PlaneGeometry(0.076, 0.148).translate(0, -0.53, 0.049).applyMatrix4(m), 'phoneScreen', 0x9ef4ff, pivot);
      }
    }
    return {
      slices: s,
      pivots: { upper: new THREE.Vector3(0, 0.96, 0), head: new THREE.Vector3(0, 1.48, 0), armL: new THREE.Vector3(-0.25, 1.39, 0), armR: new THREE.Vector3(0.25, 1.39, 0) }
    };
  };

  return {
    HeroFan_HappyGirl: makeFan({ skin: 0xf4d2bc, top: 0xff84b2, pants: 0x1d2534, hair: 0x261a18, xylo: 0x38f6ff, buns: true, handsUp: true }),
    HeroFan_HypeGuy: makeFan({ skin: 0xd9a886, top: 0x2d86e8, pants: 0x171c26, hair: 0x181416, xylo: 0xffc65c, cap: true, handsUp: true }),
    HeroFan_CoolViber: makeFan({ skin: 0xe6be9e, top: 0x865ce0, pants: 0x222a38, hair: 0xd8dfe8, xylo: 0xff62b0, shades: true }),
    HeroFan_PhoneRecorder: makeFan({ skin: 0xc28e6c, top: 0x32b89a, pants: 0x1a202c, hair: 0x1b1614, xylo: 0x52f8ff, phone: true })
  };
}

function disposeArchetypes(map: Record<HeroFanArchetypeName, ExtractedArchetype>): void {
  for (const name of ARCHETYPE_NAMES) for (const slice of map[name].slices) slice.geo.dispose();
}

export function createHeroFans(): HeroFansController {
  const group = new THREE.Group();
  group.name = 'FrontRowHeroFansGroup';

  const mats = createHeroFanMaterials();
  const faceBounceLight = new THREE.PointLight(0xdaf4ff, 2.2, 8.5, 1.6);
  faceBounceLight.position.set(0.0, 0.85, 3.6);
  group.add(faceBounceLight);

  const nightBounceCol = new THREE.Color(0xdaf4ff);
  const sunsetBounceCol = new THREE.Color(0xffd2a8);
  const xyloPalette = [new THREE.Color(0x36f6ff), new THREE.Color(0xff6ac2), new THREE.Color(0xffc65c)];
  const xyloTmpCol = new THREE.Color();

  let activeEnsemble: THREE.Group | null = null;
  let animatedFans: AnimatedFanBones[] = [];

  const mountEnsemble = (archetypes: Record<HeroFanArchetypeName, ExtractedArchetype>) => {
    if (activeEnsemble) {
      group.remove(activeEnsemble);
      activeEnsemble.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
    }
    const built = buildSkinnedEnsemble(archetypes, mats);
    activeEnsemble = built.ensembleGroup;
    animatedFans = built.animatedFans;
    group.add(activeEnsemble);
    setReflectorVisibility(group, false);
    disposeArchetypes(archetypes);
  };

  const ready = new GLTFLoader()
    .loadAsync(ASSETS.models.heroFansKit)
    .then((gltf) => {
      const fallback = buildProceduralFallbackArchetypes();
      const extracted = {} as Record<HeroFanArchetypeName, ExtractedArchetype>;
      let matchedAny = false;
      for (const name of ARCHETYPE_NAMES) {
        const node = findChildByPattern(gltf.scene, name, [name.replace('HeroFan_', '').toLowerCase()]);
        if (node) {
          extracted[name] = extractGlbArchetype(node);
          matchedAny = true;
          for (const s of fallback[name].slices) s.geo.dispose();
        } else {
          extracted[name] = fallback[name];
        }
      }
      if (matchedAny) mountEnsemble(extracted);
      else { disposeArchetypes(extracted); mountEnsemble(buildProceduralFallbackArchetypes()); }
    })
    .catch(() => mountEnsemble(buildProceduralFallbackArchetypes()));

  let dropPulse = 0;

  const update = (time: number, audio?: AudioFrameState, sunset = 0) => {
    const kick = audio ? audio.kick : 0.3;
    const mid = audio ? audio.mid : 0.28;
    const kickHit = audio ? audio.kickHit : 0.0;
    const s = THREE.MathUtils.clamp(sunset, 0, 1);
    dropPulse = Math.max(dropPulse * 0.9, kickHit);

    faceBounceLight.color.copy(nightBounceCol).lerp(sunsetBounceCol, s);
    faceBounceLight.intensity = 2.2 + kick * 0.85 + dropPulse * 0.45;

    const palT = (time * 0.28) % xyloPalette.length;
    const idx0 = Math.floor(palT);
    xyloTmpCol.copy(xyloPalette[idx0]).lerp(xyloPalette[(idx0 + 1) % xyloPalette.length], palT - idx0);
    mats.xyloGlow.emissive.copy(xyloTmpCol);
    mats.xyloGlow.emissiveIntensity = (1.15 + kick * 0.65 + dropPulse * 0.5) * THREE.MathUtils.lerp(1.0, 0.86, s);
    mats.phoneScreen.emissiveIntensity = 0.95 + mid * 0.35 + Math.sin(time * 7.5) * 0.08;

    for (let i = 0; i < animatedFans.length; i++) {
      const f = animatedFans[i];
      const beat = time * 6.807 + f.groovePhase;
      const halfBeat = time * 3.4035 + f.groovePhase * 0.75;
      const sBeat = Math.max(0, Math.sin(beat));
      const bounce = sBeat * sBeat * (0.042 + kick * 0.052 + dropPulse * 0.048);
      const isHype = f.archetype === 'HeroFan_HypeGuy';
      const isGirl = f.archetype === 'HeroFan_HappyGirl';
      const isPhone = f.archetype === 'HeroFan_PhoneRecorder';

      f.lower.position.y = f.baseY + bounce * (isHype ? 1.25 : isPhone ? 0.62 : 0.95);
      f.lower.rotation.y = f.baseYaw + Math.sin(halfBeat * 0.65) * 0.055;
      f.upper.rotation.set(
        Math.sin(beat) * (isHype ? 0.065 : 0.04) + dropPulse * 0.03,
        Math.cos(halfBeat * 0.7) * 0.06,
        Math.sin(halfBeat) * (isGirl ? 0.075 : 0.055)
      );
      f.head.rotation.set(
        -0.05 + Math.sin(beat + 0.35) * (isHype ? 0.12 : 0.085),
        Math.sin(time * 1.15 + f.groovePhase * 1.7) * 0.16,
        Math.sin(halfBeat + 0.4) * 0.09
      );

      const pump = Math.sin(beat) * (0.14 + kick * 0.12) + dropPulse * 0.16;
      if (isPhone) {
        f.armL.rotation.set(-pump * 0.75, 0, Math.sin(halfBeat) * 0.16);
        f.armR.rotation.set(Math.sin(time * 1.4 + f.groovePhase) * 0.04 - bounce * 0.35, Math.sin(time * 0.75 + f.groovePhase) * 0.08, Math.cos(halfBeat) * 0.035);
      } else if (isGirl) {
        const wave = Math.sin(halfBeat * 1.25) * 0.22;
        f.armL.rotation.set(-pump * 0.85, 0, wave + 0.05);
        f.armR.rotation.set(-pump * 0.85, 0, wave - 0.05);
      } else if (isHype) {
        f.armL.rotation.set(-pump * 1.15, 0, Math.sin(halfBeat) * 0.12);
        f.armR.rotation.set(-Math.sin(beat + 0.6) * (0.16 + kick * 0.14) - dropPulse * 0.18, 0, -Math.sin(halfBeat) * 0.12);
      } else {
        f.armL.rotation.set(-pump * 0.6, 0, Math.sin(halfBeat) * 0.1);
        f.armR.rotation.set(-pump * 0.45, 0, -Math.sin(halfBeat) * 0.08);
      }
    }
  };

  return { group, ready, update };
}
