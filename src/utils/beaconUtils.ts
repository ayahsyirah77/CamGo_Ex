/**
 * Utility functions for Find My Party / Group Beacon tracking
 * Haversine distance, forward bearing, nearest highland landmarks & staleness calculation
 */

export interface Landmark {
  name: string;
  lat: number;
  lon: number;
  area: string;
}

export const HIGHLAND_LANDMARKS: Landmark[] = [
  { name: 'Tapak Bazar MDCH Kea Farm (Pasar Malam)', lat: 4.5041, lon: 101.4069, area: 'Kea Farm' },
  { name: 'Kea Farm Vegetable & Fruit Market', lat: 4.5050, lon: 101.4080, area: 'Kea Farm' },
  { name: 'Boh Tea Sungai Palas Centre', lat: 4.5173, lon: 101.4072, area: 'Sungai Palas' },
  { name: 'Mossy Forest Boardwalk & Tower', lat: 4.5242, lon: 101.3824, area: 'Gunung Brinchang' },
  { name: 'Gunung Brinchang Peak & Trailhead', lat: 4.5180, lon: 101.3840, area: 'Gunung Brinchang' },
  { name: 'Flora Park Cameron Highlands', lat: 4.5085, lon: 101.4095, area: 'Kea Farm' },
  { name: 'The Sheep Sanctuary', lat: 4.5042, lon: 101.4075, area: 'Kea Farm' },
  { name: "Raju's Hill Strawberry Farm", lat: 4.5065, lon: 101.4090, area: 'Kea Farm' },
  { name: 'Cactus Valley & Flower Garden', lat: 4.4950, lon: 101.3910, area: 'Brinchang' },
  { name: 'Tanah Rata Heritage Town Square', lat: 4.4712, lon: 101.3800, area: 'Tanah Rata' },
  { name: 'MARDI Agro Technology Park', lat: 4.4730, lon: 101.3880, area: 'Tanah Rata' },
  { name: 'Trail 3 & 5 Trailhead (Berembun)', lat: 4.4750, lon: 101.3920, area: 'Tanah Rata' },
  { name: 'Robinson Falls / Trail 9 Entrance', lat: 4.4640, lon: 101.3870, area: 'Tanah Rata' },
  { name: 'Gunung Irau Mountain Trailhead', lat: 4.5280, lon: 101.3780, area: 'Batu Brinchang' },
  { name: 'Cameron Valley Bharat Tea House 1', lat: 4.4550, lon: 101.3680, area: 'Ringlet - Tanah Rata' },
  { name: 'Kampung Raja Main Junction', lat: 4.5680, lon: 101.4110, area: 'Kampung Raja' },
  { name: 'Tringkap Rose Valley & Market', lat: 4.5190, lon: 101.4280, area: 'Tringkap' },
  { name: 'Ringlet Town & Lake View', lat: 4.4150, lon: 101.3830, area: 'Ringlet' },
];

/**
 * Calculate Great Circle distance between two coordinates in meters using Haversine formula
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

/**
 * Format distance in meters to readable format (e.g., '140 m' or '1.8 km')
 */
export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Calculate initial compass bearing (azimuth) from point 1 to point 2 in degrees (0 - 360)
 */
export function calculateBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  const theta = Math.atan2(y, x);
  const bearing = ((theta * 180) / Math.PI + 360) % 360;

  return Math.round(bearing);
}

/**
 * Get cardinal direction string from bearing degrees (e.g. N, NE, E, SE, S, SW, W, NW)
 */
export function getCompassCardinal(bearing: number): string {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N'];
  const index = Math.round((bearing % 360) / 45);
  return directions[index];
}

/**
 * Find the nearest Cameron Highlands landmark for a given coordinate
 */
export function getNearestHighlandLandmark(lat: number, lon: number): string {
  let closest: Landmark | null = null;
  let minDistance = Infinity;

  for (const lm of HIGHLAND_LANDMARKS) {
    const dist = calculateHaversineDistance(lat, lon, lm.lat, lm.lon);
    if (dist < minDistance) {
      minDistance = dist;
      closest = lm;
    }
  }

  if (!closest) return 'Cameron Highlands';

  if (minDistance < 200) {
    return `At ${closest.name}`;
  } else if (minDistance < 1000) {
    return `~${Math.round(minDistance)}m from ${closest.name}`;
  } else {
    return `Near ${closest.name} (${(minDistance / 1000).toFixed(1)}km)`;
  }
}

/**
 * Check if a location timestamp is stale (e.g., > 3 minutes without update)
 */
export function isLocationStale(updatedAt: string, thresholdMs: number = 3 * 60 * 1000): boolean {
  const pingTime = new Date(updatedAt).getTime();
  if (isNaN(pingTime)) return true;
  return Date.now() - pingTime > thresholdMs;
}

/**
 * Check if a location is active (e.g., <= 30 seconds update)
 */
export function isLocationActive(updatedAt: string): boolean {
  const pingTime = new Date(updatedAt).getTime();
  if (isNaN(pingTime)) return false;
  return Date.now() - pingTime <= 30 * 1000;
}

/**
 * Format relative time (e.g., "Just now", "2 mins ago", "15 mins ago")
 */
export function formatTimeAgo(updatedAt: string): string {
  const pingTime = new Date(updatedAt).getTime();
  if (isNaN(pingTime)) return 'Unknown';
  const diffSec = Math.floor((Date.now() - pingTime) / 1000);

  if (diffSec < 20) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.floor(diffHours / 24)}d ago`;
}

/**
 * Generate a clean Cameron Highlands Group Beacon Code (e.g., CAMGO-TRIP-882)
 */
export function generateBeaconCode(): string {
  const randomNum = Math.floor(100 + Math.random() * 900);
  return `CAMGO-TRIP-${randomNum}`;
}

export type MemberHealthTone = 'fresh' | 'stale' | 'offline';

/**
 * Computes color-coded last-seen metadata for party members:
 * - green ('fresh'): < 2 minutes
 * - amber ('stale'): 2–15 minutes
 * - slate ('offline'): > 15 minutes
 */
export function getMemberHealthStatus(
  updatedAt: string,
  isBm: boolean = false
): { label: string; tone: MemberHealthTone; diffMinutes: number } {
  const pingTime = new Date(updatedAt).getTime();
  if (isNaN(pingTime)) {
    return { label: isBm ? 'Tidak diketahui' : 'Unknown', tone: 'offline', diffMinutes: 9999 };
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - pingTime) / 1000));
  const diffMin = Math.floor(diffSec / 60);

  if (diffSec < 60) {
    return { label: isBm ? 'Baru sahaja' : 'Just now', tone: 'fresh', diffMinutes: 0 };
  }
  if (diffMin < 2) {
    return { label: isBm ? '1m lalu' : '1m ago', tone: 'fresh', diffMinutes: diffMin };
  }
  if (diffMin <= 15) {
    return { label: isBm ? `${diffMin}m lalu` : `${diffMin}m ago`, tone: 'stale', diffMinutes: diffMin };
  }
  if (diffMin < 60) {
    return {
      label: isBm ? `Luar talian ${diffMin}m` : `Offline ${diffMin}m`,
      tone: 'offline',
      diffMinutes: diffMin,
    };
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return {
      label: isBm ? `Luar talian ${diffHours}j` : `Offline ${diffHours}h`,
      tone: 'offline',
      diffMinutes: diffMin,
    };
  }
  const diffDays = Math.floor(diffHours / 24);
  return {
    label: isBm ? `Luar talian ${diffDays}h` : `Offline ${diffDays}d`,
    tone: 'offline',
    diffMinutes: diffMin,
  };
}

/**
 * Format Meetup Pin countdown string (e.g., "Meet at 4:30 PM · 28m left")
 */
export function formatMeetupCountdown(
  targetTime: string | undefined,
  isBm: boolean = false
): { timeLabel: string; countdownLabel: string; isPast: boolean } {
  if (!targetTime) {
    return {
      timeLabel: isBm ? 'Tiada masa ditetapkan' : 'Anytime',
      countdownLabel: '',
      isPast: false,
    };
  }

  let targetDate: Date | null = null;
  if (/^\d{1,2}:\d{2}$/.test(targetTime.trim())) {
    const [hh, mm] = targetTime.trim().split(':').map(Number);
    const now = new Date();
    targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
  } else {
    const parsed = new Date(targetTime);
    if (!isNaN(parsed.getTime())) targetDate = parsed;
  }

  if (!targetDate) {
    return { timeLabel: targetTime, countdownLabel: '', isPast: false };
  }

  const timeLabel = targetDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const diffMin = Math.round((targetDate.getTime() - Date.now()) / 60000);

  if (diffMin === 0) {
    return { timeLabel, countdownLabel: isBm ? 'Sekarang!' : 'Now!', isPast: false };
  }
  if (diffMin > 0) {
    if (diffMin >= 60) {
      const h = Math.floor(diffMin / 60);
      const m = diffMin % 60;
      return {
        timeLabel,
        countdownLabel: isBm ? `${h}j ${m}m lagi` : `${h}h ${m}m left`,
        isPast: false,
      };
    }
    return {
      timeLabel,
      countdownLabel: isBm ? `${diffMin}m lagi` : `${diffMin}m left`,
      isPast: false,
    };
  }

  const pastMin = Math.abs(diffMin);
  if (pastMin >= 60) {
    const h = Math.floor(pastMin / 60);
    return {
      timeLabel,
      countdownLabel: isBm ? `Lepas ${h}j` : `${h}h past`,
      isPast: true,
    };
  }
  return {
    timeLabel,
    countdownLabel: isBm ? `Lepas ${pastMin}m` : `${pastMin}m past`,
    isPast: true,
  };
}

/**
 * Styling & localized label lookup for one-tap party status pings
 */
export function getStatusPingMeta(
  type: 'ok' | 'heading_meetup' | 'delayed' | 'need_help' | 'low_battery',
  isBm: boolean = false
): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotColor: string;
  hex: string;
} {
  switch (type) {
    case 'ok':
      return {
        label: isBm ? 'Saya OK' : "I'm OK",
        shortLabel: isBm ? 'OK' : 'OK',
        badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
        dotColor: 'bg-emerald-400',
        hex: '#10b981',
      };
    case 'heading_meetup':
      return {
        label: isBm ? 'Ke Titik Temu' : 'Heading to Meetup',
        shortLabel: isBm ? 'Ke Temu' : 'En Route',
        badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
        dotColor: 'bg-sky-400',
        hex: '#0ea5e9',
      };
    case 'delayed':
      return {
        label: isBm ? 'Lewat / Tunggu' : 'Delayed / Wait',
        shortLabel: isBm ? 'Lewat' : 'Delayed',
        badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
        dotColor: 'bg-amber-400',
        hex: '#f59e0b',
      };
    case 'low_battery':
      return {
        label: isBm ? 'Bateri Rendah 5% — Lokasi Terakhir' : 'Low Battery 5% — Last Known Location',
        shortLabel: isBm ? 'Bateri ≤5%' : 'Low Batt',
        badgeClass: 'bg-orange-500/25 text-orange-200 border-orange-400/60',
        dotColor: 'bg-orange-400',
        hex: '#f97316',
      };
    case 'need_help':
    default:
      return {
        label: isBm ? 'Perlu Bantuan' : 'Need Help',
        shortLabel: isBm ? 'SOS' : 'SOS',
        badgeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/60 animate-pulse',
        dotColor: 'bg-rose-500',
        hex: '#f43f5e',
      };
  }
}

/**
 * Checks whether a status ping was emitted within `windowMs` so map pins can play a subtle pulse highlight
 */
export function isRecentStatusPing(timestamp?: string, windowMs: number = 14000): boolean {
  if (!timestamp) return false;
  const ts = new Date(timestamp).getTime();
  if (isNaN(ts)) return false;
  return Date.now() - ts <= windowMs;
}

/**
 * Builds a cross-platform `sms:` deep link pre-filled with SOS metadata.
 * Works on iOS Safari (`&body=`) and Android/desktop (`?body=`).
 */
export function buildPartyOfflineSmsUrl(params: {
  recipientPhone: string;
  userName: string;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  batteryLevel?: number | null;
  sessionCode?: string | null;
  timestampIso?: string;
}): string {
  const cleanPhone = (params.recipientPhone || '').replace(/[^\d+]/g, '');
  const ts = params.timestampIso ? new Date(params.timestampIso) : new Date();
  const timeStr = isNaN(ts.getTime()) ? new Date().toLocaleString() : ts.toLocaleString();
  const hasCoords =
    typeof params.lat === 'number' &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng);

  const lines = [
    '🚨 CAMGO EMERGENCY SOS 🚨',
    `Name: ${params.userName || 'CamGo User'}`,
    params.sessionCode ? `Party Code: ${params.sessionCode}` : null,
    hasCoords
      ? `GPS: ${params.lat!.toFixed(6)}, ${params.lng!.toFixed(6)}${
          params.accuracy ? ` (±${Math.round(params.accuracy)}m)` : ''
        }`
      : 'GPS: Unavailable (please call me)',
    hasCoords ? `Map: https://maps.google.com/?q=${params.lat!.toFixed(6)},${params.lng!.toFixed(6)}` : null,
    params.batteryLevel != null ? `Battery: ${Math.round(params.batteryLevel)}%` : null,
    `Time: ${timeStr}`,
  ].filter(Boolean);

  const message = lines.join('\n');
  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
  const separator = isIos ? '&' : '?';
  return `sms:${cleanPhone}${separator}body=${encodeURIComponent(message)}`;
}

