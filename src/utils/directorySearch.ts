/**
 * Offline-first, zero-dependency search, bilingual EN/BM synonym map,
 * Damerau-Levenshtein fuzzy matcher, and relevance ranking for CamGo Directory.
 */

export interface SearchableDirectoryItem {
  id: string;
  name: string;
  nameBm?: string;
  township?: string;
  location?: string;
  category?: string;
  subCategory?: string;
  subCategoryLabel?: string;
  description?: string;
  descriptionBm?: string;
  tags?: string[];
  contact?: string;
  priceRange?: string;
}

export type DirectoryMatchType =
  | 'prefix'
  | 'word_start'
  | 'synonym'
  | 'contains'
  | 'fuzzy'
  | 'secondary';

export interface DirectorySearchMatch<T extends SearchableDirectoryItem> {
  item: T;
  score: number;
  matchType: DirectoryMatchType;
  correction?: string;
  synonymLabel?: string;
}

export interface DirectorySearchHelperLine {
  kind: 'synonym' | 'fuzzy';
  queryTerm: string;
  suggestedTerm: string;
  label: string;
  labelBm: string;
}

export interface DirectorySearchResult<T extends SearchableDirectoryItem> {
  items: T[];
  matches: DirectorySearchMatch<T>[];
  helperLine: DirectorySearchHelperLine | null;
}

interface SynonymGroup {
  canonical: string;
  canonicalBm: string;
  /** Phrases that trigger this intent when typed by the user */
  triggers: string[];
  /** Expanded keywords matched against listing category/tags/name */
  targets: string[];
}

const SYNONYM_GROUPS: SynonymGroup[] = [
  {
    canonical: 'restaurant',
    canonicalBm: 'restoran',
    triggers: [
      'kedai makan',
      'makan',
      'restoran',
      'warung',
      'gerai',
      'restaurant',
      'eatery',
      'food',
      'dining',
      'steamboat',
      'stimbot',
      'mamak',
      'makanan',
    ],
    targets: [
      'restaurant',
      'restoran',
      'cafe',
      'eatery',
      'food',
      'dining',
      'steamboat',
      'stimbot',
      'mamak',
      'warung',
      'gerai',
      'makan',
      'food_beverages',
      'scones',
      'nasi',
      'noodle',
      'grill',
      'bbq',
      'bistro',
      'kitchen',
      'halal',
    ],
  },
  {
    canonical: 'hotel',
    canonicalBm: 'penginapan',
    triggers: [
      'hotel',
      'penginapan',
      'bilik',
      'resort',
      'chalet',
      'homestay',
      'inap desa',
      'stay',
      'apartment',
      'accommodation',
      'lodge',
      'villa',
      'guesthouse',
    ],
    targets: [
      'hotel',
      'apartment',
      'homestay',
      'inap desa',
      'accommodation',
      'resort',
      'lodge',
      'villa',
      'chalet',
      'stay',
      'guesthouse',
      'inn',
      'suite',
      'penginapan',
    ],
  },
  {
    canonical: 'cafe',
    canonicalBm: 'kafe',
    triggers: ['kedai kopi', 'kopitiam', 'kopi', 'teh', 'coffee', 'tea', 'tea house', 'cafe', 'kafe'],
    targets: ['cafe', 'kafe', 'coffee', 'kopi', 'kopitiam', 'tea', 'teh', 'tea house', 'bakery', 'scone', 'espresso'],
  },
  {
    canonical: 'pharmacy',
    canonicalBm: 'farmasi',
    triggers: ['farmasi', 'klinik', 'ubat', 'pharmacy', 'clinic', 'medical', 'hospital', 'doktor', 'doctor'],
    targets: ['pharmacy', 'farmasi', 'clinic', 'klinik', 'medical', 'hospital', 'health', 'kesihatan', 'ubat', 'doctor', 'poliklinik'],
  },
  {
    canonical: 'workshop',
    canonicalBm: 'bengkel',
    triggers: [
      'bengkel',
      'kedai motor',
      'servis motor',
      'baiki motor',
      'motor shop',
      'motor repair',
      'workshop',
      'mechanic',
      'mekanik',
      'servis kereta',
      'tayar',
    ],
    targets: [
      'motor shop',
      'motor repair',
      'workshop',
      'bengkel',
      'mechanic',
      'mekanik',
      'repair',
      'servis',
      'service',
      'tyre',
      'tayar',
      'transport',
      'mobility',
      'auto',
      'motorbike',
      'scooter',
      'garage',
      'automotive',
    ],
  },
  {
    canonical: 'market',
    canonicalBm: 'pasar',
    triggers: ['pasar malam', 'pasar', 'night market', 'market', 'bazar', 'bazaar'],
    targets: ['market', 'pasar', 'night market', 'pasar malam', 'bazaar', 'bazar', 'keafarm', 'vegetable', 'produce'],
  },
  {
    canonical: 'petrol station',
    canonicalBm: 'stesen minyak',
    triggers: ['stesen minyak', 'minyak', 'petrol', 'petrol station', 'fuel', 'gas station'],
    targets: ['petrol station', 'stesen minyak', 'petrol', 'fuel', 'gas station', 'shell', 'petronas', 'caltex', 'bhp', 'ev charging'],
  },
  {
    canonical: 'farm',
    canonicalBm: 'ladang',
    triggers: ['farm', 'ladang', 'kebun', 'strawberry', 'strawberi', 'garden', 'taman'],
    targets: ['farm', 'ladang', 'kebun', 'garden', 'strawberry', 'strawberi', 'lavender', 'cactus', 'bee', 'honey', 'flora', 'agro', 'tea plantation'],
  },
  {
    canonical: 'mosque',
    canonicalBm: 'masjid / surau',
    triggers: ['surau', 'masjid', 'mosque', 'prayer room', 'musolla'],
    targets: ['mosque', 'masjid', 'surau', 'prayer room', 'prayer', 'musolla', 'jumaat', 'islam'],
  },
];

// Flatten triggers sorted longest-first so multi-word phrases ("kedai makan") win over single words ("makan")
const SORTED_SYNONYM_TRIGGERS = SYNONYM_GROUPS.flatMap((group) =>
  group.triggers.map((trigger) => ({ trigger, group }))
).sort((a, b) => b.trigger.length - a.trigger.length);

export function normalizeSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2018\u2019'`]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeWords(raw: string): string[] {
  const norm = normalizeSearchText(raw);
  if (!norm) return [];
  return norm
    .split(/[\s-]+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/**
 * Zero-dependency Damerau-Levenshtein edit distance (optimal string alignment).
 * Treats adjacent transpositions ("brinchnag" -> "brinchang") as cost 1.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1); // transposition
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

function getMaxFuzzyDistance(queryLen: number): number {
  if (queryLen < 4) return 0;
  if (queryLen <= 5) return 1;
  return 2;
}

function findMatchingSynonymGroup(normQuery: string): { trigger: string; group: SynonymGroup } | null {
  if (!normQuery) return null;
  for (const entry of SORTED_SYNONYM_TRIGGERS) {
    if (normQuery === entry.trigger) {
      return entry;
    }
  }
  // Allow multi-word phrase containing exact trigger word boundaries (e.g. "kedai makan tanah rata")
  for (const entry of SORTED_SYNONYM_TRIGGERS) {
    if (entry.trigger.includes(' ') && normQuery.includes(entry.trigger)) {
      return entry;
    }
  }
  return null;
}

function buildTargetHaystack(item: SearchableDirectoryItem): string {
  const parts: string[] = [
    item.name || '',
    item.nameBm || '',
    item.category || '',
    item.subCategory || '',
    item.subCategoryLabel || '',
    ...(Array.isArray(item.tags) ? item.tags : []),
  ];
  return normalizeSearchText(parts.join(' '));
}

function matchesSynonymTargets(item: SearchableDirectoryItem, group: SynonymGroup): boolean {
  const haystack = buildTargetHaystack(item);
  if (!haystack) return false;
  const tokens = new Set(tokenizeWords(haystack));
  return group.targets.some((target) => {
    const normT = normalizeSearchText(target);
    if (!normT) return false;
    if (normT.includes(' ') || normT.includes('_')) {
      return haystack.includes(normT.replace(/_/g, ' '));
    }
    return tokens.has(normT) || (normT.length >= 5 && haystack.includes(normT));
  });
}

/**
 * Checks whether a single word token fuzzily matches the query.
 * Returns the original (display-cased) candidate word if matched, otherwise null.
 */
function findBestFuzzyToken(
  normQuery: string,
  candidates: string[]
): { word: string; distance: number } | null {
  const maxDist = getMaxFuzzyDistance(normQuery.length);
  if (maxDist === 0) return null;

  let best: { word: string; distance: number } | null = null;
  for (const rawWord of candidates) {
    const cleanRaw = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    const normWord = normalizeSearchText(cleanRaw);
    if (!normWord || normWord.length < 3) continue;
    // Skip wildly different word lengths immediately
    if (Math.abs(normWord.length - normQuery.length) > maxDist) continue;
    // Avoid fuzzy false positives on completely unrelated short words
    if (normQuery.length <= 5 && normWord[0] !== normQuery[0] && damerauLevenshtein(normQuery, normWord) > 1) {
      continue;
    }
    const dist = damerauLevenshtein(normQuery, normWord);
    if (dist > 0 && dist <= maxDist) {
      if (!best || dist < best.distance) {
        best = { word: cleanRaw, distance: dist };
      }
    }
  }
  return best;
}

export function searchDirectoryPlaces<T extends SearchableDirectoryItem>(
  items: T[],
  rawQuery: string
): DirectorySearchResult<T> {
  const trimmed = rawQuery.trim();
  const normQuery = normalizeSearchText(trimmed);
  if (!normQuery) {
    return {
      items,
      matches: items.map((item) => ({ item, score: 0, matchType: 'prefix' as const })),
      helperLine: null,
    };
  }

  const queryLen = normQuery.length;
  const queryWords = tokenizeWords(normQuery);
  const synonymHit = findMatchingSynonymGroup(normQuery);
  const allowSubstring = queryLen >= 3;
  const allowFuzzy = queryLen >= 4;

  const matches: DirectorySearchMatch<T>[] = [];
  const fuzzyCorrectionCounts = new Map<string, number>();

  for (const item of items) {
    const nameNorm = normalizeSearchText(item.name || '');
    const nameBmNorm = normalizeSearchText(item.nameBm || '');
    const primaryNames = [nameNorm, nameBmNorm].filter(Boolean);
    const nameWords = Array.from(
      new Set([
        ...tokenizeWords(item.name || ''),
        ...tokenizeWords(item.nameBm || ''),
      ])
    );

    let bestScore = 0;
    let bestType: DirectoryMatchType | null = null;
    let correction: string | undefined;
    let synonymLabel: string | undefined;

    // 1. Place name starts with query (strict case-insensitive prefix)
    if (primaryNames.some((n) => n.startsWith(normQuery))) {
      bestScore = 1000;
      bestType = 'prefix';
    }
    // 2. Any word in place name starts with query (word-boundary prefix — safe for 1–2 char queries like "Ra")
    else if (
      queryWords.length === 1
        ? nameWords.some((w) => w.startsWith(normQuery))
        : queryWords.every((qw) => nameWords.some((w) => w.startsWith(qw)))
    ) {
      bestScore = 800;
      bestType = 'word_start';
    }
    // 3. Exact synonym / category intent match (e.g., "kedai makan" -> restaurants/cafes)
    else if (synonymHit && matchesSynonymTargets(item, synonymHit.group)) {
      bestScore = 650;
      bestType = 'synonym';
      synonymLabel = synonymHit.group.canonical;
    }
    // 4. Place name contains query (ONLY if query length >= 3)
    else if (allowSubstring && primaryNames.some((n) => n.includes(normQuery))) {
      bestScore = 500;
      bestType = 'contains';
    }
    // 5. Fuzzy / typo-tolerant match on place name or area/township (ONLY if query length >= 4)
    else if (allowFuzzy) {
      const displayTokens: string[] = [
        ...(item.name || '').split(/[\s\-/,()]+/),
        ...(item.nameBm || '').split(/[\s\-/,()]+/),
        ...(item.township || '').split(/[\s\-/,()]+/),
        ...(item.location || '').split(/[\s\-/,()]+/),
      ].filter(Boolean);

      const qToken = queryWords.length === 1 ? normQuery : queryWords[queryWords.length - 1];
      const fuzzy = findBestFuzzyToken(qToken, displayTokens);
      if (fuzzy) {
        bestScore = 350 - fuzzy.distance * 25;
        bestType = 'fuzzy';
        correction = fuzzy.word;
        fuzzyCorrectionCounts.set(fuzzy.word, (fuzzyCorrectionCounts.get(fuzzy.word) || 0) + 1);
      }
    }

    // 6. Secondary fields fallback (ONLY if query length >= 3, ranked below name/synonym/fuzzy)
    if (!bestType && allowSubstring) {
      const secondaryNorm = normalizeSearchText(
        [
          item.township || '',
          item.location || '',
          item.subCategoryLabel || '',
          item.description || '',
          item.descriptionBm || '',
          ...(Array.isArray(item.tags) ? item.tags : []),
        ].join(' ')
      );
      if (secondaryNorm.includes(normQuery)) {
        bestScore = 150;
        bestType = 'secondary';
      }
    }

    // Also allow exact township word-start match for multi-char queries >= 3 so typing "Bri" finds Brinchang area items
    if (!bestType && queryLen >= 3) {
      const areaWords = tokenizeWords(`${item.township || ''} ${item.location || ''}`);
      if (areaWords.some((w) => w.startsWith(normQuery))) {
        bestScore = 220;
        bestType = 'secondary';
      }
    }

    if (bestType) {
      matches.push({ item, score: bestScore, matchType: bestType, correction, synonymLabel });
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.item.name || '').localeCompare(b.item.name || '');
  });

  // Determine subtle helper line for synonym or typo correction
  let helperLine: DirectorySearchHelperLine | null = null;
  const hasSynonymMatch = matches.some((m) => m.matchType === 'synonym');
  const topFuzzyEntry = Array.from(fuzzyCorrectionCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  const hasExactOrWordStart = matches.some(
    (m) => m.matchType === 'prefix' || m.matchType === 'word_start' || m.matchType === 'contains'
  );

  if (synonymHit && hasSynonymMatch) {
    helperLine = {
      kind: 'synonym',
      queryTerm: synonymHit.trigger,
      suggestedTerm: synonymHit.group.canonical,
      label: `Showing results for "${synonymHit.group.canonical}" / "${synonymHit.trigger}"`,
      labelBm: `Memaparkan hasil untuk "${synonymHit.group.canonicalBm}" / "${synonymHit.trigger}"`,
    };
  } else if (topFuzzyEntry && (!hasExactOrWordStart || matches[0]?.matchType === 'fuzzy')) {
    const suggested = topFuzzyEntry[0];
    helperLine = {
      kind: 'fuzzy',
      queryTerm: trimmed,
      suggestedTerm: suggested,
      label: `Did you mean "${suggested}"?`,
      labelBm: `Adakah anda maksudkan "${suggested}"?`,
    };
  }

  return {
    items: matches.map((m) => m.item),
    matches,
    helperLine,
  };
}
