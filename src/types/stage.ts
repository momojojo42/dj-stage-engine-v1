import type * as THREE from 'three';

export type EpisodeId = 'ep07' | 'ep08';

export type SkyMode = 'night' | 'sunset';

export type DjOutfit = 'frost' | 'obsidian';

export type LedVisualMode = 'video' | 'coaster-3d' | 'coaster-hybrid' | 'plate';

export type CrowdWaveMode =
  | 'auto'
  | 'stadium-wave'
  | 'neon-heart'
  | 'radial-ripple'
  | 'star-spiral'
  | 'phone-sway'
  | 'drop-mosh';

export interface AudioFrameState {
  kick: number;
  mid: number;
  high: number;
  energy: number;
  kickHit: number;
  pitchHue: number;
  toneEnergy: number;
  dropTrigger: boolean;
  bpmPhase: number;
  waveform: Float32Array;
  isPlaying: boolean;
  sourceName: string;
}

export interface CameraPreset {
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface AutoCamRail {
  name: string;
  duration: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startFov: number;
  endFov: number;
  driftAmp: number;
}

export interface CueAct {
  act: string;
  title: string;
  subtitle: string;
  startSec: number;
  cameraShot: string;
  firewallIntensity: number;
  pyroBurst?: boolean;
}

export interface CueSheetData {
  version: string;
  bpm: number;
  episodes: Record<EpisodeId, { label: string; acts: CueAct[] }>;
}

export interface StageEngineStats {
  ready: boolean;
  fps: number;
  drawCalls: number;
  triangles: number;
  crowdCount: number;
  episode: EpisodeId;
  autoCam: boolean;
  activeAct: string;
  activeActIndex: number;
  ledMode: LedVisualMode;
  videoMode: boolean;
  activeCamera: string;
  djOutfit: DjOutfit;
  skyMode: SkyMode;
  crowdWave: CrowdWaveMode;
  audioPlaying: boolean;
  presets: string[];
}

export interface StageEnginePublicApi {
  ready: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly crowdCount: number;
  setEpisode: (episode: EpisodeId) => EpisodeId;
  setAutoCam: (enabled: boolean) => boolean;
  setAct: (actIndex: number) => string;
  setLedMode: (mode: LedVisualMode) => LedVisualMode;
  setCoasterCamera?: (shotIndex: number | null) => void;
  setVideoMode: (enabled: boolean) => boolean;
  triggerNextAct: () => string;
  setCamera: (name: string, instant?: boolean) => boolean;
  setCameraPreset: (name: string, instant?: boolean) => boolean;
  setDjOutfit: (outfit: DjOutfit) => DjOutfit;
  setSkyMode: (mode: SkyMode) => SkyMode;
  setCrowdWave?: (mode: CrowdWaveMode) => CrowdWaveMode;
  setCrowdWaveMode: (mode: CrowdWaveMode) => CrowdWaveMode;
  triggerFireworks: (volleyCount?: number) => void;
  triggerSparks: (durationSec?: number) => void;
  toggleHud: (forceVisible?: boolean) => boolean;
  stepFrame: (timeSec: number) => void;
  getStats: () => StageEngineStats;
}
