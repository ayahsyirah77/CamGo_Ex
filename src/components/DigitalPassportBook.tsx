import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Compass,
  Lock,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import {
  CATEGORY_STAMP_THEME,
  DIRECTORY_PASSPORT_RANKS,
  DirectoryStamp,
  buildVerifiedDirectoryCatalog,
  generateStampSerialCode,
  getDirectoryRank,
  getNextDirectoryRank,
  getPassportNumber,
  loadDirectoryStamps,
  startDirectoryStampOnlineSync,
} from '../services/directoryPassportService';
import {
  DirectoryInkStampSvg,
  ORGANIC_ANGLES,
  StampCertificateModal,
  StampDropAnimation,
} from './DirectoryStampArtwork';
import type { Place, VendorListing } from '../types';

const STAMPS_PER_PAGE = 6;

interface DigitalPassportBookProps {
  uid?: string | null;
  travelerName?: string;
  memberSince?: string;
  homeRegion?: string;
  places?: Place[];
  vendors?: VendorListing[];
  language?: 'en' | 'bm' | 'ms';
  onOpenArScanner?: () => void;
}

export const DigitalPassportBook: React.FC<DigitalPassportBookProps> = ({
  uid,
  travelerName = 'Highland Traveler',
  memberSince = '2026',
  homeRegion = 'Malaysia',
  places = [],
  vendors = [],
  language = 'en',
  onOpenArScanner,
}) => {
  const isBm = language === 'bm' || language === 'ms';

  const [isOpen, setIsOpen] = useState(false);
  const [pageIndex, setPageIndex] = useState(0); // 0 = Identity/Ranks, 1+ = Stamp pages
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev' | null>(null);
  const [stamps, setStamps] = useState<DirectoryStamp[]>([]);
  const [selectedStamp, setSelectedStamp] = useState<DirectoryStamp | null>(null);
  const [demoStampToast, setDemoStampToast] = useState<DirectoryStamp | null>(null);

  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadDirectoryStamps(uid)
        .then((list) => {
          if (active) setStamps(list);
        })
        .catch(() => {});
    };
    refresh();
    const stopOnline = startDirectoryStampOnlineSync(() => uid || null);
    window.addEventListener('camgo-directory-passport-updated', refresh);
    return () => {
      active = false;
      stopOnline();
      window.removeEventListener('camgo-directory-passport-updated', refresh);
    };
  }, [uid]);

  const catalog = useMemo(
    () => buildVerifiedDirectoryCatalog({ places, vendors }),
    [places, vendors]
  );

  const earnedByDirId = useMemo(() => {
    const map = new Map<string, DirectoryStamp>();
    stamps.forEach((s) => map.set(s.directoryId, s));
    return map;
  }, [stamps]);

  const stampPages = useMemo(() => {
    const pages: typeof catalog[] = [];
    for (let i = 0; i < catalog.length; i += STAMPS_PER_PAGE) {
      pages.push(catalog.slice(i, i + STAMPS_PER_PAGE));
    }
    return pages.length > 0 ? pages : [[]];
  }, [catalog]);

  const totalPages = 1 + stampPages.length; // Page 1 = Identity, Pages 2+ = Stamps
  const currentRank = useMemo(() => getDirectoryRank(stamps.length), [stamps.length]);
  const nextRank = useMemo(() => getNextDirectoryRank(stamps.length), [stamps.length]);

  const rankProgressPct = useMemo(() => {
    if (!nextRank) return 100;
    const span = Math.max(1, nextRank.minStamps - currentRank.minStamps);
    const done = Math.max(0, stamps.length - currentRank.minStamps);
    return Math.min(100, Math.round((done / span) * 100));
  }, [stamps.length, currentRank, nextRank]);

  const stats = useMemo(() => {
    const attractions = stamps.filter((s) => s.category === 'attraction').length;
    const farms = stamps.filter((s) => s.category === 'farm').length;
    const diningHomestays = stamps.filter(
      (s) => s.category === 'dining' || s.category === 'homestay' || s.category === 'vendor'
    ).length;
    const arVerified = stamps.filter((s) => s.verifiedBy === 'ar_marker_scan').length;
    return { attractions, farms, diningHomestays, arVerified };
  }, [stamps]);

  const passportNo = useMemo(() => getPassportNumber(uid), [uid]);

  const goToPage = (nextIdx: number, dir: 'next' | 'prev') => {
    const clamped = Math.max(0, Math.min(totalPages - 1, nextIdx));
    if (clamped === pageIndex) return;
    setFlipDirection(dir);
    window.setTimeout(() => {
      setPageIndex(clamped);
      window.setTimeout(() => setFlipDirection(null), 180);
    }, 150);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) < 42) return;
    if (dx < 0) goToPage(pageIndex + 1, 'next');
    else goToPage(pageIndex - 1, 'prev');
  };

  const handlePreviewStampDrop = () => {
    const sampleEntry = catalog[0] || {
      directoryId: 'boh-sungei-palas-tea-centre',
      title: 'BOH Sungei Palas Tea Centre',
      category: 'farm' as const,
      area: 'Brinchang',
      arTargetIndex: 0,
    };
    const fakeDemo: DirectoryStamp = {
      id: `demo_${Date.now()}`,
      directoryId: sampleEntry.directoryId,
      title: sampleEntry.title,
      category: sampleEntry.category,
      area: sampleEntry.area,
      stampedAt: Date.now(),
      verifiedBy: 'ar_marker_scan',
      arTargetIndex: sampleEntry.arTargetIndex,
      serialCode: generateStampSerialCode(sampleEntry.directoryId, 'ar_marker_scan'),
    };
    setDemoStampToast(fakeDemo);
    if (!isOpen) {
      setIsOpen(true);
      setPageIndex(1);
    } else if (pageIndex === 0) {
      goToPage(1, 'next');
    }
    window.setTimeout(() => {
      setDemoStampToast((cur) => (cur?.id === fakeDemo.id ? null : cur));
    }, 5500);
  };

  const pageTransformStyle: React.CSSProperties =
    flipDirection === 'next'
      ? { transform: 'rotateY(-18deg) scale(0.985)', opacity: 0.72 }
      : flipDirection === 'prev'
      ? { transform: 'rotateY(18deg) scale(0.985)', opacity: 0.72 }
      : { transform: 'rotateY(0deg) scale(1)', opacity: 1 };

  return (
    <div className="passport-book-stage w-full space-y-3">
      {!isOpen ? (
        /* CLOSED EMERALD LEATHER COVER */
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setPageIndex(0);
          }}
          className="group relative mx-auto flex min-h-[420px] w-full max-w-md flex-col items-center justify-between overflow-hidden rounded-[28px] border-2 border-[#d4af37]/75 bg-gradient-to-br from-[#063b2d] via-[#053126] to-[#04241c] p-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.65)] transition-transform duration-500 hover:-translate-y-1 hover:shadow-[0_28px_70px_rgba(16,185,129,0.25)]"
        >
          {/* Spine shadow */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-black/55 via-black/20 to-transparent" />
          {/* Inner gold foil frame */}
          <div className="pointer-events-none absolute inset-3 rounded-[20px] border border-[#d4af37]/45" />

          <div className="relative z-10 space-y-1">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.28em] text-[#f3d87a]">
              {isBm ? 'DIREKTORI SAH CAMERON HIGHLANDS' : 'CAMERON HIGHLANDS VERIFIED'}
            </div>
            <h2 className="font-heading text-2xl font-black tracking-wide text-[#f7e29a]">
              {isBm ? 'PASPORT DIGITAL CAMGO' : 'CAMGO PASSPORT'}
            </h2>
          </div>

          <div className="relative z-10 my-4 flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#d4af37]/70 bg-[#d4af37]/10 shadow-[0_0_40px_rgba(212,175,55,0.22)]">
            <Compass className="h-14 w-14 text-[#f3d87a] transition-transform duration-700 group-hover:rotate-45" />
          </div>

          <div className="relative z-10 space-y-2">
            <div className="text-sm font-extrabold text-white">{travelerName}</div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/50 bg-black/30 px-3 py-1 font-mono text-[11px] font-bold text-[#f3d87a]">
              <Award className="h-3.5 w-3.5" />
              <span>{isBm ? currentRank.titleBm : currentRank.titleEn}</span>
            </div>
            <div className="pt-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/60 bg-emerald-500/20 px-5 py-2 text-xs font-black uppercase tracking-wider text-emerald-100 shadow-[0_0_24px_rgba(16,185,129,0.45)] group-hover:bg-emerald-400 group-hover:text-slate-950 transition-colors">
                <BookOpen className="h-4 w-4" />
                <span>{isBm ? 'Tekan Untuk Buka Pasport' : 'Tap to Open Passport'}</span>
              </span>
            </div>
          </div>
        </button>
      ) : (
        /* OPEN 3D BOOKLET VIEW */
        <div
          className="mx-auto w-full max-w-2xl space-y-3"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/40 bg-[#063b2d] px-3 py-1.5 text-[11px] font-bold text-[#f3d87a] hover:bg-[#084d3b]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>{isBm ? 'Tutup Kulit' : 'Close Cover'}</span>
            </button>
            <span className="font-mono text-[11px] font-semibold text-stone-300">
              {isBm ? `Halaman ${pageIndex + 1} dari ${totalPages}` : `Page ${pageIndex + 1} of ${totalPages}`}
            </span>
          </div>

          <div
            className="passport-page-sheet relative overflow-hidden rounded-[26px] border-2 border-[#d4af37]/50 bg-gradient-to-br from-[#07261d] via-[#061f18] to-[#041711] p-4 sm:p-6 text-white shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
            style={pageTransformStyle}
          >
            {/* Subtle paper spine crease */}
            <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-black/45 to-transparent" />

            {pageIndex === 0 ? (
              /* PAGE 1: TRAVELER IDENTITY & DIRECTORY RANKS */
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#d4af37]/25 pb-4">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#f3d87a]">
                      {isBm ? 'IDENTITI PENGEMBARA' : 'TRAVELER IDENTITY'}
                    </div>
                    <h3 className="mt-0.5 text-xl font-black text-white">{travelerName}</h3>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-emerald-200">
                      <span>{passportNo}</span>
                      <span>
                        {isBm ? 'Ahli Sejak' : 'Since'} {memberSince}
                      </span>
                      <span>{homeRegion}</span>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#d4af37]/40 bg-[#d4af37]/10 px-3.5 py-2 text-right">
                    <div className="text-[10px] font-mono uppercase text-[#f3d87a]">
                      {isBm ? 'Pangkat Semasa' : 'Current Rank'}
                    </div>
                    <div className="text-sm font-black text-white">
                      {isBm ? currentRank.titleBm : currentRank.titleEn}
                    </div>
                  </div>
                </div>

                {/* Rank Progress Bar */}
                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-black/25 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-amber-200">
                      {stamps.length} / {catalog.length}{' '}
                      {isBm ? 'Direktori Sah Dicop' : 'Verified Places Certified'}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-300">
                      {nextRank
                        ? isBm
                          ? `${nextRank.minStamps - stamps.length} lagi → ${nextRank.titleBm}`
                          : `${nextRank.minStamps - stamps.length} more → ${nextRank.titleEn}`
                        : isBm
                        ? 'Pangkat Tertinggi!'
                        : 'Max Rank!'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-[#d4af37] to-amber-300 transition-all duration-500"
                      style={{ width: `${Math.max(4, rankProgressPct)}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {DIRECTORY_PASSPORT_RANKS.map((r) => {
                      const reached = stamps.length >= r.minStamps;
                      return (
                        <span
                          key={r.id}
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            reached
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                              : 'bg-white/5 text-stone-500 border border-white/10'
                          }`}
                        >
                          {isBm ? r.titleBm : r.titleEn} ({r.minStamps}+)
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Summary Stats Grid */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3 text-center">
                    <div className="text-[10px] font-semibold uppercase text-amber-200">
                      {isBm ? 'Tarikan' : 'Attractions'}
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-white">
                      {stats.attractions}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-center">
                    <div className="text-[10px] font-semibold uppercase text-emerald-200">
                      {isBm ? 'Ladang' : 'Farms'}
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-white">
                      {stats.farms}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-orange-400/25 bg-orange-500/10 p-3 text-center">
                    <div className="text-[10px] font-semibold uppercase text-orange-200">
                      {isBm ? 'Makan/Inap' : 'Dining/Stays'}
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-white">
                      {stats.diningHomestays}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-sky-400/25 bg-sky-500/10 p-3 text-center">
                    <div className="text-[10px] font-semibold uppercase text-sky-200">
                      {isBm ? 'Sah AR' : 'AR Verified'}
                    </div>
                    <div className="mt-1 font-mono text-xl font-black text-white">
                      {stats.arVerified}
                    </div>
                  </div>
                </div>

                {onOpenArScanner && (
                  <button
                    type="button"
                    onClick={onOpenArScanner}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg hover:bg-emerald-400"
                  >
                    <ScanLine className="h-4 w-4" />
                    <span>
                      {isBm ? 'Buka Pengimbas AR Untuk Cop' : 'Scan Verified AR Marker to Stamp'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              /* PAGES 2+: VERIFIED DIRECTORY STAMPS GRID */
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#d4af37]/20 pb-2.5">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#f3d87a]">
                      {isBm ? 'COP DIREKTORI SAH' : 'VERIFIED DIRECTORY STAMPS'}
                    </div>
                    <div className="text-xs text-stone-300">
                      {isBm
                        ? 'Tarikan, Ladang, Kafe/Pasar & Inap Desa Sah sahaja'
                        : 'Verified Attractions, Farms, Dining & Homestays only'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {(stampPages[pageIndex - 1] || []).map((entry, idx) => {
                    const earned = earnedByDirId.get(entry.directoryId);
                    const theme = CATEGORY_STAMP_THEME[entry.category];
                    const angle = ORGANIC_ANGLES[(pageIndex * 3 + idx) % ORGANIC_ANGLES.length];

                    if (earned) {
                      return (
                        <button
                          key={entry.directoryId}
                          type="button"
                          onClick={() => setSelectedStamp(earned)}
                          className="group flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-black/25 p-2.5 transition hover:border-[#d4af37]/50 hover:bg-black/40"
                        >
                          <div
                            className="transition-transform duration-300 group-hover:scale-105"
                            style={{ transform: `rotate(${angle}deg)` }}
                          >
                            <DirectoryInkStampSvg stamp={earned} size={96} />
                          </div>
                          <span className="mt-1 line-clamp-1 text-[10px] font-bold text-white">
                            {isBm ? entry.titleBm || entry.title : entry.title}
                          </span>
                          <span className="font-mono text-[9px] text-emerald-300">
                            {earned.verifiedBy === 'ar_marker_scan' ? 'AR VERIFIED' : 'CERTIFIED'}
                          </span>
                        </button>
                      );
                    }

                    return (
                      <div
                        key={entry.directoryId}
                        className="flex min-h-[144px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-black/15 p-3 text-center"
                      >
                        <div
                          className={`mb-2 flex h-10 w-10 items-center justify-center rounded-full border ${theme.border} bg-white/5 text-stone-400`}
                        >
                          <Lock className="h-4 w-4" />
                        </div>
                        <div className="line-clamp-2 text-[11px] font-bold text-stone-200">
                          {isBm ? entry.titleBm || entry.title : entry.title}
                        </div>
                        <div className="mt-0.5 text-[9px] font-medium text-stone-400">
                          {entry.area}
                          {entry.arTargetIndex !== undefined ? ` · AR #${entry.arTargetIndex}` : ''}
                        </div>
                        <div className="mt-1.5 text-[9px] leading-tight text-amber-200/75">
                          {isBm
                            ? 'Imbas penanda AR / daftar masuk untuk cop'
                            : 'Scan AR marker or check in to certify'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Navigation & Demo Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goToPage(pageIndex - 1, 'prev')}
                disabled={pageIndex === 0}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-stone-900 px-3 text-xs font-bold text-white disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{isBm ? 'Sebelum' : 'Prev'}</span>
              </button>
              <button
                type="button"
                onClick={() => goToPage(pageIndex + 1, 'next')}
                disabled={pageIndex >= totalPages - 1}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-stone-900 px-3 text-xs font-bold text-white disabled:opacity-35"
              >
                <span>{isBm ? 'Seterusnya' : 'Next'}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePreviewStampDrop}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isBm ? 'Demo: Pratonton Cop' : 'Demo: Preview Stamp Drop'}</span>
            </button>
          </div>
        </div>
      )}

      <StampCertificateModal
        stamp={selectedStamp}
        travelerName={travelerName}
        isBm={isBm}
        onClose={() => setSelectedStamp(null)}
      />

      <StampDropAnimation
        stamp={demoStampToast}
        isTestPreview
        isBm={isBm}
        onDismiss={() => setDemoStampToast(null)}
      />
    </div>
  );
};
