import '../studio.css';
import type { User } from 'firebase/auth';
import { BUILTIN_PROGRESS_ENTRIES } from '../../data/progressHistory';
import { deleteBlobFromVault, getVaultStats, type VaultStats } from '../../services/assetVault';
import {
  firebaseProjectId,
  signInWithGoogle,
  signOutDj,
  subscribeAuthState,
  subscribeConnectionStatus,
  type ConnectionStatus
} from '../../services/firebaseClient';
import { buildScenePackFromStats, downloadScenePackJson } from '../../services/scenePackService';
import {
  createAssetManifest,
  createProgressLog,
  deleteAssetManifest,
  deleteProgressLog,
  deleteStagePreset,
  ensureDjProfile,
  listAssetManifests,
  listStagePresets,
  listUserProgressLogs,
  saveStagePreset,
  updateProgressLogStatus
} from '../../services/stageRepository';
import type {
  AudioFrameState,
  AudioInputDeviceOption,
  AudioInputMode,
  BoothFinishId,
  CrowdWaveMode,
  CustomStagePlacementMode,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  PerformanceTier,
  PerformerMode,
  RecordingAspectId,
  SkyMode,
  StageEngineStats,
  WebcamFrameStyle
} from '../../types/stage';
import type {
  AdminSectionId,
  AssetKind,
  AssetManifestRecord,
  MilestoneStatus,
  ProgressLogRecord,
  StagePresetRecord
} from '../../types/studio';
import { copyToClipboard } from '../../utils/domUtils';
import {
  renderAccountBoxHtml,
  renderAdminShellHtml,
  renderLiveIdentityHtml,
  renderSidebarNavHtml,
  showStudioToast
} from './adminChrome';
import {
  activateAssetOnStage,
  loadVaultAudioToStage,
  uploadAssetToVault
} from './assetActions';
import { ADMIN_SECTIONS, AVATAR_LOOK_PRESETS, STATUS_LABELS, STATUS_NEXT } from './constants';
import { createRecordingAndMidiController } from './recordingActions';
import { bindAdminSectionHandlers } from './sectionBindings';
import { createStageSyncActions } from './stageSyncActions';
import {
  cacheAudioMeterDom,
  updateCachedAudioMeters,
  type CachedAudioMeterDom
} from './studioMeters';
import type { AdminStudioController, AdminStudioOptions, AdminViewContext } from './types';
import { renderAssetsView } from './views/assetsView';
import { renderAudioView } from './views/audioView';
import { renderAvatarView } from './views/avatarView';
import { renderOverviewView } from './views/overviewView';
import { renderProgressView } from './views/progressView';
import { renderRecordingView } from './views/recordingView';
import { renderStageModelsView } from './views/stageModelsView';

export type { AdminStudioController, AdminStudioOptions } from './types';

const VIEW_RENDERERS: Record<AdminSectionId, (ctx: AdminViewContext) => string> = {
  overview: renderOverviewView,
  progress: renderProgressView,
  assets: renderAssetsView,
  avatar: renderAvatarView,
  'stage-models': renderStageModelsView,
  audio: renderAudioView,
  recording: renderRecordingView
};

const STATE_DIFF_KEY = (s: StageEngineStats): string =>
  `${s.episode}|${s.skyMode}|${s.ledMode}|${s.djOutfit}|${s.boothFinish}|${s.crowdWave}|${s.audioPlaying}|${s.audioMode}|${s.audioLiveActive}|${s.audioSourceName}|${s.performanceTier}|${s.stageName}|${s.customBoothLogoLabel}|${s.performerMode}|${s.webcamPip.active}|${s.webcamPip.frameStyle}|${s.webcamPip.chromaKeyEnabled}|${s.webcamPip.mirror}|${s.trackIdOverlay.visible}|${s.activeCamera}|${s.autoCam}|${s.orbitEnabled}|${s.customAvatarLabel}|${s.customStageLabel}|${s.customLedMediaLabel}|${s.customSkyboxLabel}|${s.customStageTransform.placementMode}|${s.customStageTransform.reflectInFloor}`;

export function createAdminStudio(options: AdminStudioOptions): AdminStudioController {
  const {
    rootEl,
    toastRootEl,
    engine,
    syncBus,
    onNavigateStage,
    onNavigateSection,
    onMountLiveMonitor
  } = options;

  let isActive = false;
  let currentSection: AdminSectionId = 'overview';
  let currentUser: User | null = null;
  let authReady = false;
  let connectionStatus: ConnectionStatus = 'checking';
  let stats: StageEngineStats = engine.getStats();

  let presets: StagePresetRecord[] = [];
  let assets: AssetManifestRecord[] = [];
  let userLogs: ProgressLogRecord[] = [];
  let vaultStats: VaultStats = { count: 0, totalBytes: 0 };
  let activePresetName = 'Live Session';

  let progressFilter: 'all' | MilestoneStatus = 'all';
  let progressSearch = '';
  let progressComposerOpen = false;
  let assetKindFilter: 'all' | AssetKind = 'all';
  let isBusy = false;

  let audioInputDevices: AudioInputDeviceOption[] = [];
  let selectedAudioDeviceId = '';
  let cachedMeterDom: CachedAudioMeterDom | null = null;

  rootEl.innerHTML = renderAdminShellHtml();

  const navListEl = rootEl.querySelector<HTMLElement>('#studio-nav-list')!;
  const accountBoxEl = rootEl.querySelector<HTMLElement>('#studio-account-box')!;
  const crumbTitleEl = rootEl.querySelector<HTMLElement>('#studio-crumb-title')!;
  const liveIdentityEl = rootEl.querySelector<HTMLElement>('#studio-live-identity')!;
  const errorBannerEl = rootEl.querySelector<HTMLElement>('#studio-error-banner')!;
  const sectionTitleEl = rootEl.querySelector<HTMLElement>('#studio-section-title')!;
  const sectionSubtitleEl = rootEl.querySelector<HTMLElement>('#studio-section-subtitle')!;
  const monitorDockEl = rootEl.querySelector<HTMLElement>('#studio-monitor-dock')!;
  const liveMonitorSlotEl = rootEl.querySelector<HTMLElement>('#admin-live-monitor')!;
  const framingGuideEl = rootEl.querySelector<HTMLElement>('#studio-framing-guide')!;
  const framingGuideBoxEl = rootEl.querySelector<HTMLElement>('#studio-framing-guide-box')!;
  const framingGuideLabelEl = rootEl.querySelector<HTMLElement>('#studio-framing-guide-label')!;
  const monitorReadoutEl = rootEl.querySelector<HTMLElement>('#studio-monitor-readout')!;
  const monitorPlayBtn = rootEl.querySelector<HTMLButtonElement>('#monitor-play-btn')!;
  const contentEl = rootEl.querySelector<HTMLElement>('#studio-content')!;

  const notifyToast = (message: string, tone: 'info' | 'success' | 'error' = 'info') =>
    showStudioToast(toastRootEl, message, tone);

  const assetDeps = { engine, syncBus, notifyToast };
  const getCleanObsUrl = (): string => `${window.location.origin}/stage?clean=1`;

  const setErrorBanner = (message: string) => {
    errorBannerEl.classList.toggle('is-hidden', !message);
    errorBannerEl.textContent = message;
  };

  const copyWithToast = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    notifyToast(
      ok ? `${label} copied to clipboard` : `Unable to copy ${label}`,
      ok ? 'success' : 'error'
    );
  };

  const stageActions = createStageSyncActions({
    engine,
    syncBus,
    getCurrentUser: () => currentUser,
    onActivePresetChange: (name) => {
      activePresetName = name;
    },
    onSyncUiAfterCamera: () => {
      renderLiveChrome();
      if (currentSection === 'recording' || currentSection === 'avatar' || currentSection === 'overview') {
        renderSectionContent();
      }
    },
    onSyncUiAfterPreset: () => {
      renderLiveChrome();
      renderSectionContent();
    },
    notifyToast
  });

  const recController = createRecordingAndMidiController({
    engine,
    syncBus,
    contentEl,
    framingGuideEl,
    framingGuideBoxEl,
    framingGuideLabelEl,
    isRecordingSectionActive: () => isActive && currentSection === 'recording',
    onApplyAutoCam: (enabled) => stageActions.applyAutoCam(enabled),
    onRequestRender: () => {
      if (isActive) renderSectionContent();
    },
    notifyToast
  });

  const refreshAudioDevices = async (silent = false) => {
    audioInputDevices = await engine.listAudioInputDevices();
    if (!selectedAudioDeviceId && audioInputDevices.length > 0) {
      selectedAudioDeviceId = audioInputDevices[0].deviceId;
    }
    if (!silent) {
      notifyToast(
        audioInputDevices.length > 0
          ? `Found ${audioInputDevices.length} audio input device(s)`
          : 'No labeled audio inputs yet — click Start Mic to grant permission',
        'info'
      );
    }
    if (isActive && currentSection === 'audio') renderSectionContent();
  };

  const refreshCloudData = async () => {
    try {
      setErrorBanner('');
      const [loadedPresets, loadedAssets, loadedLogs, loadedVault] = await Promise.all([
        listStagePresets(currentUser),
        listAssetManifests(currentUser),
        listUserProgressLogs(currentUser),
        getVaultStats()
      ]);
      presets = loadedPresets;
      assets = loadedAssets;
      userLogs = loadedLogs;
      vaultStats = loadedVault;
      if (isActive) {
        renderSidebarNav();
        renderSectionContent();
      }
    } catch (err) {
      setErrorBanner(
        `Firestore sync notice: ${err instanceof Error ? err.message : 'Unable to sync studio data.'}`
      );
    }
  };

  const renderSidebarNav = () => {
    navListEl.innerHTML = renderSidebarNavHtml(
      currentSection,
      BUILTIN_PROGRESS_ENTRIES.length + userLogs.length,
      assets.length
    );
  };

  const renderAccountBox = () => {
    accountBoxEl.innerHTML = renderAccountBoxHtml(authReady, currentUser, connectionStatus);
  };

  const renderLiveChrome = () => {
    const meta = ADMIN_SECTIONS.find((s) => s.id === currentSection) ?? ADMIN_SECTIONS[0];
    crumbTitleEl.textContent = meta.label;
    sectionTitleEl.textContent = meta.label;
    sectionSubtitleEl.textContent = meta.subtitle;
    liveIdentityEl.innerHTML = renderLiveIdentityHtml(stats, activePresetName);
    monitorReadoutEl.textContent = `LIVE MONITOR · ${stats.activeCamera}${stats.autoCam ? ' (Auto-Cam)' : ''} · ${stats.audioPlaying ? 'Audio Playing' : 'Audio Paused'} · ${syncBus.isSupported ? 'Dual-Tab Sync Ready' : 'Single-Tab Sync'}`;
    monitorPlayBtn.textContent = stats.audioPlaying ? 'Pause Mix' : 'Play Mix';
    monitorPlayBtn.classList.toggle('is-active', stats.audioPlaying);

    const showMonitor =
      currentSection === 'overview' ||
      currentSection === 'avatar' ||
      currentSection === 'stage-models' ||
      currentSection === 'recording';
    monitorDockEl.classList.toggle('is-hidden', !showMonitor);
    recController.syncFramingGuideOverlay();
  };

  const runVaultUpload = async (file: File, requestedKind: string, autoActivate: boolean) => {
    if (isBusy) return;
    isBusy = true;
    try {
      const result = await uploadAssetToVault({
        file,
        requestedKind,
        user: currentUser,
        autoActivate,
        deps: assetDeps
      });
      if (result) {
        assets = [result.record, ...assets];
        vaultStats = result.vaultStats;
        renderSidebarNav();
        renderSectionContent();
      }
    } finally {
      isBusy = false;
    }
  };

  const buildViewContext = (): AdminViewContext => ({
    stats,
    currentUser,
    presets,
    assets,
    userLogs,
    vaultStats,
    progressFilter,
    progressSearch,
    progressComposerOpen,
    assetKindFilter,
    audioInputDevices,
    selectedAudioDeviceId,
    recordingAspect: recController.aspect,
    recordingAutoDirector: recController.autoDirector,
    showFramingGuide: recController.showFramingGuide,
    recordingStatus: recController.recordingStatus,
    midiState: recController.midiState,
    firebaseProjectId,
    cleanObsUrl: getCleanObsUrl()
  });

  const renderSectionContent = () => {
    renderLiveChrome();
    contentEl.innerHTML = VIEW_RENDERERS[currentSection](buildViewContext());
    cachedMeterDom = currentSection === 'audio' ? cacheAudioMeterDom(contentEl) : null;

    bindAdminSectionHandlers(contentEl, {
      onApplyStageName: stageActions.applyStageName,
      onApplySignageColors: stageActions.applySignageColors,
      onUploadBoothLogo: async (file) => {
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read image file'));
            reader.readAsDataURL(file);
          });
          await engine.setBoothLogoImage(dataUrl, file.name);
          syncBus.post({ type: 'SET_BOOTH_LOGO', dataUrl, label: file.name });
          notifyToast(`Loaded front booth logo "${file.name}"`, 'success');
          renderSectionContent();
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Unable to load booth logo', 'error');
        }
      },
      onSavePreset: async (name) => {
        try {
          const latest = engine.getStats();
          const saved = await saveStagePreset(currentUser, {
            name,
            stageName: latest.stageName,
            episode: latest.episode,
            skyMode: latest.skyMode,
            ledMode: latest.ledMode,
            djOutfit: latest.djOutfit,
            crowdWave: latest.crowdWave,
            activeCamera: latest.activeCamera,
            autoCam: latest.autoCam,
            signagePrimaryColor: latest.signagePrimaryColor,
            signageSecondaryColor: latest.signageSecondaryColor,
            notes: ''
          });
          presets = [saved, ...presets];
          activePresetName = saved.name;
          notifyToast(`Saved preset "${saved.name}"`, 'success');
          renderSectionContent();
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Failed to save preset', 'error');
        }
      },
      onProgressSearchChange: (value, cursor) => {
        progressSearch = value;
        renderSectionContent();
        const refocused = contentEl.querySelector<HTMLInputElement>('#progress-search-input');
        if (refocused) {
          refocused.focus();
          refocused.setSelectionRange(cursor, cursor);
        }
      },
      onToggleProgressComposer: () => {
        progressComposerOpen = !progressComposerOpen;
        renderSectionContent();
      },
      onSubmitProgressLog: async (entry) => {
        try {
          const created = await createProgressLog(currentUser, entry);
          userLogs = [created, ...userLogs];
          progressComposerOpen = false;
          notifyToast(`Logged milestone "${created.gateCode}"`, 'success');
          renderSidebarNav();
          renderSectionContent();
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Failed to log milestone', 'error');
        }
      },
      onVaultUpload: (file, requestedKind) => runVaultUpload(file, requestedKind, false),
      onRegisterExternalAsset: async ({ label, kind, externalUrl }) => {
        try {
          const record = await createAssetManifest(currentUser, {
            label,
            kind,
            sourceKind: 'external-url',
            vaultKey: '',
            externalUrl,
            mimeType: 'application/octet-stream',
            fileSizeBytes: 0
          });
          assets = [record, ...assets];
          notifyToast(`Registered external asset "${record.label}"`, 'success');
          renderSidebarNav();
          renderSectionContent();
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Invalid external URL', 'error');
        }
      },
      onToggleAudioPlay: async () => {
        await engine.togglePlay();
        syncBus.post({ type: 'TOGGLE_PLAY' });
        renderSectionContent();
      },
      onLoadLocalAudioFile: async (file) => {
        await engine.loadAudioFile(file);
        notifyToast(`Loaded "${file.name}"`, 'success');
        renderSectionContent();
      },
      onAudioDeviceSelect: (deviceId) => {
        selectedAudioDeviceId = deviceId;
      },
      onRefreshAudioDevices: () => refreshAudioDevices(false),
      onStartLiveAudio: async (kind) => {
        try {
          const ok = await engine.startLiveAudioInput(kind, selectedAudioDeviceId || undefined);
          if (ok) {
            await refreshAudioDevices(true);
            notifyToast(
              kind === 'system' ? 'Live System / Tab audio connected' : 'Live Mic / USB Line-In connected',
              'success'
            );
            renderSectionContent();
          }
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Unable to start live audio capture', 'error');
        }
      },
      onStopLiveAudio: () => {
        engine.stopLiveAudioInput();
        notifyToast('Stopped live audio feed', 'info');
        renderSectionContent();
      },
      onSeekAudio: (sec) => engine.seekAudio(sec),
      onAudioReactivityPatch: (patch) => {
        engine.setAudioReactivity(patch);
        syncBus.post({ type: 'SET_AUDIO_REACTIVITY', patch });
      },
      onResetAudioReactivity: () => {
        const next = engine.resetAudioReactivity();
        syncBus.post({ type: 'SET_AUDIO_REACTIVITY', patch: next });
        notifyToast('Reset 5-band audio gains to default', 'info');
        renderSectionContent();
      },
      onTapBpm: () => {
        const bpm = engine.tapBpm();
        syncBus.post({ type: 'SET_MANUAL_BPM', bpm });
        const readout = contentEl.querySelector<HTMLElement>('#audio-bpm-readout');
        if (readout) readout.textContent = `${bpm.toFixed(1)} BPM`;
      },
      onAdjustBpm: (delta) => {
        const bpm = engine.setManualBpm(engine.getStats().audioBpm + delta);
        syncBus.post({ type: 'SET_MANUAL_BPM', bpm });
        const readout = contentEl.querySelector<HTMLElement>('#audio-bpm-readout');
        if (readout) readout.textContent = `${bpm.toFixed(1)} BPM`;
      },
      onNudgePhase: (deltaRad) => engine.nudgeBeatPhase(deltaRad),
      onAvatarStylePatch: stageActions.applyAvatarStyle,
      onWebcamConfigPatch: (patch) => {
        engine.setWebcamPipConfig(patch);
      },
      onDirectUploadAndActivate: (file, kind) => runVaultUpload(file, kind, true),
      onCustomStageTransformPatch: stageActions.applyCustomStageTransform,
      onImportScenePackFile: stageActions.importScenePackFile,
      onToggleAutoCam: () => stageActions.applyAutoCam(!stats.autoCam),
      onToggleOrbit: () => stageActions.applyOrbit(!stats.orbitEnabled),
      onCopyObsUrl: () => void copyWithToast(getCleanObsUrl(), 'Clean OBS Stage URL'),
      onToggleRecording: () => recController.toggleRecording(),
      onToggleRecordingAutoDirector: () => recController.toggleAutoDirector(),
      onToggleFramingGuide: () => recController.toggleFramingGuide(),
      onTrackIdPatch: (patch) => {
        engine.setTrackIdOverlay(patch);
        syncBus.post({ type: 'SET_TRACK_ID', patch });
      },
      onToggleMidiConnection: () => recController.toggleMidiConnection(),
      onResetMidiMappings: () => recController.resetMidiMappings(),
      notifyToast
    });
  };

  // --- Delegated Click Handler ---
  const handleRootClick = async (event: Event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('button');
    if (!target) return;

    switch (target.id) {
      case 'studio-open-stage-btn':
        onNavigateStage(false);
        return;
      case 'monitor-clean-stage-btn':
        onNavigateStage(true);
        return;
      case 'studio-copy-obs-btn':
        void copyWithToast(getCleanObsUrl(), 'Clean OBS Stage URL');
        return;
      case 'monitor-play-btn':
        await engine.togglePlay();
        syncBus.post({ type: 'TOGGLE_PLAY' });
        return;
      case 'monitor-fireworks-btn':
        engine.triggerFireworks(5);
        syncBus.post({ type: 'TRIGGER_FIREWORKS' });
        return;
      case 'monitor-sparks-btn':
        engine.triggerSparks(3.2);
        syncBus.post({ type: 'TRIGGER_SPARKS' });
        return;
      case 'studio-signin-btn':
        try {
          await signInWithGoogle();
          notifyToast('Signed in with Google — cloud sync active', 'success');
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Sign-in cancelled', 'error');
        }
        return;
      case 'studio-signout-btn':
        await signOutDj();
        notifyToast('Signed out — switched to local guest mode', 'info');
        return;
      case 'avatar-reset-style-btn':
        engine.resetAvatarStyle();
        syncBus.post({ type: 'RESET_AVATAR_STYLE' });
        notifyToast('Reset DJ avatar style to default', 'info');
        renderSectionContent();
        return;
      case 'clear-custom-avatar-btn':
        engine.clearCustomAvatar();
        syncBus.post({ type: 'CLEAR_CUSTOM_AVATAR' });
        notifyToast('Restored built-in Hero DJ avatar', 'info');
        renderSectionContent();
        return;
      case 'toggle-stage-reflect-btn':
        stageActions.applyCustomStageTransform({
          reflectInFloor: !stats.customStageTransform.reflectInFloor
        });
        renderSectionContent();
        return;
      case 'clear-custom-stage-btn':
        engine.clearCustomStageModel();
        syncBus.post({ type: 'CLEAR_CUSTOM_STAGE' });
        notifyToast('Cleared custom 3D stage model', 'info');
        renderSectionContent();
        return;
      case 'clear-custom-led-btn':
        engine.clearCustomLedMedia();
        syncBus.post({ type: 'CLEAR_CUSTOM_LED' });
        notifyToast('Restored built-in LED visuals', 'info');
        renderSectionContent();
        return;
      case 'clear-custom-skybox-btn':
        engine.clearCustomSkybox();
        syncBus.post({ type: 'CLEAR_CUSTOM_SKYBOX' });
        notifyToast('Restored procedural festival sky dome', 'info');
        renderSectionContent();
        return;
      case 'export-scene-pack-btn':
        downloadScenePackJson(
          buildScenePackFromStats(engine.getStats(), `${stats.stageName} Pack`)
        );
        notifyToast('Exported Scene Pack JSON', 'success');
        return;
      case 'audio-toggle-vocal-spot-btn': {
        const vocalSpotlightEnabled = !stats.audioReactivity.vocalSpotlightEnabled;
        engine.setAudioReactivity({ vocalSpotlightEnabled });
        syncBus.post({ type: 'SET_AUDIO_REACTIVITY', patch: { vocalSpotlightEnabled } });
        renderSectionContent();
        return;
      }
      case 'audio-toggle-auto-drop-btn': {
        const autoDropPyro = !stats.audioReactivity.autoDropPyro;
        engine.setAudioReactivity({ autoDropPyro });
        syncBus.post({ type: 'SET_AUDIO_REACTIVITY', patch: { autoDropPyro } });
        renderSectionContent();
        return;
      }
      case 'clear-booth-logo-btn':
        engine.clearBoothLogoImage();
        syncBus.post({ type: 'CLEAR_BOOTH_LOGO' });
        notifyToast('Switched front booth back to illuminated text', 'info');
        renderSectionContent();
        return;
      case 'webcam-toggle-btn':
        if (stats.webcamPip.active) {
          engine.stopWebcamPip();
          notifyToast('Live webcam stopped', 'info');
        } else {
          try {
            await engine.startWebcamPip();
            syncBus.post({ type: 'SET_PERFORMER_MODE', mode: 'webcam' });
            notifyToast('Live webcam active behind booth', 'success');
          } catch (err) {
            notifyToast(
              err instanceof Error ? err.message : 'Unable to access webcam',
              'error'
            );
          }
        }
        renderSectionContent();
        return;
      case 'webcam-mirror-btn':
        engine.setWebcamPipConfig({ mirror: !stats.webcamPip.mirror });
        renderSectionContent();
        return;
      case 'webcam-chroma-btn':
        engine.setWebcamPipConfig({ chromaKeyEnabled: !stats.webcamPip.chromaKeyEnabled });
        notifyToast(
          stats.webcamPip.chromaKeyEnabled
            ? 'Green-screen chroma-key disabled'
            : 'Green-screen chroma-key enabled',
          'info'
        );
        renderSectionContent();
        return;
      case 'track-id-toggle-btn': {
        const visible = !stats.trackIdOverlay.visible;
        engine.setTrackIdOverlay({ visible });
        syncBus.post({ type: 'SET_TRACK_ID', patch: { visible } });
        renderSectionContent();
        return;
      }
    }

    const d = target.dataset;
    if (d.adminSection) {
      setSection(d.adminSection as AdminSectionId);
      onNavigateSection(d.adminSection as AdminSectionId);
    } else if (d.setEpisode) stageActions.applyEpisode(d.setEpisode as EpisodeId);
    else if (d.setSky) stageActions.applySky(d.setSky as SkyMode);
    else if (d.setLed) stageActions.applyLedMode(d.setLed as LedVisualMode);
    else if (d.setOutfit) stageActions.applyOutfit(d.setOutfit as DjOutfit);
    else if (d.setWave) stageActions.applyCrowdWave(d.setWave as CrowdWaveMode);
    else if (d.setCam) stageActions.applyCamera(d.setCam);
    else if (d.audioMode) {
      const nextMode = d.audioMode as AudioInputMode;
      await engine.switchAudioMode(nextMode);
      if (nextMode === 'live') await refreshAudioDevices(true);
      renderSectionContent();
    } else if (d.playUrlAudio) {
      await engine.loadAudioUrl(d.playUrlAudio, d.playUrlLabel || 'Stream Track', true);
      notifyToast(`Streaming "${d.playUrlLabel || 'Track'}"`, 'success');
      renderSectionContent();
    } else if (d.recAspect) {
      recController.setAspect(d.recAspect as RecordingAspectId);
    } else if (d.perfTier) {
      stageActions.applyPerformanceTier(d.perfTier as PerformanceTier);
      renderSectionContent();
    } else if (d.triggerMacro) {
      recController.triggerMacro(d.triggerMacro);
      renderSectionContent();
    } else if (d.midiLearn) {
      recController.startMidiLearn(d.midiLearn);
    } else if (d.performerMode) {
      const mode = d.performerMode as PerformerMode;
      engine.setPerformerMode(mode);
      syncBus.post({ type: 'SET_PERFORMER_MODE', mode });
      if (mode === 'webcam' && !engine.getStats().webcamPip.active) {
        try {
          await engine.startWebcamPip();
          notifyToast('Live webcam active behind booth', 'success');
        } catch (err) {
          notifyToast(err instanceof Error ? err.message : 'Unable to access webcam', 'error');
        }
      }
      renderSectionContent();
    } else if (d.webcamFrame) {
      engine.setWebcamPipConfig({ frameStyle: d.webcamFrame as WebcamFrameStyle });
      renderSectionContent();
    } else if (d.setBoothFinish) {
      stageActions.applyBoothFinish(d.setBoothFinish as BoothFinishId);
      renderSectionContent();
    } else if (d.stagePlacement) {
      stageActions.applyCustomStageTransform({
        placementMode: d.stagePlacement as CustomStagePlacementMode
      });
      renderSectionContent();
    } else if (d.avatarPreset !== undefined) {
      const preset = AVATAR_LOOK_PRESETS[Number(d.avatarPreset)];
      if (preset) {
        stageActions.applyAvatarStyle(preset.style);
        notifyToast(`Applied DJ look "${preset.label}"`, 'info');
        renderSectionContent();
      }
    } else if (d.loadPreset) {
      const found = presets.find((p) => p.id === d.loadPreset);
      if (found) stageActions.applyPreset(found);
    } else if (d.deletePreset) {
      try {
        await deleteStagePreset(currentUser, d.deletePreset);
        presets = presets.filter((p) => p.id !== d.deletePreset);
        notifyToast('Preset deleted', 'info');
        renderSectionContent();
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Failed to delete preset', 'error');
      }
    } else if (d.progressFilter) {
      progressFilter = d.progressFilter as 'all' | MilestoneStatus;
      renderSectionContent();
    } else if (d.cycleLogStatus) {
      const next = STATUS_NEXT[(d.currentStatus || 'planned') as MilestoneStatus] ?? 'completed';
      try {
        await updateProgressLogStatus(currentUser, d.cycleLogStatus, next);
        userLogs = userLogs.map((l) => (l.id === d.cycleLogStatus ? { ...l, status: next } : l));
        notifyToast(`Milestone status updated to ${STATUS_LABELS[next]}`, 'success');
        renderSectionContent();
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Failed to update status', 'error');
      }
    } else if (d.deleteLog) {
      try {
        await deleteProgressLog(currentUser, d.deleteLog);
        userLogs = userLogs.filter((l) => l.id !== d.deleteLog);
        notifyToast('Progress log entry removed', 'info');
        renderSidebarNav();
        renderSectionContent();
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Failed to delete entry', 'error');
      }
    } else if (d.activateAsset) {
      const found = assets.find((a) => a.id === d.activateAsset);
      if (found && (await activateAssetOnStage(found, assetDeps))) renderSectionContent();
    } else if (d.assetFilter) {
      assetKindFilter = d.assetFilter as 'all' | AssetKind;
      renderSectionContent();
    } else if (d.copyAssetRef) {
      void copyWithToast(d.copyAssetRef, 'Asset reference');
    } else if (d.playVaultAudio) {
      if (await loadVaultAudioToStage(d.playVaultAudio, assetDeps)) {
        renderLiveChrome();
        if (currentSection === 'audio') renderSectionContent();
      }
    } else if (d.deleteAsset) {
      try {
        await deleteAssetManifest(currentUser, d.deleteAsset);
        if (d.vaultKey) await deleteBlobFromVault(d.vaultKey);
        assets = assets.filter((a) => a.id !== d.deleteAsset);
        vaultStats = await getVaultStats();
        notifyToast('Asset deleted from catalog & vault', 'info');
        renderSidebarNav();
        renderSectionContent();
      } catch (err) {
        notifyToast(err instanceof Error ? err.message : 'Failed to delete asset', 'error');
      }
    }
  };
  rootEl.addEventListener('click', handleRootClick);

  // --- Subscriptions ---
  const unsubState = engine.subscribeState((nextStats) => {
    const prevKey = STATE_DIFF_KEY(stats);
    stats = nextStats;
    if (!isActive) return;
    renderLiveChrome();
    if (
      prevKey !== STATE_DIFF_KEY(stats) &&
      (currentSection === 'overview' ||
        currentSection === 'avatar' ||
        currentSection === 'stage-models' ||
        currentSection === 'recording' ||
        currentSection === 'audio')
    ) {
      const activeTag = document.activeElement?.tagName;
      if (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && activeTag !== 'SELECT') {
        renderSectionContent();
      }
    }
  });

  const unsubAudio = engine.subscribeAudioFrame((audio: AudioFrameState) => {
    if (!isActive || currentSection !== 'audio') return;
    updateCachedAudioMeters(cachedMeterDom, audio);
  });

  const unsubConn = subscribeConnectionStatus((status) => {
    connectionStatus = status;
    renderAccountBox();
  });

  const unsubAuth = subscribeAuthState((user, ready) => {
    currentUser = user;
    authReady = ready;
    renderAccountBox();
    if (user) {
      void ensureDjProfile(user, stats.stageName)
        .then((profile) => {
          if (profile.defaultStageName && profile.defaultStageName !== stats.stageName) {
            engine.setStageName(profile.defaultStageName);
          }
        })
        .catch((err) =>
          setErrorBanner(err instanceof Error ? err.message : 'Profile initialization error')
        );
    }
    void refreshCloudData();
  });

  const setSection = (section: AdminSectionId) => {
    currentSection = section;
    renderSidebarNav();
    renderSectionContent();
    if (isActive) onMountLiveMonitor(liveMonitorSlotEl);
  };

  const setActive = (active: boolean, section?: AdminSectionId) => {
    isActive = active;
    if (section) currentSection = section;
    rootEl.classList.toggle('is-hidden', !isActive);
    if (isActive) {
      renderSidebarNav();
      renderAccountBox();
      renderSectionContent();
      onMountLiveMonitor(liveMonitorSlotEl);
      void refreshCloudData();
    } else {
      cachedMeterDom = null;
      onMountLiveMonitor(null);
    }
  };

  renderSidebarNav();
  renderAccountBox();

  return {
    setActive,
    setSection,
    getLiveMonitorSlot: () => liveMonitorSlotEl,
    notifyToast,
    dispose: () => {
      rootEl.removeEventListener('click', handleRootClick);
      cachedMeterDom = null;
      recController.dispose();
      unsubState();
      unsubAudio();
      unsubConn();
      unsubAuth();
    }
  };
}
