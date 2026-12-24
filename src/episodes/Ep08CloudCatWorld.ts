import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSETS } from '../config/assets';
import { createSeededRandom } from '../config/constants';
import { mergeStaticMeshGroup, setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState } from '../types/stage';

export interface Ep08WorldController {
  group: THREE.Group;
  ready: Promise<void>;
  setVisible: (visible: boolean) => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

interface CatChefActor {
  root: THREE.Group;
  basePos: THREE.Vector3;
  baseRotY: number;
  phase: number;
  bobAmp: number;
  bankAmp: number;
}

interface InstancedPropSpec {
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  scale: number;
  spinVel: THREE.Vector3;
  phase: number;
  bobAmp: number;
  kickAmp: number;
}

function createFlockedPlushMaterial(
  baseHex: number,
  rimHex: number,
  velvetStrength = 0.32
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: baseHex,
    roughness: 0.94,
    metalness: 0.0
  });

  const rimColor = new THREE.Color(rimHex);
  mat.customProgramCacheKey = () => 'flocked-plush-velvet-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVelvetRimColor = { value: rimColor };
    shader.uniforms.uVelvetStrength = { value: velvetStrength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uVelvetRimColor;
        uniform float uVelvetStrength;`
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 velvetV = normalize(vViewPosition + vec3(0.0, 0.0, 1e-5));
        vec3 velvetN = normalize(normal + vec3(0.0, 1e-5, 0.0));
        float velvetNdv = clamp(dot(velvetN, velvetV), 0.0, 1.0);
        float velvetRim = pow(max(1e-4, 1.0 - velvetNdv), 2.25);
        float velvetWrap = pow(max(1e-4, 1.0 - velvetNdv), 1.15);
        outgoingLight += uVelvetRimColor * (velvetRim * uVelvetStrength + velvetWrap * uVelvetStrength * 0.14);
        #include <opaque_fragment>`
      );
  };
  return mat;
}

function createStarSugarParticles(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const rand = createSeededRandom(808888);
  const count = 500;

  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const origins = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const pastelPalette = [
    new THREE.Color(0x6ee8ff),
    new THREE.Color(0xff8ec8),
    new THREE.Color(0xffe68a),
    new THREE.Color(0xb8f5dc),
    new THREE.Color(0xdcc2ff),
    new THREE.Color(0xfff8f2)
  ];

  for (let i = 0; i < count; i++) {
    origins[i * 3 + 0] = (rand() * 2 - 1) * 24.5;
    origins[i * 3 + 1] = 1.6 + rand() * 20.5;
    origins[i * 3 + 2] = -14.0 + rand() * 28.0;

    const c = pastelPalette[Math.floor(rand() * pastelPalette.length)];
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    meta[i * 3 + 0] = 0.22 + rand() * 0.42;
    meta[i * 3 + 1] = rand() * Math.PI * 2;
    meta[i * 3 + 2] = 0.45 + rand() * 0.95;
  }

  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(colors, 3));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(meta, 3));
  geo.instanceCount = count;

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uHigh: { value: 0.25 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute vec3 aColor;
      attribute vec3 aMeta;
      uniform float uTime;
      uniform float uKick;
      uniform float uHigh;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vUv = uv;
        vColor = aColor;
        float baseSize = aMeta.x;
        float phase = aMeta.y;
        float speed = aMeta.z;

        float t = uTime * speed + phase;
        vec3 center = aOrigin;
        center.x += sin(t * 0.72 + phase) * 1.15;
        center.y = 1.4 + mod(aOrigin.y + uTime * (0.28 + speed * 0.18), 21.0);
        center.z += cos(t * 0.58 + phase * 1.3) * 0.95;

        float twinkle = 0.42 + 0.58 * pow(max(1e-4, 0.5 + 0.5 * sin(uTime * (3.2 + speed * 2.2) + phase * 7.0)), 2.2);
        vTwinkle = twinkle * (0.85 + uHigh * 0.48 + uKick * 0.24);

        float sz = baseSize * (0.78 + 0.42 * twinkle + uKick * 0.18);
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = center + camRight * (position.x * sz) + camUp * (position.y * sz);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 14.0);
        float halo = exp(-r2 * 4.5) * (1.0 - r2);
        float star = (exp(-abs(p.y) * 12.0) * exp(-abs(p.x) * 2.8) + exp(-abs(p.x) * 12.0) * exp(-abs(p.y) * 2.8)) * 0.55;
        float alpha = clamp((core * 0.92 + halo * 0.42 + star * 0.78) * vTwinkle * 0.78, 0.0, 1.0);
        if (alpha < 0.005) discard;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.98), clamp(core * 0.65 + star * 0.3, 0.0, 1.0));
        gl_FragColor = vec4(col * alpha * 1.15, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Ep08StarSugarSparkles';
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  setReflectorVisibility(mesh, false);
  return { mesh, uniforms };
}

function extractFirstGeometry(root: THREE.Object3D): THREE.BufferGeometry | null {
  let found: THREE.BufferGeometry | null = null;
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!found && obj instanceof THREE.Mesh) {
      const cloned = obj.geometry.clone();
      cloned.applyMatrix4(obj.matrixWorld);
      found = cloned;
    }
  });
  return found;
}

export function createEp08World(): Ep08WorldController {
  const group = new THREE.Group();
  group.name = 'Ep08CloudCatCafeWorld';
  group.visible = false;

  const sunKeyLight = new THREE.DirectionalLight(0xfff4e0, 1.38);
  sunKeyLight.position.set(8.0, 22.0, 16.0);
  group.add(sunKeyLight);

  group.add(new THREE.HemisphereLight(0x88e0ff, 0xffc6df, 0.78));

  const leftPastelRim = new THREE.PointLight(0x7ae8ff, 14.0, 36.0, 1.5);
  leftPastelRim.position.set(-14.0, 11.0, -7.5);
  group.add(leftPastelRim);

  const rightPastelRim = new THREE.PointLight(0xffa4cf, 14.0, 36.0, 1.5);
  rightPastelRim.position.set(14.0, 11.0, -7.5);
  group.add(rightPastelRim);

  const sparkles = createStarSugarParticles();
  group.add(sparkles.mesh);

  const catActors: CatChefActor[] = [];
  let marshInst: THREE.InstancedMesh | null = null;
  let croisInst: THREE.InstancedMesh | null = null;
  const marshProps: InstancedPropSpec[] = [];
  const croisProps: InstancedPropSpec[] = [];

  const loader = new GLTFLoader();
  const loadGlb = (url: string): Promise<THREE.Group | null> =>
    new Promise((resolve) => {
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          console.error(`[Ep08World] Failed to load ${url}:`, err);
          resolve(null);
        }
      );
    });

  const glossyEyeVinylMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b0c12,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06
  });
  const eyeCatchlightMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
  const chefHatVelvetMat = createFlockedPlushMaterial(0xf2ece4, 0xffffff, 0.26);
  const innerEarVelvetMat = createFlockedPlushMaterial(0xf49ab6, 0xffd2e2, 0.28);

  const ready = Promise.all([
    loadGlb(ASSETS.models.ep08CatChef),
    loadGlb(ASSETS.models.ep08Marshmallow),
    loadGlb(ASSETS.models.ep08Croissant)
  ]).then(([catTemplate, marshTemplate, croisTemplate]) => {
    // --- 4 GIANT TACTILE 3D PASTEL CAT-CHEFS (each merged cleanly by material!) ---
    if (catTemplate) {
      const catSpecs = [
        { name: 'CatChef_MatchaGreen', furHex: 0x9fd975, furRimHex: 0xdff7c6, apronAccentHex: 0xf7a8c6, boardHex: 0x9de6c8, boardGlowHex: 0x5ce1ff, pos: new THREE.Vector3(-9.5, 6.2, -11.8), scale: 3.72, rotY: 0.28, phase: 0.2 },
        { name: 'CatChef_StrawberryPink', furHex: 0xf79ab5, furRimHex: 0xffd6e5, apronAccentHex: 0xfff0e4, boardHex: 0xffa6ca, boardGlowHex: 0xff7eb8, pos: new THREE.Vector3(-4.4, 5.4, -10.6), scale: 3.85, rotY: 0.14, phase: 1.55 },
        { name: 'CatChef_CreamCalico', furHex: 0xf5e6cf, furRimHex: 0xfff8eb, apronAccentHex: 0x86e2f7, boardHex: 0xffe49e, boardGlowHex: 0xffe066, pos: new THREE.Vector3(4.8, 5.5, -10.6), scale: 3.92, rotY: -0.14, phase: 3.05 },
        { name: 'CatChef_Lavender', furHex: 0xbfa6ee, furRimHex: 0xe6d8ff, apronAccentHex: 0xf9a8c9, boardHex: 0xc2b0ff, boardGlowHex: 0xc494ff, pos: new THREE.Vector3(10.2, 6.6, -11.6), scale: 4.05, rotY: -0.26, phase: 4.4 }
      ];

      for (const spec of catSpecs) {
        const clone = catTemplate.clone(true);
        clone.name = spec.name;
        const furMat = createFlockedPlushMaterial(spec.furHex, spec.furRimHex, 0.36);
        const apronWhiteMat = createFlockedPlushMaterial(0xf3ece4, 0xffffff, 0.24);
        const apronAccentMat = createFlockedPlushMaterial(spec.apronAccentHex, 0xffe6f2, 0.28);
        const boardMat = new THREE.MeshPhysicalMaterial({
          color: spec.boardHex,
          roughness: 0.32,
          metalness: 0.04,
          clearcoat: 0.45,
          clearcoatRoughness: 0.18
        });
        const boardGlowMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(spec.boardGlowHex).multiplyScalar(1.25)
        });

        clone.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const nodeName = obj.name || obj.parent?.name || '';
          const parentName = obj.parent?.name || '';
          const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];

          const mapMat = (m: THREE.Material): THREE.Material => {
            const mName = m.name || '';
            if (nodeName.includes('FurBody') || parentName.includes('FurBody') || mName === 'Mat_CatFur') return furMat;
            if (nodeName.includes('ChefHat') || parentName.includes('ChefHat')) return chefHatVelvetMat;
            if (nodeName.includes('ChefApron') || parentName.includes('ChefApron')) {
              return mName === 'Mat_PinkSoft' ? apronAccentMat : apronWhiteMat;
            }
            if (nodeName.includes('InnerEars') || parentName.includes('InnerEars')) return innerEarVelvetMat;
            if (nodeName.includes('EyesGlossy') || parentName.includes('EyesGlossy')) {
              return mName === 'Mat_EyeCatchlight' ? eyeCatchlightMat : glossyEyeVinylMat;
            }
            if (nodeName.includes('BoardGlow') || parentName.includes('BoardGlow') || mName === 'Mat_BoardGlow') return boardGlowMat;
            if (nodeName.includes('HoverBoard') || parentName.includes('HoverBoard') || mName === 'Mat_BoardPastel') return boardMat;
            return m;
          };

          obj.material = Array.isArray(obj.material) ? origMats.map(mapMat) : mapMat(origMats[0]);
        });

        const mergedCat = mergeStaticMeshGroup(clone);
        const pivot = new THREE.Group();
        pivot.position.copy(spec.pos);
        pivot.rotation.y = spec.rotY;
        mergedCat.scale.setScalar(spec.scale);
        pivot.add(mergedCat);
        group.add(pivot);

        catActors.push({
          root: pivot,
          basePos: spec.pos.clone(),
          baseRotY: spec.rotY,
          phase: spec.phase,
          bobAmp: 0.34,
          bankAmp: 0.085
        });
      }
    }

    // --- 16 GIANT PASTEL MARSHMALLOWS (1 InstancedMesh = 1 draw call!) ---
    if (marshTemplate) {
      const marshGeo = extractFirstGeometry(marshTemplate);
      if (marshGeo) {
        const randM = createSeededRandom(808111);
        const marshPalette = [0xffb3d1, 0xf7eee2, 0xffe596, 0xa6edd0, 0x9ce2ff, 0xd9c2ff];
        const marshMat = createFlockedPlushMaterial(0xffffff, 0xfff6fc, 0.24);
        marshMat.roughness = 0.68;

        const marshSpecs: { pos: [number, number, number]; scale: number; pal: number }[] = [
          { pos: [16.8, 19.2, -9.2], scale: 3.45, pal: 1 },
          { pos: [19.4, 17.6, -8.8], scale: 3.55, pal: 0 },
          { pos: [20.6, 11.4, -9.6], scale: 2.95, pal: 3 },
          { pos: [13.2, 16.4, -10.8], scale: 2.65, pal: 0 },
          { pos: [10.4, 13.8, -10.2], scale: 2.45, pal: 0 },
          { pos: [8.4, 18.0, -11.2], scale: 2.35, pal: 5 },
          { pos: [-19.2, 18.4, -9.0], scale: 3.35, pal: 4 },
          { pos: [-16.6, 19.8, -9.8], scale: 2.95, pal: 2 },
          { pos: [-18.8, 12.2, -9.4], scale: 2.75, pal: 0 },
          { pos: [-13.4, 5.4, -8.4], scale: 3.25, pal: 0 },
          { pos: [-8.8, 17.2, -10.8], scale: 2.45, pal: 1 },
          { pos: [-3.2, 15.8, -11.0], scale: 2.3, pal: 4 },
          { pos: [2.2, 16.8, -10.6], scale: 2.5, pal: 2 },
          { pos: [15.4, 8.6, -9.0], scale: 2.6, pal: 1 },
          { pos: [-14.8, 15.2, -10.4], scale: 2.55, pal: 3 },
          { pos: [6.4, 19.6, -9.8], scale: 2.85, pal: 4 }
        ];

        marshInst = new THREE.InstancedMesh(marshGeo, marshMat, marshSpecs.length);
        marshInst.name = 'Ep08MarshmallowsInstanced';
        marshInst.frustumCulled = false;

        const c = new THREE.Color();
        for (let i = 0; i < marshSpecs.length; i++) {
          const sp = marshSpecs[i];
          c.setHex(marshPalette[sp.pal % marshPalette.length]);
          marshInst.setColorAt(i, c);
          marshProps.push({
            basePos: new THREE.Vector3(...sp.pos),
            baseRot: new THREE.Euler((randM() - 0.5) * 1.4, randM() * Math.PI * 2, (randM() - 0.5) * 1.2),
            scale: sp.scale,
            spinVel: new THREE.Vector3((randM() - 0.5) * 0.45, (randM() - 0.5) * 0.65, (randM() - 0.5) * 0.4),
            phase: randM() * Math.PI * 2,
            bobAmp: 0.36 + randM() * 0.28,
            kickAmp: 0.38 + randM() * 0.28
          });
        }
        if (marshInst.instanceColor) marshInst.instanceColor.needsUpdate = true;
        group.add(marshInst);
      }
    }

    // --- 10 GOLDEN 3D CROISSANTS (1 InstancedMesh = 1 draw call!) ---
    if (croisTemplate) {
      const croisGeo = extractFirstGeometry(croisTemplate);
      if (croisGeo) {
        const randC = createSeededRandom(808222);
        const croissantMat = new THREE.MeshPhysicalMaterial({
          color: 0xe6983c,
          roughness: 0.36,
          metalness: 0.04,
          clearcoat: 0.38,
          clearcoatRoughness: 0.22
        });

        const croisSpecs: { pos: [number, number, number]; scale: number }[] = [
          { pos: [19.8, 14.4, -8.6], scale: 3.95 },
          { pos: [14.2, 14.2, -9.8], scale: 3.45 },
          { pos: [7.6, 15.8, -10.8], scale: 2.95 },
          { pos: [3.2, 13.8, -10.4], scale: 2.65 },
          { pos: [-19.6, 15.4, -8.8], scale: 3.75 },
          { pos: [-13.6, 17.6, -10.2], scale: 3.1 },
          { pos: [-6.4, 14.8, -10.6], scale: 2.85 },
          { pos: [17.4, 6.8, -8.8], scale: 3.15 },
          { pos: [-16.2, 8.8, -9.2], scale: 3.05 },
          { pos: [-1.4, 18.8, -10.0], scale: 3.25 }
        ];

        croisInst = new THREE.InstancedMesh(croisGeo, croissantMat, croisSpecs.length);
        croisInst.name = 'Ep08CroissantsInstanced';
        croisInst.frustumCulled = false;

        for (const sp of croisSpecs) {
          croisProps.push({
            basePos: new THREE.Vector3(...sp.pos),
            baseRot: new THREE.Euler((randC() - 0.5) * 0.9, randC() * Math.PI * 2, (randC() - 0.5) * 0.8),
            scale: sp.scale,
            spinVel: new THREE.Vector3((randC() - 0.5) * 0.36, (randC() - 0.5) * 0.52, (randC() - 0.5) * 0.34),
            phase: randC() * Math.PI * 2,
            bobAmp: 0.32 + randC() * 0.25,
            kickAmp: 0.42 + randC() * 0.28
          });
        }
        group.add(croisInst);
      }
    }
  });

  const tmpPos = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  const updateInstancedProps = (
    inst: THREE.InstancedMesh | null,
    specs: InstancedPropSpec[],
    time: number,
    kick: number,
    kickHit: number
  ) => {
    if (!inst) return;
    for (let i = 0; i < specs.length; i++) {
      const p = specs[i];
      tmpPos.set(
        p.basePos.x + Math.sin(time * 0.9 + p.phase) * 0.22,
        p.basePos.y + Math.sin(time * 1.65 + p.phase) * p.bobAmp + (kick * 0.65 + kickHit * 0.45) * p.kickAmp,
        p.basePos.z + Math.cos(time * 0.85 + p.phase) * 0.18
      );
      tmpEuler.set(
        p.baseRot.x + time * p.spinVel.x,
        p.baseRot.y + time * p.spinVel.y,
        p.baseRot.z + time * p.spinVel.z + kickHit * 0.08
      );
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.setScalar(p.scale);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      inst.setMatrixAt(i, tmpMat);
    }
    inst.instanceMatrix.needsUpdate = true;
  };

  const update = (time: number, _dt: number, audio?: AudioFrameState) => {
    if (!group.visible) return;
    const kick = audio ? audio.kick : 0.28;
    const high = audio ? audio.high : 0.25;
    const kickHit = audio ? audio.kickHit : 0.0;
    const beatPhase = audio ? audio.bpmPhase : time * ((130 / 60) * Math.PI * 2);

    sparkles.uniforms.uTime.value = time;
    sparkles.uniforms.uKick.value = kick;
    sparkles.uniforms.uHigh.value = high;

    for (const cat of catActors) {
      const floatY = Math.sin(time * 1.9 + cat.phase) * cat.bobAmp;
      const beatBounce = Math.max(0, Math.sin(beatPhase + cat.phase * 0.5)) * (0.14 + kick * 0.38);
      cat.root.position.set(
        cat.basePos.x + Math.sin(time * 1.15 + cat.phase) * 0.35,
        cat.basePos.y + floatY + beatBounce,
        cat.basePos.z + Math.cos(time * 1.35 + cat.phase) * 0.24
      );
      cat.root.rotation.y = cat.baseRotY + Math.sin(time * 1.2 + cat.phase) * 0.08;
      cat.root.rotation.z = Math.sin(time * 1.85 + cat.phase) * cat.bankAmp + kickHit * 0.04;
      cat.root.rotation.x = 0.06 + Math.cos(beatPhase * 0.5 + cat.phase) * 0.05;
    }

    updateInstancedProps(marshInst, marshProps, time, kick, kickHit);
    updateInstancedProps(croisInst, croisProps, time, kick, kickHit);

    leftPastelRim.intensity = 13.0 + kick * 3.5;
    rightPastelRim.intensity = 13.0 + kick * 3.5;
  };

  return {
    group,
    ready,
    setVisible: (visible: boolean) => {
      group.visible = visible;
    },
    update
  };
}
