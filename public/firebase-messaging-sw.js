/* eslint-disable no-undef */
/**
 * CamGo Firebase Cloud Messaging (FCM) Service Worker
 * Registered at dedicated scope `/firebase-cloud-messaging-push-scope` alongside the main PWA SW
 * so Community Chat Lounge & Direct Message pushes wake locked screens without SW collisions.
 */

importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-messaging-compat.js');

const CAMGO_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDCjcXOvsq_-LYVNi5KoTMwmI4cYjndfVY',
  authDomain: 'camgo-spark-prod.firebaseapp.com',
  projectId: 'camgo-spark-prod',
  storageBucket: 'camgo-spark-prod.firebasestorage.app',
  messagingSenderId: '697563589543',
  appId: '1:697563589543:web:f334551da156fe4f706482',
  measurementId: 'G-C9Q2YZQ5EX',
};

if (!firebase.apps.length) {
  firebase.initializeApp(CAMGO_FIREBASE_CONFIG);
}

const messaging = firebase.messaging();

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function sanitizeDeepLinkOrigin(rawUrl) {
  try {
    const parsed = new URL(typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : '/chat', self.location.origin);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && (parsed.origin === self.location.origin || parsed.origin === 'https://camgo.my')) {
      return parsed.href;
    }
  } catch {}
  return null;
}

function buildDeepLinkUrl(data) {
  if (data && typeof data.url === 'string' && data.url.trim()) {
    const safe = sanitizeDeepLinkOrigin(data.url);
    if (safe) return safe;
  }

  const threadId = data?.threadId || data?.dmThreadId || '';
  const channelId = data?.channelId || '';
  const messageId = data?.messageId || '';
  const type = data?.type || (threadId ? 'dm' : 'community');

  if (type === 'dm' || threadId) {
    const params = new URLSearchParams();
    if (threadId) params.set('dm', threadId);
    if (data?.senderId) params.set('dmUser', data.senderId);
    if (messageId) params.set('msg', messageId);
    const qs = params.toString();
    return `${self.location.origin}/chat${qs ? `?${qs}` : ''}#dms`;
  }

  const params = new URLSearchParams();
  params.set('channel', channelId || 'general');
  if (messageId) params.set('msg', messageId);
  return `${self.location.origin}/chat?${params.toString()}#chat`;
}

messaging.onBackgroundMessage((payload) => {
  const data = payload?.data || {};
  const notif = payload?.notification || {};

  // Avoid duplicate OS banner if FCM already rendered a top-level `notification` payload
  if (notif && (notif.title || notif.body) && data.skipSwDuplicate === 'true') {
    return;
  }

  const type = data.type || (data.threadId || data.dmThreadId ? 'dm' : 'community');
  const threadId = data.threadId || data.dmThreadId || '';
  const channelId = data.channelId || 'general';
  const senderName = data.senderName || 'CamGo Explorer';

  const title =
    notif.title ||
    data.title ||
    (type === 'dm'
      ? `${senderName} · Direct Message`
      : `${senderName} in #${channelId}`);

  const body =
    notif.body ||
    data.body ||
    'New message waiting in CamGo Cameron Highlands.';

  const groupTag =
    data.tag ||
    (type === 'dm'
      ? `camgo-dm-${threadId || data.senderId || 'thread'}`
      : `camgo-community-${channelId}`);

  const deepLinkUrl = buildDeepLinkUrl(data);

  const options = {
    body,
    icon: data.icon || notif.icon || '/icons/icon-192x192.png',
    badge: '/icons/icon-192x192.png',
    image: data.image || notif.image || undefined,
    tag: groupTag,
    renotify: true,
    requireInteraction: false,
    silent: false,
    vibrate: [200, 100, 200],
    timestamp: Date.now(),
    data: {
      url: deepLinkUrl,
      type,
      threadId: threadId || null,
      dmThreadId: threadId || null,
      channelId: channelId || null,
      messageId: data.messageId || null,
      senderId: data.senderId || null,
      senderName,
    },
    actions: [
      { action: 'open', title: type === 'dm' ? 'Open DM' : 'Open Chat' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const notifData = event.notification.data || {};
  const targetUrl = sanitizeDeepLinkOrigin(notifData.url) || buildDeepLinkUrl(notifData);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.postMessage({
              type: 'PUSH_NOTIFICATION_OPENED',
              data: notifData,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
