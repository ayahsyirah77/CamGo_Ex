import { useCallback, useEffect, useState } from 'react';
import {
  getRankedPlacesForCamgoAi,
  getUserPlaceRating,
  PlaceRankable,
  RankedPlaceEntry,
  UserPlaceRating,
} from '../services/ratingsService';

export interface UsePlaceRatingSyncOptions {
  placeId?: string | null;
  userId?: string | null;
  places: PlaceRankable[];
  minVotes?: number;
  globalMean?: number;
}

export function usePlaceRatingSync({
  placeId,
  userId,
  places,
  minVotes,
  globalMean,
}: UsePlaceRatingSyncOptions) {
  const [userRating, setUserRating] = useState<UserPlaceRating | null>(null);
  const [rankedPlaces, setRankedPlaces] = useState<RankedPlaceEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const refreshRankings = useCallback(async () => {
    if (!Array.isArray(places) || places.length === 0) {
      setRankedPlaces([]);
      return [];
    }
    setLoading(true);
    try {
      const ranked = await getRankedPlacesForCamgoAi(places, {
        minVotes,
        globalMean,
      });
      setRankedPlaces(ranked);
      return ranked;
    } finally {
      setLoading(false);
    }
  }, [places, minVotes, globalMean]);

  useEffect(() => {
    let active = true;
    async function loadUserRating() {
      if (!placeId || !userId) {
        if (active) setUserRating(null);
        return;
      }
      const existing = await getUserPlaceRating(placeId, userId);
      if (active) {
        setUserRating(existing);
      }
    }
    void loadUserRating();
    return () => {
      active = false;
    };
  }, [placeId, userId]);

  useEffect(() => {
    void refreshRankings();
  }, [refreshRankings]);

  const handleRatingSaved = useCallback(
    async (saved?: UserPlaceRating) => {
      if (saved) {
        setUserRating(saved);
      }
      await refreshRankings();
    },
    [refreshRankings]
  );

  return {
    userRating,
    rankedPlaces,
    loading,
    refreshRankings,
    handleRatingSaved,
  };
}
