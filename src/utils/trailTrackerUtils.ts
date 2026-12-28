import {
  TrailBreadcrumbPoint,
  TrailSafetySession,
  isValidGpsCoord,
  normalizeMalaysianWhatsAppPhone,
} from '../services/trailSafetyService';
import {
  calculateBearing,
  calculateHaversineDistance,
  getCompassCardinal,
} from './beaconUtils';

export type MapLayerType = 'topo' | 'satellite' | 'hsk' | 'weather';

export type SignalHealthLevel = 'live' | 'weak' | 'lost' | 'completed';

export type TrailIncidentCategory =
  | 'minor_injury'
  | 'medical_exhaustion'
  | 'off_trail'
  | 'weather_hold'
  | 'equipment_failure'
  | 'sos_false_alarm'
  | 'rescue_dispatched'
  | 'note';

export type TrailIncidentSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface TrailIncidentRecord {
  id: string;
  sessionId: string;
  category: TrailIncidentCategory;
  severity: TrailIncidentSeverity;
  note: string;
  actionTaken: string;
  guideName: string;
  createdByUid?: string;
  createdAt: string;
}

export interface TrailCoordWeather {
  lat: number;
  lng: number;
  tempC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  windDirectionDeg: number;
  windCardinal: string;
  precipitationMmH: number;
  rainProbabilityPct: number;
  humidityPct: number;
  weatherCode: number;
  conditionEn: string;
  conditionBm: string;
  hasHighWindWarning: boolean;
  hasHeavyRainWarning: boolean;
  hasThunderstormWarning: boolean;
  hasHazardWarning: boolean;
  fetchedAt: string;
  isCached?: boolean;
}

export interface TrackSegment {
  points: [number, number][];
  isGap: boolean;
  gapSeconds: number;
  fromIdx: number;
  toIdx: number;
}

export interface ComputedTrackMetrics {
  totalDistanceMeters: number;
  totalDistanceKm: number;
  elevationGainM: number;
  elevationMinM: number | null;
  elevationMaxM: number | null;
  movingTimeSec: number;
  restTimeSec: number;
  elapsedSec: number;
  avgSpeedKmh: number | null;
  avgPaceMinPerKm: number | null;
  headingDeg: number | null;
  headingCardinal: string | null;
  gapCount: number;
  largestGapSec: number;
  segments: TrackSegment[];
}

export interface SignalHealthState {
  level: SignalHealthLevel;
  labelEn: string;
  labelBm: string;
  ageSeconds: number | null;
  ageTextEn: string;
  ageTextBm: string;
  isRecentBurst: boolean;
  burstAgeSeconds: number | null;
  isPastEta: boolean;
}

export interface TimelineEventItem {
  id: string;
  timestamp: string;
  timeMs: number;
  kind:
    | 'start'
    | 'gap'
    | 'resumed'
    | 'rest'
    | 'inactivity'
    | 'sos'
    | 'overdue'
    | 'low_battery'
    | 'incident'
    | 'rescue'
    | 'completed'
    | 'ping';
  titleEn: string;
  titleBm: string;
  detailEn?: string;
  detailBm?: string;
  tone: 'emerald' | 'sky' | 'amber' | 'rose' | 'stone';
}

export const INCIDENT_CATEGORY_META: Record<
  TrailIncidentCategory,
  { labelEn: string; labelBm: string; colorClass: string }
> = {
  minor_injury: {
    labelEn: 'Minor Injury',
    labelBm: 'Kecederaan Ringan',
    colorClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  },
  medical_exhaustion: {
    labelEn: 'Medical / Exhaustion',
    labelBm: 'Perubatan / Keletihan',
    colorClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  },
  off_trail: {
    labelEn: 'Off-Trail / Lost',
    labelBm: 'Tersasar Laluan',
    colorClass: 'bg-orange-500/20 text-orange-200 border-orange-400/40',
  },
  weather_hold: {
    labelEn: 'Weather Hold',
    labelBm: 'Tangguh Cuaca',
    colorClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  equipment_failure: {
    labelEn: 'Equipment Failure',
    labelBm: 'Kerosakan Peralatan',
    colorClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  },
  sos_false_alarm: {
    labelEn: 'SOS False Alarm',
    labelBm: 'Penggera Palsu SOS',
    colorClass: 'bg-stone-500/25 text-stone-200 border-stone-400/40',
  },
  rescue_dispatched: {
    labelEn: 'Rescue Dispatched',
    labelBm: 'Penyelamat Dikerah',
    colorClass: 'bg-rose-600/30 text-rose-100 border-rose-400/60',
  },
  note: {
    labelEn: 'Guide Note',
    labelBm: 'Nota Jurupandu',
    colorClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  },
};

export const INCIDENT_SEVERITY_META: Record<
  TrailIncidentSeverity,
  { labelEn: string; labelBm: string; badgeClass: string }
> = {
  low: {
    labelEn: 'Low',
    labelBm: 'Rendah',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
  },
  medium: {
    labelEn: 'Medium',
    labelBm: 'Sederhana',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
  },
  high: {
    labelEn: 'High',
    labelBm: 'Tinggi',
    badgeClass: 'bg-orange-500/25 text-orange-200 border-orange-400/50',
  },
  critical: {
    labelEn: 'Critical',
    labelBm: 'Kritikal',
    badgeClass: 'bg-rose-600/35 text-rose-100 border-rose-400/70',
  },
};

const WEATHER_CODE_LABELS: Record<number, { en: string; bm: string }> = {
  0: { en: 'Clear Sky', bm: 'Langit Cerah' },
  1: { en: 'Mainly Clear', bm: 'Kebanyakannya Cerah' },
  2: { en: 'Partly Cloudy', bm: 'Separa Berawan' },
  3: { en: 'Overcast', bm: 'Mendung' },
  45: { en: 'Fog / Mist', bm: 'Berkabus' },
  48: { en: 'Dense Fog', bm: 'Kabus Tebal' },
  51: { en: 'Light Drizzle', bm: 'Gerimis Ringan' },
  53: { en: 'Moderate Drizzle', bm: 'Gerimis Sederhana' },
  55: { en: 'Dense Drizzle', bm: 'Gerimis Lebat' },
  61: { en: 'Light Rain', bm: 'Hujan Ringan' },
  63: { en: 'Moderate Rain', bm: 'Hujan Sederhana' },
  65: { en: 'Heavy Rain', bm: 'Hujan Lebat' },
  80: { en: 'Light Showers', bm: 'Hujan Renyai' },
  81: { en: 'Moderate Showers', bm: 'Hujan Sederhana' },
  82: { en: 'Violent Showers', bm: 'Hujan Sangat Lebat' },
  95: { en: 'Thunderstorm', bm: 'Ribut Petir' },
  96: { en: 'Thunderstorm + Hail', bm: 'Ribut Petir + Hujan Batu' },
  99: { en: 'Severe Thunderstorm', bm: 'Ribut Petir Hebat' },
};

function toDmsPart(val: number, pos: string, neg: string): string {
  const dir = val >= 0 ? pos : neg;
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg}°${String(min).padStart(2, '0')}'${sec.toFixed(1).padStart(4, '0')}"${dir}`;
}

export function formatDms(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'N/A';
  return `${toDmsPart(lat, 'N', 'S')} ${toDmsPart(lng, 'E', 'W')}`;
}

export function formatDd(lat: number, lng: number, digits = 6): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return 'N/A';
  return `${lat.toFixed(digits)}, ${lng.toFixed(digits)}`;
}

export function formatCompactAge(seconds: number | null, isBm = false): string {
  if (seconds === null || !Number.isFinite(seconds)) {
    return isBm ? 'Menunggu isyarat' : 'Awaiting ping';
  }
  const s = Math.max(0, Math.floor(seconds));
  if (s < 10) return isBm ? 'Baru sahaja' : 'Just now';
  if (s < 60) return isBm ? `${s}s lalu` : `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return isBm ? `${m}m lalu` : `${m}m ago`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return isBm ? `${h}j ${remM}m lalu` : `${h}h ${remM}m ago`;
}

export function formatDurationCompact(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

export function getSessionCoords(session: TrailSafetySession): {
  lat: number;
  lng: number;
  hasValid: boolean;
} {
  const lat = session.currentLocation?.lat ?? session.lastKnownLat;
  const lng = session.currentLocation?.lng ?? session.lastKnownLng;
  return {
    lat: Number.isFinite(lat) ? lat : 4.472145,
    lng: Number.isFinite(lng) ? lng : 101.376829,
    hasValid: isValidGpsCoord(lat, lng),
  };
}

export function getSessionBattery(session: TrailSafetySession): number | null {
  const raw =
    session.telemetry?.batteryPercent ??
    session.currentLocation?.batteryLevel ??
    session.batteryLevel ??
    null;
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : null;
}

export function getSignalHealthState(
  session: TrailSafetySession,
  nowMs: number = Date.now()
): SignalHealthState {
  if (session.status === 'completed' || session.isActive === false || session.checkedOutAt) {
    return {
      level: 'completed',
      labelEn: 'SAFE CHECK-OUT',
      labelBm: 'DAFTAR KELUAR SELAMAT',
      ageSeconds: null,
      ageTextEn: 'Ended',
      ageTextBm: 'Tamat',
      isRecentBurst: false,
      burstAgeSeconds: null,
      isPastEta: false,
    };
  }

  const lastIso = session.lastUpdatedAt || session.updatedAt || session.startedAt;
  const lastMs = lastIso ? new Date(lastIso).getTime() : NaN;
  const ageSeconds = Number.isFinite(lastMs) ? Math.max(0, Math.floor((nowMs - lastMs) / 1000)) : null;

  const etaMs = session.expectedReturnAt ? new Date(session.expectedReturnAt).getTime() : NaN;
  const isPastEta = Number.isFinite(etaMs) && nowMs > etaMs;

  const regainedMs = session.lastSignalRegainedAt
    ? new Date(session.lastSignalRegainedAt).getTime()
    : NaN;
  const burstAgeSeconds = Number.isFinite(regainedMs)
    ? Math.max(0, Math.floor((nowMs - regainedMs) / 1000))
    : null;
  const isRecentBurst = burstAgeSeconds !== null && burstAgeSeconds <= 180;

  // AUTO_FALL / AUTO_IMMOBILIZED / SOS => highest urgency
  if (
    session.status === 'sos' ||
    session.emergencyStatus === 'AUTO_FALL' ||
    session.emergencyStatus === 'AUTO_IMMOBILIZED' ||
    session.status === 'overdue' ||
    isPastEta ||
    (ageSeconds !== null && ageSeconds > 600 && session.status !== 'resting')
  ) {
    const isAutoFall = session.emergencyStatus === 'AUTO_FALL';
    const isAutoImmob = session.emergencyStatus === 'AUTO_IMMOBILIZED';
    return {
      level: 'lost',
      labelEn: isAutoFall
        ? 'SOS ALERT — FALL DETECTED'
        : isAutoImmob
        ? 'SOS ALERT — NO MOVEMENT'
        : session.status === 'sos'
        ? 'EMERGENCY SOS'
        : isPastEta || session.status === 'overdue'
        ? 'SIGNAL LOST / OVERDUE'
        : 'SIGNAL LOST',
      labelBm: isAutoFall
        ? 'AMARAN SOS — JATUH DIKESAN'
        : isAutoImmob
        ? 'AMARAN SOS — TIADA PERGERAKAN'
        : session.status === 'sos'
        ? 'KECEMASAN SOS'
        : isPastEta || session.status === 'overdue'
        ? 'ISYARAT TERPUTUS / LEWAT'
        : 'ISYARAT TERPUTUS',
      ageSeconds,
      ageTextEn: formatCompactAge(ageSeconds, false),
      ageTextBm: formatCompactAge(ageSeconds, true),
      isRecentBurst,
      burstAgeSeconds,
      isPastEta,
    };
  }

  // Calm Resting state (GPS throttled to 3 min)
  if (session.status === 'resting') {
    const restLeftMin = session.restUntil
      ? Math.max(0, Math.ceil((new Date(session.restUntil).getTime() - nowMs) / 60_000))
      : 0;
    return {
      level: 'live',
      labelEn: `RESTING${restLeftMin > 0 ? ` • ${restLeftMin}m left` : ''}`,
      labelBm: `BEREHAT${restLeftMin > 0 ? ` • ${restLeftMin}m lagi` : ''}`,
      ageSeconds,
      ageTextEn: formatCompactAge(ageSeconds, false),
      ageTextBm: formatCompactAge(ageSeconds, true),
      isRecentBurst: false,
      burstAgeSeconds: null,
      isPastEta: false,
    };
  }

  // 2–10 min OR weak network OR buffered burst arriving => WEAK / INTERMITTENT (Amber)
  const isWeakConn =
    session.telemetry?.isOnline === false ||
    session.telemetry?.signalLevel === 'weak' ||
    session.telemetry?.signalLevel === 'offline';

  if ((ageSeconds !== null && ageSeconds >= 120) || isWeakConn || isRecentBurst) {
    return {
      level: 'weak',
      labelEn: 'WEAK / INTERMITTENT',
      labelBm: 'ISYARAT LEMAH / TERPUTUS-PUTUS',
      ageSeconds,
      ageTextEn: formatCompactAge(ageSeconds, false),
      ageTextBm: formatCompactAge(ageSeconds, true),
      isRecentBurst,
      burstAgeSeconds,
      isPastEta,
    };
  }

  return {
    level: 'live',
    labelEn: 'LIVE',
    labelBm: 'LANGSUNG',
    ageSeconds,
    ageTextEn: formatCompactAge(ageSeconds, false),
    ageTextBm: formatCompactAge(ageSeconds, true),
    isRecentBurst: false,
    burstAgeSeconds: null,
    isPastEta: false,
  };
}

export function getSessionUrgencyRank(session: TrailSafetySession, nowMs: number = Date.now()): number {
  if (
    session.emergencyStatus === 'AUTO_FALL' ||
    session.emergencyStatus === 'AUTO_IMMOBILIZED' ||
    session.status === 'sos'
  ) {
    return 0;
  }
  const health = getSignalHealthState(session, nowMs);
  if (session.status === 'overdue' || health.isPastEta) return 1;
  const bat = getSessionBattery(session);
  if (bat !== null && bat <= 10) return 1;
  if (health.level === 'lost') return 2;
  if (health.level === 'weak') return 3;
  if (bat !== null && bat < 20) return 4;
  if (session.status === 'resting') return 5;
  if (health.level === 'live') return 6;
  return 7;
}

const GAP_THRESHOLD_SEC = 210; // >3.5 min gap between recorded breadcrumbs flags a signal gap line

export function computeTrackMetrics(
  session: TrailSafetySession,
  nowMs: number = Date.now()
): ComputedTrackMetrics {
  const rawCrumbs = Array.isArray(session.breadcrumbs) ? session.breadcrumbs : [];
  const crumbs = rawCrumbs
    .filter((pt) => pt && isValidGpsCoord(pt.lat, pt.lng))
    .slice()
    .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

  const segments: TrackSegment[] = [];
  let totalDistM = 0;
  let elevGain = 0;
  let elevMin: number | null = null;
  let elevMax: number | null = null;
  let movingTimeSec = 0;
  let restTimeSec = 0;
  let gapCount = 0;
  let largestGapSec = 0;

  let currentNormal: [number, number][] = [];
  let currentStartIdx = 0;

  for (let i = 0; i < crumbs.length; i += 1) {
    const pt = crumbs[i];
    if (typeof pt.altitude === 'number' && Number.isFinite(pt.altitude)) {
      if (elevMin === null || pt.altitude < elevMin) elevMin = pt.altitude;
      if (elevMax === null || pt.altitude > elevMax) elevMax = pt.altitude;
    }

    if (i === 0) {
      currentNormal = [[pt.lat, pt.lng]];
      currentStartIdx = 0;
      continue;
    }

    const prev = crumbs[i - 1];
    const dtSec = Math.max(
      0,
      Math.round(
        (new Date(pt.timestamp || 0).getTime() - new Date(prev.timestamp || 0).getTime()) / 1000
      )
    );
    const stepDistM = calculateHaversineDistance(prev.lat, prev.lng, pt.lat, pt.lng);
    const isGap = Boolean(pt.segmentBreak) || dtSec >= GAP_THRESHOLD_SEC;

    if (isGap) {
      gapCount += 1;
      if (dtSec > largestGapSec) largestGapSec = dtSec;
      if (currentNormal.length > 1) {
        segments.push({
          points: currentNormal,
          isGap: false,
          gapSeconds: 0,
          fromIdx: currentStartIdx,
          toIdx: i - 1,
        });
      }
      segments.push({
        points: [
          [prev.lat, prev.lng],
          [pt.lat, pt.lng],
        ],
        isGap: true,
        gapSeconds: dtSec,
        fromIdx: i - 1,
        toIdx: i,
      });
      currentNormal = [[pt.lat, pt.lng]];
      currentStartIdx = i;
    } else {
      currentNormal.push([pt.lat, pt.lng]);
      totalDistM += stepDistM;
      if (
        typeof prev.altitude === 'number' &&
        typeof pt.altitude === 'number' &&
        pt.altitude - prev.altitude > 1
      ) {
        elevGain += pt.altitude - prev.altitude;
      }
      if (stepDistM >= 4) {
        movingTimeSec += dtSec;
      } else {
        restTimeSec += dtSec;
      }
    }
  }

  if (currentNormal.length > 1) {
    segments.push({
      points: currentNormal,
      isGap: false,
      gapSeconds: 0,
      fromIdx: currentStartIdx,
      toIdx: crumbs.length - 1,
    });
  }

  const finalDistM =
    typeof session.totalDistanceMeters === 'number' && session.totalDistanceMeters > totalDistM
      ? session.totalDistanceMeters
      : totalDistM;

  const finalElevGainM =
    typeof session.elevationGainM === 'number' && session.elevationGainM > elevGain
      ? session.elevationGainM
      : elevGain;

  const startMs = new Date(session.recordingStartedAt || session.startedAt || nowMs).getTime();
  const endMs = session.checkedOutAt ? new Date(session.checkedOutAt).getTime() : nowMs;
  const elapsedSec =
    typeof session.elapsedRecordingSec === 'number' && session.elapsedRecordingSec > 0
      ? session.elapsedRecordingSec
      : Number.isFinite(startMs)
      ? Math.max(0, Math.floor((endMs - startMs) / 1000))
      : 0;

  const totalDistanceKm = finalDistM / 1000;
  const effectiveMoveSec = movingTimeSec > 0 ? movingTimeSec : elapsedSec;
  const avgSpeedKmh =
    totalDistanceKm >= 0.05 && effectiveMoveSec >= 30
      ? Number((totalDistanceKm / (effectiveMoveSec / 3600)).toFixed(1))
      : null;

  const avgPaceMinPerKm =
    totalDistanceKm >= 0.05 && effectiveMoveSec >= 30
      ? Number((effectiveMoveSec / 60 / totalDistanceKm).toFixed(1))
      : null;

  let headingDeg: number | null = null;
  let headingCardinal: string | null = null;
  if (crumbs.length >= 2) {
    const last = crumbs[crumbs.length - 1];
    for (let i = crumbs.length - 2; i >= 0; i -= 1) {
      const candidate = crumbs[i];
      if (calculateHaversineDistance(candidate.lat, candidate.lng, last.lat, last.lng) >= 3) {
        headingDeg = calculateBearing(candidate.lat, candidate.lng, last.lat, last.lng);
        headingCardinal = getCompassCardinal(headingDeg);
        break;
      }
    }
  }

  return {
    totalDistanceMeters: Math.round(finalDistM),
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    elevationGainM: Math.round(finalElevGainM),
    elevationMinM: elevMin !== null ? Math.round(elevMin) : null,
    elevationMaxM: elevMax !== null ? Math.round(elevMax) : null,
    movingTimeSec,
    restTimeSec,
    elapsedSec,
    avgSpeedKmh,
    avgPaceMinPerKm,
    headingDeg,
    headingCardinal,
    gapCount,
    largestGapSec,
    segments,
  };
}

export function buildTimelineEvents(
  session: TrailSafetySession,
  incidents: TrailIncidentRecord[] = []
): TimelineEventItem[] {
  const events: TimelineEventItem[] = [];

  if (session.startedAt) {
    events.push({
      id: 'evt-start',
      timestamp: session.startedAt,
      timeMs: new Date(session.startedAt).getTime(),
      kind: 'start',
      titleEn: `Hike Check-In Started (${session.trailName})`,
      titleBm: `Daftar Masuk Pendakian Bermula (${session.trailName})`,
      detailEn: `Group of ${session.groupSize || 1} · Expected return ${new Date(
        session.expectedReturnAt || session.startedAt
      ).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`,
      detailBm: `Kumpulan ${session.groupSize || 1} org · Jangkaan pulang ${new Date(
        session.expectedReturnAt || session.startedAt
      ).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`,
      tone: 'emerald',
    });
  }

  const crumbs = (session.breadcrumbs || [])
    .filter((pt) => pt && isValidGpsCoord(pt.lat, pt.lng))
    .slice()
    .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

  let bufferedSinceGap = 0;
  for (let i = 1; i < crumbs.length; i += 1) {
    const prev = crumbs[i - 1];
    const pt = crumbs[i];
    const prevMs = new Date(prev.timestamp || 0).getTime();
    const curMs = new Date(pt.timestamp || 0).getTime();
    const dtSec = Number.isFinite(prevMs) && Number.isFinite(curMs) ? Math.round((curMs - prevMs) / 1000) : 0;

    if (pt.segmentBreak || dtSec >= GAP_THRESHOLD_SEC) {
      events.push({
        id: `evt-gap-${i}-${pt.timestamp}`,
        timestamp: prev.timestamp,
        timeMs: prevMs || curMs - 1000,
        kind: 'gap',
        titleEn: pt.segmentBreak ? 'Tracking Paused / Signal Gap' : 'Signal Gap Detected',
        titleBm: pt.segmentBreak ? 'Jejak Dijeda / Jurang Isyarat' : 'Jurang Isyarat Dikesan',
        detailEn:
          dtSec > 0
            ? `No updates for ${formatDurationCompact(dtSec)} from ${prev.lat.toFixed(4)}, ${prev.lng.toFixed(4)}`
            : `Paused at ${prev.lat.toFixed(4)}, ${prev.lng.toFixed(4)}`,
        detailBm:
          dtSec > 0
            ? `Tiada kemas kini selama ${formatDurationCompact(dtSec)} dari ${prev.lat.toFixed(4)}, ${prev.lng.toFixed(4)}`
            : `Dijeda di ${prev.lat.toFixed(4)}, ${prev.lng.toFixed(4)}`,
        tone: 'amber',
      });
      bufferedSinceGap = 1;
      events.push({
        id: `evt-resume-${i}-${pt.timestamp}`,
        timestamp: pt.timestamp,
        timeMs: curMs,
        kind: 'resumed',
        titleEn: 'Signal Resumed',
        titleBm: 'Isyarat Pulih',
        detailEn: `Resumed at ${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)} (${Math.round(pt.altitude || 1450)}m)`,
        detailBm: `Sambung semula di ${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)} (${Math.round(pt.altitude || 1450)}m)`,
        tone: 'sky',
      });
    } else if (bufferedSinceGap > 0) {
      bufferedSinceGap += 1;
    }

    if (pt.isQuickPing && pt.note && i > 0) {
      events.push({
        id: `evt-ping-${i}-${pt.timestamp}`,
        timestamp: pt.timestamp,
        timeMs: curMs,
        kind: 'ping',
        titleEn: pt.note,
        titleBm: pt.note,
        detailEn: `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)} · ${Math.round(pt.altitude || 1450)}m`,
        detailBm: `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)} · ${Math.round(pt.altitude || 1450)}m`,
        tone: 'sky',
      });
    }
  }

  if (session.lastSignalRegainedAt) {
    const gapLabel = session.offlineGapSeconds
      ? formatDurationCompact(session.offlineGapSeconds)
      : 'offline period';
    events.push({
      id: `evt-regained-${session.lastSignalRegainedAt}`,
      timestamp: session.lastSignalRegainedAt,
      timeMs: new Date(session.lastSignalRegainedAt).getTime(),
      kind: 'resumed',
      titleEn: 'Buffered GPS Batch Synced',
      titleBm: 'Kumpulan GPS Luar Talian Disegerakkan',
      detailEn: `Recovered after ${gapLabel} (${crumbs.length} total points synced)`,
      detailBm: `Pulih selepas ${gapLabel} (${crumbs.length} titik jumlah)`,
      tone: 'sky',
    });
  }

  if (session.inactivityAlert1At) {
    events.push({
      id: 'evt-inact-1',
      timestamp: session.inactivityAlert1At,
      timeMs: new Date(session.inactivityAlert1At).getTime(),
      kind: 'inactivity',
      titleEn: '15-Min Stillness Warning',
      titleBm: 'Amaran Tiada Pergerakan 15 Minit',
      tone: 'amber',
    });
  }

  if (session.inactivityAlert2At) {
    events.push({
      id: 'evt-inact-2',
      timestamp: session.inactivityAlert2At,
      timeMs: new Date(session.inactivityAlert2At).getTime(),
      kind: 'inactivity',
      titleEn: '30-Min Critical Immobility Alert',
      titleBm: 'Amaran Kritikal Tiada Pergerakan 30 Minit',
      tone: 'rose',
    });
  }

  if (session.lowBatteryAlert) {
    events.push({
      id: 'evt-low-bat',
      timestamp: session.updatedAt || session.startedAt,
      timeMs: new Date(session.updatedAt || session.startedAt).getTime(),
      kind: 'low_battery',
      titleEn: `Low Battery Mode (${getSessionBattery(session) ?? '≤15'}%)`,
      titleBm: `Mod Bateri Rendah (${getSessionBattery(session) ?? '≤15'}%)`,
      tone: 'amber',
    });
  }

  if (session.overdueTriggeredAt) {
    events.push({
      id: 'evt-overdue',
      timestamp: session.overdueTriggeredAt,
      timeMs: new Date(session.overdueTriggeredAt).getTime(),
      kind: 'overdue',
      titleEn: 'Overdue Check-In Alert Triggered',
      titleBm: 'Amaran Lewat Daftar Keluar Diaktifkan',
      tone: 'rose',
    });
  }

  if (session.sosTriggeredAt) {
    events.push({
      id: 'evt-sos',
      timestamp: session.sosTriggeredAt,
      timeMs: new Date(session.sosTriggeredAt).getTime(),
      kind: 'sos',
      titleEn: 'Emergency SOS Activated',
      titleBm: 'Kecemasan SOS Diaktifkan',
      detailEn: session.alertReason && session.alertReason !== 'manual_sos' ? session.alertReason : undefined,
      detailBm: session.alertReason && session.alertReason !== 'manual_sos' ? session.alertReason : undefined,
      tone: 'rose',
    });
  }

  incidents.forEach((inc) => {
    const meta = INCIDENT_CATEGORY_META[inc.category] || INCIDENT_CATEGORY_META.note;
    events.push({
      id: `inc-${inc.id}`,
      timestamp: inc.createdAt,
      timeMs: new Date(inc.createdAt).getTime(),
      kind: inc.category === 'rescue_dispatched' ? 'rescue' : 'incident',
      titleEn: `${meta.labelEn} (${inc.severity.toUpperCase()})`,
      titleBm: `${meta.labelBm} (${inc.severity.toUpperCase()})`,
      detailEn: `${inc.note}${inc.actionTaken ? ` · Action: ${inc.actionTaken}` : ''} — ${inc.guideName}`,
      detailBm: `${inc.note}${inc.actionTaken ? ` · Tindakan: ${inc.actionTaken}` : ''} — ${inc.guideName}`,
      tone:
        inc.category === 'rescue_dispatched' || inc.severity === 'critical'
          ? 'rose'
          : inc.severity === 'high' || inc.severity === 'medium'
          ? 'amber'
          : 'emerald',
    });
  });

  // Include Safety Suite timelineLogs (fall, immobilized, rest stop, battery survival)
  if (Array.isArray(session.timelineLogs)) {
    session.timelineLogs.forEach((log) => {
      if (!log || !log.at) return;
      const isEmergency = log.type === 'auto_fall' || log.type === 'auto_immobilized' || log.type === 'battery_critical_10';
      const isRest = log.type.startsWith('rest_');
      const isBat = log.type.startsWith('battery_');
      events.push({
        id: `tlog-${log.id}`,
        timestamp: log.at,
        timeMs: new Date(log.at).getTime(),
        kind: isEmergency ? 'sos' : isRest ? 'rest' : isBat ? 'low_battery' : 'ping',
        titleEn: log.message,
        titleBm: log.message,
        detailEn:
          typeof log.lat === 'number' && typeof log.lng === 'number'
            ? `${log.lat.toFixed(5)}, ${log.lng.toFixed(5)}`
            : undefined,
        detailBm:
          typeof log.lat === 'number' && typeof log.lng === 'number'
            ? `${log.lat.toFixed(5)}, ${log.lng.toFixed(5)}`
            : undefined,
        tone: isEmergency ? 'rose' : isBat ? 'amber' : isRest ? 'sky' : 'emerald',
      });
    });
  }

  if (session.checkedOutAt) {
    events.push({
      id: 'evt-completed',
      timestamp: session.checkedOutAt,
      timeMs: new Date(session.checkedOutAt).getTime(),
      kind: 'completed',
      titleEn: 'Safe Check-Out Completed',
      titleBm: 'Daftar Keluar Selamat Selesai',
      tone: 'emerald',
    });
  }

  return events
    .filter((e) => Number.isFinite(e.timeMs))
    .sort((a, b) => b.timeMs - a.timeMs);
}

// =========================================================================
// Cached Coordinate-Based Open-Meteo Weather Helper (12-min TTL + 429 guard)
// =========================================================================
const COORD_WEATHER_TTL_MS = 12 * 60 * 1000;
const COORD_WEATHER_PREFIX = 'camgo_coord_weather_v1_';
const weatherMemoryCache = new Map<string, { ts: number; data: TrailCoordWeather }>();
const weatherInFlight = new Map<string, Promise<TrailCoordWeather | null>>();
let weatherCooldownUntil = 0;

function coordCacheKey(lat: number, lng: number): string {
  // Round to ~1km grid so nearby hikers share one cached Open-Meteo call
  return `${lat.toFixed(2)}_${lng.toFixed(2)}`;
}

export async function fetchCoordWeather(
  lat: number,
  lng: number,
  forceRefresh = false
): Promise<TrailCoordWeather | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = coordCacheKey(lat, lng);

  // Check memory cache
  const mem = weatherMemoryCache.get(key);
  if (!forceRefresh && mem && Date.now() - mem.ts < COORD_WEATHER_TTL_MS) {
    return { ...mem.data, isCached: true };
  }

  // Check localStorage cache
  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${COORD_WEATHER_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts: number; data: TrailCoordWeather };
        if (parsed?.data && Date.now() - parsed.ts < COORD_WEATHER_TTL_MS) {
          weatherMemoryCache.set(key, parsed);
          return { ...parsed.data, isCached: true };
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  if (weatherCooldownUntil > Date.now()) {
    return mem ? { ...mem.data, isCached: true } : null;
  }

  const inflight = weatherInFlight.get(key);
  if (inflight) return inflight;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
    `&hourly=precipitation_probability&forecast_hours=2&timezone=Asia%2FKuala_Lumpur`;

  const promise = (async (): Promise<TrailCoordWeather | null> => {
    try {
      const resp = await fetch(url);
      if (resp.status === 429) {
        weatherCooldownUntil = Date.now() + 8 * 60 * 1000;
        return mem ? { ...mem.data, isCached: true } : null;
      }
      if (!resp.ok) {
        return mem ? { ...mem.data, isCached: true } : null;
      }
      const json = await resp.json();
      const cur = json?.current;
      if (!cur) return mem ? { ...mem.data, isCached: true } : null;

      const code = Number(cur.weather_code ?? 0);
      const label = WEATHER_CODE_LABELS[code] || { en: 'Variable', bm: 'Berubah-ubah' };
      const windSpeedKmh = Math.round(Number(cur.wind_speed_10m ?? 0));
      const windGustsKmh = Math.round(Number(cur.wind_gusts_10m ?? windSpeedKmh));
      const windDirectionDeg = Math.round(Number(cur.wind_direction_10m ?? 0));
      const precipitationMmH = Number(Number(cur.precipitation ?? 0).toFixed(1));
      const rainProbabilityPct = Math.round(
        Number(json?.hourly?.precipitation_probability?.[0] ?? 0)
      );

      const hasHighWindWarning = windSpeedKmh >= 28 || windGustsKmh >= 42;
      const hasHeavyRainWarning = precipitationMmH >= 4 || code === 65 || code === 82;
      const hasThunderstormWarning = code >= 95;

      const data: TrailCoordWeather = {
        lat,
        lng,
        tempC: Math.round(Number(cur.temperature_2m ?? 18)),
        feelsLikeC: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 18)),
        windSpeedKmh,
        windGustsKmh,
        windDirectionDeg,
        windCardinal: getCompassCardinal(windDirectionDeg),
        precipitationMmH,
        rainProbabilityPct,
        humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 80)),
        weatherCode: code,
        conditionEn: label.en,
        conditionBm: label.bm,
        hasHighWindWarning,
        hasHeavyRainWarning,
        hasThunderstormWarning,
        hasHazardWarning: hasHighWindWarning || hasHeavyRainWarning || hasThunderstormWarning,
        fetchedAt: new Date().toISOString(),
        isCached: false,
      };

      const envelope = { ts: Date.now(), data };
      weatherMemoryCache.set(key, envelope);
      try {
        localStorage.setItem(`${COORD_WEATHER_PREFIX}${key}`, JSON.stringify(envelope));
      } catch {
        // ignore quota error
      }
      return data;
    } catch {
      return mem ? { ...mem.data, isCached: true } : null;
    } finally {
      weatherInFlight.delete(key);
    }
  })();

  weatherInFlight.set(key, promise);
  return promise;
}

// =========================================================================
// Copy, WhatsApp Rescue Brief & CSV Export Helpers
// =========================================================================
export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function buildWhatsAppRescueBrief(
  session: TrailSafetySession,
  metrics: ComputedTrackMetrics,
  weather: TrailCoordWeather | null,
  incidents: TrailIncidentRecord[] = []
): string {
  const { lat, lng } = getSessionCoords(session);
  const health = getSignalHealthState(session);
  const bat = getSessionBattery(session);
  const mapsUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const trackUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/track/${encodeURIComponent(session.id)}`
      : `https://camgo.my/track/${encodeURIComponent(session.id)}`;

  const lines = [
    `*CAMGO TRAIL RESCUE / OPERATIONS BRIEF*`,
    `Status: ${health.labelEn} (${health.ageTextEn})`,
    `Hiker / Group Lead: ${session.hikerName} (Pax: ${session.groupSize || 1})`,
    `Trail: ${session.trailName}`,
    session.hikerPhone ? `Hiker Phone: ${session.hikerPhone}` : null,
    `Emergency Contact: ${session.emergencyContactName || 'N/A'} (${
      session.emergencyContactPhone || session.emergencyContact || 'N/A'
    })`,
    ``,
    `*LAST KNOWN GPS*`,
    `DD: ${formatDd(lat, lng)}`,
    `DMS: ${formatDms(lat, lng)}`,
    `Altitude: ${Math.round(session.currentAltitude || 1450)}m ASL`,
    `Accuracy: ${
      session.telemetry?.gpsAccuracy != null ? `±${Math.round(session.telemetry.gpsAccuracy)}m` : 'N/A'
    }`,
    `Battery: ${bat !== null ? `${bat}%` : 'N/A'}${
      session.survivalMode
        ? ` (SURVIVAL MODE${
            session.survivalModeAt
              ? ` since ${new Date(session.survivalModeAt).toLocaleTimeString('en-MY', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''
          })`
        : ''
    }`,
    session.emergencyStatus
      ? `AUTO ALERT: ${session.emergencyStatus}${
          session.emergencyTriggeredAt
            ? ` at ${new Date(session.emergencyTriggeredAt).toLocaleTimeString('en-MY', {
                hour: '2-digit',
                minute: '2-digit',
              })}`
            : ''
        }`
      : null,
    session.status === 'resting' && session.restReason
      ? `Status Detail: Resting — ${session.restReason}`
      : null,
    `Maps: ${mapsUrl}`,
    `Live Track: ${trackUrl}`,
    ``,
    `*HIKE METRICS*`,
    `Distance: ${metrics.totalDistanceKm.toFixed(2)} km | Elev Gain: +${metrics.elevationGainM}m`,
    `Moving Time: ${formatDurationCompact(metrics.movingTimeSec)} | Rest Time: ${formatDurationCompact(metrics.restTimeSec)}`,
    `Elapsed: ${formatDurationCompact(metrics.elapsedSec)} | Waypoints: ${session.breadcrumbs?.length || 0}`,
    metrics.avgSpeedKmh !== null ? `Avg Speed: ${metrics.avgSpeedKmh} km/h` : null,
    metrics.gapCount > 0 ? `Signal Gaps: ${metrics.gapCount} (max ${formatDurationCompact(metrics.largestGapSec)})` : null,
    weather
      ? `\n*WEATHER AT LOCATION*\n${weather.conditionEn} · ${weather.tempC}°C (feels ${weather.feelsLikeC}°C)\nWind: ${weather.windSpeedKmh} km/h ${weather.windCardinal} (gusts ${weather.windGustsKmh} km/h)\nRain: ${weather.rainProbabilityPct}% (${weather.precipitationMmH} mm/h)`
      : null,
    incidents.length > 0
      ? `\n*RECENT INCIDENTS (${incidents.length})*\n` +
        incidents
          .slice(0, 3)
          .map(
            (i) =>
              `- [${i.severity.toUpperCase()}] ${INCIDENT_CATEGORY_META[i.category]?.labelEn || i.category}: ${i.note} (${i.guideName})`
          )
          .join('\n')
      : null,
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildWhatsAppGroupLeadUrl(session: TrailSafetySession): string {
  const phone = normalizeMalaysianWhatsAppPhone(
    session.hikerPhone || session.emergencyContactPhone || session.emergencyContact || ''
  );
  const { lat, lng } = getSessionCoords(session);
  const msg = `Hi ${session.hikerName}, CamGo Trail Monitor check-in for ${session.trailName}. Your last recorded pin is ${formatDd(
    lat,
    lng,
    5
  )}. Please confirm your status when you have signal.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSessionCsv(
  session: TrailSafetySession,
  metrics: ComputedTrackMetrics,
  incidents: TrailIncidentRecord[] = []
): void {
  const header = [
    'session_id',
    'hiker_name',
    'trail_name',
    'status',
    'waypoint_index',
    'timestamp',
    'lat',
    'lng',
    'dms',
    'altitude_m',
    'accuracy_m',
    'segment_break',
    'note',
    'total_distance_km',
    'elevation_gain_m',
    'battery_pct',
  ];

  const rows: string[][] = [];
  const crumbs: TrailBreadcrumbPoint[] = Array.isArray(session.breadcrumbs) ? session.breadcrumbs : [];
  const bat = getSessionBattery(session) ?? '';

  if (crumbs.length === 0) {
    const { lat, lng } = getSessionCoords(session);
    rows.push([
      session.id,
      session.hikerName,
      session.trailName,
      session.status,
      '0',
      session.lastUpdatedAt || session.updatedAt || session.startedAt,
      lat.toFixed(6),
      lng.toFixed(6),
      formatDms(lat, lng),
      String(Math.round(session.currentAltitude || 1450)),
      String(session.telemetry?.gpsAccuracy ?? ''),
      'false',
      'Last Known Coordinate',
      String(metrics.totalDistanceKm),
      String(metrics.elevationGainM),
      String(bat),
    ]);
  } else {
    crumbs.forEach((pt, idx) => {
      rows.push([
        session.id,
        session.hikerName,
        session.trailName,
        session.status,
        String(idx + 1),
        pt.timestamp || '',
        Number.isFinite(pt.lat) ? pt.lat.toFixed(6) : '',
        Number.isFinite(pt.lng) ? pt.lng.toFixed(6) : '',
        formatDms(pt.lat, pt.lng),
        String(Math.round(pt.altitude || 0)),
        pt.accuracy != null ? String(Math.round(pt.accuracy)) : '',
        pt.segmentBreak ? 'true' : 'false',
        pt.note || '',
        String(metrics.totalDistanceKm),
        String(metrics.elevationGainM),
        String(bat),
      ]);
    });
  }

  if (incidents.length > 0) {
    rows.push([]);
    rows.push(['INCIDENT_ID', 'CATEGORY', 'SEVERITY', 'TIMESTAMP', 'GUIDE', 'NOTE', 'ACTION_TAKEN']);
    incidents.forEach((inc) => {
      rows.push([
        inc.id,
        inc.category,
        inc.severity,
        inc.createdAt,
        inc.guideName,
        inc.note,
        inc.actionTaken,
      ]);
    });
  }

  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const safeName = session.hikerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'hiker';
  downloadCsvFile(`camgo-trail-${safeName}-${session.id.slice(0, 8)}.csv`, csv);
}

export function exportOperationsCsv(sessions: TrailSafetySession[]): void {
  const header = [
    'session_id',
    'hiker_name',
    'group_size',
    'trail_name',
    'status',
    'signal_health',
    'last_updated_at',
    'expected_return_at',
    'lat',
    'lng',
    'dms',
    'altitude_m',
    'battery_pct',
    'distance_km',
    'elevation_gain_m',
    'waypoints_count',
    'emergency_contact',
  ];
  const rows = sessions.map((s) => {
    const metrics = computeTrackMetrics(s);
    const health = getSignalHealthState(s);
    const { lat, lng } = getSessionCoords(s);
    return [
      s.id,
      s.hikerName,
      String(s.groupSize || 1),
      s.trailName,
      s.status,
      health.labelEn,
      s.lastUpdatedAt || s.updatedAt || '',
      s.expectedReturnAt || '',
      lat.toFixed(6),
      lng.toFixed(6),
      formatDms(lat, lng),
      String(Math.round(s.currentAltitude || 1450)),
      String(getSessionBattery(s) ?? ''),
      String(metrics.totalDistanceKm),
      String(metrics.elevationGainM),
      String(s.breadcrumbs?.length || 0),
      `${s.emergencyContactName || ''} ${s.emergencyContactPhone || s.emergencyContact || ''}`.trim(),
    ];
  });
  const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadCsvFile(`camgo-trail-operations-${dateTag}.csv`, csv);
}
