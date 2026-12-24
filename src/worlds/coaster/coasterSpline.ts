import * as THREE from 'three';

export interface TrackFrame {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  up: THREE.Vector3;
  right: THREE.Vector3;
  slope: number;
  bankAngle: number;
}

export interface CoasterSplineData {
  curve: THREE.CatmullRomCurve3;
  totalLength: number;
  sampleCount: number;
  frames: readonly TrackFrame[];
  sampleFrame: (u: number, out: TrackFrame) => void;
  getHeightAt: (u: number) => number;
  islandGroundHeight: (x: number, z: number) => number;
}

export const SUN_DIRECTION = new THREE.Vector3(0.54, 0.41, -0.73).normalize();

/**
 * Shared procedural coastal island terrain elevation (y <= 0 is ocean floor / bay).
 * Used by both the island terrain mesh and the coaster support pillar footing solver
 * so every pillar plunges cleanly into either the island soil or ocean bay.
 */
export function computeIslandHeight(x: number, z: number): number {
  // Primary lush peninsula under the northern/western side of the coaster
  const dx1 = (x + 12) / 48;
  const dz1 = (z + 30) / 36;
  const d1 = dx1 * dx1 + dz1 * dz1;

  // Secondary western green headland
  const dx2 = (x + 48) / 28;
  const dz2 = (z + 6) / 30;
  const d2 = dx2 * dx2 + dz2 * dz2;

  // Turquoise coastal cove indentation carved on the south-east side
  const dxBay = (x - 16) / 24;
  const dzBay = (z + 10) / 20;
  const bayCut = Math.exp(-(dxBay * dxBay + dzBay * dzBay) * 1.45) * 4.2;

  const ridge =
    Math.sin(x * 0.055 + 0.6) * Math.cos(z * 0.062 - 0.4) * 1.45 +
    Math.sin(x * 0.13 - z * 0.11) * 0.55;

  const h1 = Math.exp(-d1 * 1.28) * 6.8;
  const h2 = Math.exp(-d2 * 1.35) * 5.2;
  const raw = h1 + h2 + ridge * Math.min(1, (h1 + h2) * 0.25) - bayCut - 1.35;

  // Flatten the central theme-park plaza smoothly around (-6, -24) so buildings & Ferris wheel sit level
  const px = (x + 6) / 18;
  const pz = (z + 24) / 15;
  const plazaMask = Math.exp(-(px * px + pz * pz) * 1.8);
  const blended = THREE.MathUtils.lerp(raw, 2.35, plazaMask * 0.85);

  return Math.max(-5.5, blended);
}

/**
 * Builds the sweeping closed-loop 3D roller coaster spline (radius ~58m, height 12.5m..38m)
 * with pre-baked curvature-banked parallel-transport frames (zero Frenet flip artifacts!).
 */
export function createCoasterSpline(): CoasterSplineData {
  // 14 sculpted 3D control points: Hero towering crest -> High-G ocean dive -> Banked S-turns -> Camelback hills
  const controlPoints: THREE.Vector3[] = [
    new THREE.Vector3(-42, 23.0, 32),   // Ascent toward hero hill
    new THREE.Vector3(-20, 33.5, 29),   // Steep sunny climb
    new THREE.Vector3(-2, 37.8, 22),    // Iconic Hero Crest (37.8m!) over Ferris wheel & coastal park
    new THREE.Vector3(21, 28.5, 18),    // High-G steep drop plunging toward the turquoise bay
    new THREE.Vector3(44, 13.4, 12),    // Bottom of drop skimming glittering ocean spray
    new THREE.Vector3(59, 17.8, -14),   // Sweeping banked ocean turn east
    new THREE.Vector3(48, 25.2, -40),   // High banked turn over sparkling waves
    new THREE.Vector3(22, 14.2, -52),   // Low surf dip on north bay
    new THREE.Vector3(-6, 27.6, -56),   // Airtime camelback hill 1 over north peninsula
    new THREE.Vector3(-34, 15.8, -48),  // Valley over lush coastal forest
    new THREE.Vector3(-56, 26.8, -26),  // Airtime camelback hill 2
    new THREE.Vector3(-60, 15.0, 0),    // Sweeping banked west headland turn
    new THREE.Vector3(-54, 18.2, 22)    // Pull-up back into hero climb
  ];

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal', 0.5);
  const sampleCount = 512;
  const totalLength = curve.getLength();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const rawBank = new Float32Array(sampleCount);
  const smoothBank = new Float32Array(sampleCount);

  const positions: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const u = i / sampleCount;
    positions.push(curve.getPointAt(u));
    tangents.push(curve.getTangentAt(u).normalize());
  }

  // Compute signed lateral curvature to drive realistic coaster banking into turns
  const prevT = new THREE.Vector3();
  const nextT = new THREE.Vector3();
  const dT = new THREE.Vector3();
  const flatRight = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const iPrev = (i - 2 + sampleCount) % sampleCount;
    const iNext = (i + 2) % sampleCount;
    prevT.copy(tangents[iPrev]);
    nextT.copy(tangents[iNext]);
    dT.subVectors(nextT, prevT);

    flatRight.crossVectors(tangents[i], worldUp);
    if (flatRight.lengthSq() < 1e-5) {
      flatRight.set(1, 0, 0);
    } else {
      flatRight.normalize();
    }

    // Positive lateral curvature = turning right -> bank inward (right side lower)
    const lateralCurve = dT.dot(flatRight);
    const heightScale = THREE.MathUtils.clamp(1.15 - (positions[i].y - 12) * 0.015, 0.55, 1.15);
    rawBank[i] = THREE.MathUtils.clamp(-lateralCurve * 4.4 * heightScale, -0.62, 0.62);
  }

  // 2-pass circular box smoothing for buttery banking transitions
  const tempBank = new Float32Array(sampleCount);
  const smoothPass = (src: Float32Array, dst: Float32Array, radius: number) => {
    const inv = 1 / (radius * 2 + 1);
    for (let i = 0; i < sampleCount; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += src[(i + k + sampleCount) % sampleCount];
      }
      dst[i] = sum * inv;
    }
  };
  smoothPass(rawBank, tempBank, 8);
  smoothPass(tempBank, smoothBank, 6);

  const frames: TrackFrame[] = [];
  const baseRight = new THREE.Vector3();
  const baseUp = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const tangent = tangents[i];
    baseRight.crossVectors(tangent, worldUp);
    if (baseRight.lengthSq() < 1e-5) {
      baseRight.set(1, 0, 0);
    } else {
      baseRight.normalize();
    }
    baseUp.crossVectors(baseRight, tangent).normalize();

    const bank = smoothBank[i];
    const cosB = Math.cos(bank);
    const sinB = Math.sin(bank);

    const right = new THREE.Vector3()
      .addScaledVector(baseRight, cosB)
      .addScaledVector(baseUp, sinB)
      .normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    frames.push({
      position: positions[i],
      tangent,
      up,
      right,
      slope: tangent.y,
      bankAngle: bank
    });
  }

  const sampleFrame = (u: number, out: TrackFrame): void => {
    const wrapped = ((u % 1) + 1) % 1;
    const fIdx = wrapped * sampleCount;
    const i0 = Math.floor(fIdx) % sampleCount;
    const i1 = (i0 + 1) % sampleCount;
    const frac = fIdx - Math.floor(fIdx);

    const a = frames[i0];
    const b = frames[i1];

    out.position.lerpVectors(a.position, b.position, frac);
    out.tangent.lerpVectors(a.tangent, b.tangent, frac).normalize();
    out.up.lerpVectors(a.up, b.up, frac).normalize();
    out.right.crossVectors(out.tangent, out.up).normalize();
    out.up.crossVectors(out.right, out.tangent).normalize();
    out.slope = a.slope + (b.slope - a.slope) * frac;
    out.bankAngle = a.bankAngle + (b.bankAngle - a.bankAngle) * frac;
  };

  const getHeightAt = (u: number): number => {
    const wrapped = ((u % 1) + 1) % 1;
    const fIdx = wrapped * sampleCount;
    const i0 = Math.floor(fIdx) % sampleCount;
    const i1 = (i0 + 1) % sampleCount;
    const frac = fIdx - Math.floor(fIdx);
    return frames[i0].position.y + (frames[i1].position.y - frames[i0].position.y) * frac;
  };

  return {
    curve,
    totalLength,
    sampleCount,
    frames,
    sampleFrame,
    getHeightAt,
    islandGroundHeight: computeIslandHeight
  };
}
