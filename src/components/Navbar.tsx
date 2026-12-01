// Navbar.tsx
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CamLogo } from './CamLogo';
import {
  Language,
  MainCategory,
  SubCategory,
  Place,
  EventNotification,
  Township,
  TrafficAlert,
  HazardAlert,
  WeatherData,
} from '../types';
import { getTranslation } from '../services/i18n';
import { UserProfile, firebaseService } from '../services/firebase';
import { PWAInstallButton } from './PWAInstallButton';
import { safeSrc, DEFAULT_PLACE_IMAGE, DEFAULT_AVATAR_IMAGE } from '../utils/safeMedia';
import { WebSearchResultsBlock, useWebSearch } from './WebSearchResultsBlock';
import {
  ChevronDown,
  Compass,
  MapPin,
  CloudSun,
  Camera,
  MessageSquare,
  Sparkles,
  User,
  ShieldCheck,
  Menu,
  X,
  ExternalLink,
  Briefcase,
  Building2,
  AlertTriangle,
  Layers,
  Route,
  LogIn,
  ChevronRight,
  Globe,
  Search,
  Calendar,
  Store,
  LogOut,
  Bike,
  ArrowRightLeft,
  Car,
  Zap,
  ShieldAlert,
  Users,
  Bell,
  BellRing,
  FileText,
  ScanText,
  Bus,
  CarTaxiFront,
  Moon,
  Sun,
} from 'lucide-react';
import {
  AppThemeMode,
  applyThemeMode,
  getStoredThemeMode,
  subscribeThemeMode,
} from '../utils/themeMode';

// Dedicated Masjid / Mosque silhouette icon with central dome, crescent & minarets
export const MasjidIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Crescent Finial on Main Dome */}
    <path d="M12 2a1.2 1.2 0 1 0 1 1.2" strokeWidth="1.5" />
    {/* Central Onion Dome */}
    <path d="M12 3.8c-3 1.8-4.2 4.8-4.2 6.7h8.4c0-1.9-1.2-4.9-4.2-6.7z" fill="currentColor" fillOpacity="0.15" />
    {/* Main Structure Base */}
    <path d="M7.8 10.5v9h8.4v-9" />
    {/* Arched Doorway */}
    <path d="M10.2 19.5v-3.2a1.8 1.8 0 0 1 3.6 0v3.2" />
    {/* Left Minaret with Spire */}
    <path d="M4.5 7.5l1.5-1.5v13.5H4.5V7.5z" />
    <path d="M5.2 4.5v1.5" />
    {/* Right Minaret with Spire */}
    <path d="M19.5 7.5l-1.5-1.5v13.5h1.5V7.5z" />
    <path d="M18.8 4.5v1.5" />
    {/* Base Line */}
    <path d="M2.5 19.5h19" />
  </svg>
);

interface NavbarProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  currentUser: UserProfile | null;
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
  onOpenAi: () => void;
  onOpenUserDashboard: () => void;
  onSelectCategory: (category: MainCategory, sub?: SubCategory) => void;
  onNavigateSection: (sectionId: string) => void;
  onOpenDirectoriesModal?: () => void;
  onOpenPortalsModal?: () => void;
  onOpenClassifiedsModal?: () => void;
  onOpenItinerary?: () => void;
  onOpenChat?: () => void;
  hasNewChat?: boolean;
  onOpenMap?: () => void;
  onOpenGalleryModal?: () => void;
  onOpenCurrencyConverter?: () => void;
  onOpenVendorPortal?: () => void;
  onOpenVendorAlerts?: () => void;
  vendorAlertCount?: number;
  onOpenFarmMatrix?: () => void;
  onOpenParkingEvModal?: () => void;
  onOpenMasjidModal?: () => void;
  onOpenTrailEngine?: () => void;
  onOpenFindMyParty?: () => void;
  onOpenSos?: () => void;
  onOpenTraffic?: () => void;
  onOpenTranslator?: () => void;
  onOpenBusSchedule?: () => void;
  onOpenTaxiCalculator?: () => void;
  places?: Place[];
  events?: EventNotification[];
  trafficAlerts?: TrafficAlert[];
  hazards?: HazardAlert[];
  weatherList?: WeatherData[];
  onSelectPlace?: (place: Place) => void;
  onSelectEvent?: (event: EventNotification) => void;
  onSelectTownship?: (town: Township) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  language,
  onLanguageChange,
  currentUser,
  onOpenAuth,
  onOpenAdmin,
  onOpenAi,
  onOpenUserDashboard,
  onSelectCategory,
  onNavigateSection,
  onOpenDirectoriesModal = () => onNavigateSection('directories-section'),
  onOpenPortalsModal = () => onNavigateSection('portals-section'),
  onOpenClassifiedsModal,
  onOpenItinerary,
  onOpenChat,
  hasNewChat,
  onOpenMap,
  onOpenGalleryModal,
  onOpenCurrencyConverter,
  onOpenVendorPortal,
  onOpenVendorAlerts,
  vendorAlertCount = 0,
  onOpenFarmMatrix,
  onOpenParkingEvModal,
  onOpenMasjidModal,
  onOpenTrailEngine,
  onOpenFindMyParty,
  onOpenSos,
  onOpenTraffic,
  onOpenTranslator,
  onOpenBusSchedule,
  onOpenTaxiCalculator,
  places = [],
  events = [],
  trafficAlerts = [],
  hazards = [],
  weatherList = [],
  onSelectPlace,
  onSelectEvent,
  onSelectTownship,
}) => {
  const [isVisible, setIsVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [directoriesOpen, setDirectoriesOpen] = useState(false);
  const [portalsOpen, setPortalsOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [themeMode, setThemeModeState] = useState<AppThemeMode>(() => getStoredThemeMode());

  useEffect(() => {
    return subscribeThemeMode((next) => setThemeModeState(next));
  }, []);

  const handleToggleThemeMode = () => {
    const next: AppThemeMode = themeMode === 'night' ? 'dark' : 'night';
    applyThemeMode(next);
    setThemeModeState(next);
  };

  const isUserAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.email === 'ayahsyirah77@gmail.com' ||
    currentUser?.email === 'asuypower7984@gmail.com' ||
    currentUser?.email?.toLowerCase().includes('admin');

  // Strict RBAC: Only verified vendor role or admin can access Vendor Dashboard. Standard travelers ('user') are blocked.
  const isRegisteredVendor =
    isUserAdmin || currentUser?.role === 'vendor';

  const roleBadgeConfig = isUserAdmin
    ? {
        label: 'MASTER ADMIN',
        shortLabel: 'ADMIN',
        classes: 'bg-red-500/20 text-red-300 border-red-500/40',
        permissionsDesc: 'System & Marketplace Super Admin',
      }
    : currentUser?.role === 'vendor'
    ? {
        label: 'VERIFIED VENDOR',
        shortLabel: 'VENDOR',
        classes: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        permissionsDesc: 'Business Operator & Fleet Control',
      }
    : {
        label: 'TRAVELER',
        shortLabel: 'TRAVELER',
        classes: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        permissionsDesc: 'Standard Explorer & Booking Profile',
      };

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const { webSearch, runWebSearch, clearWebSearch } = useWebSearch(language);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Mobile Notification Center State
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const [isFilterToggled, setIsFilterToggled] = useState(true);

  // Sync unread notification state on new live events
  useEffect(() => {
    const handleNewEvent = () => setHasUnreadNotifications(true);
    window.addEventListener('new-live-event', handleNewEvent);
    window.addEventListener('socket-broadcast', handleNewEvent);
    return () => {
      window.removeEventListener('new-live-event', handleNewEvent);
      window.removeEventListener('socket-broadcast', handleNewEvent);
    };
  }, []);

  // Live Classifieds Count State synced in real-time
  const [jobsCount, setJobsCount] = useState<number>(() => firebaseService.getJobs().length);

  useEffect(() => {
    const handleJobsUpdated = (e: any) => {
      const jobs = e?.detail || firebaseService.getJobs();
      setJobsCount(jobs.length);
    };
    window.addEventListener('jobs-updated', handleJobsUpdated);
    return () => window.removeEventListener('jobs-updated', handleJobsUpdated);
  }, []);

  // Close search dropdown, user menu and notifications on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        mobileSearchRef.current &&
        !mobileSearchRef.current.contains(e.target as Node)
      ) {
        setIsSearchOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserDropdownOpen(false);
      }
      if (notificationRef.current && !notificationRef.current.contains(e.target as Node)) {
        setIsNotificationOpen(false);
      }
    };
    const handleOpenDrawer = () => setIsMobileMenuOpen(true);
    window.addEventListener('open-mobile-drawer', handleOpenDrawer);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('open-mobile-drawer', handleOpenDrawer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Filtered search items
  const q = searchQuery.trim().toLowerCase();

  const matchingPlaces = q
    ? (places || []).filter((p) => {
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.subCategory && p.subCategory.toLowerCase().includes(q)) ||
          p.township.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q))
        );
      }).slice(0, 5)
    : [];

  const matchingEvents = q
    ? (events || []).filter((e) => {
        return (
          e.title.toLowerCase().includes(q) ||
          (e.description && e.description.toLowerCase().includes(q)) ||
          (e.township && e.township.toLowerCase().includes(q)) ||
          (e.date && e.date.toLowerCase().includes(q))
        );
      }).slice(0, 3)
    : [];

  const ALL_TOWNSHIPS: Township[] = [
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

  const matchingTownships = q
    ? ALL_TOWNSHIPS.filter((t) => t.toLowerCase().includes(q)).slice(0, 3)
    : [];

  const totalResults =
    matchingPlaces.length + matchingEvents.length + matchingTownships.length;

  const handleSelectSearchResultPlace = (place: Place) => {
    setIsSearchOpen(false);
    setSearchQuery('');
    clearWebSearch();
    if (onSelectPlace) {
      onSelectPlace(place);
    } else if (onOpenMap) {
      onOpenMap();
    } else {
      onNavigateSection('interactive-map');
    }
  };

  const handleSelectSearchResultEvent = (event: EventNotification) => {
    setIsSearchOpen(false);
    setSearchQuery('');
    clearWebSearch();
    if (onSelectEvent) {
      onSelectEvent(event);
    }
  };

  const handleSelectSearchResultTownship = (township: Township) => {
    setIsSearchOpen(false);
    setSearchQuery('');
    clearWebSearch();
    if (onSelectTownship) {
      onSelectTownship(township);
    } else {
      onOpenPortalsModal();
    }
  };

  // Triple-click logo detection for admin trigger
  const clickCountRef = useRef(0);
  const lastClickTimeRef = useRef(0);

  const handleLogoClick = () => {
    const now = Date.now();
    if (now - lastClickTimeRef.current < 1000) {
      clickCountRef.current += 1;
    } else {
      clickCountRef.current = 1;
    }
    lastClickTimeRef.current = now;

    if (clickCountRef.current >= 3) {
      clickCountRef.current = 0;
      onOpenAdmin();
    } else if (clickCountRef.current === 1) {
      // Normal click returns to top
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Hide on scroll down, reappear on scroll up
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;

      if (currentScrollY > 60) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }

      if (currentScrollY > lastScrollY && currentScrollY > 120) {
        // Scrolling down -> hide navbar
        setIsVisible(false);
        setDirectoriesOpen(false);
        setPortalsOpen(false);
      } else {
        // Scrolling up -> show navbar
        setIsVisible(true);
      }

      setLastScrollY(currentScrollY);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: -10 },
    visible: { opacity: 1, y: 0 },
  };

  // Real-time live notifications consolidation
  const notificationItems = [
    {
      id: 'sos-active',
      category: 'SOS',
      title: language === 'bm' ? 'Kecemasan SOS 24/7' : '24/7 SOS Emergency Ready',
      desc: language === 'bm' ? 'Talian terus Polis, Bomba & Hospital Cameron bersiap sedia.' : 'Direct hotlines to Police, Hospital & Civil Defence on standby.',
      tag: 'CRITICAL',
      tagColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      action: () => {
        setIsNotificationOpen(false);
        if (onOpenSos) {
          onOpenSos();
        } else {
          window.dispatchEvent(new CustomEvent('open-emergency-sos'));
        }
      },
    },
    ...(trafficAlerts && trafficAlerts.length > 0
      ? trafficAlerts.slice(0, 2).map((alert, idx) => ({
          id: `traffic-${idx}`,
          category: 'Traffic',
          title: alert.location || alert.roadName || (language === 'bm' ? 'Amaran Trafik Tanah Tinggi' : 'Highland Traffic Alert'),
          desc: alert.description || alert.message || `${alert.location || 'Route'}: ${alert.status.toUpperCase()} traffic`,
          tag: alert.status.toUpperCase(),
          tagColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          action: () => {
            setIsNotificationOpen(false);
            if (onOpenTraffic) onOpenTraffic();
          },
        }))
      : [
          {
            id: 'traffic-keafarm',
            category: 'Traffic',
            title: language === 'bm' ? 'Trafik Sesak di Kea Farm' : 'Kea Farm Traffic Choke-Point',
            desc: language === 'bm' ? 'Aliran perlahan sekitar pasar pagi & ladang strawberi. Elakkan jam puncak atau guna pintu masuk FT185.' : 'Slow-moving traffic around Kea Farm market. No parallel bypass — visit after 5:30 PM or stay in Brinchang.',
            tag: 'LIVE',
            tagColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
            action: () => {
              setIsNotificationOpen(false);
              if (onOpenTraffic) onOpenTraffic();
            },
          },
        ]),
    ...(hazards && hazards.length > 0
      ? hazards.slice(0, 2).map((hazard, idx) => ({
          id: `hazard-${idx}`,
          category: 'Hazard',
          title: hazard.title || (language === 'bm' ? 'Amaran Bahaya Jalan Raya' : 'Road Hazard Warning'),
          desc: hazard.description || `${hazard.location} - ${hazard.type}`,
          tag: 'HAZARD',
          tagColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
          action: () => {
            setIsNotificationOpen(false);
            if (onOpenTraffic) onOpenTraffic();
          },
        }))
      : [
          {
            id: 'hazard-slope',
            category: 'Hazard',
            title: language === 'bm' ? 'Amaran Cerun & Jalan Licin' : 'Slippery Curves & Slope Caution',
            desc: language === 'bm' ? 'Laluan Tapah-Cameron berwaspada kabus tebal & selekoh basah.' : 'Tapah-Cameron corridor wet corners & thick mist. Maintain safe braking distance.',
            tag: 'CAUTION',
            tagColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
            action: () => {
              setIsNotificationOpen(false);
              if (onOpenTraffic) onOpenTraffic();
            },
          },
        ]),
    {
      id: 'weather-mist',
      category: 'Weather',
      title: language === 'bm' ? 'Cuaca Tanah Tinggi: 18°C Kabus' : 'Highland Weather: 18°C Misty Fog',
      desc: language === 'bm' ? 'Suhu dingin 18°C, kelembapan 85%. Berpotensi gerimis petang.' : 'Cool 18°C temperature, 85% humidity. Light afternoon drizzle expected.',
      tag: '18°C',
      tagColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
      action: () => {
        setIsNotificationOpen(false);
        if (onOpenTraffic) onOpenTraffic();
      },
    },
    {
      id: 'chat-lounge-update',
      category: 'Chat',
      title: language === 'bm' ? 'Lounge Komuniti & Mesej' : 'Community Chat Active',
      desc: language === 'bm' ? 'Pelawat & komuniti berkongsi tips jalan raya & ulasan steamboat.' : 'Travelers & local community sharing live road tips & tea plantation recommendations.',
      tag: 'NEW',
      tagColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
      action: () => {
        setIsNotificationOpen(false);
        if (onOpenChat) onOpenChat();
      },
    },
    {
      id: 'places-update',
      category: 'Places',
      title: language === 'bm' ? 'Direktori Disahkan Terkini' : 'New Verified Places & Directories',
      desc: language === 'bm' ? 'Pusat penginapan glamping & ladang strawberi baharu telah disahkan.' : 'New glamping lodges, scenic tea spots & verified steamboat listings updated.',
      tag: 'PLACES',
      tagColor: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
      action: () => {
        setIsNotificationOpen(false);
        if (onOpenDirectoriesModal) onOpenDirectoriesModal();
      },
    },
  ];

  return (
    <>
      <nav
        aria-label="Main Navigation"
        className={`hidden sm:block fixed top-0 left-0 right-0 z-40 transition-all duration-300 transform ${
          isVisible ? 'translate-y-0' : '-translate-y-full'
        } ${
          isScrolled
            ? 'glass-panel border-b border-white/10 shadow-xl shadow-black/40 py-2.5'
            : 'bg-gradient-to-b from-stone-950/90 via-stone-950/60 to-transparent py-4'
        }`}
      >
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          {/* Logo anchored cleanly to far left */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              onClick={handleLogoClick}
              className="group relative cursor-pointer"
              title={
                language === 'bm'
                  ? 'Klik 3 kali untuk akses Admin'
                  : 'Triple-click logo for Admin Access'
              }
            >
              <CamLogo size="md" />
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="hidden lg:flex lg:flex-1 lg:justify-center items-center gap-1 text-xs font-medium text-stone-200"
          >


            {/* Directories Mega Menu */}
            <motion.div
              variants={itemVariants}
              className="relative"
              onMouseEnter={() => setDirectoriesOpen(true)}
              onMouseLeave={() => setDirectoriesOpen(false)}
            >
              <button
                onClick={() => {
                  setDirectoriesOpen(false);
                  onOpenDirectoriesModal();
                }}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{getTranslation(language, 'nav_explore')}</span>
              </button>

              {/* Directories Dropdown Menu */}
              {directoriesOpen && (
                <div className="absolute top-full left-1/2 -translate-x-1/2 pt-2 w-[880px] transition-all z-50">
                  <div className="glass-panel rounded-2xl p-5 shadow-2xl border border-emerald-500/20 grid grid-cols-4 gap-4 bg-stone-900/95 backdrop-blur-2xl">
                    {/* Food & Beverages */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🍲</span>
                        <span>{getTranslation(language, 'dir_food')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'dining', label: 'Restaurants & Dining' },
                          { key: 'steamboats', label: 'Steamboat' },
                          { key: 'cafes', label: 'Cafes & Bakeries' },
                          { key: 'night_markets_street', label: 'Night Markets & Street Food' },
                          { key: 'bars_nightlife', label: 'Bars & Nightlife' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('food', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Travel & Highland Tourism */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🌄</span>
                        <span>{getTranslation(language, 'dir_travel_highland_tourism')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'attractions_sightseeing', label: 'Attractions & Sightseeing' },
                          { key: 'agrotourism_farms', label: 'Agrotourism & Farms' },
                          { key: 'outdoor_adventure', label: 'Outdoor & Adventure' },
                          { key: 'tour_agencies_guides', label: 'Tour Agencies & Guides' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('travel_tourism', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Accommodation */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{getTranslation(language, 'dir_accommodation')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'hotels_resorts', label: 'Hotels & Resorts' },
                          { key: 'guesthouses', label: 'Guesthouses' },
                          { key: 'chalets', label: 'Chalets' },
                          { key: 'hostels_roomstay', label: 'Hostels / Roomstay' },
                          { key: 'homestay', label: 'Homestays' },
                          { key: 'camping_glamping', label: 'Camping & Glamping' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('accommodation', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Transport & Mobility */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🚗</span>
                        <span>{getTranslation(language, 'dir_transport')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'car_bike_rentals', label: 'Car & Bike Rentals' },
                          { key: 'taxi_ehailing', label: 'Taxi & E-Hailing' },
                          { key: 'auto_repair_roadside', label: 'Auto Repair & Roadside' },
                          { key: 'tyre_shop', label: 'Tyre Shop' },
                          { key: 'car_battery_shop', label: 'Car Battery Shop' },
                          { key: 'fuel_ev_charging', label: 'Fuel & EV Charging' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('transport', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Local Services & Amenities */}
                    <div className="space-y-2 pt-2 border-t border-white/5">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🏥</span>
                        <span>{getTranslation(language, 'dir_local_services')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'clinic_hospital', label: 'Clinic / Hospital' },
                          { key: 'health_wellness', label: 'Health & Wellness' },
                          { key: 'banking_financial', label: 'Banking & Financial' },
                          { key: 'logistics_freight', label: 'Logistics & Freight' },
                          { key: 'property_real_estate', label: 'Property & Real Estate' },
                          { key: 'event_business_support', label: 'Event & Business Support' },
                          { key: 'public_toilets_restrooms', label: 'Public Toilets & Restrooms' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('local_services', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Shopping & Local Produce */}
                    <div className="space-y-2 pt-2 border-t border-white/5">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🛍️</span>
                        <span>{getTranslation(language, 'dir_shopping')}</span>
                      </div>
                      <ul className="space-y-1 text-xs">
                        {[
                          { key: 'fresh_markets_produce', label: 'Fresh Markets & Produce' },
                          { key: 'souvenirs_handicrafts', label: 'Souvenirs & Handicrafts' },
                          { key: 'convenience_groceries', label: 'Convenience & Groceries' },
                          { key: 'retail_apparel', label: 'Retail & Apparel' },
                          { key: 'telecommunication', label: 'Telecommunication' },
                          { key: 'gadgets', label: 'Gadgets' },
                        ].map((sub) => (
                          <li key={sub.key}>
                            <button
                              onClick={() => {
                                onSelectCategory('shopping', sub.key as SubCategory);
                                setDirectoriesOpen(false);
                              }}
                              className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Services & Utilities */}
                    <div className="space-y-2 col-span-2 pt-2 border-t border-white/5">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400 border-b border-emerald-500/20 pb-1 flex items-center gap-1.5">
                        <span>🛠️</span>
                        <span>{getTranslation(language, 'dir_services_utilities')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 text-xs">
                        <ul className="space-y-1">
                          {[
                            { key: 'plumbing_electrical', label: 'Plumbing & Electrical' },
                            { key: 'locksmith_access', label: 'Locksmith & Access Services' },
                            { key: 'carpentry_construction', label: 'Carpentry & Construction' },
                            { key: 'pest_control', label: 'Pest Control & Fumigation' },
                          ].map((sub) => (
                            <li key={sub.key}>
                              <button
                                onClick={() => {
                                  onSelectCategory('services_utilities', sub.key as SubCategory);
                                  setDirectoriesOpen(false);
                                }}
                                className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                              >
                                {sub.label}
                              </button>
                            </li>
                          ))}
                        </ul>
                        <ul className="space-y-1">
                          {[
                            { key: 'laundry_dry_cleaning', label: 'Laundry & Dry Cleaning' },
                            { key: 'housekeeping_maid', label: 'Housekeeping & Maid Services' },
                            { key: 'cooking_gas_delivery', label: 'Cooking Gas (LPG) Delivery' },
                          ].map((sub) => (
                            <li key={sub.key}>
                              <button
                                onClick={() => {
                                  onSelectCategory('services_utilities', sub.key as SubCategory);
                                  setDirectoriesOpen(false);
                                }}
                                className="text-stone-300 hover:text-emerald-300 hover:translate-x-1 transition-all block py-0.5 text-left w-full cursor-pointer"
                              >
                                {sub.label}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>

            {/* Hub (Renamed Portals) */}
            <motion.div
              variants={itemVariants}
              className="relative"
              onMouseEnter={() => setPortalsOpen(true)}
              onMouseLeave={() => setPortalsOpen(false)}
            >
              <button
                onClick={() => {
                  setPortalsOpen(false);
                  onOpenPortalsModal();
                }}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{language === 'bm' ? 'Portal Rasmi' : 'Portals'}</span>
              </button>
              
              {/* Portals Dropdown */}
              {portalsOpen && (
                <div className="absolute top-full left-1/2 -translate-x-1/2 pt-2 w-64 transition-all z-50">
                  <div className="glass-panel rounded-2xl p-2 shadow-2xl border border-emerald-500/20 bg-stone-900/95 backdrop-blur-2xl space-y-1">
                    <button
                      onClick={() => {
                        setPortalsOpen(false);
                        onOpenPortalsModal();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-emerald-600/20 text-left text-xs font-bold text-stone-200 hover:text-white transition-all cursor-pointer group"
                    >
                      <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400 group-hover:bg-emerald-500 group-hover:text-black transition-colors">
                        <Layers className="w-3.5 h-3.5" />
                      </div>
                      <span>{language === 'bm' ? 'Portal Rasmi & Pekan' : 'Official Portals & Towns'}</span>
                    </button>




                  </div>
                </div>
              )}
            </motion.div>
 
            {/* Map */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenMap) {
                  onOpenMap();
                } else {
                  onNavigateSection('interactive-map');
                }
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{getTranslation(language, 'nav_map')}</span>
            </motion.button>

            {/* Itinerary */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenItinerary) {
                  onOpenItinerary();
                } else {
                  onNavigateSection('interactive-map');
                }
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Route className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{language === 'bm' ? 'Itinerari' : 'Itinerary'}</span>
            </motion.button>

            {/* Menu & Signboard Translator (PC View) */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenTranslator) {
                  onOpenTranslator();
                } else {
                  window.dispatchEvent(new CustomEvent('open-menu-translator'));
                }
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title={language === 'bm' ? 'Penterjemah Menu & Papan Tanda' : 'Menu & Signboard Translator'}
            >
              <ScanText className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span>{language === 'bm' ? 'Penterjemah' : 'Translator'}</span>
            </motion.button>

            {/* Bus Schedules & Fares (PC View) */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenBusSchedule) {
                  onOpenBusSchedule();
                } else {
                  window.dispatchEvent(new CustomEvent('open-bus-schedule'));
                }
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title={language === 'bm' ? 'Jadual & Tambang Bas Terminal Freesia' : 'Express & Local Bus Schedules (Terminal Freesia)'}
            >
              <Bus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>{language === 'bm' ? 'Bas' : 'Bus'}</span>
            </motion.button>

            {/* Taxi Fare Calculator (PC View) */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenTaxiCalculator) {
                  onOpenTaxiCalculator();
                } else {
                  window.dispatchEvent(new CustomEvent('open-taxi-calculator'));
                }
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title={language === 'bm' ? 'Kalkulator Tambang Teksi Tanah Rata' : 'Tanah Rata Taxi Fare Calculator'}
            >
              <CarTaxiFront className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{language === 'bm' ? 'Teksi' : 'Taxi'}</span>
            </motion.button>

            {/* Non-Citizen Hospital Fee */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-foreigner-medical-charges'));
              }}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title={language === 'bm' ? 'Caj Hospital Bukan Warganegara' : 'Non-Citizen Hospital Fee Schedule'}
            >
              <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>{language === 'bm' ? 'Fi Hospital' : 'Non-Citizen Hospital Fee'}</span>
            </motion.button>

            {/* Gallery - Hidden in PC view as requested */}
            <motion.button
              variants={itemVariants}
              onClick={() => {
                if (onOpenGalleryModal) {
                  onOpenGalleryModal();
                } else {
                  onNavigateSection('interactive-gallery');
                }
              }}
              className="hidden items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-white/10 text-stone-300 hover:text-white transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
              <span>{getTranslation(language, 'nav_gallery')}</span>
            </motion.button>

          </motion.div>

          {/* Right Action Container: Language Toggle, Notification Bell & User Profile pushed to far right */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 ml-auto">

            {/* Desktop Quick Language Switcher */}
            <div className="hidden md:flex items-center p-0.5 rounded-full bg-stone-900/90 border border-white/10 text-[11px] font-bold shrink-0">
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('bm')}
                className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  language === 'bm'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                BM
              </button>
            </div>

            {/* Desktop Dark Mode / Night Mode Switcher */}
            <button
              type="button"
              onClick={handleToggleThemeMode}
              className={`hidden md:flex items-center gap-1 h-9 px-2.5 rounded-full border text-[11px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                themeMode === 'night'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                  : 'bg-stone-900/90 border-white/10 text-stone-300 hover:text-white hover:border-emerald-500/40'
              }`}
              title={
                themeMode === 'night'
                  ? language === 'bm'
                    ? 'Mod Malam Aktif — Klik untuk Mod Gelap'
                    : 'Night Mode Active — Click for Dark Mode'
                  : language === 'bm'
                  ? 'Mod Gelap Aktif — Klik untuk Mod Malam'
                  : 'Dark Mode Active — Click for Night Mode'
              }
              aria-label="Toggle Dark or Night Mode"
            >
              {themeMode === 'night' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{language === 'bm' ? 'Malam' : 'Night'}</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{language === 'bm' ? 'Gelap' : 'Dark'}</span>
                </>
              )}
            </button>

            {/* Notification Bell (Shared across PC & Mobile View) */}
            <div className="relative" ref={notificationRef}>
              <button
                onClick={() => {
                  setIsNotificationOpen(!isNotificationOpen);
                  setHasUnreadNotifications(false);
                }}
                aria-label="Highland Notifications"
                className="relative flex items-center justify-center w-9 h-9 rounded-full bg-stone-900/90 border border-white/15 text-stone-200 hover:text-white hover:border-emerald-500/40 transition-all cursor-pointer shadow-md active:scale-95"
                title={language === 'bm' ? 'Pemberitahuan Tanah Tinggi' : 'Highland Live Updates'}
              >
                <Bell className="w-4 h-4 text-stone-200" />
                {hasUnreadNotifications && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-stone-950 animate-pulse" />
                )}
              </button>

              {/* Notification Dropdown Panel */}
              <AnimatePresence>
                {isNotificationOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute top-full right-0 mt-2 w-[88vw] max-w-sm rounded-2xl bg-stone-900/98 backdrop-blur-2xl border border-emerald-500/30 shadow-2xl p-3 z-50 text-stone-100 space-y-2.5"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-1.5">
                        <BellRing className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs font-black text-white">
                          {language === 'bm' ? 'Notifikasi & Amaran' : 'Highland Live Updates'}
                        </span>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                        {notificationItems.length} {language === 'bm' ? 'Aktif' : 'Live'}
                      </span>
                    </div>

                    <div
                      onScroll={() => setHasUnreadNotifications(false)}
                      className="max-h-72 overflow-y-auto space-y-1.5 pr-0.5 scrollbar-thin"
                    >
                      {notificationItems.map((item) => (
                        <button
                          key={item.id}
                          onClick={item.action}
                          className="w-full p-2 rounded-xl bg-stone-950/60 hover:bg-stone-800/80 border border-white/5 text-left transition-colors cursor-pointer group flex items-start gap-2.5"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="font-bold text-xs text-stone-200 group-hover:text-emerald-300 truncate">
                                {item.title}
                              </span>
                              <span className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase shrink-0 ${item.tagColor}`}>
                                {item.tag}
                              </span>
                            </div>
                            <p className="text-[10px] text-stone-400 leading-relaxed line-clamp-2">
                              {item.desc}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>

                    <div className="pt-1 border-t border-white/10 flex items-center justify-between text-[10px] text-stone-400">
                      <span>{language === 'bm' ? 'Ketik item untuk lihat status semasa' : 'Tap item to view live status'}</span>
                      <button
                        onClick={() => setIsNotificationOpen(false)}
                        className="text-emerald-400 font-bold hover:underline cursor-pointer"
                      >
                        {language === 'bm' ? 'Tutup' : 'Close'}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Dedicated Main Page -> Vendor Dashboard Quick Jump Button & Alerts Bell (Strictly for Logged-In Vendors & Admins) */}
            {currentUser && isRegisteredVendor && onOpenVendorAlerts && (
              <button
                type="button"
                onClick={onOpenVendorAlerts}
                className="relative flex items-center justify-center w-9 h-9 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-300 hover:text-white transition-all active:scale-95 cursor-pointer shrink-0 shadow-md"
                title={language === 'bm' ? 'Amaran Tempahan & Pembayaran Vendor' : 'Vendor Booking & Payment Alerts'}
                aria-label="Vendor Booking Alerts"
              >
                <BellRing className={`w-4 h-4 ${vendorAlertCount > 0 ? 'animate-bounce text-amber-200' : ''}`} />
                {vendorAlertCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-stone-950 shadow">
                    {vendorAlertCount}
                  </span>
                )}
              </button>
            )}

            {currentUser && isRegisteredVendor && onOpenVendorPortal && (
              <button
                type="button"
                onClick={onOpenVendorPortal}
                className="flex items-center gap-1.5 h-9 px-2.5 sm:px-3.5 rounded-full bg-gradient-to-r from-amber-500/25 via-amber-600/20 to-orange-500/20 hover:from-amber-500/40 hover:to-orange-500/35 border border-amber-400/60 text-amber-200 hover:text-white text-[11px] sm:text-xs font-extrabold shadow-lg shadow-amber-950/40 transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap"
                title={language === 'bm' ? 'Buka Papan Pemuka Peniaga' : 'Jump to Vendor Dashboard'}
              >
                <Store className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="hidden sm:inline">{language === 'bm' ? 'Papan Pemuka Vendor' : 'Vendor Dashboard'}</span>
                <span className="sm:hidden">Vendor</span>
              </button>
            )}

            {/* Desktop / PC View: User Profile / Sign In Button */}
            <div className="hidden sm:flex sm:items-center shrink-0 relative" ref={userMenuRef}>
              {currentUser ? (
                <div className="relative">
                  <button
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="flex items-center gap-2 h-9 px-3 rounded-full bg-stone-900 border border-white/10 text-stone-200 hover:border-emerald-500/50 transition-colors cursor-pointer shadow-sm shrink-0"
                    title={`${currentUser.displayName} (${roleBadgeConfig.label})`}
                  >
                    <div className="w-5 h-5 rounded-full overflow-hidden border border-emerald-400 shrink-0 bg-stone-950 flex items-center justify-center">
                      <img
                        src={safeSrc(currentUser.photoURL, DEFAULT_AVATAR_IMAGE)}
                        alt={currentUser.displayName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="max-w-[80px] sm:max-w-[100px] truncate font-bold text-xs leading-none text-stone-100">
                      {currentUser.displayName}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black border uppercase shrink-0 ${roleBadgeConfig.classes}`}>
                      {roleBadgeConfig.shortLabel}
                    </span>
                    <ChevronDown className={`w-3 h-3 text-stone-400 transition-transform ${userDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Logged in User Menu Dropdown */}
                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-stone-900/98 border border-emerald-500/30 shadow-2xl p-2.5 z-50 text-xs backdrop-blur-xl space-y-1">
                      <div className="p-2 border-b border-white/10 mb-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold text-white truncate">{currentUser.displayName}</p>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black border uppercase shrink-0 ${roleBadgeConfig.classes}`}>
                            {roleBadgeConfig.label}
                          </span>
                        </div>
                        <p className="text-[10px] text-stone-400 truncate">{currentUser.email}</p>
                        <p className="text-[9px] text-stone-500 font-mono">{roleBadgeConfig.permissionsDesc}</p>
                      </div>

                      {(!isRegisteredVendor || isUserAdmin) && (
                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            onOpenUserDashboard();
                          }}
                          className="w-full p-2 rounded-xl text-left hover:bg-stone-800 text-stone-200 hover:text-white flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <User className="w-4 h-4 text-emerald-400" />
                          <span>{language === 'bm' ? 'Papan Pemuka Pelawat & Tempatan' : 'Traveler & Local Dashboard'}</span>
                        </button>
                      )}

                      {isRegisteredVendor && (
                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            if (onOpenVendorPortal) onOpenVendorPortal();
                          }}
                          className="w-full p-2 rounded-xl text-left bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 hover:text-white border border-amber-500/30 flex items-center justify-between gap-2 transition-colors cursor-pointer font-bold"
                        >
                          <div className="flex items-center gap-2">
                            <Store className="w-4 h-4 text-amber-400" />
                            <span>{language === 'bm' ? 'Portal Vendor' : 'Vendor Dashboard'}</span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-amber-500/20 text-amber-300 font-mono uppercase">Vendor</span>
                        </button>
                      )}

                      {isUserAdmin && (
                        <button
                          onClick={() => {
                            setUserDropdownOpen(false);
                            onOpenAdmin();
                          }}
                          className="w-full p-2 rounded-xl text-left hover:bg-stone-800 text-red-300 hover:text-red-200 flex items-center justify-between transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-red-400" />
                            <span>{language === 'bm' ? 'Panel Kawalan Admin' : 'Admin Control Room'}</span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-red-500/20 text-red-300 font-mono font-bold">Admin</span>
                        </button>
                      )}

                      <div className="border-t border-white/10 pt-1 mt-1">
                        <button
                          onClick={async () => {
                            setUserDropdownOpen(false);
                            await firebaseService.signOut();
                          }}
                          className="w-full p-2 rounded-xl text-left hover:bg-rose-950/50 text-rose-300 hover:text-rose-100 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 text-rose-400" />
                          <span>{language === 'bm' ? 'Log Keluar' : 'Sign Out'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={onOpenUserDashboard}
                    className="flex items-center gap-1.5 h-9 px-3 rounded-full bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-xs font-bold text-stone-200 hover:text-white transition-colors cursor-pointer shadow-sm shrink-0"
                    title="Open Highland Hub Dashboard"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="leading-none whitespace-nowrap">
                      {language === 'bm' ? 'Hab Saya' : 'My Hub'}
                    </span>
                  </button>
                  <button
                    onClick={onOpenAuth}
                    className="flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 hover:text-white transition-colors cursor-pointer shadow-sm shrink-0"
                    title="Sign In"
                  >
                    <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="leading-none whitespace-nowrap">{getTranslation(language, 'nav_signin')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Mobile View: Circular User Avatar (Opens Explorer Drawer) */}
            <div className="flex sm:hidden items-center">
              <button
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="User Profile & Menu"
                className="relative w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-emerald-500 shadow-md ring-2 ring-emerald-500/25 active:scale-95 transition-transform cursor-pointer overflow-hidden flex items-center justify-center shrink-0"
              >
                <img
                  src={safeSrc(currentUser?.photoURL, DEFAULT_AVATAR_IMAGE)}
                  alt={currentUser?.displayName || 'User Avatar'}
                  className="w-full h-full rounded-full object-cover bg-stone-950"
                />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-stone-950" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile View Row 2: Search field matching attached image */}
        <div className="block sm:hidden px-4 pt-2.5 pb-1 max-w-7xl mx-auto">
          <div ref={mobileSearchRef} className="relative w-full">
            <div className="relative flex items-center bg-stone-900/80 backdrop-blur-xl border border-white/15 focus-within:border-emerald-400/80 rounded-2xl px-3.5 py-2 shadow-lg transition-all">
              <Search className="w-4 h-4 text-emerald-400 shrink-0 mr-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    e.preventDefault();
                    setIsSearchOpen(true);
                    runWebSearch(searchQuery);
                  }
                }}
                onFocus={() => setIsSearchOpen(true)}
                placeholder={
                  language === 'bm'
                    ? 'Cari direktori atau tekan Enter untuk web...'
                    : 'Search directories & live web (Enter)...'
                }
                className="w-full bg-transparent text-xs text-stone-100 placeholder-stone-400 outline-none"
              />
              {searchQuery ? (
                <div className="flex items-center gap-1 ml-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(true);
                      runWebSearch(searchQuery);
                    }}
                    disabled={webSearch.isSearching}
                    className="px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    title={language === 'bm' ? 'Cari di Web' : 'Search Live Web'}
                  >
                    <Globe className="w-3 h-3" />
                    <span>{language === 'bm' ? 'Web' : 'Web'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      clearWebSearch();
                      setIsSearchOpen(false);
                    }}
                    className="p-1 text-stone-400 hover:text-white cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setIsFilterToggled(!isFilterToggled)}
                  className={`w-10 h-5 rounded-full p-0.5 transition-colors flex items-center cursor-pointer shrink-0 ${
                    isFilterToggled ? 'bg-emerald-500 justify-end' : 'bg-stone-700 justify-start'
                  }`}
                  title={isFilterToggled ? 'Filter Active' : 'Filter Off'}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
                </button>
              )}
            </div>

            {/* Mobile Autocomplete + Web Search Dropdown */}
            {isSearchOpen && q.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 max-h-[72vh] overflow-y-auto rounded-2xl bg-stone-900/98 backdrop-blur-2xl border border-emerald-500/30 shadow-2xl p-2 z-50 text-stone-100 space-y-2">
                {totalResults === 0 ? (
                  <div className="px-2 py-1.5 text-center text-xs text-stone-400">
                    <p className="font-medium text-stone-300">
                      {language === 'bm'
                        ? `Tiada padanan direktori untuk "${searchQuery}"`
                        : `No local directory matches for "${searchQuery}"`}
                    </p>
                  </div>
                ) : (
                  <>
                    {matchingPlaces.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Compass className="w-3 h-3" />
                          <span>Places ({matchingPlaces.length})</span>
                        </div>
                        {matchingPlaces.map((place) => (
                          <button
                            key={place.id}
                            onClick={() => handleSelectSearchResultPlace(place)}
                            className="w-full p-2 rounded-xl hover:bg-stone-800/90 text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <img
                              src={safeSrc(place.imageUrl, DEFAULT_PLACE_IMAGE)}
                              alt={place.name}
                              className="w-8 h-8 rounded-lg object-cover bg-stone-950 border border-white/10 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-emerald-300 truncate">
                                {place.name}
                              </div>
                              <div className="text-[10px] text-stone-400 truncate flex items-center gap-1 mt-0.5">
                                <span className="text-emerald-400 font-mono font-bold">{place.township}</span>
                                <span>•</span>
                                <span className="capitalize">{place.category}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingEvents.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Calendar className="w-3 h-3" />
                          <span>Events ({matchingEvents.length})</span>
                        </div>
                        {matchingEvents.map((event) => (
                          <button
                            key={event.id}
                            onClick={() => handleSelectSearchResultEvent(event)}
                            className="w-full p-2 rounded-xl hover:bg-stone-800/90 text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0">
                              <Calendar className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-amber-300 truncate">
                                {event.title}
                              </div>
                              <div className="text-[10px] text-stone-400 truncate">
                                {event.date} • {event.township}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingTownships.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-teal-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Building2 className="w-3 h-3" />
                          <span>Townships ({matchingTownships.length})</span>
                        </div>
                        {matchingTownships.map((town) => (
                          <button
                            key={town}
                            onClick={() => handleSelectSearchResultTownship(town)}
                            className="w-full p-2 rounded-xl hover:bg-stone-800/90 text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <div className="p-1.5 rounded-lg bg-teal-500/20 text-teal-400 shrink-0">
                              <MapPin className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-teal-300 truncate">
                                {town}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <WebSearchResultsBlock
                  query={searchQuery}
                  language={language}
                  webSearch={webSearch}
                  onRunWebSearch={runWebSearch}
                  onClearWebSearch={clearWebSearch}
                  hasLocalResults={totalResults > 0}
                />
              </div>
            )}
          </div>
        </div>

        {/* Mobile View Row 3: 6 Transparent Glassmorphism Cards */}
        <div className="block sm:hidden px-3 pt-1.5 pb-2 max-w-7xl mx-auto">
          <div className="grid grid-cols-6 gap-1 w-full">
            {/* 1. Traffic (Active emerald glow as in image) */}
            <button
              onClick={() => {
                if (onOpenTraffic) {
                  onOpenTraffic();
                } else {
                  window.dispatchEvent(new CustomEvent('open-traffic-modal'));
                }
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-emerald-500/15 border-2 border-emerald-400/80 shadow-[0_0_15px_rgba(52,211,153,0.3)] active:scale-95 transition-all text-emerald-400 cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <Car className="w-4 h-4 text-emerald-400" />
              </div>
              <span className="text-[7.5px] font-bold text-center leading-none mt-1 text-emerald-300 tracking-tight truncate w-full px-0.5">
                Traffic
              </span>
            </button>

            {/* 2. Masjid & Surau */}
            <button
              onClick={() => {
                if (onOpenMasjidModal) {
                  onOpenMasjidModal();
                } else {
                  window.dispatchEvent(new CustomEvent('open-masjid-modal'));
                }
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-stone-900/60 backdrop-blur-md border border-white/10 hover:border-emerald-500/40 active:scale-95 transition-all text-stone-300 hover:text-white cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <MasjidIcon className="w-4 h-4 text-teal-400" />
              </div>
              <span className="text-[7.5px] font-semibold text-center leading-none mt-1 text-stone-200 tracking-tight truncate w-full px-0.5">
                Masjid
              </span>
            </button>

            {/* 3. Currency */}
            <button
              onClick={() => {
                if (onOpenCurrencyConverter) {
                  onOpenCurrencyConverter();
                } else {
                  window.dispatchEvent(new CustomEvent('open-currency-converter'));
                }
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-stone-900/60 backdrop-blur-md border border-white/10 hover:border-emerald-500/40 active:scale-95 transition-all text-stone-300 hover:text-white cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
              </div>
              <span className="text-[7.5px] font-semibold text-center leading-none mt-1 text-stone-200 tracking-tight truncate w-full px-0.5">
                Currency
              </span>
            </button>

            {/* 4. Bus Schedules & Fares */}
            <button
              onClick={() => {
                if (onOpenBusSchedule) {
                  onOpenBusSchedule();
                } else {
                  window.dispatchEvent(new CustomEvent('open-bus-schedule'));
                }
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-stone-900/60 backdrop-blur-md border border-cyan-500/25 hover:border-cyan-400/60 active:scale-95 transition-all text-stone-300 hover:text-white cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <Bus className="w-4 h-4 text-cyan-400" />
              </div>
              <span className="text-[7.5px] font-semibold text-center leading-none mt-1 text-cyan-200 tracking-tight truncate w-full px-0.5">
                {language === 'bm' ? 'Bas' : 'Bus'}
              </span>
            </button>

            {/* 5. Taxi Calculator (immediately after Bus) */}
            <button
              onClick={() => {
                if (onOpenTaxiCalculator) {
                  onOpenTaxiCalculator();
                } else {
                  window.dispatchEvent(new CustomEvent('open-taxi-calculator'));
                }
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-stone-900/60 backdrop-blur-md border border-amber-500/25 hover:border-amber-400/60 active:scale-95 transition-all text-stone-300 hover:text-white cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <CarTaxiFront className="w-4 h-4 text-amber-400" />
              </div>
              <span className="text-[7.5px] font-semibold text-center leading-none mt-1 text-amber-200 tracking-tight truncate w-full px-0.5">
                {language === 'bm' ? 'Teksi' : 'Taxi'}
              </span>
            </button>

            {/* 6. Non-Citizen Hospital Fee */}
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent('open-foreigner-medical-charges'));
              }}
              className="flex flex-col items-center justify-center p-1 rounded-2xl bg-stone-900/60 backdrop-blur-md border border-white/10 hover:border-rose-500/40 active:scale-95 transition-all text-stone-300 hover:text-white cursor-pointer min-h-[60px]"
            >
              <div className="p-0.5">
                <FileText className="w-4 h-4 text-rose-400" />
              </div>
              <span className="text-[7px] font-semibold text-center leading-none mt-1 text-stone-200 tracking-tighter truncate w-full px-0">
                {language === 'bm' ? 'Fi Hosp.' : 'Hospital'}
              </span>
            </button>
          </div>
        </div>
      </nav>

      {/* Graphic & Unique Mobile Slide-Out Navigation Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-[120] lg:hidden">
            {/* Semi-transparent dark backdrop overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-stone-950/85 backdrop-blur-md cursor-pointer"
              aria-hidden="true"
            />

            {/* Graphic Slide-out Drawer Container */}
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 240 }}
              className="fixed top-0 bottom-0 left-0 h-full w-[85vw] max-w-sm bg-gradient-to-b from-stone-950 via-stone-900 to-stone-950 border-r border-emerald-500/30 shadow-[0_0_50px_rgba(16,185,129,0.25)] p-4 sm:p-5 flex flex-col justify-between overflow-y-auto touch-pan-y z-50 text-stone-100 relative pb-8"
            >
              {/* Background ambient glow effect */}
              <div className="absolute top-0 left-0 right-0 h-48 bg-gradient-to-b from-emerald-600/15 via-teal-500/5 to-transparent pointer-events-none" />

              <div className="space-y-4 relative z-10">
                {/* Top Header of Drawer: Logo & Glowing Close 'X' Button */}
                <div className="flex items-center justify-between pb-3 border-b border-emerald-500/20">
                  <div className="flex items-center gap-2">
                    <CamLogo size="sm" />
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      Explorer Portal
                    </span>
                  </div>
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="flex items-center justify-center min-h-[44px] min-w-[44px] p-2.5 rounded-2xl bg-stone-900/90 border border-emerald-500/30 text-emerald-400 hover:text-white hover:bg-emerald-950/60 transition-all cursor-pointer shadow-md active:scale-95"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Graphic Profile Card with Small Circular Avatar & Username Below Icon - Interactive Account Link */}
                <div
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    if (!currentUser) {
                      onOpenAuth();
                    } else if (isRegisteredVendor && !isUserAdmin && onOpenVendorPortal) {
                      onOpenVendorPortal();
                    } else {
                      onOpenUserDashboard();
                    }
                  }}
                  className="p-4 rounded-2xl bg-stone-900/90 border border-emerald-500/35 hover:border-emerald-400 flex flex-col items-center justify-center text-center shadow-xl relative overflow-hidden select-none cursor-pointer group transition-all"
                  aria-label="User Profile Info"
                  title={currentUser ? 'Open Account Dashboard' : 'Sign In / Register'}
                >
                  {/* Small Circle Avatar Container with Ring */}
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full p-[2px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-emerald-500 shadow-md shadow-emerald-950 group-hover:scale-105 transition-transform">
                      <img
                        src={safeSrc(currentUser?.photoURL, DEFAULT_AVATAR_IMAGE)}
                        alt={currentUser?.displayName || 'User Avatar'}
                        className="w-full h-full rounded-full object-cover bg-stone-950"
                      />
                    </div>
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-stone-950 shadow-sm animate-pulse" />
                  </div>

                  {/* Username & Info Placed Below Icon */}
                  <div className="mt-2.5 space-y-1 w-full">
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      <p className="font-bold text-sm text-stone-100 group-hover:text-emerald-300 transition-colors truncate">
                        {currentUser?.displayName || (language === 'bm' ? 'Pelawat (Log Masuk)' : 'Guest (Tap to Sign In)')}
                      </p>
                      {currentUser && (
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black border uppercase shrink-0 ${roleBadgeConfig.classes}`}>
                          {roleBadgeConfig.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-400 truncate">
                      {currentUser?.email || (language === 'bm' ? 'Klik untuk akses akaun' : 'Tap for account settings')}
                    </p>
                  </div>
                </div>

                {/* Graphic Highland Telemetry Widget */}
                <div className="p-3 rounded-2xl bg-stone-950/80 border border-white/10 flex items-center justify-between text-xs shadow-inner">
                  <div className="flex items-center gap-2">
                    <CloudSun className="w-4 h-4 text-cyan-400 animate-pulse shrink-0" />
                    <div>
                      <span className="font-bold text-stone-200 block leading-tight">18°C Misty Climate</span>
                      <span className="text-[10px] text-stone-400 font-mono">Elevation 1,440m</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold border border-emerald-500/30">
                    Live Telemetry
                  </span>
                </div>

                {/* Mobile PWA Install Prompt */}
                <div className="pt-1">
                  <PWAInstallButton variant="fullWidth" />
                </div>

                {/* Section Title */}
                <div className="pt-2 flex items-center justify-between text-[10px] font-mono font-bold text-emerald-400 tracking-wider uppercase border-b border-white/5 pb-1">
                  <span>Explore Highlands</span>
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                </div>

                {/* Vertical Graphic Card Links */}
                <nav className="space-y-2">
                  {/* Mobile Dark / Night Mode Toggle */}
                  <button
                    type="button"
                    onClick={handleToggleThemeMode}
                    className={`w-full p-2.5 rounded-2xl flex items-center justify-between gap-3 border transition-all cursor-pointer text-left ${
                      themeMode === 'night'
                        ? 'bg-amber-950/30 border-amber-500/40 text-amber-100'
                        : 'bg-stone-900/70 border-white/10 text-stone-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-stone-950 border border-white/10 flex items-center justify-center shrink-0">
                        {themeMode === 'night' ? (
                          <Moon className="w-4 h-4 text-amber-300" />
                        ) : (
                          <Sun className="w-4 h-4 text-emerald-400" />
                        )}
                      </div>
                      <div>
                        <span className="text-xs font-bold block">
                          {themeMode === 'night'
                            ? language === 'bm'
                              ? 'Mod Malam Aktif'
                              : 'Night Mode Active'
                            : language === 'bm'
                            ? 'Mod Gelap Aktif'
                            : 'Dark Mode Active'}
                        </span>
                        <span className="text-[10px] text-stone-400 block">
                          {language === 'bm'
                            ? 'Ketik untuk tukar Mod Gelap / Malam'
                            : 'Tap to switch Dark / Night Mode'}
                        </span>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-white/10 text-[10px] font-mono font-bold">
                      {themeMode === 'night' ? 'NIGHT' : 'DARK'}
                    </span>
                  </button>

                  {/* Traveler Profile Link (Only for non-vendors and non-admins — works for both signed-in users & local guests) */}
                  {!isRegisteredVendor && !isUserAdmin && (
                    <button
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        onOpenUserDashboard();
                      }}
                      className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-gradient-to-r from-emerald-600/30 via-emerald-500/20 to-teal-500/20 hover:from-emerald-600/40 hover:to-teal-500/30 text-white border border-emerald-400/50 shadow-lg shadow-emerald-950/40 transition-all cursor-pointer text-left group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/30 border border-emerald-400/50 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <User className="w-4 h-4 text-emerald-300" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs font-black text-white block group-hover:text-emerald-300 transition-colors">
                          {language === 'bm' ? 'Profil Pelawat & Papan Pemuka' : 'Traveler Profile & Dedicated Dashboard'}
                        </span>
                        <span className="text-[10px] text-emerald-300/80 block truncate">
                          {currentUser ? currentUser.displayName : (language === 'bm' ? 'Buka Hab Tanah Tinggi (Luar Talian)' : 'Open Highland Hub, Stamps & Planner')}
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-1 transition-all shrink-0" />
                    </button>
                  )}

                  {/* Bus Schedules & Fares */}
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onOpenBusSchedule) {
                        onOpenBusSchedule();
                      } else {
                        window.dispatchEvent(new CustomEvent('open-bus-schedule'));
                      }
                    }}
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-stone-900/60 hover:bg-stone-800/90 text-stone-200 hover:text-white border border-white/5 hover:border-cyan-500/40 transition-all cursor-pointer text-left group shadow-md"
                  >
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Bus className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-xs font-bold text-stone-100 block group-hover:text-cyan-300 transition-colors">
                        {language === 'bm' ? 'Jadual & Tambang Bas' : 'Express & Local Bus Schedules'}
                      </span>
                      <span className="text-[10px] text-stone-400 block truncate">
                        Terminal Freesia, Tanah Rata · MYT Live
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-stone-500 group-hover:text-cyan-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </button>

                  {/* Tanah Rata Taxi Fare Calculator */}
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onOpenTaxiCalculator) {
                        onOpenTaxiCalculator();
                      } else {
                        window.dispatchEvent(new CustomEvent('open-taxi-calculator'));
                      }
                    }}
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-stone-900/60 hover:bg-stone-800/90 text-stone-200 hover:text-white border border-white/5 hover:border-amber-500/40 transition-all cursor-pointer text-left group shadow-md"
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <CarTaxiFront className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-xs font-bold text-stone-100 block group-hover:text-amber-300 transition-colors">
                        {language === 'bm' ? 'Kalkulator Tambang Teksi' : 'Taxi Fare Calculator'}
                      </span>
                      <span className="text-[10px] text-stone-400 block truncate">
                        Tanah Rata Taxi Stand · Offline MYR
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-stone-500 group-hover:text-amber-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </button>

                  {/* Classifieds & Job Postings */}
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onOpenClassifiedsModal) {
                        onOpenClassifiedsModal();
                      } else {
                        onNavigateSection('portals-section');
                      }
                    }}
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-stone-900/60 hover:bg-stone-800/90 text-stone-200 hover:text-white border border-white/5 hover:border-amber-500/40 transition-all cursor-pointer text-left group shadow-md"
                  >
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Briefcase className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0 flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-100 block group-hover:text-amber-300 transition-colors">
                        {language === 'bm' ? 'Kerja & Iklan' : 'Classifieds & Job Postings'}
                      </span>
                      {jobsCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold border border-amber-500/30">
                          {jobsCount}
                        </span>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-stone-500 group-hover:text-amber-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </button>

                  {/* Business Vendor Portal (Only visible to admin and registered vendors) */}
                  {(isUserAdmin || isRegisteredVendor) && (
                    <>
                      <button
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          if (onOpenVendorPortal) onOpenVendorPortal();
                        }}
                        className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-amber-950/30 hover:bg-amber-900/50 text-amber-300 hover:text-white border border-amber-500/30 transition-all cursor-pointer text-left group shadow-md"
                      >
                        <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <Store className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-amber-200 block group-hover:text-white transition-colors">
                              Business Vendor Portal
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[9px] bg-amber-500/20 text-amber-300 font-mono font-bold">
                              Vendor
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-amber-400 group-hover:translate-x-1 transition-all shrink-0" />
                      </button>

                      {onOpenVendorAlerts && (
                        <button
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenVendorAlerts();
                          }}
                          className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-amber-950/40 hover:bg-amber-900/60 text-amber-200 hover:text-white border border-amber-500/40 transition-all cursor-pointer text-left group shadow-md"
                        >
                          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform relative">
                            <BellRing className={`w-4 h-4 text-amber-300 ${vendorAlertCount > 0 ? 'animate-bounce' : ''}`} />
                            {vendorAlertCount > 0 && (
                              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                                {vendorAlertCount}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-amber-100 block group-hover:text-white transition-colors">
                                {language === 'bm' ? 'Amaran Tempahan & Bayaran' : 'Vendor Booking & Pay Alerts'}
                              </span>
                              {vendorAlertCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] bg-rose-500 text-white font-mono font-bold">
                                  {vendorAlertCount} New
                                </span>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-amber-400 group-hover:translate-x-1 transition-all shrink-0" />
                        </button>
                      )}
                    </>
                  )}

                  {/* 10. Admin Control Room */}
                  {isUserAdmin && (
                    <button
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        onOpenAdmin();
                      }}
                      className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-red-950/30 hover:bg-red-900/50 text-red-300 hover:text-white border border-red-500/30 transition-all cursor-pointer text-left group shadow-md"
                    >
                      <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <ShieldCheck className="w-4 h-4 text-red-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-red-200 block group-hover:text-white transition-colors">
                            Admin Control Room
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-red-500/20 text-red-300 font-mono font-bold">
                            Admin
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-red-400 group-hover:translate-x-1 transition-all shrink-0" />
                    </button>
                  )}

                  {/* SOS Emergency Link */}
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      if (onOpenSos) {
                        onOpenSos();
                      } else {
                        window.dispatchEvent(new CustomEvent('open-emergency-sos'));
                      }
                    }}
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-red-950/40 hover:bg-red-900/60 text-red-200 hover:text-white border border-red-500/40 transition-all cursor-pointer text-left group shadow-md"
                  >
                    <div className="w-9 h-9 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform animate-pulse">
                      <ShieldAlert className="w-4 h-4 text-red-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-red-200 block group-hover:text-white transition-colors">
                          {language === 'bm' ? 'Kecemasan SOS 24/7' : 'SOS Emergency 24/7'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] bg-red-500/30 text-red-300 font-mono font-bold">
                          999
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-red-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </button>

                  {/* Official User Manual (PDF) Download */}
                  <a
                    href="/camgo_user_manual.pdf"
                    download="CamGo_User_Manual.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="w-full p-2.5 rounded-2xl flex items-center gap-3 bg-stone-900/90 hover:bg-stone-800 text-stone-200 hover:text-white border border-emerald-500/40 transition-all cursor-pointer text-left group shadow-md"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <FileText className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-100 block group-hover:text-emerald-300 transition-colors">
                          {language === 'bm' ? 'Panduan Pengguna (PDF)' : 'Official User Manual (PDF)'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                          PDF
                        </span>
                      </div>
                      <span className="text-[10px] text-stone-400 block truncate">
                        {language === 'bm' ? 'Muat turun manual navigasi & fungsi lengkap' : 'Download complete navigation & feature guide'}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-1 transition-all shrink-0" />
                  </a>

                  {currentUser && (
                    <button
                      onClick={async () => {
                        setIsMobileMenuOpen(false);
                        await firebaseService.signOut();
                      }}
                      className="w-full mt-2 p-2.5 rounded-2xl flex items-center justify-center gap-2 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-white border border-rose-500/30 transition-all cursor-pointer text-xs font-bold shadow-md"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{language === 'bm' ? 'Log Keluar dari Akaun' : 'Sign Out of Account'}</span>
                    </button>
                  )}
                </nav>
              </div>

              {/* Graphic Drawer Footer Area with Language Switcher */}
              <div className="pt-4 mt-auto border-t border-white/10 space-y-3 relative z-10">
                <div className="flex items-center justify-between p-2 rounded-2xl bg-stone-900/90 border border-white/10">
                  <span className="text-xs font-bold text-stone-300 flex items-center gap-1.5 pl-2">
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{language === 'bm' ? 'Bahasa' : 'Language'}</span>
                  </span>
                  <div className="flex items-center p-0.5 rounded-xl bg-stone-950 border border-white/10 text-xs font-bold">
                    <button
                      onClick={() => onLanguageChange('en')}
                      className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                        language === 'en'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      English
                    </button>
                    <button
                      onClick={() => onLanguageChange('bm')}
                      className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                        language === 'bm'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      BM
                    </button>
                  </div>
                </div>

                <div className="text-center">
                  <p className="text-[11px] text-stone-500 font-mono">
                    Cameron Highlands Portal v2.5 • Pahang, Malaysia
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};