import * as THREE from 'three';
import type { AudioFrameState } from '../../types/stage';
import { createTrainSparkleMaterial } from './coasterFxShaders';
import {
  COACHWORK_UV_BODY,
  COACHWORK_UV_MATTE,
  createCoachworkPbrMaps,
  mergePbrColoredGeometries,
  type PbrColoredGeoPart
} from './coasterPbrTextures';
import type { CoasterSplineData, TrackFrame } from './coasterSpline';

export interface CoasterTrainController {
  group: THREE.Group;
  drawCalls: number;
  leadFrame: TrackFrame;
  update: (timeSec: number, dtSec: number, trainU: number, audio: AudioFrameState) => void;
  dispose: () => void;
}

/**
 * Builds the Articulated 6-Car Glossy Automotive Yellow Roller Coaster Train + 12 Expressive
 * Stylized Riders with 24 Hands-Up Cheering Arms + GPU Star-Sparkles in strictly 4 Draw Calls!
 */
export function createCoasterTrain(spline: CoasterSplineData): CoasterTrainController {
  const group = new THREE.Group();
  group.name = 'Coaster3DTrain';

  const disposables: Array<{ dispose: () => void }> = [];
  const { totalLength } = spline;

  const coachworkPbr = createCoachworkPbrMaps();
  disposables.push(coachworkPbr);

  // Car local space (right-handed, det = +1): +Z = forward tangent, +Y = up, +X = left
  const buildCarGeometry = (isLead: boolean): THREE.BufferGeometry => {
    const parts: PbrColoredGeoPart[] = [];
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
    const sph = new THREE.IcosahedronGeometry(1, 1);
    const cone = new THREE.ConeGeometry(1, 1, 7);

    const m4 = new THREE.Matrix4();
    const q4 = new THREE.Quaternion();
    const e4 = new THREE.Euler();
    const vPos = new THREE.Vector3();
    const vScl = new THREE.Vector3();

    const add = (
      g: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      sx: number,
      sy: number,
      sz: number,
      col: number | THREE.Color,
      rx = 0,
      ry = 0,
      rz = 0,
      topCol?: number | THREE.Color,
      isMatte = false,
      aoBottom?: number
    ) => {
      e4.set(rx, ry, rz);
      q4.setFromEuler(e4);
      vPos.set(px, py, pz);
      vScl.set(sx, sy, sz);
      m4.compose(vPos, q4, vScl);
      const uvBand = isMatte ? COACHWORK_UV_MATTE : COACHWORK_UV_BODY;
      parts.push({
        geometry: g,
        color: col,
        topColor: topCol,
        aoBottom,
        uvScale: uvBand.uvScale,
        uvOffset: uvBand.uvOffset,
        matrix: m4.clone()
      });
    };

    // =======================================================================
    // 1. Articulated Dark-Steel Under-Rail Wheel Bogies, Guide Wheels & Couplings
    // =======================================================================
    // Structural chassis rails & cross-axles
    add(box, 0, 0.28, 0, 1.82, 0.22, 2.52, 0x222934, 0, 0, 0, 0x323d4c, true, 0.72);
    add(box, 0, 0.16, 0.86, 1.94, 0.14, 0.26, 0x2b3442, 0, 0, 0, undefined, true);
    add(box, 0, 0.16, -0.86, 1.94, 0.14, 0.26, 0x2b3442, 0, 0, 0, undefined, true);

    // 4 main road wheels + 4 under-rail up-stop wheels + 4 horizontal side guide wheels
    for (const wx of [-0.88, 0.88]) {
      const innerSign = wx < 0 ? 1 : -1;
      for (const wz of [-0.86, 0.86]) {
        // Road wheel resting atop golden rail
        add(cyl, wx, 0.15, wz, 0.23, 0.22, 0.23, 0x1a2029, 0, 0, Math.PI * 0.5, undefined, true);
        add(cyl, wx - innerSign * 0.09, 0.15, wz, 0.12, 0.08, 0.12, 0x9aa9b8, 0, 0, Math.PI * 0.5);
        // Under-rail up-stop safety wheel
        add(cyl, wx, -0.15, wz, 0.15, 0.18, 0.15, 0x1d242e, 0, 0, Math.PI * 0.5, undefined, true);
        // Side vertical wheel carriage yoke bracket
        add(box, wx + innerSign * 0.14, 0.02, wz, 0.1, 0.36, 0.32, 0x394556, 0, 0, 0, undefined, true);
        // Lateral guide wheel hugging inner edge of rail
        add(cyl, wx + innerSign * 0.21, 0.0, wz, 0.13, 0.12, 0.13, 0x242d3a, 0, 0, 0, undefined, true);
      }
    }

    // Rear articulated steel hitch receiver on every car + front linked coupling bar on trailing cars
    add(box, 0, 0.34, -1.36, 0.36, 0.18, 0.26, 0x455364, 0, 0, 0, 0x7b8c9e, true);
    if (!isLead) {
      // Main linked steel coupling drawbar + swivel knuckle + twin damper pistons
      add(cyl, 0, 0.34, 1.56, 0.085, 0.78, 0.085, 0x5c6d80, Math.PI * 0.5, 0, 0, 0xa8b8c8);
      add(cyl, 0, 0.34, 1.88, 0.13, 0.24, 0.13, 0x899bab, 0, 0, 0);
      add(cyl, -0.24, 0.34, 1.48, 0.045, 0.54, 0.045, 0x3b4757, Math.PI * 0.5, 0, 0, undefined, true);
      add(cyl, 0.24, 0.34, 1.48, 0.045, 0.54, 0.045, 0x3b4757, Math.PI * 0.5, 0, 0, undefined, true);
    }

    // =======================================================================
    // 2. Glossy Automotive Yellow Fiberglass Coachwork & Racing Stripes
    // =======================================================================
    // Sculpted lower hull tub & anti-slip cabin floorboard
    add(box, 0, 0.52, 0, 1.98, 0.28, 2.66, 0xffca28, 0, 0, 0, 0xffe24a, false, 0.84);
    add(box, 0, 0.67, -0.02, 1.66, 0.05, 2.18, 0x1b222c, 0, 0, 0, undefined, true);

    // Contoured outer side cowlings with flared wheel arches & metallic rub-rail trim
    for (const side of [-1, 1]) {
      const sx = side * 0.96;
      add(box, sx, 0.88, 0, 0.18, 0.54, 2.64, 0xffd232, 0, 0, side * 0.06, 0xffea64);
      // Chamfered top gunwale armrest rail
      add(box, side * 0.93, 1.16, -0.04, 0.22, 0.1, 2.48, 0xffe454, 0, 0, 0, 0xfff082);
      // Sculpted lower wheel-arch skirt flare
      add(box, side * 1.03, 0.58, 0, 0.1, 0.22, 2.44, 0xffc624, 0, 0, 0, 0xffda40);
      // Vivid coral-red automotive racing stripe along both flanks
      add(box, side * 1.06, 0.82, 0.02, 0.045, 0.15, 2.52, 0xff4e42, 0, 0, side * 0.05, 0xff6b5c);
      // Thin brushed-silver pinstripe beneath racing stripe
      add(box, side * 1.06, 0.7, 0.02, 0.035, 0.045, 2.46, 0xd8e4ef);
    }

    // Rear fiberglass deck cowling + sporty raised spoiler lip & red taillight bar
    add(box, 0, 0.92, -1.24, 2.04, 0.64, 0.24, 0xffcf2e, -0.1, 0, 0, 0xffe65c);
    add(box, 0, 1.24, -1.3, 1.92, 0.1, 0.28, 0xff5245, -0.18, 0, 0, 0xff7264);
    add(box, -0.68, 0.96, -1.37, 0.34, 0.1, 0.05, 0xff3b30);
    add(box, 0.68, 0.96, -1.37, 0.34, 0.1, 0.05, 0xff3b30);

    // Front bulkhead cowl
    add(box, 0, 0.88, 1.22, 2.02, 0.56, 0.22, 0xffd030, 0.08, 0, 0, 0xffe65c);

    // =======================================================================
    // 3. Aerodynamic Swept Lead Nose, Curved Dark Windscreen & Glowing LED Headlights
    // =======================================================================
    if (isLead) {
      // Multi-tier sculpted swept-forward GT nose hood (tapers gracefully forward & down)
      add(box, 0, 0.72, 1.72, 1.88, 0.46, 0.96, 0xffd638, 0.2, 0, 0, 0xffea68);
      add(box, 0, 0.56, 2.28, 1.56, 0.34, 0.66, 0xffd434, 0.3, 0, 0, 0xffe860);
      add(box, 0, 0.44, 2.66, 1.18, 0.22, 0.36, 0xffca2c, 0.34, 0, 0, 0xffe04e);

      // Sweeping central coral-red racing stripe down the aerodynamic hood
      add(box, 0, 0.94, 1.66, 0.42, 0.06, 0.94, 0xff4e42, 0.2, 0, 0, 0xff6e60);
      add(box, 0, 0.72, 2.28, 0.36, 0.06, 0.68, 0xff4e42, 0.32, 0, 0, 0xff6e60);

      // Metallic brushed-chrome front bumper trim & dark aerodynamic lower splitter
      add(box, 0, 0.34, 2.74, 1.46, 0.12, 0.22, 0xd4e0ec, 0.06, 0, 0, 0xf2f7fc);
      add(box, 0, 0.24, 2.62, 1.58, 0.07, 0.36, 0x222a35, 0, 0, 0, undefined, true);

      // Dual sculpted recessed headlight bezels + HDR warm-white glowing LED headlight lenses!
      const ledGlowCol = new THREE.Color(1.9, 1.78, 1.38);
      for (const side of [-1, 1]) {
        const hx = side * 0.62;
        add(box, hx, 0.64, 2.18, 0.36, 0.22, 0.24, 0x222b36, 0.26, side * 0.22, 0, undefined, true);
        add(sph, hx, 0.65, 2.28, 0.14, 0.095, 0.08, ledGlowCol, 0.26, side * 0.22, 0);
      }

      // Recessed dark-tinted curved glass windscreen (3-panel wrap-around, top y ~ 1.30 < POV cam y 2.38!)
      // Center curved pane
      add(box, 0, 1.15, 1.24, 1.26, 0.38, 0.09, 0x153b4f, -0.58, 0, 0, 0x3b85a6);
      // Swept left & right wrap-around glass wing panes + slim dark aluminum A-pillar frame trim
      for (const side of [-1, 1]) {
        add(box, side * 0.74, 1.12, 1.06, 0.44, 0.34, 0.08, 0x173e52, -0.52, side * 0.56, 0, 0x387f9e);
        add(box, side * 0.88, 1.12, 0.9, 0.07, 0.36, 0.1, 0x2b3642, -0.46, side * 0.4, 0);
      }
      // Top windscreen brow trim bar
      add(box, 0, 1.3, 1.12, 1.32, 0.055, 0.08, 0x2b3642, -0.58, 0, 0);
    }

    // =======================================================================
    // 4. Sculpted Recessed Cabin Interiors: Padded High-Back Bucket Seats + Steel U-Lap-Bars
    // =======================================================================
    const seatZ = isLead ? -0.32 : -0.1;
    const riderZ = isLead ? -0.22 : 0.0;

    for (let r = 0; r < 2; r++) {
      const rx = r === 0 ? -0.43 : 0.43;
      // Sculpted matte dark leather bucket seat cushion + reclined high-back backrest
      add(box, rx, 0.78, seatZ + 0.14, 0.66, 0.16, 0.62, 0x1f2733, 0.06, 0, 0, 0x2e394a, true);
      add(box, rx, 1.18, seatZ - 0.18, 0.64, 0.76, 0.18, 0x1e2632, -0.16, 0, 0, 0x2f3a4b, true);
      // Raised padded headrest pillow + side lateral bolsters
      add(box, rx, 1.58, seatZ - 0.25, 0.44, 0.24, 0.16, 0x26303f, -0.1, 0, 0, 0x39475c, true);
      add(box, rx - 0.31, 1.06, seatZ - 0.06, 0.1, 0.56, 0.34, 0x232c3a, -0.12, 0, 0, undefined, true);
      add(box, rx + 0.31, 1.06, seatZ - 0.06, 0.1, 0.56, 0.34, 0x232c3a, -0.12, 0, 0, undefined, true);
      // Coral accent seat trim stripe along headrest
      add(box, rx, 1.46, seatZ - 0.15, 0.48, 0.05, 0.08, 0xff5a4d);

      // Brushed-steel U-shaped safety lap-bar (twin pivot arms + padded dark foam restraint bar!)
      for (const bSide of [-0.28, 0.28]) {
        add(cyl, rx + bSide, 0.94, riderZ + 0.34, 0.032, 0.54, 0.032, 0xc8d6e2, -0.45, 0, 0);
      }
      add(cyl, rx, 1.12, riderZ + 0.24, 0.052, 0.6, 0.052, 0x262f3c, 0, 0, Math.PI * 0.5, undefined, true);
    }

    // =======================================================================
    // 5. Expressive Stylized Riders (Summer Outfits + Flowing Wind-Swept Hair!)
    // =======================================================================
    const shirtCols = isLead ? [0xff685c, 0x39b8eb] : [0x58cf8e, 0xff82b4];
    const shirtTopCols = isLead ? [0xff8c7a, 0x70d8ff] : [0x84e6ab, 0xffa8cc];
    const hairCols = isLead ? [0x4a2a1b, 0x251d2a] : [0x6e3d24, 0x382821];

    for (let r = 0; r < 2; r++) {
      const rx = r === 0 ? -0.43 : 0.43;
      const rz = riderZ;

      // Seated thighs / summer shorts
      add(box, rx, 0.9, rz + 0.18, 0.44, 0.22, 0.42, 0x314a66, 0, 0, 0, 0x45668a, true);
      // Tapered stylized summer torso + crisp white collar accent
      add(box, rx, 1.24, rz, 0.48, 0.56, 0.32, shirtCols[r], -0.08, 0, 0, shirtTopCols[r], true);
      add(cyl, rx, 1.51, rz + 0.01, 0.14, 0.12, 0.14, 0xfbf7f0, 0, 0, 0, undefined, true);
      // Neck & warm sculpted head
      add(cyl, rx, 1.58, rz + 0.02, 0.095, 0.16, 0.095, 0xf7cfa9, 0, 0, 0, undefined, true);
      add(sph, rx, 1.74, rz + 0.03, 0.24, 0.25, 0.23, 0xffdfc4, 0, 0, 0, 0xffebd6, true);

      // Lead riders wear sleek dark summer coastal sunglasses!
      if (isLead) {
        add(box, rx, 1.76, rz + 0.23, 0.34, 0.09, 0.07, 0x182530, 0, 0, 0);
      }

      // Flowing wind-swept hair silhouette (rounded crown + 3 layered swept-back wind locks!)
      const hCol = hairCols[r];
      add(sph, rx, 1.83, rz - 0.03, 0.27, 0.23, 0.26, hCol, 0, 0, 0, undefined, true);
      // Swept-back streaming hair locks blowing into the wind
      add(cone, rx, 1.86, rz - 0.26, 0.16, 0.44, 0.15, hCol, -1.25, 0, 0, undefined, true);
      add(cone, rx - 0.14, 1.78, rz - 0.23, 0.12, 0.38, 0.12, hCol, -1.15, 0.25, 0.22, undefined, true);
      add(cone, rx + 0.14, 1.78, rz - 0.23, 0.12, 0.38, 0.12, hCol, -1.15, -0.25, -0.22, undefined, true);
    }

    box.dispose();
    cyl.dispose();
    sph.dispose();
    cone.dispose();
    return mergePbrColoredGeometries(parts);
  };

  // Shared Glossy Automotive Coachwork PBR Material:
  // UV band [0..0.68] = clearcoat fiberglass (roughness ~0.15..0.19, metalness 0.22)
  // UV band [0.74..1.0] = matte stitched leather seats & bogies (roughness ~0.78)
  const trainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: coachworkPbr.colorMap,
    roughnessMap: coachworkPbr.roughnessMap,
    bumpMap: coachworkPbr.bumpMap,
    bumpScale: 0.032,
    roughness: 1.0,
    metalness: 0.22,
    emissive: new THREE.Color(0x281a03),
    emissiveIntensity: 0.12
  });

  // --- DC 1: Lead Aerodynamic Glossy Yellow Coaster Car ---
  const leadCarGeo = buildCarGeometry(true);
  const leadCarMesh = new THREE.Mesh(leadCarGeo, trainMat);
  leadCarMesh.name = 'CoasterLeadCarAAA';
  leadCarMesh.castShadow = true;
  leadCarMesh.receiveShadow = true;
  group.add(leadCarMesh);
  disposables.push(leadCarGeo, trainMat);

  // --- DC 2: 5 Linked Trailing Glossy Yellow Coaster Cars (InstancedMesh) ---
  const trailCarGeo = buildCarGeometry(false);
  const trailCarsInstanced = new THREE.InstancedMesh(trailCarGeo, trainMat, 5);
  trailCarsInstanced.name = 'CoasterTrailCarsInstancedAAA';
  trailCarsInstanced.frustumCulled = false;
  trailCarsInstanced.castShadow = true;
  trailCarsInstanced.receiveShadow = true;
  const carTints = [0xffffff, 0xfff8f0, 0xf6fbff, 0xfff6fa, 0xf6fff8];
  for (let i = 0; i < 5; i++) {
    trailCarsInstanced.setColorAt(i, new THREE.Color(carTints[i]));
  }
  if (trailCarsInstanced.instanceColor) trailCarsInstanced.instanceColor.needsUpdate = true;
  group.add(trailCarsInstanced);
  disposables.push(trailCarGeo);

  // --- DC 3: 24 Articulated Cheering Rider Arms ("Hands Up!") with Sculpted Sleeves & Hands ---
  const buildArmGeometry = (): THREE.BufferGeometry => {
    const sleeveCyl = new THREE.CylinderGeometry(0.088, 0.095, 0.18, 7);
    const forearmGeo = new THREE.CapsuleGeometry(0.072, 0.42, 4, 7);
    const handGeo = new THREE.IcosahedronGeometry(0.082, 1);

    const mSleeve = new THREE.Matrix4().makeTranslation(0, 0.09, 0);
    const mForearm = new THREE.Matrix4().makeTranslation(0, 0.34, 0);
    const mHand = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 0.62, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(0.95, 1.15, 0.72)
    );

    const merged = mergePbrColoredGeometries([
      { geometry: sleeveCyl, color: 0xf6efe6, matrix: mSleeve },
      { geometry: forearmGeo, color: 0xffdfc4, matrix: mForearm },
      { geometry: handGeo, color: 0xffebd6, matrix: mHand }
    ]);
    sleeveCyl.dispose();
    forearmGeo.dispose();
    handGeo.dispose();
    return merged;
  };

  const armGeo = buildArmGeometry();
  const armMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.02
  });
  const armsInstanced = new THREE.InstancedMesh(armGeo, armMat, 24);
  armsInstanced.name = 'CoasterRiderArmsInstanced';
  armsInstanced.frustumCulled = false;
  armsInstanced.castShadow = true;
  armsInstanced.receiveShadow = true;
  const armTints = [0xffffff, 0xf7eee6, 0xfff8f0, 0xf3e4d8];
  for (let i = 0; i < 24; i++) {
    armsInstanced.setColorAt(i, new THREE.Color(armTints[i % armTints.length]));
  }
  if (armsInstanced.instanceColor) armsInstanced.instanceColor.needsUpdate = true;
  group.add(armsInstanced);
  disposables.push(armGeo, armMat);

  // --- DC 4: Custom Star-Sparkle Wind Motes (gl_PointCoord ShaderMaterial, 5..11px!) ---
  const sparkleCount = 140;
  const sparklePos = new Float32Array(sparkleCount * 3);
  const sparkleCol = new Float32Array(sparkleCount * 3);
  const sparkleSize = new Float32Array(sparkleCount);
  const sparkleAlpha = new Float32Array(sparkleCount);
  const sparkleLife = new Float32Array(sparkleCount);
  const sparkleVel = new Float32Array(sparkleCount * 3);

  const colWarmGold = new THREE.Color(0xffe48a);
  const colPeach = new THREE.Color(0xffc994);
  const colIridCyan = new THREE.Color(0x8ceeff);
  const tmpSparkCol = new THREE.Color();

  for (let i = 0; i < sparkleCount; i++) {
    sparkleLife[i] = i / sparkleCount;
    const t = (i % 7) / 6;
    if (i % 3 === 0) {
      tmpSparkCol.copy(colIridCyan).lerp(colWarmGold, t * 0.35);
    } else if (i % 3 === 1) {
      tmpSparkCol.copy(colWarmGold).lerp(colPeach, t * 0.45);
    } else {
      tmpSparkCol.copy(colWarmGold);
    }
    sparkleCol[i * 3] = tmpSparkCol.r;
    sparkleCol[i * 3 + 1] = tmpSparkCol.g;
    sparkleCol[i * 3 + 2] = tmpSparkCol.b;
    sparkleSize[i] = 5.5 + (i % 6) * 1.0;
    sparkleAlpha[i] = 0.0;
  }

  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePos, 3));
  sparkleGeo.setAttribute('aColor', new THREE.BufferAttribute(sparkleCol, 3));
  sparkleGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkleSize, 1));
  sparkleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sparkleAlpha, 1));

  const sparkleMat = createTrainSparkleMaterial();
  const sparklePoints = new THREE.Points(sparkleGeo, sparkleMat);
  sparklePoints.frustumCulled = false;
  sparklePoints.renderOrder = 6;
  group.add(sparklePoints);
  disposables.push(sparkleGeo, sparkleMat);

  // Zero-allocation scratch state
  const leadFrame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    up: new THREE.Vector3(),
    right: new THREE.Vector3(),
    slope: 0,
    bankAngle: 0
  };
  const carFrame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    up: new THREE.Vector3(),
    right: new THREE.Vector3(),
    slope: 0,
    bankAngle: 0
  };
  const localLeft = new THREE.Vector3();
  const carMat = new THREE.Matrix4();
  const armLocalMat = new THREE.Matrix4();
  const armWorldMat = new THREE.Matrix4();
  const armPos = new THREE.Vector3();
  const armQuat = new THREE.Quaternion();
  const armEuler = new THREE.Euler();
  const oneScale = new THREE.Vector3(1, 1, 1);

  const carSpacingU = 3.24 / totalLength;
  let sparkleSeed = 42;
  let sparklesInitialized = false;
  const sRand = () => {
    sparkleSeed = (sparkleSeed * 16807) % 2147483647;
    return (sparkleSeed - 1) / 2147483646;
  };

  const composeFrameMatrix = (f: TrackFrame, out: THREE.Matrix4) => {
    localLeft.copy(f.right).negate();
    out.makeBasis(localLeft, f.up, f.tangent);
    out.setPosition(f.position);
  };

  const update = (timeSec: number, dtSec: number, trainU: number, audio: AudioFrameState) => {
    spline.sampleFrame(trainU, leadFrame);

    let armIdx = 0;
    for (let c = 0; c < 6; c++) {
      const cu = trainU - c * carSpacingU;
      if (c === 0) {
        carFrame.position.copy(leadFrame.position);
        carFrame.tangent.copy(leadFrame.tangent);
        carFrame.up.copy(leadFrame.up);
        carFrame.right.copy(leadFrame.right);
        carFrame.slope = leadFrame.slope;
        carFrame.bankAngle = leadFrame.bankAngle;
      } else {
        spline.sampleFrame(cu, carFrame);
      }

      composeFrameMatrix(carFrame, carMat);

      if (c === 0) {
        leadCarMesh.matrixAutoUpdate = false;
        leadCarMesh.matrix.copy(carMat);
        leadCarMesh.matrixWorldNeedsUpdate = true;
      } else {
        trailCarsInstanced.setMatrixAt(c - 1, carMat);
      }

      // Responsive Hands-Up cheering thrill factor: shoots up on crests, steep drops, & kicks!
      const dropThrill = THREE.MathUtils.clamp((-carFrame.slope - 0.08) * 2.2, 0, 1);
      const crestThrill = THREE.MathUtils.clamp((carFrame.position.y - 26.0) / 11.0, 0, 1);
      const audioThrill = THREE.MathUtils.clamp(audio.kickHit * 0.65 + audio.toneEnergy * 0.45, 0, 1);
      const cheer = THREE.MathUtils.clamp(
        0.34 + dropThrill * 0.72 + crestThrill * 0.42 + audioThrill * 0.45,
        0.2,
        1.0
      );

      for (let r = 0; r < 2; r++) {
        const rx = r === 0 ? -0.43 : 0.43;
        const rz = c === 0 ? -0.22 : 0.0;
        for (const side of [-1, 1]) {
          const wave = Math.sin(timeSec * 11.8 + c * 1.15 + r * 2.2 + side * 0.75) * 0.24;
          const spreadZ = -side * (0.14 + (1.0 - cheer) * 1.05 + wave * 0.18);
          const pitchX = -0.14 + wave * 0.25 + dropThrill * 0.24;

          armPos.set(rx + side * 0.24, 1.44, rz);
          armEuler.set(pitchX, 0, spreadZ);
          armQuat.setFromEuler(armEuler);
          armLocalMat.compose(armPos, armQuat, oneScale);
          armWorldMat.multiplyMatrices(carMat, armLocalMat);
          armsInstanced.setMatrixAt(armIdx++, armWorldMat);
        }
      }
    }
    trailCarsInstanced.instanceMatrix.needsUpdate = true;
    armsInstanced.instanceMatrix.needsUpdate = true;

    const dropSpeedBoost = THREE.MathUtils.clamp(-leadFrame.slope * 2.2, 0, 1);
    const sparkleEnergy = 0.55 + dropSpeedBoost * 0.85 + audio.kickHit * 0.55 + audio.toneEnergy * 0.4;
    sparkleMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(0.55 + sparkleEnergy * 0.35, 0.45, 0.95);
    sparkleMat.uniforms.uTime.value = timeSec;

    const posAttr = sparkleGeo.getAttribute('position') as THREE.BufferAttribute;
    const alphaAttr = sparkleGeo.getAttribute('aAlpha') as THREE.BufferAttribute;
    for (let i = 0; i < sparkleCount; i++) {
      sparkleLife[i] += dtSec * (0.78 + sparkleEnergy * 0.62);
      const needsRespawn = !sparklesInitialized || sparkleLife[i] >= 1.0;
      if (needsRespawn) {
        if (sparkleLife[i] >= 1.0) sparkleLife[i] -= 1.0;
        const spawnCar = Math.floor(sRand() * 6);
        const ageDist = !sparklesInitialized ? sparkleLife[i] * 8.5 : 0;
        spline.sampleFrame(trainU - spawnCar * carSpacingU, carFrame);
        const sideOff = (sRand() - 0.5) * 2.8;
        const upOff = 0.45 + sRand() * 1.7;
        sparklePos[i * 3] =
          carFrame.position.x + carFrame.right.x * sideOff + carFrame.up.x * upOff - carFrame.tangent.x * ageDist;
        sparklePos[i * 3 + 1] =
          carFrame.position.y + carFrame.right.y * sideOff + carFrame.up.y * upOff - carFrame.tangent.y * ageDist;
        sparklePos[i * 3 + 2] =
          carFrame.position.z + carFrame.right.z * sideOff + carFrame.up.z * upOff - carFrame.tangent.z * ageDist;

        const backSpd = 6.0 + sparkleEnergy * 10.0;
        sparkleVel[i * 3] = -carFrame.tangent.x * backSpd + (sRand() - 0.5) * 2.4;
        sparkleVel[i * 3 + 1] = -carFrame.tangent.y * backSpd + 1.0 + sRand() * 2.0;
        sparkleVel[i * 3 + 2] = -carFrame.tangent.z * backSpd + (sRand() - 0.5) * 2.4;
      } else {
        sparklePos[i * 3] += sparkleVel[i * 3] * dtSec;
        sparklePos[i * 3 + 1] += sparkleVel[i * 3 + 1] * dtSec;
        sparklePos[i * 3 + 2] += sparkleVel[i * 3 + 2] * dtSec;
      }
      const life = sparkleLife[i];
      sparkleAlpha[i] = Math.sin(life * Math.PI);
    }
    sparklesInitialized = true;
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
  };

  return { group, drawCalls: 4, leadFrame, update, dispose };
}
