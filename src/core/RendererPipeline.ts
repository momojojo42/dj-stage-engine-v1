import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface PipelineController {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  render: (time: number) => void;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  dispose: () => void;
}

const HdrSanitizeShader = {
  uniforms: {
    tDiffuse: { value: null }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = texel.rgb;
      if (any(isnan(c)) || any(isinf(c))) {
        c = vec3(0.0);
      }
      gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(8.0)), 1.0);
    }
  `
};

const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.016 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;

    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle cool-midnight shadow / clean warm highlight cinema balance (in linear HDR before ACES)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.0, 0.28, lum);
      float highMask = smoothstep(0.45, 1.35, lum);
      col *= mix(vec3(1.0), vec3(0.95, 0.99, 1.06), shadowMask * 0.35);
      col *= mix(vec3(1.0), vec3(1.03, 1.01, 0.97), highMask * 0.25);

      // Gentle optical cinema lens vignette
      vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
      float dist = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.92, dist) * uVignette;
      col *= vig;

      // Whisper-fine animated film grain (scaled gently so dark shadows stay clean)
      float grain = (rand(vUv * 950.0 + fract(uTime * 17.3)) - 0.5) * uGrain;
      col = max(vec3(0.0), col + grain * (0.35 + 0.65 * clamp(lum, 0.0, 1.0)));

      gl_FragColor = vec4(col, texel.a);
    }
  `
};

export function createRendererPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): PipelineController {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  // Detect safe HDR render target support; avoid multisampled HalfFloat FBOs which fail completeness on ANGLE/Chromium
  const supportsHalfFloatFbo =
    renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float'));

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.floor(width * pixelRatio),
    Math.floor(height * pixelRatio),
    {
      type: supportsHalfFloatFbo ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: 0
    }
  );

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Firewall against any possible NaN/Inf pixel before UnrealBloomPass mip blur
  const sanitizePass = new ShaderPass(HdrSanitizeShader);
  composer.addPass(sanitizePass);

  // Strictly selective UnrealBloomPass (threshold 0.86 -> zero whiteout on mechs/clouds)
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.42,
    0.38,
    0.86
  );
  composer.addPass(bloomPass);

  const cinemaGradePass = new ShaderPass(CinemaGradeShader);
  composer.addPass(cinemaGradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const setSize = (w: number, h: number, dpr: number) => {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    composer.setPixelRatio(dpr);
    composer.setSize(safeW, safeH);
    bloomPass.resolution.set(safeW, safeH);
  };

  const render = (time: number) => {
    cinemaGradePass.uniforms.uTime.value = time;
    composer.render();
  };

  const dispose = () => {
    renderTarget.dispose();
    composer.dispose();
  };

  return { composer, bloomPass, render, setSize, dispose };
}
