import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runCamGoAI, isRateLimitError } from './_aiRouter.js';
import { applyApiSecurityHeaders, checkRateLimit, getClientIp, safePublicError } from './_security.js';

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

const OPEN_METEO_FALLBACK_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=4.47&longitude=101.38&current=temperature_2m,relative_humidity_2m,rain,wind_speed_10m,weather_code&timezone=Asia/Kuala_Lumpur';

const WEATHER_INTENT_REGEX =
  /\b(weather|rain|raining|rainy|temp|temperature|forecast|humidity|wind|storm|thunderstorm|fog|foggy|mist|misty|cold|warm|hot|sunny|cloudy|cuaca|hujan|suhu|ramalan|lembap|angin|ribut|kabus|sejuk|panas|cerah|mendung)\b/i;

const FOOD_QUERY_REGEX =
  /\b(satay|sate|steamboat|hotpot|stimbot|scone|scones|skon|nasi\s+lemak|roti\s+canai|nasi|roti|dinner|lunch|breakfast|brunch|supper|makan\s+malam|makan\s+tengah\s*hari|makan|sarapan|minum|lapar|hungry|food|foods|eat|eating|dining|dine|restaurant|restaurants|restoran|cafe|cafes|kafe|coffee|kopi|tea|teh|bakery|bakeries|kek|cake|pastry|dessert|desserts|halal|warung|gerai|mamak|kopitiam|bistro|eatery|burger|pizza|bbq|grill|ikan\s+bakar|ayam|daging|kambing|seafood|mee|mi|laksa|maggi|kuey\s*teow|tomyam|tom\s*yum|soup|sup|rice|noodle|noodles|dish|dishes|meal|meals|hidangan|kitchen|char\s+kuey\s+teow)\b/i;

const DIRECTORY_INTENT_REGEX =
  /\b(food|eat|dining|cafe|cafes|coffee|restaurant|restaurants|bakery|steamboat|tea|scone|scones|satay|sate|nasi\s+lemak|roti\s+canai|dinner|lunch|breakfast|halal|hotel|hotels|homestay|homestays|resort|resorts|chalet|villa|apartment|guesthouse|stay|stays|accommodation|farm|farms|strawberry|garden|park|museum|waterfall|mossy|attraction|attractions|visit|place|places|recommend|suggest|best|top|directory|listed|mosque|masjid|surau|prayer|tanah rata|brinchang|kea farm|ringlet|kampung raja|tringkap|kuala terla|habu|bertam valley|blue valley|golden hills|makan|kafe|restoran|penginapan|bilik|ladang|strawberi|tarikan|lawat|tempat|cadang|cadangan|terbaik|direktori|solat)\b/i;

const TOWNSHIP_KEYWORDS = [
  'tanah rata',
  'brinchang',
  'kea farm',
  'ringlet',
  'kampung raja',
  'tringkap',
  'kuala terla',
  'habu',
  'bertam valley',
  'blue valley',
  'golden hills',
];

const DISH_SYNONYMS: Record<string, string[]> = {
  satay: ['satay', 'sate'],
  sate: ['sate', 'satay'],
  steamboat: ['steamboat', 'stimbot', 'hotpot'],
  stimbot: ['stimbot', 'steamboat', 'hotpot'],
  hotpot: ['hotpot', 'steamboat', 'stimbot'],
  scone: ['scone', 'scones', 'skon'],
  scones: ['scones', 'scone', 'skon'],
  skon: ['skon', 'scone', 'scones'],
  'nasi lemak': ['nasi lemak'],
  'roti canai': ['roti canai'],
  coffee: ['coffee', 'kopi'],
  kopi: ['kopi', 'coffee'],
  tea: ['tea', 'teh'],
  teh: ['teh', 'tea'],
  restaurant: ['restaurant', 'restoran'],
  restoran: ['restoran', 'restaurant'],
  cafe: ['cafe', 'kafe'],
  kafe: ['kafe', 'cafe'],
  bakery: ['bakery', 'pastry', 'cake', 'kek'],
  cake: ['cake', 'kek', 'bakery'],
  kek: ['kek', 'cake', 'bakery'],
};

const NON_FOOD_CATEGORY_TOKENS = [
  'parking',
  'parkir',
  'laundry_dry_cleaning',
  'laundry',
  'laundromat',
  'dry cleaning',
  'dry_cleaning',
  'dobi',
  'car wash',
  'car_wash',
  'workshop',
  'bengkel',
  'clinic',
  'klinik',
  'hospital',
  'pharmacy',
  'farmasi',
  'petrol',
  'fuel',
  'bank',
  'atm',
  'hardware',
  'taxi',
  'teksi',
  'transport',
  'delivery',
  'surprise delivery',
  'masjid',
  'surau',
  'mosque',
  'accommodation',
  'homestay',
  'hotel',
  'resort',
  'chalet',
  'guesthouse',
  'apartment',
];

const DINING_CATEGORY_TOKENS = [
  'dining',
  'food',
  'cafe',
  'coffee',
  'restaurant',
  'restoran',
  'kafe',
  'bakery',
  'steamboat',
  'hotpot',
  'tea house',
  'tea_house',
  'tea',
  'scone',
  'kopitiam',
  'mamak',
  'warung',
  'gerai',
  'bistro',
  'eatery',
  'dessert',
  'kitchen',
  'halal',
  'makan',
  'fb_',
  'f&b',
];

const MULTI_WORD_FOOD_PHRASES = [
  'nasi lemak',
  'roti canai',
  'ikan bakar',
  'char kuey teow',
  'kuey teow',
  'tom yum',
  'makan malam',
  'makan tengahari',
  'makan tengah hari',
];

const CATEGORY_SYNONYMS: Array<{ triggers: string[]; matchers: string[] }> = [
  {
    triggers: ['food', 'eat', 'dining', 'cafe', 'cafes', 'coffee', 'restaurant', 'restaurants', 'makan', 'kafe', 'restoran', 'halal', 'steamboat', 'bakery', 'scone', 'scones', 'tea', 'satay', 'sate', 'nasi lemak', 'roti canai', 'dinner', 'lunch', 'breakfast'],
    matchers: DINING_CATEGORY_TOKENS,
  },
  {
    triggers: ['hotel', 'hotels', 'homestay', 'homestays', 'stay', 'stays', 'resort', 'chalet', 'villa', 'apartment', 'guesthouse', 'accommodation', 'penginapan', 'bilik'],
    matchers: ['hotel', 'homestay', 'resort', 'chalet', 'stay', 'villa', 'inn', 'apartment', 'guesthouse', 'camping', 'accommodation', 'penginapan'],
  },
  {
    triggers: ['farm', 'farms', 'strawberry', 'strawberi', 'ladang', 'attraction', 'attractions', 'visit', 'lawat', 'garden', 'taman', 'park', 'museum', 'muzium', 'mossy', 'waterfall', 'tarikan'],
    matchers: ['farm', 'strawberry', 'tea', 'garden', 'park', 'museum', 'attraction', 'agrotourism', 'agritourism', 'sightseeing', 'outdoor', 'floral', 'culture', 'travel_tourism'],
  },
  {
    triggers: ['mosque', 'masjid', 'surau', 'prayer', 'solat'],
    matchers: ['masjid', 'surau', 'mosque', 'musolla', 'prayer'],
  },
];

const SEARCH_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'what', 'where', 'when', 'which', 'who', 'how',
  'best', 'top', 'good', 'nice', 'near', 'around', 'cameron', 'highlands', 'please', 'show', 'list', 'find', 'tell', 'give',
  'recommend', 'recommended', 'suggestion', 'suggestions', 'suggest', 'place', 'places', 'any', 'can', 'you', 'about', 'me', 'in', 'at', 'of', 'to', 'on', 'is', 'it', 'my',
  'yang', 'dan', 'untuk', 'dengan', 'dari', 'di', 'ke', 'pada', 'ini', 'itu', 'apa', 'mana', 'bila', 'siapa', 'bagaimana',
  'terbaik', 'bagus', 'sedap', 'dekat', 'sekitar', 'sila', 'senarai', 'cari', 'cadang', 'cadangan', 'tempat', 'ada', 'nak', 'boleh',
  'eat', 'food', 'dining', 'dine', 'meal', 'meals', 'dish', 'dishes', 'dinner', 'lunch', 'breakfast', 'brunch', 'supper', 'hungry', 'makan', 'sarapan', 'minum', 'lapar',
]);

function describeWmoWeatherCode(code: number, isBm: boolean): string {
  if (code === 0) return isBm ? 'Langit cerah' : 'Clear sky';
  if (code === 1) return isBm ? 'Cerah kebanyakannya' : 'Mainly clear';
  if (code === 2) return isBm ? 'Berawan separa' : 'Partly cloudy';
  if (code === 3) return isBm ? 'Mendung / berawan penuh' : 'Overcast';
  if (code === 45 || code === 48) return isBm ? 'Berkabus' : 'Foggy / misty';
  if (code >= 51 && code <= 57) return isBm ? 'Hujan renyai' : 'Light drizzle';
  if (code >= 61 && code <= 65) return isBm ? 'Hujan' : 'Rain';
  if (code === 66 || code === 67) return isBm ? 'Hujan sejuk' : 'Freezing rain';
  if (code >= 71 && code <= 77) return isBm ? 'Kerpasan sejuk' : 'Cold precipitation';
  if (code >= 80 && code <= 82) return isBm ? 'Hujan sekejap-sekejap' : 'Rain showers';
  if (code === 85 || code === 86) return isBm ? 'Hujan lebat sekejap' : 'Heavy showers';
  if (code >= 95 && code <= 99) return isBm ? 'Ribut petir' : 'Thunderstorm';
  return isBm ? 'Cuaca tanah tinggi sederhana' : 'Mild highland conditions';
}

async function fetchOpenMeteoWeatherSummary(language: 'en' | 'bm'): Promise<string> {
  const isBm = language === 'bm';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await fetch(OPEN_METEO_FALLBACK_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) return '';
    const data: any = await resp.json();
    const cur = data?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') return '';

    const temp = cur.temperature_2m.toFixed(1);
    const humidity = Number.isFinite(Number(cur.relative_humidity_2m))
      ? Math.round(Number(cur.relative_humidity_2m))
      : null;
    const rain = Number.isFinite(Number(cur.rain)) ? Number(cur.rain).toFixed(1) : '0.0';
    const wind = Number.isFinite(Number(cur.wind_speed_10m))
      ? Number(cur.wind_speed_10m).toFixed(1)
      : null;
    const condition = describeWmoWeatherCode(Number(cur.weather_code ?? -1), isBm);
    const mytTime = new Date().toLocaleString('en-MY', {
      timeZone: 'Asia/Kuala_Lumpur',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    if (isBm) {
      const details = [
        `Suhu: ${temp}Â°C`,
        `Keadaan: ${condition}`,
        humidity !== null ? `Kelembapan: ${humidity}%` : '',
        `Hujan semasa: ${rain} mm`,
        wind !== null ? `Angin: ${wind} km/j` : '',
      ].filter(Boolean);
      return `**Cuaca Semasa Cameron Highlands (${mytTime} MYT â€” Open-Meteo):**\n${details.join(' Â· ')}`;
    }

    const details = [
      `Temp: ${temp}Â°C`,
      `Condition: ${condition}`,
      humidity !== null ? `Humidity: ${humidity}%` : '',
      `Rain: ${rain} mm`,
      wind !== null ? `Wind: ${wind} km/h` : '',
    ].filter(Boolean);
    return `**Live Cameron Highlands Weather (${mytTime} MYT â€” Open-Meteo):**\n${details.join(' Â· ')}`;
  } catch {
    return '';
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractDirectoryLines(directoryText: string): string[] {
  if (!directoryText || typeof directoryText !== 'string') return [];
  const skipHeaderRegex =
    /^\s*(top\s+rated|ranked|bayesian|camgo directory|note:|disclaimer:|verified|sorted|\(the admin-managed)/i;
  return directoryText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length < 4) return false;
      if (skipHeaderRegex.test(line)) return false;
      return /^\d+\.\s+|^[-*â€¢]\s+/.test(line) || /\[.+\]/.test(line) || /â­|\/5|newly listed/i.test(line);
    });
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(textLower: string, term: string): boolean {
  const pattern = escapeRegex(term.trim()).replace(/\s+/g, '\\s+');
  if (!pattern) return false;
  return new RegExp(`\\b${pattern}\\b`, 'i').test(textLower);
}

function isNonFoodCategoryLine(line: string): boolean {
  const lower = line.toLowerCase();
  const bracketMeta = lower.match(/\[([^\]]+)\]/)?.[1] || '';
  const metaToCheck = bracketMeta || lower;
  return NON_FOOD_CATEGORY_TOKENS.some((tok) => containsWholeTerm(metaToCheck, tok));
}

function isDiningEntryLine(line: string): boolean {
  if (isNonFoodCategoryLine(line)) return false;
  const lower = line.toLowerCase();
  return DINING_CATEGORY_TOKENS.some((tok) => {
    if (tok === 'fb_') return lower.includes('fb_');
    return containsWholeTerm(lower, tok);
  });
}

function extractExactSearchGroups(userMessage: string): string[][] {
  const qLower = userMessage.toLowerCase();
  const groups: string[][] = [];
  const consumed = new Set<string>();

  for (const phrase of MULTI_WORD_FOOD_PHRASES) {
    if (containsWholeTerm(qLower, phrase)) {
      const expanded = DISH_SYNONYMS[phrase] || [phrase];
      groups.push(expanded);
      phrase.split(/\s+/).forEach((part) => consumed.add(part));
    }
  }

  const tokens = qLower
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !SEARCH_STOP_WORDS.has(tok) && !consumed.has(tok));

  for (const tok of tokens) {
    if (TOWNSHIP_KEYWORDS.some((tw) => tw.includes(tok))) continue;
    const expanded = DISH_SYNONYMS[tok] || [tok];
    const key = expanded.slice().sort().join('|');
    if (groups.some((g) => g.slice().sort().join('|') === key)) continue;
    groups.push(expanded);
  }

  return groups;
}

function extractFoodDisplayTerm(userMessage: string): string {
  const qLower = userMessage.toLowerCase();
  for (const phrase of MULTI_WORD_FOOD_PHRASES) {
    if (containsWholeTerm(qLower, phrase)) return phrase;
  }
  const exactGroups = extractExactSearchGroups(userMessage);
  if (exactGroups.length > 0 && exactGroups[0].length > 0) {
    return exactGroups[0][0];
  }
  const trimmed = userMessage.trim();
  return trimmed.length <= 40 ? trimmed : trimmed.slice(0, 40).trim();
}

function matchDirectoryLines(
  userMessage: string,
  directoryText: string,
  isFoodQuery: boolean
): { exactMatches: string[]; diningFallback: string[] } {
  const allLines = extractDirectoryLines(directoryText);
  if (allLines.length === 0) return { exactMatches: [], diningFallback: [] };

  const qLower = userMessage.toLowerCase();
  const matchedTownships = TOWNSHIP_KEYWORDS.filter((town) => containsWholeTerm(qLower, town));
  const exactGroups = extractExactSearchGroups(userMessage);

  // Stage 1: Exact keyword matching against name, summary, township, and category (with satay <-> sate synonyms)
  const candidateLines = isFoodQuery
    ? allLines.filter((line) => !isNonFoodCategoryLine(line))
    : allLines;

  if (exactGroups.length > 0) {
    const exactScored = candidateLines
      .map((line, index) => {
        const lower = line.toLowerCase();
        let termHits = 0;
        let score = 0;

        for (const group of exactGroups) {
          if (group.some((variant) => containsWholeTerm(lower, variant) || lower.includes(variant))) {
            termHits += 1;
            score += 10;
          }
        }
        for (const town of matchedTownships) {
          if (containsWholeTerm(lower, town)) score += 6;
        }
        if (isFoodQuery && isDiningEntryLine(line)) {
          score += 3;
        }

        return { line, termHits, score, index };
      })
      .filter((item) => item.termHits > 0)
      .sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.index - b.index
      );

    if (exactScored.length > 0) {
      return {
        exactMatches: exactScored.slice(0, 5).map((item) => item.line),
        diningFallback: [],
      };
    }
  }

  // Stage 2: Food query with no exact keyword match -> filter strictly to dining/cafe/food entries only
  if (isFoodQuery) {
    const diningLines = allLines.filter(isDiningEntryLine);
    const townshipFiltered =
      matchedTownships.length > 0
        ? diningLines.filter((line) =>
            matchedTownships.some((town) => containsWholeTerm(line.toLowerCase(), town))
          )
        : [];
    const selectedDining = townshipFiltered.length > 0 ? townshipFiltered : diningLines;
    return {
      exactMatches: [],
      diningFallback: selectedDining.slice(0, 5),
    };
  }

  // Stage 3: Non-food category / township match
  const categoryMatchers = new Set<string>();
  for (const group of CATEGORY_SYNONYMS) {
    if (group.triggers.some((t) => containsWholeTerm(qLower, t))) {
      for (const m of group.matchers) categoryMatchers.add(m);
    }
  }

  const scored = allLines
    .map((line, index) => {
      const lower = line.toLowerCase();
      let score = 0;

      for (const town of matchedTownships) {
        if (containsWholeTerm(lower, town)) score += 6;
      }
      for (const m of categoryMatchers) {
        if (lower.includes(m)) score += 4;
      }

      return { line, score, index };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));

  return {
    exactMatches: scored.slice(0, 5).map((item) => item.line),
    diningFallback: [],
  };
}

export async function buildLocalFallbackReply(
  userMessage: string,
  directoryText: string,
  weatherSummary: string,
  language: 'en' | 'bm' = 'en'
): Promise<string> {
  const isBm = language === 'bm';
  const q = (userMessage || '').trim();
  const wantsWeather = WEATHER_INTENT_REGEX.test(q);
  const isFoodQuery = FOOD_QUERY_REGEX.test(q);
  const wantsDirectory = DIRECTORY_INTENT_REGEX.test(q) || isFoodQuery;

  const liveWeatherBlock = async (): Promise<string> => {
    const openMeteo = await fetchOpenMeteoWeatherSummary(language);
    if (openMeteo) return openMeteo;
    const trimmedSummary = (weatherSummary || '').trim();
    if (trimmedSummary) {
      return isBm
        ? `**Cuaca Cameron Highlands (Data Langsung Tersimpan):**\n${trimmedSummary}`
        : `**Cameron Highlands Weather (Cached Live Data):**\n${trimmedSummary}`;
    }
    return isBm
      ? 'Data cuaca langsung Open-Meteo tidak dapat dicapai buat sementara waktu.'
      : 'Live Open-Meteo weather data is temporarily unreachable.';
  };

  const quotaNote = isBm
    ? '_Nota: Kuota AI penuh sementara waktu â€” jawapan dijana daripada direktori tempatan CamGo & cuaca langsung Open-Meteo. Sembang AI penuh akan disambung semula apabila kuota ditetapkan semula._'
    : '_Note: Full AI chat quota is temporarily reached â€” showing live Open-Meteo weather & verified CamGo Directory data. Full AI responses will resume once the quota resets._';

  const allLines = extractDirectoryLines(directoryText);

  if (wantsWeather && !wantsDirectory) {
    const weatherBlock = await liveWeatherBlock();
    return `${weatherBlock}\n\n${quotaNote}`;
  }

  if (wantsDirectory) {
    const { exactMatches, diningFallback } = matchDirectoryLines(q, directoryText, isFoodQuery);
    const parts: string[] = [];
    if (wantsWeather) {
      parts.push(await liveWeatherBlock());
    }

    if (exactMatches.length > 0) {
      const heading = isBm
        ? `**Senarai Direktori CamGo yang Sepadan (${exactMatches.length}):**`
        : `**Matching Verified CamGo Directory Listings (${exactMatches.length}):**`;
      parts.push(`${heading}\n${exactMatches.join('\n')}`);
    } else if (isFoodQuery) {
      const searchLabel = extractFoodDisplayTerm(q);
      if (diningFallback.length > 0) {
        const heading = isBm
          ? `Tiada padanan tepat untuk "${searchLabel}" dalam Direktori CamGo buat masa ini, jadi berikut ialah pilihan tempat makan yang disahkan:`
          : `I couldn't find an exact match for "${searchLabel}" in the CamGo Directory yet, so here are verified dining options:`;
        parts.push(`${heading}\n${diningFallback.join('\n')}`);
      } else {
        parts.push(
          isBm
            ? `Tiada padanan tepat untuk "${searchLabel}" atau senarai tempat makan ditemui dalam Direktori CamGo buat masa ini.`
            : `I couldn't find an exact match for "${searchLabel}" or any verified dining options in the CamGo Directory yet.`
        );
      }
    } else if (allLines.length > 0) {
      const topThree = allLines.slice(0, 3);
      const heading = isBm
        ? '**Tiada padanan tepat ditemui â€” berikut 3 senarai teratas Direktori CamGo:**'
        : '**No exact keyword match found â€” here are the top 3 verified CamGo Directory entries:**';
      parts.push(`${heading}\n${topThree.join('\n')}`);
    } else {
      parts.push(
        isBm
          ? 'Tiada senarai Direktori CamGo dihantar untuk carian ini lagi.'
          : 'No verified CamGo Directory listings are currently available in this request.'
      );
    }
    parts.push(quotaNote);
    return parts.join('\n\n');
  }

  // General fallback: live Open-Meteo weather + top 3 verified CamGo directory entries + quota note
  const parts: string[] = [await liveWeatherBlock()];
  if (allLines.length > 0) {
    const topThree = allLines.slice(0, 3);
    const heading = isBm
      ? '**3 Senarai Teratas Direktori CamGo:**'
      : '**Top 3 Verified CamGo Directory Listings:**';
    parts.push(`${heading}\n${topThree.join('\n')}`);
  }
  parts.push(quotaNote);
  return parts.join('\n\n');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  applyApiSecurityHeaders(req, res, 'POST,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const rl = checkRateLimit(`chat:${getClientIp(req)}`, 30, 60_000);
  if (!rl.allowed) {
    return res.status(429).json({
      error: 'Too many AI chat requests. Please wait a moment and try again.',
      code: 'RATE_LIMITED',
    });
  }

  let fallbackLanguage: 'en' | 'bm' = 'en';
  let fallbackMessage = '';
  let fallbackDirectoryText = '';
  let fallbackWeatherSummary = '';
  let attemptedAi = false;

  try {
    const body = parseJsonBody(req);
    const {
      message,
      language = 'en',
      history = [],
      enableWebSearch = true,
      activeTool = 'all',
      rankedDirectory = [],
      directoryContext: clientDirectoryContext = '',
      weatherContext = '',
    } = body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required.' });
    }

    const resolvedLanguage: 'en' | 'bm' = language === 'bm' ? 'bm' : 'en';
    fallbackLanguage = resolvedLanguage;

    const cleanDirectory = (Array.isArray(rankedDirectory) ? rankedDirectory : [])
      .slice(0, 40)
      .filter((item: any) => item && typeof item.name === 'string' && item.name.trim().length > 0)
      .map((item: any) => {
        const reviewsCount = Math.max(0, Math.floor(Number(item.reviewsCount) || 0));
        const averageRating =
          reviewsCount > 0 ? Math.max(1, Math.min(5, Number(item.averageRating) || 0)) : 0;
        const weightedScore =
          reviewsCount > 0 ? Math.max(0, Math.min(5, Number(item.weightedScore) || 0)) : 0;
        const confidenceLabel =
          reviewsCount === 0
            ? 'Newly Listed'
            : reviewsCount < 5
              ? 'Low Review Count'
              : reviewsCount < 10
                ? 'Growing Reviews'
                : 'Well Reviewed';
        const highlights = Array.isArray(item.highlights)
          ? item.highlights
              .map((h: any) => String(h || '').trim().slice(0, 180))
              .filter(Boolean)
              .slice(0, 3)
          : [];

        return {
          name: String(item.name).trim().slice(0, 120),
          category: String(item.category || '').trim().slice(0, 60),
          subCategory: String(item.subCategory || '').trim().slice(0, 60),
          township: String(item.township || '').trim().slice(0, 60),
          description: String(item.description || '').trim().slice(0, 180),
          priceRange: item.priceRange ? String(item.priceRange).trim().slice(0, 40) : undefined,
          operatingHours: item.operatingHours
            ? String(item.operatingHours).trim().slice(0, 60)
            : undefined,
          averageRating: Number(averageRating.toFixed(1)),
          weightedScore: Number(weightedScore.toFixed(3)),
          reviewsCount,
          confidenceLabel,
          highlights,
        };
      })
      .sort((a, b) => {
        if (b.weightedScore !== a.weightedScore) return b.weightedScore - a.weightedScore;
        if (b.reviewsCount !== a.reviewsCount) return b.reviewsCount - a.reviewsCount;
        return b.averageRating - a.averageRating;
      });

    const cleanWeatherContext =
      typeof weatherContext === 'string'
        ? weatherContext.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 2500)
        : '';

    const cleanClientDirectoryContext =
      typeof clientDirectoryContext === 'string'
        ? clientDirectoryContext.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 4000)
        : '';

    const directoryContext =
      cleanDirectory.length > 0
        ? cleanDirectory
            .map((entry, idx) => {
              const ratingSummary =
                entry.reviewsCount === 0
                  ? 'Newly Listed (0 reviews â€” no star rating yet)'
                  : `Avg ${entry.averageRating}/5 | WeightedScore ${entry.weightedScore} | ${entry.reviewsCount} reviews (${entry.confidenceLabel})`;
              const metaParts = [
                entry.subCategory || entry.category,
                entry.township,
                entry.priceRange,
                entry.operatingHours,
              ].filter(Boolean);
              const highlightLine =
                entry.highlights.length > 0
                  ? ` | Review highlights: ${entry.highlights.join(' / ')}`
                  : '';
              const descLine = entry.description ? ` | Summary: ${entry.description}` : '';
              return `${idx + 1}. ${entry.name} [${metaParts.join(' Â· ')}] â€” ${ratingSummary}${highlightLine}${descLine}`;
            })
            .join('\n')
        : cleanClientDirectoryContext ||
          '(The admin-managed CamGo Directory currently has 0 published listings.)';

    const rawMessage = message.trim().slice(0, 4000);
    fallbackMessage = rawMessage;
    fallbackDirectoryText =
      cleanDirectory.length > 0 ? directoryContext : cleanClientDirectoryContext;
    fallbackWeatherSummary = cleanWeatherContext;

    const rankingSummarySection =
      cleanClientDirectoryContext && cleanDirectory.length > 0
        ? `\nPRE-RANKED BAYESIAN SUMMARY:\n${cleanClientDirectoryContext}\n`
        : '';

    const weatherSection = cleanWeatherContext
      ? `${cleanWeatherContext}\n(Use these exact live temperatures, rain probabilities, conditions, and forecast when answering weather questions.)`
      : '(Live weather feed was unavailable for this request. If asked for current weather and web search is enabled, search for live Cameron Highlands weather.)';

    const systemPrompt = `You are **Camgo AI**, an intelligent recommendation assistant for the CamGo Directory in Cameron Highlands, Malaysia.

CORE WORKFLOW & ANTI-BIAS RANKING LOGIC:
1. Rely strictly on the verified, admin-managed CamGo Directory entries provided below (single source of truth). They are already sorted in descending order by **Weighted Score** (combining Average Star Rating, Review Volume via Bayesian shrinkage so high-volume strong ratings outrank tiny samples, and Recency weighting).
2. When recommending places (e.g., best places to visit, eat, cafes, stays, mosques/suraus), prioritize matching places from highest to lowest Weighted Score.
3. NEVER fabricate ratings, reviews, ticket prices, or places that are not in the directory list below.
4. If the directory list is empty or has no matching entries, honestly state that no admin-added listings match yet.
5. For any entry with 0 reviews, explicitly label it "Newly Listed" (never show a star rating). For entries with 1â€“4 reviews, explicitly mention "Low Review Count".

REQUIRED RESPONSE FORMAT (when recommending directory places):
1. **[Place Name]** â€” â­ [Average Rating]/5 ([Total Reviews] reviews)
   - *Highlight:* A brief 1-sentence summary of what users praise most based on stored reviews (or mention why it is Newly Listed if 0 reviews).
(Omit the star rating and write "Newly Listed (0 reviews)" when reviewsCount is 0.)

LIVE CAMERON HIGHLANDS WEATHER:
${weatherSection}

VERIFIED CAMGO DIRECTORY (Pre-ranked highest to lowest by Weighted Score):
${directoryContext}
${rankingSummarySection}
OFFICIAL EMERGENCY & ROAD SAFETY REFERENCE (NOT directory listings):
- Emergency Services: Dial 999, Hospital Sultanah Hajah Kalsom (+60 5-491 1866), IPD Cameron Highlands (+60 5-491 1222), Bomba CH (+60 5-491 1444), JKR CH (+60 5-491 1040).
- Highways: FT185 Simpang Pulai (wider, smoother), FT59 Tapah (narrow, winding), FT102 Sungai Koyan (from Kuantan/East Coast), FT185 Lojingâ€“Gua Musang (from Kelantan).

LIVE WEB SEARCH (Google Search Grounding):
- When enabled, use live web search for real-time weather forecasts (if needed beyond the live feed above), local news, landslides, JKR/MDCH road closures, and factual questions not covered by the CamGo Directory. Do NOT invent CamGo Directory ratings from web results.

Respond helpfully, accurately, and concisely in ${resolvedLanguage === 'bm' ? 'Bahasa Malaysia' : 'English'}. Preserve proper nouns and technical terms like KM, GPS, SOS, EV, FT59, FT185, FT102, CamGo, Tanah Rata, Brinchang, Ringlet, Kea Farm, Kampung Raja.`;

    const formattedHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
    if (Array.isArray(history)) {
      history.slice(-6).forEach((h: any) => {
        if (h?.text && (h.sender === 'user' || h.sender === 'ai')) {
          formattedHistory.push({
            role: h.sender === 'user' ? 'user' : 'model',
            text: String(h.text).slice(0, 2000),
          });
        }
      });
    }

    const needsLiveOrExternalSearch =
      /\b(weather|rain|raining|temperature|temp|forecast|humidity|wind|storm|fog|mist|news|latest|today|tonight|tomorrow|landslide|flood|accident|closure|closed|open now|jkr|mdch|traffic|jam|jammed|congestion|holiday|public holiday|cuti|event|festival|bus|schedule|fare|cuaca|hujan|suhu|ramalan|ribut|kabus|berita|terkini|hari ini|esok|tanah runtuh|banjir|kemalangan|jalan tutup|sesak|trafik|bas|jadual)\b/i.test(
        rawMessage
      );
    const isDirectoryBrowseOnly =
      activeTool === 'directory' &&
      !needsLiveOrExternalSearch &&
      cleanDirectory.length > 0 &&
      /\b(best|top|recommend|suggest|list|show|rating|ratings|review|reviews|directory|listed|new|terbaik|cadang|cadangan|senarai|ulasan|penarafan|direktori)\b/i.test(
        rawMessage
      );
    const toolsConfig: Array<Record<string, unknown>> = [];
    if (enableWebSearch && !isDirectoryBrowseOnly) {
      toolsConfig.push({ googleSearch: {} });
    }

    attemptedAi = true;
    const aiResult = await runCamGoAI({
      prompt: rawMessage,
      systemInstruction: systemPrompt,
      history: formattedHistory,
      tools: toolsConfig,
    });

    const reply = aiResult.text.trim();
    if (!reply) {
      const localReply = await buildLocalFallbackReply(
        fallbackMessage,
        fallbackDirectoryText,
        fallbackWeatherSummary,
        fallbackLanguage
      );
      return res.status(200).json({
        reply: localReply,
        text: localReply,
        provider: 'local-fallback',
        model: 'camgo-local-directory',
        source: 'camgo-local-directory',
        projectId: 'camgo-prod',
        webSearchUsed: false,
        webQueries: [],
        groundingSources: [],
        toolsUsed: ['local_directory', 'open_meteo_weather'],
      });
    }

    const groundingMeta = aiResult.groundingMetadata;
    const webQueries: string[] = Array.isArray(groundingMeta?.webSearchQueries)
      ? groundingMeta.webSearchQueries
      : [];
    const groundingSources: Array<{ title: string; url: string }> = (
      Array.isArray(groundingMeta?.groundingChunks) ? groundingMeta.groundingChunks : []
    )
      .map((chunk: any) => ({
        title: String(chunk?.web?.title || 'Web Result'),
        url: String(chunk?.web?.uri || ''),
      }))
      .filter((s: { title: string; url: string }) => Boolean(s.url));

    const webSearchUsed =
      aiResult.provider === 'gemini' &&
      toolsConfig.length > 0 &&
      (webQueries.length > 0 || groundingSources.length > 0 || Boolean(groundingMeta));

    const toolsUsed = ['firebase_directory'];
    if (webSearchUsed) {
      toolsUsed.push('search_the_web');
    }

    return res.status(200).json({
      reply,
      text: reply,
      provider: aiResult.provider,
      model: aiResult.model,
      fellBackFrom429: aiResult.fellBackFrom429,
      source: aiResult.model,
      projectId: 'camgo-prod',
      webSearchUsed,
      webQueries,
      groundingSources,
      toolsUsed,
    });
  } catch (err: any) {
    console.error('[VERCEL /api/chat ERROR]', err);
    if (fallbackMessage && (isRateLimitError(err) || attemptedAi)) {
      const localReply = await buildLocalFallbackReply(
        fallbackMessage,
        fallbackDirectoryText,
        fallbackWeatherSummary,
        fallbackLanguage
      );
      return res.status(200).json({
        reply: localReply,
        text: localReply,
        provider: 'local-fallback',
        model: 'camgo-local-directory',
        source: 'camgo-local-directory',
        projectId: 'camgo-prod',
        webSearchUsed: false,
        webQueries: [],
        groundingSources: [],
        toolsUsed: ['local_directory', 'open_meteo_weather'],
      });
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(status).json({
      error: safePublicError('Unexpected error while processing AI chat request.'),
    });
  }
}
