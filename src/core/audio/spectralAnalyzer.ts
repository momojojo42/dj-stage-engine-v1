import type { AudioReactivityConfig } from '../../types/stage';

const SYNTH_CHORD_HUES = [0.52, 0.78, 0.9, 0.11] as const;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerpHue(current: number, target: number, alpha: number): number {
  const diff = (((target - current + 0.5) % 1) + 1) % 1 - 0.5;
  return (((current + diff * alpha) % 1) + 1) % 1;
}

function averageBins(data: Uint8Array, startBin: number, endBin: number): number {
  const lo = Math.max(0, Math.min(data.length - 1, startBin));
  const hi = Math.max(lo, Math.min(data.length - 1, endBin));
  let sum = 0;
  for (let i = lo; i <= hi; i++) {
    sum += data[i];
  }
  return sum / ((hi - lo + 1) * 255);
}

export interface SpectralBandResult {
  subBass: number;
  drums: number;
  vocals: number;
  mid: number;
  high: number;
  energy: number;
  kickHit: number;
  pitchHue: number;
  toneEnergy: number;
  dropTrigger: boolean;
  bpmPhase: number;
}

/**
 * Stateful, zero-allocation 5-band spectral analyzer (Sub-Bass, Drum Flux,
 * Vocal Prominence, Melody/Mid, Highs) + chromatic pitch tracker + 130 BPM fallback synth.
 */
export class SpectralAnalyzer {
  private smoothSubBass = 0.24;
  private smoothDrums = 0.25;
  private smoothVocals = 0.18;
  private smoothMid = 0.3;
  private smoothHigh = 0.22;
  private smoothEnergy = 0.26;
  private kickHitEnv = 0;

  private smoothPitchHue = 0.52;
  private smoothToneEnergy = 0.24;
  private prevMelodicPeak = 0;
  private prevPeakBin = -1;

  private avgDrums = 0.28;
  private avgEnergy = 0.28;
  private lastDropTime = -10;
  private lastSynthDropBar = -1;
  private bpmPhase = 0;

  private readonly out: SpectralBandResult = {
    subBass: 0.24,
    drums: 0.25,
    vocals: 0.18,
    mid: 0.3,
    high: 0.22,
    energy: 0.26,
    kickHit: 0,
    pitchHue: 0.52,
    toneEnergy: 0.24,
    dropTrigger: false,
    bpmPhase: 0
  };

  public getPhase(): number {
    return this.bpmPhase;
  }

  public analyzeLive(
    analyser: AnalyserNode,
    sampleRate: number,
    freqData: Uint8Array<ArrayBuffer>,
    prevFreqData: Uint8Array<ArrayBuffer>,
    timeDomainData: Uint8Array<ArrayBuffer>,
    waveform: Float32Array,
    reactivity: AudioReactivityConfig,
    activeBpm: number,
    timeSec: number,
    safeDt: number
  ): SpectralBandResult {
    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeDomainData);

    const master = reactivity.masterSensitivity;

    // Downsample time-domain waveform into 64 normalized floats (-1..+1)
    const stride = Math.max(1, Math.floor(timeDomainData.length / waveform.length));
    for (let i = 0; i < waveform.length; i++) {
      const start = i * stride;
      let acc = 0;
      let peak = 0;
      for (let k = 0; k < stride; k++) {
        const sample = (timeDomainData[start + k] - 128) / 128;
        acc += sample;
        if (Math.abs(sample) > Math.abs(peak)) peak = sample;
      }
      const blended = (acc / stride) * 0.65 + peak * 0.35;
      const clamped = clamp(blended * 1.45 * master, -1, 1);
      waveform[i] += (clamped - waveform[i]) * 0.65;
    }

    const binHz = sampleRate / analyser.fftSize;

    // 1. Sub-Bass (20..85 Hz)
    const subLo = Math.max(1, Math.floor(20 / binHz));
    const subHi = Math.max(subLo, Math.ceil(85 / binHz));
    const rawSubBass = averageBins(freqData, subLo, subHi);

    // 2. Drums / Kick & Snare Onset (60..220 Hz energy + positive spectral flux)
    const drumLo = Math.max(1, Math.floor(60 / binHz));
    const drumHi = Math.max(drumLo, Math.ceil(220 / binHz));
    let drumEnergySum = 0;
    let drumFluxSum = 0;
    for (let i = drumLo; i <= drumHi; i++) {
      const curr = freqData[i];
      drumEnergySum += curr;
      const diff = curr - prevFreqData[i];
      if (diff > 0) drumFluxSum += diff;
    }
    const drumSpan = Math.max(1, drumHi - drumLo + 1);
    const rawDrums = clamp01(
      (drumEnergySum / (drumSpan * 255)) * 0.78 + (drumFluxSum / (drumSpan * 255)) * 2.15
    );

    // 3. Vocals (300..3200 Hz harmonic/formant prominence)
    const vocLo = Math.max(1, Math.floor(300 / binHz));
    const vocHi = Math.min(freqData.length - 1, Math.ceil(3200 / binHz));
    let vocSum = 0;
    let vocPeak = 0;
    for (let i = vocLo; i <= vocHi; i++) {
      const v = freqData[i];
      vocSum += v;
      if (v > vocPeak) vocPeak = v;
    }
    const vocAvg = vocSum / (Math.max(1, vocHi - vocLo + 1) * 255);
    const vocFormantPresence = averageBins(freqData, Math.floor(1100 / binHz), Math.ceil(2900 / binHz));
    const vocalProminence = Math.max(0, vocPeak / 255 - vocAvg * 0.92);
    const rawVocals = clamp01(vocFormantPresence * 1.15 + vocalProminence * 0.72 + vocAvg * 0.35);

    // 4. Mids / Synths (240..2200 Hz) & 5. Highs (4500..15000 Hz)
    const rawMid = averageBins(freqData, Math.floor(240 / binHz), Math.ceil(2200 / binHz));
    const rawHigh = averageBins(freqData, Math.floor(4500 / binHz), Math.ceil(15000 / binHz));

    // Melodic Pitch/Chroma scan (180..1800 Hz)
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

    let refinedBin = peakBin;
    if (peakBin > melLo && peakBin < melHi) {
      const left = freqData[peakBin - 1];
      const center = freqData[peakBin];
      const right = freqData[peakBin + 1];
      const denom = left - 2 * center + right;
      if (Math.abs(denom) > 1e-4) {
        refinedBin = peakBin + clamp((0.5 * (left - right)) / denom, -0.5, 0.5);
      }
    }
    const peakHz = Math.max(180, refinedBin * binHz);
    const semitonesFromA4 = 12 * Math.log2(peakHz / 440);
    const pitchClass = (((semitonesFromA4 % 12) + 12) % 12) / 12;

    if (peakNorm > 0.16) {
      this.smoothPitchHue = lerpHue(
        this.smoothPitchHue,
        pitchClass,
        1 - Math.exp(-safeDt * (3.2 + peakNorm * 4.8))
      );
    }

    const melodicJump = Math.max(0, peakNorm - this.prevMelodicPeak);
    const binShiftBoost =
      this.prevPeakBin >= 0 && Math.abs(peakBin - this.prevPeakBin) >= 2 && peakNorm > 0.24 ? 0.26 : 0;
    const tonalProminence = Math.max(0, peakNorm - melAvg * 1.15);
    const targetToneEnergy = clamp01(
      (melodicJump * 3.1 + tonalProminence * 1.35 + binShiftBoost + this.smoothMid * 0.2) * master
    );
    const toneRate = targetToneEnergy > this.smoothToneEnergy ? 22 : 6.5;
    this.smoothToneEnergy += (targetToneEnergy - this.smoothToneEnergy) * (1 - Math.exp(-safeDt * toneRate));
    this.prevMelodicPeak += (peakNorm - this.prevMelodicPeak) * (1 - Math.exp(-safeDt * 8.5));
    this.prevPeakBin = peakBin;

    prevFreqData.set(freqData);

    const targetSubBass = clamp01(Math.pow(Math.max(0, rawSubBass * 1.2), 1.25) * reactivity.subBassGain * master);
    const targetDrums = clamp01(Math.pow(Math.max(0, rawDrums * 1.18), 1.25) * reactivity.drumGain * master);
    const targetVocals = clamp01(Math.pow(Math.max(0, rawVocals * 1.22), 1.15) * reactivity.vocalGain * master);
    const targetMid = clamp01(Math.pow(Math.max(0, rawMid * 1.32), 1.12) * reactivity.midGain * master);
    const targetHigh = clamp01(Math.pow(Math.max(0, rawHigh * 1.72), 1.05) * reactivity.highGain * master);
    const targetEnergy = clamp01(
      targetSubBass * 0.24 + targetDrums * 0.28 + targetVocals * 0.16 + targetMid * 0.18 + targetHigh * 0.14
    );

    const attack = 1 - Math.exp(-safeDt * 24);
    const release = 1 - Math.exp(-safeDt * 7.5);
    this.smoothSubBass += (targetSubBass - this.smoothSubBass) * (targetSubBass > this.smoothSubBass ? attack : release);
    this.smoothDrums += (targetDrums - this.smoothDrums) * (targetDrums > this.smoothDrums ? attack : release);
    this.smoothVocals += (targetVocals - this.smoothVocals) * (targetVocals > this.smoothVocals ? attack : release);
    this.smoothMid += (targetMid - this.smoothMid) * (targetMid > this.smoothMid ? attack : release);
    this.smoothHigh += (targetHigh - this.smoothHigh) * (targetHigh > this.smoothHigh ? attack : release);
    this.smoothEnergy += (targetEnergy - this.smoothEnergy) * (1 - Math.exp(-safeDt * 6));

    this.avgDrums += (this.smoothDrums - this.avgDrums) * (1 - Math.exp(-safeDt * 1.4));
    this.avgEnergy += (this.smoothEnergy - this.avgEnergy) * (1 - Math.exp(-safeDt * 0.7));

    const drumDelta = targetDrums - this.avgDrums;
    if (drumDelta > 0.13 && targetDrums > 0.4) {
      this.kickHitEnv = Math.max(this.kickHitEnv, clamp01(drumDelta * 3.2));
    } else {
      this.kickHitEnv *= Math.exp(-safeDt * 11.5);
    }

    let dropTrigger = false;
    if (
      reactivity.autoDropPyro &&
      timeSec - this.lastDropTime > 3.8 &&
      targetDrums > 0.7 &&
      this.smoothEnergy > this.avgEnergy + 0.13 &&
      this.smoothEnergy > 0.54
    ) {
      dropTrigger = true;
      this.lastDropTime = timeSec;
    }

    this.bpmPhase += safeDt * ((activeBpm / 60) * Math.PI * 2);
    return this.commitOutput(dropTrigger);
  }

  public synthesizeFallback(
    waveform: Float32Array,
    reactivity: AudioReactivityConfig,
    activeBpm: number,
    timeSec: number,
    safeDt: number
  ): SpectralBandResult {
    const master = reactivity.masterSensitivity;
    const bps = activeBpm / 60;
    const beatTotal = timeSec * bps;
    const beatFrac = beatTotal - Math.floor(beatTotal);
    const barBeat = beatTotal % 4.0;

    const kickPulse = (pos: number, width: number, weight: number) => {
      const d = ((barBeat - pos) % 4 + 4) % 4;
      return Math.exp(-d * width) * weight;
    };

    const rawDrum = clamp01(
      Math.max(
        kickPulse(0.0, 7.2, 0.96),
        kickPulse(0.75, 9.5, 0.76),
        kickPulse(1.5, 8.2, 0.88),
        kickPulse(2.0, 7.8, 0.72),
        kickPulse(2.75, 9.2, 0.82),
        kickPulse(3.5, 9.8, 0.68)
      )
    );
    const rawSub = clamp01(kickPulse(0.0, 4.2, 0.92) * 0.7 + kickPulse(1.5, 4.8, 0.75) * 0.5 + 0.18);
    const rawVocal = clamp01(
      (0.22 + 0.55 * Math.pow(Math.max(0, Math.sin(timeSec * bps * Math.PI * 0.25)), 2)) *
        (0.65 + 0.35 * Math.sin(timeSec * 2.1))
    );
    const rawMid = clamp01(
      0.34 +
        0.26 * Math.sin(timeSec * bps * Math.PI * 0.5) * 0.5 +
        0.28 * Math.exp(-(((barBeat - 1.0 + 4) % 2) * 5.2)) +
        0.16 * (0.5 + 0.5 * Math.sin(timeSec * 1.4))
    );
    const sixteenth = (beatTotal * 4.0) % 1.0;
    const rawHigh = clamp01(
      0.2 + 0.44 * Math.exp(-sixteenth * 9.0) + 0.14 * (0.5 + 0.5 * Math.cos(timeSec * 3.7))
    );

    const targetSubBass = clamp01(rawSub * reactivity.subBassGain * master);
    const targetDrums = clamp01(rawDrum * reactivity.drumGain * master);
    const targetVocals = clamp01(rawVocal * reactivity.vocalGain * master);
    const targetMid = clamp01(rawMid * reactivity.midGain * master);
    const targetHigh = clamp01(rawHigh * reactivity.highGain * master);
    const targetEnergy = clamp01(
      targetSubBass * 0.24 + targetDrums * 0.28 + targetVocals * 0.16 + targetMid * 0.18 + targetHigh * 0.14
    );

    const blend = 1 - Math.exp(-safeDt * 18);
    this.smoothSubBass += (targetSubBass - this.smoothSubBass) * blend;
    this.smoothDrums += (targetDrums - this.smoothDrums) * blend;
    this.smoothVocals += (targetVocals - this.smoothVocals) * blend;
    this.smoothMid += (targetMid - this.smoothMid) * blend;
    this.smoothHigh += (targetHigh - this.smoothHigh) * blend;
    this.smoothEnergy += (targetEnergy - this.smoothEnergy) * blend;

    this.kickHitEnv = Math.exp(-beatFrac * 9.0) * 0.92 * clamp(reactivity.drumGain, 0.2, 1.4);
    this.bpmPhase = beatTotal * Math.PI * 2;

    const chordIdx =
      ((Math.floor(beatTotal / 8) % SYNTH_CHORD_HUES.length) + SYNTH_CHORD_HUES.length) %
      SYNTH_CHORD_HUES.length;
    this.smoothPitchHue = lerpHue(this.smoothPitchHue, SYNTH_CHORD_HUES[chordIdx], 1 - Math.exp(-safeDt * 3.2));

    const chordBeat = ((beatTotal % 8) + 8) % 8;
    const synthChordPulse = Math.max(
      Math.exp(-chordBeat * 4.2),
      Math.exp(-(((barBeat + 4) % 4) * 5.8)) * 0.84,
      Math.exp(-(((barBeat - 1.5 + 4) % 4) * 6.4)) * 0.72,
      Math.exp(-(((barBeat - 3.0 + 4) % 4) * 6.8)) * 0.66
    );
    this.smoothToneEnergy += (clamp01(0.14 + synthChordPulse * 0.86) - this.smoothToneEnergy) * blend;

    let dropTrigger = false;
    const dropBar = Math.floor(beatTotal / 16);
    if (reactivity.autoDropPyro && dropBar > this.lastSynthDropBar && beatTotal > 1.0) {
      this.lastSynthDropBar = dropBar;
      dropTrigger = true;
    }

    const waveAmp = 0.26 + this.smoothDrums * 0.36 + this.smoothSubBass * 0.18 + this.smoothToneEnergy * 0.24;
    const phaseScroll = timeSec * 11.5;
    const leadFreq = 3.0 + Math.floor(chordIdx) * 0.75;
    for (let i = 0; i < waveform.length; i++) {
      const t = i / (waveform.length - 1);
      const envelope = Math.sin(t * Math.PI);
      const kickSub = Math.sin(t * Math.PI * 4.0 - phaseScroll * 0.75) * (0.48 + this.smoothSubBass * 0.52);
      const synthLead =
        Math.sin(t * Math.PI * 2.0 * leadFreq - phaseScroll * 1.55 + this.smoothPitchHue * 6.28318) *
        (0.28 + this.smoothMid * 0.32 + this.smoothVocals * 0.22);
      const hiHatRipple = Math.sin(t * Math.PI * 22.0 + phaseScroll * 3.1) * (0.1 + this.smoothHigh * 0.24);
      waveform[i] = clamp((kickSub + synthLead + hiHatRipple) * waveAmp * (0.45 + 0.55 * envelope), -1, 1);
    }

    return this.commitOutput(dropTrigger);
  }

  private commitOutput(dropTrigger: boolean): SpectralBandResult {
    this.out.subBass = this.smoothSubBass;
    this.out.drums = this.smoothDrums;
    this.out.vocals = this.smoothVocals;
    this.out.mid = this.smoothMid;
    this.out.high = this.smoothHigh;
    this.out.energy = this.smoothEnergy;
    this.out.kickHit = this.kickHitEnv;
    this.out.pitchHue = this.smoothPitchHue;
    this.out.toneEnergy = this.smoothToneEnergy;
    this.out.dropTrigger = dropTrigger;
    this.out.bpmPhase = this.bpmPhase;
    return this.out;
  }
}
