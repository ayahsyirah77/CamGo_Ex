import { RankedPlaceEntry } from '../services/ratingsService';

export interface SearchablePlaceFields {
  id?: string;
  name?: string;
  nameBm?: string;
  summary?: string;
  description?: string;
  descriptionBm?: string;
  category?: string;
  subCategory?: string;
  subcategory?: string;
  township?: string;
  address?: string;
  location?: string;
  tags?: string[] | string;
}

export interface FormatCamgoAiContextOptions {
  limit?: number;
  lang?: 'en' | 'ms' | 'bm';
  lowVolumeThreshold?: number;
  userQuery?: string;
}

const QUERY_SYNONYMS: Record<string, string[]> = {
  satay: ['satay', 'sate'],
  sate: ['sate', 'satay'],
  steamboat: ['steamboat', 'stimbot', 'hotpot'],
  stimbot: ['stimbot', 'steamboat', 'hotpot'],
  hotpot: ['hotpot', 'steamboat', 'stimbot'],
  scone: ['scone', 'scones', 'skon'],
  scones: ['scones', 'scone', 'skon'],
  skon: ['skon', 'scone', 'scones'],
  coffee: ['coffee', 'kopi'],
  kopi: ['kopi', 'coffee'],
  tea: ['tea', 'teh'],
  teh: ['teh', 'tea'],
  restaurant: ['restaurant', 'restoran'],
  restoran: ['restoran', 'restaurant'],
  cafe: ['cafe', 'cafes', 'kafe'],
  cafes: ['cafes', 'cafe', 'kafe'],
  kafe: ['kafe', 'cafe', 'cafes'],
  bakery: ['bakery', 'cake', 'kek', 'pastry'],
  cake: ['cake', 'kek', 'bakery'],
  kek: ['kek', 'cake', 'bakery'],
  'street food': ['street food', 'night market', 'pasar malam'],
  'night market': ['night market', 'pasar malam', 'street food'],
  'pasar malam': ['pasar malam', 'night market', 'street food'],
  'food & beverages': ['food & beverages', 'food', 'dining', 'f&b'],
};

const QUERY_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'what', 'where', 'when', 'which', 'who', 'how', 'can', 'you', 'about', 'me',
  'in', 'at', 'of', 'to', 'on', 'is', 'it', 'my', 'any', 'please', 'show', 'list',
  'find', 'tell', 'give', 'best', 'top', 'good', 'nice', 'near', 'around',
  'recommend', 'recommended', 'suggest', 'suggestion', 'suggestions', 'place',
  'places', 'cameron', 'highlands', 'dir', 'directory',
  'yang', 'dan', 'untuk', 'dengan', 'dari', 'di', 'ke', 'pada', 'ini', 'itu',
  'apa', 'mana', 'bila', 'siapa', 'bagaimana', 'ada', 'nak', 'boleh', 'sila',
  'senarai', 'cari', 'cadang', 'cadangan', 'tempat', 'terbaik', 'bagus', 'dekat',
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildQueryTermGroups(userQuery: string): string[][] {
  const qLower = (userQuery || '').toLowerCase().trim();
  if (!qLower) return [];

  const groups: string[][] = [];
  const consumed = new Set<string>();

  const multiWordKeys = ['street food', 'night market', 'pasar malam', 'nasi lemak', 'roti canai', 'food & beverages'];
  for (const phrase of multiWordKeys) {
    if (qLower.includes(phrase)) {
      groups.push(QUERY_SYNONYMS[phrase] || [phrase]);
      phrase.split(/\s+/).forEach((part) => consumed.add(part));
    }
  }

  const tokens = qLower
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !QUERY_STOP_WORDS.has(tok) && !consumed.has(tok));

  for (const tok of tokens) {
    const expanded = QUERY_SYNONYMS[tok] || [tok];
    const key = expanded.slice().sort().join('|');
    if (groups.some((g) => g.slice().sort().join('|') === key)) continue;
    groups.push(expanded);
  }

  return groups;
}

export function scorePlaceForQuery(
  place: SearchablePlaceFields | undefined | null,
  userQuery?: string
): number {
  if (!place || !userQuery || !userQuery.trim()) return 0;
  const groups = buildQueryTermGroups(userQuery);
  if (groups.length === 0) return 0;

  const tagsText = Array.isArray(place.tags)
    ? place.tags.join(' ')
    : typeof place.tags === 'string'
      ? place.tags
      : '';

  const nameBlob = `${place.name || ''} ${place.nameBm || ''}`.toLowerCase();
  const fullBlob = [
    place.name,
    place.nameBm,
    place.summary,
    place.description,
    place.descriptionBm,
    place.category,
    place.subCategory,
    place.subcategory,
    place.township,
    place.address,
    place.location,
    tagsText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!fullBlob) return 0;

  let score = 0;
  for (const group of groups) {
    let matchedInName = false;
    let matchedInFull = false;

    for (const variant of group) {
      const pattern = new RegExp(`\\b${escapeRegex(variant).replace(/\s+/g, '\\s+')}\\b`, 'i');
      if (pattern.test(nameBlob) || (variant.length >= 3 && nameBlob.includes(variant))) {
        matchedInName = true;
        matchedInFull = true;
        break;
      }
      if (pattern.test(fullBlob) || (variant.length >= 3 && fullBlob.includes(variant))) {
        matchedInFull = true;
      }
    }

    if (matchedInName) {
      score += 10;
    } else if (matchedInFull) {
      score += 4;
    }
  }

  return score;
}

/**
 * Scans the entire list for keyword matches BEFORE slicing, placing all matching
 * entries at the very top while preserving existing ranking within each tier.
 */
export function prioritizeEntriesForQuery<T>(
  entries: T[],
  userQuery: string | undefined,
  getPlace: (entry: T) => SearchablePlaceFields | undefined | null
): T[] {
  const list = Array.isArray(entries) ? entries : [];
  if (!userQuery || !userQuery.trim() || list.length === 0) {
    return list;
  }

  const matched: Array<{ entry: T; score: number; index: number }> = [];
  const remaining: T[] = [];

  list.forEach((entry, index) => {
    const score = scorePlaceForQuery(getPlace(entry), userQuery);
    if (score > 0) {
      matched.push({ entry, score, index });
    } else {
      remaining.push(entry);
    }
  });

  if (matched.length === 0) {
    return list;
  }

  matched.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return [...matched.map((m) => m.entry), ...remaining];
}

export function formatRankedPlacesForCamgoAi(
  rankedPlaces: Array<RankedPlaceEntry<any>>,
  optionsOrLimit: FormatCamgoAiContextOptions | number = {},
  userQueryArg?: string
): string {
  const options: FormatCamgoAiContextOptions =
    typeof optionsOrLimit === 'number'
      ? { limit: optionsOrLimit, userQuery: userQueryArg }
      : optionsOrLimit || {};

  const limit = Math.max(0, options.limit ?? 10);
  const isMs = options.lang === 'ms' || options.lang === 'bm';
  const lowVolumeThreshold = options.lowVolumeThreshold ?? 3;
  const userQuery = options.userQuery ?? userQueryArg;

  // Scan the ENTIRE rankedPlaces array for keyword matches BEFORE slicing to limit.
  const fullList = Array.isArray(rankedPlaces) ? rankedPlaces : [];
  const prioritized = prioritizeEntriesForQuery(fullList, userQuery, (entry) => entry?.place);
  const entries = prioritized.slice(0, limit);

  if (entries.length === 0) {
    return isMs
      ? 'Senarai Direktori CamGo (Skor Bayesian): Tiada tempat yang disahkan lagi.'
      : 'CamGo Directory Rankings (Bayesian Weighted): No verified places listed yet.';
  }

  const lines = entries.map((entry, idx) => {
    const { place, averageRating, ratingCount, bayesianScore } = entry;
    const rankNum = idx + 1;
    const tags: string[] = [];

    if (ratingCount === 0) {
      tags.push(isMs ? '[baru]' : '[new]');
    } else if (ratingCount <= lowVolumeThreshold) {
      tags.push(isMs ? '[ulasan sedikit]' : '[low volume]');
    }

    const metaParts = [
      place?.subCategory || place?.subcategory || place?.category,
      place?.township,
    ].filter(Boolean);
    const metaSuffix = metaParts.length > 0 ? ` [${metaParts.join(' · ')}]` : '';
    const tagSuffix = tags.length > 0 ? ` ${tags.join(' ')}` : '';
    const reviewsWord = isMs ? 'ulasan' : ratingCount === 1 ? 'review' : 'reviews';
    const avgDisplay = ratingCount > 0 ? averageRating.toFixed(1) : '0.0';
    const wrDisplay = bayesianScore.toFixed(2);

    return `${rankNum}. ${place.name} (id:${place.id})${metaSuffix} | ${avgDisplay}/5 (${ratingCount} ${reviewsWord}) | WR:${wrDisplay}${tagSuffix}`;
  });

  const header = isMs
    ? '=== KONTEKS PENARAFAN DIREKTORI CAMGO (SKOR BERWAJARAN BAYESIAN, TERTINGGI KE TERENDAH) ===\nGunakan senarai rasmi ini sahaja. Jangan reka penarafan atau tempat. Tandakan tempat tiada/sedikit ulasan dengan jujur.'
    : '=== CAMGO DIRECTORY RANKINGS (BAYESIAN WEIGHTED, HIGHEST TO LOWEST) ===\nUse only these verified directory entries. Never fabricate ratings or places. Explicitly note [new] or [low volume] entries.';

  return `${header}\n${lines.join('\n')}`;
}
