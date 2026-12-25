import type { StageSyncBus } from '../services/stageSyncBus';
import type { StageEnginePublicApi } from '../types/stage';
import { escapeHtml } from '../utils/domUtils';

const QUICK_SETUP_DONE_KEY = 'rj_quick_setup_done_v1';

export interface QuickSetupOptions {
  containerEl: HTMLElement;
  engine: StageEnginePublicApi;
  syncBus: StageSyncBus;
  isCleanStage: boolean;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export interface QuickSetupController {
  open: () => void;
  close: () => void;
  toggle: () => void;
  readonly isOpen: boolean;
  dispose: () => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Skippable 3-step First-Run Quick Stage Setup card floating cleanly on the right
 * of /stage so any DJ can personalize name, PNG logo, vibe, audio & webcam in 30s.
 */
export function createQuickSetupCard(options: QuickSetupOptions): QuickSetupController {
  const { containerEl, engine, syncBus, isCleanStage, onNotify } = options;

  let isOpen = false;
  try {
    isOpen = !isCleanStage && localStorage.getItem(QUICK_SETUP_DONE_KEY) !== '1';
  } catch {
    isOpen = !isCleanStage;
  }

  const markCompleted = () => {
    try {
      localStorage.setItem(QUICK_SETUP_DONE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  const render = () => {
    containerEl.classList.toggle('is-hidden', !isOpen);
    if (!isOpen) {
      containerEl.innerHTML = '';
      return;
    }

    const s = engine.getStats();
    const isWebcam = s.performerMode === 'webcam' && s.webcamPip.active;

    containerEl.innerHTML = `
      <div class="quick-setup-card" role="dialog" aria-label="Quick Stage Setup">
        <div class="qs-head">
          <div>
            <div class="qs-kicker">30-SECOND CREATOR SETUP</div>
            <h2 class="qs-title">Make This Stage Yours</h2>
          </div>
          <button type="button" class="qs-close-btn" id="qs-close-btn" title="Dismiss Setup">Skip</button>
        </div>

        <div class="qs-step">
          <div class="qs-step-label"><span class="qs-num">1</span> DJ Name &amp; Booth Logo</div>
          <form class="qs-inline" id="qs-name-form">
            <input type="text" class="qs-input" id="qs-name-input" maxlength="32" value="${escapeHtml(s.stageName)}" placeholder="Enter your DJ name" />
            <button type="submit" class="qs-btn qs-btn-primary">Apply</button>
          </form>
          <div class="qs-inline qs-logo-row">
            <button type="button" class="qs-btn" id="qs-logo-upload-btn">${s.customBoothLogoLabel ? 'Change PNG / SVG Logo' : 'Upload PNG / SVG Logo'}</button>
            <input type="file" id="qs-logo-file-input" accept="image/png,image/svg+xml,image/webp,image/jpeg" hidden />
            ${s.customBoothLogoLabel ? `<button type="button" class="qs-btn qs-btn-ghost" id="qs-logo-clear-btn">Use Text</button>` : ''}
          </div>
        </div>

        <div class="qs-step">
          <div class="qs-step-label"><span class="qs-num">2</span> Pick Stage Vibe</div>
          <div class="qs-chip-grid">
            <button type="button" class="qs-chip ${s.episode === 'ep07' && s.ledMode === 'video' ? 'is-active' : ''}" data-qs-vibe="festival">Heartbeat Festival</button>
            <button type="button" class="qs-chip ${s.episode === 'ep08' ? 'is-active' : ''}" data-qs-vibe="cloudcat">Cloud Cat Cafe</button>
            <button type="button" class="qs-chip ${s.ledMode === 'coaster-3d' ? 'is-active' : ''}" data-qs-vibe="coaster">3D Coaster World</button>
            <button type="button" class="qs-chip ${s.skyMode === 'sunset' ? 'is-active' : ''}" data-qs-vibe="sunset">Golden Sunset</button>
            <button type="button" class="qs-chip ${s.skyMode === 'night' ? 'is-active' : ''}" data-qs-vibe="night">Festival Night</button>
          </div>
        </div>

        <div class="qs-step">
          <div class="qs-step-label"><span class="qs-num">3</span> Audio &amp; Performer Camera</div>
          <div class="qs-chip-grid">
            <button type="button" class="qs-btn ${s.audioPlaying ? 'is-active' : ''}" id="qs-play-demo-btn">${s.audioPlaying ? 'Pause Music' : 'Play Demo Mix'}</button>
            <button type="button" class="qs-btn" id="qs-load-mp3-btn">Drop / Load MP3</button>
            <input type="file" id="qs-mp3-file-input" accept="audio/*" hidden />
            <button type="button" class="qs-btn ${isWebcam ? 'is-active' : ''}" id="qs-webcam-btn">${isWebcam ? 'Stop Live Webcam' : 'Put My Webcam Behind Booth'}</button>
          </div>
        </div>

        <div class="qs-foot">
          <button type="button" class="qs-btn qs-btn-primary qs-btn-full" id="qs-done-btn">Start Mixing &amp; Recording</button>
        </div>
      </div>
    `;

    bindHandlers();
  };

  const bindHandlers = () => {
    const closeAndSave = () => {
      markCompleted();
      isOpen = false;
      render();
    };

    containerEl.querySelector('#qs-close-btn')?.addEventListener('click', closeAndSave);
    containerEl.querySelector('#qs-done-btn')?.addEventListener('click', closeAndSave);

    const nameForm = containerEl.querySelector<HTMLFormElement>('#qs-name-form');
    const nameInput = containerEl.querySelector<HTMLInputElement>('#qs-name-input');
    nameForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!nameInput) return;
      const applied = engine.setStageName(nameInput.value);
      syncBus.post({ type: 'SET_STAGE_NAME', stageName: applied });
      onNotify(`Booth updated to "${applied}"`, 'success');
      render();
    });

    const logoInput = containerEl.querySelector<HTMLInputElement>('#qs-logo-file-input');
    containerEl.querySelector('#qs-logo-upload-btn')?.addEventListener('click', () => logoInput?.click());
    logoInput?.addEventListener('change', async () => {
      const file = logoInput.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await readFileAsDataUrl(file);
        await engine.setBoothLogoImage(dataUrl, file.name);
        syncBus.post({ type: 'SET_BOOTH_LOGO', dataUrl, label: file.name });
        onNotify(`Loaded booth logo "${file.name}"`, 'success');
        render();
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to load logo image', 'error');
      }
      logoInput.value = '';
    });

    containerEl.querySelector('#qs-logo-clear-btn')?.addEventListener('click', () => {
      engine.clearBoothLogoImage();
      syncBus.post({ type: 'CLEAR_BOOTH_LOGO' });
      onNotify('Switched booth signage back to text', 'info');
      render();
    });

    containerEl.querySelectorAll<HTMLButtonElement>('[data-qs-vibe]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const vibe = btn.dataset.qsVibe;
        if (vibe === 'festival') {
          syncBus.post({ type: 'SET_EPISODE', episode: engine.setEpisode('ep07') });
          syncBus.post({ type: 'SET_LED_MODE', ledMode: engine.setLedMode('video') });
        } else if (vibe === 'cloudcat') {
          syncBus.post({ type: 'SET_EPISODE', episode: engine.setEpisode('ep08') });
        } else if (vibe === 'coaster') {
          syncBus.post({ type: 'SET_EPISODE', episode: engine.setEpisode('ep07') });
          syncBus.post({ type: 'SET_LED_MODE', ledMode: engine.setLedMode('coaster-3d') });
        } else if (vibe === 'sunset') {
          syncBus.post({ type: 'SET_SKY', skyMode: engine.setSkyMode('sunset') });
        } else if (vibe === 'night') {
          syncBus.post({ type: 'SET_SKY', skyMode: engine.setSkyMode('night') });
        }
        render();
      });
    });

    containerEl.querySelector('#qs-play-demo-btn')?.addEventListener('click', async () => {
      await engine.togglePlay();
      syncBus.post({ type: 'TOGGLE_PLAY' });
      render();
    });

    const mp3Input = containerEl.querySelector<HTMLInputElement>('#qs-mp3-file-input');
    containerEl.querySelector('#qs-load-mp3-btn')?.addEventListener('click', () => mp3Input?.click());
    mp3Input?.addEventListener('change', async () => {
      const file = mp3Input.files?.[0];
      if (!file) return;
      await engine.loadAudioFile(file);
      onNotify(`Loaded track "${file.name}"`, 'success');
      mp3Input.value = '';
      render();
    });

    containerEl.querySelector('#qs-webcam-btn')?.addEventListener('click', async () => {
      const s = engine.getStats();
      if (s.performerMode === 'webcam' && s.webcamPip.active) {
        engine.stopWebcamPip();
        onNotify('Switched back to 3D DJ avatar', 'info');
        render();
        return;
      }
      try {
        await engine.startWebcamPip();
        onNotify('Live webcam active behind DJ booth', 'success');
        render();
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to access webcam', 'error');
      }
    });
  };

  render();

  return {
    get isOpen() {
      return isOpen;
    },
    open: () => {
      isOpen = true;
      render();
    },
    close: () => {
      markCompleted();
      isOpen = false;
      render();
    },
    toggle: () => {
      if (isOpen) {
        markCompleted();
        isOpen = false;
      } else {
        isOpen = true;
      }
      render();
    },
    dispose: () => {
      containerEl.innerHTML = '';
    }
  };
}
