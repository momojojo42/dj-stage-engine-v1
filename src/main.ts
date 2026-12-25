import './ui/hud.css';
import { StageEngine } from './core/Engine';
import { getLazyObjectUrl } from './services/assetVault';
import {
  createStageSyncBus,
  navigateToRoute,
  parseRouteFromLocation
} from './services/stageSyncBus';
import type { StageRecorderController } from './services/stageRecorder';
import type { RecordingAspectId } from './types/stage';
import type { AdminSectionId, AppViewMode, StageSyncMessage } from './types/studio';
import type { AdminStudioController } from './ui/admin/types';
import { createQuickSetupCard } from './ui/QuickSetupCard';

const stageShellElRaw = document.getElementById('stage-shell');
const stageRootElRaw = document.getElementById('stage-root');
const adminRootElRaw = document.getElementById('admin-root');
const toastRootElRaw = document.getElementById('studio-toast-root');

if (!stageShellElRaw || !stageRootElRaw || !adminRootElRaw || !toastRootElRaw) {
  throw new Error('Missing required application shell containers in index.html');
}

const stageShellEl: HTMLElement = stageShellElRaw;
const stageRootEl: HTMLElement = stageRootElRaw;
const adminRootEl: HTMLElement = adminRootElRaw;
const toastRootEl: HTMLElement = toastRootElRaw;

const syncBus = createStageSyncBus();
const initialRoute = parseRouteFromLocation();

let activeView: AppViewMode = initialRoute.view;
let activeSection: AdminSectionId = initialRoute.section;
let isCleanStage = initialRoute.clean;

let quickRecorder: StageRecorderController | null = null;

function showQuickStageToast(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
  const el = document.createElement('div');
  el.className = `studio-toast studio-toast-${tone}`;
  el.textContent = message;
  toastRootEl.appendChild(el);
  window.setTimeout(() => el.remove(), 3400);
}

const engineInstance = new StageEngine(stageRootEl, {
  initialHudVisible: initialRoute.view === 'stage' && !initialRoute.clean,
  isStageViewActive: () => activeView === 'stage',
  onNavigateAdmin: (section = 'overview') => {
    switchRoute('admin', section, true);
  },
  onToggleQuickRecord: (aspect: RecordingAspectId, onStatus) => {
    void (async () => {
      if (!quickRecorder) {
        const { createStageRecorder } = await import('./services/stageRecorder');
        quickRecorder = createStageRecorder();
      }
      if (quickRecorder.isRecording) {
        quickRecorder.stop();
        return;
      }
      quickRecorder.start({
        sourceCanvas: engine.getCanvasElement(),
        audioStream: engine.getRecordingAudioStream(),
        aspect,
        stageName: engine.getStats().stageName,
        autoDirector: engine.getStats().autoCam,
        onBeforeStart: (width, height, fovMultiplier) => {
          engine.setRecordingResolutionOverride(width, height, fovMultiplier);
        },
        onAfterStop: () => {
          engine.clearRecordingResolutionOverride();
        },
        onTick: (st) => {
          onStatus(st.isRecording, st.elapsedSec, st.formatLabel);
        },
        onCompleted: (filename, sizeBytes, formatLabel) => {
          showQuickStageToast(
            `Saved 1080p60 ${formatLabel} "${filename}" (${(sizeBytes / (1024 * 1024)).toFixed(1)} MB)`,
            'success'
          );
        },
        onError: (msg) => {
          showQuickStageToast(msg, 'error');
        }
      });
    })();
  }
});

const engine = engineInstance.api;

const quickSetupRootEl = document.getElementById('quick-setup-root');
const topSetupBtn = document.getElementById('stage-top-setup-btn');
const quickSetup = quickSetupRootEl
  ? createQuickSetupCard({
      containerEl: quickSetupRootEl,
      engine,
      syncBus,
      isCleanStage: initialRoute.clean,
      onNotify: showQuickStageToast
    })
  : null;
topSetupBtn?.addEventListener('click', () => quickSetup?.toggle());

// Lazy-load Admin Studio + Firebase SDK + studio.css ONLY when /admin is visited
let adminStudio: AdminStudioController | null = null;
let adminStudioPromise: Promise<AdminStudioController> | null = null;

function ensureAdminStudio(): Promise<AdminStudioController> {
  if (adminStudio) return Promise.resolve(adminStudio);
  if (!adminStudioPromise) {
    adminStudioPromise = import('./ui/admin/AdminStudio').then(({ createAdminStudio }) => {
      adminStudio = createAdminStudio({
        rootEl: adminRootEl,
        toastRootEl,
        engine,
        syncBus,
        onNavigateStage: (clean = false) => {
          isCleanStage = clean;
          const nextUrl = clean ? '/stage?clean=1' : '/stage';
          window.history.pushState({ view: 'stage', section: 'overview' }, '', nextUrl);
          applyViewState('stage', 'overview', clean);
        },
        onNavigateSection: (section) => {
          activeSection = section;
          navigateToRoute('admin', section);
        },
        onMountLiveMonitor: (slotEl) => {
          if (activeView === 'admin' && slotEl) {
            engine.mountToContainer(slotEl);
          } else {
            engine.mountToContainer(stageRootEl);
          }
        }
      });
      return adminStudio;
    });
  }
  return adminStudioPromise;
}

function broadcastCurrentSnapshot(): void {
  const s = engine.getStats();
  syncBus.post({
    type: 'STATE_SNAPSHOT',
    state: {
      stageName: s.stageName,
      signagePrimaryColor: s.signagePrimaryColor,
      signageSecondaryColor: s.signageSecondaryColor,
      boothFinish: s.boothFinish,
      episode: s.episode,
      skyMode: s.skyMode,
      ledMode: s.ledMode,
      djOutfit: s.djOutfit,
      avatarStyle: s.avatarStyle,
      customStageTransform: s.customStageTransform,
      crowdWave: s.crowdWave,
      activeCamera: s.activeCamera,
      autoCam: s.autoCam,
      orbitEnabled: s.orbitEnabled,
      audioPlaying: s.audioPlaying,
      audioMode: s.audioMode,
      audioBpm: s.audioBpm,
      performanceTier: s.performanceTier,
      activeAct: s.activeAct,
      activeActIndex: s.activeActIndex,
      fps: s.fps,
      drawCalls: s.drawCalls,
      triangles: s.triangles,
      crowdCount: s.crowdCount
    }
  });
}

function applyViewState(view: AppViewMode, section: AdminSectionId, clean: boolean): void {
  activeView = view;
  activeSection = section;
  isCleanStage = clean;

  if (view === 'admin') {
    stageShellEl.classList.add('is-hidden');
    engine.toggleHud(false);
    if (adminStudio) {
      adminStudio.setActive(true, section);
    } else {
      adminRootEl.classList.remove('is-hidden');
      if (!adminRootEl.hasChildNodes()) {
        adminRootEl.innerHTML = '<div class="studio-lazy-loader">Loading Admin Studio...</div>';
      }
      void ensureAdminStudio()
        .then((studio) => {
          if (activeView === 'admin') {
            studio.setActive(true, activeSection);
          }
        })
        .catch((err) => {
          console.error('[Studio] Failed to load Admin Studio chunk:', err);
          adminRootEl.textContent = 'Unable to load Admin Studio. Please refresh the page.';
        });
    }
  } else {
    if (adminStudio) {
      adminStudio.setActive(false);
    } else {
      adminRootEl!.classList.add('is-hidden');
    }
    stageShellEl!.classList.remove('is-hidden');
    engine.mountToContainer(stageRootEl!);
    engine.toggleHud(!clean);
  }
}

function switchRoute(
  view: AppViewMode,
  section: AdminSectionId = 'overview',
  pushHistory = true
): void {
  if (pushHistory) {
    navigateToRoute(view, section);
  }
  applyViewState(view, section, view === 'stage' ? isCleanStage : false);
}

// --- Cross-Tab BroadcastChannel Live Sync ---
syncBus.subscribe((msg: StageSyncMessage) => {
  switch (msg.type) {
    case 'REQUEST_STATE':
      broadcastCurrentSnapshot();
      break;
    case 'STATE_SNAPSHOT':
      engine.setStageName(msg.state.stageName);
      engine.setSignageColors(msg.state.signagePrimaryColor, msg.state.signageSecondaryColor);
      engine.setBoothFinish(msg.state.boothFinish);
      engine.setEpisode(msg.state.episode);
      engine.setSkyMode(msg.state.skyMode);
      engine.setLedMode(msg.state.ledMode);
      engine.setDjOutfit(msg.state.djOutfit);
      engine.setAvatarStyle(msg.state.avatarStyle);
      engine.setCustomStageTransform(msg.state.customStageTransform);
      engine.setCrowdWaveMode(msg.state.crowdWave);
      engine.setCamera(msg.state.activeCamera, false);
      engine.setAutoCam(msg.state.autoCam);
      engine.setOrbitEnabled(msg.state.orbitEnabled);
      engine.setManualBpm(msg.state.audioBpm);
      engine.setPerformanceTier(msg.state.performanceTier);
      break;
    case 'SET_STAGE_NAME':
      engine.setStageName(msg.stageName);
      break;
    case 'SET_SIGNAGE_COLORS':
      engine.setSignageColors(msg.primaryColor, msg.secondaryColor);
      break;
    case 'SET_EPISODE':
      engine.setEpisode(msg.episode);
      break;
    case 'SET_SKY':
      engine.setSkyMode(msg.skyMode);
      break;
    case 'SET_LED_MODE':
      engine.setLedMode(msg.ledMode);
      break;
    case 'SET_OUTFIT':
      engine.setDjOutfit(msg.djOutfit);
      break;
    case 'SET_CROWD_WAVE':
      engine.setCrowdWaveMode(msg.crowdWave);
      break;
    case 'SET_CAMERA':
      engine.setCamera(msg.cameraName, false);
      break;
    case 'SET_AUTO_CAM':
      engine.setAutoCam(msg.enabled);
      break;
    case 'SET_ORBIT':
      engine.setOrbitEnabled(msg.enabled);
      break;
    case 'TRIGGER_NEXT_ACT':
      engine.triggerNextAct();
      break;
    case 'TRIGGER_FIREWORKS':
      engine.triggerFireworks(5);
      break;
    case 'TRIGGER_SPARKS':
      engine.triggerSparks(3.2);
      break;
    case 'TOGGLE_PLAY':
      void engine.togglePlay();
      break;
    case 'SET_AUDIO_REACTIVITY':
      engine.setAudioReactivity(msg.patch);
      break;
    case 'SET_MANUAL_BPM':
      engine.setManualBpm(msg.bpm);
      break;
    case 'SET_PERFORMANCE_TIER':
      engine.setPerformanceTier(msg.tier);
      break;
    case 'TRIGGER_SHOW_MACRO':
      engine.triggerShowMacro(msg.macroId);
      break;
    case 'SET_BOOTH_FINISH':
      engine.setBoothFinish(msg.finish);
      break;
    case 'SET_BOOTH_LOGO':
      void engine.setBoothLogoImage(msg.dataUrl, msg.label).catch(() => {});
      break;
    case 'CLEAR_BOOTH_LOGO':
      engine.clearBoothLogoImage();
      break;
    case 'SET_PERFORMER_MODE':
      engine.setPerformerMode(msg.mode);
      break;
    case 'SET_TRACK_ID':
      engine.setTrackIdOverlay(msg.patch);
      break;
    case 'SET_AVATAR_STYLE':
      engine.setAvatarStyle(msg.style);
      break;
    case 'RESET_AVATAR_STYLE':
      engine.resetAvatarStyle();
      break;
    case 'SET_CUSTOM_STAGE_TRANSFORM':
      engine.setCustomStageTransform(msg.transform);
      break;
    case 'CLEAR_CUSTOM_AVATAR':
      engine.clearCustomAvatar();
      break;
    case 'CLEAR_CUSTOM_STAGE':
      engine.clearCustomStageModel();
      break;
    case 'CLEAR_CUSTOM_LED':
      engine.clearCustomLedMedia();
      break;
    case 'CLEAR_CUSTOM_SKYBOX':
      engine.clearCustomSkybox();
      break;
    case 'LOAD_ASSET_RECORD': {
      void (async () => {
        try {
          const { asset } = msg;
          const url =
            asset.sourceKind === 'local-vault'
              ? await getLazyObjectUrl(asset.vaultKey)
              : asset.externalUrl;
          if (!url) return;
          if (asset.kind === 'avatar-glb') {
            await engine.loadCustomAvatar(url, asset.label);
          } else if (asset.kind === 'stage-glb') {
            await engine.loadCustomStageModel(url, asset.label);
          } else if (asset.kind === 'scene-video') {
            await engine.setCustomLedMedia(url, 'video', asset.label);
          } else if (asset.kind === 'scene-image') {
            await engine.setCustomLedMedia(url, 'image', asset.label);
          } else if (asset.kind === 'skybox') {
            const isHdr =
              asset.label.toLowerCase().endsWith('.hdr') ||
              asset.externalUrl.toLowerCase().endsWith('.hdr');
            await engine.setCustomSkybox(url, isHdr, asset.label);
          }
        } catch (err) {
          console.error('[StageSync] Failed to apply synced custom asset:', err);
        }
      })();
      break;
    }
    case 'APPLY_PRESET':
      engine.setStageName(msg.preset.stageName);
      engine.setSignageColors(msg.preset.signagePrimaryColor, msg.preset.signageSecondaryColor);
      engine.setEpisode(msg.preset.episode);
      engine.setSkyMode(msg.preset.skyMode);
      engine.setLedMode(msg.preset.ledMode);
      engine.setDjOutfit(msg.preset.djOutfit);
      engine.setCrowdWaveMode(msg.preset.crowdWave);
      engine.setCamera(msg.preset.activeCamera, false);
      engine.setAutoCam(msg.preset.autoCam);
      break;
  }
});

// Browser Back/Forward support
window.addEventListener('popstate', () => {
  const next = parseRouteFromLocation();
  applyViewState(next.view, next.section, next.clean);
});

// Apply initial route state and ask any already-open tab for current live stage state
applyViewState(initialRoute.view, initialRoute.section, initialRoute.clean);
syncBus.post({ type: 'REQUEST_STATE' });
