import * as THREE from 'three';
import { ROLLER_COASTER_GLSL } from '../shaders/rollerCoasterShader';
import type { ActLightingPalette } from './ledPalettes';

export interface LedScreenUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uMap: { value: THREE.Texture };
  uPrevMap: { value: THREE.Texture };
  uCrossfade: { value: number };
  uIsVideo: { value: number };
  uCoasterMix: { value: number };
  uCoaster3DMix: { value: number };
  uCoaster3DMap: { value: THREE.Texture };
  uCoasterHybrid: { value: number };
  uCoasterBgMap: { value: THREE.Texture };
  uCoasterBgLoaded: { value: number };
  uActTint: { value: THREE.Color };
  uHighlightTrim: { value: number };
  uTime: { value: number };
  uKick: { value: number };
  uKickHit: { value: number };
  uMid: { value: number };
  uHigh: { value: number };
  uPitchHue: { value: number };
  uToneEnergy: { value: number };
  uEp08Mix: { value: number };
}

export function createLedScreenMaterial(params: {
  fallbackTex: THREE.Texture;
  coaster3DTexture?: THREE.Texture;
  initialPalette: ActLightingPalette;
  coasterMix: number;
  coaster3DMix: number;
  coasterHybridMix: number;
  isEp08: boolean;
}): { material: THREE.ShaderMaterial; uniforms: LedScreenUniforms } {
  const uniforms: LedScreenUniforms = {
    uMap: { value: params.fallbackTex },
    uPrevMap: { value: params.fallbackTex },
    uCrossfade: { value: 1.0 },
    uIsVideo: { value: 0.0 },
    uCoasterMix: { value: params.coasterMix },
    uCoaster3DMix: { value: params.coaster3DMix },
    uCoaster3DMap: { value: params.coaster3DTexture ?? params.fallbackTex },
    uCoasterHybrid: { value: params.coasterHybridMix },
    uCoasterBgMap: { value: params.fallbackTex },
    uCoasterBgLoaded: { value: 0.0 },
    uActTint: { value: new THREE.Color(params.initialPalette.tint) },
    uHighlightTrim: { value: params.initialPalette.highlightTrim },
    uTime: { value: 0 },
    uKick: { value: 0.25 },
    uKickHit: { value: 0.0 },
    uMid: { value: 0.3 },
    uHigh: { value: 0.22 },
    uPitchHue: { value: 0.52 },
    uToneEnergy: { value: 0.24 },
    uEp08Mix: { value: params.isEp08 ? 1.0 : 0.0 }
  };

  const material = new THREE.ShaderMaterial({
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

  return { material, uniforms };
}
