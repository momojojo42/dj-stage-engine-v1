import type { User } from 'firebase/auth';
import { parseScenePackJson } from '../../services/scenePackService';
import { updateDjProfileStageName } from '../../services/stageRepository';
import type { StageSyncBus } from '../../services/stageSyncBus';
import type {
  AvatarStyleConfig,
  BoothFinishId,
  CrowdWaveMode,
  CustomStageTransform,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  PerformanceTier,
  SkyMode,
  StageEnginePublicApi
} from '../../types/stage';
import type { StagePresetRecord } from '../../types/studio';

export interface StageSyncActionDeps {
  engine: StageEnginePublicApi;
  syncBus: StageSyncBus;
  getCurrentUser: () => User | null;
  onActivePresetChange: (presetName: string) => void;
  onSyncUiAfterCamera: () => void;
  onSyncUiAfterPreset: () => void;
  notifyToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export interface StageSyncActions {
  applyStageName: (rawName: string) => string;
  applySignageColors: (primaryColor: string, secondaryColor: string) => void;
  applyBoothFinish: (finish: BoothFinishId) => void;
  applyEpisode: (episode: EpisodeId) => void;
  applySky: (skyMode: SkyMode) => void;
  applyLedMode: (ledMode: LedVisualMode) => void;
  applyOutfit: (djOutfit: DjOutfit) => void;
  applyCrowdWave: (crowdWave: CrowdWaveMode) => void;
  applyCamera: (cameraName: string) => void;
  applyAutoCam: (enabled: boolean) => void;
  applyOrbit: (enabled: boolean) => void;
  applyPerformanceTier: (tier: PerformanceTier) => void;
  applyAvatarStyle: (style: Partial<AvatarStyleConfig>) => void;
  applyCustomStageTransform: (transform: Partial<CustomStageTransform>) => void;
  applyPreset: (preset: StagePresetRecord) => void;
  importScenePackFile: (file: File) => Promise<void>;
}

/**
 * Orchestrates live stage mutations so both the local 3D Engine and any open
 * /stage tab stay synchronized over BroadcastChannel.
 */
export function createStageSyncActions(deps: StageSyncActionDeps): StageSyncActions {
  const {
    engine,
    syncBus,
    getCurrentUser,
    onActivePresetChange,
    onSyncUiAfterCamera,
    onSyncUiAfterPreset,
    notifyToast
  } = deps;

  const applyStageName = (rawName: string): string => {
    const applied = engine.setStageName(rawName);
    syncBus.post({ type: 'SET_STAGE_NAME', stageName: applied });
    const user = getCurrentUser();
    if (user) void updateDjProfileStageName(user, applied).catch(() => {});
    return applied;
  };

  const applySignageColors = (primaryColor: string, secondaryColor: string): void => {
    engine.setSignageColors(primaryColor, secondaryColor);
    syncBus.post({ type: 'SET_SIGNAGE_COLORS', primaryColor, secondaryColor });
  };

  const applyBoothFinish = (finish: BoothFinishId): void => {
    engine.setBoothFinish(finish);
    syncBus.post({ type: 'SET_BOOTH_FINISH', finish });
  };

  const applyEpisode = (episode: EpisodeId): void =>
    syncBus.post({ type: 'SET_EPISODE', episode: engine.setEpisode(episode) });

  const applySky = (skyMode: SkyMode): void =>
    syncBus.post({ type: 'SET_SKY', skyMode: engine.setSkyMode(skyMode) });

  const applyLedMode = (ledMode: LedVisualMode): void =>
    syncBus.post({ type: 'SET_LED_MODE', ledMode: engine.setLedMode(ledMode) });

  const applyOutfit = (djOutfit: DjOutfit): void =>
    syncBus.post({ type: 'SET_OUTFIT', djOutfit: engine.setDjOutfit(djOutfit) });

  const applyCrowdWave = (crowdWave: CrowdWaveMode): void =>
    syncBus.post({ type: 'SET_CROWD_WAVE', crowdWave: engine.setCrowdWaveMode(crowdWave) });

  const applyCamera = (cameraName: string): void => {
    engine.setCamera(cameraName, false);
    syncBus.post({ type: 'SET_CAMERA', cameraName });
    onSyncUiAfterCamera();
  };

  const applyAutoCam = (enabled: boolean): void => {
    syncBus.post({ type: 'SET_AUTO_CAM', enabled: engine.setAutoCam(enabled) });
    onSyncUiAfterCamera();
  };

  const applyOrbit = (enabled: boolean): void => {
    syncBus.post({ type: 'SET_ORBIT', enabled: engine.setOrbitEnabled(enabled) });
    onSyncUiAfterCamera();
  };

  const applyPerformanceTier = (tier: PerformanceTier): void => {
    engine.setPerformanceTier(tier);
    syncBus.post({ type: 'SET_PERFORMANCE_TIER', tier });
    notifyToast(`Performance tier set to ${tier}`, 'info');
  };

  const applyAvatarStyle = (style: Partial<AvatarStyleConfig>): void => {
    engine.setAvatarStyle(style);
    syncBus.post({ type: 'SET_AVATAR_STYLE', style });
  };

  const applyCustomStageTransform = (transform: Partial<CustomStageTransform>): void => {
    engine.setCustomStageTransform(transform);
    syncBus.post({ type: 'SET_CUSTOM_STAGE_TRANSFORM', transform });
  };

  const applyPreset = (preset: StagePresetRecord): void => {
    onActivePresetChange(preset.name);
    engine.setStageName(preset.stageName);
    engine.setSignageColors(preset.signagePrimaryColor, preset.signageSecondaryColor);
    engine.setEpisode(preset.episode);
    engine.setSkyMode(preset.skyMode);
    engine.setLedMode(preset.ledMode);
    engine.setDjOutfit(preset.djOutfit);
    engine.setCrowdWaveMode(preset.crowdWave);
    engine.setCamera(preset.activeCamera, false);
    engine.setAutoCam(preset.autoCam);
    syncBus.post({
      type: 'APPLY_PRESET',
      preset: {
        stageName: preset.stageName,
        signagePrimaryColor: preset.signagePrimaryColor,
        signageSecondaryColor: preset.signageSecondaryColor,
        episode: preset.episode,
        skyMode: preset.skyMode,
        ledMode: preset.ledMode,
        djOutfit: preset.djOutfit,
        crowdWave: preset.crowdWave,
        activeCamera: preset.activeCamera,
        autoCam: preset.autoCam
      }
    });
    notifyToast(`Loaded stage preset "${preset.name}"`, 'success');
    onSyncUiAfterPreset();
  };

  const importScenePackFile = async (file: File): Promise<void> => {
    try {
      const pack = parseScenePackJson(await file.text());
      applyStageName(pack.stageName);
      applySignageColors(pack.signagePrimaryColor, pack.signageSecondaryColor);
      applyBoothFinish(pack.boothFinish);
      applyEpisode(pack.episode);
      applySky(pack.skyMode);
      applyLedMode(pack.ledMode);
      applyOutfit(pack.djOutfit);
      applyCrowdWave(pack.crowdWave);
      applyCamera(pack.activeCamera);
      applyAutoCam(pack.autoCam);
      applyAvatarStyle(pack.avatarStyle);
      applyCustomStageTransform(pack.customStageTransform);
      onActivePresetChange(pack.packName);
      notifyToast(`Imported Scene Pack "${pack.packName}"`, 'success');
      onSyncUiAfterPreset();
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Invalid Scene Pack JSON', 'error');
    }
  };

  return {
    applyStageName,
    applySignageColors,
    applyBoothFinish,
    applyEpisode,
    applySky,
    applyLedMode,
    applyOutfit,
    applyCrowdWave,
    applyCamera,
    applyAutoCam,
    applyOrbit,
    applyPerformanceTier,
    applyAvatarStyle,
    applyCustomStageTransform,
    applyPreset,
    importScenePackFile
  };
}
