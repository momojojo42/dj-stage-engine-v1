import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { CAMERA_PRESETS } from '../config/cameras';
import { SHOW_MACRO_PADS } from '../config/showMacros';
import { createAtmosphereFx } from '../effects/AtmosphereFx';
import { createPyroFx } from '../effects/PyroFx';
import { createShowDirector } from '../effects/ShowDirector';
import { createCrowdSystem } from '../entities/crowd/CrowdSystem';
import { createHeroDj } from '../entities/HeroDj';
import { createHeroFans } from '../entities/HeroFans';
import { createStageCrew } from '../entities/StageCrew';
import type { Ep08WorldController } from '../episodes/Ep08CloudCatWorld';
import { createCustomStageLoader } from '../stage/CustomStageLoader';
import { createDjBooth } from '../stage/DjBooth';
import { createLedWall } from '../stage/LedWall';
import { createFestivalEnvironment } from '../stage/textures';
import { createTrussRig } from '../stage/TrussRig';
import { createWebcamBoothPlane } from '../stage/WebcamBoothPlane';
import { createWetDeck } from '../stage/WetDeck';
import type {
  AudioFrameState,
  AudioInputMode,
  AudioReactivityConfig,
  AvatarStyleConfig,
  BoothFinishId,
  CrowdWaveMode,
  CustomStageTransform,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  LiveInputKind,
  PerformanceTier,
  PerformerMode,
  RecordingAspectId,
  SkyMode,
  StageEnginePublicApi,
  StageEngineStats,
  TrackIdOverlayConfig,
  WebcamPipConfig
} from '../types/stage';
import { createHudController, CROWD_WAVE_ORDER, LED_MODE_ORDER } from '../ui/HudController';
import type { Coaster3DWorldController, CoasterCameraShot } from '../worlds/Coaster3DWorld';
import { createAudioEngine } from './AudioEngine';
import { parseStageBootParams } from './bootParams';
import { createCameraRig } from './CameraRig';
import { createRendererPipeline } from './RendererPipeline';
import { createSkySystem } from './SkySystem';

declare global {
  interface Window {
    __STAGE_ENGINE__?: StageEnginePublicApi;
  }
}

export interface StageEngineOptions {
  initialHudVisible?: boolean;
  onNavigateAdmin?: (section?: 'overview' | 'progress') => void;
  onToggleQuickRecord?: (
    aspect: RecordingAspectId,
    onStatus: (isRecording: boolean, elapsedSec: number, formatLabel: string) => void
  ) => void;
  isStageViewActive?: () => boolean;
}

function isCoasterLedMode(mode: LedVisualMode): boolean {
  return mode === 'coaster-3d' || mode === 'coaster-hybrid';
}

export class StageEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  public readonly api: StageEnginePublicApi;
  public readonly dispose: () => void;

  constructor(initialContainer: HTMLElement, options: StageEngineOptions = {}) {
    const boot = parseStageBootParams(window.location.search);
    const {
      isCleanMode,
      isPyroMode,
      isAutoParam,
      hasExplicitAct,
      initialActIndex,
      initialLedMode,
      initialCoasterCam,
      initialVideoTime,
      initialSkyMode,
      initialOutfit,
      initialWaveMode,
      camParam,
      stageNameParam
    } = boot;
    let currentEpisode: EpisodeId = boot.initialEpisode;

    let activeContainer: HTMLElement = initialContainer;
    const getContainerSize = () => {
      const w = Math.max(1, activeContainer.clientWidth || window.innerWidth);
      const h = Math.max(1, activeContainer.clientHeight || window.innerHeight);
      return { w, h };
    };

    // --- 1. WebGL2 Renderer & Scene ---
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isCleanMode
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const initSize = getContainerSize();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(initSize.w, initSize.h, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.info.autoReset = false;
    activeContainer.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      console.warn('[StageEngine] WebGL context lost; awaiting restoration.');
    });

    this.scene = new THREE.Scene();
    this.scene.environment = createFestivalEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.85;

    // --- 2. Core Subsystems ---
    const skySystem = createSkySystem(this.scene, initialSkyMode, currentEpisode);
    const audioEngine = createAudioEngine(ASSETS.audio.demoMix);

    let hudSyncAutoCam: (enabled: boolean) => void = () => {};
    let hudSyncCamera: (name: string) => void = () => {};
    const stateListeners = new Set<(stats: StageEngineStats) => void>();
    const audioListeners = new Set<(audio: AudioFrameState) => void>();

    let currentStageName = 'RANDOM.JO';
    let currentSignagePrimary = '#38f8ff';
    let currentSignageSecondary = '#ff7eb8';
    let currentPerfTier: PerformanceTier = 'balanced';
    let performerMode: PerformerMode = 'avatar';
    const trackIdOverlay: TrackIdOverlayConfig = {
      visible: false,
      title: 'Live Mix Session',
      artist: 'RANDOM.JO'
    };
    const getTierDprCap = (tier: PerformanceTier): number =>
      tier === 'laptop-safe' ? 1.0 : tier === 'balanced' ? 1.5 : 2.0;

    let apiReady = false;
    const emitState = () => {
      if (!apiReady || stateListeners.size === 0) return;
      const snapshot = api.getStats();
      for (const listener of stateListeners) {
        listener(snapshot);
      }
    };

    const cameraRig = createCameraRig(this.renderer.domElement, !isCleanMode, {
      onAutoCamChange: (enabled) => {
        hudSyncAutoCam(enabled);
        emitState();
      },
      onCameraChange: (name) => {
        hudSyncCamera(name);
        emitState();
      }
    });
    cameraRig.resize(initSize.w, initSize.h);

    let handleLedAutoAdvance: (nextActIndex: number) => void = () => {};

    // --- 3. Stage Architecture, Entities & Show FX ---
    // Coaster3DWorld & Ep08CloudCatWorld are dynamically imported on demand to keep initial boot fast
    let coaster3D: Coaster3DWorldController | null = null;
    let coaster3DPromise: Promise<Coaster3DWorldController> | null = null;
    let pendingCoasterShot: CoasterCameraShot | null = initialCoasterCam;

    const ledWall = createLedWall(this.renderer, {
      initialEpisode: currentEpisode,
      initialAct: initialActIndex,
      initialLedMode,
      initialVideoTime,
      autoAdvance: !hasExplicitAct,
      onAutoAdvanceAct: (nextActIndex) => handleLedAutoAdvance(nextActIndex)
    });
    this.scene.add(ledWall.group);

    const ensureCoaster3DWorld = (): Promise<Coaster3DWorldController> => {
      if (coaster3D) return Promise.resolve(coaster3D);
      if (!coaster3DPromise) {
        coaster3DPromise = import('../worlds/Coaster3DWorld').then(({ createCoaster3DWorld }) => {
          coaster3D = createCoaster3DWorld({
            initialLockedShot: pendingCoasterShot
          });
          ledWall.setCoaster3DTexture(coaster3D.texture);
          return coaster3D;
        });
      }
      return coaster3DPromise;
    };

    const trussRig = createTrussRig();
    this.scene.add(trussRig.group);

    const djBooth = createDjBooth();
    this.scene.add(djBooth.group);

    const heroDj = createHeroDj(initialOutfit);
    this.scene.add(heroDj.group);

    const webcamBooth = createWebcamBoothPlane();
    this.scene.add(webcamBooth.group);

    const stageCrew = createStageCrew();
    this.scene.add(stageCrew.group);

    const wetDeck = createWetDeck();
    this.scene.add(wetDeck.group);

    const crowd = createCrowdSystem();
    crowd.setWaveMode(initialWaveMode);
    this.scene.add(crowd.group);

    const heroFans = createHeroFans();
    this.scene.add(heroFans.group);

    const atmosphereFx = createAtmosphereFx();
    this.scene.add(atmosphereFx.group);

    const pyroFx = createPyroFx(isPyroMode);
    this.scene.add(pyroFx.group);

    let ep08World: Ep08WorldController | null = null;
    let ep08WorldPromise: Promise<Ep08WorldController> | null = null;

    const ensureEp08World = (): Promise<Ep08WorldController> => {
      if (ep08World) return Promise.resolve(ep08World);
      if (!ep08WorldPromise) {
        ep08WorldPromise = import('../episodes/Ep08CloudCatWorld').then(({ createEp08World }) => {
          ep08World = createEp08World();
          ep08World.setVisible(currentEpisode === 'ep08');
          this.scene.add(ep08World.group);
          void ep08World.ready.then(() => {
            wetDeck.refreshReflectionCache(this.scene);
          });
          return ep08World;
        });
      }
      return ep08WorldPromise;
    };

    if (initialLedMode === 'coaster-3d') {
      void ensureCoaster3DWorld();
    }
    if (currentEpisode === 'ep08') {
      void ensureEp08World();
    }

    const customStage = createCustomStageLoader((placementMode, hasModel) => {
      if (!hasModel || placementMode === 'overlay') {
        trussRig.group.visible = true;
        ledWall.group.visible = true;
      } else if (placementMode === 'replace-truss') {
        trussRig.group.visible = false;
        ledWall.group.visible = true;
      } else {
        trussRig.group.visible = false;
        ledWall.group.visible = false;
      }
      wetDeck.refreshReflectionCache(this.scene);
    });
    this.scene.add(customStage.group);

    let hudSyncAct: (label: string, idx: number) => void = () => {};

    const showDirector = createShowDirector({
      onPyroBurst: () => {
        pyroFx.triggerFireworks(5, 0);
        pyroFx.triggerSparks(2.8);
      },
      onActChanged: (actLabel, actIndex) => {
        ledWall.setAct(actIndex);
        wetDeck.setActPalette(actIndex, currentEpisode);
        hudSyncAct(actLabel, actIndex);
        emitState();
      },
      onRequestCameraShot: (shotName) => {
        cameraRig.cutToShot(shotName);
      }
    });
    this.scene.add(showDirector.group);

    handleLedAutoAdvance = (nextActIndex) => {
      if (currentEpisode !== 'ep07') return;
      showDirector.setAct(nextActIndex, { triggerFx: true, requestCameraShot: true });
    };

    // Build zero-allocation planar Reflector skip cache right after scene assembly
    wetDeck.refreshReflectionCache(this.scene);

    // --- 4. HDR Post-Processing Pipeline ---
    const pipeline = createRendererPipeline(this.renderer, this.scene, cameraRig.camera);
    pipeline.setSize(initSize.w, initSize.h, dpr);

    // --- 5. Orchestrated State Transitions ---
    const setStageName = (rawName: string): string => {
      currentStageName = djBooth.setStageName(rawName);
      hud.syncStageName(currentStageName, currentEpisode);
      if (!trackIdOverlay.artist || trackIdOverlay.artist === 'RANDOM.JO') {
        trackIdOverlay.artist = currentStageName;
        hud.syncTrackId?.(trackIdOverlay);
      }
      emitState();
      return currentStageName;
    };

    const setPerformerMode = (mode: PerformerMode): PerformerMode => {
      performerMode = mode;
      heroDj.group.visible = mode === 'avatar';
      webcamBooth.setVisible(mode === 'webcam');
      emitState();
      return performerMode;
    };

    const setTrackIdOverlay = (partial: Partial<TrackIdOverlayConfig>): TrackIdOverlayConfig => {
      if (typeof partial.visible === 'boolean') trackIdOverlay.visible = partial.visible;
      if (typeof partial.title === 'string') trackIdOverlay.title = partial.title.slice(0, 64);
      if (typeof partial.artist === 'string') trackIdOverlay.artist = partial.artist.slice(0, 48);
      hud.syncTrackId?.(trackIdOverlay);
      emitState();
      return { ...trackIdOverlay };
    };

    const setSignageColors = (primaryHex: string, secondaryHex: string): void => {
      currentSignagePrimary = primaryHex;
      currentSignageSecondary = secondaryHex;
      djBooth.setSignageColors(primaryHex, secondaryHex);
      emitState();
    };

    const setSkyMode = (mode: SkyMode, instant = false): SkyMode => {
      const next = skySystem.setSkyMode(mode, instant);
      hud.syncSky(next);
      emitState();
      return next;
    };

    const setLedMode = (mode: LedVisualMode, instant = false): LedVisualMode => {
      if (mode === 'coaster-3d') {
        void ensureCoaster3DWorld();
      }
      const next = ledWall.setLedMode(mode, instant);
      wetDeck.setCoasterMode(isCoasterLedMode(next), instant);
      hud.syncLedMode(currentEpisode, next);
      emitState();
      return next;
    };

    const setVideoMode = (enabled: boolean, instant = false): boolean => {
      setLedMode(enabled ? 'video' : 'plate', instant);
      return ledWall.isVideoMode();
    };

    const setCrowdWaveMode = (mode: CrowdWaveMode): CrowdWaveMode => {
      const next = crowd.setWaveMode(mode);
      hud.syncWave(next);
      emitState();
      return next;
    };

    const setEpisode = (episode: EpisodeId, instant = true, actIndex = 0): EpisodeId => {
      currentEpisode = episode;
      const isEp08 = episode === 'ep08';
      skySystem.setEpisode(episode, instant);
      ledWall.setEpisode(episode);
      if (!isEp08) {
        ledWall.setAct(actIndex, instant);
      }
      atmosphereFx.setEpisode(episode);
      djBooth.setBoothTheme(episode);
      heroDj.setEpisode(episode);
      if (isEp08) {
        if (ep08World) {
          ep08World.setVisible(true);
        } else {
          void ensureEp08World().then((w) => w.setVisible(currentEpisode === 'ep08'));
        }
      } else if (ep08World) {
        ep08World.setVisible(false);
      }
      showDirector.setEpisode(episode);
      wetDeck.setActPalette(actIndex, episode, instant);

      hud.syncEpisode(episode);
      hud.syncStageName(currentStageName, episode);
      hud.syncAct(showDirector.getActiveActLabel(), showDirector.getActiveActIndex());
      hud.syncLedMode(episode, ledWall.getLedMode());
      emitState();
      return currentEpisode;
    };

    // --- 6. Collapsible Stage Performance Dock HUD ---
    const hud = createHudController(
      options.initialHudVisible ?? !isCleanMode,
      {
        onSelectCamera: (name) => {
          cameraRig.setPreset(name, false);
        },
        onToggleOrbit: () => {
          const next = cameraRig.setOrbitEnabled(!cameraRig.isOrbitEnabled());
          hud.syncOrbit(next);
          emitState();
        },
        onToggleEpisode: () => {
          setEpisode(currentEpisode === 'ep07' ? 'ep08' : 'ep07', false);
        },
        onToggleAutoCam: () => {
          cameraRig.toggleAutoCam();
        },
        onTriggerNextAct: () => {
          showDirector.triggerNextAct();
        },
        onCycleLedMode: () => {
          const idx = LED_MODE_ORDER.indexOf(ledWall.getLedMode());
          const nextMode = LED_MODE_ORDER[(idx + 1) % LED_MODE_ORDER.length];
          setLedMode(nextMode, false);
        },
        onCycleCrowdWave: () => {
          const idx = CROWD_WAVE_ORDER.indexOf(crowd.getWaveMode());
          const nextMode = CROWD_WAVE_ORDER[(idx + 1) % CROWD_WAVE_ORDER.length];
          setCrowdWaveMode(nextMode);
        },
        onTogglePlay: async () => {
          await audioEngine.togglePlay();
          hud.syncPlay(audioEngine.isPlaying);
          emitState();
        },
        onLoadAudioFile: async (file) => {
          await audioEngine.loadFile(file);
          hud.syncPlay(audioEngine.isPlaying);
          emitState();
        },
        onToggleSky: () => {
          setSkyMode(skySystem.skyMode === 'sunset' ? 'night' : 'sunset', false);
        },
        onToggleOutfit: () => {
          const next = heroDj.toggleOutfit();
          hud.syncOutfit(next);
          emitState();
        },
        onTriggerFireworks: () => {
          pyroFx.triggerFireworks(5, 0);
          showDirector.triggerShockwave();
        },
        onTriggerSparks: () => {
          pyroFx.triggerSparks(3.2);
        },
        onTriggerMacroIndex: (index) => {
          const pad = SHOW_MACRO_PADS[index];
          if (pad) triggerShowMacro(pad.id);
        },
        onToggleQuickRecord: (aspect, onStatus) => {
          options.onToggleQuickRecord?.(aspect, onStatus);
        },
        onOpenAdmin: () => {
          options.onNavigateAdmin?.('overview');
        },
        onOpenProgressLog: () => {
          options.onNavigateAdmin?.('progress');
        }
      },
      options.isStageViewActive
    );

    hudSyncAutoCam = (enabled) => hud.syncAutoCam(enabled, cameraRig.getActiveCameraName());
    hudSyncCamera = (name) => hud.syncCameraButtons(name, cameraRig.isAutoCamEnabled());
    hudSyncAct = (label, idx) => hud.syncAct(label, idx);

    // Apply initial states from URL params
    if (stageNameParam) {
      currentStageName = djBooth.setStageName(stageNameParam);
    }
    setEpisode(currentEpisode, true, initialActIndex);
    wetDeck.setCoasterMode(isCoasterLedMode(initialLedMode), true);
    if (hasExplicitAct) {
      showDirector.setAct(initialActIndex, { triggerFx: false, lockPermanent: true });
      ledWall.setAct(initialActIndex, true);
      wetDeck.setActPalette(initialActIndex, currentEpisode, true);
    }
    if (isAutoParam) {
      cameraRig.setAutoCam(true);
    }
    if (camParam && CAMERA_PRESETS[camParam]) {
      cameraRig.setPreset(camParam, true);
    }

    hud.syncStageName(currentStageName, currentEpisode);
    hud.syncOrbit(cameraRig.isOrbitEnabled());
    hud.syncOutfit(heroDj.getOutfit());
    hud.syncSky(skySystem.skyMode);
    hud.syncWave(crowd.getWaveMode());
    hud.syncPlay(audioEngine.isPlaying);
    hud.syncAutoCam(cameraRig.isAutoCamEnabled(), cameraRig.getActiveCameraName());
    hud.syncAct(showDirector.getActiveActLabel(), showDirector.getActiveActIndex());
    hud.syncLedMode(currentEpisode, ledWall.getLedMode());

    // Resize sync for both full-screen /stage, docked /admin monitor, and native 1080p recording override
    let recordingOverride: { width: number; height: number; fovMultiplier: number } | null = null;

    const syncRendererSize = () => {
      if (recordingOverride) {
        const { width, height, fovMultiplier } = recordingOverride;
        cameraRig.setFovMultiplier(fovMultiplier);
        cameraRig.resize(width, height);
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(width, height, false);
        pipeline.setSize(width, height, 1);
        return;
      }
      const { w, h } = getContainerSize();
      const nextDpr = Math.min(window.devicePixelRatio || 1, getTierDprCap(currentPerfTier));
      cameraRig.setFovMultiplier(1.0);
      cameraRig.resize(w, h);
      this.renderer.setPixelRatio(nextDpr);
      this.renderer.setSize(w, h, false);
      pipeline.setSize(w, h, nextDpr);
    };

    const setRecordingResolutionOverride = (width: number, height: number, fovMultiplier = 1.0) => {
      recordingOverride = {
        width: Math.max(320, Math.round(width)),
        height: Math.max(320, Math.round(height)),
        fovMultiplier
      };
      syncRendererSize();
    };

    const clearRecordingResolutionOverride = () => {
      if (!recordingOverride) return;
      recordingOverride = null;
      syncRendererSize();
    };

    const setPerformanceTier = (tier: PerformanceTier): PerformanceTier => {
      currentPerfTier = tier;
      if (tier === 'laptop-safe') {
        crowd.setDensityScale(0.5);
        pipeline.bloomPass.strength = 0.24;
      } else if (tier === 'ultra') {
        crowd.setDensityScale(1.0);
        pipeline.bloomPass.strength = 0.46;
      } else {
        crowd.setDensityScale(1.0);
        pipeline.bloomPass.strength = 0.42;
      }
      syncRendererSize();
      emitState();
      return currentPerfTier;
    };

    const triggerShowMacro = (macroId: string): string | null => {
      const pad = SHOW_MACRO_PADS.find((m) => m.id === macroId);
      if (!pad) return null;
      const a = pad.action;
      if (a.episode) setEpisode(a.episode, false);
      if (a.skyMode) setSkyMode(a.skyMode, false);
      if (a.ledMode) setLedMode(a.ledMode, false);
      if (a.crowdWave) setCrowdWaveMode(a.crowdWave);
      if (typeof a.autoCam === 'boolean') cameraRig.setAutoCam(a.autoCam);
      if (a.camera) cameraRig.setPreset(a.camera, false);
      if (typeof a.orbitEnabled === 'boolean') {
        const nextOrbit = cameraRig.setOrbitEnabled(a.orbitEnabled);
        hud.syncOrbit(nextOrbit);
      }
      if (a.nextAct) showDirector.triggerNextAct();
      if (a.fireworksVolley) {
        pyroFx.triggerFireworks(a.fireworksVolley, 0);
        showDirector.triggerShockwave();
      }
      if (a.sparksSec) {
        pyroFx.triggerSparks(a.sparksSec);
      }
      emitState();
      return pad.label;
    };

    const resizeObserver = new ResizeObserver(() => {
      syncRendererSize();
    });
    resizeObserver.observe(activeContainer);
    window.addEventListener('resize', syncRendererSize);

    const mountToContainer = (nextContainer: HTMLElement) => {
      if (nextContainer === activeContainer) {
        syncRendererSize();
        return;
      }
      resizeObserver.unobserve(activeContainer);
      activeContainer = nextContainer;
      activeContainer.appendChild(this.renderer.domElement);
      resizeObserver.observe(activeContainer);
      syncRendererSize();
    };

    // --- 7. Readiness Telemetry & Main Render Loop ---
    let assetsLoaded = false;
    let postLoadFrames = 0;
    let engineReady = false;
    let deterministicOverride = false;
    let pyroParamBonusFired = false;

    Promise.all([
      ledWall.ready,
      heroDj.ready,
      stageCrew.ready,
      heroFans.ready,
      showDirector.ready,
      currentEpisode === 'ep08' ? ensureEp08World().then((w) => w.ready) : Promise.resolve()
    ]).then(() => {
      wetDeck.refreshReflectionCache(this.scene);
      assetsLoaded = true;
    });

    let currentFps = 60;
    let currentDrawCalls = 0;
    let currentTriangles = 0;
    let fpsFrameCounter = 0;
    let fpsAccumTime = 0;
    let lastNow = performance.now();
    let simTime = 0;

    const updateAllSystems = (timeSec: number, dtSec: number) => {
      const audioState = audioEngine.update(timeSec, dtSec);
      cameraRig.update(timeSec, dtSec, audioState);
      skySystem.update(timeSec, dtSec, audioState);

      if (isPyroMode && !pyroParamBonusFired && timeSec >= 0.4) {
        pyroParamBonusFired = true;
        pyroFx.triggerFireworks(5, 0.56);
        pyroFx.triggerSparks(4.2);
      }

      const effectiveSunset = skySystem.effectiveSunset;

      showDirector.update(timeSec, dtSec, audioState);
      ledWall.update(timeSec, dtSec, audioState);
      trussRig.update(timeSec, audioState);
      djBooth.update(timeSec, audioState);
      if (heroDj.group.visible) {
        heroDj.update(timeSec, dtSec, audioState);
      }
      webcamBooth.update(timeSec, audioState);
      customStage.update(dtSec);
      stageCrew.update(timeSec, audioState);
      wetDeck.update(timeSec, dtSec, audioState, effectiveSunset);
      crowd.update(timeSec, audioState, effectiveSunset);
      heroFans.update(timeSec, audioState, effectiveSunset);
      atmosphereFx.update(timeSec, cameraRig.camera, audioState, effectiveSunset);
      pyroFx.update(timeSec, dtSec, audioState);
      if (ep08World) {
        ep08World.update(timeSec, dtSec, audioState);
      }

      hud.updateMeters(audioState);
      for (const listener of audioListeners) {
        listener(audioState);
      }

      this.renderer.info.reset();
      if (ledWall.isCoaster3DActive() && coaster3D) {
        coaster3D.render(this.renderer, timeSec, dtSec, audioState);
      }
      pipeline.render(timeSec);

      currentDrawCalls = this.renderer.info.render.calls;
      currentTriangles = this.renderer.info.render.triangles;

      if (assetsLoaded && !engineReady) {
        postLoadFrames += 1;
        if (postLoadFrames >= 2) {
          engineReady = true;
          emitState();
        }
      }
    };

    let rafId = 0;
    let isDisposed = false;

    const isViewportRenderable = (): boolean => {
      if (document.hidden) return false;
      return activeContainer.clientWidth > 0 && activeContainer.clientHeight > 0;
    };

    const animate = (now: number) => {
      if (isDisposed) return;
      rafId = requestAnimationFrame(animate);
      if (deterministicOverride) return;

      const dt = Math.min(0.05, Math.max(0.0001, (now - lastNow) * 0.001));
      lastNow = now;

      // Zero-waste GPU gating: skip heavy 3D rendering when tab is backgrounded or Admin monitor is hidden
      if (!isViewportRenderable()) {
        if (audioListeners.size > 0 && audioEngine.isPlaying) {
          const audioState = audioEngine.update(simTime, dt);
          for (const listener of audioListeners) {
            listener(audioState);
          }
        }
        return;
      }

      simTime += dt;
      updateAllSystems(simTime, dt);

      fpsFrameCounter += 1;
      fpsAccumTime += dt;
      if (fpsAccumTime >= 0.5) {
        currentFps = Math.round(fpsFrameCounter / fpsAccumTime);
        fpsFrameCounter = 0;
        fpsAccumTime = 0;
        hud.updateStats(currentFps, currentDrawCalls, currentTriangles);
        emitState();
      }
    };

    // --- 8. Expose window.__STAGE_ENGINE__ Public & Studio API ---
    const api: StageEnginePublicApi = {
      get ready() {
        return engineReady;
      },
      set ready(val: boolean) {
        engineReady = val;
      },
      get fps() {
        return currentFps;
      },
      get drawCalls() {
        return currentDrawCalls;
      },
      get triangles() {
        return currentTriangles;
      },
      get crowdCount() {
        return crowd.getCrowdCount();
      },
      setStageName,
      setBoothLogoImage: async (sourceUrl: string, label: string) => {
        await djBooth.setCustomLogoImage(sourceUrl, label);
        emitState();
      },
      clearBoothLogoImage: () => {
        djBooth.clearCustomLogoImage();
        emitState();
      },
      setSignageColors,
      setBoothFinish: (finish: BoothFinishId) => {
        const next = djBooth.setBoothFinish(finish);
        emitState();
        return next;
      },
      setPerformerMode,
      startWebcamPip: async () => {
        const ok = await webcamBooth.start();
        if (ok) {
          setPerformerMode('webcam');
        }
        return ok;
      },
      stopWebcamPip: () => {
        webcamBooth.stop();
        if (performerMode === 'webcam') {
          setPerformerMode('avatar');
        } else {
          emitState();
        }
      },
      setWebcamPipConfig: (partial: Partial<WebcamPipConfig>) => {
        const next = webcamBooth.setConfig(partial);
        emitState();
        return next;
      },
      setTrackIdOverlay,
      setAvatarStyle: (partial: Partial<AvatarStyleConfig>) => {
        const next = heroDj.setAvatarStyle(partial);
        emitState();
        return next;
      },
      resetAvatarStyle: () => {
        const next = heroDj.resetAvatarStyle();
        emitState();
        return next;
      },
      loadCustomAvatar: async (sourceUrl: string, label: string) => {
        await heroDj.loadCustomAvatar(sourceUrl, label);
        wetDeck.refreshReflectionCache(this.scene);
        emitState();
      },
      clearCustomAvatar: () => {
        heroDj.clearCustomAvatar();
        wetDeck.refreshReflectionCache(this.scene);
        emitState();
      },
      loadCustomStageModel: async (sourceUrl: string, label: string) => {
        await customStage.loadModel(sourceUrl, label);
        wetDeck.refreshReflectionCache(this.scene);
        emitState();
      },
      clearCustomStageModel: () => {
        customStage.clearModel();
        wetDeck.refreshReflectionCache(this.scene);
        emitState();
      },
      setCustomStageTransform: (partial: Partial<CustomStageTransform>) => {
        const next = customStage.setTransform(partial);
        emitState();
        return next;
      },
      setCustomLedMedia: async (sourceUrl: string, kind: 'video' | 'image', label: string) => {
        await ledWall.setCustomMedia(sourceUrl, kind, label);
        hud.syncLedMode(currentEpisode, ledWall.getLedMode());
        emitState();
      },
      clearCustomLedMedia: () => {
        ledWall.clearCustomMedia();
        hud.syncLedMode(currentEpisode, ledWall.getLedMode());
        emitState();
      },
      setCustomSkybox: async (sourceUrl: string, isHdr: boolean, label: string) => {
        await skySystem.setCustomSkybox(sourceUrl, isHdr, label);
        emitState();
      },
      clearCustomSkybox: () => {
        skySystem.clearCustomSkybox();
        emitState();
      },
      setEpisode: (episode: EpisodeId) => setEpisode(episode, true),
      setAutoCam: (enabled: boolean) => cameraRig.setAutoCam(enabled),
      setOrbitEnabled: (enabled: boolean) => {
        const next = cameraRig.setOrbitEnabled(enabled);
        hud.syncOrbit(next);
        emitState();
        return next;
      },
      setAct: (actIndex: number) => showDirector.setAct(actIndex, { triggerFx: false }),
      setLedMode: (mode: LedVisualMode) => setLedMode(mode, false),
      setCoasterCamera: (shotIndex: number | null) => {
        const nextShot: CoasterCameraShot | null =
          shotIndex === 0 || shotIndex === 1 || shotIndex === 2 ? shotIndex : null;
        pendingCoasterShot = nextShot;
        if (coaster3D) {
          coaster3D.setLockedShot(nextShot);
        }
      },
      setVideoMode: (enabled: boolean) => setVideoMode(enabled, false),
      triggerNextAct: () => showDirector.triggerNextAct(),
      setCamera: (name: string, instant = true) => cameraRig.setPreset(name, instant),
      setCameraPreset: (name: string, instant = true) => cameraRig.setPreset(name, instant),
      setDjOutfit: (outfit: DjOutfit) => {
        const next = heroDj.setOutfit(outfit);
        hud.syncOutfit(next);
        emitState();
        return next;
      },
      setSkyMode: (mode: SkyMode) => setSkyMode(mode, true),
      setCrowdWave: (mode: CrowdWaveMode) => setCrowdWaveMode(mode),
      setCrowdWaveMode: (mode: CrowdWaveMode) => setCrowdWaveMode(mode),
      togglePlay: async () => {
        const playing = await audioEngine.togglePlay();
        hud.syncPlay(playing);
        emitState();
        return playing;
      },
      loadAudioFile: async (file: File) => {
        const playing = await audioEngine.loadFile(file);
        const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
        if (cleanTitle) {
          trackIdOverlay.title = cleanTitle.slice(0, 64);
          hud.syncTrackId?.(trackIdOverlay);
        }
        hud.syncPlay(playing);
        emitState();
        return playing;
      },
      loadAudioUrl: async (url: string, label: string, autoPlay = true) => {
        const playing = await audioEngine.loadUrl(url, label, autoPlay);
        hud.syncPlay(playing);
        emitState();
        return playing;
      },
      switchAudioMode: async (mode: AudioInputMode) => {
        await audioEngine.switchMode(mode);
        hud.syncPlay(audioEngine.isPlaying);
        emitState();
      },
      startLiveAudioInput: async (kind: LiveInputKind, deviceId?: string) => {
        const ok = await audioEngine.startLiveInput(kind, deviceId);
        hud.syncPlay(audioEngine.isPlaying);
        emitState();
        return ok;
      },
      stopLiveAudioInput: () => {
        audioEngine.stopLiveInput();
        hud.syncPlay(audioEngine.isPlaying);
        emitState();
      },
      listAudioInputDevices: () => audioEngine.listInputDevices(),
      seekAudio: (timeSec: number) => audioEngine.seek(timeSec),
      setAudioReactivity: (partial: Partial<AudioReactivityConfig>) => {
        const next = audioEngine.setReactivityConfig(partial);
        djBooth.setVocalSpotlightEnabled(next.vocalSpotlightEnabled);
        emitState();
        return next;
      },
      resetAudioReactivity: () => {
        const next = audioEngine.resetReactivityConfig();
        djBooth.setVocalSpotlightEnabled(next.vocalSpotlightEnabled);
        emitState();
        return next;
      },
      tapBpm: () => {
        const bpm = audioEngine.tapBpm();
        emitState();
        return bpm;
      },
      setManualBpm: (bpm: number) => {
        const next = audioEngine.setManualBpm(bpm);
        emitState();
        return next;
      },
      nudgeBeatPhase: (deltaRad: number) => audioEngine.nudgeBeatPhase(deltaRad),
      setPerformanceTier,
      triggerShowMacro,
      getCanvasElement: () => this.renderer.domElement,
      getRecordingAudioStream: () => audioEngine.getRecordingAudioStream(),
      setRecordingResolutionOverride,
      clearRecordingResolutionOverride,
      triggerFireworks: (volleyCount = 5) => {
        pyroFx.triggerFireworks(volleyCount, 0);
        showDirector.triggerShockwave();
      },
      triggerSparks: (durationSec = 3.2) => {
        pyroFx.triggerSparks(durationSec);
      },
      toggleHud: (forceVisible?: boolean) => hud.toggleVisible(forceVisible),
      mountToContainer,
      subscribeState: (listener) => {
        stateListeners.add(listener);
        listener(api.getStats());
        return () => {
          stateListeners.delete(listener);
        };
      },
      subscribeAudioFrame: (listener) => {
        audioListeners.add(listener);
        return () => {
          audioListeners.delete(listener);
        };
      },
      stepFrame: (timeSec: number) => {
        deterministicOverride = true;
        const dt = Math.max(1 / 60, Math.min(0.05, Math.abs(timeSec - simTime) || 1 / 60));
        simTime = timeSec;
        updateAllSystems(timeSec, dt);
      },
      getStats: (): StageEngineStats => {
        const customLed = ledWall.getCustomMediaInfo();
        return {
          ready: engineReady,
          fps: currentFps,
          drawCalls: currentDrawCalls,
          triangles: currentTriangles,
          crowdCount: crowd.getCrowdCount(),
          stageName: currentStageName,
          signagePrimaryColor: currentSignagePrimary,
          signageSecondaryColor: currentSignageSecondary,
          boothFinish: djBooth.getBoothFinish(),
          avatarStyle: heroDj.getAvatarStyle(),
          customAvatarLabel: heroDj.getCustomAvatarLabel(),
          customStageLabel: customStage.getLabel(),
          customStageTransform: customStage.getTransform(),
          customLedMediaLabel: customLed.label,
          customLedMediaKind: customLed.kind,
          customSkyboxLabel: skySystem.getCustomSkyboxLabel(),
          episode: currentEpisode,
          autoCam: cameraRig.isAutoCamEnabled(),
          orbitEnabled: cameraRig.isOrbitEnabled(),
          activeAct: showDirector.getActiveActLabel(),
          activeActIndex: showDirector.getActiveActIndex(),
          ledMode: ledWall.getLedMode(),
          videoMode: ledWall.isVideoMode(),
          activeCamera: cameraRig.getActiveCameraName(),
          djOutfit: heroDj.getOutfit(),
          skyMode: skySystem.skyMode,
          crowdWave: crowd.getWaveMode(),
          audioPlaying: audioEngine.isPlaying,
          audioMode: audioEngine.mode,
          audioLiveActive: audioEngine.liveActive,
          audioSourceName: audioEngine.sourceName,
          audioBpm: audioEngine.bpm,
          audioReactivity: audioEngine.getReactivityConfig(),
          performanceTier: currentPerfTier,
          customBoothLogoLabel: djBooth.getCustomLogoLabel(),
          performerMode,
          webcamPip: webcamBooth.getConfig(),
          trackIdOverlay: { ...trackIdOverlay },
          presets: Object.keys(CAMERA_PRESETS)
        };
      }
    };

    apiReady = true;
    this.api = api;
    this.dispose = () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', syncRendererSize);
      stateListeners.clear();
      audioListeners.clear();
      webcamBooth.dispose();
      audioEngine.dispose();
      this.renderer.dispose();
    };
    window.__STAGE_ENGINE__ = api;
    rafId = requestAnimationFrame(animate);
  }
}
