import { CAMERA_PRESET_ORDER } from '../config/cameras';
import type {
  AudioFrameState,
  CrowdWaveMode,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  SkyMode
} from '../types/stage';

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

const WAVE_LABELS: Record<CrowdWaveMode, string> = {
  auto: 'Auto',
  'stadium-wave': 'Stadium',
  'neon-heart': 'Heart',
  'radial-ripple': 'Ripple',
  'star-spiral': 'Spiral',
  'phone-sway': 'Phones',
  'drop-mosh': 'Mosh'
};

const ACT_ROMAN = ['I', 'II', 'III', 'IV'] as const;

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
}

export interface HudController {
  readonly isVisible: boolean;
  toggleVisible: (forceVisible?: boolean) => boolean;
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
  updateMeters: (audio: AudioFrameState) => void;
  updateStats: (fps: number, drawCalls: number, triangles: number) => void;
}

export function createHudController(initialVisible: boolean, actions: HudActions): HudController {
  const hudEl = document.getElementById('stage-hud');
  const hudBrandTitleEl = document.getElementById('hud-brand-title');
  const hudStatsEl = document.getElementById('hud-stats');
  const orbitBtn = document.getElementById('hud-orbit-toggle');
  const episodeBtn = document.getElementById('hud-episode-btn');
  const autoCamBtn = document.getElementById('hud-autocam-btn');
  const actBtn = document.getElementById('hud-act-btn');
  const videoBtn = document.getElementById('hud-video-btn');
  const waveBtn = document.getElementById('hud-wave-btn');
  const playBtn = document.getElementById('hud-play-btn');
  const loadBtn = document.getElementById('hud-load-btn');
  const outfitBtn = document.getElementById('hud-outfit-btn');
  const skyBtn = document.getElementById('hud-sky-btn');
  const fireworksBtn = document.getElementById('hud-fireworks-btn');
  const sparksBtn = document.getElementById('hud-sparks-btn');
  const audioFileInput = document.getElementById('hud-audio-file') as HTMLInputElement | null;
  const dropOverlay = document.getElementById('drop-overlay');
  const meterKickEl = document.getElementById('meter-kick');
  const meterMidEl = document.getElementById('meter-mid');
  const meterHighEl = document.getElementById('meter-high');
  const camButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));

  let hudVisible = initialVisible;

  const applyHudVisibility = () => {
    hudEl?.classList.toggle('is-hidden', !hudVisible);
  };
  applyHudVisibility();

  const toggleVisible = (forceVisible?: boolean): boolean => {
    hudVisible = typeof forceVisible === 'boolean' ? forceVisible : !hudVisible;
    applyHudVisibility();
    return hudVisible;
  };

  const syncCameraButtons = (activeName: string, autoCamOn: boolean) => {
    for (const btn of camButtons) {
      btn.classList.toggle('active', !autoCamOn && btn.dataset.cam === activeName);
    }
  };

  const syncOrbit = (enabled: boolean) => {
    if (!orbitBtn) return;
    orbitBtn.textContent = enabled ? 'Orbit: ON' : 'Orbit: OFF';
    orbitBtn.classList.toggle('active', enabled);
  };

  const syncEpisode = (episode: EpisodeId) => {
    const isEp08 = episode === 'ep08';
    if (episodeBtn) {
      episodeBtn.textContent = isEp08 ? 'EP.08 Cafe' : 'EP.07 Mech';
      episodeBtn.classList.toggle('active', isEp08);
    }
    if (hudBrandTitleEl) {
      hudBrandTitleEl.textContent = isEp08 ? 'RANDOM.JO // EP.08' : 'RANDOM.JO // EP.07';
    }
  };

  const syncAutoCam = (enabled: boolean, activeCamera: string) => {
    if (autoCamBtn) {
      autoCamBtn.textContent = enabled ? 'Auto-Cam: ON' : 'Auto-Cam';
      autoCamBtn.classList.toggle('active', enabled);
    }
    syncCameraButtons(activeCamera, enabled);
  };

  const syncAct = (actLabel: string, actIndex: number) => {
    if (!actBtn) return;
    const isSceneLabel = actLabel.toUpperCase().startsWith('SCENE');
    if (isSceneLabel) {
      actBtn.textContent = `Scene ${actIndex + 1} · Next`;
    } else {
      const roman = ACT_ROMAN[actIndex] ?? String(actIndex + 1);
      actBtn.textContent = `Act ${roman} · Next`;
    }
    actBtn.title = actLabel;
  };

  const syncLedMode = (episode: EpisodeId, mode: LedVisualMode) => {
    if (!videoBtn) return;
    const is3DCoaster = mode === 'coaster-3d';
    const isHybridCoaster = mode === 'coaster-hybrid';
    const isCoaster = is3DCoaster || isHybridCoaster;
    const isActiveVideo = episode === 'ep07' && mode === 'video';
    videoBtn.textContent = is3DCoaster
      ? 'LED: 3D Coaster'
      : isHybridCoaster
        ? 'LED: 2D Hybrid'
        : isActiveVideo
          ? 'LED: Video'
          : 'LED: Plate';
    videoBtn.classList.toggle('active', isCoaster || isActiveVideo);
    videoBtn.classList.toggle('coaster-active', isCoaster);
  };

  const syncWave = (mode: CrowdWaveMode) => {
    if (!waveBtn) return;
    waveBtn.textContent = `Wave: ${WAVE_LABELS[mode] ?? mode}`;
    waveBtn.classList.toggle('active', mode !== 'auto');
  };

  const syncPlay = (isPlaying: boolean) => {
    if (!playBtn) return;
    playBtn.textContent = isPlaying ? 'Pause Mix' : 'Play Mix';
    playBtn.classList.toggle('active', isPlaying);
  };

  const syncSky = (mode: SkyMode) => {
    if (!skyBtn) return;
    skyBtn.textContent = mode === 'sunset' ? 'Sky: Sunset' : 'Sky: Night';
    skyBtn.classList.toggle('active', mode === 'sunset');
  };

  const syncOutfit = (outfit: DjOutfit) => {
    if (!outfitBtn) return;
    outfitBtn.textContent = outfit === 'frost' ? 'DJ: Frost White' : 'DJ: Obsidian';
    outfitBtn.classList.toggle('active', outfit === 'frost');
  };

  const updateMeters = (audio: AudioFrameState) => {
    if (!hudVisible) return;
    if (meterKickEl) meterKickEl.style.width = `${Math.round(audio.kick * 100)}%`;
    if (meterMidEl) meterMidEl.style.width = `${Math.round(audio.mid * 100)}%`;
    if (meterHighEl) meterHighEl.style.width = `${Math.round(audio.high * 100)}%`;
  };

  const updateStats = (fps: number, drawCalls: number, triangles: number) => {
    if (!hudStatsEl || !hudVisible) return;
    hudStatsEl.textContent = `${fps} FPS · ${drawCalls} DC · ${Math.round(triangles / 1000)}k tris`;
  };

  // --- Wire HUD Buttons ---
  for (const btn of camButtons) {
    btn.addEventListener('click', () => {
      const targetName = btn.dataset.cam;
      if (targetName) actions.onSelectCamera(targetName);
    });
  }

  orbitBtn?.addEventListener('click', () => actions.onToggleOrbit());
  episodeBtn?.addEventListener('click', () => actions.onToggleEpisode());
  autoCamBtn?.addEventListener('click', () => actions.onToggleAutoCam());
  actBtn?.addEventListener('click', () => actions.onTriggerNextAct());
  videoBtn?.addEventListener('click', () => actions.onCycleLedMode());
  waveBtn?.addEventListener('click', () => actions.onCycleCrowdWave());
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

  outfitBtn?.addEventListener('click', () => actions.onToggleOutfit());
  skyBtn?.addEventListener('click', () => actions.onToggleSky());
  fireworksBtn?.addEventListener('click', () => actions.onTriggerFireworks());
  sparksBtn?.addEventListener('click', () => actions.onTriggerSparks());

  // --- Drag-and-Drop MP3/WAV onto Stage ---
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    dropOverlay?.classList.add('visible');
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay?.classList.remove('visible');
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay?.classList.remove('visible');
    const file = e.dataTransfer?.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/i.test(file.name))) {
      await actions.onLoadAudioFile(file);
    }
  });

  // --- Keyboard Shortcuts ---
  // E Episode, A Auto-Cam, C Next Act, V LED Mode, W Wave, Space Play, T Sky, O Outfit, F Fireworks, P Sparks, 1-8 Cams, R Reset, H HUD
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const key = e.key.toLowerCase();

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
    syncCameraButtons,
    syncOrbit,
    syncEpisode,
    syncAutoCam,
    syncAct,
    syncLedMode,
    syncWave,
    syncPlay,
    syncSky,
    syncOutfit,
    updateMeters,
    updateStats
  };
}
