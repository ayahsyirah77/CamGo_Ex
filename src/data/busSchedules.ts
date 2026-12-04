import { CamGoCorridor } from '../types';

export type BusDirection = 'from_cameron' | 'to_cameron';

export type BusScheduleWindowId = 'standard' | 'dec_02_08_2026';

export type BusCompanyName =
  | 'Unititi Express'
  | 'CS Travel & Tours'
  | 'Pahang Lin Siong'
  | 'Perak Transit';

export type BusCompanyFilter = 'All' | BusCompanyName;

export type BusCityFilter =
  | 'all'
  | 'kuala_lumpur'
  | 'ipoh'
  | 'penang_butterworth'
  | 'taman_negara_jerantut'
  | 'klia'
  | 'local_shuttle';

export type BusCorridorRef = CamGoCorridor | 'LOCAL';

export interface BusRouteEntry {
  id: string;
  window: BusScheduleWindowId;
  origin: string;
  destination: string;
  departureTimes: string[];
  priceRm: number;
  priceDisplay: string;
  operators: BusCompanyName[];
  primaryOperator: BusCompanyName;
  corridors: BusCorridorRef[];
}

export function getOperatorBookingUrl(operator: BusCompanyName): string {
  switch (operator) {
    case 'Unititi Express':
      return 'https://www.busonlineticket.com/booking/unititi-express-bus-tickets';
    case 'CS Travel & Tours':
      return 'https://www.busonlineticket.com/booking/cs-travel-tours-bus-tickets';
    case 'Pahang Lin Siong':
      return 'https://www.easybook.com/en-my/bus/operator/pahang-lin-siong';
    case 'Perak Transit':
      return 'https://www.redbus.my/bus-operators/perak-transit';
    default:
      return 'https://www.busonlineticket.com';
  }
}

export interface BusRegionalStop {
  stopName: string;
  fareRm: number;
  noteEn: string;
  noteBm: string;
}

export interface BusFareInfo {
  fareType: 'adult_child' | 'flat_per_seat';
  adultLabelEn: string;
  adultLabelBm: string;
  childLabelEn?: string;
  childLabelBm?: string;
  infantNoteEn?: string;
  infantNoteBm?: string;
  flatLabelEn?: string;
  flatLabelBm?: string;
  minRm: number;
  maxRm: number;
  directionNoteEn?: string;
  directionNoteBm?: string;
}

export interface BusBookingLink {
  provider: 'redBus' | 'BusOnlineTicket' | 'Easybook';
  url: string;
}

export interface BusScheduleRoute {
  id: string;
  cityFilter: Exclude<BusCityFilter, 'all'>;
  corridorNameEn: string;
  corridorNameBm: string;
  operator: string;
  coachClassEn: string;
  coachClassBm: string;
  durationEn: string;
  durationBm: string;
  fromCameron: {
    originEn: string;
    originBm: string;
    destinationEn: string;
    destinationBm: string;
    departureTimes: string[];
  };
  toCameron: {
    originEn: string;
    originBm: string;
    destinationEn: string;
    destinationBm: string;
    departureTimes: string[];
  };
  fare: BusFareInfo;
  regionalStops?: BusRegionalStop[];
  corridors: BusCorridorRef[];
  corridorSummaryEn: string;
  corridorSummaryBm: string;
  bookingLinks: BusBookingLink[];
  walkUpOnly?: boolean;
  notesEn?: string;
  notesBm?: string;
}

export interface TaxiPointToPointRoute {
  id: string;
  destinationEn: string;
  destinationBm: string;
  tripType: 'one_way_optional_return' | 'fixed_roundtrip';
  baseLabelEn: string;
  baseLabelBm: string;
  minRm: number;
  maxRm: number;
  supportsRoundtripToggle: boolean;
  noteEn: string;
  noteBm: string;
}

export const TAXI_HOURLY_CHARTER_CONFIG = {
  minHours: 3,
  maxHours: 8,
  rateMinPerHourRm: 25,
  rateMaxPerHourRm: 30,
};

export const TAXI_POINT_TO_POINT_ROUTES: TaxiPointToPointRoute[] = [
  {
    id: 'brinchang-town',
    destinationEn: 'Brinchang Town',
    destinationBm: 'Pekan Brinchang',
    tripType: 'one_way_optional_return',
    baseLabelEn: 'One-way',
    baseLabelBm: 'Sehala',
    minRm: 10,
    maxRm: 15,
    supportsRoundtripToggle: true,
    noteEn: 'Short town hop along FT59 (approx. 10–15 mins depending on Pasar Malam traffic).',
    noteBm: 'Perjalanan singkat sepanjang FT59 (anggaran 10–15 minit bergantung pada trafik).',
  },
  {
    id: 'kea-farm-mossy-turnoff',
    destinationEn: 'Kea Farm / Mossy Forest Turnoff',
    destinationBm: 'Kea Farm / Simpang Hutan Berlumut',
    tripType: 'one_way_optional_return',
    baseLabelEn: 'One-way',
    baseLabelBm: 'Sehala',
    minRm: 20,
    maxRm: 25,
    supportsRoundtripToggle: true,
    noteEn: 'Covers Kea Farm Market & Sungai Palas / Mossy Forest main junction.',
    noteBm: 'Merangkumi Pasar Kea Farm & simpang utama Sungai Palas / Mossy Forest.',
  },
  {
    id: 'boh-tea-centre',
    destinationEn: 'BOH Tea Centre (Sungei Palas / Habu)',
    destinationBm: 'Pusat Teh BOH (Sungei Palas / Habu)',
    tripType: 'fixed_roundtrip',
    baseLabelEn: 'Roundtrip incl. waiting',
    baseLabelBm: 'Pergi-balik termasuk masa menunggu',
    minRm: 65,
    maxRm: 65,
    supportsRoundtripToggle: false,
    noteEn: 'Standard roundtrip hire including waiting time at the estate.',
    noteBm: 'Sewaan pergi-balik standard termasuk masa menunggu di ladang teh.',
  },
  {
    id: 'gunung-brinchang-summit',
    destinationEn: 'Gunung Brinchang Summit / Loop',
    destinationBm: 'Puncak Gunung Brinchang / Laluan Gelung',
    tripType: 'fixed_roundtrip',
    baseLabelEn: 'Roundtrip',
    baseLabelBm: 'Pergi-balik',
    minRm: 70,
    maxRm: 70,
    supportsRoundtripToggle: false,
    noteEn: 'Highland ascent & return transfer from Tanah Rata Taxi Stand.',
    noteBm: 'Pendakian ke puncak & perjalanan pulang ke Perhentian Teksi Tanah Rata.',
  },
  {
    id: 'kampung-raja-tringkap',
    destinationEn: 'Kampung Raja / Tringkap',
    destinationBm: 'Kampung Raja / Tringkap',
    tripType: 'one_way_optional_return',
    baseLabelEn: 'One-way',
    baseLabelBm: 'Sehala',
    minRm: 30,
    maxRm: 40,
    supportsRoundtripToggle: true,
    noteEn: 'Northern corridor transfer past Kea Farm toward Tringkap and Kampung Raja.',
    noteBm: 'Perjalanan koridor utara melepasi Kea Farm ke Tringkap dan Kampung Raja.',
  },
  {
    id: 'ringlet',
    destinationEn: 'Ringlet',
    destinationBm: 'Ringlet',
    tripType: 'one_way_optional_return',
    baseLabelEn: 'One-way',
    baseLabelBm: 'Sehala',
    minRm: 15,
    maxRm: 20,
    supportsRoundtripToggle: true,
    noteEn: 'Southern corridor transfer toward Habu and Ringlet town.',
    noteBm: 'Perjalanan koridor selatan menuju Habu dan Pekan Ringlet.',
  },
];

export const TANAH_RATA_BUS_TERMINAL = {
  id: 'terminal-freesia-tanah-rata',
  name: 'Terminal Freesia / Tanah Rata Bus Station',
  nameBm: 'Terminal Freesia / Stesen Bas Tanah Rata',
  taxiStandName: 'Tanah Rata Taxi Stand (Terminal Freesia Ground Floor)',
  taxiStandNameBm: 'Perhentian Teksi Tanah Rata (Tingkat Bawah Terminal Freesia)',
  address: 'Jalan Besar, 39000 Tanah Rata, Pahang',
  lat: 4.47063,
  lng: 101.37882,
  facilitiesNoteEn:
    'Ground-floor taxi stand & express coach ticket counters (Unititi Express, CS Travel, Pahang Lin Siong, Perak Transit).',
  facilitiesNoteBm:
    'Perhentian teksi tingkat bawah & kaunter tiket bas ekspres (Unititi Express, CS Travel, Pahang Lin Siong, Perak Transit).',
  googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=4.47063,101.37882',
  wazeUrl: 'https://waze.com/ul?ll=4.47063,101.37882&navigate=yes',
};

export const BUS_COMPANY_FILTERS: BusCompanyFilter[] = [
  'All',
  'Unititi Express',
  'CS Travel & Tours',
  'Pahang Lin Siong',
  'Perak Transit',
];

export const BUS_SCHEDULE_WINDOWS: {
  id: BusScheduleWindowId;
  labelEn: string;
  labelBm: string;
  subtitleEn: string;
  subtitleBm: string;
}[] = [
  {
    id: 'standard',
    labelEn: 'Standard Schedule',
    labelBm: 'Jadual Biasa',
    subtitleEn: 'Regular daily express departures',
    subtitleBm: 'Jadual harian standard bas ekspres',
  },
  {
    id: 'dec_02_08_2026',
    labelEn: '02 Dec – 08 Dec 2026',
    labelBm: '02 Dis – 08 Dis 2026',
    subtitleEn: 'Special December 2026 operating window (incl. KLIA / KLIA2)',
    subtitleBm: 'Tingkap operasi khas Disember 2026 (termasuk KLIA / KLIA2)',
  },
];

export const STANDARD_BUS_ROUTES: BusRouteEntry[] = [
  {
    id: 'std-butterworth-ch',
    window: 'standard',
    origin: 'Butterworth',
    destination: 'Cameron Highlands',
    departureTimes: ['10:30', '12:30', '15:00'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-butterworth-ipoh',
    window: 'standard',
    origin: 'Butterworth',
    destination: 'Ipoh',
    departureTimes: ['10:30', '12:30', '15:00'],
    priceRm: 20,
    priceDisplay: 'RM 20.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'std-ch-butterworth',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Butterworth',
    departureTimes: ['08:30', '10:00', '14:15'],
    priceRm: 40,
    priceDisplay: 'RM 40.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-ch-ipoh',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Ipoh',
    departureTimes: ['08:30', '10:00', '14:15', '17:00'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit', 'CS Travel & Tours'],
    primaryOperator: 'Perak Transit',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-ch-jerantut',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Jerantut',
    departureTimes: ['08:00'],
    priceRm: 65,
    priceDisplay: 'RM 65.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'std-ch-kl',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Kuala Lumpur',
    departureTimes: ['08:30', '10:45', '13:30', '15:00', '17:00'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours', 'Pahang Lin Siong'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI', 'FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'std-ch-penang',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Penang',
    departureTimes: ['08:30', '10:00', '14:15'],
    priceRm: 40,
    priceDisplay: 'RM 40.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-ch-taman-negara',
    window: 'standard',
    origin: 'Cameron Highlands',
    destination: 'Taman Negara',
    departureTimes: ['08:00'],
    priceRm: 105,
    priceDisplay: 'RM 105.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'std-ipoh-butterworth',
    window: 'standard',
    origin: 'Ipoh',
    destination: 'Butterworth',
    departureTimes: ['10:30', '12:00', '16:30', '19:00'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'std-ipoh-ch',
    window: 'standard',
    origin: 'Ipoh',
    destination: 'Cameron Highlands',
    departureTimes: ['10:15', '10:30', '13:00', '15:15', '15:30', '17:00', '17:15'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit', 'CS Travel & Tours'],
    primaryOperator: 'Perak Transit',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-ipoh-penang',
    window: 'standard',
    origin: 'Ipoh',
    destination: 'Penang',
    departureTimes: ['10:30', '12:00', '16:30', '19:00'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'std-jerantut-ch',
    window: 'standard',
    origin: 'Jerantut',
    destination: 'Cameron Highlands',
    departureTimes: ['11:00'],
    priceRm: 65,
    priceDisplay: 'RM 65.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'std-kl-bidor',
    window: 'standard',
    origin: 'Kuala Lumpur',
    destination: 'Bidor',
    departureTimes: ['08:30', '10:00', '12:00', '13:30', '16:00'],
    priceRm: 30,
    priceDisplay: 'RM 30.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH'],
  },
  {
    id: 'std-kl-ch',
    window: 'standard',
    origin: 'Kuala Lumpur',
    destination: 'Cameron Highlands',
    departureTimes: ['08:30', '10:00', '12:00', '13:30', '16:00'],
    priceRm: 48,
    priceDisplay: 'RM 48.00',
    operators: ['Unititi Express', 'CS Travel & Tours', 'Pahang Lin Siong'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI', 'FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'std-kl-tapah',
    window: 'standard',
    origin: 'Kuala Lumpur',
    destination: 'Tapah',
    departureTimes: ['08:30', '10:00', '12:00', '13:30', '16:00'],
    priceRm: 30,
    priceDisplay: 'RM 30.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH'],
  },
  {
    id: 'std-penang-ch',
    window: 'standard',
    origin: 'Penang',
    destination: 'Cameron Highlands',
    departureTimes: ['08:30', '10:00', '13:00', '14:30'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'std-penang-ipoh',
    window: 'standard',
    origin: 'Penang',
    destination: 'Ipoh',
    departureTimes: ['08:30', '10:00', '13:00', '14:30'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'std-taman-negara-ch',
    window: 'standard',
    origin: 'Taman Negara',
    destination: 'Cameron Highlands',
    departureTimes: ['09:00', '10:00'],
    priceRm: 150,
    priceDisplay: 'RM 150.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT102_SUNGAI_KOYAN'],
  },
];

export const DEC_2026_BUS_ROUTES: BusRouteEntry[] = [
  {
    id: 'dec-butterworth-ch',
    window: 'dec_02_08_2026',
    origin: 'Butterworth',
    destination: 'Cameron Highlands',
    departureTimes: ['09:00', '13:00', '14:30'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-butterworth-ipoh',
    window: 'dec_02_08_2026',
    origin: 'Butterworth',
    destination: 'Ipoh',
    departureTimes: ['09:00', '13:00', '14:30'],
    priceRm: 20,
    priceDisplay: 'RM 20.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'dec-ch-butterworth',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'Butterworth',
    departureTimes: ['09:00', '10:00', '14:30'],
    priceRm: 40,
    priceDisplay: 'RM 40.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ch-ipoh',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'Ipoh',
    departureTimes: ['09:00', '10:00', '14:30'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit', 'CS Travel & Tours'],
    primaryOperator: 'Perak Transit',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ch-klia',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'KLIA',
    departureTimes: ['08:30', '17:30'],
    priceRm: 100,
    priceDisplay: 'RM 100.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ch-klia2',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'KLIA2',
    departureTimes: ['08:30', '17:30'],
    priceRm: 100,
    priceDisplay: 'RM 100.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ch-kl',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'Kuala Lumpur',
    departureTimes: ['08:30', '11:00', '13:30', '15:00', '17:30'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours', 'Pahang Lin Siong'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI', 'FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'dec-ch-penang',
    window: 'dec_02_08_2026',
    origin: 'Cameron Highlands',
    destination: 'Penang',
    departureTimes: ['09:00', '10:00', '14:30'],
    priceRm: 40,
    priceDisplay: 'RM 40.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ipoh-butterworth',
    window: 'dec_02_08_2026',
    origin: 'Ipoh',
    destination: 'Butterworth',
    departureTimes: ['16:30'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'dec-ipoh-ch',
    window: 'dec_02_08_2026',
    origin: 'Ipoh',
    destination: 'Cameron Highlands',
    departureTimes: ['10:15'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit', 'CS Travel & Tours'],
    primaryOperator: 'Perak Transit',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-ipoh-penang',
    window: 'dec_02_08_2026',
    origin: 'Ipoh',
    destination: 'Penang',
    departureTimes: ['16:30'],
    priceRm: 25,
    priceDisplay: 'RM 25.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
  {
    id: 'dec-kl-bidor',
    window: 'dec_02_08_2026',
    origin: 'Kuala Lumpur',
    destination: 'Bidor',
    departureTimes: ['10:00', '17:00'],
    priceRm: 30,
    priceDisplay: 'RM 30.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH'],
  },
  {
    id: 'dec-kl-ch',
    window: 'dec_02_08_2026',
    origin: 'Kuala Lumpur',
    destination: 'Cameron Highlands',
    departureTimes: ['08:15', '10:00', '12:00', '13:30', '17:00'],
    priceRm: 48,
    priceDisplay: 'RM 48.00',
    operators: ['Unititi Express', 'CS Travel & Tours', 'Pahang Lin Siong'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI', 'FT102_SUNGAI_KOYAN'],
  },
  {
    id: 'dec-kl-tapah',
    window: 'dec_02_08_2026',
    origin: 'Kuala Lumpur',
    destination: 'Tapah',
    departureTimes: ['10:00', '17:00'],
    priceRm: 30,
    priceDisplay: 'RM 30.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'Unititi Express',
    corridors: ['FT59_TAPAH'],
  },
  {
    id: 'dec-penang-ch',
    window: 'dec_02_08_2026',
    origin: 'Penang',
    destination: 'Cameron Highlands',
    departureTimes: ['08:30', '13:30', '15:00'],
    priceRm: 45,
    priceDisplay: 'RM 45.00',
    operators: ['Unititi Express', 'CS Travel & Tours'],
    primaryOperator: 'CS Travel & Tours',
    corridors: ['FT185_SIMPANG_PULAI'],
  },
  {
    id: 'dec-penang-ipoh',
    window: 'dec_02_08_2026',
    origin: 'Penang',
    destination: 'Ipoh',
    departureTimes: ['08:30', '13:30', '15:00'],
    priceRm: 20,
    priceDisplay: 'RM 20.00',
    operators: ['Unititi Express', 'Perak Transit'],
    primaryOperator: 'Perak Transit',
    corridors: ['LOCAL'],
  },
];

export const ALL_BUS_ROUTE_ENTRIES: BusRouteEntry[] = [
  ...STANDARD_BUS_ROUTES,
  ...DEC_2026_BUS_ROUTES,
];

export const BUS_CITY_FILTER_TABS: {
  id: BusCityFilter;
  labelEn: string;
  labelBm: string;
}[] = [
  { id: 'all', labelEn: 'All Routes', labelBm: 'Semua Laluan' },
  { id: 'kuala_lumpur', labelEn: 'Kuala Lumpur', labelBm: 'Kuala Lumpur' },
  { id: 'ipoh', labelEn: 'Ipoh', labelBm: 'Ipoh' },
  { id: 'penang_butterworth', labelEn: 'Penang / Butterworth', labelBm: 'Penang / Butterworth' },
  { id: 'taman_negara_jerantut', labelEn: 'Taman Negara / Jerantut', labelBm: 'Taman Negara / Jerantut' },
  { id: 'klia', labelEn: 'KLIA / KLIA2', labelBm: 'KLIA / KLIA2' },
  { id: 'local_shuttle', labelEn: 'Local Shuttle', labelBm: 'Bas Tempatan' },
];

// Compatibility export consumed by InteractiveMap Terminal Freesia pin badge
export const BUS_SCHEDULES: BusScheduleRoute[] = [
  {
    id: 'kl-unititi-express',
    cityFilter: 'kuala_lumpur',
    corridorNameEn: 'Cameron Highlands → Kuala Lumpur',
    corridorNameBm: 'Cameron Highlands → Kuala Lumpur',
    operator: 'Unititi Express',
    coachClassEn: 'Express Coach',
    coachClassBm: 'Bas Ekspres',
    durationEn: '~4h – 4h 30m',
    durationBm: '~4j – 4j 30m',
    fromCameron: {
      originEn: 'Cameron Highlands',
      originBm: 'Cameron Highlands',
      destinationEn: 'Kuala Lumpur',
      destinationBm: 'Kuala Lumpur',
      departureTimes: ['08:30', '10:45', '13:30', '15:00', '17:00'],
    },
    toCameron: {
      originEn: 'Kuala Lumpur',
      originBm: 'Kuala Lumpur',
      destinationEn: 'Cameron Highlands',
      destinationBm: 'Cameron Highlands',
      departureTimes: ['08:30', '10:00', '12:00', '13:30', '16:00'],
    },
    fare: {
      fareType: 'flat_per_seat',
      adultLabelEn: 'RM 45.00',
      adultLabelBm: 'RM 45.00',
      minRm: 45,
      maxRm: 48,
    },
    corridors: ['FT59_TAPAH', 'FT185_SIMPANG_PULAI'],
    corridorSummaryEn: 'Via FT59 Tapah or FT185 Simpang Pulai',
    corridorSummaryBm: 'Melalui FT59 Tapah atau FT185 Simpang Pulai',
    bookingLinks: [],
  },
  {
    id: 'ipoh-perak-transit',
    cityFilter: 'ipoh',
    corridorNameEn: 'Cameron Highlands → Ipoh',
    corridorNameBm: 'Cameron Highlands → Ipoh',
    operator: 'Perak Transit',
    coachClassEn: 'Express Coach',
    coachClassBm: 'Bas Ekspres',
    durationEn: '~2h 15m – 2h 45m',
    durationBm: '~2j 15m – 2j 45m',
    fromCameron: {
      originEn: 'Cameron Highlands',
      originBm: 'Cameron Highlands',
      destinationEn: 'Ipoh',
      destinationBm: 'Ipoh',
      departureTimes: ['08:30', '10:00', '14:15', '17:00'],
    },
    toCameron: {
      originEn: 'Ipoh',
      originBm: 'Ipoh',
      destinationEn: 'Cameron Highlands',
      destinationBm: 'Cameron Highlands',
      departureTimes: ['10:15', '10:30', '13:00', '15:15', '15:30', '17:00', '17:15'],
    },
    fare: {
      fareType: 'flat_per_seat',
      adultLabelEn: 'RM 25.00',
      adultLabelBm: 'RM 25.00',
      minRm: 25,
      maxRm: 25,
    },
    corridors: ['FT185_SIMPANG_PULAI'],
    corridorSummaryEn: 'Via FT185 Simpang Pulai',
    corridorSummaryBm: 'Melalui FT185 Simpang Pulai',
    bookingLinks: [],
  },
  {
    id: 'penang-butterworth-express',
    cityFilter: 'penang_butterworth',
    corridorNameEn: 'Cameron Highlands → Penang / Butterworth',
    corridorNameBm: 'Cameron Highlands → Penang / Butterworth',
    operator: 'CS Travel & Tours',
    coachClassEn: 'Express Coach',
    coachClassBm: 'Bas Ekspres',
    durationEn: '~4h 30m – 5h',
    durationBm: '~4j 30m – 5j',
    fromCameron: {
      originEn: 'Cameron Highlands',
      originBm: 'Cameron Highlands',
      destinationEn: 'Butterworth / Penang',
      destinationBm: 'Butterworth / Penang',
      departureTimes: ['08:30', '10:00', '14:15'],
    },
    toCameron: {
      originEn: 'Butterworth / Penang',
      originBm: 'Butterworth / Penang',
      destinationEn: 'Cameron Highlands',
      destinationBm: 'Cameron Highlands',
      departureTimes: ['08:30', '10:00', '10:30', '12:30', '13:00', '14:30', '15:00'],
    },
    fare: {
      fareType: 'flat_per_seat',
      adultLabelEn: 'RM 40.00 – RM 45.00',
      adultLabelBm: 'RM 40.00 – RM 45.00',
      minRm: 40,
      maxRm: 45,
    },
    corridors: ['FT185_SIMPANG_PULAI'],
    corridorSummaryEn: 'Via FT185 Simpang Pulai',
    corridorSummaryBm: 'Melalui FT185 Simpang Pulai',
    bookingLinks: [],
  },
  {
    id: 'taman-negara-jerantut-direct',
    cityFilter: 'taman_negara_jerantut',
    corridorNameEn: 'Cameron Highlands → Jerantut / Taman Negara',
    corridorNameBm: 'Cameron Highlands → Jerantut / Taman Negara',
    operator: 'Unititi Express',
    coachClassEn: 'Tourist Coach',
    coachClassBm: 'Bas Pelancong',
    durationEn: '~3h 30m – 5h',
    durationBm: '~3j 30m – 5j',
    fromCameron: {
      originEn: 'Cameron Highlands',
      originBm: 'Cameron Highlands',
      destinationEn: 'Jerantut / Taman Negara',
      destinationBm: 'Jerantut / Taman Negara',
      departureTimes: ['08:00'],
    },
    toCameron: {
      originEn: 'Jerantut / Taman Negara',
      originBm: 'Jerantut / Taman Negara',
      destinationEn: 'Cameron Highlands',
      destinationBm: 'Cameron Highlands',
      departureTimes: ['09:00', '10:00', '11:00'],
    },
    fare: {
      fareType: 'flat_per_seat',
      adultLabelEn: 'RM 65.00 – RM 150.00',
      adultLabelBm: 'RM 65.00 – RM 150.00',
      minRm: 65,
      maxRm: 150,
    },
    corridors: ['FT102_SUNGAI_KOYAN'],
    corridorSummaryEn: 'Via FT102 Sungai Koyan',
    corridorSummaryBm: 'Melalui FT102 Sungai Koyan',
    bookingLinks: [],
  },
];
