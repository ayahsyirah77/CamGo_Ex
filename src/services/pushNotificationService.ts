/**
 * Web Push & Firebase Cloud Messaging (FCM) Notification Service
 * - Registers `/firebase-messaging-sw.js` alongside the main PWA `/sw.js` (dedicated push scope)
 * - Requests permission, generates FCM device tokens, syncs to Firestore `users/{userId}/fcmTokens/{tokenId}`
 * - Rotates and prunes stale/expired FCM tokens cleanly
 * - Manages per-channel mute preferences (Community Chat: All / Mentions Only / Muted, DMs: Muted)
 * - Tracks foreground open thread state so background Cloud Functions suppress redundant alerts
 */

import {
  getMessaging,
  getToken,
  onMessage,
  deleteToken,
  isSupported as isFcmMessagingSupported,
  type Messaging,
} from 'firebase/messaging';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { app, auth, db, firebaseConfig } from '../lib/firebase';
import {
  FcmNotificationPrefs,
  PushNotificationPayload,
} from '../types/chatLounge';

const PREFS_STORAGE_KEY = 'camgo_chat_notif_prefs_v1';
const FCM_TOKEN_STORAGE_KEY = 'camgo_fcm_token_v1';
const FCM_USER_STORAGE_KEY = 'camgo_fcm_user_v1';
const STALE_TOKEN_MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000; // 45 days
const FCM_SW_URL = '/firebase-messaging-sw.js';
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

const DEFAULT_PREFS: FcmNotificationPrefs = {
  communityMode: 'all',
  dmsMuted: false,
  activeThreadId: null,
  isForeground: false,
};

function sanitizeDocId(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_\-.]/g, '_')
    .slice(0, 140);
}

function hashTokenToId(token: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < token.length; i += 1) {
    const ch = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex =
    (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) +
    '_' +
    token.slice(-12).replace(/[^a-zA-Z0-9_-]/g, '');
  return sanitizeDocId(`fcm_${hex}`);
}

class PushNotificationService {
  private swRegistration: ServiceWorkerRegistration | null = null;
  private fcmSwRegistration: ServiceWorkerRegistration | null = null;
  private messaging: Messaging | null = null;
  private foregroundUnsubscribe: (() => void) | null = null;
  private audioCtx: AudioContext | null = null;
  private prefs: FcmNotificationPrefs = DEFAULT_PREFS;
  private currentFcmToken: string | null = null;
  private activeForegroundThreadId: string | null = null;
  private prefListeners: Set<(prefs: FcmNotificationPrefs) => void> = new Set();
  private tokenStatusListeners: Set<() => void> = new Set();
  private lastSyncError: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.prefs = this.loadLocalPrefs();
      this.currentFcmToken = this.loadStoredToken();
      void this.initServiceWorkers();
    }
  }

  private loadLocalPrefs(): FcmNotificationPrefs {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        communityMode:
          parsed?.communityMode === 'mentions' || parsed?.communityMode === 'muted'
            ? parsed.communityMode
            : 'all',
        dmsMuted: Boolean(parsed?.dmsMuted),
        activeThreadId: parsed?.activeThreadId || null,
        isForeground: Boolean(parsed?.isForeground),
        lastSeenAt: typeof parsed?.lastSeenAt === 'number' ? parsed.lastSeenAt : undefined,
        updatedAt: parsed?.updatedAt,
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  private saveLocalPrefs(next: FcmNotificationPrefs): void {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  private loadStoredToken(): string | null {
    try {
      return localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  public getVapidKey(): string {
    const fromEnv =
      typeof import.meta !== 'undefined' && (import.meta as any).env
        ? String((import.meta as any).env.VITE_FIREBASE_VAPID_KEY || '').trim()
        : '';
    if (fromEnv) return fromEnv;

    const fromConfig = String((firebaseConfig as any)?.vapidKey || '').trim();
    if (fromConfig) return fromConfig;

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('camgo_fcm_vapid_key');
        if (stored && stored.trim().length > 20) return stored.trim();
      } catch {
        // ignore
      }
    }
    return '';
  }

  /**
   * Registers both the main PWA Service Worker (`/` scope) and the dedicated
   * Firebase Cloud Messaging Service Worker (`/firebase-cloud-messaging-push-scope`)
   * so background & lock-screen delivery works cleanly alongside offline caching.
   */
  public async initServiceWorkers(): Promise<{
    pwaReg: ServiceWorkerRegistration | null;
    fcmReg: ServiceWorkerRegistration | null;
  }> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return { pwaReg: null, fcmReg: null };
    }

    let pwaReg: ServiceWorkerRegistration | null = this.swRegistration;
    let fcmReg: ServiceWorkerRegistration | null = this.fcmSwRegistration;

    try {
      pwaReg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      this.swRegistration = pwaReg;
      pwaReg.update().catch(() => {});
    } catch (err) {
      console.warn('[PUSH SERVICE] Main PWA SW registration note:', err);
      try {
        pwaReg = await navigator.serviceWorker.ready;
        this.swRegistration = pwaReg;
      } catch {
        // ignore
      }
    }

    try {
      fcmReg = await navigator.serviceWorker.register(FCM_SW_URL, {
        scope: FCM_SW_SCOPE,
      });
      this.fcmSwRegistration = fcmReg;
    } catch (err) {
      console.warn('[PUSH SERVICE] FCM SW registration note:', err);
    }

    return { pwaReg, fcmReg };
  }

  public async initServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    const { pwaReg } = await this.initServiceWorkers();
    return pwaReg;
  }

  private async ensureMessaging(): Promise<Messaging | null> {
    if (typeof window === 'undefined') return null;
    if (this.messaging) return this.messaging;

    try {
      const supported = await isFcmMessagingSupported();
      if (!supported) return null;
      this.messaging = getMessaging(app);
      this.attachForegroundMessageListener(this.messaging);
      return this.messaging;
    } catch (err) {
      console.warn('[PUSH SERVICE] FCM messaging init warning:', err);
      return null;
    }
  }

  private attachForegroundMessageListener(messaging: Messaging): void {
    if (this.foregroundUnsubscribe) return;
    try {
      this.foregroundUnsubscribe = onMessage(messaging, (payload) => {
        const data = (payload?.data || {}) as Record<string, string>;
        const notif = payload?.notification || {};
        const type = data.type === 'dm' || data.threadId || data.dmThreadId ? 'dm' : 'community';
        const threadOrChannelId = data.threadId || data.dmThreadId || data.channelId || 'general';
        const senderName = data.senderName || 'CamGo Explorer';
        const body = notif.body || data.body || 'New message in CamGo';
        const title =
          notif.title ||
          data.title ||
          (type === 'dm'
            ? `${senderName} (Direct Message)`
            : `${senderName} in #${data.channelId || 'general'}`);

        const isVisibleSameThread =
          typeof document !== 'undefined' &&
          document.visibilityState === 'visible' &&
          this.activeForegroundThreadId === threadOrChannelId;

        if (isVisibleSameThread) {
          return;
        }

        const mentions = data.mentions ? data.mentions.split(',').filter(Boolean) : [];
        if (
          !this.shouldNotifyIncoming({
            isDm: type === 'dm',
            threadOrChannelId,
            text: body,
            mentions,
          })
        ) {
          return;
        }

        void this.dispatchNotification({
          title,
          body,
          icon: data.icon || '/icons/icon-192x192.png',
          badge: '/icons/icon-192x192.png',
          tag:
            data.tag ||
            (type === 'dm'
              ? `camgo-dm-${threadOrChannelId}`
              : `camgo-community-${threadOrChannelId}`),
          type,
          threadId: data.threadId || data.dmThreadId || undefined,
          channelId: data.channelId || undefined,
          messageId: data.messageId || undefined,
          senderId: data.senderId || undefined,
          senderName,
          url: data.url || (type === 'dm' ? `/chat?dm=${encodeURIComponent(threadOrChannelId)}#dms` : `/chat?channel=${encodeURIComponent(threadOrChannelId)}#chat`),
        });
      });
    } catch (err) {
      console.warn('[PUSH SERVICE] Foreground onMessage attach warning:', err);
    }
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return 'Notification' in window && 'serviceWorker' in navigator;
  }

  public getPermission(): NotificationPermission {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'denied';
    }
    return Notification.permission;
  }

  public getFcmStatus(): {
    permission: NotificationPermission;
    hasToken: boolean;
    tokenPreview: string | null;
    hasVapidKey: boolean;
    swActive: boolean;
    lastError: string | null;
  } {
    const token = this.currentFcmToken;
    return {
      permission: this.getPermission(),
      hasToken: Boolean(token),
      tokenPreview: token ? `${token.slice(0, 10)}…${token.slice(-6)}` : null,
      hasVapidKey: Boolean(this.getVapidKey()),
      swActive: Boolean(this.fcmSwRegistration || this.swRegistration),
      lastError: this.lastSyncError,
    };
  }

  /**
   * Prompts for Notification permission, generates an FCM registration token via getToken(),
   * and syncs it to Firestore `users/{userId}/fcmTokens/{tokenId}`.
   */
  public async requestPermission(userId?: string): Promise<{
    success: boolean;
    permission: NotificationPermission;
    token?: string | null;
    error?: string;
  }> {
    if (typeof window === 'undefined') {
      return { success: false, permission: 'denied', error: 'Browser environment not available' };
    }

    if (!('Notification' in window)) {
      return {
        success: false,
        permission: 'denied',
        error: 'Web Push requires adding CamGo to your Home Screen on iOS Safari, or using Chrome/Edge.',
      };
    }

    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        await this.initServiceWorkers();
        try {
          localStorage.setItem('camgo_push_enabled', 'true');
          localStorage.setItem('camgo_push_granted_at', new Date().toISOString());
        } catch {
          // ignore
        }

        const tokenRes = await this.syncFcmToken(userId);
        this.playChime('success');
        this.notifyTokenListeners();
        return {
          success: true,
          permission: perm,
          token: tokenRes.token,
          error: tokenRes.warning,
        };
      }

      try {
        localStorage.setItem('camgo_push_enabled', 'false');
      } catch {
        // ignore
      }
      this.notifyTokenListeners();
      return {
        success: false,
        permission: perm,
        error:
          perm === 'denied'
            ? 'Notifications are blocked. Please enable them in your browser or phone app settings.'
            : 'Permission prompt was dismissed.',
      };
    } catch (err: any) {
      console.error('[PUSH SERVICE] Error requesting notification permission:', err);
      return {
        success: false,
        permission: this.getPermission(),
        error: err?.message || 'Failed to request notification permission.',
      };
    }
  }

  /**
   * Generates/refreshes the browser FCM registration token and syncs it to Firestore
   * under `users/{userId}/fcmTokens/{tokenId}`, cleaning up rotated or expired tokens.
   */
  public async syncFcmToken(userId?: string): Promise<{
    token: string | null;
    syncedToFirestore: boolean;
    warning?: string;
  }> {
    this.lastSyncError = null;
    if (typeof window === 'undefined' || this.getPermission() !== 'granted') {
      return { token: null, syncedToFirestore: false };
    }

    const { fcmReg, pwaReg } = await this.initServiceWorkers();
    const swReg = fcmReg || pwaReg;
    if (!swReg) {
      return {
        token: null,
        syncedToFirestore: false,
        warning: 'Service Worker is still initializing. Try again in a moment.',
      };
    }

    const messaging = await this.ensureMessaging();
    const vapidKey = this.getVapidKey();

    if (!messaging || !vapidKey) {
      this.notifyTokenListeners();
      return {
        token: null,
        syncedToFirestore: false,
        warning: !vapidKey
          ? 'Local push is active. Add VITE_FIREBASE_VAPID_KEY to enable remote FCM token delivery.'
          : undefined,
      };
    }

    try {
      const token = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: swReg,
      });

      if (!token) {
        return { token: null, syncedToFirestore: false };
      }

      const previousToken = this.currentFcmToken || this.loadStoredToken();
      this.currentFcmToken = token;

      try {
        localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token);
        if (userId) localStorage.setItem(FCM_USER_STORAGE_KEY, userId);
      } catch {
        // ignore
      }

      const targetUid = userId || auth?.currentUser?.uid || '';
      const canWriteUserDoc =
        Boolean(db) &&
        Boolean(targetUid) &&
        Boolean(auth?.currentUser?.uid) &&
        auth.currentUser?.uid === targetUid;

      let syncedToFirestore = false;
      if (canWriteUserDoc && db) {
        const tokenId = hashTokenToId(token);
        const tokenDocRef = doc(db, 'users', targetUid, 'fcmTokens', tokenId);

        // If device rotated token, delete old Firestore token entry
        if (previousToken && previousToken !== token) {
          const oldId = hashTokenToId(previousToken);
          if (oldId !== tokenId) {
            await deleteDoc(doc(db, 'users', targetUid, 'fcmTokens', oldId)).catch(() => {});
          }
        }

        const existingSnap = await getDoc(tokenDocRef).catch(() => null);
        const nowIso = new Date().toISOString();
        const isStandalone =
          typeof window !== 'undefined' &&
          ((window.navigator as any).standalone === true ||
            window.matchMedia('(display-mode: standalone)').matches);

        await setDoc(
          tokenDocRef,
          {
            token,
            userId: targetUid,
            platform: (navigator as any).userAgentData?.platform || navigator.platform || 'web',
            userAgent: (navigator.userAgent || '').slice(0, 320),
            standalone: Boolean(isStandalone),
            active: true,
            createdAt:
              existingSnap?.exists() && existingSnap.data()?.createdAt
                ? existingSnap.data()?.createdAt
                : nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
        syncedToFirestore = true;

        // Clean up expired or revoked tokens for this user
        await this.pruneExpiredUserTokens(targetUid);
      }

      this.notifyTokenListeners();
      return { token, syncedToFirestore };
    } catch (err: any) {
      this.lastSyncError = err?.message || 'Unable to generate FCM token';
      console.warn('[PUSH SERVICE] syncFcmToken warning:', err);
      this.notifyTokenListeners();
      return {
        token: null,
        syncedToFirestore: false,
        warning: this.lastSyncError || undefined,
      };
    }
  }

  /**
   * Removes inactive or stale (>45 days old) FCM tokens from `users/{userId}/fcmTokens`
   */
  public async pruneExpiredUserTokens(userId: string): Promise<void> {
    if (!db || !auth?.currentUser || auth.currentUser.uid !== userId) return;
    try {
      const colRef = collection(db, 'users', userId, 'fcmTokens');
      const snap = await getDocs(colRef);
      const now = Date.now();
      const deletes: Promise<void>[] = [];

      snap.forEach((docSnap) => {
        const data = docSnap.data() || {};
        const updatedMs = data.updatedAt ? Date.parse(String(data.updatedAt)) : 0;
        const isStale = Boolean(updatedMs && now - updatedMs > STALE_TOKEN_MAX_AGE_MS);
        if (data.active === false || isStale) {
          deletes.push(deleteDoc(docSnap.ref));
        }
      });

      if (deletes.length > 0) {
        await Promise.allSettled(deletes);
      }
    } catch {
      // ignore cleanup failures
    }
  }

  /**
   * Revokes/deletes the current browser FCM token cleanly (on sign-out or opt-out)
   */
  public async revokeCurrentFcmToken(userId?: string): Promise<void> {
    const token = this.currentFcmToken || this.loadStoredToken();
    const targetUid = userId || auth?.currentUser?.uid || '';

    if (token && db && targetUid && auth?.currentUser?.uid === targetUid) {
      const tokenId = hashTokenToId(token);
      await deleteDoc(doc(db, 'users', targetUid, 'fcmTokens', tokenId)).catch(() => {});
    }

    if (this.messaging) {
      await deleteToken(this.messaging).catch(() => {});
    }

    this.currentFcmToken = null;
    try {
      localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    this.notifyTokenListeners();
  }

  // --- Notification Preferences & Foreground Presence ---

  public getNotificationPrefs(): FcmNotificationPrefs {
    return { ...this.prefs };
  }

  public async loadRemoteNotificationPrefs(userId: string): Promise<FcmNotificationPrefs> {
    if (!db || !auth?.currentUser || auth.currentUser.uid !== userId) {
      return this.getNotificationPrefs();
    }
    try {
      const snap = await getDoc(doc(db, 'users', userId, 'notificationPrefs', 'chat'));
      if (snap.exists()) {
        const data = snap.data() as Partial<FcmNotificationPrefs>;
        this.prefs = {
          communityMode:
            data.communityMode === 'mentions' || data.communityMode === 'muted'
              ? data.communityMode
              : 'all',
          dmsMuted: Boolean(data.dmsMuted),
          activeThreadId: this.activeForegroundThreadId,
          isForeground: this.prefs.isForeground,
          updatedAt: data.updatedAt,
        };
        this.saveLocalPrefs(this.prefs);
        this.notifyPrefListeners();
      }
    } catch {
      // fallback cleanly to local prefs
    }
    return this.getNotificationPrefs();
  }

  public async saveNotificationPrefs(
    updates: Partial<Pick<FcmNotificationPrefs, 'communityMode' | 'dmsMuted'>>,
    userId?: string
  ): Promise<FcmNotificationPrefs> {
    this.prefs = {
      ...this.prefs,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.saveLocalPrefs(this.prefs);
    this.notifyPrefListeners();

    const targetUid = userId || auth?.currentUser?.uid || '';
    if (db && targetUid && auth?.currentUser?.uid === targetUid) {
      await setDoc(
        doc(db, 'users', targetUid, 'notificationPrefs', 'chat'),
        {
          communityMode: this.prefs.communityMode,
          dmsMuted: this.prefs.dmsMuted,
          activeThreadId: this.activeForegroundThreadId || null,
          isForeground: Boolean(this.prefs.isForeground),
          lastSeenAt: Date.now(),
          updatedAt: this.prefs.updatedAt,
        },
        { merge: true }
      ).catch(() => {});
    }

    return this.getNotificationPrefs();
  }

  public async syncForegroundThreadState(
    threadOrChannelId: string | null,
    isForeground: boolean,
    userId?: string
  ): Promise<void> {
    this.activeForegroundThreadId = isForeground ? threadOrChannelId : null;
    this.prefs = {
      ...this.prefs,
      activeThreadId: this.activeForegroundThreadId,
      isForeground: Boolean(isForeground),
      lastSeenAt: Date.now(),
    };
    this.saveLocalPrefs(this.prefs);

    const targetUid = userId || auth?.currentUser?.uid || '';
    if (db && targetUid && auth?.currentUser?.uid === targetUid) {
      await setDoc(
        doc(db, 'users', targetUid, 'notificationPrefs', 'chat'),
        {
          communityMode: this.prefs.communityMode,
          dmsMuted: this.prefs.dmsMuted,
          activeThreadId: this.activeForegroundThreadId,
          isForeground: Boolean(isForeground),
          lastSeenAt: Date.now(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch(() => {});
    }
  }

  public getActiveForegroundThreadId(): string | null {
    return this.activeForegroundThreadId;
  }

  public shouldNotifyIncoming(params: {
    isDm: boolean;
    threadOrChannelId?: string;
    text?: string;
    mentions?: string[];
    currentUserHandle?: string;
    currentUserName?: string;
  }): boolean {
    const { isDm, threadOrChannelId, text = '', mentions = [], currentUserHandle, currentUserName } = params;

    // Skip local alert if the exact conversation is visible in the foreground
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      threadOrChannelId &&
      this.activeForegroundThreadId === threadOrChannelId
    ) {
      return false;
    }

    if (isDm) {
      return !this.prefs.dmsMuted;
    }

    if (this.prefs.communityMode === 'muted') {
      return false;
    }

    if (this.prefs.communityMode === 'mentions') {
      const normalizedHandle = (currentUserHandle || '').toLowerCase().replace(/^@/, '');
      const normalizedName = (currentUserName || '').toLowerCase().trim();
      const lowerText = text.toLowerCase();

      const inExplicitMentions = mentions.some((m) => {
        const clean = m.toLowerCase().replace(/^@/, '');
        return (
          (normalizedHandle && clean === normalizedHandle) ||
          (normalizedName && clean === normalizedName) ||
          clean === 'everyone' ||
          clean === 'all'
        );
      });

      const inText =
        (normalizedHandle && lowerText.includes(`@${normalizedHandle}`)) ||
        (normalizedName && normalizedName.length > 2 && lowerText.includes(`@${normalizedName}`));

      return Boolean(inExplicitMentions || inText);
    }

    return true;
  }

  public subscribePrefs(listener: (prefs: FcmNotificationPrefs) => void): () => void {
    this.prefListeners.add(listener);
    listener(this.getNotificationPrefs());
    return () => this.prefListeners.delete(listener);
  }

  public subscribeTokenStatus(listener: () => void): () => void {
    this.tokenStatusListeners.add(listener);
    return () => this.tokenStatusListeners.delete(listener);
  }

  private notifyPrefListeners(): void {
    const snapshot = this.getNotificationPrefs();
    this.prefListeners.forEach((cb) => cb(snapshot));
  }

  private notifyTokenListeners(): void {
    this.tokenStatusListeners.forEach((cb) => cb());
  }

  /**
   * Synthesizes a clean notification sound using Web Audio API
   */
  public playChime(type: 'incoming' | 'sent' | 'success' = 'incoming'): void {
    if (typeof window === 'undefined') return;

    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtxClass();
      }

      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }

      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      if (type === 'incoming') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.25, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.start(now);
        osc.stop(now + 0.3);
      } else if (type === 'sent') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(740, now);
        osc.frequency.exponentialRampToValueAtTime(1100, now + 0.06);
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (type === 'success') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.07);
        osc.frequency.setValueAtTime(783.99, now + 0.14);
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(0.2, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        osc.start(now);
        osc.stop(now + 0.4);
      }
    } catch {
      // ignore audio context autoplay policies
    }
  }

  /**
   * Dispatches a native Web Notification with lock-screen grouping & deep-link payload
   */
  public async dispatchNotification(payload: PushNotificationPayload): Promise<boolean> {
    if (!this.isSupported()) return false;

    if (!payload.skipSound) {
      this.playChime('incoming');
    }
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate([180, 80, 180]);
      } catch {
        // ignore
      }
    }

    if (Notification.permission !== 'granted') {
      return false;
    }

    const threadId = payload.threadId;
    const channelId = payload.channelId;
    const notifType = payload.type || (threadId ? 'dm' : 'community');
    const resolvedUrl =
      payload.url ||
      (threadId
        ? `/chat?dm=${encodeURIComponent(threadId)}${payload.senderId ? `&dmUser=${encodeURIComponent(payload.senderId)}` : ''}${payload.messageId ? `&msg=${encodeURIComponent(payload.messageId)}` : ''}#dms`
        : `/chat?channel=${encodeURIComponent(channelId || 'general')}${payload.messageId ? `&msg=${encodeURIComponent(payload.messageId)}` : ''}#chat`);

    const groupTag =
      payload.tag ||
      (threadId
        ? `camgo-dm-${threadId}`
        : `camgo-community-${channelId || 'general'}`);

    const title = payload.title;
    const options: NotificationOptions & Record<string, any> = {
      body: payload.body,
      icon: payload.icon || '/icons/icon-192x192.png',
      badge: payload.badge || '/icons/icon-192x192.png',
      image: payload.image,
      tag: groupTag,
      renotify: true,
      requireInteraction: false,
      silent: false,
      vibrate: [200, 100, 200],
      data: {
        url: resolvedUrl,
        type: notifType,
        threadId: threadId || null,
        dmThreadId: threadId || null,
        channelId: channelId || null,
        messageId: payload.messageId || null,
        senderId: payload.senderId || null,
        senderName: payload.senderName || null,
      },
    };

    const { fcmReg, pwaReg } = await this.initServiceWorkers();
    const targetReg = fcmReg || pwaReg;

    if (targetReg && 'showNotification' in targetReg) {
      try {
        await targetReg.showNotification(title, options);
        return true;
      } catch (err) {
        console.warn('[PUSH SERVICE] SW showNotification error, falling back:', err);
      }
    }

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      try {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION',
          title,
          options,
        });
      } catch {
        // ignore
      }
    }

    try {
      const n = new Notification(title, options);
      n.onclick = (e) => {
        e.preventDefault();
        window.focus();
        window.dispatchEvent(
          new CustomEvent('camgo-open-chat-deeplink', {
            detail: options.data,
          })
        );
        n.close();
      };
      return true;
    } catch (err) {
      console.warn('[PUSH SERVICE] Notification constructor failed:', err);
      return false;
    }
  }

  /**
   * Simulates a background lock-screen push notification (delayed 3s so user can lock screen/switch apps)
   */
  public scheduleSimulatedPush(
    payload: PushNotificationPayload,
    delaySeconds = 3,
    onCountdownTick?: (remainingSeconds: number) => void
  ): Promise<boolean> {
    return new Promise((resolve) => {
      let remaining = delaySeconds;
      if (onCountdownTick) onCountdownTick(remaining);

      const interval = setInterval(() => {
        remaining -= 1;
        if (onCountdownTick) onCountdownTick(remaining);

        if (remaining <= 0) {
          clearInterval(interval);
          void this.dispatchNotification(payload).then(resolve);
        }
      }, 1000);
    });
  }
}

export const pushNotificationService = new PushNotificationService();
