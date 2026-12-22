import { VendorListing, VendorVerificationStatus } from '../types';
import { resolveVendorSectorKey } from '../utils/sectorIsolation';

export type VendorRouteSlug =
  | 'accommodation'
  | 'deliveries'
  | 'taxi'
  | 'cakes-bakeries'
  | 'food-services';

export interface VendorRouteMatch {
  isVendorRoute: boolean;
  isSelectHub: boolean;
  vendorId: string | null;
  sectorSlug: VendorRouteSlug | null;
}

export interface SectorNavLabels {
  overview: string;
  profile: string;
  reservations: string;
  promotions: string;
  analytics: string;
  billing: string;
}

export interface SectorConfigDefinition {
  slug: VendorRouteSlug;
  label: string;
  shortLabel: string;
  description: string;
  badgeClasses: string;
  accentTextClasses: string;
  sidebarLabels: SectorNavLabels;
  tab4Title: string;
  tab4Subtitle: string;
  showPaymentQr: boolean;
  showHalalControls: boolean;
  showServiceFulfillment: boolean;
  showTaxiDutyControls: boolean;
  showDeliveryControls: boolean;
  showAccommodationHint: boolean;
  defaultMenuLabel: string;
}

export const SECTOR_CONFIGS: Record<VendorRouteSlug, SectorConfigDefinition> = {
  accommodation: {
    slug: 'accommodation',
    label: 'Accommodation & Homestays',
    shortLabel: 'Accommodation',
    description: 'Homestays, apartments, chalets, guesthouses & landed stays',
    badgeClasses: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    accentTextClasses: 'text-emerald-300',
    sidebarLabels: {
      overview: 'Overview',
      profile: 'Listing & Units',
      reservations: 'Homestay (Pay-to-Reveal)',
      promotions: 'Deals & Offers',
      analytics: 'Analytics',
      billing: 'Team & Plan',
    },
    tab4Title: 'Payments & Stay Controls',
    tab4Subtitle: 'Configure unit types, check-in/out times, seasonal rates, parking, and DuitNow RM30 deposit QR.',
    showPaymentQr: true,
    showHalalControls: false,
    showServiceFulfillment: false,
    showTaxiDutyControls: false,
    showDeliveryControls: false,
    showAccommodationHint: true,
    defaultMenuLabel: 'House Rules / Brochure PDF URL',
  },
  deliveries: {
    slug: 'deliveries',
    label: 'Deliveries & Surprise Gifts',
    shortLabel: 'Deliveries',
    description: 'Surprise delivery, hampers, bouquets & highland courier dispatch',
    badgeClasses: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    accentTextClasses: 'text-sky-300',
    sidebarLabels: {
      overview: 'Overview',
      profile: 'Profile & Zones',
      reservations: 'Delivery Zones & Fees',
      promotions: 'Promo Deals',
      analytics: 'Analytics',
      billing: 'Team & Plan',
    },
    tab4Title: 'Payments & Delivery Controls',
    tab4Subtitle: 'Manage coverage townships, delivery slots, cutoff time, vehicle type, base fee & per-km rate.',
    showPaymentQr: true,
    showHalalControls: false,
    showServiceFulfillment: true,
    showTaxiDutyControls: false,
    showDeliveryControls: true,
    showAccommodationHint: false,
    defaultMenuLabel: 'Catalog / Delivery Rate Card PDF URL',
  },
  taxi: {
    slug: 'taxi',
    label: 'Taxi & Private Transfers',
    shortLabel: 'Taxi & Transfers',
    description: 'Point-to-point taxis, vans, rentals & private highland transfers',
    badgeClasses: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    accentTextClasses: 'text-amber-300',
    sidebarLabels: {
      overview: 'Overview',
      profile: 'Vehicle & Profile',
      reservations: 'Routes & Fares',
      promotions: 'Transfer Deals',
      analytics: 'Analytics',
      billing: 'Team & Plan',
    },
    tab4Title: 'Payments & Driver Controls',
    tab4Subtitle: 'Update vehicle model, plate number, passenger/luggage capacity, standard routes & On-Duty status.',
    showPaymentQr: false,
    showHalalControls: false,
    showServiceFulfillment: false,
    showTaxiDutyControls: true,
    showDeliveryControls: false,
    showAccommodationHint: false,
    defaultMenuLabel: 'Standard Fare Sheet / Route PDF URL',
  },
  'cakes-bakeries': {
    slug: 'cakes-bakeries',
    label: 'Cakes & Bakeries',
    shortLabel: 'Cakes & Bakeries',
    description: 'Custom cakes, scones, pastries, dessert boxes & pre-order bakes',
    badgeClasses: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    accentTextClasses: 'text-rose-300',
    sidebarLabels: {
      overview: 'Overview',
      profile: 'Bakery Profile',
      reservations: 'Menu & Pre-Orders',
      promotions: 'Bundle Deals',
      analytics: 'Analytics',
      billing: 'Team & Plan',
    },
    tab4Title: 'Payments & Pre-Order Controls',
    tab4Subtitle: 'Set halal status, minimum pre-order lead time, custom cake instructions, pickup/delivery & deposit QR.',
    showPaymentQr: true,
    showHalalControls: true,
    showServiceFulfillment: true,
    showTaxiDutyControls: false,
    showDeliveryControls: false,
    showAccommodationHint: false,
    defaultMenuLabel: 'Cake Menu / Price List PDF URL',
  },
  'food-services': {
    slug: 'food-services',
    label: 'Food Services & Cafés',
    shortLabel: 'Food Services',
    description: 'Restaurants, steamboat, cafés, tea houses & street dining',
    badgeClasses: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
    accentTextClasses: 'text-teal-300',
    sidebarLabels: {
      overview: 'Overview',
      profile: 'Restaurant Profile',
      reservations: 'Menu & Pricing',
      promotions: 'Deals & Offers',
      analytics: 'Analytics',
      billing: 'Team & Plan',
    },
    tab4Title: 'Payments & Dining Controls',
    tab4Subtitle: 'Manage dine-in/takeaway/delivery toggles, halal status, seating capacity & menu catalog.',
    showPaymentQr: false,
    showHalalControls: true,
    showServiceFulfillment: true,
    showTaxiDutyControls: false,
    showDeliveryControls: false,
    showAccommodationHint: false,
    defaultMenuLabel: 'Menu PDF / Digital Catalog URL',
  },
};

export const VALID_SECTOR_SLUGS: VendorRouteSlug[] = [
  'accommodation',
  'deliveries',
  'taxi',
  'cakes-bakeries',
  'food-services',
];

/**
 * Resolves a VendorListing into one of the 5 canonical bookmarkable sector route slugs.
 */
export function resolveVendorRouteSlug(
  vendor: Pick<VendorListing, 'category' | 'subCategory' | 'businessName'> | null | undefined
): VendorRouteSlug {
  if (!vendor) return 'food-services';
  const sectorKey = resolveVendorSectorKey(vendor as VendorListing);
  const sub = String(vendor.subCategory || '').toLowerCase();
  const name = String(vendor.businessName || '').toLowerCase();

  if (sectorKey === 'accommodation') return 'accommodation';
  if (sectorKey === 'surprise_delivery' || sectorKey === 'surprise_planner') return 'deliveries';
  if (
    sub === 'taxi_ehailing' ||
    sectorKey === 'vehicle_rental' ||
    sub.startsWith('rental_') ||
    name.includes('taxi') ||
    name.includes('teksi')
  ) {
    return 'taxi';
  }
  if (
    sub === 'fb_bakeries' ||
    sub === 'cake_shop_bakery' ||
    (sectorKey === 'food_beverage' && (name.includes('cake') || name.includes('bakery') || name.includes('kek')))
  ) {
    return 'cakes-bakeries';
  }
  return 'food-services';
}

export function getSectorConfig(slug: VendorRouteSlug | null | undefined): SectorConfigDefinition {
  if (slug && slug in SECTOR_CONFIGS) {
    return SECTOR_CONFIGS[slug];
  }
  return SECTOR_CONFIGS['food-services'];
}

export function buildVendorSelectRoute(): string {
  return '/vendor/select';
}

export function buildVendorRoute(vendorId: string, sectorSlug: VendorRouteSlug): string {
  return `/vendor/${encodeURIComponent(vendorId)}/${sectorSlug}`;
}

export function parseVendorRoute(pathname: string): VendorRouteMatch {
  const clean = (pathname || '').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  const lower = clean.toLowerCase();

  if (lower === '/vendor/select') {
    return { isVendorRoute: true, isSelectHub: true, vendorId: null, sectorSlug: null };
  }

  const parts = clean.split('/').filter(Boolean);
  if (parts[0]?.toLowerCase() === 'vendor') {
    if (parts.length >= 3) {
      const vendorId = decodeURIComponent(parts[1]);
      const rawSlug = parts[2].toLowerCase() as VendorRouteSlug;
      const sectorSlug = VALID_SECTOR_SLUGS.includes(rawSlug) ? rawSlug : null;
      return { isVendorRoute: true, isSelectHub: false, vendorId, sectorSlug };
    }
    if (parts.length === 2 && parts[1].toLowerCase() !== 'select') {
      return {
        isVendorRoute: true,
        isSelectHub: false,
        vendorId: decodeURIComponent(parts[1]),
        sectorSlug: null,
      };
    }
    return { isVendorRoute: true, isSelectHub: false, vendorId: null, sectorSlug: null };
  }

  return { isVendorRoute: false, isSelectHub: false, vendorId: null, sectorSlug: null };
}

export function getVerificationPillMeta(status: VendorVerificationStatus | string | undefined): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'verified':
      return {
        label: 'Verified Partner',
        classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
    case 'pending':
      return {
        label: 'Pending Review',
        classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
    case 'rejected':
    case 'unverified':
    default:
      return {
        label: 'Action Needed',
        classes: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      };
  }
}

export function getMytWelcomeGreeting(date: Date = new Date()): {
  en: string;
  bm: string;
} {
  try {
    const hourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kuala_Lumpur',
      hour: '2-digit',
      hour12: false,
    }).format(date);
    const hour = Number(hourStr) % 24;
    if (hour >= 5 && hour < 12) {
      return { en: 'Good morning', bm: 'Selamat pagi' };
    }
    if (hour >= 12 && hour < 18) {
      return { en: 'Good afternoon', bm: 'Selamat tengah hari' };
    }
    return { en: 'Good evening', bm: 'Selamat petang' };
  } catch {
    return { en: 'Good day', bm: 'Salam sejahtera' };
  }
}

export interface VendorCompletionResult {
  percent: number;
  isComplete: boolean;
  missingFields: string[];
}

export function computeVendorCompletion(
  vendor: VendorListing | null | undefined,
  sectorSlug: VendorRouteSlug
): VendorCompletionResult {
  if (!vendor) {
    return { percent: 0, isComplete: false, missingFields: ['Business profile'] };
  }

  const config = getSectorConfig(sectorSlug);
  const checks: Array<{ ok: boolean; label: string }> = [
    { ok: Boolean(vendor.businessName?.trim()), label: 'Business name' },
    { ok: Boolean(vendor.whatsappNumber?.trim() && vendor.whatsappNumber.replace(/\D/g, '').length >= 9), label: 'WhatsApp number' },
    { ok: Boolean(vendor.coverImage?.trim()), label: 'Cover photo' },
    { ok: Boolean(vendor.description?.trim()), label: 'Description' },
    { ok: Boolean(vendor.address?.trim()), label: 'Street address' },
  ];

  if (config.showPaymentQr) {
    checks.push({ ok: Boolean(vendor.paymentQrUrl?.trim()), label: 'DuitNow QR code' });
  }

  const done = checks.filter((c) => c.ok).length;
  const percent = Math.round((done / checks.length) * 100);
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.label);
  return {
    percent,
    isComplete: missingFields.length === 0,
    missingFields,
  };
}
