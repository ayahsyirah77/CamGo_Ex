import React, { useState, useEffect, useCallback } from 'react';
import { GalleryItem, Language } from '../types';
import { getTranslation } from '../services/i18n';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Camera,
  MapPin,
} from 'lucide-react';

interface InteractiveGalleryProps {
  items: GalleryItem[];
  language: Language;
}

export const InteractiveGallery: React.FC<InteractiveGalleryProps> = ({
  items,
  language,
}) => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [filter, setFilter] = useState<string>('all');

  const categories = ['all', 'Agricultural', 'Nature', 'Food & Culture', 'Agritourism', 'Culture & Landmark', 'Attractions', 'Scenic Escapes', 'Under the Sun', 'Markets & Souvenirs'];

  const filteredItems = items.filter((item) => {
    if (filter === 'all') return true;
    const itemCat = item.category.toLowerCase();
    const activeFilter = filter.toLowerCase();
    if (itemCat === activeFilter) return true;
    if (activeFilter === 'culture & landmark' && itemCat === 'architecture') return true;
    if (activeFilter === 'markets & souvenirs' && itemCat === 'shopping') return true;
    return false;
  });

  const activeItem = selectedIndex !== null ? filteredItems[selectedIndex] : null;

  const handleClose = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  const handleNext = useCallback(() => {
    if (filteredItems.length <= 1) return;
    setSelectedIndex((prev) => (prev !== null ? (prev + 1) % filteredItems.length : 0));
  }, [filteredItems.length]);

  const handlePrev = useCallback(() => {
    if (filteredItems.length <= 1) return;
    setSelectedIndex((prev) =>
      prev !== null ? (prev - 1 + filteredItems.length) % filteredItems.length : 0
    );
  }, [filteredItems.length]);

  // Keyboard navigation & Esc key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedIndex === null) return;
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, handleClose, handleNext, handlePrev]);

  const lightboxSwipe = useHorizontalSwipe({
    enabled: Boolean(activeItem) && filteredItems.length > 1,
    onSwipeLeft: handleNext,
    onSwipeRight: handlePrev,
  });

  return (
    <div className="space-y-6">
      {/* Gallery Header and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              {language === 'bm' ? 'GALERI INTERAKTIF' : 'INTERACTIVE LIGHTBOX'}
            </span>
          </div>
          <h3 className="text-2xl sm:text-3xl font-heading font-extrabold text-stone-100 tracking-tight mt-1">
            {getTranslation(language, 'gallery_title')}
          </h3>
          <p className="text-xs sm:text-sm text-stone-400">
            {getTranslation(language, 'gallery_subtitle')}
          </p>
        </div>


      </div>

      {/* Responsive Thumbnail Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {filteredItems.map((item, idx) => (
          <div
            key={item.id}
            onClick={() => {
              setSelectedIndex(idx);
            }}
            className="group relative aspect-square rounded-2xl overflow-hidden cursor-pointer bg-stone-900 border border-white/10 hover:border-emerald-500/40 transition-all duration-300 shadow-lg hover:shadow-emerald-950/40"
          >
            <img
              src={safeSrc(item.thumbnailUrl || item.imageUrl, DEFAULT_PLACE_IMAGE)}
              alt={item.title}
              onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_PLACE_IMAGE;
              }}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-80 group-hover:opacity-90 transition-opacity pointer-events-none" />

            {/* Elevation Tag */}
            <div className="absolute top-2 left-2 pointer-events-none">
              <span className="px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-mono font-bold text-emerald-400 border border-white/10">
                {item.elevation}
              </span>
            </div>

            {/* Thumbnail Bottom Info */}
            <div className="absolute bottom-2 left-2 right-2 pointer-events-none">
              <span className="text-[10px] text-stone-400 block truncate">
                {item.township}
              </span>
              <h5 className="text-xs font-bold text-stone-100 truncate group-hover:text-emerald-300 transition-colors">
                {language === 'bm' ? item.titleBm || item.title : item.title}
              </h5>
            </div>

            {/* Hover Expand Icon */}
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-emerald-950/60 backdrop-blur-[4px] pointer-events-none">
              <button 
                className="px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-bold shadow-xl pointer-events-auto cursor-pointer hover:bg-emerald-500"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedIndex(idx);
                }}
              >
                Details
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Full-Screen Focused Modal Details Viewer */}
      {activeItem && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-950/95 backdrop-blur-2xl p-2 sm:p-6 overflow-hidden"
          role="dialog"
          aria-modal="true"
          onClick={handleClose}
        >
          <div 
            className="relative w-full max-w-4xl max-h-[92dvh] flex flex-col bg-stone-900 rounded-2xl sm:rounded-3xl border border-emerald-500/30 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Top Close Bar */}
            <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-white/10 bg-stone-900/95 backdrop-blur-md z-30 shrink-0">
              <span className="text-xs font-mono font-bold text-emerald-400">Interactive Gallery Spotlight</span>
              <button
                onClick={handleClose}
                className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
              <div className="flex flex-col md:flex-row gap-4 sm:gap-6 items-start">
                  <div
                    ref={lightboxSwipe.setContainerRef}
                    {...lightboxSwipe.swipeHandlers}
                    style={{ touchAction: 'pan-y' }}
                    className="relative w-full md:w-1/2 h-56 sm:h-64 md:h-80 rounded-2xl overflow-hidden overscroll-contain bg-stone-950 shrink-0 border border-white/10 select-none"
                  >
                    <img
                      src={safeSrc(activeItem.imageUrl, DEFAULT_PLACE_IMAGE)}
                      alt={activeItem.title}
                      draggable={false}
                      style={lightboxSwipe.swipeTrackStyle}
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = DEFAULT_PLACE_IMAGE;
                      }}
                      className="w-full h-full object-cover select-none"
                    />
                    {filteredItems.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrev();
                          }}
                          aria-label={language === 'bm' ? 'Foto sebelumnya' : 'Previous photo'}
                          className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-stone-950/75 hover:bg-emerald-600 text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors z-10"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleNext();
                          }}
                          aria-label={language === 'bm' ? 'Foto seterusnya' : 'Next photo'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-stone-950/75 hover:bg-emerald-600 text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors z-10"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </>
                    )}
                  </div>
                  <div className="flex-1 space-y-3 sm:space-y-4 w-full">
                      <h2 className="text-lg sm:text-2xl font-bold text-white leading-snug break-words">
                        {language === 'bm' ? activeItem.titleBm || activeItem.title : activeItem.title}
                      </h2>
                      <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2.5 py-1 rounded-lg border border-emerald-500/30 font-bold">{activeItem.category}</span>
                          <span className="text-xs font-mono text-stone-300 bg-stone-800 px-2 py-0.5 rounded">{activeItem.elevation}</span>
                          <span className="text-xs font-bold text-emerald-300">{activeItem.township}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-stone-300 leading-relaxed whitespace-pre-line break-words">
                        {language === 'bm' ? activeItem.descriptionBm || activeItem.description : activeItem.description}
                      </p>
                      <button onClick={handleClose} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg">
                          <MapPin className="w-4 h-4" /> Return to Gallery
                      </button>
                  </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
