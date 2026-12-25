import * as THREE from 'three';

/**
 * Recursively disposes geometries, materials, and attached textures of a Three.js subtree
 * so swapping custom GLB avatars or stage models never leaks GPU memory.
 */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry?.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Clamps emissive and environment intensity on arbitrary user-imported GLB models
 * so extreme PBR values never trigger NaN or black UnrealBloom tiles in WebGL2.
 */
export function clampUserModelMaterials(
  root: THREE.Object3D,
  maxEmissive = 2.0,
  maxEnvMap = 1.3
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.emissiveIntensity = Math.min(mat.emissiveIntensity ?? 1, maxEmissive);
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, maxEnvMap);
      }
    }
  });
}
