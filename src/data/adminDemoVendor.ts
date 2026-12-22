/**
 * Internal Admin-Only Demo Vendor Listing (`admin@camgo.my`)
 * Strictly for inspecting and refactoring the Vendor Dashboard UI.
 * Never persisted to Firestore or exposed in public directories.
 */
import type { OperatingHours, VendorListing } from '../types';

export const ADMIN_DEMO_VENDOR_ID = 'demo-admin-vendor-preview';
export const ADMIN_DEMO_VENDOR_EMAIL = 'admin@camgo.my';

export function isAdminDemoVendor(vendorId?: string | null): boolean {
  return vendorId === ADMIN_DEMO_VENDOR_ID;
}

const DEFAULT_DEMO_HOURS: OperatingHours = {
  from: '09:00',
  to: '22:00',
  isOpen: true,
};

export function createAdminDemoVendorListing(adminUid?: string): VendorListing {
  const now = new Date();
  const nextYear = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  return {
    id: ADMIN_DEMO_VENDOR_ID,
    ownerUid: adminUid || 'admin-demo-preview',
    ownerEmail: ADMIN_DEMO_VENDOR_EMAIL,
    businessName: 'CamGo Admin Demo Stay (Preview)',
    propertyName: 'CamGo Admin Demo Stay (Preview)',
    verificationStatus: 'verified',
    category: 'accommodation',
    subCategory: 'homestay_apartment',
    township: 'Tanah Rata',
    address: 'Jalan Persiaran Camellia, 39000 Tanah Rata, Cameron Highlands, Pahang',
    contactPhone: '+60120000000',
    whatsappNumber: '+60120000000',
    description:
      'Internal sandbox vendor listing owned by admin@camgo.my for previewing and refactoring the CamGo Vendor Dashboard. Changes remain local to this preview session and never appear in public directories.',
    operatingHours: DEFAULT_DEMO_HOURS,
    coverImage:
      'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1000&q=80',
    galleryImages: [
      'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1000&q=80',
    ],
    coordinates: { lat: 4.4706, lng: 101.3765 },
    isBookingEnabled: true,
    realTimeStatus: 'open',
    parkingStatus: 'private_available',
    roomAvailabilityStatus: 'rooms_available',
    enabledFlags: {
      operatingStatus: true,
      diyHarvestStatus: false,
      parkingStatus: true,
      roomAvailabilityStatus: true,
      motorbikeFleetStatus: false,
      dietaryTagsEnabled: false,
    },
    dietaryTags: [],
    sectorSpecifics: {
      accommodation: {
        selectedUnitId: 'demo-unit-ch1',
        apartment: {
          totalUnits: 2,
        },
        units: [
          {
            id: 'demo-unit-ch1',
            unitCode: 'CH-1',
            unitLabel: 'CH-1',
            isAvailable: true,
            checkInTime: '15:00',
            checkOutTime: '12:00',
            parkingType: 'private_available',
            parkingDetails: '1 covered private bay',
            breakfastIncluded: false,
            roomsPerUnit: 3,
            bathrooms: 2,
            cookingPermitted: true,
            kitchenNotes: 'Induction cooker, kettle, fridge, halal utensils',
            houseRules: 'No smoking indoors. Quiet hours after 11:00 PM.',
            roomTypes: [
              {
                id: 'demo-rt-1',
                name: 'Standard Unit',
                quantity: 1,
                pricePerNight: 180,
                weekdayPricePerNight: 180,
                weekendPricePerNight: 240,
                holidayPricePerNight: 320,
                bedConfig: '2 Queen + 1 Single',
                maxOccupancy: 5,
              },
            ],
          },
          {
            id: 'demo-unit-ch2',
            unitCode: 'CH-2',
            unitLabel: 'CH-2',
            isAvailable: true,
            checkInTime: '15:00',
            checkOutTime: '12:00',
            parkingType: 'private_available',
            parkingDetails: '2 open parking bays',
            breakfastIncluded: false,
            roomsPerUnit: 2,
            bathrooms: 1,
            cookingPermitted: true,
            kitchenNotes: 'Fridge, microwave, kettle',
            houseRules: 'No pets. Present CamGo booking voucher upon check-in.',
            roomTypes: [
              {
                id: 'demo-rt-2',
                name: 'Cozy Suite',
                quantity: 1,
                pricePerNight: 150,
                weekdayPricePerNight: 150,
                weekendPricePerNight: 210,
                holidayPricePerNight: 280,
                bedConfig: '1 Queen + 1 Sofa Bed',
                maxOccupancy: 4,
              },
            ],
          },
        ],
      },
    },
    tier: 'monthly_pro',
    billingCadence: 'monthly',
    tierExpiresAt: nextYear,
    isSponsored: false,
    profileHealthScore: 92,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
