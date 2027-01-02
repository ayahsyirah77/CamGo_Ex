// AdminDashboard.tsx
import React, { useState, useEffect } from 'react';
import bundledScan2PayPoster from '../assets/images/scan2pay_qr.jpeg';
import { createPortal } from 'react-dom';
import { collection, getDocs, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { updateAdminUser, deleteAdminUser } from '../services/firebase';
// -------------------------------------------------
import {
  Place,
  GalleryItem,
  EventNotification,
  Language,
  MainCategory,
  SubCategory,
  Township,
  TownshipHubInfo,
  DayOfWeek,
  DaySchedule,
  FarmTicket,
  VendorListing,
  VendorRealTimeStatus,
  DiyHarvestStatus,
  ParkingStatus,
  RoomAvailabilityStatus,
  MobileHomeCard,
  AccommodationListing,
  SiteVisitorStats,
  VisitorAnalyticsRecord,
  JobClassified,
  CamgoHazard,
  CamgoHazardType,
  HazardAlert,
  TrafficAlert,
  CorridorLaneState,
  MotorbikeRentalPartner,
  MotorbikePackage,
} from '../types';
import {
  firebaseService,
  UserProfile,
  PaymentGatewayNoticeConfig,
  DEFAULT_PAYMENT_GATEWAY_NOTICE,
  VisualBackgroundsConfig,
  DEFAULT_VISUAL_BACKGROUNDS,
} from '../services/firebase';
import { compressBackgroundImageFile, compressQrCodeImageFile } from '../utils/imageCompression';
import { camgoHazardsService } from '../services/camgoHazardsService';
import {
  HAZARD_AUTO_EXPIRY_MS,
  formatTimeTo12Hour,
  isContinuousHazardAlert,
  isHazardAlertExpired24h,
} from '../utils/highlandLogic';
import { fetchLiveWebHazards } from '../services/webHazardFetcher';
import { TOWNSHIP_PORTALS } from '../data/initialData';
import { CamLogo } from './CamLogo';
import { BUSINESS_TAXONOMY, normalizeHomestayTaxonomySubCategory } from '../data/businessTaxonomy';
import { DynamicBusinessNatureFields } from './DynamicBusinessNatureFields';
import { TrailMonitorDashboard } from './TrailMonitorDashboard';
import { pruneVendorForSector, mapSubCategoryToMainCategory } from '../utils/sectorIsolation';
import { safeSrc, isSafeMediaUrl, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { isCapacitorNativePlatform } from '../utils/apkReleaseHelper';
import { getFirebaseAuthHeaders, isAllowedAdminEmail } from '../utils/adminAuth';
import { AdminChatHistoryFolders } from './AdminChatHistoryFolders';
import { AdminMobileCommandSheet, CommandTabId } from './AdminMobileCommandSheet';
import { formatPriceDisplay, hasPriceValue, normalizePriceInput, parseRateValue } from '../utils/priceRange';
import { getRevealedBundledPerks, resolveValueAddedBundlesConfig } from '../utils/valueAddedBundles';
import { FarmTicketMatrixModal } from './FarmTicketMatrixModal';
import { TicketMapPinPicker } from './TicketMapPinPicker';
import {
  normalizeFarmTicket,
  TICKET_MAIN_CATEGORIES,
  TICKET_SUB_CATEGORIES_BY_MAIN,
  ALL_TICKET_SUB_CATEGORIES,
  TICKET_TOWNSHIP_CENTERS,
} from '../data/farmTicketsData';
import { TrailSafetySession } from '../services/trailSafetyService';
import { deleteCompletedTrailTrack } from '../services/trailTrackingStore';
import { EmergencyContactTrackerView } from './EmergencyContactTrackerView';
import { AdminModalBackgroundManager } from './AdminModalBackgroundManager';
import { AdminSplashAudioManager } from './AdminSplashAudioManager';
import { AdminLocalLingoManager } from './AdminLocalLingoManager';
import { ArTargetsAdminPanel } from './ArTargetsAdminPanel';
import { VendorDisplayCardGenerator } from './VendorDisplayCardGenerator';
import {
  FullPageModalBackdrop,
  useResolvedModalAnimation,
} from './ModalBackdropShell';

import {
  ShieldCheck,
  Users,
  Eye,
  UserPlus,
  Ticket,
  Plus,
  Image as ImageIcon,
  Calendar,
  Layers,
  MapPin,
  Save,
  X,
  Upload,
  Download,
  CheckCircle,
  Activity,
  LogOut,
  ArrowLeft,
  Trash2,
  Edit3,
  Stethoscope,
  ShieldAlert,
  Fuel,
  RotateCcw,
  Building2,
  AlertTriangle,
  Loader2,
  Clock,
  Copy,
  Check,
  Navigation,
  CloudRain,
  Sparkles,
  Smartphone,
  EyeOff,
  Car,
  Zap,
  Search,
  BedDouble,
  Globe,
  BarChart3,
  RefreshCw,
  Monitor,
  TrendingUp,
  Key,
  Filter,
  Radio,
  ExternalLink,
  Bike,
  Store,
  FolderOpen,
  CreditCard,
  ChevronRight,
  BookOpen,
  Camera,
  Printer,
  QrCode,
  Briefcase,
} from 'lucide-react';

interface AdminDashboardProps {
  language: Language;
  currentUser: UserProfile | null;
  onClose: () => void;
  onRefreshData: () => void;
  onOpenVendorDashboard?: (vendorId?: string) => void;
  onOpenStandaloneCommand?: () => void;
  places: Place[];
  gallery: GalleryItem[];
  events: EventNotification[];
}

export const TOWNSHIP_DEFAULTS: Record<string, { lat: number; lng: number; elevation: string }> = {
  'Ringlet': { lat: 4.4147, lng: 101.3820, elevation: '1,135 m' },
  'Bertam Valley': { lat: 4.4178, lng: 101.3985, elevation: '1,080 m' },
  'Habu': { lat: 4.4518, lng: 101.3852, elevation: '1,210 m' },
  'Tanah Rata': { lat: 4.4715, lng: 101.3805, elevation: '1,440 m' },
  'Brinchang': { lat: 4.4905, lng: 101.3892, elevation: '1,540 m' },
  'Kea Farm': { lat: 4.5028, lng: 101.4072, elevation: '1,610 m' },
  'Tringkap': { lat: 4.5126, lng: 101.4258, elevation: '1,490 m' },
  'Kuala Terla': { lat: 4.5458, lng: 101.4172, elevation: '1,320 m' },
  'Kampung Raja': { lat: 4.5683, lng: 101.4087, elevation: '1,280 m' },
  'Blue Valley': { lat: 4.5888, lng: 101.4215, elevation: '1,350 m' },
  'All': { lat: 4.4721, lng: 101.3766, elevation: '1,440 m' },
};

export const ALL_9_TOWNSHIPS: Township[] = [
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

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=1200&q=80';


const compressImageFile = (
  file: File,
  maxWidth = 900,
  quality = 0.65
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / img.width);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(src);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  language,
  currentUser,
  onClose,
  onRefreshData,
  onOpenVendorDashboard,
  onOpenStandaloneCommand,
  places,
  gallery,
}) => {
  const { surfaceAnimClass } = useResolvedModalAnimation(true);
  const isAdmin =
    currentUser?.role === 'admin' || isAllowedAdminEmail(currentUser?.email);
  const [liveUsers, setLiveUsers] = useState<any[]>([]);
  const [selectedUserForView, setSelectedUserForView] = useState<any | null>(null);

 useEffect(() => {
  if (!db || !isAdmin || !auth?.currentUser) {
    setLiveUsers([]);
    return;
  }
  const unsubscribe = onSnapshot(
    collection(db, 'users'),
    (querySnapshot: any) => {
      const usersList = querySnapshot.docs.map((doc: any) => ({
        id: doc.id,
        ...doc.data(),
      }));
      setLiveUsers(usersList);
    },
    (err: any) => {
      if (err?.code !== 'permission-denied' && !String(err?.message || '').includes('Missing or insufficient permissions')) {
        console.warn('Could not fetch users due to quota limits or permissions:', err);
      }
    }
  );

  return () => unsubscribe();
}, [isAdmin]);
  const [vendorListingsState, setVendorListingsState] = useState<VendorListing[]>(() =>
    firebaseService.getVendorListings()
  );

  useEffect(() => {
    const syncVendors = () => {
      setVendorListingsState(firebaseService.getVendorListings());
    };
    window.addEventListener('vendor-listings-updated', syncVendors);
    window.addEventListener('accommodation-listings-updated', syncVendors);
    return () => {
      window.removeEventListener('vendor-listings-updated', syncVendors);
      window.removeEventListener('accommodation-listings-updated', syncVendors);
    };
  }, []);
  const [vendorFilter, setVendorFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [adminSearchVendorQuery, setAdminSearchVendorQuery] = useState('');
  const [selectedVendorForAdmin, setSelectedVendorForAdmin] = useState<VendorListing | null>(null);
  const [isSavingAdminVendor, setIsSavingAdminVendor] = useState(false);

  // Admin-Only TomTom Smart Engine & Live API Key Configuration
  const [tomTomApiKey, setTomTomApiKey] = useState<string>(() => {
    return typeof window !== 'undefined' ? localStorage.getItem('tomtom_api_key') || '' : '';
  });
  const [showTomTomKeyText, setShowTomTomKeyText] = useState(false);
  const [isLiveTomTomActive, setIsLiveTomTomActive] = useState(false);
  const [isTestingTomTom, setIsTestingTomTom] = useState(false);
  const [tomTomStatusMessage, setTomTomStatusMessage] = useState<string | null>(null);

  const testAndSyncTomTomKey = async (keyToTest: string, announceSuccess = false) => {
    const trimmed = keyToTest.trim();
    if (!trimmed || trimmed.length <= 10) {
      setIsLiveTomTomActive(false);
      if (announceSuccess) {
        setTomTomStatusMessage('Cleared custom key. TomTom Smart Engine built-in model is active.');
      }
      return;
    }
    setIsTestingTomTom(true);
    try {
      const res = await fetch(
        `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?key=${encodeURIComponent(trimmed)}&point=4.582,101.312`
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.flowSegmentData) {
          setIsLiveTomTomActive(true);
          if (announceSuccess) {
            setTomTomStatusMessage(
              `Connected! Live FT 185 flow: ${Math.round(data.flowSegmentData.currentSpeed || 45)} km/h.`
            );
          }
          return;
        }
      }
      setIsLiveTomTomActive(false);
      if (announceSuccess) {
        setTomTomStatusMessage('Key saved, but TomTom API returned an error or rate limit. Built-in fallback stays active.');
      }
    } catch {
      setIsLiveTomTomActive(false);
      if (announceSuccess) {
        setTomTomStatusMessage('Network check failed. Key saved locally; built-in fallback stays active.');
      }
    } finally {
      setIsTestingTomTom(false);
    }
  };

  useEffect(() => {
    if (tomTomApiKey.trim().length > 10) {
      testAndSyncTomTomKey(tomTomApiKey, false);
    }
    if (!db) return;
    getDocs(collection(db, 'settings'))
      .then((snap) => {
        const cfgDoc = snap.docs.find((d) => d.id === 'tomtom_config');
        const remoteKey = cfgDoc?.data()?.apiKey;
        if (typeof remoteKey === 'string' && remoteKey.trim() && !localStorage.getItem('tomtom_api_key')) {
          setTomTomApiKey(remoteKey);
          localStorage.setItem('tomtom_api_key', remoteKey);
          window.dispatchEvent(new CustomEvent('tomtom-key-updated', { detail: remoteKey }));
          testAndSyncTomTomKey(remoteKey, false);
        }
      })
      .catch(() => {});
  }, []);

  // Real-time Trail Safety Sessions & Overdue Hiker Alerts Listener
  const [trailSafetySessions, setTrailSafetySessions] = useState<TrailSafetySession[]>([]);
  const [previewTrackSession, setPreviewTrackSession] = useState<{
    sessionId: string;
    token: string | null;
  } | null>(null);
  const [copiedSessionTrackId, setCopiedSessionTrackId] = useState<string | null>(null);
  const [confirmDeleteTrailSessionId, setConfirmDeleteTrailSessionId] = useState<string | null>(null);

  const handleCopyAdminSessionTrackUrl = async (sessionId: string, fullUrl: string) => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(fullUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = fullUrl;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedSessionTrackId(sessionId);
      window.setTimeout(() => setCopiedSessionTrackId(null), 2200);
    }
  };

  useEffect(() => {
    if (!db || !isAdmin || !auth?.currentUser) {
      setTrailSafetySessions([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'safety_sessions'),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as TrailSafetySession), id: d.id }))
          .filter((s) => s && s.status !== 'completed')
          .sort((a, b) => {
            const rank = (status?: string) => (status === 'sos' ? 0 : status === 'overdue' ? 1 : 2);
            const rankDiff = rank(a.status) - rank(b.status);
            if (rankDiff !== 0) return rankDiff;
            return (
              new Date(b.lastUpdatedAt || b.updatedAt || b.startedAt || 0).getTime() -
              new Date(a.lastUpdatedAt || a.updatedAt || a.startedAt || 0).getTime()
            );
          });
        setTrailSafetySessions(items);
      },
      (err) => {
        if (err?.code !== 'permission-denied' && !String(err?.message || '').includes('Missing or insufficient permissions')) {
          console.warn('[AdminDashboard] safety_sessions listener notice:', err);
        }
      }
    );
    return () => unsub();
  }, [isAdmin]);

  const handleSaveAdminTomTomKey = async (nextKey: string, runTest = true) => {
    const clean = nextKey.trim();
    setTomTomApiKey(nextKey);
    if (clean) {
      localStorage.setItem('tomtom_api_key', clean);
    } else {
      localStorage.removeItem('tomtom_api_key');
    }
    window.dispatchEvent(new CustomEvent('tomtom-key-updated', { detail: clean }));
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'tomtom_config'), {
          apiKey: clean,
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.email || 'admin',
        });
      } catch (e) {
        console.warn('[AdminDashboard] Could not persist TomTom key to Firestore settings:', e);
      }
    }
    if (runTest) {
      await testAndSyncTomTomKey(clean, true);
    }
  };

  // Verified Homestays & Stays Management State
  const [accommodationListings, setAccommodationListings] = useState<AccommodationListing[]>(() =>
    firebaseService.getAccommodationListings()
  );
  const [adminAccomSearchQuery, setAdminAccomSearchQuery] = useState('');
  const [selectedAccomForEdit, setSelectedAccomForEdit] = useState<AccommodationListing | null>(null);
  const [showAddAccomModal, setShowAddAccomModal] = useState(false);
  const [selectedAccomForImageEdit, setSelectedAccomForImageEdit] = useState<AccommodationListing | null>(null);
  const [accomCardImageDraft, setAccomCardImageDraft] = useState('');
  const [accomCardImageError, setAccomCardImageError] = useState<string | null>(null);
  const [isSavingAccomCardImage, setIsSavingAccomCardImage] = useState(false);

  // Form State for Homestay Modal
  const [accomFormName, setAccomFormName] = useState('');
  const [accomFormCode, setAccomFormCode] = useState('');
  const [accomFormTownship, setAccomFormTownship] = useState<Township>('Tanah Rata');
  const [accomFormAddress, setAccomFormAddress] = useState('');
  const [accomFormWeekdayPrice, setAccomFormWeekdayPrice] = useState<string>('');
  const [accomFormWeekendPrice, setAccomFormWeekendPrice] = useState<string>('');
  const [accomFormHolidayPrice, setAccomFormHolidayPrice] = useState<string>('');
  const [accomFormCheckIn, setAccomFormCheckIn] = useState<string>('');
  const [accomFormCheckOut, setAccomFormCheckOut] = useState<string>('');
  const [accomFormStatus, setAccomFormStatus] = useState<RoomAvailabilityStatus>('rooms_available');
  const [accomFormHostName, setAccomFormHostName] = useState('');
  const [accomFormPhone, setAccomFormPhone] = useState('');
  const [accomFormBedrooms, setAccomFormBedrooms] = useState<string>('');
  const [accomFormBathrooms, setAccomFormBathrooms] = useState<string>('');
  const [accomFormMaxGuests, setAccomFormMaxGuests] = useState<string>('');
  const [accomFormCoverImage, setAccomFormCoverImage] = useState('');
  const [isSavingAccom, setIsSavingAccom] = useState(false);

  useEffect(() => {
    const handleAccomUpdated = () => {
      setAccommodationListings(firebaseService.getAccommodationListings());
    };
    window.addEventListener('accommodation-listings-updated', handleAccomUpdated);
    return () => window.removeEventListener('accommodation-listings-updated', handleAccomUpdated);
  }, []);

  const handleOpenAddAccomModal = () => {
    setSelectedAccomForEdit(null);
    const randomCode = `CH-${Math.floor(1000 + Math.random() * 9000)}`;
    setAccomFormName('');
    setAccomFormCode(randomCode);
    setAccomFormTownship('Tanah Rata');
    setAccomFormAddress('');
    setAccomFormWeekdayPrice('');
    setAccomFormWeekendPrice('');
    setAccomFormHolidayPrice('');
    setAccomFormCheckIn('');
    setAccomFormCheckOut('');
    setAccomFormStatus('rooms_available');
    setAccomFormHostName('');
    setAccomFormPhone('');
    setAccomFormBedrooms('');
    setAccomFormBathrooms('');
    setAccomFormMaxGuests('');
    setAccomFormCoverImage('https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=800&q=80');
    setShowAddAccomModal(true);
  };

  const handleOpenEditAccom = (stay: AccommodationListing) => {
    setSelectedAccomForEdit(stay);
    setAccomFormName(stay.propertyName || stay.realBusinessName);
    setAccomFormCode(stay.code);
    setAccomFormTownship(stay.township || 'Tanah Rata');
    setAccomFormAddress(stay.fullAddress || '');
    const weekdayVal = hasPriceValue(stay.weekdayPricePerNight)
      ? stay.weekdayPricePerNight
      : stay.pricePerNight > 0
      ? stay.pricePerNight
      : undefined;
    const weekendVal = stay.weekendPricePerNight;
    const holidayVal = hasPriceValue(stay.holidayPricePerNight)
      ? stay.holidayPricePerNight
      : stay.peakPricePerNight;
    setAccomFormWeekdayPrice(hasPriceValue(weekdayVal) ? String(weekdayVal) : '');
    setAccomFormWeekendPrice(hasPriceValue(weekendVal) ? String(weekendVal) : '');
    setAccomFormHolidayPrice(hasPriceValue(holidayVal) ? String(holidayVal) : '');
    setAccomFormCheckIn(stay.checkInWindow || '');
    setAccomFormCheckOut(stay.checkOutWindow || '');
    setAccomFormStatus(stay.roomAvailabilityStatus || 'rooms_available');
    setAccomFormHostName(stay.ownerName || '');
    setAccomFormPhone(stay.whatsappNumber || stay.ownerPhone || '');
    setAccomFormBedrooms(stay.bedrooms && stay.bedrooms > 0 ? String(stay.bedrooms) : '');
    setAccomFormBathrooms(stay.bathrooms && stay.bathrooms > 0 ? String(stay.bathrooms) : '');
    setAccomFormMaxGuests(stay.maxGuests && stay.maxGuests > 0 ? String(stay.maxGuests) : '');
    setAccomFormCoverImage(stay.coverImage || '');
    setShowAddAccomModal(true);
  };

  const handleSaveAccomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accomFormName.trim()) return;
    setIsSavingAccom(true);

    try {
      const targetId = selectedAccomForEdit ? selectedAccomForEdit.id : `accom-${Date.now()}`;
      const codeToUse = accomFormCode || `CH-${Math.floor(1000 + Math.random() * 9000)}`;

      const rawWeekday = normalizePriceInput(accomFormWeekdayPrice);
      const rawWeekend = normalizePriceInput(accomFormWeekendPrice);
      const rawHoliday = normalizePriceInput(accomFormHolidayPrice);
      const weekdayNum = parseRateValue(rawWeekday);
      const weekendNum = parseRateValue(rawWeekend);
      const holidayNum = parseRateValue(rawHoliday);
      const parsedBedrooms = accomFormBedrooms.trim() ? Math.max(0, parseInt(accomFormBedrooms.trim(), 10) || 0) : 0;
      const parsedBathrooms = accomFormBathrooms.trim() ? Math.max(0, parseInt(accomFormBathrooms.trim(), 10) || 0) : 0;
      const parsedMaxGuests = accomFormMaxGuests.trim() ? Math.max(0, parseInt(accomFormMaxGuests.trim(), 10) || 0) : 0;
      const baseNightlyRate = weekdayNum || weekendNum || holidayNum || 0;
      const peakNightlyRate = holidayNum || weekendNum || 0;
      const liveStats = firebaseService.getLiveRatingForStay({
        id: targetId,
        vendorId: selectedAccomForEdit?.vendorId || targetId,
        unitId: selectedAccomForEdit?.unitId,
        propertyName: accomFormName.trim(),
        realBusinessName: accomFormName.trim(),
      });
      const resolvedAvail: RoomAvailabilityStatus = selectedAccomForEdit
        ? accomFormStatus
        : 'rooms_available';

      const targetVendorId = selectedAccomForEdit?.vendorId || targetId;
      const linkedVendor = firebaseService.getVendorListingById(targetVendorId);
      const existingBundlesConfig = resolveValueAddedBundlesConfig(
        linkedVendor?.sectorSpecifics?.accommodation?.valueAddedBundlesConfig ??
          selectedAccomForEdit?.valueAddedBundlesConfig
      );

      const nextCoverImage =
        accomFormCoverImage.trim() ||
        'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=800&q=80';
      const remainingAccomGallery = (selectedAccomForEdit?.galleryImages || []).filter(
        (img) =>
          Boolean(img) &&
          img !== selectedAccomForEdit?.coverImage &&
          img !== nextCoverImage
      );
      const nextGalleryImages = [nextCoverImage, ...remainingAccomGallery];

      const listingToSave: AccommodationListing = {
        id: targetId,
        vendorId: selectedAccomForEdit?.vendorId || targetId,
        unitId: selectedAccomForEdit?.unitId,
        code: codeToUse,
        maskedTitle: `${accomFormName.trim()} (${codeToUse})`,
        realBusinessName: accomFormName.trim(),
        propertyName: accomFormName.trim(),
        township: accomFormTownship,
        proximityDesc: accomFormAddress ? `Located at ${accomFormAddress}` : `Central ${accomFormTownship}`,
        fullAddress: accomFormAddress || `${accomFormTownship}, Cameron Highlands`,
        ownerName: accomFormHostName || `${accomFormName.trim()} Host`,
        ownerPhone: accomFormPhone || '+60195484277',
        whatsappNumber: accomFormPhone || '+60195484277',
        pricePerNight: baseNightlyRate,
        weekdayPricePerNight: hasPriceValue(rawWeekday) ? rawWeekday : undefined,
        weekendPricePerNight: hasPriceValue(rawWeekend) ? rawWeekend : undefined,
        holidayPricePerNight: hasPriceValue(rawHoliday) ? rawHoliday : undefined,
        peakPricePerNight: peakNightlyRate > 0 ? peakNightlyRate : undefined,
        checkInWindow: accomFormCheckIn.trim() || '',
        checkOutWindow: accomFormCheckOut.trim() || '',
        depositAmount: 30,
        balanceToCollect: baseNightlyRate > 0 ? Math.max(0, baseNightlyRate - 30) : 0,
        bookingType: selectedAccomForEdit?.bookingType || 'instant',
        roomAvailabilityStatus: resolvedAvail,
        bedrooms: parsedBedrooms,
        bathrooms: parsedBathrooms,
        maxGuests: parsedMaxGuests,
        rating: liveStats.rating,
        reviewCount: liveStats.reviewCount,
        coverImage: nextCoverImage,
        galleryImages: nextGalleryImages,
        features: selectedAccomForEdit?.features || ['Highland Mountain Air', 'Fast Wi-Fi', 'Balcony View', 'Free Parking'],
        valueAddedBundlesConfig: existingBundlesConfig,
        bundledPerks: getRevealedBundledPerks(existingBundlesConfig),
        verifiedHost: true,
        ownerPortalSlug: accomFormName.toLowerCase().replace(/[^a-z0-9]/g, '-'),
      };

      if (linkedVendor) {
        const updatedUnits = linkedVendor.sectorSpecifics?.accommodation?.units?.map((u) => {
          if (selectedAccomForEdit?.unitId && u.id !== selectedAccomForEdit.unitId) {
            return u;
          }
          const nextRoomTypes = (u.roomTypes && u.roomTypes.length > 0
            ? u.roomTypes
            : [
                {
                  id: `room-${Date.now()}`,
                  name: accomFormName.trim(),
                  quantity: 1,
                  pricePerNight: baseNightlyRate,
                },
              ]
          ).map((rt, idx) =>
            idx === 0
              ? {
                  ...rt,
                  pricePerNight: baseNightlyRate,
                  weekdayPricePerNight: hasPriceValue(rawWeekday) ? rawWeekday : undefined,
                  weekendPricePerNight: hasPriceValue(rawWeekend) ? rawWeekend : undefined,
                  holidayPricePerNight: hasPriceValue(rawHoliday) ? rawHoliday : undefined,
                  peakPricePerNight: peakNightlyRate > 0 ? peakNightlyRate : undefined,
                  maxOccupancy: parsedMaxGuests,
                }
              : rt
          );
          const unitRestGallery = (u.galleryImages || []).filter(
            (img) =>
              Boolean(img) &&
              img !== u.coverImage &&
              img !== selectedAccomForEdit?.coverImage &&
              img !== nextCoverImage
          );
          return {
            ...u,
            propertyName: accomFormName.trim(),
            unitCode: codeToUse,
            coverImage: nextCoverImage,
            galleryImages: [nextCoverImage, ...unitRestGallery],
            isAvailable: resolvedAvail !== 'fully_booked',
            checkInTime: accomFormCheckIn.trim() || u.checkInTime || '',
            checkOutTime: accomFormCheckOut.trim() || u.checkOutTime || '',
            roomsPerUnit: parsedBedrooms,
            bathrooms: parsedBathrooms,
            maxGuests: parsedMaxGuests,
            roomTypes: nextRoomTypes,
          };
        });
        const existingVendorUnits = linkedVendor.sectorSpecifics?.accommodation?.units || [];
        const isSingleUnitVendor = !selectedAccomForEdit?.unitId || existingVendorUnits.length <= 1;
        const vendorRestGallery = (linkedVendor.galleryImages || []).filter(
          (img) =>
            Boolean(img) &&
            img !== linkedVendor.coverImage &&
            img !== selectedAccomForEdit?.coverImage &&
            img !== nextCoverImage
        );
        await firebaseService.saveVendorListing(
          {
            ...linkedVendor,
            businessName: accomFormName.trim(),
            propertyName: accomFormName.trim(),
            township: accomFormTownship,
            address: accomFormAddress || linkedVendor.address,
            contactPhone: accomFormPhone || linkedVendor.contactPhone,
            whatsappNumber: accomFormPhone || linkedVendor.whatsappNumber,
            ...(isSingleUnitVendor
              ? {
                  coverImage: nextCoverImage,
                  galleryImages: [nextCoverImage, ...vendorRestGallery],
                }
              : {}),
            roomAvailabilityStatus: resolvedAvail,
            sectorSpecifics: {
              ...linkedVendor.sectorSpecifics,
              accommodation: {
                ...linkedVendor.sectorSpecifics?.accommodation,
                roomAvailabilityStatus: resolvedAvail,
                checkInWindow: accomFormCheckIn.trim() || '',
                checkOutWindow: accomFormCheckOut.trim() || '',
                maxOccupancy: parsedMaxGuests,
                valueAddedBundlesConfig: existingBundlesConfig,
                apartment: {
                  ...linkedVendor.sectorSpecifics?.accommodation?.apartment,
                  roomsPerUnit: parsedBedrooms,
                  bathrooms: parsedBathrooms,
                },
                ...(updatedUnits ? { units: updatedUnits } : {}),
              },
            },
          },
          { skipAccomSync: true }
        );
      } else {
        await firebaseService.saveVendorListing(
          firebaseService.buildVendorListingFromAccommodation(listingToSave),
          { skipAccomSync: true }
        );
      }
      const updatedListings = await firebaseService.saveAccommodationListing(listingToSave, {
        skipVendorSync: true,
      });
      setAccommodationListings(updatedListings);
      setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
      if (typeof addActivity === 'function') {
        addActivity(`${selectedAccomForEdit ? 'Updated' : 'Added'} homestay listing "${accomFormName.trim()}" in Verified Stays`);
      }
      setShowAddAccomModal(false);
      setSelectedAccomForEdit(null);
    } catch (err) {
      console.error('Error saving accommodation listing:', err);
    } finally {
      setIsSavingAccom(false);
    }
  };

  const handleDeleteAccom = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to remove "${name}" from Cameron Highlands Verified Homestays & Stays?`)) {
      return;
    }
    try {
      const updatedListings = await firebaseService.deleteAccommodationListing(id);
      setAccommodationListings(updatedListings);
      if (typeof addActivity === 'function') {
        addActivity(`Deleted homestay listing "${name}" from Verified Stays`);
      }
    } catch (err) {
      console.error('Error deleting accommodation listing:', err);
    }
  };

  const handleCompressAccomImageFile = async (file: File): Promise<string | null> => {
    const allowedMime = /^image\/(jpeg|jpg|png|webp|gif)$/i;
    if (!allowedMime.test(file.type)) {
      setAccomCardImageError('Please select a JPG, PNG, WebP, or GIF image file.');
      return null;
    }
    try {
      let dataUrl = await compressImageFile(file, 900, 0.72);
      if (dataUrl.length > 420_000) {
        dataUrl = await compressImageFile(file, 680, 0.6);
      }
      if (!isSafeMediaUrl(dataUrl)) {
        setAccomCardImageError('Could not process that image format. Try another photo or URL.');
        return null;
      }
      setAccomCardImageError(null);
      return dataUrl;
    } catch {
      setAccomCardImageError('Failed to read the selected image file.');
      return null;
    }
  };

  const handleOpenAccomCardImageModal = (stay: AccommodationListing) => {
    const currentTopImage =
      stay.galleryImages && stay.galleryImages.length > 0
        ? stay.galleryImages[0]
        : stay.coverImage || '';
    setSelectedAccomForImageEdit(stay);
    setAccomCardImageDraft(currentTopImage);
    setAccomCardImageError(null);
  };

  const handleSaveAccomCardImage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedAccomForImageEdit) return;
    const trimmed = accomCardImageDraft.trim();
    if (trimmed && !isSafeMediaUrl(trimmed)) {
      setAccomCardImageError('Enter a valid https://, http://, or /assets/ image URL, or upload a photo.');
      return;
    }
    setIsSavingAccomCardImage(true);
    setAccomCardImageError(null);
    try {
      const updated = await firebaseService.updateAccommodationCardImage(
        selectedAccomForImageEdit.id,
        trimmed
      );
      setAccommodationListings(updated);
      setVendorListingsState(firebaseService.getVendorListings());
      if (typeof addActivity === 'function') {
        addActivity(
          `Updated top card image for "${
            selectedAccomForImageEdit.propertyName || selectedAccomForImageEdit.realBusinessName
          }" (${selectedAccomForImageEdit.code})`
        );
      }
      setSelectedAccomForImageEdit(null);
    } catch (err) {
      console.error('Error saving card top image:', err);
      setAccomCardImageError('Could not save the card image. Please try again.');
    } finally {
      setIsSavingAccomCardImage(false);
    }
  };

  const filteredAccommodations = accommodationListings.filter((item) => {
    if (!adminAccomSearchQuery.trim()) return true;
    const q = adminAccomSearchQuery.toLowerCase();
    return (
      (item.realBusinessName || '').toLowerCase().includes(q) ||
      (item.code || '').toLowerCase().includes(q) ||
      (item.township || '').toLowerCase().includes(q) ||
      (item.ownerName || '').toLowerCase().includes(q)
    );
  });

  // Verified Motorbike & Scooter Rentals Management State
  const [motorbikePartners, setMotorbikePartners] = useState<MotorbikeRentalPartner[]>(() =>
    firebaseService.getMotorbikePartners()
  );
  const [adminBikeSearchQuery, setAdminBikeSearchQuery] = useState('');
  const [selectedBikePartnerForEdit, setSelectedBikePartnerForEdit] =
    useState<MotorbikeRentalPartner | null>(null);
  const [showBikePartnerModal, setShowBikePartnerModal] = useState(false);
  const [isSavingBikePartner, setIsSavingBikePartner] = useState(false);

  // Form State for Verified Motorbike & Scooter Rental Modal
  const [bikeFormBusinessName, setBikeFormBusinessName] = useState('');
  const [bikeFormTownship, setBikeFormTownship] = useState<Township>('Tanah Rata');
  const [bikeFormPhone, setBikeFormPhone] = useState('');
  const [bikeFormWhatsapp, setBikeFormWhatsapp] = useState('');
  const [bikeFormOwnerEmail, setBikeFormOwnerEmail] = useState('');
  const [bikeFormOperatingStatus, setBikeFormOperatingStatus] = useState<'open' | 'closed'>('open');
  const [bikeFormFleetStatus, setBikeFormFleetStatus] = useState<'high' | 'medium' | 'limited' | 'sold_out'>('high');
  const [bikeFormBookingEnabled, setBikeFormBookingEnabled] = useState(true);
  const [bikeFormImageUrl, setBikeFormImageUrl] = useState('');
  const [bikeFormPackages, setBikeFormPackages] = useState<MotorbikePackage[]>([]);

  useEffect(() => {
    const refreshBikes = () => {
      setMotorbikePartners(firebaseService.getMotorbikePartners());
    };
    window.addEventListener('motorbike-partners-updated', refreshBikes);
    window.addEventListener('vendor-listings-updated', refreshBikes);
    return () => {
      window.removeEventListener('motorbike-partners-updated', refreshBikes);
      window.removeEventListener('vendor-listings-updated', refreshBikes);
    };
  }, []);

  const createDefaultMotorbikePackage = (idx = 0): MotorbikePackage => ({
    id: `moto-pkg-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    name: idx === 0 ? 'Yamaha NMAX 155 ABS' : 'Honda Vario 160',
    cc: idx === 0 ? '155cc Automatic' : '160cc Automatic',
    dailyRateRm: idx === 0 ? 85 : 75,
    hourlyRateRm: idx === 0 ? 20 : 18,
    depositRm: 100,
    imageUrl: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
    helmetsIncluded: 2,
    packageDetails: '2 SIRIM helmets & raincoat included',
    addonDetails: 'Phone mount +RM10',
  });

  const handleOpenAddBikePartnerModal = () => {
    setSelectedBikePartnerForEdit(null);
    setBikeFormBusinessName('');
    setBikeFormTownship('Tanah Rata');
    setBikeFormPhone('');
    setBikeFormWhatsapp('');
    setBikeFormOwnerEmail('');
    setBikeFormOperatingStatus('open');
    setBikeFormFleetStatus('high');
    setBikeFormBookingEnabled(true);
    setBikeFormImageUrl('https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80');
    setBikeFormPackages([createDefaultMotorbikePackage(0)]);
    setShowBikePartnerModal(true);
  };

  const handleOpenEditBikePartner = (partner: MotorbikeRentalPartner) => {
    setSelectedBikePartnerForEdit(partner);
    setBikeFormBusinessName(partner.businessName || '');
    setBikeFormTownship(partner.township || 'Tanah Rata');
    setBikeFormPhone(partner.contactPhone || '');
    setBikeFormWhatsapp(partner.whatsappNumber || partner.contactPhone || '');
    setBikeFormOwnerEmail(partner.ownerEmail || '');
    setBikeFormOperatingStatus(partner.operatingStatus || 'open');
    setBikeFormFleetStatus(
      partner.fleetAvailability === 'low'
        ? 'limited'
        : ((partner.fleetAvailability || 'high') as 'high' | 'medium' | 'limited' | 'sold_out')
    );
    setBikeFormBookingEnabled(partner.isBookingEnabled ?? true);
    setBikeFormImageUrl(
      partner.imageUrl || 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80'
    );
    setBikeFormPackages(
      Array.isArray(partner.packages) && partner.packages.length > 0
        ? partner.packages.map((pkg) => ({ ...pkg }))
        : [createDefaultMotorbikePackage(0)]
    );
    setShowBikePartnerModal(true);
  };

  const handleQuickUpdateBikePartner = async (
    partner: MotorbikeRentalPartner,
    patch: Partial<MotorbikeRentalPartner>
  ) => {
    const updatedPartner: MotorbikeRentalPartner = {
      ...partner,
      ...patch,
    };
    const updatedList = await firebaseService.saveMotorbikePartner(updatedPartner);
    setMotorbikePartners(updatedList);
    setVendorListingsState(firebaseService.getVendorListings());
    addActivity(`Updated "${updatedPartner.businessName}" in Verified Motorbike Rentals`);
  };

  const handleSaveBikePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bikeFormBusinessName.trim()) return;
    setIsSavingBikePartner(true);

    try {
      const targetId = selectedBikePartnerForEdit ? selectedBikePartnerForEdit.id : `moto-admin-${Date.now()}`;
      const cleanPackages: MotorbikePackage[] = bikeFormPackages
        .filter((pkg) => pkg.name.trim())
        .map((pkg, idx) => ({
          ...pkg,
          id: pkg.id || `moto-pkg-${Date.now()}-${idx}`,
          name: pkg.name.trim(),
          cc: pkg.cc?.trim() || '150cc Scooter',
          dailyRateRm: Math.max(0, Number(pkg.dailyRateRm) || 0),
          hourlyRateRm: pkg.hourlyRateRm !== undefined ? Math.max(0, Number(pkg.hourlyRateRm) || 0) : 20,
          depositRm: Math.max(0, Number(pkg.depositRm) || 0),
          helmetsIncluded: Math.max(0, Number(pkg.helmetsIncluded) || 2),
          imageUrl: pkg.imageUrl || bikeFormImageUrl || 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
        }));

      const partnerToSave: MotorbikeRentalPartner = {
        id: targetId,
        businessName: bikeFormBusinessName.trim(),
        township: bikeFormTownship,
        imageUrl:
          bikeFormImageUrl.trim() ||
          'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
        operatingStatus: bikeFormOperatingStatus,
        fleetAvailability: bikeFormFleetStatus,
        contactPhone: bikeFormPhone.trim() || '+60195484277',
        whatsappNumber: bikeFormWhatsapp.trim() || bikeFormPhone.trim() || '+60195484277',
        packages: cleanPackages,
        isBookingEnabled: bikeFormBookingEnabled,
        verificationStatus: 'verified',
        ownerEmail: bikeFormOwnerEmail.trim() || selectedBikePartnerForEdit?.ownerEmail || 'vendor@camgo.my',
      };

      const updatedPartners = await firebaseService.saveMotorbikePartner(partnerToSave);
      setMotorbikePartners(updatedPartners);

      // Ensure new Admin-created rental partners also register as editable VendorListings
      const existingVendor = firebaseService
        .getVendorListings()
        .find((v) => v.id === targetId);
      if (!existingVendor) {
        const coords = TOWNSHIP_DEFAULTS[bikeFormTownship] || { lat: 4.4715, lng: 101.3805 };
        const nowIso = new Date().toISOString();
        const syncedVendorListing: VendorListing = pruneVendorForSector({
          id: targetId,
          ownerUid: currentUser?.uid || 'admin',
          ownerEmail: partnerToSave.ownerEmail || 'vendor@camgo.my',
          businessName: partnerToSave.businessName,
          verificationStatus: 'verified',
          category: 'transport',
          subCategory: 'rental_motorcycle_scooter',
          township: partnerToSave.township,
          address: `${partnerToSave.township}, Cameron Highlands`,
          contactPhone: partnerToSave.contactPhone,
          whatsappNumber: partnerToSave.whatsappNumber,
          description: `Verified motorbike & scooter rental operator in ${partnerToSave.township}.`,
          operatingHours: { from: '08:30', to: '20:00', isOpen: partnerToSave.operatingStatus === 'open' },
          coverImage: partnerToSave.imageUrl,
          galleryImages: [partnerToSave.imageUrl],
          coordinates: { lat: coords.lat, lng: coords.lng },
          isBookingEnabled: bikeFormBookingEnabled,
          realTimeStatus: bikeFormOperatingStatus === 'closed' ? 'closed_roadworks' : 'open',
          parkingStatus: 'private_available',
          roomAvailabilityStatus: 'not_applicable',
          motorbikeFleetStatus: bikeFormFleetStatus,
          motorbikePackages: cleanPackages,
          dietaryTags: [],
          sectorSpecifics: {
            vehicleRental: {
              realTimeAvailability: bikeFormFleetStatus === 'limited' ? 'low' : bikeFormFleetStatus,
              totalFleetSize: Math.max(cleanPackages.length * 3, 4),
              activeFleetCount: bikeFormFleetStatus === 'sold_out' ? 0 : Math.max(cleanPackages.length * 2, 3),
              maintenanceCount: 0,
              maintenanceStatus: 'operational',
              serviceOptions: { selfCollect: true, deliveredToRenter: true },
              durationModels: { allowDays: true, allowHours: true },
              depositConfig: { required: true, depositAmountRm: cleanPackages[0]?.depositRm ?? 100, lockInFeeRm: 20 },
            },
          },
          tier: 'monthly_pro',
          billingCadence: 'monthly',
          tierExpiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
          isSponsored: false,
          profileHealthScore: 100,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        await firebaseService.saveVendorListing(syncedVendorListing);
      }

      setVendorListingsState(firebaseService.getVendorListings());
      setMotorbikePartners(firebaseService.getMotorbikePartners());
      addActivity(
        `${selectedBikePartnerForEdit ? 'Updated' : 'Added'} motorbike rental "${partnerToSave.businessName}" in Verified Motorbike Rentals`
      );
      setShowBikePartnerModal(false);
      setSelectedBikePartnerForEdit(null);
    } catch (err) {
      console.error('Error saving motorbike rental partner:', err);
    } finally {
      setIsSavingBikePartner(false);
    }
  };

  const handleDeleteBikePartner = async (id: string, name: string) => {
    if (
      !window.confirm(
        `Are you sure you want to remove "${name}" from Cameron Highlands Verified Motorbike & Scooter Rentals?`
      )
    ) {
      return;
    }
    try {
      const remaining = await firebaseService.deleteMotorbikePartner(id);
      if (id.startsWith('moto-admin-')) {
        await firebaseService.deleteVendorListing(id);
      }
      setMotorbikePartners(remaining);
      setVendorListingsState(firebaseService.getVendorListings());
      addActivity(`Removed motorbike rental "${name}" from Verified Motorbike Rentals`);
    } catch (err) {
      console.error('Error deleting motorbike partner:', err);
    }
  };

  const handleClearAllBikePartners = async () => {
    if (
      !window.confirm(
        'Remove all entries from Cameron Highlands Verified Motorbike & Scooter Rentals to start fresh at 0 Listed?'
      )
    ) {
      return;
    }
    try {
      await firebaseService.clearAllMotorbikePartners();
      setMotorbikePartners([]);
      addActivity('Cleared Verified Motorbike & Scooter Rentals directory (0 Listed — Fresh Start)');
    } catch (err) {
      console.error('Error clearing motorbike rentals:', err);
    }
  };

  const filteredMotorbikePartners = motorbikePartners.filter((partner) => {
    if (!adminBikeSearchQuery.trim()) return true;
    const q = adminBikeSearchQuery.toLowerCase();
    return (
      (partner.businessName || '').toLowerCase().includes(q) ||
      (partner.township || '').toLowerCase().includes(q) ||
      (partner.contactPhone || '').toLowerCase().includes(q) ||
      (partner.whatsappNumber || '').toLowerCase().includes(q) ||
      (partner.ownerEmail || '').toLowerCase().includes(q) ||
      (partner.packages || []).some(
        (pkg) =>
          (pkg.name || '').toLowerCase().includes(q) || (pkg.cc || '').toLowerCase().includes(q)
      )
    );
  });

  const handleSaveSelectedAdminVendor = async (vendorToSave: VendorListing) => {
    setIsSavingAdminVendor(true);
    try {
      const updated = pruneVendorForSector({
        ...vendorToSave,
        updatedAt: new Date().toISOString(),
      });
      await firebaseService.saveVendorListing(updated);
      const newListings = firebaseService.getVendorListings();
      setVendorListingsState(newListings);
      setMotorbikePartners(firebaseService.getMotorbikePartners());
      setAccommodationListings(firebaseService.getAccommodationListings());
      setSelectedVendorForAdmin(newListings.find(v => v.id === vendorToSave.id) || updated);
      addActivity(`Admin updated vendor details & adjustments for "${updated.businessName}"`);
    } catch (err: any) {
      console.error('Error saving admin vendor adjustments:', err);
    } finally {
      setIsSavingAdminVendor(false);
    }
  };

  useEffect(() => {
    const handleListingsUpdate = (e: any) => {
      const newListings = e?.detail || firebaseService.getVendorListings();
      setVendorListingsState(newListings);
    };
    window.addEventListener('vendor-listings-updated', handleListingsUpdate as EventListener);
    return () => {
      window.removeEventListener('vendor-listings-updated', handleListingsUpdate as EventListener);
    };
  }, []);

  const handleApproveVendor = async (listing: VendorListing) => {
    const updated: VendorListing = {
      ...listing,
      verificationStatus: 'verified',
      isBookingEnabled: true,
      profileHealthScore: 100,
      updatedAt: new Date().toISOString(),
    };
    await firebaseService.saveVendorListing(updated);
    setVendorListingsState(firebaseService.getVendorListings());
    addActivity(`Approved SSM verification & activated booking for "${listing.businessName}"`);
  };

  const handleRejectVendor = async (listing: VendorListing) => {
    const updated: VendorListing = {
      ...listing,
      verificationStatus: 'rejected',
      isBookingEnabled: false,
      updatedAt: new Date().toISOString(),
    };
    await firebaseService.saveVendorListing(updated);
    setVendorListingsState(firebaseService.getVendorListings());
    addActivity(`Rejected SSM verification for "${listing.businessName}"`);
  };

  const handleToggleBookingActivation = async (listing: VendorListing) => {
    const currentStatus = listing.isBookingEnabled ?? (listing.verificationStatus === 'verified');
    const newStatus = !currentStatus;
    const updated: VendorListing = {
      ...listing,
      isBookingEnabled: newStatus,
      verificationStatus: newStatus ? 'verified' : listing.verificationStatus,
      updatedAt: new Date().toISOString(),
    };
    await firebaseService.saveVendorListing(updated);
    setVendorListingsState(firebaseService.getVendorListings());
    addActivity(`Toggled Booking Activation for "${listing.businessName}" to ${newStatus ? 'ENABLED' : 'DISABLED'}`);
  };

  const handleDeleteVendor = async (listingId: string, businessName: string) => {
    await firebaseService.deleteVendorListing(listingId);
    setVendorListingsState(firebaseService.getVendorListings());
    addActivity(`Deleted vendor listing "${businessName}"`);
  };

  const [showAddPlaceModal, setShowAddPlaceModal] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [showAddEventModal, setShowAddEventModal] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showFarmTicketModal, setShowFarmTicketModal] = useState(false);
  const [showFarmMatrixModal, setShowFarmMatrixModal] = useState(false);
  const [showParkingManagerModal, setShowParkingManagerModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportDataJson, setExportDataJson] = useState('');

  // Real-Time WebSocket Multi-Channel Broadcast Center State
  const [broadcastState, setBroadcastState] = useState<{
    isLoading: string | null;
    statusMessage: string | null;
    statusType: 'success' | 'error' | null;
    recentLog: Array<{ id: string; event: string; title: string; time: string; delivered: number }>;
  }>({
    isLoading: null,
    statusMessage: null,
    statusType: null,
    recentLog: [],
  });

  const [showCustomBroadcastModal, setShowCustomBroadcastModal] = useState(false);
  const [customEventTitle, setCustomEventTitle] = useState('');
  const [customEventMessage, setCustomEventMessage] = useState('');
  const [customEventPriority, setCustomEventPriority] = useState<'critical' | 'high' | 'normal' | 'low'>('high');

  const handleTriggerBroadcast = async (
    btnKey: string,
    event: string,
    priority: 'critical' | 'high' | 'normal' | 'low',
    payload: Record<string, any>
  ) => {
    try {
      setBroadcastState((prev) => ({
        ...prev,
        isLoading: btnKey,
        statusType: null,
        statusMessage: 'Transmitting alert across Firebase Firestore & Gateway...'
      }));

      const broadcastId = 'bc-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 6);
      const timestamp = new Date().toISOString();

      // 1. Write to Firestore broadcast_notifications collection so all listening clients trigger in real-time
      try {
        await setDoc(doc(db, 'broadcast_notifications', broadcastId), {
          event,
          priority,
          payload,
          createdAt: timestamp,
          timestamp
        });
      } catch (e) {
        console.warn('[Firestore Broadcast Write Notice]', e);
      }

      // 2. Safely call API endpoint ensuring valid JSON handling
      let deliveredCount = 1;
      try {
        const headers = await getFirebaseAuthHeaders();
        const res = await fetch('/api/notifications/broadcast', {
          method: 'POST',
          headers,
          body: JSON.stringify({ event, priority, payload }),
        });
        if (res.ok) {
          const contentType = res.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const data = await res.json();
            deliveredCount = data.deliveredClients ?? 1;
          }
        }
      } catch (err) {
        console.warn('[API Broadcast Notice]', err);
      }

      // Dispatch local event so the current admin user immediately sees & hears the alert overlay
      const broadcastObj = {
        id: broadcastId,
        event,
        priority,
        payload,
        timestamp,
      };
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('camgo-broadcast-event', { detail: broadcastObj }));
      }

      setBroadcastState((prev) => ({
        ...prev,
        isLoading: null,
        statusType: 'success',
        statusMessage: `✅ Successfully broadcasted ${event.replace('_', ' ').toUpperCase()} to live clients via Firebase Firestore!`,
        recentLog: [
          {
            id: 'log-' + Date.now(),
            event,
            title: payload.title || payload.message || event,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            delivered: deliveredCount,
          },
          ...prev.recentLog.slice(0, 4),
        ],
      }));

      addActivity(`Broadcasted ${event.toUpperCase()}: "${payload.title || payload.message}"`);

      setTimeout(() => {
        setBroadcastState((prev) => ({ ...prev, statusMessage: null, statusType: null }));
      }, 5000);
    } catch (err: any) {
      console.error('[BROADCAST ERROR]', err);
      setBroadcastState((prev) => ({
        ...prev,
        isLoading: null,
        statusType: 'error',
        statusMessage: `Broadcast failed: ${err?.message || 'Unknown error'}`,
      }));
    }
  };

  // Community Hazards & Incident Broadcast Moderation State (Direct live posts; admin can remove/delete fake or inappropriate reports)
  const [communityHazards, setCommunityHazards] = useState<CamgoHazard[]>(() =>
    camgoHazardsService.getCachedActiveHazards()
  );
  const [hazardStatusFilter, setHazardStatusFilter] = useState<'all' | 'active' | 'cleared'>('all');
  const [hazardTypeFilter, setHazardTypeFilter] = useState<string>('all');
  const [hazardSearchQuery, setHazardSearchQuery] = useState('');
  const [moderationLoadingId, setModerationLoadingId] = useState<string | null>(null);
  const [selectedHazardModal, setSelectedHazardModal] = useState<CamgoHazard | null>(null);
  const [isRefreshingWebAlerts, setIsRefreshingWebAlerts] = useState(false);
  const [webAlertToast, setWebAlertToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Live Ticker Alerts Manager (camgo_hazards + hazard_alerts + traffic_alerts)
  const [tickerHazardAlerts, setTickerHazardAlerts] = useState<HazardAlert[]>(() =>
    firebaseService.getHazardAlerts()
  );
  const [tickerTrafficAlerts, setTickerTrafficAlerts] = useState<TrafficAlert[]>(() =>
    firebaseService.getTrafficAlerts()
  );
  const [tickerSourceFilter, setTickerSourceFilter] = useState<
    'all' | 'camgo_hazards' | 'hazard_alerts' | 'traffic_alerts'
  >('all');
  const [tickerSearchQuery, setTickerSearchQuery] = useState('');
  const [tickerToast, setTickerToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [editingTickerAlert, setEditingTickerAlert] = useState<{
    id: string;
    sourceCollection: 'camgo_hazards' | 'hazard_alerts' | 'traffic_alerts';
    isNew?: boolean;
    text: string;
    textBm: string;
    details: string;
    corridorTag: 'FT59' | 'FT185' | 'FT102' | 'General';
    severity: 'low' | 'moderate' | 'high' | 'critical';
    status: string;
    corridorStatus: CorridorLaneState;
    isContinuous?: boolean;
    rawRef?: any;
  } | null>(null);
  const [pendingDeleteTickerAlert, setPendingDeleteTickerAlert] = useState<{
    id: string;
    sourceCollection: 'camgo_hazards' | 'hazard_alerts' | 'traffic_alerts';
    title: string;
  } | null>(null);
  const [isSavingTickerEdit, setIsSavingTickerEdit] = useState(false);

  useEffect(() => {
    const unsub = camgoHazardsService.subscribeAllHazards((list) => {
      setCommunityHazards(list);
    });
    const syncSharedAlerts = () => {
      setTickerHazardAlerts(firebaseService.getHazardAlerts());
      setTickerTrafficAlerts(firebaseService.getTrafficAlerts());
    };
    syncSharedAlerts();

    const handleHazardUpdate = () => setTickerHazardAlerts(firebaseService.getHazardAlerts());
    const handleTrafficUpdate = () => setTickerTrafficAlerts(firebaseService.getTrafficAlerts());
    const unsubFirebase = firebaseService.subscribeUser(syncSharedAlerts);

    window.addEventListener('hazard-alerts-updated', handleHazardUpdate);
    window.addEventListener('traffic-alerts-updated', handleTrafficUpdate);

    return () => {
      unsub();
      unsubFirebase();
      window.removeEventListener('hazard-alerts-updated', handleHazardUpdate);
      window.removeEventListener('traffic-alerts-updated', handleTrafficUpdate);
    };
  }, []);

  const inferTickerCorridorTag = (raw: any): 'FT59' | 'FT185' | 'FT102' | 'General' => {
    const blob = `${raw?.corridor || ''} ${raw?.corridorDetail || ''} ${raw?.route || ''} ${raw?.roadRoute || ''} ${raw?.location || ''} ${raw?.title || ''}`.toUpperCase();
    if (blob.includes('FT59') || blob.includes('TAPAH')) return 'FT59';
    if (blob.includes('FT185') || blob.includes('SIMPANG PULAI') || blob.includes('LOJING')) return 'FT185';
    if (blob.includes('FT102') || blob.includes('SUNGAI KOYAN') || blob.includes('KOYAN')) return 'FT102';
    return 'General';
  };

  const unifiedTickerRows = React.useMemo(() => {
    const rows: Array<{
      uid: string;
      id: string;
      sourceCollection: 'camgo_hazards' | 'hazard_alerts' | 'traffic_alerts';
      text: string;
      textBm: string;
      details: string;
      corridorTag: 'FT59' | 'FT185' | 'FT102' | 'General';
      severity: 'low' | 'moderate' | 'high' | 'critical';
      status: string;
      corridorStatus: CorridorLaneState;
      isContinuous: boolean;
      isExpired24h: boolean;
      updatedAt: string;
      rawRef: any;
    }> = [];

    communityHazards.forEach((h) => {
      rows.push({
        uid: `camgo_hazards:${h.id}`,
        id: h.id,
        sourceCollection: 'camgo_hazards',
        text: h.titleEn || h.title || 'Road Alert',
        textBm: h.titleBm || h.titleMs || h.title || '',
        details: h.description || h.summaryEn || '',
        corridorTag: inferTickerCorridorTag(h),
        severity:
          h.severity === 'critical'
            ? 'critical'
            : h.severity === 'high'
            ? 'high'
            : h.severity === 'low' || h.severity === 'advisory'
            ? 'low'
            : 'moderate',
        status: h.status || 'active',
        corridorStatus: (h.corridorStatus || h.laneState || (h.status === 'cleared' ? 'cleared' : 'caution')) as CorridorLaneState,
        isContinuous: isContinuousHazardAlert(h),
        isExpired24h: h.status === 'active' && isHazardAlertExpired24h(h),
        updatedAt: h.updatedAt || h.reportedAt || h.timestamp || '',
        rawRef: h,
      });
    });

    tickerHazardAlerts.forEach((h) => {
      rows.push({
        uid: `hazard_alerts:${h.id}`,
        id: h.id,
        sourceCollection: 'hazard_alerts',
        text: h.title || 'Authority Alert',
        textBm: h.titleBm || h.title || '',
        details: h.description || '',
        corridorTag: inferTickerCorridorTag(h),
        severity:
          h.severity === 'critical'
            ? 'critical'
            : h.severity === 'high'
            ? 'high'
            : h.severity === 'low'
            ? 'low'
            : 'moderate',
        status: h.status || 'active',
        corridorStatus: (h.corridorStatus || h.laneState || 'caution') as CorridorLaneState,
        isContinuous: isContinuousHazardAlert(h),
        isExpired24h: h.status !== 'cleared' && isHazardAlertExpired24h(h),
        updatedAt: h.lastVerified || h.timestamp || h.reportedAt || '',
        rawRef: h,
      });
    });

    tickerTrafficAlerts.forEach((t) => {
      const mappedSeverity: 'low' | 'moderate' | 'high' | 'critical' =
        t.status === 'closed'
          ? 'critical'
          : t.status === 'heavy' || t.status === 'congested'
          ? 'high'
          : t.status === 'moderate'
          ? 'moderate'
          : 'low';
      rows.push({
        uid: `traffic_alerts:${t.id}`,
        id: t.id,
        sourceCollection: 'traffic_alerts',
        text: t.message || t.description || t.location || t.roadName || 'Traffic Update',
        textBm: t.messageBm || t.statusBm || t.message || '',
        details: t.advisory || t.alternativeRoute || t.location || '',
        corridorTag: inferTickerCorridorTag(t),
        severity: mappedSeverity,
        status: t.status || 'smooth',
        corridorStatus:
          t.status === 'closed'
            ? 'closed'
            : t.status === 'smooth'
            ? 'cleared'
            : 'caution',
        isContinuous: false,
        isExpired24h: false,
        updatedAt: t.updatedAt || t.reportedTime || '',
        rawRef: t,
      });
    });

    return rows
      .filter((r) => tickerSourceFilter === 'all' || r.sourceCollection === tickerSourceFilter)
      .filter((r) => {
        if (!tickerSearchQuery.trim()) return true;
        const q = tickerSearchQuery.toLowerCase();
        return (
          r.text.toLowerCase().includes(q) ||
          r.textBm.toLowerCase().includes(q) ||
          r.details.toLowerCase().includes(q) ||
          r.corridorTag.toLowerCase().includes(q) ||
          r.sourceCollection.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
  }, [communityHazards, tickerHazardAlerts, tickerTrafficAlerts, tickerSourceFilter, tickerSearchQuery]);

  const handleSaveTickerAlertEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTickerAlert || !editingTickerAlert.text.trim()) return;
    setIsSavingTickerEdit(true);
    try {
      const {
        id,
        sourceCollection,
        isNew,
        text,
        textBm,
        details,
        corridorTag,
        severity,
        status,
        corridorStatus,
        isContinuous,
        rawRef,
      } = editingTickerAlert;
      const cleanText = text.trim();
      const cleanBm = textBm.trim() || cleanText;
      const cleanDetails = details.trim() || cleanText;
      const corridorValue = corridorTag === 'General' ? 'LOCAL' : corridorTag;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const continuousFlag = Boolean(isContinuous);

      if (sourceCollection === 'camgo_hazards') {
        const nextStatus: 'active' | 'cleared' | 'pending' =
          status === 'cleared' ? 'cleared' : 'active';
        if (isNew) {
          const newDoc: CamgoHazard = {
            id,
            corridor: corridorValue,
            locationLabel: corridorTag === 'General' ? 'Cameron Highlands' : `${corridorTag} Corridor`,
            location: corridorTag === 'General' ? 'Cameron Highlands' : `${corridorTag} Corridor`,
            landmark: corridorTag === 'General' ? 'Cameron Highlands' : `${corridorTag} Corridor`,
            type: corridorStatus === 'closed' ? 'road_closure' : 'weather',
            corridorStatus,
            laneState: corridorStatus,
            severity,
            title: cleanText,
            titleEn: cleanText,
            titleBm: cleanBm,
            titleMs: cleanBm,
            description: cleanDetails,
            descriptionBm: cleanDetails,
            summary: cleanDetails,
            summaryEn: cleanDetails,
            summaryBm: cleanDetails,
            summaryMs: cleanDetails,
            lat: corridorTag === 'FT59' ? 4.355 : corridorTag === 'FT185' ? 4.5608 : corridorTag === 'FT102' ? 4.395 : 4.4718,
            lng: corridorTag === 'FT59' ? 101.334 : corridorTag === 'FT185' ? 101.3412 : corridorTag === 'FT102' ? 101.448 : 101.3755,
            source: 'CamGo Admin',
            sourceName: 'CamGo Admin',
            verified: true,
            verifiedBy: 'admin',
            status: nextStatus,
            active: nextStatus === 'active',
            stillThereVotes: 0,
            clearedVotes: 0,
            createdAt: nowIso,
            reportedAt: nowIso,
            timestamp: nowIso,
            updatedAt: nowIso,
            isContinuous: continuousFlag,
            isPersistent: continuousFlag,
            expiresAt: continuousFlag ? 'never' : nowMs + HAZARD_AUTO_EXPIRY_MS,
          };
          await camgoHazardsService.upsertActiveHazard(newDoc);
        } else {
          await camgoHazardsService.updateHazardAlert(
            id,
            {
              title: cleanText,
              titleEn: cleanText,
              titleBm: cleanBm,
              titleMs: cleanBm,
              description: cleanDetails,
              summary: cleanDetails,
              summaryEn: cleanDetails,
              corridor: corridorValue,
              locationLabel:
                corridorTag === 'General'
                  ? rawRef?.locationLabel || 'Cameron Highlands'
                  : `${corridorTag} Corridor`,
              severity,
              status: nextStatus,
              corridorStatus,
              laneState: corridorStatus,
              isContinuous: continuousFlag,
              isPersistent: continuousFlag,
            },
            rawRef
          );
        }
      } else if (sourceCollection === 'hazard_alerts') {
        const createdIso = rawRef?.createdAt || rawRef?.reportedAt || rawRef?.timestamp || nowIso;
        const baseMs = Date.parse(createdIso);
        const updatedAlert: HazardAlert = {
          ...(rawRef || {}),
          id,
          title: cleanText,
          titleBm: cleanBm,
          description: cleanDetails,
          severity,
          status: status === 'cleared' ? 'cleared' : 'active',
          corridorStatus,
          laneState: corridorStatus,
          roadRoute: corridorTag,
          location: rawRef?.location || (corridorTag === 'General' ? 'Cameron Highlands' : corridorTag),
          source: rawRef?.source || 'CamGo Admin',
          createdAt: createdIso,
          timestamp: rawRef?.timestamp || createdIso,
          lastVerified: nowIso,
          isContinuous: continuousFlag,
          isPersistent: continuousFlag,
          expiresAt: continuousFlag
            ? 'never'
            : Number.isFinite(baseMs)
            ? baseMs + HAZARD_AUTO_EXPIRY_MS
            : nowMs + HAZARD_AUTO_EXPIRY_MS,
        };
        const updatedList = await firebaseService.saveHazardAlert(updatedAlert);
        setTickerHazardAlerts(updatedList);
      } else {
        const trafficStatus: TrafficAlert['status'] =
          status === 'smooth' ||
          status === 'moderate' ||
          status === 'heavy' ||
          status === 'closed' ||
          status === 'congested'
            ? status
            : severity === 'critical'
            ? 'closed'
            : severity === 'high'
            ? 'heavy'
            : severity === 'moderate'
            ? 'moderate'
            : 'smooth';
        const updatedTraffic: TrafficAlert = {
          ...(rawRef || {}),
          id,
          route: corridorTag,
          location: rawRef?.location || (corridorTag === 'General' ? 'Cameron Highlands' : `${corridorTag} Corridor`),
          message: cleanText,
          messageBm: cleanBm,
          description: cleanDetails,
          advisory: cleanDetails,
          status: trafficStatus,
          updatedAt: nowIso,
        };
        const updatedList = await firebaseService.saveTrafficAlert(updatedTraffic);
        setTickerTrafficAlerts(updatedList);
      }

      setTickerToast({
        type: 'success',
        message: isNew
          ? `Published new live ticker alert "${cleanText}".`
          : `Updated ticker alert "${cleanText}" (${corridorTag}).`,
      });
      addActivity(`${isNew ? 'Created' : 'Edited'} live ticker alert "${cleanText}" [${corridorTag}]`);
      setEditingTickerAlert(null);
      window.setTimeout(() => setTickerToast(null), 5000);
    } catch (err: any) {
      setTickerToast({
        type: 'error',
        message: err?.message || 'Failed to save ticker alert changes.',
      });
    } finally {
      setIsSavingTickerEdit(false);
    }
  };

  const handleConfirmDeleteTickerAlert = async () => {
    if (!pendingDeleteTickerAlert) return;
    const { id, sourceCollection, title } = pendingDeleteTickerAlert;
    setModerationLoadingId(id);
    try {
      if (sourceCollection === 'camgo_hazards') {
        await camgoHazardsService.deleteHazard(id);
        setCommunityHazards((prev) => prev.filter((h) => h.id !== id));
      } else if (sourceCollection === 'hazard_alerts') {
        const nextList = await firebaseService.deleteHazardAlert(id);
        setTickerHazardAlerts(nextList);
      } else {
        const nextList = await firebaseService.deleteTrafficAlert(id);
        setTickerTrafficAlerts(nextList);
      }
      setTickerToast({
        type: 'success',
        message: `Removed ticker alert "${title}".`,
      });
      addActivity(`Deleted live ticker alert "${title}" (${sourceCollection})`);
      setPendingDeleteTickerAlert(null);
      window.setTimeout(() => setTickerToast(null), 5000);
    } catch (err: any) {
      setTickerToast({
        type: 'error',
        message: err?.message || 'Failed to delete ticker alert.',
      });
    } finally {
      setModerationLoadingId(null);
    }
  };

  const handleRefreshWebAlerts = async () => {
    setIsRefreshingWebAlerts(true);
    setWebAlertToast(null);
    try {
      const res = await fetchLiveWebHazards({ force: true });
      if (res.hazards.length > 0) {
        setCommunityHazards((prev) => {
          const byId = new Map<string, CamgoHazard>(prev.map((h) => [h.id, h]));
          res.hazards.forEach((h) => byId.set(h.id, h));
          return Array.from(byId.values()).sort(
            (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
          );
        });
      }
      const viaLabel =
        res.sourceUsed === 'google_news_rss_fallback'
          ? 'Google News MY RSS fallback'
          : res.sourceUsed === 'firestore_cache' || res.sourceUsed === 'cooldown_cache'
          ? 'Firestore Cache'
          : 'Gemini Search Grounding';
      setWebAlertToast({
        type: 'success',
        message: `Synced ${res.syncedCount} live web hazard alert${res.syncedCount === 1 ? '' : 's'} to camgo_hazards via ${viaLabel}.`,
      });
      addActivity(`Refreshed ${res.syncedCount} live web hazard alerts via ${viaLabel}`);
    } catch (err: any) {
      setWebAlertToast({
        type: 'error',
        message: err?.message || 'Failed to refresh live web hazard alerts.',
      });
    } finally {
      setIsRefreshingWebAlerts(false);
      window.setTimeout(() => setWebAlertToast(null), 6000);
    }
  };

  const handleRemoveHazardBroadcast = async (hazard: CamgoHazard) => {
    setModerationLoadingId(hazard.id);
    try {
      await camgoHazardsService.updateHazardStatus(hazard.id, 'cleared');
      setCommunityHazards((prev) =>
        prev.map((h) => (h.id === hazard.id ? { ...h, status: 'cleared' } : h))
      );
      addActivity(`Removed incident broadcast "${hazard.title}" from live map & ticker`);
    } catch (err) {
      console.error('Failed to clear hazard broadcast:', err);
    } finally {
      setModerationLoadingId(null);
    }
  };

  const handleDeleteHazardRecord = async (hazardId: string, title: string) => {
    if (!window.confirm(`Permanently delete fake/inappropriate incident post "${title}"?`)) return;
    setModerationLoadingId(hazardId);
    try {
      await camgoHazardsService.deleteHazard(hazardId);
      setCommunityHazards((prev) => prev.filter((h) => h.id !== hazardId));
      if (selectedHazardModal?.id === hazardId) setSelectedHazardModal(null);
      addActivity(`Deleted inappropriate/fake incident post "${title}"`);
    } catch (err) {
      console.error('Failed to delete hazard record:', err);
    } finally {
      setModerationLoadingId(null);
    }
  };

  const filteredHazards = communityHazards.filter((h) => {
    if (hazardStatusFilter !== 'all' && h.status !== hazardStatusFilter) return false;
    if (hazardTypeFilter !== 'all' && h.type !== hazardTypeFilter) return false;
    if (hazardSearchQuery.trim()) {
      const q = hazardSearchQuery.toLowerCase();
      const matchTitle = (h.title || '').toLowerCase().includes(q) || (h.titleBm || '').toLowerCase().includes(q);
      const matchDesc = (h.description || '').toLowerCase().includes(q) || (h.descriptionBm || '').toLowerCase().includes(q);
      const matchLoc = (h.location || '').toLowerCase().includes(q);
      const matchSrc = (h.source || '').toLowerCase().includes(q) || (h.author || '').toLowerCase().includes(q);
      if (!matchTitle && !matchDesc && !matchLoc && !matchSrc) return false;
    }
    return true;
  });

  const activeHazardsCount = communityHazards.filter((h) => h.status === 'active').length;
  const clearedHazardsCount = communityHazards.filter((h) => h.status === 'cleared').length;

  const [placeName, setPlaceName] = useState('');
  const [placeNameBm, setPlaceNameBm] = useState('');
  const [placeCategory, setPlaceCategory] = useState<MainCategory>('food');
  const [placeSubCategory, setPlaceSubCategory] = useState<SubCategory>('dining');
  const [placeTownship, setPlaceTownship] = useState<Township>('Brinchang');
  const [placeDescription, setPlaceDescription] = useState('');
  const [placeDescriptionBm, setPlaceDescriptionBm] = useState('');
  const [placeLocation, setPlaceLocation] = useState('');
  const [placeContact, setPlaceContact] = useState('');
  const [timeFrom, setTimeFrom] = useState('08:33');
  const [timeTo, setTimeTo] = useState('22:30');
  const [isOpenNow, setIsOpenNow] = useState(true);
  const [isOpen24Hours, setIsOpen24Hours] = useState(false);
  const [isPlaceClosed, setIsPlaceClosed] = useState(false);
  const [placeIncludeInPlanner, setPlaceIncludeInPlanner] = useState(false);

  // Operational Badges & Live Status Controls
  const [placeRealTimeStatus, setPlaceRealTimeStatus] = useState<VendorRealTimeStatus>('open');
  const [placeDiyHarvestStatus, setPlaceDiyHarvestStatus] = useState<DiyHarvestStatus | 'none'>('none');
  const [placeParkingStatus, setPlaceParkingStatus] = useState<ParkingStatus>('not_applicable');
  const [placeTotalBays, setPlaceTotalBays] = useState<number | ''>('');
  const [placeAvailableBays, setPlaceAvailableBays] = useState<number | ''>('');
  const [placeRoomAvailabilityStatus, setPlaceRoomAvailabilityStatus] = useState<RoomAvailabilityStatus | 'none'>('none');

  const DAYS_OF_WEEK: DayOfWeek[] = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  const DEFAULT_WEEKLY_SCHEDULE: DaySchedule[] = [
    { day: 'Monday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Tuesday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Wednesday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Thursday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Friday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Saturday', isOpen: true, from: '08:33', to: '22:30' },
    { day: 'Sunday', isOpen: true, from: '08:33', to: '22:30' },
  ];

  const [weeklySchedule, setWeeklySchedule] = useState<DaySchedule[]>(DEFAULT_WEEKLY_SCHEDULE);
  const [copySuccessDay, setCopySuccessDay] = useState<string | null>(null);

  const handleDayToggle = (day: DayOfWeek) => {
    setWeeklySchedule((prev) =>
      prev.map((item) =>
        item.day === day ? { ...item, isOpen: !item.isOpen } : item
      )
    );
  };

  const handleDayTimeChange = (day: DayOfWeek, field: 'from' | 'to', value: string) => {
    setWeeklySchedule((prev) =>
      prev.map((item) =>
        item.day === day ? { ...item, [field]: value } : item
      )
    );
  };

  const handleCopyDayToAll = (sourceDay: DayOfWeek) => {
    const source = weeklySchedule.find((item) => item.day === sourceDay);
    if (!source) return;
    setWeeklySchedule((prev) =>
      prev.map((item) => ({
        ...item,
        isOpen: source.isOpen,
        from: source.from,
        to: source.to,
      }))
    );
    setCopySuccessDay(sourceDay);
    setTimeout(() => setCopySuccessDay(null), 2500);
  };

  const handlePresetWeekdays = () => {
    setWeeklySchedule((prev) =>
      prev.map((item) => {
        const isWeekend = item.day === 'Saturday' || item.day === 'Sunday';
        return {
          ...item,
          isOpen: !isWeekend,
        };
      })
    );
  };

  const handlePresetAllOpen = () => {
    setWeeklySchedule((prev) =>
      prev.map((item) => ({ ...item, isOpen: true }))
    );
  };

  const handlePresetAll24Hours = () => {
    setWeeklySchedule((prev) =>
      prev.map((item) => ({ ...item, isOpen: true, from: '00:00', to: '23:59' }))
    );
  };

  const [placeLat, setPlaceLat] = useState('4.4932');
  const [placeLng, setPlaceLng] = useState('101.3888');
  const [placeElevation, setPlaceElevation] = useState('1,540 m');
  const [placePriceRange, setPlacePriceRange] = useState('');
  const [placeIsFree, setPlaceIsFree] = useState(false);
  const [placeWhatsappNumber, setPlaceWhatsappNumber] = useState('');
  const [placeGoogleMapsUrl, setPlaceGoogleMapsUrl] = useState('');
  const [placeWazeUrl, setPlaceWazeUrl] = useState('');
  const [placeRecommendedAlternative, setPlaceRecommendedAlternative] = useState('');
  const [placeTags, setPlaceTags] = useState('Highlands, Must Visit');
  const [placeImageUrl, setPlaceImageUrl] = useState(FALLBACK_IMAGE);
  
  const [hasCheckTimes, setHasCheckTimes] = useState(false);
  const [placeCheckIn, setPlaceCheckIn] = useState('14:00');
  const [placeCheckOut, setPlaceCheckOut] = useState('12:00');

  const subCategoryOptions: Record<MainCategory, { key: SubCategory; label: string }[]> = {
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
      { key: 'camping_glamping', label: 'Camping & Glamping' },
      { key: 'jungle_lodge', label: 'Jungle Lodge' },
    ],
    transport: [
      { key: 'fuel_ev_charging', label: 'Fuel & EV Charging' },
      { key: 'taxi_ehailing', label: 'Taxi & E-Hailing' },
      { key: 'auto_repair_roadside', label: 'Auto Repair & Roadside' },
      { key: 'motor_shop_repair', label: 'Motor Shop & Motor Repair' },
      { key: 'tyre_shop', label: 'Tyre Shop' },
      { key: 'car_battery_shop', label: 'Car Battery Shop' },
      { key: 'car_bike_rentals', label: 'Car & Bike Rentals' },
    ],
    local_services: [
      { key: 'clinic_hospital', label: 'Clinic / Hospital' },
      { key: 'health_wellness', label: 'Health & Wellness' },
      { key: 'banking_financial', label: 'Banking & Financial' },
      { key: 'logistics_freight', label: 'Logistics & Freight' },
      { key: 'property_real_estate', label: 'Property & Real Estate' },
      { key: 'event_business_support', label: 'Event & Business Support' },
      { key: 'public_toilets_restrooms', label: 'Public Toilets & Restrooms' },
      { key: 'parking', label: 'Parking' },
    ],
    shopping: [
      { key: 'fresh_markets_produce', label: 'Fresh Markets & Produce' },
      { key: 'souvenirs_handicrafts', label: 'Souvenirs & Handicrafts' },
      { key: 'convenience_groceries', label: 'Convenience & Groceries' },
      { key: 'retail_apparel', label: 'Retail & Apparel' },
      { key: 'hardware_store', label: 'Hardware Store' },
      { key: 'lighting_store', label: 'Lighting Store' },
      { key: 'furniture', label: 'Furniture' },
      { key: 'telecommunication', label: 'Telecommunication' },
      { key: 'gadgets', label: 'Gadgets' },
    ],
    services_utilities: [
      { key: 'plumbing_electrical', label: 'Plumbing & Electrical' },
      { key: 'locksmith_access', label: 'Locksmith & Access Services' },
      { key: 'carpentry_construction', label: 'Carpentry & Construction' },
      { key: 'pest_control', label: 'Pest Control & Fumigation' },
      { key: 'laundry_dry_cleaning', label: 'Laundry & Dry Cleaning' },
      { key: 'housekeeping_maid', label: 'Housekeeping & Maid Services' },
      { key: 'cooking_gas_delivery', label: 'Cooking Gas Delivery' },
      { key: 'shoe_repair_cobbler', label: 'Shoe Repair / Cobbler' },
      { key: 'tailor', label: 'Tailor' },
      { key: 'caretaker_babysitter', label: 'Caretaker / Babysitter' },
      { key: 'photography_studio', label: 'Photography Studio' },
    ],
    masjid_surau: [
      { key: 'masjid_surau', label: 'Masjid & Surau' },
      { key: 'jumaat_masjid', label: 'Masjid (Jumaat)' },
      { key: 'other_surau', label: 'Surau' },
    ],
    place_of_worship: [
      { key: 'buddhist_taoist_temple', label: 'Buddhist & Taoist Temple' },
      { key: 'hindu_temple', label: 'Hindu Temple' },
      { key: 'christian_church', label: 'Church & Chapel' },
      { key: 'sikh_gurdwara', label: 'Gurdwara Sahib' },
      { key: 'other_place_of_worship', label: 'Other Place of Worship' },
      { key: 'places_of_worship', label: 'Places of Worship (General)' },
    ],
    attraction: [
      { key: 'attractions_sightseeing', label: 'Attractions & Sightseeing' },
      { key: 'agrotourism_farms', label: 'Agrotourism & Farms' },
      { key: 'outdoor_adventure', label: 'Outdoor & Adventure' },
      { key: 'tour_agencies_guides', label: 'Tour Agencies & Guides' },
    ],
    business: [
      { key: 'fresh_markets_produce', label: 'Fresh Markets & Produce' },
      { key: 'souvenirs_handicrafts', label: 'Souvenirs & Handicrafts' },
      { key: 'convenience_groceries', label: 'Convenience & Groceries' },
      { key: 'retail_apparel', label: 'Retail & Apparel' },
      { key: 'hardware_store', label: 'Hardware Store' },
      { key: 'lighting_store', label: 'Lighting Store' },
      { key: 'furniture', label: 'Furniture' },
      { key: 'telecommunication', label: 'Telecommunication' },
      { key: 'gadgets', label: 'Gadgets' },
    ],
  };

  const handleCategoryChange = (newCat: MainCategory) => {
    setPlaceCategory(newCat);
    const availableSubs = subCategoryOptions[newCat];
    if (availableSubs && availableSubs.length > 0) {
      setPlaceSubCategory(availableSubs[0].key);
    }
  };

  // Gallery Form States
  const [galleryTitle, setGalleryTitle] = useState('');
  const [galleryTownship, setGalleryTownship] = useState<Township | 'All'>('Brinchang');
  const [galleryElevation, setGalleryElevation] = useState('1,560 m');
  const [galleryDesc, setGalleryDesc] = useState('');
  const [galleryCategory, setGalleryCategory] = useState('Plantation');
  const [galleryImageUrl, setGalleryImageUrl] = useState('');
  const [galleryLat, setGalleryLat] = useState('');
  const [galleryLng, setGalleryLng] = useState('');
  const [galleryEventDate, setGalleryEventDate] = useState('');
  const [galleryEventDateTo, setGalleryEventDateTo] = useState('');

  // Event Form States
  const [eventTitle, setEventTitle] = useState('');
  const [eventDateFrom, setEventDateFrom] = useState('');
  const [eventDateTo, setEventDateTo] = useState('');
  const [eventTown, setEventTown] = useState<Township>('Brinchang');
  const [eventLat, setEventLat] = useState('');
  const [eventLng, setEventLng] = useState('');
  const [eventDesc, setEventDesc] = useState('');

  // User Form States
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserType, setNewUserType] = useState<'local' | 'tourist'>('local');
  const [newUserRole, setNewUserRole] = useState<'user' | 'vendor'>('user');
  const [newVendorBizName, setNewVendorBizName] = useState('');
  const [newVendorSubCategory, setNewVendorSubCategory] = useState<SubCategory>('homestay');
  const [newVendorTownship, setNewVendorTownship] = useState<Township>('Tanah Rata');
  const [newVendorAddress, setNewVendorAddress] = useState('');
  const [newVendorDescription, setNewVendorDescription] = useState('');
  const [newUserFormError, setNewUserFormError] = useState<string | null>(null);
  const [isSavingNewUser, setIsSavingNewUser] = useState(false);

  // Editing IDs
  const [editingPlaceId, setEditingPlaceId] = useState<string | null>(null);
  const [editingGalleryId, setEditingGalleryId] = useState<string | null>(null);

  // Township Hubs Management States
  const [townshipHubs, setTownshipHubs] = useState<Record<string, TownshipHubInfo>>(() =>
    firebaseService.getTownshipHubs()
  );
  const [showTownshipModal, setShowTownshipModal] = useState(false);
  const [editingTownship, setEditingTownship] = useState<Township>('Tanah Rata');
  const [townDesc, setTownDesc] = useState('');
  const [townImageUrl, setTownImageUrl] = useState('');
  const [townClinics, setTownClinics] = useState('');
  const [townPolice, setTownPolice] = useState('');
  const [townToilet, setTownToilet] = useState('');
  const [townGas, setTownGas] = useState('');
  const [townPlacesInterest, setTownPlacesInterest] = useState('');
  
  // Prayer Times States (JAKIM PHG06 • Cameron Highlands Baseline)
  const [subuhTime, setSubuhTime] = useState('05:50');
  const [syurukTime, setSyurukTime] = useState('06:56');
  const [zohorTime, setZohorTime] = useState('13:02');
  const [asarTime, setAsarTime] = useState('16:23');
  const [maghribTime, setMaghribTime] = useState('19:03');
  const [isyakTime, setIsyakTime] = useState('20:11');
  const [isSyncingLivePrayers, setIsSyncingLivePrayers] = useState(false);

  const handleSyncLivePrayerTimes = async () => {
    setIsSyncingLivePrayers(true);
    try {
      const resp = await fetch('/api/prayer-times?refresh=true');
      if (resp.ok) {
        const data = await resp.json();
        if (data?.prayerTimes) {
          setSubuhTime(data.prayerTimes.subuh || '05:50');
          setSyurukTime(data.prayerTimes.syuruk || '06:56');
          setZohorTime(data.prayerTimes.zohor || '13:02');
          setAsarTime(data.prayerTimes.asar || '16:23');
          setMaghribTime(data.prayerTimes.maghrib || '19:03');
          setIsyakTime(data.prayerTimes.isyak || '20:11');
          addActivity(`Synced live JAKIM PHG06 prayer times (${data.source || 'JAKIM'})`);
        }
      }
    } catch (err) {
      console.warn('[AdminDashboard] Live prayer sync failed:', err);
    } finally {
      setIsSyncingLivePrayers(false);
    }
  };

  const [townError, setTownError] = useState<string | null>(null);
  const [townSaving, setTownSaving] = useState(false);

  // Mobile Glass Cards Manager States
  const [showHomeCardsModal, setShowHomeCardsModal] = useState(false);
  const [homeCards, setHomeCards] = useState<MobileHomeCard[]>(() => firebaseService.getHomeCards());
  const [editingCard, setEditingCard] = useState<MobileHomeCard | null>(null);
  const [isAddEditCardModalOpen, setIsAddEditCardModalOpen] = useState(false);
  const [cardFormTitle, setCardFormTitle] = useState('');
  const [cardFormSubtitle, setCardFormSubtitle] = useState('');
  const [cardFormType, setCardFormType] = useState<any>('weather');
  const [cardFormTag, setCardFormTag] = useState('');
  const [cardFormBadge, setCardFormBadge] = useState('');
  const [cardFormButtonText, setCardFormButtonText] = useState('');
  const [cardFormButtonAction, setCardFormButtonAction] = useState('open-weather');
  const [cardFormImageUrl, setCardFormImageUrl] = useState('');
  const [cardFormSize, setCardFormSize] = useState<'half' | 'full' | 'wide'>('half');
  const [cardFormOrder, setCardFormOrder] = useState<number>(1);
  const [cardFormIsActive, setCardFormIsActive] = useState(true);
  const [cardFormError, setCardFormError] = useState<string | null>(null);
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);
  const [confirmResetCards, setConfirmResetCards] = useState(false);

  const handleOpenAddCard = () => {
    setEditingCard(null);
    setCardFormTitle('');
    setCardFormSubtitle('');
    setCardFormType('custom');
    setCardFormTag('');
    setCardFormBadge('');
    setCardFormButtonText('Explore');
    setCardFormButtonAction('open-map');
    setCardFormImageUrl('');
    setCardFormSize('half');
    setCardFormOrder(homeCards.length + 1);
    setCardFormIsActive(true);
    setCardFormError(null);
    setIsAddEditCardModalOpen(true);
  };

  const handleOpenEditCard = (card: MobileHomeCard) => {
    setEditingCard(card);
    setCardFormTitle(card.title);
    setCardFormSubtitle(card.subtitle || '');
    setCardFormType(card.type);
    setCardFormTag(card.tag || '');
    setCardFormBadge(card.badge || '');
    setCardFormButtonText(card.buttonText || '');
    setCardFormButtonAction(card.buttonAction || 'open-weather');
    setCardFormImageUrl(card.imageUrl || '');
    setCardFormSize(card.size || 'half');
    setCardFormOrder(card.order);
    setCardFormIsActive(card.isActive);
    setCardFormError(null);
    setIsAddEditCardModalOpen(true);
  };

  const handleSaveCard = async () => {
    if (!cardFormTitle.trim()) {
      setCardFormError('Card title is required');
      return;
    }
    const cardData: MobileHomeCard = {
      id: editingCard?.id || `card-${Date.now()}`,
      type: cardFormType,
      title: cardFormTitle.trim(),
      subtitle: cardFormSubtitle.trim() || undefined,
      tag: cardFormTag.trim() || undefined,
      badge: cardFormBadge.trim() || undefined,
      buttonText: cardFormButtonText.trim() || undefined,
      buttonAction: cardFormButtonAction.trim() || undefined,
      imageUrl: cardFormImageUrl.trim() || undefined,
      size: cardFormSize,
      order: Number(cardFormOrder) || 1,
      isActive: cardFormIsActive,
    };
    console.log('[AdminDashboard] Saving card data:', cardData);
    const updated = await firebaseService.saveHomeCard(cardData);
    setHomeCards(updated);
    setIsAddEditCardModalOpen(false);
    addActivity(`${editingCard ? 'Updated' : 'Added'} mobile glass card "${cardData.title}"`);
  };

  const handleDeleteCard = async (cardId: string) => {
    const updated = await firebaseService.deleteHomeCard(cardId);
    setHomeCards(updated);
    setConfirmDeleteCardId(null);
    addActivity(`Deleted mobile glass card ${cardId}`);
  };

  const handleToggleCardActive = async (card: MobileHomeCard) => {
    const updatedCard = { ...card, isActive: !card.isActive };
    const updated = await firebaseService.saveHomeCard(updatedCard);
    setHomeCards(updated);
  };

  const handleResetCards = async () => {
    const reset = await firebaseService.resetHomeCards();
    setHomeCards(reset);
    setConfirmResetCards(false);
    addActivity('Reset mobile glass cards to defaults');
  };

  // Ticket Management States
  const createDefaultTicketForm = (): Partial<FarmTicket> => ({
    attraction: '',
    name: '',
    detailedLocation: '',
    location: '',
    lat: 4.4926,
    lng: 101.3887,
    township: 'Brinchang',
    mainCategory: 'Floral & Gardens',
    subCategory: 'Flower Park',
    freeAdmission: false,
    isFree: false,
    adultPriceCitizen: '',
    adultPriceNonCitizen: '',
    childPriceCitizen: '',
    childPriceNonCitizen: '',
    seniorPriceCitizen: '',
    seniorPriceNonCitizen: '',
    adultPrice: '',
    childPrice: '',
    seniorPrice: '',
    adultPriceRm: 0,
    childPriceRm: 0,
    seniorPriceRm: 0,
    notesAndCitizenshipTiers: '',
    description: '',
    operatingHours: {
      from: '09:00',
      to: '18:00',
      isOpen: true,
      weeklySchedule: DEFAULT_WEEKLY_SCHEDULE.map((d) => ({ ...d, from: '09:00', to: '18:00' })),
    },
    inclusions: [],
  });

  const [farmTickets, setFarmTickets] = useState<FarmTicket[]>(() =>
    firebaseService.getFarmTickets().map((t) => normalizeFarmTicket(t))
  );
  const [editingTicketId, setEditingTicketId] = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState<Partial<FarmTicket>>(createDefaultTicketForm);

  useEffect(() => {
    const syncTickets = (e: Event) => {
      const detail = (e as CustomEvent<FarmTicket[]>)?.detail;
      if (Array.isArray(detail) && detail.length > 0) {
        setFarmTickets(detail.map((t) => normalizeFarmTicket(t)));
      } else {
        setFarmTickets(firebaseService.getFarmTickets().map((t) => normalizeFarmTicket(t)));
      }
    };
    window.addEventListener('farm-tickets-updated', syncTickets);
    return () => window.removeEventListener('farm-tickets-updated', syncTickets);
  }, []);

  const handleOpenAddTicket = () => {
    setEditingTicketId(null);
    setTicketForm(createDefaultTicketForm());
  };

  const handleOpenEditTicket = (ticket: FarmTicket) => {
    setEditingTicketId(ticket.id);
    const normalized = normalizeFarmTicket(ticket);
    const hours = normalized.operatingHours || { from: '09:00', to: '18:00', isOpen: true };
    if (!hours.weeklySchedule) {
      hours.weeklySchedule = DEFAULT_WEEKLY_SCHEDULE.map((d) => ({
        ...d,
        from: hours.from || '09:00',
        to: hours.to || '18:00',
        isOpen: hours.isOpen ?? true,
      }));
    }
    setTicketForm({
      ...normalized,
      operatingHours: hours,
    });
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const attractionTitle = String(ticketForm.attraction || ticketForm.name || '').trim();
    if (!attractionTitle) return;

    const id =
      editingTicketId ||
      `ticket-${attractionTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42)}-${Date.now().toString(36)}`;

    const newTicket = normalizeFarmTicket({
      ...ticketForm,
      id,
      attraction: attractionTitle,
      name: attractionTitle,
      detailedLocation: String(ticketForm.detailedLocation || ticketForm.location || '').trim(),
      location: String(ticketForm.detailedLocation || ticketForm.location || '').trim(),
      lat: Number(ticketForm.lat),
      lng: Number(ticketForm.lng),
      freeAdmission: Boolean(ticketForm.freeAdmission),
      isFree: Boolean(ticketForm.freeAdmission),
      adultPrice:
        ticketForm.adultPrice !== undefined && ticketForm.adultPrice !== ''
          ? ticketForm.adultPrice
          : ticketForm.freeAdmission
          ? 'Free'
          : 'RM0',
      childPrice:
        ticketForm.childPrice !== undefined && ticketForm.childPrice !== ''
          ? ticketForm.childPrice
          : ticketForm.freeAdmission
          ? 'Free'
          : 'Free',
      seniorPrice:
        ticketForm.seniorPrice !== undefined && ticketForm.seniorPrice !== ''
          ? ticketForm.seniorPrice
          : ticketForm.freeAdmission
          ? 'Free'
          : ticketForm.adultPrice || 'RM0',
      notesAndCitizenshipTiers: String(
        ticketForm.notesAndCitizenshipTiers || ticketForm.description || ''
      ).trim(),
      inclusions: Array.isArray(ticketForm.inclusions) ? ticketForm.inclusions : [],
    });

    const updated = await firebaseService.saveFarmTicket(newTicket);
    setFarmTickets(updated);
    addActivity(`Saved ticket: ${newTicket.attraction}`);
    setEditingTicketId(null);
    setTicketForm(createDefaultTicketForm());
  };

  const handleSeedDefaultTickets = async () => {
    const updated = await firebaseService.seedDefaultFarmTickets(true);
    setFarmTickets(updated);
    addActivity('Synced 2026 verified ticket catalog to Firestore');
  };

  const handleDeleteTicket = async (id: string) => {
    const updated = await firebaseService.deleteFarmTicket(id);
    setFarmTickets(updated);
    if (editingTicketId === id) {
      handleOpenAddTicket();
    }
    addActivity(`Deleted ticket pricing: ${id}`);
  };


  const [visitorStats, setVisitorStats] = useState<SiteVisitorStats>(() =>
    firebaseService.getSiteVisitorStats()
  );
  const [visitorAnalyticsRecords, setVisitorAnalyticsRecords] = useState<VisitorAnalyticsRecord[]>(() =>
    firebaseService.getCachedVisitorAnalyticsRecords()
  );
  const [visitorFilterType, setVisitorFilterType] = useState<'all' | 'registered' | 'anonymous'>('all');
  const [visitorSearchQuery, setVisitorSearchQuery] = useState('');
  const [isRefreshingVisitors, setIsRefreshingVisitors] = useState(false);

  // Classifieds Management State
  const [classifiedJobs, setClassifiedJobs] = useState<JobClassified[]>(() =>
    firebaseService.getJobs()
  );
  const [classifiedSearchQuery, setClassifiedSearchQuery] = useState('');
  const [confirmDeleteJobId, setConfirmDeleteJobId] = useState<string | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);

  useEffect(() => {
    const syncJobs = () => setClassifiedJobs(firebaseService.getJobs());
    window.addEventListener('jobs-updated', syncJobs);
    return () => window.removeEventListener('jobs-updated', syncJobs);
  }, []);

  const handleDeleteClassifiedListing = async (job: JobClassified) => {
    setDeletingJobId(job.id);
    try {
      const updated = await firebaseService.deleteJobAsync(job.id);
      setClassifiedJobs(updated);
      setConfirmDeleteJobId(null);
      addActivity(`Deleted classified listing: ${job.title}`);
      onRefreshData();
    } catch (err) {
      console.error('[AdminDashboard] Failed to delete classified:', err);
      addActivity(`Error deleting classified: ${job.title}`);
    } finally {
      setDeletingJobId(null);
    }
  };

  useEffect(() => {
    const unsubVisitors = firebaseService.subscribeSiteVisitorStats((nextStats) => {
      setVisitorStats(nextStats);
    });
    const onAnalyticsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<VisitorAnalyticsRecord[]>)?.detail;
      if (Array.isArray(detail)) {
        setVisitorAnalyticsRecords(detail);
      } else {
        setVisitorAnalyticsRecords(firebaseService.getCachedVisitorAnalyticsRecords());
      }
    };
    window.addEventListener('visitor-analytics-updated', onAnalyticsUpdated);
    firebaseService.fetchSiteVisitorStats().catch(() => {});
    firebaseService.fetchVisitorAnalyticsRecords(200).then((rows) => {
      setVisitorAnalyticsRecords(rows);
    }).catch(() => {});
    return () => {
      unsubVisitors();
      window.removeEventListener('visitor-analytics-updated', onAnalyticsUpdated);
    };
  }, []);

  const handleRefreshVisitorStats = async () => {
    setIsRefreshingVisitors(true);
    try {
      const [fresh, freshAnalytics] = await Promise.all([
        firebaseService.fetchSiteVisitorStats(),
        firebaseService.fetchVisitorAnalyticsRecords(200),
      ]);
      setVisitorStats(fresh);
      setVisitorAnalyticsRecords(freshAnalytics);
    } finally {
      setIsRefreshingVisitors(false);
    }
  };

  const stats = {
    totalUsers: liveUsers.length,
    pageViews: visitorStats.totalVisits,
    newSignups: liveUsers.filter(u => {
      if (!u.createdAt) return false;
      const created = new Date(u.createdAt).getTime();
      const now = Date.now();
      return (now - created) < 24 * 60 * 60 * 1000;
    }).length,
    supportTickets: 0,
  };

  const [recentActivities, setRecentActivities] = useState<Array<{ title: string; time: string }>>(() => {
    const saved = localStorage.getItem('camgo_recent_activities');
    if (saved) {
      try { return JSON.parse(saved); } catch {}
    }
    return [];
  });

  const addActivity = (title: string) => {
    const newAct = { title, time: 'Just now' };
    setRecentActivities(prev => {
      const updated = [newAct, ...prev].slice(0, 20);
      localStorage.setItem('camgo_recent_activities', JSON.stringify(updated));
      return updated;
    });
  };

  const handleOpenAddPlace = () => {
    setEditingPlaceId(null);
    setPlaceName('');
    setPlaceNameBm('');
    setPlaceCategory('services_utilities');
    setPlaceSubCategory('plumbing_electrical');
    setPlaceTownship('Brinchang');
    setPlaceDescription('');
    setPlaceDescriptionBm('');
    setPlaceLocation('');
    setPlaceContact('');
    setTimeFrom('08:33');
    setTimeTo('22:30');
    setIsOpenNow(true);
    setIsOpen24Hours(false);
    setIsPlaceClosed(false);
    setWeeklySchedule(DEFAULT_WEEKLY_SCHEDULE);
    const info = TOWNSHIP_DEFAULTS['Brinchang'];
    setPlaceLat(info.lat.toFixed(4));
    setPlaceLng(info.lng.toFixed(4));
    setPlaceElevation(info.elevation);
    setPlacePriceRange('');
    setPlaceIsFree(false);
    setPlaceWhatsappNumber('');
    setPlaceGoogleMapsUrl('');
    setPlaceWazeUrl('');
    setPlaceRecommendedAlternative('');
    setPlaceTags('Highland, Must Visit');
    setPlaceImageUrl(FALLBACK_IMAGE);
    setHasCheckTimes(false);
    setPlaceCheckIn('14:00');
    setPlaceCheckOut('12:00');
    setPlaceIncludeInPlanner(false);
    setPlaceRealTimeStatus('open');
    setPlaceDiyHarvestStatus('none');
    setPlaceParkingStatus('not_applicable');
    setPlaceTotalBays('');
    setPlaceAvailableBays('');
    setPlaceRoomAvailabilityStatus('none');
    setShowAddPlaceModal(true);
  };

  const handleOpenAddParkingHub = () => {
    handleOpenAddPlace();
    setPlaceCategory('transport');
    setPlaceSubCategory('fuel_ev_charging');
    setPlaceTags('Smart Parking, EV Charging');
    setPlaceName('New Parking Complex');
  };

  const handleOpenEditPlace = (place: Place) => {
    setEditingPlaceId(place.id);
    setPlaceName(place.name || '');
    setPlaceNameBm(place.nameBm || place.name || '');
    setPlaceCategory(place.category);
    const fallbackSub = subCategoryOptions[place.category]?.[0]?.key || 'attractions_sightseeing';
    setPlaceSubCategory(place.subCategory || fallbackSub);
    setPlaceTownship(place.township);
    setPlaceDescription(place.description || '');
    setPlaceDescriptionBm(place.descriptionBm || place.description || '');
    setPlaceLocation(place.location || '');
    setPlaceContact(place.contact || '');
    setTimeFrom(place.operatingHours?.from || '08:33');
    setTimeTo(place.operatingHours?.to || '22:30');
    setIsOpenNow(place.operatingHours?.isOpen ?? true);
    setIsOpen24Hours(place.operatingHours?.isOpen24Hours ?? false);
    setIsPlaceClosed(
      place.operatingHours?.isOpen === false &&
        !(place.operatingHours?.weeklySchedule && place.operatingHours.weeklySchedule.some((d) => d.isOpen))
    );
    setPlaceRealTimeStatus(place.realTimeStatus || 'open');
    setPlaceDiyHarvestStatus(place.diyHarvestStatus || 'none');
    setPlaceParkingStatus(place.parkingStatus || 'not_applicable');
    setPlaceTotalBays(place.totalBays ?? '');
    setPlaceAvailableBays(place.availableBays ?? '');
    setPlaceRoomAvailabilityStatus(place.roomAvailabilityStatus || 'none');

    if (place.operatingHours?.weeklySchedule && place.operatingHours.weeklySchedule.length > 0) {
      const scheduleMap = new Map(place.operatingHours.weeklySchedule.map((s) => [s.day, s]));
      const completeSchedule: DaySchedule[] = DAYS_OF_WEEK.map((d) => {
        const existing = scheduleMap.get(d);
        if (existing) {
          return { ...existing };
        }
        return {
          day: d,
          isOpen: place.operatingHours?.isOpen ?? true,
          from: place.operatingHours?.from || '08:33',
          to: place.operatingHours?.to || '22:30',
        };
      });
      setWeeklySchedule(completeSchedule);
    } else {
      const baseFrom =
        place.operatingHours?.from && place.operatingHours.from !== '-'
          ? place.operatingHours.from
          : '08:33';
      const baseTo =
        place.operatingHours?.to && place.operatingHours.to !== '-'
          ? place.operatingHours.to
          : '22:30';
      const baseOpen = place.operatingHours?.isOpen ?? true;
      setWeeklySchedule(
        DAYS_OF_WEEK.map((day) => ({
          day,
          isOpen: baseOpen,
          from: baseFrom,
          to: baseTo,
        }))
      );
    }

    const defaultCoords =
      TOWNSHIP_DEFAULTS[place.township] || { lat: 4.475, lng: 101.385, elevation: '1,540 m' };
    setPlaceLat(place.coordinates?.lat?.toString() || defaultCoords.lat.toString());
    setPlaceLng(place.coordinates?.lng?.toString() || defaultCoords.lng.toString());
    setPlaceElevation(place.elevation || defaultCoords.elevation);
    setPlacePriceRange(place.priceRange || '');
    setPlaceIsFree(Boolean(place.isFree));
    setPlaceWhatsappNumber(place.whatsappNumber || '');
    setPlaceGoogleMapsUrl(place.googleMapsUrl || '');
    setPlaceWazeUrl(place.wazeUrl || '');
    setPlaceRecommendedAlternative(place.recommendedAlternative || '');
    setPlaceTags(place.tags?.join(', ') || 'Highland, Must Visit');
    setPlaceImageUrl(place.imageUrl || FALLBACK_IMAGE);
    
    if (place.checkIn || place.checkOut) {
      setHasCheckTimes(true);
      setPlaceCheckIn(place.checkIn || '14:00');
      setPlaceCheckOut(place.checkOut || '12:00');
    } else {
      setHasCheckTimes(false);
      setPlaceCheckIn('14:00');
      setPlaceCheckOut('12:00');
    }

    setPlaceIncludeInPlanner(place.includeInPlanner ?? false);
    setShowAddPlaceModal(true);
  };
// 🔥 DIRECT CLOUD FIRESTORE SAVE PLACE HANDLER 🔥
  const handleSavePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const targetId = editingPlaceId || 'place-' + Date.now().toString(36);
      const existingPlace = places.find((p) => p.id === targetId);

      const cleanLat = parseFloat(placeLat.replace(',', '.').trim());
      const cleanLng = parseFloat(placeLng.replace(',', '.').trim());
      const info =
        TOWNSHIP_DEFAULTS[placeTownship] || { lat: 4.475, lng: 101.385, elevation: '1,540 m' };

      const finalLat = !isNaN(cleanLat) && cleanLat !== 0 ? cleanLat : info.lat;
      const finalLng = !isNaN(cleanLng) && cleanLng !== 0 ? cleanLng : info.lng;

      const firstOpenDay = weeklySchedule.find((d) => d.isOpen);
      
      const rawPlace: any = {
        ...(existingPlace || {}),
        id: targetId,
        name: placeName,
        nameBm: placeNameBm || placeName,
        category: placeCategory,
        subCategory: placeSubCategory,
        township: placeTownship,
        description: placeDescription,
        descriptionBm: placeDescriptionBm || placeDescription,
        location: placeLocation || `${placeTownship}, Cameron Highlands, Pahang`,
        contact: placeContact.trim(),
        whatsappNumber: placeWhatsappNumber.trim() || undefined,
        googleMapsUrl: placeGoogleMapsUrl.trim() || undefined,
        wazeUrl: placeWazeUrl.trim() || undefined,
        recommendedAlternative: placeRecommendedAlternative.trim() || undefined,
        operatingHours: {
          from: isPlaceClosed ? '-' : (firstOpenDay ? firstOpenDay.from : timeFrom),
          to: isPlaceClosed ? '-' : (firstOpenDay ? firstOpenDay.to : timeTo),
          isOpen: !isPlaceClosed && weeklySchedule.some((d) => d.isOpen),
          isOpen24Hours: !isPlaceClosed && isOpen24Hours,
          weeklySchedule: weeklySchedule,
        },
        coordinates: {
          lat: Number(finalLat.toFixed(5)),
          lng: Number(finalLng.toFixed(5)),
        },
        elevation: placeElevation.trim() || info.elevation,
        priceRange: placePriceRange.trim() || (placeIsFree ? 'Free Admission' : undefined),
        isFree: placeIsFree,
        rating: existingPlace?.rating ?? 0,
        reviewsCount: existingPlace?.reviewsCount ?? 0,
        tags: placeTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        imageUrl: placeImageUrl,
        includeInPlanner: placeIncludeInPlanner,
        trafficStatus: existingPlace?.trafficStatus ?? 'smooth',
        realTimeStatus: placeRealTimeStatus,
        parkingStatus: placeParkingStatus,
        totalBays: placeTotalBays !== '' ? Number(placeTotalBays) : undefined,
        availableBays: placeAvailableBays !== '' ? Number(placeAvailableBays) : undefined,
        updatedByAdmin: true,
        updatedAt: new Date().toISOString(),
      };

      if (placeDiyHarvestStatus !== 'none') {
        rawPlace.diyHarvestStatus = placeDiyHarvestStatus;
      } else {
        delete rawPlace.diyHarvestStatus;
      }
      if (placeRoomAvailabilityStatus !== 'none') {
        rawPlace.roomAvailabilityStatus = placeRoomAvailabilityStatus;
      } else {
        delete rawPlace.roomAvailabilityStatus;
      }

      // Safely attach check times if enabled, otherwise remove stale values
      if (hasCheckTimes) {
        if (placeCheckIn) rawPlace.checkIn = placeCheckIn;
        if (placeCheckOut) rawPlace.checkOut = placeCheckOut;
      } else {
        delete rawPlace.checkIn;
        delete rawPlace.checkOut;
      }

      // Strip out undefined values before Firestore write
      const savedPlace = JSON.parse(JSON.stringify(rawPlace));

      // Save via firebaseService to persist in Firestore places/{id} and refresh directory
      await firebaseService.savePlace(savedPlace as unknown as Place, true);
      addActivity(`Saved place to cloud: ${savedPlace.name} (${savedPlace.township})`);
      onRefreshData();
      setShowAddPlaceModal(false);
      setEditingPlaceId(null);
    } catch (err: any) {
      console.error('Error saving place:', err);
      window.alert('Failed to save place: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleOpenAddGallery = () => {
    setEditingGalleryId(null);
    setGalleryTitle('');
    setGalleryTownship('Brinchang');
    setGalleryElevation('1,560 m');
    setGalleryDesc('');
    setGalleryCategory('Plantation');
    setGalleryImageUrl('');
    setGalleryLat('');
    setGalleryLng('');
    setGalleryEventDate('');
    setGalleryEventDateTo('');
    setShowGalleryModal(true);
  };

  const handleOpenEditGallery = (item: GalleryItem) => {
    setEditingGalleryId(item.id);
    setGalleryTitle(item.title || '');
    setGalleryTownship(
      (item.township as string) === 'All Townships' ? 'All' : (item.township || 'Brinchang')
    );
    setGalleryElevation(item.elevation || '1,560 m');
    setGalleryDesc(item.description || '');
    setGalleryCategory(item.category || 'Plantation');
    setGalleryImageUrl(item.imageUrl || '');
    setGalleryLat(typeof item.lat === 'number' && Number.isFinite(item.lat) ? String(item.lat) : '');
    setGalleryLng(typeof item.lng === 'number' && Number.isFinite(item.lng) ? String(item.lng) : '');
    setGalleryEventDate(item.eventDate || item.date || '');
    setGalleryEventDateTo(item.eventDateTo || '');
    setShowGalleryModal(true);
  };

  // 🔥 DIRECT CLOUD FIRESTORE SAVE GALLERY HANDLER 🔥
  const handleSaveGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const targetId = editingGalleryId || 'gal-' + Date.now().toString(36);
      const existingItem = gallery.find((g) => g.id === targetId);

      const finalImg = galleryImageUrl || existingItem?.imageUrl || FALLBACK_IMAGE;
      const parsedLat = galleryLat.trim() !== '' ? parseFloat(galleryLat.trim()) : NaN;
      const parsedLng = galleryLng.trim() !== '' ? parseFloat(galleryLng.trim()) : NaN;
      const cleanEventDate = galleryEventDate.trim();
      const cleanEventDateTo = galleryEventDateTo.trim();

      const savedItem: GalleryItem = {
        ...(existingItem || {}),
        id: targetId,
        title: galleryTitle,
        titleBm: galleryTitle,
        township: galleryTownship || 'All',
        elevation: galleryElevation,
        description: galleryDesc,
        descriptionBm: galleryDesc,
        category: galleryCategory,
        imageUrl: finalImg,
        thumbnailUrl: finalImg,
        uploadedAt: existingItem?.uploadedAt || new Date().toISOString().split('T')[0],
        photographer: existingItem?.photographer || currentUser?.displayName || 'Admin Curator',
      };

      if (cleanEventDate) {
        savedItem.eventDate = cleanEventDate;
        savedItem.date = cleanEventDateTo && cleanEventDateTo !== cleanEventDate
          ? `${cleanEventDate} to ${cleanEventDateTo}`
          : cleanEventDate;
      } else {
        delete savedItem.eventDate;
        delete savedItem.date;
      }

      if (cleanEventDateTo) {
        savedItem.eventDateTo = cleanEventDateTo;
      } else {
        delete savedItem.eventDateTo;
      }

      if (Number.isFinite(parsedLat) && parsedLat !== 0) {
        savedItem.lat = parsedLat;
      } else {
        delete savedItem.lat;
      }

      if (Number.isFinite(parsedLng) && parsedLng !== 0) {
        savedItem.lng = parsedLng;
      } else {
        delete savedItem.lng;
      }

      // Save via firebaseService
      await firebaseService.saveGalleryItem(savedItem);
      addActivity(`Saved gallery photo to cloud: ${savedItem.title} (${savedItem.township})`);
      onRefreshData();
      setShowGalleryModal(false);
      setEditingGalleryId(null);
      setGalleryLat('');
      setGalleryLng('');
      setGalleryEventDate('');
      setGalleryEventDateTo('');
    } catch (err: any) {
      console.error('Error saving gallery item:', err);
      window.alert('Failed to save gallery item: ' + (err?.message || 'Unknown error'));
    }
  };

  // 🔥 DIRECT CLOUD FIRESTORE SAVE EVENT HANDLER 🔥
  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const targetId = 'evt-' + Date.now().toString(36);
      const formattedDate = eventDateFrom === eventDateTo || !eventDateTo 
        ? eventDateFrom 
        : `${eventDateFrom} to ${eventDateTo}`;
      const parsedLat = eventLat.trim() !== '' ? parseFloat(eventLat.trim()) : NaN;
      const parsedLng = eventLng.trim() !== '' ? parseFloat(eventLng.trim()) : NaN;

      const newEvent: EventNotification = {
        id: targetId,
        title: eventTitle,
        date: formattedDate,
        township: eventTown,
        description: eventDesc,
        ...(Number.isFinite(parsedLat) && parsedLat !== 0 ? { lat: parsedLat } : {}),
        ...(Number.isFinite(parsedLng) && parsedLng !== 0 ? { lng: parsedLng } : {}),
      };

      // Save via firebaseService
      await firebaseService.saveEvent(newEvent);
      addActivity(`Created event on cloud: ${newEvent.title} (${newEvent.township})`);
      onRefreshData();
      setShowAddEventModal(false);
      
      setEventTitle('');
      setEventDateFrom('');
      setEventDateTo('');
      setEventTown('Brinchang');
      setEventLat('');
      setEventLng('');
      setEventDesc('');
    } catch (err: any) {
      console.error('Error saving event to Firestore:', err);
      window.alert('Failed to save event to Firestore: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleToggleRole = async (u: any) => {
    if (u.email === 'ayahsyirah77@gmail.com') {
      return;
    }
    const newRole: 'user' | 'vendor' | 'admin' =
      u.role === 'user' || !u.role ? 'vendor' : u.role === 'vendor' ? 'admin' : 'user';
    await updateAdminUser(u.id, { role: newRole });
    setLiveUsers((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, role: newRole } : item))
    );
    if (selectedUserForView?.id === u.id) {
      setSelectedUserForView((prev: any) => (prev ? { ...prev, role: newRole } : null));
    }
    addActivity(`Updated role for ${u.fullName || u.email} to ${newRole}`);
  };

  const handleToggleBlock = async (u: any) => {
    if (u.email === 'ayahsyirah77@gmail.com') {
      return;
    }
    const newStatus = !u.isBlocked;
    await updateAdminUser(u.id, { isBlocked: newStatus });
    setLiveUsers((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, isBlocked: newStatus } : item))
    );
    if (selectedUserForView?.id === u.id) {
      setSelectedUserForView((prev: any) => (prev ? { ...prev, isBlocked: newStatus } : null));
    }
    addActivity(`${newStatus ? 'Blocked' : 'Unblocked'} user ${u.fullName || u.email}`);
  };

  const handleRemoveUser = async (u: any) => {
    if (u.email === 'ayahsyirah77@gmail.com') {
      return;
    }
    await deleteAdminUser(u.id);
    setLiveUsers((prev) => prev.filter((item) => item.id !== u.id));
    addActivity(`Removed user ${u.fullName || u.email}`);
    if (selectedUserForView?.id === u.id) {
      setSelectedUserForView(null);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewUserFormError(null);
    const cleanEmail = newUserEmail.trim().toLowerCase();
    if (!cleanEmail.endsWith('@gmail.com')) {
      setNewUserFormError('User/vendor registration requires a valid Google (@gmail.com) email address.');
      return;
    }
    if (newUserRole === 'vendor' && !newVendorBizName.trim()) {
      setNewUserFormError('Please enter a Business Name for the vendor account.');
      return;
    }

    setIsSavingNewUser(true);
    try {
      const mainCategory = mapSubCategoryToMainCategory(newVendorSubCategory);
      const { userObj, vendorListing } = await firebaseService.registerUserOnBehalf({
        fullName: newUserName,
        email: cleanEmail,
        phone: newUserPhone,
        userType: newUserType,
        role: newUserRole,
        businessName: newUserRole === 'vendor' ? newVendorBizName : undefined,
        subCategory: newUserRole === 'vendor' ? newVendorSubCategory : undefined,
        category: newUserRole === 'vendor' ? mainCategory : undefined,
        township: newUserRole === 'vendor' ? newVendorTownship : undefined,
        address: newUserRole === 'vendor' ? newVendorAddress : undefined,
        description: newUserRole === 'vendor' ? newVendorDescription : undefined,
        whatsappNumber: newUserPhone,
      });

      setLiveUsers((prev) => {
        const filtered = prev.filter((u) => u.id !== userObj.id && u.email?.toLowerCase() !== cleanEmail);
        return [userObj, ...filtered];
      });
      if (vendorListing) {
        setVendorListingsState(firebaseService.getVendorListings());
        addActivity(`Registered Vendor "${vendorListing.businessName}" on behalf of ${cleanEmail}`);
      } else {
        addActivity(`Added user ${newUserName} (${cleanEmail})`);
      }

      setShowAddUserModal(false);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPhone('');
      setNewUserRole('user');
      setNewVendorBizName('');
      setNewVendorAddress('');
      setNewVendorDescription('');
    } catch (err: any) {
      setNewUserFormError(err?.message || 'Failed to register user.');
    } finally {
      setIsSavingNewUser(false);
    }
  };

  const handleExportData = () => {
    const json = firebaseService.exportDataForGithub();
    setExportDataJson(json);
    setShowExportModal(true);
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (url: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      window.alert('Please choose an image file (JPG, PNG, WEBP...).');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      window.alert('That image is over 15MB. Please choose a smaller file.');
      return;
    }

    try {
      const downloadUrl = await firebaseService.uploadImage(file, 'admin_uploads');
      setter(downloadUrl);
      addActivity(`Uploaded image to Firebase Storage successfully`);
    } catch (err: any) {
      console.error('[AdminDashboard] Image upload failed:', err);
      window.alert('Could not upload image to Firebase Storage: ' + (err?.message || 'Unknown error'));
    }
  };

  const [adminMainBgUrl, setAdminMainBgUrl] = useState<string>(() =>
    firebaseService.getMainPageBackground()
  );
  const [isSavingMainBg, setIsSavingMainBg] = useState(false);
  const [mainBgStatus, setMainBgStatus] = useState<string | null>(null);

  const handleSaveMainPageBg = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingMainBg(true);
    setMainBgStatus(null);
    try {
      await firebaseService.saveMainPageBackground(adminMainBgUrl.trim());
      setMainBgStatus('✅ Main page background updated successfully across all client devices!');
      addActivity(`Updated main page background image`);
      onRefreshData();
      setTimeout(() => setMainBgStatus(null), 4000);
    } catch (err: any) {
      setMainBgStatus('Failed to save background: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingMainBg(false);
    }
  };

  const handleResetMainPageBg = async () => {
    setAdminMainBgUrl('');
    try {
      await firebaseService.saveMainPageBackground('');
      setMainBgStatus('🔄 Reset main page background to default.');
      addActivity(`Reset main page background to default`);
      onRefreshData();
      setTimeout(() => setMainBgStatus(null), 4000);
    } catch (err: any) {
      setMainBgStatus('Failed to reset: ' + (err?.message || 'Unknown error'));
    }
  };

  type VisualBgSlotKey =
    | 'headerBackgroundUrl'
    | 'directoryCardBgUrl'
    | 'highlandTownshipsBgUrl'
    | 'verifiedStaysBgUrl'
    | 'motorbikeRentalsBgUrl'
    | 'exploreWeatherBgUrl'
    | 'exploreNoticeAlertBgUrl'
    | 'exploreHighlandMapsBgUrl'
    | 'exploreItineraryBgUrl'
    | 'scan2PayQrUrl';

  const INITIAL_VISUAL_BG_BOOL_RECORD: Record<VisualBgSlotKey, boolean> = {
    headerBackgroundUrl: false,
    directoryCardBgUrl: false,
    highlandTownshipsBgUrl: false,
    verifiedStaysBgUrl: false,
    motorbikeRentalsBgUrl: false,
    exploreWeatherBgUrl: false,
    exploreNoticeAlertBgUrl: false,
    exploreHighlandMapsBgUrl: false,
    exploreItineraryBgUrl: false,
    scan2PayQrUrl: false,
  };

  const INITIAL_VISUAL_BG_STATUS_RECORD: Record<
    VisualBgSlotKey,
    { type: 'success' | 'error' | 'info'; text: string } | null
  > = {
    headerBackgroundUrl: null,
    directoryCardBgUrl: null,
    highlandTownshipsBgUrl: null,
    verifiedStaysBgUrl: null,
    motorbikeRentalsBgUrl: null,
    exploreWeatherBgUrl: null,
    exploreNoticeAlertBgUrl: null,
    exploreHighlandMapsBgUrl: null,
    exploreItineraryBgUrl: null,
    scan2PayQrUrl: null,
  };

  const [savedVisualBgs, setSavedVisualBgs] = useState<VisualBackgroundsConfig>(() =>
    firebaseService.getVisualBackgrounds()
  );
  const [visualBgDrafts, setVisualBgDrafts] = useState<VisualBackgroundsConfig>(() =>
    firebaseService.getVisualBackgrounds()
  );
  const [slotUploading, setSlotUploading] = useState<Record<VisualBgSlotKey, boolean>>(
    () => ({ ...INITIAL_VISUAL_BG_BOOL_RECORD })
  );
  const [slotSaving, setSlotSaving] = useState<Record<VisualBgSlotKey, boolean>>(
    () => ({ ...INITIAL_VISUAL_BG_BOOL_RECORD })
  );
  const [slotDragOver, setSlotDragOver] = useState<Record<VisualBgSlotKey, boolean>>(
    () => ({ ...INITIAL_VISUAL_BG_BOOL_RECORD })
  );
  const [slotStatus, setSlotStatus] = useState<
    Record<VisualBgSlotKey, { type: 'success' | 'error' | 'info'; text: string } | null>
  >(() => ({ ...INITIAL_VISUAL_BG_STATUS_RECORD }));

  const savedVisualBgsRef = React.useRef<VisualBackgroundsConfig>(savedVisualBgs);
  useEffect(() => {
    savedVisualBgsRef.current = savedVisualBgs;
  }, [savedVisualBgs]);

  useEffect(() => {
    const unsub = firebaseService.subscribeVisualBackgrounds((cfg) => {
      const prevSaved = savedVisualBgsRef.current;
      savedVisualBgsRef.current = cfg;
      setSavedVisualBgs(cfg);
      setVisualBgDrafts((prev) => ({
        headerBackgroundUrl:
          prev.headerBackgroundUrl === prevSaved.headerBackgroundUrl
            ? cfg.headerBackgroundUrl
            : prev.headerBackgroundUrl,
        directoryCardBgUrl:
          prev.directoryCardBgUrl === prevSaved.directoryCardBgUrl
            ? cfg.directoryCardBgUrl
            : prev.directoryCardBgUrl,
        highlandTownshipsBgUrl:
          prev.highlandTownshipsBgUrl === prevSaved.highlandTownshipsBgUrl
            ? cfg.highlandTownshipsBgUrl
            : prev.highlandTownshipsBgUrl,
        verifiedStaysBgUrl:
          prev.verifiedStaysBgUrl === prevSaved.verifiedStaysBgUrl
            ? cfg.verifiedStaysBgUrl
            : prev.verifiedStaysBgUrl,
        motorbikeRentalsBgUrl:
          prev.motorbikeRentalsBgUrl === prevSaved.motorbikeRentalsBgUrl
            ? cfg.motorbikeRentalsBgUrl
            : prev.motorbikeRentalsBgUrl,
        exploreWeatherBgUrl:
          prev.exploreWeatherBgUrl === prevSaved.exploreWeatherBgUrl
            ? cfg.exploreWeatherBgUrl
            : prev.exploreWeatherBgUrl,
        exploreNoticeAlertBgUrl:
          prev.exploreNoticeAlertBgUrl === prevSaved.exploreNoticeAlertBgUrl
            ? cfg.exploreNoticeAlertBgUrl
            : prev.exploreNoticeAlertBgUrl,
        exploreHighlandMapsBgUrl:
          prev.exploreHighlandMapsBgUrl === prevSaved.exploreHighlandMapsBgUrl
            ? cfg.exploreHighlandMapsBgUrl
            : prev.exploreHighlandMapsBgUrl,
        exploreItineraryBgUrl:
          prev.exploreItineraryBgUrl === prevSaved.exploreItineraryBgUrl
            ? cfg.exploreItineraryBgUrl
            : prev.exploreItineraryBgUrl,
        scan2PayQrUrl:
          prev.scan2PayQrUrl === prevSaved.scan2PayQrUrl
            ? cfg.scan2PayQrUrl
            : prev.scan2PayQrUrl,
        updatedAt: cfg.updatedAt,
      }));
    });
    return () => unsub();
  }, []);

  const setSlotFeedback = (
    slotKey: VisualBgSlotKey,
    type: 'success' | 'error' | 'info',
    text: string,
    autoClearMs = 4500
  ) => {
    setSlotStatus((prev) => ({ ...prev, [slotKey]: { type, text } }));
    if (autoClearMs > 0) {
      setTimeout(() => {
        setSlotStatus((prev) =>
          prev[slotKey]?.text === text ? { ...prev, [slotKey]: null } : prev
        );
      }, autoClearMs);
    }
  };

  const handleVisualBgFile = async (slotKey: VisualBgSlotKey, file: File) => {
    const lowerName = file.name.toLowerCase();
    const isValidType =
      ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase()) ||
      /\.(jpe?g|png|webp)$/i.test(lowerName);

    if (!isValidType) {
      setSlotFeedback(slotKey, 'error', 'Unsupported format. Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setSlotFeedback(slotKey, 'error', 'File is larger than 20MB. Please choose a smaller image.');
      return;
    }

    setSlotUploading((prev) => ({ ...prev, [slotKey]: true }));
    setSlotStatus((prev) => ({ ...prev, [slotKey]: null }));

    try {
      if (slotKey === 'scan2PayQrUrl') {
        const compressedQrDataUrl = await compressQrCodeImageFile(file);
        setVisualBgDrafts((prev) => ({ ...prev, [slotKey]: compressedQrDataUrl }));
        const kb = Math.max(1, Math.round((compressedQrDataUrl.length * 0.75) / 1024));
        setSlotFeedback(
          slotKey,
          'info',
          `QR poster prepared (${kb} KB) and loaded into preview. Click Save / Apply to publish live.`,
          6000
        );
      } else {
        const compressed = await compressBackgroundImageFile(
          file,
          slotKey === 'headerBackgroundUrl'
            ? { maxWidth: 1440, maxHeight: 900, quality: 0.82, maxDataUrlBytes: 320 * 1024 }
            : { maxWidth: 960, maxHeight: 640, quality: 0.8, maxDataUrlBytes: 260 * 1024 }
        );
        const uploadedUrl = await firebaseService.uploadImage(compressed, 'visual_backgrounds');
        setVisualBgDrafts((prev) => ({ ...prev, [slotKey]: uploadedUrl }));
        const kb = Math.max(1, Math.round(compressed.size / 1024));
        setSlotFeedback(
          slotKey,
          'info',
          `Compressed (${kb} KB) and loaded into preview. Click Save / Apply to publish live.`,
          6000
        );
      }
    } catch (err: any) {
      setSlotFeedback(
        slotKey,
        'error',
        `Upload failed: ${err?.message || 'Could not process selected image.'}`
      );
    } finally {
      setSlotUploading((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  const handleSaveVisualBgSlot = async (slotKey: VisualBgSlotKey, label: string) => {
    setSlotSaving((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const updated = await firebaseService.saveVisualBackgrounds({
        [slotKey]: (visualBgDrafts[slotKey] || '').trim(),
      });
      setSavedVisualBgs(updated);
      setVisualBgDrafts(updated);
      setSlotFeedback(slotKey, 'success', `${label} saved and applied live across all devices.`);
      addActivity(`Updated ${label} image`);
      onRefreshData();
    } catch (err: any) {
      setSlotFeedback(slotKey, 'error', `Failed to save: ${err?.message || 'Unknown error'}`);
    } finally {
      setSlotSaving((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  const handleResetVisualBgSlot = async (slotKey: VisualBgSlotKey, label: string) => {
    setSlotSaving((prev) => ({ ...prev, [slotKey]: true }));
    try {
      const updated = await firebaseService.saveVisualBackgrounds({
        [slotKey]: DEFAULT_VISUAL_BACKGROUNDS[slotKey],
      });
      setSavedVisualBgs(updated);
      setVisualBgDrafts(updated);
      setSlotFeedback(slotKey, 'success', `${label} reset to default scenic background.`);
      addActivity(`Reset ${label} to default`);
      onRefreshData();
    } catch (err: any) {
      setSlotFeedback(slotKey, 'error', `Failed to reset: ${err?.message || 'Unknown error'}`);
    } finally {
      setSlotSaving((prev) => ({ ...prev, [slotKey]: false }));
    }
  };

  // RM30 Deposit Payment Gateway Temporary Unavailable Notice Control
  const [gatewayNotice, setGatewayNotice] = useState<PaymentGatewayNoticeConfig>(() =>
    firebaseService.getPaymentGatewayNotice()
  );
  const [isSavingGatewayNotice, setIsSavingGatewayNotice] = useState(false);
  const [gatewayNoticeFeedback, setGatewayNoticeFeedback] = useState<string | null>(null);
  const [isUploadingAdminQr, setIsUploadingAdminQr] = useState(false);
  const [adminQrFeedback, setAdminQrFeedback] = useState<string | null>(null);
  const [selectedQrVendorId, setSelectedQrVendorId] = useState<string>('');

  useEffect(() => {
    const unsub = firebaseService.subscribePaymentGatewayNotice((cfg) => {
      setGatewayNotice(cfg);
    });
    return () => unsub();
  }, []);

  const handleToggleGatewayNotice = async (nextEnabled: boolean) => {
    setIsSavingGatewayNotice(true);
    setGatewayNoticeFeedback(null);
    try {
      const saved = await firebaseService.savePaymentGatewayNotice({
        ...gatewayNotice,
        enabled: nextEnabled,
      });
      setGatewayNotice(saved);
      setGatewayNoticeFeedback(
        nextEnabled
          ? '⚠️ Temporary Unavailable Notice is now ON for "Select Payment Gateway for RM30 Deposit".'
          : '✅ Temporary Unavailable Notice is now OFF. RM30 Deposit Payment Gateways are active.'
      );
      addActivity(
        `${nextEnabled ? 'Enabled' : 'Disabled'} temporary unavailable notice on RM30 Deposit Payment Gateway`
      );
      setTimeout(() => setGatewayNoticeFeedback(null), 4000);
    } catch (err: any) {
      setGatewayNoticeFeedback('Failed to update notice: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingGatewayNotice(false);
    }
  };

  const handleSaveGatewayNoticeText = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGatewayNotice(true);
    setGatewayNoticeFeedback(null);
    try {
      const saved = await firebaseService.savePaymentGatewayNotice(gatewayNotice);
      setGatewayNotice(saved);
      setGatewayNoticeFeedback('✅ Payment Gateway notice message saved across all devices.');
      addActivity('Updated RM30 Deposit Payment Gateway notice text');
      setTimeout(() => setGatewayNoticeFeedback(null), 4000);
    } catch (err: any) {
      setGatewayNoticeFeedback('Failed to save notice text: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingGatewayNotice(false);
    }
  };

  const handleUploadPlatformDepositQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingAdminQr(true);
    setAdminQrFeedback(null);
    try {
      const compressed = await compressQrCodeImageFile(file);
      const saved = await firebaseService.savePaymentGatewayNotice({
        ...gatewayNotice,
        paymentQrUrl: compressed,
      });
      setGatewayNotice(saved);
      setAdminQrFeedback('Platform default RM30 Deposit QR Code updated and synced.');
      addActivity('Updated platform default RM30 Deposit QR Code');
    } catch (err: any) {
      setAdminQrFeedback(err?.message || 'Failed to upload QR Code image.');
    } finally {
      setIsUploadingAdminQr(false);
    }
  };

  const handleRemovePlatformDepositQr = async () => {
    setIsUploadingAdminQr(true);
    setAdminQrFeedback(null);
    try {
      const saved = await firebaseService.savePaymentGatewayNotice({
        ...gatewayNotice,
        paymentQrUrl: '',
      });
      setGatewayNotice(saved);
      setAdminQrFeedback('Cleared platform default RM30 Deposit QR Code.');
      addActivity('Removed platform default RM30 Deposit QR Code');
    } catch (err: any) {
      setAdminQrFeedback(err?.message || 'Failed to remove QR Code.');
    } finally {
      setIsUploadingAdminQr(false);
    }
  };

  const handleUploadVendorDepositQrAdmin = async (
    vendorId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !vendorId) return;
    setIsUploadingAdminQr(true);
    setAdminQrFeedback(null);
    try {
      const compressed = await compressQrCodeImageFile(file);
      const updated = await firebaseService.updateVendorPaymentQr(vendorId, compressed);
      setVendorListingsState(firebaseService.getVendorListings());
      setAccommodationListings(firebaseService.getAccommodationListings());
      if (selectedVendorForAdmin && selectedVendorForAdmin.id === vendorId && updated) {
        setSelectedVendorForAdmin(updated);
      }
      setAdminQrFeedback(
        `Saved RM30 Deposit QR Code for ${updated?.businessName || 'selected homestay vendor'}.`
      );
      addActivity(`Uploaded RM30 Deposit QR Code for ${updated?.businessName || vendorId}`);
    } catch (err: any) {
      setAdminQrFeedback(err?.message || 'Failed to upload vendor QR Code.');
    } finally {
      setIsUploadingAdminQr(false);
    }
  };

  const handleRemoveVendorDepositQrAdmin = async (vendorId: string) => {
    if (!vendorId) return;
    setIsUploadingAdminQr(true);
    setAdminQrFeedback(null);
    try {
      await firebaseService.updateVendorPaymentQr(vendorId, null);
      setVendorListingsState(firebaseService.getVendorListings());
      setAccommodationListings(firebaseService.getAccommodationListings());
      if (selectedVendorForAdmin && selectedVendorForAdmin.id === vendorId) {
        setSelectedVendorForAdmin((prev) =>
          prev ? { ...prev, paymentQrUrl: undefined, paymentQrUpdatedAt: undefined } : prev
        );
      }
      setAdminQrFeedback('Removed custom vendor QR Code.');
    } catch (err: any) {
      setAdminQrFeedback(err?.message || 'Failed to remove vendor QR Code.');
    } finally {
      setIsUploadingAdminQr(false);
    }
  };

  const handleOpenEditTownship = (townName: Township) => {
    setTownError(null);
    setEditingTownship(townName);

    const existing = townshipHubs[townName] || firebaseService.getTownshipHubs()[townName];
    const defaultPortal = TOWNSHIP_PORTALS.find((t) => t.name === townName);

    setTownDesc(
      existing?.description ||
        defaultPortal?.description ||
        `${townName} is a major highland township in Cameron Highlands.`
    );
    setTownImageUrl(existing?.imageUrl || defaultPortal?.imageUrl || FALLBACK_IMAGE);
    setTownClinics(
      existing?.clinicsOrHospitals ||
        defaultPortal?.hospital ||
        'Local clinic & Sultanah Hajah Kalsom Hospital'
    );
    setTownPolice(existing?.policeStation || defaultPortal?.police || `Balai Polis ${townName}`);
    setTownToilet(
      existing?.publicToilet || defaultPortal?.publicToilet || 'Public toilet available in town area'
    );
    setTownGas(existing?.gasStation || defaultPortal?.gasStation || 'Local fuel station');

    const interestList =
      existing?.placesOfInterest || defaultPortal?.keyAttractions || ['Highland Views', 'Farms'];
    setTownPlacesInterest(Array.isArray(interestList) ? interestList.join(', ') : interestList);

    // Populate Prayer Times (JAKIM PHG06)
    if (existing?.prayerTimes) {
      setSubuhTime(existing.prayerTimes.subuh || '05:50');
      setSyurukTime(existing.prayerTimes.syuruk || '06:56');
      setZohorTime(existing.prayerTimes.zohor || '13:02');
      setAsarTime(existing.prayerTimes.asar || '16:23');
      setMaghribTime(existing.prayerTimes.maghrib || '19:03');
      setIsyakTime(existing.prayerTimes.isyak || '20:11');
    } else {
      setSubuhTime('05:50');
      setSyurukTime('06:56');
      setZohorTime('13:02');
      setAsarTime('16:23');
      setMaghribTime('19:03');
      setIsyakTime('20:11');
    }

    setShowTownshipModal(true);
  };

  const handleSaveTownship = async (e?: React.FormEvent) => {
    if (e && e.preventDefault) e.preventDefault();
    setTownError(null);

    if (!townDesc || !townDesc.trim()) {
      setTownError(`Please enter a description for ${editingTownship}.`);
      return;
    }

    setTownSaving(true);
    const placesArray = townPlacesInterest
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    const updatedHub: TownshipHubInfo = {
      township: editingTownship,
      description: townDesc.trim(),
      imageUrl: townImageUrl?.trim() || FALLBACK_IMAGE,
      clinicsOrHospitals: townClinics?.trim() || 'Local clinic & medical services',
      policeStation: townPolice?.trim() || `Balai Polis ${editingTownship}`,
      publicToilet: townToilet?.trim() || 'Public restrooms available in town area',
      gasStation: townGas?.trim() || 'Local fuel station',
      placesOfInterest: placesArray.length > 0 ? placesArray : ['Highland Views', 'Farms'],
      prayerTimes: {
        subuh: subuhTime,
        syuruk: syurukTime,
        zohor: zohorTime,
        asar: asarTime,
        maghrib: maghribTime,
        isyak: isyakTime,
      },
    };

    try {
      const newHubs = await firebaseService.saveTownshipHub(updatedHub);
      if (newHubs && typeof newHubs === 'object' && !Array.isArray(newHubs)) {
        setTownshipHubs({ ...(newHubs as Record<string, TownshipHubInfo>) });
      } else {
        const freshHubs = firebaseService.getTownshipHubs();
        setTownshipHubs({ ...freshHubs, [editingTownship]: updatedHub });
      }

      onRefreshData();
      window.dispatchEvent(new CustomEvent('township-hub-updated', { detail: updatedHub }));
      setShowTownshipModal(false);
    } catch (err: any) {
      console.error('[AdminDashboard] Error saving township hub:', err);
      setTownError(
        err?.message ||
          'Save failed. Check your connection or admin permissions, then try again.'
      );
    } finally {
      setTownSaving(false);
    }
  };

  const handleResetTownship = async (townName: Township) => {
    try {
      const newHubs = await firebaseService.deleteTownshipHub(townName);
      if (newHubs && typeof newHubs === 'object' && !Array.isArray(newHubs)) {
        setTownshipHubs({ ...(newHubs as Record<string, TownshipHubInfo>) });
      } else {
        setTownshipHubs(firebaseService.getTownshipHubs());
      }
      onRefreshData();
      window.dispatchEvent(
        new CustomEvent('township-hub-updated', { detail: { township: townName } })
      );
      if (showTownshipModal && editingTownship === townName) {
        setShowTownshipModal(false);
      }
    } catch (err) {
      console.error('[AdminDashboard] Error resetting township hub:', err);
    }
  };

  const renderModal = (node: React.ReactNode) =>
    createPortal(
      <div className="contents" onClick={(e) => e.stopPropagation()}>
        {node}
      </div>,
      document.body
    );

  type AdminSectionId =
    | 'overview'
    | 'visitors'
    | 'trails'
    | 'ticker'
    | 'incidents'
    | 'broadcast'
    | 'tomtom'
    | 'users'
    | 'vendors'
    | 'onboarding'
    | 'chats'
    | 'places'
    | 'stays'
    | 'bikes'
    | 'townships'
    | 'gallery'
    | 'appearance'
    | 'splash'
    | 'lingo'
    | 'classifieds'
    | 'payments'
    | 'tickets'
    | 'ar_targets'
    | 'partner_cards';

  const [activeAdminSection, setActiveAdminSection] = useState<AdminSectionId>('overview');
  const [isSectionFullPage, setIsSectionFullPage] = useState<boolean>(false);
  const [mobileCommandTab, setMobileCommandTab] = useState<CommandTabId>('safety');

  const openAdminSection = (sectionId: AdminSectionId) => {
    setActiveAdminSection(sectionId);
    setIsSectionFullPage(true);
  };

  /**
   * Centralized child modal / sub-page close helper.
   * Always closes only the topmost open child modal or full-page workspace
   * and keeps the parent Admin Control Room and active tab preserved.
   */
  const handleCloseSubModal = React.useCallback((): boolean => {
    if (previewTrackSession) {
      setPreviewTrackSession(null);
      return true;
    }
    if (pendingDeleteTickerAlert) {
      setPendingDeleteTickerAlert(null);
      return true;
    }
    if (selectedHazardModal) {
      setSelectedHazardModal(null);
      return true;
    }
    if (editingTickerAlert) {
      setEditingTickerAlert(null);
      return true;
    }
    if (selectedUserForView) {
      setSelectedUserForView(null);
      return true;
    }
    if (selectedAccomForImageEdit) {
      setSelectedAccomForImageEdit(null);
      return true;
    }
    if (showAddAccomModal) {
      setShowAddAccomModal(false);
      setSelectedAccomForEdit(null);
      return true;
    }
    if (showBikePartnerModal) {
      setShowBikePartnerModal(false);
      setSelectedBikePartnerForEdit(null);
      return true;
    }
    if (showFarmMatrixModal) {
      setShowFarmMatrixModal(false);
      return true;
    }
    if (showFarmTicketModal) {
      setShowFarmTicketModal(false);
      setEditingTicketId(null);
      return true;
    }
    if (showParkingManagerModal) {
      setShowParkingManagerModal(false);
      return true;
    }
    if (showHomeCardsModal) {
      setShowHomeCardsModal(false);
      setEditingCard(null);
      return true;
    }
    if (showTownshipModal) {
      setShowTownshipModal(false);
      return true;
    }
    if (showExportModal) {
      setShowExportModal(false);
      return true;
    }
    if (showCustomBroadcastModal) {
      setShowCustomBroadcastModal(false);
      return true;
    }
    if (showAddUserModal) {
      setShowAddUserModal(false);
      return true;
    }
    if (showAddEventModal) {
      setShowAddEventModal(false);
      return true;
    }
    if (showGalleryModal) {
      setShowGalleryModal(false);
      setEditingGalleryId(null);
      return true;
    }
    if (showAddPlaceModal) {
      setShowAddPlaceModal(false);
      setEditingPlaceId(null);
      return true;
    }
    if (isSectionFullPage) {
      setIsSectionFullPage(false);
      return true;
    }
    return false;
  }, [
    editingTickerAlert,
    isSectionFullPage,
    pendingDeleteTickerAlert,
    previewTrackSession,
    selectedAccomForImageEdit,
    selectedHazardModal,
    selectedUserForView,
    showAddAccomModal,
    showAddEventModal,
    showAddPlaceModal,
    showAddUserModal,
    showBikePartnerModal,
    showCustomBroadcastModal,
    showExportModal,
    showFarmMatrixModal,
    showFarmTicketModal,
    showGalleryModal,
    showHomeCardsModal,
    showParkingManagerModal,
    showTownshipModal,
  ]);

  // Capture Escape so child modals/sub-pages close strictly one level at a time
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const handled = handleCloseSubModal();
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleCloseSubModal]);

  const pendingVendorCount = vendorListingsState.filter((v) => v.verificationStatus === 'pending').length;
  const activeIncidentCount = communityHazards.filter((h) => h.status !== 'cleared' && h.active !== false).length;
  const overdueTrailCount = trailSafetySessions.filter((s) => s.status === 'overdue' || Boolean(s.inactivityAlert2Sent)).length;

  const adminNavGroups: Array<{
    groupTitle: string;
    items: Array<{
      id: string;
      label: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      iconClass: string;
      badge?: string | number;
      badgeTone?: string;
      onClick: () => void;
      isActive?: boolean;
    }>;
  }> = [
    {
      groupTitle: 'Analytics & System',
      items: [
        {
          id: 'overview',
          label: 'Overview & KPI Stats',
          subtitle: 'KPI summary & quick actions',
          icon: BarChart3,
          iconClass: 'text-emerald-400',
          onClick: () => openAdminSection('overview'),
          isActive: activeAdminSection === 'overview',
        },
        {
          id: 'visitors',
          label: 'Visitor Counter & Analytics',
          subtitle: 'Live site entries & 7-day trend',
          icon: Globe,
          iconClass: 'text-cyan-400',
          badge: visitorStats.totalVisits,
          badgeTone: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
          onClick: () => openAdminSection('visitors'),
          isActive: activeAdminSection === 'visitors',
        },
        {
          id: 'appearance',
          label: 'Main Page Background',
          subtitle: 'Live theme & backdrop image',
          icon: ImageIcon,
          iconClass: 'text-purple-400',
          onClick: () => openAdminSection('appearance'),
          isActive: activeAdminSection === 'appearance',
        },
        {
          id: 'splash',
          label: 'Splash Screen & Ambient Audio',
          subtitle: 'Entry wallpaper, sound loop & preview',
          icon: Smartphone,
          iconClass: 'text-emerald-400',
          onClick: () => openAdminSection('splash'),
          isActive: activeAdminSection === 'splash',
        },
        {
          id: 'ar_targets',
          label: 'WebAR Stamp Targets',
          subtitle: 'Live MindAR markers, 3D models & star rewards',
          icon: Camera,
          iconClass: 'text-emerald-400',
          onClick: () => openAdminSection('ar_targets'),
          isActive: activeAdminSection === 'ar_targets',
        },
        {
          id: 'partner_cards',
          label: 'Print AR & QR Passport Cards',
          subtitle: 'Printable A5/A4 partner marker & QR check-in cards',
          icon: Printer,
          iconClass: 'text-amber-300',
          onClick: () => openAdminSection('partner_cards'),
          isActive: activeAdminSection === 'partner_cards',
        },
        {
          id: 'payments',
          label: 'RM30 Payment Gateway Notice',
          subtitle: 'Deposit notice & WhatsApp copy',
          icon: CreditCard,
          iconClass: 'text-amber-400',
          onClick: () => openAdminSection('payments'),
          isActive: activeAdminSection === 'payments',
        },
      ],
    },
    {
      groupTitle: 'Safety, Traffic & Alerts',
      items: [
        {
          id: 'trails',
          label: 'Trail Safety Passports',
          subtitle: 'Live hikers & overdue monitor',
          icon: Navigation,
          iconClass: 'text-rose-400',
          badge: overdueTrailCount > 0 ? `${overdueTrailCount} OVERDUE` : trailSafetySessions.length,
          badgeTone:
            overdueTrailCount > 0
              ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
              : 'bg-rose-500/20 text-rose-300 border-rose-500/30',
          onClick: () => openAdminSection('trails'),
          isActive: activeAdminSection === 'trails',
        },
        {
          id: 'ticker',
          label: 'Live Ticker Alerts Manager',
          subtitle: 'Edit or delete camgo_hazards, hazard & traffic alerts',
          icon: Radio,
          iconClass: 'text-amber-400',
          badge: unifiedTickerRows.length,
          badgeTone: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
          onClick: () => openAdminSection('ticker'),
          isActive: activeAdminSection === 'ticker',
        },
        {
          id: 'incidents',
          label: 'Incident & Hazard Moderation',
          subtitle: 'Road alerts & web feed sync',
          icon: ShieldAlert,
          iconClass: 'text-emerald-400',
          badge: activeIncidentCount,
          badgeTone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
          onClick: () => openAdminSection('incidents'),
          isActive: activeAdminSection === 'incidents',
        },
        {
          id: 'broadcast',
          label: 'Live Broadcast Center',
          subtitle: 'Push SOS, weather & notices',
          icon: Activity,
          iconClass: 'text-emerald-400',
          onClick: () => openAdminSection('broadcast'),
          isActive: activeAdminSection === 'broadcast',
        },
        {
          id: 'tomtom',
          label: 'TomTom Traffic Engine',
          subtitle: 'API key & flow telemetry',
          icon: Key,
          iconClass: 'text-emerald-400',
          onClick: () => openAdminSection('tomtom'),
          isActive: activeAdminSection === 'tomtom',
        },
      ],
    },
    {
      groupTitle: 'Users & Verifications',
      items: [
        {
          id: 'users',
          label: 'Registered App Users',
          subtitle: 'Profiles, roles & account edit',
          icon: Users,
          iconClass: 'text-purple-400',
          badge: liveUsers.length,
          badgeTone: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
          onClick: () => openAdminSection('users'),
          isActive: activeAdminSection === 'users',
        },
        {
          id: 'onboarding',
          label: 'SSM Business Verification',
          subtitle: 'Approve badges & bookings',
          icon: Building2,
          iconClass: 'text-emerald-400',
          badge: pendingVendorCount > 0 ? `${pendingVendorCount} pending` : vendorListingsState.length,
          badgeTone:
            pendingVendorCount > 0
              ? 'bg-amber-500/25 text-amber-200 border-amber-400/50'
              : 'bg-stone-800 text-stone-300 border-white/10',
          onClick: () => openAdminSection('onboarding'),
          isActive: activeAdminSection === 'onboarding',
        },
        ...(onOpenVendorDashboard
          ? [
              {
                id: 'vendor-dashboard',
                label: 'Vendor Dashboard',
                subtitle: 'Preview & manage vendor portal',
                icon: Store,
                iconClass: 'text-emerald-400',
                badge: vendorListingsState.length,
                badgeTone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                onClick: () => {
                  setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                  onOpenVendorDashboard();
                },
                isActive: false,
              },
            ]
          : []),
        {
          id: 'chats',
          label: 'Chat History Folders',
          subtitle: 'Date-organized message logs',
          icon: FolderOpen,
          iconClass: 'text-cyan-400',
          onClick: () => openAdminSection('chats'),
          isActive: activeAdminSection === 'chats',
        },
      ],
    },
    {
      groupTitle: 'Directory & Listings',
      items: [
        {
          id: 'places',
          label: 'Directory Places',
          subtitle: 'Farms, dining & attractions',
          icon: MapPin,
          iconClass: 'text-emerald-400',
          badge: places.length,
          badgeTone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
          onClick: () => openAdminSection('places'),
          isActive: activeAdminSection === 'places',
        },
        {
          id: 'stays',
          label: 'Homestays & Stays',
          subtitle: 'Rates, hosts & room status',
          icon: BedDouble,
          iconClass: 'text-emerald-400',
          badge: accommodationListings.length,
          badgeTone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
          onClick: () => openAdminSection('stays'),
          isActive: activeAdminSection === 'stays',
        },
        {
          id: 'bikes',
          label: 'Motorbike & Scooter Rentals',
          subtitle: 'Fleets, packages & WhatsApp',
          icon: Bike,
          iconClass: 'text-cyan-400',
          badge: motorbikePartners.length,
          badgeTone: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
          onClick: () => openAdminSection('bikes'),
          isActive: activeAdminSection === 'bikes',
        },
        {
          id: 'townships',
          label: 'Township Hubs (9)',
          subtitle: 'Clinics, police, restrooms & gas',
          icon: Building2,
          iconClass: 'text-blue-400',
          badge: 9,
          badgeTone: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
          onClick: () => openAdminSection('townships'),
          isActive: activeAdminSection === 'townships',
        },
        {
          id: 'gallery',
          label: 'Photo Gallery',
          subtitle: 'Scenic highlights & uploads',
          icon: ImageIcon,
          iconClass: 'text-cyan-400',
          badge: gallery.length,
          badgeTone: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
          onClick: () => openAdminSection('gallery'),
          isActive: activeAdminSection === 'gallery',
        },
        {
          id: 'tickets',
          label: 'Ticket & Attraction Matrix',
          subtitle: '2026 entry fees & tiered passes',
          icon: Ticket,
          iconClass: 'text-rose-400',
          badge: farmTickets.length,
          badgeTone: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
          onClick: () => openAdminSection('tickets'),
          isActive: activeAdminSection === 'tickets',
        },
        {
          id: 'lingo',
          label: 'Local Lingo & Slang Manager',
          subtitle: 'Manglish, kopitiam & road terms',
          icon: BookOpen,
          iconClass: 'text-amber-400',
          onClick: () => openAdminSection('lingo'),
          isActive: activeAdminSection === 'lingo',
        },
        {
          id: 'classifieds',
          label: 'Classifieds & Jobs',
          subtitle: 'Review & delete community listings',
          icon: Briefcase,
          iconClass: 'text-teal-400',
          badge: classifiedJobs.length,
          badgeTone: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
          onClick: () => openAdminSection('classifieds'),
          isActive: activeAdminSection === 'classifieds',
        },
      ],
    },
    {
      groupTitle: 'Quick Tools & Creators',
      items: [
        {
          id: 'tool-cards',
          label: 'Mobile Glass Cards',
          subtitle: 'Home bento layout editor',
          icon: Smartphone,
          iconClass: 'text-indigo-400',
          onClick: () => setShowHomeCardsModal(true),
        },
        {
          id: 'tool-parking',
          label: 'Parking & EV Hubs',
          subtitle: 'Live bays & EV chargers',
          icon: Car,
          iconClass: 'text-amber-400',
          onClick: () => setShowParkingManagerModal(true),
        },
        {
          id: 'tool-add-place',
          label: 'Add New Place',
          subtitle: 'Create directory listing',
          icon: Plus,
          iconClass: 'text-emerald-400',
          onClick: handleOpenAddPlace,
        },
        {
          id: 'tool-add-gallery',
          label: 'Add Gallery Photo',
          subtitle: 'Upload highland photo',
          icon: Upload,
          iconClass: 'text-cyan-400',
          onClick: handleOpenAddGallery,
        },
        {
          id: 'tool-add-event',
          label: 'Add Event',
          subtitle: 'Post festival or notice',
          icon: Calendar,
          iconClass: 'text-amber-400',
          onClick: () => setShowAddEventModal(true),
        },
        {
          id: 'tool-add-user',
          label: 'Add User',
          subtitle: 'Provision account profile',
          icon: UserPlus,
          iconClass: 'text-purple-400',
          onClick: () => setShowAddUserModal(true),
        },
      ],
    },
  ];

  const activeNavMeta =
    adminNavGroups.flatMap((g) => g.items).find((item) => item.id === activeAdminSection) ||
    adminNavGroups[0].items[0];

  const overviewStatsBlock = (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="rounded-3xl p-5 bg-stone-900/80 border border-white/5">
        <div className="flex items-center justify-between text-stone-400 text-xs mb-2">
          <span>Total Active Users</span>
          <Users className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="text-3xl font-heading font-black text-stone-50">
          {stats.totalUsers.toLocaleString()}
        </div>
      </div>

      <div className="rounded-3xl p-5 bg-stone-900/80 border border-white/5">
        <div className="flex items-center justify-between text-stone-400 text-xs mb-2">
          <span>Highland Page Views</span>
          <Eye className="w-4 h-4 text-cyan-400" />
        </div>
        <div className="text-3xl font-heading font-black text-stone-50">
          {stats.pageViews.toLocaleString()}
        </div>
      </div>

      <div className="rounded-3xl p-5 bg-stone-900/80 border border-white/5">
        <div className="flex items-center justify-between text-stone-400 text-xs mb-2">
          <span>New Signups</span>
          <UserPlus className="w-4 h-4 text-teal-400" />
        </div>
        <div className="text-3xl font-heading font-black text-stone-50">
          +{stats.newSignups}
        </div>
      </div>

      <div className="rounded-3xl p-5 bg-stone-900/80 border border-white/5">
        <div className="flex items-center justify-between text-stone-400 text-xs mb-2">
          <span>Support Tickets</span>
          <Ticket className="w-4 h-4 text-amber-400" />
        </div>
        <div className="text-3xl font-heading font-black text-stone-50">
          {stats.supportTickets}
        </div>
      </div>
    </div>
  );

  const overviewActionsBlock = (
    <div className="p-6 rounded-3xl bg-stone-900/90 border border-emerald-500/20">
      <h4 className="text-base font-bold text-stone-100 mb-4 flex items-center gap-2">
        <Layers className="w-4 h-4 text-emerald-400" />
        <span>Quick Actions &amp; Tools</span>
      </h4>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={handleOpenAddPlace}
          className="p-4 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          <span>Add New Place</span>
        </button>

        <button
          onClick={handleOpenAddGallery}
          className="p-4 rounded-2xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <ImageIcon className="w-5 h-5" />
          <span>Add Gallery Photo</span>
        </button>

        <button
          onClick={() => openAdminSection('townships')}
          className="p-4 rounded-2xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <Building2 className="w-5 h-5" />
          <span>Township Hubs (9)</span>
        </button>

        <button
          onClick={() => setShowAddEventModal(true)}
          className="p-4 rounded-2xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <Calendar className="w-5 h-5" />
          <span>Add Event</span>
        </button>

        <button
          onClick={() => setShowAddUserModal(true)}
          className="p-4 rounded-2xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <Users className="w-5 h-5" />
          <span>Add User</span>
        </button>

        <button
          onClick={() => setShowHomeCardsModal(true)}
          className="p-4 rounded-2xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer shadow-lg"
        >
          <Smartphone className="w-5 h-5 text-indigo-400" />
          <span>Mobile Glass Cards</span>
        </button>

        <button
          onClick={() => setShowFarmTicketModal(true)}
          className="p-4 rounded-2xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer"
        >
          <Ticket className="w-5 h-5" />
          <span>Manage Tickets</span>
        </button>

        <button
          onClick={() => setShowParkingManagerModal(true)}
          className="p-4 rounded-2xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/30 text-amber-300 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer shadow-lg"
        >
          <Car className="w-5 h-5 text-amber-400" />
          <span>Parking &amp; EV Hubs</span>
        </button>

        {onOpenVendorDashboard && (
          <button
            type="button"
            onClick={() => {
              setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
              onOpenVendorDashboard();
            }}
            className="p-4 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 font-bold text-xs flex flex-col items-center gap-2 transition-all cursor-pointer shadow-lg"
          >
            <Store className="w-5 h-5 text-emerald-400" />
            <span>Vendor Dashboard</span>
          </button>
        )}
      </div>
    </div>
  );

  const overviewActivityBlock = (
    <div className="p-5 rounded-3xl bg-stone-900/80 border border-white/5 space-y-4">
      <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
        <Activity className="w-4 h-4 text-emerald-400" />
        <span>Recent Activity Feed</span>
      </h4>
      <div className="space-y-2.5">
        {recentActivities.length === 0 ? (
          <div className="text-xs text-stone-500 italic p-4 text-center bg-stone-950/40 rounded-2xl border border-white/5">
            No recent activity yet. Add places, gallery photos, or events to see live entries here.
          </div>
        ) : (
          recentActivities.map((act, i) => (
            <div
              key={i}
              className="p-3 rounded-2xl bg-stone-950/60 border border-white/5 text-xs flex items-center justify-between gap-2"
            >
              <div className="text-stone-200 font-medium">{act.title}</div>
              <div className="text-[10px] text-stone-500 font-mono shrink-0">{act.time}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className={`fixed inset-0 z-50 flex flex-col overflow-hidden bg-slate-950 ${surfaceAnimClass}`}>
        <FullPageModalBackdrop modalId="admin" />
        <div className={`relative z-10 flex-1 min-h-0 ${!isSectionFullPage ? 'overflow-hidden md:overflow-y-auto' : 'overflow-y-auto'}`}>
        {!isSectionFullPage ? (
          <>
            <AdminMobileCommandSheet
              isAdmin={isAdmin}
              activeTab={mobileCommandTab}
              onChangeTab={setMobileCommandTab}
              stats={stats}
              recentActivities={recentActivities}
              counts={{
                trails: trailSafetySessions.length,
                overdueTrails: overdueTrailCount,
                ticker: unifiedTickerRows.length,
                incidents: activeIncidentCount,
                users: liveUsers.length,
                vendors: vendorListingsState.length,
                pendingVendors: pendingVendorCount,
                places: places.length,
                stays: accommodationListings.length,
                bikes: motorbikePartners.length,
                townships: 9,
                gallery: gallery.length,
                tickets: farmTickets.length,
                jobs: classifiedJobs.length,
                visitors: visitorStats.totalVisits,
              }}
              onOpenSection={(section) => openAdminSection(section as typeof activeAdminSection)}
              onOpenVendorDashboard={
                onOpenVendorDashboard
                  ? () => {
                      setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                      onOpenVendorDashboard();
                    }
                  : undefined
              }
              onExportSync={handleExportData}
              onSignInAdmin={() => {
                void firebaseService.signInWithGoogle(true).then(() => onRefreshData());
              }}
              onExitAdmin={() => {
                void (async () => {
                  if (auth) await auth.signOut();
                  onClose();
                })();
              }}
              onClose={onClose}
              onOpenHomeCards={() => setShowHomeCardsModal(true)}
              onOpenParkingManager={() => setShowParkingManagerModal(true)}
              onAddPlace={handleOpenAddPlace}
              onAddGallery={handleOpenAddGallery}
              onAddEvent={() => setShowAddEventModal(true)}
              onAddUser={() => setShowAddUserModal(true)}
            />
            <div
              className="hidden md:flex min-h-full flex-col items-center justify-start p-3 sm:p-6 py-6 sm:py-10"
              onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
              }}
            >
              <div className="w-full max-w-7xl space-y-5 pb-12 relative shrink-0" onClick={(e) => e.stopPropagation()}>

              {/* Top Navbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-3xl glass-panel bg-stone-900/90 border border-emerald-500/30">
                <div className="flex items-center gap-3">
                  <CamLogo size="md" variant="light" showTagline={false} />
                  <div className="h-6 w-px bg-white/10 hidden sm:block" />
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-400" />
                    <span className="font-heading font-bold text-stone-100 text-lg">
                      Admin Control Room
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {onOpenVendorDashboard && (
                    <button
                      type="button"
                      onClick={() => {
                        setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                        onOpenVendorDashboard();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 text-xs font-bold text-emerald-200 border border-emerald-500/40 transition-colors cursor-pointer"
                    >
                      <Store className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Vendor Dashboard</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openAdminSection('chats')}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-950/60 hover:bg-cyan-900/60 text-xs font-bold text-cyan-300 border border-cyan-500/30 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Chat History Folders</span>
                  </button>

                  <button
                    onClick={handleExportData}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 border border-white/10 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>GitHub / Firebase Sync</span>
                  </button>

                  <a
                    href="/camgo_user_manual.pdf"
                    download="CamGo_User_Manual.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 border border-white/10 transition-colors cursor-pointer"
                    title="Download Official CamGo System & User Manual (PDF)"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-400" />
                    <span>System Manual (PDF)</span>
                  </a>

                  {!isAdmin ? (
                    <button
                      onClick={async () => {
                        await firebaseService.signInWithGoogle(true);
                        onRefreshData();
                      }}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-md shadow-emerald-950 cursor-pointer"
                    >
                      <span>Sign in with Google (Admin)</span>
                    </button>
                  ) : (
                    <button
                      onClick={async () => {
                        if (auth) await auth.signOut();
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-rose-900/40 text-stone-300 hover:text-rose-300 text-xs transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Exit Admin</span>
                    </button>
                  )}

                  <button
                    onClick={onClose}
                    className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
                    aria-label="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Organized 2-Column Layout: Left Functions & Tools Links + Right Overview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column: Categorized Links to All Functions & Tools */}
                <aside className="lg:col-span-4 xl:col-span-3 rounded-3xl bg-stone-900/90 border border-white/10 p-3.5 sm:p-4 space-y-4 shadow-2xl">
                  <div className="px-1.5 pb-2 border-b border-white/10">
                    <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                      Admin Directory
                    </div>
                    <h3 className="text-sm font-heading font-extrabold text-white mt-0.5">
                      Functions &amp; Tools
                    </h3>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      Tap any link below to open it in full page.
                    </p>
                  </div>

                  {adminNavGroups.map((group) => (
                    <div key={group.groupTitle} className="space-y-1.5">
                      <div className="px-2 text-[10px] font-mono font-bold uppercase tracking-wider text-stone-500">
                        {group.groupTitle}
                      </div>
                      <div className="space-y-1">
                        {group.items.map((item) => {
                          const IconComp = item.icon;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={item.onClick}
                              className={`w-full px-3 py-2.5 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer group ${
                                item.isActive
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                                  : 'bg-stone-950/60 hover:bg-stone-800/80 border-white/5 hover:border-emerald-500/30 text-stone-200'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-8 h-8 rounded-xl bg-stone-900 border border-white/10 flex items-center justify-center shrink-0">
                                  <IconComp className={`w-4 h-4 ${item.iconClass}`} />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-stone-100 truncate">
                                    {item.label}
                                  </div>
                                  <div className="text-[10px] text-stone-400 truncate">
                                    {item.subtitle}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.badge !== undefined && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                                      item.badgeTone || 'bg-stone-800 text-stone-300 border-white/10'
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                                <ChevronRight className="w-3.5 h-3.5 text-stone-500 group-hover:text-emerald-400 transition-colors" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </aside>

                {/* Right Column: Clean Overview Summary */}
                <div className="lg:col-span-8 xl:col-span-9 space-y-5">
                  {overviewStatsBlock}
                  {overviewActionsBlock}
                  {overviewActivityBlock}
                </div>
              </div>
            </div>
          </div>
          </>
        ) : (
          <div className="fixed inset-0 z-[55] bg-stone-950 flex flex-col overflow-hidden">
            {/* Full-Page Tool Header */}
            <header className="shrink-0 z-20 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseSubModal();
                  }}
                  className="px-3 py-2 rounded-xl bg-[#10241c] hover:bg-[#173328] text-emerald-300 border border-white/15 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>All Functions &amp; Tools</span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                    Admin Full-Page Workspace
                  </div>
                  <h3 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                    {activeNavMeta.label}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onOpenVendorDashboard && (
                  <button
                    type="button"
                    onClick={() => {
                      setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                      onOpenVendorDashboard();
                    }}
                    className="px-3 py-2 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Store className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="hidden sm:inline">Vendor Dashboard</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseSubModal();
                  }}
                  className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  aria-label="Back to Admin Control Room"
                  title="Back to Admin Control Room"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Scrollable Full-Page Body for Active Link */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 pb-20">
              <div className="max-w-7xl mx-auto space-y-6">
                {activeAdminSection === 'overview' && (
                  <div className="space-y-6">
                    {overviewStatsBlock}
                    {overviewActionsBlock}
                    {overviewActivityBlock}
                  </div>
                )}

                {activeAdminSection === 'visitors' && (
                  /* Website Visitor Counter & Live Entry Analytics */
                  <div className="p-6 rounded-3xl bg-stone-900/95 border border-cyan-500/30 shadow-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 flex items-center justify-center">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-stone-100 flex items-center gap-2">
                    <span>Website Visitor Counter &amp; Entry Analytics</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      LIVE
                    </span>
                  </h4>
                  <p className="text-xs text-stone-400">
                    Real-time tracker of how many visitors entered and checked the CamGo website
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefreshVisitorStats}
                disabled={isRefreshingVisitors}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingVisitors ? 'animate-spin' : ''}`} />
                <span>{isRefreshingVisitors ? 'Refreshing...' : 'Refresh Counter'}</span>
              </button>
            </div>

            {/* 4 Visitor Summary Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-stone-950/80 border border-cyan-500/20">
                <div className="flex items-center justify-between text-[11px] text-stone-400 mb-1">
                  <span>Total Website Visits</span>
                  <Eye className="w-4 h-4 text-cyan-400" />
                </div>
                <div className="text-2xl font-heading font-black text-white">
                  {visitorStats.totalVisits.toLocaleString()}
                </div>
                <div className="text-[10px] text-cyan-400/80 font-mono mt-1">All recorded entries</div>
              </div>

              <div className="p-4 rounded-2xl bg-stone-950/80 border border-emerald-500/20">
                <div className="flex items-center justify-between text-[11px] text-stone-400 mb-1">
                  <span>Unique Visitors</span>
                  <Users className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-heading font-black text-white">
                  {visitorStats.uniqueVisitors.toLocaleString()}
                </div>
                <div className="text-[10px] text-emerald-400/80 font-mono mt-1">Distinct browser IDs</div>
              </div>

              <div className="p-4 rounded-2xl bg-stone-950/80 border border-amber-500/20">
                <div className="flex items-center justify-between text-[11px] text-stone-400 mb-1">
                  <span>Today&apos;s Visitors</span>
                  <TrendingUp className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-2xl font-heading font-black text-white">
                  {visitorStats.todayVisits.toLocaleString()}
                </div>
                <div className="text-[10px] text-amber-400/80 font-mono mt-1">{visitorStats.todayDate} (MYT)</div>
              </div>

              <div className="p-4 rounded-2xl bg-stone-950/80 border border-indigo-500/20">
                <div className="flex items-center justify-between text-[11px] text-stone-400 mb-1">
                  <span>Mobile vs Desktop</span>
                  <Smartphone className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-heading font-black text-white">
                    {visitorStats.mobileVisits}
                  </span>
                  <span className="text-xs text-stone-500">/</span>
                  <span className="text-lg font-heading font-black text-indigo-300">
                    {visitorStats.desktopVisits}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-stone-800 overflow-hidden mt-2 flex">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{
                      width: `${
                        visitorStats.mobileVisits + visitorStats.desktopVisits > 0
                          ? Math.round(
                              (visitorStats.mobileVisits /
                                (visitorStats.mobileVisits + visitorStats.desktopVisits)) *
                                100
                            )
                          : 50
                      }%`,
                    }}
                  />
                  <div className="h-full bg-indigo-400 flex-1" />
                </div>
              </div>
            </div>

            {/* 7-Day Daily Chart & Recent Visitor Check-ins */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Daily Visits Trend */}
              <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-cyan-400" />
                    <span>Daily Visitor Trend (Recent 7 Days)</span>
                  </span>
                  <span className="text-[10px] font-mono text-stone-500">MYT Daily</span>
                </div>
                {(() => {
                  const entries = Object.entries(visitorStats.dailyCounts || {})
                    .sort(([a], [b]) => a.localeCompare(b))
                    .slice(-7);
                  const maxCount = Math.max(1, ...entries.map(([, v]) => Number(v) || 0));
                  if (entries.length === 0) {
                    return (
                      <div className="py-6 text-center text-xs text-stone-500 italic">
                        Visitor trend data will appear as visitors enter the site.
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3">
                      {entries.map(([dateKey, count]) => {
                        const pct = Math.max(10, Math.round(((Number(count) || 0) / maxCount) * 100));
                        return (
                          <div key={dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                            <span className="text-[10px] font-mono font-bold text-cyan-300">{count}</span>
                            <div className="w-full max-w-[28px] bg-stone-800/80 rounded-t-lg flex items-end h-16 overflow-hidden">
                              <div
                                className="w-full bg-gradient-to-t from-cyan-600 to-emerald-400 rounded-t-lg transition-all duration-500"
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[9px] font-mono text-stone-400">
                              {dateKey.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Recent Visitor Check-ins */}
              <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-emerald-400" />
                    <span>Recent Entry Check-ins</span>
                  </span>
                  <span className="text-[10px] font-mono text-stone-500">
                    Latest {Math.min(visitorStats.recentVisits.length, 30)}
                  </span>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {visitorStats.recentVisits.length === 0 ? (
                    <div className="py-6 text-center text-xs text-stone-500 italic">
                      No recent entries logged yet.
                    </div>
                  ) : (
                    visitorStats.recentVisits.slice(0, 12).map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-900/90 border border-white/5 text-[11px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {entry.device === 'Mobile' ? (
                            <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          )}
                          <span className="font-mono text-stone-300 truncate">
                            {entry.userName || entry.visitorId}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[9px] font-mono text-stone-400 shrink-0">
                            {entry.userRole || 'guest'}
                          </span>
                          {entry.isUniqueNew && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold shrink-0">
                              NEW
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-stone-400 shrink-0">
                          {new Date(entry.timestamp).toLocaleTimeString('en-MY', {
                            timeZone: 'Asia/Kuala_Lumpur',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* User Browsing & Origin Location Analytics (Anonymous + Registered) */}
            {(() => {
              const allRecords = visitorAnalyticsRecords;
              const registeredCount = allRecords.filter((r) => r.userType === 'registered').length;
              const anonymousCount = allRecords.filter((r) => r.userType === 'anonymous').length;
              const uniqueOriginsCount = new Set(
                allRecords.map((r) => r.locationLabel).filter(Boolean)
              ).size;

              const q = visitorSearchQuery.trim().toLowerCase();
              const filteredRecords = allRecords.filter((r) => {
                if (visitorFilterType !== 'all' && r.userType !== visitorFilterType) return false;
                if (!q) return true;
                return (
                  (r.userName || '').toLowerCase().includes(q) ||
                  (r.userEmail || '').toLowerCase().includes(q) ||
                  (r.userId || '').toLowerCase().includes(q) ||
                  (r.visitorId || '').toLowerCase().includes(q) ||
                  (r.locationLabel || '').toLowerCase().includes(q) ||
                  (r.city || '').toLowerCase().includes(q) ||
                  (r.country || '').toLowerCase().includes(q) ||
                  (r.section || '').toLowerCase().includes(q)
                );
              });

              const originCountsMap = new Map<string, number>();
              const sectionCountsMap = new Map<string, number>();
              filteredRecords.forEach((r) => {
                const origin = r.locationLabel || 'Unknown';
                originCountsMap.set(origin, (originCountsMap.get(origin) || 0) + 1);
                const sec = r.section || 'home';
                sectionCountsMap.set(sec, (sectionCountsMap.get(sec) || 0) + 1);
              });

              const topOrigins = Array.from(originCountsMap.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 6);
              const topSections = Array.from(sectionCountsMap.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 6);

              return (
                <div className="space-y-4 pt-2 border-t border-white/10">
                  {/* Browsing Filter Controls */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <h5 className="text-sm font-bold text-white flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-400" />
                        <span>User Browsing &amp; Location Origin Trends</span>
                      </h5>
                      <p className="text-[11px] text-stone-400">
                        Tracks who is browsing (registered account or anonymous session), approximate origin, section visited, and MYT timestamp.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'all', label: `All (${allRecords.length})` },
                          { id: 'registered', label: `Registered (${registeredCount})` },
                          { id: 'anonymous', label: `Anonymous (${anonymousCount})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setVisitorFilterType(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            visitorFilterType === tab.id
                              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                              : 'bg-stone-950/70 border-white/10 text-stone-400 hover:text-white'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={visitorSearchQuery}
                          onChange={(e) => setVisitorSearchQuery(e.target.value)}
                          placeholder="Filter user, city, section..."
                          className="pl-8 pr-3 py-1.5 rounded-xl bg-stone-950 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-cyan-400 w-48 sm:w-56"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Origin & Section Trends Breakdown */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                          <Globe className="w-4 h-4 text-emerald-400" />
                          <span>Top Visitor Origins ({uniqueOriginsCount} distinct)</span>
                        </span>
                        <span className="text-[10px] font-mono text-stone-500">
                          {filteredRecords.length} events
                        </span>
                      </div>
                      {topOrigins.length === 0 ? (
                        <p className="text-xs text-stone-500 italic py-4 text-center">
                          No origin data recorded for current filter.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {topOrigins.map(([origin, count]) => {
                            const pct = Math.max(
                              6,
                              Math.round((count / Math.max(1, filteredRecords.length)) * 100)
                            );
                            return (
                              <div key={origin} className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-stone-200 font-medium truncate pr-2">
                                    {origin}
                                  </span>
                                  <span className="font-mono text-emerald-300 font-bold shrink-0">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                          <Activity className="w-4 h-4 text-cyan-400" />
                          <span>Most Visited Sections &amp; Features</span>
                        </span>
                        <span className="text-[10px] font-mono text-stone-500">Section Share</span>
                      </div>
                      {topSections.length === 0 ? (
                        <p className="text-xs text-stone-500 italic py-4 text-center">
                          No section browsing events logged yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {topSections.map(([sectionName, count]) => {
                            const pct = Math.max(
                              6,
                              Math.round((count / Math.max(1, filteredRecords.length)) * 100)
                            );
                            return (
                              <div key={sectionName} className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-stone-200 font-medium truncate pr-2 capitalize">
                                    {sectionName}
                                  </span>
                                  <span className="font-mono text-cyan-300 font-bold shrink-0">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-cyan-500 to-indigo-400 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Detailed Visitor Activity Log */}
                  <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-200 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-cyan-400" />
                        <span>Live Visitor Browsing Activity ({filteredRecords.length})</span>
                      </span>
                      <span className="text-[10px] font-mono text-stone-500">Latest first</span>
                    </div>

                    {filteredRecords.length === 0 ? (
                      <div className="py-6 text-center text-xs text-stone-500 italic">
                        No browsing records match this filter yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-96 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-stone-950 z-10">
                            <tr className="border-b border-white/10 text-stone-400">
                              <th className="py-2 pr-3">Visitor / User</th>
                              <th className="py-2 pr-3">Type</th>
                              <th className="py-2 pr-3">Origin / Location</th>
                              <th className="py-2 pr-3">Section Visited</th>
                              <th className="py-2 pr-3">Device</th>
                              <th className="py-2 text-right">Time (MYT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {filteredRecords.slice(0, 100).map((rec) => (
                              <tr key={rec.id} className="hover:bg-white/5">
                                <td className="py-2.5 pr-3">
                                  <div className="font-bold text-stone-100">
                                    {rec.userType === 'registered'
                                      ? rec.userName || 'Registered Member'
                                      : 'Anonymous Visitor'}
                                  </div>
                                  <div className="text-[10px] font-mono text-stone-400 truncate max-w-[180px]">
                                    {rec.userEmail || rec.userId || rec.visitorId}
                                  </div>
                                </td>
                                <td className="py-2.5 pr-3">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      rec.userType === 'registered'
                                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                        : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                                    }`}
                                  >
                                    {rec.userType === 'registered' ? 'Registered' : 'Anonymous'}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-3">
                                  <div className="text-stone-200 font-medium">
                                    {rec.locationLabel || 'Unknown'}
                                  </div>
                                  {typeof rec.lat === 'number' && typeof rec.lng === 'number' && (
                                    <div className="text-[10px] font-mono text-emerald-400">
                                      {rec.lat.toFixed(4)}, {rec.lng.toFixed(4)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <span className="px-2 py-0.5 rounded-lg bg-stone-900 border border-white/10 text-cyan-300 font-medium capitalize">
                                    {rec.section}
                                  </span>
                                </td>
                                <td className="py-2.5 pr-3 text-stone-300">
                                  <span className="inline-flex items-center gap-1">
                                    {rec.device === 'Mobile' ? (
                                      <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                                    ) : (
                                      <Monitor className="w-3.5 h-3.5 text-indigo-400" />
                                    )}
                                    <span>{rec.device}</span>
                                  </span>
                                </td>
                                <td className="py-2.5 text-right font-mono text-[11px] text-stone-400 whitespace-nowrap">
                                  {new Date(rec.timestamp).toLocaleString('en-MY', {
                                    timeZone: 'Asia/Kuala_Lumpur',
                                    month: 'short',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
          )}

          {activeAdminSection === 'classifieds' && (
            <div className="p-5 sm:p-6 rounded-3xl bg-stone-900/95 border border-teal-500/30 shadow-2xl space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-teal-500/20 text-teal-400 border border-teal-500/30 flex items-center justify-center">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-stone-100">
                      Classifieds &amp; Community Listings ({classifiedJobs.length})
                    </h4>
                    <p className="text-xs text-stone-400">
                      Inspect posted jobs, rooms, services, and items — permanently delete outdated or spam listings with instant Firestore sync.
                    </p>
                  </div>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={classifiedSearchQuery}
                    onChange={(e) => setClassifiedSearchQuery(e.target.value)}
                    placeholder="Search title, company, township..."
                    className="pl-8 pr-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-teal-400 w-full sm:w-64"
                  />
                </div>
              </div>

              {(() => {
                const q = classifiedSearchQuery.trim().toLowerCase();
                const visibleJobs = classifiedJobs.filter((j) => {
                  if (!q) return true;
                  return (
                    j.title.toLowerCase().includes(q) ||
                    j.company.toLowerCase().includes(q) ||
                    j.township.toLowerCase().includes(q) ||
                    j.type.toLowerCase().includes(q) ||
                    (j.authorName || '').toLowerCase().includes(q) ||
                    (j.authorEmail || '').toLowerCase().includes(q)
                  );
                });

                if (visibleJobs.length === 0) {
                  return (
                    <div className="py-10 text-center rounded-2xl bg-stone-950/60 border border-white/5 text-xs text-stone-500 italic">
                      No classified listings found.
                    </div>
                  );
                }

                return (
                  <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
                    {visibleJobs.map((job) => {
                      const isConfirming = confirmDeleteJobId === job.id;
                      const isDeleting = deletingJobId === job.id;
                      return (
                        <div
                          key={job.id}
                          className="p-4 rounded-2xl bg-stone-950/75 border border-white/10 hover:border-teal-500/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-500/30 text-[10px] font-bold text-teal-300">
                                {job.type || job.category || 'Classified'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-stone-800 text-[10px] font-mono text-stone-300">
                                {job.township}
                              </span>
                              <span className="text-[10px] font-mono text-stone-500">
                                {job.postedDate}
                              </span>
                            </div>

                            <h5 className="text-sm font-bold text-white leading-snug">
                              {job.title}
                            </h5>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
                              <span className="text-emerald-300 font-semibold">{job.salary}</span>
                              <span>• {job.company}</span>
                              <span>• Contact: {job.contact}</span>
                              {(job.authorName || job.authorEmail) && (
                                <span>
                                  • Poster: {job.authorName || job.authorEmail}
                                </span>
                              )}
                            </div>

                            {job.description && (
                              <p className="text-xs text-stone-400 line-clamp-2 pt-0.5">
                                {job.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {!isConfirming ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteJobId(job.id)}
                                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-rose-950/80 border border-rose-500/40">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteClassifiedListing(job)}
                                  className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  {isDeleting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteJobId(null)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {activeAdminSection === 'splash' && (
            <div className="space-y-6">
              <AdminSplashAudioManager language={language} onActivityLog={addActivity} />
            </div>
          )}

          {activeAdminSection === 'ar_targets' && isAdmin && (
            <div className="space-y-6">
              <ArTargetsAdminPanel adminUid={currentUser?.uid} lang={language} />
            </div>
          )}

          {activeAdminSection === 'partner_cards' && isAdmin && (
            <div className="space-y-6">
              <VendorDisplayCardGenerator
                places={places}
                vendors={vendorListingsState}
                language={language}
              />
            </div>
          )}

          {activeAdminSection === 'lingo' && (
            <div className="space-y-6">
              <AdminLocalLingoManager language={language} onActivityLog={addActivity} />
            </div>
          )}

          {activeAdminSection === 'appearance' && (
          <div className="space-y-6">
            {/* Quick Shortcut to Splash Screen & Ambient Audio */}
            <div className="p-4 rounded-2xl bg-emerald-950/35 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-white">
                    Looking for Splash Screen &amp; Ambient Audio?
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Manage entry wallpaper, ambient .mp3/.ogg loop, and live mobile preview.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openAdminSection('splash')}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Open Splash &amp; Audio</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Full-Page Pop-Up Background Manager (Global + Per-Modal Firestore Sync) */}
            <AdminModalBackgroundManager onActivityLog={addActivity} />

            {/* Visual & Background Customization (3 Dedicated Slots) */}
            <div className="p-6 rounded-3xl bg-stone-900/95 border border-emerald-500/35 shadow-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-stone-100 flex items-center gap-2 flex-wrap">
                      <span>Visual &amp; Background Customization</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-bold text-emerald-300">
                        REAL-TIME SYNC
                      </span>
                    </h4>
                    <p className="text-xs text-stone-400">
                      Upload JPG, PNG, or WEBP images via file picker or drag-and-drop. Images are automatically compressed client-side before saving.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {(
                  [
                    {
                      key: 'headerBackgroundUrl' as const,
                      title: 'Main App Header Background',
                      subtitle: 'Top mobile & desktop hero backdrop',
                      defaultPreview: '/assets/aistudio/explore_c7c5621e.jpg',
                      previewLabel: 'Explore The Highlands',
                      badgeLabel: 'HEADER HERO',
                      accentBorder: 'border-teal-500/35',
                      accentBadge: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
                      icon: <Monitor className="w-4 h-4 text-teal-400 shrink-0" />,
                    },
                    {
                      key: 'directoryCardBgUrl' as const,
                      title: 'Directory Card Background',
                      subtitle: 'Featured Directory shortcut card on home',
                      defaultPreview: '/assets/aistudio/explore_c7c5621e.jpg',
                      previewLabel: 'Directory',
                      badgeLabel: 'DIRECTORY CARD',
                      accentBorder: 'border-lime-500/35',
                      accentBadge: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
                      icon: <MapPin className="w-4 h-4 text-lime-400 shrink-0" />,
                    },
                    {
                      key: 'highlandTownshipsBgUrl' as const,
                      title: 'Highland Townships Card Background',
                      subtitle: 'Background image/URL for Highland Townships cards in Explore Directory',
                      defaultPreview: '/assets/aistudio/explore_c7c5621e.jpg',
                      previewLabel: 'Highland Townships',
                      badgeLabel: 'TOWNSHIPS CARD',
                      accentBorder: 'border-emerald-500/35',
                      accentBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      icon: <Layers className="w-4 h-4 text-emerald-400 shrink-0" />,
                    },
                    {
                      key: 'verifiedStaysBgUrl' as const,
                      title: 'Verified Stays Card Background',
                      subtitle: 'Home screen Verified Stays shortcut card',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=900&q=80',
                      previewLabel: 'Verified Stays',
                      badgeLabel: 'STAY CARD',
                      accentBorder: 'border-emerald-500/35',
                      accentBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      icon: <BedDouble className="w-4 h-4 text-emerald-400 shrink-0" />,
                    },
                    {
                      key: 'motorbikeRentalsBgUrl' as const,
                      title: 'Motorbike Rentals Card Background',
                      subtitle: 'Home screen Motorbike Rentals shortcut card',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=900&q=80',
                      previewLabel: 'Motorbike Rentals',
                      badgeLabel: 'RENTAL CARD',
                      accentBorder: 'border-cyan-500/35',
                      accentBadge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
                      icon: <Bike className="w-4 h-4 text-cyan-400 shrink-0" />,
                    },
                    {
                      key: 'scan2PayQrUrl' as const,
                      title: 'Scan2Pay @ Cameron Highlands QR Poster',
                      subtitle: 'MDCH QR Parkir modal poster (Upload QR image or paste URL)',
                      defaultPreview: bundledScan2PayPoster,
                      previewLabel: 'Scan2Pay @ Cameron Highlands',
                      badgeLabel: 'SCAN2PAY QR',
                      accentBorder: 'border-sky-500/35',
                      accentBadge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
                      icon: <QrCode className="w-4 h-4 text-sky-400 shrink-0" />,
                    },
                  ] as const
                ).map((slot) => {
                  const draftUrl = visualBgDrafts[slot.key] || '';
                  const savedUrl = savedVisualBgs[slot.key] || '';
                  const hasCustomSaved = Boolean(savedUrl.trim());
                  const isDirty = draftUrl.trim() !== savedUrl.trim();
                  const isUploading = slotUploading[slot.key];
                  const isSaving = slotSaving[slot.key];
                  const isDragging = slotDragOver[slot.key];
                  const status = slotStatus[slot.key];

                  return (
                    <div
                      key={slot.key}
                      className={`rounded-2xl bg-stone-950/85 border ${slot.accentBorder} p-4 flex flex-col justify-between gap-3.5 shadow-xl`}
                    >
                      {/* Slot Header */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {slot.icon}
                            <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                              {slot.title}
                            </h5>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border shrink-0 ${slot.accentBadge}`}
                          >
                            {isDirty ? 'UNSAVED' : hasCustomSaved ? 'CUSTOM LIVE' : 'DEFAULT'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-400">{slot.subtitle}</p>
                      </div>

                      {/* Live Thumbnail Preview */}
                      <div className="relative h-32 rounded-xl overflow-hidden border border-white/15 bg-stone-900">
                        <img
                          src={safeSrc(draftUrl, slot.defaultPreview)}
                          alt={slot.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-b from-stone-950/70 via-stone-950/35 to-stone-950/90 flex flex-col justify-between p-2.5">
                          <span className="self-start px-2 py-0.5 rounded-md bg-stone-950/80 border border-white/15 text-[9.5px] font-mono font-bold text-stone-200">
                            {draftUrl ? 'Live Custom Preview' : 'Default Preview'}
                          </span>
                          <span className="text-xs font-extrabold text-white drop-shadow">
                            {slot.previewLabel}
                          </span>
                        </div>
                      </div>

                      {/* Drag & Drop + File Picker Upload Zone */}
                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: true }));
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: false }));
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: false }));
                          const droppedFile = e.dataTransfer?.files?.[0];
                          if (droppedFile) {
                            handleVisualBgFile(slot.key, droppedFile);
                          }
                        }}
                        className={`min-h-[74px] rounded-xl border-2 border-dashed px-3 py-2.5 flex flex-col items-center justify-center text-center gap-1 cursor-pointer transition-all ${
                          isDragging
                            ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/15 hover:border-emerald-400/50 bg-stone-900/70 hover:bg-stone-900 text-stone-300'
                        }`}
                      >
                        {isUploading ? (
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Compressing &amp; uploading...</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-stone-100">
                              <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>Drop JPG/PNG/WEBP or Click to Upload</span>
                            </div>
                            <span className="text-[10px] text-stone-400">
                              Auto-compressed for instant Firestore &amp; Storage sync
                            </span>
                          </>
                        )}
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={isUploading || isSaving}
                          onChange={(e) => {
                            const picked = e.target.files?.[0];
                            if (picked) {
                              handleVisualBgFile(slot.key, picked);
                            }
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      {/* Optional Direct Image URL Input */}
                      <input
                        type="url"
                        value={draftUrl}
                        onChange={(e) =>
                          setVisualBgDrafts((prev) => ({ ...prev, [slot.key]: e.target.value }))
                        }
                        placeholder="Or paste custom image URL (https://...)"
                        className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-[11px] text-stone-100 outline-none focus:border-emerald-500/50"
                      />

                      {/* Inline Feedback Status */}
                      {status && (
                        <div
                          className={`p-2 rounded-xl border text-[11px] font-medium flex items-start gap-1.5 ${
                            status.type === 'error'
                              ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                              : status.type === 'info'
                              ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
                              : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                          }`}
                        >
                          {status.type === 'error' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          )}
                          <span>{status.text}</span>
                        </div>
                      )}

                      {/* Individual Save / Apply & Reset to Default Buttons */}
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isUploading || isSaving}
                          onClick={() => handleSaveVisualBgSlot(slot.key, slot.title)}
                          className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save / Apply</span>
                        </button>

                        <button
                          type="button"
                          disabled={isUploading || isSaving || (!draftUrl && !hasCustomSaved)}
                          onClick={() => handleResetVisualBgSlot(slot.key, slot.title)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                          title="Reset slot to default"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Explore Cards Background Image Manager (File Upload + URL Paste) */}
            <div className="p-6 rounded-3xl bg-stone-900/95 border border-cyan-500/35 shadow-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/35 flex items-center justify-center shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-stone-100 flex items-center gap-2 flex-wrap">
                      <span>Explore Cards Background Image Manager</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-300">
                        4 EXPLORE CARDS
                      </span>
                    </h4>
                    <p className="text-xs text-stone-400">
                      Upload a local image file (JPG, PNG, WEBP with automatic compression) or paste a direct image URL for each card in the Explore grid.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {(
                  [
                    {
                      key: 'exploreWeatherBgUrl' as const,
                      title: 'Weather Card',
                      subtitle: 'Explore Card 1 · Weather forecast',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=800&q=80',
                      previewLabel: 'Weather',
                      accentBorder: 'border-cyan-500/35',
                      accentBadge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
                      icon: <CloudRain className="w-4 h-4 text-cyan-400 shrink-0" />,
                    },
                    {
                      key: 'exploreNoticeAlertBgUrl' as const,
                      title: 'Notice / Alert Card',
                      subtitle: 'Explore Card 2 · Road & weather updates',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=900&q=80',
                      previewLabel: 'Notice / Alert',
                      accentBorder: 'border-rose-500/35',
                      accentBadge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
                      icon: <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />,
                    },
                    {
                      key: 'exploreHighlandMapsBgUrl' as const,
                      title: 'Highland Maps Card',
                      subtitle: 'Explore Card 3 · Interactive GPS map',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1200&q=80',
                      previewLabel: 'Highland Maps',
                      accentBorder: 'border-emerald-500/35',
                      accentBadge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      icon: <Navigation className="w-4 h-4 text-emerald-400 shrink-0" />,
                    },
                    {
                      key: 'exploreItineraryBgUrl' as const,
                      title: 'Itinerary Card',
                      subtitle: 'Explore Card 4 · Smart trip planner',
                      defaultPreview:
                        'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=600&q=80',
                      previewLabel: 'Itinerary',
                      accentBorder: 'border-amber-500/35',
                      accentBadge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                      icon: <Calendar className="w-4 h-4 text-amber-400 shrink-0" />,
                    },
                  ] as const
                ).map((slot) => {
                  const draftUrl = visualBgDrafts[slot.key] || '';
                  const savedUrl = savedVisualBgs[slot.key] || '';
                  const hasCustomSaved = Boolean(savedUrl.trim());
                  const isDirty = draftUrl.trim() !== savedUrl.trim();
                  const isUploading = slotUploading[slot.key];
                  const isSaving = slotSaving[slot.key];
                  const isDragging = slotDragOver[slot.key];
                  const status = slotStatus[slot.key];

                  return (
                    <div
                      key={slot.key}
                      className={`rounded-2xl bg-stone-950/85 border ${slot.accentBorder} p-4 flex flex-col justify-between gap-3 shadow-xl`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {slot.icon}
                            <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                              {slot.title}
                            </h5>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border shrink-0 ${slot.accentBadge}`}
                          >
                            {isDirty ? 'UNSAVED' : hasCustomSaved ? 'CUSTOM LIVE' : 'DEFAULT'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-400 truncate">{slot.subtitle}</p>
                      </div>

                      {/* Live Thumbnail Preview with Dark Overlay */}
                      <div className="relative h-32 rounded-xl overflow-hidden border border-white/15 bg-stone-900">
                        <img
                          src={safeSrc(draftUrl, slot.defaultPreview)}
                          alt={slot.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/35 to-stone-950/45 flex flex-col justify-between p-2.5">
                          <span className="self-start px-2 py-0.5 rounded-md bg-stone-950/80 border border-white/15 text-[9.5px] font-mono font-bold text-stone-200">
                            {draftUrl ? 'Live Custom Preview' : 'Default Preview'}
                          </span>
                          <span className="text-xs font-extrabold text-white drop-shadow">
                            {slot.previewLabel}
                          </span>
                        </div>
                      </div>

                      {/* Upload Image File (Local Picker / Drag-and-Drop) */}
                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: true }));
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: false }));
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setSlotDragOver((prev) => ({ ...prev, [slot.key]: false }));
                          const droppedFile = e.dataTransfer?.files?.[0];
                          if (droppedFile) {
                            handleVisualBgFile(slot.key, droppedFile);
                          }
                        }}
                        className={`min-h-[68px] rounded-xl border-2 border-dashed px-3 py-2 flex flex-col items-center justify-center text-center gap-1 cursor-pointer transition-all ${
                          isDragging
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                            : 'border-white/15 hover:border-cyan-400/50 bg-stone-900/70 hover:bg-stone-900 text-stone-300'
                        }`}
                      >
                        {isUploading ? (
                          <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Compressing...</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-stone-100">
                              <Upload className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                              <span>Upload Image File</span>
                            </div>
                            <span className="text-[10px] text-stone-400">
                              JPG, PNG, WEBP · Auto-compressed
                            </span>
                          </>
                        )}
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={isUploading || isSaving}
                          onChange={(e) => {
                            const picked = e.target.files?.[0];
                            if (picked) {
                              handleVisualBgFile(slot.key, picked);
                            }
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      {/* Direct Image URL Paste Input */}
                      <div>
                        <label className="block text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1">
                          Paste Image URL
                        </label>
                        <input
                          type="url"
                          value={draftUrl}
                          onChange={(e) =>
                            setVisualBgDrafts((prev) => ({ ...prev, [slot.key]: e.target.value }))
                          }
                          placeholder="https://i.ibb.co/... or direct image URL"
                          className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-[11px] text-stone-100 outline-none focus:border-cyan-500/50"
                        />
                      </div>

                      {status && (
                        <div
                          className={`p-2 rounded-xl border text-[11px] font-medium flex items-start gap-1.5 ${
                            status.type === 'error'
                              ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                              : status.type === 'info'
                              ? 'bg-cyan-950/50 border-cyan-500/40 text-cyan-200'
                              : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                          }`}
                        >
                          {status.type === 'error' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          ) : (
                            <CheckCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          )}
                          <span>{status.text}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isUploading || isSaving}
                          onClick={() => handleSaveVisualBgSlot(slot.key, slot.title)}
                          className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-stone-950 font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save / Apply</span>
                        </button>

                        <button
                          type="button"
                          disabled={isUploading || isSaving || (!draftUrl && !hasCustomSaved)}
                          onClick={() => handleResetVisualBgSlot(slot.key, slot.title)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                          title="Reset to default image"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Existing Main Page Background Customizer */}
            <div className="p-6 rounded-3xl bg-stone-900/95 border border-purple-500/30 shadow-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-stone-100 flex items-center gap-2">
                      <span>Main Page Background Customizer</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-[10px] font-mono font-bold text-purple-300">
                        LIVE THEME
                      </span>
                    </h4>
                    <p className="text-xs text-stone-400">
                      Upload or paste an image URL to instantly set the main page background across all visitors.
                    </p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveMainPageBg} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-8 space-y-1.5">
                    <label className="text-xs font-bold text-stone-300 block">
                      Background Image URL
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={adminMainBgUrl}
                        onChange={(e) => setAdminMainBgUrl(e.target.value)}
                        placeholder="https://images.unsplash.com/... or upload image"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-stone-950 border border-white/10 text-xs text-stone-100 outline-none focus:border-purple-500/50"
                      />
                      <label className="px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer transition-colors shrink-0">
                        <Upload className="w-3.5 h-3.5 text-purple-400" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleImageUpload(e, (url) => setAdminMainBgUrl(url))}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="md:col-span-4 flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSavingMainBg}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-purple-950 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all"
                    >
                      {isSavingMainBg ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>Save Background</span>
                    </button>
                    {adminMainBgUrl && (
                      <button
                        type="button"
                        onClick={handleResetMainPageBg}
                        className="py-2.5 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold border border-white/10 cursor-pointer transition-colors"
                        title="Reset to default background"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {adminMainBgUrl && (
                  <div className="pt-2">
                    <span className="text-[10px] uppercase font-bold text-stone-500 block mb-1">
                      Live Background Preview
                    </span>
                    <div className="relative w-full h-32 rounded-2xl overflow-hidden border border-purple-500/30">
                      <img
                        src={safeSrc(adminMainBgUrl, DEFAULT_PLACE_IMAGE)}
                        alt="Background Preview"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-stone-950/60 backdrop-blur-[1px] flex items-center justify-center">
                        <span className="px-3 py-1 rounded-full bg-stone-900/80 text-stone-200 text-xs font-bold border border-white/10">
                          Dark Overlay Applied on Main Page
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {mainBgStatus && (
                  <div className="p-3 rounded-xl bg-purple-950/50 border border-purple-500/40 text-xs text-purple-200 font-medium">
                    {mainBgStatus}
                  </div>
                )}
              </form>
            </div>
          </div>
          )}

          {activeAdminSection === 'payments' && (
          /* RM30 Deposit Payment Gateway Notice Toggle */
          <div className="p-6 rounded-3xl bg-stone-900/95 border border-amber-500/35 shadow-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-stone-100 flex items-center gap-2 flex-wrap">
                    <span>RM30 Deposit Payment Gateway Notice</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                        gatewayNotice.enabled
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      }`}
                    >
                      {gatewayNotice.enabled ? 'NOTICE ON (GATEWAY PAUSED)' : 'NOTICE OFF (GATEWAY ACTIVE)'}
                    </span>
                  </h4>
                  <p className="text-xs text-stone-400">
                    Toggle the &quot;Temporarily Not Available at the Moment&quot; notice on Section 3 (Select Payment Gateway for RM30 Deposit).
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isSavingGatewayNotice}
                onClick={() => handleToggleGatewayNotice(!gatewayNotice.enabled)}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 border transition-all cursor-pointer disabled:opacity-50 ${
                  gatewayNotice.enabled
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/50 shadow-lg shadow-emerald-950/60'
                    : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400/50 shadow-lg shadow-amber-950/60'
                }`}
              >
                {isSavingGatewayNotice ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : gatewayNotice.enabled ? (
                  <CheckCircle className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>
                  {gatewayNotice.enabled
                    ? 'Turn OFF Notice (Enable Payment)'
                    : 'Turn ON Unavailable Notice'}
                </span>
              </button>
            </div>

            <form onSubmit={handleSaveGatewayNoticeText} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-stone-300 block">Notice Heading</label>
                  <input
                    type="text"
                    value={gatewayNotice.title}
                    onChange={(e) => setGatewayNotice((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder={DEFAULT_PAYMENT_GATEWAY_NOTICE.title}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500/50"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-stone-300 block">Notice Details</label>
                  <input
                    type="text"
                    value={gatewayNotice.message}
                    onChange={(e) => setGatewayNotice((prev) => ({ ...prev, message: e.target.value }))}
                    placeholder={DEFAULT_PAYMENT_GATEWAY_NOTICE.message}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500/50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={isSavingGatewayNotice}
                  className="py-2 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-bold text-xs border border-white/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-amber-400" />
                  <span>Save Notice Text</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingGatewayNotice}
                  onClick={() =>
                    setGatewayNotice((prev) => ({
                      ...prev,
                      title: DEFAULT_PAYMENT_GATEWAY_NOTICE.title,
                      message: DEFAULT_PAYMENT_GATEWAY_NOTICE.message,
                    }))
                  }
                  className="py-2 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 text-stone-400 hover:text-stone-200 font-bold text-xs border border-white/10 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Text</span>
                </button>
              </div>

              {gatewayNoticeFeedback && (
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 font-medium">
                  {gatewayNoticeFeedback}
                </div>
              )}
            </form>

            {/* Select Payment Gateway for RM30 Deposit — QR Code Management */}
            <div className="pt-5 border-t border-stone-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-stone-100">
                      Select Payment Gateway for RM30 Deposit — QR Code Image
                    </h4>
                    <p className="text-xs text-stone-400">
                      Upload a default DuitNow / Bank QR or assign a specific QR Code to any homestay vendor. Guests see this scannable QR in Section 3.
                    </p>
                  </div>
                </div>
              </div>

              {adminQrFeedback && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 font-medium">
                  {adminQrFeedback}
                </div>
              )}

              {/* Platform Default QR Card */}
              <div className="p-4 rounded-2xl bg-stone-950/90 border border-stone-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  {safeSrc(gatewayNotice.paymentQrUrl) ? (
                    <div className="p-1.5 bg-white rounded-xl shrink-0 border border-stone-700">
                      <img
                        src={safeSrc(gatewayNotice.paymentQrUrl)}
                        alt="Platform Default Deposit QR"
                        className="w-20 h-20 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-stone-900 border border-dashed border-stone-700 flex items-center justify-center text-stone-500 shrink-0">
                      <QrCode className="w-7 h-7" />
                    </div>
                  )}
                  <div className="space-y-1 min-w-0">
                    <span className="text-xs font-bold text-white block">
                      Platform Default RM30 Deposit QR Code
                    </span>
                    <span className="text-[11px] text-stone-400 block">
                      Shown whenever a homestay unit has not uploaded its own custom QR code (compressed &le;400px, &lt;150KB).
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow">
                    {isUploadingAdminQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{gatewayNotice.paymentQrUrl ? 'Replace Default QR' : 'Upload Default QR'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={isUploadingAdminQr}
                      className="hidden"
                      onChange={handleUploadPlatformDepositQr}
                    />
                  </label>
                  {gatewayNotice.paymentQrUrl && (
                    <button
                      type="button"
                      disabled={isUploadingAdminQr}
                      onClick={handleRemovePlatformDepositQr}
                      className="px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/35 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Per-Vendor Homestay QR Assignment */}
              <div className="p-4 rounded-2xl bg-stone-950/90 border border-stone-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">
                    Per-Vendor / Homestay Deposit QR Code Override
                  </span>
                  <span className="text-[10px] font-mono text-stone-400">
                    {vendorListingsState.filter((v) => v.category === 'accommodation' || String(v.subCategory || '').includes('homestay')).length} Stays Vendors
                  </span>
                </div>

                {(() => {
                  const stayVendors = vendorListingsState.filter(
                    (v) =>
                      v.category === 'accommodation' ||
                      String(v.subCategory || '').startsWith('realestate_') ||
                      String(v.subCategory || '').includes('homestay')
                  );
                  const activeQrVendor =
                    stayVendors.find((v) => v.id === selectedQrVendorId) || stayVendors[0] || null;

                  if (!activeQrVendor) {
                    return (
                      <p className="text-xs text-stone-500 italic">
                        No accommodation/homestay vendors registered yet.
                      </p>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      <select
                        value={activeQrVendor.id}
                        onChange={(e) => setSelectedQrVendorId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-stone-700 text-xs text-white font-semibold cursor-pointer"
                      >
                        {stayVendors.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.businessName} ({v.township}) {v.paymentQrUrl ? '✓ QR Uploaded' : '— No Custom QR'}
                          </option>
                        ))}
                      </select>

                      <div className="flex flex-wrap items-center justify-between gap-4 p-3 rounded-xl bg-stone-900 border border-stone-800">
                        <div className="flex items-center gap-3 min-w-0">
                          {safeSrc(activeQrVendor.paymentQrUrl) ? (
                            <div className="p-1.5 bg-white rounded-xl border border-stone-700 shrink-0">
                              <img
                                src={safeSrc(activeQrVendor.paymentQrUrl)}
                                alt={`${activeQrVendor.businessName} QR`}
                                className="w-16 h-16 object-contain"
                              />
                            </div>
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-stone-950 border border-dashed border-stone-700 flex items-center justify-center text-stone-500 shrink-0">
                              <QrCode className="w-6 h-6" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-white block truncate">
                              {activeQrVendor.businessName}
                            </span>
                            <span className="text-[11px] text-stone-400 block">
                              {activeQrVendor.paymentQrUrl
                                ? 'Custom vendor QR active in Section 3 checkout.'
                                : 'Using platform default QR (upload to customize for this vendor).'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <label className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{activeQrVendor.paymentQrUrl ? 'Replace QR' : 'Upload Vendor QR'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              disabled={isUploadingAdminQr}
                              className="hidden"
                              onChange={(ev) => handleUploadVendorDepositQrAdmin(activeQrVendor.id, ev)}
                            />
                          </label>
                          {activeQrVendor.paymentQrUrl && (
                            <button
                              type="button"
                              disabled={isUploadingAdminQr}
                              onClick={() => handleRemoveVendorDepositQrAdmin(activeQrVendor.id)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/35 text-rose-200 text-xs font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
          )}

          {activeAdminSection === 'tickets' && (
          /* Ticket & Attraction Comparison Matrix */
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-emerald-950/75 via-teal-950/60 to-stone-900 border border-emerald-500/40 shadow-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                <Ticket className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-500/30 font-bold">
                    2026 TICKET RATES &amp; COORDINATES
                  </span>
                  <span className="text-[11px] text-stone-300">
                    Flora Park • BOH Tea • Mossy Forest • Lavender ({farmTickets.length} Entries)
                  </span>
                </div>
                <h4 className="text-base sm:text-lg font-heading font-extrabold text-stone-100 tracking-tight mt-0.5">
                  {language === 'bm' ? 'Senarai Tiket & Tarikan' : 'Ticket & Attraction Matrix'}
                </h4>
                <p className="text-xs text-stone-300">
                  {language === 'bm'
                    ? 'Urus harga dewasa/kanak-kanak/warga emas, koordinat GPS, nota kewarganegaraan, dan waktu operasi terus ke Firestore.'
                    : 'Manage Adult/Child/Senior tiers, GPS coordinates, citizenship notes, and free entry badges synced to Firestore.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => setShowFarmTicketModal(true)}
                className="px-4 py-3 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs flex items-center gap-2 border border-white/10 cursor-pointer transition-all active:scale-95"
              >
                <Edit3 className="w-4 h-4 text-rose-400" />
                <span>Edit Tickets</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFarmMatrixModal(true)}
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-emerald-950 cursor-pointer transition-all active:scale-95"
              >
                <Sparkles className="w-4 h-4 text-emerald-200" />
                <span>Open Ticket Matrix</span>
              </button>
            </div>
          </div>
          )}

          {activeAdminSection === 'tomtom' && (
          /* Admin-Only TomTom Smart Engine & Live Traffic API Configuration */
          <div className="p-6 rounded-3xl bg-stone-900/95 border border-emerald-500/30 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-bold text-stone-100 flex items-center gap-2 flex-wrap">
                    <span>TomTom Traffic Engine &amp; API Key</span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stone-950 border border-white/10 text-[11px] font-bold">
                      <span className={`w-2 h-2 rounded-full ${isLiveTomTomActive ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                      <span className="text-stone-200">
                        {isLiveTomTomActive ? 'TomTom Live Connected' : 'TomTom Smart Engine Active'}
                      </span>
                    </span>
                  </h4>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Admin-only control for live TomTom flow tiles, routing telemetry, and highway traffic forecasting. Hidden from public map views.
                  </p>
                </div>
              </div>

              <a
                href="https://developer.tomtom.com/"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-400 text-xs font-bold border border-white/10 transition-colors"
              >
                Get Free Key ↗
              </a>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
              <div className="relative flex-1">
                <input
                  type={showTomTomKeyText ? 'text' : 'password'}
                  value={tomTomApiKey}
                  onChange={(e) => setTomTomApiKey(e.target.value)}
                  placeholder="Paste Freemium TomTom API Key here..."
                  className="w-full pl-3.5 pr-16 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-xs text-stone-100 font-mono outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setShowTomTomKeyText(!showTomTomKeyText)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px] font-bold cursor-pointer"
                >
                  {showTomTomKeyText ? 'Hide' : 'Show'}
                </button>
              </div>

              <button
                type="button"
                disabled={isTestingTomTom}
                onClick={() => handleSaveAdminTomTomKey(tomTomApiKey, true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0"
              >
                {isTestingTomTom ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isTestingTomTom ? 'Testing...' : 'Save & Test TomTom API Key'}</span>
              </button>

              {tomTomApiKey && (
                <button
                  type="button"
                  onClick={() => handleSaveAdminTomTomKey('', true)}
                  className="px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-rose-950/60 text-stone-300 hover:text-rose-300 border border-white/10 text-xs font-bold cursor-pointer transition-colors shrink-0"
                >
                  Clear Key
                </button>
              )}
            </div>

            {tomTomStatusMessage && (
              <div className="px-3.5 py-2 rounded-xl bg-stone-950/90 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium">
                {tomTomStatusMessage}
              </div>
            )}
            <p className="text-[11px] text-stone-500">
              Free tier includes 2,500 daily requests. Built-in highland telemetry fallback operates automatically when no key is saved.
            </p>
          </div>
          )}

          {activeAdminSection === 'broadcast' && (
          /* Real-Time WebSocket Notification & Broadcast Center */
          <div className="p-6 rounded-3xl bg-stone-900/95 border border-emerald-500/40 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <Activity className="w-4 h-4 animate-pulse" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                    <span>Real-Time Firebase &amp; Multi-Channel Broadcast Center</span>
                  </h4>
                  <p className="text-[11px] text-stone-400">
                    Instant synchronized push telemetry to all active devices &amp; visitors
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>Active Firestore Gateway</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowCustomBroadcastModal(!showCustomBroadcastModal)}
                  className="px-3 py-1 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Custom Broadcast</span>
                </button>
              </div>
            </div>

            {/* Live Status Feedback Banner */}
            {broadcastState.statusMessage && (
              <div
                className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-1 duration-200 ${
                  broadcastState.statusType === 'error'
                    ? 'bg-rose-950/80 border-rose-500/40 text-rose-200'
                    : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {broadcastState.isLoading ? (
                    <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                  ) : broadcastState.statusType === 'error' ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span>{broadcastState.statusMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBroadcastState((prev) => ({ ...prev, statusMessage: null }))}
                  className="text-stone-400 hover:text-white p-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Custom Broadcast Accordion Form */}
            {showCustomBroadcastModal && (
              <div className="p-4 rounded-2xl bg-stone-950/80 border border-emerald-500/30 space-y-3 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Send Custom Real-Time Broadcast Alert</span>
                  </h5>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowCustomBroadcastModal(false);
                    }}
                    className="text-stone-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={customEventTitle}
                    onChange={(e) => setCustomEventTitle(e.target.value)}
                    placeholder="Alert Title (e.g., Heavy Traffic at Kea Farm)"
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-emerald-500"
                  />
                  <select
                    value={customEventPriority}
                    onChange={(e) => setCustomEventPriority(e.target.value as any)}
                    className="px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="critical">Critical (SOS Modal)</option>
                    <option value="high">High (Weather Banner)</option>
                    <option value="normal">Normal (Chat Preview)</option>
                    <option value="low">Low (Toast Notification)</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customEventMessage}
                    onChange={(e) => setCustomEventMessage(e.target.value)}
                    placeholder="Alert details / instructions for travelers..."
                    className="flex-1 px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!customEventTitle.trim() || !!broadcastState.isLoading}
                    onClick={() => {
                      handleTriggerBroadcast('custom', 'admin_custom_alert', customEventPriority, {
                        title: customEventTitle.trim(),
                        message: customEventMessage.trim() || 'Official announcement from CamGo Admin Center.',
                        sender: 'Admin Control Center'
                      });
                      setCustomEventTitle('');
                      setCustomEventMessage('');
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-lg shadow-emerald-950"
                  >
                    {broadcastState.isLoading === 'custom' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Activity className="w-3.5 h-3.5" />
                    )}
                    <span>Broadcast Now</span>
                  </button>
                </div>
              </div>
            )}

            {/* 4 Preset Category Broadcast Triggers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Button 1: SOS */}
              <button
                type="button"
                disabled={!!broadcastState.isLoading}
                onClick={() =>
                  handleTriggerBroadcast('sos', 'sos_alert', 'critical', {
                    title: 'CRITICAL: Admin SOS Broadcast at Mossy Forest',
                    message: 'Emergency search and rescue dispatch test beacon active along trail sector.',
                    sender: 'Admin Emergency Dispatch',
                    location: '4.5123, 101.3912',
                    phone: '999',
                  })
                }
                className="p-3.5 rounded-2xl bg-red-600/20 hover:bg-red-600/30 active:scale-95 border border-red-500/40 text-red-300 font-bold text-xs flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg hover:border-red-400 group disabled:opacity-50"
              >
                {broadcastState.isLoading === 'sos' ? (
                  <Loader2 className="w-5 h-5 text-red-400 animate-spin" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-400 group-hover:scale-110 transition-transform" />
                )}
                <span>Broadcast SOS</span>
                <span className="text-[10px] text-red-400/80 font-mono font-normal">Full Screen Modal</span>
              </button>

              {/* Button 2: Weather */}
              <button
                type="button"
                disabled={!!broadcastState.isLoading}
                onClick={() =>
                  handleTriggerBroadcast('weather', 'weather_alert', 'high', {
                    title: 'Highland Heavy Rain & Mist Advisory',
                    message: 'Federal Route 59 slippery conditions: Drive with caution and maintain headlights.',
                    sender: 'CamGo Meteorological Desk',
                  })
                }
                className="p-3.5 rounded-2xl bg-amber-600/20 hover:bg-amber-600/30 active:scale-95 border border-amber-500/40 text-amber-300 font-bold text-xs flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg hover:border-amber-400 group disabled:opacity-50"
              >
                {broadcastState.isLoading === 'weather' ? (
                  <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                ) : (
                  <CloudRain className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
                )}
                <span>Broadcast Weather</span>
                <span className="text-[10px] text-amber-400/80 font-mono font-normal">Top Sticky Banner</span>
              </button>

              {/* Button 3: Chat */}
              <button
                type="button"
                disabled={!!broadcastState.isLoading}
                onClick={() =>
                  handleTriggerBroadcast('chat', 'chat_message', 'normal', {
                    sender: 'Highland Guide Cikgu Razak',
                    senderName: 'Highland Guide Cikgu Razak',
                    message: 'Simpang Pulai traffic smooth and weather cool (17°C). Welcome to Cameron Highlands!',
                    text: 'Simpang Pulai traffic smooth and weather cool (17°C). Welcome to Cameron Highlands!',
                  })
                }
                className="p-3.5 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 active:scale-95 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg hover:border-emerald-400 group disabled:opacity-50"
              >
                {broadcastState.isLoading === 'chat' ? (
                  <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                ) : (
                  <Users className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition-transform" />
                )}
                <span>Broadcast Chat</span>
                <span className="text-[10px] text-emerald-400/80 font-mono font-normal">Floating Preview</span>
              </button>

              {/* Button 4: Job / Classified */}
              <button
                type="button"
                disabled={!!broadcastState.isLoading}
                onClick={() =>
                  handleTriggerBroadcast('job', 'job_posted', 'low', {
                    title: 'New Job Opening: Farm Tour Guide',
                    message: 'Kea Farm Agro Tourism is hiring bilingual local tour guides.',
                    sender: 'Kea Farm Agro Tourism',
                  })
                }
                className="p-3.5 rounded-2xl bg-blue-600/20 hover:bg-blue-600/30 active:scale-95 border border-blue-500/40 text-blue-300 font-bold text-xs flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg hover:border-blue-400 group disabled:opacity-50"
              >
                {broadcastState.isLoading === 'job' ? (
                  <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
                ) : (
                  <Ticket className="w-5 h-5 text-blue-400 group-hover:scale-110 transition-transform" />
                )}
                <span>Broadcast Job / Ad</span>
                <span className="text-[10px] text-blue-400/80 font-mono font-normal">Bottom-Left Toast</span>
              </button>
            </div>

            {/* Recent Broadcast Log */}
            {broadcastState.recentLog.length > 0 && (
              <div className="pt-2 border-t border-white/5 space-y-1.5">
                <span className="text-[10px] font-mono text-stone-500 uppercase tracking-wider block">
                  Recent Broadcast Activity Log
                </span>
                <div className="space-y-1">
                  {broadcastState.recentLog.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between text-[11px] font-mono px-3 py-1.5 rounded-xl bg-stone-950/60 border border-white/5 text-stone-300"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-emerald-400 font-bold">[{log.event}]</span>
                        <span className="truncate">{log.title}</span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-stone-400">
                        <span className="text-stone-500">{log.time}</span>
                        <span className="text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/20 text-[10px]">
                          {log.delivered} clients
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          )}

          {activeAdminSection === 'trails' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-mono text-stone-400">
                Full command center view with Split 2×2 maps, weather/wind overlay, incident logging &amp; PDF/CSV reports
              </div>
              <a
                href="/admin/trails-monitor"
                onClick={(e) => {
                  if (
                    onOpenStandaloneCommand &&
                    !e.metaKey &&
                    !e.ctrlKey &&
                    !e.shiftKey &&
                    !e.altKey &&
                    e.button === 0
                  ) {
                    e.preventDefault();
                    onOpenStandaloneCommand();
                  }
                }}
                target={isCapacitorNativePlatform() ? undefined : '_blank'}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Standalone Command View</span>
              </a>
            </div>
            <TrailMonitorDashboard
              currentUser={currentUser}
              language={language}
              embedded
              authorizedByParent={isAdmin}
              onOpenStandaloneTracker={(sid) =>
                setPreviewTrackSession({ sessionId: sid, token: null })
              }
            />
          {/* Live Hiker Trail Safety Passports & Overdue Alert Monitor */}
          <div className="p-5 sm:p-6 rounded-3xl bg-stone-900/95 border border-rose-500/35 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center shrink-0">
                  <Navigation className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <span>Live Hiker Trail Passports &amp; Overdue Alerts</span>
                    {trailSafetySessions.some((s) => s.status === 'overdue') && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold animate-pulse">
                        {trailSafetySessions.filter((s) => s.status === 'overdue').length} OVERDUE
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-stone-400">
                    Real-time GPS breadcrumbs, device battery &amp; ridge signal status synced from hiker trails
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-xl bg-stone-950 border border-white/10 text-xs font-mono text-stone-300">
                Active Trails: <strong className="text-emerald-300">{trailSafetySessions.length}</strong>
              </span>
            </div>

            {trailSafetySessions.length === 0 ? (
              <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 text-xs text-stone-400 text-center">
                No active or overdue trail safety sessions at the moment.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {trailSafetySessions.map((sess) => {
                  const isSosSess = sess.status === 'sos';
                  const isOverdueSess = sess.status === 'overdue';
                  const isAlertSess = isSosSess || isOverdueSess;
                  const liveLat = sess.currentLocation?.lat ?? sess.lastKnownLat;
                  const liveLng = sess.currentLocation?.lng ?? sess.lastKnownLng;
                  const mapsUrl = `https://www.google.com/maps?q=${liveLat},${liveLng}`;
                  const footprintUrl = `/?track=${encodeURIComponent(sess.id)}`;
                  const absoluteFootprintUrl =
                    typeof window !== 'undefined' && window.location?.origin
                      ? `${window.location.origin}${footprintUrl}`
                      : `https://camgo.my${footprintUrl}`;
                  const lastTs = sess.lastUpdatedAt || sess.updatedAt;
                  const lastPingSec = lastTs
                    ? Math.max(0, Math.floor((Date.now() - new Date(lastTs).getTime()) / 1000))
                    : null;
                  const lastPingLabel =
                    lastPingSec === null
                      ? 'Pending'
                      : lastPingSec < 15
                      ? 'Just now'
                      : lastPingSec < 60
                      ? `${lastPingSec}s ago`
                      : lastPingSec < 3600
                      ? `${Math.floor(lastPingSec / 60)}m ago`
                      : `${Math.floor(lastPingSec / 3600)}h ago`;
                  const isLiveGpsCoord =
                    sess.coordSource === 'live_gps' || sess.coordSource === 'map_watch';
                  const displayBattery =
                    sess.telemetry?.batteryPercent ?? sess.currentLocation?.batteryLevel ?? 'N/A';
                  return (
                    <div
                      key={sess.id}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        isAlertSess
                          ? 'bg-rose-950/60 border-rose-500 text-rose-100'
                          : 'bg-stone-950/80 border-white/10 text-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs truncate">
                          {sess.hikerName} (Group {sess.groupSize})
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                              isLiveGpsCoord
                                ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                                : 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                            }`}
                          >
                            {isLiveGpsCoord
                              ? `Live GPS${sess.telemetry?.gpsAccuracy != null ? ` ±${sess.telemetry.gpsAccuracy}m` : ''}`
                              : 'Trailhead Pin'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                              isAlertSess
                                ? 'bg-rose-600 text-white'
                                : 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {isSosSess
                              ? 'EMERGENCY SOS'
                              : isOverdueSess
                              ? 'OVERDUE CHECK-OUT'
                              : sess.status}
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] font-semibold text-emerald-300 truncate">
                        {sess.trailName}
                      </div>

                      <div className="text-[11px] font-mono text-stone-300 space-y-0.5">
                        <div className="tabular-nums">
                          GPS: {sess.lastKnownCoords} ({sess.breadcrumbs?.length || 0} pts) • Last ping: {lastPingLabel}
                        </div>
                        <div>
                          Bat: {displayBattery}% • Signal:{' '}
                          {sess.telemetry?.signalLabel || 'Unknown'}
                        </div>
                        <div>
                          Emergency Contact: {sess.emergencyContactName ? `${sess.emergencyContactName} (${sess.emergencyContactPhone || sess.emergencyContact})` : (sess.emergencyContactPhone || sess.emergencyContact)}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 flex-wrap border-t border-white/5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTrackSession({
                                sessionId: sess.id,
                                token: sess.trackingToken || null,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shadow"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Live Map (In-App)</span>
                          </button>
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-[11px] font-bold text-sky-400 hover:underline"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Google Maps</span>
                          </a>
                          <a
                            href={footprintUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>New Tab</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyAdminSessionTrackUrl(sess.id, absoluteFootprintUrl)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-[11px] font-bold text-stone-300 hover:text-white cursor-pointer"
                          >
                            {copiedSessionTrackId === sess.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedSessionTrackId === sess.id ? 'Copied' : 'Copy Link'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!db) return;
                              await setDoc(
                                doc(db, 'safety_sessions', sess.id),
                                { status: 'completed', isActive: false, checkedOutAt: new Date().toISOString() },
                                { merge: true }
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-bold text-stone-200 cursor-pointer"
                          >
                            Mark Safe / Close
                          </button>
                          {(sess.status === 'completed' || sess.isActive === false) && (
                            confirmDeleteTrailSessionId === sess.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await deleteCompletedTrailTrack(sess.id, {
                                      status: sess.status,
                                      isActive: sess.isActive,
                                      ownerUid:
                                        (sess as { userId?: string; uid?: string }).userId ||
                                        (sess as { uid?: string }).uid ||
                                        null,
                                      isAdmin,
                                    });
                                    setConfirmDeleteTrailSessionId(null);
                                    if (res.deleted) {
                                      setTrailSafetySessions((prev) =>
                                        prev.filter((item) => item.id !== sess.id)
                                      );
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] font-bold text-white cursor-pointer"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTrailSessionId(null)}
                                  className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-bold text-stone-300 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTrailSessionId(sess.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-[11px] font-bold text-rose-200 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete Track</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </div>
          )}

          {activeAdminSection === 'ticker' && (
          /* Live Ticker Alerts Manager Panel (camgo_hazards / hazard_alerts / traffic_alerts) */
          <div className="p-5 sm:p-6 rounded-3xl bg-stone-900/95 border-2 border-amber-500/40 shadow-2xl space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 text-amber-300 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <Radio className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>Live Ticker Alerts Manager</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      FIRESTORE SYNCED
                    </span>
                  </h4>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Edit alert text, corridor tag (FT59, FT185, FT102, General), severity/status, or delete outdated alerts across camgo_hazards, hazard_alerts &amp; traffic_alerts.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    setEditingTickerAlert({
                      id: `admin-ticker-${Date.now()}`,
                      sourceCollection: 'camgo_hazards',
                      isNew: true,
                      text: '',
                      textBm: '',
                      details: '',
                      corridorTag: 'FT59',
                      severity: 'moderate',
                      status: 'active',
                      corridorStatus: 'caution',
                      isContinuous: false,
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post Ticker Alert</span>
                </button>
                <button
                  type="button"
                  onClick={handleRefreshWebAlerts}
                  disabled={isRefreshingWebAlerts}
                  className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isRefreshingWebAlerts ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>Refresh Live Feed</span>
                </button>
              </div>
            </div>

            {tickerToast && (
              <div
                className={`p-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                  tickerToast.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                }`}
              >
                <span>{tickerToast.message}</span>
                <button type="button" onClick={() => setTickerToast(null)} className="p-1 hover:bg-white/10 rounded cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Source Filters + Search */}
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
              <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-stone-950/80 border border-white/10 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All Sources' },
                    { id: 'camgo_hazards', label: 'camgo_hazards' },
                    { id: 'hazard_alerts', label: 'hazard_alerts' },
                    { id: 'traffic_alerts', label: 'traffic_alerts' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTickerSourceFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                      tickerSourceFilter === tab.id
                        ? 'bg-amber-500 text-stone-950 shadow-md'
                        : 'text-stone-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 max-w-md">
                <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tickerSearchQuery}
                  onChange={(e) => setTickerSearchQuery(e.target.value)}
                  placeholder="Search ticker text or corridor (FT59, FT185, FT102)..."
                  className="w-full pl-8 pr-8 py-2 rounded-xl bg-stone-950 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-amber-400"
                />
                {tickerSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setTickerSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Ticker Alerts Rows */}
            <div className="space-y-2.5">
              {unifiedTickerRows.length === 0 ? (
                <div className="py-10 text-center rounded-2xl bg-stone-950/50 border border-white/5 text-xs text-stone-400">
                  No live ticker alerts match the current filter.
                </div>
              ) : (
                unifiedTickerRows.map((row) => (
                  <div
                    key={row.uid}
                    className="p-4 rounded-2xl bg-stone-950/85 border border-white/10 hover:border-amber-500/35 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/35 text-[10px] font-mono font-bold text-cyan-300">
                          {row.corridorTag}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${
                            row.severity === 'critical'
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                              : row.severity === 'high'
                              ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                              : row.severity === 'moderate'
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          }`}
                        >
                          {row.severity}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase ${
                            row.status === 'cleared'
                              ? 'bg-stone-800 border-stone-700 text-stone-400'
                              : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          }`}
                        >
                          {row.status} · {row.corridorStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-stone-900 border border-white/10 text-[10px] font-mono text-stone-400">
                          {row.sourceCollection}
                        </span>
                        {row.isContinuous ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300 uppercase">
                            CONTINUOUS
                          </span>
                        ) : row.isExpired24h ? (
                          <span className="px-2 py-0.5 rounded-md bg-rose-950/60 border border-rose-500/35 text-[10px] font-mono font-bold text-rose-300 uppercase">
                            EXPIRED &gt;24H
                          </span>
                        ) : null}
                      </div>

                      <h5 className="text-sm font-bold text-white leading-snug">{row.text}</h5>
                      {row.details && row.details !== row.text && (
                        <p className="text-xs text-stone-400 line-clamp-2">{row.details}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTickerAlert({
                            id: row.id,
                            sourceCollection: row.sourceCollection,
                            text: row.text,
                            textBm: row.textBm,
                            details: row.details,
                            corridorTag: row.corridorTag,
                            severity: row.severity,
                            status: row.status,
                            corridorStatus: row.corridorStatus,
                            isContinuous: row.isContinuous,
                            rawRef: row.rawRef,
                          })
                        }
                        className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={moderationLoadingId === row.id}
                        onClick={() =>
                          setPendingDeleteTickerAlert({
                            id: row.id,
                            sourceCollection: row.sourceCollection,
                            title: row.text,
                          })
                        }
                        className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          )}

          {activeAdminSection === 'incidents' && (
          /* Administrative Incident Reporting & Broadcast Moderation Control Panel */
          <div className="p-6 rounded-3xl bg-stone-900/95 border-2 border-emerald-500/40 shadow-2xl space-y-5">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                    <span>Incident Reporting &amp; Broadcast Management System</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      AUTO-PUBLISH ENABLED
                    </span>
                  </h4>
                  <p className="text-xs text-stone-400 mt-0.5">
                    User incident reports go live immediately without waiting for approval. Monitor live reports and remove or delete any fake or inappropriate posts.
                  </p>
                </div>
              </div>

              {/* Counts Quick Badges + Refresh Web Alerts */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleRefreshWebAlerts}
                  disabled={isRefreshingWebAlerts}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 font-extrabold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer transition-all active:scale-95 disabled:opacity-60"
                >
                  {isRefreshingWebAlerts ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isRefreshingWebAlerts ? 'Refreshing...' : 'Refresh Web Alerts'}</span>
                </button>
                <span className="px-3 py-1 rounded-xl bg-stone-950 border border-white/10 text-xs font-mono font-bold text-stone-300">
                  Total: <strong className="text-white">{communityHazards.length}</strong>
                </span>
                <span className="px-3 py-1 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-xs font-mono font-bold text-emerald-300">
                  Live Pins: <strong className="text-emerald-200">{activeHazardsCount}</strong>
                </span>
                <span className="px-3 py-1 rounded-xl bg-stone-900 border border-white/5 text-xs font-mono text-stone-400">
                  Removed / Cleared: <strong className="text-stone-300">{clearedHazardsCount}</strong>
                </span>
              </div>
            </div>

            {webAlertToast && (
              <div
                className={`p-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in ${
                  webAlertToast.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  {webAlertToast.type === 'success' ? (
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span>{webAlertToast.message}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setWebAlertToast(null)}
                  className="p-1 hover:bg-white/10 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
              {/* Status Segmented Tabs */}
              <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-stone-950/80 border border-white/10 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All Reports', count: communityHazards.length },
                    { id: 'active', label: 'Live Broadcast', count: activeHazardsCount },
                    { id: 'cleared', label: 'Removed / Cleared', count: clearedHazardsCount },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHazardStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                      hazardStatusFilter === tab.id
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-white/5'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-black/40 font-mono">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Type Filter & Search Bar */}
              <div className="flex items-center gap-2 flex-1 max-w-md">
                <select
                  value={hazardTypeFilter}
                  onChange={(e) => setHazardTypeFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-xs text-stone-200 outline-none focus:border-emerald-400"
                >
                  <option value="all">All Categories</option>
                  <option value="landslide">⛰️ Landslide</option>
                  <option value="accident">💥 Accident</option>
                  <option value="road_closure">🚧 Road Closure</option>
                  <option value="flood_or_fallen_tree">🌊 Flood / Fallen Tree</option>
                  <option value="closure">🚧 Closure (Legacy)</option>
                  <option value="weather">🌧️ Weather / Storm</option>
                  <option value="fallen_tree">🌳 Fallen Tree</option>
                  <option value="roadblock">🚧 Roadblock</option>
                  <option value="flood">🌊 Flood</option>
                  <option value="sudden_congestion">🚗 Congestion / Other</option>
                </select>

                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={hazardSearchQuery}
                    onChange={(e) => setHazardSearchQuery(e.target.value)}
                    placeholder="Search incident, road, or author..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-xs text-white placeholder-stone-500 outline-none focus:border-emerald-400"
                  />
                  {hazardSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setHazardSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Incident Reports Table / Card List */}
            <div className="space-y-3">
              {filteredHazards.length === 0 ? (
                <div className="py-12 text-center rounded-2xl bg-stone-950/40 border border-white/5 space-y-2">
                  <ShieldAlert className="w-8 h-8 text-stone-600 mx-auto" />
                  <p className="text-xs text-stone-400">
                    No community hazard reports found matching &quot;{hazardStatusFilter}&quot;.
                  </p>
                </div>
              ) : (
                filteredHazards.map((item) => {
                  const isActive = item.status === 'active';
                  const isProcessing = moderationLoadingId === item.id;

                  const severityColor =
                    item.severity === 'critical'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : item.severity === 'high'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : item.severity === 'moderate' || item.severity === 'medium'
                      ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';

                  const typeEmoji: Record<string, string> = {
                    landslide: '⛰️',
                    accident: '💥',
                    road_closure: '🚧',
                    flood_or_fallen_tree: '🌊',
                    closure: '🚧',
                    weather: '🌧️',
                    roadblock: '🚧',
                    fallen_tree: '🌳',
                    flood: '🌊',
                    sudden_congestion: '🚗',
                    hazard: '⚠️',
                  };

                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-2xl border transition-all ${
                        isActive
                          ? 'bg-stone-950/80 border-emerald-500/30'
                          : 'bg-stone-950/40 border-white/5 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        {/* Left: Summary, Coordinates & Evidence */}
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {/* Evidence Thumbnail or Type Avatar */}
                          {item.imageUrl ? (
                            <button
                              type="button"
                              onClick={() => setSelectedHazardModal(item)}
                              className="relative w-16 h-16 rounded-xl overflow-hidden border border-white/20 shrink-0 group cursor-pointer"
                              title="Click to view full photo evidence"
                            >
                              <img
                                src={item.imageUrl}
                                alt="Visual Evidence"
                                className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                              />
                              <div className="absolute inset-0 bg-black/30 group-hover:bg-transparent flex items-center justify-center">
                                <Eye className="w-4 h-4 text-white drop-shadow" />
                              </div>
                            </button>
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-stone-900 border border-white/10 flex items-center justify-center text-xl shrink-0">
                              {typeEmoji[item.type] || '⚠️'}
                            </div>
                          )}

                          {/* Details */}
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border uppercase ${
                                  isActive
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-stone-800 text-stone-400 border-stone-700'
                                }`}
                              >
                                {isActive ? 'Live Broadcast' : 'Removed / Cleared'}
                              </span>

                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${severityColor} uppercase`}>
                                {item.severity}
                              </span>

                              {item.verifiedBy === 'web_search' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-sky-500/20 text-sky-300 border border-sky-400/40 uppercase">
                                  🌐 Web Search
                                </span>
                              )}

                              <span className="text-[11px] font-bold text-stone-300 uppercase">
                                {typeEmoji[item.type] || '⚠️'} {item.type.replace('_', ' ')}
                              </span>
                              {isContinuousHazardAlert(item) ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40 uppercase">
                                  CONTINUOUS
                                </span>
                              ) : isActive && isHazardAlertExpired24h(item) ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 uppercase">
                                  AUTO-EXPIRED (&gt;24H)
                                </span>
                              ) : null}
                            </div>

                            <h5 className="font-bold text-white text-sm line-clamp-1">
                              {item.title}
                            </h5>

                            <p className="text-xs text-stone-300 line-clamp-2 leading-relaxed">
                              {item.description}
                            </p>

                            {/* Location & GPS Info */}
                            <div className="flex items-center gap-3 text-[11px] text-stone-400 flex-wrap pt-0.5">
                              <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                                <MapPin className="w-3.5 h-3.5" />
                                <span>{item.location}</span>
                              </span>

                              <span className="font-mono text-stone-400">
                                GPS: {Number(item.lat).toFixed(4)}, {Number(item.lng).toFixed(4)}
                              </span>

                              <span className="text-stone-500">
                                {item.source || item.author || 'Community Driver'}
                              </span>

                              {item.timestamp && (
                                <span className="text-stone-500 font-mono">
                                  {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}

                              <span className="text-stone-400 font-mono">
                                Votes: 👍 +{item.stillThereVotes || 0} | ✅ {item.clearedVotes || 0}/3
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right: Edit, Removal & Delete Controls */}
                        <div className="flex items-center gap-2 shrink-0 self-end lg:self-center flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTickerAlert({
                                id: item.id,
                                sourceCollection: 'camgo_hazards',
                                text: item.titleEn || item.title || '',
                                textBm: item.titleBm || item.titleMs || item.title || '',
                                details: item.description || item.summaryEn || '',
                                corridorTag: inferTickerCorridorTag(item),
                                severity:
                                  item.severity === 'critical'
                                    ? 'critical'
                                    : item.severity === 'high'
                                    ? 'high'
                                    : item.severity === 'low' || item.severity === 'advisory'
                                    ? 'low'
                                    : 'moderate',
                                status: item.status || 'active',
                                corridorStatus: (item.corridorStatus || item.laneState || 'caution') as CorridorLaneState,
                                isContinuous: isContinuousHazardAlert(item),
                                rawRef: item,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="Edit live ticker text, corridor tag & severity"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit Ticker</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedHazardModal(item)}
                            className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="Inspect full details and coordinates"
                          >
                            <Eye className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Details</span>
                          </button>

                          {isActive && (
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={() => handleRemoveHazardBroadcast(item)}
                              className="px-3.5 py-1.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                              title="Take down from live map and ticker"
                            >
                              {isProcessing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                              <span>Take Down</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() =>
                              setPendingDeleteTickerAlert({
                                id: item.id,
                                sourceCollection: 'camgo_hazards',
                                title: item.title,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 hover:text-white border border-rose-500/35 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            title="Permanently remove outdated or resolved alert"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          )}

          {activeAdminSection === 'users' && (
          /* Real-Time Registered Users Management Table */
          <div className="p-5 rounded-3xl bg-stone-900/80 border border-purple-500/30 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                <Users className="w-4 h-4 text-purple-400" />
                <span>Registered App Users ({liveUsers.length} live users)</span>
              </h4>
              <button
                onClick={() => setShowAddUserModal(true)}
                className="text-xs text-purple-400 hover:underline flex items-center gap-1 cursor-pointer font-bold"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add User</span>
              </button>
            </div>

            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-stone-900">
                  <tr className="border-b border-white/10 text-stone-400">
                    <th className="py-2">Full Name</th>
                    <th>Email Address</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {liveUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-stone-500 italic">
                        No registered users found yet. Any new user sign-in requiring @gmail.com will appear here live.
                      </td>
                    </tr>
                  ) : (
                    liveUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-white/5">
                        <td className="py-2.5 font-bold text-stone-200">
                          <div>{u.fullName || u.displayName || 'User'}</div>
                          {u.vendorBusinessName && (
                            <div className="text-[10px] text-amber-300 font-medium truncate max-w-[180px]">
                              {u.vendorBusinessName}
                            </div>
                          )}
                        </td>
                        <td className="text-stone-400 font-mono">
                          {u.email}
                        </td>
                        <td>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              u.role === 'admin'
                                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                : u.role === 'vendor'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {u.role || 'user'}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.isBlocked
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {u.isBlocked ? 'Blocked' : 'Active'}
                          </span>
                        </td>
                        <td className="text-right py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedUserForView(u)}
                              className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold flex items-center gap-1 transition-colors cursor-pointer border border-white/10"
                              title="View Details"
                            >
                              <Eye className="w-3 h-3 text-cyan-400" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBlock(u)}
                              className={`px-2 py-1 rounded-lg font-bold text-[11px] transition-colors cursor-pointer ${
                                u.isBlocked
                                  ? 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {u.isBlocked ? 'Unblock' : 'Block'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleRole(u)}
                              className="px-2 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 font-bold text-[11px] transition-colors cursor-pointer border border-blue-500/30"
                              title="Toggle Role"
                            >
                              Role
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveUser(u)}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer border border-rose-500/20"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeAdminSection === 'chats' && (
          /* Admin Chat History Archive (Organized in Folders by Date) */
          <AdminChatHistoryFolders addActivity={addActivity} />
          )}

          {activeAdminSection === 'vendors' && (
          /* Admin Portal: Centralized Vendor Management Control Panel (Requirement 2) */
          <div id="admin-manage-vendors-section" className="p-5 rounded-3xl bg-stone-900/90 border border-emerald-500/40 space-y-5 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-800 pb-3">
              <div>
                <h4 className="text-base font-black text-white flex items-center gap-2 font-heading">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <span>Admin Portal: Centralized Vendor Management &amp; Administrative Actions</span>
                </h4>
                <p className="text-xs text-stone-400 mt-0.5">
                  Search and select any active, pending, or deactivated vendor to edit business details, adjust custom commission rates, override category taxonomy, or suspend access.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                  {vendorListingsState.length} Total Vendors Registered
                </span>
              </div>
            </div>

            {/* Search & Selectable Dropdown Row */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  1. Search Vendors (Name, Township, Category, SSM)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminSearchVendorQuery}
                    onChange={(e) => setAdminSearchVendorQuery(e.target.value)}
                    placeholder="Search active, pending, or deactivated vendors..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1">
                  2. Select Registered Vendor to Manage
                </label>
                <select
                  value={selectedVendorForAdmin?.id || ''}
                  onChange={(e) => {
                    const sel = vendorListingsState.find((v) => v.id === e.target.value) || null;
                    setSelectedVendorForAdmin(sel);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs font-bold text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="">-- Choose Vendor from Dropdown ({vendorListingsState.length} available) --</option>
                  {vendorListingsState
                    .filter((v) => {
                      if (!adminSearchVendorQuery.trim()) return true;
                      const q = adminSearchVendorQuery.toLowerCase();
                      return (
                        v.businessName.toLowerCase().includes(q) ||
                        v.township.toLowerCase().includes(q) ||
                        v.category.toLowerCase().includes(q) ||
                        (v.ssmNumber && v.ssmNumber.toLowerCase().includes(q))
                      );
                    })
                    .map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        [{vendor.verificationStatus.toUpperCase()}] {vendor.businessName} ({vendor.township} • {vendor.category})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Selected Vendor Management Panel */}
            {selectedVendorForAdmin ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/90 border border-stone-800 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h5 className="text-sm font-bold text-white">{selectedVendorForAdmin.businessName}</h5>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            selectedVendorForAdmin.verificationStatus === 'verified'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : selectedVendorForAdmin.verificationStatus === 'pending'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          }`}
                        >
                          {selectedVendorForAdmin.verificationStatus}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-400">
                        Owner: {selectedVendorForAdmin.ownerEmail} • ID: {selectedVendorForAdmin.id}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenVendorDashboard && (
                      <button
                        type="button"
                        onClick={() => onOpenVendorDashboard(selectedVendorForAdmin.id)}
                        className="px-3.5 py-2 rounded-xl bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 border border-teal-500/40 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        <Store className="w-3.5 h-3.5 text-teal-400" />
                        <span>Open in Vendor Dashboard</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isSavingAdminVendor}
                      onClick={() => handleSaveSelectedAdminVendor(selectedVendorForAdmin)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow cursor-pointer transition-all disabled:opacity-50"
                    >
                      {isSavingAdminVendor ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>Save Vendor Changes</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const isDeactivated = selectedVendorForAdmin.verificationStatus === 'rejected';
                        const newStatus = isDeactivated ? 'verified' : 'rejected';
                        const updated: VendorListing = {
                          ...selectedVendorForAdmin,
                          verificationStatus: newStatus as any,
                          isBookingEnabled: !isDeactivated,
                        };
                        handleSaveSelectedAdminVendor(updated);
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        selectedVendorForAdmin.verificationStatus === 'rejected'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-amber-600/30 hover:bg-amber-600/50 text-amber-200 border border-amber-500/30'
                      }`}
                    >
                      {selectedVendorForAdmin.verificationStatus === 'rejected' ? 'Re-Activate Account' : 'Suspend / Deactivate'}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        if (confirm(`Permanently delete vendor account "${selectedVendorForAdmin.businessName}" and unpublish all associated listings?`)) {
                          await handleDeleteVendor(selectedVendorForAdmin.id, selectedVendorForAdmin.businessName);
                          setSelectedVendorForAdmin(null);
                        }
                      }}
                      className="p-2 rounded-xl bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors cursor-pointer"
                      title="Permanently remove vendor"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Edit Details: Basic Info, Contact, Tier, Status, Commission */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Business Name</label>
                    <input
                      type="text"
                      value={selectedVendorForAdmin.businessName}
                      onChange={(e) => {
                        const nextBiz = e.target.value;
                        const prevBiz = (selectedVendorForAdmin.businessName || '').trim();
                        const prevProp = (selectedVendorForAdmin.propertyName || '').trim();
                        const syncProp = !prevProp || prevProp === prevBiz;
                        setSelectedVendorForAdmin({
                          ...selectedVendorForAdmin,
                          businessName: nextBiz,
                          ...(syncProp ? { propertyName: nextBiz } : {}),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Property Name (Card Title)</label>
                    <input
                      type="text"
                      value={selectedVendorForAdmin.propertyName ?? selectedVendorForAdmin.businessName ?? ''}
                      onChange={(e) =>
                        setSelectedVendorForAdmin({ ...selectedVendorForAdmin, propertyName: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-emerald-500/40 text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">SSM Registration No.</label>
                    <input
                      type="text"
                      value={selectedVendorForAdmin.ssmNumber || ''}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, ssmNumber: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Township</label>
                    <select
                      value={selectedVendorForAdmin.township}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, township: e.target.value as Township })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white"
                    >
                      {ALL_9_TOWNSHIPS.map((town) => (
                        <option key={town} value={town}>{town}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Contact Phone</label>
                    <input
                      type="text"
                      value={selectedVendorForAdmin.contactPhone}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, contactPhone: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Direct WhatsApp Number</label>
                    <input
                      type="text"
                      value={selectedVendorForAdmin.whatsappNumber}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, whatsappNumber: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Owner Email</label>
                    <input
                      type="email"
                      value={selectedVendorForAdmin.ownerEmail}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, ownerEmail: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Verification Status</label>
                    <select
                      value={selectedVendorForAdmin.verificationStatus}
                      onChange={(e) =>
                        setSelectedVendorForAdmin({
                          ...selectedVendorForAdmin,
                          verificationStatus: e.target.value as any,
                          isBookingEnabled: e.target.value === 'verified',
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white font-bold"
                    >
                      <option value="verified">Verified Partner (Shield Active)</option>
                      <option value="pending">Pending Verification</option>
                      <option value="unverified">Unverified</option>
                      <option value="rejected">Rejected / Suspended</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Subscription Tier Assignment</label>
                    <select
                      value={selectedVendorForAdmin.tier}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, tier: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-amber-300 font-bold"
                    >
                      <option value="free_trial">Free Trial Package</option>
                      <option value="monthly_pro">Pro Monthly Package</option>
                      <option value="annual_pro">Annual Pro Package (2 Months Free)</option>
                      <option value="pay_per_feature">Pay-Per-Feature Package</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-stone-300 mb-1">Custom Commission Rate Override (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="50"
                      value={selectedVendorForAdmin.commissionRatePercent ?? 10}
                      onChange={(e) => setSelectedVendorForAdmin({ ...selectedVendorForAdmin, commissionRatePercent: Number(e.target.value) })}
                      placeholder="Default 10%"
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-emerald-400 font-mono font-bold"
                    />
                  </div>
                </div>

                {/* Make Adjustments: Category Override */}
                <div className="p-3.5 rounded-xl bg-stone-900 border border-stone-800 space-y-2">
                  <label className="block text-xs font-semibold text-stone-300">
                    Category Mapping &amp; Sector Override (Taxonomy Sync)
                  </label>
                  <select
                    value={normalizeHomestayTaxonomySubCategory(selectedVendorForAdmin.subCategory || 'fb_restaurants_cafes')}
                    onChange={(e) => {
                      const selectedSub = e.target.value;
                      const mainCat = mapSubCategoryToMainCategory(selectedSub);
                      setSelectedVendorForAdmin(
                        pruneVendorForSector({
                          ...selectedVendorForAdmin,
                          category: mainCat,
                          subCategory: selectedSub as any,
                        })
                      );
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs text-white cursor-pointer"
                  >
                    {BUSINESS_TAXONOMY.map((sector) => (
                      <optgroup key={sector.id} label={sector.name}>
                        {sector.categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                {/* Dynamic Context-Aware Toggles for Selected Vendor */}
                <DynamicBusinessNatureFields
                  vendor={selectedVendorForAdmin}
                  onChange={(updated) => setSelectedVendorForAdmin(updated)}
                  onSave={(updated) => handleSaveSelectedAdminVendor(updated)}
                  isSaving={isSavingAdminVendor}
                />
              </div>
            ) : (
              <div className="p-6 text-center text-stone-500 italic rounded-2xl bg-stone-950/60 border border-stone-800 text-xs">
                Select any vendor from the dropdown above to inspect, edit details, adjust commission, or suspend account.
              </div>
            )}
          </div>
          )}

          {activeAdminSection === 'onboarding' && (
          /* Vendor Onboarding & SSM Business Verification Queue */
          <div className="p-5 rounded-3xl bg-stone-900/80 border border-emerald-500/30 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-400" />
                  <span>SSM Business Verification & Vendor Approval Queue ({vendorListingsState.length} Listings)</span>
                </h4>
                <p className="text-xs text-stone-400 mt-0.5">
                  Review submitted SSM registration numbers & MDCH licenses. Granting verified status awards the green Verified Local Business shield.
                </p>
              </div>

              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-stone-950 border border-white/10 text-xs">
                {(['all', 'pending', 'verified', 'rejected'] as const).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => setVendorFilter(filter)}
                    className={`px-3 py-1 rounded-lg font-bold capitalize transition-colors cursor-pointer ${
                      vendorFilter === filter
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    {filter} ({filter === 'all' ? vendorListingsState.length : vendorListingsState.filter(v => v.verificationStatus === filter).length})
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-stone-900 z-10">
                  <tr className="border-b border-white/10 text-stone-400">
                    <th className="py-2.5">Business Name &amp; Township</th>
                    <th>SSM &amp; MDCH Reg No.</th>
                    <th>Owner Email / WhatsApp</th>
                    <th>Doc Preview</th>
                    <th>Status</th>
                    <th>Booking Activation</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {vendorListingsState.filter(v => vendorFilter === 'all' || v.verificationStatus === vendorFilter).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-stone-500 italic">
                        No vendor submissions match the "{vendorFilter}" filter.
                      </td>
                    </tr>
                  ) : (
                    vendorListingsState
                      .filter(v => vendorFilter === 'all' || v.verificationStatus === vendorFilter)
                      .map((vendor) => (
                        <tr key={vendor.id} className="hover:bg-white/5 transition-colors">
                          <td className="py-3">
                            <div className="font-bold text-stone-100">{vendor.businessName}</div>
                            <div className="text-[10px] text-emerald-400 font-mono">{vendor.township} · {vendor.category}</div>
                          </td>
                          <td>
                            <div className="font-mono text-stone-300 font-semibold">{vendor.ssmNumber || 'Not submitted'}</div>
                            {vendor.mdchLicense && <div className="text-[10px] font-mono text-stone-400">MDCH: {vendor.mdchLicense}</div>}
                          </td>
                          <td>
                            <div className="text-stone-300 truncate max-w-[150px]">{vendor.ownerEmail}</div>
                            <a
                              href={`https://wa.me/${vendor.whatsappNumber.replace(/[^0-9]/g, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1 font-mono"
                            >
                              <span>WA: {vendor.whatsappNumber}</span>
                            </a>
                          </td>
                          <td>
                            {vendor.verificationDocUrl ? (
                              <a
                                href={vendor.verificationDocUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px] font-mono inline-block border border-white/10"
                              >
                                View Doc
                              </a>
                            ) : (
                              <span className="text-stone-600 text-[10px] italic">No doc</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                vendor.verificationStatus === 'verified'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : vendor.verificationStatus === 'pending'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              }`}
                            >
                              {vendor.verificationStatus === 'verified' && <ShieldCheck className="w-3 h-3 text-emerald-400" />}
                              <span className="capitalize">{vendor.verificationStatus}</span>
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => handleToggleBookingActivation(vendor)}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shadow-sm ${
                                (vendor.isBookingEnabled ?? (vendor.verificationStatus === 'verified'))
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/40'
                                  : 'bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/40'
                              }`}
                              title="Click to toggle Marketplace Booking Activation for this vendor"
                            >
                              {(vendor.isBookingEnabled ?? (vendor.verificationStatus === 'verified')) ? (
                                <>
                                  <CheckCircle className="w-3 h-3 text-emerald-300" />
                                  <span>Booking Active</span>
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3 h-3 text-amber-400" />
                                  <span>Booking Disabled</span>
                                </>
                              )}
                            </button>
                          </td>
                          <td className="text-right py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              {vendor.verificationStatus !== 'verified' && (
                                <button
                                  type="button"
                                  onClick={() => handleApproveVendor(vendor)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] transition-colors cursor-pointer shadow"
                                >
                                  Approve Badge
                                </button>
                              )}
                              {vendor.verificationStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => handleRejectVendor(vendor)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 text-amber-200 border border-amber-500/30 font-bold text-[10px] transition-colors cursor-pointer"
                                >
                                  Reject
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteVendor(vendor.id, vendor.businessName)}
                                className="p-1 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer border border-rose-500/20"
                                title="Delete Listing"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeAdminSection === 'stays' && (
          /* Section: Cameron Highlands Verified Homestays & Stays Management */
          <div className="p-5 sm:p-6 rounded-3xl bg-stone-900/80 border border-emerald-500/20 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-800">
              <div>
                <div className="flex items-center gap-2">
                  <BedDouble className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-base sm:text-lg font-black text-white">
                    Cameron Highlands Verified Homestays &amp; Stays
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase">
                    {accommodationListings.length} Listed
                  </span>
                </div>
                <p className="text-xs text-stone-400 mt-1">
                  Admin Control Panel: Edit prices, availability, titles, or remove homestays from the Verified Stays directory.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenVendorDashboard && (
                  <button
                    type="button"
                    onClick={() => {
                      setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                      onOpenVendorDashboard();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-emerald-500/35 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Store className="w-4 h-4 text-emerald-400" />
                    <span>Vendor Dashboard</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenAddAccomModal}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg transition-all cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Homestay Listing</span>
                </button>
              </div>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adminAccomSearchQuery}
                onChange={(e) => setAdminAccomSearchQuery(e.target.value)}
                placeholder="Search by listing name (e.g. Park View Apartment), code (CH-0427), host name, or township..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950/80 border border-stone-800 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Homestays Table */}
            <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-950/60">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-stone-800 text-[11px] font-extrabold uppercase text-stone-400 bg-stone-900/50">
                    <th className="p-3">Property &amp; Code</th>
                    <th className="p-3">Township &amp; Location</th>
                    <th className="p-3">Price / Night</th>
                    <th className="p-3">Availability</th>
                    <th className="p-3">Host Contact</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800 text-xs text-stone-200">
                  {filteredAccommodations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-stone-500 italic">
                        No homestay listings found matching &quot;{adminAccomSearchQuery}&quot;. Click &quot;Add New Homestay Listing&quot; to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredAccommodations.map((stay) => (
                      <tr key={stay.id} className="hover:bg-stone-900/40 transition-colors">
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleOpenAccomCardImageModal(stay)}
                              title="Change Card Top Image"
                              className="relative w-12 h-12 rounded-xl overflow-hidden border border-stone-700 hover:border-emerald-400 shrink-0 group cursor-pointer transition-colors"
                            >
                              <img
                                src={safeSrc(stay.galleryImages?.[0] || stay.coverImage, DEFAULT_PLACE_IMAGE)}
                                alt={stay.realBusinessName}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <Camera className="w-3.5 h-3.5 text-emerald-300" />
                              </span>
                            </button>
                            <div>
                              <div className="font-bold text-white flex items-center gap-1.5">
                                <span>{stay.propertyName || stay.realBusinessName}</span>
                                <span className="px-1.5 py-0.5 rounded bg-stone-800 text-emerald-400 font-mono text-[10px] font-bold">
                                  {stay.code}
                                </span>
                              </div>
                              <div className="text-[11px] text-stone-400 font-mono">{stay.maskedTitle}</div>
                              <div className="text-[10.5px] text-stone-300 tabular-nums mt-0.5">
                                {stay.maxGuests > 0 ? `Max ${stay.maxGuests} Guests` : 'Max Guests: —'} ·{' '}
                                {stay.bathrooms > 0 ? `${stay.bathrooms} Baths` : 'Baths: —'} ·{' '}
                                {stay.bedrooms > 0 ? `${stay.bedrooms} Beds` : 'Beds: —'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-medium text-stone-300">{stay.township}</div>
                          <div className="text-[11px] text-stone-500 truncate max-w-[200px]">
                            {stay.proximityDesc || `Verified Stay · ${stay.township}`}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="space-y-0.5 text-[11px] tabular-nums">
                            <div>
                              <span className="text-stone-400">Weekday: </span>
                              <span className="font-bold text-emerald-400">
                                {formatPriceDisplay(
                                  hasPriceValue(stay.weekdayPricePerNight)
                                    ? stay.weekdayPricePerNight
                                    : stay.pricePerNight > 0
                                    ? stay.pricePerNight
                                    : undefined
                                )}
                              </span>
                            </div>
                            <div>
                              <span className="text-stone-400">Weekend: </span>
                              <span className="font-bold text-amber-300">
                                {formatPriceDisplay(stay.weekendPricePerNight)}
                              </span>
                            </div>
                            <div>
                              <span className="text-stone-400">Holiday: </span>
                              <span className="font-bold text-rose-300">
                                {formatPriceDisplay(
                                  hasPriceValue(stay.holidayPricePerNight)
                                    ? stay.holidayPricePerNight
                                    : stay.peakPricePerNight
                                )}
                              </span>
                            </div>
                            <div className="text-[10px] text-stone-400 font-mono pt-0.5">
                              In {stay.checkInWindow || '—'} / Out {stay.checkOutWindow || '—'}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <select
                            aria-label={`Availability status for ${stay.propertyName || stay.realBusinessName}`}
                            value={stay.roomAvailabilityStatus || 'rooms_available'}
                            onChange={async (e) => {
                              const nextStatus = e.target.value as RoomAvailabilityStatus;
                              const updated = await firebaseService.updateAccommodationListingStatus(stay.id, nextStatus);
                              setAccommodationListings(updated);
                              if (typeof addActivity === 'function') {
                                addActivity(`Updated room availability for "${stay.propertyName || stay.realBusinessName}" to ${nextStatus}`);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer focus:outline-none ${
                              stay.roomAvailabilityStatus === 'rooms_available'
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : stay.roomAvailabilityStatus === 'limited_units'
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                            }`}
                          >
                            <option value="rooms_available" className="bg-stone-900 text-emerald-300">
                              Rooms Available
                            </option>
                            <option value="limited_units" className="bg-stone-900 text-amber-300">
                              Limited Units
                            </option>
                            <option value="fully_booked" className="bg-stone-900 text-rose-300">
                              Fully Booked
                            </option>
                          </select>
                        </td>
                        <td className="p-3">
                          <div className="font-medium text-white">{stay.ownerName}</div>
                          <div className="text-[11px] text-stone-400">{stay.whatsappNumber || stay.ownerPhone}</div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenAccomCardImageModal(stay)}
                              className="px-2 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/35 transition-colors cursor-pointer inline-flex items-center gap-1 text-[11px] font-bold"
                              title="Change Top Card Image"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Card Image</span>
                            </button>
                            {onOpenVendorDashboard && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const syncedVendor = await firebaseService.ensureVendorSyncedFromAccommodation(stay);
                                  setVendorListingsState(firebaseService.syncAllAdminStaysToVendors());
                                  onOpenVendorDashboard(syncedVendor.id);
                                }}
                                className="p-1.5 rounded-lg bg-teal-950/60 hover:bg-teal-900/70 text-teal-300 border border-teal-500/35 transition-colors cursor-pointer"
                                title="Manage in Vendor Dashboard"
                              >
                                <Store className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditAccom(stay)}
                              className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 transition-colors cursor-pointer"
                              title="Edit Listing"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAccom(stay.id, stay.realBusinessName)}
                              className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                              title="Delete Listing"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeAdminSection === 'bikes' && (
          /* Section: Cameron Highlands Verified Motorbike & Scooter Rentals Management */
          <div className="p-5 sm:p-6 rounded-3xl bg-stone-900/80 border border-cyan-500/25 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-stone-800">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Bike className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-base sm:text-lg font-black text-white">
                    Cameron Highlands Verified Motorbike &amp; Scooter Rentals
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px] font-black uppercase tabular-nums">
                    {motorbikePartners.length} Listed
                  </span>
                </div>
                <p className="text-xs text-stone-400 mt-1">
                  Admin Control Panel: Edit prices, availability, titles, or remove motorbike &amp; scooter rentals from the Verified Motorbike Rentals directory.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {motorbikePartners.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllBikePartners}
                    className="px-3 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border border-rose-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                    title="Clear all current Motorbike & Scooter entries to start fresh"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenAddBikePartnerModal}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg transition-all cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Motorbike Rental</span>
                </button>
              </div>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={adminBikeSearchQuery}
                onChange={(e) => setAdminBikeSearchQuery(e.target.value)}
                placeholder="Search by vendor/operator title, scooter model (e.g. NMAX, Vario), phone, or township..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950/80 border border-stone-800 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Motorbike & Scooter Rentals Table */}
            <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-950/60">
              <table className="w-full text-left border-collapse min-w-[760px]">
                <thead>
                  <tr className="border-b border-stone-800 text-[11px] font-extrabold uppercase text-stone-400 bg-stone-900/50">
                    <th className="p-3">Operator &amp; Fleet Models</th>
                    <th className="p-3">Township &amp; Operating</th>
                    <th className="p-3">Rates (RM / Day)</th>
                    <th className="p-3">Fleet Availability</th>
                    <th className="p-3">Vendor Contact</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800 text-xs text-stone-200">
                  {filteredMotorbikePartners.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-stone-500 italic">
                        {adminBikeSearchQuery.trim()
                          ? `No motorbike & scooter rental vendors found matching "${adminBikeSearchQuery}".`
                          : '0 motorbike & scooter rentals currently listed. Click "Add New Motorbike Rental" or verify a vendor to publish one.'}
                      </td>
                    </tr>
                  ) : (
                    filteredMotorbikePartners.map((partner) => {
                      const pkgs = partner.packages || [];
                      const lowestRate =
                        pkgs.length > 0
                          ? Math.min(...pkgs.map((p) => Number(p.dailyRateRm) || 0))
                          : null;
                      const linkedVendor = vendorListingsState.find(
                        (v) =>
                          v.id === partner.id ||
                          (partner.ownerEmail &&
                            v.ownerEmail &&
                            v.ownerEmail.toLowerCase() === partner.ownerEmail.toLowerCase())
                      );
                      const availValue =
                        partner.fleetAvailability === 'low'
                          ? 'limited'
                          : partner.fleetAvailability || 'high';

                      return (
                        <tr key={partner.id} className="hover:bg-stone-900/40 transition-colors">
                          <td className="p-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={safeSrc(partner.imageUrl, DEFAULT_PLACE_IMAGE)}
                                alt={partner.businessName}
                                className="w-11 h-11 rounded-xl object-cover border border-stone-800 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-white flex items-center gap-1.5">
                                  <span className="truncate max-w-[200px]">{partner.businessName}</span>
                                  {partner.isBookingEnabled !== false && (
                                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <div className="text-[11px] text-stone-400 truncate max-w-[220px]">
                                  {pkgs.length > 0
                                    ? `${pkgs.length} model${pkgs.length > 1 ? 's' : ''}: ${pkgs
                                        .slice(0, 2)
                                        .map((p) => p.name)
                                        .join(', ')}${pkgs.length > 2 ? '…' : ''}`
                                    : 'No fleet packages configured yet'}
                                </div>
                                {partner.ownerEmail && (
                                  <div className="text-[10px] text-stone-500 font-mono truncate max-w-[220px]">
                                    {partner.ownerEmail}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3 space-y-1">
                            <div className="font-medium text-stone-300">{partner.township}</div>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickUpdateBikePartner(partner, {
                                  operatingStatus: partner.operatingStatus === 'open' ? 'closed' : 'open',
                                })
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer transition-colors border ${
                                partner.operatingStatus === 'open'
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
                                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                              }`}
                              title="Click to toggle Open / Closed status"
                            >
                              {partner.operatingStatus === 'open' ? '● Open Now' : '● Closed'}
                            </button>
                          </td>
                          <td className="p-3 tabular-nums">
                            {lowestRate !== null ? (
                              <div>
                                <div className="font-bold text-cyan-300 font-mono">
                                  From RM {lowestRate}{' '}
                                  <span className="text-[10px] text-stone-500 font-normal">/ day</span>
                                </div>
                                {pkgs[0]?.depositRm !== undefined && (
                                  <div className="text-[10px] text-stone-400 font-mono">
                                    Deposit: RM {pkgs[0].depositRm}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-stone-500 italic">Direct Inquiry</span>
                            )}
                          </td>
                          <td className="p-3">
                            <select
                              value={availValue}
                              onChange={(e) =>
                                handleQuickUpdateBikePartner(partner, {
                                  fleetAvailability: e.target.value as any,
                                })
                              }
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase cursor-pointer border bg-stone-950 focus:outline-none ${
                                availValue === 'high'
                                  ? 'border-emerald-500/40 text-emerald-400'
                                  : availValue === 'medium'
                                  ? 'border-cyan-500/40 text-cyan-300'
                                  : availValue === 'limited'
                                  ? 'border-amber-500/40 text-amber-300'
                                  : 'border-rose-500/40 text-rose-300'
                              }`}
                              title="Quick change fleet availability"
                            >
                              <option value="high">Many Available</option>
                              <option value="medium">Moderate Units</option>
                              <option value="limited">Less Units Left</option>
                              <option value="sold_out">Zero Units</option>
                            </select>
                          </td>
                          <td className="p-3">
                            <div className="font-medium text-white font-mono">{partner.contactPhone}</div>
                            <div className="text-[11px] text-emerald-400 font-mono">
                              WA: {partner.whatsappNumber || partner.contactPhone}
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditBikePartner(partner)}
                                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 transition-colors cursor-pointer"
                                title="Edit Title, Prices, Packages & Availability"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-cyan-400" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBikePartner(partner.id, partner.businessName)}
                                className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30 transition-colors cursor-pointer"
                                title="Remove from Verified Motorbike Rentals"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeAdminSection === 'places' && (
            <div className="p-5 rounded-3xl bg-stone-900/80 border border-white/5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-stone-100">
                  Directory Places ({places.length} active listings)
                </h4>
                <button
                  onClick={handleOpenAddPlace}
                  className="text-xs text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Place</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-stone-900">
                    <tr className="border-b border-white/10 text-stone-400">
                      <th className="py-2">Name</th>
                      <th>Category</th>
                      <th>Township</th>
                      <th>Elevation</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {places.map((p) => (
                      <tr key={p.id} className="hover:bg-white/5">
                        <td className="py-2.5 font-bold text-stone-200">{p.name}</td>
                        <td className="capitalize text-stone-400">
                          {p.category === 'place_of_worship'
                            ? 'Place of Worship'
                            : p.category === 'masjid_surau'
                              ? 'Mosques & Prayer Halls'
                              : p.category.replace(/_/g, ' ')}
                        </td>
                        <td className="text-emerald-400">{p.township}</td>
                        <td className="font-mono text-stone-400">{p.elevation}</td>
                        <td className="text-right py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditPlace(p)}
                              className="p-1.5 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                              title="Edit Place"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await firebaseService.deletePlace(p.id);
                                addActivity(`Deleted place: ${p.name}`);
                                onRefreshData();
                              }}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer"
                              title="Delete Place"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeAdminSection === 'gallery' && (
          /* Section 2: Gallery Management Table */
          <div className="p-5 rounded-3xl bg-stone-900/80 border border-cyan-500/20 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-cyan-400" />
                <span>Gallery Management ({gallery.length} photos)</span>
              </h4>
              <button
                onClick={handleOpenAddGallery}
                className="text-xs text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Photo</span>
              </button>
            </div>

            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-stone-900">
                  <tr className="border-b border-white/10 text-stone-400">
                    <th className="py-2">Preview</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Township</th>
                    <th>Event Date</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {gallery
                    .filter(
                      (item, index, self) => index === self.findIndex((t) => t.id === item.id)
                    )
                    .map((item) => (
                      <tr key={item.id} className="hover:bg-white/5">
                        <td className="py-2">
                          <img
                            src={safeSrc(item.thumbnailUrl || item.imageUrl, DEFAULT_PLACE_IMAGE)}
                            alt={item.title}
                            className="w-10 h-10 rounded-lg object-cover border border-white/10"
                          />
                        </td>
                        <td className="font-bold text-stone-200">{item.title}</td>
                        <td className="text-cyan-300">{item.category}</td>
                        <td className="text-stone-300">
                          <div>{item.township === 'All' ? 'All Townships' : item.township}</div>
                          {typeof item.lat === 'number' && typeof item.lng === 'number' && (
                            <div className="text-[10px] font-mono text-emerald-400">
                              {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                            </div>
                          )}
                        </td>
                        <td className="font-mono text-stone-400">
                          {item.eventDate ? (
                            <span className="text-amber-300">
                              {item.eventDateTo && item.eventDateTo !== item.eventDate
                                ? `${item.eventDate} → ${item.eventDateTo}`
                                : item.eventDate}
                            </span>
                          ) : (
                            <span className="text-stone-500">{item.elevation || '—'}</span>
                          )}
                        </td>
                        <td className="text-right py-2">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditGallery(item)}
                              className="p-1.5 rounded-lg text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/20 transition-colors cursor-pointer"
                              title="Edit Photo Details"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await firebaseService.deleteGalleryItem(item.id);
                                addActivity(`Deleted gallery photo: ${item.title}`);
                                onRefreshData();
                              }}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer"
                              title="Delete Photo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {activeAdminSection === 'townships' && (
          /* Section 3: Dedicated Township Hubs & Facilities Management (9 Townships) */
          <div
            id="admin-townships-section"
            className="p-5 sm:p-6 rounded-3xl bg-stone-900/80 border border-blue-500/30 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-base sm:text-lg font-bold text-stone-100 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-blue-400" />
                  <span>Township Hubs &amp; Facilities Management (9 Townships)</span>
                </h4>
                <p className="text-xs text-stone-400 mt-0.5">
                  Manage clinics/hospitals, police stations, public restrooms, gas stations, cover
                  images, and attractions for each township.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300 font-mono text-xs self-start sm:self-auto">
                9 Active Hubs
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {ALL_9_TOWNSHIPS.map((townName) => {
                const custom = townshipHubs[townName];
                const defaultPortal = TOWNSHIP_PORTALS.find((t) => t.name === townName);
                const isCustom = !!custom;
                const img = custom?.imageUrl || defaultPortal?.imageUrl || FALLBACK_IMAGE;
                const desc =
                  custom?.description || defaultPortal?.description || `${townName} highland hub.`;
                const clinics =
                  custom?.clinicsOrHospitals || defaultPortal?.hospital || 'Local Clinic / Hospital';
                const police =
                  custom?.policeStation || defaultPortal?.police || `Balai Polis ${townName}`;
                const toilet =
                  custom?.publicToilet || defaultPortal?.publicToilet || 'Available in town center';
                const gas = custom?.gasStation || defaultPortal?.gasStation || 'Petrol station nearby';
                const attractions =
                  custom?.placesOfInterest || defaultPortal?.keyAttractions || ['Scenic Spots'];

                return (
                  <div
                    key={townName}
                    className="rounded-3xl p-4 bg-stone-950/70 border border-white/10 flex flex-col justify-between hover:border-blue-500/40 transition-all group"
                  >
                    <div className="space-y-3">
                      <div className="relative w-full h-36 rounded-2xl overflow-hidden">
                        <img
                          src={safeSrc(img, DEFAULT_PLACE_IMAGE)}
                          alt={townName}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute top-2.5 right-2.5">
                          {isCustom ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/85 backdrop-blur-md text-stone-950 font-bold text-[10px]">
                              Customized
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-stone-800/80 backdrop-blur-md text-stone-300 text-[10px]">
                              Default System
                            </span>
                          )}
                        </div>
                        <div className="absolute bottom-2.5 left-3 right-3">
                          <h5 className="font-bold text-white text-base leading-tight drop-shadow">
                            {townName}
                          </h5>
                          <p className="text-[11px] text-stone-300 line-clamp-1 mt-0.5 drop-shadow">
                            {desc}
                          </p>
                        </div>
                      </div>

                      {/* Facilities Preview */}
                      <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/5 space-y-1.5 text-xs">
                        <div className="flex items-center gap-2">
                          <Stethoscope className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="text-stone-300 font-semibold truncate">
                            <strong className="text-stone-400 font-normal">Clinic: </strong>
                            {clinics}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span className="text-stone-300 font-semibold truncate">
                            <strong className="text-stone-400 font-normal">Police: </strong>
                            {police}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="text-stone-300 font-semibold truncate">
                            <strong className="text-stone-400 font-normal">Toilet: </strong>
                            {toilet}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Fuel className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-stone-300 font-semibold truncate">
                            <strong className="text-stone-400 font-normal">Gas: </strong>
                            {gas}
                          </span>
                        </div>
                      </div>

                      {/* Places of Interest */}
                      <div>
                        <span className="text-[10px] uppercase font-bold text-stone-500 block mb-1">
                          Places of Interest
                        </span>
                        <div className="flex flex-wrap gap-1 max-h-14 overflow-hidden">
                          {(Array.isArray(attractions) ? attractions : [attractions])
                            .slice(0, 3)
                            .map((attr, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-lg bg-stone-900 text-stone-300 text-[10px] border border-white/5"
                              >
                                {attr}
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleOpenEditTownship(townName);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Info &amp; Image</span>
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleResetTownship(townName);
                          }}
                          className="p-2 rounded-xl bg-stone-800 hover:bg-rose-950/40 text-stone-400 hover:text-rose-300 border border-white/10 transition-colors cursor-pointer"
                          title="Reset to default initial info"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* ============================ MODALS ============================ */}

      {/* Modal: Add/Edit Place */}
      {showAddPlaceModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl bg-stone-900 border border-emerald-500/40 shadow-2xl relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-stone-900/95 backdrop-blur-md z-30 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-heading font-extrabold text-stone-100">
                      {editingPlaceId ? 'Edit Place' : 'Add New Place'}
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      Verified Highland Directory Entry &amp; GPS Navigator Pin
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddPlaceModal(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-white/10 transition-colors"
                  title="Close Form"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>

              <div className="overflow-y-auto px-6 py-5 flex-1 [scrollbar-width:thin] [scrollbar-color:#059669_transparent]">
                <form 
                  onSubmit={handleSavePlace} 
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
                      e.preventDefault();
                    }
                  }}
                  className="space-y-4"
                >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Place Name (EN)
                    </label>
                    <input
                      required
                      type="text"
                      value={placeName}
                      onChange={(e) => setPlaceName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Place Name (BM)
                    </label>
                    <input
                      type="text"
                      value={placeNameBm}
                      onChange={(e) => setPlaceNameBm(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Township</label>
                    <select
                      value={placeTownship}
                      onChange={(e) => {
                        const newTownship = e.target.value as Township;
                        setPlaceTownship(newTownship);
                        if (!editingPlaceId) {
                          const def = TOWNSHIP_DEFAULTS[newTownship];
                          if (def) {
                            setPlaceLat(def.lat.toFixed(5));
                            setPlaceLng(def.lng.toFixed(5));
                            setPlaceElevation(def.elevation);
                          }
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      {ALL_9_TOWNSHIPS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Main Category</label>
                    <select
                      value={placeCategory}
                      onChange={(e) => handleCategoryChange(e.target.value as MainCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      <option value="services_utilities">Services & Utilities</option>
                      <option value="food">Food & Beverages</option>
                      <option value="travel_tourism">Travel & Highland Tourism</option>
                      <option value="accommodation">Accommodation</option>
                      <option value="transport">Transport & Mobility Services</option>
                      <option value="local_services">Local Services, Amenities & Parking</option>
                      <option value="shopping">Shopping & Local Produce</option>
                      <option value="masjid_surau">Mosques & Prayer Halls</option>
                      <option value="place_of_worship">Place of Worship</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Sub-Category
                    </label>
                    <select
                      value={placeSubCategory}
                      onChange={(e) => setPlaceSubCategory(e.target.value as SubCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      {subCategoryOptions[placeCategory]?.map((sub) => (
                        <option key={sub.key} value={sub.key}>
                          {sub.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-stone-300">Latitude</label>
                      <button
                        type="button"
                        onClick={() => {
                          const def = TOWNSHIP_DEFAULTS[placeTownship];
                          if (def) setPlaceLat(def.lat.toFixed(5));
                        }}
                        className="text-[10px] text-emerald-400 hover:text-emerald-300 underline font-semibold cursor-pointer"
                      >
                        Use {placeTownship} Lat
                      </button>
                    </div>
                    <input
                      type="text"
                      value={placeLat}
                      onChange={(e) => setPlaceLat(e.target.value)}
                      placeholder="e.g. 4.4715"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-stone-300">Longitude</label>
                      <button
                        type="button"
                        onClick={() => {
                          const def = TOWNSHIP_DEFAULTS[placeTownship];
                          if (def) setPlaceLng(def.lng.toFixed(5));
                        }}
                        className="text-[10px] text-emerald-400 hover:text-emerald-300 underline font-semibold cursor-pointer"
                      >
                        Use {placeTownship} Lng
                      </button>
                    </div>
                    <input
                      type="text"
                      value={placeLng}
                      onChange={(e) => setPlaceLng(e.target.value)}
                      placeholder="e.g. 101.3805"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-2 -mt-1 text-[10px] text-stone-400 flex items-center gap-1">
                    <span className="text-emerald-400 font-bold">📍 Map Pin:</span>
                    <span>An interactive pin will be automatically generated at this latitude/longitude on the Intelligent Map Navigator.</span>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Place Image (Paste Web URL or Upload File)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="https://images.unsplash.com/... or paste image URL"
                        value={placeImageUrl}
                        onChange={(e) => setPlaceImageUrl(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      />
                      <label className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-xs font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer flex items-center justify-center gap-1.5 shrink-0 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Local Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleImageUpload(e, setPlaceImageUrl)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Elevation (e.g. 1,540 m)
                    </label>
                    <input
                      type="text"
                      value={placeElevation}
                      onChange={(e) => setPlaceElevation(e.target.value)}
                      placeholder="e.g. 1,540 m"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Contact Phone
                    </label>
                    <input
                      type="text"
                      value={placeContact}
                      onChange={(e) => setPlaceContact(e.target.value)}
                      placeholder="+60 5-491 1234"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      WhatsApp Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={placeWhatsappNumber}
                      onChange={(e) => setPlaceWhatsappNumber(e.target.value)}
                      placeholder="+6012-3456789"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Pricing / Admission Rate
                    </label>
                    <input
                      type="text"
                      value={placePriceRange}
                      onChange={(e) => setPlacePriceRange(e.target.value)}
                      placeholder="e.g. RM 15 - RM 45 or Free"
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                    <label className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={placeIsFree}
                        onChange={(e) => setPlaceIsFree(e.target.checked)}
                        className="rounded border-white/20 bg-stone-800 text-emerald-500 focus:ring-0"
                      />
                      <span>Free Entry / No Charge</span>
                    </label>
                  </div>
                </div>

                {safeSrc(placeImageUrl) && (
                  <div className="w-full">
                    <label className="text-xs font-bold text-stone-300 block mb-1">
                      Image Preview
                    </label>
                    <div className="relative w-full h-48 rounded-xl overflow-hidden border border-white/10 bg-stone-800 flex items-center justify-center">
                      <img src={safeSrc(placeImageUrl)} alt="Preview" className="w-full h-full object-cover" />
                    </div>
                  </div>
                )}

                {/* Operational Badges & Facilities Status */}
                <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-white/10 space-y-3">
                  <h4 className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Operational Badges &amp; Status Indicators</span>
                  </h4>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        Real-Time Status
                      </label>
                      <select
                        value={placeRealTimeStatus}
                        onChange={(e) => setPlaceRealTimeStatus(e.target.value as VendorRealTimeStatus)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      >
                        <option value="open">🟢 Open Now (Dibuka Masa Nyata)</option>
                        <option value="busy">🟡 High Crowd / Busy (Sesak / Orang Ramai)</option>
                        <option value="sold_out">🟣 Tickets / Slots Full (Tiket / Slot Habis)</option>
                        <option value="closed_roadworks">🔴 Closed / Roadworks (Tutup / Kerja Jalan)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        Parking Facilities
                      </label>
                      <select
                        value={placeParkingStatus}
                        onChange={(e) => setPlaceParkingStatus(e.target.value as ParkingStatus)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      >
                        <option value="not_applicable">Not Applicable (Tidak Berkaitan)</option>
                        <option value="private_available">🅿️ Private Park Available (Parkir Khas Ada)</option>
                        <option value="street_busy">🚘 Public Parking (Parkir Awam)</option>
                        <option value="valet_only">🔑 Valet Parking Only (Parkir Valet Sahaja)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        Total Parking Bays
                      </label>
                      <input
                        type="number"
                        value={placeTotalBays}
                        onChange={(e) => setPlaceTotalBays(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="e.g. 120"
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        Available Parking Bays
                      </label>
                      <input
                        type="number"
                        value={placeAvailableBays}
                        onChange={(e) => setPlaceAvailableBays(e.target.value === '' ? '' : Number(e.target.value))}
                        placeholder="e.g. 85"
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        DIY Farm Harvest Status
                      </label>
                      <select
                        value={placeDiyHarvestStatus}
                        onChange={(e) => setPlaceDiyHarvestStatus(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      >
                        <option value="none">Not Applicable (Tidak Berkaitan)</option>
                        <option value="picking_open">🍓 DIY Harvest Open (Petik Buah Dibuka)</option>
                        <option value="farm_open_no_picking">🧺 Farm Open - No DIY (Ladang Buka / Tiada Petik)</option>
                        <option value="closed_season">❄ Off-Season Harvest (Luar Musim Tuai)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">
                        Room / Homestay Availability
                      </label>
                      <select
                        value={placeRoomAvailabilityStatus}
                        onChange={(e) => setPlaceRoomAvailabilityStatus(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      >
                        <option value="none">Not Applicable (Tidak Berkaitan)</option>
                        <option value="rooms_available">🏨 Rooms Available (Bilik / Apartment Ada)</option>
                        <option value="limited_units">⚡ Limited Units Left (Unit Terhad Sahaja)</option>
                        <option value="fully_booked">🔴 Fully Booked (Penuh Tempah)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">
                    Location Address
                  </label>
                  <input
                    type="text"
                    value={placeLocation}
                    onChange={(e) => setPlaceLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                {/* Daily Operating Hours */}
                <div className="p-4 rounded-2xl bg-stone-900/90 border border-white/10 space-y-4 shadow-inner">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-emerald-400" />
                        <h4 className="text-sm font-bold text-stone-100">
                          Daily Operating Schedule (Monday – Sunday)
                        </h4>
                      </div>
                      <p className="text-[11px] text-stone-400 mt-0.5">
                        Set custom opening and closing times per day. Toggle "Closed" for non-operating days.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-0">
                      <button
                        type="button"
                        onClick={() => handleCopyDayToAll('Monday')}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 transition flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3 text-emerald-400" />
                        <span>Copy Mon to All</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePresetWeekdays}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 transition cursor-pointer"
                      >
                        Weekdays Only
                      </button>
                      <button
                        type="button"
                        onClick={handlePresetAllOpen}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-emerald-400 border border-emerald-500/20 transition cursor-pointer"
                      >
                        All 7 Days Open
                      </button>
                      <button
                        type="button"
                        onClick={handlePresetAll24Hours}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 border border-amber-500/20 transition cursor-pointer"
                      >
                        24 Hours
                      </button>
                    </div>
                  </div>

                  {copySuccessDay && (
                    <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied {copySuccessDay}'s schedule to all days successfully!</span>
                    </div>
                  )}

                  <div className="space-y-2">
                    {weeklySchedule.map((schedule) => {
                      const isClosed = !schedule.isOpen || isPlaceClosed;
                      const formattedFrom = formatTimeTo12Hour(schedule.from);
                      const formattedTo = formatTimeTo12Hour(schedule.to);

                      return (
                        <div
                          key={schedule.day}
                          className={`p-2.5 sm:p-3 rounded-xl border transition-all ${
                            isClosed
                              ? 'bg-rose-950/20 border-rose-900/30 opacity-80'
                              : 'bg-stone-800/80 border-white/5 hover:border-white/15'
                          }`}
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                            <div className="flex items-center justify-between md:justify-start gap-3 min-w-[170px]">
                              <span className={`text-xs font-bold ${isClosed ? 'text-stone-400 line-through' : 'text-stone-100'}`}>
                                {schedule.day}
                              </span>

                              <button
                                type="button"
                                disabled={isPlaceClosed}
                                onClick={() => handleDayToggle(schedule.day)}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                  schedule.isOpen && !isPlaceClosed
                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30'
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    schedule.isOpen && !isPlaceClosed ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'
                                  }`}
                                />
                                {schedule.isOpen && !isPlaceClosed ? 'OPEN' : 'CLOSED'}
                              </button>
                            </div>

                            <div className="flex-1 flex flex-wrap items-center gap-2 sm:gap-3">
                              {schedule.isOpen && !isPlaceClosed ? (
                                <>
                                  <div className="flex items-center gap-1.5">
                                    <label className="text-[10px] uppercase font-bold text-stone-400">Opens</label>
                                    <input
                                      type="time"
                                      value={schedule.from}
                                      onChange={(e) => handleDayTimeChange(schedule.day, 'from', e.target.value)}
                                      className="px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-xs text-stone-100 font-mono outline-none focus:border-emerald-500 transition"
                                    />
                                    <span className="text-[11px] font-mono text-emerald-400 font-bold bg-black/40 px-1.5 py-0.5 rounded border border-white/5">
                                      {formattedFrom}
                                    </span>
                                  </div>

                                  <span className="text-stone-500 font-bold text-xs">to</span>

                                  <div className="flex items-center gap-1.5">
                                    <label className="text-[10px] uppercase font-bold text-stone-400">Closes</label>
                                    <input
                                      type="time"
                                      value={schedule.to}
                                      onChange={(e) => handleDayTimeChange(schedule.day, 'to', e.target.value)}
                                      className="px-2 py-1 rounded-lg bg-stone-900 border border-white/10 text-xs text-stone-100 font-mono outline-none focus:border-emerald-500 transition"
                                    />
                                    <span className="text-[11px] font-mono text-emerald-400 font-bold bg-black/40 px-1.5 py-0.5 rounded border border-white/5">
                                      {formattedTo}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                <div className="flex items-center justify-between w-full py-1">
                                  <span className="text-xs text-rose-300 font-semibold flex items-center gap-1.5">
                                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-rose-400" />
                                    Closed all day on {schedule.day}
                                  </span>
                                </div>
                              )}
                            </div>

                            {schedule.isOpen && !isPlaceClosed && (
                              <button
                                type="button"
                                onClick={() => handleCopyDayToAll(schedule.day)}
                                className="text-[10px] text-stone-400 hover:text-emerald-300 hover:bg-stone-700/60 p-1.5 rounded-md transition flex items-center gap-1 self-end md:self-auto cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span className="hidden sm:inline">Apply to all</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 text-xs">
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-2 text-stone-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isOpen24Hours}
                          disabled={isPlaceClosed}
                          onChange={(e) => {
                            setIsOpen24Hours(e.target.checked);
                            if (e.target.checked) handlePresetAll24Hours();
                          }}
                          className="rounded border-white/20 bg-stone-800 text-emerald-500 focus:ring-0"
                        />
                        <span className="font-semibold">Mark 24 Hours Everywhere</span>
                      </label>

                      <label className="flex items-center gap-2 text-rose-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isPlaceClosed}
                          onChange={(e) => setIsPlaceClosed(e.target.checked)}
                          className="rounded border-rose-500/40 bg-stone-800 text-rose-500 focus:ring-0"
                        />
                        <span className="font-bold">Temporarily Closed (All Days)</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Check-In / Check-Out Toggle Section */}
                <div className="p-4 rounded-2xl bg-stone-800/60 border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-stone-100 block">Enable Check-In / Check-Out Times</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHasCheckTimes(!hasCheckTimes)}
                      className={`w-12 h-6 flex items-center rounded-full p-1 transition-colors duration-300 cursor-pointer ${
                        hasCheckTimes ? 'bg-emerald-600' : 'bg-stone-700'
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-300 ${
                          hasCheckTimes ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {hasCheckTimes && (
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="text-xs font-bold text-stone-300 block mb-1">Check-in</label>
                        <input
                          type="time"
                          value={placeCheckIn}
                          onChange={(e) => setPlaceCheckIn(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-stone-300 block mb-1">Check-out</label>
                        <input
                          type="time"
                          value={placeCheckOut}
                          onChange={(e) => setPlaceCheckOut(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Itinerary Planner Visibility Toggle */}
                <div className="flex items-center justify-between p-4 rounded-2xl bg-stone-800/40 border border-emerald-500/20 group hover:border-emerald-500/40 transition-all">
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-xl transition-colors ${placeIncludeInPlanner ? 'bg-emerald-500/20 text-emerald-400' : 'bg-stone-700 text-stone-500'}`}>
                      <Navigation className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-stone-100">Show in Itinerary Planner</h4>
                      <p className="text-[10px] text-stone-400">If enabled, this place will appear as a selectable activity in the AI Itinerary Planner.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPlaceIncludeInPlanner(!placeIncludeInPlanner)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${placeIncludeInPlanner ? 'bg-emerald-600' : 'bg-stone-700'}`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${placeIncludeInPlanner ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Description (EN)</label>
                    <textarea
                      required
                      rows={2}
                      value={placeDescription}
                      onChange={(e) => setPlaceDescription(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Description (BM)</label>
                    <textarea
                      required
                      rows={2}
                      value={placeDescriptionBm}
                      onChange={(e) => setPlaceDescriptionBm(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Google Maps URL (Optional)</label>
                    <input
                      type="text"
                      value={placeGoogleMapsUrl}
                      onChange={(e) => setPlaceGoogleMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Waze URL (Optional)</label>
                    <input
                      type="text"
                      value={placeWazeUrl}
                      onChange={(e) => setPlaceWazeUrl(e.target.value)}
                      placeholder="https://waze.com/ul?..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Visitor Notes / Route Advisory (Optional)</label>
                  <input
                    type="text"
                    value={placeRecommendedAlternative}
                    onChange={(e) => setPlaceRecommendedAlternative(e.target.value)}
                    placeholder="e.g. Best visited before 10 AM or park at town square"
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Tags (Comma separated)</label>
                  <input
                    type="text"
                    value={placeTags}
                    onChange={(e) => setPlaceTags(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                <div className="flex gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowAddPlaceModal(false)}
                    className="flex-1 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-300 hover:text-white cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer shadow-lg shadow-emerald-950/60 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-4 h-4 inline mr-1" />
                    <span>Save Place</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

     {/* Modal: Add/Edit Gallery Photo */}
      {showGalleryModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 my-auto bg-stone-900 border border-cyan-500/30 shadow-2xl relative"
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10 sticky top-0 bg-stone-900/95 backdrop-blur-md z-30 pt-1">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-xl font-heading font-extrabold text-stone-100">
                    {editingGalleryId ? 'Edit Gallery Photo' : 'Add Gallery Photo'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowGalleryModal(false);
                    setEditingGalleryId(null);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>

              <form 
                onSubmit={handleSaveGallery} 
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'submit') {
                    e.preventDefault();
                  }
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Title</label>
                    <input
                      required
                      type="text"
                      value={galleryTitle}
                      onChange={(e) => setGalleryTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Category</label>
                    <select
                      value={galleryCategory}
                      onChange={(e) => setGalleryCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      <option value="Agricultural">Agricultural</option>
                      <option value="Nature">Nature</option>
                      <option value="Food & Culture">Food & Culture</option>
                      <option value="Agritourism">Agritourism</option>
                      <option value="Culture & Landmark">Culture & Landmark</option>
                      <option value="Attractions">Attractions</option>
                      <option value="Scenic Escapes">Scenic Escapes</option>
                      <option value="Under the Sun">Under the Sun</option>
                      <option value="Markets & Souvenirs">Markets & Souvenirs</option>
                      <option value="Events">Events</option>
                      <option value="History">History</option>
                      <option value="Notice">Notice</option>
                    </select>
                    <p className="text-[10px] text-cyan-400/90 font-medium mt-1">
                      Note: Select the category that best describes this highland spotlight for proper tagging and filtering.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Elevation</label>
                    <input
                      type="text"
                      value={galleryElevation}
                      onChange={(e) => setGalleryElevation(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Location Township</label>
                    <select
                      value={galleryTownship}
                      onChange={(e) => setGalleryTownship(e.target.value as Township | 'All')}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      <option value="All">All Townships</option>
                      {[
                        'Ringlet',
                        'Bertam Valley',
                        'Habu',
                        'Tanah Rata',
                        'Brinchang',
                        'Kea Farm',
                        'Tringkap',
                        'Kuala Terla',
                        'Kampung Raja',
                        'Blue Valley'
                      ].map((town) => (
                        <option key={town} value={town}>{town}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Event / Happening Date (Optional)</span>
                    </span>
                    <span className="text-[10px] text-amber-400/90 font-medium">
                      Auto-removes 24h after past
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Date From</label>
                      <input
                        type="date"
                        value={galleryEventDate}
                        onChange={(e) => setGalleryEventDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Date To (Optional)</label>
                      <input
                        type="date"
                        value={galleryEventDateTo}
                        onChange={(e) => setGalleryEventDateTo(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-stone-800/50 border border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Map Pin Coordinates (for Interactive Map)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const def = TOWNSHIP_DEFAULTS[galleryTownship] || TOWNSHIP_DEFAULTS['All'];
                        setGalleryLat(String(def.lat));
                        setGalleryLng(String(def.lng));
                      }}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      Use {galleryTownship === 'All' ? 'All Townships' : galleryTownship} Coords
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Latitude</label>
                      <input
                        type="number"
                        step="any"
                        value={galleryLat}
                        onChange={(e) => setGalleryLat(e.target.value)}
                        placeholder={String((TOWNSHIP_DEFAULTS[galleryTownship] || TOWNSHIP_DEFAULTS['All']).lat)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 font-mono outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Longitude</label>
                      <input
                        type="number"
                        step="any"
                        value={galleryLng}
                        onChange={(e) => setGalleryLng(e.target.value)}
                        placeholder={String((TOWNSHIP_DEFAULTS[galleryTownship] || TOWNSHIP_DEFAULTS['All']).lng)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 font-mono outline-none"
                      />
                    </div>
                  </div>
                </div>

              <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Image (Paste URL or Upload File)</label>
                  <input
                    type="url"
                    value={galleryImageUrl}
                    onChange={(e) => setGalleryImageUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/... (Paste image URL)"
                    className="w-full px-3 py-2 mb-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setGalleryImageUrl)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none text-stone-400 cursor-pointer"
                  />
                </div>

                {safeSrc(galleryImageUrl) && (
                  <div className="w-full">
                    <label className="text-xs font-bold text-stone-300 block mb-1">Image Preview (Adaptive Fit)</label>
                    <div className="w-full h-auto max-h-[60vh] flex items-center justify-center bg-stone-950/80 rounded-xl overflow-hidden border border-white/10 p-2">
                      <img
                        src={safeSrc(galleryImageUrl)}
                        alt="Preview"
                        className="object-contain w-auto h-auto max-w-full max-h-[60vh] rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={galleryDesc}
                    onChange={(e) => setGalleryDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                <div className="flex gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setShowGalleryModal(false);
                      setEditingGalleryId(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-stone-800 text-xs text-stone-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-600 text-white font-bold text-xs cursor-pointer"
              >
                {editingGalleryId ? 'Update Photo' : 'Save Photo'}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

      {/* Modal: Event */}
      {showAddEventModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 my-auto bg-stone-900 border border-amber-500/30 shadow-2xl relative"
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10 sticky top-0 bg-stone-900/95 backdrop-blur-md z-30 pt-1">
                <div className="flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-amber-400" />
                  <h3 className="text-xl font-heading font-extrabold text-stone-100">Add Event</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddEventModal(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>

              <form 
                onSubmit={handleSaveEvent} 
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'submit') {
                    e.preventDefault();
                  }
                }}
                className="space-y-4"
              >
                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Event Title</label>
                  <input
                    required
                    type="text"
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="e.g. Cameron Highlands Flower Festival"
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Date From</label>
                    <input
                      required
                      type="date"
                      value={eventDateFrom}
                      onChange={(e) => setEventDateFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Date To (Optional)</label>
                    <input
                      type="date"
                      value={eventDateTo}
                      onChange={(e) => setEventDateTo(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-amber-400/90">
                  Events automatically expire and remove 24 hours after the end date has passed.
                </p>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Location (Township)</label>
                  <select
                    value={eventTown}
                    onChange={(e) => setEventTown(e.target.value as Township)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  >
                    {ALL_9_TOWNSHIPS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Latitude (Optional)</label>
                    <input
                      type="number"
                      step="any"
                      value={eventLat}
                      onChange={(e) => setEventLat(e.target.value)}
                      placeholder={String((TOWNSHIP_DEFAULTS[eventTown] || TOWNSHIP_DEFAULTS['Brinchang']).lat)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Longitude (Optional)</label>
                    <input
                      type="number"
                      step="any"
                      value={eventLng}
                      onChange={(e) => setEventLng(e.target.value)}
                      placeholder={String((TOWNSHIP_DEFAULTS[eventTown] || TOWNSHIP_DEFAULTS['Brinchang']).lng)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 font-mono outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Description</label>
                  <textarea
                    rows={3}
                    value={eventDesc}
                    onChange={(e) => setEventDesc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                  />
                </div>

                <div className="flex gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowAddEventModal(false)}
                    className="flex-1 py-2.5 rounded-xl bg-stone-800 text-xs text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-amber-600 text-white font-bold text-xs cursor-pointer"
                  >
                    Save Event
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Modal: User / Register Vendor on Behalf */}
      {showAddUserModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-6 my-auto bg-stone-900 border border-purple-500/30 shadow-2xl relative"
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10 sticky top-0 bg-stone-900/95 backdrop-blur-md z-30 pt-1">
                <div>
                  <h3 className="text-lg sm:text-xl font-heading font-extrabold text-stone-100">
                    Add User / Register Vendor on Behalf
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    Register a traveler or pre-verify a business vendor with their Google (@gmail.com) email
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddUserModal(false);
                    setNewUserFormError(null);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-white/10 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>

              <form 
                onSubmit={handleSaveUser} 
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'submit') {
                    e.preventDefault();
                  }
                }}
                className="space-y-4"
              >
                {/* Role Switcher */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-stone-950 border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setNewUserRole('user');
                      setNewUserFormError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      newUserRole === 'user'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>Standard User</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewUserRole('vendor');
                      setNewUserFormError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      newUserRole === 'vendor'
                        ? 'bg-amber-600 text-white shadow'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                    <span>Vendor (On Behalf)</span>
                  </button>
                </div>

                {newUserFormError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{newUserFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">Full Name / Owner Name</label>
                    <input
                      required
                      type="text"
                      placeholder="e.g. Encik Hafiz"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">WhatsApp / Phone Number</label>
                    <input
                      required
                      type="tel"
                      placeholder="+6012-3456789"
                      value={newUserPhone}
                      onChange={(e) => setNewUserPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">
                    Google Email Account (@gmail.com)
                  </label>
                  <input
                    required
                    type="email"
                    placeholder="vendor.business@gmail.com"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-emerald-500"
                  />
                  {newUserRole === 'vendor' && (
                    <p className="text-[11px] text-amber-300/90 mt-1">
                      When this user signs in with this Google account, they will be redirected straight to the Vendor Dashboard to manage and update their listing.
                    </p>
                  )}
                </div>

                {newUserRole === 'user' ? (
                  <div>
                    <label className="text-xs font-bold text-stone-300 block mb-1">User Type</label>
                    <select
                      value={newUserType}
                      onChange={(e) => setNewUserType(e.target.value as 'local' | 'tourist')}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none"
                    >
                      <option value="local">Local / Resident</option>
                      <option value="tourist">Tourist / Visitor</option>
                    </select>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                      <Store className="w-4 h-4" />
                      <span>Vendor Business Profile (Auto-Verified)</span>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-stone-300 block mb-1">Business Name *</label>
                      <input
                        required={newUserRole === 'vendor'}
                        type="text"
                        placeholder="e.g. Tanah Rata Highland Villa"
                        value={newVendorBizName}
                        onChange={(e) => setNewVendorBizName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-stone-300 block mb-1">Business Sector &amp; Category</label>
                        <select
                          value={normalizeHomestayTaxonomySubCategory(newVendorSubCategory)}
                          onChange={(e) => setNewVendorSubCategory(e.target.value as SubCategory)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500"
                        >
                          {BUSINESS_TAXONOMY.map((sector) => (
                            <optgroup key={sector.id} label={sector.name}>
                              {sector.categories.map((cat) => (
                                <option key={cat.id} value={cat.id}>
                                  {cat.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-stone-300 block mb-1">Township</label>
                        <select
                          value={newVendorTownship}
                          onChange={(e) => setNewVendorTownship(e.target.value as Township)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500"
                        >
                          {ALL_9_TOWNSHIPS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-stone-300 block mb-1">Business Area / Location Notes</label>
                      <input
                        type="text"
                        placeholder="e.g. Jalan Masjid, Tanah Rata"
                        value={newVendorAddress}
                        onChange={(e) => setNewVendorAddress(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-stone-300 block mb-1">Short Description</label>
                      <textarea
                        rows={2}
                        placeholder="Highlight what this vendor offers..."
                        value={newVendorDescription}
                        onChange={(e) => setNewVendorDescription(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddUserModal(false);
                      setNewUserFormError(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-stone-800 text-xs text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingNewUser}
                    className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer disabled:opacity-50 ${
                      newUserRole === 'vendor'
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-purple-600 hover:bg-purple-500'
                    }`}
                  >
                    {isSavingNewUser
                      ? 'Registering...'
                      : newUserRole === 'vendor'
                      ? 'Register Vendor on Behalf'
                      : 'Save User'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Modal: Export */}
      {showExportModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-3xl p-6 my-auto bg-stone-900 border border-emerald-500/30 shadow-2xl relative"
            >
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="absolute top-5 right-5 p-1.5 rounded-full bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2 mb-2">
                <CheckCircle className="w-5 h-5 text-emerald-400" />
                <h3 className="text-lg font-bold text-stone-100">Export JSON Structure</h3>
              </div>

              <div className="p-4 rounded-2xl bg-stone-950 font-mono text-[11px] text-emerald-300 max-h-60 overflow-y-auto border border-white/10">
                <pre>{exportDataJson}</pre>
              </div>

              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="px-4 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Modal: Township Hub Edit */}
      {showTownshipModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-hidden animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 my-auto bg-stone-900 border border-blue-500/30 shadow-2xl relative"
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10 sticky top-0 bg-stone-900/95 backdrop-blur-md z-30 pt-1">
                <div className="flex items-center gap-2">
                  <Building2 className="w-6 h-6 text-blue-400" />
                  <h3 className="text-xl font-heading font-extrabold text-stone-100">
                    Edit Township Hub: {editingTownship}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTownshipModal(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer border border-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>Close</span>
                </button>
              </div>
              <p className="text-xs text-stone-400 mb-6">
                Update essential facilities, police station, clinic/hospital, public toilet, gas
                station, places of interest, and cover image for {editingTownship}.
              </p>

              {townError && (
                <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{townError}</span>
                </div>
              )}

              <form 
                onSubmit={handleSaveTownship} 
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'submit') {
                    e.preventDefault();
                  }
                }}
                className="space-y-4"
              >
                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Township Description</label>
                  <textarea
                    rows={3}
                    value={townDesc}
                    onChange={(e) => setTownDesc(e.target.value)}
                    placeholder={`Describe ${editingTownship}...`}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">Cover Image</label>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      value={townImageUrl}
                      onChange={(e) => setTownImageUrl(e.target.value)}
                      placeholder="Image URL or upload local file below"
                      className="flex-1 px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                    />
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageUpload(e, setTownImageUrl)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none cursor-pointer"
                  />
                  {safeSrc(townImageUrl) && (
                    <div className="mt-2 relative w-full h-40 rounded-xl overflow-hidden border border-white/10 bg-stone-950">
                      <img
                        src={safeSrc(townImageUrl)}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] text-white">
                        Cover Preview
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-stone-300 flex items-center gap-1.5 mb-1">
                      <Stethoscope className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Clinics / Hospitals Available</span>
                    </label>
                    <input
                      type="text"
                      value={townClinics}
                      onChange={(e) => setTownClinics(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-300 flex items-center gap-1.5 mb-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                      <span>Police Station</span>
                    </label>
                    <input
                      type="text"
                      value={townPolice}
                      onChange={(e) => setTownPolice(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-300 flex items-center gap-1.5 mb-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      <span>Public Restroom / Toilet</span>
                    </label>
                    <input
                      type="text"
                      value={townToilet}
                      onChange={(e) => setTownToilet(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-300 flex items-center gap-1.5 mb-1">
                      <Fuel className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Gas / Petrol Station</span>
                    </label>
                    <input
                      type="text"
                      value={townGas}
                      onChange={(e) => setTownGas(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-300 block mb-1">
                    Places of Interest (Comma separated)
                  </label>
                  <input
                    type="text"
                    value={townPlacesInterest}
                    onChange={(e) => setTownPlacesInterest(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-xs text-stone-100 outline-none focus:border-blue-500"
                  />
                </div>

                {/* Prayer Times Section */}
                <div className="pt-4 border-t border-white/10 mt-2">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h4 className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">
                      Daily Prayer Times (JAKIM PHG06 • Cameron Highlands)
                    </h4>
                    <button
                      type="button"
                      onClick={handleSyncLivePrayerTimes}
                      disabled={isSyncingLivePrayers}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isSyncingLivePrayers ? 'Syncing PHG06...' : 'Sync Live PHG06'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Subuh</label>
                      <input
                        type="time"
                        value={subuhTime}
                        onChange={(e) => setSubuhTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Syuruk</label>
                      <input
                        type="time"
                        value={syurukTime}
                        onChange={(e) => setSyurukTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Zohor</label>
                      <input
                        type="time"
                        value={zohorTime}
                        onChange={(e) => setZohorTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Asar</label>
                      <input
                        type="time"
                        value={asarTime}
                        onChange={(e) => setAsarTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Maghrib</label>
                      <input
                        type="time"
                        value={maghribTime}
                        onChange={(e) => setMaghribTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-stone-400 block mb-1 uppercase">Isyak</label>
                      <input
                        type="time"
                        value={isyakTime}
                        onChange={(e) => setIsyakTime(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-stone-800 border border-white/5 text-xs text-stone-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    disabled={townSaving}
                    onClick={() => setShowTownshipModal(false)}
                    className="flex-1 py-2.5 rounded-xl bg-stone-800 text-xs font-bold text-stone-300 hover:bg-stone-700 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={townSaving}
                    onClick={(e) => handleSaveTownship(e)}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-lg shadow-blue-900/50 cursor-pointer flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {townSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving…</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save Township Hub</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Mobile Glass Cards Manager Modal */}
      {showHomeCardsModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-6 overflow-y-auto"
            onClick={() => {
              setShowHomeCardsModal(false);
              setConfirmDeleteCardId(null);
              setConfirmResetCards(false);
            }}
          >
            <div
              className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl bg-stone-900 border border-emerald-500/30 shadow-2xl p-5 sm:p-8 space-y-6 relative text-stone-100"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-heading font-extrabold text-stone-100">
                        Mobile Glass Cards Manager
                      </h3>
                      <span className="px-2 py-0.5 text-[10px] uppercase font-bold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        Live Mobile Feed
                      </span>
                    </div>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Customize the transparent glassmorphism cards displayed on the mobile home screen. Add, edit, reorder, change images, and toggle visibility.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenAddCard}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Card</span>
                  </button>
                  {confirmResetCards ? (
                    <div className="flex items-center gap-1.5 bg-rose-950/80 border border-rose-500/40 px-2 py-1 rounded-xl">
                      <span className="text-[11px] text-rose-300 font-bold">Reset layout?</span>
                      <button
                        type="button"
                        onClick={handleResetCards}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetCards(false)}
                        className="px-2 py-1 text-stone-400 hover:text-stone-200 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetCards(true)}
                      className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold border border-white/10 flex items-center gap-1.5 transition-all cursor-pointer"
                      title="Reset to default screenshot layout"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-stone-400" />
                      <span>Reset Defaults</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setShowHomeCardsModal(false);
                      setConfirmDeleteCardId(null);
                      setConfirmResetCards(false);
                    }}
                    className="p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer ml-1"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Cards List Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {homeCards
                  .sort((a, b) => a.order - b.order)
                  .map((card) => {
                    const isConfirmingDelete = confirmDeleteCardId === card.id;
                    return (
                      <div
                        key={card.id}
                        className={`rounded-2xl p-4 border transition-all flex flex-col justify-between relative overflow-hidden ${
                          card.isActive
                            ? 'bg-stone-950/80 border-emerald-500/20 hover:border-emerald-500/40'
                            : 'bg-stone-950/40 border-stone-800/80 opacity-60'
                        }`}
                      >
                        {/* Top row: badge, order, size */}
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-mono font-bold text-emerald-400 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                              #{card.order} {card.type.toUpperCase()}
                            </span>
                            <span className="text-[9px] font-mono text-stone-400 px-1.5 py-0.5 rounded bg-stone-800">
                              {card.size || 'half'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleCardActive(card)}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 cursor-pointer transition-colors ${
                              card.isActive
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-stone-800 text-stone-400 border border-stone-700'
                            }`}
                            title={card.isActive ? 'Visible on mobile (click to hide)' : 'Hidden on mobile (click to show)'}
                          >
                            {card.isActive ? <Eye className="w-3 h-3 text-emerald-400" /> : <EyeOff className="w-3 h-3 text-stone-400" />}
                            <span>{card.isActive ? 'Active' : 'Hidden'}</span>
                          </button>
                        </div>

                        {/* Card Preview Miniature */}
                        <div className="relative h-28 rounded-xl overflow-hidden border border-white/10 bg-stone-900 my-2 group">
                          {safeSrc(card.imageUrl) ? (
                            <img
                              src={safeSrc(card.imageUrl)}
                              alt={card.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-emerald-950/60 to-stone-900 flex items-center justify-center text-stone-500 text-xs">
                              No background image
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-2.5 flex flex-col justify-end">
                            {card.badge && (
                              <span className="self-start text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-500/80 text-white mb-1 shadow">
                                {card.badge}
                              </span>
                            )}
                            <h5 className="text-xs font-bold text-white leading-tight drop-shadow">
                              {card.title}
                            </h5>
                            {card.subtitle && (
                              <p className="text-[10px] text-stone-300 line-clamp-1 drop-shadow">
                                {card.subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Meta info & Action target */}
                        <div className="text-[11px] text-stone-400 space-y-1 mb-3 pt-1 border-t border-white/5">
                          <div className="flex justify-between items-center text-[10px]">
                            <span className="text-stone-500">Action:</span>
                            <span className="font-mono text-emerald-400">{card.buttonAction || 'open-weather'}</span>
                          </div>
                          {card.buttonText && (
                            <div className="flex justify-between items-center text-[10px]">
                              <span className="text-stone-500">Button:</span>
                              <span className="text-stone-200">{card.buttonText}</span>
                            </div>
                          )}
                        </div>

                        {/* Card Actions */}
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-2 w-full justify-between bg-rose-950/80 p-1.5 rounded-xl border border-rose-500/40">
                              <span className="text-[10px] text-rose-300 font-bold">Delete?</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCard(card.id)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCardId(null)}
                                  className="px-2 py-0.5 text-stone-400 text-[10px] cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEditCard(card)}
                                className="flex-1 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Edit Card</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCardId(card.id)}
                                className="p-1.5 rounded-xl bg-stone-800/80 hover:bg-rose-900/40 text-stone-400 hover:text-rose-300 border border-white/5 transition-colors cursor-pointer"
                                title="Delete card"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Footer */}
              <div className="pt-4 border-t border-white/10 flex justify-between items-center">
                <span className="text-xs text-stone-400">
                  {homeCards.length} cards total ({homeCards.filter((c) => c.isActive).length} active)
                </span>
                <button
                  onClick={() => {
                    setShowHomeCardsModal(false);
                    setConfirmDeleteCardId(null);
                    setConfirmResetCards(false);
                  }}
                  className="px-6 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold cursor-pointer transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Submodal for Add / Edit Card */}
      {isAddEditCardModalOpen &&
        renderModal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-6 overflow-y-auto"
            onClick={() => setIsAddEditCardModalOpen(false)}
          >
            <div
              className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-stone-900 border border-emerald-500/40 shadow-2xl p-6 sm:p-7 space-y-5 relative text-stone-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                    {editingCard ? <Edit3 className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                  </div>
                  <div>
                    <h4 className="text-lg font-heading font-bold text-stone-100">
                      {editingCard ? 'Edit Mobile Glass Card' : 'Add New Mobile Glass Card'}
                    </h4>
                    <p className="text-xs text-stone-400">
                      Configure card content, visual background, sizing, and tap behavior.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddEditCardModalOpen(false)}
                  className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {cardFormError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{cardFormError}</span>
                </div>
              )}

              <div className="space-y-4 text-xs">
                {/* Title & Subtitle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">
                      Card Title <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={cardFormTitle}
                      onChange={(e) => setCardFormTitle(e.target.value)}
                      placeholder="e.g. Plan Your Highland Escape"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Subtitle / Price / Rating</label>
                    <input
                      type="text"
                      value={cardFormSubtitle}
                      onChange={(e) => setCardFormSubtitle(e.target.value)}
                      placeholder="e.g. $80/night  ★ 4.8"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Type, Size, Order */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Card Type</label>
                    <select
                      value={cardFormType}
                      onChange={(e) => setCardFormType(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    >
                      <option value="weather">Weather (Microclimate)</option>
                      <option value="hazard">Hazard / Live Camera</option>
                      <option value="map">Mountain Map Banner</option>
                      <option value="itinerary">Itinerary / Stays</option>
                      <option value="party">Find My Party</option>
                      <option value="bike">Bike Rentals (Highland E-Bikes)</option>
                      <option value="sos">Emergency SOS Button</option>
                      <option value="custom">Custom Experience</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Card Width</label>
                    <select
                      value={cardFormSize}
                      onChange={(e) => setCardFormSize(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    >
                      <option value="half">Half Width (2 cols)</option>
                      <option value="full">Full Width Banner</option>
                      <option value="wide">Wide Card</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Display Order</label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={cardFormOrder}
                      onChange={(e) => setCardFormOrder(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Tag / Badge */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Tag (e.g. Sunrise, Highland Mist)</label>
                    <input
                      type="text"
                      value={cardFormTag}
                      onChange={(e) => setCardFormTag(e.target.value)}
                      placeholder="e.g. Sunrise"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Badge (e.g. • LIVE, ★ 4.9)</label>
                    <input
                      type="text"
                      value={cardFormBadge}
                      onChange={(e) => setCardFormBadge(e.target.value)}
                      placeholder="e.g. • LIVE"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Button Text & Button Action */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Button Label</label>
                    <input
                      type="text"
                      value={cardFormButtonText}
                      onChange={(e) => setCardFormButtonText(e.target.value)}
                      placeholder="e.g. Explore Now, Book Stay"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-stone-300">Tap / Click Action</label>
                    <select
                      value={cardFormButtonAction}
                      onChange={(e) => setCardFormButtonAction(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    >
                      <option value="open-weather">Open Weather Forecast</option>
                      <option value="open-traffic">Open Traffic &amp; Hazards</option>
                      <option value="open-map">Open Interactive Map</option>
                      <option value="open-itinerary">Open Itinerary / Stays</option>
                      <option value="open-rentals">Open Motorbike Rentals</option>
                      <option value="open-party">Open Find My Party</option>
                      <option value="open-sos">Open Emergency SOS</option>
                      <option value="open-chat">Open Community Chat Lounge</option>
                      <option value="open-trail-engine">Open Offline Trail Engine</option>
                    </select>
                  </div>
                </div>

                {/* Background Image & Upload */}
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-stone-300">Background Image</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cardFormImageUrl}
                      onChange={(e) => setCardFormImageUrl(e.target.value)}
                      placeholder="Paste image URL (e.g. Unsplash or web URL)..."
                      className="flex-1 px-3 py-2 rounded-xl bg-stone-950 border border-white/10 text-stone-100 outline-none focus:border-emerald-500"
                    />
                    <label className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold text-center cursor-pointer transition-colors flex items-center gap-1.5 shrink-0">
                      <Upload className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            setCardFormError('Uploading...');
                            const url = await firebaseService.uploadImage(file, 'mobile_home_cards');
                            setCardFormImageUrl(url);
                            setCardFormError(null);
                          } catch (err) {
                            console.error('Failed to upload image:', err);
                            setCardFormError('Failed to upload image');
                          }
                        }}
                      />
                    </label>
                  </div>
                  {safeSrc(cardFormImageUrl) && (
                    <div className="relative h-28 rounded-xl overflow-hidden border border-white/10 mt-2">
                      <img src={safeSrc(cardFormImageUrl)} alt="Preview" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setCardFormImageUrl('')}
                        className="absolute top-2 right-2 p-1 rounded-full bg-black/70 hover:bg-black text-white text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Active Switch */}
                <div className="flex items-center gap-3 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cardFormIsActive}
                      onChange={(e) => setCardFormIsActive(e.target.checked)}
                      className="rounded border-white/20 text-emerald-500 focus:ring-emerald-400 w-4 h-4 bg-stone-950 cursor-pointer"
                    />
                    <span className="text-xs font-medium text-stone-200">
                      Active (show this card on mobile home screen)
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setIsAddEditCardModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCard}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{editingCard ? 'Update Card' : 'Save Card'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Ticket & Attraction Pricing Manager Modal */}
      {showFarmTicketModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
            onClick={(e) => {
              e.stopPropagation();
              setShowFarmTicketModal(false);
            }}
          >
            <div
              className="w-full max-w-6xl rounded-3xl bg-stone-900 border border-rose-500/40 shadow-2xl flex flex-col max-h-[95vh] relative"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-5 border-b border-white/10 bg-stone-900/95 backdrop-blur-md sticky top-0 z-10 rounded-t-3xl">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-rose-500/20 text-rose-400">
                    <Ticket className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-heading font-extrabold text-stone-100">
                      Ticket &amp; Attraction Manager
                    </h3>
                    <p className="text-xs text-stone-400">
                      Manage 2026 entry fees, GPS pins, categories, and citizenship notes in Firestore
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowFarmTicketModal(false);
                  }}
                  className="p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form onSubmit={handleSaveTicket} className="lg:col-span-5 space-y-4">
                  <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/75 border border-white/10 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-stone-300 uppercase tracking-wider">
                        {editingTicketId ? 'Edit Ticket Record' : 'Add New Attraction Ticket'}
                      </h4>
                      {editingTicketId && (
                        <button
                          type="button"
                          onClick={handleOpenAddTicket}
                          className="text-[11px] font-bold text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          + New Entry
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                        Attraction Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={ticketForm.attraction ?? ticketForm.name ?? ''}
                        onChange={(e) =>
                          setTicketForm({
                            ...ticketForm,
                            attraction: e.target.value,
                            name: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-sm text-stone-100 outline-none focus:border-rose-500 transition-colors"
                        placeholder="e.g. Cameron Highlands Flora Park"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                        Detailed Location / Street / KM Landmark *
                      </label>
                      <input
                        type="text"
                        value={ticketForm.detailedLocation ?? ticketForm.location ?? ''}
                        onChange={(e) =>
                          setTicketForm({
                            ...ticketForm,
                            detailedLocation: e.target.value,
                            location: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500 transition-colors"
                        placeholder="e.g. Lot 191, Jalan Kea Farm, 39100 Brinchang"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                          Township
                        </label>
                        <select
                          value={ticketForm.township || 'Brinchang'}
                          onChange={(e) => {
                            const nextTown = e.target.value as Township;
                            const center = TICKET_TOWNSHIP_CENTERS[nextTown];
                            setTicketForm({
                              ...ticketForm,
                              township: nextTown,
                              ...(center && !editingTicketId ? { lat: center.lat, lng: center.lng } : {}),
                            });
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500 transition-colors"
                        >
                          {ALL_9_TOWNSHIPS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => {
                            const center =
                              TICKET_TOWNSHIP_CENTERS[String(ticketForm.township || 'Brinchang')] ||
                              { lat: 4.4926, lng: 101.3887 };
                            setTicketForm({
                              ...ticketForm,
                              lat: center.lat,
                              lng: center.lng,
                            });
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          Use {ticketForm.township || 'Town'} Center Pin
                        </button>
                      </div>
                    </div>

                    {/* GPS Coordinates + Interactive Pin Picker */}
                    <div className="p-3 rounded-xl bg-stone-900/70 border border-white/10 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 uppercase">
                            Latitude (lat)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={ticketForm.lat ?? 4.4926}
                            onChange={(e) =>
                              setTicketForm({
                                ...ticketForm,
                                lat: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-white/10 text-xs font-mono text-stone-100 outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 uppercase">
                            Longitude (lng)
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={ticketForm.lng ?? 101.3887}
                            onChange={(e) =>
                              setTicketForm({
                                ...ticketForm,
                                lng: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-white/10 text-xs font-mono text-stone-100 outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                      <TicketMapPinPicker
                        lat={Number(ticketForm.lat ?? 4.4926)}
                        lng={Number(ticketForm.lng ?? 101.3887)}
                        onChange={({ lat, lng }) =>
                          setTicketForm((prev) => ({
                            ...prev,
                            lat,
                            lng,
                          }))
                        }
                      />
                    </div>

                    {/* Main Category & Sub-Category */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                          Main Category
                        </label>
                        <select
                          value={ticketForm.mainCategory || 'Floral & Gardens'}
                          onChange={(e) => {
                            const nextMain = e.target.value;
                            const subs = TICKET_SUB_CATEGORIES_BY_MAIN[nextMain] || [];
                            setTicketForm({
                              ...ticketForm,
                              mainCategory: nextMain,
                              subCategory: subs[0] || ticketForm.subCategory || 'Flower Park',
                            });
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500 transition-colors"
                        >
                          {TICKET_MAIN_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                          Sub-Category
                        </label>
                        <select
                          value={ticketForm.subCategory || 'Flower Park'}
                          onChange={(e) =>
                            setTicketForm({
                              ...ticketForm,
                              subCategory: e.target.value,
                            })
                          }
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500 transition-colors"
                        >
                          {Array.from(
                            new Set([
                              ...(TICKET_SUB_CATEGORIES_BY_MAIN[
                                ticketForm.mainCategory || 'Floral & Gardens'
                              ] || []),
                              ...ALL_TICKET_SUB_CATEGORIES,
                            ])
                          ).map((sub) => (
                            <option key={sub} value={sub}>
                              {sub}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Free Admission Checkbox */}
                    <label className="flex items-center gap-3 p-3 rounded-xl bg-stone-900/60 border border-white/10 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(ticketForm.freeAdmission)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setTicketForm({
                            ...ticketForm,
                            freeAdmission: checked,
                            isFree: checked,
                            adultPriceCitizen: checked && !ticketForm.adultPriceCitizen ? 'Free' : ticketForm.adultPriceCitizen,
                            adultPriceNonCitizen: checked && !ticketForm.adultPriceNonCitizen ? 'Free' : ticketForm.adultPriceNonCitizen,
                            childPriceCitizen: checked && !ticketForm.childPriceCitizen ? 'Free' : ticketForm.childPriceCitizen,
                            childPriceNonCitizen: checked && !ticketForm.childPriceNonCitizen ? 'Free' : ticketForm.childPriceNonCitizen,
                            seniorPriceCitizen: checked && !ticketForm.seniorPriceCitizen ? 'Free' : ticketForm.seniorPriceCitizen,
                            seniorPriceNonCitizen: checked && !ticketForm.seniorPriceNonCitizen ? 'Free' : ticketForm.seniorPriceNonCitizen,
                          });
                        }}
                        className="w-4 h-4 rounded border-white/10 text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span className="text-xs font-bold text-stone-100">
                        Free Admission (Displays FREE ENTRY badge)
                      </span>
                    </label>

                    {/* Tiered Pricing: Citizen & Non-Citizen for Adult, Child, Senior */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {/* Adult Citizen & Non-Citizen */}
                      <div className="p-3 rounded-2xl bg-stone-900/60 border border-white/10 space-y-2">
                        <div className="text-[10px] font-black uppercase text-emerald-400">Adult Pricing</div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Citizen (MyKad)</label>
                          <input
                            type="text"
                            value={ticketForm.adultPriceCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, adultPriceCitizen: e.target.value, adultPrice: e.target.value })}
                            placeholder="e.g. RM50"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Non-Citizen</label>
                          <input
                            type="text"
                            value={ticketForm.adultPriceNonCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, adultPriceNonCitizen: e.target.value })}
                            placeholder="e.g. RM50"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                      </div>

                      {/* Child Citizen & Non-Citizen */}
                      <div className="p-3 rounded-2xl bg-stone-900/60 border border-white/10 space-y-2">
                        <div className="text-[10px] font-black uppercase text-cyan-400">Child Pricing</div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Citizen (MyKad)</label>
                          <input
                            type="text"
                            value={ticketForm.childPriceCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, childPriceCitizen: e.target.value, childPrice: e.target.value })}
                            placeholder="e.g. RM10"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Non-Citizen</label>
                          <input
                            type="text"
                            value={ticketForm.childPriceNonCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, childPriceNonCitizen: e.target.value })}
                            placeholder="e.g. RM10"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                      </div>

                      {/* Senior Citizen & Non-Citizen */}
                      <div className="p-3 rounded-2xl bg-stone-900/60 border border-white/10 space-y-2">
                        <div className="text-[10px] font-black uppercase text-indigo-400">Senior Pricing</div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Citizen (MyKad)</label>
                          <input
                            type="text"
                            value={ticketForm.seniorPriceCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, seniorPriceCitizen: e.target.value, seniorPrice: e.target.value })}
                            placeholder="e.g. RM40"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-0.5">Non-Citizen</label>
                          <input
                            type="text"
                            value={ticketForm.seniorPriceNonCitizen ?? ''}
                            onChange={(e) => setTicketForm({ ...ticketForm, seniorPriceNonCitizen: e.target.value })}
                            placeholder="e.g. RM40"
                            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Citizenship Tiers & Notes */}
                    <div>
                      <label className="block text-[10px] font-bold text-stone-400 mb-1 ml-1 uppercase">
                        Notes &amp; Citizenship Tiers (MyKad / Non-Citizen / Closures)
                      </label>
                      <textarea
                        rows={3}
                        value={ticketForm.notesAndCitizenshipTiers ?? ''}
                        onChange={(e) =>
                          setTicketForm({
                            ...ticketForm,
                            notesAndCitizenshipTiers: e.target.value,
                            description: e.target.value,
                          })
                        }
                        placeholder="e.g. Same rate for MyKad & Non-Citizens. Closed Mondays."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 outline-none focus:border-rose-500 resize-y"
                      />
                    </div>

                    <div className="pt-2 flex gap-2">
                      <button
                        type="submit"
                        disabled={!String(ticketForm.attraction || ticketForm.name || '').trim()}
                        className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Save className="w-4 h-4" />
                        <span>{editingTicketId ? 'Update Ticket' : 'Create Ticket'}</span>
                      </button>
                      {editingTicketId && (
                        <button
                          type="button"
                          onClick={handleOpenAddTicket}
                          className="px-4 py-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold transition-all cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </form>

                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-rose-400" />
                      <span>Current Ticket Records ({farmTickets.length})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={handleSeedDefaultTickets}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold cursor-pointer transition-colors"
                    >
                      Sync 2026 Verified Defaults
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {farmTickets.length === 0 ? (
                      <div className="col-span-full py-12 text-center bg-stone-950/50 rounded-3xl border border-dashed border-white/10">
                        <Ticket className="w-10 h-10 text-stone-700 mx-auto mb-3 opacity-20" />
                        <p className="text-sm text-stone-500 italic">
                          No ticket records found. Create one on the left or sync 2026 defaults.
                        </p>
                      </div>
                    ) : (
                      farmTickets.map((rawTicket) => {
                        const ticket = normalizeFarmTicket(rawTicket);
                        return (
                          <div
                            key={ticket.id}
                            className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                              editingTicketId === ticket.id
                                ? 'bg-rose-950/20 border-rose-500/50 shadow-lg shadow-rose-950/20'
                                : 'bg-stone-950/70 border-white/10 hover:border-white/20'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex justify-between items-start gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                    <span
                                      className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                        ticket.freeAdmission
                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                      }`}
                                    >
                                      {ticket.freeAdmission ? 'FREE ENTRY' : 'PAID'}
                                    </span>
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                                      {ticket.mainCategory}
                                    </span>
                                    <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                                      {ticket.subCategory}
                                    </span>
                                  </div>
                                  <h5 className="text-sm font-bold text-stone-100 leading-tight">
                                    {ticket.attraction}
                                  </h5>
                                  <p className="text-[10px] text-stone-400 flex items-center gap-1 mt-0.5">
                                    <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                                    <span className="truncate">
                                      {ticket.township} · {ticket.lat.toFixed(4)}, {ticket.lng.toFixed(4)}
                                    </span>
                                  </p>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditTicket(ticket)}
                                    className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-colors cursor-pointer"
                                    title="Edit Ticket"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTicket(ticket.id)}
                                    className="p-1.5 rounded-lg bg-stone-800 hover:bg-rose-900/40 text-stone-400 hover:text-rose-400 transition-colors cursor-pointer"
                                    title="Delete Ticket"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="text-[11px] text-stone-300 space-y-0.5 bg-stone-900/70 rounded-xl p-2.5 border border-white/5">
                                <div>
                                  <span className="text-stone-400">Adult:</span>{' '}
                                  <strong className="text-amber-300">{ticket.adultPrice}</strong>
                                </div>
                                <div>
                                  <span className="text-stone-400">Child:</span>{' '}
                                  <span className="text-stone-200">{ticket.childPrice}</span>
                                </div>
                                <div>
                                  <span className="text-stone-400">Senior:</span>{' '}
                                  <span className="text-stone-200">{ticket.seniorPrice}</span>
                                </div>
                              </div>

                              {ticket.notesAndCitizenshipTiers && (
                                <p className="text-[10px] text-stone-400 line-clamp-2 leading-relaxed">
                                  {ticket.notesAndCitizenshipTiers}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-white/10 bg-stone-950/60 flex justify-end sticky bottom-0 rounded-b-3xl">
                <button
                  type="button"
                  onClick={() => setShowFarmTicketModal(false)}
                  className="px-6 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all cursor-pointer border border-white/5"
                >
                  Close Manager
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Parking & EV Hubs Manager Modal */}
      {showParkingManagerModal &&
        renderModal(
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 backdrop-blur-md p-0 sm:p-4 overflow-hidden">
            <div className="w-full max-w-5xl h-full sm:h-[90vh] bg-stone-900 border border-amber-500/30 shadow-2xl flex flex-col overflow-hidden relative sm:rounded-3xl">
              <div className="p-4 sm:p-6 border-b border-white/10 bg-stone-900 flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-amber-500/20 text-amber-400">
                    <Car className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-heading font-extrabold text-stone-100">
                      Parking & EV Hubs Manager
                    </h3>
                    <p className="text-xs text-stone-400">Manage real-time bay capacity and charging stations</p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowParkingManagerModal(false);
                  }}
                  className="p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-1 space-y-4">
                    <div className="p-5 rounded-3xl bg-stone-950/80 border border-amber-500/20 space-y-4">
                      <div className="flex items-center gap-2 text-amber-400">
                        <Plus className="w-5 h-5" />
                        <h4 className="font-bold">Add New Location</h4>
                      </div>
                      <p className="text-[11px] text-stone-400 leading-relaxed">
                        Create a new parking complex or EV charging station. Locations added here will immediately appear in the visitor's Finder tool.
                      </p>
                      <button
                        onClick={() => {
                          setShowParkingManagerModal(false);
                          handleOpenAddParkingHub();
                        }}
                        className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-lg transition-all flex items-center justify-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Launch Creation Form</span>
                      </button>
                    </div>

                    {/* Quick Stats for Admin */}
                    <div className="p-5 rounded-3xl bg-stone-950/50 border border-white/5 space-y-3">
                      <h4 className="text-[10px] font-black text-stone-500 uppercase tracking-widest">Network Summary</h4>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-3 rounded-2xl bg-stone-900 border border-white/5">
                          <span className="text-[9px] text-stone-500 block uppercase">Total Hubs</span>
                          <span className="text-lg font-black text-stone-200">
                            {places.filter(p => p.subCategory === 'fuel_ev_charging' || p.subCategory === 'parking' || p.tags.some(t => t.toLowerCase().includes('parking'))).length}
                          </span>
                        </div>
                        <div className="p-3 rounded-2xl bg-stone-900 border border-white/5">
                          <span className="text-[9px] text-stone-500 block uppercase">Free Bays</span>
                          <span className="text-lg font-black text-emerald-400">
                            {places.reduce((acc, p) => acc + (p.availableBays || 0), 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-2 space-y-4">
                    <h4 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-amber-400" />
                      <span>Registered Parking & EV Locations</span>
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-1 gap-3">
                      {places.filter(p => {
                        const isEvSubcat = p.subCategory === 'fuel_ev_charging' || p.subCategory === 'parking';
                        const hasParkingTag = p.tags.some(t => t.toLowerCase().includes('parking') || t.toLowerCase().includes('ev'));
                        return isEvSubcat || hasParkingTag;
                      }).length === 0 ? (
                        <div className="py-12 text-center bg-stone-950/50 rounded-3xl border border-dashed border-white/10">
                          <Car className="w-10 h-10 text-stone-700 mx-auto mb-3 opacity-20" />
                          <p className="text-sm text-stone-500 italic">No parking hubs found in directory.</p>
                        </div>
                      ) : (
                        places
                          .filter(p => {
                            const isEvSubcat = p.subCategory === 'fuel_ev_charging' || p.subCategory === 'parking';
                            const hasParkingTag = p.tags.some(t => t.toLowerCase().includes('parking') || t.toLowerCase().includes('ev'));
                            return isEvSubcat || hasParkingTag;
                          })
                          .map((hub) => (
                            <div 
                              key={hub.id} 
                              className="p-4 rounded-2xl bg-stone-950/70 border border-white/10 hover:border-amber-500/30 transition-all group"
                            >
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                <div className="flex items-center gap-3">
                                  <div className={`p-2 rounded-xl ${hub.subCategory === 'fuel_ev_charging' ? 'bg-amber-500/10 text-amber-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                                    {hub.subCategory === 'fuel_ev_charging' ? <Zap className="w-5 h-5" /> : <Car className="w-5 h-5" />}
                                  </div>
                                  <div>
                                    <h5 className="text-sm font-bold text-stone-100 group-hover:text-amber-300 transition-colors">{hub.name}</h5>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      <span className="text-[10px] text-stone-400 flex items-center gap-1">
                                        <MapPin className="w-3 h-3" />
                                        {hub.township}
                                      </span>
                                      <span className="text-[10px] font-mono font-bold text-amber-500 bg-amber-500/10 px-1.5 rounded">
                                        {hub.availableBays || 0} / {hub.totalBays || 0} BAYS
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                
                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                  <button
                                    onClick={() => {
                                      setShowParkingManagerModal(false);
                                      handleOpenEditPlace(hub);
                                    }}
                                    className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    onClick={async () => {
                                      if (window.confirm(`Delete parking hub "${hub.name}"?`)) {
                                        await firebaseService.deletePlace(hub.id);
                                        onRefreshData();
                                        addActivity(`Deleted parking hub: ${hub.name}`);
                                      }
                                    }}
                                    className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-rose-900/40 text-stone-400 hover:text-rose-400 transition-colors"
                                    title="Remove Hub"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-white/10 bg-stone-950/60 flex justify-end sticky bottom-0">
                <button
                  onClick={() => setShowParkingManagerModal(false)}
                  className="px-6 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all cursor-pointer border border-white/5"
                >
                  Close Manager
                </button>
              </div>
            </div>
          </div>
        ) as any}

      {/* View User Details Modal */}
      {selectedUserForView &&
        renderModal(
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedUserForView(null);
            }}
          >
            <div
              className="w-full max-w-lg rounded-3xl bg-stone-900 border border-purple-500/40 shadow-2xl p-6 space-y-6 relative"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-purple-500/20 text-purple-400">
                    <Users className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl font-heading font-extrabold text-stone-100">
                      User Profile Details
                    </h3>
                    <p className="text-xs text-stone-400">Registered Cameron Highlands App User</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedUserForView(null)}
                  className="p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-2xl bg-stone-950/70 border border-white/5 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-stone-400 font-medium">Full Name:</span>
                    <span className="font-bold text-stone-100 text-sm">
                      {selectedUserForView.fullName || selectedUserForView.displayName || 'N/A'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-stone-400 font-medium">Email Address:</span>
                    <span className="font-mono font-bold text-purple-300">
                      {selectedUserForView.email || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => handleToggleBlock(selectedUserForView)}
                  className={`px-4 py-2 rounded-xl font-bold text-xs cursor-pointer transition-colors ${
                    selectedUserForView.isBlocked
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-amber-600 hover:bg-amber-500 text-white'
                  }`}
                >
                  {selectedUserForView.isBlocked ? 'Unblock Account' : 'Block Account'}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleRole(selectedUserForView)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer transition-colors"
                >
                  Toggle Admin Role
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoveUser(selectedUserForView)}
                  className="px-4 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white font-bold text-xs cursor-pointer transition-colors"
                >
                  Delete User
                </button>

                <button
                  onClick={() => setSelectedUserForView(null)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        ) as any}

        {/* Add / Edit Homestay Listing Modal */}
        {showAddAccomModal &&
          renderModal(
            <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-2xl bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    <BedDouble className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">
                      {selectedAccomForEdit ? 'Edit Homestay Listing' : 'Add New Homestay Listing'}
                    </h3>
                    <p className="text-xs text-stone-400">
                      {selectedAccomForEdit
                        ? `Editing "${selectedAccomForEdit.realBusinessName}"`
                        : 'Create a verified homestay listing for Cameron Highlands Verified Stays'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddAccomModal(false);
                    setSelectedAccomForEdit(null);
                  }}
                  className="p-2 rounded-xl bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveAccomSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Property / Homestay Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={accomFormName}
                      onChange={(e) => setAccomFormName(e.target.value)}
                      placeholder="e.g. Park View Apartment"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Listing Code
                    </label>
                    <input
                      type="text"
                      value={accomFormCode}
                      onChange={(e) => setAccomFormCode(e.target.value)}
                      placeholder="e.g. CH-0427"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${selectedAccomForEdit ? 'md:grid-cols-2' : ''} gap-4`}>
                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Township
                    </label>
                    <select
                      value={accomFormTownship}
                      onChange={(e) => setAccomFormTownship(e.target.value as Township)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-emerald-500"
                    >
                      {ALL_9_TOWNSHIPS.map((town) => (
                        <option key={town} value={town}>
                          {town}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedAccomForEdit && (
                    <div>
                      <label className="block text-stone-300 font-bold mb-1">
                        Room Availability Status (Admin Override)
                      </label>
                      <select
                        value={accomFormStatus}
                        onChange={(e) => setAccomFormStatus(e.target.value as RoomAvailabilityStatus)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="rooms_available">Rooms Available</option>
                        <option value="limited_units">Limited Units Left</option>
                        <option value="fully_booked">Fully Booked / Sold Out</option>
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-stone-300 font-bold mb-1">
                    Full Address &amp; Location Description
                  </label>
                  <input
                    type="text"
                    value={accomFormAddress}
                    onChange={(e) => setAccomFormAddress(e.target.value)}
                    placeholder="e.g. Park View Apartments, Persiaran Camellia 4, 39000 Tanah Rata"
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-200 font-bold text-xs">
                      Price Per Night (RM) — Three-Tier Pricing
                    </span>
                    <span className="text-[10px] text-stone-400">
                      Enter fixed amount or range (e.g. 100-180 or RM 150 - 220)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-emerald-300 font-bold mb-1 text-[11px]">
                        Weekdays (Sunday – Thursday)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 font-mono text-[11px]">
                          RM
                        </span>
                        <input
                          type="text"
                          value={accomFormWeekdayPrice}
                          onChange={(e) => setAccomFormWeekdayPrice(e.target.value)}
                          placeholder="e.g. 100-180 or RM 150 - 220"
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-white placeholder-stone-600 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-amber-300 font-bold mb-1 text-[11px]">
                        Weekends (Friday – Saturday / Sunday)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 font-mono text-[11px]">
                          RM
                        </span>
                        <input
                          type="text"
                          value={accomFormWeekendPrice}
                          onChange={(e) => setAccomFormWeekendPrice(e.target.value)}
                          placeholder="e.g. 180-240 or RM 200 - 280"
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-white placeholder-stone-600 font-mono tabular-nums focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-rose-300 font-bold mb-1 text-[11px]">
                        School &amp; Public Holidays
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 font-mono text-[11px]">
                          RM
                        </span>
                        <input
                          type="text"
                          value={accomFormHolidayPrice}
                          onChange={(e) => setAccomFormHolidayPrice(e.target.value)}
                          placeholder="e.g. 220-320 or RM 250 - 350"
                          className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-white placeholder-stone-600 font-mono tabular-nums focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Check-in Time
                    </label>
                    <input
                      type="time"
                      value={accomFormCheckIn}
                      onChange={(e) => setAccomFormCheckIn(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono focus:outline-none focus:border-emerald-500 cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Check-out Time
                    </label>
                    <input
                      type="time"
                      value={accomFormCheckOut}
                      onChange={(e) => setAccomFormCheckOut(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono focus:outline-none focus:border-emerald-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Bedrooms
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={accomFormBedrooms}
                      onChange={(e) => setAccomFormBedrooms(e.target.value.replace(/\D/g, ''))}
                      placeholder=""
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Number of Bathrooms
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={accomFormBathrooms}
                      onChange={(e) => setAccomFormBathrooms(e.target.value.replace(/\D/g, ''))}
                      placeholder=""
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Max Guests
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={accomFormMaxGuests}
                      onChange={(e) => setAccomFormMaxGuests(e.target.value.replace(/\D/g, ''))}
                      placeholder=""
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Host Contact Name
                    </label>
                    <input
                      type="text"
                      value={accomFormHostName}
                      onChange={(e) => setAccomFormHostName(e.target.value)}
                      placeholder="e.g. Park View Host"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">
                      Host Phone / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={accomFormPhone}
                      onChange={(e) => setAccomFormPhone(e.target.value)}
                      placeholder="e.g. +60195484277"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-stone-300 font-bold">
                    Card Top Image (URL or Upload)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <img
                      src={safeSrc(accomFormCoverImage, DEFAULT_PLACE_IMAGE)}
                      alt="Homestay cover preview"
                      className="w-16 h-12 rounded-xl object-cover border border-stone-700 shrink-0 bg-stone-950"
                    />
                    <input
                      type="text"
                      value={accomFormCoverImage}
                      onChange={(e) => setAccomFormCoverImage(e.target.value)}
                      placeholder="https://images.unsplash.com/..."
                      className="flex-1 px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500"
                    />
                    <label className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-emerald-300 font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          const compressed = await handleCompressAccomImageFile(file);
                          if (compressed) {
                            setAccomFormCoverImage(compressed);
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddAccomModal(false);
                      setSelectedAccomForEdit(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingAccom}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold flex items-center gap-2 shadow-lg cursor-pointer"
                  >
                    {isSavingAccom ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>{selectedAccomForEdit ? 'Save Changes' : 'Create Homestay Listing'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) as any}

        {/* Individual Vendor Card Top Image Editor Modal */}
        {selectedAccomForImageEdit &&
          renderModal(
            <div className="fixed inset-0 z-[155] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <div className="w-full max-w-lg bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl relative">
                <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-white">
                        Change Card Top Image
                      </h3>
                      <p className="text-xs text-stone-400">
                        {selectedAccomForImageEdit.propertyName || selectedAccomForImageEdit.realBusinessName} ·{' '}
                        <span className="font-mono text-emerald-400">{selectedAccomForImageEdit.code}</span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAccomForImageEdit(null);
                      setAccomCardImageError(null);
                    }}
                    className="p-2 rounded-xl bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Live Verified Stays Card Top Banner Preview */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Verified Stays Card Top Preview
                  </div>
                  <div className="rounded-2xl overflow-hidden border border-emerald-500/40 bg-stone-950 shadow-xl">
                    <div className="relative h-[132px] overflow-hidden bg-stone-950">
                      <img
                        src={safeSrc(accomCardImageDraft, DEFAULT_PLACE_IMAGE)}
                        alt={selectedAccomForImageEdit.propertyName || selectedAccomForImageEdit.realBusinessName}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-transparent to-black/45 pointer-events-none" />
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md border border-white/20 text-white font-mono font-bold text-[10px]">
                            {selectedAccomForImageEdit.code}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-stone-950 text-[9.5px] font-black uppercase">
                            {selectedAccomForImageEdit.roomAvailabilityStatus === 'fully_booked'
                              ? 'Fully Booked'
                              : selectedAccomForImageEdit.roomAvailabilityStatus === 'limited_units'
                              ? 'Limited Units'
                              : 'Rooms Available'}
                          </span>
                        </div>
                      </div>
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-bold text-white">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-emerald-400" />
                          {selectedAccomForImageEdit.township}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/75 border border-white/15 text-[10px]">
                          {selectedAccomForImageEdit.propertyName || selectedAccomForImageEdit.realBusinessName}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveAccomCardImage} className="space-y-4 text-xs">
                  {/* Upload Photo */}
                  <div className="space-y-1.5">
                    <label className="block text-stone-300 font-bold">
                      Upload New Photo
                    </label>
                    <label className="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-stone-950 hover:bg-stone-800/80 border border-dashed border-emerald-500/40 text-emerald-300 font-bold cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>Choose Image File (JPG, PNG, WebP)</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          const compressed = await handleCompressAccomImageFile(file);
                          if (compressed) {
                            setAccomCardImageDraft(compressed);
                          }
                        }}
                      />
                    </label>
                  </div>

                  {/* Direct Image URL */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-stone-300 font-bold">
                        Or Paste Image URL
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setAccomCardImageDraft(
                            'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80'
                          );
                          setAccomCardImageError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-400 hover:text-emerald-300 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Default</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={accomCardImageDraft}
                      onChange={(e) => {
                        setAccomCardImageDraft(e.target.value);
                        setAccomCardImageError(null);
                      }}
                      placeholder="https://images.unsplash.com/... or /assets/..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-emerald-500 font-mono text-[11px]"
                    />
                  </div>

                  {accomCardImageError && (
                    <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 text-[11px] font-medium">
                      {accomCardImageError}
                    </div>
                  )}

                  <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccomForImageEdit(null);
                        setAccomCardImageError(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingAccomCardImage}
                      className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer"
                    >
                      {isSavingAccomCardImage ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4" />
                          <span>Save Card Image</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) as any}

        {/* Add / Edit Verified Motorbike & Scooter Rental Modal */}
        {showBikePartnerModal &&
          renderModal(
            <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <div className="w-full max-w-3xl bg-stone-900 border border-cyan-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto no-scrollbar">
                <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
                      <Bike className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-extrabold text-base text-white">
                        {selectedBikePartnerForEdit
                          ? 'Edit Motorbike & Scooter Rental Vendor'
                          : 'Add New Motorbike & Scooter Rental'}
                      </h3>
                      <p className="text-xs text-stone-400">
                        {selectedBikePartnerForEdit
                          ? `Editing "${selectedBikePartnerForEdit.businessName}" — updates directory & vendor controls`
                          : 'Create a verified operator in Cameron Highlands Verified Motorbike & Scooter Rentals'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBikePartnerModal(false);
                      setSelectedBikePartnerForEdit(null);
                    }}
                    className="p-2 rounded-xl bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveBikePartnerSubmit} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-stone-300 font-bold mb-1">
                        Operator / Business Title *
                      </label>
                      <input
                        type="text"
                        required
                        value={bikeFormBusinessName}
                        onChange={(e) => setBikeFormBusinessName(e.target.value)}
                        placeholder="e.g. Cameron Ridge Scooter Rentals"
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-300 font-bold mb-1">Township</label>
                      <select
                        value={bikeFormTownship}
                        onChange={(e) => setBikeFormTownship(e.target.value as Township)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-cyan-500"
                      >
                        {ALL_9_TOWNSHIPS.map((town) => (
                          <option key={town} value={town}>
                            {town}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-stone-300 font-bold mb-1">Fleet Availability</label>
                      <select
                        value={bikeFormFleetStatus}
                        onChange={(e) => setBikeFormFleetStatus(e.target.value as any)}
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="high">Many Units Available</option>
                        <option value="medium">Moderate Units Available</option>
                        <option value="limited">Less Units Left</option>
                        <option value="sold_out">Zero Units Available</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-300 font-bold mb-1">Operating Status</label>
                      <select
                        value={bikeFormOperatingStatus}
                        onChange={(e) => setBikeFormOperatingStatus(e.target.value as 'open' | 'closed')}
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-cyan-500"
                      >
                        <option value="open">Open Now</option>
                        <option value="closed">Closed / Temporarily Paused</option>
                      </select>
                    </div>

                    <div className="flex flex-col justify-end">
                      <button
                        type="button"
                        onClick={() => setBikeFormBookingEnabled((prev) => !prev)}
                        className={`w-full px-3 py-2 rounded-xl border font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          bikeFormBookingEnabled
                            ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-stone-950 border-stone-800 text-stone-400'
                        }`}
                      >
                        {bikeFormBookingEnabled ? (
                          <>
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Booking Enabled</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5 text-amber-400" />
                            <span>Booking Disabled</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-stone-300 font-bold mb-1">Contact Phone</label>
                      <input
                        type="text"
                        value={bikeFormPhone}
                        onChange={(e) => setBikeFormPhone(e.target.value)}
                        placeholder="+60195484277"
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono placeholder-stone-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-300 font-bold mb-1">WhatsApp Number</label>
                      <input
                        type="text"
                        value={bikeFormWhatsapp}
                        onChange={(e) => setBikeFormWhatsapp(e.target.value)}
                        placeholder="+60195484277"
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono placeholder-stone-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-300 font-bold mb-1">Vendor Owner Email</label>
                      <input
                        type="email"
                        value={bikeFormOwnerEmail}
                        onChange={(e) => setBikeFormOwnerEmail(e.target.value)}
                        placeholder="vendor@camgo.my"
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-stone-300 font-bold mb-1">Cover Image URL</label>
                    <input
                      type="text"
                      value={bikeFormImageUrl}
                      onChange={(e) => setBikeFormImageUrl(e.target.value)}
                      placeholder="https://images.unsplash.com/..."
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-600 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  {/* Bike Models & Package Pricing Editor */}
                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-cyan-300 text-xs uppercase tracking-wider">
                          Rental Packages &amp; Prices
                        </h4>
                        <p className="text-[11px] text-stone-400">
                          Edit scooter/motorbike model titles, daily/hourly RM rates, deposits, and helmet inclusions.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setBikeFormPackages((prev) => [
                            ...prev,
                            createDefaultMotorbikePackage(prev.length),
                          ])
                        }
                        className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/30 font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Bike Model</span>
                      </button>
                    </div>

                    {bikeFormPackages.length === 0 ? (
                      <div className="p-4 text-center text-stone-500 italic rounded-xl border border-dashed border-stone-800">
                        No rental packages added. Travelers will see a WhatsApp inquiry button, or click &quot;Add Bike Model&quot;.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {bikeFormPackages.map((pkg, idx) => (
                          <div
                            key={pkg.id || idx}
                            className="p-3 rounded-xl bg-stone-900 border border-stone-800 space-y-2.5"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                              <div className="sm:col-span-5">
                                <label className="block text-[10px] text-stone-400 font-bold mb-1">
                                  Model / Package Title *
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={pkg.name}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, name: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder="e.g. Yamaha NMAX 155cc"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-white"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[10px] text-stone-400 font-bold mb-1">
                                  CC / Engine Spec
                                </label>
                                <input
                                  type="text"
                                  value={pkg.cc || ''}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, cc: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder="e.g. 155cc ABS"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-200"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[10px] text-cyan-300 font-bold mb-1">
                                  Daily Price (RM)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={pkg.dailyRateRm}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, dailyRateRm: Number(e.target.value) }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-cyan-500/40 text-cyan-300 font-mono tabular-nums font-bold"
                                />
                              </div>

                              <div className="sm:col-span-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBikeFormPackages((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-2 rounded-lg bg-rose-950/50 hover:bg-rose-900 text-rose-300 border border-rose-500/30 cursor-pointer"
                                  title="Remove Model"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                              <div>
                                <label className="block text-[10px] text-stone-400 mb-1">
                                  Hourly Rate (RM)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={pkg.hourlyRateRm ?? 20}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, hourlyRateRm: Number(e.target.value) }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-white font-mono tabular-nums"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] text-stone-400 mb-1">
                                  Deposit (RM)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={pkg.depositRm ?? 100}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, depositRm: Number(e.target.value) }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-amber-300 font-mono tabular-nums font-bold"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] text-stone-400 mb-1">
                                  Helmets Included
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={pkg.helmetsIncluded ?? 2}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, helmetsIncluded: Number(e.target.value) }
                                          : item
                                      )
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-white font-mono tabular-nums"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] text-stone-400 mb-1">
                                  Package Details
                                </label>
                                <input
                                  type="text"
                                  value={pkg.packageDetails || ''}
                                  onChange={(e) =>
                                    setBikeFormPackages((prev) =>
                                      prev.map((item, i) =>
                                        i === idx
                                          ? { ...item, packageDetails: e.target.value }
                                          : item
                                      )
                                    )
                                  }
                                  placeholder="e.g. Raincoat + Lock"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-200"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBikePartnerModal(false);
                        setSelectedBikePartnerForEdit(null);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold cursor-pointer"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={isSavingBikePartner}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-white font-bold flex items-center gap-2 shadow-lg cursor-pointer"
                    >
                      {isSavingBikePartner ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-4 h-4" />
                          <span>
                            {selectedBikePartnerForEdit
                              ? 'Save Motorbike Changes'
                              : 'Create Motorbike Rental'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          ) as any}

      {/* Selected Hazard Detail / Review Modal */}
      {selectedHazardModal &&
        renderModal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedHazardModal(null);
            }}
          >
            <div
              className="w-full max-w-xl rounded-3xl bg-stone-900 border-2 border-emerald-500/40 shadow-2xl text-stone-100 overflow-hidden relative"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-stone-950">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-emerald-400" />
                  <h4 className="font-heading font-black text-white text-base">
                    Incident Broadcast Details
                  </h4>
                </div>
                <button
                  onClick={() => setSelectedHazardModal(null)}
                  className="p-1.5 rounded-xl bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                {/* Title & Status */}
                <div>
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border uppercase ${
                        selectedHazardModal.status === 'active'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-stone-800 text-stone-400 border-stone-700'
                      }`}
                    >
                      {selectedHazardModal.status === 'active' ? 'LIVE BROADCAST' : 'REMOVED / CLEARED'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border border-white/20 uppercase">
                      {selectedHazardModal.severity} SEVERITY
                    </span>
                    <span className="text-xs text-stone-400">
                      ID: <span className="font-mono text-stone-300">{selectedHazardModal.id}</span>
                    </span>
                  </div>
                  <h3 className="text-lg font-black text-white font-heading">
                    {selectedHazardModal.title}
                  </h3>
                </div>

                {/* Multimedia Photo Evidence Preview */}
                {selectedHazardModal.imageUrl && (
                  <div className="rounded-2xl overflow-hidden border border-white/15 bg-black/60 max-h-72 flex items-center justify-center">
                    <img
                      src={selectedHazardModal.imageUrl}
                      alt="Incident Evidence"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}

                {/* Description */}
                <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                    Incident Description
                  </span>
                  <p className="text-xs text-stone-200 leading-relaxed whitespace-pre-line">
                    {selectedHazardModal.description}
                  </p>
                </div>

                {/* Coordinates & Location */}
                <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-stone-400">
                      Location &amp; Coordinates
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${selectedHazardModal.lat},${selectedHazardModal.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:underline flex items-center gap-1 font-bold text-[11px]"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="text-xs text-white font-semibold flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{selectedHazardModal.location}</span>
                  </div>
                  <div className="font-mono text-xs text-stone-400">
                    Latitude: {selectedHazardModal.lat} | Longitude: {selectedHazardModal.lng}
                  </div>
                </div>

                {/* Metadata */}
                <div className="grid grid-cols-2 gap-2 text-xs text-stone-400">
                  <div className="p-2.5 rounded-xl bg-stone-950/60 border border-white/5">
                    <span className="text-[10px] block text-stone-500">Author / Source:</span>
                    <span className="font-semibold text-stone-200">
                      {selectedHazardModal.source || selectedHazardModal.author || 'Community Driver'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-950/60 border border-white/5">
                    <span className="text-[10px] block text-stone-500">Submitted:</span>
                    <span className="font-semibold text-stone-200">
                      {selectedHazardModal.timestamp ? new Date(selectedHazardModal.timestamp).toLocaleString() : 'N/A'}
                    </span>
                  </div>
                </div>

                {/* Modal Action Buttons */}
                <div className="pt-2 flex items-center justify-end gap-2 border-t border-white/10">
                  {selectedHazardModal.status === 'active' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await handleRemoveHazardBroadcast(selectedHazardModal);
                        setSelectedHazardModal((prev) => (prev ? { ...prev, status: 'cleared' } : null));
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Take Down Broadcast</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDeleteHazardRecord(selectedHazardModal.id, selectedHazardModal.title)}
                    className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-bold border border-rose-500/30 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove / Delete Post</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* Ticket & Attraction Matrix Modal (Admin View) */}
      {showFarmMatrixModal &&
        renderModal(
          <FarmTicketMatrixModal
            isOpen={showFarmMatrixModal}
            onClose={() => setShowFarmMatrixModal(false)}
            language={language}
          />
        )}

      {/* Edit Live Ticker Alert Modal */}
      {editingTickerAlert &&
        renderModal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
            onClick={(e) => {
              e.stopPropagation();
              setEditingTickerAlert(null);
            }}
          >
            <form
              onSubmit={handleSaveTickerAlertEdit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-stone-900 border border-amber-500/40 shadow-2xl text-stone-100 overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 bg-stone-950 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <Radio className="w-4 h-4 text-amber-400" />
                  <h4 className="font-heading font-black text-sm text-white">
                    {editingTickerAlert.isNew ? 'Post New Live Ticker Alert' : 'Edit Live Ticker Alert'}
                  </h4>
                  <span className="px-2 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                    {editingTickerAlert.sourceCollection}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTickerAlert(null)}
                  className="p-1.5 rounded-xl bg-stone-800 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3.5 max-h-[78vh] overflow-y-auto text-xs">
                <div className="space-y-1">
                  <label className="font-bold text-stone-300 block">Ticker Alert Text (EN)</label>
                  <input
                    type="text"
                    required
                    value={editingTickerAlert.text}
                    onChange={(e) =>
                      setEditingTickerAlert((prev) => (prev ? { ...prev, text: e.target.value } : null))
                    }
                    placeholder="e.g., FT59 Tapah Batu 18 single-lane clearing active"
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-stone-300 block">Ticker Alert Text (BM)</label>
                  <input
                    type="text"
                    value={editingTickerAlert.textBm}
                    onChange={(e) =>
                      setEditingTickerAlert((prev) => (prev ? { ...prev, textBm: e.target.value } : null))
                    }
                    placeholder="Optional Bahasa Malaysia headline"
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-bold text-stone-300 block">Corridor Tag</label>
                    <select
                      value={editingTickerAlert.corridorTag}
                      onChange={(e) =>
                        setEditingTickerAlert((prev) =>
                          prev
                            ? {
                                ...prev,
                                corridorTag: e.target.value as 'FT59' | 'FT185' | 'FT102' | 'General',
                              }
                            : null
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
                    >
                      <option value="FT59">FT59</option>
                      <option value="FT185">FT185</option>
                      <option value="FT102">FT102</option>
                      <option value="General">General</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-stone-300 block">Severity</label>
                    <select
                      value={editingTickerAlert.severity}
                      onChange={(e) =>
                        setEditingTickerAlert((prev) =>
                          prev
                            ? {
                                ...prev,
                                severity: e.target.value as 'low' | 'moderate' | 'high' | 'critical',
                              }
                            : null
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
                    >
                      <option value="low">Low</option>
                      <option value="moderate">Moderate</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-stone-300 block">Status</label>
                    {editingTickerAlert.sourceCollection === 'traffic_alerts' ? (
                      <select
                        value={editingTickerAlert.status}
                        onChange={(e) =>
                          setEditingTickerAlert((prev) =>
                            prev ? { ...prev, status: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
                      >
                        <option value="smooth">Smooth</option>
                        <option value="moderate">Moderate</option>
                        <option value="heavy">Heavy</option>
                        <option value="congested">Congested</option>
                        <option value="closed">Closed</option>
                      </select>
                    ) : (
                      <select
                        value={editingTickerAlert.status}
                        onChange={(e) =>
                          setEditingTickerAlert((prev) =>
                            prev ? { ...prev, status: e.target.value } : null
                          )
                        }
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
                      >
                        <option value="active">Active (Live)</option>
                        <option value="cleared">Cleared / Resolved</option>
                      </select>
                    )}
                  </div>
                </div>

                {editingTickerAlert.sourceCollection !== 'traffic_alerts' && (
                  <div className="space-y-1">
                    <label className="font-bold text-stone-300 block">Corridor Advisory Tag</label>
                    <select
                      value={editingTickerAlert.corridorStatus}
                      onChange={(e) =>
                        setEditingTickerAlert((prev) =>
                          prev
                            ? { ...prev, corridorStatus: e.target.value as CorridorLaneState }
                            : null
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none"
                    >
                      <option value="caution">Caution</option>
                      <option value="diversion">Diversion</option>
                      <option value="single_lane">Single Lane (1-Lane)</option>
                      <option value="monitored">Monitored</option>
                      <option value="closed">Closed</option>
                      <option value="cleared">Cleared / Open</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-stone-300 block">Advisory Details</label>
                  <textarea
                    rows={3}
                    value={editingTickerAlert.details}
                    onChange={(e) =>
                      setEditingTickerAlert((prev) => (prev ? { ...prev, details: e.target.value } : null))
                    }
                    placeholder="Additional route context or alternative road advisory..."
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-white/15 text-white outline-none focus:border-amber-400"
                  />
                </div>

                {editingTickerAlert.sourceCollection !== 'traffic_alerts' && (
                  <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-stone-950/90 border border-white/10 hover:border-amber-400/40 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(editingTickerAlert.isContinuous)}
                      onChange={(e) =>
                        setEditingTickerAlert((prev) =>
                          prev ? { ...prev, isContinuous: e.target.checked } : null
                        )
                      }
                      className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer shrink-0"
                    />
                    <div className="space-y-0.5">
                      <span className="font-bold text-white block">
                        Continuous / Ongoing Warning (Exempt from 24h Auto-Expiry)
                      </span>
                      <span className="text-[11px] text-stone-400 block leading-snug">
                        Keep persistent road closures, active landslides, or prolonged weather advisories visible past 24 hours until manually cleared or resolved.
                      </span>
                    </div>
                  </label>
                )}
              </div>

              <div className="px-5 py-3.5 bg-stone-950 border-t border-white/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTickerAlert(null)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingTickerEdit}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-stone-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  {isSavingTickerEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        )}

      {/* Delete Live Ticker Alert Confirmation Prompt */}
      {pendingDeleteTickerAlert &&
        renderModal(
          <div
            className="fixed inset-0 z-[125] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
            onClick={() => setPendingDeleteTickerAlert(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-stone-900 border border-rose-500/40 shadow-2xl text-stone-100 p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-heading font-black text-base text-white">
                    Confirm Remove Ticker Alert
                  </h4>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    Are you sure you want to delete{' '}
                    <span className="font-bold text-white">&quot;{pendingDeleteTickerAlert.title}&quot;</span>{' '}
                    from <span className="font-mono text-amber-300">{pendingDeleteTickerAlert.sourceCollection}</span>?
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setPendingDeleteTickerAlert(null)}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={moderationLoadingId === pendingDeleteTickerAlert.id}
                  onClick={handleConfirmDeleteTickerAlert}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  {moderationLoadingId === pendingDeleteTickerAlert.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>
        )}

      {/* In-App Fullscreen Hiker Live Footprint Viewer */}
      {previewTrackSession &&
        renderModal(
          <div className="fixed inset-0 z-[300] bg-stone-950 overflow-y-auto">
            <EmergencyContactTrackerView
              sessionId={previewTrackSession.sessionId}
              token={previewTrackSession.token}
              language={language}
              onExitTracker={() => setPreviewTrackSession(null)}
            />
          </div>
        )}
    </>
  );
};