import { SyncQueueItem } from '../types/camgoSync';

export const DB_NAME = 'camgo_sync_db';
export const STORE_NAME = 'sync_queue';
const DB_VERSION = 1;

function openSyncDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_createdAt', 'createdAt', { unique: false });
        store.createIndex('by_tripId', 'tripId', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Failed to open CamGo offline sync database.'));
  });
}

export async function enqueueSyncItem(item: SyncQueueItem): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to enqueue offline sync item.'));
      tx.onabort = () => reject(tx.error || new Error('Offline sync enqueue aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function getQueuedSyncItems(): Promise<SyncQueueItem[]> {
  const db = await openSyncDb();
  try {
    const items = await new Promise<SyncQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const raw = Array.isArray(req.result) ? (req.result as SyncQueueItem[]) : [];
        raw.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(raw);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read offline sync queue.'));
    });
    return items;
  } finally {
    db.close();
  }
}

export async function removeQueuedSyncItem(id: string): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to remove offline sync item.'));
      tx.onabort = () => reject(tx.error || new Error('Offline sync removal aborted.'));
    });
  } finally {
    db.close();
  }
}
