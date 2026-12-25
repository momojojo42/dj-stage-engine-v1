import type {
  AvatarStyleConfig,
  BoothFinishId,
  CrowdWaveMode,
  CustomStageTransform,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  SkyMode,
  StageEngineStats
} from '../types/stage';
import { BLUEPRINT_LIMITS } from '../types/studio';

export interface ScenePackPayload {
  schemaVersion: 2;
  exportedAt: string;
  packName: string;
  stageName: string;
  signagePrimaryColor: string;
  signageSecondaryColor: string;
  boothFinish: BoothFinishId;
  episode: EpisodeId;
  skyMode: SkyMode;
  ledMode: LedVisualMode;
  djOutfit: DjOutfit;
  crowdWave: CrowdWaveMode;
  activeCamera: string;
  autoCam: boolean;
  avatarStyle: AvatarStyleConfig;
  customStageTransform: CustomStageTransform;
}

const VALID_FINISHES: readonly BoothFinishId[] = [
  'touring-carbon',
  'brushed-titanium',
  'obsidian-gold',
  'studio-slate'
];

const VALID_LED_MODES: readonly LedVisualMode[] = [
  'video',
  'coaster-3d',
  'coaster-hybrid',
  'plate'
];

const VALID_WAVES: readonly CrowdWaveMode[] = [
  'auto',
  'stadium-wave',
  'neon-heart',
  'radial-ripple',
  'star-spiral',
  'phone-sway',
  'drop-mosh'
];

function sanitizeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && BLUEPRINT_LIMITS.HEX_COLOR_REGEX.test(val.trim())
    ? val.trim()
    : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(min, Math.min(max, val))
    : fallback;
}

export function buildScenePackFromStats(stats: StageEngineStats, packName: string): ScenePackPayload {
  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    packName: packName.trim().slice(0, 64) || `${stats.stageName} Scene Pack`,
    stageName: stats.stageName,
    signagePrimaryColor: stats.signagePrimaryColor,
    signageSecondaryColor: stats.signageSecondaryColor,
    boothFinish: stats.boothFinish,
    episode: stats.episode,
    skyMode: stats.skyMode,
    ledMode: stats.ledMode,
    djOutfit: stats.djOutfit,
    crowdWave: stats.crowdWave,
    activeCamera: stats.activeCamera,
    autoCam: stats.autoCam,
    avatarStyle: { ...stats.avatarStyle },
    customStageTransform: { ...stats.customStageTransform }
  };
}

export function downloadScenePackJson(payload: ScenePackPayload): void {
  const safeSlug = payload.packName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'dj-stage-scene-pack';
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeSlug}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseScenePackJson(rawText: string): ScenePackPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Scene Pack file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Scene Pack must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const av = (obj.avatarStyle && typeof obj.avatarStyle === 'object'
    ? obj.avatarStyle
    : {}) as Record<string, unknown>;
  const st = (obj.customStageTransform && typeof obj.customStageTransform === 'object'
    ? obj.customStageTransform
    : {}) as Record<string, unknown>;

  const placementRaw = st.placementMode;
  const placementMode =
    placementRaw === 'replace-truss' || placementRaw === 'replace-all' ? placementRaw : 'overlay';

  return {
    schemaVersion: 2,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    packName:
      typeof obj.packName === 'string' && obj.packName.trim()
        ? obj.packName.trim().slice(0, 64)
        : 'Imported Scene Pack',
    stageName:
      typeof obj.stageName === 'string' && obj.stageName.trim()
        ? obj.stageName.trim().slice(0, BLUEPRINT_LIMITS.STAGE_NAME_MAX)
        : 'RANDOM.JO',
    signagePrimaryColor: sanitizeHex(obj.signagePrimaryColor, '#38f8ff'),
    signageSecondaryColor: sanitizeHex(obj.signageSecondaryColor, '#ff7eb8'),
    boothFinish: VALID_FINISHES.includes(obj.boothFinish as BoothFinishId)
      ? (obj.boothFinish as BoothFinishId)
      : 'touring-carbon',
    episode: obj.episode === 'ep08' ? 'ep08' : 'ep07',
    skyMode: obj.skyMode === 'night' ? 'night' : 'sunset',
    ledMode: VALID_LED_MODES.includes(obj.ledMode as LedVisualMode)
      ? (obj.ledMode as LedVisualMode)
      : 'video',
    djOutfit: obj.djOutfit === 'obsidian' ? 'obsidian' : 'frost',
    crowdWave: VALID_WAVES.includes(obj.crowdWave as CrowdWaveMode)
      ? (obj.crowdWave as CrowdWaveMode)
      : 'auto',
    activeCamera:
      typeof obj.activeCamera === 'string' && obj.activeCamera.trim()
        ? obj.activeCamera.trim().slice(0, 40)
        : 'Hero',
    autoCam: Boolean(obj.autoCam),
    avatarStyle: {
      hairColor: sanitizeHex(av.hairColor, '#c8d2e0'),
      topColor: sanitizeHex(av.topColor, '#c4ced9'),
      pantsColor: sanitizeHex(av.pantsColor, '#1a202b'),
      accentColor: sanitizeHex(av.accentColor, '#2ef6ff'),
      headphoneColor: sanitizeHex(av.headphoneColor, '#1b212d'),
      scale: clampNum(av.scale, 0.85, 1.2, 1.0)
    },
    customStageTransform: {
      placementMode,
      scale: clampNum(st.scale, 0.2, 4.0, 1.0),
      offsetX: clampNum(st.offsetX, -20, 20, 0),
      offsetY: clampNum(st.offsetY, -4, 12, 0),
      offsetZ: clampNum(st.offsetZ, -24, 14, -3.8),
      rotationYDeg: clampNum(st.rotationYDeg, -180, 180, 0),
      reflectInFloor: Boolean(st.reflectInFloor)
    }
  };
}
