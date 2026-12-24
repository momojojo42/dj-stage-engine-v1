import * as THREE from 'three';
import { STAGE_BOUNDS } from '../config/constants';
import { mergeStaticMeshGroup, setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState } from '../types/stage';
import { createGalvanizedTrussMaps } from './stagePbrTextures';
import { createCyanStrobeGlowTexture } from './textures';

export interface TrussRigController {
  group: THREE.Group;
  update: (time: number, audio?: AudioFrameState) => void;
}

interface TubeInstance {
  start: THREE.Vector3;
  end: THREE.Vector3;
  isChord: boolean;
}

function addBoxTrussSpan(
  tubes: TubeInstance[],
  start: THREE.Vector3,
  end: THREE.Vector3,
  width = 0.85,
  bayLength = 1.2
): void {
  const dir = new THREE.Vector3().subVectors(end, start);
  const totalLen = dir.length();
  if (totalLen < 0.05) return;
  dir.normalize();

  const refUp = Math.abs(dir.y) > 0.92 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const uAxis = new THREE.Vector3().crossVectors(dir, refUp).normalize();
  const vAxis = new THREE.Vector3().crossVectors(uAxis, dir).normalize();

  const hw = width * 0.5;
  const cornerOffsets = [
    new THREE.Vector3().addScaledVector(uAxis, -hw).addScaledVector(vAxis, -hw),
    new THREE.Vector3().addScaledVector(uAxis, hw).addScaledVector(vAxis, -hw),
    new THREE.Vector3().addScaledVector(uAxis, hw).addScaledVector(vAxis, hw),
    new THREE.Vector3().addScaledVector(uAxis, -hw).addScaledVector(vAxis, hw)
  ];

  for (let c = 0; c < 4; c++) {
    tubes.push({
      start: start.clone().add(cornerOffsets[c]),
      end: end.clone().add(cornerOffsets[c]),
      isChord: true
    });
  }

  const bayCount = Math.max(1, Math.round(totalLen / bayLength));
  const step = totalLen / bayCount;
  const ringPoint = (bayIdx: number, cornerIdx: number): THREE.Vector3 =>
    start.clone().addScaledVector(dir, bayIdx * step).add(cornerOffsets[cornerIdx]);

  for (let b = 0; b <= bayCount; b++) {
    for (let c = 0; c < 4; c++) {
      const next = (c + 1) % 4;
      tubes.push({ start: ringPoint(b, c), end: ringPoint(b, next), isChord: false });
    }
    if (b < bayCount) {
      const flip = b % 2 === 0;
      for (let c = 0; c < 4; c++) {
        const next = (c + 1) % 4;
        tubes.push({
          start: flip ? ringPoint(b, c) : ringPoint(b, next),
          end: flip ? ringPoint(b + 1, next) : ringPoint(b + 1, c),
          isChord: false
        });
      }
    }
  }
}

function buildInstancedTubes(
  tubes: TubeInstance[],
  radius: number,
  material: THREE.Material
): THREE.InstancedMesh {
  const unitGeo = new THREE.CylinderGeometry(radius, radius, 1, 6, 1, true);
  const mesh = new THREE.InstancedMesh(unitGeo, material, tubes.length);
  const up = new THREE.Vector3(0, 1, 0);
  const mid = new THREE.Vector3();
  const diff = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const mat = new THREE.Matrix4();

  for (let i = 0; i < tubes.length; i++) {
    const { start, end } = tubes[i];
    diff.subVectors(end, start);
    const len = diff.length();
    if (len < 1e-4) continue;
    mid.addVectors(start, end).multiplyScalar(0.5);
    diff.normalize();
    quat.setFromUnitVectors(up, diff);
    scale.set(1, len, 1);
    mat.compose(mid, quat, scale);
    mesh.setMatrixAt(i, mat);
  }

  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createInstancedGlowFlares(
  positions: THREE.Vector3[],
  scales: [number, number][],
  phases: number[],
  glowTex: THREE.Texture,
  mode: 'tower' | 'frontBar'
): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const count = positions.length;
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const posArr = new Float32Array(count * 3);
  const scaleArr = new Float32Array(count * 2);
  const phaseArr = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    posArr[i * 3 + 0] = positions[i].x;
    posArr[i * 3 + 1] = positions[i].y;
    posArr[i * 3 + 2] = positions[i].z;
    scaleArr[i * 2 + 0] = scales[i][0];
    scaleArr[i * 2 + 1] = scales[i][1];
    phaseArr[i] = phases[i];
  }

  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(posArr, 3));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(scaleArr, 2));
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phaseArr, 1));
  geo.instanceCount = count;

  const uniforms: Record<string, THREE.IUniform> = {
    uMap: { value: glowTex },
    uTime: { value: 0 },
    uKick: { value: 0.3 },
    uMid: { value: 0.3 },
    uMode: { value: mode === 'tower' ? 0.0 : 1.0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute vec2 aSize;
      attribute float aPhase;

      uniform float uTime;
      uniform float uKick;
      uniform float uMid;
      uniform float uMode;

      varying vec2 vUv;
      varying float vPulse;

      void main() {
        vUv = uv;
        float chase = uMode < 0.5
          ? 0.55 + 0.45 * sin(uTime * (3.2 + uMid * 2.4) - aPhase * 6.2831)
          : 0.65 + 0.35 * cos(uTime * 4.4 + aPhase * 9.4248);

        float beatBoost = uMode < 0.5
          ? (0.72 + uMid * 0.45 + uKick * 0.32) * (0.75 + 0.25 * chase)
          : (0.78 + uKick * 0.72) * (0.82 + 0.18 * chase);

        vPulse = beatBoost;

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec2 sz = aSize * (0.88 + beatBoost * 0.22);
        vec3 worldPos = aCenter + camRight * (position.x * sz.x) + camUp * (position.y * sz.y);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vPulse;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        vec3 col = tex.rgb * vec3(0.45, 0.96, 1.0) * (0.68 * vPulse);
        float alpha = tex.a * clamp(0.62 * vPulse, 0.0, 0.95);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, uniforms };
}

export function createTrussRig(): TrussRigController {
  const group = new THREE.Group();
  group.name = 'TrussRigGroup';

  const {
    gantryBottomY,
    gantryTopY,
    gantryZ,
    gantryHalfWidth,
    innerTowerX,
    innerTowerZ,
    innerTowerHeight,
    outerTowerX,
    outerTowerZ,
    outerTowerHeight,
    frontStrobeZ,
    frontStrobeY,
    frontStrobeHalfWidth,
    frontStrobeCount
  } = STAGE_BOUNDS;

  const trussMaps = createGalvanizedTrussMaps();

  // Galvanized touring steel (roughnessMap drives exact 0.26..0.52 range, metalness 0.84, bumpScale 0.025)
  const trussSteelMat = new THREE.MeshStandardMaterial({
    color: 0x3a495e,
    metalness: 0.84,
    roughness: 1.0,
    roughnessMap: trussMaps.roughnessMap,
    bumpMap: trussMaps.bumpMap,
    bumpScale: 0.025
  });
  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    metalness: 0.65,
    roughness: 0.44
  });
  const hardwareRimMat = new THREE.MeshStandardMaterial({
    color: 0x3d4b60,
    metalness: 0.86,
    roughness: 1.0,
    roughnessMap: trussMaps.roughnessMap,
    bumpMap: trussMaps.bumpMap,
    bumpScale: 0.018
  });
  const scrimMat = new THREE.MeshStandardMaterial({
    color: 0x070a10,
    metalness: 0.15,
    roughness: 0.92,
    side: THREE.DoubleSide
  });

  // Collect ALL static non-instanced brackets, base plates, wing scrims, bumpers, chains & rails for merging!
  const staticPartsRaw = new THREE.Group();
  staticPartsRaw.name = 'TrussStaticHardware';

  // --- 1. TALL OVERHEAD GANTRY + 4 VERTICAL STROBE & SPEAKER TOWERS (2 InstancedMeshes!) ---
  const allTubes: TubeInstance[] = [];
  const gantryMidY = (gantryBottomY + gantryTopY) * 0.5;
  const gantryFrontZ = gantryZ + 1.1;
  const gantryBackZ = gantryZ - 1.3;

  addBoxTrussSpan(
    allTubes,
    new THREE.Vector3(-gantryHalfWidth, gantryBottomY + 0.35, gantryFrontZ),
    new THREE.Vector3(gantryHalfWidth, gantryBottomY + 0.35, gantryFrontZ),
    0.72,
    1.5
  );
  addBoxTrussSpan(
    allTubes,
    new THREE.Vector3(-gantryHalfWidth, gantryTopY - 0.35, gantryFrontZ),
    new THREE.Vector3(gantryHalfWidth, gantryTopY - 0.35, gantryFrontZ),
    0.72,
    1.5
  );
  addBoxTrussSpan(
    allTubes,
    new THREE.Vector3(-gantryHalfWidth, gantryTopY - 0.35, gantryBackZ),
    new THREE.Vector3(gantryHalfWidth, gantryTopY - 0.35, gantryBackZ),
    0.68,
    1.6
  );

  const gantryBays = 10;
  const gantryStep = (gantryHalfWidth * 2) / gantryBays;
  for (let b = 0; b <= gantryBays; b++) {
    const x = -gantryHalfWidth + b * gantryStep;
    allTubes.push(
      { start: new THREE.Vector3(x, gantryBottomY + 0.35, gantryFrontZ), end: new THREE.Vector3(x, gantryTopY - 0.35, gantryFrontZ), isChord: true },
      { start: new THREE.Vector3(x, gantryBottomY + 0.35, gantryBackZ), end: new THREE.Vector3(x, gantryTopY - 0.35, gantryBackZ), isChord: false },
      { start: new THREE.Vector3(x, gantryTopY - 0.35, gantryFrontZ), end: new THREE.Vector3(x, gantryTopY - 0.35, gantryBackZ), isChord: false }
    );
    if (b < gantryBays) {
      const xNext = x + gantryStep;
      allTubes.push(
        { start: new THREE.Vector3(x, gantryBottomY + 0.35, gantryFrontZ), end: new THREE.Vector3(xNext, gantryTopY - 0.35, gantryFrontZ), isChord: false },
        { start: new THREE.Vector3(x, gantryTopY - 0.35, gantryFrontZ), end: new THREE.Vector3(xNext, gantryBottomY + 0.35, gantryFrontZ), isChord: false }
      );
    }
  }

  for (const side of [-1, 1]) {
    addBoxTrussSpan(
      allTubes,
      new THREE.Vector3(side * 19.25, 0.08, -13.1),
      new THREE.Vector3(side * 19.25, gantryTopY - 0.2, -13.1),
      0.78,
      1.45
    );

    const ix = side * innerTowerX;
    addBoxTrussSpan(allTubes, new THREE.Vector3(ix, 0.1, innerTowerZ), new THREE.Vector3(ix, innerTowerHeight, innerTowerZ), 1.15, 1.45);
    addBoxTrussSpan(
      allTubes,
      new THREE.Vector3(ix - side * 1.9, innerTowerHeight - 0.35, innerTowerZ + 0.35),
      new THREE.Vector3(ix + side * 1.65, innerTowerHeight - 0.35, innerTowerZ + 0.35),
      0.58,
      1.15
    );
    allTubes.push({
      start: new THREE.Vector3(ix + side * 1.45, 0.5, innerTowerZ + 0.65),
      end: new THREE.Vector3(ix + side * 1.45, innerTowerHeight - 1.2, innerTowerZ + 0.65),
      isChord: true
    });

    const ox = side * outerTowerX;
    addBoxTrussSpan(allTubes, new THREE.Vector3(ox, 0.1, outerTowerZ), new THREE.Vector3(ox, outerTowerHeight, outerTowerZ), 1.25, 1.45);
    addBoxTrussSpan(
      allTubes,
      new THREE.Vector3(ox - side * 2.1, outerTowerHeight - 0.3, outerTowerZ + 0.3),
      new THREE.Vector3(ox + side * 1.8, outerTowerHeight - 0.3, outerTowerZ + 0.3),
      0.62,
      1.1
    );
    allTubes.push({
      start: new THREE.Vector3(ox - side * 1.15, 0.5, outerTowerZ + 0.72),
      end: new THREE.Vector3(ox - side * 1.15, outerTowerHeight - 0.9, outerTowerZ + 0.72),
      isChord: true
    });

    const innerBase = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 2.0), darkHousingMat);
    innerBase.position.set(ix, 0.09, innerTowerZ);
    staticPartsRaw.add(innerBase);

    const outerBase = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.18, 2.1), darkHousingMat);
    outerBase.position.set(ox, 0.09, outerTowerZ);
    staticPartsRaw.add(outerBase);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(5.6, 0);
    wingShape.lineTo(5.6, 3.6);
    wingShape.lineTo(0, 5.4);
    wingShape.closePath();
    const wingScrim = new THREE.Mesh(new THREE.ShapeGeometry(wingShape), scrimMat);
    wingScrim.position.set(side * (innerTowerX - 0.8), 0.05, innerTowerZ + 0.45);
    if (side < 0) wingScrim.scale.x = -1;
    wingScrim.rotation.y = -side * 0.18;
    staticPartsRaw.add(wingScrim);
  }

  const chordMesh = buildInstancedTubes(allTubes.filter((t) => t.isChord), 0.044, trussSteelMat);
  chordMesh.name = 'TrussMainChords';
  const strutMesh = buildInstancedTubes(allTubes.filter((t) => !t.isChord), 0.025, trussSteelMat);
  strutMesh.name = 'TrussWebStruts';
  group.add(chordMesh, strutMesh);

  for (const lx of [-16.0, -5.5, 5.5, 16.0]) {
    const l = new THREE.PointLight(0x6ecbff, 22, 26, 1.4);
    l.position.set(lx, gantryMidY + 0.5, gantryFrontZ + 2.2);
    group.add(l);
  }

  // --- 2. 24 INSTANCED MOVING-HEAD FIXTURES (3 InstancedMeshes!) ---
  const mhPositions: { pos: THREE.Vector3; rotZ: number; colorType: number }[] = [];
  for (let i = 0; i < 18; i++) {
    const fx = -17.5 + (i / 17) * 35.0;
    mhPositions.push({
      pos: new THREE.Vector3(fx, gantryBottomY - 0.12, gantryFrontZ + 0.25),
      rotZ: -fx * 0.018,
      colorType: i < 6 ? 0 : i > 11 ? 2 : 1
    });
  }
  for (const side of [-1, 1]) {
    for (let k = -1; k <= 1; k++) {
      mhPositions.push({
        pos: new THREE.Vector3(side * outerTowerX + k * 1.15, outerTowerHeight - 0.72, outerTowerZ + 0.45),
        rotZ: -side * 0.22,
        colorType: side < 0 ? 0 : 2
      });
    }
  }

  const mhCount = mhPositions.length;
  const mhLensGeo = new THREE.CircleGeometry(0.125, 10);
  mhLensGeo.rotateX(Math.PI * 0.5);

  const mhBaseInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.22, 0.34), darkHousingMat, mhCount);
  const mhBarrelInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.16, 0.48, 10), hardwareRimMat, mhCount);
  const mhLensInst = new THREE.InstancedMesh(mhLensGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), mhCount);
  setReflectorVisibility(mhBaseInst, false);
  setReflectorVisibility(mhBarrelInst, false);

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const unitScale = new THREE.Vector3(1, 1, 1);

  const cCyan = new THREE.Color(0x26f7ff).multiplyScalar(1.9);
  const cWarm = new THREE.Color(0xffc268).multiplyScalar(1.7);
  const cRed = new THREE.Color(0xff264a).multiplyScalar(1.9);

  for (let i = 0; i < mhCount; i++) {
    const item = mhPositions[i];
    tmpPos.copy(item.pos);
    tmpQuat.identity();
    tmpMat.compose(tmpPos, tmpQuat, unitScale);
    mhBaseInst.setMatrixAt(i, tmpMat);

    tmpPos.set(item.pos.x, item.pos.y - 0.34, item.pos.z + 0.08);
    tmpEuler.set(0.32, 0, item.rotZ);
    tmpQuat.setFromEuler(tmpEuler);
    tmpMat.compose(tmpPos, tmpQuat, unitScale);
    mhBarrelInst.setMatrixAt(i, tmpMat);

    tmpPos.add(new THREE.Vector3(0, -0.245, 0).applyQuaternion(tmpQuat));
    tmpMat.compose(tmpPos, tmpQuat, unitScale);
    mhLensInst.setMatrixAt(i, tmpMat);
    mhLensInst.setColorAt(i, item.colorType === 0 ? cCyan : item.colorType === 2 ? cRed : cWarm);
  }
  mhBaseInst.instanceMatrix.needsUpdate = true;
  mhBarrelInst.instanceMatrix.needsUpdate = true;
  mhLensInst.instanceMatrix.needsUpdate = true;
  if (mhLensInst.instanceColor) mhLensInst.instanceColor.needsUpdate = true;
  group.add(mhBaseInst, mhBarrelInst, mhLensInst);

  // --- 3. 48 VERTICAL TOWER STROBES (2 InstancedMeshes + 1 Instanced Glow Flare Mesh!) ---
  const strobesPerTower = 12;
  const totalTowerStrobes = strobesPerTower * 4;
  const strobeFaceGeo = new THREE.PlaneGeometry(0.36, 0.74);

  const towerStrobeUniforms = {
    uTime: { value: 0 },
    uKick: { value: 0.3 },
    uMid: { value: 0.3 }
  };
  const towerStrobeFaceMat = new THREE.ShaderMaterial({
    uniforms: towerStrobeUniforms,
    vertexShader: /* glsl */ `
      attribute float aRow;
      attribute float aTower;
      uniform float uTime;
      uniform float uKick;
      uniform float uMid;
      varying vec2 vUv;
      varying float vPower;
      void main() {
        vUv = uv;
        float wave = 0.5 + 0.5 * sin(uTime * (3.4 + uMid * 3.0) - aRow * 0.55 + aTower * 1.15);
        float stagger = 0.5 + 0.5 * cos(uTime * 1.9 + aRow * 0.38);
        vPower = 0.88 + wave * (0.62 + uMid * 0.75) + stagger * 0.22 + uKick * 0.85;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vPower;
      void main() {
        vec2 c = abs(vUv * 2.0 - 1.0);
        float core = 1.0 - smoothstep(0.15, 0.98, max(c.x, c.y));
        float cellGap = smoothstep(0.0, 0.08, fract(vUv.y * 4.0)) * smoothstep(0.0, 0.08, 1.0 - fract(vUv.y * 4.0));
        vec3 col = mix(vec3(0.14, 0.88, 1.0), vec3(0.92, 0.99, 1.0), clamp(core * 0.78 + vPower * 0.14, 0.0, 1.0)) * (1.25 * vPower);
        gl_FragColor = vec4(col * mix(0.65, 1.0, cellGap), 1.0);
      }
    `
  });

  const towerStrobeHousingInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.88, 0.28), darkHousingMat, totalTowerStrobes);
  const towerStrobeFaceInst = new THREE.InstancedMesh(strobeFaceGeo, towerStrobeFaceMat, totalTowerStrobes);
  towerStrobeFaceInst.name = 'SideTowerStrobeFaces';
  setReflectorVisibility(towerStrobeHousingInst, false);

  const rowAttr = new Float32Array(totalTowerStrobes);
  const towerAttr = new Float32Array(totalTowerStrobes);
  const towerFlarePositions: THREE.Vector3[] = [];
  const towerFlareScales: [number, number][] = [];
  const towerFlarePhases: number[] = [];

  const towerConfigs = [
    { x: -innerTowerX - 1.45, z: innerTowerZ + 0.72, yMin: 2.6, yMax: 18.4, yaw: 0.22, id: 0 },
    { x: -outerTowerX + 1.15, z: outerTowerZ + 0.78, yMin: 2.4, yMax: 19.2, yaw: 0.28, id: 1 },
    { x: innerTowerX + 1.45, z: innerTowerZ + 0.72, yMin: 2.6, yMax: 18.4, yaw: -0.22, id: 2 },
    { x: outerTowerX - 1.15, z: outerTowerZ + 0.78, yMin: 2.4, yMax: 19.2, yaw: -0.28, id: 3 }
  ];

  let tsIdx = 0;
  for (const cfg of towerConfigs) {
    tmpEuler.set(0, cfg.yaw, 0);
    tmpQuat.setFromEuler(tmpEuler);
    for (let r = 0; r < strobesPerTower; r++) {
      const frac = r / (strobesPerTower - 1);
      const y = cfg.yMin + frac * (cfg.yMax - cfg.yMin);
      tmpPos.set(cfg.x, y, cfg.z);
      tmpMat.compose(tmpPos, tmpQuat, unitScale);
      towerStrobeHousingInst.setMatrixAt(tsIdx, tmpMat);

      tmpPos.add(new THREE.Vector3(0, 0, 0.148).applyQuaternion(tmpQuat));
      tmpMat.compose(tmpPos, tmpQuat, unitScale);
      towerStrobeFaceInst.setMatrixAt(tsIdx, tmpMat);

      rowAttr[tsIdx] = r;
      towerAttr[tsIdx] = cfg.id;
      towerFlarePositions.push(tmpPos.clone().add(new THREE.Vector3(0, 0, 0.15)));
      towerFlareScales.push([2.7, 2.25]);
      towerFlarePhases.push(frac + cfg.id * 0.18);
      tsIdx++;
    }
  }

  strobeFaceGeo.setAttribute('aRow', new THREE.InstancedBufferAttribute(rowAttr, 1));
  strobeFaceGeo.setAttribute('aTower', new THREE.InstancedBufferAttribute(towerAttr, 1));
  towerStrobeHousingInst.instanceMatrix.needsUpdate = true;
  towerStrobeFaceInst.instanceMatrix.needsUpdate = true;
  towerStrobeHousingInst.frustumCulled = false;
  towerStrobeFaceInst.frustumCulled = false;
  group.add(towerStrobeHousingInst, towerStrobeFaceInst);

  const cyanGlowTex = createCyanStrobeGlowTexture();
  const towerFlares = createInstancedGlowFlares(towerFlarePositions, towerFlareScales, towerFlarePhases, cyanGlowTex, 'tower');
  towerFlares.mesh.name = 'SideTowerStrobeFlares';
  group.add(towerFlares.mesh);

  for (const side of [-1, 1]) {
    const sideCyanBounce = new THREE.PointLight(0x28e8ff, 16, 28, 1.5);
    sideCyanBounce.position.set(side * 24.5, 9.5, -11.5);
    group.add(sideCyanBounce);
  }

  // --- 4. HANGING J-CURVED LINE-ARRAY SPEAKER STACKS (2 x 12 cabinets, 3 InstancedMeshes!) ---
  const speakerGrilleMat = new THREE.MeshStandardMaterial({
    color: 0x161c26,
    metalness: 0.65,
    roughness: 0.46
  });

  const cabWidth = 1.28;
  const cabHeight = 0.44;
  const cabDepth = 0.78;
  const cabsPerSide = 12;
  const totalCabs = cabsPerSide * 2;

  const cabBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(cabWidth, cabHeight, cabDepth), darkHousingMat, totalCabs);
  const cabGrilleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(cabWidth * 0.9, cabHeight * 0.84, 0.05), speakerGrilleMat, totalCabs);
  const cabLinkInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.04, cabHeight * 0.92, 0.12), hardwareRimMat, totalCabs * 2);
  setReflectorVisibility(cabLinkInst, false);

  const bumperGeo = new THREE.BoxGeometry(1.42, 0.18, 1.05);
  const chainGeo = new THREE.CylinderGeometry(0.022, 0.022, 2.2, 6, 1, true);
  const clusterMat = new THREE.Matrix4();
  const cabMat = new THREE.Matrix4();
  const cabWorldMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const worldMat = new THREE.Matrix4();
  const clusterQuat = new THREE.Quaternion();
  const cabQuat = new THREE.Quaternion();
  const cabPos = new THREE.Vector3();

  let cabIdx = 0;
  let linkIdx = 0;
  for (const side of [-1, 1]) {
    const cluster = new THREE.Group();
    cluster.position.set(side * (innerTowerX - 1.35), innerTowerHeight - 2.4, innerTowerZ + 0.85);
    cluster.rotation.y = -side * THREE.MathUtils.degToRad(12);
    cluster.add(new THREE.Mesh(bumperGeo, hardwareRimMat));
    for (const zOff of [-0.36, 0.36]) {
      const chain = new THREE.Mesh(chainGeo, hardwareRimMat);
      chain.position.set(0, 1.1, zOff);
      cluster.add(chain);
    }
    staticPartsRaw.add(cluster);

    clusterQuat.setFromEuler(cluster.rotation);
    clusterMat.compose(cluster.position, clusterQuat, unitScale);

    let curY = -0.34;
    let curZ = 0;
    for (let i = 0; i < cabsPerSide; i++) {
      const t = i / (cabsPerSide - 1);
      const tiltRad = THREE.MathUtils.degToRad(2 + t * t * 24);
      cabPos.set(0, curY, curZ);
      cabQuat.setFromEuler(new THREE.Euler(tiltRad, 0, 0));
      cabMat.compose(cabPos, cabQuat, unitScale);
      cabWorldMat.multiplyMatrices(clusterMat, cabMat);

      cabBodyInst.setMatrixAt(cabIdx, cabWorldMat);
      localMat.makeTranslation(0, 0, cabDepth * 0.5 + 0.015);
      worldMat.multiplyMatrices(cabWorldMat, localMat);
      cabGrilleInst.setMatrixAt(cabIdx, worldMat);

      for (const sSide of [-1, 1]) {
        localMat.makeTranslation(sSide * (cabWidth * 0.5 + 0.02), 0, cabDepth * 0.22);
        worldMat.multiplyMatrices(cabWorldMat, localMat);
        cabLinkInst.setMatrixAt(linkIdx++, worldMat);
      }

      cabIdx++;
      curY -= 0.5 * Math.cos(tiltRad);
      curZ -= 0.5 * Math.sin(tiltRad) * 0.72;
    }
  }
  cabBodyInst.instanceMatrix.needsUpdate = true;
  cabGrilleInst.instanceMatrix.needsUpdate = true;
  cabLinkInst.instanceMatrix.needsUpdate = true;
  group.add(cabBodyInst, cabGrilleInst, cabLinkInst);

  // --- 5. FULL-WIDTH FRONT-BARRIER LED STROBE BAR (36 instanced strobes!) ---
  const railMesh = new THREE.Mesh(
    new THREE.BoxGeometry(frontStrobeHalfWidth * 2 + 0.8, 0.07, 0.24),
    darkHousingMat
  );
  railMesh.position.set(0, frontStrobeY - 0.035, frontStrobeZ - 0.04);
  staticPartsRaw.add(railMesh);

  // Merge all static bases, scrims, bumpers, chains & rail into 3 draw calls!
  group.add(mergeStaticMeshGroup(staticPartsRaw));

  const lipLensGeo = new THREE.PlaneGeometry(0.82, 0.105);
  const frontStrobeUniforms = {
    uTime: { value: 0 },
    uKick: { value: 0.3 },
    uKickHit: { value: 0.0 }
  };
  const frontStrobeMat = new THREE.ShaderMaterial({
    uniforms: frontStrobeUniforms,
    vertexShader: /* glsl */ `
      attribute float aIndexNorm;
      uniform float uTime;
      uniform float uKick;
      uniform float uKickHit;
      varying vec2 vUv;
      varying float vPower;
      void main() {
        vUv = uv;
        float distCenter = abs(aIndexNorm * 2.0 - 1.0);
        float ripple = 0.5 + 0.5 * cos(uTime * 5.2 - distCenter * 8.0);
        vPower = 0.95 + ripple * 0.35 + uKick * 1.15 + uKickHit * 0.95;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vPower;
      void main() {
        vec2 c = abs(vUv * 2.0 - 1.0);
        float core = 1.0 - smoothstep(0.1, 0.96, max(c.x * 0.65, c.y));
        vec3 col = mix(vec3(0.18, 0.92, 1.0), vec3(0.95, 0.99, 1.0), clamp(core * 0.8 + vPower * 0.12, 0.0, 1.0));
        gl_FragColor = vec4(col * (1.25 * vPower), 1.0);
      }
    `
  });

  const lipHousingInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 0.14, 0.18), darkHousingMat, frontStrobeCount);
  const lipLensInst = new THREE.InstancedMesh(lipLensGeo, frontStrobeMat, frontStrobeCount);
  lipLensInst.name = 'FrontBarrierStrobeBar';
  setReflectorVisibility(lipHousingInst, false);

  const indexNormArr = new Float32Array(frontStrobeCount);
  const lipFlarePositions: THREE.Vector3[] = [];
  const lipFlareScales: [number, number][] = [];
  const lipFlarePhases: number[] = [];

  for (let i = 0; i < frontStrobeCount; i++) {
    const u = i / (frontStrobeCount - 1);
    const x = -frontStrobeHalfWidth + u * (frontStrobeHalfWidth * 2);
    tmpPos.set(x, frontStrobeY, frontStrobeZ);
    tmpQuat.identity();
    tmpMat.compose(tmpPos, tmpQuat, unitScale);
    lipHousingInst.setMatrixAt(i, tmpMat);

    tmpPos.set(x, frontStrobeY + 0.005, frontStrobeZ + 0.095);
    tmpMat.compose(tmpPos, tmpQuat, unitScale);
    lipLensInst.setMatrixAt(i, tmpMat);

    indexNormArr[i] = u;
    lipFlarePositions.push(new THREE.Vector3(x, frontStrobeY + 0.04, frontStrobeZ + 0.16));
    lipFlareScales.push([2.65, 1.05]);
    lipFlarePhases.push(u);
  }

  lipLensGeo.setAttribute('aIndexNorm', new THREE.InstancedBufferAttribute(indexNormArr, 1));
  lipHousingInst.instanceMatrix.needsUpdate = true;
  lipLensInst.instanceMatrix.needsUpdate = true;
  lipHousingInst.frustumCulled = false;
  lipLensInst.frustumCulled = false;
  group.add(lipHousingInst, lipLensInst);

  const lipFlares = createInstancedGlowFlares(lipFlarePositions, lipFlareScales, lipFlarePhases, cyanGlowTex, 'frontBar');
  lipFlares.mesh.name = 'FrontBarrierStrobeFlares';
  group.add(lipFlares.mesh);

  const update = (time: number, audio?: AudioFrameState) => {
    const kick = audio ? audio.kick : 0.3;
    const mid = audio ? audio.mid : 0.3;
    const kickHit = audio ? audio.kickHit : 0.0;

    towerStrobeUniforms.uTime.value = time;
    towerStrobeUniforms.uKick.value = kick;
    towerStrobeUniforms.uMid.value = mid;

    towerFlares.uniforms.uTime.value = time;
    towerFlares.uniforms.uKick.value = kick;
    towerFlares.uniforms.uMid.value = mid;

    frontStrobeUniforms.uTime.value = time;
    frontStrobeUniforms.uKick.value = kick;
    frontStrobeUniforms.uKickHit.value = kickHit;

    lipFlares.uniforms.uTime.value = time;
    lipFlares.uniforms.uKick.value = kick;
    lipFlares.uniforms.uMid.value = mid;
  };

  return { group, update };
}
