import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

export type PassportRankTitle =
  | 'Highland Legend'
  | 'Mist Explorer'
  | 'Trail Seeker'
  | 'Newcomer';

export interface ClaimArStampResult {
  alreadyCollected: boolean;
  newStarsTotal: number;
  newRank: PassportRankTitle;
}

export function calculateRank(stars: number): PassportRankTitle {
  const safeStars = Number.isFinite(stars) ? Math.max(0, Math.floor(stars)) : 0;
  if (safeStars >= 15) return 'Highland Legend';
  if (safeStars >= 8) return 'Mist Explorer';
  if (safeStars >= 3) return 'Trail Seeker';
  return 'Newcomer';
}

export async function claimArStamp(
  uid: string,
  stampId: string,
  starsReward: number,
  placeName?: string
): Promise<ClaimArStampResult> {
  const cleanUid = uid.trim();
  const cleanStampId = stampId.trim();
  if (!cleanUid) {
    throw new Error('User ID is required to claim an AR stamp.');
  }
  if (!cleanStampId) {
    throw new Error('Stamp ID is required to claim an AR stamp.');
  }

  const safeReward = Number.isFinite(starsReward)
    ? Math.max(0, Math.min(5, Math.round(starsReward)))
    : 0;
  const cleanPlaceName =
    typeof placeName === 'string' && placeName.trim() ? placeName.trim().slice(0, 160) : '';

  const userRef = doc(db, 'users', cleanUid);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    const data = snap.exists() ? (snap.data() as Record<string, unknown>) : {};

    const existingStampsRaw = data.visitedStamps;
    const existingStamps: string[] = Array.isArray(existingStampsRaw)
      ? existingStampsRaw.filter((s): s is string => typeof s === 'string')
      : [];

    const existingStarsRaw = Number(data.passportStars);
    const existingStars =
      Number.isFinite(existingStarsRaw) && existingStarsRaw >= 0
        ? Math.floor(existingStarsRaw)
        : 0;

    if (existingStamps.includes(cleanStampId)) {
      return {
        alreadyCollected: true,
        newStarsTotal: existingStars,
        newRank: calculateRank(existingStars),
      };
    }

    const updatedStamps = [...existingStamps, cleanStampId];
    const newStarsTotal = existingStars + safeReward;
    const newRank = calculateRank(newStarsTotal);

    const updatePayload: Record<string, unknown> = {
      visitedStamps: updatedStamps,
      passportStars: newStarsTotal,
      passportRank: newRank,
      lastStampAt: serverTimestamp(),
    };

    if (cleanPlaceName) {
      updatePayload.lastStampPlaceName = cleanPlaceName;
    }

    tx.set(userRef, updatePayload, { merge: true });

    return {
      alreadyCollected: false,
      newStarsTotal,
      newRank,
    };
  });
}
