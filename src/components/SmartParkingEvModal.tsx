import React, { useState, useMemo, useEffect } from 'react';
import { Place, Language } from '../types';
import {
  Car,
  Zap,
  MapPin,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Search,
  Navigation,
  ShieldCheck,
  BatteryCharging,
  Clock,
  Info,
  Users,
  Eye,
  Filter,
  ArrowUpRight,
  Loader2,
  RotateCcw,
  QrCode,
  ExternalLink,
} from 'lucide-react';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  firebaseService,
  VisualBackgroundsConfig,
} from '../services/firebase';
import { safeSrc } from '../utils/safeMedia';
import bundledScan2PayPoster from '../assets/images/scan2pay_qr.jpeg';

export interface ParkingEvHub {
  id: string;
  name: string;
  nameBm?: string;
  township: string;
  totalBays?: number;
  availableBays?: number;
  status?: 'Critical / Nearly Full' | 'High Demand' | 'Moderate' | 'Good Availability' | 'Locals Bypass Recommended';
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

interface SmartParkingEvModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  places: Place[];
  onSelectOnMap?: (lat: number, lng: number, title: string) => void;
}

const mapPlaceToParkingEvHub = (place: Place): ParkingEvHub => {
  const isEv =
    place.subCategory === 'fuel_ev_charging' ||
    place.tags.some((t) => {
      const low = t.toLowerCase();
      return low.includes('ev') || low.includes('pengecas') || low.includes('charging') || low.includes('charger');
    });

  // Only expose bay counts when real Admin/Firestore numbers exist
  const hasRealBays =
    typeof place.totalBays === 'number' &&
    place.totalBays > 0 &&
    typeof place.availableBays === 'number' &&
    place.availableBays >= 0;
  const totalBays = hasRealBays ? place.totalBays : undefined;
  const availableBays = hasRealBays ? Math.min(place.totalBays!, Math.max(0, place.availableBays!)) : undefined;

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

  if (place.tags.some((t) => t.toLowerCase().includes('bypass'))) {
    status = 'Locals Bypass Recommended';
  }

  // Only include real EV charger telemetry stored on the place document (no synthetic AC Destination Charger entries)
  const evChargers: ParkingEvHub['evChargers'] = Array.isArray(place.evChargers)
    ? place.evChargers.filter(
        (c) =>
          c &&
          typeof c.type === 'string' &&
          c.type.trim().length > 0 &&
          !(c.operator === 'CamGo Verified Hub' && c.type === 'AC Destination Charger' && c.powerKw === 22)
      )
    : [];

  return {
    id: place.id,
    name: place.name,
    nameBm: place.nameBm,
    township: place.township,
    totalBays,
    availableBays,
    status,
    isEvHub: isEv,
    evChargers,
    nearbySpots: place.tags.slice(0, 3),
    localTipEn: place.description,
    localTipBm: place.descriptionBm || place.description,
    isLocalBypassZone: place.tags.some((t) => t.toLowerCase().includes('bypass') || t.toLowerCase().includes('quiet')),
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
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'ev' | 'bypass'>('all');
  const [selectedTownship, setSelectedTownship] = useState<string>('all');
  const [showScan2PayModal, setShowScan2PayModal] = useState(false);
  const [visualBackgrounds, setVisualBackgrounds] = useState<VisualBackgroundsConfig>(() =>
    firebaseService.getVisualBackgrounds()
  );
  const [scan2PayFallbackStage, setScan2PayFallbackStage] = useState<0 | 1 | 2>(0);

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
    }
  }, [isOpen]);

  const realHubs = useMemo(() => {
    return places
      .filter((p) => {
        const isEvSubcat = p.subCategory === 'fuel_ev_charging';
        const hasIntentionalTag = p.tags.some((t) => {
          const low = t.toLowerCase();
          return low === 'smart parking' || low === 'ev charging' || low === 'public parking complex' || low === 'ev fast charger';
        });
        const hasIntentionalName =
          p.name.toLowerCase().includes('parking complex') ||
          p.name.toLowerCase().includes('charging station') ||
          p.name.toLowerCase().includes('ev station');

        return isEvSubcat || hasIntentionalTag || hasIntentionalName;
      })
      .map(mapPlaceToParkingEvHub);
  }, [places]);

  if (!shouldRender) return null;

  const q = searchQuery.toLowerCase().trim();

  const filteredHubs = realHubs.filter((hub) => {
    const matchSearch =
      !q ||
      hub.name.toLowerCase().includes(q) ||
      (hub.nameBm && hub.nameBm.toLowerCase().includes(q)) ||
      hub.township.toLowerCase().includes(q) ||
      hub.nearbySpots.some((s) => s.toLowerCase().includes(q));

    const matchTown = selectedTownship === 'all' || hub.township === selectedTownship;

    let matchType = true;
    if (filterType === 'ev') {
      matchType = hub.isEvHub || hub.evChargers.length > 0;
    } else if (filterType === 'bypass') {
      matchType = Boolean(hub.isLocalBypassZone);
    }

    return matchSearch && matchTown && matchType;
  });

  const hubsWithRealBays = realHubs.filter(
    (h) => typeof h.totalBays === 'number' && h.totalBays > 0 && typeof h.availableBays === 'number'
  );
  const totalAvailableBays = hubsWithRealBays.reduce((acc, h) => acc + (h.availableBays || 0), 0);
  const realEvPorts = realHubs.reduce(
    (acc, h) =>
      acc +
      h.evChargers.reduce(
        (cAcc, c) => cAcc + (typeof c.available === 'number' ? c.available : 0),
        0
      ),
    0
  );
  const evHubsCount = realHubs.filter((h) => h.isEvHub || h.evChargers.length > 0).length;

  return (
    <div className={`fixed inset-0 z-[120] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="parking" />
      <div className="w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden relative z-10">

        {/* Sticky Header with Visible Close Button */}
        <header className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md z-30 gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0 shadow-inner">
              <Car className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 mb-0.5 flex-wrap">
                <span className="text-[9px] sm:text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  REAL-TIME TELEMETRY
                </span>
                <span className="hidden sm:inline-block text-[10px] font-mono text-amber-300 font-bold">
                  · EV &amp; PARKING FINDER
                </span>
              </div>
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
                {language === 'bm'
                  ? 'Carian Petak Letak Kereta & Stesen Pengecas EV'
                  : 'Smart Parking & EV Charging Bay Finder'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Main Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-5 touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Dual Benefit Banner (Locals vs Tourists) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Benefit for Locals */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/80 via-stone-950 to-stone-900 border border-emerald-500/30 shadow-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{language === 'bm' ? 'Manfaat Penduduk Tempatan:' : 'Beneficial for Locals:'}</span>
              </div>
              <p className="text-xs text-stone-300 leading-relaxed">
                {language === 'bm'
                  ? 'Membantu penduduk elak zon komersial sesak sepenuhnya waktu musim cuti sekolah & hujung minggu.'
                  : 'Helps residents avoid crowded commercial zones entirely during peak holiday seasons with verified Local Bypass Hubs.'}
              </p>
            </div>

            {/* Benefit for Tourists */}
            <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-950/80 via-stone-950 to-stone-900 border border-teal-500/30 shadow-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-300">
                <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
                <span>{language === 'bm' ? 'Manfaat Pelancong:' : 'Beneficial for Tourists:'}</span>
              </div>
              <p className="text-xs text-stone-300 leading-relaxed">
                {language === 'bm'
                  ? 'Menghilangkan tekanan carian parking 30 minit berhampiran kedai steamboat & ladang strawberi popular.'
                  : 'Eliminates the stressful 30-minute search for a parking spot near popular steamboat restaurants or strawberry farms.'}
              </p>
            </div>
          </div>

          {/* Directory Metrics Counter Row (Real Data Only) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
            <div className="p-3 rounded-2xl bg-stone-950 border border-white/10 space-y-0.5">
              <span className="text-[10px] text-stone-400 block uppercase font-sans font-bold">Directory Hubs</span>
              <span className="text-lg font-black text-stone-100">{realHubs.length} Locations</span>
            </div>
            <div className="p-3 rounded-2xl bg-stone-950 border border-amber-500/30 space-y-0.5">
              <span className="text-[10px] text-amber-400 block uppercase font-sans font-bold">EV Charging Hubs</span>
              <span className="text-lg font-black text-amber-300">{evHubsCount} Stations</span>
            </div>
            <div className="p-3 rounded-2xl bg-stone-950 border border-cyan-500/30 space-y-0.5">
              <span className="text-[10px] text-cyan-400 block uppercase font-sans font-bold">Local Bypass Hubs</span>
              <span className="text-lg font-black text-cyan-300">{realHubs.filter(h => h.isLocalBypassZone).length} Quiet Zones</span>
            </div>
            {hubsWithRealBays.length > 0 ? (
              <div className="p-3 rounded-2xl bg-stone-950 border border-emerald-500/30 space-y-0.5">
                <span className="text-[10px] text-emerald-400 block uppercase font-sans font-bold">Live Reported Bays</span>
                <span className="text-lg font-black text-emerald-400">{totalAvailableBays} Free</span>
              </div>
            ) : realEvPorts > 0 ? (
              <div className="p-3 rounded-2xl bg-stone-950 border border-emerald-500/30 space-y-0.5">
                <span className="text-[10px] text-emerald-400 block uppercase font-sans font-bold">Live EV Ports</span>
                <span className="text-lg font-black text-emerald-400">{realEvPorts} Free</span>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-stone-950 border border-white/10 space-y-0.5">
                <span className="text-[10px] text-stone-400 block uppercase font-sans font-bold">Data Source</span>
                <span className="text-sm font-black text-stone-200">Verified Directory</span>
              </div>
            )}
          </div>

          {/* Municipal Parking Policy & Rates (MDCH) */}
          <div className="p-4 rounded-3xl bg-stone-950/80 border border-amber-500/30 shadow-xl space-y-4">
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-stone-100 uppercase tracking-tight">
                  {language === 'bm' ? 'Polisi & Kadar Parkir Majlis (MDCH)' : 'Municipal Parking Policy & Rates (MDCH)'}
                </h4>
                <p className="text-[10px] text-stone-400 font-mono">Official Cameron Highlands Parking Regulations</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Timing & Basic Rate */}
              <div className="space-y-3">
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">Operating Hours</span>
                    <span className="text-xs text-stone-200 font-medium">Monday to Sunday (including public holidays)</span>
                    <span className="text-xs font-black text-amber-400 block">8:00 AM – 6:00 PM</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Car className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">Standard Hourly Rate</span>
                    <span className="text-sm font-black text-white">RM 0.60 <span className="text-[10px] text-stone-400">/ hour</span></span>
                  </div>
                </div>
              </div>

              {/* Passes & Payment */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 p-2.5 rounded-xl bg-stone-900 border border-white/5">
                  <div>
                    <span className="text-[9px] font-bold text-stone-500 uppercase block">Daily Pass</span>
                    <span className="text-xs font-black text-white">RM 6.00</span>
                  </div>
                  <div className="h-6 w-px bg-white/10" />
                  <div className="text-right">
                    <span className="text-[9px] font-bold text-stone-500 uppercase block">Monthly Pass</span>
                    <span className="text-xs font-black text-white">RM 80.00</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold text-stone-400 block uppercase tracking-wider">Payment Methods</span>
                      <p className="text-[11px] text-stone-300 leading-snug">
                        Processed digitally via <span className="text-cyan-400 font-bold">PahangGo App</span> or physical scratch coupons from local vendors.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScan2PayModal(true)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-stone-950 font-black text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span>Scan2Pay</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Enforcement Warning */}
            <div className="p-3 rounded-2xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] font-black text-rose-300 uppercase tracking-widest block mb-0.5">Enforcement & Penalties</span>
                <p className="text-[11px] text-rose-200/80 leading-relaxed">
                  Failing to display valid coupons or maintain an active digital session results in municipal compounds ranging between <span className="text-rose-400 font-bold font-mono">RM 30.00 – RM 300.00</span>.
                </p>
                <div className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-rose-300 bg-rose-500/10 px-2 py-0.5 rounded-lg border border-rose-500/20 w-fit">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Tracking required 8 AM – 6 PM</span>
                </div>
              </div>
            </div>
          </div>

          {/* Search & Filter Controls Bar */}
          <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {/* Search Bar */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    language === 'bm'
                      ? 'Cari kawasan, steamboat, pasar malam, EV charger...'
                      : 'Search zone, steamboat strip, strawberry farm, EV...'
                  }
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-900 border border-white/15 text-xs text-stone-100 placeholder-stone-400 outline-none focus:border-emerald-400 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Township Dropdown */}
              <div className="w-full sm:w-48">
                <select
                  value={selectedTownship}
                  onChange={(e) => setSelectedTownship(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-stone-900 border border-white/15 text-xs font-semibold text-stone-200 outline-none cursor-pointer"
                >
                  <option value="all">{language === 'bm' ? 'Semua Pekan' : 'All Townships'}</option>
                  <option value="Brinchang">Brinchang</option>
                  <option value="Tanah Rata">Tanah Rata</option>
                  <option value="Kea Farm">Kea Farm</option>
                  <option value="Kampung Raja">Kampung Raja</option>
                  <option value="Tringkap">Tringkap</option>
                  <option value="Ringlet">Ringlet</option>
                </select>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/5">
              <span className="text-[10px] font-mono text-stone-400 uppercase mr-1">Filter View:</span>
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  filterType === 'all'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
                }`}
              >
                All Hubs ({realHubs.length})
              </button>
              <button
                onClick={() => setFilterType('ev')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  filterType === 'ev'
                    ? 'bg-amber-600 text-white shadow-md'
                    : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
                }`}
              >
                <Zap className="w-3.5 h-3.5 text-amber-300" />
                <span>EV Fast Charging Available</span>
              </button>
              <button
                onClick={() => setFilterType('bypass')}
                className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  filterType === 'bypass'
                    ? 'bg-teal-600 text-white shadow-md'
                    : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-300" />
                <span>Locals Quiet Bypass Hubs</span>
              </button>
            </div>
          </div>

          {/* Hub Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredHubs.length === 0 ? (
              <div className="col-span-full p-8 text-center rounded-3xl bg-stone-950 border border-white/10 space-y-2">
                <Car className="w-8 h-8 text-stone-500 mx-auto" />
                <p className="text-sm font-bold text-stone-300">
                  {realHubs.length === 0 
                    ? (language === 'bm' ? 'Tiada entri parking/EV yang dicipta oleh Admin ditemui dalam direktori.' : 'No Admin-created parking/EV entries found in directories.')
                    : 'No parking hubs match your selected filter.'}
                </p>
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setFilterType('all');
                    setSelectedTownship('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              filteredHubs.map((hub) => {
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
                    {/* Top Row: Township & Verified Status (only shown when real status exists) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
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

                      {/* Hub Title */}
                      <h3 className="text-base font-heading font-black text-stone-100 group-hover:text-emerald-300 transition-colors">
                        {language === 'bm' && hub.nameBm ? hub.nameBm : hub.name}
                      </h3>

                      {/* Real Parking Availability Meter (only rendered when Admin/Firestore provides real bay counts) */}
                      {hasRealBayCount && (
                        <div className="p-3 rounded-2xl bg-stone-900 border border-white/5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-stone-300 flex items-center gap-1.5">
                              <Car className="w-4 h-4 text-emerald-400" />
                              <span>Parking Availability:</span>
                            </span>
                            <span className={isCritical ? 'text-rose-400 font-mono' : 'text-emerald-400 font-mono'}>
                              {hub.availableBays} / {hub.totalBays} Bays Free
                            </span>
                          </div>

                          <div className="w-full h-2 rounded-full bg-stone-950 overflow-hidden border border-white/5">
                            <div
                              className={`h-full transition-all duration-500 ${
                                isCritical ? 'bg-rose-500' : availabilityRatio < 0.3 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.round(availabilityRatio * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Real EV Charger Details (only rendered when real charger telemetry exists in directory data) */}
                      {hub.evChargers.length > 0 && (
                        <div className="p-3 rounded-2xl bg-stone-900/80 border border-amber-500/20 space-y-2">
                          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
                            <span className="flex items-center gap-1.5">
                              <Zap className="w-4 h-4 text-amber-400" />
                              <span>EV Charging Stations:</span>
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
                                    {c.type}{c.powerKw ? ` (${c.powerKw}kW)` : ''}
                                  </div>
                                  {(c.operator || c.plugType) && (
                                    <div className="text-[10px] text-stone-400 font-mono">
                                      {[c.operator, c.plugType].filter(Boolean).join(' • ')}
                                    </div>
                                  )}
                                </div>
                                {typeof c.total === 'number' && c.total > 0 && typeof c.available === 'number' && (
                                  <div className="text-right font-mono">
                                    <span
                                      className={`font-bold block ${
                                        c.available > 0 ? 'text-emerald-400' : 'text-rose-400'
                                      }`}
                                    >
                                      {c.available} / {c.total} Free
                                    </span>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Nearby Spots Badges */}
                      {hub.nearbySpots.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          <span className="text-[10px] text-stone-500 font-bold uppercase mr-1">Nearby:</span>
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

                      {/* Local Insider Tip Box */}
                      <div className="p-3 rounded-2xl bg-emerald-950/25 border border-emerald-500/25 text-xs text-stone-200 flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div className="leading-relaxed">
                          <strong className="text-emerald-400 block font-bold mb-0.5">
                            {language === 'bm' ? 'Nasihat Tempatan:' : 'Local Insider Tip:'}
                          </strong>
                          <span>{language === 'bm' ? hub.localTipBm : hub.localTipEn}</span>
                        </div>
                      </div>
                    </div>

                    {/* Card Action Bar */}
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                      <button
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
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-center transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{language === 'bm' ? 'Lihat di Peta GPS' : 'View on GPS Map'}</span>
                      </button>

                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${hub.coordinates.lat},${hub.coordinates.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 transition-colors flex items-center gap-1 cursor-pointer font-bold shrink-0"
                        title="Open in Google Maps"
                      >
                        <Navigation className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Directions</span>
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Full-View Modal: MDCH Scan2Pay QR Parkir */}
      {showScan2PayModal && (() => {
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
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors shrink-0"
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
                    <span>{language === 'bm' ? 'Buka Imej Penuh' : 'Open Full Poster'}</span>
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
