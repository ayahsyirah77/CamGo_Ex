export type FloraToxicity = 'safe' | 'caution' | 'toxic' | 'unknown';
export type FloraConfidence = 'High' | 'Medium' | 'Low';
export type FloraLocale = 'en' | 'ms-MY';

export interface FloraLocationTag {
  lat?: number;
  lng?: number;
  trailLabel?: string;
}

export interface FloraIdentificationResult {
  isPlantDetected?: boolean;
  commonNameEn: string;
  commonNameMs: string;
  scientificName: string;
  family: string;
  confidence: FloraConfidence;
  toxicity: FloraToxicity;
  toxicityNotes: string;
  description: string;
  originStatus: string;
  habitat: string;
  conservationNote: string;
  gbifKey?: number;
  gbifCanonicalName?: string;
  databaseMatchSource?: string;
}

export interface FloraHistoryRecord {
  id: string;
  createdAt: number;
  thumbnailBlob: Blob;
  location?: FloraLocationTag;
  result: FloraIdentificationResult;
}

export type FloraQueueStatus = 'queued' | 'syncing' | 'failed';

export interface FloraQueuedRecord {
  id: string;
  createdAt: number;
  imageBlob: Blob;
  mimeType: string;
  locale: FloraLocale;
  location?: FloraLocationTag;
  attempts: number;
  nextRetryAt: number;
  lastError?: string;
  status: FloraQueueStatus;
}

export interface StorageQuotaSummary {
  usageBytes: number;
  quotaBytes: number;
  usagePercent: number;
  persisted: boolean;
  historyCount: number;
  queueCount: number;
  isNearQuota: boolean;
}

export const FLORA_DB_NAME = 'camgo_flora_db';
export const FLORA_DB_VERSION = 1;
export const FLORA_HISTORY_STORE = 'flora_history';
export const FLORA_QUEUE_STORE = 'flora_queue';
export const FLORA_SYNC_TAG = 'flora-scan-sync';
export const FLORA_BROADCAST_CHANNEL = 'camgo-flora-sync';

export const MAX_RETRY_ATTEMPTS = 5;
const BASE_BACKOFF_MS = 10_000;
const MAX_BACKOFF_MS = 300_000;

let isFlushingQueue = false;

export function computeFloraBackoffMs(attempts: number): number {
  const safeAttempts = Math.max(1, Math.floor(attempts || 1));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, safeAttempts - 1));
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message || ''))
  );
}

export function openFloraDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(FLORA_DB_NAME, FLORA_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FLORA_HISTORY_STORE)) {
        const historyStore = db.createObjectStore(FLORA_HISTORY_STORE, { keyPath: 'id' });
        historyStore.createIndex('by_createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(FLORA_QUEUE_STORE)) {
        const queueStore = db.createObjectStore(FLORA_QUEUE_STORE, { keyPath: 'id' });
        queueStore.createIndex('by_status', 'status', { unique: false });
        queueStore.createIndex('by_nextRetryAt', 'nextRetryAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open Flora IndexedDB.'));
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore browser restrictions
  }
  return false;
}

export async function getAllHistoryRecords(): Promise<FloraHistoryRecord[]> {
  try {
    const db = await openFloraDatabase();
    return await new Promise<FloraHistoryRecord[]>((resolve, reject) => {
      const tx = db.transaction(FLORA_HISTORY_STORE, 'readonly');
      const store = tx.objectStore(FLORA_HISTORY_STORE);
      const index = store.index('by_createdAt');
      const req = index.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as FloraHistoryRecord[]) : [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getAllQueuedRecords(): Promise<FloraQueuedRecord[]> {
  try {
    const db = await openFloraDatabase();
    return await new Promise<FloraQueuedRecord[]>((resolve, reject) => {
      const tx = db.transaction(FLORA_QUEUE_STORE, 'readonly');
      const store = tx.objectStore(FLORA_QUEUE_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as FloraQueuedRecord[]) : [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getStorageQuotaSummary(): Promise<StorageQuotaSummary> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted = false;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usageBytes = Number(est.usage || 0);
        quotaBytes = Number(est.quota || 0);
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    }
  } catch {
    // ignore storage API errors
  }

  const [historyRows, queueRows] = await Promise.all([
    getAllHistoryRecords(),
    getAllQueuedRecords(),
  ]);

  const usagePercent =
    quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10) : 0;

  return {
    usageBytes,
    quotaBytes,
    usagePercent,
    persisted,
    historyCount: historyRows.length,
    queueCount: queueRows.length,
    isNearQuota: usagePercent >= 80,
  };
}

export async function pruneOldestHistory(keepCount = 25): Promise<number> {
  const safeKeep = Math.max(0, Math.floor(keepCount));
  const db = await openFloraDatabase();
  const rows = await getAllHistoryRecords();
  if (rows.length <= safeKeep) return 0;

  const toDelete = rows.slice(safeKeep);
  return await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(FLORA_HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(FLORA_HISTORY_STORE);
    let deleted = 0;
    for (const item of toDelete) {
      if (item?.id) {
        store.delete(item.id);
        deleted += 1;
      }
    }
    tx.oncomplete = () => resolve(deleted);
    tx.onerror = () => reject(tx.error || new Error('Failed pruning old flora history.'));
  });
}

async function putHistoryRecordRaw(record: FloraHistoryRecord): Promise<void> {
  const db = await openFloraDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FLORA_HISTORY_STORE, 'readwrite');
    const store = tx.objectStore(FLORA_HISTORY_STORE);
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed writing flora history record.'));
  });
}

export async function saveFloraHistory(
  record: FloraHistoryRecord
): Promise<FloraHistoryRecord> {
  try {
    await putHistoryRecordRaw(record);
    return record;
  } catch (err) {
    if (isQuotaExceededError(err)) {
      // Never delete pending flora_queue items; prune oldest history and retry once
      await pruneOldestHistory(25);
      await putHistoryRecordRaw(record);
      return record;
    }
    throw err;
  }
}

export async function deleteHistoryRecord(id: string): Promise<void> {
  const db = await openFloraDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FLORA_HISTORY_STORE, 'readwrite');
    tx.objectStore(FLORA_HISTORY_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllHistoryRecords(): Promise<void> {
  const db = await openFloraDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FLORA_HISTORY_STORE, 'readwrite');
    tx.objectStore(FLORA_HISTORY_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putQueuedRecordRaw(record: FloraQueuedRecord): Promise<void> {
  const db = await openFloraDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FLORA_QUEUE_STORE, 'readwrite');
    tx.objectStore(FLORA_QUEUE_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed saving queued flora scan.'));
  });
}

export async function removeQueuedRecord(id: string): Promise<void> {
  const db = await openFloraDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(FLORA_QUEUE_STORE, 'readwrite');
    tx.objectStore(FLORA_QUEUE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function createThumbnailBlob(sourceBlob: Blob, maxSide = 360): Promise<Blob> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return sourceBlob;
  }
  try {
    const bitmap = await createImageBitmap(sourceBlob);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return sourceBlob;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const thumb = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.72)
    );
    return thumb || sourceBlob;
  } catch {
    return sourceBlob;
  }
}

export async function enqueueFloraScan(params: {
  imageBlob: Blob;
  mimeType: string;
  locale: FloraLocale;
  location?: FloraLocationTag;
  lastError?: string;
}): Promise<FloraQueuedRecord> {
  const now = Date.now();
  const record: FloraQueuedRecord = {
    id: `flora-q-${now}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    imageBlob: params.imageBlob,
    mimeType: params.mimeType || 'image/jpeg',
    locale: params.locale,
    location: params.location,
    attempts: 0,
    nextRetryAt: now,
    lastError: params.lastError,
    status: 'queued',
  };

  await putQueuedRecordRaw(record);

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const syncMgr = (reg as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }).sync;
      if (syncMgr?.register) {
        await syncMgr.register(FLORA_SYNC_TAG);
      }
    }
  } catch {
    // Background Sync API unavailable (e.g. iOS Safari); fallback foreground listeners handle retry
  }

  return record;
}

export async function flushFloraQueue(options?: {
  forceRetry?: boolean;
  endpoint?: string;
}): Promise<{ syncedCount: number; failedCount: number; syncedRecords: FloraHistoryRecord[] }> {
  if (isFlushingQueue) {
    return { syncedCount: 0, failedCount: 0, syncedRecords: [] };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { syncedCount: 0, failedCount: 0, syncedRecords: [] };
  }

  isFlushingQueue = true;
  const endpoint = options?.endpoint || '/api/flora-scan';
  const forceRetry = Boolean(options?.forceRetry);
  const syncedRecords: FloraHistoryRecord[] = [];
  let syncedCount = 0;
  let failedCount = 0;

  try {
    const queue = await getAllQueuedRecords();
    const now = Date.now();

    for (const item of queue) {
      if (!item || !item.id) continue;
      if (item.status === 'syncing') continue;
      if (!forceRetry && item.attempts >= MAX_RETRY_ATTEMPTS) continue;
      if (!forceRetry && item.nextRetryAt > now) continue;

      await putQueuedRecordRaw({ ...item, status: 'syncing' });

      try {
        const formData = new FormData();
        formData.append('image', item.imageBlob, `flora-${item.id}.jpg`);
        formData.append('locale', item.locale || 'en');
        if (item.location) {
          formData.append('location', JSON.stringify(item.location));
        }

        const resp = await fetch(endpoint, {
          method: 'POST',
          body: formData,
        });

        if (!resp.ok) {
          const errJson = await resp.json().catch(() => ({}));
          const retryAfterHdr = Number(resp.headers.get('Retry-After'));
          const retrySec = Number(errJson?.retryAfterSeconds || retryAfterHdr || 0);
          const apiErr: any = new Error(errJson?.error || `HTTP ${resp.status}`);
          if (Number.isFinite(retrySec) && retrySec > 0) {
            apiErr.retryAfterMs = retrySec * 1000;
          }
          throw apiErr;
        }

        const data = await resp.json();
        if (!data?.ok || !data?.result) {
          throw new Error(data?.error || 'Invalid AI flora identification response');
        }

        const thumbnailBlob = await createThumbnailBlob(item.imageBlob);
        const historyRecord: FloraHistoryRecord = {
          id: `flora-h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: item.createdAt || Date.now(),
          thumbnailBlob,
          location: item.location,
          result: data.result as FloraIdentificationResult,
        };

        await saveFloraHistory(historyRecord);
        await removeQueuedRecord(item.id);
        syncedRecords.push(historyRecord);
        syncedCount += 1;
      } catch (err: any) {
        failedCount += 1;
        const nextAttempts = (item.attempts || 0) + 1;
        const baseBackoffMs = computeFloraBackoffMs(nextAttempts);
        const backoffMs =
          typeof err?.retryAfterMs === 'number' && err.retryAfterMs > baseBackoffMs
            ? err.retryAfterMs
            : baseBackoffMs;
        await putQueuedRecordRaw({
          ...item,
          attempts: nextAttempts,
          status: nextAttempts >= MAX_RETRY_ATTEMPTS ? 'failed' : 'queued',
          nextRetryAt: Date.now() + backoffMs,
          lastError: err?.message || 'Network unavailable during background sync',
        });
      }
    }
  } finally {
    isFlushingQueue = false;
  }

  return { syncedCount, failedCount, syncedRecords };
}

export function attachFloraSyncListeners(
  onSynced?: (count: number) => void
): () => void {
  const triggerForegroundFlush = () => {
    void flushFloraQueue().then((res) => {
      if (res.syncedCount > 0 && onSynced) {
        onSynced(res.syncedCount);
      }
    });
  };

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      triggerForegroundFlush();
    }
  };

  const handleSwMessage = (event: MessageEvent) => {
    if (event.data?.type === 'FLORA_SYNCED' && onSynced) {
      onSynced(Number(event.data.syncedCount || 1));
    }
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(FLORA_BROADCAST_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === 'FLORA_SYNCED' && onSynced) {
          onSynced(Number(event.data.syncedCount || 1));
        }
      };
    }
  } catch {
    channel = null;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', triggerForegroundFlush);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
  }

  // Run initial flush on attach for queued scans awaiting signal
  triggerForegroundFlush();

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', triggerForegroundFlush);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore close error
      }
    }
  };
}
