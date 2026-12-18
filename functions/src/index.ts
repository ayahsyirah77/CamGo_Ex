import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { getMessaging, type MulticastMessage } from 'firebase-admin/messaging';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';

const app = getApps().length ? getApp() : initializeApp();
const db = getFirestore(app);
const messaging = getMessaging(app);

const APP_BASE_URL = 'https://camgo.my';
const FOREGROUND_SUPPRESS_WINDOW_MS = 120_000; // 2 minutes
const MULTICAST_BATCH_SIZE = 500;
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

interface TokenTarget {
  token: string;
  ref: DocumentReference;
}

interface NotificationPrefsDoc {
  communityMode?: 'all' | 'mentions' | 'muted';
  dmsMuted?: boolean;
  activeThreadId?: string | null;
  isForeground?: boolean;
  lastSeenAt?: number;
}

function isUserViewingThread(
  prefs: NotificationPrefsDoc | undefined,
  threadOrChannelId: string
): boolean {
  if (!prefs || !prefs.isForeground || !prefs.activeThreadId) return false;
  if (prefs.activeThreadId !== threadOrChannelId) return false;
  const lastSeen = Number(prefs.lastSeenAt || 0);
  if (!lastSeen) return false;
  return Date.now() - lastSeen < FOREGROUND_SUPPRESS_WINDOW_MS;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function sendAndPruneMulticast(
  targets: TokenTarget[],
  buildPayload: (tokens: string[]) => MulticastMessage
): Promise<void> {
  if (targets.length === 0) return;

  // Deduplicate by token string
  const uniqueMap = new Map<string, TokenTarget>();
  for (const t of targets) {
    if (t.token && !uniqueMap.has(t.token)) {
      uniqueMap.set(t.token, t);
    }
  }

  const uniqueTargets = Array.from(uniqueMap.values());
  const batches = chunkArray(uniqueTargets, MULTICAST_BATCH_SIZE);

  for (const batch of batches) {
    const tokens = batch.map((t) => t.token);
    const response = await messaging.sendEachForMulticast(buildPayload(tokens));

    if (response.failureCount > 0) {
      const cleanupOps: Promise<unknown>[] = [];
      response.responses.forEach((res, idx) => {
        if (!res.success && res.error && INVALID_TOKEN_CODES.has(res.error.code)) {
          cleanupOps.push(batch[idx].ref.delete().catch(() => {}));
        }
      });
      if (cleanupOps.length > 0) {
        await Promise.allSettled(cleanupOps);
      }
    }
  }
}

function matchesMention(
  text: string,
  explicitMentions: string[],
  userDoc: Record<string, unknown> | undefined
): boolean {
  const lowerText = text.toLowerCase();
  const normalizedExplicit = explicitMentions.map((m) => m.toLowerCase().replace(/^@/, ''));

  if (normalizedExplicit.includes('everyone') || normalizedExplicit.includes('all')) {
    return true;
  }
  if (lowerText.includes('@everyone') || lowerText.includes('@all')) {
    return true;
  }

  if (!userDoc) return false;

  const displayName = String(userDoc.displayName || userDoc.fullName || '').trim().toLowerCase();
  const emailLocal = String(userDoc.email || '').split('@')[0]?.trim().toLowerCase() || '';
  const handleCandidate = displayName.replace(/[^a-z0-9_]/g, '');

  const candidates = [displayName, handleCandidate, emailLocal].filter((v) => v.length >= 2);
  return candidates.some(
    (c) => normalizedExplicit.includes(c) || lowerText.includes(`@${c}`)
  );
}

/**
 * Triggered whenever a 1-on-1 Direct Message document is created at `dms/{threadId}/messages/{msgId}`.
 * Dispatches high-priority Web Push to registered FCM tokens of non-sender recipients
 * who haven't muted DMs and don't currently have that DM thread open in the foreground.
 */
export const onDirectMessageCreated = onDocumentCreated(
  'dms/{threadId}/messages/{msgId}',
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const msg = snap.data() as Record<string, unknown>;
    const threadId = event.params.threadId;
    const msgId = event.params.msgId;

    const senderId = String(msg.senderId || '').trim();
    const senderName = String(msg.senderName || 'CamGo Explorer').trim();
    const text = String(msg.text || 'Sent you a direct message').trim();

    let participantIds: string[] = Array.isArray(msg.recipientIds)
      ? msg.recipientIds.map((v) => String(v || '').trim()).filter(Boolean)
      : [];

    if (participantIds.length === 0) {
      const threadSnap = await db.collection('dms').doc(threadId).get();
      const threadData = threadSnap.data();
      if (threadData && Array.isArray(threadData.participantIds)) {
        participantIds = threadData.participantIds
          .map((v: unknown) => String(v || '').trim())
          .filter(Boolean);
      }
    }

    const recipients = Array.from(new Set(participantIds)).filter(
      (uid) => uid && uid !== senderId
    );
    if (recipients.length === 0) return;

    const targets: TokenTarget[] = [];

    for (const uid of recipients) {
      const [prefsSnap, tokensSnap] = await Promise.all([
        db.collection('users').doc(uid).collection('notificationPrefs').doc('chat').get(),
        db
          .collection('users')
          .doc(uid)
          .collection('fcmTokens')
          .where('active', '==', true)
          .get(),
      ]);

      const prefs = prefsSnap.exists ? (prefsSnap.data() as NotificationPrefsDoc) : undefined;
      if (prefs?.dmsMuted) continue;
      if (isUserViewingThread(prefs, threadId)) continue;

      tokensSnap.forEach((tokenDoc) => {
        const tokenValue = String(tokenDoc.data()?.token || '').trim();
        if (tokenValue) {
          targets.push({ token: tokenValue, ref: tokenDoc.ref });
        }
      });
    }

    const deepLinkPath = `/chat?dm=${encodeURIComponent(threadId)}${
      senderId ? `&dmUser=${encodeURIComponent(senderId)}` : ''
    }&msg=${encodeURIComponent(msgId)}#dms`;

    await sendAndPruneMulticast(targets, (tokens) => ({
      tokens,
      data: {
        type: 'dm',
        title: `${senderName} · Direct Message`,
        body: text.slice(0, 220),
        threadId,
        dmThreadId: threadId,
        messageId: msgId,
        senderId,
        senderName,
        tag: `camgo-dm-${threadId}`,
        icon: '/icons/icon-192x192.png',
        url: deepLinkPath,
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        fcmOptions: {
          link: `${APP_BASE_URL}${deepLinkPath}`,
        },
      },
    }));
  }
);

/**
 * Triggered whenever a Community Chat Lounge message is created at `community_chat/{msgId}`.
 * Respects per-user notification preferences (All / Mentions Only / Muted) and
 * skips the sender or recipients actively viewing that channel in the foreground.
 */
export const onCommunityMessageCreated = onDocumentCreated(
  'community_chat/{msgId}',
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const msg = snap.data() as Record<string, unknown>;
    const msgId = event.params.msgId;

    const channelId = String(msg.channelId || 'general').trim();
    const senderId = String(msg.senderId || '').trim();
    const senderName = String(msg.senderName || 'CamGo Explorer').trim();
    const text = String(msg.text || 'Shared an update').trim();
    const mentions: string[] = Array.isArray(msg.mentions)
      ? msg.mentions.map((m) => String(m || '').trim()).filter(Boolean)
      : [];

    const activeTokensSnap = await db
      .collectionGroup('fcmTokens')
      .where('active', '==', true)
      .limit(1000)
      .get();

    if (activeTokensSnap.empty) return;

    const tokensByUser = new Map<string, TokenTarget[]>();
    activeTokensSnap.forEach((docSnap) => {
      const userDocRef = docSnap.ref.parent.parent;
      const uid = String(docSnap.data()?.userId || userDocRef?.id || '').trim();
      const tokenValue = String(docSnap.data()?.token || '').trim();
      if (!uid || !tokenValue || uid === senderId) return;

      const list = tokensByUser.get(uid) || [];
      list.push({ token: tokenValue, ref: docSnap.ref });
      tokensByUser.set(uid, list);
    });

    const targets: TokenTarget[] = [];

    for (const [uid, userTokens] of tokensByUser.entries()) {
      const prefsSnap = await db
        .collection('users')
        .doc(uid)
        .collection('notificationPrefs')
        .doc('chat')
        .get();

      const prefs = prefsSnap.exists ? (prefsSnap.data() as NotificationPrefsDoc) : undefined;
      if (prefs?.communityMode === 'muted') continue;
      if (isUserViewingThread(prefs, channelId)) continue;

      if (prefs?.communityMode === 'mentions') {
        const userSnap = await db.collection('users').doc(uid).get();
        const userDoc = userSnap.exists ? userSnap.data() : undefined;
        if (!matchesMention(text, mentions, userDoc)) {
          continue;
        }
      }

      targets.push(...userTokens);
    }

    const deepLinkPath = `/chat?channel=${encodeURIComponent(channelId)}&msg=${encodeURIComponent(
      msgId
    )}#chat`;

    await sendAndPruneMulticast(targets, (tokens) => ({
      tokens,
      data: {
        type: 'community',
        title: `${senderName} in #${channelId}`,
        body: text.slice(0, 220),
        channelId,
        messageId: msgId,
        senderId,
        senderName,
        mentions: mentions.join(','),
        tag: `camgo-community-${channelId}`,
        icon: '/icons/icon-192x192.png',
        url: deepLinkPath,
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '86400',
        },
        fcmOptions: {
          link: `${APP_BASE_URL}${deepLinkPath}`,
        },
      },
    }));
  }
);
