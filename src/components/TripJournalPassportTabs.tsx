import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { AR_STAMP_TARGETS } from '../config/arTargets';
import { calculateRank } from '../services/passportService';
import {
  Award,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Crown,
  Fuel,
  Hotel,
  Loader2,
  Lock,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Ticket,
  Trash2,
  TrendingUp,
  Utensils,
  CarTaxiFront,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CamgoHazard,
  FarmTicket,
  HazardAlert,
  HighlandExpenseCategory,
  Language,
  PassportCloudState,
  PendingReceiptOcr,
  Place,
  SpendingBenchmarkEntry,
  StampCategoryBucket,
  Township,
  TrafficAlert,
  TripCapsule,
  TripExpense,
  TripStop,
  TripTravelTier,
  WeatherData,
} from '../types';
import {
  EXPLORER_RANKS,
  HIGHLAND_EXPENSE_CATEGORIES,
  JOURNAL_ZONES,
  PASSPORT_STAMP_CATALOG,
  STAMP_CATEGORY_BUCKETS,
  compressReceiptImageForOcr,
  computeExplorerRank,
  computePredictiveBudget,
  computeTripDays,
  deleteTripCapsule,
  flushPendingReceiptOcrQueue,
  getPassportStampsWithStatus,
  mintPassportStamp,
  parseOrQueueReceiptImage,
  savePassportState,
  upsertTripCapsule,
  recordPlaceSpendingAverage,
} from '../services/tripJournalService';
import { firebaseService } from '../services/firebase';
import {
  POPULAR_FARM_TICKETS,
  calculateAttractionTicketEstimate,
  getOfflineCachedFarmTickets,
  matchFarmTicketByName,
} from '../data/farmTicketsData';
import {
  BudgetTier,
  CitizenshipTier,
  CrowdsourcedAveragesResult,
  RecommendedSpotItem,
  tripBenchmarkService,
} from '../services/tripBenchmarkService';
import { SuggestTripByBudgetModal } from './SuggestTripByBudgetModal';
import { DigitalPassportBook } from './DigitalPassportBook';

const EXPENSE_CATEGORY_META: Record<
  HighlandExpenseCategory,
  { barClass: string; badgeClass: string; icon: React.ReactNode }
> = {
  'Fuel & Toll': {
    barClass: 'bg-sky-500',
    badgeClass: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
    icon: <Fuel className="w-3.5 h-3.5 text-sky-400" />,
  },
  Accommodation: {
    barClass: 'bg-indigo-500',
    badgeClass: 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300',
    icon: <Hotel className="w-3.5 h-3.5 text-indigo-400" />,
  },
  'Food & Steamboat': {
    barClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
    icon: <Utensils className="w-3.5 h-3.5 text-amber-400" />,
  },
  'Farm & Attraction Tickets': {
    barClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
    icon: <Ticket className="w-3.5 h-3.5 text-emerald-400" />,
  },
  'Taxi & Transport': {
    barClass: 'bg-cyan-500',
    badgeClass: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300',
    icon: <CarTaxiFront className="w-3.5 h-3.5 text-cyan-400" />,
  },
  'Produce & Souvenirs': {
    barClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
    icon: <ShoppingBag className="w-3.5 h-3.5 text-rose-400" />,
  },
};

interface DirectoryOptionItem {
  name: string;
  township: string;
  defaultRm: number;
  isFree?: boolean;
  ticket?: FarmTicket;
}

function useCamGoDirectoryOptions(places: Place[] = []) {
  const [directoryTick, setDirectoryTick] = useState(0);

  useEffect(() => {
    const bump = () => setDirectoryTick((n) => n + 1);
    window.addEventListener('farm-tickets-updated', bump);
    window.addEventListener('places-updated', bump);
    return () => {
      window.removeEventListener('farm-tickets-updated', bump);
      window.removeEventListener('places-updated', bump);
    };
  }, []);

  const farmTickets = useMemo(() => {
    const live = firebaseService.getFarmTickets();
    return live.length > 0 ? live : getOfflineCachedFarmTickets();
  }, [directoryTick]);

  const accommodations = useMemo(() => firebaseService.getAccommodationListings(), [directoryTick]);

  const foodDirectoryOptions = useMemo<DirectoryOptionItem[]>(() => {
    const map = new Map<string, DirectoryOptionItem>();
    const allPlaces = [...(places || []), ...firebaseService.getPlaces()];

    allPlaces.forEach((p) => {
      if (
        p.category === 'food' ||
        p.subCategory === 'dining' ||
        p.subCategory === 'steamboats' ||
        p.subCategory === 'cafes' ||
        p.subCategory === 'cake_shop_bakery' ||
        p.subCategory === 'tea_houses' ||
        p.subCategory === 'night_markets_street' ||
        p.subCategory === 'bars_nightlife'
      ) {
        const key = p.name.trim().toLowerCase();
        if (!map.has(key)) {
          const isSteamboat = key.includes('steamboat') || key.includes('stimbot');
          const isCafe = key.includes('cafe') || key.includes('kafe') || key.includes('tea house') || key.includes('scone');
          map.set(key, {
            name: p.name.trim(),
            township: p.township || 'Tanah Rata',
            defaultRm: isSteamboat ? 48 : isCafe ? 28 : 35,
          });
        }
      }
    });

    try {
      const vendors = firebaseService.getVendorListings();
      vendors.forEach((v) => {
        if (v.category === 'food') {
          const key = v.businessName.trim().toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              name: v.businessName.trim(),
              township: v.township || 'Brinchang',
              defaultRm: 40,
            });
          }
        }
      });
    } catch {}

    const iconicFood = [
      { name: 'Glory 78 Charcoal Steamboat', township: 'Brinchang', defaultRm: 48 },
      { name: 'BOH Sungei Palas Café', township: 'Brinchang', defaultRm: 30 },
      { name: 'Cameron Valley Tea House 1', township: 'Ringlet', defaultRm: 25 },
      { name: 'Cameron Valley Tea House 2', township: 'Habu', defaultRm: 25 },
      { name: 'Jim Thompson Tea House & Cafe', township: 'Tanah Rata', defaultRm: 45 },
      { name: 'Highland Steamboat Garden', township: 'Tanah Rata', defaultRm: 45 },
      { name: 'Kea Farm Local Food Court', township: 'Kea Farm', defaultRm: 20 },
      { name: 'Tapak Bazar MDCH Kea Farm Street Food (Pasar Malam)', township: 'Kea Farm', defaultRm: 30 },
      { name: 'Tanah Rata Kopitiam & Bakery', township: 'Tanah Rata', defaultRm: 20 },
      { name: 'Restoran Ferm Nyonya', township: 'Tanah Rata', defaultRm: 45 },
      { name: 'Restoran Kumar Curry House', township: 'Tanah Rata', defaultRm: 22 },
      { name: 'Pakeezah Restaurant & Steamboat', township: 'Tanah Rata', defaultRm: 40 },
      { name: 'Singh Chapati Urban Dhaba', township: 'Tanah Rata', defaultRm: 25 },
      { name: "The Lord's Café (Famous Scones)", township: 'Tanah Rata', defaultRm: 18 },
      { name: 'Abang Strawberry & Nasi Lemak Sambal Strawberi', township: 'Tanah Rata', defaultRm: 24 },
      { name: 'Opah Strawberries & Jam Cafe', township: 'Brinchang', defaultRm: 28 },
      { name: 'Highland Organic Strawberry Cafe', township: 'Habu', defaultRm: 25 },
      { name: 'Water Cress Valley Restaurant', township: 'Tringkap', defaultRm: 38 },
      { name: 'Restoran May Flower (Steamboat)', township: 'Tanah Rata', defaultRm: 45 },
      { name: 'Yong Teng Cafe (Pancakes)', township: 'Tanah Rata', defaultRm: 15 },
    ];
    iconicFood.forEach((item) => {
      const key = item.name.toLowerCase();
      if (!map.has(key)) map.set(key, item);
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [places, directoryTick]);

  const attractionDirectoryOptions = useMemo<DirectoryOptionItem[]>(() => {
    const map = new Map<string, DirectoryOptionItem>();
    const combinedTickets = [...POPULAR_FARM_TICKETS, ...farmTickets];

    // 1. 22-attraction Farm Tickets dataset (highest pricing authority)
    combinedTickets.forEach((t) => {
      const key = t.attraction.trim().toLowerCase();
      map.set(key, {
        name: t.attraction.trim(),
        township: String(t.township || 'Brinchang'),
        defaultRm: t.freeAdmission || t.isFree ? 0 : Number(t.adultPriceRm) || 0,
        isFree: Boolean(t.freeAdmission || t.isFree),
        ticket: t,
      });
    });

    // 2. Directory places under attractions & travel tourism
    const allPlaces = [...(places || []), ...firebaseService.getPlaces()];
    allPlaces.forEach((p) => {
      if (
        p.category === 'travel_tourism' ||
        p.category === 'attraction' ||
        p.subCategory === 'attractions_sightseeing' ||
        p.subCategory === 'agrotourism_farms' ||
        p.subCategory === 'outdoor_adventure'
      ) {
        const key = p.name.trim().toLowerCase();
        if (!map.has(key)) {
          const matchedTicket = matchFarmTicketByName(p.name, combinedTickets);
          const isFree = Boolean(matchedTicket?.freeAdmission || p.isFree || p.priceRange === 'FREE');
          map.set(key, {
            name: p.name.trim(),
            township: p.township || 'Brinchang',
            defaultRm: matchedTicket ? matchedTicket.adultPriceRm : isFree ? 0 : 20,
            isFree,
            ticket: matchedTicket || undefined,
          });
        }
      }
    });

    // 3. Vendor attractions/farms
    try {
      const vendors = firebaseService.getVendorListings();
      vendors.forEach((v) => {
        if (v.category === 'travel_tourism' || v.category === 'attraction') {
          const key = v.businessName.trim().toLowerCase();
          if (!map.has(key)) {
            const matchedTicket = matchFarmTicketByName(v.businessName, combinedTickets);
            map.set(key, {
              name: v.businessName.trim(),
              township: v.township || 'Brinchang',
              defaultRm: matchedTicket ? matchedTicket.adultPriceRm : 20,
              isFree: Boolean(matchedTicket?.freeAdmission),
              ticket: matchedTicket || undefined,
            });
          }
        }
      });
    } catch {}

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [farmTickets, places, directoryTick]);

  const stayDirectoryOptions = useMemo<DirectoryOptionItem[]>(() => {
    const map = new Map<string, DirectoryOptionItem>();

    accommodations.forEach((a) => {
      const name = (a.propertyName || a.realBusinessName || a.maskedTitle || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      map.set(key, {
        name,
        township: a.township || 'Brinchang',
        defaultRm: Number(a.pricePerNight) || 180,
      });
    });

    try {
      const vendors = firebaseService.getVendorListings();
      vendors.forEach((v) => {
        if (v.category === 'accommodation') {
          const name = (v.propertyName || v.businessName || '').trim();
          if (!name) return;
          const key = name.toLowerCase();
          if (!map.has(key)) {
            map.set(key, {
              name,
              township: v.township || 'Brinchang',
              defaultRm: 190,
            });
          }
        }
      });
    } catch {}

    const allPlaces = [...(places || []), ...firebaseService.getPlaces()];
    allPlaces.forEach((p) => {
      if (
        p.category === 'accommodation' ||
        p.subCategory?.includes('hotel') ||
        p.subCategory?.includes('homestay') ||
        p.subCategory?.includes('chalet') ||
        p.subCategory?.includes('guesthouse') ||
        p.subCategory?.includes('glamping')
      ) {
        const key = p.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            name: p.name.trim(),
            township: p.township || 'Tanah Rata',
            defaultRm: /resort|lakehouse|zenith/i.test(p.name) ? 380 : 190,
          });
        }
      }
    });

    const iconicStays = [
      { name: 'Park View Apartment', township: 'Brinchang', defaultRm: 250 },
      { name: 'Cameron Highlands Resort', township: 'Tanah Rata', defaultRm: 650 },
      { name: 'The Lakehouse Cameron Highlands', township: 'Ringlet', defaultRm: 580 },
      { name: 'Copthorne Hotel Cameron Highlands', township: 'Kea Farm', defaultRm: 260 },
      { name: 'Heritage Hotel Cameron Highlands', township: 'Tanah Rata', defaultRm: 230 },
      { name: 'Zenith Hotel Cameron Highlands', township: 'Tanah Rata', defaultRm: 420 },
      { name: 'Strawberry Park Resort', township: 'Brinchang', defaultRm: 320 },
      { name: 'Century Pines Resort', township: 'Tanah Rata', defaultRm: 280 },
      { name: 'Avillion Cameron Highlands', township: 'Tanah Rata', defaultRm: 290 },
      { name: 'Barrington Square Golden Hills Homestay', township: 'Brinchang', defaultRm: 220 },
      { name: 'Crown Imperial Court Homestay', township: 'Brinchang', defaultRm: 240 },
      { name: 'Desa Anthurium Apartment', township: 'Tanah Rata', defaultRm: 190 },
      { name: 'Greenhill Resort Homestay', township: 'Tanah Rata', defaultRm: 210 },
      { name: 'Kea Garden Guest House', township: 'Kea Farm', defaultRm: 160 },
      { name: "Father's Guesthouse", township: 'Tanah Rata', defaultRm: 120 },
      { name: 'Traveler Bunker Hostel', township: 'Tanah Rata', defaultRm: 75 },
      { name: 'Terra Tree House Glamping', township: 'Brinchang', defaultRm: 380 },
    ];
    iconicStays.forEach((stay) => {
      const key = stay.name.toLowerCase();
      if (!map.has(key)) map.set(key, stay);
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [accommodations, places, directoryTick]);

  const fuelDirectoryOptions: DirectoryOptionItem[] = [
    { name: 'Petronas Tanah Rata', township: 'Tanah Rata', defaultRm: 50 },
    { name: 'Shell Ringlet', township: 'Ringlet', defaultRm: 50 },
    { name: 'BHPetrol Ringlet', township: 'Ringlet', defaultRm: 50 },
    { name: 'Caltex Ringlet', township: 'Ringlet', defaultRm: 50 },
    { name: 'Petronas Tapah (PLUS Highway / FT59)', township: 'Tapah', defaultRm: 60 },
    { name: 'Petron Simpang Pulai (FT185)', township: 'Simpang Pulai', defaultRm: 60 },
    { name: 'Tapah Toll Plaza (PLUS)', township: 'Tapah', defaultRm: 25 },
    { name: 'Simpang Pulai Toll Plaza (PLUS)', township: 'Simpang Pulai', defaultRm: 25 },
  ];

  const transportDirectoryOptions: DirectoryOptionItem[] = [
    { name: '4x4 Mossy Forest Jeep Transfer', township: 'Brinchang', defaultRm: 85 },
    { name: 'Tanah Rata Taxi Stand / E-Hailing', township: 'Tanah Rata', defaultRm: 25 },
    { name: 'Highland Motorbike / Scooter Rental', township: 'Tanah Rata', defaultRm: 45 },
    { name: 'MDCH Multi-Storey Parking (Brinchang)', township: 'Brinchang', defaultRm: 6 },
    { name: 'Kea Farm Market Parking', township: 'Kea Farm', defaultRm: 5 },
  ];

  const produceDirectoryOptions: DirectoryOptionItem[] = [
    { name: 'Kea Farm Fresh Produce & Corn', township: 'Kea Farm', defaultRm: 35 },
    { name: 'Kea Farm Night Market Souvenirs (Tapak Bazar MDCH)', township: 'Kea Farm', defaultRm: 40 },
    { name: 'BOH Tea Gift Shop', township: 'Brinchang', defaultRm: 45 },
    { name: 'Ee Feng Gu Pure Highland Honey', township: 'Kea Farm', defaultRm: 55 },
  ];

  return {
    farmTickets,
    foodDirectoryOptions,
    attractionDirectoryOptions,
    stayDirectoryOptions,
    fuelDirectoryOptions,
    transportDirectoryOptions,
    produceDirectoryOptions,
  };
}

interface SearchableDirectorySelectProps {
  options: DirectoryOptionItem[];
  value: string;
  isCustomMode: boolean;
  onSelectDirectoryItem: (item: DirectoryOptionItem) => void;
  onEnableCustomMode: () => void;
  onCustomTextChange: (val: string) => void;
  placeholder: string;
  customPlaceholder: string;
  emptyLabel: string;
  isBm?: boolean;
}

const SearchableDirectorySelect: React.FC<SearchableDirectorySelectProps> = ({
  options,
  value,
  isCustomMode,
  onSelectDirectoryItem,
  onEnableCustomMode,
  onCustomTextChange,
  placeholder,
  customPlaceholder,
  emptyLabel,
  isBm = false,
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) || opt.township.toLowerCase().includes(q)
    );
  }, [options, searchQuery]);

  if (isCustomMode) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={value}
            onChange={(e) => onCustomTextChange(e.target.value)}
            placeholder={customPlaceholder}
            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-emerald-500/45 text-xs text-white outline-none focus:border-emerald-400"
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setOpen(true);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              onCustomTextChange('');
              setSearchQuery('');
              onSelectDirectoryItem({ name: '', township: '', defaultRm: 0 });
              setOpen(true);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-[11px] font-bold text-stone-300 shrink-0 cursor-pointer"
          >
            {isBm ? 'Direktori' : 'Browse List'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 hover:border-white/30 text-left text-xs text-white flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className={`truncate ${value ? 'text-white font-semibold' : 'text-stone-400'}`}>
          {value || placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-stone-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 rounded-2xl bg-stone-950 border border-white/20 shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-white/10 flex items-center gap-2 bg-stone-900">
            <Search className="w-3.5 h-3.5 text-stone-400 shrink-0 ml-1" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isBm ? 'Cari nama tempat atau kawasan...' : 'Search directory place or township...'}
              className="w-full bg-transparent text-xs text-white outline-none py-1"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto overscroll-contain divide-y divide-white/5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onEnableCustomMode();
              }}
              className="w-full min-h-[42px] px-3 py-2 text-left text-xs font-bold text-amber-300 hover:bg-amber-500/10 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span>+ {isBm ? 'Tempat Lain / Nama Tersuai' : 'Custom / Unlisted Place'}</span>
              <span className="text-[10px] font-mono text-stone-400">Manual</span>
            </button>

            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-stone-400">{emptyLabel}</div>
            ) : (
              filtered.map((item) => (
                <button
                  key={`${item.name}-${item.township}`}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setSearchQuery('');
                    onSelectDirectoryItem(item);
                  }}
                  className={`w-full min-h-[44px] px-3 py-2 text-left text-xs hover:bg-emerald-500/15 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    value === item.name ? 'bg-emerald-500/20 text-emerald-200' : 'text-stone-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{item.name}</div>
                    <div className="text-[10px] text-stone-400">{item.township}</div>
                  </div>
                  <span
                    className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                      item.isFree || item.defaultRm === 0 ? 'text-emerald-400' : 'text-stone-300'
                    }`}
                  >
                    {item.isFree || item.defaultRm === 0 ? 'Free' : `~RM ${item.defaultRm}`}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface SharedTabProps {
  uid?: string | null;
  language: Language;
  trips: TripCapsule[];
  selectedTripId: string | null;
  onSelectTripId: (id: string) => void;
  passportState: PassportCloudState;
  benchmarks: SpendingBenchmarkEntry[];
  pendingOcrQueue: PendingReceiptOcr[];
  onRefreshState: () => void;
  cardSurfaceClass: string;
  innerTileClass: string;
  mutedTextClass: string;
  places?: Place[];
}

interface TripJournalTabProps extends SharedTabProps {
  places: Place[];
  weatherList: WeatherData[];
  trafficAlerts: TrafficAlert[];
  hazards: HazardAlert[];
  camgoHazards: CamgoHazard[];
  onOpenRecapModal: (trip: TripCapsule) => void;
  onJumpToExpenses: (tripId: string) => void;
}

export const TripJournalTabView: React.FC<TripJournalTabProps> = ({
  uid,
  language,
  trips,
  selectedTripId,
  onSelectTripId,
  onRefreshState,
  places,
  onOpenRecapModal,
  onJumpToExpenses,
  cardSurfaceClass,
  innerTileClass,
  mutedTextClass,
}) => {
  const isBm = language === 'bm';
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showBudgetRecommender, setShowBudgetRecommender] = useState(false);
  const [tripTitle, setTripTitle] = useState('My Highland Trip');
  const [tripStartDate, setTripStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tripEndDate, setTripEndDate] = useState(() =>
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  );
  const [tripPax, setTripPax] = useState<number>(2);
  const [tripCitizenship, setTripCitizenship] = useState<CitizenshipTier>('mykad');
  const [confirmDeleteTripId, setConfirmDeleteTripId] = useState<string | null>(null);
  const [showBreakdownEditor, setShowBreakdownEditor] = useState(false);

  // Day-by-Day Item Adder states
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);
  const [itemCategory, setItemCategory] = useState<'Attraction' | 'Accommodation' | 'Food & Dining' | 'Fuel' | 'Other'>('Attraction');
  const [selectedItemName, setSelectedItemName] = useState<string>('');
  const [isCustomItemMode, setIsCustomItemMode] = useState<boolean>(false);
  const [itemPriceRm, setItemPriceRm] = useState<number>(30);
  const [itemAutoCalcNote, setItemAutoCalcNote] = useState<string>('');
  const [itemIsFreeEntry, setItemIsFreeEntry] = useState<boolean>(false);
  const [savingBottom, setSavingBottom] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const {
    farmTickets,
    foodDirectoryOptions,
    attractionDirectoryOptions,
    stayDirectoryOptions,
    fuelDirectoryOptions,
  } = useCamGoDirectoryOptions(places);

  // Auto-clean legacy escape trips on mount
  useEffect(() => {
    const legacy = trips.filter(
      (t) =>
        t.title?.toLowerCase().includes('family escape') ||
        t.title?.toLowerCase().includes('2d1n family escape')
    );
    if (legacy.length > 0) {
      legacy.forEach((t) => {
        void deleteTripCapsule(t.id, uid);
      });
      onRefreshState();
    }
  }, [trips, uid, onRefreshState]);

  // Clear inline delete confirmation after 4s
  useEffect(() => {
    if (!confirmDeleteTripId) return;
    const t = window.setTimeout(() => setConfirmDeleteTripId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteTripId]);

  const visibleTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          t.status !== 'archived' &&
          !t.title?.toLowerCase().includes('family escape') &&
          !t.title?.toLowerCase().includes('2d1n family escape')
      ),
    [trips]
  );

  const activeTrip = useMemo(() => {
    if (selectedTripId) {
      const found = visibleTrips.find((t) => t.id === selectedTripId);
      if (found) return found;
    }
    return visibleTrips[0] || null;
  }, [visibleTrips, selectedTripId]);

  const tripDaysCount = useMemo(() => {
    if (!activeTrip) return 2;
    return computeTripDays(activeTrip.startDate, activeTrip.endDate);
  }, [activeTrip]);

  const availableDaysCount = useMemo(() => Math.max(7, tripDaysCount), [tripDaysCount]);

  // Recalculate selected Attraction item price when active trip pax or citizenship changes
  useEffect(() => {
    if (!activeTrip || itemCategory !== 'Attraction' || !selectedItemName || isCustomItemMode) return;
    const matchedTicket = matchFarmTicketByName(selectedItemName, farmTickets);
    if (!matchedTicket) return;
    const calc = calculateAttractionTicketEstimate(matchedTicket, {
      paxCount: activeTrip.paxCount,
      citizenshipTier: activeTrip.citizenshipTier || 'mykad',
      adults: activeTrip.partyBreakdown?.adults,
      children: activeTrip.partyBreakdown?.children,
      seniors: activeTrip.partyBreakdown?.seniors,
    });
    setItemPriceRm(calc.totalRm);
    setItemIsFreeEntry(calc.isFreeEntry);
    setItemAutoCalcNote(
      calc.isFreeEntry
        ? 'Free Entry'
        : `Auto-calculated from Farm Tickets (${calc.breakdownLabel})`
    );
  }, [
    activeTrip?.paxCount,
    activeTrip?.citizenshipTier,
    activeTrip?.partyBreakdown,
    itemCategory,
    selectedItemName,
    isCustomItemMode,
    farmTickets,
  ]);

  const handleSaveTripCapsule = async (e: React.FormEvent) => {
    e.preventDefault();
    const days = computeTripDays(tripStartDate, tripEndDate);
    const pred = computePredictiveBudget({
      days,
      paxCount: tripPax,
      travelTier: 'Family',
      township: 'Brinchang',
      citizenshipTier: tripCitizenship,
      userTrips: trips,
    });

    const capsule: TripCapsule = {
      id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      uid: uid || undefined,
      title: tripTitle.trim() || 'My Highland Trip',
      startDate: tripStartDate,
      endDate: tripEndDate,
      paxCount: tripPax,
      citizenshipTier: tripCitizenship,
      partyBreakdown: { adults: tripPax, children: 0, seniors: 0 },
      travelTier: 'Family',
      township: 'Brinchang',
      status: 'active',
      stops: [],
      expenses: [],
      stampsEarnedIds: [],
      predictedBudgetMinRm: pred.minRm,
      predictedBudgetMaxRm: pred.maxRm,
      shareAnonymizedBenchmark: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await upsertTripCapsule(capsule, uid);
    onSelectTripId(capsule.id);
    onRefreshState();
    setShowCreateForm(false);
  };

  const handleDeleteTrip = async (tripId: string) => {
    const remaining = await deleteTripCapsule(tripId, uid);
    setConfirmDeleteTripId(null);
    if (selectedTripId === tripId || activeTrip?.id === tripId) {
      onSelectTripId(remaining[0]?.id || '');
    }
    onRefreshState();
  };

  const updateActiveTripParty = async (patch: Partial<TripCapsule>) => {
    if (!activeTrip) return;
    const updated: TripCapsule = {
      ...activeTrip,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await upsertTripCapsule(updated, uid);
    onRefreshState();
  };

  const handleAddItemToTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    const placeName = selectedItemName.trim();
    if (!placeName) return;

    const expenseCategory: HighlandExpenseCategory =
      itemCategory === 'Attraction'
        ? 'Farm & Attraction Tickets'
        : itemCategory === 'Accommodation'
        ? 'Accommodation'
        : itemCategory === 'Food & Dining'
        ? 'Food & Steamboat'
        : itemCategory === 'Fuel'
        ? 'Fuel & Toll'
        : 'Produce & Souvenirs';

    const newExpense: TripExpense = {
      id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tripId: activeTrip.id,
      title: `${placeName} (Day ${selectedDayNum})`,
      merchant: placeName,
      category: expenseCategory,
      amountRm: Number(itemPriceRm.toFixed(2)),
      date: activeTrip.startDate,
      sourceModule: 'manual',
      createdAt: new Date().toISOString(),
    };

    const matchedTicket =
      itemCategory === 'Attraction' ? matchFarmTicketByName(placeName, farmTickets) : null;

    const newStop: TripStop = {
      id: `stop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
      title: placeName,
      township: (matchedTicket?.township || activeTrip.township || 'Brinchang') as Township,
      dayNumber: selectedDayNum,
      slot: 'afternoon',
      category:
        itemCategory === 'Accommodation'
          ? 'Homestay'
          : itemCategory === 'Food & Dining'
          ? 'Dining'
          : 'Attraction',
      isOutdoor: itemCategory === 'Attraction' || itemCategory === 'Fuel',
      lat: matchedTicket?.lat || 4.4926,
      lng: matchedTicket?.lng || 101.3865,
      placeId: matchedTicket?.id,
      estimatedCostRm: itemPriceRm,
      checkedInAt: null,
      checkInMethod: null,
    };

    let updatedEndDate = activeTrip.endDate;
    const currentSpanDays = computeTripDays(activeTrip.startDate, activeTrip.endDate);
    if (selectedDayNum > currentSpanDays) {
      const sDate = new Date(activeTrip.startDate);
      const newEnd = new Date(sDate.getTime() + (selectedDayNum - 1) * 86_400_000);
      updatedEndDate = newEnd.toISOString().slice(0, 10);
    }

    const updatedTrip: TripCapsule = {
      ...activeTrip,
      endDate: updatedEndDate,
      expenses: [newExpense, ...(activeTrip.expenses || [])],
      stops: [...activeTrip.stops, newStop],
      updatedAt: new Date().toISOString(),
    };

    await upsertTripCapsule(updatedTrip, uid);

    void recordPlaceSpendingAverage({
      placeName,
      category: itemCategory,
      township: String(activeTrip.township),
      amountRm: itemPriceRm,
    });

    setSelectedItemName('');
    setIsCustomItemMode(false);
    setItemAutoCalcNote('');
    setItemIsFreeEntry(false);
    setItemPriceRm(itemCategory === 'Fuel' ? 50 : 30);
    onRefreshState();
  };

  const handleSaveTripBottom = async () => {
    if (!activeTrip || savingBottom) return;
    setSavingBottom(true);
    try {
      const updated: TripCapsule = {
        ...activeTrip,
        updatedAt: new Date().toISOString(),
      };
      await upsertTripCapsule(updated, uid);
      // Silent background zero-PII crowdsourced benchmark sync (with offline IndexedDB queue)
      void tripBenchmarkService.recordSavedTripSilently(updated);
      setSaveSuccess(true);
      onRefreshState();
      setTimeout(() => setSaveSuccess(false), 2500);
    } finally {
      setSavingBottom(false);
    }
  };

  const handleApplyBudgetItinerary = async (payload: {
    targetBudgetRM: number;
    paxCount: number;
    days: number;
    nights: number;
    citizenshipTier: CitizenshipTier;
    selectedStays: RecommendedSpotItem[];
    selectedFood: RecommendedSpotItem[];
    selectedAttractions: RecommendedSpotItem[];
    transportReserveRm: number;
  }) => {
    const nowIso = new Date().toISOString();
    const startDate = activeTrip?.startDate || nowIso.slice(0, 10);
    const endDate = new Date(
      new Date(startDate).getTime() + Math.max(0, payload.days - 1) * 86_400_000
    )
      .toISOString()
      .slice(0, 10);

    const targetId =
      activeTrip?.id ||
      `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    const generatedExpenses: TripExpense[] = [];
    const generatedStops: TripStop[] = [];

    payload.selectedStays.forEach((s) => {
      generatedExpenses.push({
        id: `exp-stay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        tripId: targetId,
        title: `${s.name} (Day 1)`,
        merchant: s.name,
        category: 'Accommodation',
        amountRm: s.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
      generatedStops.push({
        id: `stop-stay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
        title: s.name,
        township: s.township as Township,
        dayNumber: 1,
        slot: 'evening',
        category: 'Homestay',
        isOutdoor: false,
        lat: 4.4926,
        lng: 101.3865,
        placeId: s.id,
        estimatedCostRm: s.estimatedGroupCostRm,
      });
    });

    payload.selectedFood.forEach((f, idx) => {
      const dayNum = (idx % payload.days) + 1;
      generatedExpenses.push({
        id: `exp-food-${idx}-${Date.now().toString(36)}`,
        tripId: targetId,
        title: `${f.name} (Day ${dayNum})`,
        merchant: f.name,
        category: 'Food & Steamboat',
        amountRm: f.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
      generatedStops.push({
        id: `stop-food-${idx}-${Date.now().toString(36)}`,
        title: f.name,
        township: f.township as Township,
        dayNumber: dayNum,
        slot: idx % 2 === 0 ? 'midday' : 'evening',
        category: 'Dining',
        isOutdoor: false,
        lat: 4.4721,
        lng: 101.3772,
        placeId: f.id,
        estimatedCostRm: f.estimatedGroupCostRm,
      });
    });

    payload.selectedAttractions.forEach((a, idx) => {
      const dayNum = (idx % payload.days) + 1;
      generatedExpenses.push({
        id: `exp-attr-${idx}-${Date.now().toString(36)}`,
        tripId: targetId,
        title: `${a.name} (Day ${dayNum})`,
        merchant: a.name,
        category: 'Farm & Attraction Tickets',
        amountRm: a.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
      generatedStops.push({
        id: `stop-attr-${idx}-${Date.now().toString(36)}`,
        title: a.name,
        township: a.township as Township,
        dayNumber: dayNum,
        slot: 'morning',
        category: 'Attraction',
        isOutdoor: true,
        lat: 4.5042,
        lng: 101.4095,
        placeId: a.id,
        estimatedCostRm: a.estimatedGroupCostRm,
      });
    });

    if (payload.transportReserveRm > 0) {
      generatedExpenses.push({
        id: `exp-fuel-${Date.now().toString(36)}`,
        tripId: targetId,
        title: 'Fuel & Highland Transport Reserve (Day 1)',
        merchant: 'Fuel & Toll Reserve',
        category: 'Fuel & Toll',
        amountRm: payload.transportReserveRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
    }

    const updatedTrip: TripCapsule = {
      id: targetId,
      uid: uid || activeTrip?.uid,
      title: activeTrip?.title || 'My Highland Trip',
      startDate,
      endDate,
      paxCount: payload.paxCount,
      citizenshipTier: payload.citizenshipTier,
      partyBreakdown: { adults: payload.paxCount, children: 0, seniors: 0 },
      travelTier:
        payload.targetBudgetRM / (payload.paxCount * payload.days) < 120
          ? 'Budget'
          : payload.targetBudgetRM / (payload.paxCount * payload.days) > 280
          ? 'Leisure'
          : 'Family',
      township: activeTrip?.township || 'Brinchang',
      status: 'active',
      stops: generatedStops,
      expenses: generatedExpenses,
      stampsEarnedIds: activeTrip?.stampsEarnedIds || [],
      createdAt: activeTrip?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    await upsertTripCapsule(updatedTrip, uid);
    void tripBenchmarkService.recordSavedTripSilently(updatedTrip);
    onSelectTripId(updatedTrip.id);
    onRefreshState();
  };

  const handleDeleteExpense = async (expId: string) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      {
        ...activeTrip,
        expenses: activeTrip.expenses.filter((e) => e.id !== expId),
      },
      uid
    );
    onRefreshState();
  };

  const activeTripSpend = useMemo(() => {
    if (!activeTrip) return 0;
    return (activeTrip.expenses || []).reduce((acc, e) => acc + (Number(e.amountRm) || 0), 0);
  }, [activeTrip]);

  const currentDayDirectoryOptions = useMemo(() => {
    if (itemCategory === 'Attraction') return attractionDirectoryOptions;
    if (itemCategory === 'Accommodation') return stayDirectoryOptions;
    if (itemCategory === 'Food & Dining') return foodDirectoryOptions;
    if (itemCategory === 'Fuel') return fuelDirectoryOptions;
    return [];
  }, [
    itemCategory,
    attractionDirectoryOptions,
    stayDirectoryOptions,
    foodDirectoryOptions,
    fuelDirectoryOptions,
  ]);

  const activeBreakdown = activeTrip?.partyBreakdown || {
    adults: activeTrip?.paxCount || 2,
    children: 0,
    seniors: 0,
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{isBm ? 'Jurnal Perjalanan & Pengebilan Kos' : 'My Highland Trip Journal & Expense Calculator'}</span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              {isBm ? 'Rancang trip anda secara bebas, day-by-day.' : 'Clean, blank My Highland Trip builder with day-by-day tracking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBudgetRecommender(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Wallet className="w-4 h-4" />
              <span>{isBm ? 'Cadang Ikut Bajet' : 'Suggest Trip by Budget'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTripTitle('My Highland Trip');
                setTripPax(2);
                setTripCitizenship('mykad');
                setShowCreateForm(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Plus className="w-4 h-4" />
              <span>{isBm ? 'Cipta Trip Baharu' : 'New Trip Builder'}</span>
            </button>
          </div>
        </div>

        {/* Trip Selector Capsules with Inline 2-Tap Delete (No window.confirm) */}
        {visibleTrips.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {visibleTrips.map((trip) => {
              const isSelected = activeTrip?.id === trip.id;
              const isConfirmingDelete = confirmDeleteTripId === trip.id;
              return (
                <div key={trip.id} className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectTripId(trip.id)}
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors flex items-center gap-2 ${
                      isSelected
                        ? 'bg-emerald-500/20 border-emerald-400 text-white shadow'
                        : `${innerTileClass} text-stone-300 hover:border-white/25`
                    }`}
                  >
                    <span>{trip.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-stone-900 text-[10px] font-mono text-stone-300 tabular-nums">
                      {trip.paxCount} Pax
                    </span>
                  </button>

                  {isConfirmingDelete ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteTrip(trip.id)}
                        className="min-h-[44px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
                      >
                        {isBm ? 'Padam?' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTripId(null)}
                        aria-label="Cancel delete"
                        className="min-h-[44px] px-2.5 rounded-xl bg-stone-900 border border-white/10 text-stone-300 text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      title={isBm ? 'Padam trip ini' : 'Delete this trip'}
                      aria-label={`Delete ${trip.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteTripId(trip.id);
                      }}
                      className="min-w-[44px] min-h-[44px] rounded-xl border border-white/10 text-stone-400 hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Trip Form */}
      {showCreateForm && (
        <form onSubmit={handleSaveTripCapsule} className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-heading font-extrabold text-white">
              {isBm ? 'Bina "My Highland Trip"' : 'New "My Highland Trip"'}
            </h4>
            <button type="button" onClick={() => setShowCreateForm(false)} className="min-w-[44px] min-h-[44px] rounded-xl text-stone-400 hover:text-white flex items-center justify-center cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tajuk Trip' : 'Trip Title'}</label>
              <input
                type="text"
                value={tripTitle}
                onChange={(e) => setTripTitle(e.target.value)}
                placeholder="My Highland Trip"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tarikh Mula' : 'Start Date'}</label>
              <input
                type="date"
                value={tripStartDate}
                onChange={(e) => setTripStartDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Tarikh Tamat' : 'End Date'}</label>
              <input
                type="date"
                value={tripEndDate}
                min={tripStartDate}
                onChange={(e) => setTripEndDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Bilangan Pax' : 'Party Size (Pax)'}</label>
              <input
                type="number"
                min={1}
                max={30}
                value={tripPax}
                onChange={(e) => setTripPax(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="text-stone-300 font-bold block mb-1">{isBm ? 'Kadar Tiket' : 'Citizenship Tier'}</label>
              <select
                value={tripCitizenship}
                onChange={(e) => setTripCitizenship(e.target.value as CitizenshipTier)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none cursor-pointer"
              >
                <option value="mykad">MyKad / Malaysian</option>
                <option value="non_citizen">Non-Citizen / International</option>
                <option value="mixed">Mixed Group</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreateForm(false)} className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs font-bold cursor-pointer">
              {isBm ? 'Batal' : 'Cancel'}
            </button>
            <button type="submit" className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer">
              {isBm ? 'Simpan & Mula' : 'Start Trip Builder'}
            </button>
          </div>
        </form>
      )}

      {/* Active Trip Workspace */}
      {!activeTrip ? (
        <div className={`rounded-3xl p-8 border text-center space-y-4 ${cardSurfaceClass}`}>
          <Compass className="w-10 h-10 text-emerald-400 mx-auto" />
          <p className="text-sm font-bold text-white">
            {isBm ? 'Tiada trip aktif. Sila cipta trip baharu atau cadang ikut bajet.' : 'No active trip yet. Create a blank trip or generate one by budget.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setShowBudgetRecommender(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-extrabold cursor-pointer"
            >
              {isBm ? 'Cadang Trip Ikut Bajet' : 'Suggest Trip by Budget'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
            >
              {isBm ? '+ Cipta Trip Baharu' : '+ New Trip Builder'}
            </button>
          </div>
        </div>
      ) : (
        <div className={`rounded-3xl p-4 sm:p-5 border space-y-5 ${cardSurfaceClass}`}>
          {/* Header & Full-Trip Expense Summary */}
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-400">
                <span>{activeTrip.startDate} → {activeTrip.endDate}</span>
                <span>·</span>
                <span className="font-bold text-sky-300 tabular-nums">
                  {activeTrip.paxCount} {isBm ? 'Orang' : 'Pax'}
                </span>
              </div>
              <h4 className="text-xl font-heading font-extrabold text-white">
                {activeTrip.title} ({activeTrip.paxCount} Pax)
              </h4>

              {/* Pax & Citizenship Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <div className="inline-flex items-center gap-1 rounded-xl bg-stone-950 border border-white/10 p-1">
                  <button
                    type="button"
                    aria-label="Decrease pax"
                    onClick={() => {
                      const next = Math.max(1, activeTrip.paxCount - 1);
                      void updateActiveTripParty({
                        paxCount: next,
                        partyBreakdown: { adults: next, children: 0, seniors: 0 },
                      });
                    }}
                    className="min-w-[34px] min-h-[34px] rounded-lg bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  {[1, 2, 3, 4, 6].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        void updateActiveTripParty({
                          paxCount: p,
                          partyBreakdown: { adults: p, children: 0, seniors: 0 },
                        })
                      }
                      className={`min-w-[32px] min-h-[34px] px-2 rounded-lg text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                        activeTrip.paxCount === p
                          ? 'bg-emerald-500 text-stone-950 font-black'
                          : 'text-stone-300 hover:bg-stone-900'
                      }`}
                    >
                      {p}P
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Increase pax"
                    onClick={() => {
                      const next = Math.min(30, activeTrip.paxCount + 1);
                      void updateActiveTripParty({
                        paxCount: next,
                        partyBreakdown: { adults: next, children: 0, seniors: 0 },
                      });
                    }}
                    className="min-w-[34px] min-h-[34px] rounded-lg bg-stone-900 hover:bg-stone-800 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Citizenship Tier */}
                <div className="inline-flex items-center rounded-xl bg-stone-950 border border-white/10 p-1 gap-1">
                  {(['mykad', 'non_citizen'] as const).map((tier) => {
                    const active = (activeTrip.citizenshipTier || 'mykad') === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => void updateActiveTripParty({ citizenshipTier: tier })}
                        className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          active
                            ? tier === 'non_citizen'
                              ? 'bg-sky-500 text-stone-950 font-extrabold'
                              : 'bg-emerald-500 text-stone-950 font-extrabold'
                            : 'text-stone-300 hover:bg-stone-900'
                        }`}
                      >
                        {tier === 'non_citizen' ? 'Non-Citizen' : 'MyKad'}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowBreakdownEditor((v) => !v)}
                  className="min-h-[36px] px-2.5 rounded-xl bg-stone-900 border border-white/10 text-[11px] font-mono text-stone-300 hover:text-white cursor-pointer"
                >
                  {activeBreakdown.adults}A / {activeBreakdown.children}C / {activeBreakdown.seniors}S
                </button>
              </div>

              {showBreakdownEditor && (
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-2xl bg-stone-950 border border-white/10 text-xs">
                  {(['adults', 'children', 'seniors'] as const).map((role) => (
                    <label key={role} className="flex items-center gap-1.5">
                      <span className="text-stone-400 capitalize">{role}:</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={activeBreakdown[role]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          const next = { ...activeBreakdown, [role]: val };
                          const sum = Math.max(1, next.adults + next.children + next.seniors);
                          void updateActiveTripParty({ paxCount: sum, partyBreakdown: next });
                        }}
                        className="w-14 px-2 py-1 rounded-lg bg-stone-900 border border-white/15 text-white font-mono text-center tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Jumlah Kos' : 'Total Spend'}</div>
                <div className="text-sm font-extrabold text-emerald-300 font-mono tabular-nums">RM {activeTripSpend.toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Purata / Hari' : 'Avg / Day'}</div>
                <div className="text-sm font-extrabold text-white font-mono tabular-nums">RM {(activeTripSpend / Math.max(1, tripDaysCount)).toFixed(2)}</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-stone-950 border border-white/10">
                <div className="text-[10px] font-mono text-stone-400 uppercase">{isBm ? 'Purata / Orang' : 'Avg / Pax'}</div>
                <div className="text-sm font-extrabold text-sky-300 font-mono tabular-nums">RM {(activeTripSpend / Math.max(1, activeTrip.paxCount)).toFixed(2)}</div>
              </div>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => onJumpToExpenses(activeTrip.id)}
                  className="flex-1 min-h-[32px] px-2.5 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Predictor</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRecapModal(activeTrip)}
                  className="flex-1 min-h-[32px] px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isBm ? 'Ringkasan' : 'Recap'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Day Selector Tabs (Day 1 through at least Day 7) */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {Array.from({ length: availableDaysCount }, (_, idx) => idx + 1).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDayNum(d)}
                  className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-extrabold font-mono cursor-pointer transition-colors shrink-0 ${
                    selectedDayNum === d
                      ? 'bg-emerald-500 text-stone-950 shadow'
                      : 'bg-stone-900 border border-white/10 text-stone-300 hover:bg-stone-800'
                  }`}
                >
                  Day {d}
                </button>
              ))}
            </div>

            {/* Day Item Adder with Directory-Synced Searchable Dropdown */}
            <form onSubmit={handleAddItemToTrip} className={`rounded-2xl p-4 border ${innerTileClass} space-y-4`}>
              <div className="text-xs font-bold text-stone-200">
                {isBm ? `Tambah Item untuk Day ${selectedDayNum}` : `Add Item for Day ${selectedDayNum}`}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="text-stone-400 font-bold block mb-1">{isBm ? 'Kategori' : 'Category'}</label>
                  <select
                    value={itemCategory}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setItemCategory(val);
                      setSelectedItemName('');
                      setIsCustomItemMode(val === 'Other');
                      setItemAutoCalcNote('');
                      setItemIsFreeEntry(false);
                      setItemPriceRm(
                        val === 'Fuel' ? 50 : val === 'Accommodation' ? 180 : val === 'Food & Dining' ? 45 : 30
                      );
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 border border-white/15 text-white outline-none cursor-pointer"
                  >
                    <option value="Attraction">Attractions &amp; Farms</option>
                    <option value="Accommodation">Stays &amp; Homestays</option>
                    <option value="Food & Dining">Food &amp; Beverages</option>
                    <option value="Fuel">Fuel / Petrol &amp; Toll</option>
                    <option value="Other">Other / Custom Name</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-stone-400 font-bold block mb-1">{isBm ? 'Nama Tempat / Aktiviti' : 'Place / Activity Name'}</label>
                  <SearchableDirectorySelect
                    options={currentDayDirectoryOptions}
                    value={selectedItemName}
                    isCustomMode={isCustomItemMode || itemCategory === 'Other'}
                    onEnableCustomMode={() => {
                      setIsCustomItemMode(true);
                      setSelectedItemName('');
                      setItemAutoCalcNote('');
                      setItemIsFreeEntry(false);
                    }}
                    onCustomTextChange={(val) => {
                      setSelectedItemName(val);
                      setItemAutoCalcNote('');
                      setItemIsFreeEntry(false);
                    }}
                    onSelectDirectoryItem={(item) => {
                      setIsCustomItemMode(false);
                      setSelectedItemName(item.name);
                      if (!item.name) return;

                      if (itemCategory === 'Attraction') {
                        const ticket = item.ticket || matchFarmTicketByName(item.name, farmTickets);
                        if (ticket) {
                          const calc = calculateAttractionTicketEstimate(ticket, {
                            paxCount: activeTrip.paxCount,
                            citizenshipTier: activeTrip.citizenshipTier || 'mykad',
                            adults: activeBreakdown.adults,
                            children: activeBreakdown.children,
                            seniors: activeBreakdown.seniors,
                          });
                          setItemPriceRm(calc.totalRm);
                          setItemIsFreeEntry(calc.isFreeEntry);
                          setItemAutoCalcNote(
                            calc.isFreeEntry
                              ? 'Free Entry'
                              : `Auto-calculated from Farm Tickets (${calc.breakdownLabel})`
                          );
                          return;
                        }
                      }
                      setItemPriceRm(item.defaultRm);
                      setItemIsFreeEntry(item.defaultRm === 0);
                      setItemAutoCalcNote('');
                    }}
                    placeholder={
                      itemCategory === 'Attraction'
                        ? '-- Search Attractions & Farms --'
                        : itemCategory === 'Accommodation'
                        ? '-- Search Stays & Homestays --'
                        : itemCategory === 'Food & Dining'
                        ? '-- Search Food & Beverages --'
                        : '-- Search Fuel Stations / Tolls --'
                    }
                    customPlaceholder="e.g. Custom spot, souvenir or merchant"
                    emptyLabel="No matching directory listing — tap Custom / Unlisted Place above"
                    isBm={isBm}
                  />
                </div>
              </div>

              {/* Price Input + Slider */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-stone-300">{isBm ? 'Harga / Perbelanjaan (RM)' : 'Price / Spend (RM)'}</span>
                    {itemIsFreeEntry && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
                        Free Entry
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-emerald-400 font-mono font-bold">RM</span>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      step={1}
                      value={itemPriceRm}
                      onChange={(e) => {
                        setItemPriceRm(Math.max(0, Number(e.target.value) || 0));
                        setItemAutoCalcNote('');
                      }}
                      className="w-24 min-h-[38px] px-2.5 py-1 rounded-xl bg-stone-900 border border-emerald-500/50 text-white font-mono font-extrabold text-right outline-none tabular-nums"
                    />
                  </div>
                </div>

                {itemAutoCalcNote && (
                  <div className="text-[11px] font-mono text-emerald-300">{itemAutoCalcNote}</div>
                )}

                <input
                  type="range"
                  min={0}
                  max={1000}
                  step={5}
                  value={Math.min(1000, itemPriceRm)}
                  onChange={(e) => {
                    setItemPriceRm(Number(e.target.value) || 0);
                    setItemAutoCalcNote('');
                  }}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-stone-500 tabular-nums">
                  <span>RM 0 (Free)</span>
                  <span>RM 250</span>
                  <span>RM 500</span>
                  <span>RM 750</span>
                  <span>RM 1,000+</span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer shadow"
                >
                  {isBm ? `+ Tambah ke Day ${selectedDayNum}` : `+ Add to Day ${selectedDayNum}`}
                </button>
              </div>
            </form>

            {/* Day Items List */}
            <div className="space-y-2">
              <div className="text-xs font-mono uppercase text-stone-400 font-bold">
                {isBm ? `Hentian & Perbelanjaan Day ${selectedDayNum}` : `Day ${selectedDayNum} Logged Items`}
              </div>

              {activeTrip.expenses.filter((e) => e.title.includes(`(Day ${selectedDayNum})`)).length === 0 ? (
                <div className={`rounded-2xl p-4 border text-center text-xs ${mutedTextClass} ${innerTileClass}`}>
                  {isBm ? `Tiada item direkodkan untuk Day ${selectedDayNum}.` : `No items logged for Day ${selectedDayNum} yet.`}
                </div>
              ) : (
                <div className="space-y-2">
                  {activeTrip.expenses
                    .filter((e) => e.title.includes(`(Day ${selectedDayNum})`))
                    .map((exp) => (
                      <div key={exp.id} className={`rounded-2xl p-3 border ${innerTileClass} flex items-center justify-between gap-3 text-xs`}>
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-extrabold text-white truncate">{exp.merchant || exp.title}</div>
                          <div className="text-[10px] font-mono text-stone-400">{exp.category}</div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono font-bold text-emerald-300 tabular-nums">
                            {Number(exp.amountRm) === 0 ? 'Free' : `RM ${Number(exp.amountRm).toFixed(2)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            aria-label="Delete item"
                            className="min-w-[36px] min-h-[36px] rounded-lg text-stone-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Bottom Save Action Bar */}
            <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 bg-stone-950/60 p-4 rounded-2xl border border-white/5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <Save className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-white">
                    {isBm ? 'Simpan Jurnal & Perbelanjaan Trip' : 'My Highland Trip Journal & Expense Calculator'}
                  </div>
                  <div className={`text-[11px] ${mutedTextClass}`}>
                    {isBm
                      ? 'Klik untuk menyimpan semua kemas kini hentian hari & perbelanjaan.'
                      : 'Click Save to store your itinerary and expense records securely.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={savingBottom}
                onClick={handleSaveTripBottom}
                className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer transition-all"
              >
                {saveSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                    <span>{isBm ? 'Berjaya Disimpan!' : 'Saved!'}</span>
                  </>
                ) : savingBottom ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isBm ? 'Menyimpan...' : 'Saving...'}</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{isBm ? 'Simpan Trip' : 'Save'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <SuggestTripByBudgetModal
        isOpen={showBudgetRecommender}
        onClose={() => setShowBudgetRecommender(false)}
        language={language}
        initialPaxCount={activeTrip?.paxCount || 2}
        initialDays={tripDaysCount}
        initialCitizenshipTier={activeTrip?.citizenshipTier || 'mykad'}
        places={places}
        onApplyItinerary={handleApplyBudgetItinerary}
      />
    </div>
  );
};

// ============================================================================
// Expense Tracker, Receipt OCR & Predictive Budget Tab
// ============================================================================

export const ExpensePredictorTabView: React.FC<SharedTabProps> = ({
  uid,
  language,
  trips,
  selectedTripId,
  onSelectTripId,
  passportState,
  benchmarks,
  pendingOcrQueue,
  onRefreshState,
  cardSurfaceClass,
  innerTileClass,
  mutedTextClass,
  places = [],
}) => {
  const isBm = language === 'bm';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validTrips = useMemo(
    () =>
      trips.filter(
        (t) =>
          !t.title?.toLowerCase().includes('family escape') &&
          !t.title?.toLowerCase().includes('2d1n family escape')
      ),
    [trips]
  );

  const activeTrip = useMemo(() => {
    if (selectedTripId) {
      const f = validTrips.find((t) => t.id === selectedTripId);
      if (f) return f;
    }
    return validTrips.find((t) => t.status === 'active') || validTrips[0] || null;
  }, [validTrips, selectedTripId]);

  const customTagsUnlocked = passportState.totalCollected >= 3;

  const [expPlaceName, setExpPlaceName] = useState('');
  const [isCustomPlaceMode, setIsCustomPlaceMode] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] =
    useState<HighlandExpenseCategory>('Food & Steamboat');
  const [expTag, setExpTag] = useState('');
  const [autoCalculatedNote, setAutoCalculatedNote] = useState('');
  const [isFreeEntrySelected, setIsFreeEntrySelected] = useState(false);
  const [isManualAmountOverride, setIsManualAmountOverride] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [ocrNotice, setOcrNotice] = useState<string>('');
  const [showBudgetRecommender, setShowBudgetRecommender] = useState(false);
  const [crowdsourcedAvg, setCrowdsourcedAvg] = useState<CrowdsourcedAveragesResult | null>(null);

  const {
    farmTickets,
    foodDirectoryOptions,
    attractionDirectoryOptions,
    stayDirectoryOptions,
    fuelDirectoryOptions,
    transportDirectoryOptions,
    produceDirectoryOptions,
  } = useCamGoDirectoryOptions(places);

  // Dynamically bound to active Trip Journal pax count & duration (zero hardcoded 4 pax)
  const activePax = Math.max(1, Number(activeTrip?.paxCount) || 1);
  const tripDays = activeTrip ? computeTripDays(activeTrip.startDate, activeTrip.endDate) : 2;
  const activeCitizenship: CitizenshipTier = activeTrip?.citizenshipTier || 'mykad';
  const activeBreakdown = activeTrip?.partyBreakdown || {
    adults: activePax,
    children: 0,
    seniors: 0,
  };

  const activeBudgetTier: BudgetTier =
    activeTrip?.travelTier === 'Budget'
      ? 'budget'
      : activeTrip?.travelTier === 'Leisure'
      ? 'premium'
      : 'mid_range';

  useEffect(() => {
    let active = true;
    void tripBenchmarkService
      .getCrowdsourcedAverages(activePax, activeBudgetTier)
      .then((res) => {
        if (active) setCrowdsourcedAvg(res);
      });
    return () => {
      active = false;
    };
  }, [activePax, activeBudgetTier]);

  const prediction = useMemo(() => {
    return computePredictiveBudget({
      days: tripDays,
      paxCount: activePax,
      travelTier: activeTrip?.travelTier || 'Family',
      township: activeTrip?.township || 'Brinchang',
      citizenshipTier: activeCitizenship,
      partyBreakdown: activeBreakdown,
      plannedStops: activeTrip?.stops,
      userTrips: validTrips,
      communityBenchmarks: benchmarks,
      crowdsourcedAverages: crowdsourcedAvg,
    });
  }, [
    activeTrip,
    validTrips,
    benchmarks,
    activePax,
    tripDays,
    activeCitizenship,
    activeBreakdown,
    crowdsourcedAvg,
  ]);

  // Live recalculation when Trip Journal paxCount / citizenshipTier changes while a Farm Ticket attraction is selected
  useEffect(() => {
    if (
      expCategory !== 'Farm & Attraction Tickets' ||
      !expPlaceName ||
      isCustomPlaceMode ||
      isManualAmountOverride
    ) {
      return;
    }
    const matched = matchFarmTicketByName(expPlaceName, farmTickets);
    if (!matched) return;

    const calc = calculateAttractionTicketEstimate(matched, {
      paxCount: activePax,
      citizenshipTier: activeCitizenship,
      adults: activeBreakdown.adults,
      children: activeBreakdown.children,
      seniors: activeBreakdown.seniors,
    });

    setExpAmount(calc.totalRm.toFixed(2));
    setIsFreeEntrySelected(calc.isFreeEntry);
    setAutoCalculatedNote(
      calc.isFreeEntry
        ? 'Free Entry'
        : `Auto-calculated from Farm Tickets (${calc.breakdownLabel})`
    );
  }, [
    activePax,
    activeCitizenship,
    activeBreakdown.adults,
    activeBreakdown.children,
    activeBreakdown.seniors,
    expCategory,
    expPlaceName,
    isCustomPlaceMode,
    isManualAmountOverride,
    farmTickets,
  ]);

  const activeCategoryDirectoryOptions = useMemo<DirectoryOptionItem[]>(() => {
    if (expCategory === 'Food & Steamboat') return foodDirectoryOptions;
    if (expCategory === 'Farm & Attraction Tickets') return attractionDirectoryOptions;
    if (expCategory === 'Accommodation') return stayDirectoryOptions;
    if (expCategory === 'Fuel & Toll') return fuelDirectoryOptions;
    if (expCategory === 'Taxi & Transport') return transportDirectoryOptions;
    return produceDirectoryOptions;
  }, [
    expCategory,
    foodDirectoryOptions,
    attractionDirectoryOptions,
    stayDirectoryOptions,
    fuelDirectoryOptions,
    transportDirectoryOptions,
    produceDirectoryOptions,
  ]);

  const categoryTotals = useMemo(() => {
    const map: Record<HighlandExpenseCategory, number> = {
      'Fuel & Toll': 0,
      Accommodation: 0,
      'Food & Steamboat': 0,
      'Farm & Attraction Tickets': 0,
      'Taxi & Transport': 0,
      'Produce & Souvenirs': 0,
    };
    let grand = 0;
    for (const exp of activeTrip?.expenses || []) {
      const v = Math.max(0, Number(exp.amountRm) || 0);
      if (map[exp.category] !== undefined) map[exp.category] += v;
      grand += v;
    }
    return { map, grand };
  }, [activeTrip?.expenses]);

  const handleUpdateTripMeta = async (patch: Partial<TripCapsule>) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      { ...activeTrip, ...patch, updatedAt: new Date().toISOString() },
      uid
    );
    onRefreshState();
  };

  const handleAddManualExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(expAmount);
    if (!Number.isFinite(amount) || amount < 0) return;
    if (amount === 0 && !isFreeEntrySelected) return;

    let targetTrip = activeTrip;
    const nowIso = new Date().toISOString();
    if (!targetTrip) {
      const today = nowIso.slice(0, 10);
      targetTrip = {
        id: `trip-${Date.now().toString(36)}`,
        uid: uid || undefined,
        title: 'My Highland Trip',
        startDate: today,
        endDate: today,
        paxCount: activePax,
        citizenshipTier: activeCitizenship,
        travelTier: 'Family',
        township: 'Brinchang',
        status: 'active',
        stops: [],
        expenses: [],
        stampsEarnedIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const placeTitle = expPlaceName.trim() || expTitle.trim() || expCategory;
    const newExpense: TripExpense = {
      id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tripId: targetTrip.id,
      title: expTitle.trim() || placeTitle,
      merchant: expPlaceName.trim() || undefined,
      category: expCategory,
      amountRm: Number(amount.toFixed(2)),
      date: nowIso.slice(0, 10),
      customTag: customTagsUnlocked && expTag.trim() ? expTag.trim() : undefined,
      sourceModule: ocrNotice.startsWith('AI Receipt Scan:') ? 'receipt_ocr' : 'manual',
      createdAt: nowIso,
    };

    const updatedTrip: TripCapsule = {
      ...targetTrip,
      expenses: [newExpense, ...(targetTrip.expenses || [])],
      updatedAt: nowIso,
    };

    await upsertTripCapsule(updatedTrip, uid);
    void tripBenchmarkService.recordSavedTripSilently(updatedTrip);

    onSelectTripId(targetTrip.id);
    setExpPlaceName('');
    setIsCustomPlaceMode(false);
    setExpTitle('');
    setExpAmount('');
    setExpTag('');
    setAutoCalculatedNote('');
    setIsFreeEntrySelected(false);
    setIsManualAmountOverride(false);
    setOcrNotice('');
    onRefreshState();
  };

  const handleReceiptCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setOcrLoading(true);
    setOcrNotice('');
    try {
      const { base64DataUrl, mimeType } = await compressReceiptImageForOcr(file);
      const result = await parseOrQueueReceiptImage({
        tripId: activeTrip?.id || 'default-active',
        imageBase64: base64DataUrl,
        mimeType,
        uid,
      });

      if (result.queuedOffline) {
        setOcrNotice(
          isBm
            ? 'Tiada sambungan — gambar resit disimpan dalam baris gilir IndexedDB dan akan diproses automatik apabila dalam talian.'
            : 'Offline detected — receipt snapped and queued in IndexedDB. It will auto-parse on reconnect!'
        );
        onRefreshState();
        return;
      }

      if (result.errorMessage) {
        setOcrNotice(result.errorMessage);
        return;
      }

      if (result.category) setExpCategory(result.category);
      if (result.merchant) {
        setExpPlaceName(result.merchant);
        setIsCustomPlaceMode(true);
      }
      if (result.itemSummary) setExpTitle(result.itemSummary);
      if (result.amountRm && result.amountRm > 0) {
        setExpAmount(result.amountRm.toFixed(2));
        setIsManualAmountOverride(true);
        setAutoCalculatedNote('');
        setIsFreeEntrySelected(false);
      }

      setOcrNotice(
        `AI Receipt Scan: ${result.merchant || 'Merchant'} · RM ${(result.amountRm || 0).toFixed(2)} (${result.category}) — Review & click Log Expense!`
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFlushQueue = async () => {
    setFlushingQueue(true);
    try {
      const doneCount = await flushPendingReceiptOcrQueue(uid);
      onRefreshState();
      setOcrNotice(
        doneCount > 0
          ? `Processed ${doneCount} queued offline receipt(s)!`
          : 'No queued receipts could be parsed right now.'
      );
    } finally {
      setFlushingQueue(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeTrip) return;
    await upsertTripCapsule(
      {
        ...activeTrip,
        expenses: activeTrip.expenses.filter((x) => x.id !== expenseId),
      },
      uid
    );
    onRefreshState();
  };

  const handleApplyBudgetItinerary = async (payload: {
    targetBudgetRM: number;
    paxCount: number;
    days: number;
    nights: number;
    citizenshipTier: CitizenshipTier;
    selectedStays: RecommendedSpotItem[];
    selectedFood: RecommendedSpotItem[];
    selectedAttractions: RecommendedSpotItem[];
    transportReserveRm: number;
  }) => {
    const nowIso = new Date().toISOString();
    const startDate = activeTrip?.startDate || nowIso.slice(0, 10);
    const endDate = new Date(
      new Date(startDate).getTime() + Math.max(0, payload.days - 1) * 86_400_000
    )
      .toISOString()
      .slice(0, 10);

    const targetId =
      activeTrip?.id ||
      `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

    const generatedExpenses: TripExpense[] = [];
    const generatedStops: TripStop[] = [];

    payload.selectedStays.forEach((s) => {
      generatedExpenses.push({
        id: `exp-stay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        tripId: targetId,
        title: `${s.name} (Day 1)`,
        merchant: s.name,
        category: 'Accommodation',
        amountRm: s.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
      generatedStops.push({
        id: `stop-stay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
        title: s.name,
        township: s.township as Township,
        dayNumber: 1,
        slot: 'evening',
        category: 'Homestay',
        isOutdoor: false,
        lat: 4.4926,
        lng: 101.3865,
        placeId: s.id,
        estimatedCostRm: s.estimatedGroupCostRm,
      });
    });

    payload.selectedFood.forEach((f, idx) => {
      const dayNum = (idx % payload.days) + 1;
      generatedExpenses.push({
        id: `exp-food-${idx}-${Date.now().toString(36)}`,
        tripId: targetId,
        title: `${f.name} (Day ${dayNum})`,
        merchant: f.name,
        category: 'Food & Steamboat',
        amountRm: f.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
    });

    payload.selectedAttractions.forEach((a, idx) => {
      const dayNum = (idx % payload.days) + 1;
      generatedExpenses.push({
        id: `exp-attr-${idx}-${Date.now().toString(36)}`,
        tripId: targetId,
        title: `${a.name} (Day ${dayNum})`,
        merchant: a.name,
        category: 'Farm & Attraction Tickets',
        amountRm: a.estimatedGroupCostRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
      generatedStops.push({
        id: `stop-attr-${idx}-${Date.now().toString(36)}`,
        title: a.name,
        township: a.township as Township,
        dayNumber: dayNum,
        slot: 'morning',
        category: 'Attraction',
        isOutdoor: true,
        lat: 4.5042,
        lng: 101.4095,
        placeId: a.id,
        estimatedCostRm: a.estimatedGroupCostRm,
      });
    });

    if (payload.transportReserveRm > 0) {
      generatedExpenses.push({
        id: `exp-fuel-${Date.now().toString(36)}`,
        tripId: targetId,
        title: 'Fuel & Highland Transport Reserve (Day 1)',
        merchant: 'Fuel & Toll Reserve',
        category: 'Fuel & Toll',
        amountRm: payload.transportReserveRm,
        date: startDate,
        sourceModule: 'manual',
        createdAt: nowIso,
      });
    }

    const updatedTrip: TripCapsule = {
      id: targetId,
      uid: uid || activeTrip?.uid,
      title: activeTrip?.title || 'My Highland Trip',
      startDate,
      endDate,
      paxCount: payload.paxCount,
      citizenshipTier: payload.citizenshipTier,
      partyBreakdown: { adults: payload.paxCount, children: 0, seniors: 0 },
      travelTier: activeTrip?.travelTier || 'Family',
      township: activeTrip?.township || 'Brinchang',
      status: 'active',
      stops: generatedStops,
      expenses: generatedExpenses,
      stampsEarnedIds: activeTrip?.stampsEarnedIds || [],
      createdAt: activeTrip?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    await upsertTripCapsule(updatedTrip, uid);
    void tripBenchmarkService.recordSavedTripSilently(updatedTrip);
    onSelectTripId(updatedTrip.id);
    onRefreshState();
  };

  return (
    <div className="space-y-4">
      {/* Predictive vs Actual Budget Overview */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-400 shrink-0" />
              <span>
                {isBm
                  ? 'Penjejak Perbelanjaan, OCR Resit & Peramal Bajet'
                  : 'Smart Expense Predictor & Offline Receipt OCR'}
              </span>
            </h3>
            <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
              {prediction.confidenceLabel} ·{' '}
              {activeTrip
                ? `${activeTrip.title} (${activePax} ${activePax === 1 ? 'pax' : 'pax'} · ${tripDays} ${tripDays === 1 ? 'Day' : 'Days'})`
                : 'Create a trip in Trip Journal to bind estimates'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBudgetRecommender(true)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Wallet className="w-4 h-4" />
              <span>{isBm ? 'Cadang Ikut Bajet' : 'Suggest Trip by Budget'}</span>
            </button>

            {validTrips.length > 0 && (
              <select
                value={activeTrip?.id || ''}
                onChange={(e) => onSelectTripId(e.target.value)}
                className="min-h-[42px] px-3 py-1.5 rounded-xl bg-stone-950 border border-white/15 text-xs font-bold text-white outline-none cursor-pointer"
              >
                {validTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.paxCount} pax)
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Active Trip & Pax Synchronizer Bar */}
        {activeTrip && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-stone-950/80 border border-emerald-500/25">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-heading font-extrabold text-white text-xs sm:text-sm truncate">
                  {activeTrip.title} ({activePax} pax)
                </span>
                <span className="px-2 py-0.5 rounded-md bg-stone-900 text-stone-300 border border-white/10 text-[11px] font-mono tabular-nums">
                  {tripDays} {isBm ? 'Hari' : tripDays === 1 ? 'Day' : 'Days'}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-mono">
                  {activeCitizenship === 'non_citizen' ? 'Non-Citizen' : 'MyKad'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-stone-400">
                {isBm
                  ? `Pengiraan automatik mengikut Trip Journal (${activePax} pax · ${tripDays} hari).`
                  : `Scaled dynamically from Trip Journal (${activePax} pax · ${tripDays} day(s)).`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl bg-stone-900 border border-white/10 p-1">
                <button
                  type="button"
                  aria-label="Decrease pax"
                  onClick={() => {
                    const next = Math.max(1, activePax - 1);
                    void handleUpdateTripMeta({
                      paxCount: next,
                      partyBreakdown: { adults: next, children: 0, seniors: 0 },
                    });
                  }}
                  className="min-w-[34px] min-h-[34px] rounded-lg bg-stone-950 text-white flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                {[1, 2, 3, 4, 5, 6].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      if (activePax === p) return;
                      void handleUpdateTripMeta({
                        paxCount: p,
                        partyBreakdown: { adults: p, children: 0, seniors: 0 },
                      });
                    }}
                    className={`min-w-[30px] min-h-[34px] px-1.5 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
                      activePax === p
                        ? 'bg-amber-400 text-stone-950 font-black'
                        : 'text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    {p}P
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Increase pax"
                  onClick={() => {
                    const next = Math.min(30, activePax + 1);
                    void handleUpdateTripMeta({
                      paxCount: next,
                      partyBreakdown: { adults: next, children: 0, seniors: 0 },
                    });
                  }}
                  className="min-w-[34px] min-h-[34px] rounded-lg bg-stone-950 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="inline-flex items-center rounded-xl bg-stone-900 border border-white/10 p-1 gap-1">
                {(['mykad', 'non_citizen'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => void handleUpdateTripMeta({ citizenshipTier: tier })}
                    className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      activeCitizenship === tier
                        ? 'bg-emerald-500 text-stone-950 font-extrabold'
                        : 'text-stone-300 hover:bg-stone-800'
                    }`}
                  >
                    {tier === 'non_citizen' ? 'Non-Citizen' : 'MyKad'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Jumlah Dibelanja' : 'Logged Spend'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-white tabular-nums mt-1">
              RM {categoryTotals.grand.toFixed(2)}
            </div>
            <div className="text-[10px] font-mono text-stone-400 mt-0.5 tabular-nums">
              {isBm
                ? `${activeTrip?.expenses?.length || 0} rekod perbelanjaan`
                : `${activeTrip?.expenses?.length || 0} trip journal entries`}
            </div>
          </div>

          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Pecahan Seorang' : 'Split Per Person'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-emerald-300 tabular-nums mt-1">
              RM {(categoryTotals.grand / activePax).toFixed(2)}
            </div>
            <div className="text-[10px] font-mono text-stone-400 mt-0.5 tabular-nums">
              {isBm ? `Bagi ${activePax} Pax` : `Split across ${activePax} pax`}
            </div>
          </div>

          <div className={`rounded-2xl p-3.5 border ${innerTileClass}`}>
            <div className="text-[11px] font-mono uppercase text-stone-400">
              {isBm ? 'Sasaran Anggaran' : 'Predicted Range'}
            </div>
            <div className="text-2xl font-heading font-extrabold text-amber-300 tabular-nums mt-1">
              RM {prediction.minRm}–{prediction.maxRm}
            </div>
            <div className="text-[10px] font-mono text-stone-400 mt-0.5 tabular-nums">
              ~RM {Math.round((prediction.minRm + prediction.maxRm) / 2 / activePax)} / {isBm ? 'orang' : 'pax'}
            </div>
          </div>
        </div>

        {/* 6 Category Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {HIGHLAND_EXPENSE_CATEGORIES.map((cat) => {
            const actual = categoryTotals.map[cat] || 0;
            const est = Math.max(1, prediction.byCategory[cat] || 50);
            const pct = Math.min(100, Math.round((actual / est) * 100));
            const meta = EXPENSE_CATEGORY_META[cat];
            return (
              <div key={cat} className={`rounded-2xl p-3 border ${innerTileClass} space-y-2`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-stone-200 truncate">
                    {meta.icon}
                    <span className="truncate">{cat}</span>
                  </span>
                  <span className="font-mono font-bold text-white tabular-nums shrink-0">
                    RM {actual.toFixed(2)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-stone-800 overflow-hidden">
                  <div className={`h-full ${meta.barClass}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="text-[10px] font-mono text-stone-400 flex justify-between tabular-nums">
                  <span>Est. RM {prediction.byCategory[cat] || 0}</span>
                  <span>{pct}% of est</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Receipt Snap OCR & Directory-Synced Manual Entry */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-heading font-extrabold text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-emerald-400" />
              <span>
                {isBm
                  ? 'Imbas Resit / Tag Harga (AI OCR Luar Talian)'
                  : 'Receipt & Price-Tag Snap + Directory Expense Logger'}
              </span>
            </h4>
            <p className={`text-xs ${mutedTextClass}`}>
              {isBm
                ? 'Pilih daripada direktori CamGo atau imbas resit secara automatik walaupun luar talian.'
                : 'Select from CamGo directories (auto-priced for 22 attractions) or snap a receipt offline.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingOcrQueue.length > 0 && (
              <button
                type="button"
                disabled={flushingQueue}
                onClick={handleFlushQueue}
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {flushingQueue ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{pendingOcrQueue.length} Queued Offline · Sync Now</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptCapture}
              className="hidden"
            />
            <button
              type="button"
              disabled={ocrLoading}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
            >
              {ocrLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{ocrLoading ? 'Scanning...' : isBm ? 'Imbas Resit' : 'Snap Receipt / Tag'}</span>
            </button>
          </div>
        </div>

        {ocrNotice && (
          <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/40 px-3.5 py-2.5 text-xs font-bold text-emerald-200 flex items-center gap-2">
            {pendingOcrQueue.length > 0 ? (
              <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{ocrNotice}</span>
          </div>
        )}

        <form onSubmit={handleAddManualExpense} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Category Selector */}
            <div>
              <label className="text-[11px] font-bold text-stone-400 block mb-1">
                {isBm ? 'Kategori' : 'Category'}
              </label>
              <select
                value={expCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as HighlandExpenseCategory;
                  setExpCategory(nextCat);
                  setExpPlaceName('');
                  setIsCustomPlaceMode(false);
                  setAutoCalculatedNote('');
                  setIsFreeEntrySelected(false);
                  setIsManualAmountOverride(false);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none cursor-pointer"
              >
                <option value="Food & Steamboat">Food &amp; Beverages</option>
                <option value="Farm & Attraction Tickets">Attractions &amp; Farms</option>
                <option value="Accommodation">Stays &amp; Homestays</option>
                <option value="Fuel & Toll">Fuel &amp; Toll</option>
                <option value="Taxi & Transport">Taxi &amp; Transport</option>
                <option value="Produce & Souvenirs">Produce &amp; Souvenirs</option>
              </select>
            </div>

            {/* Searchable Directory-Synced Place / Activity Dropdown */}
            <div className="lg:col-span-2">
              <label className="text-[11px] font-bold text-stone-400 block mb-1">
                {isBm ? 'Nama Tempat / Aktiviti' : 'Place / Activity Name'}
              </label>
              <SearchableDirectorySelect
                options={activeCategoryDirectoryOptions}
                value={expPlaceName}
                isCustomMode={isCustomPlaceMode}
                onEnableCustomMode={() => {
                  setIsCustomPlaceMode(true);
                  setExpPlaceName('');
                  setAutoCalculatedNote('');
                  setIsFreeEntrySelected(false);
                  setIsManualAmountOverride(false);
                }}
                onCustomTextChange={(val) => {
                  setExpPlaceName(val);
                }}
                onSelectDirectoryItem={(item) => {
                  setIsCustomPlaceMode(false);
                  setExpPlaceName(item.name);
                  setIsManualAmountOverride(false);
                  if (!item.name) return;

                  if (expCategory === 'Farm & Attraction Tickets') {
                    const matched = item.ticket || matchFarmTicketByName(item.name, farmTickets);
                    if (matched) {
                      const calc = calculateAttractionTicketEstimate(matched, {
                        paxCount: activePax,
                        citizenshipTier: activeCitizenship,
                        adults: activeBreakdown.adults,
                        children: activeBreakdown.children,
                        seniors: activeBreakdown.seniors,
                      });
                      setExpAmount(calc.totalRm.toFixed(2));
                      setIsFreeEntrySelected(calc.isFreeEntry);
                      setAutoCalculatedNote(
                        calc.isFreeEntry
                          ? 'Free Entry'
                          : `Auto-calculated from Farm Tickets (${calc.breakdownLabel})`
                      );
                      return;
                    }
                  }

                  setIsFreeEntrySelected(item.defaultRm === 0);
                  setAutoCalculatedNote('');
                  setExpAmount(item.defaultRm > 0 ? item.defaultRm.toFixed(2) : '');
                }}
                placeholder={
                  expCategory === 'Food & Steamboat'
                    ? '-- Search Food & Beverages Directory --'
                    : expCategory === 'Farm & Attraction Tickets'
                    ? '-- Search Attractions & Farms (22 Tickets) --'
                    : expCategory === 'Accommodation'
                    ? '-- Search Stays & Homestays Directory --'
                    : '-- Search CamGo Directory or Custom --'
                }
                customPlaceholder="Enter custom place / OCR merchant name"
                emptyLabel="No matching listing — choose Custom / Unlisted Place above"
                isBm={isBm}
              />
            </div>

            {/* Amount (RM) with Free Entry Badge & Auto-calc helper */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-stone-400">
                  {isBm ? 'Jumlah (RM)' : 'Amount (RM)'}
                </label>
                {isFreeEntrySelected && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
                    Free Entry
                  </span>
                )}
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={expAmount}
                onChange={(e) => {
                  setExpAmount(e.target.value);
                  setIsManualAmountOverride(true);
                  setIsFreeEntrySelected(false);
                }}
                placeholder="RM 0.00"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none font-mono tabular-nums focus:border-emerald-400"
              />
              {autoCalculatedNote && !isManualAmountOverride && (
                <div className="text-[10px] font-mono text-emerald-300 mt-1 leading-tight">
                  {autoCalculatedNote}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
            <input
              type="text"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder={isBm ? 'Catatan tambahan / Add-ons (pilihan)' : 'Optional note / add-ons (e.g. Tram ride, combo)'}
              className="sm:col-span-2 min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold cursor-pointer"
            >
              + {isBm ? 'Rekod RM' : 'Log Expense'}
            </button>
          </div>

          {/* Tea Trail Wanderer (3+ Stamps) Custom Expense Tags */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {customTagsUnlocked ? (
              <>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Tea Trail Wanderer Tag:</span>
                </span>
                <input
                  type="text"
                  value={expTag}
                  onChange={(e) => setExpTag(e.target.value)}
                  placeholder="e.g. #shared-fuel, #family-snack"
                  className="px-2.5 py-1 rounded-lg bg-stone-950 border border-amber-500/35 text-xs text-white outline-none"
                />
                {['#shared-pool', '#kids', '#snacks'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setExpTag(preset)}
                    className="px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-[10px] font-mono text-stone-300 hover:text-amber-200 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-400">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>
                  Unlock 3 Passport Stamps (Tea Trail Wanderer) to unlock custom expense tags ({passportState.totalCollected}/3).
                </span>
              </span>
            )}
          </div>
        </form>
      </div>

      {/* Expense Ledger List */}
      <div className={`rounded-3xl p-4 sm:p-5 border space-y-3 ${cardSurfaceClass}`}>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-heading font-extrabold text-white">
            {isBm ? 'Senarai Rekod Perbelanjaan' : 'Trip Expense Ledger'} (
            {activeTrip?.expenses?.length || 0})
          </h4>
        </div>

        {!activeTrip || activeTrip.expenses.length === 0 ? (
          <p className={`text-xs py-4 text-center ${mutedTextClass}`}>
            {isBm
              ? 'Belum ada rekod perbelanjaan. Imbas resit, log dari Tiket Ladang / Teksi, atau tambah di atas.'
              : 'No expenses logged yet. Snap a receipt, pick from CamGo Directories above, or log from Farm Tickets.'}
          </p>
        ) : (
          <div className="space-y-2">
            {activeTrip.expenses.map((exp) => {
              const meta = EXPENSE_CATEGORY_META[exp.category] || EXPENSE_CATEGORY_META['Produce & Souvenirs'];
              return (
                <div
                  key={exp.id}
                  className={`rounded-2xl px-3.5 py-2.5 border ${innerTileClass} flex items-center justify-between gap-3`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{exp.category}</span>
                      </span>
                      {exp.sourceModule && exp.sourceModule !== 'manual' && (
                        <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-emerald-300 uppercase">
                          {exp.sourceModule}
                        </span>
                      )}
                      {exp.customTag && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-mono text-amber-300">
                          {exp.customTag}
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white truncate">
                      {exp.title}
                      {exp.merchant && exp.merchant !== exp.title ? ` · ${exp.merchant}` : ''}
                    </div>
                    <div className="text-[10px] font-mono text-stone-400">{exp.date}</div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-mono font-extrabold text-emerald-300 tabular-nums">
                      {Number(exp.amountRm) === 0 ? 'Free' : `RM ${Number(exp.amountRm).toFixed(2)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(exp.id)}
                      aria-label="Delete expense"
                      className="min-w-[36px] min-h-[36px] rounded-lg text-stone-500 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SuggestTripByBudgetModal
        isOpen={showBudgetRecommender}
        onClose={() => setShowBudgetRecommender(false)}
        language={language}
        initialPaxCount={activePax}
        initialDays={tripDays}
        initialCitizenshipTier={activeCitizenship}
        places={places}
        onApplyItinerary={handleApplyBudgetItinerary}
      />
    </div>
  );
};

// ============================================================================
// Gamified Digital Passport, Ranks & Perks Tab
// ============================================================================

export const PassportRanksTabView: React.FC<
  SharedTabProps & {
    onOpenRecapOrLatest?: () => void;
    travelerName?: string;
    onOpenArScanner?: () => void;
  }
> = ({
  uid,
  language,
  places = [],
  passportState,
  onRefreshState,
  onOpenRecapOrLatest,
  travelerName,
  onOpenArScanner,
  cardSurfaceClass,
  innerTileClass,
}) => {
  const isBm = language === 'bm';
  const [zoneFilter, setZoneFilter] = useState<string>('All');
  const [bucketFilter, setBucketFilter] = useState<'All' | StampCategoryBucket>('All');
  const [stampToast, setStampToast] = useState<string>('');
  const [arVisitedStamps, setArVisitedStamps] = useState<string[]>([]);
  const [arStarsTotal, setArStarsTotal] = useState<number>(0);
  const [arRankTitle, setArRankTitle] = useState<string>('Newcomer');

  useEffect(() => {
    let active = true;
    const loadArPassport = async () => {
      if (!uid || !db) {
        if (active) {
          setArVisitedStamps([]);
          setArStarsTotal(0);
          setArRankTitle('Newcomer');
        }
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!active || !snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const rawStamps = Array.isArray(data.visitedStamps)
          ? data.visitedStamps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : [];
        const rawStars = Number(data.passportStars);
        const safeStars = Number.isFinite(rawStars) && rawStars >= 0 ? Math.floor(rawStars) : 0;
        const rawRank =
          typeof data.passportRank === 'string' && data.passportRank.trim()
            ? data.passportRank.trim()
            : calculateRank(safeStars);
        setArVisitedStamps(rawStamps);
        setArStarsTotal(safeStars);
        setArRankTitle(rawRank);
      } catch (err) {
        console.warn('[PassportRanksTabView] Could not load AR stamps from Firestore:', err);
      }
    };

    void loadArPassport();
    const onPassportUpdated = () => {
      void loadArPassport();
    };
    window.addEventListener('camgo-passport-updated', onPassportUpdated);
    return () => {
      active = false;
      window.removeEventListener('camgo-passport-updated', onPassportUpdated);
    };
  }, [uid]);

  const resolvedArStamps = useMemo(() => {
    const placeMap = new Map<string, Place>();
    places.forEach((p) => {
      if (p?.id) placeMap.set(p.id, p);
    });
    const configMap = new Map(AR_STAMP_TARGETS.map((t) => [t.stampId, t]));

    return arVisitedStamps.map((stampId) => {
      const dirPlace = placeMap.get(stampId);
      if (dirPlace) {
        return {
          stampId,
          displayName: isBm ? dirPlace.nameBm || dirPlace.name : dirPlace.name,
          sourceLabel: dirPlace.township || (isBm ? 'Direktori CamGo' : 'CamGo Directory'),
        };
      }
      const fallbackCfg = configMap.get(stampId);
      if (fallbackCfg) {
        return {
          stampId,
          displayName: isBm ? fallbackCfg.placeNameMs || fallbackCfg.placeName : fallbackCfg.placeName,
          sourceLabel: isBm ? 'Sasaran AR' : 'AR Target',
        };
      }
      return {
        stampId,
        displayName: stampId,
        sourceLabel: isBm ? 'Cop AR' : 'AR Stamp',
      };
    });
  }, [arVisitedStamps, places, isBm]);

  const stamps = useMemo(() => getPassportStampsWithStatus(passportState), [passportState]);
  const rank = useMemo(
    () => computeExplorerRank(passportState.totalCollected),
    [passportState.totalCollected]
  );

  const nextRank = useMemo(() => {
    const idx = EXPLORER_RANKS.findIndex((r) => r.id === rank.id);
    return idx >= 0 && idx < EXPLORER_RANKS.length - 1 ? EXPLORER_RANKS[idx + 1] : null;
  }, [rank.id]);

  const progressPct = useMemo(() => {
    if (!nextRank) return 100;
    const span = nextRank.minStamps - rank.minStamps;
    const done = passportState.totalCollected - rank.minStamps;
    return Math.min(100, Math.max(5, Math.round((done / Math.max(1, span)) * 100)));
  }, [passportState.totalCollected, rank.minStamps, nextRank]);

  const filteredStamps = useMemo(() => {
    return stamps.filter((st) => {
      if (zoneFilter !== 'All' && st.zone !== zoneFilter) return false;
      if (bucketFilter !== 'All' && st.bucket !== bucketFilter) return false;
      return true;
    });
  }, [stamps, zoneFilter, bucketFilter]);

  const handleToggleStamp = async (stampId: string) => {
    const outcome = await mintPassportStamp(stampId, 'passport_tap', uid, true);
    onRefreshState();
    if (outcome.newlyUnlocked) {
      setStampToast(
        outcome.rankedUp
          ? `Rank Up! ${outcome.newRank.titleEn} unlocked (${outcome.stampTitle})!`
          : `Collected stamp: ${outcome.stampTitle}`
      );
      window.setTimeout(() => setStampToast(''), 4000);
    }
  };

  const handleToggleMistyTheme = async () => {
    if (!passportState.mossyThemeUnlocked) return;
    await savePassportState(
      {
        ...passportState,
        mossyThemeEnabled: !passportState.mossyThemeEnabled,
        updatedAt: Date.now(),
      },
      uid
    );
    onRefreshState();
  };

  const isLegend = rank.id === 'cameron_legend';
  const isRanger = passportState.totalCollected >= 13;
  const isMossy = passportState.totalCollected >= 7;

  const handleLaunchArScanner = () => {
    if (onOpenArScanner) {
      onOpenArScanner();
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState({}, document.title, '/ar-scanner');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  return (
    <div className="space-y-5">
      <DigitalPassportBook
        uid={uid}
        travelerName={travelerName || (isBm ? 'Pengembara CamGo' : 'Highland Traveler')}
        places={places}
        language={language}
        onOpenArScanner={handleLaunchArScanner}
      />

      <div
        className={`rounded-3xl p-4 sm:p-6 border space-y-4 ${
          isLegend
            ? 'bg-gradient-to-br from-[#161005] via-stone-950 to-emerald-950/45 border-amber-400/60 shadow-xl'
            : cardSurfaceClass
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 ${
                isLegend
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
              }`}
            >
              {isLegend ? <Crown className="w-7 h-7" /> : <Award className="w-7 h-7" />}
            </div>
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                {isBm ? 'Pangkat Penjelajah Semasa' : 'Current Explorer Rank'}
              </div>
              <h3 className="text-xl font-heading font-extrabold text-white">
                {isBm ? rank.titleBm : rank.titleEn}
              </h3>
              <p className="text-xs text-emerald-300 mt-0.5">
                {isBm ? rank.perkBm : rank.perkEn}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isMossy && (
              <button
                type="button"
                onClick={handleToggleMistyTheme}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  passportState.mossyThemeEnabled
                    ? 'bg-emerald-500 text-stone-950 border-emerald-300'
                    : 'bg-stone-900 border-emerald-500/40 text-emerald-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {passportState.mossyThemeEnabled ? 'Misty Fern Theme ON' : 'Enable Misty Fern Accent'}
                </span>
              </button>
            )}
            {isRanger && (
              <span className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-300" />
                <span>Verified Community Reporter Active</span>
              </span>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-white font-bold">
              {passportState.totalCollected}/{PASSPORT_STAMP_CATALOG.length}{' '}
              {isBm ? 'Cop Dikumpul' : 'Stamps Collected'}
            </span>
            <span className="text-stone-400">
              {nextRank
                ? `${nextRank.minStamps - passportState.totalCollected} more → ${nextRank.titleEn}`
                : 'Maximum Legend Tier Achieved!'}
            </span>
          </div>
          <div className="h-3 rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                isLegend ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          {EXPLORER_RANKS.map((tier) => {
            const unlocked = passportState.totalCollected >= tier.minStamps;
            return (
              <div
                key={tier.id}
                className={`rounded-2xl p-2.5 border text-xs space-y-1 ${
                  unlocked
                    ? 'bg-emerald-950/45 border-emerald-500/40'
                    : `${innerTileClass} opacity-65`
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px]">
                  <span className="text-amber-300 font-bold">{tier.minStamps}+ Stamps</span>
                  {unlocked ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Lock className="w-3 h-3 text-stone-500" />
                  )}
                </div>
                <div className="font-bold text-white leading-tight">
                  {isBm ? tier.titleBm : tier.titleEn}
                </div>
                <div className="text-[10px] text-stone-400 leading-snug">
                  {isBm ? tier.perkBm : tier.perkEn}
                </div>
              </div>
            );
          })}
        </div>

        {isLegend && (
          <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-amber-400/10 to-emerald-500/15 border border-amber-400 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-mono font-extrabold text-amber-300 uppercase">
                Township Completion Certificate · Royal Gold Edition
              </div>
              <div className="text-sm font-bold text-white">
                All Highland Rank Tiers Mastered ({passportState.totalCollected} Stamps)
              </div>
            </div>
            {onOpenRecapOrLatest && (
              <button
                type="button"
                onClick={onOpenRecapOrLatest}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold cursor-pointer shrink-0"
              >
                Open Royal Gold Recap Card
              </button>
            )}
          </div>
        )}
      </div>

      {stampToast && (
        <div className="rounded-2xl bg-emerald-950/85 border border-emerald-400/50 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{stampToast}</span>
        </div>
      )}

      {resolvedArStamps.length > 0 && (
        <div className={`rounded-3xl p-4 sm:p-5 border space-y-3 ${cardSurfaceClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>
                  {isBm ? 'Cop AR Yang Dikumpul (Disahkan Direktori)' : 'Collected AR Stamps (Directory Verified)'}
                </span>
              </h4>
              <p className="text-[11px] text-emerald-300 mt-0.5">
                {arStarsTotal} ★ · {arRankTitle}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] font-bold">
              {resolvedArStamps.length} {isBm ? 'cop' : resolvedArStamps.length === 1 ? 'stamp' : 'stamps'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {resolvedArStamps.map((st) => (
              <div
                key={st.stampId}
                className="rounded-2xl p-3 bg-emerald-950/45 border border-emerald-400/40 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{st.displayName}</div>
                  <div className="text-[10px] text-emerald-300 font-mono truncate">
                    {st.sourceLabel} · {st.stampId}
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {(['All', ...JOURNAL_ZONES] as const).map((zone) => {
              const active = zoneFilter === zone;
              return (
                <button
                  key={zone}
                  type="button"
                  onClick={() => setZoneFilter(zone)}
                  className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                      : `${innerTileClass} text-stone-300 hover:border-white/25`
                  }`}
                >
                  {zone}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', ...STAMP_CATEGORY_BUCKETS] as const).map((bucket) => {
              const active = bucketFilter === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => setBucketFilter(bucket)}
                  className={`px-3 py-1 rounded-lg border text-[11px] font-mono font-bold cursor-pointer ${
                    active
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-stone-900 border-white/10 text-stone-400 hover:text-white'
                  }`}
                >
                  {bucket}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {filteredStamps.map((st) => {
            const earned = Boolean(st.collectedAt);
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleToggleStamp(st.id)}
                className={`rounded-2xl p-3 border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[100px] ${
                  earned
                    ? 'bg-gradient-to-br from-emerald-950/75 to-teal-950/50 border-emerald-400/60 shadow'
                    : `${innerTileClass} opacity-80 hover:opacity-100`
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-mono uppercase text-stone-400 truncate">
                    {st.bucket}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                      earned
                        ? 'bg-emerald-500 border-emerald-300 text-stone-950'
                        : 'border-white/20 text-stone-500'
                    }`}
                  >
                    {earned ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <MapPin className="w-3 h-3" />}
                  </span>
                </div>

                <div className="mt-2 space-y-0.5">
                  <div className="text-xs font-extrabold text-white leading-tight">
                    {isBm ? st.titleBm : st.title}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold">
                    {st.townshipLabel}
                  </div>
                  {earned && st.collectedAt && (
                    <div className="text-[9px] font-mono text-stone-400">
                      {new Date(st.collectedAt).toLocaleDateString('en-MY')} ·{' '}
                      {st.collectedVia || 'stamp'}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
