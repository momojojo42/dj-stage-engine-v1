import { CAMERA_PRESET_ORDER } from '../../../config/cameras';
import { SHOW_MACRO_PADS } from '../../../config/showMacros';
import type { PerformanceTier, RecordingAspectId } from '../../../types/stage';
import { escapeHtml } from '../../../utils/domUtils';
import type { AdminViewContext } from '../types';

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const ASPECT_OPTIONS: readonly { id: RecordingAspectId; label: string; spec: string }[] = [
  { id: '16:9', label: '16:9 YouTube', spec: '1920×1080 · 60fps' },
  { id: '9:16', label: '9:16 TikTok / Reels', spec: '1080×1920 · 60fps' },
  { id: '3:4', label: '3:4 Xiaohongshu', spec: '1080×1440 · 60fps' }
];

const TIER_OPTIONS: readonly { id: PerformanceTier; label: string; desc: string }[] = [
  { id: 'laptop-safe', label: 'Laptop Safe', desc: 'Standard HD · 50% crowd · Rekordbox + OBS friendly' },
  { id: 'balanced', label: 'Balanced', desc: 'Sharp HD · 2,500 fans · 60 FPS default' },
  { id: 'ultra', label: 'Festival Ultra', desc: 'Ultra Sharp · full cinema bloom' }
];

export function renderRecordingView(ctx: AdminViewContext): string {
  const {
    stats,
    cleanObsUrl,
    recordingAspect,
    recordingAutoDirector,
    showFramingGuide,
    recordingStatus,
    midiState
  } = ctx;

  const isRec = recordingStatus.isRecording;

  return `
    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Multi-Format Stage Recorder</h2>
          <span class="panel-meta mono-cell ${isRec ? 'rec-live-tag' : ''}" id="rec-status-readout">
            ${isRec ? `REC ${formatTimer(recordingStatus.elapsedSec)} · ${recordingStatus.aspect} 1080p ${recordingStatus.formatLabel}` : 'Ready · 1080p60 Native MP4'}
          </span>
        </div>

        <div class="control-group">
          <div class="control-label">Export Aspect Ratio & Framing</div>
          <div class="segmented-row">
            ${ASPECT_OPTIONS.map(
              (opt) => `
              <button type="button" class="seg-btn ${recordingAspect === opt.id ? 'is-active' : ''}" data-rec-aspect="${opt.id}" ${isRec ? 'disabled' : ''}>
                ${escapeHtml(opt.label)}
              </button>
            `
            ).join('')}
          </div>
        </div>

        <div class="segmented-row">
          <button type="button" class="seg-btn ${recordingAutoDirector ? 'is-active' : ''}" id="rec-auto-director-btn" ${isRec ? 'disabled' : ''}>
            Auto-Director Multi-Cam: ${recordingAutoDirector ? 'On' : 'Off'}
          </button>
          <button type="button" class="seg-btn ${showFramingGuide ? 'is-active' : ''}" id="rec-framing-guide-btn">
            Safe-Area Guide: ${showFramingGuide ? 'Visible' : 'Off'}
          </button>
        </div>

        <div class="audio-deck-actions">
          <button type="button" class="studio-btn ${isRec ? 'studio-btn-record-active' : 'studio-btn-primary'}" id="rec-toggle-btn">
            ${isRec ? `Stop & Download (${formatTimer(recordingStatus.elapsedSec)})` : `Record ${recordingAspect} · 1080p60 MP4`}
          </button>
        </div>

        <div class="milestone-list-summary">
          <div class="field-inline" style="width:100%;">
            <input type="text" class="studio-input mono-cell" readonly value="${escapeHtml(cleanObsUrl)}" />
            <button type="button" class="studio-btn" id="rec-copy-obs-btn">Copy OBS URL</button>
          </div>
        </div>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Live Camera Console & GPU Tier</h2>
          <span class="panel-meta">Active: ${escapeHtml(stats.activeCamera)} · ${stats.crowdCount.toLocaleString()} fans</span>
        </div>
        <div class="camera-grid">
          ${CAMERA_PRESET_ORDER.map(
            (cam, idx) => `
            <button type="button" class="seg-btn ${!stats.autoCam && stats.activeCamera === cam ? 'is-active' : ''}" data-set-cam="${escapeHtml(cam)}">
              <span class="cam-num">${idx + 1}</span> ${escapeHtml(cam)}
            </button>
          `
          ).join('')}
        </div>
        <div class="segmented-row">
          <button type="button" class="seg-btn ${stats.autoCam ? 'is-active' : ''}" id="rec-autocam-btn">Auto-Cam Rail: ${stats.autoCam ? 'On' : 'Off'}</button>
          <button type="button" class="seg-btn ${stats.orbitEnabled ? 'is-active' : ''}" id="rec-orbit-btn">Manual Orbit: ${stats.orbitEnabled ? 'On' : 'Off'}</button>
        </div>
        <div class="control-group">
          <div class="control-label">GPU Performance Tier</div>
          <div class="segmented-row">
            ${TIER_OPTIONS.map(
              (t) => `
              <button type="button" class="seg-btn ${stats.performanceTier === t.id ? 'is-active' : ''}" data-perf-tier="${t.id}" title="${escapeHtml(t.desc)}">
                ${escapeHtml(t.label)}
              </button>
            `
            ).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Track ID / "Now Playing" Broadcast Overlay</h2>
          <p class="panel-desc">Display a clean lower-left Track ID card on the live stage & OBS feed. Loading any local MP3 auto-fills the track title.</p>
        </div>
        <button type="button" class="seg-btn ${stats.trackIdOverlay.visible ? 'is-active' : ''}" id="track-id-toggle-btn">
          Overlay: ${stats.trackIdOverlay.visible ? 'Visible' : 'Hidden'}
        </button>
      </div>
      <div class="field-row-2">
        <label class="field-label">
          <span>Track Title</span>
          <input type="text" class="studio-input" id="track-id-title-input" maxlength="64" value="${escapeHtml(stats.trackIdOverlay.title)}" placeholder="e.g. Baile Pulse (VIP Edit)" />
        </label>
        <label class="field-label">
          <span>Artist / Remix Credit</span>
          <input type="text" class="studio-input" id="track-id-artist-input" maxlength="48" value="${escapeHtml(stats.trackIdOverlay.artist)}" placeholder="e.g. RANDOM.JO" />
        </label>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">One-Tap Show Macro Pads & Web MIDI Hardware Bridge</h2>
          <p class="panel-desc">Trigger choreographed drops, cameras, and crowd waves in one click, via Shift+1–8 on Stage, or from a Pioneer DDJ-400 / FLX4 / Launchpad. Learned pad mappings auto-save in your browser.</p>
        </div>
        <div class="panel-toolbar">
          <span class="mono-cell">${
            midiState.connected
              ? midiState.deviceNames.length > 0
                ? `MIDI: ${escapeHtml(midiState.deviceNames[0])}`
                : 'MIDI Ready (No Device)'
              : 'MIDI Off'
          }</span>
          <button type="button" class="studio-btn studio-btn-sm ${midiState.connected ? 'is-active' : ''}" id="midi-connect-btn">
            ${midiState.connected ? 'Disconnect MIDI' : 'Connect MIDI Controller'}
          </button>
          <button type="button" class="studio-btn studio-btn-sm studio-btn-ghost" id="midi-reset-btn" ${!midiState.connected ? 'disabled' : ''}>
            Reset Pads
          </button>
        </div>
      </div>

      <div class="macro-pad-grid">
        ${SHOW_MACRO_PADS.map((pad) => {
          const mappedNote = midiState.mappings[pad.id];
          const isLearning = midiState.learningMacroId === pad.id;
          return `
            <div class="macro-pad-card macro-accent-${pad.accent}">
              <button type="button" class="macro-trigger-btn" data-trigger-macro="${escapeHtml(pad.id)}">
                <div class="macro-pad-top">
                  <span class="macro-pad-title">${escapeHtml(pad.label)}</span>
                  <span class="mono-cell">${escapeHtml(pad.hotkey)}</span>
                </div>
                <div class="macro-pad-summary">${escapeHtml(pad.summary)}</div>
              </button>
              <div class="macro-pad-foot">
                <span class="mono-cell">MIDI #${mappedNote ?? '--'}</span>
                <button type="button" class="studio-btn studio-btn-xs ${isLearning ? 'studio-btn-primary' : 'studio-btn-ghost'}" data-midi-learn="${escapeHtml(pad.id)}" ${!midiState.connected ? 'disabled' : ''}>
                  ${isLearning ? 'Press Pad...' : 'Learn'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      ${
        midiState.connected
          ? `<div class="table-note mono-cell">Last MIDI Input: ${escapeHtml(midiState.lastMessageLabel)}</div>`
          : ''
      }
    </div>
  `;
}
