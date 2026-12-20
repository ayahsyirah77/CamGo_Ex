import { Place, PlaceReview } from '../types';

export type ReviewConfidenceLabel =
  | 'Newly Listed'
  | 'Low Review Count'
  | 'Growing Reviews'
  | 'Well Reviewed';

export interface WeightedRatingStats {
  averageRating: number;
  recencyWeightedRating: number;
  weightedScore: number;
  reviewsCount: number;
  confidenceLabel: ReviewConfidenceLabel;
  highlights: string[];
  latestReviewAt?: string;
}

export interface RankedDirectoryPlace {
  place: Place;
  stats: WeightedRatingStats;
}

/** Prior confidence count so high-volume strong ratings outrank tiny samples (e.g., 100x 4.5 > 2x 5.0). */
const BAYESIAN_PRIOR_COUNT = 10;
/** Baseline prior mean rating on a 1..5 scale. */
const BAYESIAN_PRIOR_MEAN = 3.8;
/** Smooth recency half-life in days (~6 months). */
const RECENCY_HALF_LIFE_DAYS = 180;
/** Minimum weight kept for older reviews so long-standing quality still counts. */
const RECENCY_WEIGHT_FLOOR = 0.35;

/**
 * Safely extracts a timestamp in milliseconds from a PlaceReview.
 * Supports ISO createdAt, date string timestamp, or rev_<ms> IDs.
 */
export function parseReviewTimestampMs(review: PlaceReview & { createdAt?: string }, fallbackNowMs: number): number {
  const candidates = [review.createdAt, review.timestamp];
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const idMatch = typeof review.id === 'string' ? review.id.match(/(\d{13})/) : null;
  if (idMatch) {
    const idMs = Number(idMatch[1]);
    if (Number.isFinite(idMs) && idMs > 0) return idMs;
  }
  return fallbackNowMs;
}

/**
 * Computes anti-bias weighted rating metrics from genuine user-submitted reviews.
 * Combines average star rating, review volume (Bayesian shrinkage), and recency weighting.
 */
export function computeWeightedRatingStats(
  reviews: PlaceReview[] = [],
  nowMs: number = Date.now()
): WeightedRatingStats {
  const valid = (Array.isArray(reviews) ? reviews : []).filter((r) => {
    const rating = Number(r?.rating);
    return Number.isFinite(rating) && rating >= 1 && rating <= 5;
  });

  const count = valid.length;
  if (count === 0) {
    return {
      averageRating: 0,
      recencyWeightedRating: 0,
      weightedScore: 0,
      reviewsCount: 0,
      confidenceLabel: 'Newly Listed',
      highlights: [],
    };
  }

  let rawSum = 0;
  let weightedRatingSum = 0;
  let totalWeight = 0;
  let latestMs = 0;

  const scoredReviews = valid.map((r) => {
    const rating = Math.max(1, Math.min(5, Number(r.rating)));
    const tsMs = parseReviewTimestampMs(r as PlaceReview & { createdAt?: string }, nowMs);
    if (tsMs > latestMs) latestMs = tsMs;
    const ageDays = Math.max(0, (nowMs - tsMs) / (1000 * 60 * 60 * 24));
    const decay = Math.pow(0.5, ageDays / RECENCY_HALF_LIFE_DAYS);
    const weight = Math.max(RECENCY_WEIGHT_FLOOR, decay);

    rawSum += rating;
    weightedRatingSum += rating * weight;
    totalWeight += weight;

    return { review: r, rating, tsMs };
  });

  const averageRating = Number((rawSum / count).toFixed(2));
  const recencyWeightedRating = Number(
    (totalWeight > 0 ? weightedRatingSum / totalWeight : averageRating).toFixed(2)
  );
  const bayesianScore =
    (count / (count + BAYESIAN_PRIOR_COUNT)) * recencyWeightedRating +
    (BAYESIAN_PRIOR_COUNT / (count + BAYESIAN_PRIOR_COUNT)) * BAYESIAN_PRIOR_MEAN;
  const weightedScore = Number(bayesianScore.toFixed(3));

  let confidenceLabel: ReviewConfidenceLabel = 'Well Reviewed';
  if (count < 5) {
    confidenceLabel = 'Low Review Count';
  } else if (count < 10) {
    confidenceLabel = 'Growing Reviews';
  }

  // Pick up to 3 concise, high-signal user feedback snippets favoring recent positive reviews
  const highlights = scoredReviews
    .filter((entry) => typeof entry.review.comment === 'string' && entry.review.comment.trim().length > 0)
    .sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      return b.tsMs - a.tsMs;
    })
    .slice(0, 3)
    .map((entry) => entry.review.comment.trim().replace(/\s+/g, ' ').slice(0, 180));

  return {
    averageRating,
    recencyWeightedRating,
    weightedScore,
    reviewsCount: count,
    confidenceLabel,
    highlights,
    latestReviewAt: latestMs > 0 ? new Date(latestMs).toISOString() : undefined,
  };
}

/**
 * Ranks directory places in descending order by anti-bias Weighted Score,
 * then review count, then raw average rating.
 */
export function rankDirectoryPlaces(
  places: Place[],
  reviewsResolver?: (place: Place) => PlaceReview[],
  nowMs: number = Date.now()
): RankedDirectoryPlace[] {
  return (Array.isArray(places) ? places : [])
    .map((place) => {
      const reviews = reviewsResolver ? reviewsResolver(place) : place.reviews || [];
      const stats = computeWeightedRatingStats(reviews, nowMs);
      return { place, stats };
    })
    .sort((a, b) => {
      if (b.stats.weightedScore !== a.stats.weightedScore) {
        return b.stats.weightedScore - a.stats.weightedScore;
      }
      if (b.stats.reviewsCount !== a.stats.reviewsCount) {
        return b.stats.reviewsCount - a.stats.reviewsCount;
      }
      if (b.stats.averageRating !== a.stats.averageRating) {
        return b.stats.averageRating - a.stats.averageRating;
      }
      return (a.place.name || '').localeCompare(b.place.name || '');
    });
}

export interface CompactRankedDirectoryEntry {
  id: string;
  name: string;
  category: string;
  subCategory: string;
  township: string;
  description: string;
  priceRange?: string;
  operatingHours?: string;
  averageRating: number;
  recencyWeightedRating: number;
  weightedScore: number;
  reviewsCount: number;
  confidenceLabel: ReviewConfidenceLabel;
  highlights: string[];
}

/**
 * Builds a compact, verified directory snapshot ranked best-to-lowest
 * for /api/chat grounded recommendation responses.
 */
export function buildRankedDirectoryPayload(
  places: Place[],
  reviewsResolver?: (place: Place) => PlaceReview[],
  limit: number = 40
): CompactRankedDirectoryEntry[] {
  return rankDirectoryPlaces(places, reviewsResolver)
    .slice(0, limit)
    .map(({ place, stats }) => ({
      id: place.id,
      name: place.name,
      category: place.category,
      subCategory: place.subCategory,
      township: place.township,
      description: (place.description || '').slice(0, 180),
      priceRange: place.priceRange,
      operatingHours: place.operatingHours?.isOpen24Hours
        ? '24 hours'
        : place.operatingHours?.from && place.operatingHours?.to
          ? `${place.operatingHours.from} - ${place.operatingHours.to}`
          : undefined,
      averageRating: Number(stats.averageRating.toFixed(1)),
      recencyWeightedRating: stats.recencyWeightedRating,
      weightedScore: stats.weightedScore,
      reviewsCount: stats.reviewsCount,
      confidenceLabel: stats.confidenceLabel,
      highlights: stats.highlights,
    }));
}
