import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, stripMarkdownCodeFences } from './aiRouter.js';

export interface ParsedRssHazardItem {
  id: string;
  title: string;
  link: string;
  pubDate: string;
  source: string;
  lang: 'ms' | 'en';
}

export interface UnifiedHazardRecord {
  id: string;
  routeCode: 'FT185' | 'FT59' | 'FT102';
  corridor:
    | 'FT185_SIMPANG_PULAI'
    | 'FT185_GUA_MUSANG_LOJING'
    | 'FT59_TAPAH'
    | 'FT102_SUNGAI_KOYAN';
  type: 'landslide' | 'accident' | 'road_closure' | 'flood_or_fallen_tree';
  severity: 'critical' | 'moderate' | 'advisory';
  status: string;
  title: string;
  titleEn: string;
  titleMs: string;
  summary: string;
  summaryEn: string;
  summaryMs: string;
  landmark: string;
  laneStatus: string;
  passableStatus: string;
  alternativeRoute: string;
  lat: number;
  lng: number;
  sourceName: string;
  sourceUrl: string;
  reportedAt: string;
  extractionMethod: 'web_search_grounding' | 'google_news_rss_fallback';
}

const HAZARD_SEARCH_PROMPT = `Search official JKR Perak, JKR Pahang, JKR Kelantan (Gua Musang), JKR Cameron Highlands, PDRM announcements and major Malaysian news (Bernama, Berita Harian, NST, The Star, Astro Awani, Harian Metro, Sinar Harian) for active road hazards in the LAST 72 HOURS along ALL FIVE Cameron Highlands access corridors—starting from every gateway town up to Cameron Highlands (within ~90 km):
1. FT102_SUNGAI_KOYAN (Sg. Koyan / Sungai Koyan – Pos Betau – Ringlet – Cameron Highlands)
2. FT185_SIMPANG_PULAI (Simpang Pulai – Pos Slim – Blue Valley – Kampung Raja – Cameron Highlands)
3. FT185_GUA_MUSANG_LOJING (Gua Musang – Lojing – Pos Blau – Kampung Raja – Cameron Highlands)
4. FT59_TAPAH (Tapah – Lata Iskandar – Ringlet – Tanah Rata – Brinchang, Cameron Highlands)

Rules:
- Include only verified active landslides (tanah runtuh), road/lane closures (jalan tutup / lencongan), accidents (kemalangan), slope repairs, or flood / fallen tree obstructions from the last 72 hours anywhere between Sg. Koyan, Simpang Pulai, Lojing, Gua Musang, or Tapah up to Cameron Highlands.
- CRITICAL: Check for debunked or viral fake/old videos (if JKR issued a denial statement that a viral landslide video is old or false, exclude it or set "status": "resolved").
- Extract exact section markers (Seksyen / KM), landmark names (e.g., Yayasan Albarakah, Pos Blau, Pos Betau, Lata Iskandar, Blue Valley, Kampung Raja, Ringlet), lane status ("full_closure", "single_lane_contraflow", "diversion_active", or "minor_delay"), and approximate latitude/longitude along FT185/FT59/FT102.

Return ONLY a raw JSON array where each item matches:
[
  {
    "id": "ft185-sec84-15-landslide",
    "routeCode": "FT185",
    "corridor": "FT185_GUA_MUSANG_LOJING",
    "type": "landslide",
    "severity": "critical",
    "status": "active",
    "title": "Landslide at FT185 Lojing-Gua Musang Sec 84.15",
    "titleEn": "Landslide at FT185 Lojing-Gua Musang Sec 84.15",
    "titleMs": "Tanah Runtuh di FT185 Lojing-Gua Musang Seksyen 84.15",
    "summary": "1-2 sentence English summary including section, landmark and vehicle advisory.",
    "summaryEn": "1-2 sentence English summary including section, landmark and vehicle advisory.",
    "summaryMs": "1-2 ayat ringkasan Bahasa Melayu termasuk seksyen, mercu tanda dan nasihat laluan.",
    "landmark": "FT185 Seksyen 84.15 (Near Yayasan Albarakah)",
    "laneStatus": "diversion_active",
    "passableStatus": "1 lane open / diversion active",
    "alternativeRoute": "Use FT102 Sungai Koyan - Ringlet if heading from Kelantan",
    "lat": 4.6185,
    "lng": 101.4820,
    "sourceName": "JKR Kelantan / Bernama",
    "sourceUrl": "https://...",
    "reportedAt": "ISO-8601 timestamp"
  }
]
Allowed "routeCode": "FT185" | "FT59" | "FT102".
Allowed "corridor": "FT185_SIMPANG_PULAI" | "FT185_GUA_MUSANG_LOJING" | "FT59_TAPAH" | "FT102_SUNGAI_KOYAN".
Allowed "type": "landslide" | "accident" | "road_closure" | "flood_or_fallen_tree".
Allowed "severity": "critical" | "moderate" | "advisory".
If there are zero verified incidents in the past 72 hours, return [].`;

const GOOGLE_NEWS_RSS_SOURCES = [
  {
    lang: 'ms' as const,
    url: 'https://news.google.com/rss/search?q=(tanah+runtuh+OR+kemalangan+OR+jalan+tutup+OR+lencongan+OR+pokok+tumbang)+(Sungai+Koyan+OR+Simpang+Pulai+OR+Lojing+OR+Gua+Musang+OR+Tapah+OR+Cameron+Highlands)&hl=ms&gl=MY&ceid=MY:ms',
  },
  {
    lang: 'en' as const,
    url: 'https://news.google.com/rss/search?q=(landslide+OR+accident+OR+road+closure+OR+fallen+tree)+(Sungai+Koyan+OR+Simpang+Pulai+OR+Lojing+OR+Gua+Musang+OR+Tapah+OR+Cameron+Highlands)&hl=en-MY&gl=MY&ceid=MY:en',
  },
];

const DEBUNKED_KEYWORDS = [
  'video lama',
  'berita palsu',
  'tidak benar',
  'nafi',
  'menafikan',
  'fitnah',
  'tular lama',
  'old video',
  'fake news',
  'hoax',
  'debunked',
  'false claim',
  'recycled video',
];

const LOOKBACK_WINDOW_MS = 72 * 60 * 60 * 1000;

const CORRIDOR_DEFAULTS: Record<
  UnifiedHazardRecord['corridor'],
  { routeCode: 'FT185' | 'FT59' | 'FT102'; label: string; lat: number; lng: number; altEn: string }
> = {
  FT185_GUA_MUSANG_LOJING: {
    routeCode: 'FT185',
    label: 'FT185 Gua Musang – Lojing – Cameron Highlands',
    lat: 4.6185,
    lng: 101.482,
    altEn: 'Use FT102 Sungai Koyan – Ringlet if heading from Kelantan / East Coast, or FT59 Tapah from the south.',
  },
  FT185_SIMPANG_PULAI: {
    routeCode: 'FT185',
    label: 'FT185 Simpang Pulai – Cameron Highlands',
    lat: 4.558,
    lng: 101.345,
    altEn: 'Use FT59 Tapah – Ringlet from PLUS Highway (note narrow bends) or FT102 Sungai Koyan.',
  },
  FT59_TAPAH: {
    routeCode: 'FT59',
    label: 'FT59 Tapah – Ringlet – Cameron Highlands',
    lat: 4.365,
    lng: 101.332,
    altEn: 'Use FT185 Simpang Pulai – Cameron Highlands from PLUS Exit 137 for wider dual-lane access.',
  },
  FT102_SUNGAI_KOYAN: {
    routeCode: 'FT102',
    label: 'FT102 Sungai Koyan – Ringlet',
    lat: 4.289,
    lng: 101.592,
    altEn: 'Use FT185 Lojing – Gua Musang or FT59 Tapah – Ringlet depending on your origin.',
  },
};

function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed url
  }
  return '';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function hashSlug(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function extractJsonArray(rawText: string): any[] {
  const cleaned = stripMarkdownCodeFences(rawText || '');
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end <= start) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function inferCorridorAndGeo(
  rawCorridor: unknown,
  text: string
): {
  corridor: UnifiedHazardRecord['corridor'];
  routeCode: 'FT185' | 'FT59' | 'FT102';
  landmark: string;
  lat: number;
  lng: number;
} {
  const upper = String(rawCorridor || '').toUpperCase().trim();
  const lower = text.toLowerCase();

  let corridor: UnifiedHazardRecord['corridor'] | null = null;
  if (upper === 'FT185_GUA_MUSANG_LOJING' || upper === 'FT185_LOJING') corridor = 'FT185_GUA_MUSANG_LOJING';
  else if (upper === 'FT185_SIMPANG_PULAI') corridor = 'FT185_SIMPANG_PULAI';
  else if (upper === 'FT59_TAPAH' || upper === 'INTERIOR') corridor = 'FT59_TAPAH';
  else if (upper === 'FT102_SUNGAI_KOYAN' || upper === 'FT102_SG_KOYAN') corridor = 'FT102_SUNGAI_KOYAN';

  if (lower.includes('84.15') || lower.includes('seksyen 84') || lower.includes('yayasan albarakah') || lower.includes('albarakah')) {
    return {
      corridor: 'FT185_GUA_MUSANG_LOJING',
      routeCode: 'FT185',
      landmark: 'FT185 Seksyen 84.15 (Near Yayasan Albarakah)',
      lat: 4.6185,
      lng: 101.482,
    };
  }
  if (lower.includes('pos blau') || lower.includes('blau')) {
    return {
      corridor: 'FT185_GUA_MUSANG_LOJING',
      routeCode: 'FT185',
      landmark: 'FT185 Pos Blau, Lojing',
      lat: 4.649,
      lng: 101.518,
    };
  }
  if (lower.includes('lojing') || lower.includes('gua musang')) {
    return {
      corridor: 'FT185_GUA_MUSANG_LOJING',
      routeCode: 'FT185',
      landmark: 'FT185 Lojing – Gua Musang Corridor',
      lat: 4.636,
      lng: 101.464,
    };
  }
  if (lower.includes('blue valley') || lower.includes('kampung raja') || lower.includes('kg raja')) {
    return {
      corridor: 'FT185_SIMPANG_PULAI',
      routeCode: 'FT185',
      landmark: 'FT185 Blue Valley / Kampung Raja',
      lat: 4.576,
      lng: 101.416,
    };
  }
  if (lower.includes('simpang pulai') || lower.includes('pos slim') || lower.includes('pos terisu')) {
    return {
      corridor: 'FT185_SIMPANG_PULAI',
      routeCode: 'FT185',
      landmark: 'FT185 Simpang Pulai – Cameron Highlands',
      lat: 4.558,
      lng: 101.345,
    };
  }
  if (
    lower.includes('sungai koyan') ||
    lower.includes('sg koyan') ||
    lower.includes('sg. koyan') ||
    lower.includes('ft102') ||
    lower.includes('betau')
  ) {
    return {
      corridor: 'FT102_SUNGAI_KOYAN',
      routeCode: 'FT102',
      landmark: 'FT102 Sungai Koyan – Ringlet Corridor',
      lat: 4.289,
      lng: 101.592,
    };
  }
  if (lower.includes('tapah') || lower.includes('ft59') || lower.includes('ft059') || lower.includes('ringlet') || lower.includes('lata iskandar')) {
    return {
      corridor: 'FT59_TAPAH',
      routeCode: 'FT59',
      landmark: 'FT59 Tapah – Ringlet Road',
      lat: 4.365,
      lng: 101.332,
    };
  }

  const resolvedCorridor = corridor || 'FT185_SIMPANG_PULAI';
  const def = CORRIDOR_DEFAULTS[resolvedCorridor];
  return {
    corridor: resolvedCorridor,
    routeCode: def.routeCode,
    landmark: def.label,
    lat: def.lat,
    lng: def.lng,
  };
}

function inferHazardType(rawType: unknown, text: string): UnifiedHazardRecord['type'] {
  const raw = String(rawType || '').toLowerCase().trim();
  if (raw === 'landslide' || raw === 'accident' || raw === 'road_closure' || raw === 'flood_or_fallen_tree') {
    return raw;
  }
  const lower = text.toLowerCase();
  if (lower.includes('tanah runtuh') || lower.includes('landslide') || lower.includes('cerun runtuh') || lower.includes('mendap')) {
    return 'landslide';
  }
  if (lower.includes('kemalangan') || lower.includes('nahas') || lower.includes('accident') || lower.includes('crash') || lower.includes('terbabas')) {
    return 'accident';
  }
  if (lower.includes('pokok tumbang') || lower.includes('fallen tree') || lower.includes('banjir') || lower.includes('flood')) {
    return 'flood_or_fallen_tree';
  }
  return 'road_closure';
}

function inferSeverity(
  rawSev: unknown,
  type: UnifiedHazardRecord['type'],
  text: string
): UnifiedHazardRecord['severity'] {
  const raw = String(rawSev || '').toLowerCase().trim();
  if (raw === 'critical' || raw === 'high') return 'critical';
  if (raw === 'moderate' || raw === 'medium') return 'moderate';
  if (raw === 'advisory' || raw === 'low') return 'advisory';
  const lower = text.toLowerCase();
  if (lower.includes('ditutup penuh') || lower.includes('full_closure') || lower.includes('closed to all') || type === 'landslide') {
    return 'critical';
  }
  if (type === 'accident' || type === 'road_closure') return 'moderate';
  return 'advisory';
}

function parseRssXmlEntries(xmlText: string, lang: 'ms' | 'en'): ParsedRssHazardItem[] {
  const entries: ParsedRssHazardItem[] = [];
  if (!xmlText || !xmlText.includes('<item')) return entries;

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const extractTag = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      if (!m) return '';
      const raw = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
      return decodeXmlEntities(raw);
    };
    const title = extractTag('title');
    if (title) {
      const link = sanitizeHttpUrl(extractTag('link'));
      const source = extractTag('source') || 'Google News Malaysia';
      const pubDate = extractTag('pubDate');
      entries.push({
        id: `rss-${lang}-${hashSlug(`${title}|${link}`)}`,
        title,
        link,
        pubDate,
        source,
        lang,
      });
    }
  }
  return entries;
}

async function runRssFetch(): Promise<{
  items: ParsedRssHazardItem[];
  warnings: string[];
}> {
  const feedResults = await Promise.all(
    GOOGLE_NEWS_RSS_SOURCES.map(async (src) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const upstream = await fetch(src.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'CamGo-RSS-Reader/1.0 (+https://www.camgo.my)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: controller.signal,
        });
        if (!upstream.ok) {
          throw new Error(`Google News RSS (${src.lang}) HTTP ${upstream.status}`);
        }
        const xml = await upstream.text();
        return {
          items: parseRssXmlEntries(xml, src.lang),
          error: null as string | null,
        };
      } catch (err: any) {
        return {
          items: [] as ParsedRssHazardItem[],
          error: err?.message || `Failed to fetch Google News RSS (${src.lang})`,
        };
      } finally {
        clearTimeout(timeoutId);
      }
    })
  );

  const seen = new Set<string>();
  const items: ParsedRssHazardItem[] = [];
  for (const item of feedResults.flatMap((r) => r.items)) {
    const key = item.title.toLowerCase().trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }

  const warnings = feedResults.map((r) => r.error).filter((e): e is string => Boolean(e));
  return { items, warnings };
}

function convertRssItemsToHazards(items: ParsedRssHazardItem[]): UnifiedHazardRecord[] {
  const nowMs = Date.now();
  const converted: UnifiedHazardRecord[] = [];
  const seenTitles = new Set<string>();

  for (const entry of items) {
    const cleanTitle = entry.title.replace(/\s+-\s+[^-]+$/, '').trim();
    const dedupKey = cleanTitle.toLowerCase();
    if (!cleanTitle || seenTitles.has(dedupKey)) continue;
    seenTitles.add(dedupKey);

    if (DEBUNKED_KEYWORDS.some((kw) => entry.title.toLowerCase().includes(kw))) continue;

    const parsedPubMs = entry.pubDate ? Date.parse(entry.pubDate) : NaN;
    if (Number.isFinite(parsedPubMs) && nowMs - parsedPubMs > LOOKBACK_WINDOW_MS) {
      continue;
    }
    const pubIso = Number.isFinite(parsedPubMs)
      ? new Date(parsedPubMs).toISOString()
      : new Date(nowMs).toISOString();

    const lower = cleanTitle.toLowerCase();
    const isRelevantCorridor =
      lower.includes('cameron') ||
      lower.includes('ft185') ||
      lower.includes('ft59') ||
      lower.includes('ft059') ||
      lower.includes('ft102') ||
      lower.includes('simpang pulai') ||
      lower.includes('gua musang') ||
      lower.includes('lojing') ||
      lower.includes('pos blau') ||
      lower.includes('albarakah') ||
      lower.includes('seksyen 84') ||
      lower.includes('blue valley') ||
      lower.includes('kampung raja') ||
      lower.includes('ringlet') ||
      lower.includes('tanah rata') ||
      lower.includes('brinchang') ||
      lower.includes('tapah') ||
      lower.includes('sungai koyan') ||
      lower.includes('sg koyan') ||
      lower.includes('sg. koyan') ||
      lower.includes('betau');

    const isHazardKeyword =
      lower.includes('tanah runtuh') ||
      lower.includes('runtuh') ||
      lower.includes('landslide') ||
      lower.includes('kemalangan') ||
      lower.includes('nahas') ||
      lower.includes('accident') ||
      lower.includes('crash') ||
      lower.includes('tutup') ||
      lower.includes('ditutup') ||
      lower.includes('closed') ||
      lower.includes('closure') ||
      lower.includes('lencongan') ||
      lower.includes('diversion') ||
      lower.includes('contraflow') ||
      lower.includes('pokok tumbang') ||
      lower.includes('banjir') ||
      lower.includes('flood') ||
      lower.includes('cerun') ||
      lower.includes('bomba') ||
      lower.includes('jkr');

    if (!isRelevantCorridor || !isHazardKeyword) continue;

    const geo = inferCorridorAndGeo(undefined, cleanTitle);
    const type = inferHazardType(undefined, cleanTitle);
    const severity = inferSeverity(undefined, type, cleanTitle);
    const def = CORRIDOR_DEFAULTS[geo.corridor];
    const slug = `${geo.routeCode.toLowerCase()}-${hashSlug(cleanTitle)}-${type.replace(/_/g, '-')}`;

    converted.push({
      id: slug,
      routeCode: geo.routeCode,
      corridor: geo.corridor,
      type,
      severity,
      status: 'active',
      title: cleanTitle,
      titleEn: cleanTitle,
      titleMs: cleanTitle,
      summary: `Reported by ${entry.source} along ${geo.landmark}. Check JKR & police control updates before travel.`,
      summaryEn: `Reported by ${entry.source} along ${geo.landmark}. Check JKR & police control updates before travel.`,
      summaryMs: `Dilaporkan oleh ${entry.source} di ${geo.landmark}. Semak makluman terkini JKR & trafik sebelum memulakan perjalanan.`,
      landmark: geo.landmark,
      laneStatus: severity === 'critical' ? 'full_closure' : 'minor_delay',
      passableStatus:
        severity === 'critical'
          ? 'Check JKR / police traffic control before travel'
          : 'Passable with caution / Berwaspada',
      alternativeRoute: def.altEn,
      lat: geo.lat,
      lng: geo.lng,
      sourceName: entry.source || 'Google News Malaysia',
      sourceUrl: sanitizeHttpUrl(entry.link),
      reportedAt: pubIso,
      extractionMethod: 'google_news_rss_fallback',
    });
  }

  return converted.slice(0, 12);
}

async function runWebSearch(): Promise<{
  model: string;
  provider: string;
  fellBackFrom429: boolean;
  hazards: UnifiedHazardRecord[];
  resolvedSlugs: string[];
  firstGroundingUrl: string;
}> {
  const aiResult = await runCamGoAI({
    prompt: HAZARD_SEARCH_PROMPT,
    tools: [{ googleSearch: {} }],
    thinkingLevel: 'low',
  });

  const rawText = aiResult.text.trim();
  const groundingChunks = Array.isArray(aiResult.groundingMetadata?.groundingChunks)
    ? aiResult.groundingMetadata.groundingChunks
    : [];

  const firstGroundingUrl =
    groundingChunks
      .map((c: any) => sanitizeHttpUrl(c?.web?.uri))
      .find(Boolean) || '';

  const parsedArray = extractJsonArray(rawText);
  const hazards: UnifiedHazardRecord[] = [];
  const resolvedSlugs: string[] = [];

  for (let idx = 0; idx < parsedArray.length; idx++) {
    const item = parsedArray[idx];
    if (!item || typeof item !== 'object') continue;
    const textBlob = `${item.title || ''} ${item.titleEn || ''} ${item.titleMs || ''} ${item.summary || ''} ${item.summaryEn || ''} ${item.summaryMs || ''}`;
    const isDebunked =
      String(item.status || '').toLowerCase() === 'resolved' ||
      DEBUNKED_KEYWORDS.some((kw) => textBlob.toLowerCase().includes(kw));

    if (isDebunked) {
      if (typeof item.id === 'string' && item.id.trim()) {
        resolvedSlugs.push(item.id.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-'));
      }
      continue;
    }

    const title = String(item.title || item.titleEn || item.titleMs || '').trim();
    if (!title) continue;

    const geo = inferCorridorAndGeo(item.corridor, `${title} ${item.landmark || ''} ${textBlob}`);
    const type = inferHazardType(item.type, textBlob);
    const severity = inferSeverity(item.severity, type, `${item.passableStatus || ''} ${textBlob}`);
    const summary = String(item.summary || item.summaryEn || item.summaryMs || title).trim();
    const def = CORRIDOR_DEFAULTS[geo.corridor];

    hazards.push({
      id: String(item.id || `${geo.routeCode.toLowerCase()}-hazard-${idx + 1}`),
      routeCode: (item.routeCode === 'FT59' || item.routeCode === 'FT102' || item.routeCode === 'FT185')
        ? item.routeCode
        : geo.routeCode,
      corridor: geo.corridor,
      type,
      severity,
      status: String(item.status || 'active'),
      title,
      titleEn: String(item.titleEn || title),
      titleMs: String(item.titleMs || title),
      summary,
      summaryEn: String(item.summaryEn || summary),
      summaryMs: String(item.summaryMs || summary),
      landmark: String(item.landmark || geo.landmark),
      laneStatus: String(item.laneStatus || 'minor_delay'),
      passableStatus: String(item.passableStatus || 'Check JKR / police traffic control on site'),
      alternativeRoute: String(item.alternativeRoute || def.altEn),
      lat: Number.isFinite(Number(item.lat)) ? Number(item.lat) : geo.lat,
      lng: Number.isFinite(Number(item.lng)) ? Number(item.lng) : geo.lng,
      sourceName: String(item.sourceName || 'JKR / Malaysian News'),
      sourceUrl: sanitizeHttpUrl(item.sourceUrl) || firstGroundingUrl,
      reportedAt: String(item.reportedAt || new Date().toISOString()),
      extractionMethod: 'web_search_grounding',
    });
  }

  return {
    model: aiResult.model,
    provider: aiResult.provider,
    fellBackFrom429: aiResult.fellBackFrom429,
    hazards,
    resolvedSlugs,
    firstGroundingUrl,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({
      ok: false,
      error: `Method ${req.method || 'UNKNOWN'} not allowed. Use GET.`,
      hazards: [],
    });
  }

  const rawType = Array.isArray(req.query?.type) ? req.query.type[0] : req.query?.type;
  const type = (typeof rawType === 'string' && rawType.trim()) || 'feed';

  try {
    if (type === 'web-search') {
      const searchResult = await runWebSearch();
      res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
      return res.status(200).json({
        ok: true,
        type: 'web-search',
        provider: searchResult.provider,
        model: searchResult.model,
        fellBackFrom429: searchResult.fellBackFrom429,
        hazards: searchResult.hazards,
        resolvedSlugs: searchResult.resolvedSlugs,
        firstGroundingUrl: searchResult.firstGroundingUrl,
        fetchedAt: new Date().toISOString(),
      });
    }

    if (type === 'rss') {
      const rssResult = await runRssFetch();
      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
      if (rssResult.items.length === 0 && rssResult.warnings.length >= GOOGLE_NEWS_RSS_SOURCES.length) {
        return res.status(502).json({
          ok: false,
          type: 'rss',
          error: rssResult.warnings.join('; '),
          items: [],
        });
      }
      return res.status(200).json({
        ok: true,
        type: 'rss',
        fetchedAt: new Date().toISOString(),
        count: rssResult.items.length,
        items: rssResult.items,
        warnings: rssResult.warnings.length > 0 ? rssResult.warnings : undefined,
      });
    }

    if (type === 'feed') {
      // Try web-search first, merge/fallback to RSS with 15-minute edge cache
      const [webOutcome, rssOutcome] = await Promise.allSettled([
        runWebSearch(),
        runRssFetch(),
      ]);

      const webHazards =
        webOutcome.status === 'fulfilled' ? webOutcome.value.hazards : [];
      const resolvedSlugs =
        webOutcome.status === 'fulfilled' ? webOutcome.value.resolvedSlugs : [];
      const firstGroundingUrl =
        webOutcome.status === 'fulfilled' ? webOutcome.value.firstGroundingUrl : '';
      const rssItems =
        rssOutcome.status === 'fulfilled' ? rssOutcome.value.items : [];
      const rssWarnings =
        rssOutcome.status === 'fulfilled' ? rssOutcome.value.warnings : ['RSS fetch failed'];

      const rssHazards = convertRssItemsToHazards(rssItems);

      // Merge web-search hazards first, then non-duplicate RSS hazards
      const mergedMap = new Map<string, UnifiedHazardRecord>();
      const seenTitles = new Set<string>();

      for (const h of webHazards) {
        mergedMap.set(h.id, h);
        seenTitles.add(h.title.toLowerCase());
      }
      for (const h of rssHazards) {
        const key = h.title.toLowerCase();
        if (seenTitles.has(key) || mergedMap.has(h.id)) continue;
        seenTitles.add(key);
        mergedMap.set(h.id, h);
      }

      const hazards = Array.from(mergedMap.values());
      const sourceUsed =
        webHazards.length > 0
          ? 'gemini_search_grounding'
          : 'google_news_rss_fallback';

      res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');

      const bothFailed =
        webOutcome.status === 'rejected' &&
        (rssOutcome.status === 'rejected' ||
          (rssItems.length === 0 && rssWarnings.length >= GOOGLE_NEWS_RSS_SOURCES.length));

      if (bothFailed) {
        return res.status(502).json({
          ok: false,
          type: 'feed',
          error: 'Both web-search and RSS hazard feeds failed upstream.',
          hazards: [],
        });
      }

      return res.status(200).json({
        ok: true,
        type: 'feed',
        sourceUsed,
        hazards,
        rssItems,
        resolvedSlugs,
        firstGroundingUrl,
        fetchedAt: new Date().toISOString(),
        warnings: [
          ...(webOutcome.status === 'rejected'
            ? [String(webOutcome.reason?.message || webOutcome.reason || 'Web search unavailable')]
            : []),
          ...rssWarnings,
        ].filter(Boolean),
      });
    }

    return res.status(400).json({
      ok: false,
      error: `Invalid type "${type}". Supported values: feed, web-search, rss.`,
      hazards: [],
    });
  } catch (err: any) {
    console.error('[VERCEL /api/hazards ERROR]', err);
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(status).json({
      ok: false,
      error: err?.message || 'Hazard API failed.',
      hazards: [],
    });
  }
}
