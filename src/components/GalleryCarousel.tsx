import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Mountain,
  Compass,
  Camera,
  ArrowLeft,
  X,
  Calendar,
  Maximize2,
  User,
} from 'lucide-react';
import { EventNotification, GalleryItem, Language, Place, Township } from '../types';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { isEventExpired, isGalleryItemExpired } from '../utils/eventExpiration';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface GalleryCarouselProps {
  items: GalleryItem[];
  language?: Language;
  onSelectPlace?: (place: Place) => void;
  onOpenFullPage?: (item: GalleryItem) => void;
}

const TOWNSHIP_COORDS: Record<string, { lat: number; lng: number }> = {
  'Tanah Rata': { lat: 4.4715, lng: 101.3805 },
  'Brinchang': { lat: 4.4905, lng: 101.3892 },
  'Kea Farm': { lat: 4.5078, lng: 101.4088 },
  'Ringlet': { lat: 4.4128, lng: 101.3812 },
  'Kampung Raja': { lat: 4.5668, lng: 101.4112 },
  'Tringkap': { lat: 4.5122, lng: 101.4215 },
  'Kuala Terla': { lat: 4.5422, lng: 101.4182 },
  'Bertam Valley': { lat: 4.4188, lng: 101.3982 },
  'Habu': { lat: 4.4472, lng: 101.3865 },
};

function resolveCoords(
  lat: number | undefined,
  lng: number | undefined,
  township?: string
): { lat: number; lng: number } {
  const fallback = (township && TOWNSHIP_COORDS[township]) || { lat: 4.475, lng: 101.385 };
  const validLat = typeof lat === 'number' && Number.isFinite(lat) && lat !== 0 ? lat : fallback.lat;
  const validLng = typeof lng === 'number' && Number.isFinite(lng) && lng !== 0 ? lng : fallback.lng;
  return { lat: validLat, lng: validLng };
}

function buildGalleryPlace(item: GalleryItem): Place {
  const isAll = item.township === 'All';
  const resolvedTownship: Township = item.township === 'All' ? 'Tanah Rata' : item.township;
  const coords = resolveCoords(item.lat, item.lng, resolvedTownship);
  return {
    id: `gal-place-${item.id}`,
    name: item.title,
    nameBm: item.titleBm || item.title,
    category: 'attraction',
    subCategory: 'agrotourism_farms',
    township: resolvedTownship,
    description: item.description,
    descriptionBm: item.descriptionBm || item.description,
    location: isAll
      ? 'All Townships, Cameron Highlands, Pahang'
      : `${item.township}, Cameron Highlands, Pahang`,
    contact: '',
    coordinates: coords,
    elevation: item.elevation || '1,560 m',
    rating: 4.9,
    reviewsCount: 24,
    tags: [item.category, isAll ? 'All Townships' : item.township, 'Featured Lens'],
    imageUrl: item.imageUrl,
    operatingHours: { from: '08:30', to: '18:00', isOpen: true, isOpen24Hours: false },
    trafficStatus: 'smooth',
  };
}

function buildEventPlace(evt: EventNotification): Place {
  const township = evt.township || 'Brinchang';
  const coords = resolveCoords(evt.lat, evt.lng, township);
  return {
    id: `evt-place-${evt.id}`,
    name: evt.title,
    nameBm: evt.titleBm || evt.title,
    category: 'attraction',
    subCategory: 'agrotourism_farms',
    township,
    description: evt.description,
    descriptionBm: evt.descriptionBm || evt.description,
    location: evt.location || `${township}, Cameron Highlands, Pahang`,
    contact: '',
    coordinates: coords,
    elevation: '1,540 m',
    rating: 4.9,
    reviewsCount: 18,
    tags: [evt.category || 'Highland Event', township, evt.date],
    imageUrl: evt.imageUrl || DEFAULT_PLACE_IMAGE,
    operatingHours: { from: '08:00', to: '22:00', isOpen: true, isOpen24Hours: false },
    trafficStatus: 'smooth',
  };
}

export const GalleryCarousel: React.FC<GalleryCarouselProps> = ({
  items: rawItems,
  language = 'en',
  onSelectPlace,
  onOpenFullPage,
}) => {
  const isBm = language === 'bm';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const items = rawItems.filter((item) => !isGalleryItemExpired(item, nowMs));
  const [currentIndex, setCurrentIndex] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const scrollStartLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const scrollToIndex = useCallback(
    (idx: number) => {
      const track = trackRef.current;
      if (!track || items.length === 0) return;
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      const cardEl = track.children[clamped] as HTMLElement | undefined;
      if (cardEl) {
        track.scrollTo({
          left: cardEl.offsetLeft - track.offsetLeft,
          behavior: 'smooth',
        });
      }
      setCurrentIndex(clamped);
    },
    [items.length]
  );

  const nextSlide = useCallback(() => {
    if (items.length === 0) return;
    const next = currentIndex >= items.length - 1 ? 0 : currentIndex + 1;
    scrollToIndex(next);
  }, [currentIndex, items.length, scrollToIndex]);

  const prevSlide = useCallback(() => {
    if (items.length === 0) return;
    const prev = currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
    scrollToIndex(prev);
  }, [currentIndex, items.length, scrollToIndex]);

  // Track active dot as user natively swipes or scrolls horizontally
  const handleTrackScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || items.length === 0) return;
    const children = Array.from(track.children) as HTMLElement[];
    if (children.length === 0) return;

    const scrollCenter = track.scrollLeft + track.clientWidth * 0.35;
    let closestIdx = 0;
    let minDist = Infinity;

    children.forEach((child, idx) => {
      const childStart = child.offsetLeft - track.offsetLeft;
      const dist = Math.abs(childStart - scrollCenter + track.clientWidth * 0.25);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = idx;
      }
    });

    setCurrentIndex(closestIdx);
  }, [items.length]);

  // Desktop mouse drag-to-slide support
  const handleMouseDown = (e: React.MouseEvent) => {
    const track = trackRef.current;
    if (!track) return;
    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    dragStartXRef.current = e.pageX;
    scrollStartLeftRef.current = track.scrollLeft;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const track = trackRef.current;
    if (!isDraggingRef.current || !track) return;
    const delta = e.pageX - dragStartXRef.current;
    if (Math.abs(delta) > 6) {
      hasDraggedRef.current = true;
    }
    track.scrollLeft = scrollStartLeftRef.current - delta;
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    setTimeout(() => {
      hasDraggedRef.current = false;
    }, 80);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    hasDraggedRef.current = false;
    touchStartPosRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartPosRef.current;
    const t = e.touches[0];
    if (!start || !t) return;
    if (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10) {
      hasDraggedRef.current = true;
    }
  };

  const handleTouchEnd = () => {
    touchStartPosRef.current = null;
    setTimeout(() => {
      hasDraggedRef.current = false;
    }, 80);
  };

  useEffect(() => {
    if (currentIndex >= items.length && items.length > 0) {
      setCurrentIndex(0);
    }
  }, [items.length, currentIndex]);

  const handleViewDetails = (item: GalleryItem) => {
    if (hasDraggedRef.current) return;
    onSelectPlace?.(buildGalleryPlace(item));
  };

  const handleOpenCardFullPage = (item: GalleryItem) => {
    if (hasDraggedRef.current) return;
    if (onOpenFullPage) {
      onOpenFullPage(item);
    } else if (onSelectPlace) {
      onSelectPlace(buildGalleryPlace(item));
    }
  };

  if (items.length === 0) {
    return (
      <div className="w-full max-w-7xl mx-auto rounded-3xl p-8 sm:p-12 text-center bg-stone-900/60 border border-white/10 space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto">
          <Camera className="w-7 h-7" />
        </div>
        <div className="max-w-md mx-auto space-y-2">
          <h3 className="text-xl font-heading font-bold text-stone-100">
            {isBm ? 'Galeri Foto & Acara Tanah Tinggi' : 'Highland Events / Photo Gallery'}
          </h3>
          <p className="text-xs sm:text-sm text-stone-400">
            {isBm
              ? 'Tiada sorotan galeri diterbitkan lagi.'
              : 'No gallery spotlights have been published yet.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto space-y-3 sm:space-y-4">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-mono font-bold tracking-wider uppercase text-emerald-400 mb-0.5 flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 shrink-0" />
            <span>{isBm ? 'Sorotan Tanah Tinggi' : 'Highland Horizons'}</span>
          </p>
          <h2 className="text-lg sm:text-2xl md:text-3xl font-heading font-extrabold text-stone-100 leading-tight">
            {isBm ? 'Acara & Galeri Foto Tanah Tinggi' : 'Highland Events / Photo Gallery'}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenFullPage?.(items[currentIndex] || items[0])}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{isBm ? 'Semua' : 'View All'}</span>
          </button>
          <div className="text-xs text-stone-400 font-mono hidden sm:block tabular-nums">
            {currentIndex + 1} / {items.length}
          </div>
        </div>
      </div>

      {/* Direct Horizontal Carousel Track (Allows both horizontal swipe & vertical page scroll fluidly) */}
      <div className="relative group/carousel">
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="flex gap-3.5 sm:gap-5 overflow-x-auto overscroll-x-contain snap-x snap-proximity sm:snap-mandatory pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [touch-action:pan-x_pan-y] cursor-grab active:cursor-grabbing select-none"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {items.map((item) => {
            const title = isBm ? item.titleBm || item.title : item.title;
            const desc = isBm ? item.descriptionBm || item.description : item.description;
            return (
              <article
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenCardFullPage(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenCardFullPage(item);
                  }
                }}
                aria-label={`${title} — ${isBm ? 'Buka paparan penuh' : 'Open full page'}`}
                className="w-[85%] sm:w-[76%] md:w-[48%] lg:w-[46%] shrink-0 snap-start bg-stone-900/95 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl border border-white/10 hover:border-emerald-500/45 flex flex-col transition-all duration-200 active:scale-[0.985] cursor-pointer group/card transform-gpu focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                {/* Image Header */}
                <div className="w-full h-44 sm:h-56 relative overflow-hidden bg-stone-950 shrink-0">
                  <img
                    src={safeSrc(item.imageUrl, DEFAULT_PLACE_IMAGE)}
                    alt=""
                    aria-hidden="true"
                    className="hidden sm:block absolute inset-0 w-full h-full object-cover blur-md scale-110 opacity-30 pointer-events-none"
                  />
                  <img
                    src={safeSrc(item.imageUrl, DEFAULT_PLACE_IMAGE)}
                    alt={title}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    loading="lazy"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = DEFAULT_PLACE_IMAGE;
                    }}
                    className="relative z-10 w-full h-full object-cover object-center transition-transform duration-500 group-hover/card:scale-105"
                  />
                  <div className="absolute inset-0 z-10 bg-gradient-to-t from-stone-950/90 via-stone-950/25 to-transparent pointer-events-none" />
                  <div className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-stone-100 flex items-center justify-center opacity-90 group-hover/card:bg-emerald-600 group-hover/card:border-emerald-400 transition-colors pointer-events-none">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="absolute bottom-2.5 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
                    <span className="text-[11px] font-semibold text-emerald-300 truncate">
                      {item.category || 'Highlands'}
                      {item.elevation ? ` · ${item.elevation}` : ''}
                    </span>
                    <span className="text-[11px] text-stone-200 flex items-center gap-1 font-medium drop-shadow shrink-0">
                      <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {item.township === 'All'
                          ? isBm
                            ? 'Semua Pekan'
                            : 'All Townships'
                          : item.township}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Card Copy & Action */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    {(item.eventDate || item.date) && (
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {item.eventDateTo && item.eventDate && item.eventDateTo !== item.eventDate
                            ? `${item.eventDate} to ${item.eventDateTo}`
                            : item.eventDate || item.date}
                        </span>
                      </div>
                    )}
                    <h3 className="text-base sm:text-lg font-heading font-bold text-stone-100 leading-snug line-clamp-1 group-hover/card:text-emerald-300 transition-colors">
                      {title}
                    </h3>
                    <p className="text-stone-300 text-xs sm:text-sm leading-relaxed line-clamp-2">
                      {desc}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Buka Halaman Penuh' : 'Open Full Page'}</span>
                    </span>

                    {onSelectPlace && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleViewDetails(item);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-emerald-600/30 text-stone-200 hover:text-white border border-white/10 hover:border-emerald-500/40 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer active:scale-95"
                      >
                        <Compass className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{isBm ? 'Peta' : 'Map'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Pagination & Prev/Next Controls */}
      <div className="flex items-center justify-center gap-3 sm:gap-4 pt-0.5">
        <button
          type="button"
          onClick={prevSlide}
          className="min-h-[44px] min-w-[44px] p-2.5 rounded-full bg-stone-800 text-stone-300 hover:text-white hover:bg-stone-700 border border-white/10 transition-colors cursor-pointer flex items-center justify-center"
          aria-label="Previous Spotlight"
        >
          <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>

        <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
          {items.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => scrollToIndex(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                idx === currentIndex
                  ? 'w-7 sm:w-9 bg-emerald-500'
                  : 'w-2 bg-stone-700 hover:bg-stone-600'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={nextSlide}
          className="min-h-[44px] min-w-[44px] p-2.5 rounded-full bg-stone-800 text-stone-300 hover:text-white hover:bg-stone-700 border border-white/10 transition-colors cursor-pointer flex items-center justify-center"
          aria-label="Next Spotlight"
        >
          <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>
    </div>
  );
};

interface HighlandGalleryFullPageProps {
  isOpen: boolean;
  items: GalleryItem[];
  events?: EventNotification[];
  initialItem?: GalleryItem | null;
  language?: Language;
  onClose: () => void;
  onSelectPlace?: (place: Place) => void;
}

export const HighlandGalleryFullPage: React.FC<HighlandGalleryFullPageProps> = ({
  isOpen,
  items: rawItems,
  events = [],
  initialItem = null,
  language = 'en',
  onClose,
  onSelectPlace,
}) => {
  const isBm = language === 'bm';
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);
  const items = rawItems.filter((item) => !isGalleryItemExpired(item, nowMs));
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const swipeStartXRef = useRef<number | null>(null);
  const swipeStartYRef = useRef<number | null>(null);

  const resolveInitialIndex = useCallback(() => {
    if (!items.length) return 0;
    if (!initialItem) return 0;
    const idx = items.findIndex((i) => i.id === initialItem.id);
    return idx >= 0 ? idx : 0;
  }, [items, initialItem]);

  const [activeIndex, setActiveIndex] = useState<number>(resolveInitialIndex);
  const [selectedEvent, setSelectedEvent] = useState<EventNotification | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveIndex(resolveInitialIndex());
      setSelectedEvent(null);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [isOpen, resolveInitialIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, items.length, onClose]);

  if (!shouldRender) return null;

  const activeEvents = events.filter((evt) => !isEventExpired(evt, nowMs));
  const activeItem = items[activeIndex] || items[0] || null;
  const activeTitle = activeItem ? (isBm ? activeItem.titleBm || activeItem.title : activeItem.title) : '';
  const activeDesc = activeItem ? (isBm ? activeItem.descriptionBm || activeItem.description : activeItem.description) : '';

  const handlePrevSpotlight = () => {
    if (items.length <= 1) return;
    setSelectedEvent(null);
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  const handleNextSpotlight = () => {
    if (items.length <= 1) return;
    setSelectedEvent(null);
    setActiveIndex((prev) => (prev + 1) % items.length);
  };

  const handleHeroTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    swipeStartXRef.current = t.clientX;
    swipeStartYRef.current = t.clientY;
  };

  const handleHeroTouchEnd = (e: React.TouchEvent) => {
    const startX = swipeStartXRef.current;
    const startY = swipeStartYRef.current;
    const t = e.changedTouches[0];
    swipeStartXRef.current = null;
    swipeStartYRef.current = null;
    if (startX === null || startY === null || !t) return;

    const dx = startX - t.clientX;
    const dy = startY - t.clientY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx > 0) handleNextSpotlight();
      else handlePrevSpotlight();
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[140] bg-slate-950 flex flex-col overflow-hidden text-stone-100 ${surfaceAnimClass}`}
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Acara & Galeri Foto Tanah Tinggi' : 'Highland Events & Photo Gallery'}
    >
      <FullPageModalBackdrop modalId="gallery" />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Compact Sticky Top App Bar */}
      <header className="shrink-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-6 h-14 border-b border-white/10 bg-slate-950/65 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full bg-stone-900 hover:bg-stone-800 text-stone-200 border border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
            aria-label={isBm ? 'Kembali' : 'Back'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-black text-stone-100 truncate">
              {isBm ? 'Acara & Galeri Tanah Tinggi' : 'Highland Events & Photo Gallery'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {items.length > 0 && !selectedEvent && (
            <span className="text-xs font-mono text-stone-400 tabular-nums px-2">
              {activeIndex + 1} / {items.length}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-full bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-white border border-white/10 flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
            aria-label={isBm ? 'Tutup' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Fluid Scrollable Full-Page Body */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain mobile-fluid-scroll px-4 sm:px-6 lg:px-8 py-5 pb-24"
      >
        <div className="max-w-5xl mx-auto space-y-8">
          {/* Active Full-Page Spotlight (Selected Event or Gallery Photo) */}
          {selectedEvent ? (
            <article className="rounded-3xl overflow-hidden bg-stone-900 border border-white/10 shadow-2xl">
              {safeSrc(selectedEvent.imageUrl) && (
                <div className="relative w-full aspect-[16/10] sm:aspect-[16/8] bg-stone-950 overflow-hidden">
                  <img
                    src={safeSrc(selectedEvent.imageUrl, DEFAULT_PLACE_IMAGE)}
                    alt={isBm ? selectedEvent.titleBm || selectedEvent.title : selectedEvent.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/20 to-transparent" />
                </div>
              )}
              <div className="p-5 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                  {selectedEvent.category && (
                    <>
                      <span className="text-emerald-400 font-semibold">{selectedEvent.category}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{selectedEvent.date}</span>
                  </span>
                  {selectedEvent.township && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{selectedEvent.township}</span>
                      </span>
                    </>
                  )}
                </div>

                <h1 className="no-mobile-clamp text-2xl sm:text-3xl font-heading font-black text-white leading-tight [text-wrap:balance]">
                  {isBm ? selectedEvent.titleBm || selectedEvent.title : selectedEvent.title}
                </h1>

                <p className="text-sm sm:text-base text-stone-300 leading-relaxed whitespace-pre-line">
                  {isBm ? selectedEvent.descriptionBm || selectedEvent.description : selectedEvent.description}
                </p>

                {selectedEvent.location && (
                  <p className="text-xs sm:text-sm text-stone-400">
                    {isBm ? 'Lokasi:' : 'Location:'} {selectedEvent.location}
                  </p>
                )}

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-3">
                  {onSelectPlace && (
                    <button
                      type="button"
                      onClick={() => onSelectPlace(buildEventPlace(selectedEvent))}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all shadow-lg"
                    >
                      <Compass className="w-4 h-4" />
                      <span>{isBm ? 'Teroka di Peta Interaktif' : 'Explore on Interactive Map'}</span>
                    </button>
                  )}
                  {activeItem && (
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(null)}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
                    >
                      {isBm ? 'Kembali ke Galeri Foto' : 'Back to Photo Spotlight'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ) : activeItem ? (
            <article
              onTouchStart={handleHeroTouchStart}
              onTouchEnd={handleHeroTouchEnd}
              className="rounded-3xl overflow-hidden bg-stone-900 border border-white/10 shadow-2xl"
            >
              <div className="w-full h-auto max-h-[75vh] bg-stone-950/90 flex items-center justify-center p-2 relative overflow-hidden">
                <img
                  src={safeSrc(activeItem.imageUrl, DEFAULT_PLACE_IMAGE)}
                  alt={activeTitle}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = DEFAULT_PLACE_IMAGE;
                  }}
                  className="w-auto h-auto max-w-full max-h-[75vh] object-contain rounded-lg"
                />

                {items.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={handlePrevSpotlight}
                      aria-label={isBm ? 'Foto sebelumnya' : 'Previous photo'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-stone-950/75 hover:bg-emerald-600 text-white border border-white/15 backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors z-20"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextSpotlight}
                      aria-label={isBm ? 'Foto seterusnya' : 'Next photo'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-stone-950/75 hover:bg-emerald-600 text-white border border-white/15 backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors z-20"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>

              <div className="p-5 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                  <span className="text-emerald-400 font-semibold">{activeItem.category || 'Highlands'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-stone-200">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {activeItem.township === 'All'
                        ? isBm
                          ? 'Semua Pekan'
                          : 'All Townships'
                        : activeItem.township}
                    </span>
                  </span>
                  {activeItem.elevation && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Mountain className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{activeItem.elevation} ASL</span>
                      </span>
                    </>
                  )}
                  {activeItem.photographer && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-stone-400" />
                        <span>{activeItem.photographer}</span>
                      </span>
                    </>
                  )}
                  {(activeItem.eventDate || activeItem.date) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {activeItem.eventDateTo &&
                          activeItem.eventDate &&
                          activeItem.eventDateTo !== activeItem.eventDate
                            ? `${activeItem.eventDate} to ${activeItem.eventDateTo}`
                            : activeItem.eventDate || activeItem.date}
                        </span>
                      </span>
                    </>
                  )}
                </div>

                <h1 className="no-mobile-clamp text-2xl sm:text-3xl font-heading font-black text-white leading-tight [text-wrap:balance]">
                  {activeTitle}
                </h1>

                <p className="text-sm sm:text-base text-stone-300 leading-relaxed whitespace-pre-line">
                  {activeDesc}
                </p>

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  {onSelectPlace && (
                    <button
                      type="button"
                      onClick={() => onSelectPlace(buildGalleryPlace(activeItem))}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer active:scale-[0.98] transition-all shadow-lg"
                    >
                      <Compass className="w-4 h-4" />
                      <span>{isBm ? 'Teroka di Peta Interaktif' : 'Explore on Interactive Map'}</span>
                    </button>
                  )}

                  {items.length > 1 && (
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={handlePrevSpotlight}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>{isBm ? 'Sebelum' : 'Prev'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleNextSpotlight}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span>{isBm ? 'Seterusnya' : 'Next'}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          ) : (
            <div className="rounded-3xl p-8 text-center bg-stone-900 border border-white/10 space-y-2">
              <Camera className="w-8 h-8 text-emerald-400 mx-auto" />
              <p className="text-sm text-stone-300">
                {isBm ? 'Tiada sorotan galeri tersedia.' : 'No gallery spotlights available.'}
              </p>
            </div>
          )}

          {/* Upcoming Highland Events Grid (if available) */}
          {activeEvents.length > 0 && (
            <section className="space-y-3">
              <h3 className="no-mobile-clamp text-base sm:text-xl font-heading font-bold text-stone-100">
                {isBm ? 'Acara & Kalendar Tanah Tinggi' : 'Highland Events & Festivals'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeEvents.map((evt) => {
                  const evtTitle = isBm ? evt.titleBm || evt.title : evt.title;
                  const evtDesc = isBm ? evt.descriptionBm || evt.description : evt.description;
                  return (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => {
                        setSelectedEvent(evt);
                        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="text-left rounded-2xl p-4 bg-stone-900/90 hover:bg-stone-800/90 border border-white/10 hover:border-emerald-500/40 transition-colors flex gap-3.5 items-start cursor-pointer"
                    >
                      {safeSrc(evt.imageUrl) && (
                        <img
                          src={safeSrc(evt.imageUrl, DEFAULT_PLACE_IMAGE)}
                          alt={evtTitle}
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 rounded-xl object-cover shrink-0 bg-stone-950"
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-medium text-emerald-400">
                          {evt.date}
                          {evt.township ? ` · ${evt.township}` : ''}
                        </div>
                        <h4 className="no-mobile-clamp text-sm font-bold text-stone-100 line-clamp-1">
                          {evtTitle}
                        </h4>
                        <p className="text-xs text-stone-400 line-clamp-2">{evtDesc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
