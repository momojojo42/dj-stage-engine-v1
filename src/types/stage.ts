import type * as THREE from 'three';

export type EpisodeId = 'ep07' | 'ep08';

export type SkyMode = 'night' | 'sunset';

export type DjOutfit = 'frost' | 'obsidian';

export type BoothFinishId = 'touring-carbon' | 'brushed-titanium' | 'obsidian-gold' | 'studio-slate';

export type CustomStagePlacementMode = 'overlay' | 'replace-truss' | 'replace-all';

export type AudioInputMode = 'demo' | 'preload' | 'live';

export type LiveInputKind = 'mic' | 'system';

export type PerformanceTier = 'laptop-safe' | 'balanced' | 'ultra';

export type RecordingAspectId = '16:9' | '9:16' | '3:4';

export type PerformerMode = 'avatar' | 'webcam' | 'none';

export type WebcamFrameStyle = 'rounded' | 'circle' | 'cutout';

export interface WebcamPipConfig {
  active: boolean;
  frameStyle: WebcamFrameStyle;
  mirror: boolean;
  scale: number;
  offsetY: number;
  chromaKeyEnabled: boolean;
  chromaKeyColor: string;
  chromaTolerance: number;
  chromaSmoothness: number;
}

export interface TrackIdOverlayConfig {
  visible: boolean;
  title: string;
  artist: string;
}

export interface AudioReactivityConfig {
  subBassGain: number;
  drumGain: number;
  vocalGain: number;
  midGain: number;
  highGain: number;
  masterSensitivity: number;
  vocalSpotlightEnabled: boolean;
  autoDropPyro: boolean;
}

export interface AudioInputDeviceOption {
  deviceId: string;
  label: string;
}

export interface AvatarStyleConfig {
  hairColor: string;
  topColor: string;
  pantsColor: string;
  accentColor: string;
  headphoneColor: string;
  scale: number;
}

export interface CustomStageTransform {
  placementMode: CustomStagePlacementMode;
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotationYDeg: number;
  reflectInFloor: boolean;
}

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
  subBass: number;
  drums: number;
  vocals: number;
  mid: number;
  high: number;
  energy: number;
  kickHit: number;
  pitchHue: number;
  toneEnergy: number;
  dropTrigger: boolean;
  bpm: number;
  bpmPhase: number;
  waveform: Float32Array;
  isPlaying: boolean;
  mode: AudioInputMode;
  liveActive: boolean;
  sourceName: string;
  currentTimeSec: number;
  durationSec: number;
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
  stageName: string;
  signagePrimaryColor: string;
  signageSecondaryColor: string;
  boothFinish: BoothFinishId;
  avatarStyle: AvatarStyleConfig;
  customAvatarLabel: string;
  customStageLabel: string;
  customStageTransform: CustomStageTransform;
  customLedMediaLabel: string;
  customLedMediaKind: 'none' | 'video' | 'image';
  customSkyboxLabel: string;
  episode: EpisodeId;
  autoCam: boolean;
  orbitEnabled: boolean;
  activeAct: string;
  activeActIndex: number;
  ledMode: LedVisualMode;
  videoMode: boolean;
  activeCamera: string;
  djOutfit: DjOutfit;
  skyMode: SkyMode;
  crowdWave: CrowdWaveMode;
  audioPlaying: boolean;
  audioMode: AudioInputMode;
  audioLiveActive: boolean;
  audioSourceName: string;
  audioBpm: number;
  audioReactivity: AudioReactivityConfig;
  performanceTier: PerformanceTier;
  customBoothLogoLabel: string;
  performerMode: PerformerMode;
  webcamPip: WebcamPipConfig;
  trackIdOverlay: TrackIdOverlayConfig;
  presets: string[];
}

export interface StageEnginePublicApi {
  ready: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly crowdCount: number;
  setStageName: (stageName: string) => string;
  setBoothLogoImage: (sourceUrl: string, label: string) => Promise<void>;
  clearBoothLogoImage: () => void;
  setSignageColors: (primaryHex: string, secondaryHex: string) => void;
  setBoothFinish: (finish: BoothFinishId) => BoothFinishId;
  setPerformerMode: (mode: PerformerMode) => PerformerMode;
  startWebcamPip: () => Promise<boolean>;
  stopWebcamPip: () => void;
  setWebcamPipConfig: (partial: Partial<WebcamPipConfig>) => WebcamPipConfig;
  setTrackIdOverlay: (partial: Partial<TrackIdOverlayConfig>) => TrackIdOverlayConfig;
  setAvatarStyle: (partial: Partial<AvatarStyleConfig>) => AvatarStyleConfig;
  resetAvatarStyle: () => AvatarStyleConfig;
  loadCustomAvatar: (sourceUrl: string, label: string) => Promise<void>;
  clearCustomAvatar: () => void;
  loadCustomStageModel: (sourceUrl: string, label: string) => Promise<void>;
  clearCustomStageModel: () => void;
  setCustomStageTransform: (partial: Partial<CustomStageTransform>) => CustomStageTransform;
  setCustomLedMedia: (sourceUrl: string, kind: 'video' | 'image', label: string) => Promise<void>;
  clearCustomLedMedia: () => void;
  setCustomSkybox: (sourceUrl: string, isHdr: boolean, label: string) => Promise<void>;
  clearCustomSkybox: () => void;
  setEpisode: (episode: EpisodeId) => EpisodeId;
  setAutoCam: (enabled: boolean) => boolean;
  setOrbitEnabled: (enabled: boolean) => boolean;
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
  togglePlay: () => Promise<boolean>;
  loadAudioFile: (file: File) => Promise<boolean>;
  loadAudioUrl: (url: string, label: string, autoPlay?: boolean) => Promise<boolean>;
  switchAudioMode: (mode: AudioInputMode) => Promise<void>;
  startLiveAudioInput: (kind: LiveInputKind, deviceId?: string) => Promise<boolean>;
  stopLiveAudioInput: () => void;
  listAudioInputDevices: () => Promise<AudioInputDeviceOption[]>;
  seekAudio: (timeSec: number) => void;
  setAudioReactivity: (partial: Partial<AudioReactivityConfig>) => AudioReactivityConfig;
  resetAudioReactivity: () => AudioReactivityConfig;
  tapBpm: () => number;
  setManualBpm: (bpm: number) => number;
  nudgeBeatPhase: (deltaRad: number) => void;
  setPerformanceTier: (tier: PerformanceTier) => PerformanceTier;
  triggerShowMacro: (macroId: string) => string | null;
  getCanvasElement: () => HTMLCanvasElement;
  getRecordingAudioStream: () => MediaStream | null;
  setRecordingResolutionOverride: (width: number, height: number, fovMultiplier?: number) => void;
  clearRecordingResolutionOverride: () => void;
  triggerFireworks: (volleyCount?: number) => void;
  triggerSparks: (durationSec?: number) => void;
  toggleHud: (forceVisible?: boolean) => boolean;
  mountToContainer: (nextContainer: HTMLElement) => void;
  subscribeState: (listener: (stats: StageEngineStats) => void) => () => void;
  subscribeAudioFrame: (listener: (audio: AudioFrameState) => void) => () => void;
  stepFrame: (timeSec: number) => void;
  getStats: () => StageEngineStats;
}
