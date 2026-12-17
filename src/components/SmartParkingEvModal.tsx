import React, { useState, useMemo, useEffect } from 'react';
import { Place, Language } from '../types';
import {
  Car,
  Zap,
  MapPin,
  X,
  ArrowLeft,
  AlertTriangle,
  Sparkles,
  Search,
  Navigation,
  ShieldCheck,
  Clock,
  Info,
  QrCode,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { firebaseService, VisualBackgroundsConfig } from '../services/firebase';
import { INITIAL_PLACES } from '../data/initialData';
import { safeSrc } from '../utils/safeMedia';
import bundledScan2PayPoster from '../assets/images/scan2pay_qr.jpeg';

export interface ParkingEvHub {
  id: string;
  name: string;
  nameBm?: string;
  township: string;
  totalBays?: number;
  availableBays?: number;
  status?:
    | 'Critical / Nearly Full'
    | 'High Demand'
    | 'Moderate'
    | 'Good Availability'
    | 'Locals Bypass Recommended';
  isParkingHub: boolean;
  isEvHub: boolean;
  evChargers: {
    type: string;
    powerKw: number;
    total?: number;
    available?: number;
    operator?: string;
    plugType?: string;
  }[];
  nearbySpots: string[];
  localTipEn: string;
  localTipBm: string;
  isLocalBypassZone?: boolean;
  coordinates: { lat: number; lng: number };
}

type SmartParkingPage = 'overview' | 'parking' | 'ev';

interface SmartParkingEvModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  places: Place[];
  onSelectOnMap?: (lat: number, lng: number, title: string) => void;
}

const STATIC_SEED_PLACE_IDS = new Set(INITIAL_PLACES.map((p) => p.id));

const EXCLUDED_UNRELATED_PLACE_IDS = new Set([
  'place-mw98zmb6', // Kea Farm Hotel
  'place-mwp3olxn', // Tulip Hotel & Apartment
  'place-mx4pjrj2', // Switch @ Cameron Centrum
]);

const NON_PARKING_SUBCATEGORIES = new Set([
  'hotels_resorts',
  'homestays',
  'guesthouses',
  'chalets_camping',
  'apartments',
  'telecommunication',
  'retail_shopping',
  'restaurants',
  'cafes_coffee',
  'breweries_distilleries',
  'shopping_malls',
  'attractions',
  'farms_gardens',
  'tea_plantations',
]);

const isExcludedUnrelatedPlace = (place: Place): boolean => {
  if (!place) return true;
  if (EXCLUDED_UNRELATED_PLACE_IDS.has(place.id)) return true;
  const n = (place.name || '').toLowerCase();
  return (
    n.includes('kea farm hotel') ||
    n.includes('switch @ cameron centrum') ||
    n.includes('switch@cameron centrum') ||
    n.includes('tulip hotel')
  );
};

const isEvTag = (tag: string): boolean => {
  const low = tag.toLowerCase().trim();
  return (
    /(?:^|[^a-z])ev(?:$|[^a-z])/.test(low) ||
    low.includes('evcharging') ||
    low.includes('pengecas') ||
    low.includes('charging') ||
    low.includes('charger')
  );
};

const isDedicatedParkingTag = (tag: string): boolean => {
  const low = tag.toLowerCase().trim();
  if (low.includes('freeparking') || low.includes('free parking')) return false;
  return (
    low === 'smart parking' ||
    low === 'public parking complex' ||
    low === 'parking' ||
    low === 'parkir' ||
    low === 'parkibg' ||
    low.includes('letak kereta') ||
    low.includes('bypass parking')
  );
};

const isDynamicLivePlace = (place: Place): boolean => {
  if (!place || !place.id) return false;
  if (isExcludedUnrelatedPlace(place)) return false;
  const hasDynamicMetadata = Boolean(
    place.updatedByAdmin ||
      place.updatedAt ||
      place.createdAt ||
      (typeof place.totalBays === 'number' && place.totalBays > 0) ||
      (Array.isArray(place.evChargers) && place.evChargers.length > 0)
  );
  // Untouched static seed entries from INITIAL_PLACES are excluded so only real dynamic data is shown
  if (STATIC_SEED_PLACE_IDS.has(place.id) && !hasDynamicMetadata) {
    return false;
  }
  return true;
};

const mapPlaceToParkingEvHub = (place: Place): ParkingEvHub => {
  const tagsLower = (place.tags || []).map((t) => t.toLowerCase());
  const nameLower = (place.name || '').toLowerCase();

  const evChargers: ParkingEvHub['evChargers'] = Array.isArray(place.evChargers)
    ? place.evChargers.filter(
        (c) =>
          c &&
          typeof c.type === 'string' &&
          c.type.trim().length > 0 &&
          !(
            c.operator === 'CamGo Verified Hub' &&
            c.type === 'AC Destination Charger' &&
            c.powerKw === 22
          )
      )
    : [];

  const isEv =
    !isExcludedUnrelatedPlace(place) &&
    (place.subCategory === 'fuel_ev_charging' ||
      evChargers.length > 0 ||
      tagsLower.some(isEvTag) ||
      nameLower.includes('charging') ||
      nameLower.includes('ev station') ||
      nameLower.includes('ev charger'));

  const isNonParkingVenue =
    NON_PARKING_SUBCATEGORIES.has(place.subCategory) &&
    !nameLower.includes('parking') &&
    !nameLower.includes('parkir');

  const hasRealBays =
    !isNonParkingVenue &&
    typeof place.totalBays === 'number' &&
    place.totalBays > 0 &&
    typeof place.availableBays === 'number' &&
    place.availableBays >= 0;
  const totalBays = hasRealBays ? place.totalBays : undefined;
  const availableBays = hasRealBays
    ? Math.min(place.totalBays!, Math.max(0, place.availableBays!))
    : undefined;

  const isParking =
    !isExcludedUnrelatedPlace(place) &&
    !isNonParkingVenue &&
    (place.subCategory === 'parking' ||
      hasRealBays ||
      tagsLower.some(isDedicatedParkingTag) ||
      nameLower.includes('parking') ||
      nameLower.includes('parkir'));

  let status: ParkingEvHub['status'] | undefined;
  if (place.parkingStatus === 'private_available') {
    status = 'Good Availability';
  } else if (place.parkingStatus === 'street_busy') {
    status = 'High Demand';
  } else if (place.parkingStatus === 'valet_only') {
    status = 'Moderate';
  } else if (hasRealBays && availableBays !== undefined && totalBays) {
    const ratio = availableBays / totalBays;
    if (ratio < 0.1) status = 'Critical / Nearly Full';
    else if (ratio < 0.3) status = 'Moderate';
    else status = 'Good Availability';
  }

  if (tagsLower.some((t) => t.includes('bypass'))) {
    status = 'Locals Bypass Recommended';
  }

  return {
    id: place.id,
    name: place.name,
    nameBm: place.nameBm,
    township: place.township,
    totalBays,
    availableBays,
    status,
    isParkingHub: isParking,
    isEvHub: isEv,
    evChargers,
    nearbySpots: (place.tags || []).slice(0, 3),
    localTipEn: place.description,
    localTipBm: place.descriptionBm || place.description,
    isLocalBypassZone: tagsLower.some(
      (t) => t.includes('bypass') || t.includes('quiet')
    ),
    coordinates: place.coordinates,
  };
};

export const SmartParkingEvModal: React.FC<SmartParkingEvModalProps> = ({
  isOpen,
  onClose,
  language,
  places,
  onSelectOnMap,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [activePage, setActivePage] = useState<SmartParkingPage>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyBypass, setOnlyBypass] = useState(false);
  const [selectedTownship, setSelectedTownship] = useState<string>('all');
  const [showScan2PayModal, setShowScan2PayModal] = useState(false);
  const [visualBackgrounds, setVisualBackgrounds] = useState<VisualBackgroundsConfig>(() =>
    firebaseService.getVisualBackgrounds()
  );
  const [scan2PayFallbackStage, setScan2PayFallbackStage] = useState<0 | 1 | 2>(0);

  const isBm = language === 'bm';

  useEffect(() => {
    return firebaseService.subscribeVisualBackgrounds((cfg) => {
      setVisualBackgrounds(cfg);
      setScan2PayFallbackStage(0);
    });
  }, []);

  useEffect(() => {
    if (!showScan2PayModal) return;
    setScan2PayFallbackStage(0);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowScan2PayModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showScan2PayModal]);

  useEffect(() => {
    if (!isOpen) {
      setShowScan2PayModal(false);
      setActivePage('overview');
      setSearchQuery('');
      setOnlyBypass(false);
      setSelectedTownship('all');
    }
  }, [isOpen]);

  const dynamicHubs = useMemo(() => {
    return places
      .filter((p) => {
        if (!isDynamicLivePlace(p)) return false;
        const isParkingSubcat = p.subCategory === 'parking';
        const isEvSubcat = p.subCategory === 'fuel_ev_charging';
        const hasIntentionalTag = (p.tags || []).some((t) => isDedicatedParkingTag(t) || isEvTag(t));
        const hasIntentionalName =
          p.name.toLowerCase().includes('parking') ||
          p.name.toLowerCase().includes('parkir') ||
          p.name.toLowerCase().includes('charging') ||
          p.name.toLowerCase().includes('ev station') ||
          p.name.toLowerCase().includes('ev charger');
        const hasLiveFields =
          (typeof p.totalBays === 'number' && p.totalBays > 0 && !NON_PARKING_SUBCATEGORIES.has(p.subCategory)) ||
          (Array.isArray(p.evChargers) && p.evChargers.length > 0);

        return isParkingSubcat || isEvSubcat || hasIntentionalTag || hasIntentionalName || hasLiveFields;
      })
      .map(mapPlaceToParkingEvHub)
      .filter((h) => h.isParkingHub || h.isEvHub);
  }, [places]);

  const parkingHubs = useMemo(
    () => dynamicHubs.filter((h) => h.isParkingHub),
    [dynamicHubs]
  );

  const evHubs = useMemo(
    () => dynamicHubs.filter((h) => h.isEvHub || h.evChargers.length > 0),
    [dynamicHubs]
  );

  if (!shouldRender) return null;

  const q = searchQuery.toLowerCase().trim();

  const filterList = (source: ParkingEvHub[], applyBypassFilter: boolean) =>
    source.filter((hub) => {
      const matchSearch =
        !q ||
        hub.name.toLowerCase().includes(q) ||
        (hub.nameBm && hub.nameBm.toLowerCase().includes(q)) ||
        hub.township.toLowerCase().includes(q) ||
        hub.nearbySpots.some((s) => s.toLowerCase().includes(q));

      const matchTown = selectedTownship === 'all' || hub.township === selectedTownship;
      const matchBypass = !applyBypassFilter || Boolean(hub.isLocalBypassZone);
      return matchSearch && matchTown && matchBypass;
    });

  const filteredParkingHubs = filterList(parkingHubs, onlyBypass);
  const filteredEvHubs = filterList(evHubs, false);

  const hubsWithRealBays = parkingHubs.filter(
    (h) =>
      typeof h.totalBays === 'number' &&
      h.totalBays > 0 &&
      typeof h.availableBays === 'number'
  );
  const totalAvailableBays = hubsWithRealBays.reduce(
    (acc, h) => acc + (h.availableBays || 0),
    0
  );
  const realEvPorts = evHubs.reduce(
    (acc, h) =>
      acc +
      h.evChargers.reduce(
        (cAcc, c) => cAcc + (typeof c.available === 'number' ? c.available : 0),
        0
      ),
    0
  );

  const openCategoryPage = (target: 'parking' | 'ev') => {
    setSearchQuery('');
    setSelectedTownship('all');
    setOnlyBypass(false);
    setActivePage(target);
  };

  const renderHubCard = (hub: ParkingEvHub, mode: 'parking' | 'ev') => {
    const hasRealBayCount =
      typeof hub.totalBays === 'number' &&
      hub.totalBays > 0 &&
      typeof hub.availableBays === 'number';
    const availabilityRatio = hasRealBayCount
      ? (hub.availableBays as number) / (hub.totalBays as number)
      : 0;
    const isCritical = hasRealBayCount && (hub.availableBays as number) < 20;

    return (
      <div
        key={hub.id}
        className="p-4 sm:p-5 rounded-3xl bg-stone-950/90 border border-white/10 hover:border-emerald-500/40 transition-all shadow-2xl flex flex-col justify-between gap-3 relative overflow-hidden group"
      >
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                {hub.township}
              </span>
              {hub.isEvHub && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/30 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-amber-400" />
                  <span>EV Hub</span>
                </span>
              )}
              {hub.isLocalBypassZone && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-teal-300 bg-teal-500/15 px-2 py-0.5 rounded-full border border-teal-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-teal-400" />
                  <span>Local Bypass</span>
                </span>
              )}
            </div>

            {hub.status && (
              <span
                className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                  isCritical || hub.status === 'High Demand'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : hub.status === 'Moderate'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isCritical || hub.status === 'High Demand'
                      ? 'bg-rose-500'
                      : hub.status === 'Moderate'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                />
                <span>{hub.status}</span>
              </span>
            )}
          </div>

          <h3 className="text-base font-heading font-black text-stone-100 group-hover:text-emerald-300 transition-colors">
            {isBm && hub.nameBm ? hub.nameBm : hub.name}
          </h3>

          {mode === 'parking' && hasRealBayCount && (
            <div className="p-3 rounded-2xl bg-stone-900 border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-stone-300 flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-emerald-400" />
                  <span>{isBm ? 'Kekosongan Petak:' : 'Parking Availability:'}</span>
                </span>
                <span
                  className={`tabular-nums font-mono ${
                    isCritical ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {hub.availableBays} / {hub.totalBays} {isBm ? 'Kosong' : 'Bays Free'}
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-stone-950 overflow-hidden border border-white/5">
                <div
                  className={`h-full transition-all duration-500 ${
                    isCritical
                      ? 'bg-rose-500'
                      : availabilityRatio < 0.3
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.round(availabilityRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {hub.evChargers.length > 0 && (
            <div className="p-3 rounded-2xl bg-stone-900/80 border border-amber-500/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>{isBm ? 'Unit Pengecas EV:' : 'EV Charging Bays:'}</span>
                </span>
              </div>

              <div className="space-y-1.5">
                {hub.evChargers.map((c, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-xs p-2 rounded-xl bg-stone-950 border border-white/5"
                  >
                    <div>
                      <div className="font-bold text-stone-200">
                        {c.type}
                        {c.powerKw ? ` (${c.powerKw}kW)` : ''}
                      </div>
                      {(c.operator || c.plugType) && (
                        <div className="text-[10px] text-stone-400 font-mono">
                          {[c.operator, c.plugType].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </div>
                    {typeof c.total === 'number' &&
                      c.total > 0 &&
                      typeof c.available === 'number' && (
                        <div className="text-right font-mono tabular-nums">
                          <span
                            className={`font-bold block ${
                              c.available > 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {c.available} / {c.total} {isBm ? 'Kosong' : 'Free'}
                          </span>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {hub.nearbySpots.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-1">
              <span className="text-[10px] text-stone-500 font-bold uppercase mr-1">
                {isBm ? 'Berdekatan:' : 'Nearby:'}
              </span>
              {hub.nearbySpots.map((spot, i) => (
                <span
                  key={i}
                  className="text-[10px] font-medium px-2 py-0.5 rounded-lg bg-stone-900 text-stone-300 border border-white/5"
                >
                  {spot}
                </span>
              ))}
            </div>
          )}

          {(hub.localTipBm || hub.localTipEn) && (
            <div className="p-3 rounded-2xl bg-emerald-950/25 border border-emerald-500/25 text-xs text-stone-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong className="text-emerald-400 block font-bold mb-0.5">
                  {isBm ? 'Nota Lokasi:' : 'Location Details:'}
                </strong>
                <span>{isBm ? hub.localTipBm : hub.localTipEn}</span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              onClose();
              if (onSelectOnMap) {
                onSelectOnMap(hub.coordinates.lat, hub.coordinates.lng, hub.name);
              } else {
                window.dispatchEvent(
                  new CustomEvent('focus-hotspot-on-map', {
                    detail: [hub.coordinates.lat, hub.coordinates.lng],
                  })
                );
                window.dispatchEvent(new CustomEvent('open-map-modal'));
              }
            }}
            className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-center transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isBm ? 'Lihat di Peta GPS' : 'View on GPS Map'}</span>
          </button>

          <a
            href={`https://www.google.com/maps/search/?api=1&query=${hub.coordinates.lat},${hub.coordinates.lng}`}
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 transition-colors flex items-center gap-1.5 cursor-pointer font-bold shrink-0"
            title="Open in Google Maps"
          >
            <Navigation className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{isBm ? 'Arah' : 'Directions'}</span>
          </a>
        </div>
      </div>
    );
  };

  const renderFilterControls = (includeBypassToggle: boolean) => (
    <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-3">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activePage === 'ev'
                ? isBm
                  ? 'Cari stesen pengecas EV, pengecas pantas, pekan...'
                  : 'Search EV charger, operator, township...'
                : isBm
                ? 'Cari kawasan parkir, pekan...'
                : 'Search parking zone, township...'
            }
            className="w-full min-h-[44px] pl-9 pr-9 py-2 rounded-xl bg-stone-900 border border-white/15 text-xs text-stone-100 placeholder-stone-400 outline-none focus:border-emerald-400 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="w-full sm:w-48">
          <select
            value={selectedTownship}
            onChange={(e) => setSelectedTownship(e.target.value)}
            className="w-full min-h-[44px] py-2 px-3 rounded-xl bg-stone-900 border border-white/15 text-xs font-semibold text-stone-200 outline-none cursor-pointer"
          >
            <option value="all">{isBm ? 'Semua Pekan' : 'All Townships'}</option>
            <option value="Brinchang">Brinchang</option>
            <option value="Tanah Rata">Tanah Rata</option>
            <option value="Kea Farm">Kea Farm</option>
            <option value="Kampung Raja">Kampung Raja</option>
            <option value="Tringkap">Tringkap</option>
            <option value="Ringlet">Ringlet</option>
          </select>
        </div>
      </div>

      {includeBypassToggle && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/5">
          <button
            type="button"
            onClick={() => setOnlyBypass((v) => !v)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              onlyBypass
                ? 'bg-teal-600 text-white shadow-md'
                : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-teal-300" />
            <span>{isBm ? 'Zon Pintasan Penduduk Sahaja' : 'Locals Quiet Bypass Only'}</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className={`fixed inset-0 z-[120] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="parking" />

      {/* ===================================================================
          LANDING OVERVIEW PAGE: Two Clickable Capsules (Parking & EV Charging)
         =================================================================== */}
      {activePage === 'overview' && (
        <div className="w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden relative z-10">
          <header className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md z-30 gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0 shadow-inner">
                <Car className="w-4 h-4 sm:w-5 sm:h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 sm:gap-2 mb-0.5 flex-wrap">
                  <span className="text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                    {isBm ? 'DIREKTORI LANGSUNG' : 'LIVE DIRECTORY'}
                  </span>
                </div>
                <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
                  {isBm
                    ? 'Carian Petak Letak Kereta & Stesen Pengecas EV'
                    : 'Smart Parking & EV Charging Bay Finder'}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </header>

          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {/* Primary Two Clickable Capsules: Parking | EV Charging */}
            <section aria-label={isBm ? 'Pilih Kategori' : 'Select Dedicated View'} className="space-y-3">
              <p className="text-xs font-semibold text-stone-300">
                {isBm
                  ? 'Pilih kapsul di bawah untuk membuka halaman penuh berasingan bagi data langsung Parking atau EV Charging:'
                  : 'Select a capsule below to open its dedicated full-page view for live Parking or EV Charging records:'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Capsule 1: Parking */}
                <button
                  type="button"
                  onClick={() => openCategoryPage('parking')}
                  className="group w-full min-h-[112px] p-5 rounded-full sm:rounded-3xl bg-gradient-to-br from-emerald-950/90 via-[#0a1c15] to-stone-950 border-2 border-emerald-500/45 hover:border-emerald-400 shadow-xl flex items-center justify-between gap-4 text-left cursor-pointer active:scale-[0.98] transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                      <Car className="w-6 h-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-base sm:text-lg font-heading font-black text-white group-hover:text-emerald-300 transition-colors">
                        {isBm ? 'Parking' : 'Parking'}
                      </div>
                      <p className="text-xs text-stone-300 mt-0.5 tabular-nums">
                        {parkingHubs.length > 0
                          ? `${parkingHubs.length} ${isBm ? 'rekod langsung' : 'live records'}`
                          : isBm
                          ? 'Tiada rekod langsung'
                          : 'No live records yet'}
                      </p>
                    </div>
                  </div>
                  <span className="min-h-[40px] px-3.5 py-2 rounded-full bg-emerald-500 text-stone-950 font-black text-xs inline-flex items-center gap-1 shrink-0 group-hover:bg-emerald-400 transition-colors">
                    <span>{isBm ? 'Buka' : 'Open'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>

                {/* Capsule 2: EV Charging */}
                <button
                  type="button"
                  onClick={() => openCategoryPage('ev')}
                  className="group w-full min-h-[112px] p-5 rounded-full sm:rounded-3xl bg-gradient-to-br from-amber-950/75 via-[#181408] to-stone-950 border-2 border-amber-500/45 hover:border-amber-400 shadow-xl flex items-center justify-between gap-4 text-left cursor-pointer active:scale-[0.98] transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                      <Zap className="w-6 h-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-base sm:text-lg font-heading font-black text-white group-hover:text-amber-300 transition-colors">
                        {isBm ? 'EV Charging' : 'EV Charging'}
                      </div>
                      <p className="text-xs text-stone-300 mt-0.5 tabular-nums">
                        {evHubs.length > 0
                          ? `${evHubs.length} ${isBm ? 'stesen langsung' : 'live stations'}`
                          : isBm
                          ? 'Tiada rekod langsung'
                          : 'No live stations yet'}
                      </p>
                    </div>
                  </div>
                  <span className="min-h-[40px] px-3.5 py-2 rounded-full bg-amber-400 text-stone-950 font-black text-xs inline-flex items-center gap-1 shrink-0 group-hover:bg-amber-300 transition-colors">
                    <span>{isBm ? 'Buka' : 'Open'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              </div>
            </section>

            {/* Dual Benefit Info Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/80 via-stone-950 to-stone-900 border border-emerald-500/30 shadow-xl space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{isBm ? 'Manfaat Penduduk Tempatan:' : 'Beneficial for Locals:'}</span>
                </div>
                <p className="text-xs text-stone-300 leading-relaxed">
                  {isBm
                    ? 'Membantu penduduk elak zon komersial sesak waktu cuti sekolah dengan rujukan laluan pintasan yang dikemas kini.'
                    : 'Helps residents bypass congested commercial corridors during peak holidays using live verified entries.'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-950/80 via-stone-950 to-stone-900 border border-teal-500/30 shadow-xl space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-teal-300">
                  <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
                  <span>{isBm ? 'Manfaat Pelancong:' : 'Beneficial for Tourists:'}</span>
                </div>
                <p className="text-xs text-stone-300 leading-relaxed">
                  {isBm
                    ? 'Semak status parkir, caj majlis MDCH & lokasi pengecas EV secara berasingan tanpa kekeliruan data.'
                    : 'Browse real Parking availability, official MDCH municipal rates, and EV Charging stations in clean dedicated views.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          DEDICATED FULL-PAGE VIEW 1: PARKING
         =================================================================== */}
      {activePage === 'parking' && (
        <div className="fixed inset-0 z-[130] bg-slate-950 w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden">
          <FullPageModalBackdrop modalId="parking" />
          <header className="relative z-30 shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setActivePage('overview')}
                aria-label={isBm ? 'Kembali' : 'Back'}
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                <Car className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white leading-tight truncate">
                  {isBm ? 'Parking Cameron Highlands' : 'Parking'}
                </h2>
                <p className="text-[11px] text-emerald-300 font-mono tabular-nums truncate">
                  {parkingHubs.length} {isBm ? 'rekod dinamik' : 'live records'}
                  {hubsWithRealBays.length > 0 ? ` · ${totalAvailableBays} free bays` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCategoryPage('ev')}
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>EV Charging</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          <div
            className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-5 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {renderFilterControls(true)}

            {/* Dynamic Live Parking Hub List or Honest Empty State */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredParkingHubs.length === 0 ? (
                <div className="col-span-full p-8 text-center rounded-3xl bg-stone-950/90 border border-white/10 space-y-3">
                  <Car className="w-9 h-9 text-stone-500 mx-auto" />
                  <h3 className="text-sm sm:text-base font-heading font-bold text-stone-100">
                    {parkingHubs.length === 0
                      ? isBm
                        ? 'Tiada rekod parkir langsung tersedia buat masa ini'
                        : 'No live parking records available'
                      : isBm
                      ? 'Tiada rekod parkir sepadan dengan penapis anda'
                      : 'No parking records match your filter'}
                  </h3>
                  <p className="text-xs text-stone-400 max-w-md mx-auto leading-relaxed">
                    {parkingHubs.length === 0
                      ? isBm
                        ? 'Halaman ini hanya memaparkan kompleks parkir atau kemas kini petak langsung yang ditambah oleh pentadbir atau rakan berdaftar.'
                        : 'This page displays only real, dynamically published parking complexes and live bay reports. No placeholder entries are shown.'
                      : isBm
                      ? 'Cuba tetapkan semula carian atau pilihan pekan.'
                      : 'Try resetting your search query or township filter.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                    {(searchQuery || selectedTownship !== 'all' || onlyBypass) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedTownship('all');
                          setOnlyBypass(false);
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                      >
                        {isBm ? 'Set Semula Penapis' : 'Reset Filters'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCategoryPage('ev')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-300 border border-amber-500/30 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Zap className="w-4 h-4" />
                      <span>{isBm ? 'Lihat Halaman EV Charging' : 'Open EV Charging Page'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                filteredParkingHubs.map((hub) => renderHubCard(hub, 'parking'))
              )}
            </div>

            {/* Official Municipal Parking Policy & Scan2Pay */}
            <div className="p-4 rounded-3xl bg-stone-950/85 border border-amber-500/30 shadow-xl space-y-4">
              <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-stone-100 uppercase tracking-tight">
                    {isBm
                      ? 'Polisi & Kadar Parkir Majlis (MDCH)'
                      : 'Municipal Parking Policy & Rates (MDCH)'}
                  </h4>
                  <p className="text-[10px] text-stone-400 font-mono">
                    Official Cameron Highlands Parking Regulations
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">
                        {isBm ? 'Waktu Operasi' : 'Operating Hours'}
                      </span>
                      <span className="text-xs text-stone-200 font-medium">
                        {isBm
                          ? 'Isnin hingga Ahad (termasuk cuti umum)'
                          : 'Monday to Sunday (including public holidays)'}
                      </span>
                      <span className="text-xs font-black text-amber-400 block">
                        8:00 AM – 6:00 PM
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Car className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">
                        {isBm ? 'Kadar Sejam Standard' : 'Standard Hourly Rate'}
                      </span>
                      <span className="text-sm font-black text-white tabular-nums">
                        RM 0.60 <span className="text-[10px] text-stone-400">/ hour</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4 p-2.5 rounded-xl bg-stone-900 border border-white/5">
                    <div>
                      <span className="text-[9px] font-bold text-stone-400 uppercase block">
                        {isBm ? 'Pas Harian' : 'Daily Pass'}
                      </span>
                      <span className="text-xs font-black text-white tabular-nums">RM 6.00</span>
                    </div>
                    <div className="h-6 w-px bg-white/10" />
                    <div className="text-right">
                      <span className="text-[9px] font-bold text-stone-400 uppercase block">
                        {isBm ? 'Pas Bulanan' : 'Monthly Pass'}
                      </span>
                      <span className="text-xs font-black text-white tabular-nums">RM 80.00</span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Zap className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">
                          {isBm ? 'Kaedah Pembayaran' : 'Payment Methods'}
                        </span>
                        <p className="text-[11px] text-stone-300 leading-snug">
                          {isBm ? (
                            <>
                              Bayaran digital melalui{' '}
                              <span className="text-cyan-400 font-bold">Aplikasi PahangGo</span> atau
                              kupon gores fizikal.
                            </>
                          ) : (
                            <>
                              Processed digitally via{' '}
                              <span className="text-cyan-400 font-bold">PahangGo App</span> or
                              physical scratch coupons from local vendors.
                            </>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowScan2PayModal(true)}
                        className="min-h-[44px] px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-stone-950 font-black text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
                      >
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>Scan2Pay</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] font-black text-rose-300 uppercase tracking-widest block mb-0.5">
                    {isBm ? 'Penguatkuasaan & Kompaun' : 'Enforcement & Penalties'}
                  </span>
                  <p className="text-[11px] text-rose-200/80 leading-relaxed">
                    {isBm
                      ? 'Gagal mempamerkan kupon sah atau sesi digital aktif boleh dikenakan kompaun majlis antara RM 30.00 – RM 300.00.'
                      : 'Failing to display valid coupons or maintain an active digital session results in municipal compounds ranging between RM 30.00 – RM 300.00.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          DEDICATED FULL-PAGE VIEW 2: EV CHARGING
         =================================================================== */}
      {activePage === 'ev' && (
        <div className="fixed inset-0 z-[130] bg-slate-950 w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden">
          <FullPageModalBackdrop modalId="parking" />
          <header className="relative z-30 shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setActivePage('overview')}
                aria-label={isBm ? 'Kembali' : 'Back'}
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                <Zap className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white leading-tight truncate">
                  {isBm ? 'Stesen Pengecas EV' : 'EV Charging'}
                </h2>
                <p className="text-[11px] text-amber-300 font-mono tabular-nums truncate">
                  {evHubs.length} {isBm ? 'stesen langsung' : 'live stations'}
                  {realEvPorts > 0 ? ` · ${realEvPorts} free ports` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openCategoryPage('parking')}
                className="min-h-[40px] px-3 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Car className="w-3.5 h-3.5" />
                <span>Parking</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          <div
            className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-5 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            {renderFilterControls(false)}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEvHubs.length === 0 ? (
                <div className="col-span-full p-8 text-center rounded-3xl bg-stone-950/90 border border-white/10 space-y-3">
                  <Zap className="w-9 h-9 text-amber-400/70 mx-auto" />
                  <h3 className="text-sm sm:text-base font-heading font-bold text-stone-100">
                    {evHubs.length === 0
                      ? isBm
                        ? 'Tiada rekod stesen pengecas EV langsung tersedia buat masa ini'
                        : 'No live EV charging stations available'
                      : isBm
                      ? 'Tiada stesen EV sepadan dengan penapis anda'
                      : 'No EV stations match your filter'}
                  </h3>
                  <p className="text-xs text-stone-400 max-w-md mx-auto leading-relaxed">
                    {evHubs.length === 0
                      ? isBm
                        ? 'Halaman ini hanya memaparkan stesen pengecas EV langsung yang diterbitkan secara dinamik tanpa data palsu.'
                        : 'This page displays only real, dynamically published EV charging station records and charger availability.'
                      : isBm
                      ? 'Cuba tetapkan semula carian atau pilihan pekan.'
                      : 'Try resetting your search query or township filter.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                    {(searchQuery || selectedTownship !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedTownship('all');
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-black cursor-pointer"
                      >
                        {isBm ? 'Set Semula Penapis' : 'Reset Filters'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCategoryPage('parking')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-emerald-500/30 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Car className="w-4 h-4" />
                      <span>{isBm ? 'Lihat Halaman Parking' : 'Open Parking Page'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                filteredEvHubs.map((hub) => renderHubCard(hub, 'ev'))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full-View Modal: MDCH Scan2Pay QR Parkir */}
      {showScan2PayModal &&
        (() => {
          const adminCustomQr = visualBackgrounds.scan2PayQrUrl?.trim();
          const activePosterSrc =
            scan2PayFallbackStage === 0 && adminCustomQr
              ? safeSrc(adminCustomQr, bundledScan2PayPoster)
              : scan2PayFallbackStage <= 1
              ? bundledScan2PayPoster
              : '/assets/aistudio/scan3_9bb65ab1.jpeg';

          return (
            <div
              className="fixed inset-0 z-[160] bg-[#060f0c]/95 backdrop-blur-md flex flex-col overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Scan2Pay Cameron Highlands QR Parkir"
              onClick={() => setShowScan2PayModal(false)}
            >
              <header
                className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 min-h-[58px] py-3 border-b border-white/10 bg-[#08130f]/95"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 shrink-0">
                    <QrCode className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="no-mobile-clamp text-sm sm:text-base font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
                      Scan2Pay @ Cameron Highlands
                    </h3>
                    <p className="no-mobile-clamp text-[11px] font-mono text-cyan-300 leading-tight whitespace-normal break-words">
                      MDCH QR Parkir
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScan2PayModal(false)}
                  aria-label="Close Scan2Pay"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </header>

              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex justify-center p-3 sm:p-6"
                onClick={() => setShowScan2PayModal(false)}
              >
                <div
                  className="max-w-xl w-full my-auto flex flex-col items-center justify-center gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <img
                    src={activePosterSrc}
                    alt="MDCH Scan2Pay Cameron Highlands QR Parkir"
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (scan2PayFallbackStage < 2) {
                        setScan2PayFallbackStage((prev) => (prev === 0 ? 1 : 2));
                      }
                    }}
                    className="w-auto h-auto max-w-full max-h-[calc(100dvh-10rem)] object-contain rounded-2xl shadow-2xl border border-white/15 bg-white"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                    <a
                      href={activePosterSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Buka Imej Penuh' : 'Open Full Poster'}</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
