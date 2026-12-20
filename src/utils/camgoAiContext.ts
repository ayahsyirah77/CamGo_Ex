import { RankedPlaceEntry } from '../services/ratingsService';

export interface FormatCamgoAiContextOptions {
  limit?: number;
  lang?: 'en' | 'ms' | 'bm';
  lowVolumeThreshold?: number;
}

export function formatRankedPlacesForCamgoAi(
  rankedPlaces: RankedPlaceEntry[],
  options: FormatCamgoAiContextOptions = {}
): string {
  const limit = options.limit ?? 10;
  const isMs = options.lang === 'ms' || options.lang === 'bm';
  const lowVolumeThreshold = options.lowVolumeThreshold ?? 3;

  const entries = (Array.isArray(rankedPlaces) ? rankedPlaces : []).slice(0, Math.max(0, limit));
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

    const tagSuffix = tags.length > 0 ? ` ${tags.join(' ')}` : '';
    const reviewsWord = isMs ? 'ulasan' : ratingCount === 1 ? 'review' : 'reviews';
    const avgDisplay = ratingCount > 0 ? averageRating.toFixed(1) : '0.0';
    const wrDisplay = bayesianScore.toFixed(2);

    return `${rankNum}. ${place.name} (id:${place.id}) | ${avgDisplay}/5 (${ratingCount} ${reviewsWord}) | WR:${wrDisplay}${tagSuffix}`;
  });

  const header = isMs
    ? '=== KONTEKS PENARAFAN DIREKTORI CAMGO (SKOR BERWAJARAN BAYESIAN, TERTINGGI KE TERENDAH) ===\nGunakan senarai rasmi ini sahaja. Jangan reka penarafan atau tempat. Tandakan tempat tiada/sedikit ulasan dengan jujur.'
    : '=== CAMGO DIRECTORY RANKINGS (BAYESIAN WEIGHTED, HIGHEST TO LOWEST) ===\nUse only these verified directory entries. Never fabricate ratings or places. Explicitly note [new] or [low volume] entries.';

  return `${header}\n${lines.join('\n')}`;
}
