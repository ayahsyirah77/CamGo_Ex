/**
 * Pure client-side SAR Handoff Card, GPX, KML & Forestry Manifest (CSV) exporters.
 * Zero backend / serverless dependency.
 */

import { TrailSafetySession } from '../services/trailSafetyService';
import {
  bearingToCompass,
  toDdString,
  toDmsString,
} from './geoFormat';

export interface RidgeWeatherSummaryLike {
  locationName?: string;
  elevationM?: number;
  tempC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  windCardinal: string;
  humidityPct: number;
  visibilityKm?: number;
  pressureHpa?: number;
  rainProbabilityPct: number;
  conditionEn: string;
  advisoryLevel?: 'SAFE' | 'CAUTION' | 'DANGER';
  advisoryTextEn?: string;
}

export interface SarExtendedSession extends TrailSafetySession {
  age?: number | string | null;
  medicalConditions?: string | null;
  allergies?: string | null;
  permitStatus?: string | null;
  permitNumber?: string | null;
  icNumber?: string | null;
  icMasked?: string | null;
  vehiclePlate?: string | null;
  heading?: number | null;
  entryTime?: string | null;
  exitTime?: string | null;
}

function escapeXml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function slugifyFilename(input: string): string {
  return (input || 'trail-session')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/**
 * Triggers a pure client-side Blob download without opening a popup window.
 */
export function triggerBlobDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Masks IC / Passport values so only the last 4 digits/chars are visible.
 */
export function maskIcLast4(raw?: string | null): string {
  if (!raw) return 'Not Provided';
  const cleaned = String(raw).trim();
  if (!cleaned) return 'Not Provided';
  if (cleaned.startsWith('****') && cleaned.length >= 4) return cleaned;
  if (cleaned.length <= 4) return `****${cleaned}`;
  return `****-${cleaned.slice(-4)}`;
}

/**
 * Formats a compact plain-text / WhatsApp SAR Handoff dispatch card with
 * DD, DMS, Google Maps link, hiker vitals, telemetry & ridge weather advisory.
 */
export function buildSarHandoffText(
  session: SarExtendedSession,
  opts: {
    lat: number;
    lng: number;
    altitudeM?: number | null;
    accuracyM?: number | null;
    headingDeg?: number | null;
    batteryPct?: number | null;
    movementState?: string;
    lastPingText?: string;
    weather?: RidgeWeatherSummaryLike | null;
  }
): string {
  const dd = toDdString(opts.lat, opts.lng, 6);
  const dms = toDmsString(opts.lat, opts.lng);
  const mapsLink = `https://www.google.com/maps?q=${opts.lat.toFixed(6)},${opts.lng.toFixed(6)}`;
  const alt =
    typeof opts.altitudeM === 'number' && Number.isFinite(opts.altitudeM)
      ? `${Math.round(opts.altitudeM)} m ASL`
      : 'N/A';
  const acc =
    typeof opts.accuracyM === 'number' && Number.isFinite(opts.accuracyM)
      ? `±${Math.round(opts.accuracyM)} m`
      : 'N/A';
  const heading =
    typeof opts.headingDeg === 'number' && Number.isFinite(opts.headingDeg)
      ? `${Math.round(opts.headingDeg)}° ${bearingToCompass(opts.headingDeg)}`
      : 'N/A';
  const bat =
    typeof opts.batteryPct === 'number' && Number.isFinite(opts.batteryPct)
      ? `${Math.round(opts.batteryPct)}%${session.survivalMode ? ' (Survival Mode)' : ''}`
      : session.survivalMode
      ? 'Survival Mode'
      : 'N/A';

  const emergencyPhone =
    session.emergencyContactPhone || session.emergencyContact || 'N/A';
  const medicalLine = [
    session.medicalConditions ? `Conditions: ${session.medicalConditions}` : null,
    session.allergies ? `Allergies: ${session.allergies}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const lines: string[] = [
    `*CAMGO SAR HANDOFF CARD — EMERGENCY DISPATCH*`,
    `Generated: ${new Date().toLocaleString('en-MY')}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `*Hiker / Group Lead:* ${session.hikerName}`,
    `*Group Size:* ${session.groupSize || 1} pax`,
    `*Age:* ${session.age ?? 'Not specified'}`,
    `*Hiker Phone:* ${session.hikerPhone || 'N/A'}`,
    `*Medical / Allergies:* ${medicalLine || 'None reported'}`,
    `*Emergency Contact:* ${session.emergencyContactName || 'N/A'} (${emergencyPhone})`,
    `*Trail:* ${session.trailName}`,
    `*Session ID:* ${session.id}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `*LAST KNOWN COORDINATES*`,
    `• DD: ${dd}`,
    `• DMS: ${dms}`,
    `• Google Maps: ${mapsLink}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `*LIVE TELEMETRY*`,
    `• Altitude: ${alt} | GPS Accuracy: ${acc}`,
    `• Heading: ${heading} | State: ${opts.movementState || session.status.toUpperCase()}`,
    `• Battery: ${bat}`,
    `• Last Ping: ${opts.lastPingText || session.lastHeartbeatAt || session.updatedAt || 'N/A'}`,
    `• Breadcrumbs Recorded: ${session.breadcrumbs?.length || 0} pts`,
  ];

  if (opts.weather) {
    lines.push(
      `━━━━━━━━━━━━━━━━━━━━`,
      `*RIDGE WEATHER (${opts.weather.locationName || session.trailName}${
        opts.weather.elevationM ? ` · ${opts.weather.elevationM}m` : ''
      })*`,
      `• Advisory: ${opts.weather.advisoryLevel || 'CAUTION'}${
        opts.weather.advisoryTextEn ? ` — ${opts.weather.advisoryTextEn}` : ''
      }`,
      `• Temp: ${opts.weather.tempC}°C (Feels ${opts.weather.feelsLikeC}°C) · ${opts.weather.conditionEn}`,
      `• Wind: ${opts.weather.windSpeedKmh} km/h ${opts.weather.windCardinal} (Gusts ${opts.weather.windGustsKmh} km/h)`,
      `• Humidity: ${opts.weather.humidityPct}% | Rain Prob: ${opts.weather.rainProbabilityPct}%${
        typeof opts.weather.visibilityKm === 'number'
          ? ` | Vis: ${opts.weather.visibilityKm.toFixed(1)} km`
          : ''
      }`
    );
  }

  lines.push(
    `━━━━━━━━━━━━━━━━━━━━`,
    `Emergency MY: 999 (MERS) · Bomba Cameron Highlands: 05-491 1444 · APM: 05-491 4999`
  );

  return lines.join('\n');
}

/**
 * Builds a wa.me URL for sharing the SAR handoff card via WhatsApp.
 * If phone is omitted, opens WhatsApp share picker cleanly.
 */
export function buildSarWhatsAppUrl(text: string, phone?: string | null): string {
  const encoded = encodeURIComponent(text);
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.length >= 9) {
    const normalized = digits.startsWith('60')
      ? digits
      : digits.startsWith('0')
      ? `60${digits.slice(1)}`
      : `60${digits}`;
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

/**
 * Exports session breadcrumbs[] as a standard GPX 1.1 file for handheld GPS units,
 * Garmin, Gaia GPS, and SAR mapping tools.
 */
export function exportBreadcrumbsGpx(session: TrailSafetySession): boolean {
  const points = (session.breadcrumbs || []).filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
  const fallbackPoint =
    points.length === 0 &&
    Number.isFinite(session.lastKnownLat) &&
    Number.isFinite(session.lastKnownLng)
      ? [
          {
            lat: session.lastKnownLat,
            lng: session.lastKnownLng,
            altitude: session.currentAltitude ?? 1450,
            timestamp: session.lastHeartbeatAt || session.updatedAt || new Date().toISOString(),
          },
        ]
      : points;

  if (fallbackPoint.length === 0) return false;

  const last = fallbackPoint[fallbackPoint.length - 1];
  const trkpts = fallbackPoint
    .map((pt) => {
      const ele = Number.isFinite(pt.altitude) ? `<ele>${pt.altitude.toFixed(1)}</ele>` : '';
      const time = pt.timestamp ? `<time>${escapeXml(pt.timestamp)}</time>` : '';
      return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}">${ele}${time}</trkpt>`;
    })
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="CamGo Highland Trail Monitor" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(`${session.hikerName} — ${session.trailName}`)}</name>
    <desc>${escapeXml(`CamGo SAR Track Export | Session ${session.id} | Pax ${session.groupSize || 1}`)}</desc>
    <time>${escapeXml(new Date().toISOString())}</time>
  </metadata>
  <wpt lat="${last.lat.toFixed(6)}" lon="${last.lng.toFixed(6)}">
    <ele>${Number(last.altitude ?? 1450).toFixed(1)}</ele>
    <name>${escapeXml(`Last Known — ${session.hikerName}`)}</name>
    <desc>${escapeXml(`DMS: ${toDmsString(last.lat, last.lng)} | Status: ${session.status}`)}</desc>
  </wpt>
  <trk>
    <name>${escapeXml(session.trailName)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(
    gpx,
    `camgo-sar-${slugifyFilename(session.hikerName)}-${dateTag}.gpx`,
    'application/gpx+xml;charset=utf-8'
  );
  return true;
}

/**
 * Exports session breadcrumbs[] as a KML 2.2 file for Google Earth / SAR viewers.
 */
export function exportBreadcrumbsKml(session: TrailSafetySession): boolean {
  const points = (session.breadcrumbs || []).filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
  const fallbackPoint =
    points.length === 0 &&
    Number.isFinite(session.lastKnownLat) &&
    Number.isFinite(session.lastKnownLng)
      ? [
          {
            lat: session.lastKnownLat,
            lng: session.lastKnownLng,
            altitude: session.currentAltitude ?? 1450,
            timestamp: session.lastHeartbeatAt || session.updatedAt || new Date().toISOString(),
          },
        ]
      : points;

  if (fallbackPoint.length === 0) return false;

  const coordList = fallbackPoint
    .map(
      (pt) =>
        `${pt.lng.toFixed(6)},${pt.lat.toFixed(6)},${Number(pt.altitude ?? 1450).toFixed(1)}`
    )
    .join('\n          ');
  const start = fallbackPoint[0];
  const last = fallbackPoint[fallbackPoint.length - 1];

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(`${session.hikerName} — ${session.trailName}`)}</name>
    <description>${escapeXml(`CamGo SAR Track | Session ID: ${session.id} | Group Size: ${session.groupSize || 1}`)}</description>
    <Style id="camgoTrackStyle">
      <LineStyle>
        <color>ff81b910</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Placemark>
      <name>${escapeXml(`Start — ${session.trailName}`)}</name>
      <Point>
        <coordinates>${start.lng.toFixed(6)},${start.lat.toFixed(6)},${Number(start.altitude ?? 1450).toFixed(1)}</coordinates>
      </Point>
    </Placemark>
    <Placemark>
      <name>${escapeXml(`Last Known — ${session.hikerName} (${session.status.toUpperCase()})`)}</name>
      <description>${escapeXml(`DMS: ${toDmsString(last.lat, last.lng)} | Contact: ${session.emergencyContactName || 'N/A'} (${session.emergencyContactPhone || session.emergencyContact || 'N/A'})`)}</description>
      <Point>
        <coordinates>${last.lng.toFixed(6)},${last.lat.toFixed(6)},${Number(last.altitude ?? 1450).toFixed(1)}</coordinates>
      </Point>
    </Placemark>
    <Placemark>
      <name>${escapeXml(`${session.hikerName} Breadcrumb Track`)}</name>
      <styleUrl>#camgoTrackStyle</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <altitudeMode>clampToGround</altitudeMode>
        <coordinates>
          ${coordList}
        </coordinates>
      </LineString>
    </Placemark>
  </Document>
</kml>`;

  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(
    kml,
    `camgo-sar-${slugifyFilename(session.hikerName)}-${dateTag}.kml`,
    'application/vnd.google-earth.kml+xml;charset=utf-8'
  );
  return true;
}

/**
 * Exports active hiker groups as a Forestry Department (Jabatan Perhutanan / HSK)
 * compatible CSV manifest with masked IC/Passport (last 4 only), permit status,
 * entry/exit timestamps, emergency contact, and vehicle plate.
 */
export function exportForestryManifestCsv(sessions: SarExtendedSession[]): void {
  const headers = [
    'Session ID',
    'Group Lead Name',
    'Pax',
    'Trail Name',
    'Status',
    'Trailhead Entry Time',
    'Expected Exit Time',
    'Actual Exit Time',
    'Permit Status',
    'IC / Passport (Masked)',
    'Hiker Phone',
    'Emergency Contact Name',
    'Emergency Contact Phone',
    'Vehicle Plate',
    'Last Known Lat',
    'Last Known Lng',
    'Last Known DMS',
    'Altitude (m)',
  ];

  const rows = sessions.map((s) => {
    const ext = s as SarExtendedSession;
    const lat = Number.isFinite(s.lastKnownLat) ? s.lastKnownLat : 0;
    const lng = Number.isFinite(s.lastKnownLng) ? s.lastKnownLng : 0;
    const permitLabel = ext.permitStatus
      ? ext.permitNumber
        ? `${ext.permitStatus} (${ext.permitNumber})`
        : ext.permitStatus
      : /irau|siku|mossy/i.test(s.trailName || '')
      ? 'HSK Required — Verify'
      : 'Standard Check-In';

    return [
      s.id,
      s.hikerName,
      s.groupSize || 1,
      s.trailName,
      s.status.toUpperCase(),
      ext.entryTime || s.startedAt || '',
      s.expectedReturnAt || '',
      ext.exitTime || s.checkedOutAt || (s.status === 'completed' ? s.updatedAt : 'ACTIVE'),
      permitLabel,
      ext.icMasked ? maskIcLast4(ext.icMasked) : maskIcLast4(ext.icNumber),
      s.hikerPhone || 'N/A',
      s.emergencyContactName || 'N/A',
      s.emergencyContactPhone || s.emergencyContact || 'N/A',
      ext.vehiclePlate || 'Not Recorded',
      lat ? lat.toFixed(6) : '',
      lng ? lng.toFixed(6) : '',
      lat && lng ? toDmsString(lat, lng) : '',
      Math.round(s.currentAltitude || 1450),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(
    `\uFEFF${csv}`,
    `camgo-forestry-manifest-${dateTag}.csv`,
    'text/csv;charset=utf-8'
  );
}
