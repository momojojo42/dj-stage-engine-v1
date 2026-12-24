import * as THREE from 'three';
import { createSeededRandom, STAGE_BOUNDS } from '../config/constants';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import { createHazePuffTexture } from '../stage/textures';
import type { AudioFrameState, EpisodeId } from '../types/stage';

export interface AtmosphereFxController {
  group: THREE.Group;
  setEpisode: (episode: EpisodeId) => void;
  update: (time: number, camera?: THREE.Camera, audio?: AudioFrameState, sunset?: number) => void;
}

interface LaserSpec {
  origin: THREE.Vector3;
  target: THREE.Vector3;
  ep07Color: number;
  ep08Color: number;
  baseRadius: number;
  tipRadius: number;
  intensity: number;
  swayAmp: number;
  swayPhase: number;
}

function createHaloRingMesh(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uCyan: { value: new THREE.Color(0x26f8ff) },
    uGold: { value: new THREE.Color(0xffc956) }
  };

  const size = STAGE_BOUNDS.haloRadius * 2.55;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uKick;
      uniform vec3 uCyan;
      uniform vec3 uGold;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float angle = atan(p.y, p.x);

        vec2 angCoord = vec2(cos(angle), sin(angle));
        float turb1 = fbm(angCoord * 2.8 + vec2(uTime * 0.28, -uTime * 0.19));
        float turb2 = fbm(angCoord * 6.2 - vec2(uTime * 0.42, uTime * 0.31));

        float ringRadius = 0.784 + uKick * 0.012 + (turb1 - 0.5) * 0.022 + (turb2 - 0.5) * 0.010;
        float d = abs(r - ringRadius);

        float dCore = d / 0.0055;
        float dMid = d / 0.024;
        float dOuter = d / 0.080;
        float coreLine = exp(-(dCore * dCore));
        float midHalo = exp(-(dMid * dMid));
        float outerAura = exp(-(dOuter * dOuter));

        float split = smoothstep(-0.32, 0.32, cos(angle));
        vec3 basePlasma = mix(uCyan, uGold, split);

        vec2 lp = (p - vec2(-0.784, -0.05)) / 0.20;
        vec2 rp = (p - vec2(0.784, -0.08)) / 0.20;
        float knotBoost = 1.0 + (exp(-dot(lp, lp)) + exp(-dot(rp, rp))) * 0.36;
        float breathe = 0.92 + 0.06 * sin(uTime * 2.8) + uKick * 0.28;

        vec3 coreWhite = mix(basePlasma, vec3(1.0, 0.99, 0.97), 0.56);
        vec3 color =
          coreWhite * coreLine * 0.76 * (0.82 + 0.36 * turb2) +
          basePlasma * midHalo * 0.40 * (0.78 + 0.38 * turb1) +
          basePlasma * outerAura * 0.13 * (0.75 + 0.42 * turb1);
        color *= knotBoost * breathe * smoothstep(-0.78, -0.34, p.y);

        float planeEdge = (1.0 - smoothstep(0.86, 0.98, r))
          * (1.0 - smoothstep(0.90, 0.985, max(abs(p.x), abs(p.y))));
        color *= planeEdge;

        if (max(color.r, max(color.g, color.b)) < 0.002) discard;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.name = 'SpilloverHaloRing';
  mesh.position.set(0, STAGE_BOUNDS.haloY, STAGE_BOUNDS.haloZ);
  mesh.renderOrder = 6;
  return { mesh, uniforms };
}

/**
 * Batches ALL 11 volumetric diagonal laser cones into 1 single GPU InstancedMesh (1 draw call)!
 */
function createInstancedLaserFans(specs: LaserSpec[]) {
  const count = specs.length;
  // Unit open cylinder extending from y = 0 (origin, uv.y = 1) down to y = -1 (tip, uv.y = 0)
  const geo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  geo.translate(0, -0.5, 0);

  const colorArr = new Float32Array(count * 3);
  const shapeArr = new Float32Array(count * 4); // x: baseR, y: tipR, z: len, w: intensity
  const colorAttr = new THREE.InstancedBufferAttribute(colorArr, 3);
  const shapeAttr = new THREE.InstancedBufferAttribute(shapeArr, 4);

  const downVec = new THREE.Vector3(0, -1, 0);
  const origins: THREE.Vector3[] = [];
  const baseQuats: THREE.Quaternion[] = [];
  const ep07Colors: THREE.Color[] = [];
  const ep08Colors: THREE.Color[] = [];

  for (let i = 0; i < count; i++) {
    const s = specs[i];
    const dir = new THREE.Vector3().subVectors(s.target, s.origin);
    const len = dir.length();
    dir.normalize();

    origins.push(s.origin.clone());
    baseQuats.push(new THREE.Quaternion().setFromUnitVectors(downVec, dir));

    const c7 = new THREE.Color(s.ep07Color);
    const c8 = new THREE.Color(s.ep08Color);
    ep07Colors.push(c7);
    ep08Colors.push(c8);

    colorArr[i * 3 + 0] = c7.r;
    colorArr[i * 3 + 1] = c7.g;
    colorArr[i * 3 + 2] = c7.b;

    shapeArr[i * 4 + 0] = s.baseRadius;
    shapeArr[i * 4 + 1] = s.tipRadius;
    shapeArr[i * 4 + 2] = len;
    shapeArr[i * 4 + 3] = s.intensity;
  }

  geo.setAttribute('aColor', colorAttr);
  geo.setAttribute('aShape', shapeAttr);

  const uniforms = {
    uAudioBoost: { value: 1.0 },
    uTime: { value: 0 },
    uEp08Scale: { value: 1.0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute vec4 aShape; // x: baseR, y: tipR, z: len, w: intensity

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vIntensity;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vColor = aColor;
        vIntensity = aShape.w;

        // Taper cylinder radius smoothly from baseRadius (uv.y = 1) to tipRadius (uv.y = 0)
        float rad = mix(aShape.y, aShape.x, uv.y);
        vec3 localPos = vec3(position.x * rad, position.y * aShape.z, position.z * rad);
        vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
        vWorldPos = wp.xyz;

        vec3 wn = mat3(modelMatrix) * (mat3(instanceMatrix) * normal);
        float wnLen = length(wn);
        vNormalWorld = wnLen > 1e-4 ? wn / wnLen : vec3(0.0, 1.0, 0.0);

        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAudioBoost;
      uniform float uTime;
      uniform float uEp08Scale;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vIntensity;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = max(1e-4, length(toCam));
        vec3 V = toCam / camDist;
        float edge = pow(max(1e-4, abs(dot(N, V))), 2.35);

        float originFade = smoothstep(1.0, 0.96, vUv.y);
        float tipFade = smoothstep(0.0, 0.62, vUv.y);
        float camFade = smoothstep(1.8, 5.2, camDist);
        float lengthFalloff = pow(max(1e-4, tipFade), 1.08) * originFade * camFade;

        float haze1 = 0.82 + 0.18 * sin(vUv.y * 26.0 - uTime * 2.4 + vWorldPos.x * 0.45 + vWorldPos.z * 0.25);
        float haze2 = 0.88 + 0.12 * sin(vUv.y * 52.0 + uTime * 1.65 - vWorldPos.x * 0.32);

        // Low-altitude floor-mist scatter boost where laser beams slice through stage-edge mist
        float fy = max(0.0, vWorldPos.y - 0.15) * 0.44;
        float mistScatter = 1.0 + exp(-(fy * fy)) * 0.42;

        float core = edge * edge * edge;
        vec3 col = mix(vColor, vec3(1.0, 0.99, 1.0), core * 0.42) * vIntensity * uEp08Scale * uAudioBoost * mistScatter;
        float alpha = edge * lengthFalloff * haze1 * haze2 * (0.94 + 0.18 * exp(-(fy * fy)));
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'VolumetricLaserFans';
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;

  const tmpMat = new THREE.Matrix4();
  const unitScale = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < count; i++) {
    tmpMat.compose(origins[i], baseQuats[i], unitScale);
    mesh.setMatrixAt(i, tmpMat);
  }
  mesh.instanceMatrix.needsUpdate = true;

  return { mesh, uniforms, colorAttr, colorArr, origins, baseQuats, ep07Colors, ep08Colors };
}

/**
 * Batches ALL 20 camera-billboarded low-lying stage-wing haze clouds into 1 GPU draw call!
 */
function createInstancedHazeClouds(): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const count = 20;
  const randHaze = createSeededRandom(99442);

  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const basePosArr = new Float32Array(count * 3);
  const sizeRollArr = new Float32Array(count * 3); // x: w, y: h, z: rollRad
  const driftArr = new Float32Array(count * 3); // x: speed, y: phase, z: opacity
  const nightColArr = new Float32Array(count * 3);
  const sunsetColArr = new Float32Array(count * 3);
  const ep08ColArr = new Float32Array(count * 3);

  const tmpCol = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const isLeft = i < 10;
    const sideIdx = i % 10;
    const isLowPlume = sideIdx < 5;

    const x = isLeft ? -(14.5 + randHaze() * 12.5) : 14.5 + randHaze() * 12.5;
    const y = isLowPlume ? 1.1 + randHaze() * 2.5 : 3.2 + randHaze() * 3.8;
    const z = -14.5 + randHaze() * 15.0;

    const scaleW = isLowPlume ? 11.5 + randHaze() * 6.0 : 10.2 + randHaze() * 5.5;
    const scaleH = scaleW / (1.6 + randHaze() * 0.45);

    const nightHex = isLeft
      ? sideIdx % 2 === 0 ? 0x5dc4de : 0x7aa4be
      : sideIdx % 2 === 0 ? 0xc6cfd8 : 0xd8c4b0;
    const sunsetHex = isLeft
      ? sideIdx % 2 === 0 ? 0xd67c92 : 0xe69a74
      : sideIdx % 2 === 0 ? 0xf0a672 : 0xdc7684;
    const ep08Hex = isLeft
      ? sideIdx % 2 === 0 ? 0x9ce8ff : 0xc8f0ff
      : sideIdx % 2 === 0 ? 0xffc2de : 0xffe0ee;

    const opacity = 0.068 + randHaze() * 0.056;
    const roll = (randHaze() - 0.5) * 0.14;
    const driftSpeed = 0.12 + randHaze() * 0.12;
    const driftPhase = randHaze() * Math.PI * 2;

    basePosArr[i * 3 + 0] = x;
    basePosArr[i * 3 + 1] = y;
    basePosArr[i * 3 + 2] = z;

    sizeRollArr[i * 3 + 0] = scaleW;
    sizeRollArr[i * 3 + 1] = scaleH;
    sizeRollArr[i * 3 + 2] = roll;

    driftArr[i * 3 + 0] = driftSpeed;
    driftArr[i * 3 + 1] = driftPhase;
    driftArr[i * 3 + 2] = opacity;

    tmpCol.setHex(nightHex);
    nightColArr[i * 3 + 0] = tmpCol.r;
    nightColArr[i * 3 + 1] = tmpCol.g;
    nightColArr[i * 3 + 2] = tmpCol.b;

    tmpCol.setHex(sunsetHex);
    sunsetColArr[i * 3 + 0] = tmpCol.r;
    sunsetColArr[i * 3 + 1] = tmpCol.g;
    sunsetColArr[i * 3 + 2] = tmpCol.b;

    tmpCol.setHex(ep08Hex);
    ep08ColArr[i * 3 + 0] = tmpCol.r;
    ep08ColArr[i * 3 + 1] = tmpCol.g;
    ep08ColArr[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('aBasePos', new THREE.InstancedBufferAttribute(basePosArr, 3));
  geo.setAttribute('aSizeRoll', new THREE.InstancedBufferAttribute(sizeRollArr, 3));
  geo.setAttribute('aDrift', new THREE.InstancedBufferAttribute(driftArr, 3));
  geo.setAttribute('aNightCol', new THREE.InstancedBufferAttribute(nightColArr, 3));
  geo.setAttribute('aSunsetCol', new THREE.InstancedBufferAttribute(sunsetColArr, 3));
  geo.setAttribute('aEp08Col', new THREE.InstancedBufferAttribute(ep08ColArr, 3));
  geo.instanceCount = count;

  const uniforms: Record<string, THREE.IUniform> = {
    uMap: { value: createHazePuffTexture() },
    uTime: { value: 0 },
    uSunset: { value: 0 },
    uEp08: { value: 0 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aBasePos;
      attribute vec3 aSizeRoll;
      attribute vec3 aDrift;
      attribute vec3 aNightCol;
      attribute vec3 aSunsetCol;
      attribute vec3 aEp08Col;

      uniform float uTime;
      uniform float uSunset;
      uniform float uEp08;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vOpacity;

      void main() {
        vUv = uv;
        vec3 ep07Col = mix(aNightCol, aSunsetCol, clamp(uSunset, 0.0, 1.0));
        vColor = mix(ep07Col, aEp08Col, clamp(uEp08, 0.0, 1.0));
        vOpacity = aDrift.z;

        vec3 center = aBasePos;
        center.x += sin(uTime * aDrift.x + aDrift.y) * 0.85;
        center.y += cos(uTime * aDrift.x * 0.8 + aDrift.y) * 0.24;

        float cr = cos(aSizeRoll.z);
        float sr = sin(aSizeRoll.z);
        vec2 scaled = position.xy * aSizeRoll.xy;
        vec2 rotated = vec2(scaled.x * cr - scaled.y * sr, scaled.x * sr + scaled.y * cr);

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 worldPos = center + camRight * rotated.x + camUp * rotated.y;

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vOpacity;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a * vOpacity;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vColor * tex.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'StageWingHazeClouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  setReflectorVisibility(mesh, false);
  return { mesh, uniforms };
}

/**
 * Low-lying volumetric stage-edge floor mist ribbon (1 single GPU draw call, skipReflection!)
 * hugging the 38m curved LED wall base and front stage wings (y = 0.05..1.90m).
 * Uses animated domain-warped FBM wisp noise, grazing-angle Fresnel fade, and dynamic
 * sunset / episode stage-light tinting so the LED wall melts seamlessly into the wet mirror deck.
 */
function createStageFloorMistRibbon(): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const { ledRadius, ledCenterZ, ledHalfAngle } = STAGE_BOUNDS;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const layers: number[] = [];
  const indices: number[] = [];

  const appendStrip = (
    segX: number,
    segY: number,
    yMin: number,
    yMax: number,
    layerId: number,
    samplePoint: (u: number) => { x: number; z: number; nx: number; nz: number }
  ) => {
    const baseVertex = positions.length / 3;
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const y = yMin + (yMax - yMin) * v;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const pt = samplePoint(u);
        positions.push(pt.x, y, pt.z);
        normals.push(pt.nx, 0, pt.nz);
        uvs.push(u, v);
        layers.push(layerId);
      }
    }
    const stride = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = baseVertex + iy * stride + ix;
        const b = a + 1;
        const c = baseVertex + (iy + 1) * stride + ix;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
  };

  // Layer 0: Primary curved LED wall base seam mist (y = 0.05..1.90m)
  const rInner = ledRadius - 0.95;
  const halfAng0 = ledHalfAngle + 0.065;
  appendStrip(64, 5, 0.05, 1.9, 0.0, (u) => {
    const theta = -halfAng0 + u * halfAng0 * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    return { x: rInner * sinT, z: ledCenterZ - rInner * cosT, nx: -sinT, nz: cosT };
  });

  // Layer 1: Secondary forward parallax drift curtain (y = 0.05..1.48m)
  const rMid = ledRadius - 3.1;
  const halfAng1 = ledHalfAngle + 0.1;
  appendStrip(56, 4, 0.05, 1.48, 1.0, (u) => {
    const theta = -halfAng1 + u * halfAng1 * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    return { x: rMid * sinT, z: ledCenterZ - rMid * cosT, nx: -sinT, nz: cosT };
  });

  // Layers 2 & 3: Left & Right front stage-wing floor mist ribbons (clear of center DJ sightline)
  for (const side of [-1, 1]) {
    const layerId = side < 0 ? 2.0 : 3.0;
    appendStrip(28, 4, 0.05, 1.65, layerId, (u) => {
      const z = -13.2 + u * 12.6;
      const bow = Math.sin(u * Math.PI) * 1.45;
      const x = side * (17.2 + u * 6.8 + bow);
      const nx = -side * 0.86;
      const nz = 0.51;
      return { x, z, nx, nz };
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(layers, 1));
  geo.setIndex(indices);

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunset: { value: 0 },
    uEp08: { value: 0 },
    uKick: { value: 0.25 }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aLayer;

      varying vec2 vUv;
      varying float vLayer;
      varying vec3 vWorldPos;
      varying vec3 vNormalWorld;

      void main() {
        vUv = uv;
        vLayer = aLayer;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec3 wn = mat3(modelMatrix) * normal;
        float wnLen = length(wn);
        vNormalWorld = wnLen > 1e-4 ? wn / wnLen : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSunset;
      uniform float uEp08;
      uniform float uKick;

      varying vec2 vUv;
      varying float vLayer;
      varying vec3 vWorldPos;
      varying vec3 vNormalWorld;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.03 + vec2(11.3, 7.1);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = max(1e-4, length(toCam));
        vec3 V = toCam / camDist;

        // Soft grazing-angle & camera-proximity fade eliminates any hard sheet edges
        float viewFacing = pow(max(1e-4, abs(dot(N, V))), 0.65);
        float camFade = smoothstep(2.6, 8.0, camDist);

        // Domain-warped FBM wisp animation drifting gently across the stage
        float layerPhase = vLayer * 3.17;
        float windDir = vLayer > 1.5 ? (vLayer > 2.5 ? -1.0 : 1.0) : (vLayer < 0.5 ? 1.0 : -0.82);
        vec2 baseCoord = vec2(vUv.x * (vLayer > 1.5 ? 3.2 : 6.4), vUv.y * 2.1);
        vec2 warpCoord = baseCoord * 0.85 + vec2(uTime * 0.095 * windDir + layerPhase, -uTime * 0.055);
        float warp = fbm(warpCoord);

        vec2 wispCoord = baseCoord + vec2((warp - 0.5) * 1.15 - uTime * 0.125 * windDir, -uTime * 0.085 + (warp - 0.5) * 0.45);
        float wispA = fbm(wispCoord + vec2(layerPhase, 0.0));
        float wispB = fbm(wispCoord * 1.9 + vec2(-uTime * 0.07, layerPhase * 1.3));
        float wisp = wispA * 0.68 + wispB * 0.32;

        // Feather bottom edge onto wet mirror deck + organic turbulent top dissolution
        float botFade = smoothstep(0.0, 0.18, vUv.y);
        float topEdge = clamp(vUv.y + (wisp - 0.52) * 0.36, 0.0, 1.0);
        float topFade = pow(max(1e-4, 1.0 - smoothstep(0.16, 0.94, topEdge)), 1.55);
        float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(0.0, 0.14, 1.0 - vUv.x);

        float cloudBody = smoothstep(0.24, 0.78, wisp);
        float layerDensity = vLayer < 0.5 ? 0.225 : (vLayer < 1.5 ? 0.145 : 0.165);
        float alpha = botFade * topFade * endFade * viewFacing * camFade * (0.28 + 0.72 * cloudBody) * layerDensity;
        alpha = clamp(alpha * (0.94 + uKick * 0.16), 0.0, 0.29);
        if (alpha < 0.002) discard;

        // Dynamic spatial lighting tint: EP.07 Night <-> Sunset Golden-Peach <-> EP.08 Pastel
        float xNorm = clamp(vWorldPos.x / 22.0, -1.0, 1.0);
        float centerMask = exp(-(xNorm * xNorm) * 2.2);

        vec3 nightSide = mix(vec3(0.22, 0.80, 0.98), vec3(0.84, 0.34, 0.50), smoothstep(-0.65, 0.65, xNorm));
        vec3 nightCol = mix(nightSide, vec3(0.95, 0.74, 0.46), centerMask * 0.55);

        vec3 sunsetSide = mix(vec3(0.92, 0.52, 0.56), vec3(0.98, 0.64, 0.44), smoothstep(-0.65, 0.65, xNorm));
        vec3 sunsetCol = mix(sunsetSide, vec3(1.0, 0.80, 0.54), centerMask * 0.62);

        vec3 ep08Side = mix(vec3(0.62, 0.92, 1.0), vec3(1.0, 0.74, 0.88), smoothstep(-0.6, 0.6, xNorm));
        vec3 ep08Col = mix(ep08Side, vec3(1.0, 0.95, 0.90), centerMask * 0.52);

        vec3 ep07Col = mix(nightCol, sunsetCol, clamp(uSunset, 0.0, 1.0));
        vec3 mistCol = mix(ep07Col, ep08Col, clamp(uEp08, 0.0, 1.0));

        // Subtle LED floor-bounce illumination strongest near base of the mist
        float ledBounce = mix(0.84, 1.18, 1.0 - vUv.y) * (0.94 + wispB * 0.22 + uKick * 0.14);
        gl_FragColor = vec4(mistCol * ledBounce, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'StageEdgeFloorMistRibbon';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  setReflectorVisibility(mesh, false);
  return { mesh, uniforms };
}

function createRainSystem(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const rand = createSeededRandom(770011);
  const count = 1500;

  const baseQuad = new THREE.PlaneGeometry(0.011, 0.72);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;

  const origins = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const brightness = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    origins[i * 3 + 0] = (rand() * 2 - 1) * 29.0;
    origins[i * 3 + 1] = rand() * 24.0;
    origins[i * 3 + 2] = -16.0 + rand() * 34.0;
    speeds[i] = 14.0 + rand() * 6.0;
    brightness[i] = 0.55 + rand() * 0.75;
  }

  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(origins, 3));
  geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(speeds, 1));
  geo.setAttribute('aBright', new THREE.InstancedBufferAttribute(brightness, 1));
  geo.instanceCount = count;

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uHigh: { value: 0.25 },
    uCyan: { value: new THREE.Color(0x52efff) },
    uGold: { value: new THREE.Color(0xffd280) }
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute float aSpeed;
      attribute float aBright;
      uniform float uTime;

      varying vec2 vUv;
      varying float vBright;
      varying vec3 vWorldPos;
      varying float vCamDist;

      void main() {
        vUv = uv;
        vBright = aBright;

        float y = mod(aOrigin.y - uTime * aSpeed, 24.0);
        float slantX = (24.0 - y) * 0.132;
        vec3 center = vec3(mod(aOrigin.x - slantX + 29.0, 58.0) - 29.0, y, aOrigin.z);

        vec3 slantAxis = normalize(vec3(-0.132, -1.0, 0.0));
        vec3 toCam = cameraPosition - center;
        float distCam = max(1e-4, length(toCam));
        vCamDist = distCam;
        vec3 rawCross = cross(toCam / distCam, slantAxis);
        vec3 right = length(rawCross) > 1e-4 ? normalize(rawCross) : vec3(1.0, 0.0, 0.0);

        vec3 worldPos = center + right * position.x + (-slantAxis) * position.y;
        vWorldPos = worldPos;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uHigh;
      uniform vec3 uCyan;
      uniform vec3 uGold;
      varying vec2 vUv;
      varying float vBright;
      varying vec3 vWorldPos;
      varying float vCamDist;

      void main() {
        float xSoft = clamp(1.0 - abs(vUv.x * 2.0 - 1.0), 0.0, 1.0);
        float ySoft = clamp(sin(vUv.y * 3.14159265), 0.0, 1.0);
        float streak = pow(max(1e-4, xSoft), 1.3) * pow(max(1e-4, ySoft), 0.85);

        float xNorm = clamp(vWorldPos.x / 22.0, -1.0, 1.0);
        vec3 lightTint = mix(mix(uCyan, uGold, smoothstep(-0.55, 0.45, xNorm)), vec3(0.88, 0.94, 1.0), 0.45);

        float cx = vWorldPos.x * 0.048;
        float tx = (abs(vWorldPos.x) - 24.5) * 0.25;
        float alpha = streak * (0.11 + 0.12 * vBright) * (exp(-(cx * cx)) * 0.55 + 0.45 + exp(-(tx * tx)) * 0.55) * (0.85 + uHigh * 0.55);
        alpha *= smoothstep(0.0, 1.0, vWorldPos.y)
          * smoothstep(3.2, 7.8, vCamDist)
          * smoothstep(23.6, 19.8, vWorldPos.y)
          * smoothstep(29.0, 26.0, abs(vWorldPos.x));

        if (alpha < 0.002) discard;
        gl_FragColor = vec4(lightTint * alpha * 0.95, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SlantedRainStreaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  setReflectorVisibility(mesh, false);
  return { mesh, uniforms };
}

export function createAtmosphereFx(): AtmosphereFxController {
  const group = new THREE.Group();
  group.name = 'AtmosphereFxGroup';

  const halo = createHaloRingMesh();
  group.add(halo.mesh);

  const laserSpecs: LaserSpec[] = [
    { origin: new THREE.Vector3(-17.5, 19.65, -14.0), target: new THREE.Vector3(-6.2, 0.0, 5.2), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.018, tipRadius: 0.185, intensity: 1.48, swayAmp: 0.042, swayPhase: 0.4 },
    { origin: new THREE.Vector3(-13.2, 19.65, -14.0), target: new THREE.Vector3(-9.5, 0.4, 1.5), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.016, tipRadius: 0.165, intensity: 1.32, swayAmp: 0.036, swayPhase: 1.7 },
    { origin: new THREE.Vector3(-6.4, 19.65, -14.0), target: new THREE.Vector3(4.5, 0.0, 3.2), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.017, tipRadius: 0.175, intensity: 1.38, swayAmp: 0.046, swayPhase: 2.8 },
    { origin: new THREE.Vector3(-21.8, 20.1, -13.5), target: new THREE.Vector3(-8.5, 0.2, 4.5), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.02, tipRadius: 0.195, intensity: 1.62, swayAmp: 0.034, swayPhase: 0.9 },
    { origin: new THREE.Vector3(-3.65, 0.11, -1.44), target: new THREE.Vector3(-22.5, 9.2, -5.0), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.012, tipRadius: 0.118, intensity: 1.08, swayAmp: 0.022, swayPhase: 1.2 },
    { origin: new THREE.Vector3(-3.65, 0.11, -1.44), target: new THREE.Vector3(-21.0, 3.8, 3.8), ep07Color: 0x26f7ff, ep08Color: 0x5ce1ff, baseRadius: 0.011, tipRadius: 0.105, intensity: 0.92, swayAmp: 0.018, swayPhase: 3.3 },
    { origin: new THREE.Vector3(17.5, 19.65, -14.0), target: new THREE.Vector3(6.2, 0.2, 4.8), ep07Color: 0xff1f3d, ep08Color: 0xff7eb8, baseRadius: 0.02, tipRadius: 0.195, intensity: 1.78, swayAmp: 0.04, swayPhase: 1.1 },
    { origin: new THREE.Vector3(21.8, 20.1, -13.5), target: new THREE.Vector3(10.5, 0.2, 3.2), ep07Color: 0xff1f3d, ep08Color: 0xff7eb8, baseRadius: 0.019, tipRadius: 0.185, intensity: 1.68, swayAmp: 0.032, swayPhase: 2.5 },
    { origin: new THREE.Vector3(7.2, 19.65, -14.0), target: new THREE.Vector3(-3.2, 0.2, 3.5), ep07Color: 0xffb84d, ep08Color: 0xff7eb8, baseRadius: 0.016, tipRadius: 0.165, intensity: 1.28, swayAmp: 0.044, swayPhase: 3.9 },
    { origin: new THREE.Vector3(3.65, 0.11, -1.44), target: new THREE.Vector3(22.5, 9.8, -5.2), ep07Color: 0xff1f3d, ep08Color: 0xff7eb8, baseRadius: 0.012, tipRadius: 0.118, intensity: 1.1, swayAmp: 0.022, swayPhase: 2.0 },
    { origin: new THREE.Vector3(3.65, 0.11, -1.44), target: new THREE.Vector3(21.5, 4.2, 3.6), ep07Color: 0xff1f3d, ep08Color: 0xff7eb8, baseRadius: 0.011, tipRadius: 0.105, intensity: 0.94, swayAmp: 0.018, swayPhase: 4.6 }
  ];

  const lasers = createInstancedLaserFans(laserSpecs);
  group.add(lasers.mesh);

  const haze = createInstancedHazeClouds();
  group.add(haze.mesh);

  const floorMist = createStageFloorMistRibbon();
  group.add(floorMist.mesh);

  const rain = createRainSystem();
  group.add(rain.mesh);

  const setEpisode = (episode: EpisodeId) => {
    const isEp08 = episode === 'ep08';
    halo.mesh.visible = !isEp08;
    rain.mesh.visible = !isEp08;
    haze.uniforms.uEp08.value = isEp08 ? 1.0 : 0.0;
    floorMist.uniforms.uEp08.value = isEp08 ? 1.0 : 0.0;
    lasers.uniforms.uEp08Scale.value = isEp08 ? 0.92 : 1.0;

    for (let i = 0; i < laserSpecs.length; i++) {
      const col = isEp08 ? lasers.ep08Colors[i] : lasers.ep07Colors[i];
      lasers.colorArr[i * 3 + 0] = col.r;
      lasers.colorArr[i * 3 + 1] = col.g;
      lasers.colorArr[i * 3 + 2] = col.b;
    }
    lasers.colorAttr.needsUpdate = true;
  };

  const swayQuat = new THREE.Quaternion();
  const finalQuat = new THREE.Quaternion();
  const tmpMat = new THREE.Matrix4();
  const unitScale = new THREE.Vector3(1, 1, 1);
  const swayAxis = new THREE.Vector3(0, 0, 1);
  let laserPhaseAccum = 0;
  let lastTime = 0;

  const nightRainCyan = new THREE.Color(0x52efff);
  const sunsetRainPeach = new THREE.Color(0xffb88c);
  const nightRainGold = new THREE.Color(0xffd280);
  const sunsetRainGold = new THREE.Color(0xffd494);

  const update = (time: number, _camera?: THREE.Camera, audio?: AudioFrameState, sunset = 0) => {
    const dt = Math.max(0, Math.min(0.06, time - lastTime));
    lastTime = time;
    const s = THREE.MathUtils.clamp(sunset, 0, 1);

    const kick = audio ? audio.kick : 0.25;
    const mid = audio ? audio.mid : 0.3;
    const high = audio ? audio.high : 0.25;

    if (halo.mesh.visible) {
      halo.uniforms.uTime.value = time;
      halo.uniforms.uKick.value = kick;
    }

    if (rain.mesh.visible) {
      rain.uniforms.uTime.value = time;
      rain.uniforms.uHigh.value = high;
      (rain.uniforms.uCyan.value as THREE.Color).copy(nightRainCyan).lerp(sunsetRainPeach, s * 0.45);
      (rain.uniforms.uGold.value as THREE.Color).copy(nightRainGold).lerp(sunsetRainGold, s);
    }

    laserPhaseAccum += dt * (0.65 + mid * 1.45);
    lasers.uniforms.uTime.value = time;
    lasers.uniforms.uAudioBoost.value = 0.88 + mid * 0.48 + kick * 0.22;

    for (let i = 0; i < laserSpecs.length; i++) {
      const spec = laserSpecs[i];
      const angle = Math.sin(laserPhaseAccum + spec.swayPhase) * spec.swayAmp * (1.0 + mid * 0.6);
      swayQuat.setFromAxisAngle(swayAxis, angle);
      finalQuat.copy(lasers.baseQuats[i]).multiply(swayQuat);
      tmpMat.compose(lasers.origins[i], finalQuat, unitScale);
      lasers.mesh.setMatrixAt(i, tmpMat);
    }
    lasers.mesh.instanceMatrix.needsUpdate = true;

    haze.uniforms.uTime.value = time;
    haze.uniforms.uSunset.value = s;

    floorMist.uniforms.uTime.value = time;
    floorMist.uniforms.uSunset.value = s;
    floorMist.uniforms.uKick.value = kick;
  };

  return { group, setEpisode, update };
}
