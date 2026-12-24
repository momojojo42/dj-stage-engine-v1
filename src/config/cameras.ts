import * as THREE from 'three';
import type { AutoCamRail, CameraPreset } from '../types/stage';

export const HERO_CAMERA = {
  fov: 48,
  near: 0.2,
  far: 260,
  position: new THREE.Vector3(0, 2.55, 22.5),
  target: new THREE.Vector3(0, 8.8, -16.0)
} as const;

export const CAMERA_PRESETS: Record<string, CameraPreset> = {
  Hero: {
    name: 'Hero',
    position: [0, 2.55, 22.5],
    target: [0, 8.8, -16.0],
    fov: 48
  },
  'Booth Close-Up': {
    name: 'Booth Close-Up',
    position: [0.5, 2.15, 3.4],
    target: [0, 1.75, -1.85],
    fov: 40
  },
  'Left Side': {
    name: 'Left Side',
    position: [-23.5, 5.4, 12.0],
    target: [1.5, 7.6, -10.0],
    fov: 48
  },
  'Right Side': {
    name: 'Right Side',
    position: [23.5, 5.4, 12.0],
    target: [-1.5, 7.6, -10.0],
    fov: 48
  },
  'High Wide': {
    name: 'High Wide',
    position: [0, 20.0, 36.2],
    target: [0, 4.5, -7.2],
    fov: 52
  },
  'Rear Booth': {
    name: 'Rear Booth',
    position: [-2.4, 2.06, -5.35],
    target: [0, 0.94, 1.8],
    fov: 53
  },
  'Crowd Faces': {
    name: 'Crowd Faces',
    position: [-0.18, 0.14, 3.12],
    target: [0.06, -0.02, 5.2],
    fov: 50
  },
  'Pit POV': {
    name: 'Pit POV',
    position: [1.35, 0.42, 9.4],
    target: [0.0, 5.8, -11.0],
    fov: 54
  }
};

export const CAMERA_PRESET_ORDER: readonly string[] = [
  'Hero',
  'Booth Close-Up',
  'Left Side',
  'Right Side',
  'High Wide',
  'Rear Booth',
  'Crowd Faces',
  'Pit POV'
];

export const AUTO_CAM_RAILS: readonly AutoCamRail[] = [
  {
    name: 'Hero Crane Sweep',
    duration: 7.5,
    startPos: new THREE.Vector3(-4.6, 2.40, 23.2),
    endPos: new THREE.Vector3(4.6, 3.15, 21.8),
    startTarget: new THREE.Vector3(0, 8.6, -16.0),
    endTarget: new THREE.Vector3(0, 9.0, -16.0),
    startFov: 48,
    endFov: 47,
    driftAmp: 0.14
  },
  {
    name: 'Booth Close-Up',
    duration: 6.2,
    startPos: new THREE.Vector3(-1.55, 2.12, 3.55),
    endPos: new THREE.Vector3(1.65, 2.20, 3.30),
    startTarget: new THREE.Vector3(0, 1.82, -2.0),
    endTarget: new THREE.Vector3(0, 1.84, -2.0),
    startFov: 40,
    endFov: 39,
    driftAmp: 0.04
  },
  {
    name: 'Rear Booth Boiler Room',
    duration: 6.5,
    startPos: new THREE.Vector3(-2.7, 2.08, -5.1),
    endPos: new THREE.Vector3(2.5, 2.25, -5.0),
    startTarget: new THREE.Vector3(0, 1.45, 1.8),
    endTarget: new THREE.Vector3(0, 1.50, 1.8),
    startFov: 52,
    endFov: 51,
    driftAmp: 0.06
  },
  {
    name: 'Left Broadcast',
    duration: 7.0,
    startPos: new THREE.Vector3(-24.2, 4.9, 13.4),
    endPos: new THREE.Vector3(-21.6, 7.1, 9.6),
    startTarget: new THREE.Vector3(1.5, 7.5, -10.0),
    endTarget: new THREE.Vector3(0.8, 8.0, -10.5),
    startFov: 48,
    endFov: 47,
    driftAmp: 0.15
  },
  {
    name: 'Right Broadcast',
    duration: 7.0,
    startPos: new THREE.Vector3(24.2, 5.1, 13.2),
    endPos: new THREE.Vector3(21.4, 7.3, 9.4),
    startTarget: new THREE.Vector3(-1.5, 7.5, -10.0),
    endTarget: new THREE.Vector3(-0.8, 8.0, -10.5),
    startFov: 48,
    endFov: 47,
    driftAmp: 0.15
  },
  {
    name: 'High Aerial Fireworks',
    duration: 7.6,
    startPos: new THREE.Vector3(-7.8, 17.4, 31.2),
    endPos: new THREE.Vector3(7.8, 18.6, 29.2),
    startTarget: new THREE.Vector3(0, 7.2, -11.5),
    endTarget: new THREE.Vector3(0, 7.6, -11.5),
    startFov: 50,
    endFov: 49,
    driftAmp: 0.18
  },
  {
    name: 'Drop Push-In',
    duration: 6.8,
    startPos: new THREE.Vector3(0, 2.45, 24.4),
    endPos: new THREE.Vector3(0, 3.25, 12.6),
    startTarget: new THREE.Vector3(0, 8.8, -15.5),
    endTarget: new THREE.Vector3(0, 8.1, -15.0),
    startFov: 48,
    endFov: 44,
    driftAmp: 0.10
  },
  {
    name: 'Crowd Faces Reaction',
    duration: 6.4,
    startPos: new THREE.Vector3(-0.68, 0.18, 3.14),
    endPos: new THREE.Vector3(0.42, 0.16, 3.14),
    startTarget: new THREE.Vector3(0.18, -0.02, 5.28),
    endTarget: new THREE.Vector3(-0.08, -0.02, 5.28),
    startFov: 50,
    endFov: 48,
    driftAmp: 0.045
  }
];
