import type { AudioFrameState } from '../types/stage';

export interface StageWaveformOverlay {
  render: (audio: AudioFrameState) => void;
  clear: () => void;
  dispose: () => void;
}

const SAMPLE_COUNT = 64;
const BAR_COUNT = 44;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function createStageWaveformOverlay(canvas: HTMLCanvasElement | null): StageWaveformOverlay {
  if (!canvas) {
    return {
      render: () => {},
      clear: () => {},
      dispose: () => {}
    };
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      render: () => {},
      clear: () => {},
      dispose: () => {}
    };
  }

  const smoothWave = new Float32Array(SAMPLE_COUNT);
  const echoWave = new Float32Array(SAMPLE_COUNT);
  let cssWidth = 760;
  let cssHeight = 68;
  let dpr = 1;
  let phase = 0;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const nextWidth = Math.max(240, Math.round(rect.width || canvas.clientWidth || 760));
    const nextHeight = Math.max(44, Math.round(rect.height || canvas.clientHeight || 68));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);

    if (
      nextWidth === cssWidth &&
      nextHeight === cssHeight &&
      nextDpr === dpr &&
      canvas.width === Math.round(nextWidth * nextDpr) &&
      canvas.height === Math.round(nextHeight * nextDpr)
    ) {
      return;
    }

    cssWidth = nextWidth;
    cssHeight = nextHeight;
    dpr = nextDpr;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
  };

  resize();

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  } else {
    window.addEventListener('resize', resize);
  }

  const drawSpline = (
    samples: Float32Array,
    width: number,
    midY: number,
    amplitudeScale: number,
    invert: boolean
  ) => {
    const count = samples.length;
    const stepX = width / (count - 1);
    const sign = invert ? -1 : 1;

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      // Taper cleanly toward both horizontal edges so the wave dissolves organically
      const edgeTaper = Math.sin(t * Math.PI);
      const x = i * stepX;
      const y = midY + samples[i] * amplitudeScale * sign * (0.18 + 0.82 * edgeTaper);

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        const prevX = (i - 1) * stepX;
        const prevT = (i - 1) / (count - 1);
        const prevTaper = Math.sin(prevT * Math.PI);
        const prevY = midY + samples[i - 1] * amplitudeScale * sign * (0.18 + 0.82 * prevTaper);
        const ctrlX = (prevX + x) * 0.5;
        const ctrlY = (prevY + y) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, ctrlX, ctrlY);
      }
    }
    ctx.lineTo(width, midY);
    ctx.stroke();
  };

  const render = (audio: AudioFrameState) => {
    resize();
    const width = cssWidth;
    const height = cssHeight;
    const midY = height * 0.5;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const src = audio.waveform;
    const kickBoost = clamp(audio.kickHit * 0.36 + audio.drums * 0.22 + audio.subBass * 0.18, 0, 0.78);
    const vocalLift = clamp(audio.vocals * 0.28, 0, 0.28);
    const energy = clamp(audio.energy, 0.08, 1);
    const liveGain = audio.isPlaying ? 1.0 : 0.68;
    phase += 0.065 + energy * 0.055;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const raw = i < src.length ? src[i] : 0;
      const t = i / (SAMPLE_COUNT - 1);
      // Subtle harmonic breathing so the wave always feels alive even during quiet intros
      const harmonic =
        Math.sin(t * Math.PI * 5.0 - phase) * (0.06 + audio.mid * 0.12 + vocalLift * 0.35) +
        Math.sin(t * Math.PI * 11.0 + phase * 1.4) * (0.03 + audio.high * 0.1);
      const target = clamp((raw * 0.92 + harmonic) * liveGain, -1, 1);

      smoothWave[i] += (target - smoothWave[i]) * 0.34;
      echoWave[i] += (smoothWave[i] - echoWave[i]) * 0.14;
    }

    const accentHue = Math.round(((audio.pitchHue * 360) % 360 + 360) % 360);
    const centerLightness = Math.round(78 + vocalLift * 45);
    const warmGoldMix = clamp(0.45 + audio.mid * 0.35 + vocalLift * 0.55, 0.35, 0.96);

    const primaryGrad = ctx.createLinearGradient(0, 0, width, 0);
    primaryGrad.addColorStop(0.0, 'rgba(34, 211, 238, 0.0)');
    primaryGrad.addColorStop(0.14, 'rgba(34, 211, 238, 0.92)');
    primaryGrad.addColorStop(0.5, `hsla(${accentHue}, 92%, ${centerLightness}%, 0.98)`);
    primaryGrad.addColorStop(0.86, `rgba(251, 191, 36, ${warmGoldMix.toFixed(2)})`);
    primaryGrad.addColorStop(1.0, 'rgba(251, 191, 36, 0.0)');

    const glowGrad = ctx.createLinearGradient(0, 0, width, 0);
    glowGrad.addColorStop(0.0, 'rgba(34, 211, 238, 0.0)');
    glowGrad.addColorStop(0.18, `rgba(34, 211, 238, ${(0.2 + kickBoost * 0.24).toFixed(2)})`);
    glowGrad.addColorStop(0.5, `hsla(${accentHue}, 95%, 70%, ${(0.24 + kickBoost * 0.28).toFixed(2)})`);
    glowGrad.addColorStop(0.82, `rgba(245, 158, 11, ${(0.2 + kickBoost * 0.22).toFixed(2)})`);
    glowGrad.addColorStop(1.0, 'rgba(245, 158, 11, 0.0)');

    const echoGrad = ctx.createLinearGradient(0, 0, width, 0);
    echoGrad.addColorStop(0.0, 'rgba(245, 158, 11, 0.0)');
    echoGrad.addColorStop(0.2, 'rgba(251, 191, 36, 0.42)');
    echoGrad.addColorStop(0.5, 'rgba(240, 253, 255, 0.44)');
    echoGrad.addColorStop(0.8, 'rgba(34, 211, 238, 0.46)');
    echoGrad.addColorStop(1.0, 'rgba(34, 211, 238, 0.0)');

    // 1. Delicate center horizon filament
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width * 0.08, midY);
    ctx.lineTo(width * 0.92, midY);
    ctx.stroke();

    // 2. Subtle mirrored spectral micro-filaments
    const maxAmp = height * (0.34 + kickBoost * 0.14);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    for (let b = 0; b < BAR_COUNT; b++) {
      const u = b / (BAR_COUNT - 1);
      const sampleIdx = Math.min(SAMPLE_COUNT - 1, Math.round(u * (SAMPLE_COUNT - 1)));
      const edgeTaper = Math.sin(u * Math.PI);
      const mag = Math.abs(smoothWave[sampleIdx]);
      const barHalf = Math.max(1.2, (mag * 0.85 + audio.kick * 0.18) * maxAmp * edgeTaper);
      const x = width * (0.06 + u * 0.88);
      const alpha = (0.1 + mag * 0.26) * edgeTaper;

      ctx.strokeStyle =
        u < 0.5
          ? `rgba(34, 211, 238, ${alpha.toFixed(3)})`
          : `rgba(251, 191, 36, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x, midY - barHalf);
      ctx.lineTo(x, midY + barHalf);
      ctx.stroke();
    }

    // 3. Soft atmospheric bloom pass (no expensive canvas shadowBlur)
    ctx.lineJoin = 'round';
    ctx.strokeStyle = glowGrad;
    ctx.lineWidth = 7.5 + audio.kickHit * 3.5;
    drawSpline(smoothWave, width, midY, maxAmp, false);

    // 4. Mirrored sub-harmonic echo spline
    ctx.strokeStyle = echoGrad;
    ctx.lineWidth = 1.4;
    drawSpline(echoWave, width, midY, maxAmp * 0.62, true);

    // 5. Crisp luminous foreground music wave spline
    ctx.strokeStyle = primaryGrad;
    ctx.lineWidth = 2.2 + audio.kickHit * 0.7;
    drawSpline(smoothWave, width, midY, maxAmp, false);

    ctx.restore();
  };

  const clear = () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  };

  const dispose = () => {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    } else {
      window.removeEventListener('resize', resize);
    }
  };

  return { render, clear, dispose };
}
