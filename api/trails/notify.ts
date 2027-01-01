/**
 * Vercel Serverless Function: /api/trails/notify
 * - Default POST: Handles Quick Trail Check-In, 5-Min Auto-Start, and 15m/30m Inactivity notifications.
 * - POST ?action=check-overdue: Secured GitHub Actions watchdog endpoint (stays within Vercel's 12-function Hobby limit).
 */
import crypto from 'node:crypto';
import {
  applyApiSecurityHeaders,
  buildServerControlledTrailSms,
  checkRateLimit,
  getClientIp,
  normalizeEmergencyPhone,
  safePublicError,
  sanitizePlainTextField,
} from '../_security.js';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'camgo-spark-prod';
const CLIENT_EMAIL = process.env.FIREBASE_CLIENT_EMAIL || '';
const PRIVATE_KEY = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
const CRON_SECRET = process.env.CRON_SECRET || '';

const INACTIVITY_PRE_ALERT_MS = 5 * 60 * 1000;
const OVERDUE_GRACE_MS = 15 * 60 * 1000;

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleAccessToken(): Promise<string> {
  if (!CLIENT_EMAIL || !PRIVATE_KEY) {
    throw new Error('Missing FIREBASE_CLIENT_EMAIL or FIREBASE_PRIVATE_KEY');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: CLIENT_EMAIL,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(PRIVATE_KEY));

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${signingInput}.${signature}`,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Token exchange failed: ${tokenRes.status}`);
  }

  const tokenJson = (await tokenRes.json()) as { access_token: string };
  return tokenJson.access_token;
}

function parseTimestampMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value === 'object' && value !== null && 'timestampValue' in value) {
    const parsed = Date.parse(String((value as { timestampValue: string }).timestampValue));
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function extractSession(doc: { name: string; fields?: Record<string, any> }) {
  const f = doc.fields || {};
  const sessionId = doc.name.split('/').pop() || '';
  const lastKnown = f.lastKnownLocation?.mapValue?.fields || {};
  const emergency = f.emergencyContact?.mapValue?.fields || {};

  return {
    sessionId,
    hikerName: f.hikerName?.stringValue || 'Hiker',
    trailName: f.trailName?.stringValue || 'Highland Trail',
    status: f.status?.stringValue || 'active',
    inactivityState: f.inactivityState?.stringValue || 'none',
    isDemo: Boolean(f.isDemo?.booleanValue),
    lastPingAtMs: parseTimestampMs(f.lastPingAt),
    inactivityPromptedAtMs: parseTimestampMs(f.inactivityPromptedAt),
    etaDeadlineMs: parseTimestampMs(f.etaDeadlineAt),
    lastKnownLocation: {
      lat: lastKnown.lat?.doubleValue ?? lastKnown.lat?.integerValue ?? null,
      lng: lastKnown.lng?.doubleValue ?? lastKnown.lng?.integerValue ?? null,
    },
    emergencyContactPhone: emergency.phone?.stringValue || '',
  };
}

async function sendTwilioSmsIfConfigured(
  phoneRaw: string,
  smsBody: string
): Promise<{ channel: string; realSmsDelivered: boolean }> {
  const validatedPhone = normalizeEmergencyPhone(phoneRaw);
  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioAuth = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_PHONE_NUMBER;

  if (twilioSid && twilioAuth && twilioFrom && validatedPhone) {
    try {
      const authHeader =
        'Basic ' + Buffer.from(`${twilioSid}:${twilioAuth}`).toString('base64');
      const twilioResp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            To: validatedPhone,
            From: twilioFrom,
            Body: smsBody,
          }).toString(),
        }
      );
      if (twilioResp.ok) {
        return { channel: 'Live Twilio Carrier SMS Gateway', realSmsDelivered: true };
      }
    } catch (twilioErr) {
      console.warn('[API TRAIL NOTIFY] Twilio notice:', twilioErr);
    }
  }

  return {
    channel: 'Cloud Trail Alert + Live Footprint Tracker',
    realSmsDelivered: false,
  };
}

async function handleCheckOverdue(req: any, res: any, body: any) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!CRON_SECRET || !timingSafeEqualString(bearerToken, CRON_SECRET)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const dryRun = Boolean(body?.dryRun);
  const includeDemo = Boolean(body?.includeDemo);
  const targetSessionId =
    typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';

  if (includeDemo && !dryRun) {
    return res.status(400).json({
      ok: false,
      error: 'includeDemo requires dryRun: true to prevent external emergency alerts',
    });
  }

  const accessToken = await getGoogleAccessToken();
  const firestoreBase = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

  const queryRes = await fetch(`${firestoreBase}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'trailSessions' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'NOT_IN',
            value: {
              arrayValue: {
                values: [{ stringValue: 'completed' }],
              },
            },
          },
        },
        limit: 200,
      },
    }),
  });

  if (!queryRes.ok) {
    const errText = await queryRes.text();
    return res.status(502).json({ ok: false, error: 'Firestore query failed', detail: errText });
  }

  const rows = (await queryRes.json()) as Array<{
    document?: { name: string; fields?: Record<string, any> };
  }>;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const bucketKey = Math.floor(nowMs / INACTIVITY_PRE_ALERT_MS);

  let evaluated = 0;
  let escalated = 0;
  const candidates: Array<Record<string, any>> = [];

  for (const row of rows) {
    if (!row.document) continue;
    const session = extractSession(row.document);

    if (targetSessionId && session.sessionId !== targetSessionId) continue;
    if (session.isDemo && !includeDemo) continue;
    evaluated += 1;

    let nextStatus: string | null = null;
    let nextInactivityState: string | null = null;
    let eventType: 'pre_alert' | 'overdue' | null = null;

    const stalePing =
      session.lastPingAtMs !== null && nowMs - session.lastPingAtMs >= OVERDUE_GRACE_MS;
    const pastEta =
      session.etaDeadlineMs !== null && nowMs - session.etaDeadlineMs >= OVERDUE_GRACE_MS;

    if (stalePing || pastEta) {
      if (session.status !== 'overdue') {
        nextStatus = 'overdue';
        eventType = 'overdue';
      }
    } else if (
      session.inactivityState === 'prompted' &&
      session.inactivityPromptedAtMs !== null &&
      nowMs - session.inactivityPromptedAtMs >= INACTIVITY_PRE_ALERT_MS
    ) {
      if (session.status !== 'pre_alert') {
        nextStatus = 'pre_alert';
        nextInactivityState = 'pre_alert';
        eventType = 'pre_alert';
      }
    }

    if (!nextStatus || !eventType) continue;

    candidates.push({
      sessionId: session.sessionId,
      hikerName: session.hikerName,
      trailName: session.trailName,
      isDemo: session.isDemo,
      currentStatus: session.status,
      nextStatus,
      eventType,
      wouldNotifyEmergencyContact: Boolean(!session.isDemo && session.emergencyContactPhone),
    });

    if (dryRun) continue;

    const docPath = `${firestoreBase}/trailSessions/${session.sessionId}`;
    const updateMask = ['status', 'updatedAt', 'alertFlags.hasOfflineGap'];
    const fieldsPayload: Record<string, any> = {
      status: { stringValue: nextStatus },
      updatedAt: { timestampValue: nowIso },
      alertFlags: {
        mapValue: {
          fields: {
            hasOfflineGap: { booleanValue: eventType === 'overdue' },
          },
        },
      },
    };

    if (nextInactivityState) {
      fieldsPayload.inactivityState = { stringValue: nextInactivityState };
      updateMask.push('inactivityState');
    }

    await fetch(
      `${docPath}?${updateMask.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&')}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields: fieldsPayload }),
      }
    );

    const eventId = `watchdog_${eventType}_${bucketKey}`;
    await fetch(`${docPath}/motionEvents?documentId=${encodeURIComponent(eventId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          sessionId: { stringValue: session.sessionId },
          type: { stringValue: eventType },
          note: { stringValue: 'Escalated by GitHub Actions + Vercel watchdog' },
          timestamp: { timestampValue: nowIso },
          ack: {
            mapValue: {
              fields: {
                acknowledged: { booleanValue: false },
              },
            },
          },
        },
      }),
    });

    if (!session.isDemo && session.emergencyContactPhone) {
      const smsBody = buildServerControlledTrailSms({
        eventType,
        hikerName: session.hikerName,
        trailName: session.trailName,
        coordinates: session.lastKnownLocation,
        stillnessMinutes: eventType === 'overdue' ? 15 : 5,
      });
      await sendTwilioSmsIfConfigured(session.emergencyContactPhone, smsBody);
    }

    escalated += 1;
  }

  return res.status(200).json({
    ok: true,
    dryRun,
    includeDemo,
    evaluated,
    escalated: dryRun ? 0 : escalated,
    wouldEscalate: candidates.length,
    candidates,
    checkedAt: nowIso,
  });
}

export default async function handler(req: any, res: any) {
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const action = String(req.query?.action || body?.action || '').trim();
  if (action === 'check-overdue') {
    try {
      return await handleCheckOverdue(req, res, body || {});
    } catch (err: any) {
      console.error('[API CHECK-OVERDUE ERROR]', err);
      return res.status(500).json({
        ok: false,
        error: safePublicError('Overdue watchdog failure'),
      });
    }
  }

  const rl = checkRateLimit(`trails-notify:${getClientIp(req)}`, 12, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({
      success: false,
      error: 'Too many trail notifications. Please wait before retrying.',
    });
  }

  try {
    const {
      sessionId,
      eventType,
      hikerName,
      trailName,
      emergencyContact,
      coordinates,
      stillnessMinutes,
    } = body || {};

    const cleanSessionId = sanitizePlainTextField(sessionId, 128) || null;
    const cleanEventType = sanitizePlainTextField(eventType || 'trail_checkin_started', 48);
    const smsBody = buildServerControlledTrailSms({
      eventType: cleanEventType,
      hikerName,
      trailName,
      coordinates,
      stillnessMinutes,
    });

    const { channel, realSmsDelivered } = await sendTwilioSmsIfConfigured(
      emergencyContact,
      smsBody
    );

    return res.status(200).json({
      success: true,
      channel,
      realSmsDelivered,
      sessionId: cleanSessionId,
      eventType: cleanEventType,
    });
  } catch (err: any) {
    console.error('[API TRAIL NOTIFY ERROR]', err);
    return res.status(500).json({
      success: false,
      error: safePublicError('Trail notify failure'),
    });
  }
}