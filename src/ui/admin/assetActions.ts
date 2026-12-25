import type { User } from 'firebase/auth';
import {
  formatBytes,
  generateVaultKey,
  getLazyObjectUrl,
  getVaultStats,
  readBlobFromVault,
  saveBlobToVault,
  type VaultStats
} from '../../services/assetVault';
import { createAssetManifest } from '../../services/stageRepository';
import type { StageSyncBus } from '../../services/stageSyncBus';
import type { StageEnginePublicApi } from '../../types/stage';
import { BLUEPRINT_LIMITS, type AssetKind, type AssetManifestRecord } from '../../types/studio';
import { inferAssetKind } from '../../utils/domUtils';

export interface AssetActionDeps {
  engine: StageEnginePublicApi;
  syncBus: StageSyncBus;
  notifyToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

export async function loadVaultAudioToStage(
  vaultKey: string,
  deps: AssetActionDeps
): Promise<boolean> {
  try {
    const stored = await readBlobFromVault(vaultKey);
    if (!stored) {
      deps.notifyToast('Audio blob not found in local IndexedDB on this browser.', 'error');
      return false;
    }
    const file = new File([stored.blob], stored.name, { type: stored.mimeType });
    await deps.engine.loadAudioFile(file);
    deps.notifyToast(`Loaded "${stored.name}" onto live stage deck`, 'success');
    return true;
  } catch (err) {
    deps.notifyToast(err instanceof Error ? err.message : 'Unable to load audio', 'error');
    return false;
  }
}

export async function activateAssetOnStage(
  asset: AssetManifestRecord,
  deps: AssetActionDeps
): Promise<boolean> {
  if (asset.kind === 'audio-track') {
    if (asset.sourceKind === 'local-vault') {
      return loadVaultAudioToStage(asset.vaultKey, deps);
    }
    deps.notifyToast('External audio URL streaming unlocks in Milestone 3.', 'info');
    return false;
  }

  let sourceUrl = asset.externalUrl;
  if (asset.sourceKind === 'local-vault') {
    const lazyUrl = await getLazyObjectUrl(asset.vaultKey);
    if (!lazyUrl) {
      deps.notifyToast('Local asset binary not found in this browser IndexedDB Vault.', 'error');
      return false;
    }
    sourceUrl = lazyUrl;
  }

  try {
    if (asset.kind === 'avatar-glb') {
      await deps.engine.loadCustomAvatar(sourceUrl, asset.label);
      deps.notifyToast(`Loaded custom DJ avatar "${asset.label}"`, 'success');
    } else if (asset.kind === 'stage-glb') {
      await deps.engine.loadCustomStageModel(sourceUrl, asset.label);
      deps.notifyToast(`Loaded custom 3D stage "${asset.label}"`, 'success');
    } else if (asset.kind === 'scene-video') {
      await deps.engine.setCustomLedMedia(sourceUrl, 'video', asset.label);
      deps.notifyToast(`Streaming LED video "${asset.label}"`, 'success');
    } else if (asset.kind === 'scene-image') {
      await deps.engine.setCustomLedMedia(sourceUrl, 'image', asset.label);
      deps.notifyToast(`Applied LED plate "${asset.label}"`, 'success');
    } else if (asset.kind === 'skybox') {
      const isHdr =
        asset.label.toLowerCase().endsWith('.hdr') ||
        asset.externalUrl.toLowerCase().endsWith('.hdr');
      await deps.engine.setCustomSkybox(sourceUrl, isHdr, asset.label);
      deps.notifyToast(`Applied skybox "${asset.label}"`, 'success');
    }

    deps.syncBus.post({
      type: 'LOAD_ASSET_RECORD',
      asset: {
        kind: asset.kind,
        sourceKind: asset.sourceKind,
        vaultKey: asset.vaultKey,
        externalUrl: asset.externalUrl,
        label: asset.label
      }
    });
    return true;
  } catch (err) {
    deps.notifyToast(
      err instanceof Error ? err.message : 'Failed to load asset onto stage',
      'error'
    );
    return false;
  }
}

export async function uploadAssetToVault(params: {
  file: File;
  requestedKind: string;
  user: User | null;
  autoActivate: boolean;
  deps: AssetActionDeps;
}): Promise<{ record: AssetManifestRecord; vaultStats: VaultStats } | null> {
  const { file, requestedKind, user, autoActivate, deps } = params;
  if (file.size > BLUEPRINT_LIMITS.ASSET_MAX_BYTES) {
    deps.notifyToast('File exceeds the 500 MB per-asset vault limit.', 'error');
    return null;
  }

  try {
    const kind: AssetKind =
      requestedKind === 'auto' ? inferAssetKind(file) : (requestedKind as AssetKind);
    const vaultKey = generateVaultKey(kind.replace(/[^a-z0-9]/gi, '_'));
    await saveBlobToVault(file, vaultKey);
    const record = await createAssetManifest(user, {
      label: file.name.slice(0, BLUEPRINT_LIMITS.ASSET_LABEL_MAX),
      kind,
      sourceKind: 'local-vault',
      vaultKey,
      externalUrl: '',
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: file.size
    });
    const vaultStats = await getVaultStats();
    if (autoActivate) {
      await activateAssetOnStage(record, deps);
    } else {
      deps.notifyToast(
        `Stored "${record.label}" in Asset Vault (${formatBytes(file.size)})`,
        'success'
      );
    }
    return { record, vaultStats };
  } catch (err) {
    deps.notifyToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    return null;
  }
}
