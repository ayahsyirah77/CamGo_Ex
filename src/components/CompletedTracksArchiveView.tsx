import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Filter,
  History,
  MapPin,
  Mountain,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Signal,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { CAMERON_TRAILS } from '../data/trailsData';
import { TrailSafetySession } from '../services/trailSafetyService';
import {
  TrailMotionEventRecord,
  TrailPingRecord,
  buildTrailIncidentReport,
  detectOfflineGapWindows,
  downloadSarReportGeoJson,
  fetchCompletedTrailSessionsFromArchive,
  fetchTrailSessionSubcollections,
} from '../services/trailTrackingStore';
import {
  DemoArchiveTrackBundle,
  buildAdminDemoArchiveBundles,
} from '../services/trailDemoFixtures';
import {
  exportFilteredTracksSummaryCsv,
  exportMultiTrackSummaryPdf,
  exportRawPingsCsv,
  exportSingleTrackReportPdf,
} from '../utils/completedTrackReportExport';
import { exportBreadcrumbsGpx } from '../utils/sarExport';
import {
  fetchDispatchNotesForSession,
  formatResponseElapsed,
} from '../services/trailLiveOpsService';
import type { AcknowledgmentInfo, DispatchNote } from '../types/trailSafety';
import { Language } from '../types';

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
type StatusFilterMode = 'all' | 'clean' | 'alerts' | 'gaps';

interface ArchiveRow {
  session: TrailSafetySession;
  completedMs: number;
  startedMs: number;
  pingCount: number;
  incidentCount: number;
  gapCount: number;
  isDemoQa: boolean;
  demoBundle?: DemoArchiveTrackBundle;
}

interface CompletedTracksArchiveViewProps {
  liveCompletedSessions: TrailSafetySession[];
  isStrictAdmin: boolean;
  language: Language;
  initialShowDemoQa?: boolean;
  onDeleteCompletedTrack: (session: TrailSafetySession) => Promise<boolean>;
  onBackFromArchive?: () => void;
  onToast: (msg: string) => void;
}

function toMs(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (val && typeof val === 'object') {
    const ts = val as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.toDate === 'function') return ts.toDate().getTime();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  }
  return 0;
}

function formatDateTime(msOrIso?: unknown): string {
  const ms = toMs(msOrIso);
  if (!ms) return 'N/A';
  return new Date(ms).toLocaleString('en-MY', {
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

function toLocalDateInput(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeFallbackPings(session: TrailSafetySession): TrailPingRecord[] {
  const crumbs = session.breadcrumbs || [];
  return crumbs
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng) && c.lat !== 0 && c.lng !== 0)
    .map((c, idx) => {
      const ms = toMs(c.timestamp) || toMs(session.startedAt) + idx * 60_000;
      return {
        id: `crumb-${idx}`,
        sessionId: session.id,
        lat: c.lat,
        lng: c.lng,
        accuracy: typeof c.accuracy === 'number' ? Math.round(c.accuracy) : null,
        altitude: typeof c.altitude === 'number' ? Math.round(c.altitude) : null,
        speed: null,
        heading: null,
        recordedAt: c.timestamp || new Date(ms).toISOString(),
        recordedAtMs: ms,
        source: c.segmentBreak ? 'cached' : 'gps',
      };
    });
}

function getIncidentBadgeClass(type: string): string {
  if (type === 'hard_drop' || type === 'extreme_slip' || type === 'pre_alert') {
    return 'bg-rose-500/20 text-rose-200 border-rose-400/50';
  }
  if (type === 'inactivity_prompt' || type === 'offline_gap') {
    return 'bg-amber-500/20 text-amber-200 border-amber-400/50';
  }
  if (type === 'resumed' || type === 'checkout_beacon' || type === 'arrival') {
    return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50';
  }
  return 'bg-sky-500/20 text-sky-200 border-sky-400/50';
}

const PINGS_PER_PAGE = 25;

export const CompletedTracksArchiveView: React.FC<CompletedTracksArchiveViewProps> = ({
  liveCompletedSessions,
  isStrictAdmin,
  language,
  initialShowDemoQa = false,
  onDeleteCompletedTrack,
  onBackFromArchive,
  onToast,
}) => {
  const isBm = language === 'bm';
  const [archiveSessions, setArchiveSessions] = useState<TrailSafetySession[]>(liveCompletedSessions);
  const [fromOfflineCache, setFromOfflineCache] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [showDemoQa, setShowDemoQa] = useState<boolean>(Boolean(isStrictAdmin && initialShowDemoQa));

  // Persistent filter state (preserved when opening & closing a Full Track Report!)
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDateStr, setStartDateStr] = useState<string>('');
  const [endDateStr, setEndDateStr] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterMode>('all');

  // Selected report state
  const [selectedRow, setSelectedRow] = useState<ArchiveRow | null>(null);
  const [reportPings, setReportPings] = useState<TrailPingRecord[]>([]);
  const [reportEvents, setReportEvents] = useState<TrailMotionEventRecord[]>([]);
  const [reportDispatchNotes, setReportDispatchNotes] = useState<DispatchNote[]>([]);
  const [loadingReport, setLoadingReport] = useState(false);
  const [deleteConfirmSession, setDeleteConfirmSession] = useState<TrailSafetySession | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Replay map controls
  const [replayIndex, setReplayIndex] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const replayMarkerRef = useRef<L.CircleMarker | null>(null);
  const replayTrailRef = useRef<L.Polyline | null>(null);

  // Ping table search & pagination
  const [pingSearch, setPingSearch] = useState('');
  const [pingPage, setPingPage] = useState(1);

  const demoBundles = useMemo(
    () => (isStrictAdmin && showDemoQa ? buildAdminDemoArchiveBundles() : []),
    [isStrictAdmin, showDemoQa]
  );

  const loadArchive = async () => {
    setLoadingArchive(true);
    try {
      const res = await fetchCompletedTrailSessionsFromArchive(liveCompletedSessions);
      setArchiveSessions(res.sessions);
      setFromOfflineCache(res.fromOfflineCache);
    } finally {
      setLoadingArchive(false);
    }
  };

  useEffect(() => {
    void loadArchive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCompletedSessions.length]);

  useEffect(() => {
    if (isStrictAdmin && initialShowDemoQa) {
      setShowDemoQa(true);
    }
  }, [isStrictAdmin, initialShowDemoQa]);

  // Build unified archive rows (real completed + optional in-memory QA demo bundles)
  const allRows: ArchiveRow[] = useMemo(() => {
    const byId = new Map<string, ArchiveRow>();

    const pushSession = (s: TrailSafetySession, demoBundle?: DemoArchiveTrackBundle) => {
      const completedMs =
        toMs(s.checkedOutAt) || toMs(s.completedAt) || toMs(s.updatedAt) || toMs(s.startedAt);
      const startedMs = toMs(s.startedAt) || completedMs;
      const crumbs = demoBundle ? demoBundle.pings : normalizeFallbackPings(s);
      const gaps = detectOfflineGapWindows(
        crumbs.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          timestamp: p.recordedAt,
          recordedAt: p.recordedAtMs,
        }))
      );
      const flagIncidents =
        (s.alertFlags?.hardDrop ? 1 : 0) +
        (s.alertFlags?.extremeSlip ? 1 : 0) +
        (s.alertFlags?.preAlert ? 1 : 0) +
        (s.alertFlags?.inactivityPrompt ? 1 : 0) +
        (s.alertFlags?.offTrail ? 1 : 0);
      const eventIncidents = demoBundle
        ? demoBundle.motionEvents.filter((e) => e.type !== 'resumed').length
        : 0;

      byId.set(s.id, {
        session: s,
        completedMs,
        startedMs,
        pingCount: crumbs.length,
        incidentCount: Math.max(flagIncidents, eventIncidents),
        gapCount: gaps.length,
        isDemoQa: Boolean(demoBundle),
        demoBundle,
      });
    };

    archiveSessions.forEach((s) => pushSession(s));
    liveCompletedSessions.forEach((s) => {
      if (!byId.has(s.id)) pushSession(s);
    });
    demoBundles.forEach((b) => pushSession(b.session, b));

    return Array.from(byId.values()).sort((a, b) => b.completedMs - a.completedMs);
  }, [archiveSessions, liveCompletedSessions, demoBundles]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const now = Date.now();
    if (preset === 'all') {
      setStartDateStr('');
      setEndDateStr('');
    } else if (preset === 'today') {
      const today = toLocalDateInput(now);
      setStartDateStr(today);
      setEndDateStr(today);
    } else if (preset === '7d') {
      setStartDateStr(toLocalDateInput(now - 6 * 24 * 60 * 60 * 1000));
      setEndDateStr(toLocalDateInput(now));
    } else if (preset === '30d') {
      setStartDateStr(toLocalDateInput(now - 29 * 24 * 60 * 60 * 1000));
      setEndDateStr(toLocalDateInput(now));
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const startBound = startDateStr ? new Date(`${startDateStr}T00:00:00`).getTime() : 0;
    const endBound = endDateStr ? new Date(`${endDateStr}T23:59:59.999`).getTime() : Infinity;

    return allRows.filter((row) => {
      if (row.completedMs && (row.completedMs < startBound || row.completedMs > endBound)) {
        return false;
      }
      if (statusFilter === 'clean' && (row.incidentCount > 0 || row.gapCount > 0)) return false;
      if (statusFilter === 'alerts' && row.incidentCount === 0) return false;
      if (statusFilter === 'gaps' && row.gapCount === 0) return false;
      if (q) {
        const hay = [
          row.session.id,
          row.session.hikerName,
          row.session.trailName,
          row.session.emergencyContactName,
          row.session.emergencyContactPhone,
          row.session.emergencyContact,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, startDateStr, endDateStr, statusFilter, searchQuery]);

  const dateRangeLabel = useMemo(() => {
    if (!startDateStr && !endDateStr) return isBm ? 'Semua Tarikh' : 'All Dates';
    if (startDateStr && endDateStr && startDateStr === endDateStr) return startDateStr;
    return `${startDateStr || 'Start'} → ${endDateStr || 'Now'}`;
  }, [startDateStr, endDateStr, isBm]);

  const openFullReport = async (row: ArchiveRow) => {
    setSelectedRow(row);
    setPingPage(1);
    setPingSearch('');
    setIsReplaying(false);
    setReplayIndex(0);

    if (row.demoBundle) {
      setReportPings(row.demoBundle.pings);
      setReportEvents(row.demoBundle.motionEvents);
      setReportDispatchNotes([]);
      setReplayIndex(Math.max(0, row.demoBundle.pings.length - 1));
      setLoadingReport(false);
      return;
    }

    setLoadingReport(true);
    try {
      const [sub, notes] = await Promise.all([
        fetchTrailSessionSubcollections(row.session.id),
        fetchDispatchNotesForSession(row.session.id).catch(() => [] as DispatchNote[]),
      ]);
      const pings = sub.pings.length > 0 ? sub.pings : normalizeFallbackPings(row.session);
      setReportPings(pings);
      setReportEvents(
        sub.motionEvents.slice().sort((a, b) => a.timestampMs - b.timestampMs)
      );
      setReportDispatchNotes(notes);
      setReplayIndex(Math.max(0, pings.length - 1));
    } finally {
      setLoadingReport(false);
    }
  };

  const closeFullReport = () => {
    setIsReplaying(false);
    setSelectedRow(null);
  };

  const offlineWindows = useMemo(
    () =>
      detectOfflineGapWindows(
        reportPings.map((p) => ({
          lat: p.lat,
          lng: p.lng,
          timestamp: p.recordedAt,
          recordedAt: p.recordedAtMs,
        }))
      ),
    [reportPings]
  );

  // Playback timer for animated breadcrumb replay
  useEffect(() => {
    if (!isReplaying || !selectedRow || reportPings.length < 2) return;
    const id = window.setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= reportPings.length - 1) {
          setIsReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 550);
    return () => window.clearInterval(id);
  }, [isReplaying, selectedRow, reportPings.length]);

  // Initialize Leaflet replay map when viewing a Full Track Report
  useEffect(() => {
    if (!selectedRow || !mapContainerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
      replayMarkerRef.current = null;
      replayTrailRef.current = null;
    }

    const s = selectedRow.session;
    const validPts = reportPings.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const fallbackLat = s.lastKnownLat || 4.4926;
    const fallbackLng = s.lastKnownLng || 101.3879;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView([validPts[0]?.lat || fallbackLat, validPts[0]?.lng || fallbackLng], 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    }).addTo(map);

    const boundsPts: [number, number][] = [];

    // Reference route corridor
    const matchedTrail = CAMERON_TRAILS.find(
      (t) =>
        t.id === s.trailId ||
        (s.trailName && t.name.toLowerCase() === s.trailName.toLowerCase())
    );
    if (matchedTrail && matchedTrail.coordinates.length > 1) {
      L.polyline(matchedTrail.coordinates, {
        color: '#38bdf8',
        weight: 3,
        opacity: 0.45,
        dashArray: '6 8',
      }).addTo(map);
      matchedTrail.coordinates.forEach((c) => boundsPts.push(c));
    }

    // Full recorded breadcrumb track (subtle base)
    if (validPts.length > 1) {
      L.polyline(
        validPts.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#10b981', weight: 3, opacity: 0.3 }
      ).addTo(map);
      validPts.forEach((p) => boundsPts.push([p.lat, p.lng]));
    }

    // Active replay slice polyline
    const initialSlice = validPts.slice(0, Math.max(1, replayIndex + 1));
    replayTrailRef.current = L.polyline(
      initialSlice.map((p) => [p.lat, p.lng] as [number, number]),
      { color: '#34d399', weight: 4, opacity: 0.95 }
    ).addTo(map);

    // Start pin
    if (validPts[0]) {
      L.circleMarker([validPts[0].lat, validPts[0].lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindTooltip(`Start · ${formatDateTime(validPts[0].recordedAt)}`)
        .addTo(map);
    }

    // Arrival beacon
    if (s.arrivalRecord && Number.isFinite(s.arrivalRecord.lat)) {
      L.circleMarker([s.arrivalRecord.lat, s.arrivalRecord.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#14b8a6',
        fillOpacity: 1,
      })
        .bindTooltip(`Destination Arrival · ${formatDateTime(s.arrivalRecord.arrivedAt)}`)
        .addTo(map);
      boundsPts.push([s.arrivalRecord.lat, s.arrivalRecord.lng]);
    }

    // Safe Checkout Beacon
    if (s.checkoutBeacon && Number.isFinite(s.checkoutBeacon.lat)) {
      L.circleMarker([s.checkoutBeacon.lat, s.checkoutBeacon.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#059669',
        fillOpacity: 1,
      })
        .bindTooltip(`Safe Checkout Beacon · ${formatDateTime(s.checkoutBeacon.recordedAt)}`)
        .addTo(map);
      boundsPts.push([s.checkoutBeacon.lat, s.checkoutBeacon.lng]);
    }

    // RED last critical location marker if offline gaps occurred
    if (offlineWindows.length > 0) {
      const latestGap = offlineWindows[offlineWindows.length - 1];
      L.circleMarker([latestGap.fromLat, latestGap.fromLng], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: '#ef4444',
        fillOpacity: 0.95,
      })
        .bindTooltip(
          `Signal Dropped (${Math.round(latestGap.durationSec / 60)}m gap) · ${formatDateTime(
            latestGap.startedAt
          )}`
        )
        .addTo(map);
    }

    // Incident / Motion Event pins
    reportEvents.forEach((ev) => {
      if (typeof ev.lat !== 'number' || typeof ev.lng !== 'number') return;
      const color =
        ev.type === 'hard_drop' || ev.type === 'extreme_slip' || ev.type === 'pre_alert'
          ? '#ef4444'
          : ev.type === 'inactivity_prompt'
          ? '#f59e0b'
          : '#38bdf8';
      L.circleMarker([ev.lat, ev.lng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      })
        .bindTooltip(`${ev.type.toUpperCase()} · ${formatDateTime(ev.timestamp)}${ev.note ? ` (${ev.note})` : ''}`)
        .addTo(map);
    });

    // Moving replay marker
    const currentPt = validPts[Math.min(replayIndex, Math.max(0, validPts.length - 1))];
    if (currentPt) {
      replayMarkerRef.current = L.circleMarker([currentPt.lat, currentPt.lng], {
        radius: 9,
        color: '#061411',
        weight: 3,
        fillColor: '#fbbf24',
        fillOpacity: 1,
      }).addTo(map);
    }

    if (boundsPts.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [26, 26] });
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      replayMarkerRef.current = null;
      replayTrailRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRow?.session.id, reportPings.length, reportEvents.length, offlineWindows.length]);

  // Update replay marker and trail slice smoothly as scrubber moves
  useEffect(() => {
    if (!mapRef.current || reportPings.length === 0) return;
    const clampedIdx = Math.min(Math.max(0, replayIndex), reportPings.length - 1);
    const pt = reportPings[clampedIdx];
    if (replayMarkerRef.current && pt) {
      replayMarkerRef.current.setLatLng([pt.lat, pt.lng]);
    }
    if (replayTrailRef.current) {
      replayTrailRef.current.setLatLngs(
        reportPings.slice(0, clampedIdx + 1).map((p) => [p.lat, p.lng] as [number, number])
      );
    }
  }, [replayIndex, reportPings]);

  // Chronological incidents & status timeline
  const timelineItems = useMemo(() => {
    if (!selectedRow) return [];
    const s = selectedRow.session;
    const items: {
      id: string;
      ms: number;
      type: string;
      title: string;
      detail: string;
      acked?: boolean;
      coords?: string;
    }[] = [];

    if (s.startedAt) {
      items.push({
        id: 'start',
        ms: toMs(s.startedAt),
        type: 'start',
        title: isBm ? 'Daftar Masuk Laluan' : 'Trail Check-In Started',
        detail: `${s.hikerName} · Group ${s.groupSize || 1}`,
        coords:
          reportPings[0]
            ? `${reportPings[0].lat.toFixed(5)}, ${reportPings[0].lng.toFixed(5)}`
            : undefined,
      });
    }
    reportEvents.forEach((ev) => {
      items.push({
        id: ev.id,
        ms: ev.timestampMs || toMs(ev.timestamp),
        type: ev.type,
        title: ev.type.replace(/_/g, ' ').toUpperCase(),
        detail: ev.note || `Magnitude ${ev.magnitude}`,
        acked: ev.acked,
        coords:
          typeof ev.lat === 'number' && typeof ev.lng === 'number'
            ? `${ev.lat.toFixed(5)}, ${ev.lng.toFixed(5)}`
            : undefined,
      });
    });
    offlineWindows.forEach((g, idx) => {
      items.push({
        id: `gap-${idx}`,
        ms: toMs(g.startedAt),
        type: 'offline_gap',
        title: `Offline / Signal Gap (${Math.round(g.durationSec / 60)}m)`,
        detail: `Dropped ${formatDateTime(g.startedAt)} → Recovered ${formatDateTime(g.endedAt)}`,
        coords: `${g.fromLat.toFixed(5)}, ${g.fromLng.toFixed(5)}`,
      });
    });
    if (s.arrivalRecord) {
      items.push({
        id: 'arrival',
        ms: toMs(s.arrivalRecord.arrivedAt),
        type: 'arrival',
        title: isBm ? 'Tiba di Destinasi' : 'Destination Arrival Beacon',
        detail: s.arrivalRecord.destinationName || 'Summit / Destination reached',
        coords: `${s.arrivalRecord.lat.toFixed(5)}, ${s.arrivalRecord.lng.toFixed(5)}`,
      });
    }
    if (s.checkoutBeacon || s.checkedOutAt) {
      items.push({
        id: 'checkout',
        ms: toMs(s.checkoutBeacon?.recordedAt || s.checkedOutAt),
        type: 'checkout_beacon',
        title: isBm ? 'Daftar Keluar Selamat' : 'Safe Check-Out Beacon',
        detail: s.checkoutBeacon
          ? `GPS ±${Math.round(s.checkoutBeacon.accuracy || 0)}m · Bat ${s.checkoutBeacon.batteryPercent ?? 'N/A'}%`
          : 'Session closed safely',
        coords: s.checkoutBeacon
          ? `${s.checkoutBeacon.lat.toFixed(5)}, ${s.checkoutBeacon.lng.toFixed(5)}`
          : undefined,
      });
    }

    return items.sort((a, b) => a.ms - b.ms);
  }, [selectedRow, reportEvents, offlineWindows, reportPings, isBm]);

  // Ping log filtering & pagination
  const filteredPings = useMemo(() => {
    const q = pingSearch.trim().toLowerCase();
    if (!q) return reportPings;
    return reportPings.filter((p) => {
      const hay = `${p.recordedAt} ${p.lat} ${p.lng} ${p.source} ${p.altitude ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [reportPings, pingSearch]);

  const totalPingPages = Math.max(1, Math.ceil(filteredPings.length / PINGS_PER_PAGE));
  const pagedPings = filteredPings.slice(
    (pingPage - 1) * PINGS_PER_PAGE,
    pingPage * PINGS_PER_PAGE
  );

  const handleConfirmDelete = async () => {
    if (!deleteConfirmSession) return;
    setDeletingId(deleteConfirmSession.id);
    try {
      const ok = await onDeleteCompletedTrack(deleteConfirmSession);
      if (ok) {
        setArchiveSessions((prev) => prev.filter((s) => s.id !== deleteConfirmSession.id));
        if (selectedRow?.session.id === deleteConfirmSession.id) {
          setSelectedRow(null);
        }
      }
    } finally {
      setDeletingId(null);
      setDeleteConfirmSession(null);
    }
  };

  const handleExportSinglePdf = async () => {
    if (!selectedRow) return;
    const sessAck = (selectedRow.session as TrailSafetySession & {
      lastCheckInAck?: AcknowledgmentInfo | null;
    }).lastCheckInAck;
    await exportSingleTrackReportPdf({
      session: selectedRow.session,
      pings: reportPings,
      motionEvents: reportEvents,
      offlineWindows,
      dispatchNotes: reportDispatchNotes,
      lastCheckInAck: sessAck || null,
    });
    onToast(isBm ? 'Laporan PDF dimuat turun.' : 'Track Report PDF downloaded.');
  };

  const handleExportSingleGeoJson = () => {
    if (!selectedRow) return;
    const s = selectedRow.session;
    const snapshot = buildTrailIncidentReport({
      sessionId: s.id,
      hikerName: s.hikerName,
      hikerPhone: s.hikerPhone,
      groupSize: s.groupSize,
      emergencyContactName: s.emergencyContactName,
      emergencyContactPhone: s.emergencyContactPhone || s.emergencyContact,
      trailId: s.trailId,
      trailName: s.trailName,
      status: 'completed',
      batteryPercent: s.telemetry?.batteryPercent ?? null,
      gpsAccuracy: s.telemetry?.gpsAccuracy ?? null,
      points: reportPings.map((p) => ({
        lat: p.lat,
        lng: p.lng,
        altitude: p.altitude,
        accuracy: p.accuracy,
        timestamp: p.recordedAt,
        source: p.source,
      })),
      motionEvents: reportEvents,
      arrivalRecord: s.arrivalRecord || null,
      checkoutBeacon: s.checkoutBeacon || null,
    });
    downloadSarReportGeoJson(snapshot);
    onToast('GeoJSON downloaded.');
  };

  const handleExportSingleGpx = () => {
    if (!selectedRow) return;
    const ok = exportBreadcrumbsGpx({
      ...selectedRow.session,
      breadcrumbs: reportPings.map((p) => ({
        lat: p.lat,
        lng: p.lng,
        altitude: p.altitude ?? 1450,
        accuracy: p.accuracy ?? undefined,
        timestamp: p.recordedAt,
        time: new Date(p.recordedAtMs).toLocaleTimeString('en-MY'),
      })),
    });
    onToast(ok ? 'GPX downloaded.' : 'No coordinates to export.');
  };

  const handleExportFilteredPdf = async () => {
    await exportMultiTrackSummaryPdf(filteredRows, dateRangeLabel);
    onToast('Summary PDF downloaded.');
  };

  const handleExportFilteredCsv = () => {
    exportFilteredTracksSummaryCsv(filteredRows);
    onToast('Summary CSV downloaded.');
  };

  // ==================== FULL TRACK REPORT SUB-VIEW ====================
  if (selectedRow) {
    const s = selectedRow.session;
    const outboundMs =
      s.arrivalRecord && s.startedAt
        ? Math.max(0, toMs(s.arrivalRecord.arrivedAt) - toMs(s.startedAt))
        : 0;
    const returnMs =
      s.arrivalRecord && (s.checkoutBeacon?.recordedAt || s.checkedOutAt)
        ? Math.max(
            0,
            toMs(s.checkoutBeacon?.recordedAt || s.checkedOutAt) - toMs(s.arrivalRecord.arrivedAt)
          )
        : 0;
    const activeReplayPt = reportPings[Math.min(replayIndex, Math.max(0, reportPings.length - 1))];
    const accValues = reportPings
      .map((p) => p.accuracy)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avgAcc =
      accValues.length > 0
        ? Math.round(accValues.reduce((a, b) => a + b, 0) / accValues.length)
        : null;

    return (
      <div className="space-y-4">
        {/* Scoped Back Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1a3a31]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={closeFullReport}
              className="h-9 px-3 rounded-xl bg-[#0e2620] hover:bg-[#174639] border border-emerald-500/40 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isBm ? 'Kembali ke Arkib' : 'Back to Archive'}</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {selectedRow.isDemoQa && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono font-bold text-sky-300">
                    DEMO QA
                  </span>
                )}
                <h2 className="text-sm sm:text-base font-black text-white truncate">
                  {s.trailName}
                </h2>
              </div>
              <div className="text-[11px] font-mono text-emerald-100/60 truncate">
                {s.hikerName} · ID: {s.id}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleExportSinglePdf()}
              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportSingleGpx}
              className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] border border-[#1d4439] text-emerald-200 text-[11px] font-bold cursor-pointer"
            >
              GPX
            </button>
            <button
              type="button"
              onClick={handleExportSingleGeoJson}
              className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] border border-[#1d4439] text-sky-200 text-[11px] font-bold cursor-pointer"
            >
              GeoJSON
            </button>
            <button
              type="button"
              onClick={() => exportRawPingsCsv(s, reportPings)}
              className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] border border-[#1d4439] text-amber-200 text-[11px] font-bold cursor-pointer"
            >
              Pings CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-2.5 rounded-lg bg-[#0c1f1a] hover:bg-[#102923] border border-[#1a3a31] text-stone-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer print:hidden"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            {!selectedRow.isDemoQa && (
              <button
                type="button"
                onClick={() => setDeleteConfirmSession(s)}
                className="h-8 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer print:hidden"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isBm ? 'Padam' : 'Delete Track'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Map Replay */}
        <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#0e2620] border-b border-[#1a3a31] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Route className="w-4 h-4 text-emerald-400" />
              <span>{isBm ? 'Ulang Tayang Peta Laluan' : 'Interactive Track Replay'}</span>
              {loadingReport && <RefreshCw className="w-3.5 h-3.5 text-emerald-400 animate-spin" />}
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-100/70 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Start
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-400 inline-block" /> Arrival
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-1 ring-white inline-block" /> Checkout
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Alert / Signal Drop
              </span>
            </div>
          </div>

          <div ref={mapContainerRef} className="w-full h-72 sm:h-80 bg-[#081713]" />

          {reportPings.length > 0 && (
            <div className="px-3.5 py-2.5 bg-[#081713] border-t border-[#1a3a31] flex flex-wrap items-center gap-3 print:hidden">
              <button
                type="button"
                onClick={() => {
                  if (replayIndex >= reportPings.length - 1) setReplayIndex(0);
                  setIsReplaying((v) => !v);
                }}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                {isReplaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isReplaying ? 'Pause' : 'Play Replay'}</span>
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, reportPings.length - 1)}
                value={Math.min(replayIndex, Math.max(0, reportPings.length - 1))}
                onChange={(e) => {
                  setIsReplaying(false);
                  setReplayIndex(Number(e.target.value));
                }}
                className="flex-1 min-w-[140px] accent-emerald-400"
              />
              <div className="text-[10px] font-mono text-emerald-200 tabular-nums shrink-0">
                #{Math.min(replayIndex + 1, reportPings.length)}/{reportPings.length} ·{' '}
                {activeReplayPt ? formatDateTime(activeReplayPt.recordedAt) : ''}
              </div>
            </div>
          )}
        </section>

        {/* Session Summary & Telemetry */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">Distance</div>
            <div className="text-base font-black text-white mt-0.5">
              {((s.totalDistanceMeters || 0) / 1000).toFixed(2)} km
            </div>
            <div className="text-[10px] text-emerald-300/80 font-mono">
              +{Math.round(s.elevationGainM || 0)}m gain
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">Duration</div>
            <div className="text-base font-black text-white mt-0.5">
              {formatDuration(s.elapsedRecordingSec)}
            </div>
            <div className="text-[10px] text-emerald-100/60 font-mono">
              Out {outboundMs ? formatDuration(Math.round(outboundMs / 1000)) : '—'} · Ret{' '}
              {returnMs ? formatDuration(Math.round(returnMs / 1000)) : '—'}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">GPS Pings</div>
            <div className="text-base font-black text-emerald-300 mt-0.5">{reportPings.length}</div>
            <div className="text-[10px] text-emerald-100/60 font-mono">
              Avg acc: {avgAcc !== null ? `±${avgAcc}m` : 'N/A'}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">Incidents</div>
            <div
              className={`text-base font-black mt-0.5 ${
                reportEvents.some((e) => e.type !== 'resumed') ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {reportEvents.filter((e) => e.type !== 'resumed').length}
            </div>
            <div className="text-[10px] text-emerald-100/60 font-mono">
              {offlineWindows.length} offline gap{offlineWindows.length === 1 ? '' : 's'}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">Battery</div>
            <div className="text-base font-black text-amber-300 mt-0.5">
              {s.checkoutBeacon?.batteryPercent ?? s.telemetry?.batteryPercent ?? 'N/A'}%
            </div>
            <div className="text-[10px] text-emerald-100/60 font-mono">Checkout snapshot</div>
          </div>
          <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
            <div className="text-[10px] font-mono uppercase text-emerald-100/50">Signal</div>
            <div className="text-sm font-black text-sky-300 mt-1 truncate">
              {s.telemetry?.signalLabel || 'Standard'}
            </div>
            <div className="text-[10px] text-emerald-100/60 font-mono truncate">
              ICE: {s.emergencyContactName || 'N/A'}
            </div>
          </div>
        </section>

        {/* Detailed timestamps */}
        <section className="p-3.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">Started At</div>
            <div className="text-white font-bold">{formatDateTime(s.startedAt)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">Destination Arrival</div>
            <div className="text-teal-300 font-bold">
              {s.arrivalRecord ? formatDateTime(s.arrivalRecord.arrivedAt) : 'Not recorded'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">Safe Checkout</div>
            <div className="text-emerald-300 font-bold">
              {formatDateTime(s.checkoutBeacon?.recordedAt || s.checkedOutAt || s.completedAt)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">ETA Target</div>
            <div className="text-emerald-100/80">
              {formatDateTime(s.currentEta || s.returnEta || s.expectedReturnAt)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">Emergency Contact</div>
            <div className="text-emerald-100/80 truncate">
              {s.emergencyContactName || 'N/A'} ({s.emergencyContactPhone || s.emergencyContact || 'N/A'})
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-emerald-100/50">Hiker / Group</div>
            <div className="text-emerald-100/80 truncate">
              {s.hikerName} · {s.groupSize || 1} pax {s.hikerPhone ? `· ${s.hikerPhone}` : ''}
            </div>
          </div>
        </section>

        {/* Incidents & Status Timeline */}
        <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] p-4 space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-emerald-200 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-emerald-400" />
            <span>{isBm ? 'Garis Masa Insiden & Status' : 'Incidents & Status Timeline'}</span>
          </h3>
          {timelineItems.length === 0 ? (
            <div className="text-xs text-emerald-100/55">No timeline events recorded.</div>
          ) : (
            <div className="space-y-2">
              {timelineItems.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-[#081713] border border-[#1a3a31] flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${getIncidentBadgeClass(
                          item.type
                        )}`}
                      >
                        {item.title}
                      </span>
                      {typeof item.acked === 'boolean' && (
                        <span className="text-[9px] font-mono text-emerald-300/80">
                          {item.acked ? 'ACKED' : 'UNACKED'}
                        </span>
                      )}
                    </div>
                    <div className="text-emerald-100/80">{item.detail}</div>
                  </div>
                  <div className="text-right font-mono text-[10px] text-emerald-100/55 shrink-0">
                    <div>{formatDateTime(item.ms)}</div>
                    {item.coords && <div>{item.coords}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* SAR Team Dispatch Notes & Check-In Acknowledgment Log */}
        <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-emerald-200 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>
                {isBm
                  ? `Nota Penghantaran Pasukan SAR (${reportDispatchNotes.length})`
                  : `SAR Team Dispatch Notes (${reportDispatchNotes.length})`}
              </span>
            </h3>
            {(() => {
              const ack = (s as TrailSafetySession & {
                lastCheckInAck?: AcknowledgmentInfo | null;
              }).lastCheckInAck;
              if (!ack?.acknowledgedAt) return null;
              return (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-mono text-emerald-200">
                  Ack: {ack.acknowledgedByName || ack.acknowledgedBy || 'SAR'} ·{' '}
                  {formatDateTime(ack.acknowledgedAt)}
                  {typeof ack.responseTimeSeconds === 'number'
                    ? ` (${formatResponseElapsed(ack.responseTimeSeconds)})`
                    : ''}
                </span>
              );
            })()}
          </div>
          {reportDispatchNotes.length === 0 ? (
            <div className="text-xs text-emerald-100/55">
              {isBm
                ? 'Tiada nota penghantaran SAR direkodkan untuk laluan ini.'
                : 'No SAR dispatch notes logged for this completed track.'}
            </div>
          ) : (
            <div className="space-y-2">
              {reportDispatchNotes.map((note) => (
                <div
                  key={note.id}
                  className={`p-2.5 rounded-xl border text-xs space-y-1 ${
                    note.priority === 'critical'
                      ? 'bg-rose-950/35 border-rose-500/50'
                      : note.priority === 'action'
                      ? 'bg-amber-950/30 border-amber-500/45'
                      : 'bg-[#081713] border-[#1a3a31]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded uppercase font-bold ${
                          note.priority === 'critical'
                            ? 'bg-rose-500/25 text-rose-200'
                            : note.priority === 'action'
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-sky-500/20 text-sky-200'
                        }`}
                      >
                        {note.priority}
                      </span>
                      <span className="text-emerald-200 font-bold">{note.authorName || 'SAR'}</span>
                    </div>
                    <span className="text-emerald-100/55">{formatDateTime(note.createdAt)}</span>
                  </div>
                  <div className="text-emerald-50/90 whitespace-pre-wrap">{note.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Complete GPS Ping Log */}
        <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden">
          <div className="p-3.5 border-b border-[#1a3a31] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-emerald-200 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-400" />
              <span>Complete GPS Ping Log ({filteredPings.length})</span>
            </h3>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-emerald-100/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pingSearch}
                onChange={(e) => {
                  setPingSearch(e.target.value);
                  setPingPage(1);
                }}
                placeholder="Search coords, source..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#081713] border border-[#1d4439] text-[11px] text-white placeholder:text-emerald-100/35 focus:outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] font-mono">
              <thead className="bg-[#081713] text-emerald-100/55 border-b border-[#1a3a31]">
                <tr>
                  <th className="px-3 py-2">recordedAt</th>
                  <th className="px-3 py-2">Lat</th>
                  <th className="px-3 py-2">Lng</th>
                  <th className="px-3 py-2">Acc</th>
                  <th className="px-3 py-2">Alt</th>
                  <th className="px-3 py-2">Speed</th>
                  <th className="px-3 py-2">Hdg</th>
                  <th className="px-3 py-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#163028]">
                {pagedPings.map((p) => (
                  <tr key={p.id} className="hover:bg-[#102923]/60 text-emerald-100/85">
                    <td className="px-3 py-1.5 whitespace-nowrap">{formatDateTime(p.recordedAt)}</td>
                    <td className="px-3 py-1.5 tabular-nums">{p.lat.toFixed(6)}</td>
                    <td className="px-3 py-1.5 tabular-nums">{p.lng.toFixed(6)}</td>
                    <td className="px-3 py-1.5">{p.accuracy != null ? `±${p.accuracy}m` : '—'}</td>
                    <td className="px-3 py-1.5">{p.altitude != null ? `${p.altitude}m` : '—'}</td>
                    <td className="px-3 py-1.5">{p.speed != null ? `${p.speed} m/s` : '—'}</td>
                    <td className="px-3 py-1.5">{p.heading != null ? `${p.heading}°` : '—'}</td>
                    <td className="px-3 py-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          p.source === 'cached'
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {p.source}
                      </span>
                    </td>
                  </tr>
                ))}
                {pagedPings.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-5 text-center text-emerald-100/45">
                      No GPS pings matched your filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPingPages > 1 && (
            <div className="px-3.5 py-2 bg-[#081713] border-t border-[#1a3a31] flex items-center justify-between text-[11px] font-mono">
              <span className="text-emerald-100/60">
                Page {pingPage} / {totalPingPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={pingPage <= 1}
                  onClick={() => setPingPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2.5 rounded bg-[#102923] border border-[#1d4439] text-white disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pingPage >= totalPingPages}
                  onClick={() => setPingPage((p) => Math.min(totalPingPages, p + 1))}
                  className="h-7 px-2.5 rounded bg-[#102923] border border-[#1d4439] text-white disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Delete Confirmation Modal */}
        {deleteConfirmSession && (
          <div className="fixed inset-0 z-[295] bg-black/80 flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#0b1f1a] border border-rose-500/50 p-5 space-y-3 shadow-2xl">
              <div className="flex items-center gap-2 text-rose-300 font-black text-sm">
                <Trash2 className="w-4 h-4" />
                <span>{isBm ? 'Padam Rekod Laluan Selesai?' : 'Delete Completed Track?'}</span>
              </div>
              <p className="text-xs text-emerald-100/75 leading-relaxed">
                This will permanently remove <strong>{deleteConfirmSession.trailName}</strong> ({deleteConfirmSession.hikerName}) from the archive, local IndexedDB cache, and cloud history.
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmSession(null)}
                  className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => void handleConfirmDelete()}
                  className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  {deletingId ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== ARCHIVE LIST VIEW ====================
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {onBackFromArchive && (
            <button
              type="button"
              onClick={onBackFromArchive}
              className="h-8 px-2.5 rounded-lg bg-[#0e2620] hover:bg-[#174639] border border-[#1d4439] text-emerald-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isBm ? 'Kembali' : 'Back'}</span>
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                {isBm ? 'Laporan & Arkib Laluan Selesai' : 'Completed Tracks Report & Archive'}
              </span>
            </h2>
            <div className="text-[11px] font-mono text-emerald-100/55 flex items-center gap-2">
              <span>{filteredRows.length} shown</span>
              {fromOfflineCache && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[9px] font-bold">
                  OFFLINE CACHE
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isStrictAdmin && (
            <button
              type="button"
              onClick={() => setShowDemoQa((v) => !v)}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                showDemoQa
                  ? 'bg-sky-600/30 border-sky-400 text-sky-200'
                  : 'bg-[#0c1f1a] border-[#1a3a31] text-emerald-100/70 hover:text-white'
              }`}
            >
              {showDemoQa ? 'QA Demo Tracks: ON' : 'Include QA Demo Tracks'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadArchive()}
            disabled={loadingArchive}
            className="h-8 px-2.5 rounded-lg bg-[#0c1f1a] hover:bg-[#102923] border border-[#1a3a31] text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingArchive ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportFilteredPdf()}
            disabled={filteredRows.length === 0}
            className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Summary PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportFilteredCsv}
            disabled={filteredRows.length === 0}
            className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] disabled:opacity-40 border border-[#1d4439] text-emerald-200 text-[11px] font-bold cursor-pointer"
          >
            Summary CSV
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-3.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-emerald-400 mr-1" />
          {(
            [
              { id: 'all', label: isBm ? 'Semua' : 'All Dates' },
              { id: 'today', label: isBm ? 'Hari Ini' : 'Today' },
              { id: '7d', label: isBm ? '7 Hari' : 'Last 7 Days' },
              { id: '30d', label: isBm ? '30 Hari' : 'Last 30 Days' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyDatePreset(p.id)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                datePreset === p.id
                  ? 'bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-[#081713] border-[#1a3a31] text-emerald-100/70 hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-emerald-100/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Hiker, trail, session ID, ICE..."
              className="w-full h-9 pl-8 pr-7 rounded-xl bg-[#081713] border border-[#1d4439] text-xs text-white placeholder:text-emerald-100/35 focus:outline-none focus:border-emerald-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-emerald-100/50 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <label className="flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-[#081713] border border-[#1d4439] text-[11px] text-emerald-100/70">
            <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <input
              type="date"
              value={startDateStr}
              onChange={(e) => {
                setDatePreset('custom');
                setStartDateStr(e.target.value);
                if (!endDateStr) setEndDateStr(e.target.value);
              }}
              aria-label="Start date"
              className="bg-transparent text-white text-xs w-full focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-[#081713] border border-[#1d4439] text-[11px] text-emerald-100/70">
            <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <input
              type="date"
              value={endDateStr}
              onChange={(e) => {
                setDatePreset('custom');
                setEndDateStr(e.target.value);
              }}
              aria-label="End date"
              className="bg-transparent text-white text-xs w-full focus:outline-none"
            />
          </label>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilterMode)}
            aria-label="Status / Incident Filter"
            className="h-9 px-3 rounded-xl bg-[#081713] border border-[#1d4439] text-xs font-bold text-white focus:outline-none focus:border-emerald-400"
          >
            <option value="all" className="bg-[#081713]">All Completed</option>
            <option value="clean" className="bg-[#081713]">Clean Return (No Alerts/Gaps)</option>
            <option value="alerts" className="bg-[#081713]">Had Alerts / Incidents</option>
            <option value="gaps" className="bg-[#081713]">Had Offline Gaps</option>
          </select>
        </div>
      </div>

      {/* Archive List / Cards */}
      {filteredRows.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] text-center space-y-2">
          <History className="w-7 h-7 text-emerald-400/50 mx-auto" />
          <div className="text-sm font-bold text-white">No completed tracks match these filters</div>
          <div className="text-xs text-emerald-100/55">
            {isStrictAdmin
              ? 'Adjust date/search filters or toggle "Include QA Demo Tracks" to preview sample reports.'
              : 'Completed hiker check-outs will appear here automatically.'}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRows.map((row) => {
            const s = row.session;
            const distKm = ((s.totalDistanceMeters || 0) / 1000).toFixed(2);
            return (
              <div
                key={s.id}
                className={`p-3.5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                  row.isDemoQa
                    ? 'bg-sky-950/25 border-sky-500/40'
                    : 'bg-[#0c1f1a] border-[#1a3a31]'
                }`}
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {row.isDemoQa && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono font-bold text-sky-300">
                        DEMO QA
                      </span>
                    )}
                    <span className="text-xs sm:text-sm font-bold text-white truncate">
                      {s.trailName}
                    </span>
                    {row.incidentCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-[10px] font-mono font-bold text-rose-200 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {row.incidentCount} alert{row.incidentCount === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Clean
                      </span>
                    )}
                    {row.gapCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-200 inline-flex items-center gap-1">
                        <WifiOff className="w-3 h-3" />
                        {row.gapCount} gap{row.gapCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-emerald-100/70">
                    <span className="inline-flex items-center gap-1 text-emerald-200 font-bold">
                      <Users className="w-3 h-3" />
                      {s.hikerName}
                    </span>
                    <span>{formatDateTime(row.completedMs)}</span>
                    <span>{formatDuration(s.elapsedRecordingSec)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Mountain className="w-3 h-3" />
                      {distKm} km
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Signal className="w-3 h-3" />
                      {row.pingCount} pings
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <ShieldCheck className="w-3 h-3" />
                      {s.checkoutBeacon ? 'Verified Beacon' : 'Checked Out'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openFullReport(row)}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Lihat Laporan' : 'View Full Report'}</span>
                  </button>
                  {!row.isDemoQa && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmSession(s)}
                      className="h-9 px-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/75 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      title="Delete completed track"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{isBm ? 'Padam' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteConfirmSession && (
        <div className="fixed inset-0 z-[295] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0b1f1a] border border-rose-500/50 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-300 font-black text-sm">
              <Trash2 className="w-4 h-4" />
              <span>{isBm ? 'Padam Rekod Laluan Selesai?' : 'Delete Completed Track?'}</span>
            </div>
            <p className="text-xs text-emerald-100/75 leading-relaxed">
              This will permanently remove <strong>{deleteConfirmSession.trailName}</strong> ({deleteConfirmSession.hikerName}) from the archive, local IndexedDB cache, and cloud history. Active sessions are never affected.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmSession(null)}
                className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                {deletingId ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
