import * as THREE from 'three';
import type { AudioFrameState } from '../types/stage';
import { createCoasterEnvironment } from './coaster/coasterEnvironment';
import { COMMON_GLSL } from './coaster/coasterShaders';
import { createCoasterSpline, SUN_DIRECTION, type TrackFrame } from './coaster/coasterSpline';
import { createCoasterTrack } from './coaster/coasterTrack';
import { createCoasterTrain } from './coaster/coasterTrain';

export type CoasterCameraShot = 0 | 1 | 2;

export interface Coaster3DWorldOptions {
  initialLockedShot?: CoasterCameraShot | null;
}

export interface Coaster3DWorldController {
  readonly texture: THREE.Texture;
  readonly drawCalls: number;
  setLockedShot: (shot: CoasterCameraShot | null) => void;
  getActiveShot: () => CoasterCameraShot;
  render: (
    renderer: THREE.WebGLRenderer,
    timeSec: number,
    dtSec: number,
    audio: AudioFrameState
  ) => void;
  dispose: () => void;
}

const SHOT_DURATION_SEC = 10.0;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const ISLAND_FOCUS = new THREE.Vector3(-4, 14, -14);

/**
 * Generates a cached HDR golden-summer sky + sun + turquoise-ocean PMREM IBL cubemap
 * so every PBR steel rail, glossy yellow coaster car, and resort glass facade reflects
 * real summer sunlight & sky radiance.
 */
function generateSummerSkyIbl(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const iblScene = new THREE.Scene();
  const iblGeo = new THREE.SphereGeometry(20, 24, 16);
  const iblMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: SUN_DIRECTION.clone() }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vDir;
      ${COMMON_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 sunDir = normalize(uSunDir);
        float sunCos = clamp(dot(d, sunDir), -1.0, 1.0);

        vec3 colZenith = cToLin(vec3(0.102, 0.431, 0.682));
        vec3 colMid    = cToLin(vec3(0.353, 0.714, 0.875));
        vec3 colPeach  = cToLin(vec3(1.000, 0.886, 0.761));
        vec3 colOcean  = cToLin(vec3(0.043, 0.282, 0.471));
        vec3 colLagoon = cToLin(vec3(0.094, 0.769, 0.722));

        vec3 col;
        if (d.y >= 0.0) {
          col = mix(colMid, colZenith, smoothstep(0.12, 0.75, d.y));
          col = mix(col, colPeach, exp(-d.y * 6.0) * 0.82);
          // Warm cumulus cloud-band bounce light in mid-sky for rich metallic reflections
          float bandDist = (d.y - 0.24) * 5.2;
          float cloudBand = exp(-bandDist * bandDist);
          float cloudPatch = 0.5 + 0.5 * sin(d.x * 5.0 + d.z * 3.5);
          col = mix(col, cToLin(vec3(1.0, 0.96, 0.89)) * 1.15, cloudBand * cloudPatch * 0.42);
        } else {
          col = mix(colLagoon * 0.72, colOcean * 0.55, smoothstep(0.0, 0.55, -d.y));
          col = mix(col, colPeach * 0.85, exp(d.y * 8.0) * 0.55);
        }

        // HDR golden summer sun lobe + Mie scatter for crisp specular glints on PBR materials
        float mieWide = pow(max(sunCos, 0.0001), 7.0);
        float mieTight = pow(max(sunCos, 0.0001), 64.0);
        float sunCore = smoothstep(0.992, 0.9985, sunCos);
        col += cToLin(vec3(1.0, 0.90, 0.70)) * (mieWide * 0.35 + mieTight * 1.35);
        col += cToLin(vec3(1.0, 0.97, 0.86)) * (sunCore * 4.8);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const iblSphere = new THREE.Mesh(iblGeo, iblMat);
  iblScene.add(iblSphere);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(iblScene, 0.025);

  iblGeo.dispose();
  iblMat.dispose();
  pmrem.dispose();
  return envRT;
}

/**
 * True Real-Time 3D AAA Coastal Roller Coaster Mini-World.
 * Renders an independent offscreen 3D scene with dedicated sky-sun PMREM IBL & atmospheric fog
 * into an 896x504 (16:9) WebGLRenderTarget projected onto the 38m curved 3D stage LED wall.
 */
export function createCoaster3DWorld(
  options: Coaster3DWorldOptions = {}
): Coaster3DWorldController {
  const miniScene = new THREE.Scene();
  miniScene.name = 'Coaster3DMiniWorld';
  miniScene.fog = new THREE.FogExp2(0xc8e4f0, 0.0024);
  miniScene.environmentIntensity = 1.15;

  let iblRenderTarget: THREE.WebGLRenderTarget | null = null;

  const miniCamera = new THREE.PerspectiveCamera(50, 16 / 9, 0.4, 720);

  // Zero-MSAA (samples: 0) SRGB RenderTarget (896x504 16:9 -> crisp LED wall & 60 FPS!)
  const renderTarget = new THREE.WebGLRenderTarget(896, 504, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    colorSpace: THREE.SRGBColorSpace,
    samples: 0,
    depthBuffer: true,
    stencilBuffer: false
  });
  renderTarget.texture.generateMipmaps = false;

  const spline = createCoasterSpline();
  const environment = createCoasterEnvironment();
  const track = createCoasterTrack(spline);
  const train = createCoasterTrain(spline);

  miniScene.add(environment.group);
  miniScene.add(track.group);
  miniScene.add(train.group);

  const totalDrawCalls = environment.drawCalls + track.drawCalls + train.drawCalls;

  let lockedShot: CoasterCameraShot | null = options.initialLockedShot ?? null;
  let activeShot: CoasterCameraShot = lockedShot ?? 0;
  let prevShot: CoasterCameraShot = activeShot;

  // Start right approaching the iconic 37.8m Hero Crest above the coastal theme park & Ferris wheel!
  let trainU = 0.145;
  let trainSpeedMps = 15.5;
  let lastSimTime = -1;
  let cameraInitialized = false;

  // Zero-allocation camera director scratch vectors
  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const desiredUp = new THREE.Vector3(0, 1, 0);
  const currentPos = new THREE.Vector3();
  const currentTarget = new THREE.Vector3();
  const currentUp = new THREE.Vector3(0, 1, 0);
  const outwardDir = new THREE.Vector3();
  const lookAheadFrame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    up: new THREE.Vector3(),
    right: new THREE.Vector3(),
    slope: 0,
    bankAngle: 0
  };
  const midTrainFrame: TrackFrame = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    up: new THREE.Vector3(),
    right: new THREE.Vector3(),
    slope: 0,
    bankAngle: 0
  };

  const setLockedShot = (shot: CoasterCameraShot | null) => {
    lockedShot = shot;
    if (shot !== null) {
      activeShot = shot;
      cameraInitialized = false;
    }
  };

  const computeCameraTarget = (
    shot: CoasterCameraShot,
    timeSec: number,
    audio: AudioFrameState
  ): number => {
    const lead = train.leadFrame;
    const midOffsetU = 7.5 / spline.totalLength;
    spline.sampleFrame(trainU - midOffsetU, midTrainFrame);

    if (shot === 0) {
      // Shot 0: Ghibli Hero Side-Chase (elevated 3/4 view beside the 6-car train, sun & clouds behind!)
      outwardDir.set(midTrainFrame.position.x, 0, midTrainFrame.position.z);
      if (outwardDir.lengthSq() < 1) {
        outwardDir.set(0, 0, 1);
      } else {
        outwardDir.normalize();
      }
      // Subtle framing bias toward south-west side on the hero crest so sun + cumulus tower sit upper-right
      const sway = Math.sin(timeSec * 0.28) * 2.4;
      desiredPos
        .copy(midTrainFrame.position)
        .addScaledVector(outwardDir, 19.5 + sway)
        .addScaledVector(midTrainFrame.tangent, -4.8)
        .addScaledVector(WORLD_UP, -1.6 + Math.cos(timeSec * 0.35) * 1.1);
      desiredPos.y = Math.max(9.5, desiredPos.y);

      desiredTarget
        .copy(midTrainFrame.position)
        .addScaledVector(midTrainFrame.tangent, 2.2)
        .addScaledVector(WORLD_UP, 1.35);
      desiredUp.copy(WORLD_UP);
      return 48;
    }

    if (shot === 1) {
      // Shot 1: Front-Seat POV Thrill Ride (mounted right behind the aerodynamic yellow nose cone!)
      desiredPos
        .copy(lead.position)
        .addScaledVector(lead.up, 2.38)
        .addScaledVector(lead.tangent, 0.35);

      const lookAheadU = trainU + 16.0 / spline.totalLength;
      spline.sampleFrame(lookAheadU, lookAheadFrame);
      desiredTarget
        .copy(lookAheadFrame.position)
        .addScaledVector(lookAheadFrame.up, 1.35);

      // Blend banked track up vector with world up for thrilling yet comfortable POV roll
      desiredUp.copy(WORLD_UP).lerp(lead.up, 0.72).normalize();
      return 62 + audio.kickHit * 2.6 + Math.max(0, -lead.slope) * 4.5;
    }

    // Shot 2: Sweeping Coastal Drone Orbit over the sparkling Gerstner bay & green coastal island!
    // Radius stays strictly inside 67..81m (>14m clear of the 118..218m panoramic cloud ring!)
    const orbitAngle = timeSec * 0.19 + 0.85;
    const orbitR = 74 + Math.sin(timeSec * 0.27) * 7;
    const orbitY = 40 + Math.sin(timeSec * 0.31) * 6;
    desiredPos.set(Math.cos(orbitAngle) * orbitR, orbitY, Math.sin(orbitAngle) * orbitR);

    desiredTarget
      .copy(midTrainFrame.position)
      .multiplyScalar(0.55)
      .addScaledVector(ISLAND_FOCUS, 0.45);
    desiredUp.copy(WORLD_UP);
    return 49;
  };

  const render = (
    renderer: THREE.WebGLRenderer,
    timeSec: number,
    dtSec: number,
    audio: AudioFrameState
  ) => {
    const safeDt = Math.max(0.0001, Math.min(0.05, dtSec));

    // Handle deterministic stepFrame jumps cleanly
    if (lastSimTime >= 0 && Math.abs(timeSec - lastSimTime) > 0.35) {
      trainU = (((0.145 + timeSec * 0.042) % 1) + 1) % 1;
      cameraInitialized = false;
    }
    lastSimTime = timeSec;

    // 1. Energy-conserving roller coaster physics (climbs steadily, rockets down steep drops + kick surge!)
    const h = spline.getHeightAt(trainU);
    const heightRatio = THREE.MathUtils.clamp((39.5 - h) / 27.0, 0.0, 1.0);
    const targetSpeed =
      11.5 +
      heightRatio * 15.8 +
      audio.kick * 3.2 +
      audio.kickHit * 2.6 +
      audio.toneEnergy * 1.8;
    trainSpeedMps += (targetSpeed - trainSpeedMps) * (1 - Math.exp(-safeDt * 4.2));
    trainU = (((trainU + (trainSpeedMps * safeDt) / spline.totalLength) % 1) + 1) % 1;

    // 2. Update 3D Environment, Steel Truss Track/Ribbon/Portals & 6-Car Train
    environment.update(timeSec, safeDt, audio);
    track.update(timeSec, trainU, audio);
    train.update(timeSec, safeDt, trainU, audio);

    // 3. Dynamic 3-Angle Camera Director (auto-switches every 10s, or locked via ?ccam=0|1|2)
    activeShot =
      lockedShot !== null
        ? lockedShot
        : ((Math.floor(Math.max(0, timeSec) / SHOT_DURATION_SEC) % 3) as CoasterCameraShot);

    const shotChanged = activeShot !== prevShot;
    prevShot = activeShot;

    const targetFov = computeCameraTarget(activeShot, timeSec, audio);
    if (!cameraInitialized || shotChanged) {
      currentPos.copy(desiredPos);
      currentTarget.copy(desiredTarget);
      currentUp.copy(desiredUp);
      miniCamera.fov = targetFov;
      cameraInitialized = true;
    } else {
      const followRate = activeShot === 1 ? 18.0 : 5.5;
      const alpha = 1 - Math.exp(-safeDt * followRate);
      currentPos.lerp(desiredPos, alpha);
      currentTarget.lerp(desiredTarget, alpha);
      currentUp.lerp(desiredUp, alpha).normalize();
      miniCamera.fov += (targetFov - miniCamera.fov) * (1 - Math.exp(-safeDt * 6.0));
    }

    miniCamera.position.copy(currentPos);
    miniCamera.up.copy(currentUp);
    miniCamera.lookAt(currentTarget);
    miniCamera.updateProjectionMatrix();

    // 4. Render cleanly into offscreen 896x504 RenderTarget while preserving all host renderer state!
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevToneMapping = renderer.toneMapping;
    const prevExposure = renderer.toneMappingExposure;

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;

    // Generate dedicated golden-summer sky + sun PMREM IBL cubemap once on first render
    if (!iblRenderTarget) {
      iblRenderTarget = generateSummerSkyIbl(renderer);
      miniScene.environment = iblRenderTarget.texture;
    }

    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = true;
    renderer.clear(true, true, false);
    renderer.render(miniScene, miniCamera);

    // Restore host stage renderer state untouched (zero interference with EffectComposer or WetDeck Reflector!)
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.toneMapping = prevToneMapping;
    renderer.toneMappingExposure = prevExposure;
  };

  const dispose = () => {
    environment.dispose();
    track.dispose();
    train.dispose();
    if (iblRenderTarget) {
      miniScene.environment = null;
      iblRenderTarget.dispose();
      iblRenderTarget = null;
    }
    renderTarget.dispose();
  };

  return {
    get texture() {
      return renderTarget.texture;
    },
    get drawCalls() {
      return totalDrawCalls;
    },
    setLockedShot,
    getActiveShot: () => activeShot,
    render,
    dispose
  };
}
