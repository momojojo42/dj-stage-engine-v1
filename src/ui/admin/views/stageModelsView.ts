import { formatBytes } from '../../../services/assetVault';
import { BLUEPRINT_LIMITS } from '../../../types/studio';
import { escapeHtml } from '../../../utils/domUtils';
import { BOOTH_FINISH_OPTIONS } from '../constants';
import type { AdminViewContext } from '../types';

export function renderStageModelsView(ctx: AdminViewContext): string {
  const { stats, assets } = ctx;
  const stageGlbs = assets.filter((a) => a.kind === 'stage-glb');
  const ledMediaAssets = assets.filter((a) => a.kind === 'scene-video' || a.kind === 'scene-image');
  const skyboxAssets = assets.filter((a) => a.kind === 'skybox');
  const st = stats.customStageTransform;

  return `
    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Booth Branding & Surface Finish</h2>
          <span class="panel-meta">Illuminated Touring Booth</span>
        </div>
        <form class="studio-form" id="overview-branding-form">
          <label class="field-label">
            <span>Illuminated Front Booth Name</span>
            <div class="field-inline">
              <input type="text" class="studio-input" id="stage-name-input" maxlength="${BLUEPRINT_LIMITS.STAGE_NAME_MAX}" value="${escapeHtml(stats.stageName)}" />
              <button type="submit" class="studio-btn studio-btn-primary">Update</button>
            </div>
          </label>
          <div class="active-slot-bar">
            <div>
              <div class="control-label">Custom Booth Logo (PNG / SVG)</div>
              <div class="preset-name">${stats.customBoothLogoLabel ? escapeHtml(stats.customBoothLogoLabel) : 'Using Illuminated Text Name'}</div>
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
              <span>Primary Glow</span>
              <div class="color-picker-row">
                <input type="color" class="studio-color" id="signage-primary-input" value="${escapeHtml(stats.signagePrimaryColor)}" />
                <span class="mono-value" id="signage-primary-hex">${escapeHtml(stats.signagePrimaryColor.toUpperCase())}</span>
              </div>
            </label>
            <label class="field-label">
              <span>Secondary Glow</span>
              <div class="color-picker-row">
                <input type="color" class="studio-color" id="signage-secondary-input" value="${escapeHtml(stats.signageSecondaryColor)}" />
                <span class="mono-value" id="signage-secondary-hex">${escapeHtml(stats.signageSecondaryColor.toUpperCase())}</span>
              </div>
            </label>
          </div>
        </form>

        <div class="control-group">
          <div class="control-label">Booth Cabinet Material Finish</div>
          <div class="segmented-row">
            ${BOOTH_FINISH_OPTIONS.map(
              (opt) =>
                `<button type="button" class="seg-btn ${stats.boothFinish === opt.id ? 'is-active' : ''}" data-set-booth-finish="${opt.id}">${escapeHtml(opt.label)}</button>`
            ).join('')}
          </div>
        </div>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Custom 3D Stage Architecture (.GLB)</h2>
          <span class="panel-meta">Auto-Fit + Transform</span>
        </div>
        <div class="active-slot-bar">
          <div>
            <div class="control-label">Loaded Stage Model</div>
            <div class="preset-name">${stats.customStageLabel ? escapeHtml(stats.customStageLabel) : 'Built-In Festival Mega-Stage'}</div>
          </div>
          ${
            stats.customStageLabel
              ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-danger" id="clear-custom-stage-btn">Clear Model</button>`
              : ''
          }
        </div>

        <div class="field-inline">
          <button type="button" class="studio-btn studio-btn-primary" id="direct-stage-upload-btn">Upload & Load .GLB Stage</button>
          <input type="file" id="direct-stage-file-input" accept=".glb,.gltf" hidden />
        </div>

        <div class="control-group">
          <div class="control-label">Placement Mode</div>
          <div class="segmented-row">
            <button type="button" class="seg-btn ${st.placementMode === 'overlay' ? 'is-active' : ''}" data-stage-placement="overlay">Overlay on Stage</button>
            <button type="button" class="seg-btn ${st.placementMode === 'replace-truss' ? 'is-active' : ''}" data-stage-placement="replace-truss">Replace Truss</button>
            <button type="button" class="seg-btn ${st.placementMode === 'replace-all' ? 'is-active' : ''}" data-stage-placement="replace-all">Replace Truss + LED</button>
          </div>
        </div>

        <div class="field-row-2">
          <label class="field-label">
            <span>Scale (${st.scale.toFixed(2)}x)</span>
            <input type="range" class="studio-range" data-stage-range="scale" min="0.2" max="4.0" step="0.05" value="${st.scale.toFixed(2)}" />
          </label>
          <label class="field-label">
            <span>Rotate Y (${Math.round(st.rotationYDeg)}°)</span>
            <input type="range" class="studio-range" data-stage-range="rotationYDeg" min="-180" max="180" step="5" value="${Math.round(st.rotationYDeg)}" />
          </label>
          <label class="field-label">
            <span>Offset X (${st.offsetX.toFixed(1)}m)</span>
            <input type="range" class="studio-range" data-stage-range="offsetX" min="-16" max="16" step="0.2" value="${st.offsetX.toFixed(1)}" />
          </label>
          <label class="field-label">
            <span>Offset Y (${st.offsetY.toFixed(1)}m)</span>
            <input type="range" class="studio-range" data-stage-range="offsetY" min="-3" max="10" step="0.2" value="${st.offsetY.toFixed(1)}" />
          </label>
          <label class="field-label">
            <span>Offset Z (${st.offsetZ.toFixed(1)}m)</span>
            <input type="range" class="studio-range" data-stage-range="offsetZ" min="-20" max="10" step="0.2" value="${st.offsetZ.toFixed(1)}" />
          </label>
          <label class="field-label">
            <span>Wet Deck Reflection</span>
            <button type="button" class="seg-btn ${st.reflectInFloor ? 'is-active' : ''}" id="toggle-stage-reflect-btn">${st.reflectInFloor ? 'Reflected On' : 'Skipped (Fast)'}</button>
          </label>
        </div>

        ${
          stageGlbs.length > 0
            ? `
          <div class="preset-list">
            ${stageGlbs
              .map(
                (s) => `
              <div class="preset-row">
                <div class="preset-info">
                  <div class="preset-name">${escapeHtml(s.label)}</div>
                  <div class="preset-meta">${s.sourceKind === 'local-vault' ? formatBytes(s.fileSizeBytes) : 'External HTTPS'}</div>
                </div>
                <button type="button" class="studio-btn studio-btn-xs studio-btn-primary" data-activate-asset="${escapeHtml(s.id)}">Load Stage</button>
              </div>
            `
              )
              .join('')}
          </div>
        `
            : ''
        }
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <div>
          <h2 class="panel-title">Scene Importer (LED Media, Skyboxes & Scene Packs)</h2>
          <p class="panel-desc">Swap the 38m curved LED wall video/image, load custom equirectangular or HDR skyboxes, or import/export full JSON Scene Packs.</p>
        </div>
        <div class="panel-toolbar">
          <button type="button" class="studio-btn studio-btn-sm" id="export-scene-pack-btn">Export Scene Pack (.json)</button>
          <button type="button" class="studio-btn studio-btn-sm studio-btn-primary" id="import-scene-pack-btn">Import Scene Pack (.json)</button>
          <input type="file" id="import-scene-pack-input" accept=".json,application/json" hidden />
        </div>
      </div>

      <div class="scene-import-grid">
        <div class="scene-import-card">
          <div class="control-label">Custom LED Wall Video or Image</div>
          <div class="preset-name">${stats.customLedMediaLabel ? escapeHtml(stats.customLedMediaLabel) : 'Built-In Episode Visuals'}</div>
          <div class="field-inline" style="margin-top:8px;">
            <button type="button" class="studio-btn studio-btn-sm studio-btn-primary" id="direct-led-upload-btn">Import Video / Image</button>
            <input type="file" id="direct-led-file-input" accept="video/mp4,video/webm,image/png,image/jpeg,image/webp" hidden />
            ${
              stats.customLedMediaKind !== 'none'
                ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-danger" id="clear-custom-led-btn">Reset LED</button>`
                : ''
            }
          </div>
          ${
            ledMediaAssets.length > 0
              ? `<div class="preset-chip-row">
                  ${ledMediaAssets
                    .slice(0, 6)
                    .map(
                      (m) =>
                        `<button type="button" class="studio-btn studio-btn-xs" data-activate-asset="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>

        <div class="scene-import-card">
          <div class="control-label">Custom Skybox (.HDR or Panorama)</div>
          <div class="preset-name">${stats.customSkyboxLabel ? escapeHtml(stats.customSkyboxLabel) : 'Procedural Sunset / Night Sky Dome'}</div>
          <div class="field-inline" style="margin-top:8px;">
            <button type="button" class="studio-btn studio-btn-sm studio-btn-primary" id="direct-skybox-upload-btn">Import Skybox</button>
            <input type="file" id="direct-skybox-file-input" accept=".hdr,image/png,image/jpeg,image/webp" hidden />
            ${
              stats.customSkyboxLabel
                ? `<button type="button" class="studio-btn studio-btn-sm studio-btn-danger" id="clear-custom-skybox-btn">Reset Sky</button>`
                : ''
            }
          </div>
          ${
            skyboxAssets.length > 0
              ? `<div class="preset-chip-row">
                  ${skyboxAssets
                    .slice(0, 6)
                    .map(
                      (m) =>
                        `<button type="button" class="studio-btn studio-btn-xs" data-activate-asset="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}
