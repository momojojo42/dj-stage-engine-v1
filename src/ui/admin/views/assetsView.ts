import { formatBytes } from '../../../services/assetVault';
import { BLUEPRINT_LIMITS } from '../../../types/studio';
import { escapeHtml } from '../../../utils/domUtils';
import { ASSET_KIND_LABELS } from '../constants';
import type { AdminViewContext } from '../types';

export function renderAssetsView(ctx: AdminViewContext): string {
  const { assets, vaultStats, assetKindFilter, currentUser, firebaseProjectId } = ctx;
  const filteredAssets = assets.filter(
    (a) => assetKindFilter === 'all' || a.kind === assetKindFilter
  );

  return `
    <div class="kpi-strip kpi-strip-3">
      <div class="kpi-cell">
        <div class="kpi-label">Local Media Library</div>
        <div class="kpi-value">${vaultStats.count} <span class="kpi-sub">files · ${escapeHtml(formatBytes(vaultStats.totalBytes))}</span></div>
        <div class="kpi-foot">Loaded on demand — zero slowdown on stage startup</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Saved Library Items</div>
        <div class="kpi-value">${assets.length} <span class="kpi-sub">catalog items</span></div>
        <div class="kpi-foot">${currentUser ? `Cloud synced (${escapeHtml(firebaseProjectId)})` : 'Saved locally on this browser (sign in to cloud sync)'}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">Startup Load Impact</div>
        <div class="kpi-value">0 ms <span class="kpi-sub">instant open</span></div>
        <div class="kpi-foot">Media files stream only when you load them onto the stage</div>
      </div>
    </div>

    <div class="studio-grid-2">
      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Save Local File to Media Library</h2>
          <span class="panel-meta">Browser Storage + Cloud Index</span>
        </div>
        <div class="vault-dropzone" id="vault-dropzone">
          <div class="dropzone-title">Drop .GLB, .MP4, .MP3, .WAV, .PNG, or .HDR files here</div>
          <div class="dropzone-sub">Files stay saved locally in your browser so you can load them onto the stage in one click.</div>
          <div class="dropzone-controls">
            <select class="studio-select" id="vault-upload-kind">
              <option value="auto">Auto-detect asset type</option>
              <option value="stage-glb">Stage 3D Model (.glb)</option>
              <option value="avatar-glb">DJ Avatar Model (.glb)</option>
              <option value="scene-video">LED Wall Video (.mp4 / .webm)</option>
              <option value="scene-image">LED Backdrop Image (.png / .jpg)</option>
              <option value="skybox">Skybox Environment (.hdr)</option>
              <option value="audio-track">DJ Audio Track (.mp3 / .wav)</option>
            </select>
            <button type="button" class="studio-btn studio-btn-primary" id="vault-pick-file-btn">Choose File</button>
            <input type="file" id="vault-file-input" hidden accept=".glb,.gltf,.mp4,.webm,.png,.jpg,.jpeg,.webp,.hdr,.mp3,.wav,.ogg,.m4a,.flac" />
          </div>
        </div>
      </div>

      <div class="studio-panel">
        <div class="panel-head">
          <h2 class="panel-title">Register External HTTPS Asset URL</h2>
          <span class="panel-meta">Zero Browser Storage · Cloud Synced</span>
        </div>
        <form class="studio-form" id="external-asset-form">
          <div class="field-row-2">
            <label class="field-label">
              <span>Asset Label</span>
              <input type="text" class="studio-input" name="label" maxlength="${BLUEPRINT_LIMITS.ASSET_LABEL_MAX}" placeholder="e.g. Tokyo Rooftop Stage GLB" required />
            </label>
            <label class="field-label">
              <span>Asset Kind</span>
              <select class="studio-select" name="kind">
                <option value="stage-glb">Stage 3D Model (.glb)</option>
                <option value="avatar-glb">DJ Avatar Model (.glb)</option>
                <option value="scene-video">LED Wall Video (.mp4)</option>
                <option value="scene-image">LED Backdrop Image</option>
                <option value="skybox">Skybox Environment</option>
                <option value="audio-track">Audio Track</option>
              </select>
            </label>
          </div>
          <label class="field-label">
            <span>HTTPS Asset URL</span>
            <input type="url" class="studio-input" name="externalUrl" maxlength="${BLUEPRINT_LIMITS.ASSET_URL_MAX}" placeholder="https://cdn.example.com/stages/rooftop.glb" required />
          </label>
          <button type="submit" class="studio-btn studio-btn-primary">Register External Asset</button>
        </form>
      </div>
    </div>

    <div class="studio-panel">
      <div class="panel-head">
        <h2 class="panel-title">Asset Catalog</h2>
        <div class="filter-bar">
          <button type="button" class="filter-tab ${assetKindFilter === 'all' ? 'is-active' : ''}" data-asset-filter="all">All</button>
          <button type="button" class="filter-tab ${assetKindFilter === 'stage-glb' ? 'is-active' : ''}" data-asset-filter="stage-glb">Stage GLB</button>
          <button type="button" class="filter-tab ${assetKindFilter === 'avatar-glb' ? 'is-active' : ''}" data-asset-filter="avatar-glb">Avatar GLB</button>
          <button type="button" class="filter-tab ${assetKindFilter === 'scene-video' ? 'is-active' : ''}" data-asset-filter="scene-video">Videos</button>
          <button type="button" class="filter-tab ${assetKindFilter === 'audio-track' ? 'is-active' : ''}" data-asset-filter="audio-track">Audio</button>
        </div>
      </div>
      <div class="studio-table-wrap">
        <table class="studio-table">
          <thead>
            <tr>
              <th>Label</th>
              <th>Type</th>
              <th>Storage</th>
              <th>Size</th>
              <th>Reference</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${
              filteredAssets.length === 0
                ? `<tr><td colspan="6" class="table-empty">No assets registered yet. Drop a local .glb / .mp4 / .mp3 file above or add an HTTPS asset URL.</td></tr>`
                : filteredAssets
                    .map((asset) => {
                      const refText = asset.sourceKind === 'external-url' ? asset.externalUrl : asset.vaultKey;
                      const canActivate = asset.sourceKind === 'local-vault' || asset.sourceKind === 'external-url';
                      return `
                        <tr>
                          <td class="table-title">${escapeHtml(asset.label)}</td>
                          <td class="mono-cell">${escapeHtml(ASSET_KIND_LABELS[asset.kind] ?? asset.kind)}</td>
                          <td class="mono-cell">${asset.sourceKind === 'external-url' ? 'External HTTPS' : 'Local Library'}</td>
                          <td class="mono-cell">${asset.fileSizeBytes > 0 ? escapeHtml(formatBytes(asset.fileSizeBytes)) : 'Remote'}</td>
                          <td class="mono-cell ref-cell" title="${escapeHtml(refText)}">${escapeHtml(refText)}</td>
                          <td>
                            <div class="row-action-btns">
                              ${canActivate ? `<button type="button" class="studio-btn studio-btn-xs studio-btn-primary" data-activate-asset="${escapeHtml(asset.id)}">Load Live</button>` : ''}
                              <button type="button" class="studio-btn studio-btn-xs" data-copy-asset-ref="${escapeHtml(refText)}">Copy Ref</button>
                              <button type="button" class="studio-btn studio-btn-xs studio-btn-danger" data-delete-asset="${escapeHtml(asset.id)}" data-vault-key="${escapeHtml(asset.vaultKey)}">Delete</button>
                            </div>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}
