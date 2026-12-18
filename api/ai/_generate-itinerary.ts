import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences, isRateLimitError } from '../_aiRouter.js';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  sanitizePromptInput,
  safePublicError,
} from '../_security.js';

function parseJsonBody(req: VercelRequest): Record<string, any> {
  let body: any = req?.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
  }

  const rl = checkRateLimit(`generate-itinerary:${getClientIp(req)}`, 15, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Too many itinerary requests. Please wait a moment.', code: 'RATE_LIMITED' });
  }

  try {
    const body = parseJsonBody(req);
    const startDate = sanitizePromptInput(body.startDate, 20) || new Date().toISOString().slice(0, 10);
    const numDays = Math.max(1, Math.min(4, Number(body.numDays) || 2));
    const entryCorridor = sanitizePromptInput(body.entryCorridor || 'FT185_SIMPANG_PULAI', 64);
    const exitCorridor = sanitizePromptInput(body.exitCorridor || 'FT59_TAPAH', 64);
    const departureTime = sanitizePromptInput(body.departureTime || '10:30 AM', 32);
    const travelerMode = sanitizePromptInput(body.travelerMode || 'with_car', 32);
    const weatherSummary = sanitizePromptInput(body.weatherSummary || 'Cool mornings, possible afternoon showers', 200);
    const activeHazards = Array.isArray(body.activeHazards) ? body.activeHazards.slice(0, 8) : [];
    const liveTrafficAlerts = Array.isArray(body.liveTrafficAlerts) ? body.liveTrafficAlerts.slice(0, 8) : [];
    const catalogPlaces = Array.isArray(body.places) ? body.places.slice(0, 40) : [];

    const systemInstruction = `You are CamGo's Cameron Highlands Senior Route Architect.
Design a practical, single-spine, microclimate-aware multi-day Cameron Highlands itinerary.

MANDATORY DOMAIN RULES:
1. Microclimate & Cloud-Window Sequencing:
   - High-elevation peaks & mossy trails (Mossy Forest, Gunung Brinchang, Gunung Irau, Gunung Siku, Gunung Jasar / Coral Hills) MUST be scheduled in the early morning slot (07:00 AM - 10:30 AM) before afternoon cloud/fog builds up.
   - Tea plantations (BOH Sungai Palas, BOH Tea Centre Habu, Cameron Valley), strawberry farms, Kea Farm, Lavender Garden, and cafes belong in late-morning (10:45 AM+) and afternoon slots.
2. Zero-Backtrack Single-Spine Geography:
   - Cameron Highlands sits along ONE linear spine: Ringlet <-> Bertam Valley <-> Habu <-> Tanah Rata <-> Brinchang <-> Kea Farm <-> Tringkap <-> Kuala Terla <-> Kampung Raja <-> Blue Valley.
   - Sequence each day strictly geographically north->south or south->north with ZERO backtracking! Never suggest fake bypasses or Sungai Palas estate tracks as shortcuts.
3. Pre-Flight Road Incident & Disruption Handling:
   - Inspect EVERY active road incident in activeHazards and congested/closed segment in liveTrafficAlerts BEFORE selecting stops and entry/exit timing.
   - Where disruptions are active or likely, estimate realistic delay impact (e.g. "+25â€“45 mins"), avoid scheduling congested hotspots at peak queue times or suggest safer alternative attractions (e.g. BOH Tea Centre Habu / MARDI Tanah Rata / Time Tunnel when Kea Farm/Brinchang is disrupted), and advise safer real corridor switches (FT185 Simpang Pulai, FT102 Sungai Koyan, FT59 Tapah â€” NEVER fake bypasses).
   - Output clear structured advisories in "disruptionAdvisories" (or [] if all routes are clear).
4. Traveler Modes:
   - "with_car": Full spine scenic routing.
   - "no_car_walkable": Stay strictly in Tanah Rata walkable loop (Trails 4/10, MARDI, heritage cafes) or short Grab hops; no remote Kampung Raja/Tringkap legs.
   - "family_kids": Stroller-friendly farms, Sheep Sanctuary, Lavender Garden, Time Tunnel, easy parking stops.
   - "hiker": Prioritize early 07:00 AM summit trails (Mossy Forest, Irau, Brinchang, Jasar, Siku).
   - "halal_friendly": Prioritize 100% halal/Muslim-owned dining (Abang Strawberry, KHM Strawberries, Halal Steamboat, Malay/Mamak spots, easy Surau/Masjid access).
5. Golden Hills Night Market (Pasar Malam Brinchang) Rule (Asia/Kuala_Lumpur):
   - ONLY schedule Golden Hills Night Market on Friday or Saturday evenings (noting public/school holidays).
   - For Sunday-Thursday evenings, ALWAYS substitute curated alternatives (Tanah Rata/Brinchang steamboat dinner, Brinchang Square stroll, cozy glasshouse cafe).
6. Every outdoor stop MUST include an indoor "rainyDayAlternative" ({ title, township, coordinates: { lat, lng }, estimatedCost, openingHours, reason }).
7. Allowed townships ONLY: "Ringlet", "Bertam Valley", "Habu", "Tanah Rata", "Brinchang", "Kea Farm", "Tringkap", "Kuala Terla", "Kampung Raja", "Blue Valley".

Return ONLY valid raw JSON matching:
{
  "title": "Trip Title",
  "disruptionAdvisories": [
    {
      "corridor": "FT 59 / Central Spine",
      "incidentTitle": "Incident or congestion description",
      "severity": "critical | high | moderate",
      "delayEstimate": "+25â€“40 mins est. delay",
      "saferAlternativeRoute": "Real Cameron route adjustment",
      "saferAlternativeAttraction": "Optional safer stop suggestion",
      "advisoryText": "Clear 1-2 sentence travel advisory for drivers"
    }
  ],
  "days": [
    {
      "dayNumber": 1,
      "title": "Day 1 Theme",
      "date": "YYYY-MM-DD",
      "activities": [
        {
          "title": "Stop Name",
          "township": "Brinchang",
          "timeSlot": "07:30 AM",
          "coordinates": { "lat": 4.5245, "lng": 101.3818 },
          "elevation": "2,032 m",
          "estimatedCost": 30,
          "openingHours": "07:00 AM â€“ 04:00 PM",
          "isOutdoor": true,
          "isHighElevationTrail": true,
          "notes": "Why this slot works",
          "rainyDayAlternative": {
            "title": "Time Tunnel Museum",
            "township": "Brinchang",
            "coordinates": { "lat": 4.4946, "lng": 101.3911 },
            "estimatedCost": 8,
            "openingHours": "09:00 AM â€“ 06:00 PM",
            "reason": "100% sheltered indoor backup"
          }
        }
      ]
    }
  ]
}`;

    const prompt = `Build a ${numDays}-day Cameron Highlands itinerary:
- Start Date (Asia/Kuala_Lumpur): ${startDate}
- Entry Corridor: ${entryCorridor}
- Exit Corridor: ${exitCorridor}
- Planned Departure Time: ${departureTime}
- Traveler Mode: ${travelerMode}
- Open-Meteo Weather Summary: ${weatherSummary}
- Active Corridor Hazards: ${JSON.stringify(activeHazards)}
- Live Road Traffic Telemetry Alerts: ${JSON.stringify(liveTrafficAlerts)}
- Verified Local Directory Places (use exact names & coords where fitting): ${JSON.stringify(catalogPlaces)}`;

    const aiResult = await runCamGoAI({
      prompt,
      systemInstruction,
      jsonMode: true,
    });

    const parsed = JSON.parse(stripMarkdownCodeFences(aiResult.text || '{}'));
    if (!parsed || !Array.isArray(parsed.days) || parsed.days.length === 0) {
      return res.status(502).json({
        ok: false,
        error: 'AI returned an empty itinerary structure.',
      });
    }

    return res.status(200).json({
      ok: true,
      plan: parsed,
      provider: aiResult.provider,
      model: aiResult.model,
      fellBackFrom429: aiResult.fellBackFrom429,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/ai/generate-itinerary ERROR]', err);
    if (isRateLimitError(err)) {
      return res.status(429).json({
        ok: false,
        error: safePublicError('AI itinerary generator rate limited.'),
        code: 'RATE_LIMITED',
      });
    }
    return res.status(500).json({
      ok: false,
      error: safePublicError('Failed to generate itinerary.'),
    });
  }
}
