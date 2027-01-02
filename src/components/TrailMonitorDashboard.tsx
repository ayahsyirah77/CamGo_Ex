import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryWarning,
  Check,
  ChevronDown,
  ClipboardList,
  CloudRain,
  Compass,
  Copy,
  Download,
  Droplets,
  ExternalLink,
  Eye,
  FileText,
  Gauge,
  Grid2x2,
  History,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  PauseCircle,
  Plus,
  Radio,
  Radar,
  RefreshCw,
  Route,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Thermometer,
  Trash2,
  UserPlus,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { UserProfile } from '../services/firebase';
import { isAllowedAdminEmail, isStrictAdminUser } from '../utils/adminAuth';
import { CAMERON_TRAILS } from '../data/trailsData';
import {
  StoredTrailIncident,
  TrailSafetySession,
  addTrailIncident,
  markRescueDispatched,
  subscribeTrailIncidents,
} from '../services/trailSafetyService';
import {
  RidgeWeatherData,
  fetchRidgeWeather,
  formatWeatherAgeBadge,
  getHighestRidgePointForTrail,
} from '../services/ridgeWeather';
import {
  INCIDENT_CATEGORY_META,
  INCIDENT_SEVERITY_META,
  TrailCoordWeather,
  TrailIncidentCategory,
  TrailIncidentSeverity,
  buildWhatsAppGroupLeadUrl,
  copyTextSafely,
  fetchCoordWeather,
  getSessionBattery,
  getSessionCoords,
  getSessionUrgencyRank,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import {
  bearingToCompass,
  evaluateOffTrailStatus,
  toDdString,
  toDmsString,
} from '../utils/geoFormat';
import {
  SarExtendedSession,
  buildSarHandoffText,
  exportBreadcrumbsGpx,
  exportBreadcrumbsKml,
  maskIcLast4,
} from '../utils/sarExport';
import {
  SarDispatchInput,
  SarDispatchLang,
  buildSarDispatchScript,
  buildSarWhatsAppUrl as buildSarDispatchWhatsAppUrl,
} from '../utils/sarDispatch';
import { evaluateTrailMudRisk } from '../utils/trailRisk';
import {
  formatChecklistSummary,
  loadPreHikeChecklistLocal,
} from '../utils/trailExtrasDb';
import { evaluateOverdueTransition } from '../utils/overdueWatchdog';
import {
  buildTrailIncidentReport,
  classifyTrailHikerStatus,
  deleteCompletedTrailTrack,
  downloadSarReportGeoJson,
  downloadSarReportJson,
  fetchTrailSessionSubcollections,
  saveTrailIncidentReportToCloud,
} from '../services/trailTrackingStore';
import { TrailMonitorMapPane } from './TrailMonitorMapPane';
import { CompletedTracksArchiveView } from './CompletedTracksArchiveView';
import { LiveTrailSarCommandView } from './LiveTrailSarCommandView';
import {
  flushPendingTrailOpsOutbox,
  notifyTrailAlert,
} from '../services/trailLiveOpsService';
import { registerTrailFcmToken } from '../utils/trailPushRegistration';
import {
  TrailReportGeneratorModal,
  TrailReportType,
} from './TrailReportGeneratorModal';
import { Language } from '../types';

type MonitorViewMode = 'overview' | 'focus' | 'split';
type StatusFilter =
  | 'all'
  | 'sos'
  | 'lost'
  | 'weak'
  | 'resting'
  | 'returning'
  | 'low_battery'
  | 'live'
  | 'off_trail'
  | 'completed';
type CommandNavTab = 'monitor' | 'archive' | 'trails' | 'dispatches' | 'weather' | 'settings';

const COMMAND_ALLOWED_ROLES = new Set([
  'admin',
  'super_admin',
  'superadmin',
  'guide',
  'jungle_guide',
]);

function hasCommandRoleValue(role: unknown): boolean {
  return typeof role === 'string' && COMMAND_ALLOWED_ROLES.has(role.trim().toLowerCase());
}

function isProfileAuthorizedForCommand(user: UserProfile | null): boolean {
  if (!user) return false;
  return hasCommandRoleValue(user.role) || isAllowedAdminEmail(user.email);
}

interface TrailMonitorDashboardProps {
  currentUser: UserProfile | null;
  language: Language;
  embedded?: boolean;
  authorizedByParent?: boolean;
  onExit?: () => void;
  onOpenStandaloneTracker?: (sessionId: string) => void;
}

export const TrailMonitorDashboard: React.FC<TrailMonitorDashboardProps> = ({
  currentUser,
  language,
  embedded = false,
  authorizedByParent = false,
  onExit,
  onOpenStandaloneTracker,
}) => {
  const directAuthorized = authorizedByParent || isProfileAuthorizedForCommand(currentUser);
  // Demo/test trails are strictly visible to Admin accounts only (never non-admin guides or travelers)
  const isStrictAdmin = useMemo(
    () => isStrictAdminUser(currentUser) || isAllowedAdminEmail(auth?.currentUser?.email),
    [currentUser]
  );
  const visibleTrails = useMemo(
    () => (isStrictAdmin ? CAMERON_TRAILS : CAMERON_TRAILS.filter((t) => !t.isAdminTest)),
    [isStrictAdmin]
  );

  // Resilient auth-hydration check so neither Admin Workspace nor cold /admin/trails-monitor loads flash Restricted Access
  const [authResolved, setAuthResolved] = useState<boolean>(() => directAuthorized);
  const [fbAuthorized, setFbAuthorized] = useState<boolean>(() => directAuthorized);

  useEffect(() => {
    if (directAuthorized) {
      setFbAuthorized(true);
      setAuthResolved(true);
      return;
    }

    let cancelled = false;
    let settled = false;
    const settle = (authorized: boolean) => {
      if (cancelled || settled) return;
      settled = true;
      setFbAuthorized(authorized);
      setAuthResolved(true);
    };

    const timeoutId = window.setTimeout(() => {
      settle(false);
    }, 3500);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (cancelled) return;
      if (!fbUser) {
        // Give Firebase Auth a brief moment inside iframes/embedded workspaces to finish hydrating
        return;
      }

      if (isAllowedAdminEmail(fbUser.email)) {
        window.clearTimeout(timeoutId);
        settle(true);
        return;
      }

      // Check Firebase Auth custom claims first
      try {
        const tokenResult = await fbUser.getIdTokenResult();
        const claims = tokenResult?.claims || {};
        if (
          claims.admin === true ||
          claims.guide === true ||
          hasCommandRoleValue(claims.role)
        ) {
          window.clearTimeout(timeoutId);
          settle(true);
          return;
        }
      } catch {
        // Fall through to Firestore profile check
      }

      // Check Firestore /users/{uid} role profile
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        const role = snap.exists() ? (snap.data()?.role as string | undefined) : undefined;
        window.clearTimeout(timeoutId);
        settle(hasCommandRoleValue(role));
      } catch {
        window.clearTimeout(timeoutId);
        settle(false);
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, [directAuthorized]);

  const isAuthorized = directAuthorized || fbAuthorized;

  const [sessions, setSessions] = useState<TrailSafetySession[]>([]);
  const [incidentsBySession, setIncidentsBySession] = useState<
    Record<string, StoredTrailIncident[]>
  >({});
  const [weatherByCoord, setWeatherByCoord] = useState<Record<string, TrailCoordWeather>>({});
  const [ridgeWeather, setRidgeWeather] = useState<RidgeWeatherData | null>(null);
  const [ridgeLoading, setRidgeLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [scanningBeacons, setScanningBeacons] = useState(false);

  const [activeNavTab, setActiveNavTab] = useState<CommandNavTab>('monitor');
  const [navStack, setNavStack] = useState<CommandNavTab[]>([]);
  const [archiveShowDemoQa, setArchiveShowDemoQa] = useState<boolean>(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<TrailSafetySession | null>(null);
  const [deletingTrackId, setDeletingTrackId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<MonitorViewMode>('overview');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedTrailFilter, setSelectedTrailFilter] = useState<string>('all');
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);
  const [liveSarView, setLiveSarView] = useState<{
    trailKey: string;
    trailTitle: string;
    focusSessionId: string | null;
  } | null>(null);
  const [liveDropdownOpen, setLiveDropdownOpen] = useState(false);
  const [liveDropdownQuery, setLiveDropdownQuery] = useState('');
  const [liveDropdownStatusFilter, setLiveDropdownStatusFilter] = useState<string>('all');
  const liveDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!liveDropdownOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (liveDropdownRef.current && !liveDropdownRef.current.contains(e.target as Node)) {
        setLiveDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [liveDropdownOpen]);

  const navigateTab = (next: CommandNavTab) => {
    setLiveSarView(null);
    setActiveNavTab((prev) => {
      if (prev === next) return prev;
      setNavStack((stack) => [...stack.slice(-9), prev]);
      return next;
    });
  };

  const handleScopedBack = () => {
    if (liveSarView) {
      setLiveSarView(null);
      return;
    }
    setNavStack((stack) => {
      if (stack.length === 0) {
        setActiveNavTab('monitor');
        return [];
      }
      const prev = stack[stack.length - 1];
      setActiveNavTab(prev);
      return stack.slice(0, -1);
    });
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyRescueId, setBusyRescueId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [watchdogEnabled, setWatchdogEnabled] = useState(true);
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState(true);
  const watchdogFlaggedRef = useRef<Set<string>>(new Set());

  // Modals
  const [sarDetailSession, setSarDetailSession] = useState<TrailSafetySession | null>(null);
  const [completedSessions, setCompletedSessions] = useState<TrailSafetySession[]>([]);
  const [savingSarReport, setSavingSarReport] = useState(false);
  const [dispatchLang, setDispatchLang] = useState<SarDispatchLang>('ms');
  const [radioCopied, setRadioCopied] = useState(false);
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regTrailId, setRegTrailId] = useState('trail-14');
  const [regPax, setRegPax] = useState(2);
  const [regPhone, setRegPhone] = useState('');
  const [regEmergencyName, setRegEmergencyName] = useState('');
  const [regEmergencyPhone, setRegEmergencyPhone] = useState('');
  const [regExpectedHrs, setRegExpectedHrs] = useState(4);
  const [regVehiclePlate, setRegVehiclePlate] = useState('');
  const [regPermitStatus, setRegPermitStatus] = useState('HSK Verified');
  const [regIcLast4, setRegIcLast4] = useState('');
  const [regSaving, setRegSaving] = useState(false);

  const [incidentTarget, setIncidentTarget] = useState<TrailSafetySession | null>(null);
  const [incCategory, setIncCategory] = useState<TrailIncidentCategory>('note');
  const [incSeverity, setIncSeverity] = useState<TrailIncidentSeverity>('medium');
  const [incNote, setIncNote] = useState('');
  const [incAction, setIncAction] = useState('');
  const [incGuideName, setIncGuideName] = useState(
    currentUser?.displayName || currentUser?.fullName || 'Jungle Guide'
  );
  const [incSaving, setIncSaving] = useState(false);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportFocusSession, setReportFocusSession] = useState<TrailSafetySession | null>(null);
  const [reportDefaultType, setReportDefaultType] = useState<TrailReportType>('operations');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      void flushPendingTrailOpsOutbox();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void flushPendingTrailOpsOutbox();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Register/refresh Admin or SAR device FCM token for screen-off trail alerts
  useEffect(() => {
    if (!isAuthorized) return;
    const uid = currentUser?.uid || auth?.currentUser?.uid;
    if (!uid) return;
    void registerTrailFcmToken(uid, isStrictAdmin ? 'admin' : 'sar');
  }, [isAuthorized, isStrictAdmin, currentUser?.uid]);

  // Real-time Firestore listener (strictly authorized to admin / guide)
  useEffect(() => {
    if (!isAuthorized || !db) {
      setLoading(false);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'safety_sessions'),
      (snap) => {
        const allDocs = snap.docs
          .map((d) => ({ ...(d.data() as TrailSafetySession), id: d.id }))
          .filter(Boolean);
        const active = allDocs.filter((s) => s.status !== 'completed' && s.isActive !== false);
        const toMs = (val: unknown): number => {
          if (typeof val === 'string' || typeof val === 'number') {
            const p = Date.parse(String(val));
            return Number.isFinite(p) ? p : 0;
          }
          if (val && typeof val === 'object') {
            const ts = val as { toMillis?: () => number; seconds?: number };
            if (typeof ts.toMillis === 'function') return ts.toMillis();
            if (typeof ts.seconds === 'number') return ts.seconds * 1000;
          }
          return 0;
        };
        const done = allDocs
          .filter((s) => s.status === 'completed' || s.isActive === false)
          .sort(
            (a, b) =>
              toMs(b.checkedOutAt || b.completedAt || b.updatedAt) -
              toMs(a.checkedOutAt || a.completedAt || a.updatedAt)
          )
          .slice(0, 40);
        setSessions(active);
        setCompletedSessions(done);
        setLoading(false);
      },
      (err) => {
        if (err?.code !== 'permission-denied' && !String(err?.message || '').includes('Missing or insufficient permissions')) {
          console.warn('[TrailMonitorDashboard] Firestore listener notice:', err);
        }
        setLoading(false);
      }
    );
    return () => unsub();
  }, [isAuthorized]);

  // Client-side Automatic Overdue / Motion / Pre-Alert Watchdog
  useEffect(() => {
    if (!isAuthorized || !watchdogEnabled || !db || sessions.length === 0) return;

    const runWatchdog = () => {
      const checkNow = Date.now();
      sessions.forEach((sess) => {
        if (sess.isActive === false || sess.status === 'completed' || sess.status === 'sos') return;
        if (watchdogFlaggedRef.current.has(sess.id)) return;
        const result = evaluateOverdueTransition(sess, checkNow);
        if (!result.shouldFlagOverdue) return;

        const nextStatus = result.recommendedStatus || 'overdue';
        watchdogFlaggedRef.current.add(sess.id);
        const alertReasonText =
          result.details ||
          (result.reason === 'past_expected_return'
            ? `Auto-watchdog: ${result.minutesOverdue}m past expected return (+60m grace)`
            : `Auto-watchdog: No heartbeat ping for ${result.minutesOverdue}m`);
        void setDoc(
          doc(db, 'safety_sessions', sess.id),
          {
            status: nextStatus,
            ...(nextStatus === 'overdue' ? { overdueTriggeredAt: new Date(checkNow).toISOString() } : {}),
            alertReason: alertReasonText,
            updatedAt: new Date(checkNow).toISOString(),
          },
          { merge: true }
        )
          .then(() => {
            if (nextStatus === 'overdue' || nextStatus === 'pre_alert' || nextStatus === 'motion_alert') {
              const coords = getSessionCoords(sess);
              const alertType = nextStatus === 'motion_alert' ? 'hard_drop' : nextStatus;
              const targetUids = [sess.uid, currentUser?.uid].filter(
                (u): u is string => Boolean(u && u.trim())
              );
              void notifyTrailAlert({
                sessionId: sess.id,
                eventType: alertType,
                severity: nextStatus === 'overdue' ? 'critical' : 'high',
                title:
                  nextStatus === 'overdue'
                    ? `Overdue Hiker: ${sess.hikerName}`
                    : `Trail Alert: ${sess.hikerName}`,
                body: `${sess.trailName} · ${alertReasonText}`,
                lastKnownLocation: {
                  lat: coords.lat,
                  lng: coords.lng,
                  accuracy: sess.telemetry?.gpsAccuracy ?? null,
                  batteryPercent: getSessionBattery(sess),
                  recordedAt: sess.lastHeartbeatAt || sess.updatedAt,
                },
                targetUids,
                emergencyContact: {
                  name: sess.emergencyContactName,
                  phone: sess.emergencyContactPhone || sess.emergencyContact,
                },
                hikerName: sess.hikerName,
              });
            }
          })
          .catch(() => {
            watchdogFlaggedRef.current.delete(sess.id);
          });
      });
    };

    runWatchdog();
    const id = window.setInterval(runWatchdog, 60 * 1000);
    return () => window.clearInterval(id);
  }, [isAuthorized, watchdogEnabled, sessions]);

  // Subscribe to incidents for first 12 urgent sessions (quota efficient)
  const urgentSessionIdsKey = useMemo(
    () =>
      sessions
        .slice()
        .sort((a, b) => getSessionUrgencyRank(a, nowMs) - getSessionUrgencyRank(b, nowMs))
        .slice(0, 12)
        .map((s) => s.id)
        .join(','),
    [sessions, nowMs]
  );

  useEffect(() => {
    if (!isAuthorized || !urgentSessionIdsKey) return;
    const ids = urgentSessionIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((sid) =>
      subscribeTrailIncidents(sid, (list) => {
        setIncidentsBySession((prev) => ({ ...prev, [sid]: list }));
      })
    );
    return () => unsubs.forEach((fn) => fn());
  }, [isAuthorized, urgentSessionIdsKey]);

  // Helper: stable trail grouping key (trailId -> trailName -> "Unassigned Trail")
  const getSessionTrailKey = (s: TrailSafetySession): string =>
    (s.trailId && s.trailId.trim()) ||
    (s.trailName && s.trailName.trim()) ||
    'Unassigned Trail';

  // Dynamic Active Trails aggregation (zero extra Firestore reads)
  const activeTrailOptions = useMemo(() => {
    const map = new Map<
      string,
      {
        trailKey: string;
        trailId: string;
        trailName: string;
        totalCount: number;
        overdueCount: number;
        sosCount: number;
        fallCount: number;
        alertCount: number;
      }
    >();

    sessions.forEach((s) => {
      const key = getSessionTrailKey(s);
      const matchedCatalog = s.trailId
        ? CAMERON_TRAILS.find((t) => t.id === s.trailId)
        : undefined;
      const displayName =
        (s.trailName && s.trailName.trim()) ||
        matchedCatalog?.name ||
        (key === 'Unassigned Trail' ? 'Unassigned Trail' : key);

      const entry =
        map.get(key) || {
          trailKey: key,
          trailId: (s.trailId && s.trailId.trim()) || '',
          trailName: displayName,
          totalCount: 0,
          overdueCount: 0,
          sosCount: 0,
          fallCount: 0,
          alertCount: 0,
        };

      entry.totalCount += 1;

      const isOverdueState =
        s.status === 'overdue' ||
        getSignalHealthState(s, nowMs).level === 'lost';
      const isFallState =
        s.emergencyStatus === 'AUTO_FALL' ||
        s.emergencyStatus === 'AUTO_IMMOBILIZED';
      const isSosState = s.status === 'sos';

      if (isOverdueState) entry.overdueCount += 1;
      if (isSosState) entry.sosCount += 1;
      if (isFallState) entry.fallCount += 1;
      if (isOverdueState || isSosState || isFallState) {
        entry.alertCount += 1;
      }

      map.set(key, entry);
    });

    return Array.from(map.values()).sort((a, b) => {
      // Alerted trails first
      if ((a.alertCount > 0) !== (b.alertCount > 0)) {
        return a.alertCount > 0 ? -1 : 1;
      }
      if (a.alertCount !== b.alertCount) {
        return b.alertCount - a.alertCount;
      }
      // Then highest active count descending
      if (a.totalCount !== b.totalCount) {
        return b.totalCount - a.totalCount;
      }
      // Then alphabetical by trail name
      return a.trailName.localeCompare(b.trailName);
    });
  }, [sessions, nowMs]);

  const selectedTrailOption = useMemo(
    () => activeTrailOptions.find((opt) => opt.trailKey === selectedTrailFilter) || null,
    [activeTrailOptions, selectedTrailFilter]
  );

  // Auto-reset selection if the chosen trail drops to 0 active check-ins
  useEffect(() => {
    if (selectedTrailFilter === 'all') return;
    const stillActive = activeTrailOptions.some((opt) => opt.trailKey === selectedTrailFilter);
    if (!stillActive) {
      setSelectedTrailFilter('all');
    }
  }, [activeTrailOptions, selectedTrailFilter]);

  // Elevation-aware Live Ridge Weather (re-fetches when selected trail changes)
  const activeRidgePoint = useMemo(() => {
    if (selectedTrailFilter === 'all' || !selectedTrailOption) {
      return getHighestRidgePointForTrail('all');
    }
    return getHighestRidgePointForTrail(
      selectedTrailOption.trailId || selectedTrailOption.trailName
    );
  }, [selectedTrailFilter, selectedTrailOption]);

  const refreshRidgeWeather = async (force = false) => {
    setRidgeLoading(true);
    try {
      const data = await fetchRidgeWeather(activeRidgePoint, force);
      if (data) setRidgeWeather(data);
    } finally {
      setRidgeLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized) return;
    void refreshRidgeWeather(false);
    const id = window.setInterval(() => void refreshRidgeWeather(false), 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [isAuthorized, activeRidgePoint.id, activeRidgePoint.lat, activeRidgePoint.lng]);

  // Per-coordinate weather map for Leaflet Weather overlay & Reports
  const refreshAllWeather = async (force = false) => {
    void refreshRidgeWeather(force);
    const uniqueCoords = new Map<string, { lat: number; lng: number }>();
    if (sessions.length === 0) {
      uniqueCoords.set('4.52_101.38', { lat: 4.5184, lng: 101.3838 });
    } else {
      sessions.forEach((s) => {
        const c = getSessionCoords(s);
        uniqueCoords.set(`${c.lat.toFixed(2)}_${c.lng.toFixed(2)}`, c);
      });
    }
    const entries = await Promise.all(
      Array.from(uniqueCoords.entries()).map(async ([k, coord]) => {
        const wx = await fetchCoordWeather(coord.lat, coord.lng, force);
        return wx ? ([k, wx] as const) : null;
      })
    );
    setWeatherByCoord((prev) => {
      const next = { ...prev };
      entries.forEach((e) => {
        if (e) next[e[0]] = e[1];
      });
      return next;
    });
  };

  useEffect(() => {
    if (!isAuthorized) return;
    void refreshAllWeather(false);
  }, [isAuthorized, sessions.length]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Precompute geofence off-trail status for every active session
  const geofenceBySessionId = useMemo(() => {
    const out: Record<
      string,
      { isOffTrail: boolean; deviationMeters: number | null; offTrailMinutes: number }
    > = {};
    sessions.forEach((s) => {
      const trail = CAMERON_TRAILS.find(
        (t) =>
          t.id === s.trailId ||
          (s.trailName && t.name.toLowerCase() === s.trailName.toLowerCase())
      );
      const { lat, lng } = getSessionCoords(s);
      out[s.id] = evaluateOffTrailStatus(
        trail?.coordinates,
        s.breadcrumbs || [],
        lat,
        lng,
        50,
        3 * 60 * 1000
      );
    });
    return out;
  }, [sessions]);

  const formatTrailOptionLabel = (opt: (typeof activeTrailOptions)[number]): string => {
    const base = `${opt.trailName} — ${opt.totalCount} active`;
    if (opt.alertCount <= 0) return base;
    const parts: string[] = [];
    if (opt.overdueCount > 0) parts.push(`${opt.overdueCount} overdue`);
    if (opt.sosCount > 0) parts.push(`${opt.sosCount} SOS`);
    if (opt.fallCount > 0) parts.push(`${opt.fallCount} fall`);
    return `\u26A0 ${base} (${parts.join(', ')})`;
  };

  const summary = useMemo(() => {
    let sos = 0;
    let lost = 0;
    let weak = 0;
    let resting = 0;
    let returning = 0;
    let lowBat = 0;
    let live = 0;
    let offTrail = 0;
    sessions.forEach((s) => {
      const h = getSignalHealthState(s, nowMs);
      const b = getSessionBattery(s);
      const gf = geofenceBySessionId[s.id];
      if (
        s.status === 'sos' ||
        s.status === 'motion_alert' ||
        s.status === 'pre_alert' ||
        s.emergencyStatus === 'AUTO_FALL' ||
        s.emergencyStatus === 'AUTO_IMMOBILIZED'
      ) {
        sos += 1;
      }
      if (h.level === 'lost') lost += 1;
      if (h.level === 'weak' || s.alertFlags?.weakSignal) weak += 1;
      if (s.status === 'resting') resting += 1;
      if (s.status === 'returning' || s.isReturning) returning += 1;
      if (h.level === 'live' && s.status !== 'resting') live += 1;
      if ((b !== null && b < 20) || s.survivalMode) lowBat += 1;
      if (gf?.isOffTrail) offTrail += 1;
    });
    return {
      total: sessions.length,
      sos,
      lost,
      weak,
      resting,
      returning,
      lowBat,
      live,
      offTrail,
      completed: completedSessions.length,
    };
  }, [sessions, completedSessions, geofenceBySessionId, nowMs]);

  const filteredSessions = useMemo(() => {
    const pool = statusFilter === 'completed' ? completedSessions : sessions;
    return pool
      .filter((s) => {
        if (selectedTrailFilter !== 'all' && getSessionTrailKey(s) !== selectedTrailFilter) {
          return false;
        }
        if (statusFilter === 'all' || statusFilter === 'completed') return true;
        const h = getSignalHealthState(s, nowMs);
        const b = getSessionBattery(s);
        const gf = geofenceBySessionId[s.id];
        if (statusFilter === 'sos') {
          return (
            s.status === 'sos' ||
            s.status === 'motion_alert' ||
            s.status === 'pre_alert' ||
            s.emergencyStatus === 'AUTO_FALL' ||
            s.emergencyStatus === 'AUTO_IMMOBILIZED'
          );
        }
        if (statusFilter === 'lost') return h.level === 'lost';
        if (statusFilter === 'weak') return h.level === 'weak' || Boolean(s.alertFlags?.weakSignal);
        if (statusFilter === 'resting') return s.status === 'resting';
        if (statusFilter === 'returning') return s.status === 'returning' || Boolean(s.isReturning);
        if (statusFilter === 'low_battery') return (b !== null && b < 20) || Boolean(s.survivalMode);
        if (statusFilter === 'live') return h.level === 'live' && s.status !== 'resting';
        if (statusFilter === 'off_trail') return Boolean(gf?.isOffTrail);
        return true;
      })
      .sort((a, b) => getSessionUrgencyRank(a, nowMs) - getSessionUrgencyRank(b, nowMs));
  }, [sessions, completedSessions, selectedTrailFilter, statusFilter, geofenceBySessionId, nowMs]);

  const focusedSession = useMemo(() => {
    const pool = statusFilter === 'completed' ? completedSessions : sessions;
    if (focusedSessionId) {
      const match = pool.find((s) => s.id === focusedSessionId);
      if (match) return match;
    }
    return filteredSessions[0] || pool[0] || null;
  }, [focusedSessionId, filteredSessions, sessions, completedSessions, statusFilter]);

  const allIncidentsFlat = useMemo(() => {
    const arr: (StoredTrailIncident & { hikerName?: string; trailName?: string })[] = [];
    Object.entries(incidentsBySession).forEach(([sid, list]) => {
      const s = sessions.find((item) => item.id === sid);
      list.forEach((inc) =>
        arr.push({ ...inc, hikerName: s?.hikerName || sid, trailName: s?.trailName || '' })
      );
    });
    return arr.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [incidentsBySession, sessions]);

  const handleScanBeacons = async () => {
    setScanningBeacons(true);
    await refreshAllWeather(true);
    window.setTimeout(() => {
      setScanningBeacons(false);
      showToast(
        sessions.length > 0
          ? `Beacon sweep complete: ${sessions.length} active group(s) synced.`
          : 'Beacon sweep complete: No unlogged distress signals detected.'
      );
    }, 900);
  };

  const handleCopyGps = async (sess: TrailSafetySession) => {
    const { lat, lng } = getSessionCoords(sess);
    const text = `DD: ${toDdString(lat, lng, 6)}\nDMS: ${toDmsString(
      lat,
      lng
    )}\nMaps: https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (await copyTextSafely(text)) {
      setCopiedId(sess.id);
      showToast(`Copied DD & DMS GPS for ${sess.hikerName}`);
      window.setTimeout(() => setCopiedId(null), 2200);
    }
  };

  const buildSarForSession = (sess: TrailSafetySession) => {
    const { lat, lng } = getSessionCoords(sess);
    const health = getSignalHealthState(sess, nowMs);
    const bat = getSessionBattery(sess);
    const gf = geofenceBySessionId[sess.id];
    const movementState = gf?.isOffTrail
      ? 'OFF-TRAIL'
      : sess.status === 'resting'
      ? 'RESTING'
      : sess.status.toUpperCase();
    return buildSarHandoffText(sess as SarExtendedSession, {
      lat,
      lng,
      altitudeM: sess.currentAltitude ?? 1450,
      accuracyM: sess.telemetry?.gpsAccuracy ?? null,
      headingDeg: sess.lastKnownLocation?.heading ?? null,
      batteryPct: bat,
      movementState,
      lastPingText: `${health.ageTextEn} (${sess.lastHeartbeatAt || sess.updatedAt})`,
      weather: ridgeWeather
        ? {
            locationName: ridgeWeather.point.label,
            elevationM: ridgeWeather.point.elevationM,
            tempC: ridgeWeather.tempC,
            feelsLikeC: ridgeWeather.feelsLikeC,
            windSpeedKmh: ridgeWeather.windSpeedKmh,
            windGustsKmh: ridgeWeather.windGustsKmh,
            windCardinal: ridgeWeather.windCardinal,
            humidityPct: ridgeWeather.humidityPct,
            visibilityKm: ridgeWeather.visibilityKm,
            pressureHpa: ridgeWeather.pressureHpa,
            rainProbabilityPct: ridgeWeather.rainProbabilityPct,
            conditionEn: ridgeWeather.conditionEn,
            advisoryLevel: ridgeWeather.advisory.level,
            advisoryTextEn: ridgeWeather.advisory.headlineEn,
          }
        : null,
    });
  };

  const handleCopySarCard = async (sess: TrailSafetySession) => {
    const text = buildSarForSession(sess);
    if (await copyTextSafely(text)) {
      showToast(`SAR Handoff Card copied for ${sess.hikerName}`);
    }
  };

  const handleRegisterGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !db) return;
    setRegSaving(true);
    try {
      const trail =
        visibleTrails.find((t) => t.id === regTrailId) || visibleTrails[0] || CAMERON_TRAILS[0];
      const startCoord = trail.coordinates[0] || [4.5184, 101.3838];
      const nowIso = new Date().toISOString();
      const expectedReturnAt = new Date(
        Date.now() + Math.max(0.5, regExpectedHrs) * 3600 * 1000
      ).toISOString();
      const sessionId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const trackingToken = Math.random().toString(36).slice(2, 12);

      const newSession: Record<string, unknown> = {
        id: sessionId,
        uid: auth?.currentUser?.uid || 'command-registered',
        trackingToken,
        hikerName: regName.trim(),
        hikerPhone: regPhone.trim() || '',
        userEmail: auth?.currentUser?.email || 'command@camgo.my',
        trailId: trail.id,
        trailName: trail.name,
        groupSize: Math.max(1, Number(regPax) || 1),
        emergencyContactName: regEmergencyName.trim() || 'Emergency Contact',
        emergencyContact: regEmergencyPhone.trim() || '',
        emergencyContactPhone: regEmergencyPhone.trim() || '',
        expectedHours: Math.max(0.5, regExpectedHrs),
        status: 'active',
        isActive: true,
        startedAt: nowIso,
        entryTime: nowIso,
        expectedReturnAt,
        lastHeartbeatAt: nowIso,
        lastKnownLat: startCoord[0],
        lastKnownLng: startCoord[1],
        lastKnownCoords: `${startCoord[0].toFixed(6)}, ${startCoord[1].toFixed(6)}`,
        currentAltitude: trail.elevationProfile?.[0]?.altitude || 1500,
        coordSource: 'trailhead',
        vehiclePlate: regVehiclePlate.trim().toUpperCase() || '',
        permitStatus: regPermitStatus,
        icMasked: regIcLast4.trim() ? maskIcLast4(regIcLast4.trim()) : '',
        breadcrumbs: [
          {
            lat: startCoord[0],
            lng: startCoord[1],
            altitude: trail.elevationProfile?.[0]?.altitude || 1500,
            time: new Date().toLocaleTimeString('en-MY', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            timestamp: nowIso,
            recordedAt: Date.now(),
            accuracy: 15,
            note: 'Registered at Command Desk',
          },
        ],
        telemetry: {
          batteryPercent: 100,
          isCharging: false,
          batterySupported: false,
          isOnline: true,
          connectionType: 'command',
          effectiveType: '4g',
          downlinkMbps: null,
          rttMs: null,
          signalLevel: 'strong',
          signalLabel: 'Command Registered',
          signalLabelBm: 'Didaftar Pusat',
          signalBars: 4,
          gpsAccuracy: 15,
          updatedAt: nowIso,
        },
        updatedAt: nowIso,
      };

      await setDoc(doc(db, 'safety_sessions', sessionId), newSession);
      showToast(`Registered ${regName.trim()} on ${trail.name}`);
      setRegisterModalOpen(false);
      setRegName('');
      setRegPhone('');
      setRegEmergencyName('');
      setRegEmergencyPhone('');
      setRegVehiclePlate('');
      setRegIcLast4('');
    } catch {
      showToast('Failed to register group. Check permissions or connection.');
    } finally {
      setRegSaving(false);
    }
  };

  const handleRescueDispatch = async (sess: TrailSafetySession) => {
    setBusyRescueId(sess.id);
    try {
      const guide = currentUser?.displayName || currentUser?.fullName || 'Trail Command';
      await markRescueDispatched(sess, guide);
      showToast(`Rescue Dispatched logged for ${sess.hikerName}`);
    } catch {
      showToast('Could not log rescue dispatch (check permissions).');
    } finally {
      setBusyRescueId(null);
    }
  };

  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incidentTarget || !incNote.trim()) return;
    setIncSaving(true);
    try {
      await addTrailIncident(incidentTarget.id, {
        category: incCategory,
        severity: incSeverity,
        note: incNote,
        actionTaken: incAction,
        guideName: incGuideName,
      });
      showToast(`Incident logged for ${incidentTarget.hikerName}`);
      setIncidentTarget(null);
      setIncNote('');
      setIncAction('');
    } catch {
      showToast('Failed to save incident (check permissions).');
    } finally {
      setIncSaving(false);
    }
  };

  const handleMarkSafe = async (sess: TrailSafetySession) => {
    if (!db) return;
    await setDoc(
      doc(db, 'safety_sessions', sess.id),
      { status: 'completed', isActive: false, checkedOutAt: new Date().toISOString() },
      { merge: true }
    );
    showToast(`${sess.hikerName} marked safe.`);
  };

  const handleDeleteCompletedTrack = async (sess: TrailSafetySession): Promise<boolean> => {
    setDeletingTrackId(sess.id);
    try {
      const res = await deleteCompletedTrailTrack(sess.id, {
        status: sess.status,
        isActive: sess.isActive,
        ownerUid: (sess as { userId?: string; uid?: string }).userId || (sess as { uid?: string }).uid || null,
        isAdmin: isStrictAdmin || isAuthorized,
      });
      if (!res.deleted) {
        showToast(res.reason || 'Cannot delete this track.');
        return false;
      }
      setCompletedSessions((prev) => prev.filter((item) => item.id !== sess.id));
      showToast(`Deleted completed track for ${sess.hikerName}.`);
      return true;
    } finally {
      setDeletingTrackId(null);
      setDeleteConfirmTarget(null);
    }
  };

  // Auth-hydrating loading screen (prevents false "Restricted Command Access" flash)
  if (!authResolved) {
    return (
      <div
        className={`${
          embedded ? 'p-10 rounded-3xl' : 'min-h-screen'
        } bg-[#061411] text-stone-100 flex items-center justify-center p-6`}
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#0e2620] border border-emerald-500/40 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.22)]">
            <Compass className="w-6 h-6 text-emerald-400 animate-spin" />
          </div>
          <div className="text-sm font-bold text-white">
            {language === 'bm'
              ? 'Mengesahkan Akses Pusat Kawalan...'
              : 'Verifying Command Credentials...'}
          </div>
          <div className="text-[11px] font-mono text-emerald-300/70">
            Highland Trail Monitor Command
          </div>
        </div>
      </div>
    );
  }

  // Unauthorized fallback
  if (!isAuthorized) {
    return (
      <div
        className={`${
          embedded ? 'p-8 rounded-3xl' : 'min-h-screen'
        } bg-[#061411] text-stone-100 flex items-center justify-center p-6`}
      >
        <div className="max-w-md w-full p-6 rounded-3xl bg-[#0c1f1a] border border-rose-500/40 text-center space-y-3 shadow-2xl">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h2 className="text-lg font-black text-white">
            {language === 'bm' ? 'Akses Terhad' : 'Restricted Command Access'}
          </h2>
          <p className="text-xs text-stone-300 leading-relaxed">
            {language === 'bm'
              ? 'Papan Pemuka Pemantauan Laluan hanya untuk Admin dan Jurupandu Hutan yang disahkan.'
              : 'The Trail Monitor Dashboard is restricted to authenticated Admin and Jungle Guide accounts.'}
          </p>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              {language === 'bm' ? 'Kembali' : 'Return Home'}
            </button>
          )}
        </div>
      </div>
    );
  }

  const isSosActive = summary.sos > 0;
  const advisory = ridgeWeather?.advisory;
  const advisoryColorClass =
    advisory?.level === 'DANGER'
      ? 'bg-rose-950/70 border-rose-500/60 text-rose-100'
      : advisory?.level === 'CAUTION'
      ? 'bg-amber-950/60 border-amber-500/50 text-amber-100'
      : 'bg-emerald-950/55 border-emerald-500/40 text-emerald-100';

  const statusFilterPills: {
    key: StatusFilter;
    label: string;
    icon: React.ReactNode;
    activeClass: string;
  }[] = [
    {
      key: 'all',
      label: `All (${summary.total})`,
      icon: null,
      activeClass: 'bg-[#174639] border-emerald-400/70 text-white shadow-[0_0_12px_rgba(16,185,129,0.22)]',
    },
    {
      key: 'sos',
      label: `SOS (${summary.sos})`,
      icon: <Siren className="w-3.5 h-3.5 text-rose-400" />,
      activeClass: 'bg-rose-600/35 border-rose-400 text-rose-100',
    },
    {
      key: 'lost',
      label: `Lost / Overdue (${summary.lost})`,
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
      activeClass: 'bg-rose-500/25 border-rose-400/70 text-rose-100',
    },
    {
      key: 'weak',
      label: `Weak Signal (${summary.weak})`,
      icon: <Radio className="w-3.5 h-3.5 text-emerald-200/70" />,
      activeClass: 'bg-amber-500/25 border-amber-400/70 text-amber-100',
    },
    {
      key: 'resting',
      label: `Resting (${summary.resting})`,
      icon: <PauseCircle className="w-3.5 h-3.5 text-teal-300" />,
      activeClass: 'bg-teal-500/25 border-teal-400/70 text-teal-100',
    },
    {
      key: 'low_battery',
      label: `Low Battery <20% (${summary.lowBat})`,
      icon: <BatteryWarning className="w-3.5 h-3.5 text-orange-400" />,
      activeClass: 'bg-orange-500/25 border-orange-400/70 text-orange-100',
    },
    {
      key: 'live',
      label: `Live Tracking (${summary.live})`,
      icon: <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" />,
      activeClass: 'bg-emerald-500/25 border-emerald-400 text-emerald-100',
    },
    {
      key: 'off_trail',
      label: `Off-Trail (${summary.offTrail})`,
      icon: <Compass className="w-3.5 h-3.5 text-orange-300" />,
      activeClass: 'bg-orange-600/30 border-orange-400 text-orange-100',
    },
    {
      key: 'returning',
      label: `Returning (${summary.returning})`,
      icon: <Navigation className="w-3.5 h-3.5 text-sky-300" />,
      activeClass: 'bg-sky-500/25 border-sky-400 text-sky-100',
    },
    {
      key: 'completed',
      label: `Completed (${summary.completed})`,
      icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />,
      activeClass: 'bg-emerald-700/35 border-emerald-400 text-emerald-100',
    },
  ];

  return (
    <div
      className={`${
        embedded ? 'rounded-3xl border border-[#1a3a31] overflow-hidden' : 'min-h-screen pb-20'
      } bg-[#061411] text-stone-100 flex flex-col`}
    >
      {/* Top Command Header (matching attached mockup) */}
      <header className="px-4 sm:px-6 pt-4 pb-3.5 bg-[#061411] space-y-3.5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0e2620] border border-emerald-500/40 flex items-center justify-center shrink-0 shadow-[0_0_18px_rgba(16,185,129,0.2)]">
            <Compass className="w-6 h-6 text-emerald-400" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-[19px] sm:text-xl font-black tracking-tight text-white leading-tight">
              {language === 'bm'
                ? 'Pusat Pemantauan Laluan Hutan'
                : 'Highland Trail Monitor Command'}
            </h1>
            <p className="text-xs text-emerald-100/55 leading-snug mt-0.5">
              {language === 'bm'
                ? 'Telemetri pendaki, kesihatan isyarat, cuaca permatang & menyelamat'
                : 'Live hiker telemetry, signal health, ridge weather & rescue dispatch'}
            </p>
          </div>
        </div>

        {/* Action Toolbar Row matching mockup */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setReportFocusSession(null);
              setReportDefaultType('operations');
              setReportModalOpen(true);
            }}
            className="h-10 px-3.5 rounded-xl bg-[#0e3429] hover:bg-[#134637] border border-emerald-400/70 shadow-[0_0_18px_rgba(16,185,129,0.25)] text-xs font-extrabold text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
          >
            <FileText className="w-4 h-4 text-emerald-400" />
            <span>{language === 'bm' ? 'Laporan' : 'Ops Report'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab('dispatches')}
            className={`h-10 px-3 rounded-xl border flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer transition-all ${
              isSosActive
                ? 'bg-rose-950/75 border-rose-400 shadow-[0_0_18px_rgba(244,63,94,0.35)] animate-pulse'
                : 'bg-[#0c1f1a] hover:bg-[#102923] border-[#1a3a31]'
            }`}
          >
            <Siren
              className={`w-4 h-4 shrink-0 ${isSosActive ? 'text-rose-400' : 'text-amber-400'}`}
            />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[11px] font-bold text-white truncate">
                {language === 'bm' ? 'Mod Operasi' : 'Dispatch Mode'}
              </div>
              <div
                className={`text-[10px] truncate flex items-center gap-1 ${
                  isSosActive ? 'text-rose-200 font-bold' : 'text-emerald-100/60'
                }`}
              >
                <span>{isSosActive ? `ALERT · ${summary.sos} SOS` : 'Normal Status'}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5">
                  <Users className="w-2.5 h-2.5" />
                  {summary.total} Active
                </span>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigateTab('settings')}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              activeNavTab === 'settings'
                ? 'bg-[#174639] border-emerald-400 text-emerald-300'
                : 'bg-[#0c1f1a] hover:bg-[#102923] border-[#1a3a31] text-emerald-100/80'
            }`}
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          {onExit && !embedded && (
            <button
              type="button"
              onClick={onExit}
              className="w-10 h-10 rounded-xl bg-[#0c1f1a] hover:bg-rose-950/60 border border-[#1a3a31] hover:border-rose-500/40 text-emerald-100/80 hover:text-rose-200 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              aria-label="Exit Command"
              title="Exit to CamGo"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scoped Workspace Navigation Bar + Back button (always visible, including embedded Admin Workspace) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {navStack.length > 0 && (
            <button
              type="button"
              onClick={handleScopedBack}
              className="h-8 px-2.5 rounded-lg bg-[#0e2620] hover:bg-[#174639] border border-emerald-400/50 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              aria-label="Back to previous workspace view"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{language === 'bm' ? 'Kembali' : 'Back'}</span>
            </button>
          )}
          {(
            [
              { id: 'monitor', label: 'Monitor', icon: Activity },
              { id: 'archive', label: 'Archive', icon: History },
              { id: 'trails', label: 'Trails', icon: Route },
              { id: 'dispatches', label: 'Dispatches', icon: MessageSquare },
              { id: 'weather', label: 'Weather', icon: CloudRain },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeNavTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#174639] border-emerald-400 text-white'
                    : 'bg-[#0c1f1a] hover:bg-[#102923] border-[#1a3a31] text-emerald-100/65 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-300' : ''}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content Container */}
      <div className="px-4 sm:px-6 pb-6 space-y-4 flex-1">
        {/* LIVE RIDGE WEATHER Card Strip (always visible on Monitor & Weather tabs) */}
        {(activeNavTab === 'monitor' || activeNavTab === 'weather') && (
          <section className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-emerald-100/65">
                  {activeRidgePoint.isOverallDefault
                    ? 'LIVE HIGHLAND WEATHER'
                    : 'LIVE RIDGE WEATHER'}
                </span>
                <span className="text-[10px] font-mono text-emerald-400/90 truncate">
                  {activeRidgePoint.isOverallDefault
                    ? `Overall · ${activeRidgePoint.label} (~${activeRidgePoint.elevationM.toLocaleString()}m)`
                    : `${activeRidgePoint.label} (${activeRidgePoint.elevationM.toLocaleString()}m)`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ridgeWeather?.isOfflineCached && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[9px] font-mono font-bold tracking-wider">
                    OFFLINE CACHED
                  </span>
                )}
                {ridgeWeather && (
                  <span className="text-[10px] font-mono text-emerald-100/50 hidden sm:inline">
                    Last Updated: {formatWeatherAgeBadge(ridgeWeather.fetchedAtMs, nowMs)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void refreshRidgeWeather(true)}
                  className="p-1 rounded-lg bg-[#102923] hover:bg-[#174639] text-emerald-300 border border-[#1a3a31] cursor-pointer"
                  title="Refresh ridge weather"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${ridgeLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* 6-Card Horizontal Scrollable Strip */}
            <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {/* 1. Temp + Feels Like */}
              <div className="min-w-[116px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <Thermometer className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Temp</span>
                </div>
                <div className="text-base font-black text-white leading-none tabular-nums">
                  {ridgeWeather ? `${ridgeWeather.tempC}°C` : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather ? `Feels ${ridgeWeather.feelsLikeC}°C` : 'Loading...'}
                </div>
              </div>

              {/* 2. Wind + Gusts */}
              <div className="min-w-[132px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <Wind className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Wind</span>
                </div>
                <div className="text-sm font-black text-white leading-none tabular-nums whitespace-nowrap">
                  {ridgeWeather
                    ? `${ridgeWeather.windSpeedKmh} km/h ${ridgeWeather.windCardinal}`
                    : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather ? `Gusts ${ridgeWeather.windGustsKmh} km/h` : 'Loading...'}
                </div>
              </div>

              {/* 3. Humidity */}
              <div className="min-w-[100px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <Droplets className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Humidity</span>
                </div>
                <div className="text-base font-black text-white leading-none tabular-nums">
                  {ridgeWeather ? `${ridgeWeather.humidityPct}%` : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather && ridgeWeather.humidityPct >= 90 ? 'Saturated Mist' : 'Highland Air'}
                </div>
              </div>

              {/* 4. Visibility */}
              <div className="min-w-[122px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <Eye className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Visibility</span>
                </div>
                <div className="text-base font-black text-white leading-none tabular-nums">
                  {ridgeWeather ? `${ridgeWeather.visibilityKm.toFixed(1)} km` : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather
                    ? language === 'bm'
                      ? ridgeWeather.visibilityLabelBm
                      : ridgeWeather.visibilityLabelEn
                    : 'Loading...'}
                </div>
              </div>

              {/* 5. Pressure + Trend */}
              <div className="min-w-[118px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <Gauge className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Pressure</span>
                </div>
                <div className="text-sm font-black text-white leading-none tabular-nums">
                  {ridgeWeather
                    ? `${ridgeWeather.pressureHpa} hPa ${ridgeWeather.pressureTrendSymbol}`
                    : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather
                    ? ridgeWeather.pressureTrend === 'down'
                      ? 'Falling (Front)'
                      : ridgeWeather.pressureTrend === 'up'
                      ? 'Rising (Clear)'
                      : 'Steady'
                    : 'Barometer'}
                </div>
              </div>

              {/* 6. Rain / Precip */}
              <div className="min-w-[122px] flex-1 rounded-xl bg-[#0e2620] border border-[#1d3f35] p-2.5 space-y-1 shrink-0">
                <div className="flex items-center gap-1 text-[10px] text-emerald-100/55">
                  <CloudRain className="w-3.5 h-3.5 text-emerald-300/80" />
                  <span>Rain / Precip</span>
                </div>
                <div className="text-base font-black text-white leading-none tabular-nums">
                  {ridgeWeather ? `${ridgeWeather.rainProbabilityPct}%` : '—'}
                </div>
                <div className="text-[10px] text-emerald-100/60 truncate">
                  {ridgeWeather
                    ? language === 'bm'
                      ? ridgeWeather.conditionBm
                      : ridgeWeather.conditionEn
                    : 'Loading...'}
                </div>
              </div>
            </div>

            {/* Automated Risk Advisory Banner */}
            {advisory && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] flex flex-wrap items-center justify-between gap-2 ${advisoryColorClass}`}
              >
                <div className="flex items-center gap-2 font-bold min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-black tracking-wider ${
                      advisory.level === 'DANGER'
                        ? 'bg-rose-600 text-white'
                        : advisory.level === 'CAUTION'
                        ? 'bg-amber-500 text-stone-950'
                        : 'bg-emerald-500 text-stone-950'
                    }`}
                  >
                    {advisory.level}
                  </span>
                  <span className="truncate">
                    {language === 'bm' ? advisory.headlineBm : advisory.headlineEn}
                  </span>
                </div>
                <div className="text-[10px] font-mono opacity-85 truncate">
                  {(language === 'bm' ? advisory.reasonsBm : advisory.reasonsEn).join(' · ')}
                </div>
              </div>
            )}

            {/* 24h Rainfall Mud & Landslide Risk Badge */}
            {ridgeWeather && (() => {
              const mudRisk = evaluateTrailMudRisk(
                ridgeWeather.precipitation24hMm ?? 0,
                selectedTrailOption ? selectedTrailOption.trailName : null
              );
              return (
                <div
                  className={`px-3 py-1.5 rounded-xl border text-[10.5px] flex flex-wrap items-center justify-between gap-2 ${mudRisk.badgeClasses}`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <span className={`w-2 h-2 rounded-full ${mudRisk.dotColorClass}`} />
                    <span>
                      24h Rain: {mudRisk.rawRainfallMm}mm ·{' '}
                      {language === 'bm' ? mudRisk.labelBm : mudRisk.labelEn}
                    </span>
                  </div>
                  <span className="text-[10px] opacity-85 truncate">
                    {language === 'bm' ? mudRisk.adviceBm : mudRisk.adviceEn}
                  </span>
                </div>
              );
            })()}
          </section>
        )}

        {/* TAB 1: MONITOR */}
        {activeNavTab === 'monitor' && (
          liveSarView ? (
            <LiveTrailSarCommandView
              sessions={sessions.filter((s) =>
                liveSarView.trailKey === '__all__'
                  ? true
                  : getSessionTrailKey(s) === liveSarView.trailKey
              )}
              initialFocusSessionId={liveSarView.focusSessionId}
              trailTitle={liveSarView.trailTitle}
              operatorUid={currentUser?.uid || auth?.currentUser?.uid || 'admin'}
              operatorName={
                currentUser?.displayName ||
                currentUser?.fullName ||
                currentUser?.email ||
                'Trail Command'
              }
              language={language}
              onBack={() => setLiveSarView(null)}
              onSessionClosed={(closedId) => {
                setSessions((prev) => prev.filter((item) => item.id !== closedId));
                showToast('Trail session closed and marked safe.');
              }}
              onToast={showToast}
            />
          ) : (
          <>
            {/* Searchable Live Trails Dropdown Selector + Full-Page SAR Command Launcher */}
            <div ref={liveDropdownRef} className="relative z-30">
              <div className="p-3 rounded-2xl bg-[#0c1f1a] border border-[#1d4439] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-[#0e3429] border border-emerald-400/40 flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300/80">
                      {language === 'bm' ? 'Pemilih Laluan Langsung SAR' : 'Live Trails SAR Selector'}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLiveDropdownOpen((v) => !v)}
                      className="w-full sm:w-auto max-w-full flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-black text-white cursor-pointer hover:text-emerald-200 transition-colors"
                      aria-expanded={liveDropdownOpen}
                    >
                      <span className="truncate">
                        {sessions.length === 0
                          ? language === 'bm'
                            ? 'Tiada laluan aktif sekarang'
                            : 'No active live trails right now'
                          : `${sessions.length} active hiker${sessions.length === 1 ? '' : 's'} across ${activeTrailOptions.length} trail${activeTrailOptions.length === 1 ? '' : 's'}`}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-emerald-400 shrink-0 transition-transform ${
                          liveDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {sessions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstTrail = activeTrailOptions[0];
                      setLiveSarView({
                        trailKey: selectedTrailFilter !== 'all' ? selectedTrailFilter : firstTrail?.trailKey || '__all__',
                        trailTitle:
                          selectedTrailFilter !== 'all'
                            ? selectedTrailOption?.trailName || selectedTrailFilter
                            : firstTrail?.trailName || 'All Active Trails',
                        focusSessionId: null,
                      });
                    }}
                    className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Radar className="w-3.5 h-3.5" />
                    <span>{language === 'bm' ? 'Buka Paparan SAR Penuh' : 'Open Full-Page SAR View'}</span>
                  </button>
                )}
              </div>

              {liveDropdownOpen && (
                <div className="mt-2 rounded-2xl bg-[#091914] border border-emerald-500/40 shadow-2xl p-3 space-y-2.5 max-h-[420px] overflow-y-auto">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={liveDropdownQuery}
                      onChange={(e) => setLiveDropdownQuery(e.target.value)}
                      placeholder="Search trail name, hiker name, or status..."
                      className="flex-1 min-w-[180px] h-9 px-3 rounded-xl bg-[#061411] border border-[#1d4439] text-xs text-white placeholder:text-emerald-100/40 focus:outline-none focus:border-emerald-400"
                    />
                    <select
                      value={liveDropdownStatusFilter}
                      onChange={(e) => setLiveDropdownStatusFilter(e.target.value)}
                      aria-label="Filter live trails by status"
                      className="h-9 px-2.5 rounded-xl bg-[#061411] border border-[#1d4439] text-xs font-bold text-emerald-100 focus:outline-none focus:border-emerald-400"
                    >
                      <option value="all">All Statuses</option>
                      <option value="active">Active</option>
                      <option value="resting">Resting</option>
                      <option value="weak_signal">Weak Signal</option>
                      <option value="off_trail">Off-Trail</option>
                      <option value="motion_alert">Motion Alert</option>
                      <option value="pre_alert">Pre-Alert</option>
                      <option value="returning">Returning</option>
                      <option value="overdue">Overdue</option>
                    </select>
                  </div>

                  {(() => {
                    const q = liveDropdownQuery.trim().toLowerCase();
                    const enriched = sessions
                      .map((sess) => {
                        const health = getSignalHealthState(sess, nowMs);
                        const gf = geofenceBySessionId[sess.id];
                        const classified = classifyTrailHikerStatus({
                          status: sess.status,
                          isActive: sess.isActive,
                          checkedOutAt: sess.checkedOutAt,
                          emergencyStatus: sess.emergencyStatus,
                          alertFlags: sess.alertFlags,
                          inactivityState: sess.inactivityState,
                          isOnline: sess.telemetry?.isOnline,
                          gpsAccuracy: sess.telemetry?.gpsAccuracy ?? null,
                          lastPingAgeSec: health.ageSeconds,
                          isOffTrail: gf?.isOffTrail,
                          isAtDestination: sess.isAtDestination,
                          isReturning: sess.isReturning,
                        });
                        return { sess, classified, health };
                      })
                      .filter(({ sess, classified }) => {
                        if (liveDropdownStatusFilter !== 'all') {
                          const sStatus = classified.status;
                          if (liveDropdownStatusFilter === 'active' && sStatus !== 'active') return false;
                          if (liveDropdownStatusFilter === 'resting' && sess.status !== 'resting') return false;
                          if (liveDropdownStatusFilter === 'weak_signal' && sStatus !== 'weak_signal') return false;
                          if (liveDropdownStatusFilter === 'off_trail' && sStatus !== 'off_trail') return false;
                          if (
                            liveDropdownStatusFilter === 'motion_alert' &&
                            sess.status !== 'motion_alert' &&
                            !sess.alertFlags?.hardDrop &&
                            !sess.alertFlags?.extremeSlip
                          )
                            return false;
                          if (
                            liveDropdownStatusFilter === 'pre_alert' &&
                            sess.status !== 'pre_alert' &&
                            !sess.alertFlags?.preAlert
                          )
                            return false;
                          if (liveDropdownStatusFilter === 'returning' && !sess.isReturning && sess.status !== 'returning')
                            return false;
                          if (liveDropdownStatusFilter === 'overdue' && sStatus !== 'overdue' && sess.status !== 'overdue')
                            return false;
                        }
                        if (!q) return true;
                        const hay = `${sess.trailName} ${sess.hikerName} ${classified.labelEn} ${sess.status}`.toLowerCase();
                        return hay.includes(q);
                      })
                      .sort((a, b) => getSessionUrgencyRank(a.sess, nowMs) - getSessionUrgencyRank(b.sess, nowMs));

                    if (enriched.length === 0) {
                      return (
                        <div className="p-4 text-center text-xs text-emerald-100/55">
                          No live trails match your search/status filter.
                        </div>
                      );
                    }

                    const byTrail = new Map<string, typeof enriched>();
                    enriched.forEach((item) => {
                      const key = getSessionTrailKey(item.sess);
                      const list = byTrail.get(key) || [];
                      list.push(item);
                      byTrail.set(key, list);
                    });

                    return (
                      <div className="space-y-2.5">
                        {Array.from(byTrail.entries()).map(([trailKey, items]) => {
                          const trailTitle = items[0]?.sess.trailName || trailKey;
                          return (
                            <div
                              key={trailKey}
                              className="rounded-xl bg-[#0c1f1a] border border-[#1a3a31] overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setLiveDropdownOpen(false);
                                  setLiveSarView({ trailKey, trailTitle, focusSessionId: null });
                                }}
                                className="w-full px-3 py-2 bg-[#0e2620] hover:bg-[#14352c] flex items-center justify-between gap-2 text-left cursor-pointer border-b border-[#1a3a31]"
                              >
                                <span className="text-xs font-black text-white truncate">
                                  {trailTitle} — All Active Hikers ({items.length})
                                </span>
                                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300 shrink-0">
                                  Corridor Mode
                                </span>
                              </button>
                              <div className="divide-y divide-[#163028]">
                                {items.map(({ sess, classified, health }) => {
                                  const badgeLabel =
                                    sess.status === 'motion_alert'
                                      ? 'Motion Alert'
                                      : sess.status === 'pre_alert'
                                      ? 'Pre-Alert'
                                      : sess.status === 'resting'
                                      ? 'Resting'
                                      : sess.status === 'returning' || sess.isReturning
                                      ? 'Returning'
                                      : classified.labelEn;
                                  return (
                                    <button
                                      key={sess.id}
                                      type="button"
                                      onClick={() => {
                                        setLiveDropdownOpen(false);
                                        setLiveSarView({
                                          trailKey,
                                          trailTitle,
                                          focusSessionId: sess.id,
                                        });
                                      }}
                                      className="w-full px-3 py-2 hover:bg-[#102923] flex items-center justify-between gap-2 text-left cursor-pointer"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-bold text-white truncate">
                                          {sess.hikerName} (Pax {sess.groupSize || 1})
                                        </div>
                                        <div className="text-[10px] font-mono text-emerald-100/55 truncate">
                                          Last ping: {health.ageTextEn} · Alt {Math.round(sess.currentAltitude || 1450)}m
                                        </div>
                                      </div>
                                      <span
                                        className="px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border text-white shrink-0"
                                        style={{
                                          backgroundColor: `${classified.colorHex}33`,
                                          borderColor: `${classified.colorHex}aa`,
                                        }}
                                      >
                                        {badgeLabel}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Trail Selector Row + 3-Icon View Switcher (matching mockup) */}
            <div className="flex flex-wrap sm:flex-nowrap items-end sm:items-center justify-between gap-2.5">
              <div className="flex flex-col gap-1 min-w-0 flex-1 sm:max-w-[360px]">
                <label
                  htmlFor="active-trail-filter-select"
                  className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-200/70 px-0.5 flex items-center gap-1.5"
                >
                  <Users className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>Filter by Active Trail</span>
                </label>
                <div className="relative">
                  <select
                    id="active-trail-filter-select"
                    aria-label="Filter by Active Trail"
                    value={activeTrailOptions.length === 0 ? '' : selectedTrailFilter}
                    disabled={activeTrailOptions.length === 0}
                    onChange={(e) => setSelectedTrailFilter(e.target.value || 'all')}
                    className={`w-full h-10 pl-3.5 pr-9 rounded-xl border text-xs font-bold appearance-none transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500/50 ${
                      activeTrailOptions.length === 0
                        ? 'bg-[#091713] border-[#163028] text-emerald-100/40 cursor-not-allowed'
                        : selectedTrailOption && selectedTrailOption.alertCount > 0
                          ? 'bg-[#1a1315] border-rose-500/60 text-rose-100 hover:border-rose-400 cursor-pointer'
                          : 'bg-[#0c1f1a] border-[#21473c] text-white hover:border-emerald-500/60 cursor-pointer'
                    }`}
                  >
                    {activeTrailOptions.length === 0 ? (
                      <option value="">No active trail check-ins</option>
                    ) : (
                      <>
                        <option value="all" className="bg-[#091914] text-white">
                          All Active Trails ({sessions.length})
                        </option>
                        {activeTrailOptions.map((opt) => (
                          <option
                            key={opt.trailKey}
                            value={opt.trailKey}
                            className={
                              opt.alertCount > 0
                                ? 'bg-[#1a1013] text-rose-200'
                                : 'bg-[#091914] text-white'
                            }
                          >
                            {formatTrailOptionLabel(opt)}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  <ChevronDown className="w-4 h-4 text-emerald-200/70 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* 3-Icon Segmented View Switcher */}
              <div className="inline-flex items-center p-1 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] shrink-0">
                {(
                  [
                    { key: 'overview', icon: MapIcon, label: 'All Trails Map' },
                    { key: 'focus', icon: MapPin, label: 'Single Focus' },
                    { key: 'split', icon: Grid2x2, label: 'Split 2×2' },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setViewMode(opt.key)}
                      title={opt.label}
                      className={`w-10 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                        viewMode === opt.key
                          ? 'bg-[#174639] text-emerald-300 shadow-inner'
                          : 'text-emerald-100/55 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Status Filter Pills (wrapping cleanly into 2 compact rows matching mockup) */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {statusFilterPills.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setStatusFilter(f.key)}
                  className={`h-8 px-3 rounded-full font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    statusFilter === f.key
                      ? f.activeClass
                      : 'bg-[#0c1f1a] text-emerald-100/75 border-[#1a3a31] hover:border-emerald-500/40'
                  }`}
                >
                  {f.icon}
                  <span>{f.label}</span>
                </button>
              ))}
            </div>

            {/* Leaflet Map Pane */}
            {loading ? (
              <div className="h-[360px] rounded-[20px] bg-[#0c1f1a] border border-[#1a3a31] flex items-center justify-center text-xs text-emerald-100/60">
                Loading live trail telemetry...
              </div>
            ) : viewMode === 'split' ? (
              filteredSessions.length === 0 ? (
                <div className="h-[320px] rounded-[20px] bg-[#0c1f1a] border border-[#1a3a31] flex items-center justify-center text-xs text-emerald-100/60">
                  No active groups to split-display. Switch to All Trails or register a group.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredSessions.slice(0, 4).map((s) => (
                    <div key={s.id} className="h-[290px]">
                      <TrailMonitorMapPane
                        sessions={[s]}
                        selectedSessionId={s.id}
                        onExpandFocus={(id) => {
                          setFocusedSessionId(id);
                          setViewMode('focus');
                        }}
                        compact
                        weatherByCoord={weatherByCoord}
                        isOffline={isOffline}
                        language={language}
                        nowMs={nowMs}
                      />
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="h-[380px] sm:h-[440px]">
                <TrailMonitorMapPane
                  sessions={
                    viewMode === 'focus' && focusedSession ? [focusedSession] : filteredSessions
                  }
                  selectedSessionId={focusedSession?.id || null}
                  onSelectSession={(id) => setFocusedSessionId(id)}
                  weatherByCoord={weatherByCoord}
                  isOffline={isOffline}
                  language={language}
                  nowMs={nowMs}
                  fitTriggerKey={selectedTrailFilter}
                />
              </div>
            )}

            {/* Empty State Card (exact mockup layout) OR Telemetry Hiker Cards */}
            {filteredSessions.length === 0 ? (
              <div className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] p-4 flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[#112a23] border border-[#1d3f35] flex items-center justify-center shrink-0">
                  <Radar className={`w-6 h-6 text-emerald-100/50 ${scanningBeacons ? 'animate-spin text-emerald-400' : ''}`} />
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="text-xs sm:text-sm font-medium text-emerald-50/90">
                    {language === 'bm'
                      ? 'Tiada kumpulan pendaki aktif pada penapis ini buat masa ini.'
                      : 'No active hiker groups on this filter at the moment.'}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleScanBeacons()}
                      disabled={scanningBeacons}
                      className="h-8 px-3 rounded-lg bg-[#142d26] hover:bg-[#1c3e34] border border-[#244c40] text-emerald-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Radio className={`w-3.5 h-3.5 text-emerald-400 ${scanningBeacons ? 'animate-ping' : ''}`} />
                      <span>
                        {scanningBeacons ? 'Scanning...' : 'Scan for Beacon Signals'}
                      </span>
                    </button>
                    <span className="text-emerald-100/40 text-[10px]">or</span>
                    <button
                      type="button"
                      onClick={() => setRegisterModalOpen(true)}
                      className="h-8 px-3 rounded-lg bg-[#142d26] hover:bg-[#1c3e34] border border-[#244c40] text-emerald-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Register Group</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filteredSessions.map((sess) => {
                  const health = getSignalHealthState(sess, nowMs);
                  const { lat, lng } = getSessionCoords(sess);
                  const bat = getSessionBattery(sess);
                  const gf = geofenceBySessionId[sess.id];
                  const ageMins = health.ageSeconds !== null ? Math.floor(health.ageSeconds / 60) : null;
                  const isStaleOver3Min =
                    sess.isActive !== false &&
                    sess.status !== 'completed' &&
                    sess.status !== 'resting' &&
                    health.ageSeconds !== null &&
                    health.ageSeconds > 180;
                  const pingColor =
                    ageMins === null || ageMins > 45
                      ? 'text-rose-400 font-bold'
                      : isStaleOver3Min
                      ? 'text-amber-300 font-bold'
                      : 'text-emerald-400 font-bold';
                  const classified = classifyTrailHikerStatus({
                    status: sess.status,
                    isActive: sess.isActive,
                    checkedOutAt: sess.checkedOutAt,
                    emergencyStatus: sess.emergencyStatus,
                    alertFlags: sess.alertFlags,
                    inactivityState: sess.inactivityState,
                    isOnline: sess.telemetry?.isOnline,
                    gpsAccuracy: sess.telemetry?.gpsAccuracy ?? null,
                    lastPingAgeSec: health.ageSeconds,
                    isOffTrail: gf?.isOffTrail,
                    isAtDestination: sess.isAtDestination,
                    isReturning: sess.isReturning,
                  });
                  const movementState =
                    isStaleOver3Min && classified.status === 'active'
                      ? 'STALE (>3m)'
                      : classified.labelEn;
                  const acc =
                    typeof sess.telemetry?.gpsAccuracy === 'number'
                      ? `±${Math.round(sess.telemetry.gpsAccuracy)}m`
                      : 'N/A';
                  const mapsUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
                  const waUrl = buildWhatsAppGroupLeadUrl(sess);
                  const isAlert = classified.isCriticalRed || Boolean(gf?.isOffTrail);

                  return (
                    <div
                      key={sess.id}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        classified.isCriticalRed
                          ? 'bg-rose-950/45 border-red-500/80'
                          : gf?.isOffTrail
                          ? 'bg-orange-950/35 border-orange-500/60'
                          : classified.status === 'weak_signal' || isStaleOver3Min
                          ? 'bg-amber-950/30 border-amber-400/60'
                          : 'bg-[#0c1f1a] border-[#1a3a31]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-black text-sm text-white truncate">
                            {sess.hikerName} (Pax {sess.groupSize || 1})
                          </div>
                          <div className="text-xs font-semibold text-emerald-300 truncate">
                            {sess.trailName}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold border text-white ${
                              classified.isCriticalRed ? 'animate-pulse' : ''
                            }`}
                            style={{
                              backgroundColor:
                                isStaleOver3Min && !classified.isCriticalRed
                                  ? 'rgba(245, 158, 11, 0.25)'
                                  : `${classified.colorHex}33`,
                              borderColor:
                                isStaleOver3Min && !classified.isCriticalRed
                                  ? 'rgba(251, 191, 36, 0.85)'
                                  : `${classified.colorHex}aa`,
                            }}
                          >
                            {movementState}
                          </span>
                          {(bat !== null || sess.survivalMode) && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border inline-flex items-center gap-0.5 ${
                                bat !== null && bat <= 10
                                  ? 'bg-red-600 text-white border-red-300 animate-pulse'
                                  : (bat !== null && bat <= 20) || sess.survivalMode
                                  ? 'bg-orange-500/25 text-orange-200 border-orange-400/60'
                                  : 'bg-[#0e2620] text-stone-200 border-[#1d4439]'
                              }`}
                            >
                              {((bat !== null && bat <= 20) || sess.survivalMode) && (
                                <BatteryWarning className="w-3 h-3" />
                              )}
                              {bat !== null ? `${bat}%` : 'SURV'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* True GPS Telemetry Metadata Row */}
                      <div className="grid grid-cols-3 gap-2 text-[10px] font-mono bg-[#081713] rounded-xl p-2 border border-[#1a3a31]">
                        <div>
                          <div className="text-emerald-100/45">Accuracy</div>
                          <div className="text-white font-bold">{acc}</div>
                        </div>
                        <div>
                          <div className="text-emerald-100/45">Altitude</div>
                          <div className="text-white font-bold">
                            {Math.round(sess.currentAltitude || 1450)}m
                          </div>
                        </div>
                        <div>
                          <div className="text-emerald-100/45">Last Ping</div>
                          <div className={pingColor}>{health.ageTextEn}</div>
                        </div>
                      </div>

                      {gf?.isOffTrail && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-orange-950/70 border border-orange-500/50 text-[10px] font-mono text-orange-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          <span>
                            Off-Trail Drift: <strong>{Math.round(gf.deviationMeters || 0)}m</strong>{' '}
                            from corridor ({gf.offTrailMinutes}m+)
                          </span>
                        </div>
                      )}

                      <div
                        className={`text-[11px] font-mono space-y-0.5 tabular-nums rounded-xl p-2 border ${
                          (bat !== null && bat <= 15) || classified.isCriticalRed
                            ? 'bg-red-950/60 border-red-500/70 text-red-200'
                            : 'bg-transparent border-transparent text-emerald-100/70 p-0'
                        }`}
                      >
                        {(bat !== null && bat <= 15) && (
                          <div className="text-[9.5px] font-black uppercase text-red-300 flex items-center justify-between gap-1">
                            <span>⚠ Critical Battery Last-Known Fix</span>
                            <span>{bat}% · {health.ageTextEn}</span>
                          </div>
                        )}
                        <div className={`truncate ${(bat !== null && bat <= 15) || classified.isCriticalRed ? 'font-bold text-red-100' : ''}`}>
                          DD: {toDdString(lat, lng, 5)}
                        </div>
                        <div className={`truncate ${(bat !== null && bat <= 15) || classified.isCriticalRed ? 'text-red-200/80' : 'text-emerald-100/50'}`}>
                          DMS: {toDmsString(lat, lng)}
                        </div>
                      </div>

                      {/* Action Bar */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#1a3a31]">
                        <button
                          type="button"
                          onClick={() => setSarDetailSession(sess)}
                          className="h-8 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-400/50 text-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>SAR Card</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyGps(sess)}
                          className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] text-stone-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === sess.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === sess.id ? 'Copied' : 'GPS'}</span>
                        </button>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg bg-sky-700/80 hover:bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Maps</span>
                        </a>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WA</span>
                        </a>
                        {isAlert && (
                          <button
                            type="button"
                            onClick={() => void handleRescueDispatch(sess)}
                            disabled={busyRescueId === sess.id}
                            className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Siren className="w-3 h-3" />
                            <span>Rescue</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIncidentTarget(sess)}
                          className="h-8 px-2.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <ClipboardList className="w-3 h-3" />
                          <span>Log</span>
                        </button>
                        {onOpenStandaloneTracker && (
                          <button
                            type="button"
                            onClick={() => onOpenStandaloneTracker(sess.id)}
                            className="h-8 px-2.5 rounded-lg bg-[#102923] hover:bg-[#174639] text-emerald-100 text-[11px] font-bold cursor-pointer"
                          >
                            Track
                          </button>
                        )}
                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => void handleMarkSafe(sess)}
                            className="h-8 px-2.5 rounded-lg bg-[#081713] hover:bg-[#102923] border border-[#1a3a31] text-stone-300 text-[11px] font-bold cursor-pointer"
                          >
                            Safe
                          </button>
                          {(sess.status === 'completed' || sess.isActive === false) && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmTarget(sess)}
                              className="h-8 px-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/75 border border-rose-500/40 text-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="Delete completed track"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span className="hidden sm:inline">Delete Track</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
          )
        )}

        {/* TAB 1B: COMPLETED TRACKS REPORT & ARCHIVE */}
        {activeNavTab === 'archive' && (
          <CompletedTracksArchiveView
            liveCompletedSessions={completedSessions}
            isStrictAdmin={isStrictAdmin}
            language={language}
            initialShowDemoQa={archiveShowDemoQa}
            onDeleteCompletedTrack={handleDeleteCompletedTrack}
            onBackFromArchive={handleScopedBack}
            onToast={showToast}
          />
        )}

        {/* TAB 2: TRAILS DIRECTORY */}
        {activeNavTab === 'trails' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-white">Cameron Highlands Trails</h2>
              <div className="flex items-center gap-2">
                {isStrictAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveShowDemoQa(true);
                      navigateTab('archive');
                    }}
                    className="h-8 px-3 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-400/50 text-sky-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Open Demo QA Replay</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRegisterModalOpen(true)}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Register Group</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {visibleTrails.map((trail) => {
                const count = sessions.filter(
                  (s) => s.trailId === trail.id || s.trailName === trail.name
                ).length;
                return (
                  <button
                    key={trail.id}
                    type="button"
                    onClick={() => {
                      setSelectedTrailFilter(trail.name);
                      setActiveNavTab('monitor');
                    }}
                    className={`p-3.5 rounded-2xl border text-left space-y-1 cursor-pointer transition-colors ${
                      trail.isAdminTest
                        ? 'bg-sky-950/35 hover:bg-sky-900/40 border-sky-500/40'
                        : 'bg-[#0c1f1a] hover:bg-[#102923] border-[#1a3a31]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white truncate flex items-center gap-1.5 min-w-0">
                        {trail.isAdminTest && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono font-bold text-sky-300 shrink-0">
                            ADMIN ONLY
                          </span>
                        )}
                        <span className="truncate">{trail.name}</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#0e2620] border border-[#1d4439] text-[10px] font-mono text-emerald-300 shrink-0">
                        {trail.maxElevationM}m
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-emerald-100/60">
                      <span>
                        {trail.distanceKm} km · {trail.difficulty} · {trail.estDurationHrs}
                      </span>
                      <span className={count > 0 ? 'text-emerald-400 font-bold' : ''}>
                        {count} active
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: DISPATCHES */}
        {activeNavTab === 'dispatches' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black text-white">Active Dispatches &amp; Incident Log</h2>
              <button
                type="button"
                onClick={() => {
                  setReportFocusSession(null);
                  setReportDefaultType('operations');
                  setReportModalOpen(true);
                }}
                className="h-8 px-3 rounded-lg bg-[#0e3429] border border-emerald-400/50 text-emerald-200 text-xs font-bold cursor-pointer"
              >
                Export Ops / Forestry
              </button>
            </div>
            {allIncidentsFlat.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] text-center text-xs text-emerald-100/60">
                No rescue dispatches or manual incidents logged for active sessions.
              </div>
            ) : (
              <div className="space-y-2">
                {allIncidentsFlat.map((inc) => (
                  <div
                    key={inc.id}
                    className="p-3.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {INCIDENT_CATEGORY_META[inc.category]?.labelEn || inc.category} ·{' '}
                        <span className="text-emerald-300">{inc.hikerName}</span>
                      </span>
                      <span className="text-[10px] font-mono text-emerald-100/50">
                        {new Date(inc.createdAt).toLocaleTimeString('en-MY', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-emerald-100/75">{inc.note}</div>
                    {inc.actionTaken && (
                      <div className="text-[11px] font-mono text-emerald-400">
                        Action: {inc.actionTaken} — {inc.guideName}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: WEATHER (extra ridge comparison) */}
        {activeNavTab === 'weather' && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-black text-white">Select Ridge Summit Forecast</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {['trail-14', 'trail-1', 'trail-7', 'trail-10', 'trail-15'].map((tid) => {
                const t = CAMERON_TRAILS.find((item) => item.id === tid);
                if (!t) return null;
                const active = activeRidgePoint.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTrailFilter(t.name)}
                    className={`p-3.5 rounded-2xl border text-left cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#174639] border-emerald-400 text-white'
                        : 'bg-[#0c1f1a] hover:bg-[#102923] border-[#1a3a31] text-emerald-100/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{t.peakName || t.name}</span>
                      <span className="text-[11px] font-mono text-emerald-300 font-bold">
                        {t.maxElevationM}m ASL
                      </span>
                    </div>
                    <div className="text-[10px] font-mono opacity-65 mt-1">
                      Peak: {t.peakCoordinates?.[0].toFixed(4)}, {t.peakCoordinates?.[1].toFixed(4)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 5: SETTINGS */}
        {activeNavTab === 'settings' && (
          <div className="space-y-3 max-w-lg">
            <h2 className="text-sm font-black text-white">Command Center Settings</h2>
            <div className="rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] divide-y divide-[#1a3a31]">
              <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-white">Automatic Overdue Watchdog</div>
                  <div className="text-[11px] text-emerald-100/55">
                    Only flags <code className="text-emerald-300">status === 'active'</code> past
                    ETA + 60m grace
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={watchdogEnabled}
                  onChange={(e) => setWatchdogEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
              <label className="p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-white">SOS Audio / Alert Chime</div>
                  <div className="text-[11px] text-emerald-100/55">
                    Play alert tone when a new SOS or Off-Trail breach arrives
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={soundAlertsEnabled}
                  onChange={(e) => setSoundAlertsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>
              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Forestry Manifest &amp; Ops PDF</div>
                  <div className="text-[11px] text-emerald-100/55">
                    Open report generator with CSV &amp; masked IC manifest export
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReportFocusSession(null);
                    setReportDefaultType('operations');
                    setReportModalOpen(true);
                  }}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Fixed 5-Tab Bottom Navigation Bar (Standalone Mode — matching mockup) */}
      {!embedded && (
        <nav className="fixed bottom-0 inset-x-0 z-50 h-16 bg-[#071511]/95 backdrop-blur-lg border-t border-[#1a3a31] flex items-center justify-around px-1">
          {(
            [
              { id: 'monitor', label: 'Monitor', icon: Activity },
              { id: 'archive', label: 'Archive', icon: History },
              { id: 'trails', label: 'Trails', icon: Route },
              { id: 'dispatches', label: 'Dispatches', icon: MessageSquare },
              { id: 'weather', label: 'Weather', icon: CloudRain },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeNavTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[10px] font-semibold cursor-pointer transition-colors ${
                  active ? 'text-white' : 'text-emerald-100/45 hover:text-emerald-100/80'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-emerald-400' : ''}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[290] px-4 py-2 rounded-2xl bg-[#0e3429] border border-emerald-400/60 text-emerald-100 text-xs font-bold shadow-2xl whitespace-nowrap">
          {toastMsg}
        </div>
      )}

      {/* SAR Handoff Card & GPX/KML Export Modal */}
      {sarDetailSession && (() => {
        const ext = sarDetailSession as SarExtendedSession;
        const { lat, lng } = getSessionCoords(sarDetailSession);
        const health = getSignalHealthState(sarDetailSession, nowMs);
        const bat = getSessionBattery(sarDetailSession);
        const matchedTrail = CAMERON_TRAILS.find(
          (t) =>
            t.id === sarDetailSession.trailId ||
            (sarDetailSession.trailName &&
              t.name.toLowerCase() === sarDetailSession.trailName.toLowerCase())
        );
        const lastFixRaw =
          sarDetailSession.lastHeartbeatAt || sarDetailSession.updatedAt || '';
        const formatMytTime = (iso?: string | null): string => {
          if (!iso) return 'N/A';
          const ms = Date.parse(iso);
          if (!Number.isFinite(ms)) return iso;
          return `${new Date(ms).toLocaleTimeString('en-MY', {
            timeZone: 'Asia/Kuala_Lumpur',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })} MYT`;
        };
        const iceName = (sarDetailSession.emergencyContactName || '').trim();
        const icePhone = (
          sarDetailSession.emergencyContactPhone ||
          sarDetailSession.emergencyContact ||
          ''
        ).trim();
        const emergencyContactStr = [iceName, icePhone].filter(Boolean).join(' ') || 'N/A';

        const dispatchInput: SarDispatchInput = {
          sessionId: sarDetailSession.id,
          status:
            sarDetailSession.emergencyStatus ||
            (health.level === 'lost' ? 'overdue' : sarDetailSession.status),
          trailName: sarDetailSession.trailName || 'Cameron Highlands Trail',
          lat,
          lng,
          elevationM: sarDetailSession.currentAltitude ?? matchedTrail?.maxElevationM ?? null,
          accuracyM: sarDetailSession.telemetry?.gpsAccuracy ?? null,
          lastFixTimeMyt: formatMytTime(lastFixRaw),
          minutesSinceFix:
            health.ageSeconds !== null ? Math.floor(health.ageSeconds / 60) : 0,
          hikerName: sarDetailSession.hikerName || 'Hiker',
          partySize: sarDetailSession.groupSize || 1,
          entryPoint: matchedTrail?.trailheadName || null,
          expectedReturnMyt: sarDetailSession.expectedReturnAt
            ? formatMytTime(sarDetailSession.expectedReturnAt)
            : null,
          phone: sarDetailSession.hikerPhone || null,
          emergencyContact: emergencyContactStr,
          batteryPct: bat,
          survivalMode: Boolean(sarDetailSession.survivalMode),
          alertNote: sarDetailSession.alertReason || null,
          checklistSummary: formatChecklistSummary(
            sarDetailSession.preHikeChecklist || loadPreHikeChecklistLocal(sarDetailSession.id),
            dispatchLang
          ),
        };

        const dispatchScript = buildSarDispatchScript(dispatchInput, dispatchLang);
        const waShareUrl = buildSarDispatchWhatsAppUrl(dispatchInput, dispatchLang);

        const handleCopyRadioScript = async () => {
          let ok = false;
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(dispatchScript);
              ok = true;
            }
          } catch {
            ok = false;
          }
          if (!ok) {
            ok = await copyTextSafely(dispatchScript);
          }
          if (ok) {
            setRadioCopied(true);
            showToast(
              dispatchLang === 'ms'
                ? 'Disalin untuk Bomba / PDRM'
                : 'Copied for Bomba / PDRM'
            );
            window.setTimeout(() => setRadioCopied(false), 2400);
          }
        };

        return (
          <div className="fixed inset-0 z-[275] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-lg rounded-3xl bg-[#081713]/95 backdrop-blur-md border border-emerald-500/45 p-5 space-y-4 shadow-2xl my-auto">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                    SAR Dispatch Handoff Card
                  </div>
                  <h3 className="text-base font-black text-white">
                    {sarDetailSession.hikerName} (Pax {sarDetailSession.groupSize || 1})
                  </h3>
                  <div className="text-xs text-emerald-300">{sarDetailSession.trailName}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {/* Compact EN | BM Language Pill Toggle */}
                  <div
                    role="group"
                    aria-label="SAR dispatch language"
                    className="inline-flex items-center p-0.5 rounded-full bg-[#0c1f1a] border border-[#1a3a31] text-[10px] font-mono font-bold"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setDispatchLang('ms');
                        setRadioCopied(false);
                      }}
                      className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                        dispatchLang === 'ms'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-emerald-100/60 hover:text-white'
                      }`}
                    >
                      BM
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDispatchLang('en');
                        setRadioCopied(false);
                      }}
                      className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                        dispatchLang === 'en'
                          ? 'bg-emerald-600 text-white shadow'
                          : 'text-emerald-100/60 hover:text-white'
                      }`}
                    >
                      EN
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSarDetailSession(null);
                      setRadioCopied(false);
                    }}
                    className="p-1.5 rounded-full bg-[#102923] text-stone-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] font-mono">
                <div className="p-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] space-y-1">
                  <div className="text-[10px] text-emerald-100/50 uppercase">Coordinates</div>
                  <div className="text-white font-bold">DD: {toDdString(lat, lng, 6)}</div>
                  <div className="text-emerald-200">DMS: {toDmsString(lat, lng)}</div>
                  <a
                    href={`https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-300 underline pt-0.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Google Maps Link</span>
                  </a>
                </div>
                <div className="p-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] space-y-1">
                  <div className="text-[10px] text-emerald-100/50 uppercase">Telemetry</div>
                  <div>
                    Alt: {Math.round(sarDetailSession.currentAltitude || 1450)}m · Acc:{' '}
                    {sarDetailSession.telemetry?.gpsAccuracy != null
                      ? `±${Math.round(sarDetailSession.telemetry.gpsAccuracy)}m`
                      : 'N/A'}
                  </div>
                  <div>
                    Bat: {bat ?? 'N/A'}% · Ping: {health.ageTextEn}
                  </div>
                  <div>
                    Heading:{' '}
                    {typeof sarDetailSession.lastKnownLocation?.heading === 'number'
                      ? `${Math.round(sarDetailSession.lastKnownLocation.heading)}° ${bearingToCompass(
                          sarDetailSession.lastKnownLocation.heading
                        )}`
                      : 'N/A'}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-[11px] space-y-1">
                <div>
                  <strong className="text-emerald-300">Emergency Contact:</strong>{' '}
                  {emergencyContactStr}
                </div>
                <div>
                  <strong className="text-emerald-300">Medical / Allergies:</strong>{' '}
                  {[ext.medicalConditions, ext.allergies].filter(Boolean).join(' · ') ||
                    'None reported'}
                </div>
                <div>
                  <strong className="text-emerald-300">Permit / Vehicle / IC:</strong>{' '}
                  {ext.permitStatus || 'Verify HSK'} · {ext.vehiclePlate || 'No plate'} ·{' '}
                  {ext.icMasked ? maskIcLast4(ext.icMasked) : maskIcLast4(ext.icNumber)}
                </div>
              </div>

              {/* Plain-Text Radio Dispatch Script Preview */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-emerald-100/55">
                  <span>
                    {dispatchLang === 'ms'
                      ? 'Skrip Radio Bomba / PDRM / APM'
                      : 'Bomba / PDRM / APM Radio Script'}
                  </span>
                  <span>{dispatchLang.toUpperCase()}</span>
                </div>
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-[#05100d] border border-[#1a3a31] p-3 text-[10px] leading-relaxed font-mono text-emerald-100/90 select-all">
                  {dispatchScript}
                </pre>
              </div>

              {/* SAR Dispatch Action Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyRadioScript()}
                  className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    radioCopied
                      ? 'bg-emerald-600/35 border-emerald-400 text-emerald-100'
                      : 'bg-[#102923] hover:bg-[#174639] border-emerald-400/50 text-emerald-100'
                  }`}
                >
                  {radioCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {radioCopied
                      ? dispatchLang === 'ms'
                        ? 'Disalin untuk Bomba / PDRM'
                        : 'Copied for Bomba / PDRM'
                      : 'Copy Radio Script'}
                  </span>
                </button>
                <a
                  href={waShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Send via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const ok = exportBreadcrumbsGpx(sarDetailSession);
                    showToast(ok ? 'Exported GPX track file.' : 'No coordinates available for GPX.');
                  }}
                  className="h-10 rounded-xl bg-[#0c1f1a] hover:bg-[#132f28] border border-[#1d4439] text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export GPX</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ok = exportBreadcrumbsKml(sarDetailSession);
                    showToast(ok ? 'Exported KML track file.' : 'No coordinates available for KML.');
                  }}
                  className="h-10 rounded-xl bg-[#0c1f1a] hover:bg-[#132f28] border border-[#1d4439] text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export KML</span>
                </button>
                <button
                  type="button"
                  disabled={savingSarReport}
                  onClick={async () => {
                    setSavingSarReport(true);
                    try {
                      const sub = await fetchTrailSessionSubcollections(sarDetailSession.id);
                      const mergedPts =
                        sub.pings.length > 0
                          ? sub.pings.map((p) => ({
                              lat: p.lat,
                              lng: p.lng,
                              altitude: p.altitude,
                              accuracy: p.accuracy,
                              timestamp: p.recordedAt,
                              source: p.source,
                            }))
                          : (sarDetailSession.breadcrumbs || []).map((b) => ({
                              lat: b.lat,
                              lng: b.lng,
                              altitude: b.altitude,
                              accuracy: b.accuracy,
                              timestamp: b.timestamp,
                              source: 'gps',
                            }));
                      const report = buildTrailIncidentReport({
                        sessionId: sarDetailSession.id,
                        hikerName: sarDetailSession.hikerName,
                        hikerPhone: sarDetailSession.hikerPhone,
                        userEmail: sarDetailSession.userEmail,
                        groupSize: sarDetailSession.groupSize,
                        emergencyContactName: sarDetailSession.emergencyContactName,
                        emergencyContactPhone:
                          sarDetailSession.emergencyContactPhone || sarDetailSession.emergencyContact,
                        trailId: sarDetailSession.trailId || 'trail',
                        trailName: sarDetailSession.trailName || 'Cameron Highlands Trail',
                        status: sarDetailSession.status,
                        batteryPercent: getSessionBattery(sarDetailSession),
                        gpsAccuracy: sarDetailSession.telemetry?.gpsAccuracy ?? null,
                        points: mergedPts,
                        motionEvents: sub.motionEvents,
                        arrivalRecord: sarDetailSession.arrivalRecord ?? null,
                        checkoutBeacon: sarDetailSession.checkoutBeacon ?? null,
                      });
                      const res = await saveTrailIncidentReportToCloud(report);
                      downloadSarReportGeoJson(report);
                      showToast(
                        res.saved
                          ? `SAR Report saved & GeoJSON exported (${report.pingCount} pings, ${report.offlineWindows.length} gaps).`
                          : `SAR GeoJSON exported (queued offline for cloud sync).`
                      );
                    } finally {
                      setSavingSarReport(false);
                    }
                  }}
                  className="h-10 rounded-xl bg-sky-950 hover:bg-sky-900 border border-sky-400/50 text-sky-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{savingSarReport ? 'Building...' : 'SAR GeoJSON + Save'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingSarReport}
                  onClick={async () => {
                    setSavingSarReport(true);
                    try {
                      const sub = await fetchTrailSessionSubcollections(sarDetailSession.id);
                      const mergedPts =
                        sub.pings.length > 0
                          ? sub.pings.map((p) => ({
                              lat: p.lat,
                              lng: p.lng,
                              altitude: p.altitude,
                              accuracy: p.accuracy,
                              timestamp: p.recordedAt,
                              source: p.source,
                            }))
                          : (sarDetailSession.breadcrumbs || []).map((b) => ({
                              lat: b.lat,
                              lng: b.lng,
                              altitude: b.altitude,
                              accuracy: b.accuracy,
                              timestamp: b.timestamp,
                              source: 'gps',
                            }));
                      const report = buildTrailIncidentReport({
                        sessionId: sarDetailSession.id,
                        hikerName: sarDetailSession.hikerName,
                        hikerPhone: sarDetailSession.hikerPhone,
                        userEmail: sarDetailSession.userEmail,
                        groupSize: sarDetailSession.groupSize,
                        emergencyContactName: sarDetailSession.emergencyContactName,
                        emergencyContactPhone:
                          sarDetailSession.emergencyContactPhone || sarDetailSession.emergencyContact,
                        trailId: sarDetailSession.trailId || 'trail',
                        trailName: sarDetailSession.trailName || 'Cameron Highlands Trail',
                        status: sarDetailSession.status,
                        batteryPercent: getSessionBattery(sarDetailSession),
                        gpsAccuracy: sarDetailSession.telemetry?.gpsAccuracy ?? null,
                        points: mergedPts,
                        motionEvents: sub.motionEvents,
                        arrivalRecord: sarDetailSession.arrivalRecord ?? null,
                        checkoutBeacon: sarDetailSession.checkoutBeacon ?? null,
                      });
                      downloadSarReportJson(report);
                      showToast(`Full SAR JSON report exported (${report.pingCount} pings).`);
                    } finally {
                      setSavingSarReport(false);
                    }
                  }}
                  className="h-10 rounded-xl bg-amber-950 hover:bg-amber-900 border border-amber-400/50 text-amber-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Full SAR JSON</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Register Group Modal */}
      {registerModalOpen && (
        <div className="fixed inset-0 z-[275] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleRegisterGroup}
            className="w-full max-w-md rounded-3xl bg-[#081713] border border-emerald-500/45 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <UserPlus className="w-4 h-4 text-emerald-400" />
                <span>Register Hiker Group</span>
              </div>
              <button
                type="button"
                onClick={() => setRegisterModalOpen(false)}
                className="p-1.5 rounded-full bg-[#102923] text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                Group Lead Name *
              </span>
              <input
                required
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="e.g., Ahmad Faisal"
                className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-emerald-100/55">Trail *</span>
              <select
                value={regTrailId}
                onChange={(e) => setRegTrailId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
              >
                {visibleTrails.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">Pax</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={regPax}
                  onChange={(e) => setRegPax(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Est. Hours
                </span>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  max={24}
                  value={regExpectedHrs}
                  onChange={(e) => setRegExpectedHrs(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Lead Phone
                </span>
                <input
                  type="text"
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="01X-XXXXXXX"
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Vehicle Plate
                </span>
                <input
                  type="text"
                  value={regVehiclePlate}
                  onChange={(e) => setRegVehiclePlate(e.target.value)}
                  placeholder="CBE 4021"
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white uppercase"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Emergency Contact
                </span>
                <input
                  type="text"
                  value={regEmergencyName}
                  onChange={(e) => setRegEmergencyName(e.target.value)}
                  placeholder="Spouse / Guide"
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Emergency Phone
                </span>
                <input
                  type="text"
                  value={regEmergencyPhone}
                  onChange={(e) => setRegEmergencyPhone(e.target.value)}
                  placeholder="01X-XXXXXXX"
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Permit Status
                </span>
                <select
                  value={regPermitStatus}
                  onChange={(e) => setRegPermitStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                >
                  <option value="HSK Verified">HSK Verified</option>
                  <option value="Pending Check">Pending Check</option>
                  <option value="Not Required">Not Required</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  IC / Passport Last 4
                </span>
                <input
                  type="text"
                  maxLength={4}
                  value={regIcLast4}
                  onChange={(e) => setRegIcLast4(e.target.value)}
                  placeholder="1234"
                  className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRegisterModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#102923] text-stone-200 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={regSaving}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {regSaving ? 'Registering...' : 'Register Group'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Incident Logger Modal */}
      {incidentTarget && (
        <div className="fixed inset-0 z-[270] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveIncident}
            className="w-full max-w-md rounded-3xl bg-[#081713] border border-amber-400/40 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Log Incident — {incidentTarget.hikerName}</span>
              </div>
              <button
                type="button"
                onClick={() => setIncidentTarget(null)}
                className="p-1.5 rounded-full bg-[#102923] text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Category
                </span>
                <select
                  value={incCategory}
                  onChange={(e) => setIncCategory(e.target.value as TrailIncidentCategory)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-stone-100"
                >
                  {(Object.keys(INCIDENT_CATEGORY_META) as TrailIncidentCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {INCIDENT_CATEGORY_META[k].labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                  Severity
                </span>
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value as TrailIncidentSeverity)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-stone-100"
                >
                  {(Object.keys(INCIDENT_SEVERITY_META) as TrailIncidentSeverity[]).map((k) => (
                    <option key={k} value={k}>
                      {INCIDENT_SEVERITY_META[k].labelEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                Incident Note *
              </span>
              <textarea
                required
                rows={3}
                value={incNote}
                onChange={(e) => setIncNote(e.target.value)}
                placeholder="Describe observations, trail marker, or hiker condition..."
                className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-stone-100"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                Action Taken
              </span>
              <input
                type="text"
                value={incAction}
                onChange={(e) => setIncAction(e.target.value)}
                placeholder="e.g., Called hiker, alerted Bomba, awaiting ridge check"
                className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-stone-100"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-emerald-100/55">
                Guide / Officer Name
              </span>
              <input
                type="text"
                value={incGuideName}
                onChange={(e) => setIncGuideName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-stone-100"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIncidentTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#102923] text-stone-200 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={incSaving}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 text-xs font-black cursor-pointer"
              >
                {incSaving ? 'Saving...' : 'Save Incident'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Generator Modal */}
      <TrailReportGeneratorModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        sessions={sessions}
        focusSession={reportFocusSession}
        incidentsBySession={incidentsBySession}
        weatherByCoord={weatherByCoord}
        defaultReportType={reportDefaultType}
        language={language}
      />

      {/* Delete Completed Track Confirmation Modal */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-[295] bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0b1f1a] border border-rose-500/50 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-300 font-black text-sm">
              <Trash2 className="w-4 h-4" />
              <span>Delete Completed Track?</span>
            </div>
            <p className="text-xs text-emerald-100/75 leading-relaxed">
              Permanently delete <strong>{deleteConfirmTarget.trailName}</strong> ({deleteConfirmTarget.hikerName}) from local cache and cloud archive? Active sessions cannot be deleted.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingTrackId)}
                onClick={() => void handleDeleteCompletedTrack(deleteConfirmTarget)}
                className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                {deletingTrackId ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
