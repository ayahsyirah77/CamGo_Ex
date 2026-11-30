/**
 * CamGo Offline Emergency SOS Background Sync Service Worker Module
 * Handles IndexedDB outbox flushing on `sync` event ('sync-sos')
 * and exponential backoff retry when cellular/Wi-Fi signal drops mid-sync.
 */

const SOS_DB_NAME = 'camgo_offline_sos_db';
const SOS_DB_VERSION = 1;
const SOS_STORE_NAME = 'sos_outbox';
const SOS_SYNC_TAG = 'sync-sos';
const SOS_BROADCAST_CHANNEL = 'camgo-sos-sync';
const SOS_BASE_BACKOFF_MS = 5000;
const SOS_MAX_BACKOFF_MS = 300000;

function computeSosBackoffMs(attempts) {
  const safeAttempts = Math.max(1, Math.floor(attempts || 1));
  return Math.min(SOS_MAX_BACKOFF_MS, SOS_BASE_BACKOFF_MS * Math.pow(2, safeAttempts - 1));
}

function openSosDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in Service Worker'));
      return;
    }
    const request = indexedDB.open(SOS_DB_NAME, SOS_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SOS_STORE_NAME)) {
        const store = db.createObjectStore(SOS_STORE_NAME, { keyPath: 'id' });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('nextRetryAt', 'nextRetryAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed opening SOS IndexedDB'));
  });
}

async function getAllSosPackets(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOS_STORE_NAME, 'readonly');
    const store = tx.objectStore(SOS_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
}

async function putSosPacket(db, packet) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOS_STORE_NAME);
    const req = store.put(packet);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function deleteSosPacket(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SOS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SOS_STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function notifySosClients(message) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(SOS_BROADCAST_CHANNEL);
      bc.postMessage(message);
      bc.close();
    }
  } catch {
    // ignore BroadcastChannel failures
  }

  try {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const client of windowClients) {
      client.postMessage(message);
    }
  } catch {
    // ignore client messaging failures
  }
}

async function flushSosOutboxFromSw(triggerSource) {
  const db = await openSosDatabase();
  const packets = await getAllSosPackets(db);
  const pending = packets.filter((p) => p && p.status !== 'synced');

  if (pending.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  let syncedCount = 0;
  let failedCount = 0;
  const now = Date.now();

  for (const packet of pending) {
    // Respect scheduled backoff unless triggered explicitly by background-sync regain or manual retry
    const isDue =
      triggerSource === 'background-sync' ||
      triggerSource === 'client-message' ||
      !packet.nextRetryAt ||
      now >= packet.nextRetryAt;

    if (!isDue) {
      failedCount += 1;
      continue;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch('/api/sos', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CamGo-Bg-Sync': triggerSource || 'background-sync',
        },
        body: JSON.stringify({
          ...packet,
          queuedOffline: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const resultJson = await response.json();
      if (!resultJson || resultJson.success !== true) {
        throw new Error(resultJson?.error || 'Unacknowledged SOS response');
      }

      // Server acknowledged receipt -> remove packet safely from IndexedDB outbox
      await deleteSosPacket(db, packet.id);
      syncedCount += 1;

      const syncedPayload = {
        ...packet,
        status: 'synced',
        syncedAt: resultJson.syncedAt || new Date().toISOString(),
        dispatchId: resultJson.dispatchId || packet.id,
      };

      await notifySosClients({
        type: 'SOS_SYNCED',
        packet: syncedPayload,
        source: triggerSource,
      });

      // Notify user cleanly if notification permission was already granted
      if (self.registration && 'showNotification' in self.registration) {
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            await self.registration.showNotification('CamGo SOS Transmitted', {
              body: `Offline SOS alert (${packet.sosType || 'emergency'}) was automatically delivered once signal returned.`,
              icon: '/pwa-icon.svg',
              badge: '/pwa-icon.svg',
              tag: `camgo-sos-synced-${packet.id}`,
              data: { url: '/' },
            });
          }
        } catch {
          // ignore notification error in background sync
        }
      }
    } catch (err) {
      failedCount += 1;
      const nextAttempts = (packet.attempts || 0) + 1;
      const backoffMs = computeSosBackoffMs(nextAttempts);
      const updatedPacket = {
        ...packet,
        attempts: nextAttempts,
        status: 'retry_scheduled',
        lastAttemptAt: Date.now(),
        nextRetryAt: Date.now() + backoffMs,
        lastError: err && err.message ? err.message : 'Network unavailable mid-sync',
      };

      await putSosPacket(db, updatedPacket);
      await notifySosClients({
        type: 'SOS_SYNC_RETRY',
        packet: updatedPacket,
        backoffMs,
        source: triggerSource,
      });
    }
  }

  // Throwing inside sync event.waitUntil tells the browser Background Sync API
  // to automatically re-trigger 'sync-sos' with exponential backoff when signal stabilizes
  if (failedCount > 0 && triggerSource === 'background-sync') {
    throw new Error(`SOS_SYNC_INCOMPLETE:${failedCount}_remaining`);
  }

  return { syncedCount, remainingCount: failedCount };
}

self.addEventListener('sync', (event) => {
  if (event.tag === SOS_SYNC_TAG) {
    console.log('[SW-SOS-Sync] Background Sync event triggered for sync-sos');
    event.waitUntil(flushSosOutboxFromSw('background-sync'));
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'TRIGGER_SOS_SYNC') {
    event.waitUntil(flushSosOutboxFromSw('client-message').catch(() => {}));
  }
});
