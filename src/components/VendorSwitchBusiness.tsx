import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  ChevronDown,
  Check,
  MapPin,
  LayoutGrid,
  BedDouble,
  Truck,
  Car,
  Cake,
  Utensils,
} from 'lucide-react';
import { VendorListing } from '../types';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import {
  VendorRouteSlug,
  resolveVendorRouteSlug,
  getSectorConfig,
} from '../config/sectorConfig';

interface VendorSwitchBusinessProps {
  listings: VendorListing[];
  activeVendor: VendorListing | null;
  onSelect: (vendor: VendorListing) => void;
  onOpenSelectHub?: () => void;
}

const SECTOR_ICONS: Record<VendorRouteSlug, React.ElementType> = {
  accommodation: BedDouble,
  deliveries: Truck,
  taxi: Car,
  'cakes-bakeries': Cake,
  'food-services': Utensils,
};

export const VendorSwitchBusiness: React.FC<VendorSwitchBusinessProps> = ({
  listings,
  activeVendor,
  onSelect,
  onOpenSelectHub,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return listings;
    return listings.filter(
      (l) =>
        l.businessName.toLowerCase().includes(q) ||
        (l.propertyName || '').toLowerCase().includes(q) ||
        (l.township || '').toLowerCase().includes(q) ||
        (l.subCategory || '').toLowerCase().includes(q)
    );
  }, [listings, query]);

  const activeSlug = resolveVendorRouteSlug(activeVendor);
  const activeCfg = getSectorConfig(activeSlug);
  const ActiveIcon = SECTOR_ICONS[activeSlug];
  const unitCode = activeVendor?.sectorSpecifics?.accommodation?.units?.[0]?.unitCode;

  return (
    <div ref={wrapperRef} className="relative space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
          Switch Business
        </span>
        {listings.length >= 2 && onOpenSelectHub && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenSelectHub();
            }}
            className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <LayoutGrid className="w-3 h-3" />
            <span>All ({listings.length})</span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full p-2.5 rounded-xl bg-stone-900/95 hover:bg-stone-800/95 border border-white/10 transition-colors flex items-center gap-2.5 text-left cursor-pointer"
        aria-expanded={open}
      >
        <div className="w-9 h-9 rounded-lg overflow-hidden bg-stone-950 shrink-0 flex items-center justify-center">
          {safeSrc(activeVendor?.logoUrl || activeVendor?.coverImage) ? (
            <img
              src={safeSrc(activeVendor?.logoUrl || activeVendor?.coverImage, DEFAULT_PLACE_IMAGE)}
              alt={activeVendor?.businessName || 'Business'}
              className="w-full h-full object-cover"
            />
          ) : (
            <ActiveIcon className={`w-4 h-4 ${activeCfg.accentTextClasses}`} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white truncate">
            {activeVendor
              ? unitCode
                ? `${unitCode} — ${activeVendor.businessName}`
                : activeVendor.businessName
              : 'Select Business'}
          </div>
          <div className="text-[10px] text-stone-400 truncate flex items-center gap-1 mt-0.5">
            <span>{activeCfg.shortLabel}</span>
            {activeVendor?.township && (
              <>
                <span>•</span>
                <span>{activeVendor.township}</span>
              </>
            )}
          </div>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl bg-stone-900 border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-72">
          {listings.length > 2 && (
            <div className="p-2 border-b border-white/10 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${listings.length} businesses...`}
                  autoFocus
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-950 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:ring-1 focus:ring-emerald-500/60"
                />
              </div>
            </div>
          )}

          <div className="overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-stone-500">
                No matching businesses found.
              </div>
            ) : (
              filtered.map((biz) => {
                const isSelected = biz.id === activeVendor?.id;
                const slug = resolveVendorRouteSlug(biz);
                const cfg = getSectorConfig(slug);
                const bUnitCode = biz.sectorSpecifics?.accommodation?.units?.[0]?.unitCode;
                return (
                  <button
                    key={biz.id}
                    type="button"
                    onClick={() => {
                      onSelect(biz);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : 'text-stone-200 hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {bUnitCode ? `${bUnitCode} — ${biz.businessName}` : biz.businessName}
                      </div>
                      <div className="text-[10px] text-stone-400 flex items-center gap-1 truncate">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span>{biz.township}</span>
                        <span>•</span>
                        <span>{cfg.shortLabel}</span>
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
