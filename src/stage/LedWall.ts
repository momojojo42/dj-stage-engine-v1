import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { STAGE_BOUNDS } from '../config/constants';
import { mergeStaticMeshGroup } from '../core/GeometryOptimizer';
import type { AudioFrameState, EpisodeId, LedVisualMode } from '../types/stage';
import {
  buildCurvedArcGeometry,
  buildCurvedStripCap,
  createFallbackLedTexture
} from './led/ledGeometry';
import { clampActIndex, EP08_PALETTE, getPaletteForAct } from './led/ledPalettes';
import { createLedScreenMaterial } from './led/ledScreenShader';
import { sampleCoasterPalette } from './shaders/rollerCoasterShader';

export interface LedWallOptions {
  initialEpisode?: EpisodeId;
  initialAct?: number;
  initialLedMode?: LedVisualMode;
  coaster3DTexture?: THREE.Texture;
  videoEnabled?: boolean;
  initialVideoTime?: number;
  autoAdvance?: boolean;
  onAutoAdvanceAct?: (nextActIndex: number) => void;
}

export interface LedWallController {
  group: THREE.Group;
  screenMesh: THREE.Mesh;
  ready: Promise<void>;
  setEpisode: (episode: EpisodeId) => void;
  setAct: (actIndex: number, instant?: boolean) => void;
  setLedMode: (mode: LedVisualMode, instant?: boolean) => LedVisualMode;
  getLedMode: () => LedVisualMode;
  isCoaster3DActive: () => boolean;
  setCoaster3DTexture: (texture: THREE.Texture) => void;
  setVideoMode: (enabled: boolean, instant?: boolean) => boolean;
  isVideoMode: () => boolean;
  setCustomMedia: (sourceUrl: string, kind: 'video' | 'image', label: string) => Promise<void>;
  clearCustomMedia: () => void;
  getCustomMediaInfo: () => { label: string; kind: 'none' | 'video' | 'image' };
  seekActiveVideo: (seconds: number) => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

interface VideoSlot {
  url: string;
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
  hasError: boolean;
  pendingSeekSec: number | null;
}

const EP07_ACT_VIDEOS: readonly string[] = ASSETS.videos.ep07Acts;
const CROSSFADE_DURATION = 0.95;
const PREWARM_LEAD_SEC = 1.6;

function isCoasterVisualMode(mode: LedVisualMode): boolean {
  return mode === 'coaster-3d' || mode === 'coaster-hybrid';
}

export function createLedWall(
  renderer: THREE.WebGLRenderer,
  options: LedWallOptions = {}
): LedWallController {
  const group = new THREE.Group();
  group.name = 'CurvedLedWallGroup';

  const { ledRadius, ledCenterZ, ledHalfAngle, ledBottomY, ledTopY } = STAGE_BOUNDS;
  const fallbackTex = createFallbackLedTexture();

  let ep07Tex: THREE.Texture = fallbackTex;
  let ep08Tex: THREE.Texture = fallbackTex;
  let ep08PlateRequested = false;
  let coasterBgRequested = false;

  let activeEpisode: EpisodeId = options.initialEpisode ?? 'ep07';
  let activeActIndex = clampActIndex(options.initialAct ?? 0, EP07_ACT_VIDEOS.length);
  let ledMode: LedVisualMode =
    options.initialLedMode ?? (options.videoEnabled === false ? 'plate' : 'video');
  const isVideoActive = (): boolean => ledMode === 'video';

  let coasterMix = isCoasterVisualMode(ledMode) ? 1.0 : 0.0;
  let targetCoasterMix = coasterMix;
  let coaster3DMix = ledMode === 'coaster-3d' ? 1.0 : 0.0;
  let targetCoaster3DMix = coaster3DMix;
  let coasterHybridMix = 1.0;
  let targetCoasterHybridMix = 1.0;

  const initialPalette = activeEpisode === 'ep08' ? EP08_PALETTE : getPaletteForAct(activeActIndex);

  const { material: screenMaterial, uniforms } = createLedScreenMaterial({
    fallbackTex,
    coaster3DTexture: options.coaster3DTexture,
    initialPalette,
    coasterMix,
    coaster3DMix,
    coasterHybridMix,
    isEp08: activeEpisode === 'ep08'
  });

  const screenGeo = buildCurvedArcGeometry(
    ledRadius,
    ledCenterZ,
    ledHalfAngle,
    ledBottomY,
    ledTopY,
    72,
    28,
    false
  );
  const screenMesh = new THREE.Mesh(screenGeo, screenMaterial);
  screenMesh.name = 'CurvedLedScreen';
  group.add(screenMesh);

  // Merge ALL static touring cabinet backing, plinth, bezel, cap & side bars into 2 draw calls
  const staticCabinetRaw = new THREE.Group();
  staticCabinetRaw.name = 'LedCabinetFrame';

  const cabinetMat = new THREE.MeshStandardMaterial({
    color: 0x080b10,
    metalness: 0.72,
    roughness: 0.44
  });
  const sideBarMat = new THREE.MeshStandardMaterial({
    color: 0x10151e,
    metalness: 0.78,
    roughness: 0.36
  });

  const bezelThickness = 0.28;
  const backingDepth = 0.72;
  const outerR = ledRadius + backingDepth;
  const bezelHalfAngle = ledHalfAngle + 0.007;

  staticCabinetRaw.add(
    new THREE.Mesh(
      buildCurvedArcGeometry(outerR, ledCenterZ, bezelHalfAngle, 0.0, ledTopY + bezelThickness, 48, 8, true),
      cabinetMat
    ),
    new THREE.Mesh(
      buildCurvedArcGeometry(ledRadius - 0.08, ledCenterZ, bezelHalfAngle, 0.0, ledBottomY, 48, 2, false),
      cabinetMat
    ),
    new THREE.Mesh(
      buildCurvedArcGeometry(ledRadius - 0.06, ledCenterZ, bezelHalfAngle, ledTopY, ledTopY + bezelThickness, 48, 1, false),
      cabinetMat
    ),
    new THREE.Mesh(
      buildCurvedStripCap(ledRadius - 0.06, outerR, ledCenterZ, bezelHalfAngle, ledTopY + bezelThickness, 48, true),
      cabinetMat
    )
  );

  for (const side of [-1, 1]) {
    const theta = side * (ledHalfAngle + 0.0035);
    const x = (ledRadius + backingDepth * 0.42) * Math.sin(theta);
    const z = ledCenterZ - (ledRadius + backingDepth * 0.42) * Math.cos(theta);
    const sideBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, ledTopY + bezelThickness, backingDepth + 0.22),
      sideBarMat
    );
    sideBar.position.set(x, (ledTopY + bezelThickness) * 0.5, z);
    sideBar.rotation.y = -theta;
    staticCabinetRaw.add(sideBar);
  }

  group.add(mergeStaticMeshGroup(staticCabinetRaw));

  // 3 Scaled Stage Color-Bleed Bounce Lights
  const centerClashLight = new THREE.PointLight(initialPalette.center, 28, 52, 1.4);
  centerClashLight.position.set(0, 7.2, -10.5);
  group.add(centerClashLight);

  const leftCyanWash = new THREE.PointLight(initialPalette.left, 22, 48, 1.45);
  leftCyanWash.position.set(-11.5, 6.2, -9.8);
  group.add(leftCyanWash);

  const rightGoldWash = new THREE.PointLight(initialPalette.right, 20, 48, 1.45);
  rightGoldWash.position.set(11.5, 6.2, -9.8);
  group.add(rightGoldWash);

  const targetCenterCol = new THREE.Color(initialPalette.center);
  const targetLeftCol = new THREE.Color(initialPalette.left);
  const targetRightCol = new THREE.Color(initialPalette.right);
  const coasterCenterCol = new THREE.Color();
  const coasterLeftCol = new THREE.Color();
  const coasterRightCol = new THREE.Color();
  const blendedCenterCol = new THREE.Color();
  const blendedLeftCol = new THREE.Color();
  const blendedRightCol = new THREE.Color();
  const targetActTint = new THREE.Color(initialPalette.tint);
  let targetHighlightTrim = initialPalette.highlightTrim;

  // --- Lazy-Warmed Looping HTML5 Story Video Clips + Dual-Texture Crossfade ---
  const autoAdvanceEnabled = options.autoAdvance !== false;
  let prewarmedSlotIndex = -1;

  const isSlotReady = (slot: VideoSlot): boolean =>
    !slot.hasError && slot.video.readyState >= 2 && slot.video.videoWidth > 0;

  const prepareSlotFromStart = (slot: VideoSlot) => {
    if (slot.hasError) return;
    if (slot.video.preload !== 'auto') {
      slot.video.preload = 'auto';
    }
    if (slot.video.readyState === 0) {
      slot.video.load();
      return;
    }
    if (slot.pendingSeekSec === null && slot.video.readyState >= 1 && slot.video.currentTime > 0.05) {
      try {
        slot.video.currentTime = 0;
        slot.texture.needsUpdate = true;
      } catch {
        // Ignore seek errors on not-yet-seekable media elements
      }
    }
  };

  const applyPendingSeek = (slot: VideoSlot): boolean => {
    if (slot.pendingSeekSec === null || slot.hasError || slot.video.readyState < 1) {
      return false;
    }
    const requested = Math.max(0, slot.pendingSeekSec);
    const dur = slot.video.duration;
    const clamped =
      Number.isFinite(dur) && dur > 0.3 ? Math.max(0, Math.min(requested, dur - 0.25)) : requested;
    slot.pendingSeekSec = null;
    try {
      slot.video.currentTime = clamped;
      slot.texture.needsUpdate = true;
    } catch {
      // Ignore seek errors on unloaded media elements
    }
    return true;
  };

  let crossfade = 1.0;
  let prevIsVideo = 0.0;
  let targetIsVideo = 0.0;
  let inactivePausedAfterCrossfade = true;
  let prevVideoSlotIndex = -1;

  const videoSlots: VideoSlot[] = EP07_ACT_VIDEOS.map((url, idx) => {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    // Only preload the initially active video slot to eliminate startup bandwidth contention
    video.preload = idx === activeActIndex && activeEpisode === 'ep07' && isVideoActive() ? 'auto' : 'none';
    video.crossOrigin = 'anonymous';
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');

    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;

    const slot: VideoSlot = { url, video, texture, hasError: false, pendingSeekSec: null };

    video.addEventListener('error', () => {
      slot.hasError = true;
      if (activeEpisode === 'ep07' && isVideoActive() && activeActIndex === idx) {
        transitionToResolvedTarget(false);
      }
    });

    video.addEventListener('loadedmetadata', () => {
      slot.hasError = false;
      applyPendingSeek(slot);
    });

    const onFrameAvailable = () => {
      slot.hasError = false;
      applyPendingSeek(slot);
      if (activeEpisode === 'ep07' && isVideoActive() && activeActIndex === idx) {
        slot.texture.needsUpdate = true;
        if (uniforms.uMap.value !== slot.texture) {
          transitionToResolvedTarget(uniforms.uMap.value === fallbackTex);
        }
        if (slot.video.paused) {
          slot.video.play().catch(() => {});
        }
      }
    };

    video.addEventListener('loadeddata', onFrameAvailable);
    video.addEventListener('canplay', onFrameAvailable);
    return slot;
  });

  const pauseInactiveVideos = () => {
    const activeVideoIdx = activeEpisode === 'ep07' && isVideoActive() ? activeActIndex : -1;
    for (let i = 0; i < videoSlots.length; i++) {
      if (i !== activeVideoIdx) {
        const slot = videoSlots[i];
        if (!slot.video.paused) {
          slot.video.pause();
        }
        if (slot.pendingSeekSec === null && !slot.hasError && slot.video.readyState >= 1 && slot.video.currentTime > 0.05) {
          try {
            slot.video.currentTime = 0;
          } catch {
            // Ignore seek errors on unloaded media elements
          }
        }
      }
    }
    prevVideoSlotIndex = -1;
  };

  let customMediaKind: 'none' | 'video' | 'image' = 'none';
  let customMediaLabel = '';
  let customMediaTex: THREE.Texture | null = null;
  let customVideoEl: HTMLVideoElement | null = null;

  const resolveCurrentTarget = (): { texture: THREE.Texture; isVideo: boolean } => {
    if (customMediaTex && customMediaKind !== 'none') {
      return { texture: customMediaTex, isVideo: customMediaKind === 'video' };
    }
    if (activeEpisode === 'ep08') {
      return { texture: ep08Tex, isVideo: false };
    }
    if (isVideoActive()) {
      const slot = videoSlots[activeActIndex];
      if (slot && isSlotReady(slot)) {
        return { texture: slot.texture, isVideo: true };
      }
    }
    return { texture: ep07Tex, isVideo: false };
  };

  const syncTargetPalette = (instant: boolean) => {
    const pal = activeEpisode === 'ep08' ? EP08_PALETTE : getPaletteForAct(activeActIndex);
    targetCenterCol.setHex(pal.center);
    targetLeftCol.setHex(pal.left);
    targetRightCol.setHex(pal.right);
    targetActTint.setHex(pal.tint);
    targetHighlightTrim = pal.highlightTrim;

    if (instant) {
      centerClashLight.color.copy(targetCenterCol);
      leftCyanWash.color.copy(targetLeftCol);
      rightGoldWash.color.copy(targetRightCol);
      uniforms.uActTint.value.copy(targetActTint);
      uniforms.uHighlightTrim.value = targetHighlightTrim;
    }
  };

  const transitionToResolvedTarget = (instant: boolean) => {
    const { texture: nextTex, isVideo: nextIsVideo } = resolveCurrentTarget();
    const nextIsVideoNum = nextIsVideo ? 1.0 : 0.0;

    if (uniforms.uMap.value === nextTex) {
      if (instant) {
        uniforms.uPrevMap.value = nextTex;
        crossfade = 1.0;
        uniforms.uCrossfade.value = 1.0;
        prevIsVideo = nextIsVideoNum;
        targetIsVideo = nextIsVideoNum;
        uniforms.uIsVideo.value = nextIsVideoNum;
        inactivePausedAfterCrossfade = true;
        pauseInactiveVideos();
      } else if (crossfade >= 0.999) {
        uniforms.uPrevMap.value = nextTex;
        uniforms.uIsVideo.value = nextIsVideoNum;
        prevIsVideo = nextIsVideoNum;
        targetIsVideo = nextIsVideoNum;
      }
      return;
    }

    prevVideoSlotIndex = videoSlots.findIndex((s) => s.texture === uniforms.uMap.value);

    if (instant || uniforms.uMap.value === fallbackTex) {
      uniforms.uPrevMap.value = nextTex;
      uniforms.uMap.value = nextTex;
      crossfade = 1.0;
      uniforms.uCrossfade.value = 1.0;
      prevIsVideo = nextIsVideoNum;
      targetIsVideo = nextIsVideoNum;
      uniforms.uIsVideo.value = nextIsVideoNum;
      inactivePausedAfterCrossfade = true;
      pauseInactiveVideos();
    } else {
      uniforms.uPrevMap.value = uniforms.uMap.value;
      uniforms.uMap.value = nextTex;
      crossfade = 0.0;
      uniforms.uCrossfade.value = 0.0;
      prevIsVideo = uniforms.uIsVideo.value;
      targetIsVideo = nextIsVideoNum;
      inactivePausedAfterCrossfade = false;
    }
  };

  const ensureActiveVideoPlaying = () => {
    if (activeEpisode !== 'ep07' || !isVideoActive()) return;
    const slot = videoSlots[activeActIndex];
    if (!slot || slot.hasError) return;
    if (slot.video.preload !== 'auto') {
      slot.video.preload = 'auto';
      if (slot.video.readyState === 0) slot.video.load();
    }
    if (slot.video.paused) {
      slot.video.play().catch(() => {});
    }
  };

  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const loadPlate = (url: string): Promise<THREE.Texture> =>
    new Promise((resolve) => {
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(16, maxAniso);
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        (err) => {
          console.error(`[StageEngine] Failed to load ${url}:`, err);
          resolve(fallbackTex);
        }
      );
    });

  const ensureEp08PlateLoaded = () => {
    if (ep08PlateRequested) return;
    ep08PlateRequested = true;
    void loadPlate(ASSETS.plates.ep08).then((tex) => {
      ep08Tex = tex;
      if (activeEpisode === 'ep08' && customMediaKind === 'none') {
        transitionToResolvedTarget(uniforms.uMap.value === fallbackTex);
      }
    });
  };

  const ensureCoasterBackdropLoaded = () => {
    if (coasterBgRequested) return;
    coasterBgRequested = true;
    loader.load(
      ASSETS.plates.coasterBackdrop,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(16, maxAniso);
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        uniforms.uCoasterBgMap.value = tex;
        uniforms.uCoasterBgLoaded.value = 1.0;
      },
      undefined,
      () => {
        uniforms.uCoasterBgLoaded.value = 0.0;
      }
    );
  };

  const setAct = (actIndex: number, instant = false) => {
    const nextIdx = clampActIndex(actIndex, EP07_ACT_VIDEOS.length);
    const changed = nextIdx !== activeActIndex;
    activeActIndex = nextIdx;
    if (changed) {
      prewarmedSlotIndex = -1;
    }
    syncTargetPalette(instant);
    if (activeEpisode === 'ep07') {
      if (changed && isVideoActive()) {
        const nextSlot = videoSlots[activeActIndex];
        if (nextSlot) {
          prepareSlotFromStart(nextSlot);
        }
      }
      ensureActiveVideoPlaying();
      transitionToResolvedTarget(instant);
    }
  };

  const setLedMode = (mode: LedVisualMode, instant = false): LedVisualMode => {
    ledMode = mode;
    const enteringCoaster = isCoasterVisualMode(mode);
    targetCoasterMix = enteringCoaster ? 1.0 : 0.0;
    if (enteringCoaster) {
      if (mode === 'coaster-hybrid') {
        ensureCoasterBackdropLoaded();
      }
      targetCoaster3DMix = mode === 'coaster-3d' ? 1.0 : 0.0;
      targetCoasterHybridMix = 1.0;
      if (instant || coasterMix < 0.02) {
        coaster3DMix = targetCoaster3DMix;
        uniforms.uCoaster3DMix.value = targetCoaster3DMix;
        coasterHybridMix = targetCoasterHybridMix;
        uniforms.uCoasterHybrid.value = targetCoasterHybridMix;
      }
    }
    if (instant) {
      coasterMix = targetCoasterMix;
      uniforms.uCoasterMix.value = targetCoasterMix;
    }

    if (enteringCoaster) {
      pauseInactiveVideos();
    } else if (activeEpisode === 'ep07') {
      if (mode === 'video') ensureActiveVideoPlaying();
      transitionToResolvedTarget(instant);
    } else {
      pauseInactiveVideos();
    }
    return ledMode;
  };

  const setCoaster3DTexture = (texture: THREE.Texture) => {
    uniforms.uCoaster3DMap.value = texture;
  };

  const isCoaster3DActive = (): boolean =>
    ledMode === 'coaster-3d' || (coasterMix > 0.002 && coaster3DMix > 0.002);

  const setVideoMode = (enabled: boolean, instant = false): boolean => {
    setLedMode(enabled ? 'video' : 'plate', instant);
    return isVideoActive();
  };

  const disposeCustomMedia = () => {
    if (customVideoEl) {
      customVideoEl.pause();
      customVideoEl.removeAttribute('src');
      customVideoEl.load();
      customVideoEl = null;
    }
    if (customMediaTex) {
      if (uniforms.uMap.value === customMediaTex) uniforms.uMap.value = fallbackTex;
      if (uniforms.uPrevMap.value === customMediaTex) uniforms.uPrevMap.value = fallbackTex;
      customMediaTex.dispose();
      customMediaTex = null;
    }
    customMediaKind = 'none';
    customMediaLabel = '';
  };

  const setCustomMedia = async (
    sourceUrl: string,
    kind: 'video' | 'image',
    label: string
  ): Promise<void> => {
    if (kind === 'image') {
      const tex = await new Promise<THREE.Texture>((resolve, reject) => {
        loader.load(
          sourceUrl,
          (loaded) => {
            loaded.colorSpace = THREE.SRGBColorSpace;
            loaded.anisotropy = Math.min(16, maxAniso);
            loaded.minFilter = THREE.LinearMipmapLinearFilter;
            loaded.magFilter = THREE.LinearFilter;
            loaded.wrapS = THREE.ClampToEdgeWrapping;
            loaded.wrapT = THREE.ClampToEdgeWrapping;
            loaded.needsUpdate = true;
            resolve(loaded);
          },
          undefined,
          () => reject(new Error('Failed to load custom LED image texture'))
        );
      });
      disposeCustomMedia();
      customMediaTex = tex;
      customMediaKind = 'image';
      customMediaLabel = label;
      setLedMode('plate', false);
      transitionToResolvedTarget(false);
      return;
    }

    const video = document.createElement('video');
    video.src = sourceUrl;
    video.crossOrigin = 'anonymous';
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        video.removeEventListener('loadeddata', onOk);
        video.removeEventListener('canplay', onOk);
        video.removeEventListener('error', onErr);
      };
      const onOk = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Failed to decode custom LED video'));
      };
      video.addEventListener('loadeddata', onOk);
      video.addEventListener('canplay', onOk);
      video.addEventListener('error', onErr);
      video.load();
    });

    const videoTex = new THREE.VideoTexture(video);
    videoTex.colorSpace = THREE.SRGBColorSpace;
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;
    videoTex.generateMipmaps = false;

    disposeCustomMedia();
    customVideoEl = video;
    customMediaTex = videoTex;
    customMediaKind = 'video';
    customMediaLabel = label;

    pauseInactiveVideos();
    await video.play().catch(() => {});
    setLedMode('video', false);
    transitionToResolvedTarget(false);
  };

  const clearCustomMedia = () => {
    disposeCustomMedia();
    ensureActiveVideoPlaying();
    transitionToResolvedTarget(false);
  };

  const seekActiveVideo = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const slot = videoSlots[activeActIndex];
    slot.pendingSeekSec = seconds;
    applyPendingSeek(slot);
  };

  const setEpisode = (episode: EpisodeId) => {
    activeEpisode = episode;
    const isEp08 = episode === 'ep08';
    uniforms.uEp08Mix.value = isEp08 ? 1.0 : 0.0;
    syncTargetPalette(true);
    if (isEp08) {
      ensureEp08PlateLoaded();
      transitionToResolvedTarget(true);
      pauseInactiveVideos();
    } else {
      ensureActiveVideoPlaying();
      transitionToResolvedTarget(true);
    }
  };

  const unlockVideoPlayback = () => {
    ensureActiveVideoPlaying();
    window.removeEventListener('pointerdown', unlockVideoPlayback);
    window.removeEventListener('keydown', unlockVideoPlayback);
  };
  window.addEventListener('pointerdown', unlockVideoPlayback, { passive: true });
  window.addEventListener('keydown', unlockVideoPlayback, { passive: true });

  if (activeEpisode === 'ep07' && isVideoActive()) {
    if (options.initialVideoTime !== undefined && Number.isFinite(options.initialVideoTime)) {
      seekActiveVideo(options.initialVideoTime);
    }
    ensureActiveVideoPlaying();
  }
  if (activeEpisode === 'ep08') {
    ensureEp08PlateLoaded();
  }
  if (ledMode === 'coaster-hybrid') {
    ensureCoasterBackdropLoaded();
  }

  const waitForInitialVideo = (): Promise<void> => {
    if (activeEpisode !== 'ep07' || !isVideoActive()) return Promise.resolve();
    const slot = videoSlots[activeActIndex];
    const hasInitialSeek =
      options.initialVideoTime !== undefined &&
      Number.isFinite(options.initialVideoTime) &&
      options.initialVideoTime > 0;
    if (slot.hasError) return Promise.resolve();

    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        slot.video.removeEventListener('loadedmetadata', onCheck);
        slot.video.removeEventListener('loadeddata', onCheck);
        slot.video.removeEventListener('canplay', onCheck);
        slot.video.removeEventListener('seeked', onCheck);
        slot.video.removeEventListener('error', finish);
        if (isSlotReady(slot)) slot.texture.needsUpdate = true;
        resolve();
      };
      const onCheck = () => {
        if (slot.hasError) {
          finish();
          return;
        }
        if (hasInitialSeek && slot.pendingSeekSec !== null && slot.video.readyState >= 1) {
          applyPendingSeek(slot);
        }
        if (isSlotReady(slot) && slot.pendingSeekSec === null && !slot.video.seeking) {
          finish();
        }
      };
      const timeoutId = window.setTimeout(finish, 4000);
      slot.video.addEventListener('loadedmetadata', onCheck);
      slot.video.addEventListener('loadeddata', onCheck);
      slot.video.addEventListener('canplay', onCheck);
      slot.video.addEventListener('seeked', onCheck);
      slot.video.addEventListener('error', finish);
      onCheck();
    });
  };

  const platesPromise = loadPlate(ASSETS.plates.ep07).then((tex07) => {
    ep07Tex = tex07;
    if (uniforms.uMap.value === fallbackTex) {
      transitionToResolvedTarget(true);
    }
  });

  const ready = Promise.all([platesPromise, waitForInitialVideo()]).then(() => {
    syncTargetPalette(true);
    transitionToResolvedTarget(true);
    ensureActiveVideoPlaying();
  });

  const update = (time: number, dt: number, audio?: AudioFrameState) => {
    const safeDt = Math.max(0.0001, Math.min(0.1, dt));
    const kick = audio ? audio.kick : 0.25;
    const kickHit = audio ? audio.kickHit : 0.0;
    const mid = audio ? audio.mid : 0.3;
    const high = audio ? audio.high : 0.22;
    const pitchHue = audio ? audio.pitchHue : 0.52;
    const toneEnergy = audio ? audio.toneEnergy : 0.24;

    uniforms.uTime.value = time;
    uniforms.uKick.value = kick;
    uniforms.uKickHit.value = kickHit;
    uniforms.uMid.value = mid;
    uniforms.uHigh.value = high;
    uniforms.uPitchHue.value = pitchHue;
    uniforms.uToneEnergy.value = toneEnergy;

    if (Math.abs(coasterMix - targetCoasterMix) > 0.0005) {
      const step = safeDt / CROSSFADE_DURATION;
      coasterMix =
        coasterMix < targetCoasterMix
          ? Math.min(targetCoasterMix, coasterMix + step)
          : Math.max(targetCoasterMix, coasterMix - step);
      uniforms.uCoasterMix.value = coasterMix * coasterMix * (3.0 - 2.0 * coasterMix);
    } else if (uniforms.uCoasterMix.value !== targetCoasterMix) {
      coasterMix = targetCoasterMix;
      uniforms.uCoasterMix.value = targetCoasterMix;
    }

    if (Math.abs(coaster3DMix - targetCoaster3DMix) > 0.0005) {
      const step3D = safeDt / 0.65;
      coaster3DMix =
        coaster3DMix < targetCoaster3DMix
          ? Math.min(targetCoaster3DMix, coaster3DMix + step3D)
          : Math.max(targetCoaster3DMix, coaster3DMix - step3D);
      uniforms.uCoaster3DMix.value = coaster3DMix * coaster3DMix * (3.0 - 2.0 * coaster3DMix);
    } else if (uniforms.uCoaster3DMix.value !== targetCoaster3DMix) {
      coaster3DMix = targetCoaster3DMix;
      uniforms.uCoaster3DMix.value = targetCoaster3DMix;
    }

    if (Math.abs(coasterHybridMix - targetCoasterHybridMix) > 0.0005) {
      const hybridStep = safeDt / 0.65;
      coasterHybridMix =
        coasterHybridMix < targetCoasterHybridMix
          ? Math.min(targetCoasterHybridMix, coasterHybridMix + hybridStep)
          : Math.max(targetCoasterHybridMix, coasterHybridMix - hybridStep);
      uniforms.uCoasterHybrid.value =
        coasterHybridMix * coasterHybridMix * (3.0 - 2.0 * coasterHybridMix);
    } else if (uniforms.uCoasterHybrid.value !== targetCoasterHybridMix) {
      coasterHybridMix = targetCoasterHybridMix;
      uniforms.uCoasterHybrid.value = targetCoasterHybridMix;
    }

    if (crossfade < 1.0) {
      crossfade = Math.min(1.0, crossfade + safeDt / CROSSFADE_DURATION);
      uniforms.uCrossfade.value = crossfade;
      const smoothCf = crossfade * crossfade * (3.0 - 2.0 * crossfade);
      uniforms.uIsVideo.value = THREE.MathUtils.lerp(prevIsVideo, targetIsVideo, smoothCf);

      if (crossfade >= 0.999) {
        crossfade = 1.0;
        uniforms.uCrossfade.value = 1.0;
        uniforms.uPrevMap.value = uniforms.uMap.value;
        uniforms.uIsVideo.value = targetIsVideo;
        if (!inactivePausedAfterCrossfade) {
          pauseInactiveVideos();
          inactivePausedAfterCrossfade = true;
        }
      }
    }

    if (customMediaKind === 'video' && customVideoEl && customMediaTex && !customVideoEl.paused) {
      customMediaTex.needsUpdate = true;
    } else if (activeEpisode === 'ep07' && isVideoActive()) {
      const activeSlot = videoSlots[activeActIndex];
      if (activeSlot && isSlotReady(activeSlot) && !activeSlot.video.paused) {
        activeSlot.texture.needsUpdate = true;

        if (autoAdvanceEnabled && videoSlots.length > 1 && !activeSlot.video.seeking) {
          const dur = activeSlot.video.duration;
          const cur = activeSlot.video.currentTime;
          if (Number.isFinite(dur) && dur > CROSSFADE_DURATION + 0.5) {
            const nextIdx = (activeActIndex + 1) % videoSlots.length;
            if (cur >= dur - CROSSFADE_DURATION - PREWARM_LEAD_SEC && prewarmedSlotIndex !== nextIdx) {
              prewarmedSlotIndex = nextIdx;
              prepareSlotFromStart(videoSlots[nextIdx]);
            }
            if (cur >= dur - CROSSFADE_DURATION && crossfade >= 0.99) {
              const nextSlot = videoSlots[nextIdx];
              nextSlot.pendingSeekSec = null;
              prepareSlotFromStart(nextSlot);
              activeActIndex = nextIdx;
              prewarmedSlotIndex = -1;
              syncTargetPalette(false);
              ensureActiveVideoPlaying();
              transitionToResolvedTarget(false);
              options.onAutoAdvanceAct?.(nextIdx);
            }
          }
        }
      }
      if (
        crossfade < 0.999 &&
        prevVideoSlotIndex >= 0 &&
        prevVideoSlotIndex !== activeActIndex
      ) {
        const prevSlot = videoSlots[prevVideoSlotIndex];
        if (prevSlot && isSlotReady(prevSlot) && !prevSlot.video.paused) {
          prevSlot.texture.needsUpdate = true;
        }
      }
    }

    const colorLerp = 1.0 - Math.exp(-safeDt * 3.5);
    const activeCoaster = uniforms.uCoasterMix.value;
    if (activeCoaster > 0.002) {
      sampleCoasterPalette(pitchHue, coasterCenterCol, coasterLeftCol, coasterRightCol, kick, toneEnergy);
      blendedCenterCol.copy(targetCenterCol).lerp(coasterCenterCol, activeCoaster);
      blendedLeftCol.copy(targetLeftCol).lerp(coasterLeftCol, activeCoaster);
      blendedRightCol.copy(targetRightCol).lerp(coasterRightCol, activeCoaster);
      centerClashLight.color.lerp(blendedCenterCol, colorLerp);
      leftCyanWash.color.lerp(blendedLeftCol, colorLerp);
      rightGoldWash.color.lerp(blendedRightCol, colorLerp);
    } else {
      centerClashLight.color.lerp(targetCenterCol, colorLerp);
      leftCyanWash.color.lerp(targetLeftCol, colorLerp);
      rightGoldWash.color.lerp(targetRightCol, colorLerp);
    }
    uniforms.uActTint.value.lerp(targetActTint, colorLerp);
    uniforms.uHighlightTrim.value = THREE.MathUtils.lerp(
      uniforms.uHighlightTrim.value,
      targetHighlightTrim,
      colorLerp
    );

    const coasterEnergyBoost = activeCoaster * (0.14 + toneEnergy * 0.22 + kickHit * 0.16);
    const pulse = 1.0 + 0.05 * Math.sin(time * 3.1) + kick * 0.16 + coasterEnergyBoost;
    const scale = activeEpisode === 'ep08' && activeCoaster < 0.5 ? 0.72 : 1.0;
    centerClashLight.intensity = 26 * pulse * scale;
    leftCyanWash.intensity =
      21 * (1.0 + 0.05 * Math.sin(time * 2.4 + 0.8) + kick * 0.12 + coasterEnergyBoost * 0.85) * scale;
    rightGoldWash.intensity =
      19 * (1.0 + 0.05 * Math.cos(time * 2.7) + kick * 0.1 + coasterEnergyBoost * 0.85) * scale;
  };

  return {
    group,
    screenMesh,
    ready,
    setEpisode,
    setAct,
    setLedMode,
    getLedMode: () => ledMode,
    isCoaster3DActive,
    setCoaster3DTexture,
    setVideoMode,
    isVideoMode: () => isVideoActive(),
    setCustomMedia,
    clearCustomMedia,
    getCustomMediaInfo: () => ({ label: customMediaLabel, kind: customMediaKind }),
    seekActiveVideo,
    update
  };
}
