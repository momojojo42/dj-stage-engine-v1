import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ColoredGeoPart {
  geometry: THREE.BufferGeometry;
  color: THREE.Color | number;
  matrix?: THREE.Matrix4;
  topColor?: THREE.Color | number;
}

/**
 * Normalizes and merges an array of colored geometries into a single non-indexed
 * BufferGeometry with `position`, `normal`, and `color` (Float32 RGB) attributes.
 */
export function mergeColoredGeometries(parts: ColoredGeoPart[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  const baseCol = new THREE.Color();
  const hiCol = new THREE.Color();
  const tmpCol = new THREE.Color();

  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.matrix) {
      g.applyMatrix4(part.matrix);
    }

    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') {
        g.deleteAttribute(key);
      }
    }
    g.morphAttributes = {};
    g.clearGroups();

    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }

    const pos = g.getAttribute('position');
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    baseCol.set(part.color);
    if (part.topColor !== undefined) {
      hiCol.set(part.topColor);
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const span = Math.max(0.001, maxY - minY);
      for (let i = 0; i < count; i++) {
        const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / span, 0, 1);
        tmpCol.copy(baseCol).lerp(hiCol, t);
        colors[i * 3] = tmpCol.r;
        colors[i * 3 + 1] = tmpCol.g;
        colors[i * 3 + 2] = tmpCol.b;
      }
    } else {
      for (let i = 0; i < count; i++) {
        colors[i * 3] = baseCol.r;
        colors[i * 3 + 1] = baseCol.g;
        colors[i * 3 + 2] = baseCol.b;
      }
    }

    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    prepared.push(g);
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('[Coaster3D] mergeColoredGeometries returned null');
  }
  merged.computeBoundingSphere();
  return merged;
}
