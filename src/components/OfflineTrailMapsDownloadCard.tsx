import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  HardDriveDownload,
  Loader2,
  Map as MapIcon,
  Mountain,
} from 'lucide-react';
import { Language } from '../types';
import {
  ALL_TRAILS_BUNDLE_ID,
  OFFLINE_TRAILS_UPDATED_EVENT,
  SavedOfflineTrailPackage,
  downloadTrailOfflinePackage,
  estimateTrailOfflinePackage,
  getAllSavedOfflinePackagesFromIdb,
  getOfflineTrailCatalogOptions,
  isTrailSelectionSavedOffline,
  loadSavedOfflinePackagesMap,
} from '../services/offlineTrailCache';

interface OfflineTrailMapsDownloadCardProps {
  language: Language;
  defaultTrailId?: string;
  onDownloadComplete?: (record: SavedOfflineTrailPackage) => void;
}

export const OfflineTrailMapsDownloadCard: React.FC<
  OfflineTrailMapsDownloadCardProps
> = ({ language, defaultTrailId, onDownloadComplete }) => {
  const isBm = language === 'bm';
  const catalogOptions = useMemo(() => getOfflineTrailCatalogOptions(), []);

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (
      defaultTrailId &&
      catalogOptions.some((opt) => opt.id === defaultTrailId)
    ) {
      return defaultTrailId;
    }
    return ALL_TRAILS_BUNDLE_ID;
  });

  const [savedPackages, setSavedPackages] = useState<
    Record<string, SavedOfflineTrailPackage>
  >(() => loadSavedOfflinePackagesMap());
  const [isDownloading, setIsDownloading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getAllSavedOfflinePackagesFromIdb().then((merged) => {
      if (mounted) setSavedPackages(merged);
    });

    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<Record<string, SavedOfflineTrailPackage>>;
      if (custom?.detail) {
        setSavedPackages(custom.detail);
      } else {
        setSavedPackages(loadSavedOfflinePackagesMap());
      }
    };

    window.addEventListener(OFFLINE_TRAILS_UPDATED_EVENT, handleUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(OFFLINE_TRAILS_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  const estimate = useMemo(
    () => estimateTrailOfflinePackage(selectedId),
    [selectedId]
  );

  const isSavedOffline = useMemo(
    () => isTrailSelectionSavedOffline(selectedId, savedPackages),
    [selectedId, savedPackages]
  );

  const savedRecord =
    savedPackages[selectedId] ||
    (selectedId !== ALL_TRAILS_BUNDLE_ID
      ? savedPackages[ALL_TRAILS_BUNDLE_ID]
      : undefined);

  // Build normalized SVG polyline coordinates for elevation profile sparkline
  const elevationSvgPath = useMemo(() => {
    const pts = estimate.elevationSummary.points;
    if (!pts.length) return { line: '', area: '', min: 1400, max: 2100 };

    const width = 280;
    const height = 56;
    const padX = 6;
    const padY = 6;

    const minDist = pts[0].distance;
    const maxDist = Math.max(minDist + 0.1, pts[pts.length - 1].distance);
    const minAlt = estimate.elevationSummary.minAltitudeM - 35;
    const maxAlt = estimate.elevationSummary.maxAltitudeM + 35;
    const altRange = Math.max(40, maxAlt - minAlt);

    const mapped = pts.map((p) => {
      const x =
        padX +
        ((p.distance - minDist) / (maxDist - minDist)) * (width - padX * 2);
      const y =
        height -
        padY -
        ((p.altitude - minAlt) / altRange) * (height - padY * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const;
    });

    const line = mapped
      .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`)
      .join(' ');
    const lastX = mapped[mapped.length - 1][0];
    const firstX = mapped[0][0];
    const area = `${line} L ${lastX} ${height - padY} L ${firstX} ${
      height - padY
    } Z`;

    return {
      line,
      area,
      min: estimate.elevationSummary.minAltitudeM,
      max: estimate.elevationSummary.maxAltitudeM,
    };
  }, [estimate]);

  const handleDownload = async () => {
    if (isDownloading) return;
    setErrorMessage(null);
    setIsDownloading(true);
    setProgressPct(2);
    setStatusMessage(
      isBm ? 'Menyediakan pakej peta luar talian...' : 'Preparing offline trail map package...'
    );

    try {
      const record = await downloadTrailOfflinePackage(
        selectedId,
        (pct, status) => {
          setProgressPct(pct);
          setStatusMessage(status);
        }
      );
      setSavedPackages(loadSavedOfflinePackagesMap());
      onDownloadComplete?.(record);
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          (isBm
            ? 'Gagal menyimpan peta luar talian. Sila cuba lagi.'
            : 'Could not save offline trail package. Please try again.')
      );
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className="mt-3 p-3.5 sm:p-4 rounded-2xl bg-slate-950/85 border border-emerald-500/35 shadow-lg space-y-3"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 shrink-0">
            <HardDriveDownload className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-heading font-extrabold text-white leading-snug">
              {isBm
                ? 'Muat Turun Peta Denai Luar Talian'
                : 'Offline Trail Maps Download'}
            </h4>
            <p className="text-[11px] text-stone-400 leading-snug">
              {isBm
                ? 'Simpan jubin peta Leaflet & koordinat GPX/GeoJSON sebelum memasuki hutan tanpa isyarat.'
                : 'Cache Leaflet map tiles & GPX/GeoJSON coordinates into local storage before entering no-signal forest canopy.'}
            </p>
          </div>
        </div>

        {isSavedOffline && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-mono font-extrabold text-emerald-200 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Saved Offline ✓</span>
          </span>
        )}
      </div>

      {/* Trail Dropdown Selector */}
      <div className="space-y-1.5">
        <label
          htmlFor="camgo-offline-trail-select"
          className="block text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300"
        >
          {isBm ? 'Pilih Pakej Denai Cameron Highlands' : 'Select Cameron Highlands Trail Package'}
        </label>
        <select
          id="camgo-offline-trail-select"
          value={selectedId}
          disabled={isDownloading}
          onChange={(e) => {
            setSelectedId(e.target.value);
            setProgressPct(0);
            setStatusMessage('');
            setErrorMessage(null);
          }}
          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-xs sm:text-sm font-semibold text-white outline-none cursor-pointer transition-colors"
        >
          {catalogOptions.map((opt) => {
            const optSaved = isTrailSelectionSavedOffline(opt.id, savedPackages);
            return (
              <option key={opt.id} value={opt.id}>
                {opt.label}
                {optSaved ? ' ✓' : ''}
              </option>
            );
          })}
        </select>
      </div>

      {/* Package Size & Elevation Profile Summary */}
      <div className="rounded-xl bg-stone-900/90 border border-white/10 p-3 space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          <div className="p-2 rounded-lg bg-slate-950/75 border border-white/5">
            <div className="text-[9.5px] font-mono uppercase text-stone-400">
              {isBm ? 'Saiz Pakej' : 'Est. Size'}
            </div>
            <div className="text-xs sm:text-sm font-black text-emerald-300 tabular-nums">
              ~{estimate.formattedSize}
            </div>
            <div className="text-[9.5px] text-stone-500 font-mono tabular-nums">
              {estimate.tileCount} tiles + {Math.max(1, Math.round(estimate.geoJsonBytes / 1024))} KB GPX
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-950/75 border border-white/5">
            <div className="text-[9.5px] font-mono uppercase text-stone-400">
              {isBm ? 'Puncak Tertinggi' : 'Max Elevation'}
            </div>
            <div className="text-xs sm:text-sm font-black text-amber-300 tabular-nums">
              {estimate.elevationSummary.maxAltitudeM.toLocaleString()} m
            </div>
            <div className="text-[9.5px] text-stone-500 font-mono tabular-nums">
              Start {estimate.elevationSummary.startAltitudeM.toLocaleString()} m
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-950/75 border border-white/5">
            <div className="text-[9.5px] font-mono uppercase text-stone-400">
              {isBm ? 'Kenaikan' : 'Elev. Gain'}
            </div>
            <div className="text-xs sm:text-sm font-black text-sky-300 tabular-nums">
              +{estimate.elevationSummary.gainM.toLocaleString()} m
            </div>
            <div className="text-[9.5px] text-stone-500 font-mono tabular-nums">
              {estimate.elevationSummary.totalDistanceKm} km
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-950/75 border border-white/5">
            <div className="text-[9.5px] font-mono uppercase text-stone-400">
              {isBm ? 'Kesukaran' : 'Difficulty'}
            </div>
            <div className="text-xs sm:text-sm font-black text-white truncate">
              {estimate.difficultySummary}
            </div>
            <div className="text-[9.5px] text-stone-500 font-mono truncate">
              {estimate.estDurationSummary}
            </div>
          </div>
        </div>

        {/* Mini Elevation Profile Curve */}
        <div className="rounded-lg bg-slate-950/80 border border-white/5 px-2.5 py-2 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-stone-400">
            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
              <Mountain className="w-3 h-3" />
              <span>
                {isBm ? 'Profil Ketinggian' : 'Elevation Profile Summary'}
              </span>
            </span>
            <span className="tabular-nums">
              {elevationSvgPath.min}m → {elevationSvgPath.max}m ASL
            </span>
          </div>

          {elevationSvgPath.line && (
            <svg
              viewBox="0 0 280 56"
              className="w-full h-11 overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="camgoOfflineElevGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path
                d={elevationSvgPath.area}
                fill="url(#camgoOfflineElevGrad)"
              />
              <path
                d={elevationSvgPath.line}
                fill="none"
                stroke="#34d399"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </div>
      </div>

      {/* Progress Bar (Visible during or right after download) */}
      {(isDownloading || progressPct > 0) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-emerald-200 truncate">{statusMessage}</span>
            <span className="text-emerald-300 font-bold tabular-nums shrink-0">
              {progressPct}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
            />
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-[11px] text-rose-200">
          {errorMessage}
        </div>
      )}

      {/* Download Button + Saved Meta */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={handleDownload}
          disabled={isDownloading}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white font-bold text-xs shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
        >
          {isDownloading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>
                {isBm ? `Menyimpan... ${progressPct}%` : `Caching Offline... ${progressPct}%`}
              </span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4 shrink-0" />
              <span>
                {isSavedOffline
                  ? isBm
                    ? 'Kemaskini Peta & GeoJSON Luar Talian'
                    : 'Re-Sync Offline Map & GeoJSON'
                  : isBm
                  ? 'Muat Turun Peta & GeoJSON Luar Talian'
                  : 'Download Offline Map & GeoJSON'}
              </span>
            </>
          )}
        </button>

        {savedRecord && (
          <div className="flex items-center gap-1.5 text-[10px] font-mono text-stone-400">
            <MapIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              {savedRecord.cachedTileCount > 0
                ? `${savedRecord.cachedTileCount} tiles + GeoJSON stored`
                : 'GeoJSON & GPX stored offline'}{' '}
              ({new Date(savedRecord.downloadedAt).toLocaleDateString('en-MY')})
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
