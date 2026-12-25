import { formatBytes } from '../../../services/assetVault';
import { escapeHtml } from '../../../utils/domUtils';
import { AVATAR_LOOK_PRESETS } from '../constants';
import type { AdminViewContext } from '../types';

export function renderAvatarView(ctx: AdminViewContext): string {
  const { stats, assets } = ctx;
  const avatarAssets = assets.filter((a) => a.kind === 'avatar-glb');
  const av = stats.avatarStyle;
  const wc = stats.webcamPip;

  return `
    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Performer Mode & Live Webcam Behind Booth</h2>
          <p class="panel-desc">Perform as the 3D Avatar, place your real webcam (with optional green-screen chroma-key cutout) directly behind the festival decks, or leave the booth clear.</p>
        </div>
        <span class="panel-meta mono-cell">${wc.active ? 'WEBCAM LIVE' : stats.performerMode === 'none' ? 'EMPTY BOOTH' : '3D AVATAR'}</span>
      </div>

      <div class="studio-grid-2">
        <div class="studio-form">
          <div class="control-group">
            <div class="control-label">Booth Performer Mode</div>
            <div class="segmented-row">
              <button type="button" class="seg-btn ${stats.performerMode === 'avatar' ? 'is-active' : ''}" data-performer-mode="avatar">3D Avatar</button>
              <button type="button" class="seg-btn ${stats.performerMode === 'webcam' ? 'is-active' : ''}" data-performer-mode="webcam">Live Webcam PIP</button>
              <button type="button" class="seg-btn ${stats.performerMode === 'none' ? 'is-active' : ''}" data-performer-mode="none">No Avatar</button>
            </div>
          </div>

          <div class="audio-deck-actions">
            <button type="button" class="studio-btn ${wc.active ? 'studio-btn-danger' : 'studio-btn-primary'}" id="webcam-toggle-btn">
              ${wc.active ? 'Stop Live Webcam' : 'Start Webcam Behind Booth'}
            </button>
            <button type="button" class="seg-btn ${wc.mirror ? 'is-active' : ''}" id="webcam-mirror-btn">
              Mirror: ${wc.mirror ? 'On' : 'Off'}
            </button>
            <button type="button" class="seg-btn ${wc.chromaKeyEnabled ? 'is-active' : ''}" id="webcam-chroma-btn">
              Green-Screen Key: ${wc.chromaKeyEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div class="control-group">
            <div class="control-label">Webcam Frame Style</div>
            <div class="segmented-row">
              <button type="button" class="seg-btn ${wc.frameStyle === 'rounded' ? 'is-active' : ''}" data-webcam-frame="rounded">Rounded Panel</button>
              <button type="button" class="seg-btn ${wc.frameStyle === 'circle' ? 'is-active' : ''}" data-webcam-frame="circle">Studio Circle</button>
              <button type="button" class="seg-btn ${wc.frameStyle === 'cutout' ? 'is-active' : ''}" data-webcam-frame="cutout">Borderless Cutout</button>
            </div>
          </div>
        </div>

        <div class="field-row-2">
          <label class="field-label">
            <span>Webcam Scale (${wc.scale.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-webcam-range="scale" min="0.55" max="1.55" step="0.02" value="${wc.scale.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Vertical Height (${wc.offsetY >= 0 ? '+' : ''}${wc.offsetY.toFixed(2)}m)</span>
            <input type="range" class="studio-range" data-webcam-range="offsetY" min="-0.45" max="0.55" step="0.02" value="${wc.offsetY.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Chroma Key Backdrop Color</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" id="webcam-key-color" value="${escapeHtml(wc.chromaKeyColor)}" />
              <span class="mono-value" id="webcam-key-color-hex">${escapeHtml(wc.chromaKeyColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Key Tolerance (${wc.chromaTolerance.toFixed(2)})</span>
            <input type="range" class="studio-range" data-webcam-range="chromaTolerance" min="0.05" max="0.65" step="0.01" value="${wc.chromaTolerance.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Edge Smoothness (${wc.chromaSmoothness.toFixed(2)})</span>
            <input type="range" class="studio-range" data-webcam-range="chromaSmoothness" min="0.01" max="0.28" step="0.01" value="${wc.chromaSmoothness.toFixed(2)}" />
          </label>
          <div class="field-label">
            <span>Quick Camera Check</span>
            <div class="segmented-row">
              <button type="button" class="seg-btn ${stats.activeCamera === 'Booth Close-Up' ? 'is-active' : ''}" data-set-cam="Booth Close-Up">Booth Close-Up</button>
              <button type="button" class="seg-btn ${stats.activeCamera === 'Hero' ? 'is-active' : ''}" data-set-cam="Hero">Hero Stage</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">3D Avatar Style Studio</h2>
          <button type="button" class="studio-btn studio-btn-xs" id="avatar-reset-style-btn">Reset Default</button>
        </div>
        <div class="control-group">
          <div class="control-label">Base Outfit & Camera Angle</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${stats.djOutfit === 'frost' ? 'is-active' : ''}" data-set-outfit="frost">Frost White</button>
            <button type="button" class="seg-btn ${stats.djOutfit === 'obsidian' ? 'is-active' : ''}" data-set-outfit="obsidian">Obsidian</button>
            <button type="button" class="seg-btn ${stats.activeCamera === 'Booth Close-Up' ? 'is-active' : ''}" data-set-cam="Booth Close-Up">Close-Up</button>
            <button type="button" class="seg-btn ${stats.activeCamera === 'Rear Booth' ? 'is-active' : ''}" data-set-cam="Rear Booth">Rear Rig</button>
          </div>
        </div>

        <div class="control-group">
          <div class="control-label">Quick Look Presets</div>
          <div class="palette-strip">
            ${AVATAR_LOOK_PRESETS.map(
              (p, idx) => `
              <button type="button" class="palette-btn" data-avatar-preset="${idx}">
                <span class="palette-chip" style="background:linear-gradient(90deg, ${p.style.hairColor}, ${p.style.accentColor})"></span>
                <span>${escapeHtml(p.label)}</span>
              </button>
            `
            ).join('')}
          </div>
        </div>

        <div class="field-row-2">
          <label class="field-label">
            <span>Hair Color</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" data-avatar-color="hairColor" value="${escapeHtml(av.hairColor)}" />
              <span class="mono-value">${escapeHtml(av.hairColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Top / Jacket</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" data-avatar-color="topColor" value="${escapeHtml(av.topColor)}" />
              <span class="mono-value">${escapeHtml(av.topColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Cargo Pants</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" data-avatar-color="pantsColor" value="${escapeHtml(av.pantsColor)}" />
              <span class="mono-value">${escapeHtml(av.pantsColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Tech Clips & Accents</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" data-avatar-color="accentColor" value="${escapeHtml(av.accentColor)}" />
              <span class="mono-value">${escapeHtml(av.accentColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Headphones Shell</span>
            <div class="color-picker-row">
              <input type="color" class="studio-color" data-avatar-color="headphoneColor" value="${escapeHtml(av.headphoneColor)}" />
              <span class="mono-value">${escapeHtml(av.headphoneColor.toUpperCase())}</span>
            </div>
          </label>
          <label class="field-label">
            <span>Avatar Scale (${av.scale.toFixed(2)}x)</span>
            <div class="range-row">
              <input type="range" class="studio-range" id="avatar-scale-range" min="0.85" max="1.20" step="0.01" value="${av.scale.toFixed(2)}" />
            </div>
          </label>
        </div>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Custom .GLB DJ Avatar Slot</h2>
          <span class="panel-meta">Auto-Fitted Behind Booth</span>
        </div>
        <div class="active-slot-bar">
          <div>
            <div class="control-label">Active 3D Avatar</div>
            <div class="preset-name">${stats.customAvatarLabel ? escapeHtml(stats.customAvatarLabel) : 'Default Hero DJ'}</div>
          </div>
          ${
            stats.customAvatarLabel
              ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-danger" id="clear-custom-avatar-btn">Restore Default</button>`
              : ''
          }
        </div>
        <p class="panel-desc">
          Import any <code>.glb</code> character model. The stage automatically scales standing height behind the booth, grounds feet at floor level, plays embedded animations, and saves the file in your local Media Library.
        </p>
        <div class="field-inline">
          <button type="button" class="studio-btn studio-btn-primary" id="direct-avatar-upload-btn">Upload & Load .GLB Avatar</button>
          <input type="file" id="direct-avatar-file-input" accept=".glb,.gltf" hidden />
        </div>

        ${
          avatarAssets.length > 0
            ? `
          <div class="preset-list">
            ${avatarAssets
              .map(
                (a) => `
              <div class="preset-row">
                <div class="preset-info">
                  <div class="preset-name">${escapeHtml(a.label)}</div>
                  <div class="preset-meta">${a.sourceKind === 'local-vault' ? formatBytes(a.fileSizeBytes) : 'External HTTPS'}</div>
                </div>
                <button type="button" class="studio-btn studio-btn-xs studio-btn-primary" data-activate-asset="${escapeHtml(a.id)}">Load Avatar</button>
              </div>
            `
              )
              .join('')}
          </div>
        `
            : `<div class="studio-empty">No custom .glb avatars saved yet. Click Upload & Load above to try one live.</div>`
        }
      </div>
    </div>
  `;
}
