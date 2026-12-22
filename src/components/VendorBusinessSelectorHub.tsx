import React from 'react';
import {
  Plus,
  MapPin,
  ChevronRight,
  Store,
  ShieldCheck,
  LogOut,
  Globe,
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
  getVerificationPillMeta,
  getMytWelcomeGreeting,
  computeVendorCompletion,
} from '../config/sectorConfig';

interface VendorBusinessSelectorHubProps {
  listings: VendorListing[];
  ownerName: string;
  isAdmin: boolean;
  onSelectBusiness: (vendor: VendorListing, slug: VendorRouteSlug) => void;
  onAddBusiness: () => void;
  onOpenMainPage: () => void;
  onSignOut: () => void;
  onOpenAdmin?: () => void;
}

const SECTOR_ICONS: Record<VendorRouteSlug, React.ElementType> = {
  accommodation: BedDouble,
  deliveries: Truck,
  taxi: Car,
  'cakes-bakeries': Cake,
  'food-services': Utensils,
};

export const VendorBusinessSelectorHub: React.FC<VendorBusinessSelectorHubProps> = ({
  listings,
  ownerName,
  isAdmin,
  onSelectBusiness,
  onAddBusiness,
  onOpenMainPage,
  onSignOut,
  onOpenAdmin,
}) => {
  const greeting = getMytWelcomeGreeting();

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-950/70 text-stone-100 overflow-hidden">
      {/* Slim Top Strip */}
      <div className="shrink-0 flex items-center justify-between gap-3 px-4 md:px-6 py-2.5 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
        <div className="flex items-center gap-2 min-w-0">
          {isAdmin ? (
            <>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold uppercase tracking-wider shrink-0">
                Super Admin
              </span>
              <span className="text-xs text-stone-400 truncate">
                {listings.length} businesses
              </span>
            </>
          ) : (
            <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Store className="w-4 h-4" />
              <span>CamGo Partner Hub</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-xs font-semibold text-rose-300 hover:text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Admin Control Room →
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMainPage}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Main Page</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/15 text-stone-300 hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>

      {/* Scrollable Hub Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-8 py-6 md:py-10">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Personalized Welcome Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-emerald-400">
                {greeting.en} • {greeting.bm}
              </p>
              <h1 className="text-2xl md:text-3xl font-heading font-black text-white tracking-tight">
                {isAdmin ? 'My Businesses Hub' : `${greeting.en}, ${ownerName || 'Partner'}`}
              </h1>
              <p className="text-sm text-stone-400">
                {isAdmin
                  ? `Select any of ${listings.length} Cameron Highlands businesses to manage.`
                  : 'Choose which business you want to manage right now.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onAddBusiness}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Another Business</span>
            </button>
          </div>

          {/* Responsive Card Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
            {listings.map((biz) => {
              const slug = resolveVendorRouteSlug(biz);
              const cfg = getSectorConfig(slug);
              const Icon = SECTOR_ICONS[slug];
              const pill = getVerificationPillMeta(biz.verificationStatus);
              const completion = computeVendorCompletion(biz, slug);
              const unitCode = biz.sectorSpecifics?.accommodation?.units?.[0]?.unitCode;

              return (
                <button
                  key={biz.id}
                  type="button"
                  onClick={() => onSelectBusiness(biz, slug)}
                  className="group text-left p-4 md:p-5 rounded-2xl bg-stone-900/90 hover:bg-stone-850/90 border border-white/10 hover:border-emerald-500/40 transition-all shadow-lg flex flex-col gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-2xl overflow-hidden bg-stone-950 shrink-0 flex items-center justify-center">
                      {safeSrc(biz.logoUrl || biz.coverImage) ? (
                        <img
                          src={safeSrc(biz.logoUrl || biz.coverImage, DEFAULT_PLACE_IMAGE)}
                          alt={biz.businessName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Icon className={`w-6 h-6 ${cfg.accentTextClasses}`} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white truncate group-hover:text-emerald-300 transition-colors">
                          {biz.businessName}
                        </span>
                        <ChevronRight className="w-4 h-4 text-stone-500 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>

                      {unitCode && (
                        <span className="text-[11px] font-mono text-stone-400 block truncate">
                          Unit {unitCode}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 text-xs text-stone-400">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400/80 shrink-0" />
                        <span className="truncate">{biz.township}</span>
                      </div>
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${cfg.badgeClasses}`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{cfg.shortLabel}</span>
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${pill.classes}`}
                    >
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>{pill.label}</span>
                    </span>
                  </div>

                  {/* Mini Completion Indicator */}
                  <div className="pt-2 border-t border-white/5 space-y-1.5 mt-auto">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-stone-400">
                        {completion.isComplete ? 'Listing ready' : 'Setup progress'}
                      </span>
                      <span className="font-mono font-bold text-stone-200">{completion.percent}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${completion.percent}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
