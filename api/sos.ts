/**
 * Vercel Serverless Function: /api/sos
 * Handles direct Smart SOS & PWA Background Sync packets.
 */
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  safePublicError,
  sanitizePlainTextField,
} from './_security.js';

export default async function handler(req: any, res: any) {
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  const rl = checkRateLimit(`sos:${getClientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ success: false, error: 'Too many SOS requests. Please wait briefly.' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    body = body || {};

    const dispatchId = sanitizePlainTextField(
      body.id || `sos-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      96
    );
    const rawLat = Number(body.lat);
    const rawLng = Number(body.lng);
    const lat = Number.isFinite(rawLat) && rawLat >= -90 && rawLat <= 90 ? rawLat : 4.472145;
    const lng = Number.isFinite(rawLng) && rawLng >= -180 && rawLng <= 180 ? rawLng : 101.376829;
    const syncedAt = new Date().toISOString();
    const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;

    return res.status(200).json({
      success: true,
      id: dispatchId,
      dispatchId,
      status: 'synced',
      syncedAt,
      queuedOffline: Boolean(body.queuedOffline),
      googleMapsUrl: mapsUrl,
    });
  } catch (err: any) {
    console.error('[API SOS ERROR]', err);
    return res.status(500).json({
      success: false,
      error: safePublicError('SOS sync failure'),
    });
  }
}
