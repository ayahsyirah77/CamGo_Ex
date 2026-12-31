import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Search,
  MapPin,
  Star,
  ChevronRight,
  Building2,
  Phone,
  Clock,
  Heart,
  ExternalLink,
  ShieldCheck,
  Navigation,
  X,
  Utensils,
  Mountain,
  BedDouble,
  ShoppingBag,
  Stethoscope,
  Car,
  Landmark,
  Droplets,
  Fuel,
  Hospital,
  Siren,
  Filter,
  BookOpen,
  MessageCircle,
  Compass,
  Calendar,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import { Place, PlaceReview, Township, MainCategory, SubCategory, Language } from '../types';
import { TOWNSHIP_PORTALS, OFFICIAL_PORTALS } from '../data/initialData';
import { safeSrc } from '../utils/safeMedia';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { firebaseService } from '../services/firebase';
import { getSubCategoryLabel } from './DirectorySection';
import { searchDirectoryPlaces } from '../utils/directorySearch';
import { ScrollableCapsuleBar } from './ScrollableCapsuleBar';
import { OperationalStatusBadges } from './OperationalStatusBadges';
import { PlaceRatingWidget } from './PlaceRatingWidget';
import { usePlaceRatingSync } from '../hooks/usePlaceRatingSync';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { placeToDirectoryItem } from '../lib/camgoSyncLogic';
import { MasjidDetailFullPage, isMasjidPlace } from './MasjidDetailFullPage';
import {
  isCurrentlyOpen,
  formatTimeTo12Hour,
  getTodayDaySchedule,
  getTodayDayName,
} from '../utils/highlandLogic';

import imgMicroclimate from '../assets/images/highland_microclimate_bg_1792858360291.jpg';
import imgDirectory from '../assets/images/highland_directory_bg_1792858363583.jpg';
import imgPortals from '../assets/images/highland_portals_hub_bg_1792858363332.jpg';
import imgCulture from '../assets/images/highland_culture_events_bg_1792858361533.jpg';
import imgTraffic from '../assets/images/highland_traffic_hub_bg_1792858360383.jpg';
import imgSafety from '../assets/images/highland_safety_hazard_bg_1792858360312.jpg';
import imgStrawberry from '../assets/images/vendor_cover_strawberry_1792917725766.jpg';
import imgSteamboat from '../assets/images/vendor_cover_steamboat_1792917728048.jpg';

export const ORDERED_9_TOWNSHIPS: Township[] = [
  'Ringlet',
  'Bertam Valley',
  'Habu',
  'Tanah Rata',
  'Brinchang',
  'Kea Farm',
  'Tringkap',
  'Kuala Terla',
  'Kampung Raja',
];

const TOWNSHIP_LOCAL_IMAGES: Record<string, string> = {
  Ringlet: imgTraffic,
  'Bertam Valley': imgMicroclimate,
  Habu: '/assets/aistudio/explore_c7c5621e.jpg',
  'Tanah Rata': imgPortals,
  Brinchang: '/assets/aistudio/pexels-limonovdigital-8796757_bb89a42f.jpg',
  'Kea Farm': imgStrawberry,
  Tringkap: imgDirectory,
  'Kuala Terla': imgCulture,
  'Kampung Raja': imgSafety,
};

export type ExploreCategoryKey =
  | 'food_beverages'
  | 'attractions_farms'
  | 'stays_homestays'
  | 'retail_markets'
  | 'essential_services'
  | 'transport_rentals'
  | 'masjid_surau'
  | 'place_of_worship';

interface SubFilterOption {
  id: string;
  label: string;
  labelBm: string;
  matcher: (p: Place) => boolean;
}

interface ExploreCategoryDef {
  id: ExploreCategoryKey;
  title: string;
  titleBm: string;
  mainCategories: MainCategory[];
  icon: React.ReactNode;
  accentBg: string;
  accentText: string;
  subFilters: SubFilterOption[];
}

const exactSub = (
  id: SubCategory,
  label: string,
  labelBm: string
): SubFilterOption => ({
  id,
  label,
  labelBm,
  matcher: (p) => p.subCategory === id,
});

export const EXPLORE_CATEGORIES: ExploreCategoryDef[] = [
  {
    id: 'food_beverages',
    title: 'Food & Beverages',
    titleBm: 'Makanan & Minuman',
    mainCategories: ['food'],
    icon: <Utensils className="w-4 h-4" />,
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('dining', 'Restaurants & Dining', 'Restoran & Sajian'),
      exactSub('steamboats', 'Steamboat', 'Stimbot'),
      exactSub('cafes', 'Cafes & Bakeries', 'Kafe & Bakeri'),
      exactSub('cake_shop_bakery', 'Cake Shop & Bakery', 'Kedai Kek & Bakeri'),
      exactSub('tea_houses', 'Tea Houses', 'Rumah Teh'),
      exactSub('night_markets_street', 'Night Markets & Street Food', 'Pasar Malam & Makanan Jalanan'),
      exactSub('bars_nightlife', 'Bars & Nightlife', 'Bar & Hiburan Malam'),
    ],
  },
  {
    id: 'attractions_farms',
    title: 'Attractions & Farms',
    titleBm: 'Tarikan & Ladang',
    mainCategories: ['travel_tourism', 'attraction'],
    icon: <Mountain className="w-4 h-4" />,
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('attractions_sightseeing', 'Attractions & Sightseeing', 'Tarikan & Bersiar-siar'),
      exactSub('agrotourism_farms', 'Agrotourism & Farms', 'Agropelancongan & Ladang'),
      exactSub('outdoor_adventure', 'Outdoor & Adventure', 'Aktiviti Luar & Pengembaraan'),
      exactSub('tour_agencies_guides', 'Tour Agencies & Guides', 'Agensi Pelancongan & Pemandu'),
    ],
  },
  {
    id: 'stays_homestays',
    title: 'Stays & Homestays',
    titleBm: 'Penginapan & Inap Desa',
    mainCategories: ['accommodation'],
    icon: <BedDouble className="w-4 h-4" />,
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('hotels_resorts', 'Hotels & Resorts', 'Hotel & Resort'),
      exactSub('guesthouses', 'Guesthouses', 'Rumah Tetamu'),
      exactSub('chalets', 'Chalets', 'Chalet'),
      exactSub('hostels_roomstay', 'Hostels / Roomstay', 'Asrama & Bilik Sewa'),
      exactSub('homestay_apartment', 'Homestay (Apartment)', 'Inap Desa (Pangsapuri)'),
      exactSub('homestay_landed', 'Homestay (Landed)', 'Inap Desa (Bertanah)'),
      exactSub('homestay', 'Homestays', 'Inap Desa'),
      exactSub('camping_glamping', 'Camping & Glamping', 'Perkhemahan & Glamping'),
      exactSub('jungle_lodge', 'Jungle Lodge', 'Jungle Lodge'),
    ],
  },
  {
    id: 'retail_markets',
    title: 'Retail & Markets',
    titleBm: 'Pasar & Runcit',
    mainCategories: ['shopping', 'business'],
    icon: <ShoppingBag className="w-4 h-4" />,
    accentBg: 'bg-rose-500/15',
    accentText: 'text-rose-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('fresh_markets_produce', 'Fresh Markets & Produce', 'Pasar Segar & Hasil Tani'),
      exactSub('souvenirs_handicrafts', 'Souvenirs & Handicrafts', 'Cenderamata & Kraftangan'),
      exactSub('convenience_groceries', 'Convenience & Groceries', 'Kedai Serbaneka & Runcit'),
      exactSub('retail_apparel', 'Retail & Apparel', 'Runcit & Pakaian'),
      exactSub('hardware_store', 'Hardware Store', 'Kedai Perkakasan'),
      exactSub('lighting_store', 'Lighting Store', 'Kedai Lampu'),
      exactSub('furniture', 'Furniture', 'Perabot'),
      exactSub('telecommunication', 'Telecommunication', 'Telekomunikasi'),
      exactSub('gadgets', 'Gadgets', 'Gajet'),
    ],
  },
  {
    id: 'essential_services',
    title: 'Essential Services',
    titleBm: 'Perkhidmatan Penting',
    mainCategories: ['local_services', 'services_utilities'],
    icon: <Stethoscope className="w-4 h-4" />,
    accentBg: 'bg-teal-500/15',
    accentText: 'text-teal-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('clinic_hospital', 'Clinic / Hospital', 'Klinik & Hospital'),
      exactSub('health_wellness', 'Health & Wellness', 'Kesihatan & Kesejahteraan'),
      exactSub('banking_financial', 'Banking & Financial', 'Perbankan & Kewangan'),
      exactSub('logistics_freight', 'Logistics & Freight', 'Logistik & Kurier'),
      exactSub('property_real_estate', 'Property & Real Estate', 'Hartanah & Sewaan'),
      exactSub('event_business_support', 'Event & Business Support', 'Sokongan Acara & Perniagaan'),
      exactSub('public_toilets_restrooms', 'Public Toilets & Restrooms', 'Tandas Awam'),
      exactSub('parking', 'Parking', 'Tempat Letak Kereta'),
      exactSub('plumbing_electrical', 'Plumbing & Electrical', 'Paip & Elektrik'),
      exactSub('locksmith_access', 'Locksmith & Access Services', 'Tukang Kunci & Akses'),
      exactSub('carpentry_construction', 'Carpentry & Construction', 'Pertukangan & Pembinaan'),
      exactSub('pest_control', 'Pest Control & Fumigation', 'Kawalan Serangga Perosak'),
      exactSub('laundry_dry_cleaning', 'Laundry & Dry Cleaning', 'Dobi & Cucian Kering'),
      exactSub('housekeeping_maid', 'Housekeeping & Maid Services', 'Pengemasan & Pembantu'),
      exactSub('cooking_gas_delivery', 'Cooking Gas Delivery', 'Penghantaran Gas Memasak'),
      exactSub('shoe_repair_cobbler', 'Shoe Repair / Cobbler', 'Baiki Kasut'),
      exactSub('tailor', 'Tailor', 'Tukang Jahit'),
      exactSub('caretaker_babysitter', 'Caretaker / Babysitter', 'Penjaga & Pengasuh'),
      exactSub('photography_studio', 'Photography Studio', 'Studio Fotografi'),
    ],
  },
  {
    id: 'transport_rentals',
    title: 'Transport & Rentals',
    titleBm: 'Pengangkutan & Sewaan',
    mainCategories: ['transport'],
    icon: <Car className="w-4 h-4" />,
    accentBg: 'bg-cyan-500/15',
    accentText: 'text-cyan-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('fuel_ev_charging', 'Fuel & EV Charging', 'Stesen Minyak & Pengecas EV'),
      exactSub('taxi_ehailing', 'Taxi & E-Hailing', 'Teksi & E-Hailing'),
      exactSub('auto_repair_roadside', 'Auto Repair & Roadside', 'Bengkel & Bantuan Jalan'),
      exactSub('motor_shop_repair', 'Motor Shop & Motor Repair', 'Kedai & Bengkel Motosikal'),
      exactSub('tyre_shop', 'Tyre Shop', 'Kedai Tayar'),
      exactSub('car_battery_shop', 'Car Battery Shop', 'Kedai Bateri Kereta'),
      exactSub('car_bike_rentals', 'Car & Bike Rentals', 'Sewaan Kereta & Motosikal'),
    ],
  },
  {
    id: 'masjid_surau',
    title: 'Mosques & Prayer Halls',
    titleBm: 'Masjid & Surau',
    mainCategories: ['masjid_surau'],
    icon: <Landmark className="w-4 h-4" />,
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('masjid_surau', 'Mosques & Prayer Halls', 'Masjid & Surau'),
      exactSub('jumaat_masjid', 'Mosque (Friday Prayer)', 'Masjid (Jumaat)'),
      exactSub('other_surau', 'Prayer Hall (Surau)', 'Surau'),
    ],
  },
  {
    id: 'place_of_worship',
    title: 'Place of Worship',
    titleBm: 'Rumah Ibadat',
    mainCategories: ['place_of_worship'],
    icon: <Landmark className="w-4 h-4" />,
    accentBg: 'bg-purple-500/15',
    accentText: 'text-purple-400',
    subFilters: [
      { id: 'all', label: 'All', labelBm: 'Semua', matcher: () => true },
      exactSub('buddhist_taoist_temple', 'Buddhist & Taoist Temple', 'Tokong Buddha & Tao'),
      exactSub('hindu_temple', 'Hindu Temple', 'Kuil Hindu'),
      exactSub('christian_church', 'Church & Chapel', 'Gereja & Gereja Kecil'),
      exactSub('sikh_gurdwara', 'Gurdwara Sahib', 'Gurdwara Sahib'),
      exactSub('other_place_of_worship', 'Other Place of Worship', 'Rumah Ibadat Lain'),
      exactSub('places_of_worship', 'Places of Worship', 'Rumah Ibadat Umum'),
    ],
  },
];

function buildDynamicSubFilters(
  def: ExploreCategoryDef,
  categoryPlaces: Place[]
): (SubFilterOption & { count: number })[] {
  const knownIds = new Set(def.subFilters.map((s) => s.id));
  const merged: SubFilterOption[] = [...def.subFilters];

  for (const p of categoryPlaces) {
    if (p.subCategory && !knownIds.has(p.subCategory)) {
      knownIds.add(p.subCategory);
      const label = getSubCategoryLabel(p.subCategory);
      merged.push({
        id: p.subCategory,
        label,
        labelBm: label,
        matcher: (item) => item.subCategory === p.subCategory,
      });
    }
  }

  return merged.map((sub) => ({
    ...sub,
    count:
      sub.id === 'all'
        ? categoryPlaces.length
        : categoryPlaces.filter((p) => sub.matcher(p)).length,
  }));
}

export function mapMainCategoryToExploreKey(cat?: MainCategory): ExploreCategoryKey {
  if (cat === 'food') return 'food_beverages';
  if (cat === 'travel_tourism' || cat === 'attraction') return 'attractions_farms';
  if (cat === 'accommodation') return 'stays_homestays';
  if (cat === 'shopping' || cat === 'business') return 'retail_markets';
  if (cat === 'transport') return 'transport_rentals';
  if (cat === 'masjid_surau') return 'masjid_surau';
  if (cat === 'place_of_worship') return 'place_of_worship';
  if (cat === 'local_services' || cat === 'services_utilities') {
    return 'essential_services';
  }
  return 'food_beverages';
}

export function mapSubCategoryToFilterId(sub?: SubCategory): string {
  if (!sub) return 'all';
  return sub;
}

export interface ExploreInitialState {
  mode: 'main' | 'official' | 'township_detail' | 'category_detail';
  township?: Township;
  categoryKey?: ExploreCategoryKey;
  subFilterId?: string;
}

interface ExploreDirectoryViewProps {
  isOpen: boolean;
  onClose: () => void;
  places: Place[];
  language: Language;
  displayName?: string;
  bookmarkedIds: string[];
  onToggleBookmark: (placeId: string) => void;
  onSelectPlaceForMap: (place: Place) => void;
  onOpenAccommodation?: () => void;
  onOpenMotorbike?: () => void;
  onOpenFarmMatrix?: () => void;
  initialState?: ExploreInitialState;
  userId?: string | null;
  onOpenSignIn?: () => void;
}

const getPlaceFallbackImage = (cat: MainCategory): string => {
  if (cat === 'food') return imgSteamboat;
  if (cat === 'travel_tourism' || cat === 'attraction') return imgStrawberry;
  if (cat === 'accommodation') return imgPortals;
  if (cat === 'transport') return imgTraffic;
  if (cat === 'shopping' || cat === 'business') return imgDirectory;
  return imgCulture;
};

export const ExploreDirectoryView: React.FC<ExploreDirectoryViewProps> = ({
  isOpen,
  onClose,
  places,
  language,
  displayName,
  bookmarkedIds,
  onToggleBookmark,
  onSelectPlaceForMap,
  onOpenAccommodation,
  onOpenMotorbike,
  onOpenFarmMatrix: _onOpenFarmMatrix,
  initialState,
  userId,
  onOpenSignIn,
}) => {
  const isBm = language === 'bm';
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const { trip: syncedTrip, addStopFromDirectory } = useCamGoSync();
  const [addedToTripIds, setAddedToTripIds] = useState<Record<string, boolean>>({});
  const [highlandTownshipsBgUrl, setHighlandTownshipsBgUrl] = useState<string>(
    () => firebaseService.getVisualBackgrounds().highlandTownshipsBgUrl
  );

  useEffect(() => {
    const unsub = firebaseService.subscribeVisualBackgrounds((cfg) => {
      setHighlandTownshipsBgUrl(cfg.highlandTownshipsBgUrl || '');
    });
    return () => unsub();
  }, []);

  const handleAddPlaceToSyncedTrip = (place: Place) => {
    addStopFromDirectory(placeToDirectoryItem(place));
    setAddedToTripIds((prev) => ({ ...prev, [place.id]: true }));
    window.setTimeout(() => {
      setAddedToTripIds((prev) => ({ ...prev, [place.id]: false }));
    }, 2000);
  };

  const [topTab, setTopTab] = useState<'discover' | 'official'>('discover');
  const [subView, setSubView] = useState<'main' | 'all_townships' | 'township_detail' | 'category_detail'>('main');
  const [selectedTownship, setSelectedTownship] = useState<Township>('Tanah Rata');
  const [townshipCategoryKey, setTownshipCategoryKey] = useState<ExploreCategoryKey>('food_beverages');
  const [townshipSubFilter, setTownshipSubFilter] = useState<string>('all');
  const [showFacilitiesBox, setShowFacilitiesBox] = useState<boolean>(false);

  const [activeCategoryKey, setActiveCategoryKey] = useState<ExploreCategoryKey>('food_beverages');
  const [activeSubFilter, setActiveSubFilter] = useState<string>('all');
  const [categoryTownshipFilter, setCategoryTownshipFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [isAutocompleteOpen, setIsAutocompleteOpen] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const [activeDetailPlace, setActiveDetailPlace] = useState<Place | null>(null);
  const [reviewRatingInput, setReviewRatingInput] = useState<number>(5);
  const [reviewAuthorInput, setReviewAuthorInput] = useState<string>('');
  const [reviewCommentInput, setReviewCommentInput] = useState<string>('');
  const [detailReviews, setDetailReviews] = useState<PlaceReview[]>([]);
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);

  const { userRating, handleRatingSaved } = usePlaceRatingSync({
    placeId: activeDetailPlace?.id || null,
    userId: userId || null,
    places,
  });

  useEffect(() => {
    if (!activeDetailPlace) {
      setDetailReviews([]);
      return;
    }
    setDetailReviews(firebaseService.getPlaceReviews(activeDetailPlace.id, activeDetailPlace));
    setReviewRatingInput(5);
    setReviewAuthorInput('');
    setReviewCommentInput('');
  }, [activeDetailPlace]);

  const handleSubmitDirectoryReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetailPlace || !reviewCommentInput.trim() || isSubmittingReview) return;
    setIsSubmittingReview(true);
    try {
      const newRev: PlaceReview = {
        id: `rev_${Date.now()}`,
        placeId: activeDetailPlace.id,
        authorName: reviewAuthorInput.trim() || (isBm ? 'Pelawat Tanah Tinggi' : 'Highland Visitor'),
        rating: reviewRatingInput,
        comment: reviewCommentInput.trim(),
        timestamp: new Date().toLocaleDateString(),
      };
      const result = await firebaseService.addPlaceReview(activeDetailPlace.id, newRev);
      setDetailReviews(result.reviews);
      setActiveDetailPlace((prev) =>
        prev
          ? {
              ...prev,
              reviews: result.reviews,
              reviewsCount: result.reviewsCount,
              rating: result.rating,
            }
          : prev
      );
      setReviewCommentInput('');
      setReviewAuthorInput('');
      setReviewRatingInput(5);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (!initialState) {
      setTopTab('discover');
      setSubView('main');
      return;
    }
    if (initialState.mode === 'official') {
      setTopTab('official');
      setSubView('main');
    } else if (initialState.mode === 'township_detail' && initialState.township) {
      setTopTab('discover');
      setSelectedTownship(initialState.township);
      setTownshipCategoryKey('food_beverages');
      setTownshipSubFilter('all');
      setShowFacilitiesBox(false);
      setSubView('township_detail');
    } else if (initialState.mode === 'category_detail' && initialState.categoryKey) {
      setTopTab('discover');
      setActiveCategoryKey(initialState.categoryKey);
      setActiveSubFilter(initialState.subFilterId || 'all');
      setCategoryTownshipFilter('All');
      setSubView('category_detail');
    } else {
      setTopTab('discover');
      setSubView('main');
    }
  }, [isOpen, initialState]);

  const orderedTownshipItems = useMemo(() => {
    return ORDERED_9_TOWNSHIPS.map((townName) => {
      const found = TOWNSHIP_PORTALS.find((t) => t.name === townName) || TOWNSHIP_PORTALS[0];
      const count = places.filter((p) => p.township === townName).length;
      return {
        ...found,
        name: townName,
        placeCount: count,
        localImage: highlandTownshipsBgUrl.trim() || TOWNSHIP_LOCAL_IMAGES[townName] || imgPortals,
      };
    });
  }, [places, highlandTownshipsBgUrl]);

  const activeCategoryDef = useMemo(
    () => EXPLORE_CATEGORIES.find((c) => c.id === activeCategoryKey) || EXPLORE_CATEGORIES[0],
    [activeCategoryKey]
  );

  const townshipCategoryDef = useMemo(
    () => EXPLORE_CATEGORIES.find((c) => c.id === townshipCategoryKey) || EXPLORE_CATEGORIES[0],
    [townshipCategoryKey]
  );

  // 220ms debounce for smooth mobile typing
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      setHighlightedIndex(-1);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
      setHighlightedIndex(-1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Close autocomplete on outside click / tap
  useEffect(() => {
    if (!isAutocompleteOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setIsAutocompleteOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isAutocompleteOpen]);

  const searchablePlaces = useMemo(
    () =>
      places.map((p) => ({
        ...p,
        subCategoryLabel: p.subCategory ? getSubCategoryLabel(p.subCategory) : '',
      })),
    [places]
  );

  const directorySearchResult = useMemo(
    () => searchDirectoryPlaces(searchablePlaces, debouncedQuery),
    [searchablePlaces, debouncedQuery]
  );

  const searchFilteredPlaces: Place[] = directorySearchResult.items;
  const autocompleteMatches = useMemo(
    () => directorySearchResult.matches.slice(0, 8),
    [directorySearchResult.matches]
  );

  const handleSelectSuggestion = (place: Place) => {
    setSearchQuery(place.name);
    setDebouncedQuery(place.name);
    setIsAutocompleteOpen(false);
    setHighlightedIndex(-1);
    setActiveDetailPlace(place);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setDebouncedQuery('');
    setIsAutocompleteOpen(false);
    setHighlightedIndex(-1);
  };

  const renderHighlightedName = (text: string, rawTerm: string): React.ReactNode => {
    const q = rawTerm.trim();
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="bg-emerald-500/25 text-emerald-200 font-extrabold rounded px-0.5">
          {text.slice(idx, idx + q.length)}
        </mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  const matchesExploreCategory = (p: Place, def: ExploreCategoryDef) => {
    if (def.mainCategories.includes(p.category)) return true;
    if (
      def.id === 'masjid_surau' &&
      (p.subCategory === 'masjid_surau' ||
        p.subCategory === 'jumaat_masjid' ||
        p.subCategory === 'other_surau')
    ) {
      return true;
    }
    return false;
  };

  const activeCategoryPlacesBase = useMemo(() => {
    return searchFilteredPlaces.filter((p) => {
      if (!matchesExploreCategory(p, activeCategoryDef)) return false;
      if (categoryTownshipFilter !== 'All' && p.township !== categoryTownshipFilter) return false;
      return true;
    });
  }, [searchFilteredPlaces, activeCategoryDef, categoryTownshipFilter]);

  const activeSubFiltersList = useMemo(
    () => buildDynamicSubFilters(activeCategoryDef, activeCategoryPlacesBase),
    [activeCategoryDef, activeCategoryPlacesBase]
  );

  const townshipCategoryPlacesBase = useMemo(() => {
    return places.filter(
      (p) => p.township === selectedTownship && matchesExploreCategory(p, townshipCategoryDef)
    );
  }, [places, selectedTownship, townshipCategoryDef]);

  const townshipSubFiltersList = useMemo(
    () => buildDynamicSubFilters(townshipCategoryDef, townshipCategoryPlacesBase),
    [townshipCategoryDef, townshipCategoryPlacesBase]
  );

  const categoryDetailPlaces = useMemo(() => {
    const subDef =
      activeSubFiltersList.find((s) => s.id === activeSubFilter) || activeSubFiltersList[0];
    return activeCategoryPlacesBase.filter((p) => (subDef ? subDef.matcher(p) : true));
  }, [activeCategoryPlacesBase, activeSubFiltersList, activeSubFilter]);

  const townshipDetailPlaces = useMemo(() => {
    const subDef =
      townshipSubFiltersList.find((s) => s.id === townshipSubFilter) || townshipSubFiltersList[0];
    return townshipCategoryPlacesBase.filter((p) => (subDef ? subDef.matcher(p) : true));
  }, [townshipCategoryPlacesBase, townshipSubFiltersList, townshipSubFilter]);

  if (!shouldRender) return null;

  const activeTownMeta =
    orderedTownshipItems.find((t) => t.name === selectedTownship) || orderedTownshipItems[0];

  const handleBackNavigation = () => {
    if (subView === 'township_detail' || subView === 'category_detail' || subView === 'all_townships') {
      setSubView('main');
      return;
    }
    onClose();
  };

  const renderPlaceRowCard = (place: Place) => {
    const isBookmarked = bookmarkedIds.includes(place.id);
    const thumb = safeSrc(place.imageUrl, getPlaceFallbackImage(place.category));
    const subCatLabel = getSubCategoryLabel(place.subCategory);
    const openNow = isCurrentlyOpen(place.operatingHours);
    const todaySched = getTodayDaySchedule(place.operatingHours);
    const primaryName = isBm && place.nameBm ? place.nameBm : place.name;
    const secondaryName =
      isBm
        ? place.name && place.nameBm && place.name.trim() !== place.nameBm.trim()
          ? place.name
          : ''
        : place.nameBm && place.nameBm.trim() !== place.name.trim()
          ? place.nameBm
          : '';
    const primaryDesc = isBm && place.descriptionBm ? place.descriptionBm : place.description;
    const hasCoords =
      place.coordinates &&
      !isNaN(Number(place.coordinates.lat)) &&
      !isNaN(Number(place.coordinates.lng)) &&
      (Number(place.coordinates.lat) !== 0 || Number(place.coordinates.lng) !== 0);

    return (
      <div
        key={place.id}
        onClick={() => setActiveDetailPlace(place)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setActiveDetailPlace(place);
        }}
        className="w-full bg-stone-900/95 rounded-2xl p-3 sm:p-3.5 border border-white/10 shadow-lg hover:border-emerald-400/50 transition-all cursor-pointer flex flex-col gap-2.5 text-left"
      >
        {/* Top Media + Identity Row */}
        <div className="flex items-start gap-3">
          <div className="w-24 h-24 sm:w-28 sm:h-24 rounded-xl overflow-hidden bg-stone-950 border border-white/10 shrink-0 relative">
            <img
              src={thumb}
              alt={primaryName}
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.src = getPlaceFallbackImage(place.category);
              }}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-[15px] text-white leading-snug break-words">
                  {primaryName}
                </h4>
                {secondaryName && (
                  <p className="text-[11px] text-stone-400 leading-snug break-words">{secondaryName}</p>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBookmark(place.id);
                }}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark place'}
                className="p-1 text-stone-400 hover:text-rose-400 shrink-0 cursor-pointer"
              >
                <Heart className={`w-4 h-4 ${isBookmarked ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>

            {/* Granular Subcategory + Pricing + Planner Badges */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-950/90 border border-emerald-500/35 text-[10.5px] font-bold text-emerald-300">
                {subCatLabel}
              </span>
              {(place.priceRange || place.isFree) && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-500/35 text-[10.5px] font-bold text-amber-300">
                  {place.priceRange || (isBm ? 'Masuk Percuma' : 'Free Entry')}
                </span>
              )}
              {place.includeInPlanner && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/35 text-[10px] font-bold text-cyan-300">
                  <Compass className="w-3 h-3" />
                  <span>{isBm ? 'Perancang Laluan' : 'Itinerary Ready'}</span>
                </span>
              )}
            </div>

            {/* Township, Elevation & Rating */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-300">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="font-semibold text-stone-100">{place.township}</span>
              </span>
              {place.elevation && (
                <span className="text-[11px] font-mono text-stone-400">{place.elevation}</span>
              )}
              <span className="inline-flex items-center gap-1">
                {place.reviewsCount > 0 && place.rating > 0 ? (
                  <>
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                    <span className="font-bold text-stone-200 tabular-nums">
                      {place.rating.toFixed(1)}
                    </span>
                    <span className="text-stone-400 text-[11px] tabular-nums">
                      ({place.reviewsCount})
                    </span>
                  </>
                ) : (
                  <span className="text-stone-400 text-[11px]">
                    {isBm ? 'Baharu · Belum ada penilaian' : 'New / No ratings yet'}
                  </span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Full Description */}
        {primaryDesc && (
          <p className="text-xs text-stone-300 leading-relaxed break-words">{primaryDesc}</p>
        )}

        {/* Operational Status Badges & Bays */}
        {(place.realTimeStatus ||
          place.diyHarvestStatus ||
          (place.parkingStatus && place.parkingStatus !== 'not_applicable') ||
          (place.roomAvailabilityStatus && place.roomAvailabilityStatus !== 'not_applicable') ||
          place.totalBays !== undefined ||
          place.availableBays !== undefined ||
          !openNow) && (
          <div className="space-y-1.5">
            <OperationalStatusBadges
              realTimeStatus={place.realTimeStatus}
              isClosed={!openNow}
              diyHarvestStatus={place.diyHarvestStatus}
              parkingStatus={place.parkingStatus}
              roomAvailabilityStatus={place.roomAvailabilityStatus}
              language={language}
              compact
            />
            {(place.totalBays !== undefined || place.availableBays !== undefined) && (
              <div className="text-[11px] font-mono text-cyan-300">
                {isBm ? 'Petak Parkir: ' : 'Parking Bays: '}
                {place.availableBays !== undefined ? `${place.availableBays} ${isBm ? 'tersedia' : 'available'}` : ''}
                {place.availableBays !== undefined && place.totalBays !== undefined ? ' / ' : ''}
                {place.totalBays !== undefined ? `${place.totalBays} ${isBm ? 'jumlah' : 'total'}` : ''}
              </div>
            )}
          </div>
        )}

        {/* Complete Admin Metadata Grid: Address, GPS, Operating Hours, Check-in/out, Contact/WhatsApp */}
        <div className="rounded-xl bg-stone-950/75 border border-white/10 p-2.5 space-y-1.5 text-[11.5px] text-stone-300">
          {place.location && (
            <div className="flex items-start gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
              <span className="break-words">{place.location}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {place.operatingHours?.isOpen24Hours ? (
                <span className="font-bold text-emerald-300">
                  {isBm ? 'Dibuka 24 Jam' : 'Open 24 Hours'}
                </span>
              ) : !openNow && place.operatingHours?.isOpen === false ? (
                <span className="font-bold text-rose-400">{isBm ? 'Ditutup' : 'Closed'}</span>
              ) : todaySched ? (
                todaySched.isOpen ? (
                  <span className="text-stone-200">
                    {todaySched.day}: {formatTimeTo12Hour(todaySched.from)} – {formatTimeTo12Hour(todaySched.to)}
                  </span>
                ) : (
                  <span className="text-rose-400 font-semibold">
                    {todaySched.day}: {isBm ? 'Tutup' : 'Closed'}
                  </span>
                )
              ) : place.operatingHours?.from && place.operatingHours?.to ? (
                <span className="text-stone-200">
                  {place.operatingHours.from} – {place.operatingHours.to}
                </span>
              ) : (
                <span className="text-emerald-400">{isBm ? 'Dibuka' : 'Open Now'}</span>
              )}
            </div>

            {(place.checkIn || place.checkOut) && (
              <div className="text-sky-300 font-mono text-[11px]">
                {isBm ? 'Daftar Masuk/Keluar: ' : 'Check-in/out: '}
                {place.checkIn || '-'} / {place.checkOut || '-'}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {place.contact && (
              <a
                href={`tel:${place.contact.replace(/[^+\d]/g, '')}`}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-cyan-300 font-bold hover:underline"
              >
                <Phone className="w-3 h-3 shrink-0" />
                <span>{place.contact}</span>
              </a>
            )}
            {place.whatsappNumber && (
              <a
                href={`https://wa.me/${place.whatsappNumber.replace(/[^\d]/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-emerald-300 font-bold hover:underline"
              >
                <MessageCircle className="w-3 h-3 shrink-0" />
                <span>WA: {place.whatsappNumber}</span>
              </a>
            )}
            {hasCoords && (
              <span className="font-mono text-[10.5px] text-stone-400">
                GPS: {Number(place.coordinates.lat).toFixed(5)}, {Number(place.coordinates.lng).toFixed(5)}
              </span>
            )}
          </div>

          {place.recommendedAlternative && (
            <div className="text-amber-300 text-[11px] break-words">
              <span className="font-bold">{isBm ? 'Nota Pelawat: ' : 'Visitor Note: '}</span>
              <span>{place.recommendedAlternative}</span>
            </div>
          )}

          {place.evChargers && place.evChargers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-cyan-300">
              <Zap className="w-3 h-3 shrink-0" />
              <span>
                {place.evChargers
                  .map(
                    (ev) =>
                      `${ev.operator ? ev.operator + ' ' : ''}${ev.type} ${ev.powerKw}kW${
                        ev.available !== undefined && ev.total !== undefined
                          ? ` (${ev.available}/${ev.total})`
                          : ''
                      }`
                  )
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>

        {/* Dietary Tags + Custom Tags (All tags rendered without omission) */}
        {((place.dietaryTags && place.dietaryTags.length > 0) ||
          (place.tags && place.tags.length > 0)) && (
          <div className="flex flex-wrap gap-1.5">
            {place.dietaryTags?.map((dt) => (
              <span
                key={`diet-${dt}`}
                className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 uppercase"
              >
                {dt.replace(/_/g, ' ')}
              </span>
            ))}
            {place.tags?.map((tag, idx) => (
              <span
                key={`tag-${idx}`}
                className="px-2 py-0.5 rounded-md bg-stone-800 border border-white/10 text-[10.5px] font-mono text-stone-300"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Synced Itinerary Quick Add */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-end">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleAddPlaceToSyncedTrip(place);
            }}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              addedToTripIds[place.id] || syncedTrip.stops.some((s) => s.directoryId === place.id)
                ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-300'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/30'
            }`}
          >
            {addedToTripIds[place.id] || syncedTrip.stops.some((s) => s.directoryId === place.id) ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isBm ? 'Dalam Itinerari' : 'In Itinerary'}</span>
              </>
            ) : (
              <>
                <Calendar className="w-3.5 h-3.5" />
                <span>{isBm ? '+ Tambah ke Itinerari' : '+ Add to Itinerary'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className={`fixed inset-0 z-[130] bg-slate-950 text-stone-100 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="portals" />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Header Bar — Standardized dark emerald frosted header */}
      <header className="shrink-0 bg-[#08130f]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 space-y-3 z-20">
        {/* Compact Top Controls Row */}
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          {subView !== 'main' ? (
            <button
              type="button"
              onClick={handleBackNavigation}
              className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 shadow-sm text-stone-200 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-0" />
          )}

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            {subView === 'main' && (
              <div className="inline-flex p-1 rounded-xl bg-stone-900 border border-white/10 shadow-sm text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setTopTab('discover')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    topTab === 'discover'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {isBm ? 'Teroka' : 'Discover'}
                </button>
                <button
                  type="button"
                  onClick={() => setTopTab('official')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    topTab === 'official'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {isBm ? 'Portal' : 'Portals'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 shadow-sm text-stone-200 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Full-Width Greeting & Page Heading — Always 100% visible on mobile & desktop */}
        <div className="max-w-5xl mx-auto space-y-0.5">
          <p className="text-xs sm:text-sm font-medium text-stone-400 leading-snug whitespace-normal break-words">
            {subView === 'main'
              ? `${isBm ? 'Hai' : 'Hi'}, ${
                  displayName || (isBm ? 'Pengembara Tanah Tinggi' : 'Highland Explorer')
                }`
              : subView === 'township_detail'
                ? `${isBm ? 'Pekan Cameron Highlands' : 'Cameron Highlands Township'}`
                : subView === 'all_townships'
                  ? `${isBm ? 'Semua 9 Pekan' : 'All 9 Townships'}`
                  : `${isBm ? 'Direktori Kategori' : 'Category Directory'}`}
          </p>
          <h2 className="no-mobile-clamp text-2xl sm:text-3xl font-heading font-black text-white leading-tight whitespace-normal break-words">
            {subView === 'main'
              ? topTab === 'official'
                ? isBm
                  ? 'Portal Rasmi'
                  : 'Official Portals'
                : isBm
                  ? 'Jom Teroka'
                  : "Let's Explore"
              : subView === 'township_detail'
                ? activeTownMeta.name
                : subView === 'all_townships'
                  ? isBm
                    ? '9 Pekan Tanah Tinggi'
                    : 'Highland Townships'
                  : isBm
                    ? activeCategoryDef.titleBm
                    : activeCategoryDef.title}
          </h2>
        </div>

        {/* Search Box with Autocomplete Dropdown (Visible in Main Discover & Category Directory views) */}
        {topTab === 'discover' && (subView === 'main' || subView === 'category_detail') && (
          <div ref={searchContainerRef} className="relative max-w-5xl mx-auto z-40">
            <div className="flex items-center gap-2 bg-stone-900/95 border border-white/15 shadow-sm focus-within:border-emerald-400 rounded-2xl px-3.5 py-2.5 transition-all">
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  if (searchQuery.trim().length > 0) setIsAutocompleteOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  setIsAutocompleteOpen(val.trim().length > 0);
                  setHighlightedIndex(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (isAutocompleteOpen) {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsAutocompleteOpen(false);
                      setHighlightedIndex(-1);
                    }
                    return;
                  }
                  if (!isAutocompleteOpen || autocompleteMatches.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      prev < autocompleteMatches.length - 1 ? prev + 1 : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      prev > 0 ? prev - 1 : autocompleteMatches.length - 1
                    );
                  } else if (e.key === 'Enter' && highlightedIndex >= 0) {
                    const target = autocompleteMatches[highlightedIndex];
                    if (target) {
                      e.preventDefault();
                      handleSelectSuggestion(target.item);
                    }
                  }
                }}
                role="combobox"
                aria-expanded={isAutocompleteOpen && debouncedQuery.trim().length > 0}
                aria-autocomplete="list"
                aria-controls="directory-search-suggestions"
                placeholder={
                  isBm
                    ? 'Cari kafe, stimbot, ladang, inap desa atau pekan...'
                    : 'Search cafes, steamboat, farms, homestays or towns...'
                }
                className="w-full bg-transparent text-sm text-white placeholder:text-stone-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="p-1 text-stone-400 hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {isAutocompleteOpen && debouncedQuery.trim().length > 0 && (
              <div
                id="directory-search-suggestions"
                role="listbox"
                className="absolute left-0 right-0 top-full mt-2 z-50 rounded-2xl bg-stone-950/98 backdrop-blur-xl border border-emerald-500/35 shadow-2xl overflow-hidden max-h-[60vh] overflow-y-auto"
              >
                {directorySearchResult.helperLine && (
                  <div className="px-3.5 py-2 bg-emerald-950/55 border-b border-emerald-500/20 flex items-center justify-between gap-2 text-[11px] text-emerald-200">
                    <span className="truncate">
                      {isBm
                        ? directorySearchResult.helperLine.labelBm
                        : directorySearchResult.helperLine.label}
                    </span>
                    {directorySearchResult.helperLine.kind === 'fuzzy' && (
                      <button
                        type="button"
                        onClick={() => {
                          const fix = directorySearchResult.helperLine!.suggestedTerm;
                          setSearchQuery(fix);
                          setDebouncedQuery(fix);
                        }}
                        className="shrink-0 font-bold text-emerald-300 hover:text-white underline cursor-pointer"
                      >
                        {isBm ? 'Guna' : 'Use'}
                      </button>
                    )}
                  </div>
                )}

                {autocompleteMatches.length === 0 ? (
                  <div className="px-4 py-4 text-center text-xs text-stone-300">
                    {isBm
                      ? `Tiada tempat sepadan ditemui untuk '${debouncedQuery}'`
                      : `No matching places found for '${debouncedQuery}'`}
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {autocompleteMatches.map((match, idx) => {
                      const p = match.item;
                      const isActive = idx === highlightedIndex;
                      const displayName = isBm && p.nameBm ? p.nameBm : p.name;
                      const catLabel = p.subCategory
                        ? getSubCategoryLabel(p.subCategory)
                        : p.category;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleSelectSuggestion(p)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                            isActive ? 'bg-emerald-500/15' : 'hover:bg-white/5'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-xs sm:text-sm font-semibold text-white truncate">
                              {renderHighlightedName(
                                displayName,
                                match.correction || debouncedQuery
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-stone-400 truncate">
                              <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span className="truncate">{p.township}</span>
                            </div>
                          </div>
                          <span className="shrink-0 px-2 py-0.5 rounded-lg bg-stone-900 border border-white/10 text-[10px] font-semibold text-emerald-300 whitespace-nowrap max-w-[140px] truncate">
                            {catLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Scrollable Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y pb-24"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {/* OFFICIAL PORTALS TAB */}
        {topTab === 'official' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
            {/* Featured Public Library Card: Perpustakaan Awam Daerah Cameron Highlands (PPAP) */}
            <div className="rounded-3xl bg-gradient-to-br from-emerald-950/90 via-stone-900/95 to-cyan-950/85 border border-emerald-500/35 p-5 sm:p-6 shadow-2xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                    <BookOpen className="w-3 h-3" />
                    <span>{isBm ? 'Perpustakaan Awam · PPAP' : 'Public Library · PPAP'}</span>
                  </span>
                  <h3 className="no-mobile-clamp font-heading font-black text-base sm:text-lg text-white leading-snug">
                    Perpustakaan Awam Daerah Cameron Highlands (Perbadanan Perpustakaan Awam Pahang / PPAP)
                  </h3>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Lokasi' : 'Location'}</span>
                  </div>
                  <p className="text-stone-100 font-semibold leading-relaxed">
                    Jalan Persiaran Camellia 3, Tanah Rata, 39000 Cameron Highlands, Pahang
                  </p>
                  <p className="text-[11px] text-stone-400">
                    {isBm
                      ? 'Berhampiran Masjid Abu Bakar / pusat bandar Tanah Rata (4.4718, 101.3755)'
                      : 'Near Masjid Abu Bakar / Tanah Rata town center (4.4718, 101.3755)'}
                  </p>
                </div>

                <div className="rounded-2xl bg-stone-950/75 border border-white/10 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Waktu Operasi' : 'Operating Hours'}</span>
                  </div>
                  <p className="text-stone-100 font-semibold leading-relaxed">
                    {isBm
                      ? 'Selasa – Jumaat: 9:00 PG – 5:00 PTG | Sabtu: 9:00 PG – 4:00 PTG | Tutup pada Ahad, Isnin & Cuti Umum'
                      : 'Tuesday – Friday: 9:00 AM – 5:00 PM | Saturday: 9:00 AM – 4:00 PM | Closed on Sunday, Monday & Public Holidays'}
                  </p>
                  <p className="text-[11px] text-amber-300/90 italic">
                    {isBm
                      ? 'Nota: Sila semak waktu perayaan atau cuti sekolah melalui portal rasmi.'
                      : 'Note: verify festive/school holiday hours via portal.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <a
                  href="https://www.u-pustaka.gov.my"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors shadow-lg"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Search Catalog / Extend Loan (u-Pustaka)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <a
                  href="https://www.pahanglibrary.gov.my"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-cyan-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Landmark className="w-3.5 h-3.5" />
                  <span>PPAP Pahang Portal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <a
                  href="https://www.google.com/maps/search/?api=1&query=4.4718,101.3755"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Google Maps</span>
                </a>

                <a
                  href="https://waze.com/ul?ll=4.4718,101.3755&navigate=yes"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Waze</span>
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OFFICIAL_PORTALS.map((portal) => (
                <div
                  key={portal.name}
                  className="bg-stone-900/90 rounded-2xl p-4 border border-white/10 shadow-lg flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-cyan-400">
                        {portal.type}
                      </span>
                      <Landmark className="w-4 h-4 text-stone-400 shrink-0" />
                    </div>
                    <h4 className="font-heading font-extrabold text-sm text-white">
                      {isBm && portal.nameBm ? portal.nameBm : portal.name}
                    </h4>
                    <p className="text-xs text-stone-300 leading-relaxed">
                      {isBm && portal.descriptionBm ? portal.descriptionBm : portal.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                    <a
                      href={`tel:${portal.phone.replace(/[^+\d]/g, '')}`}
                      className="inline-flex items-center gap-1 font-bold text-stone-300 hover:text-emerald-400"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{portal.phone}</span>
                    </a>
                    <a
                      href={portal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-cyan-400 hover:underline"
                    >
                      <span>{isBm ? 'Buka Portal' : 'Visit Site'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MAIN DISCOVER VIEW (Mockup Layout: Townships Carousel Top + Categorized Directory Bottom) */}
        {topTab === 'discover' && subView === 'main' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-6">
            {/* TOP SECTION: Horizontal Scrollable Township Carousel */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-heading font-extrabold text-base sm:text-lg text-white">
                  {isBm ? 'Pekan Tanah Tinggi (9)' : 'Highland Townships'}
                </h3>
                <button
                  type="button"
                  onClick={() => setSubView('all_townships')}
                  className="text-xs font-bold text-cyan-400 hover:text-cyan-300 cursor-pointer py-1 px-2"
                >
                  {isBm ? 'Lihat semua' : 'See all'}
                </button>
              </div>

              <div
                className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {orderedTownshipItems.map((town) => (
                  <button
                    key={town.name}
                    type="button"
                    onClick={() => {
                      setSelectedTownship(town.name);
                      setTownshipCategoryKey('food_beverages');
                      setTownshipSubFilter('all');
                      setShowFacilitiesBox(false);
                      setSubView('township_detail');
                    }}
                    className="relative w-[172px] sm:w-[200px] h-[228px] sm:h-[248px] shrink-0 snap-start rounded-[22px] overflow-hidden shadow-lg border border-white/15 group text-left cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <img
                      src={safeSrc(town.localImage, imgPortals)}
                      alt={town.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = imgPortals;
                      }}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/25 to-stone-950/15" />

                    <div className="absolute inset-x-3 bottom-3 space-y-1">
                      <h4 className="font-heading font-extrabold text-sm sm:text-base text-white leading-tight drop-shadow">
                        {town.name}
                      </h4>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-stone-200">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-cyan-300 shrink-0" />
                          <span className="truncate">{town.elevation}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-amber-300 shrink-0">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>{town.placeCount}</span>
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Quick Interactive Category Jump Bar */}
            <ScrollableCapsuleBar
              language={language}
              className="-mx-4 px-4 sm:mx-0 sm:px-0"
              ariaLabel={isBm ? 'Kategori Direktori' : 'Directory Categories'}
            >
              {EXPLORE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategoryKey(cat.id);
                    setActiveSubFilter('all');
                    setCategoryTownshipFilter('All');
                    setSubView('category_detail');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-stone-900/90 border border-white/10 hover:border-cyan-400/60 text-stone-200 text-xs font-bold shadow-sm shrink-0 snap-start cursor-pointer min-h-[44px] whitespace-nowrap"
                >
                  <span className={cat.accentText}>{cat.icon}</span>
                  <span>{isBm ? cat.titleBm : cat.title}</span>
                </button>
              ))}
            </ScrollableCapsuleBar>

            {/* BOTTOM SECTION: Categorized Directory Feeds */}
            <div className="space-y-6">
              {EXPLORE_CATEGORIES.map((cat) => {
                const matching = searchFilteredPlaces.filter((p) =>
                  cat.mainCategories.includes(p.category)
                );
                if (matching.length === 0 && searchQuery.trim()) return null;

                return (
                  <section key={cat.id} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-xl ${cat.accentBg} ${cat.accentText} flex items-center justify-center shrink-0`}
                        >
                          {cat.icon}
                        </span>
                        <h3 className="font-heading font-extrabold text-base text-white truncate">
                          {isBm ? cat.titleBm : cat.title}
                        </h3>
                        <span className="text-xs font-bold text-stone-400 tabular-nums">
                          ({matching.length})
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {cat.id === 'stays_homestays' && onOpenAccommodation && (
                          <button
                            type="button"
                            onClick={onOpenAccommodation}
                            className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
                          >
                            {isBm ? 'Tempah Bilik' : 'Lock Room'}
                          </button>
                        )}
                        {cat.id === 'transport_rentals' && onOpenMotorbike && (
                          <button
                            type="button"
                            onClick={onOpenMotorbike}
                            className="text-[11px] font-bold text-cyan-400 hover:underline cursor-pointer"
                          >
                            {isBm ? 'Sewa Motor' : 'Rent Motorbike'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCategoryKey(cat.id);
                            setActiveSubFilter('all');
                            setCategoryTownshipFilter('All');
                            setSubView('category_detail');
                          }}
                          className="text-xs font-bold text-cyan-400 hover:text-cyan-300 cursor-pointer py-1 px-1.5"
                        >
                          {isBm ? 'Lihat semua' : 'See all'}
                        </button>
                      </div>
                    </div>

                    {matching.length === 0 ? (
                      <div className="bg-stone-900/90 rounded-2xl p-4 border border-white/10 text-xs text-stone-400">
                        {isBm ? 'Tiada penyenaraian ditemui.' : 'No listings available in this category yet.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {matching.slice(0, 3).map(renderPlaceRowCard)}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </div>
        )}

        {/* ALL TOWNSHIPS FULL GRID ("See all" from Townships Carousel) */}
        {topTab === 'discover' && subView === 'all_townships' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            {orderedTownshipItems.map((town, index) => (
              <button
                key={town.name}
                type="button"
                onClick={() => {
                  setSelectedTownship(town.name);
                  setTownshipCategoryKey('food_beverages');
                  setTownshipSubFilter('all');
                  setShowFacilitiesBox(false);
                  setSubView('township_detail');
                }}
                className="relative h-[210px] sm:h-[235px] rounded-[22px] overflow-hidden shadow-lg border border-white/15 text-left group cursor-pointer active:scale-[0.98] transition-transform"
              >
                <img
                  src={safeSrc(town.localImage, imgPortals)}
                  alt={town.name}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/30 to-transparent" />
                <div className="absolute top-3 left-3 w-6 h-6 rounded-full bg-stone-950/85 text-white border border-white/20 text-[11px] font-black flex items-center justify-center shadow">
                  {index + 1}
                </div>
                <div className="absolute inset-x-3 bottom-3 space-y-1">
                  <h4 className="font-heading font-extrabold text-sm sm:text-base text-white leading-tight">
                    {town.name}
                  </h4>
                  <p className="text-[11px] text-stone-300 line-clamp-1">{town.vibe}</p>
                  <div className="flex items-center justify-between text-[11px] text-stone-200 pt-0.5">
                    <span>{town.elevation}</span>
                    <span className="font-bold text-amber-300">
                      {town.placeCount} {isBm ? 'tempat' : 'places'}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* TOWNSHIP DETAIL PAGE */}
        {topTab === 'discover' && subView === 'township_detail' && (
          <div className="max-w-5xl mx-auto pb-12">
            {/* Hero Image Banner */}
            <div className="relative h-52 sm:h-64 overflow-hidden bg-stone-900">
              <img
                src={safeSrc(activeTownMeta.localImage, imgPortals)}
                alt={activeTownMeta.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/95 via-stone-950/40 to-transparent" />
              <div className="absolute inset-x-4 sm:inset-x-6 bottom-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-white">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-cyan-300 font-bold">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{activeTownMeta.elevation}</span>
                    <span>·</span>
                    <span>{activeTownMeta.vibe}</span>
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-heading font-black leading-tight">
                    {activeTownMeta.name}
                  </h3>
                  <p className="text-xs text-stone-200 max-w-xl line-clamp-2">
                    {isBm && activeTownMeta.descriptionBm
                      ? activeTownMeta.descriptionBm
                      : activeTownMeta.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowFacilitiesBox((v) => !v)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-900/95 hover:bg-stone-800 border border-white/15 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>
                    {showFacilitiesBox
                      ? isBm
                        ? 'Tutup Kemudahan'
                        : 'Hide Facilities'
                      : isBm
                        ? 'Kemudahan Asas'
                        : 'Town Facilities'}
                  </span>
                </button>
              </div>
            </div>

            <div className="px-4 sm:px-6 pt-4 space-y-4">
              {/* Collapsible Township Essential Facilities (Preserved from Hub) */}
              {showFacilitiesBox && (
                <div className="bg-stone-900/90 rounded-2xl p-4 border border-white/10 shadow-lg grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Hospital className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-white block">
                        {isBm ? 'Klinik / Hospital' : 'Clinic / Hospital'}
                      </span>
                      <span className="text-stone-400">{activeTownMeta.hospital}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Siren className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-white block">
                        {isBm ? 'Balai Polis' : 'Police Station'}
                      </span>
                      <span className="text-stone-400">{activeTownMeta.police}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Fuel className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-white block">
                        {isBm ? 'Stesen Minyak' : 'Petrol Station'}
                      </span>
                      <span className="text-stone-400">{activeTownMeta.gasStation}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Droplets className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-white block">
                        {isBm ? 'Tandas Awam' : 'Public Restroom'}
                      </span>
                      <span className="text-stone-400">{activeTownMeta.publicToilet}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Category Tabs Inside Selected Township */}
              <ScrollableCapsuleBar
                language={language}
                showHintOnMount={false}
                ariaLabel={isBm ? 'Tab Kategori Pekan' : 'Township Category Tabs'}
              >
                {EXPLORE_CATEGORIES.map((cat) => {
                  const isActive = townshipCategoryKey === cat.id;
                  const countInTown = places.filter(
                    (p) => p.township === selectedTownship && cat.mainCategories.includes(p.category)
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setTownshipCategoryKey(cat.id);
                        setTownshipSubFilter('all');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold border shrink-0 snap-start transition-all cursor-pointer min-h-[44px] whitespace-nowrap ${
                        isActive
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : 'bg-stone-900 text-stone-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{isBm ? cat.titleBm : cat.title}</span>
                      <span className={`text-[11px] tabular-nums ${isActive ? 'text-emerald-100' : 'text-stone-400'}`}>
                        ({countInTown})
                      </span>
                    </button>
                  );
                })}
              </ScrollableCapsuleBar>

              {/* Dynamic Granular Subcategory Filter Chips */}
              {townshipSubFiltersList.length > 1 && (
                <div className="flex flex-wrap gap-1.5 sm:gap-2 pb-1">
                  {townshipSubFiltersList.map((sub) => {
                    const isSubActive = townshipSubFilter === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setTownshipSubFilter(sub.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer min-h-[34px] inline-flex items-center gap-1.5 ${
                          isSubActive
                            ? 'bg-cyan-600 text-white border-cyan-500'
                            : 'bg-stone-900 text-stone-300 border-white/10 hover:border-cyan-400/60'
                        }`}
                      >
                        <span>{isBm ? sub.labelBm : sub.label}</span>
                        <span className={`text-[10px] tabular-nums ${isSubActive ? 'text-cyan-100' : 'text-stone-400'}`}>
                          ({sub.count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Places Listed Inside This Township */}
              {townshipDetailPlaces.length === 0 ? (
                <div className="bg-stone-900/90 rounded-2xl p-6 border border-white/10 text-center space-y-2">
                  <p className="text-sm font-bold text-stone-200">
                    {isBm
                      ? `Tiada tempat untuk kategori ini di ${selectedTownship} buat masa ini.`
                      : `No listings in this category for ${selectedTownship} yet.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategoryKey(townshipCategoryKey);
                      setActiveSubFilter('all');
                      setCategoryTownshipFilter('All');
                      setSubView('category_detail');
                    }}
                    className="text-xs font-bold text-cyan-400 hover:underline cursor-pointer"
                  >
                    {isBm ? 'Lihat semua pekan untuk kategori ini' : 'Browse all townships for this category'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {townshipDetailPlaces.map(renderPlaceRowCard)}
                </div>
              )}
            </div>
          </div>
        )}

        {/* CATEGORY DIRECTORY PAGE ("See all" from Category Section or Mega Menu) */}
        {topTab === 'discover' && subView === 'category_detail' && (
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 space-y-4">
            {/* Category Switcher Strip */}
            <ScrollableCapsuleBar
              language={language}
              showHintOnMount={false}
              ariaLabel={isBm ? 'Penukar Kategori' : 'Category Switcher'}
            >
              {EXPLORE_CATEGORIES.map((cat) => {
                const isSelected = cat.id === activeCategoryKey;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveCategoryKey(cat.id);
                      setActiveSubFilter('all');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold border shrink-0 snap-start transition-all cursor-pointer min-h-[44px] whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : 'bg-stone-900 text-stone-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{isBm ? cat.titleBm : cat.title}</span>
                  </button>
                );
              })}
            </ScrollableCapsuleBar>

            {/* Township Dropdown + All Individual Granular Subcategory Filter Chips */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
              <div className="flex flex-wrap gap-1.5 sm:gap-2 pb-1 flex-1">
                {activeSubFiltersList.map((sub) => {
                  const isActive = activeSubFilter === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveSubFilter(sub.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer min-h-[36px] inline-flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-cyan-600 text-white border-cyan-500 shadow-xs'
                          : 'bg-stone-900 text-stone-300 border-white/10 hover:border-cyan-400/60'
                      }`}
                    >
                      <span>{isBm ? sub.labelBm : sub.label}</span>
                      <span className={`text-[10px] tabular-nums ${isActive ? 'text-cyan-100' : 'text-stone-400'}`}>
                        ({sub.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Filter className="w-4 h-4 text-stone-400 shrink-0" />
                <select
                  value={categoryTownshipFilter}
                  onChange={(e) => setCategoryTownshipFilter(e.target.value)}
                  aria-label="Filter by Township"
                  className="bg-stone-900 border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-stone-100 outline-none focus:border-emerald-400 min-h-[40px]"
                >
                  <option value="All">{isBm ? 'Semua Pekan (9)' : 'All Townships (9)'}</option>
                  {ORDERED_9_TOWNSHIPS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Filtered Category Listings */}
            {categoryDetailPlaces.length === 0 ? (
              <div className="bg-stone-900/90 rounded-2xl p-8 border border-white/10 text-center space-y-2">
                <p className="text-sm font-bold text-stone-200">
                  {isBm
                    ? 'Tiada penyenaraian yang sepadan dengan penapis anda.'
                    : 'No places matched your current filters.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubFilter('all');
                    setCategoryTownshipFilter('All');
                    setSearchQuery('');
                  }}
                  className="text-xs font-bold text-cyan-400 hover:underline cursor-pointer"
                >
                  {isBm ? 'Set semula penapis' : 'Reset filters'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {categoryDetailPlaces.map(renderPlaceRowCard)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* MASJID FULL-PAGE DETAIL VIEW */}
      {activeDetailPlace && isMasjidPlace(activeDetailPlace) && (
        <MasjidDetailFullPage
          place={activeDetailPlace}
          language={language}
          onBack={() => setActiveDetailPlace(null)}
          isBookmarked={bookmarkedIds.includes(activeDetailPlace.id)}
          onToggleBookmark={onToggleBookmark}
          onAddToItinerary={handleAddPlaceToSyncedTrip}
          isInItinerary={
            Boolean(addedToTripIds[activeDetailPlace.id]) ||
            syncedTrip.stops.some((s) => s.directoryId === activeDetailPlace.id)
          }
          onSelectPlaceForMap={(target) => {
            setActiveDetailPlace(null);
            onClose();
            onSelectPlaceForMap(target);
          }}
        />
      )}

      {/* PLACE DETAIL MODAL SHEET (Displays 100% of Admin Data for non-Masjid places) */}
      {activeDetailPlace && !isMasjidPlace(activeDetailPlace) && (
        <div className="fixed inset-0 z-[160] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-xl bg-stone-900 text-stone-100 border border-white/15 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
            <div className="relative h-52 sm:h-60 bg-stone-950 shrink-0">
              <img
                src={safeSrc(activeDetailPlace.imageUrl, getPlaceFallbackImage(activeDetailPlace.category))}
                alt={activeDetailPlace.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = getPlaceFallbackImage(activeDetailPlace.category);
                }}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/95 via-stone-950/35 to-black/30" />
              <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                {activeDetailPlace.elevation && (
                  <span className="px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md text-[11px] font-mono font-bold text-emerald-300 border border-white/15">
                    {activeDetailPlace.elevation}
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md text-[11px] font-bold text-cyan-300 border border-white/15">
                  {getSubCategoryLabel(activeDetailPlace.subCategory)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveDetailPlace(null)}
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/70 text-white border border-white/15 flex items-center justify-center hover:bg-black/90 cursor-pointer"
                aria-label="Close detail"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 text-white space-y-1">
                <h3 className="text-lg sm:text-xl font-heading font-black leading-snug break-words">
                  {isBm && activeDetailPlace.nameBm ? activeDetailPlace.nameBm : activeDetailPlace.name}
                </h3>
                {activeDetailPlace.nameBm &&
                  activeDetailPlace.nameBm.trim() !== activeDetailPlace.name.trim() && (
                    <p className="text-xs text-stone-300 break-words">
                      {isBm ? activeDetailPlace.name : activeDetailPlace.nameBm}
                    </p>
                  )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-200">
                  <MapPin className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span className="font-semibold">{activeDetailPlace.township}</span>
                  <span>·</span>
                  {activeDetailPlace.reviewsCount > 0 && activeDetailPlace.rating > 0 ? (
                    <>
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400 shrink-0" />
                      <span className="font-bold tabular-nums">
                        {activeDetailPlace.rating.toFixed(1)} ({activeDetailPlace.reviewsCount})
                      </span>
                    </>
                  ) : (
                    <span className="text-stone-300 font-medium">
                      {isBm ? 'Baharu · Belum ada penilaian' : 'New / No ratings yet'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-sm">
              {/* Operational Badges & Status Indicators */}
              <div className="space-y-2">
                <OperationalStatusBadges
                  realTimeStatus={activeDetailPlace.realTimeStatus}
                  isClosed={!isCurrentlyOpen(activeDetailPlace.operatingHours)}
                  diyHarvestStatus={activeDetailPlace.diyHarvestStatus}
                  parkingStatus={activeDetailPlace.parkingStatus}
                  roomAvailabilityStatus={activeDetailPlace.roomAvailabilityStatus}
                  language={language}
                />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(activeDetailPlace.priceRange || activeDetailPlace.isFree) && (
                    <span className="px-2.5 py-1 rounded-lg bg-amber-950/70 border border-amber-500/35 text-amber-300 font-bold">
                      {activeDetailPlace.priceRange || (isBm ? 'Masuk Percuma' : 'Free Admission')}
                    </span>
                  )}
                  {(activeDetailPlace.totalBays !== undefined || activeDetailPlace.availableBays !== undefined) && (
                    <span className="px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 font-mono font-semibold">
                      {isBm ? 'Petak Parkir: ' : 'Parking Bays: '}
                      {activeDetailPlace.availableBays !== undefined ? `${activeDetailPlace.availableBays} ${isBm ? 'kosong' : 'available'}` : ''}
                      {activeDetailPlace.availableBays !== undefined && activeDetailPlace.totalBays !== undefined ? ' / ' : ''}
                      {activeDetailPlace.totalBays !== undefined ? `${activeDetailPlace.totalBays} ${isBm ? 'jumlah' : 'total'}` : ''}
                    </span>
                  )}
                  {activeDetailPlace.includeInPlanner && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/30 text-emerald-300 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Aktif Dalam Perancang Jadual' : 'Included in Itinerary Planner'}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Bilingual Descriptions */}
              <div className="space-y-1.5">
                <p className="text-stone-200 leading-relaxed text-xs sm:text-sm break-words">
                  {isBm && activeDetailPlace.descriptionBm
                    ? activeDetailPlace.descriptionBm
                    : activeDetailPlace.description}
                </p>
                {activeDetailPlace.descriptionBm &&
                  activeDetailPlace.description &&
                  activeDetailPlace.descriptionBm.trim() !== activeDetailPlace.description.trim() && (
                    <p className="text-stone-400 leading-relaxed text-xs italic break-words">
                      {isBm ? activeDetailPlace.description : activeDetailPlace.descriptionBm}
                    </p>
                  )}
              </div>

              {/* Complete Admin Metadata Panel */}
              <div className="space-y-2.5 text-xs text-stone-300 bg-stone-950/85 rounded-2xl p-3.5 border border-white/10">
                <div className="flex items-start gap-2">
                  <Building2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-stone-400 font-bold block">
                      {isBm ? 'Alamat & Lokasi' : 'Address & Location'}
                    </span>
                    <span className="text-stone-100 break-words">
                      {activeDetailPlace.location || `${activeDetailPlace.township}, Cameron Highlands`}
                    </span>
                  </div>
                </div>

                {activeDetailPlace.coordinates && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-cyan-300">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        GPS: {Number(activeDetailPlace.coordinates.lat).toFixed(5)},{' '}
                        {Number(activeDetailPlace.coordinates.lng).toFixed(5)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={
                          activeDetailPlace.googleMapsUrl ||
                          `https://www.google.com/maps/search/?api=1&query=${activeDetailPlace.coordinates.lat},${activeDetailPlace.coordinates.lng}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-300 font-bold text-[11px] hover:bg-sky-500/25 inline-flex items-center gap-1"
                      >
                        <span>Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={
                          activeDetailPlace.wazeUrl ||
                          `https://waze.com/ul?ll=${activeDetailPlace.coordinates.lat},${activeDetailPlace.coordinates.lng}&navigate=yes`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 font-bold text-[11px] hover:bg-indigo-500/25 inline-flex items-center gap-1"
                      >
                        <span>Waze</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                )}

                {(activeDetailPlace.contact || activeDetailPlace.whatsappNumber) && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-white/5">
                    {activeDetailPlace.contact && (
                      <a
                        href={`tel:${activeDetailPlace.contact.replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1.5 font-bold text-cyan-400 hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span>{activeDetailPlace.contact}</span>
                      </a>
                    )}
                    {activeDetailPlace.whatsappNumber && (
                      <a
                        href={`https://wa.me/${activeDetailPlace.whatsappNumber.replace(/[^\d]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-bold text-emerald-400 hover:underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>WhatsApp: {activeDetailPlace.whatsappNumber}</span>
                      </a>
                    )}
                  </div>
                )}

                {(activeDetailPlace.checkIn || activeDetailPlace.checkOut) && (
                  <div className="flex items-center gap-2 pt-1 border-t border-white/5 font-mono text-sky-300">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      {isBm ? 'Daftar Masuk:' : 'Check-in:'} {activeDetailPlace.checkIn || '-'} ·{' '}
                      {isBm ? 'Daftar Keluar:' : 'Check-out:'} {activeDetailPlace.checkOut || '-'}
                    </span>
                  </div>
                )}

                {activeDetailPlace.recommendedAlternative && (
                  <div className="pt-1 border-t border-white/5 text-amber-300 break-words">
                    <span className="font-bold">{isBm ? 'Nota / Laluan Alternatif: ' : 'Visitor Note / Advisory: '}</span>
                    <span>{activeDetailPlace.recommendedAlternative}</span>
                  </div>
                )}

                {activeDetailPlace.evChargers && activeDetailPlace.evChargers.length > 0 && (
                  <div className="pt-1 border-t border-white/5 space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-cyan-400 font-bold flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Pengecas EV Tersedia' : 'EV Chargers Available'}</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDetailPlace.evChargers.map((ev, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md bg-cyan-950/70 border border-cyan-500/30 text-[11px] font-mono text-cyan-200"
                        >
                          {ev.operator ? `${ev.operator} · ` : ''}
                          {ev.type} {ev.powerKw}kW
                          {ev.plugType ? ` (${ev.plugType})` : ''}
                          {ev.available !== undefined && ev.total !== undefined
                            ? ` · ${ev.available}/${ev.total}`
                            : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Operating Hours & Full 7-Day Weekly Schedule */}
              <div className="bg-stone-950/85 rounded-2xl p-3.5 border border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4" />
                    <span>{isBm ? 'Waktu Operasi' : 'Operating Hours'}</span>
                  </span>
                  <span className="font-mono text-stone-200">
                    {activeDetailPlace.operatingHours?.isOpen24Hours
                      ? isBm
                        ? 'Dibuka 24 Jam'
                        : 'Open 24 Hours'
                      : activeDetailPlace.operatingHours?.isOpen === false
                        ? isBm
                          ? 'Ditutup'
                          : 'Closed'
                        : activeDetailPlace.operatingHours?.from && activeDetailPlace.operatingHours?.to
                          ? `${activeDetailPlace.operatingHours.from} – ${activeDetailPlace.operatingHours.to}`
                          : isBm
                            ? 'Dibuka'
                            : 'Open'}
                  </span>
                </div>

                {activeDetailPlace.operatingHours?.weeklySchedule &&
                  activeDetailPlace.operatingHours.weeklySchedule.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t border-white/10">
                      {activeDetailPlace.operatingHours.weeklySchedule.map((day) => {
                        const isToday = day.day === getTodayDayName();
                        return (
                          <div
                            key={day.day}
                            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-mono border ${
                              isToday
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 font-bold'
                                : 'bg-stone-900/80 border-white/5 text-stone-300'
                            }`}
                          >
                            <span>{day.day.slice(0, 3)}</span>
                            {day.isOpen ? (
                              <span>
                                {formatTimeTo12Hour(day.from)} – {formatTimeTo12Hour(day.to)}
                              </span>
                            ) : (
                              <span className="text-rose-400 font-bold">
                                {isBm ? 'TUTUP' : 'CLOSED'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
              </div>

              {/* Dietary Tags & All Custom Tags */}
              {((activeDetailPlace.dietaryTags && activeDetailPlace.dietaryTags.length > 0) ||
                (activeDetailPlace.tags && activeDetailPlace.tags.length > 0)) && (
                <div className="flex flex-wrap gap-1.5">
                  {activeDetailPlace.dietaryTags?.map((dt) => (
                    <span
                      key={`detail-diet-${dt}`}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-bold text-emerald-300 uppercase"
                    >
                      {dt.replace(/_/g, ' ')}
                    </span>
                  ))}
                  {activeDetailPlace.tags?.map((tag, i) => (
                    <span
                      key={`detail-tag-${i}`}
                      className="px-2.5 py-1 rounded-lg bg-stone-800 border border-white/10 text-xs font-mono text-stone-200"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Verified User Star Rating (Firestore /places/{placeId}/ratings/{uid}) */}
              <PlaceRatingWidget
                placeId={activeDetailPlace.id}
                userId={userId || null}
                initialStars={userRating?.stars ?? 0}
                initialComment={userRating?.comment ?? ''}
                lang={language}
                onSaved={handleRatingSaved}
                onSignInClick={onOpenSignIn}
              />

              {/* Visitor Reviews & Rating Section */}
              <form
                onSubmit={handleSubmitDirectoryReview}
                className="bg-stone-950/85 rounded-2xl p-3.5 border border-white/10 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-400">
                    {isBm ? 'Ulasan & Penilaian Pelawat' : 'Visitor Reviews & Ratings'}
                  </span>
                  <span className="text-[11px] text-stone-400 tabular-nums">
                    {detailReviews.length} {isBm ? 'ulasan' : 'reviews'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-stone-300 font-semibold">
                    {isBm ? 'Penilaian Anda:' : 'Your Rating:'}
                  </span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRatingInput(star)}
                      className={`text-base cursor-pointer ${
                        star <= reviewRatingInput ? 'text-amber-400' : 'text-stone-600'
                      }`}
                      aria-label={`Rate ${star} stars`}
                    >
                      ★
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={reviewAuthorInput}
                  onChange={(e) => setReviewAuthorInput(e.target.value)}
                  placeholder={isBm ? 'Nama anda (pilihan)' : 'Your name (optional)'}
                  className="w-full px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-emerald-500"
                />
                <textarea
                  rows={2}
                  value={reviewCommentInput}
                  onChange={(e) => setReviewCommentInput(e.target.value)}
                  placeholder={isBm ? 'Kongsi pengalaman anda...' : 'Share your stay or visit experience...'}
                  className="w-full px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-700 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-emerald-500 resize-none"
                />
                <button
                  type="submit"
                  disabled={!reviewCommentInput.trim() || isSubmittingReview}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-bold text-xs cursor-pointer transition-colors"
                >
                  {isSubmittingReview
                    ? isBm ? 'Menyimpan...' : 'Submitting...'
                    : isBm ? 'Hantar Ulasan' : 'Submit Review'}
                </button>

                {detailReviews.length > 0 ? (
                  <div className="space-y-1.5 pt-2 border-t border-white/10 max-h-32 overflow-y-auto">
                    {detailReviews.map((rev) => (
                      <div key={rev.id} className="p-2 rounded-xl bg-stone-900/90 border border-white/5 space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-stone-200">{rev.authorName}</span>
                          <span className="text-amber-400 font-mono font-bold">★ {rev.rating}</span>
                        </div>
                        <p className="text-[11px] text-stone-300">{rev.comment}</p>
                        <div className="text-[9.5px] text-stone-500 font-mono">{rev.timestamp}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-stone-400 italic text-center pt-1">
                    {isBm ? 'Tiada ulasan lagi. Jadilah yang pertama menilai!' : 'No ratings yet. Be the first to leave a review!'}
                  </p>
                )}
              </form>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddPlaceToSyncedTrip(activeDetailPlace)}
                  className={`flex-1 min-h-[46px] px-3 rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow cursor-pointer transition-colors ${
                    addedToTripIds[activeDetailPlace.id] ||
                    syncedTrip.stops.some((s) => s.directoryId === activeDetailPlace.id)
                      ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {addedToTripIds[activeDetailPlace.id] ||
                  syncedTrip.stops.some((s) => s.directoryId === activeDetailPlace.id) ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isBm ? 'Dalam Itinerari' : 'In Itinerary'}</span>
                    </>
                  ) : (
                    <>
                      <Calendar className="w-4 h-4" />
                      <span>{isBm ? 'Tambah ke Itinerari' : 'Add to Itinerary'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = activeDetailPlace;
                    setActiveDetailPlace(null);
                    onClose();
                    onSelectPlaceForMap(target);
                  }}
                  className="flex-1 min-h-[46px] px-3 rounded-2xl bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
                >
                  <Navigation className="w-4 h-4" />
                  <span>{isBm ? 'Lihat di Peta' : 'View On Map'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(activeDetailPlace.id)}
                  className="min-h-[46px] px-4 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      bookmarkedIds.includes(activeDetailPlace.id)
                        ? 'fill-rose-500 text-rose-500'
                        : 'text-stone-300'
                    }`}
                  />
                  <span>{isBm ? 'Simpan' : 'Save'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
