import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import type { CrowdWaveMode, DjOutfit, EpisodeId, LedVisualMode, SkyMode } from '../types/stage';
import { CROWD_WAVE_ORDER } from '../ui/HudController';
import type { CoasterCameraShot } from '../worlds/Coaster3DWorld';

export interface StageBootParams {
  isCleanMode: boolean;
  isPyroMode: boolean;
  isAutoParam: boolean;
  initialEpisode: EpisodeId;
  hasExplicitAct: boolean;
  initialActIndex: number;
  initialLedMode: LedVisualMode;
  initialCoasterCam: CoasterCameraShot | null;
  initialVideoTime: number | undefined;
  initialSkyMode: SkyMode;
  initialOutfit: DjOutfit;
  initialWaveMode: CrowdWaveMode;
  camParam: string | null;
  stageNameParam: string | null;
}

function parseCoasterCamParam(raw: string | null): CoasterCameraShot | null {
  if (raw === '0') return 0;
  if (raw === '1') return 1;
  if (raw === '2') return 2;
  return null;
}

function parseWaveMode(raw: string | null): CrowdWaveMode {
  if (!raw) return 'auto';
  const normalized = raw.toLowerCase() as CrowdWaveMode;
  return CROWD_WAVE_ORDER.includes(normalized) ? normalized : 'auto';
}

export function parseStageBootParams(search: string): StageBootParams {
  const params = new URLSearchParams(search);
  const epParam = params.get('ep');
  const actParam = params.get('act');
  const ledParam = params.get('led');
  const videoParam = params.get('video');
  const vtParam = params.get('vt');

  const initialEpisode: EpisodeId = epParam === '8' || epParam === 'ep08' ? 'ep08' : 'ep07';
  const maxActCount = initialEpisode === 'ep08' ? 4 : ASSETS.videos.ep07Acts.length;
  const parsedAct = actParam !== null ? Number(actParam) : NaN;
  const hasExplicitAct = Number.isFinite(parsedAct) && parsedAct >= 1;
  const initialActIndex = hasExplicitAct
    ? THREE.MathUtils.clamp(Math.floor(parsedAct) - 1, 0, maxActCount - 1)
    : 0;

  const normalizedLedParam = ledParam?.toLowerCase() ?? null;
  const initialLedMode: LedVisualMode =
    normalizedLedParam === 'coaster-3d' || normalizedLedParam === 'coaster'
      ? 'coaster-3d'
      : normalizedLedParam === 'coaster-hybrid'
        ? 'coaster-hybrid'
        : normalizedLedParam === 'plate'
          ? 'plate'
          : normalizedLedParam === 'video'
            ? 'video'
            : videoParam === '0'
              ? 'plate'
              : 'video';

  const parsedVt = vtParam !== null ? Number(vtParam) : NaN;

  return {
    isCleanMode: params.get('clean') === '1',
    isPyroMode: params.get('pyro') === '1',
    isAutoParam: params.get('auto') === '1',
    initialEpisode,
    hasExplicitAct,
    initialActIndex,
    initialLedMode,
    initialCoasterCam: parseCoasterCamParam(params.get('ccam')),
    initialVideoTime: Number.isFinite(parsedVt) && parsedVt >= 0 ? parsedVt : undefined,
    initialSkyMode: params.get('sky') === 'night' ? 'night' : 'sunset',
    initialOutfit: params.get('outfit') === 'obsidian' ? 'obsidian' : 'frost',
    initialWaveMode: parseWaveMode(params.get('wave')),
    camParam: params.get('cam'),
    stageNameParam: params.get('name')
  };
}
