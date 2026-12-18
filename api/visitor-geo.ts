import type { VercelRequest, VercelResponse } from '@vercel/node';
import { applyApiSecurityHeaders, checkRateLimit, getClientIp } from './_security.js';

function readHeaderString(req: VercelRequest, names: string[]): string {
  for (const name of names) {
    const raw = req.headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string' && value.trim()) {
      try {
        return decodeURIComponent(value.trim()).slice(0, 100);
      } catch {
        return value.trim().slice(0, 100);
      }
    }
  }
  return '';
}

function readHeaderNumber(req: VercelRequest, names: string[]): number | null {
  for (const name of names) {
    const raw = req.headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return Number(parsed.toFixed(4));
      }
    }
  }
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  applyApiSecurityHeaders(req, res, 'GET,OPTIONS');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const clientIp = getClientIp(req);
  const rl = checkRateLimit(`visitor-geo:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Too many requests' });
  }

  const city = readHeaderString(req, ['x-vercel-ip-city', 'cf-ipcity', 'x-geo-city']);
  const region = readHeaderString(req, ['x-vercel-ip-country-region', 'cf-region', 'x-geo-region']);
  const country = readHeaderString(req, ['x-vercel-ip-country', 'cf-ipcountry', 'x-geo-country']);
  const lat = readHeaderNumber(req, ['x-vercel-ip-latitude', 'cf-iplatitude', 'x-geo-lat']);
  const lng = readHeaderNumber(req, ['x-vercel-ip-longitude', 'cf-iplongitude', 'x-geo-lng']);

  const source = city || country ? 'edge-geo' : 'fallback';

  return res.status(200).json({
    ok: true,
    city: city || 'Unknown',
    region: region || '',
    country: country || 'Unknown',
    lat,
    lng,
    source,
  });
}
