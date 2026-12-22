// src/components/AccommodationListModal.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  MapPin,
  Calendar,
  Lock,
  ShieldCheck,
  CheckCircle2,
  BedDouble,
  Sparkles,
  ExternalLink,
  Clock,
  ArrowRight,
  Phone,
  QrCode,
  DollarSign,
  Building,
  Store,
  Check,
  Filter,
  Upload,
  FileCheck2,
  AlertTriangle,
  Info,
  Coffee,
  ParkingCircle,
  Utensils,
  Send,
  Trash2,
  BellRing,
  Users,
  Bath,
  Car,
  ZoomIn,
  Download,
  FileDown,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Images,
  Loader2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { AccommodationListing, AccommodationBooking, Township, Language } from '../types';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  UNIT_AVAILABILITY_COLLECTION,
  expandStayNights,
  findAvailabilityConflicts,
  holdPendingDatesForUnit,
  normalizeUnitCode,
} from '../utils/unitAvailability';
import { TravelDateRangePopover } from './TravelDateRangePopover';
import { calculateStayPricingBreakdown } from '../utils/malaysiaHolidays';
import { firebaseService, PaymentGatewayNoticeConfig } from '../services/firebase';
import { safeSrc, DEFAULT_PLACE_IMAGE } from '../utils/safeMedia';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { useHorizontalSwipe } from '../hooks/useHorizontalSwipe';
import {
  formatPriceDisplay,
  hasPriceValue,
  isPriceRangeText,
  parseRateValue,
  PriceValue,
} from '../utils/priceRange';
import { getRevealedBundledPerks } from '../utils/valueAddedBundles';
import {
  generateAndDispatchBookingInvoice,
  downloadOfficialInvoicePdf,
  InvoiceDispatchDeliveryStatus,
} from '../utils/invoiceGenerator';

const CAMERON_TOWNSHIP_ORDER: string[] = [
  'Tanah Rata',
  'Brinchang',
  'Ringlet',
  'Kea Farm',
  'Tringkap',
  'Kampung Raja',
  'Bertam Valley',
  'Habu',
  'Kuala Terla',
  'Blue Valley',
];

interface AccommodationListModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: Language;
  onOpenVendorPortal?: () => void;
}

const formatMalaysiaWhatsAppDigits = (raw?: string): string => {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `60${digits.slice(1)}`;
  if (digits.startsWith('1') && digits.length >= 9 && digits.length <= 10) return `60${digits}`;
  return digits;
};

const formatParkingTypeLabel = (parkingType?: string): string => {
  const normalized = (parkingType || 'private_available').trim().toLowerCase();
  if (!normalized || normalized === 'private_available' || normalized === 'private') {
    return 'Private Parking';
  }
  if (normalized === 'public_parking' || normalized === 'public' || normalized === 'street_busy') {
    return 'Public Parking';
  }
  if (normalized === 'valet' || normalized === 'valet_only') {
    return 'Valet Parking';
  }
  if (normalized === 'none' || normalized === 'no_parking') {
    return 'No Parking';
  }
  return normalized
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
};

const formatKitchenStatusLabel = (
  cookingPermitted?: boolean,
  kitchenNotes?: string
): string | null => {
  const trimmedNotes = (kitchenNotes || '').trim();
  const negatesKitchen = /^(no kitchen|no cooking|none|n\/a|tiada dapur|not available|-)$/i.test(
    trimmedNotes
  );
  const hasKitchenInfo = Boolean(trimmedNotes) && !negatesKitchen;

  if (cookingPermitted) {
    return 'Kitchen Available / Cooking Permitted';
  }
  if (hasKitchenInfo) {
    return 'Kitchen Available · No Cooking';
  }
  return null;
};

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file'));
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });

const compressProofImageFile = async (file: File, maxWidth = 1000, quality = 0.72): Promise<File> => {
  if (!file.type.startsWith('image/')) return file;
  try {
    const dataUrl = await readFileAsDataUrl(file);
    return await new Promise<File>((resolve) => {
      const img = new Image();
      img.onerror = () => resolve(file);
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / Math.max(1, img.width));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(file);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob) return resolve(file);
              resolve(
                new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
                  type: 'image/jpeg',
                })
              );
            },
            'image/jpeg',
            quality
          );
        } catch {
          resolve(file);
        }
      };
      img.src = dataUrl;
    });
  } catch {
    return file;
  }
};

export const AccommodationListModal: React.FC<AccommodationListModalProps> = ({
  isOpen,
  onClose,
  language = 'en',
  onOpenVendorPortal,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [listings, setListings] = useState<AccommodationListing[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTownship, setSelectedTownship] = useState<string>('all');
  const [selectedBookingType, setSelectedBookingType] = useState<'all' | 'instant' | 'request'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  // Booking Flow State
  const [activeListingForBooking, setActiveListingForBooking] = useState<AccommodationListing | null>(null);
  const [checkInDate, setCheckInDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [checkOutDate, setCheckOutDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    return tomorrow.toISOString().split('T')[0];
  });
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('+601');
  const [guestEmail, setGuestEmail] = useState('');
  const [vehiclePlateNumber, setVehiclePlateNumber] = useState('');
  const [numberOfGuests, setNumberOfGuests] = useState('1');
  const [selectedGateway, setSelectedGateway] = useState<'billplz' | 'toyyibpay' | 'stripe' | 'duitnow_qr'>('billplz');
  const [isZoomedPaymentQrOpen, setIsZoomedPaymentQrOpen] = useState(false);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState<string | null>(null);
  const [paymentProofName, setPaymentProofName] = useState<string>('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [bookingFormError, setBookingFormError] = useState<string | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedRoomOptionId, setSelectedRoomOptionId] = useState<string>('');
  const [rateTier, setRateTier] = useState<'weekday' | 'weekend' | 'holiday'>('weekday');
  const [showMoreInfo, setShowMoreInfo] = useState(false);

  // Full-Page More View & Card Gallery State
  const [activeMoreStay, setActiveMoreStay] = useState<AccommodationListing | null>(null);
  const [lightboxPhotoIdx, setLightboxPhotoIdx] = useState<number | null>(null);
  const [cardGalleryIdx, setCardGalleryIdx] = useState<Record<string, number>>({});

  // Confirmed Booking Voucher Modal
  const [unlockedBooking, setUnlockedBooking] = useState<AccommodationBooking | null>(null);
  const [voucherQrUrl, setVoucherQrUrl] = useState<string | null>(null);
  const [hostWhatsAppUrl, setHostWhatsAppUrl] = useState<string>('');
  const [guestWhatsAppUrl, setGuestWhatsAppUrl] = useState<string>('');
  const [latestInvoicePdfBase64, setLatestInvoicePdfBase64] = useState<string | undefined>(undefined);
  const [latestInvoiceDelivery, setLatestInvoiceDelivery] = useState<InvoiceDispatchDeliveryStatus | null>(null);
  const [unlockedCheckInWindow, setUnlockedCheckInWindow] = useState<string>('15:00');
  const [unlockedCheckOutWindow, setUnlockedCheckOutWindow] = useState<string>('12:00');

  // Admin-controlled RM30 Deposit Payment Gateway Temporary Unavailable Notice
  const [paymentGatewayNotice, setPaymentGatewayNotice] = useState<PaymentGatewayNoticeConfig>(() =>
    firebaseService.getPaymentGatewayNotice()
  );

  const getStayGalleryPhotos = (stay: AccommodationListing): string[] => {
    const matchedVendor = firebaseService
      .getVendorListings()
      .find(
        (v) =>
          v.id === stay.vendorId ||
          v.id === stay.id ||
          (stay.realBusinessName &&
            v.businessName.toLowerCase().trim() === stay.realBusinessName.toLowerCase().trim())
      );

    const isMultiUnit =
      Boolean(matchedVendor?.sectorSpecifics?.accommodation?.units) &&
      (matchedVendor?.sectorSpecifics?.accommodation?.units?.length || 0) > 1;

    const rawPool = isMultiUnit
      ? [
          stay.coverImage,
          ...(stay.galleryImages || []),
          ...(matchedVendor?.galleryImages || []),
          matchedVendor?.coverImage,
        ]
      : [
          stay.coverImage,
          ...(matchedVendor?.galleryImages || []),
          ...(stay.galleryImages || []),
          matchedVendor?.coverImage,
        ];

    const seen = new Set<string>();
    const resolved: string[] = [];
    for (const item of rawPool) {
      const clean = safeSrc(item);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        resolved.push(clean);
      }
    }
    return resolved.length > 0 ? resolved : [DEFAULT_PLACE_IMAGE];
  };

  const resolvedMoreStay = useMemo(
    () =>
      activeMoreStay
        ? listings.find((l) => l.id === activeMoreStay.id) || activeMoreStay
        : null,
    [activeMoreStay, listings]
  );

  const activeStayPhotoCount = resolvedMoreStay
    ? getStayGalleryPhotos(resolvedMoreStay).length
    : 0;

  const stayLightboxSwipe = useHorizontalSwipe({
    enabled: lightboxPhotoIdx !== null && activeStayPhotoCount > 1,
    onSwipeLeft: () => {
      if (activeStayPhotoCount <= 1) return;
      setLightboxPhotoIdx((prev) =>
        prev !== null ? (prev + 1) % activeStayPhotoCount : 0
      );
    },
    onSwipeRight: () => {
      if (activeStayPhotoCount <= 1) return;
      setLightboxPhotoIdx((prev) =>
        prev !== null ? (prev - 1 + activeStayPhotoCount) % activeStayPhotoCount : 0
      );
    },
  });

  const resolvedMorePhotos = useMemo(
    () => (resolvedMoreStay ? getStayGalleryPhotos(resolvedMoreStay) : []),
    [resolvedMoreStay, listings]
  );

  const resolvedPaymentQrUrl = useMemo(() => {
    if (!activeListingForBooking) return '';
    if (activeListingForBooking.paymentQrUrl?.trim()) {
      return activeListingForBooking.paymentQrUrl.trim();
    }
    const matchedVendor = firebaseService
      .getVendorListings()
      .find(
        (v) =>
          v.id === activeListingForBooking.vendorId ||
          v.id === activeListingForBooking.id ||
          v.businessName.toLowerCase().trim() ===
            (activeListingForBooking.realBusinessName || '').toLowerCase().trim()
      );
    if (matchedVendor?.paymentQrUrl?.trim()) {
      return matchedVendor.paymentQrUrl.trim();
    }
    return paymentGatewayNotice.paymentQrUrl?.trim() || '';
  }, [activeListingForBooking, paymentGatewayNotice.paymentQrUrl]);

  // Load listings & subscribe to payment gateway notice on mount
  useEffect(() => {
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    if (isOpen) {
      setIsLoading(true);
      setListings(firebaseService.getAccommodationListings());
      settleTimer = setTimeout(() => {
        setIsLoading(false);
      }, 450);
    }
    const handleUpdate = () => {
      setListings(firebaseService.getAccommodationListings());
      setIsLoading(false);
    };
    const unsubGatewayNotice = firebaseService.subscribePaymentGatewayNotice((cfg) => {
      setPaymentGatewayNotice(cfg);
    });
    window.addEventListener('accommodation-listings-updated', handleUpdate);
    window.addEventListener('vendor-listings-updated', handleUpdate);
    window.addEventListener('places-updated', handleUpdate);
    return () => {
      if (settleTimer) clearTimeout(settleTimer);
      unsubGatewayNotice();
      window.removeEventListener('accommodation-listings-updated', handleUpdate);
      window.removeEventListener('vendor-listings-updated', handleUpdate);
      window.removeEventListener('places-updated', handleUpdate);
    };
  }, [isOpen]);

  // Generate QR Voucher
  useEffect(() => {
    if (unlockedBooking) {
      QRCode.toDataURL(
        `https://camgo.my/voucher/${unlockedBooking.qrVoucherCode}?homestay=${encodeURIComponent(
          unlockedBooking.homestayName
        )}&deposit=RM30_PAID&collect_at_door=RM${unlockedBooking.balanceToCollect}`,
        {
          width: 220,
          margin: 2,
          color: { dark: '#064e3b', light: '#ffffff' },
        }
      )
        .then((url) => setVoucherQrUrl(url))
        .catch(() => setVoucherQrUrl(null));
    } else {
      setVoucherQrUrl(null);
    }
  }, [unlockedBooking]);

  // Build selectable unit / room options for active listing
  const availableRoomOptions = useMemo(() => {
    if (!activeListingForBooking) return [];
    const options: Array<{
      id: string;
      unitId?: string;
      label: string;
      unitCode: string;
      pricePerNight: number;
      weekdayPricePerNight: number;
      weekendPricePerNight: number;
      holidayPricePerNight: number;
      peakPricePerNight: number;
      weekdayDisplay?: PriceValue;
      weekendDisplay?: PriceValue;
      holidayDisplay?: PriceValue;
      bedConfig?: string;
      checkInWindow?: string;
      checkOutWindow?: string;
      parkingType?: string;
      parkingDetails?: string;
      breakfastIncluded?: boolean;
      cookingPermitted?: boolean;
      kitchenNotes?: string;
      houseRules?: string;
    }> = [];

    const buildTierSummary = (
      wdDisplay?: PriceValue,
      weDisplay?: PriceValue,
      holDisplay?: PriceValue
    ): string => {
      const parts = [
        hasPriceValue(wdDisplay) ? `Wkday ${formatPriceDisplay(wdDisplay)}` : null,
        hasPriceValue(weDisplay) ? `Wkend ${formatPriceDisplay(weDisplay)}` : null,
        hasPriceValue(holDisplay) ? `Hol ${formatPriceDisplay(holDisplay)}` : null,
      ].filter(Boolean);
      return parts.length > 0 ? ` · ${parts.join(' / ')}` : '';
    };

    const units = (activeListingForBooking.units || []).filter((u) => u.isAvailable !== false);
    if (units.length > 0) {
      units.forEach((u, uIdx) => {
        const uCode = normalizeUnitCode(u.unitCode || activeListingForBooking.code || `CH-${uIdx + 1}`);
        if (u.roomTypes && u.roomTypes.length > 0) {
          u.roomTypes.forEach((rt, rtIdx) => {
            if ((rt.quantity ?? 1) <= 0) return;
            const wdDisplay: PriceValue | undefined = hasPriceValue(rt.weekdayPricePerNight)
              ? rt.weekdayPricePerNight
              : hasPriceValue(rt.pricePerNight) && parseRateValue(rt.pricePerNight) > 0
              ? rt.pricePerNight
              : hasPriceValue(activeListingForBooking.weekdayPricePerNight)
              ? activeListingForBooking.weekdayPricePerNight
              : activeListingForBooking.pricePerNight > 0
              ? activeListingForBooking.pricePerNight
              : undefined;
            const weDisplay: PriceValue | undefined = hasPriceValue(rt.weekendPricePerNight)
              ? rt.weekendPricePerNight
              : hasPriceValue(activeListingForBooking.weekendPricePerNight)
              ? activeListingForBooking.weekendPricePerNight
              : undefined;
            const holDisplay: PriceValue | undefined = hasPriceValue(rt.holidayPricePerNight)
              ? rt.holidayPricePerNight
              : hasPriceValue(rt.peakPricePerNight)
              ? rt.peakPricePerNight
              : hasPriceValue(activeListingForBooking.holidayPricePerNight)
              ? activeListingForBooking.holidayPricePerNight
              : activeListingForBooking.peakPricePerNight;

            const wdRate = parseRateValue(wdDisplay);
            const weRate = parseRateValue(weDisplay);
            const holRate = parseRateValue(holDisplay);
            const baseRate = wdRate || weRate || holRate || 0;
            const rateLabel = buildTierSummary(wdDisplay, weDisplay, holDisplay);

            options.push({
              id: `${u.id}__${rt.id || rtIdx}`,
              unitId: u.id,
              label: `${uCode}${rateLabel}`,
              unitCode: uCode,
              pricePerNight: baseRate,
              weekdayPricePerNight: wdRate,
              weekendPricePerNight: weRate,
              holidayPricePerNight: holRate,
              peakPricePerNight: holRate || weRate,
              weekdayDisplay: wdDisplay,
              weekendDisplay: weDisplay,
              holidayDisplay: holDisplay,
              bedConfig: rt.bedConfig,
              checkInWindow: u.checkInTime || activeListingForBooking.checkInWindow,
              checkOutWindow: u.checkOutTime || activeListingForBooking.checkOutWindow,
              parkingType: u.parkingType || activeListingForBooking.parkingType,
              parkingDetails: u.parkingDetails ?? activeListingForBooking.parkingDetails,
              breakfastIncluded:
                u.breakfastIncluded !== undefined
                  ? u.breakfastIncluded
                  : activeListingForBooking.breakfastIncluded,
              cookingPermitted:
                u.cookingPermitted !== undefined
                  ? u.cookingPermitted
                  : activeListingForBooking.cookingPermitted,
              kitchenNotes: u.kitchenNotes ?? activeListingForBooking.kitchenNotes,
              houseRules: u.houseRules ?? activeListingForBooking.houseRules,
            });
          });
        } else {
          const wdDisplay = hasPriceValue(activeListingForBooking.weekdayPricePerNight)
            ? activeListingForBooking.weekdayPricePerNight
            : activeListingForBooking.pricePerNight > 0
            ? activeListingForBooking.pricePerNight
            : undefined;
          const weDisplay = activeListingForBooking.weekendPricePerNight;
          const holDisplay = hasPriceValue(activeListingForBooking.holidayPricePerNight)
            ? activeListingForBooking.holidayPricePerNight
            : activeListingForBooking.peakPricePerNight;
          const wdRate = parseRateValue(wdDisplay);
          const weRate = parseRateValue(weDisplay);
          const holRate = parseRateValue(holDisplay);
          const baseRate = wdRate || weRate || holRate || 0;
          const firstDisplay = wdDisplay ?? weDisplay ?? holDisplay;
          options.push({
            id: u.id,
            unitId: u.id,
            label: `${uCode}${hasPriceValue(firstDisplay) ? ` · ${formatPriceDisplay(firstDisplay)}/night` : ''}`,
            unitCode: uCode,
            pricePerNight: baseRate,
            weekdayPricePerNight: wdRate,
            weekendPricePerNight: weRate,
            holidayPricePerNight: holRate,
            peakPricePerNight: holRate || weRate,
            weekdayDisplay: wdDisplay,
            weekendDisplay: weDisplay,
            holidayDisplay: holDisplay,
            checkInWindow: u.checkInTime || activeListingForBooking.checkInWindow,
            checkOutWindow: u.checkOutTime || activeListingForBooking.checkOutWindow,
            parkingType: u.parkingType || activeListingForBooking.parkingType,
            parkingDetails: u.parkingDetails ?? activeListingForBooking.parkingDetails,
            breakfastIncluded:
              u.breakfastIncluded !== undefined
                ? u.breakfastIncluded
                : activeListingForBooking.breakfastIncluded,
            cookingPermitted:
              u.cookingPermitted !== undefined
                ? u.cookingPermitted
                : activeListingForBooking.cookingPermitted,
            kitchenNotes: u.kitchenNotes ?? activeListingForBooking.kitchenNotes,
            houseRules: u.houseRules ?? activeListingForBooking.houseRules,
          });
        }
      });
    } else if (activeListingForBooking.roomTypes && activeListingForBooking.roomTypes.length > 0) {
      activeListingForBooking.roomTypes.forEach((rt, idx) => {
        if ((rt.quantity ?? 1) <= 0) return;
        const wdDisplay: PriceValue | undefined = hasPriceValue(rt.weekdayPricePerNight)
          ? rt.weekdayPricePerNight
          : hasPriceValue(rt.pricePerNight) && parseRateValue(rt.pricePerNight) > 0
          ? rt.pricePerNight
          : hasPriceValue(activeListingForBooking.weekdayPricePerNight)
          ? activeListingForBooking.weekdayPricePerNight
          : activeListingForBooking.pricePerNight > 0
          ? activeListingForBooking.pricePerNight
          : undefined;
        const weDisplay: PriceValue | undefined = hasPriceValue(rt.weekendPricePerNight)
          ? rt.weekendPricePerNight
          : activeListingForBooking.weekendPricePerNight;
        const holDisplay: PriceValue | undefined = hasPriceValue(rt.holidayPricePerNight)
          ? rt.holidayPricePerNight
          : hasPriceValue(rt.peakPricePerNight)
          ? rt.peakPricePerNight
          : hasPriceValue(activeListingForBooking.holidayPricePerNight)
          ? activeListingForBooking.holidayPricePerNight
          : activeListingForBooking.peakPricePerNight;
        const wdRate = parseRateValue(wdDisplay);
        const weRate = parseRateValue(weDisplay);
        const holRate = parseRateValue(holDisplay);
        const baseRate = wdRate || weRate || holRate || 0;
        const rateLabel = buildTierSummary(wdDisplay, weDisplay, holDisplay);

        const normalizedListingCode = normalizeUnitCode(activeListingForBooking.code) || 'CH-1';
        options.push({
          id: rt.id || `rt-${idx}`,
          unitId: activeListingForBooking.unitId,
          label: `${normalizedListingCode}${rateLabel}`,
          unitCode: normalizedListingCode,
          pricePerNight: baseRate,
          weekdayPricePerNight: wdRate,
          weekendPricePerNight: weRate,
          holidayPricePerNight: holRate,
          peakPricePerNight: holRate || weRate,
          weekdayDisplay: wdDisplay,
          weekendDisplay: weDisplay,
          holidayDisplay: holDisplay,
          bedConfig: rt.bedConfig,
          checkInWindow: activeListingForBooking.checkInWindow,
          checkOutWindow: activeListingForBooking.checkOutWindow,
          parkingType: activeListingForBooking.parkingType,
          parkingDetails: activeListingForBooking.parkingDetails,
          breakfastIncluded: activeListingForBooking.breakfastIncluded,
          cookingPermitted: activeListingForBooking.cookingPermitted,
          kitchenNotes: activeListingForBooking.kitchenNotes,
          houseRules: activeListingForBooking.houseRules,
        });
      });
    }

    if (options.length === 0) {
      const wdDisplay = hasPriceValue(activeListingForBooking.weekdayPricePerNight)
        ? activeListingForBooking.weekdayPricePerNight
        : activeListingForBooking.pricePerNight > 0
        ? activeListingForBooking.pricePerNight
        : undefined;
      const weDisplay = activeListingForBooking.weekendPricePerNight;
      const holDisplay = hasPriceValue(activeListingForBooking.holidayPricePerNight)
        ? activeListingForBooking.holidayPricePerNight
        : activeListingForBooking.peakPricePerNight;
      const wdRate = parseRateValue(wdDisplay);
      const weRate = parseRateValue(weDisplay);
      const holRate = parseRateValue(holDisplay);
      const baseRate = wdRate || weRate || holRate || 0;
      const firstDisplay = wdDisplay ?? weDisplay ?? holDisplay;
      const normalizedDefaultCode = normalizeUnitCode(activeListingForBooking.code) || 'CH-1';
      options.push({
        id: 'default-unit',
        unitId: activeListingForBooking.unitId,
        label: `${normalizedDefaultCode}${hasPriceValue(firstDisplay) ? ` · ${formatPriceDisplay(firstDisplay)}/night` : ''}`,
        unitCode: normalizedDefaultCode,
        pricePerNight: baseRate,
        weekdayPricePerNight: wdRate,
        weekendPricePerNight: weRate,
        holidayPricePerNight: holRate,
        peakPricePerNight: holRate || weRate,
        weekdayDisplay: wdDisplay,
        weekendDisplay: weDisplay,
        holidayDisplay: holDisplay,
        checkInWindow: activeListingForBooking.checkInWindow,
        checkOutWindow: activeListingForBooking.checkOutWindow,
        parkingType: activeListingForBooking.parkingType,
        parkingDetails: activeListingForBooking.parkingDetails,
        breakfastIncluded: activeListingForBooking.breakfastIncluded,
        cookingPermitted: activeListingForBooking.cookingPermitted,
        kitchenNotes: activeListingForBooking.kitchenNotes,
        houseRules: activeListingForBooking.houseRules,
      });
    }

    return options;
  }, [activeListingForBooking]);

  useEffect(() => {
    if (activeListingForBooking) {
      const matchedOpt = activeListingForBooking.unitId
        ? availableRoomOptions.find((o) => o.unitId === activeListingForBooking.unitId)
        : undefined;
      setSelectedRoomOptionId(matchedOpt?.id || availableRoomOptions[0]?.id || '');
      setShowMoreInfo(false);
    }
  }, [activeListingForBooking, availableRoomOptions]);

  const selectedRoomOption = useMemo(() => {
    return (
      availableRoomOptions.find((o) => o.id === selectedRoomOptionId) ||
      availableRoomOptions[0] ||
      null
    );
  }, [availableRoomOptions, selectedRoomOptionId]);

  // Unit-level availability state (1 Firestore read per selected unitCode)
  const activeCalendarUnitCode = normalizeUnitCode(
    selectedRoomOption?.unitCode || activeListingForBooking?.code
  );
  const [unitAvailDocExists, setUnitAvailDocExists] = useState(false);
  const [unitBlockedDates, setUnitBlockedDates] = useState<string[]>([]);
  const [unitPendingDates, setUnitPendingDates] = useState<string[]>([]);
  const [isLoadingUnitAvail, setIsLoadingUnitAvail] = useState(false);

  useEffect(() => {
    if (!activeListingForBooking || !activeCalendarUnitCode) {
      setUnitAvailDocExists(false);
      setUnitBlockedDates([]);
      setUnitPendingDates([]);
      return;
    }
    let cancelled = false;
    setIsLoadingUnitAvail(true);
    getDoc(doc(db, UNIT_AVAILABILITY_COLLECTION, activeCalendarUnitCode))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() || {};
          setUnitAvailDocExists(true);
          setUnitBlockedDates(
            Array.isArray(data.blockedDates)
              ? data.blockedDates.filter((d: unknown): d is string => typeof d === 'string')
              : []
          );
          setUnitPendingDates(
            Array.isArray(data.pendingDates)
              ? data.pendingDates.filter((d: unknown): d is string => typeof d === 'string')
              : []
          );
        } else {
          setUnitAvailDocExists(false);
          setUnitBlockedDates([]);
          setUnitPendingDates([]);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setUnitAvailDocExists(false);
        setUnitBlockedDates([]);
        setUnitPendingDates([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingUnitAvail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeListingForBooking, activeCalendarUnitCode]);

  const expandedStayNightsList = useMemo(() => {
    if (!checkInDate || !checkOutDate) return null;
    return expandStayNights(checkInDate, checkOutDate);
  }, [checkInDate, checkOutDate]);

  const hasInvalidDateRange = Boolean(checkInDate && checkOutDate && !expandedStayNightsList);

  const unitAvailabilityConflicts = useMemo(() => {
    if (!expandedStayNightsList || expandedStayNightsList.length === 0) return null;
    return findAvailabilityConflicts(expandedStayNightsList, unitBlockedDates, unitPendingDates);
  }, [expandedStayNightsList, unitBlockedDates, unitPendingDates]);

  const hasUnitDateConflict = Boolean(unitAvailabilityConflicts?.hasConflict);

  const activeWeekdayDisplay =
    selectedRoomOption?.weekdayDisplay ??
    (hasPriceValue(activeListingForBooking?.weekdayPricePerNight)
      ? activeListingForBooking?.weekdayPricePerNight
      : activeListingForBooking?.pricePerNight && activeListingForBooking.pricePerNight > 0
      ? activeListingForBooking.pricePerNight
      : undefined);
  const activeWeekendDisplay =
    selectedRoomOption?.weekendDisplay ?? activeListingForBooking?.weekendPricePerNight;
  const activeHolidayDisplay =
    selectedRoomOption?.holidayDisplay ??
    (hasPriceValue(activeListingForBooking?.holidayPricePerNight)
      ? activeListingForBooking?.holidayPricePerNight
      : activeListingForBooking?.peakPricePerNight);

  const activeWeekdayRate =
    selectedRoomOption?.weekdayPricePerNight ?? parseRateValue(activeWeekdayDisplay);
  const activeWeekendRate =
    selectedRoomOption?.weekendPricePerNight ?? parseRateValue(activeWeekendDisplay);
  const activeHolidayRate =
    selectedRoomOption?.holidayPricePerNight ?? parseRateValue(activeHolidayDisplay);

  const stayPricingBreakdown = useMemo(() => {
    const nightsForPricing =
      expandedStayNightsList && expandedStayNightsList.length > 0
        ? expandedStayNightsList
        : checkInDate
        ? [checkInDate]
        : [];
    return calculateStayPricingBreakdown(nightsForPricing, {
      weekdayRate: activeWeekdayRate,
      weekendRate: activeWeekendRate,
      holidayRate: activeHolidayRate,
    });
  }, [
    expandedStayNightsList,
    checkInDate,
    activeWeekdayRate,
    activeWeekendRate,
    activeHolidayRate,
  ]);

  // Auto-sync displayed rateTier with Malaysia/Pahang public holidays > weekends > weekdays
  useEffect(() => {
    if (!checkInDate) {
      setRateTier('weekday');
      return;
    }
    setRateTier(stayPricingBreakdown.dominantTier);
  }, [checkInDate, stayPricingBreakdown.dominantTier]);

  const activeNightlyRate =
    rateTier === 'holiday' && activeHolidayRate > 0
      ? activeHolidayRate
      : rateTier === 'weekend' && activeWeekendRate > 0
      ? activeWeekendRate
      : activeWeekdayRate || activeWeekendRate || activeHolidayRate || 0;

  const activeNightlyRawDisplay: PriceValue | undefined =
    rateTier === 'holiday' && hasPriceValue(activeHolidayDisplay)
      ? activeHolidayDisplay
      : rateTier === 'weekend' && hasPriceValue(activeWeekendDisplay)
      ? activeWeekendDisplay
      : activeWeekdayDisplay ?? activeWeekendDisplay ?? activeHolidayDisplay;

  // Nights and exact night-by-night pricing calculation
  const nights = useMemo(() => {
    if (expandedStayNightsList && expandedStayNightsList.length > 0) {
      return expandedStayNightsList.length;
    }
    if (!checkInDate || !checkOutDate) return 1;
    const diff = new Date(checkOutDate).getTime() - new Date(checkInDate).getTime();
    return Math.max(1, Math.round(diff / (1000 * 3600 * 24)));
  }, [expandedStayNightsList, checkInDate, checkOutDate]);

  const totalPrice = useMemo(() => {
    if (!activeListingForBooking) return 0;
    if (expandedStayNightsList && expandedStayNightsList.length > 0 && stayPricingBreakdown.totalPrice > 0) {
      return stayPricingBreakdown.totalPrice;
    }
    return activeNightlyRate * nights;
  }, [activeListingForBooking, expandedStayNightsList, stayPricingBreakdown.totalPrice, activeNightlyRate, nights]);

  const balanceToCollect = useMemo(() => {
    return Math.max(0, totalPrice - 30);
  }, [totalPrice]);

  // Filtered Listings
  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (selectedTownship !== 'all' && item.township !== selectedTownship) return false;
      if (selectedBookingType !== 'all' && item.bookingType !== selectedBookingType) return false;
      if (onlyAvailable && item.roomAvailabilityStatus === 'fully_booked') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = item.maskedTitle.toLowerCase().includes(q);
        const matchCode = item.code.toLowerCase().includes(q);
        const matchTown = item.township.toLowerCase().includes(q);
        const matchReal = item.realBusinessName.toLowerCase().includes(q);
        const matchProp = (item.propertyName || '').toLowerCase().includes(q);
        if (!matchTitle && !matchCode && !matchTown && !matchReal && !matchProp) return false;
      }
      return true;
    });
  }, [listings, selectedTownship, selectedBookingType, onlyAvailable, searchQuery]);

  // Group and sort filtered listings by Cameron Highlands township
  const townshipGroups = useMemo(() => {
    const groupsMap = new Map<string, AccommodationListing[]>();
    filteredListings.forEach((stay) => {
      const town = (stay.township || 'Cameron Highlands').trim();
      const bucket = groupsMap.get(town) || [];
      bucket.push(stay);
      groupsMap.set(town, bucket);
    });

    const getOrderIndex = (town: string) => {
      const idx = CAMERON_TOWNSHIP_ORDER.findIndex(
        (t) => t.toLowerCase() === town.toLowerCase()
      );
      return idx >= 0 ? idx : CAMERON_TOWNSHIP_ORDER.length + 1;
    };

    return Array.from(groupsMap.entries())
      .sort(([townA], [townB]) => {
        const orderA = getOrderIndex(townA);
        const orderB = getOrderIndex(townB);
        if (orderA !== orderB) return orderA - orderB;
        return townA.localeCompare(townB);
      })
      .map(([township, items]) => ({
        township,
        items: [...items].sort((a, b) => {
          const nameA = (a.propertyName || a.realBusinessName || a.code).toLowerCase();
          const nameB = (b.propertyName || b.realBusinessName || b.code).toLowerCase();
          return nameA.localeCompare(nameB);
        }),
      }));
  }, [filteredListings]);

  const townshipFilterOptions = useMemo(() => {
    const base = [
      'Tanah Rata',
      'Brinchang',
      'Ringlet',
      'Kea Farm',
      'Tringkap',
      'Kampung Raja',
      'Bertam Valley',
    ];
    const extras = listings
      .map((l) => (l.township || '').trim())
      .filter((t) => t && !base.some((b) => b.toLowerCase() === t.toLowerCase()));
    return ['all', ...base, ...Array.from(new Set(extras))];
  }, [listings]);

  if (!isOpen) return null;

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBookingFormError(null);
    if (file.size > 10 * 1024 * 1024) {
      setBookingFormError('Receipt file exceeds 10MB. Please upload a smaller image or PDF.');
      return;
    }
    setIsUploadingProof(true);
    setPaymentProofName(file.name);
    try {
      const preparedFile = await compressProofImageFile(file);
      let uploadedUrl = '';
      try {
        uploadedUrl = await firebaseService.uploadImage(preparedFile, 'payment_proofs');
      } catch {
        uploadedUrl = await readFileAsDataUrl(preparedFile);
      }
      if (!uploadedUrl) {
        uploadedUrl = await readFileAsDataUrl(preparedFile);
      }
      setPaymentProofUrl(uploadedUrl);
    } catch {
      setBookingFormError('Could not process receipt file. Please try another image or enter your Transaction Reference ID.');
      setPaymentProofUrl(null);
      setPaymentProofName('');
    } finally {
      setIsUploadingProof(false);
    }
  };

  // Handle Guest Booking Submit, Proof of Payment Routing, Vendor Alert Push & Automated PDF Invoice + WhatsApp Dispatch
  const handleLockHomestay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingFormError(null);
    const trimmedPlate = vehiclePlateNumber.trim().toUpperCase();
    const parsedGuestCount = Math.floor(Number(numberOfGuests));
    if (!activeListingForBooking || !guestName.trim() || !guestPhone.trim()) {
      setBookingFormError('Please fill in your Full Name and WhatsApp Phone Number before submitting.');
      return;
    }
    if (!trimmedPlate) {
      setBookingFormError('Please enter your Vehicle Plate Number (e.g. VKA 1234) before submitting.');
      return;
    }
    if (!Number.isFinite(parsedGuestCount) || parsedGuestCount < 1) {
      setBookingFormError('Please enter a valid Number of Guests (minimum 1).');
      return;
    }

    const gatewayPaused = paymentGatewayNotice.enabled;
    const allowQrBypassPause = Boolean(resolvedPaymentQrUrl && selectedGateway === 'duitnow_qr');
    if ((!gatewayPaused || allowQrBypassPause) && !paymentProofUrl && !paymentReference.trim()) {
      setBookingFormError('Please upload your Proof of Payment receipt or enter your Transaction Reference ID before submitting.');
      return;
    }

    if (!checkInDate || !checkOutDate || hasInvalidDateRange) {
      setBookingFormError('Check-out date must be after check-in date.');
      return;
    }

    if (hasUnitDateConflict && unitAvailabilityConflicts) {
      const parts: string[] = [];
      if (unitAvailabilityConflicts.blockedConflicts.length > 0) {
        parts.push(`booked (${unitAvailabilityConflicts.blockedConflicts.join(', ')})`);
      }
      if (unitAvailabilityConflicts.pendingConflicts.length > 0) {
        parts.push(`held pending payment (${unitAvailabilityConflicts.pendingConflicts.join(', ')})`);
      }
      setBookingFormError(
        `Unit ${activeCalendarUnitCode} is unavailable: selected dates conflict with ${parts.join(' and ')}. Please choose different dates.`
      );
      return;
    }

    setIsProcessingPayment(true);

    try {
      const targetHoldUnitCode = normalizeUnitCode(
        selectedRoomOption?.unitCode || activeListingForBooking.code
      );
      if (unitAvailDocExists && targetHoldUnitCode && checkInDate && checkOutDate) {
        const holdResult = await holdPendingDatesForUnit(db, {
          unitCode: targetHoldUnitCode,
          checkInISO: checkInDate,
          checkOutISO: checkOutDate,
        });
        if (!holdResult.ok) {
          if (holdResult.reason === 'overlap') {
            setBookingFormError(
              holdResult.error ||
                `Unit ${targetHoldUnitCode} was just booked or held for those dates. Please choose different dates.`
            );
            if (holdResult.conflicts) {
              setUnitBlockedDates((prev) =>
                Array.from(new Set([...prev, ...holdResult.conflicts!.blockedConflicts]))
              );
              setUnitPendingDates((prev) =>
                Array.from(new Set([...prev, ...holdResult.conflicts!.pendingConflicts]))
              );
            }
          } else {
            setBookingFormError(
              holdResult.error || `Unable to hold dates for unit ${targetHoldUnitCode}.`
            );
          }
          setIsProcessingPayment(false);
          return;
        }
      }

      const bookingCode = `CG-${activeListingForBooking.code.replace('CH-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const qrCode = `VCHR-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
      const matchedVendor = firebaseService
        .getVendorListings()
        .find(
          (v) =>
            v.id === activeListingForBooking.vendorId ||
            v.id === activeListingForBooking.id ||
            v.businessName.toLowerCase().trim() === activeListingForBooking.realBusinessName.toLowerCase().trim()
        );

      const vendorId = activeListingForBooking.vendorId || matchedVendor?.id || activeListingForBooking.id;
      const vendorEmail = activeListingForBooking.ownerEmail || matchedVendor?.ownerEmail;
      const vendorUid = activeListingForBooking.ownerUid || matchedVendor?.ownerUid;
      const hostWaRaw =
        activeListingForBooking.whatsappNumber ||
        activeListingForBooking.ownerPhone ||
        matchedVendor?.whatsappNumber ||
        matchedVendor?.contactPhone ||
        '+60123456789';
      const hostWaDigits = formatMalaysiaWhatsAppDigits(hostWaRaw);
      const guestWaDigits = formatMalaysiaWhatsAppDigits(guestPhone.trim());

      const chosenUnitRoomLabel =
        selectedRoomOption?.label ||
        `${activeListingForBooking.code} Standard Room`;
      const chosenUnitCode = selectedRoomOption?.unitCode || activeListingForBooking.code;
      const checkInWindow =
        selectedRoomOption?.checkInWindow || activeListingForBooking.checkInWindow || '15:00';
      const checkOutWindow =
        selectedRoomOption?.checkOutWindow || activeListingForBooking.checkOutWindow || '12:00';

      const activePropertyTitle =
        activeListingForBooking.propertyName?.trim() ||
        activeListingForBooking.realBusinessName?.trim() ||
        chosenUnitCode;

      const effectiveGateway: AccommodationBooking['paymentGateway'] =
        gatewayPaused && !allowQrBypassPause ? 'manual_transfer' : selectedGateway;
      const hasProofOrRef = Boolean(paymentProofUrl || paymentReference.trim());
      const depositStatus: AccommodationBooking['depositPaymentStatus'] =
        hasProofOrRef || !gatewayPaused || allowQrBypassPause ? 'paid' : 'unpaid';

      const baseBooking: AccommodationBooking = {
        id: `cg_bk_${Date.now()}`,
        bookingCode,
        homestayId: vendorId,
        homestayName: activePropertyTitle,
        maskedTitle: chosenUnitCode,
        township: activeListingForBooking.township,
        ownerPhone: hostWaRaw,
        ownerName: activeListingForBooking.ownerName,
        vendorEmail,
        vendorUid,
        customerName: guestName.trim(),
        customerPhone: guestPhone.trim(),
        customerEmail: guestEmail.trim() || undefined,
        vehiclePlateNumber: trimmedPlate,
        numberOfGuests: parsedGuestCount,
        checkInDate,
        checkOutDate,
        nights,
        roomTypeName: chosenUnitRoomLabel,
        totalRoomPrice: totalPrice,
        depositAmount: 30,
        balanceToCollect: depositStatus === 'paid' ? balanceToCollect : totalPrice,
        bookingType: activeListingForBooking.bookingType,
        status:
          activeListingForBooking.bookingType === 'instant' && depositStatus === 'paid'
            ? 'confirmed'
            : 'pending_owner_approval',
        depositPaymentStatus: depositStatus,
        paymentGateway: effectiveGateway,
        paymentProofUrl: paymentProofUrl || undefined,
        paymentProofName: paymentProofName || undefined,
        paymentReference: paymentReference.trim() || undefined,
        isUnlocked: true,
        qrVoucherCode: qrCode,
        bundledPerks: getRevealedBundledPerks(activeListingForBooking.valueAddedBundlesConfig),
        createdAt: new Date().toISOString(),
        expiresAt:
          activeListingForBooking.bookingType === 'request'
            ? new Date(Date.now() + 30 * 60 * 1000).toISOString()
            : undefined,
        whatsappStatus: 'sent',
        notes: hasProofOrRef
          ? `RM30 deposit proof submitted via ${effectiveGateway.toUpperCase()}${paymentReference.trim() ? ` (Ref: ${paymentReference.trim()})` : ''}.`
          : 'Guest submitted booking confirmation directly to vendor (online gateway temporarily unavailable).',
      };

      const invoiceResult = await generateAndDispatchBookingInvoice({
        booking: baseBooking,
        checkInWindow,
        checkOutWindow,
      });

      const newBooking: AccommodationBooking = {
        ...baseBooking,
        invoiceNumber: invoiceResult.invoiceNumber,
        invoiceToken: invoiceResult.invoiceToken,
        invoiceUrl: invoiceResult.pdfDownloadUrl,
      };

      const proofLine =
        paymentProofUrl && !paymentProofUrl.startsWith('data:')
          ? `Proof of Payment Link: ${paymentProofUrl}`
          : paymentProofName
          ? `Proof of Payment Uploaded: ${paymentProofName} (View receipt in CamGo Vendor Alerts)`
          : paymentReference.trim()
          ? `Proof Reference: ${paymentReference.trim()}`
          : `Proof Status: Guest requested booking confirmation (no receipt uploaded yet)`;

      const paymentStatusLabel =
        depositStatus === 'paid'
          ? `RM30 Deposit: PAID / RECEIPT ATTACHED (${effectiveGateway.toUpperCase().replace(/_/g, ' ')})`
          : `RM30 Deposit: PENDING DIRECT ARRANGEMENT (Online Gateway Temporarily Unavailable)`;

      const hostWaText = [
        `*CamGo New Booking & Invoice (${invoiceResult.invoiceNumber})*`,
        `Booking Ref: ${bookingCode}`,
        `Unit / Room: ${chosenUnitRoomLabel}`,
        `Homestay: ${activePropertyTitle} (${activeListingForBooking.township})`,
        `Guest Name: ${guestName.trim()}`,
        `Guest Phone: ${guestPhone.trim()}`,
        `Vehicle Plate: ${trimmedPlate}`,
        `Number of Guests: ${parsedGuestCount}`,
        guestEmail.trim() ? `Guest Email: ${guestEmail.trim()}` : null,
        `Check-In: ${checkInDate} (${checkInWindow})`,
        `Check-Out: ${checkOutDate} (${checkOutWindow}) · ${nights} night${nights > 1 ? 's' : ''}`,
        `Total Stay Rate: RM ${totalPrice}`,
        paymentStatusLabel,
        `Balance Payable at Check-In: RM ${newBooking.balanceToCollect}`,
        paymentReference.trim() ? `Transaction Ref: ${paymentReference.trim()}` : null,
        proofLine,
        `Official PDF Invoice: ${invoiceResult.pdfDownloadUrl}`,
        `View Vendor Alert & Receipt: ${
          typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
            ? window.location.origin
            : 'https://camgo.my'
        }/vendor`,
      ]
        .filter(Boolean)
        .join('\n');

      const guestWaText = [
        `*CamGo Official Booking & Deposit Invoice (${invoiceResult.invoiceNumber})*`,
        `Status: PAID - RM 30.00 DEPOSIT`,
        `Stay: ${activePropertyTitle} (${chosenUnitCode} · ${activeListingForBooking.township})`,
        `Dates: ${checkInDate} (${checkInWindow}) -> ${checkOutDate} (${checkOutWindow})`,
        `Vehicle Plate: ${trimmedPlate} · Guests: ${parsedGuestCount}`,
        `Balance Payable to Host at Check-In: RM ${newBooking.balanceToCollect}`,
        `Unlocked Host Contact: ${activeListingForBooking.ownerName} (${hostWaRaw})`,
        `Download Official Invoice PDF: ${invoiceResult.pdfDownloadUrl}`,
      ].join('\n');

      setHostWhatsAppUrl(
        hostWaDigits ? `https://wa.me/${hostWaDigits}?text=${encodeURIComponent(hostWaText)}` : ''
      );
      setGuestWhatsAppUrl(
        guestWaDigits ? `https://wa.me/${guestWaDigits}?text=${encodeURIComponent(guestWaText)}` : ''
      );
      setLatestInvoicePdfBase64(invoiceResult.pdfBase64);
      setLatestInvoiceDelivery(invoiceResult.delivery);
      setUnlockedCheckInWindow(checkInWindow);
      setUnlockedCheckOutWindow(checkOutWindow);

      await firebaseService.saveAccommodationBooking(newBooking);

      // Dispatch Real-Time Vendor Booking & Proof Alert (triggers instant phone push notification + banner + alert modal)
      await firebaseService.createVendorBookingAlert({
        bookingId: newBooking.id,
        bookingCode: newBooking.bookingCode,
        bookingType: 'accommodation',
        vendorId,
        vendorName: activePropertyTitle,
        vendorEmail,
        vendorUid,
        guestName: newBooking.customerName,
        guestPhone: newBooking.customerPhone,
        guestEmail: newBooking.customerEmail,
        vehiclePlateNumber: trimmedPlate,
        numberOfGuests: parsedGuestCount,
        itemSummary: `${chosenUnitRoomLabel} (${nights} night${nights > 1 ? 's' : ''})`,
        checkInOrStart: checkInDate,
        checkOutOrEnd: checkOutDate,
        totalAmountRm: totalPrice,
        depositPaidRm: depositStatus === 'paid' ? 30 : 0,
        balanceDueRm: newBooking.balanceToCollect,
        paymentGateway: effectiveGateway,
        paymentReference: paymentReference.trim() || undefined,
        paymentProofUrl: paymentProofUrl || undefined,
        paymentProofName: paymentProofName || undefined,
        invoiceNumber: invoiceResult.invoiceNumber,
        invoiceUrl: invoiceResult.pdfDownloadUrl,
        whatsappNotified: true,
      });

      // Open Voucher Confirmation Modal
      setUnlockedBooking(newBooking);
      setActiveListingForBooking(null);
      setPaymentProofUrl(null);
      setPaymentProofName('');
      setPaymentReference('');
      setVehiclePlateNumber('');
      setNumberOfGuests('1');
      setIsZoomedPaymentQrOpen(false);
    } catch (err) {
      console.error('Booking submission error:', err);
      setBookingFormError('Could not complete booking submission. Please try again.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  return (
    <div className={`fixed inset-0 z-[120] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="stays" />
      {/* Full-Width Black Top Header */}
      <header className="relative z-30 w-full shrink-0 bg-black border-b border-white/15 px-4 py-3 sm:px-6">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
              <BedDouble className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {language === 'bm'
                  ? 'Inap Desa & Penginapan Yang Disahkan Cameron Highlands'
                  : 'Cameron Highlands Verified Homestays & Stays'}
              </h2>
              <p className="text-[11px] sm:text-xs text-stone-400 leading-snug whitespace-normal break-words">
                Browse verified homestays, apartments &amp; chalets in Cameron Highlands
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full bg-stone-900 hover:bg-stone-800 text-stone-200 hover:text-white border border-white/20 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <div
        className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y flex flex-col justify-start"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
      {/* Full-Width Search & Township Filter Sub-Bar */}
      <div className="w-full bg-black/95 border-b border-white/10 px-4 py-3 sm:px-6 shrink-0">
        <div className="max-w-6xl mx-auto space-y-2.5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by code (e.g. CH-07), township (Kea Farm), or landmark..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-white placeholder-stone-500 focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>

            {/* Booking Type Filter */}
            <div className="flex items-center gap-1 bg-stone-900/90 p-1 rounded-xl border border-stone-800 text-xs shrink-0 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setSelectedBookingType('all')}
                className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  selectedBookingType === 'all' ? 'bg-emerald-600 text-white shadow' : 'text-stone-400 hover:text-white'
                }`}
              >
                All Types
              </button>
              <button
                onClick={() => setSelectedBookingType('instant')}
                className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer flex items-center gap-1 ${
                  selectedBookingType === 'instant' ? 'bg-emerald-600 text-white shadow' : 'text-stone-400 hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3 text-amber-300" />
                <span>Instant Confirm</span>
              </button>
              <button
                onClick={() => setSelectedBookingType('request')}
                className={`px-3 py-1.5 rounded-lg font-bold text-[11px] transition-all cursor-pointer flex items-center gap-1 ${
                  selectedBookingType === 'request' ? 'bg-emerald-600 text-white shadow' : 'text-stone-400 hover:text-white'
                }`}
              >
                <Clock className="w-3 h-3 text-cyan-300" />
                <span>30-Min SLA</span>
              </button>
            </div>

            {/* Availability Toggle */}
            <button
              onClick={() => setOnlyAvailable(!onlyAvailable)}
              className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                onlyAvailable
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-300'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${onlyAvailable ? 'bg-emerald-400 animate-pulse' : 'bg-stone-600'}`} />
              Available Today Only
            </button>
          </div>

          {/* Township Horizontal Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
            {townshipFilterOptions.map((town) => (
              <button
                key={town}
                onClick={() => setSelectedTownship(town)}
                className={`px-3 py-1 rounded-full font-bold text-[11px] whitespace-nowrap transition-all cursor-pointer ${
                  selectedTownship === town
                    ? 'bg-emerald-500 text-stone-950 font-black shadow-md shadow-emerald-950/80'
                    : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
                }`}
              >
                {town === 'all' ? 'All Townships' : town}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-6xl mx-auto w-full p-4 sm:p-6 space-y-8">
        {/* Accommodation Listings Multi-Card Grid Grouped & Sorted by Township */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((idx) => (
              <div
                key={`accom-skel-${idx}`}
                className="min-h-[420px] rounded-2xl bg-stone-900/95 border border-emerald-500/25 flex flex-col justify-between overflow-hidden"
              >
                <div className="h-[132px] w-full skeleton-shimmer shrink-0" />
                <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="h-4 w-3/4 rounded-lg skeleton-shimmer" />
                    <div className="h-3 w-11/12 rounded-md skeleton-shimmer" />
                    <div className="flex gap-1.5 pt-0.5">
                      <div className="h-5 w-24 rounded-md skeleton-shimmer" />
                      <div className="h-5 w-28 rounded-md skeleton-shimmer" />
                    </div>
                  </div>
                  <div className="pt-2 border-t border-stone-800 space-y-2">
                    <div className="flex items-end justify-between">
                      <div className="space-y-1">
                        <div className="h-3.5 w-28 rounded-md skeleton-shimmer" />
                        <div className="h-3 w-32 rounded-md skeleton-shimmer" />
                      </div>
                      <div className="h-5 w-20 rounded-md skeleton-shimmer" />
                    </div>
                    <div className="h-10 w-full rounded-xl skeleton-shimmer" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : listings.length === 0 ? (
          <div className="p-10 text-center rounded-3xl bg-stone-900/60 border border-stone-800 space-y-4 max-w-xl mx-auto my-6">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto text-emerald-400 shadow-inner">
              <Building className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-lg font-bold text-white">No Homestays or Stays Listed Yet</h4>
              <p className="text-xs text-stone-400 leading-relaxed">
                Only active vendor listings created and managed by administrators or verified hosts appear here.
              </p>
            </div>
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="p-12 text-center rounded-3xl bg-stone-900/60 border border-stone-800 space-y-3">
            <BedDouble className="w-10 h-10 text-stone-500 mx-auto" />
            <h4 className="text-base font-bold text-white">No homestays match your selected filter</h4>
            <p className="text-xs text-stone-400">Try switching townships or clearing the search query.</p>
            <button
              onClick={() => {
                setSelectedTownship('all');
                setSelectedBookingType('all');
                setSearchQuery('');
                setOnlyAvailable(false);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer shadow hover:bg-emerald-500"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {townshipGroups.map(({ township, items }) => (
              <section key={township} className="space-y-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-stone-800/80">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h3 className="text-base sm:text-lg font-black text-white tracking-tight">
                      {township}
                    </h3>
                    <span className="text-xs text-stone-400 font-medium tabular-nums">
                      · {items.length} {language === 'bm' ? 'Penginapan Yang Disahkan' : items.length === 1 ? 'Verified Stay' : 'Verified Stays'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {items.map((stay) => {
                    const isAvailable = stay.roomAvailabilityStatus === 'rooms_available';
                    const isLimited = stay.roomAvailabilityStatus === 'limited_units';
                    const isSoldOut = stay.roomAvailabilityStatus === 'fully_booked';
                    const displayPropertyName =
                      stay.propertyName?.trim() ||
                      stay.realBusinessName?.trim() ||
                      `Unit ${stay.code}`;
                    const galleryList = getStayGalleryPhotos(stay);
                    const activePhotoIdx = Math.min(
                      cardGalleryIdx[stay.id] ?? 0,
                      Math.max(0, galleryList.length - 1)
                    );
                    const activePhotoUrl = galleryList[activePhotoIdx] || stay.coverImage;
                    const hasLiveReviews = Boolean(
                      stay.reviewCount && stay.reviewCount > 0 && stay.rating > 0
                    );

                    return (
                      <div
                        key={stay.id}
                        className="h-full rounded-2xl bg-stone-900/95 border border-emerald-500/40 shadow-2xl shadow-emerald-950/30 flex flex-col justify-between overflow-hidden group relative"
                      >
                        {/* Top Image & Badges */}
                        <div className="relative h-[148px] shrink-0 overflow-hidden bg-stone-950">
                          <img
                            src={safeSrc(activePhotoUrl, DEFAULT_PLACE_IMAGE)}
                            alt={`Unit ${stay.code}`}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-transparent to-black/45 pointer-events-none" />

                          {/* Top Row: Unit Code + Real-Time Availability & Booking Type */}
                          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-md border border-white/20 text-white font-mono font-bold text-[10px] shadow-md truncate">
                                {normalizeUnitCode(stay.code) || stay.code}
                              </span>
                              {isAvailable && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-stone-950 text-[9.5px] font-black uppercase whitespace-nowrap">
                                  Properties Available
                                </span>
                              )}
                              {isLimited && (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-stone-950 text-[9.5px] font-black uppercase whitespace-nowrap">
                                  Limited Units
                                </span>
                              )}
                              {isSoldOut && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[9.5px] font-black uppercase whitespace-nowrap">
                                  Fully Booked
                                </span>
                              )}
                            </div>
                            {stay.bookingType === 'instant' ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-600/95 backdrop-blur-md text-white font-black text-[10px] flex items-center gap-1 shadow-md shrink-0 whitespace-nowrap">
                                <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                                <span>Instant</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-amber-600/95 backdrop-blur-md text-white font-black text-[10px] flex items-center gap-1 shadow-md shrink-0 whitespace-nowrap">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>30m SLA</span>
                              </span>
                            )}
                          </div>

                          {/* Location, Gallery Dots & Live Rating over image bottom */}
                          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 text-xs text-stone-300">
                            <span className="flex items-center gap-1 font-bold text-white text-[11px] truncate">
                              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              {stay.township}
                            </span>

                            {galleryList.length > 1 && (
                              <div className="flex items-center gap-1 bg-black/55 px-1.5 py-1 rounded-full backdrop-blur-sm">
                                {galleryList.slice(0, 5).map((_, idx) => (
                                  <button
                                    key={`${stay.id}-dot-${idx}`}
                                    type="button"
                                    aria-label={`Photo ${idx + 1}`}
                                    onClick={() =>
                                      setCardGalleryIdx((prev) => ({ ...prev, [stay.id]: idx }))
                                    }
                                    className={`rounded-full transition-all cursor-pointer ${
                                      idx === activePhotoIdx
                                        ? 'w-3 h-1.5 bg-emerald-400'
                                        : 'w-1.5 h-1.5 bg-white/50 hover:bg-white'
                                    }`}
                                  />
                                ))}
                              </div>
                            )}

                            {hasLiveReviews ? (
                              <span className="text-[11px] text-amber-400 font-bold tabular-nums shrink-0 bg-black/65 px-2 py-0.5 rounded-md">
                                ★ {stay.rating.toFixed(1)} ({stay.reviewCount})
                              </span>
                            ) : (
                              <span className="text-[10px] text-stone-200 font-semibold shrink-0 bg-black/65 px-2 py-0.5 rounded-md border border-white/15">
                                New / No ratings yet
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Clean Scannable Card Body (Unit Code ONLY — no property name or bed/bath clutter) */}
                        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="min-w-0 space-y-2">
                            <div className="space-y-0.5">
                              <h4 className="font-mono font-black text-sm text-white leading-snug group-hover:text-emerald-300 transition-colors">
                                Unit {normalizeUnitCode(stay.code) || stay.code}
                              </h4>
                              <p className="text-[11px] text-stone-400 line-clamp-2">
                                {stay.proximityDesc}
                              </p>
                            </div>

                            {/* Dedicated Parking & Kitchen Row */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-300 pt-1 border-t border-stone-800/70">
                              <span className="inline-flex items-center gap-1">
                                <ParkingCircle className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                                <span className="capitalize">{formatParkingTypeLabel(stay.parkingType)}</span>
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Utensils className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>
                                  {formatKitchenStatusLabel(stay.cookingPermitted, stay.kitchenNotes) ||
                                    'No Cooking'}
                                </span>
                              </span>
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-stone-800/80 shrink-0 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMoreStay(stay);
                                setLightboxPhotoIdx(null);
                              }}
                              className="px-3 min-h-[42px] py-2 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer bg-stone-800 hover:bg-stone-700 border border-teal-500/40 text-teal-300 active:scale-[0.98]"
                            >
                              <Info className="w-3.5 h-3.5" />
                              <span>More Info</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSoldOut}
                              onClick={() => setActiveListingForBooking(stay)}
                              className={`flex-1 min-h-[42px] py-2 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition-all shadow-lg active:scale-[0.98] ${
                                isSoldOut
                                  ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                                  : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950 hover:shadow-emerald-950/80 cursor-pointer'
                              }`}
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isSoldOut ? 'Sold Out' : 'Lock Room'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
      </div>

      {/* POP-UP MODAL: FULL PROPERTY DETAILS, SPECS, RATES & GALLERY ("MORE INFO") */}
      {resolvedMoreStay && (() => {
        const stay = resolvedMoreStay;
        const photos = resolvedMorePhotos.length > 0 ? resolvedMorePhotos : [DEFAULT_PLACE_IMAGE];
        const isAvailable = stay.roomAvailabilityStatus === 'rooms_available';
        const isLimited = stay.roomAvailabilityStatus === 'limited_units';
        const isSoldOut = stay.roomAvailabilityStatus === 'fully_booked';
        const displayName =
          stay.propertyName?.trim() || stay.realBusinessName?.trim() || `Unit ${stay.code}`;
        const hasLiveReviews = Boolean(stay.reviewCount && stay.reviewCount > 0 && stay.rating > 0);
        const rawWeekday = hasPriceValue(stay.weekdayPricePerNight)
          ? stay.weekdayPricePerNight
          : stay.pricePerNight > 0
          ? stay.pricePerNight
          : undefined;
        const rawWeekend = hasPriceValue(stay.weekendPricePerNight)
          ? stay.weekendPricePerNight
          : undefined;
        const rawHoliday = hasPriceValue(stay.holidayPricePerNight)
          ? stay.holidayPricePerNight
          : hasPriceValue(stay.peakPricePerNight)
          ? stay.peakPricePerNight
          : undefined;
        const firstActiveRaw = [rawWeekday, rawWeekend, rawHoliday].find((r) => hasPriceValue(r));
        const lowestActiveNumeric =
          [rawWeekday, rawWeekend, rawHoliday].map((r) => parseRateValue(r)).find((n) => n > 0) ?? 0;
        const doorBalanceDisplay =
          lowestActiveNumeric > 0 ? Math.max(0, lowestActiveNumeric - 30) : stay.balanceToCollect;
        const doorBalanceIsRange = isPriceRangeText(firstActiveRaw);
        const parkingLabel = formatParkingTypeLabel(stay.parkingType);
        const kitchenLabel = formatKitchenStatusLabel(stay.cookingPermitted, stay.kitchenNotes);
        const visibleBundles = getRevealedBundledPerks(stay.valueAddedBundlesConfig);
        const enabledAddons = (stay.amenityAddons || []).filter((a) => a.enabled);
        const activeLightboxIdx =
          lightboxPhotoIdx !== null ? Math.min(lightboxPhotoIdx, Math.max(0, photos.length - 1)) : null;

        return (
          <>
            <div
              className="fixed inset-0 z-[135] flex items-center justify-center p-2.5 sm:p-5 bg-black/85 backdrop-blur-md"
              onClick={() => {
                setLightboxPhotoIdx(null);
                setActiveMoreStay(null);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label={`${displayName} property details`}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-5xl max-h-[92vh] bg-stone-950 border border-emerald-500/35 rounded-3xl shadow-2xl text-stone-100 flex flex-col overflow-hidden"
              >
                {/* Pop-Up Modal Header */}
                <header className="w-full shrink-0 bg-black border-b border-white/15 px-4 sm:px-6 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => {
                          setLightboxPhotoIdx(null);
                          setActiveMoreStay(null);
                        }}
                        aria-label="Back to stays"
                        className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
                      >
                        <ArrowLeft className="w-4 h-4 text-emerald-400" />
                      </button>
                      <span className="px-2 py-0.5 rounded-md bg-black/80 border border-white/20 text-white font-mono font-bold text-[11px] shrink-0">
                        {stay.code}
                      </span>
                      {isAvailable && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-stone-950 text-[10px] font-black uppercase whitespace-nowrap">
                          Properties Available
                        </span>
                      )}
                      {isLimited && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-400 text-stone-950 text-[10px] font-black uppercase whitespace-nowrap">
                          Limited Units
                        </span>
                      )}
                      {isSoldOut && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-black uppercase whitespace-nowrap">
                          Fully Booked
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setLightboxPhotoIdx(null);
                          setActiveMoreStay(null);
                        }}
                        aria-label="Close stay details"
                        className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </header>

                {/* Scrollable Pop-Up Modal Body */}
                <div
                  className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-5"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    {/* Left 2 Columns: Property Header, Info & Photo Gallery Grid */}
                    <div className="lg:col-span-2 space-y-5">
                      <div className="p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h2 className="text-xl sm:text-2xl font-black text-white">{displayName}</h2>
                            <p className="text-xs sm:text-sm text-stone-300 mt-0.5">
                              Unit {stay.code} · {stay.proximityDesc}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              <span className="px-2.5 py-0.5 rounded-md bg-stone-950 border border-stone-800 text-xs font-bold text-stone-200 inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                                {stay.township}
                              </span>
                              {hasLiveReviews ? (
                                <span className="px-2.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-400/30 text-xs font-bold text-amber-300 tabular-nums">
                                  ★ {stay.rating.toFixed(1)} ({stay.reviewCount} reviews)
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-md bg-stone-950 border border-stone-800 text-xs font-semibold text-stone-300">
                                  New / No ratings yet
                                </span>
                              )}
                            </div>
                          </div>
                          {stay.bookingType === 'instant' ? (
                            <span className="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                              Instant Confirm
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              30m Host SLA
                            </span>
                          )}
                        </div>

                        {/* Key Specs Pills */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800">
                            <span className="text-[10px] uppercase font-bold text-stone-500 block">
                              Capacity
                            </span>
                            <span className="text-xs font-bold text-white flex items-center gap-1.5 mt-1">
                              <Users className="w-3.5 h-3.5 text-emerald-400" />
                              {stay.maxGuests > 0 ? `Max ${stay.maxGuests} Guests` : 'On request'}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800">
                            <span className="text-[10px] uppercase font-bold text-stone-500 block">
                              Bathrooms
                            </span>
                            <span className="text-xs font-bold text-white flex items-center gap-1.5 mt-1">
                              <Bath className="w-3.5 h-3.5 text-cyan-400" />
                              {stay.bathrooms > 0
                                ? `${stay.bathrooms} ${stay.bathrooms === 1 ? 'Bath' : 'Baths'}`
                                : 'Standard'}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800">
                            <span className="text-[10px] uppercase font-bold text-stone-500 block">
                              Bedrooms
                            </span>
                            <span className="text-xs font-bold text-white flex items-center gap-1.5 mt-1">
                              <BedDouble className="w-3.5 h-3.5 text-amber-300" />
                              {stay.bedrooms > 0
                                ? `${stay.bedrooms} ${stay.bedrooms === 1 ? 'Bed' : 'Beds'}`
                                : 'Studio / Suite'}
                            </span>
                          </div>
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800">
                            <span className="text-[10px] uppercase font-bold text-stone-500 block">
                              Check-In / Out
                            </span>
                            <span className="text-xs font-bold text-white flex items-center gap-1.5 mt-1 font-mono">
                              <Clock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                              In: {stay.checkInWindow || '15:00'} · Out: {stay.checkOutWindow || '12:00'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Description & Facilities */}
                      <div className="p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-4">
                        <div>
                          <h3 className="text-sm font-black text-white mb-1.5">Property Overview</h3>
                          <p className="text-xs sm:text-sm text-stone-300 leading-relaxed whitespace-pre-line">
                            {stay.description ||
                              `Verified Cameron Highlands accommodation (${stay.code}) in ${stay.township}. Lock your dates securely with a RM30 deposit.`}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-800">
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1">
                            <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                              <ParkingCircle className="w-4 h-4 text-sky-400" />
                              {parkingLabel}
                            </span>
                            {stay.parkingDetails && (
                              <p className="text-xs text-stone-400">{stay.parkingDetails}</p>
                            )}
                          </div>
                          <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 space-y-1">
                            <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                              <Utensils className="w-4 h-4 text-amber-300" />
                              {kitchenLabel || 'Standard Stay Pantry'}
                            </span>
                            {stay.kitchenNotes && (
                              <p className="text-xs text-stone-400">{stay.kitchenNotes}</p>
                            )}
                          </div>
                        </div>

                        {(stay.breakfastIncluded || visibleBundles.length > 0 || enabledAddons.length > 0) && (
                          <div className="pt-2 border-t border-stone-800 space-y-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                              Included Perks &amp; Add-Ons
                            </h4>
                            <div className="flex flex-wrap gap-2">
                              {stay.breakfastIncluded && (
                                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-bold inline-flex items-center gap-1.5">
                                  <Coffee className="w-3.5 h-3.5" />
                                  Breakfast Included
                                </span>
                              )}
                              {visibleBundles.map((perk, idx) => (
                                <span
                                  key={`more-perk-${idx}`}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 text-xs font-semibold"
                                >
                                  {perk}
                                </span>
                              ))}
                              {enabledAddons.map((addon) => (
                                <span
                                  key={`more-addon-${addon.id}`}
                                  className="px-2.5 py-1 rounded-lg bg-stone-800 text-stone-200 border border-stone-700 text-xs font-medium"
                                >
                                  +{addon.name} (RM{addon.priceRm})
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-stone-800">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-1">
                            House Rules &amp; Check-In Policy
                          </h4>
                          <p className="text-xs text-stone-300 leading-relaxed whitespace-pre-line">
                            {stay.houseRules ||
                              'Observe quiet hours after 11:00 PM & present your CamGo booking voucher upon check-in.'}
                          </p>
                        </div>
                      </div>

                      {/* Full Uploaded Photo Gallery Grid (Click to Enlarge Popup) */}
                      <div className="p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-black text-white flex items-center gap-2">
                            <Images className="w-4 h-4 text-emerald-400" />
                            <span>Stay Photo Gallery ({photos.length})</span>
                          </h3>
                          <span className="text-[11px] text-emerald-300/90 font-medium inline-flex items-center gap-1">
                            <ZoomIn className="w-3.5 h-3.5" />
                            Click any photo to view larger
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {photos.map((photoUrl, idx) => (
                            <button
                              key={`more-grid-${idx}`}
                              type="button"
                              onClick={() => setLightboxPhotoIdx(idx)}
                              className="group relative aspect-video rounded-xl overflow-hidden border border-stone-800 hover:border-emerald-400/70 transition-all cursor-pointer"
                            >
                              <img
                                src={safeSrc(photoUrl, DEFAULT_PLACE_IMAGE)}
                                alt={`${displayName} gallery ${idx + 1}`}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                                <span className="opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-lg bg-black/80 border border-white/20 text-[10px] font-bold text-white inline-flex items-center gap-1">
                                  <ZoomIn className="w-3 h-3 text-emerald-400" />
                                  Enlarge
                                </span>
                              </div>
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-mono text-white">
                                {idx === 0 ? 'Cover' : `Photo ${idx + 1}`}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Guest Reviews Section (Strictly real user reviews only — empty until submitted) */}
                      {(() => {
                        const realReviews = Array.isArray((stay as unknown as { guestReviews?: unknown[] }).guestReviews)
                          ? ((stay as unknown as { guestReviews: Array<{ id?: string; author?: string; rating?: number; comment?: string; createdAt?: string }> }).guestReviews)
                          : [];
                        return (
                          <div className="p-5 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-black text-white">Guest Reviews</h3>
                              {realReviews.length > 0 && (
                                <span className="text-xs font-bold text-amber-300 tabular-nums">
                                  {realReviews.length} {realReviews.length === 1 ? 'review' : 'reviews'}
                                </span>
                              )}
                            </div>
                            {realReviews.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-stone-700/90 bg-stone-950/60 p-4 text-center space-y-1">
                                <p className="text-xs font-semibold text-stone-300">
                                  No guest reviews yet
                                </p>
                                <p className="text-[11px] text-stone-500">
                                  Reviews will appear here only after verified guests submit feedback on their stay.
                                </p>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {realReviews.map((rev, rIdx) => (
                                  <div
                                    key={rev.id || `review-${rIdx}`}
                                    className="rounded-xl bg-stone-950 border border-stone-800 p-3 space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="font-bold text-white">
                                        {rev.author || 'Verified Guest'}
                                      </span>
                                      {typeof rev.rating === 'number' && rev.rating > 0 && (
                                        <span className="text-amber-400 font-bold tabular-nums">
                                          ★ {rev.rating.toFixed(1)}
                                        </span>
                                      )}
                                    </div>
                                    {rev.comment && (
                                      <p className="text-[11px] text-stone-300 leading-relaxed">
                                        {rev.comment}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Right Column: Rates & Booking Summary */}
                    <div className="space-y-4">
                      <div className="p-5 rounded-2xl bg-stone-900 border border-emerald-500/35 space-y-4 lg:sticky lg:top-0 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                          <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                            Nightly Rates &amp; Lock Fee
                          </span>
                          <span className="font-mono text-xs font-bold text-stone-300">{stay.code}</span>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs">
                            <span className="text-stone-400">Weekdays (Sun – Thu)</span>
                            <span className="font-black text-emerald-300 tabular-nums">
                              {formatPriceDisplay(rawWeekday)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs">
                            <span className="text-stone-400">Weekends (Fri – Sun)</span>
                            <span className="font-black text-amber-300 tabular-nums">
                              {formatPriceDisplay(rawWeekend)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs">
                            <span className="text-stone-400">School &amp; Public Holidays</span>
                            <span className="font-black text-rose-300 tabular-nums">
                              {formatPriceDisplay(rawHoliday)}
                            </span>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/25 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-stone-300">Lock Fee (FPX/Card):</span>
                            <span className="font-black text-emerald-400">RM 30.00</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-stone-300">Door Balance:</span>
                            <span className="font-bold text-amber-300 tabular-nums">
                              {lowestActiveNumeric > 0
                                ? doorBalanceIsRange
                                  ? `From RM ${doorBalanceDisplay}`
                                  : `RM ${doorBalanceDisplay}`
                                : 'Rate pending'}
                            </span>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 text-[11px] text-stone-400 flex items-start gap-2">
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>
                            Exact street address and verified host contact unlock immediately after RM30 deposit confirmation.
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={isSoldOut}
                          onClick={() => setActiveListingForBooking(stay)}
                          className={`w-full py-3 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            isSoldOut
                              ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950 shadow-lg'
                          }`}
                        >
                          <Lock className="w-4 h-4" />
                          <span>{isSoldOut ? 'Sold Out Today' : 'Pay RM30 & Lock Property'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Stay Photo Gallery Bigger Picture Popup Lightbox */}
            {activeLightboxIdx !== null && (
              <div
                className="fixed inset-0 z-[165] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setLightboxPhotoIdx(null);
                }}
              >
                <div
                  className="w-full max-w-5xl flex flex-col items-center gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="w-full flex items-center justify-between gap-3 px-2 py-2 border-b border-white/10 bg-[#08130f]/95 rounded-2xl">
                    <div className="min-w-0 flex-1">
                      <p className="no-mobile-clamp text-sm sm:text-base font-heading font-extrabold text-white leading-snug whitespace-normal break-words">{displayName}</p>
                      <p className="text-xs text-stone-400 font-mono">
                        Unit {stay.code} · Photo {activeLightboxIdx + 1} of {photos.length}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLightboxPhotoIdx(null)}
                      aria-label="Close photo popup"
                      className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div
                    ref={stayLightboxSwipe.setContainerRef}
                    {...stayLightboxSwipe.swipeHandlers}
                    style={{ touchAction: 'none' }}
                    className="relative w-full flex items-center justify-center bg-stone-950/90 border border-stone-800 rounded-2xl p-2 sm:p-3 shadow-2xl overflow-hidden overscroll-contain select-none"
                  >
                    <img
                      src={safeSrc(photos[activeLightboxIdx], DEFAULT_PLACE_IMAGE)}
                      alt={`${displayName} photo ${activeLightboxIdx + 1}`}
                      draggable={false}
                      style={stayLightboxSwipe.swipeTrackStyle}
                      className="max-h-[78vh] w-auto max-w-full rounded-xl object-contain select-none"
                    />
                    {photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label="Previous photo"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxPhotoIdx(
                              (activeLightboxIdx - 1 + photos.length) % photos.length
                            );
                          }}
                          className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/75 hover:bg-black border border-white/25 text-white cursor-pointer transition-colors z-10"
                        >
                          <ChevronLeft className="w-6 h-6" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next photo"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxPhotoIdx((activeLightboxIdx + 1) % photos.length);
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/75 hover:bg-black border border-white/25 text-white cursor-pointer transition-colors z-10"
                        >
                          <ChevronRight className="w-6 h-6" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* BOOKING & PAY-TO-REVEAL LOCK MODAL */}
      {activeListingForBooking && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="w-full max-w-lg bg-stone-900 border border-emerald-500/40 rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4 shadow-2xl relative max-h-[92vh] overflow-y-auto no-scrollbar">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-base text-white leading-snug whitespace-normal break-words">Lock Homestay Dates</h3>
                  <p className="text-[11px] text-stone-400 leading-snug whitespace-normal break-words">
                    Listing: <span className="font-bold text-emerald-400">{activeListingForBooking.code}</span> · {activeListingForBooking.township}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveListingForBooking(null)}
                aria-label="Close booking dialog"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Selected Unit Summary */}
            <div className="p-3 rounded-2xl bg-stone-950 border border-stone-800 flex items-center gap-3">
              <img
                src={safeSrc(activeListingForBooking.coverImage, DEFAULT_PLACE_IMAGE)}
                alt={activeListingForBooking.propertyName || activeListingForBooking.realBusinessName}
                className="w-16 h-16 rounded-xl object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <span className="font-black text-sm text-white truncate block">
                  {activeListingForBooking.propertyName?.trim() ||
                    activeListingForBooking.realBusinessName?.trim() ||
                    `Unit ${activeListingForBooking.code}`}
                </span>
                <span className="font-mono text-[11px] text-emerald-400 font-bold truncate block">
                  Unit {selectedRoomOption?.unitCode || activeListingForBooking.code}
                </span>
                <p className="text-[11px] text-stone-400 truncate">📍 {activeListingForBooking.proximityDesc}</p>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-300 mt-0.5 tabular-nums">
                  <span>
                    {activeListingForBooking.maxGuests > 0
                      ? `Max ${activeListingForBooking.maxGuests} Guests`
                      : 'Max Guests: —'}
                  </span>
                  <span>·</span>
                  <span>
                    {activeListingForBooking.bathrooms > 0
                      ? `${activeListingForBooking.bathrooms} ${activeListingForBooking.bathrooms === 1 ? 'Bathroom' : 'Bathrooms'}`
                      : 'Bathrooms: —'}
                  </span>
                  {activeListingForBooking.bedrooms > 0 && (
                    <>
                      <span>·</span>
                      <span>{activeListingForBooking.bedrooms} Bedrooms</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-emerald-400 font-bold mt-1">
                  {activeListingForBooking.reviewCount > 0 && activeListingForBooking.rating > 0 ? (
                    <span>★ {activeListingForBooking.rating.toFixed(1)} ({activeListingForBooking.reviewCount})</span>
                  ) : (
                    <span className="text-stone-400">New / No ratings yet</span>
                  )}
                  <span>·</span>
                  <span>{activeListingForBooking.bookingType === 'instant' ? '⚡ Instant Confirm' : '⏱️ 30m WhatsApp SLA'}</span>
                </div>
              </div>
            </div>

            {/* Form */}
            <form onSubmit={handleLockHomestay} className="space-y-4 text-xs">
              {/* Select Available Unit */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <label className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block">
                  Select Unit Code
                </label>
                <select
                  value={selectedRoomOption?.id || ''}
                  onChange={(e) => setSelectedRoomOptionId(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {availableRoomOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mandatory Booking.com / Airbnb-style Travel Date Range Calendar Dropdown */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <TravelDateRangePopover
                  checkInISO={checkInDate}
                  checkOutISO={checkOutDate}
                  blockedDates={unitBlockedDates}
                  pendingDates={unitPendingDates}
                  isLoading={isLoadingUnitAvail}
                  label="Select Travel Dates (Mandatory)"
                  onChange={({ checkInISO: nextIn, checkOutISO: nextOut }) => {
                    setCheckInDate(nextIn);
                    setCheckOutDate(nextOut);
                    setBookingFormError(null);
                  }}
                />
                <div className="flex items-center justify-between text-[11px] text-stone-400 pt-1">
                  <span>Duration: <strong>{nights} night{nights > 1 ? 's' : ''}</strong></span>
                  <span>
                    Applied Rate (
                    {rateTier === 'holiday'
                      ? 'School & Public Holidays'
                      : rateTier === 'weekend'
                      ? 'Weekends'
                      : 'Weekdays'}
                    ):{' '}
                    <strong className="text-white">
                      {hasPriceValue(activeNightlyRawDisplay)
                        ? isPriceRangeText(activeNightlyRawDisplay)
                          ? `${formatPriceDisplay(activeNightlyRawDisplay)} / night (from RM ${activeNightlyRate})`
                          : `${formatPriceDisplay(activeNightlyRawDisplay)} / night`
                        : activeNightlyRate > 0
                        ? `RM ${activeNightlyRate} / night`
                        : 'Pending vendor rate'}
                    </strong>
                  </span>
                </div>

                {expandedStayNightsList &&
                  expandedStayNightsList.length > 0 &&
                  (stayPricingBreakdown.holidayNights > 0 ||
                    (stayPricingBreakdown.weekdayNights > 0 &&
                      stayPricingBreakdown.weekendNights > 0)) && (
                    <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-950/25 px-2.5 py-1.5 text-[11px] text-fuchsia-100 space-y-0.5">
                      <div className="font-semibold">
                        Auto-tallied:{' '}
                        {[
                          stayPricingBreakdown.weekdayNights > 0
                            ? `${stayPricingBreakdown.weekdayNights} weekday`
                            : null,
                          stayPricingBreakdown.weekendNights > 0
                            ? `${stayPricingBreakdown.weekendNights} weekend`
                            : null,
                          stayPricingBreakdown.holidayNights > 0
                            ? `${stayPricingBreakdown.holidayNights} public holiday`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        {stayPricingBreakdown.totalPrice > 0
                          ? ` = RM ${stayPricingBreakdown.totalPrice}`
                          : ''}
                      </div>
                      {stayPricingBreakdown.holidayMatches.length > 0 && (
                        <div className="text-[10px] text-fuchsia-300">
                          MY/Pahang Holiday:{' '}
                          {stayPricingBreakdown.holidayMatches
                            .map((h) => h.name)
                            .join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                {isLoadingUnitAvail ? (
                  <p className="text-[11px] text-stone-400 pt-1 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400 shrink-0" />
                    <span>Checking live availability for unit {activeCalendarUnitCode}...</span>
                  </p>
                ) : hasInvalidDateRange ? (
                  <div className="mt-1.5 rounded-xl border border-amber-500/40 bg-amber-950/60 px-2.5 py-2 text-[11px] text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span>Check-out date must be after check-in date.</span>
                  </div>
                ) : hasUnitDateConflict && unitAvailabilityConflicts ? (
                  <div className="mt-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-200 space-y-0.5">
                    <div className="font-bold flex items-center gap-1.5 text-rose-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Unit {activeCalendarUnitCode} unavailable for selected dates
                    </div>
                    {unitAvailabilityConflicts.blockedConflicts.length > 0 && (
                      <p>Booked: {unitAvailabilityConflicts.blockedConflicts.join(', ')}</p>
                    )}
                    {unitAvailabilityConflicts.pendingConflicts.length > 0 && (
                      <p>Held pending payment: {unitAvailabilityConflicts.pendingConflicts.join(', ')}</p>
                    )}
                  </div>
                ) : unitAvailDocExists && unitAvailabilityConflicts ? (
                  <div className="mt-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300 font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Unit {activeCalendarUnitCode} is available for your selected dates.
                  </div>
                ) : null}

                {(activeWeekdayRate > 0 || activeWeekendRate > 0 || activeHolidayRate > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1.5">
                    <button
                      type="button"
                      disabled={activeWeekdayRate <= 0}
                      onClick={() => setRateTier('weekday')}
                      className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        rateTier === 'weekday'
                          ? 'bg-emerald-600/20 border-emerald-400 text-emerald-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-white'
                      }`}
                    >
                      Weekdays: {formatPriceDisplay(activeWeekdayDisplay)}
                    </button>
                    <button
                      type="button"
                      disabled={activeWeekendRate <= 0}
                      onClick={() => setRateTier('weekend')}
                      className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        rateTier === 'weekend'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-white'
                      }`}
                    >
                      Weekends: {formatPriceDisplay(activeWeekendDisplay)}
                    </button>
                    <button
                      type="button"
                      disabled={activeHolidayRate <= 0}
                      onClick={() => setRateTier('holiday')}
                      className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        rateTier === 'holiday'
                          ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-white'
                      }`}
                    >
                      Holidays: {formatPriceDisplay(activeHolidayDisplay)}
                    </button>
                  </div>
                )}
              </div>

              {/* Guest Information */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2.5">
                <span className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block">
                  2. Guest Details (For Host WhatsApp Voucher)
                </span>
                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Encik Roslan Ahmad"
                    required
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">WhatsApp Phone *</label>
                    <input
                      type="text"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="+6012-3456789"
                      required
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">Email (Optional — For Invoice PDF)</label>
                    <input
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="guest@gmail.com"
                      className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">
                      Vehicle Plate Number *
                    </label>
                    <div className="relative">
                      <Car className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={vehiclePlateNumber}
                        onChange={(e) => setVehiclePlateNumber(e.target.value.toUpperCase())}
                        onBlur={() => setVehiclePlateNumber((prev) => prev.trim().toUpperCase())}
                        placeholder="e.g. VKA 1234"
                        required
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white font-mono uppercase text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-300 block mb-1">
                      Number of Guests *
                    </label>
                    <div className="relative">
                      <Users className="w-3.5 h-3.5 text-teal-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="number"
                        min={1}
                        max={50}
                        step={1}
                        value={numberOfGuests}
                        onChange={(e) => setNumberOfGuests(e.target.value)}
                        placeholder="1"
                        required
                        className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white font-mono tabular-nums text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Payment Gateway Selection */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block">
                    3. Select Payment Gateway for RM30 Deposit
                  </span>
                  {paymentGatewayNotice.enabled && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase">
                      Online Gateway Paused
                    </span>
                  )}
                </div>

                {paymentGatewayNotice.enabled && (
                  <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold text-amber-200 leading-snug">
                        {paymentGatewayNotice.title}
                      </p>
                      <p className="text-[11px] text-amber-100/85 leading-relaxed">
                        {paymentGatewayNotice.message}
                      </p>
                    </div>
                  </div>
                )}

                <div className={`grid ${resolvedPaymentQrUrl ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2`}>
                  {[
                    { id: 'billplz', name: 'Billplz', sub: 'FPX / Maybank2u', isQr: false },
                    { id: 'toyyibpay', name: 'ToyyibPay', sub: 'FPX Direct', isQr: false },
                    { id: 'stripe', name: 'Stripe', sub: 'Visa / Mastercard', isQr: false },
                    ...(resolvedPaymentQrUrl
                      ? [{ id: 'duitnow_qr', name: 'DuitNow QR', sub: 'Scan & Pay RM30', isQr: true }]
                      : []),
                  ].map((gw) => {
                    const isDisabled = paymentGatewayNotice.enabled && !gw.isQr;
                    return (
                      <button
                        key={gw.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setSelectedGateway(gw.id as any)}
                        className={`p-2.5 rounded-xl border text-center transition-all ${
                          isDisabled
                            ? 'bg-stone-900 border-stone-800 text-stone-500 opacity-45 cursor-not-allowed'
                            : selectedGateway === gw.id
                            ? 'bg-emerald-500/20 border-emerald-400 text-white font-bold cursor-pointer'
                            : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer'
                        }`}
                      >
                        <span className="font-bold text-xs block">{gw.name}</span>
                        <span className="text-[10px] text-stone-400">{gw.sub}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Vendor / Admin Uploaded Deposit QR Code Card */}
                {safeSrc(resolvedPaymentQrUrl) && (
                  <div className="p-3 rounded-2xl bg-stone-900/95 border border-emerald-500/35 flex flex-col sm:flex-row items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => setIsZoomedPaymentQrOpen(true)}
                      className="p-2 bg-white rounded-xl shadow-lg border border-stone-700 shrink-0 cursor-pointer hover:scale-[1.02] transition-transform"
                      title="Tap to zoom QR code"
                    >
                      <img
                        src={safeSrc(resolvedPaymentQrUrl)}
                        alt="RM30 Deposit Payment QR Code"
                        className="w-28 h-28 object-contain"
                      />
                    </button>
                    <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                      <div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase">
                          <QrCode className="w-3 h-3" />
                          <span>Scan &amp; Pay RM30.00 Deposit</span>
                        </span>
                        <p className="text-[11px] text-stone-300 mt-1 leading-relaxed">
                          Scan with your banking app or eWallet, pay <strong className="text-white">RM 30.00</strong>, then upload your receipt or reference ID in Section 4 below.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGateway('duitnow_qr');
                            setIsZoomedPaymentQrOpen(true);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ZoomIn className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Zoom QR</span>
                        </button>
                        <a
                          href={safeSrc(resolvedPaymentQrUrl)}
                          download={`CamGo-Deposit-QR-${activeListingForBooking.code}.png`}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Save QR</span>
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Proof of Payment Upload & Transaction Reference */}
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-black uppercase text-emerald-400 tracking-wider block">
                    4. Proof of Payment (Sent to Host WhatsApp &amp; Vendor Alert)
                  </span>
                  {paymentProofUrl && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] font-bold uppercase">
                      Routed to Host &amp; Alert
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="flex-1 px-3 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-dashed border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {isUploadingProof
                        ? 'Processing Receipt...'
                        : paymentProofName
                        ? `Uploaded: ${paymentProofName}`
                        : 'Upload Payment Receipt (Image / PDF)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleUploadProof}
                      className="hidden"
                    />
                  </label>
                </div>

                {paymentProofUrl && (
                  <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-stone-900 border border-emerald-500/35">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {paymentProofUrl.startsWith('data:image') || /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(paymentProofUrl) || paymentProofUrl.includes('firebasestorage') ? (
                        <img
                          src={safeSrc(paymentProofUrl)}
                          alt="Payment proof"
                          className="w-12 h-12 rounded-lg object-cover border border-stone-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                          <FileCheck2 className="w-5 h-5 text-emerald-400" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="text-[11px] font-bold text-emerald-300 block truncate">
                          <FileCheck2 className="w-3.5 h-3.5 inline mr-1" />
                          {paymentProofName || 'Payment Receipt Ready'}
                        </span>
                        <span className="text-[10px] text-stone-400 block">
                          Routes automatically to Host&apos;s WhatsApp &amp; Vendor Alert phone banner on Submit
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentProofUrl(null);
                        setPaymentProofName('');
                      }}
                      className="p-1.5 rounded-lg bg-stone-800 hover:bg-rose-600/30 text-stone-400 hover:text-rose-300 transition-colors cursor-pointer shrink-0"
                      title="Remove uploaded receipt"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-stone-300 block mb-1">
                    Payment Reference / Transaction ID {paymentGatewayNotice.enabled ? '(Optional if direct arrangement)' : ''}
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => {
                      setPaymentReference(e.target.value);
                      setBookingFormError(null);
                    }}
                    placeholder="e.g. FPX-20261119-8821 (or upload receipt above)"
                    className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-white text-xs focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {bookingFormError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{bookingFormError}</span>
                </div>
              )}

              {/* Financial Summary */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-300 font-semibold">Total Room Rate ({nights} nights):</span>
                  <span className="font-bold text-white tabular-nums">
                    {isPriceRangeText(activeNightlyRawDisplay) ? `From RM ${totalPrice}` : `RM ${totalPrice}`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pb-2 border-b border-emerald-500/20">
                  <span className="text-emerald-400 font-bold">Lock Fee Deposit (Pay Now):</span>
                  <span className="text-sm font-black text-emerald-400 tabular-nums">RM 30</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-amber-300 font-bold">Balance to Pay Host at Door:</span>
                  <span className="text-sm font-black text-amber-300 tabular-nums">
                    {isPriceRangeText(activeNightlyRawDisplay) ? `From RM ${balanceToCollect}` : `RM ${balanceToCollect}`}
                  </span>
                </div>
              </div>

              {/* More Information Expandable Panel (shown when guest clicks More Information before Pay) */}
              {showMoreInfo && (
                <div className="p-3.5 rounded-2xl bg-stone-950 border border-teal-500/40 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                    <span className="font-black text-teal-300 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5" />
                      <span>Stay Description, House Rules &amp; Reminders</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMoreInfo(false)}
                      className="text-stone-400 hover:text-white text-[11px] font-bold cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>

                  {activeListingForBooking.description && (
                    <div>
                      <span className="text-[10px] font-bold uppercase text-stone-400 block">About This Unit</span>
                      <p className="text-stone-200 leading-relaxed mt-0.5 whitespace-pre-line">
                        {activeListingForBooking.description}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                      <span className="text-stone-400 block">Check-In / Check-Out</span>
                      <strong className="text-white font-mono">
                        {selectedRoomOption?.checkInWindow || activeListingForBooking.checkInWindow || '15:00'} /{' '}
                        {selectedRoomOption?.checkOutWindow || activeListingForBooking.checkOutWindow || '12:00'}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-stone-900 border border-stone-800">
                      <span className="text-stone-400 block">Breakfast &amp; Cooking</span>
                      <strong className="text-white">
                        {selectedRoomOption?.breakfastIncluded ? 'Breakfast Included' : 'No Breakfast'} ·{' '}
                        {formatKitchenStatusLabel(
                          selectedRoomOption?.cookingPermitted,
                          selectedRoomOption?.kitchenNotes
                        ) || 'No Cooking'}
                      </strong>
                    </div>
                  </div>

                  {(selectedRoomOption?.parkingType || selectedRoomOption?.parkingDetails) && (
                    <div className="flex items-start gap-2 text-[11px] text-stone-300">
                      <ParkingCircle className="w-3.5 h-3.5 text-teal-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Parking:</strong>{' '}
                        {formatParkingTypeLabel(selectedRoomOption.parkingType)}
                        {selectedRoomOption.parkingDetails ? ` — ${selectedRoomOption.parkingDetails}` : ''}
                      </span>
                    </div>
                  )}

                  {selectedRoomOption?.kitchenNotes && (
                    <div className="flex items-start gap-2 text-[11px] text-stone-300">
                      <Utensils className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Kitchen &amp; Facilities:</strong> {selectedRoomOption.kitchenNotes}
                      </span>
                    </div>
                  )}

                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-[11px]">
                    <strong className="block text-amber-300 mb-0.5">House Rules &amp; Important Reminders:</strong>
                    <span className="whitespace-pre-line">
                      {selectedRoomOption?.houseRules ||
                        activeListingForBooking.houseRules ||
                        'Please observe quiet hours after 11:00 PM, no smoking indoors, and present your CamGo booking voucher upon check-in.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Action Buttons: More Information + Clear Guest Submit Button */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMoreInfo((prev) => !prev)}
                  className="px-4 py-3 rounded-2xl bg-stone-800 hover:bg-stone-700 border border-teal-500/40 text-teal-300 font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Info className="w-4 h-4 shrink-0" />
                  <span>{showMoreInfo ? 'Hide Information' : 'More Information'}</span>
                </button>
                <button
                  type="submit"
                  disabled={
                    !activeCalendarUnitCode ||
                    !checkInDate ||
                    !checkOutDate ||
                    isProcessingPayment ||
                    isUploadingProof ||
                    isLoadingUnitAvail ||
                    hasInvalidDateRange ||
                    hasUnitDateConflict
                  }
                  className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-stone-950 font-black text-xs cursor-pointer shadow-xl shadow-emerald-950/60 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isProcessingPayment ? (
                    <span>Sending Booking &amp; Alerting Vendor...</span>
                  ) : isUploadingProof ? (
                    <span>Uploading Proof of Payment...</span>
                  ) : (
                    <>
                      <Send className="w-4 h-4 shrink-0" />
                      <span>
                        {paymentGatewayNotice.enabled
                          ? 'Submit Booking & Confirm to Vendor'
                          : 'Submit Booking & Pay RM30 Deposit'}
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveListingForBooking(null);
                    setBookingFormError(null);
                    setShowMoreInfo(false);
                  }}
                  className="px-4 py-3 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRMED BOOKING VOUCHER MODAL */}
      {unlockedBooking && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-3 sm:p-4 bg-black/95 backdrop-blur-md">
          <div className="w-full max-w-md bg-stone-900 border border-emerald-500/50 rounded-3xl p-5 sm:p-6 text-stone-100 space-y-4 shadow-2xl relative max-h-[92dvh] overflow-y-auto no-scrollbar">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                    {unlockedBooking.depositPaymentStatus === 'paid' ? 'Deposit & Proof Routed' : 'Booking Submitted'}
                  </span>
                  <h3 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-base text-white leading-snug whitespace-normal break-words">Booking Sent to Vendor &amp; WhatsApp!</h3>
                </div>
              </div>
              <button
                onClick={() => setUnlockedBooking(null)}
                aria-label="Close voucher modal"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-950/60 border border-emerald-500/35 flex items-start gap-2.5 text-xs text-emerald-200">
              <BellRing className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Vendor instant push alert &amp; proof of payment have been dispatched to the Vendor Portal and queued for WhatsApp delivery.
              </span>
            </div>

            {/* QR Code Voucher */}
            <div className="bg-stone-950 border border-emerald-500/40 rounded-2xl p-4 text-center space-y-2">
              <p className="text-[11px] text-stone-400 font-medium">
                Present this QR code to host upon check-in to verify booking
              </p>
              {safeSrc(voucherQrUrl) ? (
                <div className="inline-block p-2.5 bg-white rounded-2xl shadow-xl">
                  <img src={safeSrc(voucherQrUrl)} alt="Voucher QR Code" className="w-36 h-36 sm:w-40 sm:h-40 object-contain" />
                </div>
              ) : (
                <div className="w-36 h-36 mx-auto bg-stone-800 rounded-2xl flex items-center justify-center text-xs text-stone-500">
                  Generating QR...
                </div>
              )}
              <div className="font-mono text-xs font-bold text-emerald-400">
                BOOKING CODE: {unlockedBooking.bookingCode}
              </div>
            </div>

            {/* Stay & Guest Summary (No complete street address shown) */}
            <div className="bg-stone-950/80 border border-stone-800 rounded-2xl p-4 space-y-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider block">
                  {language === 'bm' ? 'Penginapan Yang Disahkan & Pekan' : 'Verified Stay & Township'}
                </span>
                <p className="font-black text-base text-white">{unlockedBooking.homestayName}</p>
                <p className="text-xs text-stone-400 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{unlockedBooking.township || 'Cameron Highlands'} · {unlockedBooking.checkInDate} to {unlockedBooking.checkOutDate}</span>
                </p>
              </div>

              {/* Submitted Guest & Proof of Payment Summary */}
              <div className="p-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs space-y-1.5">
                {unlockedBooking.invoiceNumber && (
                  <div className="flex items-center justify-between pb-1 border-b border-stone-800">
                    <span className="text-stone-400">Official Invoice:</span>
                    <span className="font-mono font-bold text-teal-300">{unlockedBooking.invoiceNumber}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-stone-400">Guest:</span>
                  <span className="font-bold text-white">{unlockedBooking.customerName} ({unlockedBooking.customerPhone})</span>
                </div>
                {(unlockedBooking.vehiclePlateNumber || unlockedBooking.numberOfGuests) && (
                  <div className="flex items-center justify-between">
                    <span className="text-stone-400">Vehicle / Guests:</span>
                    <span className="font-mono font-bold text-amber-300">
                      {unlockedBooking.vehiclePlateNumber || 'N/A'} · {unlockedBooking.numberOfGuests || 1} Guest{(unlockedBooking.numberOfGuests || 1) > 1 ? 's' : ''}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-stone-400">Unlocked Host:</span>
                  <span className="font-bold text-emerald-300">{unlockedBooking.ownerName} ({unlockedBooking.ownerPhone})</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-stone-400">Gateway / Ref:</span>
                  <span className="font-mono text-emerald-300 uppercase">
                    {unlockedBooking.paymentGateway.replace(/_/g, ' ')} {unlockedBooking.paymentReference ? `· ${unlockedBooking.paymentReference}` : ''}
                  </span>
                </div>
                {unlockedBooking.paymentProofName && (
                  <div className="flex items-center justify-between">
                    <span className="text-stone-400">Receipt Uploaded:</span>
                    <span className="text-emerald-300 font-semibold truncate max-w-[170px]">{unlockedBooking.paymentProofName}</span>
                  </div>
                )}
              </div>

              {latestInvoiceDelivery && (
                <div className="p-2.5 rounded-xl bg-stone-900/80 border border-stone-800 text-[11px] text-stone-300 space-y-1">
                  <span className="font-bold text-emerald-300 block">Automated Invoice Delivery Status:</span>
                  <p>
                    {latestInvoiceDelivery.whatsappApiConfigured && (latestInvoiceDelivery.hostDispatched || latestInvoiceDelivery.guestDispatched)
                      ? 'WhatsApp Business API dispatched official PDF invoice automatically.'
                      : 'Official PDF Invoice generated & ready for instant download or 1-tap WhatsApp delivery below.'}
                    {latestInvoiceDelivery.emailDispatched ? ' Email copy with PDF sent to guest.' : ''}
                  </p>
                </div>
              )}

              {/* Download Official PDF Invoice CTA */}
              <button
                type="button"
                onClick={() =>
                  downloadOfficialInvoicePdf({
                    booking: unlockedBooking,
                    checkInWindow: unlockedCheckInWindow,
                    checkOutWindow: unlockedCheckOutWindow,
                    pdfBase64: latestInvoicePdfBase64,
                  })
                }
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-stone-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>Download Official PDF Invoice ({unlockedBooking.invoiceNumber || `INV-${unlockedBooking.bookingCode}`})</span>
              </button>

              {/* Host & Guest WhatsApp Notification CTAs */}
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-stone-400 block uppercase">Host WhatsApp Voucher</span>
                    <span className="font-bold text-xs text-emerald-400 block truncate">{unlockedBooking.ownerPhone}</span>
                  </div>
                  <a
                    href={
                      hostWhatsAppUrl ||
                      `https://wa.me/${(unlockedBooking.ownerPhone || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                        `CamGo Paid Booking ${unlockedBooking.bookingCode}\nInvoice: ${unlockedBooking.invoiceNumber || `INV-${unlockedBooking.bookingCode}`}\nStay: ${unlockedBooking.homestayName}\nGuest: ${unlockedBooking.customerName} (${unlockedBooking.customerPhone})\nVehicle: ${unlockedBooking.vehiclePlateNumber || 'N/A'} · Guests: ${unlockedBooking.numberOfGuests || 1}\nDates: ${unlockedBooking.checkInDate} to ${unlockedBooking.checkOutDate}\nDoor Balance: RM${unlockedBooking.balanceToCollect}`
                      )}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow cursor-pointer shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Send to Host</span>
                  </a>
                </div>

                {guestWhatsAppUrl && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold text-stone-400 block uppercase">Guest Copy (WhatsApp)</span>
                      <span className="font-bold text-xs text-teal-300 block truncate">{unlockedBooking.customerPhone}</span>
                    </div>
                    <a
                      href={guestWhatsAppUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-teal-500/40 text-teal-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Send Copy to Me</span>
                    </a>
                  </div>
                )}
              </div>

              {/* Cash at door reminder */}
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                <span className="text-xs text-amber-300 font-semibold">Balance Payable to Host at Check-In:</span>
                <span className="text-base font-black text-amber-300">RM {unlockedBooking.balanceToCollect}</span>
              </div>
            </div>

            <button
              onClick={() => setUnlockedBooking(null)}
              className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer"
            >
              Done / Return to Stays
            </button>
          </div>
        </div>
      )}

      {/* Zoomed Deposit QR Code Lightbox */}
      {isZoomedPaymentQrOpen && safeSrc(resolvedPaymentQrUrl) && (
        <div
          className="fixed inset-0 z-[165] flex items-center justify-center p-4 bg-black/95 backdrop-blur-md"
          onClick={() => setIsZoomedPaymentQrOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-stone-900 border border-emerald-500/45 rounded-3xl p-5 space-y-4 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <span className="text-xs font-black uppercase text-emerald-300 tracking-wider">
                RM30 Deposit QR Code
              </span>
              <button
                type="button"
                onClick={() => setIsZoomedPaymentQrOpen(false)}
                aria-label="Close QR zoom"
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-white rounded-2xl inline-block shadow-xl">
              <img
                src={safeSrc(resolvedPaymentQrUrl)}
                alt="Zoomed RM30 Deposit QR"
                className="w-64 h-64 object-contain"
              />
            </div>
            <p className="text-xs text-stone-300">
              Scan to pay <strong className="text-emerald-300">RM 30.00</strong> deposit, then upload your receipt in Section 4.
            </p>
            <a
              href={safeSrc(resolvedPaymentQrUrl)}
              download={`CamGo-Deposit-QR-${activeListingForBooking?.code || 'stay'}.png`}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Save QR Code Image</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
