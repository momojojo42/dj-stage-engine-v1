import * as THREE from 'three';
import { COMMON_GLSL } from './coasterShaders';

/**
 * Dual Razor-Crisp Luminous Holographic Optical Soundwave Filament Shader.
 * Displaces vertically up to ±2.4m along local track up from the 64-sample audio.waveform texture,
 * rendering an incandescent hot core filament + twin harmonic hairlines + silky translucent
 * cyan (#1CF2FF) -> solar gold (#FFD859) -> coral-magenta (#FF5490) optical energy aura.
 */
export function createWaveformRibbonMaterial(waveTex: THREE.DataTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uWaveTex: { value: waveTex },
      uTrainU: { value: 0.145 },
      uTime: { value: 0 },
      uKick: { value: 0.25 },
      uKickHit: { value: 0 },
      uPitchHue: { value: 0.52 },
      uToneEnergy: { value: 0.24 }
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uWaveTex;
      uniform float uTrainU;
      uniform float uTime;
      uniform float uKick;
      uniform float uToneEnergy;

      attribute vec3 aTrackUp;
      attribute float aRibbonSide;

      varying vec2 vUv;
      varying float vWaveVal;
      varying float vFocus;
      varying float vSide;

      void main() {
        vUv = uv;
        vSide = aRibbonSide;

        // Signed circular distance ahead of the train (-0.5..+0.5)
        float relU = fract(uv.x - uTrainU + 0.5) - 0.5;

        // Dramatic holographic focus ahead (+44% of track) & behind (-18%), plus sleek loop baseline
        float nearTrain = smoothstep(-0.20, -0.02, relU) * (1.0 - smoothstep(0.28, 0.46, relU));
        float focus = clamp(0.28 + nearTrain * 0.72, 0.0, 1.0);
        vFocus = focus;

        // Sample 64-sample live audio waveform crisply along the track ahead & behind the train
        float sampleCoord = fract((relU + 0.20) * 2.65 + (aRibbonSide > 0.0 ? 0.0 : 0.12));
        float rawTex = texture2D(uWaveTex, vec2(sampleCoord, 0.5)).r * 2.0 - 1.0;

        // Smooth musical carrier preserves graceful harmonic wave motion during quiet intros
        float carrier = sin(relU * 54.0 - uTime * 7.2 + aRibbonSide * 0.9) * 0.24
                      + sin(relU * 108.0 + uTime * 11.4) * 0.10;
        float combinedWave = clamp(rawTex * 1.65 + carrier * (0.45 + uToneEnergy * 0.55), -1.0, 1.0);
        vWaveVal = combinedWave;

        // Bold vertical displacement up to ±2.4m driven by the live music wavelength
        float amp = (1.55 + uKick * 0.52 + uToneEnergy * 0.45) * (0.48 + 0.52 * nearTrain);
        float verticalDisp = clamp(combinedWave * amp * 1.38, -2.4, 2.4);

        vec3 displaced = position + aTrackUp * verticalDisp;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uKickHit;
      uniform float uPitchHue;
      uniform float uToneEnergy;

      varying vec2 vUv;
      varying float vWaveVal;
      varying float vFocus;
      varying float vSide;

      ${COMMON_GLSL}

      void main() {
        // Cross-section distance from filament centerline (0 at core, 1 at edge)
        float distCenter = abs(vUv.y - 0.5) * 2.0;

        // Razor-crisp incandescent core + delicate twin harmonic hairlines + silky translucent aura
        float hotCore = exp(-distCenter * distCenter * 48.0);
        float harmonicOffset = 0.28 + 0.14 * sin(vUv.x * 96.0 - uTime * 9.5 + vSide * 1.6);
        float dHarm = abs(distCenter - harmonicOffset);
        float hairline = exp(-dHarm * dHarm * 135.0) * 0.62;
        float silkyAura = exp(-distCenter * distCenter * 4.4);
        float edgeFade = 1.0 - smoothstep(0.65, 1.0, distCenter);

        // Luminous holographic spectrum: electric cyan -> solar gold -> coral-magenta
        vec3 colCyan  = cToLin(vec3(0.110, 0.949, 1.000)); // #1CF2FF
        vec3 colGold  = cToLin(vec3(1.000, 0.847, 0.349)); // #FFD859
        vec3 colCoral = cToLin(vec3(1.000, 0.329, 0.565)); // #FF5490
        vec3 colCore  = cToLin(vec3(1.000, 0.992, 0.930));

        float gradT = fract(vUv.x * 3.4 - uTime * 0.26 + vSide * 0.16 + uPitchHue * 0.35 + vWaveVal * 0.22);
        vec3 auraCol;
        if (gradT < 0.333) {
          auraCol = mix(colCyan, colGold, gradT * 3.0);
        } else if (gradT < 0.666) {
          auraCol = mix(colGold, colCoral, (gradT - 0.333) * 3.0);
        } else {
          auraCol = mix(colCoral, colCyan, (gradT - 0.666) * 3.0);
        }

        // Traveling harmonic energy pulses + micro optical interference shimmer along the ribbon
        float pulseWave = pow(max(0.5 + 0.5 * sin(vUv.x * 135.0 - uTime * 15.5 + vSide * 1.2), 0.0001), 4.0);
        float holoScan = 0.86 + 0.14 * sin(vUv.x * 420.0 + uTime * 22.0);
        float energyBoost = abs(vWaveVal) * 0.42 + uKickHit * 0.44 + uToneEnergy * 0.32 + pulseWave * 0.34;

        float filamentMask = clamp(hotCore + hairline * 0.65, 0.0, 1.0);
        vec3 finalCol = mix(auraCol, colCore, clamp(filamentMask * 0.82 + pulseWave * hotCore * 0.25, 0.0, 0.95));
        finalCol *= (0.96 + energyBoost * 0.58) * holoScan;

        // Crisp opaque-hot filament floating inside a gossamer translucent optical sheath
        float alpha = clamp(
          (hotCore * 0.96 + hairline * 0.58 + silkyAura * 0.32) * edgeFade * vFocus * (0.86 + uKickHit * 0.22),
          0.0,
          0.95
        );
        if (alpha < 0.015) discard;

        gl_FragColor = vec4(finalCol, alpha);
      }
    `
  });
}

/**
 * Toneplay Sleek Gossamer Optical Rainbow Light-Halo Shader.
 * Renders translucent Fresnel-edged iridescent prism light-halos with delicate star-glints
 * that flare vividly on kickHit & toneEnergy — zero thick opaque plastic hoop artifacts!
 */
export function createToneplayRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uKickHit: { value: 0 },
      uPitchHue: { value: 0.52 },
      uToneEnergy: { value: 0.24 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec3 vInstCol;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #ifdef USE_INSTANCING_COLOR
          vInstCol = instanceColor;
        #else
          vInstCol = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uKickHit;
      uniform float uPitchHue;
      uniform float uToneEnergy;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      varying vec3 vInstCol;

      ${COMMON_GLSL}

      void main() {
        vec3 N = normalize(vNormal);
        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.0001);

        // Gossamer Fresnel optical edge: crystal-clear translucent interior, luminous prism silhouette
        float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
        float fresnelRim = pow(max(1.0 - ndotv, 0.0001), 2.15);
        float innerVeil = pow(max(1.0 - ndotv, 0.0001), 0.85) * 0.14;

        // Chromatic spectral dispersion spiraling delicately around the light-halo
        float arcAngle = vUv.x * 6.2831853;
        float spectrumT = fract(vUv.x * 1.15 + vUv.y * 0.35 - uTime * 0.32 + uPitchHue * 0.38 + (1.0 - ndotv) * 0.16);
        vec3 prism = cRainbow(spectrumT);
        vec3 hotStar = cToLin(vec3(1.00, 0.98, 0.88));

        // Delicate spiraling caustic filament + twinkling optical star-glints along the ring arc
        float causticLine = pow(max(0.5 + 0.5 * sin(arcAngle * 4.0 - uTime * 4.6 + vUv.y * 6.2831853), 0.0001), 6.0);
        float starGlint = pow(max(0.5 + 0.5 * sin(arcAngle * 6.0 + uTime * 3.1), 0.0001), 18.0)
                        * pow(max(0.5 + 0.5 * cos(vUv.y * 6.2831853 - uTime * 2.4), 0.0001), 6.0);

        float flareEnergy = 1.0 + uToneEnergy * 0.55 + uKickHit * 0.72;
        vec3 haloCol = mix(prism, hotStar, clamp(fresnelRim * 0.46 + starGlint * 0.85 + causticLine * 0.25, 0.0, 0.94));
        haloCol = haloCol * vInstCol * (0.95 + fresnelRim * 0.75 + starGlint * 1.45) * flareEnergy;

        // Sleek translucent optical opacity (gossamer center ~0.07, crisp luminous rim ~0.72..0.88 on beat)
        float alpha = clamp(
          (innerVeil + fresnelRim * 0.68 + causticLine * 0.18 + starGlint * 0.62)
          * (0.76 + uToneEnergy * 0.22 + uKickHit * 0.28),
          0.0,
          0.88
        );
        // Subtle far-distance atmospheric fade
        alpha *= 1.0 - smoothstep(145.0, 260.0, dist) * 0.55;
        if (alpha < 0.012) discard;

        gl_FragColor = vec4(haloCol, alpha);
      }
    `
  });
}

/** Alias preserving compatibility with portal naming conventions. */
export const createToneplayPortalMaterial = createToneplayRingMaterial;

/**
 * Custom Star-Sparkle Point Shader for the Coaster Train Wind Trail.
 * Eliminates giant white square PointsMaterial blocks via gl_PointCoord radial star-sparkle glow,
 * warm golden-peach (#FFE48A) -> iridescent cyan (#8CEEFF) tint, tasteful 5..11px size, 100% NaN-safe!
 */
export function createTrainSparkleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0.85 },
      uTime: { value: 0 }
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPosition.z, 2.0);

        // Subtle perspective scaling strictly clamped to tasteful 5..11px (never giant blocks!)
        float scaledSize = aSize * (24.0 / dist);
        gl_PointSize = clamp(scaledSize, 5.0, 11.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;

      ${COMMON_GLSL}

      void main() {
        vec2 p = gl_PointCoord - vec2(0.5);
        float d = length(p);
        if (d > 0.5) discard;

        float core = exp(-d * d * 22.0);
        float halo = exp(-d * d * 6.0) * 0.45;
        float crossStar = (exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.2)
                         + exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.2)) * 0.34;
        float glow = clamp(core + halo + crossStar, 0.0, 1.0);

        vec3 linCol = cToLin(vColor);
        vec3 hotCol = mix(linCol, cToLin(vec3(1.0, 0.99, 0.92)), core * 0.55);
        float alpha = glow * clamp(vAlpha, 0.0, 1.0) * uOpacity;
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(hotCol * alpha, alpha);
      }
    `
  });
}
