import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { STAGE_BOUNDS } from '../config/constants';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState, AvatarStyleConfig, DjOutfit, EpisodeId } from '../types/stage';
import { getSharedGltfLoader } from '../utils/gltfLoader';
import { clampUserModelMaterials, disposeObjectTree } from '../utils/threeDispose';
import {
  ensureBoxUvs,
  getBrushedHeadphoneMaps,
  getCottonJerseyMaps,
  getHairStrandMaps,
  getRipstopCargoMaps,
  getSkinPbrMaps,
  getSneakerLeatherMaps
} from './characterPbrTextures';

export interface HeroDjController {
  group: THREE.Group;
  ready: Promise<void>;
  getOutfit: () => DjOutfit;
  setOutfit: (outfit: DjOutfit) => DjOutfit;
  toggleOutfit: () => DjOutfit;
  getAvatarStyle: () => AvatarStyleConfig;
  setAvatarStyle: (partial: Partial<AvatarStyleConfig>) => AvatarStyleConfig;
  resetAvatarStyle: () => AvatarStyleConfig;
  loadCustomAvatar: (sourceUrl: string, label: string) => Promise<void>;
  clearCustomAvatar: () => void;
  getCustomAvatarLabel: () => string;
  setEpisode: (episode: EpisodeId) => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

interface OutfitMaterialRefs {
  skinMats: THREE.MeshPhysicalMaterial[];
  hairMats: THREE.MeshPhysicalMaterial[];
  topMats: THREE.MeshPhysicalMaterial[];
  cargoPantMats: THREE.MeshPhysicalMaterial[];
  cargoPocketMats: THREE.MeshPhysicalMaterial[];
  sneakerWhiteMats: THREE.MeshPhysicalMaterial[];
  sneakerCyanMats: THREE.MeshPhysicalMaterial[];
  trimMats: THREE.MeshPhysicalMaterial[];
  accentCyanMats: THREE.MeshPhysicalMaterial[];
  headphoneShellMats: THREE.MeshPhysicalMaterial[];
}

const FAIR_EAST_ASIAN_SKIN_HEX = 0xf7dfce;
const SKIN_AMBIENT_LIFT_HEX = 0x2c1c15;
const SKIN_AMBIENT_LIFT_INTENSITY = 0.15;
const SKIN_SHEEN_HEX = 0xffbfa4;

const REFLECTION_SKIP_NODES = [
  'FaceEyes',
  'HairClips',
  'TopHardware',
  'TechGloveL',
  'TechGloveR',
  'WristbandL',
  'WristbandR',
  'HeadphoneCyanRings',
  'NeckMesh',
  'TrimMesh'
] as const;

function enforceFairSkinMaterial(mat: THREE.MeshPhysicalMaterial): void {
  const skinMaps = getSkinPbrMaps();
  mat.color.setHex(FAIR_EAST_ASIAN_SKIN_HEX);
  mat.roughness = 0.52;
  mat.metalness = 0.0;
  mat.roughnessMap = skinMaps.roughnessMap;
  mat.bumpMap = skinMaps.bumpMap;
  mat.bumpScale = 0.004;
  mat.sheen = 0.42;
  mat.sheenRoughness = 0.62;
  mat.sheenColor.setHex(SKIN_SHEEN_HEX);
  mat.emissive.setHex(SKIN_AMBIENT_LIFT_HEX);
  mat.emissiveIntensity = SKIN_AMBIENT_LIFT_INTENSITY;
  mat.envMapIntensity = 0.85;
}

function findObjectByNames(root: THREE.Object3D, names: readonly string[]): THREE.Object3D | null {
  for (const name of names) {
    const exact = root.getObjectByName(name);
    if (exact) return exact;
  }
  const lowerTargets = names.map((n) => n.toLowerCase());
  let matched: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (matched) return;
    const objLower = obj.name.toLowerCase();
    if (lowerTargets.some((t) => objLower === t || objLower.includes(t))) {
      matched = obj;
    }
  });
  return matched;
}

function toPhysicalMaterial(src: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial {
  const phys = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    roughness: src.roughness,
    metalness: src.metalness,
    emissive: src.emissive.clone(),
    emissiveIntensity: src.emissiveIntensity,
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    emissiveMap: src.emissiveMap,
    aoMap: src.aoMap,
    side: src.side,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    vertexColors: src.vertexColors
  });
  src.dispose();
  return phys;
}

function upgradeHeroMaterials(root: THREE.Object3D, refs: OutfitMaterialRefs): void {
  const hairMaps = getHairStrandMaps();
  const cottonMaps = getCottonJerseyMaps();
  const ripstopMaps = getRipstopCargoMaps();
  const sneakerMaps = getSneakerLeatherMaps();
  const headphoneMaps = getBrushedHeadphoneMaps();

  const upgradedByOriginal = new Map<THREE.Material, THREE.Material>();

  const convertOne = (orig: THREE.Material, nodeKey: string): THREE.Material => {
    const cached = upgradedByOriginal.get(orig);
    if (cached) return cached;

    if (!(orig instanceof THREE.MeshStandardMaterial)) {
      upgradedByOriginal.set(orig, orig);
      return orig;
    }

    const mat =
      orig instanceof THREE.MeshPhysicalMaterial ? orig : toPhysicalMaterial(orig);
    upgradedByOriginal.set(orig, mat);

    const name = mat.name.toLowerCase();
    const key = name || nodeKey;

    // 1. Fair luminous East Asian skin (NEVER darkened by outfit toggles or night shadows)
    if (key.includes('skin')) {
      enforceFairSkinMaterial(mat);
      refs.skinMats.push(mat);
      return mat;
    }

    // 2. Concept Sheet Option B eyes, lashes, brows & cool neutral mouth
    if (key.includes('eyewhite') || key.includes('sclera')) {
      mat.color.setHex(0xf2f6fc);
      mat.roughness = 0.24;
      mat.metalness = 0.0;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.04;
      mat.envMapIntensity = 1.15;
      mat.emissive.setHex(0x181c22);
      mat.emissiveIntensity = 0.08;
      return mat;
    }
    if (key.includes('eyeiris') || key.includes('pupil')) {
      mat.color.setHex(0x120e18);
      mat.roughness = 0.08;
      mat.metalness = 0.04;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.04;
      mat.envMapIntensity = 1.45;
      return mat;
    }
    if (key.includes('eyehighlight')) {
      mat.emissiveIntensity = 0.72;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.02;
      return mat;
    }
    if (key.includes('eyecyanrim')) {
      mat.emissiveIntensity = 0.65;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.04;
      return mat;
    }
    if (key.includes('lash')) {
      mat.color.setHex(0x151116);
      mat.roughness = 0.48;
      mat.metalness = 0.02;
      return mat;
    }
    if (key.includes('brow')) {
      mat.roughness = 0.64;
      mat.metalness = 0.0;
      return mat;
    }
    if (key.includes('mouth')) {
      // Preserve Concept Sheet Option B cool neutral mouth (zero cartoon pink lipstick)
      mat.roughness = 0.48;
      mat.metalness = 0.0;
      mat.sheen = 0.18;
      mat.sheenRoughness = 0.68;
      mat.envMapIntensity = 0.75;
      return mat;
    }
    if (key.includes('lip')) {
      mat.color.setHex(0xdf7b82);
      mat.roughness = 0.34;
      mat.metalness = 0.0;
      mat.clearcoat = 0.25;
      mat.clearcoatRoughness = 0.28;
      mat.emissive.setHex(0x240c0f);
      mat.emissiveIntensity = 0.08;
      return mat;
    }
    if (key.includes('blush')) {
      mat.roughness = 0.56;
      mat.metalness = 0.0;
      mat.sheen = 0.32;
      mat.sheenColor.setHex(SKIN_SHEEN_HEX);
      mat.emissive.setHex(0x26100e);
      mat.emissiveIntensity = 0.1;
      return mat;
    }
    if (key.includes('cyanglow')) {
      mat.emissiveIntensity = 1.45;
      mat.clearcoat = 0.6;
      mat.clearcoatRoughness = 0.12;
      return mat;
    }

    // 3. Sculpted Frost-White Star-Hair (bloom-safe calibrated so every star facet & silky strand reads crisply!)
    if (key.includes('hair') && !key.includes('clip')) {
      mat.color.setHex(0xc8d2e0);
      mat.roughness = 0.56;
      mat.metalness = 0.04;
      mat.roughnessMap = hairMaps.roughnessMap;
      mat.bumpMap = hairMaps.bumpMap;
      mat.bumpScale = 0.018;
      mat.sheen = 0.28;
      mat.sheenRoughness = 0.48;
      mat.sheenColor.setHex(0xc8f4ff);
      mat.clearcoat = 0.04;
      mat.clearcoatRoughness = 0.3;
      mat.envMapIntensity = 0.52;
      refs.hairMats.push(mat);
      return mat;
    }

    // 4. Heavyweight Streetwear Cotton Jersey Summer Crop Top (strictly bloom-safe matte!)
    if (key.includes('top') && !key.includes('hardware') && !key.includes('metal')) {
      mat.color.setHex(0xc4ced9);
      mat.roughness = 0.94;
      mat.metalness = 0.0;
      mat.map = cottonMaps.map ?? null;
      mat.roughnessMap = cottonMaps.roughnessMap;
      mat.bumpMap = cottonMaps.bumpMap;
      mat.bumpScale = 0.022;
      mat.sheen = 0.22;
      mat.sheenRoughness = 0.88;
      mat.sheenColor.setHex(0xdce6f2);
      mat.envMapIntensity = 0.4;
      refs.topMats.push(mat);
      return mat;
    }
    if (key.includes('seam')) {
      mat.roughness = 0.86;
      mat.metalness = 0.02;
      mat.roughnessMap = cottonMaps.roughnessMap;
      mat.bumpMap = cottonMaps.bumpMap;
      mat.bumpScale = 0.004;
      mat.sheen = 0.22;
      mat.sheenRoughness = 0.84;
      mat.envMapIntensity = 0.65;
      return mat;
    }

    // 5. Draped Techwear Ripstop Cargo Pants & 3D Bellows Pockets
    if (key.includes('pocket')) {
      mat.roughness = 0.72;
      mat.metalness = 0.06;
      mat.roughnessMap = ripstopMaps.roughnessMap;
      mat.bumpMap = ripstopMaps.bumpMap;
      mat.bumpScale = 0.0065;
      mat.sheen = 0.22;
      mat.sheenRoughness = 0.74;
      mat.sheenColor.setHex(0x758eb2);
      mat.envMapIntensity = 0.84;
      refs.cargoPocketMats.push(mat);
      return mat;
    }
    if (key.includes('cargo') || key.includes('pant')) {
      mat.roughness = 0.72;
      mat.metalness = 0.05;
      mat.roughnessMap = ripstopMaps.roughnessMap;
      mat.bumpMap = ripstopMaps.bumpMap;
      mat.bumpScale = 0.0065;
      mat.sheen = 0.22;
      mat.sheenRoughness = 0.76;
      mat.sheenColor.setHex(0x6c84a8);
      mat.envMapIntensity = 0.82;
      refs.cargoPantMats.push(mat);
      return mat;
    }

    // 6. Oversized Chunky Split-Arch Designer Sneakers
    if (key.includes('sneakercyan')) {
      mat.roughness = 0.34;
      mat.metalness = 0.08;
      mat.roughnessMap = sneakerMaps.roughnessMap;
      mat.bumpMap = sneakerMaps.bumpMap;
      mat.bumpScale = 0.003;
      mat.clearcoat = 0.65;
      mat.clearcoatRoughness = 0.14;
      mat.envMapIntensity = 1.15;
      refs.sneakerCyanMats.push(mat);
      return mat;
    }
    if (key.includes('sneaker')) {
      mat.roughness = 0.48;
      mat.metalness = 0.04;
      mat.roughnessMap = sneakerMaps.roughnessMap;
      mat.bumpMap = sneakerMaps.bumpMap;
      mat.bumpScale = 0.0045;
      mat.clearcoat = 0.16;
      mat.clearcoatRoughness = 0.32;
      mat.envMapIntensity = 0.92;
      refs.sneakerWhiteMats.push(mat);
      return mat;
    }

    // 7. Pro Pioneer DJ Headphones (Brushed Anodized Shell + Stitched Leatherette Pads) & Silver Hardware
    if (key.includes('headphone') && key.includes('pad')) {
      mat.roughness = 0.78;
      mat.metalness = 0.04;
      mat.roughnessMap = headphoneMaps.padRoughnessMap;
      mat.bumpMap = headphoneMaps.padBumpMap;
      mat.bumpScale = 0.005;
      mat.sheen = 0.24;
      mat.sheenRoughness = 0.72;
      mat.envMapIntensity = 0.75;
      return mat;
    }
    if (key.includes('headphone') && !key.includes('ring') && !key.includes('cyan')) {
      mat.metalness = 0.86;
      mat.roughness = 0.26;
      mat.roughnessMap = headphoneMaps.metalRoughnessMap;
      mat.bumpMap = headphoneMaps.metalBumpMap;
      mat.bumpScale = 0.004;
      mat.clearcoat = 0.24;
      mat.clearcoatRoughness = 0.22;
      mat.envMapIntensity = 1.35;
      refs.headphoneShellMats.push(mat);
      return mat;
    }
    if (key.includes('silver') || key.includes('metal') || key.includes('hardware')) {
      mat.metalness = 0.88;
      mat.roughness = 0.24;
      mat.roughnessMap = headphoneMaps.metalRoughnessMap;
      mat.bumpMap = headphoneMaps.metalBumpMap;
      mat.bumpScale = 0.003;
      mat.envMapIntensity = 1.38;
      return mat;
    }

    // 8. Cyan Tech Accents & Matte Obsidian Trim
    if (key.includes('accent')) {
      mat.roughness = 0.28;
      mat.metalness = 0.16;
      mat.clearcoat = 0.55;
      mat.clearcoatRoughness = 0.14;
      mat.envMapIntensity = 1.15;
      refs.accentCyanMats.push(mat);
      return mat;
    }
    if (key.includes('trim') || key.includes('obsidian')) {
      mat.roughness = 0.68;
      mat.metalness = 0.14;
      mat.roughnessMap = ripstopMaps.roughnessMap;
      mat.bumpMap = ripstopMaps.bumpMap;
      mat.bumpScale = 0.004;
      mat.sheen = 0.18;
      mat.sheenRoughness = 0.75;
      mat.envMapIntensity = 0.85;
      refs.trimMats.push(mat);
      return mat;
    }

    return mat;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    // Inject crisp, zero-stretch triplanar box UVs before binding PBR maps
    const oldGeo = obj.geometry;
    const nextGeo = ensureBoxUvs(oldGeo, 2.8);
    if (nextGeo !== oldGeo) {
      obj.geometry = nextGeo;
      oldGeo.dispose();
    }

    const nodeKey = `${obj.name} ${obj.parent?.name ?? ''}`.toLowerCase();
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => convertOne(m, nodeKey));
    } else if (obj.material) {
      obj.material = convertOne(obj.material, nodeKey);
    }
  });
}

export function createHeroDj(initialOutfit: DjOutfit = 'frost'): HeroDjController {
  const group = new THREE.Group();
  group.name = 'BlenderHeroDJRoot';
  // Grounded flush at y = 0 behind the solid opaque RANDOM.JO booth (boothBackZ = -2.46m -> zero front legs peek out)
  group.position.set(0, 0, STAGE_BOUNDS.djZ);

  // Studio-grade portrait lighting rig calibrated for fair warm-ivory East Asian skin (#F7DFCE)
  // under both Sunset & Midnight Night while staying strictly below 0.86 UnrealBloomPass threshold
  const djFacePortraitFill = new THREE.PointLight(0xfff1e6, 1.85, 4.2, 1.7);
  djFacePortraitFill.position.set(0.25, 2.38, 1.45);
  group.add(djFacePortraitFill);

  const djLaptopBounce = new THREE.PointLight(0xfff4e8, 0.95, 3.6, 1.85);
  djLaptopBounce.position.set(-0.22, 1.98, 0.88);
  group.add(djLaptopBounce);

  const djFrontKey = new THREE.PointLight(0xfff4ea, 0.92, 5.4, 1.85);
  djFrontKey.position.set(0.48, 2.95, 1.9);
  group.add(djFrontKey);

  const djRearPortraitFill = new THREE.PointLight(0xffeede, 0.48, 4.5, 1.75);
  djRearPortraitFill.position.set(0.32, 2.35, -1.15);
  group.add(djRearPortraitFill);

  const djRearLowerFill = new THREE.PointLight(0xbbe4fa, 0.85, 5.2, 1.7);
  djRearLowerFill.position.set(-0.85, 1.05, -1.55);
  group.add(djRearLowerFill);

  const djCyanRim = new THREE.PointLight(0x38f8ff, 1.45, 5.0, 1.7);
  djCyanRim.position.set(-1.3, 2.98, -1.05);
  group.add(djCyanRim);

  const djGoldRim = new THREE.PointLight(0xffcb78, 1.38, 5.0, 1.7);
  djGoldRim.position.set(1.3, 2.98, -1.05);
  group.add(djGoldRim);

  let lowerBodyNode: THREE.Object3D | null = null;
  let upperBodyPivot: THREE.Object3D | null = null;
  let headPivot: THREE.Object3D | null = null;
  let armLPivot: THREE.Object3D | null = null;
  let armRPivot: THREE.Object3D | null = null;
  let upperBodyBaseY = 1.62;
  let dropLiftEnv = 0;

  const outfitRefs: OutfitMaterialRefs = {
    skinMats: [],
    hairMats: [],
    topMats: [],
    cargoPantMats: [],
    cargoPocketMats: [],
    sneakerWhiteMats: [],
    sneakerCyanMats: [],
    trimMats: [],
    accentCyanMats: [],
    headphoneShellMats: []
  };

  const FROST_STYLE_DEFAULT: AvatarStyleConfig = {
    hairColor: '#c8d2e0',
    topColor: '#c4ced9',
    pantsColor: '#1a202b',
    accentColor: '#2ef6ff',
    headphoneColor: '#1b212d',
    scale: 1.0
  };
  const OBSIDIAN_STYLE_DEFAULT: AvatarStyleConfig = {
    hairColor: '#161d2b',
    topColor: '#151a24',
    pantsColor: '#283244',
    accentColor: '#38f8ff',
    headphoneColor: '#dce6f4',
    scale: 1.0
  };

  let defaultModelRoot: THREE.Object3D | null = null;
  let customAvatarRoot: THREE.Object3D | null = null;
  let customAvatarMixer: THREE.AnimationMixer | null = null;
  let customAvatarLabel = '';
  let customAvatarBaseY = 0;
  let customAvatarBaseScale = 1.0;

  let currentOutfit: DjOutfit = initialOutfit;
  let currentEpisode: EpisodeId = 'ep07';
  let currentStyle: AvatarStyleConfig =
    initialOutfit === 'obsidian' ? { ...OBSIDIAN_STYLE_DEFAULT } : { ...FROST_STYLE_DEFAULT };
  let hasCustomStyleOverrides = false;

  const clampBloomSafeColor = (hex: string, maxLuminance: number): THREE.Color => {
    const col = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    if (hsl.l > maxLuminance) {
      col.setHSL(hsl.h, hsl.s, maxLuminance);
    }
    return col;
  };

  const applyAvatarStyleToMaterials = () => {
    const hairCol = clampBloomSafeColor(currentStyle.hairColor, 0.8);
    const topCol = clampBloomSafeColor(currentStyle.topColor, 0.78);
    const pantsCol = clampBloomSafeColor(currentStyle.pantsColor, 0.72);
    const pocketCol = pantsCol.clone().multiplyScalar(1.22);
    const accentCol = new THREE.Color(currentStyle.accentColor);
    const accentEmissive = accentCol.clone().multiplyScalar(0.45);
    const headphoneCol = clampBloomSafeColor(currentStyle.headphoneColor, 0.82);

    for (const m of outfitRefs.hairMats) {
      m.color.copy(hairCol);
      m.sheenColor.copy(accentCol).lerp(new THREE.Color(0xffffff), 0.5);
    }
    for (const m of outfitRefs.topMats) {
      m.color.copy(topCol);
    }
    for (const m of outfitRefs.cargoPantMats) {
      m.color.copy(pantsCol);
    }
    for (const m of outfitRefs.cargoPocketMats) {
      m.color.copy(pocketCol);
    }
    for (const m of outfitRefs.accentCyanMats) {
      m.color.copy(accentCol);
      m.emissive.copy(accentEmissive);
    }
    for (const m of outfitRefs.sneakerCyanMats) {
      m.color.copy(accentCol);
      m.emissive.copy(accentEmissive);
    }
    for (const m of outfitRefs.headphoneShellMats) {
      m.color.copy(headphoneCol);
    }

    if (defaultModelRoot) {
      defaultModelRoot.scale.setScalar(currentStyle.scale);
    }
    if (customAvatarRoot) {
      customAvatarRoot.scale.setScalar(customAvatarBaseScale * currentStyle.scale);
    }
  };

  const applyOutfit = (outfit: DjOutfit): DjOutfit => {
    currentOutfit = outfit;
    const isFrost = outfit === 'frost';

    // Always preserve luminous fair warm-ivory East Asian skin across every outfit swap
    for (const m of outfitRefs.skinMats) {
      enforceFairSkinMaterial(m);
    }

    for (const m of outfitRefs.hairMats) {
      if (isFrost) {
        // Calibrated strictly below 0.86 UnrealBloom threshold so star-hair facets & strands read crisply
        m.color.setHex(0xc8d2e0);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0.0;
        m.roughness = 0.56;
        m.metalness = 0.04;
        m.sheen = 0.28;
        m.sheenRoughness = 0.48;
        m.sheenColor.setHex(0xc8f4ff);
        m.clearcoat = 0.04;
        m.envMapIntensity = 0.52;
        m.bumpScale = 0.018;
      } else {
        m.color.setHex(0x161d2b);
        m.emissive.setHex(0x0c4a5e);
        m.emissiveIntensity = 0.34;
        m.roughness = 0.5;
        m.metalness = 0.14;
        m.sheen = 0.38;
        m.sheenRoughness = 0.38;
        m.sheenColor.setHex(0x38ecff);
        m.clearcoat = 0.2;
        m.envMapIntensity = 0.88;
        m.bumpScale = 0.018;
      }
    }

    for (const m of outfitRefs.topMats) {
      if (isFrost) {
        // Matte off-white streetwear cotton jersey calibrated strictly below 0.86 UnrealBloom threshold
        m.color.setHex(0xc4ced9);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0.0;
        m.roughness = 0.94;
        m.metalness = 0.0;
        m.sheen = 0.22;
        m.sheenRoughness = 0.88;
        m.sheenColor.setHex(0xdce6f2);
        m.envMapIntensity = 0.4;
        m.bumpScale = 0.022;
      } else {
        m.color.setHex(0x151a24);
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0.0;
        m.roughness = 0.84;
        m.metalness = 0.06;
        m.sheen = 0.24;
        m.sheenRoughness = 0.82;
        m.sheenColor.setHex(0x6c88ad);
        m.envMapIntensity = 0.58;
        m.bumpScale = 0.022;
      }
    }

    for (const m of outfitRefs.cargoPantMats) {
      m.color.setHex(isFrost ? 0x1a202b : 0x283244);
    }
    for (const m of outfitRefs.cargoPocketMats) {
      m.color.setHex(isFrost ? 0x242c3a : 0x334055);
    }
    for (const m of outfitRefs.sneakerWhiteMats) {
      m.color.setHex(isFrost ? 0xe4ebf5 : 0x1a2230);
    }
    for (const m of outfitRefs.sneakerCyanMats) {
      m.color.setHex(isFrost ? 0x30e8f5 : 0x38f8ff);
      m.emissive.setHex(isFrost ? 0x0b6c7e : 0x109ab8);
      m.emissiveIntensity = isFrost ? 0.3 : 0.58;
    }
    for (const m of outfitRefs.trimMats) {
      m.color.setHex(isFrost ? 0x161b24 : 0x0d121a);
    }
    for (const m of outfitRefs.accentCyanMats) {
      m.color.setHex(isFrost ? 0x2ef6ff : 0x38f8ff);
      m.emissive.setHex(isFrost ? 0x109ab8 : 0x18b4d0);
      m.emissiveIntensity = isFrost ? 0.45 : 0.68;
    }
    for (const m of outfitRefs.headphoneShellMats) {
      m.color.setHex(isFrost ? 0x1b212d : 0xdce6f4);
      m.metalness = 0.86;
      m.roughness = 0.26;
    }

    if (!hasCustomStyleOverrides) {
      currentStyle = {
        ...(isFrost ? FROST_STYLE_DEFAULT : OBSIDIAN_STYLE_DEFAULT),
        scale: currentStyle.scale
      };
    } else {
      applyAvatarStyleToMaterials();
    }

    return currentOutfit;
  };

  const setAvatarStyle = (partial: Partial<AvatarStyleConfig>): AvatarStyleConfig => {
    hasCustomStyleOverrides = true;
    currentStyle = {
      ...currentStyle,
      ...partial,
      scale: THREE.MathUtils.clamp(partial.scale ?? currentStyle.scale, 0.85, 1.2)
    };
    applyAvatarStyleToMaterials();
    return { ...currentStyle };
  };

  const resetAvatarStyle = (): AvatarStyleConfig => {
    hasCustomStyleOverrides = false;
    currentStyle =
      currentOutfit === 'obsidian' ? { ...OBSIDIAN_STYLE_DEFAULT } : { ...FROST_STYLE_DEFAULT };
    applyOutfit(currentOutfit);
    if (defaultModelRoot) defaultModelRoot.scale.setScalar(1.0);
    if (customAvatarRoot) customAvatarRoot.scale.setScalar(customAvatarBaseScale);
    return { ...currentStyle };
  };

  const clearCustomAvatar = () => {
    if (customAvatarMixer) {
      customAvatarMixer.stopAllAction();
      customAvatarMixer = null;
    }
    if (customAvatarRoot) {
      group.remove(customAvatarRoot);
      disposeObjectTree(customAvatarRoot);
      customAvatarRoot = null;
    }
    customAvatarLabel = '';
    customAvatarBaseScale = 1.0;
    if (defaultModelRoot) {
      defaultModelRoot.visible = true;
    }
  };

  const loadCustomAvatar = async (sourceUrl: string, label: string): Promise<void> => {
    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        gltfLoader.load(sourceUrl, resolve, undefined, reject);
      }
    );

    clearCustomAvatar();

    const model = gltf.scene;
    model.name = `CustomDjAvatar_${label}`;
    model.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);

    // Match Hero DJ standing height (~2.72m) so custom avatars frame naturally behind the 1.65m solid booth
    const rawHeight = Math.max(0.05, size.y);
    customAvatarBaseScale = 2.72 / rawHeight;

    const wrapper = new THREE.Group();
    wrapper.name = 'CustomDjAvatarWrapper';
    model.position.set(-center.x, -bounds.min.y, -center.z);
    wrapper.add(model);
    wrapper.scale.setScalar(customAvatarBaseScale * currentStyle.scale);

    // Clamp emissives on arbitrary GLBs and skip floor reflection to protect 60 FPS budget
    clampUserModelMaterials(model, 1.8, 1.25);
    setReflectorVisibility(wrapper, false);

    customAvatarBaseY = 0;
    customAvatarRoot = wrapper;
    customAvatarLabel = label;
    group.add(wrapper);

    if (defaultModelRoot) {
      defaultModelRoot.visible = false;
    }

    if (gltf.animations.length > 0) {
      customAvatarMixer = new THREE.AnimationMixer(model);
      customAvatarMixer.clipAction(gltf.animations[0]).play();
    }
  };

  const setEpisode = (episode: EpisodeId) => {
    currentEpisode = episode;
    const isEp08 = episode === 'ep08';
    djCyanRim.color.setHex(isEp08 ? 0x6ce8ff : 0x38f8ff);
    djGoldRim.color.setHex(isEp08 ? 0xff9ec8 : 0xffcb78);
  };

  const gltfLoader = getSharedGltfLoader();
  const ready = new Promise<void>((resolve) => {
    gltfLoader.load(
      ASSETS.models.heroDj,
      (gltf) => {
        const model = gltf.scene;
        model.name = 'RandomJoHeroGLB';
        model.position.set(0, 0, 0);
        defaultModelRoot = model;
        group.add(model);

        // Verify sneaker soles sit strictly flush at y = 0.000 behind the solid opaque booth
        model.updateMatrixWorld(true);
        const localBounds = new THREE.Box3().setFromObject(model);
        const minLocalY = localBounds.min.y - group.position.y;
        if (Number.isFinite(minLocalY) && Math.abs(minLocalY) > 0.001) {
          model.position.y -= minLocalY;
        }

        lowerBodyNode = findObjectByNames(model, ['LowerBody', 'LegsPivot']);
        upperBodyPivot = findObjectByNames(model, ['UpperBodyPivot', 'TorsoPivot']);
        headPivot = findObjectByNames(model, ['HeadPivot']);
        armLPivot = findObjectByNames(model, ['ArmLPivot', 'LeftArmPivot']);
        armRPivot = findObjectByNames(model, ['ArmRPivot', 'RightArmPivot']);

        if (upperBodyPivot) {
          upperBodyBaseY = upperBodyPivot.position.y;
        }

        // Skip floor reflection on booth-occluded LowerBody & fine micro-details (saves ~25 reflection DCs)
        if (lowerBodyNode) setReflectorVisibility(lowerBodyNode, false);
        for (const skipName of REFLECTION_SKIP_NODES) {
          const node = model.getObjectByName(skipName);
          if (node) setReflectorVisibility(node, false);
        }

        upgradeHeroMaterials(model, outfitRefs);
        applyOutfit(currentOutfit);
        if (customAvatarRoot) {
          model.visible = false;
        }
        resolve();
      },
      undefined,
      (err) => {
        console.error(`[HeroDj] Failed to load ${ASSETS.models.heroDj}:`, err);
        resolve();
      }
    );
  });

  const update = (time: number, dt: number, audio?: AudioFrameState) => {
    const kick = audio ? audio.kick : 0.28;
    const mid = audio ? audio.mid : 0.3;
    const kickHit = audio ? audio.kickHit : 0.0;
    const beatPhase = audio ? audio.bpmPhase : time * ((130 / 60) * Math.PI * 2);

    // Smooth energetic envelope for drop hand-lift on kickHit accents
    const targetLift = Math.min(1, kickHit * 1.15 + THREE.MathUtils.smoothstep(kick, 0.72, 0.96) * 0.45);
    dropLiftEnv += (targetLift - dropLiftEnv) * (targetLift > dropLiftEnv ? 0.35 : 0.11);

    const nodBoost = 1.0 + kick * 0.78 + kickHit * 0.55;
    const bounce = Math.max(0, Math.sin(beatPhase)) * (0.012 + kick * 0.02);
    const quarterBeat = beatPhase * 0.25;
    const halfBeat = beatPhase * 0.5;

    if (customAvatarRoot) {
      if (customAvatarMixer) {
        customAvatarMixer.update(Math.min(0.05, Math.max(0.001, dt)));
      }
      customAvatarRoot.position.y = customAvatarBaseY + bounce * 0.9;
      customAvatarRoot.rotation.y = Math.sin(quarterBeat) * 0.09;
      customAvatarRoot.rotation.x = Math.sin(beatPhase) * 0.02 * nodBoost;
    } else {
      if (upperBodyPivot) {
        upperBodyPivot.position.y = upperBodyBaseY + bounce;
        upperBodyPivot.rotation.x = 0.058 + Math.sin(beatPhase) * 0.022 * nodBoost - dropLiftEnv * 0.025;
        upperBodyPivot.rotation.y = Math.sin(quarterBeat) * 0.085;
        upperBodyPivot.rotation.z = Math.sin(quarterBeat + 0.3) * 0.032;
      }

      // Grounded knee micro-bounce anchored at y = 0 so shoes remain flush on the deck behind the booth
      if (lowerBodyNode) {
        lowerBodyNode.scale.y = 1.0 + bounce * 0.36;
      }

      if (headPivot) {
        headPivot.rotation.x = 0.035 + Math.sin(beatPhase) * 0.075 * nodBoost - dropLiftEnv * 0.055;
        headPivot.rotation.y = Math.sin(quarterBeat) * 0.18 + Math.sin(time * 0.62) * 0.06;
        headPivot.rotation.z = Math.cos(halfBeat) * 0.055;
      }

      // Left hand: EQ knob / channel fader micro-tweaks + energetic drop hand-lift toward crowd on kickHit
      if (armLPivot) {
        const eqTweak = Math.sin(beatPhase) * (0.032 + mid * 0.028) + Math.sin(time * 5.2) * 0.016;
        armLPivot.rotation.x = eqTweak - dropLiftEnv * 0.44;
        armLPivot.rotation.y = Math.sin(halfBeat) * 0.045;
        armLPivot.rotation.z = Math.sin(quarterBeat) * 0.032 - dropLiftEnv * 0.14;
      }

      // Right hand: Pioneer DDJ-400 jog-wheel rhythmic scratch / beat cue nudge
      if (armRPivot) {
        const jogScratch = Math.cos(halfBeat + 0.4) * (0.052 + kick * 0.052);
        const jogNudge = Math.sin(beatPhase * 2.0) * (0.022 + mid * 0.038);
        armRPivot.rotation.x = jogScratch - kickHit * 0.075;
        armRPivot.rotation.y = -jogNudge;
        armRPivot.rotation.z = -Math.sin(quarterBeat) * 0.038 + jogNudge * 0.65;
      }
    }

    // Subtle music-reactive rim & laptop bounce while keeping face fill steady and bloom-safe
    const rimBase = currentEpisode === 'ep08' ? 1.38 : 1.45;
    djCyanRim.intensity = rimBase + kick * 0.72;
    djLaptopBounce.intensity = 0.88 + mid * 0.22;
  };

  return {
    group,
    ready,
    getOutfit: () => currentOutfit,
    setOutfit: applyOutfit,
    toggleOutfit: () => applyOutfit(currentOutfit === 'frost' ? 'obsidian' : 'frost'),
    getAvatarStyle: () => ({ ...currentStyle }),
    setAvatarStyle,
    resetAvatarStyle,
    loadCustomAvatar,
    clearCustomAvatar,
    getCustomAvatarLabel: () => customAvatarLabel,
    setEpisode,
    update
  };
}
