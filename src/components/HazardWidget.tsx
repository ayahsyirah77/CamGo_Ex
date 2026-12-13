import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { HazardAlert, Language, CamgoHazard } from '../types';
import { hazardFeedService, OFFICIAL_AGENCIES } from '../services/hazardFeedService';
import { camgoHazardsService } from '../services/camgoHazardsService';
import { fetchLiveWebHazards } from '../services/webHazardFetcher';
import { audioService } from '../services/audioService';
import { isContinuousHazardAlert, isHazardAlertExpired24h } from '../utils/highlandLogic';
import {
  AlertTriangle,
  ShieldAlert,
  PhoneCall,
  CheckCircle,
  RefreshCw,
  ExternalLink,
  Clock,
  Loader2,
  MapPin,
  LocateFixed,
  Volume2,
  X,
  Info,
} from 'lucide-react';

interface HazardWidgetProps {
  hazards: HazardAlert[];
  language: Language;
}

/** 90 km radius covers all 5 gateways (Sg. Koyan, Simpang Pulai, Lojing, Gua Musang, Tapah) up to Cameron Highlands */
const HAZARD_PROXIMITY_RADIUS_METERS = 90_000;

type GatewayKey =
  | 'ALL'
  | 'INSIDE_CH'
  | 'SG_KOYAN'
  | 'SIMPANG_PULAI'
  | 'LOJING'
  | 'GUA_MUSANG'
  | 'TAPAH';

interface GatewayCorridorDef {
  key: Exclude<GatewayKey, 'ALL'>;
  name: string;
  routeCode: string;
  approxKm: number;
  lat: number;
  lng: number;
  keywords: string[];
}

const GATEWAY_CORRIDORS: GatewayCorridorDef[] = [
  {
    key: 'INSIDE_CH',
    name: 'Inside Cameron',
    routeCode: 'LOCAL',
    approxKm: 15,
    lat: 4.4825,
    lng: 101.3845,
    keywords: [
      'tanah rata',
      'brinchang',
      'kea farm',
      'tringkap',
      'kuala terla',
      'kampung raja',
      'kg raja',
      'ringlet',
      'habu',
      'bertam valley',
      'golden hills',
      'mossy forest',
      'gunung brinchang',
      'local',
      'central spine',
      'cameron highlands district',
    ],
  },
  {
    key: 'SG_KOYAN',
    name: 'Sg. Koyan',
    routeCode: 'FT102',
    approxKm: 55,
    lat: 4.289,
    lng: 101.592,
    keywords: ['sungai koyan', 'sg koyan', 'sg. koyan', 'ft102', 'betau', 'pos betau', 'lembah bertam'],
  },
  {
    key: 'SIMPANG_PULAI',
    name: 'Simpang Pulai',
    routeCode: 'FT185',
    approxKm: 25,
    lat: 4.558,
    lng: 101.345,
    keywords: [
      'simpang pulai',
      'jalan pulai',
      'pos slim',
      'pos selim',
      'pos terisu',
      'blue valley',
      'kampung raja',
      'kg raja',
      'seksyen 27',
      'seksyen 42',
      'seksyen 43',
      'seksyen 44',
    ],
  },
  {
    key: 'LOJING',
    name: 'Lojing',
    routeCode: 'FT185',
    approxKm: 25,
    lat: 4.636,
    lng: 101.464,
    keywords: ['lojing', 'pos blau', 'albarakah', 'seksyen 84'],
  },
  {
    key: 'GUA_MUSANG',
    name: 'Gua Musang',
    routeCode: 'FT185',
    approxKm: 79,
    lat: 4.649,
    lng: 101.518,
    keywords: ['gua musang', 'lojing', 'ft185'],
  },
  {
    key: 'TAPAH',
    name: 'Tapah',
    routeCode: 'FT59',
    approxKm: 33,
    lat: 4.365,
    lng: 101.332,
    keywords: [
      'tapah',
      'kuala woh',
      'ft59',
      'ft059',
      'lata iskandar',
      'batu 14',
      'batu 15',
      'batu 18',
      'batu 19',
      'batu 22',
      'batu 26',
      'ringlet',
      'habu',
    ],
  },
];

function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function formatDistanceLabel(meters: number, isBm: boolean): string {
  if (meters < 1000) {
    return isBm ? `${meters} m` : `${meters} m`;
  }
  const km = (meters / 1000).toFixed(1);
  return `${km} km`;
}

function inferCorridorCoords(item: Partial<HazardAlert>): { lat: number; lng: number } | null {
  const lat = Number(item.lat);
  const lng = Number(item.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
    return { lat, lng };
  }
  const text = `${item.title || ''} ${item.location || ''} ${item.roadRoute || ''} ${item.referenceNo || ''}`.toLowerCase();
  for (const gw of GATEWAY_CORRIDORS) {
    if (gw.keywords.some((kw) => text.includes(kw))) {
      return { lat: gw.lat, lng: gw.lng };
    }
  }
  if (text.includes('tanah rata') || text.includes('brinchang') || text.includes('kea farm') || text.includes('cameron')) {
    return { lat: 4.4721, lng: 101.3766 };
  }
  return null;
}

function matchesGateway(item: HazardAlert, gateway: GatewayKey): boolean {
  if (gateway === 'ALL') return true;
  const def = GATEWAY_CORRIDORS.find((g) => g.key === gateway);
  if (!def) return true;
  const blob = `${item.title || ''} ${item.titleBm || ''} ${item.location || ''} ${item.roadRoute || ''} ${item.referenceNo || ''} ${item.description || ''}`.toLowerCase();
  if (gateway === 'GUA_MUSANG') {
    return (
      blob.includes('gua musang') ||
      blob.includes('lojing') ||
      blob.includes('pos blau') ||
      blob.includes('seksyen 84')
    );
  }
  if (gateway === 'SIMPANG_PULAI') {
    return (
      blob.includes('simpang pulai') ||
      blob.includes('jalan pulai') ||
      blob.includes('pos slim') ||
      blob.includes('pos selim') ||
      blob.includes('pos terisu') ||
      blob.includes('blue valley') ||
      blob.includes('kampung raja') ||
      blob.includes('kg raja') ||
      blob.includes('seksyen 27') ||
      blob.includes('seksyen 42') ||
      blob.includes('seksyen 43') ||
      blob.includes('seksyen 44')
    );
  }
  return def.keywords.some((kw) => blob.includes(kw));
}

function isActionableIncident(item: HazardAlert): boolean {
  const statusLower = `${item.status || ''} ${item.title || ''}`.toLowerCase();
  if (
    item.referenceNo?.startsWith('CH-MONITOR-') ||
    item.corridorStatus === 'cleared' ||
    item.corridorStatus === 'monitored' ||
    statusLower.includes('cleared') ||
    statusLower.includes('selesai') ||
    statusLower.includes('fully clear') ||
    statusLower.includes('resolved') ||
    statusLower.includes('24/7 active patrol') ||
    statusLower.includes('24/7 baseline monitoring')
  ) {
    return false;
  }

  const incidentTypes = new Set([
    'accident',
    'landslide',
    'road_closure',
    'flood',
    'flash_flood',
    'fallen_tree',
    'flood_or_fallen_tree',
  ]);
  const isConcreteIncidentType = Boolean(item.type && incidentTypes.has(item.type));

  if (item.corridorStatus === 'caution' && !isConcreteIncidentType) {
    return false;
  }

  return (
    isConcreteIncidentType ||
    item.corridorStatus === 'closed' ||
    item.corridorStatus === 'diversion' ||
    item.corridorStatus === 'single_lane' ||
    item.severity === 'critical' ||
    item.severity === 'high' ||
    item.severity === 'moderate' ||
    item.severity === 'medium'
  );
}

export const HazardWidget: React.FC<HazardWidgetProps> = ({ hazards, language }) => {
  const [filterAgency, setFilterAgency] = useState<'ALL' | 'CRITICAL' | 'ACCIDENTS' | 'PDRM' | 'JKR' | 'MDCH'>('ALL');
  const [selectedGateway, setSelectedGateway] = useState<GatewayKey>('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [liveCamgoHazards, setLiveCamgoHazards] = useState<CamgoHazard[]>(() =>
    camgoHazardsService.getCachedActiveHazards()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // 90 km Proximity Guard States
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'locating' | 'active' | 'denied' | 'unavailable'>('locating');
  const [dismissedProximityIds, setDismissedProximityIds] = useState<Set<string>>(() => new Set());
  const alertedHazardIdsRef = useRef<Set<string>>(new Set());

  const isBm = language === 'bm';

  const requestProximityGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('active');
      },
      (err) => {
        setGpsStatus(err?.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
  }, []);

  // Continuous geolocation watch for 90 km hazard proximity guard
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    requestProximityGps();
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('active');
      },
      (err) => {
        if (err?.code === 1) {
          setGpsStatus('denied');
        }
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );
    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [requestProximityGps]);

  // Subscribe to live hazards & fetch initial unified feed + web accident reports
  useEffect(() => {
    let active = true;
    hazardFeedService.fetchLiveFeed(false).catch(() => {});
    fetchLiveWebHazards({ force: false }).catch(() => {});

    const unsubCamgo = camgoHazardsService.subscribeActiveHazards((list) => {
      if (active && Array.isArray(list)) {
        setLiveCamgoHazards(list);
      }
    });

    const expiryTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);

    return () => {
      active = false;
      unsubCamgo();
      window.clearInterval(expiryTimer);
    };
  }, []);

  // Unified one-tap refresh across Web/RSS corridor search + PDRM/JKR/MDCH feeds
  const handleUnifiedRefresh = async () => {
    setIsRefreshing(true);
    setSyncFeedback(
      isBm
        ? 'Menyemak insiden terkini dari Sg. Koyan, Simpang Pulai, Lojing, Gua Musang & Tapah ke Cameron Highlands...'
        : 'Checking live incidents from Sg. Koyan, Simpang Pulai, Lojing, Gua Musang & Tapah to Cameron Highlands...'
    );
    try {
      const [webOutcome, feedOutcome] = await Promise.allSettled([
        fetchLiveWebHazards({ force: true }),
        hazardFeedService.syncFeeds(),
      ]);

      const webCountSynced = webOutcome.status === 'fulfilled' ? webOutcome.value.syncedCount : 0;
      const feedCountSynced =
        feedOutcome.status === 'fulfilled' && feedOutcome.value.success
          ? feedOutcome.value.alerts.length
          : 0;

      setSyncFeedback(
        isBm
          ? `Dikemas kini: ${feedCountSynced} notis rasmi & ${webCountSynced} laporan laluan dalam radius 90 km.`
          : `Updated: ${feedCountSynced} official notices & ${webCountSynced} live route reports checked across 90 km.`
      );
    } catch {
      setSyncFeedback(
        isBm
          ? 'Menggunakan makluman terkini dari cache rasmi.'
          : 'Showing latest verified notices from cache.'
      );
    } finally {
      setIsRefreshing(false);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const mergedHazards = useMemo<
    Array<HazardAlert & { isWebSearch?: boolean; distanceMeters?: number | null }>
  >(() => {
    const camgoAsAlerts = liveCamgoHazards
      .filter((h) => h && !isHazardAlertExpired24h(h, nowMs))
      .map((h) => {
        const isWeb = h.verifiedBy === 'web_search';
        const severity: HazardAlert['severity'] =
          h.severity === 'critical'
            ? 'critical'
            : h.severity === 'high'
            ? 'high'
            : h.severity === 'medium' || h.severity === 'moderate'
            ? 'moderate'
            : 'low';
        const lat = Number(h.lat);
        const lng = Number(h.lng);
        const hasValidCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;

        return {
          id: `camgo-${h.id}`,
          title: h.titleEn || h.title,
          titleBm: h.titleMs || h.titleBm || h.title,
          severity,
          corridorStatus: h.corridorStatus || h.laneState,
          laneState: h.laneState || h.corridorStatus,
          location: h.landmark || h.location || h.corridor || 'Cameron Highlands',
          roadRoute: h.corridor?.startsWith('FT185')
            ? 'FT185'
            : h.corridor?.startsWith('FT59')
            ? 'FT59'
            : h.corridor?.startsWith('FT102')
            ? 'FT102'
            : h.corridor || 'Cameron Highlands',
          description: h.summaryEn || h.summary || h.description || h.title,
          descriptionBm: h.summaryMs || h.descriptionBm || h.summary || h.description || h.title,
          type:
            h.hazardType === 'accident' || h.type === 'accident'
              ? 'accident'
              : h.hazardType === 'flash_flood' || h.type === 'flood'
              ? 'flood'
              : h.hazardType === 'fallen_tree' || h.type === 'fallen_tree'
              ? 'fallen_tree'
              : h.type === 'flood_or_fallen_tree'
              ? 'flood_or_fallen_tree'
              : h.type === 'closure' || h.type === 'road_closure' || h.type === 'roadblock'
              ? 'road_closure'
              : h.type === 'weather'
              ? 'fog'
              : h.type,
          reportedTime:
            h.reportedAt || h.updatedAt
              ? new Date(h.reportedAt || h.updatedAt || '').toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Live',
          reportedAt: h.reportedAt || h.createdAt || h.timestamp,
          createdAt: h.createdAt || h.reportedAt || h.timestamp,
          expiresAt: h.expiresAt,
          isContinuous: isContinuousHazardAlert(h),
          isPersistent: isContinuousHazardAlert(h),
          status: h.passableStatus || (isWeb ? 'Live Web Report' : 'Active Pin'),
          source: h.sourceName || h.source || (isWeb ? 'Malaysian News / JKR' : 'CamGo Live'),
          sourceUrl: h.sourceUrl,
          actionTaken: h.alternativeRoute,
          actionTakenBm: h.alternativeRoute,
          referenceNo: h.corridor || (isWeb ? 'WEB_SEARCH' : 'COMMUNITY_PIN'),
          isVerifiedAgency: isWeb,
          isWebSearch: isWeb,
          timestamp: h.reportedAt || h.updatedAt || h.timestamp,
          lat: hasValidCoords ? lat : undefined,
          lng: hasValidCoords ? lng : undefined,
        } as HazardAlert & { isWebSearch?: boolean };
      });

    // Deduplicate by normalized id/title and drop non-continuous alerts older than 24h
    const dedupMap = new Map<string, HazardAlert & { isWebSearch?: boolean }>();
    for (const item of [...camgoAsAlerts, ...hazards]) {
      if (!item || isHazardAlertExpired24h(item, nowMs)) continue;
      const key = item.id || item.title.toLowerCase();
      if (!dedupMap.has(key)) {
        dedupMap.set(key, item);
      }
    }

    return Array.from(dedupMap.values()).map((item) => {
      const coords = inferCorridorCoords(item);
      const distanceMeters =
        userCoords && coords
          ? haversineDistanceMeters(userCoords.lat, userCoords.lng, coords.lat, coords.lng)
          : null;
      return {
        ...item,
        lat: coords?.lat,
        lng: coords?.lng,
        distanceMeters,
      };
    });
  }, [liveCamgoHazards, hazards, userCoords, nowMs]);

  // Actionable hazards within 90 km of user's GPS
  const nearbyHazards90Km = useMemo(() => {
    return mergedHazards
      .filter(
        (h) =>
          isActionableIncident(h) &&
          typeof h.distanceMeters === 'number' &&
          h.distanceMeters <= HAZARD_PROXIMITY_RADIUS_METERS
      )
      .sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
  }, [mergedHazards]);

  const visibleNearbyHazards = useMemo(() => {
    return nearbyHazards90Km.filter((h) => !dismissedProximityIds.has(h.id));
  }, [nearbyHazards90Km, dismissedProximityIds]);

  // Play alert chime once per newly detected hazard inside 90 km
  useEffect(() => {
    if (nearbyHazards90Km.length === 0) return;
    let enteredNew = false;
    nearbyHazards90Km.forEach((h) => {
      if (!alertedHazardIdsRef.current.has(h.id)) {
        alertedHazardIdsRef.current.add(h.id);
        enteredNew = true;
      }
    });
    if (enteredNew && audioService.getAudioState() === 'ready') {
      audioService.playTestChime();
    }
  }, [nearbyHazards90Km]);

  // Corridor summary counts across Sg. Koyan, Simpang Pulai, Lojing, Gua Musang, Tapah -> Cameron Highlands
  const corridorSummaries = useMemo(() => {
    return GATEWAY_CORRIDORS.map((gw) => {
      const matches = mergedHazards.filter((h) => matchesGateway(h, gw.key));
      const activeIncidents = matches.filter(isActionableIncident);
      const hasCritical = activeIncidents.some((h) => h.severity === 'critical' || h.severity === 'high');
      return {
        ...gw,
        totalCount: matches.length,
        activeCount: activeIncidents.length,
        hasCritical,
      };
    });
  }, [mergedHazards]);

  const isPdrmAlert = (h: HazardAlert) =>
    h.agency === 'PDRM' ||
    h.source?.toLowerCase().includes('pdrm') ||
    h.agencyName?.toLowerCase().includes('pdrm') ||
    h.source?.toLowerCase().includes('polis');

  const isAccidentAlert = (h: HazardAlert) => {
    if (h.type === 'accident') return true;
    const blob = `${h.title || ''} ${h.titleBm || ''} ${h.description || ''}`.toLowerCase();
    return (
      blob.includes('kemalangan') ||
      blob.includes('nahas') ||
      blob.includes('accident') ||
      blob.includes('crash') ||
      blob.includes('terbabas') ||
      blob.includes('terbalik') ||
      blob.includes('bertembung')
    );
  };

  const filteredHazards = useMemo(() => {
    const sevWeight = (s: HazardAlert['severity']) =>
      s === 'critical' || s === 'high' ? 0 : s === 'moderate' || s === 'medium' ? 1 : 2;

    return mergedHazards
      .filter((h) => matchesGateway(h, selectedGateway))
      .filter((h) => {
        if (filterAgency === 'CRITICAL') return h.severity === 'critical' || h.severity === 'high';
        if (filterAgency === 'ACCIDENTS') return isAccidentAlert(h);
        if (filterAgency === 'PDRM') return isPdrmAlert(h);
        if (filterAgency === 'JKR') return h.agency === 'JKR' || h.source?.toLowerCase().includes('jkr');
        if (filterAgency === 'MDCH') return h.agency === 'MDCH' || h.source?.toLowerCase().includes('mdch');
        return true;
      })
      .sort((a, b) => {
        const diffSev = sevWeight(a.severity) - sevWeight(b.severity);
        if (diffSev !== 0) return diffSev;
        return (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity);
      });
  }, [mergedHazards, selectedGateway, filterAgency]);

  const getSeverityBadge = (hazard: HazardAlert) => {
    const cs = hazard.corridorStatus || hazard.laneState;
    if (cs === 'closed' || hazard.severity === 'critical' || hazard.severity === 'high') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-300">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{cs === 'closed' ? (isBm ? 'Ditutup' : 'Closed') : isBm ? 'Kritikal' : 'Critical'}</span>
        </span>
      );
    }
    if (cs === 'diversion') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
          <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{isBm ? 'Lencongan (Dibuka)' : 'Diversion (Passable)'}</span>
        </span>
      );
    }
    if (cs === 'single_lane') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
          <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{isBm ? '1 Lorong Dibuka' : '1-Lane Open'}</span>
        </span>
      );
    }
    if (cs === 'monitored') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
          <CheckCircle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{isBm ? 'Dipantau (Dibuka)' : 'Monitored (Open)'}</span>
        </span>
      );
    }
    if (cs === 'caution' || hazard.severity === 'medium' || hazard.severity === 'moderate') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
          <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{isBm ? 'Waspada (Dibuka)' : 'Caution (Open)'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
        <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{isBm ? 'Lancar / Notis' : 'Clear / Notice'}</span>
      </span>
    );
  };

  return (
    <div className="rounded-2xl sm:rounded-3xl bg-stone-900/75 border border-white/10 p-4 sm:p-6 shadow-2xl space-y-5">
      {/* 1. Clean, Streamlined Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="min-w-0">
          <h3 className="text-lg sm:text-2xl font-heading font-extrabold text-white tracking-tight">
            {isBm ? 'Notis & Amaran Laluan' : 'Notice & Route Alerts'}
          </h3>
          <p className="text-xs sm:text-sm text-stone-300 mt-1 leading-relaxed">
            {isBm
              ? 'Semakan langsung kemalangan jalan raya, tanah runtuh, banjir kilat & pokok tumbang di dalam Cameron Highlands (Tanah Rata, Brinchang, Kea Farm, Ringlet) serta semua laluan masuk 90 km (Tapah FT59, Simpang Pulai FT185, Lojing, Gua Musang & Sg. Koyan).'
              : 'Live watch for road accidents, landslides, flash floods, fallen trees & closures within Cameron Highlands (Tanah Rata, Brinchang, Kea Farm, Ringlet) and all 5 Gateway Routes within 90 km (Tapah FT59, Simpang Pulai FT185, Lojing, Gua Musang & Sg. Koyan).'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUnifiedRefresh}
            disabled={isRefreshing}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs sm:text-sm font-extrabold flex items-center gap-2 transition-colors active:scale-[0.98] cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isRefreshing ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isRefreshing
                ? isBm
                  ? 'Menyemak...'
                  : 'Checking...'
                : isBm
                ? 'Segar Semula'
                : 'Refresh Alerts'}
            </span>
          </button>

          <a
            href="tel:999"
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4 shrink-0" />
            <span>SOS 999</span>
          </a>
        </div>
      </div>

      {/* Sync Feedback */}
      {syncFeedback && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs sm:text-sm flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{syncFeedback}</span>
        </div>
      )}

      {/* 2. 90 km Hazard Proximity Guard */}
      {visibleNearbyHazards.length > 0 ? (
        <section
          role="alert"
          className="rounded-2xl bg-rose-950/55 border border-rose-500/60 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h4 className="text-sm sm:text-base font-extrabold text-rose-100">
                  {isBm
                    ? `${visibleNearbyHazards.length} Insiden Aktif Dalam 90 km`
                    : `${visibleNearbyHazards.length} Active Road Hazard${visibleNearbyHazards.length > 1 ? 's' : ''} Within 90 km`}
                </h4>
                <p className="text-xs sm:text-sm text-rose-200/90 mt-0.5 leading-relaxed">
                  {isBm
                    ? 'Laluan menuju Cameron Highlands mempunyai amaran aktif dalam radius 90 km dari lokasi anda.'
                    : 'Active road advisories detected within 90 km along approaches to Cameron Highlands.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  audioService.unlockAudio();
                  audioService.playTestChime();
                }}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/40 text-rose-200 cursor-pointer"
                title={isBm ? 'Bunyikan Amaran' : 'Play Alert Chime'}
                aria-label="Play Alert Chime"
              >
                <Volume2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setDismissedProximityIds((prev) => {
                    const next = new Set(prev);
                    visibleNearbyHazards.forEach((h) => next.add(h.id));
                    return next;
                  })
                }
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-stone-900/80 hover:bg-stone-800 text-stone-300 hover:text-white border border-white/10 cursor-pointer"
                title={isBm ? 'Tutup sementara' : 'Dismiss warning'}
                aria-label="Dismiss warning"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="divide-y divide-rose-500/25 border-t border-rose-500/25">
            {visibleNearbyHazards.slice(0, 3).map((near) => (
              <div
                key={`prox-${near.id}`}
                className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-white truncate">
                    {isBm ? near.titleBm || near.title : near.title}
                  </div>
                  <div className="text-xs text-rose-200/80 truncate">{near.location}</div>
                </div>
                <span className="font-mono font-bold tabular-nums text-rose-200 whitespace-nowrap shrink-0">
                  {typeof near.distanceMeters === 'number'
                    ? formatDistanceLabel(near.distanceMeters, isBm)
                    : '< 90 km'}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="px-4 py-3 rounded-2xl bg-stone-950/70 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex items-center gap-2.5 text-stone-200 min-w-0">
            <LocateFixed
              className={`w-4 h-4 shrink-0 ${
                gpsStatus === 'active'
                  ? 'text-emerald-400'
                  : gpsStatus === 'locating'
                  ? 'text-amber-400 animate-spin'
                  : 'text-stone-400'
              }`}
            />
            <span className="leading-snug">
              {gpsStatus === 'active'
                ? isBm
                  ? 'Pengesan Jarak 90 km Aktif: Tiada bahaya jalan dalam lingkungan 90 km.'
                  : '90 km Hazard Proximity Guard Active: No active road hazards within 90 km.'
                : gpsStatus === 'locating'
                ? isBm
                  ? 'Mengesan lokasi GPS untuk semakan laluan 90 km...'
                  : 'Checking GPS location for 90 km hazard proximity guard...'
                : gpsStatus === 'denied'
                ? isBm
                  ? 'Akses GPS disekat. Benarkan lokasi untuk semakan automatik 90 km.'
                  : 'Location permission denied. Enable GPS for automatic 90 km corridor alerts.'
                : isBm
                ? 'GPS tidak tersedia. Semakan laluan 90 km tetap dipaparkan di bawah.'
                : 'GPS unavailable. 90 km corridor watch from all 5 gateways is shown below.'}
            </span>
          </div>
          {gpsStatus !== 'active' && gpsStatus !== 'locating' && (
            <button
              type="button"
              onClick={requestProximityGps}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-emerald-300 text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              {isBm ? 'Aktifkan GPS' : 'Enable GPS'}
            </button>
          )}
        </div>
      )}

      {/* 3. 5-Gateway Corridor Watch (Sg. Koyan, Simpang Pulai, Lojing, Gua Musang, Tapah -> Cameron Highlands) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-stone-300">
            {isBm ? 'Dalam Cameron Highlands & Laluan Masuk Utama (90 km)' : 'Within Cameron Highlands & All Gateway Routes (90 km)'}
          </h4>
          {selectedGateway !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedGateway('ALL')}
              className="text-xs font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              {isBm ? 'Lihat Semua Laluan' : 'Show All Routes'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          <button
            type="button"
            onClick={() => setSelectedGateway('ALL')}
            className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
              selectedGateway === 'ALL'
                ? 'bg-amber-500 text-stone-950 border-amber-400 font-extrabold'
                : 'bg-stone-950/70 hover:bg-stone-800/80 text-stone-200 border-white/10'
            }`}
          >
            <div className="text-xs font-bold truncate">{isBm ? 'Semua Laluan' : 'All Gateways'}</div>
            <div
              className={`text-[11px] tabular-nums mt-0.5 ${
                selectedGateway === 'ALL' ? 'text-stone-900' : 'text-stone-400'
              }`}
            >
              {mergedHazards.length} {isBm ? 'notis' : 'notices'}
            </div>
          </button>

          {corridorSummaries.map((gw) => {
            const active = selectedGateway === gw.key;
            return (
              <button
                key={gw.key}
                type="button"
                onClick={() => setSelectedGateway(active ? 'ALL' : gw.key)}
                className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-stone-950 border-amber-400'
                    : 'bg-stone-950/70 hover:bg-stone-800/80 text-stone-100 border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold truncate">{gw.name}</span>
                  <span
                    className={`text-[10px] font-mono tabular-nums ${
                      active ? 'text-stone-900' : 'text-stone-400'
                    }`}
                  >
                    {gw.routeCode}
                  </span>
                </div>
                <div
                  className={`text-[11px] font-semibold mt-0.5 flex items-center gap-1 ${
                    active
                      ? 'text-stone-950'
                      : gw.hasCritical
                      ? 'text-rose-300'
                      : gw.activeCount > 0
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }`}
                >
                  {gw.activeCount > 0 ? (
                    <>
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {gw.activeCount} {isBm ? 'insiden' : gw.activeCount === 1 ? 'incident' : 'incidents'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-3 h-3 shrink-0" />
                      <span>{isBm ? 'Lancar' : 'Clear'}</span>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Simple Segmented Filter Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: 'ALL', label: isBm ? 'Semua' : 'All' },
            { id: 'ACCIDENTS', label: isBm ? 'Kemalangan' : 'Accidents' },
            { id: 'CRITICAL', label: isBm ? 'Kritikal' : 'Critical' },
            { id: 'PDRM', label: 'PDRM' },
            { id: 'JKR', label: 'JKR' },
            { id: 'MDCH', label: 'MDCH' },
          ] as const
        ).map((tab) => {
          const isActive = filterAgency === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterAgency(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                isActive
                  ? 'bg-stone-100 text-stone-950 border-stone-100'
                  : 'bg-stone-950/60 hover:bg-stone-800 text-stone-300 border-white/10'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 5. Clean, High-Contrast Readable Notices Feed */}
      <div className="space-y-3">
        {filteredHazards.length === 0 ? (
          <div className="p-6 sm:p-8 text-center rounded-2xl bg-stone-950/60 border border-white/10 space-y-2">
            <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
            <div className="text-sm sm:text-base font-bold text-white">
              {isBm ? 'Tiada Insiden Aktif Dikesan' : 'No Active Incidents Reported'}
            </div>
            <p className="text-xs sm:text-sm text-stone-400 max-w-md mx-auto leading-relaxed">
              {isBm
                ? 'Laluan yang dipilih berada dalam keadaan baik dan dipantau oleh pihak berkuasa.'
                : 'This route selection currently shows clear travel conditions under active agency monitoring.'}
            </p>
          </div>
        ) : (
          filteredHazards.map((hazard) => {
            const isPdrm = isPdrmAlert(hazard);
            const isJkr = hazard.agency === 'JKR' || hazard.source?.toLowerCase().includes('jkr');
            const isWithin90Km =
              isActionableIncident(hazard) &&
              typeof hazard.distanceMeters === 'number' &&
              hazard.distanceMeters <= HAZARD_PROXIMITY_RADIUS_METERS;
            const officialUrl =
              hazard.sourceUrl ||
              (isPdrm
                ? 'https://www.facebook.com/PolisDaerahCameronHighlands'
                : isJkr
                ? 'https://bencanaalam.jkr.gov.my'
                : 'https://mdcameron.gov.my');

            return (
              <article
                key={hazard.id}
                className={`rounded-2xl p-4 sm:p-5 border transition-colors space-y-3 ${
                  isWithin90Km && (hazard.severity === 'critical' || hazard.severity === 'high')
                    ? 'bg-rose-950/30 border-rose-500/50'
                    : 'bg-stone-950/75 border-white/10 hover:border-white/20'
                }`}
              >
                {/* Quiet unboxed metadata + severity */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-400">
                    <span className="font-semibold text-stone-200">
                      {hazard.agencyName || hazard.source || 'Official Notice'}
                    </span>
                    {((hazard as any).verifiedBy === 'titiwangsa_ranger' ||
                      String(hazard.source || '').includes('Titiwangsa Ranger')) && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300">
                        Verified Community Reporter
                      </span>
                    )}
                    {hazard.type && hazard.type !== 'hazard' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-rose-300">
                          {hazard.type === 'accident'
                            ? isBm
                              ? 'Kemalangan'
                              : 'Accident'
                            : hazard.type === 'landslide'
                            ? isBm
                              ? 'Tanah Runtuh'
                              : 'Landslide'
                            : hazard.type === 'flood' || hazard.type === 'flash_flood'
                            ? isBm
                              ? 'Banjir Kilat'
                              : 'Flash Flood'
                            : hazard.type === 'fallen_tree'
                            ? isBm
                              ? 'Pokok Tumbang'
                              : 'Fallen Tree'
                            : hazard.type === 'flood_or_fallen_tree'
                            ? isBm
                              ? 'Banjir / Pokok Tumbang'
                              : 'Flood / Fallen Tree'
                            : hazard.type === 'road_closure'
                            ? isBm
                              ? 'Penutupan Jalan'
                              : 'Road Closure'
                            : isBm
                            ? 'Kerja Jalan'
                            : 'Roadwork'}
                        </span>
                      </>
                    )}
                    {hazard.roadRoute && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-stone-300">{hazard.roadRoute}</span>
                      </>
                    )}
                    {typeof hazard.distanceMeters === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {formatDistanceLabel(hazard.distanceMeters, isBm)}
                        </span>
                      </>
                    )}
                    {(hazard.reportedTime || hazard.reportedAt) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-stone-500" />
                          {hazard.reportedTime ||
                            (/\b20\d{2}\b/.test(String(hazard.reportedAt || '')) &&
                            !Number.isNaN(Date.parse(String(hazard.reportedAt)))
                              ? new Date(String(hazard.reportedAt)).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : hazard.reportedAt)}
                        </span>
                      </>
                    )}
                    {isContinuousHazardAlert(hazard) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-amber-300">
                          {isBm ? 'Amaran Berterusan' : 'Ongoing Advisory'}
                        </span>
                      </>
                    )}
                  </div>

                  {getSeverityBadge(hazard)}
                </div>

                {/* Main Title & Location */}
                <div className="space-y-1">
                  <h4 className="text-base sm:text-lg font-bold text-white leading-snug">
                    {isBm ? hazard.titleBm || hazard.title : hazard.title}
                  </h4>
                  <div className="flex items-start gap-1.5 text-xs sm:text-sm text-amber-300 font-medium">
                    <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                    <span>{hazard.location}</span>
                  </div>
                </div>

                {/* Clear Readable Summary */}
                <p className="text-sm text-stone-200 leading-relaxed">
                  {isBm ? hazard.descriptionBm || hazard.description : hazard.description}
                </p>

                {/* Advisory Note */}
                {(hazard.actionTaken || hazard.actionTakenBm) && (
                  <div className="pt-2.5 border-t border-white/10 text-xs sm:text-sm text-stone-300 leading-relaxed">
                    <span className="font-bold text-amber-300">
                      {isBm ? 'Nasihat Laluan: ' : 'Route Advisory: '}
                    </span>
                    <span>{isBm ? hazard.actionTakenBm || hazard.actionTaken : hazard.actionTaken}</span>
                  </div>
                )}

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-white/10 text-xs">
                  <span className="font-semibold text-emerald-400">
                    {hazard.status || (isBm ? 'Dipantau Agensi' : 'Agency Monitored')}
                  </span>

                  <div className="flex items-center gap-4">
                    {hazard.agencyHotline && (
                      <a
                        href={`tel:${hazard.agencyHotline.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-mono font-bold py-1"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>{hazard.agencyHotline}</span>
                      </a>
                    )}
                    <a
                      href={officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sky-300 hover:text-sky-200 hover:underline font-semibold py-1"
                    >
                      <span>{isBm ? 'Sumber Rasmi' : 'Official Source'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* 6. Compact Official Helplines Strip (at bottom so notices stay above the fold) */}
      <section className="pt-4 border-t border-white/10 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-stone-300">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{isBm ? 'Talian Rasmi Agensi Cameron Highlands' : 'Official Agency Helplines'}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {OFFICIAL_AGENCIES.map((agency) => (
            <div
              key={agency.id}
              className="rounded-xl bg-stone-950/60 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{agency.shortName}</div>
                <a
                  href={`tel:${agency.hotline.replace(/\s+/g, '')}`}
                  className="text-xs font-mono text-amber-300 hover:underline block mt-0.5"
                >
                  {agency.hotline}
                </a>
              </div>
              <a
                href={agency.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-sky-300 flex items-center gap-1 shrink-0"
              >
                <span>Portal</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
