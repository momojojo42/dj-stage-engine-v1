import type { RecordingAspectId } from '../types/stage';

export interface StageRecordingProfile {
  aspect: RecordingAspectId;
  width: number;
  height: number;
  fovMultiplier: number;
  fps: number;
  bitrateMbps: number;
  label: string;
}

export const RECORDING_PROFILES: Record<RecordingAspectId, StageRecordingProfile> = {
  '16:9': {
    aspect: '16:9',
    width: 1920,
    height: 1080,
    fovMultiplier: 1.0,
    fps: 60,
    bitrateMbps: 14,
    label: '16:9 YouTube Full HD (1080p60)'
  },
  '9:16': {
    aspect: '9:16',
    width: 1080,
    height: 1920,
    fovMultiplier: 1.36,
    fps: 60,
    bitrateMbps: 14,
    label: '9:16 TikTok / Reels Vertical (1080×1920)'
  },
  '3:4': {
    aspect: '3:4',
    width: 1080,
    height: 1440,
    fovMultiplier: 1.18,
    fps: 60,
    bitrateMbps: 14,
    label: '3:4 Xiaohongshu Portrait (1080×1440)'
  }
};

export interface StageRecordingStatus {
  isRecording: boolean;
  aspect: RecordingAspectId;
  elapsedSec: number;
  autoDirector: boolean;
  mimeType: string;
  formatLabel: string;
}

export interface StartRecordingOptions {
  sourceCanvas: HTMLCanvasElement;
  audioStream: MediaStream | null;
  aspect: RecordingAspectId;
  stageName: string;
  autoDirector: boolean;
  onBeforeStart?: (width: number, height: number, fovMultiplier: number) => void;
  onAfterStop?: () => void;
  onTick: (status: StageRecordingStatus) => void;
  onCompleted: (filename: string, sizeBytes: number, formatLabel: string) => void;
  onError: (message: string) => void;
}

export interface StageRecorderController {
  readonly isRecording: boolean;
  getStatus: () => StageRecordingStatus;
  start: (options: StartRecordingOptions) => void;
  stop: () => void;
  dispose: () => void;
}

/**
 * Prioritize native H.264 + AAC MP4 so exported clips open directly on iPhone,
 * CapCut, TikTok, Reels, and Xiaohongshu without transcoding; fall back to WebM cleanly.
 */
export function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.4D4028,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm'
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function getFormatLabelFromMime(mimeType: string): string {
  return mimeType.toLowerCase().includes('mp4') ? 'MP4' : 'WebM';
}

export function createStageRecorder(): StageRecorderController {
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let composedStream: MediaStream | null = null;
  let activeAfterStop: (() => void) | null = null;
  let timerId = 0;
  let startedAtMs = 0;

  const initialMime = pickSupportedMimeType();
  let status: StageRecordingStatus = {
    isRecording: false,
    aspect: '16:9',
    elapsedSec: 0,
    autoDirector: false,
    mimeType: initialMime,
    formatLabel: getFormatLabelFromMime(initialMime)
  };

  const cleanupStreams = () => {
    window.clearInterval(timerId);
    timerId = 0;
    if (composedStream) {
      for (const track of composedStream.getVideoTracks()) {
        track.stop();
      }
      composedStream = null;
    }
    if (activeAfterStop) {
      const cb = activeAfterStop;
      activeAfterStop = null;
      cb();
    }
  };

  const start = (opts: StartRecordingOptions) => {
    if (status.isRecording) return;
    if (typeof MediaRecorder === 'undefined') {
      opts.onError('MediaRecorder is not supported in this browser.');
      return;
    }

    const profile = RECORDING_PROFILES[opts.aspect];
    const mimeType = pickSupportedMimeType();
    const formatLabel = getFormatLabelFromMime(mimeType);

    try {
      // Lock the WebGL renderer to native 1080p target pixels (1920x1080, 1080x1920, or 1080x1440)
      // with vertical-aware camera FOV so we capture pixel-perfect 1:1 frames directly from WebGL
      // with zero docked-preview upscaling and zero 2D canvas readback overhead.
      activeAfterStop = opts.onAfterStop ?? null;
      opts.onBeforeStart?.(profile.width, profile.height, profile.fovMultiplier);

      const videoStream = opts.sourceCanvas.captureStream(profile.fps);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (opts.audioStream) {
        for (const audioTrack of opts.audioStream.getAudioTracks()) {
          tracks.push(audioTrack);
        }
      }
      composedStream = new MediaStream(tracks);
      chunks = [];

      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: profile.bitrateMbps * 1_000_000
      };
      if (mimeType) recorderOptions.mimeType = mimeType;

      recorder = new MediaRecorder(composedStream, recorderOptions);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = () => {
        status = { ...status, isRecording: false };
        cleanupStreams();
        opts.onTick({ ...status });
        opts.onError('Recording stream encountered an encoder error.');
      };

      recorder.onstop = () => {
        const finalMime = recorder?.mimeType || mimeType || 'video/mp4';
        const finalFormat = getFormatLabelFromMime(finalMime);
        const ext = finalFormat === 'MP4' ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: finalMime });
        chunks = [];
        status = { ...status, isRecording: false, mimeType: finalMime, formatLabel: finalFormat };
        cleanupStreams();
        opts.onTick({ ...status });

        if (blob.size > 0) {
          const safeStage = (opts.stageName || 'stage')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          const aspectSlug = opts.aspect.replace(':', 'x');
          const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
          const filename = `${safeStage || 'stage'}-${aspectSlug}-1080p-${stamp}.${ext}`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          opts.onCompleted(filename, blob.size, finalFormat);
        }
      };

      status = {
        isRecording: true,
        aspect: opts.aspect,
        elapsedSec: 0,
        autoDirector: opts.autoDirector,
        mimeType: mimeType || 'video/webm',
        formatLabel
      };
      startedAtMs = performance.now();
      recorder.start(250);
      opts.onTick({ ...status });

      timerId = window.setInterval(() => {
        if (!status.isRecording) return;
        status = {
          ...status,
          elapsedSec: Math.floor((performance.now() - startedAtMs) * 0.001)
        };
        opts.onTick({ ...status });
      }, 500);
    } catch (err) {
      status = { ...status, isRecording: false };
      cleanupStreams();
      opts.onTick({ ...status });
      opts.onError(err instanceof Error ? err.message : 'Unable to start stage recording.');
    }
  };

  const stop = () => {
    if (!status.isRecording || !recorder) return;
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      status = { ...status, isRecording: false };
      cleanupStreams();
    }
  };

  const dispose = () => {
    stop();
    cleanupStreams();
    recorder = null;
  };

  return {
    get isRecording() {
      return status.isRecording;
    },
    getStatus: () => ({ ...status }),
    start,
    stop,
    dispose
  };
}
