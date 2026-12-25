import type { AudioFrameState } from '../../types/stage';

export interface CachedAudioMeterDom {
  subEl: HTMLElement | null;
  drumsEl: HTMLElement | null;
  vocalsEl: HTMLElement | null;
  midEl: HTMLElement | null;
  highEl: HTMLElement | null;
  seekEl: HTMLInputElement | null;
  curEl: HTMLElement | null;
  durEl: HTMLElement | null;
  lastSecText: string;
  lastDurText: string;
}

export function formatAudioClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function cacheAudioMeterDom(container: HTMLElement): CachedAudioMeterDom {
  return {
    subEl: container.querySelector<HTMLElement>('#admin-meter-sub'),
    drumsEl: container.querySelector<HTMLElement>('#admin-meter-drums'),
    vocalsEl: container.querySelector<HTMLElement>('#admin-meter-vocals'),
    midEl: container.querySelector<HTMLElement>('#admin-meter-mid'),
    highEl: container.querySelector<HTMLElement>('#admin-meter-high'),
    seekEl: container.querySelector<HTMLInputElement>('#audio-seek-range'),
    curEl: container.querySelector<HTMLElement>('#audio-time-current'),
    durEl: container.querySelector<HTMLElement>('#audio-time-duration'),
    lastSecText: '',
    lastDurText: ''
  };
}

/**
 * Zero-querySelector per-frame update for the 5-band Audio Reactor meters & track scrubber.
 */
export function updateCachedAudioMeters(dom: CachedAudioMeterDom | null, audio: AudioFrameState): void {
  if (!dom) return;
  if (dom.subEl) dom.subEl.style.transform = `scaleX(${Math.max(0.04, Math.min(1, audio.subBass))})`;
  if (dom.drumsEl) dom.drumsEl.style.transform = `scaleX(${Math.max(0.04, Math.min(1, audio.drums))})`;
  if (dom.vocalsEl) dom.vocalsEl.style.transform = `scaleX(${Math.max(0.04, Math.min(1, audio.vocals))})`;
  if (dom.midEl) dom.midEl.style.transform = `scaleX(${Math.max(0.04, Math.min(1, audio.mid))})`;
  if (dom.highEl) dom.highEl.style.transform = `scaleX(${Math.max(0.04, Math.min(1, audio.high))})`;

  if (dom.seekEl && audio.durationSec > 0 && document.activeElement !== dom.seekEl) {
    dom.seekEl.max = String(Math.round(audio.durationSec));
    dom.seekEl.value = String(Math.round(audio.currentTimeSec));
  }

  const nextCur = formatAudioClock(audio.currentTimeSec);
  if (dom.curEl && nextCur !== dom.lastSecText) {
    dom.lastSecText = nextCur;
    dom.curEl.textContent = nextCur;
  }
  const nextDur = formatAudioClock(audio.durationSec);
  if (dom.durEl && nextDur !== dom.lastDurText) {
    dom.lastDurText = nextDur;
    dom.durEl.textContent = nextDur;
  }
}
