import { BLUEPRINT_LIMITS } from '../../../types/studio';
import { escapeHtml } from '../../../utils/domUtils';
import { CROWD_WAVE_OPTIONS, SIGNAGE_PALETTES } from '../constants';
import type { AdminViewContext } from '../types';

export function renderOverviewView(ctx: AdminViewContext): string {
  const { stats, presets, currentUser } = ctx;

  const presetRows =
    presets.length === 0
      ? `<div class="studio-empty">No saved stage presets yet. Customize your stage name, colors, and scene below, then save your first preset.</div>`
      : `<div class="preset-list">
          ${presets
            .map(
              (p) => `
            <div class="preset-row">
              <div class="preset-swatches" aria-hidden="true">
                <span style="background:${escapeHtml(p.signagePrimaryColor)}"></span>
                <span style="background:${escapeHtml(p.signageSecondaryColor)}"></span>
              </div>
              <div class="preset-info">
                <div class="preset-name">${escapeHtml(p.name)}</div>
                <div class="preset-meta">${escapeHtml(p.stageName)} · ${p.episode.toUpperCase()} · ${escapeHtml(p.skyMode)} · ${escapeHtml(p.ledMode)} · ${escapeHtml(p.activeCamera)}</div>
              </div>
              <div class="preset-actions">
                <button type="button" class="studio-btn studio-btn-sm studio-btn-primary" data-load-preset="${escapeHtml(p.id)}">Load</button>
                <button type="button" class="studio-btn studio-btn-sm studio-btn-danger" data-delete-preset="${escapeHtml(p.id)}">Delete</button>
              </div>
            </div>
          `
            )
            .join('')}
        </div>`;

  return `
    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Booth Identity & Signage</h2>
          <span class="panel-meta">Live Synced to 3D Booth</span>
        </div>
        <form class="studio-form" id="overview-branding-form">
          <label class="field-label">
            <span>DJ Stage Name (max ${BLUEPRINT_LIMITS.STAGE_NAME_MAX} chars)</span>
            <div class="field-inline">
              <input type="text" class="studio-input" id="stage-name-input" maxlength="${BLUEPRINT_LIMITS.STAGE_NAME_MAX}" value="${escapeHtml(stats.stageName)}" placeholder="e.g. DJ KIRA / RANDOM.JO" />
              <button type="submit" class="studio-btn studio-btn-primary">Apply</button>
            </div>
          </label>
          <div class="active-slot-bar">
            <div>
              <div class="control-label">Front Booth Logo (PNG / SVG)</div>
              <div class="preset-name">${stats.customBoothLogoLabel ? escapeHtml(stats.customBoothLogoLabel) : 'Text Signage Mode'}</div>
            </div>
            <div class="row-action-btns">
              <button type="button" class="studio-btn studio-btn-sm" id="booth-logo-upload-btn">Upload Logo</button>
              <input type="file" id="booth-logo-file-input" accept="image/png,image/svg+xml,image/webp" hidden />
              ${
                stats.customBoothLogoLabel
                  ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-danger" id="clear-booth-logo-btn">Clear</button>`
                  : ''
              }
            </div>
          </div>
          <div class="field-row-2">
            <label class="field-label">
              <span>Primary Signage Color</span>
              <div class="color-picker-row">
                <input type="color" class="studio-color" id="signage-primary-input" value="${escapeHtml(stats.signagePrimaryColor)}" />
                <span class="mono-value" id="signage-primary-hex">${escapeHtml(stats.signagePrimaryColor.toUpperCase())}</span>
              </div>
            </label>
            <label class="field-label">
              <span>Secondary Accent Color</span>
              <div class="color-picker-row">
                <input type="color" class="studio-color" id="signage-secondary-input" value="${escapeHtml(stats.signageSecondaryColor)}" />
                <span class="mono-value" id="signage-secondary-hex">${escapeHtml(stats.signageSecondaryColor.toUpperCase())}</span>
              </div>
            </label>
          </div>
          <div class="palette-strip">
            ${SIGNAGE_PALETTES.map(
              (pal) => `
              <button type="button" class="palette-btn" data-palette-primary="${pal.primary}" data-palette-secondary="${pal.secondary}">
                <span class="palette-chip" style="background:linear-gradient(90deg, ${pal.primary}, ${pal.secondary})"></span>
                <span>${escapeHtml(pal.label)}</span>
              </button>
            `
            ).join('')}
          </div>
        </form>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Live Show Console</h2>
          <span class="panel-meta">Instant WebGL + Dual-Tab Control</span>
        </div>
        <div class="control-group">
          <div class="control-label">Episode World</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${stats.episode === 'ep07' ? 'is-active' : ''}" data-set-episode="ep07">EP.07 Heartbeat Protocol</button>
            <button type="button" class="seg-btn ${stats.episode === 'ep08' ? 'is-active' : ''}" data-set-episode="ep08">EP.08 Cloud Cat Cafe</button>
          </div>
        </div>
        <div class="control-group">
          <div class="control-label">Sky Lighting & DJ Outfit</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${stats.skyMode === 'sunset' ? 'is-active' : ''}" data-set-sky="sunset">Golden Sunset</button>
            <button type="button" class="seg-btn ${stats.skyMode === 'night' ? 'is-active' : ''}" data-set-sky="night">Festival Night</button>
            <button type="button" class="seg-btn ${stats.djOutfit === 'frost' ? 'is-active' : ''}" data-set-outfit="frost">Frost White</button>
            <button type="button" class="seg-btn ${stats.djOutfit === 'obsidian' ? 'is-active' : ''}" data-set-outfit="obsidian">Obsidian</button>
          </div>
        </div>
        <div class="control-group">
          <div class="control-label">38m LED Wall Mode</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${stats.ledMode === 'video' ? 'is-active' : ''}" data-set-led="video">AI Video</button>
            <button type="button" class="seg-btn ${stats.ledMode === 'coaster-3d' ? 'is-active' : ''}" data-set-led="coaster-3d">3D Coaster</button>
            <button type="button" class="seg-btn ${stats.ledMode === 'coaster-hybrid' ? 'is-active' : ''}" data-set-led="coaster-hybrid">2D Hybrid</button>
            <button type="button" class="seg-btn ${stats.ledMode === 'plate' ? 'is-active' : ''}" data-set-led="plate">Still Plate</button>
          </div>
        </div>
        <div class="control-group">
          <div class="control-label">Crowd Formation (2,500 Fans)</div>
          <div class="segmented-row">
            ${CROWD_WAVE_OPTIONS.map(
              ([id, label]) =>
                `<button type="button" class="seg-btn ${stats.crowdWave === id ? 'is-active' : ''}" data-set-wave="${id}">${label}</button>`
            ).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Saved Stage Presets</h2>
          <p class="panel-desc">${currentUser ? 'Synced to your cloud DJ account across devices.' : 'Stored locally on this browser. Sign in with Google in the sidebar to sync across devices.'}</p>
        </div>
        <form class="preset-save-inline" id="save-preset-form">
          <input type="text" class="studio-input" id="preset-name-input" maxlength="${BLUEPRINT_LIMITS.PRESET_NAME_MAX}" placeholder="Preset name (e.g. Sunset Baile Set)" required />
          <button type="submit" class="studio-btn studio-btn-primary">Save Current Stage</button>
        </form>
      </div>
      ${presetRows}
    </div>
  `;
}
