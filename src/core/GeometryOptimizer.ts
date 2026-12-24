import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const REFLECTION_SKIP_KEY = 'skipReflection' as const;

const REQUIRED_ATTRIBUTES = new Set(['position', 'normal', 'uv']);

/**
 * Produces a clean, non-indexed clone of `geo` containing strictly
 * `position`, `normal`, and `uv` Float32 attributes so `mergeGeometries`
 * never returns null due to index or attribute mismatches.
 */
export function normalizeGeometryForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const working = geo.index ? geo.toNonIndexed() : geo.clone();

  // Strip mismatched extra attributes (uv1, uv2, color, tangent, skinning, etc.)
  for (const attrName of Object.keys(working.attributes)) {
    if (!REQUIRED_ATTRIBUTES.has(attrName)) {
      working.deleteAttribute(attrName);
    }
  }

  // Clear morph targets and material groups so BufferGeometryUtils never rejects the merge
  working.morphAttributes = {};
  working.morphTargetsRelative = false;
  working.clearGroups();

  const posAttr = working.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    working.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
    working.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
    working.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(0), 2));
    return working;
  }

  const vertexCount = posAttr.count;

  // Ensure standard Float32BufferAttribute for position (avoids InterleavedBufferAttribute merge issues)
  if (
    !(posAttr instanceof THREE.BufferAttribute) ||
    posAttr instanceof THREE.InterleavedBufferAttribute ||
    !(posAttr.array instanceof Float32Array)
  ) {
    const posArray = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      posArray[i * 3] = posAttr.getX(i);
      posArray[i * 3 + 1] = posAttr.getY(i);
      posArray[i * 3 + 2] = posAttr.getZ(i);
    }
    working.setAttribute('position', new THREE.Float32BufferAttribute(posArray, 3));
  }

  // Ensure valid normal attribute
  const normAttr = working.getAttribute('normal');
  if (!normAttr || normAttr.count !== vertexCount) {
    working.computeVertexNormals();
  } else if (
    normAttr instanceof THREE.InterleavedBufferAttribute ||
    !(normAttr.array instanceof Float32Array)
  ) {
    const normArray = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      normArray[i * 3] = normAttr.getX(i);
      normArray[i * 3 + 1] = normAttr.getY(i);
      normArray[i * 3 + 2] = normAttr.getZ(i);
    }
    working.setAttribute('normal', new THREE.Float32BufferAttribute(normArray, 3));
  }

  // Ensure valid uv attribute
  const uvAttr = working.getAttribute('uv');
  if (!uvAttr || uvAttr.count !== vertexCount) {
    working.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(vertexCount * 2), 2));
  } else if (
    uvAttr instanceof THREE.InterleavedBufferAttribute ||
    !(uvAttr.array instanceof Float32Array)
  ) {
    const uvArray = new Float32Array(vertexCount * 2);
    for (let i = 0; i < vertexCount; i++) {
      uvArray[i * 2] = uvAttr.getX(i);
      uvArray[i * 2 + 1] = uvAttr.getY(i);
    }
    working.setAttribute('uv', new THREE.Float32BufferAttribute(uvArray, 2));
  }

  return working;
}

/**
 * Safely normalizes and merges an array of BufferGeometries into a single
 * non-indexed BufferGeometry, disposing all temporary clones automatically.
 */
export function mergeGeometriesSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];

  for (const geo of geos) {
    const pos = geo.getAttribute('position');
    if (!pos || pos.count === 0) continue;
    normalized.push(normalizeGeometryForMerge(geo));
  }

  if (normalized.length === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(0), 3));
    empty.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(0), 2));
    return empty;
  }

  if (normalized.length === 1) {
    normalized[0].computeBoundingBox();
    normalized[0].computeBoundingSphere();
    return normalized[0];
  }

  const merged = mergeGeometries(normalized, false);
  for (const temp of normalized) {
    temp.dispose();
  }

  if (!merged) {
    throw new Error('[GeometryOptimizer] mergeGeometries returned null after normalization');
  }

  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

interface MaterialBucket {
  material: THREE.Material;
  geometries: THREE.BufferGeometry[];
  castShadow: boolean;
  receiveShadow: boolean;
  renderOrder: number;
  skipReflection: boolean;
}

function sliceNonIndexedGeometry(
  source: THREE.BufferGeometry,
  start: number,
  count: number
): THREE.BufferGeometry {
  const sliced = new THREE.BufferGeometry();
  const pos = source.getAttribute('position');
  const norm = source.getAttribute('normal');
  const uv = source.getAttribute('uv');

  const safeStart = Math.max(0, start);
  const safeCount = Math.min(count, pos.count - safeStart);
  if (safeCount <= 0) {
    return sliced;
  }

  const posSlice = new Float32Array(safeCount * 3);
  const normSlice = new Float32Array(safeCount * 3);
  const uvSlice = new Float32Array(safeCount * 2);

  for (let i = 0; i < safeCount; i++) {
    const idx = safeStart + i;
    posSlice[i * 3] = pos.getX(idx);
    posSlice[i * 3 + 1] = pos.getY(idx);
    posSlice[i * 3 + 2] = pos.getZ(idx);

    if (norm) {
      normSlice[i * 3] = norm.getX(idx);
      normSlice[i * 3 + 1] = norm.getY(idx);
      normSlice[i * 3 + 2] = norm.getZ(idx);
    }

    if (uv) {
      uvSlice[i * 2] = uv.getX(idx);
      uvSlice[i * 2 + 1] = uv.getY(idx);
    }
  }

  sliced.setAttribute('position', new THREE.Float32BufferAttribute(posSlice, 3));
  sliced.setAttribute('normal', new THREE.Float32BufferAttribute(normSlice, 3));
  sliced.setAttribute('uv', new THREE.Float32BufferAttribute(uvSlice, 2));
  return sliced;
}

/**
 * Walks all static meshes in `root`, bakes their transforms relative to `root`,
 * buckets geometries by `material.uuid` (plus reflection-cull tag & renderOrder),
 * merges each bucket into a single THREE.Mesh, and disposes all temporary geometries.
 */
export function mergeStaticMeshGroup(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const invRootMatrix = root.matrixWorld.clone().invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map<string, MaterialBucket>();
  const result = new THREE.Group();
  result.name = root.name ? `${root.name}_Merged` : 'MergedStaticGroup';

  const addToBucket = (
    mat: THREE.Material,
    geo: THREE.BufferGeometry,
    mesh: THREE.Mesh,
    skipReflection: boolean
  ) => {
    const key = `${mat.uuid}|${mesh.renderOrder}|${skipReflection ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        geometries: [],
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        skipReflection
      };
      buckets.set(key, bucket);
    } else {
      bucket.castShadow = bucket.castShadow || mesh.castShadow;
      bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    }
    bucket.geometries.push(geo);
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return;
    if (!obj.visible || obj.userData.noMerge === true) return;

    const pos = obj.geometry.getAttribute('position');
    if (!pos || pos.count === 0) return;

    relMatrix.multiplyMatrices(invRootMatrix, obj.matrixWorld);
    const skipReflection = obj.userData[REFLECTION_SKIP_KEY] === true;

    if (Array.isArray(obj.material)) {
      const sourceGroups = obj.geometry.groups;
      const nonIndexed = normalizeGeometryForMerge(obj.geometry);
      nonIndexed.applyMatrix4(relMatrix);

      if (sourceGroups.length === 0) {
        if (obj.material[0]) {
          addToBucket(obj.material[0], nonIndexed, obj, skipReflection);
        } else {
          nonIndexed.dispose();
        }
        return;
      }

      for (const grp of sourceGroups) {
        const mat = obj.material[grp.materialIndex ?? 0];
        if (!mat) continue;
        const count = Number.isFinite(grp.count)
          ? grp.count
          : nonIndexed.getAttribute('position').count - grp.start;
        const sliced = sliceNonIndexedGeometry(nonIndexed, grp.start, count);
        if (sliced.getAttribute('position')?.count) {
          addToBucket(mat, sliced, obj, skipReflection);
        } else {
          sliced.dispose();
        }
      }
      nonIndexed.dispose();
      return;
    }

    const baked = normalizeGeometryForMerge(obj.geometry);
    baked.applyMatrix4(relMatrix);
    addToBucket(obj.material, baked, obj, skipReflection);
  });

  let bucketIndex = 0;
  for (const bucket of buckets.values()) {
    const mergedGeo = mergeGeometriesSafe(bucket.geometries);
    for (const tempGeo of bucket.geometries) {
      tempGeo.dispose();
    }

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.name = `${result.name}_Bucket_${bucketIndex++}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    if (bucket.skipReflection) {
      mergedMesh.userData[REFLECTION_SKIP_KEY] = true;
    }
    result.add(mergedMesh);
  }

  return result;
}

/**
 * Builds a frustum-culled THREE.InstancedMesh batch from an array of instance matrices
 * and optional per-instance colors.
 */
export function createInstancedBatch(
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  matrices: readonly THREE.Matrix4[],
  colors?: readonly THREE.Color[]
): THREE.InstancedMesh {
  const count = matrices.length;
  const instanced = new THREE.InstancedMesh(geo, mat, count);

  for (let i = 0; i < count; i++) {
    instanced.setMatrixAt(i, matrices[i]);
    if (colors && colors[i]) {
      instanced.setColorAt(i, colors[i]);
    }
  }

  instanced.instanceMatrix.needsUpdate = true;
  if (instanced.instanceColor) {
    instanced.instanceColor.needsUpdate = true;
  }
  instanced.computeBoundingSphere();
  instanced.frustumCulled = true;
  return instanced;
}

/**
 * Tags an Object3D subtree so planar mirror passes (e.g., WetDeck Reflector)
 * can cleanly skip tiny or non-reflected micro-objects during reflection rendering.
 */
export function setReflectorVisibility(
  obj: THREE.Object3D,
  visibleInReflection: boolean
): void {
  const skip = !visibleInReflection;
  obj.traverse((child) => {
    child.userData[REFLECTION_SKIP_KEY] = skip;
  });
}

export function isSkippedInReflection(obj: THREE.Object3D): boolean {
  return obj.userData[REFLECTION_SKIP_KEY] === true;
}
