/**
 * Storage-Full / Incognito-Safe Persistence Wrapper
 *
 * Wraps localStorage and IndexedDB probes in try/catch with an automatic
 * in-memory Map fallback so Private Browsing, disabled cookies, or quota
 * exhaustion never crash CamGo Trails with a white screen.
 */

const memoryStorage = new Map<string, string>();
let localStorageHealth: 'unknown' | 'ok' | 'degraded' = 'unknown';

export function safeLocalGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const value = window.localStorage.getItem(key);
      if (value !== null) {
        memoryStorage.set(key, value);
        return value;
      }
    }
  } catch {
    localStorageHealth = 'degraded';
  }
  return memoryStorage.has(key) ? memoryStorage.get(key)! : null;
}

export function safeLocalSet(key: string, value: string): boolean {
  memoryStorage.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      localStorageHealth = 'ok';
      return true;
    }
  } catch {
    localStorageHealth = 'degraded';
  }
  return false;
}

export function safeLocalRemove(key: string): void {
  memoryStorage.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    localStorageHealth = 'degraded';
  }
}

export function isLocalStorageDegraded(): boolean {
  return localStorageHealth === 'degraded';
}

export interface OfflineStorageProbeResult {
  localStorageOk: boolean;
  indexedDbOk: boolean;
  usingMemoryFallback: boolean;
  errorHint?: string;
}

/**
 * Performs a lightweight read/write/delete probe on both localStorage and
 * IndexedDB to detect Private/Incognito mode or quota-restricted environments.
 */
export async function probeOfflineStorageHealth(): Promise<OfflineStorageProbeResult> {
  let localStorageOk = false;
  let indexedDbOk = false;
  let errorHint: string | undefined;

  const probeKey = '__camgo_probe__';
  const probeVal = String(Date.now());
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(probeKey, probeVal);
      localStorageOk = window.localStorage.getItem(probeKey) === probeVal;
      window.localStorage.removeItem(probeKey);
      localStorageHealth = localStorageOk ? 'ok' : 'degraded';
    }
  } catch {
    localStorageOk = false;
    localStorageHealth = 'degraded';
    errorHint = 'localStorage blocked or full';
  }

  try {
    if (typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB) {
      indexedDbOk = await new Promise<boolean>((resolve) => {
        const dbName = '__camgo_storage_probe_v1';
        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = window.setTimeout(() => done(false), 1800);
        try {
          const req = window.indexedDB.open(dbName, 1);
          req.onupgradeneeded = () => {
            try {
              if (!req.result.objectStoreNames.contains('p')) {
                req.result.createObjectStore('p');
              }
            } catch {
              // ignore
            }
          };
          req.onerror = () => {
            window.clearTimeout(timer);
            done(false);
          };
          req.onblocked = () => {
            window.clearTimeout(timer);
            done(false);
          };
          req.onsuccess = () => {
            try {
              const idb = req.result;
              const tx = idb.transaction('p', 'readwrite');
              const store = tx.objectStore('p');
              store.put(probeVal, 'k');
              tx.oncomplete = () => {
                window.clearTimeout(timer);
                idb.close();
                try {
                  window.indexedDB.deleteDatabase(dbName);
                } catch {
                  // ignore cleanup error
                }
                done(true);
              };
              tx.onerror = () => {
                window.clearTimeout(timer);
                idb.close();
                done(false);
              };
            } catch {
              window.clearTimeout(timer);
              done(false);
            }
          };
        } catch {
          window.clearTimeout(timer);
          done(false);
        }
      });
    }
  } catch {
    indexedDbOk = false;
    if (!errorHint) errorHint = 'IndexedDB blocked or full';
  }

  return {
    localStorageOk,
    indexedDbOk,
    usingMemoryFallback: !localStorageOk && !indexedDbOk,
    errorHint: !localStorageOk || !indexedDbOk ? errorHint || 'Private mode or storage limit' : undefined,
  };
}
