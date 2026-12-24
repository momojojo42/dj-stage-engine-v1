import * as THREE from 'three';

export interface CharacterPbrMaps {
  map?: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export interface BrushedHeadphoneMaps {
  metalRoughnessMap: THREE.CanvasTexture;
  metalBumpMap: THREE.CanvasTexture;
  padRoughnessMap: THREE.CanvasTexture;
  padBumpMap: THREE.CanvasTexture;
}

export interface FlightCaseTolexMaps {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  grilleBumpMap: THREE.CanvasTexture;
}

const TEX_SIZE = 512;

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Seamless tileable 2D value noise with integer period `period`. */
function tileNoise2d(x: number, y: number, period: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;

  const a = hash2d(ix, iy);
  const b = hash2d(ix1, iy);
  const c = hash2d(ix, iy1);
  const d = hash2d(ix1, iy1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function tileFbm2d(u: number, v: number, baseFreq: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * tileNoise2d(u * freq, v * freq, freq);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return val / norm;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function createGrayscaleTexture(
  pixelFn: (x: number, y: number, u: number, v: number) => number,
  opts?: { repeatX?: number; repeatY?: number; srgb?: boolean }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const data = img.data;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const g = clampByte(pixelFn(x, y, u, v));
      const idx = (y * TEX_SIZE + x) * 4;
      data[idx] = g;
      data[idx + 1] = g;
      data[idx + 2] = g;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(opts?.repeatX ?? 1, opts?.repeatY ?? 1);
  tex.colorSpace = opts?.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Checks whether a BufferGeometry already has non-degenerate UVs.
 * If missing or all-zero, converts indexed geometry to non-indexed (preserving
 * `groups` and smooth vertex normals) and injects crisp, seam-free per-triangle
 * triplanar box-projected UVs scaled in world/local meters.
 */
export function ensureBoxUvs(
  geo: THREE.BufferGeometry,
  uvScale = 2.6
): THREE.BufferGeometry {
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return geo;

  const existingUv = geo.getAttribute('uv');
  if (existingUv && existingUv.count === posAttr.count) {
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    const step = Math.max(1, Math.floor(existingUv.count / 96));
    for (let i = 0; i < existingUv.count; i += step) {
      const u = existingUv.getX(i);
      const v = existingUv.getY(i);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if (maxU - minU > 1e-3 || maxV - minV > 1e-3) {
      return geo;
    }
  }

  const target = geo.index ? geo.toNonIndexed() : geo;
  if (!target.getAttribute('normal')) {
    target.computeVertexNormals();
  }

  const pos = target.getAttribute('position');
  const norm = target.getAttribute('normal');
  const count = pos.count;
  const uvs = new Float32Array(count * 2);

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();

  for (let i = 0; i + 2 < count; i += 3) {
    p0.fromBufferAttribute(pos, i);
    p1.fromBufferAttribute(pos, i + 1);
    p2.fromBufferAttribute(pos, i + 2);
    e1.subVectors(p1, p0);
    e2.subVectors(p2, p0);
    faceN.crossVectors(e1, e2);

    if (faceN.lengthSq() < 1e-12 && norm) {
      faceN.set(
        norm.getX(i) + norm.getX(i + 1) + norm.getX(i + 2),
        norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2),
        norm.getZ(i) + norm.getZ(i + 1) + norm.getZ(i + 2)
      );
    }

    const ax = Math.abs(faceN.x);
    const ay = Math.abs(faceN.y);
    const az = Math.abs(faceN.z);

    if (ax >= ay && ax >= az) {
      // X-dominant face -> project (Z, Y) so vertical V aligns with height
      uvs[i * 2] = p0.z * uvScale;
      uvs[i * 2 + 1] = p0.y * uvScale;
      uvs[(i + 1) * 2] = p1.z * uvScale;
      uvs[(i + 1) * 2 + 1] = p1.y * uvScale;
      uvs[(i + 2) * 2] = p2.z * uvScale;
      uvs[(i + 2) * 2 + 1] = p2.y * uvScale;
    } else if (az >= ax && az >= ay) {
      // Z-dominant face -> project (X, Y) so vertical V aligns with height
      uvs[i * 2] = p0.x * uvScale;
      uvs[i * 2 + 1] = p0.y * uvScale;
      uvs[(i + 1) * 2] = p1.x * uvScale;
      uvs[(i + 1) * 2 + 1] = p1.y * uvScale;
      uvs[(i + 2) * 2] = p2.x * uvScale;
      uvs[(i + 2) * 2 + 1] = p2.y * uvScale;
    } else {
      // Y-dominant face (top/bottom) -> project (X, Z)
      uvs[i * 2] = p0.x * uvScale;
      uvs[i * 2 + 1] = p0.z * uvScale;
      uvs[(i + 1) * 2] = p1.x * uvScale;
      uvs[(i + 1) * 2 + 1] = p1.z * uvScale;
      uvs[(i + 2) * 2] = p2.x * uvScale;
      uvs[(i + 2) * 2 + 1] = p2.z * uvScale;
    }
  }

  target.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return target;
}

// Lazy-cached singleton PBR texture sets (zero duplicate GPU allocations)
let cachedSkin: CharacterPbrMaps | null = null;
let cachedHair: CharacterPbrMaps | null = null;
let cachedCotton: CharacterPbrMaps | null = null;
let cachedRipstop: CharacterPbrMaps | null = null;
let cachedSneaker: CharacterPbrMaps | null = null;
let cachedHeadphone: BrushedHeadphoneMaps | null = null;
let cachedFlightCase: FlightCaseTolexMaps | null = null;

/**
 * 1. Porcelain-soft East Asian / realistic skin micro-roughness (effective 0.44-0.54
 *    when paired with material.roughness ~0.52) + subtle organic subsurface micro-bump.
 */
export function getSkinPbrMaps(): CharacterPbrMaps {
  if (cachedSkin) return cachedSkin;

  const roughnessMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      const macro = tileFbm2d(u, v, 8, 3);
      const micro = tileFbm2d(u + 0.37, v + 0.19, 48, 3);
      const pore = tileNoise2d(u * 128, v * 128, 128);
      // Normalized 0.85..0.99 so material.roughness = 0.52 yields 0.44..0.52 porcelain velvet sheen
      const r = 0.855 + macro * 0.065 + micro * 0.045 + pore * 0.025;
      return r * 255;
    },
    { repeatX: 2.2, repeatY: 2.2 }
  );

  const bumpMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      const soft = tileFbm2d(u + 0.11, v + 0.53, 32, 3);
      const fine = tileNoise2d(u * 128, v * 128, 128);
      return (0.42 + soft * 0.34 + fine * 0.24) * 255;
    },
    { repeatX: 2.2, repeatY: 2.2 }
  );

  cachedSkin = { roughnessMap, bumpMap };
  return cachedSkin;
}

/**
 * 2. Anisotropic silky longitudinal hair-strand grooves for sculpted Frost-White star-hair
 *    so angular facets catch glowing cyan & sunset rim highlights instead of flat white plaster.
 */
export function getHairStrandMaps(): CharacterPbrMaps {
  if (cachedHair) return cachedHair;

  const roughnessMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      const wave = Math.sin(u * Math.PI * 2 * 56 + tileFbm2d(u, v, 8, 2) * 3.2) * 0.5 + 0.5;
      const fineStrand = Math.sin(u * Math.PI * 2 * 140 + v * Math.PI * 2 * 2) * 0.5 + 0.5;
      const clump = tileFbm2d(u, v * 0.25, 16, 3);
      // Effective glossy-silk bands alternating along U (horizontal across vertical V strands)
      const r = 0.72 + wave * 0.14 + fineStrand * 0.07 + clump * 0.06;
      return r * 255;
    },
    { repeatX: 1.6, repeatY: 1.2 }
  );

  const bumpMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      const warp = (tileFbm2d(u, v, 8, 2) - 0.5) * 0.04;
      const major = Math.sin((u + warp) * Math.PI * 2 * 48) * 0.5 + 0.5;
      const mid = Math.sin((u - warp * 0.6) * Math.PI * 2 * 112) * 0.5 + 0.5;
      const sheenBreak = tileNoise2d(u * 64, v * 8, 64);
      return (0.18 + major * 0.44 + mid * 0.26 + sheenBreak * 0.12) * 255;
    },
    { repeatX: 1.6, repeatY: 1.2 }
  );

  cachedHair = { roughnessMap, bumpMap };
  return cachedHair;
}

/**
 * 3. Heavyweight streetwear cotton jersey fabric: woven albedo micro-tone, matte roughness
 *    (effective 0.78-0.92 with material.roughness ~0.90), and knit + seam-stitch bump.
 */
export function getCottonJerseyMaps(): CharacterPbrMaps {
  if (cachedCotton) return cachedCotton;

  const stitchMask = (x: number, y: number): number => {
    // Subtle twin-needle coverstitch seam bands spaced cleanly across tile
    const nearSeamY = Math.abs((y % 256) - 128) <= 2;
    const dashX = (x % 12) < 7;
    return nearSeamY && dashX ? 1.0 : 0.0;
  };

  const map = createGrayscaleTexture(
    (x, y, u, v) => {
      // Interlocking jersey V-knit wale micro-tone (stays near-white 234..255 to multiply cleanly)
      const wale = Math.sin(u * Math.PI * 2 * 128) * 0.5 + 0.5;
      const course = Math.sin((v + ((x & 2) ? 0.004 : 0)) * Math.PI * 2 * 128) * 0.5 + 0.5;
      const slub = tileFbm2d(u, v, 16, 3);
      const stitch = stitchMask(x, y);
      const tone = 236 + wale * 7 + course * 5 + slub * 7 - stitch * 12;
      return tone;
    },
    { repeatX: 2.4, repeatY: 2.4, srgb: true }
  );

  const roughnessMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const weave =
        (Math.sin(u * Math.PI * 2 * 128) * Math.sin(v * Math.PI * 2 * 128)) * 0.5 + 0.5;
      const fuzz = tileFbm2d(u, v, 24, 3);
      const stitch = stitchMask(x, y);
      // 0.86..0.995 -> multiplied by roughness 0.90 gives strictly matte 0.77..0.90
      return (0.86 + weave * 0.055 + fuzz * 0.065 - stitch * 0.03) * 255;
    },
    { repeatX: 2.4, repeatY: 2.4 }
  );

  const bumpMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const wale = Math.sin(u * Math.PI * 2 * 128) * 0.5 + 0.5;
      const course = Math.sin((v + ((x & 2) ? 0.004 : 0)) * Math.PI * 2 * 128) * 0.5 + 0.5;
      const softFold = tileFbm2d(u, v, 8, 3);
      const stitch = stitchMask(x, y);
      return (0.24 + wale * 0.28 + course * 0.24 + softFold * 0.16 + stitch * 0.22) * 255;
    },
    { repeatX: 2.4, repeatY: 2.4 }
  );

  cachedCotton = { map, roughnessMap, bumpMap };
  return cachedCotton;
}

/**
 * 4. Techwear parachute nylon ripstop cargo weave: authentic reinforced cross-hatch
 *    ripstop micro-grid + fine diagonal twill + subtle drape crease sheen (effective 0.62-0.78).
 */
export function getRipstopCargoMaps(): CharacterPbrMaps {
  if (cachedRipstop) return cachedRipstop;

  const ripstopGrid = (x: number, y: number): number => {
    const gx = x % 16;
    const gy = y % 16;
    const ribX = gx === 0 || gx === 1 ? 1.0 : 0.0;
    const ribY = gy === 0 || gy === 1 ? 1.0 : 0.0;
    return Math.max(ribX, ribY);
  };

  const roughnessMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const grid = ripstopGrid(x, y);
      const microWeave = Math.sin((x + y) * 0.785) * 0.5 + 0.5;
      const crease = tileFbm2d(u, v, 8, 3);
      // Reinforced nylon ribs catch slightly crisper specular sheen; cells stay satin-matte
      const r = 0.84 + microWeave * 0.05 + crease * 0.10 - grid * 0.09;
      return r * 255;
    },
    { repeatX: 2.5, repeatY: 2.5 }
  );

  const bumpMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const grid = ripstopGrid(x, y);
      const warp = Math.sin(x * Math.PI * 0.5) * 0.5 + 0.5;
      const weft = Math.sin(y * Math.PI * 0.5) * 0.5 + 0.5;
      const crease = tileFbm2d(u + 0.2, v + 0.4, 8, 3);
      return (0.28 + grid * 0.34 + warp * 0.11 + weft * 0.11 + crease * 0.16) * 255;
    },
    { repeatX: 2.5, repeatY: 2.5 }
  );

  cachedRipstop = { roughnessMap, bumpMap };
  return cachedRipstop;
}

/**
 * 5. Designer sneaker perforated full-grain leather + rubber midsole micro-stipple.
 */
export function getSneakerLeatherMaps(): CharacterPbrMaps {
  if (cachedSneaker) return cachedSneaker;

  const perfCell = (x: number, y: number): number => {
    // Subtle micro-perforation dot matrix + fine pebble grain
    const cx = ((x + (y & 16 ? 8 : 0)) % 16) - 8;
    const cy = (y % 16) - 8;
    const d2 = cx * cx + cy * cy;
    return d2 < 3.2 ? 1.0 : 0.0;
  };

  const roughnessMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const pebble = tileFbm2d(u, v, 32, 3);
      const stipple = tileNoise2d(u * 96, v * 96, 96);
      const perf = perfCell(x, y);
      return (0.76 + pebble * 0.12 + stipple * 0.06 + perf * 0.08) * 255;
    },
    { repeatX: 3.0, repeatY: 3.0 }
  );

  const bumpMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const pebble = tileFbm2d(u + 0.15, v + 0.35, 32, 3);
      const stipple = tileNoise2d(u * 96, v * 96, 96);
      const perf = perfCell(x, y);
      return (0.45 + pebble * 0.32 + stipple * 0.14 - perf * 0.34) * 255;
    },
    { repeatX: 3.0, repeatY: 3.0 }
  );

  cachedSneaker = { roughnessMap, bumpMap };
  return cachedSneaker;
}

/**
 * 6. Anodized brushed aluminum (headphones, chain, buckles, mic, 3-axis cinema gimbal)
 *    + stitched leatherette earpad grain.
 */
export function getBrushedHeadphoneMaps(): BrushedHeadphoneMaps {
  if (cachedHeadphone) return cachedHeadphone;

  const metalRoughnessMap = createGrayscaleTexture(
    (_x, y, u, v) => {
      const streak = hash2d(Math.floor(y * 0.8), 7.3);
      const fineBrush = tileNoise2d(u * 8, v * 128, 128);
      const sheen = tileFbm2d(u, v, 12, 2);
      return (0.70 + streak * 0.14 + fineBrush * 0.10 + sheen * 0.06) * 255;
    },
    { repeatX: 2.0, repeatY: 2.0 }
  );

  const metalBumpMap = createGrayscaleTexture(
    (_x, y, u, v) => {
      const streak = hash2d(Math.floor(y * 0.9), 3.1);
      const fineBrush = tileNoise2d(u * 12, v * 160, 160);
      return (0.34 + streak * 0.36 + fineBrush * 0.30) * 255;
    },
    { repeatX: 2.0, repeatY: 2.0 }
  );

  const padRoughnessMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const grain = tileFbm2d(u, v, 40, 3);
      const stitch = Math.abs((y % 128) - 64) <= 1 && (x % 10) < 6 ? 1.0 : 0.0;
      return (0.82 + grain * 0.14 - stitch * 0.08) * 255;
    },
    { repeatX: 3.0, repeatY: 3.0 }
  );

  const padBumpMap = createGrayscaleTexture(
    (x, y, u, v) => {
      const grain = tileFbm2d(u + 0.3, v + 0.7, 40, 3);
      const crease = tileFbm2d(u, v, 12, 2);
      const stitch = Math.abs((y % 128) - 64) <= 1 && (x % 10) < 6 ? 1.0 : 0.0;
      return (0.30 + grain * 0.42 + crease * 0.18 + stitch * 0.24) * 255;
    },
    { repeatX: 3.0, repeatY: 3.0 }
  );

  cachedHeadphone = {
    metalRoughnessMap,
    metalBumpMap,
    padRoughnessMap,
    padBumpMap
  };
  return cachedHeadphone;
}

/**
 * 7. Pebble-grain touring roadcase Tolex leatherette + perforated acoustic speaker grille bump
 *    for Stage Left & Stage Right touring hardware & VJ console.
 */
export function getFlightCaseTolexMaps(): FlightCaseTolexMaps {
  if (cachedFlightCase) return cachedFlightCase;

  const roughnessMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      // Classic touring roadcase pebble-grain ABS / Tolex leatherette
      const cell = tileFbm2d(u, v, 48, 3);
      const scuff = tileFbm2d(u + 0.41, v + 0.17, 10, 3);
      const pebblePeak = cell > 0.52 ? 0.0 : 0.12;
      return (0.74 + pebblePeak + scuff * 0.12) * 255;
    },
    { repeatX: 3.5, repeatY: 3.5 }
  );

  const bumpMap = createGrayscaleTexture(
    (_x, _y, u, v) => {
      const cell = tileFbm2d(u, v, 48, 3);
      const micro = tileNoise2d(u * 128, v * 128, 128);
      // Rounded embossed pebble domes separated by dark valleys
      const dome = Math.pow(Math.max(0, Math.min(1, (cell - 0.25) / 0.55)), 0.72);
      return (0.14 + dome * 0.70 + micro * 0.16) * 255;
    },
    { repeatX: 3.5, repeatY: 3.5 }
  );

  const grilleBumpMap = createGrayscaleTexture(
    (x, y) => {
      // Hex-staggered perforated steel sub-bass grille holes
      const row = Math.floor(y / 12);
      const cx = ((x + (row & 1 ? 6 : 0)) % 12) - 6;
      const cy = (y % 12) - 6;
      const d2 = cx * cx + cy * cy;
      return d2 < 11.5 ? 28 : 228;
    },
    { repeatX: 4.0, repeatY: 2.5 }
  );

  cachedFlightCase = { roughnessMap, bumpMap, grilleBumpMap };
  return cachedFlightCase;
}
