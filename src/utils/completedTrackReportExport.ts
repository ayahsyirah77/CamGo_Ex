/**
 * Completed Tracks Report Export Utilities (PDF via jsPDF, CSV summary, CSV raw pings)
 * Uses dynamic `import('jspdf')` so the main bundle stays lean and exports work offline.
 * Standard jsPDF Helvetica supports WinAnsi/Latin-1 only; all text is sanitized.
 */

import { TrailSafetySession } from '../services/trailSafetyService';
import type {
  OfflineGapWindow,
  TrailMotionEventRecord,
  TrailPingRecord,
} from '../services/trailTrackingStore';
import { triggerBlobDownload } from './sarExport';
import type { AcknowledgmentInfo, DispatchNote } from '../types/trailSafety';

function toAscii(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function csvEscape(raw: unknown): string {
  const str = String(raw ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateTimeMy(iso?: unknown): string {
  if (!iso) return 'N/A';
  let d: Date | null = null;
  if (typeof iso === 'string' || typeof iso === 'number') d = new Date(iso);
  else if (typeof iso === 'object') {
    const ts = iso as { toDate?: () => Date; seconds?: number };
    if (typeof ts.toDate === 'function') d = ts.toDate();
    else if (typeof ts.seconds === 'number') d = new Date(ts.seconds * 1000);
  }
  if (!d || Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleString('en-MY', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export async function exportSingleTrackReportPdf(params: {
  session: TrailSafetySession;
  pings: TrailPingRecord[];
  motionEvents: TrailMotionEventRecord[];
  offlineWindows: OfflineGapWindow[];
  dispatchNotes?: DispatchNote[];
  lastCheckInAck?: AcknowledgmentInfo | null;
}): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const { session, pings, motionEvents, offlineWindows, dispatchNotes = [], lastCheckInAck = null } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  let y = 46;

  doc.setFillColor(6, 20, 17);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(52, 211, 153);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('CAMGO HIGHLAND TRAILS  |  COMPLETED TRACK REPORT', margin, 28);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(toAscii(session.trailName || 'Cameron Highlands Trail'), margin, 50);
  doc.setFontSize(9);
  doc.setTextColor(209, 250, 229);
  doc.text(`Session ID: ${toAscii(session.id)}   |   Status: COMPLETED`, margin, 66);

  y = 100;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Session Summary & Hiker Profile', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const distKm = ((session.totalDistanceMeters || 0) / 1000).toFixed(2);
  const lines = [
    `Hiker: ${toAscii(session.hikerName)} (Group ${session.groupSize || 1})   Phone: ${toAscii(session.hikerPhone || 'N/A')}`,
    `Emergency Contact: ${toAscii(session.emergencyContactName || 'N/A')} (${toAscii(session.emergencyContactPhone || session.emergencyContact || 'N/A')})`,
    `Started: ${toAscii(formatDateTimeMy(session.startedAt))}   Checked Out: ${toAscii(formatDateTimeMy(session.checkedOutAt || session.completedAt || session.updatedAt))}`,
    `Destination Arrival: ${session.arrivalRecord ? toAscii(formatDateTimeMy(session.arrivalRecord.arrivedAt)) : 'Not logged'}`,
    `Distance: ${distKm} km   Elevation Gain: +${Math.round(session.elevationGainM || 0)} m   Duration: ${formatDuration(session.elapsedRecordingSec)}`,
    `Total Pings: ${pings.length}   Incidents: ${motionEvents.length}   Offline Gaps: ${offlineWindows.length}   Battery: ${session.telemetry?.batteryPercent ?? 'N/A'}%`,
    `Last Check-In Ack: ${
      lastCheckInAck?.acknowledgedAt
        ? `${toAscii(lastCheckInAck.acknowledgedByName || lastCheckInAck.acknowledgedBy || 'SAR')} at ${toAscii(formatDateTimeMy(lastCheckInAck.acknowledgedAt))}${
            typeof lastCheckInAck.responseTimeSeconds === 'number'
              ? ` (${Math.round(lastCheckInAck.responseTimeSeconds)}s)`
              : ''
          }`
        : 'Not logged'
    }`,
  ];
  for (const line of lines) {
    doc.text(line, margin, y);
    y += 14;
  }

  // Key Beacons
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Key Coordinates & Beacons', margin, y);
  y += 15;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const firstPt = pings[0] || session.breadcrumbs?.[0];
  const lastPt = pings[pings.length - 1] || session.breadcrumbs?.[session.breadcrumbs.length - 1];
  if (firstPt) {
    doc.text(`Start Point: ${firstPt.lat.toFixed(6)}, ${firstPt.lng.toFixed(6)}`, margin, y);
    y += 13;
  }
  if (session.arrivalRecord) {
    doc.text(
      `Arrival Beacon: ${session.arrivalRecord.lat.toFixed(6)}, ${session.arrivalRecord.lng.toFixed(6)} (${toAscii(formatDateTimeMy(session.arrivalRecord.arrivedAt))})`,
      margin,
      y
    );
    y += 13;
  }
  if (session.checkoutBeacon) {
    doc.text(
      `Checkout Beacon: ${session.checkoutBeacon.lat.toFixed(6)}, ${session.checkoutBeacon.lng.toFixed(6)} (+/-${Math.round(session.checkoutBeacon.accuracy || 0)}m)`,
      margin,
      y
    );
    y += 13;
  } else if (lastPt) {
    doc.text(`Last Known GPS: ${lastPt.lat.toFixed(6)}, ${lastPt.lng.toFixed(6)}`, margin, y);
    y += 13;
  }

  // Incidents & Offline Windows
  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Incidents & Motion Events (${motionEvents.length})`, margin, y);
  y += 15;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (motionEvents.length === 0) {
    doc.text('No motion alerts, slips, drops, or inactivity pre-alerts recorded.', margin, y);
    y += 13;
  } else {
    for (const ev of motionEvents.slice(0, 18)) {
      if (y > 760) {
        doc.addPage();
        y = 46;
      }
      const evAck = ev as TrailMotionEventRecord & {
        acknowledgedByName?: string | null;
        acknowledgedAt?: unknown;
        responseTimeSeconds?: number | null;
      };
      const ackLabel = ev.acked
        ? `Yes${evAck.acknowledgedByName ? ` by ${toAscii(evAck.acknowledgedByName)}` : ''}${
            evAck.acknowledgedAt ? ` (${toAscii(formatDateTimeMy(evAck.acknowledgedAt))})` : ''
          }${typeof evAck.responseTimeSeconds === 'number' ? ` +${Math.round(evAck.responseTimeSeconds)}s` : ''}`
        : 'No';
      const txt = `[${toAscii(ev.type.toUpperCase())}] ${toAscii(formatDateTimeMy(ev.timestamp))} | Mag: ${ev.magnitude} | Ack: ${ackLabel} | ${toAscii(ev.note || '')}`;
      doc.text(txt.slice(0, 118), margin, y);
      y += 12;
    }
  }

  // SAR Team Dispatch Notes
  y += 10;
  if (y > 740) {
    doc.addPage();
    y = 46;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`SAR Team Dispatch Notes (${dispatchNotes.length})`, margin, y);
  y += 15;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (dispatchNotes.length === 0) {
    doc.text('No SAR dispatch notes logged for this track.', margin, y);
    y += 13;
  } else {
    for (const note of dispatchNotes.slice(0, 24)) {
      if (y > 760) {
        doc.addPage();
        y = 46;
      }
      const line = `[${toAscii(note.priority.toUpperCase())}] ${toAscii(formatDateTimeMy(note.createdAt))} | ${toAscii(
        note.authorName || 'SAR'
      )}: ${toAscii(note.message || '')}`;
      const wrapped = doc.splitTextToSize(line, 515) as string[];
      for (const wl of wrapped) {
        if (y > 770) {
          doc.addPage();
          y = 46;
        }
        doc.text(wl, margin, y);
        y += 11;
      }
    }
  }

  if (offlineWindows.length > 0) {
    y += 10;
    if (y > 740) {
      doc.addPage();
      y = 46;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Offline / Signal Gap Windows (${offlineWindows.length})`, margin, y);
    y += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const g of offlineWindows.slice(0, 12)) {
      doc.text(
        `${toAscii(formatDateTimeMy(g.startedAt))} -> ${toAscii(formatDateTimeMy(g.endedAt))} (${Math.round(g.durationSec / 60)}m gap)`,
        margin,
        y
      );
      y += 12;
    }
  }

  // First 20 GPS Pings preview
  y += 10;
  if (y > 710) {
    doc.addPage();
    y = 46;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`GPS Ping Log Preview (${Math.min(20, pings.length)} of ${pings.length})`, margin, y);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  for (const p of pings.slice(0, 20)) {
    if (y > 790) break;
    doc.text(
      `${toAscii(formatDateTimeMy(p.recordedAt))} | ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} | acc:+/-${p.accuracy ?? '-'}m | alt:${p.altitude ?? '-'}m | src:${p.source}`,
      margin,
      y
    );
    y += 10;
  }

  const slug = toAscii(session.hikerName || 'hiker').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'track';
  doc.save(`camgo-track-report-${slug}-${session.id.slice(0, 8)}.pdf`);
}

export async function exportMultiTrackSummaryPdf(
  sessions: {
    session: TrailSafetySession;
    pingCount: number;
    incidentCount: number;
    gapCount: number;
  }[],
  dateRangeLabel: string
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const margin = 36;

  doc.setFillColor(6, 20, 17);
  doc.rect(0, 0, 842, 62, 'F');
  doc.setTextColor(52, 211, 153);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('CAMGO HIGHLAND TRAILS  |  COMPLETED TRACKS SUMMARY REPORT', margin, 25);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text(`Range: ${toAscii(dateRangeLabel)}  (${sessions.length} completed tracks)`, margin, 46);

  let y = 88;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Trail', margin, y);
  doc.text('Hiker', margin + 215, y);
  doc.text('Checkout', margin + 355, y);
  doc.text('Distance', margin + 490, y);
  doc.text('Duration', margin + 555, y);
  doc.text('Pings', margin + 625, y);
  doc.text('Incidents', margin + 675, y);
  doc.text('Gaps', margin + 735, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (const row of sessions) {
    if (y > 555) {
      doc.addPage();
      y = 46;
    }
    const s = row.session;
    doc.text(toAscii(s.trailName || 'Trail').slice(0, 38), margin, y);
    doc.text(toAscii(s.hikerName || 'Hiker').slice(0, 24), margin + 215, y);
    doc.text(toAscii(formatDateTimeMy(s.checkedOutAt || s.completedAt || s.updatedAt)), margin + 355, y);
    doc.text(`${((s.totalDistanceMeters || 0) / 1000).toFixed(2)} km`, margin + 490, y);
    doc.text(formatDuration(s.elapsedRecordingSec), margin + 555, y);
    doc.text(String(row.pingCount), margin + 625, y);
    doc.text(String(row.incidentCount), margin + 675, y);
    doc.text(String(row.gapCount), margin + 735, y);
    y += 13;
  }

  doc.save(`camgo-completed-tracks-summary-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportFilteredTracksSummaryCsv(
  rows: {
    session: TrailSafetySession;
    pingCount: number;
    incidentCount: number;
    gapCount: number;
  }[]
): void {
  const header = [
    'sessionId',
    'trailName',
    'hikerName',
    'groupSize',
    'emergencyContact',
    'startedAt',
    'checkedOutAt',
    'durationSec',
    'distanceKm',
    'elevationGainM',
    'pingCount',
    'incidentCount',
    'offlineGapCount',
    'status',
  ];
  const lines = [header.join(',')];
  for (const r of rows) {
    const s = r.session;
    lines.push(
      [
        s.id,
        s.trailName,
        s.hikerName,
        s.groupSize || 1,
        s.emergencyContactPhone || s.emergencyContact || '',
        s.startedAt || '',
        s.checkedOutAt || (typeof s.completedAt === 'string' ? s.completedAt : '') || s.updatedAt || '',
        s.elapsedRecordingSec || 0,
        ((s.totalDistanceMeters || 0) / 1000).toFixed(2),
        Math.round(s.elevationGainM || 0),
        r.pingCount,
        r.incidentCount,
        r.gapCount,
        s.status,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  triggerBlobDownload(
    lines.join('\n'),
    `camgo-completed-tracks-${new Date().toISOString().slice(0, 10)}.csv`,
    'text/csv;charset=utf-8'
  );
}

export function exportRawPingsCsv(session: TrailSafetySession, pings: TrailPingRecord[]): void {
  const header = ['recordedAt', 'lat', 'lng', 'accuracyM', 'altitudeM', 'speedMps', 'headingDeg', 'source'];
  const lines = [header.join(',')];
  for (const p of pings) {
    lines.push(
      [
        p.recordedAt,
        p.lat.toFixed(6),
        p.lng.toFixed(6),
        p.accuracy ?? '',
        p.altitude ?? '',
        p.speed ?? '',
        p.heading ?? '',
        p.source,
      ]
        .map(csvEscape)
        .join(',')
    );
  }
  const slug = toAscii(session.hikerName || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'track';
  triggerBlobDownload(
    lines.join('\n'),
    `camgo-pings-${slug}-${session.id.slice(0, 8)}.csv`,
    'text/csv;charset=utf-8'
  );
}
