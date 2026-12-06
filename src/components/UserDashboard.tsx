import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Award,
  Backpack,
  BookOpen,
  Bookmark,
  Calendar,
  Camera,
  Check,
  CheckCircle,
  ChevronRight,
  Clock,
  CloudRain,
  Compass,
  CreditCard,
  Eye,
  EyeOff,
  Footprints,
  Heart,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MessageSquareQuote,
  Moon,
  Mountain,
  Navigation,
  Pin,
  Plus,
  Receipt,
  RotateCcw,
  Route,
  Save,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Thermometer,
  Trash2,
  TrendingUp,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  CamgoHazard,
  HazardAlert,
  Language,
  PassportCloudState,
  PendingReceiptOcr,
  Place,
  SpendingBenchmarkEntry,
  Township,
  TrafficAlert,
  TripCapsule,
  WeatherData,
} from '../types';
import { UserProfile, firebaseService } from '../services/firebase';
import { camgoHazardsService } from '../services/camgoHazardsService';
import { evaluateSpatialTemporalNetwork } from '../services/cameronTrafficModel';
import {
  CorridorId,
  DashboardWidgetId,
  HIGHLAND_ZONE_SOUTH_TO_NORTH,
  HighlandZone,
  useUserDashboard,
} from '../hooks/useUserDashboard';
import { getMalaysiaTimeParts } from '../utils/mytBusEngine';
import { AppThemeMode } from '../utils/themeMode';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { EmergencyCardSection } from './EmergencyCardSection';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  LOCAL_LINGO_CATEGORIES,
  LocalLingoCategory,
  LocalLingoTerm,
  subscribeLocalLingo,
} from '../services/localLingoService';
import {
  PASSPORT_STAMP_CATALOG,
  computeExplorerRank,
  fetchCommunitySpendingBenchmarks,
  flushPendingReceiptOcrQueue,
  getPendingReceiptOcrQueue,
  loadCachedBenchmarks,
  loadPassportStateLocal,
  loadTripsLocal,
  syncTripsAndPassportWithCloud,
} from '../services/tripJournalService';
import {
  ExpensePredictorTabView,
  PassportRanksTabView,
  TripJournalTabView,
} from './TripJournalPassportTabs';
import { TripRecapCardModal } from './TripRecapCardModal';

export type UserDashboardTab =
  | 'dashboard'
  | 'trip-journal'
  | 'expenses'
  | 'passport'
  | 'bookmarks'
  | 'local-lingo'
  | 'profile'
  | 'emergency-card'
  | 'online-payment';

interface UserDashboardProps {
  currentUser: UserProfile | null;
  language: Language;
  places?: Place[];
  weatherList?: WeatherData[];
  trafficAlerts?: TrafficAlert[];
  hazards?: HazardAlert[];
  onClose: () => void;
  onSelectPlaceForMap: (place: Place) => void;
  onToggleBookmark: (placeId: string) => void;
  onOpenAuth?: () => void;
  onOpenTrailEngine?: () => void;
  initialTab?: UserDashboardTab;
}

interface AvatarProcessResult {
  dataUrl: string;
  originalWidth: number;
  originalHeight: number;
  aspectRatioLabel: string;
}

const PRESET_ITINERARY_STOPS: { name: string; zone: HighlandZone }[] = [
  { name: 'Ringlet Lake & Habu Valley', zone: 'Ringlet' },
  { name: 'Cameron Bharat Tea Valley', zone: 'Tanah Rata' },
  { name: 'Robinson Falls Jungle Trail', zone: 'Tanah Rata' },
  { name: 'Tanah Rata Town & Cafe Walk', zone: 'Tanah Rata' },
  { name: 'Time Tunnel Museum', zone: 'Brinchang' },
  { name: 'Brinchang Night Market (Golden Hills)', zone: 'Brinchang' },
  { name: 'BOH Sungei Palas Tea Centre', zone: 'Brinchang' },
  { name: 'Kea Farm Morning Market', zone: 'Kea Farm' },
  { name: 'Mossy Forest Boardwalk', zone: 'Kea Farm' },
  { name: 'Cameron Flora Park', zone: 'Kea Farm' },
  { name: 'Lavender Garden', zone: 'Tringkap / Kampung Raja' },
  { name: 'Tringkap Honey Bee Farm', zone: 'Tringkap / Kampung Raja' },
];

const PACKING_CORE_ITEMS: {
  key: string;
  labelEn: string;
  labelBm: string;
  category: 'warm' | 'rain' | 'hike' | 'essential';
}[] = [
  {
    key: 'fleece_hoodie',
    labelEn: 'Fleece Hoodie / Thermal Jacket',
    labelBm: 'Jaket Fleece / Baju Sejuk',
    category: 'warm',
  },
  {
    key: 'raincoat_umbrella',
    labelEn: 'Raincoat / Compact Umbrella',
    labelBm: 'Baju Hujan / Payung Lipat',
    category: 'rain',
  },
  {
    key: 'dry_bag',
    labelEn: 'Waterproof Dry Bag / Phone Pouch',
    labelBm: 'Beg Kalis Air / Sarung Telefon',
    category: 'rain',
  },
  {
    key: 'powerbank',
    labelEn: 'Charged Powerbank (Cold drains battery)',
    labelBm: 'Powerbank Penuh (Cuaca sejuk cepat habiskan bateri)',
    category: 'essential',
  },
  {
    key: 'cash_tng',
    labelEn: 'Small Cash & Touch ’n Go Card',
    labelBm: 'Wang Tunai Kecil & Kad Touch ’n Go',
    category: 'essential',
  },
  {
    key: 'trail_shoes',
    labelEn: 'Grippy Trail / Mud Hiking Shoes',
    labelBm: 'Kasut Mendaki Anti-Licin',
    category: 'hike',
  },
  {
    key: 'trail_passport',
    labelEn: 'Offline Trail Passport & Headtorch',
    labelBm: 'Pasport Laluan Luar Talian & Lampu Kepala',
    category: 'hike',
  },
  {
    key: 'hike_water',
    labelEn: '2L Water, Electrolytes & Whistle',
    labelBm: 'Air 2L, Elektrolit & Wisel Kecemasan',
    category: 'hike',
  },
];

const CORRIDOR_META: Record<
  CorridorId,
  {
    code: CorridorId;
    titleEn: string;
    titleBm: string;
    routeLabel: string;
  }
> = {
  FT59: {
    code: 'FT59',
    titleEn: 'FT59 Tapah – Ringlet – Tanah Rata',
    titleBm: 'FT59 Tapah – Ringlet – Tanah Rata',
    routeLabel: 'FT59 Tapah',
  },
  FT185: {
    code: 'FT185',
    titleEn: 'FT185 Simpang Pulai & Lojing – Gua Musang',
    titleBm: 'FT185 Simpang Pulai & Lojing – Gua Musang',
    routeLabel: 'FT185 Simpang Pulai / Lojing',
  },
  FT102: {
    code: 'FT102',
    titleEn: 'FT102 Sungai Koyan – Ringlet – Bertam Valley',
    titleBm: 'FT102 Sungai Koyan – Ringlet – Lembah Bertam',
    routeLabel: 'FT102 Sungai Koyan',
  },
};

const WIDGET_META: Record<
  DashboardWidgetId,
  { titleEn: string; titleBm: string; subtitleEn: string; subtitleBm: string }
> = {
  highwayWatch: {
    titleEn: 'Pinned Highway Watch',
    titleBm: 'Pantauan Lebuh Raya Tersemat',
    subtitleEn: 'Live JKR & community corridor readiness',
    subtitleBm: 'Status langsung JKR & komuniti laluan utama',
  },
  goOutAdvisor: {
    titleEn: 'Best Time to Go Out & Crowd Meter',
    titleBm: 'Masa Terbaik Keluar & Meter Sesak',
    subtitleEn: 'MYT peak traffic + live Open-Meteo weather',
    subtitleBm: 'Puncak trafik MYT + cuaca langsung Open-Meteo',
  },
  itinerary: {
    titleEn: 'Saved Cameron Itinerary Checklist',
    titleBm: 'Senarai Semak Jadual Cameron',
    subtitleEn: 'Day 1–3 stops with South → North route sort',
    subtitleBm: 'Hentian Hari 1–3 dengan susunan Selatan → Utara',
  },
  passport: {
    titleEn: 'Explorer Stamp Passport',
    titleBm: 'Pasport Cop Penjelajah',
    subtitleEn: 'Collect highland landmarks & unlock ranks',
    subtitleBm: 'Kumpul mercu tanda & buka pangkat penjelajah',
  },
  packing: {
    titleEn: 'Weather-Aware Packing Checklist',
    titleBm: 'Senarai Kelengkapan Ikut Cuaca',
    subtitleEn: 'Smart gear alerts from Tanah Rata & Brinchang telemetry',
    subtitleBm: 'Saranan kelengkapan daripada telemetri Tanah Rata & Brinchang',
  },
};

const compressAndAdaptAvatar = (
  file: File,
  size = 300,
  quality = 0.88
): Promise<AvatarProcessResult> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read avatar file'));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () =>
        resolve({
          dataUrl: src,
          originalWidth: size,
          originalHeight: size,
          aspectRatioLabel: 'Square (1:1)',
        });
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          let aspectLabel = 'Square (1:1)';
          if (w > h) aspectLabel = `Landscape (${w}:${h}) → Auto-Fit`;
          else if (h > w) aspectLabel = `Portrait (${w}:${h}) → Auto-Fit`;

          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            return resolve({
              dataUrl: src,
              originalWidth: w,
              originalHeight: h,
              aspectRatioLabel: aspectLabel,
            });
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          const minDim = Math.min(w, h);
          const sx = (w - minDim) / 2;
          const sy = (h - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          resolve({
            dataUrl: canvas.toDataURL('image/jpeg', quality),
            originalWidth: w,
            originalHeight: h,
            aspectRatioLabel: aspectLabel,
          });
        } catch {
          resolve({
            dataUrl: src,
            originalWidth: size,
            originalHeight: size,
            aspectRatioLabel: 'Square (1:1)',
          });
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });

function getTravelerRankTitle(count: number, isBm: boolean): string {
  if (count >= 25) return isBm ? 'Legenda Agung Cameron' : 'Grand Cameron Legend';
  if (count >= 18) return isBm ? 'Veteran Puncak Tanah Tinggi' : 'Highland Summit Veteran';
  if (count >= 10) return isBm ? 'Perintis Hutan Berlumut' : 'Cloud Forest Pathfinder';
  if (count >= 4) return isBm ? 'Pengembara Lembah Kabus' : 'Mist Valley Wanderer';
  return isBm ? 'Pelawat Sehari Tanah Tinggi' : 'Highland Day-Tripper';
}

function getMalaysiaDatePartsForOffset(baseDate: Date, offsetHours: number) {
  const target = new Date(baseDate.getTime() + offsetHours * 3600_000);
  const myt = getMalaysiaTimeParts(target);
  const weekdayFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kuala_Lumpur',
    weekday: 'short',
  }).format(target);
  return { ...myt, weekday: weekdayFmt };
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  currentUser,
  language,
  places = [],
  weatherList = [],
  trafficAlerts = [],
  hazards = [],
  onClose,
  onSelectPlaceForMap,
  onToggleBookmark,
  onOpenAuth,
  onOpenTrailEngine,
  initialTab = 'profile',
}) => {
  const isBm = language === 'bm';
  const { surfaceAnimClass } = useResolvedModalAnimation(true);
  const isLocalUser =
    Boolean(currentUser?.isLocal) || currentUser?.email === 'ayahsyirah77@gmail.com';

  const [activeTab, setActiveTab] = useState<UserDashboardTab>(initialTab || 'profile');
  const dashboardContainerRef = useRef<HTMLDivElement>(null);

  // Sync tab if initialTab prop changes
  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Listen for open-emergency-card
  useEffect(() => {
    const handleSwitchEmergency = () => setActiveTab('emergency-card');
    window.addEventListener('open-emergency-card', handleSwitchEmergency);
    return () => window.removeEventListener('open-emergency-card', handleSwitchEmergency);
  }, []);

  useEffect(() => {
    if (dashboardContainerRef.current) {
      dashboardContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  // Single-Document Spark-Safe Customizable Dashboard Hook
  const {
    state: dashState,
    isGuest,
    syncStatus,
    saveLayoutNow,
    resetDefaultLayout,
    setThemeMode,
    addItineraryStop,
    toggleItineraryStop,
    removeItineraryStop,
    smartSortItinerarySouthToNorth,
    togglePassportStamp,
    togglePackingItem,
    addCustomPackingItem,
    removeCustomPackingItem,
    togglePlanningHike,
  } = useUserDashboard(currentUser?.uid);

  const themeMode: AppThemeMode = dashState.themeMode === 'night' ? 'night' : 'dark';
  const isNight = themeMode === 'night';

  // Customize Mode & Full-Page Widget Overlay state
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [activeWidgetOverlay, setActiveWidgetOverlay] = useState<DashboardWidgetId | null>(null);
  const [draftOrder, setDraftOrder] = useState<DashboardWidgetId[]>(dashState.widgetOrder);
  const [draftHidden, setDraftHidden] = useState<DashboardWidgetId[]>(dashState.hiddenWidgets);
  const [draftCorridors, setDraftCorridors] = useState<CorridorId[]>(dashState.pinnedCorridors);
  const [isSavingLayout, setIsSavingLayout] = useState(false);
  const [layoutToast, setLayoutToast] = useState<string>('');

  useEffect(() => {
    if (isCustomizing) {
      setActiveWidgetOverlay(null);
    } else {
      setDraftOrder(dashState.widgetOrder);
      setDraftHidden(dashState.hiddenWidgets);
      setDraftCorridors(dashState.pinnedCorridors);
    }
  }, [dashState.widgetOrder, dashState.hiddenWidgets, dashState.pinnedCorridors, isCustomizing]);

  // Live MYT Clock + Existing CamGo Hazards Subscription (zero extra external API calls)
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [camgoHazards, setCamgoHazards] = useState<CamgoHazard[]>(() =>
    camgoHazardsService.getCachedActiveHazards()
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNowDate(new Date()), 30_000);
    const unsub = camgoHazardsService.subscribeActiveHazards((list) => {
      if (Array.isArray(list)) setCamgoHazards(list);
    });
    return () => {
      window.clearInterval(timer);
      unsub();
    };
  }, []);

  // Offline-first Highland Trip Journal, Expense Predictor & Digital Stamp Passport State
  const [journalTrips, setJournalTrips] = useState<TripCapsule[]>(() =>
    loadTripsLocal(currentUser?.uid)
  );
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [passportCloudState, setPassportCloudState] = useState<PassportCloudState>(() =>
    loadPassportStateLocal(currentUser?.uid)
  );
  const [benchmarks, setBenchmarks] = useState<SpendingBenchmarkEntry[]>(() =>
    loadCachedBenchmarks()
  );
  const [pendingOcrQueue, setPendingOcrQueue] = useState<PendingReceiptOcr[]>([]);
  const [recapTrip, setRecapTrip] = useState<TripCapsule | null>(null);

  const refreshJournalAndPassportState = () => {
    setJournalTrips(loadTripsLocal(currentUser?.uid));
    setPassportCloudState(loadPassportStateLocal(currentUser?.uid));
    getPendingReceiptOcrQueue(currentUser?.uid).then(setPendingOcrQueue).catch(() => {});
  };

  useEffect(() => {
    refreshJournalAndPassportState();
    syncTripsAndPassportWithCloud(currentUser?.uid)
      .then(({ trips, passport }) => {
        setJournalTrips(trips);
        setPassportCloudState(passport);
      })
      .catch(() => {});
    fetchCommunitySpendingBenchmarks()
      .then((rows) => {
        if (rows.length > 0) setBenchmarks(rows);
      })
      .catch(() => {});
    flushPendingReceiptOcrQueue(currentUser?.uid)
      .then((count) => {
        if (count > 0) refreshJournalAndPassportState();
      })
      .catch(() => {});

    const onTripsEvt = () => setJournalTrips(loadTripsLocal(currentUser?.uid));
    const onPassportEvt = () => setPassportCloudState(loadPassportStateLocal(currentUser?.uid));
    const onOnlineEvt = () => {
      flushPendingReceiptOcrQueue(currentUser?.uid)
        .then(() => refreshJournalAndPassportState())
        .catch(() => {});
      syncTripsAndPassportWithCloud(currentUser?.uid)
        .then(({ trips, passport }) => {
          setJournalTrips(trips);
          setPassportCloudState(passport);
        })
        .catch(() => {});
    };

    window.addEventListener('camgo-trips-updated', onTripsEvt);
    window.addEventListener('camgo-passport-updated', onPassportEvt);
    window.addEventListener('online', onOnlineEvt);
    return () => {
      window.removeEventListener('camgo-trips-updated', onTripsEvt);
      window.removeEventListener('camgo-passport-updated', onPassportEvt);
      window.removeEventListener('online', onOnlineEvt);
    };
  }, [currentUser?.uid]);

  const liveExplorerRank = useMemo(
    () => computeExplorerRank(passportCloudState.totalCollected),
    [passportCloudState.totalCollected]
  );
  const isMistyFernActive =
    !isNight && passportCloudState.mossyThemeUnlocked && passportCloudState.mossyThemeEnabled;

  // Local Lingo & Slang Real-Time Firestore Subscription (1 doc: app_settings/local_lingo + camgo_local_lingo_cache)
  const [localLingoTerms, setLocalLingoTerms] = useState<LocalLingoTerm[]>([]);
  const [lingoSearch, setLingoSearch] = useState('');
  const [lingoCategory, setLingoCategory] = useState<'All' | LocalLingoCategory>('All');

  useEffect(() => {
    const unsub = subscribeLocalLingo(
      (terms) => {
        setLocalLingoTerms(terms);
      },
      { fallbackToStarterWhenEmpty: true }
    );
    return () => unsub();
  }, []);

  const filteredLingoTerms = useMemo(() => {
    const q = lingoSearch.trim().toLowerCase();
    return localLingoTerms.filter((item) => {
      if (lingoCategory !== 'All' && item.category !== lingoCategory) return false;
      if (!q) return true;
      const hay =
        `${item.term} ${item.pronunciation} ${item.category} ${item.literalMeaning} ${item.actualMeaning} ${item.example}`.toLowerCase();
      return hay.includes(q);
    });
  }, [localLingoTerms, lingoSearch, lingoCategory]);

  // Itinerary widget form state
  const [dayFilter, setDayFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [newStopName, setNewStopName] = useState('');
  const [newStopZone, setNewStopZone] = useState<HighlandZone>('Tanah Rata');
  const [newStopDay, setNewStopDay] = useState<1 | 2 | 3>(1);
  const [showPresetDropdown, setShowPresetDropdown] = useState(false);

  // Packing widget custom item input
  const [newPackingInput, setNewPackingInput] = useState('');

  // Passport share feedback & filtering
  const [shareToast, setShareToast] = useState('');
  const [passportZoneFilter, setPassportZoneFilter] = useState<'all' | HighlandZone>('all');
  const [passportSearch, setPassportSearch] = useState('');

  // Profile & Address Edit State
  const [editName, setEditName] = useState(currentUser?.displayName || 'Traveler');
  const [editFullName, setEditFullName] = useState(
    currentUser?.fullName || currentUser?.displayName || 'Traveler'
  );
  const [editEmail, setEditEmail] = useState(currentUser?.email || '');
  const [editContact, setEditContact] = useState(currentUser?.contactNumber || '');
  const [editIsLocal, setEditIsLocal] = useState<boolean>(currentUser?.isLocal ?? false);
  const [editStreet, setEditStreet] = useState<string>(
    (currentUser as any)?.street || currentUser?.address || ''
  );
  const [editPostcode, setEditPostcode] = useState<string>(
    (currentUser as any)?.postcode || '39000'
  );
  const [editTown, setEditTown] = useState<Township>(
    (currentUser as any)?.town || 'Tanah Rata'
  );
  const [editDistrict, setEditDistrict] = useState<string>(
    (currentUser as any)?.district || ''
  );
  const [editState, setEditState] = useState<string>((currentUser as any)?.state || 'Perak');
  const [editPhotoUrl, setEditPhotoUrl] = useState(currentUser?.photoURL || '');
  const [profileSuccessMessage, setProfileSuccessMessage] = useState('');
  const [profileErrorMessage, setProfileErrorMessage] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [uploadMeta, setUploadMeta] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (currentUser) {
      if (currentUser.displayName) setEditName(currentUser.displayName);
      if (currentUser.fullName) setEditFullName(currentUser.fullName);
      if (currentUser.email) setEditEmail(currentUser.email);
      if (currentUser.contactNumber) setEditContact(currentUser.contactNumber);
      if (currentUser.photoURL) setEditPhotoUrl(currentUser.photoURL);
      if (currentUser.isLocal !== undefined) setEditIsLocal(currentUser.isLocal);
      if ((currentUser as any).street) setEditStreet((currentUser as any).street);
      if ((currentUser as any).postcode) setEditPostcode((currentUser as any).postcode);
      if ((currentUser as any).town) setEditTown((currentUser as any).town);
      if ((currentUser as any).district) setEditDistrict((currentUser as any).district);
      if ((currentUser as any).state) setEditState((currentUser as any).state);
    }
  }, [currentUser]);

  // Derived Telemetry: Reuse Tanah Rata & Brinchang from existing weatherList
  const highlandWeather = useMemo(() => {
    const tanahRata = weatherList.find((w) => w.township === 'Tanah Rata');
    const brinchang = weatherList.find((w) => w.township === 'Brinchang');
    const primary = tanahRata || brinchang || weatherList[0];
    const temp = primary?.temp ?? 18;
    const rainProb = Math.max(
      tanahRata?.rainfallProbability ?? 0,
      brinchang?.rainfallProbability ?? 0,
      primary?.rainfallProbability ?? 30
    );
    const conditionEn = primary?.condition || 'Cool Highland Mist';
    const conditionBm = primary?.conditionBm || 'Kabus Sejuk Tanah Tinggi';
    const windSpeed = primary?.windSpeed ?? 12;
    const humidity = primary?.humidity ?? 84;
    return {
      township: primary?.township || 'Tanah Rata',
      temp,
      rainProb,
      conditionEn,
      conditionBm,
      windSpeed,
      humidity,
    };
  }, [weatherList]);

  // Derived Network & Corridor Watch Status
  const trafficNetwork = useMemo(
    () =>
      evaluateSpatialTemporalNetwork({
        targetDate: nowDate,
        hazards: camgoHazards,
      }),
    [camgoHazards, nowDate]
  );

  const corridorCardsData = useMemo(() => {
    const activeCorridors = isCustomizing ? draftCorridors : dashState.pinnedCorridors;
    const orderedIds: CorridorId[] = [
      ...activeCorridors,
      ...(['FT59', 'FT185', 'FT102'] as CorridorId[]).filter((c) => !activeCorridors.includes(c)),
    ];

    return orderedIds.map((id) => {
      const isPinned = activeCorridors.includes(id);
      const matchingHazards = camgoHazards.filter((h) => {
        if (!h || h.status === 'cleared' || h.active === false) return false;
        const blob = `${h.corridor || ''} ${h.corridorDetail || ''} ${h.title || ''} ${h.location || ''}`.toUpperCase();
        if (id === 'FT59') return blob.includes('FT59') || blob.includes('TAPAH');
        if (id === 'FT185')
          return blob.includes('FT185') || blob.includes('SIMPANG PULAI') || blob.includes('LOJING');
        return blob.includes('FT102') || blob.includes('SUNGAI KOYAN') || blob.includes('KOYAN');
      });

      const matchingLegacyTraffic = trafficAlerts.find((t) => {
        const loc = (t.location || '').toUpperCase();
        if (id === 'FT59') return loc.includes('TAPAH') || loc.includes('RINGLET');
        if (id === 'FT185') return loc.includes('SIMPANG PULAI') || loc.includes('LOJING');
        return loc.includes('SUNGAI KOYAN') || loc.includes('KOYAN');
      });

      const matchingLegacyHazard = hazards.find((h) => {
        const loc = `${h.location || ''} ${h.title || ''}`.toUpperCase();
        if (id === 'FT59') return loc.includes('TAPAH') || loc.includes('FT59');
        if (id === 'FT185') return loc.includes('SIMPANG PULAI') || loc.includes('LOJING') || loc.includes('FT185');
        return loc.includes('KOYAN') || loc.includes('FT102');
      });

      let status: 'open' | 'diversion' | 'caution' | 'closed' = 'open';
      for (const h of matchingHazards) {
        const cs = h.corridorStatus || h.laneState;
        if (cs === 'closed' || h.type === 'road_closure' || h.type === 'closure') {
          status = 'closed';
          break;
        }
        if (cs === 'diversion') {
          status = 'diversion';
        } else if (status === 'open' && (cs === 'caution' || cs === 'monitored' || cs === 'single_lane' || h.severity === 'moderate' || h.severity === 'high')) {
          status = 'caution';
        }
      }
      if (status === 'open' && matchingLegacyTraffic?.status === 'closed') status = 'closed';
      if (status === 'open' && (matchingLegacyTraffic?.status === 'heavy' || matchingLegacyTraffic?.status === 'congested')) {
        status = 'caution';
      }

      const primaryHazard = matchingHazards[0];
      const summaryEn = primaryHazard
        ? primaryHazard.summaryEn || primaryHazard.description || primaryHazard.titleEn || primaryHazard.title
        : matchingLegacyHazard?.description ||
          matchingLegacyTraffic?.description ||
          'Normal hillside traffic flow; no active roadblocks reported.';
      const summaryBm = primaryHazard
        ? primaryHazard.summaryBm || primaryHazard.descriptionBm || primaryHazard.titleBm || primaryHazard.title
        : matchingLegacyHazard?.descriptionBm ||
          matchingLegacyTraffic?.messageBm ||
          matchingLegacyTraffic?.advisoryBm ||
          matchingLegacyTraffic?.statusBm ||
          'Aliran trafik biasa; tiada sekatan jalan aktif dilaporkan.';

      const feeder = trafficNetwork.feeders.find((f) =>
        id === 'FT59'
          ? f.id === 'tapah_ft59'
          : id === 'FT185'
          ? f.id === 'simpang_pulai_ft185'
          : f.id === 'sungai_koyan_ft102'
      );

      return {
        ...CORRIDOR_META[id],
        isPinned,
        status,
        summaryEn,
        summaryBm,
        sourceName: primaryHazard?.sourceName || primaryHazard?.source || 'CamGo Live',
        climbLagMins: feeder?.climbLagMins || 50,
      };
    });
  }, [camgoHazards, trafficAlerts, hazards, trafficNetwork.feeders, isCustomizing, draftCorridors]);

  // Derived 4-Hour Go-Out & Crowd Meter Forecast (Now, +1h, +2h, +3h MYT)
  const goOutTimeline = useMemo(() => {
    const slots = ([0, 1, 2, 3] as const).map((offset) => {
      const mytSlot = getMalaysiaDatePartsForOffset(nowDate, offset);
      const hr = mytSlot.hour + mytSlot.minute / 60;
      const isFriToSun =
        mytSlot.weekday === 'Fri' || mytSlot.weekday === 'Sat' || mytSlot.weekday === 'Sun';

      // Peak Brinchang-Kea Farm daytime bottleneck: 10:30 AM - 03:30 PM
      const isDayPeak = hr >= 10.5 && hr <= 15.5;
      // Fri-Sun Golden Hills Night Market surge: 04:30 PM - 10:30 PM
      const isNightMarketPeak = isFriToSun && hr >= 16.5 && hr <= 22.5;
      const isShoulder =
        (!isDayPeak && hr >= 9.0 && hr < 10.5) ||
        (!isDayPeak && hr > 15.5 && hr <= 17.5);

      const rainShift =
        offset === 0
          ? 0
          : mytSlot.hour >= 14 && mytSlot.hour <= 18
          ? 12
          : mytSlot.hour >= 19 || mytSlot.hour <= 9
          ? -10
          : 0;
      const slotRain = Math.max(5, Math.min(95, highlandWeather.rainProb + rainShift));
      const slotTemp = Math.round(
        highlandWeather.temp + (mytSlot.hour >= 12 && mytSlot.hour <= 15 ? 1 : mytSlot.hour >= 20 || mytSlot.hour <= 6 ? -2 : 0)
      );

      let tone: 'green' | 'amber' | 'red' = 'green';
      let crowdEn = 'Light Crowd';
      let crowdBm = 'Kurang Sesak';

      if ((isDayPeak && isFriToSun) || (isNightMarketPeak && slotRain >= 55) || slotRain >= 75) {
        tone = 'red';
        crowdEn = isNightMarketPeak
          ? 'Night Market Surge'
          : isDayPeak
          ? 'Kea Farm Gridlock'
          : 'Heavy Rain Risk';
        crowdBm = isNightMarketPeak
          ? 'Sesak Pasar Malam'
          : isDayPeak
          ? 'Sesak Kea Farm'
          : 'Risiko Hujan Lebat';
      } else if (isDayPeak || isNightMarketPeak || isShoulder || slotRain >= 45) {
        tone = 'amber';
        crowdEn = isNightMarketPeak
          ? 'Pasar Malam Busy'
          : isDayPeak
          ? 'Peak Town Traffic'
          : slotRain >= 45
          ? 'Shower Watch'
          : 'Moderate Flow';
        crowdBm = isNightMarketPeak
          ? 'Pasar Malam Sibuk'
          : isDayPeak
          ? 'Trafik Puncak Pekan'
          : slotRain >= 45
          ? 'Waspada Hujan'
          : 'Aliran Sederhana';
      }

      return {
        offset,
        label: offset === 0 ? (isBm ? 'Kini' : 'Now') : `+${offset}h`,
        clock: `${String(mytSlot.hour).padStart(2, '0')}:00`,
        tone,
        crowdEn,
        crowdBm,
        rainProb: slotRain,
        temp: slotTemp,
      };
    });

    const current = slots[0];
    const bestSlot =
      slots.find((s) => s.tone === 'green') || slots.find((s) => s.tone === 'amber') || slots[0];
    return { current, bestSlot, slots };
  }, [nowDate, highlandWeather.rainProb, highlandWeather.temp, isBm]);

  // Bookmarked places
  const bookmarkedPlaces = useMemo(
    () => places.filter((p) => currentUser?.bookmarks?.includes(p.id)),
    [places, currentUser?.bookmarks]
  );

  // Itinerary stats
  const itineraryStats = useMemo(() => {
    const total = dashState.itinerary.length;
    const done = dashState.itinerary.filter((i) => i.completed).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }, [dashState.itinerary]);

  const filteredItinerary = useMemo(() => {
    if (dayFilter === 'all') return dashState.itinerary;
    return dashState.itinerary.filter((item) => item.day === dayFilter);
  }, [dashState.itinerary, dayFilter]);

  // Passport stats
  const passportStats = useMemo(() => {
    const total = dashState.passportStamps.length;
    const collected = dashState.passportStamps.filter((s) => Boolean(s.collectedAt)).length;
    const pct = total > 0 ? Math.round((collected / total) * 100) : 0;
    const rankTitle = getTravelerRankTitle(collected, isBm);
    return { total, collected, pct, rankTitle };
  }, [dashState.passportStamps, isBm]);

  const filteredPassportStamps = useMemo(() => {
    const q = passportSearch.trim().toLowerCase();
    return dashState.passportStamps.filter((stamp) => {
      if (passportZoneFilter !== 'all' && stamp.zone !== passportZoneFilter) return false;
      if (q) {
        const hay = `${stamp.title} ${stamp.zone} ${stamp.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dashState.passportStamps, passportZoneFilter, passportSearch]);

  // Packing checklist items
  const packingDisplayItems = useMemo(() => {
    const tempLow = highlandWeather.temp <= 18;
    const rainLikely = highlandWeather.rainProb >= 40;
    const hikeActive = Boolean(dashState.planningHike);

    const core = PACKING_CORE_ITEMS.filter(
      (item) => item.category !== 'hike' || hikeActive
    ).map((item) => {
      const highlighted =
        (item.key === 'fleece_hoodie' && tempLow) ||
        ((item.key === 'raincoat_umbrella' || item.key === 'dry_bag') && rainLikely) ||
        (item.category === 'hike' && hikeActive);
      const badgeText =
        item.key === 'fleece_hoodie' && tempLow
          ? `${highlandWeather.temp}°C`
          : (item.key === 'raincoat_umbrella' || item.key === 'dry_bag') && rainLikely
          ? `${highlandWeather.rainProb}% Rain`
          : item.category === 'hike' && hikeActive
          ? isBm
            ? 'Mendaki'
            : 'Hike'
          : null;
      return {
        key: item.key,
        label: isBm ? item.labelBm : item.labelEn,
        highlighted,
        badgeText,
        isCustom: false,
      };
    });

    const custom = dashState.customPackingItems.map((label) => ({
      key: `custom:${label}`,
      label,
      highlighted: false,
      badgeText: isBm ? 'Peribadi' : 'Custom',
      isCustom: true,
    }));

    return [...core, ...custom];
  }, [highlandWeather.temp, highlandWeather.rainProb, dashState.planningHike, dashState.customPackingItems, isBm]);

  const packingCheckedCount = useMemo(
    () => packingDisplayItems.filter((item) => Boolean(dashState.packingChecked[item.key])).length,
    [packingDisplayItems, dashState.packingChecked]
  );

  // Customize Mode Handlers
  const moveWidget = (id: DashboardWidgetId, delta: -1 | 1) => {
    setDraftOrder((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const toggleWidgetVisibility = (id: DashboardWidgetId) => {
    setDraftHidden((prev) =>
      prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]
    );
  };

  const toggleDraftCorridor = (corridor: CorridorId) => {
    setDraftCorridors((prev) =>
      prev.includes(corridor) ? prev.filter((c) => c !== corridor) : [...prev, corridor]
    );
  };

  const handleSaveLayout = async () => {
    setIsSavingLayout(true);
    try {
      await saveLayoutNow({
        widgetOrder: draftOrder,
        hiddenWidgets: draftHidden,
        pinnedCorridors: draftCorridors,
      });
      setIsCustomizing(false);
      setLayoutToast(
        isBm ? 'Susun atur papan pemuka disimpan!' : 'Dashboard layout saved!'
      );
      setTimeout(() => setLayoutToast(''), 3000);
    } finally {
      setIsSavingLayout(false);
    }
  };

  const handleResetLayout = async () => {
    setIsSavingLayout(true);
    try {
      await resetDefaultLayout();
      setIsCustomizing(false);
      setLayoutToast(
        isBm ? 'Susun atur dipulihkan ke asal.' : 'Layout reset to default.'
      );
      setTimeout(() => setLayoutToast(''), 3000);
    } finally {
      setIsSavingLayout(false);
    }
  };

  const handleSharePassport = async () => {
    const collectedTitles = dashState.passportStamps
      .filter((s) => s.collectedAt)
      .map((s) => `✓ ${s.title}`);
    const summaryText = [
      `CamGo Highland Explorer Passport`,
      `Rank: ${passportStats.rankTitle} (${passportStats.collected}/${passportStats.total} Stamps)`,
      collectedTitles.length > 0
        ? `Collected:\n${collectedTitles.join('\n')}`
        : 'Ready to explore Cameron Highlands on camgo.my!',
    ].join('\n\n');

    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'CamGo Explorer Passport',
          text: summaryText,
        });
        setShareToast(isBm ? 'Pasport dikongsi!' : 'Passport shared!');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(summaryText);
        setShareToast(isBm ? 'Ringkasan disalin ke papan keratan!' : 'Passport summary copied!');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(summaryText);
        setShareToast(isBm ? 'Ringkasan disalin ke papan keratan!' : 'Passport summary copied!');
      } catch {
        setShareToast(isBm ? 'Tidak dapat berkongsi sekarang' : 'Share unavailable here');
      }
    }
    setTimeout(() => setShareToast(''), 3200);
  };

  // Profile image & save handlers
  const processFile = async (file: File) => {
    setProfileErrorMessage('');
    if (!file.type.startsWith('image/')) {
      setProfileErrorMessage('Please select a valid image file (JPG, PNG, WEBP, GIF).');
      setTimeout(() => setProfileErrorMessage(''), 4000);
      return;
    }
    try {
      const result = await compressAndAdaptAvatar(file, 300, 0.88);
      setEditPhotoUrl(result.dataUrl);
      setUploadMeta(`Auto-fitted • ${result.aspectRatioLabel}`);
      firebaseService.updateUserProfile({ photoURL: result.dataUrl });
      setProfileSuccessMessage('Profile photo uploaded and saved!');
      setTimeout(() => setProfileSuccessMessage(''), 3500);
    } catch {
      setProfileErrorMessage('Could not process image file. Please try another.');
      setTimeout(() => setProfileErrorMessage(''), 4000);
    }
  };

  const handleProfileImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) await processFile(file);
  };

  const handleResetAvatar = () => {
    const defaultAvatar = `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=400&q=80`;
    setEditPhotoUrl(defaultAvatar);
    setUploadMeta('Default avatar loaded • 300×300 px');
    firebaseService.updateUserProfile({ photoURL: defaultAvatar });
    setProfileSuccessMessage('Profile photo reset to default!');
    setTimeout(() => setProfileSuccessMessage(''), 3000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErrorMessage('');
    setIsSavingProfile(true);
    try {
      const combinedAddress = editIsLocal
        ? [editStreet.trim(), editPostcode.trim(), editTown, 'Cameron Highlands, Pahang']
            .filter(Boolean)
            .join(', ')
        : [editDistrict.trim(), editState].filter(Boolean).join(', ');

      firebaseService.updateUserProfile({
        displayName: editName.trim() || 'Traveler',
        fullName: editFullName.trim() || editName.trim() || 'Traveler',
        email: editEmail.trim() || currentUser?.email || '',
        contactNumber: editContact.trim(),
        isLocal: editIsLocal,
        street: editStreet.trim(),
        postcode: editPostcode.trim(),
        town: editTown,
        district: editDistrict.trim(),
        state: editState,
        address: combinedAddress,
        photoURL: editPhotoUrl,
      });

      setProfileSuccessMessage(
        isBm ? 'Tetapan profil berjaya disimpan!' : 'Profile settings saved successfully!'
      );
      setTimeout(() => setProfileSuccessMessage(''), 3800);
    } catch {
      setProfileErrorMessage('Could not save changes. Please try again.');
      setTimeout(() => setProfileErrorMessage(''), 4000);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Theme surface classes (Dark Mode vs Night Mode vs Misty Fern Accent)
  const shellBgClass = isNight
    ? 'bg-[#030508] text-[#f2ece1] night-mode-shell'
    : isMistyFernActive
    ? 'bg-[#041410] text-emerald-50'
    : 'bg-slate-950 text-stone-100';
  const cardSurfaceClass = isNight
    ? 'bg-[#080c12]/90 border-amber-500/20 night-mode-card'
    : isMistyFernActive
    ? 'bg-[#071f19]/88 border-emerald-400/25'
    : 'bg-stone-900/80 border-white/10';
  const innerTileClass = isNight
    ? 'bg-[#05080d] border-amber-500/15'
    : isMistyFernActive
    ? 'bg-[#041612]/90 border-emerald-500/20'
    : 'bg-stone-950/80 border-white/10';
  const mutedTextClass = isNight ? 'text-[#a8a092]' : 'text-stone-400';

  const activeWidgetOrder = isCustomizing ? draftOrder : dashState.widgetOrder;
  const activeHiddenSet = new Set(isCustomizing ? draftHidden : dashState.hiddenWidgets);
  const visibleWidgets = activeWidgetOrder.filter(
    (id) => isCustomizing || !activeHiddenSet.has(id)
  );

  // Render helper for each of the 5 Customizable Dashboard Widgets
  const renderWidgetBody = (widgetId: DashboardWidgetId) => {
    if (widgetId === 'highwayWatch') {
      return (
        <div className="space-y-2.5">
          {corridorCardsData.map((c) => {
            const statusStyle =
              c.status === 'closed'
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                : c.status === 'diversion'
                ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                : c.status === 'caution'
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300';
            const statusLabel =
              c.status === 'closed'
                ? isBm
                  ? 'Ditutup'
                  : 'Closed'
                : c.status === 'diversion'
                ? isBm
                  ? 'Lencongan'
                  : 'Diversion'
                : c.status === 'caution'
                ? isBm
                  ? 'Waspada'
                  : 'Caution'
                : isBm
                ? 'Dibuka'
                : 'Open';

            return (
              <div
                key={c.code}
                className={`rounded-2xl p-3 border transition-colors ${innerTileClass} ${
                  c.isPinned ? 'ring-1 ring-emerald-500/30' : 'opacity-80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {c.isPinned && <Pin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    <span className="text-xs font-extrabold text-white">{c.titleEn}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-extrabold uppercase tracking-wider shrink-0 ${statusStyle}`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <p className={`text-xs leading-relaxed ${mutedTextClass}`}>
                  {isBm ? c.summaryBm : c.summaryEn}
                </p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-stone-500 tabular-nums">
                  <span>{c.sourceName}</span>
                  <span>~{c.climbLagMins}m climb wave</span>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    if (widgetId === 'goOutAdvisor') {
      const toneBadge =
        goOutTimeline.current.tone === 'red'
          ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
          : goOutTimeline.current.tone === 'amber'
          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300';
      const toneTitle =
        goOutTimeline.current.tone === 'red'
          ? isBm
            ? 'Merah · Elak Kawasan Sesak'
            : 'Red · Heavy Crowd / Rain'
          : goOutTimeline.current.tone === 'amber'
          ? isBm
            ? 'Amber · Sederhana Sibuk'
            : 'Amber · Moderate Bottleneck'
          : isBm
          ? 'Hijau · Masa Ideal Keluar'
          : 'Green · Ideal Window to Go';

      return (
        <div className="space-y-3">
          <div className={`rounded-2xl p-3 border ${innerTileClass} flex flex-col sm:flex-row sm:items-center justify-between gap-2`}>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-mono font-extrabold ${toneBadge}`}>
                  {toneTitle}
                </span>
                <span className="text-[11px] font-mono text-stone-400 tabular-nums">
                  {highlandWeather.township} · {highlandWeather.temp}°C · {highlandWeather.rainProb}% rain
                </span>
              </div>
              <p className={`text-xs ${mutedTextClass}`}>
                {goOutTimeline.current.tone === 'green'
                  ? isBm
                    ? 'Laluan Brinchang–Kea Farm lancar sekarang. Sesuai untuk aktiviti luar.'
                    : 'Brinchang–Kea Farm corridor is flowing well now. Great time to head out.'
                  : isBm
                  ? `Waktu paling lancar seterusnya: ${goOutTimeline.bestSlot.clock} (${goOutTimeline.bestSlot.crowdBm}).`
                  : `Best upcoming slot: ${goOutTimeline.bestSlot.clock} (${goOutTimeline.bestSlot.crowdEn}).`}
              </p>
            </div>
          </div>

          {/* 4-Hour Timeline Strip (Now, +1h, +2h, +3h) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {goOutTimeline.slots.map((slot) => {
              const dotClass =
                slot.tone === 'red'
                  ? 'bg-rose-400'
                  : slot.tone === 'amber'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';
              const borderClass =
                slot.tone === 'red'
                  ? 'border-rose-500/35'
                  : slot.tone === 'amber'
                  ? 'border-amber-500/35'
                  : 'border-emerald-500/35';

              return (
                <div
                  key={slot.label}
                  className={`rounded-xl p-2.5 border ${innerTileClass} ${borderClass} space-y-1`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                    <span className="text-white">{slot.label}</span>
                    <span className="flex items-center gap-1 text-stone-400 tabular-nums">
                      <span>{slot.clock}</span>
                      <span className={`w-2 h-2 rounded-full ${dotClass}`} />
                    </span>
                  </div>
                  <div className="text-xs font-bold text-stone-200 leading-tight">
                    {isBm ? slot.crowdBm : slot.crowdEn}
                  </div>
                  <div className="text-[10px] font-mono text-stone-400 tabular-nums">
                    {slot.temp}°C · {slot.rainProb}% {isBm ? 'hujan' : 'rain'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (widgetId === 'itinerary') {
      return (
        <div className="space-y-3">
          {/* Progress & Smart Sort Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(['all', 1, 2, 3] as const).map((d) => (
                <button
                  key={String(d)}
                  type="button"
                  onClick={() => setDayFilter(d)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    dayFilter === d
                      ? 'bg-emerald-600 text-white'
                      : 'bg-stone-800/80 text-stone-300 hover:text-white'
                  }`}
                >
                  {d === 'all' ? (isBm ? 'Semua' : 'All') : `${isBm ? 'Hari' : 'Day'} ${d}`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={smartSortItinerarySouthToNorth}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-600/20 hover:bg-teal-600/35 border border-teal-500/40 text-teal-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Sort Ringlet → Tanah Rata → Brinchang → Kea Farm → Tringkap / Kampung Raja"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>{isBm ? 'Susun Selatan → Utara' : 'Smart Sort South → North'}</span>
            </button>
          </div>

          {/* Completion Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-stone-400 tabular-nums">
              <span>{isBm ? 'Kemajuan Hentian' : 'Stop Progress'}</span>
              <span className="text-emerald-300 font-bold">
                {itineraryStats.done}/{itineraryStats.total} ({itineraryStats.pct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-stone-950 overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${itineraryStats.pct}%` }}
              />
            </div>
          </div>

          {/* Checklist Items */}
          <div className="space-y-2 pr-0.5">
            {filteredItinerary.length === 0 ? (
              <div className={`rounded-xl p-4 text-center text-xs border ${innerTileClass} ${mutedTextClass}`}>
                {isBm ? 'Tiada hentian dalam penapis ini. Tambah di bawah.' : 'No stops in this filter yet. Add one below.'}
              </div>
            ) : (
              filteredItinerary.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl px-3 py-2 border ${innerTileClass} flex items-center justify-between gap-2`}
                >
                  <button
                    type="button"
                    onClick={() => toggleItineraryStop(item.id)}
                    className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        item.completed
                          ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                          : 'border-white/25 bg-stone-900'
                      }`}
                    >
                      {item.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-bold leading-snug ${
                          item.completed ? 'line-through text-stone-500' : 'text-stone-100'
                        }`}
                      >
                        {item.name}
                      </p>
                      <span className="text-[10px] font-mono text-emerald-400">
                        {isBm ? 'Hari' : 'Day'} {item.day} · {item.zone}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItineraryStop(item.id)}
                    aria-label="Remove stop"
                    className="p-2 rounded-lg text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Add Preset or Custom Stop */}
          <div className={`rounded-2xl p-3 border ${innerTileClass} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-stone-300">
                {isBm ? 'Tambah Hentian Baru' : 'Add Stop'}
              </span>
              <button
                type="button"
                onClick={() => setShowPresetDropdown((v) => !v)}
                className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
              >
                {showPresetDropdown
                  ? isBm
                    ? 'Tutup Senarai Cadangan'
                    : 'Hide Presets'
                  : isBm
                  ? '+ Pilih Cadangan Popular'
                  : '+ Quick Presets'}
              </button>
            </div>

            {showPresetDropdown && (
              <div className="flex flex-wrap gap-1.5 pt-1 pb-1">
                {PRESET_ITINERARY_STOPS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      addItineraryStop(preset.name, preset.zone, newStopDay);
                      setShowPresetDropdown(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-emerald-600/30 border border-white/10 hover:border-emerald-500/40 text-[11px] text-stone-200 cursor-pointer transition-colors"
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newStopName.trim()) return;
                addItineraryStop(newStopName, newStopZone, newStopDay);
                setNewStopName('');
              }}
              className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto_auto] gap-2"
            >
              <input
                type="text"
                value={newStopName}
                onChange={(e) => setNewStopName(e.target.value)}
                placeholder={isBm ? 'Nama tempat atau kafe...' : 'Custom stop name...'}
                className="px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-emerald-500"
              />
              <select
                value={newStopZone}
                onChange={(e) => setNewStopZone(e.target.value as HighlandZone)}
                className="px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-200 outline-none"
              >
                {HIGHLAND_ZONE_SOUTH_TO_NORTH.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
              <select
                value={newStopDay}
                onChange={(e) => setNewStopDay(Number(e.target.value) as 1 | 2 | 3)}
                className="px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-200 outline-none"
              >
                <option value={1}>Day 1</option>
                <option value={2}>Day 2</option>
                <option value={3}>Day 3</option>
              </select>
              <button
                type="submit"
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isBm ? 'Tambah' : 'Add'}</span>
              </button>
            </form>
          </div>
        </div>
      );
    }

    if (widgetId === 'passport') {
      return (
        <div className="space-y-3">
          <div className={`rounded-2xl p-3.5 border ${innerTileClass} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <Award className="w-4 h-4 shrink-0" />
                  <span>{passportStats.rankTitle}</span>
                </div>
                <p className="text-[11px] font-mono text-stone-400 tabular-nums mt-0.5">
                  {passportStats.collected} / {passportStats.total}{' '}
                  {isBm ? 'Tarikan Pelancong Dikumpul' : 'Highland Attractions Stamped'} ({passportStats.pct}%)
                </p>
              </div>
              <button
                type="button"
                onClick={handleSharePassport}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isBm ? 'Kongsi Pasport' : 'Share Passport'}</span>
              </button>
            </div>
            <div className="h-2 rounded-full bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-500 via-emerald-400 to-teal-400 transition-all duration-500"
                style={{ width: `${passportStats.pct}%` }}
              />
            </div>
          </div>

          {/* Search & Zone Filter for All Cameron Highlands Attractions */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={passportSearch}
                onChange={(e) => setPassportSearch(e.target.value)}
                placeholder={isBm ? 'Cari tarikan (cth: Mossy Forest, BOH, Flora)...' : 'Search attractions (e.g. Mossy Forest, BOH, Flora)...'}
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-stone-900/90 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-amber-400/50"
              />
              {passportSearch && (
                <button
                  type="button"
                  onClick={() => setPassportSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
              <button
                type="button"
                onClick={() => setPassportZoneFilter('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer transition-colors ${
                  passportZoneFilter === 'all'
                    ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                    : 'bg-stone-900/70 border-white/10 text-stone-400 hover:text-white'
                }`}
              >
                {isBm ? `Semua (${dashState.passportStamps.length})` : `All (${dashState.passportStamps.length})`}
              </button>
              {HIGHLAND_ZONE_SOUTH_TO_NORTH.map((zone) => {
                const zoneItems = dashState.passportStamps.filter((s) => s.zone === zone);
                const zoneDone = zoneItems.filter((s) => Boolean(s.collectedAt)).length;
                const active = passportZoneFilter === zone;
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => setPassportZoneFilter(zone)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border cursor-pointer transition-colors ${
                      active
                        ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                        : 'bg-stone-900/70 border-white/10 text-stone-400 hover:text-white'
                    }`}
                  >
                    {zone === 'Tringkap / Kampung Raja' ? 'Tringkap / Kg Raja' : zone}{' '}
                    <span className="font-mono opacity-80">
                      {zoneDone}/{zoneItems.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {shareToast && (
            <div className="text-xs font-bold text-emerald-300 bg-emerald-950/70 border border-emerald-500/40 px-3 py-2 rounded-xl">
              {shareToast}
            </div>
          )}

          {filteredPassportStamps.length === 0 ? (
            <div className={`rounded-2xl p-5 border text-center text-xs text-stone-400 ${innerTileClass}`}>
              {isBm ? 'Tiada tarikan sepadan dengan carian anda.' : 'No attractions matched your search filter.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {filteredPassportStamps.map((stamp) => {
                const stamped = Boolean(stamp.collectedAt);
                return (
                  <button
                    key={stamp.id}
                    type="button"
                    onClick={() => togglePassportStamp(stamp.id)}
                    className={`rounded-2xl p-2.5 border text-left transition-all cursor-pointer flex flex-col justify-between min-h-[86px] ${
                      stamped
                        ? 'bg-gradient-to-br from-emerald-950/80 to-teal-950/60 border-emerald-400/60 shadow-md shadow-emerald-950/40'
                        : `${innerTileClass} opacity-80 hover:opacity-100`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[9px] font-mono uppercase tracking-wider text-stone-400 truncate">
                        {stamp.category}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          stamped
                            ? 'bg-emerald-500 border-emerald-300 text-stone-950'
                            : 'border-white/20 text-stone-500'
                        }`}
                      >
                        {stamped ? <Check className="w-3 h-3 stroke-[3]" /> : <Mountain className="w-2.5 h-2.5" />}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <div className="text-xs font-extrabold text-white leading-tight">
                        {stamp.title}
                      </div>
                      <div className="text-[10px] text-emerald-300/90 mt-0.5 truncate">
                        {stamp.zone}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // widgetId === 'packing'
    return (
      <div className="space-y-3">
        {/* Live Weather Triggers & Hike Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
            <span
              className={`px-2 py-0.5 rounded-md border ${
                highlandWeather.temp <= 18
                  ? 'bg-sky-500/20 border-sky-400/40 text-sky-200 font-bold'
                  : 'bg-stone-800 border-white/10 text-stone-300'
              }`}
            >
              <Thermometer className="w-3 h-3 inline mr-1" />
              {highlandWeather.temp}°C
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border ${
                highlandWeather.rainProb >= 40
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200 font-bold'
                  : 'bg-stone-800 border-white/10 text-stone-300'
              }`}
            >
              <CloudRain className="w-3 h-3 inline mr-1" />
              {highlandWeather.rainProb}% {isBm ? 'Hujan' : 'Rain'}
            </span>
            <span className="text-stone-400">
              {packingCheckedCount}/{packingDisplayItems.length}
            </span>
          </div>

          <button
            type="button"
            onClick={togglePlanningHike}
            className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              dashState.planningHike
                ? 'bg-emerald-600 border-emerald-400 text-white'
                : 'bg-stone-800/80 border-white/10 text-stone-300 hover:text-white'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>{isBm ? 'Rancang Mendaki' : 'Planning a Hike'}</span>
          </button>
        </div>

        {/* Checklist Items */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {packingDisplayItems.map((item) => {
            const checked = Boolean(dashState.packingChecked[item.key]);
            return (
              <div
                key={item.key}
                className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 ${
                  item.highlighted && !checked
                    ? 'bg-amber-950/30 border-amber-500/40'
                    : innerTileClass
                }`}
              >
                <button
                  type="button"
                  onClick={() => togglePackingItem(item.key)}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                        : 'border-white/25 bg-stone-900'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                  <span
                    className={`text-xs font-semibold leading-snug ${
                      checked ? 'line-through text-stone-500' : 'text-stone-100'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {item.badgeText && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-mono font-bold">
                      {item.badgeText}
                    </span>
                  )}
                  {item.isCustom && (
                    <button
                      type="button"
                      onClick={() => removeCustomPackingItem(item.label)}
                      aria-label="Remove item"
                      className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {dashState.planningHike && onOpenTrailEngine && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTrailEngine();
            }}
            className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{isBm ? 'Buka Pasport Laluan Mendaki Luar Talian' : 'Open Offline Trail Safety Passport'}</span>
          </button>
        )}

        {/* Custom Packing Item Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newPackingInput.trim()) return;
            addCustomPackingItem(newPackingInput);
            setNewPackingInput('');
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={newPackingInput}
            onChange={(e) => setNewPackingInput(e.target.value)}
            placeholder={isBm ? 'Tambah barang peribadi...' : 'Add custom item (e.g., camera tripod)...'}
            className="flex-1 px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 border border-white/10 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isBm ? 'Tambah' : 'Add'}</span>
          </button>
        </form>
      </div>
    );
  };

  const renderWidgetIcon = (widgetId: DashboardWidgetId) => {
    if (widgetId === 'highwayWatch') return <Route className="w-5 h-5 text-emerald-400" />;
    if (widgetId === 'goOutAdvisor') return <Clock className="w-5 h-5 text-amber-400" />;
    if (widgetId === 'itinerary') return <Calendar className="w-5 h-5 text-teal-400" />;
    if (widgetId === 'passport') return <Award className="w-5 h-5 text-amber-300" />;
    return <Backpack className="w-5 h-5 text-sky-400" />;
  };

  const getWidgetCapsuleBadge = (widgetId: DashboardWidgetId): { label: string; badgeClass: string } => {
    if (widgetId === 'highwayWatch') {
      const pinned = corridorCardsData.filter((c) => c.isPinned);
      const list = pinned.length > 0 ? pinned : corridorCardsData;
      const closedCount = list.filter((c) => c.status === 'closed').length;
      const watchCount = list.filter((c) => c.status === 'diversion' || c.status === 'caution').length;
      if (closedCount > 0) {
        return {
          label: isBm ? `${closedCount} Laluan Ditutup` : `${closedCount} Closed Alert`,
          badgeClass: 'bg-rose-500/20 border-rose-500/40 text-rose-300',
        };
      }
      if (watchCount > 0) {
        const primary = list.find((c) => c.status === 'diversion' || c.status === 'caution') || list[0];
        return {
          label:
            primary.status === 'diversion'
              ? isBm
                ? `${primary.code} Lencongan · ${watchCount} Amaran`
                : `${primary.code} Diversion · ${watchCount} Watch`
              : isBm
              ? `${primary.code} Waspada · ${watchCount} Dipantau`
              : `${primary.code} Caution · ${watchCount} Active`,
          badgeClass: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
        };
      }
      return {
        label: isBm ? `${list.length} Koridor Dibuka` : `${list.length} Pinned Open`,
        badgeClass: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
      };
    }

    if (widgetId === 'goOutAdvisor') {
      const tone = goOutTimeline.current.tone;
      if (tone === 'red') {
        return {
          label: isBm
            ? `Merah · Sesak (${highlandWeather.temp}°C)`
            : `Red · Heavy Crowd (${highlandWeather.temp}°C)`,
          badgeClass: 'bg-rose-500/20 border-rose-500/40 text-rose-300',
        };
      }
      if (tone === 'amber') {
        return {
          label: isBm
            ? `Amber · Sibuk (${highlandWeather.temp}°C)`
            : `Amber · Moderate (${highlandWeather.temp}°C)`,
          badgeClass: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
        };
      }
      return {
        label: isBm
          ? `Hijau · Masa Ideal (${highlandWeather.temp}°C)`
          : `Green · Ideal Now (${highlandWeather.temp}°C)`,
        badgeClass: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
      };
    }

    if (widgetId === 'itinerary') {
      return {
        label: isBm
          ? `${itineraryStats.done}/${itineraryStats.total} Hentian (${itineraryStats.pct}%)`
          : `${itineraryStats.done}/${itineraryStats.total} Stops (${itineraryStats.pct}%)`,
        badgeClass: 'bg-teal-500/20 border-teal-500/40 text-teal-200',
      };
    }

    if (widgetId === 'passport') {
      return {
        label: isBm
          ? `${passportStats.collected}/${passportStats.total} Cop · ${passportStats.rankTitle}`
          : `${passportStats.collected}/${passportStats.total} Stamps · ${passportStats.rankTitle}`,
        badgeClass: 'bg-amber-500/20 border-amber-500/40 text-amber-200',
      };
    }

    // packing
    const rainAlert = highlandWeather.rainProb >= 40;
    return {
      label: isBm
        ? `${packingCheckedCount}/${packingDisplayItems.length} Siap · ${highlandWeather.temp}°C · ${highlandWeather.rainProb}% hujan`
        : `${packingCheckedCount}/${packingDisplayItems.length} Packed · ${highlandWeather.temp}°C · ${highlandWeather.rainProb}% rain`,
      badgeClass: rainAlert
        ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
        : 'bg-sky-500/20 border-sky-500/40 text-sky-200',
    };
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden no-mobile-clamp ${surfaceAnimClass} ${shellBgClass}`}
    >
      <FullPageModalBackdrop modalId="dashboard" />
      <div
        className={`relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y ${
          isNight ? 'bg-black/35' : ''
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
      <div
        ref={dashboardContainerRef}
        className="min-h-full w-full flex flex-col items-center justify-start p-3 sm:p-6 pb-20"
      >
        <div className="w-full max-w-6xl space-y-4 sm:space-y-5 pb-10 relative shrink-0">
          {/* Unified Header (Desktop & Mobile) with Dark / Night Mode Toggle */}
          <header
            className={`no-mobile-clamp flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl sm:rounded-3xl glass-panel border ${
              isNight ? 'border-amber-500/25' : 'border-emerald-500/30'
            }`}
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="flex items-baseline font-black tracking-tight leading-none shrink-0">
                <span className="text-xl sm:text-2xl font-heading font-extrabold text-white">
                  Cam
                </span>
                <span className="text-xl sm:text-2xl font-heading font-extrabold text-emerald-400">
                  Go
                </span>
              </div>
              <div className="h-5 w-px bg-white/15 shrink-0" />
              <div className="min-w-0">
                <h2 className="no-mobile-clamp font-heading font-extrabold text-white text-sm sm:text-base leading-tight">
                  {isBm ? 'Hab Penjelajah & Profil' : 'Traveler Profile & Highland Hub'}
                </h2>
                <p className={`text-[11px] leading-tight ${mutedTextClass}`}>
                  {isNight
                    ? isBm
                      ? 'Mod Malam (Silau Rendah)'
                      : 'Night Mode (Low-Glare)'
                    : isBm
                    ? 'Mod Gelap (Standard)'
                    : 'Dark Mode (Obsidian Glass)'}
                </p>
              </div>
            </div>

            {/* Right Controls: Dark / Night Mode Switch + Sign Out + Close */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Dark Mode vs Night Mode Segmented Toggle */}
              <div
                role="group"
                aria-label={isBm ? 'Tukar Mod Gelap / Malam' : 'Switch Dark or Night Mode'}
                className="flex items-center p-1 rounded-xl bg-stone-950/90 border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => setThemeMode('dark')}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    themeMode === 'dark'
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{isBm ? 'Gelap' : 'Dark'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setThemeMode('night')}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    themeMode === 'night'
                      ? 'bg-amber-600 text-white shadow'
                      : 'text-stone-400 hover:text-amber-200'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{isBm ? 'Malam' : 'Night'}</span>
                </button>
              </div>

              {currentUser && (
                <button
                  type="button"
                  onClick={() => {
                    firebaseService.signOut();
                    onClose();
                  }}
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-rose-950/60 text-stone-300 hover:text-rose-300 border border-white/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span className="hidden sm:inline">{isBm ? 'Keluar' : 'Sign Out'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Dashboard"
                className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white border border-white/10 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* Lively Traveler Hero Card + Live Telemetry Pills */}
          <div
            className={`no-mobile-clamp rounded-3xl p-4 sm:p-5 border shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              isNight
                ? 'bg-gradient-to-br from-[#0a0f18] via-[#070a10] to-[#120d06] border-amber-500/25'
                : 'bg-gradient-to-br from-emerald-950/45 via-stone-900/95 to-stone-900 border-emerald-500/25'
            }`}
          >
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border-2 border-emerald-400 shadow-lg shrink-0 aspect-square bg-emerald-950/80 flex items-center justify-center">
                {safeSrc(currentUser?.photoURL) ? (
                  <img
                    src={safeSrc(currentUser?.photoURL)}
                    alt={currentUser?.displayName || 'Traveler'}
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <span className="text-xl font-black text-emerald-300 uppercase">
                    {currentUser?.displayName ? currentUser.displayName.charAt(0) : 'C'}
                  </span>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="no-mobile-clamp text-base sm:text-xl font-heading font-extrabold text-white leading-tight">
                    {currentUser?.displayName || (isBm ? 'Tetamu CamGo' : 'CamGo Guest')}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-mono font-extrabold">
                    {isBm ? liveExplorerRank.titleBm : liveExplorerRank.titleEn}
                  </span>
                  {currentUser?.role === 'admin' && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-mono font-bold">
                      ADMIN
                    </span>
                  )}
                </div>

                <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${mutedTextClass}`}>
                  <span className="font-mono">{currentUser?.email || 'guest@camgo.my'}</span>
                  {isGuest ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth && onOpenAuth()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-800/90 hover:bg-emerald-600/30 border border-white/10 text-emerald-300 text-[11px] font-semibold cursor-pointer transition-colors"
                    >
                      <LogIn className="w-3 h-3" />
                      <span>
                        {isBm
                          ? 'Log masuk untuk segerak merentas peranti'
                          : 'Sign in to sync across devices'}
                      </span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono text-emerald-300">
                      {syncStatus === 'syncing'
                        ? isBm
                          ? 'Menyegerak...'
                          : 'Syncing...'
                        : syncStatus === 'offline_queued'
                        ? isBm
                          ? 'Simpanan luar talian aktif'
                          : 'Offline local cache active'
                        : isBm
                        ? 'Disegerak ke awan'
                        : 'Cloud synced'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Live Highland Stat Pills */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 shrink-0">
              <div className={`rounded-2xl px-3 py-2 border ${innerTileClass} text-center`}>
                <div className="text-[10px] font-mono uppercase text-stone-400">
                  {highlandWeather.township}
                </div>
                <div className="text-sm sm:text-base font-heading font-extrabold text-sky-300 tabular-nums">
                  {highlandWeather.temp}°C
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('passport')}
                className={`rounded-2xl px-3 py-2 border ${innerTileClass} text-center cursor-pointer hover:border-amber-400/50 transition-colors`}
              >
                <div className="text-[10px] font-mono uppercase text-stone-400">
                  {isBm ? 'Cop' : 'Stamps'}
                </div>
                <div className="text-sm sm:text-base font-heading font-extrabold text-amber-300 tabular-nums">
                  {passportCloudState.totalCollected}/{PASSPORT_STAMP_CATALOG.length}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('trip-journal')}
                className={`rounded-2xl px-3 py-2 border ${innerTileClass} text-center cursor-pointer hover:border-emerald-400/50 transition-colors`}
              >
                <div className="text-[10px] font-mono uppercase text-stone-400">
                  {isBm ? 'Trip' : 'Trips'}
                </div>
                <div className="text-sm sm:text-base font-heading font-extrabold text-emerald-300 tabular-nums">
                  {journalTrips.length}
                </div>
              </button>
            </div>
          </div>

          <SyncStatusIndicator className="w-full" />

          {/* Unified Navigation Tabs (Edit Profile & Photo first, immediately preceding My Highland Hub) */}
          <nav
            aria-label={isBm ? 'Bahagian Papan Pemuka' : 'Dashboard Sections'}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
          >
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`order-1 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'profile'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : `${cardSurfaceClass} text-stone-300 hover:text-white`
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Profil & Foto' : 'Edit Profile & Photo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`order-2 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'dashboard'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : `${cardSurfaceClass} text-stone-300 hover:text-white`
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Hab Saya' : 'My Highland Hub'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('trip-journal')}
              className={`order-3 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'trip-journal'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : `${cardSurfaceClass} text-emerald-200 hover:text-white`
              }`}
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>
                {isBm ? 'Jurnal Trip' : 'Trip Journal'} ({journalTrips.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className={`order-4 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'expenses'
                  ? 'bg-amber-600 text-white border-amber-500 shadow'
                  : `${cardSurfaceClass} text-amber-200 hover:text-white`
              }`}
            >
              <Receipt className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Perbelanjaan & OCR' : 'Expense Predictor'}</span>
              {pendingOcrQueue.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 text-[10px] font-mono font-extrabold">
                  {pendingOcrQueue.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('passport')}
              className={`order-5 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'passport'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : `${cardSurfaceClass} text-amber-200 hover:text-white`
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>
                {isBm ? 'Pasport & Pangkat' : 'Passport & Ranks'} ({passportCloudState.totalCollected})
              </span>
            </button>

            {!isLocalUser ? (
              <button
                type="button"
                onClick={() => setActiveTab('bookmarks')}
                className={`order-6 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  activeTab === 'bookmarks'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                    : `${cardSurfaceClass} text-stone-300 hover:text-white`
                }`}
              >
                <Bookmark className="w-4 h-4 shrink-0" />
                <span>
                  {isBm ? 'Simpanan' : 'Saved Places'} ({bookmarkedPlaces.length})
                </span>
              </button>
            ) : (
              <div
                className="order-6 min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-950/60 text-stone-500 border border-white/5 text-xs font-bold flex items-center gap-1.5 opacity-60 whitespace-nowrap shrink-0 cursor-not-allowed"
                title="Visitor mode only"
              >
                <Lock className="w-3.5 h-3.5 text-amber-500" />
                <span>{isBm ? 'Simpanan' : 'Saved Places'}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('emergency-card')}
              className={`order-7 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'emergency-card'
                  ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white border-red-500 shadow'
                  : `${cardSurfaceClass} text-rose-300 hover:text-white`
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Kad Kecemasan (ICE)' : 'Emergency Card (ICE)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('local-lingo')}
              className={`order-8 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                activeTab === 'local-lingo'
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow'
                  : `${cardSurfaceClass} text-amber-200 hover:text-white`
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>{isBm ? 'Kamus Loghat & Slanga' : 'Local Lingo & Slang'}</span>
            </button>

            {isLocalUser && (
              <button
                type="button"
                onClick={() => setActiveTab('online-payment')}
                className={`order-9 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  activeTab === 'online-payment'
                    ? 'bg-cyan-600 text-white border-cyan-500 shadow'
                    : `${cardSurfaceClass} text-cyan-300 hover:text-white`
                }`}
              >
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>{isBm ? 'Portal Bayaran' : 'Payment Portals'}</span>
              </button>
            )}
          </nav>

          {/* TAB 1: EDIT PROFILE & PHOTO (Renders first, immediately preceding My Highland Hub) */}
          {activeTab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className={`rounded-3xl p-4 sm:p-6 border space-y-5 shadow-xl ${cardSurfaceClass}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h4 className="no-mobile-clamp text-base font-heading font-extrabold text-white flex items-center gap-2">
                    <User className="w-4 h-4 text-emerald-400" />
                    <span>{isBm ? 'Profil & Tetapan Paparan' : 'Profile Photo, Address & Theme'}</span>
                  </h4>
                  <p className={`text-xs mt-0.5 ${mutedTextClass}`}>
                    {isBm
                      ? 'Kemas kini foto profil, jenis pengguna serta pilihan Mod Gelap atau Mod Malam.'
                      : 'Manage avatar, visitor/local address details, and Dark vs Night display mode.'}
                  </p>
                </div>
              </div>

              {/* Theme Mode Selection Inside Profile */}
              <div className={`rounded-2xl p-4 border ${innerTileClass} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                <div>
                  <div className="text-xs font-bold text-white">
                    {isBm ? 'Tema Paparan CamGo' : 'Display Appearance'}
                  </div>
                  <div className={`text-[11px] ${mutedTextClass}`}>
                    {isBm
                      ? 'Mod Gelap standard atau Mod Malam mesra mata untuk pemanduan malam.'
                      : 'Switch between crisp Dark Mode and ultra-low-glare Night Mode for mountain night driving.'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setThemeMode('dark')}
                    className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      themeMode === 'dark'
                        ? 'bg-emerald-600 border-emerald-400 text-white'
                        : 'bg-stone-900 border-white/10 text-stone-300'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>{isBm ? 'Mod Gelap' : 'Dark Mode'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemeMode('night')}
                    className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      themeMode === 'night'
                        ? 'bg-amber-600 border-amber-400 text-white'
                        : 'bg-stone-900 border-white/10 text-stone-300'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>{isBm ? 'Mod Malam' : 'Night Mode'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Avatar Upload */}
                <div className={`flex flex-col items-center justify-start space-y-4 p-4 rounded-2xl border ${innerTileClass}`}>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) await processFile(file);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative w-32 h-32 rounded-full overflow-hidden border-2 flex items-center justify-center cursor-pointer transition-all ${
                      isDragging
                        ? 'border-emerald-400 ring-4 ring-emerald-500/30 scale-105'
                        : 'border-emerald-500/60 hover:border-emerald-400'
                    }`}
                  >
                    {safeSrc(editPhotoUrl) ? (
                      <img
                        src={safeSrc(editPhotoUrl)}
                        alt="Avatar Preview"
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <User className="w-12 h-12 text-stone-500" />
                    )}
                    <div className="absolute inset-0 bg-black/55 opacity-0 hover:opacity-100 flex flex-col items-center justify-center transition-opacity text-white text-[11px] font-bold gap-1">
                      <Upload className="w-4 h-4 text-emerald-400" />
                      <span>Upload</span>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleProfileImageUpload}
                    className="hidden"
                  />
                  <div className="flex flex-col w-full gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{isBm ? 'Pilih Foto' : 'Choose Photo'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetAvatar}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Pulih Foto Asal' : 'Reset Default'}</span>
                    </button>
                  </div>
                  {uploadMeta && (
                    <span className="text-[10px] font-mono text-emerald-300 text-center">
                      {uploadMeta}
                    </span>
                  )}
                </div>

                {/* Account Form Fields */}
                <div className="md:col-span-2 space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-stone-300 font-bold block mb-1">Display Name</label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-stone-300 font-bold block mb-1">Full Name</label>
                      <input
                        type="text"
                        value={editFullName}
                        onChange={(e) => setEditFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-stone-300 font-bold block mb-1">Email</label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-stone-300 font-bold block mb-1">Contact Number</label>
                      <input
                        type="tel"
                        value={editContact}
                        onChange={(e) => setEditContact(e.target.value)}
                        placeholder="e.g. 012-345 6789"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Visitor vs Local Resident Toggle */}
                  <div className={`rounded-2xl p-3.5 border ${innerTileClass} flex items-center justify-between gap-3`}>
                    <div>
                      <div className="font-bold text-white">
                        {isBm ? 'Status Pengguna' : 'Account Residence Mode'}
                      </div>
                      <div className={`text-[11px] ${mutedTextClass}`}>
                        {editIsLocal
                          ? 'Local Resident (Cameron Highlands)'
                          : 'Visitor / Highland Traveler'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditIsLocal((v) => !v)}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        editIsLocal
                          ? 'bg-cyan-600 border-cyan-400 text-white'
                          : 'bg-emerald-600 border-emerald-400 text-white'
                      }`}
                    >
                      {editIsLocal ? 'Local Resident' : 'Visitor Mode'}
                    </button>
                  </div>

                  {editIsLocal ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={editStreet}
                        onChange={(e) => setEditStreet(e.target.value)}
                        placeholder="Street Address"
                        className="sm:col-span-2 px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none"
                      />
                      <select
                        value={editTown}
                        onChange={(e) => setEditTown(e.target.value as Township)}
                        className="px-3 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none"
                      >
                        {(['Tanah Rata', 'Brinchang', 'Ringlet', 'Kea Farm', 'Tringkap', 'Kampung Raja', 'Habu', 'Bertam Valley', 'Kuala Terla', 'Blue Valley'] as Township[]).map(
                          (t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editDistrict}
                        onChange={(e) => setEditDistrict(e.target.value)}
                        placeholder="Home District (e.g. Petaling, Ipoh)"
                        className="px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none"
                      />
                      <input
                        type="text"
                        value={editState}
                        onChange={(e) => setEditState(e.target.value)}
                        placeholder="Home State (e.g. Selangor, Perak)"
                        className="px-3.5 py-2.5 rounded-xl bg-stone-800/90 border border-white/10 text-white outline-none"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="min-h-[44px] px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-lg"
                    >
                      {isSavingProfile ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{isBm ? 'Simpan Profil' : 'Save Profile Changes'}</span>
                    </button>

                    {profileSuccessMessage && (
                      <div className="flex items-center gap-1.5 text-emerald-300 text-xs font-bold">
                        <CheckCircle className="w-4 h-4" />
                        <span>{profileSuccessMessage}</span>
                      </div>
                    )}
                    {profileErrorMessage && (
                      <div className="flex items-center gap-1.5 text-rose-300 text-xs font-bold">
                        <AlertCircle className="w-4 h-4" />
                        <span>{profileErrorMessage}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: HIGHLAND HUB (5-WIDGET CUSTOMIZABLE SPARK-SAFE DASHBOARD) */}
          {activeTab === 'dashboard' && (
            <div className="space-y-4">
              {/* Customize Header Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white">
                    {isBm ? 'Widget Pintar Cameron Highlands' : 'Customizable Highland Hub'}
                  </h3>
                  <p className={`text-xs ${mutedTextClass}`}>
                    {isBm
                      ? 'Susun semula kad, semat lebuh raya & pantau cuaca luar talian.'
                      : 'Reorder widgets, pin highways & track highland plans offline.'}
                  </p>
                </div>

                {!isCustomizing ? (
                  <button
                    type="button"
                    onClick={() => setIsCustomizing(true)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${cardSurfaceClass} text-emerald-300 hover:border-emerald-400/50`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>{isBm ? 'Ubah Suai' : 'Customize'}</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isSavingLayout}
                      onClick={handleSaveLayout}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg"
                    >
                      {isSavingLayout ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{isBm ? 'Simpan Susun Atur' : 'Save Layout'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSavingLayout}
                      onClick={handleResetLayout}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Pulih Asal' : 'Reset Default'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCustomizing(false)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-300 text-xs font-bold cursor-pointer"
                    >
                      {isBm ? 'Batal' : 'Cancel'}
                    </button>
                  </div>
                )}
              </div>

              {layoutToast && (
                <div className="rounded-xl bg-emerald-950/80 border border-emerald-500/40 px-3.5 py-2 text-xs font-bold text-emerald-300 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>{layoutToast}</span>
                </div>
              )}

              {/* Customize Mode: Pinned Corridor Chips */}
              {isCustomizing && (
                <div className={`rounded-2xl p-4 border ${cardSurfaceClass} space-y-2.5`}>
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Pin className="w-4 h-4 text-emerald-400" />
                    <span>
                      {isBm
                        ? 'Semat Koridor Lebuh Raya Utama'
                        : 'Pinned Corridor Chips (Highway Watch)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['FT59', 'FT185', 'FT102'] as CorridorId[]).map((cid) => {
                      const active = draftCorridors.includes(cid);
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => toggleDraftCorridor(cid)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                              : 'bg-stone-950/70 border-white/10 text-stone-400 hover:text-white'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                          <span>{CORRIDOR_META[cid].routeLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Compact Glassmorphism Capsules Grid */}
              <div className="no-mobile-clamp grid grid-cols-1 md:grid-cols-2 gap-3">
                {visibleWidgets.map((widgetId, idx) => {
                  const isHidden = activeHiddenSet.has(widgetId);
                  const meta = WIDGET_META[widgetId];
                  const capsuleBadge = getWidgetCapsuleBadge(widgetId);

                  if (isCustomizing) {
                    return (
                      <div
                        key={widgetId}
                        className={`no-mobile-clamp rounded-2xl px-4 py-3.5 border shadow-lg transition-all flex items-center justify-between gap-3 ${cardSurfaceClass} ${
                          isHidden ? 'opacity-50 ring-1 ring-amber-500/30' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-stone-950/90 border border-white/10 flex items-center justify-center shrink-0">
                            {renderWidgetIcon(widgetId)}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="no-mobile-clamp text-sm font-heading font-extrabold text-white leading-tight">
                                {isBm ? meta.titleBm : meta.titleEn}
                              </h4>
                              {isHidden && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono font-bold">
                                  {isBm ? 'Disembunyi' : 'Hidden'}
                                </span>
                              )}
                            </div>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-mono font-bold truncate max-w-full ${capsuleBadge.badgeClass}`}
                            >
                              {capsuleBadge.label}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveWidget(widgetId, -1)}
                            aria-label="Move widget up"
                            className="min-h-[42px] min-w-[42px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-35 text-stone-200 flex items-center justify-center cursor-pointer border border-white/10"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === visibleWidgets.length - 1}
                            onClick={() => moveWidget(widgetId, 1)}
                            aria-label="Move widget down"
                            className="min-h-[42px] min-w-[42px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-35 text-stone-200 flex items-center justify-center cursor-pointer border border-white/10"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleWidgetVisibility(widgetId)}
                            aria-label={isHidden ? 'Show widget' : 'Hide widget'}
                            className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                              isHidden
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                                : 'bg-stone-800 hover:bg-stone-700 border-white/10 text-stone-200'
                            }`}
                          >
                            {isHidden ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4 text-emerald-400" />
                            )}
                            <span className="hidden sm:inline">
                              {isHidden ? (isBm ? 'Tunjuk' : 'Show') : isBm ? 'Sorok' : 'Hide'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <button
                      key={widgetId}
                      type="button"
                      onClick={() => setActiveWidgetOverlay(widgetId)}
                      className={`no-mobile-clamp w-full rounded-2xl px-4 py-3.5 border shadow-lg transition-all flex items-center justify-between gap-3 text-left cursor-pointer group active:scale-[0.99] backdrop-blur-xl ${cardSurfaceClass} ${
                        isNight
                          ? 'hover:border-amber-400/50 hover:bg-[#0c1118]'
                          : 'hover:border-emerald-400/50 hover:bg-stone-900'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-xl bg-stone-950/90 border border-white/10 group-hover:border-emerald-400/40 flex items-center justify-center shrink-0 transition-colors">
                          {renderWidgetIcon(widgetId)}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="no-mobile-clamp text-sm sm:text-base font-heading font-extrabold text-white leading-tight truncate">
                            {isBm ? meta.titleBm : meta.titleEn}
                          </h4>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold truncate max-w-full tabular-nums ${capsuleBadge.badgeClass}`}
                            >
                              {capsuleBadge.label}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span className="w-8 h-8 rounded-xl bg-stone-950/80 border border-white/10 group-hover:border-emerald-400/40 text-stone-400 group-hover:text-emerald-300 flex items-center justify-center shrink-0 transition-colors">
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: SAVED PLACES */}
          {activeTab === 'bookmarks' && (
            <div>
              {bookmarkedPlaces.length === 0 ? (
                <div className={`p-10 text-center rounded-3xl border ${cardSurfaceClass}`}>
                  <Heart className="w-10 h-10 text-stone-600 mx-auto mb-2" />
                  <p className={`text-sm ${mutedTextClass}`}>
                    {isBm
                      ? 'Anda belum mempunyai tempat kegemaran yang disimpan.'
                      : 'You haven’t saved any places yet. Tap the bookmark icon on any directory card!'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {bookmarkedPlaces.map((place) => (
                    <div
                      key={place.id}
                      className={`rounded-3xl p-4 border flex flex-col justify-between ${cardSurfaceClass}`}
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={safeSrc(place.imageUrl, DEFAULT_PLACE_IMAGE)}
                          alt={place.name}
                          className="w-16 h-16 rounded-2xl object-cover shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <span className="text-[10px] text-emerald-400 font-bold block">
                            {place.township} · {place.elevation}
                          </span>
                          <h5 className="text-sm font-bold text-white mt-0.5">{place.name}</h5>
                          <p className={`text-xs line-clamp-2 mt-1 ${mutedTextClass}`}>
                            {place.description}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(place.id)}
                          className="text-xs text-rose-400 hover:underline cursor-pointer"
                        >
                          {isBm ? 'Buang' : 'Remove'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPlaceForMap(place);
                            onClose();
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                        >
                          {isBm ? 'Lihat di Peta' : 'Show on Map'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LOCAL LINGO & SLANG DICTIONARY (REAL-TIME + OFFLINE CACHE) */}
          {activeTab === 'local-lingo' && (
            <div className="space-y-4">
              <div className={`rounded-3xl p-4 sm:p-5 border space-y-4 ${cardSurfaceClass}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>
                        {isBm
                          ? 'Kamus Loghat Tempatan & Slanga Cameron'
                          : 'Malaysian & Highland Local Lingo Dictionary'}
                      </span>
                    </h3>
                    <p className={`text-xs mt-1 ${mutedTextClass}`}>
                      {isBm
                        ? 'Istilah kedai kopi, amaran jalan bukit & Manglish harian — disimpan luar talian untuk laluan tanpa isyarat.'
                        : 'Essential Kopitiam phrases, mountain road lingo & everyday Manglish — cached offline for zero-signal trails.'}
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono font-bold self-start sm:self-auto shrink-0">
                    {localLingoTerms.length} {isBm ? 'Istilah' : 'Terms'}
                  </div>
                </div>

                {/* Search + Category Filter Bar */}
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={lingoSearch}
                      onChange={(e) => setLingoSearch(e.target.value)}
                      placeholder={
                        isBm
                          ? 'Cari slanga, sebutan, maksud atau contoh...'
                          : 'Search lingo, pronunciation, meaning, or example...'
                      }
                      className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-stone-950/80 border border-white/10 focus:border-emerald-400 text-xs sm:text-sm text-white placeholder:text-stone-500 outline-none"
                    />
                    {lingoSearch && (
                      <button
                        type="button"
                        onClick={() => setLingoSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-stone-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(['All', ...LOCAL_LINGO_CATEGORIES] as const).map((cat) => {
                      const active = lingoCategory === cat;
                      const count =
                        cat === 'All'
                          ? localLingoTerms.length
                          : localLingoTerms.filter((t) => t.category === cat).length;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setLingoCategory(cat)}
                          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? 'bg-emerald-500 text-stone-950 border-emerald-400 shadow'
                              : `${innerTileClass} text-stone-300 hover:border-emerald-500/40`
                          }`}
                        >
                          <span>{cat === 'All' && isBm ? 'Semua' : cat}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                              active
                                ? 'bg-stone-950/20 text-stone-950'
                                : 'bg-stone-800 text-stone-400'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {filteredLingoTerms.length === 0 ? (
                <div className={`p-8 text-center rounded-3xl border ${cardSurfaceClass}`}>
                  <BookOpen className="w-9 h-9 text-stone-500 mx-auto mb-2" />
                  <p className={`text-sm ${mutedTextClass}`}>
                    {isBm
                      ? 'Tiada istilah yang sepadan dengan carian anda.'
                      : 'No lingo terms match your search or selected category.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredLingoTerms.map((item) => (
                    <article
                      key={item.id}
                      className={`rounded-3xl p-4 sm:p-5 border flex flex-col justify-between gap-3 ${cardSurfaceClass}`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white">
                              {item.term}
                            </h4>
                            {item.pronunciation && (
                              <span className="text-xs font-mono text-emerald-300">
                                /{item.pronunciation}/
                              </span>
                            )}
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-bold shrink-0 ${
                              item.category === 'Food & Kopitiam'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : item.category === 'Road & Directions'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            }`}
                          >
                            {item.category}
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div>
                            <span className="font-bold text-stone-400">
                              {isBm ? 'Maksud Literal: ' : 'Literal: '}
                            </span>
                            <span className="text-stone-200">{item.literalMeaning}</span>
                          </div>
                          <div>
                            <span className="font-bold text-emerald-300">
                              {isBm ? 'Maksud Sebenar: ' : 'What Locals Mean: '}
                            </span>
                            <span className="text-stone-100 leading-relaxed">
                              {item.actualMeaning}
                            </span>
                          </div>
                        </div>

                        {item.example && (
                          <div
                            className={`p-3 rounded-2xl border text-xs text-stone-200 flex items-start gap-2 ${innerTileClass}`}
                          >
                            <MessageSquareQuote className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                            <span className="italic">&ldquo;{item.example}&rdquo;</span>
                          </div>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: EMERGENCY CARD (ICE) */}
          {activeTab === 'emergency-card' && <EmergencyCardSection language={language} />}

          {/* TAB 5: LOCAL RESIDENT PAYMENT PORTALS */}
          {activeTab === 'online-payment' && isLocalUser && (
            <div className={`rounded-3xl p-5 border space-y-4 ${cardSurfaceClass}`}>
              <h4 className="no-mobile-clamp text-base font-heading font-extrabold text-white">
                {isBm ? 'Portal Pembayaran Penduduk Tempatan' : 'Local Resident Payment Portals'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {[
                  {
                    name: 'MDCH Council Tax & Compound',
                    url: 'https://www.mdcameron.gov.my',
                  },
                  {
                    name: 'myTNB Electricity Billing',
                    url: 'https://www.mytnb.com.my',
                  },
                  {
                    name: 'PAIP Pahang Water Portal',
                    url: 'https://www.paip.com.my',
                  },
                ].map((portal) => (
                  <a
                    key={portal.name}
                    href={portal.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`rounded-2xl p-4 border ${innerTileClass} hover:border-cyan-400/50 flex items-center justify-between gap-2 text-stone-100 font-bold transition-colors`}
                  >
                    <span>{portal.name}</span>
                    <Navigation className="w-4 h-4 text-cyan-400 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: TRIP JOURNAL & WEATHER/TRAFFIC ITINERARY MANAGER */}
          {activeTab === 'trip-journal' && (
            <TripJournalTabView
              uid={currentUser?.uid}
              language={language}
              trips={journalTrips}
              selectedTripId={selectedTripId}
              onSelectTripId={setSelectedTripId}
              passportState={passportCloudState}
              benchmarks={benchmarks}
              pendingOcrQueue={pendingOcrQueue}
              onRefreshState={refreshJournalAndPassportState}
              places={places}
              weatherList={weatherList}
              trafficAlerts={trafficAlerts}
              hazards={hazards}
              camgoHazards={camgoHazards}
              onOpenRecapModal={(trip) => setRecapTrip(trip)}
              onJumpToExpenses={(tripId) => {
                setSelectedTripId(tripId);
                setActiveTab('expenses');
              }}
              cardSurfaceClass={cardSurfaceClass}
              innerTileClass={innerTileClass}
              mutedTextClass={mutedTextClass}
            />
          )}

          {/* TAB 7: EXPENSE TRACKER, RECEIPT OCR & PREDICTIVE BUDGET ENGINE */}
          {activeTab === 'expenses' && (
            <ExpensePredictorTabView
              uid={currentUser?.uid}
              language={language}
              trips={journalTrips}
              selectedTripId={selectedTripId}
              onSelectTripId={setSelectedTripId}
              passportState={passportCloudState}
              benchmarks={benchmarks}
              pendingOcrQueue={pendingOcrQueue}
              onRefreshState={refreshJournalAndPassportState}
              cardSurfaceClass={cardSurfaceClass}
              innerTileClass={innerTileClass}
              mutedTextClass={mutedTextClass}
              places={places}
            />
          )}

          {/* TAB 8: GAMIFIED DIGITAL PASSPORT, EXPLORER RANKS & PERKS */}
          {activeTab === 'passport' && (
            <PassportRanksTabView
              uid={currentUser?.uid}
              language={language}
              trips={journalTrips}
              selectedTripId={selectedTripId}
              onSelectTripId={setSelectedTripId}
              passportState={passportCloudState}
              benchmarks={benchmarks}
              pendingOcrQueue={pendingOcrQueue}
              onRefreshState={refreshJournalAndPassportState}
              onOpenRecapOrLatest={() => {
                if (journalTrips[0]) {
                  setRecapTrip(journalTrips[0]);
                } else {
                  setActiveTab('trip-journal');
                }
              }}
              cardSurfaceClass={cardSurfaceClass}
              innerTileClass={innerTileClass}
              mutedTextClass={mutedTextClass}
            />
          )}
        </div>
      </div>
      </div>

      {/* Shareable Trip Recap & Expense Split Card Modal */}
      {recapTrip && (
        <TripRecapCardModal
          isOpen={Boolean(recapTrip)}
          onClose={() => setRecapTrip(null)}
          trip={recapTrip}
          passportState={passportCloudState}
          language={language}
        />
      )}

      {/* Full-Page Scrollable Widget Overlay View */}
      {activeWidgetOverlay && (
        <div
          className={`fixed inset-0 z-50 flex flex-col overflow-hidden no-mobile-clamp camgo-modal-surface-enter ${shellBgClass}`}
        >
          <FullPageModalBackdrop modalId="dashboard" />
          <div
            className={`relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y ${
              isNight ? 'bg-black/35' : ''
            }`}
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
          {/* Sticky Top Header */}
          <header
            className={`sticky top-0 z-20 backdrop-blur-xl border-b px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3.5 ${
              isNight
                ? 'bg-[#030508]/85 border-amber-500/25'
                : 'bg-slate-950/65 border-emerald-500/25'
            }`}
          >
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setActiveWidgetOverlay(null)}
                  className="min-h-[42px] min-w-[42px] rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  aria-label={isBm ? 'Kembali' : 'Back'}
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="w-9 h-9 rounded-xl bg-stone-900 border border-white/10 flex items-center justify-center shrink-0">
                  {renderWidgetIcon(activeWidgetOverlay)}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-heading font-extrabold text-white leading-tight truncate">
                    {isBm
                      ? WIDGET_META[activeWidgetOverlay].titleBm
                      : WIDGET_META[activeWidgetOverlay].titleEn}
                  </h3>
                  <p className={`text-[11px] truncate ${mutedTextClass}`}>
                    {isBm
                      ? WIDGET_META[activeWidgetOverlay].subtitleBm
                      : WIDGET_META[activeWidgetOverlay].subtitleEn}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveWidgetOverlay(null)}
                className="min-h-[42px] min-w-[42px] rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                aria-label={isBm ? 'Tutup' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* Smoothly Scrollable Widget Body */}
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-24">
            <div className={`rounded-3xl p-4 sm:p-6 border shadow-2xl ${cardSurfaceClass}`}>
              {renderWidgetBody(activeWidgetOverlay)}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
