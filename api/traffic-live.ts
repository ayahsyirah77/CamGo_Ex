import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences, extractHttpStatus } from './_aiRouter.js';
import {
  applyApiSecurityHeaders,
  checkRateLimit,
  getClientIp,
  safePublicError,
} from './_security.js';

interface WaypointSpec {
  id: string;
  roadName: string;
  route: string;
  location: string;
  coords: [number, number];
  gatewayId?: 'ft185' | 'ft59' | 'ft102' | 'ft185-lojing';
  freeFlowFallbackKmh: number;
  defaultBypass: string;
}

const MONITORED_WAYPOINTS: WaypointSpec[] = [
  {
    id: 'alert-kea-farm-gridlock',
    roadName: 'FT 59 (Brinchang â€“ Kea Farm)',
    route: 'FT 59 Central Spine',
    location: 'Kea Farm Market & Nova Highland Approach',
    coords: [4.5028, 101.4072],
    freeFlowFallbackKmh: 38,
    defaultBypass: 'Visit Kea Farm before 9:30 AM or use Habu BOH / Tanah Rata stops during midday peak',
  },
  {
    id: 'alert-tapah-lata-iskandar',
    roadName: 'FT 59 (Tapah â€“ Ringlet)',
    route: 'FT 59 Tapah Corridor',
    location: 'FT59 Tapah â€“ Lata Iskandar â€“ Ringlet',
    coords: [4.331, 101.328],
    gatewayId: 'ft59',
    freeFlowFallbackKmh: 45,
    defaultBypass: 'Use FT185 Simpang Pulai or FT102 Sungai Koyan for wider multi-lane climb',
  },
  {
    id: 'alert-golden-hills-pasarmalam',
    roadName: 'Jalan Sungai Ruil / Golden Hills',
    route: 'FT 59 Tanah Rata â€“ Brinchang',
    location: 'Golden Hills Pasar Malam & Brinchang Curve',
    coords: [4.4815, 101.3855],
    freeFlowFallbackKmh: 40,
    defaultBypass: 'Park near Tanah Rata town and walk/take local shuttle before 4:30 PM',
  },
  {
    id: 'alert-simpang-pulai-pos-slim',
    roadName: 'FT 185 (Simpang Pulai â€“ Pos Slim)',
    route: 'FT 185 Simpang Pulai Corridor',
    location: 'FT185 Simpang Pulai â€“ Pos Slim Pass',
    coords: [4.56, 101.22],
    gatewayId: 'ft185',
    freeFlowFallbackKmh: 58,
    defaultBypass: 'Stay in left lane on steep climbs behind agricultural trucks; FT102 available for south/east trips',
  },
  {
    id: 'alert-sg-koyan-csr',
    roadName: 'FT 102 (Sungai Koyan â€“ Ringlet)',
    route: 'FT 102 Sungai Koyan Corridor',
    location: 'FT102 Sungai Koyan â€“ Ringlet (CSR Entry)',
    coords: [4.351, 101.528],
    gatewayId: 'ft102',
    freeFlowFallbackKmh: 75,
    defaultBypass: 'FT185 Simpang Pulai for northern NSE routing',
  },
  {
    id: 'alert-tanah-rata-roundabout',
    roadName: 'FT 59 (Tanah Rata Town Center)',
    route: 'FT 59 Tanah Rata',
    location: 'Tanah Rata Town Center & Terminal Roundabout',
    coords: [4.4715, 101.3805],
    freeFlowFallbackKmh: 35,
    defaultBypass: 'Park at MDCH public bays away from Main Road frontage during lunch rush',
  },
  {
    id: 'alert-blue-valley-merge',
    roadName: 'FT 185 (Blue Valley â€“ Lojing)',
    route: 'FT 185 Lojing Corridor',
    location: 'Blue Valley Junction & FT185 Lojing Sec 84.15',
    coords: [4.6215, 101.4882],
    gatewayId: 'ft185-lojing',
    freeFlowFallbackKmh: 55,
    defaultBypass: 'Use FT102 Sungai Koyan â€“ Ringlet if East Coast slope diversions delay Lojing',
  },
];

interface CoreCorridorSpec {
  id: 'ringlet-tanah-rata' | 'brinchang-kea-farm' | 'simpang-pulai' | 'tapah-ringlet';
  name: string;
  shortTitle: string;
  corridorKey: 'central' | 'simpang-pulai' | 'tapah';
  midpoint: [number, number];
  zoom: number;
  freeFlowFallbackKmh: number;
  matchingAlertId: string;
}

const CORE_CORRIDORS: CoreCorridorSpec[] = [
  {
    id: 'ringlet-tanah-rata',
    name: 'Ringlet â€“ Tanah Rata (FT59)',
    shortTitle: 'Ringlet â€“ Tanah Rata',
    corridorKey: 'central',
    midpoint: [4.4445, 101.3792],
    zoom: 13,
    freeFlowFallbackKmh: 45,
    matchingAlertId: 'alert-tanah-rata-roundabout',
  },
  {
    id: 'brinchang-kea-farm',
    name: 'Brinchang Town Center & Kea Farm (FT59)',
    shortTitle: 'Brinchang Town Center',
    corridorKey: 'central',
    midpoint: [4.5028, 101.4045],
    zoom: 14,
    freeFlowFallbackKmh: 38,
    matchingAlertId: 'alert-kea-farm-gridlock',
  },
  {
    id: 'simpang-pulai',
    name: 'Simpang Pulai Route (FT185)',
    shortTitle: 'Simpang Pulai (FT185)',
    corridorKey: 'simpang-pulai',
    midpoint: [4.5680, 101.3650],
    zoom: 12,
    freeFlowFallbackKmh: 58,
    matchingAlertId: 'alert-simpang-pulai-pos-slim',
  },
  {
    id: 'tapah-ringlet',
    name: 'Tapah â€“ Ringlet Route (FT59)',
    shortTitle: 'Tapah â€“ Ringlet (FT59)',
    corridorKey: 'tapah',
    midpoint: [4.3512, 101.3345],
    zoom: 12,
    freeFlowFallbackKmh: 45,
    matchingAlertId: 'alert-tapah-lata-iskandar',
  },
];

type CorridorCapsuleStatus = 'Smooth' | 'Moderate' | 'Heavy' | 'Blocked';

interface TomTomReading {
  waypointId: string;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  roadClosure: boolean;
  delayMinutes: number;
  status: 'smooth' | 'moderate' | 'heavy' | 'closed';
  capsuleStatus: CorridorCapsuleStatus;
  confidence: number;
  probeLabel: 'Live Probe' | 'Estimated (Low Probe)';
}

function getMalaysiaNowInfo() {
  const now = new Date();
  const formattedMyt = now.toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const timeShortMyt = now.toLocaleTimeString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return { iso: now.toISOString(), formattedMyt, timeShortMyt };
}

function toCapsuleStatus(status: string): CorridorCapsuleStatus {
  const s = String(status || '').toLowerCase();
  if (s === 'closed' || s === 'blocked' || s === 'gridlock') return 'Blocked';
  if (s === 'heavy' || s === 'congested') return 'Heavy';
  if (s === 'moderate') return 'Moderate';
  return 'Smooth';
}

async function fetchTomTomPointReading(
  id: string,
  coords: [number, number],
  freeFlowFallbackKmh: number,
  apiKey: string
): Promise<TomTomReading | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${coords[0]},${coords[1]}&unit=KMPH&key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) return null;

    const json: any = await resp.json();
    const seg = json?.flowSegmentData;
    if (!seg || typeof seg.currentSpeed !== 'number') return null;

    const rawConfidence = typeof seg.confidence === 'number' && Number.isFinite(seg.confidence)
      ? Math.max(0, Math.min(1, seg.confidence))
      : 0.35;
    const isLowProbe = rawConfidence < 0.5;
    const freeFlowSpeedKmh = Math.max(15, Math.round(seg.freeFlowSpeed || freeFlowFallbackKmh));
    const roadClosure = Boolean(seg.roadClosure);
    const currentSpeedKmh =
      seg.currentSpeed > 0 || roadClosure
        ? Math.max(0, Math.round(seg.currentSpeed))
        : Math.round(freeFlowSpeedKmh * 0.85);
    const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;

    const currentTt = Number(seg.currentTravelTime || 0);
    const freeTt = Number(seg.freeFlowTravelTime || 0);
    let delayMinutes = currentTt > freeTt && currentTt > 0
      ? Math.max(1, Math.round((currentTt - freeTt) / 60))
      : 0;
    if (delayMinutes === 0 && ratio < 0.75) {
      delayMinutes = Math.round((1 - ratio) * 28);
    }

    let status: TomTomReading['status'] = 'smooth';
    if (roadClosure || currentSpeedKmh <= 5) {
      status = 'closed';
    } else if (ratio < 0.55 || currentSpeedKmh <= 15) {
      status = 'heavy';
    } else if (ratio < 0.8 || delayMinutes >= 8) {
      status = 'moderate';
    }

    return {
      waypointId: id,
      currentSpeedKmh,
      freeFlowSpeedKmh,
      roadClosure,
      delayMinutes: roadClosure ? Math.max(45, delayMinutes) : delayMinutes,
      status,
      capsuleStatus: toCapsuleStatus(status),
      confidence: Number(rawConfidence.toFixed(2)),
      probeLabel: isLowProbe ? 'Estimated (Low Probe)' : 'Live Probe',
    };
  } catch {
    return null;
  }
}

async function fetchTomTomFlowForWaypoints(apiKey: string): Promise<Map<string, TomTomReading>> {
  const results = new Map<string, TomTomReading>();
  if (!apiKey) return results;

  const targets: Array<{ id: string; coords: [number, number]; freeFlowFallbackKmh: number }> = [
    ...MONITORED_WAYPOINTS.map((wp) => ({
      id: wp.id,
      coords: wp.coords,
      freeFlowFallbackKmh: wp.freeFlowFallbackKmh,
    })),
    ...CORE_CORRIDORS.map((c) => ({
      id: `corridor:${c.id}`,
      coords: c.midpoint,
      freeFlowFallbackKmh: c.freeFlowFallbackKmh,
    })),
  ];

  await Promise.allSettled(
    targets.map(async (t) => {
      const reading = await fetchTomTomPointReading(t.id, t.coords, t.freeFlowFallbackKmh, apiKey);
      if (reading) {
        results.set(t.id, reading);
      }
    })
  );

  return results;
}

async function fetchLiveTrafficHeadlines(): Promise<Array<{ title: string; link: string; pubDate: string; source: string }>> {
  const queries = [
    '"Cameron Highlands" (trafik OR sesak OR kemalangan OR "tanah runtuh" OR "jalan ditutup" OR Lojing OR Tapah OR "Simpang Pulai") when:3d',
    '"Kea Farm" OR Brinchang OR "Tanah Rata" OR "Sungai Koyan" trafik Cameron Highlands when:3d',
  ];
  const collected: Array<{ title: string; link: string; pubDate: string; source: string }> = [];
  const seen = new Set<string>();

  await Promise.allSettled(
    queries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ms&gl=MY&ceid=MY:ms`;
        const resp = await fetch(rssUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'CamGo-TrafficTelemetry/1.0' },
        });
        clearTimeout(timer);
        if (!resp.ok) return;
        const xml = await resp.text();
        const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];
        for (const itemXml of itemMatches.slice(0, 6)) {
          const title = (itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i)?.[1] || '').trim();
          const link = (itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').trim();
          const pubDate = (itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '').trim();
          const source = (itemXml.match(/<source[^>]*>([\s\S]*?)<\/source>/i)?.[1] || 'Google News MY').trim();
          const cleanTitle = title.replace(/<[^>]+>/g, '').trim();
          if (cleanTitle && !seen.has(cleanTitle)) {
            seen.add(cleanTitle);
            collected.push({ title: cleanTitle, link, pubDate, source });
          }
        }
      } catch {
        // non-fatal RSS timeout
      }
    })
  );

  return collected.slice(0, 8);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-tomtom-key'
  );
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const rl = checkRateLimit(`traffic-live:${getClientIp(req)}`, 25, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({ ok: false, error: 'Too many live traffic requests. Please try again shortly.' });
  }

  const nowInfo = getMalaysiaNowInfo();
  const headerKey = typeof req.headers['x-tomtom-key'] === 'string' ? req.headers['x-tomtom-key'].trim() : '';
  const bodyKey = typeof req.body?.tomtomKey === 'string' ? req.body.tomtomKey.trim() : '';
  const candidateKey =
    headerKey ||
    bodyKey ||
    (process.env.TOMTOM_API_KEY || process.env.VITE_TOMTOM_API_KEY || '').trim();
  const tomtomKey = /^[a-zA-Z0-9_\-]{10,128}$/.test(candidateKey) ? candidateKey : '';

  let tomtomReadings = new Map<string, TomTomReading>();
  let liveHeadlines: Array<{ title: string; link: string; pubDate: string; source: string }> = [];

  try {
    const [tRes, hRes] = await Promise.allSettled([
      fetchTomTomFlowForWaypoints(tomtomKey),
      fetchLiveTrafficHeadlines(),
    ]);
    if (tRes.status === 'fulfilled') tomtomReadings = tRes.value;
    if (hRes.status === 'fulfilled') liveHeadlines = hRes.value;
  } catch {
    // non-fatal
  }

  const tomtomSummaryLines = MONITORED_WAYPOINTS.map((wp) => {
    const r = tomtomReadings.get(wp.id);
    if (!r) return `- ${wp.id} (${wp.location}): No TomTom sensor key`;
    return `- ${wp.id} (${wp.location}): ${r.currentSpeedKmh} km/h (free-flow ${r.freeFlowSpeedKmh} km/h), delay +${r.delayMinutes}m, status=${r.status}, closure=${r.roadClosure}`;
  }).join('\n');

  const headlinesSummary = liveHeadlines.length > 0
    ? liveHeadlines.map((h) => `- [${h.pubDate || 'recent'} Â· ${h.source}] ${h.title}`).join('\n')
    : '- No recent Google News RSS traffic incident headlines in last 72h';

  const prompt = `Current Malaysia Time (MYT): ${nowInfo.formattedMyt} (${nowInfo.iso}).
Provide a REAL, current road telemetry and traffic status snapshot for all 7 monitored Cameron Highlands road corridors & spine junctions:
${MONITORED_WAYPOINTS.map((w) => `* ${w.id} -> ${w.roadName} @ ${w.location}`).join('\n')}

Live sensor context (if TomTom key active):
${tomtomSummaryLines}

Live recent regional news RSS hits (last 72h):
${headlinesSummary}

Use Google Search grounding to check CURRENT real road conditions today in Malaysia time (${nowInfo.formattedMyt}) for:
1. FT59 Tapah â€“ Ringlet â€“ Tanah Rata â€“ Brinchang â€“ Kea Farm (weekend/holiday congestion, landslides, roadworks, single-lane closures)
2. FT185 Simpang Pulai â€“ Pos Slim â€“ Kampung Raja
3. FT185 Lojing â€“ Gua Musang (including JKR Kelantan diversion notices such as Sec 84.15 if active)
4. FT102 Sungai Koyan â€“ Ringlet (Central Spine Road)

Return ONLY valid raw JSON matching this structure:
{
  "alerts": [
    {
      "id": "alert-kea-farm-gridlock",
      "roadName": "FT 59 (Brinchang â€“ Kea Farm)",
      "route": "FT 59 Central Spine",
      "location": "Kea Farm Market & Nova Highland Approach",
      "status": "smooth | moderate | heavy | closed",
      "delayMinutes": 0,
      "speedKmh": 32,
      "message": "Clear, concise real traffic/road status summary referencing actual current day/time/news/sensor telemetry",
      "alternativeRoute": "Practical real Cameron bypass or timing advice (NEVER invent fake estate shortcuts)",
      "reportedTime": "Updated ${nowInfo.timeShortMyt} MYT",
      "source": "AI Search Grounding / Live Telemetry"
    }
  ],
  "gatewayUpdates": {
    "ft185": { "delayMins": 0, "status": "smooth | moderate | heavy", "ascentSpeed": "~45 km/h", "roadConditionEn": "Wide Highway â€¢ Clear", "roadConditionBm": "Lebuhraya Luas â€¢ Lancar" },
    "ft59": { "delayMins": 15, "status": "smooth | moderate | heavy", "ascentSpeed": "~22 km/h", "roadConditionEn": "Slow Winding / Active Watch", "roadConditionBm": "Selekoh Perlahan / Pantauan" },
    "ft102": { "delayMins": 0, "status": "smooth | moderate | heavy", "ascentSpeed": "~75-88 km/h", "roadConditionEn": "Clear CSR Highway", "roadConditionBm": "Lebuhraya CSR Lancar" },
    "ft185-lojing": { "delayMins": 15, "status": "smooth | moderate | heavy", "ascentSpeed": "~45-60 km/h", "roadConditionEn": "Check JKR Diversion Notice", "roadConditionBm": "Semak Lencongan JKR" }
  }
}`;

  try {
    const aiRes = await runCamGoAI({
      prompt,
      systemInstruction:
        'You are the CamGo live highland road telemetry engine. Always ground responses in current live Malaysian road conditions, JKR/LLM advisories, day-of-week/hour traffic patterns in MYT, and any live TomTom sensors provided. Never fabricate closed roads when routes are open. Return valid JSON only.',
      tools: [{ googleSearch: {} }],
      thinkingLevel: 'low',
      timeoutMs: 14000,
    });

    const cleanedAiText = stripMarkdownCodeFences(aiRes.text);
    const firstBrace = cleanedAiText.indexOf('{');
    const lastBrace = cleanedAiText.lastIndexOf('}');
    const jsonSlice =
      firstBrace !== -1 && lastBrace > firstBrace
        ? cleanedAiText.slice(firstBrace, lastBrace + 1)
        : cleanedAiText;
    const parsed: any = JSON.parse(jsonSlice);
    const rawAlerts: any[] = Array.isArray(parsed?.alerts) ? parsed.alerts : [];
    const byId = new Map<string, any>();
    for (const item of rawAlerts) {
      if (item?.id) byId.set(String(item.id), item);
    }

    const alerts = MONITORED_WAYPOINTS.map((wp) => {
      const aiItem = byId.get(wp.id) || {};
      const tt = tomtomReadings.get(wp.id);

      const resolvedStatus = tt
        ? tt.status
        : (['smooth', 'moderate', 'heavy', 'congested', 'closed'].includes(aiItem.status)
            ? aiItem.status
            : 'smooth');
      const resolvedDelay = tt
        ? tt.delayMinutes
        : Math.max(0, Math.min(180, Number(aiItem.delayMinutes) || 0));
      const resolvedSpeed = tt
        ? tt.currentSpeedKmh
        : (Number.isFinite(Number(aiItem.speedKmh)) && Number(aiItem.speedKmh) > 0
            ? Math.round(Number(aiItem.speedKmh))
            : undefined);

      return {
        id: wp.id,
        roadName: String(aiItem.roadName || wp.roadName),
        route: String(aiItem.route || wp.route),
        location: String(aiItem.location || wp.location),
        status: resolvedStatus,
        delayMinutes: resolvedDelay,
        speedKmh: resolvedSpeed,
        message: tt
          ? `TomTom Live: ${tt.currentSpeedKmh} km/h (free-flow ${tt.freeFlowSpeedKmh} km/h). ${String(aiItem.message || '').trim()}`.trim()
          : String(aiItem.message || `${wp.location} checked at ${nowInfo.timeShortMyt} MYT.`).trim(),
        alternativeRoute: String(aiItem.alternativeRoute || wp.defaultBypass),
        reportedTime: tt
          ? `TomTom â€¢ ${nowInfo.timeShortMyt} MYT`
          : String(aiItem.reportedTime || `${nowInfo.timeShortMyt} MYT`),
        updatedAt: nowInfo.iso,
        source: tt ? 'TomTom Live + Grounded AI' : `Live Sync (${aiRes.model})`,
        coordinates: wp.coords,
      };
    });

    const buildCoreCorridorCapsules = (resolvedAlerts: any[]) => {
      const alertById = new Map<string, any>();
      resolvedAlerts.forEach((a) => {
        if (a?.id) alertById.set(String(a.id), a);
      });

      return CORE_CORRIDORS.map((corridor) => {
        const tt = tomtomReadings.get(`corridor:${corridor.id}`);
        const matchingAlert = alertById.get(corridor.matchingAlertId);
        const currentSpeed = tt
          ? tt.currentSpeedKmh
          : Number.isFinite(Number(matchingAlert?.speedKmh)) && Number(matchingAlert.speedKmh) > 0
            ? Math.round(Number(matchingAlert.speedKmh))
            : corridor.freeFlowFallbackKmh;
        const freeFlowSpeed = tt ? tt.freeFlowSpeedKmh : corridor.freeFlowFallbackKmh;
        const delayMinutes = tt
          ? tt.delayMinutes
          : Math.max(0, Number(matchingAlert?.delayMinutes || 0));
        const status: CorridorCapsuleStatus = tt
          ? tt.capsuleStatus
          : toCapsuleStatus(matchingAlert?.status || 'smooth');
        const confidence = tt ? tt.confidence : 0.4;
        const probeLabel: 'Live Probe' | 'Estimated (Low Probe)' =
          tt && tt.confidence >= 0.5 ? 'Live Probe' : 'Estimated (Low Probe)';

        return {
          id: corridor.id,
          name: corridor.name,
          shortTitle: corridor.shortTitle,
          corridorKey: corridor.corridorKey,
          midpoint: corridor.midpoint,
          zoom: corridor.zoom,
          status,
          currentSpeed,
          freeFlowSpeed,
          delayMinutes,
          confidence,
          probeLabel,
          summary: String(
            matchingAlert?.message ||
              `${corridor.name} operating at ${currentSpeed} km/h (${probeLabel}).`
          ),
        };
      });
    };

    const corridorCapsules = buildCoreCorridorCapsules(alerts);

    const groundingChunks: any[] = aiRes.groundingMetadata?.groundingChunks || [];
    const groundingSources = groundingChunks
      .filter((c) => c?.web?.uri)
      .map((c) => ({
        title: String(c.web.title || 'Road Advisory Source'),
        url: String(c.web.uri),
      }))
      .slice(0, 6);

    const rssSources = liveHeadlines
      .filter((h) => h.link)
      .slice(0, 3)
      .map((h) => ({ title: `${h.source}: ${h.title}`.slice(0, 80), url: h.link }));

    const mergedSources = [...groundingSources, ...rssSources].slice(0, 6);

    const gatewayUpdates = { ...(parsed?.gatewayUpdates || {}) };
    MONITORED_WAYPOINTS.forEach((wp) => {
      if (!wp.gatewayId) return;
      const tt = tomtomReadings.get(wp.id);
      if (tt) {
        gatewayUpdates[wp.gatewayId] = {
          ...(gatewayUpdates[wp.gatewayId] || {}),
          delayMins: tt.delayMinutes,
          status: tt.status === 'closed' ? 'heavy' : tt.status,
          ascentSpeed: `${tt.currentSpeedKmh} km/h`,
        };
      }
    });

    return res.status(200).json({
      ok: true,
      alerts,
      corridorCapsules,
      gatewayUpdates,
      groundingSources: mergedSources,
      source: tomtomReadings.size > 0 ? 'tomtom+ai_grounding' : 'ai_grounding',
      model: aiRes.model,
      tomtomActive: tomtomReadings.size > 0,
      syncedAt: nowInfo.iso,
      syncedMytTime: nowInfo.timeShortMyt,
    });
  } catch {
    const alerts = MONITORED_WAYPOINTS.map((wp) => {
      const tt = tomtomReadings.get(wp.id);
      const matchingNews = liveHeadlines.find((h) => {
        const text = h.title.toLowerCase();
        return (
          (wp.id.includes('tapah') && (text.includes('tapah') || text.includes('ft59') || text.includes('iskandar'))) ||
          (wp.id.includes('simpang') && (text.includes('simpang pulai') || text.includes('ft185') || text.includes('pos slim'))) ||
          (wp.id.includes('lojing') || wp.id.includes('blue') ? text.includes('lojing') || text.includes('gua musang') : false) ||
          (wp.id.includes('koyan') && text.includes('koyan')) ||
          (wp.id.includes('kea') && (text.includes('kea farm') || text.includes('brinchang'))) ||
          (wp.id.includes('tanah') && text.includes('tanah rata'))
        );
      });

      return {
        id: wp.id,
        roadName: wp.roadName,
        route: wp.route,
        location: wp.location,
        status: tt ? tt.status : matchingNews ? 'moderate' : 'smooth',
        delayMinutes: tt ? tt.delayMinutes : matchingNews ? 12 : 0,
        speedKmh: tt?.currentSpeedKmh || wp.freeFlowFallbackKmh,
        message: tt
          ? `TomTom Live speed ${tt.currentSpeedKmh} km/h (free-flow ${tt.freeFlowSpeedKmh} km/h) Â· ${tt.probeLabel}.`
          : matchingNews
            ? `Recent report (${matchingNews.source}): ${matchingNews.title}`
            : `${wp.location} traffic operating at normal highland baseline flow at ${nowInfo.timeShortMyt} MYT.`,
        alternativeRoute: wp.defaultBypass,
        reportedTime: tt ? `TomTom â€¢ ${nowInfo.timeShortMyt} MYT` : `Baseline â€¢ ${nowInfo.timeShortMyt} MYT`,
        updatedAt: nowInfo.iso,
        source: tt ? 'TomTom Live' : 'CamGo Baseline',
        coordinates: wp.coords,
      };
    });

    const fallbackAlertById = new Map<string, any>();
    alerts.forEach((a) => fallbackAlertById.set(a.id, a));

    const corridorCapsules = CORE_CORRIDORS.map((corridor) => {
      const tt = tomtomReadings.get(`corridor:${corridor.id}`);
      const matchingAlert = fallbackAlertById.get(corridor.matchingAlertId);
      const currentSpeed = tt
        ? tt.currentSpeedKmh
        : Number(matchingAlert?.speedKmh || corridor.freeFlowFallbackKmh);
      const freeFlowSpeed = tt ? tt.freeFlowSpeedKmh : corridor.freeFlowFallbackKmh;
      const delayMinutes = tt ? tt.delayMinutes : Number(matchingAlert?.delayMinutes || 0);
      const status: CorridorCapsuleStatus = tt
        ? tt.capsuleStatus
        : toCapsuleStatus(matchingAlert?.status || 'smooth');
      const confidence = tt ? tt.confidence : 0.38;
      const probeLabel: 'Live Probe' | 'Estimated (Low Probe)' =
        tt && tt.confidence >= 0.5 ? 'Live Probe' : 'Estimated (Low Probe)';

      return {
        id: corridor.id,
        name: corridor.name,
        shortTitle: corridor.shortTitle,
        corridorKey: corridor.corridorKey,
        midpoint: corridor.midpoint,
        zoom: corridor.zoom,
        status,
        currentSpeed,
        freeFlowSpeed,
        delayMinutes,
        confidence,
        probeLabel,
        summary: String(
          matchingAlert?.message ||
            `${corridor.name} operating at ${currentSpeed} km/h (${probeLabel}).`
        ),
      };
    });

    return res.status(200).json({
      ok: true,
      alerts,
      corridorCapsules,
      gatewayUpdates: {
        ft185: { delayMins: 0, status: 'smooth', ascentSpeed: '~55 km/h', roadConditionEn: 'Wide Highway â€¢ Clear', roadConditionBm: 'Lebuhraya Luas â€¢ Lancar' },
        ft59: { delayMins: 10, status: 'smooth', ascentSpeed: '~35 km/h', roadConditionEn: 'Normal Flow / Peak Watch', roadConditionBm: 'Aliran Biasa / Pantauan' },
        ft102: { delayMins: 0, status: 'smooth', ascentSpeed: '~75 km/h', roadConditionEn: 'Clear CSR Highway', roadConditionBm: 'Lebuhraya CSR Lancar' },
        'ft185-lojing': { delayMins: 10, status: 'smooth', ascentSpeed: '~50 km/h', roadConditionEn: 'Normal Flow', roadConditionBm: 'Aliran Biasa' },
      },
      groundingSources: liveHeadlines.slice(0, 4).map((h) => ({ title: `${h.source}: ${h.title}`.slice(0, 80), url: h.link })),
      source: tomtomReadings.size > 0 ? 'tomtom_fallback' : 'baseline_fallback',
      model: 'highland-baseline-safe',
      tomtomActive: tomtomReadings.size > 0,
      syncedAt: nowInfo.iso,
      syncedMytTime: nowInfo.timeShortMyt,
    });
  }
}
