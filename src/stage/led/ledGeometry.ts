import * as THREE from 'three';

export function createFallbackLedTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([8, 12, 20, 255]), 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildCurvedArcGeometry(
  radius: number,
  centerZ: number,
  halfAngle: number,
  bottomY: number,
  topY: number,
  segX: number,
  segY: number,
  invertFacing = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const y = bottomY + (topY - bottomY) * v;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const theta = -halfAngle + u * (halfAngle * 2);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      positions.push(radius * sinT, y, centerZ - radius * cosT);
      normals.push(invertFacing ? sinT : -sinT, 0, invertFacing ? -cosT : cosT);
      uvs.push(u, v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      if (invertFacing) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildCurvedStripCap(
  innerR: number,
  outerR: number,
  centerZ: number,
  halfAngle: number,
  y: number,
  segX: number,
  faceUp: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const ny = faceUp ? 1 : -1;

  for (let ix = 0; ix <= segX; ix++) {
    const u = ix / segX;
    const theta = -halfAngle + u * (halfAngle * 2);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    positions.push(innerR * sinT, y, centerZ - innerR * cosT);
    normals.push(0, ny, 0);
    positions.push(outerR * sinT, y, centerZ - outerR * cosT);
    normals.push(0, ny, 0);
  }

  for (let ix = 0; ix < segX; ix++) {
    const i0 = ix * 2;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const i3 = i0 + 3;
    if (faceUp) {
      indices.push(i0, i2, i3, i0, i3, i1);
    } else {
      indices.push(i0, i3, i2, i0, i1, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}
