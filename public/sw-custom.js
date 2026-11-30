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

// Notification Click Event (brings app to foreground or opens shortcut URL)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = event.notification.data?.url || '/chat';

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
  }
});
