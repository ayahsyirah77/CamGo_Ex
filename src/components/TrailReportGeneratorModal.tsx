import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import {
  StoredTrailIncident,
  TrailSafetySession,
} from '../services/trailSafetyService';
import {
  INCIDENT_CATEGORY_META,
  TrailCoordWeather,
  buildWhatsAppRescueBrief,
  computeTrackMetrics,
  copyTextSafely,
  exportOperationsCsv,
  exportSessionCsv,
  formatDd,
  formatDms,
  formatDurationCompact,
  getSessionBattery,
  getSessionCoords,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import {
  SarExtendedSession,
  exportForestryManifestCsv,
  maskIcLast4,
} from '../utils/sarExport';
import { Language } from '../types';

export type TrailReportType = 'rescue' | 'individual' | 'operations' | 'manifest';

interface TrailReportGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: TrailSafetySession[];
  focusSession?: TrailSafetySession | null;
  incidentsBySession: Record<string, StoredTrailIncident[]>;
  weatherByCoord: Record<string, TrailCoordWeather>;
  defaultReportType?: TrailReportType;
  language: Language;
}

export const TrailReportGeneratorModal: React.FC<TrailReportGeneratorModalProps> = ({
  isOpen,
  onClose,
  sessions,
  focusSession,
  incidentsBySession,
  weatherByCoord,
  defaultReportType = 'rescue',
  language,
}) => {
  const [reportType, setReportType] = useState<TrailReportType>(
    focusSession ? defaultReportType : 'operations'
  );
  const [selectedId, setSelectedId] = useState<string>(
    focusSession?.id || sessions[0]?.id || ''
  );
  const [copiedWa, setCopiedWa] = useState(false);

  const targetSession = useMemo(() => {
    if (focusSession && selectedId === focusSession.id) return focusSession;
    return sessions.find((s) => s.id === selectedId) || focusSession || sessions[0] || null;
  }, [focusSession, sessions, selectedId]);

  const targetMetrics = useMemo(
    () => (targetSession ? computeTrackMetrics(targetSession) : null),
    [targetSession]
  );

  const targetWeather = useMemo(() => {
    if (!targetSession) return null;
    const { lat, lng } = getSessionCoords(targetSession);
    return weatherByCoord[`${lat.toFixed(2)}_${lng.toFixed(2)}`] || null;
  }, [targetSession, weatherByCoord]);

  const targetIncidents = targetSession ? incidentsBySession[targetSession.id] || [] : [];

  if (!isOpen) return null;

  const handleCopyWhatsApp = async () => {
    let text = '';
    if (reportType === 'operations') {
      const activeCount = sessions.length;
      const sosCount = sessions.filter((s) => s.status === 'sos').length;
      const lostCount = sessions.filter(
        (s) => getSignalHealthState(s).level === 'lost'
      ).length;
      const weakCount = sessions.filter(
        (s) => getSignalHealthState(s).level === 'weak'
      ).length;
      text = [
        `*CAMGO DAILY TRAIL OPERATIONS REPORT*`,
        `Generated: ${new Date().toLocaleString('en-MY')}`,
        `Active Groups: ${activeCount} | SOS: ${sosCount} | Signal Lost/Overdue: ${lostCount} | Weak: ${weakCount}`,
        ``,
        ...sessions.slice(0, 15).map((s) => {
          const h = getSignalHealthState(s);
          const c = getSessionCoords(s);
          const b = getSessionBattery(s);
          return `• ${s.hikerName} (${s.trailName}) — ${h.labelEn} (${h.ageTextEn}) | Bat: ${
            b ?? 'N/A'
          }% | ${formatDd(c.lat, c.lng, 5)}`;
        }),
      ].join('\n');
    } else if (targetSession && targetMetrics) {
      text = buildWhatsAppRescueBrief(
        targetSession,
        targetMetrics,
        targetWeather,
        targetIncidents
      );
    }

    if (text && (await copyTextSafely(text))) {
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2400);
    }
  };

  const handleDownloadCsv = () => {
    if (reportType === 'manifest') {
      exportForestryManifestCsv(sessions as SarExtendedSession[]);
    } else if (reportType === 'operations') {
      exportOperationsCsv(sessions);
    } else if (targetSession && targetMetrics) {
      exportSessionCsv(targetSession, targetMetrics, targetIncidents);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="trail-print-overlay fixed inset-0 z-[260] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl bg-[#07110d] border border-emerald-500/30 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print px-5 py-4 bg-stone-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">
                {language === 'bm'
                  ? 'Penjana Laporan Operasi & Menyelamat'
                  : 'Hike, Weather & Incident Report Generator'}
              </h3>
              <p className="text-[11px] text-stone-400">
                {language === 'bm'
                  ? 'Cetak PDF, salin ringkasan WhatsApp atau muat turun CSV'
                  : 'Print clean PDF, copy WhatsApp brief, or download raw CSV'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Report Selector Controls */}
        <div className="no-print px-5 py-3 bg-stone-900/70 border-b border-white/10 flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as TrailReportType)}
            className="px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100 font-semibold"
          >
            <option value="rescue">Active Rescue / Emergency Brief</option>
            <option value="individual">Individual Hike Summary / Post-Hike Log</option>
            <option value="operations">Daily / Shift Trail Operations Report</option>
            <option value="manifest">Forestry Manifest (HSK / Permit Check)</option>
          </select>

          {reportType !== 'operations' && reportType !== 'manifest' && sessions.length > 0 && (
            <select
              value={targetSession?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-stone-100 font-semibold max-w-[260px]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.hikerName} — {s.trailName}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Printable Report Preview Surface */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="trail-print-report rounded-2xl bg-stone-950/90 border border-white/10 p-5 space-y-4 text-xs text-stone-200">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                  CamGo Highland Trail Safety Operations
                </div>
                <h2 className="text-lg font-black text-white mt-0.5">
                  {reportType === 'rescue'
                    ? 'Active Rescue / Emergency Brief'
                    : reportType === 'individual'
                    ? 'Individual Hike Summary Log'
                    : reportType === 'manifest'
                    ? 'Forestry Department Manifest (HSK)'
                    : 'Daily / Shift Trail Operations Report'}
                </h2>
              </div>
              <div className="text-right font-mono text-[11px] text-stone-400">
                <div>Generated: {new Date().toLocaleString('en-MY')}</div>
                <div>Cameron Highlands, Pahang</div>
              </div>
            </div>

            {reportType === 'manifest' ? (
              <div className="space-y-3">
                <div className="text-[11px] text-emerald-200/80 bg-emerald-950/40 border border-emerald-500/30 rounded-xl px-3 py-2">
                  Active groups manifest for Jabatan Perhutanan / HSK checks. IC &amp; Passport values are masked to last 4 digits only.
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse font-mono text-[10px]">
                    <thead>
                      <tr className="border-b border-white/15 text-stone-400">
                        <th className="py-2 pr-2">Group Lead (Pax)</th>
                        <th className="py-2 pr-2">Trail</th>
                        <th className="py-2 pr-2">Entry / Exit</th>
                        <th className="py-2 pr-2">Permit Status</th>
                        <th className="py-2 pr-2">IC (Masked)</th>
                        <th className="py-2 pr-2">Emergency Contact</th>
                        <th className="py-2">Vehicle Plate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-stone-400 font-sans">
                            No active hiker groups to include in Forestry Manifest.
                          </td>
                        </tr>
                      ) : (
                        sessions.map((s) => {
                          const ext = s as SarExtendedSession;
                          const entryStr = s.startedAt
                            ? new Date(s.startedAt).toLocaleTimeString('en-MY', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—';
                          const exitStr = s.expectedReturnAt
                            ? new Date(s.expectedReturnAt).toLocaleTimeString('en-MY', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'ACTIVE';
                          const permitLabel =
                            ext.permitStatus ||
                            (/irau|siku|mossy/i.test(s.trailName || '')
                              ? 'HSK Req.'
                              : 'Check-In');
                          return (
                            <tr key={s.id} className="border-b border-white/5">
                              <td className="py-2 pr-2 font-sans font-bold text-white">
                                {s.hikerName} ({s.groupSize || 1})
                              </td>
                              <td className="py-2 pr-2 font-sans text-emerald-300">
                                {s.trailName}
                              </td>
                              <td className="py-2 pr-2 whitespace-nowrap">
                                {entryStr} → {exitStr}
                              </td>
                              <td className="py-2 pr-2 text-amber-200">{permitLabel}</td>
                              <td className="py-2 pr-2">
                                {ext.icMasked
                                  ? maskIcLast4(ext.icMasked)
                                  : maskIcLast4(ext.icNumber)}
                              </td>
                              <td className="py-2 pr-2">
                                {s.emergencyContactName || 'N/A'} (
                                {s.emergencyContactPhone || s.emergencyContact || 'N/A'})
                              </td>
                              <td className="py-2 text-stone-200">
                                {ext.vehiclePlate || '—'}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : reportType === 'operations' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-center">
                  <div className="p-3 rounded-xl bg-stone-900 border border-white/10">
                    <div className="text-[10px] text-stone-400">Active Groups</div>
                    <div className="text-xl font-black text-white">{sessions.length}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40">
                    <div className="text-[10px] text-rose-300">SOS</div>
                    <div className="text-xl font-black text-rose-200">
                      {sessions.filter((s) => s.status === 'sos').length}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40">
                    <div className="text-[10px] text-amber-300">Lost / Overdue</div>
                    <div className="text-xl font-black text-amber-200">
                      {sessions.filter((s) => getSignalHealthState(s).level === 'lost').length}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40">
                    <div className="text-[10px] text-emerald-300">Live</div>
                    <div className="text-xl font-black text-emerald-200">
                      {sessions.filter((s) => getSignalHealthState(s).level === 'live').length}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse font-mono text-[11px]">
                    <thead>
                      <tr className="border-b border-white/15 text-stone-400">
                        <th className="py-2 pr-2">Group Lead</th>
                        <th className="py-2 pr-2">Trail</th>
                        <th className="py-2 pr-2">Status</th>
                        <th className="py-2 pr-2">GPS (DD)</th>
                        <th className="py-2 pr-2">Bat</th>
                        <th className="py-2">Last Ping</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((s) => {
                        const h = getSignalHealthState(s);
                        const c = getSessionCoords(s);
                        const b = getSessionBattery(s);
                        return (
                          <tr key={s.id} className="border-b border-white/5">
                            <td className="py-2 pr-2 font-sans font-bold text-white">
                              {s.hikerName} ({s.groupSize || 1})
                            </td>
                            <td className="py-2 pr-2 font-sans text-emerald-300">{s.trailName}</td>
                            <td className="py-2 pr-2">{h.labelEn}</td>
                            <td className="py-2 pr-2 tabular-nums">{formatDd(c.lat, c.lng, 5)}</td>
                            <td className="py-2 pr-2">{b !== null ? `${b}%` : '—'}</td>
                            <td className="py-2">{h.ageTextEn}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : targetSession && targetMetrics ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-stone-900 border border-white/10 space-y-1">
                    <div className="text-[10px] font-mono uppercase text-stone-400">
                      Hiker / Group Details
                    </div>
                    <div className="text-sm font-black text-white">
                      {targetSession.hikerName} (Pax {targetSession.groupSize || 1})
                    </div>
                    <div className="text-emerald-300 font-semibold">{targetSession.trailName}</div>
                    <div className="font-mono text-[11px] text-stone-300">
                      Phone: {targetSession.hikerPhone || 'N/A'}
                    </div>
                    <div className="font-mono text-[11px] text-stone-300">
                      Emergency: {targetSession.emergencyContactName || 'N/A'} (
                      {targetSession.emergencyContactPhone || targetSession.emergencyContact || 'N/A'})
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-stone-900 border border-white/10 space-y-1 font-mono text-[11px]">
                    <div className="text-[10px] uppercase text-stone-400">
                      Last Known Coordinates
                    </div>
                    <div className="text-white font-bold">
                      DD: {formatDd(getSessionCoords(targetSession).lat, getSessionCoords(targetSession).lng)}
                    </div>
                    <div className="text-stone-300">
                      DMS: {formatDms(getSessionCoords(targetSession).lat, getSessionCoords(targetSession).lng)}
                    </div>
                    <div>Altitude: {Math.round(targetSession.currentAltitude || 1450)}m ASL</div>
                    <div>
                      Battery: {getSessionBattery(targetSession) ?? 'N/A'}%
                      {targetSession.survivalMode
                        ? ` (Survival${
                            targetSession.survivalModeAt
                              ? ` @ ${new Date(targetSession.survivalModeAt).toLocaleTimeString(
                                  'en-MY',
                                  { hour: '2-digit', minute: '2-digit' }
                                )}`
                              : ''
                          })`
                        : ''}{' '}
                      · Acc:{' '}
                      {targetSession.telemetry?.gpsAccuracy != null
                        ? `±${Math.round(targetSession.telemetry.gpsAccuracy)}m`
                        : 'N/A'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-center">
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-white/10">
                    <div className="text-[10px] text-stone-400">Distance</div>
                    <div className="text-sm font-black text-white">
                      {targetMetrics.totalDistanceKm.toFixed(2)} km
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-white/10">
                    <div className="text-[10px] text-stone-400">Elev Gain</div>
                    <div className="text-sm font-black text-amber-300">
                      +{targetMetrics.elevationGainM}m
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-white/10">
                    <div className="text-[10px] text-stone-400">Moving Time</div>
                    <div className="text-sm font-black text-emerald-300">
                      {formatDurationCompact(targetMetrics.movingTimeSec)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-stone-900 border border-white/10">
                    <div className="text-[10px] text-stone-400">Rest Time</div>
                    <div className="text-sm font-black text-teal-300">
                      {formatDurationCompact(targetMetrics.restTimeSec)}
                    </div>
                  </div>
                </div>

                {targetWeather && (
                  <div className="p-3 rounded-xl bg-stone-900 border border-white/10 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong>Weather:</strong> {targetWeather.conditionEn}, {targetWeather.tempC}°C
                      (Feels {targetWeather.feelsLikeC}°C)
                    </span>
                    <span>
                      Wind {targetWeather.windSpeedKmh} km/h {targetWeather.windCardinal} (Gusts{' '}
                      {targetWeather.windGustsKmh}) · Rain {targetWeather.rainProbabilityPct}% (
                      {targetWeather.precipitationMmH} mm/h)
                    </span>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                    Logged Incidents &amp; Guide Actions ({targetIncidents.length})
                  </div>
                  {targetIncidents.length === 0 ? (
                    <div className="text-[11px] text-stone-400 italic">
                      No manual incidents logged for this session.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {targetIncidents.map((inc) => (
                        <div
                          key={inc.id}
                          className="p-2.5 rounded-xl bg-stone-900 border border-white/10 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2 font-bold">
                            <span>
                              {INCIDENT_CATEGORY_META[inc.category]?.labelEn || inc.category} (
                              {inc.severity.toUpperCase()})
                            </span>
                            <span className="font-mono text-stone-400">
                              {new Date(inc.createdAt).toLocaleString('en-MY')}
                            </span>
                          </div>
                          <div className="text-stone-300 mt-0.5">{inc.note}</div>
                          {inc.actionTaken && (
                            <div className="text-emerald-300 font-mono text-[10px] mt-0.5">
                              Action: {inc.actionTaken} — {inc.guideName}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center text-stone-400 py-8">No active sessions available.</div>
            )}
          </div>
        </div>

        {/* Export Action Footer */}
        <div className="no-print px-5 py-3.5 bg-stone-950/95 border-t border-white/10 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => exportForestryManifestCsv(sessions as SarExtendedSession[])}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-teal-900/70 hover:bg-teal-800 border border-teal-400/40 text-xs font-bold text-teal-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Forestry Manifest</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-xs font-bold text-stone-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            {copiedWa ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedWa ? 'Copied Brief!' : 'Copy WhatsApp Brief'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black text-stone-950 flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Export PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
