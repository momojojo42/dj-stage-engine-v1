import * as THREE from 'three';
import type { AudioFrameState } from '../../types/stage';
import { createToneplayRingMaterial, createWaveformRibbonMaterial } from './coasterFxShaders';
import {
  createWeatheredSteelPbrMaps,
  mergePbrColoredGeometries,
  type PbrColoredGeoPart
} from './coasterPbrTextures';
import type { CoasterSplineData, TrackFrame } from './coasterSpline';

export interface CoasterTrackController {
  group: THREE.Group;
  drawCalls: number;
  update: (timeSec: number, trainU: number, audio: AudioFrameState) => void;
  dispose: () => void;
}

/**
 * Generates a closed tubular BufferGeometry along a sequence of 3D ring centers & frames
 * with outward-facing CCW winding AND true cylindrical arc-length UVs (u = circumference,
 * v = cumulative arc length / repeatMeters) so bolted steel flange seams wrap seamlessly!
 */
function buildClosedTubeGeometry(
  centers: readonly THREE.Vector3[],
  ups: readonly THREE.Vector3[],
  rights: readonly THREE.Vector3[],
  radius: number,
  radialSegs: number,
  repeatMeters = 4.2
): THREE.BufferGeometry {
  const n = centers.length;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Compute cumulative arc length around closed loop and snap total V to an integer for seamless tiling
  const arcLen = new Float32Array(n + 1);
  let totalArc = 0;
  for (let i = 1; i <= n; i++) {
    totalArc += centers[i % n].distanceTo(centers[i - 1]);
    arcLen[i] = totalArc;
  }
  const vRepeats = Math.max(1, Math.round(totalArc / repeatMeters));

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const c = centers[idx];
    const u = ups[idx];
    const r = rights[idx];
    const vCoord = (arcLen[i] / totalArc) * vRepeats;

    for (let j = 0; j <= radialSegs; j++) {
      const uFrac = j / radialSegs;
      const a = uFrac * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = r.x * ca + u.x * sa;
      const ny = r.y * ca + u.y * sa;
      const nz = r.z * ca + u.z * sa;
      positions.push(c.x + nx * radius, c.y + ny * radius, c.z + nz * radius);
      normals.push(nx, ny, nz);
      uvs.push(uFrac, vCoord);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a flanged structural steel strut/cross-tie unit geometry (length = 1 along Y, radius = 1)
 * with raised bolted flange collars at both ends and clean cylindrical UVs for InstancedMesh use.
 */
function buildFlangedStrutUnitGeometry(): THREE.BufferGeometry {
  const shaft = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6, 1, true);
  const collarTop = new THREE.CylinderGeometry(1.42, 1.42, 0.09, 6);
  const collarBot = new THREE.CylinderGeometry(1.42, 1.42, 0.09, 6);

  const mTop = new THREE.Matrix4().makeTranslation(0, 0.43, 0);
  const mBot = new THREE.Matrix4().makeTranslation(0, -0.43, 0);

  const merged = mergePbrColoredGeometries([
    { geometry: shaft, color: 0xffffff, uvScale: [1, 0.7] },
    { geometry: collarTop, color: 0xebe6e0, matrix: mTop, uvScale: [1, 0.25] },
    { geometry: collarBot, color: 0xebe6e0, matrix: mBot, uvScale: [1, 0.25] }
  ]);
  shaft.dispose();
  collarTop.dispose();
  collarBot.dispose();
  return merged;
}

const _strutDir = new THREE.Vector3();
const _strutMid = new THREE.Vector3();
const _strutQuat = new THREE.Quaternion();
const _strutScale = new THREE.Vector3();
const _unitY = new THREE.Vector3(0, 1, 0);

function makeStrutMatrix(a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Matrix4 {
  _strutDir.subVectors(b, a);
  const len = Math.max(0.001, _strutDir.length());
  _strutMid.addVectors(a, b).multiplyScalar(0.5);
  _strutDir.divideScalar(len);
  _strutQuat.setFromUnitVectors(_unitY, _strutDir);
  _strutScale.set(radius, len, radius);
  return new THREE.Matrix4().compose(_strutMid, _strutQuat, _strutScale);
}

/**
 * Builds the AAA Structural Steel Coaster Track (3 PBR Steel DC), Live 64-Sample Audio-Wavelength
 * Ribbon (1 DC), and 16 Sleek Optical Toneplay Rainbow Portal Rings (1 DC) — strictly 5 Draw Calls!
 */
export function createCoasterTrack(spline: CoasterSplineData): CoasterTrackController {
  const group = new THREE.Group();
  group.name = 'Coaster3DTrack';

  const disposables: Array<{ dispose: () => void }> = [];
  const { frames, sampleCount } = spline;

  const steelPbr = createWeatheredSteelPbrMaps();
  disposables.push(steelPbr);

  // Shared Weathered Painted Steel PBR Material (roughness 0.24..0.56 via roughnessMap, metalness 0.62!)
  const steelTrackMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: steelPbr.colorMap,
    roughnessMap: steelPbr.roughnessMap,
    bumpMap: steelPbr.bumpMap,
    bumpScale: 0.055,
    roughness: 1.0,
    metalness: 0.62
  });
  disposables.push(steelTrackMat);

  const railHalfGauge = 0.88;
  const spineDrop = 1.18;
  const catwalkDrop = 0.68;

  const leftRailPts: THREE.Vector3[] = [];
  const rightRailPts: THREE.Vector3[] = [];
  const spinePts: THREE.Vector3[] = [];
  const catwalkPts: THREE.Vector3[] = [];
  const ups: THREE.Vector3[] = [];
  const rights: THREE.Vector3[] = [];

  for (let i = 0; i < sampleCount; i++) {
    const f = frames[i];
    ups.push(f.up);
    rights.push(f.right);
    leftRailPts.push(f.position.clone().addScaledVector(f.right, -railHalfGauge));
    rightRailPts.push(f.position.clone().addScaledVector(f.right, railHalfGauge));
    spinePts.push(f.position.clone().addScaledVector(f.up, -spineDrop));
    catwalkPts.push(f.position.clone().addScaledVector(f.up, -catwalkDrop));
  }

  // =========================================================================
  // DC 1: Twin Golden Steel Rails + Coral-Orange Spine Girder +
  //       Anti-Rollback Catwalk Rail + Bolted Flanged Spine Collars (1 DC!)
  // =========================================================================
  const leftRailGeo = buildClosedTubeGeometry(leftRailPts, ups, rights, 0.148, 10, 3.8);
  const rightRailGeo = buildClosedTubeGeometry(rightRailPts, ups, rights, 0.148, 10, 3.8);
  const spineGeo = buildClosedTubeGeometry(spinePts, ups, rights, 0.245, 10, 4.4);
  const catwalkGeo = buildClosedTubeGeometry(catwalkPts, ups, rights, 0.068, 6, 2.2);

  const railParts: PbrColoredGeoPart[] = [
    { geometry: leftRailGeo, color: 0xffd45e },
    { geometry: rightRailGeo, color: 0xffd45e },
    { geometry: spineGeo, color: 0xeb6955 },
    { geometry: catwalkGeo, color: 0xdcc498 }
  ];

  // Bolted steel splice flange rings baked along the coral spine girder (0 extra DC!)
  const spliceRingGeo = new THREE.CylinderGeometry(0.325, 0.325, 0.24, 10);
  spliceRingGeo.rotateX(Math.PI * 0.5);
  const spliceBasis = new THREE.Matrix4();
  const spliceX = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i += 16) {
    const f = frames[i];
    spliceX.copy(f.right).negate();
    spliceBasis.makeBasis(spliceX, f.up, f.tangent);
    spliceBasis.setPosition(spinePts[i]);
    railParts.push({
      geometry: spliceRingGeo,
      color: 0xf4965f,
      matrix: spliceBasis.clone(),
      uvScale: [1, 0.25]
    });
  }

  const railsMergedGeo = mergePbrColoredGeometries(railParts);
  leftRailGeo.dispose();
  rightRailGeo.dispose();
  spineGeo.dispose();
  catwalkGeo.dispose();
  spliceRingGeo.dispose();

  const railsMesh = new THREE.Mesh(railsMergedGeo, steelTrackMat);
  railsMesh.name = 'CoasterSteelRailsAndSpine';
  railsMesh.castShadow = true;
  railsMesh.receiveShadow = true;
  group.add(railsMesh);
  disposables.push(railsMergedGeo);

  // =========================================================================
  // DC 2: 3D Diagonal X-Truss Lattice Struts & Flanged Cross-Tie Brackets (1 InstancedMesh DC)
  // =========================================================================
  const strutUnitGeo = buildFlangedStrutUnitGeometry();

  const strutMatrices: THREE.Matrix4[] = [];
  const strutColors: THREE.Color[] = [];
  const colCoral = new THREE.Color(0xeb6955);
  const colGoldCoral = new THREE.Color(0xf8a65a);
  const colCatwalkTie = new THREE.Color(0xdfba7c);

  const tieStep = 2;
  for (let i = 0; i < sampleCount; i += tieStep) {
    const next = (i + tieStep) % sampleCount;
    const l0 = leftRailPts[i];
    const r0 = rightRailPts[i];
    const s0 = spinePts[i];
    const c0 = catwalkPts[i];
    const l1 = leftRailPts[next];
    const r1 = rightRailPts[next];
    const s1 = spinePts[next];

    // Flanged cross-tie bracket connecting twin rails + vertical anti-rollback stanchion to spine
    strutMatrices.push(makeStrutMatrix(l0, r0, 0.076));
    strutColors.push(colGoldCoral);
    strutMatrices.push(makeStrutMatrix(s0, c0, 0.056));
    strutColors.push(colCatwalkTie);

    // V-frame web struts connecting left/right rails down to the coral spine
    strutMatrices.push(makeStrutMatrix(l0, s0, 0.08));
    strutColors.push(colCoral);
    strutMatrices.push(makeStrutMatrix(r0, s0, 0.08));
    strutColors.push(colCoral);

    // Alternating diagonal X-truss lattice struts
    if ((i / tieStep) % 2 === 0) {
      strutMatrices.push(makeStrutMatrix(l0, s1, 0.068));
      strutColors.push(colCoral);
      strutMatrices.push(makeStrutMatrix(r0, s1, 0.068));
      strutColors.push(colCoral);
    } else {
      strutMatrices.push(makeStrutMatrix(s0, l1, 0.068));
      strutColors.push(colCoral);
      strutMatrices.push(makeStrutMatrix(s0, r1, 0.068));
      strutColors.push(colCoral);
    }
  }

  const trussInstanced = new THREE.InstancedMesh(strutUnitGeo, steelTrackMat, strutMatrices.length);
  trussInstanced.name = 'CoasterSteelTrussLattice';
  for (let i = 0; i < strutMatrices.length; i++) {
    trussInstanced.setMatrixAt(i, strutMatrices[i]);
    trussInstanced.setColorAt(i, strutColors[i]);
  }
  trussInstanced.instanceMatrix.needsUpdate = true;
  if (trussInstanced.instanceColor) trussInstanced.instanceColor.needsUpdate = true;
  trussInstanced.frustumCulled = false;
  trussInstanced.castShadow = true;
  trussInstanced.receiveShadow = true;
  group.add(trussInstanced);
  disposables.push(strutUnitGeo);

  // =========================================================================
  // DC 3: Tall Riveted Steel Support Pillars + Bolted Concrete-and-Steel
  //       Seawall Footings, Flanged Collar Bases & Spine Saddle Cradles (1 DC)
  // =========================================================================
  const pillarParts: PbrColoredGeoPart[] = [];
  const pillarCyl = new THREE.CylinderGeometry(0.46, 0.84, 1, 12);
  const flangeRingCyl = new THREE.CylinderGeometry(1.0, 1.0, 0.3, 12);
  const steelBasePlate = new THREE.CylinderGeometry(1.18, 1.24, 0.32, 10);
  const seawallUpper = new THREE.CylinderGeometry(1.42, 1.66, 1.15, 8);
  const seawallLower = new THREE.CylinderGeometry(1.66, 2.05, 2.4, 8);
  const gussetBox = new THREE.BoxGeometry(0.18, 1.1, 0.68);
  const cradleBox = new THREE.BoxGeometry(1.25, 0.56, 0.88);

  const pillarCount = 24;
  const pMat = new THREE.Matrix4();
  const pPos = new THREE.Vector3();
  const pQuat = new THREE.Quaternion();
  const pEuler = new THREE.Euler();
  const pScl = new THREE.Vector3();

  for (let k = 0; k < pillarCount; k++) {
    const idx = Math.floor((k / pillarCount) * sampleCount) % sampleCount;
    const f = frames[idx];
    const sp = spinePts[idx];
    const rawGround = spline.islandGroundHeight(sp.x, sp.z);
    const collarY = Math.max(0.28, rawGround);
    const baseBottomY = Math.min(rawGround, 0.0) - 2.6;
    const height = Math.max(4.0, sp.y - baseBottomY);
    const vTiles = Math.max(1, Math.round(height / 4.2));

    // Main tapered riveted steel column
    pQuat.identity();
    pPos.set(sp.x, baseBottomY + height * 0.5, sp.z);
    pScl.set(1, height, 1);
    pMat.compose(pPos, pQuat, pScl);
    pillarParts.push({
      geometry: pillarCyl,
      color: 0xe46856,
      topColor: 0xffd16a,
      aoBottom: 0.78,
      uvScale: [2, vTiles],
      matrix: pMat.clone()
    });

    // Mid-height bolted steel splice flange rings on tall pillars (>13m)
    if (height > 13.0) {
      const midFrac = 0.52;
      const midY = baseBottomY + height * midFrac;
      const midR = THREE.MathUtils.lerp(0.84, 0.46, midFrac) + 0.14;
      pPos.set(sp.x, midY, sp.z);
      pScl.set(midR, 1, midR);
      pMat.compose(pPos, pQuat, pScl);
      pillarParts.push({
        geometry: flangeRingCyl,
        color: 0xf49c62,
        uvScale: [2, 0.25],
        matrix: pMat.clone()
      });
    }

    // Top steel saddle cradle & bolted head collar gripping the coaster spine girder
    const headYaw = Math.atan2(f.tangent.x, f.tangent.z);
    pEuler.set(0, headYaw, 0);
    pQuat.setFromEuler(pEuler);
    pPos.set(sp.x, sp.y - 0.18, sp.z);
    pScl.set(1, 1, 1);
    pMat.compose(pPos, pQuat, pScl);
    pillarParts.push({
      geometry: cradleBox,
      color: 0xf2935c,
      topColor: 0xffcf6e,
      uvScale: [0.8, 0.4],
      matrix: pMat.clone()
    });

    // Architectural concrete seawall caisson footing (stepped upper plinth + deep submerged caisson)
    pQuat.identity();
    pPos.set(sp.x, collarY - 0.35, sp.z);
    pScl.set(1, 1, 1);
    pMat.compose(pPos, pQuat, pScl);
    pillarParts.push({
      geometry: seawallUpper,
      color: 0xc4b8a6,
      topColor: 0xe6dccb,
      aoBottom: 0.78,
      uvScale: [2, 0.4],
      matrix: pMat.clone()
    });

    pPos.set(sp.x, collarY - 2.0, sp.z);
    pMat.compose(pPos, pQuat, pScl);
    pillarParts.push({
      geometry: seawallLower,
      color: 0x9b9589,
      topColor: 0xc4b8a6,
      aoBottom: 0.65,
      uvScale: [2, 0.7],
      matrix: pMat.clone()
    });

    // Bolted steel circular baseplate flange collar resting atop the seawall concrete footing
    pPos.set(sp.x, collarY + 0.32, sp.z);
    pMat.compose(pPos, pQuat, pScl);
    pillarParts.push({
      geometry: steelBasePlate,
      color: 0x6f7f8e,
      topColor: 0x99a9b8,
      uvScale: [2, 0.25],
      matrix: pMat.clone()
    });

    // 4 angled steel gusset ribs bracing the column base to the bolted flange plate
    for (let g = 0; g < 4; g++) {
      const ga = (g / 4) * Math.PI * 2 + 0.35;
      pEuler.set(0.28, ga, 0);
      pQuat.setFromEuler(pEuler);
      pPos.set(sp.x + Math.sin(ga) * 0.82, collarY + 0.88, sp.z + Math.cos(ga) * 0.82);
      pScl.set(1, 1, 1);
      pMat.compose(pPos, pQuat, pScl);
      pillarParts.push({
        geometry: gussetBox,
        color: 0x7c8d9c,
        topColor: 0xb0bfc9,
        uvScale: [0.4, 0.4],
        matrix: pMat.clone()
      });
    }
  }

  pillarCyl.dispose();
  flangeRingCyl.dispose();
  steelBasePlate.dispose();
  seawallUpper.dispose();
  seawallLower.dispose();
  gussetBox.dispose();
  cradleBox.dispose();

  const pillarsGeo = mergePbrColoredGeometries(pillarParts);
  const pillarsMesh = new THREE.Mesh(pillarsGeo, steelTrackMat);
  pillarsMesh.name = 'CoasterSteelPillarsAndFootings';
  pillarsMesh.castShadow = true;
  pillarsMesh.receiveShadow = true;
  group.add(pillarsMesh);
  disposables.push(pillarsGeo);

  // =========================================================================
  // DC 4: Dual Luminous Floating Live Audio-Wavelength 3D Ribbons (1 DC)
  // =========================================================================
  const waveTexData = new Uint8Array(64 * 4);
  for (let i = 0; i < 64; i++) {
    waveTexData[i * 4] = 128;
    waveTexData[i * 4 + 1] = 128;
    waveTexData[i * 4 + 2] = 128;
    waveTexData[i * 4 + 3] = 255;
  }
  const waveTex = new THREE.DataTexture(waveTexData, 64, 1, THREE.RGBAFormat);
  waveTex.minFilter = THREE.LinearFilter;
  waveTex.magFilter = THREE.LinearFilter;
  waveTex.wrapS = THREE.RepeatWrapping;
  waveTex.wrapT = THREE.ClampToEdgeWrapping;
  waveTex.needsUpdate = true;

  const ribbonGeo = (() => {
    const segs = 320;
    const flankOffset = 1.8;
    const centerHoverY = 1.55;
    const halfBandH = 0.68;
    const outwardTilt = 0.3;

    const posArr: number[] = [];
    const upArr: number[] = [];
    const sideArr: number[] = [];
    const uvArr: number[] = [];
    const idxArr: number[] = [];

    const f: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      up: new THREE.Vector3(),
      right: new THREE.Vector3(),
      slope: 0,
      bankAngle: 0
    };
    const botP = new THREE.Vector3();
    const topP = new THREE.Vector3();

    for (let sIdx = 0; sIdx < 2; sIdx++) {
      const side = sIdx === 0 ? -1 : 1;
      const baseVertex = sIdx * (segs + 1) * 2;

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        spline.sampleFrame(u, f);

        botP
          .copy(f.position)
          .addScaledVector(f.right, side * (flankOffset - outwardTilt))
          .addScaledVector(f.up, centerHoverY - halfBandH);
        topP
          .copy(f.position)
          .addScaledVector(f.right, side * (flankOffset + outwardTilt))
          .addScaledVector(f.up, centerHoverY + halfBandH);

        posArr.push(botP.x, botP.y, botP.z, topP.x, topP.y, topP.z);
        upArr.push(f.up.x, f.up.y, f.up.z, f.up.x, f.up.y, f.up.z);
        sideArr.push(side, side);
        uvArr.push(u, 0, u, 1);
      }

      for (let i = 0; i < segs; i++) {
        const a = baseVertex + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr.push(a, c, b, b, c, d);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    g.setAttribute('aTrackUp', new THREE.Float32BufferAttribute(upArr, 3));
    g.setAttribute('aRibbonSide', new THREE.Float32BufferAttribute(sideArr, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    g.setIndex(idxArr);
    return g;
  })();

  const ribbonMat = createWaveformRibbonMaterial(waveTex);
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.frustumCulled = false;
  ribbonMesh.renderOrder = 4;
  group.add(ribbonMesh);
  disposables.push(ribbonGeo, ribbonMat, waveTex);

  // =========================================================================
  // DC 5: 16 Sleek, Thin Optical Toneplay Light-Ring Portals (radius 4.5m, tube 0.13m!)
  // =========================================================================
  const ringCount = 16;
  const ringGeo = new THREE.TorusGeometry(4.5, 0.13, 12, 48);
  const ringMat = createToneplayRingMaterial();
  const ringInstanced = new THREE.InstancedMesh(ringGeo, ringMat, ringCount);
  ringInstanced.frustumCulled = false;
  ringInstanced.renderOrder = 5;

  const ringBaseFrames: TrackFrame[] = [];
  const ringBaseColors: THREE.Color[] = [];
  const ringColTmp = new THREE.Color();
  for (let i = 0; i < ringCount; i++) {
    const u = (i + 0.5) / ringCount;
    const rf: TrackFrame = {
      position: new THREE.Vector3(),
      tangent: new THREE.Vector3(),
      up: new THREE.Vector3(),
      right: new THREE.Vector3(),
      slope: 0,
      bankAngle: 0
    };
    spline.sampleFrame(u, rf);
    ringBaseFrames.push(rf);
    const baseC = new THREE.Color().setHSL((i / ringCount) * 0.85, 0.35, 0.88);
    ringBaseColors.push(baseC);
    ringInstanced.setColorAt(i, baseC);
  }
  if (ringInstanced.instanceColor) ringInstanced.instanceColor.needsUpdate = true;
  group.add(ringInstanced);
  disposables.push(ringGeo, ringMat);

  const basisMat = new THREE.Matrix4();
  const ringScale = new THREE.Vector3();
  const ringMat4 = new THREE.Matrix4();
  const ringPos = new THREE.Vector3();
  const ringX = new THREE.Vector3();

  const update = (timeSec: number, trainU: number, audio: AudioFrameState) => {
    const wf = audio.waveform;
    for (let i = 0; i < 64; i++) {
      const amplified = THREE.MathUtils.clamp(wf[i] * 1.45, -1, 1);
      const byte = Math.max(0, Math.min(255, Math.round((amplified * 0.5 + 0.5) * 255)));
      waveTexData[i * 4] = byte;
      waveTexData[i * 4 + 1] = byte;
      waveTexData[i * 4 + 2] = byte;
    }
    waveTex.needsUpdate = true;

    ribbonMat.uniforms.uTrainU.value = ((trainU % 1) + 1) % 1;
    ribbonMat.uniforms.uTime.value = timeSec;
    ribbonMat.uniforms.uKick.value = audio.kick;
    ribbonMat.uniforms.uKickHit.value = audio.kickHit;
    ribbonMat.uniforms.uPitchHue.value = audio.pitchHue;
    ribbonMat.uniforms.uToneEnergy.value = audio.toneEnergy;

    ringMat.uniforms.uTime.value = timeSec;
    ringMat.uniforms.uKickHit.value = audio.kickHit;
    ringMat.uniforms.uPitchHue.value = audio.pitchHue;
    ringMat.uniforms.uToneEnergy.value = audio.toneEnergy;

    for (let i = 0; i < ringCount; i++) {
      const rf = ringBaseFrames[i];
      const uRing = (i + 0.5) / ringCount;
      const dTrain = Math.abs((((uRing - trainU + 0.5) % 1) + 1) % 1 - 0.5);
      const proximityBoost = Math.max(0, 1.0 - dTrain * 10.5);
      const pulseS = 1.0 + audio.kickHit * 0.12 + audio.toneEnergy * 0.1 + proximityBoost * 0.18;

      ringX.copy(rf.right).negate();
      basisMat.makeBasis(ringX, rf.up, rf.tangent);
      ringPos.copy(rf.position).addScaledVector(rf.up, 1.85);
      ringScale.set(pulseS, pulseS, 1.0);
      ringMat4.copy(basisMat).scale(ringScale);
      ringMat4.setPosition(ringPos);
      ringInstanced.setMatrixAt(i, ringMat4);

      const brightness = 1.0 + proximityBoost * 0.55 + audio.kickHit * 0.25;
      ringColTmp.copy(ringBaseColors[i]).multiplyScalar(brightness);
      ringInstanced.setColorAt(i, ringColTmp);
    }
    ringInstanced.instanceMatrix.needsUpdate = true;
    if (ringInstanced.instanceColor) ringInstanced.instanceColor.needsUpdate = true;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, drawCalls: 5, update, dispose };
}
