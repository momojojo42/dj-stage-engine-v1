import { CAMERA_PRESET_ORDER } from '../config/cameras';
import { createStageWaveformOverlay } from './StageWaveformOverlay';
import type {
  AudioFrameState,
  CrowdWaveMode,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  RecordingAspectId,
  SkyMode,
  TrackIdOverlayConfig
} from '../types/stage';

const STAGE_RECORD_ASPECTS: readonly RecordingAspectId[] = ['16:9', '9:16', '3:4'];

export const LED_MODE_ORDER: readonly LedVisualMode[] = [
  'video',
  'coaster-3d',
  'coaster-hybrid',
  'plate'
];

export const CROWD_WAVE_ORDER: readonly CrowdWaveMode[] = [
  'auto',
  'stadium-wave',
  'neon-heart',
  'radial-ripple',
  'star-spiral',
  'phone-sway',
  'drop-mosh'
];

export interface HudActions {
  onSelectCamera: (name: string) => void;
  onToggleOrbit: () => void;
  onToggleEpisode: () => void;
  onToggleAutoCam: () => void;
  onTriggerNextAct: () => void;
  onCycleLedMode: () => void;
  onCycleCrowdWave: () => void;
  onTogglePlay: () => Promise<void>;
  onLoadAudioFile: (file: File) => Promise<void>;
  onToggleSky: () => void;
  onToggleOutfit: () => void;
  onTriggerFireworks: () => void;
  onTriggerSparks: () => void;
  onTriggerMacroIndex?: (index: number) => void;
  onToggleQuickRecord?: (
    aspect: RecordingAspectId,
    onStatus: (isRecording: boolean, elapsedSec: number, formatLabel: string) => void
  ) => void;
  onOpenAdmin: () => void;
  onOpenProgressLog: () => void;
}

export interface HudController {
  readonly isVisible: boolean;
  toggleVisible: (forceVisible?: boolean) => boolean;
  syncStageName: (stageName: string, episode: EpisodeId) => void;
  syncCameraButtons: (activeName: string, autoCamOn: boolean) => void;
  syncOrbit: (enabled: boolean) => void;
  syncEpisode: (episode: EpisodeId) => void;
  syncAutoCam: (enabled: boolean, activeCamera: string) => void;
  syncAct: (actLabel: string, actIndex: number) => void;
  syncLedMode: (episode: EpisodeId, mode: LedVisualMode) => void;
  syncWave: (mode: CrowdWaveMode) => void;
  syncPlay: (isPlaying: boolean) => void;
  syncSky: (mode: SkyMode) => void;
  syncOutfit: (outfit: DjOutfit) => void;
  syncTrackId?: (track: TrackIdOverlayConfig) => void;
  updateMeters: (audio: AudioFrameState) => void;
  updateStats: (fps: number, drawCalls: number, triangles: number) => void;
}

export function createHudController(
  initialVisible: boolean,
  actions: HudActions,
  isStageViewActive: () => boolean = () => true
): HudController {
  const stageTopBarEl = document.getElementById('stage-top-bar');
  const stageLiveFooterEl = document.getElementById('stage-live-footer');
  const hudBrandTitleEl = document.getElementById('hud-brand-title');
  const hudEpisodeMetaEl = document.getElementById('hud-episode-meta');
  const topAdminBtn = document.getElementById('stage-top-admin-btn');
  const topProgressBtn = document.getElementById('stage-top-progress-btn');

  const playBtn = document.getElementById('hud-play-btn');
  const loadBtn = document.getElementById('hud-load-btn');
  const camCycleBtn = document.getElementById('hud-cam-cycle-btn');
  const autoCamBtn = document.getElementById('hud-autocam-btn');
  const fireworksBtn = document.getElementById('hud-fireworks-btn');
  const sparksBtn = document.getElementById('hud-sparks-btn');
  const recAspectBtn = document.getElementById('hud-rec-aspect-btn') as HTMLButtonElement | null;
  const recToggleBtn = document.getElementById('hud-rec-toggle-btn') as HTMLButtonElement | null;
  const hideBtn = document.getElementById('hud-hide-btn');
  const restoreBtn = document.getElementById('hud-restore-btn');

  const waveCanvas = document.getElementById('stage-wave-canvas') as HTMLCanvasElement | null;
  const audioFileInput = document.getElementById('hud-audio-file') as HTMLInputElement | null;
  const dropOverlay = document.getElementById('drop-overlay');
  const trackIdEl = document.getElementById('stage-track-id');
  const trackIdTitleEl = document.getElementById('stage-track-id-title');
  const trackIdArtistEl = document.getElementById('stage-track-id-artist');

  const waveformOverlay = createStageWaveformOverlay(waveCanvas);

  let hudVisible = initialVisible;
  let hiddenByUser = false;
  let activeCameraName = 'Hero';
  let activeRecordAspect: RecordingAspectId = '16:9';
  let isStageRecording = false;

  const applyHudVisibility = () => {
    stageTopBarEl?.classList.toggle('is-hidden', !hudVisible);
    stageLiveFooterEl?.classList.toggle('is-hidden', !hudVisible);
    restoreBtn?.classList.toggle('is-hidden', hudVisible || !hiddenByUser);
    if (!hudVisible) {
      waveformOverlay.clear();
    }
  };
  applyHudVisibility();

  const toggleVisible = (forceVisible?: boolean): boolean => {
    const nextVisible = typeof forceVisible === 'boolean' ? forceVisible : !hudVisible;
    hudVisible = nextVisible;
    hiddenByUser = !nextVisible && initialVisible;
    applyHudVisibility();
    return hudVisible;
  };

  const syncStageName = (stageName: string, episode: EpisodeId) => {
    if (hudBrandTitleEl) {
      hudBrandTitleEl.textContent = stageName;
    }
    if (hudEpisodeMetaEl) {
      hudEpisodeMetaEl.textContent = episode === 'ep08' ? 'EP.08 Cloud Cat Cafe' : 'EP.07 Heartbeat Protocol';
    }
  };

  const syncCameraButtons = (activeName: string, autoCamOn: boolean) => {
    activeCameraName = activeName;
    if (camCycleBtn) {
      camCycleBtn.textContent = `Cam: ${activeName}`;
      camCycleBtn.classList.toggle('active', !autoCamOn);
    }
  };

  const syncEpisode = (episode: EpisodeId) => {
    if (hudEpisodeMetaEl) {
      hudEpisodeMetaEl.textContent = episode === 'ep08' ? 'EP.08 Cloud Cat Cafe' : 'EP.07 Heartbeat Protocol';
    }
  };

  const syncAutoCam = (enabled: boolean, activeCamera: string) => {
    if (autoCamBtn) {
      autoCamBtn.textContent = enabled ? 'Auto-Cam On' : 'Auto-Cam';
      autoCamBtn.classList.toggle('active', enabled);
    }
    syncCameraButtons(activeCamera, enabled);
  };

  const syncPlay = (isPlaying: boolean) => {
    if (!playBtn) return;
    playBtn.textContent = isPlaying ? 'Pause Mix' : 'Play Mix';
    playBtn.classList.toggle('active', isPlaying);
  };

  const syncTrackId = (track: TrackIdOverlayConfig) => {
    trackIdEl?.classList.toggle('is-hidden', !track.visible);
    if (trackIdTitleEl) trackIdTitleEl.textContent = track.title || 'Live Mix Session';
    if (trackIdArtistEl) trackIdArtistEl.textContent = track.artist || 'DJ';
  };

  const updateMeters = (audio: AudioFrameState) => {
    if (!hudVisible || !isStageViewActive()) return;
    waveformOverlay.render(audio);
  };

  // --- Wire Minimal Live Controls (Zero Duplicated Top-Nav Buttons) ---
  topAdminBtn?.addEventListener('click', () => actions.onOpenAdmin());
  topProgressBtn?.addEventListener('click', () => actions.onOpenProgressLog());

  playBtn?.addEventListener('click', () => {
    void actions.onTogglePlay();
  });

  if (loadBtn && audioFileInput) {
    loadBtn.addEventListener('click', () => audioFileInput.click());
    audioFileInput.addEventListener('change', async () => {
      const file = audioFileInput.files?.[0];
      if (file) {
        await actions.onLoadAudioFile(file);
      }
      audioFileInput.value = '';
    });
  }

  camCycleBtn?.addEventListener('click', () => {
    const idx = CAMERA_PRESET_ORDER.indexOf(activeCameraName);
    const nextPreset = CAMERA_PRESET_ORDER[(idx + 1) % CAMERA_PRESET_ORDER.length];
    if (nextPreset) actions.onSelectCamera(nextPreset);
  });

  autoCamBtn?.addEventListener('click', () => actions.onToggleAutoCam());
  fireworksBtn?.addEventListener('click', () => actions.onTriggerFireworks());
  sparksBtn?.addEventListener('click', () => actions.onTriggerSparks());

  recAspectBtn?.addEventListener('click', () => {
    if (isStageRecording) return;
    const idx = STAGE_RECORD_ASPECTS.indexOf(activeRecordAspect);
    activeRecordAspect = STAGE_RECORD_ASPECTS[(idx + 1) % STAGE_RECORD_ASPECTS.length];
    recAspectBtn.textContent = activeRecordAspect;
  });

  recToggleBtn?.addEventListener('click', () => {
    actions.onToggleQuickRecord?.(activeRecordAspect, (recording, elapsedSec, formatLabel) => {
      isStageRecording = recording;
      if (recAspectBtn) recAspectBtn.disabled = recording;
      if (recToggleBtn) {
        recToggleBtn.classList.toggle('recording', recording);
        if (recording) {
          const m = Math.floor(elapsedSec / 60);
          const s = elapsedSec % 60;
          recToggleBtn.textContent = `Stop ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        } else {
          recToggleBtn.textContent = `Rec ${formatLabel || 'MP4'}`;
        }
      }
    });
  });

  hideBtn?.addEventListener('click', () => toggleVisible(false));
  restoreBtn?.addEventListener('click', () => toggleVisible(true));

  // --- Drag-and-Drop MP3/WAV onto Stage (Stage view only) ---
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!isStageViewActive()) return;
    e.preventDefault();
    dragDepth += 1;
    dropOverlay?.classList.add('visible');
  });
  window.addEventListener('dragover', (e) => {
    if (!isStageViewActive()) return;
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    if (!isStageViewActive()) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay?.classList.remove('visible');
  });
  window.addEventListener('drop', async (e) => {
    if (!isStageViewActive()) return;
    e.preventDefault();
    dragDepth = 0;
    dropOverlay?.classList.remove('visible');
    const file = e.dataTransfer?.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/i.test(file.name))) {
      await actions.onLoadAudioFile(file);
    }
  });

  // --- Full Keyboard Shortcuts Preserved (Stage view only) ---
  window.addEventListener('keydown', (e) => {
    if (!isStageViewActive()) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    const key = e.key.toLowerCase();

    if (e.shiftKey && /^Digit[1-8]$/.test(e.code)) {
      e.preventDefault();
      actions.onTriggerMacroIndex?.(Number(e.code.slice(5)) - 1);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      void actions.onTogglePlay();
    } else if (key === 'e') {
      actions.onToggleEpisode();
    } else if (key === 'a') {
      actions.onToggleAutoCam();
    } else if (key === 'c') {
      actions.onTriggerNextAct();
    } else if (key === 'v') {
      actions.onCycleLedMode();
    } else if (key === 'w') {
      actions.onCycleCrowdWave();
    } else if (key >= '1' && key <= '8') {
      const preset = CAMERA_PRESET_ORDER[Number(key) - 1];
      if (preset) actions.onSelectCamera(preset);
    } else if (key === 'r') {
      actions.onSelectCamera('Hero');
    } else if (key === 'h') {
      toggleVisible();
    } else if (key === 't') {
      actions.onToggleSky();
    } else if (key === 'o') {
      actions.onToggleOutfit();
    } else if (key === 'f') {
      actions.onTriggerFireworks();
    } else if (key === 'p') {
      actions.onTriggerSparks();
    }
  });

  return {
    get isVisible() {
      return hudVisible;
    },
    toggleVisible,
    syncStageName,
    syncCameraButtons,
    syncOrbit: () => {},
    syncEpisode,
    syncAutoCam,
    syncAct: () => {},
    syncLedMode: () => {},
    syncWave: () => {},
    syncPlay,
    syncSky: () => {},
    syncOutfit: () => {},
    syncTrackId,
    updateMeters,
    updateStats: () => {}
  };
}
