import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

export interface UserPlaceRating {
  userId: string;
  stars: number;
  comment: string;
  updatedAt?: unknown;
}

export interface PlaceRatingStats {
  averageRating: number;
  ratingCount: number;
  ratings: UserPlaceRating[];
}

export interface PlaceRankable {
  id: string;
  name: string;
  category?: string;
  township?: string;
  averageRating?: number;
  ratingCount?: number;
  rating?: number;
  reviewsCount?: number;
}

export interface RankedPlaceEntry<T extends PlaceRankable = PlaceRankable> {
  place: T;
  averageRating: number;
  ratingCount: number;
  bayesianScore: number;
}

export interface BayesianRankOptions {
  globalMean?: number;
  minVotes?: number;
}

const MAX_COMMENT_LENGTH = 500;
const DEFAULT_GLOBAL_MEAN = 4.0;
const DEFAULT_MIN_VOTES = 10;

export async function submitPlaceRating(params: {
  placeId: string;
  userId: string;
  stars: number;
  comment?: string;
}): Promise<UserPlaceRating> {
  const cleanPlaceId = params.placeId.trim();
  const cleanUserId = params.userId.trim();
  if (!cleanPlaceId || !cleanUserId) {
    throw new Error('Both placeId and userId are required to submit a rating.');
  }

  const intStars = Math.round(Number(params.stars));
  if (!Number.isInteger(intStars) || intStars < 1 || intStars > 5) {
    throw new Error('Stars must be an integer between 1 and 5.');
  }

  const trimmedComment = (params.comment ?? '').trim().slice(0, MAX_COMMENT_LENGTH);
  const ratingRef = doc(db, 'places', cleanPlaceId, 'ratings', cleanUserId);

  await setDoc(ratingRef, {
    userId: cleanUserId,
    stars: intStars,
    comment: trimmedComment,
    updatedAt: serverTimestamp(),
  });

  return {
    userId: cleanUserId,
    stars: intStars,
    comment: trimmedComment,
  };
}

export async function getUserPlaceRating(
  placeId: string,
  userId: string
): Promise<UserPlaceRating | null> {
  const cleanPlaceId = placeId.trim();
  const cleanUserId = userId.trim();
  if (!cleanPlaceId || !cleanUserId) return null;

  try {
    const ratingRef = doc(db, 'places', cleanPlaceId, 'ratings', cleanUserId);
    const snap = await getDoc(ratingRef);
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const stars = Number(data.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return null;
    return {
      userId: typeof data.userId === 'string' ? data.userId : cleanUserId,
      stars,
      comment: typeof data.comment === 'string' ? data.comment : '',
      updatedAt: data.updatedAt,
    };
  } catch (err) {
    console.warn('[RatingsService] Could not fetch user rating:', err);
    return null;
  }
}

export async function getPlaceRatingStats(placeId: string): Promise<PlaceRatingStats> {
  const cleanPlaceId = placeId.trim();
  if (!cleanPlaceId) {
    return { averageRating: 0, ratingCount: 0, ratings: [] };
  }

  try {
    const ratingsRef = collection(db, 'places', cleanPlaceId, 'ratings');
    const snap = await getDocs(ratingsRef);
    const ratings: UserPlaceRating[] = [];
    let sum = 0;

    snap.docs.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const stars = Number(data.stars);
      if (!Number.isFinite(stars) || stars < 1 || stars > 5) return;
      const clampedStars = Math.max(1, Math.min(5, Math.round(stars)));
      sum += clampedStars;
      ratings.push({
        userId: typeof data.userId === 'string' ? data.userId : docSnap.id,
        stars: clampedStars,
        comment: typeof data.comment === 'string' ? data.comment : '',
        updatedAt: data.updatedAt,
      });
    });

    const ratingCount = ratings.length;
    const averageRating = ratingCount > 0 ? Number((sum / ratingCount).toFixed(2)) : 0;

    return {
      averageRating,
      ratingCount,
      ratings,
    };
  } catch (err) {
    console.warn('[RatingsService] Could not load rating stats for place:', cleanPlaceId, err);
    return { averageRating: 0, ratingCount: 0, ratings: [] };
  }
}

export function calculateBayesianScore(
  averageRating: number,
  ratingCount: number,
  globalMean: number = DEFAULT_GLOBAL_MEAN,
  minVotes: number = DEFAULT_MIN_VOTES
): number {
  const v = Number.isFinite(ratingCount) && ratingCount > 0 ? ratingCount : 0;
  const R = Number.isFinite(averageRating) && averageRating > 0 ? averageRating : 0;
  const C = Number.isFinite(globalMean) && globalMean > 0 ? globalMean : DEFAULT_GLOBAL_MEAN;
  const m = Number.isFinite(minVotes) && minVotes > 0 ? minVotes : DEFAULT_MIN_VOTES;

  if (v === 0) return 0;
  const score = (v * R + m * C) / (v + m);
  return Number(score.toFixed(4));
}

function computeGlobalMean(
  entries: Array<{ averageRating: number; ratingCount: number }>
): number {
  let weightedSum = 0;
  let totalVotes = 0;
  for (const item of entries) {
    if (item.ratingCount > 0 && item.averageRating > 0) {
      weightedSum += item.averageRating * item.ratingCount;
      totalVotes += item.ratingCount;
    }
  }
  return totalVotes > 0 ? Number((weightedSum / totalVotes).toFixed(3)) : DEFAULT_GLOBAL_MEAN;
}

export function rankPlacesByBayesianScore<T extends PlaceRankable>(
  places: T[],
  options: BayesianRankOptions = {}
): RankedPlaceEntry<T>[] {
  const normalized = (Array.isArray(places) ? places : []).map((place) => {
    const ratingCountRaw = place.ratingCount ?? place.reviewsCount ?? 0;
    const ratingCount = Number.isFinite(ratingCountRaw) && ratingCountRaw > 0 ? ratingCountRaw : 0;
    const averageRatingRaw = place.averageRating ?? place.rating ?? 0;
    const averageRating =
      ratingCount > 0 && Number.isFinite(averageRatingRaw) && averageRatingRaw > 0
        ? averageRatingRaw
        : 0;
    return { place, averageRating, ratingCount };
  });

  const globalMean =
    options.globalMean !== undefined && Number.isFinite(options.globalMean)
      ? options.globalMean
      : computeGlobalMean(normalized);
  const minVotes = options.minVotes ?? DEFAULT_MIN_VOTES;

  return normalized
    .map((item) => ({
      place: item.place,
      averageRating: Number(item.averageRating.toFixed(2)),
      ratingCount: item.ratingCount,
      bayesianScore: calculateBayesianScore(
        item.averageRating,
        item.ratingCount,
        globalMean,
        minVotes
      ),
    }))
    .sort((a, b) => {
      if (b.bayesianScore !== a.bayesianScore) return b.bayesianScore - a.bayesianScore;
      if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
      if (b.averageRating !== a.averageRating) return b.averageRating - a.averageRating;
      return a.place.name.localeCompare(b.place.name);
    });
}

export async function getRankedPlacesForCamgoAi<T extends PlaceRankable>(
  places: T[],
  options: BayesianRankOptions = {}
): Promise<RankedPlaceEntry<T>[]> {
  const safePlaces = Array.isArray(places) ? places : [];
  const hydrated = await Promise.all(
    safePlaces.map(async (place) => {
      const stats = await getPlaceRatingStats(place.id);
      if (stats.ratingCount > 0) {
        return {
          ...place,
          averageRating: stats.averageRating,
          ratingCount: stats.ratingCount,
        };
      }
      return {
        ...place,
        averageRating: place.averageRating ?? place.rating ?? 0,
        ratingCount: place.ratingCount ?? place.reviewsCount ?? 0,
      };
    })
  );

  return rankPlacesByBayesianScore(hydrated, options);
}
