import fs from 'fs';
import path from 'path';

const BUILTIN_ADMIN_EMAILS = [
  'ayahsyirah77@gmail.com',
  'asuypower7984@gmail.com',
];

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://camgo.my',
  'https://www.camgo.my',
];

function getAllowedCorsOrigins(): string[] {
  const envOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...envOrigins]));
}

export function isTrustedOrigin(origin?: string | null): boolean {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const allowed = getAllowedCorsOrigins();
    if (allowed.includes(parsed.origin)) return true;

    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.aistudio.google.com') ||
      host.endsWith('.run.app') ||
      host.endsWith('.vercel.app') ||
      host === 'camgo.my' ||
      host.endsWith('.camgo.my')
    );
  } catch {
    return false;
  }
}

/**
 * Sets safe HTTP security headers and compliant CORS headers.
 * Never pairs `Access-Control-Allow-Origin: *` with `Access-Control-Allow-Credentials: true`,
 * and never emits `X-Frame-Options: DENY` (which breaks AI Studio iframe preview).
 */
export function applyApiSecurityHeaders(
  req: any,
  res: any,
  methods = 'GET,POST,OPTIONS'
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');

  const requestOrigin =
    typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';

  if (requestOrigin && isTrustedOrigin(requestOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else {
    // Public fallback without credentials so wildcard CORS cannot expose cookies/auth
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, X-Session-Id, X-CamGo-Session'
  );
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After, X-Flora-Cache');
}

/**
 * Bounded in-memory sliding-window rate limiter keyed by client IP and route bucket.
 */
const rateLimitBuckets = new Map<string, number[]>();

export function getClientIp(req: any): string {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return String(req?.socket?.remoteAddress || req?.ip || 'unknown').slice(0, 64);
}

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (rateLimitBuckets.size > 1000) {
    // Evict stale keys to avoid unbounded memory growth
    for (const [key, stamps] of rateLimitBuckets.entries()) {
      if (stamps.length === 0 || stamps[stamps.length - 1] < windowStart) {
        rateLimitBuckets.delete(key);
      }
    }
  }

  const prev = rateLimitBuckets.get(bucketKey) || [];
  const active = prev.filter((ts) => ts > windowStart);

  if (active.length === 0 && rateLimitBuckets.has(bucketKey)) {
    rateLimitBuckets.delete(bucketKey);
  }

  if (active.length >= maxRequests) {
    rateLimitBuckets.set(bucketKey, active);
    return {
      allowed: false,
      remaining: 0,
      resetAt: active[0] + windowMs,
    };
  }

  active.push(now);
  rateLimitBuckets.set(bucketKey, active);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    resetAt: now + windowMs,
  };
}

export function getAllowedAdminEmailsServer(): string[] {
  const envAdmins = (process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.includes('@'));
  return Array.from(new Set([...BUILTIN_ADMIN_EMAILS, ...envAdmins]));
}

export function isAllowedAdminEmailServer(email?: string | null): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return false;
  return getAllowedAdminEmailsServer().includes(normalized);
}

let cachedFirebaseApiKey: string | null = null;

export function resolveFirebaseWebApiKey(): string | null {
  if (process.env.VITE_FIREBASE_API_KEY) return process.env.VITE_FIREBASE_API_KEY.trim();
  if (process.env.FIREBASE_API_KEY) return process.env.FIREBASE_API_KEY.trim();
  if (cachedFirebaseApiKey) return cachedFirebaseApiKey;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (cfg?.apiKey) {
        cachedFirebaseApiKey = String(cfg.apiKey).trim();
        return cachedFirebaseApiKey;
      }
    }
  } catch {
    // ignore read failure
  }
  return null;
}

export interface VerifiedFirebaseCaller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  isAnonymous: boolean;
  isAdmin: boolean;
}

/**
 * Cryptographically verifies a Firebase Auth Bearer ID token via Identity Toolkit lookup.
 */
export async function verifyFirebaseBearerToken(
  req: any
): Promise<VerifiedFirebaseCaller | null> {
  const authHeader =
    typeof req?.headers?.authorization === 'string'
      ? req.headers.authorization.trim()
      : '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    return null;
  }

  const apiKey = resolveFirebaseWebApiKey();
  if (!apiKey) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);

    if (!resp.ok) {
      return null;
    }

    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
        disabled?: boolean;
      }>;
    };
    const user = data?.users?.[0];
    if (!user?.localId || user.disabled) {
      return null;
    }

    const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : null;
    const emailVerified = Boolean(user.emailVerified);
    const isAnonymous = !email && (!user.providerUserInfo || user.providerUserInfo.length === 0);
    const isAdmin = Boolean(email && emailVerified && isAllowedAdminEmailServer(email));

    return {
      uid: user.localId,
      email,
      emailVerified,
      isAnonymous,
      isAdmin,
    };
  } catch {
    return null;
  }
}

/**
 * Validates emergency / ICE phone numbers to prevent arbitrary SMS injection or toll abuse.
 */
export function normalizeEmergencyPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.replace(/[\s\-().]/g, '').trim();
  if (compact === '999' || compact === '112' || compact === '994') {
    return compact;
  }
  if (/^\+?[0-9]{8,15}$/.test(compact)) {
    return compact.startsWith('0') && compact.length >= 9 && compact.length <= 11
      ? `+60${compact.slice(1)}`
      : compact.startsWith('+')
      ? compact
      : `+${compact}`;
  }
  return null;
}

export function sanitizePlainTextField(raw: unknown, maxLen = 120): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Builds a structured, server-controlled trail safety SMS message so untrusted callers
 * cannot use the Twilio endpoint as an arbitrary phishing SMS relay.
 */
export function buildServerControlledTrailSms(input: {
  eventType?: unknown;
  hikerName?: unknown;
  trailName?: unknown;
  coordinates?: { lat?: unknown; lng?: unknown } | null;
  stillnessMinutes?: unknown;
  trackingUrl?: unknown;
}): string {
  const eventType = sanitizePlainTextField(input.eventType || 'trail_checkin_started', 48);
  const hikerName = sanitizePlainTextField(input.hikerName || 'Highland Hiker', 64);
  const trailName = sanitizePlainTextField(input.trailName || 'Cameron Highlands Trail', 80);

  const latNum = Number(input.coordinates?.lat);
  const lngNum = Number(input.coordinates?.lng);
  const coordsLine =
    Number.isFinite(latNum) && Number.isFinite(lngNum) && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180
      ? `GPS: ${latNum.toFixed(5)}, ${lngNum.toFixed(5)} (https://www.google.com/maps?q=${latNum.toFixed(5)},${lngNum.toFixed(5)})`
      : 'GPS: Pending signal';

  const statusHeading =
    eventType === 'inactivity_critical_30m' || eventType === 'inactivity_incapacitated'
      ? 'CRITICAL TRAIL IMMOBILITY ALERT'
      : eventType === 'inactivity_warning_15m'
      ? 'TRAIL INACTIVITY WARNING'
      : eventType === 'overdue_timer'
      ? 'OVERDUE HIKER ALERT'
      : eventType === 'trail_auto_start_5m'
      ? 'TRAIL AUTO-START NOTICE'
      : 'CAMGO TRAIL CHECK-IN';

  const stillness = Number(input.stillnessMinutes);
  const stillnessPart =
    Number.isFinite(stillness) && stillness > 0 ? ` Stillness: ${Math.round(stillness)} min.` : '';

  return `[CamGo Safety] ${statusHeading}: ${hikerName} on ${trailName}.${stillnessPart} ${coordsLine}`.slice(
    0,
    480
  );
}

/**
 * Sanitizes untrusted user text embedded into AI prompts and removes control chars.
 */
export function sanitizePromptInput(raw: unknown, maxLen = 1500): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Never leaks internal exception messages or stack details to external clients.
 */
export function safePublicError(fallbackMessage: string): string {
  return fallbackMessage;
}
