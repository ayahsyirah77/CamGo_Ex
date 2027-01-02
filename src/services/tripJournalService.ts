import { openDB, IDBPDatabase } from 'idb';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  CamgoHazard,
  ExplorerRankId,
  ExplorerRankInfo,
  HazardAlert,
  HighlandExpenseCategory,
  PassportCloudState,
  PassportStampRecord,
  PendingReceiptOcr,
  Place,
  PredictiveBudgetResult,
  SpendingBenchmarkEntry,
  StampCategoryBucket,
  Township,
  TrafficAlert,
  TripCapsule,
  TripExpense,
  TripStop,
  TripStopSlot,
  TripTravelTier,
  WeatherData,
} from '../types';
import { evaluateSpatialTemporalNetwork } from './cameronTrafficModel';
import { CrowdsourcedAveragesResult } from './tripBenchmarkService';
import {
  calculateAttractionTicketEstimate,
  matchFarmTicketByName,
  POPULAR_FARM_TICKETS,
} from '../data/farmTicketsData';

export const HIGHLAND_EXPENSE_CATEGORIES: HighlandExpenseCategory[] = [
  'Fuel & Toll',
  'Accommodation',
  'Food & Steamboat',
  'Farm & Attraction Tickets',
  'Taxi & Transport',
  'Produce & Souvenirs',
];

export const STAMP_CATEGORY_BUCKETS: StampCategoryBucket[] = [
  'Trails',
  'Tea Estates',
  'Farms',
  'Heritage',
];

export const JOURNAL_ZONES = [
  'Ringlet',
  'Tanah Rata',
  'Brinchang',
  'Kea Farm',
  'Tringkap / Kampung Raja',
] as const;

export const EXPLORER_RANKS: ExplorerRankInfo[] = [
  {
    id: 'valley_newcomer',
    titleEn: 'Valley Newcomer',
    titleBm: 'Pendatang Baru Lembah',
    minStamps: 0,
    nextThreshold: 3,
    perkEn: 'Starter 1-Day Itinerary templates unlocked',
    perkBm: 'Templat jadual permulaan 1 hari dibuka',
    tierTone: 'emerald',
  },
  {
    id: 'tea_trail_wanderer',
    titleEn: 'Tea Trail Wanderer',
    titleBm: 'Pengembara Jejak Teh',
    minStamps: 3,
    nextThreshold: 7,
    perkEn: 'Custom expense category tags unlocked',
    perkBm: 'Tag kategori perbelanjaan tersuai dibuka',
    tierTone: 'bronze',
  },
  {
    id: 'mossy_cloud_explorer',
    titleEn: 'Mossy Cloud Explorer',
    titleBm: 'Penjelajah Awan Berlumut',
    minStamps: 7,
    nextThreshold: 13,
    perkEn: 'Offline GPX trail badge & Misty Fern theme unlocked',
    perkBm: 'Lencana GPX luar talian & tema Paku Berlumut dibuka',
    tierTone: 'silver',
  },
  {
    id: 'titiwangsa_ranger',
    titleEn: 'Titiwangsa Ranger',
    titleBm: 'Renjer Titiwangsa',
    minStamps: 13,
    nextThreshold: 21,
    perkEn: 'Verified Community Reporter flair on road hazard reports',
    perkBm: 'Lencana Pelapor Komuniti Disahkan pada laporan bahaya jalan',
    tierTone: 'gold',
  },
  {
    id: 'cameron_legend',
    titleEn: 'Cameron Highlands Legend',
    titleBm: 'Legenda Cameron Highlands',
    minStamps: 21,
    nextThreshold: null,
    perkEn: 'Township completion certificate & Royal Gold recap frame',
    perkBm: 'Sijil tamat perbandaran & bingkai kad ringkasan Emas Diraja',
    tierTone: 'royal',
  },
];

export const PASSPORT_STAMP_CATALOG: Omit<PassportStampRecord, 'collectedAt' | 'collectedVia'>[] = [
  // Ringlet
  {
    id: 'cameron-valley-1',
    title: 'Cameron Valley Tea House 1',
    titleBm: 'Rumah Teh Cameron Valley 1',
    zone: 'Ringlet',
    townshipLabel: 'Ringlet',
    bucket: 'Tea Estates',
    subLabel: 'Tea Valley',
    lat: 4.4438,
    lng: 101.3728,
  },
  {
    id: 'cameron-valley-2',
    title: 'Cameron Valley Tea House 2 & Waterfall',
    titleBm: 'Rumah Teh Cameron Valley 2 & Air Terjun',
    zone: 'Ringlet',
    townshipLabel: 'Habu',
    bucket: 'Tea Estates',
    subLabel: 'Tea & Waterfall',
    lat: 4.4519,
    lng: 101.3765,
  },
  {
    id: 'sultan-abu-bakar-dam',
    title: 'Lakehouse & Sultan Abu Bakar Dam',
    titleBm: 'Lakehouse & Empangan Sultan Abu Bakar',
    zone: 'Ringlet',
    townshipLabel: 'Ringlet',
    bucket: 'Heritage',
    subLabel: 'Scenic Heritage',
    lat: 4.4265,
    lng: 101.3872,
  },
  {
    id: 'bertam-valley-berry',
    title: 'Bertam Valley Berry & Agro Farm',
    titleBm: 'Ladang Beri & Agro Lembah Bertam',
    zone: 'Ringlet',
    townshipLabel: 'Bertam Valley',
    bucket: 'Farms',
    subLabel: 'Agro Farm',
    lat: 4.4178,
    lng: 101.3985,
  },

  // Tanah Rata
  {
    id: 'bharat-tea',
    title: 'Cameron Bharat Tea',
    titleBm: 'Ladang Teh Bharat Cameron',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Tea Estates',
    subLabel: 'Tea Valley',
    lat: 4.4581,
    lng: 101.3736,
    trailId: 'trail-6',
  },
  {
    id: 'robinson-falls',
    title: 'Robinson Falls',
    titleBm: 'Air Terjun Robinson',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Trails',
    subLabel: 'Waterfall Trail',
    lat: 4.4631,
    lng: 101.3866,
    trailId: 'trail-2',
  },
  {
    id: 'parit-waterfall',
    title: 'Parit Waterfall & Trail 4',
    titleBm: 'Air Terjun Parit & Denai 4',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Trails',
    subLabel: 'Forest Trail',
    lat: 4.4775,
    lng: 101.3849,
    trailId: 'trail-4',
  },
  {
    id: 'mardi-agro',
    title: 'Taman Agroteknologi MARDI',
    titleBm: 'Taman Agroteknologi MARDI',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Farms',
    subLabel: 'Agro Park',
    lat: 4.4682,
    lng: 101.3852,
    trailId: 'trail-5',
  },
  {
    id: 'gunung-jasar',
    title: 'Gunung Jasar Summit',
    titleBm: 'Puncak Gunung Jasar',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Trails',
    subLabel: 'Ridge Trail',
    lat: 4.4763,
    lng: 101.3636,
    trailId: 'trail-10',
  },
  {
    id: 'gunung-berembun',
    title: 'Gunung Berembun Peak',
    titleBm: 'Puncak Gunung Berembun',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Trails',
    subLabel: 'Summit Hike',
    lat: 4.4694,
    lng: 101.4044,
    trailId: 'trail-7',
  },
  {
    id: 'cameron-golf-club',
    title: 'Cameron Highlands Golf Club',
    titleBm: 'Kelab Golf Cameron Highlands',
    zone: 'Tanah Rata',
    townshipLabel: 'Tanah Rata',
    bucket: 'Heritage',
    subLabel: 'Heritage Greens',
    lat: 4.4806,
    lng: 101.3822,
    trailId: 'trail-3',
  },

  // Brinchang
  {
    id: 'boh-sungei-palas',
    title: 'BOH Sungei Palas Tea Centre',
    titleBm: 'Pusat Teh BOH Sungei Palas',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Tea Estates',
    subLabel: 'Tea Estate',
    lat: 4.5142,
    lng: 101.4149,
    trailId: 'trail-13',
  },
  {
    id: 'brinchang-night-market',
    title: 'Tapak Bazar MDCH Kea Farm (Night Market)',
    titleBm: 'Pasar Malam Tapak Bazar MDCH Kea Farm',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Heritage',
    subLabel: 'Night Bazaar',
    lat: 4.5041,
    lng: 101.4069,
  },
  {
    id: 'time-tunnel',
    title: 'Time Tunnel Museum',
    titleBm: 'Muzium Time Tunnel',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Heritage',
    subLabel: 'Heritage Museum',
    lat: 4.4998,
    lng: 101.3941,
  },
  {
    id: 'cactus-valley',
    title: 'Cactus Valley Brinchang',
    titleBm: 'Lembah Kaktus Brinchang',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Farms',
    subLabel: 'Botanical Park',
    lat: 4.4926,
    lng: 101.3865,
  },
  {
    id: 'big-red-strawberry',
    title: 'Big Red Strawberry Farm',
    titleBm: 'Taman Agro Big Red Strawberry',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Farms',
    subLabel: 'Agro Farm',
    lat: 4.4932,
    lng: 101.3871,
  },
  {
    id: 'sam-poh-temple',
    title: 'Sam Poh Temple Brinchang',
    titleBm: 'Kuil Sam Poh Brinchang',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Heritage',
    subLabel: 'Cultural Temple',
    lat: 4.4875,
    lng: 101.3911,
  },
  {
    id: 'gunung-brinchang',
    title: 'Gunung Brinchang Summit & Tower',
    titleBm: 'Puncak & Menara Gunung Brinchang',
    zone: 'Brinchang',
    townshipLabel: 'Brinchang',
    bucket: 'Trails',
    subLabel: 'Highland Peak',
    lat: 4.5177,
    lng: 101.3826,
    trailId: 'trail-1',
  },

  // Kea Farm
  {
    id: 'mossy-forest',
    title: 'Mossy Forest Boardwalk',
    titleBm: 'Laluan Hutan Berlumut',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Trails',
    subLabel: 'Cloud Forest',
    lat: 4.5245,
    lng: 101.3818,
  },
  {
    id: 'gunung-irau',
    title: 'Gunung Irau Mossy Peak',
    titleBm: 'Puncak Berlumut Gunung Irau',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Trails',
    subLabel: 'Summit Hike',
    lat: 4.5295,
    lng: 101.3652,
    trailId: 'trail-14',
  },
  {
    id: 'cameron-flora-park',
    title: 'Cameron Flora Park',
    titleBm: 'Taman Flora Cameron',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Floral Sanctuary',
    lat: 4.5138,
    lng: 101.4041,
  },
  {
    id: 'sheep-sanctuary',
    title: 'The Sheep Sanctuary Kea Farm',
    titleBm: 'Santuari Biri-Biri Kea Farm',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Animal Farm',
    lat: 4.5048,
    lng: 101.4083,
  },
  {
    id: 'kea-farm',
    title: 'Kea Farm Market & Agro Bazaar',
    titleBm: 'Pasar Pagi Kea Farm',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Heritage',
    subLabel: 'Morning Market',
    lat: 4.5045,
    lng: 101.4079,
  },
  {
    id: 'butterfly-garden',
    title: 'Butterfly Garden & Insectarium',
    titleBm: 'Taman Rama-Rama Kea Farm',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Wildlife Park',
    lat: 4.5059,
    lng: 101.4106,
  },
  {
    id: 'ee-feng-gu',
    title: 'Ee Feng Gu Honey Bee Farm',
    titleBm: 'Ladang Lebah Madu Ee Feng Gu',
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Apiary Farm',
    lat: 4.5072,
    lng: 101.4122,
  },
  {
    id: 'rajus-hill',
    title: "Raju's Hill Strawberry Farm",
    titleBm: "Ladang Strawberi Raju's Hill",
    zone: 'Kea Farm',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Strawberry Farm',
    lat: 4.5034,
    lng: 101.4073,
  },

  // Tringkap / Kampung Raja
  {
    id: 'lavender-garden',
    title: 'Cameron Lavender Garden',
    titleBm: 'Taman Lavender Cameron',
    zone: 'Tringkap / Kampung Raja',
    townshipLabel: 'Tringkap',
    bucket: 'Farms',
    subLabel: 'Floral Park',
    lat: 4.5349,
    lng: 101.4258,
  },
  {
    id: 'rose-valley',
    title: 'Rose Valley Tringkap',
    titleBm: 'Lembah Mawar Tringkap',
    zone: 'Tringkap / Kampung Raja',
    townshipLabel: 'Tringkap',
    bucket: 'Farms',
    subLabel: 'Floral Garden',
    lat: 4.5138,
    lng: 101.4241,
  },
  {
    id: 'ch-rose-centre',
    title: 'Cameron Highlands Rose Centre',
    titleBm: 'Pusat Mawar Cameron Highlands',
    zone: 'Tringkap / Kampung Raja',
    townshipLabel: 'Kea Farm',
    bucket: 'Farms',
    subLabel: 'Floral Hill',
    lat: 4.5046,
    lng: 101.4055,
  },
  {
    id: 'blue-valley-farms',
    title: 'Blue Valley Highland Farms',
    titleBm: 'Ladang Tanah Tinggi Blue Valley',
    zone: 'Tringkap / Kampung Raja',
    townshipLabel: 'Kampung Raja',
    bucket: 'Tea Estates',
    subLabel: 'Tea & Valley',
    lat: 4.5888,
    lng: 101.4215,
  },
  {
    id: 'gunung-siku',
    title: 'Gunung Siku Summit Ridge',
    titleBm: 'Puncak Gunung Siku',
    zone: 'Tringkap / Kampung Raja',
    townshipLabel: 'Kampung Raja',
    bucket: 'Trails',
    subLabel: 'Summit Ridge',
    lat: 4.602,
    lng: 101.394,
    trailId: 'trail-15',
  },
];

export interface IndoorStopOption {
  title: string;
  township: Township;
  category: TripStop['category'];
  lat: number;
  lng: number;
  stampId?: string;
  estimatedCostRm: number;
}

export const HIGHLAND_INDOOR_ALTERNATIVES: IndoorStopOption[] = [
  {
    title: 'Time Tunnel Museum',
    township: 'Brinchang',
    category: 'Attraction',
    lat: 4.4998,
    lng: 101.3941,
    stampId: 'time-tunnel',
    estimatedCostRm: 8,
  },
  {
    title: 'Big Red Strawberry Covered Café',
    township: 'Brinchang',
    category: 'Dining',
    lat: 4.4932,
    lng: 101.3871,
    stampId: 'big-red-strawberry',
    estimatedCostRm: 25,
  },
  {
    title: 'Cameron Valley Tea House Indoor Lounge',
    township: 'Ringlet',
    category: 'Tea Estate',
    lat: 4.4438,
    lng: 101.3728,
    stampId: 'cameron-valley-1',
    estimatedCostRm: 18,
  },
  {
    title: 'Cactus Valley Covered Greenhouses',
    township: 'Brinchang',
    category: 'Attraction',
    lat: 4.4926,
    lng: 101.3865,
    stampId: 'cactus-valley',
    estimatedCostRm: 10,
  },
  {
    title: 'Tanah Rata Heritage Kopitiam & Steamboat',
    township: 'Tanah Rata',
    category: 'Dining',
    lat: 4.4712,
    lng: 101.3769,
    estimatedCostRm: 35,
  },
];

export interface StarterItineraryTemplate {
  id: string;
  titleEn: string;
  titleBm: string;
  township: Township;
  tier: TripTravelTier;
  days: number;
  stops: Omit<TripStop, 'id' | 'checkedInAt' | 'checkInMethod' | 'distanceMetersAtCheckIn'>[];
}

export const STARTER_ITINERARY_TEMPLATES: StarterItineraryTemplate[] = [
  {
    id: 'tpl-1d-tea-mist',
    titleEn: '1-Day Tea & Mist Explorer',
    titleBm: 'Jelajah Sehari Teh & Kabus',
    township: 'Brinchang',
    tier: 'Family',
    days: 1,
    stops: [
      {
        title: 'BOH Sungei Palas Tea Centre',
        township: 'Brinchang',
        dayNumber: 1,
        slot: 'morning',
        timeLabel: '08:45 AM',
        category: 'Tea Estate',
        isOutdoor: true,
        lat: 4.5142,
        lng: 101.4149,
        stampId: 'boh-sungei-palas',
        estimatedCostRm: 15,
      },
      {
        title: 'Mossy Forest Boardwalk',
        township: 'Kea Farm',
        dayNumber: 1,
        slot: 'midday',
        timeLabel: '10:30 AM',
        category: 'Trail',
        isOutdoor: true,
        lat: 4.5245,
        lng: 101.3818,
        stampId: 'mossy-forest',
        estimatedCostRm: 10,
      },
      {
        title: 'Time Tunnel Museum',
        township: 'Brinchang',
        dayNumber: 1,
        slot: 'afternoon',
        timeLabel: '02:30 PM',
        category: 'Attraction',
        isOutdoor: false,
        lat: 4.4998,
        lng: 101.3941,
        stampId: 'time-tunnel',
        estimatedCostRm: 8,
      },
      {
        title: 'Tapak Bazar MDCH Kea Farm (Night Market)',
        township: 'Kea Farm',
        dayNumber: 1,
        slot: 'evening',
        timeLabel: '06:00 PM',
        category: 'Market',
        isOutdoor: true,
        lat: 4.5041,
        lng: 101.4069,
        stampId: 'brinchang-night-market',
        estimatedCostRm: 35,
      },
    ],
  },
  {
    id: 'tpl-1d-tanah-rata',
    titleEn: '1-Day Tanah Rata Waterfall & Tea Walk',
    titleBm: 'Sehari Air Terjun & Teh Tanah Rata',
    township: 'Tanah Rata',
    tier: 'Budget',
    days: 1,
    stops: [
      {
        title: 'Robinson Falls Jungle Trail',
        township: 'Tanah Rata',
        dayNumber: 1,
        slot: 'morning',
        timeLabel: '08:30 AM',
        category: 'Trail',
        isOutdoor: true,
        lat: 4.4631,
        lng: 101.3866,
        stampId: 'robinson-falls',
        estimatedCostRm: 0,
      },
      {
        title: 'Taman Agroteknologi MARDI',
        township: 'Tanah Rata',
        dayNumber: 1,
        slot: 'midday',
        timeLabel: '11:00 AM',
        category: 'Attraction',
        isOutdoor: true,
        lat: 4.4682,
        lng: 101.3852,
        stampId: 'mardi-agro',
        estimatedCostRm: 10,
      },
      {
        title: 'Cameron Bharat Tea',
        township: 'Tanah Rata',
        dayNumber: 1,
        slot: 'afternoon',
        timeLabel: '03:00 PM',
        category: 'Tea Estate',
        isOutdoor: true,
        lat: 4.4581,
        lng: 101.3736,
        stampId: 'bharat-tea',
        estimatedCostRm: 12,
      },
      {
        title: 'Tanah Rata Heritage Kopitiam & Steamboat',
        township: 'Tanah Rata',
        dayNumber: 1,
        slot: 'evening',
        timeLabel: '06:30 PM',
        category: 'Dining',
        isOutdoor: false,
        lat: 4.4712,
        lng: 101.3769,
        estimatedCostRm: 30,
      },
    ],
  },
];

// 2026 Realistic Cameron Highlands Baseline Spend Per Day (RM per group/person scaled)
const BASELINE_2026_PER_DAY: Record<
  TripTravelTier,
  {
    fuelFixedTrip: number; // Return climb + highland loops per trip
    accommodationPerNight: number;
    foodPerPaxDay: number;
    ticketsPerPaxDay: number;
    transportPerDay: number;
    producePerTrip: number;
  }
> = {
  Budget: {
    fuelFixedTrip: 65,
    accommodationPerNight: 120,
    foodPerPaxDay: 36,
    ticketsPerPaxDay: 14,
    transportPerDay: 15,
    producePerTrip: 35,
  },
  Family: {
    fuelFixedTrip: 85,
    accommodationPerNight: 210,
    foodPerPaxDay: 48,
    ticketsPerPaxDay: 24,
    transportPerDay: 22,
    producePerTrip: 75,
  },
  Leisure: {
    fuelFixedTrip: 100,
    accommodationPerNight: 340,
    foodPerPaxDay: 72,
    ticketsPerPaxDay: 38,
    transportPerDay: 45,
    producePerTrip: 120,
  },
};

const TOWNSHIP_PRICE_FACTOR: Record<string, number> = {
  Ringlet: 0.9,
  'Tanah Rata': 0.98,
  Brinchang: 1.06,
  'Kea Farm': 1.1,
  Tringkap: 0.94,
  'Kampung Raja': 0.92,
  Habu: 0.92,
  'Bertam Valley': 0.88,
  'Kuala Terla': 0.92,
  'Blue Valley': 0.95,
};

const DB_NAME = 'camgo-trip-journal-v1';
const DB_VERSION = 1;
const STORE_TRIPS = 'trips';
const STORE_PASSPORT = 'passport';
const STORE_RECEIPT_QUEUE = 'receiptQueue';
const STORE_BENCHMARKS = 'benchmarks';

let journalDbPromise: Promise<IDBPDatabase> | null = null;

async function getJournalDb(): Promise<IDBPDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
  if (!journalDbPromise) {
    journalDbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(STORE_TRIPS)) {
          database.createObjectStore(STORE_TRIPS, { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains(STORE_PASSPORT)) {
          database.createObjectStore(STORE_PASSPORT, { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains(STORE_RECEIPT_QUEUE)) {
          database.createObjectStore(STORE_RECEIPT_QUEUE, { keyPath: 'id' });
        }
        if (!database.objectStoreNames.contains(STORE_BENCHMARKS)) {
          database.createObjectStore(STORE_BENCHMARKS, { keyPath: 'id' });
        }
      },
    }).catch((err) => {
      console.warn('[tripJournalService] IndexedDB open warning:', err);
      journalDbPromise = null;
      return null as unknown as IDBPDatabase;
    });
  }
  return journalDbPromise;
}

function getTripsStorageKey(uid?: string | null): string {
  return `camgo_trip_journal_trips_v1_${(uid || '').trim() || 'guest'}`;
}

function getPassportStorageKey(uid?: string | null): string {
  return `camgo_passport_v2_${(uid || '').trim() || 'guest'}`;
}

function getReceiptQueueStorageKey(uid?: string | null): string {
  return `camgo_receipt_ocr_queue_v1_${(uid || '').trim() || 'guest'}`;
}

const BENCHMARKS_CACHE_KEY = 'camgo_spending_benchmarks_v1';

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function computeTripDays(startDate: string, endDate: string): number {
  const s = new Date(startDate).getTime();
  const e = new Date(endDate).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 2;
  const diffDays = Math.round((e - s) / 86_400_000) + 1;
  return Math.max(1, Math.min(14, diffDays));
}

export function computeExplorerRank(collectedCount: number): ExplorerRankInfo {
  let matched = EXPLORER_RANKS[0];
  for (const rank of EXPLORER_RANKS) {
    if (collectedCount >= rank.minStamps) {
      matched = rank;
    }
  }
  return matched;
}

export function normalizePassportState(
  raw?: Partial<PassportCloudState> | null,
  legacyDashboardUid?: string | null
): PassportCloudState {
  const stampsMap: Record<string, { collectedAt: number; collectedVia?: string }> = {};
  if (raw?.stamps && typeof raw.stamps === 'object') {
    for (const [k, v] of Object.entries(raw.stamps)) {
      if (v && typeof v.collectedAt === 'number' && Number.isFinite(v.collectedAt)) {
        stampsMap[k] = {
          collectedAt: v.collectedAt,
          collectedVia: typeof v.collectedVia === 'string' ? v.collectedVia : 'passport_tap',
        };
      }
    }
  }

  // Merge any previously stamped items from legacy useUserDashboard localStorage key
  if (typeof window !== 'undefined') {
    try {
      const legacyKey = `camgo_dashboard_v1_${(legacyDashboardUid || '').trim() || 'guest'}`;
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        const list = Array.isArray(parsed?.passportStamps) ? parsed.passportStamps : [];
        for (const item of list) {
          if (item?.id && typeof item.collectedAt === 'number' && !stampsMap[item.id]) {
            stampsMap[item.id] = {
              collectedAt: item.collectedAt,
              collectedVia: 'passport_tap',
            };
          }
        }
      }
    } catch {
      // ignore legacy parse error
    }
  }

  const totalCollected = Object.keys(stampsMap).length;
  const rank = computeExplorerRank(totalCollected);
  const mossyThemeUnlocked = totalCollected >= 7;

  return {
    stamps: stampsMap,
    totalCollected,
    rankId: rank.id,
    mossyThemeUnlocked,
    mossyThemeEnabled: mossyThemeUnlocked && Boolean(raw?.mossyThemeEnabled),
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

export function loadPassportStateLocal(uid?: string | null): PassportCloudState {
  if (typeof window === 'undefined') {
    return normalizePassportState(null, uid);
  }
  try {
    const raw = localStorage.getItem(getPassportStorageKey(uid));
    if (raw) {
      return normalizePassportState(JSON.parse(raw), uid);
    }
    if (uid) {
      const guestRaw = localStorage.getItem(getPassportStorageKey('guest'));
      if (guestRaw) {
        return normalizePassportState(JSON.parse(guestRaw), 'guest');
      }
    }
  } catch {
    // ignore storage errors
  }
  return normalizePassportState(null, uid);
}

export async function savePassportState(
  state: PassportCloudState,
  uid?: string | null
): Promise<void> {
  const normalized = normalizePassportState(state, uid);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(getPassportStorageKey(uid), JSON.stringify(normalized));
      // Mirror back to legacy dashboard key so older badge counters stay consistent
      const legacyKey = `camgo_dashboard_v1_${(uid || '').trim() || 'guest'}`;
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const legacyObj = JSON.parse(legacyRaw);
        if (Array.isArray(legacyObj?.passportStamps)) {
          legacyObj.passportStamps = legacyObj.passportStamps.map((s: any) => ({
            ...s,
            collectedAt: normalized.stamps[s.id]?.collectedAt ?? null,
          }));
          legacyObj.updatedAt = Date.now();
          localStorage.setItem(legacyKey, JSON.stringify(legacyObj));
        }
      }
    } catch {
      // ignore localStorage error
    }
    window.dispatchEvent(
      new CustomEvent('camgo-passport-updated', { detail: { state: normalized, uid } })
    );
  }

  try {
    const idb = await getJournalDb();
    if (idb) {
      await idb.put(STORE_PASSPORT, {
        id: `passport_${(uid || '').trim() || 'guest'}`,
        ...normalized,
      });
    }
  } catch {
    // ignore idb error
  }

  if (uid && db && auth?.currentUser?.uid === uid && navigator.onLine) {
    try {
      await setDoc(doc(db, 'users', uid, 'passport', 'state'), normalized, { merge: true });
    } catch (err) {
      console.warn('[tripJournalService] Cloud passport sync queued offline:', err);
    }
  }
}

export interface StampMintOutcome {
  state: PassportCloudState;
  newlyUnlocked: boolean;
  stampTitle: string;
  previousRank: ExplorerRankInfo;
  newRank: ExplorerRankInfo;
  rankedUp: boolean;
}

export async function mintPassportStamp(
  stampId: string,
  via: 'passport_tap' | 'trip_gps' | 'trip_manual' | 'trail_checkin' | 'ar_marker',
  uid?: string | null,
  forceToggleOffIfTapped = false
): Promise<StampMintOutcome> {
  const targetCatalog = PASSPORT_STAMP_CATALOG.find((s) => s.id === stampId);
  const current = loadPassportStateLocal(uid);
  const prevRank = computeExplorerRank(current.totalCollected);
  const alreadyHas = Boolean(current.stamps[stampId]);

  const nextStamps = { ...current.stamps };
  let newlyUnlocked = false;

  if (alreadyHas && forceToggleOffIfTapped) {
    delete nextStamps[stampId];
  } else if (!alreadyHas) {
    nextStamps[stampId] = {
      collectedAt: Date.now(),
      collectedVia: via,
    };
    newlyUnlocked = true;
  }

  const nextState = normalizePassportState(
    {
      ...current,
      stamps: nextStamps,
      updatedAt: Date.now(),
    },
    uid
  );
  const newRank = computeExplorerRank(nextState.totalCollected);
  const rankedUp = newlyUnlocked && newRank.minStamps > prevRank.minStamps;

  await savePassportState(nextState, uid);

  if (newlyUnlocked && typeof window !== 'undefined') {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([100, 50, 150]);
      } catch {
        // ignore vibration restriction
      }
    }
    window.dispatchEvent(
      new CustomEvent('camgo-stamp-unlocked', {
        detail: {
          stampId,
          stampTitle: targetCatalog?.title || stampId,
          via,
          totalCollected: nextState.totalCollected,
          newRank,
          rankedUp,
        },
      })
    );
  }

  return {
    state: nextState,
    newlyUnlocked,
    stampTitle: targetCatalog?.title || stampId,
    previousRank: prevRank,
    newRank,
    rankedUp,
  };
}

export function resolveStampIdForTrail(trailId?: string, trailName?: string): string | null {
  if (trailId) {
    const direct = PASSPORT_STAMP_CATALOG.find((s) => s.trailId === trailId);
    if (direct) return direct.id;
  }
  const lower = `${trailId || ''} ${trailName || ''}`.toLowerCase();
  if (lower.includes('mossy') || lower.includes('irau') || lower.includes('trail-14')) {
    return 'gunung-irau';
  }
  if (lower.includes('brinchang') || lower.includes('trail-1')) {
    return 'gunung-brinchang';
  }
  if (lower.includes('robinson') || lower.includes('trail-2') || lower.includes('trail-9')) {
    return 'robinson-falls';
  }
  if (lower.includes('parit') || lower.includes('trail-4')) {
    return 'parit-waterfall';
  }
  if (lower.includes('mardi') || lower.includes('trail-5')) {
    return 'mardi-agro';
  }
  if (lower.includes('bharat') || lower.includes('trail-6')) {
    return 'bharat-tea';
  }
  if (lower.includes('berembun') || lower.includes('trail-7') || lower.includes('trail-8') || lower.includes('trail-12')) {
    return 'gunung-berembun';
  }
  if (lower.includes('jasar') || lower.includes('trail-10') || lower.includes('trail-11')) {
    return 'gunung-jasar';
  }
  if (lower.includes('boh') || lower.includes('palas') || lower.includes('trail-13')) {
    return 'boh-sungei-palas';
  }
  if (lower.includes('siku') || lower.includes('trail-15')) {
    return 'gunung-siku';
  }
  return 'mossy-forest';
}

export async function mintTrailStampOnEvent(params: {
  trailId?: string;
  trailName: string;
  via: 'trail_checkin' | 'ar_marker';
  uid?: string | null;
  lat?: number;
  lng?: number;
}): Promise<StampMintOutcome | null> {
  const stampId = resolveStampIdForTrail(params.trailId, params.trailName);
  if (!stampId) return null;

  const outcome = await mintPassportStamp(stampId, params.via, params.uid);

  // Also auto-log visit into any active Trip Capsule if present
  const trips = loadTripsLocal(params.uid);
  const activeTrip = trips.find((t) => t.status === 'active');
  if (activeTrip) {
    const alreadyInStops = activeTrip.stops.some(
      (st) => st.stampId === stampId || st.title.toLowerCase() === params.trailName.toLowerCase()
    );
    const catalog = PASSPORT_STAMP_CATALOG.find((s) => s.id === stampId);
    const nowIso = new Date().toISOString();
    let updatedStops = [...activeTrip.stops];
    if (alreadyInStops) {
      updatedStops = updatedStops.map((st) =>
        st.stampId === stampId || st.title.toLowerCase() === params.trailName.toLowerCase()
          ? {
              ...st,
              checkedInAt: st.checkedInAt || nowIso,
              checkInMethod: params.via,
            }
          : st
      );
    } else {
      updatedStops.push({
        id: `stop-${Date.now().toString(36)}`,
        title: params.trailName,
        township: (catalog?.townshipLabel || 'Tanah Rata') as Township,
        dayNumber: 1,
        slot: 'morning',
        timeLabel: new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' }),
        category: 'Trail',
        isOutdoor: true,
        lat: params.lat ?? catalog?.lat ?? 4.472,
        lng: params.lng ?? catalog?.lng ?? 101.38,
        stampId,
        estimatedCostRm: 0,
        checkedInAt: nowIso,
        checkInMethod: params.via,
      });
    }
    const nextStamps = Array.from(new Set([...(activeTrip.stampsEarnedIds || []), stampId]));
    await upsertTripCapsule(
      {
        ...activeTrip,
        stops: updatedStops,
        stampsEarnedIds: nextStamps,
        updatedAt: nowIso,
      },
      params.uid
    );
  }

  return outcome;
}

export function getPassportStampsWithStatus(
  passportState: PassportCloudState
): PassportStampRecord[] {
  return PASSPORT_STAMP_CATALOG.map((item) => {
    const collected = passportState.stamps[item.id];
    return {
      ...item,
      collectedAt: collected ? collected.collectedAt : null,
      collectedVia: (collected?.collectedVia as PassportStampRecord['collectedVia']) || null,
    };
  });
}

// ============================================================================
// Trips CRUD (localStorage + IndexedDB + users/{uid}/trips Firestore sync)
// ============================================================================

export function cleanLegacyEscapeTrips(list: any[]): TripCapsule[] {
  if (!Array.isArray(list)) return [];
  return list.filter((t: any) => {
    if (!t) return false;
    const title = String(t.title || '').toLowerCase();
    return !title.includes('family escape') && !title.includes('2d1n family escape');
  });
}

export function loadTripsLocal(uid?: string | null): TripCapsule[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getTripsStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = cleanLegacyEscapeTrips(parsed);
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(getTripsStorageKey(uid), JSON.stringify(cleaned));
        }
        return cleaned;
      }
    }
    if (uid) {
      const guestRaw = localStorage.getItem(getTripsStorageKey('guest'));
      if (guestRaw) {
        const parsed = JSON.parse(guestRaw);
        if (Array.isArray(parsed)) {
          const cleaned = cleanLegacyEscapeTrips(parsed);
          if (cleaned.length !== parsed.length) {
            localStorage.setItem(getTripsStorageKey('guest'), JSON.stringify(cleaned));
          }
          return cleaned;
        }
      }
    }
  } catch {
    // ignore storage error
  }
  return [];
}

function persistTripsLocal(trips: TripCapsule[], uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getTripsStorageKey(uid), JSON.stringify(trips));
  } catch {
    // ignore quota errors
  }
  window.dispatchEvent(new CustomEvent('camgo-trips-updated', { detail: { trips, uid } }));
}

export async function upsertTripCapsule(
  trip: TripCapsule,
  uid?: string | null
): Promise<TripCapsule[]> {
  const existing = loadTripsLocal(uid);
  const nowIso = new Date().toISOString();
  const normalized: TripCapsule = {
    ...trip,
    uid: uid || trip.uid,
    paxCount: Math.max(1, Math.min(20, Number(trip.paxCount) || 2)),
    stops: Array.isArray(trip.stops) ? trip.stops : [],
    expenses: Array.isArray(trip.expenses) ? trip.expenses : [],
    stampsEarnedIds: Array.isArray(trip.stampsEarnedIds) ? trip.stampsEarnedIds : [],
    updatedAt: nowIso,
    createdAt: trip.createdAt || nowIso,
  };

  const idx = existing.findIndex((t) => t.id === normalized.id);
  const nextList =
    idx >= 0
      ? existing.map((t) => (t.id === normalized.id ? normalized : t))
      : [normalized, ...existing];

  persistTripsLocal(nextList, uid);

  try {
    const idb = await getJournalDb();
    if (idb) {
      await idb.put(STORE_TRIPS, {
        ...normalized,
        ownerKey: (uid || '').trim() || 'guest',
      });
    }
  } catch {
    // ignore idb error
  }

  if (uid && db && auth?.currentUser?.uid === uid && navigator.onLine) {
    try {
      await setDoc(doc(db, 'users', uid, 'trips', normalized.id), normalized, { merge: true });
    } catch (err) {
      console.warn('[tripJournalService] Trip Firestore write queued locally:', err);
    }
  }

  return nextList;
}

export async function deleteTripCapsule(
  tripId: string,
  uid?: string | null
): Promise<TripCapsule[]> {
  const nextList = loadTripsLocal(uid).filter((t) => t.id !== tripId);
  persistTripsLocal(nextList, uid);

  // Also ensure guest fallback storage does not resurrect a deleted trip
  if (uid && typeof window !== 'undefined') {
    try {
      const guestRaw = localStorage.getItem(getTripsStorageKey('guest'));
      if (guestRaw) {
        const guestParsed = JSON.parse(guestRaw);
        if (Array.isArray(guestParsed)) {
          const guestFiltered = guestParsed.filter((t: any) => t?.id !== tripId);
          localStorage.setItem(getTripsStorageKey('guest'), JSON.stringify(guestFiltered));
        }
      }
    } catch {
      // ignore guest cleanup error
    }
  }

  try {
    const idb = await getJournalDb();
    if (idb) {
      await idb.delete(STORE_TRIPS, tripId);
    }
  } catch {
    // ignore idb error
  }

  if (uid && db && auth?.currentUser?.uid === uid && navigator.onLine) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'trips', tripId));
    } catch {
      // ignore delete error offline
    }
  }

  return nextList;
}

export async function syncTripsAndPassportWithCloud(
  uid?: string | null
): Promise<{ trips: TripCapsule[]; passport: PassportCloudState }> {
  const localTrips = loadTripsLocal(uid);
  const localPassport = loadPassportStateLocal(uid);

  if (!uid || !db || !auth?.currentUser || auth.currentUser.uid !== uid || !navigator.onLine) {
    return { trips: localTrips, passport: localPassport };
  }

  let mergedTrips = [...localTrips];
  let mergedPassport = localPassport;

  try {
    // 1. Sync Passport
    const passSnap = await getDoc(doc(db, 'users', uid, 'passport', 'state'));
    if (passSnap.exists()) {
      const cloudPass = normalizePassportState(passSnap.data() as Partial<PassportCloudState>, uid);
      const unionStamps = { ...cloudPass.stamps, ...localPassport.stamps };
      for (const [k, v] of Object.entries(cloudPass.stamps)) {
        if (!unionStamps[k] || v.collectedAt < unionStamps[k].collectedAt) {
          unionStamps[k] = v;
        }
      }
      mergedPassport = normalizePassportState(
        {
          stamps: unionStamps,
          mossyThemeEnabled: localPassport.mossyThemeEnabled || cloudPass.mossyThemeEnabled,
          updatedAt: Math.max(localPassport.updatedAt, cloudPass.updatedAt),
        },
        uid
      );
    }
    await setDoc(doc(db, 'users', uid, 'passport', 'state'), mergedPassport, { merge: true });
    if (typeof window !== 'undefined') {
      localStorage.setItem(getPassportStorageKey(uid), JSON.stringify(mergedPassport));
    }

    // 2. Sync Trips
    const tripsSnap = await getDocs(query(collection(db, 'users', uid, 'trips'), limit(50)));
    const byId = new Map<string, TripCapsule>();
    for (const t of localTrips) byId.set(t.id, t);
    tripsSnap.forEach((docSnap) => {
      const remote = docSnap.data() as TripCapsule;
      if (!remote?.id) return;
      if (remote.title?.toLowerCase().includes('family escape') || remote.title?.toLowerCase().includes('2d1n family escape')) {
        deleteDoc(doc(db, 'users', uid, 'trips', remote.id)).catch(() => {});
        return;
      }
      const existing = byId.get(remote.id);
      if (!existing) {
        byId.set(remote.id, remote);
      } else {
        const remoteTs = new Date(remote.updatedAt || 0).getTime();
        const localTs = new Date(existing.updatedAt || 0).getTime();
        if (remoteTs > localTs) {
          byId.set(remote.id, remote);
        }
      }
    });

    mergedTrips = cleanLegacyEscapeTrips(Array.from(byId.values())).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    persistTripsLocal(mergedTrips, uid);

    // Push any locally newer trips up
    await Promise.all(
      mergedTrips.slice(0, 20).map((t) =>
        setDoc(doc(db, 'users', uid, 'trips', t.id), t, { merge: true }).catch(() => {})
      )
    );
  } catch (err) {
    console.warn('[tripJournalService] Cloud sync deferred:', err);
  }

  return { trips: mergedTrips, passport: mergedPassport };
}

// ============================================================================
// Proximity Check-In (~150m GPS validation or Manual Fallback)
// ============================================================================

export interface StopCheckInResult {
  success: boolean;
  method: 'gps_proximity' | 'manual';
  distanceMeters: number | null;
  stampOutcome: StampMintOutcome | null;
  updatedTrip: TripCapsule;
  messageEn: string;
  messageBm: string;
}

export async function checkInTripStop(params: {
  trip: TripCapsule;
  stopId: string;
  mode: 'gps' | 'manual';
  uid?: string | null;
  currentCoords?: { lat: number; lng: number } | null;
}): Promise<StopCheckInResult> {
  const stop = params.trip.stops.find((s) => s.id === params.stopId);
  if (!stop) {
    throw new Error('Stop not found');
  }

  let measuredMeters: number | null = null;
  let method: 'gps_proximity' | 'manual' = params.mode === 'manual' ? 'manual' : 'gps_proximity';

  if (params.mode === 'gps') {
    let coords = params.currentCoords || null;
    if (!coords && typeof navigator !== 'undefined' && navigator.geolocation) {
      coords = await new Promise<{ lat: number; lng: number } | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 6500, maximumAge: 15000 }
        );
      });
    }

    if (coords && Number.isFinite(stop.lat) && Number.isFinite(stop.lng)) {
      measuredMeters = haversineDistanceMeters(coords.lat, coords.lng, stop.lat, stop.lng);
      if (measuredMeters > 150) {
        return {
          success: false,
          method: 'gps_proximity',
          distanceMeters: measuredMeters,
          stampOutcome: null,
          updatedTrip: params.trip,
          messageEn: `You are ${measuredMeters}m away from ${stop.title} (requires within 150m for GPS verification). Use Manual Check-In if signal drifted.`,
          messageBm: `Anda berada ${measuredMeters}m dari ${stop.title} (perlu dalam 150m untuk pengesahan GPS). Guna Daftar Masuk Manual jika isyarat GPS tersasar.`,
        };
      }
    } else {
      method = 'manual';
    }
  }

  const matchedStampId =
    stop.stampId ||
    PASSPORT_STAMP_CATALOG.find(
      (cat) =>
        cat.title.toLowerCase().includes(stop.title.toLowerCase()) ||
        stop.title.toLowerCase().includes(cat.title.toLowerCase())
    )?.id ||
    null;

  let stampOutcome: StampMintOutcome | null = null;
  if (matchedStampId) {
    stampOutcome = await mintPassportStamp(
      matchedStampId,
      method === 'gps_proximity' ? 'trip_gps' : 'trip_manual',
      params.uid
    );
  }

  const nowIso = new Date().toISOString();
  const updatedTrip: TripCapsule = {
    ...params.trip,
    stops: params.trip.stops.map((s) =>
      s.id === params.stopId
        ? {
            ...s,
            stampId: matchedStampId || s.stampId,
            checkedInAt: nowIso,
            checkInMethod: method,
            distanceMetersAtCheckIn: measuredMeters,
          }
        : s
    ),
    stampsEarnedIds: matchedStampId
      ? Array.from(new Set([...(params.trip.stampsEarnedIds || []), matchedStampId]))
      : params.trip.stampsEarnedIds || [],
    updatedAt: nowIso,
  };

  await upsertTripCapsule(updatedTrip, params.uid);

  return {
    success: true,
    method,
    distanceMeters: measuredMeters,
    stampOutcome,
    updatedTrip,
    messageEn: stampOutcome
      ? `Checked in at ${stop.title} & collected passport stamp!`
      : `Checked in at ${stop.title}!`,
    messageBm: stampOutcome
      ? `Daftar masuk berjaya di ${stop.title} & cop pasport dikumpul!`
      : `Daftar masuk berjaya di ${stop.title}!`,
  };
}

// ============================================================================
// Weather & FT59/FT185 Traffic-Aware Itinerary Reordering
// ============================================================================

export interface StopOptimizationAdvice {
  hasIssue: boolean;
  chipEn: string;
  chipBm: string;
  recommendedSwap: 'morning_slot' | 'indoor_stop';
  indoorOption: IndoorStopOption;
}

export function evaluateStopWeatherTrafficAdvisory(params: {
  stop: TripStop;
  weatherList: WeatherData[];
  trafficAlerts: TrafficAlert[];
  hazards: HazardAlert[];
  camgoHazards: CamgoHazard[];
}): StopOptimizationAdvice | null {
  const { stop, weatherList, trafficAlerts, hazards, camgoHazards } = params;
  if (!stop.isOutdoor || stop.checkedInAt) return null;

  const isAfternoonOrMidday = stop.slot === 'afternoon' || stop.slot === 'midday';
  if (!isAfternoonOrMidday) return null;

  const townWeather =
    weatherList.find((w) => w.township.toLowerCase() === String(stop.township).toLowerCase()) ||
    weatherList[0];
  const rainProb = townWeather?.rainfallProbability ?? 45;
  const afternoonRainRisk = stop.slot === 'afternoon' && rainProb >= 40;

  const network = evaluateSpatialTemporalNetwork({
    targetDate: new Date(),
    hazards: camgoHazards,
  });
  const ft59Or185Busy =
    network.anyIncidentCapped ||
    network.spineNodes.some((node) =>
      node.horizons.some((h) => h.status === 'heavy' || h.status === 'gridlock')
    ) ||
    camgoHazards.some((h) => h.status !== 'cleared' && h.active !== false) ||
    trafficAlerts.some(
      (t) =>
        (t.status === 'heavy' || t.status === 'congested' || t.status === 'closed') &&
        /(ft59|ft185|brinchang|kea farm|tapah|simpang pulai)/i.test(
          `${t.location || ''} ${t.roadName || ''} ${t.route || ''}`
        )
    ) ||
    hazards.some((h) =>
      /(ft59|ft185|brinchang|kea farm)/i.test(`${h.location || ''} ${h.roadRoute || ''}`)
    );

  const isPeakCorridorStop =
    /brinchang|kea farm|flora|mossy|boh|lavender/i.test(`${stop.township} ${stop.title}`);

  if (!afternoonRainRisk && !(ft59Or185Busy && isPeakCorridorStop) && stop.slot !== 'afternoon') {
    return null;
  }

  // Pick a relevant indoor alternative in the same or nearby township
  const indoorOption =
    HIGHLAND_INDOOR_ALTERNATIVES.find(
      (opt) => opt.township.toLowerCase() === String(stop.township).toLowerCase()
    ) || HIGHLAND_INDOOR_ALTERNATIVES[0];

  const hasRain = afternoonRainRisk || stop.slot === 'afternoon';
  const hasTraffic = ft59Or185Busy || isPeakCorridorStop;

  let chipEn = 'Afternoon rain / FT59 peak expected — Tap to swap with indoor or morning slot.';
  let chipBm = 'Hujan petang / puncak FT59 dijangka — Ketik tukar ke dalam bangunan atau pagi.';

  if (hasRain && !hasTraffic) {
    chipEn = `Afternoon rain (${rainProb}%) expected — Tap to swap with indoor stop or morning slot.`;
    chipBm = `Risiko hujan petang (${rainProb}%) — Ketik tukar ke aktiviti dalam bangunan atau slot pagi.`;
  } else if (!hasRain && hasTraffic) {
    chipEn = 'FT59 / FT185 peak bottleneck expected — Tap to swap to Morning slot or Indoor stop.';
    chipBm = 'Kesesakan puncak FT59 / FT185 dijangka — Ketik tukar ke slot pagi atau dalam bangunan.';
  }

  return {
    hasIssue: true,
    chipEn,
    chipBm,
    recommendedSwap: hasRain ? 'indoor_stop' : 'morning_slot',
    indoorOption,
  };
}

export function applyStopOptimizationSwap(
  trip: TripCapsule,
  stopId: string,
  action: 'morning_slot' | 'indoor_stop',
  indoorOption?: IndoorStopOption
): TripCapsule {
  const nextStops = trip.stops.map((stop) => {
    if (stop.id !== stopId) return stop;
    if (action === 'morning_slot') {
      return {
        ...stop,
        slot: 'morning' as TripStopSlot,
        timeLabel: '08:30 AM',
      };
    }
    const replacement = indoorOption || HIGHLAND_INDOOR_ALTERNATIVES[0];
    return {
      ...stop,
      title: replacement.title,
      township: replacement.township,
      category: replacement.category,
      isOutdoor: false,
      lat: replacement.lat,
      lng: replacement.lng,
      stampId: replacement.stampId,
      estimatedCostRm: replacement.estimatedCostRm,
    };
  });

  // Keep ordered cleanly by dayNumber then slot order
  const slotWeight: Record<TripStopSlot, number> = {
    morning: 0,
    midday: 1,
    afternoon: 2,
    evening: 3,
  };
  nextStops.sort((a, b) => {
    if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
    return slotWeight[a.slot] - slotWeight[b.slot];
  });

  return {
    ...trip,
    stops: nextStops,
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// External One-Tap Expense Logging (from Farm Tickets & Taxi Calculator)
// ============================================================================

export async function logExternalExpenseToTrip(params: {
  uid?: string | null;
  tripId?: string;
  title: string;
  merchant?: string;
  category: HighlandExpenseCategory;
  amountRm: number;
  notes?: string;
  sourceModule: 'tickets' | 'taxi' | 'receipt_ocr' | 'manual';
}): Promise<{ trip: TripCapsule; expense: TripExpense; createdNewTrip: boolean }> {
  const trips = loadTripsLocal(params.uid);
  let target =
    (params.tripId ? trips.find((t) => t.id === params.tripId) : null) ||
    trips.find((t) => t.status === 'active') ||
    trips[0] ||
    null;

  let createdNewTrip = false;
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  if (!target) {
    createdNewTrip = true;
    target = {
      id: `trip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      uid: params.uid || undefined,
      title: 'My Cameron Highlands Trip',
      startDate: todayStr,
      endDate: todayStr,
      paxCount: 2,
      travelTier: 'Family',
      township: 'Brinchang',
      status: 'active',
      stops: [],
      expenses: [],
      stampsEarnedIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const newExpense: TripExpense = {
    id: `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    tripId: target.id,
    title: params.title.trim().slice(0, 100),
    merchant: params.merchant?.trim().slice(0, 80),
    category: params.category,
    amountRm: Math.max(0, Number(params.amountRm.toFixed(2))),
    date: todayStr,
    notes: params.notes?.trim().slice(0, 180),
    sourceModule: params.sourceModule,
    createdAt: nowIso,
  };

  const updatedTrip: TripCapsule = {
    ...target,
    expenses: [newExpense, ...(target.expenses || [])],
    updatedAt: nowIso,
  };

  await upsertTripCapsule(updatedTrip, params.uid);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('camgo-expense-logged', {
        detail: { trip: updatedTrip, expense: newExpense },
      })
    );
  }

  return { trip: updatedTrip, expense: newExpense, createdNewTrip };
}

// ============================================================================
// Offline Receipt & Price-Tag Snap Queue + Gemini Flash OCR Flush
// ============================================================================

export function compressReceiptImageForOcr(
  file: File,
  maxWidth = 1100,
  quality = 0.78
): Promise<{ base64DataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read receipt image file.'));
    reader.onload = () => {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve({ base64DataUrl: src, mimeType: file.type || 'image/jpeg' });
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / (img.width || maxWidth));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve({ base64DataUrl: src, mimeType: 'image/jpeg' });
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve({ base64DataUrl: dataUrl, mimeType: 'image/jpeg' });
        } catch {
          resolve({ base64DataUrl: src, mimeType: 'image/jpeg' });
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export async function getPendingReceiptOcrQueue(uid?: string | null): Promise<PendingReceiptOcr[]> {
  try {
    const idb = await getJournalDb();
    if (idb) {
      const items = (await idb.getAll(STORE_RECEIPT_QUEUE)) as (PendingReceiptOcr & {
        ownerKey?: string;
      })[];
      const owner = (uid || '').trim() || 'guest';
      return items.filter((it) => !it.ownerKey || it.ownerKey === owner);
    }
  } catch {
    // fallback localStorage
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getReceiptQueueStorageKey(uid));
      return raw ? (JSON.parse(raw) as PendingReceiptOcr[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function saveReceiptQueueItem(
  item: PendingReceiptOcr,
  uid?: string | null
): Promise<void> {
  const ownerKey = (uid || '').trim() || 'guest';
  try {
    const idb = await getJournalDb();
    if (idb) {
      await idb.put(STORE_RECEIPT_QUEUE, { ...item, ownerKey });
    }
  } catch {
    // ignore idb error
  }
  if (typeof window !== 'undefined') {
    try {
      const current = await getPendingReceiptOcrQueue(uid);
      const next = [item, ...current.filter((x) => x.id !== item.id)].slice(0, 15);
      localStorage.setItem(getReceiptQueueStorageKey(uid), JSON.stringify(next));
    } catch {
      // ignore localStorage quota error
    }
  }
}

async function removeReceiptQueueItem(id: string, uid?: string | null): Promise<void> {
  try {
    const idb = await getJournalDb();
    if (idb) {
      await idb.delete(STORE_RECEIPT_QUEUE, id);
    }
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getReceiptQueueStorageKey(uid));
      if (raw) {
        const list = (JSON.parse(raw) as PendingReceiptOcr[]).filter((x) => x.id !== id);
        localStorage.setItem(getReceiptQueueStorageKey(uid), JSON.stringify(list));
      }
    } catch {
      // ignore
    }
  }
}

export interface ReceiptOcrParsedResult {
  queuedOffline: boolean;
  merchant?: string;
  amountRm?: number;
  category?: HighlandExpenseCategory;
  itemSummary?: string;
  confidence?: number;
  queueId?: string;
  errorMessage?: string;
}

export async function parseOrQueueReceiptImage(params: {
  tripId: string;
  imageBase64: string;
  mimeType: string;
  uid?: string | null;
}): Promise<ReceiptOcrParsedResult> {
  const queueOffline = async (errorMessage?: string): Promise<ReceiptOcrParsedResult> => {
    const queueItem: PendingReceiptOcr = {
      id: `ocr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      tripId: params.tripId,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      capturedAt: new Date().toISOString(),
      status: 'queued',
      errorMessage,
      retryCount: 0,
    };
    await saveReceiptQueueItem(queueItem, params.uid);
    return {
      queuedOffline: true,
      queueId: queueItem.id,
      errorMessage,
    };
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return queueOffline('Device offline — saved to IndexedDB OCR queue.');
  }

  try {
    const resp = await fetch('/api/parse-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      if (resp.status >= 500 || resp.status === 429 || resp.status === 0) {
        return queueOffline(data?.error || `HTTP ${resp.status}`);
      }
      return {
        queuedOffline: false,
        errorMessage: data?.error || 'Could not extract receipt fields.',
      };
    }

    return {
      queuedOffline: false,
      merchant: String(data.merchant || 'Highland Merchant'),
      amountRm: Number(data.amountRm) || 0,
      category: data.category as HighlandExpenseCategory,
      itemSummary: String(data.itemSummary || ''),
      confidence: Number(data.confidence) || 0.8,
    };
  } catch (err: any) {
    return queueOffline(err?.message || 'Network unreachable');
  }
}

export async function flushPendingReceiptOcrQueue(uid?: string | null): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const queued = await getPendingReceiptOcrQueue(uid);
  if (queued.length === 0) return 0;

  let processedCount = 0;
  const trips = loadTripsLocal(uid);

  for (const item of queued) {
    try {
      const resp = await fetch('/api/parse-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: item.imageBase64,
          mimeType: item.mimeType,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.ok && Number(data.amountRm) > 0) {
        const targetTrip = trips.find((t) => t.id === item.tripId) || trips[0];
        if (targetTrip) {
          const newExpense: TripExpense = {
            id: `exp-ocr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 4)}`,
            tripId: targetTrip.id,
            title: data.itemSummary || data.merchant || 'Scanned Receipt',
            merchant: data.merchant || 'Scanned Receipt',
            category: data.category as HighlandExpenseCategory,
            amountRm: Number(data.amountRm),
            date: item.capturedAt.slice(0, 10),
            sourceModule: 'receipt_ocr',
            ocrConfidence: Number(data.confidence) || 0.85,
            createdAt: new Date().toISOString(),
          };
          await upsertTripCapsule(
            {
              ...targetTrip,
              expenses: [newExpense, ...(targetTrip.expenses || [])],
            },
            uid
          );
        }
        await removeReceiptQueueItem(item.id, uid);
        processedCount += 1;
      }
    } catch {
      // Leave in queue for next reconnect
    }
  }

  return processedCount;
}

// ============================================================================
// Predictive Budget Engine & Anonymized Spending Benchmarks
// ============================================================================

export function loadCachedBenchmarks(): SpendingBenchmarkEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(BENCHMARKS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as SpendingBenchmarkEntry[]) : [];
  } catch {
    return [];
  }
}

export async function fetchCommunitySpendingBenchmarks(): Promise<SpendingBenchmarkEntry[]> {
  const cached = loadCachedBenchmarks();
  if (!db || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return cached;
  }
  try {
    const snap = await getDocs(
      query(collection(db, 'analytics', 'spending_benchmarks', 'entries'), limit(60))
    );
    const items: SpendingBenchmarkEntry[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as SpendingBenchmarkEntry;
      if (data && typeof data.totalRm === 'number' && data.categoryTotals) {
        items.push({ ...data, id: docSnap.id });
      }
    });
    if (items.length > 0 && typeof window !== 'undefined') {
      localStorage.setItem(BENCHMARKS_CACHE_KEY, JSON.stringify(items));
      return items;
    }
  } catch {
    // fallback to cache
  }
  return cached;
}

export async function submitAnonymizedSpendingBenchmark(trip: TripCapsule): Promise<boolean> {
  if (!db || !trip.expenses || trip.expenses.length === 0) return false;
  const days = computeTripDays(trip.startDate, trip.endDate);
  const categoryTotals: Record<HighlandExpenseCategory, number> = {
    'Fuel & Toll': 0,
    Accommodation: 0,
    'Food & Steamboat': 0,
    'Farm & Attraction Tickets': 0,
    'Taxi & Transport': 0,
    'Produce & Souvenirs': 0,
  };
  let totalRm = 0;
  for (const exp of trip.expenses) {
    const val = Math.max(0, Number(exp.amountRm) || 0);
    if (categoryTotals[exp.category] !== undefined) {
      categoryTotals[exp.category] = Number((categoryTotals[exp.category] + val).toFixed(2));
    }
    totalRm += val;
  }
  if (totalRm <= 0) return false;

  // Strictly anonymized — zero UID, email, name, or notes
  const entryId = `bench-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const payload: SpendingBenchmarkEntry = {
    id: entryId,
    township: String(trip.township || 'Brinchang').slice(0, 40),
    days,
    paxCount: Math.max(1, Math.min(20, Number(trip.paxCount) || 2)),
    travelTier: trip.travelTier,
    totalRm: Number(totalRm.toFixed(2)),
    categoryTotals,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'analytics', 'spending_benchmarks', 'entries', entryId), payload);
    const cached = [payload, ...loadCachedBenchmarks()].slice(0, 50);
    if (typeof window !== 'undefined') {
      localStorage.setItem(BENCHMARKS_CACHE_KEY, JSON.stringify(cached));
    }
    return true;
  } catch (err) {
    console.warn('[tripJournalService] Anonymized benchmark write skipped:', err);
    return false;
  }
}

export function computePredictiveBudget(params: {
  days: number;
  paxCount: number;
  travelTier: TripTravelTier;
  township: Township | string;
  citizenshipTier?: 'mykad' | 'non_citizen' | 'mixed';
  partyBreakdown?: { adults: number; children: number; seniors: number };
  plannedStops?: TripStop[];
  userTrips?: TripCapsule[];
  communityBenchmarks?: SpendingBenchmarkEntry[];
  crowdsourcedAverages?: CrowdsourcedAveragesResult | null;
}): PredictiveBudgetResult {
  const days = Math.max(1, Math.min(14, Math.round(params.days || 2)));
  const nights = Math.max(0, days - 1);
  const pax = Math.max(1, Math.min(30, Math.round(params.paxCount || 2)));
  const citizenshipTier = params.citizenshipTier || 'mykad';
  const townFactor = TOWNSHIP_PRICE_FACTOR[String(params.township)] ?? 1.0;
  const base = BASELINE_2026_PER_DAY[params.travelTier] || BASELINE_2026_PER_DAY.Family;
  const citizenshipAttractionFactor =
    citizenshipTier === 'non_citizen' ? 1.45 : citizenshipTier === 'mixed' ? 1.22 : 1.0;

  const roomsMultiplier = Math.max(1, Math.ceil(pax / 4));
  const baselineByCategory: Record<HighlandExpenseCategory, number> = {
    'Fuel & Toll': Math.round(base.fuelFixedTrip * (1 + Math.max(0, days - 2) * 0.12)),
    Accommodation: Math.round(nights * base.accommodationPerNight * roomsMultiplier * townFactor),
    'Food & Steamboat': Math.round(days * pax * base.foodPerPaxDay * townFactor),
    'Farm & Attraction Tickets': Math.round(
      days * pax * base.ticketsPerPaxDay * townFactor * citizenshipAttractionFactor
    ),
    'Taxi & Transport': Math.round(days * base.transportPerDay * townFactor * (pax > 4 ? 1.35 : 1)),
    'Produce & Souvenirs': Math.round(base.producePerTrip * (1 + (pax - 1) * 0.18)),
  };

  // Blend planned itinerary attraction stops matched against 22-attraction Farm Tickets rates
  if (params.plannedStops && params.plannedStops.length > 0) {
    let plannedTicketsTotal = 0;
    let matchedCount = 0;
    for (const stop of params.plannedStops) {
      if (stop.category === 'Attraction' || stop.category === 'Tea Estate' || stop.category === 'Trail') {
        const matched = matchFarmTicketByName(stop.title, POPULAR_FARM_TICKETS);
        if (matched) {
          const calc = calculateAttractionTicketEstimate(matched, {
            paxCount: pax,
            citizenshipTier,
            adults: params.partyBreakdown?.adults,
            children: params.partyBreakdown?.children,
            seniors: params.partyBreakdown?.seniors,
          });
          plannedTicketsTotal += calc.totalRm;
          matchedCount += 1;
        } else if (typeof stop.estimatedCostRm === 'number' && stop.estimatedCostRm > 0) {
          plannedTicketsTotal += stop.estimatedCostRm;
          matchedCount += 1;
        }
      }
    }
    if (matchedCount > 0) {
      baselineByCategory['Farm & Attraction Tickets'] = Math.max(
        Math.round(plannedTicketsTotal),
        Math.round(baselineByCategory['Farm & Attraction Tickets'] * 0.35 + plannedTicketsTotal * 0.65)
      );
    }
  }

  // Blend crowdsourced trip_benchmarks averages if available
  const blendedByCategory: Record<HighlandExpenseCategory, number> = { ...baselineByCategory };
  const cs = params.crowdsourcedAverages;
  if (cs && cs.sampleSize > 0) {
    const scaleFactor = (pax / 2) * (days / 2);
    if (cs.avgFood > 0) {
      blendedByCategory['Food & Steamboat'] = Math.round(
        blendedByCategory['Food & Steamboat'] * 0.65 + cs.avgFood * scaleFactor * 0.35
      );
    }
    if (cs.avgAttractions > 0) {
      blendedByCategory['Farm & Attraction Tickets'] = Math.round(
        blendedByCategory['Farm & Attraction Tickets'] * 0.65 +
          cs.avgAttractions * scaleFactor * citizenshipAttractionFactor * 0.35
      );
    }
    if (nights > 0 && cs.avgStays > 0) {
      blendedByCategory.Accommodation = Math.round(
        blendedByCategory.Accommodation * 0.65 + cs.avgStays * (nights / 1) * roomsMultiplier * 0.35
      );
    }
    if (cs.avgTransport > 0) {
      blendedByCategory['Fuel & Toll'] = Math.round(
        blendedByCategory['Fuel & Toll'] * 0.7 + cs.avgTransport * 0.3
      );
    }
  }

  // Blend in community benchmarks matching tier or township if available
  const benchmarks = params.communityBenchmarks || loadCachedBenchmarks();
  const matchingBench = benchmarks.filter(
    (b) => b.travelTier === params.travelTier || b.township === params.township
  );

  if (matchingBench.length > 0) {
    for (const cat of HIGHLAND_EXPENSE_CATEGORIES) {
      let sumNormalized = 0;
      let count = 0;
      for (const b of matchingBench) {
        const val = Number(b.categoryTotals?.[cat] || 0);
        if (val > 0 && b.days > 0 && b.paxCount > 0) {
          const scale =
            cat === 'Accommodation'
              ? (nights / Math.max(1, b.days - 1 || 1)) * (roomsMultiplier / Math.max(1, Math.ceil(b.paxCount / 4)))
              : cat === 'Fuel & Toll'
              ? 1
              : (days / b.days) * (pax / b.paxCount);
          sumNormalized += val * Math.max(0.4, Math.min(2.5, scale));
          count += 1;
        }
      }
      if (count > 0) {
        const communityAvg = sumNormalized / count;
        blendedByCategory[cat] = Math.round(blendedByCategory[cat] * 0.72 + communityAvg * 0.28);
      }
    }
  }

  // Blend user's personal rolling average across logged trips (35% personal weight when available)
  const historyTrips = (params.userTrips || []).filter((t) => (t.expenses || []).length > 0);
  let usedPersonalHistory = false;
  if (historyTrips.length > 0) {
    for (const cat of HIGHLAND_EXPENSE_CATEGORIES) {
      let sumScaled = 0;
      let hitCount = 0;
      for (const trip of historyTrips) {
        const tripCatSum = (trip.expenses || [])
          .filter((e) => e.category === cat)
          .reduce((acc, e) => acc + (Number(e.amountRm) || 0), 0);
        if (tripCatSum > 0) {
          const tripDays = computeTripDays(trip.startDate, trip.endDate);
          const tripPax = Math.max(1, Number(trip.paxCount) || 2);
          const scale =
            cat === 'Accommodation'
              ? nights / Math.max(1, tripDays - 1 || 1)
              : cat === 'Fuel & Toll'
              ? 1
              : (days / tripDays) * (pax / tripPax);
          sumScaled += tripCatSum * Math.max(0.4, Math.min(2.5, scale));
          hitCount += 1;
        }
      }
      if (hitCount > 0) {
        usedPersonalHistory = true;
        const personalAvg = sumScaled / hitCount;
        blendedByCategory[cat] = Math.round(blendedByCategory[cat] * 0.65 + personalAvg * 0.35);
      }
    }
  }

  const midpointRm = HIGHLAND_EXPENSE_CATEGORIES.reduce(
    (sum, cat) => sum + (blendedByCategory[cat] || 0),
    0
  );
  const minRm = Math.max(40, Math.round((midpointRm * 0.87) / 10) * 10);
  const maxRm = Math.max(minRm + 40, Math.round((midpointRm * 1.13) / 10) * 10);
  const csCount = cs?.sampleSize || 0;

  return {
    minRm,
    maxRm,
    midpointRm: Math.round(midpointRm),
    perPersonMidpointRm: Math.round(midpointRm / pax),
    byCategory: blendedByCategory,
    confidenceLabel: usedPersonalHistory
      ? `Synced to ${pax} Pax · Trip History + Highland Index`
      : csCount > 0
      ? `Crowdsourced (${csCount} Highland Trips · ${pax} Pax)`
      : matchingBench.length > 0
      ? `Community Blended (${matchingBench.length} Trips · ${pax} Pax)`
      : `Dynamic ${pax} Pax Highland Model`,
    sampleCount: historyTrips.length + matchingBench.length + csCount,
    usedPersonalHistory,
  };
}

export function buildRecommendedItineraryStops(params: {
  days: number;
  township: Township | string;
  travelTier: TripTravelTier;
  places?: Place[];
}): TripStop[] {
  const days = Math.max(1, Math.min(5, params.days || 2));
  const preferredZone =
    params.township === 'Ringlet' || params.township === 'Habu' || params.township === 'Bertam Valley'
      ? 'Ringlet'
      : params.township === 'Tanah Rata'
      ? 'Tanah Rata'
      : params.township === 'Kea Farm'
      ? 'Kea Farm'
      : params.township === 'Tringkap' || params.township === 'Kampung Raja' || params.township === 'Kuala Terla' || params.township === 'Blue Valley'
      ? 'Tringkap / Kampung Raja'
      : 'Brinchang';

  const priorStamps = PASSPORT_STAMP_CATALOG.filter((s) => s.zone === preferredZone);
  const secondaryStamps = PASSPORT_STAMP_CATALOG.filter((s) => s.zone !== preferredZone);
  const orderedCatalog = [...priorStamps, ...secondaryStamps];

  const stops: TripStop[] = [];
  const slots: { slot: TripStopSlot; timeLabel: string; preferIndoor: boolean }[] = [
    { slot: 'morning', timeLabel: '08:45 AM', preferIndoor: false },
    { slot: 'midday', timeLabel: '11:15 AM', preferIndoor: false },
    { slot: 'afternoon', timeLabel: '02:30 PM', preferIndoor: true },
    { slot: 'evening', timeLabel: '06:15 PM', preferIndoor: true },
  ];

  let catalogIdx = 0;
  let indoorIdx = 0;

  for (let d = 1; d <= days; d++) {
    for (const sDef of slots) {
      if (d === days && sDef.slot === 'evening') continue; // Departure evening
      if (sDef.preferIndoor && sDef.slot === 'afternoon') {
        const indoor = HIGHLAND_INDOOR_ALTERNATIVES[indoorIdx % HIGHLAND_INDOOR_ALTERNATIVES.length];
        indoorIdx += 1;
        stops.push({
          id: `stop-${d}-${sDef.slot}-${Date.now().toString(36)}-${stops.length}`,
          title: indoor.title,
          township: indoor.township,
          dayNumber: d,
          slot: sDef.slot,
          timeLabel: sDef.timeLabel,
          category: indoor.category,
          isOutdoor: false,
          lat: indoor.lat,
          lng: indoor.lng,
          stampId: indoor.stampId,
          estimatedCostRm:
            params.travelTier === 'Budget'
              ? Math.round(indoor.estimatedCostRm * 0.7)
              : indoor.estimatedCostRm,
          checkedInAt: null,
          checkInMethod: null,
        });
      } else {
        const item = orderedCatalog[catalogIdx % orderedCatalog.length];
        catalogIdx += 1;
        const cat: TripStop['category'] =
          item.bucket === 'Trails'
            ? 'Trail'
            : item.bucket === 'Tea Estates'
            ? 'Tea Estate'
            : item.id === 'brinchang-night-market' || item.id === 'kea-farm'
            ? 'Market'
            : 'Attraction';
        stops.push({
          id: `stop-${d}-${sDef.slot}-${Date.now().toString(36)}-${stops.length}`,
          title: item.title,
          township: item.townshipLabel as Township,
          dayNumber: d,
          slot: sDef.slot,
          timeLabel: sDef.timeLabel,
          category: cat,
          isOutdoor: item.id !== 'time-tunnel',
          lat: item.lat,
          lng: item.lng,
          stampId: item.id,
          estimatedCostRm: cat === 'Trail' ? 0 : params.travelTier === 'Budget' ? 10 : 25,
          checkedInAt: null,
          checkInMethod: null,
        });
      }
    }
  }

  return stops;
}

export interface PlaceSpendingAverageEntry {
  placeName: string;
  category: 'Attraction' | 'Accommodation' | 'Food & Dining' | 'Fuel' | 'Other';
  township: string;
  totalSpend: number;
  visitCount: number;
  averageSpend: number;
  updatedAt: string;
}

const PLACE_AVERAGES_STORAGE_KEY = 'camgo_place_spending_averages_v1';

export async function recordPlaceSpendingAverage(item: {
  placeName: string;
  category: 'Attraction' | 'Accommodation' | 'Food & Dining' | 'Fuel' | 'Other';
  township: string;
  amountRm: number;
}): Promise<void> {
  if (!item.placeName || item.amountRm <= 0) return;
  const key = item.placeName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const local = loadCachedPlaceAverages();
  const existing = local[key] || {
    placeName: item.placeName,
    category: item.category,
    township: item.township || 'Brinchang',
    totalSpend: 0,
    visitCount: 0,
    averageSpend: 0,
    updatedAt: new Date().toISOString(),
  };

  const nextTotal = existing.totalSpend + item.amountRm;
  const nextCount = existing.visitCount + 1;
  const updatedEntry: PlaceSpendingAverageEntry = {
    placeName: item.placeName,
    category: item.category,
    township: item.township || existing.township || 'Brinchang',
    totalSpend: nextTotal,
    visitCount: nextCount,
    averageSpend: Math.round(nextTotal / nextCount),
    updatedAt: new Date().toISOString(),
  };

  local[key] = updatedEntry;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PLACE_AVERAGES_STORAGE_KEY, JSON.stringify(local));
    } catch {}
  }

  if (db) {
    try {
      await setDoc(doc(db, 'analytics', 'place_spending_averages', 'entries', key), updatedEntry, { merge: true });
    } catch (err) {
      console.warn('[PlaceAverages] Cloud sync notice:', err);
    }
  }
}

export function loadCachedPlaceAverages(): Record<string, PlaceSpendingAverageEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PLACE_AVERAGES_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function fetchPlaceSpendingAverages(): Promise<Record<string, PlaceSpendingAverageEntry>> {
  const cached = loadCachedPlaceAverages();
  if (!db) return cached;
  try {
    const q = query(collection(db, 'analytics', 'place_spending_averages', 'entries'), limit(100));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const remote: Record<string, PlaceSpendingAverageEntry> = {};
      snap.forEach((d) => {
        remote[d.id] = d.data() as PlaceSpendingAverageEntry;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem(PLACE_AVERAGES_STORAGE_KEY, JSON.stringify(remote));
      }
      return remote;
    }
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (err?.code !== 'permission-denied' && !msg.includes('Missing or insufficient permissions')) {
      console.warn('[PlaceAverages] Fetch notice:', err);
    }
  }
  return cached;
}
