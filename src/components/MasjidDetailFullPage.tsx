import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  X,
  MapPin,
  Mountain,
  Clock,
  CheckCircle2,
  Navigation,
  Compass,
  Phone,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
  Bookmark,
  Calendar,
  RefreshCw,
  Star,
} from 'lucide-react';
import { Place, Language } from '../types';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import {
  isCurrentlyOpen,
  formatTimeTo12Hour,
  getTodayDaySchedule,
  getTodayDayName,
} from '../utils/highlandLogic';
import { FullPageModalBackdrop } from './ModalBackdropShell';
import { OperationalStatusBadges } from './OperationalStatusBadges';

export interface MasjidPrayerPayload {
  zone: string;
  region: string;
  date: string;
  hijri?: string | null;
  bearing?: string;
  source: string;
  fetchedAt?: string;
  prayerTimes: {
    imsak?: string;
    subuh: string;
    syuruk: string;
    dhuha?: string;
    zohor: string;
    asar: string;
    maghrib: string;
    isyak: string;
  };
}

export function isMasjidPlace(place: Place | null | undefined): boolean {
  if (!place) return false;
  return (
    place.category === 'masjid_surau' ||
    place.subCategory === 'masjid_surau' ||
    place.subCategory === 'jumaat_masjid' ||
    place.subCategory === 'other_surau'
  );
}

const to12HourDisplay = (time24: string) => {
  if (!time24 || !time24.includes(':')) return time24;
  const [h, m] = time24.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
};

interface MasjidDetailFullPageProps {
  place: Place | null;
  language: Language;
  onBack: () => void;
  onSelectPlaceForMap?: (place: Place) => void;
  isBookmarked?: boolean;
  onToggleBookmark?: (placeId: string) => void;
  livePrayerData?: MasjidPrayerPayload | null;
  onAddToItinerary?: (place: Place) => void;
  isInItinerary?: boolean;
  zIndexClass?: string;
}

export const MasjidDetailFullPage: React.FC<MasjidDetailFullPageProps> = ({
  place,
  language,
  onBack,
  onSelectPlaceForMap,
  isBookmarked = false,
  onToggleBookmark,
  livePrayerData: initialPrayerData = null,
  onAddToItinerary,
  isInItinerary = false,
  zIndexClass = 'z-[10010]',
}) => {
  const isBm = language === 'bm';
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [prayerData, setPrayerData] = useState<MasjidPrayerPayload | null>(initialPrayerData);
  const [isRefreshingPrayers, setIsRefreshingPrayers] = useState(false);

  useEffect(() => {
    if (initialPrayerData) {
      setPrayerData(initialPrayerData);
    }
  }, [initialPrayerData]);

  const fetchPrayerTimes = useCallback(async (forceRefresh = false) => {
    setIsRefreshingPrayers(true);
    try {
      const resp = await fetch(`/api/prayer-times${forceRefresh ? '?refresh=true' : ''}`);
      if (resp.ok) {
        const data: MasjidPrayerPayload = await resp.json();
        if (data?.prayerTimes?.subuh) {
          setPrayerData(data);
        }
      }
    } catch {
      // Non-fatal fallback
    } finally {
      setIsRefreshingPrayers(false);
    }
  }, []);

  useEffect(() => {
    if (!place) return;
    if (!initialPrayerData) {
      fetchPrayerTimes(false);
    }
  }, [place, initialPrayerData, fetchPrayerTimes]);

  useEffect(() => {
    if (!place) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onBack();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [place, onBack]);

  const { prayerRows, nextPrayerKey, nextPrayerCountdown } = useMemo(() => {
    const src = prayerData?.prayerTimes;
    const rows = [
      { key: 'subuh', label: 'Subuh', time24: src?.subuh || '' },
      { key: 'syuruk', label: 'Syuruk', time24: src?.syuruk || '' },
      { key: 'zohor', label: 'Zohor', time24: src?.zohor || '' },
      { key: 'asar', label: 'Asar', time24: src?.asar || '' },
      { key: 'maghrib', label: 'Maghrib', time24: src?.maghrib || '' },
      { key: 'isyak', label: 'Isyak', time24: src?.isyak || '' },
    ];

    const nowKl = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kuala_Lumpur' }));
    const nowMins = nowKl.getHours() * 60 + nowKl.getMinutes();

    let foundNext = '';
    let minDiff = Number.MAX_SAFE_INTEGER;
    rows.forEach((row) => {
      if (!row.time24 || !row.time24.includes(':')) return;
      const [hh, mm] = row.time24.split(':').map(Number);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) {
        let diff = hh * 60 + mm - nowMins;
        if (diff <= 0) diff += 24 * 60;
        if (diff < minDiff) {
          minDiff = diff;
          foundNext = row.key;
        }
      }
    });

    const hrsLeft = Math.floor(minDiff / 60);
    const minsLeft = minDiff % 60;
    const countdown =
      foundNext && minDiff < 24 * 60
        ? hrsLeft > 0
          ? `${hrsLeft}h ${minsLeft}m`
          : `${minsLeft}m`
        : '';

    return {
      prayerRows: rows.map((r) => ({
        ...r,
        displayTime: r.time24 ? to12HourDisplay(r.time24) : '--:--',
      })),
      nextPrayerKey: foundNext,
      nextPrayerCountdown: countdown,
    };
  }, [prayerData]);

  if (!place) return null;

  const isJumaat =
    place.subCategory === 'jumaat_masjid' ||
    place.tags?.some((t) => t.toLowerCase().includes('jumaat')) ||
    place.description.toLowerCase().includes('jumaat') ||
    place.description.toLowerCase().includes('friday');

  const openNow = isCurrentlyOpen(place.operatingHours);
  const todaySched = getTodayDaySchedule(place.operatingHours);
  const hasWeekly = Boolean(
    place.operatingHours?.weeklySchedule && place.operatingHours.weeklySchedule.length > 0
  );

  const primaryName = isBm && place.nameBm ? place.nameBm : place.name;
  const secondaryName =
    place.nameBm && place.nameBm.trim() !== place.name.trim()
      ? isBm
        ? place.name
        : place.nameBm
      : '';

  const primaryDesc = isBm && place.descriptionBm ? place.descriptionBm : place.description;
  const secondaryDesc =
    place.descriptionBm &&
    place.description &&
    place.descriptionBm.trim() !== place.description.trim()
      ? isBm
        ? place.description
        : place.descriptionBm
      : '';

  const hasValidCoords = Boolean(
    place.coordinates &&
      !Number.isNaN(Number(place.coordinates.lat)) &&
      !Number.isNaN(Number(place.coordinates.lng)) &&
      (Number(place.coordinates.lat) !== 0 || Number(place.coordinates.lng) !== 0)
  );

  const googleMapsUrl =
    place.googleMapsUrl ||
    (hasValidCoords
      ? `https://www.google.com/maps/dir/?api=1&destination=${place.coordinates.lat},${place.coordinates.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name} Cameron Highlands`)}`);

  const wazeUrl =
    place.wazeUrl ||
    (hasValidCoords
      ? `https://waze.com/ul?ll=${place.coordinates.lat},${place.coordinates.lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(`${place.name} Cameron Highlands`)}&navigate=yes`);

  const hasValidContact = Boolean(
    place.contact && place.contact.trim() !== '+' && place.contact.trim() !== '-' && place.contact.trim().length > 1
  );
  const hasValidWhatsapp = Boolean(
    place.whatsappNumber &&
      place.whatsappNumber.trim() !== '+' &&
      place.whatsappNumber.trim() !== '-' &&
      place.whatsappNumber.trim().length > 1
  );

  const handleCopyAddress = () => {
    const text = `${place.name}, ${place.location || `${place.township}, Cameron Highlands`}`;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2000);
    }
  };

  const viewContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={primaryName}
      className={`fixed inset-0 ${zIndexClass} bg-slate-950 text-stone-100 flex flex-col overflow-hidden animate-in fade-in duration-200`}
    >
      <FullPageModalBackdrop modalId="masjid" />

      <div className="relative z-10 w-full h-full flex flex-col min-h-0 overflow-hidden">
        {/* Sticky Top Navigation Header */}
        <header className="shrink-0 flex items-center justify-between gap-2.5 px-3.5 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] px-3 sm:px-3.5 rounded-xl bg-[#10241c] hover:bg-[#173328] text-stone-100 border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center gap-1.5 shrink-0 text-xs sm:text-sm font-bold"
            aria-label={isBm ? 'Kembali' : 'Back'}
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{isBm ? 'Kembali' : 'Back'}</span>
          </button>

          <div className="min-w-0 flex-1 text-center px-1">
            <div className="text-xs sm:text-sm font-heading font-extrabold text-white truncate">
              {primaryName}
            </div>
            <div className="text-[10px] sm:text-[11px] text-emerald-300/90 font-medium truncate flex items-center justify-center gap-1.5">
              <span>{place.township}</span>
              <span>•</span>
              <span>{isJumaat ? 'Solat Jumaat' : 'Surau Fardu'}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleBookmark && (
              <button
                type="button"
                onClick={() => onToggleBookmark(place.id)}
                aria-label={isBookmarked ? (isBm ? 'Buang simpanan' : 'Remove bookmark') : (isBm ? 'Simpan' : 'Bookmark')}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-[#10241c] hover:bg-[#173328] text-stone-100 border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center"
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    isBookmarked ? 'fill-emerald-400 text-emerald-400' : 'text-stone-300'
                  }`}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              aria-label={isBm ? 'Tutup' : 'Close'}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-4xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
            {/* Hero Image Banner */}
            <div className="relative h-56 sm:h-72 md:h-80 rounded-3xl overflow-hidden bg-stone-900 border border-white/10 shadow-2xl">
              <img
                src={safeSrc(place.imageUrl, DEFAULT_PLACE_IMAGE)}
                alt={primaryName}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_PLACE_IMAGE;
                }}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-black/30" />

              {/* Top Badges */}
              <div className="absolute top-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-md text-stone-100 text-[11px] font-bold border border-white/15 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{place.township}</span>
                  </span>
                  {place.elevation && (
                    <span className="px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-md text-emerald-300 text-[11px] font-mono font-bold border border-emerald-500/30 flex items-center gap-1">
                      <Mountain className="w-3.5 h-3.5" />
                      <span>{place.elevation}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide shadow-md ${
                      openNow
                        ? 'bg-emerald-600/90 text-white border border-emerald-400/40'
                        : 'bg-stone-900/90 text-stone-300 border border-stone-700'
                    }`}
                  >
                    {openNow ? (isBm ? 'Dibuka Sekarang' : 'Open Now') : (isBm ? 'Ditutup' : 'Closed')}
                  </span>
                  {isJumaat ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/90 text-white text-[11px] font-bold shadow-md flex items-center gap-1">
                      <span>🕌</span>
                      <span>Solat Jumaat</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-teal-600/90 text-white text-[11px] font-bold shadow-md">
                      Surau Fardu
                    </span>
                  )}
                </div>
              </div>

              {/* Hero Title Overlay */}
              <div className="absolute bottom-4 left-4 right-4 space-y-1">
                <h1 className="text-xl sm:text-2xl md:text-3xl font-heading font-black text-white leading-tight drop-shadow-md break-words">
                  {primaryName}
                </h1>
                {secondaryName && (
                  <p className="text-xs sm:text-sm text-stone-300 font-medium break-words">
                    {secondaryName}
                  </p>
                )}
                {place.reviewsCount > 0 && place.rating > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-black/70 backdrop-blur-md border border-white/10 text-xs mt-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span className="font-bold text-amber-300 tabular-nums">
                      {place.rating.toFixed(1)}
                    </span>
                    <span className="text-stone-300 tabular-nums">
                      ({place.reviewsCount} {isBm ? 'ulasan' : 'reviews'})
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Live JAKIM PHG06 Prayer Times Strip */}
            <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-emerald-950/85 via-stone-900/95 to-teal-950/85 border border-emerald-500/30 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold text-emerald-300">
                      {isBm ? 'Waktu Solat Hari Ini (JAKIM PHG06)' : "Today's Prayer Times (JAKIM PHG06)"}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-200">
                      {prayerData?.source || 'JAKIM PHG06'}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-400 mt-0.5">
                    Cameron Highlands
                    {prayerData?.date ? ` • ${prayerData.date}` : ''}
                    {prayerData?.hijri ? ` (${prayerData.hijri}H)` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {prayerData?.bearing && (
                    <div className="flex items-center gap-1.5 text-[11px] text-stone-200 font-mono bg-stone-900/90 px-2.5 py-1 rounded-lg border border-white/10">
                      <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Kiblat: {prayerData.bearing}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchPrayerTimes(true)}
                    disabled={isRefreshingPrayers}
                    title={isBm ? 'Muat semula waktu solat' : 'Refresh prayer times'}
                    className="p-2 rounded-lg bg-stone-900/90 hover:bg-stone-800 text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingPrayers ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {prayerRows.map((row) => {
                  const isNext = row.key === nextPrayerKey;
                  return (
                    <div
                      key={row.key}
                      className={`rounded-xl p-2.5 text-center transition-all ${
                        isNext
                          ? 'bg-emerald-900/65 border border-emerald-400/60 ring-1 ring-emerald-400/30'
                          : 'bg-stone-900/90 border border-emerald-500/20'
                      }`}
                    >
                      <div className="text-[11px] text-stone-300 font-medium">{row.label}</div>
                      <div className={`text-xs sm:text-sm font-bold font-mono mt-0.5 ${isNext ? 'text-white' : 'text-emerald-300'}`}>
                        {row.displayTime}
                      </div>
                      {isNext && nextPrayerCountdown && (
                        <div className="text-[10px] font-mono text-emerald-200 mt-0.5">
                          {isBm ? `±${nextPrayerCountdown}` : `in ${nextPrayerCountdown}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Operational Status & Description */}
            <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/85 border border-white/10 space-y-3.5 shadow-lg">
              <OperationalStatusBadges
                realTimeStatus={place.realTimeStatus}
                isClosed={!openNow}
                diyHarvestStatus={place.diyHarvestStatus}
                parkingStatus={place.parkingStatus}
                roomAvailabilityStatus={place.roomAvailabilityStatus}
                language={language}
              />

              <div className="space-y-2">
                <p className="text-sm sm:text-base text-stone-200 leading-relaxed break-words">
                  {primaryDesc}
                </p>
                {secondaryDesc && (
                  <p className="text-xs sm:text-sm text-stone-400 leading-relaxed italic break-words">
                    {secondaryDesc}
                  </p>
                )}
              </div>

              {place.tags && place.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {place.tags.map((tag, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 text-xs border border-emerald-500/25 flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{tag}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Address, Coordinates, Hours & Contact Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Address & Contact Card */}
              <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/85 border border-white/10 space-y-3.5 shadow-lg">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-[10px] uppercase tracking-wider text-stone-400 font-bold block">
                        {isBm ? 'Alamat & Lokasi' : 'Address & Location'}
                      </span>
                      <p className="text-xs sm:text-sm text-stone-100 leading-relaxed break-words mt-0.5">
                        {place.location || `${place.township}, Cameron Highlands`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="shrink-0 px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {copiedAddress ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">{isBm ? 'Disalin' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>{isBm ? 'Salin' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>

                {hasValidCoords && (
                  <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-xs font-mono text-cyan-300">
                    <span>
                      GPS: {Number(place.coordinates.lat).toFixed(5)}, {Number(place.coordinates.lng).toFixed(5)}
                    </span>
                  </div>
                )}

                {(hasValidContact || hasValidWhatsapp) && (
                  <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                    {hasValidContact && (
                      <a
                        href={`tel:${place.contact!.replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 text-xs font-bold border border-white/10 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>{place.contact}</span>
                      </a>
                    )}
                    {hasValidWhatsapp && (
                      <a
                        href={`https://wa.me/${place.whatsappNumber!.replace(/[^\d]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/70 text-emerald-300 text-xs font-bold border border-emerald-500/30 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>WhatsApp: {place.whatsappNumber}</span>
                      </a>
                    )}
                  </div>
                )}

                {(place.totalBays !== undefined || place.availableBays !== undefined) && (
                  <div className="pt-2.5 border-t border-white/10 text-xs text-cyan-300 font-mono font-semibold">
                    {isBm ? 'Petak Parkir: ' : 'Parking Bays: '}
                    {place.availableBays !== undefined ? `${place.availableBays} ${isBm ? 'kosong' : 'available'}` : ''}
                    {place.availableBays !== undefined && place.totalBays !== undefined ? ' / ' : ''}
                    {place.totalBays !== undefined ? `${place.totalBays} ${isBm ? 'jumlah' : 'total'}` : ''}
                  </div>
                )}

                {place.recommendedAlternative && (
                  <div className="pt-2.5 border-t border-white/10 text-xs text-amber-300 leading-relaxed break-words">
                    <span className="font-bold">{isBm ? 'Nota Pengunjung: ' : 'Visitor Note: '}</span>
                    <span>{place.recommendedAlternative}</span>
                  </div>
                )}
              </div>

              {/* Operating Hours & Weekly Schedule Card */}
              <div className="p-4 sm:p-5 rounded-2xl bg-stone-900/85 border border-white/10 space-y-3 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-emerald-400 flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>{isBm ? 'Waktu Akses & Operasi' : 'Access & Operating Hours'}</span>
                  </span>
                  <span className="text-xs font-mono text-stone-200 font-semibold">
                    {place.operatingHours?.isOpen24Hours
                      ? isBm
                        ? 'Dibuka 24 Jam'
                        : 'Open 24 Hours'
                      : todaySched
                        ? todaySched.isOpen
                          ? `${formatTimeTo12Hour(todaySched.from)} – ${formatTimeTo12Hour(todaySched.to)}`
                          : isBm
                            ? 'Tutup Hari Ini'
                            : 'Closed Today'
                        : place.operatingHours?.from && place.operatingHours.from !== '-'
                          ? `${place.operatingHours.from} – ${place.operatingHours.to}`
                          : isBm
                            ? 'Dibuka'
                            : 'Open'}
                  </span>
                </div>

                {hasWeekly ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-white/10">
                    {place.operatingHours.weeklySchedule!.map((day) => {
                      const isToday = day.day === getTodayDayName();
                      return (
                        <div
                          key={day.day}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-mono border ${
                            isToday
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 font-bold'
                              : 'bg-stone-950/70 border-white/5 text-stone-300'
                          }`}
                        >
                          <span>{day.day.slice(0, 3)}</span>
                          {day.isOpen ? (
                            <span>
                              {formatTimeTo12Hour(day.from)} – {formatTimeTo12Hour(day.to)}
                            </span>
                          ) : (
                            <span className="text-rose-400 font-bold">{isBm ? 'TUTUP' : 'CLOSED'}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-400 pt-2 border-t border-white/10 leading-relaxed">
                    {place.operatingHours?.isOpen24Hours
                      ? isBm
                        ? 'Ruang solat dibuka 24 jam untuk musafir dan jemaah setempat.'
                        : 'Prayer hall access is open 24 hours for travelers and local congregants.'
                      : isBm
                        ? 'Dibuka mengikut waktu solat fardu harian dan program komuniti masjid.'
                        : 'Open daily throughout prayer times and scheduled congregational activities.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer className="shrink-0 px-3.5 sm:px-6 py-3 bg-[#08130f]/95 border-t border-white/10 backdrop-blur-md">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center gap-2">
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[130px] min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg transition-all active:scale-95"
            >
              <Navigation className="w-4 h-4 shrink-0" />
              <span>Google Maps</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </a>

            <a
              href={wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[110px] min-h-[44px] px-3.5 rounded-xl bg-indigo-600/85 hover:bg-indigo-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg transition-all active:scale-95"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>Waze</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </a>

            {onAddToItinerary && (
              <button
                type="button"
                onClick={() => onAddToItinerary(place)}
                className={`flex-1 min-w-[130px] min-h-[44px] px-3.5 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow cursor-pointer transition-all active:scale-95 ${
                  isInItinerary
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                    : 'bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-100'
                }`}
              >
                {isInItinerary ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{isBm ? 'Dalam Itinerari' : 'In Itinerary'}</span>
                  </>
                ) : (
                  <>
                    <Calendar className="w-4 h-4 shrink-0" />
                    <span>{isBm ? 'Tambah Itinerari' : 'Add to Trip'}</span>
                  </>
                )}
              </button>
            )}

            {onSelectPlaceForMap && (
              <button
                type="button"
                onClick={() => {
                  const target = place;
                  onBack();
                  onSelectPlaceForMap(target);
                }}
                className="flex-1 min-w-[130px] min-h-[44px] px-3.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-all active:scale-95"
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>{isBm ? 'Lihat di Peta' : 'View on Map'}</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(viewContent, document.body);
  }
  return viewContent;
};
