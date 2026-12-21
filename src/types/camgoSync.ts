export type CitizenshipTier = 'mykad' | 'foreigner';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type HighwayRoute = 'FT59' | 'FT185' | 'FT102' | 'LOCAL';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TicketTierPrices {
  adult: number;
  child: number;
  senior: number;
}

export interface TicketMatrixPricing {
  mykad: TicketTierPrices;
  foreigner: TicketTierPrices;
}

export type DirectoryCategory =
  | 'attraction'
  | 'homestay'
  | 'restaurant'
  | 'mosque'
  | 'parking'
  | 'trail';

export interface DirectoryItem {
  id: string;
  name: string;
  category: DirectoryCategory;
  route: HighwayRoute;
  coords: GeoPoint;
  hasEntranceFee: boolean;
  pricing?: TicketMatrixPricing;
  arTargetIndex?: number;
}

export interface PartyComposition {
  citizenship: CitizenshipTier;
  adults: number;
  children: number;
  seniors: number;
}

export interface ItineraryStop {
  id: string;
  directoryId: string;
  name: string;
  category: DirectoryCategory;
  route: HighwayRoute;
  coords: GeoPoint;
  day: number;
  order: number;
  scheduledTime?: string;
  hasEntranceFee: boolean;
  pricing?: TicketMatrixPricing;
  visited: boolean;
  visitedAt?: string;
  stampAwarded?: boolean;
  affectedAlertIds: string[];
}

export interface TaxiSegment {
  id: string;
  fromStopId: string;
  toStopId: string;
  fromName: string;
  toName: string;
  estimatedFareMyr: number;
  distanceKm: number;
}

export interface LiveAlert {
  id: string;
  route: HighwayRoute;
  title: string;
  severity: AlertSeverity;
  active: boolean;
  updatedAt: string;
}

export type PassportStampSource = 'ar_scan' | 'trail_checkin' | 'manual';

export interface PassportStamp {
  id: string;
  directoryId: string;
  stopName: string;
  source: PassportStampSource;
  awardedAt: string;
}

export interface PerStopTicketSubtotal {
  stopId: string;
  name: string;
  subtotalMyr: number;
}

export interface BudgetBreakdown {
  ticketTotalMyr: number;
  taxiTotalMyr: number;
  grandTotalMyr: number;
  perStopTickets: PerStopTicketSubtotal[];
  updatedAt: string;
}

export interface TripState {
  tripId: string;
  title: string;
  isPublicReference: boolean;
  ownerUid?: string;
  party: PartyComposition;
  stops: ItineraryStop[];
  taxiSegments: TaxiSegment[];
  stamps: PassportStamp[];
  budget: BudgetBreakdown;
  updatedAt: string;
}

export type SyncQueueItemType = 'UPSERT_TRIP' | 'PUBLISH_REFERENCE';

export interface SyncQueueItem {
  id: string;
  tripId: string;
  type: SyncQueueItemType;
  payload: TripState;
  createdAt: string;
}

export interface BudgetComparison {
  targetTripId: string;
  targetTitle: string;
  ticketDiffMyr: number;
  taxiDiffMyr: number;
  grandTotalDiffMyr: number;
  stopCountDiff: number;
  partySizeTarget: number;
  partySizeActive: number;
}
