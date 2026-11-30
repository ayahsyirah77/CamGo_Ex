import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences, isRateLimitError } from '../aiRouter';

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
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
  }

  try {
    const body = parseJsonBody(req);
    const startDate = String(body.startDate || '').trim() || new Date().toISOString().slice(0, 10);
    const numDays = Math.max(1, Math.min(4, Number(body.numDays) || 2));
    const entryCorridor = String(body.entryCorridor || 'FT185_SIMPANG_PULAI');
    const exitCorridor = String(body.exitCorridor || 'FT59_TAPAH');
    const departureTime = String(body.departureTime || '10:30 AM');
    const travelerMode = String(body.travelerMode || 'with_car');
    const weatherSummary = String(body.weatherSummary || 'Cool mornings, possible afternoon showers');
    const activeHazards = Array.isArray(body.activeHazards) ? body.activeHazards.slice(0, 6) : [];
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
3. Traveler Modes:
   - "with_car": Full spine scenic routing.
   - "no_car_walkable": Stay strictly in Tanah Rata walkable loop (Trails 4/10, MARDI, heritage cafes) or short Grab hops; no remote Kampung Raja/Tringkap legs.
   - "family_kids": Stroller-friendly farms, Sheep Sanctuary, Lavender Garden, Time Tunnel, easy parking stops.
   - "hiker": Prioritize early 07:00 AM summit trails (Mossy Forest, Irau, Brinchang, Jasar, Siku).
   - "halal_friendly": Prioritize 100% halal/Muslim-owned dining (Abang Strawberry, KHM Strawberries, Halal Steamboat, Malay/Mamak spots, easy Surau/Masjid access).
4. Golden Hills Night Market (Pasar Malam Brinchang) Rule (Asia/Kuala_Lumpur):
   - ONLY schedule Golden Hills Night Market on Friday or Saturday evenings (noting public/school holidays).
   - For Sunday-Thursday evenings, ALWAYS substitute curated alternatives (Tanah Rata/Brinchang steamboat dinner, Brinchang Square stroll, cozy glasshouse cafe).
5. Every outdoor stop MUST include an indoor "rainyDayAlternative" ({ title, township, coordinates: { lat, lng }, estimatedCost, openingHours, reason }).
6. Allowed townships ONLY: "Ringlet", "Bertam Valley", "Habu", "Tanah Rata", "Brinchang", "Kea Farm", "Tringkap", "Kuala Terla", "Kampung Raja", "Blue Valley".

Return ONLY valid raw JSON matching:
{
  "title": "Trip Title",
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
          "openingHours": "07:00 AM – 04:00 PM",
          "isOutdoor": true,
          "isHighElevationTrail": true,
          "notes": "Why this slot works",
          "rainyDayAlternative": {
            "title": "Time Tunnel Museum",
            "township": "Brinchang",
            "coordinates": { "lat": 4.4946, "lng": 101.3911 },
            "estimatedCost": 8,
            "openingHours": "09:00 AM – 06:00 PM",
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
        error: err?.message || 'AI itinerary generator rate limited.',
        code: 'RATE_LIMITED',
      });
    }
    return res.status(500).json({
      ok: false,
      error: err?.message || 'Failed to generate itinerary.',
    });
  }
}
