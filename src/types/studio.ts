import type {
  AvatarStyleConfig,
  BoothFinishId,
  CrowdWaveMode,
  CustomStageTransform,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  PerformerMode,
  SkyMode,
  TrackIdOverlayConfig
} from './stage';

export type AppViewMode = 'stage' | 'admin';

export type AdminSectionId =
  | 'overview'
  | 'progress'
  | 'assets'
  | 'avatar'
  | 'stage-models'
  | 'audio'
  | 'recording';

export type AssetKind =
  | 'avatar-glb'
  | 'stage-glb'
  | 'scene-video'
  | 'scene-image'
  | 'skybox'
  | 'audio-track';

export type AssetSourceKind = 'local-vault' | 'external-url';

export type MilestoneCategory =
  | 'engine'
  | 'stage'
  | 'audio'
  | 'recording'
  | 'mix-practice';

export type MilestoneStatus = 'planned' | 'in-progress' | 'completed' | 'archived';

export interface DjProfileRecord {
  uid: string;
  displayName: string;
  defaultStageName: string;
  activePresetId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StagePresetRecord {
  id: string;
  ownerId: string;
  name: string;
  stageName: string;
  episode: EpisodeId;
  skyMode: SkyMode;
  ledMode: LedVisualMode;
  djOutfit: DjOutfit;
  crowdWave: CrowdWaveMode;
  activeCamera: string;
  autoCam: boolean;
  signagePrimaryColor: string;
  signageSecondaryColor: string;
  notes: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AssetManifestRecord {
  id: string;
  ownerId: string;
  label: string;
  kind: AssetKind;
  sourceKind: AssetSourceKind;
  vaultKey: string;
  externalUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ProgressLogRecord {
  id: string;
  ownerId: string;
  gateCode: string;
  title: string;
  category: MilestoneCategory;
  status: MilestoneStatus;
  metricLabel: string;
  notes: string;
  isBuiltIn?: boolean;
  timestampLabel?: string;
  apiCostLabel?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface LiveStageStateSnapshot {
  stageName: string;
  signagePrimaryColor: string;
  signageSecondaryColor: string;
  boothFinish: BoothFinishId;
  episode: EpisodeId;
  skyMode: SkyMode;
  ledMode: LedVisualMode;
  djOutfit: DjOutfit;
  avatarStyle: AvatarStyleConfig;
  customStageTransform: CustomStageTransform;
  crowdWave: CrowdWaveMode;
  activeCamera: string;
  autoCam: boolean;
  orbitEnabled: boolean;
  audioPlaying: boolean;
  audioMode: import('./stage').AudioInputMode;
  audioBpm: number;
  performanceTier: import('./stage').PerformanceTier;
  activeAct: string;
  activeActIndex: number;
  fps: number;
  drawCalls: number;
  triangles: number;
  crowdCount: number;
}

export type StageSyncMessage =
  | { type: 'REQUEST_STATE'; senderId: string }
  | { type: 'STATE_SNAPSHOT'; senderId: string; state: LiveStageStateSnapshot }
  | { type: 'SET_STAGE_NAME'; senderId: string; stageName: string }
  | {
      type: 'SET_SIGNAGE_COLORS';
      senderId: string;
      primaryColor: string;
      secondaryColor: string;
    }
  | { type: 'SET_EPISODE'; senderId: string; episode: EpisodeId }
  | { type: 'SET_SKY'; senderId: string; skyMode: SkyMode }
  | { type: 'SET_LED_MODE'; senderId: string; ledMode: LedVisualMode }
  | { type: 'SET_OUTFIT'; senderId: string; djOutfit: DjOutfit }
  | { type: 'SET_CROWD_WAVE'; senderId: string; crowdWave: CrowdWaveMode }
  | { type: 'SET_CAMERA'; senderId: string; cameraName: string }
  | { type: 'SET_AUTO_CAM'; senderId: string; enabled: boolean }
  | { type: 'SET_ORBIT'; senderId: string; enabled: boolean }
  | { type: 'TRIGGER_NEXT_ACT'; senderId: string }
  | { type: 'TRIGGER_FIREWORKS'; senderId: string }
  | { type: 'TRIGGER_SPARKS'; senderId: string }
  | { type: 'TOGGLE_PLAY'; senderId: string }
  | { type: 'SET_AUDIO_REACTIVITY'; senderId: string; patch: Partial<import('./stage').AudioReactivityConfig> }
  | { type: 'SET_MANUAL_BPM'; senderId: string; bpm: number }
  | { type: 'SET_PERFORMANCE_TIER'; senderId: string; tier: import('./stage').PerformanceTier }
  | { type: 'TRIGGER_SHOW_MACRO'; senderId: string; macroId: string }
  | { type: 'SET_BOOTH_FINISH'; senderId: string; finish: BoothFinishId }
  | { type: 'SET_BOOTH_LOGO'; senderId: string; dataUrl: string; label: string }
  | { type: 'CLEAR_BOOTH_LOGO'; senderId: string }
  | { type: 'SET_PERFORMER_MODE'; senderId: string; mode: PerformerMode }
  | { type: 'SET_TRACK_ID'; senderId: string; patch: Partial<TrackIdOverlayConfig> }
  | { type: 'SET_AVATAR_STYLE'; senderId: string; style: Partial<AvatarStyleConfig> }
  | { type: 'RESET_AVATAR_STYLE'; senderId: string }
  | { type: 'SET_CUSTOM_STAGE_TRANSFORM'; senderId: string; transform: Partial<CustomStageTransform> }
  | { type: 'CLEAR_CUSTOM_AVATAR'; senderId: string }
  | { type: 'CLEAR_CUSTOM_STAGE'; senderId: string }
  | { type: 'CLEAR_CUSTOM_LED'; senderId: string }
  | { type: 'CLEAR_CUSTOM_SKYBOX'; senderId: string }
  | {
      type: 'LOAD_ASSET_RECORD';
      senderId: string;
      asset: Pick<AssetManifestRecord, 'kind' | 'sourceKind' | 'vaultKey' | 'externalUrl' | 'label'>;
    }
  | {
      type: 'APPLY_PRESET';
      senderId: string;
      preset: Pick<
        StagePresetRecord,
        | 'stageName'
        | 'signagePrimaryColor'
        | 'signageSecondaryColor'
        | 'episode'
        | 'skyMode'
        | 'ledMode'
        | 'djOutfit'
        | 'crowdWave'
        | 'activeCamera'
        | 'autoCam'
      >;
    };

export const BLUEPRINT_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]{1,128}$/,
  HEX_COLOR_REGEX: /^#[0-9a-fA-F]{6}$/,
  HTTPS_URL_REGEX: /^https:\/\/.+$/,
  DISPLAY_NAME_MAX: 80,
  STAGE_NAME_MAX: 32,
  PRESET_NAME_MAX: 64,
  CAMERA_NAME_MAX: 40,
  PRESET_NOTES_MAX: 300,
  ASSET_LABEL_MAX: 80,
  ASSET_URL_MAX: 500,
  ASSET_MIME_MAX: 80,
  ASSET_MAX_BYTES: 524_288_000,
  GATE_CODE_MAX: 20,
  PROGRESS_TITLE_MAX: 120,
  PROGRESS_METRIC_MAX: 64,
  PROGRESS_NOTES_MAX: 500
} as const;
