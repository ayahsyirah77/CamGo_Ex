import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Language } from '../types';

interface HazardPhotoGalleryProps {
  images: string[];
  altTitle: string;
  language: Language;
  /** Optional externally requested lightbox open trigger (e.g., from Leaflet marker popup click). */
  initialLightboxIndex?: number | null;
  onLightboxClose?: () => void;
}

export const HazardPhotoGallery: React.FC<HazardPhotoGalleryProps> = ({
  images,
  altTitle,
  language,
  initialLightboxIndex = null,
  onLightboxClose,
}) => {
  const safeImages = useMemo(
    () => (Array.isArray(images) ? images.filter((u) => typeof u === 'string' && u.trim().length > 0) : []),
    [images]
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [loadedMap, setLoadedMap] = useState<Record<string, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<string, boolean>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);

  // Reset active index and zoom when the hazard's image set changes
  const imagesKey = safeImages.join('|');
  useEffect(() => {
    setActiveIndex(0);
    setLightboxIndex(null);
    setIsZoomed(false);
  }, [imagesKey]);

  // Honor external lightbox open request (e.g., clicking photo inside Leaflet marker popup)
  useEffect(() => {
    if (
      initialLightboxIndex !== null &&
      initialLightboxIndex >= 0 &&
      initialLightboxIndex < safeImages.length
    ) {
      setActiveIndex(initialLightboxIndex);
      setLightboxIndex(initialLightboxIndex);
      setIsZoomed(false);
    }
  }, [initialLightboxIndex, safeImages.length]);

  const closeLightbox = () => {
    setLightboxIndex(null);
    setIsZoomed(false);
    onLightboxClose?.();
  };

  // Escape & arrow keyboard controls while fullscreen lightbox is open
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLightbox();
      } else if (e.key === 'ArrowRight' && safeImages.length > 1) {
        e.preventDefault();
        setIsZoomed(false);
        setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % safeImages.length));
      } else if (e.key === 'ArrowLeft' && safeImages.length > 1) {
        e.preventDefault();
        setIsZoomed(false);
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + safeImages.length) % safeImages.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [lightboxIndex, safeImages.length]);

  // Graceful fallback: no uploaded photo → render nothing at all
  if (safeImages.length === 0) {
    return null;
  }

  const clampedIndex = Math.min(activeIndex, safeImages.length - 1);
  const currentUrl = safeImages[clampedIndex];
  const isLoaded = Boolean(loadedMap[currentUrl]);
  const isError = Boolean(errorMap[currentUrl]);
  const hasMultiple = safeImages.length > 1;

  const markLoaded = (url: string) => {
    setLoadedMap((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const markError = (url: string) => {
    setErrorMap((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
    setLoadedMap((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const goPrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length);
  };

  const goNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % safeImages.length);
  };

  const lightboxUrl = lightboxIndex !== null ? safeImages[lightboxIndex] : null;
  const lightboxError = lightboxUrl ? Boolean(errorMap[lightboxUrl]) : false;

  return (
    <div className="space-y-1.5">
      {/* Inline Preview Frame */}
      <div className="relative w-full overflow-hidden rounded-xl border border-white/15 bg-stone-900/90">
        {isError ? (
          <div className="flex items-center justify-center gap-2 py-4 px-3 text-xs text-stone-400">
            <ImageOff className="w-4 h-4 text-stone-500 shrink-0" />
            <span>
              {language === 'bm' ? 'Foto tidak tersedia' : 'Photo unavailable'}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex(clampedIndex);
              setIsZoomed(false);
            }}
            className="group relative block w-full max-h-44 sm:max-h-52 overflow-hidden cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            aria-label={
              language === 'bm'
                ? 'Ketik untuk besarkan foto laporan'
                : 'Tap to expand report photo'
            }
          >
            {/* Subtle loading skeleton */}
            {!isLoaded && (
              <div
                className="w-full h-40 sm:h-44 bg-stone-800 animate-pulse"
                aria-hidden="true"
              />
            )}

            <img
              src={currentUrl}
              alt={`${altTitle} (${clampedIndex + 1}/${safeImages.length})`}
              onLoad={() => markLoaded(currentUrl)}
              onError={() => markError(currentUrl)}
              className={`w-full max-h-44 sm:max-h-52 object-cover transition-all duration-300 group-hover:scale-[1.02] ${
                isLoaded ? 'opacity-100 block' : 'opacity-0 absolute inset-0'
              }`}
              loading="eager"
            />

            {/* Expand indicator */}
            {isLoaded && (
              <div className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/70 backdrop-blur-sm border border-white/20 px-2 py-0.5 text-[10px] font-semibold text-white">
                <Maximize2 className="w-3 h-3" />
                <span>{language === 'bm' ? 'Besarkan' : 'Expand'}</span>
              </div>
            )}

            {/* Image counter badge for multiple photos */}
            {hasMultiple && isLoaded && (
              <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/70 backdrop-blur-sm border border-white/20 px-2 py-0.5 text-[10px] font-mono font-bold text-white">
                {clampedIndex + 1} / {safeImages.length}
              </div>
            )}
          </button>
        )}

        {/* Prev / Next arrows for multiple photos */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label={language === 'bm' ? 'Foto sebelumnya' : 'Previous photo'}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={language === 'bm' ? 'Foto seterusnya' : 'Next photo'}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Clickable thumbnail strip for multiple photos */}
      {hasMultiple && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {safeImages.map((url, idx) => {
            const thumbErr = Boolean(errorMap[url]);
            const isActive = idx === clampedIndex;
            return (
              <button
                key={`${url.slice(0, 48)}-${idx}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveIndex(idx);
                }}
                aria-label={`${language === 'bm' ? 'Lihat foto' : 'View photo'} ${idx + 1}`}
                className={`relative w-12 h-9 rounded-lg overflow-hidden shrink-0 border transition-all cursor-pointer ${
                  isActive
                    ? 'border-emerald-400 ring-1 ring-emerald-400/70'
                    : 'border-white/15 opacity-70 hover:opacity-100'
                }`}
              >
                {thumbErr ? (
                  <div className="w-full h-full flex items-center justify-center bg-stone-800">
                    <ImageOff className="w-3 h-3 text-stone-500" />
                  </div>
                ) : (
                  <img
                    src={url}
                    alt={`${altTitle} ${idx + 1}`}
                    onError={() => markError(url)}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fullscreen Tap-to-Expand Lightbox (rendered in portal so closing returns cleanly to popup) */}
      {lightboxIndex !== null &&
        lightboxUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={language === 'bm' ? 'Pratonton foto penuh' : 'Fullscreen photo preview'}
            className="fixed inset-0 z-[1200] flex flex-col bg-black/95 backdrop-blur-md"
            onClick={(e) => {
              e.stopPropagation();
              closeLightbox();
            }}
          >
            {/* Lightbox Top Bar */}
            <div
              className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-gradient-to-b from-black/80 to-transparent shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white truncate">
                  {altTitle}
                </div>
                {hasMultiple && (
                  <div className="text-[10px] font-mono text-stone-300">
                    {lightboxIndex + 1} / {safeImages.length}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!lightboxError && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsZoomed((z) => !z);
                    }}
                    className="p-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white cursor-pointer transition-colors"
                    aria-label={
                      isZoomed
                        ? language === 'bm'
                          ? 'Kecilkan foto'
                          : 'Zoom out'
                        : language === 'bm'
                        ? 'Besarkan lagi'
                        : 'Zoom in'
                    }
                    title={isZoomed ? '1x' : '2x'}
                  >
                    {isZoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeLightbox();
                  }}
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white cursor-pointer transition-colors"
                  aria-label={language === 'bm' ? 'Tutup pratonton foto' : 'Close photo preview'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Lightbox Image Stage */}
            <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-auto p-3 sm:p-6">
              {lightboxError ? (
                <div
                  className="flex flex-col items-center gap-2 text-stone-300 text-sm"
                  onClick={(e) => e.stopPropagation()}
                >
                  <ImageOff className="w-8 h-8 text-stone-500" />
                  <span>
                    {language === 'bm' ? 'Foto tidak tersedia' : 'Photo unavailable'}
                  </span>
                </div>
              ) : (
                <img
                  src={lightboxUrl}
                  alt={altTitle}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsZoomed((z) => !z);
                  }}
                  onError={() => markError(lightboxUrl)}
                  className={`rounded-lg shadow-2xl transition-transform duration-200 select-none ${
                    isZoomed
                      ? 'max-w-none w-[180vw] sm:w-[140vw] cursor-zoom-out'
                      : 'max-w-full max-h-full object-contain cursor-zoom-in'
                  }`}
                />
              )}

              {hasMultiple && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsZoomed(false);
                      setLightboxIndex(
                        (prev) => (prev === null ? 0 : (prev - 1 + safeImages.length) % safeImages.length)
                      );
                    }}
                    aria-label={language === 'bm' ? 'Foto sebelumnya' : 'Previous photo'}
                    className="fixed left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/70 hover:bg-black/90 border border-white/25 text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsZoomed(false);
                      setLightboxIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % safeImages.length
                      );
                    }}
                    aria-label={language === 'bm' ? 'Foto seterusnya' : 'Next photo'}
                    className="fixed right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/70 hover:bg-black/90 border border-white/25 text-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {/* Lightbox Thumbnail Strip */}
            {hasMultiple && (
              <div
                className="flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-t from-black/80 to-transparent overflow-x-auto shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                {safeImages.map((url, idx) => (
                  <button
                    key={`lb-${url.slice(0, 48)}-${idx}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsZoomed(false);
                      setLightboxIndex(idx);
                      setActiveIndex(idx);
                    }}
                    className={`w-12 h-9 rounded-md overflow-hidden border shrink-0 cursor-pointer transition-all ${
                      idx === lightboxIndex
                        ? 'border-emerald-400 ring-1 ring-emerald-400'
                        : 'border-white/20 opacity-60 hover:opacity-100'
                    }`}
                    aria-label={`${language === 'bm' ? 'Pilih foto' : 'Select photo'} ${idx + 1}`}
                  >
                    <img
                      src={url}
                      alt={`${altTitle} ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
