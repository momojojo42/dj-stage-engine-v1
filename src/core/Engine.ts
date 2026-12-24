import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { CAMERA_PRESETS } from '../config/cameras';
import { createAtmosphereFx } from '../effects/AtmosphereFx';
import { createPyroFx } from '../effects/PyroFx';
import { createShowDirector } from '../effects/ShowDirector';
import { createCrowdSystem } from '../entities/crowd/CrowdSystem';
import { createHeroDj } from '../entities/HeroDj';
import { createHeroFans } from '../entities/HeroFans';
import { createStageCrew } from '../entities/StageCrew';
import { createEp08World } from '../episodes/Ep08CloudCatWorld';
import { createDjBooth } from '../stage/DjBooth';
import { createLedWall } from '../stage/LedWall';
import { createFestivalEnvironment } from '../stage/textures';
import { createTrussRig } from '../stage/TrussRig';
import { createWetDeck } from '../stage/WetDeck';
import type {
  CrowdWaveMode,
  DjOutfit,
  EpisodeId,
  LedVisualMode,
  SkyMode,
  StageEnginePublicApi,
  StageEngineStats
} from '../types/stage';
import { createHudController, CROWD_WAVE_ORDER, LED_MODE_ORDER } from '../ui/HudController';
import { createCoaster3DWorld, type CoasterCameraShot } from '../worlds/Coaster3DWorld';
import { createAudioEngine } from './AudioEngine';
import { createCameraRig } from './CameraRig';
import { createRendererPipeline } from './RendererPipeline';
import { createSkySystem } from './SkySystem';

declare global {
  interface Window {
    __STAGE_ENGINE__?: StageEnginePublicApi;
  }
}

function isCoasterLedMode(mode: LedVisualMode): boolean {
  return mode === 'coaster-3d' || mode === 'coaster-hybrid';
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

export class StageEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;

  constructor(container: HTMLElement) {
    const params = new URLSearchParams(window.location.search);
    const isCleanMode = params.get('clean') === '1';
    const isPyroMode = params.get('pyro') === '1';
    const isAutoParam = params.get('auto') === '1';
    const outfitParam = params.get('outfit');
    const skyParam = params.get('sky');
    const epParam = params.get('ep');
    const actParam = params.get('act');
    const ledParam = params.get('led');
    const ccamParam = params.get('ccam');
    const videoParam = params.get('video');
    const vtParam = params.get('vt');
    const waveParam = params.get('wave');
    const camParam = params.get('cam');

    let currentEpisode: EpisodeId = epParam === '8' || epParam === 'ep08' ? 'ep08' : 'ep07';
    const maxActCount = currentEpisode === 'ep08' ? 4 : ASSETS.videos.ep07Acts.length;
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
    const initialCoasterCam = parseCoasterCamParam(ccamParam);
    const parsedVt = vtParam !== null ? Number(vtParam) : NaN;
    const initialVideoTime = Number.isFinite(parsedVt) && parsedVt >= 0 ? parsedVt : undefined;

    const initialSkyMode: SkyMode = skyParam === 'night' ? 'night' : 'sunset';
    const initialOutfit: DjOutfit = outfitParam === 'obsidian' ? 'obsidian' : 'frost';
    const initialWaveMode = parseWaveMode(waveParam);

    // --- 1. WebGL2 Renderer & Scene ---
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isCleanMode
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.environment = createFestivalEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.85;

    // --- 2. Core Subsystems ---
    const skySystem = createSkySystem(this.scene, initialSkyMode, currentEpisode);
    const audioEngine = createAudioEngine(ASSETS.audio.demoMix);

    let hudSyncAutoCam: (enabled: boolean) => void = () => {};
    let hudSyncCamera: (name: string) => void = () => {};

    const cameraRig = createCameraRig(this.renderer.domElement, !isCleanMode, {
      onAutoCamChange: (enabled) => hudSyncAutoCam(enabled),
      onCameraChange: (name) => hudSyncCamera(name)
    });

    let handleLedAutoAdvance: (nextActIndex: number) => void = () => {};

    // --- 3. Stage Architecture, Entities & Show FX ---
    const coaster3D = createCoaster3DWorld({
      initialLockedShot: initialCoasterCam
    });

    const ledWall = createLedWall(this.renderer, {
      initialEpisode: currentEpisode,
      initialAct: initialActIndex,
      initialLedMode,
      coaster3DTexture: coaster3D.texture,
      initialVideoTime,
      autoAdvance: !hasExplicitAct,
      onAutoAdvanceAct: (nextActIndex) => handleLedAutoAdvance(nextActIndex)
    });
    this.scene.add(ledWall.group);

    const trussRig = createTrussRig();
    this.scene.add(trussRig.group);

    const djBooth = createDjBooth();
    this.scene.add(djBooth.group);

    const heroDj = createHeroDj(initialOutfit);
    this.scene.add(heroDj.group);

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

    const ep08World = createEp08World();
    this.scene.add(ep08World.group);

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

    // --- 5. Orchestrated State Transitions ---
    const setSkyMode = (mode: SkyMode, instant = false): SkyMode => {
      const next = skySystem.setSkyMode(mode, instant);
      hud.syncSky(next);
      return next;
    };

    const setLedMode = (mode: LedVisualMode, instant = false): LedVisualMode => {
      const next = ledWall.setLedMode(mode, instant);
      wetDeck.setCoasterMode(isCoasterLedMode(next), instant);
      hud.syncLedMode(currentEpisode, next);
      return next;
    };

    const setVideoMode = (enabled: boolean, instant = false): boolean => {
      setLedMode(enabled ? 'video' : 'plate', instant);
      return ledWall.isVideoMode();
    };

    const setCrowdWaveMode = (mode: CrowdWaveMode): CrowdWaveMode => {
      const next = crowd.setWaveMode(mode);
      hud.syncWave(next);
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
      ep08World.setVisible(isEp08);
      showDirector.setEpisode(episode);
      wetDeck.setActPalette(actIndex, episode, instant);

      hud.syncEpisode(episode);
      hud.syncAct(showDirector.getActiveActLabel(), showDirector.getActiveActIndex());
      hud.syncLedMode(episode, ledWall.getLedMode());
      return currentEpisode;
    };

    // --- 6. HUD Controller ---
    const hud = createHudController(!isCleanMode, {
      onSelectCamera: (name) => {
        cameraRig.setPreset(name, false);
      },
      onToggleOrbit: () => {
        const next = cameraRig.setOrbitEnabled(!cameraRig.isOrbitEnabled());
        hud.syncOrbit(next);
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
      },
      onLoadAudioFile: async (file) => {
        await audioEngine.loadFile(file);
        hud.syncPlay(audioEngine.isPlaying);
      },
      onToggleSky: () => {
        setSkyMode(skySystem.skyMode === 'sunset' ? 'night' : 'sunset', false);
      },
      onToggleOutfit: () => {
        const next = heroDj.toggleOutfit();
        hud.syncOutfit(next);
      },
      onTriggerFireworks: () => {
        pyroFx.triggerFireworks(5, 0);
        showDirector.triggerShockwave();
      },
      onTriggerSparks: () => {
        pyroFx.triggerSparks(3.2);
      }
    });

    hudSyncAutoCam = (enabled) => hud.syncAutoCam(enabled, cameraRig.getActiveCameraName());
    hudSyncCamera = (name) => hud.syncCameraButtons(name, cameraRig.isAutoCamEnabled());
    hudSyncAct = (label, idx) => hud.syncAct(label, idx);

    // Apply initial states from URL params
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

    hud.syncOrbit(cameraRig.isOrbitEnabled());
    hud.syncOutfit(heroDj.getOutfit());
    hud.syncSky(skySystem.skyMode);
    hud.syncWave(crowd.getWaveMode());
    hud.syncPlay(audioEngine.isPlaying);
    hud.syncAutoCam(cameraRig.isAutoCamEnabled(), cameraRig.getActiveCameraName());
    hud.syncAct(showDirector.getActiveActLabel(), showDirector.getActiveActIndex());
    hud.syncLedMode(currentEpisode, ledWall.getLedMode());

    // Resize listener
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      cameraRig.resize(w, h);
      this.renderer.setPixelRatio(nextDpr);
      this.renderer.setSize(w, h);
      pipeline.setSize(w, h, nextDpr);
    });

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
      ep08World.ready,
      showDirector.ready
    ]).then(() => {
      // Rebuild reflection skip cache once async GLBs have mounted!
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
      heroDj.update(timeSec, audioState);
      stageCrew.update(timeSec, audioState);
      wetDeck.update(timeSec, dtSec, audioState, effectiveSunset);
      crowd.update(timeSec, audioState, effectiveSunset);
      heroFans.update(timeSec, audioState, effectiveSunset);
      atmosphereFx.update(timeSec, cameraRig.camera, audioState, effectiveSunset);
      pyroFx.update(timeSec, dtSec, audioState);
      ep08World.update(timeSec, dtSec, audioState);

      hud.updateMeters(audioState);

      this.renderer.info.reset();
      if (ledWall.isCoaster3DActive()) {
        coaster3D.render(this.renderer, timeSec, dtSec, audioState);
      }
      pipeline.render(timeSec);

      currentDrawCalls = this.renderer.info.render.calls;
      currentTriangles = this.renderer.info.render.triangles;

      if (assetsLoaded && !engineReady) {
        postLoadFrames += 1;
        if (postLoadFrames >= 2) {
          engineReady = true;
        }
      }
    };

    const animate = (now: number) => {
      requestAnimationFrame(animate);
      if (deterministicOverride) return;

      const dt = Math.min(0.05, Math.max(0.0001, (now - lastNow) * 0.001));
      lastNow = now;
      simTime += dt;

      updateAllSystems(simTime, dt);

      fpsFrameCounter += 1;
      fpsAccumTime += dt;
      if (fpsAccumTime >= 0.5) {
        currentFps = Math.round(fpsFrameCounter / fpsAccumTime);
        fpsFrameCounter = 0;
        fpsAccumTime = 0;
        hud.updateStats(currentFps, currentDrawCalls, currentTriangles);
      }
    };

    // --- 8. Expose window.__STAGE_ENGINE__ QA & Capture API ---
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
      setEpisode: (episode: EpisodeId) => setEpisode(episode, true),
      setAutoCam: (enabled: boolean) => cameraRig.setAutoCam(enabled),
      setAct: (actIndex: number) => showDirector.setAct(actIndex, { triggerFx: false }),
      setLedMode: (mode: LedVisualMode) => setLedMode(mode, false),
      setCoasterCamera: (shotIndex: number | null) => {
        if (shotIndex === 0 || shotIndex === 1 || shotIndex === 2) {
          coaster3D.setLockedShot(shotIndex);
        } else {
          coaster3D.setLockedShot(null);
        }
      },
      setVideoMode: (enabled: boolean) => setVideoMode(enabled, false),
      triggerNextAct: () => showDirector.triggerNextAct(),
      setCamera: (name: string, instant = true) => cameraRig.setPreset(name, instant),
      setCameraPreset: (name: string, instant = true) => cameraRig.setPreset(name, instant),
      setDjOutfit: (outfit: DjOutfit) => {
        const next = heroDj.setOutfit(outfit);
        hud.syncOutfit(next);
        return next;
      },
      setSkyMode: (mode: SkyMode) => setSkyMode(mode, true),
      setCrowdWave: (mode: CrowdWaveMode) => setCrowdWaveMode(mode),
      setCrowdWaveMode: (mode: CrowdWaveMode) => setCrowdWaveMode(mode),
      triggerFireworks: (volleyCount = 5) => {
        pyroFx.triggerFireworks(volleyCount, 0);
        showDirector.triggerShockwave();
      },
      triggerSparks: (durationSec = 3.2) => {
        pyroFx.triggerSparks(durationSec);
      },
      toggleHud: (forceVisible?: boolean) => hud.toggleVisible(forceVisible),
      stepFrame: (timeSec: number) => {
        deterministicOverride = true;
        const dt = Math.max(1 / 60, Math.min(0.05, Math.abs(timeSec - simTime) || 1 / 60));
        simTime = timeSec;
        updateAllSystems(timeSec, dt);
      },
      getStats: (): StageEngineStats => ({
        ready: engineReady,
        fps: currentFps,
        drawCalls: currentDrawCalls,
        triangles: currentTriangles,
        crowdCount: crowd.getCrowdCount(),
        episode: currentEpisode,
        autoCam: cameraRig.isAutoCamEnabled(),
        activeAct: showDirector.getActiveActLabel(),
        activeActIndex: showDirector.getActiveActIndex(),
        ledMode: ledWall.getLedMode(),
        videoMode: ledWall.isVideoMode(),
        activeCamera: cameraRig.getActiveCameraName(),
        djOutfit: heroDj.getOutfit(),
        skyMode: skySystem.skyMode,
        crowdWave: crowd.getWaveMode(),
        audioPlaying: audioEngine.isPlaying,
        presets: Object.keys(CAMERA_PRESETS)
      })
    };

    window.__STAGE_ENGINE__ = api;
    requestAnimationFrame(animate);
  }
}
