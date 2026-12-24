import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../config/assets';
import { mergeStaticMeshGroup, setReflectorVisibility } from '../core/GeometryOptimizer';
import { createSpeakerGrilleTexture } from '../stage/textures';
import type { AudioFrameState } from '../types/stage';
import {
  ensureBoxUvs,
  getBrushedHeadphoneMaps,
  getCottonJerseyMaps,
  getFlightCaseTolexMaps,
  getRipstopCargoMaps,
  getSkinPbrMaps
} from './characterPbrTextures';

export interface StageCrewController {
  group: THREE.Group;
  ready: Promise<void>;
  update: (time: number, audio?: AudioFrameState) => void;
}

type CrewBucketKey = 'skin' | 'fabric' | 'metal' | 'visorGlow' | 'recRed';

interface ColoredPart {
  geo: THREE.BufferGeometry;
  col: THREE.Color;
  start?: number;
  count?: number;
}

interface CrewBucketGeos {
  skin: THREE.BufferGeometry | null;
  fabric: THREE.BufferGeometry | null;
  metal: THREE.BufferGeometry | null;
  visorGlow: THREE.BufferGeometry | null;
  recRed: THREE.BufferGeometry | null;
  recAnchorY: number;
}

interface CrewMaterials {
  skin: THREE.MeshPhysicalMaterial;
  fabric: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshPhysicalMaterial;
  visorGlow: THREE.MeshPhysicalMaterial;
  recRed: THREE.MeshBasicMaterial;
}

interface CrewRig {
  root: THREE.Group;
  baseScaleY: number;
  armsPivot: THREE.Object3D | null;
  recAnchorY: number;
  hasBakedRecLed: boolean;
}

interface InstancedCrewBatch {
  meshes: { key: CrewBucketKey; mesh: THREE.InstancedMesh }[];
  setTransform: (
    index: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    sy: number
  ) => void;
  commit: () => void;
}

interface FallbackSpec {
  skinHex: number;
  topHex: number;
  pantsHex: number;
  accentHex: number;
  hairHex: number;
  heightScale?: number;
  prop?: 'mic' | 'gimbal' | 'radio';
  armsRaised?: boolean;
}

interface DancerSlot {
  role: 'dancerA' | 'dancerB';
  x: number;
  z: number;
  yaw: number;
  side: -1 | 1;
  phase: number;
  fabricTintHex: number;
  glowTintHex: number;
  fallback: FallbackSpec;
}

const DANCER_SLOTS: readonly DancerSlot[] = [
  {
    role: 'dancerA',
    x: -10.5,
    z: -0.45,
    yaw: 0.24,
    side: -1,
    phase: 0.0,
    fabricTintHex: 0xdcf6ff,
    glowTintHex: 0x36f4ff,
    fallback: {
      skinHex: 0xd9b194,
      topHex: 0x162030,
      pantsHex: 0x181f2c,
      accentHex: 0x36f4ff,
      hairHex: 0x141822,
      heightScale: 1.03,
      armsRaised: true
    }
  },
  {
    role: 'dancerB',
    x: -7.8,
    z: -0.45,
    yaw: 0.16,
    side: -1,
    phase: 0.14,
    fabricTintHex: 0xeef7ff,
    glowTintHex: 0x32f6ff,
    fallback: {
      skinHex: 0xf0d2bc,
      topHex: 0xdfe7f2,
      pantsHex: 0x141a25,
      accentHex: 0x32f6ff,
      hairHex: 0x181c26,
      heightScale: 0.97,
      armsRaised: true
    }
  },
  {
    role: 'dancerB',
    x: 7.8,
    z: -0.45,
    yaw: -0.16,
    side: 1,
    phase: 0.14,
    fabricTintHex: 0xfff1dc,
    glowTintHex: 0xffc86b,
    fallback: {
      skinHex: 0xc89a78,
      topHex: 0x182030,
      pantsHex: 0xdbe3ee,
      accentHex: 0xffc86b,
      hairHex: 0x2c1e18,
      heightScale: 0.98,
      armsRaised: true
    }
  },
  {
    role: 'dancerA',
    x: 10.5,
    z: -0.45,
    yaw: -0.24,
    side: 1,
    phase: 0.0,
    fabricTintHex: 0xffe0f2,
    glowTintHex: 0xff78c8,
    fallback: {
      skinHex: 0xe8c4a8,
      topHex: 0xdce4f0,
      pantsHex: 0x161d2a,
      accentHex: 0xff78c8,
      hairHex: 0x151822,
      heightScale: 1.02,
      armsRaised: true
    }
  }
];

function mergeColoredParts(parts: ColoredPart[], disposeSources = true): THREE.BufferGeometry {
  const ready: {
    geo: THREE.BufferGeometry;
    col: THREE.Color;
    start: number;
    count: number;
    owned: boolean;
  }[] = [];
  const seen = new Set<THREE.BufferGeometry>();
  let total = 0;

  for (const part of parts) {
    if (!part.geo.getAttribute('position')?.count) continue;
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const maxCount = g.getAttribute('position').count;
    const start = Math.max(0, part.start ?? 0);
    const count = Math.min(
      Number.isFinite(part.count) ? part.count! : maxCount - start,
      maxCount - start
    );
    if (count <= 0) {
      if (g !== part.geo) g.dispose();
      continue;
    }
    total += count;
    ready.push({ geo: g, col: part.col, start, count, owned: g !== part.geo });
    seen.add(part.geo);
  }

  const posArr = new Float32Array(total * 3);
  const normArr = new Float32Array(total * 3);
  const colArr = new Float32Array(total * 3);
  let off = 0;

  for (const item of ready) {
    const p = item.geo.getAttribute('position');
    const n = item.geo.getAttribute('normal');
    for (let i = 0; i < item.count; i++) {
      const src = item.start + i;
      const k = (off + i) * 3;
      posArr[k] = p.getX(src);
      posArr[k + 1] = p.getY(src);
      posArr[k + 2] = p.getZ(src);
      normArr[k] = n.getX(src);
      normArr[k + 1] = n.getY(src);
      normArr[k + 2] = n.getZ(src);
      colArr[k] = item.col.r;
      colArr[k + 1] = item.col.g;
      colArr[k + 2] = item.col.b;
    }
    off += item.count;
    if (item.owned) item.geo.dispose();
  }

  if (disposeSources) {
    for (const srcGeo of seen) srcGeo.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  // Inject crisp per-triangle box UVs so PBR roughness + bump maps render cleanly across every crew character
  ensureBoxUvs(out, 2.8);
  out.computeBoundingSphere();
  return out;
}

function createVjTelemetryAtlasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#060c14';
  ctx.fillRect(0, 0, 1024, 256);

  for (let p = 0; p < 2; p++) {
    const ox = p * 512;
    ctx.strokeStyle = 'rgba(56, 232, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 24; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(ox + x, 12);
      ctx.lineTo(ox + x, 244);
      ctx.stroke();
    }
    for (let y = 24; y < 256; y += 28) {
      ctx.beginPath();
      ctx.moveTo(ox + 12, y);
      ctx.lineTo(ox + 500, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#12283d';
    ctx.fillRect(ox + 10, 10, 492, 24);
    ctx.fillStyle = '#3cf6ff';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(
      p === 0
        ? 'RANDOM.JO // DMX-512 SHOW CONTROL  130.0 BPM'
        : 'AUDIO SPECTRUM // PYRO & LASER SYNC [ARMED]',
      ox + 18,
      27
    );
    if (p === 0) {
      for (let i = 0; i < 16; i++) {
        const bh = 42 + Math.abs(Math.sin(i * 0.72 + 0.5)) * 124;
        const grad = ctx.createLinearGradient(0, 232 - bh, 0, 232);
        grad.addColorStop(0, i % 4 === 0 ? '#ffc95c' : '#40fbff');
        grad.addColorStop(1, '#0e4c66');
        ctx.fillStyle = grad;
        ctx.fillRect(ox + 22 + i * 30, 232 - bh, 18, bh);
        ctx.fillStyle = '#e8ffff';
        ctx.fillRect(ox + 21 + i * 30, 228 - bh, 20, 4);
      }
    } else {
      for (const [color, baseY, freq, amp] of [
        ['#38f6ff', 96, 0.35, 22],
        ['#ffbe55', 186, 0.28, 18]
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let x = 20; x < 330; x += 4) {
          const y = baseY + Math.sin(x * freq) * (amp + Math.sin(x * 0.09) * 13);
          x === 20 ? ctx.moveTo(ox + x, y) : ctx.lineTo(ox + x, y);
        }
        ctx.stroke();
      }
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          ctx.fillStyle =
            (r + c * 2) % 3 === 0 ? (r === 0 ? '#ff3a5e' : '#32f4ff') : '#152434';
          ctx.fillRect(ox + 352 + c * 36, 56 + r * 42, 28, 32);
        }
      }
    }
    ctx.strokeStyle = '#2ad8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 4, 4, 504, 248);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createUvSlicedPlane(w: number, h: number, u0: number, u1: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, uv.getX(i) < 0.5 ? u0 : u1);
  }
  uv.needsUpdate = true;
  return geo;
}

function findCrewTemplate(
  scene: THREE.Object3D,
  exact: string,
  aliases: readonly string[]
): THREE.Object3D | null {
  const direct = scene.getObjectByName(exact);
  if (direct) return direct;
  const targets = [exact.toLowerCase(), ...aliases];
  let best: THREE.Object3D | null = null;
  scene.traverse((obj) => {
    if (!best && targets.some((t) => obj.name.toLowerCase().includes(t))) best = obj;
  });
  return best;
}

function classifyCrewMaterial(
  mat: THREE.Material | undefined
): { bucket: CrewBucketKey; col: THREE.Color } {
  const col = new THREE.Color(0x9aa4b4);
  if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
    col.copy(mat.color);
    const n = mat.name.toLowerCase();
    const emLum = mat.emissive.r * 0.2126 + mat.emissive.g * 0.7152 + mat.emissive.b * 0.0722;

    if (n.includes('skin')) {
      return { bucket: 'skin', col };
    }
    if (n.includes('red') && (n.includes('glow') || emLum > 0.15)) {
      return { bucket: 'recRed', col: new THREE.Color(0xff2842) };
    }
    if (n.includes('glow') || n.includes('neon') || n.includes('cyan') || emLum * mat.emissiveIntensity > 0.35) {
      if (emLum > 0.05) {
        col.copy(mat.emissive).lerp(mat.color, 0.35);
      }
      return { bucket: 'visorGlow', col };
    }
    if (n.includes('chrome') || n.includes('metal') || mat.metalness >= 0.65) {
      return { bucket: 'metal', col };
    }
    return { bucket: 'fabric', col };
  }
  if (mat instanceof THREE.MeshBasicMaterial) {
    col.copy(mat.color);
    return { bucket: 'visorGlow', col };
  }
  return { bucket: 'fabric', col };
}

/**
 * Splits a dark-obsidian range on `HypeMC_ArmR` or `Videographer_ArmR` into:
 *   - hoodie/jacket sleeve (centroid z <= 0.34 -> fabric)
 *   - anodized brushed aluminum wireless mic handle or 3-axis cinema gimbal + glossy prime lens (z > 0.34 -> metal)
 */
function splitArmPropTriangles(
  geo: THREE.BufferGeometry,
  start: number,
  count: number,
  baseCol: THREE.Color,
  isVideographer: boolean,
  zOffsetToModel: number,
  invScale: number,
  fabricParts: ColoredPart[],
  metalParts: ColoredPart[],
  tempGeos: THREE.BufferGeometry[]
): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const end = Math.min(pos.count, start + count);

  const fabPos: number[] = [];
  const fabNorm: number[] = [];
  const metPos: number[] = [];
  const metNorm: number[] = [];
  const lensPos: number[] = [];
  const lensNorm: number[] = [];

  const propMinZ = isVideographer ? 0.36 : 0.32;

  for (let i = start; i + 2 < end; i += 3) {
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const origZ = cz * invScale + zOffsetToModel;
    const isProp = origZ > propMinZ;
    const isPrimeLens = isVideographer && origZ > 0.47;
    const targetPos = isPrimeLens ? lensPos : isProp ? metPos : fabPos;
    const targetNorm = isPrimeLens ? lensNorm : isProp ? metNorm : fabNorm;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      targetPos.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      targetNorm.push(norm.getX(idx), norm.getY(idx), norm.getZ(idx));
    }
  }

  const pushSlice = (pArr: number[], nArr: number[], col: THREE.Color, dest: ColoredPart[]) => {
    if (pArr.length === 0) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nArr, 3));
    tempGeos.push(g);
    dest.push({ geo: g, col });
  };

  pushSlice(fabPos, fabNorm, baseCol, fabricParts);
  // Rich dark anodized gunmetal for gimbal body / mic shaft
  pushSlice(metPos, metNorm, new THREE.Color(0x283244), metalParts);
  // Deep sapphire multi-coated cinema prime lens glass
  pushSlice(lensPos, lensNorm, new THREE.Color(0x1b3c60), metalParts);
}

/**
 * Extracts normalized, grounded (y = 0.000) AAA PBR geometry buckets from a Blender crew GLB template.
 */
function extractGlbCrewBuckets(
  template: THREE.Object3D,
  opts?: { compactTwoBucket?: boolean }
): CrewBucketGeos {
  template.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(template);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = size.y > 0.25 && (size.y < 1.1 || size.y > 2.6) ? 1.82 / size.y : 1.0;
  const normMat = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z));

  const parts: Record<CrewBucketKey, ColoredPart[]> = {
    skin: [],
    fabric: [],
    metal: [],
    visorGlow: [],
    recRed: []
  };
  const tempGeos: THREE.BufferGeometry[] = [];
  const compact = opts?.compactTwoBucket === true;

  template.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry.getAttribute('position')?.count) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nonIdx = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    if (!nonIdx.getAttribute('normal')) nonIdx.computeVertexNormals();
    nonIdx.applyMatrix4(new THREE.Matrix4().multiplyMatrices(normMat, obj.matrixWorld));
    tempGeos.push(nonIdx);

    const meshNameLower = obj.name.toLowerCase();
    const isArmRPropMesh =
      !compact &&
      meshNameLower.includes('armr') &&
      (meshNameLower.includes('videographer') || meshNameLower.includes('hypemc'));
    const isVideographerArm = meshNameLower.includes('videographer');

    const routeSlice = (mat: THREE.Material | undefined, start: number, count: number) => {
      const { bucket, col } = classifyCrewMaterial(mat);
      if (compact) {
        (bucket === 'skin' ? parts.skin : parts.fabric).push({
          geo: nonIdx,
          col,
          start,
          count
        });
        return;
      }
      if (isArmRPropMesh && bucket === 'fabric' && (mat?.name.toLowerCase().includes('obsidian') ?? false)) {
        splitArmPropTriangles(
          nonIdx,
          start,
          count,
          col,
          isVideographerArm,
          center.z,
          1 / scale,
          parts.fabric,
          parts.metal,
          tempGeos
        );
        return;
      }
      parts[bucket].push({ geo: nonIdx, col, start, count });
    };

    const totalVerts = nonIdx.getAttribute('position').count;
    if (Array.isArray(obj.material) && obj.geometry.groups.length > 0) {
      for (const grp of obj.geometry.groups) {
        const count = Number.isFinite(grp.count) ? grp.count : totalVerts - grp.start;
        routeSlice(mats[grp.materialIndex ?? 0], grp.start, count);
      }
    } else {
      routeSlice(mats[0], 0, totalVerts);
    }
  });

  const out: CrewBucketGeos = {
    skin: parts.skin.length > 0 ? mergeColoredParts(parts.skin, false) : null,
    fabric: parts.fabric.length > 0 ? mergeColoredParts(parts.fabric, false) : null,
    metal: parts.metal.length > 0 ? mergeColoredParts(parts.metal, false) : null,
    visorGlow: parts.visorGlow.length > 0 ? mergeColoredParts(parts.visorGlow, false) : null,
    recRed: parts.recRed.length > 0 ? mergeColoredParts(parts.recRed, false) : null,
    recAnchorY: Math.max(1.15, size.y * scale * 0.66)
  };

  for (const g of tempGeos) g.dispose();
  return out;
}

/** Builds a grounded multi-material AAA PBR crew rig from extracted GLB buckets. */
function buildSingleCrewRig(
  name: string,
  buckets: CrewBucketGeos,
  mats: CrewMaterials,
  skipReflection = false
): CrewRig {
  const root = new THREE.Group();
  root.name = name;

  const attach = (geo: THREE.BufferGeometry | null, mat: THREE.Material, skipRefl: boolean) => {
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, mat);
    if (skipRefl) setReflectorVisibility(mesh, false);
    root.add(mesh);
  };

  attach(buckets.skin, mats.skin, skipReflection);
  attach(buckets.fabric, mats.fabric, skipReflection);
  attach(buckets.metal, mats.metal, skipReflection);
  attach(buckets.visorGlow, mats.visorGlow, true);
  attach(buckets.recRed, mats.recRed, true);

  return {
    root,
    baseScaleY: 1.0,
    armsPivot: null,
    recAnchorY: buckets.recAnchorY,
    hasBakedRecLed: buckets.recRed !== null
  };
}

/** Builds a shared InstancedMesh AAA PBR batch (4 DCs total for 2-3 independent crew members!). */
function buildInstancedCrewBatch(
  name: string,
  buckets: CrewBucketGeos,
  mats: CrewMaterials,
  count: number,
  colors: { fabric?: readonly number[]; glow?: readonly number[] },
  parent: THREE.Object3D
): InstancedCrewBatch {
  const meshes: { key: CrewBucketKey; mesh: THREE.InstancedMesh }[] = [];
  const entries: [CrewBucketKey, THREE.BufferGeometry | null, THREE.Material, boolean][] = [
    ['skin', buckets.skin, mats.skin, false],
    ['fabric', buckets.fabric, mats.fabric, false],
    ['metal', buckets.metal, mats.metal, false],
    ['visorGlow', buckets.visorGlow, mats.visorGlow, true]
  ];

  const tmpColor = new THREE.Color();
  for (const [key, geo, mat, skipRefl] of entries) {
    if (!geo) continue;
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.name = `${name}_${key}`;
    // Prevent single-instance local bounding sphere from culling far left/right stage slots
    inst.frustumCulled = false;
    if (skipRefl) setReflectorVisibility(inst, false);

    if (key === 'fabric' && colors.fabric) {
      for (let i = 0; i < count; i++) {
        inst.setColorAt(i, tmpColor.setHex(colors.fabric[i] ?? 0xffffff));
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    } else if (key === 'visorGlow' && colors.glow) {
      for (let i = 0; i < count; i++) {
        inst.setColorAt(i, tmpColor.setHex(colors.glow[i] ?? 0x30f8ff));
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }

    parent.add(inst);
    meshes.push({ key, mesh: inst });
  }

  const dummy = new THREE.Object3D();
  const setTransform = (
    index: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    ry: number,
    rz: number,
    sy: number
  ) => {
    dummy.position.set(px, py, pz);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(1, sy, 1);
    dummy.updateMatrix();
    for (const item of meshes) {
      item.mesh.setMatrixAt(index, dummy.matrix);
    }
  };

  const commit = () => {
    for (const item of meshes) {
      item.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  return { meshes, setTransform, commit };
}

/** Compact 2-DC procedural fallback character when stage_crew_kit.glb is unavailable. */
function createFallbackCrewRig(
  name: string,
  spec: FallbackSpec,
  charMat: THREE.Material,
  skipRefl = false
): CrewRig {
  const root = new THREE.Group();
  root.name = `Fallback_${name}`;
  const hScale = spec.heightScale ?? 1.0;
  root.scale.setScalar(hScale);

  const [cSkin, cTop, cPants, cAccent, cHair, cDark, cShoe] = [
    spec.skinHex,
    spec.topHex,
    spec.pantsHex,
    spec.accentHex,
    spec.hairHex,
    0x11151e,
    0xe6edf6
  ].map((h) => new THREE.Color(h));

  const body: ColoredPart[] = [
    {
      geo: new THREE.CylinderGeometry(0.19, 0.2, 0.18, 10)
        .scale(1.12, 1, 0.74)
        .translate(0, 0.86, 0),
      col: cPants
    },
    {
      geo: new THREE.CylinderGeometry(0.22, 0.19, 0.52, 10)
        .scale(1.12, 1, 0.74)
        .translate(0, 1.2, 0),
      col: cTop
    },
    { geo: new THREE.BoxGeometry(0.18, 0.05, 0.03).translate(0, 1.3, 0.165), col: cAccent },
    { geo: new THREE.CylinderGeometry(0.05, 0.055, 0.11, 8).translate(0, 1.5, 0), col: cSkin },
    {
      geo: new THREE.SphereGeometry(0.148, 12, 9)
        .scale(1, 1.06, 0.98)
        .translate(0, 1.67, 0.01),
      col: cSkin
    },
    {
      geo: new THREE.IcosahedronGeometry(0.16, 1)
        .scale(1.04, 0.9, 1.04)
        .translate(0, 1.72, -0.015),
      col: cHair
    }
  ];
  for (const s of [-1, 1]) {
    body.push(
      {
        geo: new THREE.CylinderGeometry(0.088, 0.082, 0.78, 8).translate(s * 0.105, 0.44, 0),
        col: cPants
      },
      {
        geo: new THREE.BoxGeometry(0.125, 0.06, 0.23).translate(s * 0.105, 0.03, 0.04),
        col: cShoe
      },
      {
        geo: new THREE.BoxGeometry(0.042, 0.02, 0.014).translate(s * 0.048, 1.67, 0.148),
        col: cDark
      }
    );
  }
  root.add(new THREE.Mesh(mergeColoredParts(body), charMat));

  const armsPivot = new THREE.Group();
  armsPivot.position.set(0, 1.38, 0);
  const arms: ColoredPart[] = [];
  for (const s of [-1, 1]) {
    const raise = spec.armsRaised
      ? -1.45
      : spec.prop === 'gimbal'
        ? -0.95
        : s > 0 && spec.prop === 'mic'
          ? -1.15
          : -0.45;
    const m = new THREE.Matrix4()
      .makeTranslation(s * 0.25, 0, 0)
      .multiply(new THREE.Matrix4().makeRotationX(raise));
    arms.push(
      {
        geo: new THREE.CylinderGeometry(0.052, 0.044, 0.44, 8)
          .translate(0, -0.22, 0)
          .applyMatrix4(m),
        col: cTop
      },
      {
        geo: new THREE.SphereGeometry(0.048, 7, 5).translate(0, -0.45, 0).applyMatrix4(m),
        col: cSkin
      }
    );
  }
  if (spec.prop === 'mic') {
    arms.push(
      { geo: new THREE.CylinderGeometry(0.016, 0.014, 0.18, 7).translate(0.24, -0.2, 0.36), col: cDark },
      { geo: new THREE.SphereGeometry(0.032, 7, 5).translate(0.24, -0.1, 0.38), col: cAccent }
    );
  } else if (spec.prop === 'gimbal') {
    arms.push(
      { geo: new THREE.TorusGeometry(0.16, 0.016, 6, 14).translate(0, -0.22, 0.44), col: cDark },
      { geo: new THREE.BoxGeometry(0.15, 0.12, 0.2).translate(0, -0.22, 0.44), col: cDark }
    );
  } else if (spec.prop === 'radio') {
    arms.push({
      geo: new THREE.BoxGeometry(0.055, 0.14, 0.04).translate(-0.24, -0.34, 0.22),
      col: cDark
    });
  }
  armsPivot.add(new THREE.Mesh(mergeColoredParts(arms), charMat));
  root.add(armsPivot);
  if (skipRefl) setReflectorVisibility(root, false);
  return {
    root,
    baseScaleY: hScale,
    armsPivot,
    recAnchorY: 1.24 * hScale,
    hasBakedRecLed: false
  };
}

/**
 * Builds Stage Left & Stage Right touring roadcases, sub-bass stacks, cable ramps
 * and Stage Right dual-screen VJ DMX console upgraded with pebble-grain Tolex &
 * brushed aluminum `MeshPhysicalMaterial` (strictly 5 merged draw calls!).
 */
function buildStaticWingHardware(): THREE.Group {
  const tolexMaps = getFlightCaseTolexMaps();
  const metalMaps = getBrushedHeadphoneMaps();

  const caseMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1118,
    metalness: 0.16,
    roughness: 0.78,
    roughnessMap: tolexMaps.roughnessMap,
    bumpMap: tolexMaps.bumpMap,
    bumpScale: 0.0085,
    sheen: 0.18,
    sheenRoughness: 0.74,
    sheenColor: new THREE.Color(0x4b5c78),
    envMapIntensity: 0.9
  });
  const alumMat = new THREE.MeshPhysicalMaterial({
    color: 0x7688a0,
    metalness: 0.88,
    roughness: 0.25,
    roughnessMap: metalMaps.metalRoughnessMap,
    bumpMap: metalMaps.metalBumpMap,
    bumpScale: 0.004,
    clearcoat: 0.2,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.38
  });
  const grilleMat = new THREE.MeshPhysicalMaterial({
    map: createSpeakerGrilleTexture(),
    color: 0xb2c0d4,
    metalness: 0.62,
    roughness: 0.46,
    bumpMap: tolexMaps.grilleBumpMap,
    bumpScale: 0.007,
    envMapIntensity: 1.15
  });
  const cyanLedMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x36f8ff).multiplyScalar(1.5)
  });
  const vjAtlasMat = new THREE.MeshBasicMaterial({ map: createVjTelemetryAtlasTexture() });

  const raw = new THREE.Group();
  raw.name = 'WingTouringHardware';

  const put = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    skip = false
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (skip) setReflectorVisibility(mesh, false);
    parent.add(mesh);
    return mesh;
  };

  // Unified reflection flags per material keep WingTouringHardware to strictly 5 merged DCs!
  const addCase = (
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    ry: number,
    w: number,
    h: number,
    d: number
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    put(g, new THREE.BoxGeometry(w, h, d), caseMat, 0, 0.08 + h * 0.5, 0);
    for (const sy of [0.095, 0.08 + h - 0.015, 0.08 + h * 0.72]) {
      put(g, new THREE.BoxGeometry(w + 0.014, 0.026, d + 0.014), alumMat, 0, sy, 0);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        put(
          g,
          new THREE.BoxGeometry(0.032, h + 0.01, 0.032),
          alumMat,
          sx * (w * 0.5 - 0.004),
          0.08 + h * 0.5,
          sz * (d * 0.5 - 0.004)
        );
        put(
          g,
          new THREE.CylinderGeometry(0.04, 0.04, 0.035, 8).rotateZ(Math.PI * 0.5),
          caseMat,
          sx * (w * 0.5 - 0.11),
          0.04,
          sz * (d * 0.5 - 0.11)
        );
      }
    }
    parent.add(g);
  };

  const addSubs = (x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const cx = (c - 0.5) * 1.22;
        const cy = 0.38 + r * 0.79;
        put(g, new THREE.BoxGeometry(1.18, 0.76, 0.96), caseMat, cx, cy, 0);
        put(g, new THREE.BoxGeometry(1.08, 0.66, 0.02), grilleMat, cx, cy, 0.488);
        put(g, new THREE.BoxGeometry(1.2, 0.035, 0.04), alumMat, cx, cy + 0.365, 0.44);
      }
    }
    raw.add(g);
  };

  const addRamp = (x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    put(g, new THREE.BoxGeometry(3.2, 0.055, 0.42), caseMat, 0, 0.028, 0);
    put(g, new THREE.BoxGeometry(3.12, 0.018, 0.22), alumMat, 0, 0.062, 0);
    raw.add(g);
  };

  // Stage Left touring stacks, roadcases & cable ramp
  addCase(raw, -16.8, 0, -1.55, 0.34, 1.35, 0.88, 0.78);
  addCase(raw, -18.1, 0, -0.85, 0.22, 0.95, 0.62, 0.68);
  addCase(raw, -16.85, 0.96, -1.55, 0.4, 0.76, 0.44, 0.56);
  addSubs(-19.5, -2.05, 0.34);
  addRamp(-13.6, -2.1, 0.08);

  // Stage Right dual-screen VJ console, roadcase, sub-bass stacks & cable ramp
  const vjDesk = new THREE.Group();
  vjDesk.position.set(16.4, 0, -1.55);
  vjDesk.rotation.y = -0.26;
  addCase(vjDesk, 0, 0, 0, 0, 1.78, 0.94, 0.82);
  put(vjDesk, new THREE.BoxGeometry(1.12, 0.08, 0.42), caseMat, 0, 1.06, -0.14).rotation.x = -0.14;
  for (let f = 0; f < 6; f++) {
    put(
      vjDesk,
      new THREE.BoxGeometry(0.036, 0.016, 0.16),
      cyanLedMat,
      -0.36 + f * 0.144,
      1.11,
      -0.14,
      true
    );
  }

  for (let m = 0; m < 2; m++) {
    const side = m === 0 ? -1 : 1;
    const mon = new THREE.Group();
    mon.position.set(side * 0.44, 1.32, 0.18);
    mon.rotation.set(0.16, side * 0.16, 0);
    put(mon, new THREE.BoxGeometry(0.76, 0.44, 0.045), caseMat, 0, 0, 0);
    put(
      mon,
      createUvSlicedPlane(0.7, 0.38, m * 0.5, m * 0.5 + 0.5),
      vjAtlasMat,
      0,
      0,
      -0.025,
      true
    ).rotation.y = Math.PI;
    put(
      mon,
      createUvSlicedPlane(0.7, 0.38, (1 - m) * 0.5, (1 - m) * 0.5 + 0.5),
      vjAtlasMat,
      0,
      0,
      0.025,
      true
    );
    put(mon, new THREE.CylinderGeometry(0.025, 0.032, 0.32, 8), alumMat, 0, -0.22, 0);
    vjDesk.add(mon);
  }
  raw.add(vjDesk);
  addCase(raw, 18.1, 0, -0.9, -0.22, 1.02, 0.72, 0.7);
  addSubs(19.5, -2.05, -0.34);
  addRamp(13.6, -2.1, -0.08);

  return mergeStaticMeshGroup(raw);
}

export function createStageCrew(): StageCrewController {
  const group = new THREE.Group();
  group.name = 'StageCrewGroup';

  const skinMaps = getSkinPbrMaps();
  const cottonMaps = getCottonJerseyMaps();
  const ripstopMaps = getRipstopCargoMaps();
  const headphoneMaps = getBrushedHeadphoneMaps();

  const crewMats: CrewMaterials = {
    // Natural diverse warm subsurface-sheen skin (zero muddy dark grey under Midnight Night!)
    skin: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.5,
      metalness: 0.0,
      roughnessMap: skinMaps.roughnessMap,
      bumpMap: skinMaps.bumpMap,
      bumpScale: 0.0036,
      sheen: 0.36,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0xffbfa4),
      emissive: new THREE.Color(0x281811),
      emissiveIntensity: 0.14,
      envMapIntensity: 0.85
    }),
    // Heavyweight streetwear cotton jersey + ripstop nylon bomber/cargo weave
    fabric: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
      metalness: 0.04,
      map: cottonMaps.map ?? null,
      roughnessMap: ripstopMaps.roughnessMap,
      bumpMap: ripstopMaps.bumpMap,
      bumpScale: 0.0055,
      sheen: 0.26,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color(0xb8cae2),
      envMapIntensity: 0.78
    }),
    // Glossy clearcoat 1.0 chrome festival shades, anodized brushed aluminum mic & 3-axis cinema gimbal + coated prime lens
    metal: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.88,
      roughness: 0.2,
      roughnessMap: headphoneMaps.metalRoughnessMap,
      bumpMap: headphoneMaps.metalBumpMap,
      bumpScale: 0.0032,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 0.55,
      iridescenceIOR: 1.36,
      envMapIntensity: 1.55
    }),
    // Iridescent clearcoat 1.0 neon cyber-visors, LED wristbands & wireless mic status ring
    visorGlow: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0x18b4d8),
      emissiveIntensity: 0.92,
      metalness: 0.24,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.88,
      iridescenceIOR: 1.38,
      envMapIntensity: 1.6
    }),
    recRed: new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff1e38).multiplyScalar(2.1)
    })
  };

  group.add(buildStaticWingHardware());

  const leftPerfFill = new THREE.PointLight(0x4aeaff, 2.1, 15.0, 1.65);
  leftPerfFill.position.set(-8.8, 3.2, 1.9);
  const rightPerfFill = new THREE.PointLight(0xffcf88, 2.0, 15.0, 1.65);
  rightPerfFill.position.set(8.8, 3.2, 1.9);
  const leftWingFill = new THREE.PointLight(0x52d6ff, 1.4, 11.0, 1.7);
  leftWingFill.position.set(-16.8, 2.8, 0.25);
  const rightVjGlow = new THREE.PointLight(0x40f0ff, 1.75, 9.5, 1.75);
  rightVjGlow.position.set(16.4, 2.05, -1.25);
  group.add(leftPerfFill, rightPerfFill, leftWingFill, rightVjGlow);

  const crewContainer = new THREE.Group();
  crewContainer.name = 'StageCrewCast';
  group.add(crewContainer);

  let mcRig: CrewRig | null = null;
  let videoRig: CrewRig | null = null;
  let vjTechRig: CrewRig | null = null;
  let stageMgrRig: CrewRig | null = null;
  let fallbackDancerRigs: { rig: CrewRig; slot: DancerSlot }[] = [];

  // Instanced AAA PBR dancer batches (strictly 24 DCs total across entire StageCrew!)
  let dancerABatch: InstancedCrewBatch | null = null;
  let dancerBBatch: InstancedCrewBatch | null = null;
  let vjTechUsesDancerBBatch = false;

  const dancerASlots = DANCER_SLOTS.filter((s) => s.role === 'dancerA');
  const dancerBSlots = DANCER_SLOTS.filter((s) => s.role === 'dancerB');

  const mountCast = (
    templates: Partial<Record<'mc' | 'dancerA' | 'dancerB' | 'videographer', THREE.Object3D>>
  ) => {
    // 1. Hype MC (Stage Left foreground, 4 DCs)
    if (templates.mc) {
      mcRig = buildSingleCrewRig(
        'Crew_HypeMC_Inst',
        extractGlbCrewBuckets(templates.mc),
        crewMats
      );
    } else {
      mcRig = createFallbackCrewRig(
        'Crew_HypeMC_Inst',
        {
          skinHex: 0xc59572,
          topHex: 0x151c2a,
          pantsHex: 0x1b212d,
          accentHex: 0x2cf6ff,
          hairHex: 0x141720,
          heightScale: 1.03,
          prop: 'mic'
        },
        crewMats.fabric
      );
    }
    mcRig.root.position.set(-5.6, 0, 0.6);
    mcRig.root.rotation.y = 0.32;
    crewContainer.add(mcRig.root);

    // 2. DancerA x 2 (Instanced AAA PBR: 4 DCs total for both outer dancers!)
    if (templates.dancerA) {
      dancerABatch = buildInstancedCrewBatch(
        'Crew_DancerA_Batch',
        extractGlbCrewBuckets(templates.dancerA),
        crewMats,
        dancerASlots.length,
        {
          fabric: dancerASlots.map((s) => s.fabricTintHex),
          glow: dancerASlots.map((s) => s.glowTintHex)
        },
        crewContainer
      );
      dancerASlots.forEach((slot, i) => {
        dancerABatch!.setTransform(i, slot.x, 0, slot.z, 0, slot.yaw, 0, 1);
      });
      dancerABatch.commit();
    } else {
      for (let i = 0; i < dancerASlots.length; i++) {
        const slot = dancerASlots[i];
        const rig = createFallbackCrewRig(`Crew_DancerA_${i}`, slot.fallback, crewMats.fabric);
        rig.root.position.set(slot.x, 0, slot.z);
        rig.root.rotation.y = slot.yaw;
        crewContainer.add(rig.root);
        fallbackDancerRigs.push({ rig, slot });
      }
    }

    // 3. DancerB x 2 + Stage Right VJ Tech (Instanced AAA PBR count=3: 4 DCs total for all 3!)
    if (templates.dancerB) {
      vjTechUsesDancerBBatch = true;
      dancerBBatch = buildInstancedCrewBatch(
        'Crew_DancerB_Batch',
        extractGlbCrewBuckets(templates.dancerB),
        crewMats,
        dancerBSlots.length + 1,
        {
          fabric: [...dancerBSlots.map((s) => s.fabricTintHex), 0x8c96a6],
          glow: [...dancerBSlots.map((s) => s.glowTintHex), 0x30f2ff]
        },
        crewContainer
      );
      dancerBSlots.forEach((slot, i) => {
        dancerBBatch!.setTransform(i, slot.x, 0, slot.z, 0, slot.yaw, 0, 1);
      });
      dancerBBatch.setTransform(dancerBSlots.length, 16.6, 0, -2.38, 0, -0.26, 0, 1);
      dancerBBatch.commit();
    } else {
      for (let i = 0; i < dancerBSlots.length; i++) {
        const slot = dancerBSlots[i];
        const rig = createFallbackCrewRig(`Crew_DancerB_${i}`, slot.fallback, crewMats.fabric);
        rig.root.position.set(slot.x, 0, slot.z);
        rig.root.rotation.y = slot.yaw;
        crewContainer.add(rig.root);
        fallbackDancerRigs.push({ rig, slot });
      }
      vjTechRig = createFallbackCrewRig(
        'Crew_VjTech_Inst',
        {
          skinHex: 0xdfc0a8,
          topHex: 0x141a24,
          pantsHex: 0x121620,
          accentHex: 0x30f2ff,
          hairHex: 0x32261e
        },
        crewMats.fabric,
        true
      );
      vjTechRig.root.position.set(16.6, 0, -2.38);
      vjTechRig.root.rotation.y = -0.26;
      crewContainer.add(vjTechRig.root);
    }

    // 4. Videographer with 3-axis brushed cinema gimbal + coated prime lens + blinking REC LED (5 DCs)
    if (templates.videographer) {
      videoRig = buildSingleCrewRig(
        'Crew_Videographer_Inst',
        extractGlbCrewBuckets(templates.videographer),
        crewMats
      );
    } else {
      videoRig = createFallbackCrewRig(
        'Crew_Videographer_Inst',
        {
          skinHex: 0xd4aa8e,
          topHex: 0x11151e,
          pantsHex: 0x141922,
          accentHex: 0x24a8c4,
          hairHex: 0x221b18,
          prop: 'gimbal'
        },
        crewMats.fabric
      );
    }
    videoRig.root.position.set(5.25, 0, 0.92);
    if (!videoRig.hasBakedRecLed) {
      const recTally = new THREE.Mesh(new THREE.SphereGeometry(0.022, 7, 5), crewMats.recRed);
      recTally.position.set(0.08, videoRig.recAnchorY, 0.42);
      setReflectorVisibility(recTally, false);
      videoRig.root.add(recTally);
    }
    crewContainer.add(videoRig.root);

    // 5. Stage Manager (Stage Left wing, compact 2-DC Skin + Fabric AAA PBR, skipReflection)
    const stageMgrTpl = templates.videographer ?? templates.mc;
    if (stageMgrTpl) {
      stageMgrRig = buildSingleCrewRig(
        'Crew_StageMgr_Inst',
        extractGlbCrewBuckets(stageMgrTpl, { compactTwoBucket: true }),
        crewMats,
        true
      );
    } else {
      stageMgrRig = createFallbackCrewRig(
        'Crew_StageMgr_Inst',
        {
          skinHex: 0x9b6d52,
          topHex: 0x141922,
          pantsHex: 0x181d28,
          accentHex: 0xffbf58,
          hairHex: 0x8e98a6,
          prop: 'radio'
        },
        crewMats.fabric,
        true
      );
    }
    stageMgrRig.root.position.set(-15.85, 0, -1.15);
    stageMgrRig.root.rotation.y = 0.62;
    crewContainer.add(stageMgrRig.root);
  };

  const ready = new Promise<void>((resolve) => {
    new GLTFLoader().load(
      ASSETS.models.stageCrewKit,
      (gltf) => {
        const s = gltf.scene;
        mountCast({
          mc: findCrewTemplate(s, 'Crew_HypeMC', ['hypemc', 'mc']) ?? undefined,
          dancerA: findCrewTemplate(s, 'Crew_DancerA', ['dancera', 'dancer_a']) ?? undefined,
          dancerB: findCrewTemplate(s, 'Crew_DancerB', ['dancerb', 'dancer_b']) ?? undefined,
          videographer:
            findCrewTemplate(s, 'Crew_Videographer', ['videographer', 'camera', 'gimbal']) ??
            undefined
        });
        resolve();
      },
      undefined,
      () => {
        mountCast({});
        resolve();
      }
    );
  });

  const update = (time: number, audio?: AudioFrameState) => {
    const kick = audio ? audio.kick : 0.28;
    const mid = audio ? audio.mid : 0.3;
    const kickHit = audio ? audio.kickHit : 0.0;
    const beatPhase = audio ? audio.bpmPhase : time * ((130 / 60) * Math.PI * 2);
    const bounce = Math.max(0, Math.sin(beatPhase));
    const halfBeat = beatPhase * 0.5;

    if (mcRig) {
      mcRig.root.position.set(
        -5.6 + Math.sin(time * 0.85) * 0.38,
        0,
        0.6 + Math.cos(time * 0.85) * 0.14
      );
      mcRig.root.rotation.set(
        0.04 + bounce * 0.055,
        0.32 + Math.sin(time * 0.68) * 0.26,
        Math.sin(halfBeat) * 0.065
      );
      mcRig.root.scale.y = mcRig.baseScaleY * (1.0 + bounce * (0.032 + kick * 0.028));
      if (mcRig.armsPivot) {
        mcRig.armsPivot.rotation.x =
          -0.35 + Math.sin(beatPhase) * (0.34 + kick * 0.3) - kickHit * 0.26;
      }
    }

    const computeDancerPose = (slot: DancerSlot) => {
      const p = beatPhase + slot.phase;
      const b = Math.max(0, Math.sin(p));
      const hb = p * 0.5;
      const groove = Math.sin(hb) * slot.side;
      return {
        x: slot.x + Math.sin(hb * 0.5) * 0.24 * slot.side,
        z: slot.z,
        rx: 0.03 + b * 0.05,
        ry: slot.yaw + Math.cos(hb) * 0.16 * slot.side,
        rz: groove * (0.075 + mid * 0.04),
        sy: 1.0 + b * (0.038 + kick * 0.032),
        b,
        hb,
        groove
      };
    };

    if (dancerABatch) {
      for (let i = 0; i < dancerASlots.length; i++) {
        const pose = computeDancerPose(dancerASlots[i]);
        dancerABatch.setTransform(i, pose.x, 0, pose.z, pose.rx, pose.ry, pose.rz, pose.sy);
      }
      dancerABatch.commit();
    }

    if (dancerBBatch) {
      for (let i = 0; i < dancerBSlots.length; i++) {
        const pose = computeDancerPose(dancerBSlots[i]);
        dancerBBatch.setTransform(i, pose.x, 0, pose.z, pose.rx, pose.ry, pose.rz, pose.sy);
      }
      if (vjTechUsesDancerBBatch) {
        dancerBBatch.setTransform(
          dancerBSlots.length,
          16.6,
          0,
          -2.38,
          0,
          -0.26 + Math.sin(time * 0.9) * 0.14,
          0,
          1.0 + bounce * 0.018
        );
      }
      dancerBBatch.commit();
    }

    if (fallbackDancerRigs.length > 0) {
      const dropLift = THREE.MathUtils.smoothstep(kick, 0.55, 0.85);
      for (const { rig, slot } of fallbackDancerRigs) {
        const pose = computeDancerPose(slot);
        rig.root.position.x = pose.x;
        rig.root.rotation.set(pose.rx, pose.ry, pose.rz);
        rig.root.scale.y = rig.baseScaleY * pose.sy;
        if (rig.armsPivot) {
          rig.armsPivot.rotation.x = THREE.MathUtils.lerp(
            Math.sin(pose.hb) * 0.55,
            -0.75 + pose.b * 0.25,
            dropLift
          );
          rig.armsPivot.rotation.z = pose.groove * 0.14;
        }
      }
    }

    if (videoRig) {
      const arc = Math.sin(time * 0.42);
      const vx = 5.25 + arc * 1.35;
      const vz = 0.92 + Math.cos(time * 0.42) * 0.34 - arc * arc * 0.2;
      videoRig.root.position.set(vx, 0, vz);
      const targetZ = THREE.MathUtils.lerp(
        -2.5,
        9.5,
        THREE.MathUtils.smoothstep(Math.sin(time * 0.26), 0.35, 0.85)
      );
      videoRig.root.rotation.set(
        0.08 + Math.sin(time * 0.8) * 0.025,
        Math.atan2(-vx, targetZ - vz),
        0
      );
      videoRig.root.scale.y =
        videoRig.baseScaleY * (0.98 + Math.max(0, Math.sin(time * 1.6)) * 0.018);
      crewMats.recRed.color
        .setHex(0xff1e38)
        .multiplyScalar(Math.sin(time * 7.5) > -0.35 ? 2.2 : 0.35);
    }

    if (vjTechRig) {
      vjTechRig.root.scale.y = vjTechRig.baseScaleY * (1.0 + bounce * 0.018);
      vjTechRig.root.rotation.y = -0.26 + Math.sin(time * 0.9) * 0.14;
    }
    if (stageMgrRig) {
      stageMgrRig.root.scale.y = stageMgrRig.baseScaleY * (1.0 + bounce * 0.014);
      stageMgrRig.root.rotation.y = 0.62 + Math.sin(time * 0.55) * 0.2;
    }

    leftPerfFill.intensity = 1.95 + kick * 0.8;
    rightPerfFill.intensity = 1.85 + kick * 0.75 + Math.sin(beatPhase * 0.25) * 0.14;
    rightVjGlow.intensity = 1.65 + mid * 0.45;
  };

  return { group, ready, update };
}
