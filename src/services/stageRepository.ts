import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  type AssetKind,
  type AssetManifestRecord,
  type AssetSourceKind,
  type DjProfileRecord,
  type MilestoneCategory,
  type MilestoneStatus,
  type ProgressLogRecord,
  type StagePresetRecord
} from '../types/studio';
import { db, handleFirestoreError, OperationType } from './firebaseClient';

const LOCAL_PRESETS_KEY = 'dj_stage_guest_presets_v1';
const LOCAL_ASSETS_KEY = 'dj_stage_guest_assets_v1';
const LOCAL_PROGRESS_KEY = 'dj_stage_guest_progress_v1';

function sanitizeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampString(value: string, maxLen: number, fallback = ''): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function sanitizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  return BLUEPRINT_LIMITS.HEX_COLOR_REGEX.test(trimmed) ? trimmed : fallback;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function readLocalArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocalArray<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in restricted iframe environments
  }
}

// --- 1. DJ Profile ---
export async function ensureDjProfile(
  user: User,
  defaultStageName = 'RANDOM.JO'
): Promise<DjProfileRecord> {
  const path = `djProfiles/${user.uid}`;
  const ref = doc(db, 'djProfiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as DjProfileRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const payload = {
    uid: user.uid,
    displayName: clampString(user.displayName || 'Bedroom DJ', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, 'Bedroom DJ'),
    defaultStageName: clampString(defaultStageName, BLUEPRINT_LIMITS.STAGE_NAME_MAX, 'RANDOM.JO'),
    activePresetId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(ref, payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDjProfileStageName(
  user: User,
  stageName: string,
  activePresetId = ''
): Promise<void> {
  const path = `djProfiles/${user.uid}`;
  const ref = doc(db, 'djProfiles', user.uid);
  const safeStageName = clampString(stageName, BLUEPRINT_LIMITS.STAGE_NAME_MAX, 'RANDOM.JO');
  const safePresetId =
    activePresetId && BLUEPRINT_LIMITS.ID_REGEX.test(activePresetId) ? activePresetId : '';

  try {
    await updateDoc(ref, {
      defaultStageName: safeStageName,
      activePresetId: safePresetId,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- 2. Stage Presets ---
export async function listStagePresets(user: User | null): Promise<StagePresetRecord[]> {
  if (!user) {
    return readLocalArray<StagePresetRecord>(LOCAL_PRESETS_KEY);
  }
  const path = 'stagePresets';
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? user.uid),
          name: String(data.name ?? 'Untitled Preset'),
          stageName: String(data.stageName ?? 'RANDOM.JO'),
          episode: data.episode === 'ep08' ? 'ep08' : 'ep07',
          skyMode: data.skyMode === 'night' ? 'night' : 'sunset',
          ledMode: data.ledMode ?? 'video',
          djOutfit: data.djOutfit === 'obsidian' ? 'obsidian' : 'frost',
          crowdWave: data.crowdWave ?? 'auto',
          activeCamera: String(data.activeCamera ?? 'Hero'),
          autoCam: Boolean(data.autoCam),
          signagePrimaryColor: sanitizeHexColor(String(data.signagePrimaryColor ?? ''), '#38f8ff'),
          signageSecondaryColor: sanitizeHexColor(String(data.signageSecondaryColor ?? ''), '#ff7eb8'),
          notes: String(data.notes ?? ''),
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt)
        } as StagePresetRecord;
      })
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStagePreset(
  user: User | null,
  input: Omit<StagePresetRecord, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<StagePresetRecord> {
  const id = sanitizeId('preset');
  const sanitized = {
    name: clampString(input.name, BLUEPRINT_LIMITS.PRESET_NAME_MAX, 'Untitled Stage'),
    stageName: clampString(input.stageName, BLUEPRINT_LIMITS.STAGE_NAME_MAX, 'RANDOM.JO'),
    episode: input.episode,
    skyMode: input.skyMode,
    ledMode: input.ledMode,
    djOutfit: input.djOutfit,
    crowdWave: input.crowdWave,
    activeCamera: clampString(input.activeCamera, BLUEPRINT_LIMITS.CAMERA_NAME_MAX, 'Hero'),
    autoCam: Boolean(input.autoCam),
    signagePrimaryColor: sanitizeHexColor(input.signagePrimaryColor, '#38f8ff'),
    signageSecondaryColor: sanitizeHexColor(input.signageSecondaryColor, '#ff7eb8'),
    notes: clampString(input.notes, BLUEPRINT_LIMITS.PRESET_NOTES_MAX, '')
  };

  if (!user) {
    const now = Date.now();
    const record: StagePresetRecord = {
      id,
      ownerId: 'guest',
      ...sanitized,
      createdAtMs: now,
      updatedAtMs: now
    };
    const existing = readLocalArray<StagePresetRecord>(LOCAL_PRESETS_KEY);
    writeLocalArray(LOCAL_PRESETS_KEY, [record, ...existing].slice(0, 50));
    return record;
  }

  const path = `stagePresets/${id}`;
  try {
    await setDoc(doc(db, 'stagePresets', id), {
      ownerId: user.uid,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return {
      id,
      ownerId: user.uid,
      ...sanitized,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStagePreset(user: User | null, presetId: string): Promise<void> {
  if (!user) {
    const existing = readLocalArray<StagePresetRecord>(LOCAL_PRESETS_KEY);
    writeLocalArray(
      LOCAL_PRESETS_KEY,
      existing.filter((item) => item.id !== presetId)
    );
    return;
  }
  const path = `stagePresets/${presetId}`;
  try {
    await deleteDoc(doc(db, 'stagePresets', presetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- 3. Lazy Asset Manifest Catalog ---
export async function listAssetManifests(user: User | null): Promise<AssetManifestRecord[]> {
  if (!user) {
    return readLocalArray<AssetManifestRecord>(LOCAL_ASSETS_KEY);
  }
  const path = 'assetCatalog';
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? user.uid),
          label: String(data.label ?? 'Asset'),
          kind: (data.kind ?? 'stage-glb') as AssetKind,
          sourceKind: (data.sourceKind ?? 'local-vault') as AssetSourceKind,
          vaultKey: String(data.vaultKey ?? ''),
          externalUrl: String(data.externalUrl ?? ''),
          mimeType: String(data.mimeType ?? 'application/octet-stream'),
          fileSizeBytes: Number(data.fileSizeBytes ?? 0),
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: timestampToMs(data.updatedAt)
        } as AssetManifestRecord;
      })
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAssetManifest(
  user: User | null,
  input: {
    label: string;
    kind: AssetKind;
    sourceKind: AssetSourceKind;
    vaultKey: string;
    externalUrl: string;
    mimeType: string;
    fileSizeBytes: number;
  }
): Promise<AssetManifestRecord> {
  const id = sanitizeId('asset');
  const label = clampString(input.label, BLUEPRINT_LIMITS.ASSET_LABEL_MAX, 'Untitled Asset');
  const vaultKey =
    input.sourceKind === 'local-vault' ? clampString(input.vaultKey, 128, sanitizeId('vault')) : '';
  const rawExternal = input.sourceKind === 'external-url' ? input.externalUrl.trim().slice(0, BLUEPRINT_LIMITS.ASSET_URL_MAX) : '';

  if (input.sourceKind === 'external-url' && !BLUEPRINT_LIMITS.HTTPS_URL_REGEX.test(rawExternal)) {
    throw new Error('External asset URL must start with https://');
  }

  const sanitized = {
    label,
    kind: input.kind,
    sourceKind: input.sourceKind,
    vaultKey,
    externalUrl: rawExternal,
    mimeType: clampString(input.mimeType, BLUEPRINT_LIMITS.ASSET_MIME_MAX, 'application/octet-stream'),
    fileSizeBytes: Math.max(0, Math.min(BLUEPRINT_LIMITS.ASSET_MAX_BYTES, Math.round(input.fileSizeBytes || 0)))
  };

  if (!user) {
    const now = Date.now();
    const record: AssetManifestRecord = {
      id,
      ownerId: 'guest',
      ...sanitized,
      createdAtMs: now,
      updatedAtMs: now
    };
    const existing = readLocalArray<AssetManifestRecord>(LOCAL_ASSETS_KEY);
    writeLocalArray(LOCAL_ASSETS_KEY, [record, ...existing].slice(0, 50));
    return record;
  }

  const path = `assetCatalog/${id}`;
  try {
    await setDoc(doc(db, 'assetCatalog', id), {
      ownerId: user.uid,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return {
      id,
      ownerId: user.uid,
      ...sanitized,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAssetManifest(user: User | null, assetId: string): Promise<void> {
  if (!user) {
    const existing = readLocalArray<AssetManifestRecord>(LOCAL_ASSETS_KEY);
    writeLocalArray(
      LOCAL_ASSETS_KEY,
      existing.filter((item) => item.id !== assetId)
    );
    return;
  }
  const path = `assetCatalog/${assetId}`;
  try {
    await deleteDoc(doc(db, 'assetCatalog', assetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- 4. Progress Log Entries ---
export async function listUserProgressLogs(user: User | null): Promise<ProgressLogRecord[]> {
  if (!user) {
    return readLocalArray<ProgressLogRecord>(LOCAL_PROGRESS_KEY);
  }
  const path = 'progressLogs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', user.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const updatedMs = timestampToMs(data.updatedAt);
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? user.uid),
          gateCode: String(data.gateCode ?? 'LOG'),
          title: String(data.title ?? 'Untitled Milestone'),
          category: (data.category ?? 'stage') as MilestoneCategory,
          status: (data.status ?? 'planned') as MilestoneStatus,
          metricLabel: String(data.metricLabel ?? ''),
          notes: String(data.notes ?? ''),
          timestampLabel: new Date(updatedMs).toISOString().slice(0, 10),
          apiCostLabel: 'Custom',
          createdAtMs: timestampToMs(data.createdAt),
          updatedAtMs: updatedMs
        } as ProgressLogRecord;
      })
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProgressLog(
  user: User | null,
  input: {
    gateCode: string;
    title: string;
    category: MilestoneCategory;
    status: Exclude<MilestoneStatus, 'archived'>;
    metricLabel: string;
    notes: string;
  }
): Promise<ProgressLogRecord> {
  const id = sanitizeId('log');
  const sanitized = {
    gateCode: clampString(input.gateCode, BLUEPRINT_LIMITS.GATE_CODE_MAX, 'LOG'),
    title: clampString(input.title, BLUEPRINT_LIMITS.PROGRESS_TITLE_MAX, 'Untitled Milestone'),
    category: input.category,
    status: input.status,
    metricLabel: clampString(input.metricLabel, BLUEPRINT_LIMITS.PROGRESS_METRIC_MAX, 'Pending'),
    notes: clampString(input.notes, BLUEPRINT_LIMITS.PROGRESS_NOTES_MAX, '')
  };

  if (!user) {
    const now = Date.now();
    const record: ProgressLogRecord = {
      id,
      ownerId: 'guest',
      ...sanitized,
      timestampLabel: new Date(now).toISOString().slice(0, 10),
      apiCostLabel: 'Local',
      createdAtMs: now,
      updatedAtMs: now
    };
    const existing = readLocalArray<ProgressLogRecord>(LOCAL_PROGRESS_KEY);
    writeLocalArray(LOCAL_PROGRESS_KEY, [record, ...existing].slice(0, 50));
    return record;
  }

  const path = `progressLogs/${id}`;
  try {
    await setDoc(doc(db, 'progressLogs', id), {
      ownerId: user.uid,
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    const now = Date.now();
    return {
      id,
      ownerId: user.uid,
      ...sanitized,
      timestampLabel: new Date(now).toISOString().slice(0, 10),
      apiCostLabel: 'Cloud',
      createdAtMs: now,
      updatedAtMs: now
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProgressLogStatus(
  user: User | null,
  entryId: string,
  nextStatus: MilestoneStatus
): Promise<void> {
  if (!user) {
    const existing = readLocalArray<ProgressLogRecord>(LOCAL_PROGRESS_KEY);
    writeLocalArray(
      LOCAL_PROGRESS_KEY,
      existing.map((item) =>
        item.id === entryId ? { ...item, status: nextStatus, updatedAtMs: Date.now() } : item
      )
    );
    return;
  }
  const path = `progressLogs/${entryId}`;
  try {
    await updateDoc(doc(db, 'progressLogs', entryId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProgressLog(user: User | null, entryId: string): Promise<void> {
  if (!user) {
    const existing = readLocalArray<ProgressLogRecord>(LOCAL_PROGRESS_KEY);
    writeLocalArray(
      LOCAL_PROGRESS_KEY,
      existing.filter((item) => item.id !== entryId)
    );
    return;
  }
  const path = `progressLogs/${entryId}`;
  try {
    await deleteDoc(doc(db, 'progressLogs', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
