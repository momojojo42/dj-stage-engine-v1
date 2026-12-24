import * as THREE from 'three';

export interface PowderCoatPbrMaps {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface StageSurfacePbrMaps {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface DdjMetalPbrMaps extends StageSurfacePbrMaps {
  anodizedRoughnessMap: THREE.CanvasTexture;
  anodizedBumpMap: THREE.CanvasTexture;
}

const TEX_SIZE = 512;

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function quintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Seamless periodic 2D value noise over u, v in [0, 1]. */
function periodicNoise2D(u: number, v: number, periodX: number, periodY: number, seed: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = quintic(x - ix);
  const fy = quintic(y - iy);

  const x0 = ((ix % periodX) + periodX) % periodX;
  const y0 = ((iy % periodY) + periodY) % periodY;
  const x1 = (x0 + 1) % periodX;
  const y1 = (y0 + 1) % periodY;

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x1, y0, seed);
  const n01 = hash2D(x0, y1, seed);
  const n11 = hash2D(x1, y1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/** Seamless periodic multi-octave FBM noise in [0, 1]. */
function periodicFbm2D(
  u: number,
  v: number,
  periodX: number,
  periodY: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = periodX;
  let py = periodY;
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise2D(u, v, px, py, seed + o * 131) * amp;
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('[StagePbrTextures] Failed to acquire 2D canvas context');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  wrapMode: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrapMode;
  tex.wrapT = wrapMode;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Scales BoxGeometry UVs proportionally to physical meter dimensions so powder-coated
 * touring aluminum grain & recessed CNC panel seams stay crisp and unstretched.
 */
export function applyWorldScaleBoxUVs(
  geo: THREE.BoxGeometry,
  width: number,
  height: number,
  depth: number,
  tileMeters = 1.6
): THREE.BoxGeometry {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!pos || !norm || !uv) return geo;

  const invTile = 1 / Math.max(0.1, tileMeters);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i) + width * 0.5;
    const y = pos.getY(i) + height * 0.5;
    const z = pos.getZ(i) + depth * 0.5;

    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x * invTile, z * invTile);
    } else if (nx >= nz) {
      uv.setXY(i, z * invTile, y * invTile);
    } else {
      uv.setXY(i, x * invTile, y * invTile);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * 1. Powder-Coated Touring Aluminum Booth PBR (512x512, Color + Roughness + Bump):
 * Matte-black powder-coated fabrication with micro-grain speckle, CNC recessed panel
 * seam lines, flush fastener dimples, and subtle brushed bare-aluminum edge wear
 * (effective roughness 0.42..0.74 when paired with roughness: 1.0, metalness: 0.35).
 */
export function createPowderCoatBoothMaps(): PowderCoatPbrMaps {
  const [colCanvas, colCtx] = makeCanvas();
  const [rghCanvas, rghCtx] = makeCanvas();
  const [bmpCanvas, bmpCtx] = makeCanvas();

  const colImg = colCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rghImg = rghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const bmpImg = bmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const cData = colImg.data;
  const rData = rghImg.data;
  const bData = bmpImg.data;

  // Recessed architectural panel seam coordinates (2x2 touring monolith grid per 512 tile)
  const seamLines = [0, 256];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    let minDy = 999;
    let signedDy = 0;
    for (let s = 0; s < seamLines.length; s++) {
      let dy = y - seamLines[s];
      if (dy > TEX_SIZE * 0.5) dy -= TEX_SIZE;
      if (dy < -TEX_SIZE * 0.5) dy += TEX_SIZE;
      if (Math.abs(dy) < minDy) {
        minDy = Math.abs(dy);
        signedDy = dy;
      }
    }

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      let minDx = 999;
      for (let s = 0; s < seamLines.length; s++) {
        let dx = x - seamLines[s];
        if (dx > TEX_SIZE * 0.5) dx -= TEX_SIZE;
        if (dx < -TEX_SIZE * 0.5) dx += TEX_SIZE;
        if (Math.abs(dx) < minDx) minDx = Math.abs(dx);
      }

      const mottle = periodicFbm2D(u, v, 4, 4, 3, 107);
      const pebble = periodicNoise2D(u, v, 128, 128, 223);
      const microSpeck = hash2D(x, y, 353);
      const brushed = periodicNoise2D(u, v, 8, 96, 419);

      // Rich touring obsidian-charcoal powder coat (reads metallic under stage lighting, never flat black)
      let cr = 18 + (mottle - 0.5) * 6 + (pebble - 0.5) * 4 + (microSpeck - 0.5) * 5;
      let cg = 22 + (mottle - 0.5) * 7 + (pebble - 0.5) * 4 + (microSpeck - 0.5) * 5;
      let cb = 29 + (mottle - 0.5) * 8 + (pebble - 0.5) * 5 + (microSpeck - 0.5) * 6;

      // Effective roughness strictly inside [0.42..0.74]
      let rough = 0.58 + (mottle - 0.5) * 0.10 + (pebble - 0.5) * 0.08 + (microSpeck - 0.5) * 0.05;
      let bump = 128 + (pebble - 0.5) * 34 + (microSpeck - 0.5) * 24 + (brushed - 0.5) * 10;

      // Recessed CNC panel seam groove + subtle brushed bare-aluminum edge-wear lip
      const minSeam = Math.min(minDx, minDy);
      if (minSeam < 2.4) {
        const groove = 1 - minSeam / 2.4;
        const ao = 1 - groove * 0.62;
        cr *= ao;
        cg *= ao;
        cb *= ao;
        rough = Math.min(0.74, rough + groove * 0.14);
        bump -= groove * 86;
      } else if (minSeam < 7.0) {
        // Subtle brushed aluminum edge wear along panel chamfers
        const wearLip = 1 - (minSeam - 2.4) / 4.6;
        const wearMod = 0.55 + 0.45 * brushed;
        const topLight = minDy < minDx && signedDy > 0 ? 1.15 : 0.85;
        const glint = wearLip * wearMod * topLight;
        cr += glint * 22;
        cg += glint * 26;
        cb += glint * 34;
        rough = Math.max(0.42, rough - glint * 0.16);
        bump += wearLip * 22;
      }

      // Counter-sunk hex touring fasteners tucked near panel corners (24px inset from seams)
      const fDx = Math.abs(minDx - 22);
      const fDy = Math.abs(minDy - 22);
      const fDist = Math.hypot(fDx, fDy);
      if (fDist < 5.0) {
        if (fDist < 2.6) {
          const cap = 1 - fDist / 2.6;
          cr += cap * 14;
          cg += cap * 17;
          cb += cap * 22;
          rough = Math.max(0.42, 0.45 + (1 - cap) * 0.12);
          bump += cap * 32;
        } else {
          const ring = 1 - (fDist - 2.6) / 2.4;
          cr *= 1 - ring * 0.4;
          cg *= 1 - ring * 0.4;
          cb *= 1 - ring * 0.4;
          rough = Math.min(0.74, rough + ring * 0.12);
          bump -= ring * 44;
        }
      }

      // Occasional crisp metallic micro-sparkle flake embedded in touring powder coat
      if (microSpeck > 0.965) {
        cr += 10;
        cg += 12;
        cb += 16;
        rough = Math.max(0.42, rough - 0.11);
      }

      cData[idx] = clampByte(cr);
      cData[idx + 1] = clampByte(cg);
      cData[idx + 2] = clampByte(cb);
      cData[idx + 3] = 255;

      const rByte = clampByte(THREE.MathUtils.clamp(rough, 0.42, 0.74) * 255);
      rData[idx] = rByte;
      rData[idx + 1] = rByte;
      rData[idx + 2] = rByte;
      rData[idx + 3] = 255;

      const bByte = clampByte(bump);
      bData[idx] = bByte;
      bData[idx + 1] = bByte;
      bData[idx + 2] = bByte;
      bData[idx + 3] = 255;
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  bmpCtx.putImageData(bmpImg, 0, 0);

  const colorMap = finalizeTexture(colCanvas, true, 1, 1);
  const roughnessMap = finalizeTexture(rghCanvas, false, 1, 1);
  const bumpMap = finalizeTexture(bmpCanvas, false, 1, 1);

  return {
    colorMap,
    roughnessMap,
    bumpMap,
    dispose: () => {
      colorMap.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    }
  };
}

/**
 * 2. Galvanized Touring Steel Truss PBR (512x512, Roughness + Bump):
 * Brushed steel extrusion striations, galvanized crystal spangle facets, circumferential
 * weld-bead grain, and diagonal rigging-strap scuff marks (roughness 0.26..0.52).
 */
export function createGalvanizedTrussMaps(): StageSurfacePbrMaps {
  const [rghCanvas, rghCtx] = makeCanvas();
  const [bmpCanvas, bmpCtx] = makeCanvas();

  const rghImg = rghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const bmpImg = bmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const rData = rghImg.data;
  const bData = bmpImg.data;

  // Periodic circumferential weld joints along tube length
  const weldRows = [96, 256, 416];

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    let minWeldDy = 999;
    for (let w = 0; w < weldRows.length; w++) {
      let dy = Math.abs(y - weldRows[w]);
      if (dy > TEX_SIZE * 0.5) dy = TEX_SIZE - dy;
      if (dy < minWeldDy) minWeldDy = dy;
    }

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      // Elongated extrusion grain running vertically along tube axis (v)
      const extrudeBrush = periodicFbm2D(u, v, 64, 6, 3, 521);
      // Galvanized zinc crystal spangle (quantized cellular FBM patches)
      const spangleRaw = periodicFbm2D(u, v, 14, 14, 3, 641);
      const spangleFacet = Math.floor(spangleRaw * 6.0) / 6.0;
      const fineGrain = periodicNoise2D(u, v, 96, 96, 733);

      // Diagonal industrial rigging scuffs
      const diagU = (u + v * 0.5) % 1.0;
      const scuffStreak = periodicNoise2D(diagU, v, 48, 8, 857);
      const scuffMask = scuffStreak > 0.78 ? (scuffStreak - 0.78) / 0.22 : 0.0;

      // Target roughness strictly [0.26..0.52]
      let rough =
        0.37 +
        (spangleFacet - 0.45) * 0.14 +
        (extrudeBrush - 0.5) * 0.09 +
        (fineGrain - 0.5) * 0.04;
      let bump =
        128 +
        (extrudeBrush - 0.5) * 34 +
        (spangleFacet - 0.45) * 24 +
        (fineGrain - 0.5) * 18;

      // Scuff marks polish through dull zinc into brighter brushed steel
      if (scuffMask > 0) {
        rough -= scuffMask * 0.09;
        bump -= scuffMask * 26;
      }

      // Raised weld-bead ripple + heat-affected rougher collar
      if (minWeldDy < 6.5) {
        const bead = Math.cos((minWeldDy / 6.5) * Math.PI * 0.5);
        const ripple = 0.72 + 0.28 * Math.sin(u * Math.PI * 36.0);
        rough += bead * 0.11;
        bump += bead * ripple * 68;
      } else if (minWeldDy < 14.0) {
        const haz = 1 - (minWeldDy - 6.5) / 7.5;
        rough += haz * 0.05;
        bump -= haz * 12;
      }

      const rByte = clampByte(THREE.MathUtils.clamp(rough, 0.26, 0.52) * 255);
      rData[idx] = rByte;
      rData[idx + 1] = rByte;
      rData[idx + 2] = rByte;
      rData[idx + 3] = 255;

      const bByte = clampByte(bump);
      bData[idx] = bByte;
      bData[idx + 1] = bByte;
      bData[idx + 2] = bByte;
      bData[idx + 3] = 255;
    }
  }

  rghCtx.putImageData(rghImg, 0, 0);
  bmpCtx.putImageData(bmpImg, 0, 0);

  const roughnessMap = finalizeTexture(rghCanvas, false, 1, 3);
  const bumpMap = finalizeTexture(bmpCanvas, false, 1, 3);

  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    }
  };
}

/**
 * 3. Pioneer DDJ-400 Metal PBR Library (512x512, Roughness + Bump):
 * - `roughnessMap` / `bumpMap`: Fine concentric lathe-turned radial spun-metal
 *   grooves centered at UV (0.5, 0.5) for DDJ-400 jog-wheel platters.
 * - `anodizedRoughnessMap` / `anodizedBumpMap`: Fine horizontal brushed anodized
 *   aluminum grain for the DDJ-400 deck plate and brushed aluminum laptop unibody.
 */
export function createDdjMetalMaps(): DdjMetalPbrMaps {
  const [platterRghCanvas, platterRghCtx] = makeCanvas();
  const [platterBmpCanvas, platterBmpCtx] = makeCanvas();
  const [anodRghCanvas, anodRghCtx] = makeCanvas();
  const [anodBmpCanvas, anodBmpCtx] = makeCanvas();

  const pRghImg = platterRghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const pBmpImg = platterBmpCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const aRghImg = anodRghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const aBmpImg = anodBmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const prData = pRghImg.data;
  const pbData = pBmpImg.data;
  const arData = aRghImg.data;
  const abData = aBmpImg.data;

  const half = TEX_SIZE * 0.5;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const dy = (y - half) / half;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const dx = (x - half) / half;
      const idx = (y * TEX_SIZE + x) * 4;

      // --- A. Radial concentric spun-metal jog-wheel platter ---
      const radius = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      // Multi-frequency concentric CNC lathe grooves
      const fineGroove = Math.sin(radius * 260.0);
      const midGroove = Math.sin(radius * 92.0 + 0.7);
      const latheNoise = periodicNoise2D(radius * 0.85, 0.25, 64, 4, 911);

      // Subtle spun-metal anisotropic bowtie highlight modulation (2-lobe radial sheen)
      const anisoBowtie = Math.cos(angle * 2.0 + 0.6) * 0.5 + 0.5;
      // Outer machined finger-grip knurling ring near platter edge (radius 0.84..0.98)
      const edgeRing = THREE.MathUtils.smoothstep(radius, 0.82, 0.90);
      const knurl = Math.sin(angle * 96.0) * edgeRing;

      // Normalized around 0.76..1.0 so paired with material roughness: 0.22 -> effective ~0.17..0.22
      const platterRough =
        0.86 +
        (0.5 - anisoBowtie) * 0.14 +
        fineGroove * 0.045 +
        (latheNoise - 0.5) * 0.08 +
        edgeRing * 0.06;
      const platterBump =
        128 +
        fineGroove * 34 +
        midGroove * 14 +
        (latheNoise - 0.5) * 26 +
        knurl * 42;

      const prByte = clampByte(THREE.MathUtils.clamp(platterRough, 0.70, 1.0) * 255);
      prData[idx] = prByte;
      prData[idx + 1] = prByte;
      prData[idx + 2] = prByte;
      prData[idx + 3] = 255;

      const pbByte = clampByte(platterBump);
      pbData[idx] = pbByte;
      pbData[idx + 1] = pbByte;
      pbData[idx + 2] = pbByte;
      pbData[idx + 3] = 255;

      // --- B. Linear brushed anodized aluminum (deck faceplate & laptop unibody) ---
      const brushLine = periodicFbm2D(u, v, 6, 128, 3, 977);
      const microBead = periodicNoise2D(u, v, 128, 128, 1013);
      const subtleWave = periodicNoise2D(u, v, 4, 16, 1091);

      const anodRough =
        0.82 +
        (brushLine - 0.5) * 0.22 +
        (microBead - 0.5) * 0.08 +
        (subtleWave - 0.5) * 0.08;
      const anodBump = 128 + (brushLine - 0.5) * 52 + (microBead - 0.5) * 18;

      const arByte = clampByte(THREE.MathUtils.clamp(anodRough, 0.65, 1.0) * 255);
      arData[idx] = arByte;
      arData[idx + 1] = arByte;
      arData[idx + 2] = arByte;
      arData[idx + 3] = 255;

      const abByte = clampByte(anodBump);
      abData[idx] = abByte;
      abData[idx + 1] = abByte;
      abData[idx + 2] = abByte;
      abData[idx + 3] = 255;
    }
  }

  platterRghCtx.putImageData(pRghImg, 0, 0);
  platterBmpCtx.putImageData(pBmpImg, 0, 0);
  anodRghCtx.putImageData(aRghImg, 0, 0);
  anodBmpCtx.putImageData(aBmpImg, 0, 0);

  const roughnessMap = finalizeTexture(platterRghCanvas, false, 1, 1, THREE.ClampToEdgeWrapping);
  const bumpMap = finalizeTexture(platterBmpCanvas, false, 1, 1, THREE.ClampToEdgeWrapping);
  const anodizedRoughnessMap = finalizeTexture(anodRghCanvas, false, 2, 2);
  const anodizedBumpMap = finalizeTexture(anodBmpCanvas, false, 2, 2);

  return {
    roughnessMap,
    bumpMap,
    anodizedRoughnessMap,
    anodizedBumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
      anodizedRoughnessMap.dispose();
      anodizedBumpMap.dispose();
    }
  };
}
