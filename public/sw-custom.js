/**
 * CamGo Custom Service Worker Extensions
 * Handlers for background Web Push Notifications, lock-screen alerts,
 * and seamless background updates when reopening PWA shortcut.
 */

// Force immediate activation of updated Service Worker in background
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Web Push Notification Event (handles background / closed app push delivery)
self.addEventListener('push', (event) => {
  console.log('[SW-Custom] Push notification event received in background');
  let data = {};

  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch {
    data = {
      title: 'CamGo Notification',
      body: event.data ? event.data.text() : 'You have a new update in CamGo Cameron Highlands.',
    };
  }

  const title = data.title || 'CamGo Highlands';
  const options = {
    body: data.body || 'New message or dispatch received.',
    icon: data.icon || '/pwa-icon.svg',
    badge: '/pwa-icon.svg',
    image: data.image || undefined,
    vibrate: [200, 100, 200],
    tag: data.tag || `camgo-notif-${Date.now()}`,
    renotify: true,
    requireInteraction: false,
    timestamp: Date.now(),
    data: {
      url: data.url || '/chat',
      threadId: data.threadId || null,
      channelId: data.channelId || null,
      senderId: data.senderId || null,
      senderName: data.senderName || 'CamGo Member',
    },
    actions: [
      { action: 'open', title: 'Open CamGo' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

function sanitizeSameOriginUrl(rawUrl, fallbackPath = '/chat') {
  try {
    const parsed = new URL(typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : fallbackPath, self.location.origin);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && (parsed.origin === self.location.origin || parsed.origin === 'https://camgo.my')) {
      return parsed.href;
    }
  } catch {}
  return `${self.location.origin}${fallbackPath}`;
}

// Notification Click Event (brings app to foreground or opens shortcut URL)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = sanitizeSameOriginUrl(event.notification.data?.url, '/chat');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a window/PWA tab is already open, focus it and post navigation event
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'PUSH_NOTIFICATION_OPENED',
            data: event.notification.data,
          });
          return client.focus();
        }
      }
      // Otherwise launch the PWA shortcut window
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

// Client PostMessage Listener (supports showNotification and skipWaiting)
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data;
    if (self.registration && 'showNotification' in self.registration) {
      event.waitUntil(self.registration.showNotification(title, options));
    }
  } else if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'TRIGGER_FLORA_SYNC') {
    event.waitUntil(syncQueuedFloraScans().catch(() => {}));
  }
});

// ============================================================================
// CamGo AI Flora Scanner Background Sync ('flora-scan-sync')
// ============================================================================
const FLORA_DB_NAME = 'camgo_flora_db';
const FLORA_DB_VERSION = 1;
const FLORA_HISTORY_STORE = 'flora_history';
const FLORA_QUEUE_STORE = 'flora_queue';
const FLORA_SYNC_TAG = 'flora-scan-sync';
const FLORA_BROADCAST_CHANNEL = 'camgo-flora-sync';
const FLORA_MAX_ATTEMPTS = 5;
const FLORA_BASE_BACKOFF_MS = 10000;
const FLORA_MAX_BACKOFF_MS = 300000;

function openFloraDatabaseSw() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in Service Worker'));
      return;
    }
    const req = indexedDB.open(FLORA_DB_NAME, FLORA_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FLORA_HISTORY_STORE)) {
        const hs = db.createObjectStore(FLORA_HISTORY_STORE, { keyPath: 'id' });
        hs.createIndex('by_createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(FLORA_QUEUE_STORE)) {
        const qs = db.createObjectStore(FLORA_QUEUE_STORE, { keyPath: 'id' });
        qs.createIndex('by_status', 'status', { unique: false });
        qs.createIndex('by_nextRetryAt', 'nextRetryAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed opening Flora DB'));
  });
}

function getAllFloraQueuedSw(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FLORA_QUEUE_STORE, 'readonly');
    const req = tx.objectStore(FLORA_QUEUE_STORE).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
  });
}

function putFloraStoreSw(db, storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function deleteFloraQueuedSw(db, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FLORA_QUEUE_STORE, 'readwrite');
    tx.objectStore(FLORA_QUEUE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function notifyFloraClients(payload) {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(FLORA_BROADCAST_CHANNEL);
      bc.postMessage(payload);
      bc.close();
    }
  } catch {}

  try {
    const winClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    for (const c of winClients) {
      c.postMessage(payload);
    }
  } catch {}
}

async function syncQueuedFloraScans() {
  const db = await openFloraDatabaseSw();
  const queue = await getAllFloraQueuedSw(db);
  const now = Date.now();
  let syncedCount = 0;

  for (const item of queue) {
    if (!item || !item.id) continue;
    if (item.status === 'syncing') continue;
    if ((item.attempts || 0) >= FLORA_MAX_ATTEMPTS) continue;
    if ((item.nextRetryAt || 0) > now) continue;

    try {
      await putFloraStoreSw(db, FLORA_QUEUE_STORE, { ...item, status: 'syncing' });

      const formData = new FormData();
      formData.append('image', item.imageBlob, `flora-${item.id}.jpg`);
      formData.append('locale', item.locale || 'en');
      if (item.location) {
        formData.append('location', JSON.stringify(item.location));
      }

      const resp = await fetch('/api/flora-scan', {
        method: 'POST',
        body: formData,
      });

      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }

      const data = await resp.json();
      if (!data || !data.ok || !data.result) {
        throw new Error(data?.error || 'Invalid flora scan response');
      }

      const historyEntry = {
        id: `flora-h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: item.createdAt || Date.now(),
        thumbnailBlob: item.imageBlob,
        location: item.location,
        result: data.result,
      };

      await putFloraStoreSw(db, FLORA_HISTORY_STORE, historyEntry);
      await deleteFloraQueuedSw(db, item.id);
      syncedCount += 1;
    } catch (err) {
      const nextAttempts = (item.attempts || 0) + 1;
      const backoffMs = Math.min(
        FLORA_MAX_BACKOFF_MS,
        FLORA_BASE_BACKOFF_MS * Math.pow(2, Math.max(0, nextAttempts - 1))
      );
      await putFloraStoreSw(db, FLORA_QUEUE_STORE, {
        ...item,
        attempts: nextAttempts,
        status: nextAttempts >= FLORA_MAX_ATTEMPTS ? 'failed' : 'queued',
        nextRetryAt: Date.now() + backoffMs,
        lastError: err && err.message ? err.message : 'Network error during sync',
      });
    }
  }

  if (syncedCount > 0) {
    await notifyFloraClients({
      type: 'FLORA_SYNCED',
      syncedCount,
    });
  }

  return syncedCount;
}

self.addEventListener('sync', (event) => {
  if (event.tag === FLORA_SYNC_TAG) {
    event.waitUntil(syncQueuedFloraScans());
  }
});
