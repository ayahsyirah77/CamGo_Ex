/**
 * Lightweight Booking.com / Airbnb-style Travel Date Range Calendar Popover
 * Zero third-party calendar dependencies.
 * Reuses expandStayNights and findAvailabilityConflicts from unitAvailability.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  X,
} from 'lucide-react';
import {
  expandStayNights,
  findAvailabilityConflicts,
} from '../utils/unitAvailability';
import { getMalaysiaPahangHoliday } from '../utils/malaysiaHolidays';

export interface TravelDateRangePopoverProps {
  checkInISO: string;
  checkOutISO: string;
  blockedDates?: string[];
  pendingDates?: string[];
  isLoading?: boolean;
  label?: string;
  onChange: (next: { checkInISO: string; checkOutISO: string }) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const RANGE_CONFLICT_MESSAGE =
  'Selected range includes booked dates. Please choose continuous available nights.';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthIdx: number, day: number): string {
  return `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`;
}

function formatDisplayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getMonthGrid(year: number, monthIdx: number): {
  title: string;
  leadingBlanks: number;
  daysInMonth: number;
} {
  const first = new Date(Date.UTC(year, monthIdx, 1));
  const title = first.toLocaleDateString('en-MY', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return {
    title,
    leadingBlanks: first.getUTCDay(),
    daysInMonth: new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate(),
  };
}

function addMonths(year: number, monthIdx: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, monthIdx + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

export const TravelDateRangePopover: React.FC<TravelDateRangePopoverProps> = ({
  checkInISO,
  checkOutISO,
  blockedDates = [],
  pendingDates = [],
  isLoading = false,
  label = 'Select Travel Dates (Mandatory)',
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const todayIso = useMemo(
    () => toIsoDate(now.getFullYear(), now.getMonth(), now.getDate()),
    [now]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(currentYear);
  const [viewMonth, setViewMonth] = useState(currentMonth);
  const [hoveredISO, setHoveredISO] = useState<string>('');
  const [rangeError, setRangeError] = useState<string | null>(null);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);
  const pendingSet = useMemo(() => new Set(pendingDates), [pendingDates]);

  const nightCount = useMemo(() => {
    if (!checkInISO || !checkOutISO) return 0;
    const nights = expandStayNights(checkInISO, checkOutISO);
    return nights ? nights.length : 0;
  }, [checkInISO, checkOutISO]);

  const selectedHolidays = useMemo(() => {
    if (!checkInISO || !checkOutISO) return [];
    const nights = expandStayNights(checkInISO, checkOutISO);
    if (!nights) return [];
    return nights
      .map((iso) => getMalaysiaPahangHoliday(iso))
      .filter((h): h is NonNullable<typeof h> => Boolean(h));
  }, [checkInISO, checkOutISO]);

  // Sync displayed start month to checkInISO when opening
  useEffect(() => {
    if (!isOpen) return;
    if (checkInISO) {
      const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(checkInISO);
      if (m) {
        const y = Number(m[1]);
        const mo = Number(m[2]) - 1;
        if (y > currentYear || (y === currentYear && mo >= currentMonth)) {
          setViewYear(y);
          setViewMonth(mo);
        }
      }
    }
  }, [isOpen, checkInISO, currentYear, currentMonth]);

  // Close on click-outside & Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setHoveredISO('');
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
      setHoveredISO('');
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);

  const isAtCurrentMonth = viewYear === currentYear && viewMonth === currentMonth;

  const handlePrevMonth = () => {
    if (isAtCurrentMonth) return;
    const prev = addMonths(viewYear, viewMonth, -1);
    if (prev.year < currentYear || (prev.year === currentYear && prev.month < currentMonth)) {
      return;
    }
    setViewYear(prev.year);
    setViewMonth(prev.month);
  };

  const handleNextMonth = () => {
    const next = addMonths(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.month);
  };

  const handleDayClick = (iso: string, disabled: boolean) => {
    if (disabled) return;
    setRangeError(null);

    // First click, completed range reset, or clicking on/before check-in
    if (!checkInISO || (checkInISO && checkOutISO) || iso <= checkInISO) {
      onChange({ checkInISO: iso, checkOutISO: '' });
      setHoveredISO('');
      return;
    }

    // Second click after checkInISO: validate continuous availability
    const nights = expandStayNights(checkInISO, iso);
    if (!nights || nights.length === 0) {
      setRangeError('Check-out date must be after check-in date.');
      return;
    }
    const conflicts = findAvailabilityConflicts(nights, blockedDates, pendingDates);
    if (conflicts.hasConflict) {
      setRangeError(RANGE_CONFLICT_MESSAGE);
      return;
    }

    onChange({ checkInISO, checkOutISO: iso });
    setHoveredISO('');
  };

  const handleClear = () => {
    setRangeError(null);
    setHoveredISO('');
    onChange({ checkInISO: '', checkOutISO: '' });
  };

  const triggerSummary = useMemo(() => {
    if (checkInISO && checkOutISO && nightCount > 0) {
      return `${formatDisplayDate(checkInISO)} → ${formatDisplayDate(checkOutISO)} · ${nightCount} ${
        nightCount === 1 ? 'night' : 'nights'
      }`;
    }
    if (checkInISO && !checkOutISO) {
      return `${formatDisplayDate(checkInISO)} → Select check-out`;
    }
    return 'Check-in — Check-out';
  }, [checkInISO, checkOutISO, nightCount]);

  // Active preview end date (desktop hover while picking check-out)
  const previewEndISO =
    checkInISO && !checkOutISO && hoveredISO && hoveredISO > checkInISO ? hoveredISO : '';
  const activeRangeEnd = checkOutISO || previewEndISO;

  const firstMonth = getMonthGrid(viewYear, viewMonth);
  const secondMonthCoords = addMonths(viewYear, viewMonth, 1);
  const secondMonth = getMonthGrid(secondMonthCoords.year, secondMonthCoords.month);

  const renderMonth = (
    year: number,
    monthIdx: number,
    grid: ReturnType<typeof getMonthGrid>,
    showOnMobile: boolean
  ) => (
    <div className={showOnMobile ? 'space-y-2' : 'hidden md:block space-y-2'}>
      <div className="text-center text-xs font-black text-white tracking-wide">
        {grid.title}
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-stone-500">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {Array.from({ length: grid.leadingBlanks }).map((_, idx) => (
          <div key={`blank-${year}-${monthIdx}-${idx}`} className="h-9" />
        ))}
        {Array.from({ length: grid.daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const iso = toIsoDate(year, monthIdx, day);
          const isPast = iso < todayIso;
          const isBlocked = blockedSet.has(iso);
          const isPending = !isBlocked && pendingSet.has(iso);
          const isDisabled = isPast || isBlocked || isPending;
          const holiday = getMalaysiaPahangHoliday(iso);

          const isStart = Boolean(checkInISO && iso === checkInISO);
          const isEnd = Boolean(checkOutISO && iso === checkOutISO);
          const isPreviewEnd = Boolean(!checkOutISO && previewEndISO && iso === previewEndISO);
          const isInRange = Boolean(
            checkInISO && activeRangeEnd && iso > checkInISO && iso < activeRangeEnd
          );

          const holidayLabel = holiday
            ? `${holiday.scope === 'pahang' ? 'Pahang Holiday' : 'Public Holiday'}: ${holiday.name}`
            : '';

          const tooltip = isBlocked
            ? holiday
              ? `Booked · ${holidayLabel}`
              : 'Booked'
            : isPending
            ? holiday
              ? `Pending hold · ${holidayLabel}`
              : 'Pending hold'
            : isPast
            ? holiday
              ? `Past date · ${holidayLabel}`
              : 'Past date'
            : isStart
            ? holiday
              ? `Check-in · ${holidayLabel}`
              : 'Check-in'
            : isEnd
            ? holiday
              ? `Check-out · ${holidayLabel}`
              : 'Check-out'
            : holiday
            ? holidayLabel
            : undefined;

          let dayClasses =
            'relative h-9 w-full flex items-center justify-center text-xs font-semibold transition-colors ';

          if (isStart || isEnd) {
            dayClasses += 'bg-emerald-500 text-stone-950 font-black rounded-full shadow-sm z-10 cursor-pointer';
          } else if (isPreviewEnd && !isDisabled) {
            dayClasses +=
              'bg-emerald-500/45 text-white font-bold rounded-full border border-emerald-400/70 cursor-pointer';
          } else if (isInRange && !isDisabled) {
            dayClasses += 'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35 cursor-pointer';
          } else if (isBlocked) {
            dayClasses +=
              'bg-rose-500/10 text-rose-400/80 line-through decoration-rose-400/70 rounded-lg cursor-not-allowed';
          } else if (isPending) {
            dayClasses +=
              'text-amber-300/90 rounded-lg cursor-not-allowed bg-[repeating-linear-gradient(135deg,rgba(245,158,11,0.22),rgba(245,158,11,0.22)_4px,rgba(245,158,11,0.06)_4px,rgba(245,158,11,0.06)_8px)]';
          } else if (isPast) {
            dayClasses += 'text-stone-600 cursor-not-allowed';
          } else {
            dayClasses += 'text-stone-200 hover:bg-stone-800 hover:text-white rounded-lg cursor-pointer';
          }

          // Subtle band wrapper behind start/end endpoints so the range connects cleanly
          const showBandLeft = Boolean(
            (isEnd || isPreviewEnd || isInRange) && checkInISO && activeRangeEnd && iso > checkInISO
          );
          const showBandRight = Boolean(
            (isStart || isInRange) && activeRangeEnd && iso < activeRangeEnd
          );

          return (
            <div key={iso} className="relative h-9 flex items-center justify-center">
              {showBandLeft && (
                <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-emerald-500/20" />
              )}
              {showBandRight && (
                <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-emerald-500/20" />
              )}
              <button
                type="button"
                disabled={isDisabled}
                title={tooltip}
                aria-label={`${formatDisplayDate(iso)}${tooltip ? ` (${tooltip})` : ''}`}
                onClick={() => handleDayClick(iso, isDisabled)}
                onMouseEnter={() => {
                  if (checkInISO && !checkOutISO && !isDisabled && iso > checkInISO) {
                    setHoveredISO(iso);
                  }
                }}
                className={dayClasses}
              >
                <span>{day}</span>
                {holiday && (
                  <span
                    className={`pointer-events-none absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full ${
                      isStart || isEnd
                        ? 'bg-stone-950'
                        : holiday.scope === 'pahang'
                        ? 'bg-amber-400'
                        : 'bg-fuchsia-400'
                    }`}
                  />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <label className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block">
        {label}
      </label>

      {/* Single rounded tappable trigger bar */}
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setRangeError(null);
        }}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          isOpen
            ? 'border-emerald-400 ring-1 ring-emerald-500/30'
            : 'border-stone-700 hover:border-emerald-500/60'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
          ) : (
            <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span
            className={`text-xs truncate ${
              checkInISO ? 'font-bold text-white' : 'font-medium text-stone-400'
            }`}
          >
            {triggerSummary}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${
            isOpen ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>

      {/* Popover: centered modal dialog via portal so parent overflow-y-auto / max-w-lg cards never clip it */}
      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[260] flex items-center justify-center p-3 sm:p-4">
            <div
              className="fixed inset-0 bg-black/75 backdrop-blur-xs"
              onClick={() => {
                setIsOpen(false);
                setHoveredISO('');
              }}
            />
            <div
              ref={popoverRef}
              role="dialog"
              aria-modal="true"
              aria-label="Choose check-in and check-out dates"
              onMouseLeave={() => setHoveredISO('')}
              className="relative z-10 w-full max-w-[360px] md:max-w-[600px] max-h-[88dvh] overflow-y-auto rounded-2xl bg-stone-950 border border-emerald-500/40 shadow-2xl p-4 sm:p-5 space-y-3"
            >
              {/* Header with Prev / Next month arrows */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-800">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  disabled={isAtCurrentMonth}
                  aria-label="Previous month"
                  className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 hover:bg-stone-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="text-[11px] font-bold text-stone-300 text-center">
                  {checkInISO && !checkOutISO
                    ? 'Now select your check-out date'
                    : checkInISO && checkOutISO
                    ? `${nightCount} ${nightCount === 1 ? 'night' : 'nights'} selected`
                    : 'Select your check-in date'}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Next month"
                    className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 hover:bg-stone-800 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      setHoveredISO('');
                    }}
                    aria-label="Close calendar"
                    className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

            {/* Selected holidays notice */}
            {selectedHolidays.length > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-fuchsia-950/40 border border-fuchsia-500/35 text-fuchsia-200 text-[11px] font-semibold">
                Public holiday rate applies:{' '}
                {selectedHolidays.map((h) => h.name).join(', ')}
              </div>
            )}

            {/* 1 month on mobile, 2 side-by-side months on desktop */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {renderMonth(viewYear, viewMonth, firstMonth, true)}
              {renderMonth(secondMonthCoords.year, secondMonthCoords.month, secondMonth, false)}
            </div>

            {/* Inline range conflict warning */}
            {rangeError && (
              <div className="px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[11px] flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                <span>{rangeError}</span>
              </div>
            )}

            {/* Legend & Footer Actions */}
            <div className="pt-2 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-[10px] text-stone-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  Selected
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-rose-500/35 border border-rose-500/50 inline-block" />
                  Booked
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-amber-500/35 border border-amber-500/50 inline-block" />
                  Pending hold
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-fuchsia-400 inline-block" />
                  Public holiday (MY/Pahang)
                </span>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-bold cursor-pointer"
                >
                  Clear dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setHoveredISO('');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-[11px] font-black cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
