import * as THREE from 'three';
import { STAGE_BOUNDS } from '../config/constants';
import { setReflectorVisibility } from '../core/GeometryOptimizer';
import type { AudioFrameState, WebcamPipConfig } from '../types/stage';

export const DEFAULT_WEBCAM_PIP_CONFIG: WebcamPipConfig = {
  active: false,
  frameStyle: 'rounded',
  mirror: true,
  scale: 1.0,
  offsetY: 0.0,
  chromaKeyEnabled: false,
  chromaKeyColor: '#00d148',
  chromaTolerance: 0.28,
  chromaSmoothness: 0.12
};

export interface WebcamBoothPlaneController {
  group: THREE.Group;
  start: () => Promise<boolean>;
  stop: () => void;
  setVisible: (visible: boolean) => void;
  setConfig: (partial: Partial<WebcamPipConfig>) => WebcamPipConfig;
  getConfig: () => WebcamPipConfig;
  update: (timeSec: number, audio?: AudioFrameState) => void;
  dispose: () => void;
}

/**
 * Real-DJ Live Webcam / Green-Screen Chroma-Key 3D Plane positioned cleanly behind
 * the DJ booth decks so creators can mix live inside the virtual 3D festival stage.
 */
export function createWebcamBoothPlane(): WebcamBoothPlaneController {
  const group = new THREE.Group();
  group.name = 'WebcamBoothPlaneGroup';
  group.visible = false;

  const config: WebcamPipConfig = { ...DEFAULT_WEBCAM_PIP_CONFIG };
  const baseY = STAGE_BOUNDS.boothHeight + 0.72;
  const baseZ = STAGE_BOUNDS.boothZ - 0.56;

  let stream: MediaStream | null = null;
  let videoEl: HTMLVideoElement | null = null;
  let videoTexture: THREE.VideoTexture | null = null;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null as THREE.Texture | null },
      uVideoAspect: { value: 16 / 9 },
      uMirror: { value: 1.0 },
      uFrameStyle: { value: 0.0 }, // 0 = rounded, 1 = circle, 2 = cutout
      uChromaEnabled: { value: 0.0 },
      uChromaColor: { value: new THREE.Color(config.chromaKeyColor) },
      uChromaTolerance: { value: config.chromaTolerance },
      uChromaSmoothness: { value: config.chromaSmoothness },
      uVocalGlow: { value: 0.0 },
      uBorderColor: { value: new THREE.Color('#38f8ff') }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uVideoAspect;
      uniform float uMirror;
      uniform float uFrameStyle;
      uniform float uChromaEnabled;
      uniform vec3 uChromaColor;
      uniform float uChromaTolerance;
      uniform float uChromaSmoothness;
      uniform float uVocalGlow;
      uniform vec3 uBorderColor;
      varying vec2 vUv;

      // Convert linear/sRGB color to perceptual CbCr chroma coordinates for stable green-screen keying
      vec2 rgbToCbCr(vec3 c) {
        float cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
        float cr = 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
        return vec2(cb, cr);
      }

      float roundedRectSdf(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      void main() {
        vec2 uv = vUv;
        if (uMirror > 0.5) {
          uv.x = 1.0 - uv.x;
        }

        // Aspect-correct center cover mapping onto 1.25:1 portrait/broadcast plane
        float planeAspect = 1.28;
        vec2 sampleUv = uv;
        if (uVideoAspect > planeAspect) {
          float scaleX = planeAspect / max(0.2, uVideoAspect);
          sampleUv.x = (uv.x - 0.5) * scaleX + 0.5;
        } else {
          float scaleY = uVideoAspect / planeAspect;
          sampleUv.y = (uv.y - 0.5) * scaleY + 0.5;
        }

        vec4 tex = texture2D(uMap, clamp(sampleUv, 0.002, 0.998));
        vec3 col = tex.rgb;
        float alpha = 1.0;

        // Frame shaping (rounded broadcast portrait, circle medallion, or soft-edge green-screen cutout)
        vec2 centered = vUv - 0.5;
        float borderGlow = 0.0;
        if (uFrameStyle < 0.5) {
          float d = roundedRectSdf(centered, vec2(0.47, 0.47), 0.075);
          alpha *= 1.0 - smoothstep(-0.008, 0.008, d);
          borderGlow = (1.0 - smoothstep(0.0, 0.018, abs(d + 0.004))) * 0.55;
        } else if (uFrameStyle < 1.5) {
          vec2 cp = vec2(centered.x * 1.12, centered.y);
          float d = length(cp) - 0.47;
          alpha *= 1.0 - smoothstep(-0.01, 0.01, d);
          borderGlow = (1.0 - smoothstep(0.0, 0.018, abs(d + 0.004))) * 0.65;
        } else {
          float edgeX = smoothstep(0.0, 0.06, vUv.x) * smoothstep(0.0, 0.06, 1.0 - vUv.x);
          float edgeY = smoothstep(0.0, 0.05, vUv.y) * smoothstep(0.0, 0.07, 1.0 - vUv.y);
          alpha *= edgeX * edgeY;
        }

        // Real-time chroma-key green-screen removal + gentle green spill suppression
        if (uChromaEnabled > 0.5) {
          vec2 keyCbCr = rgbToCbCr(uChromaColor);
          vec2 pxCbCr = rgbToCbCr(col);
          float dist = distance(pxCbCr, keyCbCr);
          float keyMask = smoothstep(
            uChromaTolerance,
            uChromaTolerance + max(0.02, uChromaSmoothness),
            dist
          );
          alpha *= keyMask;
          // Suppress green spill along silhouette fringe
          float spill = clamp((col.g - max(col.r, col.b)) * 1.6, 0.0, 1.0) * (1.0 - keyMask * 0.65);
          col.g -= spill * 0.35;
        }

        if (alpha < 0.02) discard;

        // Subtle warm vocal rim lift + broadcast edge accent
        col = col * (0.96 + uVocalGlow * 0.14) + uBorderColor * borderGlow * (0.65 + uVocalGlow * 0.45);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const planeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 1.5), material);
  planeMesh.name = 'WebcamBoothVideoMesh';
  planeMesh.position.set(0, baseY, baseZ);
  setReflectorVisibility(planeMesh, false);
  group.add(planeMesh);

  const syncUniforms = () => {
    material.uniforms.uMirror.value = config.mirror ? 1.0 : 0.0;
    material.uniforms.uFrameStyle.value =
      config.frameStyle === 'circle' ? 1.0 : config.frameStyle === 'cutout' ? 2.0 : 0.0;
    material.uniforms.uChromaEnabled.value = config.chromaKeyEnabled ? 1.0 : 0.0;
    material.uniforms.uChromaColor.value.set(config.chromaKeyColor);
    material.uniforms.uChromaTolerance.value = config.chromaTolerance;
    material.uniforms.uChromaSmoothness.value = config.chromaSmoothness;
    planeMesh.scale.setScalar(config.scale);
    planeMesh.position.y = baseY + config.offsetY;
  };
  syncUniforms();

  const stop = () => {
    config.active = false;
    group.visible = false;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      stream = null;
    }
    if (videoEl) {
      videoEl.pause();
      videoEl.srcObject = null;
      videoEl = null;
    }
    if (videoTexture) {
      videoTexture.dispose();
      videoTexture = null;
    }
    material.uniforms.uMap.value = null;
  };

  const start = async (): Promise<boolean> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Webcam capture is unavailable in this browser context.');
    }
    stop();

    const nextStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: 'user'
      },
      audio: false
    });

    const nextVideo = document.createElement('video');
    nextVideo.srcObject = nextStream;
    nextVideo.muted = true;
    nextVideo.playsInline = true;
    await nextVideo.play();

    const tex = new THREE.VideoTexture(nextVideo);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    stream = nextStream;
    videoEl = nextVideo;
    videoTexture = tex;
    material.uniforms.uMap.value = tex;
    const vw = nextVideo.videoWidth || 1280;
    const vh = nextVideo.videoHeight || 720;
    material.uniforms.uVideoAspect.value = vw / Math.max(1, vh);

    nextStream.getVideoTracks()[0]?.addEventListener('ended', stop);
    config.active = true;
    group.visible = true;
    syncUniforms();
    return true;
  };

  const setConfig = (partial: Partial<WebcamPipConfig>): WebcamPipConfig => {
    if (partial.frameStyle) config.frameStyle = partial.frameStyle;
    if (typeof partial.mirror === 'boolean') config.mirror = partial.mirror;
    if (typeof partial.scale === 'number') config.scale = THREE.MathUtils.clamp(partial.scale, 0.65, 1.55);
    if (typeof partial.offsetY === 'number') {
      config.offsetY = THREE.MathUtils.clamp(partial.offsetY, -0.35, 0.45);
    }
    if (typeof partial.chromaKeyEnabled === 'boolean') config.chromaKeyEnabled = partial.chromaKeyEnabled;
    if (typeof partial.chromaKeyColor === 'string') config.chromaKeyColor = partial.chromaKeyColor;
    if (typeof partial.chromaTolerance === 'number') {
      config.chromaTolerance = THREE.MathUtils.clamp(partial.chromaTolerance, 0.05, 0.65);
    }
    if (typeof partial.chromaSmoothness === 'number') {
      config.chromaSmoothness = THREE.MathUtils.clamp(partial.chromaSmoothness, 0.02, 0.3);
    }
    syncUniforms();
    return { ...config };
  };

  return {
    group,
    start,
    stop,
    setVisible: (visible: boolean) => {
      group.visible = visible && config.active;
    },
    setConfig,
    getConfig: () => ({ ...config }),
    update: (_timeSec: number, audio?: AudioFrameState) => {
      if (!group.visible || !videoEl) return;
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        material.uniforms.uVideoAspect.value = videoEl.videoWidth / videoEl.videoHeight;
      }
      material.uniforms.uVocalGlow.value = audio ? audio.vocals : 0.15;
    },
    dispose: () => {
      stop();
      planeMesh.geometry.dispose();
      material.dispose();
    }
  };
}
