import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  isSupported as isFirebaseMessagingSupported,
  onMessage,
  type Messaging,
} from 'firebase/messaging';
import { app, db } from '../lib/firebase';
import { isInternalCamGoHostname } from '../utils/capacitorBridge';

export type CamGoPushPlatform = 'web' | 'ios' | 'android';
export type CamGoPushType = 'dm' | 'chat' | 'alert';

export interface CamGoPushPreferences {
  mutedChat: boolean;
  mutedAlerts: boolean;
  topics: string[];
}

export interface CamGoForegroundPushToast {
  id: string;
  type: CamGoPushType;
  title: string;
  body: string;
  url: string;
  route?: string;
  severity: 'info' | 'warning' | 'critical';
  receivedAt: number;
}

const FCM_TOKEN_STORAGE_KEY = 'camgo_fcm_token_v1';
const FCM_PREFS_STORAGE_KEY = 'camgo_fcm_prefs_v1';
const FCM_SW_URL = '/firebase-messaging-sw.js';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

const DEFAULT_PREFERENCES: CamGoPushPreferences = {
  mutedChat: false,
  mutedAlerts: false,
  topics: ['alerts_ft59', 'alerts_ft185', 'alerts_ft102'],
};

function detectIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosUa = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isIosUa || isIpadOs;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return mediaStandalone || iosStandalone;
}

function detectPlatform(): CamGoPushPlatform {
  if (typeof navigator === 'undefined') return 'web';
  if (detectIosDevice()) return 'ios';
  if (/Android/i.test(navigator.userAgent || '')) return 'android';
  return 'web';
}

function readCachedToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
    return raw && raw.length >= 10 ? raw : null;
  } catch {
    return null;
  }
}

function writeCachedToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function sanitizeTopics(topics: string[]): string[] {
  const unique = new Set<string>();
  for (const t of topics) {
    if (typeof t !== 'string') continue;
    const cleaned = t.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 48);
    if (cleaned) unique.add(cleaned);
    if (unique.size >= 20) break;
  }
  return Array.from(unique);
}

function readCachedPreferences(): CamGoPushPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(FCM_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<CamGoPushPreferences>;
    return {
      mutedChat: Boolean(parsed.mutedChat),
      mutedAlerts: Boolean(parsed.mutedAlerts),
      topics: Array.isArray(parsed.topics)
        ? sanitizeTopics(parsed.topics)
        : DEFAULT_PREFERENCES.topics,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writeCachedPreferences(prefs: CamGoPushPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FCM_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

async function deriveTokenDocId(token: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(token);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `fcm_${hex.slice(0, 40)}`;
  }

  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fcm_${(hash >>> 0).toString(16)}_${token.length}`;
}

function safeRelativeUrl(raw: unknown, type: CamGoPushType): string {
  const fallback = type === 'dm' ? '/dm' : type === 'alert' ? '/alerts' : '/chat';
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed.slice(0, 300);
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      isInternalCamGoHostname(parsed.hostname)
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`.slice(0, 300) || fallback;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function useCamGoPushNotifications(uid: string | null = null) {
  const [isSupported, setIsSupported] = useState<boolean | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [token, setToken] = useState<string | null>(() => readCachedToken());
  const [preferences, setPreferences] = useState<CamGoPushPreferences>(() => readCachedPreferences());
  const [isEnabling, setIsEnabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [foregroundToast, setForegroundToast] = useState<CamGoForegroundPushToast | null>(null);

  const messagingRef = useRef<Messaging | null>(null);
  const preferencesRef = useRef<CamGoPushPreferences>(preferences);
  const lastSyncedUidRef = useRef<string | null | undefined>(undefined);

  preferencesRef.current = preferences;

  const needsIosHomeScreenInstall =
    typeof window !== 'undefined' && detectIosDevice() && !isStandaloneMode();
  const iosGuidanceMessage = needsIosHomeScreenInstall
    ? 'To receive lock-screen notifications on iPhone or iPad, tap Share and choose "Add to Home Screen", then open CamGo from your Home Screen.'
    : null;

  const upsertTokenDocument = useCallback(
    async (fcmToken: string, targetUid: string | null, nextPrefs: CamGoPushPreferences) => {
      const docId = await deriveTokenDocId(fcmToken);
      const tokenRef = doc(db, 'fcm_tokens', docId);
      await setDoc(
        tokenRef,
        {
          token: fcmToken,
          uid: targetUid ?? null,
          platform: detectPlatform(),
          mutedChat: nextPrefs.mutedChat,
          mutedAlerts: nextPrefs.mutedAlerts,
          topics: sanitizeTopics(nextPrefs.topics),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    },
    []
  );

  // Check browser & Firebase Messaging support and attach foreground listener
  useEffect(() => {
    let active = true;
    let unsubscribeMessage: (() => void) | undefined;

    async function init() {
      if (
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        !('serviceWorker' in navigator) ||
        !('PushManager' in window)
      ) {
        if (active) {
          setIsSupported(false);
          setPermission('unsupported');
        }
        return;
      }

      try {
        const supported = await isFirebaseMessagingSupported();
        if (!active) return;
        setIsSupported(supported);
        setPermission(Notification.permission);

        if (!supported) return;

        const messaging = getMessaging(app);
        messagingRef.current = messaging;

        unsubscribeMessage = onMessage(messaging, (payload) => {
          const data = payload.data || {};
          const rawType = typeof data.type === 'string' ? data.type.toLowerCase() : '';
          const type: CamGoPushType =
            rawType === 'dm' ? 'dm' : rawType === 'alert' ? 'alert' : 'chat';
          const rawSeverity = typeof data.severity === 'string' ? data.severity.toLowerCase() : 'info';
          const severity =
            rawSeverity === 'critical' || rawSeverity === 'warning' ? rawSeverity : 'info';

          setForegroundToast({
            id: `${data.eventId || Date.now()}`,
            type,
            title: payload.notification?.title || data.title || 'CamGo Notification',
            body: payload.notification?.body || data.body || '',
            url: safeRelativeUrl(data.url, type),
            route: typeof data.route === 'string' && data.route ? data.route : undefined,
            severity,
            receivedAt: Date.now(),
          });
        });
      } catch {
        if (active) {
          setIsSupported(false);
        }
      }
    }

    void init();

    return () => {
      active = false;
      unsubscribeMessage?.();
    };
  }, []);

  // Re-associate cached FCM token whenever auth UID changes (sign-in / sign-out)
  useEffect(() => {
    if (!token || !isSupported) return;
    if (lastSyncedUidRef.current === uid) return;

    let cancelled = false;

    async function syncUid() {
      try {
        await upsertTokenDocument(token as string, uid ?? null, preferencesRef.current);
        if (!cancelled) {
          lastSyncedUidRef.current = uid;
        }
      } catch {
        // Signing out clears auth before rules allow clearing an owned token doc; avoid noisy UI errors.
        if (!cancelled && uid === null) {
          lastSyncedUidRef.current = null;
        }
      }
    }

    void syncUid();

    return () => {
      cancelled = true;
    };
  }, [isSupported, token, uid, upsertTokenDocument]);

  const enablePush = useCallback(
    async (initialPrefs?: Partial<CamGoPushPreferences>): Promise<string | null> => {
      setError(null);

      if (needsIosHomeScreenInstall) {
        setError(iosGuidanceMessage);
        return null;
      }

      if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
        setError('Push notifications are not supported in this browser.');
        return null;
      }

      const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim();
      if (!vapidKey) {
        setError('Missing VITE_FIREBASE_VAPID_KEY configuration.');
        return null;
      }

      setIsEnabling(true);
      try {
        const supported = await isFirebaseMessagingSupported();
        if (!supported) {
          setIsSupported(false);
          setError('Firebase Cloud Messaging is not supported on this device.');
          return null;
        }

        const nextPermission = await Notification.requestPermission();
        setPermission(nextPermission);
        if (nextPermission !== 'granted') {
          setError('Notification permission was not granted.');
          return null;
        }

        const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
          scope: FCM_SW_SCOPE,
        });
        await navigator.serviceWorker.ready;

        const messaging = messagingRef.current || getMessaging(app);
        messagingRef.current = messaging;

        const fcmToken = await getToken(messaging, {
          vapidKey,
          serviceWorkerRegistration: registration,
        });

        if (!fcmToken) {
          setError('Could not retrieve a push notification token.');
          return null;
        }

        const mergedPrefs: CamGoPushPreferences = {
          mutedChat: initialPrefs?.mutedChat ?? preferencesRef.current.mutedChat,
          mutedAlerts: initialPrefs?.mutedAlerts ?? preferencesRef.current.mutedAlerts,
          topics: initialPrefs?.topics
            ? sanitizeTopics(initialPrefs.topics)
            : preferencesRef.current.topics,
        };

        await upsertTokenDocument(fcmToken, uid ?? null, mergedPrefs);
        writeCachedToken(fcmToken);
        writeCachedPreferences(mergedPrefs);
        lastSyncedUidRef.current = uid;
        setPreferences(mergedPrefs);
        setToken(fcmToken);
        return fcmToken;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to enable push notifications.';
        setError(message);
        return null;
      } finally {
        setIsEnabling(false);
      }
    },
    [iosGuidanceMessage, needsIosHomeScreenInstall, uid, upsertTokenDocument]
  );

  const updatePreferences = useCallback(
    async (next: Partial<CamGoPushPreferences>): Promise<boolean> => {
      const merged: CamGoPushPreferences = {
        mutedChat: next.mutedChat ?? preferencesRef.current.mutedChat,
        mutedAlerts: next.mutedAlerts ?? preferencesRef.current.mutedAlerts,
        topics: next.topics ? sanitizeTopics(next.topics) : preferencesRef.current.topics,
      };

      setPreferences(merged);
      writeCachedPreferences(merged);

      if (!token) return true;

      try {
        await upsertTokenDocument(token, uid ?? null, merged);
        return true;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to save notification preferences.';
        setError(message);
        return false;
      }
    },
    [token, uid, upsertTokenDocument]
  );

  const dismissToast = useCallback(() => {
    setForegroundToast(null);
  }, []);

  return {
    isSupported,
    permission,
    needsIosHomeScreenInstall,
    iosGuidanceMessage,
    token,
    isEnabling,
    error,
    preferences,
    foregroundToast,
    enablePush,
    updatePreferences,
    dismissToast,
  };
}
