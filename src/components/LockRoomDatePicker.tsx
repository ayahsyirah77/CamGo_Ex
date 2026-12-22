/**
 * Guest "Lock Room" Unit Code & Availability Date Picker
 * - Displays unit codes ONLY (e.g. CH-1, CH-2) with no property name or bed/bath clutter.
 * - Reads `unit_availability/{unitCode}` once per unit selection (1 Firestore read).
 * - Keeps "More Information" button strictly BEFORE the "Pay" button.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc, type Firestore } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, Info, Loader2, Lock } from 'lucide-react';
import {
  UNIT_AVAILABILITY_COLLECTION,
  expandStayNights,
  findAvailabilityConflicts,
  holdPendingDatesForUnit,
  normalizeUnitCode,
} from '../utils/unitAvailability';
import { TravelDateRangePopover } from './TravelDateRangePopover';

export interface LockRoomDatePickerProps {
  db: Firestore;
  unitCodes: string[];
  initialUnitCode?: string;
  isSubmitting?: boolean;
  onMoreInfo: () => void;
  onProceedToPay: (payload: {
    unitCode: string;
    checkInISO: string;
    checkOutISO: string;
    nights: string[];
  }) => void;
}

export const LockRoomDatePicker: React.FC<LockRoomDatePickerProps> = ({
  db,
  unitCodes,
  initialUnitCode,
  isSubmitting = false,
  onMoreInfo,
  onProceedToPay,
}) => {
  const sanitizedCodes = useMemo(
    () => Array.from(new Set(unitCodes.map((c) => normalizeUnitCode(c)).filter(Boolean))),
    [unitCodes]
  );

  const [selectedUnitCode, setSelectedUnitCode] = useState<string>(() => {
    const normalizedInitial = normalizeUnitCode(initialUnitCode);
    return normalizedInitial && sanitizedCodes.includes(normalizedInitial)
      ? normalizedInitial
      : sanitizedCodes[0] || '';
  });
  const [checkInISO, setCheckInISO] = useState<string>('');
  const [checkOutISO, setCheckOutISO] = useState<string>('');

  const [blockedDates, setBlockedDates] = useState<string[]>([]);
  const [pendingDates, setPendingDates] = useState<string[]>([]);
  const [isLoadingAvailability, setIsLoadingAvailability] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!sanitizedCodes.includes(selectedUnitCode)) {
      setSelectedUnitCode(sanitizedCodes[0] || '');
    }
  }, [sanitizedCodes, selectedUnitCode]);

  // Fetch unit_availability/{unitCode} once per unit selection (1 read)
  useEffect(() => {
    if (!selectedUnitCode || !db) {
      setBlockedDates([]);
      setPendingDates([]);
      return;
    }

    let cancelled = false;
    setIsLoadingAvailability(true);
    setActionError(null);

    getDoc(doc(db, UNIT_AVAILABILITY_COLLECTION, selectedUnitCode))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() || {};
          setBlockedDates(
            Array.isArray(data.blockedDates)
              ? data.blockedDates.filter((d: unknown): d is string => typeof d === 'string')
              : []
          );
          setPendingDates(
            Array.isArray(data.pendingDates)
              ? data.pendingDates.filter((d: unknown): d is string => typeof d === 'string')
              : []
          );
        } else {
          setBlockedDates([]);
          setPendingDates([]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActionError(`Unable to check live availability for ${selectedUnitCode}.`);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAvailability(false);
      });

    return () => {
      cancelled = true;
    };
  }, [db, selectedUnitCode]);

  const stayEvaluation = useMemo(() => {
    if (!checkInISO || !checkOutISO) {
      return { valid: false as const, nights: [] as string[], conflicts: null };
    }
    const nights = expandStayNights(checkInISO, checkOutISO);
    if (!nights || nights.length === 0) {
      return { valid: false as const, nights: [] as string[], conflicts: null };
    }
    const conflicts = findAvailabilityConflicts(nights, blockedDates, pendingDates);
    return { valid: true as const, nights, conflicts };
  }, [checkInISO, checkOutISO, blockedDates, pendingDates]);

  const hasConflict = Boolean(stayEvaluation.conflicts?.hasConflict);
  const canPay =
    Boolean(selectedUnitCode) &&
    stayEvaluation.valid &&
    !hasConflict &&
    !isLoadingAvailability &&
    !isHolding &&
    !isSubmitting;

  const handlePayClick = async () => {
    if (!canPay) return;
    setActionError(null);
    setIsHolding(true);
    try {
      const holdRes = await holdPendingDatesForUnit(db, {
        unitCode: selectedUnitCode,
        checkInISO,
        checkOutISO,
      });
      if (!holdRes.ok) {
        if (holdRes.reason === 'overlap') {
          setActionError(
            holdRes.error ||
              `Unit ${selectedUnitCode} was just booked or held for those dates. Please choose different dates.`
          );
          if (holdRes.conflicts) {
            setBlockedDates((prev) =>
              Array.from(new Set([...prev, ...holdRes.conflicts!.blockedConflicts]))
            );
            setPendingDates((prev) =>
              Array.from(new Set([...prev, ...holdRes.conflicts!.pendingConflicts]))
            );
          }
        } else {
          setActionError(holdRes.error || 'Selected dates are no longer available.');
        }
        return;
      }
      onProceedToPay({
        unitCode: selectedUnitCode,
        checkInISO,
        checkOutISO,
        nights: holdRes.nights || stayEvaluation.nights,
      });
    } finally {
      setIsHolding(false);
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-3 text-xs text-stone-100">
      {/* Unit Code Dropdown (unit codes only) */}
      <div>
        <label className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block mb-1">
          Select Unit Code
        </label>
        <select
          value={selectedUnitCode}
          onChange={(e) => {
            setSelectedUnitCode(e.target.value);
            setActionError(null);
          }}
          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs font-mono font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
        >
          {sanitizedCodes.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </div>

      {/* Mandatory Booking.com / Airbnb-style Travel Date Range Calendar Dropdown */}
      <TravelDateRangePopover
        checkInISO={checkInISO}
        checkOutISO={checkOutISO}
        blockedDates={blockedDates}
        pendingDates={pendingDates}
        isLoading={isLoadingAvailability}
        label="Select Travel Dates (Mandatory)"
        onChange={({ checkInISO: nextIn, checkOutISO: nextOut }) => {
          setCheckInISO(nextIn);
          setCheckOutISO(nextOut);
          setActionError(null);
        }}
      />

      {/* Availability Status / Conflict Breakdown */}
      {isLoadingAvailability && (
        <div className="flex items-center gap-2 text-[11px] text-stone-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
          <span>Checking live availability for {selectedUnitCode}...</span>
        </div>
      )}

      {!isLoadingAvailability && checkInISO && checkOutISO && !stayEvaluation.valid && (
        <div className="px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[11px] flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>Check-out date must be after check-in date.</span>
        </div>
      )}

      {!isLoadingAvailability && stayEvaluation.valid && hasConflict && stayEvaluation.conflicts && (
        <div className="px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[11px] space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-rose-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Date Conflict Detected</span>
          </div>
          {stayEvaluation.conflicts.blockedConflicts.length > 0 && (
            <p>
              <strong>Booked dates:</strong>{' '}
              {stayEvaluation.conflicts.blockedConflicts.join(', ')}
            </p>
          )}
          {stayEvaluation.conflicts.pendingConflicts.length > 0 && (
            <p>
              <strong>Pending hold dates:</strong>{' '}
              {stayEvaluation.conflicts.pendingConflicts.join(', ')}
            </p>
          )}
        </div>
      )}

      {!isLoadingAvailability && stayEvaluation.valid && !hasConflict && (
        <div className="px-3 py-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-[11px] flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          <span>
            {selectedUnitCode} available for {stayEvaluation.nights.length}{' '}
            {stayEvaluation.nights.length === 1 ? 'night' : 'nights'}.
          </span>
        </div>
      )}

      {actionError && (
        <div className="px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
          <span className="break-words">{actionError}</span>
        </div>
      )}

      {/* Action Buttons: More Information MUST appear BEFORE Pay */}
      <div className="flex flex-col sm:flex-row gap-2 pt-1">
        <button
          type="button"
          onClick={onMoreInfo}
          className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-teal-500/40 text-teal-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>More Information</span>
        </button>
        <button
          type="button"
          onClick={handlePayClick}
          disabled={!canPay}
          className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isHolding || isSubmitting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Locking Dates...</span>
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Pay</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
