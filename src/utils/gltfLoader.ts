import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let sharedLoader: GLTFLoader | null = null;

/**
 * Returns a shared GLTFLoader singleton so HeroDj, CustomStageLoader, and other
 * 3D modules reuse one parser instance instead of duplicating loader allocations.
 */
export function getSharedGltfLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}
