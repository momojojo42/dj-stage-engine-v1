import * as THREE from 'three';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import type { CustomStageTransform } from '../types/stage';
import { getSharedGltfLoader } from '../utils/gltfLoader';
import { clampUserModelMaterials, disposeObjectTree } from '../utils/threeDispose';

export interface CustomStageLoaderController {
  group: THREE.Group;
  loadModel: (url: string, label: string) => Promise<void>;
  clearModel: () => void;
  getLabel: () => string;
  hasModel: () => boolean;
  getTransform: () => CustomStageTransform;
  setTransform: (partial: Partial<CustomStageTransform>) => CustomStageTransform;
  update: (dt: number) => void;
}

const DEFAULT_STAGE_TRANSFORM: CustomStageTransform = {
  placementMode: 'overlay',
  scale: 1.0,
  offsetX: 0,
  offsetY: 0,
  offsetZ: -3.8,
  rotationYDeg: 0,
  reflectInFloor: false
};

export function createCustomStageLoader(
  onPlacementChange?: (mode: CustomStageTransform['placementMode'], hasModel: boolean) => void
): CustomStageLoaderController {
  const group = new THREE.Group();
  group.name = 'CustomStageArchitectureRoot';

  const modelSlot = new THREE.Group();
  modelSlot.name = 'CustomStageTransformSlot';
  group.add(modelSlot);

  const gltfLoader = getSharedGltfLoader();
  let activeModel: THREE.Object3D | null = null;
  let activeMixer: THREE.AnimationMixer | null = null;
  let activeLabel = '';
  let baseAutoScale = 1.0;
  let transform: CustomStageTransform = { ...DEFAULT_STAGE_TRANSFORM };

  const applyTransform = () => {
    const finalScale = baseAutoScale * transform.scale;
    modelSlot.scale.setScalar(finalScale);
    modelSlot.position.set(transform.offsetX, transform.offsetY, transform.offsetZ);
    modelSlot.rotation.y = THREE.MathUtils.degToRad(transform.rotationYDeg);

    if (activeModel) {
      setReflectorVisibility(activeModel, transform.reflectInFloor);
    }
    onPlacementChange?.(transform.placementMode, Boolean(activeModel));
  };

  const clearModel = () => {
    if (activeMixer) {
      activeMixer.stopAllAction();
      activeMixer = null;
    }
    if (activeModel) {
      modelSlot.remove(activeModel);
      disposeObjectTree(activeModel);
      activeModel = null;
    }
    activeLabel = '';
    baseAutoScale = 1.0;
    onPlacementChange?.(transform.placementMode, false);
  };

  const loadModel = async (url: string, label: string): Promise<void> => {
    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        gltfLoader.load(url, resolve, undefined, reject);
      }
    );

    clearModel();

    const root = gltf.scene;
    root.name = `CustomStage_${label}`;

    // Compute world bounds to auto-normalize arbitrary GLB stage models cleanly to festival scale (~18m max span)
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bounds.getSize(size);
    bounds.getCenter(center);

    const maxSpan = Math.max(size.x, size.y, size.z, 0.001);
    baseAutoScale = maxSpan > 42 || maxSpan < 2.2 ? 16 / maxSpan : 1.0;

    // Center X/Z at origin and ground flush at y = 0.000
    root.position.set(-center.x, -bounds.min.y, -center.z);

    // Clamp overly bright emissives so arbitrary user GLBs never trigger black bloom tiles
    clampUserModelMaterials(root, 2.2, 1.35);

    activeModel = root;
    activeLabel = label;
    modelSlot.add(root);

    if (gltf.animations.length > 0) {
      activeMixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        activeMixer.clipAction(clip).play();
      }
    }

    applyTransform();
  };

  const setTransform = (partial: Partial<CustomStageTransform>): CustomStageTransform => {
    transform = {
      ...transform,
      ...partial,
      scale: THREE.MathUtils.clamp(partial.scale ?? transform.scale, 0.2, 4.0),
      offsetX: THREE.MathUtils.clamp(partial.offsetX ?? transform.offsetX, -20, 20),
      offsetY: THREE.MathUtils.clamp(partial.offsetY ?? transform.offsetY, -4, 12),
      offsetZ: THREE.MathUtils.clamp(partial.offsetZ ?? transform.offsetZ, -24, 14),
      rotationYDeg: THREE.MathUtils.clamp(partial.rotationYDeg ?? transform.rotationYDeg, -180, 180)
    };
    applyTransform();
    return { ...transform };
  };

  const update = (dt: number) => {
    if (activeMixer) {
      activeMixer.update(Math.min(0.05, Math.max(0.001, dt)));
    }
  };

  return {
    group,
    loadModel,
    clearModel,
    getLabel: () => activeLabel,
    hasModel: () => Boolean(activeModel),
    getTransform: () => ({ ...transform }),
    setTransform,
    update
  };
}
