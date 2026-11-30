/**
 * CamGo Service Worker - Self-Contained Web Push Notifications, Offline Caching & SOS Background Sync
 * Merges push, skipWaiting, and sync-sos IndexedDB outbox flushing directly without external importScripts.
 */

const CACHE_NAME = 'camgo-chat-v4';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manifest-vendor.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/pwa-icon.svg',
  '/favicon.ico',
];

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

      if (self.registration && 'showNotification' in self.registration) {
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            await self.registration.showNotification('CamGo SOS Transmitted', {
              body: `Offline SOS alert (${packet.sosType || 'emergency'}) was automatically delivered once signal returned.`,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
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

  if (failedCount > 0 && triggerSource === 'background-sync') {
    throw new Error(`SOS_SYNC_INCOMPLETE:${failedCount}_remaining`);
  }

  return { syncedCount, remainingCount: failedCount };
}

// Install Event
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Cache addAll non-fatal warning:', err);
      });
    })
  );
});

// Activate Event
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

// Web Push Notification Event
self.addEventListener('push', (event) => {
  let data = {};

  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch {
    data = {
      title: 'New Chat Message',
      body: event.data ? event.data.text() : 'Someone sent you a message in CamGo Lounge.',
    };
  }

  const targetUrl = data.url || '/chat';
  const title = data.title || 'CamGo Notification';
  const options = {
    body: data.body || 'You have a new update in CamGo.',
    icon: data.icon || '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    image: data.image || undefined,
    vibrate: [200, 100, 200],
    tag: data.tag || `camgo-${Date.now()}`,
    renotify: true,
    requireInteraction: true,
    timestamp: Date.now(),
    data: {
      url: targetUrl,
      threadId: data.threadId || null,
      channelId: data.channelId || null,
      senderId: data.senderId || null,
      senderName: data.senderName || 'CamGo Member',
    },
    actions: [
      { action: 'open', title: targetUrl === '/vendor' ? 'Open Vendor Portal' : 'Open App' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification Click Event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = event.notification.data?.url || '/chat';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'PUSH_NOTIFICATION_OPENED',
            data: event.notification.data,
          });
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});

// Background Sync Event (SOS Outbox)
self.addEventListener('sync', (event) => {
  if (event.tag === SOS_SYNC_TAG) {
    event.waitUntil(flushSosOutboxFromSw('background-sync'));
  }
});

// Client PostMessage Listener
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SHOW_NOTIFICATION') {
    const { title, options } = event.data;
    if (self.registration && 'showNotification' in self.registration) {
      event.waitUntil(self.registration.showNotification(title, options));
    }
  } else if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'TRIGGER_SOS_SYNC') {
    event.waitUntil(flushSosOutboxFromSw('client-message').catch(() => {}));
  }
});

// Fetch handling (Network-first for HTML navigation, cache-first for static same-origin assets)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname === '/sw.js' ||
    url.pathname === '/sw-custom.js' ||
    url.pathname === '/sw-sos-sync.js'
  ) {
    return;
  }

  if (
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html'
  ) {
    event.respondWith(
      fetch(event.request)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return networkRes;
        })
        .catch(() =>
          caches.match(event.request).then((cached) => cached || caches.match('/index.html'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request);
    })
  );
});
