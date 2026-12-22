/**
 * Unit-Level Availability Utilities (Single-Document Firestore: `unit_availability/{unitCode}`)
 * Optimized for Firestore Spark quota: 1 read per unit lookup.
 */
import {
  doc,
  getDoc,
  updateDoc,
  arrayUnion,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';

import { expandStayNights, normalizeUnitCode } from './stayDates.js';

export { expandStayNights, normalizeUnitCode };

export const UNIT_AVAILABILITY_COLLECTION = 'unit_availability';

export interface UnitAvailabilityDoc {
  unitCode: string;
  vendorId: string;
  blockedDates: string[];
  pendingDates: string[];
  icalUrl: string | null;
  icalBlockedDates: string[];
  lastSyncedAt?: unknown;
  lastPendingAt?: unknown;
  updatedAt?: unknown;
}

export interface AvailabilityConflictResult {
  hasConflict: boolean;
  blockedConflicts: string[];
  pendingConflicts: string[];
  nights: string[];
}

export type HoldPendingFailureReason =
  | 'overlap'
  | 'invalid-dates'
  | 'missing-unit'
  | 'not-initialized'
  | 'limit-exceeded'
  | 'write-failed';

export interface HoldPendingResult {
  ok: boolean;
  reason?: HoldPendingFailureReason;
  error?: string;
  conflicts?: AvailabilityConflictResult;
  nights?: string[];
}

/**
 * Checks requested stay nights against confirmed/iCal blocked dates and pending guest holds.
 */
export function findAvailabilityConflicts(
  nights: string[],
  blockedDates: string[] = [],
  pendingDates: string[] = []
): AvailabilityConflictResult {
  const blockedSet = new Set(blockedDates);
  const pendingSet = new Set(pendingDates);

  const blockedConflicts: string[] = [];
  const pendingConflicts: string[] = [];

  for (const night of nights) {
    if (blockedSet.has(night)) {
      blockedConflicts.push(night);
    } else if (pendingSet.has(night)) {
      pendingConflicts.push(night);
    }
  }

  return {
    hasConflict: blockedConflicts.length > 0 || pendingConflicts.length > 0,
    blockedConflicts,
    pendingConflicts,
    nights,
  };
}

/**
 * Places a signed-in guest "Lock Room" pending hold on unit_availability/{unitCode}.
 * Spark-safe: 1 read + 1 update touching ONLY pendingDates and lastPendingAt.
 */
export async function holdPendingDatesForUnit(
  db: Firestore,
  params: {
    unitCode: string;
    checkInISO: string;
    checkOutISO: string;
  }
): Promise<HoldPendingResult> {
  const cleanCode = normalizeUnitCode(params.unitCode);
  if (!cleanCode) {
    return { ok: false, reason: 'missing-unit', error: 'Missing unit code.' };
  }

  const nights = expandStayNights(params.checkInISO, params.checkOutISO);
  if (!nights || nights.length === 0) {
    return {
      ok: false,
      reason: 'invalid-dates',
      error: 'Check-out date must be after check-in date.',
    };
  }

  if (nights.length > 60) {
    return {
      ok: false,
      reason: 'limit-exceeded',
      error: 'Maximum stay hold length is 60 nights.',
    };
  }

  const docRef = doc(db, UNIT_AVAILABILITY_COLLECTION, cleanCode);
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return {
      ok: false,
      reason: 'not-initialized',
      error: `Availability calendar is not initialized for unit ${cleanCode} yet.`,
    };
  }

  const data = snap.data() || {};
  const blockedDates = Array.isArray(data.blockedDates)
    ? data.blockedDates.filter((d: unknown): d is string => typeof d === 'string')
    : [];
  const pendingDates = Array.isArray(data.pendingDates)
    ? data.pendingDates.filter((d: unknown): d is string => typeof d === 'string')
    : [];

  const conflicts = findAvailabilityConflicts(nights, blockedDates, pendingDates);
  if (conflicts.hasConflict) {
    const parts: string[] = [];
    if (conflicts.blockedConflicts.length > 0) {
      parts.push(`booked (${conflicts.blockedConflicts.join(', ')})`);
    }
    if (conflicts.pendingConflicts.length > 0) {
      parts.push(`held pending payment (${conflicts.pendingConflicts.join(', ')})`);
    }
    return {
      ok: false,
      reason: 'overlap',
      error: `Selected dates conflict with ${parts.join(' and ')}. Please choose different dates.`,
      conflicts,
      nights,
    };
  }

  if (pendingDates.length + nights.length > 60) {
    return {
      ok: false,
      reason: 'limit-exceeded',
      error: 'Too many pending holds currently active for this unit. Please try again later.',
      nights,
    };
  }

  try {
    await updateDoc(docRef, {
      pendingDates: arrayUnion(...nights),
      lastPendingAt: serverTimestamp(),
    });
    return { ok: true, nights };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to hold selected dates.';
    return { ok: false, reason: 'write-failed', error: message, nights };
  }
}
