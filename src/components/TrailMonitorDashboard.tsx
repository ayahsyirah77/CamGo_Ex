import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  BatteryWarning,
  Check,
  ChevronDown,
  ClipboardList,
  CloudRain,
  Copy,
  ExternalLink,
  FileText,
  Grid2x2,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Siren,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { UserProfile } from '../services/firebase';
import {
  StoredTrailIncident,
  TrailSafetySession,
  addTrailIncident,
  markRescueDispatched,
  subscribeTrailIncidents,
} from '../services/trailSafetyService';
import {
  INCIDENT_CATEGORY_META,
  INCIDENT_SEVERITY_META,
  TrailCoordWeather,
  TrailIncidentCategory,
  TrailIncidentSeverity,
  buildWhatsAppGroupLeadUrl,
  copyTextSafely,
  fetchCoordWeather,
  formatDd,
  formatDms,
  getSessionBattery,
  getSessionCoords,
  getSessionUrgencyRank,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import { TrailMonitorMapPane } from './TrailMonitorMapPane';
import {
  TrailReportGeneratorModal,
  TrailReportType,
} from './TrailReportGeneratorModal';
import { Language } from '../types';

type MonitorViewMode = 'overview' | 'focus' | 'split';
type StatusFilter = 'all' | 'sos' | 'lost' | 'weak' | 'resting' | 'low_battery' | 'live';

interface TrailMonitorDashboardProps {
  currentUser: UserProfile | null;
  language: Language;
  embedded?: boolean;
  onExit?: () => void;
  onOpenStandaloneTracker?: (sessionId: string) => void;
}

export const TrailMonitorDashboard: React.FC<TrailMonitorDashboardProps> = ({
  currentUser,
  language,
  embedded = false,
  onExit,
  onOpenStandaloneTracker,
}) => {
  const isAuthorized = currentUser?.role === 'admin' || currentUser?.role === 'guide';

  const [sessions, setSessions] = useState<TrailSafetySession[]>([]);
  const [incidentsBySession, setIncidentsBySession] = useState<
    Record<string, StoredTrailIncident[]>
  >({});
  const [weatherByCoord, setWeatherByCoord] = useState<Record<string, TrailCoordWeather>>({});
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [viewMode, setViewMode] = useState<MonitorViewMode>('overview');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedTrailFilter, setSelectedTrailFilter] = useState<string>('all');
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);
  const [trailDropdownOpen, setTrailDropdownOpen] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyRescueId, setBusyRescueId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Incident Logger Modal state
  const [incidentTarget, setIncidentTarget] = useState<TrailSafetySession | null>(null);
  const [incCategory, setIncCategory] = useState<TrailIncidentCategory>('note');
  const [incSeverity, setIncSeverity] = useState<TrailIncidentSeverity>('medium');
  const [incNote, setIncNote] = useState('');
  const [incAction, setIncAction] = useState('');
  const [incGuideName, setIncGuideName] = useState(
    currentUser?.displayName || currentUser?.fullName || 'Jungle Guide'
  );
  const [incSaving, setIncSaving] = useState(false);

  // Report Generator Modal state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportFocusSession, setReportFocusSession] = useState<TrailSafetySession | null>(null);
  const [reportDefaultType, setReportDefaultType] = useState<TrailReportType>('rescue');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Real-time Firestore listener (strictly authorized to admin / guide)
  useEffect(() => {
    if (!isAuthorized || !db) {
      setLoading(false);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'safety_sessions'),
      (snap) => {
        const active = snap.docs
          .map((d) => ({ ...(d.data() as TrailSafetySession), id: d.id }))
          .filter((s) => s && s.status !== 'completed' && s.isActive !== false);
        setSessions(active);
        setLoading(false);
      },
      (err) => {
        console.warn('[TrailMonitorDashboard] Firestore listener notice:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [isAuthorized]);

  // Subscribe to incidents for active sessions (capped to first 12 urgent sessions for quota efficiency)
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

  // Fetch cached Open-Meteo weather per unique ~1km grid cell
  const refreshAllWeather = async (force = false) => {
    const uniqueCoords = new Map<string, { lat: number; lng: number }>();
    if (sessions.length === 0) {
      uniqueCoords.set('4.47_101.38', { lat: 4.472, lng: 101.377 });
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
    const id = window.setInterval(() => void refreshAllWeather(false), 12 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [isAuthorized, sessions.length]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Group active sessions by trail for the Command Switcher Dropdown
  const groupedByTrail = useMemo(() => {
    const map = new Map<string, TrailSafetySession[]>();
    sessions.forEach((s) => {
      const key = s.trailName || 'Unnamed Trail';
      const arr = map.get(key) || [];
      arr.push(s);
      map.set(key, arr);
    });
    return Array.from(map.entries()).map(([trailName, list]) => {
      const sorted = list
        .slice()
        .sort((a, b) => getSessionUrgencyRank(a, nowMs) - getSessionUrgencyRank(b, nowMs));
      const worstHealth = sorted[0] ? getSignalHealthState(sorted[0], nowMs).level : 'live';
      return { trailName, sessions: sorted, worstHealth };
    });
  }, [sessions, nowMs]);

  const summary = useMemo(() => {
    let sos = 0;
    let lost = 0;
    let weak = 0;
    let resting = 0;
    let lowBat = 0;
    let live = 0;
    sessions.forEach((s) => {
      const h = getSignalHealthState(s, nowMs);
      const b = getSessionBattery(s);
      if (
        s.status === 'sos' ||
        s.emergencyStatus === 'AUTO_FALL' ||
        s.emergencyStatus === 'AUTO_IMMOBILIZED'
      ) {
        sos += 1;
      }
      if (h.level === 'lost') lost += 1;
      if (h.level === 'weak') weak += 1;
      if (s.status === 'resting') resting += 1;
      if (h.level === 'live' && s.status !== 'resting') live += 1;
      if ((b !== null && b < 20) || s.survivalMode) lowBat += 1;
    });
    const weatherValues = Object.values(weatherByCoord);
    const hazardWeather = weatherValues.find((w) => w.hasHazardWarning) || null;
    const avgTemp =
      weatherValues.length > 0
        ? Math.round(weatherValues.reduce((sum, w) => sum + w.tempC, 0) / weatherValues.length)
        : null;
    return { total: sessions.length, sos, lost, weak, resting, lowBat, live, hazardWeather, avgTemp };
  }, [sessions, weatherByCoord, nowMs]);

  const filteredSessions = useMemo(() => {
    return sessions
      .filter((s) => {
        if (selectedTrailFilter !== 'all' && s.trailName !== selectedTrailFilter) return false;
        if (statusFilter === 'all') return true;
        const h = getSignalHealthState(s, nowMs);
        const b = getSessionBattery(s);
        if (statusFilter === 'sos') {
          return (
            s.status === 'sos' ||
            s.emergencyStatus === 'AUTO_FALL' ||
            s.emergencyStatus === 'AUTO_IMMOBILIZED'
          );
        }
        if (statusFilter === 'lost') return h.level === 'lost';
        if (statusFilter === 'weak') return h.level === 'weak';
        if (statusFilter === 'resting') return s.status === 'resting';
        if (statusFilter === 'low_battery') return (b !== null && b < 20) || Boolean(s.survivalMode);
        if (statusFilter === 'live') return h.level === 'live' && s.status !== 'resting';
        return true;
      })
      .sort((a, b) => getSessionUrgencyRank(a, nowMs) - getSessionUrgencyRank(b, nowMs));
  }, [sessions, selectedTrailFilter, statusFilter, nowMs]);

  const focusedSession = useMemo(() => {
    if (focusedSessionId) {
      const match = sessions.find((s) => s.id === focusedSessionId);
      if (match) return match;
    }
    return filteredSessions[0] || sessions[0] || null;
  }, [focusedSessionId, filteredSessions, sessions]);

  const handleCopyGps = async (sess: TrailSafetySession) => {
    const { lat, lng } = getSessionCoords(sess);
    const text = `DD: ${formatDd(lat, lng)}\nDMS: ${formatDms(lat, lng)}\nMaps: https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
    if (await copyTextSafely(text)) {
      setCopiedId(sess.id);
      showToast(`Copied DD & DMS GPS for ${sess.hikerName}`);
      window.setTimeout(() => setCopiedId(null), 2200);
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

  // Unauthorized fallback
  if (!isAuthorized) {
    return (
      <div
        className={`${
          embedded ? 'p-8 rounded-3xl' : 'min-h-screen'
        } bg-[#06100c] text-stone-100 flex items-center justify-center p-6`}
      >
        <div className="max-w-md w-full p-6 rounded-3xl bg-stone-900 border border-rose-500/40 text-center space-y-3">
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

  return (
    <div
      className={`${
        embedded ? 'rounded-3xl border border-white/10 overflow-hidden' : 'min-h-screen'
      } bg-[#06100c] text-stone-100 flex flex-col`}
    >
      {/* Top Command Header */}
      <header className="px-4 sm:px-6 py-3.5 bg-[#081510]/95 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <Navigation className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black text-white flex items-center gap-2 flex-wrap">
              <span>
                {language === 'bm'
                  ? 'Pusat Pemantauan Laluan Hutan'
                  : 'Highland Trail Monitor Command'}
              </span>
              {summary.sos > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono animate-pulse">
                  {summary.sos} SOS
                </span>
              )}
              {isOffline && (
                <span className="px-2 py-0.5 rounded-full bg-amber-600/30 border border-amber-400/50 text-amber-200 text-[10px] font-mono">
                  OFFLINE
                </span>
              )}
            </h1>
            <p className="text-[11px] text-stone-400">
              {language === 'bm'
                ? 'Telemetri langsung, pengawasan isyarat, cuaca & tindak balas kecemasan'
                : 'Live hiker telemetry, signal health, ridge weather & rescue dispatch'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void refreshAllWeather(true)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-sky-300" />
            <span>{summary.avgTemp !== null ? `${summary.avgTemp}°C` : 'Weather'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setReportFocusSession(null);
              setReportDefaultType('operations');
              setReportModalOpen(true);
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{language === 'bm' ? 'Laporan Syif' : 'Ops Report'}</span>
          </button>
          {onExit && !embedded && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[36px] min-w-[36px] rounded-full bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <div className="p-4 sm:p-5 space-y-4 flex-1">
        {/* Weather Alert Banner if hazard detected */}
        {summary.hazardWeather && (
          <div className="px-4 py-2.5 rounded-2xl bg-amber-950/70 border border-amber-400/50 text-amber-100 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-bold">
              <CloudRain className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                {summary.hazardWeather.hasThunderstormWarning
                  ? 'Thunderstorm alert on Cameron Highlands ridges'
                  : summary.hazardWeather.hasHeavyRainWarning
                  ? `Heavy rain alert (${summary.hazardWeather.precipitationMmH} mm/h)`
                  : `High wind gusts (${summary.hazardWeather.windGustsKmh} km/h)`}
              </span>
            </span>
            <span className="font-mono text-[11px] flex items-center gap-1 text-amber-200">
              <Wind className="w-3.5 h-3.5" />
              {summary.hazardWeather.windSpeedKmh} km/h {summary.hazardWeather.windCardinal}
            </span>
          </div>
        )}

        {/* Command Switcher Bar: Grouped Trail Dropdown + Map Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Grouped-by-Trail Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setTrailDropdownOpen((v) => !v)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-xs font-bold text-white flex items-center gap-2 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span className="max-w-[200px] truncate">
                {selectedTrailFilter === 'all'
                  ? `All Trails (${summary.total} active)`
                  : selectedTrailFilter}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
            </button>
            {trailDropdownOpen && (
              <div className="absolute left-0 mt-1.5 z-40 w-72 max-h-80 overflow-y-auto rounded-2xl bg-[#081510] border border-white/15 shadow-2xl p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTrailFilter('all');
                    setTrailDropdownOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between cursor-pointer ${
                    selectedTrailFilter === 'all'
                      ? 'bg-emerald-600/25 text-emerald-200'
                      : 'text-stone-200 hover:bg-white/5'
                  }`}
                >
                  <span>All Active Trails</span>
                  <span className="font-mono text-[10px]">{summary.total}</span>
                </button>
                {groupedByTrail.map((group) => {
                  const dot =
                    group.worstHealth === 'lost'
                      ? 'bg-rose-400'
                      : group.worstHealth === 'weak'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400';
                  return (
                    <div key={group.trailName} className="pt-1 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTrailFilter(group.trailName);
                          setTrailDropdownOpen(false);
                        }}
                        className="w-full px-3 py-1.5 rounded-lg text-left text-xs font-bold text-white hover:bg-white/5 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span className={`w-2 h-2 rounded-full ${dot} shrink-0`} />
                          <span className="truncate">{group.trailName}</span>
                        </span>
                        <span className="font-mono text-[10px] text-stone-400 shrink-0">
                          {group.sessions.length}
                        </span>
                      </button>
                      <div className="pl-5 space-y-0.5 mt-0.5">
                        {group.sessions.map((s) => {
                          const sh = getSignalHealthState(s, nowMs);
                          const sDot =
                            sh.level === 'lost'
                              ? 'bg-rose-400'
                              : sh.level === 'weak'
                              ? 'bg-amber-400'
                              : 'bg-emerald-400';
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setFocusedSessionId(s.id);
                                setViewMode('focus');
                                setTrailDropdownOpen(false);
                              }}
                              className="w-full px-2 py-1 rounded-md text-left text-[11px] text-stone-300 hover:bg-white/5 hover:text-white flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <span className={`w-1.5 h-1.5 rounded-full ${sDot}`} />
                                <span className="truncate">{s.hikerName}</span>
                              </span>
                              <span className="font-mono text-[10px] text-stone-400">
                                {sh.ageTextEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Map Mode Toggle */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-900 border border-white/10 text-xs">
            {(
              [
                { key: 'overview', label: 'All Trails', icon: MapIcon },
                { key: 'focus', label: 'Single Focus', icon: MapPin },
                { key: 'split', label: 'Split 2×2', icon: Grid2x2 },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setViewMode(opt.key)}
                  className={`min-h-[34px] px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === opt.key
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Filter Pills + Summary Counters */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          {(
            [
              { key: 'all', label: `All (${summary.total})`, active: 'bg-stone-100 text-stone-950' },
              { key: 'sos', label: `SOS (${summary.sos})`, active: 'bg-rose-600 text-white' },
              { key: 'lost', label: `Lost / Overdue (${summary.lost})`, active: 'bg-rose-500/80 text-white' },
              { key: 'weak', label: `Weak (${summary.weak})`, active: 'bg-amber-500 text-stone-950' },
              { key: 'resting', label: `Resting (${summary.resting})`, active: 'bg-teal-500 text-stone-950' },
              { key: 'low_battery', label: `Low Bat <20% (${summary.lowBat})`, active: 'bg-orange-500 text-stone-950' },
              { key: 'live', label: `Live (${summary.live})`, active: 'bg-emerald-500 text-stone-950' },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`min-h-[34px] px-3 py-1 rounded-full font-bold border transition-colors cursor-pointer ${
                statusFilter === f.key
                  ? `${f.active} border-transparent`
                  : 'bg-stone-900/90 text-stone-300 border-white/10 hover:border-white/25'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Map Display Area */}
        {loading ? (
          <div className="h-[340px] rounded-2xl bg-stone-900/80 border border-white/10 flex items-center justify-center text-xs text-stone-400">
            Loading live trail sessions...
          </div>
        ) : viewMode === 'split' ? (
          filteredSessions.length === 0 ? (
            <div className="p-8 rounded-2xl bg-stone-900/70 border border-white/10 text-center text-xs text-stone-400">
              No active trail groups match the current filter.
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
              sessions={viewMode === 'focus' && focusedSession ? [focusedSession] : filteredSessions}
              selectedSessionId={focusedSession?.id || null}
              onSelectSession={(id) => setFocusedSessionId(id)}
              weatherByCoord={weatherByCoord}
              language={language}
              nowMs={nowMs}
            />
          </div>
        )}

        {/* Sortable Urgency-Ordered Hiker Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredSessions.length === 0 ? (
            <div className="col-span-full p-6 rounded-2xl bg-stone-900/70 border border-white/10 text-center text-xs text-stone-400">
              No active hiker groups on this filter at the moment.
            </div>
          ) : (
            filteredSessions.map((sess) => {
              const health = getSignalHealthState(sess, nowMs);
              const { lat, lng } = getSessionCoords(sess);
              const bat = getSessionBattery(sess);
              const mapsUrl = `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
              const waUrl = buildWhatsAppGroupLeadUrl(sess);
              const incCount = incidentsBySession[sess.id]?.length || 0;
              const isAlert = health.level === 'lost' || sess.status === 'sos';

              return (
                <div
                  key={sess.id}
                  className={`p-4 rounded-2xl border space-y-2.5 ${
                    isAlert
                      ? 'bg-rose-950/45 border-rose-500/70'
                      : health.level === 'weak'
                      ? 'bg-amber-950/25 border-amber-500/45'
                      : 'bg-stone-900/90 border-white/10'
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
                      {(bat !== null || sess.survivalMode) && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border inline-flex items-center gap-0.5 ${
                            bat !== null && bat <= 10
                              ? 'bg-red-600 text-white border-red-300 animate-pulse'
                              : (bat !== null && bat < 20) || sess.survivalMode
                              ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                              : 'bg-stone-950 text-stone-300 border-white/10'
                          }`}
                        >
                          {((bat !== null && bat < 20) || sess.survivalMode) && (
                            <BatteryWarning className="w-3 h-3" />
                          )}
                          {bat !== null ? `${bat}%` : 'OLED'}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black uppercase border ${
                          health.level === 'lost'
                            ? 'bg-rose-600 text-white border-rose-300 animate-pulse'
                            : sess.status === 'resting'
                            ? 'bg-teal-500/25 text-teal-200 border-teal-400/60'
                            : health.level === 'weak'
                            ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                            : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        }`}
                      >
                        {language === 'bm' ? health.labelBm : health.labelEn}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono text-stone-300 space-y-0.5 tabular-nums">
                    <div>
                      DD: {formatDd(lat, lng)} · {health.ageTextEn}
                    </div>
                    <div className="text-stone-400">
                      DMS: {formatDms(lat, lng)} · Alt {Math.round(sess.currentAltitude || 1450)}m
                    </div>
                    <div className="text-stone-400">
                      Emergency: {sess.emergencyContactName || 'N/A'} (
                      {sess.emergencyContactPhone || sess.emergencyContact || 'N/A'}) ·{' '}
                      {sess.breadcrumbs?.length || 0} pts
                      {incCount > 0 ? ` · ${incCount} incidents` : ''}
                    </div>
                  </div>

                  {/* Rescue Pin-Drop Action Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => void handleCopyGps(sess)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === sess.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === sess.id ? 'Copied' : 'DD/DMS'}</span>
                    </button>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-sky-700/80 hover:bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Maps</span>
                    </a>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleRescueDispatch(sess)}
                      disabled={busyRescueId === sess.id}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Siren className="w-3 h-3" />
                      <span>Rescue</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncidentTarget(sess)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 border border-amber-400/40 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ClipboardList className="w-3 h-3" />
                      <span>Incident</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReportFocusSession(sess);
                        setReportDefaultType('rescue');
                        setReportModalOpen(true);
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Report</span>
                    </button>
                    {onOpenStandaloneTracker && (
                      <button
                        type="button"
                        onClick={() => onOpenStandaloneTracker(sess.id)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-bold cursor-pointer"
                      >
                        Live View
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleMarkSafe(sess)}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-white/10 text-stone-300 text-[11px] font-bold cursor-pointer ml-auto"
                    >
                      Mark Safe
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[280] px-4 py-2 rounded-2xl bg-emerald-950 border border-emerald-400/50 text-emerald-100 text-xs font-bold shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Incident Logger Modal */}
      {incidentTarget && (
        <div className="fixed inset-0 z-[270] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveIncident}
            className="w-full max-w-md rounded-3xl bg-[#07110d] border border-amber-400/40 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-black text-white">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Log Incident — {incidentTarget.hikerName}</span>
              </div>
              <button
                type="button"
                onClick={() => setIncidentTarget(null)}
                className="p-1.5 rounded-full bg-stone-800 text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-stone-400">Category</span>
                <select
                  value={incCategory}
                  onChange={(e) => setIncCategory(e.target.value as TrailIncidentCategory)}
                  className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100"
                >
                  {(Object.keys(INCIDENT_CATEGORY_META) as TrailIncidentCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {INCIDENT_CATEGORY_META[k].labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-mono uppercase text-stone-400">Severity</span>
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value as TrailIncidentSeverity)}
                  className="w-full px-2.5 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100"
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
              <span className="text-[10px] font-mono uppercase text-stone-400">Incident Note *</span>
              <textarea
                required
                rows={3}
                value={incNote}
                onChange={(e) => setIncNote(e.target.value)}
                placeholder="Describe observations, trail marker, or hiker condition..."
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-stone-400">Action Taken</span>
              <input
                type="text"
                value={incAction}
                onChange={(e) => setIncAction(e.target.value)}
                placeholder="e.g., Called hiker, alerted Bomba, awaiting ridge check"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[10px] font-mono uppercase text-stone-400">Guide / Officer Name</span>
              <input
                type="text"
                value={incGuideName}
                onChange={(e) => setIncGuideName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIncidentTarget(null)}
                className="px-4 py-2 rounded-xl bg-stone-800 text-stone-200 text-xs font-bold cursor-pointer"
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
    </div>
  );
};
