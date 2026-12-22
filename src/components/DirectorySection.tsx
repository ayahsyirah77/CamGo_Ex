/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Place, MainCategory, SubCategory, Township, Language } from '../types';
import { firebaseService } from '../services/firebase';
import { getTranslation } from '../services/i18n';
import {
  isCurrentlyOpen,
  formatTimeTo12Hour,
  getTodayDaySchedule,
  getTodayDayName,
} from '../utils/highlandLogic';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import {
  Compass,
  Search,
  MapPin,
  Clock,
  Bookmark,
  Sparkles,
  ArrowUpRight,
  Filter,
  Wrench,
  KeyRound,
  Truck,
  Car,
  ShoppingBag,
  HeartPulse,
  Trees,
  X,
  Calendar,
  Layers,
  RotateCcw,
  BedDouble,
  ArrowRight,
  BatteryCharging,
  FileText,
  Smartphone,
  Cpu,
  Camera,
} from 'lucide-react';
import { OperationalStatusBadges } from './OperationalStatusBadges';
import { ScrollableCapsuleBar } from './ScrollableCapsuleBar';
import { MasjidDetailFullPage, isMasjidPlace } from './MasjidDetailFullPage';

export const SUB_CATEGORY_LABELS: Record<string, string> = {
  // Food & Beverages
  dining: 'Restaurants & Dining',
  steamboats: 'Steamboat',
  cafes: 'Cafes & Bakeries',
  cake_shop_bakery: 'Cake Shop & Bakery',
  tea_houses: 'Tea Houses',
  night_markets_street: 'Night Markets & Street Food',
  bars_nightlife: 'Bars & Nightlife',
  // Travel & Tourism
  attractions_sightseeing: 'Attractions & Sightseeing',
  agrotourism_farms: 'Agrotourism & Farms',
  outdoor_adventure: 'Outdoor & Adventure',
  tour_agencies_guides: 'Tour Agencies & Guides',
  // Accommodation
  hotels_resorts: 'Hotels & Resorts',
  guesthouses: 'Guesthouses',
  chalets: 'Chalets',
  hostels_roomstay: 'Hostels / Roomstay',
  homestay: 'Homestays',
  homestay_apartment: 'Homestay (Apartment)',
  homestay_landed: 'Homestay (Landed)',
  camping_glamping: 'Camping & Glamping',
  jungle_lodge: 'Jungle Lodge',
  // Transport
  auto_repair_roadside: 'Auto Repair & Roadside',
  motor_shop_repair: 'Motor Shop & Motor Repair',
  tyre_shop: 'Tyre Shop',
  car_battery_shop: 'Car Battery Shop',
  car_bike_rentals: 'Car & Bike Rentals',
  taxi_ehailing: 'Taxi & E-Hailing',
  fuel_ev_charging: 'Fuel & EV Charging',
  // Local Services
  clinic_hospital: 'Clinic / Hospital',
  health_wellness: 'Health & Wellness',
  banking_financial: 'Banking & Financial',
  logistics_freight: 'Logistics & Freight',
  property_real_estate: 'Property & Real Estate',
  event_business_support: 'Event & Business Support',
  public_toilets_restrooms: 'Public Toilets & Restrooms',
  parking: 'Parking',
  // Shopping & Local Produce
  fresh_markets_produce: 'Fresh Markets & Produce',
  souvenirs_handicrafts: 'Souvenirs & Handicrafts',
  convenience_groceries: 'Convenience & Groceries',
  retail_apparel: 'Retail & Apparel',
  hardware_store: 'Hardware Store',
  lighting_store: 'Lighting Store',
  furniture: 'Furniture',
  telecommunication: 'Telecommunication',
  gadgets: 'Gadgets',
  // Services & Utilities
  plumbing_electrical: 'Plumbing & Electrical',
  locksmith_access: 'Locksmith & Access Services',
  carpentry_construction: 'Carpentry & Construction',
  pest_control: 'Pest Control & Fumigation',
  laundry_dry_cleaning: 'Laundry & Dry Cleaning',
  housekeeping_maid: 'Housekeeping & Maid Services',
  cooking_gas_delivery: 'Cooking Gas Delivery',
  shoe_repair_cobbler: 'Shoe Repair / Cobbler',
  tailor: 'Tailor',
  caretaker_babysitter: 'Caretaker / Babysitter',
  photography_studio: 'Photography Studio',
  // Masjid & Surau
  masjid_surau: 'Mosques & Prayer Halls',
  jumaat_masjid: 'Masjid (Jumaat)',
  other_surau: 'Surau',
  // Place of Worship
  buddhist_taoist_temple: 'Buddhist & Taoist Temple',
  hindu_temple: 'Hindu Temple',
  christian_church: 'Church & Chapel',
  sikh_gurdwara: 'Gurdwara Sahib',
  other_place_of_worship: 'Other Place of Worship',
  places_of_worship: 'Places of Worship',
  // Legacy & Business Taxonomy Labels
  agritourism_plantations: 'Tea Plantations & Agro Farms',
  floral_sanctuary: 'Floral & Lavender Gardens',
  eco_adventure: 'Eco Adventure & Trails',
  culture_history: 'Culture & Heritage',
  tours_nature: 'Nature & Guided Tours',
  transport_rental: 'Transport Rental',
  automotive_repair: 'Automotive Repair',
  locksmith_hardware: 'Locksmith & Hardware',
  logistics_delivery: 'Logistics & Delivery',
  convenience_wellness: 'Convenience & Wellness',
  retail_products: 'Retail & Products',
  recreation_leisure: 'Recreation & Leisure',
  fb_restaurants_cafes: 'Restaurants & Cafes',
  fb_fast_food: 'Fast Food & Quick Service',
  fb_bakeries: 'Bakeries & Confectionery',
  fb_cloud_kitchens: 'Cloud Kitchens',
  fb_food_trucks: 'Food Trucks & Street Carts',
  fb_beverage_boba: 'Specialty Beverages & Tea',
  fb_catering: 'Event Catering',
  retail_fashion: 'Fashion & Apparel Retail',
  retail_electronics: 'Electronics & Tech Retail',
  retail_home_furniture: 'Home & Furniture Retail',
  retail_groceries_produce: 'Groceries & Fresh Produce',
  retail_beauty_skincare: 'Beauty & Skincare',
  retail_books_stationery: 'Books & Stationery',
  retail_auto_parts: 'Auto Parts & Accessories',
  realestate_residential: 'Residential Property',
  realestate_vacation_homestay: 'Vacation Homestay',
  realestate_vacation_homestay_landed: 'Homestay (Landed)',
  realestate_vacation_homestay_apartment: 'Homestay (Apartment)',
  realestate_vacation_homestay_terrace: 'Homestay (Double-Storey Terrace)',
  realestate_commercial: 'Commercial Property',
  realestate_agritourism_farm: 'Agritourism Stay & Farm',
  rental_car_van: 'Car & Van Rental',
  rental_motorcycle_scooter: 'Motorcycle & Scooter Rental',
  rental_powersports_marine: 'ATV & Powersports Rental',
  rental_heavy_machinery: 'Heavy Machinery Rental',
  rental_photo_audio: 'Photo & Audio Equipment Rental',
  services_home_carpentry: 'Home Repair & Carpentry',
  services_cleaning_pest: 'Cleaning & Pest Control',
  services_auto_repair: 'Auto Repair & Workshop',
  services_it_software: 'IT & Software Services',
  services_consulting: 'Consulting & Advisory',
  services_photo_events: 'Photography & Events',
  services_surprise_delivery: 'Surprise Delivery',
  services_surprise_planner: 'Surprise & Event Planner',
  tourism_tours_packages: 'Tours & Excursion Packages',
  tourism_ticketing_attractions: 'Ticketing & Attractions',
  tourism_event_venues: 'Event Spaces & Venues',
  tourism_agritourism_farm: 'Agritourism & Farm Tours',
};

export function getSubCategoryLabel(subCategoryKey?: string): string {
  if (!subCategoryKey) return 'General';
  if (SUB_CATEGORY_LABELS[subCategoryKey]) {
    return SUB_CATEGORY_LABELS[subCategoryKey];
  }
  return subCategoryKey
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

interface DirectorySectionProps {
  places: Place[];
  language: Language;
  selectedCategory: MainCategory;
  selectedSubCategory?: SubCategory;
  onSelectCategory: (cat: MainCategory, sub?: SubCategory) => void;
  onSelectPlaceForMap: (place: Place) => void;
  bookmarkedIds: string[];
  onToggleBookmark: (placeId: string) => void;
  initialTownship?: Township | 'all';
}

export const DirectorySection: React.FC<DirectorySectionProps> = ({
  places,
  language,
  selectedCategory,
  selectedSubCategory,
  onSelectCategory,
  onSelectPlaceForMap,
  bookmarkedIds,
  onToggleBookmark,
  initialTownship = 'all',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTown, setSelectedTown] = useState<Township | 'all'>(initialTownship);
  const [selectedPlacePopup, setSelectedPlacePopup] = useState<Place | null>(null);
  const [scheduleModalPlace, setScheduleModalPlace] = useState<Place | null>(null);

  const [currentCategory, setCurrentCategory] = useState<MainCategory>(selectedCategory || 'food');
  const [currentSubCategory, setCurrentSubCategory] = useState<SubCategory | undefined>(selectedSubCategory);
  const [isCategoryFullPageOpen, setIsCategoryFullPageOpen] = useState(false);

  // Sync with prop changes if parent updates
  React.useEffect(() => {
    if (selectedCategory) {
      setCurrentCategory(selectedCategory);
    }
  }, [selectedCategory]);

  React.useEffect(() => {
    setCurrentSubCategory(selectedSubCategory);
  }, [selectedSubCategory]);

  const handleSelectCategoryInternal = (cat: MainCategory, sub?: SubCategory, openFullPage = true) => {
    setCurrentCategory(cat);
    setCurrentSubCategory(sub);
    onSelectCategory(cat, sub);
    if (openFullPage) {
      setIsCategoryFullPageOpen(true);
    }
  };

  // Keep selectedTown in sync with initialTownship prop changes
  React.useEffect(() => {
    if (initialTownship) {
      setSelectedTown(initialTownship);
    }
  }, [initialTownship]);

  // Listen to filter-directory-by-township events from interactive map popups
  React.useEffect(() => {
    const handleTownshipFilter = (e: any) => {
      const town = e?.detail as Township;
      if (town) {
        setSelectedTown(town);
      }
    };
    window.addEventListener('filter-directory-by-township', handleTownshipFilter);
    return () => window.removeEventListener('filter-directory-by-township', handleTownshipFilter);
  }, []);

  React.useEffect(() => {
    if (selectedPlacePopup || isCategoryFullPageOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [selectedPlacePopup, isCategoryFullPageOpen]);



  const mainCategories: { key: MainCategory; labelKey: any; icon: string }[] = [
    { key: 'food', labelKey: 'dir_food', icon: '🍲' },
    { key: 'travel_tourism', labelKey: 'dir_travel_highland_tourism', icon: '🌄' },
    { key: 'accommodation', labelKey: 'dir_accommodation', icon: '🏨' },
    { key: 'transport', labelKey: 'dir_transport', icon: '🚗' },
    { key: 'local_services', labelKey: 'dir_local_services', icon: '🏥' },
    { key: 'shopping', labelKey: 'dir_shopping', icon: '🛍️' },
    { key: 'services_utilities', labelKey: 'dir_services_utilities', icon: '🛠️' },
    { key: 'masjid_surau', labelKey: 'dir_masjid_surau', icon: '🕌' },
    { key: 'place_of_worship', labelKey: 'dir_place_of_worship', icon: '🛕' },
  ];

  // Subcategories with direct display labels and icons
  const subCategoryFilters: Record<string, { key: SubCategory; label: string; icon?: React.ReactNode }[]> = {
    food: [
      { key: 'dining', label: 'Restaurants & Dining' },
      { key: 'steamboats', label: 'Steamboat' },
      { key: 'cafes', label: 'Cafes & Bakeries' },
      { key: 'cake_shop_bakery', label: 'Cake Shop & Bakery' },
      { key: 'tea_houses', label: 'Tea Houses' },
      { key: 'night_markets_street', label: 'Night Markets & Street Food' },
      { key: 'bars_nightlife', label: 'Bars & Nightlife' },
    ],
    travel_tourism: [
      { key: 'attractions_sightseeing', label: 'Attractions & Sightseeing' },
      { key: 'agrotourism_farms', label: 'Agrotourism & Farms' },
      { key: 'outdoor_adventure', label: 'Outdoor & Adventure' },
      { key: 'tour_agencies_guides', label: 'Tour Agencies & Guides' },
    ],
    accommodation: [
      { key: 'hotels_resorts', label: 'Hotels & Resorts' },
      { key: 'guesthouses', label: 'Guesthouses' },
      { key: 'chalets', label: 'Chalets' },
      { key: 'hostels_roomstay', label: 'Hostels / Roomstay' },
      { key: 'homestay_apartment', label: 'Homestay (Apartment)' },
      { key: 'homestay_landed', label: 'Homestay (Landed)' },
      { key: 'homestay', label: 'Homestays' },
      { key: 'camping_glamping', label: 'Camping & Glamping' },
      { key: 'jungle_lodge', label: 'Jungle Lodge' },
    ],
    transport: [
      { key: 'fuel_ev_charging', label: 'Fuel & EV Charging', icon: <Car className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'taxi_ehailing', label: 'Taxi & E-Hailing', icon: <Car className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'auto_repair_roadside', label: 'Auto Repair & Roadside', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'motor_shop_repair', label: 'Motor Shop & Motor Repair', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'tyre_shop', label: 'Tyre Shop', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'car_battery_shop', label: 'Car Battery Shop', icon: <BatteryCharging className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'car_bike_rentals', label: 'Car & Bike Rentals', icon: <Car className="w-3.5 h-3.5 inline mr-1" /> },
    ],
    local_services: [
      { key: 'clinic_hospital', label: 'Clinic / Hospital', icon: <HeartPulse className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'health_wellness', label: 'Health & Wellness', icon: <HeartPulse className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'banking_financial', label: 'Banking & Financial', icon: <KeyRound className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'logistics_freight', label: 'Logistics & Freight', icon: <Truck className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'property_real_estate', label: 'Property & Real Estate', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'event_business_support', label: 'Event & Business Support', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'public_toilets_restrooms', label: 'Public Toilets & Restrooms', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'parking', label: 'Parking', icon: <Car className="w-3.5 h-3.5 inline mr-1" /> },
    ],
    shopping: [
      { key: 'fresh_markets_produce', label: 'Fresh Markets & Produce', icon: <ShoppingBag className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'souvenirs_handicrafts', label: 'Souvenirs & Handicrafts', icon: <ShoppingBag className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'convenience_groceries', label: 'Convenience & Groceries', icon: <ShoppingBag className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'retail_apparel', label: 'Retail & Apparel', icon: <ShoppingBag className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'hardware_store', label: 'Hardware Store', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'lighting_store', label: 'Lighting Store', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'furniture', label: 'Furniture', icon: <ShoppingBag className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'telecommunication', label: 'Telecommunication', icon: <Smartphone className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'gadgets', label: 'Gadgets', icon: <Cpu className="w-3.5 h-3.5 inline mr-1" /> },
    ],
    services_utilities: [
      { key: 'plumbing_electrical', label: 'Plumbing & Electrical', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'locksmith_access', label: 'Locksmith & Access Services', icon: <KeyRound className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'carpentry_construction', label: 'Carpentry & Construction', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'pest_control', label: 'Pest Control & Fumigation', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'laundry_dry_cleaning', label: 'Laundry & Dry Cleaning', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'housekeeping_maid', label: 'Housekeeping & Maid Services', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'cooking_gas_delivery', label: 'Cooking Gas Delivery', icon: <Truck className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'shoe_repair_cobbler', label: 'Shoe Repair / Cobbler', icon: <Wrench className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'tailor', label: 'Tailor', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'caretaker_babysitter', label: 'Caretaker / Babysitter', icon: <Sparkles className="w-3.5 h-3.5 inline mr-1" /> },
      { key: 'photography_studio', label: 'Photography Studio', icon: <Camera className="w-3.5 h-3.5 inline mr-1" /> },
    ],
    masjid_surau: [
       { key: 'masjid_surau', label: language === 'bm' ? 'Masjid & Surau' : 'Mosques & Prayer Halls' },
       { key: 'jumaat_masjid', label: language === 'bm' ? 'Masjid (Jumaat)' : 'Mosque (Friday Prayer)' },
       { key: 'other_surau', label: language === 'bm' ? 'Surau' : 'Prayer Hall (Surau)' },
    ],
    place_of_worship: [
      { key: 'buddhist_taoist_temple', label: 'Buddhist & Taoist Temple' },
      { key: 'hindu_temple', label: 'Hindu Temple' },
      { key: 'christian_church', label: 'Church & Chapel' },
      { key: 'sikh_gurdwara', label: 'Gurdwara Sahib' },
      { key: 'other_place_of_worship', label: 'Other Place of Worship' },
    ],
  };

  // Add alias mappings so subcategories never fail to load regardless of category string
  subCategoryFilters.attraction = subCategoryFilters.travel_tourism;
  subCategoryFilters.business = subCategoryFilters.shopping;

  const isMasjidRecord = (p: Place) =>
    p.category === 'masjid_surau' ||
    p.subCategory === 'masjid_surau' ||
    p.subCategory === 'jumaat_masjid' ||
    p.subCategory === 'other_surau';

  const isCategoryMatch = (placeCat: string, selCat: string, place?: Place) => {
    if (placeCat === selCat) return true;
    if (selCat === 'masjid_surau' && place && isMasjidRecord(place)) return true;
    if ((selCat === 'travel_tourism' || selCat === 'attraction') && (placeCat === 'attraction' || placeCat === 'travel_tourism')) return true;
    if ((selCat === 'shopping' || selCat === 'business') && (placeCat === 'business' || placeCat === 'shopping')) return true;
    return false;
  };

  // Deduplication check (filtering by ID) in rendering loop
  const uniquePlacesMap = new Map<string, Place>();
  for (const p of places) {
    if (p && p.id && !uniquePlacesMap.has(p.id)) {
      uniquePlacesMap.set(p.id, p);
    }
  }
  const dedupedPlaces = Array.from(uniquePlacesMap.values());

  // Resolve active subcategories list with fallback to places data
  const normalizedCategoryKey =
    currentCategory === 'attraction' ? 'travel_tourism' :
    currentCategory === 'business' ? 'shopping' :
    currentCategory;

  const baseSubList = subCategoryFilters[normalizedCategoryKey] || subCategoryFilters[currentCategory] || [];
  const knownSubKeys = new Set(baseSubList.map((s) => s.key));
  const discoveredSubs: { key: SubCategory; label: string; icon?: React.ReactNode }[] = [];

  for (const p of dedupedPlaces) {
    if (isCategoryMatch(p.category, currentCategory, p) && p.subCategory) {
      if (!knownSubKeys.has(p.subCategory)) {
        knownSubKeys.add(p.subCategory);
        discoveredSubs.push({
          key: p.subCategory,
          label: getSubCategoryLabel(p.subCategory),
        });
      }
    }
  }

  const currentSubList = [...baseSubList, ...discoveredSubs];

  const filteredPlaces = dedupedPlaces.filter((p) => {
    // Completely remove motorbike and scooter rentals from general directory listings
    if (p.category === 'transport' && p.subCategory === 'car_bike_rentals') return false;

    if (!isCategoryMatch(p.category, currentCategory, p)) return false;
    if (currentSubCategory) {
      if (currentCategory === 'masjid_surau' && currentSubCategory === 'masjid_surau') {
        if (!isMasjidRecord(p)) return false;
      } else if (p.subCategory !== currentSubCategory) {
        return false;
      }
    }
    if (selectedTown !== 'all' && p.township !== selectedTown) return false;

    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q) || (p.nameBm && p.nameBm.toLowerCase().includes(q));
      const matchDesc = p.description.toLowerCase().includes(q) || (p.descriptionBm && p.descriptionBm.toLowerCase().includes(q));
      const matchTag = p.tags.some((t) => t.toLowerCase().includes(q));
      return matchName || matchDesc || matchTag;
    }

    return true;
  });



  return (
    <div className="space-y-6" id="directories-section">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              {language === 'bm' ? 'DIREKTORI TANAH TINGGI' : 'VERIFIED HIGHLAND DIRECTORIES'}
            </span>
          </div>
          <h3 className="text-2xl sm:text-3xl font-heading font-extrabold text-stone-100 tracking-tight mt-1">
            {language === 'bm' ? 'Panduan Tempat & Aktiviti Cameron' : 'Explore Cameron Highlands'}
          </h3>
          <p className="text-xs sm:text-sm text-stone-400">
            {language === 'bm'
              ? 'Pilih kategori, periksa status operasi dan semak analisis trafik masa nyata.'
              : 'Select category, check live operating hours, and inspect AI traffic routes.'}
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={getTranslation(language, 'search_placeholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-stone-900/90 border border-white/10 text-xs sm:text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500/50 transition-colors"
          />
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 1: DIRECTORY CATEGORIES (FILTER SELECTORS)       */}
      {/* ========================================================= */}
      <div className="p-4 sm:p-5 rounded-3xl bg-stone-900/70 border border-white/10 shadow-xl backdrop-blur-sm space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-widest font-extrabold text-emerald-400">
                  {language === 'bm' ? 'PILIHAN KATEGORI' : 'DIRECTORY SELECTOR'}
                </span>
                <span className="text-[10px] text-stone-500 font-mono">• 8 {language === 'bm' ? 'Kategori' : 'Categories'}</span>
              </div>
              <h4 className="text-sm sm:text-base font-heading font-extrabold text-stone-100 tracking-tight">
                {language === 'bm' ? 'Kategori Direktori Utama' : 'Main Directory Categories'}
              </h4>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-stone-400 font-medium">
                {language === 'bm' ? 'Kategori Aktif:' : 'Active Category:'}
              </span>
              <span className="font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs">
                {mainCategories.find((c) => c.key === currentCategory)?.labelKey
                  ? getTranslation(language, mainCategories.find((c) => c.key === currentCategory)!.labelKey)
                  : currentCategory}
              </span>
            </div>
          </div>
        </div>

        {/* Horizontal Swipeable Category Cards Carousel with Left/Right Scroll & Edge Fade Indicators */}
        <ScrollableCapsuleBar
          language={language}
          scrollerClassName="gap-2.5 pb-1.5"
          fadeFromClass="from-stone-950"
          fadeViaClass="via-stone-950/75"
          ariaLabel={language === 'bm' ? 'Kategori Direktori' : 'Directory Categories'}
        >
          {mainCategories.map((cat) => {
            const isActive = isCategoryMatch(currentCategory, cat.key);
            const catPlaceCount = places.filter((p) =>
              isCategoryMatch(p.category, cat.key, p) && !(p.category === 'transport' && p.subCategory === 'car_bike_rentals')
            ).length;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleSelectCategoryInternal(cat.key, undefined, true)}
                className={`min-w-[148px] sm:min-w-[172px] shrink-0 snap-start p-2.5 sm:p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2 relative overflow-hidden group min-h-[58px] ${
                  isActive
                    ? 'bg-gradient-to-br from-emerald-950/90 via-emerald-900/50 to-stone-900 border-emerald-500/80 shadow-lg shadow-emerald-950/60 ring-2 ring-emerald-500/30 text-white'
                    : 'bg-stone-900/90 border-white/10 hover:border-emerald-500/40 hover:bg-stone-800/90 text-stone-300 hover:text-white'
                }`}
              >
                {isActive && (
                  <div className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
                )}
                <span className="text-base sm:text-xl shrink-0 w-8 h-8 rounded-xl bg-white/5 group-hover:scale-105 transition-transform flex items-center justify-center">
                  {cat.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <span className={`no-mobile-clamp text-[10.5px] sm:text-xs font-bold block leading-tight break-normal whitespace-normal tracking-tight ${isActive ? 'text-emerald-200' : 'text-stone-100'}`}>
                    {getTranslation(language, cat.labelKey)}
                  </span>
                  <span className="text-[9px] text-stone-400 font-mono block mt-0.5 tabular-nums">
                    {catPlaceCount} {language === 'bm' ? 'senarai' : 'listings'}
                  </span>
                </div>
              </button>
            );
          })}
        </ScrollableCapsuleBar>

        {/* Prompt to open full-page verified place cards */}
        <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-stone-400">
          <span>
            {language === 'bm'
              ? 'Ketik mana-mana kad kategori untuk lihat senarai penuh.'
              : 'Tap any category card above to open Verified Place Cards in full view.'}
          </span>
          <button
            type="button"
            onClick={() => setIsCategoryFullPageOpen(true)}
            className="px-3 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{language === 'bm' ? 'Buka Senarai' : 'Open Places'}</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Dedicated Full-Page Category View displaying Verified Place Cards with Back Button */}
      {isCategoryFullPageOpen &&
        createPortal(
          <div className="fixed inset-0 z-[160] bg-stone-950 flex flex-col overflow-hidden text-stone-100 animate-in fade-in duration-200">
            {/* Full-Page Top Header with Back Button */}
            <header className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center text-lg shrink-0">
                  {mainCategories.find((c) => c.key === currentCategory)?.icon || '📍'}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                    {language === 'bm' ? 'KAD TEMPAT DISAHKAN' : 'VERIFIED PLACE CARDS'}
                  </div>
                  <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                    {mainCategories.find((c) => c.key === currentCategory)?.labelKey
                      ? getTranslation(language, mainCategories.find((c) => c.key === currentCategory)!.labelKey)
                      : currentCategory}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-xl text-[11px] font-mono font-extrabold bg-emerald-500 text-stone-950 shadow-md shrink-0">
                  {filteredPlaces.length} {language === 'bm' ? 'Tempat' : 'Places'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsCategoryFullPageOpen(false)}
                  className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 cursor-pointer shrink-0 flex items-center justify-center transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Scrollable Verified Place Cards Content */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3.5 sm:p-6 pb-24"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <div className="max-w-6xl mx-auto space-y-4">
                {/* Quick Category Switcher Carousel Inside Full-Page View */}
                <ScrollableCapsuleBar
                  language={language}
                  showHintOnMount={false}
                  fadeFromClass="from-stone-950"
                  fadeViaClass="via-stone-950/75"
                  ariaLabel={language === 'bm' ? 'Penukar Kategori' : 'Category Switcher'}
                >
                  {mainCategories.map((cat) => {
                    const isActive = isCategoryMatch(currentCategory, cat.key);
                    return (
                      <button
                        key={`fp-${cat.key}`}
                        type="button"
                        onClick={() => handleSelectCategoryInternal(cat.key, undefined, false)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 snap-start flex items-center gap-1.5 border cursor-pointer transition-all min-h-[40px] whitespace-nowrap ${
                          isActive
                            ? 'bg-emerald-600 text-white border-emerald-400 shadow'
                            : 'bg-stone-900 text-stone-300 border-white/10 hover:bg-stone-800'
                        }`}
                      >
                        <span>{cat.icon}</span>
                        <span>{getTranslation(language, cat.labelKey)}</span>
                      </button>
                    );
                  })}
                </ScrollableCapsuleBar>

                {/* Search & Filters Banner */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-stone-900 via-stone-900/95 to-emerald-950/40 border border-emerald-500/30 shadow-xl flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder={getTranslation(language, 'search_placeholder')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 rounded-xl bg-stone-950/90 border border-white/10 text-xs sm:text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500/50"
                      />
                    </div>
                    {(currentSubCategory || selectedTown !== 'all' || searchQuery.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCategoryInternal(currentCategory, undefined, false);
                          setSelectedTown('all');
                          setSearchQuery('');
                        }}
                        className="text-xs text-stone-300 hover:text-white px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                      >
                        <RotateCcw className="w-3 h-3 text-stone-400" />
                        <span>{language === 'bm' ? 'Tetap Semula' : 'Reset Filters'}</span>
                      </button>
                    )}
                  </div>

                  {/* Desktop Subcategory Pills */}
                  <div className="hidden sm:flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSelectCategoryInternal(currentCategory, undefined, false)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                        !currentSubCategory
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-stone-800 text-stone-400 hover:text-white'
                      }`}
                    >
                      {language === 'bm' ? 'Semua Sub-Kategori' : 'All Types'}
                    </button>
                    {currentSubList.map((sub) => (
                      <button
                        key={sub.key}
                        type="button"
                        onClick={() => handleSelectCategoryInternal(currentCategory, sub.key, false)}
                        className={`px-3 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1 ${
                          currentSubCategory === sub.key
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-stone-800 text-stone-400 hover:text-white'
                        }`}
                      >
                        {sub.icon}
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {/* Mobile & Desktop Subcategory + Township Dropdown Row */}
                  <div className="flex items-center justify-between gap-2 w-full text-xs text-stone-400">
                    <div className="flex items-center gap-1.5 flex-1 min-w-0">
                      <Filter className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <select
                        value={currentSubCategory || 'all'}
                        onChange={(e) => {
                          const val = e.target.value;
                          handleSelectCategoryInternal(
                            currentCategory,
                            val === 'all' ? undefined : (val as SubCategory),
                            false
                          );
                        }}
                        className="bg-stone-800 text-stone-100 text-xs px-2.5 py-1.5 rounded-xl border border-white/10 outline-none cursor-pointer w-full truncate font-medium"
                      >
                        <option value="all">{language === 'bm' ? 'Semua Sub-Kategori (All Types)' : 'All Types'}</option>
                        {currentSubList.map((sub) => (
                          <option key={sub.key} value={sub.key}>
                            {sub.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={selectedTown}
                        onChange={(e) => setSelectedTown(e.target.value as Township | 'all')}
                        className="bg-stone-800 text-stone-100 text-xs px-2.5 py-1.5 rounded-xl border border-white/10 outline-none cursor-pointer font-medium"
                      >
                        <option value="all">{language === 'bm' ? 'Semua Pekan (All Towns)' : 'All Towns'}</option>
                        <option value="Tanah Rata">Tanah Rata</option>
                        <option value="Brinchang">Brinchang</option>
                        <option value="Kea Farm">Kea Farm</option>
                        <option value="Ringlet">Ringlet</option>
                        <option value="Kampung Raja">Kampung Raja</option>
                        <option value="Tringkap">Tringkap</option>
                        <option value="Kuala Terla">Kuala Terla</option>
                        <option value="Bertam Valley">Bertam Valley</option>
                        <option value="Blue Valley">Blue Valley</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Accommodation Pay-to-Reveal Engine Banner */}
                {currentCategory === 'accommodation' && (
                  <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-950/80 via-teal-950/40 to-stone-900 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-xl">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                          CamGo Verified Booking System
                        </span>
                        <h4 className="text-xs sm:text-sm font-extrabold text-white">
                          {language === 'bm' ? 'Inap Desa & Chalet Disahkan (Kunci RM30)' : 'Verified Homestays & Stays (RM30 Lock)'}
                        </h4>
                      </div>
                      <p className="text-[11px] sm:text-xs text-stone-300">
                        {language === 'bm'
                          ? 'Tempah terus dengan hos tempatan. Bayar deposit RM30 untuk mengunci tarikh & dapatkan pas percuma ladang strawberi Kea Farm.'
                          : 'Book direct from local Cameron hosts with RM30 deposit lock-in, instant address reveal & free Kea Farm strawberry passes.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCategoryFullPageOpen(false);
                        window.dispatchEvent(new CustomEvent('open-accommodation'));
                      }}
                      className="px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs shrink-0 flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-colors"
                    >
                      <BedDouble className="w-4 h-4" />
                      <span>{language === 'bm' ? 'Buka Senarai Homestay' : 'Browse Verified Homestays'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Government Hospitals' Treatment Charges for Foreigners Banner */}
                {currentCategory === 'local_services' && (
                  <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-rose-950/75 via-stone-900 to-stone-900 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-xl">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-black uppercase tracking-wider border border-rose-500/30">
                          Fees Act (Medical) 1951
                        </span>
                        <h4 className="text-xs sm:text-sm font-extrabold text-white">
                          {language === 'bm'
                            ? 'Caj Rawatan Bukan Warganegara (Hospital Kerajaan)'
                            : "Caj Rawatan Bukan Warganegara • Government Hospitals' Charges for Foreigners"}
                        </h4>
                      </div>
                      <p className="text-[11px] sm:text-xs text-stone-300">
                        {language === 'bm'
                          ? 'Semak jadual caj rasmi pesakit luar (FA), wad & pembedahan (FB), pergigian & T&CM (FC), serta kardiologi untuk bukan warganegara.'
                          : 'View official non-citizen hospital rates: Outpatient (Schedule FA), Wards, Delivery & Radiotherapy (FB), Dental & T&CM (FC), and Cardiothoracic Surgery.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('open-foreigner-medical-charges'))}
                      className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs shrink-0 flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition-colors"
                    >
                      <FileText className="w-4 h-4" />
                      <span>
                        {language === 'bm' ? 'Lihat Jadual Caj (RM)' : 'View Foreigner Fee Schedule'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Verified Place Cards Grid */}
                {filteredPlaces.length === 0 ? (
                  <div className="p-12 text-center rounded-3xl bg-stone-900/40 border border-white/5">
                    <p className="text-stone-400 text-sm">
                      {language === 'bm'
                        ? 'Tiada tempat dijumpai bagi carian ini.'
                        : 'No places match the selected filters or search query.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid no-mobile-clamp grid-cols-2 min-[480px]:grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
                    {filteredPlaces.map((place) => {
                      const isBookmarked = bookmarkedIds.includes(place.id);
                      const openStatus = isCurrentlyOpen(place.operatingHours);

                      return (
                        <div
                          key={place.id}
                          onClick={() => setSelectedPlacePopup(place)}
                          className="glass-card-hover no-mobile-clamp group p-3 sm:p-3.5 rounded-2xl bg-stone-900/95 border border-stone-800 hover:border-emerald-500/60 hover:bg-stone-850 flex flex-col justify-between gap-2 cursor-pointer transition-all shadow-md h-full min-h-[110px] sm:min-h-[120px] text-left relative overflow-hidden"
                        >
                          <div className="flex items-center justify-between gap-1.5 w-full">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  openStatus ? 'bg-emerald-500 animate-pulse' : 'bg-stone-600'
                                }`}
                                title={openStatus ? 'Open Now' : 'Closed'}
                              />
                              <span className="text-[10px] sm:text-[11px] text-emerald-400 font-mono font-medium truncate">
                                {place.township}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleBookmark(place.id);
                              }}
                              className="p-1 -mr-1 rounded-md text-stone-400 hover:text-white transition-colors shrink-0"
                              title={isBookmarked ? 'Remove Bookmark' : 'Save to Bookmarks'}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  isBookmarked ? 'fill-emerald-400 text-emerald-400' : 'text-stone-400'
                                }`}
                              />
                            </button>
                          </div>

                          <div className="my-0.5 min-w-0">
                            <h4 className="no-mobile-clamp text-xs sm:text-sm font-bold text-stone-100 group-hover:text-emerald-300 transition-colors leading-snug break-words">
                              {language === 'bm' ? place.nameBm || place.name : place.name}
                            </h4>
                            {place.location && (
                              <p className="text-[10px] text-stone-400 mt-0.5 break-words">{place.location}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1 my-0.5">
                            <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-medium text-emerald-300 bg-emerald-950/80 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                              <span className="w-1 h-1 rounded-full bg-emerald-400 shrink-0" />
                              <span>{getSubCategoryLabel(place.subCategory)}</span>
                            </span>
                            {(place.priceRange || place.isFree) && (
                              <span className="text-[9.5px] font-semibold text-amber-300 bg-amber-950/60 border border-amber-500/30 px-1.5 py-0.5 rounded-md">
                                {place.priceRange || (language === 'bm' ? 'Percuma' : 'Free')}
                              </span>
                            )}
                            {place.elevation && (
                              <span className="text-[9.5px] font-mono text-stone-400">{place.elevation}</span>
                            )}
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-stone-400 font-mono pt-1.5 border-t border-white/5 mt-auto">
                            {place.reviewsCount > 0 && place.rating > 0 ? (
                              <span className="text-amber-400 font-semibold flex items-center gap-0.5 tabular-nums">
                                ★ {place.rating.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-stone-400 font-medium">
                                {language === 'bm' ? 'Baharu' : 'New / No ratings'}
                              </span>
                            )}
                            <span className="text-[10px] text-stone-400 group-hover:text-emerald-400 transition-colors flex items-center gap-0.5">
                              <span>{language === 'bm' ? 'Lihat' : 'Details'}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Full-Page Masjid View when a Masjid/Surau card is clicked */}
      {selectedPlacePopup && isMasjidPlace(selectedPlacePopup) && (
        <MasjidDetailFullPage
          place={selectedPlacePopup}
          language={language}
          onBack={() => setSelectedPlacePopup(null)}
          isBookmarked={bookmarkedIds.includes(selectedPlacePopup.id)}
          onToggleBookmark={onToggleBookmark}
          onSelectPlaceForMap={(placeToNavigate) => {
            setSelectedPlacePopup(null);
            setIsCategoryFullPageOpen(false);
            onSelectPlaceForMap(placeToNavigate);
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent('trigger-route-to-place', { detail: placeToNavigate }));
            }, 150);
          }}
        />
      )}

      {/* Detailed Place Pop-up Modal (Image 2 style for non-Masjid places) */}
      {selectedPlacePopup &&
        !isMasjidPlace(selectedPlacePopup) &&
        createPortal(
          <div 
            className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
            onClick={() => setSelectedPlacePopup(null)}
          >
            <div className="min-h-full flex items-center justify-center p-3 sm:p-4 py-8 sm:py-12">
              <div 
                className="w-full max-w-xl bg-stone-900 border border-emerald-500/40 rounded-3xl overflow-hidden shadow-2xl relative my-auto shrink-0 max-h-[90vh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Top Cover Image & Floating Badges */}
                <div className="h-56 sm:h-64 relative overflow-hidden bg-stone-950 shrink-0">
                  <img
                    src={safeSrc(selectedPlacePopup.imageUrl, DEFAULT_PLACE_IMAGE)}
                    alt={selectedPlacePopup.name}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-900 via-stone-900/30 to-transparent" />

                  {/* Elevation & Open Status */}
                  <div className="absolute top-4 left-4 flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-xs font-mono font-bold text-emerald-400 border border-white/10 shadow-lg">
                      {selectedPlacePopup.elevation} ASL
                    </span>
                    {(() => {
                      const isOpen = isCurrentlyOpen(selectedPlacePopup.operatingHours);
                      const rtStatus = selectedPlacePopup.realTimeStatus;

                      let badgeText = isOpen ? getTranslation(language, 'open_now') : getTranslation(language, 'closed');
                      let badgeColor = isOpen ? 'bg-emerald-500/90 text-white' : 'bg-stone-800/90 text-stone-300 border border-stone-700';

                      if (rtStatus === 'closed_roadworks') {
                        badgeText = language === 'bm' ? 'TUTUP / KERJA JALAN' : 'CLOSED / ROADWORKS';
                        badgeColor = 'bg-rose-900/90 text-rose-200 border border-rose-500/40';
                      } else if (rtStatus === 'sold_out') {
                        badgeText = language === 'bm' ? 'SLOT / TIKET HABIS' : 'SLOTS FULL';
                        badgeColor = 'bg-purple-900/90 text-purple-200 border border-purple-500/40';
                      } else if (rtStatus === 'busy') {
                        badgeText = language === 'bm' ? 'RAMAI / SESAK' : 'HIGH CROWD';
                        badgeColor = 'bg-amber-900/90 text-amber-200 border border-amber-500/40';
                      } else if (rtStatus === 'open' && !isOpen) {
                        badgeText = getTranslation(language, 'closed');
                        badgeColor = 'bg-stone-800/90 text-stone-300 border border-stone-700';
                      }

                      return (
                        <span className={`px-3 py-1 rounded-full text-xs font-bold tracking-wide uppercase shadow-lg ${badgeColor}`}>
                          {badgeText}
                        </span>
                      );
                    })()}
                  </div>

                  {/* Bookmark Button */}
                  <button
                    onClick={() => onToggleBookmark(selectedPlacePopup.id)}
                    className="absolute top-4 right-4 p-2.5 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white cursor-pointer transition-colors shadow-lg"
                  >
                    <Bookmark
                      className={`w-5 h-5 ${
                        bookmarkedIds.includes(selectedPlacePopup.id) ? 'fill-emerald-400 text-emerald-400' : 'text-stone-200'
                      }`}
                    />
                  </button>

                  {/* Close Button */}
                  <button
                    onClick={() => setSelectedPlacePopup(null)}
                    className="absolute top-4 right-16 p-2.5 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white cursor-pointer transition-colors shadow-lg"
                  >
                    <X className="w-5 h-5" />
                  </button>

                  {/* Rating Tag */}
                  <div className="absolute bottom-4 left-4 flex items-center gap-2">
                    {selectedPlacePopup.reviewsCount > 0 && selectedPlacePopup.rating > 0 ? (
                      <>
                        <span className="px-2.5 py-1 rounded-xl bg-black/80 backdrop-blur-md text-sm font-bold text-amber-400 border border-white/10 shadow-lg tabular-nums">
                          ★ {selectedPlacePopup.rating.toFixed(1)}
                        </span>
                        <span className="text-xs text-stone-200 font-medium tabular-nums">
                          ({selectedPlacePopup.reviewsCount} {language === 'bm' ? 'ulasan' : 'reviews'})
                        </span>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-xl bg-black/80 backdrop-blur-md text-xs font-semibold text-stone-300 border border-white/10 shadow-lg">
                        {language === 'bm' ? 'Baharu · Belum ada penilaian' : 'New / No ratings yet'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Modal Body Content */}
                <div className="p-6 overflow-y-auto space-y-4 flex-1">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs text-stone-400 mb-1 font-medium flex-wrap">
                      <MapPin className="w-4 h-4 text-emerald-400" />
                      <span>{selectedPlacePopup.township}</span>
                      <span>•</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-950 text-emerald-300 border border-emerald-500/30 font-semibold font-mono text-[11px]">
                        🏷️ {getSubCategoryLabel(selectedPlacePopup.subCategory)}
                      </span>
                      {selectedPlacePopup.priceRange && (
                        <>
                          <span>•</span>
                          <span className="text-emerald-400 font-semibold">{selectedPlacePopup.priceRange}</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-xl sm:text-2xl font-heading font-extrabold text-emerald-400 tracking-tight">
                      {language === 'bm' ? selectedPlacePopup.nameBm || selectedPlacePopup.name : selectedPlacePopup.name}
                    </h3>
                    {selectedPlacePopup.nameBm &&
                      selectedPlacePopup.nameBm.trim() !== selectedPlacePopup.name.trim() && (
                        <p className="text-xs text-stone-400 mt-0.5">
                          {language === 'bm' ? selectedPlacePopup.name : selectedPlacePopup.nameBm}
                        </p>
                      )}

                    <p className="text-xs sm:text-sm text-stone-300 mt-2.5 leading-relaxed">
                      {language === 'bm'
                        ? selectedPlacePopup.descriptionBm || selectedPlacePopup.description
                        : selectedPlacePopup.description}
                    </p>
                    {selectedPlacePopup.descriptionBm &&
                      selectedPlacePopup.description &&
                      selectedPlacePopup.descriptionBm.trim() !== selectedPlacePopup.description.trim() && (
                        <p className="text-xs text-stone-400 mt-1.5 leading-relaxed italic">
                          {language === 'bm' ? selectedPlacePopup.description : selectedPlacePopup.descriptionBm}
                        </p>
                      )}

                    {/* Operational Status Badges */}
                    <div className="mt-3">
                      <OperationalStatusBadges
                        realTimeStatus={selectedPlacePopup.realTimeStatus}
                        isClosed={!isCurrentlyOpen(selectedPlacePopup.operatingHours)}
                        diyHarvestStatus={selectedPlacePopup.diyHarvestStatus}
                        parkingStatus={selectedPlacePopup.parkingStatus}
                        roomAvailabilityStatus={selectedPlacePopup.roomAvailabilityStatus}
                        language={language}
                      />
                    </div>

                    {/* Full Admin Location, Coordinates, Contact, Bays & Pricing Details */}
                    <div className="mt-3 p-3 rounded-2xl bg-stone-950/80 border border-white/10 space-y-2 text-xs text-stone-300">
                      {selectedPlacePopup.location && (
                        <div>
                          <span className="text-stone-400 font-semibold">Address: </span>
                          <span>{selectedPlacePopup.location}</span>
                        </div>
                      )}
                      {selectedPlacePopup.coordinates && (
                        <div className="font-mono text-[11px] text-cyan-300">
                          GPS: {Number(selectedPlacePopup.coordinates.lat).toFixed(5)}, {Number(selectedPlacePopup.coordinates.lng).toFixed(5)}
                        </div>
                      )}
                      {(selectedPlacePopup.contact || selectedPlacePopup.whatsappNumber) && (
                        <div className="flex flex-wrap gap-3">
                          {selectedPlacePopup.contact && (
                            <a href={`tel:${selectedPlacePopup.contact.replace(/[^+\d]/g, '')}`} className="text-emerald-400 font-bold hover:underline">
                              Tel: {selectedPlacePopup.contact}
                            </a>
                          )}
                          {selectedPlacePopup.whatsappNumber && (
                            <a
                              href={`https://wa.me/${selectedPlacePopup.whatsappNumber.replace(/[^\d]/g, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-emerald-300 font-bold hover:underline"
                            >
                              WhatsApp: {selectedPlacePopup.whatsappNumber}
                            </a>
                          )}
                        </div>
                      )}
                      {(selectedPlacePopup.totalBays !== undefined || selectedPlacePopup.availableBays !== undefined) && (
                        <div>
                          <span className="text-stone-400 font-semibold">Parking Bays: </span>
                          <span className="font-mono text-stone-200">
                            {selectedPlacePopup.availableBays !== undefined ? `${selectedPlacePopup.availableBays} available` : ''}
                            {selectedPlacePopup.availableBays !== undefined && selectedPlacePopup.totalBays !== undefined ? ' / ' : ''}
                            {selectedPlacePopup.totalBays !== undefined ? `${selectedPlacePopup.totalBays} total` : ''}
                          </span>
                        </div>
                      )}
                      {(selectedPlacePopup.checkIn || selectedPlacePopup.checkOut) && (
                        <div>
                          <span className="text-stone-400 font-semibold">Check-in / Out: </span>
                          <span className="font-mono text-stone-200">
                            {selectedPlacePopup.checkIn || '-'} / {selectedPlacePopup.checkOut || '-'}
                          </span>
                        </div>
                      )}
                      {selectedPlacePopup.recommendedAlternative && (
                        <div className="text-amber-300">
                          <span className="font-semibold">Note: </span>
                          <span>{selectedPlacePopup.recommendedAlternative}</span>
                        </div>
                      )}
                    </div>

                    {(selectedPlacePopup.subCategory === 'clinic_hospital' ||
                      selectedPlacePopup.subCategory === 'health_wellness') && (
                      <div className="mt-3 p-3 rounded-2xl bg-rose-950/45 border border-rose-500/35 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="text-[11px] text-rose-200">
                          <span className="font-bold block text-white">
                            {language === 'bm'
                              ? 'Caj Rawatan Bukan Warganegara'
                              : "Government Hospitals' Charges for Foreigners"}
                          </span>
                          <span className="text-rose-200/80">
                            Fees Act (Medical) 1951 • Schedule FA, FB, FC &amp; Cardiology
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => window.dispatchEvent(new CustomEvent('open-foreigner-medical-charges'))}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{language === 'bm' ? 'Jadual Caj' : 'View Fee Schedule'}</span>
                        </button>
                      </div>
                    )}

                    {/* Tags */}
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {selectedPlacePopup.tags.map((tag, i) => (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-stone-800 text-xs text-stone-300 border border-white/5 font-mono"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-col gap-1 text-xs text-stone-300 font-mono">
                      {(() => {
                        const todaySched = getTodayDaySchedule(selectedPlacePopup.operatingHours);
                        const hasWeekly = !!(selectedPlacePopup.operatingHours.weeklySchedule && selectedPlacePopup.operatingHours.weeklySchedule.length > 0);
                        const todayName = getTodayDayName();

                        return (
                          <div className="flex items-center gap-2 flex-wrap">
                            <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                            {selectedPlacePopup.operatingHours.isOpen24Hours ? (
                              <span>{language === 'bm' ? '24 Jam' : '24 Hours'}</span>
                            ) : todaySched ? (
                              todaySched.isOpen ? (
                                <span className="text-stone-200 font-medium">
                                  {todayName}: {formatTimeTo12Hour(todaySched.from)} – {formatTimeTo12Hour(todaySched.to)}
                                </span>
                              ) : (
                                <span className="text-rose-400 font-semibold">
                                  {todayName}: {language === 'bm' ? 'Tutup' : 'Closed'}
                                </span>
                              )
                            ) : (
                              <span>
                                {selectedPlacePopup.operatingHours.from} - {selectedPlacePopup.operatingHours.to}
                              </span>
                            )}

                            {hasWeekly && (
                              <button
                                type="button"
                                onClick={() => setScheduleModalPlace(selectedPlacePopup)}
                                className="text-xs text-emerald-400 hover:text-emerald-300 hover:underline font-sans cursor-pointer bg-emerald-500/15 px-2 py-0.5 rounded-lg border border-emerald-500/30 font-bold ml-2"
                              >
                                {language === 'bm' ? 'Jadual 7 Hari' : '7-Day Hours'}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <button
                      onClick={() => {
                        const placeToNavigate = selectedPlacePopup;
                        setSelectedPlacePopup(null);
                        setIsCategoryFullPageOpen(false);
                        if (placeToNavigate) {
                          onSelectPlaceForMap(placeToNavigate);
                          setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('trigger-route-to-place', { detail: placeToNavigate }));
                          }, 150);
                        }
                      }}
                      className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-emerald-950 cursor-pointer transition-all active:scale-95"
                    >
                      <Sparkles className="w-4 h-4 text-emerald-200" />
                      <span>{language === 'bm' ? 'Peta & Laluan GPS Langsung' : 'Map & Live GPS Route'}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 7-Day Weekly Operating Schedule Modal */}
      {scheduleModalPlace &&
        createPortal(
          <div 
            className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-sm overflow-y-auto p-4"
            onClick={() => setScheduleModalPlace(null)}
          >
            <div className="min-h-full flex items-center justify-center py-6">
              <div 
                className="w-full max-w-md bg-stone-900 border border-white/10 rounded-3xl p-6 shadow-2xl relative my-auto shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => setScheduleModalPlace(null)}
                  className="absolute top-4 right-4 p-2 text-stone-400 hover:text-white rounded-full bg-stone-800/80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2 mb-1">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  <h3 className="font-bold text-base text-stone-100">
                    {language === 'bm' ? 'Waktu Operasi Mingguan' : 'Weekly Operating Schedule'}
                  </h3>
                </div>
                <p className="text-xs text-stone-400 mb-4">{scheduleModalPlace.name}</p>

                <div className="space-y-2">
                  {scheduleModalPlace.operatingHours.weeklySchedule?.map((day) => {
                    const isToday = day.day === getTodayDayName();
                    return (
                      <div
                        key={day.day}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-mono border transition-colors ${
                          isToday
                            ? 'bg-emerald-500/10 border-emerald-500/30 font-semibold'
                            : 'bg-stone-800/60 border-white/5 text-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={isToday ? 'text-emerald-400 font-bold' : 'text-stone-200'}>
                            {day.day}
                          </span>
                          {isToday && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-sans uppercase font-bold">
                              {language === 'bm' ? 'Hari Ini' : 'Today'}
                            </span>
                          )}
                        </div>
                        {day.isOpen ? (
                          <span className="text-stone-300">
                            {formatTimeTo12Hour(day.from)} – {formatTimeTo12Hour(day.to)}
                          </span>
                        ) : (
                          <span className="text-rose-400 font-bold px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/20">
                            {language === 'bm' ? 'TUTUP' : 'CLOSED'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 pt-3 border-t border-white/10 flex justify-end">
                  <button
                    onClick={() => setScheduleModalPlace(null)}
                    className="px-4 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
                  >
                    {language === 'bm' ? 'Tutup' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 7-Day Weekly Operating Schedule Modal */}
    </div>
  );
};