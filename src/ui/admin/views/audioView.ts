import { formatBytes } from '../../../services/assetVault';
import { escapeHtml } from '../../../utils/domUtils';
import type { AdminViewContext } from '../types';

export function renderAudioView(ctx: AdminViewContext): string {
  const { stats, assets, audioInputDevices, selectedAudioDeviceId } = ctx;
  const audioAssets = assets.filter((a) => a.kind === 'audio-track');
  const r = stats.audioReactivity;

  const deviceOptions =
    audioInputDevices.length === 0
      ? `<option value="">Default System Microphone / USB Interface</option>`
      : audioInputDevices
          .map(
            (d) =>
              `<option value="${escapeHtml(d.deviceId)}" ${
                d.deviceId === selectedAudioDeviceId ? 'selected' : ''
              }>${escapeHtml(d.label)}</option>`
          )
          .join('');

  return `
    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">3-Mode Audio Input Router</h2>
          <span class="panel-meta">${escapeHtml(stats.audioSourceName || 'Demo Mix')}</span>
        </div>

        <div class="control-group">
          <div class="control-label">Active Mode</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${stats.audioMode === 'demo' ? 'is-active' : ''}" data-audio-mode="demo">Demo Mix</button>
            <button type="button" class="seg-btn ${stats.audioMode === 'preload' ? 'is-active' : ''}" data-audio-mode="preload">Preload Deck (${audioAssets.length})</button>
            <button type="button" class="seg-btn ${stats.audioMode === 'live' ? 'is-active' : ''}" data-audio-mode="live">Live Music Input</button>
          </div>
        </div>

        ${
          stats.audioMode === 'live'
            ? `
          <div class="live-input-box">
            <label class="field-label">
              <span>USB DJ Controller / Line-In / Microphone</span>
              <div class="field-inline">
                <select class="studio-select" id="audio-device-select">${deviceOptions}</select>
                <button type="button" class="studio-btn studio-btn-sm" id="audio-refresh-devices-btn">Scan</button>
              </div>
            </label>
            <div class="audio-deck-actions">
              <button type="button" class="studio-btn studio-btn-primary" id="audio-start-mic-btn">${stats.audioLiveActive ? 'Restart Mic / Line-In' : 'Start Mic / Line-In'}</button>
              <button type="button" class="studio-btn" id="audio-start-system-btn">Capture Rekordbox / Tab Audio</button>
              ${
                stats.audioLiveActive
                  ? `<button type="button" class="studio-btn studio-btn-danger" id="audio-stop-live-btn">Stop Live Feed</button>`
                  : ''
              }
            </div>
            <p class="table-note">
              Zero-feedback monitoring: live input feeds strictly into the 5-band stage analyzer (never echoed back to your speakers).
            </p>
          </div>
        `
            : `
          <div class="audio-deck-actions">
            <button type="button" class="studio-btn studio-btn-primary" id="admin-audio-play-btn">${stats.audioPlaying ? 'Pause Mix' : 'Play Active Track'}</button>
            <button type="button" class="studio-btn" id="admin-audio-load-btn">Load Local MP3 / WAV</button>
            <input type="file" id="admin-audio-file-input" accept="audio/*" hidden />
          </div>
          <div class="audio-seek-row">
            <span class="mono-cell" id="audio-time-current">00:00</span>
            <input type="range" class="studio-range" id="audio-seek-range" min="0" max="100" step="0.5" value="0" />
            <span class="mono-cell" id="audio-time-duration">00:00</span>
          </div>
        `
        }

        <div class="admin-meters">
          <div class="admin-meter-row">
            <span class="mono-cell">SUB-BASS</span>
            <div class="admin-meter-track"><div class="admin-meter-fill fill-sub" id="admin-meter-sub"></div></div>
          </div>
          <div class="admin-meter-row">
            <span class="mono-cell">DRUMS / KICK</span>
            <div class="admin-meter-track"><div class="admin-meter-fill fill-drums" id="admin-meter-drums"></div></div>
          </div>
          <div class="admin-meter-row">
            <span class="mono-cell">VOCALS</span>
            <div class="admin-meter-track"><div class="admin-meter-fill fill-vocals" id="admin-meter-vocals"></div></div>
          </div>
          <div class="admin-meter-row">
            <span class="mono-cell">MELODY / MID</span>
            <div class="admin-meter-track"><div class="admin-meter-fill fill-mid" id="admin-meter-mid"></div></div>
          </div>
          <div class="admin-meter-row">
            <span class="mono-cell">HIGHS / AIR</span>
            <div class="admin-meter-track"><div class="admin-meter-fill fill-high" id="admin-meter-high"></div></div>
          </div>
        </div>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">5-Band Calibration & Tap BPM</h2>
          <span class="panel-meta mono-cell" id="audio-bpm-readout">${stats.audioBpm.toFixed(1)} BPM</span>
        </div>

        <div class="bpm-bar">
          <button type="button" class="studio-btn studio-btn-primary" id="audio-tap-bpm-btn">Tap BPM</button>
          <button type="button" class="studio-btn studio-btn-sm" id="audio-bpm-down-btn">-1 BPM</button>
          <button type="button" class="studio-btn studio-btn-sm" id="audio-bpm-up-btn">+1 BPM</button>
          <button type="button" class="studio-btn studio-btn-sm" id="audio-nudge-back-btn">Phase -</button>
          <button type="button" class="studio-btn studio-btn-sm" id="audio-nudge-fwd-btn">Phase +</button>
        </div>

        <div class="field-row-2">
          <label class="field-label">
            <span>Master Sensitivity (${r.masterSensitivity.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="masterSensitivity" min="0.4" max="2.0" step="0.05" value="${r.masterSensitivity.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Sub-Bass Glow (${r.subBassGain.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="subBassGain" min="0" max="2.0" step="0.05" value="${r.subBassGain.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Drum Transients (${r.drumGain.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="drumGain" min="0" max="2.0" step="0.05" value="${r.drumGain.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Vocal Spotlight (${r.vocalGain.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="vocalGain" min="0" max="2.0" step="0.05" value="${r.vocalGain.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Melody / Synth (${r.midGain.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="midGain" min="0" max="2.0" step="0.05" value="${r.midGain.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Highs / Sparkle (${r.highGain.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-audio-gain="highGain" min="0" max="2.0" step="0.05" value="${r.highGain.toFixed(2)}" />
          </label>
        </div>

        <div class="segmented-row">
          <button type="button" class="seg-btn ${r.vocalSpotlightEnabled ? 'is-active' : ''}" id="audio-toggle-vocal-spot-btn">
            DJ Vocal Spotlight: ${r.vocalSpotlightEnabled ? 'On' : 'Off'}
          </button>
          <button type="button" class="seg-btn ${r.autoDropPyro ? 'is-active' : ''}" id="audio-toggle-auto-drop-btn">
            Auto-Drop Pyro: ${r.autoDropPyro ? 'On' : 'Off'}
          </button>
          <button type="button" class="studio-btn studio-btn-ghost studio-btn-sm" id="audio-reset-gains-btn">Reset Gains</button>
        </div>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Preload Track Library & Queue</h2>
          <p class="panel-desc">Play saved local tracks or external HTTPS audio URLs on demand with zero startup delay.</p>
        </div>
        <button type="button" class="studio-btn studio-btn-sm" data-admin-section="assets">Add Track to Library</button>
      </div>
      ${
        audioAssets.length === 0
          ? `<div class="studio-empty">No saved tracks yet. Upload MP3/WAV files in Media Library or click "Load Local MP3 / WAV" above to test immediately.</div>`
          : `
        <div class="preset-list">
          ${audioAssets
            .map(
              (track) => `
            <div class="preset-row">
              <div class="preset-info">
                <div class="preset-name">${escapeHtml(track.label)}</div>
                <div class="preset-meta">${
                  track.sourceKind === 'local-vault'
                    ? `Local Library · ${formatBytes(track.fileSizeBytes)}`
                    : `HTTPS Stream · ${escapeHtml(track.externalUrl)}`
                }</div>
              </div>
              <div class="preset-actions">
                ${
                  track.sourceKind === 'local-vault'
                    ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-primary" data-play-vault-audio="${escapeHtml(track.vaultKey)}">Load & Play</button>`
                    : `<button type="button" class="studio-btn studio-btn-sm studio-btn-primary" data-play-url-audio="${escapeHtml(track.externalUrl)}" data-play-url-label="${escapeHtml(track.label)}">Stream Track</button>`
                }
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `
      }
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">30-Second Live Audio Routing Guide</h2>
          <p class="panel-desc">Connect Rekordbox, Serato, Traktor, or VirtualDJ directly to the 5-band stage lights with zero audio echo.</p>
        </div>
        <span class="panel-meta">Zero-Feedback Loop</span>
      </div>
      <div class="audio-guide-grid">
        <div class="audio-guide-card">
          <div class="control-label">Option 1 · USB DJ Controller / Interface</div>
          <div class="preset-name">Pioneer DDJ-400 / FLX4 / Scarlett</div>
          <p class="table-note">Plug your controller or audio interface in via USB, switch to <strong>Live Music Input</strong> above, click <strong>Scan</strong>, select your USB device, and press <strong>Start Mic / Line-In</strong>.</p>
        </div>
        <div class="audio-guide-card">
          <div class="control-label">Option 2 · macOS Software Loopback</div>
          <div class="preset-name">Rekordbox / Serato + BlackHole 2ch</div>
          <p class="table-note">Install free <strong>BlackHole 2ch</strong>, create a Multi-Output Device in Audio MIDI Setup (Headphones + BlackHole), route DJ Master to it, and select <strong>BlackHole 2ch</strong> as your live input.</p>
        </div>
        <div class="audio-guide-card">
          <div class="control-label">Option 3 · Windows & Quick Tab Capture</div>
          <div class="preset-name">Desktop Audio / SoundCloud / YouTube</div>
          <p class="table-note">Click <strong>Capture Rekordbox / Tab Audio</strong> above, choose your screen or browser tab, and enable <strong>Share system audio</strong> (Windows Stereo Mix / VB-Cable also works via Line-In).</p>
        </div>
      </div>
    </div>
  `;
}
