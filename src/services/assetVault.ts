const DB_NAME = 'DjStageAssetVault';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

export interface StoredVaultBlob {
  key: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  savedAtMs: number;
}

export interface VaultStats {
  count: number;
  totalBytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const activeObjectUrls = new Map<string, string>();

function openVaultDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local Asset Vault'));
  });
  return dbPromise;
}

export function generateVaultKey(prefix = 'asset'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export async function saveBlobToVault(file: File, key = generateVaultKey('vault')): Promise<StoredVaultBlob> {
  const db = await openVaultDb();
  const record: StoredVaultBlob = {
    key,
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    savedAtMs: Date.now()
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save file to local Asset Vault'));
  });

  return record;
}

export async function readBlobFromVault(key: string): Promise<StoredVaultBlob | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as StoredVaultBlob | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to read local Asset Vault entry'));
  });
}

export async function getLazyObjectUrl(key: string): Promise<string | null> {
  const existing = activeObjectUrls.get(key);
  if (existing) return existing;
  const record = await readBlobFromVault(key);
  if (!record) return null;
  const url = URL.createObjectURL(record.blob);
  activeObjectUrls.set(key, url);
  return url;
}

export function revokeLazyObjectUrl(key: string): void {
  const existing = activeObjectUrls.get(key);
  if (existing) {
    URL.revokeObjectURL(existing);
    activeObjectUrls.delete(key);
  }
}

export async function deleteBlobFromVault(key: string): Promise<void> {
  revokeLazyObjectUrl(key);
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete local Asset Vault entry'));
  });
}

export async function getVaultStats(): Promise<VaultStats> {
  try {
    const db = await openVaultDb();
    return await new Promise<VaultStats>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredVaultBlob[] | undefined) ?? [];
        const totalBytes = rows.reduce((sum, item) => sum + (item.size || 0), 0);
        resolve({ count: rows.length, totalBytes });
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to inspect Asset Vault stats'));
    });
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}
