/**
 * Trail Safety FCM Push Token Registration & iOS Add-to-Home-Screen Detection
 * Stores per-device tokens under `users/{uid}/fcm_tokens/{tokenId}` with platform, role, updatedAt.
 */

import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, db } from '../lib/firebase';

export type TrailPushRole = 'hiker' | 'admin' | 'sar';

function detectClientPlatform(): string {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios_web';
  if (/Android/i.test(ua)) return 'android_web';
  return 'desktop_web';
}

function hashTokenId(token: string): string {
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) {
    hash = ((hash << 5) + hash) ^ token.charCodeAt(i);
  }
  const suffix = token.slice(-10).replace(/[^a-zA-Z0-9]/g, '');
  return `tok_${Math.abs(hash >>> 0).toString(36)}_${suffix || 'web'}`;
}

/**
 * Detects iOS / iPadOS Safari running outside standalone Home Screen mode
 * where background Web Push requires the user to Add to Home Screen first.
 */
export function shouldShowIosPushInstallPrompt(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  if (!isIosDevice) return false;

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  if (isStandalone) return false;

  const lacksPush = !('PushManager' in window) || !('Notification' in window);
  return lacksPush || Notification.permission === 'default';
}

/**
 * Requests permission (if needed), retrieves an FCM web token via the existing
 * `/firebase-messaging-sw.js` worker, and persists/refreshes it under
 * `users/{uid}/fcm_tokens/{tokenId}`.
 */
export async function registerTrailFcmToken(
  uid: string,
  role: TrailPushRole
): Promise<{ ok: boolean; tokenId?: string; reason?: string }> {
  if (!uid || !db || typeof window === 'undefined') {
    return { ok: false, reason: 'unavailable' };
  }

  try {
    const supported = await isSupported().catch(() => false);
    if (!supported) {
      return { ok: false, reason: 'unsupported' };
    }

    if (!('Notification' in window)) {
      return { ok: false, reason: 'notification_api_missing' };
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return { ok: false, reason: 'permission_denied' };
    }

    const vapidKey =
      (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim() ||
      (import.meta.env.VITE_FCM_VAPID_KEY as string | undefined)?.trim() ||
      '';
    if (!vapidKey) {
      return { ok: false, reason: 'missing_vapid_key' };
    }

    let serviceWorkerRegistration: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      serviceWorkerRegistration = await navigator.serviceWorker
        .register('/firebase-messaging-sw.js', { scope: '/' })
        .catch(() => undefined);
    }

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration,
    });
    if (!token) {
      return { ok: false, reason: 'empty_token' };
    }

    const tokenId = hashTokenId(token);
    await setDoc(
      doc(db, 'users', uid, 'fcm_tokens', tokenId),
      {
        token,
        platform: detectClientPlatform(),
        role,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    return { ok: true, tokenId };
  } catch (err) {
    console.warn('[trailPushRegistration] Token registration skipped:', err);
    return { ok: false, reason: 'error' };
  }
}
