import * as THREE from 'three';
import {
  createCoastalFacadePbrMaps,
  createWeatheredSteelPbrMaps,
  mergePbrColoredGeometries,
  type PbrColoredGeoPart
} from './coasterPbrTextures';
import { computeIslandHeight } from './coasterSpline';

export interface CoastalThemeParkMeshes {
  parkMesh: THREE.Mesh;
  ferrisWheelMesh: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

const _strutDir = new THREE.Vector3();
const _strutMid = new THREE.Vector3();
const _strutQuat = new THREE.Quaternion();
const _strutScl = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function makeBetweenMatrix(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Matrix4 {
  _strutDir.subVectors(b, a);
  const len = Math.max(0.001, _strutDir.length());
  _strutMid.addVectors(a, b).multiplyScalar(0.5);
  _strutDir.divideScalar(len);
  _strutQuat.setFromUnitVectors(_upAxis, _strutDir);
  _strutScl.set(radius, len, radius);
  return new THREE.Matrix4().compose(_strutMid, _strutQuat, _strutScl);
}

/**
 * Creates a unit box with world-scaled architectural UVs on the 4 vertical facade walls
 * (so each ~2.6m width = 1 window bay, each ~2.8m height = 1 floor) while top/bottom caps
 * sample solid sunlit plaster without stray window panes.
 */
function buildArchitecturalFacadeBox(width: number, height: number, depth: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, height, depth).toNonIndexed();
  const pos = g.getAttribute('position');
  const norm = g.getAttribute('normal');
  const uv = g.getAttribute('uv');

  // 1 full texture tile = 4 bays wide x 4 floors tall
  const baysX = Math.max(0.5, Math.round(width / 2.2) * 0.25);
  const baysZ = Math.max(0.5, Math.round(depth / 2.2) * 0.25);
  const floors = Math.max(0.5, Math.round(height / 2.6) * 0.25);

  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    const nx = Math.abs(norm.getX(i));
    const u0 = uv.getX(i);
    const v0 = uv.getY(i);

    if (ny > 0.5) {
      // Map roof/underside strictly onto a clean cream plaster pilaster strip (no windows!)
      uv.setXY(i, 0.015 + u0 * 0.03, 0.015 + v0 * 0.03);
    } else if (nx > 0.5) {
      uv.setXY(i, u0 * baysZ, v0 * floors);
    } else {
      uv.setXY(i, u0 * baysX, v0 * floors);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * Sculpted arching tropical palm frond blade (folded V-cross-section, 5 segments curving outward
 * and drooping gracefully at the tip, with vertex colors from deep crown AO -> emerald -> sunlit tips).
 */
function buildPalmFrondGeometry(
  length: number,
  maxWidth: number,
  archHeight: number,
  droop: number
): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const colAO = new THREE.Color(0x143326);
  const colMid = new THREE.Color(0x2f6e48);
  const colTip = new THREE.Color(0x88bd4c);
  const tmpC = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * length;
    // Graceful parabolic arch rising then sweeping down into the coastal breeze
    const y = Math.sin(t * Math.PI * 0.85) * archHeight - t * t * droop;
    // Leaf blade tapers smoothly at stem & tip
    const halfW = Math.sin(Math.pow(t, 0.65) * Math.PI) * maxWidth * 0.5 + (i === 0 ? 0.06 : 0.01);
    const foldDrop = halfW * 0.42;

    // 3 vertices per cross-section: left edge, center raised spine, right edge
    positions.push(-halfW, y - foldDrop, z);
    positions.push(0, y + 0.04, z);
    positions.push(halfW, y - foldDrop, z);

    uvs.push(0, t, 0.5, t, 1, t);

    // Rich sunlit tip -> lush mid-canopy -> deep crown underside AO
    const shadeEdge = t < 0.45 ? colAO.clone().lerp(colMid, t / 0.45) : colMid.clone().lerp(colTip, (t - 0.45) / 0.55);
    tmpC.copy(shadeEdge).multiplyScalar(0.86);
    colors.push(tmpC.r, tmpC.g, tmpC.b);

    // Spine catches extra sunlight
    tmpC.copy(shadeEdge).lerp(colTip, 0.28);
    colors.push(tmpC.r, tmpC.g, tmpC.b);

    tmpC.copy(shadeEdge).multiplyScalar(0.92);
    colors.push(tmpC.r, tmpC.g, tmpC.b);
  }

  for (let i = 0; i < segs; i++) {
    const r0 = i * 3;
    const r1 = (i + 1) * 3;
    // Left half blade
    indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
    // Right half blade
    indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/**
 * Builds the shared AAA Tropical Island Tree geometry (for 1 InstancedMesh DC):
 * Curved tapered textured palm trunk + 10 layered arching V-folded tropical palm fronds
 * + wind-swept irregular coastal canopy boughs with sunlit tips (#88BD4C), lush mid-canopy (#2F6E48),
 * and deep underside AO (#143326) — zero plastic lollipop spheres!
 */
function buildSculptedTropicalTreeGeometry(): THREE.BufferGeometry {
  const parts: PbrColoredGeoPart[] = [];
  const trunkRingCyl = new THREE.CylinderGeometry(0.82, 1.0, 1.0, 7);
  const boughGeo = new THREE.DodecahedronGeometry(1, 0);

  // Subtle organic irregularity on coastal bough cluster (wind-swept flattened silhouette)
  const bPos = boughGeo.getAttribute('position');
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const jitter = 0.88 + 0.24 * Math.sin(x * 4.1 + z * 3.3) * Math.cos(y * 3.7);
    bPos.setXYZ(i, x * jitter * 1.15, y * jitter * 0.56, z * jitter * 1.05);
  }
  boughGeo.computeVertexNormals();

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();

  // 1. Curved, segmented tropical trunk rising ~4.4m with natural trade-wind bend
  const trunkSegs = 6;
  const segH = 0.78;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < trunkSegs; i++) {
    const t = i / trunkSegs;
    const tiltX = 0.06 + t * 0.22;
    const tiltZ = -0.04 - t * 0.08;
    const r = 0.28 * (1 - t * 0.42);
    const dx = Math.sin(tiltX) * segH;
    const dy = Math.cos(tiltX) * segH;
    const dz = Math.sin(tiltZ) * segH;

    e.set(-tiltZ, i * 0.45, -tiltX);
    q.setFromEuler(e);
    p.set(cx + dx * 0.5, cy + dy * 0.5 - 0.12, cz + dz * 0.5);
    s.set(r, segH * 1.08, r);
    m.compose(p, q, s);
    parts.push({
      geometry: trunkRingCyl,
      color: i === 0 ? 0x4b3322 : 0x73523a,
      topColor: i >= trunkSegs - 2 ? 0x8f6b4b : 0x7d5a40,
      aoBottom: i === 0 ? 0.7 : 0.88,
      matrix: m.clone()
    });

    cx += dx;
    cy += dy;
    cz += dz;
  }

  // Crown anchor at top of curved trunk
  const crownX = cx;
  const crownY = cy - 0.12;
  const crownZ = cz;

  // 2. Sculpted wind-swept irregular coastal canopy boughs tucked beneath the palm crown
  //    (creates lush emerald silhouette volume from both close-up and high coastal drone shots!)
  const boughSpecs: Array<[number, number, number, number, number, number, number]> = [
    [-0.55, -0.35, 0.35, 1.35, 0.85, 1.15, 0.4],
    [0.62, -0.25, -0.32, 1.28, 0.82, 1.12, 1.9],
    [0.12, -0.45, 0.68, 1.18, 0.76, 1.05, 3.2],
    [-0.22, -0.18, -0.62, 1.22, 0.78, 1.08, 4.7]
  ];
  for (const [bx, by, bz, sx, sy, sz, ry] of boughSpecs) {
    e.set(0.08, ry, -0.06);
    q.setFromEuler(e);
    p.set(crownX + bx, crownY + by, crownZ + bz);
    s.set(sx, sy, sz);
    m.compose(p, q, s);
    parts.push({
      geometry: boughGeo,
      color: 0x143326,
      topColor: 0x3b844a,
      aoBottom: 0.74,
      matrix: m.clone()
    });
  }

  // 3. Two layered tiers of arching V-folded tropical palm fronds (10 fronds total!)
  const lowerFrondGeo = buildPalmFrondGeometry(3.15, 0.92, 0.78, 1.18);
  const upperFrondGeo = buildPalmFrondGeometry(2.55, 0.78, 1.15, 0.62);

  const lowerCount = 6;
  for (let i = 0; i < lowerCount; i++) {
    const yaw = (i / lowerCount) * Math.PI * 2 + 0.18;
    const pitch = 0.08 + (i % 2) * 0.12;
    e.set(pitch, yaw, 0.06 * (i % 2 === 0 ? 1 : -1));
    q.setFromEuler(e);
    p.set(crownX, crownY + 0.04, crownZ);
    s.set(1, 1, 1);
    m.compose(p, q, s);
    // Preserve built-in frond vertex colors by tinting with white (0xffffff)
    parts.push({
      geometry: lowerFrondGeo,
      color: 0xffffff,
      matrix: m.clone()
    });
  }

  const upperCount = 4;
  for (let i = 0; i < upperCount; i++) {
    const yaw = (i / upperCount) * Math.PI * 2 + 0.55;
    e.set(-0.22, yaw, 0);
    q.setFromEuler(e);
    p.set(crownX, crownY + 0.18, crownZ);
    s.set(1, 1, 1);
    m.compose(p, q, s);
    parts.push({
      geometry: upperFrondGeo,
      color: 0xffffff,
      matrix: m.clone()
    });
  }

  // Custom merge that preserves frond vertex colors while tinting trunk & boughs cleanly
  // Note: mergePbrColoredGeometries multiplies/replaces colors from `part.color`, so let's
  // build trunk+boughs via mergePbrColoredGeometries and fronds separately, then merge the two!
  const trunkAndBoughParts = parts.slice(0, trunkSegs + boughSpecs.length);
  const trunkBoughGeo = mergePbrColoredGeometries(trunkAndBoughParts);

  const frondGeos: THREE.BufferGeometry[] = [];
  for (let i = trunkSegs + boughSpecs.length; i < parts.length; i++) {
    const part = parts[i];
    const g = part.geometry.clone();
    if (part.matrix) g.applyMatrix4(part.matrix);
    frondGeos.push(g);
  }

  const allGeos = [trunkBoughGeo, ...frondGeos];
  // Concatenate non-indexed geometries keeping exact position, normal, uv, color
  let totalVerts = 0;
  for (const g of allGeos) totalVerts += g.getAttribute('position').count;

  const posOut = new Float32Array(totalVerts * 3);
  const normOut = new Float32Array(totalVerts * 3);
  const uvOut = new Float32Array(totalVerts * 2);
  const colOut = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of allGeos) {
    const pA = g.getAttribute('position');
    const nA = g.getAttribute('normal');
    const uA = g.getAttribute('uv');
    const cA = g.getAttribute('color');
    const cnt = pA.count;
    for (let v = 0; v < cnt; v++) {
      const i3 = (offset + v) * 3;
      const i2 = (offset + v) * 2;
      posOut[i3] = pA.getX(v);
      posOut[i3 + 1] = pA.getY(v);
      posOut[i3 + 2] = pA.getZ(v);
      normOut[i3] = nA.getX(v);
      normOut[i3 + 1] = nA.getY(v);
      normOut[i3 + 2] = nA.getZ(v);
      uvOut[i2] = uA.getX(v);
      uvOut[i2 + 1] = uA.getY(v);
      colOut[i3] = cA.getX(v);
      colOut[i3 + 1] = cA.getY(v);
      colOut[i3 + 2] = cA.getZ(v);
    }
    offset += cnt;
    g.dispose();
  }

  trunkRingCyl.dispose();
  boughGeo.dispose();
  lowerFrondGeo.dispose();
  upperFrondGeo.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(posOut, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normOut, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvOut, 2));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colOut, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds the AAA Coastal Theme Park strictly in 4 Draw Calls total:
 *  1. `parkMesh` (1 DC): Multi-tier resort roofs/balconies/pergolas, striped carousel,
 *     coral pavilion, wooden coastal boardwalk pier, beach umbrellas, braced Ferris A-frame tower
 *  2. `resortFacadeMesh` (1 DC, child of parkMesh): PBR sunlit coastal resort towers with
 *     recessed dark-teal reflective glass window grids (`facadeColor/Roughness/Metalness/Bump`)
 *  3. `treesInstanced` (1 DC, child of parkMesh): Shared InstancedMesh of sculpted arching
 *     tropical palm & coastal canopy trees with vertex-colored sunlit tips & underside AO
 *  4. `ferrisWheelMesh` (1 DC): Live-spinning double-rimmed steel truss Ferris wheel with
 *     16 radial tension spokes, cross-bracing, hub medallion & 16 windowed pastel gondolas!
 */
export function buildCoastalThemePark(
  gouacheMat: THREE.Material,
  rand: () => number
): CoastalThemeParkMeshes {
  void gouacheMat;
  const disposables: Array<{ dispose: () => void }> = [];

  const facadePbr = createCoastalFacadePbrMaps();
  const steelPbr = createWeatheredSteelPbrMaps();
  disposables.push(facadePbr, steelPbr);

  const parkParts: PbrColoredGeoPart[] = [];
  const facadeParts: PbrColoredGeoPart[] = [];

  const boxUnit = new THREE.BoxGeometry(1, 1, 1);
  const cylUnit = new THREE.CylinderGeometry(1, 1, 1, 12);
  const coneUnit = new THREE.ConeGeometry(1, 1, 12);
  const pyramidRoof = new THREE.ConeGeometry(0.76, 1, 4);
  pyramidRoof.rotateY(Math.PI * 0.25);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();

  const pushPart = (
    target: PbrColoredGeoPart[],
    geo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
    rotY = 0,
    rotZ = 0,
    topColor?: number,
    aoBottom?: number,
    rotX = 0
  ) => {
    e.set(rotX, rotY, rotZ);
    q.setFromEuler(e);
    p.set(px, py, pz);
    s.set(sx, sy, sz);
    m.compose(p, q, s);
    target.push({ geometry: geo, color, topColor, aoBottom, matrix: m.clone() });
  };

  // =========================================================================
  // 1 & 2. Multi-Tier Sunlit Coastal Resort Towers (PBR Windowed Facades + Trim)
  // =========================================================================
  interface ResortSpec {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    ry: number;
    wallTint: number;
    roofCol: number;
    roofTop: number;
    hasUpperTier: boolean;
    hasPergola: boolean;
  }

  const resorts: ResortSpec[] = [
    {
      x: 6,
      z: -31,
      w: 5.8,
      h: 11.4,
      d: 4.8,
      ry: 0.14,
      wallTint: 0xfffcf6,
      roofCol: 0xd4674f,
      roofTop: 0xeb8d70,
      hasUpperTier: true,
      hasPergola: true
    },
    {
      x: -13,
      z: -34,
      w: 7.2,
      h: 7.4,
      d: 4.6,
      ry: -0.2,
      wallTint: 0xfbf4ea,
      roofCol: 0x4f748c,
      roofTop: 0x6f98b3,
      hasUpperTier: true,
      hasPergola: false
    },
    {
      x: -22,
      z: -28,
      w: 5.2,
      h: 5.4,
      d: 4.2,
      ry: 0.34,
      wallTint: 0xfff8ee,
      roofCol: 0xd86f54,
      roofTop: 0xee9676,
      hasUpperTier: false,
      hasPergola: true
    },
    {
      x: 15,
      z: -25,
      w: 5.8,
      h: 6.2,
      d: 4.2,
      ry: -0.22,
      wallTint: 0xf4f8fc,
      roofCol: 0x527a92,
      roofTop: 0x74a0ba,
      hasUpperTier: true,
      hasPergola: true
    },
    {
      x: -2,
      z: -38,
      w: 8.0,
      h: 8.4,
      d: 4.6,
      ry: 0.06,
      wallTint: 0xfff6ea,
      roofCol: 0xcf634c,
      roofTop: 0xe98769,
      hasUpperTier: true,
      hasPergola: false
    },
    {
      x: -19,
      z: -16,
      w: 4.8,
      h: 5.0,
      d: 4.0,
      ry: 0.42,
      wallTint: 0xfffaf2,
      roofCol: 0xdd7558,
      roofTop: 0xf29c7c,
      hasUpperTier: false,
      hasPergola: true
    }
  ];

  for (const r of resorts) {
    const gy = Math.max(1.85, computeIslandHeight(r.x, r.z));

    // Grounded stone plinth base with crisp AO footing
    pushPart(parkParts, boxUnit, r.x, gy + 0.25, r.z, r.w + 0.7, 0.9, r.d + 0.7, 0xc9c2b6, r.ry, 0, 0xe4ddd0, 0.74);

    // Main PBR windowed tower facade
    const mainFacadeGeo = buildArchitecturalFacadeBox(r.w, r.h, r.d);
    e.set(0, r.ry, 0);
    q.setFromEuler(e);
    p.set(r.x, gy + 0.55 + r.h * 0.5, r.z);
    s.set(1, 1, 1);
    m.compose(p, q, s);
    facadeParts.push({
      geometry: mainFacadeGeo,
      color: r.wallTint,
      aoBottom: 0.82,
      matrix: m.clone()
    });
    mainFacadeGeo.dispose();

    // Cantilevered horizontal balcony slabs & slim railing bands every ~2.8m
    const floorCount = Math.max(1, Math.floor(r.h / 2.8));
    for (let f = 1; f < floorCount; f++) {
      const by = gy + 0.55 + f * 2.8;
      pushPart(parkParts, boxUnit, r.x, by, r.z, r.w + 0.75, 0.24, r.d + 0.75, 0xdad5cb, r.ry, 0, 0xfaf6ee);
      pushPart(parkParts, boxUnit, r.x, by + 0.44, r.z, r.w + 0.7, 0.08, r.d + 0.7, 0x3b505e, r.ry);
    }

    // Overhanging roof cornice slab
    const topY = gy + 0.55 + r.h;
    pushPart(parkParts, boxUnit, r.x, topY + 0.14, r.z, r.w + 0.65, 0.34, r.d + 0.65, 0xded9cf, r.ry, 0, 0xfbf8f1);

    if (r.hasUpperTier) {
      // Stepped penthouse / upper resort tier + pitched terracotta/slate hipped roof
      const uw = r.w * 0.64;
      const uh = 3.0;
      const ud = r.d * 0.68;
      const upperFacadeGeo = buildArchitecturalFacadeBox(uw, uh, ud);
      e.set(0, r.ry, 0);
      q.setFromEuler(e);
      p.set(r.x, topY + 0.3 + uh * 0.5, r.z);
      s.set(1, 1, 1);
      m.compose(p, q, s);
      facadeParts.push({
        geometry: upperFacadeGeo,
        color: r.wallTint,
        aoBottom: 0.88,
        matrix: m.clone()
      });
      upperFacadeGeo.dispose();

      // Pitched Mediterranean hipped roof atop upper tier
      const roofH = 1.65;
      pushPart(
        parkParts,
        pyramidRoof,
        r.x,
        topY + 0.3 + uh + roofH * 0.5,
        r.z,
        uw + 0.85,
        roofH,
        ud + 0.85,
        r.roofCol,
        r.ry,
        0,
        r.roofTop
      );

      // Rooftop AC/mechanical units on lower terrace shoulder
      const cosR = Math.cos(r.ry);
      const sinR = Math.sin(r.ry);
      const acOffX = r.w * 0.38;
      pushPart(
        parkParts,
        boxUnit,
        r.x + cosR * acOffX,
        topY + 0.65,
        r.z - sinR * acOffX,
        0.72,
        0.65,
        0.72,
        0xc2ccd4,
        r.ry,
        0,
        0xe5edf2
      );
    } else {
      // Pitched hipped coastal roof directly on main villa
      const roofH = 1.75;
      pushPart(
        parkParts,
        pyramidRoof,
        r.x,
        topY + 0.3 + roofH * 0.5,
        r.z,
        r.w + 0.85,
        roofH,
        r.d + 0.85,
        r.roofCol,
        r.ry,
        0,
        r.roofTop
      );
    }

    if (r.hasPergola) {
      // Sunlit timber rooftop / side pergola beams
      const cosR = Math.cos(r.ry);
      const sinR = Math.sin(r.ry);
      const pOffZ = r.d * 0.5 + 0.9;
      const px = r.x + sinR * pOffZ;
      const pz = r.z + cosR * pOffZ;
      const pBaseY = gy + 0.4;
      pushPart(parkParts, boxUnit, px, pBaseY + 2.35, pz, r.w * 0.72, 0.14, 1.5, 0xb88657, r.ry, 0, 0xd8a878);
      for (const sxOff of [-r.w * 0.32, r.w * 0.32]) {
        pushPart(
          parkParts,
          cylUnit,
          px + cosR * sxOff,
          pBaseY + 1.15,
          pz - sinR * sxOff,
          0.11,
          2.35,
          0.11,
          0xf2ece2,
          r.ry
        );
      }
    }
  }

  // =========================================================================
  // 3. Detailed Striped Carousel Tent at (1, -18)
  // =========================================================================
  const carX = 1;
  const carZ = -18;
  const carY = Math.max(2.0, computeIslandHeight(carX, carZ));
  pushPart(parkParts, cylUnit, carX, carY + 0.25, carZ, 4.7, 0.55, 4.7, 0xb88a5c, 0, 0, 0xd9ae80, 0.76);
  pushPart(parkParts, cylUnit, carX, carY + 1.5, carZ, 1.4, 2.2, 1.4, 0xf9e5b8, 0, 0, 0xfff8e6);
  // 8 perimeter brass/cream columns
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pushPart(
      parkParts,
      cylUnit,
      carX + Math.cos(a) * 3.8,
      carY + 1.6,
      carZ + Math.sin(a) * 3.8,
      0.11,
      2.3,
      0.11,
      0xf6e6c4,
      0,
      0,
      0xffd66b
    );
  }
  // Scalloped fascia rim + striped conical tent roof + golden finial
  pushPart(parkParts, cylUnit, carX, carY + 2.85, carZ, 4.55, 0.42, 4.55, 0x56bfd8, 0, 0, 0x99e4f5);
  pushPart(parkParts, coneUnit, carX, carY + 4.45, carZ, 5.1, 2.9, 5.1, 0xe86b5c, 0, 0, 0xfff4e0);
  pushPart(parkParts, cylUnit, carX, carY + 6.25, carZ, 0.14, 1.1, 0.14, 0xffcf4d, 0, 0, 0xfff099);

  // =========================================================================
  // 4. Sculpted Coral Coastal Pavilion at (12, -16)
  // =========================================================================
  const pavX = 12;
  const pavZ = -16;
  const pavY = Math.max(1.8, computeIslandHeight(pavX, pavZ));
  pushPart(parkParts, cylUnit, pavX, pavY + 0.22, pavZ, 4.9, 0.5, 4.9, 0xd8cfc2, 0, 0, 0xf2ece2, 0.78);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    pushPart(
      parkParts,
      cylUnit,
      pavX + Math.cos(a) * 4.1,
      pavY + 1.35,
      pavZ + Math.sin(a) * 4.1,
      0.12,
      1.9,
      0.12,
      0xf5efe6
    );
  }
  pushPart(parkParts, coneUnit, pavX, pavY + 3.25, pavZ, 5.3, 2.0, 5.3, 0xe06454, 0, 0, 0xf8dbc6);
  pushPart(parkParts, cylUnit, pavX, pavY + 4.35, pavZ, 0.75, 0.65, 0.75, 0xfbf5eb);
  pushPart(parkParts, coneUnit, pavX, pavY + 4.92, pavZ, 0.98, 0.58, 0.98, 0xe06454, 0, 0, 0xffd780);

  // =========================================================================
  // 5. Wooden Coastal Boardwalk Pier jutting over the Turquoise Bay!
  // =========================================================================
  const pierStartX = 9.5;
  const pierStartZ = -10.5;
  const pierAngle = 0.22; // juts east-southeast straight into the sparkling bay cove
  const pierLen = 17.5;
  const pierW = 3.4;
  const pierDeckY = 1.48;
  const pCos = Math.cos(pierAngle);
  const pSin = Math.sin(pierAngle);

  // Main planked timber deck + dark structural stringer beams
  const pierMidX = pierStartX + pCos * (pierLen * 0.5);
  const pierMidZ = pierStartZ + pSin * (pierLen * 0.5);
  pushPart(parkParts, boxUnit, pierMidX, pierDeckY, pierMidZ, pierLen, 0.22, pierW, 0xb68658, -pierAngle, 0, 0xd4a97b);
  pushPart(parkParts, boxUnit, pierMidX, pierDeckY - 0.24, pierMidZ, pierLen, 0.26, pierW - 0.5, 0x6b4b32, -pierAngle);

  // Weathered timber pilings plunging into turquoise water + side railing posts & rails
  const pilingPairs = 7;
  for (let i = 0; i <= pilingPairs; i++) {
    const dist = (i / pilingPairs) * pierLen;
    for (const side of [-1, 1]) {
      const sideOff = side * (pierW * 0.5 - 0.16);
      const px = pierStartX + pCos * dist - pSin * sideOff;
      const pz = pierStartZ + pSin * dist + pCos * sideOff;
      // Underwater piling column (reaches down to y = -3.8)
      const pilingH = pierDeckY + 4.0;
      pushPart(parkParts, cylUnit, px, pierDeckY - pilingH * 0.5, pz, 0.18, pilingH, 0.18, 0x4b3828, 0, 0, 0x7c5d41, 0.65);
      // Bollard railing post above deck
      pushPart(parkParts, cylUnit, px, pierDeckY + 0.58, pz, 0.12, 1.0, 0.12, 0x9b7148, 0, 0, 0xc9a074);
    }
  }
  // Longitudinal white-washed coastal timber handrails
  for (const side of [-1, 1]) {
    const sideOff = side * (pierW * 0.5 - 0.16);
    const rx = pierMidX - pSin * sideOff;
    const rz = pierMidZ + pCos * sideOff;
    pushPart(parkParts, boxUnit, rx, pierDeckY + 0.96, rz, pierLen, 0.1, 0.12, 0xf2ece0, -pierAngle);
    pushPart(parkParts, boxUnit, rx, pierDeckY + 0.54, rz, pierLen, 0.08, 0.08, 0xdfd6c7, -pierAngle);
  }
  // Expanded viewing deck & sunlit timber gazebo frame at the pier tip
  const tipX = pierStartX + pCos * (pierLen + 1.4);
  const tipZ = pierStartZ + pSin * (pierLen + 1.4);
  pushPart(parkParts, boxUnit, tipX, pierDeckY + 0.02, tipZ, 4.4, 0.26, 5.2, 0xbd8d5f, -pierAngle, 0, 0xdcb385);
  pushPart(parkParts, pyramidRoof, tipX, pierDeckY + 3.2, tipZ, 4.6, 1.35, 5.2, 0x56b9d0, -pierAngle, 0, 0xf7fbff);
  for (const gx of [-1.7, 1.7]) {
    for (const gz of [-2.0, 2.0]) {
      const wx = tipX + pCos * gx - pSin * gz;
      const wz = tipZ + pSin * gx + pCos * gz;
      pushPart(parkParts, cylUnit, wx, pierDeckY + 1.35, wz, 0.11, 2.6, 0.11, 0xf6efe4);
      pushPart(parkParts, cylUnit, wx, pierDeckY - 2.1, wz, 0.2, 4.4, 0.2, 0x4b3828, 0, 0, 0x7a5b40);
    }
  }

  // =========================================================================
  // 6. Striped Coastal Beach Umbrellas & Lounge Chairs along the Sandy Cove
  // =========================================================================
  const umbrellaSpecs: Array<[number, number, number, number]> = [
    [6.5, -8.2, 0xff6e5e, 0.14],
    [3.0, -7.0, 0x4ec8e3, -0.18],
    [-1.2, -7.6, 0xffd24a, 0.12],
    [9.2, -14.0, 0xff8a7a, -0.15],
    [15.8, -12.6, 0x59d4bc, 0.2],
    [-6.5, -8.8, 0xff7c98, -0.12],
    [19.5, -16.8, 0xffc845, 0.16]
  ];
  for (const [ux, uz, uCol, tilt] of umbrellaSpecs) {
    const uy = computeIslandHeight(ux, uz);
    if (uy < 0.15) continue;
    pushPart(parkParts, cylUnit, ux, uy + 0.95, uz, 0.06, 1.9, 0.06, 0xc99c6d, 0, tilt);
    pushPart(parkParts, coneUnit, ux - Math.sin(tilt) * 0.9, uy + 1.85, uz, 1.55, 0.65, 1.55, uCol, 0, tilt, 0xfff8ee);
    // Sunlit cream beach lounger beside each umbrella
    pushPart(parkParts, boxUnit, ux + 0.85, uy + 0.18, uz + 0.35, 0.68, 0.16, 1.55, 0xf4eee2, tilt * 2.5);
  }

  // =========================================================================
  // 7. Braced Steel A-Frame Support Tower for the Spinning Ferris Wheel at (-6, -22)
  // =========================================================================
  const fwX = -6;
  const fwZ = -22;
  const fwGroundY = Math.max(2.1, computeIslandHeight(fwX, fwZ));
  const fwHubY = fwGroundY + 13.0;
  const fwRotY = 0.24;
  const fwCos = Math.cos(fwRotY);
  const fwSin = Math.sin(fwRotY);

  const fwWorld = (lx: number, ly: number, lz: number): THREE.Vector3 =>
    new THREE.Vector3(
      fwX + lx * fwCos + lz * fwSin,
      fwGroundY + ly,
      fwZ - lx * fwSin + lz * fwCos
    );

  // Terraced stone boarding deck with steps & safety rail
  pushPart(parkParts, boxUnit, fwX, fwGroundY + 0.36, fwZ, 10.0, 0.85, 5.6, 0xc8d2dc, fwRotY, 0, 0xe8eff5, 0.76);
  pushPart(parkParts, boxUnit, fwX, fwGroundY + 0.82, fwZ, 8.2, 0.24, 4.4, 0xd8e2ec, fwRotY, 0, 0xf4f8fc);

  // 4 heavy splayed white-steel A-frame legs + horizontal tie beams + diagonal X-bracing
  for (const sideZ of [-1.75, 1.75]) {
    const baseL = fwWorld(-3.4, 0.4, sideZ);
    const baseR = fwWorld(3.4, 0.4, sideZ);
    const hub = fwWorld(0, fwHubY - fwGroundY, sideZ);

    parkParts.push({
      geometry: cylUnit,
      color: 0xd9e4ef,
      topColor: 0xf7fbff,
      matrix: makeBetweenMatrix(baseL, hub, 0.28)
    });
    parkParts.push({
      geometry: cylUnit,
      color: 0xd9e4ef,
      topColor: 0xf7fbff,
      matrix: makeBetweenMatrix(baseR, hub, 0.28)
    });

    // Horizontal cross tie-beams & diagonal X-braces at 38% and 68% height
    const mL1 = baseL.clone().lerp(hub, 0.36);
    const mR1 = baseR.clone().lerp(hub, 0.36);
    const mL2 = baseL.clone().lerp(hub, 0.66);
    const mR2 = baseR.clone().lerp(hub, 0.66);
    parkParts.push({ geometry: cylUnit, color: 0xe3ecf5, matrix: makeBetweenMatrix(mL1, mR1, 0.14) });
    parkParts.push({ geometry: cylUnit, color: 0xe3ecf5, matrix: makeBetweenMatrix(mL2, mR2, 0.12) });
    parkParts.push({ geometry: cylUnit, color: 0xd0dde8, matrix: makeBetweenMatrix(mL1, mR2, 0.09) });
    parkParts.push({ geometry: cylUnit, color: 0xd0dde8, matrix: makeBetweenMatrix(mR1, mL2, 0.09) });

    // Golden pillow-block hub bearing housing atop each A-frame apex
    pushPart(parkParts, boxUnit, hub.x, hub.y, hub.z, 1.1, 1.1, 0.72, 0xe8b546, fwRotY, 0, 0xffe078);
  }

  // Build DC 1: Static Park Mesh
  const parkGeo = mergePbrColoredGeometries(parkParts);
  const parkMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.64,
    metalness: 0.08
  });
  const parkMesh = new THREE.Mesh(parkGeo, parkMat);
  parkMesh.name = 'CoastalParkStaticProps';
  parkMesh.castShadow = true;
  parkMesh.receiveShadow = true;
  disposables.push(parkGeo, parkMat);

  // Build DC 2 (Child of parkMesh): PBR Windowed Coastal Resort Towers
  const facadeGeo = mergePbrColoredGeometries(facadeParts);
  const facadeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: facadePbr.colorMap,
    roughnessMap: facadePbr.roughnessMap,
    metalnessMap: facadePbr.metalnessMap,
    bumpMap: facadePbr.bumpMap,
    bumpScale: 0.085,
    roughness: 1.0,
    metalness: 1.0
  });
  const resortFacadeMesh = new THREE.Mesh(facadeGeo, facadeMat);
  resortFacadeMesh.name = 'CoastalResortPbrFacades';
  resortFacadeMesh.castShadow = true;
  resortFacadeMesh.receiveShadow = true;
  parkMesh.add(resortFacadeMesh);
  disposables.push(facadeGeo, facadeMat);

  // =========================================================================
  // 8. DC 3 (Child of parkMesh): AAA Sculpted Tropical Island Trees (1 InstancedMesh!)
  // =========================================================================
  const treeGeo = buildSculptedTropicalTreeGeometry();
  const treeMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide
  });

  const treeMatrices: THREE.Matrix4[] = [];
  const treeTints: THREE.Color[] = [];
  const tintPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xf6ffe8),
    new THREE.Color(0xedf7f0),
    new THREE.Color(0xfffbe8),
    new THREE.Color(0xe6f4ec)
  ];

  for (let i = 0; i < 125; i++) {
    const tx = -68 + rand() * 98;
    const tz = -66 + rand() * 76;
    const gy = computeIslandHeight(tx, tz);
    if (gy < 0.95) continue;

    // Keep central theme-park plaza, resort footprints, and boardwalk pier entrance clear
    const dPlaza = Math.hypot((tx + 3) / 23, (tz + 24) / 17);
    if (dPlaza < 1.0) continue;
    const dPier = Math.hypot((tx - 15) / 11, (tz + 9.5) / 5.5);
    if (dPier < 1.0) continue;

    const scale = 0.78 + rand() * 0.72;
    const scaleY = scale * (0.9 + rand() * 0.28);
    const yaw = rand() * Math.PI * 2;
    const leanX = (rand() - 0.5) * 0.14;
    const leanZ = (rand() - 0.5) * 0.14;

    e.set(leanX, yaw, leanZ);
    q.setFromEuler(e);
    p.set(tx, gy - 0.15, tz);
    s.set(scale, scaleY, scale);
    m.compose(p, q, s);
    treeMatrices.push(m.clone());
    treeTints.push(tintPalette[i % tintPalette.length]);
  }

  const treesInstanced = new THREE.InstancedMesh(treeGeo, treeMat, Math.max(1, treeMatrices.length));
  treesInstanced.name = 'CoastalTropicalTreesInstanced';
  for (let i = 0; i < treeMatrices.length; i++) {
    treesInstanced.setMatrixAt(i, treeMatrices[i]);
    treesInstanced.setColorAt(i, treeTints[i]);
  }
  treesInstanced.instanceMatrix.needsUpdate = true;
  if (treesInstanced.instanceColor) treesInstanced.instanceColor.needsUpdate = true;
  treesInstanced.frustumCulled = false;
  treesInstanced.castShadow = true;
  treesInstanced.receiveShadow = true;
  parkMesh.add(treesInstanced);
  disposables.push(treeGeo, treeMat);

  // =========================================================================
  // 9. DC 4: Live-Spinning AAA Double-Rimmed Steel Truss Ferris Wheel + 16 Windowed Gondolas
  // =========================================================================
  const wheelParts: PbrColoredGeoPart[] = [];
  const wheelR = 10.6;
  const trussInnerR = 9.55;
  const midRingR = 6.1;

  const outerRimTorus = new THREE.TorusGeometry(wheelR, 0.2, 8, 44);
  const trussRimTorus = new THREE.TorusGeometry(trussInnerR, 0.13, 7, 40);
  const midRimTorus = new THREE.TorusGeometry(midRingR, 0.12, 6, 32);
  const hubDrum = new THREE.CylinderGeometry(0.95, 0.95, 3.8, 16);
  hubDrum.rotateX(Math.PI * 0.5);
  const hubFlange = new THREE.CylinderGeometry(1.75, 1.75, 0.26, 16);
  hubFlange.rotateX(Math.PI * 0.5);

  const pushWheelPart = (
    geo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    color: number,
    rotZ = 0,
    topColor?: number
  ) => {
    e.set(0, 0, rotZ);
    q.setFromEuler(e);
    p.set(px, py, pz);
    s.set(sx, sy, sz);
    m.compose(p, q, s);
    wheelParts.push({ geometry: geo, color, topColor, matrix: m.clone() });
  };

  // Double-rimmed outer & inner truss rings on both front (z = +1.05) and back (z = -1.05) planes
  for (const sideZ of [-1.05, 1.05]) {
    pushWheelPart(outerRimTorus, 0, 0, sideZ, 1, 1, 1, 0xf7fbff);
    pushWheelPart(trussRimTorus, 0, 0, sideZ, 1, 1, 1, 0xe4eef7);
    pushWheelPart(midRimTorus, 0, 0, sideZ, 1, 1, 1, 0xdce8f2);
    pushWheelPart(hubFlange, 0, 0, sideZ * 1.16, 1, 1, 1, 0xffcf54);
  }
  // Golden central hub medallion + decorative sunburst bolts
  pushWheelPart(hubDrum, 0, 0, 0, 1, 1, 1, 0xffca42);
  for (let b = 0; b < 8; b++) {
    const ba = (b / 8) * Math.PI * 2;
    for (const sideZ of [-1.36, 1.36]) {
      pushWheelPart(boxUnit, Math.cos(ba) * 1.35, Math.sin(ba) * 1.35, sideZ, 0.22, 0.22, 0.16, 0xfff5d6, ba);
    }
  }

  const gondolaColors = [0xffe24a, 0xff8270, 0x56d0ec, 0x8fe084, 0xf9a8cc, 0xffb354];
  const spokeCount = 16;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  for (let i = 0; i < spokeCount; i++) {
    const a0 = (i / spokeCount) * Math.PI * 2;
    const aMid = ((i + 0.5) / spokeCount) * Math.PI * 2;
    const a1 = ((i + 1) / spokeCount) * Math.PI * 2;

    const cx = Math.cos(a0) * wheelR;
    const cy = Math.sin(a0) * wheelR;

    // Radial tension spokes on front & back planes + cross-bracing between planes
    for (const sideZ of [-1.05, 1.05]) {
      pushWheelPart(cylUnit, cx * 0.5, cy * 0.5, sideZ, 0.075, wheelR, 0.075, 0xf2f7fc, a0 - Math.PI * 0.5);

      // Zigzag perimeter steel truss struts between outerR and trussInnerR
      vA.set(Math.cos(a0) * wheelR, Math.sin(a0) * wheelR, sideZ);
      vB.set(Math.cos(aMid) * trussInnerR, Math.sin(aMid) * trussInnerR, sideZ);
      vC.set(Math.cos(a1) * wheelR, Math.sin(a1) * wheelR, sideZ);
      wheelParts.push({ geometry: cylUnit, color: 0xe6f0f8, matrix: makeBetweenMatrix(vA, vB, 0.065) });
      wheelParts.push({ geometry: cylUnit, color: 0xe6f0f8, matrix: makeBetweenMatrix(vB, vC, 0.065) });
    }

    // Transverse tie-bar connecting front & back inner truss rings + diagonal X-brace every 2nd bay
    vA.set(Math.cos(a0) * trussInnerR, Math.sin(a0) * trussInnerR, -1.05);
    vB.set(Math.cos(a0) * trussInnerR, Math.sin(a0) * trussInnerR, 1.05);
    wheelParts.push({ geometry: cylUnit, color: 0xd8e5f0, matrix: makeBetweenMatrix(vA, vB, 0.065) });

    if (i % 2 === 0) {
      vA.set(Math.cos(a0) * midRingR, Math.sin(a0) * midRingR, -1.05);
      vB.set(Math.cos(a1) * midRingR, Math.sin(a1) * midRingR, 1.05);
      wheelParts.push({ geometry: cylUnit, color: 0xd2e1ee, matrix: makeBetweenMatrix(vA, vB, 0.055) });
    }

    // Detailed Windowed Pastel Gondola with hanging steel suspension brackets!
    // Built as a sleek panoramic capsule centered on the pivot axle so it reads cleanly at all 360° of rotation
    const gCol = gondolaColors[i % gondolaColors.length];
    // Axle crossbar between the two outer rims
    vA.set(cx, cy, -1.05);
    vB.set(cx, cy, 1.05);
    wheelParts.push({ geometry: cylUnit, color: 0x9aa9b8, matrix: makeBetweenMatrix(vA, vB, 0.08) });

    // Twin steel suspension hanger brackets & frame clamps
    pushWheelPart(boxUnit, cx, cy, -0.84, 0.14, 1.38, 0.12, 0xd4e0ec, a0);
    pushWheelPart(boxUnit, cx, cy, 0.84, 0.14, 1.38, 0.12, 0xd4e0ec, a0);

    // Sculpted pastel cabin body (radial-aligned capsule shell)
    const rxDir = Math.cos(a0);
    const ryDir = Math.sin(a0);
    pushWheelPart(boxUnit, cx - rxDir * 0.24, cy - ryDir * 0.24, 0, 0.72, 1.24, 1.56, gCol, a0);
    // Recessed dark-teal panoramic cabin windows band
    pushWheelPart(boxUnit, cx + rxDir * 0.16, cy + ryDir * 0.16, 0, 0.44, 1.12, 1.44, 0x1a4d61, a0);
    // Crisp white overhanging canopy cap
    pushWheelPart(boxUnit, cx + rxDir * 0.44, cy + ryDir * 0.44, 0, 0.18, 1.38, 1.7, 0xfbfdff, a0);
    // Subtle dark keel trim under cabin
    pushWheelPart(boxUnit, cx - rxDir * 0.62, cy - ryDir * 0.62, 0, 0.14, 0.98, 1.34, 0xdbe6f0, a0);
  }

  const ferrisWheelGeo = mergePbrColoredGeometries(wheelParts);
  const ferrisWheelMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: steelPbr.colorMap,
    roughnessMap: steelPbr.roughnessMap,
    bumpMap: steelPbr.bumpMap,
    bumpScale: 0.032,
    roughness: 0.92,
    metalness: 0.42
  });
  const ferrisWheelMesh = new THREE.Mesh(ferrisWheelGeo, ferrisWheelMat);
  ferrisWheelMesh.name = 'CoastalFerrisWheelAAA';
  ferrisWheelMesh.position.set(fwX, fwHubY, fwZ);
  ferrisWheelMesh.rotation.y = fwRotY;
  ferrisWheelMesh.castShadow = true;
  ferrisWheelMesh.receiveShadow = true;
  disposables.push(ferrisWheelGeo, ferrisWheelMat);

  // Dispose temporary unit primitives
  boxUnit.dispose();
  cylUnit.dispose();
  coneUnit.dispose();
  pyramidRoof.dispose();
  outerRimTorus.dispose();
  trussRimTorus.dispose();
  midRimTorus.dispose();
  hubDrum.dispose();
  hubFlange.dispose();

  return { parkMesh, ferrisWheelMesh, disposables };
}
