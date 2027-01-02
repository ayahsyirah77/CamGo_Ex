/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Place,
  WeatherData,
  TrafficAlert,
  HazardAlert,
  EventNotification,
  GalleryItem,
  Language,
  MainCategory,
  SubCategory,
  Township,
  CamgoHazard,
  VendorBookingAlert,
} from './types';
import { weatherService } from './services/weather';
import { firebaseService, UserProfile } from './services/firebase';
import { hazardFeedService } from './services/hazardFeedService';
import { fetchLiveWebHazards } from './services/webHazardFetcher';
import { isHazardAlertExpired24h } from './utils/highlandLogic';
import { pushNotificationService } from './services/pushNotificationService';
import { flushPendingTrailSessions } from './services/trailSafetyService';
import {
  flushPendingReceiptOcrQueue,
  syncTripsAndPassportWithCloud,
} from './services/tripJournalService';
import { getTranslation } from './services/i18n';

import { SplashScreen } from './components/SplashScreen';
import { Navbar } from './components/Navbar';
import { HeroSearchBar } from './components/HeroSearchBar';
import { MobileUpperHero } from './components/MobileUpperHero';
import { BackToTop } from './components/BackToTop';
import { InteractiveMap } from './components/InteractiveMap';
import { GalleryCarousel, HighlandGalleryFullPage } from './components/GalleryCarousel';
import { ChatLoungeModal } from './components/ChatLoungeModal';
import { MobileHomeCards } from './components/MobileHomeCards';
import { AiChatModal } from './components/AiChatModal';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLoginPage } from './components/AdminLoginPage';
import { UserDashboard, UserDashboardTab } from './components/UserDashboard';
import { AuthModal } from './components/AuthModal';
import { applyThemeMode, getStoredThemeMode } from './utils/themeMode';
import { VisualSplitItinerary } from './components/VisualSplitItinerary';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MotorbikeRentalModal } from './components/MotorbikeRentalModal';
import { MasjidSurauModal } from './components/MasjidSurauModal';
import { OfflineTrailEngineModal } from './components/OfflineTrailEngineModal';
import { EmergencyContactTrackerView } from './components/EmergencyContactTrackerView';
import { TrailMonitorDashboard } from './components/TrailMonitorDashboard';
import { VerifiedInvoiceView } from './components/VerifiedInvoiceView';
import { EmergencySosWidget } from './components/EmergencySosWidget';
import { VoiceLanguageManager } from './components/VoiceLanguageManager';
import { MobileStickyFooter } from './components/MobileStickyFooter';
import { ArScannerPage } from './pages/ArScannerPage';
import { CommunityTicker } from './components/CommunityTicker';
import { CommunityReportModal } from './components/CommunityReportModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ClassifiedsModal } from './components/ClassifiedsModal';
import {
  ExploreDirectoryView,
  ExploreInitialState,
  mapMainCategoryToExploreKey,
  mapSubCategoryToFilterId,
} from './components/ExploreDirectoryView';
import { FindMyPartyModal } from './components/FindMyPartyModal';
import { VendorDashboard } from './components/VendorDashboard';
import { AccommodationListModal } from './components/AccommodationListModal';
import { FarmTicketMatrixModal } from './components/FarmTicketMatrixModal';
import { SmartParkingEvModal } from './components/SmartParkingEvModal';
import { CurrencyConverterModal } from './components/CurrencyConverterModal';
import { ForeignerMedicalChargesModal } from './components/ForeignerMedicalChargesModal';
import { LocalLingoModal } from './components/LocalLingoModal';
import { MenuTranslatorModal } from './components/MenuTranslatorModal';
import { BusScheduleModal } from './components/BusScheduleModal';
import { TaxiFareCalculator } from './components/TaxiFareCalculator';
import { VendorBookingAlertModal } from './components/VendorBookingAlertModal';
import { WeatherWidget } from './components/WeatherWidget';
import { TrafficWidget } from './components/TrafficWidget';
import { HazardWidget } from './components/HazardWidget';
import { EventsWidget } from './components/EventsWidget';
import { useMultiChannelNotifications } from './hooks/useMultiChannelNotifications';
import { usePreventAccidentalExit } from './hooks/usePreventAccidentalExit';
import { usePwaAutoUpdate } from './hooks/usePwaAutoUpdate';
import { PreventExitToast } from './components/PreventExitToast';
import { NotificationCenter } from './components/NotificationCenter';
import { AnimatedModalMount, AnimatedFullPageShell } from './components/ModalBackdropShell';
import {
  MapPin,
  ArrowRight,
  Navigation,
  Bike,
  Route,
  Megaphone,
  Smartphone,
  X,
  BedDouble,
  BellRing,
  CloudSun,
  Car,
  ShieldAlert,
  Calendar,
  BookOpen,
  Compass,
  ArrowRightLeft,
  Briefcase,
  Hospital,
  ChevronRight,
  ScanLine,
} from 'lucide-react';

import { parseVendorRoute } from './config/sectorConfig';
import { isCapacitorNativePlatform } from './utils/apkReleaseHelper';
import {
  CAMGO_INAPP_NAVIGATE_EVENT,
  installCapacitorWebViewNavigationGuard,
} from './utils/capacitorBridge';

function checkIsVendorRoute(): boolean {
  if (typeof window === 'undefined') return false;

  const pathname = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  return (
    pathname.startsWith('/vendor') ||
    search.includes('vendor=true') ||
    hash === '#vendor'
  );
}

function getInitialVendorIdFromRoute(): string | null {
  if (typeof window === 'undefined') return null;
  const match = parseVendorRoute(window.location.pathname);
  return match.vendorId;
}

function checkIsStandaloneChat(): boolean {
  if (typeof window === 'undefined') return false;
  if (checkIsVendorRoute()) return false;

  const pathname = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  // Root domain ('/') strictly defaults to clean main homepage with chat closed
  if (pathname === '/' || pathname === '') {
    return (
      search.includes('chat=true') ||
      search.includes('standalone=true') ||
      hash === '#chat' ||
      hash === '#dms'
    );
  }

  // Dedicated routes like /chat or /dms open into standalone chat mode
  return (
    pathname.startsWith('/chat') ||
    pathname.startsWith('/dms') ||
    search.includes('chat=true') ||
    hash === '#chat' ||
    hash === '#dms'
  );
}

function checkIsBeaconInvite(): boolean {
  if (typeof window === 'undefined') return false;

  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  return (
    search.includes('beacon=') ||
    search.includes('party=') ||
    search.includes('code=') ||
    search.includes('tripcode=') ||
    search.includes('session=') ||
    hash.includes('beacon=') ||
    hash.includes('party=') ||
    hash.includes('code=')
  );
}

function checkIsTrailsRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    pathname.startsWith('/trails') ||
    search.includes('trails=true') ||
    search.includes('mode=trails') ||
    hash === '#trails'
  );
}

function checkIsPartyAppRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    pathname.startsWith('/party') ||
    search.includes('partyapp=true') ||
    search.includes('mode=party') ||
    hash === '#party'
  );
}

function checkIsMapRoute(): boolean {
  if (typeof window === 'undefined') return false;

  const pathname = window.location.pathname.toLowerCase();
  const search = window.location.search.toLowerCase();
  const hash = window.location.hash.toLowerCase();

  return (
    pathname.startsWith('/map') ||
    search.includes('map=true') ||
    hash === '#map' ||
    hash === '#interactive-map'
  );
}

function checkIsArScannerRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return pathname.startsWith('/ar-scanner') || hash === '#ar-scanner';
}

function checkIsDirectoryRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  return pathname.startsWith('/directory');
}

function checkIsAiRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  return pathname === '/ai' || pathname.startsWith('/ai/');
}

function checkIsPassportRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase();
  return pathname.startsWith('/passport');
}

function checkIsTrailsMonitorRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  return pathname === '/admin/trails-monitor';
}

function getInitialTrailTrackParams(): { sessionId: string; token: string | null } | null {
  if (typeof window === 'undefined') return null;
  const pathMatch = window.location.pathname.match(/^\/track\/([^/]+)\/?$/i);
  if (pathMatch?.[1]) {
    let decodedId = pathMatch[1];
    try {
      decodedId = decodeURIComponent(pathMatch[1]);
    } catch {
      decodedId = pathMatch[1];
    }
    const params = new URLSearchParams(window.location.search);
    return {
      sessionId: decodedId.trim(),
      token: params.get('token')?.trim() || null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const trackSessionId = params.get('track')?.trim();
  if (trackSessionId) {
    return {
      sessionId: trackSessionId,
      token: null,
    };
  }
  const legacySessionId = params.get('trailTrack')?.trim();
  if (!legacySessionId) return null;
  return {
    sessionId: legacySessionId,
    token: params.get('token')?.trim() || null,
  };
}

function getInitialInvoiceRouteParams(): { bookingRef: string; token: string } | null {
  if (typeof window === 'undefined') return null;
  const match = window.location.pathname.match(/^\/invoice\/([^/]+)\/?$/i);
  if (!match?.[1]) return null;
  const params = new URLSearchParams(window.location.search);
  let decodedRef = match[1];
  try {
    decodedRef = decodeURIComponent(match[1]);
  } catch {
    decodedRef = match[1];
  }
  return {
    bookingRef: decodedRef.trim().replace(/\.pdf$/i, ''),
    token: params.get('token')?.trim() || '',
  };
}

export default function App() {
  usePwaAutoUpdate();
  const [language, setLanguage] = useState<Language>('en');
  const notificationCenter = useMultiChannelNotifications();
  const [places, setPlaces] = useState<Place[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [weatherList, setWeatherList] = useState<WeatherData[]>([]);
  const [trafficAlerts, setTrafficAlerts] = useState<TrafficAlert[]>([]);
  const [hazards, setHazards] = useState<HazardAlert[]>([]);
  const [events, setEvents] = useState<EventNotification[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(firebaseService.getCurrentUser());
  const [mainBgUrl, setMainBgUrl] = useState<string>(() => firebaseService.getMainPageBackground());
  const [headerBgUrl, setHeaderBgUrl] = useState<string>(
    () => firebaseService.getVisualBackgrounds().headerBackgroundUrl
  );

  useEffect(() => {
    const unsub = firebaseService.subscribeMainPageBackground((url) => {
      setMainBgUrl(url);
    });
    const unsubVisuals = firebaseService.subscribeVisualBackgrounds((cfg) => {
      setHeaderBgUrl(cfg.headerBackgroundUrl || '');
    });
    return () => {
      unsub();
      unsubVisuals();
    };
  }, []);

  const [selectedPlaceForMap, setSelectedPlaceForMap] = useState<Place | null>(null);
  const [selectedHazardForMap, setSelectedHazardForMap] = useState<CamgoHazard | null>(null);

  const [isAiOpen, setIsAiOpen] = useState(false);
  const [isCommunityReportOpen, setIsCommunityReportOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isUserDashboardOpen, setIsUserDashboardOpen] = useState(false);
  const [userDashboardInitialTab, setUserDashboardInitialTab] =
    useState<UserDashboardTab>('profile');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isStandaloneChatView, setIsStandaloneChatView] = useState<boolean>(checkIsStandaloneChat);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(checkIsStandaloneChat);
  const [chatInitialDmUserId, setChatInitialDmUserId] = useState<string | null>(null);
  const [chatInitialChannelId, setChatInitialChannelId] = useState<string | null>(null);
  const [isDirectoriesModalOpen, setIsDirectoriesModalOpen] = useState<boolean>(checkIsDirectoryRoute);
  const [isPortalsModalOpen, setIsPortalsModalOpen] = useState(false);
  const [exploreInitialState, setExploreInitialState] = useState<ExploreInitialState>({ mode: 'main' });
  const [isClassifiedsModalOpen, setIsClassifiedsModalOpen] = useState(false);
  const [isItineraryOpen, setIsItineraryOpen] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState<boolean>(checkIsMapRoute);
  const [isMasjidModalOpen, setIsMasjidModalOpen] = useState(false);
  const [isTrailEngineOpen, setIsTrailEngineOpen] = useState<boolean>(checkIsTrailsRoute);
  const [isArScannerOpen, setIsArScannerOpen] = useState<boolean>(checkIsArScannerRoute);
  const [trailTrackParams, setTrailTrackParams] = useState<{
    sessionId: string;
    token: string | null;
  } | null>(getInitialTrailTrackParams);
  const [isTrailsMonitorRoute, setIsTrailsMonitorRoute] = useState<boolean>(
    checkIsTrailsMonitorRoute
  );
  useEffect(() => {
    const syncMonitorRoute = () => {
      setIsTrailsMonitorRoute(checkIsTrailsMonitorRoute());
    };
    window.addEventListener('popstate', syncMonitorRoute);
    window.addEventListener(CAMGO_INAPP_NAVIGATE_EVENT, syncMonitorRoute);
    const uninstallGuard = installCapacitorWebViewNavigationGuard();

    // If running inside bundled CamGo Trails APK at root '/', open Trails cleanly in-WebView
    if (
      isCapacitorNativePlatform() &&
      typeof window !== 'undefined' &&
      (window.location.pathname === '/' || window.location.pathname === '') &&
      !window.location.search &&
      !window.location.hash
    ) {
      const capApp = (window as unknown as {
        Capacitor?: {
          Plugins?: {
            App?: {
              getInfo?: () => Promise<{ name?: string; id?: string }>;
            };
          };
        };
      }).Capacitor?.Plugins?.App;
      capApp
        ?.getInfo?.()
        .then((info) => {
          const nameLower = (info?.name || '').toLowerCase();
          const idLower = (info?.id || '').toLowerCase();
          if (nameLower.includes('trail') || idLower.includes('trail')) {
            setIsTrailEngineOpen(true);
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('popstate', syncMonitorRoute);
      window.removeEventListener(CAMGO_INAPP_NAVIGATE_EVENT, syncMonitorRoute);
      uninstallGuard();
    };
  }, []);
  const [invoiceRouteParams, setInvoiceRouteParams] = useState<{
    bookingRef: string;
    token: string;
  } | null>(getInitialInvoiceRouteParams);
  const [isFindMyPartyOpen, setIsFindMyPartyOpen] = useState<boolean>(
    () => checkIsBeaconInvite() || checkIsPartyAppRoute()
  );
  const [isMotorbikeRentalOpen, setIsMotorbikeRentalOpen] = useState(false);
  const [isAccommodationModalOpen, setIsAccommodationModalOpen] = useState(false);
  const [activeCapsuleModal, setActiveCapsuleModal] = useState<
    null | 'microclimate' | 'traffic' | 'hazard' | 'events'
  >(null);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [selectedGalleryItem, setSelectedGalleryItem] = useState<GalleryItem | null>(null);
  const [isCurrencyOpen, setIsCurrencyOpen] = useState(false);
  const [isVendorPortalOpen, setIsVendorPortalOpen] = useState<boolean>(checkIsVendorRoute);
  const returnToAdminFromVendorRef = useRef<boolean>(false);
  const [targetVendorIdForPortal, setTargetVendorIdForPortal] = useState<string | null>(
    getInitialVendorIdFromRoute
  );
  const [isVendorAlertsModalOpen, setIsVendorAlertsModalOpen] = useState(false);
  const [vendorAlerts, setVendorAlerts] = useState<VendorBookingAlert[]>([]);
  const [activeVendorBannerAlert, setActiveVendorBannerAlert] = useState<VendorBookingAlert | null>(null);
  const lastRedirectedVendorUidRef = useRef<string | null>(null);
  const [vendorListingsCountTick, setVendorListingsCountTick] = useState(0);
  const [hasVendorDashboardSession, setHasVendorDashboardSession] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem('camgo_vendor_portal_session') === '1';
    } catch {
      return false;
    }
  });
  const [isFarmMatrixOpen, setIsFarmMatrixOpen] = useState(false);
  const [isParkingEvOpen, setIsParkingEvOpen] = useState(false);
  const [isForeignerMedicalOpen, setIsForeignerMedicalOpen] = useState(false);
  const [isLocalLingoOpen, setIsLocalLingoOpen] = useState(false);
  const [isTranslatorOpen, setIsTranslatorOpen] = useState(false);
  const [isBusScheduleOpen, setIsBusScheduleOpen] = useState(false);
  const [isTaxiCalculatorOpen, setIsTaxiCalculatorOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<MainCategory>('food');
  const [selectedSubCategory, setSelectedSubCategory] = useState<SubCategory | undefined>(undefined);
  const [showSplash, setShowSplash] = useState<boolean>(() => !checkIsArScannerRoute());
  const [hasEnteredApp, setHasEnteredApp] = useState<boolean>(() => checkIsArScannerRoute());
  const [journalToast, setJournalToast] = useState<{
    title: string;
    subtitle: string;
    tab: UserDashboardTab;
  } | null>(null);

  // Helper to filter alerts for currently signed-in vendor (or all for admin)
  const getScopedVendorAlerts = useCallback((user: UserProfile | null): VendorBookingAlert[] => {
    if (!user || (user.role !== 'vendor' && user.role !== 'admin')) return [];
    const allAlerts = firebaseService.getVendorBookingAlerts();
    if (user.role === 'admin') return allAlerts;
    const normalizedEmail = user.email?.trim().toLowerCase();
    const ownedListings = firebaseService
      .getVendorListings()
      .filter(
        (l) =>
          (normalizedEmail && l.ownerEmail?.trim().toLowerCase() === normalizedEmail) ||
          (user.uid && l.ownerUid === user.uid)
      );
    const ownedListingIds = new Set(ownedListings.map((l) => l.id));
    const ownedBizNames = new Set(
      ownedListings.map((l) => l.businessName?.trim().toLowerCase()).filter(Boolean)
    );
    return allAlerts.filter((a) => {
      if (user.uid && a.vendorUid && a.vendorUid === user.uid) return true;
      if (normalizedEmail && a.vendorEmail?.trim().toLowerCase() === normalizedEmail) return true;
      if (a.vendorId && ownedListingIds.has(a.vendorId)) return true;
      if (a.vendorName && ownedBizNames.has(a.vendorName.trim().toLowerCase())) return true;
      return false;
    });
  }, []);

  // Lock body scroll when splash or capsule modal is open (never lock when dedicated ?track= or /invoice/ page is active)
  useEffect(() => {
    if (trailTrackParams?.sessionId || invoiceRouteParams?.bookingRef) {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
      return;
    }
    const isAnyModalOpen = showSplash || activeCapsuleModal || isDirectoriesModalOpen || isPortalsModalOpen || isMapModalOpen || isMasjidModalOpen || isTrailEngineOpen || isFindMyPartyOpen || isAccommodationModalOpen || isUserDashboardOpen || isAdminOpen || isAdminLoginOpen || isVendorPortalOpen || isVendorAlertsModalOpen || isGalleryOpen || isTranslatorOpen || isForeignerMedicalOpen || isLocalLingoOpen || isBusScheduleOpen || isTaxiCalculatorOpen || isFarmMatrixOpen;
    if (isAnyModalOpen) {
      const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = `${scrollBarWidth}px`;
    } else {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    };
  }, [trailTrackParams?.sessionId, invoiceRouteParams?.bookingRef, showSplash, activeCapsuleModal, isDirectoriesModalOpen, isPortalsModalOpen, isMapModalOpen, isMasjidModalOpen, isTrailEngineOpen, isFindMyPartyOpen, isAccommodationModalOpen, isUserDashboardOpen, isAdminOpen, isAdminLoginOpen, isVendorPortalOpen, isVendorAlertsModalOpen, isGalleryOpen, isTranslatorOpen, isForeignerMedicalOpen, isLocalLingoOpen, isBusScheduleOpen, isTaxiCalculatorOpen, isFarmMatrixOpen]);

  // Sync PWA manifests & clean URLs for Vendor (/vendor), Highland Trails (/trails), Find My Party (/party), and main app (/)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const manifestLink =
      document.getElementById('camgo-manifest-link') ||
      document.querySelector('link[rel="manifest"]');
    const appleTitle =
      document.getElementById('camgo-apple-title') ||
      document.querySelector('meta[name="apple-mobile-web-app-title"]');
    const pathname = window.location.pathname.toLowerCase();

    if (isVendorPortalOpen) {
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-vendor.json');
      if (appleTitle) appleTitle.setAttribute('content', 'CamGo Vendor');
      if (window.history?.replaceState && !pathname.startsWith('/vendor')) {
        window.history.replaceState({}, document.title, '/vendor');
      }
    } else if (isTrailEngineOpen) {
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-trails.json');
      if (appleTitle) appleTitle.setAttribute('content', 'CamGo Trails');
      if (window.history?.replaceState && !pathname.startsWith('/trails')) {
        window.history.replaceState({}, document.title, '/trails');
      }
    } else if (isFindMyPartyOpen) {
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-party.json');
      if (appleTitle) appleTitle.setAttribute('content', 'Find Party');
      if (window.history?.replaceState && !pathname.startsWith('/party') && !checkIsBeaconInvite()) {
        window.history.replaceState({}, document.title, '/party');
      }
    } else {
      if (manifestLink) manifestLink.setAttribute('href', '/manifest.json');
      if (appleTitle) appleTitle.setAttribute('content', 'CamGo');
      if (
        !invoiceRouteParams?.bookingRef &&
        !pathname.startsWith('/invoice') &&
        !isArScannerOpen &&
        !isDirectoriesModalOpen &&
        !isAiOpen &&
        !(isUserDashboardOpen && userDashboardInitialTab === 'passport') &&
        window.history?.replaceState &&
        (pathname.startsWith('/vendor') || pathname.startsWith('/trails') || pathname.startsWith('/party'))
      ) {
        window.history.replaceState({}, document.title, '/');
      }
    }

    const isPwaStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isPwaStandalone) {
      document.title = isVendorPortalOpen
        ? 'CamGo Vendor'
        : isTrailEngineOpen
          ? 'CamGo Trails'
          : isFindMyPartyOpen
            ? 'CamGo'
            : 'CamGo';
    }
  }, [
    isVendorPortalOpen,
    isTrailEngineOpen,
    isFindMyPartyOpen,
    isArScannerOpen,
    isDirectoriesModalOpen,
    isAiOpen,
    isUserDashboardOpen,
    userDashboardInitialTab,
    invoiceRouteParams?.bookingRef,
  ]);

  // Strict RBAC guard: Standard travelers ('user') cannot access Vendor Dashboard under any circumstances
  const handleOpenVendorPortal = useCallback(() => {
    const activeUser = firebaseService.getCurrentUser();
    if (activeUser && activeUser.role === 'user') {
      return;
    }
    setTargetVendorIdForPortal(null);
    setIsUserDashboardOpen(false);
    setIsAccommodationModalOpen(false);
    setIsPortalsModalOpen(false);
    setIsVendorPortalOpen(true);
  }, []);

  const handleOpenVendorPortalForAdmin = useCallback((vendorId?: string) => {
    const activeUser = firebaseService.getCurrentUser();
    if (activeUser && activeUser.role === 'user') {
      return;
    }
    returnToAdminFromVendorRef.current = true;
    setTargetVendorIdForPortal(vendorId && typeof vendorId === 'string' ? vendorId : null);
    setIsUserDashboardOpen(false);
    setIsAccommodationModalOpen(false);
    setIsPortalsModalOpen(false);
    setIsAdminOpen(false);
    setIsVendorPortalOpen(true);
  }, []);

  const refreshStorageData = () => {
    setPlaces(firebaseService.getPlaces());
    setGalleryItems(firebaseService.getGallery());
    setTrafficAlerts(firebaseService.getTrafficAlerts());
    setHazards(firebaseService.getHazardAlerts());
    setEvents(firebaseService.getEvents());
    const activeUser = firebaseService.getCurrentUser();
    setCurrentUser(activeUser);
    setVendorAlerts(getScopedVendorAlerts(activeUser));
  };

  // Automatically direct admin-registered or existing vendors straightaway to Vendor Dashboard upon sign in
  useEffect(() => {
    if (!currentUser) {
      lastRedirectedVendorUidRef.current = null;
      setVendorAlerts([]);
      setActiveVendorBannerAlert(null);
      setHasVendorDashboardSession(false);
      try {
        window.sessionStorage.removeItem('camgo_vendor_portal_session');
      } catch {}
      return;
    }

    const scoped = getScopedVendorAlerts(currentUser);
    setVendorAlerts(scoped);

    const recentUnread = scoped.find(
      (a) => !a.isRead && Date.now() - new Date(a.createdAt || 0).getTime() < 15 * 60 * 1000
    );
    if (recentUnread) {
      setActiveVendorBannerAlert((prev) => prev || recentUnread);
    }

    if (currentUser.role === 'vendor' && lastRedirectedVendorUidRef.current !== currentUser.uid) {
      lastRedirectedVendorUidRef.current = currentUser.uid;
      setHasVendorDashboardSession(true);
      try {
        window.sessionStorage.setItem('camgo_vendor_portal_session', '1');
      } catch {}
      setIsAuthOpen(false);
      setIsUserDashboardOpen(false);
      setIsAdminOpen(false);
      setIsVendorPortalOpen(true);
    }
  }, [currentUser, getScopedVendorAlerts]);

  useEffect(() => {
    const handleVendorListingsSync = () => {
      setVendorListingsCountTick((t) => t + 1);
    };
    window.addEventListener('vendor-listings-updated', handleVendorListingsSync);
    return () => window.removeEventListener('vendor-listings-updated', handleVendorListingsSync);
  }, []);

  const isRegisteredVendor = React.useMemo(() => {
    void vendorListingsCountTick;
    if (!currentUser || currentUser.role === 'user') return false;
    if (currentUser.role === 'vendor' || hasVendorDashboardSession) return true;
    const cleanEmail = currentUser.email?.trim().toLowerCase();
    return firebaseService.getVendorListings().some(
      (v) =>
        (currentUser.uid && v.ownerUid === currentUser.uid) ||
        (cleanEmail && v.ownerEmail?.trim().toLowerCase() === cleanEmail)
    );
  }, [currentUser, hasVendorDashboardSession, vendorListingsCountTick]);

  // Real-time Vendor Booking & Payment Alerts listener (in-app phone banner + native push notification + chime)
  useEffect(() => {
    const syncVendorAlerts = () => {
      const user = firebaseService.getCurrentUser();
      setVendorAlerts(getScopedVendorAlerts(user));
    };

    const handleNewBookingAlert = (e: any) => {
      const alert = e?.detail as VendorBookingAlert | undefined;
      const user = firebaseService.getCurrentUser();
      syncVendorAlerts();
      if (!alert || !user || (user.role !== 'vendor' && user.role !== 'admin')) return;

      const scoped = getScopedVendorAlerts(user);
      const matchesUser = user.role === 'admin' || scoped.some((item) => item.id === alert.id);
      if (matchesUser && !alert.isRead) {
        setActiveVendorBannerAlert(alert);
        const proofNote = alert.paymentProofUrl
          ? 'Proof of payment attached.'
          : alert.paymentReference
          ? `Ref: ${alert.paymentReference}.`
          : 'Awaiting confirmation.';
        pushNotificationService
          .dispatchNotification({
            title: `New Booking: ${alert.vendorName} (${alert.bookingCode})`,
            body: `${alert.guestName} (${alert.guestPhone}) • ${alert.checkInOrStart} → ${alert.checkOutOrEnd} • ${proofNote}`,
            tag: alert.id,
            url: '/vendor',
          })
          .catch(() => {});
      }
    };

    window.addEventListener('vendor-booking-alert', handleNewBookingAlert);
    window.addEventListener('vendor-booking-alerts-updated', syncVendorAlerts);
    return () => {
      window.removeEventListener('vendor-booking-alert', handleNewBookingAlert);
      window.removeEventListener('vendor-booking-alerts-updated', syncVendorAlerts);
    };
  }, [getScopedVendorAlerts]);

  useEffect(() => {
    applyThemeMode(getStoredThemeMode(), false);
    refreshStorageData();
    firebaseService.recordSiteVisit().catch(() => {});
    firebaseService.recordBrowsingActivity('home').catch(() => {});
    hazardFeedService.fetchLiveFeed(false).then((liveAlerts) => {
      if (Array.isArray(liveAlerts) && liveAlerts.length > 0) {
        setHazards(liveAlerts);
      }
    }).catch(() => {});
    fetchLiveWebHazards({ force: false }).catch(() => {});
    weatherService.fetchLiveWeather().then((res) => {
      if (res.length > 0) setWeatherList(res);
    });

    const activeUid = firebaseService.getCurrentUser()?.uid;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      flushPendingTrailSessions().catch(() => {});
      flushPendingReceiptOcrQueue(activeUid).catch(() => {});
      syncTripsAndPassportWithCloud(activeUid).catch(() => {});
    }
    const handleOnlineFlushTrails = () => {
      const uidNow = firebaseService.getCurrentUser()?.uid;
      flushPendingTrailSessions().catch(() => {});
      flushPendingReceiptOcrQueue(uidNow).catch(() => {});
      syncTripsAndPassportWithCloud(uidNow).catch(() => {});
    };
    window.addEventListener('online', handleOnlineFlushTrails);

    let toastTimer: number | null = null;
    const handleStampToast = (e: Event) => {
      const detail = (e as CustomEvent<any>)?.detail;
      if (!detail) return;
      if (toastTimer) window.clearTimeout(toastTimer);
      setJournalToast({
        title: detail.rankedUp
          ? `Rank Up: ${detail.newRank?.titleEn || 'Explorer'}!`
          : `Passport Stamp Collected: ${detail.stampTitle}`,
        subtitle: `${detail.totalCollected || 1} stamps earned — Tap to view Passport`,
        tab: 'passport',
      });
      toastTimer = window.setTimeout(() => setJournalToast(null), 5000);
    };
    const handleExpenseToast = (e: Event) => {
      const detail = (e as CustomEvent<any>)?.detail;
      if (!detail?.expense) return;
      if (toastTimer) window.clearTimeout(toastTimer);
      setJournalToast({
        title: `Logged RM ${Number(detail.expense.amountRm || 0).toFixed(2)} to Trip Journal`,
        subtitle: `${detail.expense.title} (${detail.expense.category})`,
        tab: 'expenses',
      });
      toastTimer = window.setTimeout(() => setJournalToast(null), 4500);
    };
    window.addEventListener('camgo-stamp-unlocked', handleStampToast);
    window.addEventListener('camgo-expense-logged', handleExpenseToast);

    const handleHazardsUpdated = (e: any) => {
      if (Array.isArray(e?.detail)) {
        setHazards(e.detail.filter((item: HazardAlert) => !isHazardAlertExpired24h(item)));
      } else {
        setHazards(firebaseService.getHazardAlerts());
      }
    };
    window.addEventListener('hazard-alerts-updated', handleHazardsUpdated);

    const handleTrafficAlertsUpdated = (e: any) => {
      if (Array.isArray(e?.detail)) {
        setTrafficAlerts(e.detail);
      } else {
        setTrafficAlerts(firebaseService.getTrafficAlerts());
      }
    };
    window.addEventListener('traffic-alerts-updated', handleTrafficAlertsUpdated);

    const handlePlacesUpdated = () => {
      setPlaces(firebaseService.getPlaces());
    };
    window.addEventListener('places-updated', handlePlacesUpdated);

    const handleEventsUpdated = () => {
      setEvents(firebaseService.getEvents());
    };
    window.addEventListener('events-updated', handleEventsUpdated);

    const handleGalleryUpdated = () => {
      setGalleryItems(firebaseService.getGallery());
    };
    window.addEventListener('gallery-updated', handleGalleryUpdated);

    const handleVisibilityPruneEvents = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setEvents(firebaseService.getEvents());
        setGalleryItems(firebaseService.getGallery());
        setHazards(firebaseService.getHazardAlerts());
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityPruneEvents);
    const eventExpiryInterval = window.setInterval(() => {
      setEvents(firebaseService.getEvents());
      setGalleryItems(firebaseService.getGallery());
      setHazards(firebaseService.getHazardAlerts());
    }, 5 * 60 * 1000);

    const unsubUser = firebaseService.subscribeUser(() => {
      setCurrentUser(firebaseService.getCurrentUser());
      refreshStorageData();
    });

    const handleOpenChatLounge = (e: any) => {
      setChatInitialChannelId(e?.detail?.channelId || null);
      setChatInitialDmUserId(e?.detail?.dmUserId || null);
      setIsChatOpen(true);
    };
    window.addEventListener('open-chat-lounge', handleOpenChatLounge);
    window.addEventListener('open-chat', handleOpenChatLounge);
    
    const handleOpenMasjid = () => setIsMasjidModalOpen(true);
    window.addEventListener('open-masjid-modal', handleOpenMasjid);

    const handleOpenTrails = () => setIsTrailEngineOpen(true);
    window.addEventListener('open-offline-trails-modal', handleOpenTrails);

    const handleOpenParty = () => setIsFindMyPartyOpen(true);
    window.addEventListener('open-find-my-party', handleOpenParty);

    const handleOpenAccommodation = () => setIsAccommodationModalOpen(true);
    window.addEventListener('open-accommodation', handleOpenAccommodation);
    window.addEventListener('open-homestays', handleOpenAccommodation);

    const handleOpenCurrency = () => setIsCurrencyOpen(true);
    window.addEventListener('open-currency-converter', handleOpenCurrency);

    const handleOpenParking = () => setIsParkingEvOpen(true);
    window.addEventListener('open-smart-parking-ev-modal', handleOpenParking);

    const handleOpenMap = () => setIsMapModalOpen(true);
    window.addEventListener('open-map-modal', handleOpenMap);
    window.addEventListener('open-map', handleOpenMap);
    window.addEventListener('open-interactive-map', handleOpenMap);

    const handleOpenCommunityReport = () => setIsCommunityReportOpen(true);
    window.addEventListener('open-community-report', handleOpenCommunityReport);

    const handleOpenEmergencyCard = () => {
      setUserDashboardInitialTab('emergency-card');
      setIsUserDashboardOpen(true);
    };
    window.addEventListener('open-emergency-card', handleOpenEmergencyCard);

    const handleOpenForeignerMedical = () => setIsForeignerMedicalOpen(true);
    window.addEventListener('open-foreigner-medical-charges', handleOpenForeignerMedical);

    const handleOpenLocalLingo = () => setIsLocalLingoOpen(true);
    window.addEventListener('open-local-lingo', handleOpenLocalLingo);

    const handleOpenTranslator = () => setIsTranslatorOpen(true);
    window.addEventListener('open-menu-translator', handleOpenTranslator);

    const handleOpenBusSchedule = () => setIsBusScheduleOpen(true);
    window.addEventListener('open-bus-schedule', handleOpenBusSchedule);
    window.addEventListener('open-bus-schedules', handleOpenBusSchedule);

    const handleOpenTaxiCalculator = () => setIsTaxiCalculatorOpen(true);
    window.addEventListener('open-taxi-calculator', handleOpenTaxiCalculator);

    const handleOpenTicketMatrix = () => setIsFarmMatrixOpen(true);
    window.addEventListener('open-ticket-matrix', handleOpenTicketMatrix);
    window.addEventListener('open-farm-tickets', handleOpenTicketMatrix);

    const handleOpenClassifieds = () => setIsClassifiedsModalOpen(true);
    window.addEventListener('open-classifieds-modal', handleOpenClassifieds);

    const handleOpenTownshipDirectory = (e: Event) => {
      const town = (e as CustomEvent<Township | string>)?.detail as Township | undefined;
      if (town) {
        setExploreInitialState({ mode: 'township_detail', township: town });
      } else {
        setExploreInitialState({ mode: 'main' });
      }
      setIsDirectoriesModalOpen(true);
    };
    window.addEventListener('open-township-directory', handleOpenTownshipDirectory);

    const handleLocationChange = () => {
      if (checkIsVendorRoute()) {
        setIsStandaloneChatView(false);
        setIsChatOpen(false);
        setIsVendorPortalOpen(true);
        return;
      }

      if (checkIsTrailsRoute()) {
        setIsTrailEngineOpen(true);
      } else if (window.location.pathname === '/' || window.location.pathname === '') {
        setIsTrailEngineOpen(false);
      }

      setTrailTrackParams(getInitialTrailTrackParams());
      setIsTrailsMonitorRoute(checkIsTrailsMonitorRoute());

      if (checkIsPartyAppRoute() || checkIsBeaconInvite()) {
        setIsFindMyPartyOpen(true);
      }

      const isChatRoute = checkIsStandaloneChat();
      setIsStandaloneChatView(isChatRoute);
      if (isChatRoute) {
        setIsChatOpen(true);
      } else {
        setIsChatOpen(false);
      }

      setInvoiceRouteParams(getInitialInvoiceRouteParams());

      if (checkIsMapRoute()) {
        setIsMapModalOpen(true);
      }

      setIsArScannerOpen(checkIsArScannerRoute());
      if (checkIsDirectoryRoute()) {
        setIsDirectoriesModalOpen(true);
      }
      if (checkIsAiRoute()) {
        setIsAiOpen(true);
      }
      if (checkIsPassportRoute()) {
        setUserDashboardInitialTab('passport');
        setIsUserDashboardOpen(true);
      }
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener(CAMGO_INAPP_NAVIGATE_EVENT, handleLocationChange);

    if (checkIsVendorRoute()) {
      setIsStandaloneChatView(false);
      setIsChatOpen(false);
      setIsVendorPortalOpen(true);
    } else if (checkIsStandaloneChat()) {
      setIsStandaloneChatView(true);
      setIsChatOpen(true);
    } else {
      setIsStandaloneChatView(false);
      setIsChatOpen(false);
    }

    if (checkIsTrailsRoute()) {
      setIsTrailEngineOpen(true);
    }

    if (checkIsBeaconInvite() || checkIsPartyAppRoute()) {
      setIsFindMyPartyOpen(true);
    }

    if (checkIsMapRoute()) {
      setIsMapModalOpen(true);
    }

    if (checkIsArScannerRoute()) {
      setIsArScannerOpen(true);
      setShowSplash(false);
      setHasEnteredApp(true);
    }
    if (checkIsDirectoryRoute()) {
      setIsDirectoriesModalOpen(true);
    }
    if (checkIsAiRoute()) {
      setIsAiOpen(true);
    }
    if (checkIsPassportRoute()) {
      setUserDashboardInitialTab('passport');
      setIsUserDashboardOpen(true);
    }

    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener(CAMGO_INAPP_NAVIGATE_EVENT, handleLocationChange);
      window.removeEventListener('open-chat-lounge', handleOpenChatLounge);
      window.removeEventListener('open-chat', handleOpenChatLounge);
      window.removeEventListener('open-masjid-modal', handleOpenMasjid);
      window.removeEventListener('open-offline-trails-modal', handleOpenTrails);
      window.removeEventListener('open-find-my-party', handleOpenParty);
      window.removeEventListener('open-accommodation', handleOpenAccommodation);
      window.removeEventListener('open-homestays', handleOpenAccommodation);
      window.removeEventListener('open-currency-converter', handleOpenCurrency);
      window.removeEventListener('open-smart-parking-ev-modal', handleOpenParking);
      window.removeEventListener('open-map-modal', handleOpenMap);
      window.removeEventListener('open-map', handleOpenMap);
      window.removeEventListener('open-interactive-map', handleOpenMap);
      window.removeEventListener('open-community-report', handleOpenCommunityReport);
      window.removeEventListener('open-emergency-card', handleOpenEmergencyCard);
      window.removeEventListener('open-foreigner-medical-charges', handleOpenForeignerMedical);
      window.removeEventListener('open-local-lingo', handleOpenLocalLingo);
      window.removeEventListener('open-menu-translator', handleOpenTranslator);
      window.removeEventListener('open-bus-schedule', handleOpenBusSchedule);
      window.removeEventListener('open-bus-schedules', handleOpenBusSchedule);
      window.removeEventListener('open-taxi-calculator', handleOpenTaxiCalculator);
      window.removeEventListener('open-ticket-matrix', handleOpenTicketMatrix);
      window.removeEventListener('open-farm-tickets', handleOpenTicketMatrix);
      window.removeEventListener('open-classifieds-modal', handleOpenClassifieds);
      window.removeEventListener('open-township-directory', handleOpenTownshipDirectory);
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('hazard-alerts-updated', handleHazardsUpdated);
      window.removeEventListener('places-updated', handlePlacesUpdated);
      window.removeEventListener('events-updated', handleEventsUpdated);
      window.removeEventListener('gallery-updated', handleGalleryUpdated);
      document.removeEventListener('visibilitychange', handleVisibilityPruneEvents);
      window.clearInterval(eventExpiryInterval);
      window.removeEventListener('online', handleOnlineFlushTrails);
      window.removeEventListener('camgo-stamp-unlocked', handleStampToast);
      window.removeEventListener('camgo-expense-logged', handleExpenseToast);
      if (toastTimer) window.clearTimeout(toastTimer);
      unsubUser();
    };
  }, []);

  const navigateToSection = (sectionId: string) => {
    if (sectionId === 'interactive-map' || sectionId === 'map' || sectionId === 'interactive-map-section') {
      setIsMapModalOpen(true);
      return;
    }
    if (sectionId === 'directories-section') {
      setExploreInitialState({ mode: 'main' });
      setIsDirectoriesModalOpen(true);
      return;
    }
    if (sectionId === 'portals-section') {
      setExploreInitialState({ mode: 'official' });
      setIsPortalsModalOpen(true);
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSelectCategory = (cat: MainCategory, sub?: SubCategory) => {
    if (cat === 'accommodation' && !sub) {
      setIsAccommodationModalOpen(true);
      return;
    }
    setSelectedCategory(cat);
    setSelectedSubCategory(sub);
    setExploreInitialState({
      mode: 'category_detail',
      categoryKey: mapMainCategoryToExploreKey(cat),
      subFilterId: mapSubCategoryToFilterId(sub),
    });
    setIsDirectoriesModalOpen(true);
  };

  const handleSelectPlaceForMap = (place: Place | null) => {
    setSelectedPlaceForMap(place);
    if (place) setIsMapModalOpen(true);
  };

  const handleCloseChat = () => {
    setIsStandaloneChatView(false);
    setIsChatOpen(false);
    if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
      window.history.replaceState({}, document.title, '/');
    }
  };

  // Close any open modal on back button press before showing exit prompt
  const handleModalCloseOnBack = useCallback((): boolean => {
    if (activeCapsuleModal) {
      setActiveCapsuleModal(null);
      return true;
    }
    if (isChatOpen) {
      handleCloseChat();
      return true;
    }
    if (isAiOpen) {
      setIsAiOpen(false);
      return true;
    }
    if (isMapModalOpen) {
      setIsMapModalOpen(false);
      return true;
    }
    if (isItineraryOpen) {
      setIsItineraryOpen(false);
      return true;
    }
    if (isDirectoriesModalOpen) {
      setIsDirectoriesModalOpen(false);
      return true;
    }
    if (isPortalsModalOpen) {
      setIsPortalsModalOpen(false);
      return true;
    }
    if (isClassifiedsModalOpen) {
      setIsClassifiedsModalOpen(false);
      return true;
    }
    if (isMasjidModalOpen) {
      setIsMasjidModalOpen(false);
      return true;
    }
    if (isTrailEngineOpen) {
      setIsTrailEngineOpen(false);
      return true;
    }
    if (isFindMyPartyOpen) {
      setIsFindMyPartyOpen(false);
      return true;
    }
    if (isMotorbikeRentalOpen) {
      setIsMotorbikeRentalOpen(false);
      return true;
    }
    if (isAccommodationModalOpen) {
      setIsAccommodationModalOpen(false);
      return true;
    }
    if (isGalleryOpen) {
      setIsGalleryOpen(false);
      return true;
    }
    if (isCurrencyOpen) {
      setIsCurrencyOpen(false);
      return true;
    }
    if (isVendorAlertsModalOpen) {
      setIsVendorAlertsModalOpen(false);
      return true;
    }
    if (isVendorPortalOpen) {
      setIsVendorPortalOpen(false);
      if (returnToAdminFromVendorRef.current) {
        returnToAdminFromVendorRef.current = false;
        setIsAdminOpen(true);
      }
      return true;
    }
    if (isFarmMatrixOpen) {
      setIsFarmMatrixOpen(false);
      return true;
    }
    if (isParkingEvOpen) {
      setIsParkingEvOpen(false);
      return true;
    }
    if (isTranslatorOpen) {
      setIsTranslatorOpen(false);
      return true;
    }
    if (isForeignerMedicalOpen) {
      setIsForeignerMedicalOpen(false);
      return true;
    }
    if (isLocalLingoOpen) {
      setIsLocalLingoOpen(false);
      return true;
    }
    if (isBusScheduleOpen) {
      setIsBusScheduleOpen(false);
      return true;
    }
    if (isTaxiCalculatorOpen) {
      setIsTaxiCalculatorOpen(false);
      return true;
    }
    if (isUserDashboardOpen) {
      setIsUserDashboardOpen(false);
      return true;
    }
    if (isAdminOpen) {
      setIsAdminOpen(false);
      return true;
    }
    if (isAdminLoginOpen) {
      setIsAdminLoginOpen(false);
      return true;
    }
    if (isAuthOpen) {
      setIsAuthOpen(false);
      return true;
    }
    return false;
  }, [
    activeCapsuleModal,
    isChatOpen,
    isAiOpen,
    isMapModalOpen,
    isItineraryOpen,
    isDirectoriesModalOpen,
    isPortalsModalOpen,
    isClassifiedsModalOpen,
    isMasjidModalOpen,
    isTrailEngineOpen,
    isFindMyPartyOpen,
    isMotorbikeRentalOpen,
    isAccommodationModalOpen,
    isGalleryOpen,
    isCurrencyOpen,
    isVendorAlertsModalOpen,
    isVendorPortalOpen,
    isFarmMatrixOpen,
    isParkingEvOpen,
    isTranslatorOpen,
    isForeignerMedicalOpen,
    isLocalLingoOpen,
    isBusScheduleOpen,
    isTaxiCalculatorOpen,
    isUserDashboardOpen,
    isAdminOpen,
    isAdminLoginOpen,
    isAuthOpen,
  ]);

  // Real-time Browsing & Location Analytics Tracker (Anonymous + Registered Users)
  useEffect(() => {
    const activeSection = isMapModalOpen
      ? 'Highland Map & Traffic'
      : isItineraryOpen
      ? 'Trip Planner'
      : isDirectoriesModalOpen
      ? 'Highland Directories'
      : isClassifiedsModalOpen
      ? 'Highland Classifieds'
      : isTranslatorOpen
      ? 'Menu & Signboard Translator'
      : isTrailEngineOpen
      ? 'Highland Trails'
      : isFindMyPartyOpen
      ? 'Find My Party'
      : isChatOpen
      ? 'Community Chat Lounge'
      : isAccommodationModalOpen
      ? 'Homestays & Stays'
      : isMotorbikeRentalOpen
      ? 'Motorbike Rentals'
      : isFarmMatrixOpen
      ? 'Ticket Matrix'
      : isForeignerMedicalOpen
      ? 'Emergency & Medical'
      : isLocalLingoOpen
      ? 'Local Lingo & Slang'
      : isCurrencyOpen
      ? 'Currency Converter'
      : isParkingEvOpen
      ? 'Parking & EV'
      : isBusScheduleOpen
      ? 'Bus Schedule'
      : isTaxiCalculatorOpen
      ? 'Taxi Fare Calculator'
      : isMasjidModalOpen
      ? 'Masjid & Surau'
      : isGalleryOpen
      ? 'Photo Gallery'
      : isUserDashboardOpen
      ? 'My Highland Hub'
      : isAiOpen
      ? 'AI Guide'
      : null;

    if (activeSection) {
      firebaseService.recordBrowsingActivity(activeSection).catch(() => {});
    } else if (currentUser?.uid) {
      firebaseService.recordBrowsingActivity('home').catch(() => {});
    }
  }, [
    currentUser?.uid,
    isMapModalOpen,
    isItineraryOpen,
    isDirectoriesModalOpen,
    isClassifiedsModalOpen,
    isTranslatorOpen,
    isTrailEngineOpen,
    isFindMyPartyOpen,
    isChatOpen,
    isAccommodationModalOpen,
    isMotorbikeRentalOpen,
    isFarmMatrixOpen,
    isForeignerMedicalOpen,
    isLocalLingoOpen,
    isCurrencyOpen,
    isParkingEvOpen,
    isBusScheduleOpen,
    isTaxiCalculatorOpen,
    isMasjidModalOpen,
    isGalleryOpen,
    isUserDashboardOpen,
    isAiOpen,
  ]);

  const { showExitToast, exitMessage, dismissToast, remainingSeconds } =
    usePreventAccidentalExit({
      enabled: true,
      timeoutMs: 2000,
      message: 'Press back again to exit CamGo',
      handleModalClose: handleModalCloseOnBack,
    });

  // Dedicated Emergency Contact Live Trail Watch view (/track/:sessionId, ?track=<sessionId>, or ?trailTrack=<sessionId>&token=<token>)
  if (trailTrackParams?.sessionId) {
    return (
      <EmergencyContactTrackerView
        sessionId={trailTrackParams.sessionId}
        token={trailTrackParams.token}
        language={language}
        onExitTracker={() => {
          setTrailTrackParams(null);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.delete('track');
            url.searchParams.delete('trailTrack');
            url.searchParams.delete('token');
            const nextPath = url.pathname.toLowerCase().startsWith('/track/')
              ? isTrailsMonitorRoute
                ? '/admin/trails-monitor'
                : '/'
              : url.pathname;
            window.history.replaceState({}, '', `${nextPath}${url.search}${url.hash}`);
          }
        }}
      />
    );
  }

  // Dedicated Admin / Jungle Guide Trail Monitor Dashboard (/admin/trails-monitor)
  if (isTrailsMonitorRoute) {
    return (
      <TrailMonitorDashboard
        currentUser={currentUser}
        language={language}
        onExit={() => {
          setIsTrailsMonitorRoute(false);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/');
          }
        }}
        onOpenStandaloneTracker={(sid) => {
          setTrailTrackParams({ sessionId: sid, token: null });
          if (typeof window !== 'undefined') {
            window.history.pushState({}, '', `/track/${encodeURIComponent(sid)}`);
          }
        }}
      />
    );
  }

  // Dedicated Tokenized Official PDF Deposit Invoice verification portal (/invoice/:bookingRef?token=...)
  if (invoiceRouteParams?.bookingRef) {
    return (
      <VerifiedInvoiceView
        bookingRef={invoiceRouteParams.bookingRef}
        token={invoiceRouteParams.token}
        onBackToHome={() => {
          setInvoiceRouteParams(null);
          if (typeof window !== 'undefined') {
            window.history.replaceState({}, '', '/');
          }
        }}
      />
    );
  }

  // If launched via shortcut (/?chat=true or standalone mode), render ONLY Chat Lounge full-screen
  if (isStandaloneChatView) {
    return (
      <div className="fixed inset-0 bg-stone-950 text-stone-100 flex flex-col font-sans overflow-hidden">
        <ChatLoungeModal
          isOpen={true}
          onClose={handleCloseChat}
          currentUser={currentUser}
          initialDmUserId={chatInitialDmUserId}
          initialChannelId={chatInitialChannelId}
        />
        <PreventExitToast
          isVisible={showExitToast}
          message={exitMessage}
          remainingSeconds={remainingSeconds}
          onDismiss={dismissToast}
        />
      </div>
    );
  }

  // Fullscreen WebAR Stamp Scanner (/ar-scanner): render directly with zero opaque background layers behind the camera feed
  if (isArScannerOpen) {
    return (
      <ArScannerPage
        language={language}
        userId={currentUser?.uid || null}
        isAdmin={
          currentUser?.role === 'admin' ||
          currentUser?.email === 'ayahsyirah77@gmail.com' ||
          currentUser?.email === 'asuypower7984@gmail.com'
        }
        onClose={() => {
          setIsArScannerOpen(false);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, document.title, '/');
          }
        }}
        onOpenPassport={() => {
          setIsArScannerOpen(false);
          setUserDashboardInitialTab('passport');
          setIsUserDashboardOpen(true);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, document.title, '/passport');
          }
        }}
        onOpenSignIn={() => {
          setIsArScannerOpen(false);
          setIsAuthOpen(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen text-stone-100 flex flex-col font-sans selection:bg-emerald-600 selection:text-white relative bg-[#081410] overflow-x-hidden">
      {mainBgUrl && (
        <>
          <div
            className="fixed inset-0 bg-cover bg-center pointer-events-none z-0 transform-gpu"
            style={{ backgroundImage: `url(${mainBgUrl})` }}
          />
          <div className="fixed inset-0 bg-[#081410]/90 sm:bg-[#081410]/85 sm:backdrop-blur-[1px] pointer-events-none z-0" />
        </>
      )}
      <div className="relative z-10 flex flex-col min-h-screen pb-24 md:pb-6">
      {/* 1. Entry Splash Screen (Locked until Click to Enter) */}
      {showSplash && (
        <SplashScreen
          language={language}
          onStartExit={() => setHasEnteredApp(true)}
          onFinish={() => setShowSplash(false)}
        />
      )}

      {/* 2. Permanent Top Navigation Header */}
      <Navbar
        language={language}
        onLanguageChange={setLanguage}
        currentUser={currentUser}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenAdmin={() => {
          if (
            currentUser?.role === 'admin' ||
            currentUser?.email === 'ayahsyirah77@gmail.com' ||
            currentUser?.email === 'asuypower7984@gmail.com'
          ) {
            setIsAdminOpen(true);
          } else {
            setIsAdminLoginOpen(true);
          }
        }}
        onOpenAi={() => setIsAiOpen(true)}
        onOpenUserDashboard={() => {
          setUserDashboardInitialTab('profile');
          setIsUserDashboardOpen(true);
        }}
        onSelectCategory={handleSelectCategory}
        onNavigateSection={navigateToSection}
        onGoHome={() => {
          setActiveCapsuleModal(null);
          setIsMapModalOpen(false);
          setIsItineraryOpen(false);
          setIsChatOpen(false);
          setIsAiOpen(false);
          setIsTrailEngineOpen(false);
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsTranslatorOpen(false);
          setIsClassifiedsModalOpen(false);
          setIsUserDashboardOpen(false);
          setIsAdminOpen(false);
          setIsVendorPortalOpen(false);
          setIsGalleryOpen(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenDirectoriesModal={() => {
          setExploreInitialState({ mode: 'main' });
          setIsDirectoriesModalOpen(true);
        }}
        onOpenPortalsModal={() => {
          setExploreInitialState({ mode: 'official' });
          setIsPortalsModalOpen(true);
        }}
        onOpenClassifiedsModal={() => setIsClassifiedsModalOpen(true)}
        onOpenItinerary={() => setIsItineraryOpen(true)}
        onOpenMap={() => setIsMapModalOpen(true)}
        onOpenChat={() => setIsChatOpen(true)}
        onOpenGalleryModal={() => {
          setSelectedGalleryItem(galleryItems[0] || null);
          setIsGalleryOpen(true);
        }}
        onOpenCurrencyConverter={() => setIsCurrencyOpen(true)}
        onOpenVendorPortal={handleOpenVendorPortal}
        onOpenVendorAlerts={() => setIsVendorAlertsModalOpen(true)}
        isRegisteredVendor={isRegisteredVendor}
        vendorAlertCount={vendorAlerts.filter((a) => !a.isRead).length}
        onOpenFarmMatrix={() => setIsFarmMatrixOpen(true)}
        onOpenParkingEvModal={() => setIsParkingEvOpen(true)}
        onOpenMasjidModal={() => setIsMasjidModalOpen(true)}
        onOpenTrailEngine={() => setIsTrailEngineOpen(true)}
        onOpenFindMyParty={() => setIsFindMyPartyOpen(true)}
        onOpenSos={() => window.dispatchEvent(new CustomEvent('open-emergency-sos'))}
        onOpenTraffic={() => setActiveCapsuleModal('traffic')}
        onOpenTranslator={() => setIsTranslatorOpen(true)}
        onOpenBusSchedule={() => setIsBusScheduleOpen(true)}
        onOpenTaxiCalculator={() => setIsTaxiCalculatorOpen(true)}
        places={places}
        events={events}
        trafficAlerts={trafficAlerts}
        hazards={hazards}
        weatherList={weatherList}
        onSelectPlace={handleSelectPlaceForMap}
      />

      {/* Sticky Live Vendor Booking & Payment Alert Banner */}
      {activeVendorBannerAlert && (
        <div className="fixed top-4 sm:top-6 left-1/2 -translate-x-1/2 z-[200] w-[95vw] max-w-2xl px-1 sm:px-2 animate-in slide-in-from-top-4 duration-300">
          <div className="rounded-2xl bg-gradient-to-r from-amber-950/95 via-stone-900/95 to-emerald-950/95 backdrop-blur-xl border-2 border-amber-400/80 shadow-[0_14px_45px_rgba(245,158,11,0.4)] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-stone-100">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-amber-500 text-stone-950 shrink-0 animate-bounce">
                <BellRing className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-500 text-white">
                    {activeVendorBannerAlert.depositPaidRm > 0 ? 'New Paid Deposit' : 'New Booking Alert'}
                  </span>
                  <span className="font-mono text-xs font-black text-amber-300">
                    {activeVendorBannerAlert.bookingCode}
                  </span>
                  {activeVendorBannerAlert.paymentProofUrl && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Proof Attached
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                  {activeVendorBannerAlert.guestName} ({activeVendorBannerAlert.guestPhone}) • {activeVendorBannerAlert.itemSummary}
                </p>
                <p className="text-[11px] text-amber-200/80 truncate">
                  {activeVendorBannerAlert.checkInOrStart} → {activeVendorBannerAlert.checkOutOrEnd}
                  {activeVendorBannerAlert.depositPaidRm > 0
                    ? ` · RM${activeVendorBannerAlert.depositPaidRm} Deposit`
                    : ' · Direct Booking Confirmation'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              {(() => {
                const digits = (activeVendorBannerAlert.guestPhone || '').replace(/\D/g, '');
                const waGuestDigits = digits.startsWith('0') ? `60${digits.slice(1)}` : digits;
                if (!waGuestDigits) return null;
                const guestReplyText = `Hi ${activeVendorBannerAlert.guestName}, we received your booking ${activeVendorBannerAlert.bookingCode} (${activeVendorBannerAlert.itemSummary}) via CamGo!`;
                return (
                  <a
                    href={`https://wa.me/${waGuestDigits}?text=${encodeURIComponent(guestReplyText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer whitespace-nowrap"
                  >
                    WhatsApp
                  </a>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  firebaseService.markVendorBookingAlertRead(activeVendorBannerAlert.id);
                  setActiveVendorBannerAlert(null);
                  setIsVendorAlertsModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black cursor-pointer whitespace-nowrap"
              >
                View Proof
              </button>
              <button
                type="button"
                onClick={() => setActiveVendorBannerAlert(null)}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                aria-label="Dismiss alert banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Status Bar */}
      <OfflineIndicator
        onOpenOfflineTrailsModal={() => setIsTrailEngineOpen(true)}
        onOpenEmergencyModal={() => {
          setUserDashboardInitialTab('emergency-card');
          setIsUserDashboardOpen(true);
        }}
      />

      {/* ms-MY Voice Localization Prompt Banner */}
      <VoiceLanguageManager language={language} />

      {/* PWA Double-Tap Back to Exit Toast */}
      <PreventExitToast
        isVisible={showExitToast}
        message={exitMessage}
        remainingSeconds={remainingSeconds}
        onDismiss={dismissToast}
      />

      {/* Mobile Upper Hero (Scenic Background + Greeting & Search) */}
      <div
        className={`transition-opacity duration-500 ease-out delay-75 ${
          hasEnteredApp ? 'opacity-100' : 'opacity-0'
        }`}
      >
      <MobileUpperHero
        language={language}
        currentUser={currentUser}
        places={places}
        events={events}
        trafficAlerts={trafficAlerts}
        hazards={hazards}
        weatherList={weatherList}
        vendorAlertCount={vendorAlerts.filter((a) => !a.isRead).length}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenAdmin={() => {
          if (
            currentUser?.role === 'admin' ||
            currentUser?.email === 'ayahsyirah77@gmail.com' ||
            currentUser?.email === 'asuypower7984@gmail.com'
          ) {
            setIsAdminOpen(true);
          } else {
            setIsAdminLoginOpen(true);
          }
        }}
        onOpenMap={() => setIsMapModalOpen(true)}
        onOpenTraffic={() => setActiveCapsuleModal('traffic')}
        onOpenWeather={() => setActiveCapsuleModal('microclimate')}
        onOpenHazard={() => setActiveCapsuleModal('hazard')}
        onOpenChat={() => setIsChatOpen(true)}
        onOpenDirectories={() => {
          setExploreInitialState({ mode: 'main' });
          setIsDirectoriesModalOpen(true);
        }}
        onOpenPortals={() => {
          setExploreInitialState({ mode: 'main' });
          setIsPortalsModalOpen(true);
        }}
        onOpenSos={() => window.dispatchEvent(new CustomEvent('open-emergency-sos'))}
        onOpenVendorPortal={handleOpenVendorPortal}
        onOpenVendorAlerts={() => setIsVendorAlertsModalOpen(true)}
        isRegisteredVendor={isRegisteredVendor}
        onSelectPlace={handleSelectPlaceForMap}
        onSelectEvent={(evt) => {
          const match = places.find((p) => p.township === evt.township);
          if (match) handleSelectPlaceForMap(match);
          else setIsMapModalOpen(true);
        }}
        onSelectTownship={(town) => {
          setExploreInitialState({ mode: 'township_detail', township: town });
          setIsDirectoriesModalOpen(true);
        }}
      />
      </div>

      {/* Main Content Area */}
      <main className="flex-1">
        {/* 3. Desktop Hero Section */}
        <section
          id="hero-section"
          className={`hidden md:flex relative items-center justify-center pt-48 lg:pt-56 pb-8 px-6 lg:px-8 overflow-hidden transition-opacity duration-500 ease-out delay-75 ${
            hasEnteredApp ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {headerBgUrl && (
            <img
              src={headerBgUrl}
              alt="Cameron Highlands header background"
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-stone-950/80 via-stone-950/60 to-stone-950/90 pointer-events-none" />

          <div className="relative z-10 max-w-5xl mx-auto text-center">
            <div className="hidden md:inline-flex items-center rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-300 backdrop-blur-sm mb-4 max-w-full">
              <span className="truncate">
                {currentUser
                  ? `Welcome back, ${currentUser.displayName?.trim() || currentUser.fullName?.trim() || 'Explorer'}`
                  : 'Welcome, Guest'}
              </span>
            </div>
            <div className="space-y-4">
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-heading font-black tracking-tight text-stone-50 leading-[1.1] [text-wrap:balance]">
                {getTranslation(language, 'hero_title')}{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500 bg-clip-text text-transparent">
                  Cameron Highlands
                </span>
              </h1>
              <p className="text-sm lg:text-base text-stone-300 max-w-2xl mx-auto leading-relaxed">
                {language === 'bm'
                  ? 'Cuaca mikro tanah tinggi masa nyata, amaran trafik & bahaya secara langsung, navigasi denai luar talian, serta portal inap desa yang aktif.'
                  : 'Real-time highland microclimates, live road & hazard alerts, offline trail navigation, and verified direct homestay portals.'}
              </p>
            </div>
          </div>
        </section>

        {/* 3b. PC View Only Search Field under Hero Banner */}
        <div
          className={`transition-opacity duration-500 ease-out delay-100 ${
            hasEnteredApp ? 'opacity-100' : 'opacity-0'
          }`}
        >
        <HeroSearchBar
          language={language}
          places={places}
          events={events}
          onSelectPlace={handleSelectPlaceForMap}
          onSelectEvent={(evt) => {
            const match = places.find((p) => p.township === evt.township);
            if (match) handleSelectPlaceForMap(match);
            else setIsMapModalOpen(true);
          }}
          onSelectTownship={(town) => {
            const match = places.find((p) => p.township === town);
            if (match) handleSelectPlaceForMap(match);
            else setIsPortalsModalOpen(true);
          }}
          onOpenMap={() => setIsMapModalOpen(true)}
          onOpenPortalsModal={() => setIsPortalsModalOpen(true)}
        />
        </div>

        {/* Unified Responsive Glass Bento Grid (Mobile Cards + PC Desktop Dashboard) */}
        <div
          className={`transition-opacity duration-500 ease-out delay-150 ${
            hasEnteredApp ? 'opacity-100' : 'opacity-0'
          }`}
        >
        <MobileHomeCards
          language={language}
          onOpenWeather={() => setActiveCapsuleModal('microclimate')}
          onOpenHazard={() => setActiveCapsuleModal('hazard')}
          onOpenMap={() => setIsMapModalOpen(true)}
          onOpenItinerary={() => setIsItineraryOpen(true)}
          onOpenParty={() => setIsFindMyPartyOpen(true)}
          onOpenMotorbike={() => setIsMotorbikeRentalOpen(true)}
          onOpenAccommodation={() => setIsAccommodationModalOpen(true)}
          onOpenSos={() => window.dispatchEvent(new CustomEvent('open-emergency-sos'))}
          onOpenChat={(channelId) => {
            setChatInitialChannelId(channelId || null);
            setIsChatOpen(true);
          }}
          onOpenTrailEngine={() => setIsTrailEngineOpen(true)}
          onOpenAi={() => setIsAiOpen(true)}
          onOpenTraffic={() => setActiveCapsuleModal('traffic')}
          onOpenMasjid={() => setIsMasjidModalOpen(true)}
          onOpenParkingEv={() => setIsParkingEvOpen(true)}
          onOpenCurrency={() => setIsCurrencyOpen(true)}
          onOpenLocalLingo={() => setIsLocalLingoOpen(true)}
          onOpenDirectories={() => {
            setExploreInitialState({ mode: 'main' });
            setIsDirectoriesModalOpen(true);
          }}
          onOpenPortals={() => {
            setExploreInitialState({ mode: 'main' });
            setIsPortalsModalOpen(true);
          }}
          onOpenTranslator={() => setIsTranslatorOpen(true)}
          onOpenBusSchedule={() => setIsBusScheduleOpen(true)}
          onOpenTaxiCalculator={() => setIsTaxiCalculatorOpen(true)}
          onOpenTickets={() => setIsFarmMatrixOpen(true)}
          onSelectTownshipOnMap={(town) => {
            const match = places.find((p) => p.township === town);
            if (match) setSelectedPlaceForMap(match);
            setIsMapModalOpen(true);
          }}
          weatherList={weatherList}
          trafficAlerts={trafficAlerts}
          hazards={hazards}
        />
        </div>

        {/* Direct Horizontal Highland Events / Photo Gallery Carousel */}
        <section
          className={`max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 mb-12 transition-opacity duration-500 ease-out delay-200 ${
            hasEnteredApp ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <GalleryCarousel
            items={galleryItems}
            language={language}
            onSelectPlace={(place) => handleSelectPlaceForMap(place)}
            onOpenFullPage={(item) => {
              setSelectedGalleryItem(item);
              setIsGalleryOpen(true);
            }}
          />
        </section>

        {/* Traveler Utilities Section (Stacked dark-emerald list rows matching image3 on mobile, 2x2 grid on sm+) */}
        <section
          aria-label={language === 'bm' ? 'Utiliti Pelawat' : 'Traveler Utilities'}
          className={`max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 mb-12 transition-opacity duration-500 ease-out delay-200 ${
            hasEnteredApp ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4">
            <h2 className="no-mobile-clamp text-[15px] sm:text-xl font-heading font-extrabold text-white leading-tight">
              {language === 'bm' ? 'Utiliti Pelawat' : 'Traveler Utilities'}
            </h2>
          </div>

          <div className="space-y-2.5 sm:grid sm:grid-cols-2 sm:gap-4 sm:space-y-0">
            {/* Row 1: Currency Converter */}
            <button
              type="button"
              onClick={() => setIsCurrencyOpen(true)}
              className="group no-mobile-clamp w-full h-auto text-left rounded-2xl px-4 py-3.5 bg-[#0c1b15] hover:bg-[#11241c] border border-white/10 hover:border-emerald-500/40 shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer flex items-center justify-between gap-3.5"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-emerald-400 flex items-center justify-center shrink-0">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-bold text-white group-hover:text-emerald-200 transition-colors whitespace-normal break-words leading-snug">
                    {language === 'bm' ? 'Penukar Mata Wang' : 'Currency Converter'}
                  </h3>
                  <p className="no-mobile-clamp text-xs text-stone-400 whitespace-normal break-words leading-relaxed mt-0.5">
                    {language === 'bm'
                      ? 'Kadar langsung SGD, USD, EUR ke MYR'
                      : 'Live SGD, USD, EUR to MYR tourist rates'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            {/* Row 2: Highland Classifieds */}
            <button
              type="button"
              onClick={() => setIsClassifiedsModalOpen(true)}
              className="group no-mobile-clamp w-full h-auto text-left rounded-2xl px-4 py-3.5 bg-[#0c1b15] hover:bg-[#11241c] border border-white/10 hover:border-emerald-500/40 shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer flex items-center justify-between gap-3.5"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-teal-500/12 border border-teal-400/25 text-teal-400 flex items-center justify-center shrink-0">
                  <Briefcase className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-bold text-white group-hover:text-emerald-200 transition-colors whitespace-normal break-words leading-snug">
                    {language === 'bm' ? 'Iklan & Kerja Komuniti' : 'Highland Classifieds'}
                  </h3>
                  <p className="no-mobile-clamp text-xs text-stone-400 whitespace-normal break-words leading-relaxed mt-0.5">
                    {language === 'bm'
                      ? 'Kerja tempatan, bilik sewa, servis'
                      : 'Local jobs, room rentals, services'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            {/* Row 3: Emergency & Medical */}
            <button
              type="button"
              onClick={() => setIsForeignerMedicalOpen(true)}
              className="group no-mobile-clamp w-full h-auto text-left rounded-2xl px-4 py-3.5 bg-[#0c1b15] hover:bg-[#11241c] border border-white/10 hover:border-emerald-500/40 shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer flex items-center justify-between gap-3.5"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-emerald-400 flex items-center justify-center shrink-0">
                  <Hospital className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-bold text-white group-hover:text-emerald-200 transition-colors whitespace-normal break-words leading-snug">
                    {language === 'bm' ? 'Kecemasan & Perubatan' : 'Emergency & Medical'}
                  </h3>
                  <p className="no-mobile-clamp text-xs text-stone-400 whitespace-normal break-words leading-relaxed mt-0.5">
                    {language === 'bm'
                      ? 'Fi hospital, jadual klinik, talian kecemasan'
                      : 'Hospital fees, clinic schedules, emergency contacts'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            {/* Row 4: Local Lingo & Slang */}
            <button
              type="button"
              onClick={() => setIsLocalLingoOpen(true)}
              className="group no-mobile-clamp w-full h-auto text-left rounded-2xl px-4 py-3.5 bg-[#0c1b15] hover:bg-[#11241c] border border-white/10 hover:border-emerald-500/40 shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer flex items-center justify-between gap-3.5"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/12 border border-emerald-400/25 text-emerald-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-bold text-white group-hover:text-emerald-200 transition-colors whitespace-normal break-words leading-snug">
                    {language === 'bm' ? 'Loghat & Slanga' : 'Local Lingo & Slang'}
                  </h3>
                  <p className="no-mobile-clamp text-xs text-stone-400 whitespace-normal break-words leading-relaxed mt-0.5">
                    Malaysian slang
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            {/* Row 5: AR Highland Scanner */}
            <button
              type="button"
              onClick={() => {
                setIsArScannerOpen(true);
                if (typeof window !== 'undefined' && window.history?.pushState) {
                  window.history.pushState({}, document.title, '/ar-scanner');
                }
              }}
              className="hidden sm:flex group no-mobile-clamp w-full h-auto text-left rounded-2xl px-4 py-3.5 bg-[#0c1b15] hover:bg-[#11241c] border border-emerald-500/25 hover:border-emerald-400/50 shadow-lg transition-all duration-200 active:scale-[0.99] cursor-pointer items-center justify-between gap-3.5 sm:col-span-2"
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                  <ScanLine className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp text-sm sm:text-base font-bold text-white group-hover:text-emerald-200 transition-colors whitespace-normal break-words leading-snug">
                    {language === 'bm' ? 'Pengimbas AR Tanah Tinggi' : 'AR Highland Scanner'}
                  </h3>
                  <p className="no-mobile-clamp text-xs text-stone-400 whitespace-normal break-words leading-relaxed mt-0.5">
                    {language === 'bm'
                      ? 'Imbas penanda QR/poster untuk kumpul cop & bintang Pasport'
                      : 'Scan landmark markers to collect Passport stamps & stars'}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <Footer
        language={language}
        onLanguageChange={setLanguage}
        onSelectTown={(town) => {
          const match = places.find((p) => p.township === town);
          if (match) setSelectedPlaceForMap(match);
          setIsMapModalOpen(true);
        }}
        onOpenAdmin={() => {
          if (currentUser?.role === 'admin') setIsAdminOpen(true);
          else setIsAdminLoginOpen(true);
        }}
        onOpenClassifieds={() => setIsClassifiedsModalOpen(true)}
      />

      {/* Standalone Chat Lounge Modal */}
      <ChatLoungeModal
        isOpen={isChatOpen}
        onClose={handleCloseChat}
        currentUser={currentUser}
        initialDmUserId={chatInitialDmUserId}
        initialChannelId={chatInitialChannelId}
      />

      {/* AI Chat Modal */}
      <AiChatModal isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} language={language} />

      {/* Map Modal (Edge-to-Edge Viewport with Floating Glass HUD inside InteractiveMap) */}
      <AnimatedFullPageShell
        isOpen={isMapModalOpen}
        modalId="map"
        zIndexClass="z-[110]"
        ariaLabel="Interactive Highland Map"
      >
        <div className="flex-1 min-h-0 relative">
          <InteractiveMap
            places={places}
            language={language}
            selectedPlace={selectedPlaceForMap}
            onSelectPlace={(p) => setSelectedPlaceForMap(p)}
            focusedHazard={selectedHazardForMap}
            onClearFocusedHazard={() => setSelectedHazardForMap(null)}
            onClose={() => {
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
              setIsMapModalOpen(false);
              setSelectedHazardForMap(null);
            }}
          />
        </div>
      </AnimatedFullPageShell>

      {/* Motorbike Rental Modal */}
      <MotorbikeRentalModal
        isOpen={isMotorbikeRentalOpen}
        onClose={() => setIsMotorbikeRentalOpen(false)}
        language={language}
        currentUser={currentUser}
      />

      {/* Itinerary Modal */}
      <AnimatedModalMount isOpen={isItineraryOpen}>
        <VisualSplitItinerary
          places={places}
          weatherList={weatherList}
          trafficAlerts={trafficAlerts}
          hazards={hazards}
          language={language}
          onClose={() => setIsItineraryOpen(false)}
          onSelectPlaceForMap={handleSelectPlaceForMap}
          onOpenFullMap={() => {
            setIsItineraryOpen(false);
            setIsMapModalOpen(true);
          }}
        />
      </AnimatedModalMount>

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        language={language}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={(accountType) => {
          const user = firebaseService.getCurrentUser();
          setCurrentUser(user);
          if ((accountType === 'business' || user?.role === 'vendor') && user?.role !== 'user') {
            setIsUserDashboardOpen(false);
            setIsAdminOpen(false);
            setIsVendorPortalOpen(true);
          } else {
            setIsVendorPortalOpen(false);
          }
        }}
      />
      
      {/* Vendor Portal Modal */}
      <AnimatedModalMount isOpen={isVendorPortalOpen}>
        <VendorDashboard
          isOpen={isVendorPortalOpen}
          onClose={() => {
            const active = firebaseService.getCurrentUser();
            if (active && active.role !== 'user') {
              setHasVendorDashboardSession(true);
              try {
                window.sessionStorage.setItem('camgo_vendor_portal_session', '1');
              } catch {}
            }
            setIsVendorPortalOpen(false);
            setTargetVendorIdForPortal(null);
            if (typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/vendor')) {
              window.history.replaceState({}, '', '/');
            }
            if (returnToAdminFromVendorRef.current) {
              returnToAdminFromVendorRef.current = false;
              setIsAdminOpen(true);
            }
            refreshStorageData();
          }}
          currentUser={currentUser}
          targetVendorId={targetVendorIdForPortal}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenOnboarding={() => {}}
          onSignOut={() => {
            setHasVendorDashboardSession(false);
            try {
              window.sessionStorage.removeItem('camgo_vendor_portal_session');
            } catch {}
            setCurrentUser(null);
          }}
          onOpenAdmin={() => {
            if (currentUser?.role === 'admin') {
              setIsVendorPortalOpen(false);
              setTargetVendorIdForPortal(null);
              setIsAdminOpen(true);
            }
          }}
          onOpenBookingAlerts={() => setIsVendorAlertsModalOpen(true)}
          unreadAlertCount={vendorAlerts.filter((a) => !a.isRead).length}
        />
      </AnimatedModalMount>

      {/* Standalone Vendor Booking & Payment Alerts Modal */}
      <VendorBookingAlertModal
        isOpen={isVendorAlertsModalOpen}
        onClose={() => setIsVendorAlertsModalOpen(false)}
        alerts={vendorAlerts}
        currentUser={currentUser}
        onOpenVendorDashboard={handleOpenVendorPortal}
      />
      
      {/* Ticket Pricing Matrix Modal */}
      <AnimatedModalMount isOpen={isFarmMatrixOpen}>
        <FarmTicketMatrixModal
          isOpen={isFarmMatrixOpen}
          onClose={() => setIsFarmMatrixOpen(false)}
          language={language}
          onNavigateToPin={(ticket) => {
            setIsFarmMatrixOpen(false);
            const syntheticPlace = {
              id: ticket.id,
              name: ticket.attraction || ticket.name || 'Cameron Highlands Attraction',
              nameBm: ticket.attraction || ticket.name || 'Tarikan Cameron Highlands',
              category: 'travel_tourism' as const,
              subCategory: 'attractions_sightseeing' as const,
              township: (ticket.township || 'Brinchang') as Township,
              location: ticket.detailedLocation || ticket.location || 'Cameron Highlands',
              contact: '',
              description: ticket.notesAndCitizenshipTiers || ticket.description || '',
              descriptionBm: ticket.notesAndCitizenshipTiers || ticket.description || '',
              operatingHours: ticket.operatingHours || { from: '09:00', to: '18:00', isOpen: true },
              coordinates: { lat: Number(ticket.lat), lng: Number(ticket.lng) },
              elevation: '1,540 m',
              tags: [ticket.mainCategory, ticket.subCategory].filter(Boolean) as string[],
              priceRange: ticket.freeAdmission ? 'FREE' : String(ticket.adultPrice || ''),
              rating: 0,
              reviewsCount: 0,
              imageUrl: ticket.imageUrl || 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=900&q=80',
              isFree: Boolean(ticket.freeAdmission),
            };
            handleSelectPlaceForMap(syntheticPlace as any);
          }}
        />
      </AnimatedModalMount>
      
      {/* Parking EV Modal */}
      <AnimatedModalMount isOpen={isParkingEvOpen}>
        <SmartParkingEvModal
          isOpen={isParkingEvOpen}
          onClose={() => setIsParkingEvOpen(false)}
          language={language}
          places={places}
        />
      </AnimatedModalMount>
      
      {/* Currency Modal */}
      <AnimatedModalMount isOpen={isCurrencyOpen}>
        <CurrencyConverterModal
          isOpen={isCurrencyOpen}
          onClose={() => setIsCurrencyOpen(false)}
          language={language}
        />
      </AnimatedModalMount>
      
      {/* Emergency SOS Widget */}
      <EmergencySosWidget language={language} hideTriggerOnMobile={true} />

      {/* User Dashboard */}
      <AnimatedModalMount isOpen={isUserDashboardOpen}>
        <UserDashboard
          currentUser={currentUser}
          language={language}
          places={places}
          weatherList={weatherList}
          trafficAlerts={trafficAlerts}
          hazards={hazards}
          onClose={() => setIsUserDashboardOpen(false)}
          onSelectPlaceForMap={handleSelectPlaceForMap}
          onToggleBookmark={(id) => {
            firebaseService.toggleBookmark(id);
            setCurrentUser(firebaseService.getCurrentUser());
          }}
          onOpenAuth={() => {
            setIsUserDashboardOpen(false);
            setIsAuthOpen(true);
          }}
          onOpenTrailEngine={() => {
            setIsUserDashboardOpen(false);
            setIsTrailEngineOpen(true);
          }}
          initialTab={userDashboardInitialTab}
        />
      </AnimatedModalMount>

      {/* Admin Dashboards */}
      <AnimatedModalMount isOpen={isAdminOpen}>
        <AdminDashboard
          language={language}
          currentUser={currentUser}
          onClose={() => setIsAdminOpen(false)}
          onRefreshData={refreshStorageData}
          onOpenVendorDashboard={handleOpenVendorPortalForAdmin}
          onOpenStandaloneCommand={() => {
            setIsAdminOpen(false);
            setIsTrailsMonitorRoute(true);
            if (typeof window !== 'undefined') {
              window.history.pushState({}, '', '/admin/trails-monitor');
            }
          }}
          places={places}
          gallery={galleryItems}
          events={events}
        />
      </AnimatedModalMount>
      <AnimatedModalMount isOpen={isAdminLoginOpen}>
        <AdminLoginPage
          onClose={() => setIsAdminLoginOpen(false)}
          onSuccess={(profile) => {
            setCurrentUser(profile);
            setIsAdminLoginOpen(false);
            setIsAdminOpen(true);
          }}
        />
      </AnimatedModalMount>

      {/* Masjid & Trail Modals */}
      <AnimatedModalMount isOpen={isMasjidModalOpen}>
        <MasjidSurauModal
          isOpen={isMasjidModalOpen}
          onClose={() => setIsMasjidModalOpen(false)}
          language={language}
          places={places}
          onSelectPlaceForMap={handleSelectPlaceForMap}
        />
      </AnimatedModalMount>
      <AnimatedModalMount isOpen={isTrailEngineOpen}>
        <OfflineTrailEngineModal
          isOpen={isTrailEngineOpen}
          onClose={() => setIsTrailEngineOpen(false)}
          language={language}
          currentUser={currentUser}
          onOpenAuth={() => setIsAuthOpen(true)}
          onNavigateMainPage={() => {
            setIsTrailEngineOpen(false);
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              window.history.replaceState({}, document.title, '/');
            }
          }}
        />
      </AnimatedModalMount>

      {/* Live Community Rolling Marquee Ticker */}
      <CommunityTicker
        language={language}
        onOpenReportModal={() => setIsCommunityReportOpen(true)}
        onSelectHazard={(hazard) => {
          setSelectedHazardForMap(hazard);
          setSelectedPlaceForMap(null);
          setIsMapModalOpen(true);
        }}
      />

      {/* Community Report Submission Modal / Drawer */}
      <CommunityReportModal
        language={language}
        isOpen={isCommunityReportOpen}
        onClose={() => setIsCommunityReportOpen(false)}
      />

      {/* Bottom Sticky Footer for Mobile: Translator, Chat, AR Scan (floating), CamGo AI, SOS */}
      <MobileStickyFooter
        language={language}
        isHidden={isArScannerOpen}
        activeModal={
          isArScannerOpen
            ? 'ar-scanner'
            : isTranslatorOpen
              ? 'translator'
              : isChatOpen
                ? 'chat'
                : isAiOpen
                  ? 'ai'
                  : null
        }
        onOpenTranslator={() => {
          setIsTrailEngineOpen(false);
          setIsChatOpen(false);
          setIsAiOpen(false);
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsClassifiedsModalOpen(false);
          setIsUserDashboardOpen(false);
          setIsArScannerOpen(false);
          setIsTranslatorOpen(true);
        }}
        onOpenChat={() => {
          setIsTrailEngineOpen(false);
          setIsAiOpen(false);
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsTranslatorOpen(false);
          setIsClassifiedsModalOpen(false);
          setIsUserDashboardOpen(false);
          setIsArScannerOpen(false);
          setIsChatOpen(true);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, document.title, '/chat');
          }
        }}
        onOpenArScanner={() => {
          setIsChatOpen(false);
          setIsAiOpen(false);
          setIsTrailEngineOpen(false);
          setIsTranslatorOpen(false);
          setIsClassifiedsModalOpen(false);
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsUserDashboardOpen(false);
          setIsArScannerOpen(true);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, document.title, '/ar-scanner');
          }
        }}
        onOpenAi={() => {
          setIsTrailEngineOpen(false);
          setIsChatOpen(false);
          setIsDirectoriesModalOpen(false);
          setIsTranslatorOpen(false);
          setIsClassifiedsModalOpen(false);
          setIsUserDashboardOpen(false);
          setIsArScannerOpen(false);
          setIsAiOpen(true);
          if (typeof window !== 'undefined' && window.history?.pushState) {
            window.history.pushState({}, document.title, '/ai');
          }
        }}
        onOpenSos={() => {
          window.dispatchEvent(new CustomEvent('open-emergency-sos'));
        }}
      />
      {/* Highland Events / Photo Gallery Full-Page View */}
      <HighlandGalleryFullPage
        isOpen={isGalleryOpen}
        items={galleryItems}
        events={events}
        initialItem={selectedGalleryItem}
        language={language}
        onClose={() => {
          setIsGalleryOpen(false);
          setSelectedGalleryItem(null);
        }}
        onSelectPlace={(place) => {
          setIsGalleryOpen(false);
          setSelectedGalleryItem(null);
          handleSelectPlaceForMap(place);
        }}
      />

      {/* Unified Explore & Directory View (Merged Hub + Directories) */}
      <ExploreDirectoryView
        isOpen={isDirectoriesModalOpen || isPortalsModalOpen}
        onClose={() => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
        }}
        places={places}
        language={language}
        userId={currentUser?.uid || null}
        onOpenSignIn={() => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsAuthOpen(true);
        }}
        displayName={currentUser?.displayName || currentUser?.fullName || undefined}
        bookmarkedIds={currentUser?.bookmarks || []}
        onToggleBookmark={(placeId) => {
          if (currentUser) {
            firebaseService.toggleBookmark(placeId);
            setCurrentUser(firebaseService.getCurrentUser());
          } else {
            setIsAuthOpen(true);
          }
        }}
        onSelectPlaceForMap={(place) => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          handleSelectPlaceForMap(place);
        }}
        onOpenAccommodation={() => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsAccommodationModalOpen(true);
        }}
        onOpenMotorbike={() => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsMotorbikeRentalOpen(true);
        }}
        onOpenFarmMatrix={() => {
          setIsDirectoriesModalOpen(false);
          setIsPortalsModalOpen(false);
          setIsFarmMatrixOpen(true);
        }}
        initialState={exploreInitialState}
      />

      <AnimatedModalMount isOpen={isClassifiedsModalOpen}>
        <ClassifiedsModal
          isOpen={isClassifiedsModalOpen}
          onClose={() => setIsClassifiedsModalOpen(false)}
          language={language}
          currentUser={currentUser}
          onOpenPostClassified={() => {
            setIsClassifiedsModalOpen(false);
            if (!currentUser) {
              setIsAuthOpen(true);
            }
          }}
        />
      </AnimatedModalMount>
      <AnimatedModalMount isOpen={isFindMyPartyOpen}>
        <FindMyPartyModal
          isOpen={isFindMyPartyOpen}
          onClose={() => setIsFindMyPartyOpen(false)}
          language={language}
          onNavigateMainPage={() => {
            setIsFindMyPartyOpen(false);
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              window.history.replaceState({}, document.title, '/');
            }
          }}
        />
      </AnimatedModalMount>
      <AnimatedModalMount isOpen={isAccommodationModalOpen}>
        <AccommodationListModal
          isOpen={isAccommodationModalOpen}
          onClose={() => setIsAccommodationModalOpen(false)}
          language={language}
          onOpenVendorPortal={handleOpenVendorPortal}
        />
      </AnimatedModalMount>

      <ForeignerMedicalChargesModal
        isOpen={isForeignerMedicalOpen}
        onClose={() => setIsForeignerMedicalOpen(false)}
        language={language}
      />

      <LocalLingoModal
        isOpen={isLocalLingoOpen}
        onClose={() => setIsLocalLingoOpen(false)}
        language={language}
      />

      <MenuTranslatorModal
        isOpen={isTranslatorOpen}
        onClose={() => setIsTranslatorOpen(false)}
        language={language}
      />

      <BusScheduleModal
        isOpen={isBusScheduleOpen}
        onClose={() => setIsBusScheduleOpen(false)}
        language={language}
        onViewTerminalOnMap={() => {
          setIsBusScheduleOpen(false);
          setIsMapModalOpen(true);
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('camgo-focus-bus-terminal'));
          }, 260);
        }}
      />

      <TaxiFareCalculator
        isOpen={isTaxiCalculatorOpen}
        onClose={() => setIsTaxiCalculatorOpen(false)}
        language={language}
        onViewStandOnMap={() => {
          setIsTaxiCalculatorOpen(false);
          setIsMapModalOpen(true);
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('camgo-focus-bus-terminal'));
          }, 260);
        }}
      />

      {/* Full-Page View: Microclimate (WeatherWidget) */}
      <AnimatedFullPageShell
        isOpen={activeCapsuleModal === 'microclimate'}
        modalId="capsuleWeather"
        zIndexClass="z-[130]"
        ariaLabel={language === 'bm' ? 'Cuaca Mikro Tanah Tinggi' : 'Highland Weather & Microclimate'}
      >
        <header className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
              <CloudSun className="w-5 h-5" />
            </div>
            <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
              {language === 'bm' ? 'Cuaca Mikro Tanah Tinggi' : 'Highland Weather & Microclimate'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveCapsuleModal(null)}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain mobile-fluid-scroll p-3.5 sm:p-6 pb-20"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-4xl mx-auto">
            <WeatherWidget weatherList={weatherList} language={language} />
          </div>
        </div>
      </AnimatedFullPageShell>

      {/* Full-Page View: Traffic (TrafficWidget) */}
      <AnimatedFullPageShell
        isOpen={activeCapsuleModal === 'traffic'}
        modalId="capsuleTraffic"
        zIndexClass="z-[130]"
        ariaLabel={language === 'bm' ? 'Info Trafik Tanah Tinggi' : 'Live Highland Traffic'}
      >
        <header className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
              <Car className="w-5 h-5" />
            </div>
            <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
              {language === 'bm' ? 'Info Trafik Tanah Tinggi' : 'Live Highland Traffic'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveCapsuleModal(null)}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain mobile-fluid-scroll p-3.5 sm:p-6 pb-20"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-4xl mx-auto">
            <TrafficWidget
              alerts={trafficAlerts}
              language={language}
              onSelectRouteOnMap={() => {
                setActiveCapsuleModal(null);
                setIsMapModalOpen(true);
              }}
            />
          </div>
        </div>
      </AnimatedFullPageShell>

      {/* Full-Page View: Hazard & Slope Alerts (HazardWidget) */}
      <AnimatedFullPageShell
        isOpen={activeCapsuleModal === 'hazard'}
        modalId="capsuleHazard"
        zIndexClass="z-[130]"
        ariaLabel={language === 'bm' ? 'Notis / Amaran' : 'Notice / Alert'}
      >
        <header className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
              {language === 'bm' ? 'Notis & Amaran Laluan' : 'Notice & Route Alerts'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveCapsuleModal(null)}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain mobile-fluid-scroll p-3.5 sm:p-6 pb-20"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-5xl mx-auto">
            <HazardWidget hazards={hazards} language={language} />
          </div>
        </div>
      </AnimatedFullPageShell>

      {/* Full-Page View: Highland Events (EventsWidget) */}
      <AnimatedFullPageShell
        isOpen={activeCapsuleModal === 'events'}
        modalId="capsuleEvents"
        zIndexClass="z-[130]"
        ariaLabel={language === 'bm' ? 'Acara & Kalendar Tanah Tinggi' : 'Highland Events & Calendar'}
      >
        <header className="shrink-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
              {language === 'bm' ? 'Acara & Kalendar Tanah Tinggi' : 'Highland Events & Calendar'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveCapsuleModal(null)}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain mobile-fluid-scroll p-3.5 sm:p-6 pb-20"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-4xl mx-auto">
            <EventsWidget events={events} language={language} />
          </div>
        </div>
      </AnimatedFullPageShell>

      {/* Real-Time WebSocket Multi-Channel Notification Grid Overlay */}
      <NotificationCenter
        activeSos={notificationCenter.activeSos}
        setActiveSos={notificationCenter.setActiveSos}
        activeWeatherBanner={notificationCenter.activeWeatherBanner}
        setActiveWeatherBanner={notificationCenter.setActiveWeatherBanner}
        activeChatPreview={notificationCenter.activeChatPreview}
        setActiveChatPreview={notificationCenter.setActiveChatPreview}
        toasts={notificationCenter.toasts}
        setToasts={notificationCenter.setToasts}
        isMuted={notificationCenter.isMuted}
        setIsMuted={notificationCenter.setIsMuted}
        isConnected={notificationCenter.isConnected}
        simulateEvent={notificationCenter.simulateEvent}
        language={language}
        onOpenChat={() => setIsChatOpen(true)}
      />
      {journalToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[320] w-[92%] max-w-md pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="rounded-2xl bg-stone-900/95 backdrop-blur-xl border border-emerald-400/60 shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setUserDashboardInitialTab(journalToast.tab);
                setIsUserDashboardOpen(true);
                setJournalToast(null);
              }}
              className="text-left min-w-0 flex-1 cursor-pointer"
            >
              <div className="text-xs font-extrabold text-emerald-300 truncate">
                {journalToast.title}
              </div>
              <div className="text-[11px] text-stone-300 truncate">{journalToast.subtitle}</div>
            </button>
            <button
              type="button"
              onClick={() => setJournalToast(null)}
              aria-label="Dismiss notification"
              className="p-1.5 rounded-lg text-stone-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
