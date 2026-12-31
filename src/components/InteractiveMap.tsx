import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';

// Safely expose Leaflet globally for any legacy plugin or runtime inspection
if (typeof window !== 'undefined') {
  (window as any).L = L;
}

import { Place, Township, MainCategory, Language, PlaceReview, CamgoHazard, TrafficAlert } from '../types';
import { firebaseService } from '../services/firebase';
import { TOWNSHIP_PORTALS } from '../data/initialData';
import {
  HIGHLAND_JUNCTIONS,
  HIGHLAND_ROAD_POLYLINES,
  joinRoadSegments,
} from '../data/highlandRoadPolylines';
import { getTranslation } from '../services/i18n';
import { geminiService, TrafficAnalysisResult } from '../services/gemini';
import {
  formatTimeTo12Hour,
  getTodayDaySchedule,
  getTodayDayName,
} from '../utils/highlandLogic';
import { safeSrc, DEFAULT_PLACE_IMAGE, extractHazardImages } from '../utils/safeMedia';
import { HazardPhotoGallery } from './HazardPhotoGallery';
import { getSubCategoryLabel } from './DirectorySection';
import { voiceLocalizationService } from '../services/voiceLocalizationService';
import { normalizeNavigationText, navigationTtsService } from '../services/navigationTtsService';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { BUS_SCHEDULES, TANAH_RATA_BUS_TERMINAL } from '../data/busSchedules';
import {
  getDefaultBusScheduleWindow,
  getMalaysiaTimeParts,
  getNextDepartingBus,
  getRoutesForScheduleWindow,
} from '../utils/mytBusEngine';
import {
  Layers,
  MapPin,
  Compass,
  Navigation2,
  Maximize2,
  Sparkles,
  Phone,
  Clock,
  Car,
  AlertCircle,
  AlertTriangle,
  Eye,
  X,
  RotateCcw,
  ZoomIn,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Activity,
  GripHorizontal,
  Move,
  ShieldAlert,
  Route,
  ExternalLink,
  Loader2,
  CheckCircle2,
  Play,
  Pause,
  Square,
  CloudSun,
  Briefcase,
  Wrench,
  Megaphone,
  Utensils,
  Hotel,
  Palmtree,
  CornerUpRight,
  CornerUpLeft,
  ArrowUp,
  LocateFixed,
  Volume2,
  VolumeX,
  ZoomOut,
  SlidersHorizontal,
  Minimize2,
  Fuel,
  Moon,
  Bell,
  ThumbsUp,
  Send,
  FileImage,
  Zap,
  Footprints,
  Search,
} from 'lucide-react';
import { TrafficForecastingModule } from './TrafficForecastingModule';
import { OperationalStatusBadges } from './OperationalStatusBadges';
import { MapSearchBar, GeocodingSearchResult, CorridorNavOption } from './MapSearchBar';
import { RouteOptimizer } from '../lib/ai/routeOptimizer';
import { TelemetryMonitor } from '../lib/ai/telemetryMonitor';
import {
  PredictiveTrafficSegment,
  PredictiveFlowSummaryStats,
  TrafficFlowDataSource,
  HazardTrafficImpactPrediction,
  CoreCorridorCapsule,
  CoreCorridorStatus,
  HIGHWAY_TRAFFIC_SEGMENTS,
  evaluateHistoricalSegmentFlow,
  enrichSegmentsWithPredictiveFlow,
  applyLiveTrafficAlertsToSegments,
  applyHazardImpactToSegments,
  reconcileTrafficAlertsWithSegments,
  buildSyncedCorridorCapsulesFromSegments,
  buildSyncedGatewayUpdatesFromSegments,
  getSyncedGatewayUpdates,
  setSyncedCorridorCapsules,
  setSyncedGatewayUpdates,
  areTrafficAlertListsEquivalent,
  predictHazardTrafficImpact,
  fetchTomTomPredictiveRoute,
  computePredictiveRouteTravelTime,
  monitorCorridorTelemetryAnomalies,
  getTomTomApiKey,
  fetchLiveTrafficPayload,
} from '../services/tomtomTrafficService';
import {
  camgoHazardsService,
  CLEARED_VOTE_EXPIRY_THRESHOLD,
} from '../services/camgoHazardsService';

const aiRouteOptimizer = new RouteOptimizer();
const telemetryMonitor = new TelemetryMonitor();

function buildMarkerSvg(key: string, size = 16, color = '#ffffff'): string {
  const base = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:block;flex-shrink:0;"`;
  switch (key) {
    case 'tent':
      return `<svg ${base}><path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/></svg>`;
    case 'bed':
      return `<svg ${base}><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>`;
    case 'home':
      return `<svg ${base}><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
    case 'building':
      return `<svg ${base}><path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/></svg>`;
    case 'coffee':
      return `<svg ${base}><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/></svg>`;
    case 'utensils':
    case 'steamboat':
    case 'streetfood':
      return `<svg ${base}><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`;
    case 'strawberry':
    case 'leaf':
      return `<svg ${base}><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`;
    case 'trees':
      return `<svg ${base}><path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/></svg>`;
    case 'mountain':
      return `<svg ${base}><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>`;
    case 'scooter':
    case 'bike':
      return `<svg ${base}><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`;
    case 'zap':
      return `<svg ${base}><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>`;
    case 'wheel':
      return `<svg ${base}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>`;
    case 'battery':
      return `<svg ${base}><rect width="16" height="10" x="2" y="7" rx="2" ry="2"/><line x1="22" x2="22" y1="11" y2="13"/><line x1="6" x2="6" y1="11" y2="13"/><line x1="10" x2="10" y1="11" y2="13"/></svg>`;
    case 'wrench':
      return `<svg ${base}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    case 'car':
    case 'taxi':
      return `<svg ${base}><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;
    case 'clinic':
      return `<svg ${base}><path d="M12 6v12"/><path d="M6 12h12"/><rect width="18" height="18" x="3" y="3" rx="3"/></svg>`;
    case 'bank':
      return `<svg ${base}><line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>`;
    case 'bag':
    case 'market':
    case 'gift':
      return `<svg ${base}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;
    case 'signal':
      return `<svg ${base}><path d="M2 20h.01"/><path d="M7 20v-4"/><path d="M12 20v-8"/><path d="M17 20V8"/><path d="M22 4v16"/></svg>`;
    case 'phone':
      return `<svg ${base}><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>`;
    case 'mosque':
      return `<svg ${base}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
    case 'temple':
    case 'church':
      return `<svg ${base}><path d="M12 2v4"/><path d="M8 6h8"/><path d="M5 10h14l1 11H4L5 10Z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/></svg>`;
    case 'flame':
      return `<svg ${base}><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`;
    case 'camera':
      return `<svg ${base}><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>`;
    case 'briefcase':
      return `<svg ${base}><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg>`;
    case 'flag':
      return `<svg ${base}><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/></svg>`;
    case 'bus':
      return `<svg ${base}><path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/></svg>`;
    case 'alert':
    case 'crash':
      return `<svg ${base}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`;
    case 'octagon':
    case 'barrier':
      return `<svg ${base}><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;
    case 'clock':
      return `<svg ${base}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    case 'wave':
      return `<svg ${base}><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>`;
    case 'rain':
      return `<svg ${base}><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/></svg>`;
    case 'landslide':
      return `<svg ${base}><path d="m8 3 4 8 5-5 5 15H2L8 3z"/><circle cx="18" cy="6" r="1.5"/></svg>`;
    case 'pin':
    default:
      return `<svg ${base}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
  }
}

function renderManeuverSvgIcon(icon?: string, className = 'w-5 h-5') {
  if (icon === '⬅️' || icon === '↙️' || icon === '↖️') {
    return <CornerUpLeft className={className} />;
  }
  if (icon === '➡️' || icon === '↗️' || icon === '↘️') {
    return <CornerUpRight className={className} />;
  }
  if (icon === '🔄') {
    return <RotateCcw className={className} />;
  }
  if (icon === '🚗') {
    return <Car className={className} />;
  }
  if (icon === '🏁') {
    return <CheckCircle2 className={className} />;
  }
  if (icon === '🧭') {
    return <Compass className={className} />;
  }
  return <ArrowUp className={className} />;
}

export type TrafficPolylineSegment = PredictiveTrafficSegment;

export interface CongestionHotspotPoint {
  id: string;
  name: string;
  corridor: string;
  coords: [number, number];
  severity: 'gridlock' | 'heavy' | 'moderate';
  color: string;
  speedKmh: number;
  delayMins: number;
  cause: string;
  bypassTip: string;
}

export { HIGHWAY_TRAFFIC_SEGMENTS };

export const CONGESTION_HOTSPOTS: CongestionHotspotPoint[] = [
  {
    id: 'hotspot-kea-farm',
    name: 'Kea Farm Market Gridlock',
    corridor: 'Central Highland Spine',
    coords: [4.5028, 101.4072],
    severity: 'gridlock',
    color: '#dc2626',
    speedKmh: 7,
    delayMins: 28,
    cause: 'Agro Bazaar parking queue spillover & tourist road crossing.',
    bypassTip: 'No parallel bypass exists between Brinchang and Kea Farm. Park in Brinchang town or visit Kea Farm after 5:30 PM.',
  },
  {
    id: 'hotspot-lata-iskandar',
    name: 'Lata Iskandar Waterfall Pass',
    corridor: 'Tapah Corridor (FT 59)',
    coords: [4.3310, 101.3280],
    severity: 'heavy',
    color: '#ef4444',
    speedKmh: 20,
    delayMins: 16,
    cause: 'Roadside fruit stall pull-ins and narrow single-lane hairpin turn.',
    bypassTip: 'FT 185 Simpang Pulai or FT 102 Sungai Koyan provides a full paved gateway switch.',
  },
  {
    id: 'hotspot-golden-hills',
    name: 'Tapak Bazar MDCH Kea Farm (Pasar Malam)',
    corridor: 'Brinchang – Kea Farm (FT 59)',
    coords: [4.5041, 101.4069],
    severity: 'heavy',
    color: '#ef4444',
    speedKmh: 14,
    delayMins: 18,
    cause: 'Weekend evening Pasar Malam shoppers at Kea Farm parking along FT59 shoulders.',
    bypassTip: 'Relocated from Golden Hills — heavy Kea Farm Pasar Malam congestion after 4:30 PM; arrive early or use bazaar parking.',
  },
  {
    id: 'hotspot-pos-slim',
    name: 'Pos Slim Incline Crawl',
    corridor: 'Simpang Pulai Corridor (FT 185)',
    coords: [4.5600, 101.2200],
    severity: 'moderate',
    color: '#f59e0b',
    speedKmh: 38,
    delayMins: 6,
    cause: 'Heavy laden vegetable trucks crawling up 6% mountain grade.',
    bypassTip: 'Utilize dedicated uphill overtaking passing lanes safely.',
  },
  {
    id: 'hotspot-blue-valley',
    name: 'Blue Valley – Kampung Raja Merge',
    corridor: 'FT 185 x FT 59 Junction',
    coords: HIGHLAND_JUNCTIONS.blueValleyJunction,
    severity: 'moderate',
    color: '#f59e0b',
    speedKmh: 32,
    delayMins: 5,
    cause: 'Convergence of traffic from Ipoh (FT185) and Gua Musang / Lojing routes.',
    bypassTip: 'Exercise caution and switch on fog headlights during afternoon mist.',
  },
  {
    id: 'hotspot-tanah-rata-roundabout',
    name: 'Tanah Rata Municipal Roundabout',
    corridor: 'Tanah Rata Town Center',
    coords: [4.4715, 101.3805],
    severity: 'heavy',
    color: '#ef4444',
    speedKmh: 18,
    delayMins: 10,
    cause: 'Central hub bus terminal entries, taxi ranks, and food street access.',
    bypassTip: 'Avoid 12:00 PM – 2:30 PM peak lunch hours.',
  },
];

export interface RouteStep {
  instruction: string;
  distanceMeters: number;
  durationSecs: number;
  icon: string;
}

export interface TurnByTurnRoute {
  originName: string;
  originCoords: [number, number];
  destinationName: string;
  destinationCoords: [number, number];
  distanceKm: number;
  durationMins: number;
  historicDurationMins?: number;
  noTrafficDurationMins?: number;
  aiAdjustedMins?: number;
  predictiveSource?: TrafficFlowDataSource;
  predictiveSummaryNote?: string;
  steps: RouteStep[];
  coordinates: [number, number][];
  waypoints?: Array<{ lat: number; lng: number; name: string }>;
}

interface InteractiveMapProps {
  places: Place[];
  language: Language;
  selectedPlace: Place | null;
  onSelectPlace: (place: Place | null) => void;
  filterCategory?: MainCategory | 'all';
  filterTownship?: Township | 'all';
  originCoords?: { lat: number; lng: number; name?: string } | null;
  destinationCoords?: { lat: number; lng: number; name?: string } | null;
  focusedHazard?: CamgoHazard | null;
  onClearFocusedHazard?: () => void;
  onClose?: () => void;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  places,
  language,
  selectedPlace,
  onSelectPlace,
  filterCategory = 'all',
  filterTownship = 'all',
  originCoords = null,
  destinationCoords = null,
  focusedHazard = null,
  onClearFocusedHazard,
  onClose,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [key: string]: L.Marker }>({});
  const townshipLayerRef = useRef<L.LayerGroup | null>(null);
  const hazardLayerRef = useRef<L.LayerGroup | null>(null);
  const itineraryPinsLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFittedSyncedRouteRef = useRef<string>('');
  const { trip: syncedTrip, alerts: syncedAlerts } = useCamGoSync();
  const busTerminalLayerRef = useRef<L.LayerGroup | null>(null);
  const busTerminalMarkerRef = useRef<L.Marker | null>(null);
  const activeTileLayerRef = useRef<L.TileLayer | null>(null);

  interface PinnedItineraryStop {
    id: string;
    title: string;
    township: string;
    timeSlot?: string;
    openingHours?: string;
    dayNumber: number;
    coordinates: { lat: number; lng: number };
  }

  const [pinnedItineraryStops, setPinnedItineraryStops] = useState<PinnedItineraryStop[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('camgo_pinned_itinerary_stops_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  // Turn-by-Turn GPS Live Routing States & Refs
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const routingControlRef = useRef<any>(null);
  const watchIdRef = useRef<number | null>(null);
  const vehicleMarkerRef = useRef<L.Marker | null>(null);

  const [activeRoute, setActiveRoute] = useState<TurnByTurnRoute | null>(null);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  // Auto-minimized on mobile (< 640px) so it does not block the map; open on desktop
  const [routeStepsOpen, setRouteStepsOpen] = useState<boolean>(() => {
    return typeof window !== 'undefined' ? window.innerWidth >= 640 : false;
  });
  const [userGpsCoords, setUserGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapCenterCoords, setMapCenterCoords] = useState<{ lat: number; lng: number }>({ lat: 4.475, lng: 101.385 });
  const [isTrackingLive, setIsTrackingLive] = useState<boolean>(false);
  const [isNavigationPaused, setIsNavigationPaused] = useState<boolean>(false);
  const [isAutoFollowEnabled, setIsAutoFollowEnabled] = useState<boolean>(true);
  const [currentHeading, setCurrentHeading] = useState<number>(0);
  const [isLocatingUser, setIsLocatingUser] = useState<boolean>(false);
  const userLocationMarkerRef = useRef<L.Marker | null>(null);

  // Automatic 3D Driver's Perspective Navigation States & Refs (50° - 65° low-horizon pitch + heading-up)
  const DRIVER_CAMERA_MIN_PITCH = 50;
  const DRIVER_CAMERA_MAX_PITCH = 65;
  const DRIVER_CAMERA_DEFAULT_PITCH = 58;

  const [is3dDriverMode, setIs3dDriverMode] = useState<boolean>(false);
  const [cameraPitch, setCameraPitch] = useState<number>(DRIVER_CAMERA_DEFAULT_PITCH);
  const [cameraTransitionMs, setCameraTransitionMs] = useState<number>(850);
  const [isHeadingUpLocked, setIsHeadingUpLocked] = useState<boolean>(true);
  const [smoothedContinuousHeading, setSmoothedContinuousHeading] = useState<number>(0);
  const continuousHeadingRef = useRef<number>(0);
  const lastGpsPointRef = useRef<{ lat: number; lng: number } | null>(null);
  const [vehicleSpeedKmh, setVehicleSpeedKmh] = useState<number>(0);
  const [dynamicZoomLevel, setDynamicZoomLevel] = useState<number>(13);
  const lastAppliedZoomRef = useRef<number>(13);
  const [nextManeuverDistM, setNextManeuverDistM] = useState<number | null>(null);
  const [isSimulatingDrive, setIsSimulatingDrive] = useState<boolean>(false);
  const simIntervalRef = useRef<number | null>(null);
  const simProgressIdxRef = useRef<number>(0);
  const activeRouteRef = useRef<TurnByTurnRoute | null>(null);
  const isSimulatingDriveRef = useRef<boolean>(false);
  const isAutoFollowEnabledRef = useRef<boolean>(true);
  const is3dDriverModeRef = useRef<boolean>(false);

  // Slide-up modals minimize-to-capsule states
  const [isNavCardMinimized, setIsNavCardMinimized] = useState<boolean>(false);
  const [isPlaceCardMinimized, setIsPlaceCardMinimized] = useState<boolean>(false);
  const [placeImgErrorId, setPlaceImgErrorId] = useState<string | null>(null);

  // Hamburger Map Tools Visibility Menu
  interface MapToolVisibility {
    searchBar: boolean;
    viewSwitcher: boolean;
    zoomControls: boolean;
    alertBanners: boolean;
    audioButton: boolean;
    locateButton: boolean;
    navHud: boolean;
  }
  const DEFAULT_MAP_TOOLS_VISIBILITY: MapToolVisibility = {
    searchBar: true,
    viewSwitcher: true,
    zoomControls: true,
    alertBanners: true,
    audioButton: true,
    locateButton: true,
    navHud: true,
  };
  const [mapToolsVisibility, setMapToolsVisibility] = useState<MapToolVisibility>(() => {
    if (typeof window === 'undefined') return DEFAULT_MAP_TOOLS_VISIBILITY;
    try {
      const saved = localStorage.getItem('camgo_map_tools_visibility');
      if (saved) {
        return { ...DEFAULT_MAP_TOOLS_VISIBILITY, ...JSON.parse(saved) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_MAP_TOOLS_VISIBILITY;
  });
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState<boolean>(false);
  const toolsMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleMapToolVisibility = (key: keyof MapToolVisibility) => {
    setMapToolsVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('camgo_map_tools_visibility', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetMapToolsVisibility = () => {
    setMapToolsVisibility(DEFAULT_MAP_TOOLS_VISIBILITY);
    setIsTrafficOverlayActive(true);
    try {
      localStorage.setItem('camgo_map_tools_visibility', JSON.stringify(DEFAULT_MAP_TOOLS_VISIBILITY));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  useEffect(() => {
    isSimulatingDriveRef.current = isSimulatingDrive;
  }, [isSimulatingDrive]);

  useEffect(() => {
    isAutoFollowEnabledRef.current = isAutoFollowEnabled;
  }, [isAutoFollowEnabled]);

  useEffect(() => {
    is3dDriverModeRef.current = is3dDriverMode;
  }, [is3dDriverMode]);

  useEffect(() => {
    if (!isToolsMenuOpen) return;
    const handleOutsideTools = (event: MouseEvent | TouchEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideTools);
    document.addEventListener('touchstart', handleOutsideTools);
    return () => {
      document.removeEventListener('mousedown', handleOutsideTools);
      document.removeEventListener('touchstart', handleOutsideTools);
    };
  }, [isToolsMenuOpen]);


  // Nearby Attractions Banner & Voice Alert States
  const [dismissedNearbySig, setDismissedNearbySig] = useState<string>('');
  const lastSpokenNearbyRef = useRef<{ sig: string; timestamp: number }>({ sig: '', timestamp: 0 });
  const lastTurnSpeechAtRef = useRef<number>(0);
  const audioUnlockedRef = useRef<boolean>(false);
  const speechTimeoutRef = useRef<number | null>(null);
  const speechActiveTokenRef = useRef<number>(0);

  // Module A & B: Geolocated CamGo Hazards (Firestore camgo_hazards) + Telemetry Anomaly Provisional Pins
  const [activeCamgoHazards, setActiveCamgoHazards] = useState<CamgoHazard[]>([]);
  const [telemetryAnomalies, setTelemetryAnomalies] = useState<CamgoHazard[]>([]);
  const [selectedHazardModal, setSelectedHazardModal] = useState<CamgoHazard | null>(null);
  const [hazardLightboxTriggerIndex, setHazardLightboxTriggerIndex] = useState<number | null>(null);
  const [aiIncidentForecast, setAiIncidentForecast] = useState<{
    hazardId: string;
    forecast: string;
    isAiEnhanced: boolean;
    loading: boolean;
  } | null>(null);
  const [isHazardIngestModalOpen, setIsHazardIngestModalOpen] = useState<boolean>(false);
  const [ingestAlertText, setIngestAlertText] = useState<string>('');
  const [ingestImageBase64, setIngestImageBase64] = useState<string | null>(null);
  const [ingestImageMimeType, setIngestImageMimeType] = useState<string>('image/jpeg');
  const [ingestSourceLabel, setIngestSourceLabel] = useState<string>('Telegram Traffic Channel');
  const [isIngestingHazard, setIsIngestingHazard] = useState<boolean>(false);
  const [ingestFeedback, setIngestFeedback] = useState<string | null>(null);

  const [activeMapType, setActiveMapType] = useState<'osm' | 'satellite' | 'terrain'>('osm');
  const [activeCategory, setActiveCategory] = useState<MainCategory | 'all'>(filterCategory);
  const [activeTownship, setActiveTownship] = useState<Township | 'all'>(filterTownship);
  const [activeTrafficZone, setActiveTrafficZone] = useState<string>('all');
  const [isMapSearchOpen, setIsMapSearchOpen] = useState<boolean>(false);
  const [activeSubCategory, setActiveSubCategory] = useState<string | 'all'>('all');
  const [proximityRadius, setProximityRadius] = useState<'all' | '5' | '10' | '25'>('all');
  const [mapLayerMode, setMapLayerMode] = useState<'essentials' | 'all'>('essentials');
  const [showBusTerminalPin, setShowBusTerminalPin] = useState<boolean>(true);
  const [busTickNow, setBusTickNow] = useState<number>(() => Date.now());
  const [isRadiusMenuOpen, setIsRadiusMenuOpen] = useState<boolean>(false);
  const [newReviewRating, setNewReviewRating] = useState<number>(5);
  const [newReviewComment, setNewReviewComment] = useState<string>('');
  const [newReviewAuthor, setNewReviewAuthor] = useState<string>('');

  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState<boolean>(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  const [isZoneMenuOpen, setIsZoneMenuOpen] = useState<boolean>(false);
  const zoneMenuRef = useRef<HTMLDivElement | null>(null);
  
  // AI States
  const [isAiSearching, setIsAiSearching] = useState(false);
  const [activeTelemetryAlert, setActiveTelemetryAlert] = useState<{ type: string; message: string; severity: string } | null>(null);

  // Close dropdown on click/touch outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (filterMenuRef.current && !filterMenuRef.current.contains(target)) {
        setIsFilterMenuOpen(false);
      }
    };

    if (isFilterMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isFilterMenuOpen]);

  useEffect(() => {
    if (!isZoneMenuOpen) return;
    const handleOutsideZone = (event: MouseEvent | TouchEvent) => {
      if (zoneMenuRef.current && !zoneMenuRef.current.contains(event.target as Node)) {
        setIsZoneMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideZone);
    document.addEventListener('touchstart', handleOutsideZone);
    return () => {
      document.removeEventListener('mousedown', handleOutsideZone);
      document.removeEventListener('touchstart', handleOutsideZone);
    };
  }, [isZoneMenuOpen]);

  // AI Traffic Analysis State
  const [analyzingTraffic, setAnalyzingTraffic] = useState(false);
  const [trafficResult, setTrafficResult] = useState<TrafficAnalysisResult | null>(null);
  
  // Offline Map State
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const drawControlRef = useRef<any>(null);

  // Street View 360 Panorama Modal State
  const [streetViewOpen, setStreetViewOpen] = useState(false);
  const [panoramaHeading, setPanoramaHeading] = useState(45);
  const [cardZoom, setCardZoom] = useState(1);

  // Corridor Polyline Highlight State
  const corridorLayerRef = useRef<L.Polyline | null>(null);
  const corridorRouteCacheRef = useRef<Record<string, [number, number][]>>({});
  const corridorRequestIdRef = useRef<number>(0);

  // Smart Traffic & Predictive Flow Layer States
  const trafficOverlayLayerRef = useRef<L.LayerGroup | null>(null);
  const tomtomRasterTileRef = useRef<L.TileLayer | null>(null);
  const [isTrafficOverlayActive, setIsTrafficOverlayActive] = useState<boolean>(true);
  const [trafficLegendOpen, setTrafficLegendOpen] = useState<boolean>(false);
  const [predictiveDepartureProfile, setPredictiveDepartureProfile] = useState<
    'live' | 'weekend_peak' | 'evening_market' | 'night_clear'
  >('live');
  const [predictiveFlowStats, setPredictiveFlowStats] = useState<PredictiveFlowSummaryStats | null>(null);
  const [selectedHotspot, setSelectedHotspot] = useState<CongestionHotspotPoint | null>(null);
  const [tomTomKeyPresent, setTomTomKeyPresent] = useState<boolean>(() => {
    return Boolean(getTomTomApiKey());
  });

  const [isVoiceNavEnabled, setIsVoiceNavEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('camgo_pwa_audio_alerts_enabled') !== 'false';
  });
  const isAudioAlertsEnabledRef = useRef<boolean>(isVoiceNavEnabled);
  useEffect(() => {
    isAudioAlertsEnabledRef.current = isVoiceNavEnabled;
  }, [isVoiceNavEnabled]);

  // Keep PWA audio alert state synced across app/tabs
  useEffect(() => {
    const syncPwaAudioState = () => {
      const enabled = localStorage.getItem('camgo_pwa_audio_alerts_enabled') !== 'false';
      setIsVoiceNavEnabled(enabled);
      isAudioAlertsEnabledRef.current = enabled;
    };
    window.addEventListener('camgo-audio-alerts-changed', syncPwaAudioState);
    window.addEventListener('storage', syncPwaAudioState);
    return () => {
      window.removeEventListener('camgo-audio-alerts-changed', syncPwaAudioState);
      window.removeEventListener('storage', syncPwaAudioState);
    };
  }, []);

  // Independent EV Charging Station Voice Alert State (decoupled from general POI/fuel/hazard audio)
  const [isEvVoiceAlertEnabled, setIsEvVoiceAlertEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('camgo_ev_voice_alerts_enabled') !== 'false';
  });
  const isEvVoiceAlertEnabledRef = useRef<boolean>(isEvVoiceAlertEnabled);
  useEffect(() => {
    isEvVoiceAlertEnabledRef.current = isEvVoiceAlertEnabled;
  }, [isEvVoiceAlertEnabled]);

  const spokenStepsMapRef = useRef<Record<number, boolean>>({});
  const triggeredGeofencesRef = useRef<Set<string>>(new Set());
  const triggeredEvGeofencesRef = useRef<Set<string>>(new Set());
  const lastSpokenEvSelectRef = useRef<{ id: string; timestamp: number }>({ id: '', timestamp: 0 });
  const geofenceBannerTimerRef = useRef<number | null>(null);
  const [activeGeofenceBanner, setActiveGeofenceBanner] = useState<{
    id: string;
    kind: 'attraction' | 'fuel' | 'food' | 'ev';
    title: string;
    subtitle: string;
    voiceText: string;
    distanceMeters: number;
    place?: Place;
  } | null>(null);
  const [voicesLoaded, setVoicesLoaded] = useState(false);

  // Muslim Prayer Time ("Coming Soon") Special Alert States (JAKIM Zone PHG06 Cameron Highlands)
  interface PrayerTimesSchedule {
    subuh: string;
    syuruk: string;
    zohor: string;
    asar: string;
    maghrib: string;
    isyak: string;
  }
  const DEFAULT_PHG06_PRAYERS: PrayerTimesSchedule = {
    subuh: '05:50',
    syuruk: '06:56',
    zohor: '13:02',
    asar: '16:23',
    maghrib: '19:03',
    isyak: '20:11',
  };
  const [prayerSchedule, setPrayerSchedule] = useState<PrayerTimesSchedule>(DEFAULT_PHG06_PRAYERS);
  const [prayerSourceLabel, setPrayerSourceLabel] = useState<string>('JAKIM PHG06');
  const [isMuslimPrayerAlertsEnabled, setIsMuslimPrayerAlertsEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('camgo_muslim_prayer_alerts') !== 'false';
  });
  const isMuslimPrayerAlertsEnabledRef = useRef<boolean>(isMuslimPrayerAlertsEnabled);
  useEffect(() => {
    isMuslimPrayerAlertsEnabledRef.current = isMuslimPrayerAlertsEnabled;
  }, [isMuslimPrayerAlertsEnabled]);

  const [activePrayerAlert, setActivePrayerAlert] = useState<{
    id: string;
    prayerKey: string;
    prayerName: string;
    timeStr: string;
    time12h: string;
    minsRemaining: number;
    status: 'coming_soon' | 'entered';
    nearestMasjid?: Place | null;
    nearestDistanceKm?: number | null;
    voiceText: string;
  } | null>(null);
  const [nextPrayerInfo, setNextPrayerInfo] = useState<{
    prayerKey: string;
    prayerName: string;
    time12h: string;
    minsRemaining: number;
  } | null>(null);
  const triggeredPrayerKeysRef = useRef<Set<string>>(new Set());

  // Normal Flat 2D Modal for Township Hubs when in Low-Horizon 3D Pitch Mode
  const [selectedTownshipHubModal, setSelectedTownshipHubModal] = useState<{
    township: Township;
    description: string;
    imageUrl: string;
    clinicsOrHospitals: string;
    policeStation: string;
    publicToilet: string;
    gasStation: string;
    placesOfInterest: string[] | string;
    attractionsList: string;
  } | null>(null);

  const [liveCorridorCapsules, setLiveCorridorCapsules] = useState<CoreCorridorCapsule[]>([]);

  const [activeCorridorSheet, setActiveCorridorSheet] = useState<{
    id: string;
    title: string;
    shortTitle: string;
    statusLabel: CoreCorridorStatus;
    metricText: string;
    detailText: string;
    speedKmh: number;
    freeFlowSpeedKmh: number;
    delayMins: number;
    confidence: number;
    probeLabel: 'Live Probe' | 'Estimated (Low Probe)';
    corridorHazards: CamgoHazard[];
    dotColor: string;
    textColor: string;
    badgeBg: string;
    corridorId?: 'simpang-pulai' | 'tapah' | 'sungai-koyan';
    coords: [number, number];
    zoom: number;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapInstanceRef.current?.invalidateSize({ animate: false });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [activeRoute, isCalculatingRoute, selectedPlace, selectedTownshipHubModal, selectedHazardModal, isMapSearchOpen]);

  // Dedicated Map Voice Guidance Language State ('bm' = Bahasa Malaysia, 'en' = English)
  const [mapVoiceLang, setMapVoiceLang] = useState<'bm' | 'en'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('camgo_map_voice_lang');
      if (saved === 'bm' || saved === 'en') return saved;
    }
    return language === 'bm' ? 'bm' : 'en';
  });

  const mapVoiceLangRef = useRef<'bm' | 'en'>(mapVoiceLang);
  useEffect(() => {
    mapVoiceLangRef.current = mapVoiceLang;
  }, [mapVoiceLang]);

  // Sync voice language when global language prop changes to BM
  useEffect(() => {
    if (language === 'bm') {
      setMapVoiceLang('bm');
      mapVoiceLangRef.current = 'bm';
    }
  }, [language]);

  // Helpers to translate navigation maneuvers and directions between EN and BM
  const translateNavInstructionToBm = (text: string): string => {
    if (!text) return '';
    let bm = text.trim();

    // If already in Malay, return directly
    if (/^(belok|terus|di bulatan|tiba di|bertolak|kekal|ikuti|ambil susur)/i.test(bm)) {
      return bm;
    }

    bm = bm.replace(/depart from origin onto\s+/gi, 'Bertolak dari lokasi asal di ');
    bm = bm.replace(/depart onto\s+/gi, 'Bertolak ke ');
    bm = bm.replace(/head\s+(?:north|south|east|west|northeast|northwest|southeast|southwest)?\s*(?:towards|on)?\s+/gi, 'Bergerak ke hadapan menuju ');
    bm = bm.replace(/head towards\s+/gi, 'Bergerak ke hadapan menuju ');
    bm = bm.replace(/make a u-turn/gi, 'Buat pusingan U');
    bm = bm.replace(/turn slight left onto\s+/gi, 'Ambil sedikit ke kiri ke ');
    bm = bm.replace(/turn slight right onto\s+/gi, 'Ambil sedikit ke kanan ke ');
    bm = bm.replace(/turn sharp left onto\s+/gi, 'Belok tajam ke kiri ke ');
    bm = bm.replace(/turn sharp right onto\s+/gi, 'Belok tajam ke kanan ke ');
    bm = bm.replace(/turn left onto\s+/gi, 'Belok kiri ke ');
    bm = bm.replace(/turn right onto\s+/gi, 'Belok kanan ke ');
    bm = bm.replace(/turn left/gi, 'Belok kiri');
    bm = bm.replace(/turn right/gi, 'Belok kanan');
    bm = bm.replace(/keep left/gi, 'Kekal di lorong kiri');
    bm = bm.replace(/keep right/gi, 'Kekal di lorong kanan');
    bm = bm.replace(/continue straight on\s+/gi, 'Terus ke hadapan di ');
    bm = bm.replace(/continue straight/gi, 'Terus ke hadapan');
    bm = bm.replace(/continue onto\s+/gi, 'Teruskan perjalanan ke ');
    bm = bm.replace(/follow\s+/gi, 'Ikuti laluan ');
    bm = bm.replace(/at the roundabout, take exit onto\s+/gi, 'Di bulatan, ambil susur keluar ke ');
    bm = bm.replace(/at roundabout, take exit onto\s+/gi, 'Di bulatan, ambil susur keluar ke ');
    bm = bm.replace(/at the roundabout/gi, 'Di bulatan');
    bm = bm.replace(/at roundabout/gi, 'Di bulatan');
    bm = bm.replace(/take the 1st exit/gi, 'ambil susur keluar pertama');
    bm = bm.replace(/take the 2nd exit/gi, 'ambil susur keluar kedua');
    bm = bm.replace(/take the 3rd exit/gi, 'ambil susur keluar ketiga');
    bm = bm.replace(/take the 4th exit/gi, 'ambil susur keluar keempat');
    bm = bm.replace(/take exit (\d+)/gi, 'ambil susur keluar ke-$1');
    bm = bm.replace(/you have arrived at your destination:?/gi, 'Anda telah tiba di destinasi');
    bm = bm.replace(/you have arrived at\s+/gi, 'Anda telah tiba di ');
    bm = bm.replace(/arrive at destination:?/gi, 'Tiba di destinasi:');
    bm = bm.replace(/arrive at\s+/gi, 'Tiba di ');
    bm = bm.replace(/destination is on the left/gi, 'Destinasi berada di sebelah kiri anda');
    bm = bm.replace(/destination is on the right/gi, 'Destinasi berada di sebelah kanan anda');
    bm = bm.replace(/\bonto\b/gi, 'ke');
    bm = bm.replace(/\bin (\d+)\s*meters?/gi, 'Dalam $1 meter');
    bm = bm.replace(/\bin (\d+(?:\.\d+)?)\s*km/gi, 'Dalam $1 kilometer');

    return bm;
  };

  const translateNavInstructionToEn = (text: string): string => {
    if (!text) return '';
    let en = text.trim();
    en = en.replace(/^Bertolak dari lokasi (?:asal|permulaan) di\s+/gi, 'Depart from origin onto ');
    en = en.replace(/^Bertolak ke\s+/gi, 'Depart onto ');
    en = en.replace(/^Bergerak ke hadapan menuju\s+/gi, 'Head towards ');
    en = en.replace(/^Belok kiri ke\s+/gi, 'Turn left onto ');
    en = en.replace(/^Belok kanan ke\s+/gi, 'Turn right onto ');
    en = en.replace(/^Belok kiri/gi, 'Turn left');
    en = en.replace(/^Belok kanan/gi, 'Turn right');
    en = en.replace(/^Terus di\s+/gi, 'Continue straight on ');
    en = en.replace(/^Terus ke hadapan di\s+/gi, 'Continue straight on ');
    en = en.replace(/^Terus ke hadapan/gi, 'Continue straight');
    en = en.replace(/^Teruskan ke\s+/gi, 'Continue onto ');
    en = en.replace(/^Teruskan perjalanan ke\s+/gi, 'Continue onto ');
    en = en.replace(/^Di bulatan, ambil susur keluar ke\s+/gi, 'At roundabout, take exit onto ');
    en = en.replace(/^Di bulatan/gi, 'At roundabout');
    en = en.replace(/^Tiba di destinasi:?\s*/gi, 'Arrive at destination: ');
    en = en.replace(/^Anda telah tiba di destinasi:?\s*/gi, 'You have arrived at destination: ');
    en = en.replace(/^Anda telah tiba di\s+/gi, 'You have arrived at ');
    en = en.replace(/^Ikuti laluan\s+/gi, 'Follow ');
    en = en.replace(/^Kekal di lorong kiri/gi, 'Keep left');
    en = en.replace(/^Kekal di lorong kanan/gi, 'Keep right');
    return en;
  };

  const getVoiceInstruction = (rawText: string, targetLang: 'bm' | 'en'): string => {
    return targetLang === 'bm'
      ? translateNavInstructionToBm(rawText)
      : translateNavInstructionToEn(rawText);
  };

  // Requirement 3: Async Voice Loading for Android & Mobile Browsers (without clobbering service listeners)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const handleVoicesChanged = () => {
      const voices = voiceLocalizationService.loadVoices();
      if (voices.length > 0) {
        setVoicesLoaded(true);
      }
    };
    const unsubscribe = voiceLocalizationService.subscribe(handleVoicesChanged);
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', handleVoicesChanged);
    }
    handleVoicesChanged();
    return () => {
      unsubscribe();
      if (window.speechSynthesis && typeof window.speechSynthesis.removeEventListener === 'function') {
        window.speechSynthesis.removeEventListener('voiceschanged', handleVoicesChanged);
      }
    };
  }, []);

  // Requirement 1: User Gesture / Audio Unlock (iOS & Android PWA Fix)
  const unlockAudioEngine = (force = false) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (audioUnlockedRef.current && !force) return;
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      const dummy = new SpeechSynthesisUtterance('');
      dummy.volume = 0;
      window.speechSynthesis.speak(dummy);
      audioUnlockedRef.current = true;
    } catch (e) {
      console.warn('[TTS] Audio unlock warning:', e);
    }
  };

  const stopAllVoiceAlerts = () => {
    speechActiveTokenRef.current += 1;
    if (speechTimeoutRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }
    navigationTtsService.stopAudio();
  };

  const togglePwaAudioAlerts = (explicitNext?: boolean) => {
    const nextState = typeof explicitNext === 'boolean' ? explicitNext : !isVoiceNavEnabled;
    setIsVoiceNavEnabled(nextState);
    isAudioAlertsEnabledRef.current = nextState;
    try {
      localStorage.setItem('camgo_pwa_audio_alerts_enabled', String(nextState));
      window.dispatchEvent(new CustomEvent('camgo-audio-alerts-changed', { detail: nextState }));
    } catch {
      // ignore storage restrictions
    }
    if (nextState) {
      unlockAudioEngine(true);
    } else {
      stopAllVoiceAlerts();
    }
  };

  // Independent EV Charging Station Audio Control (does NOT share state with fuel/hazard/general POI mute)
  const toggleEvVoiceAlerts = (explicitNext?: boolean) => {
    const nextState = typeof explicitNext === 'boolean' ? explicitNext : !isEvVoiceAlertEnabled;
    setIsEvVoiceAlertEnabled(nextState);
    isEvVoiceAlertEnabledRef.current = nextState;
    try {
      localStorage.setItem('camgo_ev_voice_alerts_enabled', String(nextState));
    } catch {
      // ignore storage restrictions
    }
    if (nextState) {
      unlockAudioEngine(true);
    }
  };

  const speakEvChargingAlert = (text: string, forcedVoiceLang?: 'bm' | 'en') => {
    if (!isEvVoiceAlertEnabledRef.current || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }
    try {
      speakUtteranceMobileSafe(text, true, forcedVoiceLang);
    } catch (e) {
      console.warn('[EV TTS] Speech synthesis error:', e);
    }
  };

  const speakUtteranceMobileSafe = (
    text: string,
    cancelExisting: boolean,
    forcedVoiceLang?: 'bm' | 'en'
  ) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    const activeVoiceLang = forcedVoiceLang || mapVoiceLangRef.current || 'en';
    const isBm = activeVoiceLang === 'bm';

    const rawVoiceInstruction = getVoiceInstruction(text, activeVoiceLang);
    const processedText = normalizeNavigationText(rawVoiceInstruction, activeVoiceLang);

    speechActiveTokenRef.current += 1;
    const currentToken = speechActiveTokenRef.current;
    if (speechTimeoutRef.current !== null) {
      window.clearTimeout(speechTimeoutRef.current);
      speechTimeoutRef.current = null;
    }

    const dispatchSpeak = () => {
      if (currentToken !== speechActiveTokenRef.current) return;
      try {
        if (synth.paused) {
          synth.resume();
        }
        const utterance = new SpeechSynthesisUtterance(processedText);
        // Strictly bind ms-MY voice (rejecting id-ID Indonesian accents) or English voice
        voiceLocalizationService.configureUtteranceVoice(utterance, activeVoiceLang);
        utterance.rate = isBm ? 0.95 : 1.0;
        utterance.pitch = 1.0;
        synth.speak(utterance);
      } catch (err) {
        console.warn('[TTS] Mobile speech dispatch warning:', err);
      }
    };

    if (cancelExisting && (synth.speaking || synth.pending)) {
      synth.cancel();
      speechTimeoutRef.current = window.setTimeout(dispatchSpeak, 65);
    } else {
      dispatchSpeak();
    }
  };

  const speakInstruction = (
    text: string,
    priority: 'turn' | 'nearby' | 'geofence' = 'turn',
    forcedVoiceLang?: 'bm' | 'en'
  ) => {
    // Check live PWA audio setting before executing speech synthesis
    const pwaAllowed =
      typeof window === 'undefined' ||
      localStorage.getItem('camgo_pwa_audio_alerts_enabled') !== 'false';
    if (!isAudioAlertsEnabledRef.current || !pwaAllowed || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }
    try {
      const now = Date.now();
      if (priority === 'nearby' && now - lastTurnSpeechAtRef.current < 4500) {
        return; // Never interrupt an urgent turn/geofence instruction
      }
      if (priority === 'turn' || priority === 'geofence') {
        lastTurnSpeechAtRef.current = now;
        speakUtteranceMobileSafe(text, true, forcedVoiceLang);
      } else if (!window.speechSynthesis.speaking) {
        speakUtteranceMobileSafe(text, false, forcedVoiceLang);
      }
    } catch (e) {
      console.warn('[TTS] Speech synthesis error:', e);
    }
  };

  const handleSetMapVoiceLang = (lang: 'bm' | 'en') => {
    setMapVoiceLang(lang);
    mapVoiceLangRef.current = lang;
    try {
      localStorage.setItem('camgo_map_voice_lang', lang);
      window.dispatchEvent(new CustomEvent('camgo-map-voice-changed', { detail: lang }));
    } catch {
      // ignore
    }
    unlockAudioEngine(true);
    if (!isAudioAlertsEnabledRef.current) {
      togglePwaAudioAlerts(true);
    }
    const announce =
      lang === 'bm'
        ? 'Panduan suara Bahasa Malaysia diaktifkan'
        : 'English voice guidance activated';
    speakUtteranceMobileSafe(announce, true, lang);
  };

  const toggleMapVoiceLang = () => {
    const nextLang = mapVoiceLang === 'bm' ? 'en' : 'bm';
    handleSetMapVoiceLang(nextLang);
  };

  const isReconcilingTrafficRef = useRef(false);
  const [liveTrafficAlerts, setLiveTrafficAlerts] = useState<TrafficAlert[]>(() =>
    firebaseService.getTrafficAlerts()
  );
  const liveTrafficAlertsRef = useRef<TrafficAlert[]>(liveTrafficAlerts);
  useEffect(() => {
    liveTrafficAlertsRef.current = liveTrafficAlerts;
  }, [liveTrafficAlerts]);

  const [trafficSegments, setTrafficSegments] = useState<TrafficPolylineSegment[]>(() =>
    applyLiveTrafficAlertsToSegments(
      HIGHWAY_TRAFFIC_SEGMENTS.map((seg) => evaluateHistoricalSegmentFlow(seg, new Date())),
      firebaseService.getTrafficAlerts()
    )
  );

  // Listen for external live traffic alert updates (e.g. from TrafficHub refresh or admin edit)
  useEffect(() => {
    const syncAlertsFromStore = () => {
      if (isReconcilingTrafficRef.current) return;
      const stored = firebaseService.getTrafficAlerts();
      if (!areTrafficAlertListsEquivalent(stored, liveTrafficAlertsRef.current)) {
        setLiveTrafficAlerts(stored);
      }
    };
    window.addEventListener('traffic-alerts-updated', syncAlertsFromStore);
    window.addEventListener('storage', syncAlertsFromStore);
    return () => {
      window.removeEventListener('traffic-alerts-updated', syncAlertsFromStore);
      window.removeEventListener('storage', syncAlertsFromStore);
    };
  }, []);

  // Silently fetch fresh live Cameron Highlands road updates via single-flight cached helper
  useEffect(() => {
    let cancelled = false;
    let interval: number;

    const syncLiveRoadUpdates = async () => {
      if (cancelled) return;
      try {
        const data = await fetchLiveTrafficPayload(false);
        if (!cancelled && data?.ok) {
          if (Array.isArray(data?.alerts) && data.alerts.length > 0) {
            setLiveTrafficAlerts(data.alerts as TrafficAlert[]);
            isReconcilingTrafficRef.current = true;
            try {
              firebaseService.replaceTrafficAlerts(data.alerts as TrafficAlert[]);
            } finally {
              isReconcilingTrafficRef.current = false;
            }
          }
          if (Array.isArray(data?.corridorCapsules) && data.corridorCapsules.length > 0) {
            setLiveCorridorCapsules(data.corridorCapsules as CoreCorridorCapsule[]);
            setSyncedCorridorCapsules(data.corridorCapsules as CoreCorridorCapsule[]);
          }
          if (data?.gatewayUpdates && typeof data.gatewayUpdates === 'object') {
            setSyncedGatewayUpdates(data.gatewayUpdates);
          }
        }
      } catch {
        // non-fatal cached fallback
      }
    };

    syncLiveRoadUpdates();
    interval = window.setInterval(syncLiveRoadUpdates, 90_000);
    return () => {
      cancelled = true;
      if (interval) window.clearInterval(interval);
    };
  }, []);

  const getPredictiveTargetDate = (
    profile: 'live' | 'weekend_peak' | 'evening_market' | 'night_clear'
  ): Date => {
    const now = new Date();
    if (profile === 'live') return now;

    const preview = new Date(now);
    if (profile === 'weekend_peak') {
      // Shift to upcoming Saturday 11:30 AM for Peak Highland Traffic Pattern
      const daysUntilSat = (6 - now.getDay() + 7) % 7;
      preview.setDate(now.getDate() + daysUntilSat);
      preview.setHours(11, 30, 0, 0);
    } else if (profile === 'evening_market') {
      // Friday Evening 18:30 Golden Hills / Brinchang Surge
      const daysUntilFri = (5 - now.getDay() + 7) % 7;
      preview.setDate(now.getDate() + daysUntilFri);
      preview.setHours(18, 30, 0, 0);
    } else {
      preview.setHours(23, 30, 0, 0);
    }
    return preview;
  };

  // Enrich highway corridors & rural highland plantation stretches using TomTom Live + /api/traffic-live + Historical Fallback
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const refreshPredictiveFlow = async () => {
      const targetDate = getPredictiveTargetDate(predictiveDepartureProfile);
      const apiKey = predictiveDepartureProfile === 'live' ? getTomTomApiKey() : '';

      const { segments, stats } = await enrichSegmentsWithPredictiveFlow(
        HIGHWAY_TRAFFIC_SEGMENTS,
        targetDate,
        apiKey,
        controller.signal
      );

      if (!isMounted || controller.signal.aborted) return;

      const syncedSegments =
        predictiveDepartureProfile === 'live'
          ? applyLiveTrafficAlertsToSegments(segments, liveTrafficAlerts)
          : segments;

      const syncedAvgSpeed = Math.round(
        syncedSegments.reduce((acc, s) => acc + s.speedKmh, 0) /
          Math.max(1, syncedSegments.length)
      );

      setTrafficSegments(syncedSegments);
      setPredictiveFlowStats({
        ...stats,
        avgSpeedKmh: syncedAvgSpeed,
      });
    };

    refreshPredictiveFlow();
    const interval = window.setInterval(refreshPredictiveFlow, 1000 * 120); // Refresh every 2 mins
    window.addEventListener('tomtom-key-updated', refreshPredictiveFlow);

    return () => {
      isMounted = false;
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener('tomtom-key-updated', refreshPredictiveFlow);
    };
  }, [predictiveDepartureProfile, liveTrafficAlerts]);

  // Real-Time Distance & Mountain Driving Time Calculator (Haversine Formula)
  const calculateDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) *
        Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(1));
  };

  // Exact meter-level Haversine distance for strict geofence proximity alerts
  const calculateDistanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) *
        Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  const formatWalkDuration = (distKm: number, lang: Language): string => {
    const totalMins = Math.max(1, Math.round((distKm / 4.8) * 60));
    if (totalMins < 60) {
      return lang === 'bm' ? `~${totalMins} min jalan kaki` : `~${totalMins} mins walk`;
    }
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return lang === 'bm' ? `~${hrs}j ${mins}m jalan kaki` : `~${hrs}h ${mins}m walk`;
  };

  // Build road-snapped Blue Valley Junction -> Kampung Raja approach leg (no straight-line shortcuts)
  const BLUE_VALLEY_TO_KG_RAJA_LEG: [number, number][] = (() => {
    const bvSeg = HIGHLAND_ROAD_POLYLINES['ft185-blue-valley'] || [];
    const jct = HIGHLAND_JUNCTIONS.blueValleyJunction;
    const jctIdx = bvSeg.findIndex(
      (pt) => Math.abs(pt[0] - jct[0]) < 1e-4 && Math.abs(pt[1] - jct[1]) < 1e-4
    );
    const slice = jctIdx >= 0 ? bvSeg.slice(0, jctIdx + 1) : bvSeg;
    return slice.slice().reverse();
  })();

  const CORRIDOR_POLYLINES: Record<
    string,
    {
      coords: [number, number][];
      color: string;
      name: string;
      routingWaypoints: { lat: number; lng: number }[];
    }
  > = {
    'simpang-pulai': {
      name: 'Simpang Pulai Corridor (FT 185)',
      color: '#10b981',
      coords: joinRoadSegments(
        HIGHLAND_ROAD_POLYLINES['ft185-flatland'],
        HIGHLAND_ROAD_POLYLINES['ft185-pos-slim'],
        BLUE_VALLEY_TO_KG_RAJA_LEG
      ),
      routingWaypoints: [
        { lat: 4.54068, lng: 101.12902 },
        { lat: HIGHLAND_JUNCTIONS.blueValleyJunction[0], lng: HIGHLAND_JUNCTIONS.blueValleyJunction[1] },
        { lat: HIGHLAND_JUNCTIONS.kampungRaja[0], lng: HIGHLAND_JUNCTIONS.kampungRaja[1] },
      ],
    },
    'tapah': {
      name: 'Tapah Corridor (FT 59)',
      color: '#f59e0b',
      coords: joinRoadSegments(
        HIGHLAND_ROAD_POLYLINES['ft59-tapah-lowland'],
        HIGHLAND_ROAD_POLYLINES['ft59-lata-iskandar-approach'],
        HIGHLAND_ROAD_POLYLINES['ft59-lata-iskandar-choke'],
        HIGHLAND_ROAD_POLYLINES['ft59-ascent-ringlet'],
        HIGHLAND_ROAD_POLYLINES['central-ringlet-tanah-rata']
      ),
      routingWaypoints: [
        { lat: 4.20190, lng: 101.26148 },
        { lat: 4.32840, lng: 101.33000 },
        { lat: HIGHLAND_JUNCTIONS.ringlet[0], lng: HIGHLAND_JUNCTIONS.ringlet[1] },
        { lat: HIGHLAND_JUNCTIONS.tanahRata[0], lng: HIGHLAND_JUNCTIONS.tanahRata[1] },
      ],
    },
    'sungai-koyan': {
      name: 'Sungai Koyan / Gua Musang Corridor (FT 102)',
      color: '#06b6d4',
      coords: joinRoadSegments(
        HIGHLAND_ROAD_POLYLINES['ft102-csr-expressway'],
        HIGHLAND_ROAD_POLYLINES['ft102-mountain-sweep'],
        HIGHLAND_ROAD_POLYLINES['central-ringlet-tanah-rata']
      ),
      routingWaypoints: [
        { lat: 4.21563, lng: 101.81469 },
        { lat: 4.35500, lng: 101.52400 },
        { lat: HIGHLAND_JUNCTIONS.lembahBertam[0], lng: HIGHLAND_JUNCTIONS.lembahBertam[1] },
        { lat: HIGHLAND_JUNCTIONS.ringlet[0], lng: HIGHLAND_JUNCTIONS.ringlet[1] },
        { lat: HIGHLAND_JUNCTIONS.tanahRata[0], lng: HIGHLAND_JUNCTIONS.tanahRata[1] },
      ],
    },
    'blue-valley-gua-musang': {
      name: 'Blue Valley – Lojing – Gua Musang (FT 185)',
      color: '#10b981',
      coords: HIGHLAND_ROAD_POLYLINES['ft185-lojing-gua-musang'],
      routingWaypoints: [
        { lat: HIGHLAND_JUNCTIONS.blueValleyJunction[0], lng: HIGHLAND_JUNCTIONS.blueValleyJunction[1] },
        { lat: HIGHLAND_JUNCTIONS.guaMusang[0], lng: HIGHLAND_JUNCTIONS.guaMusang[1] },
      ],
    },
  };

  const fetchLiveCorridorPolyline = async (
    corridorId: string,
    waypoints: { lat: number; lng: number }[]
  ): Promise<[number, number][] | null> => {
    if (waypoints.length < 2) return null;
    if (corridorRouteCacheRef.current[corridorId]) {
      return corridorRouteCacheRef.current[corridorId];
    }

    try {
      const apiKey =
        (typeof window !== 'undefined' ? localStorage.getItem('tomtom_api_key') : '') ||
        (import.meta.env.VITE_TOMTOM_API_KEY as string) ||
        '';
      if (apiKey.trim().length > 10) {
        const locs = waypoints.map((w) => `${w.lat},${w.lng}`).join(':');
        const ttUrl = `https://api.tomtom.com/routing/1/calculateRoute/${locs}/json?key=${encodeURIComponent(apiKey.trim())}&routeType=fastest&travelMode=car`;
        const ttRes = await fetch(ttUrl);
        if (ttRes.ok) {
          const ttData = await ttRes.json();
          const legs: any[] = ttData?.routes?.[0]?.legs || [];
          const pts: [number, number][] = [];
          legs.forEach((leg) => {
            (leg?.points || []).forEach((p: any) => {
              if (Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)) {
                pts.push([p.latitude, p.longitude]);
              }
            });
          });
          if (pts.length > 10) {
            corridorRouteCacheRef.current[corridorId] = pts;
            return pts;
          }
        }
      }
    } catch {
      // Fall through to OSRM live road geometry
    }

    try {
      const coordsQuery = waypoints.map((w) => `${w.lng},${w.lat}`).join(';');
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordsQuery}?overview=full&geometries=geojson`;
      const res = await fetch(osrmUrl);
      if (!res.ok) return null;
      const data = await res.json();
      const raw: [number, number][] = data?.routes?.[0]?.geometry?.coordinates || [];
      if (raw.length > 10) {
        const leafletPts: [number, number][] = raw.map((c) => [c[1], c[0]]);
        corridorRouteCacheRef.current[corridorId] = leafletPts;
        return leafletPts;
      }
    } catch {
      // Retain bundled road-snapped highland polyline
    }
    return null;
  };

  const handleSelectCorridorOnMap = (corridorId: string) => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;
    const requestId = ++corridorRequestIdRef.current;

    if (corridorLayerRef.current) {
      map.removeLayer(corridorLayerRef.current);
      corridorLayerRef.current = null;
    }

    const resolvedKey = CORRIDOR_POLYLINES[corridorId] ? corridorId : 'simpang-pulai';
    const corridorData = CORRIDOR_POLYLINES[resolvedKey];
    if (!corridorData) return;

    const initialCoords = corridorRouteCacheRef.current[resolvedKey] || corridorData.coords;
    const polyline = L.polyline(initialCoords, {
      color: corridorData.color,
      weight: 6,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map);

    corridorLayerRef.current = polyline;

    map.fitBounds(polyline.getBounds(), {
      padding: [50, 50],
      maxZoom: 12,
    });

    if (!corridorRouteCacheRef.current[resolvedKey]) {
      fetchLiveCorridorPolyline(resolvedKey, corridorData.routingWaypoints).then((liveCoords) => {
        if (!liveCoords || corridorRequestIdRef.current !== requestId) return;
        if (!mapInstanceRef.current || !corridorLayerRef.current) return;
        corridorLayerRef.current.setLatLngs(liveCoords);
      });
    }
  };

  // Map Traffic Search & Forecasting Navigation Feature
  const [selectedCorridorId, setSelectedCorridorId] = useState<
    'simpang-pulai' | 'tapah' | 'sungai-koyan'
  >('simpang-pulai');

  const TRAFFIC_NAV_ITEMS: CorridorNavOption[] = [
    {
      id: 'simpang-pulai',
      type: 'corridor' as const,
      corridorId: 'simpang-pulai' as const,
      title: 'Simpang Pulai Corridor (FT 185)',
      subtitle: 'Ipoh / Simpang Pulai -> Pos Slim -> Blue Valley -> Kampung Raja',
      badge: 'FT 185',
      color: 'text-emerald-400',
      coords: [4.5829, 101.3321] as [number, number],
      zoom: 11,
    },
    {
      id: 'tapah',
      type: 'corridor' as const,
      corridorId: 'tapah' as const,
      title: 'Tapah Corridor (FT 59)',
      subtitle: 'Tapah Toll -> Lata Iskandar -> Ringlet (300+ hairpin turns, scenic)',
      badge: 'FT 59',
      color: 'text-amber-400',
      coords: [4.331, 101.328] as [number, number],
      zoom: 11,
    },
    {
      id: 'sungai-koyan',
      type: 'corridor' as const,
      corridorId: 'sungai-koyan' as const,
      title: 'Gua Musang / Sungai Koyan Corridor (FT 102)',
      subtitle: 'Central Spine Road -> Raub / Pos Betau -> Ringlet (High-speed sweeping curves)',
      badge: 'FT 102',
      color: 'text-cyan-400',
      coords: [4.351, 101.528] as [number, number],
      zoom: 11,
    },
    {
      id: 'choke-kea-farm',
      type: 'checkpoint' as const,
      corridorId: 'simpang-pulai' as const,
      title: 'Kea Farm Bottleneck Hotspot',
      subtitle: 'Peak mountain market zone • Expect holiday queues',
      badge: 'Bottleneck',
      color: 'text-rose-400',
      coords: [4.5028, 101.4072] as [number, number],
      zoom: 15,
    },
    {
      id: 'choke-lata-iskandar',
      type: 'checkpoint' as const,
      corridorId: 'tapah' as const,
      title: 'Lata Iskandar Waterfall Pass',
      subtitle: 'FT 59 mountain climb • Hairpin turns & roadside stalls',
      badge: 'Scenic Pass',
      color: 'text-amber-400',
      coords: [4.331, 101.328] as [number, number],
      zoom: 14,
    },
    {
      id: 'origin-kl',
      type: 'origin' as const,
      corridorId: 'simpang-pulai' as const,
      title: 'Kuala Lumpur / Klang Valley (NSE E1)',
      subtitle: 'Travel Northbound via Simpang Pulai (FT 185) or Tapah (FT 59)',
      badge: '~205 km',
      color: 'text-emerald-400',
      coords: [4.542, 101.128] as [number, number],
      zoom: 10,
    },
    {
      id: 'origin-penang',
      type: 'origin' as const,
      corridorId: 'simpang-pulai' as const,
      title: 'Penang / Ipoh (NSE E1 South)',
      subtitle: 'Direct mountain entry via Exit 137 Simpang Pulai',
      badge: '~88-245 km',
      color: 'text-emerald-400',
      coords: [4.542, 101.128] as [number, number],
      zoom: 10,
    },
    {
      id: 'origin-eastcoast',
      type: 'origin' as const,
      corridorId: 'sungai-koyan' as const,
      title: 'East Coast / Gua Musang / Kuantan',
      subtitle: 'Direct connection via FT 102 Central Spine Road',
      badge: 'FT 102',
      color: 'text-cyan-400',
      coords: [4.351, 101.528] as [number, number],
      zoom: 10,
    },
  ];

  const handleSelectPlaceOnMap = (place: Place) => {
    onSelectPlace(place);

    if (mapInstanceRef.current) {
      const defaultCoord = TOWNSHIP_COORDS[place.township] || { lat: 4.475, lng: 101.385 };
      const lat = Number(place.coordinates?.lat);
      const lng = Number(place.coordinates?.lng);
      const validLat = !isNaN(lat) && lat !== 0 ? lat : defaultCoord.lat;
      const validLng = !isNaN(lng) && lng !== 0 ? lng : defaultCoord.lng;

      mapInstanceRef.current.flyTo([validLat, validLng], 16, {
        duration: 1.2,
        easeLinearity: 0.25,
      });
    }
  };

  const handleSelectTrafficNav = (item: CorridorNavOption) => {
    setSelectedCorridorId(item.corridorId);
    handleSelectCorridorOnMap(item.corridorId);

    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo(item.coords, item.zoom, {
        duration: 1.2,
        easeLinearity: 0.25,
      });
    }
  };

  const handleAiSearchSubmit = async (queryText: string): Promise<boolean> => {
    setIsAiSearching(true);
    try {
      const intent = await geminiService.parseSpatialIntent(queryText);
      if (intent && intent.category) {
        const matches = livePlaces.filter(
          (p) =>
            p.category.toLowerCase().includes(intent.category.toLowerCase()) ||
            (p.subCategory && p.subCategory.toLowerCase().includes(intent.category.toLowerCase())) ||
            (p.tags && p.tags.some((t) => t.toLowerCase().includes(intent.category.toLowerCase())))
        );
        if (matches.length > 0) {
          handleSelectPlaceOnMap(matches[0]);
          setIsAiSearching(false);
          return true;
        }
      }
    } catch (err) {
      console.warn('AI search error:', err);
    }
    setIsAiSearching(false);
    return false;
  };

  const handleNavigateGeocodedPin = (res: GeocodingSearchResult) => {
    const tempPlace: Place = {
      id: res.id,
      name: res.name,
      nameBm: res.name,
      category: 'travel_tourism',
      subCategory: 'attractions_sightseeing',
      township: 'Tanah Rata',
      location: res.address,
      description: res.address,
      descriptionBm: res.address,
      operatingHours: { from: '00:00', to: '23:59', isOpen: true, isOpen24Hours: true },
      imageUrl: DEFAULT_PLACE_IMAGE,
      coordinates: { lat: res.lat, lng: res.lon },
      rating: 0,
      reviewsCount: 0,
      elevation: '1,500m',
      tags: ['Search Pin'],
    };
    onSelectPlace(null);
    handleTriggerRoute(tempPlace);
  };

  // Listen for close-traffic-forecaster event to reset map scroll & invalidate map size
  useEffect(() => {
    const handleCloseForecaster = () => {
      if (mapContainerRef.current) {
        const parentScroll = mapContainerRef.current.closest('.overflow-y-auto') || window;
        if ('scrollTo' in parentScroll) {
          parentScroll.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
      if (mapInstanceRef.current) {
        setTimeout(() => {
          mapInstanceRef.current?.invalidateSize();
        }, 100);
      }
    };
    window.addEventListener('close-traffic-forecaster', handleCloseForecaster);
    return () => window.removeEventListener('close-traffic-forecaster', handleCloseForecaster);
  }, []);

  const handleScrollToForecaster = () => {
    window.dispatchEvent(new CustomEvent('open-traffic-forecaster'));
  };

  // Helper to parse OSRM maneuver steps into localized turn-by-turn instructions
  const parseManeuverToInstruction = (step: any, destName: string, lang: Language): { instruction: string; icon: string } => {
    const type = step.maneuver?.type;
    const modifier = step.maneuver?.modifier;
    const roadName = step.name ? step.name : (lang === 'bm' ? 'Jalan Utama' : 'Highland Main Route');

    let icon = '⬆️';
    let text = '';

    if (type === 'depart') {
      icon = '🚗';
      text = lang === 'bm' ? `Bertolak dari lokasi asal di ${roadName}` : `Depart from origin onto ${roadName}`;
    } else if (type === 'turn') {
      if (modifier?.includes('left')) {
        icon = '⬅️';
        text = lang === 'bm' ? `Belok kiri ke ${roadName}` : `Turn left onto ${roadName}`;
      } else if (modifier?.includes('right')) {
        icon = '➡️';
        text = lang === 'bm' ? `Belok kanan ke ${roadName}` : `Turn right onto ${roadName}`;
      } else {
        icon = '↗️';
        text = lang === 'bm' ? `Teruskan ke ${roadName}` : `Continue onto ${roadName}`;
      }
    } else if (type === 'new name' || type === 'continue') {
      icon = '⬆️';
      text = lang === 'bm' ? `Terus di ${roadName}` : `Continue straight on ${roadName}`;
    } else if (type === 'roundabout' || type === 'rotary') {
      icon = '🔄';
      text = lang === 'bm' ? `Di bulatan, ambil susur keluar ke ${roadName}` : `At roundabout, take exit onto ${roadName}`;
    } else if (type === 'arrive') {
      icon = '🏁';
      text = lang === 'bm' ? `Tiba di destinasi: ${destName}` : `Arrive at destination: ${destName}`;
    } else {
      icon = '🧭';
      text = lang === 'bm' ? `Ikuti laluan ${roadName}` : `Follow ${roadName}`;
    }

    return { instruction: text, icon };
  };

  // Smart Predictive TomTom Routing API Fetcher (traffic=true, computeTravelTimeFor=all, departAt, sectionType=traffic)
  const fetchTomTomRoute = async (
    origin: { lat: number; lng: number; name: string },
    destination: { lat: number; lng: number; name: string },
    apiKey: string
  ): Promise<TurnByTurnRoute | null> => {
    const result = await fetchTomTomPredictiveRoute(origin, destination, apiKey, {
      language,
      departAt: getPredictiveTargetDate(predictiveDepartureProfile),
    });
    if (!result) return null;

    return {
      originName: result.originName,
      originCoords: result.originCoords,
      destinationName: result.destinationName,
      destinationCoords: result.destinationCoords,
      distanceKm: result.distanceKm,
      durationMins: result.durationMins,
      historicDurationMins: result.historicDurationMins,
      noTrafficDurationMins: result.noTrafficDurationMins,
      aiAdjustedMins: result.aiAdjustedMins,
      predictiveSource: result.predictiveSource,
      predictiveSummaryNote: result.predictiveSummaryNote,
      steps: result.steps,
      coordinates: result.coordinates,
    };
  };

  // Helper to render polylines, start/destination markers, and auto-fit map bounds
  const renderRouteOnMap = (routeData: TurnByTurnRoute, map: L.Map) => {
    setActiveRoute(routeData);
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setRouteStepsOpen(false); // Auto-minimize steps on mobile to prevent blocking map
    }

    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    } else {
      routeLayerRef.current = L.layerGroup().addTo(map);
    }

    // Origin Start Marker (Subtle Departure Pin — live zoomed-in Car marker sits on vehicle location)
    const originIcon = L.divIcon({
      className: 'route-origin-marker',
      html: `
        <div style="position: relative; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;">
          <div style="width: 14px; height: 14px; border-radius: 9999px; background: #0ea5e9; border: 2.5px solid white; box-shadow: 0 3px 10px rgba(0,0,0,0.55);"></div>
        </div>
      `,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });

    const originMarker = L.marker(routeData.originCoords, { icon: originIcon, zIndexOffset: 880 });
    originMarker.bindTooltip(`Origin: ${routeData.originName}`, { direction: 'top', className: 'text-xs font-bold' });
    routeLayerRef.current.addLayer(originMarker);

    // Destination Marker
    const destIcon = L.divIcon({
      className: 'route-dest-marker',
      html: `
        <div style="position: relative; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center;">
          <div style="position: absolute; inset: -4px; border-radius: 9999px; background: #10b981; opacity: 0.4;" class="animate-ping"></div>
          <div style="width: 28px; height: 28px; border-radius: 9999px; background: #10b981; border: 2.5px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,0.6); z-index: 2;">
            ${buildMarkerSvg('flag', 14, '#ffffff')}
          </div>
        </div>
      `,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    const destMarker = L.marker(routeData.destinationCoords, { icon: destIcon, zIndexOffset: 950 });
    destMarker.bindTooltip(`Destination: ${routeData.destinationName}`, { direction: 'top', className: 'text-xs font-bold' });
    routeLayerRef.current.addLayer(destMarker);

    // Dark casing underlay for contrast
    const underlayCasing = L.polyline(routeData.coordinates, {
      color: '#09090b',
      weight: 10,
      opacity: 0.85,
      lineCap: 'round',
      lineJoin: 'round',
    });
    routeLayerRef.current.addLayer(underlayCasing);

    // Main route polyline (Emerald glow line)
    const routePolyline = L.polyline(routeData.coordinates, {
      color: '#10b981',
      weight: 6,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    });
    routeLayerRef.current.addLayer(routePolyline);

    // Apply Spatial-Temporal Predictive Travel Time Calculation (Historical fallback + Live blend)
    const targetDate = getPredictiveTargetDate(predictiveDepartureProfile);
    if (!routeData.predictiveSummaryNote) {
      const baseSecs = Math.max(60, routeData.durationMins * 60);
      const spatialPred = computePredictiveRouteTravelTime(
        routeData.coordinates,
        baseSecs,
        targetDate
      );
      aiRouteOptimizer
        .getPredictiveETA(
          [routeData.originCoords[0], routeData.originCoords[1]],
          [routeData.destinationCoords[0], routeData.destinationCoords[1]],
          {
            baseDurationSecs: baseSecs,
            coordinates: routeData.coordinates,
            departAt: targetDate,
          }
        )
        .then((adjustedSeconds) => {
          setActiveRoute((prev) =>
            prev
              ? {
                  ...prev,
                  aiAdjustedMins: Math.max(1, Math.round(adjustedSeconds / 60)),
                  historicDurationMins: Math.max(1, Math.round(spatialPred.adjustedDurationSecs / 60)),
                  predictiveSource: prev.predictiveSource || 'historical_predictive',
                  predictiveSummaryNote: prev.predictiveSummaryNote || spatialPred.summaryNote,
                }
              : null
          );
        });
    }

    // Automatically initialize 3D Driver's Perspective (50-65° low-horizon pitch, heading-up & easeTo) when navigation starts
    const initialOrigin = routeData.coordinates[0] || routeData.originCoords;
    const initialNext = routeData.coordinates[1] || routeData.destinationCoords;
    const initialBearing = computeBearingDeg(
      initialOrigin[0],
      initialOrigin[1],
      initialNext[0],
      initialNext[1]
    );
    const initialMetrics = computeUpcomingManeuverMetrics(initialOrigin[0], initialOrigin[1], routeData);
    const maxZoomAllowed = tileLayers[activeMapType]?.maxZoom || 18;
    const initialZoom = computeDynamicDriverZoom(0, initialMetrics.distToTurnM, maxZoomAllowed);
    const initialPitch = computeDynamicDriverPitch(0, initialMetrics.distToTurnM);

    setIs3dDriverMode(true);
    setIsHeadingUpLocked(true);
    setIsAutoFollowEnabled(true);
    setIsNavCardMinimized(false);

    updateVehicleMarkerOnMap(
      initialOrigin[0],
      initialOrigin[1],
      initialBearing,
      0,
      initialMetrics.distToTurnM
    );

    easeTo({
      center: [initialOrigin[0], initialOrigin[1]],
      zoom: initialZoom,
      bearing: initialBearing,
      pitch: initialPitch,
      duration: 900,
    });
  };

  // Pure OSRM JSON Route Fetcher
  const fetchOsrmRoute = async (
    origin: { lat: number; lng: number; name: string },
    destination: { lat: number; lng: number; name: string }
  ): Promise<TurnByTurnRoute | null> => {
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(osrmUrl);
      if (!res.ok) throw new Error('OSRM routing service unavailable');
      const data = await res.json();

      if (!data.routes || data.routes.length === 0) {
        throw new Error('No driving route found between origin and destination');
      }

      const route = data.routes[0];
      const rawCoords: [number, number][] = route.geometry.coordinates;
      const leafletCoords: [number, number][] = rawCoords.map((c) => [c[1], c[0]]);

      const distanceKm = Number((route.distance / 1000).toFixed(1));
      const durationMins = Math.round(route.duration / 60);

      const rawSteps = route.legs?.[0]?.steps || [];
      const steps: RouteStep[] = rawSteps.map((s: any) => {
        const parsed = parseManeuverToInstruction(s, destination.name, language);
        return {
          instruction: parsed.instruction,
          distanceMeters: Math.round(s.distance),
          durationSecs: Math.round(s.duration),
          icon: parsed.icon,
        };
      });

      return {
        originName: origin.name,
        originCoords: [origin.lat, origin.lng],
        destinationName: destination.name,
        destinationCoords: [destination.lat, destination.lng],
        distanceKm,
        durationMins,
        steps,
        coordinates: leafletCoords,
      };
    } catch (err) {
      console.warn('[InteractiveMap] OSRM Route fetch error:', err);
      return null;
    }
  };

  // Main Route Calculation Logic (TomTom Routing API with OSRM fallback)
  const calculateAndRenderRoute = async (
    origin: { lat: number; lng: number; name: string },
    destination: { lat: number; lng: number; name: string }
  ) => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    setIsCalculatingRoute(true);
    setRouteError(null);

    // Ensure old routing controls/layers are properly cleared
    if (routingControlRef.current) {
      try {
        map.removeControl(routingControlRef.current);
      } catch (e) {
        // ignore
      }
      routingControlRef.current = null;
    }

    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    } else {
      routeLayerRef.current = L.layerGroup().addTo(map);
    }

    try {
      // 1. Try TomTom Routing API if API key is available
      const apiKey = localStorage.getItem('tomtom_api_key') || (import.meta.env.VITE_TOMTOM_API_KEY as string) || '';
      if (apiKey.trim()) {
        const tomTomRoute = await fetchTomTomRoute(origin, destination, apiKey);
        if (tomTomRoute) {
          renderRouteOnMap(tomTomRoute, map);
          setIsCalculatingRoute(false);
          return;
        }
      }

      // 2. Fallback: OSRM Routing API
      const osrmRoute = await fetchOsrmRoute(origin, destination);
      if (osrmRoute) {
        renderRouteOnMap(osrmRoute, map);
        setIsCalculatingRoute(false);
        return;
      }

      // 3. Do NOT draw fake straight-line roads across mountain terrain when offline/unavailable
      setRouteError(
        language === 'bm'
          ? 'Tidak dapat memuatkan laluan jalan sebenar buat masa ini. Sila cuba semula apabila sambungan tersedia.'
          : 'Unable to load road-snapped route geometry right now. Please retry when your connection is available.'
      );
    } catch (err: any) {
      console.warn('[InteractiveMap] Route fetch error:', err);
      setRouteError(err.message || 'Unable to calculate road-snapped route.');
    } finally {
      setIsCalculatingRoute(false);
    }
  };

  const pendingRouteTargetRef = useRef<Place | null>(null);

  // Geographic Forward Bearing Calculation (0-360°)
  const computeBearingDeg = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
    const x =
      Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
      Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  // Shortest-Angle Unwrapping for Smooth 3D Heading-Up Rotation (prevents 355° -> 5° spin-back)
  const updateSmoothHeading = (rawHeading: number) => {
    if (typeof rawHeading !== 'number' || isNaN(rawHeading)) return;
    const normalizedTarget = ((rawHeading % 360) + 360) % 360;
    const prevMod = ((continuousHeadingRef.current % 360) + 360) % 360;
    const delta = ((normalizedTarget - prevMod + 540) % 360) - 180;
    continuousHeadingRef.current += delta;
    setCurrentHeading(normalizedTarget);
    setSmoothedContinuousHeading(continuousHeadingRef.current);
  };

  // Dynamic Low-Horizon Camera Pitch strictly clamped between 50° and 65° for Driver's Perspective
  const computeDynamicDriverPitch = (
    speedKmh: number,
    distToNextTurnMeters: number | null
  ): number => {
    let targetPitch = DRIVER_CAMERA_DEFAULT_PITCH;
    if (distToNextTurnMeters !== null && distToNextTurnMeters <= 150) {
      targetPitch = 52; // Slightly steeper 52° for tight intersection clarity
    } else if (speedKmh >= 60) {
      targetPitch = 63; // Deeper 63° low-horizon forward perspective on fast stretches
    } else if (speedKmh >= 35) {
      targetPitch = 59;
    } else {
      targetPitch = 55;
    }
    return Math.min(DRIVER_CAMERA_MAX_PITCH, Math.max(DRIVER_CAMERA_MIN_PITCH, targetPitch));
  };

  // Dynamic Zoom Scaling based on Vehicle Speed & Upcoming Maneuver Distance (zoomed-in around car marker)
  const computeDynamicDriverZoom = (
    speedKmh: number,
    distToNextTurnMeters: number | null,
    maxTileZoom: number
  ): number => {
    let distZoom: number | null = null;
    if (distToNextTurnMeters !== null) {
      if (distToNextTurnMeters <= 120) distZoom = 19.0;
      else if (distToNextTurnMeters <= 280) distZoom = 18.5;
      else if (distToNextTurnMeters <= 550) distZoom = 18.0;
    }

    let speedZoom = 18.25;
    if (speedKmh >= 75) speedZoom = 16.75;
    else if (speedKmh >= 55) speedZoom = 17.25;
    else if (speedKmh >= 35) speedZoom = 17.75;
    else if (speedKmh >= 15) speedZoom = 18.25;
    else speedZoom = 18.75;

    const target = distZoom !== null ? Math.max(speedZoom, distZoom) : speedZoom;
    return Math.min(maxTileZoom, Number((Math.round(target * 4) / 4).toFixed(2)));
  };

  // Smooth Camera Transition Updater: easeTo({ center, zoom, bearing, pitch, duration })
  const easeTo = (options: {
    center?: [number, number];
    zoom?: number;
    bearing?: number;
    pitch?: number;
    duration?: number;
  }) => {
    const durationMs = Math.max(250, options.duration ?? 700);
    setCameraTransitionMs(durationMs);

    if (typeof options.bearing === 'number' && !isNaN(options.bearing)) {
      updateSmoothHeading(options.bearing);
    }

    if (typeof options.pitch === 'number' && !isNaN(options.pitch)) {
      const clamped = Math.min(DRIVER_CAMERA_MAX_PITCH, Math.max(DRIVER_CAMERA_MIN_PITCH, options.pitch));
      setCameraPitch(clamped);
    }

    const map = mapInstanceRef.current;
    if (!map) return;

    const targetCenter = options.center ?? [map.getCenter().lat, map.getCenter().lng];
    const currentZoom = map.getZoom();
    const shouldAdjustZoom =
      typeof options.zoom === 'number' &&
      !isNaN(options.zoom) &&
      Math.abs(options.zoom - currentZoom) >= 0.15;
    const targetZoom = shouldAdjustZoom ? (options.zoom as number) : currentZoom;

    lastAppliedZoomRef.current = targetZoom;
    setDynamicZoomLevel(targetZoom);

    if (!shouldAdjustZoom) {
      map.panTo(targetCenter, {
        animate: true,
        duration: durationMs / 1000,
        easeLinearity: 0.18,
      });
    } else {
      map.setView(targetCenter, targetZoom, {
        animate: true,
        duration: durationMs / 1000,
        easeLinearity: 0.18,
      });
    }
  };

  // Estimate upcoming turn/maneuver distance along route coordinates
  const computeUpcomingManeuverMetrics = (
    lat: number,
    lng: number,
    route: TurnByTurnRoute | null
  ): { distToTurnM: number | null; segmentBearing: number | null } => {
    if (!route || !route.coordinates || route.coordinates.length < 2) {
      return { distToTurnM: null, segmentBearing: null };
    }
    const coords = route.coordinates;
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = calculateDistanceKm(lat, lng, coords[i][0], coords[i][1]);
      if (d < bestDist) {
        bestDist = d;
        nearestIdx = i;
      }
    }
    const nextIdx = Math.min(coords.length - 1, nearestIdx + 1);
    const prevIdx = Math.max(0, nextIdx - 1);
    const segmentBearing =
      coords[prevIdx][0] !== coords[nextIdx][0] || coords[prevIdx][1] !== coords[nextIdx][1]
        ? computeBearingDeg(coords[prevIdx][0], coords[prevIdx][1], coords[nextIdx][0], coords[nextIdx][1])
        : null;

    // Look ahead for a significant bend (>= 28°) to measure upcoming maneuver distance
    let cumulativeKm = 0;
    let baseBearing = segmentBearing;
    for (let j = nearestIdx; j < coords.length - 2; j++) {
      cumulativeKm += calculateDistanceKm(coords[j][0], coords[j][1], coords[j + 1][0], coords[j + 1][1]);
      const aheadBearing = computeBearingDeg(coords[j + 1][0], coords[j + 1][1], coords[j + 2][0], coords[j + 2][1]);
      if (baseBearing !== null) {
        const angleDiff = Math.abs(((aheadBearing - baseBearing + 540) % 360) - 180);
        if (angleDiff >= 28) {
          return { distToTurnM: Math.round(cumulativeKm * 1000), segmentBearing };
        }
      }
      baseBearing = aheadBearing;
      if (cumulativeKm > 1.2) break;
    }

    const distToEndM = Math.round(
      calculateDistanceKm(lat, lng, route.destinationCoords[0], route.destinationCoords[1]) * 1000
    );
    return { distToTurnM: distToEndM <= 650 ? distToEndM : null, segmentBearing };
  };

  // Zoomed-in Top-Down Car Vehicle Marker with smooth rotation, heading-up tracking & camera follow
  const updateVehicleMarkerOnMap = (
    lat: number,
    lng: number,
    heading: number = 0,
    speedKmh: number = 0,
    distToTurnM: number | null = null
  ) => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    updateSmoothHeading(heading);
    setVehicleSpeedKmh(Math.round(speedKmh));
    setNextManeuverDistM(distToTurnM);

    const rotationStyle = `transform: rotate(${heading}deg); transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);`;

    const vehicleHtml = `
      <div style="position: relative; width: 62px; height: 62px; display: flex; align-items: center; justify-content: center;">
        <div style="position: absolute; inset: -2px; border-radius: 9999px; background: rgba(16, 185, 129, 0.28);" class="animate-ping"></div>
        <div style="position: absolute; width: 54px; height: 54px; border-radius: 9999px; background: radial-gradient(circle, rgba(14,165,233,0.38) 0%, rgba(14,165,233,0) 72%);"></div>
        <div style="${rotationStyle} width: 50px; height: 50px; border-radius: 9999px; background: rgba(15, 23, 42, 0.9); border: 2.5px solid #38bdf8; display: flex; align-items: center; justify-content: center; box-shadow: 0 8px 24px rgba(0,0,0,0.75); z-index: 10;">
          <svg width="34" height="34" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <!-- Subtle forward headlight cone -->
            <path d="M21 10L15 2H49L43 10H21Z" fill="rgba(253, 224, 71, 0.32)"/>
            <!-- Wheels -->
            <rect x="14" y="15" width="5" height="10" rx="2" fill="#0f172a" stroke="#475569" stroke-width="1"/>
            <rect x="45" y="15" width="5" height="10" rx="2" fill="#0f172a" stroke="#475569" stroke-width="1"/>
            <rect x="14" y="40" width="5" height="10" rx="2" fill="#0f172a" stroke="#475569" stroke-width="1"/>
            <rect x="45" y="40" width="5" height="10" rx="2" fill="#0f172a" stroke="#475569" stroke-width="1"/>
            <!-- Side Mirrors -->
            <path d="M17 24L12.5 26V28.5L17 27.5V24Z" fill="#0284c7"/>
            <path d="M47 24L51.5 26V28.5L47 27.5V24Z" fill="#0284c7"/>
            <!-- Car Body Chassis -->
            <rect x="17" y="9" width="30" height="46" rx="9" fill="#0ea5e9" stroke="#ffffff" stroke-width="2.2"/>
            <!-- Hood lines -->
            <path d="M23 12V20M41 12V20" stroke="#7dd3fc" stroke-width="1.4" stroke-linecap="round"/>
            <!-- Front Windshield -->
            <path d="M20.5 21.5C21.5 18.5 42.5 18.5 43.5 21.5L41.5 29H22.5L20.5 21.5Z" fill="#0f172a" stroke="#bae6fd" stroke-width="1.2"/>
            <!-- Panoramic Roof -->
            <rect x="22" y="29" width="20" height="14" rx="3" fill="#0284c7" stroke="#e0f2fe" stroke-width="1.2"/>
            <!-- Rear Window -->
            <path d="M22.5 43H41.5L43 49.5C41 51.5 23 51.5 21 49.5L22.5 43Z" fill="#0f172a"/>
            <!-- Headlights -->
            <rect x="20" y="9.5" width="5" height="2.6" rx="1" fill="#fef08a"/>
            <rect x="39" y="9.5" width="5" height="2.6" rx="1" fill="#fef08a"/>
            <!-- Tail Lights -->
            <rect x="20" y="52.2" width="5.5" height="2.4" rx="1" fill="#f43f5e"/>
            <rect x="38.5" y="52.2" width="5.5" height="2.4" rx="1" fill="#f43f5e"/>
          </svg>
        </div>
      </div>
    `;

    const vehicleIcon = L.divIcon({
      className: 'live-vehicle-puck-marker',
      html: vehicleHtml,
      iconSize: [62, 62],
      iconAnchor: [31, 31],
    });

    if (vehicleMarkerRef.current) {
      vehicleMarkerRef.current.setLatLng([lat, lng]);
      vehicleMarkerRef.current.setIcon(vehicleIcon);
    } else {
      vehicleMarkerRef.current = L.marker([lat, lng], {
        icon: vehicleIcon,
        zIndexOffset: 1250,
      }).addTo(map);

      vehicleMarkerRef.current.bindTooltip(
        language === 'bm' ? 'Kereta Anda (Navigasi Langsung)' : 'Your Car (Live Navigation)',
        { direction: 'top', className: 'text-xs font-bold' }
      );
    }

    // Smooth Camera Updater via easeTo() on GPS position or heading update
    if (isAutoFollowEnabledRef.current) {
      const maxZoomAllowed = tileLayers[activeMapType]?.maxZoom || 18;
      const targetZoom = computeDynamicDriverZoom(speedKmh, distToTurnM, maxZoomAllowed);
      const targetPitch = computeDynamicDriverPitch(speedKmh, distToTurnM);

      easeTo({
        center: [lat, lng],
        zoom: targetZoom,
        bearing: heading,
        pitch: is3dDriverModeRef.current ? targetPitch : DRIVER_CAMERA_DEFAULT_PITCH,
        duration: 620,
      });
    }
  };

  // Requirement 1: Continuous Geolocation Tracking (watchPosition)
  const startLiveGpsTracking = () => {
    if (!navigator.geolocation) return;

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    setIsTrackingLive(true);
    setIsAutoFollowEnabled(true);

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        if (isSimulatingDriveRef.current) return; // Don't fight active drive simulator
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const speed = (pos.coords.speed || 0) * 3.6; // Convert m/s to km/h

        const currentRoute = activeRouteRef.current;
        const routeMetrics = computeUpcomingManeuverMetrics(lat, lng, currentRoute);
        let resolvedHeading =
          typeof pos.coords.heading === 'number' && !isNaN(pos.coords.heading) && speed > 1.5
            ? pos.coords.heading
            : null;

        if (resolvedHeading === null && lastGpsPointRef.current) {
          const movedKm = calculateDistanceKm(
            lastGpsPointRef.current.lat,
            lastGpsPointRef.current.lng,
            lat,
            lng
          );
          if (movedKm >= 0.004) {
            resolvedHeading = computeBearingDeg(
              lastGpsPointRef.current.lat,
              lastGpsPointRef.current.lng,
              lat,
              lng
            );
          }
        }
        if (resolvedHeading === null && routeMetrics.segmentBearing !== null) {
          resolvedHeading = routeMetrics.segmentBearing;
        }
        lastGpsPointRef.current = { lat, lng };

        setUserGpsCoords({ lat, lng });
        updateVehicleMarkerOnMap(
          lat,
          lng,
          resolvedHeading ?? currentHeading,
          speed,
          routeMetrics.distToTurnM
        );
        evaluateProximityGeofences(lat, lng);
        evaluateEvChargingProximity(lat, lng);

        // AI Telemetry Monitoring
        const anomaly = await telemetryMonitor.processPacket({
          userId: 'local-user',
          lat,
          lng,
          speed,
          timestamp: Date.now()
        });

        if (anomaly) {
          setActiveTelemetryAlert({
            type: anomaly.type,
            message: anomaly.message,
            severity: anomaly.severity
          });
          setTimeout(() => setActiveTelemetryAlert(null), 10000);
        }

        // Turn-by-turn Proximity check (within 45 meters) & TTS voice engine
        if (currentRoute && currentRoute.steps && currentRoute.steps.length > 0) {
          currentRoute.steps.forEach((step, idx) => {
            if (spokenStepsMapRef.current[idx]) return;
            const targetCoord = currentRoute.coordinates[Math.min(idx * 3, currentRoute.coordinates.length - 1)] || currentRoute.destinationCoords;
            const distKm = calculateDistanceKm(lat, lng, targetCoord[0], targetCoord[1]);
            const distMeters = distKm * 1000;
            if (distMeters <= 45) {
              spokenStepsMapRef.current[idx] = true;
              speakInstruction(step.instruction, 'turn');
            }
          });
        }
      },
      (err) => {
        console.warn('[InteractiveMap] Live GPS watchPosition warning:', err);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );

    watchIdRef.current = watchId;
  };

  // Stop Simulated Drive Helper
  const stopSimulatedDrive = () => {
    if (simIntervalRef.current !== null) {
      window.clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
    setIsSimulatingDrive(false);
  };

  // Interactive 3D Drive Simulator along active route for previewing 45-65° pitch, heading-up & dynamic zoom
  const handleToggleSimulateDrive = () => {
    unlockAudioEngine(true);
    if (isSimulatingDrive) {
      stopSimulatedDrive();
      return;
    }
    if (!activeRoute || activeRoute.coordinates.length < 2) return;

    resetTripLegGeofences();
    setIs3dDriverMode(true);
    setIsHeadingUpLocked(true);
    setIsAutoFollowEnabled(true);
    setIsNavigationPaused(false);
    setIsSimulatingDrive(true);
    simProgressIdxRef.current = 0;

    const coords = activeRoute.coordinates;
    const stepStride = Math.max(1, Math.floor(coords.length / 110));

    const advanceFrame = () => {
      const idx = simProgressIdxRef.current;
      if (idx >= coords.length - 1) {
        stopSimulatedDrive();
        speakInstruction(
          mapVoiceLangRef.current === 'bm' || language === 'bm'
            ? `Anda telah tiba di destinasi ${activeRoute.destinationName}`
            : `You have arrived at ${activeRoute.destinationName}`,
          'turn'
        );
        return;
      }

      const nextIdx = Math.min(coords.length - 1, idx + stepStride);
      const [lat1, lng1] = coords[idx];
      const [lat2, lng2] = coords[nextIdx];
      const bearing = computeBearingDeg(lat1, lng1, lat2, lng2);
      const metrics = computeUpcomingManeuverMetrics(lat1, lng1, activeRoute);

      // Simulate realistic speed: slow down on sharp upcoming bends, faster on straight highways
      const simSpeed =
        metrics.distToTurnM !== null && metrics.distToTurnM <= 140
          ? 24
          : metrics.distToTurnM !== null && metrics.distToTurnM <= 320
          ? 38
          : 68;

      setUserGpsCoords({ lat: lat1, lng: lng1 });
      updateVehicleMarkerOnMap(lat1, lng1, bearing, simSpeed, metrics.distToTurnM);
      evaluateProximityGeofences(lat1, lng1);
      evaluateEvChargingProximity(lat1, lng1);

      simProgressIdxRef.current = nextIdx;
    };

    advanceFrame();
    simIntervalRef.current = window.setInterval(advanceFrame, 650);
  };

  // Lifecycle Cleanup
  const stopLiveGpsTracking = () => {
    stopSimulatedDrive();
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTrackingLive(false);
    if (vehicleMarkerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(vehicleMarkerRef.current);
      vehicleMarkerRef.current = null;
    }
  };

  // Start, Stop, Resume Navigation Handlers (Automatic 50-65° pitch, heading-up & smooth easeTo)
  const handleStartNavigation = () => {
    unlockAudioEngine(true);
    resetTripLegGeofences();
    setIsNavigationPaused(false);
    setIs3dDriverMode(true);
    setIsHeadingUpLocked(true);
    setIsAutoFollowEnabled(true);
    setIsNavCardMinimized(false);
    startLiveGpsTracking();
    if (mapInstanceRef.current) {
      const targetLat = userGpsCoords?.lat || activeRoute?.originCoords[0] || 4.4715;
      const targetLng = userGpsCoords?.lng || activeRoute?.originCoords[1] || 101.3805;
      const initialMetrics = computeUpcomingManeuverMetrics(targetLat, targetLng, activeRoute);
      const targetZoom = computeDynamicDriverZoom(
        vehicleSpeedKmh,
        initialMetrics.distToTurnM,
        tileLayers[activeMapType]?.maxZoom || 18
      );
      const targetPitch = computeDynamicDriverPitch(vehicleSpeedKmh, initialMetrics.distToTurnM);
      easeTo({
        center: [targetLat, targetLng],
        zoom: targetZoom,
        bearing: initialMetrics.segmentBearing ?? currentHeading,
        pitch: targetPitch,
        duration: 950,
      });
    }
  };

  const handleStopNavigation = () => {
    setIsNavigationPaused(true);
    stopLiveGpsTracking();
  };

  const handleResumeNavigation = () => {
    unlockAudioEngine(true);
    setIsNavigationPaused(false);
    setIs3dDriverMode(true);
    setIsHeadingUpLocked(true);
    setIsAutoFollowEnabled(true);
    startLiveGpsTracking();
    if (mapInstanceRef.current && userGpsCoords) {
      const metrics = computeUpcomingManeuverMetrics(userGpsCoords.lat, userGpsCoords.lng, activeRoute);
      const targetZoom = computeDynamicDriverZoom(
        vehicleSpeedKmh,
        metrics.distToTurnM,
        tileLayers[activeMapType]?.maxZoom || 18
      );
      const targetPitch = computeDynamicDriverPitch(vehicleSpeedKmh, metrics.distToTurnM);
      easeTo({
        center: [userGpsCoords.lat, userGpsCoords.lng],
        zoom: targetZoom,
        bearing: metrics.segmentBearing ?? currentHeading,
        pitch: targetPitch,
        duration: 850,
      });
    }
  };

  // Trigger route calculation with GPS acquisition or Gateway Fallback & enter 3D Driver Perspective
  const handleTriggerRoute = (destinationPlace: Place) => {
    if (!destinationPlace) return;
    unlockAudioEngine(true);
    resetTripLegGeofences();
    setIs3dDriverMode(true);
    setIsHeadingUpLocked(true);
    setIsAutoFollowEnabled(true);

    if (!mapInstanceRef.current) {
      pendingRouteTargetRef.current = destinationPlace;
      setIsCalculatingRoute(true);
      return;
    }

    const destLat = Number(destinationPlace.coordinates?.lat || 4.49);
    const destLng = Number(destinationPlace.coordinates?.lng || 101.39);

    setIsCalculatingRoute(true);

    // Start live continuous GPS tracking (watchPosition)
    startLiveGpsTracking();

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const userLat = pos.coords.latitude;
          const userLng = pos.coords.longitude;
          setUserGpsCoords({ lat: userLat, lng: userLng });
          updateSmoothHeading(computeBearingDeg(userLat, userLng, destLat, destLng));
          calculateAndRenderRoute(
            { lat: userLat, lng: userLng, name: language === 'bm' ? 'Lokasi GPS Semasa Anda' : 'Your Current GPS Location' },
            { lat: destLat, lng: destLng, name: destinationPlace.name }
          );
        },
        (err) => {
          console.warn('GPS denied or timeout, using local Cameron Highlands fallback:', err);
          const orig = userGpsCoords || { lat: 4.4715, lng: 101.3805 }; // Tanah Rata township center
          updateSmoothHeading(computeBearingDeg(orig.lat, orig.lng, destLat, destLng));
          calculateAndRenderRoute(
            { lat: orig.lat, lng: orig.lng, name: language === 'bm' ? 'Pusat Tanah Rata' : 'Tanah Rata Town Center' },
            { lat: destLat, lng: destLng, name: destinationPlace.name }
          );
        },
        { timeout: 7000, enableHighAccuracy: true }
      );
    } else {
      const orig = userGpsCoords || { lat: 4.4715, lng: 101.3805 };
      updateSmoothHeading(computeBearingDeg(orig.lat, orig.lng, destLat, destLng));
      calculateAndRenderRoute(
        { lat: orig.lat, lng: orig.lng, name: language === 'bm' ? 'Pusat Tanah Rata' : 'Tanah Rata Town Center' },
        { lat: destLat, lng: destLng, name: destinationPlace.name }
      );
    }
  };

  const handleClearRoute = () => {
    stopAllVoiceAlerts();
    setActiveRoute(null);
    setRouteError(null);
    setIs3dDriverMode(false);
    setCameraPitch(DRIVER_CAMERA_DEFAULT_PITCH);
    setIsNavCardMinimized(false);
    setNextManeuverDistM(null);
    setVehicleSpeedKmh(0);
    resetTripLegGeofences();
    stopLiveGpsTracking();

    if (routingControlRef.current && mapInstanceRef.current) {
      try {
        mapInstanceRef.current.removeControl(routingControlRef.current);
      } catch (e) {
        // ignore
      }
      routingControlRef.current = null;
    }
    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    }
  };

  // Sync originCoords and destinationCoords props when passed dynamically
  useEffect(() => {
    if (destinationCoords) {
      const origLat = originCoords?.lat ?? userGpsCoords?.lat ?? 4.4715;
      const origLng = originCoords?.lng ?? userGpsCoords?.lng ?? 101.3805;
      const origName = originCoords?.name || (userGpsCoords ? (language === 'bm' ? 'Lokasi GPS Anda' : 'Your GPS Location') : 'Tanah Rata Town Center');
      const dest = {
        lat: destinationCoords.lat,
        lng: destinationCoords.lng,
        name: destinationCoords.name || 'Selected Destination',
      };
      calculateAndRenderRoute(
        { lat: origLat, lng: origLng, name: origName },
        dest
      );
    }
  }, [originCoords, destinationCoords, userGpsCoords]);

  // Requirement 4: Ensure route layers, markers, and watchPosition tracking are cleaned up on unmount
  useEffect(() => {
    // Attempt silent initial GPS acquisition if permitted
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {
          // ignore unprompted or denied
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
      );
    }

    return () => {
      stopAllVoiceAlerts();
      stopLiveGpsTracking();

      if (geofenceBannerTimerRef.current !== null) {
        window.clearTimeout(geofenceBannerTimerRef.current);
        geofenceBannerTimerRef.current = null;
      }

      if (userLocationMarkerRef.current && mapInstanceRef.current) {
        try {
          mapInstanceRef.current.removeLayer(userLocationMarkerRef.current);
        } catch (e) {
          // ignore
        }
        userLocationMarkerRef.current = null;
      }

      if (routingControlRef.current && mapInstanceRef.current) {
        try {
          mapInstanceRef.current.removeControl(routingControlRef.current);
        } catch (e) {
          // ignore
        }
        routingControlRef.current = null;
      }
      if (routeLayerRef.current) {
        routeLayerRef.current.clearLayers();
        routeLayerRef.current.remove();
        routeLayerRef.current = null;
      }
    };
  }, []);

  // Listen for open-navigation-prompt or trigger-route-to-place events
  useEffect(() => {
    const handleNavPrompt = (e: any) => {
      if (e?.detail) {
        handleTriggerRoute(e.detail);
      }
    };
    window.addEventListener('open-navigation-prompt', handleNavPrompt as EventListener);
    window.addEventListener('trigger-route-to-place', handleNavPrompt as EventListener);
    return () => {
      window.removeEventListener('open-navigation-prompt', handleNavPrompt as EventListener);
      window.removeEventListener('trigger-route-to-place', handleNavPrompt as EventListener);
    };
  }, [language]);

  // Center of Cameron Highlands (Tanah Rata / Brinchang central valley)
  const defaultCenter: [number, number] = [4.475, 101.385];

  // Tile layer providers
  const tileLayers = {
    osm: {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    },
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye',
      maxZoom: 18,
    },
    terrain: {
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap',
      maxZoom: 17,
    },
  };

  // Sync external filters if props change
  useEffect(() => {
    if (filterCategory) setActiveCategory(filterCategory);
  }, [filterCategory]);

  useEffect(() => {
    if (filterTownship) setActiveTownship(filterTownship);
  }, [filterTownship]);

  // Township Hub Coordinates for all townships
  const TOWNSHIP_HUBS_DATA: Record<Township, { lat: number; lng: number }> = {
    'Ringlet': { lat: 4.4147, lng: 101.3820 },
    'Bertam Valley': { lat: 4.4178, lng: 101.3985 },
    'Habu': { lat: 4.4518, lng: 101.3852 },
    'Tanah Rata': { lat: 4.4715, lng: 101.3805 },
    'Brinchang': { lat: 4.4905, lng: 101.3892 },
    'Kea Farm': { lat: 4.5028, lng: 101.4072 },
    'Tringkap': { lat: 4.5126, lng: 101.4258 },
    'Kuala Terla': { lat: 4.5458, lng: 101.4172 },
    'Kampung Raja': { lat: 4.5683, lng: 101.4087 },
    'Blue Valley': { lat: 4.5888, lng: 101.4215 },
  };

  // Reusable Township Hubs Rendering Logic (Priority-based to prevent label collisions on mobile/low zoom)
  const renderTownshipHubMarkers = (map: L.Map) => {
    if (!townshipLayerRef.current) {
      townshipLayerRef.current = L.layerGroup().addTo(map);
    } else {
      townshipLayerRef.current.clearLayers();
    }

    const hubs = firebaseService.getTownshipHubs();
    const currentZoom = map.getZoom();
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;

    const PRIMARY_HUBS = new Set<Township>(['Tanah Rata', 'Brinchang', 'Ringlet', 'Kampung Raja']);
    const SECONDARY_HUBS = new Set<Township>(['Kea Farm', 'Tringkap']);

    const orderedEntries = (Object.entries(TOWNSHIP_HUBS_DATA) as Array<[Township, { lat: number; lng: number }]>).sort(
      ([a], [b]) => {
        const rank = (t: Township) => (PRIMARY_HUBS.has(t) ? 0 : SECONDARY_HUBS.has(t) ? 1 : 2);
        return rank(a) - rank(b);
      }
    );

    const placedPillPoints: L.Point[] = [];
    const minDx = isMobileViewport ? 90 : 114;
    const minDy = isMobileViewport ? 28 : 32;

    orderedEntries.forEach(([townshipName, coords]) => {
      const customHub = hubs[townshipName];
      const defaultPortal = TOWNSHIP_PORTALS.find((t) => t.name === townshipName);

      const hubInfo = {
        township: townshipName as Township,
        description:
          customHub?.description ||
          defaultPortal?.description ||
          `${townshipName} is a major vibrant hub in Cameron Highlands featuring cool mountain air, scenic views, local farming, and visitor amenities.`,
        imageUrl:
          customHub?.imageUrl ||
          defaultPortal?.imageUrl ||
          'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=1200&q=80',
        clinicsOrHospitals:
          customHub?.clinicsOrHospitals ||
          defaultPortal?.hospital ||
          'Sultanah Hajah Kalsom Hospital & local 24/7 clinics',
        policeStation:
          customHub?.policeStation ||
          defaultPortal?.police ||
          `Balai Polis ${townshipName}`,
        publicToilet:
          customHub?.publicToilet ||
          defaultPortal?.publicToilet ||
          'Available at municipal square & tourist spots',
        gasStation:
          customHub?.gasStation ||
          defaultPortal?.gasStation ||
          'Petronas & Shell stations nearby',
        placesOfInterest:
          customHub?.placesOfInterest ||
          defaultPortal?.keyAttractions ||
          ['Tea Plantations', 'Strawberry Farms', 'Mossy Forest Trails'],
      };

      const point = map.latLngToLayerPoint([coords.lat, coords.lng]);
      const collidesWithHigherPriority = placedPillPoints.some(
        (existing) => Math.abs(existing.x - point.x) < minDx && Math.abs(existing.y - point.y) < minDy
      );
      const isPrimary = PRIMARY_HUBS.has(townshipName);
      const isSecondary = SECONDARY_HUBS.has(townshipName);

      const allowLabelAtZoom =
        isPrimary ||
        (isSecondary && currentZoom >= (isMobileViewport ? 13.75 : 13)) ||
        currentZoom >= (isMobileViewport ? 14.25 : 13.75);

      const showPillLabel = allowLabelAtZoom && !collidesWithHigherPriority;
      if (showPillLabel) {
        placedPillPoints.push(point);
      }

      const displayLabel =
        isMobileViewport || currentZoom < 14 ? townshipName : `${townshipName} Hub`;

      const customTownshipIcon = showPillLabel
        ? L.divIcon({
            className: 'township-center-marker',
            html: `
              <div style="
                transform: translate(-50%, -50%);
                width: max-content;
                background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
                color: white;
                padding: ${isMobileViewport ? '3px 8px' : '4px 10px'};
                border-radius: 9999px;
                font-size: ${isMobileViewport ? '10px' : '11px'};
                font-weight: 800;
                box-shadow: 0 4px 12px rgba(0,0,0,0.45);
                border: 1.5px solid rgba(255,255,255,0.92);
                white-space: nowrap;
                display: inline-flex;
                align-items: center;
                gap: 4px;
                cursor: pointer;
              ">
                ${buildMarkerSvg('pin', isMobileViewport ? 10 : 12, '#ffffff')} <span>${displayLabel}</span>
              </div>
            `,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
            popupAnchor: [0, -14],
          })
        : L.divIcon({
            className: 'township-center-marker-compact',
            html: `
              <div style="
                width: 14px;
                height: 14px;
                border-radius: 9999px;
                background: #0284c7;
                border: 2px solid #ffffff;
                box-shadow: 0 2px 8px rgba(0,0,0,0.45);
                cursor: pointer;
              "></div>
            `,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
            popupAnchor: [0, -10],
          });

      const townshipMarker = L.marker([coords.lat, coords.lng], {
        icon: customTownshipIcon,
        zIndexOffset: showPillLabel ? (isPrimary ? 880 : 840) : 760,
      });
      if (townshipLayerRef.current) {
        townshipMarker.addTo(townshipLayerRef.current);
      }

      townshipMarker.bindTooltip(`${townshipName} Hub • Click for Details & Facilities`, {
        direction: 'top',
        offset: [0, -12],
        className: 'text-xs font-bold bg-stone-900 text-stone-100 px-2 py-1 rounded shadow-lg border border-white/10',
      });

      const attractionsList = Array.isArray(hubInfo.placesOfInterest)
        ? hubInfo.placesOfInterest.join(' • ')
        : hubInfo.placesOfInterest;

      const popupContent = `
        <div style="font-family: 'Plus Jakarta Sans', sans-serif; width: 290px; max-width: 85vw; max-height: 430px; overflow-y: auto; padding: 4px; color: #1c1917;">
          <div style="position: relative; width: 100%; height: 130px; border-radius: 12px; overflow: hidden; margin-bottom: 8px;">
            <img src="${safeSrc(hubInfo.imageUrl, DEFAULT_PLACE_IMAGE)}" alt="${townshipName}" style="width: 100%; height: 100%; object-fit: cover;" />
            <div style="position: absolute; inset: 0; background: linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 60%);"></div>
            <div style="position: absolute; bottom: 8px; left: 10px; right: 10px; color: white;">
              <div style="font-size: 10px; font-weight: 800; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.5px;">Cameron Highlands Township</div>
              <div style="font-weight: 900; font-size: 16px; line-height: 1.2;">${townshipName} Hub</div>
            </div>
          </div>

          <p style="font-size: 11.5px; color: #44403c; line-height: 1.45; margin-bottom: 8px;">
            ${hubInfo.description}
          </p>

          <div style="background: #f5f5f4; border-radius: 12px; padding: 10px; margin-bottom: 8px; font-size: 11px; border: 1px solid #e7e5e4;">
            <div style="font-weight: 800; color: #0284c7; margin-bottom: 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">Essential Facilities</div>
            <div style="margin-bottom: 3px; display: flex; gap: 5px;"><span>🏥</span> <div><strong style="color: #292524;">Clinic/Hospital:</strong> <span style="color: #57534e;">${hubInfo.clinicsOrHospitals}</span></div></div>
            <div style="margin-bottom: 3px; display: flex; gap: 5px;"><span>👮</span> <div><strong style="color: #292524;">Police Station:</strong> <span style="color: #57534e;">${hubInfo.policeStation}</span></div></div>
            <div style="margin-bottom: 3px; display: flex; gap: 5px;"><span>🚻</span> <div><strong style="color: #292524;">Public Toilet:</strong> <span style="color: #57534e;">${hubInfo.publicToilet}</span></div></div>
            <div style="display: flex; gap: 5px;"><span>⛽</span> <div><strong style="color: #292524;">Gas Station:</strong> <span style="color: #57534e;">${hubInfo.gasStation}</span></div></div>
          </div>

          <div style="margin-bottom: 10px;">
            <div style="font-weight: 800; font-size: 11px; color: #059669; margin-bottom: 3px; text-transform: uppercase;">Places of Interest:</div>
            <div style="font-size: 11px; color: #57534e; line-height: 1.4;">${attractionsList}</div>
          </div>

          <button onclick="window.dispatchEvent(new CustomEvent('filter-township-hub', { detail: '${townshipName}' }))" style="background: #059669; color: white; border: none; padding: 8px 12px; border-radius: 10px; font-size: 11px; font-weight: 800; cursor: pointer; width: 100%;">
            Filter Directory & Map by ${townshipName}
          </button>
        </div>
      `;

      townshipMarker.bindPopup(popupContent, { maxWidth: 320 });

      townshipMarker.on('click', () => {
        if (is3dDriverModeRef.current) {
          townshipMarker.closePopup();
          setSelectedTownshipHubModal({
            ...hubInfo,
            attractionsList,
          });
        }
      });

      townshipMarker.on('popupopen', () => {
        if (is3dDriverModeRef.current) {
          townshipMarker.closePopup();
          setSelectedTownshipHubModal({
            ...hubInfo,
            attractionsList,
          });
        }
      });
    });
  };

  // Smart Traffic & Predictive Flow Vector + TomTom Tile Overlay Rendering Logic
  const renderColoredTrafficOverlay = (map: L.Map) => {
    if (!trafficOverlayLayerRef.current) {
      trafficOverlayLayerRef.current = L.layerGroup().addTo(map);
    } else {
      trafficOverlayLayerRef.current.clearLayers();
    }

    // Clean up any existing TomTom raster layer first
    if (tomtomRasterTileRef.current) {
      map.removeLayer(tomtomRasterTileRef.current);
      tomtomRasterTileRef.current = null;
    }

    if (!isTrafficOverlayActive) {
      return;
    }

    // Only overlay live TomTom raster flow tiles when evaluating live window with a valid key
    const apiKey = getTomTomApiKey();
    const hasValidKey = Boolean(apiKey && apiKey.trim().length > 10);
    setTomTomKeyPresent(hasValidKey);

    if (hasValidKey && predictiveDepartureProfile === 'live') {
      try {
        const tomtomTile = L.tileLayer(
          `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${encodeURIComponent(apiKey.trim())}`,
          {
            maxZoom: 18,
            opacity: 0.65,
            attribution: '',
            zIndex: 400,
          }
        );
        tomtomTile.addTo(map);
        tomtomRasterTileRef.current = tomtomTile;
      } catch (err) {
        console.error('Failed to mount TomTom raster flow layer:', err);
      }
    }

    // Render Color-Coded Predictive Flow & Historical Fallback Vector Segments
    // Adjusted dynamically by active incidents, covering highways AND rural plantation roads
    incidentAdjustedSegments.forEach((segment) => {
      const isRural = segment.roadClass === 'rural_plantation';
      const isLiveVerified = segment.dataSource === 'tomtom_live_flow';

      // 1. High contrast dark underlay casing
      const underlay = L.polyline(segment.coordinates, {
        color: '#09090b',
        weight: isRural ? 7 : 9,
        opacity: 0.72,
        lineCap: 'round',
        lineJoin: 'round',
      });
      if (trafficOverlayLayerRef.current) {
        underlay.addTo(trafficOverlayLayerRef.current);
      }

      // 2. Predictive flow colored polyline (dashed accent on rural historical-fallback spurs)
      const polyline = L.polyline(segment.coordinates, {
        color: segment.color,
        weight: isRural ? 4.5 : 6,
        opacity: 0.95,
        dashArray: !isLiveVerified && isRural ? '8 5' : undefined,
        lineCap: 'round',
        lineJoin: 'round',
        className: 'traffic-polyline-glow',
      });

      const sourceBadge = isLiveVerified
        ? 'Live Traffic + Predictive'
        : 'Historical-Predictive Fallback';
      const confidencePct = Math.round((segment.confidence || 0.85) * 100);

      // Interactive hover tooltip
      polyline.bindTooltip(
        `
        <div style="font-family: inherit; font-size: 11px;">
          <div style="font-weight: 800; color: #f8fafc;">${segment.name}</div>
          <div style="display: flex; align-items: center; gap: 6px; margin-top: 2px;">
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: ${segment.color};"></span>
            <span style="font-weight: 800; color: ${segment.color};">${segment.speedKmh} km/h • ${segment.statusLabel}</span>
            ${segment.delayMins > 0 ? `<span style="color: #fca5a5; font-weight: 700;">(+${segment.delayMins}m)</span>` : ''}
          </div>
          <div style="font-size: 9.5px; color: #94a3b8; margin-top: 2px;">${sourceBadge} (${confidencePct}%)</div>
        </div>
        `,
        {
          direction: 'top',
          sticky: true,
          className: 'bg-stone-950/95 text-stone-100 px-2 py-1 rounded-lg border border-white/15 shadow-xl',
        }
      );

      // Interactive popup details
      const segmentPopupHtml = `
        <div style="font-family: 'Plus Jakarta Sans', sans-serif; width: 270px; padding: 4px; color: #1c1917;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; gap: 4px;">
            <span style="font-size: 9px; font-weight: 800; text-transform: uppercase; background: ${isLiveVerified ? '#dcfce7' : '#fef3c7'}; color: ${isLiveVerified ? '#166534' : '#92400e'}; padding: 2px 6px; border-radius: 6px;">
              ${sourceBadge}
            </span>
            <span style="font-size: 10px; font-weight: 800; color: ${segment.color};">
              ● ${segment.statusLabel}
            </span>
          </div>
          <h4 style="font-size: 13px; font-weight: 800; color: #0f172a; margin: 0 0 6px 0; line-height: 1.3;">
            ${segment.name}
          </h4>
          <div style="background: #f8fafc; border-radius: 8px; padding: 8px; border: 1px solid #e2e8f0; margin-bottom: 8px;">
            <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
              <span style="color: #64748b; font-weight: 600;">Predictive Speed:</span>
              <strong style="color: #0f172a; font-weight: 800;">${segment.speedKmh} km/h <span style="font-weight:500;color:#64748b;">(avg max ${segment.freeFlowSpeedKmh})</span></strong>
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px;">
              <span style="color: #64748b; font-weight: 600;">Expected Delay:</span>
              <strong style="color: ${segment.delayMins > 10 ? '#dc2626' : segment.delayMins > 0 ? '#d97706' : '#16a34a'}; font-weight: 800;">
                ${segment.delayMins > 0 ? `+${segment.delayMins} mins` : 'Free Flow'}
              </strong>
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 10.5px;">
              <span style="color: #64748b; font-weight: 600;">Model Confidence:</span>
              <strong style="color: #334155; font-weight: 800;">${confidencePct}%</strong>
            </div>
          </div>
          ${segment.fallbackReason ? `<div style="font-size: 10px; color: #78350f; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: 5px 7px; margin-bottom: 6px;">${segment.fallbackReason}</div>` : ''}
          <p style="font-size: 11px; color: #475569; line-height: 1.4; margin: 0;">
            ${segment.advisory}
          </p>
        </div>
      `;
      polyline.bindPopup(segmentPopupHtml, { maxWidth: 290 });

      if (trafficOverlayLayerRef.current) {
        polyline.addTo(trafficOverlayLayerRef.current);
      }
    });

    // Render Pulsing Congestion Hotspot Markers with Animated Radar Beacons
    congestionHotspots.forEach((hotspot) => {
      const beaconIcon = L.divIcon({
        className: 'congestion-hotspot-marker',
        html: `
          <div style="position: relative; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
            <div style="position: absolute; inset: -4px; border-radius: 9999px; background: ${hotspot.color}; opacity: 0.5;" class="animate-traffic-ping"></div>
            <div style="position: absolute; inset: 0px; border-radius: 9999px; background: ${hotspot.color}; opacity: 0.25;"></div>
            <div style="width: 26px; height: 26px; border-radius: 9999px; background: #1c1917; border: 2.5px solid ${hotspot.color}; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,0.6); z-index: 2;">
              ${buildMarkerSvg(hotspot.severity === 'gridlock' ? 'alert' : hotspot.severity === 'heavy' ? 'octagon' : 'clock', 13, hotspot.color)}
            </div>
            <div style="position: absolute; top: -17px; background: ${hotspot.color}; color: white; font-size: 9px; font-weight: 900; padding: 1px 5px; border-radius: 4px; box-shadow: 0 2px 6px rgba(0,0,0,0.5); white-space: nowrap; text-transform: uppercase;">
              ${hotspot.speedKmh} km/h
            </div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        popupAnchor: [0, -18],
      });

      const marker = L.marker(hotspot.coords, {
        icon: beaconIcon,
        zIndexOffset: 950,
      });

      const hotspotPopupHtml = `
        <div style="font-family: 'Plus Jakarta Sans', sans-serif; width: 280px; max-width: 82vw; padding: 4px; color: #1c1917;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
            <span style="font-size: 9.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; background: ${hotspot.color}15; color: ${hotspot.color}; padding: 3px 8px; border-radius: 6px; border: 1px solid ${hotspot.color}30;">
              ${hotspot.severity.toUpperCase()} HOTSPOT
            </span>
            <span style="font-size: 10px; font-weight: 700; color: #64748b;">
              Smart Predictive Flow
            </span>
          </div>

          <h3 style="font-size: 14px; font-weight: 900; color: #0f172a; margin: 0 0 3px 0; line-height: 1.25;">
            ${hotspot.name}
          </h3>
          <div style="font-size: 10.5px; color: #64748b; margin-bottom: 8px;">
            Corridor: <strong style="color: #334155;">${hotspot.corridor}</strong>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px;">
              <div style="font-size: 9.5px; color: #64748b; font-weight: 700; text-transform: uppercase;">Flow Speed</div>
              <div style="font-size: 16px; font-weight: 900; color: ${hotspot.color}; line-height: 1.2;">
                ${hotspot.speedKmh} <span style="font-size: 10px; font-weight: 600;">km/h</span>
              </div>
            </div>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px;">
              <div style="font-size: 9.5px; color: #64748b; font-weight: 700; text-transform: uppercase;">Queue Delay</div>
              <div style="font-size: 16px; font-weight: 900; color: #dc2626; line-height: 1.2;">
                +${hotspot.delayMins} <span style="font-size: 10px; font-weight: 600;">mins</span>
              </div>
            </div>
          </div>

          <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 7px 9px; margin-bottom: 8px;">
            <div style="font-size: 10px; font-weight: 800; color: #991b1b; margin-bottom: 2px;">Choke Cause:</div>
            <div style="font-size: 11px; color: #7f1d1d; line-height: 1.35;">${hotspot.cause}</div>
          </div>

          <div style="background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 7px 9px; margin-bottom: 8px;">
            <div style="font-size: 10px; font-weight: 800; color: #065f46; margin-bottom: 2px;">AI Bypass Advice:</div>
            <div style="font-size: 11px; color: #047857; line-height: 1.35;">${hotspot.bypassTip}</div>
          </div>

          <button onclick="document.getElementById('traffic-forecasting-section')?.scrollIntoView({ behavior: 'smooth' })" style="width: 100%; background: #059669; color: white; border: none; padding: 7px; border-radius: 8px; font-size: 10.5px; font-weight: 800; cursor: pointer;">
            View Detailed Forecast & Pattern ↓
          </button>
        </div>
      `;

      marker.bindPopup(hotspotPopupHtml, { maxWidth: 300 });

      if (trafficOverlayLayerRef.current) {
        marker.addTo(trafficOverlayLayerRef.current);
      }
    });
  };

  const handleFlyToHotspot = (hotspot: CongestionHotspotPoint) => {
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.flyTo(hotspot.coords, 15, {
      duration: 1.2,
      easeLinearity: 0.25,
    });
    setSelectedHotspot(hotspot);
  };

  // Initialize Leaflet Map
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    if (!mapInstanceRef.current) {
      // Guard against React re-render / stale Leaflet DOM ID
      if ((container as any)._leaflet_id) {
        delete (container as any)._leaflet_id;
      }

      const isMobileInit = typeof window !== 'undefined' ? window.innerWidth < 768 : false;
      let initCenter: [number, number] = defaultCenter;
      let initZoom = 13;
      if (selectedPlace) {
        const sDef = TOWNSHIP_COORDS[selectedPlace.township] || { lat: 4.475, lng: 101.385 };
        const sLat = parseCoord(selectedPlace.coordinates?.lat ?? (selectedPlace as any).lat ?? (selectedPlace as any).latitude);
        const sLng = parseCoord(selectedPlace.coordinates?.lng ?? (selectedPlace as any).lng ?? (selectedPlace as any).longitude);
        const vLat = sLat !== 0 ? sLat : sDef.lat;
        const vLng = sLng !== 0 ? sLng : sDef.lng;
        initCenter = [isMobileInit ? vLat - 0.0055 : vLat, isMobileInit ? vLng : vLng - 0.005];
        initZoom = 15;
      }

      const map = L.map(container, {
        center: initCenter,
        zoom: initZoom,
        zoomControl: false,
        zoomSnap: 0.25,
        zoomDelta: 0.5,
      });

      const initialLayer = L.tileLayer(tileLayers.osm.url, {
        attribution: tileLayers.osm.attribution,
        maxZoom: tileLayers.osm.maxZoom,
      }).addTo(map);

      activeTileLayerRef.current = initialLayer;

      // Render the 9 Cameron Highlands Township center pins
      renderTownshipHubMarkers(map);

      // Expose smooth easeTo() camera updater on Leaflet map instance
      (map as any).easeTo = easeTo;

      mapInstanceRef.current = map;
      setDynamicZoomLevel(Number(map.getZoom().toFixed(2)));

      // Ensure Leaflet resizes correctly after mounting
      setTimeout(() => {
        map.invalidateSize();
      }, 100);

      // Sync map center & zoom for nearby attraction detection and dynamic HUD readout
      map.on('moveend', () => {
        const c = map.getCenter();
        setMapCenterCoords({ lat: c.lat, lng: c.lng });
      });
      map.on('zoomend', () => {
        setDynamicZoomLevel(Number(map.getZoom().toFixed(2)));
        renderTownshipHubMarkers(map);
      });

      // Disable auto-follow when user manually drags or pans map
      map.on('dragstart', () => {
        setIsAutoFollowEnabled(false);
      });

      // Prevent tilted Leaflet popups from staying open while in Low-Horizon 3D Pitch mode
      map.on('popupopen', (e: any) => {
        if (is3dDriverModeRef.current && e?.popup) {
          try {
            map.closePopup(e.popup);
          } catch {
            // ignore
          }
        }
      });

      // Check if there was a pending route calculation queued before map mounted
      if (pendingRouteTargetRef.current) {
        const targetToRoute = pendingRouteTargetRef.current;
        pendingRouteTargetRef.current = null;
        setTimeout(() => {
          handleTriggerRoute(targetToRoute);
        }, 150);
      }
    }

    return () => {
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.stop();
          mapInstanceRef.current.remove();
        } catch {
          // ignore
        }
        mapInstanceRef.current = null;
      }
      if (container && (container as any)._leaflet_id) {
        delete (container as any)._leaflet_id;
      }
    };
  }, []);

  // Subscribe to Firestore camgo_hazards + Monitor Module B Corridor Telemetry Anomalies (≥70% speed drop)
  const combinedActiveHazards = useMemo(() => {
    const byId = new Map<string, CamgoHazard>();
    activeCamgoHazards.forEach((h) => {
      if (h.status === 'active') byId.set(h.id, h);
    });
    telemetryAnomalies.forEach((anom) => {
      if (anom.status === 'active' && !byId.has(anom.id)) {
        byId.set(anom.id, anom);
      }
    });
    if (focusedHazard && focusedHazard.status !== 'cleared' && !byId.has(focusedHazard.id)) {
      byId.set(focusedHazard.id, focusedHazard);
    }
    return Array.from(byId.values());
  }, [activeCamgoHazards, telemetryAnomalies, focusedHazard]);

  const incidentAdjustedSegments = useMemo(
    () => applyHazardImpactToSegments(trafficSegments, combinedActiveHazards),
    [trafficSegments, combinedActiveHazards]
  );

  // Reconcile effective map segments & active hazards back to Live Highland Traffic alerts + gateways
  useEffect(() => {
    if (predictiveDepartureProfile !== 'live') return;
    const reconciledAlerts = reconcileTrafficAlertsWithSegments(
      liveTrafficAlertsRef.current,
      incidentAdjustedSegments,
      combinedActiveHazards
    );
    const currentStored = firebaseService.getTrafficAlerts();
    if (!areTrafficAlertListsEquivalent(reconciledAlerts, currentStored)) {
      isReconcilingTrafficRef.current = true;
      try {
        firebaseService.replaceTrafficAlerts(reconciledAlerts);
      } finally {
        isReconcilingTrafficRef.current = false;
      }
    }
    const syncedCapsules = buildSyncedCorridorCapsulesFromSegments(
      incidentAdjustedSegments,
      combinedActiveHazards,
      liveCorridorCapsules
    );
    setSyncedCorridorCapsules(syncedCapsules);
    const existingGateways = getSyncedGatewayUpdates();
    const computedGateways = buildSyncedGatewayUpdatesFromSegments(
      incidentAdjustedSegments,
      existingGateways
    );
    setSyncedGatewayUpdates(
      Object.keys(existingGateways).length > 0
        ? { ...computedGateways, ...existingGateways }
        : computedGateways
    );
  }, [incidentAdjustedSegments, combinedActiveHazards, predictiveDepartureProfile, liveCorridorCapsules]);

  const coreCorridorCards = useMemo(() => {
    const specs: Array<{
      id: CoreCorridorCapsule['id'];
      title: string;
      shortTitle: string;
      coords: [number, number];
      zoom: number;
      segmentIds: string[];
      corridorKey: 'central' | 'simpang-pulai' | 'tapah' | 'sungai-koyan';
      corridorNavId?: 'simpang-pulai' | 'tapah' | 'sungai-koyan';
      freeFlowFallbackKmh: number;
      keywords: string[];
      fallbackDetail: string;
    }> = [
      {
        id: 'ringlet-tanah-rata',
        title: 'Ringlet – Tanah Rata (FT59)',
        shortTitle: 'Ringlet – Tanah Rata',
        coords: [4.4445, 101.3792],
        zoom: 13,
        segmentIds: ['central-tanah-rata-town', 'central-ringlet-tanah-rata'],
        corridorKey: 'central',
        freeFlowFallbackKmh: 45,
        keywords: ['ringlet', 'tanah rata', 'habu', 'boh', 'terminal'],
        fallbackDetail: 'Highland valley spine between Ringlet & Tanah Rata.',
      },
      {
        id: 'brinchang-kea-farm',
        title: 'Brinchang Town Center & Kea Farm (FT59)',
        shortTitle: 'Brinchang – Kea Farm',
        coords: [4.5028, 101.4045],
        zoom: 14,
        segmentIds: ['central-kea-farm-gridlock', 'central-golden-hills-brinchang'],
        corridorKey: 'central',
        freeFlowFallbackKmh: 38,
        keywords: ['brinchang', 'kea farm', 'golden hills', 'pasar malam', 'bazar'],
        fallbackDetail: 'Town center & Kea Farm agricultural market corridor.',
      },
      {
        id: 'kampung-raja-kea-farm',
        title: 'Kampung Raja – Kea Farm (FT59)',
        shortTitle: 'Kampung Raja – Kea Farm',
        coords: [4.536, 101.418],
        zoom: 13,
        segmentIds: ['central-kea-tringkap', 'central-terla-raja'],
        corridorKey: 'central',
        freeFlowFallbackKmh: 52,
        keywords: ['kampung raja', 'kg raja', 'kuala terla', 'tringkap', 'lavender', 'rose valley'],
        fallbackDetail: 'Northern FT59 stretch linking Kampung Raja, Kuala Terla, and Tringkap to Kea Farm.',
      },
      {
        id: 'simpang-pulai',
        title: 'Simpang Pulai Route (FT185)',
        shortTitle: 'Simpang Pulai (FT185)',
        coords: [4.5680, 101.3650],
        zoom: 12,
        segmentIds: ['ft185-flatland', 'ft185-pos-slim', 'ft185-blue-valley'],
        corridorKey: 'simpang-pulai',
        corridorNavId: 'simpang-pulai',
        freeFlowFallbackKmh: 58,
        keywords: ['simpang pulai', 'ft185', 'pos slim', 'blue valley', 'kampung raja'],
        fallbackDetail: 'Wide multi-lane highway climb via Pos Slim.',
      },
      {
        id: 'tapah-ringlet',
        title: 'Tapah – Ringlet Route (FT59)',
        shortTitle: 'Tapah – Ringlet (FT59)',
        coords: [4.3512, 101.3345],
        zoom: 12,
        segmentIds: ['ft59-lata-iskandar-approach', 'ft59-lata-iskandar-choke', 'ft59-ascent-ringlet'],
        corridorKey: 'tapah',
        corridorNavId: 'tapah',
        freeFlowFallbackKmh: 45,
        keywords: ['tapah', 'lata iskandar', 'ft59', 'batu 22', 'batu 19'],
        fallbackDetail: 'Winding mountain ascent from Tapah toward Ringlet.',
      },
      {
        id: 'sungai-koyan',
        title: 'Sungai Koyan – Ringlet (FT102)',
        shortTitle: 'Sungai Koyan (FT102)',
        coords: [4.3510, 101.5280],
        zoom: 11,
        segmentIds: ['ft102-mountain-sweep', 'ft102-csr-expressway'],
        corridorKey: 'sungai-koyan',
        corridorNavId: 'sungai-koyan',
        freeFlowFallbackKmh: 75,
        keywords: ['sungai koyan', 'sg koyan', 'ft102', 'pos betau', 'csr'],
        fallbackDetail: 'Modern toll-free Central Spine Road (CSR) approach into Ringlet.',
      },
    ];

    const severityRank: Record<CoreCorridorStatus, number> = {
      Smooth: 0,
      Moderate: 1,
      Heavy: 2,
      Blocked: 3,
    };

    const segConditionToStatus = (cond?: string): CoreCorridorStatus => {
      if (cond === 'gridlock') return 'Blocked';
      if (cond === 'heavy') return 'Heavy';
      if (cond === 'moderate') return 'Moderate';
      return 'Smooth';
    };

    return specs.map((spec) => {
      const liveCapsule = liveCorridorCapsules.find((c) => c.id === spec.id);
      const seg =
        spec.segmentIds
          .map((id) => incidentAdjustedSegments.find((s) => s.id === id))
          .reduce<TrafficPolylineSegment | undefined>((best, cur) => {
            if (!cur) return best;
            if (!best) return cur;
            const rank: Record<string, number> = { clear: 0, moderate: 1, heavy: 2, gridlock: 3 };
            return (rank[cur.condition] ?? 0) > (rank[best.condition] ?? 0) ? cur : best;
          }, undefined) ||
        incidentAdjustedSegments.find((s) => s.corridor === spec.corridorKey);

      const corridorHazards = combinedActiveHazards.filter((h) => {
        const hLat = Number(h.lat);
        const hLng = Number(h.lng);
        const withinDist =
          Number.isFinite(hLat) &&
          Number.isFinite(hLng) &&
          hLat !== 0 &&
          calculateDistanceKm(hLat, hLng, spec.coords[0], spec.coords[1]) <= 6.0;
        const blob = `${h.title || ''} ${h.location || ''} ${h.landmark || ''} ${h.corridor || ''}`.toLowerCase();
        const matchesKeyword = spec.keywords.some((kw) => blob.includes(kw));
        return withinDist || matchesKeyword;
      });

      const hasBlockedHazard = corridorHazards.some(
        (h) => h.corridorStatus === 'closed' || h.type === 'road_closure'
      );
      const hasHighHazard = corridorHazards.some(
        (h) => h.severity === 'critical' || h.severity === 'high' || h.type === 'landslide' || h.type === 'fallen_tree'
      );
      const hasModerateHazard = corridorHazards.some(
        (h) => !(h.corridorStatus === 'monitored' && h.severity === 'low')
      );

      const segStatus = segConditionToStatus(seg?.condition);
      const liveStatus: CoreCorridorStatus = liveCapsule?.status || 'Smooth';
      const hazardStatus: CoreCorridorStatus = hasBlockedHazard
        ? 'Blocked'
        : hasHighHazard
          ? 'Heavy'
          : hasModerateHazard
            ? 'Moderate'
            : 'Smooth';

      const preferLiveCapsule = Boolean(liveCapsule) && !hasBlockedHazard;
      const statusLabel: CoreCorridorStatus = hasBlockedHazard
        ? 'Blocked'
        : preferLiveCapsule
          ? liveCapsule!.status
          : [segStatus, liveStatus, hazardStatus].reduce((best, cur) =>
              severityRank[cur] > severityRank[best] ? cur : best
            );

      const confidence =
        typeof liveCapsule?.confidence === 'number'
          ? liveCapsule.confidence
          : typeof seg?.confidence === 'number'
            ? seg.confidence
            : 0.4;
      const probeLabel: 'Live Probe' | 'Estimated (Low Probe)' =
        confidence < 0.5 || liveCapsule?.probeLabel === 'Estimated (Low Probe)'
          ? 'Estimated (Low Probe)'
          : 'Live Probe';

      const freeFlowSpeedKmh = preferLiveCapsule
        ? liveCapsule!.freeFlowSpeed || spec.freeFlowFallbackKmh
        : seg?.freeFlowSpeedKmh || liveCapsule?.freeFlowSpeed || spec.freeFlowFallbackKmh;
      const useSegmentReading =
        !preferLiveCapsule && severityRank[segStatus] >= severityRank[liveStatus];
      const speedKmh =
        statusLabel === 'Blocked'
          ? Math.min(seg?.speedKmh ?? liveCapsule?.currentSpeed ?? 5, 8)
          : useSegmentReading
            ? seg?.speedKmh ?? liveCapsule?.currentSpeed ?? freeFlowSpeedKmh
            : liveCapsule?.currentSpeed ?? seg?.speedKmh ?? freeFlowSpeedKmh;
      const delayMins = hasBlockedHazard
        ? Math.max(liveCapsule?.delayMinutes ?? 0, seg?.delayMins ?? 0, 45)
        : preferLiveCapsule
          ? liveCapsule!.delayMinutes ?? 0
          : Math.max(liveCapsule?.delayMinutes ?? 0, seg?.delayMins ?? 0);

      const dotColor =
        statusLabel === 'Blocked'
          ? 'bg-red-500 animate-pulse'
          : statusLabel === 'Heavy'
            ? 'bg-red-400'
            : statusLabel === 'Moderate'
              ? 'bg-amber-400'
              : 'bg-emerald-400';
      const textColor =
        statusLabel === 'Blocked' || statusLabel === 'Heavy'
          ? 'text-red-300'
          : statusLabel === 'Moderate'
            ? 'text-amber-300'
            : 'text-emerald-300';
      const badgeBg =
        statusLabel === 'Blocked' || statusLabel === 'Heavy'
          ? 'bg-red-500/20 border-red-400/45 text-red-200'
          : statusLabel === 'Moderate'
            ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
            : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200';

      const metricText =
        delayMins > 0
          ? `+${delayMins}m ${language === 'bm' ? 'lewat' : 'delay'}`
          : `${speedKmh} ${language === 'bm' ? 'km/j · Aliran biasa' : 'km/h · Normal flow'}`;

      return {
        id: spec.id,
        title: spec.title,
        shortTitle: spec.shortTitle,
        coords: spec.coords,
        zoom: spec.zoom,
        corridorId: spec.corridorNavId,
        statusLabel,
        metricText,
        detailText:
          corridorHazards[0]?.title ||
          liveCapsule?.summary ||
          seg?.advisory ||
          spec.fallbackDetail,
        speedKmh,
        freeFlowSpeedKmh,
        delayMins,
        confidence,
        probeLabel,
        corridorHazards,
        dotColor,
        textColor,
        badgeBg,
      };
    });
  }, [liveCorridorCapsules, incidentAdjustedSegments, combinedActiveHazards, language]);

  const selectCorridorCapsule = (card: (typeof coreCorridorCards)[number], focusMap = true) => {
    setActiveCorridorSheet({
      id: card.id,
      title: card.title,
      shortTitle: card.shortTitle,
      statusLabel: card.statusLabel,
      metricText: card.metricText,
      detailText: card.detailText,
      speedKmh: card.speedKmh,
      freeFlowSpeedKmh: card.freeFlowSpeedKmh,
      delayMins: card.delayMins,
      confidence: card.confidence,
      probeLabel: card.probeLabel,
      corridorHazards: card.corridorHazards,
      dotColor: card.dotColor,
      textColor: card.textColor,
      badgeBg: card.badgeBg,
      corridorId: card.corridorId,
      coords: card.coords,
      zoom: card.zoom,
    });
    if (focusMap && mapInstanceRef.current) {
      mapInstanceRef.current.flyTo(card.coords, card.zoom, { duration: 0.85 });
    }
  };

  // Derive active congestion hotspot markers strictly from synced/incident-adjusted segments
  // so clear green stretches do not display misleading red gridlock beacons.
  const congestionHotspots: CongestionHotspotPoint[] = useMemo(() => {
    const hotspotToSegmentId: Record<string, string> = {
      'hotspot-kea-farm': 'central-kea-farm-gridlock',
      'hotspot-lata-iskandar': 'ft59-lata-iskandar-choke',
      'hotspot-golden-hills': 'central-kea-farm-gridlock',
      'hotspot-pos-slim': 'ft185-pos-slim',
      'hotspot-blue-valley': 'ft185-blue-valley',
      'hotspot-tanah-rata-roundabout': 'central-tanah-rata-town',
    };

    return CONGESTION_HOTSPOTS.flatMap((hot) => {
      const segId = hotspotToSegmentId[hot.id];
      const seg = incidentAdjustedSegments.find((s) => s.id === segId);
      if (!seg || seg.condition === 'clear') {
        return [];
      }
      const severity: 'gridlock' | 'heavy' | 'moderate' =
        seg.condition === 'gridlock'
          ? 'gridlock'
          : seg.condition === 'heavy'
            ? 'heavy'
            : 'moderate';
      return [
        {
          ...hot,
          speedKmh: seg.speedKmh,
          delayMins: Math.max(1, seg.delayMins),
          severity,
          color: seg.color,
          cause: seg.advisory || hot.cause,
        },
      ];
    });
  }, [incidentAdjustedSegments]);

  const selectedHazardImpact: HazardTrafficImpactPrediction | null = useMemo(() => {
    if (!selectedHazardModal) return null;
    return predictHazardTrafficImpact(
      selectedHazardModal,
      trafficSegments,
      getPredictiveTargetDate(predictiveDepartureProfile),
      combinedActiveHazards
    );
  }, [selectedHazardModal, trafficSegments, predictiveDepartureProfile, combinedActiveHazards]);

  const resolveHazardCoords = (hazard: CamgoHazard): { lat: number; lng: number } => {
    const lat = Number(hazard.lat);
    const lng = Number(hazard.lng);
    if (Number.isFinite(lat) && lat !== 0 && Number.isFinite(lng) && lng !== 0) {
      return { lat, lng };
    }
    const locStr = `${hazard.location || ''} ${hazard.corridor || ''} ${hazard.title || ''}`.toLowerCase();
    for (const [town, coords] of Object.entries(TOWNSHIP_COORDS)) {
      if (locStr.includes(town.toLowerCase())) {
        return coords;
      }
    }
    if (locStr.includes('tapah') || locStr.includes('lata')) return { lat: 4.331, lng: 101.328 };
    if (locStr.includes('simpang') || locStr.includes('pos slim')) return { lat: 4.582, lng: 101.312 };
    if (locStr.includes('koyan')) return { lat: 4.351, lng: 101.528 };
    return { lat: 4.475, lng: 101.385 };
  };

  const triggerAiFlowForecast = async (hazard: CamgoHazard) => {
    const resolved = resolveHazardCoords(hazard);
    const algo = predictHazardTrafficImpact(
      { ...hazard, lat: resolved.lat, lng: resolved.lng },
      trafficSegments,
      getPredictiveTargetDate(predictiveDepartureProfile),
      combinedActiveHazards
    );
    setAiIncidentForecast({
      hazardId: hazard.id,
      forecast: language === 'bm' ? algo.summaryBm : algo.summary,
      isAiEnhanced: false,
      loading: true,
    });
    const res = await geminiService.predictIncidentFlow(
      {
        title: hazard.title,
        type: hazard.type,
        severity: hazard.severity,
        location: hazard.location,
        description: hazard.description,
        lat: resolved.lat,
        lng: resolved.lng,
      },
      algo,
      language
    );
    setAiIncidentForecast((prev) =>
      prev && prev.hazardId === hazard.id
        ? { hazardId: hazard.id, forecast: res.forecast, isAiEnhanced: res.isAiEnhanced, loading: false }
        : prev
    );
  };

  const focusHazardOnMap = (hazard: CamgoHazard, openLightboxIndex: number | null = null) => {
    const resolved = resolveHazardCoords(hazard);
    const cachedMatch = combinedHazardsRef.current.find((h) => h.id === hazard.id);
    const incomingImages = extractHazardImages(hazard);
    const cachedImages = cachedMatch ? extractHazardImages(cachedMatch) : [];
    const mergedImages = incomingImages.length > 0 ? incomingImages : cachedImages;
    const normalizedHazard: CamgoHazard = {
      ...(cachedMatch || {}),
      ...hazard,
      lat: resolved.lat,
      lng: resolved.lng,
      ...(mergedImages[0] ? { imageUrl: mergedImages[0] } : {}),
      ...(mergedImages.length > 1 ? { images: mergedImages } : {}),
    };
    setIsTrafficOverlayActive(true);
    setSelectedHazardModal(normalizedHazard);
    setHazardLightboxTriggerIndex(openLightboxIndex);
    triggerAiFlowForecast(normalizedHazard);

    if (mapInstanceRef.current) {
      const isMobile = window.innerWidth < 768;
      const targetLat = isMobile ? resolved.lat - 0.0045 : resolved.lat;
      const targetLng = isMobile ? resolved.lng : resolved.lng - 0.003;
      mapInstanceRef.current.closePopup();
      mapInstanceRef.current.flyTo([targetLat, targetLng], 15, {
        duration: 1.0,
        easeLinearity: 0.25,
      });
    }
  };

  const focusHazardOnMapRef = useRef(focusHazardOnMap);
  focusHazardOnMapRef.current = focusHazardOnMap;

  const combinedHazardsRef = useRef<CamgoHazard[]>([]);
  useEffect(() => {
    combinedHazardsRef.current = combinedActiveHazards;
  }, [combinedActiveHazards]);

  const handleHazardVote = async (
    hazard: CamgoHazard,
    vote: 'still_there' | 'cleared'
  ) => {
    const isTransientTelemetry =
      hazard.isProvisional &&
      !activeCamgoHazards.some((existing) => existing.id === hazard.id);

    const { updated, expired } = await camgoHazardsService.voteOnHazard(hazard, vote);

    if (isTransientTelemetry) {
      setTelemetryAnomalies((prev) =>
        expired ? prev.filter((item) => item.id !== hazard.id) : prev.map((item) => (item.id === hazard.id ? updated : item))
      );
    }

    if (expired) {
      mapInstanceRef.current?.closePopup();
      if (selectedHazardModal?.id === hazard.id) {
        setSelectedHazardModal(null);
      }
    } else if (selectedHazardModal?.id === hazard.id) {
      setSelectedHazardModal(updated);
    }
  };

  useEffect(() => {
    const unsub = camgoHazardsService.subscribeActiveHazards((hazards) => {
      setActiveCamgoHazards(hazards);
    });

    const handleHazardVoteBridge = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; vote: 'still_there' | 'cleared' }>).detail;
      if (!detail?.id || !detail?.vote) return;
      const target = combinedHazardsRef.current.find((h) => h.id === detail.id);
      if (target) {
        handleHazardVote(target, detail.vote);
      }
    };
    const handleHazardInspectBridge = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; openLightbox?: boolean }>).detail;
      if (!detail?.id) return;
      const target = combinedHazardsRef.current.find((h) => h.id === detail.id);
      if (target) {
        focusHazardOnMapRef.current(target, detail.openLightbox ? 0 : null);
      }
    };
    window.addEventListener('camgo-vote-hazard', handleHazardVoteBridge);
    window.addEventListener('camgo-inspect-hazard', handleHazardInspectBridge);

    let isMounted = true;
    const ctrl = new AbortController();
    const runTelemetryCheck = async () => {
      const key = getTomTomApiKey();
      const res = await monitorCorridorTelemetryAnomalies(key, new Date(), ctrl.signal);
      if (!isMounted || ctrl.signal.aborted) return;
      if (res.anomalies.length > 0) {
        setTelemetryAnomalies(res.anomalies);
      }
    };
    runTelemetryCheck();
    const anomInterval = window.setInterval(runTelemetryCheck, 90_000);

    return () => {
      isMounted = false;
      ctrl.abort();
      unsub();
      window.clearInterval(anomInterval);
      window.removeEventListener('camgo-vote-hazard', handleHazardVoteBridge);
      window.removeEventListener('camgo-inspect-hazard', handleHazardInspectBridge);
    };
  }, []);

  useEffect(() => {
    if (!focusedHazard) return;
    const timer = window.setTimeout(() => {
      focusHazardOnMap(focusedHazard);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [focusedHazard]);

  const renderCamgoHazardPins = (map: L.Map) => {
    if (!hazardLayerRef.current) {
      hazardLayerRef.current = L.layerGroup().addTo(map);
    } else {
      hazardLayerRef.current.clearLayers();
    }

    const escapeHtml = (str: unknown) =>
      String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const safeHttpHref = (url?: string): string | null => {
      if (!url) return null;
      try {
        const parsed = new URL(url);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
      } catch {
        // ignore invalid url
      }
      return null;
    };

    combinedActiveHazards.forEach((hazard) => {
      if (hazard.status !== 'active' || hazard.active === false) return;
      const lat = Number(hazard.lat);
      const lng = Number(hazard.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const iconKeyByType: Record<string, string> = {
        landslide: 'landslide',
        accident: 'crash',
        road_closure: 'barrier',
        flood_or_fallen_tree: 'wave',
        closure: 'barrier',
        weather: 'rain',
        roadblock: 'barrier',
        fallen_tree: 'trees',
        flood: 'wave',
        sudden_congestion: 'alert',
      };
      const colorByType: Record<string, string> = {
        landslide: '#dc2626',
        accident: '#ea580c',
        road_closure: '#dc2626',
        flood_or_fallen_tree: '#0284c7',
        closure: '#dc2626',
        weather: '#0284c7',
        roadblock: '#d97706',
        fallen_tree: '#b45309',
        flood: '#0284c7',
        sudden_congestion: '#e11d48',
      };
      const severityColorByLevel: Record<string, string> = {
        critical: '#dc2626',
        high: '#ea580c',
        medium: '#d97706',
        moderate: '#d97706',
        advisory: '#0284c7',
        low: '#059669',
      };

      const hazardIconKey = iconKeyByType[hazard.type] || 'alert';
      const pinColor = colorByType[hazard.type] || '#dc2626';
      const sevColor = severityColorByLevel[hazard.severity] || '#d97706';
      const isWebSearch = hazard.verifiedBy === 'web_search';
      const remainingToClear = Math.max(1, CLEARED_VOTE_EXPIRY_THRESHOLD - (hazard.clearedVotes || 0));
      const titleText = escapeHtml(
        language === 'bm'
          ? hazard.titleMs || hazard.titleBm || hazard.title
          : hazard.titleEn || hazard.title
      );
      const descText = escapeHtml(
        language === 'bm'
          ? hazard.summaryMs || hazard.descriptionBm || hazard.description || hazard.summary
          : hazard.summaryEn || hazard.description || hazard.summary
      );
      const locText = escapeHtml(hazard.landmark || hazard.location || 'Cameron Highlands');
      const sourceText = escapeHtml(hazard.sourceName || hazard.source || 'CamGo Live');
      const safeSourceUrl = safeHttpHref(hazard.sourceUrl);
      const passableText = hazard.passableStatus ? escapeHtml(hazard.passableStatus) : '';
      const altRouteText = hazard.alternativeRoute ? escapeHtml(hazard.alternativeRoute) : '';

      const hazardIcon = L.divIcon({
        className: 'camgo-hazard-marker',
        html: `
          <div style="position: relative; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
            <div style="position: absolute; inset: -3px; border-radius: 9999px; background: ${pinColor}; opacity: 0.45;" class="animate-traffic-ping"></div>
            <div style="width: 30px; height: 30px; border-radius: 9999px; background: #1c1917; border: 2.5px solid ${pinColor}; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,0.65); z-index: 2;">
              ${buildMarkerSvg(hazardIconKey, 15, '#ffffff')}
            </div>
            <div style="position: absolute; top: -16px; background: ${pinColor}; color: white; font-size: 8.5px; font-weight: 900; padding: 1px 5px; border-radius: 4px; box-shadow: 0 2px 6px rgba(0,0,0,0.5); white-space: nowrap; text-transform: uppercase;">
              ${hazard.isProvisional ? 'TELEMETRY -' + (hazard.speedDropPercent || 70) + '%' : isWebSearch ? 'WEB • ' + escapeHtml(hazard.type.replace(/_/g, ' ')) : escapeHtml(hazard.type.replace(/_/g, ' '))}
            </div>
          </div>
        `,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
        popupAnchor: [0, -18],
      });

      const marker = L.marker([lat, lng], {
        icon: hazardIcon,
        zIndexOffset: 1020,
      });

      const popupHtml = `
        <div style="font-family: 'Plus Jakarta Sans', sans-serif; width: 280px; max-width: 82vw; padding: 4px; color: #1c1917;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; gap: 6px; flex-wrap: wrap;">
            <span style="display:inline-flex;align-items:center;gap:4px;font-size: 9px; font-weight: 800; text-transform: uppercase; background: ${pinColor}1a; color: ${pinColor}; padding: 2px 7px; border-radius: 6px; border: 1px solid ${pinColor}40;">
              ${buildMarkerSvg(hazardIconKey, 11, pinColor)} ${hazard.isProvisional ? 'PROVISIONAL TELEMETRY ANOMALY' : isWebSearch ? 'WEB SEARCH • ' + escapeHtml(hazard.type.replace(/_/g, ' ')).toUpperCase() : escapeHtml(hazard.type.replace(/_/g, ' ')).toUpperCase()}
            </span>
            <span style="font-size: 9px; font-weight: 800; color: ${sevColor}; background: ${sevColor}18; border: 1px solid ${sevColor}40; padding: 1px 6px; border-radius: 9999px; text-transform: uppercase;">
              ${escapeHtml(hazard.severity)}
            </span>
          </div>

          <h4 style="font-size: 13.5px; font-weight: 900; color: #0f172a; margin: 0 0 4px 0; line-height: 1.3;">
            ${titleText}
          </h4>

          <div style="display:flex;align-items:center;gap:4px;font-size: 10.5px; font-weight: 700; color: #475569; margin-bottom: 6px;">
            ${buildMarkerSvg('pin', 11, '#475569')} <span>${locText}${hazard.milestoneKm ? ` (KM ${escapeHtml(hazard.milestoneKm)})` : ''}</span>
          </div>

          <p style="font-size: 11px; color: #334155; line-height: 1.4; margin: 0 0 8px 0;">
            ${descText}
          </p>

          ${
            passableText || altRouteText
              ? `<div style="background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 8px; margin-bottom: 8px; font-size: 10px; color: #0f172a; line-height: 1.35;">
                  ${passableText ? `<div><strong>Lane Status:</strong> ${passableText}</div>` : ''}
                  ${altRouteText ? `<div style="margin-top: 2px;"><strong>Alt Route:</strong> ${altRouteText}</div>` : ''}
                </div>`
              : ''
          }

          ${(() => {
            const popupImages = extractHazardImages(hazard);
            const primaryPopupImage = popupImages[0];
            if (!primaryPopupImage) return '';
            const countBadge =
              popupImages.length > 1
                ? `<span style="position:absolute;top:6px;left:6px;background:rgba(0,0,0,0.72);color:#fff;font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;">${popupImages.length} photos</span>`
                : '';
            return `<button type="button" onclick="window.dispatchEvent(new CustomEvent('camgo-inspect-hazard', { detail: { id: '${escapeHtml(hazard.id)}', openLightbox: true } }))" style="position:relative;display:block;width:100%;padding:0;margin:6px 0 8px 0;border-radius:8px;overflow:hidden;max-height:130px;border:1px solid #cbd5e1;background:#0f172a;cursor:zoom-in;" title="Tap to expand photo"><img src="${escapeHtml(primaryPopupImage)}" alt="Report photo" style="width:100%;height:118px;object-fit:cover;display:block;" onerror="this.parentElement.style.display='none'" />${countBadge}</button>`;
          })()}

          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 7px 8px; margin-bottom: 8px;">
            <div style="display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; color: #475569; margin-bottom: 4px;">
              <span>👍 Still There: <strong style="color: #b45309;">+${hazard.stillThereVotes || 0}</strong></span>
              <span>✅ Cleared: <strong style="color: #047857;">${hazard.clearedVotes || 0}/${CLEARED_VOTE_EXPIRY_THRESHOLD}</strong></span>
            </div>
            <div style="font-size: 9.5px; color: #64748b;">
              ${remainingToClear} more "Cleared" vote${remainingToClear > 1 ? 's' : ''} will auto-expire this pin.
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 6px;">
            <button
              type="button"
              onclick="window.dispatchEvent(new CustomEvent('camgo-vote-hazard', { detail: { id: '${escapeHtml(hazard.id)}', vote: 'still_there' } }))"
              style="background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; padding: 7px 8px; border-radius: 8px; font-size: 11px; font-weight: 800; cursor: pointer;"
            >
              👍 Still There (+1)
            </button>
            <button
              type="button"
              onclick="window.dispatchEvent(new CustomEvent('camgo-vote-hazard', { detail: { id: '${escapeHtml(hazard.id)}', vote: 'cleared' } }))"
              style="background: #dcfce7; color: #166534; border: 1px solid #86efac; padding: 7px 8px; border-radius: 8px; font-size: 11px; font-weight: 800; cursor: pointer;"
            >
              ✅ Cleared (-1)
            </button>
          </div>
          <button
            type="button"
            onclick="window.dispatchEvent(new CustomEvent('camgo-inspect-hazard', { detail: { id: '${escapeHtml(hazard.id)}' } }))"
            style="width: 100%; background: #0f172a; color: #34d399; border: 1px solid #10b981; padding: 7px 8px; border-radius: 8px; font-size: 11px; font-weight: 800; cursor: pointer;"
          >
            ✨ AI Traffic Flow Prediction
          </button>
          <div style="font-size: 9px; color: #64748b; margin-top: 6px; display: flex; justify-content: space-between; align-items: center; gap: 6px;">
            <span>Source: ${sourceText}</span>
            ${
              safeSourceUrl
                ? `<a href="${escapeHtml(safeSourceUrl)}" target="_blank" rel="noopener noreferrer" style="color: #0284c7; font-weight: 700; text-decoration: underline;">Read Report ↗</a>`
                : ''
            }
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 300 });
      marker.on('click', () => {
        if (is3dDriverModeRef.current) {
          marker.closePopup();
          focusHazardOnMap(hazard);
        }
      });

      if (hazardLayerRef.current) {
        marker.addTo(hazardLayerRef.current);
      }
    });
  };

  useEffect(() => {
    if (mapInstanceRef.current) {
      renderCamgoHazardPins(mapInstanceRef.current);
    }
  }, [combinedActiveHazards, language]);

  // Listen for itinerary stops pinned from VisualSplitItinerary
  useEffect(() => {
    const handlePinItinerary = (e: Event) => {
      const detail = (e as CustomEvent<PinnedItineraryStop[]>).detail;
      if (Array.isArray(detail)) {
        setPinnedItineraryStops(detail);
      }
    };
    window.addEventListener('camgo-pin-itinerary-to-map', handlePinItinerary);
    return () => window.removeEventListener('camgo-pin-itinerary-to-map', handlePinItinerary);
  }, []);

  // Render pinned itinerary markers + route polyline on main InteractiveMap
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!itineraryPinsLayerRef.current) {
      itineraryPinsLayerRef.current = L.layerGroup().addTo(map);
    } else {
      itineraryPinsLayerRef.current.clearLayers();
    }

    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const sortedSyncedStops = [...(syncedTrip?.stops || [])].sort((a, b) =>
      a.day !== b.day ? a.day - b.day : a.order - b.order
    );

    if (sortedSyncedStops.length > 0) {
      const coordsList: [number, number][] = [];
      const routeSigParts: string[] = [];
      const alertById = new Map(syncedAlerts.map((a) => [a.id, a]));

      sortedSyncedStops.forEach((stop, idx) => {
        const lat = Number(stop?.coords?.lat);
        const lng = Number(stop?.coords?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        coordsList.push([lat, lng]);
        routeSigParts.push(`${stop.id}:${lat.toFixed(4)},${lng.toFixed(4)}`);

        const activeStopAlerts = (stop.affectedAlertIds || [])
          .map((id) => alertById.get(id))
          .filter((a): a is NonNullable<typeof a> => Boolean(a && a.active));
        const hasCritical = activeStopAlerts.some((a) => a.severity === 'critical');
        const hasWarning = activeStopAlerts.length > 0 && !hasCritical;

        const pinBg = hasCritical
          ? 'linear-gradient(135deg,#ef4444,#b91c1c)'
          : hasWarning
            ? 'linear-gradient(135deg,#f59e0b,#d97706)'
            : stop.visited
              ? 'linear-gradient(135deg,#34d399,#059669)'
              : 'linear-gradient(135deg,#10b981,#059669)';
        const pinRing = hasCritical
          ? '0 0 0 5px rgba(239,68,68,0.38),0 4px 12px rgba(0,0,0,0.5)'
          : hasWarning
            ? '0 0 0 5px rgba(245,158,11,0.35),0 4px 12px rgba(0,0,0,0.5)'
            : '0 4px 12px rgba(0,0,0,0.45)';
        const alertBadge =
          activeStopAlerts.length > 0
            ? `<span style="position:absolute;top:-4px;right:-4px;width:14px;height:14px;border-radius:9999px;background:${hasCritical ? '#dc2626' : '#f59e0b'};color:#fff;font-size:9px;font-weight:900;display:flex;align-items:center;justify-content:center;border:1.5px solid #fff;">!</span>`
            : '';

        const pinIcon = L.divIcon({
          className: 'camgo-itinerary-map-pin',
          html: `<div style="position:relative;width:30px;height:30px;border-radius:9999px;background:${pinBg};color:${activeStopAlerts.length > 0 ? '#ffffff' : '#042f2e'};font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:${pinRing};">${idx + 1}${alertBadge}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });

        const alertHtml =
          activeStopAlerts.length > 0
            ? `<div style="margin-top:4px;padding:4px 6px;border-radius:6px;background:${hasCritical ? '#fee2e2' : '#fef3c7'};color:${hasCritical ? '#991b1b' : '#92400e'};font-size:10px;font-weight:700;">⚠ ${esc(activeStopAlerts[0].title)}</div>`
            : '';

        const marker = L.marker([lat, lng], { icon: pinIcon, zIndexOffset: 2450 });
        marker.bindPopup(
          `<div style="font-family:system-ui,sans-serif;min-width:175px;padding:3px;">
            <div style="font-size:10px;font-weight:800;color:#059669;text-transform:uppercase;">Day ${esc(stop.day)} • Stop ${idx + 1} • ${esc(stop.route)}</div>
            <div style="font-size:13px;font-weight:800;color:#0f172a;margin:2px 0;">${esc(stop.name)}</div>
            <div style="font-size:10px;color:#475569;">${stop.visited ? '✓ Visited / Stamped' : 'Synced Itinerary Stop'}</div>
            ${alertHtml}
          </div>`,
          { maxWidth: 260 }
        );
        marker.addTo(itineraryPinsLayerRef.current!);
      });

      if (coordsList.length > 1) {
        L.polyline(coordsList, {
          color: '#10b981',
          weight: 4,
          opacity: 0.85,
          dashArray: '7, 7',
        }).addTo(itineraryPinsLayerRef.current);
      }

      const routeSig = routeSigParts.join('|');
      if (coordsList.length > 0 && !selectedPlace && !focusedHazard && routeSig !== lastFittedSyncedRouteRef.current) {
        lastFittedSyncedRouteRef.current = routeSig;
        try {
          const bounds = L.latLngBounds(coordsList);
          if (bounds.isValid()) {
            map.fitBounds(bounds, { padding: [70, 70], maxZoom: 14 });
          }
        } catch {
          // ignore map bounds errors
        }
      }
      return;
    }

    lastFittedSyncedRouteRef.current = '';
    if (!pinnedItineraryStops || pinnedItineraryStops.length === 0) return;

    const coordsList: [number, number][] = [];
    pinnedItineraryStops.forEach((stop, idx) => {
      const lat = Number(stop?.coordinates?.lat);
      const lng = Number(stop?.coordinates?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      coordsList.push([lat, lng]);

      const pinIcon = L.divIcon({
        className: 'camgo-itinerary-map-pin',
        html: `<div style="width:30px;height:30px;border-radius:9999px;background:linear-gradient(135deg,#10b981,#059669);color:#042f2e;font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 4px 12px rgba(0,0,0,0.45);">${idx + 1}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

      const marker = L.marker([lat, lng], { icon: pinIcon, zIndexOffset: 2400 });
      marker.bindPopup(
        `<div style="font-family:system-ui,sans-serif;min-width:170px;padding:3px;">
          <div style="font-size:10px;font-weight:800;color:#059669;text-transform:uppercase;">Itinerary Day ${esc(stop.dayNumber)} • Stop ${idx + 1}</div>
          <div style="font-size:13px;font-weight:800;color:#0f172a;margin:2px 0;">${esc(stop.title)}</div>
          <div style="font-size:11px;color:#475569;">${esc(stop.township)}${stop.timeSlot ? ` • ${esc(stop.timeSlot)}` : ''}</div>
          ${stop.openingHours ? `<div style="font-size:10px;color:#64748b;margin-top:2px;">Hours: ${esc(stop.openingHours)}</div>` : ''}
        </div>`,
        { maxWidth: 260 }
      );
      marker.addTo(itineraryPinsLayerRef.current!);
    });

    if (coordsList.length > 1) {
      L.polyline(coordsList, {
        color: '#10b981',
        weight: 4,
        opacity: 0.85,
        dashArray: '7, 7',
      }).addTo(itineraryPinsLayerRef.current);
    }

    if (coordsList.length > 0 && !selectedPlace && !focusedHazard) {
      try {
        const bounds = L.latLngBounds(coordsList);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [70, 70], maxZoom: 14 });
        }
      } catch {
        // ignore map bounds errors
      }
    }
  }, [syncedTrip.stops, syncedAlerts, pinnedItineraryStops, selectedPlace, focusedHazard]);

  // 30s MYT tick for Tanah Rata Bus Terminal (Terminal Freesia) live badge
  useEffect(() => {
    const id = window.setInterval(() => {
      setBusTickNow(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Render dedicated Tanah Rata Bus Terminal (Terminal Freesia) pin & popup
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!busTerminalLayerRef.current) {
      busTerminalLayerRef.current = L.layerGroup().addTo(map);
    } else {
      busTerminalLayerRef.current.clearLayers();
    }
    busTerminalMarkerRef.current = null;

    if (!showBusTerminalPin) return;

    const nowObj = new Date(busTickNow);
    const myt = getMalaysiaTimeParts(nowObj);
    const nextBus = getNextDepartingBus(BUS_SCHEDULES, 'from_cameron', nowObj);
    const activeWindowId = getDefaultBusScheduleWindow(nowObj);
    const outboundRoutes = getRoutesForScheduleWindow(activeWindowId).filter(
      (r) => r.origin === 'Cameron Highlands'
    );
    const isBm = language === 'bm';

    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const allTripsRowsHtml = outboundRoutes
      .map(
        (route) => `
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; padding:4px 0; border-bottom:1px dashed #cbd5e1;">
            <div style="font-size:10.5px; font-weight:700; color:#0f172a; line-height:1.3;">
              → ${esc(route.destination)}
              <div style="font-size:9.5px; font-weight:600; color:#059669; font-family:ui-monospace,monospace;">${esc(route.departureTimes.join(' · '))}</div>
            </div>
            <span style="font-size:10px; font-weight:800; color:#b45309; white-space:nowrap;">${esc(route.priceDisplay)}</span>
          </div>`
      )
      .join('');

    const nextBadgeHtml = `
      ${
        nextBus
          ? `<div style="background: ${nextBus.isBoardingSoon ? '#fef3c7' : '#ecfdf5'}; border: 1px solid ${nextBus.isBoardingSoon ? '#f59e0b' : '#10b981'}; border-radius: 10px; padding: 7px 9px; margin: 7px 0;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:10px; font-weight:800; color:${nextBus.isBoardingSoon ? '#b45309' : '#047857'}; text-transform:uppercase;">
                <span>🚌 ${isBm ? 'Bas Seterusnya (MYT ' + esc(myt.clock24h) + ')' : 'Next Bus (MYT ' + esc(myt.clock24h) + ')'}</span>
                <span>${esc(isBm ? nextBus.countdownBm : nextBus.countdownEn)}</span>
              </div>
              <div style="font-size:12px; font-weight:800; color:#0f172a; margin-top:2px;">
                ${esc(nextBus.time24h)} (${esc(nextBus.time12h)}) → ${esc(isBm ? nextBus.destinationBm : nextBus.destinationEn)}
              </div>
            </div>`
          : ''
      }
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:6px 8px; margin:6px 0; max-height:135px; overflow-y:auto;">
        <div style="font-size:9.5px; font-weight:800; color:#334155; text-transform:uppercase; margin-bottom:2px;">
          ${isBm ? 'Semua Waktu Berlepas Harian' : 'All Daily Departures (MYT)'}
        </div>
        ${allTripsRowsHtml}
      </div>`;

    const currentZoom = map.getZoom();
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    const showTerminalPill = currentZoom >= 14.25 || (!isMobileViewport && currentZoom >= 13.75);
    const busCircleSize = isMobileViewport ? 26 : 32;

    const busIcon = showTerminalPill
      ? L.divIcon({
          className: 'camgo-bus-terminal-marker',
          html: `
            <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer;">
              <div style="display:flex;align-items:center;gap:4px;background: rgba(12, 10, 9, 0.92); color: #34d399; border: 1.5px solid rgba(52, 211, 153, 0.75); border-radius: 9999px; padding: 2px 7px; font-size: 9px; font-weight: 900; white-space: nowrap; box-shadow: 0 3px 10px rgba(0,0,0,0.45); margin-bottom: 3px; backdrop-filter: blur(8px);">
                ${buildMarkerSvg('bus', 11, '#34d399')} <span>Terminal Freesia</span>
              </div>
              <div style="width: ${busCircleSize}px; height: ${busCircleSize}px; border-radius: 9999px; background: linear-gradient(135deg, #059669, #0d9488); border: 2px solid #ffffff; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(0,0,0,0.5);">
                ${buildMarkerSvg('bus', isMobileViewport ? 13 : 16, '#ffffff')}
              </div>
            </div>
          `,
          iconSize: [110, 52],
          iconAnchor: [55, 44],
          popupAnchor: [0, -38],
        })
      : L.divIcon({
          className: 'camgo-bus-terminal-marker',
          html: `
            <div style="width: ${busCircleSize}px; height: ${busCircleSize}px; border-radius: 9999px; background: linear-gradient(135deg, #059669, #0d9488); border: 2px solid #ffffff; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(0,0,0,0.45); cursor: pointer;">
              ${buildMarkerSvg('bus', isMobileViewport ? 13 : 16, '#ffffff')}
            </div>
          `,
          iconSize: [busCircleSize, busCircleSize],
          iconAnchor: [busCircleSize / 2, busCircleSize / 2],
          popupAnchor: [0, -(busCircleSize / 2 + 4)],
        });

    const marker = L.marker([TANAH_RATA_BUS_TERMINAL.lat, TANAH_RATA_BUS_TERMINAL.lng], {
      icon: busIcon,
      zIndexOffset: 1050,
    });
    if (!showTerminalPill) {
      marker.bindTooltip('Terminal Freesia · Tanah Rata Bus Hub', {
        direction: 'top',
        offset: [0, -14],
        className: 'text-xs font-bold bg-stone-900 text-emerald-300 px-2 py-1 rounded shadow-lg border border-emerald-500/30',
      });
    }

    const popupHtml = `
      <div style="font-family: 'Plus Jakarta Sans', system-ui, sans-serif; width: 275px; max-width: 82vw; padding: 4px; color: #0f172a;">
        <div style="font-size: 9.5px; font-weight: 800; color: #059669; text-transform: uppercase; letter-spacing: 0.04em;">
          ${isBm ? 'Hab Bas Utama Tanah Tinggi' : 'Primary Highland Bus Terminal'}
        </div>
        <h4 style="font-size: 14px; font-weight: 900; color: #0f172a; margin: 2px 0 2px 0; line-height: 1.25;">
          ${esc(isBm ? TANAH_RATA_BUS_TERMINAL.nameBm : TANAH_RATA_BUS_TERMINAL.name)}
        </h4>
        <div style="font-size: 10.5px; color: #475569; margin-bottom: 5px;">
          📍 ${esc(TANAH_RATA_BUS_TERMINAL.address)}
        </div>
        ${nextBadgeHtml}
        <p style="font-size: 10.5px; color: #334155; line-height: 1.35; margin: 0 0 8px 0;">
          ${esc(isBm ? TANAH_RATA_BUS_TERMINAL.facilitiesNoteBm : TANAH_RATA_BUS_TERMINAL.facilitiesNoteEn)}
        </p>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 6px;">
          <button
            type="button"
            onclick="window.dispatchEvent(new CustomEvent('open-bus-schedule'))"
            style="background: #059669; color: #ffffff; border: none; padding: 8px 8px; border-radius: 9px; font-size: 11px; font-weight: 800; cursor: pointer;"
          >
            ${isBm ? 'Jadual Bas' : 'Bus Schedules'}
          </button>
          <button
            type="button"
            onclick="window.dispatchEvent(new CustomEvent('open-taxi-calculator'))"
            style="background: #d97706; color: #ffffff; border: none; padding: 8px 8px; border-radius: 9px; font-size: 11px; font-weight: 800; cursor: pointer;"
          >
            ${isBm ? 'Kira Tambang Teksi' : 'Taxi Calculator'}
          </button>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
          <a
            href="${esc(TANAH_RATA_BUS_TERMINAL.googleMapsUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            style="text-align:center; background:#f1f5f9; color:#0f172a; border:1px solid #cbd5e1; padding:6px 8px; border-radius:8px; font-size:10.5px; font-weight:700; text-decoration:none;"
          >
            Google Maps ↗
          </a>
          <a
            href="${esc(TANAH_RATA_BUS_TERMINAL.wazeUrl)}"
            target="_blank"
            rel="noopener noreferrer"
            style="text-align:center; background:#ecfeff; color:#0e7490; border:1px solid #a5f3fc; padding:6px 8px; border-radius:8px; font-size:10.5px; font-weight:700; text-decoration:none;"
          >
            Waze ↗
          </a>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml, { maxWidth: 300 });
    marker.on('click', () => {
      if (is3dDriverModeRef.current) {
        marker.closePopup();
      }
    });

    marker.addTo(busTerminalLayerRef.current);
    busTerminalMarkerRef.current = marker;
  }, [showBusTerminalPin, busTickNow, language, dynamicZoomLevel]);

  // Listen for direct jump to Terminal Freesia Bus Hub from BusScheduleModal
  useEffect(() => {
    const handleFocusTerminal = () => {
      setShowBusTerminalPin(true);
      const map = mapInstanceRef.current;
      if (map) {
        map.flyTo([TANAH_RATA_BUS_TERMINAL.lat, TANAH_RATA_BUS_TERMINAL.lng], 16, { duration: 0.9 });
        window.setTimeout(() => {
          if (!is3dDriverModeRef.current) {
            busTerminalMarkerRef.current?.openPopup();
          }
        }, 450);
      }
    };
    window.addEventListener('camgo-focus-bus-terminal', handleFocusTerminal);
    return () => window.removeEventListener('camgo-focus-bus-terminal', handleFocusTerminal);
  }, []);

  // Sync Smart Traffic / Predictive Flow overlay whenever segments, profile, hazards, or toggle change
  useEffect(() => {
    if (mapInstanceRef.current) {
      renderColoredTrafficOverlay(mapInstanceRef.current);
    }
  }, [isTrafficOverlayActive, incidentAdjustedSegments, congestionHotspots, predictiveDepartureProfile]);

  useEffect(() => {
    const handleTomTomKeyUpdated = () => {
      setTomTomKeyPresent(Boolean(getTomTomApiKey()));
      if (mapInstanceRef.current) {
        renderColoredTrafficOverlay(mapInstanceRef.current);
      }
    };
    window.addEventListener('tomtom-key-updated', handleTomTomKeyUpdated);
    return () => window.removeEventListener('tomtom-key-updated', handleTomTomKeyUpdated);
  }, [isTrafficOverlayActive, trafficSegments]);

  // Handle mobile viewport loading, scrolling, and orientation shifts
  useEffect(() => {
    if (!mapInstanceRef.current || !mapContainerRef.current) return;
    const map = mapInstanceRef.current;

    const invalidate = () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    };

    const t0 = setTimeout(invalidate, 40);
    const t1 = setTimeout(invalidate, 150);
    const t2 = setTimeout(invalidate, 400);
    const t3 = setTimeout(invalidate, 900);

    const resizeObserver = new ResizeObserver(() => {
      invalidate();
    });
    resizeObserver.observe(mapContainerRef.current);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            invalidate();
          }
        });
      },
      { threshold: [0.05, 0.2, 0.5] }
    );
    intersectionObserver.observe(mapContainerRef.current);

    const handleResize = () => invalidate();
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    const handleFilterTownship = (e: any) => {
      const town = e.detail as Township;
      if (town) {
        setActiveTownship(town);
        const coords = TOWNSHIP_HUBS_DATA[town] || TOWNSHIP_COORDS[town];
        if (coords && mapInstanceRef.current) {
          mapInstanceRef.current.flyTo([coords.lat, coords.lng], 15, {
            duration: 1.0,
          });
          mapInstanceRef.current.closePopup();
        }
        window.dispatchEvent(new CustomEvent('filter-directory-by-township', { detail: town }));
      }
    };
    window.addEventListener('filter-township-hub', handleFilterTownship);

    const handleTownshipHubUpdated = () => {
      if (mapInstanceRef.current) {
        renderTownshipHubMarkers(mapInstanceRef.current);
      }
    };
    window.addEventListener('township-hub-updated', handleTownshipHubUpdated);

    const handlePreviewPlace = (e: any) => {
      const place = e.detail as Place;
      if (place) {
        onSelectPlace(place);
      }
    };
    window.addEventListener('preview-place-on-map', handlePreviewPlace);

    const handleFocusApproachRoutes = () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([4.48, 101.39], 13, {
          duration: 1.4,
          easeLinearity: 0.25,
        });
      }
    };
    window.addEventListener('focus-approach-routes', handleFocusApproachRoutes);

    const handleFocusHotspotOnMap = (e: any) => {
      const coords = e.detail as [number, number];
      if (mapInstanceRef.current && Array.isArray(coords) && coords.length === 2) {
        mapInstanceRef.current.flyTo(coords, 15, {
          duration: 1.3,
          easeLinearity: 0.25,
        });
      }
    };
    window.addEventListener('focus-hotspot-on-map', handleFocusHotspotOnMap);

    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.removeEventListener('filter-township-hub', handleFilterTownship);
      window.removeEventListener('township-hub-updated', handleTownshipHubUpdated);
      window.removeEventListener('preview-place-on-map', handlePreviewPlace);
      window.removeEventListener('focus-approach-routes', handleFocusApproachRoutes);
      window.removeEventListener('focus-hotspot-on-map', handleFocusHotspotOnMap);
    };
  }, []);

  // Switch Tile Layer
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    if (activeTileLayerRef.current) {
      map.removeLayer(activeTileLayerRef.current);
    }

    const config = tileLayers[activeMapType];
    const newLayer = L.tileLayer(config.url, {
      attribution: config.attribution,
      maxZoom: config.maxZoom,
    }).addTo(map);

    activeTileLayerRef.current = newLayer;
  }, [activeMapType]);

  const TOWNSHIP_COORDS: Record<string, { lat: number; lng: number }> = {
    'Tanah Rata': { lat: 4.4715, lng: 101.3805 },
    'Brinchang': { lat: 4.4905, lng: 101.3892 },
    'Kea Farm': { lat: 4.5028, lng: 101.4072 },
    'Ringlet': { lat: 4.4147, lng: 101.3820 },
    'Kampung Raja': { lat: 4.5683, lng: 101.4087 },
    'Tringkap': { lat: 4.5126, lng: 101.4258 },
    'Kuala Terla': { lat: 4.5458, lng: 101.4172 },
    'Bertam Valley': { lat: 4.4178, lng: 101.3985 },
    'Blue Valley': { lat: 4.5888, lng: 101.4215 },
  };

  useEffect(() => {
    if (selectedPlace) {
      if (activeCategory !== 'all' && selectedPlace.category !== activeCategory) {
        setActiveCategory('all');
      }
      if (activeTownship !== 'all' && selectedPlace.township !== activeTownship) {
        setActiveTownship('all');
      }
    }
  }, [selectedPlace]);

  const [livePlaces, setLivePlaces] = useState<Place[]>(places);
  const livePlacesRef = useRef<Place[]>(places);

  useEffect(() => {
    setLivePlaces(places);
    livePlacesRef.current = places;
  }, [places]);

  useEffect(() => {
    livePlacesRef.current = livePlaces;
  }, [livePlaces]);

  // Real-time listener: whenever admin creates or adds a new place, update pins instantly
  useEffect(() => {
    const handlePlacesUpdated = (e: any) => {
      const updatedList = e?.detail || firebaseService.getPlaces();
      if (Array.isArray(updatedList) && updatedList.length > 0) {
        setLivePlaces(updatedList);
        livePlacesRef.current = updatedList;
      }
    };

    window.addEventListener('places-updated', handlePlacesUpdated);
    return () => {
      window.removeEventListener('places-updated', handlePlacesUpdated);
    };
  }, []);

  // Registered Highland Petrol/Gas Station Pins (plus any fuel POIs in livePlaces)
  const REGISTERED_GAS_STATIONS: Array<{ id: string; name: string; nameBm: string; lat: number; lng: number }> = [
    { id: 'gas-petronas-tanah-rata', name: 'Petronas Tanah Rata', nameBm: 'Stesen Petronas Tanah Rata', lat: 4.4728, lng: 101.3818 },
    { id: 'gas-shell-brinchang', name: 'Shell Brinchang', nameBm: 'Stesen Shell Brinchang', lat: 4.4892, lng: 101.3885 },
    { id: 'gas-petron-kea-farm', name: 'Petron Mini Kea Farm', nameBm: 'Stesen Petron Mini Kea Farm', lat: 4.5025, lng: 101.4068 },
    { id: 'gas-petronas-tringkap', name: 'Petronas Tringkap Hub', nameBm: 'Stesen Petronas Tringkap', lat: 4.5128, lng: 101.4255 },
    { id: 'gas-shell-kampung-raja', name: 'Shell Kampung Raja', nameBm: 'Stesen Shell Kampung Raja', lat: 4.5685, lng: 101.4092 },
  ];

  const TRAVEL_TOURISM_SUBCATS = new Set<string>([
    'attractions_sightseeing',
    'agrotourism_farms',
    'outdoor_adventure',
    'tour_agencies_guides',
    'tourism_ticketing_attractions',
    'tourism_agritourism_farm',
    'tourism_tours_packages',
    'tours_nature',
    'agritourism_plantations',
    'eco_adventure',
    'floral_sanctuary',
    'culture_history',
  ]);

  const FOOD_BEVERAGE_SUBCATS = new Set<string>([
    'dining',
    'steamboats',
    'cafes',
    'cake_shop_bakery',
    'tea_houses',
    'night_markets_street',
    'bars_nightlife',
    'fb_restaurants_cafes',
    'fb_fast_food',
    'fb_bakeries',
    'fb_cloud_kitchens',
    'fb_food_trucks',
    'fb_beverage_boba',
    'fb_catering',
  ]);

  const isTravelTourismPoi = (p: Place): boolean => {
    return (
      p.category === 'travel_tourism' ||
      p.category === 'attraction' ||
      (p.subCategory ? TRAVEL_TOURISM_SUBCATS.has(p.subCategory) : false)
    );
  };

  const isFoodBeveragePoi = (p: Place): boolean => {
    return (
      p.category === 'food' ||
      (p.subCategory ? FOOD_BEVERAGE_SUBCATS.has(p.subCategory) : false)
    );
  };

  const isEvChargingPoi = (p: Place): boolean => {
    const text = `${p.name || ''} ${p.nameBm || ''} ${(p.tags || []).join(' ')} ${p.description || ''}`.toLowerCase();
    return (
      text.includes('ev charger') ||
      text.includes('ev charging') ||
      text.includes('ev fast') ||
      text.includes('ev station') ||
      text.includes('pengecas ev') ||
      text.includes('pengecasan ev') ||
      text.includes('gentari') ||
      text.includes('tnb electron') ||
      text.includes('shell recharge') ||
      text.includes('dc fast')
    );
  };

  const isGasStationPoi = (p: Place): boolean => {
    const text = `${p.name || ''} ${p.nameBm || ''} ${(p.tags || []).join(' ')} ${p.description || ''}`.toLowerCase();
    const isParkingOnly = text.includes('parking') || text.includes('parkir');
    const isEv = isEvChargingPoi(p);
    const hasPetrolKeyword =
      text.includes('petronas') ||
      (text.includes('shell') && !text.includes('shell recharge')) ||
      text.includes('bhp') ||
      text.includes('caltex') ||
      text.includes('petron') ||
      text.includes('stesen minyak') ||
      text.includes('gas station') ||
      text.includes('petrol') ||
      text.includes('fuel');
    if (isEv && !hasPetrolKeyword) return false;
    if (isParkingOnly && !hasPetrolKeyword) return false;
    return (p.subCategory === 'fuel_ev_charging' && !isEv && hasPetrolKeyword) || hasPetrolKeyword;
  };

  // Voice alerts strictly allowed ONLY for:
  // 1. Travel & Highland Tourism
  // 2. Gas Stations (EV Charging Stations handled separately via evaluateEvChargingProximity & triggerEvChargingSelectionVoice)
  // 3. Food & Beverages
  const isAllowedVoiceAlertPoi = (p: Place): boolean => {
    return isTravelTourismPoi(p) || isGasStationPoi(p) || isFoodBeveragePoi(p);
  };

  const resetTripLegGeofences = () => {
    triggeredGeofencesRef.current.clear();
    triggeredEvGeofencesRef.current.clear();
    spokenStepsMapRef.current = {};
    if (geofenceBannerTimerRef.current !== null) {
      window.clearTimeout(geofenceBannerTimerRef.current);
      geofenceBannerTimerRef.current = null;
    }
    setActiveGeofenceBanner(null);
  };

  const showGeofenceBannerNotification = (banner: {
    id: string;
    kind: 'attraction' | 'fuel' | 'food' | 'ev';
    title: string;
    subtitle: string;
    voiceText: string;
    distanceMeters: number;
    place?: Place;
  }) => {
    if (geofenceBannerTimerRef.current !== null) {
      window.clearTimeout(geofenceBannerTimerRef.current);
    }
    setActiveGeofenceBanner(banner);
    geofenceBannerTimerRef.current = window.setTimeout(() => {
      setActiveGeofenceBanner((prev) => (prev?.id === banner.id ? null : prev));
    }, 14000);
  };

  // Geofence Proximity Detection Engine (STRICTLY Travel & Highland Tourism, Gas Stations, and Food & Beverages ONLY):
  // 1) Gas Stations <= 500m -> "Please check your fuel level ahead." (once per trip leg)
  // 2) Travel & Highland Tourism / Food & Beverages <= 280m -> contextual voice + banner alert (once per trip leg)
  const evaluateProximityGeofences = (lat: number, lng: number) => {
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) return;

    const FUEL_RADIUS_M = 500;
    const POI_RADIUS_M = 280;

    // 1. Check Registered Gas Stations (500m radius)
    const placeFuelPois = livePlacesRef.current
      .filter(isGasStationPoi)
      .map((p) => ({
        id: p.id,
        name: language === 'bm' ? p.nameBm || p.name : p.name,
        lat: Number(p.coordinates?.lat ?? (p as any).lat ?? 0),
        lng: Number(p.coordinates?.lng ?? (p as any).lng ?? 0),
        place: p,
      }))
      .filter((s) => !isNaN(s.lat) && !isNaN(s.lng) && s.lat !== 0 && s.lng !== 0);

    const combinedFuelStations = [...placeFuelPois];
    REGISTERED_GAS_STATIONS.forEach((reg) => {
      const alreadyNear = placeFuelPois.some(
        (existing) => calculateDistanceMeters(existing.lat, existing.lng, reg.lat, reg.lng) < 150
      );
      if (!alreadyNear) {
        combinedFuelStations.push({
          id: reg.id,
          name: language === 'bm' ? reg.nameBm : reg.name,
          lat: reg.lat,
          lng: reg.lng,
          place: undefined as any,
        });
      }
    });

    let nearestFuel: { id: string; name: string; distanceMeters: number; place?: Place } | null = null;
    combinedFuelStations.forEach((station) => {
      const key = `fuel:${station.id}`;
      if (triggeredGeofencesRef.current.has(key)) return;
      const distM = calculateDistanceMeters(lat, lng, station.lat, station.lng);
      if (distM <= FUEL_RADIUS_M && (!nearestFuel || distM < nearestFuel.distanceMeters)) {
        nearestFuel = { id: station.id, name: station.name, distanceMeters: distM, place: station.place };
      }
    });

    if (nearestFuel) {
      const matchedFuel = nearestFuel as { id: string; name: string; distanceMeters: number; place?: Place };
      triggeredGeofencesRef.current.add(`fuel:${matchedFuel.id}`);
      const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
      const fuelVoice =
        isBm
          ? `Sila periksa paras minyak kenderaan anda di hadapan. ${matchedFuel.name} berhampiran.`
          : `Please check your fuel level ahead. ${matchedFuel.name} is nearby.`;
      showGeofenceBannerNotification({
        id: `geofence-fuel-${matchedFuel.id}`,
        kind: 'fuel',
        title: language === 'bm' ? 'Peringatan Stesen Minyak di Hadapan' : 'Please check your fuel level ahead.',
        subtitle: `${matchedFuel.name} • ${matchedFuel.distanceMeters}m`,
        voiceText: fuelVoice,
        distanceMeters: matchedFuel.distanceMeters,
        place: matchedFuel.place,
      });
      speakInstruction(fuelVoice, 'geofence');
      return;
    }

    // 2. Check ONLY Travel & Highland Tourism + Food & Beverages POIs (strict 280m radius)
    let nearestAllowedPoi: {
      place: Place;
      kind: 'attraction' | 'food';
      name: string;
      distanceMeters: number;
    } | null = null;

    livePlacesRef.current.forEach((p) => {
      const isTourism = isTravelTourismPoi(p);
      const isFood = !isTourism && isFoodBeveragePoi(p);
      if (!isTourism && !isFood) return;

      const pLat = Number(p.coordinates?.lat ?? (p as any).lat ?? 0);
      const pLng = Number(p.coordinates?.lng ?? (p as any).lng ?? 0);
      if (isNaN(pLat) || isNaN(pLng) || pLat === 0 || pLng === 0) return;

      const kind: 'attraction' | 'food' = isTourism ? 'attraction' : 'food';
      const key = `${kind}:${p.id}`;
      if (triggeredGeofencesRef.current.has(key)) return;

      const distM = calculateDistanceMeters(lat, lng, pLat, pLng);
      if (distM <= POI_RADIUS_M && (!nearestAllowedPoi || distM < nearestAllowedPoi.distanceMeters)) {
        const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
        nearestAllowedPoi = {
          place: p,
          kind,
          name: (isBm ? p.nameBm : '') || p.name,
          distanceMeters: distM,
        };
      }
    });

    if (nearestAllowedPoi) {
      const matchedPoi = nearestAllowedPoi as {
        place: Place;
        kind: 'attraction' | 'food';
        name: string;
        distanceMeters: number;
      };
      triggeredGeofencesRef.current.add(`${matchedPoi.kind}:${matchedPoi.place.id}`);
      const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
      const poiName = (isBm ? matchedPoi.place.nameBm : '') || matchedPoi.place.name;
      const poiVoice =
        matchedPoi.kind === 'food'
          ? isBm
            ? `Pilihan Makanan dan Minuman berhampiran: ${poiName}, kira-kira ${matchedPoi.distanceMeters} meter di hadapan.`
            : `Food and Beverage spot ahead: ${poiName}, ${matchedPoi.distanceMeters} meters nearby.`
          : isBm
            ? `${poiName} berada berhampiran di hadapan anda, kira-kira ${matchedPoi.distanceMeters} meter.`
            : `${poiName} is just ahead, ${matchedPoi.distanceMeters} meters nearby.`;

      showGeofenceBannerNotification({
        id: `geofence-${matchedPoi.kind}-${matchedPoi.place.id}`,
        kind: matchedPoi.kind,
        title:
          matchedPoi.kind === 'food'
            ? language === 'bm'
              ? `Makanan & Minuman: ${poiName}`
              : `Dining Nearby: ${poiName}`
            : language === 'bm'
              ? `${poiName} berada di hadapan`
              : `${poiName} is just ahead`,
        subtitle: `${matchedPoi.distanceMeters}m nearby • ${matchedPoi.place.township}`,
        voiceText: poiVoice,
        distanceMeters: matchedPoi.distanceMeters,
        place: matchedPoi.place,
      });
      speakInstruction(poiVoice, 'geofence');
    }
  };

  // Independent EV Charging Station Proximity & Selection Voice Engine (<= 500m)
  const triggerEvChargingSelectionVoice = (place: Place) => {
    if (!place || !isEvChargingPoi(place)) return;
    const now = Date.now();
    if (
      lastSpokenEvSelectRef.current.id === place.id &&
      now - lastSpokenEvSelectRef.current.timestamp < 6000
    ) {
      return;
    }
    lastSpokenEvSelectRef.current = { id: place.id, timestamp: now };
    unlockAudioEngine(true);

    const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
    const stationName = (isBm ? place.nameBm : '') || place.name;
    const evVoiceText = isBm
      ? `Stesen pengecas EV dipilih: ${stationName} di ${place.township}.`
      : `EV charging station selected: ${stationName} in ${place.township}.`;

    speakEvChargingAlert(evVoiceText);
  };

  const evaluateEvChargingProximity = (lat: number, lng: number) => {
    if (!lat || !lng || isNaN(lat) || isNaN(lng)) return;

    const EV_RADIUS_M = 500;
    let nearestEv: { id: string; name: string; distanceMeters: number; place: Place } | null = null;

    livePlacesRef.current.forEach((p) => {
      if (!isEvChargingPoi(p)) return;
      const pLat = Number(p.coordinates?.lat ?? (p as any).lat ?? 0);
      const pLng = Number(p.coordinates?.lng ?? (p as any).lng ?? 0);
      if (isNaN(pLat) || isNaN(pLng) || pLat === 0 || pLng === 0) return;

      const key = `ev:${p.id}`;
      if (triggeredEvGeofencesRef.current.has(key)) return;

      const distM = calculateDistanceMeters(lat, lng, pLat, pLng);
      if (distM <= EV_RADIUS_M && (!nearestEv || distM < nearestEv.distanceMeters)) {
        const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
        nearestEv = {
          id: p.id,
          name: (isBm ? p.nameBm : '') || p.name,
          distanceMeters: distM,
          place: p,
        };
      }
    });

    if (nearestEv) {
      const matchedEv = nearestEv as { id: string; name: string; distanceMeters: number; place: Place };
      triggeredEvGeofencesRef.current.add(`ev:${matchedEv.id}`);
      const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
      const evVoiceText = isBm
        ? `Stesen pengecas EV di hadapan. ${matchedEv.name} sejauh ${matchedEv.distanceMeters} meter.`
        : `EV charging station ahead. ${matchedEv.name} is ${matchedEv.distanceMeters} meters away.`;

      showGeofenceBannerNotification({
        id: `geofence-ev-${matchedEv.id}`,
        kind: 'ev',
        title:
          language === 'bm'
            ? `Stesen Pengecas EV: ${matchedEv.name}`
            : `EV Charging Station Ahead: ${matchedEv.name}`,
        subtitle: `${matchedEv.distanceMeters}m • ${matchedEv.place.township}`,
        voiceText: evVoiceText,
        distanceMeters: matchedEv.distanceMeters,
        place: matchedEv.place,
      });
      speakEvChargingAlert(evVoiceText);
    }
  };

  // Trigger strict geofence proximity check & independent EV check whenever live GPS coordinates update
  useEffect(() => {
    if (!userGpsCoords) return;
    evaluateProximityGeofences(userGpsCoords.lat, userGpsCoords.lng);
    evaluateEvChargingProximity(userGpsCoords.lat, userGpsCoords.lng);
  }, [userGpsCoords, language, mapVoiceLang]);

  // Reset image failure state and trigger independent EV voice alert when selecting an EV station
  useEffect(() => {
    setPlaceImgErrorId(null);
    if (selectedPlace && isEvChargingPoi(selectedPlace)) {
      triggerEvChargingSelectionVoice(selectedPlace);
    }
  }, [selectedPlace?.id]);

  // Muslim Prayer Time ("Coming Soon") Live Fetcher & Reminder Engine (JAKIM PHG06 Cameron Highlands)
  useEffect(() => {
    let cancelled = false;
    const loadPrayerSchedule = async () => {
      try {
        const res = await fetch('/api/prayer-times');
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.prayerTimes) {
            setPrayerSchedule({
              subuh: data.prayerTimes.subuh || DEFAULT_PHG06_PRAYERS.subuh,
              syuruk: data.prayerTimes.syuruk || DEFAULT_PHG06_PRAYERS.syuruk,
              zohor: data.prayerTimes.zohor || DEFAULT_PHG06_PRAYERS.zohor,
              asar: data.prayerTimes.asar || DEFAULT_PHG06_PRAYERS.asar,
              maghrib: data.prayerTimes.maghrib || DEFAULT_PHG06_PRAYERS.maghrib,
              isyak: data.prayerTimes.isyak || DEFAULT_PHG06_PRAYERS.isyak,
            });
            setPrayerSourceLabel(data.source ? `${data.source} (${data.zone || 'PHG06'})` : 'JAKIM PHG06');
            return;
          }
        }
      } catch {
        // fallback to Firebase Township Hub or PHG06 baseline
      }
      try {
        const hubs = firebaseService.getTownshipHubs();
        const trPrayer = hubs?.['Tanah Rata']?.prayerTimes;
        if (!cancelled && trPrayer) {
          setPrayerSchedule((prev) => ({ ...prev, ...trPrayer }));
        }
      } catch {
        // use baseline
      }
    };
    loadPrayerSchedule();
    // Periodically refresh prayer times (catches midnight MYT rollover automatically)
    const refreshTimer = window.setInterval(loadPrayerSchedule, 30 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, []);

  const formatPrayerTime12h = (hhmm: string): string => {
    const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) return hhmm;
    const h = Number(m[1]);
    const min = m[2];
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${min} ${ampm}`;
  };

  const findNearestMasjidSurau = (refLat: number, refLng: number): { place: Place | null; distanceKm: number | null } => {
    const masjids = livePlacesRef.current.filter(
      (p) =>
        p.category === 'masjid_surau' ||
        p.subCategory === 'masjid_surau' ||
        p.subCategory === 'jumaat_masjid' ||
        p.subCategory === 'other_surau' ||
        p.tags?.some((t) => t.toLowerCase().includes('masjid') || t.toLowerCase().includes('surau'))
    );
    let bestPlace: Place | null = null;
    let bestDist: number | null = null;
    masjids.forEach((p) => {
      const pLat = Number(p.coordinates?.lat ?? (p as any).lat ?? 0);
      const pLng = Number(p.coordinates?.lng ?? (p as any).lng ?? 0);
      if (isNaN(pLat) || isNaN(pLng) || pLat === 0 || pLng === 0) return;
      const d = calculateDistanceKm(refLat, refLng, pLat, pLng);
      if (bestDist === null || d < bestDist) {
        bestDist = d;
        bestPlace = p;
      }
    });
    return { place: bestPlace, distanceKm: bestDist };
  };

  const buildPrayerVoiceText = (
    prayerName: string,
    minsRemaining: number,
    time12h: string,
    nearestMasjidName: string | null,
    isBm: boolean
  ): string => {
    const masjidSuffixBm = nearestMasjidName ? ` Masjid atau surau terdekat ialah ${nearestMasjidName}.` : '';
    const masjidSuffixEn = nearestMasjidName ? ` Nearest prayer spot is ${nearestMasjidName}.` : '';

    if (minsRemaining <= 0) {
      return isBm
        ? `Peringatan waktu solat Muslim. Waktu solat ${prayerName} telah masuk pada pukul ${time12h}.${masjidSuffixBm}`
        : `Muslim prayer reminder. ${prayerName} prayer time has begun at ${time12h}.${masjidSuffixEn}`;
    }
    return isBm
      ? `Peringatan waktu solat Muslim. Waktu solat ${prayerName} akan masuk dalam ${minsRemaining} minit pada pukul ${time12h}.${masjidSuffixBm}`
      : `Muslim prayer reminder. ${prayerName} prayer time is coming soon in ${minsRemaining} minutes at ${time12h}.${masjidSuffixEn}`;
  };

  const toggleMuslimPrayerAlerts = () => {
    const nextVal = !isMuslimPrayerAlertsEnabled;
    setIsMuslimPrayerAlertsEnabled(nextVal);
    isMuslimPrayerAlertsEnabledRef.current = nextVal;
    try {
      localStorage.setItem('camgo_muslim_prayer_alerts', String(nextVal));
    } catch {
      // ignore
    }
    if (!nextVal) {
      setActivePrayerAlert(null);
    }
  };

  const triggerPreviewPrayerAlert = () => {
    const refPt = userGpsCoords || mapCenterCoords || { lat: 4.4715, lng: 101.3805 };
    const { place: nearestMasjid, distanceKm } = findNearestMasjidSurau(refPt.lat, refPt.lng);
    const targetInfo = nextPrayerInfo || {
      prayerKey: 'zohor',
      prayerName: 'Zohor',
      time12h: formatPrayerTime12h(prayerSchedule.zohor),
      minsRemaining: 15,
    };
    const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
    const voiceText = buildPrayerVoiceText(
      targetInfo.prayerName,
      targetInfo.minsRemaining,
      targetInfo.time12h,
      nearestMasjid ? ((isBm ? nearestMasjid.nameBm : '') || nearestMasjid.name) : null,
      isBm
    );
    setActivePrayerAlert({
      id: `prayer-preview-${Date.now()}`,
      prayerKey: targetInfo.prayerKey,
      prayerName: targetInfo.prayerName,
      timeStr: (prayerSchedule as any)[targetInfo.prayerKey] || prayerSchedule.zohor,
      time12h: targetInfo.time12h,
      minsRemaining: targetInfo.minsRemaining,
      status: targetInfo.minsRemaining <= 0 ? 'entered' : 'coming_soon',
      nearestMasjid,
      nearestDistanceKm: distanceKm,
      voiceText,
    });
    unlockAudioEngine(true);
    if (!isVoiceNavEnabled) togglePwaAudioAlerts(true);
    speakUtteranceMobileSafe(voiceText, true);
  };

  useEffect(() => {
    const evaluateMuslimPrayerSchedule = () => {
      const klNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kuala_Lumpur' }));
      const nowMins = klNow.getHours() * 60 + klNow.getMinutes();
      const dateKey = `${klNow.getFullYear()}-${klNow.getMonth() + 1}-${klNow.getDate()}`;

      const fardhPrayers: Array<{ key: keyof PrayerTimesSchedule; label: string }> = [
        { key: 'subuh', label: 'Subuh' },
        { key: 'zohor', label: 'Zohor' },
        { key: 'asar', label: 'Asar' },
        { key: 'maghrib', label: 'Maghrib' },
        { key: 'isyak', label: 'Isyak' },
      ];

      const parseMins = (hhmm: string) => {
        const m = String(hhmm || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) return 0;
        return Number(m[1]) * 60 + Number(m[2]);
      };

      let upcomingNext: { prayerKey: string; prayerName: string; time12h: string; minsRemaining: number } | null = null;
      let alertCandidate: {
        prayerKey: string;
        prayerName: string;
        timeStr: string;
        time12h: string;
        minsRemaining: number;
        status: 'coming_soon' | 'entered';
      } | null = null;

      for (const p of fardhPrayers) {
        const timeStr = prayerSchedule[p.key];
        const pMins = parseMins(timeStr);
        const diff = pMins - nowMins;
        if (diff > 0 && (!upcomingNext || diff < upcomingNext.minsRemaining)) {
          upcomingNext = {
            prayerKey: p.key,
            prayerName: p.label,
            time12h: formatPrayerTime12h(timeStr),
            minsRemaining: diff,
          };
        }
        // Alert window: coming soon within 30 mins OR entered within last 5 mins
        if (diff <= 30 && diff >= -5) {
          alertCandidate = {
            prayerKey: p.key,
            prayerName: p.label,
            timeStr,
            time12h: formatPrayerTime12h(timeStr),
            minsRemaining: diff,
            status: diff <= 0 ? 'entered' : 'coming_soon',
          };
          break;
        }
      }

      if (!upcomingNext) {
        const subuhTime = prayerSchedule.subuh;
        const subuhMins = parseMins(subuhTime) + 24 * 60;
        upcomingNext = {
          prayerKey: 'subuh',
          prayerName: 'Subuh',
          time12h: formatPrayerTime12h(subuhTime),
          minsRemaining: subuhMins - nowMins,
        };
      }
      setNextPrayerInfo(upcomingNext);

      if (!isMuslimPrayerAlertsEnabledRef.current || !alertCandidate) {
        return;
      }

      const refPt = userGpsCoords || mapCenterCoords || { lat: 4.4715, lng: 101.3805 };
      const { place: nearestMasjid, distanceKm } = findNearestMasjidSurau(refPt.lat, refPt.lng);
      const isBm = mapVoiceLangRef.current === 'bm' || language === 'bm';
      const voiceText = buildPrayerVoiceText(
        alertCandidate.prayerName,
        alertCandidate.minsRemaining,
        alertCandidate.time12h,
        nearestMasjid ? ((isBm ? nearestMasjid.nameBm : '') || nearestMasjid.name) : null,
        isBm
      );

      const triggerKey = `${dateKey}:${alertCandidate.prayerKey}:${alertCandidate.status}`;
      if (!triggeredPrayerKeysRef.current.has(triggerKey)) {
        triggeredPrayerKeysRef.current.add(triggerKey);
        setActivePrayerAlert({
          id: `prayer-${triggerKey}`,
          ...alertCandidate,
          nearestMasjid,
          nearestDistanceKm: distanceKm,
          voiceText,
        });
        speakInstruction(voiceText, 'geofence');
      } else {
        // Keep active banner countdown refreshed if still visible
        setActivePrayerAlert((prev) =>
          prev && prev.prayerKey === alertCandidate!.prayerKey && prev.status === alertCandidate!.status
            ? {
                ...prev,
                minsRemaining: alertCandidate!.minsRemaining,
                nearestMasjid,
                nearestDistanceKm: distanceKm,
                voiceText,
              }
            : prev
        );
      }
    };

    evaluateMuslimPrayerSchedule();
    const timer = window.setInterval(evaluateMuslimPrayerSchedule, 30000);
    return () => window.clearInterval(timer);
  }, [prayerSchedule, isMuslimPrayerAlertsEnabled, userGpsCoords, language, mapVoiceLang]);

  // Invalidate Leaflet tile layout cleanly whenever toggling 3D Driver's Perspective stage size
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;
    const tA = setTimeout(() => map.invalidateSize({ animate: false }), 30);
    const tB = setTimeout(() => map.invalidateSize({ animate: false }), 220);
    const tC = setTimeout(() => map.invalidateSize({ animate: false }), 650);
    return () => {
      clearTimeout(tA);
      clearTimeout(tB);
      clearTimeout(tC);
    };
  }, [is3dDriverMode]);

  // Nearby Attractions, Food & Beverages, and Gas Stations Proximity Engine (2.5 km radius ONLY)
  const nearbyAttractions = useMemo(() => {
    const refPoint = userGpsCoords || mapCenterCoords;
    if (!refPoint) return [];

    const results: Array<{ place: Place; distanceKm: number; poiKind: 'attraction' | 'food' | 'fuel' }> = [];
    livePlaces.forEach((p) => {
      if (!isAllowedVoiceAlertPoi(p)) return;
      const lat = Number(p.coordinates?.lat ?? (p as any).lat ?? 0);
      const lng = Number(p.coordinates?.lng ?? (p as any).lng ?? 0);
      if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) return;

      const poiKind: 'attraction' | 'food' | 'fuel' = isGasStationPoi(p)
        ? 'fuel'
        : isTravelTourismPoi(p)
          ? 'attraction'
          : 'food';

      const dist = calculateDistanceKm(refPoint.lat, refPoint.lng, lat, lng);
      if (dist <= 2.5) {
        results.push({ place: p, distanceKm: dist, poiKind });
      }
    });

    return results.sort((a, b) => a.distanceKm - b.distanceKm);
  }, [livePlaces, userGpsCoords, mapCenterCoords]);

  const nearbyAttractionsSignature = useMemo(() => {
    if (nearbyAttractions.length === 0) return '';
    return `${nearbyAttractions.length}:${nearbyAttractions
      .slice(0, 4)
      .map((item) => item.place.id)
      .join(',')}`;
  }, [nearbyAttractions]);

  const buildNearbyVoiceText = (items: typeof nearbyAttractions, voiceLang?: 'bm' | 'en') => {
    const activeLang = voiceLang || mapVoiceLangRef.current || (language === 'bm' ? 'bm' : 'en');
    const isBm = activeLang === 'bm';
    const count = items.length;
    const topNames = items
      .slice(0, 2)
      .map((item) => (isBm ? item.place.nameBm || item.place.name : item.place.name))
      .join(', ');
    if (isBm) {
      return count === 1
        ? `Terdapat 1 lokasi pelancongan, makanan, atau stesen minyak berhampiran anda: ${topNames}.`
        : `Terdapat ${count} lokasi pelancongan, makanan dan minuman, atau stesen minyak berhampiran anda, termasuk ${topNames}.`;
    }
    return count === 1
      ? `There is 1 Highland tourism, dining, or gas station spot nearby: ${topNames}.`
      : `There are ${count} Highland tourism, food & beverage, and gas station spots nearby, including ${topNames}.`;
  };

  useEffect(() => {
    if (!nearbyAttractionsSignature || nearbyAttractions.length === 0) return;
    if (dismissedNearbySig === nearbyAttractionsSignature) return;

    const now = Date.now();
    const sameSig = lastSpokenNearbyRef.current.sig === nearbyAttractionsSignature;
    const cooldownElapsed = now - lastSpokenNearbyRef.current.timestamp > 45000;

    if (!sameSig || cooldownElapsed) {
      lastSpokenNearbyRef.current = { sig: nearbyAttractionsSignature, timestamp: now };
      if (isVoiceNavEnabled) {
        speakInstruction(buildNearbyVoiceText(nearbyAttractions, mapVoiceLang), 'nearby');
      }
    }
  }, [nearbyAttractionsSignature, isVoiceNavEnabled, language, mapVoiceLang]);

  useEffect(() => {
    const isAnyDirectoryPopupExpanded = Boolean(
      (selectedPlace && (!isPlaceCardMinimized || is3dDriverMode)) || selectedTownshipHubModal
    );
    const isVisible =
      mapToolsVisibility.alertBanners &&
      !activeGeofenceBanner &&
      !isAnyDirectoryPopupExpanded &&
      nearbyAttractions.length > 0 &&
      dismissedNearbySig !== nearbyAttractionsSignature;

    if (!isVisible) return;
    const timer = window.setTimeout(() => {
      setDismissedNearbySig(nearbyAttractionsSignature);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [
    mapToolsVisibility.alertBanners,
    activeGeofenceBanner,
    selectedPlace,
    isPlaceCardMinimized,
    is3dDriverMode,
    selectedTownshipHubModal,
    nearbyAttractions.length,
    nearbyAttractionsSignature,
    dismissedNearbySig,
  ]);

  const handleAddReview = (placeId: string) => {
    if (!newReviewComment.trim()) return;
    const review: PlaceReview = {
      id: `rev_${Date.now()}`,
      placeId,
      authorName: newReviewAuthor.trim() || 'Highland Visitor',
      rating: newReviewRating,
      comment: newReviewComment.trim(),
      timestamp: new Date().toLocaleDateString()
    };

    const existingTarget = livePlaces.find((p) => p.id === placeId) || selectedPlace;
    const existingReviews = existingTarget?.reviews || [];
    const savedStorage = localStorage.getItem(`camgo_reviews_${placeId}`);
    const parsedStorage = savedStorage ? JSON.parse(savedStorage) : existingReviews;
    const updatedReviews = [review, ...parsedStorage.filter((r: PlaceReview) => r.id !== review.id)];
    const newRating = Number((updatedReviews.reduce((acc: number, r: PlaceReview) => acc + r.rating, 0) / updatedReviews.length).toFixed(1));

    setLivePlaces(prev => prev.map(p => {
      if (p.id === placeId) {
        return {
          ...p,
          reviews: updatedReviews,
          reviewsCount: updatedReviews.length,
          rating: newRating
        };
      }
      return p;
    }));

    if (selectedPlace && selectedPlace.id === placeId) {
      onSelectPlace({
        ...selectedPlace,
        reviews: updatedReviews,
        reviewsCount: updatedReviews.length,
        rating: newRating
      });
    }

    firebaseService.addPlaceReview(placeId, review).catch((err) => {
      console.warn('Could not persist place review:', err);
    });

    setNewReviewComment('');
    setNewReviewAuthor('');
    setNewReviewRating(5);
  };

  const filteredPlaces = livePlaces.map(p => {
    const saved = localStorage.getItem(`camgo_reviews_${p.id}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const avg = Number((parsed.reduce((acc: number, r: PlaceReview) => acc + (Number(r.rating) || 0), 0) / parsed.length).toFixed(1));
          return { ...p, reviews: parsed, reviewsCount: parsed.length, rating: avg };
        }
      } catch (e) {
        // ignore
      }
    }
    return p;
  }).filter((p) => {
    const matchCat =
      activeCategory === 'all' ||
      p.category === activeCategory ||
      ((activeCategory === 'travel_tourism' || activeCategory === 'attraction') &&
        (p.category === 'attraction' || p.category === 'travel_tourism')) ||
      ((activeCategory === 'shopping' || activeCategory === 'business') &&
        (p.category === 'business' || p.category === 'shopping')) ||
      ((activeCategory === 'services_utilities' || activeCategory === 'local_services') &&
        (p.category === 'services_utilities' || p.category === 'local_services'));
    const matchTown = activeTownship === 'all' || p.township === activeTownship;
    const matchSub = activeSubCategory === 'all' || p.subCategory === activeSubCategory;
    const matchRadius = proximityRadius === 'all' || !userGpsCoords ? true : (() => {
      const lat = parseCoord(p.coordinates?.lat);
      const lng = parseCoord(p.coordinates?.lng);
      if (lat === 0 || lng === 0) return false;
      const dist = calculateDistanceKm(userGpsCoords.lat, userGpsCoords.lng, lat, lng);
      return dist <= Number(proximityRadius);
    })();
    return matchCat && matchTown && matchSub && matchRadius;
  });

  // Dynamic counts for category and township dropdown badges
  const placeCounts = useMemo(() => {
    const counts: Record<string, number> = { all: livePlaces.length };
    livePlaces.forEach((p) => {
      if (p.category) counts[p.category] = (counts[p.category] || 0) + 1;
      if (p.township) counts[p.township] = (counts[p.township] || 0) + 1;
      if (p.subCategory) counts[p.subCategory] = (counts[p.subCategory] || 0) + 1;
    });
    return counts;
  }, [livePlaces]);

  const handleSelectCategory = (cat: MainCategory | 'all', subCat: string | 'all' = 'all') => {
    setActiveCategory(cat);
    setActiveSubCategory(subCat);
  };

  const handleSelectTownship = (town: Township | 'all') => {
    setActiveTownship(town);
    if (town !== 'all' && TOWNSHIP_COORDS[town] && mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([TOWNSHIP_COORDS[town].lat, TOWNSHIP_COORDS[town].lng], 14, {
        duration: 1.0,
      });
    }
  };

  const handleResetFilters = () => {
    setActiveCategory('all');
    setActiveTownship('all');
    setActiveSubCategory('all');
  };

  // Helper to parse coordinate safely (number, string, comma decimal)
  const parseCoord = (val: any): number => {
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    if (typeof val === 'string') {
      const num = parseFloat(val.replace(',', '.').trim());
      return isNaN(num) ? 0 : num;
    }
    return 0;
  };

  // Category visual mapping for crisp SVG highland pins (font-independent across all OS/browsers)
  const getCategoryPinStyle = (cat?: string, subCat?: string) => {
    switch (cat) {
      case 'accommodation':
        if (subCat === 'camping_glamping') return { pinColor: '#2563eb', iconKey: 'tent', label: 'Glamping & Camp' };
        if (subCat === 'jungle_lodge') return { pinColor: '#2563eb', iconKey: 'home', label: 'Jungle Lodge' };
        if (subCat === 'hostels_roomstay') return { pinColor: '#2563eb', iconKey: 'bed', label: 'Hostels / Roomstay' };
        if (subCat === 'homestay' || subCat === 'chalets') return { pinColor: '#2563eb', iconKey: 'home', label: 'Chalet & Homestay' };
        return { pinColor: '#1d4ed8', iconKey: 'building', label: 'Hotel & Resort' };

      case 'food':
        if (subCat === 'steamboats') return { pinColor: '#ea580c', iconKey: 'steamboat', label: 'Steamboat' };
        if (subCat === 'cafes') return { pinColor: '#c2410c', iconKey: 'coffee', label: 'Cafe' };
        if (subCat === 'cake_shop_bakery') return { pinColor: '#c2410c', iconKey: 'coffee', label: 'Cake Shop & Bakery' };
        if (subCat === 'tea_houses') return { pinColor: '#c2410c', iconKey: 'coffee', label: 'Tea Houses' };
        if (subCat === 'night_markets_street') return { pinColor: '#f97316', iconKey: 'streetfood', label: 'Street Food' };
        return { pinColor: '#ea580c', iconKey: 'utensils', label: 'Food & Dining' };

      case 'travel_tourism':
      case 'attraction':
        if (subCat === 'agrotourism_farms') return { pinColor: '#16a34a', iconKey: 'strawberry', label: 'Farm & Agrotourism' };
        if (subCat === 'outdoor_adventure') return { pinColor: '#059669', iconKey: 'trees', label: 'Nature & Adventure' };
        return { pinColor: '#10b981', iconKey: 'mountain', label: 'Sightseeing & Attraction' };

      case 'transport':
        if (subCat === 'car_bike_rentals') return { pinColor: '#0284c7', iconKey: 'scooter', label: 'Motorbike / Car Rental' };
        if (subCat === 'fuel_ev_charging') return { pinColor: '#0ea5e9', iconKey: 'zap', label: 'EV & Fuel' };
        if (subCat === 'taxi_ehailing') return { pinColor: '#0284c7', iconKey: 'taxi', label: 'Taxi & E-Hailing' };
        if (subCat === 'tyre_shop') return { pinColor: '#0284c7', iconKey: 'wheel', label: 'Tyre Shop' };
        if (subCat === 'car_battery_shop') return { pinColor: '#0284c7', iconKey: 'battery', label: 'Car Battery Shop' };
        if (subCat === 'auto_repair_roadside') return { pinColor: '#0284c7', iconKey: 'wrench', label: 'Auto Repair & Roadside' };
        if (subCat === 'motor_shop_repair') return { pinColor: '#0284c7', iconKey: 'wrench', label: 'Motor Shop & Motor Repair' };
        return { pinColor: '#0369a1', iconKey: 'car', label: 'Transport' };

      case 'local_services':
        if (subCat === 'public_toilets_restrooms') return { pinColor: '#0d9488', iconKey: 'pin', label: 'Public Restroom' };
        if (subCat === 'clinic_hospital') return { pinColor: '#e11d48', iconKey: 'clinic', label: 'Clinic / Hospital' };
        if (subCat === 'health_wellness') return { pinColor: '#e11d48', iconKey: 'clinic', label: 'Clinic & Hospital' };
        if (subCat === 'banking_financial') return { pinColor: '#0d9488', iconKey: 'bank', label: 'ATM & Banking' };
        return { pinColor: '#0f766e', iconKey: 'building', label: 'Local Services' };

      case 'shopping':
        if (subCat === 'fresh_markets_produce') return { pinColor: '#d97706', iconKey: 'leaf', label: 'Fresh Market' };
        if (subCat === 'souvenirs_handicrafts') return { pinColor: '#b45309', iconKey: 'gift', label: 'Souvenirs & Crafts' };
        if (subCat === 'telecommunication') return { pinColor: '#0284c7', iconKey: 'signal', label: 'Telecommunication' };
        if (subCat === 'gadgets') return { pinColor: '#7c3aed', iconKey: 'phone', label: 'Gadgets' };
        return { pinColor: '#d97706', iconKey: 'bag', label: 'Shopping' };

      case 'masjid_surau':
        return { pinColor: '#15803d', iconKey: 'mosque', label: 'Masjid & Surau' };

      case 'place_of_worship':
        if (subCat === 'buddhist_taoist_temple') return { pinColor: '#b45309', iconKey: 'temple', label: 'Buddhist & Taoist Temple' };
        if (subCat === 'hindu_temple') return { pinColor: '#c2410c', iconKey: 'temple', label: 'Hindu Temple' };
        if (subCat === 'christian_church') return { pinColor: '#4f46e5', iconKey: 'church', label: 'Church & Chapel' };
        if (subCat === 'sikh_gurdwara') return { pinColor: '#d97706', iconKey: 'temple', label: 'Gurdwara Sahib' };
        return { pinColor: '#9333ea', iconKey: 'temple', label: 'Place of Worship' };

      case 'services_utilities':
        if (subCat === 'cooking_gas_delivery') return { pinColor: '#6366f1', iconKey: 'flame', label: 'Gas Delivery' };
        if (subCat === 'photography_studio') return { pinColor: '#6366f1', iconKey: 'camera', label: 'Photography Studio' };
        return { pinColor: '#6366f1', iconKey: 'wrench', label: 'Utilities & Repairs' };

      case 'business':
        return { pinColor: '#7c3aed', iconKey: 'briefcase', label: 'Business & Office' };

      default:
        return { pinColor: '#059669', iconKey: 'pin', label: 'Place' };
    }
  };

  const isEssentialPlace = (p: Place): boolean => {
    const essentialSubs = new Set([
      'fuel_ev_charging',
      'clinic_hospital',
      'health_wellness',
      'auto_repair_roadside',
      'motor_shop_repair',
      'tyre_shop',
      'car_battery_shop',
    ]);
    if (p.subCategory && essentialSubs.has(p.subCategory)) return true;
    const haystack = `${p.name || ''} ${p.subCategory || ''}`.toLowerCase();
    return (
      haystack.includes('ev charg') ||
      haystack.includes('ev charging') ||
      haystack.includes('klinik') ||
      haystack.includes('clinic') ||
      haystack.includes('hospital') ||
      haystack.includes('workshop') ||
      haystack.includes('bengkel') ||
      haystack.includes('tyre') ||
      haystack.includes('tayar')
    );
  };

  // Render Markers on Map - creates clustered badges at zoom < 14 and individual 24px mobile / 36px desktop pins
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    const createSingleMarker = (
      place: Place,
      lat: number,
      lng: number,
      mapInstance: L.Map,
      isMobileViewport: boolean
    ) => {
      const { pinColor, iconKey, label } = getCategoryPinStyle(place.category, place.subCategory);
      const isSelected = selectedPlace?.id === place.id;
      const pinDiameter = isMobileViewport ? (isSelected ? 34 : 24) : (isSelected ? 44 : 36);
      const iconPx = isMobileViewport ? (isSelected ? 16 : 12) : (isSelected ? 20 : 16);
      const borderWidth = isSelected ? (isMobileViewport ? '2.5px' : '3px') : (isMobileViewport ? '2px' : '2.5px');
      const pinSvg = buildMarkerSvg(iconKey, iconPx, '#ffffff');
      const badgeSvg = buildMarkerSvg(iconKey, 11, pinColor);

      const customIcon = L.divIcon({
        className: 'custom-highland-marker',
        html: `
          <div style="
            background: ${pinColor};
            width: ${pinDiameter}px;
            height: ${pinDiameter}px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            border: ${borderWidth} solid ${isSelected ? '#facc15' : 'white'};
            box-shadow: ${isSelected ? '0 0 22px rgba(250, 204, 21, 0.95), 0 4px 14px rgba(0,0,0,0.6)' : '0 2px 10px rgba(0,0,0,0.42)'};
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          ">
            ${pinSvg}
          </div>
        `,
        iconSize: [pinDiameter, pinDiameter],
        iconAnchor: [pinDiameter / 2, pinDiameter / 2],
        popupAnchor: [0, -(pinDiameter / 2 + 4)],
      });

      const marker = L.marker([lat, lng], {
        icon: customIcon,
        zIndexOffset: isSelected ? 1000 : 0,
      }).addTo(mapInstance);

      // Tooltip on hover
      marker.bindTooltip(`
        <div style="font-family: inherit; font-size: 11px; padding: 2px 4px;">
          <div style="font-weight: 800; color: #f8fafc;">${place.name}</div>
          <div style="font-size: 9.5px; color: #94a3b8; display: flex; gap: 4px; align-items: center; margin-top: 2px;">
            <span style="display:inline-flex;align-items:center;gap:3px;">${badgeSvg} ${label}</span>
            <span>•</span>
            <span>${place.township}</span>
            <span>•</span>
            <span style="color: #facc15; font-weight: 700;">★ ${place.rating || '4.8'}</span>
          </div>
        </div>
      `, {
        direction: 'top',
        offset: [0, -34],
        opacity: 0.98,
        className: 'highland-map-tooltip',
      });

      // Rich click popup
      const descText = language === 'bm' && place.descriptionBm ? place.descriptionBm : (place.description || '');
      const popupHtml = `
        <div style="width: 250px; font-family: inherit; color: #f8fafc; padding: 4px;">
          ${safeSrc(place.imageUrl) ? `
            <div style="width: 100%; height: 115px; border-radius: 12px; overflow: hidden; margin-bottom: 8px; background: #1c1917; border: 1px solid rgba(255,255,255,0.1);">
              <img src="${safeSrc(place.imageUrl, DEFAULT_PLACE_IMAGE)}" alt="${place.name}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.style.display='none'" />
            </div>
          ` : ''}
          <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px;">
            <span style="display:inline-flex;align-items:center;gap:4px;background: ${pinColor}22; color: ${pinColor}; border: 1px solid ${pinColor}44; font-size: 9.5px; font-weight: 800; padding: 2px 6px; border-radius: 6px; text-transform: uppercase;">
              ${badgeSvg} ${label}
            </span>
            <span style="font-size: 10.5px; color: #a8a29e; font-weight: 600;">${place.township}</span>
          </div>
          <h4 style="font-size: 13.5px; font-weight: 800; color: #ffffff; margin: 0 0 4px 0; line-height: 1.25;">
            ${place.name}
          </h4>
          <div style="display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; color: #d6d3d1; margin-bottom: 6px;">
            <span style="color: ${place.reviewsCount > 0 && place.rating > 0 ? '#facc15' : '#a8a29e'}; font-weight: 700;">${place.reviewsCount > 0 && place.rating > 0 ? `★ ${place.rating.toFixed(1)} <span style="color: #78716c; font-weight: 400;">(${place.reviewsCount})</span>` : (language === 'bm' ? 'Baharu · Belum ada penilaian' : 'New / No ratings yet')}</span>
            <span style="color: #34d399; font-weight: 700;">${place.elevation || '1,500m'}</span>
          </div>
          <p style="font-size: 11px; color: #a8a29e; margin: 0 0 10px 0; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
            ${descText}
          </p>
          <button id="btn-select-${place.id}" style="width: 100%; background: #059669; color: white; border: none; padding: 7px 12px; border-radius: 10px; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 4px 12px rgba(5, 150, 105, 0.4);">
            ${buildMarkerSvg('pin', 12, '#ffffff')} <span>${language === 'bm' ? 'Pilih Tempat & Laluan' : 'Select Place & Route'}</span>
          </button>
        </div>
      `;

      marker.bindPopup(popupHtml, {
        maxWidth: 280,
        className: 'highland-leaflet-popup',
      });

      marker.on('popupopen', () => {
        if (is3dDriverModeRef.current) {
          marker.closePopup();
          setIsPlaceCardMinimized(false);
          onSelectPlace(place);
          return;
        }
        const btn = document.getElementById(`btn-select-${place.id}`);
        if (btn) {
          btn.onclick = (e) => {
            e.stopPropagation();
            console.log('[InteractiveMap] Dispatching navigation prompt for:', place.name);
            window.dispatchEvent(new CustomEvent('open-navigation-prompt', { detail: place }));
            marker.closePopup();
          };
        }
      });

      marker.on('click', () => {
        setIsPlaceCardMinimized(false);
        onSelectPlace(place);
        if (is3dDriverModeRef.current) {
          marker.closePopup();
        }
      });

      markersRef.current[place.id] = marker;
    };

    const renderMarkers = () => {
      Object.values(markersRef.current).forEach((m) => m.remove());
      markersRef.current = {};

      const currentZoom = map.getZoom();
      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
      const hasExplicitFilter =
        activeCategory !== 'all' ||
        activeSubCategory !== 'all' ||
        activeTownship !== 'all' ||
        proximityRadius !== 'all';
      const showGeneralPois = mapLayerMode === 'all' || hasExplicitFilter || currentZoom >= 14;

      const basePlaces = showGeneralPois
        ? filteredPlaces
        : filteredPlaces.filter((p) => isEssentialPlace(p));

      const placesToRender = [...basePlaces];
      if (selectedPlace && !placesToRender.some((p) => p.id === selectedPlace.id)) {
        placesToRender.push(selectedPlace);
      }

      const resolvedItems = placesToRender.map((place) => {
        const rawLat = place.coordinates?.lat ?? (place as any).lat ?? (place as any).latitude;
        const rawLng = place.coordinates?.lng ?? (place as any).lng ?? (place as any).longitude;
        const lat = parseCoord(rawLat);
        const lng = parseCoord(rawLng);
        const defaultCoord = TOWNSHIP_COORDS[place.township] || { lat: 4.475, lng: 101.385 };
        return {
          place,
          lat: lat !== 0 ? lat : defaultCoord.lat,
          lng: lng !== 0 ? lng : defaultCoord.lng,
        };
      });

      if (currentZoom < 14) {
        const cellSize = isMobileViewport ? 44 : 52;
        const buckets = new Map<string, Array<{ place: Place; lat: number; lng: number }>>();

        resolvedItems.forEach((item) => {
          if (selectedPlace && item.place.id === selectedPlace.id) {
            createSingleMarker(item.place, item.lat, item.lng, map, isMobileViewport);
            return;
          }
          const pt = map.latLngToLayerPoint([item.lat, item.lng]);
          const key = `${Math.floor(pt.x / cellSize)}:${Math.floor(pt.y / cellSize)}`;
          const list = buckets.get(key) || [];
          list.push(item);
          buckets.set(key, list);
        });

        buckets.forEach((bucket, bucketKey) => {
          if (bucket.length === 1) {
            const single = bucket[0];
            createSingleMarker(single.place, single.lat, single.lng, map, isMobileViewport);
            return;
          }

          const avgLat = bucket.reduce((sum, i) => sum + i.lat, 0) / bucket.length;
          const avgLng = bucket.reduce((sum, i) => sum + i.lng, 0) / bucket.length;
          const badgeSize = isMobileViewport ? 30 : 34;

          const clusterIcon = L.divIcon({
            className: 'custom-highland-cluster',
            html: `
              <div style="
                width: ${badgeSize}px;
                height: ${badgeSize}px;
                border-radius: 9999px;
                background: rgba(8, 20, 16, 0.94);
                border: 2px solid #10b981;
                color: #ecfdf5;
                font-size: ${isMobileViewport ? '11px' : '12px'};
                font-weight: 800;
                font-variant-numeric: tabular-nums;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 4px 14px rgba(0,0,0,0.5), 0 0 0 2px rgba(16, 185, 129, 0.2);
                cursor: pointer;
              ">
                ${bucket.length}
              </div>
            `,
            iconSize: [badgeSize, badgeSize],
            iconAnchor: [badgeSize / 2, badgeSize / 2],
          });

          const clusterMarker = L.marker([avgLat, avgLng], {
            icon: clusterIcon,
            zIndexOffset: 380,
          }).addTo(map);

          const previewNames = bucket
            .slice(0, 3)
            .map((b) => b.place.name)
            .join(', ');
          const extraCount = bucket.length > 3 ? ` +${bucket.length - 3}` : '';
          clusterMarker.bindTooltip(
            `<div style="font-family:inherit;font-size:11px;"><strong>${bucket.length} locations</strong><div style="color:#a7f3d0;font-size:10px;">${previewNames}${extraCount}</div></div>`,
            {
              direction: 'top',
              offset: [0, -(badgeSize / 2 + 4)],
              className: 'highland-map-tooltip',
            }
          );

          clusterMarker.on('click', () => {
            map.flyTo([avgLat, avgLng], Math.min(15, Math.max(currentZoom + 2, 14)), {
              duration: 0.7,
            });
          });

          markersRef.current[`cluster-${bucketKey}`] = clusterMarker;
        });
      } else {
        resolvedItems.forEach((item) => {
          createSingleMarker(item.place, item.lat, item.lng, map, isMobileViewport);
        });
      }
    };

    renderMarkers();
    map.invalidateSize();
    map.on('zoomend', renderMarkers);

    return () => {
      map.off('zoomend', renderMarkers);
    };
  }, [
    filteredPlaces,
    livePlaces,
    selectedPlace,
    language,
    mapLayerMode,
    activeCategory,
    activeSubCategory,
    activeTownship,
    proximityRadius,
  ]);

  useEffect(() => {
    setIsPlaceCardMinimized(false);
    if (!selectedPlace) {
      setCardZoom(1);
      return;
    }
    setCardZoom(1);
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    const defaultCoord = TOWNSHIP_COORDS[selectedPlace.township] || { lat: 4.475, lng: 101.385 };
    const lat = parseCoord(selectedPlace.coordinates?.lat ?? (selectedPlace as any).lat ?? (selectedPlace as any).latitude);
    const lng = parseCoord(selectedPlace.coordinates?.lng ?? (selectedPlace as any).lng ?? (selectedPlace as any).longitude);
    const validLat = lat !== 0 ? lat : defaultCoord.lat;
    const validLng = lng !== 0 ? lng : defaultCoord.lng;

    // Offset so the pin stays in the visible upper portion of the screen above the bottom sheet on mobile, and to the right on desktop
    // Do not hijack active turn-by-turn route camera when viewing directory pin in Low-Horizon 3D mode
    if (!activeRouteRef.current) {
      const isMobile = window.innerWidth < 768;
      const targetLat = isMobile ? validLat - 0.0055 : validLat;
      const targetLng = isMobile ? validLng : validLng - 0.005;

      map.flyTo([targetLat, targetLng], 15, {
        duration: 1.0,
        easeLinearity: 0.25,
      });
    }

    setAnalyzingTraffic(true);
    geminiService
      .analyzePlaceTraffic(selectedPlace)
      .then((res) => {
        setTrafficResult(res);
        setAnalyzingTraffic(false);
      })
      .catch(() => setAnalyzingTraffic(false));
  }, [selectedPlace]);

  const handleLocateMe = () => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    if (!('geolocation' in navigator)) {
      map.flyTo(defaultCenter, 14);
      return;
    }

    setIsLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingUser(false);
        const { latitude, longitude } = pos.coords;
        setUserGpsCoords({ lat: latitude, lng: longitude });

        const userIcon = L.divIcon({
          className: 'user-location-marker',
          html: `
            <div style="position: relative; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center;">
              <div style="position: absolute; inset: -8px; border-radius: 9999px; background: rgba(16, 185, 129, 0.45); animation: ping 1.5s infinite;"></div>
              <div style="width: 20px; height: 20px; border-radius: 9999px; background: #10b981; border: 3px solid white; box-shadow: 0 2px 12px rgba(0,0,0,0.65);"></div>
            </div>
          `,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });

        if (userLocationMarkerRef.current) {
          userLocationMarkerRef.current.setLatLng([latitude, longitude]);
          userLocationMarkerRef.current.setIcon(userIcon);
        } else {
          userLocationMarkerRef.current = L.marker([latitude, longitude], { icon: userIcon, zIndexOffset: 1100 }).addTo(map);
        }

        userLocationMarkerRef.current.bindTooltip(
          language === 'bm' ? 'Lokasi GPS Anda' : 'Your GPS Location',
          { direction: 'top', className: 'text-xs font-bold' }
        );

        map.flyTo([latitude, longitude], 15, {
          duration: 1.2,
          easeLinearity: 0.25,
        });
      },
      (err) => {
        setIsLocatingUser(false);
        console.warn('[InteractiveMap] Geolocation error:', err);
        map.flyTo(defaultCenter, 14);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const clampedPitch = Math.min(DRIVER_CAMERA_MAX_PITCH, Math.max(DRIVER_CAMERA_MIN_PITCH, cameraPitch));

  const TRAFFIC_ZONE_FILTERS: {
    id: string;
    label: string;
    coords: [number, number];
    zoom: number;
    corridorId?: 'simpang-pulai' | 'tapah' | 'sungai-koyan';
    township?: Township | 'all';
  }[] = [
    { id: 'all', label: language === 'bm' ? 'Semua Zon' : 'All Zones', coords: [4.482, 101.385], zoom: 11, township: 'all' },
    { id: 'simpang-pulai', label: 'Simpang Pulai', coords: [4.575, 101.312], zoom: 12, corridorId: 'simpang-pulai', township: 'all' },
    { id: 'tapah', label: 'Tapah Route', coords: [4.331, 101.328], zoom: 12, corridorId: 'tapah', township: 'all' },
    { id: 'brinchang', label: 'Brinchang', coords: [4.4926, 101.3892], zoom: 14, township: 'Brinchang' },
    { id: 'tanah-rata', label: 'Tanah Rata', coords: [4.4718, 101.3767], zoom: 14, township: 'Tanah Rata' },
    { id: 'ringlet', label: 'Ringlet', coords: [4.414, 101.382], zoom: 14, township: 'Ringlet' },
    { id: 'kea-farm', label: 'Kea Farm', coords: [4.5028, 101.4072], zoom: 14, township: 'Kea Farm' },
    { id: 'sungai-koyan', label: 'Sungai Koyan', coords: [4.351, 101.528], zoom: 12, corridorId: 'sungai-koyan', township: 'all' },
  ];

  const handleSelectZoneChip = (zone: (typeof TRAFFIC_ZONE_FILTERS)[number]) => {
    setActiveTrafficZone(zone.id);
    if (zone.township !== undefined) {
      setActiveTownship(zone.township);
    }
    if (zone.corridorId) {
      setSelectedCorridorId(zone.corridorId);
      handleSelectCorridorOnMap(zone.corridorId);
    } else if (corridorLayerRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(corridorLayerRef.current);
      corridorLayerRef.current = null;
    }
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo(zone.coords, zone.zoom, { duration: 0.9 });
    }
  };

  return (
    <div
      className="flex flex-col h-[100dvh] sm:h-full w-full relative min-h-0 bg-[#081410] overflow-hidden"
      onPointerDown={() => unlockAudioEngine(false)}
    >
      {/* COMPACT 52PX SINGLE-LINE HEADER */}
      {!activeRoute && !isCalculatingRoute && (
        <header className="shrink-0 bg-[#08130f]/92 backdrop-blur-md border-b border-white/10 z-50 relative">
          <div className="h-[52px] min-h-[52px] px-2.5 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
              <h2 className="whitespace-nowrap font-heading font-semibold text-[14.5px] sm:text-lg text-white tracking-tight">
                Highland Navigation
              </h2>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-[#0e261d] border border-emerald-500/35 text-[9.5px] sm:text-[10px] font-mono font-bold text-emerald-300 tracking-wide whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span>LIVE</span>
              </span>

              {mapToolsVisibility.searchBar && (
                <button
                  type="button"
                  onClick={() => setIsMapSearchOpen((prev) => !prev)}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                    isMapSearchOpen
                      ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                      : 'bg-white/5 hover:bg-white/15 text-stone-200 border-white/10'
                  }`}
                  aria-label="Search map places and routes"
                  title={language === 'bm' ? 'Cari lokasi & laluan' : 'Search places & routes'}
                >
                  <Search className="w-4 h-4" />
                </button>
              )}

              {/* Filter Popover Button */}
              <div className="relative" ref={filterMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    setIsZoneMenuOpen(false);
                    setIsFilterMenuOpen((prev) => !prev);
                  }}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 ${
                    isFilterMenuOpen ||
                    mapLayerMode === 'all' ||
                    proximityRadius !== 'all' ||
                    activeTownship !== 'all' ||
                    activeCategory !== 'all'
                      ? 'bg-emerald-600/90 text-white border-emerald-400/60 shadow-sm'
                      : 'bg-white/5 hover:bg-white/15 text-stone-200 border-white/10'
                  }`}
                  title={language === 'bm' ? 'Tapis Peta' : 'Filter Map'}
                  aria-expanded={isFilterMenuOpen}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                </button>

                {isFilterMenuOpen && (
                  <div className="fixed inset-x-2.5 top-[58px] sm:inset-x-auto sm:absolute sm:right-0 sm:top-11 z-[75] sm:w-72 max-h-[68vh] overflow-y-auto rounded-2xl bg-[#081410]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-3 space-y-3.5 text-stone-100 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-stone-200 tracking-wide">
                        {language === 'bm' ? 'Tapis Direktori & Jarak' : 'Map Filters'}
                      </span>
                      <div className="flex items-center gap-2">
                        {(mapLayerMode === 'all' || activeCategory !== 'all' || proximityRadius !== 'all' || activeTownship !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setMapLayerMode('essentials');
                              handleResetFilters();
                              setProximityRadius('all');
                              setActiveTrafficZone('all');
                            }}
                            className="text-[10.5px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                          >
                            {language === 'bm' ? 'Set Semula' : 'Reset'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsFilterMenuOpen(false)}
                          className="p-1 rounded-lg bg-white/10 hover:bg-white/15 text-stone-300 hover:text-white cursor-pointer"
                          aria-label="Close filter menu"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Navigation Layer Mode: Essentials Only vs All POIs */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-1">
                        {language === 'bm' ? 'Mod Pin Peta' : 'POI Layer Mode'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMapLayerMode('essentials');
                            handleSelectCategory('all', 'all');
                          }}
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer border text-left ${
                            mapLayerMode === 'essentials' && activeCategory === 'all'
                              ? 'bg-emerald-600 text-white border-emerald-400/60'
                              : 'bg-stone-900/75 hover:bg-stone-800 text-stone-300 border-white/10'
                          }`}
                        >
                          {language === 'bm' ? 'Penting Sahaja' : 'Essentials Only'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMapLayerMode('all')}
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer border text-left ${
                            mapLayerMode === 'all'
                              ? 'bg-emerald-600 text-white border-emerald-400/60'
                              : 'bg-stone-900/75 hover:bg-stone-800 text-stone-300 border-white/10'
                          }`}
                        >
                          {language === 'bm' ? 'Semua Lokasi' : 'All POIs'}
                        </button>
                      </div>
                      <p className="text-[10px] text-stone-400 px-1 leading-snug">
                        {language === 'bm'
                          ? 'Hab, Bahaya, Pengecas EV, Klinik & Bengkel sentiasa dipapar. Makanan/penginapan muncul apabila zum >= 14.'
                          : 'Hubs, Hazards, EV, Clinics & Workshops always shown. Food & retail appear at zoom 14+ or via All POIs.'}
                      </p>
                    </div>

                    <div className="space-y-1 pt-2 border-t border-white/10">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-1">
                        {language === 'bm' ? 'Radius Berhampiran' : 'Proximity Radius'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['all', '5', '10', '25'] as const).map((rad) => (
                          <button
                            key={rad}
                            type="button"
                            onClick={() => {
                              if (rad !== 'all' && !userGpsCoords) handleLocateMe();
                              setProximityRadius(rad);
                            }}
                            className={`text-left px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-between border ${
                              proximityRadius === rad
                                ? 'bg-emerald-600 text-white border-emerald-400/50'
                                : 'bg-stone-900/75 hover:bg-stone-800 text-stone-300 border-white/10'
                            }`}
                          >
                            <span>{rad === 'all' ? (language === 'bm' ? 'Semua Jarak' : 'All Range') : `${rad} km`}</span>
                            {proximityRadius === rad && <span className="text-[10px]">✓</span>}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-1">
                        {language === 'bm' ? 'Kategori' : 'Categories'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMapLayerMode('all');
                          handleSelectCategory('all', 'all');
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'all' && mapLayerMode === 'all'
                            ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <span className="text-xs font-semibold">
                          {language === 'bm' ? 'Semua Kategori' : 'All Highland Spots'}
                        </span>
                        {activeCategory === 'all' && mapLayerMode === 'all' && <span className="text-[10px] text-emerald-300">✓</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('travel_tourism', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'travel_tourism' || activeCategory === 'attraction'
                            ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🌴</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Tarikan & Pelancongan' : 'Attractions & Tourism'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('accommodation', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'accommodation'
                            ? 'bg-teal-600/30 border-teal-400/70 text-teal-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🏨</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Penginapan & Hotel' : 'Stays & Accommodations'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('services_utilities', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'services_utilities' || activeCategory === 'local_services'
                            ? 'bg-blue-600/30 border-blue-400/70 text-blue-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🔧</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Perkhidmatan & Utiliti' : 'Services & Utilities'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('shopping', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'shopping' || activeCategory === 'business'
                            ? 'bg-pink-600/30 border-pink-400/70 text-pink-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🛍️</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Membeli-belah & Pasar' : 'Shopping & Markets'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('masjid_surau', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'masjid_surau'
                            ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🕌</span>
                          <span className="text-xs font-semibold">Masjid &amp; Surau</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectCategory('place_of_worship', 'all')}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          activeCategory === 'place_of_worship'
                            ? 'bg-purple-600/30 border-purple-400/70 text-purple-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🛕</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Rumah Ibadat' : 'Place of Worship'}
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBusTerminalPin((prev) => !prev)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all text-left cursor-pointer ${
                          showBusTerminalPin
                            ? 'bg-emerald-600/30 border-emerald-400/70 text-emerald-100 font-bold'
                            : 'bg-stone-900/65 hover:bg-stone-800 border-white/10 text-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">🚌</span>
                          <span className="text-xs font-semibold">
                            {language === 'bm' ? 'Terminal Bas (Terminal Freesia)' : 'Bus Terminal (Terminal Freesia)'}
                          </span>
                        </div>
                        {showBusTerminalPin && <span className="text-[10px] text-emerald-300">✓</span>}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {onClose && (
                <button
                  type="button"
                  onClick={() => {
                    stopAllVoiceAlerts();
                    onClose();
                  }}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Expandable MapSearchBar for destination routing, places & AI queries */}
          {isMapSearchOpen && mapToolsVisibility.searchBar && (
            <div className="absolute top-[52px] inset-x-0 z-[70] px-3 pt-2 pointer-events-auto">
              <div className="rounded-2xl bg-[#08130f]/95 backdrop-blur-xl border border-white/15 p-2 shadow-2xl">
                <MapSearchBar
                  mapRef={mapInstanceRef}
                  language={language}
                  localPlaces={livePlaces}
                  corridorItems={TRAFFIC_NAV_ITEMS}
                  tomTomApiKey={typeof window !== 'undefined' ? localStorage.getItem('tomtom_api_key') : null}
                  isAiSearching={isAiSearching}
                  onSelectLocalPlace={handleSelectPlaceOnMap}
                  onSelectCorridor={handleSelectTrafficNav}
                  onAiSearchSubmit={handleAiSearchSubmit}
                  onNavigateGeocodedResult={handleNavigateGeocodedPin}
                  anchorToParent={true}
                />
              </div>
            </div>
          )}
        </header>
      )}

      {/* Pinned Itinerary Banner when viewing planned stops on Main Map */}
      {pinnedItineraryStops.length > 0 && !activeRoute && (
        <div className="pointer-events-auto absolute top-[100px] left-1/2 -translate-x-1/2 z-[45] max-w-[92vw] px-3 py-1.5 rounded-xl bg-emerald-950/90 border border-emerald-400/50 text-emerald-100 text-xs font-semibold flex items-center gap-2.5 shadow-xl backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span className="truncate">
            {language === 'bm'
              ? `Itinerari Dipin: ${pinnedItineraryStops.length} hentian pada peta`
              : `Itinerary Pinned: ${pinnedItineraryStops.length} stops on map`}
          </span>
          <button
            type="button"
            onClick={() => {
              setPinnedItineraryStops([]);
              try {
                localStorage.removeItem('camgo_pinned_itinerary_stops_v1');
              } catch {
                // ignore
              }
            }}
            className="text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer shrink-0"
          >
            {language === 'bm' ? 'Padam' : 'Clear'}
          </button>
        </div>
      )}

      {/* ACTIVE NAVIGATION OR ROUTE CALCULATION TOP HUD BANNER */}
      {(activeRoute || isCalculatingRoute) && (
        <div className="pointer-events-none absolute top-3 inset-x-2.5 sm:inset-x-4 z-50 flex justify-center">
          <div className="w-full max-w-3xl relative">
            {activeRoute && mapToolsVisibility.navHud ? (
              <div className="pointer-events-auto select-none animate-in slide-in-from-top duration-300">
                <div className="rounded-2xl sm:rounded-3xl bg-emerald-700/92 backdrop-blur-2xl border border-emerald-400/40 shadow-2xl p-2.5 sm:p-4 text-white flex items-center justify-between gap-2 sm:gap-3">
                  <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-white text-emerald-800 flex items-center justify-center shrink-0 shadow-md">
                    {renderManeuverSvgIcon(activeRoute.steps[0]?.icon, 'w-5 h-5 sm:w-6 sm:h-6')}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 sm:gap-2">
                      <span className="text-base sm:text-2xl font-black tracking-tight text-white whitespace-nowrap">
                        {activeRoute.steps[0]?.distanceMeters > 0
                          ? activeRoute.steps[0].distanceMeters >= 1000
                            ? `${(activeRoute.steps[0].distanceMeters / 1000).toFixed(1)} km`
                            : `${activeRoute.steps[0].distanceMeters} m`
                          : 'Now'}
                      </span>
                      {activeRoute.steps[1] && (
                        <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium text-emerald-200/90 truncate">
                          <span>Then</span>
                          {renderManeuverSvgIcon(activeRoute.steps[1].icon, 'w-3 h-3 shrink-0')}
                          <span>
                            {activeRoute.steps[1].distanceMeters >= 1000
                              ? `${(activeRoute.steps[1].distanceMeters / 1000).toFixed(1)} km`
                              : `${activeRoute.steps[1].distanceMeters} m`}
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] sm:text-sm font-bold text-emerald-50 truncate leading-snug mt-0.5">
                      {mapVoiceLang === 'bm' || language === 'bm'
                        ? translateNavInstructionToBm(activeRoute.steps[0]?.instruction || `Laluan ke ${activeRoute.destinationName}`)
                        : (activeRoute.steps[0]?.instruction || `Navigate towards ${activeRoute.destinationName}`)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={toggleMapVoiceLang}
                    className="px-2 py-1 rounded-xl bg-black/25 hover:bg-black/40 text-[10px] font-black tracking-tight text-white transition-colors cursor-pointer shrink-0 border border-white/10 whitespace-nowrap"
                    title={
                      mapVoiceLang === 'bm'
                        ? 'Suara: Bahasa Malaysia (Klik untuk English)'
                        : 'Voice: English (Click for Bahasa Malaysia)'
                    }
                  >
                    {mapVoiceLang === 'bm' ? '🇲🇾 BM' : '🇬🇧 EN'}
                  </button>

                  <button
                    type="button"
                    onClick={handleClearRoute}
                    className="p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-black/30 hover:bg-black/50 text-white transition-colors cursor-pointer shrink-0"
                    title="End Navigation"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="pointer-events-auto rounded-2xl bg-stone-950/82 backdrop-blur-xl border border-white/15 shadow-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-300 truncate">
                  {language === 'bm' ? 'Mengira laluan...' : 'Calculating route...'}
                </span>
                {onClose && (
                  <button
                    type="button"
                    onClick={() => {
                      stopAllVoiceAlerts();
                      onClose();
                    }}
                    className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-stone-200 flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label="Close Map"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Primary Focus: Full-Viewport Interactive Map Container with Automatic 3D Driver Rig */}
      <div className="map-wrapper relative isolate z-0 w-full h-full flex-1 min-h-0 overflow-hidden select-none">
        {/* 3D Perspective Positioning & Heading-Up Camera Rig */}
        <div
          className={
            is3dDriverMode
              ? 'absolute left-1/2 top-[62%] w-[235%] h-[235%] -translate-x-1/2 -translate-y-1/2'
              : 'absolute inset-0 w-full h-full'
          }
          style={is3dDriverMode ? { perspective: '950px', perspectiveOrigin: '50% 42%' } : undefined}
        >
          <div
            className={`w-full h-full ${is3dDriverMode ? 'map-3d-stage' : ''}`}
            style={{
              transform: is3dDriverMode
                ? `rotateX(${clampedPitch}deg) rotateZ(${isHeadingUpLocked ? -smoothedContinuousHeading : 0}deg)`
                : 'rotateX(0deg) rotateZ(0deg)',
              transformOrigin: '50% 50%',
              transition: `transform ${cameraTransitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
              willChange: 'transform',
            }}
          >
            {/* Leaflet Map Target */}
            <div ref={mapContainerRef} className="w-full h-full z-10" />
          </div>
        </div>

        {/* Low-Horizon Atmospheric Sky Haze in Automatic 3D Driver Perspective */}
        {is3dDriverMode && (
          <div className="pointer-events-none absolute top-0 left-0 right-0 h-28 z-20 bg-gradient-to-b from-stone-950/90 via-stone-950/45 to-transparent transition-opacity duration-500" />
        )}

        {/* Compact Zones Dropdown over Top-Left of Full-Bleed Map */}
        {!activeRoute && !isCalculatingRoute && (
          <div className="absolute top-2.5 left-3 z-[55] pointer-events-auto" ref={zoneMenuRef}>
            {(() => {
              const activeZoneObj =
                TRAFFIC_ZONE_FILTERS.find((z) => z.id === activeTrafficZone) || TRAFFIC_ZONE_FILTERS[0];
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsFilterMenuOpen(false);
                      setIsToolsMenuOpen(false);
                      setIsZoneMenuOpen((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border backdrop-blur-md text-[11px] font-bold shadow-lg cursor-pointer transition-all ${
                      activeTrafficZone !== 'all'
                        ? 'bg-[#13a86b]/95 text-[#031f14] border-emerald-300'
                        : 'bg-[#081410]/82 hover:bg-[#10261d]/92 text-stone-100 border-white/15'
                    }`}
                    aria-expanded={isZoneMenuOpen}
                    aria-label="Select highland zone"
                  >
                    <MapPin className={`w-3.5 h-3.5 shrink-0 ${activeTrafficZone !== 'all' ? 'text-[#031f14]' : 'text-emerald-400'}`} />
                    <span className="whitespace-nowrap">{activeZoneObj.label}</span>
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isZoneMenuOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {isZoneMenuOpen && (
                    <div className="mt-1.5 w-52 max-h-[58vh] overflow-y-auto rounded-2xl bg-[#081410]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 animate-in fade-in duration-150">
                      {TRAFFIC_ZONE_FILTERS.map((zone) => {
                        const isSelected = activeTrafficZone === zone.id;
                        return (
                          <button
                            key={zone.id}
                            type="button"
                            onClick={() => {
                              handleSelectZoneChip(zone);
                              setIsZoneMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-600 text-white font-bold'
                                : 'text-stone-200 hover:bg-white/10'
                            }`}
                          >
                            <span className="truncate">{zone.label}</span>
                            {isSelected && <span className="text-[10px] shrink-0">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Right-Side Map Controls (Desktop +/- Zoom, 36px Floating Map Layers Drawer) */}
        {(mapToolsVisibility.zoomControls || !activeRoute) && (
          <div className="absolute right-3 top-2.5 z-[60] flex flex-col items-end gap-2 pointer-events-auto" ref={toolsMenuRef}>
            <div className="flex flex-col rounded-xl overflow-hidden bg-[#0b1913]/85 backdrop-blur-md border border-white/15 shadow-[0_8px_22px_rgba(0,0,0,0.45)]">
              {mapToolsVisibility.zoomControls && (
                <div className="hidden md:flex flex-col border-b border-white/10">
                  <button
                    type="button"
                    onClick={() => mapInstanceRef.current?.zoomIn(0.5)}
                    className="w-10 h-9 hover:bg-white/10 text-stone-100 flex items-center justify-center transition-colors cursor-pointer border-b border-white/10"
                    title="Zoom In"
                    aria-label="Zoom In"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => mapInstanceRef.current?.zoomOut(0.5)}
                    className="w-10 h-9 hover:bg-white/10 text-stone-100 flex items-center justify-center transition-colors cursor-pointer"
                    title="Zoom Out"
                    aria-label="Zoom Out"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsFilterMenuOpen(false);
                  setIsZoneMenuOpen(false);
                  setIsToolsMenuOpen((prev) => !prev);
                }}
                className={`w-9 h-9 md:w-10 md:h-9 flex items-center justify-center transition-colors cursor-pointer ${
                  isToolsMenuOpen ? 'bg-emerald-500 text-stone-950' : 'hover:bg-white/10 text-stone-100'
                }`}
                title={language === 'bm' ? 'Alatan & Lapisan Peta' : 'Map Layers & Utilities'}
                aria-label="Map Layers and Tools"
                aria-expanded={isToolsMenuOpen}
              >
                <Layers className="w-4 h-4" />
              </button>
            </div>

            {isToolsMenuOpen && (
              <div className="w-[min(86vw,330px)] sm:w-80 max-h-[68vh] overflow-y-auto rounded-2xl bg-[#081410]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-3 space-y-3 text-stone-100 animate-in fade-in duration-150">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold text-stone-200 tracking-wide">
                    {language === 'bm' ? 'Alatan & Lapisan Peta' : 'Map Layers & Utilities'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsToolsMenuOpen(false)}
                    className="p-1 rounded-lg bg-white/10 hover:bg-white/15 text-stone-300 hover:text-white cursor-pointer"
                    aria-label="Close tools menu"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Corridor Status Capsules Inside Map Layers & Utilities */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-0.5">
                    {language === 'bm' ? 'Status Laluan Koridor' : 'Corridor Route Status'}
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                    {coreCorridorCards.map((card) => {
                      const isActiveCapsule = activeCorridorSheet?.id === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            if (isActiveCapsule) {
                              setActiveCorridorSheet(null);
                              return;
                            }
                            selectCorridorCapsule(card, true);
                            setIsToolsMenuOpen(false);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 border text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                            isActiveCapsule
                              ? 'bg-[#132f24] border-emerald-400/70 text-white'
                              : 'bg-stone-900/90 hover:bg-stone-800 border-white/10 text-stone-200'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${card.dotColor}`} />
                          <span>{card.shortTitle}</span>
                          <span className={`text-[10px] font-semibold ${card.textColor}`}>
                            {language === 'bm'
                              ? card.statusLabel === 'Blocked'
                                ? 'Ditutup'
                                : card.statusLabel === 'Heavy'
                                  ? 'Sesak'
                                  : card.statusLabel === 'Moderate'
                                    ? 'Perlahan'
                                    : 'Lancar'
                              : card.statusLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-0.5">
                    {language === 'bm' ? 'Lapisan Pin POI' : 'POI Layer Visibility'}
                  </div>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-900/90 border border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setMapLayerMode('essentials');
                        handleSelectCategory('all', 'all');
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        mapLayerMode === 'essentials' && activeCategory === 'all'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-stone-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {language === 'bm' ? 'Penting Sahaja' : 'Essentials Only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMapLayerMode('all')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        mapLayerMode === 'all'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-stone-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {language === 'bm' ? 'Semua POI' : 'All POIs'}
                    </button>
                  </div>
                </div>

                {mapToolsVisibility.viewSwitcher && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 px-0.5">
                      {language === 'bm' ? 'Gaya Peta & 360°' : 'Map Style & Street View'}
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-900/90 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setActiveMapType('osm')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          activeMapType === 'osm'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-stone-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        Map
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveMapType('satellite')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          activeMapType === 'satellite'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-stone-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        Sat
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveMapType('terrain')}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                          activeMapType === 'terrain'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-stone-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        Terrain
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setStreetViewOpen(true);
                        }}
                        className="py-1.5 rounded-lg text-[11px] font-bold text-amber-300 hover:bg-white/5 flex items-center justify-center gap-1 transition-all cursor-pointer"
                        title="360° Street View"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>360°</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {mapToolsVisibility.audioButton && (
                    <>
                      <button
                        type="button"
                        onClick={() => togglePwaAudioAlerts()}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                          isVoiceNavEnabled
                            ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-100'
                            : 'bg-stone-900/80 border-white/10 text-stone-400 hover:bg-stone-800'
                        }`}
                      >
                        {isVoiceNavEnabled ? (
                          <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <VolumeX className="w-4 h-4 text-stone-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {isVoiceNavEnabled
                            ? language === 'bm' ? 'Suara Aktif' : 'Voice On'
                            : language === 'bm' ? 'Suara Senyap' : 'Voice Off'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={toggleMapVoiceLang}
                        className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <span className="truncate">
                          {language === 'bm' ? 'Bahasa Suara' : 'Voice Lang'}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-300 shrink-0">
                          {mapVoiceLang === 'bm' ? '🇲🇾 BM' : '🇬🇧 EN'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleEvVoiceAlerts()}
                        className={`col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isEvVoiceAlertEnabled
                            ? 'bg-cyan-500/15 border-cyan-400/45 text-cyan-100'
                            : 'bg-stone-900/80 border-white/10 text-stone-400 hover:bg-stone-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Zap className={`w-4 h-4 shrink-0 ${isEvVoiceAlertEnabled ? 'text-cyan-400' : 'text-stone-500'}`} />
                          <span className="truncate">
                            {language === 'bm' ? 'Amaran Suara Pengecas EV' : 'EV Charger Voice Alerts'}
                          </span>
                        </span>
                        <span
                          className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-md shrink-0 ${
                            isEvVoiceAlertEnabled
                              ? 'bg-cyan-500 text-stone-950'
                              : 'bg-stone-800 text-stone-400'
                          }`}
                        >
                          {isEvVoiceAlertEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsTrafficOverlayActive(!isTrafficOverlayActive)}
                    className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                      isTrafficOverlayActive
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-100'
                        : 'bg-stone-900/80 border-white/10 text-stone-400 hover:bg-stone-800'
                    }`}
                  >
                    <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="truncate">
                      {language === 'bm' ? 'Trafik Pintar' : 'Smart Traffic'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      handleScrollToForecaster();
                    }}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/80 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Car className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="truncate">
                      {language === 'bm' ? 'Ramalan Koridor' : 'Forecaster'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleMuslimPrayerAlerts}
                    className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                      isMuslimPrayerAlertsEnabled
                        ? 'bg-amber-500/20 border-amber-400/45 text-amber-100'
                        : 'bg-stone-900/80 border-white/10 text-stone-400 hover:bg-stone-800'
                    }`}
                  >
                    <Moon className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="truncate">
                      {language === 'bm' ? 'Waktu Solat' : 'Prayer Alerts'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      setIngestFeedback(null);
                      setIsHazardIngestModalOpen(true);
                    }}
                    className="min-h-[40px] px-2.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center justify-between gap-1.5 cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Bahaya AI' : 'Hazards'}</span>
                    </span>
                    <span className="text-[10px] font-mono font-bold text-rose-300 tabular-nums shrink-0">
                      {combinedActiveHazards.length}
                    </span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      window.dispatchEvent(new CustomEvent('open-community-report'));
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-100 text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Megaphone className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {language === 'bm' ? 'Lapor Insiden Komuniti (GPS & Foto)' : 'Report Community Incident'}
                      </span>
                    </span>
                  </button>

                  {nextPrayerInfo && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-stone-900/90 border border-white/10 flex items-center justify-between text-[11px] text-stone-300">
                      <span className="truncate">
                        {language === 'bm' ? 'Solat seterusnya:' : 'Next prayer:'}{' '}
                        <strong className="text-amber-300">{nextPrayerInfo.prayerName}</strong> ({nextPrayerInfo.time12h})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          triggerPreviewPrayerAlert();
                        }}
                        className="p-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 text-emerald-200 cursor-pointer shrink-0 ml-2"
                        title={language === 'bm' ? 'Uji Peringatan Solat' : 'Preview Prayer Alert'}
                      >
                        <Bell className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <details className="pt-2 border-t border-white/10 group">
                  <summary className="list-none flex items-center justify-between text-[10.5px] font-semibold text-stone-400 hover:text-stone-200 cursor-pointer select-none px-0.5">
                    <span>{language === 'bm' ? 'Tetapan Paparan HUD' : 'Customize HUD Overlays'}</span>
                    <span className="text-[10px] text-stone-500 group-open:rotate-180 transition-transform">▼</span>
                  </summary>
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-end pb-1">
                      <button
                        type="button"
                        onClick={resetMapToolsVisibility}
                        className="text-[10px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        {language === 'bm' ? 'Papar Semua' : 'Show All'}
                      </button>
                    </div>
                    {[
                      { key: 'searchBar' as const, label: language === 'bm' ? 'Bar Carian' : 'Search Bar' },
                      { key: 'viewSwitcher' as const, label: language === 'bm' ? 'Peta / Satelit / Terrain' : 'Map / Sat / Terrain' },
                      { key: 'zoomControls' as const, label: language === 'bm' ? 'Butang Zum (+/-)' : 'Zoom +/- Controls' },
                      { key: 'alertBanners' as const, label: language === 'bm' ? 'Sepanduk Geofence & Tarikan' : 'Nearby & Geofence Banners' },
                      { key: 'audioButton' as const, label: language === 'bm' ? 'Kawalan Suara PWA' : 'PWA Audio Controls' },
                      { key: 'locateButton' as const, label: language === 'bm' ? 'Butang Lokasi GPS' : 'GPS Locate Button' },
                      { key: 'navHud' as const, label: language === 'bm' ? 'HUD Navigasi Atas' : 'Navigation Top HUD' },
                    ].map((item) => {
                      const enabled = mapToolsVisibility[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleMapToolVisibility(item.key)}
                          className={`w-full px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                            enabled
                              ? 'bg-emerald-600/15 text-emerald-100 border border-emerald-500/25'
                              : 'bg-stone-900/70 text-stone-400 border border-white/5 hover:bg-stone-800'
                          }`}
                        >
                          <span className="truncate pr-2">{item.label}</span>
                          <span
                            className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] font-black shrink-0 ${
                              enabled ? 'bg-emerald-500 text-stone-950' : 'bg-stone-700 text-stone-400'
                            }`}
                          >
                            {enabled ? '✓' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </details>
              </div>
            )}
          </div>
        )}

        {/* Bottom-Right Map Controls: 36px Floating Recenter GPS (Desktop also shows route search icon) */}
        <div
          className={`absolute right-3 z-30 flex flex-col items-center gap-2 pointer-events-auto transition-all duration-300 ${
            activeRoute || selectedPlace || selectedTownshipHubModal || selectedHazardModal
              ? (isNavCardMinimized || isPlaceCardMinimized ? 'bottom-16 sm:bottom-6' : 'bottom-44 sm:bottom-6')
              : activeCorridorSheet
                ? 'bottom-[218px] sm:bottom-6'
                : 'bottom-[138px] sm:bottom-[142px]'
          }`}
        >
          {mapToolsVisibility.locateButton && (
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={isLocatingUser}
              className={`w-9 h-9 md:w-10 md:h-10 rounded-xl border backdrop-blur-md shadow-[0_6px_18px_rgba(0,0,0,0.35)] flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                isLocatingUser
                  ? 'bg-amber-500/90 border-amber-300/70 text-stone-950 animate-pulse'
                  : 'bg-[#0b1913]/82 hover:bg-[#11261d] border-white/15 text-emerald-400'
              }`}
              title={language === 'bm' ? 'Kesan Lokasi GPS Anda' : 'Locate My GPS Position'}
              aria-label="Locate My GPS Position"
            >
              <LocateFixed className={`w-4 h-4 ${isLocatingUser ? 'animate-spin' : ''}`} />
            </button>
          )}

          {!activeRoute && (
            <button
              type="button"
              onClick={() => setIsMapSearchOpen((prev) => !prev)}
              className={`hidden md:flex w-10 h-10 rounded-xl border backdrop-blur-md shadow-[0_6px_18px_rgba(0,0,0,0.35)] items-center justify-center transition-all active:scale-95 cursor-pointer ${
                isMapSearchOpen
                  ? 'bg-emerald-600/90 hover:bg-emerald-500 border-emerald-400/70 text-white'
                  : 'bg-[#0b1913]/82 hover:bg-[#11261d] border-white/15 text-stone-100'
              }`}
              title={
                isMapSearchOpen
                  ? language === 'bm'
                    ? 'Tutup Carian Laluan'
                    : 'Close Route Search'
                  : language === 'bm'
                    ? 'Mula Navigasi Laluan'
                    : 'Start Route Search'
              }
              aria-label="Start Route Search"
              aria-expanded={isMapSearchOpen}
            >
              <Navigation2 className={`w-4 h-4 ${isMapSearchOpen ? 'text-white' : 'text-emerald-400'}`} />
            </button>
          )}
        </div>

        {/* NON-OVERLAPPING MOBILE-FIT ALERT & DIRECTORY OVERLAY STACK */}
        {(() => {
          const isAnyDirectoryPopupExpanded = Boolean(
            (selectedPlace && (!isPlaceCardMinimized || is3dDriverMode)) || selectedTownshipHubModal
          );
          const hasTopAlert =
            (isMuslimPrayerAlertsEnabled && Boolean(activePrayerAlert)) ||
            (mapToolsVisibility.alertBanners &&
              (Boolean(activeGeofenceBanner) ||
                (!isAnyDirectoryPopupExpanded &&
                  nearbyAttractions.length > 0 &&
                  dismissedNearbySig !== nearbyAttractionsSignature)));

          return (
            <div
              className={`absolute inset-x-2.5 bottom-2.5 sm:inset-x-5 sm:bottom-4 z-40 pointer-events-none flex flex-col justify-between gap-2 min-h-0 ${
                activeRoute
                  ? 'top-[86px] sm:top-[104px]'
                  : 'top-[46px] sm:top-[50px]'
              }`}
            >
              {/* TOP ALERT ZONE: Prayer Popup + Geofence/Nearby Banner stacked cleanly with zero overlap */}
              {hasTopAlert ? (
                <div className="shrink-0 flex flex-col gap-1.5 w-full max-w-xl sm:mx-auto pointer-events-none">
                  {/* Special Muslim Prayer Time Alert Banner (Coming Soon / Just Entered) */}
                  {isMuslimPrayerAlertsEnabled && activePrayerAlert && (
                    <div className="pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300">
                      <div
                        className={`rounded-2xl bg-gradient-to-r from-emerald-950/96 via-teal-950/96 to-stone-950/96 backdrop-blur-2xl border border-amber-400/75 shadow-[0_14px_40px_rgba(0,0,0,0.65)] text-stone-100 flex flex-col ${
                          isAnyDirectoryPopupExpanded ? 'px-2.5 py-2 gap-1.5' : 'px-3 py-2.5 sm:px-3.5 gap-2'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-300 flex items-center justify-center shrink-0 ${
                                isAnyDirectoryPopupExpanded ? 'w-7 h-7' : 'w-8 h-8 sm:w-9 sm:h-9'
                              }`}
                            >
                              <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-pulse" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[9.5px] sm:text-[10px] font-mono font-black uppercase tracking-wider text-amber-300 flex items-center gap-1 flex-wrap">
                                <span>🕌 {language === 'bm' ? 'WAKTU SOLAT' : 'PRAYER ALERT'}</span>
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                                  {prayerSourceLabel}
                                </span>
                              </div>
                              <div className="text-[11.5px] sm:text-sm font-black text-white leading-tight mt-0.5 truncate">
                                {activePrayerAlert.status === 'entered'
                                  ? language === 'bm'
                                    ? `Solat ${activePrayerAlert.prayerName} masuk (${activePrayerAlert.time12h})`
                                    : `${activePrayerAlert.prayerName} Prayer begun (${activePrayerAlert.time12h})`
                                  : language === 'bm'
                                    ? `Solat ${activePrayerAlert.prayerName} dlm ${activePrayerAlert.minsRemaining} min (${activePrayerAlert.time12h})`
                                    : `${activePrayerAlert.prayerName} in ${activePrayerAlert.minsRemaining}m (${activePrayerAlert.time12h})`}
                              </div>
                              {!isAnyDirectoryPopupExpanded && activePrayerAlert.nearestMasjid && (
                                <div className="text-[10.5px] sm:text-[11px] text-emerald-200 truncate mt-0.5">
                                  {language === 'bm' ? 'Terdekat:' : 'Nearest:'}{' '}
                                  <span className="font-bold text-white">
                                    {language === 'bm'
                                      ? activePrayerAlert.nearestMasjid.nameBm || activePrayerAlert.nearestMasjid.name
                                      : activePrayerAlert.nearestMasjid.name}
                                  </span>
                                  {activePrayerAlert.nearestDistanceKm !== null &&
                                  activePrayerAlert.nearestDistanceKm !== undefined
                                    ? ` • ${activePrayerAlert.nearestDistanceKm} km`
                                    : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                unlockAudioEngine(true);
                                if (!isVoiceNavEnabled) togglePwaAudioAlerts(true);
                                speakUtteranceMobileSafe(activePrayerAlert.voiceText, true);
                              }}
                              className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 transition-colors cursor-pointer"
                              title={language === 'bm' ? 'Dengar Peringatan Suara' : 'Replay Prayer Alert'}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                stopAllVoiceAlerts();
                                setActivePrayerAlert(null);
                              }}
                              className="p-1.5 rounded-lg bg-black/35 hover:bg-black/55 text-stone-300 hover:text-white transition-colors cursor-pointer"
                              title="Dismiss prayer alert"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          {activePrayerAlert.nearestMasjid && (
                            <button
                              type="button"
                              onClick={() => {
                                const masjid = activePrayerAlert.nearestMasjid!;
                                setActivePrayerAlert(null);
                                handleTriggerRoute(masjid);
                              }}
                              className="px-2 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] sm:text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition-colors shadow-md"
                            >
                              <Navigation2 className="w-3 h-3 fill-current" />
                              <span>{language === 'bm' ? 'Navigasi Masjid' : 'Navigate Masjid'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => window.dispatchEvent(new CustomEvent('open-masjid-modal'))}
                            className="px-2 py-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[10px] sm:text-[10.5px] font-bold cursor-pointer transition-colors"
                          >
                            {language === 'bm' ? 'Jadual Solat & Masjid' : 'All Masjid & Schedule'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Strict Geofence & EV Charging Proximity Alert Banner */}
                  {mapToolsVisibility.alertBanners && activeGeofenceBanner && (
                    <div className="pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300">
                      <div
                        className={`rounded-2xl backdrop-blur-2xl border shadow-2xl px-3 py-2 text-stone-100 flex items-center justify-between gap-2 ${
                          activeGeofenceBanner.kind === 'ev'
                            ? 'bg-cyan-950/95 border-cyan-400/75'
                            : activeGeofenceBanner.kind === 'fuel'
                            ? 'bg-amber-950/95 border-amber-400/70'
                            : activeGeofenceBanner.kind === 'food'
                            ? 'bg-teal-950/95 border-teal-400/70'
                            : 'bg-emerald-950/95 border-emerald-400/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                              activeGeofenceBanner.kind === 'ev'
                                ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-300'
                                : activeGeofenceBanner.kind === 'fuel'
                                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                : activeGeofenceBanner.kind === 'food'
                                ? 'bg-teal-500/20 border-teal-400/50 text-teal-300'
                                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                            }`}
                          >
                            {activeGeofenceBanner.kind === 'ev' ? (
                              <Zap className="w-4 h-4 animate-pulse" />
                            ) : activeGeofenceBanner.kind === 'fuel' ? (
                              <Fuel className="w-4 h-4 animate-pulse" />
                            ) : activeGeofenceBanner.kind === 'food' ? (
                              <Utensils className="w-4 h-4 animate-bounce" />
                            ) : (
                              <Palmtree className="w-4 h-4 animate-bounce" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div
                              className={`text-[9.5px] font-mono font-black uppercase tracking-wider truncate ${
                                activeGeofenceBanner.kind === 'ev'
                                  ? 'text-cyan-300'
                                  : activeGeofenceBanner.kind === 'fuel'
                                  ? 'text-amber-300'
                                  : activeGeofenceBanner.kind === 'food'
                                  ? 'text-teal-300'
                                  : 'text-emerald-300'
                              }`}
                            >
                              {activeGeofenceBanner.kind === 'ev'
                                ? language === 'bm'
                                  ? 'STESEN PENGECAS EV (<=500M)'
                                  : 'EV CHARGING STATION (<=500M)'
                                : activeGeofenceBanner.kind === 'fuel'
                                ? language === 'bm'
                                  ? 'STESEN MINYAK (<=500M)'
                                  : 'GAS STATION (<=500M)'
                                : activeGeofenceBanner.kind === 'food'
                                ? language === 'bm'
                                  ? 'MAKANAN & MINUMAN (<=280M)'
                                  : 'FOOD & BEVERAGE (<=280M)'
                                : language === 'bm'
                                ? 'PELANCONGAN & TARIKAN (<=280M)'
                                : 'TRAVEL & TOURISM (<=280M)'}
                            </div>
                            <div className="text-xs font-black text-white truncate">
                              {activeGeofenceBanner.title}
                            </div>
                            <div className="text-[10.5px] text-stone-300 truncate">
                              {activeGeofenceBanner.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {activeGeofenceBanner.place && (
                            <button
                              type="button"
                              onClick={() => {
                                const target = activeGeofenceBanner.place!;
                                onSelectPlace(target);
                                if (mapInstanceRef.current && target.coordinates && !activeRouteRef.current) {
                                  mapInstanceRef.current.flyTo(
                                    [Number(target.coordinates.lat), Number(target.coordinates.lng)],
                                    17,
                                    { duration: 0.85 }
                                  );
                                }
                              }}
                              className="px-2 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold cursor-pointer transition-colors"
                            >
                              {language === 'bm' ? 'Lihat' : 'View'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              unlockAudioEngine(true);
                              if (activeGeofenceBanner.kind === 'ev') {
                                if (!isEvVoiceAlertEnabled) toggleEvVoiceAlerts(true);
                                speakUtteranceMobileSafe(activeGeofenceBanner.voiceText, true);
                              } else {
                                if (!isVoiceNavEnabled) togglePwaAudioAlerts(true);
                                speakUtteranceMobileSafe(activeGeofenceBanner.voiceText, true);
                              }
                            }}
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                            title={language === 'bm' ? 'Ulang Suara' : 'Replay Voice Alert'}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              stopAllVoiceAlerts();
                              setActiveGeofenceBanner(null);
                            }}
                            className="p-1.5 rounded-lg bg-black/30 hover:bg-black/50 text-stone-300 hover:text-white transition-colors cursor-pointer"
                            title="Dismiss"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Nearby Travel & Highland Tourism, Gas Stations, and Food & Beverages Banner */}
                  {mapToolsVisibility.alertBanners &&
                    !activeGeofenceBanner &&
                    !isAnyDirectoryPopupExpanded &&
                    nearbyAttractions.length > 0 &&
                    dismissedNearbySig !== nearbyAttractionsSignature && (
                      <div className="pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-300">
                        <div className="rounded-2xl bg-stone-950/92 backdrop-blur-2xl border border-amber-400/45 shadow-2xl px-3 py-2 text-stone-100 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-black text-amber-200 truncate">
                                  {language === 'bm'
                                    ? `${nearbyAttractions.length} lokasi Pelancongan, F&B & Minyak berhampiran`
                                    : `${nearbyAttractions.length} Tourism, Dining & Gas spots nearby`}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  unlockAudioEngine(true);
                                  if (!isVoiceNavEnabled) {
                                    togglePwaAudioAlerts(true);
                                  }
                                  speakUtteranceMobileSafe(buildNearbyVoiceText(nearbyAttractions, mapVoiceLang), true);
                                }}
                                className="p-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 transition-colors cursor-pointer"
                                title={language === 'bm' ? 'Dengar Pengumuman Suara' : 'Announce Nearby Spots'}
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  stopAllVoiceAlerts();
                                  setDismissedNearbySig(nearbyAttractionsSignature);
                                }}
                                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors cursor-pointer"
                                title="Dismiss nearby banner"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
                            {nearbyAttractions.slice(0, 5).map(({ place, distanceKm, poiKind }) => (
                              <button
                                key={`nearby-attr-${place.id}`}
                                type="button"
                                onClick={() => {
                                  onSelectPlace(place);
                                  if (mapInstanceRef.current && place.coordinates && !activeRouteRef.current) {
                                    mapInstanceRef.current.flyTo(
                                      [Number(place.coordinates.lat), Number(place.coordinates.lng)],
                                      16.5,
                                      { duration: 0.9 }
                                    );
                                  }
                                }}
                                className="px-2.5 py-1 rounded-xl bg-stone-900 hover:bg-emerald-950/70 border border-white/10 hover:border-emerald-400/50 text-[10.5px] font-bold text-stone-200 flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                              >
                                {poiKind === 'fuel' ? (
                                  <Fuel className="w-3 h-3 text-amber-400 shrink-0" />
                                ) : poiKind === 'food' ? (
                                  <Utensils className="w-3 h-3 text-teal-400 shrink-0" />
                                ) : (
                                  <Palmtree className="w-3 h-3 text-emerald-400 shrink-0" />
                                )}
                                <span className="truncate max-w-[140px]">
                                  {language === 'bm' ? place.nameBm || place.name : place.name}
                                </span>
                                <span className="text-[9.5px] font-mono text-amber-300">{distanceKm} km</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                </div>
              ) : (
                <div className="shrink-0" />
              )}

              {/* LOWER / CENTER DIRECTORY & POPUP SLOT: Flex-constrained (max-h-full) so it NEVER overlaps Prayer Alert above */}
              <div className="flex-1 min-h-0 flex flex-col justify-end pointer-events-none">
                {/* 4A. NORMAL FLAT 2D DIRECTORY POPUP MODAL WHEN IN LOW-HORIZON 3D PITCH MODE */}
                {selectedPlace && is3dDriverMode && (
                  <div className="flex-1 min-h-0 flex items-center justify-center pointer-events-none">
                    <div
                      className="pointer-events-auto w-full max-w-md rounded-2xl sm:rounded-3xl bg-stone-900/98 border border-emerald-500/50 shadow-[0_24px_70px_rgba(0,0,0,0.95)] p-3 sm:p-4 text-stone-100 flex flex-col gap-2.5 max-h-full overflow-hidden animate-in fade-in zoom-in-95 duration-200"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-start justify-between gap-2 shrink-0">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {safeSrc(selectedPlace.imageUrl) && placeImgErrorId !== selectedPlace.id ? (
                            <img
                              src={safeSrc(selectedPlace.imageUrl)}
                              alt={selectedPlace.name}
                              referrerPolicy="no-referrer"
                              onError={() => setPlaceImgErrorId(selectedPlace.id)}
                              className="w-13 h-13 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl object-cover shrink-0 border border-white/15 shadow-md bg-stone-800"
                            />
                          ) : (
                            <div className="w-13 h-13 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-md">
                              <MapPin className="w-6 h-6 text-emerald-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-400 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30">
                                {selectedPlace.township}
                              </span>
                              <span className="text-[9px] font-bold text-cyan-300 px-1.5 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30">
                                {getSubCategoryLabel(selectedPlace.subCategory)}
                              </span>
                              {selectedPlace.elevation && (
                                <span className="text-[9px] font-mono text-stone-400">
                                  {selectedPlace.elevation}
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm sm:text-base font-black text-white mt-0.5 leading-snug break-words">
                              {language === 'bm' ? selectedPlace.nameBm || selectedPlace.name : selectedPlace.name}
                            </h3>
                            <div className="flex items-center gap-2 text-[11px] sm:text-xs text-stone-400 mt-0.5">
                              {selectedPlace.reviewsCount > 0 && selectedPlace.rating > 0 ? (
                                <>
                                  <span className="text-amber-400 font-bold tabular-nums">★ {selectedPlace.rating.toFixed(1)}</span>
                                  <span>({selectedPlace.reviewsCount} reviews)</span>
                                </>
                              ) : (
                                <span className="text-stone-400 font-medium">
                                  {language === 'bm' ? 'Baharu · Belum ada penilaian' : 'Newly Listed · No ratings yet'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            stopAllVoiceAlerts();
                            onSelectPlace(null);
                          }}
                          className="p-1.5 sm:p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-colors cursor-pointer shrink-0"
                          aria-label="Close directory popup"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {userGpsCoords &&
                        selectedPlace.coordinates?.lat &&
                        selectedPlace.coordinates?.lng && (() => {
                          const distKm = calculateDistanceKm(
                            userGpsCoords.lat,
                            userGpsCoords.lng,
                            Number(selectedPlace.coordinates.lat),
                            Number(selectedPlace.coordinates.lng)
                          );
                          const driveMins = Math.max(3, Math.round((distKm / 32) * 60));
                          return (
                            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-[11px] sm:text-xs shrink-0">
                              <div className="flex items-center gap-1.5 text-emerald-300 font-bold">
                                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span>
                                  {distKm} {language === 'bm' ? 'KM dari anda' : 'km away'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2.5 font-bold font-mono text-[10.5px] sm:text-[11px]">
                                <span className="flex items-center gap-1 text-amber-300">
                                  <Car className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>
                                    {language === 'bm' ? `~${driveMins} min memandu` : `~${driveMins} mins drive`}
                                  </span>
                                </span>
                                <span className="flex items-center gap-1 text-cyan-300">
                                  <Footprints className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                  <span>{formatWalkDuration(distKm, language)}</span>
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                      <button
                        type="button"
                        onClick={() => {
                          const target = selectedPlace;
                          onSelectPlace(null);
                          handleTriggerRoute(target);
                        }}
                        className="w-full py-2 sm:py-2.5 px-4 rounded-xl sm:rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-all cursor-pointer shrink-0"
                      >
                        <Navigation2 className="w-4 h-4 fill-current" />
                        <span>
                          {activeRoute
                            ? language === 'bm'
                              ? 'Tukar Laluan Navigasi ke Sini'
                              : 'Switch Navigation to Here'
                            : language === 'bm'
                              ? 'Mula Navigasi GPS'
                              : 'Start Navigation'}
                        </span>
                      </button>

                      <div className="overflow-y-auto pr-1 space-y-2 text-xs [scrollbar-width:thin] min-h-0 flex-1">
                        <div className="grid grid-cols-3 gap-1.5">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPlace.coordinates?.lat || 4.49},${selectedPlace.coordinates?.lng || 101.39}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-1.5 px-1.5 rounded-xl bg-blue-600/90 hover:bg-blue-600 text-white font-bold text-[10px] sm:text-[10.5px] flex items-center justify-center gap-1"
                          >
                            <span>Google Maps</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <a
                            href={`https://waze.com/ul?ll=${selectedPlace.coordinates?.lat || 4.49},${selectedPlace.coordinates?.lng || 101.39}&navigate=yes`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-1.5 px-1.5 rounded-xl bg-cyan-600/90 hover:bg-cyan-600 text-white font-bold text-[10px] sm:text-[10.5px] flex items-center justify-center gap-1"
                          >
                            <span>Waze</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setStreetViewOpen(true)}
                            className="py-1.5 px-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-300 font-bold text-[10px] sm:text-[10.5px] flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>360° View</span>
                          </button>
                        </div>

                        <div className="p-2.5 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1.5 text-[11px] sm:text-xs text-stone-300">
                          <p className="leading-relaxed">
                            {language === 'bm' ? selectedPlace.descriptionBm || selectedPlace.description : selectedPlace.description}
                          </p>
                          {selectedPlace.location && (
                            <div className="text-stone-300">
                              <span className="text-stone-400 font-semibold">Address: </span>
                              <span>{selectedPlace.location}</span>
                            </div>
                          )}
                          {(selectedPlace.priceRange || selectedPlace.isFree) && (
                            <div className="text-amber-300 font-semibold">
                              Rate: {selectedPlace.priceRange || (language === 'bm' ? 'Percuma' : 'Free Entry')}
                            </div>
                          )}
                          {selectedPlace.operatingHours?.from && (
                            <div className="text-stone-300 font-mono text-[10.5px]">
                              Hours: {selectedPlace.operatingHours.isOpen24Hours
                                ? '24 Hours'
                                : `${selectedPlace.operatingHours.from} – ${selectedPlace.operatingHours.to}`}
                            </div>
                          )}
                          {(selectedPlace.checkIn || selectedPlace.checkOut) && (
                            <div className="text-sky-300 font-mono text-[10.5px]">
                              Check-in: {selectedPlace.checkIn || '-'} · Check-out: {selectedPlace.checkOut || '-'}
                            </div>
                          )}
                          {(selectedPlace.totalBays !== undefined || selectedPlace.availableBays !== undefined) && (
                            <div className="text-cyan-300 font-mono text-[10.5px]">
                              Parking Bays: {selectedPlace.availableBays ?? '-'} / {selectedPlace.totalBays ?? '-'}
                            </div>
                          )}
                          {selectedPlace.contact && selectedPlace.contact.trim() !== '' && (
                            <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px] pt-0.5">
                              <Phone className="w-3 h-3 shrink-0" />
                              <a href={`tel:${selectedPlace.contact}`} className="underline hover:text-emerald-300">
                                {selectedPlace.contact}
                              </a>
                            </div>
                          )}
                          {selectedPlace.tags && selectedPlace.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1">
                              {selectedPlace.tags.map((t, idx) => (
                                <span key={idx} className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4B. NORMAL FLAT 2D TOWNSHIP HUB MODAL IN LOW-HORIZON 3D PITCH MODE */}
                {selectedTownshipHubModal && (
                  <div className="flex-1 min-h-0 flex items-center justify-center pointer-events-none">
                    <div
                      className="pointer-events-auto w-full max-w-md rounded-2xl sm:rounded-3xl bg-stone-900/98 border border-sky-500/45 shadow-2xl overflow-hidden text-stone-100 flex flex-col max-h-full animate-in fade-in zoom-in-95 duration-200"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="relative h-28 sm:h-36 shrink-0">
                        <img
                          src={safeSrc(selectedTownshipHubModal.imageUrl, DEFAULT_PLACE_IMAGE)}
                          alt={selectedTownshipHubModal.township}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/40 to-transparent" />
                        <button
                          type="button"
                          onClick={() => {
                            stopAllVoiceAlerts();
                            setSelectedTownshipHubModal(null);
                          }}
                          className="absolute top-2.5 right-2.5 p-1.5 sm:p-2 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <div className="absolute bottom-2.5 left-3.5 right-3.5">
                          <div className="text-[9.5px] font-black uppercase tracking-wider text-sky-400">
                            Cameron Highlands Township Hub
                          </div>
                          <h3 className="text-base sm:text-lg font-black text-white">
                            {selectedTownshipHubModal.township} Hub
                          </h3>
                        </div>
                      </div>
                      <div className="p-3 sm:p-4 space-y-2.5 overflow-y-auto text-[11px] sm:text-xs min-h-0 flex-1 [scrollbar-width:thin]">
                        <p className="text-stone-300 leading-relaxed">{selectedTownshipHubModal.description}</p>
                        <div className="p-2.5 rounded-2xl bg-stone-950/80 border border-white/10 space-y-1">
                          <div>🏥 <strong>Clinic/Hospital:</strong> {selectedTownshipHubModal.clinicsOrHospitals}</div>
                          <div>👮 <strong>Police:</strong> {selectedTownshipHubModal.policeStation}</div>
                          <div>🚻 <strong>Public Toilet:</strong> {selectedTownshipHubModal.publicToilet}</div>
                          <div>⛽ <strong>Gas Station:</strong> {selectedTownshipHubModal.gasStation}</div>
                        </div>
                        <div className="text-stone-300">
                          <div className="font-bold text-emerald-400 uppercase text-[10px] mb-1">Places of Interest</div>
                          <div>{selectedTownshipHubModal.attractionsList}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const town = selectedTownshipHubModal.township;
                            setSelectedTownshipHubModal(null);
                            window.dispatchEvent(new CustomEvent('filter-township-hub', { detail: town }));
                          }}
                          className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                        >
                          Filter Directory & Map by {selectedTownshipHubModal.township}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4C. REGULAR 2D DIRECTORY PLACE POPUP / BOTTOM SHEET (Flex-constrained so it NEVER overlaps Prayer Alert!) */}
                {selectedPlace && !activeRoute && !is3dDriverMode && (
                  isPlaceCardMinimized ? (
                    <div className="pointer-events-auto self-center select-none max-w-full animate-in slide-in-from-bottom duration-200">
                      <div className="rounded-full bg-stone-900/95 backdrop-blur-2xl border border-emerald-500/45 shadow-2xl px-3 py-1.5 text-stone-100 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsPlaceCardMinimized(false)}
                          className="flex items-center gap-1.5 min-w-0 cursor-pointer"
                          title="Expand Place Card"
                        >
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-xs font-extrabold text-white truncate max-w-[140px] sm:max-w-[200px]">
                            {language === 'bm' ? selectedPlace.nameBm || selectedPlace.name : selectedPlace.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const target = selectedPlace;
                            onSelectPlace(null);
                            handleTriggerRoute(target);
                          }}
                          className="px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Navigation2 className="w-3 h-3 fill-current" />
                          <span>{language === 'bm' ? 'Pergi' : 'Go'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsPlaceCardMinimized(false)}
                          className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-emerald-300 cursor-pointer shrink-0"
                          title="Expand Place Card"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            stopAllVoiceAlerts();
                            onSelectPlace(null);
                          }}
                          className="p-1.5 rounded-full bg-black/40 hover:bg-stone-700 text-stone-400 hover:text-white cursor-pointer shrink-0"
                          title="Close Place Card"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pointer-events-auto w-full sm:w-[410px] max-h-full flex flex-col select-none animate-in slide-in-from-bottom duration-300">
                      <div className="rounded-2xl sm:rounded-3xl bg-stone-900/98 backdrop-blur-2xl border border-emerald-500/50 shadow-[0_20px_60px_rgba(0,0,0,0.9)] p-3 sm:p-4 text-stone-100 flex flex-col gap-2 sm:gap-2.5 max-h-full w-full overflow-hidden box-border">
                        {/* Drag Handle Indicator */}
                        <div className="w-10 h-1 bg-stone-600/80 rounded-full mx-auto -mt-0.5 mb-0.5 shrink-0" />

                        {/* Header: Place Photo (or clean fallback icon) + Titles + Minimize/Close Buttons */}
                        <div className="flex items-start justify-between gap-2 w-full min-w-0 shrink-0">
                          <div className="flex items-start gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
                            {safeSrc(selectedPlace.imageUrl) && placeImgErrorId !== selectedPlace.id ? (
                              <img
                                src={safeSrc(selectedPlace.imageUrl)}
                                alt={selectedPlace.name}
                                referrerPolicy="no-referrer"
                                onError={() => setPlaceImgErrorId(selectedPlace.id)}
                                className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl object-cover shrink-0 border border-white/10 shadow-md aspect-square bg-stone-800"
                              />
                            ) : (
                              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-md aspect-square">
                                <MapPin className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 pr-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-400 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20">
                                  {selectedPlace.township}
                                </span>
                                <span className="text-[9px] font-bold text-cyan-300 px-1.5 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/20">
                                  {getSubCategoryLabel(selectedPlace.subCategory)}
                                </span>
                                {selectedPlace.elevation && (
                                  <span className="text-[9px] font-mono text-stone-400 shrink-0">
                                    {selectedPlace.elevation}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-xs sm:text-base font-extrabold text-white mt-1 leading-snug break-words">
                                {language === 'bm' ? selectedPlace.nameBm || selectedPlace.name : selectedPlace.name}
                              </h3>
                              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-stone-400 mt-0.5">
                                {selectedPlace.reviewsCount > 0 && selectedPlace.rating > 0 ? (
                                  <>
                                    <span className="text-amber-400 font-bold shrink-0 tabular-nums">★ {selectedPlace.rating.toFixed(1)}</span>
                                    <span>
                                      ({selectedPlace.reviewsCount} {language === 'bm' ? 'ulasan' : 'reviews'})
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-stone-400 font-medium">
                                    {language === 'bm' ? 'Baharu · Belum ada penilaian' : 'Newly Listed · No ratings yet'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-1">
                            <button
                              type="button"
                              onClick={() => setIsPlaceCardMinimized(true)}
                              className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
                              title={language === 'bm' ? 'Kecilkan kepada kapsul' : 'Minimize to capsule'}
                            >
                              <Minimize2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                stopAllVoiceAlerts();
                                onSelectPlace(null);
                              }}
                              className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors cursor-pointer"
                              title="Close place card"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Live Distance & Estimated Mountain Drive + Walking Time */}
                        {(() => {
                          const lat = Number(selectedPlace.coordinates?.lat);
                          const lng = Number(selectedPlace.coordinates?.lng);
                          const hasValidCoords = !isNaN(lat) && !isNaN(lng) && lat !== 0;

                          if (!hasValidCoords) return null;

                          if (userGpsCoords) {
                            const dist = calculateDistanceKm(userGpsCoords.lat, userGpsCoords.lng, lat, lng);
                            const estMins = Math.max(3, Math.round((dist / 32) * 60));

                            return (
                              <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-xs shrink-0 w-full min-w-0 overflow-hidden">
                                <div className="flex items-center gap-1.5 text-emerald-300 font-bold min-w-0 truncate">
                                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="truncate">
                                    {dist} {language === 'bm' ? 'KM dari anda' : 'km away'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-bold font-mono shrink-0 text-[10.5px] sm:text-xs">
                                  <span className="flex items-center gap-1 text-amber-300">
                                    <Car className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    <span>
                                      {language === 'bm' ? `~${estMins} min memandu` : `~${estMins} mins drive`}
                                    </span>
                                  </span>
                                  <span className="flex items-center gap-1 text-cyan-300">
                                    <Footprints className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                    <span>{formatWalkDuration(dist, language)}</span>
                                  </span>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div className="flex items-center justify-between p-1.5 sm:p-2 rounded-xl bg-stone-950/80 border border-emerald-500/20 text-xs shrink-0 w-full min-w-0">
                              <div className="flex items-center gap-1.5 text-stone-300 text-[11px] min-w-0 truncate">
                                <LocateFixed className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                <span className="truncate">{language === 'bm' ? 'Jarak GPS masa nyata' : 'Real-time GPS distance'}</span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLocateMe();
                                }}
                                disabled={isLocatingUser}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer shadow-sm transition-all"
                              >
                                <LocateFixed className={`w-3 h-3 ${isLocatingUser ? 'animate-spin' : ''}`} />
                                <span>{isLocatingUser ? (language === 'bm' ? 'Mengesan...' : 'Locating...') : (language === 'bm' ? 'Kesan GPS' : 'Locate Me')}</span>
                              </button>
                            </div>
                          );
                        })()}

                        {/* PROMINENT "START NAVIGATION" BUTTON */}
                        <button
                          type="button"
                          onClick={() => {
                            const target = selectedPlace;
                            onSelectPlace(null);
                            handleTriggerRoute(target);
                          }}
                          className="w-full py-2 sm:py-2.5 px-3 sm:px-4 rounded-xl sm:rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xl shadow-emerald-950/80 active:scale-95 transition-all cursor-pointer shrink-0 min-w-0 truncate"
                        >
                          <Navigation2 className="w-4 h-4 sm:w-5 sm:h-5 fill-current shrink-0" />
                          <span className="truncate">{language === 'bm' ? 'Mula Navigasi GPS' : 'Start Navigation'}</span>
                        </button>

                        {/* Scrollable details: Flex-1 min-h-0 guarantees card never exceeds remaining mobile height */}
                        <div className="overflow-y-auto [scrollbar-width:thin] [scrollbar-color:#059669_transparent] pr-1 space-y-2 flex-1 min-h-0 w-full min-w-0">
                          <div className="grid grid-cols-3 gap-1 pt-0.5 w-full">
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${selectedPlace.coordinates?.lat || 4.49},${selectedPlace.coordinates?.lng || 101.39}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="py-1.5 px-1 rounded-xl bg-blue-600/90 hover:bg-blue-600 text-white font-bold text-[9.5px] sm:text-[10px] flex items-center justify-center gap-1 transition-all text-center min-w-0 overflow-hidden"
                            >
                              <span className="truncate">Google Maps</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                            <a
                              href={`https://waze.com/ul?ll=${selectedPlace.coordinates?.lat || 4.49},${selectedPlace.coordinates?.lng || 101.39}&navigate=yes`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="py-1.5 px-1 rounded-xl bg-cyan-600/90 hover:bg-cyan-600 text-white font-bold text-[9.5px] sm:text-[10px] flex items-center justify-center gap-1 transition-all text-center min-w-0 overflow-hidden"
                            >
                              <span className="truncate">Waze</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setStreetViewOpen(true)}
                              className="py-1.5 px-1 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-300 font-bold text-[9.5px] sm:text-[10px] flex items-center justify-center gap-1 transition-all cursor-pointer text-center min-w-0 overflow-hidden"
                            >
                              <Eye className="w-3 h-3 shrink-0" />
                              <span className="truncate">360° View</span>
                            </button>
                          </div>

                          <details className="text-xs bg-stone-950/70 rounded-xl p-2 sm:p-2.5 border border-white/5 group w-full overflow-hidden">
                            <summary className="font-bold text-stone-300 cursor-pointer flex items-center justify-between select-none min-w-0">
                              <span className="truncate pr-1 text-[11px] sm:text-xs">
                                {language === 'bm' ? 'Maklumat & Waktu Operasi' : 'Place Details & Operating Hours'}
                              </span>
                              <span className="text-[10px] text-stone-500 group-open:rotate-180 transition-transform shrink-0">▼</span>
                            </summary>
                            <div className="mt-2 space-y-1.5 pt-2 border-t border-white/5 text-stone-300 text-[11px] overflow-hidden">
                              <p className="leading-relaxed break-words">
                                {language === 'bm' ? selectedPlace.descriptionBm || selectedPlace.description : selectedPlace.description}
                              </p>
                              {selectedPlace.location && (
                                <div className="break-words">
                                  <span className="text-stone-400 font-semibold">Address: </span>
                                  <span>{selectedPlace.location}</span>
                                </div>
                              )}
                              {(selectedPlace.priceRange || selectedPlace.isFree) && (
                                <div className="text-amber-300 font-semibold">
                                  Rate: {selectedPlace.priceRange || (language === 'bm' ? 'Percuma' : 'Free Entry')}
                                </div>
                              )}
                              {selectedPlace.operatingHours?.from && (
                                <div className="font-mono text-[10.5px]">
                                  Hours: {selectedPlace.operatingHours.isOpen24Hours
                                    ? '24 Hours'
                                    : `${selectedPlace.operatingHours.from} – ${selectedPlace.operatingHours.to}`}
                                </div>
                              )}
                              {(selectedPlace.checkIn || selectedPlace.checkOut) && (
                                <div className="text-sky-300 font-mono text-[10.5px]">
                                  Check-in: {selectedPlace.checkIn || '-'} · Check-out: {selectedPlace.checkOut || '-'}
                                </div>
                              )}
                              {(selectedPlace.totalBays !== undefined || selectedPlace.availableBays !== undefined) && (
                                <div className="text-cyan-300 font-mono text-[10.5px]">
                                  Parking Bays: {selectedPlace.availableBays ?? '-'} / {selectedPlace.totalBays ?? '-'}
                                </div>
                              )}
                              {selectedPlace.contact && selectedPlace.contact.trim() !== '' && (
                                <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[11px] break-all">
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <a href={`tel:${selectedPlace.contact}`} className="underline hover:text-emerald-300">
                                    {selectedPlace.contact}
                                  </a>
                                </div>
                              )}
                              {selectedPlace.tags && selectedPlace.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {selectedPlace.tags.map((t, idx) => (
                                    <span key={idx} className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-mono text-stone-300">
                                      #{t}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </details>

                          <div className="bg-stone-950/90 rounded-2xl p-3 border border-emerald-500/30 space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="text-xs font-black text-emerald-400 flex items-center gap-1.5">
                                <span>⭐</span>
                                <span>Visitor Check-in & Reviews</span>
                              </div>
                              <span className="text-[10px] font-mono text-stone-400">
                                {selectedPlace.reviews?.length || 0} reviews
                              </span>
                            </div>

                            <div className="space-y-1.5 pt-1 border-t border-white/10">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-stone-300 font-bold">Your Rating:</span>
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                      key={star}
                                      type="button"
                                      onClick={() => setNewReviewRating(star)}
                                      className={`text-sm cursor-pointer ${star <= newReviewRating ? 'text-amber-400' : 'text-stone-600'}`}
                                    >
                                      ★
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <input
                                type="text"
                                placeholder="Your Name (optional)"
                                value={newReviewAuthor}
                                onChange={(e) => setNewReviewAuthor(e.target.value)}
                                className="w-full bg-stone-900 border border-white/15 rounded-lg px-2.5 py-1 text-xs text-stone-100 placeholder-stone-500 outline-none focus:border-emerald-500"
                              />
                              <textarea
                                placeholder="Leave a review, safety update, or photo check-in note..."
                                value={newReviewComment}
                                onChange={(e) => setNewReviewComment(e.target.value)}
                                rows={2}
                                className="w-full bg-stone-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-stone-100 placeholder-stone-500 outline-none focus:border-emerald-500 resize-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddReview(selectedPlace.id)}
                                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-md transition-all flex items-center justify-center gap-1"
                              >
                                <span>Post Check-in & Review</span>
                              </button>
                            </div>

                            {selectedPlace.reviews && selectedPlace.reviews.length > 0 ? (
                              <div className="space-y-1.5 pt-2 border-t border-white/10 max-h-36 overflow-y-auto [scrollbar-width:thin]">
                                {selectedPlace.reviews.map((rev) => (
                                  <div key={rev.id} className="p-2 rounded-xl bg-stone-900/90 border border-white/5 space-y-1">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="font-bold text-stone-200">{rev.authorName}</span>
                                      <span className="text-amber-400 font-mono font-bold">★ {rev.rating}</span>
                                    </div>
                                    <p className="text-[11px] text-stone-300 leading-snug">{rev.comment}</p>
                                    <div className="text-[9.5px] text-stone-500 font-mono">{rev.timestamp}</div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-stone-400 italic text-center py-1">
                                No check-ins or reviews yet. Be the first to review!
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })()}

        {/* AI Telemetry Alert Overlay */}
        {activeTelemetryAlert && (
          <div className="absolute top-3 sm:top-20 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-sm animate-bounce">
            <div className={`p-3 rounded-2xl border backdrop-blur-xl shadow-2xl flex items-center gap-3 ${
              activeTelemetryAlert.severity === 'high' 
                ? 'bg-red-950/90 border-red-500/50 text-red-200' 
                : 'bg-amber-950/90 border-amber-500/50 text-amber-200'
            }`}>
              <ShieldAlert className={`w-5 h-5 shrink-0 ${activeTelemetryAlert.severity === 'high' ? 'text-red-400' : 'text-amber-400'}`} />
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-widest opacity-70">
                  {activeTelemetryAlert.type.replace(/_/g, ' ')}
                </div>
                <div className="text-xs font-bold leading-tight">{activeTelemetryAlert.message}</div>
              </div>
              <button 
                onClick={() => {
                  stopAllVoiceAlerts();
                  setActiveTelemetryAlert(null);
                }}
                className="ml-auto p-1 hover:bg-white/10 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Calculating Route Spinner Overlay */}
        {isCalculatingRoute && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 p-4 rounded-2xl bg-stone-900/95 backdrop-blur-xl border border-emerald-500/40 shadow-2xl flex items-center gap-3 text-stone-100">
            <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
            <span className="text-xs font-bold">
              {language === 'bm' ? 'Menjana laluan memandu...' : 'Calculating driving route...'}
            </span>
          </div>
        )}

        {/* 3. BOTTOM NAVIGATION CONTROL CARD & SLIDE-UP STEP MODAL (Minimizable to Small Capsule) */}
        {activeRoute &&
          !isCalculatingRoute &&
          !(selectedPlace && is3dDriverMode) &&
          !selectedTownshipHubModal && (
          isNavCardMinimized ? (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 pointer-events-auto select-none max-w-[calc(100vw-20px)] animate-in slide-in-from-bottom duration-200">
              <div className="rounded-full bg-stone-900/95 backdrop-blur-2xl border border-emerald-500/45 shadow-2xl px-3 py-1.5 text-stone-100 flex items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsNavCardMinimized(false)}
                  className="flex items-center gap-2 min-w-0 cursor-pointer hover:opacity-90"
                  title="Expand Navigation & Steps"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="text-xs font-black text-emerald-400 whitespace-nowrap">
                    {activeRoute.aiAdjustedMins || activeRoute.durationMins} min
                  </span>
                  <span className="text-[10.5px] font-bold text-stone-300 whitespace-nowrap">
                    {activeRoute.distanceKm} km
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-stone-800 border border-white/10 text-emerald-300 whitespace-nowrap">
                    {activeRoute.steps.length} {language === 'bm' ? 'langkah' : 'steps'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={isNavigationPaused ? handleResumeNavigation : handleStopNavigation}
                  className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-200 transition-colors cursor-pointer shrink-0"
                  title={isNavigationPaused ? 'Resume' : 'Pause'}
                >
                  {isNavigationPaused ? (
                    <Play className="w-3 h-3 text-cyan-400 fill-current" />
                  ) : (
                    <Pause className="w-3 h-3 text-amber-400 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={toggleMapVoiceLang}
                  className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black border transition-all cursor-pointer shrink-0 ${
                    mapVoiceLang === 'bm'
                      ? 'bg-emerald-900/80 text-emerald-300 border-emerald-500/40'
                      : 'bg-stone-800 text-sky-300 border-white/10'
                  }`}
                  title={mapVoiceLang === 'bm' ? 'Suara: Bahasa Malaysia' : 'Voice: English'}
                >
                  {mapVoiceLang === 'bm' ? '🇲🇾 BM' : '🇬🇧 EN'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsNavCardMinimized(false);
                    setRouteStepsOpen(true);
                  }}
                  className="px-2 py-1 rounded-full bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  title="Expand Step Modal"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">{language === 'bm' ? 'Buka' : 'Expand'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearRoute}
                  className="p-1.5 rounded-full bg-black/40 hover:bg-red-900/60 text-stone-300 hover:text-white transition-colors cursor-pointer shrink-0"
                  title="End Navigation"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          ) : (
          <div className="absolute bottom-2 left-2 right-2 sm:bottom-3 sm:left-6 sm:right-6 sm:max-w-xl sm:mx-auto z-40 pointer-events-auto select-none animate-in slide-in-from-bottom duration-300">
            <div className="rounded-2xl sm:rounded-3xl bg-stone-900/95 backdrop-blur-2xl border border-emerald-500/30 shadow-2xl p-2.5 sm:p-4 text-stone-100 flex flex-col gap-2 sm:gap-2.5">
              {/* Top Handle Bar: Slide Up Steps Toggle + Minimize to Capsule */}
              <div className="flex items-center justify-between gap-2 pt-0.5 pb-1 -mt-1">
                <button
                  type="button"
                  onClick={() => setRouteStepsOpen(!routeStepsOpen)}
                  className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-stone-800/90 border border-white/10 text-[10px] font-mono font-bold text-emerald-400 shadow-sm cursor-pointer active:opacity-75"
                >
                  <span>{routeStepsOpen ? '▼ Hide steps' : `▲ Slide up steps (${activeRoute.steps.length})`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsNavCardMinimized(true)}
                  className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-stone-800/90 hover:bg-stone-700 border border-white/10 text-[10px] font-bold text-stone-300 hover:text-white cursor-pointer transition-colors"
                  title={language === 'bm' ? 'Kecilkan kepada kapsul' : 'Minimize to capsule'}
                >
                  <Minimize2 className="w-3 h-3 text-emerald-400" />
                  <span>{language === 'bm' ? 'Kapsul' : 'Capsule'}</span>
                </button>
              </div>

              {/* Row 1: ETA, Time Remaining, Distance, Live GPS */}
              <div className="flex items-center justify-between pb-1.5 sm:pb-2 border-b border-white/10">
                <div>
                  <div className="text-base sm:text-xl font-black text-emerald-400 leading-none">
                    {(() => {
                      const mins = activeRoute.aiAdjustedMins || activeRoute.durationMins;
                      const arrivalDate = new Date(Date.now() + mins * 60 * 1000);
                      return arrivalDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    })()}
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-stone-400 font-mono font-bold uppercase mt-0.5">
                    {language === 'bm' ? 'Jangka Tiba' : 'Estimated Arrival'}
                  </div>
                </div>

                <div className="text-center font-mono">
                  <div className="flex flex-col items-center">
                    <div className="text-sm sm:text-lg font-extrabold text-stone-100 leading-tight">
                      {activeRoute.aiAdjustedMins || activeRoute.durationMins} min
                    </div>
                    {activeRoute.predictiveSummaryNote && (
                      <div
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 mt-0.5 max-w-[165px]"
                        title={activeRoute.predictiveSummaryNote}
                      >
                        <Sparkles className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                        <span className="text-[8.5px] font-black text-emerald-300 uppercase tracking-tighter truncate">
                          {activeRoute.predictiveSource === 'tomtom_predictive_route'
                            ? 'Predictive Flow'
                            : 'Historical Profile'}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="text-[10px] text-stone-400 font-bold">{activeRoute.distanceKm} km</div>
                </div>

                {/* Recenter Button (pulses if map is panned away) */}
                <button
                  type="button"
                  onClick={() => {
                    setIsAutoFollowEnabled(true);
                    if (mapInstanceRef.current && userGpsCoords) {
                      const metrics = computeUpcomingManeuverMetrics(userGpsCoords.lat, userGpsCoords.lng, activeRoute);
                      easeTo({
                        center: [userGpsCoords.lat, userGpsCoords.lng],
                        zoom: computeDynamicDriverZoom(
                          vehicleSpeedKmh,
                          metrics.distToTurnM,
                          tileLayers[activeMapType]?.maxZoom || 18
                        ),
                        bearing: metrics.segmentBearing ?? currentHeading,
                        pitch: computeDynamicDriverPitch(vehicleSpeedKmh, metrics.distToTurnM),
                        duration: 800,
                      });
                    }
                  }}
                  className={`px-2.5 py-1.5 sm:px-3 sm:py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md ${
                    isAutoFollowEnabled
                      ? 'bg-stone-800 hover:bg-stone-700 text-stone-200'
                      : 'bg-amber-500 hover:bg-amber-400 text-stone-950 font-black animate-pulse shadow-amber-950'
                  }`}
                  title="Recenter camera on vehicle"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>{isAutoFollowEnabled ? 'Followed' : 'Recenter'}</span>
                </button>
              </div>

              {/* Tactical AI Route Optimizer Button (VRP) */}
              <button
                type="button"
                onClick={() => {
                  if (activeRoute.waypoints && activeRoute.waypoints.length > 0) {
                    const optimized = aiRouteOptimizer.optimizeSequence([
                      { lat: activeRoute.originCoords[0], lng: activeRoute.originCoords[1], name: activeRoute.originName },
                      ...activeRoute.waypoints,
                      { lat: activeRoute.destinationCoords[0], lng: activeRoute.destinationCoords[1], name: activeRoute.destinationName }
                    ]);
                    // Implementation note: This would typically re-draw the route with the new sequence
                    console.log("[AI-VRP] Optimized sequence:", optimized);
                  }
                }}
                className="flex items-center justify-center gap-2 w-full py-1.5 rounded-xl bg-stone-800/50 hover:bg-stone-800 border border-emerald-500/20 text-[10px] font-bold text-stone-300 transition-all cursor-pointer mb-1"
              >
                <Route className="w-3.5 h-3.5 text-emerald-400" />
                <span>{language === 'bm' ? 'Optimasi Turutan Laluan AI (VRP)' : 'Optimize AI Stop Sequence (VRP)'}</span>
              </button>

              {/* Row 2: Navigation controls & Turn Steps Drawer Toggle */}
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={isNavigationPaused ? handleResumeNavigation : handleStopNavigation}
                    className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isNavigationPaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 text-cyan-400 fill-current" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 text-amber-400 fill-current" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleSimulateDrive}
                    className={`py-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSimulatingDrive
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'bg-stone-800 hover:bg-stone-700 text-emerald-300'
                    }`}
                    title="Simulate Heading-Up Drive along Route"
                  >
                    <Car className="w-3.5 h-3.5" />
                    <span>{isSimulatingDrive ? 'Stop Sim' : 'Sim Drive'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => togglePwaAudioAlerts()}
                    className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                      isVoiceNavEnabled
                        ? 'bg-stone-800 hover:bg-stone-700 text-emerald-400'
                        : 'bg-stone-800/60 text-stone-500'
                    }`}
                    title={isVoiceNavEnabled ? 'Mute PWA Audio Alerts' : 'Enable PWA Audio Alerts'}
                  >
                    {isVoiceNavEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleEvVoiceAlerts()}
                    className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                      isEvVoiceAlertEnabled
                        ? 'bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300'
                        : 'bg-stone-800/60 text-stone-500'
                    }`}
                    title={isEvVoiceAlertEnabled ? 'EV Charger Voice Alerts: On' : 'EV Charger Voice Alerts: Off'}
                  >
                    <Zap className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleMapVoiceLang}
                    className={`px-2 py-1 rounded-xl transition-colors cursor-pointer text-[10.5px] font-bold border ${
                      mapVoiceLang === 'bm'
                        ? 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border-emerald-500/40'
                        : 'bg-stone-800 hover:bg-stone-700 text-sky-300 border-white/10'
                    }`}
                    title={
                      mapVoiceLang === 'bm'
                        ? 'Suara Peta: Bahasa Malaysia (Klik untuk English)'
                        : 'Map Voice: English (Click for Bahasa Malaysia)'
                    }
                  >
                    {mapVoiceLang === 'bm' ? '🇲🇾 BM' : '🇬🇧 EN'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRouteStepsOpen(!routeStepsOpen)}
                    className="py-1.5 px-2.5 sm:px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span className="hidden sm:inline">Directions ({activeRoute.steps.length})</span>
                    <span className="sm:hidden">Steps ({activeRoute.steps.length})</span>
                    {routeStepsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${activeRoute.originCoords[0]},${activeRoute.originCoords[1]}&destination=${activeRoute.destinationCoords[0]},${activeRoute.destinationCoords[1]}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-1.5 px-2 sm:px-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] sm:text-[11px] flex items-center gap-1 transition-all"
                  >
                    <span>Google</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://waze.com/ul?ll=${activeRoute.destinationCoords[0]},${activeRoute.destinationCoords[1]}&navigate=yes`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-1.5 px-2 sm:px-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[10px] sm:text-[11px] flex items-center gap-1 transition-all"
                  >
                    <span>Waze</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Turn-by-Turn Guidance Drawer (Slide-up on mobile, toggleable) */}
              {routeStepsOpen && (
                <div className="mt-1 space-y-1.5 max-h-48 sm:max-h-40 overflow-y-auto pr-1 [scrollbar-width:thin] border-t border-white/10 pt-2 animate-in slide-in-from-bottom-2 duration-200">
                  <div className="flex items-center justify-between text-[10px] font-mono text-stone-400 pb-1">
                    <span className="font-bold text-stone-300">Turn-by-turn guidance</span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setRouteStepsOpen(false)}
                        className="text-stone-400 hover:text-white font-bold cursor-pointer"
                      >
                        Collapse Steps
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsNavCardMinimized(true)}
                        className="text-emerald-400 hover:text-emerald-300 font-bold cursor-pointer"
                      >
                        Minimize to Capsule
                      </button>
                    </div>
                  </div>
                  {activeRoute.steps.map((step, idx) => (
                    <div
                      key={`step-${idx}`}
                      className="p-2 rounded-xl bg-stone-950/70 border border-white/5 flex items-start gap-2.5 text-xs"
                    >
                      <div className="shrink-0 mt-0.5 text-emerald-400">
                        {renderManeuverSvgIcon(step.icon, 'w-4 h-4')}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-stone-200 leading-snug">
                          {mapVoiceLang === 'bm' || language === 'bm'
                            ? translateNavInstructionToBm(step.instruction)
                            : translateNavInstructionToEn(step.instruction)}
                        </div>
                        {step.distanceMeters > 0 && (
                          <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                            {step.distanceMeters >= 1000
                              ? `${(step.distanceMeters / 1000).toFixed(1)} km`
                              : `${step.distanceMeters} m`}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )
        )}

        {/* FLOATING ALERT CAPSULE, 4 CORRIDOR CAPSULES & COMPACT BOTTOM SHEET OVER FULL-BLEED MAP */}
        {!activeRoute &&
          !isCalculatingRoute &&
          !selectedPlace &&
          !selectedTownshipHubModal &&
          !selectedHazardModal &&
          (() => {
            const topHazard = combinedActiveHazards[0];
            const jammedCorridors = coreCorridorCards.filter(
              (c) => c.statusLabel === 'Blocked' || c.statusLabel === 'Heavy' || c.statusLabel === 'Moderate'
            );
            const activeAlertCount = combinedActiveHazards.length + jammedCorridors.length;

            if (activeCorridorSheet) {
              return (
                <div className="absolute bottom-0 inset-x-0 z-40 px-2.5 sm:px-5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none">
                  <div className="pointer-events-auto mx-auto max-w-xl max-h-[28dvh] overflow-y-auto rounded-2xl bg-[#081410]/95 backdrop-blur-xl border border-emerald-500/35 shadow-2xl p-3 space-y-2 animate-in slide-in-from-bottom-3 duration-200">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-xs sm:text-sm font-extrabold text-white truncate">
                            {activeCorridorSheet.title}
                          </h3>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${activeCorridorSheet.badgeBg}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${activeCorridorSheet.dotColor}`} />
                            <span>{activeCorridorSheet.statusLabel}</span>
                          </span>
                          {activeCorridorSheet.confidence < 0.5 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[9.5px] font-bold">
                              Estimated (Low Probe)
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveCorridorSheet(null)}
                        className="p-1 rounded-full bg-white/10 hover:bg-white/20 text-stone-300 hover:text-white cursor-pointer shrink-0"
                        aria-label="Close corridor bottom sheet"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-xl bg-stone-900/90 border border-white/10 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-400 font-semibold">Live Speed</div>
                        <div className="text-xs font-extrabold text-white tabular-nums">
                          {activeCorridorSheet.speedKmh} km/h
                        </div>
                        <div className="text-[9px] text-stone-400">
                          Free {activeCorridorSheet.freeFlowSpeedKmh} km/h
                        </div>
                      </div>
                      <div className="rounded-xl bg-stone-900/90 border border-white/10 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-400 font-semibold">Est. Delay</div>
                        <div className={`text-xs font-extrabold tabular-nums ${activeCorridorSheet.delayMins > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                          {activeCorridorSheet.delayMins > 0 ? `+${activeCorridorSheet.delayMins} min` : 'On time'}
                        </div>
                        <div className="text-[9px] text-stone-400">
                          {activeCorridorSheet.probeLabel === 'Estimated (Low Probe)' ? 'Low Probe' : 'Live Probe'}
                        </div>
                      </div>
                      <div className="rounded-xl bg-stone-900/90 border border-white/10 px-2 py-1.5">
                        <div className="text-[9.5px] text-stone-400 font-semibold">Confidence</div>
                        <div className="text-xs font-extrabold text-stone-100 tabular-nums">
                          {Math.round(activeCorridorSheet.confidence * 100)}%
                        </div>
                        <div className="text-[9px] text-stone-400">
                          {activeCorridorSheet.corridorHazards.length} hazard{activeCorridorSheet.corridorHazards.length === 1 ? '' : 's'}
                        </div>
                      </div>
                    </div>

                    {activeCorridorSheet.corridorHazards.length > 0 ? (
                      <div className="space-y-1">
                        {activeCorridorSheet.corridorHazards.slice(0, 2).map((hz) => (
                          <button
                            key={hz.id}
                            type="button"
                            onClick={() => {
                              setActiveCorridorSheet(null);
                              setSelectedHazardModal(hz);
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-red-500/12 hover:bg-red-500/20 border border-red-500/30 text-left cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                              <span className="text-[11px] font-bold text-red-100 truncate">
                                {hz.title}
                              </span>
                            </div>
                            <span className="text-[9.5px] font-extrabold uppercase text-red-300 shrink-0">
                              {hz.severity}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-stone-300 leading-snug px-0.5 truncate">
                        {activeCorridorSheet.detailText}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 space-y-1.5">
                {/* Single Clickable Alert Capsule Showing Active Hazard / Jam Count */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (topHazard) {
                        setSelectedHazardModal(topHazard);
                        const hazardCoords = resolveHazardCoords(topHazard);
                        if (mapInstanceRef.current && hazardCoords) {
                          mapInstanceRef.current.flyTo(
                            [hazardCoords.lat, hazardCoords.lng],
                            14,
                            { duration: 0.9 }
                          );
                        }
                      } else if (jammedCorridors[0]) {
                        selectCorridorCapsule(jammedCorridors[0], true);
                      } else {
                        setIngestFeedback(null);
                        setIsHazardIngestModalOpen(true);
                      }
                    }}
                    className={`pointer-events-auto inline-flex max-w-full items-center gap-2 rounded-full backdrop-blur-md border px-3 py-1.5 text-left transition-colors cursor-pointer shadow-lg ${
                      activeAlertCount > 0
                        ? 'bg-[#221110]/85 hover:bg-[#2a1514]/92 border-red-500/45'
                        : 'bg-[#081410]/82 hover:bg-[#0d211a]/92 border-emerald-500/35'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeAlertCount > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    />
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-black uppercase shrink-0 tabular-nums ${
                        activeAlertCount > 0
                          ? 'bg-red-500/25 text-red-200'
                          : 'bg-emerald-500/20 text-emerald-200'
                      }`}
                    >
                      {activeAlertCount} {activeAlertCount === 1 ? 'Alert' : 'Alerts'}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold truncate ${
                        activeAlertCount > 0 ? 'text-red-100' : 'text-emerald-100'
                      }`}
                    >
                      {topHazard
                        ? topHazard.landmark || topHazard.location || topHazard.title
                        : jammedCorridors[0]
                          ? `${jammedCorridors[0].shortTitle} · ${jammedCorridors[0].statusLabel}`
                          : language === 'bm'
                            ? 'Semua Koridor Lancar'
                            : 'Highland Roads Clear'}
                    </span>
                  </button>
                </div>

                {/* Horizontal Scrollable Route Capsules (Desktop only — removed on mobile to maximize map visibility under Alerts) */}
                <div className="hidden sm:flex pointer-events-auto items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-0.5">
                  {coreCorridorCards.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => selectCorridorCapsule(card, true)}
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 bg-[#081410]/85 hover:bg-[#0f241c]/95 backdrop-blur-md border border-white/15 text-[11px] font-bold text-stone-100 whitespace-nowrap shrink-0 shadow-md transition-all active:scale-95 cursor-pointer"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${card.dotColor}`} />
                      <span>{card.shortTitle}</span>
                      <span className={`text-[10px] font-semibold ${card.textColor}`}>
                        {language === 'bm'
                          ? card.statusLabel === 'Blocked'
                            ? 'Ditutup'
                            : card.statusLabel === 'Heavy'
                              ? 'Sesak'
                              : card.statusLabel === 'Moderate'
                                ? 'Perlahan'
                                : 'Lancar'
                          : card.statusLabel}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Start Route Navigation Primary CTA */}
                <button
                  type="button"
                  onClick={() => setIsMapSearchOpen((prev) => !prev)}
                  aria-expanded={isMapSearchOpen}
                  className={`pointer-events-auto w-full py-2 px-4 rounded-xl backdrop-blur-md font-extrabold text-[13px] flex items-center justify-center gap-2 shadow-xl transition-colors active:scale-[0.99] cursor-pointer ${
                    isMapSearchOpen
                      ? 'bg-stone-800/95 hover:bg-stone-700 text-emerald-300 border border-emerald-400/40'
                      : 'bg-[#13a86b]/95 hover:bg-[#10b981] text-[#031f14]'
                  }`}
                >
                  <Route className="w-4 h-4 shrink-0" />
                  <span>
                    {isMapSearchOpen
                      ? language === 'bm'
                        ? 'Tutup Carian Laluan'
                        : 'Close Route Search'
                      : language === 'bm'
                        ? 'Mula Navigasi Laluan'
                        : 'Start Route Navigation'}
                  </span>
                </button>
              </div>
            );
          })()}

      </div>

      {/* Real-Time & Predictive Traffic Forecasting Modal (Triggered from Floating HUD / Forecaster Pill) */}
      <TrafficForecastingModule
        language={language}
        selectedCorridorId={selectedCorridorId}
        onCorridorChange={setSelectedCorridorId}
        onSelectCorridorOnMap={handleSelectCorridorOnMap}
        hideMinimizedBar={true}
      />

      {/* Street View 360° Panorama Simulator Modal */}
      {streetViewOpen && (
        <div
          className="fixed inset-0 z-[140] flex items-start justify-center bg-black/85 backdrop-blur-md p-2 overflow-y-auto camgo-modal-backdrop-enter"
          onClick={() => {
            stopAllVoiceAlerts();
            setStreetViewOpen(false);
          }}
        >
          <div
            className="glass-panel w-full max-w-4xl mt-16 mb-20 pb-28 overflow-y-auto rounded-3xl bg-stone-900 border border-emerald-500/30 shadow-2xl relative camgo-modal-surface-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-stone-950/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between sticky top-0 z-30">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-stone-100 text-sm sm:text-base">
                  {selectedPlace
                    ? `${selectedPlace.name} - Street View 360°`
                    : 'Cameron Highlands Scenic Mountain 360° Panorama'}
                </h3>
              </div>
              <button
                onClick={() => {
                  stopAllVoiceAlerts();
                  setStreetViewOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Close Modal</span>
              </button>
            </div>

            <div className="relative h-[380px] sm:h-[460px] overflow-hidden bg-stone-950 select-none">
              <img
                src={safeSrc(selectedPlace?.imageUrl, DEFAULT_PLACE_IMAGE)}
                alt="360 Panorama"
                className="w-[180%] h-full object-cover transition-transform duration-300 ease-out cursor-grab active:cursor-grabbing"
                style={{
                  transform: `translateX(-${(panoramaHeading % 100) * 0.75}%) scale(1.05)`,
                }}
              />

              <div className="absolute top-4 left-4 p-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-xs text-stone-200 font-mono">
                <div>Compass: {Math.round(panoramaHeading * 3.6)}° N</div>
                <div>Alt: {selectedPlace?.elevation || '1,560 m'}</div>
              </div>

              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 p-1.5 rounded-2xl bg-stone-900/90 backdrop-blur-md border border-white/10">
                <button
                  onClick={() => setPanoramaHeading((prev) => prev - 15)}
                  className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  ◀ Pan Left
                </button>
                <button
                  onClick={() => setPanoramaHeading(45)}
                  className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 transition-colors cursor-pointer"
                  title="Reset Heading"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setPanoramaHeading((prev) => prev + 15)}
                  className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-colors cursor-pointer"
                >
                  Pan Right ▶
                </button>
              </div>
            </div>

            <div className="p-3 bg-stone-950 text-xs text-stone-400 text-center border-t border-white/5">
              {language === 'bm'
                ? 'Paparan jalan 360° interaktif disimulasikan dari koordinat satelit Cameron Highlands.'
                : 'Interactive 360° ground perspective rendered from Cameron Highlands geo-coordinates.'}
            </div>
          </div>
        </div>
      )}

      {/* Non-Blocking Docked Incident Location & AI Traffic Flow Prediction Panel */}
      {selectedHazardModal && (
        <div className="fixed inset-x-2.5 bottom-2.5 sm:inset-x-auto sm:bottom-4 sm:left-4 z-[145] pointer-events-none flex justify-start">
          <div
            className="pointer-events-auto w-full sm:w-[410px] max-h-[68vh] sm:max-h-[78vh] overflow-y-auto rounded-2xl bg-stone-950/95 backdrop-blur-xl border border-rose-500/45 shadow-2xl p-4 pt-3 text-stone-100 space-y-3 animate-in slide-in-from-bottom-4 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky -top-3 z-10 -mx-4 px-4 pt-3 pb-2 bg-stone-950/95 backdrop-blur-xl border-b border-white/10 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-300">
                    {selectedHazardModal.isProvisional
                      ? `🚨 TELEMETRY (-${selectedHazardModal.speedDropPercent || 70}%)`
                      : `⚠️ ${selectedHazardModal.type.replace('_', ' ').toUpperCase()}`}
                  </span>
                  {selectedHazardModal.verifiedBy === 'web_search' && (
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300">
                      🌐 LIVE WEB SEARCH
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                      selectedHazardModal.severity === 'critical' || selectedHazardModal.severity === 'high'
                        ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                        : selectedHazardModal.severity === 'medium' || selectedHazardModal.severity === 'moderate'
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                        : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                    }`}
                  >
                    {selectedHazardModal.severity}
                  </span>
                </div>
                <h4 className="text-sm sm:text-base font-black text-white mt-1 leading-snug">
                  {language === 'bm'
                    ? selectedHazardModal.titleMs || selectedHazardModal.titleBm || selectedHazardModal.title
                    : selectedHazardModal.titleEn || selectedHazardModal.title}
                </h4>
                <div className="text-xs text-emerald-300 font-semibold mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span>📍 {selectedHazardModal.landmark || selectedHazardModal.location}</span>
                  <span className="text-[10px] font-mono text-stone-400">
                    ({resolveHazardCoords(selectedHazardModal).lat.toFixed(4)},{' '}
                    {resolveHazardCoords(selectedHazardModal).lng.toFixed(4)})
                  </span>
                </div>
                {(selectedHazardModal.reportedAt || selectedHazardModal.timestamp) && (
                  <div className="text-[10px] text-stone-400 font-mono mt-0.5">
                    {(() => {
                      const rawTs = selectedHazardModal.reportedAt || selectedHazardModal.timestamp;
                      const parsed = new Date(rawTs);
                      if (!Number.isFinite(parsed.getTime())) return null;
                      return parsed.toLocaleString(language === 'bm' ? 'ms-MY' : 'en-MY', {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true,
                      });
                    })()}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stopAllVoiceAlerts();
                  setHazardLightboxTriggerIndex(null);
                  setSelectedHazardModal(null);
                  onClearFocusedHazard?.();
                }}
                className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer shrink-0"
                aria-label="Close incident prediction panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Uploaded Report Photo(s) with Loading Skeleton, Error Fallback & Fullscreen Lightbox */}
            <HazardPhotoGallery
              images={extractHazardImages(selectedHazardModal)}
              altTitle={
                language === 'bm'
                  ? selectedHazardModal.titleMs || selectedHazardModal.titleBm || selectedHazardModal.title
                  : selectedHazardModal.titleEn || selectedHazardModal.title
              }
              language={language}
              initialLightboxIndex={hazardLightboxTriggerIndex}
              onLightboxClose={() => setHazardLightboxTriggerIndex(null)}
            />

            <p className="text-xs text-stone-300 leading-relaxed">
              {language === 'bm'
                ? selectedHazardModal.summaryMs || selectedHazardModal.descriptionBm || selectedHazardModal.description || selectedHazardModal.summary
                : selectedHazardModal.summaryEn || selectedHazardModal.description || selectedHazardModal.summary}
            </p>

            {(selectedHazardModal.passableStatus || selectedHazardModal.alternativeRoute || selectedHazardModal.sourceUrl) && (
              <div className="rounded-xl bg-stone-900/90 border border-sky-500/30 p-2.5 text-[11px] space-y-1 text-stone-200">
                {selectedHazardModal.passableStatus && (
                  <div>
                    <span className="font-bold text-amber-300">{language === 'bm' ? 'Status Laluan: ' : 'Passable Status: '}</span>
                    <span>{selectedHazardModal.passableStatus}</span>
                  </div>
                )}
                {selectedHazardModal.alternativeRoute && (
                  <div>
                    <span className="font-bold text-emerald-300">{language === 'bm' ? 'Laluan Alternatif: ' : 'Alt Route: '}</span>
                    <span>{selectedHazardModal.alternativeRoute}</span>
                  </div>
                )}
                {selectedHazardModal.sourceUrl && /^https?:\/\//i.test(selectedHazardModal.sourceUrl) && (
                  <div className="pt-0.5">
                    <a
                      href={selectedHazardModal.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 underline font-semibold"
                    >
                      <span>{selectedHazardModal.sourceName || selectedHazardModal.source || 'Source Report'}</span>
                      <span>↗</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Smart Algorithm + AI Traffic Flow Prediction (Single-Spine FT59 + Lagged Inflow + 4-Block Advisory) */}
            {selectedHazardImpact && (
              <div className="rounded-xl bg-stone-900/95 border border-emerald-500/35 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {language === 'bm'
                        ? 'Ramalan Aliran Trafik Pintar & AI'
                        : 'AI & Smart Traffic Flow Prediction'}
                    </span>
                  </div>
                  <span
                    className={`text-[9.5px] font-mono font-black uppercase px-2 py-0.5 rounded-full border ${
                      selectedHazardImpact.flowTrend === 'worsening'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                        : selectedHazardImpact.flowTrend === 'peaking'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    }`}
                  >
                    {selectedHazardImpact.flowTrend}
                  </span>
                </div>

                {/* Live Predictive Metrics */}
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="p-2 rounded-lg bg-stone-950 border border-white/10">
                    <div className="text-[9.5px] text-stone-400 uppercase font-bold">
                      {language === 'bm' ? 'Kelajuan' : 'Pred. Speed'}
                    </div>
                    <div className="text-sm font-black text-amber-300 mt-0.5">
                      {selectedHazardImpact.predictedSpeedKmh} <span className="text-[10px]">km/h</span>
                    </div>
                    <div className="text-[9px] text-stone-500">
                      norm {selectedHazardImpact.baselineSpeedKmh}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-stone-950 border border-white/10">
                    <div className="text-[9.5px] text-stone-400 uppercase font-bold">
                      {language === 'bm' ? 'Kelewatan' : 'Added Delay'}
                    </div>
                    <div className="text-sm font-black text-rose-400 mt-0.5">
                      +{selectedHazardImpact.predictedDelayMins} <span className="text-[10px]">min</span>
                    </div>
                    <div className="text-[9px] text-stone-500">live est.</div>
                  </div>
                  <div className="p-2 rounded-lg bg-stone-950 border border-white/10">
                    <div className="text-[9.5px] text-stone-400 uppercase font-bold">
                      {language === 'bm' ? 'Barisan' : 'Tailback'}
                    </div>
                    <div className="text-sm font-black text-cyan-300 mt-0.5">
                      ~{selectedHazardImpact.congestionSpreadKm} <span className="text-[10px]">km</span>
                    </div>
                    <div className="text-[9px] text-stone-500">FT59 spine</div>
                  </div>
                </div>

                {/* Spatial-Temporal Traffic Model (Real Topology + Lagged Inflow + Incident Cap Guardrail) */}
                <div className="p-2.5 rounded-lg bg-stone-950/90 border border-emerald-500/20 text-[11px] text-stone-200 leading-relaxed space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1">
                      {aiIncidentForecast?.loading && <Loader2 className="w-3 h-3 animate-spin" />}
                      {aiIncidentForecast?.isAiEnhanced
                        ? '✨ Gemini AI Live Flow Forecast'
                        : '⚡ Spatial-Temporal Traffic Model (FT59 Spine)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => triggerAiFlowForecast(selectedHazardModal)}
                      disabled={aiIncidentForecast?.loading}
                      className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 underline cursor-pointer disabled:opacity-50"
                    >
                      {language === 'bm' ? 'Kemas kini AI' : 'Refresh AI'}
                    </button>
                  </div>
                  <p>
                    {aiIncidentForecast && aiIncidentForecast.hazardId === selectedHazardModal.id
                      ? aiIncidentForecast.forecast
                      : language === 'bm'
                        ? selectedHazardImpact.summaryBm
                        : selectedHazardImpact.summary}
                  </p>

                  {/* 4 Upstream Feeder Corridors BPR Ascent Rate + Incident Cap Guardrail */}
                  <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between text-[9.5px] font-mono">
                      <span className="text-stone-400 uppercase font-bold">
                        {language === 'bm' ? 'Aliran 4 Koridor Masuk (BPR)' : '4 Upstream Feeders (BPR Vᵢ)'}
                      </span>
                      {selectedHazardImpact.spatialTemporalModel.anyIncidentCapped && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">
                          {language === 'bm' ? '🛡️ Had Insiden Aktif' : '🛡️ Incident Cap Active'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[9.5px]">
                      {selectedHazardImpact.spatialTemporalModel.feeders.map((f) => (
                        <div
                          key={f.id}
                          className="px-2 py-1 rounded bg-stone-900 border border-white/5 flex items-center justify-between gap-1"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-stone-200 truncate">{f.name}</div>
                            <div className="text-[8.5px] text-stone-400 truncate">
                              → {f.entryJunction} ({f.climbLagMinRange[0]}–{f.climbLagMinRange[1]}m)
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <span className={f.isIncidentCapped ? 'text-amber-300 font-bold' : 'text-emerald-300 font-bold'}>
                              {f.effectiveVi}
                            </span>
                            <span className="block text-[8px] text-stone-500">
                              {f.isIncidentCapped ? 'capped' : 'veh/h'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Central Spine Lagged Wave Propagation (+1h, +2h, +3h) */}
                    <div className="space-y-1 pt-1">
                      <div className="text-[9px] font-mono text-stone-400 uppercase font-bold">
                        {language === 'bm'
                          ? 'Gelombang Tulang Belakang FT59 (+1j / +2j / +3j)'
                          : 'FT59 Spine Lagged Wave (+1h / +2h / +3h)'}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center text-[9px] font-mono">
                        {selectedHazardImpact.spatialTemporalModel.spineNodes.map((node) => {
                          const h1 = node.horizons[0];
                          const h2 = node.horizons[1];
                          const h3 = node.horizons[2];
                          return (
                            <div
                              key={node.id}
                              className="p-1.5 rounded bg-stone-900 border border-white/5 space-y-0.5 min-w-0 overflow-hidden"
                            >
                              <div className="font-bold text-stone-100 truncate text-[9.5px]">{node.name}</div>
                              <div className="text-[8.5px] text-stone-400 whitespace-nowrap tabular-nums">
                                +1h: <strong className={h1.status === 'gridlock' || h1.status === 'heavy' ? 'text-rose-300' : h1.status === 'moderate' ? 'text-amber-300' : 'text-emerald-300'}>{h1.predictedSpeedKmh} km/h</strong>
                              </div>
                              <div className="text-[8.5px] text-stone-400 whitespace-nowrap tabular-nums">
                                +2h: <strong className={h2.status === 'gridlock' || h2.status === 'heavy' ? 'text-rose-300' : h2.status === 'moderate' ? 'text-amber-300' : 'text-emerald-300'}>{h2.predictedSpeedKmh} km/h</strong>
                              </div>
                              <div className="text-[8.5px] text-stone-400 whitespace-nowrap tabular-nums">
                                +3h: <strong className={h3.status === 'gridlock' || h3.status === 'heavy' ? 'text-rose-300' : h3.status === 'moderate' ? 'text-amber-300' : 'text-emerald-300'}>{h3.predictedSpeedKmh} km/h</strong>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recommended Bypass & Incident Advisory Card (4 Clear Required Blocks) */}
                {(() => {
                  const adv = selectedHazardImpact.incidentAdvisory;
                  const badgeClasses =
                    adv.badgeTone === 'green'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                      : adv.badgeTone === 'amber'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                        : 'bg-rose-500/25 text-rose-300 border-rose-400/60';
                  return (
                    <div className="p-2.5 rounded-xl bg-stone-950/95 border border-emerald-500/35 space-y-2 text-[11px]">
                      <div className="text-[10px] font-mono font-black uppercase tracking-wider text-emerald-300">
                        {language === 'bm'
                          ? 'Nasihat Insiden & Cadangan Pintasan'
                          : 'Recommended Bypass & Incident Advisory'}
                      </div>

                      {/* Block 1: Incident Status & Exact Location */}
                      <div className="p-2 rounded-lg bg-stone-900 border border-white/10">
                        <div className="text-[9px] font-mono uppercase text-stone-400 font-bold">
                          {language === 'bm' ? '1. Status Insiden & Lokasi Tepat' : '1. Incident Status & Exact Location'}
                        </div>
                        <div className="text-stone-100 font-bold mt-0.5 leading-snug">
                          {language === 'bm' ? adv.incidentStatusLocationBm : adv.incidentStatusLocation}
                        </div>
                      </div>

                      {/* Block 2: Alternative Route Availability Badge */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-black uppercase tracking-wide ${badgeClasses}`}>
                          {language === 'bm' ? adv.availabilityBadgeBm : adv.availabilityBadge}
                        </span>
                        {(language === 'bm' ? adv.vehicleRestrictionNoteBm : adv.vehicleRestrictionNote) && (
                          <span className="text-[10px] text-amber-200/90 leading-snug">
                            {language === 'bm' ? adv.vehicleRestrictionNoteBm : adv.vehicleRestrictionNote}
                          </span>
                        )}
                      </div>

                      {/* Block 3: Exact Reroute / Gateway Switch */}
                      <div className="p-2 rounded-lg bg-emerald-950/35 border border-emerald-500/25">
                        <div className="text-[9px] font-mono uppercase text-emerald-400 font-bold">
                          {language === 'bm'
                            ? '3. Lencongan Tepat / Tukar Pintu Masuk'
                            : '3. Exact Reroute / Gateway Switch'}
                        </div>
                        <p className="text-emerald-100 mt-0.5 leading-snug font-medium">
                          {language === 'bm' ? adv.exactRerouteBm : adv.exactReroute}
                        </p>
                      </div>

                      {/* Block 4: What to Do & Where to Go Nearby */}
                      <div className="p-2 rounded-lg bg-cyan-950/30 border border-cyan-500/25">
                        <div className="text-[9px] font-mono uppercase text-cyan-300 font-bold">
                          {language === 'bm'
                            ? '4. Tindakan & Lokasi Singgah Berhampiran'
                            : '4. What to Do & Where to Go Nearby'}
                        </div>
                        <p className="text-stone-200 mt-0.5 leading-snug">
                          {language === 'bm' ? adv.whatToDoWhereToGoBm : adv.whatToDoWhereToGo}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Quick Map Re-Center + Community Consensus */}
            <div className="p-2.5 rounded-xl bg-stone-900 border border-white/10 flex items-center justify-between text-xs">
              <span>
                👍 Still There:{' '}
                <strong className="text-amber-300">+{selectedHazardModal.stillThereVotes}</strong>
              </span>
              <span>
                ✅ Cleared:{' '}
                <strong className="text-emerald-400">
                  {selectedHazardModal.clearedVotes}/{CLEARED_VOTE_EXPIRY_THRESHOLD}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => focusHazardOnMap(selectedHazardModal)}
                className="py-2 px-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-200 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>{language === 'bm' ? 'Fokus' : 'Locate'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleHazardVote(selectedHazardModal, 'still_there')}
                className="py-2 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                <span>Still (+1)</span>
              </button>
              <button
                type="button"
                onClick={() => handleHazardVote(selectedHazardModal, 'cleared')}
                className="py-2 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Cleared</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Modal Telegram / JKR / PDRM Hazard Ingestion Modal -> camgo_hazards */}
      {isHazardIngestModalOpen && (
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/80 backdrop-blur-md p-3"
          onClick={() => setIsHazardIngestModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-stone-900 border border-emerald-500/40 shadow-2xl p-4 text-stone-100 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
              <div>
                <div className="text-[10px] font-mono font-black uppercase tracking-wider text-emerald-400">
                  Gemini Multi-Modal Extraction → Firestore camgo_hazards
                </div>
                <h3 className="text-sm sm:text-base font-black text-white mt-0.5">
                  {language === 'bm'
                    ? 'Ingest Amaran Trafik (Telegram / JKR / Infografik)'
                    : 'Ingest Traffic Alert (Telegram / JKR / Infographic)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopAllVoiceAlerts();
                  setIsHazardIngestModalOpen(false);
                }}
                className="p-1.5 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
                aria-label="Close ingest modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Tanah runtuh di KM 43 Jalan Tapah-Ringlet, satu lorong terhalang.',
                'Pokok tumbang near Kea Farm market stretch causing heavy crawl.',
                'Sekatan jalan raya PDRM berhampiran Pos Slim FT185 Simpang Pulai.',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setIngestAlertText(sample)}
                  className="text-[10px] px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-white/10 truncate max-w-full cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-stone-300">
                Source Channel
                <select
                  value={ingestSourceLabel}
                  onChange={(e) => setIngestSourceLabel(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-stone-950 border border-white/15 px-3 py-1.5 text-xs text-stone-100"
                >
                  <option value="Telegram Traffic Channel">Telegram Traffic Channel</option>
                  <option value="JKR Cameron Highlands Facebook">JKR Cameron Highlands Facebook</option>
                  <option value="PDRM Cameron Highlands Facebook">PDRM Cameron Highlands Facebook</option>
                  <option value="Driver Report">Driver Live Report</option>
                </select>
              </label>

              <textarea
                rows={3}
                value={ingestAlertText}
                onChange={(e) => setIngestAlertText(e.target.value)}
                placeholder="Paste BM/EN alert e.g. Tanah runtuh di KM 43 Jalan Tapah-Ringlet..."
                className="w-full rounded-xl bg-stone-950 border border-white/15 p-2.5 text-xs text-stone-100 placeholder-stone-500 focus:outline-none focus:border-emerald-500"
              />

              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-950 border border-dashed border-white/20 text-xs text-stone-300 cursor-pointer hover:border-emerald-400/50">
                <span className="flex items-center gap-2 truncate">
                  <FileImage className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    {ingestImageBase64
                      ? 'Infographic / Screenshot attached'
                      : 'Optional: Upload Telegram/FB Infographic Screenshot'}
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setIngestImageMimeType(file.type || 'image/jpeg');
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setIngestImageBase64(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>

            {ingestFeedback && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[11px] text-emerald-200 font-semibold">
                {ingestFeedback}
              </div>
            )}

            <button
              type="button"
              disabled={isIngestingHazard || (!ingestAlertText.trim() && !ingestImageBase64)}
              onClick={async () => {
                setIsIngestingHazard(true);
                setIngestFeedback(null);
                try {
                  const res = await camgoHazardsService.ingestHazardViaApi({
                    text: ingestAlertText,
                    imageBase64: ingestImageBase64 || undefined,
                    mimeType: ingestImageMimeType,
                    source: ingestSourceLabel,
                  });
                  if (res.document) {
                    setIngestFeedback(
                      `Pinned "${res.document.title}" at (${res.document.lat}, ${res.document.lng}) [${res.document.type}]`
                    );
                    setIngestAlertText('');
                    setIngestImageBase64(null);
                    mapInstanceRef.current?.flyTo([res.document.lat, res.document.lng], 14.5, {
                      duration: 1.0,
                    });
                  }
                } catch (err: any) {
                  setIngestFeedback(err?.message || 'Failed to ingest alert');
                } finally {
                  setIsIngestingHazard(false);
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              {isIngestingHazard ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{isIngestingHazard ? 'Extracting & Pinning...' : 'Extract & Pin to Map'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};