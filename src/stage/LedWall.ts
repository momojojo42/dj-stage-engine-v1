import * as THREE from 'three';
import { ASSETS } from '../config/assets';
import { STAGE_BOUNDS } from '../config/constants';
import { mergeStaticMeshGroup } from '../core/GeometryOptimizer';
import type { AudioFrameState, EpisodeId, LedVisualMode } from '../types/stage';
import { ROLLER_COASTER_GLSL, sampleCoasterPalette } from './shaders/rollerCoasterShader';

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
  seekActiveVideo: (seconds: number) => void;
  update: (time: number, dt: number, audio?: AudioFrameState) => void;
}

interface ActLightingPalette {
  center: number;
  left: number;
  right: number;
  tint: number;
  highlightTrim: number;
}

interface VideoSlot {
  url: string;
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
  hasError: boolean;
  pendingSeekSec: number | null;
}

const EP07_ACT_VIDEOS: readonly string[] = ASSETS.videos.ep07Acts;

const ACT_BOUNCE_PALETTES: readonly ActLightingPalette[] = [
  // Scene 1: Distant Signals — Midnight cyan
  { center: 0x66ebff, left: 0x16d0ff, right: 0x387cff, tint: 0xf4fbff, highlightTrim: 0.0 },
  // Scene 2: Behind The Glass — Tense cyan-to-crimson glass tension
  { center: 0xff6680, left: 0x22e4ff, right: 0xff284c, tint: 0xfbf4f8, highlightTrim: 0.0 },
  // Scene 3: Teaming Up — Intense crimson red-alert firewall
  { center: 0xff4054, left: 0xff1638, right: 0xff6e38, tint: 0xfff3f5, highlightTrim: 0.0 },
  // Scene 4: Breaking Free — Explosive turquoise + molten-gold drop
  { center: 0xfff2c8, left: 0x20f8ff, right: 0xffb438, tint: 0xfffdf6, highlightTrim: 0.0 },
  // Scene 5: Fingertip Union — Radiant golden sunrise (highlight shoulder trim preserves rich sunrise clouds)
  { center: 0xffe296, left: 0xffb446, right: 0xffcf6a, tint: 0xfff8ea, highlightTrim: 0.05 },
  // Scene 6: Shared Horizon — Twilight dusk cooling back into midnight cyan
  { center: 0x9ad4ff, left: 0x38c2ff, right: 0xd888ff, tint: 0xf5f7ff, highlightTrim: 0.0 }
];

const EP08_PALETTE: ActLightingPalette = {
  center: 0xfff0dc,
  left: 0x5ce1ff,
  right: 0xff7eb8,
  tint: 0xffffff,
  highlightTrim: 0.0
};

const CROSSFADE_DURATION = 0.95;
const PREWARM_LEAD_SEC = 1.6;

function getPaletteForAct(actIndex: number): ActLightingPalette {
  const count = ACT_BOUNCE_PALETTES.length;
  const safe = ((Math.round(actIndex) % count) + count) % count;
  return ACT_BOUNCE_PALETTES[safe];
}

function buildCurvedArcGeometry(
  radius: number,
  centerZ: number,
  halfAngle: number,
  bottomY: number,
  topY: number,
  segX: number,
  segY: number,
  invertFacing = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const y = bottomY + (topY - bottomY) * v;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const theta = -halfAngle + u * (halfAngle * 2);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      positions.push(radius * sinT, y, centerZ - radius * cosT);
      normals.push(invertFacing ? sinT : -sinT, 0, invertFacing ? -cosT : cosT);
      uvs.push(u, v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      if (invertFacing) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildCurvedStripCap(
  innerR: number,
  outerR: number,
  centerZ: number,
  halfAngle: number,
  y: number,
  segX: number,
  faceUp: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const ny = faceUp ? 1 : -1;

  for (let ix = 0; ix <= segX; ix++) {
    const u = ix / segX;
    const theta = -halfAngle + u * (halfAngle * 2);
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    positions.push(innerR * sinT, y, centerZ - innerR * cosT);
    normals.push(0, ny, 0);
    positions.push(outerR * sinT, y, centerZ - outerR * cosT);
    normals.push(0, ny, 0);
  }

  for (let ix = 0; ix < segX; ix++) {
    const i0 = ix * 2;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const i3 = i0 + 3;
    if (faceUp) {
      indices.push(i0, i2, i3, i0, i3, i1);
    } else {
      indices.push(i0, i3, i2, i0, i1, i3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function clampActIndex(actIndex: number): number {
  if (!Number.isFinite(actIndex)) return 0;
  return THREE.MathUtils.clamp(Math.round(actIndex), 0, EP07_ACT_VIDEOS.length - 1);
}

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

  const fallbackTex = new THREE.DataTexture(new Uint8Array([8, 12, 20, 255]), 1, 1, THREE.RGBAFormat);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;
  fallbackTex.needsUpdate = true;

  let ep07Tex: THREE.Texture = fallbackTex;
  let ep08Tex: THREE.Texture = fallbackTex;
  let activeEpisode: EpisodeId = options.initialEpisode ?? 'ep07';
  let activeActIndex = clampActIndex(options.initialAct ?? 0);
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

  const uniforms = {
    uMap: { value: fallbackTex as THREE.Texture },
    uPrevMap: { value: fallbackTex as THREE.Texture },
    uCrossfade: { value: 1.0 },
    uIsVideo: { value: 0.0 },
    uCoasterMix: { value: coasterMix },
    uCoaster3DMix: { value: coaster3DMix },
    uCoaster3DMap: { value: (options.coaster3DTexture ?? fallbackTex) as THREE.Texture },
    uCoasterHybrid: { value: coasterHybridMix },
    uCoasterBgMap: { value: fallbackTex as THREE.Texture },
    uCoasterBgLoaded: { value: 0.0 },
    uActTint: { value: new THREE.Color(initialPalette.tint) },
    uHighlightTrim: { value: initialPalette.highlightTrim },
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uKickHit: { value: 0.0 },
    uMid: { value: 0.3 },
    uHigh: { value: 0.22 },
    uPitchHue: { value: 0.52 },
    uToneEnergy: { value: 0.24 },
    uEp08Mix: { value: activeEpisode === 'ep08' ? 1.0 : 0.0 }
  };

  const screenMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform sampler2D uPrevMap;
      uniform float uCrossfade;
      uniform float uIsVideo;
      uniform float uCoasterMix;
      uniform float uCoaster3DMix;
      uniform sampler2D uCoaster3DMap;
      uniform float uCoasterHybrid;
      uniform sampler2D uCoasterBgMap;
      uniform float uCoasterBgLoaded;
      uniform vec3 uActTint;
      uniform float uHighlightTrim;
      uniform float uTime;
      uniform float uKick;
      uniform float uKickHit;
      uniform float uMid;
      uniform float uHigh;
      uniform float uPitchHue;
      uniform float uToneEnergy;
      uniform float uEp08Mix;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      ${ROLLER_COASTER_GLSL}

      void main() {
        vec3 texLinear = mix(
          texture2D(uPrevMap, vUv).rgb,
          texture2D(uMap, vUv).rgb,
          smoothstep(0.0, 1.0, uCrossfade)
        );
        float lum = dot(texLinear, vec3(0.2126, 0.7152, 0.0722));
        float ep08 = clamp(uEp08Mix, 0.0, 1.0);
        float videoMix = clamp(uIsVideo, 0.0, 1.0);

        // EP.07 Static Plate
        vec3 ep07PlateBase = texLinear * (0.87 + uKick * 0.045);
        float hotMask = smoothstep(0.58, 0.96, lum);
        vec2 clashDiff = (vUv - vec2(0.50, 0.54)) * vec2(1.45, 1.0);
        float clashFocus = exp(-dot(clashDiff, clashDiff) * 5.2);
        float pulse = 1.0 + 0.07 * sin(uTime * 3.1) + uKick * 0.16;
        vec3 ep07PlateColor = ep07PlateBase + texLinear * (hotMask * 0.50 + clashFocus * hotMask * 0.56 * pulse);

        // EP.07 Live AI Story Video (with Act IV peak highlight shoulder trim for rich sunrise clouds)
        float trim = clamp(uHighlightTrim, 0.0, 0.15);
        vec3 ep07VideoBase = texLinear * uActTint * (0.84 - trim + uKick * 0.04);
        float videoHot = smoothstep(0.66, 0.98, lum) * max(0.0, 0.36 - trim * 1.4);
        vec3 ep07VideoColor = ep07VideoBase + texLinear * videoHot;

        vec3 ep07Color = mix(ep07PlateColor, ep07VideoColor, videoMix);

        // EP.08 Sunlit Pastel Cloud Cat Cafe
        vec3 ep08Color = texLinear * (0.76 + uKick * 0.032);
        float rainbowBand = smoothstep(0.70, 0.98, lum) * 0.08;
        ep08Color += texLinear * rainbowBand * (0.85 + 0.15 * sin(uTime * 4.2 + vUv.x * 12.0));

        float flicker = 0.988 + 0.012 * sin(uTime * 19.0 + vUv.x * 14.0);
        vec3 color = mix(ep07Color, ep08Color, ep08) * flicker;

        if (uCoasterMix > 0.002) {
          float c3d = clamp(uCoaster3DMix, 0.0, 1.0);
          vec3 coasterColor;
          if (c3d > 0.998) {
            vec3 raw3D = texture2D(uCoaster3DMap, vUv).rgb;
            coasterColor = raw3D * 0.92 / (vec3(1.0) + raw3D * 0.14);
          } else {
            vec3 coaster2D = renderRollerCoaster(
              vUv,
              uTime,
              uKick,
              uKickHit,
              uMid,
              uHigh,
              uPitchHue,
              uToneEnergy,
              uCoasterHybrid,
              uCoasterBgMap,
              uCoasterBgLoaded
            );
            if (c3d > 0.002) {
              vec3 raw3D = texture2D(uCoaster3DMap, vUv).rgb;
              vec3 coaster3D = raw3D * 0.92 / (vec3(1.0) + raw3D * 0.14);
              coasterColor = mix(coaster2D, coaster3D, c3d);
            } else {
              coasterColor = coaster2D;
            }
          }
          color = mix(color, coasterColor * flicker, clamp(uCoasterMix, 0.0, 1.0));
        }

        // Touring LED cabinet seams (24x12) + anti-aliased LED pixel-pitch micro-grid
        float brightScreenMix = max(ep08, clamp(uCoasterMix, 0.0, 1.0));
        vec2 cabGrid = fract(vUv * vec2(24.0, 12.0));
        float seamX = smoothstep(0.0, 0.012, cabGrid.x) * smoothstep(0.0, 0.012, 1.0 - cabGrid.x);
        float seamY = smoothstep(0.0, 0.016, cabGrid.y) * smoothstep(0.0, 0.016, 1.0 - cabGrid.y);
        float cabinetSeam = mix(mix(0.91, 0.95, brightScreenMix), 1.0, seamX * seamY);

        vec2 pixelCoord = vUv * vec2(740.0, 370.0);
        vec2 fw = fwidth(pixelCoord);
        float gridFade = 1.0 - smoothstep(0.28, 0.85, max(fw.x, fw.y));
        vec2 cell = fract(pixelCoord);
        float dotMask = smoothstep(0.05, 0.22, cell.x) * smoothstep(0.05, 0.22, 1.0 - cell.x)
          * smoothstep(0.06, 0.24, cell.y) * smoothstep(0.06, 0.24, 1.0 - cell.y);
        float ledPitch = mix(1.0, 0.78 + 0.22 * dotMask, gridFade * 0.50);

        float microSheen = 0.990 + 0.010 * sin(vUv.y * 620.0);
        float edgeX = smoothstep(0.0, 0.012, vUv.x) * smoothstep(0.0, 0.012, 1.0 - vUv.x);
        float edgeY = smoothstep(0.0, 0.016, vUv.y) * smoothstep(0.0, 0.016, 1.0 - vUv.y);
        float bezelMask = mix(0.48, 1.0, edgeX * edgeY);

        color *= cabinetSeam * ledPitch * microSheen * bezelMask;

        float camDist = length(cameraPosition - vWorldPos);
        float fd = camDist * 0.0036;
        float fogFactor = 1.0 - exp(-(fd * fd));
        vec3 fogTint = mix(vec3(0.010, 0.018, 0.034), vec3(0.06, 0.12, 0.24), brightScreenMix);
        color = mix(color, fogTint, clamp(fogFactor * mix(0.28, 0.14, brightScreenMix), 0.0, 0.28));

        gl_FragColor = vec4(color, 1.0);
      }
    `,
    side: THREE.FrontSide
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

  // Merge ALL static touring cabinet backing, plinth, bezel, cap & side bars into 2 draw calls!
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

  // --- Dynamic Muted Looping HTML5 Story Video Clips (6x10s = 60s) + Dual-Texture Crossfade ---
  const autoAdvanceEnabled = options.autoAdvance !== false;
  let prewarmedSlotIndex = -1;

  const isSlotReady = (slot: VideoSlot): boolean =>
    !slot.hasError && slot.video.readyState >= 2 && slot.video.videoWidth > 0;

  const prepareSlotFromStart = (slot: VideoSlot) => {
    if (slot.hasError) return;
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
    video.preload = 'auto';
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
        // Pre-park inactive clips at frame 0 so the next scene loop starts cleanly with zero seek stutter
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

  const resolveCurrentTarget = (): { texture: THREE.Texture; isVideo: boolean } => {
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
    if (slot && !slot.hasError && slot.video.paused) {
      slot.video.play().catch(() => {});
    }
  };

  const setAct = (actIndex: number, instant = false) => {
    const nextIdx = clampActIndex(actIndex);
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
      targetCoaster3DMix = mode === 'coaster-3d' ? 1.0 : 0.0;
      targetCoasterHybridMix = 1.0;
      // If fading in from non-coaster mode, snap 3D/2D selector immediately to target option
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
      // Pause all EP.07 MP4 videos to save decode budget while coaster world runs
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

  if (activeEpisode === 'ep07' && isVideoActive()) {
    if (options.initialVideoTime !== undefined && Number.isFinite(options.initialVideoTime)) {
      seekActiveVideo(options.initialVideoTime);
    }
    ensureActiveVideoPlaying();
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

  const loadOptionalBackdrop = (url: string): Promise<void> =>
    new Promise((resolve) => {
      loader.load(
        url,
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
          resolve();
        },
        undefined,
        () => {
          // Automatic graceful fallback to Option A pure math when backdrop asset is absent
          uniforms.uCoasterBgLoaded.value = 0.0;
          resolve();
        }
      );
    });

  const platesPromise = Promise.all([
    loadPlate(ASSETS.plates.ep07),
    loadPlate(ASSETS.plates.ep08),
    loadOptionalBackdrop(ASSETS.plates.coasterBackdrop)
  ]).then(([tex07, tex08]) => {
    ep07Tex = tex07;
    ep08Tex = tex08;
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

    // Smooth 0.95s coaster crossfade & crisp 0.65s A/B hybrid crossfade
    if (Math.abs(coasterMix - targetCoasterMix) > 0.0005) {
      const step = safeDt / CROSSFADE_DURATION;
      coasterMix =
        coasterMix < targetCoasterMix
          ? Math.min(targetCoasterMix, coasterMix + step)
          : Math.max(targetCoasterMix, coasterMix - step);
      const smoothCoaster = coasterMix * coasterMix * (3.0 - 2.0 * coasterMix);
      uniforms.uCoasterMix.value = smoothCoaster;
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
      const smooth3D = coaster3DMix * coaster3DMix * (3.0 - 2.0 * coaster3DMix);
      uniforms.uCoaster3DMix.value = smooth3D;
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
      const smoothHybrid = coasterHybridMix * coasterHybridMix * (3.0 - 2.0 * coasterHybridMix);
      uniforms.uCoasterHybrid.value = smoothHybrid;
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

    if (activeEpisode === 'ep07' && isVideoActive()) {
      const activeSlot = videoSlots[activeActIndex];
      if (activeSlot && isSlotReady(activeSlot) && !activeSlot.video.paused) {
        activeSlot.texture.needsUpdate = true;

        // Seamless video-end auto-advance across the 6x10s = 60s looping story arc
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
    seekActiveVideo,
    update
  };
}
