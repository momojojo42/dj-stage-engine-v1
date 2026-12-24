import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface ProceduralPbrMapSet {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  metalnessMap?: THREE.CanvasTexture;
  dispose: () => void;
}

export interface PbrColoredGeoPart {
  geometry: THREE.BufferGeometry;
  color: THREE.Color | number;
  matrix?: THREE.Matrix4;
  topColor?: THREE.Color | number;
  /** Optional bottom-to-top AO multiplier at minY (e.g. 0.72 darkens underside by 28%). */
  aoBottom?: number;
  /** Optional UV scale applied to this part's UVs before merging. */
  uvScale?: readonly [number, number];
  /** Optional UV offset applied after uvScale before merging. */
  uvOffset?: readonly [number, number];
}

/** Coachwork PBR UV band for glossy automotive fiberglass panels (roughness ~0.14..0.20). */
export const COACHWORK_UV_BODY: {
  uvScale: readonly [number, number];
  uvOffset: readonly [number, number];
} = {
  uvScale: [1.0, 0.6],
  uvOffset: [0.0, 0.04]
};

/** Coachwork PBR UV band for matte stitched leather seats & dark chassis bogies (roughness ~0.78). */
export const COACHWORK_UV_MATTE: {
  uvScale: readonly [number, number];
  uvOffset: readonly [number, number];
} = {
  uvScale: [1.0, 0.2],
  uvOffset: [0.0, 0.77]
};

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

/** Seamless tileable 2D value noise over u, v in [0, 1]. */
function periodicNoise2D(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = quintic(x - ix);
  const fy = quintic(y - iy);

  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x1, y0, seed);
  const n01 = hash2D(x0, y1, seed);
  const n11 = hash2D(x1, y1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/** Multi-octave seamless periodic FBM noise in [0, 1]. */
function periodicFbm2D(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise2D(u, v, period, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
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
    throw new Error('[Coaster3D] Failed to acquire 2D canvas context for procedural PBR texture');
  }
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1. Weathered Painted Coaster Steel PBR (512x512):
 * Micro-paint grain, bolted flange joints, rivet heads, sunlit edge wear & metallic sheen
 * (effective roughness 0.24..0.56). Neutral-bright color map preserves vibrant vertex colors.
 */
export function createWeatheredSteelPbrMaps(): ProceduralPbrMapSet {
  const [colCanvas, colCtx] = makeCanvas();
  const [rghCanvas, rghCtx] = makeCanvas();
  const [bmpCanvas, bmpCtx] = makeCanvas();

  const colImg = colCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rghImg = rghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const bmpImg = bmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const cData = colImg.data;
  const rData = rghImg.data;
  const bData = bmpImg.data;

  // 4 horizontal bolted flange joint bands & 16 rivets per flange row
  const flangeRows = [64, 192, 320, 448];
  const rivetSpacing = 32;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    // Distance to nearest horizontal bolted flange seam
    let minFlangeDy = 999;
    let signedFlangeDy = 0;
    for (let f = 0; f < flangeRows.length; f++) {
      let dy = y - flangeRows[f];
      if (dy > TEX_SIZE * 0.5) dy -= TEX_SIZE;
      if (dy < -TEX_SIZE * 0.5) dy += TEX_SIZE;
      if (Math.abs(dy) < minFlangeDy) {
        minFlangeDy = Math.abs(dy);
        signedFlangeDy = dy;
      }
    }

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      const weather = periodicFbm2D(u, v, 6, 3, 101);
      const grain = periodicNoise2D(u, v, 64, 211);
      const brushed = periodicNoise2D(u * 0.25, v * 2.0, 32, 307);

      // Base painted steel: bright neutral so golden/coral vertex colors stay rich & crisp
      let lum = 238 + (weather - 0.5) * 18 + (grain - 0.5) * 9 + (brushed - 0.5) * 6;
      // Target effective roughness 0.24..0.56 -> bytes ~61..143
      let rough = 0.34 + (weather - 0.5) * 0.14 + (grain - 0.5) * 0.05;
      let bump = 128 + (grain - 0.5) * 16 + (brushed - 0.5) * 10;

      // Subtle vertical lap-weld seams at x = 128 and x = 384
      const vSeamDist = Math.min(Math.abs(x - 128), Math.abs(x - 384));
      if (vSeamDist < 3) {
        const t = 1 - vSeamDist / 3;
        lum -= t * 22;
        rough += t * 0.12;
        bump -= t * 42;
      } else if (vSeamDist < 6) {
        const t = 1 - (vSeamDist - 3) / 3;
        lum += t * 8;
        rough -= t * 0.05;
        bump += t * 14;
      }

      // Horizontal bolted flange joint groove + metallic worn bevel + flange collar band
      if (minFlangeDy < 2.2) {
        const groove = 1 - minFlangeDy / 2.2;
        lum -= groove * 48;
        rough = Math.min(0.56, rough + groove * 0.18);
        bump -= groove * 88;
      } else if (minFlangeDy < 5.5) {
        // Metallic edge-wear highlight lip adjacent to flange seam
        const lip = 1 - (minFlangeDy - 2.2) / 3.3;
        const sunSign = signedFlangeDy < 0 ? 1.0 : 0.45;
        lum += lip * 15 * sunSign;
        rough = Math.max(0.24, rough - lip * 0.1);
        bump += lip * 26;
      } else if (minFlangeDy < 18) {
        // Slight raised steel flange plate collar flanking the seam
        lum += 4;
        bump += 12;
      }

      // Circular rivets flanking both sides of every flange seam (at signed dy = ±11px)
      const rivetDy = Math.abs(Math.abs(signedFlangeDy) - 11);
      if (rivetDy < 5.5) {
        const rx = ((x + rivetSpacing * 0.5) % rivetSpacing) - rivetSpacing * 0.5;
        const rDist = Math.hypot(rx, rivetDy);
        if (rDist < 3.6) {
          const dome = Math.sqrt(Math.max(0, 1 - (rDist / 3.6) * (rDist / 3.6)));
          lum += dome * 18 - (1 - dome) * 10;
          rough = Math.max(0.24, 0.25 + (1 - dome) * 0.12);
          bump = Math.min(255, bump + dome * 96);
        } else if (rDist < 5.2) {
          // Micro AO halo around bolt head
          const halo = 1 - (rDist - 3.6) / 1.6;
          lum -= halo * 22;
          rough = Math.min(0.56, rough + halo * 0.1);
          bump -= halo * 24;
        }
      }

      // Sunlit paint-wear micro-specks near seams for authentic metallic glint
      if (minFlangeDy < 22 && weather > 0.64 && grain > 0.68) {
        lum += 12;
        rough = Math.max(0.24, rough - 0.09);
      }

      const cVal = clampByte(lum);
      const rVal = clampByte(THREE.MathUtils.clamp(rough, 0.24, 0.56) * 255);
      const bVal = clampByte(bump);

      // Slight warm tint in weathered dust crevices, crisp neutral on sunlit steel
      cData[idx] = clampByte(cVal + 2);
      cData[idx + 1] = cVal;
      cData[idx + 2] = clampByte(cVal - 2);
      cData[idx + 3] = 255;

      rData[idx] = rVal;
      rData[idx + 1] = rVal;
      rData[idx + 2] = rVal;
      rData[idx + 3] = 255;

      bData[idx] = bVal;
      bData[idx + 1] = bVal;
      bData[idx + 2] = bVal;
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
 * 2. Architectural Coastal Resort Facade PBR (512x512):
 * Sunlit cream/limestone plaster walls (roughness 0.85, metalness 0.02),
 * recessed dark-teal reflective glass window grids (roughness 0.08, metalness 0.35),
 * horizontal cantilevered balcony ledges, and soft window-frame AO shadow lines.
 */
export function createCoastalFacadePbrMaps(): ProceduralPbrMapSet {
  const [colCanvas, colCtx] = makeCanvas();
  const [rghCanvas, rghCtx] = makeCanvas();
  const [metCanvas, metCtx] = makeCanvas();
  const [bmpCanvas, bmpCtx] = makeCanvas();

  const colImg = colCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rghImg = rghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const metImg = metCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const bmpImg = bmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const cData = colImg.data;
  const rData = rghImg.data;
  const mData = metImg.data;
  const bData = bmpImg.data;

  // 4 floors x 4 window bays per 512x512 tile (128px per cell)
  const cell = 128;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    const cy = y % cell; // 0 = top of floor, 127 = bottom of floor

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const cx = x % cell;
      const idx = (y * TEX_SIZE + x) * 4;

      const plaster = periodicFbm2D(u, v, 8, 3, 509);
      const fine = periodicNoise2D(u, v, 64, 613);

      // Default: sunlit cream-limestone coastal stucco
      let cr = 242 + (plaster - 0.5) * 14 + (fine - 0.5) * 7;
      let cg = 235 + (plaster - 0.5) * 14 + (fine - 0.5) * 7;
      let cb = 223 + (plaster - 0.5) * 12 + (fine - 0.5) * 6;
      let rough = 0.85 + (plaster - 0.5) * 0.07;
      let metal = 0.02;
      let bump = 178 + (plaster - 0.5) * 18 + (fine - 0.5) * 10;

      // Horizontal balcony / floor slab cornice ledge (cy = 104..122) + underside AO shadow (cy = 122..127 & 0..10)
      if (cy >= 104 && cy <= 122) {
        const ledgeTop = cy < 109 ? 1.0 : 0.0;
        const ledgeBottom = cy > 118 ? 1.0 : 0.0;
        cr = 248 - ledgeBottom * 30 + ledgeTop * 6;
        cg = 244 - ledgeBottom * 28 + ledgeTop * 6;
        cb = 238 - ledgeBottom * 22 + ledgeTop * 5;
        rough = 0.82;
        metal = 0.03;
        bump = 236 - ledgeBottom * 24 + ledgeTop * 14;
      } else if (cy > 122 || cy < 11) {
        // Soft architectural AO shadow cast beneath every balcony ledge
        const shadowDist = cy > 122 ? (cy - 122) / 6 : (11 - cy) / 11;
        const ao = cy > 122 ? 0.84 - shadowDist * 0.08 : 0.78 + (1 - shadowDist) * 0.22;
        cr *= ao;
        cg *= ao;
        cb *= ao * 1.02; // Cool sky tint in architectural shadow
        bump -= (1 - ao) * 28;
      }

      // Subtle vertical pilaster seam between window bays
      if (cx < 5 || cx > cell - 6) {
        cr += 4;
        cg += 3;
        cb += 2;
        bump += 10;
      }

      // Recessed Window Opening: cx in [18..110], cy in [20..94]
      const inOuterWin = cx >= 14 && cx <= 114 && cy >= 16 && cy <= 98;
      const inReveal = cx >= 18 && cx <= 110 && cy >= 20 && cy <= 94;
      const inGlass = cx >= 23 && cx <= 105 && cy >= 25 && cy <= 89;

      if (inOuterWin && !inReveal) {
        // Crisp stucco window trim surround & soft outer AO line
        const topShade = cy < 20 ? 0.91 : cy > 94 ? 1.04 : 0.97;
        cr = cr * topShade;
        cg = cg * topShade;
        cb = cb * topShade;
        bump = cy > 94 ? 218 : 196;
      } else if (inReveal && !inGlass) {
        // Recessed window reveal + dark coastal bronze aluminum frame + top lintel shadow
        const isFrame = cx >= 20 && cx <= 108 && cy >= 22 && cy <= 92;
        if (isFrame) {
          cr = 44;
          cg = 58;
          cb = 68;
          rough = 0.36;
          metal = 0.48;
          bump = 132;
        } else {
          // Deep shaded plaster reveal with strong AO
          const revealAo = cy < 25 ? 0.62 : 0.76;
          cr *= revealAo;
          cg *= revealAo;
          cb *= revealAo * 1.05;
          rough = 0.88;
          bump = 96;
        }
      } else if (inGlass) {
        // Center vertical mullion & upper transom bar
        const onVertMullion = Math.abs(cx - 64) <= 2;
        const onHorizMullion = Math.abs(cy - 44) <= 1.5;
        if (onVertMullion || onHorizMullion) {
          cr = 48;
          cg = 64;
          cb = 76;
          rough = 0.34;
          metal = 0.46;
          bump = 128;
        } else {
          // Mirror-smooth recessed dark-teal reflective glass pane!
          const gx = (cx - 23) / 82;
          const gy = (cy - 25) / 64;
          const baySeed = Math.floor(x / cell) * 13 + Math.floor(y / cell) * 29;
          const bayTint = (hash2D(Math.floor(x / cell), Math.floor(y / cell), 777) - 0.5) * 14;
          // Diagonal sky reflection band across the glass
          const diagGlint = Math.exp(-Math.pow((gx - gy * 0.75 - 0.18) / 0.19, 2)) * 34;
          // Soft top reveal shadow cast onto upper glass edge
          const topGlassAo = gy < 0.14 ? 0.68 + (gy / 0.14) * 0.32 : 1.0;
          // Subtle warm resort room glow in occasional lower window corners
          const warmInterior = baySeed % 5 === 0 && gy > 0.52 ? (gy - 0.52) * 32 : 0;

          cr = (24 + gy * 18 + diagGlint * 0.82 + warmInterior * 1.1 + bayTint * 0.5) * topGlassAo;
          cg = (74 + gy * 34 + diagGlint * 0.96 + warmInterior * 0.75 + bayTint * 0.7) * topGlassAo;
          cb = (92 + gy * 42 + diagGlint * 1.05 + bayTint * 0.8) * topGlassAo;

          rough = 0.08 + (fine - 0.5) * 0.02;
          metal = 0.35;
          bump = 52;
        }
      }

      cData[idx] = clampByte(cr);
      cData[idx + 1] = clampByte(cg);
      cData[idx + 2] = clampByte(cb);
      cData[idx + 3] = 255;

      const rVal = clampByte(THREE.MathUtils.clamp(rough, 0.06, 0.95) * 255);
      const mVal = clampByte(THREE.MathUtils.clamp(metal, 0.0, 1.0) * 255);
      const bVal = clampByte(bump);

      rData[idx] = rVal;
      rData[idx + 1] = rVal;
      rData[idx + 2] = rVal;
      rData[idx + 3] = 255;

      mData[idx] = mVal;
      mData[idx + 1] = mVal;
      mData[idx + 2] = mVal;
      mData[idx + 3] = 255;

      bData[idx] = bVal;
      bData[idx + 1] = bVal;
      bData[idx + 2] = bVal;
      bData[idx + 3] = 255;
    }
  }

  colCtx.putImageData(colImg, 0, 0);
  rghCtx.putImageData(rghImg, 0, 0);
  metCtx.putImageData(metImg, 0, 0);
  bmpCtx.putImageData(bmpImg, 0, 0);

  const colorMap = finalizeTexture(colCanvas, true, 1, 1);
  const roughnessMap = finalizeTexture(rghCanvas, false, 1, 1);
  const metalnessMap = finalizeTexture(metCanvas, false, 1, 1);
  const bumpMap = finalizeTexture(bmpCanvas, false, 1, 1);

  return {
    colorMap,
    roughnessMap,
    metalnessMap,
    bumpMap,
    dispose: () => {
      colorMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
      bumpMap.dispose();
    }
  };
}

/**
 * 3. Glossy Automotive Coaster Coachwork PBR (512x512):
 * Dual-zone atlas (flipY=true):
 *  - UV v in [0.00..0.68] (canvas y 164..511): Glossy clearcoat fiberglass coachwork
 *    (roughness ~0.14..0.19) with crisp panel seams, flush rivet dots & micro-metallic flake.
 *  - UV v in [0.74..1.00] (canvas y 0..133): Matte quilted/stitched dark seat leather & chassis
 *    (roughness ~0.78) with subtle upholstery grain.
 */
export function createCoachworkPbrMaps(): ProceduralPbrMapSet {
  const [colCanvas, colCtx] = makeCanvas();
  const [rghCanvas, rghCtx] = makeCanvas();
  const [bmpCanvas, bmpCtx] = makeCanvas();

  const colImg = colCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rghImg = rghCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const bmpImg = bmpCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const cData = colImg.data;
  const rData = rghImg.data;
  const bData = bmpImg.data;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = 1.0 - y / TEX_SIZE; // flipY = true -> canvas y=0 is UV v=1
    const isMatteZone = v >= 0.71;

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const idx = (y * TEX_SIZE + x) * 4;

      if (isMatteZone) {
        // Matte dark seat leather & mechanical bogie zone (roughness ~0.78)
        const grain = periodicNoise2D(u, v, 96, 809);
        const soft = periodicFbm2D(u, v, 16, 2, 823);
        // Subtle horizontal ribbed seat bolster stitching
        const stitchPhase = Math.abs(((y % 20) - 10) / 10);
        const isStitchGroove = stitchPhase < 0.14;

        let lum = 232 + (soft - 0.5) * 14 + (grain - 0.5) * 12;
        let rough = 0.78 + (grain - 0.5) * 0.08;
        let bump = 132 + (grain - 0.5) * 28 + Math.sin(stitchPhase * Math.PI) * 18;

        if (isStitchGroove) {
          lum -= 26;
          rough = 0.88;
          bump -= 38;
        }

        const cVal = clampByte(lum);
        const rVal = clampByte(THREE.MathUtils.clamp(rough, 0.72, 0.9) * 255);
        const bVal = clampByte(bump);

        cData[idx] = cVal;
        cData[idx + 1] = cVal;
        cData[idx + 2] = cVal;
        cData[idx + 3] = 255;

        rData[idx] = rVal;
        rData[idx + 1] = rVal;
        rData[idx + 2] = rVal;
        rData[idx + 3] = 255;

        bData[idx] = bVal;
        bData[idx + 1] = bVal;
        bData[idx + 2] = bVal;
        bData[idx + 3] = 255;
      } else {
        // Glossy automotive clearcoat fiberglass coachwork (roughness ~0.14..0.19)
        const flake = periodicNoise2D(u, v, 128, 907);
        const sheen = periodicFbm2D(u, v, 8, 2, 941);

        let lum = 248 + (sheen - 0.5) * 8 + (flake - 0.5) * 5;
        let rough = 0.15 + (sheen - 0.5) * 0.04 + (flake - 0.5) * 0.025;
        let bump = 132 + (flake - 0.5) * 6;

        // Crisp fiberglass body panel seam lines (2 vertical, 2 horizontal inside body band)
        const dVert = Math.min(Math.abs(x - 128), Math.abs(x - 384));
        const dHoriz = Math.min(Math.abs(y - 260), Math.abs(y - 420));
        const dSeam = Math.min(dVert, dHoriz);

        if (dSeam < 1.8) {
          const g = 1 - dSeam / 1.8;
          lum -= g * 34;
          rough = Math.min(0.45, rough + g * 0.24);
          bump -= g * 72;
        } else if (dSeam < 4.2) {
          const bevel = 1 - (dSeam - 1.8) / 2.4;
          lum += bevel * 6;
          bump += bevel * 14;
        }

        // Flush aerodynamic fastener rivets beside horizontal panel seams
        const rivetDy = Math.min(Math.abs(y - 249), Math.abs(y - 271), Math.abs(y - 409), Math.abs(y - 431));
        if (rivetDy < 3.4) {
          const rx = ((x + 24) % 48) - 24;
          const rd = Math.hypot(rx, rivetDy);
          if (rd < 2.6) {
            const dome = 1 - rd / 2.6;
            lum += dome * 7 - (1 - dome) * 12;
            rough = Math.max(0.12, rough - dome * 0.03);
            bump += dome * 42;
          }
        }

        // Subtle racing-pinstripe micro-sheen accent band along canvas y = 334..346
        const pinDist = Math.abs(y - 340);
        if (pinDist < 6) {
          const stripe = 1 - pinDist / 6;
          lum += stripe * 6;
          rough = Math.max(0.12, rough - stripe * 0.025);
          bump += stripe * 8;
        }

        const cVal = clampByte(lum);
        const rVal = clampByte(THREE.MathUtils.clamp(rough, 0.12, 0.48) * 255);
        const bVal = clampByte(bump);

        cData[idx] = cVal;
        cData[idx + 1] = cVal;
        cData[idx + 2] = cVal;
        cData[idx + 3] = 255;

        rData[idx] = rVal;
        rData[idx + 1] = rVal;
        rData[idx + 2] = rVal;
        rData[idx + 3] = 255;

        bData[idx] = bVal;
        bData[idx + 1] = bVal;
        bData[idx + 2] = bVal;
        bData[idx + 3] = 255;
      }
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
 * Merges colored geometries while PRESERVING `position`, `normal`, `uv`, and `color` (Float32 RGB).
 * Synthesizes triplanar box UVs for any part lacking a `uv` attribute, applies optional per-part
 * `uvScale` / `uvOffset`, and supports smooth vertical `topColor` gradients and `aoBottom` shading.
 */
export function mergePbrColoredGeometries(parts: PbrColoredGeoPart[]): THREE.BufferGeometry {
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
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    g.morphAttributes = {};
    g.clearGroups();

    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }

    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const count = pos.count;

    // Ensure valid UV attribute exists and apply optional per-part scale/offset
    let uvAttr = g.getAttribute('uv');
    const uvs = new Float32Array(count * 2);
    const sx = part.uvScale ? part.uvScale[0] : 1;
    const sy = part.uvScale ? part.uvScale[1] : 1;
    const ox = part.uvOffset ? part.uvOffset[0] : 0;
    const oy = part.uvOffset ? part.uvOffset[1] : 0;

    if (uvAttr) {
      for (let i = 0; i < count; i++) {
        uvs[i * 2] = uvAttr.getX(i) * sx + ox;
        uvs[i * 2 + 1] = uvAttr.getY(i) * sy + oy;
      }
    } else {
      for (let i = 0; i < count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        const nz = Math.abs(norm.getZ(i));
        let u = px;
        let v = py;
        if (ny >= nx && ny >= nz) {
          u = px;
          v = pz;
        } else if (nx >= nz) {
          u = pz;
          v = py;
        }
        uvs[i * 2] = u * 0.5 * sx + ox;
        uvs[i * 2 + 1] = v * 0.5 * sy + oy;
      }
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

    const colors = new Float32Array(count * 3);
    if (part.color instanceof THREE.Color) {
      baseCol.copy(part.color);
    } else {
      baseCol.set(part.color);
    }

    const useVertical = part.topColor !== undefined || part.aoBottom !== undefined;
    if (useVertical) {
      if (part.topColor !== undefined) {
        if (part.topColor instanceof THREE.Color) {
          hiCol.copy(part.topColor);
        } else {
          hiCol.set(part.topColor);
        }
      } else {
        hiCol.copy(baseCol);
      }

      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const span = Math.max(0.001, maxY - minY);
      const aoMin = part.aoBottom ?? 1.0;

      for (let i = 0; i < count; i++) {
        const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / span, 0, 1);
        tmpCol.copy(baseCol).lerp(hiCol, t);
        if (aoMin < 1.0) {
          const ao = THREE.MathUtils.lerp(aoMin, 1.0, Math.sqrt(t));
          tmpCol.multiplyScalar(ao);
        }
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
    throw new Error('[Coaster3D] mergePbrColoredGeometries returned null');
  }
  merged.computeBoundingSphere();
  return merged;
}
