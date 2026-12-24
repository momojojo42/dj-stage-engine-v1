import { ASSETS } from '../config/assets';
import type { AudioFrameState } from '../types/stage';

export type { AudioFrameState };

export interface AudioEngineController {
  readonly isPlaying: boolean;
  readonly sourceName: string;
  togglePlay: () => Promise<boolean>;
  play: () => Promise<boolean>;
  pause: () => void;
  loadFile: (file: File) => Promise<boolean>;
  update: (timeSec: number, dtSec: number) => AudioFrameState;
  dispose: () => void;
}

export function createAudioEngine(defaultUrl: string = ASSETS.audio.demoMix): AudioEngineController {
  const audioEl = new Audio();
  audioEl.src = defaultUrl;
  audioEl.crossOrigin = 'anonymous';
  audioEl.loop = true;
  audioEl.preload = 'metadata';

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let sourceNode: MediaElementAudioSourceNode | null = null;
  let freqData: Uint8Array<ArrayBuffer> | null = null;
  let timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  const waveform = new Float32Array(64);
  let activeObjectUrl: string | null = null;

  let isPlaying = false;
  let sourceName = 'demo_mix.mp3';

  // Smoothed band envelopes
  let smoothKick = 0.25;
  let smoothMid = 0.3;
  let smoothHigh = 0.22;
  let smoothEnergy = 0.26;
  let kickHitEnv = 0;

  // Pitch/chroma & melodic tone reactivity
  let smoothPitchHue = 0.52;
  let smoothToneEnergy = 0.24;
  let prevMelodicPeak = 0;
  let prevPeakBin = -1;

  // Uplifting 4-chord festival progression (electric cyan -> neon violet -> hot magenta -> solar gold)
  const SYNTH_CHORD_HUES = [0.52, 0.78, 0.9, 0.11] as const;

  const lerpHue = (current: number, target: number, alpha: number): number => {
    const diff = (((target - current + 0.5) % 1) + 1) % 1 - 0.5;
    return (((current + diff * alpha) % 1) + 1) % 1;
  };

  // Rolling baseline for real-time transient & drop detection
  let avgKick = 0.28;
  let avgEnergy = 0.28;
  let lastDropTime = -10;
  let lastSynthDropBar = -1;
  let bpmPhase = 0;

  const ensureAudioGraph = () => {
    if (audioCtx) return;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtxCtor();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.76;

    sourceNode = audioCtx.createMediaElementSource(audioEl);
    sourceNode.connect(analyser);
    analyser.connect(audioCtx.destination);

    freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    timeDomainData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
  };

  audioEl.addEventListener('play', () => {
    isPlaying = true;
  });
  audioEl.addEventListener('pause', () => {
    isPlaying = false;
  });
  audioEl.addEventListener('ended', () => {
    isPlaying = false;
  });

  const play = async (): Promise<boolean> => {
    try {
      ensureAudioGraph();
      if (audioCtx && audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      await audioEl.play();
      isPlaying = true;
      return true;
    } catch (err) {
      console.warn('[StageAudio] Unable to start audio playback:', err);
      isPlaying = false;
      return false;
    }
  };

  const pause = (): void => {
    audioEl.pause();
    isPlaying = false;
  };

  const togglePlay = async (): Promise<boolean> => {
    if (isPlaying) {
      pause();
      return false;
    }
    return play();
  };

  const loadFile = async (file: File): Promise<boolean> => {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
    activeObjectUrl = URL.createObjectURL(file);
    sourceName = file.name;
    audioEl.src = activeObjectUrl;
    audioEl.currentTime = 0;
    return play();
  };

  const averageBins = (data: Uint8Array, startBin: number, endBin: number): number => {
    const lo = Math.max(0, Math.min(data.length - 1, startBin));
    const hi = Math.max(lo, Math.min(data.length - 1, endBin));
    let sum = 0;
    for (let i = lo; i <= hi; i++) {
      sum += data[i];
    }
    return sum / ((hi - lo + 1) * 255);
  };

  const state: AudioFrameState = {
    kick: 0.25,
    mid: 0.3,
    high: 0.22,
    energy: 0.26,
    kickHit: 0,
    pitchHue: 0.52,
    toneEnergy: 0.24,
    dropTrigger: false,
    bpmPhase: 0,
    waveform,
    isPlaying: false,
    sourceName
  };

  const update = (timeSec: number, dtSec: number): AudioFrameState => {
    const safeDt = Math.max(0.0001, Math.min(0.08, dtSec));
    let dropTrigger = false;

    if (isPlaying && analyser && freqData && timeDomainData && audioCtx && audioCtx.state === 'running') {
      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeDomainData);

      // Downsample live 1024-sample Web Audio time-domain wavelength into 64 normalized floats (-1..+1)
      const tdLen = timeDomainData.length;
      const stride = Math.max(1, Math.floor(tdLen / waveform.length));
      for (let i = 0; i < waveform.length; i++) {
        const start = i * stride;
        let acc = 0;
        let peak = 0;
        for (let k = 0; k < stride; k++) {
          const sample = (timeDomainData[start + k] - 128) / 128;
          acc += sample;
          if (Math.abs(sample) > Math.abs(peak)) peak = sample;
        }
        const avg = acc / stride;
        const blended = avg * 0.65 + peak * 0.35;
        const clamped = Math.max(-1, Math.min(1, blended * 1.45));
        waveform[i] += (clamped - waveform[i]) * 0.65;
      }

      const binHz = audioCtx.sampleRate / analyser.fftSize;

      // Sub-bass & Kick: 20Hz..135Hz
      const rawKick = averageBins(freqData, Math.max(1, Math.floor(25 / binHz)), Math.ceil(135 / binHz));
      // Mids (synths, vocals, snares): 240Hz..2200Hz
      const rawMid = averageBins(freqData, Math.floor(240 / binHz), Math.ceil(2200 / binHz));
      // Highs (hats, air, risers): 4000Hz..14000Hz
      const rawHigh = averageBins(freqData, Math.floor(4000 / binHz), Math.ceil(14000 / binHz));

      // Melodic Pitch/Chroma scan: 180Hz..1800Hz strongest peak bin -> chromatic pitch class (0..1)
      const melLo = Math.max(1, Math.min(freqData.length - 1, Math.floor(180 / binHz)));
      const melHi = Math.max(melLo, Math.min(freqData.length - 1, Math.ceil(1800 / binHz)));
      let peakVal = 0;
      let peakBin = melLo;
      let melSum = 0;
      for (let i = melLo; i <= melHi; i++) {
        const v = freqData[i];
        melSum += v;
        if (v > peakVal) {
          peakVal = v;
          peakBin = i;
        }
      }
      const melAvg = melSum / (Math.max(1, melHi - melLo + 1) * 255);
      const peakNorm = peakVal / 255;

      // Sub-bin parabolic refinement around spectral peak
      let refinedBin = peakBin;
      if (peakBin > melLo && peakBin < melHi) {
        const left = freqData[peakBin - 1];
        const center = freqData[peakBin];
        const right = freqData[peakBin + 1];
        const denom = left - 2 * center + right;
        if (Math.abs(denom) > 1e-4) {
          refinedBin = peakBin + Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denom));
        }
      }
      const peakHz = Math.max(180, refinedBin * binHz);
      const semitonesFromA4 = 12 * Math.log2(peakHz / 440);
      const pitchClass = (((semitonesFromA4 % 12) + 12) % 12) / 12;

      if (peakNorm > 0.16) {
        const hueFollow = 1 - Math.exp(-safeDt * (3.2 + peakNorm * 4.8));
        smoothPitchHue = lerpHue(smoothPitchHue, pitchClass, hueFollow);
      }

      const melodicJump = Math.max(0, peakNorm - prevMelodicPeak);
      const binShiftBoost =
        prevPeakBin >= 0 && Math.abs(peakBin - prevPeakBin) >= 2 && peakNorm > 0.24 ? 0.26 : 0;
      const tonalProminence = Math.max(0, peakNorm - melAvg * 1.15);
      const targetToneEnergy = Math.min(
        1,
        melodicJump * 3.1 + tonalProminence * 1.35 + binShiftBoost + smoothMid * 0.2
      );
      const toneAttack = 1 - Math.exp(-safeDt * 22);
      const toneRelease = 1 - Math.exp(-safeDt * 6.5);
      smoothToneEnergy +=
        (targetToneEnergy - smoothToneEnergy) *
        (targetToneEnergy > smoothToneEnergy ? toneAttack : toneRelease);
      const peakTrack = 1 - Math.exp(-safeDt * 8.5);
      prevMelodicPeak += (peakNorm - prevMelodicPeak) * peakTrack;
      prevPeakBin = peakBin;

      // Gentle perceptual curve for punchy festival visuals
      const targetKick = Math.min(1, Math.pow(Math.max(0, rawKick * 1.18), 1.35));
      const targetMid = Math.min(1, Math.pow(Math.max(0, rawMid * 1.35), 1.12));
      const targetHigh = Math.min(1, Math.pow(Math.max(0, rawHigh * 1.75), 1.05));
      const targetEnergy = Math.min(1, targetKick * 0.48 + targetMid * 0.34 + targetHigh * 0.18);

      const attack = 1 - Math.exp(-safeDt * 24);
      const release = 1 - Math.exp(-safeDt * 7.5);
      smoothKick += (targetKick - smoothKick) * (targetKick > smoothKick ? attack : release);
      smoothMid += (targetMid - smoothMid) * (targetMid > smoothMid ? attack : release);
      smoothHigh += (targetHigh - smoothHigh) * (targetHigh > smoothHigh ? attack : release);
      smoothEnergy += (targetEnergy - smoothEnergy) * (1 - Math.exp(-safeDt * 6));

      avgKick += (smoothKick - avgKick) * (1 - Math.exp(-safeDt * 1.4));
      avgEnergy += (smoothEnergy - avgEnergy) * (1 - Math.exp(-safeDt * 0.7));

      const kickDelta = targetKick - avgKick;
      if (kickDelta > 0.14 && targetKick > 0.42) {
        kickHitEnv = Math.max(kickHitEnv, Math.min(1, kickDelta * 3.1));
      } else {
        kickHitEnv *= Math.exp(-safeDt * 11.5);
      }

      // Trigger celebratory drop pyro on heavy energy + kick spikes (cooldown 3.8s)
      if (
        timeSec - lastDropTime > 3.8 &&
        targetKick > 0.72 &&
        smoothEnergy > avgEnergy + 0.14 &&
        smoothEnergy > 0.56
      ) {
        dropTrigger = true;
        lastDropTime = timeSec;
      }

      bpmPhase += safeDt * ((130 / 60) * Math.PI * 2);
    } else {
      // Smooth realistic 130 BPM Baile Funk tamborzão synth-clock fallback
      const bps = 130 / 60;
      const beatTotal = timeSec * bps;
      const beatFrac = beatTotal - Math.floor(beatTotal);
      const barBeat = beatTotal % 4.0;

      const kickPulse = (pos: number, width: number, weight: number) => {
        const d = ((barBeat - pos) % 4 + 4) % 4;
        return Math.exp(-d * width) * weight;
      };

      const rawKick = Math.min(
        1,
        Math.max(
          kickPulse(0.0, 7.2, 0.96),
          kickPulse(0.75, 9.5, 0.76),
          kickPulse(1.5, 8.2, 0.88),
          kickPulse(2.0, 7.8, 0.72),
          kickPulse(2.75, 9.2, 0.82),
          kickPulse(3.5, 9.8, 0.68)
        )
      );

      const rawMid =
        0.34 +
        0.26 * Math.sin(timeSec * bps * Math.PI * 0.5) * 0.5 +
        0.28 * Math.exp(-(((barBeat - 1.0 + 4) % 2) * 5.2)) +
        0.16 * (0.5 + 0.5 * Math.sin(timeSec * 1.4));

      const sixteenth = (beatTotal * 4.0) % 1.0;
      const rawHigh =
        0.2 + 0.44 * Math.exp(-sixteenth * 9.0) + 0.14 * (0.5 + 0.5 * Math.cos(timeSec * 3.7));

      const rawEnergy = Math.min(1, rawKick * 0.5 + rawMid * 0.32 + rawHigh * 0.18);

      const blend = 1 - Math.exp(-safeDt * 18);
      smoothKick += (rawKick - smoothKick) * blend;
      smoothMid += (Math.min(1, rawMid) - smoothMid) * blend;
      smoothHigh += (Math.min(1, rawHigh) - smoothHigh) * blend;
      smoothEnergy += (rawEnergy - smoothEnergy) * blend;

      kickHitEnv = Math.exp(-beatFrac * 9.0) * 0.92;
      bpmPhase = beatTotal * Math.PI * 2;

      // Uplifting 4-chord festival progression stepping every 2 bars (8 beats per chord)
      const chordIdx = ((Math.floor(beatTotal / 8) % SYNTH_CHORD_HUES.length) + SYNTH_CHORD_HUES.length) % SYNTH_CHORD_HUES.length;
      const targetChordHue = SYNTH_CHORD_HUES[chordIdx];
      smoothPitchHue = lerpHue(smoothPitchHue, targetChordHue, 1 - Math.exp(-safeDt * 3.2));

      const chordBeat = ((beatTotal % 8) + 8) % 8;
      const synthChordPulse = Math.max(
        Math.exp(-chordBeat * 4.2) * 1.0,
        Math.exp(-(((barBeat + 4) % 4) * 5.8)) * 0.84,
        Math.exp(-(((barBeat - 1.5 + 4) % 4) * 6.4)) * 0.72,
        Math.exp(-(((barBeat - 3.0 + 4) % 4) * 6.8)) * 0.66
      );
      const rawToneEnergy = Math.min(1, 0.14 + synthChordPulse * 0.86);
      smoothToneEnergy += (rawToneEnergy - smoothToneEnergy) * blend;

      const dropBar = Math.floor(beatTotal / 16);
      if (dropBar > lastSynthDropBar && beatTotal > 1.0) {
        lastSynthDropBar = dropBar;
        dropTrigger = true;
      }

      // Crisp 64-sample musical multi-harmonic fallback wavelength (kick + synth lead + hi-hat ripple)
      const waveAmp = 0.28 + smoothKick * 0.42 + smoothToneEnergy * 0.26;
      const phaseScroll = timeSec * 11.5;
      const leadFreq = 3.0 + Math.floor(chordIdx) * 0.75;
      for (let i = 0; i < waveform.length; i++) {
        const t = i / (waveform.length - 1);
        const envelope = Math.sin(t * Math.PI);
        const kickSub = Math.sin(t * Math.PI * 4.0 - phaseScroll * 0.75) * (0.48 + smoothKick * 0.52);
        const synthLead = Math.sin(t * Math.PI * 2.0 * leadFreq - phaseScroll * 1.55 + smoothPitchHue * 6.28318) * (0.30 + smoothMid * 0.35);
        const hiHatRipple = Math.sin(t * Math.PI * 22.0 + phaseScroll * 3.1) * (0.10 + smoothHigh * 0.24);
        const val = (kickSub + synthLead + hiHatRipple) * waveAmp * (0.45 + 0.55 * envelope);
        waveform[i] = Math.max(-1, Math.min(1, val));
      }
    }

    state.kick = smoothKick;
    state.mid = smoothMid;
    state.high = smoothHigh;
    state.energy = smoothEnergy;
    state.kickHit = kickHitEnv;
    state.pitchHue = smoothPitchHue;
    state.toneEnergy = smoothToneEnergy;
    state.dropTrigger = dropTrigger;
    state.bpmPhase = bpmPhase;
    state.isPlaying = isPlaying;
    state.sourceName = sourceName;
    return state;
  };

  const dispose = () => {
    pause();
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  return {
    get isPlaying() {
      return isPlaying;
    },
    get sourceName() {
      return sourceName;
    },
    togglePlay,
    play,
    pause,
    loadFile,
    update,
    dispose
  };
}
