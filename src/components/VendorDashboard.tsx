import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Store,
  Ticket,
  BarChart3,
  Settings,
  ShieldCheck,
  Zap,
  TrendingUp,
  Users,
  Eye,
  EyeOff,
  MousePointer,
  MessageSquare,
  Navigation,
  CheckCircle2,
  AlertCircle,
  Clock,
  MapPin,
  FileText,
  Upload,
  Plus,
  Trash2,
  Edit3,
  Share2,
  Download,
  Calendar,
  Sparkles,
  CreditCard,
  UserPlus,
  ParkingCircle,
  Tag,
  ChevronRight,
  ChevronDown,
  X,
  Building2,
  Phone,
  Globe,
  Award,
  Flame,
  Check,
  LogOut,
  Search,
  Save,
  Loader2,
  Bike,
  Utensils,
  ShoppingBag,
  Home,
  Car,
  Wrench,
  Compass,
  Package,
  Briefcase,
  Lock,
  Unlock,
  QrCode,
  Copy,
  ExternalLink,
  ShieldAlert,
  DollarSign,
  AlertTriangle,
  BedDouble,
  Truck,
  BellRing,
  FileCheck2,
  Image as ImageIcon,
  Smartphone,
  FileDown,
  Link2,
  Menu,
  MoreHorizontal,
  Cake,
  LayoutGrid,
} from 'lucide-react';
import { safeSrc, safeExternalUrl, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { isAllowedAdminEmail } from '../utils/adminAuth';
import { pushNotificationService } from '../services/pushNotificationService';
import { compressQrCodeImageFile } from '../utils/imageCompression';
import { downloadOfficialInvoicePdf } from '../utils/invoiceGenerator';
import { VendorPwaInstaller } from './VendorPwaInstaller';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import QRCode from 'qrcode';
import {
  BUSINESS_TAXONOMY,
  findBusinessSector,
  findBusinessCategory,
  normalizeHomestayTaxonomySubCategory,
  BusinessSector,
  BusinessCategoryItem,
} from '../data/businessTaxonomy';
import {
  VendorListing,
  VendorVoucher,
  VendorEventItem,
  VendorStaffMember,
  VendorAnalyticsData,
  VendorRealTimeStatus,
  DiyHarvestStatus,
  ParkingStatus,
  RoomAvailabilityStatus,
  DietaryTag,
  OperatingHours,
  DayOfWeek,
  Township,
  MainCategory,
  SubCategory,
  SubscriptionTier,
  VendorVerificationStatus,
  MotorbikeBookingRecord,
  MotorbikeBookingStatus,
  MotorbikeRentalPartner,
  MotorbikeFleetStatus,
  MotorbikePackage,
  AccommodationBooking,
} from '../types';
import { firebaseService, UserProfile, isMockMotorbikePartner } from '../services/firebase';
import { db, auth } from '../lib/firebase';
import { VendorAvailabilityEditor } from './VendorAvailabilityEditor';
import { normalizeUnitCode } from '../utils/unitAvailability';
import {
  ADMIN_DEMO_VENDOR_ID,
  ADMIN_DEMO_VENDOR_EMAIL,
  isAdminDemoVendor,
  createAdminDemoVendorListing,
} from '../data/adminDemoVendor';
import { DynamicBusinessNatureFields } from './DynamicBusinessNatureFields';
import { UnitRevenueChart } from './UnitRevenueChart';
import {
  resolveVendorSectorKey,
  mapSubCategoryToMainCategory,
  pruneVendorForSector,
} from '../utils/sectorIsolation';
import {
  VALUE_ADDED_BUNDLE_CATALOG,
  countRevealedBundleItems,
  getRevealedBundledPerks,
  resolveValueAddedBundlesConfig,
} from '../utils/valueAddedBundles';
import {
  resolveVendorRouteSlug,
  getSectorConfig,
  parseVendorRoute,
  buildVendorRoute,
  buildVendorSelectRoute,
  getVerificationPillMeta,
  getMytWelcomeGreeting,
  computeVendorCompletion,
  VendorRouteSlug,
} from '../config/sectorConfig';
import { VendorBusinessSelectorHub } from './VendorBusinessSelectorHub';
import { VendorSwitchBusiness } from './VendorSwitchBusiness';

interface VendorDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  targetVendorId?: string | null;
  onOpenAuth: () => void;
  onOpenOnboarding: () => void;
  onSignOut?: () => void;
  onOpenAdmin?: () => void;
  onOpenBookingAlerts?: () => void;
  unreadAlertCount?: number;
}

export const VendorDashboard: React.FC<VendorDashboardProps> = ({
  isOpen,
  onClose,
  currentUser,
  targetVendorId = null,
  onOpenAuth,
  onOpenOnboarding,
  onSignOut,
  onOpenAdmin,
  onOpenBookingAlerts,
  unreadAlertCount = 0,
}) => {
  const { shouldRender, backdropAnimClass, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [activeTab, setActiveTab] = useState<
    'directory' | 'promotions' | 'analytics' | 'billing' | 'reservations' | 'overview' | 'motorbikes'
  >('directory');
  const [profileSubTab, setProfileSubTab] = useState<
    'general' | 'contact' | 'media' | 'payments'
  >('general');
  const [isSelectHubOpen, setIsSelectHubOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Vendor Listing State
  const [vendorListings, setVendorListings] = useState<VendorListing[]>([]);
  const [activeVendor, setActiveVendor] = useState<VendorListing | null>(null);
  const [savedVendorSnapshot, setSavedVendorSnapshot] = useState<string>('');
  const [searchListingQuery, setSearchListingQuery] = useState('');
  const [saveNotification, setSaveNotification] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const hasUnsavedChanges = useMemo(() => {
    if (!activeVendor || !savedVendorSnapshot) return false;
    return JSON.stringify(activeVendor) !== savedVendorSnapshot;
  }, [activeVendor, savedVendorSnapshot]);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMoreMenuOpen]);

  // Timeframe Filter for Overview Analytics
  const [timeframe, setTimeframe] = useState<'7d' | '30d' | '90d'>('30d');

  // Operational Flags State (for active vendor)
  const [realTimeStatus, setRealTimeStatus] = useState<VendorRealTimeStatus>('open');
  const [diyHarvestStatus, setDiyHarvestStatus] = useState<DiyHarvestStatus>('picking_open');
  const [parkingStatus, setParkingStatus] = useState<ParkingStatus>('private_available');
  const [roomAvailabilityStatus, setRoomAvailabilityStatus] = useState<RoomAvailabilityStatus>('rooms_available');
  const [selectedCalendarUnitCode, setSelectedCalendarUnitCode] = useState<string>('');

  // Modals & Forms State
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [vouchers, setVouchers] = useState<VendorVoucher[]>([]);
  const [voucherTitle, setVoucherTitle] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherDiscount, setVoucherDiscount] = useState('15');

  const [showEventModal, setShowEventModal] = useState(false);
  const [events, setEvents] = useState<VendorEventItem[]>([]);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('10:00 AM');
  const [eventDesc, setEventDesc] = useState('');

  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffList, setStaffList] = useState<VendorStaffMember[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<'manager' | 'receptionist'>('receptionist');

  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showAddListingModal, setShowAddListingModal] = useState(false);

  // Sector Evaluation Modal State
  const [sectorModalType, setSectorModalType] = useState<'fnb' | 'hotel' | 'vehicle' | 'general' | null>(null);

  const triggerSectorModalForVendor = (sectorId?: string) => {
    const resolvedKey = activeVendor ? resolveVendorSectorKey(activeVendor) : null;
    if (sectorId === 'food_beverage' || (!sectorId && resolvedKey === 'food_beverage')) {
      setSectorModalType('fnb');
    } else if (sectorId === 'real_estate_accommodation' || (!sectorId && resolvedKey === 'accommodation')) {
      setSectorModalType('hotel');
    } else if (sectorId === 'vehicle_equipment_rental' || (!sectorId && resolvedKey === 'vehicle_rental')) {
      setSectorModalType('vehicle');
    } else {
      setSectorModalType('general');
    }
  };

  // New Listing Form State (for Admin Add)
  const [newBizName, setNewBizName] = useState('');
  const [newPropertyName, setNewPropertyName] = useState('');
  const [isNewPropertyOverridden, setIsNewPropertyOverridden] = useState(false);
  const [isPropertyNameOverridden, setIsPropertyNameOverridden] = useState(false);
  const [newBizLogo, setNewBizLogo] = useState('');
  const [newBizTownship, setNewBizTownship] = useState<Township>('Brinchang');
  const [selectedNewBizSectorId, setSelectedNewBizSectorId] = useState<string>('food_beverage');
  const [newBizCategory, setNewBizCategory] = useState<MainCategory>('food');
  const [newBizSubCategory, setNewBizSubCategory] = useState<string>('fb_restaurants_cafes');
  const [newBizPhone, setNewBizPhone] = useState('+6012');
  const [newBizAddress, setNewBizAddress] = useState('');
  const [createListingError, setCreateListingError] = useState<string | null>(null);

  // Active Sector & Category derived strictly from activeVendor taxonomy (no cross-sector leaks)
  const activeSectorKey = resolveVendorSectorKey(activeVendor);
  const activeRouteSlug: VendorRouteSlug = resolveVendorRouteSlug(activeVendor);
  const activeSectorConfig = getSectorConfig(activeRouteSlug);
  const activeSector: BusinessSector = findBusinessSector(activeVendor?.subCategory || activeVendor?.category);
  const activeCategoryConfig: BusinessCategoryItem = findBusinessCategory(activeVendor?.subCategory) || activeSector.categories[0];
  const isFnBVendor = activeSectorKey === 'food_beverage';

  const getSectorIcon = (sectorId: string) => {
    switch (sectorId) {
      case 'food_beverage':
        return Utensils;
      case 'retail_products':
        return ShoppingBag;
      case 'real_estate_accommodation':
        return Home;
      case 'vehicle_equipment_rental':
        return Bike;
      case 'professional_home_services':
      case 'professional_services':
        return Wrench;
      case 'tourism_leisure_events':
        return Compass;
      default:
        return Store;
    }
  };
  const SectorIcon = getSectorIcon(activeSector.id);

  // Strict Accommodation check anchored on canonical sector key
  const isAccommodationVendor = activeSectorKey === 'accommodation';

  // Strict Motorbike/Scooter/Micro-Mobility check isolated from Cars, Machinery, and Lodging
  const isMotorbikeVendor =
    activeSectorKey === 'vehicle_rental' &&
    (activeVendor?.subCategory === 'rental_motorcycle_scooter' ||
      activeVendor?.subCategory === 'car_bike_rentals' ||
      (typeof activeVendor?.businessName === 'string' &&
        (activeVendor.businessName.toLowerCase().includes('motor') ||
          activeVendor.businessName.toLowerCase().includes('scooter') ||
          activeVendor.businessName.toLowerCase().includes('skuter') ||
          activeVendor.businessName.toLowerCase().includes('bike')) &&
        !String(activeVendor?.subCategory || '').startsWith('rental_car') &&
        !String(activeVendor?.subCategory || '').startsWith('rental_heavy') &&
        !String(activeVendor?.subCategory || '').startsWith('rental_photo') &&
        !String(activeVendor?.subCategory || '').startsWith('rental_powersports')));

  // Accommodation Anti-Bypass & Pay-To-Reveal Booking Engine State
  const [accommodationBookings, setAccommodationBookings] = useState<AccommodationBooking[]>([]);
  const [selectedBookingForVoucher, setSelectedBookingForVoucher] = useState<AccommodationBooking | null>(null);
  const [voucherQrDataUrl, setVoucherQrDataUrl] = useState<string | null>(null);
  const [bookingFilterStatus, setBookingFilterStatus] = useState<'all' | 'pending_owner_approval' | 'confirmed' | 'auto_refunded'>('all');
  const [copiedOwnerSlug, setCopiedOwnerSlug] = useState(false);
  const [bookingTypeSetting, setBookingTypeSetting] = useState<'instant' | 'request'>('instant');
  const [showManualBookingModal, setShowManualBookingModal] = useState(false);
  const [showMinimalOwnerView, setShowMinimalOwnerView] = useState(false);
  const [showValueAddedBundles, setShowValueAddedBundles] = useState(false);
  const [bookingProofPreviewUrl, setBookingProofPreviewUrl] = useState<string | null>(null);
  const [isUploadingPaymentQr, setIsUploadingPaymentQr] = useState(false);
  const [paymentQrFeedback, setPaymentQrFeedback] = useState<string | null>(null);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [galleryUrlFeedback, setGalleryUrlFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [pushPermission, setPushPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const handleUploadVendorPaymentQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeVendor) return;
    setIsUploadingPaymentQr(true);
    setPaymentQrFeedback(null);
    try {
      const targetId = activeVendor.id;
      const compressedDataUrl = await compressQrCodeImageFile(file);
      const updatedVendor = await firebaseService.updateVendorPaymentQr(targetId, compressedDataUrl);
      if (updatedVendor) {
        setActiveVendor((prev) =>
          prev && prev.id === targetId
            ? {
                ...prev,
                paymentQrUrl: updatedVendor.paymentQrUrl,
                paymentQrUpdatedAt: updatedVendor.paymentQrUpdatedAt,
              }
            : prev
        );
      }
      setPaymentQrFeedback('QR Code uploaded & synced for RM30 deposit checkout.');
      setSaveNotification(`Updated RM30 Deposit QR Code for "${activeVendor.businessName}"!`);
      setTimeout(() => setSaveNotification(null), 3500);
    } catch (err: any) {
      setPaymentQrFeedback(err?.message || 'Could not process QR Code image.');
    } finally {
      setIsUploadingPaymentQr(false);
    }
  };

  const handleRemoveVendorPaymentQr = async () => {
    if (!activeVendor) return;
    setIsUploadingPaymentQr(true);
    setPaymentQrFeedback(null);
    try {
      const targetId = activeVendor.id;
      await firebaseService.updateVendorPaymentQr(targetId, null);
      setActiveVendor((prev) =>
        prev && prev.id === targetId
          ? {
              ...prev,
              paymentQrUrl: undefined,
              paymentQrUpdatedAt: undefined,
            }
          : prev
      );
      setPaymentQrFeedback('Removed custom QR Code.');
    } catch (err: any) {
      setPaymentQrFeedback(err?.message || 'Failed to remove QR Code.');
    } finally {
      setIsUploadingPaymentQr(false);
    }
  };

  const handleEnablePhonePush = async () => {
    const res = await pushNotificationService.requestPermission();
    setPushPermission(res.permission);
    if (res.success) {
      setSaveNotification('Phone push notification banners & chimes are active!');
      setTimeout(() => setSaveNotification(null), 4000);
    }
  };

  // Manual Booking Form State
  const [manualGuestName, setManualGuestName] = useState('');
  const [manualGuestPhone, setManualGuestPhone] = useState('+601');
  const [manualCheckInDate, setManualCheckInDate] = useState('');
  const [manualCheckOutDate, setManualCheckOutDate] = useState('');
  const [manualTotalRate, setManualTotalRate] = useState('');
  const [manualRoomType, setManualRoomType] = useState('Standard Family Homestay');
  const [manualBookingType, setManualBookingType] = useState<'instant' | 'request'>('instant');

  // Generate QR Code for Pay-To-Reveal Voucher
  useEffect(() => {
    if (selectedBookingForVoucher) {
      QRCode.toDataURL(
        `https://camgo.my/voucher/${selectedBookingForVoucher.qrVoucherCode}?homestay=${encodeURIComponent(
          selectedBookingForVoucher.homestayName
        )}&deposit=RM30_PAID&balance=RM${selectedBookingForVoucher.balanceToCollect}`,
        {
          width: 240,
          margin: 2,
          color: { dark: '#064e3b', light: '#ffffff' },
        }
      )
        .then((url) => setVoucherQrDataUrl(url))
        .catch(() => setVoucherQrDataUrl(null));
    } else {
      setVoucherQrDataUrl(null);
    }
  }, [selectedBookingForVoucher]);

  const handleConfirmAccommodationBooking = async (booking: AccommodationBooking) => {
    const updated = await firebaseService.updateAccommodationBookingStatus(
      booking.id,
      'confirmed',
      'Confirmed by Owner via WhatsApp YES (Voucher Unlocked)'
    );
    setAccommodationBookings(
      updated.filter(
        (b) =>
          b.homestayId === activeVendor?.id ||
          (activeVendor && b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
      )
    );
    setSaveNotification(`Booking #${booking.bookingCode} confirmed! Pay-to-Reveal voucher unlocked for guest.`);
    setTimeout(() => setSaveNotification(null), 3500);
  };

  const handleRejectAccommodationBooking = async (booking: AccommodationBooking) => {
    const updated = await firebaseService.updateAccommodationBookingStatus(
      booking.id,
      'rejected',
      'Declined by Owner (Fully Booked) - RM30 deposit auto-refunded to guest'
    );
    setAccommodationBookings(
      updated.filter(
        (b) =>
          b.homestayId === activeVendor?.id ||
          (activeVendor && b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
      )
    );
    setSaveNotification(`Booking #${booking.bookingCode} declined. RM30 deposit auto-refunded to guest FPX.`);
    setTimeout(() => setSaveNotification(null), 3500);
  };

  const handleSimulateTimeoutAccommodationBooking = async (booking: AccommodationBooking) => {
    const updated = await firebaseService.updateAccommodationBookingStatus(
      booking.id,
      'auto_refunded',
      '30-minute confirmation timeout exceeded. RM30 deposit auto-refunded to customer'
    );
    setAccommodationBookings(
      updated.filter(
        (b) =>
          b.homestayId === activeVendor?.id ||
          (activeVendor && b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
      )
    );
    setSaveNotification(`30-Min timeout simulated. RM30 deposit refunded to customer.`);
    setTimeout(() => setSaveNotification(null), 3500);
  };

  const handleCreateManualAccommodationBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualGuestName || !manualCheckInDate || !manualCheckOutDate || !activeVendor) return;

    const nights = Math.max(
      1,
      Math.round(
        (new Date(manualCheckOutDate).getTime() - new Date(manualCheckInDate).getTime()) / (1000 * 3600 * 24)
      ) || 1
    );
    const totalRate = Number(manualTotalRate) || 0;
    const balance = Math.max(0, totalRate - 30);

    const newBooking: AccommodationBooking = {
      id: 'cg_bk_' + Date.now(),
      bookingCode: 'CG-' + activeVendor.businessName.substring(0, 4).toUpperCase() + '-' + Math.floor(1000 + Math.random() * 9000),
      homestayId: activeVendor.id,
      homestayName: activeVendor.businessName,
      maskedTitle: `Cozy Stay near ${activeVendor.township} (CH-${Math.floor(10 + Math.random() * 89)})`,
      fullAddress: activeVendor.address,
      ownerPhone: activeVendor.contactPhone,
      ownerName: currentUser?.displayName || activeVendor.businessName + ' Host',
      customerName: manualGuestName,
      customerPhone: manualGuestPhone,
      checkInDate: manualCheckInDate,
      checkOutDate: manualCheckOutDate,
      nights,
      roomTypeName: manualRoomType,
      totalRoomPrice: totalRate,
      depositAmount: 30,
      balanceToCollect: balance,
      bookingType: manualBookingType,
      status: 'confirmed',
      depositPaymentStatus: 'paid',
      paymentGateway: 'billplz',
      isUnlocked: true,
      qrVoucherCode: 'VCHR-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
      bundledPerks: getRevealedBundledPerks(
        activeVendor.sectorSpecifics?.accommodation?.valueAddedBundlesConfig
      ),
      createdAt: new Date().toISOString(),
      whatsappStatus: 'replied_yes',
      notes: 'Direct / manual reservation registered by host.',
    };

    const updated = await firebaseService.saveAccommodationBooking(newBooking);
    setAccommodationBookings(
      updated.filter(
        (b) =>
          b.homestayId === activeVendor.id ||
          b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase())
      )
    );
    setShowManualBookingModal(false);
    setManualGuestName('');
    setManualGuestPhone('+601');
    setManualCheckInDate('');
    setManualCheckOutDate('');
    setSaveNotification(`Manual booking #${newBooking.bookingCode} recorded & locked!`);
    setTimeout(() => setSaveNotification(null), 3500);
  };

  // Motorbike & Scooter Management State
  const [motorbikeBookings, setMotorbikeBookings] = useState<MotorbikeBookingRecord[]>([]);
  const [motorbikePartners, setMotorbikePartners] = useState<MotorbikeRentalPartner[]>([]);
  const [motorbikeFleetStatus, setMotorbikeFleetStatus] = useState<MotorbikeFleetStatus>('high');
  const [motorbikeFilterStatus, setMotorbikeFilterStatus] = useState<
    'all' | 'pending' | 'confirmed' | 'active_rental' | 'returned' | 'maintenance_required'
  >('all');
  const [selectedBikeBookingForVoucher, setSelectedBikeBookingForVoucher] = useState<MotorbikeBookingRecord | null>(null);
  const [bikeVoucherQrDataUrl, setBikeVoucherQrDataUrl] = useState<string | null>(null);
  const [showManualBikeBookingModal, setShowManualBikeBookingModal] = useState(false);
  const [showMinimalBikeOperatorView, setShowMinimalBikeOperatorView] = useState(false);
  const [copiedBikeSlug, setCopiedBikeSlug] = useState(false);
  const [bikeBookingMode, setBikeBookingMode] = useState<'instant' | 'request'>('instant');

  // Manual Motorbike Booking Form State
  const [manualBikeRenterName, setManualBikeRenterName] = useState('');
  const [manualBikeRenterPhone, setManualBikeRenterPhone] = useState('+601');
  const [manualBikePackageName, setManualBikePackageName] = useState('');
  const [manualBikeUnitPlate, setManualBikeUnitPlate] = useState('CAM-01');
  const [manualBikeStartDate, setManualBikeStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [manualBikeEndDate, setManualBikeEndDate] = useState(() => new Date(Date.now() + 86400000).toISOString().split('T')[0]);
  const [manualBikePickupTime, setManualBikePickupTime] = useState('09:30');
  const [manualBikeDurationType, setManualBikeDurationType] = useState<'days' | 'hours'>('days');
  const [manualBikeHours, setManualBikeHours] = useState('4');
  const [manualBikeFulfillment, setManualBikeFulfillment] = useState<'self_collect' | 'delivered'>('self_collect');
  const [manualBikeDeliveryAddress, setManualBikeDeliveryAddress] = useState('');
  const [manualBikeTotalRm, setManualBikeTotalRm] = useState('80');
  const [manualBikeDepositRm, setManualBikeDepositRm] = useState('100');
  const [manualBikeStatus, setManualBikeStatus] = useState<MotorbikeBookingStatus>('confirmed');

  // Generate QR Code for Motorbike Pay-to-Reveal Handover Voucher
  useEffect(() => {
    if (selectedBikeBookingForVoucher) {
      const code = selectedBikeBookingForVoucher.qrVoucherCode || selectedBikeBookingForVoucher.bookingCode || selectedBikeBookingForVoucher.id;
      QRCode.toDataURL(
        `https://camgo.my/fleet-voucher/${code}?partner=${encodeURIComponent(
          selectedBikeBookingForVoucher.partnerName
        )}&unit=${encodeURIComponent(selectedBikeBookingForVoucher.packageName)}&deposit=RM${selectedBikeBookingForVoucher.depositRm || 100}`,
        {
          width: 240,
          margin: 2,
          color: { dark: '#0e7490', light: '#ffffff' },
        }
      )
        .then((url) => setBikeVoucherQrDataUrl(url))
        .catch(() => setBikeVoucherQrDataUrl(null));
    } else {
      setBikeVoucherQrDataUrl(null);
    }
  }, [selectedBikeBookingForVoucher]);

  useEffect(() => {
    const syncBikeBookings = () => {
      setMotorbikeBookings(firebaseService.getMotorbikeBookings());
    };
    window.addEventListener('motorbike-bookings-updated', syncBikeBookings);
    return () => window.removeEventListener('motorbike-bookings-updated', syncBikeBookings);
  }, []);

  const handleUpdateMotorbikeBookingStatus = async (
    booking: MotorbikeBookingRecord,
    newStatus: MotorbikeBookingStatus,
    extraUpdates?: Partial<MotorbikeBookingRecord>
  ) => {
    const updated = await firebaseService.updateMotorbikeBookingStatus(booking.id, newStatus, extraUpdates);
    setMotorbikeBookings(updated);
    const labelMap: Record<string, string> = {
      confirmed: 'Confirmed',
      active_rental: 'Active Rental',
      returned: 'Returned',
      maintenance_required: 'Maintenance Required',
      pending: 'Pending',
      completed: 'Completed',
      cancelled: 'Cancelled',
    };
    setSaveNotification(
      `Rental #${booking.bookingCode || booking.id.slice(-6).toUpperCase()} updated to ${labelMap[newStatus] || newStatus}!`
    );
    setTimeout(() => setSaveNotification(null), 3500);
  };

  const handleCreateManualMotorbikeBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBikeRenterName.trim() || !activeVendor) return;

    const daysCount =
      manualBikeDurationType === 'days'
        ? Math.max(
            1,
            Math.round(
              (new Date(manualBikeEndDate).getTime() - new Date(manualBikeStartDate).getTime()) / (1000 * 3600 * 24)
            ) || 1
          )
        : 1;
    const totalRm = Number(manualBikeTotalRm) || 80;
    const depositRm = Number(manualBikeDepositRm) || 100;
    const lockInFeeRm = 20;
    const balanceToCollectRm = Math.max(0, totalRm - lockInFeeRm);

    const newBooking: MotorbikeBookingRecord = {
      id: 'moto-bk-' + Date.now().toString(36),
      bookingCode: 'MOTO-' + Math.floor(1000 + Math.random() * 9000),
      partnerId: activeVendor.id,
      partnerName: activeVendor.businessName,
      packageId: 'manual-pkg',
      packageName: manualBikePackageName.trim() || activeVendor.motorbikePackages?.[0]?.name || 'Standard Fleet Unit',
      unitPlateOrCode: manualBikeUnitPlate.trim() || 'CAM-01',
      renterName: manualBikeRenterName.trim(),
      renterEmail: currentUser?.email || 'walkin@camgo.my',
      renterPhone: manualBikeRenterPhone.trim() || '+60123456789',
      pickupTownship: activeVendor.township,
      pickupLocation:
        activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.pickupHubAddress || activeVendor.address,
      dropoffLocation:
        manualBikeFulfillment === 'delivered'
          ? manualBikeDeliveryAddress.trim() || `${activeVendor.township} Hotel / Homestay`
          : activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.pickupHubAddress || activeVendor.address,
      pickupTime: manualBikePickupTime || '09:30',
      dropoffTime: '18:00',
      startDate: manualBikeStartDate,
      endDate: manualBikeDurationType === 'hours' ? manualBikeStartDate : manualBikeEndDate,
      days: daysCount,
      hours: manualBikeDurationType === 'hours' ? Number(manualBikeHours) || 4 : undefined,
      rentalDurationType: manualBikeDurationType,
      fulfillmentMethod: manualBikeFulfillment,
      deliveryAddressOrHotel:
        manualBikeFulfillment === 'delivered' ? manualBikeDeliveryAddress.trim() || activeVendor.township : undefined,
      helmetsAddon: 2,
      includePhoneMount: true,
      insuranceTier: 'Standard Rider Coverage',
      gearAddons: ['2x SIRIM Helmets', 'Handlebar Phone Mount'],
      depositRm,
      lockInFeeRm,
      balanceToCollectRm,
      depositStatus: 'paid',
      isUnlocked: true,
      qrVoucherCode: 'FLTV-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      totalRm,
      status: manualBikeStatus,
      notes: 'Walk-in / direct reservation recorded in Motorbike & Scooter Vendor Dashboard.',
      createdAt: new Date().toISOString(),
    };

    const updated = await firebaseService.saveMotorbikeBooking(newBooking);
    setMotorbikeBookings(updated);
    setShowManualBikeBookingModal(false);
    setManualBikeRenterName('');
    setManualBikeRenterPhone('+601');
    setManualBikeDeliveryAddress('');
    setSaveNotification(`Motorbike rental #${newBooking.bookingCode} recorded & live!`);
    setTimeout(() => setSaveNotification(null), 3500);
  };

  // Enabled Operational Flags & Features State (greyed out by default)
  const [enabledFlags, setEnabledFlags] = useState<{
    operatingStatus: boolean;
    diyHarvestStatus: boolean;
    parkingStatus: boolean;
    roomAvailabilityStatus: boolean;
    motorbikeFleetStatus: boolean;
    dietaryTagsEnabled: boolean;
  }>({
    operatingStatus: true,
    diyHarvestStatus: false,
    parkingStatus: false,
    roomAvailabilityStatus: false,
    motorbikeFleetStatus: false,
    dietaryTagsEnabled: false,
  });

  // Bike Package Form State (inside Listing Management)
  const [showBikeForm, setShowBikeForm] = useState(false);
  const [editingBike, setEditingBike] = useState<string | null>(null);
  const [bikeName, setBikeName] = useState('');
  const [bikeCc, setBikeCc] = useState('155cc');
  const [bikePrice, setBikePrice] = useState('80');
  const [bikeImage, setBikeImage] = useState('https://images.unsplash.com/photo-1568772585407-9361f9bf3a87?auto=format&fit=crop&w=600&q=80');
  const [bikeHelmets, setBikeHelmets] = useState('2');
  const [bikeChildrenHelmet, setBikeChildrenHelmet] = useState(false);
  const [bikeDisposableRaincoat, setBikeDisposableRaincoat] = useState(true);
  const [bikeFuelIncluded, setBikeFuelIncluded] = useState(true);
  const [bikeFuelType, setBikeFuelType] = useState<'full_tank' | 'half_tank'>('full_tank');
  const [bikePkgDetails, setBikePkgDetails] = useState('');
  const [bikeAddonDetails, setBikeAddonDetails] = useState('');

  // Check if current user is admin
  const isUserAdmin =
    currentUser?.role === 'admin' ||
    isAllowedAdminEmail(currentUser?.email);

  // Apply strict sector isolation whenever selecting or refreshing an active vendor
  const applySelectedVendorState = (rawVendor: VendorListing, syncUrl = false) => {
    const clean = pruneVendorForSector(rawVendor);
    const sKey = resolveVendorSectorKey(clean);
    const cleanProp = (clean.propertyName || '').trim();
    const cleanBiz = (clean.businessName || '').trim();
    setIsPropertyNameOverridden(Boolean(cleanProp && cleanProp !== cleanBiz));
    setActiveVendor(clean);
    setSavedVendorSnapshot(JSON.stringify(clean));
    if (syncUrl && typeof window !== 'undefined' && window.history?.replaceState) {
      const slug = resolveVendorRouteSlug(clean);
      const nextUrl = buildVendorRoute(clean.id, slug);
      if (window.location.pathname !== nextUrl) {
        window.history.replaceState({}, document.title, nextUrl);
      }
    }
    setRealTimeStatus(clean.realTimeStatus || 'open');
    setDiyHarvestStatus(clean.diyHarvestStatus || 'picking_open');
    setParkingStatus(clean.parkingStatus || 'private_available');
    setRoomAvailabilityStatus(
      sKey === 'accommodation' ? (clean.roomAvailabilityStatus || 'rooms_available') : 'not_applicable'
    );
    setMotorbikeFleetStatus(clean.motorbikeFleetStatus || 'high');
    setEnabledFlags({
      operatingStatus: clean.enabledFlags ? !!clean.enabledFlags.operatingStatus : true,
      diyHarvestStatus: clean.enabledFlags ? !!clean.enabledFlags.diyHarvestStatus : sKey === 'agritourism',
      parkingStatus: clean.enabledFlags ? !!clean.enabledFlags.parkingStatus : sKey === 'accommodation' || sKey === 'food_beverage',
      roomAvailabilityStatus: clean.enabledFlags ? !!clean.enabledFlags.roomAvailabilityStatus : sKey === 'accommodation',
      motorbikeFleetStatus: clean.enabledFlags ? !!clean.enabledFlags.motorbikeFleetStatus : sKey === 'vehicle_rental',
      dietaryTagsEnabled:
        sKey === 'food_beverage' &&
        (!!clean.enabledFlags?.dietaryTagsEnabled || !!clean.dietaryTagsEnabled),
    });
    setSectorModalType(null);
    setGalleryUrlInput('');
    setGalleryUrlFeedback(null);
    setVouchers(firebaseService.getVendorVouchers(clean.id));
    setEvents(firebaseService.getVendorEvents(clean.id));
    setStaffList(firebaseService.getVendorStaff(clean.id));
    setAccommodationBookings(
      sKey === 'accommodation' ? firebaseService.getAccommodationBookings(clean.id) : []
    );
  };

  // Load Vendor Data
  const refreshVendorData = (preferredVendorId?: string | null) => {
    const allListings = firebaseService.getVendorListings();
    const isAdmin =
      currentUser?.role === 'admin' ||
      isAllowedAdminEmail(currentUser?.email);
    const isTravelerOnly = currentUser?.role === 'user' && !isAdmin;

    // Strict RBAC: admins see all, vendors see only their own listings, standard travelers get zero access
    const normalizedUserEmail = currentUser?.email?.toLowerCase().trim() || '';
    const rawUserListings = isAdmin
      ? allListings
      : isTravelerOnly
      ? []
      : currentUser
      ? allListings.filter(
          (l) =>
            (l.ownerUid && l.ownerUid === currentUser.uid) ||
            (l.ownerEmail && normalizedUserEmail && l.ownerEmail.toLowerCase().trim() === normalizedUserEmail)
        )
      : [];

    // Include internal admin@camgo.my demo vendor preview strictly for admins (never persisted to public directories)
    const demoVendor = isAdmin
      ? activeVendor && isAdminDemoVendor(activeVendor.id)
        ? activeVendor
        : createAdminDemoVendorListing(currentUser?.uid)
      : null;
    const userListings =
      demoVendor && !rawUserListings.some((l) => l.id === ADMIN_DEMO_VENDOR_ID)
        ? [demoVendor, ...rawUserListings]
        : rawUserListings;

    setVendorListings(userListings);
    setMotorbikeBookings(firebaseService.getMotorbikeBookings());
    setMotorbikePartners(firebaseService.getMotorbikePartners());

    if (userListings.length > 0) {
      let requestedMatch = preferredVendorId
        ? userListings.find((l) => l.id === preferredVendorId)
        : null;
      if (preferredVendorId && !requestedMatch) {
        const matchedAccom = firebaseService
          .getAccommodationListings()
          .find((a) => a.id === preferredVendorId || a.vendorId === preferredVendorId);
        if (matchedAccom) {
          const fallbackName = (matchedAccom.realBusinessName || matchedAccom.propertyName || '').toLowerCase().trim();
          requestedMatch =
            userListings.find(
              (l) =>
                l.id === matchedAccom.vendorId ||
                l.id === matchedAccom.id ||
                (fallbackName && l.businessName.toLowerCase().trim() === fallbackName)
            ) || null;
        }
      }
      const current = requestedMatch
        ? requestedMatch
        : isAdmin
        ? (activeVendor && userListings.some((l) => l.id === activeVendor.id)
            ? userListings.find((l) => l.id === activeVendor.id)!
            : userListings[0])
        : (activeVendor && userListings.some((l) => l.id === activeVendor.id)
            ? userListings.find((l) => l.id === activeVendor.id)!
            : userListings[0]);

      const routeMatch =
        typeof window !== 'undefined'
          ? parseVendorRoute(window.location.pathname)
          : { isVendorRoute: false, isSelectHub: false, vendorId: null, sectorSlug: null };

      const effectiveVendorId = preferredVendorId || routeMatch.vendorId;

      // Multi-business routing:
      // - 1 business -> redirect straight to its dedicated /vendor/:vendorId/:sectorSlug route
      // - 2+ businesses on /vendor/select (and no explicit vendorId) -> show My Businesses Hub
      if (userListings.length === 1) {
        setIsSelectHubOpen(false);
        applySelectedVendorState(userListings[0], true);
      } else if (!effectiveVendorId && routeMatch.isSelectHub) {
        setIsSelectHubOpen(true);
        applySelectedVendorState(userListings[0], false);
      } else if (current) {
        applySelectedVendorState(current, Boolean(effectiveVendorId) || !routeMatch.isSelectHub);
      } else {
        setActiveVendor(null);
        setSavedVendorSnapshot('');
        setVouchers([]);
        setEvents([]);
        setStaffList([]);
        setAccommodationBookings([]);
      }
    } else {
      setActiveVendor(null);
      setVouchers([]);
      setEvents([]);
      setStaffList([]);
      setAccommodationBookings([]);
    }
  };

  const handleToggleFlagActive = async (flagKey: keyof typeof enabledFlags) => {
    const updatedFlags = {
      ...enabledFlags,
      [flagKey]: !enabledFlags[flagKey],
    };
    setEnabledFlags(updatedFlags);
    if (activeVendor) {
      const updatedVendor = {
        ...activeVendor,
        enabledFlags: updatedFlags,
        updatedAt: new Date().toISOString(),
      };
      setActiveVendor(updatedVendor);
      await firebaseService.saveVendorListing(updatedVendor);
      setSaveNotification(`Operational flag toggled ${updatedFlags[flagKey] ? 'ENABLED' : 'DISABLED'}!`);
      setTimeout(() => setSaveNotification(null), 2500);
    }
  };

  const handleSaveBikePackage = async () => {
    if (!activeVendor || !bikeName || !bikePrice) return;
    const isAccom = resolveVendorSectorKey(activeVendor) === 'accommodation';
    const pkgId = editingBike || `${isAccom ? 'unit' : 'bike'}-${Date.now()}`;
    const enteredRate = Number(bikePrice) || 0;
    const newPkg: MotorbikePackage = {
      id: pkgId,
      name: bikeName,
      cc: bikeCc,
      dailyRateRm: enteredRate,
      imageUrl: bikeImage || 'https://images.unsplash.com/photo-1568772585407-9361f9bf3a87?auto=format&fit=crop&w=600&q=80',
      helmetsIncluded: Number(bikeHelmets) || 2,
      childrenHelmet: bikeChildrenHelmet,
      disposableRaincoat: bikeDisposableRaincoat,
      fuelPolicy: {
        included: bikeFuelIncluded,
        type: bikeFuelType,
      },
      packageDetails: bikePkgDetails,
      addonDetails: bikeAddonDetails,
    };

    const existingPkgs = activeVendor.motorbikePackages || [];
    let updatedPkgs: MotorbikePackage[];
    if (editingBike) {
      updatedPkgs = existingPkgs.map((p) => (p.id === editingBike ? newPkg : p));
    } else {
      updatedPkgs = [...existingPkgs, newPkg];
    }

    let nextSpecifics = activeVendor.sectorSpecifics;
    if (isAccom) {
      const curAccom = activeVendor.sectorSpecifics?.accommodation || {};
      const existingUnits = curAccom.units || [];
      const existingMatchedUnit = existingUnits.find((u) => u.id === pkgId);
      const nextUnitCode =
        existingMatchedUnit?.unitCode ||
        `CH-${existingUnits.length + 1}`;
      const existingRoom0 = existingMatchedUnit?.roomTypes?.[0];
      const newRoomEntry = {
        id: existingRoom0?.id || `room-${pkgId}`,
        name: bikeName,
        quantity: Number(bikeHelmets) || existingRoom0?.quantity || 1,
        pricePerNight: enteredRate,
        weekdayPricePerNight: existingRoom0?.weekdayPricePerNight ?? (enteredRate > 0 ? enteredRate : undefined),
        weekendPricePerNight: existingRoom0?.weekendPricePerNight,
        holidayPricePerNight: existingRoom0?.holidayPricePerNight,
        peakPricePerNight: existingRoom0?.peakPricePerNight,
        bedConfig: bikeCc || existingRoom0?.bedConfig || 'Standard Bed',
        maxOccupancy: (Number(bikeHelmets) || 1) * 2,
      };
      const preservedRoomTypes =
        existingMatchedUnit?.roomTypes && existingMatchedUnit.roomTypes.length > 1
          ? [newRoomEntry, ...existingMatchedUnit.roomTypes.slice(1)]
          : [newRoomEntry];
      const syncedUnit = {
        id: pkgId,
        unitLabel: bikeName,
        unitCode: nextUnitCode,
        isAvailable: existingMatchedUnit?.isAvailable ?? true,
        checkInTime: existingMatchedUnit?.checkInTime || '15:00',
        checkOutTime: existingMatchedUnit?.checkOutTime || '12:00',
        parkingType: existingMatchedUnit?.parkingType || 'private_available',
        parkingDetails: existingMatchedUnit?.parkingDetails ?? '',
        roomTypes: preservedRoomTypes,
        amenityAddons: existingMatchedUnit?.amenityAddons || [
          { id: 'am-mattress', name: 'Extra Single Mattress & Blanket Set', priceRm: 35, enabled: true },
          { id: 'am-steamboat', name: 'Portable Steamboat Pot & Butane Gas', priceRm: 25, enabled: true },
          { id: 'am-bbq', name: 'Outdoor BBQ Charcoal & Pit Setup', priceRm: 40, enabled: false },
          { id: 'am-lateout', name: 'Late Check-Out Extension (Until 2:00 PM)', priceRm: 50, enabled: false },
        ],
        breakfastIncluded: existingMatchedUnit?.breakfastIncluded ?? false,
        roomsPerUnit: Number(bikeHelmets) || existingMatchedUnit?.roomsPerUnit || 2,
        bathrooms: existingMatchedUnit?.bathrooms ?? 2,
        cookingPermitted: existingMatchedUnit?.cookingPermitted ?? false,
        kitchenNotes: existingMatchedUnit?.kitchenNotes ?? '',
        houseRules: bikePkgDetails || existingMatchedUnit?.houseRules || '',
      };

      const nextUnits = existingMatchedUnit
        ? existingUnits.map((u) => (u.id === pkgId ? syncedUnit : u))
        : [...existingUnits, syncedUnit];

      nextSpecifics = {
        ...activeVendor.sectorSpecifics,
        accommodation: {
          ...curAccom,
          units: nextUnits,
          selectedUnitId: syncedUnit.id,
          apartment: {
            ...curAccom.apartment,
            totalUnits: nextUnits.length,
          },
        },
      };
    }

    const updatedVendor: VendorListing = {
      ...activeVendor,
      motorbikePackages: updatedPkgs,
      motorbikeFleetStatus: motorbikeFleetStatus,
      sectorSpecifics: nextSpecifics,
      updatedAt: new Date().toISOString(),
    };

    setActiveVendor(updatedVendor);
    await firebaseService.saveVendorListing(updatedVendor);

    const vr = updatedVendor.sectorSpecifics?.vehicleRental;
    const depReq = vr?.depositConfig?.required ?? true;

    // Also update motorbike partner in firebaseService ONLY for motorbike/vehicle rental vendors
    if (!isAccom && isMotorbikeVendor) {
      const partnerToSync: MotorbikeRentalPartner = {
        id: activeVendor.id,
        businessName: activeVendor.businessName,
        township: activeVendor.township,
        imageUrl: activeVendor.coverImage || activeVendor.logoUrl || 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
        operatingStatus: activeVendor.realTimeStatus === 'closed_roadworks' ? 'closed' : 'open',
        fleetAvailability: (motorbikeFleetStatus === 'not_applicable' ? 'high' : motorbikeFleetStatus) as any,
        contactPhone: activeVendor.contactPhone,
        whatsappNumber: activeVendor.whatsappNumber || activeVendor.contactPhone,
        packages: updatedPkgs,
        vendorTerms: updatedVendor.vendorTerms || vr?.vendorRulesNotice || '',
        vendorRulesNotice: vr?.vendorRulesNotice || updatedVendor.vendorTerms || '',
        fuelPolicy: vr?.fuelPolicy || 'none',
        freeRaincoat: vr?.freeRaincoat ?? false,
        childrenHelmet: vr?.childrenHelmet ?? false,
        hourlyRateRm: vr?.durationModels?.defaultHourlyRateRm ?? vr?.baseHourlyRateRm ?? updatedPkgs[0]?.hourlyRateRm ?? 18,
        dailyRateRm: vr?.durationModels?.defaultDailyRateRm ?? vr?.baseDailyRateRm ?? updatedPkgs[0]?.dailyRateRm ?? 75,
        allowDays: vr?.durationModels?.allowDays ?? true,
        allowHours: vr?.durationModels?.allowHours ?? true,
        depositRequired: depReq,
        depositAmountRm: depReq ? (vr?.depositConfig?.depositAmountRm ?? updatedPkgs[0]?.depositRm ?? 100) : 0,
        lockInFeeRm: vr?.depositConfig?.lockInFeeRm ?? 20,
        pickupHubAddress: vr?.serviceOptions?.pickupHubAddress || updatedVendor.address || '',
        customHourPackages: vr?.customHourPackages || [],
        fleetUnits: vr?.fleetUnits || [],
        isBookingEnabled: updatedVendor.isBookingEnabled ?? true,
        verificationStatus: updatedVendor.verificationStatus || 'verified',
        ownerEmail: updatedVendor.ownerEmail,
        ownerUid: updatedVendor.ownerUid,
      };
      await firebaseService.saveMotorbikePartner(partnerToSync);
      setMotorbikePartners(firebaseService.getMotorbikePartners());
    }

    refreshVendorData();
    setShowBikeForm(false);
    setEditingBike(null);
    setBikeName('');
    if (isAccom) {
      setSaveNotification(`Added "${newPkg.name}" to Unit Selection dropdown so you can edit individual unit settings above!`);
      setTimeout(() => setSaveNotification(null), 4000);
    }
    setBikePkgDetails('');
    setBikeAddonDetails('');
    setSaveNotification(`Saved "${newPkg.name}" to inventory!`);
    setTimeout(() => setSaveNotification(null), 3000);
  };

  useEffect(() => {
    if (!isOpen) return;
    setSearchListingQuery('');
    refreshVendorData(targetVendorId);
    if (targetVendorId) {
      setActiveTab('directory');
    }
    const handleListingsSync = () => {
      refreshVendorData(targetVendorId);
    };
    window.addEventListener('vendor-listings-updated', handleListingsSync);
    window.addEventListener('accommodation-listings-updated', handleListingsSync);
    return () => {
      window.removeEventListener('vendor-listings-updated', handleListingsSync);
      window.removeEventListener('accommodation-listings-updated', handleListingsSync);
    };
  }, [isOpen, currentUser, targetVendorId]);

  if (!isOpen) return null;

  // Status Toggles
  const handleToggleRealTimeStatus = async (status: VendorRealTimeStatus) => {
    setRealTimeStatus(status);
    if (activeVendor) {
      const updated = { ...activeVendor, realTimeStatus: status, updatedAt: new Date().toISOString() };
      setActiveVendor(updated);
      await firebaseService.saveVendorListing(updated);
      setSaveNotification(`Status updated to "${status.replace('_', ' ')}" and synced live!`);
      setTimeout(() => setSaveNotification(null), 3000);
    }
  };

  const handleToggleHarvestStatus = async (status: DiyHarvestStatus) => {
    setDiyHarvestStatus(status);
    if (activeVendor) {
      const updated = { ...activeVendor, diyHarvestStatus: status, updatedAt: new Date().toISOString() };
      setActiveVendor(updated);
      await firebaseService.saveVendorListing(updated);
      setSaveNotification(`DIY fruit harvest status updated to "${status.replace('_', ' ')}"!`);
      setTimeout(() => setSaveNotification(null), 3000);
    }
  };

  const handleToggleParkingStatus = async (status: ParkingStatus) => {
    setParkingStatus(status);
    if (activeVendor) {
      const updated = { ...activeVendor, parkingStatus: status, updatedAt: new Date().toISOString() };
      setActiveVendor(updated);
      await firebaseService.saveVendorListing(updated);
      setSaveNotification(`Parking availability alert updated to "${status.replace('_', ' ')}"!`);
      setTimeout(() => setSaveNotification(null), 3000);
    }
  };

  const handleToggleRoomAvailability = async (status: RoomAvailabilityStatus) => {
    setRoomAvailabilityStatus(status);
    if (activeVendor) {
      const isAvailBool = status !== 'fully_booked';
      const curAccom = activeVendor.sectorSpecifics?.accommodation;
      const updatedUnits = curAccom?.units?.map((u) => ({
        ...u,
        isAvailable: isAvailBool,
      }));
      const updated: VendorListing = {
        ...activeVendor,
        roomAvailabilityStatus: status,
        ...(curAccom
          ? {
              sectorSpecifics: {
                ...activeVendor.sectorSpecifics,
                accommodation: {
                  ...curAccom,
                  roomAvailabilityStatus: status,
                  ...(updatedUnits ? { units: updatedUnits } : {}),
                },
              },
            }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      setActiveVendor(updated);
      await firebaseService.saveVendorListing(updated);
      setSaveNotification(`Room availability status updated to "${status.replace('_', ' ')}"!`);
      setTimeout(() => setSaveNotification(null), 3000);
    }
  };

  const handleSaveActiveVendor = async (vendorOverride?: VendorListing) => {
    const sourceVendor =
      vendorOverride && typeof vendorOverride === 'object' && 'id' in vendorOverride
        ? vendorOverride
        : activeVendor;
    if (!sourceVendor) return;
    if (isAdminDemoVendor(sourceVendor.id)) {
      const previewUpdated = pruneVendorForSector({
        ...sourceVendor,
        updatedAt: new Date().toISOString(),
      });
      setActiveVendor(previewUpdated);
      setSavedVendorSnapshot(JSON.stringify(previewUpdated));
      setVendorListings((prev) =>
        prev.map((l) => (l.id === ADMIN_DEMO_VENDOR_ID ? previewUpdated : l))
      );
      setSaveNotification(
        `Demo Preview Mode (${ADMIN_DEMO_VENDOR_EMAIL}) — kept locally without affecting live public directories.`
      );
      setTimeout(() => setSaveNotification(null), 4000);
      return;
    }
    setIsSaving(true);
    try {
      const updated = pruneVendorForSector({
        ...sourceVendor,
        verificationStatus: sourceVendor.verificationStatus || 'verified',
        isBookingEnabled: true,
        updatedAt: new Date().toISOString(),
      });
      await firebaseService.saveVendorListing(updated);
      setActiveVendor(updated);
      setSavedVendorSnapshot(JSON.stringify(updated));

      const currentBikePartners = firebaseService.getMotorbikePartners();
      const existingPartner = currentBikePartners.find((p) => p.id === updated.id);
      const sKey = resolveVendorSectorKey(updated);
      const vName = (updated.businessName || '').toLowerCase();
      const isBikeSubCategory =
        updated.subCategory === 'rental_motorcycle_scooter' ||
        updated.subCategory === 'car_bike_rentals';
      const isMotorbikeVendorCheck =
        !isMockMotorbikePartner(updated) &&
        sKey === 'vehicle_rental' &&
        (isBikeSubCategory ||
          ((vName.includes('motorbike') ||
            vName.includes('motorcycle') ||
            vName.includes('scooter') ||
            vName.includes('sewa motor') ||
            vName.includes('sewa skuter')) &&
            !String(updated.subCategory || '').startsWith('rental_car') &&
            !String(updated.subCategory || '').startsWith('rental_heavy') &&
            !String(updated.subCategory || '').startsWith('rental_photo')));

      if (existingPartner && !isMotorbikeVendorCheck) {
        firebaseService.deleteMotorbikePartner(updated.id);
        setMotorbikePartners(firebaseService.getMotorbikePartners());
      } else if (isMotorbikeVendorCheck) {
        const vr = updated.sectorSpecifics?.vehicleRental;
        const depReq = vr?.depositConfig?.required ?? existingPartner?.depositRequired ?? true;
        const syncedAvailability =
          vr?.realTimeAvailability ||
          updated.motorbikeFleetStatus ||
          motorbikeFleetStatus;
        const partnerToSync: MotorbikeRentalPartner = {
          id: updated.id,
          businessName: updated.businessName,
          township: updated.township,
          imageUrl: updated.coverImage || updated.logoUrl || 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
          operatingStatus: updated.realTimeStatus === 'closed_roadworks' ? 'closed' : 'open',
          fleetAvailability: (syncedAvailability === 'not_applicable' ? 'high' : syncedAvailability) as any,
          contactPhone: updated.contactPhone || '+60123456789',
          whatsappNumber: updated.whatsappNumber || updated.contactPhone || '+60123456789',
          packages: updated.motorbikePackages || existingPartner?.packages || [],
          vendorTerms: updated.vendorTerms || vr?.vendorRulesNotice || '',
          vendorRulesNotice: vr?.vendorRulesNotice || updated.vendorTerms || '',
          fuelPolicy: vr?.fuelPolicy || existingPartner?.fuelPolicy || 'none',
          freeRaincoat: vr?.freeRaincoat ?? existingPartner?.freeRaincoat ?? false,
          childrenHelmet: vr?.childrenHelmet ?? existingPartner?.childrenHelmet ?? false,
          hourlyRateRm: vr?.durationModels?.defaultHourlyRateRm ?? vr?.baseHourlyRateRm ?? existingPartner?.hourlyRateRm ?? 18,
          dailyRateRm: vr?.durationModels?.defaultDailyRateRm ?? vr?.baseDailyRateRm ?? existingPartner?.dailyRateRm ?? 75,
          allowDays: vr?.durationModels?.allowDays ?? existingPartner?.allowDays ?? true,
          allowHours: vr?.durationModels?.allowHours ?? existingPartner?.allowHours ?? true,
          depositRequired: depReq,
          depositAmountRm: depReq ? (vr?.depositConfig?.depositAmountRm ?? existingPartner?.depositAmountRm ?? 100) : 0,
          lockInFeeRm: vr?.depositConfig?.lockInFeeRm ?? existingPartner?.lockInFeeRm ?? 20,
          pickupHubAddress: vr?.serviceOptions?.pickupHubAddress || updated.address || '',
          customHourPackages: vr?.customHourPackages || existingPartner?.customHourPackages || [],
          fleetUnits: vr?.fleetUnits || existingPartner?.fleetUnits || [],
          isBookingEnabled: updated.isBookingEnabled ?? true,
          verificationStatus: updated.verificationStatus || 'verified',
          ownerEmail: updated.ownerEmail,
          ownerUid: updated.ownerUid,
        };
        await firebaseService.saveMotorbikePartner(partnerToSync);
        setMotorbikePartners(firebaseService.getMotorbikePartners());
      }

      refreshVendorData();
      setSaveNotification(`Saved all changes for "${updated.businessName}" to cloud & marketplace!`);
      setTimeout(() => setSaveNotification(null), 3500);
    } catch (e: any) {
      setSaveNotification(`Error saving listing: ${e.message}`);
      setTimeout(() => setSaveNotification(null), 4000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteListing = async () => {
    if (!activeVendor) return;
    setIsSaving(true);
    await firebaseService.deleteVendorListing(activeVendor.id);
    refreshVendorData();
    setIsSaving(false);
    setSaveNotification(`Deleted listing "${activeVendor.businessName}"`);
    setTimeout(() => setSaveNotification(null), 3000);
  };

  const handleCreateNewVendorListing = async () => {
    if (!newBizName.trim()) {
      setCreateListingError('Please enter a Business / Attraction Name.');
      return;
    }
    setCreateListingError(null);
    setIsSaving(true);
    try {
      const newId = `vendor-${Date.now().toString(36)}`;
      const mainCat = mapSubCategoryToMainCategory(newBizSubCategory);

      const resolvedNewProp = newPropertyName.trim() || newBizName.trim();
      const newListing = pruneVendorForSector({
        id: newId,
        ownerUid: currentUser?.uid || 'admin-ayahsyirah77',
        ownerEmail: currentUser?.email || 'ayahsyirah77@gmail.com',
        businessName: newBizName.trim(),
        propertyName: resolvedNewProp,
        ssmNumber: 'SSM-PENDING',
        verificationStatus: 'verified',
        isBookingEnabled: true,
        category: mainCat,
        subCategory: newBizSubCategory as any,
        township: newBizTownship,
        address: newBizAddress.trim() || `${newBizTownship}, Cameron Highlands, Pahang`,
        contactPhone: newBizPhone || '+60 5-491 0000',
        whatsappNumber: newBizPhone.replace(/[^0-9]/g, '') || '+60124910000',
        whatsappTemplateMessage: `Hello ${newBizName.trim()}! I found your listing on CamGo Cameron Highlands.`,
        description: `Verified ${newBizTownship} business offering highland experiences.`,
        operatingHours: { from: '08:30', to: '18:00', isOpen: true },
        coverImage: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=800&q=80',
        logoUrl: newBizLogo.trim() || 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=200&q=80',
        galleryImages: [],
        coordinates: { lat: 4.49, lng: 101.39 },
        realTimeStatus: 'open',
        parkingStatus: 'private_available',
        roomAvailabilityStatus: mainCat === 'accommodation' ? 'rooms_available' : 'not_applicable',
        dietaryTags: [],
        tier: 'annual_pro',
        billingCadence: 'annual',
        tierExpiresAt: '2027-12-31',
        isSponsored: true,
        profileHealthScore: 90,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      await firebaseService.saveVendorListing(newListing);

      // Sync to Motorbike Rental Marketplace strictly if motorbike/scooter subcategory
      const sKeyNew = resolveVendorSectorKey(newListing);
      const newNameLower = (newListing.businessName || '').toLowerCase();
      const isExplicitBikeVendor =
        !isMockMotorbikePartner(newListing) &&
        sKeyNew === 'vehicle_rental' &&
        (newListing.subCategory === 'rental_motorcycle_scooter' ||
          newListing.subCategory === 'car_bike_rentals' ||
          ((newNameLower.includes('bike') ||
            newNameLower.includes('motorcycle') ||
            newNameLower.includes('scooter') ||
            newNameLower.includes('sewa motor') ||
            newNameLower.includes('sewa skuter')) &&
            !String(newListing.subCategory || '').startsWith('rental_car') &&
            !String(newListing.subCategory || '').startsWith('rental_heavy') &&
            !String(newListing.subCategory || '').startsWith('rental_photo')));

      if (isExplicitBikeVendor) {
        const partnerToSync: MotorbikeRentalPartner = {
          id: newListing.id,
          businessName: newListing.businessName,
          township: newListing.township,
          imageUrl: newListing.coverImage || 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=800&q=80',
          operatingStatus: 'open',
          fleetAvailability: 'high',
          contactPhone: newListing.contactPhone,
          whatsappNumber: newListing.whatsappNumber,
          packages: [],
        };
        await firebaseService.saveMotorbikePartner(partnerToSync);
        setMotorbikePartners(firebaseService.getMotorbikePartners());
      }

      setShowAddListingModal(false);
      setNewBizName('');
      setNewPropertyName('');
      setIsNewPropertyOverridden(false);
      setNewBizLogo('');
      setNewBizAddress('');
      refreshVendorData();
      setActiveVendor(newListing);
      setSaveNotification(`Successfully created new business "${newListing.businessName}"!`);
      setTimeout(() => setSaveNotification(null), 3500);
    } catch (err: any) {
      setCreateListingError(`Failed to create listing: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLocalImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !activeVendor) return;

    const currentCleanGallery = (activeVendor.galleryImages || []).filter((img) => Boolean(safeSrc(img)));
    if (currentCleanGallery.length >= 15) {
      setSaveNotification('Maximum limit of 15 photos reached for gallery storage.');
      setTimeout(() => setSaveNotification(null), 3500);
      return;
    }

    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        const resultUrl = uploadEvent.target?.result as string;
        if (resultUrl) {
          setActiveVendor((prev) => {
            if (!prev || prev.id !== activeVendor.id) return prev;
            const prevGallery = (prev.galleryImages || []).filter((img) => Boolean(safeSrc(img)));
            if (prevGallery.length >= 15) return prev;
            const updatedGallery = [...prevGallery, resultUrl];
            const updatedCover =
              prev.coverImage && safeSrc(prev.coverImage) && !prev.coverImage.includes('unsplash.com')
                ? prev.coverImage
                : resultUrl;
            const updated = {
              ...prev,
              coverImage: updatedCover,
              galleryImages: updatedGallery,
              updatedAt: new Date().toISOString(),
            };
            void firebaseService.saveVendorListing(updated);
            return updated;
          });
          setSaveNotification(`Successfully uploaded photo "${file.name}" from local storage!`);
          setTimeout(() => setSaveNotification(null), 3500);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleAddGalleryImageUrls = async () => {
    if (!activeVendor) return;
    const rawTokens = galleryUrlInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (rawTokens.length === 0) {
      setGalleryUrlFeedback({
        type: 'error',
        text: 'Paste at least one valid http:// or https:// image URL.',
      });
      return;
    }

    const validatedUrls: string[] = [];
    const invalidUrls: string[] = [];
    for (const token of rawTokens) {
      const safe = safeExternalUrl(token);
      if (safe) {
        validatedUrls.push(safe);
      } else {
        invalidUrls.push(token);
      }
    }

    if (validatedUrls.length === 0) {
      setGalleryUrlFeedback({
        type: 'error',
        text: 'Invalid URL. Only http:// or https:// image links are supported.',
      });
      return;
    }

    const currentGallery = (activeVendor.galleryImages || []).filter((img) => Boolean(safeSrc(img)));
    const existingSet = new Set(currentGallery);
    const uniqueNew = validatedUrls.filter((u) => !existingSet.has(u));

    if (uniqueNew.length === 0) {
      setGalleryUrlFeedback({
        type: 'error',
        text: 'This image URL is already in your photo gallery.',
      });
      return;
    }

    if (currentGallery.length >= 15) {
      setGalleryUrlFeedback({
        type: 'error',
        text: 'Maximum limit of 15 photos reached for gallery storage.',
      });
      return;
    }

    const remainingSlots = 15 - currentGallery.length;
    const toAdd = uniqueNew.slice(0, remainingSlots);
    const updatedGallery = [...currentGallery, ...toAdd];
    const hasCustomCover =
      Boolean(activeVendor.coverImage) &&
      Boolean(safeSrc(activeVendor.coverImage)) &&
      !activeVendor.coverImage.includes('unsplash.com');
    const updatedCover = hasCustomCover ? activeVendor.coverImage : toAdd[0];

    const updated: VendorListing = {
      ...activeVendor,
      coverImage: updatedCover,
      galleryImages: updatedGallery,
      updatedAt: new Date().toISOString(),
    };

    setActiveVendor(updated);
    await firebaseService.saveVendorListing(updated);
    setGalleryUrlInput('');
    const extraNote =
      invalidUrls.length > 0
        ? ` (${invalidUrls.length} invalid URL skipped)`
        : uniqueNew.length > toAdd.length
        ? ' (15-photo cap reached)'
        : '';
    setGalleryUrlFeedback({
      type: 'success',
      text: `Added ${toAdd.length} photo URL${toAdd.length > 1 ? 's' : ''} to gallery${extraNote}.`,
    });
    setSaveNotification(
      `Added ${toAdd.length} gallery photo URL${toAdd.length > 1 ? 's' : ''} for "${activeVendor.businessName}"!`
    );
    setTimeout(() => setSaveNotification(null), 3500);
  };

  const handleCreateVoucher = async () => {
    if (!activeVendor || !voucherTitle || !voucherCode) return;
    const newVoucher: VendorVoucher = {
      id: `vouch-${Date.now()}`,
      vendorId: activeVendor.id,
      businessName: activeVendor.businessName,
      title: voucherTitle,
      description: `Exclusive CamGo app discount at ${activeVendor.businessName}`,
      code: voucherCode.toUpperCase(),
      discountPercentage: Number(voucherDiscount) || 15,
      validUntil: '2026-12-31',
      claimedCount: 0,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const updated = await firebaseService.saveVendorVoucher(newVoucher);
    setVouchers(updated.filter((v) => v.vendorId === activeVendor.id));
    setVoucherTitle('');
    setVoucherCode('');
    setShowVoucherModal(false);
    setSaveNotification(`Created voucher "${newVoucher.code}"!`);
    setTimeout(() => setSaveNotification(null), 3000);
  };

  const handleCreateEvent = async () => {
    if (!activeVendor || !eventTitle || !eventDate) return;
    const newEvent: VendorEventItem = {
      id: `vevent-${Date.now()}`,
      vendorId: activeVendor.id,
      businessName: activeVendor.businessName,
      title: eventTitle,
      date: eventDate,
      time: eventTime,
      location: activeVendor.address,
      township: activeVendor.township,
      description: eventDesc || 'Special highland event hosted by vendor.',
      imageUrl: activeVendor.coverImage,
      createdAt: new Date().toISOString(),
    };
    const updated = await firebaseService.saveVendorEvent(newEvent);
    setEvents(updated.filter((e) => e.vendorId === activeVendor.id));
    setEventTitle('');
    setEventDate('');
    setEventDesc('');
    setShowEventModal(false);
    setSaveNotification(`Published event "${newEvent.title}"!`);
    setTimeout(() => setSaveNotification(null), 3000);
  };

  const handleAddStaff = async () => {
    if (!activeVendor || !staffName || !staffEmail) return;
    const newStaff: VendorStaffMember = {
      id: `staff-${Date.now()}`,
      vendorId: activeVendor.id,
      name: staffName,
      email: staffEmail,
      role: staffRole,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    const updated = await firebaseService.saveVendorStaff(newStaff);
    setStaffList(updated);
    setStaffName('');
    setStaffEmail('');
    setShowStaffModal(false);
    setSaveNotification(`Invited staff member "${newStaff.name}"!`);
    setTimeout(() => setSaveNotification(null), 3000);
  };

  const handleSignOut = async () => {
    await firebaseService.signOut();
    if (onSignOut) {
      onSignOut();
    }
    onClose();
  };

  // Filter listings based on search query
  const filteredListings = vendorListings.filter((l) => {
    if (!searchListingQuery.trim()) return true;
    const q = searchListingQuery.toLowerCase();
    return (
      l.businessName.toLowerCase().includes(q) ||
      l.township.toLowerCase().includes(q) ||
      l.category.toLowerCase().includes(q)
    );
  });

  // Reusable Add Listing Modal Element (accessible both in empty vendor onboarding Screen 2 and full dashboard)
  const addListingModalElement = (
    <AnimatePresence>
      {showAddListingModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-lg bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-400" />
                <h3 className="font-bold text-base text-white">Add New Business / Attraction</h3>
              </div>
              <button
                onClick={() => setShowAddListingModal(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {createListingError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{createListingError}</span>
                </div>
              )}

              <div>
                <label className="block text-stone-300 mb-1 font-semibold">Business / Attraction Name *</label>
                <input
                  type="text"
                  value={newBizName}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setNewBizName(nextVal);
                    if (!isNewPropertyOverridden) {
                      setNewPropertyName(nextVal);
                    }
                    if (createListingError) setCreateListingError(null);
                  }}
                  placeholder="e.g. Park View Apartment"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-stone-300 mb-1 font-semibold">
                  Property Name <span className="text-[10px] font-normal text-stone-400">(Displayed on Public Listing Card)</span>
                </label>
                <input
                  type="text"
                  value={newPropertyName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewPropertyName(val);
                    const trimmedVal = val.trim();
                    const trimmedBiz = newBizName.trim();
                    setIsNewPropertyOverridden(trimmedVal !== '' && trimmedVal !== trimmedBiz);
                  }}
                  placeholder="Auto-fills from Business Name unless customized"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-stone-300 mb-1 font-semibold">1. Business Sector *</label>
                  <select
                    value={selectedNewBizSectorId}
                    onChange={(e) => {
                      const sectorId = e.target.value;
                      setSelectedNewBizSectorId(sectorId);
                      const sector = BUSINESS_TAXONOMY.find((s) => s.id === sectorId) || BUSINESS_TAXONOMY[0];
                      const firstSubCat = sector.categories[0].id;
                      setNewBizSubCategory(firstSubCat);
                      setNewBizCategory(mapSubCategoryToMainCategory(firstSubCat));
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-emerald-400 font-bold text-xs focus:outline-none focus:border-emerald-500"
                  >
                    {BUSINESS_TAXONOMY.map((sector) => (
                      <option key={sector.id} value={sector.id}>
                        {sector.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-stone-300 mb-1 font-semibold">Township *</label>
                  <select
                    value={newBizTownship}
                    onChange={(e) => setNewBizTownship(e.target.value as Township)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Brinchang">Brinchang</option>
                    <option value="Kea Farm">Kea Farm</option>
                    <option value="Tanah Rata">Tanah Rata</option>
                    <option value="Ringlet">Ringlet</option>
                    <option value="Kampung Raja">Kampung Raja</option>
                    <option value="Tringkap">Tringkap</option>
                    <option value="Kuala Terla">Kuala Terla</option>
                    <option value="Bertam Valley">Bertam Valley</option>
                    <option value="Blue Valley">Blue Valley</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-stone-300 mb-1 font-semibold">2. Category &amp; Business Nature (Taxonomy Synchronized) *</label>
                <select
                  value={normalizeHomestayTaxonomySubCategory(newBizSubCategory)}
                  onChange={(e) => {
                    const selectedSub = e.target.value;
                    setNewBizSubCategory(selectedSub);
                    const sector = findBusinessSector(selectedSub);
                    setSelectedNewBizSectorId(sector.id);
                    setNewBizCategory(mapSubCategoryToMainCategory(selectedSub));
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500 font-medium"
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
                <p className="text-[10px] text-stone-400 mt-1">
                  Synchronized with the main platform directory taxonomy. Catalogs and operational controls dynamically adapt to this selection.
                </p>
              </div>

              <div>
                <label className="block text-stone-300 mb-1">Contact Phone / WhatsApp</label>
                <input
                  type="text"
                  value={newBizPhone}
                  onChange={(e) => setNewBizPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-stone-300 mb-1">Business Logo URL</label>
                <input
                  type="text"
                  value={newBizLogo}
                  onChange={(e) => setNewBizLogo(e.target.value)}
                  placeholder="https://example.com/logo.png"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-stone-300 mb-1">Street Address</label>
                <input
                  type="text"
                  value={newBizAddress}
                  onChange={(e) => setNewBizAddress(e.target.value)}
                  placeholder="e.g. Main Street, Tanah Rata, Cameron Highlands"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-3 border-t border-stone-800">
              <button
                type="button"
                onClick={() => setShowAddListingModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCreateNewVendorListing}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-lg shadow-emerald-950/80 cursor-pointer flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{isSaving ? 'Creating Listing...' : 'Create Listing'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );

  // SCREEN 1: Gateway if user is not logged in
  if (!currentUser) {
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-stone-950/90 backdrop-blur-lg overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative w-full max-w-lg bg-stone-900 border border-emerald-500/30 rounded-3xl p-6 sm:p-8 text-center text-stone-100 shadow-2xl space-y-5 my-auto"
        >
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 sm:p-2.5 rounded-full bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-white border border-white/10 hover:border-emerald-500/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-16 h-16 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto shadow-lg shadow-amber-950/40">
            <Store className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-widest bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Verified Business Vendor Portal
            </span>
            <h2 className="text-2xl font-black text-white font-heading">
              Sign In to Your Vendor Dashboard
            </h2>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Manage live fleet &amp; room inventory, Pay-to-Reveal reservations, operating status, promotional vouchers, and CamGo directory listings.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              onClick={async () => {
                try {
                  await firebaseService.signInWithGoogle(false, 'vendor');
                  refreshVendorData();
                } catch {
                  onOpenAuth();
                }
              }}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer"
            >
              <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Continue with Google (Business Vendor)</span>
            </button>

            <button
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 hover:text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-emerald-400" />
              <span>Sign In / Sign Up as Business Vendor</span>
            </button>
          </div>

          <VendorPwaInstaller variant="banner" />
        </motion.div>
      </div>
    );
  }

  // STRICT RBAC GUARD: Standard Travelers (role === 'user') cannot access Vendor Dashboard
  if (currentUser && currentUser.role === 'user' && !isUserAdmin) {
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-stone-950/90 backdrop-blur-lg overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative w-full max-w-md bg-stone-900 border border-rose-500/40 rounded-3xl p-6 sm:p-8 text-center text-stone-100 shadow-2xl space-y-5 my-auto"
        >
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white border border-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-16 h-16 rounded-3xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-sky-500/15 text-sky-300 border border-sky-500/30">
              Current Role: TRAVELER ({currentUser.email})
            </span>
            <h2 className="text-xl font-black text-white font-heading">
              Vendor Dashboard Access Restricted
            </h2>
            <p className="text-xs text-stone-400 leading-relaxed">
              Your account is registered as a standard <strong className="text-sky-300">Traveler</strong>. Only verified <strong className="text-amber-300">Business Vendors</strong> or administrators can access the Vendor Management Dashboard.
            </p>
          </div>

          <div className="space-y-2 pt-2">
            <button
              onClick={handleSignOut}
              className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Sign Out &amp; Switch to Vendor Account</span>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  // SCREEN 2: If logged in as vendor, but no vendor listings found yet
  if (!activeVendor && !isUserAdmin) {
    return (
      <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-stone-950/90 backdrop-blur-lg overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative w-full max-w-lg bg-stone-900 border border-emerald-500/30 rounded-3xl p-6 sm:p-8 text-center text-stone-100 shadow-2xl space-y-5 my-auto"
        >
          <button
            onClick={onClose}
            className="absolute top-5 right-5 p-2 sm:p-2.5 rounded-full bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-white border border-white/10 hover:border-emerald-500/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="w-16 h-16 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
            <Store className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Verified Vendor Account
            </span>
            <h2 className="text-2xl font-black text-white font-heading">Set Up Your Business Listing</h2>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Welcome to the CamGo Vendor Management Portal. You haven&apos;t added a business listing for{' '}
              <strong className="text-emerald-400">{currentUser?.email || 'your vendor account'}</strong> yet.
            </p>
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              onClick={() => setShowAddListingModal(true)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-white font-black text-xs shadow-xl shadow-emerald-950/60 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Register &amp; Add My Business Listing Now</span>
            </button>

            <VendorPwaInstaller variant="banner" />

            <div className="pt-1">
              <button
                onClick={handleSignOut}
                className="w-full py-2.5 rounded-2xl bg-rose-950/50 hover:bg-rose-900/80 border border-rose-500/30 text-rose-300 hover:text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </motion.div>
        {addListingModalElement}
      </div>
    );
  }

  const analytics: VendorAnalyticsData = activeVendor
    ? firebaseService.getVendorAnalytics(activeVendor.id)
    : {
        vendorId: 'demo',
        views7d: 1480,
        views30d: 6240,
        views90d: 18920,
        profileClicks: 940,
        whatsappClicks: 312,
        mapTriggers: 580,
        trafficSources: { mapSearch: 42, directory: 33, microclimate: 15, searchFilters: 10 },
        demographics: { bmPercent: 64, enPercent: 36 },
        peakVisitorHours: [
          { hour: '08:00', count: 45 },
          { hour: '10:00', count: 180 },
          { hour: '12:00', count: 240 },
          { hour: '14:00', count: 290 },
          { hour: '16:00', count: 210 },
          { hour: '18:00', count: 95 },
        ],
      };

  if (!shouldRender) return null;

  return (
    <div
      className={`fixed inset-0 z-[95] bg-slate-950 overflow-y-auto ${backdropAnimClass}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <FullPageModalBackdrop modalId="vendor" />
      <div
        className="relative z-10 min-h-full flex items-center justify-center p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`relative w-full max-w-6xl h-[92vh] bg-slate-900/90 backdrop-blur-md border border-emerald-500/30 rounded-3xl shadow-2xl flex flex-col lg:flex-row overflow-hidden text-stone-100 my-auto ${surfaceAnimClass}`}
          onClick={(e) => e.stopPropagation()}
        >
        {/* Save Notification Toast */}
        <AnimatePresence>
          {saveNotification && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="absolute top-4 left-1/2 -translate-x-1/2 z-[150] px-4 py-2 rounded-2xl bg-emerald-600 text-white font-bold text-xs shadow-2xl flex items-center gap-2 border border-emerald-400"
            >
              <CheckCircle2 className="w-4 h-4 text-white" />
              <span>{saveNotification}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* My Businesses Selector Hub (/vendor/select) when owning 2+ businesses */}
        {isSelectHubOpen && vendorListings.length >= 2 ? (
          <VendorBusinessSelectorHub
            listings={vendorListings}
            ownerName={currentUser?.displayName || activeVendor?.businessName || 'Partner'}
            isAdmin={isUserAdmin}
            onSelectBusiness={(biz) => {
              applySelectedVendorState(biz, true);
              setIsSelectHubOpen(false);
              setActiveTab('directory');
              setProfileSubTab('general');
            }}
            onAddBusiness={() => setShowAddListingModal(true)}
            onOpenMainPage={onClose}
            onSignOut={handleSignOut}
            onOpenAdmin={
              isUserAdmin && onOpenAdmin
                ? () => {
                    onClose();
                    onOpenAdmin();
                  }
                : undefined
            }
          />
        ) : (
          <>
            {/* Mobile Slide-Over Sidebar Drawer (< md) */}
            <AnimatePresence>
              {isMobileDrawerOpen && (
                <div className="fixed inset-0 z-[140] md:hidden flex">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsMobileDrawerOpen(false)}
                    className="fixed inset-0 bg-black/70 backdrop-blur-sm"
                  />
                  <motion.aside
                    initial={{ x: '-100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '-100%' }}
                    transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                    className="relative z-10 w-72 max-w-[85vw] h-full bg-stone-950 border-r border-white/10 p-4 flex flex-col justify-between overflow-y-auto shadow-2xl"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                        <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                          CamGo Partner
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsMobileDrawerOpen(false)}
                          aria-label="Close navigation menu"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <VendorSwitchBusiness
                        listings={vendorListings}
                        activeVendor={activeVendor}
                        onSelect={(sel) => {
                          applySelectedVendorState(sel, true);
                          setProfileSubTab('general');
                          setIsMobileDrawerOpen(false);
                        }}
                        onOpenSelectHub={
                          vendorListings.length >= 2
                            ? () => {
                                setIsMobileDrawerOpen(false);
                                setIsSelectHubOpen(true);
                                if (typeof window !== 'undefined' && window.history?.replaceState) {
                                  window.history.replaceState({}, document.title, buildVendorSelectRoute());
                                }
                              }
                            : undefined
                        }
                      />

                      <nav className="space-y-1 pt-1">
                        {[
                          { id: 'directory', label: activeSectorConfig.sidebarLabels.profile, icon: Store },
                          {
                            id: 'reservations',
                            label: activeSectorConfig.sidebarLabels.reservations,
                            icon:
                              activeRouteSlug === 'accommodation'
                                ? BedDouble
                                : activeRouteSlug === 'deliveries'
                                ? Truck
                                : activeRouteSlug === 'taxi'
                                ? Car
                                : activeRouteSlug === 'cakes-bakeries'
                                ? Cake
                                : Calendar,
                          },
                          { id: 'promotions', label: activeSectorConfig.sidebarLabels.promotions, icon: Ticket },
                          { id: 'analytics', label: activeSectorConfig.sidebarLabels.analytics, icon: BarChart3 },
                          { id: 'overview', label: activeSectorConfig.sidebarLabels.overview, icon: LayoutDashboard },
                          { id: 'billing', label: activeSectorConfig.sidebarLabels.billing, icon: Settings },
                        ].map((tab) => {
                          const Icon = tab.icon;
                          const isActive = activeTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setActiveTab(tab.id as any);
                                setIsMobileDrawerOpen(false);
                              }}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                isActive
                                  ? 'bg-emerald-600 text-white shadow-md'
                                  : 'text-stone-400 hover:text-white hover:bg-white/5'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{tab.label}</span>
                            </button>
                          );
                        })}
                      </nav>
                    </div>

                    <div className="pt-4 mt-4 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[11px] text-stone-400">Plan</span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-bold uppercase">
                          {activeVendor?.tier === 'annual_pro' ? 'Annual Pro' : 'Pro Plan'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileDrawerOpen(false);
                          setShowAddListingModal(true);
                        }}
                        className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Another Business</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileDrawerOpen(false);
                            onClose();
                          }}
                          className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Globe className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Main Page</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileDrawerOpen(false);
                            handleSignOut();
                          }}
                          className="py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  </motion.aside>
                </div>
              )}
            </AnimatePresence>

            {/* Desktop Sidebar Navigation (md+) */}
            <aside className="hidden md:flex md:flex-col md:w-64 lg:w-72 bg-stone-950/95 border-r border-white/10 p-4 justify-between shrink-0 overflow-y-auto">
              <div className="space-y-5">
                {/* Single Unified Switch Business Component */}
                <VendorSwitchBusiness
                  listings={vendorListings}
                  activeVendor={activeVendor}
                  onSelect={(sel) => {
                    applySelectedVendorState(sel, true);
                    setProfileSubTab('general');
                  }}
                  onOpenSelectHub={
                    vendorListings.length >= 2
                      ? () => {
                          setIsSelectHubOpen(true);
                          if (typeof window !== 'undefined' && window.history?.replaceState) {
                            window.history.replaceState({}, document.title, buildVendorSelectRoute());
                          }
                        }
                      : undefined
                  }
                />

                {/* Sector-Tailored Navigation Links */}
                <nav className="space-y-1">
                  {[
                    { id: 'directory', label: activeSectorConfig.sidebarLabels.profile, icon: Store },
                    {
                      id: 'reservations',
                      label: activeSectorConfig.sidebarLabels.reservations,
                      icon:
                        activeRouteSlug === 'accommodation'
                          ? BedDouble
                          : activeRouteSlug === 'deliveries'
                          ? Truck
                          : activeRouteSlug === 'taxi'
                          ? Car
                          : activeRouteSlug === 'cakes-bakeries'
                          ? Cake
                          : Calendar,
                    },
                    { id: 'promotions', label: activeSectorConfig.sidebarLabels.promotions, icon: Ticket },
                    { id: 'analytics', label: activeSectorConfig.sidebarLabels.analytics, icon: BarChart3 },
                    { id: 'overview', label: activeSectorConfig.sidebarLabels.overview, icon: LayoutDashboard },
                    { id: 'billing', label: activeSectorConfig.sidebarLabels.billing, icon: Settings },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id as any)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-950/60'
                            : 'text-stone-400 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Clean Minimal Footer Controls */}
              <div className="pt-4 border-t border-white/10 space-y-2.5 mt-4">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] text-stone-400 font-medium">Subscription</span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300 uppercase">
                    {activeVendor?.tier === 'annual_pro' ? 'Annual Pro' : 'Pro Plan'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddListingModal(true)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Another Business</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-stone-200 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    title="Return to main CamGo website"
                  >
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Main Page</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="py-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    title="Sign out of account"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </aside>

            {/* Right Main Workspace Column */}
            <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
              {/* Slim Single-Line Super Admin Top Strip */}
              {isUserAdmin && (
                <div className="shrink-0 flex items-center justify-between gap-2 px-4 md:px-6 py-1.5 bg-rose-950/60 border-b border-rose-500/20 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-200 font-bold uppercase tracking-wide shrink-0 text-[9px]">
                      Super Admin
                    </span>
                    <span className="text-stone-300 truncate">
                      {vendorListings.length} vendors
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const demo =
                          vendorListings.find((l) => isAdminDemoVendor(l.id)) ||
                          createAdminDemoVendorListing(currentUser?.uid);
                        applySelectedVendorState(demo, false);
                      }}
                      className={`px-2 py-0.5 rounded font-bold text-[10px] border transition-colors cursor-pointer whitespace-nowrap ${
                        isAdminDemoVendor(activeVendor?.id)
                          ? 'bg-amber-400 text-stone-950 border-amber-300'
                          : 'bg-amber-500/15 text-amber-200 border-amber-400/35 hover:bg-amber-500/25'
                      }`}
                    >
                      {isAdminDemoVendor(activeVendor?.id)
                        ? `Viewing Demo (${ADMIN_DEMO_VENDOR_EMAIL})`
                        : `Preview Demo Vendor (${ADMIN_DEMO_VENDOR_EMAIL})`}
                    </button>
                  </div>
                  {onOpenAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdmin();
                      }}
                      className="text-rose-200 hover:text-white font-semibold whitespace-nowrap cursor-pointer transition-colors"
                    >
                      Admin Control Room →
                    </button>
                  )}
                </div>
              )}

              {/* Compact Sticky Top Header Bar */}
              <header className="shrink-0 flex items-center justify-between gap-2.5 px-4 md:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md z-20">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {/* Mobile Hamburger Trigger (< md) */}
                  <button
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(true)}
                    aria-label="Open navigation menu"
                    className="md:hidden p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-200 cursor-pointer shrink-0"
                  >
                    <Menu className="w-5 h-5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm md:text-base font-heading font-extrabold text-white truncate">
                        {activeVendor?.businessName || 'Vendor Dashboard'}
                      </h2>
                      {hasUnsavedChanges && (
                        <span
                          className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
                          title="Unsaved changes"
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-stone-400 truncate">
                      {activeSectorConfig.shortLabel}
                      {activeVendor?.township ? ` · ${activeVendor.township}` : ''}
                    </p>
                  </div>
                </div>

                {/* Clean Header Actions: Single Primary Save + WhatsApp Outline + More (⋯) */}
                <div className="flex items-center gap-2 shrink-0">
                  {activeVendor && activeVendor.whatsappNumber && (
                    <a
                      href={`https://wa.me/${activeVendor.whatsappNumber.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-stone-200 text-xs font-semibold transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                      <span>WhatsApp Lead</span>
                    </a>
                  )}

                  {activeTab === 'directory' && activeVendor && (
                    <button
                      type="button"
                      onClick={() => handleSaveActiveVendor()}
                      disabled={isSaving || !hasUnsavedChanges}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                        hasUnsavedChanges && !isSaving
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/60 cursor-pointer'
                          : 'bg-stone-800/80 text-stone-500 cursor-not-allowed'
                      }`}
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  )}

                  {/* More Actions Dropdown (⋯) */}
                  <div ref={moreMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                      aria-label="More actions"
                      className="relative p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-200 cursor-pointer transition-colors"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                      {unreadAlertCount > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                          {unreadAlertCount}
                        </span>
                      )}
                    </button>

                    {isMoreMenuOpen && (
                      <div className="absolute right-0 top-full mt-1.5 z-50 w-60 rounded-xl bg-stone-900 border border-white/15 shadow-2xl p-1.5 space-y-1 text-xs">
                        {onOpenBookingAlerts && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              onOpenBookingAlerts();
                            }}
                            className="w-full px-3 py-2 rounded-lg hover:bg-white/5 text-stone-200 flex items-center justify-between cursor-pointer"
                          >
                            <span className="flex items-center gap-2 font-medium">
                              <BellRing className="w-3.5 h-3.5 text-amber-400" />
                              Booking Alerts
                            </span>
                            {unreadAlertCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                                {unreadAlertCount}
                              </span>
                            )}
                          </button>
                        )}

                        <div className="px-2 py-1">
                          <VendorPwaInstaller variant="compact" className="w-full" />
                        </div>

                        {activeVendor && activeVendor.whatsappNumber && (
                          <a
                            href={`https://wa.me/${activeVendor.whatsappNumber.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMoreMenuOpen(false)}
                            className="sm:hidden w-full px-3 py-2 rounded-lg hover:bg-white/5 text-stone-200 flex items-center gap-2 font-medium"
                          >
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                            <span>WhatsApp Lead</span>
                          </a>
                        )}

                        {vendorListings.length >= 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMoreMenuOpen(false);
                              setIsSelectHubOpen(true);
                              if (typeof window !== 'undefined' && window.history?.replaceState) {
                                window.history.replaceState({}, document.title, buildVendorSelectRoute());
                              }
                            }}
                            className="w-full px-3 py-2 rounded-lg hover:bg-white/5 text-stone-200 flex items-center gap-2 font-medium cursor-pointer"
                          >
                            <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
                            <span>All Businesses Hub</span>
                          </button>
                        )}

                        {isUserAdmin && activeVendor && (
                          <>
                            <div className="h-px bg-white/10 my-1" />
                            <button
                              type="button"
                              onClick={() => {
                                setIsMoreMenuOpen(false);
                                handleDeleteListing();
                              }}
                              className="w-full px-3 py-2 rounded-lg hover:bg-rose-500/15 text-rose-300 flex items-center gap-2 font-semibold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Listing</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 hover:text-white cursor-pointer transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Main Scrollable Content Area */}
              <main className="flex-1 min-h-0 p-4 md:p-6 overflow-y-auto overflow-x-hidden space-y-5 pb-24 md:pb-8">
                {/* Personalized Time-Aware Welcome Greeting */}
                {(() => {
                  const greeting = getMytWelcomeGreeting();
                  const ownerLabel =
                    currentUser?.displayName?.trim() ||
                    activeVendor?.businessName?.trim() ||
                    'Partner';
                  const pill = getVerificationPillMeta(activeVendor?.verificationStatus);
                  const completion = computeVendorCompletion(activeVendor, activeRouteSlug);
                  return (
                    <div className="p-4 md:p-5 rounded-2xl bg-stone-900/75 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="text-lg md:text-xl font-heading font-black text-white tracking-tight">
                            {isUserAdmin
                              ? `Welcome back, Admin — viewing ${activeVendor?.businessName || 'Partner'}`
                              : completion.isComplete
                              ? `${greeting.en}, ${ownerLabel}`
                              : `${greeting.en}, ${ownerLabel}`}
                          </h1>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${activeSectorConfig.badgeClasses}`}
                          >
                            {activeSectorConfig.shortLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${pill.classes}`}
                          >
                            {pill.label}
                          </span>
                        </div>
                        <p className="text-xs md:text-sm text-stone-400">
                          {completion.isComplete
                            ? `${greeting.bm} · Welcome back! Manage your listing, booking alerts, and rates in ${activeVendor?.township || 'Cameron Highlands'}.`
                            : `Welcome to CamGo! Complete your listing to start receiving bookings in ${activeVendor?.township || 'Cameron Highlands'}.`}
                        </p>
                      </div>

                      {!completion.isComplete && activeVendor && (
                        <div className="shrink-0 sm:w-52 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-stone-300 font-medium">Setup progress</span>
                            <span className="font-mono font-bold text-emerald-400">
                              {completion.percent}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                              style={{ width: `${completion.percent}%` }}
                            />
                          </div>
                          <p className="text-[10px] text-stone-500 truncate">
                            Missing: {completion.missingFields.slice(0, 2).join(', ')}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()}

          {/* TAB 1: OVERVIEW & QUICK ACTIONS */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Profile Health Bar */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/80 via-stone-900 to-stone-900 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-400 animate-pulse" />
                    Profile Health Score: {activeVendor?.profileHealthScore || 88}% Complete
                  </span>
                  <span className="text-[11px] text-emerald-400 font-mono">
                    High Conversion Rank
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all"
                    style={{ width: `${activeVendor?.profileHealthScore || 88}%` }}
                  />
                </div>
                <p className="text-xs text-stone-300">
                  💡 <strong>Tip:</strong> Keep business contact info, deals, and offerings updated for maximum traveler conversion.
                </p>
              </div>

              {/* Performance Metrics Grid (Live Vendor Data) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Listing Performance Snapshot
                  </h3>
                </div>

                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-1">
                    <span className="text-[11px] text-stone-400 flex items-center justify-between">
                      <span>Published Offerings</span>
                      <Package className="w-4 h-4 text-cyan-400" />
                    </span>
                    <p className="text-2xl font-black text-white font-mono">
                      {activeSectorKey === 'accommodation'
                        ? (activeVendor?.sectorSpecifics?.accommodation?.roomTypes || []).length
                        : activeSectorKey === 'vehicle_rental'
                        ? Math.max(
                            (activeVendor?.sectorSpecifics?.vehicleRental?.fleetUnits || []).length,
                            (activeVendor?.motorbikePackages || []).length
                          )
                        : (activeVendor?.motorbikePackages || []).length}
                    </p>
                    <p className="text-[10px] text-cyan-400">
                      {activeSectorKey === 'accommodation'
                        ? 'Configured room types'
                        : activeSectorKey === 'vehicle_rental'
                        ? 'Active rental & equipment items'
                        : `Live ${activeSector.itemNoun.toLowerCase()} catalog items`}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-1">
                    <span className="text-[11px] text-stone-400 flex items-center justify-between">
                      <span>Active Deals &amp; Vouchers</span>
                      <Ticket className="w-4 h-4 text-emerald-400" />
                    </span>
                    <p className="text-2xl font-black text-white font-mono">{vouchers.length}</p>
                    <p className="text-[10px] text-emerald-400">Live active promotions</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-1">
                    <span className="text-[11px] text-stone-400 flex items-center justify-between">
                      <span>Events &amp; News Published</span>
                      <Calendar className="w-4 h-4 text-amber-400" />
                    </span>
                    <p className="text-2xl font-black text-white font-mono">{events.length}</p>
                    <p className="text-[10px] text-amber-400">Published announcements</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-1">
                    <span className="text-[11px] text-stone-400 flex items-center justify-between">
                      <span>Team &amp; Staff Access</span>
                      <Users className="w-4 h-4 text-purple-400" />
                    </span>
                    <p className="text-2xl font-black text-white font-mono">{staffList.length}</p>
                    <p className="text-[10px] text-purple-400">Active team members</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DIRECTORY LISTING MANAGEMENT (FULL EDITING SUITE) */}
          {activeTab === 'directory' && (
            activeVendor ? (
            <div className="space-y-6">
              <div className="p-4 md:p-6 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-5">
                {/* Config-Driven 4-Tab Form Navigation */}
                <div
                  role="tablist"
                  aria-label="Business profile sections"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/10 pb-3"
                >
                  {(
                    [
                      { id: 'general', label: 'General' },
                      { id: 'contact', label: 'Contact & Hours' },
                      { id: 'media', label: 'Media & Gallery' },
                      { id: 'payments', label: activeSectorConfig.tab4Title || 'Payments & Controls' },
                    ] as const
                  ).map((subTab) => {
                    const isActive = profileSubTab === subTab.id;
                    return (
                      <button
                        key={subTab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setProfileSubTab(subTab.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                          isActive
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-white/[0.03] text-stone-400 hover:text-white hover:bg-white/[0.07]'
                        }`}
                      >
                        {subTab.label}
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: GENERAL */}
                {profileSubTab === 'general' && (
                  <div className="space-y-5">
                    {/* SSM Verification Badge Controller — Super Admin Only */}
                    {isUserAdmin && (
                      <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-white flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            <span>Official Verification Status</span>
                            <span className="text-[10px] text-rose-300 font-mono font-semibold">(Super Admin Only)</span>
                          </label>
                          <span className="text-[10px] font-mono text-stone-400">
                            Current: <strong className="text-emerald-400 uppercase">{activeVendor.verificationStatus}</strong>
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {(['verified', 'pending', 'rejected', 'unverified'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                const updated = {
                                  ...activeVendor,
                                  verificationStatus: st as VendorVerificationStatus,
                                  profileHealthScore: st === 'verified' ? 100 : activeVendor.profileHealthScore,
                                };
                                setActiveVendor(updated);
                              }}
                              className={`py-2 px-3 rounded-xl text-xs font-semibold capitalize transition-colors cursor-pointer text-center ${
                                activeVendor.verificationStatus === st
                                  ? st === 'verified'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'pending'
                                    ? 'bg-amber-600 text-white'
                                    : st === 'rejected'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-stone-700 text-white'
                                  : 'bg-stone-900/90 text-stone-400 border border-white/10 hover:text-white'
                              }`}
                            >
                              {st === 'verified' ? '✓ Verified Partner' : st}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">Business Name</label>
                        <input
                          type="text"
                          value={activeVendor.businessName}
                          onChange={(e) => {
                            const nextBiz = e.target.value;
                            const prevBizTrim = (activeVendor.businessName || '').trim();
                            const prevPropTrim = (activeVendor.propertyName || '').trim();
                            const shouldAutoSync =
                              !isPropertyNameOverridden || !prevPropTrim || prevPropTrim === prevBizTrim;

                            let nextSectorSpecifics = activeVendor.sectorSpecifics;
                            if (shouldAutoSync && activeVendor.sectorSpecifics?.accommodation?.units?.length === 1) {
                              const onlyUnit = activeVendor.sectorSpecifics.accommodation.units[0];
                              const unitPropTrim = (onlyUnit.propertyName || '').trim();
                              if (!unitPropTrim || unitPropTrim === prevBizTrim || unitPropTrim === prevPropTrim) {
                                nextSectorSpecifics = {
                                  ...activeVendor.sectorSpecifics,
                                  accommodation: {
                                    ...activeVendor.sectorSpecifics.accommodation,
                                    units: [{ ...onlyUnit, propertyName: nextBiz }],
                                  },
                                };
                              }
                            }

                            setActiveVendor({
                              ...activeVendor,
                              businessName: nextBiz,
                              ...(shouldAutoSync ? { propertyName: nextBiz } : {}),
                              sectorSpecifics: nextSectorSpecifics,
                            });
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">
                          Property Name <span className="text-[10px] text-stone-400">(Shown on Public Card)</span>
                        </label>
                        <input
                          type="text"
                          value={activeVendor.propertyName ?? activeVendor.businessName ?? ''}
                          onChange={(e) => {
                            const nextProp = e.target.value;
                            const prevPropTrim = (activeVendor.propertyName || activeVendor.businessName || '').trim();
                            const bizTrim = (activeVendor.businessName || '').trim();
                            setIsPropertyNameOverridden(
                              nextProp.trim() !== '' && nextProp.trim() !== bizTrim
                            );

                            let nextSectorSpecifics = activeVendor.sectorSpecifics;
                            if (activeVendor.sectorSpecifics?.accommodation?.units?.length === 1) {
                              const onlyUnit = activeVendor.sectorSpecifics.accommodation.units[0];
                              const nextUnitLabel =
                                onlyUnit.unitLabel &&
                                onlyUnit.unitLabel.trim().toLowerCase() === prevPropTrim.toLowerCase()
                                  ? nextProp
                                  : onlyUnit.unitLabel;
                              nextSectorSpecifics = {
                                ...activeVendor.sectorSpecifics,
                                accommodation: {
                                  ...activeVendor.sectorSpecifics.accommodation,
                                  units: [
                                    {
                                      ...onlyUnit,
                                      propertyName: nextProp,
                                      unitLabel: nextUnitLabel,
                                    },
                                  ],
                                },
                              };
                            }

                            setActiveVendor({
                              ...activeVendor,
                              propertyName: nextProp,
                              sectorSpecifics: nextSectorSpecifics,
                            });
                          }}
                          placeholder="e.g. Park View Apartment"
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">SSM Registration No.</label>
                        <input
                          type="text"
                          value={activeVendor.ssmNumber || ''}
                          onChange={(e) => setActiveVendor({ ...activeVendor, ssmNumber: e.target.value })}
                          placeholder="e.g. 202101034455-A"
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">Township Location</label>
                        <select
                          value={activeVendor.township}
                          onChange={(e) => setActiveVendor({ ...activeVendor, township: e.target.value as Township })}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        >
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

                      <div className="sm:col-span-2" onClick={(e) => e.stopPropagation()}>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">
                          Business Sector &amp; Category
                        </label>
                        <select
                          value={normalizeHomestayTaxonomySubCategory(activeVendor.subCategory || 'fb_restaurants_cafes')}
                          onClick={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            e.stopPropagation();
                            const selectedSub = e.target.value;
                            const mainCat = mapSubCategoryToMainCategory(selectedSub);
                            applySelectedVendorState({
                              ...activeVendor,
                              category: mainCat,
                              subCategory: selectedSub as any,
                            });
                          }}
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500 font-medium cursor-pointer"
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

                      <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-xl bg-white/[0.03] flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${activeSectorConfig.badgeClasses}`}>
                            {activeSectorConfig.label}
                          </span>
                          <span className="text-[11px] text-stone-400">
                            {activeCategoryConfig?.label || activeSector.shortName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => triggerSectorModalForVendor(activeSector.id)}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-stone-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-300" />
                          <span>
                            Preview{' '}
                            {activeVendor.subCategory === 'rental_motorcycle_scooter' || isMotorbikeVendor
                              ? 'Motorbikes & Scooter'
                              : activeSector.shortName}{' '}
                            Modal
                          </span>
                        </button>
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">Business Description</label>
                        <textarea
                          rows={4}
                          value={activeVendor.description}
                          onChange={(e) => setActiveVendor({ ...activeVendor, description: e.target.value })}
                          placeholder="Tell travellers what makes your place, food, or service special in Cameron Highlands..."
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: CONTACT & HOURS */}
                {profileSubTab === 'contact' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
                    <div>
                      <label className="block text-xs font-medium text-stone-300 mb-1.5">Phone Contact</label>
                      <input
                        type="text"
                        value={activeVendor.contactPhone}
                        onChange={(e) => setActiveVendor({ ...activeVendor, contactPhone: e.target.value })}
                        placeholder="e.g. +60 12-345 6789"
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-300 mb-1.5">Direct WhatsApp Number</label>
                      <input
                        type="text"
                        value={activeVendor.whatsappNumber}
                        onChange={(e) => setActiveVendor({ ...activeVendor, whatsappNumber: e.target.value })}
                        placeholder="e.g. 60123456789"
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-stone-300 mb-1.5">Operating Hours</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={activeVendor.operatingHours?.from || '08:30'}
                          onChange={(e) =>
                            setActiveVendor({
                              ...activeVendor,
                              operatingHours: { ...activeVendor.operatingHours, from: e.target.value },
                            })
                          }
                          className="w-1/2 px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                        <span className="text-xs text-stone-500">to</span>
                        <input
                          type="time"
                          value={activeVendor.operatingHours?.to || '18:00'}
                          onChange={(e) =>
                            setActiveVendor({
                              ...activeVendor,
                              operatingHours: { ...activeVendor.operatingHours, to: e.target.value },
                            })
                          }
                          className="w-1/2 px-2.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-medium text-stone-300 mb-1.5">Full Street Address</label>
                      <input
                        type="text"
                        value={activeVendor.address}
                        onChange={(e) => setActiveVendor({ ...activeVendor, address: e.target.value })}
                        placeholder="No. 12, Jalan Besar, 39000 Tanah Rata, Pahang"
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className="block text-xs font-medium text-stone-300 mb-1.5">WhatsApp Lead Auto-Message</label>
                      <input
                        type="text"
                        value={activeVendor.whatsappTemplateMessage || ''}
                        onChange={(e) => setActiveVendor({ ...activeVendor, whatsappTemplateMessage: e.target.value })}
                        placeholder="Hello! I found your listing on CamGo. Inquiring about..."
                        className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-500"
                      />
                      <p className="text-[11px] text-stone-500 mt-1">
                        Pre-filled message opened when guests tap your WhatsApp button on CamGo.
                      </p>
                    </div>
                  </div>
                )}

                {/* TAB 3: MEDIA & GALLERY */}
                {profileSubTab === 'media' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">Business Logo URL</label>
                        <input
                          type="text"
                          value={activeVendor.logoUrl || ''}
                          onChange={(e) => setActiveVendor({ ...activeVendor, logoUrl: e.target.value })}
                          placeholder="https://example.com/logo.png"
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">Cover Image URL</label>
                        <input
                          type="text"
                          value={activeVendor.coverImage}
                          onChange={(e) => setActiveVendor({ ...activeVendor, coverImage: e.target.value })}
                          placeholder="https://example.com/cover.jpg"
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-300 mb-1.5">
                          {activeSectorConfig.defaultMenuLabel || 'Menu PDF / Rate Catalog URL'}
                        </label>
                        <input
                          type="text"
                          value={activeVendor.menuPdfOrUrl || ''}
                          onChange={(e) => setActiveVendor({ ...activeVendor, menuPdfOrUrl: e.target.value })}
                          placeholder="https://mysite.com/menu.pdf"
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Cover Image & Gallery Preview with URL Link & Local Storage Upload */}
                    <div className="space-y-3 pt-4 border-t border-white/10">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-white">
                            Photo Gallery
                          </label>
                          <p className="text-[11px] text-stone-400 mt-0.5">
                            Add photos via image URL links or upload from your device (up to 15 photos). Tap any photo to set cover or remove.
                          </p>
                        </div>
                        <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Photos</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            onChange={handleLocalImageUpload}
                          />
                        </label>
                      </div>

                      {/* Add Image by URL Link */}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <Link2 className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="url"
                            value={galleryUrlInput}
                            onChange={(e) => {
                              setGalleryUrlInput(e.target.value);
                              if (galleryUrlFeedback) setGalleryUrlFeedback(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleAddGalleryImageUrls();
                              }
                            }}
                            placeholder="https://example.com/photo.jpg (one or comma-separated URLs)"
                            className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-white font-mono placeholder-stone-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAddGalleryImageUrls()}
                          className="px-3.5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Photo URL</span>
                        </button>
                      </div>

                      {galleryUrlFeedback && (
                        <p
                          className={`text-[11px] font-medium ${
                            galleryUrlFeedback.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {galleryUrlFeedback.text}
                        </p>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                        {activeVendor.galleryImages.filter((img) => Boolean(safeSrc(img))).length === 0 ? (
                          <div className="col-span-full p-6 rounded-xl bg-white/[0.02] border border-dashed border-white/10 text-center text-xs text-stone-400">
                            No photos added yet. Paste an image URL link above or click &quot;Upload Photos&quot; (up to 15 photos supported).
                          </div>
                        ) : (
                          activeVendor.galleryImages
                            .filter((img) => Boolean(safeSrc(img)))
                            .map((img, idx) => {
                              const externalHref = safeExternalUrl(img);
                              const isCover = img === activeVendor.coverImage || idx === 0;
                              return (
                                <div
                                  key={`${img.slice(0, 48)}-${idx}`}
                                  className="relative group rounded-xl overflow-hidden border border-white/10 aspect-video bg-stone-900"
                                >
                                  <img src={safeSrc(img)} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-white">
                                    {isCover ? 'Cover' : `Photo ${idx + 1}`}
                                  </span>
                                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                    {!isCover && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const reordered = [
                                            img,
                                            ...activeVendor.galleryImages.filter((i) => i !== img),
                                          ];
                                          const updated = {
                                            ...activeVendor,
                                            coverImage: img,
                                            galleryImages: reordered,
                                            updatedAt: new Date().toISOString(),
                                          };
                                          setActiveVendor(updated);
                                          void firebaseService.saveVendorListing(updated);
                                          setSaveNotification('Updated cover photo!');
                                          setTimeout(() => setSaveNotification(null), 2500);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-emerald-600/95 hover:bg-emerald-500 text-white text-[9px] font-bold cursor-pointer"
                                        title="Set as Cover Photo"
                                      >
                                        Set Cover
                                      </button>
                                    )}
                                    {externalHref && (
                                      <a
                                        href={externalHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1 rounded-full bg-stone-900/90 hover:bg-stone-800 text-sky-300"
                                        title="Open Image URL"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updatedGallery = activeVendor.galleryImages.filter((i) => i !== img);
                                        const nextCover =
                                          activeVendor.coverImage === img
                                            ? updatedGallery[0] || ''
                                            : activeVendor.coverImage;
                                        const updated = {
                                          ...activeVendor,
                                          coverImage: nextCover,
                                          galleryImages: updatedGallery,
                                          updatedAt: new Date().toISOString(),
                                        };
                                        setActiveVendor(updated);
                                        void firebaseService.saveVendorListing(updated);
                                      }}
                                      className="p-1 rounded-full bg-rose-600/90 hover:bg-rose-600 text-white cursor-pointer"
                                      title="Remove Photo"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: PAYMENTS & SECTOR CONTROLS */}
                {profileSubTab === 'payments' && (
                  <div className="space-y-5">
                    {/* Sector Context Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-bold text-white">{activeSectorConfig.tab4Title}</h4>
                        <p className="text-xs text-stone-400 mt-0.5">{activeSectorConfig.tab4Subtitle}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${activeSectorConfig.badgeClasses}`}>
                        {activeSectorConfig.shortLabel}
                      </span>
                    </div>

                    {/* Taxi & Transfers Live On-Duty Toggle */}
                    {activeSectorConfig.showTaxiDutyControls && (
                      <div className="p-4 rounded-xl bg-white/[0.03] flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-white">Driver Live Availability</p>
                          <p className="text-[11px] text-stone-400">
                            Toggle whether passengers can call or WhatsApp you for immediate highland transfers.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 bg-stone-900/90 p-1 rounded-xl border border-white/10">
                          <button
                            type="button"
                            onClick={() => void handleToggleRealTimeStatus('open')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              realTimeStatus === 'open'
                                ? 'bg-emerald-600 text-white'
                                : 'text-stone-400 hover:text-white'
                            }`}
                          >
                            On-Duty
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleRealTimeStatus('busy')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              realTimeStatus === 'busy'
                                ? 'bg-amber-600 text-white'
                                : 'text-stone-400 hover:text-white'
                            }`}
                          >
                            On Trip
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleRealTimeStatus('closed_roadworks')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              realTimeStatus === 'closed_roadworks'
                                ? 'bg-stone-700 text-white'
                                : 'text-stone-400 hover:text-white'
                            }`}
                          >
                            Off-Duty
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Deliveries Live Status Summary */}
                    {activeSectorConfig.showDeliveryControls && (
                      <div className="p-4 rounded-xl bg-white/[0.03] flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-white">Dispatch &amp; Slot Status</p>
                          <p className="text-[11px] text-stone-400">
                            Pause same-day orders when slots are full or keep open for instant WhatsApp bookings.
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 bg-stone-900/90 p-1 rounded-xl border border-white/10">
                          <button
                            type="button"
                            onClick={() => void handleToggleRealTimeStatus('open')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              realTimeStatus === 'open'
                                ? 'bg-emerald-600 text-white'
                                : 'text-stone-400 hover:text-white'
                            }`}
                          >
                            Accepting Orders
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleRealTimeStatus('sold_out')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                              realTimeStatus === 'sold_out'
                                ? 'bg-rose-600 text-white'
                                : 'text-stone-400 hover:text-white'
                            }`}
                          >
                            Slots Full
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Select Payment Gateway for RM30 Deposit — QR Code Image Upload */}
                    {activeSectorConfig.showPaymentQr && (
                      <div className="space-y-3 pt-4 border-t border-white/10">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div>
                            <label className="text-xs font-bold text-white flex items-center gap-2">
                              <QrCode className="w-4 h-4 text-emerald-400" />
                              <span>DuitNow / Deposit QR Code</span>
                            </label>
                            <p className="text-[11px] text-stone-400 mt-0.5">
                              Upload your DuitNow / Bank QR Code for <strong className="text-stone-200">{activeVendor.businessName}</strong>. Automatically compressed (&le;400px, &lt;150KB) for guest checkout.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
                              {isUploadingPaymentQr ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Upload className="w-3.5 h-3.5" />
                              )}
                              <span>{activeVendor.paymentQrUrl ? 'Replace QR' : 'Upload QR'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                disabled={isUploadingPaymentQr}
                                className="hidden"
                                onChange={handleUploadVendorPaymentQr}
                              />
                            </label>
                            {activeVendor.paymentQrUrl && (
                              <button
                                type="button"
                                disabled={isUploadingPaymentQr}
                                onClick={handleRemoveVendorPaymentQr}
                                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-rose-950/70 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {safeSrc(activeVendor.paymentQrUrl) ? (
                          <div className="p-3.5 rounded-xl bg-white/[0.03] flex flex-wrap items-center gap-4">
                            <div className="p-2 bg-white rounded-xl shrink-0">
                              <img
                                src={safeSrc(activeVendor.paymentQrUrl)}
                                alt={`${activeVendor.businessName} RM30 Deposit QR`}
                                className="w-28 h-28 object-contain"
                              />
                            </div>
                            <div className="space-y-1 text-xs min-w-0 flex-1">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                Active for RM30 Deposit Checkout
                              </span>
                              <p className="text-stone-300 font-medium">
                                Guests booking <strong className="text-white">{activeVendor.businessName}</strong> can scan or save this QR to pay the RM30.00 deposit and upload their receipt.
                              </p>
                              {activeVendor.paymentQrUpdatedAt && (
                                <p className="text-[10px] text-stone-500 font-mono">
                                  Updated: {new Date(activeVendor.paymentQrUpdatedAt).toLocaleString()}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="p-4 rounded-xl bg-white/[0.02] border border-dashed border-white/10 text-[11px] text-stone-400">
                            No custom QR Code uploaded for this listing yet. Platform default QR (if set by Admin) or FPX/Card options will be shown.
                          </div>
                        )}

                        {paymentQrFeedback && (
                          <p className="text-[11px] text-emerald-300 font-semibold">{paymentQrFeedback}</p>
                        )}
                      </div>
                    )}

                    {/* Verified Dietary & Halal Certifications (Food Services & Bakeries) */}
                    {(activeSectorConfig.showHalalControls || isFnBVendor) && (
                      <div className="space-y-3 pt-4 border-t border-white/10">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <label className="block text-xs font-bold text-white flex items-center gap-2">
                              <Award className="w-4 h-4 text-emerald-400" />
                              <span>Verified Dietary &amp; Halal Certifications</span>
                            </label>
                            <p className="text-[11px] text-stone-400 mt-0.5">
                              Highlight official Halal, Muslim-Owned, or Vegetarian certifications for your business.
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const newEnabled = !enabledFlags.dietaryTagsEnabled;
                              const updatedFlags = { ...enabledFlags, dietaryTagsEnabled: newEnabled };
                              setEnabledFlags(updatedFlags);
                              if (activeVendor) {
                                setActiveVendor({
                                  ...activeVendor,
                                  dietaryTagsEnabled: newEnabled,
                                  enabledFlags: updatedFlags,
                                  dietaryTags: activeVendor.dietaryTags || [],
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                              enabledFlags.dietaryTagsEnabled
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white/[0.06] text-stone-300 hover:bg-white/[0.12]'
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${enabledFlags.dietaryTagsEnabled ? 'bg-white' : 'bg-stone-500'}`} />
                            <span>{enabledFlags.dietaryTagsEnabled ? 'Active' : 'Enable Certifications'}</span>
                          </button>
                        </div>

                        <div
                          className={`p-3.5 rounded-xl transition-all ${
                            enabledFlags.dietaryTagsEnabled
                              ? 'bg-white/[0.03] opacity-100'
                              : 'opacity-40 grayscale pointer-events-none bg-white/[0.02]'
                          }`}
                        >
                          {!enabledFlags.dietaryTagsEnabled && (
                            <p className="text-[11px] text-amber-300 font-mono mb-2">
                              ⓘ Click &quot;Enable Certifications&quot; above to activate dietary badges.
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {[
                              { id: 'halal_certified', label: '100% Halal Certified' },
                              { id: 'muslim_owned', label: 'Muslim-Owned' },
                              { id: 'pork_free', label: 'Pork-Free / Alcohol-Free' },
                              { id: 'vegetarian_friendly', label: 'Vegetarian-Friendly' },
                            ].map((tag) => {
                              const isSelected = (activeVendor.dietaryTags || []).includes(tag.id as DietaryTag);
                              return (
                                <button
                                  key={tag.id}
                                  type="button"
                                  disabled={!enabledFlags.dietaryTagsEnabled}
                                  onClick={() => {
                                    const currentTags = activeVendor.dietaryTags || [];
                                    const newTags = isSelected
                                      ? currentTags.filter((t) => t !== tag.id)
                                      : [...currentTags, tag.id as DietaryTag];
                                    setActiveVendor({ ...activeVendor, dietaryTags: newTags });
                                  }}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-stone-900 text-stone-400 border border-white/10 hover:text-white'
                                  }`}
                                >
                                  {isSelected ? '✓ ' : '+ '}{tag.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Dynamic Business Nature Context-Aware Toggles & Fields */}
                    <DynamicBusinessNatureFields
                      vendor={activeVendor}
                      onChange={(updated) => setActiveVendor(updated)}
                      onSave={(updated) => handleSaveActiveVendor(updated)}
                      isSaving={isSaving}
                    />

                    {activeSectorKey === 'accommodation' && (
                      <UnitRevenueChart
                        vendor={activeVendor}
                        accommodationBookings={accommodationBookings}
                        motorbikeBookings={motorbikeBookings}
                        onSelectUnit={(unitId) =>
                          setActiveVendor({
                            ...activeVendor,
                            sectorSpecifics: {
                              ...activeVendor.sectorSpecifics,
                              accommodation: {
                                ...activeVendor.sectorSpecifics?.accommodation,
                                selectedUnitId: unitId,
                              },
                            },
                          })
                        }
                      />
                    )}
                  </div>
                )}
              </div>

              {/* COMPREHENSIVE BUSINESS SECTOR CATALOG & RESERVATION MANAGEMENT */}
              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      <SectorIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-white">{activeSector.moduleTitle}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${activeSector.badgeColor}`}>
                          {activeSector.shortName}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-400">
                        {activeSector.moduleSubtitle} for {activeVendor.businessName}.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setEditingBike(null);
                      setBikeName('');
                      setBikeCc(activeCategoryConfig?.defaultSpecPlaceholder?.split('/')[0]?.trim() || 'Standard');
                      setBikePrice(isAccommodationVendor ? '' : '80');
                      setBikeImage(activeCategoryConfig?.defaultImage || '');
                      setBikeHelmets('2');
                      setBikePkgDetails(activeCategoryConfig?.defaultFeaturesPlaceholder || '');
                      setBikeAddonDetails(activeCategoryConfig?.defaultAddonPlaceholder || '');
                      setShowBikeForm(true);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{activeSector.addItemLabel}</span>
                  </button>
                </div>

                {/* Dynamic Form to Add / Edit Offerings Item */}
                {showBikeForm && (
                  <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/40 space-y-4 shadow-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-emerald-400 flex items-center gap-2">
                        <SectorIcon className="w-4 h-4" />
                        {editingBike
                          ? `Edit ${activeSector.itemNoun} Details`
                          : `Add New ${activeSector.itemNoun} (${activeCategoryConfig?.label || activeSector.name})`}
                      </span>
                      <button
                        onClick={() => setShowBikeForm(false)}
                        className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          {activeSector.itemNoun} Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={bikeName}
                          onChange={(e) => setBikeName(e.target.value)}
                          placeholder={activeCategoryConfig?.sampleItemName || `e.g. Premium ${activeSector.itemNoun}`}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          {activeCategoryConfig?.specLabel || 'Specification / Capacity'} *
                        </label>
                        <input
                          type="text"
                          required
                          value={bikeCc}
                          onChange={(e) => setBikeCc(e.target.value)}
                          placeholder={activeCategoryConfig?.defaultSpecPlaceholder || 'e.g. Standard Spec'}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          {activeCategoryConfig?.rateLabel || 'Price (RM)'} *
                        </label>
                        <input
                          type="number"
                          required
                          value={bikePrice}
                          onChange={(e) => setBikePrice(e.target.value)}
                          placeholder="80"
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          {activeCategoryConfig?.featuresLabel || 'Features, Inclusions & Specifications'}
                        </label>
                        <input
                          type="text"
                          value={bikePkgDetails}
                          onChange={(e) => setBikePkgDetails(e.target.value)}
                          placeholder={activeCategoryConfig?.defaultFeaturesPlaceholder || 'e.g. Inclusions & highlights'}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          Add-on Options / Extras / Customizations
                        </label>
                        <input
                          type="text"
                          value={bikeAddonDetails}
                          onChange={(e) => setBikeAddonDetails(e.target.value)}
                          placeholder={activeCategoryConfig?.defaultAddonPlaceholder || 'e.g. Optional upgrades & extras'}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">Photo / Showcase Image URL</label>
                        <input
                          type="text"
                          value={bikeImage}
                          onChange={(e) => setBikeImage(e.target.value)}
                          placeholder={activeCategoryConfig?.defaultImage || 'https://...'}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-stone-300 mb-1">
                          Units / Inclusions (e.g. Pax / Sets / Capacity)
                        </label>
                        <select
                          value={bikeHelmets}
                          onChange={(e) => setBikeHelmets(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                        >
                          <option value="1">1 Unit / 1 Pax / Solo</option>
                          <option value="2">2 Units / 2 Pax / Duo</option>
                          <option value="3">3 Units / Family Set</option>
                          <option value="4">4+ Units / Group Package</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex gap-2 justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => setShowBikeForm(false)}
                        className="px-4 py-2 rounded-xl bg-stone-800 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveBikePackage}
                        className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer transition-colors"
                      >
                        {editingBike ? `Update ${activeSector.itemNoun}` : `Save to ${activeSector.shortName}`}
                      </button>
                    </div>
                  </div>
                )}

                {/* Active Items List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                      <SectorIcon className="w-3.5 h-3.5" />
                      <span>
                        Active {activeSector.itemNoun} Catalog ({(activeVendor.motorbikePackages || []).length})
                      </span>
                    </h4>
                    <span className="text-[10px] text-stone-400">
                      Unit: {activeCategoryConfig?.unitLabel || 'Per Unit'}
                    </span>
                  </div>

                  {(!activeVendor.motorbikePackages || activeVendor.motorbikePackages.length === 0) ? (
                    <div className="p-6 rounded-2xl bg-stone-900 border border-dashed border-stone-800 text-stone-400 text-xs text-center space-y-2">
                      <p>No {activeSector.itemNoun.toLowerCase()} items added yet for this business.</p>
                      <button
                        onClick={() => {
                          setEditingBike(null);
                          setBikeName(activeCategoryConfig?.sampleItemName || '');
                          setBikeCc(activeCategoryConfig?.defaultSpecPlaceholder?.split('/')[0]?.trim() || 'Standard');
                          setBikePrice(isAccommodationVendor ? '' : '80');
                          setBikeImage(activeCategoryConfig?.defaultImage || '');
                          setBikeHelmets('2');
                          setBikePkgDetails(activeCategoryConfig?.defaultFeaturesPlaceholder || '');
                          setBikeAddonDetails(activeCategoryConfig?.defaultAddonPlaceholder || '');
                          setShowBikeForm(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold hover:bg-emerald-600/50 cursor-pointer"
                      >
                        + Pre-fill {activeSector.addItemLabel}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {activeVendor.motorbikePackages.map((pkg, pkgIdx) => {
                        const matchedUnit = (activeVendor.sectorSpecifics?.accommodation?.units || []).find(
                          (u) => u.id === pkg.id || u.unitLabel === pkg.name
                        );
                        const unitCodeLabel = matchedUnit?.unitCode || `CH-${pkgIdx + 1}`;
                        return (
                        <div key={pkg.id} className="p-3.5 rounded-xl bg-stone-900 border border-white/10 flex flex-col justify-between space-y-2">
                          <div className="flex items-start gap-3">
                            <img
                              src={safeSrc(pkg.imageUrl, activeCategoryConfig?.defaultImage || DEFAULT_PLACE_IMAGE)}
                              alt={pkg.name}
                              className="w-14 h-14 rounded-xl object-cover shrink-0 border border-stone-800"
                            />
                            <div className="min-w-0 flex-1">
                              {isAccommodationVendor && (
                                <div className="text-[10px] font-mono font-bold text-teal-300 truncate">
                                  Unit {unitCodeLabel} — {activeVendor.businessName}
                                </div>
                              )}
                              <div className="text-xs font-bold text-white truncate">{pkg.name}</div>
                              <div className="text-[11px] text-emerald-400 font-mono font-bold mt-0.5">
                                RM {pkg.dailyRateRm} <span className="text-[9px] text-stone-400 font-sans font-normal">/ {activeCategoryConfig?.unitLabel || 'unit'}</span>
                              </div>
                              <div className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-mono bg-stone-800 text-stone-300 border border-stone-700">
                                {pkg.cc}
                              </div>
                              {pkg.packageDetails && (
                                <div className="text-[10px] text-stone-400 line-clamp-1 mt-1">
                                  {pkg.packageDetails}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex justify-end gap-2 border-t border-white/5 pt-2">
                            <button
                              onClick={() => {
                                if (isAccommodationVendor && matchedUnit) {
                                  setActiveVendor({
                                    ...activeVendor,
                                    sectorSpecifics: {
                                      ...activeVendor.sectorSpecifics,
                                      accommodation: {
                                        ...activeVendor.sectorSpecifics?.accommodation,
                                        selectedUnitId: matchedUnit.id,
                                      },
                                    },
                                  });
                                }
                                setEditingBike(pkg.id);
                                setBikeName(pkg.name);
                                setBikeCc(pkg.cc);
                                setBikePrice(String(pkg.dailyRateRm));
                                setBikeImage(pkg.imageUrl);
                                setBikeHelmets(String(pkg.helmetsIncluded));
                                setBikePkgDetails(pkg.packageDetails || '');
                                setBikeAddonDetails(pkg.addonDetails || '');
                                setShowBikeForm(true);
                              }}
                              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-bold cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              onClick={async () => {
                                const updatedPackages = (activeVendor.motorbikePackages || []).filter((p) => p.id !== pkg.id);
                                const nextSpecifics = isAccommodationVendor && activeVendor.sectorSpecifics?.accommodation?.units
                                  ? {
                                      ...activeVendor.sectorSpecifics,
                                      accommodation: {
                                        ...activeVendor.sectorSpecifics.accommodation,
                                        units: activeVendor.sectorSpecifics.accommodation.units.filter(
                                          (u) => u.id !== pkg.id && u.unitLabel !== pkg.name
                                        ),
                                      },
                                    }
                                  : activeVendor.sectorSpecifics;
                                const updatedVendor = { ...activeVendor, motorbikePackages: updatedPackages, sectorSpecifics: nextSpecifics };
                                setActiveVendor(updatedVendor);
                                await firebaseService.saveVendorListing(updatedVendor);
                                setSaveNotification(`Removed ${pkg.name}!`);
                                setTimeout(() => setSaveNotification(null), 3000);
                              }}
                              className="px-2.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Reservations & Order Inquiries Table */}
                <div className="space-y-3 pt-3 border-t border-stone-800">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold text-teal-400 uppercase tracking-wider flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-teal-400" />
                      <span>Incoming Orders &amp; Reservations for {activeVendor.businessName}</span>
                    </h4>
                    <button
                      onClick={() => setMotorbikeBookings(firebaseService.getMotorbikeBookings())}
                      className="text-[10px] font-bold text-stone-400 hover:text-white cursor-pointer"
                    >
                      Refresh
                    </button>
                  </div>

                  {motorbikeBookings.filter((bk) => bk.partnerId === activeVendor.id || bk.partnerName.toLowerCase().includes(activeVendor.businessName.toLowerCase())).length === 0 ? (
                    <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 text-stone-500 text-xs text-center">
                      No active bookings or orders recorded for this business listing yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-stone-300 border-collapse">
                        <thead>
                          <tr className="border-b border-stone-800 text-stone-400 text-[10px] font-mono">
                            <th className="py-2 px-3">Customer</th>
                            <th className="py-2 px-3">{activeSector.itemNoun}</th>
                            <th className="py-2 px-3">Location</th>
                            <th className="py-2 px-3">Dates / Timeline</th>
                            <th className="py-2 px-3">Total</th>
                            <th className="py-2 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-800/60">
                          {motorbikeBookings
                            .filter((bk) => bk.partnerId === activeVendor.id || bk.partnerName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
                            .map((bk) => (
                              <tr key={bk.id}>
                                <td className="py-2 px-3">
                                  <div className="font-bold text-white">{bk.renterName}</div>
                                  <div className="text-[10px] text-stone-400">{bk.renterPhone}</div>
                                </td>
                                <td className="py-2 px-3 font-semibold text-emerald-300">{bk.packageName}</td>
                                <td className="py-2 px-3 font-mono">{bk.pickupTownship}</td>
                                <td className="py-2 px-3 text-[10px]">{bk.startDate} to {bk.endDate}</td>
                                <td className="py-2 px-3 font-mono font-bold text-emerald-400">RM {bk.totalRm}</td>
                                <td className="py-2 px-3 text-right space-x-1">
                                  <a
                                    href={`https://wa.me/${bk.renterPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                                      `Salam ${bk.renterName}! This is ${bk.partnerName}. Your booking #${bk.id} for ${bk.packageName} is CONFIRMED!`
                                    )}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] inline-flex items-center gap-1 shadow"
                                  >
                                    <MessageSquare className="w-3 h-3" />
                                    <span>Confirm</span>
                                  </a>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-5 bg-stone-900/40 rounded-3xl border border-stone-800">
                <div className="w-20 h-20 rounded-full bg-stone-800 flex items-center justify-center text-stone-600">
                  <Store className="w-10 h-10" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-black text-white font-heading">No Business Selected</h3>
                  <p className="text-stone-400 max-w-sm mx-auto text-sm">
                    {isUserAdmin 
                      ? "As an administrator, you can manage all listings. Please select a business from the sidebar to view its directory profile."
                      : "You don't have any businesses associated with your account yet. Create your first listing to get started."}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => setShowAddListingModal(true)}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-950 flex items-center gap-2 transition-all active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create New Listing</span>
                  </button>
                  {isUserAdmin && onOpenAdmin && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenAdmin();
                      }}
                      className="px-6 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs border border-stone-700 flex items-center gap-2 transition-all"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Admin Control Room</span>
                    </button>
                  )}
                </div>
              </div>
            )
          )}

          {/* TAB 3: PROMOTIONS & MARKETING SUITE */}
          {activeTab === 'promotions' && (
            <div className="space-y-6">
              {/* Voucher Management */}
              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-emerald-400" />
                    Deal &amp; Digital Coupon Creator
                  </h3>
                  <button
                    onClick={() => setShowVoucherModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create New Voucher</span>
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {vouchers.map((v) => (
                    <div key={v.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-2 relative">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          {v.code}
                        </span>
                        <span className="text-[10px] text-stone-400">Claimed {v.claimedCount} times</span>
                      </div>
                      <h4 className="font-bold text-xs text-white">{v.title}</h4>
                      <p className="text-[11px] text-stone-400">{v.description}</p>
                      <div className="flex items-center justify-between text-[11px] text-stone-400 pt-2 border-t border-stone-800">
                        <span>Expires {v.validUntil}</span>
                        <button
                          onClick={async () => {
                            const updated = await firebaseService.deleteVendorVoucher(v.id);
                            setVouchers(updated.filter((item) => item.vendorId === activeVendor?.id));
                          }}
                          className="text-rose-400 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                  {vouchers.length === 0 && (
                    <div className="col-span-2 p-6 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                      No active vouchers for this listing yet. Create one to drive off-peak foot traffic!
                    </div>
                  )}
                </div>
              </div>

              {/* Highland Events Publisher */}
              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    Highland Festival &amp; Workshop Publisher
                  </h3>
                  <button
                    onClick={() => setShowEventModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Publish Event</span>
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {events.map((e) => (
                    <div key={e.id} className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-2">
                      <div className="flex items-center justify-between text-xs text-emerald-400 font-mono">
                        <span>{e.date} ({e.time})</span>
                        <span>RM {e.ticketPriceRm || 0}</span>
                      </div>
                      <h4 className="font-bold text-xs text-white">{e.title}</h4>
                      <p className="text-[11px] text-stone-400">{e.description}</p>
                    </div>
                  ))}
                  {events.length === 0 && (
                    <div className="col-span-2 p-6 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                      No upcoming events published yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CUSTOMER ANALYTICS & INSIGHTS */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {activeVendor && (
                <UnitRevenueChart
                  vendor={activeVendor}
                  accommodationBookings={accommodationBookings}
                  motorbikeBookings={motorbikeBookings}
                  onSelectUnit={(unitId) =>
                    setActiveVendor({
                      ...activeVendor,
                      sectorSpecifics: {
                        ...activeVendor.sectorSpecifics,
                        accommodation: {
                          ...activeVendor.sectorSpecifics?.accommodation,
                          selectedUnitId: unitId,
                        },
                      },
                    })
                  }
                />
              )}

              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  Tourist Traffic Breakdown &amp; Peak Hours
                </h3>

                <div className="grid sm:grid-cols-2 gap-4">
                  {/* Traffic Sources */}
                  <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3">
                    <span className="text-xs font-bold text-stone-300 block">Traffic Source Channels</span>
                    <div className="space-y-2 text-xs">
                      <div>
                        <div className="flex justify-between text-stone-300 mb-1">
                          <span>Interactive Map Search</span>
                          <span className="font-mono">{analytics.trafficSources.mapSearch}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-stone-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${analytics.trafficSources.mapSearch}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-stone-300 mb-1">
                          <span>Township Directory</span>
                          <span className="font-mono">{analytics.trafficSources.directory}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-stone-800 rounded-full overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${analytics.trafficSources.directory}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-stone-300 mb-1">
                          <span>Microclimate Alerts</span>
                          <span className="font-mono">{analytics.trafficSources.microclimate}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-stone-800 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${analytics.trafficSources.microclimate}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Demographic Preferences */}
                  <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3">
                    <span className="text-xs font-bold text-stone-300 block">Visitor Language Preferences</span>
                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between text-xs text-stone-300 mb-1">
                          <span>Bahasa Malaysia (BM)</span>
                          <span className="font-mono font-bold text-emerald-400">{analytics.demographics.bmPercent}%</span>
                        </div>
                        <div className="w-full h-2 bg-stone-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${analytics.demographics.bmPercent}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-stone-300 mb-1">
                          <span>English (EN)</span>
                          <span className="font-mono font-bold text-teal-400">{analytics.demographics.enPercent}%</span>
                        </div>
                        <div className="w-full h-2 bg-stone-800 rounded-full overflow-hidden">
                          <div className="h-full bg-teal-500 rounded-full" style={{ width: `${analytics.demographics.enPercent}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Peak Visitor Hours Bar Chart */}
                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3">
                  <span className="text-xs font-bold text-stone-300 block">Peak Visitor Viewing Hours</span>
                  <div className="flex items-end gap-2 h-32 pt-4">
                    {analytics.peakVisitorHours.map((ph, i) => (
                      <div key={i} className="flex-1 flex flex-col items-center gap-1 group">
                        <div className="w-full bg-stone-800 rounded-t h-full flex items-end">
                          <div
                            className="w-full bg-emerald-500 group-hover:bg-emerald-400 transition-all rounded-t"
                            style={{ height: `${(ph.count / 300) * 100}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-stone-400">{ph.hour}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: TEAM ACCESS & BILLING */}
          {activeTab === 'billing' && (
            <div className="space-y-6">
              {/* Team Members */}
              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    Team &amp; Staff Access Permissions
                  </h3>
                  <button
                    onClick={() => setShowStaffModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Invite Staff Member</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {staffList.map((st) => (
                    <div key={st.id} className="p-3 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-white block">{st.name}</span>
                        <span className="text-[10px] text-stone-400">{st.email}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          {st.role}
                        </span>
                        <button
                          onClick={async () => {
                            if (activeVendor) {
                              const updated = await firebaseService.deleteVendorStaff(st.id, activeVendor.id);
                              setStaffList(updated);
                            }
                          }}
                          className="text-rose-400 hover:underline text-[11px] cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    </div>
                  ))}
                  {staffList.length === 0 && (
                    <div className="p-6 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                      No additional staff invited yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Invoices & Subscription Management */}
              <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-emerald-400" />
                    Invoices &amp; Tax Receipts
                  </h3>
                  <button
                    onClick={() => setShowInvoiceModal(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Tax Invoice (PDF)</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-white block">INV-CAMGO-2025-0892</span>
                    <span className="text-[10px] text-stone-400">Pro Annual Package (RM 468.00 / yr) · Paid via FPX Online Banking</span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Paid
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB: DEDICATED SECTOR CATALOG & OFFERINGS */}
          {(activeTab === 'directory' || activeTab === 'motorbikes') && (
            <div className="space-y-6">
              {activeVendor ? (
                <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        <SectorIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-white">{activeSector.moduleTitle}</h3>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${activeSector.badgeColor}`}>
                            {activeSector.shortName}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-400">
                          {activeSector.moduleSubtitle} for {activeVendor.businessName}.
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setEditingBike(null);
                        setBikeName('');
                        setBikeCc(activeCategoryConfig?.defaultSpecPlaceholder?.split('/')[0]?.trim() || 'Standard');
                        setBikePrice(isAccommodationVendor ? '' : '80');
                        setBikeImage(activeCategoryConfig?.defaultImage || '');
                        setBikeHelmets('2');
                        setBikePkgDetails(activeCategoryConfig?.defaultFeaturesPlaceholder || '');
                        setBikeAddonDetails(activeCategoryConfig?.defaultAddonPlaceholder || '');
                        setShowBikeForm(true);
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{activeSector.addItemLabel}</span>
                    </button>
                  </div>

                  {/* Dynamic Form to Add / Edit Offerings Item */}
                  {showBikeForm && (
                    <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/40 space-y-4 shadow-xl">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-2">
                          <SectorIcon className="w-4 h-4" />
                          {editingBike
                            ? `Edit ${activeSector.itemNoun} Details`
                            : `Add New ${activeSector.itemNoun} (${activeCategoryConfig?.label || activeSector.name})`}
                        </span>
                        <button
                          onClick={() => setShowBikeForm(false)}
                          className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            {activeSector.itemNoun} Name *
                          </label>
                          <input
                            type="text"
                            required
                            value={bikeName}
                            onChange={(e) => setBikeName(e.target.value)}
                            placeholder={activeCategoryConfig?.sampleItemName || `e.g. Premium ${activeSector.itemNoun}`}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            {activeCategoryConfig?.specLabel || 'Specification / Capacity'} *
                          </label>
                          <input
                            type="text"
                            required
                            value={bikeCc}
                            onChange={(e) => setBikeCc(e.target.value)}
                            placeholder={activeCategoryConfig?.defaultSpecPlaceholder || 'e.g. Standard Spec'}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            {activeCategoryConfig?.rateLabel || 'Price (RM)'} *
                          </label>
                          <input
                            type="number"
                            required
                            value={bikePrice}
                            onChange={(e) => setBikePrice(e.target.value)}
                            placeholder="80"
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            {activeCategoryConfig?.featuresLabel || 'Features, Inclusions & Specifications'}
                          </label>
                          <input
                            type="text"
                            value={bikePkgDetails}
                            onChange={(e) => setBikePkgDetails(e.target.value)}
                            placeholder={activeCategoryConfig?.defaultFeaturesPlaceholder || 'e.g. Inclusions & highlights'}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            Add-on Options / Extras / Customizations
                          </label>
                          <input
                            type="text"
                            value={bikeAddonDetails}
                            onChange={(e) => setBikeAddonDetails(e.target.value)}
                            placeholder={activeCategoryConfig?.defaultAddonPlaceholder || 'e.g. Optional upgrades & extras'}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">Photo / Showcase Image URL</label>
                          <input
                            type="text"
                            value={bikeImage}
                            onChange={(e) => setBikeImage(e.target.value)}
                            placeholder={activeCategoryConfig?.defaultImage || 'https://...'}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-stone-300 mb-1">
                            Units / Inclusions (e.g. Pax / Sets / Capacity)
                          </label>
                          <select
                            value={bikeHelmets}
                            onChange={(e) => setBikeHelmets(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                          >
                            <option value="1">1 Unit / 1 Pax / Solo</option>
                            <option value="2">2 Units / 2 Pax / Duo</option>
                            <option value="3">3 Units / Family Set</option>
                            <option value="4">4+ Units / Group Package</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex gap-2 justify-end pt-2">
                        <button
                          type="button"
                          onClick={() => setShowBikeForm(false)}
                          className="px-4 py-2 rounded-xl bg-stone-800 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveBikePackage}
                          className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer transition-colors"
                        >
                          {editingBike ? `Update ${activeSector.itemNoun}` : `Save to ${activeSector.shortName}`}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Items List */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                        <SectorIcon className="w-3.5 h-3.5" />
                        <span>
                          Active {activeSector.itemNoun} Catalog ({(activeVendor.motorbikePackages || []).length})
                        </span>
                      </h4>
                      <span className="text-[10px] text-stone-400">
                        Unit: {activeCategoryConfig?.unitLabel || 'Per Unit'}
                      </span>
                    </div>

                    {(!activeVendor.motorbikePackages || activeVendor.motorbikePackages.length === 0) ? (
                      <div className="p-6 rounded-2xl bg-stone-900 border border-dashed border-stone-800 text-stone-400 text-xs text-center space-y-2">
                        <p>No {activeSector.itemNoun.toLowerCase()} items added yet for this business.</p>
                        <button
                          onClick={() => {
                            setEditingBike(null);
                            setBikeName(activeCategoryConfig?.sampleItemName || '');
                            setBikeCc(activeCategoryConfig?.defaultSpecPlaceholder?.split('/')[0]?.trim() || 'Standard');
                            setBikePrice(isAccommodationVendor ? '' : '80');
                            setBikeImage(activeCategoryConfig?.defaultImage || '');
                            setBikeHelmets('2');
                            setBikePkgDetails(activeCategoryConfig?.defaultFeaturesPlaceholder || '');
                            setBikeAddonDetails(activeCategoryConfig?.defaultAddonPlaceholder || '');
                            setShowBikeForm(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold hover:bg-emerald-600/50 cursor-pointer"
                        >
                          + Pre-fill {activeSector.addItemLabel}
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {activeVendor.motorbikePackages.map((pkg, pkgIdx) => {
                          const matchedUnit = (activeVendor.sectorSpecifics?.accommodation?.units || []).find(
                            (u) => u.id === pkg.id || u.unitLabel === pkg.name
                          );
                          const unitCodeLabel = matchedUnit?.unitCode || `CH-${pkgIdx + 1}`;
                          return (
                          <div key={pkg.id} className="p-3.5 rounded-xl bg-stone-900 border border-white/10 flex flex-col justify-between space-y-2">
                            <div className="flex items-start gap-3">
                              <img
                                src={safeSrc(pkg.imageUrl, activeCategoryConfig?.defaultImage || DEFAULT_PLACE_IMAGE)}
                                alt={pkg.name}
                                className="w-14 h-14 rounded-xl object-cover shrink-0 border border-stone-800"
                              />
                              <div className="min-w-0 flex-1">
                                {isAccommodationVendor && (
                                  <div className="text-[10px] font-mono font-bold text-teal-300 truncate">
                                    Unit {unitCodeLabel} — {activeVendor.businessName}
                                  </div>
                                )}
                                <div className="text-xs font-bold text-white truncate">{pkg.name}</div>
                                <div className="text-[11px] text-emerald-400 font-mono font-bold mt-0.5">
                                  RM {pkg.dailyRateRm} <span className="text-[9px] text-stone-400 font-sans font-normal">/ {activeCategoryConfig?.unitLabel || 'unit'}</span>
                                </div>
                                <div className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-mono bg-stone-800 text-stone-300 border border-stone-700">
                                  {pkg.cc}
                                </div>
                                {pkg.packageDetails && (
                                  <div className="text-[10px] text-stone-400 line-clamp-1 mt-1">
                                    {pkg.packageDetails}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex justify-end gap-2 border-t border-white/5 pt-2">
                              <button
                                onClick={() => {
                                  if (isAccommodationVendor && matchedUnit) {
                                    setActiveVendor({
                                      ...activeVendor,
                                      sectorSpecifics: {
                                        ...activeVendor.sectorSpecifics,
                                        accommodation: {
                                          ...activeVendor.sectorSpecifics?.accommodation,
                                          selectedUnitId: matchedUnit.id,
                                        },
                                      },
                                    });
                                  }
                                  setEditingBike(pkg.id);
                                  setBikeName(pkg.name);
                                  setBikeCc(pkg.cc);
                                  setBikePrice(String(pkg.dailyRateRm));
                                  setBikeImage(pkg.imageUrl);
                                  setBikeHelmets(String(pkg.helmetsIncluded));
                                  setBikePkgDetails(pkg.packageDetails || '');
                                  setBikeAddonDetails(pkg.addonDetails || '');
                                  setShowBikeForm(true);
                                }}
                                className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-bold cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                onClick={async () => {
                                  const updatedPackages = (activeVendor.motorbikePackages || []).filter((p) => p.id !== pkg.id);
                                  const nextSpecifics = isAccommodationVendor && activeVendor.sectorSpecifics?.accommodation?.units
                                    ? {
                                        ...activeVendor.sectorSpecifics,
                                        accommodation: {
                                          ...activeVendor.sectorSpecifics.accommodation,
                                          units: activeVendor.sectorSpecifics.accommodation.units.filter(
                                            (u) => u.id !== pkg.id && u.unitLabel !== pkg.name
                                          ),
                                        },
                                      }
                                    : activeVendor.sectorSpecifics;
                                  const updatedVendor = { ...activeVendor, motorbikePackages: updatedPackages, sectorSpecifics: nextSpecifics };
                                  setActiveVendor(updatedVendor);
                                  await firebaseService.saveVendorListing(updatedVendor);
                                  setSaveNotification(`Removed ${pkg.name}!`);
                                  setTimeout(() => setSaveNotification(null), 3000);
                                }}
                                className="px-2.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-500/30 text-rose-300 text-[10px] font-bold cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-2xl bg-stone-900/50 border border-stone-800 text-center text-xs text-stone-400">
                  Please select a business to manage its {activeSector.itemNoun.toLowerCase()} catalog.
                </div>
              )}
            </div>
          )}

          {/* TAB: INCOMING ORDERS & RESERVATIONS */}
          {activeTab === 'reservations' && (
            <div className="space-y-6">
              {isAccommodationVendor ? (
                /* ========================================================================= */
                /* CAMGO ANTI-BYPASS ACCOMMODATION BOOKING & MONETIZATION ENGINE             */
                /* ========================================================================= */
                <div className="space-y-6">
                  {/* Hero Engine Title & Owner Link */}
                  <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950/70 via-stone-900 to-teal-950/70 border border-emerald-500/40 space-y-3.5 shadow-2xl relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                            <Lock className="w-3 h-3 text-emerald-400" />
                            Pay-to-Reveal Deposit Protected
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                            <DollarSign className="w-3 h-3 text-amber-400" />
                            RM30 Escrow Lock-in Fee
                          </span>
                        </div>
                        <h2 className="text-base sm:text-lg font-heading font-black text-white flex items-center gap-2">
                          <BedDouble className="w-5 h-5 text-emerald-400" />
                          <span>{activeVendor?.businessName} — Accommodation Booking Engine</span>
                        </h2>
                        <p className="text-xs text-stone-300 max-w-2xl mt-0.5">
                          Protects homestay owners with verified RM30 deposit lock-in. Addresses and contacts remain hidden until the customer pays the RM30 lock-in deposit. The remaining balance is paid directly to you at check-in.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowMinimalOwnerView(true)}
                          className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-200 border border-white/10 hover:border-emerald-500/50 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                          title="Open the minimalist 2-metric mobile screen for owners"
                        >
                          <Eye className="w-3.5 h-3.5 text-teal-400" />
                          <span>Owner Mobile View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowManualBookingModal(true)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950/60"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Record Manual / Walk-in</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccommodationBookings(firebaseService.getAccommodationBookings(activeVendor?.id || activeVendor?.businessName))}
                          className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-white border border-stone-800 cursor-pointer"
                          title="Refresh bookings"
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Owner Public URL Bar */}
                    <div className="p-2.5 rounded-xl bg-stone-950/90 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs relative z-10">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono font-bold uppercase text-stone-400 shrink-0">Owner Dashboard Link:</span>
                        <code className="text-[11px] font-mono text-emerald-300 truncate">
                          https://camgo.my/owner/{activeVendor ? activeVendor.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : 'homestay'}
                        </code>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const url = `https://camgo.my/owner/${activeVendor ? activeVendor.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : 'homestay'}`;
                            navigator.clipboard.writeText(url);
                            setCopiedOwnerSlug(true);
                            setTimeout(() => setCopiedOwnerSlug(false), 2500);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          {copiedOwnerSlug ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedOwnerSlug ? 'Copied!' : 'Copy Link'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowMinimalOwnerView(true)}
                          className="px-2.5 py-1 rounded-lg bg-teal-600/30 text-teal-300 border border-teal-500/40 hover:bg-teal-600/50 text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Preview Screen</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 1. OWNER TRANSPARENCY DASHBOARD METRICS */}
                  {(() => {
                    const relevant = accommodationBookings.filter(
                      (b) =>
                        b.homestayId === activeVendor?.id ||
                        (activeVendor && b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
                    );
                    const todayStr = new Date().toISOString().split('T')[0];
                    const todaysArr = relevant.filter((b) => b.checkInDate === todayStr && (b.status === 'confirmed' || b.status === 'checked_in'));
                    const cashToCollect = relevant
                      .filter((b) => b.status === 'confirmed' || b.status === 'pending_owner_approval')
                      .reduce((acc, b) => acc + (b.balanceToCollect || 0), 0);
                    const escrowDeposits = relevant
                      .filter((b) => b.depositPaymentStatus === 'paid')
                      .reduce((acc, b) => acc + (b.depositAmount || 30), 0);

                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        {/* Metric 1: Today's Arrivals */}
                        <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Today's Check-ins</span>
                            <Calendar className="w-4 h-4 text-emerald-400" />
                          </div>
                          <div className="text-2xl font-black text-white font-mono">{todaysArr.length} Bookings</div>
                          <p className="text-[10px] text-stone-400">
                            {todaysArr.length > 0 ? `${todaysArr.map(b => b.customerName).join(', ')} arriving today` : 'No check-ins scheduled today'}
                          </p>
                        </div>

                        {/* Metric 2: Cash to Collect at Door */}
                        <div className="p-4 rounded-2xl bg-stone-900 border border-amber-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Cash to Collect on Arrival</span>
                            <DollarSign className="w-4 h-4 text-amber-400" />
                          </div>
                          <div className="text-2xl font-black text-amber-400 font-mono">RM {cashToCollect}</div>
                          <p className="text-[10px] text-stone-400">
                            100% collected directly by you at check-in (Cash / DuitNow QR)
                          </p>
                        </div>

                        {/* Metric 3: CamGo Escrow Deposit Locked */}
                        <div className="p-4 rounded-2xl bg-stone-900 border border-teal-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">RM30 Escrow Deposits</span>
                            <ShieldCheck className="w-4 h-4 text-teal-400" />
                          </div>
                          <div className="text-2xl font-black text-teal-400 font-mono">RM {escrowDeposits}</div>
                          <p className="text-[10px] text-stone-400">
                            Pre-paid by customers to guarantee slots and prevent no-shows
                          </p>
                        </div>

                        {/* Metric 4: Transparent Net Commission */}
                        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Weekly Owner Payout</span>
                            <Award className="w-4 h-4 text-emerald-400" />
                          </div>
                          <div className="text-2xl font-black text-emerald-400 font-mono">RM 0.00 Deductions</div>
                          <p className="text-[10px] text-stone-400">
                            You retain 100% of your agreed room rate. CamGo fee is paid by guest.
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {/* 2. HYBRID BOOKING TYPES (INSTANT VS 30-MIN REQUEST SLA) */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                          <Zap className="w-4 h-4 text-amber-400" />
                          <span>Hybrid Booking Mode Switcher (Solving Slow Confirmations)</span>
                        </h3>
                        <p className="text-[11px] text-stone-400">
                          Select how incoming guest reservations are processed for this accommodation listing.
                        </p>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-stone-800 text-stone-300 border border-stone-700 self-start sm:self-auto">
                        Current Mode: {bookingTypeSetting === 'instant' ? 'Type A: Instant' : 'Type B: 30m Request'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      {/* Option A: Instant Confirm */}
                      <div
                        onClick={() => setBookingTypeSetting('instant')}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                          bookingTypeSetting === 'instant'
                            ? 'bg-emerald-950/40 border-emerald-500/60 ring-1 ring-emerald-500/30'
                            : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                            <span className="font-bold text-xs text-white">Type A: Instant Confirm (No Waiting)</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            Recommended
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-300 leading-relaxed">
                          Pre-contracted room allocation. Customer pays RM30 lock fee and immediately receives digital QR voucher and unlocked property address with zero delay.
                        </p>
                      </div>

                      {/* Option B: Request to Book (30-min WhatsApp SLA) */}
                      <div
                        onClick={() => setBookingTypeSetting('request')}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                          bookingTypeSetting === 'request'
                            ? 'bg-amber-950/40 border-amber-500/60 ring-1 ring-amber-500/30'
                            : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                            <span className="font-bold text-xs text-white">Type B: Request to Book (30-min WhatsApp SLA)</span>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            Auto-Refund
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-300 leading-relaxed">
                          System automatically sends an automated WhatsApp message to your phone. If you don't reply "YES" within 30 minutes, CamGo auto-refunds the RM30 deposit so the guest is never stranded.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 3. ANTI-BYPASS & PAY-TO-REVEAL MASKING INSPECTOR */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-4">
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                        <Lock className="w-4 h-4 text-emerald-400" />
                        <span>Pay-to-Reveal Privacy Live Preview</span>
                      </h3>
                      <p className="text-[11px] text-stone-400">
                        See how CamGo keeps your property address and contact private until the RM30 deposit is confirmed.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Before Payment: Masked View */}
                      <div className="p-4 rounded-xl bg-stone-950 border border-amber-500/30 space-y-2.5 relative">
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                            1. Public Listing (Before Payment)
                          </span>
                          <span className="text-[10px] text-rose-400 font-mono font-bold flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Details Locked
                          </span>
                        </div>
                        <div className="text-xs space-y-1.5 text-stone-300">
                          <div>
                            <span className="text-[10px] text-stone-500 block">Public Title (Unit Code &amp; Business Name):</span>
                            <span className="font-mono font-bold text-white">
                              Unit {activeVendor?.sectorSpecifics?.accommodation?.units?.[0]?.unitCode || 'CH-1'} — {activeVendor?.businessName || 'Homestay'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Exact Address:</span>
                            <span className="font-mono text-stone-400 italic bg-stone-900 px-2 py-0.5 rounded block">
                              🔒 Hidden · Unlocks instantly upon RM30 deposit confirmation
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Host Contact Phone:</span>
                            <span className="font-mono text-stone-400 italic bg-stone-900 px-2 py-0.5 rounded block">
                              🔒 Hidden · Unlocks instantly upon RM30 deposit payment
                            </span>
                          </div>
                          <div className="pt-2">
                            <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/30 text-[10px] text-emerald-300 font-semibold flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>Mandatory Check-In / Check-Out dates selector required before booking.</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* After Payment: Revealed Voucher */}
                      <div className="p-4 rounded-xl bg-stone-950 border border-emerald-500/40 space-y-2.5 relative">
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 uppercase">
                            2. Post-Payment Unlocked Voucher
                          </span>
                          <span className="text-[10px] text-emerald-400 font-mono font-bold flex items-center gap-1">
                            <Unlock className="w-3 h-3" /> Fully Revealed
                          </span>
                        </div>
                        <div className="text-xs space-y-1.5 text-stone-300">
                          <div>
                            <span className="text-[10px] text-stone-500 block">Verified Homestay Name:</span>
                            <span className="font-bold text-white">{activeVendor?.businessName}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Full Door Address:</span>
                            <span className="font-mono text-emerald-300 text-[11px] block">{activeVendor?.address}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">Host Direct Phone:</span>
                            <span className="font-mono text-emerald-300 text-[11px] block">{activeVendor?.contactPhone}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-500 block">QR Check-In Voucher:</span>
                            <span className="font-mono text-teal-300 text-[10px] block">✅ Generated &amp; verified via CamGo digital scan</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 4. VALUE-ADDED PACKAGES (BEATING DIRECT BOOKING) */}
                  {(() => {
                    const bundlesConfig = resolveValueAddedBundlesConfig(
                      activeVendor?.sectorSpecifics?.accommodation?.valueAddedBundlesConfig
                    );
                    const revealedCount = countRevealedBundleItems(bundlesConfig);
                    const isCardRevealed = bundlesConfig.revealOnStaysCard && revealedCount > 0;

                    const saveBundlesConfig = async (
                      nextConfig: typeof bundlesConfig,
                      toastMsg: string
                    ) => {
                      if (!activeVendor) return;
                      const updatedVendor: VendorListing = {
                        ...activeVendor,
                        sectorSpecifics: {
                          ...activeVendor.sectorSpecifics,
                          accommodation: {
                            ...activeVendor.sectorSpecifics?.accommodation,
                            valueAddedBundlesConfig: nextConfig,
                          },
                        },
                        updatedAt: new Date().toISOString(),
                      };
                      setActiveVendor(updatedVendor);
                      await firebaseService.saveVendorListing(updatedVendor);
                      setSaveNotification(toastMsg);
                      setTimeout(() => setSaveNotification(null), 2800);
                    };

                    const handleToggleMasterReveal = async () => {
                      const nextReveal = !bundlesConfig.revealOnStaysCard;
                      const nextItems = { ...bundlesConfig.items };
                      if (nextReveal && countRevealedBundleItems(bundlesConfig) === 0) {
                        for (const item of VALUE_ADDED_BUNDLE_CATALOG) {
                          nextItems[item.id] = true;
                        }
                      }
                      const nextConfig = {
                        revealOnStaysCard: nextReveal,
                        items: nextItems,
                      };
                      await saveBundlesConfig(
                        nextConfig,
                        nextReveal
                          ? `Value-Added Bundles revealed on Verified Stays card (${countRevealedBundleItems(nextConfig)} active)!`
                          : 'Value-Added Bundles hidden from Verified Stays card.'
                      );
                    };

                    const handleToggleSingleBundle = async (bundleId: string, bundleTitle: string) => {
                      const nextVal = !bundlesConfig.items[bundleId];
                      const nextItems = {
                        ...bundlesConfig.items,
                        [bundleId]: nextVal,
                      };
                      const anyOn = VALUE_ADDED_BUNDLE_CATALOG.some((b) => Boolean(nextItems[b.id]));
                      const nextConfig = {
                        revealOnStaysCard: nextVal ? true : anyOn ? bundlesConfig.revealOnStaysCard : false,
                        items: nextItems,
                      };
                      await saveBundlesConfig(
                        nextConfig,
                        nextVal
                          ? `Revealed "${bundleTitle}" on Verified Stays card!`
                          : `Hidden "${bundleTitle}" from Verified Stays card.`
                      );
                    };

                    const handleSelectAllBundles = async (enableAll: boolean) => {
                      const nextItems: Record<string, boolean> = {};
                      for (const item of VALUE_ADDED_BUNDLE_CATALOG) {
                        nextItems[item.id] = enableAll;
                      }
                      await saveBundlesConfig(
                        {
                          revealOnStaysCard: enableAll,
                          items: nextItems,
                        },
                        enableAll
                          ? 'All 4 Value-Added Bundles revealed on Verified Stays card!'
                          : 'All Value-Added Bundles hidden from Verified Stays card.'
                      );
                    };

                    return (
                      <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-2">
                              <Package className="w-4 h-4 text-teal-400" />
                              <span>Value-Added Bundles</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                                  isCardRevealed
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : 'bg-stone-800 text-stone-400 border-stone-700'
                                }`}
                              >
                                {isCardRevealed
                                  ? `Visible on Stays Card (${revealedCount}/${VALUE_ADDED_BUNDLE_CATALOG.length})`
                                  : 'Hidden on Stays Card'}
                              </span>
                            </h3>
                            <p className="text-[11px] text-stone-400 mt-0.5">
                              Hidden by default on Cameron Highlands Verified Stays cards. Toggle reveal below and choose individually which perks to show.
                            </p>
                          </div>

                          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                            <button
                              type="button"
                              onClick={handleToggleMasterReveal}
                              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                isCardRevealed
                                  ? 'bg-emerald-600/25 hover:bg-emerald-600/35 border-emerald-500/50 text-emerald-300'
                                  : 'bg-stone-800 hover:bg-stone-700 border-stone-700 text-stone-300'
                              }`}
                            >
                              {isCardRevealed ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Stays Card: ON</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Stays Card: OFF</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => setShowValueAddedBundles((prev) => !prev)}
                              aria-expanded={showValueAddedBundles}
                              className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-teal-500/35 text-teal-300 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              <span>{showValueAddedBundles ? 'Hide' : 'Select'}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                  showValueAddedBundles ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {showValueAddedBundles && (
                          <div className="space-y-3 pt-2 border-t border-stone-800/80">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-stone-400">
                                Click any bundle below to individually toggle reveal on this homestay&apos;s Verified Stays card:
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSelectAllBundles(true)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                                >
                                  Reveal All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSelectAllBundles(false)}
                                  className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                                >
                                  Hide All
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {VALUE_ADDED_BUNDLE_CATALOG.map((bundle) => {
                                const isItemOn = Boolean(bundlesConfig.items[bundle.id]);
                                const isEffectivelyVisible =
                                  bundlesConfig.revealOnStaysCard && isItemOn;
                                return (
                                  <button
                                    key={bundle.id}
                                    type="button"
                                    onClick={() => handleToggleSingleBundle(bundle.id, bundle.title)}
                                    aria-pressed={isItemOn}
                                    className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                                      isEffectivelyVisible
                                        ? 'bg-emerald-950/30 border-emerald-500/55 shadow-md shadow-emerald-950/40'
                                        : isItemOn
                                        ? 'bg-teal-950/20 border-teal-500/40'
                                        : 'bg-stone-950 border-stone-800 hover:border-stone-700 opacity-80'
                                    }`}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-2 mb-1">
                                        <span className="text-lg">{bundle.emoji}</span>
                                        <span
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 border ${
                                            isEffectivelyVisible
                                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                              : isItemOn
                                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                              : 'bg-stone-900 text-stone-400 border-stone-700'
                                          }`}
                                        >
                                          {isEffectivelyVisible ? (
                                            <>
                                              <Eye className="w-3 h-3" />
                                              <span>Revealed</span>
                                            </>
                                          ) : isItemOn ? (
                                            <>
                                              <EyeOff className="w-3 h-3" />
                                              <span>Queued</span>
                                            </>
                                          ) : (
                                            <>
                                              <EyeOff className="w-3 h-3" />
                                              <span>Hidden</span>
                                            </>
                                          )}
                                        </span>
                                      </div>
                                      <span className="font-bold text-white block">{bundle.title}</span>
                                      <span className="text-[10px] text-stone-400">{bundle.subtitle}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* 4B. RM30 DEPOSIT QR CODE IMAGE MANAGEMENT */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/80 border border-emerald-500/30 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <QrCode className="w-4 h-4 text-emerald-400" />
                          <span>Select Payment Gateway for RM30 Deposit — QR Code Image</span>
                        </h3>
                        <p className="text-xs text-stone-400 mt-0.5">
                          Active unit: <strong className="text-emerald-300">{activeVendor?.businessName}</strong> · Displayed in Section 3 when guests lock dates.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow">
                          {isUploadingPaymentQr ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{activeVendor?.paymentQrUrl ? 'Replace QR' : 'Upload QR'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            disabled={isUploadingPaymentQr}
                            className="hidden"
                            onChange={handleUploadVendorPaymentQr}
                          />
                        </label>
                        {activeVendor?.paymentQrUrl && (
                          <button
                            type="button"
                            disabled={isUploadingPaymentQr}
                            onClick={handleRemoveVendorPaymentQr}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/35 text-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {safeSrc(activeVendor?.paymentQrUrl) && (
                      <div className="flex items-center gap-3 p-3 rounded-xl bg-stone-900 border border-stone-800">
                        <div className="p-1.5 bg-white rounded-lg shrink-0">
                          <img
                            src={safeSrc(activeVendor?.paymentQrUrl)}
                            alt="Deposit QR Preview"
                            className="w-20 h-20 object-contain"
                          />
                        </div>
                        <div className="text-xs space-y-1">
                          <span className="text-emerald-300 font-bold block">Scannable RM30 Deposit QR Ready</span>
                          <span className="text-stone-400 text-[11px] block">
                            Compressed to stay under 150KB for instant mobile loading.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 5. LIVE BOOKINGS LIST WITH 30-MIN WHATSAPP STATE MACHINE */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                          <Clock className="w-4 h-4 text-emerald-400" />
                          <span>Active Homestay Bookings &amp; WhatsApp Relay</span>
                        </h3>
                        <p className="text-xs text-stone-400">
                          Real-time reservations for {activeVendor?.businessName}.
                        </p>
                      </div>

                      {/* Status Filter Tabs */}
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
                        {[
                          { id: 'all', label: 'All' },
                          { id: 'pending_owner_approval', label: 'Pending (30m SLA)' },
                          { id: 'confirmed', label: 'Confirmed' },
                          { id: 'auto_refunded', label: 'Auto-Refunded' },
                        ].map((flt) => (
                          <button
                            key={flt.id}
                            type="button"
                            onClick={() => setBookingFilterStatus(flt.id as any)}
                            className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                              bookingFilterStatus === flt.id
                                ? 'bg-emerald-600 text-white shadow'
                                : 'bg-stone-900 text-stone-400 hover:text-white'
                            }`}
                          >
                            {flt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Bookings List */}
                    {(() => {
                      const relevant = accommodationBookings.filter(
                        (b) =>
                          b.homestayId === activeVendor?.id ||
                          (activeVendor && b.homestayName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
                      );
                      const displayList = relevant.filter((b) => {
                        if (bookingFilterStatus === 'all') return true;
                        return b.status === bookingFilterStatus;
                      });

                      if (displayList.length === 0) {
                        return (
                          <div className="p-8 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400 space-y-2">
                            <p>No bookings found under "{bookingFilterStatus.replace(/_/g, ' ')}".</p>
                            <button
                              type="button"
                              onClick={() => setShowManualBookingModal(true)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 font-bold hover:bg-emerald-600/50 cursor-pointer"
                            >
                              Add First Booking
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-3">
                          {displayList.map((booking) => {
                            const isPending = booking.status === 'pending_owner_approval';
                            const isConfirmed = booking.status === 'confirmed';
                            const isRefunded = booking.status === 'auto_refunded' || booking.status === 'rejected';

                            return (
                              <div
                                key={booking.id}
                                className={`p-4 rounded-2xl border transition-all space-y-3 ${
                                  isPending
                                    ? 'bg-amber-950/20 border-amber-500/50 ring-1 ring-amber-500/20'
                                    : isConfirmed
                                    ? 'bg-stone-900/90 border-emerald-500/30'
                                    : 'bg-stone-900/50 border-stone-800 opacity-80'
                                }`}
                              >
                                {/* Top Row: Guest & Dates */}
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-heading font-black text-white text-sm">
                                        {booking.customerName}
                                      </span>
                                      <span className="text-[11px] font-mono text-stone-400">({booking.customerPhone})</span>
                                      <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-stone-800 text-emerald-300 border border-white/10">
                                        {booking.bookingCode}
                                      </span>
                                      {booking.invoiceNumber && (
                                        <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-teal-950 text-teal-300 border border-teal-500/30">
                                          {booking.invoiceNumber}
                                        </span>
                                      )}
                                      <span
                                        className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                                          isPending
                                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                                            : isConfirmed
                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                        }`}
                                      >
                                        {booking.status.replace(/_/g, ' ')}
                                      </span>
                                    </div>
                                    <div className="text-xs text-stone-300 mt-1 flex items-center gap-2 flex-wrap">
                                      <span className="font-medium text-emerald-400">
                                        📅 {booking.checkInDate} to {booking.checkOutDate} ({booking.nights} night{booking.nights > 1 ? 's' : ''})
                                      </span>
                                      <span>•</span>
                                      <span className="text-stone-400">{booking.roomTypeName || 'Family Suite'}</span>
                                      {booking.vehiclePlateNumber && (
                                        <>
                                          <span>•</span>
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 text-amber-300 font-mono text-[10px] font-bold">
                                            <Car className="w-3 h-3" />
                                            {booking.vehiclePlateNumber}
                                          </span>
                                        </>
                                      )}
                                      {booking.numberOfGuests && (
                                        <>
                                          <span>•</span>
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 text-teal-300 text-[10px] font-bold">
                                            <Users className="w-3 h-3" />
                                            {booking.numberOfGuests} Guest{booking.numberOfGuests > 1 ? 's' : ''}
                                          </span>
                                        </>
                                      )}
                                      <span>•</span>
                                      <span className="text-[10px] font-mono uppercase text-teal-300">
                                        {booking.bookingType === 'instant' ? 'Type A: Instant' : 'Type B: 30m Request'}
                                      </span>
                                    </div>
                                  </div>

                                  {/* Financial Breakdown */}
                                  <div className="text-left sm:text-right shrink-0">
                                    <div className="text-xs font-mono font-bold text-white">
                                      Total: RM {booking.totalRoomPrice}
                                    </div>
                                    <div className="text-[11px] font-mono text-emerald-400">
                                      Deposit: RM {booking.depositAmount} PAID
                                    </div>
                                    <div className="text-xs font-mono font-black text-amber-400">
                                      Collect at Door: RM {booking.balanceToCollect}
                                    </div>
                                  </div>
                                </div>

                                {/* Included Bundled Perks */}
                                {booking.bundledPerks && booking.bundledPerks.length > 0 && (
                                  <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                    <span className="text-stone-500 font-bold uppercase tracking-wider text-[9px]">Included Perks:</span>
                                    {booking.bundledPerks.map((prk, i) => (
                                      <span key={i} className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-stone-300">
                                        {prk}
                                      </span>
                                    ))}
                                  </div>
                                )}

                                {/* Proof of Payment & Reference Summary */}
                                {(booking.paymentProofUrl || booking.paymentReference || booking.paymentGateway) && (
                                  <div className="p-3 rounded-xl bg-stone-950/90 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="space-y-0.5 min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold uppercase text-emerald-400">
                                          Proof &amp; Payment Method:
                                        </span>
                                        <span className="font-mono font-bold text-white uppercase text-[11px]">
                                          {(booking.paymentGateway || 'manual_transfer').replace(/_/g, ' ')}
                                        </span>
                                        {booking.paymentReference && (
                                          <span className="font-mono text-amber-300 text-[11px]">
                                            Ref: {booking.paymentReference}
                                          </span>
                                        )}
                                      </div>
                                      {booking.paymentProofName && (
                                        <p className="text-[11px] text-stone-400 truncate">
                                          File: {booking.paymentProofName}
                                        </p>
                                      )}
                                    </div>
                                    {booking.paymentProofUrl && (
                                      booking.paymentProofUrl.startsWith('data:image') ||
                                      /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(booking.paymentProofUrl) ||
                                      booking.paymentProofUrl.includes('firebasestorage') ? (
                                        <button
                                          type="button"
                                          onClick={() => setBookingProofPreviewUrl(booking.paymentProofUrl || null)}
                                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                                        >
                                          <ImageIcon className="w-3.5 h-3.5" />
                                          <span>View Proof Receipt</span>
                                        </button>
                                      ) : safeExternalUrl(booking.paymentProofUrl) ? (
                                        <a
                                          href={safeExternalUrl(booking.paymentProofUrl)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold flex items-center gap-1.5 shrink-0"
                                        >
                                          <FileCheck2 className="w-3.5 h-3.5" />
                                          <span>Open Receipt</span>
                                        </a>
                                      ) : null
                                    )}
                                  </div>
                                )}

                                {/* Phone Push Activator Reminder (when not yet granted) */}
                                {pushPermission !== 'granted' && pushPermission !== 'unsupported' && (
                                  <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2 text-[11px]">
                                    <span className="text-amber-200 flex items-center gap-1.5">
                                      <Smartphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                      <span>Turn on phone push banners to receive instant booking popups</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={handleEnablePhonePush}
                                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-[10px] cursor-pointer shrink-0"
                                    >
                                      Enable Push
                                    </button>
                                  </div>
                                )}

                                {/* WhatsApp 30-min SLA Interactive Simulator (for pending request) */}
                                {isPending && (
                                  <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-2.5">
                                    <div className="flex items-center justify-between text-xs">
                                      <div className="flex items-center gap-2 text-amber-300 font-bold">
                                        <Clock className="w-4 h-4 animate-spin" />
                                        <span>30-Minute WhatsApp Owner SLA Countdown Active</span>
                                      </div>
                                      <span className="px-2 py-0.5 rounded bg-amber-900/60 text-amber-200 font-mono font-black text-[10px]">
                                        ~20 min remaining
                                      </span>
                                    </div>

                                    {/* Incoming WhatsApp template */}
                                    <div className="p-2.5 rounded-lg bg-stone-950 border border-amber-500/20 text-xs font-mono text-stone-300 space-y-1">
                                      <div className="text-emerald-400 font-bold flex items-center gap-1">
                                        <MessageSquare className="w-3.5 h-3.5" />
                                        <span>
                                          WhatsApp Alert to Owner ({booking.ownerPhone || activeVendor?.whatsappNumber || 'Host Phone'}):
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-stone-200">
                                        🔔 NEW CamGo BOOKING! {booking.homestayName}: {booking.nights} night, {booking.checkInDate}. Name: {booking.customerName} ({booking.customerPhone}). Deposit: {booking.depositPaymentStatus === 'paid' ? 'RM30 PAID' : 'PENDING'}. Balance to collect: RM{booking.balanceToCollect}. Reply YES to confirm, NO if fully booked.
                                      </p>
                                    </div>

                                    {/* State Machine Action Controls */}
                                    <div className="flex items-center gap-2 flex-wrap pt-1">
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmAccommodationBooking(booking)}
                                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Reply "YES" (Confirm Booking)</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRejectAccommodationBooking(booking)}
                                        className="px-3 py-1.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 text-rose-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        <span>Reply "NO" (Decline &amp; Auto-Refund)</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSimulateTimeoutAccommodationBooking(booking)}
                                        className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold transition-all cursor-pointer"
                                        title="Simulate 30-min timeout where CamGo auto-refunds guest"
                                      >
                                        <span>Simulate 30m Timeout</span>
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {/* Card Bottom Actions */}
                                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5 flex-wrap">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedBookingForVoucher(booking)}
                                      className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/5"
                                    >
                                      <QrCode className="w-3.5 h-3.5 text-emerald-400" />
                                      <span>View Pay-to-Reveal Voucher</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        downloadOfficialInvoicePdf({
                                          booking,
                                          checkInWindow: activeVendor?.sectorSpecifics?.accommodation?.checkInWindow || '15:00',
                                          checkOutWindow: activeVendor?.sectorSpecifics?.accommodation?.checkOutWindow || '12:00',
                                        })
                                      }
                                      className="px-3 py-1.5 rounded-xl bg-teal-600/20 hover:bg-teal-600/35 text-teal-200 border border-teal-500/35 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <FileDown className="w-3.5 h-3.5 text-teal-400" />
                                      <span>Download Invoice PDF</span>
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    {(() => {
                                      const rawDigits = booking.customerPhone.replace(/\D/g, '');
                                      const normalizedGuestWa = rawDigits.startsWith('0')
                                        ? `60${rawDigits.slice(1)}`
                                        : rawDigits;
                                      return (
                                        <a
                                          href={`https://wa.me/${normalizedGuestWa}?text=${encodeURIComponent(
                                            `Salam ${booking.customerName}! This is ${activeVendor?.businessName} in Cameron Highlands regarding your CamGo booking #${booking.bookingCode}. Your check-in is on ${booking.checkInDate}. Balance to collect upon arrival: RM${booking.balanceToCollect}. See you soon!`
                                          )}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition-all"
                                        >
                                          <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                                          <span>WhatsApp Guest</span>
                                        </a>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : isMotorbikeVendor ? (
                /* ========================================================================= */
                /* CAMGO MOTORBIKE & SCOOTER RENTALS (PAY TO REVEAL) & FLEET ENGINE          */
                /* ========================================================================= */
                (() => {
                  const relevantBikeBookings = motorbikeBookings.filter(
                    (b) =>
                      b.partnerId === activeVendor?.id ||
                      (activeVendor &&
                        b.partnerName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))
                  );
                  const todayStr = new Date().toISOString().split('T')[0];
                  const todaysPickups = relevantBikeBookings.filter(
                    (b) =>
                      (b.startDate === todayStr || b.status === 'active_rental') &&
                      (b.status === 'confirmed' || b.status === 'active_rental' || b.status === 'pending')
                  );
                  const balanceToCollectTotal = relevantBikeBookings
                    .filter((b) => b.status === 'confirmed' || b.status === 'pending' || b.status === 'active_rental')
                    .reduce((acc, b) => acc + (b.balanceToCollectRm ?? Math.max(0, b.totalRm - (b.lockInFeeRm ?? 20))), 0);
                  const depositsHeldTotal = relevantBikeBookings
                    .filter((b) => b.depositStatus !== 'refunded' && b.status !== 'cancelled')
                    .reduce((acc, b) => acc + (b.depositRm ?? 100), 0);

                  const vrSpecs = activeVendor?.sectorSpecifics?.vehicleRental;
                  const fleetUnits = vrSpecs?.fleetUnits || [];
                  const activeRentalCount = relevantBikeBookings.filter((b) => b.status === 'active_rental').length;
                  const maintenanceBookingCount = relevantBikeBookings.filter((b) => b.status === 'maintenance_required').length;
                  const unitReadyCount =
                    fleetUnits.length > 0
                      ? fleetUnits.filter((u) => u.status === 'available').length
                      : Math.max(0, (vrSpecs?.activeFleetCount ?? vrSpecs?.totalFleetSize ?? 8) - activeRentalCount);
                  const unitMaintCount =
                    fleetUnits.length > 0
                      ? fleetUnits.filter((u) => u.status === 'maintenance').length
                      : vrSpecs?.maintenanceCount ?? maintenanceBookingCount;

                  const liveAvail = vrSpecs?.realTimeAvailability || motorbikeFleetStatus || 'high';
                  const liveAvailLabel =
                    liveAvail === 'high'
                      ? 'Many Units Available'
                      : liveAvail === 'medium'
                      ? 'Moderate Availability'
                      : liveAvail === 'limited' || liveAvail === 'low'
                      ? 'Less Units Left'
                      : 'Zero Units Available';

                  const filteredBikeList = relevantBikeBookings.filter((b) => {
                    if (motorbikeFilterStatus === 'all') return true;
                    return b.status === motorbikeFilterStatus;
                  });

                  const slug = activeVendor
                    ? activeVendor.businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
                    : 'scooter-hub';

                  return (
                    <div className="space-y-6">
                      {/* Hero Engine Banner */}
                      <div className="p-5 rounded-2xl bg-gradient-to-r from-cyan-950/70 via-stone-900 to-emerald-950/70 border border-cyan-500/40 space-y-3.5 shadow-2xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                                <Lock className="w-3 h-3 text-cyan-400" />
                                Motorbike / Scooter (Pay to Reveal)
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                                <DollarSign className="w-3 h-3 text-amber-400" />
                                RM20 Lock-in + RM{vrSpecs?.depositConfig?.depositAmountRm ?? 100} Security Deposit
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                                  liveAvail === 'high'
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : liveAvail === 'medium'
                                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                    : liveAvail === 'limited' || liveAvail === 'low'
                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                }`}
                              >
                                {liveAvailLabel}
                              </span>
                            </div>
                            <h2 className="text-base sm:text-lg font-heading font-black text-white flex items-center gap-2">
                              <Bike className="w-5 h-5 text-cyan-400" />
                              <span>{activeVendor?.businessName} — Motorbike &amp; Scooter Rental Engine</span>
                            </h2>
                            <p className="text-xs text-stone-300 max-w-2xl mt-0.5">
                              Manage live motorbike, scooter, and micro-mobility reservations. Shop bay address and direct rider WhatsApp unlock upon RM20 CamGo lock-in confirmation, with handover balance and security deposit tracked at pick-up.
                            </p>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            <button
                              type="button"
                              onClick={() => setShowMinimalBikeOperatorView(true)}
                              className="px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-200 border border-white/10 hover:border-cyan-500/50 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                            >
                              <Eye className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Fleet Mobile View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowManualBikeBookingModal(true)}
                              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-cyan-950/60"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Record Walk-in / Manual Rental</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setMotorbikeBookings(firebaseService.getMotorbikeBookings())}
                              className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-white border border-stone-800 cursor-pointer"
                              title="Refresh fleet bookings"
                            >
                              <Clock className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Operator Public Fleet Link Bar */}
                        <div className="p-2.5 rounded-xl bg-stone-950/90 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs relative z-10">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-mono font-bold uppercase text-stone-400 shrink-0">Fleet Portal Link:</span>
                            <code className="text-[11px] font-mono text-cyan-300 truncate">
                              https://camgo.my/fleet/{slug}
                            </code>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(`https://camgo.my/fleet/${slug}`);
                                setCopiedBikeSlug(true);
                                setTimeout(() => setCopiedBikeSlug(false), 2500);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                            >
                              {copiedBikeSlug ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedBikeSlug ? 'Copied!' : 'Copy Link'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowMinimalBikeOperatorView(true)}
                              className="px-2.5 py-1 rounded-lg bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-600/50 text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Preview Fleet Screen</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* 1. FLEET & RENTAL TRANSPARENCY KPI CARDS */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <div className="p-4 rounded-2xl bg-stone-900 border border-cyan-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Today&apos;s Pick-ups &amp; Active</span>
                            <Bike className="w-4 h-4 text-cyan-400" />
                          </div>
                          <div className="text-2xl font-black text-white font-mono">
                            {todaysPickups.length} Rentals
                          </div>
                          <p className="text-[10px] text-stone-400">
                            {activeRentalCount} currently out on Cameron roads
                          </p>
                        </div>

                        <div className="p-4 rounded-2xl bg-stone-900 border border-amber-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Balance to Collect at Handover</span>
                            <DollarSign className="w-4 h-4 text-amber-400" />
                          </div>
                          <div className="text-2xl font-black text-amber-400 font-mono">
                            RM {balanceToCollectTotal}
                          </div>
                          <p className="text-[10px] text-stone-400">
                            Collected directly at key handover (Cash / DuitNow QR)
                          </p>
                        </div>

                        <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/30 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Security Deposits Tracked</span>
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                          </div>
                          <div className="text-2xl font-black text-emerald-400 font-mono">
                            RM {depositsHeldTotal}
                          </div>
                          <p className="text-[10px] text-stone-400">
                            Refundable rider security deposits + escrow lock-in
                          </p>
                        </div>

                        <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-1">
                          <div className="flex items-center justify-between text-stone-400 text-xs">
                            <span className="font-bold">Fleet Readiness &amp; Service</span>
                            <Wrench className="w-4 h-4 text-teal-400" />
                          </div>
                          <div className="text-2xl font-black text-teal-300 font-mono">
                            {unitReadyCount} Ready / {unitMaintCount} Maint
                          </div>
                          <p className="text-[10px] text-stone-400">
                            {vrSpecs?.serviceOptions?.deliveredToRenter !== false
                              ? 'Self-Collect & Hotel Delivery Active'
                              : 'Self-Collect at Shop Hub Only'}
                          </p>
                        </div>
                      </div>

                      {/* 2. FULFILLMENT, DURATION MODELS & CONFIRMATION MODE */}
                      <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                              <Zap className="w-4 h-4 text-cyan-400" />
                              <span>Motorbike Dispatch Mode &amp; Rental Workflow</span>
                            </h3>
                            <p className="text-[11px] text-stone-400">
                              Fulfillment ({vrSpecs?.serviceOptions?.selfCollect !== false ? 'Self-Collect' : ''}{vrSpecs?.serviceOptions?.selfCollect !== false && vrSpecs?.serviceOptions?.deliveredToRenter !== false ? ' & ' : ''}{vrSpecs?.serviceOptions?.deliveredToRenter !== false ? 'Delivered to Renter' : ''}) · Duration ({vrSpecs?.durationModels?.allowDays !== false ? 'Days' : ''}{vrSpecs?.durationModels?.allowDays !== false && vrSpecs?.durationModels?.allowHours !== false ? ' & ' : ''}{vrSpecs?.durationModels?.allowHours !== false ? 'Hours' : ''})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => triggerSectorModalForVendor('vehicle_equipment_rental')}
                            className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-300 border border-cyan-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Trigger Motorbikes &amp; Scooter Controls &amp; Live Modal</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div
                            onClick={() => setBikeBookingMode('instant')}
                            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                              bikeBookingMode === 'instant'
                                ? 'bg-cyan-950/40 border-cyan-500/60 ring-1 ring-cyan-500/30'
                                : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
                                <span className="font-bold text-xs text-white">Instant Fleet Dispatch (Confirmed Immediately)</span>
                              </div>
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                                Recommended
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-300 leading-relaxed">
                              Riders lock in a scooter slot via Pay-to-Reveal, receive digital Handover QR Voucher, and see your pickup hub or delivery ETA immediately.
                            </p>
                          </div>

                          <div
                            onClick={() => setBikeBookingMode('request')}
                            className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
                              bikeBookingMode === 'request'
                                ? 'bg-amber-950/40 border-amber-500/60 ring-1 ring-amber-500/30'
                                : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                                <span className="font-bold text-xs text-white">Operator Approval + Licence Check SLA</span>
                              </div>
                              <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                B2 / Full Licence
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-300 leading-relaxed">
                              Verify rider B2/Full motorcycle licence and delivery hotel address via WhatsApp before marking booking as Confirmed &amp; Active Rental.
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* 3. PAY-TO-REVEAL & RIDER ADD-ONS PREVIEW */}
                      <div className="p-4 sm:p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                              <Lock className="w-4 h-4 text-cyan-400" />
                              <span>Motorbike / Scooter Pay-to-Reveal &amp; Rider Bundle Preview</span>
                            </h3>
                            <p className="text-[11px] text-stone-400">
                              Exact shop bay address and fleet dispatch WhatsApp are masked until rider lock-in payment is confirmed.
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="p-4 rounded-xl bg-stone-950 border border-amber-500/30 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                                1. Public Fleet Listing (Before Lock-in)
                              </span>
                              <span className="text-[10px] text-rose-400 font-mono font-bold flex items-center gap-1">
                                <Lock className="w-3 h-3" /> Hub Locked
                              </span>
                            </div>
                            <div className="text-xs space-y-1.5 text-stone-300">
                              <div>
                                <span className="text-[10px] text-stone-500 block">Public Zone &amp; Fleet Status:</span>
                                <span className="font-mono font-bold text-white">
                                  Verified Scooter Fleet · {activeVendor?.township} ({liveAvailLabel})
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-stone-500 block">Pickup Bay &amp; Direct Phone:</span>
                                <span className="font-mono text-stone-400 italic bg-stone-900 px-2 py-0.5 rounded block">
                                  🔒 Hidden · Unlocks instantly with QR Handover Pass
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="p-4 rounded-xl bg-stone-950 border border-cyan-500/40 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 uppercase">
                                2. Unlocked Rider Handover Pass
                              </span>
                              <span className="text-[10px] text-emerald-400 font-mono font-bold flex items-center gap-1">
                                <Unlock className="w-3 h-3" /> Revealed
                              </span>
                            </div>
                            <div className="text-xs space-y-1.5 text-stone-300">
                              <div>
                                <span className="text-[10px] text-stone-500 block">Rental Operator &amp; Pickup Hub:</span>
                                <span className="font-bold text-white">{activeVendor?.businessName}</span>
                                <span className="font-mono text-cyan-300 text-[11px] block">
                                  {vrSpecs?.serviceOptions?.pickupHubAddress || activeVendor?.address}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-stone-500 block">Included Standard Gear &amp; Packages:</span>
                                <span className="font-mono text-emerald-300 text-[10px] block">
                                  🪖 2x SIRIM Helmets · 📱 Phone Mount · 🛡️ Deposit Tracked
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 4. LIVE MOTORBIKE & SCOOTER BOOKINGS & RESERVATIONS FEED */}
                      <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              <Clock className="w-4 h-4 text-cyan-400" />
                              <span>Incoming Motorbike &amp; Scooter Reservations</span>
                            </h3>
                            <p className="text-xs text-stone-400">
                              Track pick-up/drop-off schedules, rider details, deposits, and live unit status for {activeVendor?.businessName}.
                            </p>
                          </div>

                          {/* Rental Status Filter Pills */}
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
                            {[
                              { id: 'all', label: `All (${relevantBikeBookings.length})` },
                              { id: 'confirmed', label: 'Confirmed' },
                              { id: 'active_rental', label: 'Active Rental' },
                              { id: 'returned', label: 'Returned' },
                              { id: 'maintenance_required', label: 'Maintenance Required' },
                              { id: 'pending', label: 'Pending' },
                            ].map((flt) => (
                              <button
                                key={flt.id}
                                type="button"
                                onClick={() => setMotorbikeFilterStatus(flt.id as any)}
                                className={`shrink-0 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                                  motorbikeFilterStatus === flt.id
                                    ? 'bg-cyan-600 text-white shadow'
                                    : 'bg-stone-900 text-stone-400 hover:text-white'
                                }`}
                              >
                                {flt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {filteredBikeList.length === 0 ? (
                          <div className="p-8 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400 space-y-2.5">
                            <p>
                              No motorbike or scooter reservations found under &ldquo;{motorbikeFilterStatus.replace(/_/g, ' ')}&rdquo;.
                            </p>
                            <button
                              type="button"
                              onClick={() => setShowManualBikeBookingModal(true)}
                              className="px-3.5 py-2 rounded-xl bg-cyan-600/30 text-cyan-300 border border-cyan-500/40 font-bold hover:bg-cyan-600/50 cursor-pointer"
                            >
                              Record First Motorbike / Scooter Rental
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {filteredBikeList.map((booking) => {
                              const statusBadgeStyle =
                                booking.status === 'active_rental'
                                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                  : booking.status === 'confirmed'
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : booking.status === 'returned' || booking.status === 'completed'
                                  ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                                  : booking.status === 'maintenance_required'
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse';

                              const depositRmVal = booking.depositRm ?? vrSpecs?.depositConfig?.depositAmountRm ?? 100;
                              const lockInRmVal = booking.lockInFeeRm ?? 20;
                              const collectRmVal = booking.balanceToCollectRm ?? Math.max(0, booking.totalRm - lockInRmVal);

                              return (
                                <div
                                  key={booking.id}
                                  className="p-4 rounded-2xl border bg-stone-900/90 border-stone-800 hover:border-cyan-500/40 transition-all space-y-3"
                                >
                                  {/* Top Header: Rider, Bike Model, Booking Code & Status */}
                                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/5 pb-3">
                                    <div className="space-y-1">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-heading font-black text-white text-sm">
                                          {booking.renterName}
                                        </span>
                                        <span className="text-[11px] font-mono text-stone-400">
                                          ({booking.renterPhone})
                                        </span>
                                        <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-stone-800 text-cyan-300 border border-white/10">
                                          {booking.bookingCode || `#${booking.id.slice(-6).toUpperCase()}`}
                                        </span>
                                        {booking.unitPlateOrCode && (
                                          <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase bg-stone-950 text-stone-300 border border-stone-700">
                                            Plate: {booking.unitPlateOrCode}
                                          </span>
                                        )}
                                        <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${statusBadgeStyle}`}>
                                          {booking.status.replace(/_/g, ' ')}
                                        </span>
                                      </div>

                                      <div className="text-xs text-stone-300 flex items-center gap-2 flex-wrap">
                                        <span className="font-bold text-cyan-300 flex items-center gap-1">
                                          <Bike className="w-3.5 h-3.5" />
                                          {booking.packageName}
                                        </span>
                                        <span>•</span>
                                        <span className="text-stone-300">
                                          📅 {booking.startDate} ({booking.pickupTime}) → {booking.endDate}{' '}
                                          {booking.dropoffTime ? `(${booking.dropoffTime})` : ''}
                                        </span>
                                        <span>•</span>
                                        <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[10px] font-mono text-emerald-300">
                                          {booking.rentalDurationType === 'hours'
                                            ? `${booking.hours || 4} Hours Rental`
                                            : `${booking.days} Day(s) Rental`}
                                        </span>
                                      </div>

                                      <div className="text-[11px] text-stone-400 flex items-center gap-2 flex-wrap">
                                        <span className="inline-flex items-center gap-1 text-teal-300 font-semibold">
                                          <Truck className="w-3 h-3" />
                                          {booking.fulfillmentMethod === 'delivered'
                                            ? `Delivered to Renter (${booking.deliveryAddressOrHotel || booking.pickupTownship})`
                                            : `Self-Collect (${booking.pickupLocation || booking.pickupTownship})`}
                                        </span>
                                        {booking.dropoffLocation && (
                                          <>
                                            <span>•</span>
                                            <span>Drop-off: {booking.dropoffLocation}</span>
                                          </>
                                        )}
                                      </div>
                                    </div>

                                    {/* Financials & Security Deposit Tracking */}
                                    <div className="text-left sm:text-right shrink-0 space-y-0.5">
                                      <div className="text-xs font-mono font-bold text-white">
                                        Rental Total: RM {booking.totalRm}
                                      </div>
                                      <div className="text-[11px] font-mono text-amber-300 font-bold">
                                        Balance at Handover: RM {collectRmVal}
                                      </div>
                                      <div className="flex items-center sm:justify-end gap-1.5 pt-1">
                                        <span className="text-[10px] font-mono text-stone-400">
                                          Deposit RM{depositRmVal}:
                                        </span>
                                        <select
                                          value={booking.depositStatus || 'pending'}
                                          onChange={(e) =>
                                            handleUpdateMotorbikeBookingStatus(booking, booking.status, {
                                              depositStatus: e.target.value as 'paid' | 'pending' | 'refunded',
                                              isUnlocked: e.target.value === 'paid',
                                            })
                                          }
                                          className="px-2 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] font-bold text-emerald-300 cursor-pointer"
                                        >
                                          <option value="paid">Deposit Paid</option>
                                          <option value="pending">Deposit Pending</option>
                                          <option value="refunded">Deposit Refunded</option>
                                        </select>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Add-ons / Helmets / Gear & Documents */}
                                  <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                    {booking.quantity && booking.quantity > 1 && (
                                      <span className="px-2 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-500/40 text-cyan-200 font-bold">
                                        ×{booking.quantity} Units
                                      </span>
                                    )}
                                    {booking.customPackageLabel && (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/40 text-amber-200 font-bold">
                                        {booking.customPackageLabel}
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-stone-300">
                                      🪖 {booking.helmetsAddon} Helmet(s)
                                    </span>
                                    {booking.childrenHelmetRequested && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold">
                                        👶 Children&apos;s Helmet Requested
                                      </span>
                                    )}
                                    {booking.raincoatRequested && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold">
                                        🧥 Waterproof Raincoat Requested
                                      </span>
                                    )}
                                    {booking.includePhoneMount && (
                                      <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-stone-300">
                                        📱 Phone Mount Included
                                      </span>
                                    )}
                                    {booking.insuranceTier && (
                                      <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-cyan-300">
                                        🛡️ {booking.insuranceTier}
                                      </span>
                                    )}
                                    {booking.paymentGateway && (
                                      <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-700 text-emerald-300 font-mono uppercase">
                                        💳 {booking.paymentGateway}
                                        {booking.paymentReference ? ` • ${booking.paymentReference}` : ''}
                                      </span>
                                    )}
                                    {safeExternalUrl(booking.licenseDocUrl) && (
                                      <a
                                        href={safeExternalUrl(booking.licenseDocUrl)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2 py-0.5 rounded-full bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-cyan-200 font-bold"
                                      >
                                        📄 View License/IC
                                      </a>
                                    )}
                                    {safeExternalUrl(booking.paymentProofUrl) && (
                                      <a
                                        href={safeExternalUrl(booking.paymentProofUrl)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2 py-0.5 rounded-full bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 font-bold"
                                      >
                                        🧾 View Payment Proof
                                      </a>
                                    )}
                                  </div>

                                  {/* Rental Status Lifecycle Controls */}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {(
                                        [
                                          { id: 'confirmed', label: 'Confirmed' },
                                          { id: 'active_rental', label: 'Active Rental' },
                                          { id: 'returned', label: 'Returned' },
                                          { id: 'maintenance_required', label: 'Maintenance Required' },
                                        ] as Array<{ id: MotorbikeBookingStatus; label: string }>
                                      ).map((st) => (
                                        <button
                                          key={st.id}
                                          type="button"
                                          onClick={() => handleUpdateMotorbikeBookingStatus(booking, st.id)}
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                                            booking.status === st.id
                                              ? st.id === 'maintenance_required'
                                                ? 'bg-rose-600 text-white border-rose-400 shadow'
                                                : st.id === 'active_rental'
                                                ? 'bg-cyan-600 text-white border-cyan-400 shadow'
                                                : 'bg-emerald-600 text-white border-emerald-400 shadow'
                                              : 'bg-stone-950 text-stone-400 border-stone-800 hover:text-white'
                                          }`}
                                        >
                                          {st.label}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedBikeBookingForVoucher(booking)}
                                        className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/5"
                                      >
                                        <QrCode className="w-3.5 h-3.5 text-cyan-400" />
                                        <span>Handover QR</span>
                                      </button>

                                      <a
                                        href={`https://wa.me/${booking.renterPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                                          `Salam ${booking.renterName}! This is ${booking.partnerName} regarding your CamGo Motorbike Rental (${booking.packageName}) for ${booking.startDate} @ ${booking.pickupTime}. Status: ${booking.status.replace(/_/g, ' ').toUpperCase()}.`
                                        )}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition-all"
                                      >
                                        <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>WhatsApp Rider</span>
                                      </a>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* ========================================================================= */
                /* DEFAULT NON-ACCOMMODATION / NON-MOTORBIKE ORDERS & RESERVATIONS           */
                /* ========================================================================= */
                <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-emerald-400" />
                      Incoming Orders &amp; Reservations
                    </h3>
                    <button
                      onClick={() => setMotorbikeBookings(firebaseService.getMotorbikeBookings())}
                      className="text-xs font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      Refresh Bookings
                    </button>
                  </div>
                  <div className="space-y-2">
                    {motorbikeBookings
                      .filter((b) => b.partnerId === activeVendor?.id || (activeVendor && b.partnerName.toLowerCase().includes(activeVendor.businessName.toLowerCase())))
                      .map((booking) => (
                        <div key={booking.id} className="p-3.5 rounded-xl bg-stone-900 border border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white block">{booking.renterName}</span>
                              <span className="text-[10px] text-stone-400 font-mono">({booking.renterPhone})</span>
                            </div>
                            <span className="text-[11px] text-emerald-300 font-medium">
                              {booking.packageName} • {booking.startDate} to {booking.endDate} ({booking.pickupTownship})
                            </span>
                          </div>
                          <div className="flex items-center gap-3 self-end sm:self-auto">
                            <div className="text-right">
                              <span className="text-emerald-400 font-mono font-bold block">RM {booking.totalRm}</span>
                              <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${booking.status === 'pending' ? 'bg-amber-900/60 text-amber-300 border border-amber-500/30' : 'bg-emerald-900/60 text-emerald-300 border border-emerald-500/30'}`}>
                                {booking.status}
                              </span>
                            </div>
                            <a
                              href={`https://wa.me/${booking.renterPhone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                                `Salam ${booking.renterName}! This is ${booking.partnerName}. Your booking #${booking.id} for ${booking.packageName} is CONFIRMED!`
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        </div>
                      ))}
                    {motorbikeBookings.filter((b) => b.partnerId === activeVendor?.id || (activeVendor && b.partnerName.toLowerCase().includes(activeVendor.businessName.toLowerCase()))).length === 0 && (
                      <div className="p-8 rounded-2xl bg-stone-900/50 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                        No incoming {activeSector.itemNoun.toLowerCase()} reservations or orders recorded for {activeVendor?.businessName || 'this business'}.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Sticky Mobile Bottom Save Changes Bar when unsaved changes exist */}
        {hasUnsavedChanges && activeTab === 'directory' && activeVendor && (
          <div className="md:hidden shrink-0 px-4 py-3 bg-[#08130f]/95 border-t border-white/10 backdrop-blur-md flex items-center justify-between gap-3 z-20">
            <span className="text-xs font-medium text-amber-300 truncate">Unsaved changes</span>
            <button
              type="button"
              onClick={() => void handleSaveActiveVendor()}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Changes</span>
            </button>
          </div>
        )}
      </div>
      </>
      )}

      {/* ADD LISTING MODAL */}
      {addListingModalElement}

      {/* CREATE VOUCHER MODAL */}
      <AnimatePresence>
        {showVoucherModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-900 border border-emerald-500/30 rounded-2xl p-6 text-stone-100 space-y-4">
              <h3 className="font-bold text-base text-white">Create Digital Discount Voucher</h3>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Voucher Title</label>
                <input
                  type="text"
                  value={voucherTitle}
                  onChange={(e) => setVoucherTitle(e.target.value)}
                  placeholder="e.g. 15% Off Weekday Steamboat Meal"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Promo Code</label>
                <input
                  type="text"
                  value={voucherCode}
                  onChange={(e) => setVoucherCode(e.target.value)}
                  placeholder="CAMGO15"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white font-mono uppercase"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowVoucherModal(false)}
                  className="flex-1 py-2 rounded-xl bg-stone-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateVoucher}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white cursor-pointer hover:bg-emerald-500"
                >
                  Publish Voucher
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* CREATE EVENT MODAL */}
      <AnimatePresence>
        {showEventModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-900 border border-emerald-500/30 rounded-2xl p-6 text-stone-100 space-y-4">
              <h3 className="font-bold text-base text-white">Publish Highland Event</h3>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Event Title</label>
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="e.g. Strawberry Jam Making Workshop"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-stone-300 mb-1">Date</label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-300 mb-1">Time</label>
                  <input
                    type="text"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    placeholder="10:00 AM - 12:00 PM"
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Description</label>
                <textarea
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowEventModal(false)}
                  className="flex-1 py-2 rounded-xl bg-stone-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateEvent}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white cursor-pointer hover:bg-emerald-500"
                >
                  Publish to Events Feed
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* INVITE STAFF MODAL */}
      <AnimatePresence>
        {showStaffModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-900 border border-emerald-500/30 rounded-2xl p-6 text-stone-100 space-y-4">
              <h3 className="font-bold text-base text-white">Invite Team Member</h3>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Full Name</label>
                <input
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Nurul Huda"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Email Address</label>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="huda@cameronstrawberries.my"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-300 mb-1">Role Permission</label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-white"
                >
                  <option value="receptionist">Receptionist (Can update status &amp; hours)</option>
                  <option value="manager">Manager (Full operational access)</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowStaffModal(false)}
                  className="flex-1 py-2 rounded-xl bg-stone-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddStaff}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 text-xs font-semibold text-white cursor-pointer hover:bg-emerald-500"
                >
                  Send Staff Invite
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* TAX INVOICE MODAL */}
      <AnimatePresence>
        {showInvoiceModal && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-white text-stone-900 rounded-3xl p-8 space-y-4 shadow-2xl relative">
              <button
                onClick={() => setShowInvoiceModal(false)}
                className="absolute top-4 right-4 p-2 rounded-full hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5 text-stone-600" />
              </button>

              <div className="border-b pb-4 flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-black font-heading text-emerald-800">CAMGO HIGHLAND MEDIA</h2>
                  <p className="text-xs text-stone-500">Official SST Tax Invoice &amp; Receipt</p>
                </div>
                <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded font-mono font-bold text-xs">
                  PAID
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-stone-400 block">Billed To:</span>
                  <span className="font-bold block">{activeVendor?.businessName}</span>
                  <span>{activeVendor?.address}</span>
                  <span className="block font-mono text-stone-500">SSM: {activeVendor?.ssmNumber}</span>
                </div>
                <div>
                  <span className="text-stone-400 block">Invoice Details:</span>
                  <span className="font-mono block">INV-2025-0892</span>
                  <span>Date: Oct 25, 2025</span>
                  <span>Payment: FPX Online Banking</span>
                </div>
              </div>

              <table className="w-full text-xs text-left border-t border-b py-2">
                <thead>
                  <tr className="border-b text-stone-500">
                    <th className="py-2">Description</th>
                    <th className="py-2 text-right">Amount (MYR)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-2">CamGo Pro Vendor Subscription (Annual Plan)</td>
                    <td className="py-2 text-right font-mono font-bold">RM 468.00</td>
                  </tr>
                  <tr>
                    <td className="py-2 text-stone-500">SST Service Tax (8%)</td>
                    <td className="py-2 text-right font-mono">RM 37.44</td>
                  </tr>
                </tbody>
              </table>

              <div className="flex justify-between items-center text-sm font-bold pt-2">
                <span>Total Paid:</span>
                <span className="text-emerald-800 font-mono text-lg">RM 505.44</span>
              </div>

              <button
                onClick={() => {
                  window.print();
                }}
                className="w-full py-2.5 rounded-xl bg-stone-900 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Print / Save PDF Tax Receipt</span>
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* SECTOR EVALUATION MODAL: F&B / Restaurant / Café */}
      <AnimatePresence>
        {sectorModalType === 'fnb' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-amber-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <Utensils className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">F&amp;B / Restaurant / Café Controls</h3>
                    <p className="text-[11px] text-stone-400">Dietary Certifications &amp; Parking Alerts for {activeVendor?.businessName}</p>
                  </div>
                </div>
                <button onClick={() => setSectorModalType(null)} className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Dietary Certifications */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-amber-300 block">Dietary &amp; Kitchen Certifications</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { id: 'halal_certified', label: 'JAKIM / Official Halal Certified' },
                    { id: 'muslim_owned', label: '100% Muslim-Owned Kitchen' },
                    { id: 'pork_free', label: 'Pork-Free & Alcohol-Free' },
                    { id: 'vegetarian_friendly', label: '100% Vegetarian / Vegan Options' },
                  ].map((tag) => {
                    const hasTag = activeVendor?.dietaryTags?.includes(tag.id as any);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={async () => {
                          if (!activeVendor) return;
                          const currentTags = activeVendor.dietaryTags || [];
                          const newTags = hasTag ? currentTags.filter(t => t !== tag.id) : [...currentTags, tag.id as any];
                          const updated = { ...activeVendor, dietaryTags: newTags, updatedAt: new Date().toISOString() };
                          setActiveVendor(updated);
                          await firebaseService.saveVendorListing(updated);
                        }}
                        className={`px-3 py-2 rounded-xl text-left font-semibold flex items-center justify-between border transition-all cursor-pointer ${
                          hasTag
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <span className="text-[11px]">{tag.label}</span>
                        {hasTag ? <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <Plus className="w-3.5 h-3.5 text-stone-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Live Kitchen / DIY Status */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-amber-300 block">Live Kitchen &amp; DIY Status</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'picking_open', label: 'Kitchen & DIY Open' },
                    { id: 'farm_open_no_picking', label: 'Kitchen Open, Limited DIY' },
                    { id: 'closed_season', label: 'Closed Off-Season' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleHarvestStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        diyHarvestStatus === st.id
                          ? 'bg-amber-500 text-stone-950 font-black border-amber-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Parking & Traffic Alert */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-amber-300 block">Parking &amp; Choke Point Alert</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'private_available', label: 'Private Parking' },
                    { id: 'street_busy', label: 'Public Parking' },
                    { id: 'valet_only', label: 'Valet / Shuttle' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleParkingStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        parkingStatus === st.id
                          ? 'bg-amber-500 text-stone-950 font-black border-amber-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={async () => {
                  if (activeVendor) await handleSaveActiveVendor();
                  setSectorModalType(null);
                }}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-black text-xs cursor-pointer shadow-lg transition-colors"
              >
                Sync &amp; Update CamGo Directories &amp; Live Map
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* SECTOR EVALUATION MODAL: Guesthouse / Chalet / Hotel */}
      <AnimatePresence>
        {sectorModalType === 'hotel' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-teal-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/30">
                    <Home className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">Guesthouse / Chalet / Hotel Controls</h3>
                    <p className="text-[11px] text-stone-400">Operating Status, Parking &amp; Room Vacancies for {activeVendor?.businessName}</p>
                  </div>
                </div>
                <button onClick={() => setSectorModalType(null)} className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Operating Status */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-teal-300 block">Overall Stay Operating Status</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'open', label: 'Normal Operations' },
                    { id: 'busy_peak_wait', label: 'High Season Peak' },
                    { id: 'closed_roadworks', label: 'Maintenance / Closed' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleRealTimeStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        realTimeStatus === st.id
                          ? 'bg-teal-500 text-stone-950 font-black border-teal-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Guest Parking Availability */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-teal-300 block">Guest Parking Status</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'private_available', label: 'Dedicated Guest Parking' },
                    { id: 'street_busy', label: 'Public Parking' },
                    { id: 'valet_only', label: 'Valet / Off-site Shuttle' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleParkingStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        parkingStatus === st.id
                          ? 'bg-teal-500 text-stone-950 font-black border-teal-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Room Availability & Vacancies */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-teal-300 block">Room Vacancy &amp; Booking Status</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'rooms_available', label: 'Rooms Available Today' },
                    { id: 'limited_units', label: 'Limited Units Left' },
                    { id: 'fully_booked', label: 'Fully Booked / Sold Out' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleRoomAvailability(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        roomAvailabilityStatus === st.id
                          ? 'bg-teal-500 text-stone-950 font-black border-teal-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Unit-Level Availability Calendar & Optional iCal Sync */}
              {(() => {
                const accomUnits = activeVendor?.sectorSpecifics?.accommodation?.units || [];
                const unitCodes = Array.from(
                  new Set(
                    accomUnits
                      .map((u, idx) => normalizeUnitCode(u.unitCode || `CH-${idx + 1}`))
                      .filter(Boolean)
                  )
                );
                const selectedFromVendor = normalizeUnitCode(
                  accomUnits.find(
                    (u) => u.id === activeVendor?.sectorSpecifics?.accommodation?.selectedUnitId
                  )?.unitCode
                );
                const fallbackUnitCode = selectedFromVendor || unitCodes[0] || 'CH-1';
                const normalizedSelectedCalendar = normalizeUnitCode(selectedCalendarUnitCode);
                const activeUnitCode =
                  normalizedSelectedCalendar && unitCodes.includes(normalizedSelectedCalendar)
                    ? normalizedSelectedCalendar
                    : fallbackUnitCode;
                const ownerUid = currentUser?.uid || activeVendor?.ownerUid || '';

                return (
                  <div className="space-y-2.5 pt-2 border-t border-stone-800">
                    {unitCodes.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-stone-400 mr-1">Edit Unit:</span>
                        {unitCodes.map((code) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setSelectedCalendarUnitCode(code)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              activeUnitCode === code
                                ? 'bg-teal-500 text-stone-950 border-teal-400'
                                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-teal-500/40'
                            }`}
                          >
                            {code}
                          </button>
                        ))}
                      </div>
                    )}
                    <VendorAvailabilityEditor
                      db={db}
                      auth={auth}
                      unitCode={activeUnitCode}
                      vendorId={ownerUid}
                    />
                  </div>
                );
              })()}

              <button
                onClick={async () => {
                  if (activeVendor) await handleSaveActiveVendor();
                  setSectorModalType(null);
                }}
                className="w-full py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-stone-950 font-black text-xs cursor-pointer shadow-lg transition-colors"
              >
                Sync &amp; Update CamGo Directories &amp; Live Map
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* SECTOR EVALUATION MODAL: Motorbikes, Scooters & Rental Equipment */}
      <AnimatePresence>
        {sectorModalType === 'vehicle' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-cyan-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                    <Bike className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">
                      {isMotorbikeVendor ? 'Motorbikes & Scooter Controls & Live Modal' : 'Rental & Equipment Inventory Controls'}
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      Live Fleet Status, Fulfillment &amp; Duration Controls for {activeVendor?.businessName}
                    </p>
                  </div>
                </div>
                <button onClick={() => setSectorModalType(null)} className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Operating Status */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-cyan-300 block">Rental Operating Status</label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    { id: 'open', label: 'Open for Bookings Today' },
                    { id: 'closed_roadworks', label: 'Maintenance / Closed' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleRealTimeStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        realTimeStatus === st.id
                          ? 'bg-cyan-500 text-stone-950 font-black border-cyan-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Live Fleet Availability Status (Many / Moderate / Less / Zero) */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-cyan-300 block">Live Availability Status</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {[
                    { id: 'high', label: 'Many Units' },
                    { id: 'medium', label: 'Moderate' },
                    { id: 'limited', label: 'Less Units Left' },
                    { id: 'sold_out', label: 'Zero Units' },
                  ].map((st) => {
                    const currentAvail =
                      activeVendor?.sectorSpecifics?.vehicleRental?.realTimeAvailability || motorbikeFleetStatus;
                    const isMatched =
                      currentAvail === st.id || (st.id === 'limited' && currentAvail === 'low');
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={async () => {
                          setMotorbikeFleetStatus(st.id as any);
                          if (activeVendor) {
                            const updated = {
                              ...activeVendor,
                              motorbikeFleetStatus: st.id as any,
                              sectorSpecifics: {
                                ...activeVendor.sectorSpecifics,
                                vehicleRental: {
                                  ...activeVendor.sectorSpecifics?.vehicleRental,
                                  realTimeAvailability: st.id as any,
                                },
                              },
                              updatedAt: new Date().toISOString(),
                            };
                            setActiveVendor(updated);
                            await firebaseService.saveVendorListing(updated);
                          }
                        }}
                        className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                          isMatched
                            ? 'bg-cyan-500 text-stone-950 font-black border-cyan-400 shadow'
                            : 'bg-stone-950 border-stone-800 text-stone-400'
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Fulfillment Options & Rental Duration Quick Toggles */}
              {activeVendor && (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                    <span className="text-[11px] font-bold text-cyan-300 block">Fulfillment Options</span>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.selfCollect !== false;
                          setActiveVendor({
                            ...activeVendor,
                            sectorSpecifics: {
                              ...activeVendor.sectorSpecifics,
                              vehicleRental: {
                                ...activeVendor.sectorSpecifics?.vehicleRental,
                                serviceOptions: {
                                  ...activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions,
                                  selfCollect: !cur,
                                },
                              },
                            },
                          });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border text-left cursor-pointer ${
                          activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.selfCollect !== false
                            ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-stone-900 text-stone-500 border-stone-800'
                        }`}
                      >
                        {activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.selfCollect !== false ? '✓ ' : ''}
                        Self-Collect at Shop
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.deliveredToRenter !== false;
                          setActiveVendor({
                            ...activeVendor,
                            sectorSpecifics: {
                              ...activeVendor.sectorSpecifics,
                              vehicleRental: {
                                ...activeVendor.sectorSpecifics?.vehicleRental,
                                serviceOptions: {
                                  ...activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions,
                                  deliveredToRenter: !cur,
                                },
                              },
                            },
                          });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border text-left cursor-pointer ${
                          activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.deliveredToRenter !== false
                            ? 'bg-cyan-600/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-stone-900 text-stone-500 border-stone-800'
                        }`}
                      >
                        {activeVendor.sectorSpecifics?.vehicleRental?.serviceOptions?.deliveredToRenter !== false ? '✓ ' : ''}
                        Delivered to Renter
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-2">
                    <span className="text-[11px] font-bold text-cyan-300 block">Duration Models</span>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const cur = activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowDays !== false;
                          setActiveVendor({
                            ...activeVendor,
                            sectorSpecifics: {
                              ...activeVendor.sectorSpecifics,
                              vehicleRental: {
                                ...activeVendor.sectorSpecifics?.vehicleRental,
                                durationModels: {
                                  ...activeVendor.sectorSpecifics?.vehicleRental?.durationModels,
                                  allowDays: !cur,
                                },
                              },
                            },
                          });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border text-left cursor-pointer ${
                          activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowDays !== false
                            ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-stone-900 text-stone-500 border-stone-800'
                        }`}
                      >
                        {activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowDays !== false ? '✓ ' : ''}
                        Rental by Days
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cur = activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowHours !== false;
                          setActiveVendor({
                            ...activeVendor,
                            sectorSpecifics: {
                              ...activeVendor.sectorSpecifics,
                              vehicleRental: {
                                ...activeVendor.sectorSpecifics?.vehicleRental,
                                durationModels: {
                                  ...activeVendor.sectorSpecifics?.vehicleRental?.durationModels,
                                  allowHours: !cur,
                                },
                              },
                            },
                          });
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border text-left cursor-pointer ${
                          activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowHours !== false
                            ? 'bg-cyan-600/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-stone-900 text-stone-500 border-stone-800'
                        }`}
                      >
                        {activeVendor.sectorSpecifics?.vehicleRental?.durationModels?.allowHours !== false ? '✓ ' : ''}
                        Rental by Hours
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <button
                onClick={async () => {
                  if (activeVendor) await handleSaveActiveVendor();
                  setSectorModalType(null);
                }}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-stone-950 font-black text-xs cursor-pointer shadow-lg transition-colors"
              >
                {isMotorbikeVendor
                  ? 'Sync & Update Motorbike Marketplace & Live Map'
                  : 'Sync & Update Rental Directory & Live Map'}
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* SECTOR EVALUATION MODAL: Retail / Services / Agritourism & Tours (Sector-Isolated) */}
      <AnimatePresence>
        {sectorModalType === 'general' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <SectorIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">
                      {activeSector.shortName} Live Status Controls
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      Context-aware status controls for {activeVendor?.businessName}
                    </p>
                  </div>
                </div>
                <button onClick={() => setSectorModalType(null)} className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Operating Status */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-emerald-300 block">Operating Status</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'open', label: 'Open Now' },
                    { id: 'busy_peak_wait', label: 'Peak Queue / Busy' },
                    { id: 'closed_roadworks', label: 'Temporarily Closed' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleRealTimeStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        realTimeStatus === st.id
                          ? 'bg-emerald-500 text-stone-950 font-black border-emerald-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* DIY Harvest (Strictly shown for Agritourism vendors only) */}
              {activeSectorKey === 'agritourism' && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-emerald-300 block">DIY Fruit Picking &amp; Farm Harvest Status</label>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {[
                      { id: 'picking_open', label: 'Picking Open' },
                      { id: 'farm_open_no_picking', label: 'Farm Open (No DIY)' },
                      { id: 'closed_season', label: 'Off-Season' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleToggleHarvestStatus(st.id as any)}
                        className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                          diyHarvestStatus === st.id
                            ? 'bg-emerald-500 text-stone-950 font-black border-emerald-400 shadow'
                            : 'bg-stone-950 border-stone-800 text-stone-400'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Customer Parking */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-emerald-300 block">Customer Parking Availability</label>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { id: 'private_available', label: 'Private Parking' },
                    { id: 'street_busy', label: 'Public / Street Parking' },
                    { id: 'valet_only', label: 'Shuttle / Drop-off' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleToggleParkingStatus(st.id as any)}
                      className={`p-2 rounded-xl font-bold text-[11px] text-center border transition-all cursor-pointer ${
                        parkingStatus === st.id
                          ? 'bg-emerald-500 text-stone-950 font-black border-emerald-400 shadow'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={async () => {
                  if (activeVendor) await handleSaveActiveVendor();
                  setSectorModalType(null);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs cursor-pointer shadow-lg transition-colors"
              >
                Sync &amp; Update CamGo Directories &amp; Live Map
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ACCOMMODATION MODAL 1: PAY-TO-REVEAL VOUCHER & CHECK-IN MODAL */}
      <AnimatePresence>
        {selectedBookingForVoucher && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto no-scrollbar">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-base text-white">CamGo Verified Homestay Voucher</h3>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-black text-emerald-400 uppercase">
                        {selectedBookingForVoucher.isUnlocked ? 'Unlocked & Verified' : 'Locked'}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-400">Booking Code: <span className="font-mono text-emerald-400 font-bold">{selectedBookingForVoucher.bookingCode}</span></p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedBookingForVoucher(null)}
                  className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* QR Voucher Visual */}
              <div className="bg-stone-950 border border-emerald-500/30 rounded-2xl p-5 text-center space-y-3">
                <p className="text-xs text-stone-400 font-medium">Scan Upon Arrival to Verify Booking &amp; Hand Over Keys</p>
                {safeSrc(voucherQrDataUrl) ? (
                  <div className="inline-block p-3 bg-white rounded-2xl shadow-xl">
                    <img src={safeSrc(voucherQrDataUrl)} alt="Voucher QR Code" className="w-44 h-44 object-contain" />
                  </div>
                ) : (
                  <div className="w-44 h-44 mx-auto bg-stone-800 rounded-2xl flex items-center justify-center text-xs text-stone-500">
                    Generating QR...
                  </div>
                )}
                <div className="font-mono text-xs font-bold text-emerald-400 tracking-wider">
                  VOUCHER ID: {selectedBookingForVoucher.qrVoucherCode || selectedBookingForVoucher.bookingCode}
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Deposit RM30 Locked via {selectedBookingForVoucher.paymentGateway || 'Billplz FPX'}
                </div>
              </div>

              {/* Unlocked Details */}
              <div className="bg-stone-950/70 border border-stone-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-stone-800">
                  <span className="text-xs text-stone-400 font-semibold">Listing Details:</span>
                  <span className="text-xs text-stone-300 font-bold">{selectedBookingForVoucher.maskedTitle}</span>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-stone-400 block font-semibold">Stay Location &amp; Payment Verification:</span>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-200 font-medium flex items-center justify-between gap-2">
                    <span className="truncate">
                      {selectedBookingForVoucher.township || activeVendor?.township || 'Cameron Highlands'} · {selectedBookingForVoucher.paymentReference ? `Ref: ${selectedBookingForVoucher.paymentReference}` : 'RM30 Deposit Verified'}
                    </span>
                    {safeExternalUrl(selectedBookingForVoucher.paymentProofUrl) && (
                      <a
                        href={safeExternalUrl(selectedBookingForVoucher.paymentProofUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 rounded-lg bg-emerald-600/20 text-emerald-300 text-[10px] font-bold shrink-0 hover:bg-emerald-600/30"
                      >
                        View Proof
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 space-y-0.5">
                    <span className="text-[10px] text-stone-400 uppercase font-bold block">Guest Details</span>
                    <p className="font-bold text-white truncate">{selectedBookingForVoucher.customerName || selectedBookingForVoucher.guestName}</p>
                    <p className="text-stone-300 text-[11px]">{selectedBookingForVoucher.customerPhone || selectedBookingForVoucher.guestPhone}</p>
                    {selectedBookingForVoucher.vehiclePlateNumber && (
                      <p className="text-amber-300 font-mono text-[10px] font-bold">
                        Plate: {selectedBookingForVoucher.vehiclePlateNumber}
                      </p>
                    )}
                    {selectedBookingForVoucher.numberOfGuests && (
                      <p className="text-teal-300 text-[10px] font-bold">
                        Guests: {selectedBookingForVoucher.numberOfGuests}
                      </p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 space-y-0.5">
                    <span className="text-[10px] text-stone-400 uppercase font-bold block">Host Contact</span>
                    <p className="font-bold text-emerald-400 truncate">{selectedBookingForVoucher.ownerPhone || selectedBookingForVoucher.hostPhone || activeVendor?.contactPhone || '+60123456789'}</p>
                    <a
                      href={`https://wa.me/${((selectedBookingForVoucher.customerPhone || selectedBookingForVoucher.guestPhone) || '').replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${selectedBookingForVoucher.customerName || selectedBookingForVoucher.guestName}, welcome to ${activeVendor?.businessName || 'our homestay'} in Cameron Highlands! Regarding booking ${selectedBookingForVoucher.bookingCode}:`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-semibold"
                    >
                      WhatsApp Guest <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Dates & Financials */}
                <div className="grid grid-cols-3 gap-2 text-center pt-2">
                  <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase block font-semibold">Check-In</span>
                    <span className="text-xs font-bold text-white">{selectedBookingForVoucher.checkInDate}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase block font-semibold">Check-Out</span>
                    <span className="text-xs font-bold text-white">{selectedBookingForVoucher.checkOutDate}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                    <span className="text-[10px] text-amber-400 uppercase block font-bold">Collect at Door</span>
                    <span className="text-xs font-black text-amber-300">RM {selectedBookingForVoucher.balanceToCollect}</span>
                  </div>
                </div>

                {/* Bundled Perks */}
                {selectedBookingForVoucher.bundledPerks && selectedBookingForVoucher.bundledPerks.length > 0 && (
                  <div className="pt-2 border-t border-stone-800">
                    <span className="text-[11px] text-purple-300 font-bold block mb-1">🎁 CamGo Exclusive Bundled Perks:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedBookingForVoucher.bundledPerks.map((p, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-300 border border-purple-500/20 text-[10px] font-medium">
                          ✓ {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    downloadOfficialInvoicePdf({
                      booking: selectedBookingForVoucher,
                      checkInWindow: activeVendor?.sectorSpecifics?.accommodation?.checkInWindow || '15:00',
                      checkOutWindow: activeVendor?.sectorSpecifics?.accommodation?.checkOutWindow || '12:00',
                    })
                  }
                  className="px-3.5 py-2.5 rounded-xl bg-teal-600/20 hover:bg-teal-600/35 border border-teal-500/40 text-teal-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Download PDF Invoice</span>
                </button>
                {selectedBookingForVoucher.status !== 'checked_in' && (
                  <button
                    onClick={async () => {
                      await firebaseService.updateAccommodationBookingStatus(selectedBookingForVoucher.id, 'checked_in');
                      if (activeVendor) {
                        setAccommodationBookings(firebaseService.getAccommodationBookings(activeVendor.id));
                      }
                      setSelectedBookingForVoucher(null);
                      setSaveNotification(`Marked ${selectedBookingForVoucher.bookingCode} as Checked In!`);
                      setTimeout(() => setSaveNotification(null), 3000);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm Handover &amp; Checked In
                  </button>
                )}
                <button
                  onClick={() => setSelectedBookingForVoucher(null)}
                  className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ACCOMMODATION MODAL 2: MINIMALIST OWNER TRANSPARENCY DASHBOARD (camgo.my/owner/[slug]) */}
      <AnimatePresence>
        {showMinimalOwnerView && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-950 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-6 shadow-2xl relative max-h-[92vh] overflow-y-auto no-scrollbar">
              {/* Header simulation */}
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <h3 className="font-black text-sm text-white uppercase tracking-wider">CamGo Owner Express</h3>
                  </div>
                  <p className="text-[11px] font-mono text-emerald-400 mt-0.5 truncate">
                    camgo.my/owner/{(activeVendor?.businessName || 'your-property').toLowerCase().replace(/\s+/g, '-')}
                  </p>
                </div>
                <button
                  onClick={() => setShowMinimalOwnerView(false)}
                  className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Host welcome */}
              <div className="bg-stone-900/80 border border-stone-800 rounded-2xl p-4">
                <p className="text-xs text-stone-400">Welcome Back,</p>
                <h4 className="text-lg font-black text-white">{activeVendor?.businessName || 'Your Property'}</h4>
                <p className="text-[11px] text-stone-400 mt-1">
                  Cameron Highlands · Simplified Host Portal (Zero Clutter)
                </p>
              </div>

              {/* 2 Core Metrics */}
              <div className="grid grid-cols-2 gap-3">
                {/* Metric 1: Today's Bookings */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/60 to-stone-900 border border-emerald-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-emerald-400 tracking-wider">Today&apos;s Arrivals</span>
                    <Calendar className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-3xl font-black text-white">
                    {accommodationBookings.filter((b) => b.status === 'confirmed' || b.status === 'checked_in').length}
                  </div>
                  <p className="text-[10px] text-stone-400">Locked via RM30 deposit</p>
                </div>

                {/* Metric 2: Pending Cash to Collect at Door */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-950/60 to-stone-900 border border-amber-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-amber-400 tracking-wider">Cash to Collect</span>
                    <DollarSign className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-3xl font-black text-amber-300">
                    RM {accommodationBookings
                      .filter((b) => b.status === 'confirmed')
                      .reduce((acc, curr) => acc + curr.balanceToCollect, 0)}
                  </div>
                  <p className="text-[10px] text-stone-400">Direct from guests at check-in</p>
                </div>
              </div>

              {/* Today's Guests List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-black uppercase tracking-wider text-stone-300">Guests Arriving Today</h5>
                  <span className="text-[10px] text-stone-500">Auto-synced</span>
                </div>

                {accommodationBookings.filter((b) => b.status === 'confirmed' || b.status === 'checked_in').length === 0 ? (
                  <div className="p-4 rounded-2xl bg-stone-900/50 border border-stone-800 text-center text-xs text-stone-500">
                    No confirmed guest arrivals for today.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {accommodationBookings
                      .filter((b) => b.status === 'confirmed' || b.status === 'checked_in')
                      .map((b) => (
                        <div key={b.id} className="p-3.5 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-between">
                          <div className="space-y-0.5 min-w-0 pr-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-xs text-white truncate">{b.customerName || b.guestName}</span>
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-emerald-500/20 text-emerald-400">
                                {b.bookingCode}
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-400">
                              Collect: <strong className="text-amber-300 font-black">RM {b.balanceToCollect}</strong> · {b.checkInDate} to {b.checkOutDate}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`https://wa.me/${((b.customerPhone || b.guestPhone) || '').replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${b.customerName || b.guestName}, this is your host from ${activeVendor?.businessName || 'CamGo Homestay'}. Are you on your way to Cameron Highlands?`)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                              title="WhatsApp Guest"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <button
                              onClick={() => {
                                setSelectedBookingForVoucher(b);
                                setShowMinimalOwnerView(false);
                              }}
                              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                              title="Show QR Voucher"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Commission / Payout Card */}
              <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-300">Sunday Payout Settlement</span>
                  <span className="text-[11px] font-bold text-emerald-400">Bank Transfer Direct</span>
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">
                  CamGo holds only the RM30 lock-in fee. Your platform net balance is disbursed every Sunday directly to your registered Maybank/CIMB account.
                </p>
              </div>

              <button
                onClick={() => setShowMinimalOwnerView(false)}
                className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
              >
                Return to Full Vendor Dashboard
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ACCOMMODATION MODAL 3: MANUAL / WALK-IN BOOKING LOCK MODAL */}
      <AnimatePresence>
        {showManualBookingModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl relative">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400">
                    <BedDouble className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">Record Manual / Walk-in</h3>
                    <p className="text-[11px] text-stone-400">Blocks slot in CamGo to avoid double booking</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowManualBookingModal(false)}
                  className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">Guest Full Name</label>
                  <input
                    type="text"
                    value={manualGuestName}
                    onChange={(e) => setManualGuestName(e.target.value)}
                    placeholder="e.g. Encik Roslan Ahmad"
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">Guest Phone Number (WhatsApp)</label>
                  <input
                    type="text"
                    value={manualGuestPhone}
                    onChange={(e) => setManualGuestPhone(e.target.value)}
                    placeholder="+6012-3456789"
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Check-In Date</label>
                    <input
                      type="date"
                      value={manualCheckInDate}
                      onChange={(e) => setManualCheckInDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Check-Out Date</label>
                    <input
                      type="date"
                      value={manualCheckOutDate}
                      onChange={(e) => setManualCheckOutDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Total Rate (RM)</label>
                    <input
                      type="number"
                      value={manualTotalRate}
                      onChange={(e) => setManualTotalRate(e.target.value)}
                      placeholder="Enter RM rate"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Booking Confirmation</label>
                    <select
                      value={manualBookingType}
                      onChange={(e) => setManualBookingType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs focus:outline-none focus:border-emerald-500"
                    >
                      <option value="instant">Type A: Instant Confirm</option>
                      <option value="request">Type B: Request to Book</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">Room / Unit Type</label>
                  <input
                    type="text"
                    value={manualRoomType}
                    onChange={(e) => setManualRoomType(e.target.value)}
                    placeholder="e.g. 2BR Apartment (Kea Farm View)"
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={(e) => handleCreateManualAccommodationBooking(e)}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-lg transition-colors"
                >
                  Save &amp; Lock Calendar Slot
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualBookingModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* MOTORBIKE MODAL 1: PAY-TO-REVEAL HANDOVER QR VOUCHER */}
      <AnimatePresence>
        {selectedBikeBookingForVoucher && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-lg bg-stone-900 border border-cyan-500/40 rounded-3xl p-6 text-stone-100 space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-extrabold text-base text-white">Motorbike Handover QR Voucher</h3>
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-[10px] font-black text-cyan-300 uppercase">
                        {selectedBikeBookingForVoucher.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-400">
                      Booking Code:{' '}
                      <span className="font-mono text-cyan-400 font-bold">
                        {selectedBikeBookingForVoucher.bookingCode || selectedBikeBookingForVoucher.id}
                      </span>
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedBikeBookingForVoucher(null)}
                  className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-stone-950 border border-cyan-500/30 rounded-2xl p-5 text-center space-y-3">
                <p className="text-xs text-stone-400 font-medium">Scan at Key Handover &amp; Helmet Inspection</p>
                {safeSrc(bikeVoucherQrDataUrl) ? (
                  <div className="inline-block p-3 bg-white rounded-2xl shadow-xl">
                    <img src={safeSrc(bikeVoucherQrDataUrl)} alt="Motorbike Handover QR" className="w-44 h-44 object-contain" />
                  </div>
                ) : (
                  <div className="w-44 h-44 mx-auto bg-stone-800 rounded-2xl flex items-center justify-center text-xs text-stone-500">
                    Generating QR...
                  </div>
                )}
                <div className="font-mono text-xs font-bold text-cyan-400 tracking-wider">
                  VOUCHER ID: {selectedBikeBookingForVoucher.qrVoucherCode || selectedBikeBookingForVoucher.bookingCode || selectedBikeBookingForVoucher.id}
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 text-[11px] font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Security Deposit: RM {selectedBikeBookingForVoucher.depositRm ?? 100} ({selectedBikeBookingForVoucher.depositStatus || 'pending'})
                </div>
              </div>

              <div className="bg-stone-950/70 border border-stone-800 rounded-2xl p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase font-bold block">Rider</span>
                    <p className="font-bold text-white truncate">{selectedBikeBookingForVoucher.renterName}</p>
                    <p className="text-stone-300 text-[11px]">{selectedBikeBookingForVoucher.renterPhone}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase font-bold block">Vehicle &amp; Plate</span>
                    <p className="font-bold text-cyan-300 truncate">{selectedBikeBookingForVoucher.packageName}</p>
                    <p className="text-stone-300 text-[11px] font-mono">{selectedBikeBookingForVoucher.unitPlateOrCode || 'Fleet Assigned'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase block font-semibold">Pick-up</span>
                    <span className="text-xs font-bold text-white">
                      {selectedBikeBookingForVoucher.startDate} ({selectedBikeBookingForVoucher.pickupTime})
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                    <span className="text-[10px] text-stone-400 uppercase block font-semibold">Fulfillment</span>
                    <span className="text-xs font-bold text-teal-300">
                      {selectedBikeBookingForVoucher.fulfillmentMethod === 'delivered' ? 'Delivered' : 'Self-Collect'}
                    </span>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
                    <span className="text-[10px] text-amber-400 uppercase block font-bold">Rental Balance</span>
                    <span className="text-xs font-black text-amber-300">
                      RM {selectedBikeBookingForVoucher.balanceToCollectRm ?? Math.max(0, selectedBikeBookingForVoucher.totalRm - 20)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {selectedBikeBookingForVoucher.status !== 'active_rental' && (
                  <button
                    onClick={async () => {
                      await handleUpdateMotorbikeBookingStatus(selectedBikeBookingForVoucher, 'active_rental');
                      setSelectedBikeBookingForVoucher(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <Bike className="w-4 h-4" />
                    <span>Mark Active Rental (Handover Keys)</span>
                  </button>
                )}
                {selectedBikeBookingForVoucher.status === 'active_rental' && (
                  <button
                    onClick={async () => {
                      await handleUpdateMotorbikeBookingStatus(selectedBikeBookingForVoucher, 'returned');
                      setSelectedBikeBookingForVoucher(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mark Returned</span>
                  </button>
                )}
                <button
                  onClick={() => setSelectedBikeBookingForVoucher(null)}
                  className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* MOTORBIKE MODAL 2: FLEET OPERATOR MOBILE EXPRESS VIEW */}
      <AnimatePresence>
        {showMinimalBikeOperatorView && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-950 border border-cyan-500/40 rounded-3xl p-6 text-stone-100 space-y-6 shadow-2xl relative max-h-[92vh] overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
                    <h3 className="font-black text-sm text-white uppercase tracking-wider">CamGo Fleet Express</h3>
                  </div>
                  <p className="text-[11px] font-mono text-cyan-400 mt-0.5 truncate">
                    camgo.my/fleet/{(activeVendor?.businessName || 'scooter-hub').toLowerCase().replace(/\s+/g, '-')}
                  </p>
                </div>
                <button
                  onClick={() => setShowMinimalBikeOperatorView(false)}
                  className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-stone-900/80 border border-stone-800 rounded-2xl p-4">
                <p className="text-xs text-stone-400">Operator Fleet Portal,</p>
                <h4 className="text-lg font-black text-white">{activeVendor?.businessName}</h4>
                <p className="text-[11px] text-stone-400 mt-1">
                  Cameron Highlands · Motorbike &amp; Scooter Handover Express
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-950/60 to-stone-900 border border-cyan-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-cyan-400 tracking-wider">Active &amp; Confirmed</span>
                    <Bike className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-3xl font-black text-white">
                    {motorbikeBookings.filter((b) => (b.partnerId === activeVendor?.id || b.partnerName === activeVendor?.businessName) && (b.status === 'confirmed' || b.status === 'active_rental')).length}
                  </div>
                  <p className="text-[10px] text-stone-400">Units scheduled or out</p>
                </div>

                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-950/60 to-stone-900 border border-amber-500/30 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-amber-400 tracking-wider">Cash to Collect</span>
                    <DollarSign className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-3xl font-black text-amber-300">
                    RM {motorbikeBookings
                      .filter((b) => (b.partnerId === activeVendor?.id || b.partnerName === activeVendor?.businessName) && (b.status === 'confirmed' || b.status === 'pending'))
                      .reduce((acc, curr) => acc + (curr.balanceToCollectRm ?? Math.max(0, curr.totalRm - 20)), 0)}
                  </div>
                  <p className="text-[10px] text-stone-400">Direct at key handover</p>
                </div>
              </div>

              <button
                onClick={() => setShowMinimalBikeOperatorView(false)}
                className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
              >
                Return to Motorbike &amp; Scooter Dashboard
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* MOTORBIKE MODAL 3: RECORD MANUAL / WALK-IN RENTAL */}
      <AnimatePresence>
        {showManualBikeBookingModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <div className="w-full max-w-md bg-stone-900 border border-cyan-500/40 rounded-3xl p-6 text-stone-100 space-y-4 shadow-2xl relative max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400">
                    <Bike className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">Record Manual / Walk-in Rental</h3>
                    <p className="text-[11px] text-stone-400">Syncs unit availability &amp; deposit tracking live</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowManualBikeBookingModal(false)}
                  className="p-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateManualMotorbikeBooking} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Rider Full Name *</label>
                    <input
                      type="text"
                      required
                      value={manualBikeRenterName}
                      onChange={(e) => setManualBikeRenterName(e.target.value)}
                      placeholder="e.g. Aiman Farhan"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Rider WhatsApp Phone</label>
                    <input
                      type="text"
                      value={manualBikeRenterPhone}
                      onChange={(e) => setManualBikeRenterPhone(e.target.value)}
                      placeholder="+6012-3456789"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Motorbike / Scooter Model</label>
                    <input
                      type="text"
                      value={manualBikePackageName}
                      onChange={(e) => setManualBikePackageName(e.target.value)}
                      placeholder="e.g. Scooter / Rental Unit Name"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white placeholder-stone-500 text-xs focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Plate / Fleet Code</label>
                    <input
                      type="text"
                      value={manualBikeUnitPlate}
                      onChange={(e) => setManualBikeUnitPlate(e.target.value)}
                      placeholder="CAM-01"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Duration Model</label>
                    <select
                      value={manualBikeDurationType}
                      onChange={(e) => setManualBikeDurationType(e.target.value as 'days' | 'hours')}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    >
                      <option value="days">By Days</option>
                      <option value="hours">By Hours</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Fulfillment Method</label>
                    <select
                      value={manualBikeFulfillment}
                      onChange={(e) => setManualBikeFulfillment(e.target.value as 'self_collect' | 'delivered')}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    >
                      <option value="self_collect">Self-Collect at Hub</option>
                      <option value="delivered">Delivered to Renter</option>
                    </select>
                  </div>
                </div>

                {manualBikeFulfillment === 'delivered' && (
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Delivery Address / Hotel</label>
                    <input
                      type="text"
                      value={manualBikeDeliveryAddress}
                      onChange={(e) => setManualBikeDeliveryAddress(e.target.value)}
                      placeholder="e.g. Copthorne Hotel Lobby, Brinchang"
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Pick-up Date</label>
                    <input
                      type="date"
                      value={manualBikeStartDate}
                      onChange={(e) => setManualBikeStartDate(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    />
                  </div>
                  {manualBikeDurationType === 'days' ? (
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Drop-off Date</label>
                      <input
                        type="date"
                        value={manualBikeEndDate}
                        onChange={(e) => setManualBikeEndDate(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="text-[11px] font-bold text-stone-300 block mb-1">Hours</label>
                      <input
                        type="number"
                        value={manualBikeHours}
                        onChange={(e) => setManualBikeHours(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono text-xs"
                      />
                    </div>
                  )}
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Pick-up Time</label>
                    <input
                      type="time"
                      value={manualBikePickupTime}
                      onChange={(e) => setManualBikePickupTime(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Total (RM)</label>
                    <input
                      type="number"
                      value={manualBikeTotalRm}
                      onChange={(e) => setManualBikeTotalRm(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Deposit (RM)</label>
                    <input
                      type="number"
                      value={manualBikeDepositRm}
                      onChange={(e) => setManualBikeDepositRm(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Initial Status</label>
                    <select
                      value={manualBikeStatus}
                      onChange={(e) => setManualBikeStatus(e.target.value as MotorbikeBookingStatus)}
                      className="w-full px-2 py-2 rounded-xl bg-stone-950 border border-stone-800 text-white text-xs"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="active_rental">Active Rental</option>
                      <option value="pending">Pending</option>
                      <option value="maintenance_required">Maintenance Req.</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs cursor-pointer shadow-lg transition-colors"
                  >
                    Save &amp; Record Motorbike Rental
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualBikeBookingModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {bookingProofPreviewUrl && (
          <div
            className="fixed inset-0 z-[170] flex items-center justify-center bg-black/95 p-4"
            onClick={() => setBookingProofPreviewUrl(null)}
          >
            <div
              className="relative max-w-xl w-full bg-stone-900 border border-emerald-500/40 rounded-3xl p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 uppercase">Proof of Payment Receipt</span>
                <button
                  type="button"
                  onClick={() => setBookingProofPreviewUrl(null)}
                  className="p-1.5 rounded-full bg-stone-800 text-stone-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={safeSrc(bookingProofPreviewUrl)}
                alt="Proof of Payment Receipt"
                className="w-full max-h-[70dvh] object-contain rounded-2xl bg-stone-950"
              />
            </div>
          </div>
        )}
      </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
