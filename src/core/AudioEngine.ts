import { ASSETS } from '../config/assets';
import type {
  AudioFrameState,
  AudioInputDeviceOption,
  AudioInputMode,
  AudioReactivityConfig,
  LiveInputKind
} from '../types/stage';
import { clamp, clamp01, SpectralAnalyzer } from './audio/spectralAnalyzer';

export type { AudioFrameState };

export const DEFAULT_AUDIO_REACTIVITY: AudioReactivityConfig = {
  subBassGain: 1.0,
  drumGain: 1.05,
  vocalGain: 1.05,
  midGain: 1.0,
  highGain: 1.0,
  masterSensitivity: 1.0,
  vocalSpotlightEnabled: true,
  autoDropPyro: true
};

export interface AudioEngineController {
  readonly isPlaying: boolean;
  readonly mode: AudioInputMode;
  readonly liveActive: boolean;
  readonly sourceName: string;
  readonly bpm: number;
  getReactivityConfig: () => AudioReactivityConfig;
  setReactivityConfig: (partial: Partial<AudioReactivityConfig>) => AudioReactivityConfig;
  resetReactivityConfig: () => AudioReactivityConfig;
  togglePlay: () => Promise<boolean>;
  play: () => Promise<boolean>;
  pause: () => void;
  loadFile: (file: File) => Promise<boolean>;
  loadUrl: (url: string, label: string, autoPlay?: boolean) => Promise<boolean>;
  switchMode: (mode: AudioInputMode) => Promise<void>;
  startLiveInput: (kind: LiveInputKind, deviceId?: string) => Promise<boolean>;
  stopLiveInput: () => void;
  listInputDevices: () => Promise<AudioInputDeviceOption[]>;
  seek: (timeSec: number) => void;
  tapBpm: () => number;
  setManualBpm: (bpm: number) => number;
  nudgeBeatPhase: (deltaRad: number) => void;
  getRecordingAudioStream: () => MediaStream | null;
  update: (timeSec: number, dtSec: number) => AudioFrameState;
  dispose: () => void;
}

export function createAudioEngine(defaultUrl: string = ASSETS.audio.demoMix): AudioEngineController {
  const audioEl = new Audio();
  audioEl.src = defaultUrl;
  audioEl.crossOrigin = 'anonymous';
  audioEl.loop = true;
  audioEl.preload = 'metadata';

  const analyzerCore = new SpectralAnalyzer();
  const waveform = new Float32Array(64);
  const reactivity: AudioReactivityConfig = { ...DEFAULT_AUDIO_REACTIVITY };

  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let elementSourceNode: MediaElementAudioSourceNode | null = null;
  let liveStream: MediaStream | null = null;
  let liveSourceNode: MediaStreamAudioSourceNode | null = null;
  let recDestNode: MediaStreamAudioDestinationNode | null = null;

  let freqData: Uint8Array<ArrayBuffer> | null = null;
  let prevFreqData: Uint8Array<ArrayBuffer> | null = null;
  let timeDomainData: Uint8Array<ArrayBuffer> | null = null;
  let activeObjectUrl: string | null = null;

  let isPlaying = false;
  let mode: AudioInputMode = 'demo';
  let liveActive = false;
  let sourceName = 'demo_mix.mp3';
  let activeBpm = 130;
  let phaseOffsetRad = 0;
  const tapTimestamps: number[] = [];

  const ensureAudioGraph = () => {
    if (audioCtx) return;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtxCtor();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.74;

    elementSourceNode = audioCtx.createMediaElementSource(audioEl);
    elementSourceNode.connect(analyser);
    elementSourceNode.connect(audioCtx.destination);

    freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    prevFreqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    timeDomainData = new Uint8Array(new ArrayBuffer(analyser.fftSize));
  };

  const ensureRecordingDestination = (): MediaStreamAudioDestinationNode | null => {
    ensureAudioGraph();
    if (!audioCtx) return null;
    if (!recDestNode) {
      recDestNode = audioCtx.createMediaStreamDestination();
      elementSourceNode?.connect(recDestNode);
      liveSourceNode?.connect(recDestNode);
    }
    return recDestNode;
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

  const revokeActiveBlob = () => {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  };

  const stopLiveInput = (): void => {
    if (liveSourceNode) {
      try {
        liveSourceNode.disconnect();
      } catch {
        // Already disconnected
      }
      liveSourceNode = null;
    }
    if (liveStream) {
      for (const track of liveStream.getTracks()) track.stop();
      liveStream = null;
    }
    liveActive = false;
    if (mode === 'live') sourceName = 'Live Input (Idle)';
  };

  const play = async (): Promise<boolean> => {
    try {
      if (mode === 'live') {
        stopLiveInput();
        mode = 'demo';
        sourceName = 'demo_mix.mp3';
        if (!audioEl.src) audioEl.src = defaultUrl;
      }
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
    if (liveActive) {
      stopLiveInput();
      return false;
    }
    if (isPlaying) {
      pause();
      return false;
    }
    return play();
  };

  const loadFile = async (file: File): Promise<boolean> => {
    stopLiveInput();
    revokeActiveBlob();
    activeObjectUrl = URL.createObjectURL(file);
    mode = 'preload';
    sourceName = file.name;
    audioEl.src = activeObjectUrl;
    audioEl.currentTime = 0;
    return play();
  };

  const loadUrl = async (url: string, label: string, autoPlay = true): Promise<boolean> => {
    stopLiveInput();
    revokeActiveBlob();
    mode = url === defaultUrl ? 'demo' : 'preload';
    sourceName = label;
    audioEl.src = url;
    audioEl.currentTime = 0;
    if (!autoPlay) {
      pause();
      return false;
    }
    return play();
  };

  const switchMode = async (nextMode: AudioInputMode): Promise<void> => {
    if (nextMode === 'demo') {
      stopLiveInput();
      revokeActiveBlob();
      mode = 'demo';
      sourceName = 'demo_mix.mp3';
      audioEl.src = defaultUrl;
      audioEl.currentTime = 0;
      return;
    }
    if (nextMode === 'preload') {
      stopLiveInput();
      mode = 'preload';
      return;
    }
    pause();
    mode = 'live';
    if (!liveActive) sourceName = 'Live Input (Select Source)';
  };

  const listInputDevices = async (): Promise<AudioInputDeviceOption[]> => {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Input ${idx + 1}`
        }));
    } catch {
      return [];
    }
  };

  const startLiveInput = async (kind: LiveInputKind, deviceId?: string): Promise<boolean> => {
    if (!navigator.mediaDevices) {
      throw new Error('Browser media capture API is unavailable in this context.');
    }
    pause();
    stopLiveInput();
    ensureAudioGraph();
    if (!audioCtx || !analyser) return false;
    if (audioCtx.state === 'suspended') await audioCtx.resume();

    let stream: MediaStream;
    if (kind === 'system') {
      if (!navigator.mediaDevices.getDisplayMedia) {
        throw new Error('System / Tab audio capture is not supported in this browser.');
      }
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        } as MediaTrackConstraints
      });
      for (const videoTrack of stream.getVideoTracks()) {
        videoTrack.stop();
        stream.removeTrack(videoTrack);
      }
      if (stream.getAudioTracks().length === 0) {
        for (const t of stream.getTracks()) t.stop();
        throw new Error('No audio track was shared. Enable "Share audio" in the capture dialog.');
      }
      sourceName = 'Live: System / Tab Audio';
    } else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
      sourceName = `Live: ${stream.getAudioTracks()[0]?.label || 'USB / Line-In / Mic'}`;
    }

    liveStream = stream;
    liveSourceNode = audioCtx.createMediaStreamSource(stream);
    liveSourceNode.connect(analyser);
    if (recDestNode) liveSourceNode.connect(recDestNode);

    stream.getAudioTracks()[0]?.addEventListener('ended', stopLiveInput);
    mode = 'live';
    liveActive = true;
    return true;
  };

  const seek = (timeSec: number): void => {
    if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
    audioEl.currentTime = clamp(timeSec, 0, audioEl.duration);
  };

  const tapBpm = (): number => {
    const now = performance.now();
    if (tapTimestamps.length > 0 && now - tapTimestamps[tapTimestamps.length - 1] > 2200) {
      tapTimestamps.length = 0;
    }
    tapTimestamps.push(now);
    if (tapTimestamps.length > 6) tapTimestamps.shift();
    if (tapTimestamps.length >= 2) {
      let intervalSum = 0;
      for (let i = 1; i < tapTimestamps.length; i++) {
        intervalSum += tapTimestamps[i] - tapTimestamps[i - 1];
      }
      const avgMs = intervalSum / (tapTimestamps.length - 1);
      if (avgMs > 250 && avgMs < 1200) {
        activeBpm = Math.round(clamp(60000 / avgMs, 70, 190) * 10) / 10;
      }
    }
    phaseOffsetRad = -analyzerCore.getPhase() % (Math.PI * 2);
    return activeBpm;
  };

  const setManualBpm = (bpm: number): number => {
    if (!Number.isFinite(bpm)) return activeBpm;
    activeBpm = Math.round(clamp(bpm, 70, 190) * 10) / 10;
    return activeBpm;
  };

  const nudgeBeatPhase = (deltaRad: number): void => {
    phaseOffsetRad += deltaRad;
  };

  const setReactivityConfig = (partial: Partial<AudioReactivityConfig>): AudioReactivityConfig => {
    if (typeof partial.subBassGain === 'number') reactivity.subBassGain = clamp(partial.subBassGain, 0, 2);
    if (typeof partial.drumGain === 'number') reactivity.drumGain = clamp(partial.drumGain, 0, 2);
    if (typeof partial.vocalGain === 'number') reactivity.vocalGain = clamp(partial.vocalGain, 0, 2);
    if (typeof partial.midGain === 'number') reactivity.midGain = clamp(partial.midGain, 0, 2);
    if (typeof partial.highGain === 'number') reactivity.highGain = clamp(partial.highGain, 0, 2);
    if (typeof partial.masterSensitivity === 'number') {
      reactivity.masterSensitivity = clamp(partial.masterSensitivity, 0.3, 2.2);
    }
    if (typeof partial.vocalSpotlightEnabled === 'boolean') {
      reactivity.vocalSpotlightEnabled = partial.vocalSpotlightEnabled;
    }
    if (typeof partial.autoDropPyro === 'boolean') {
      reactivity.autoDropPyro = partial.autoDropPyro;
    }
    return { ...reactivity };
  };

  const resetReactivityConfig = (): AudioReactivityConfig => {
    Object.assign(reactivity, DEFAULT_AUDIO_REACTIVITY);
    return { ...reactivity };
  };

  const getRecordingAudioStream = (): MediaStream | null => {
    if (!isPlaying && !liveActive) return null;
    return ensureRecordingDestination()?.stream ?? null;
  };

  const state: AudioFrameState = {
    kick: 0.25,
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
    bpm: activeBpm,
    bpmPhase: 0,
    waveform,
    isPlaying: false,
    mode,
    liveActive: false,
    sourceName,
    currentTimeSec: 0,
    durationSec: 0
  };

  const update = (timeSec: number, dtSec: number): AudioFrameState => {
    const safeDt = clamp(dtSec, 0.0001, 0.08);
    const hasLiveSignal =
      (isPlaying || liveActive) &&
      Boolean(analyser && freqData && prevFreqData && timeDomainData && audioCtx && audioCtx.state === 'running');

    const bands =
      hasLiveSignal && analyser && freqData && prevFreqData && timeDomainData && audioCtx
        ? analyzerCore.analyzeLive(
            analyser,
            audioCtx.sampleRate,
            freqData,
            prevFreqData,
            timeDomainData,
            waveform,
            reactivity,
            activeBpm,
            timeSec,
            safeDt
          )
        : analyzerCore.synthesizeFallback(waveform, reactivity, activeBpm, timeSec, safeDt);

    state.subBass = bands.subBass;
    state.drums = bands.drums;
    state.vocals = bands.vocals;
    state.kick = clamp01(bands.drums * 0.68 + bands.subBass * 0.42);
    state.mid = bands.mid;
    state.high = bands.high;
    state.energy = bands.energy;
    state.kickHit = bands.kickHit;
    state.pitchHue = bands.pitchHue;
    state.toneEnergy = bands.toneEnergy;
    state.dropTrigger = bands.dropTrigger;
    state.bpm = activeBpm;
    state.bpmPhase = bands.bpmPhase + phaseOffsetRad;
    state.isPlaying = isPlaying || liveActive;
    state.mode = mode;
    state.liveActive = liveActive;
    state.sourceName = sourceName;
    state.currentTimeSec = liveActive ? 0 : audioEl.currentTime || 0;
    state.durationSec = liveActive || !Number.isFinite(audioEl.duration) ? 0 : audioEl.duration;
    return state;
  };

  const dispose = () => {
    pause();
    stopLiveInput();
    revokeActiveBlob();
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  return {
    get isPlaying() {
      return isPlaying || liveActive;
    },
    get mode() {
      return mode;
    },
    get liveActive() {
      return liveActive;
    },
    get sourceName() {
      return sourceName;
    },
    get bpm() {
      return activeBpm;
    },
    getReactivityConfig: () => ({ ...reactivity }),
    setReactivityConfig,
    resetReactivityConfig,
    togglePlay,
    play,
    pause,
    loadFile,
    loadUrl,
    switchMode,
    startLiveInput,
    stopLiveInput,
    listInputDevices,
    seek,
    tapBpm,
    setManualBpm,
    nudgeBeatPhase,
    getRecordingAudioStream,
    update,
    dispose
  };
}
