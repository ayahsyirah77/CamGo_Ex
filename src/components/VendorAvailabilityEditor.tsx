/**
 * Vendor Unit-Level Availability Calendar Editor + Optional iCal (.ics) Sync
 * Strictly scoped to a single `unitCode` (`unit_availability/{unitCode}`).
 * Spark-safe: 1 Firestore read on mount/unit change; iCal sync updates state from API response JSON.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';
import type { Auth } from 'firebase/auth';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { UNIT_AVAILABILITY_COLLECTION, normalizeUnitCode } from '../utils/unitAvailability';

export interface VendorAvailabilityEditorProps {
  db: Firestore;
  auth: Auth;
  unitCode: string;
  vendorId: string;
  onSaved?: (blockedDates: string[]) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toIsoDate(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const VendorAvailabilityEditor: React.FC<VendorAvailabilityEditorProps> = ({
  db,
  auth,
  unitCode,
  vendorId,
  onSaved,
}) => {
  const cleanUnitCode = normalizeUnitCode(unitCode);
  const today = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed

  const [blockedSet, setBlockedSet] = useState<Set<string>>(() => new Set());
  const [pendingSet, setPendingSet] = useState<Set<string>>(() => new Set());
  const [icalUrl, setIcalUrl] = useState('');
  const [docExists, setDocExists] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Load unit_availability/{unitCode} once per unit change (1 read)
  useEffect(() => {
    if (!cleanUnitCode || !db) return;
    let cancelled = false;
    setIsLoading(true);
    setFeedback(null);

    getDoc(doc(db, UNIT_AVAILABILITY_COLLECTION, cleanUnitCode))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() || {};
          setDocExists(true);
          setBlockedSet(
            new Set(
              Array.isArray(data.blockedDates)
                ? data.blockedDates.filter((d: unknown): d is string => typeof d === 'string')
                : []
            )
          );
          setPendingSet(
            new Set(
              Array.isArray(data.pendingDates)
                ? data.pendingDates.filter((d: unknown): d is string => typeof d === 'string')
                : []
            )
          );
          setIcalUrl(typeof data.icalUrl === 'string' ? data.icalUrl : '');
        } else {
          setDocExists(false);
          setBlockedSet(new Set());
          setPendingSet(new Set());
          setIcalUrl('');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to load availability calendar.',
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [db, cleanUnitCode]);

  const monthLabel = useMemo(() => {
    return new Date(Date.UTC(viewYear, viewMonth, 1)).toLocaleDateString('en-MY', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDayWeekday; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIsoDate(viewYear, viewMonth, d), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleToggleDate = (iso: string) => {
    setFeedback(null);
    // Tapping a pending amber date promotes it to blocked on save
    if (pendingSet.has(iso)) {
      setPendingSet((prev) => {
        const next = new Set(prev);
        next.delete(iso);
        return next;
      });
      setBlockedSet((prev) => {
        const next = new Set(prev);
        next.add(iso);
        return next;
      });
      return;
    }

    setBlockedSet((prev) => {
      const next = new Set(prev);
      if (next.has(iso)) {
        next.delete(iso);
      } else {
        next.add(iso);
      }
      return next;
    });
  };

  const ensureUnitDocExists = async () => {
    if (docExists) return;
    const ownerId = auth.currentUser?.uid || vendorId;
    if (!ownerId) {
      throw new Error('Sign in required to initialize unit availability.');
    }
    const blockedDates = Array.from(blockedSet).sort().slice(0, 366);
    const pendingDates = Array.from(pendingSet).sort().slice(0, 60);
    await setDoc(
      doc(db, UNIT_AVAILABILITY_COLLECTION, cleanUnitCode),
      {
        unitCode: cleanUnitCode,
        vendorId: ownerId,
        blockedDates,
        pendingDates,
        icalUrl: icalUrl.trim() || null,
        icalBlockedDates: [],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    setDocExists(true);
  };

  const handleSave = async () => {
    if (!cleanUnitCode) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      const ownerId = auth.currentUser?.uid || vendorId;
      if (!ownerId) {
        throw new Error('Please sign in to save availability.');
      }
      const blockedDates = Array.from(blockedSet).sort().slice(0, 366);
      const pendingDates = Array.from(pendingSet).sort().slice(0, 60);
      const trimmedUrl = icalUrl.trim();
      if (trimmedUrl && !trimmedUrl.startsWith('https://')) {
        throw new Error('iCal URL must start with https://');
      }

      await setDoc(
        doc(db, UNIT_AVAILABILITY_COLLECTION, cleanUnitCode),
        {
          unitCode: cleanUnitCode,
          ...(docExists ? {} : { vendorId: ownerId, icalBlockedDates: [] }),
          blockedDates,
          pendingDates,
          icalUrl: trimmedUrl || null,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setDocExists(true);
      setFeedback({ type: 'ok', text: `Saved ${cleanUnitCode} availability (${blockedDates.length} blocked night(s)).` });
      onSaved?.(blockedDates);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save unit availability.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncIcal = async () => {
    if (!cleanUnitCode) return;
    const trimmedUrl = icalUrl.trim();
    if (!trimmedUrl.startsWith('https://')) {
      setFeedback({ type: 'error', text: 'Enter a valid HTTPS iCal (.ics) feed URL first.' });
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      setFeedback({ type: 'error', text: 'Please sign in to sync external iCal calendars.' });
      return;
    }

    setIsSyncing(true);
    setFeedback(null);
    try {
      await ensureUnitDocExists();
      const idToken = await user.getIdToken();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          purpose: 'ical-sync',
          unitCode: cleanUnitCode,
          icalUrl: trimmedUrl,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        eventCount?: number;
        addedCount?: number;
        removedCount?: number;
        blockedDates?: string[];
      };

      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || `iCal sync failed (HTTP ${res.status}).`);
      }

      if (Array.isArray(payload.blockedDates)) {
        setBlockedSet(new Set(payload.blockedDates));
        onSaved?.(payload.blockedDates);
      }

      setFeedback({
        type: 'ok',
        text: `Synced ${payload.eventCount ?? 0} event(s) — +${payload.addedCount ?? 0} added, -${payload.removedCount ?? 0} removed`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to sync iCal feed.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-stone-950/90 border border-teal-500/30 space-y-3 text-stone-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-teal-400 shrink-0" />
          <span className="text-xs font-black text-white truncate">
            Unit {cleanUnitCode} Calendar
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-semibold">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="w-2 h-2 rounded-sm bg-emerald-500/70" /> Open
          </span>
          <span className="inline-flex items-center gap-1 text-rose-300">
            <span className="w-2 h-2 rounded-sm bg-rose-500/80" /> Blocked
          </span>
          <span className="inline-flex items-center gap-1 text-amber-300">
            <span className="w-2 h-2 rounded-sm bg-amber-400/90" /> Pending
          </span>
        </div>
      </div>

      {/* Month navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handlePrevMonth}
          className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold text-white">{monthLabel}</span>
        <button
          type="button"
          onClick={handleNextMonth}
          className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
          aria-label="Next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Calendar grid */}
      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-stone-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-400" />
          <span>Loading {cleanUnitCode} dates...</span>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-stone-400">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label}>{label}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || cell.day === null) {
                return <div key={`empty-${idx}`} className="h-9" />;
              }
              const isBlocked = blockedSet.has(cell.iso);
              const isPending = !isBlocked && pendingSet.has(cell.iso);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleToggleDate(cell.iso!)}
                  title={
                    isBlocked
                      ? `${cell.iso} — Blocked (tap to open)`
                      : isPending
                      ? `${cell.iso} — Pending guest hold (tap to promote to blocked)`
                      : `${cell.iso} — Available (tap to block)`
                  }
                  className={`h-9 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    isBlocked
                      ? 'bg-rose-600/35 border-rose-500/60 text-rose-100 hover:bg-rose-600/50'
                      : isPending
                      ? 'bg-amber-500/30 border-amber-400/70 text-amber-100 hover:bg-amber-500/45'
                      : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-100 hover:bg-emerald-600/35'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional iCal Sync */}
      <div className="space-y-1.5 pt-2 border-t border-stone-800">
        <label className="text-[11px] font-bold text-stone-300 block">
          External Calendar / iCal URL (.ics)
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={icalUrl}
            onChange={(e) => setIcalUrl(e.target.value)}
            placeholder="https://www.airbnb.com/calendar/ical/..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-teal-500"
          />
          <button
            type="button"
            onClick={handleSyncIcal}
            disabled={isSyncing || isLoading}
            className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-teal-500/40 text-teal-200 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync iCal Now'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl text-[11px] font-semibold flex items-start gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
          )}
          <span className="break-words">{feedback.text}</span>
        </div>
      )}

      {/* Save Unit Button */}
      <button
        type="button"
        onClick={handleSave}
        disabled={isSaving || isLoading}
        className="w-full py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-stone-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow transition-colors disabled:opacity-50"
      >
        {isSaving ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Saving {cleanUnitCode}...</span>
          </>
        ) : (
          <>
            <Save className="w-3.5 h-3.5" />
            <span>Save {cleanUnitCode} Availability</span>
          </>
        )}
      </button>
    </div>
  );
};
