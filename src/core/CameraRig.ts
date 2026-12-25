import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AUTO_CAM_RAILS, CAMERA_PRESETS, HERO_CAMERA } from '../config/cameras';
import type { AudioFrameState } from '../types/stage';

export interface CameraRigCallbacks {
  onAutoCamChange?: (enabled: boolean) => void;
  onCameraChange?: (name: string) => void;
}

export interface CameraRigController {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  setPreset: (name: string, instant?: boolean) => boolean;
  setAutoCam: (enabled: boolean) => boolean;
  toggleAutoCam: () => boolean;
  isAutoCamEnabled: () => boolean;
  cutToShot: (shotName: string) => void;
  setOrbitEnabled: (enabled: boolean) => boolean;
  isOrbitEnabled: () => boolean;
  getActiveCameraName: () => string;
  getActiveShotName: () => string;
  setFovMultiplier: (multiplier: number) => void;
  resize: (width: number, height: number) => void;
  update: (timeSec: number, dtSec: number, audio?: AudioFrameState) => void;
}

export function createCameraRig(
  domElement: HTMLElement,
  initialOrbitEnabled: boolean,
  callbacks: CameraRigCallbacks = {}
): CameraRigController {
  const camera = new THREE.PerspectiveCamera(
    HERO_CAMERA.fov,
    window.innerWidth / window.innerHeight,
    HERO_CAMERA.near,
    HERO_CAMERA.far
  );
  camera.position.copy(HERO_CAMERA.position);
  camera.lookAt(HERO_CAMERA.target);

  const controls = new OrbitControls(camera, domElement);
  controls.target.copy(HERO_CAMERA.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxDistance = 68;
  controls.minDistance = 2.0;
  controls.maxPolarAngle = Math.PI * 0.53;
  controls.enabled = initialOrbitEnabled;
  controls.update();

  // Preset smooth cubic transition state
  let activePresetName = 'Hero';
  let transitionActive = false;
  let transitionElapsed = 0;
  const transitionDuration = 0.85;
  const camStartPos = new THREE.Vector3();
  const camEndPos = new THREE.Vector3();
  const tgtStartPos = new THREE.Vector3();
  const tgtEndPos = new THREE.Vector3();
  let fovStart: number = HERO_CAMERA.fov;
  let fovEnd: number = HERO_CAMERA.fov;
  let currentBaseFov: number = HERO_CAMERA.fov;
  let fovMultiplier = 1.0;

  const applyEffectiveFov = (baseFov: number) => {
    currentBaseFov = baseFov;
    camera.fov = THREE.MathUtils.clamp(baseFov * fovMultiplier, 24, 82);
    camera.updateProjectionMatrix();
  };

  const setFovMultiplier = (multiplier: number) => {
    fovMultiplier = THREE.MathUtils.clamp(multiplier, 0.85, 1.55);
    applyEffectiveFov(currentBaseFov);
  };

  // 7-Angle Auto-Cam Rail Director state
  let autoCamEnabled = false;
  let railIndex = 0;
  let railElapsed = 0;
  const tmpPos = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const camForward = new THREE.Vector3();

  const setAutoCam = (enabled: boolean): boolean => {
    autoCamEnabled = enabled;
    if (enabled) {
      transitionActive = false;
      railElapsed = 0;
    }
    callbacks.onAutoCamChange?.(autoCamEnabled);
    return autoCamEnabled;
  };

  const setPreset = (name: string, instant = true): boolean => {
    const preset = CAMERA_PRESETS[name];
    if (!preset) return false;

    if (autoCamEnabled) {
      autoCamEnabled = false;
      callbacks.onAutoCamChange?.(false);
    }

    activePresetName = preset.name;
    callbacks.onCameraChange?.(activePresetName);

    if (instant) {
      transitionActive = false;
      camera.position.set(...preset.position);
      controls.target.set(...preset.target);
      applyEffectiveFov(preset.fov);
      camera.lookAt(controls.target);
      controls.update();
    } else {
      camStartPos.copy(camera.position);
      camEndPos.set(...preset.position);
      tgtStartPos.copy(controls.target);
      tgtEndPos.set(...preset.target);
      fovStart = currentBaseFov;
      fovEnd = preset.fov;
      transitionElapsed = 0;
      transitionActive = true;
    }
    return true;
  };

  const cutToShot = (shotName: string) => {
    if (!autoCamEnabled) return;
    const found = AUTO_CAM_RAILS.findIndex((r) => r.name === shotName);
    if (found >= 0) {
      railIndex = found;
      railElapsed = 0;
    }
  };

  controls.addEventListener('start', () => {
    transitionActive = false;
    if (autoCamEnabled) {
      setAutoCam(false);
    }
  });

  const resize = (width: number, height: number) => {
    camera.aspect = Math.max(1, width) / Math.max(1, height);
    camera.updateProjectionMatrix();
  };

  const update = (timeSec: number, dtSec: number, audio?: AudioFrameState) => {
    const safeDt = Math.max(0.0001, Math.min(0.06, dtSec));
    const kickHit = audio ? audio.kickHit : 0.0;

    if (autoCamEnabled) {
      const rail = AUTO_CAM_RAILS[railIndex];
      railElapsed += safeDt;
      if (railElapsed >= rail.duration) {
        railElapsed = 0;
        railIndex = (railIndex + 1) % AUTO_CAM_RAILS.length;
      }

      const activeRail = AUTO_CAM_RAILS[railIndex];
      const u = THREE.MathUtils.clamp(railElapsed / activeRail.duration, 0, 1);
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;

      tmpPos.lerpVectors(activeRail.startPos, activeRail.endPos, ease);
      tmpTarget.lerpVectors(activeRail.startTarget, activeRail.endTarget, ease);

      // Gentle organic handheld festival crane drift
      tmpPos.x += Math.sin(timeSec * 0.85) * activeRail.driftAmp;
      tmpPos.y += Math.cos(timeSec * 0.68) * activeRail.driftAmp * 0.55;

      // Subtle kick-drum bass camera punch
      camForward.subVectors(tmpTarget, tmpPos).normalize();
      tmpPos.addScaledVector(camForward, kickHit * 0.14);

      camera.position.copy(tmpPos);
      controls.target.copy(tmpTarget);
      applyEffectiveFov(THREE.MathUtils.lerp(activeRail.startFov, activeRail.endFov, ease) - kickHit * 0.35);
      camera.lookAt(controls.target);
      return;
    }

    if (transitionActive) {
      transitionElapsed = Math.min(transitionDuration, transitionElapsed + safeDt);
      const t = transitionElapsed / transitionDuration;
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      camera.position.lerpVectors(camStartPos, camEndPos, ease);
      controls.target.lerpVectors(tgtStartPos, tgtEndPos, ease);
      applyEffectiveFov(THREE.MathUtils.lerp(fovStart, fovEnd, ease));
      camera.lookAt(controls.target);

      if (t >= 1) {
        transitionActive = false;
      }
    } else if (controls.enabled) {
      controls.update();
    }
  };

  return {
    camera,
    controls,
    setPreset,
    setAutoCam,
    toggleAutoCam: () => setAutoCam(!autoCamEnabled),
    isAutoCamEnabled: () => autoCamEnabled,
    cutToShot,
    setOrbitEnabled: (enabled: boolean) => {
      controls.enabled = enabled;
      return controls.enabled;
    },
    isOrbitEnabled: () => controls.enabled,
    getActiveCameraName: () => (autoCamEnabled ? AUTO_CAM_RAILS[railIndex].name : activePresetName),
    getActiveShotName: () => AUTO_CAM_RAILS[railIndex].name,
    setFovMultiplier,
    resize,
    update
  };
}
