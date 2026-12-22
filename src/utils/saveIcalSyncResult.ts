/**
 * Transactional Client-Side iCal Sync Persistence Helper
 * Safely reconciles incoming iCal blocked dates against unit_availability/{unitCode}
 * without clobbering concurrent manual vendor edits.
 */
import { doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import { UNIT_AVAILABILITY_COLLECTION, normalizeUnitCode } from './unitAvailability';
import { reconcileUnitAvailabilityWithIcal, type ReconcileIcalResult } from './icalAvailabilitySync';

export async function applyIcalSyncToUnitAvailability(
  db: Firestore,
  params: {
    unitCode: string;
    incomingIcalDates: string[];
    icalUrl?: string | null;
  }
): Promise<ReconcileIcalResult> {
  const cleanCode = normalizeUnitCode(params.unitCode);
  if (!cleanCode) {
    throw new Error('Missing unitCode for iCal sync.');
  }

  const docRef = doc(db, UNIT_AVAILABILITY_COLLECTION, cleanCode);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(docRef);
    if (!snap.exists()) {
      throw new Error(`unit_availability/${cleanCode} does not exist.`);
    }

    const data = snap.data() || {};
    const currentBlockedDates = Array.isArray(data.blockedDates)
      ? data.blockedDates.filter((d: unknown): d is string => typeof d === 'string')
      : [];
    const previousIcalDates = Array.isArray(data.icalBlockedDates)
      ? data.icalBlockedDates.filter((d: unknown): d is string => typeof d === 'string')
      : [];

    const reconciled = reconcileUnitAvailabilityWithIcal({
      currentBlockedDates,
      previousIcalDates,
      incomingIcalDates: params.incomingIcalDates,
    });

    const updatePayload: Record<string, unknown> = {
      blockedDates: reconciled.blockedDates.slice(0, 366),
      icalBlockedDates: reconciled.icalBlockedDates.slice(0, 366),
      lastSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (params.icalUrl !== undefined) {
      updatePayload.icalUrl = params.icalUrl;
    }

    tx.update(docRef, updatePayload);
    return reconciled;
  });
}
