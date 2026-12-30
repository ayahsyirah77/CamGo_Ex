import React, { useMemo } from 'react';
import { Mountain, TrendingUp } from 'lucide-react';
import { TrailRoute } from '../../data/trailsData';
import { Language } from '../../types';

export interface ElevationWaypoint {
  distanceKm: number;
  altitudeM: number;
  label?: string;
}

/**
 * Curated realistic elevation waypoint profiles for key Cameron Highlands trails,
 * supplementing TrailRoute.elevationProfile with higher-resolution climb segments.
 */
const SEEDED_ELEVATION_PROFILES: Record<string, ElevationWaypoint[]> = {
  'trail-14': [
    { distanceKm: 0, altitudeM: 1860, label: 'Mossy Gate' },
    { distanceKm: 0.7, altitudeM: 1965 },
    { distanceKm: 1.5, altitudeM: 1920, label: 'Mini Irau Saddle' },
    { distanceKm: 2.3, altitudeM: 2025, label: 'False Summit' },
    { distanceKm: 3.1, altitudeM: 2110, label: 'Gunung Irau Peak' },
    { distanceKm: 4.1, altitudeM: 2005 },
    { distanceKm: 5.1, altitudeM: 1945 },
    { distanceKm: 6.2, altitudeM: 1860 },
  ],
  'trail-1': [
    { distanceKm: 0, altitudeM: 1550, label: 'Water Tank' },
    { distanceKm: 0.8, altitudeM: 1640 },
    { distanceKm: 1.5, altitudeM: 1755 },
    { distanceKm: 2.2, altitudeM: 1885 },
    { distanceKm: 3.0, altitudeM: 1975 },
    { distanceKm: 3.8, altitudeM: 2032, label: 'Brinchang Summit' },
  ],
  'trail-4': [
    { distanceKm: 0, altitudeM: 1410, label: 'Parit Falls' },
    { distanceKm: 0.3, altitudeM: 1440 },
    { distanceKm: 0.6, altitudeM: 1465, label: 'Upper Loop' },
    { distanceKm: 0.9, altitudeM: 1435 },
    { distanceKm: 1.2, altitudeM: 1410 },
  ],
  'trail-9': [
    { distanceKm: 0, altitudeM: 1425, label: 'Robinson Entry' },
    { distanceKm: 0.6, altitudeM: 1455 },
    { distanceKm: 1.3, altitudeM: 1505 },
    { distanceKm: 2.1, altitudeM: 1545 },
    { distanceKm: 2.7, altitudeM: 1580, label: 'Upper Valley' },
    { distanceKm: 3.2, altitudeM: 1530 },
  ],
  'trail-10': [
    { distanceKm: 0, altitudeM: 1450, label: 'Jasar Start' },
    { distanceKm: 0.5, altitudeM: 1525 },
    { distanceKm: 1.1, altitudeM: 1620 },
    { distanceKm: 1.8, altitudeM: 1685 },
    { distanceKm: 2.4, altitudeM: 1696, label: 'Gunung Jasar' },
  ],
  'sungai-pauh': [
    { distanceKm: 0, altitudeM: 1430, label: 'Sg Pauh Camp' },
    { distanceKm: 0.7, altitudeM: 1510 },
    { distanceKm: 1.4, altitudeM: 1615 },
    { distanceKm: 2.1, altitudeM: 1695 },
    { distanceKm: 2.8, altitudeM: 1745 },
  ],
};

function resolveWaypoints(trail: TrailRoute): ElevationWaypoint[] {
  if (SEEDED_ELEVATION_PROFILES[trail.id]) {
    return SEEDED_ELEVATION_PROFILES[trail.id];
  }
  const lower = trail.name.toLowerCase();
  if (lower.includes('sungai pauh') || lower.includes('sg pauh')) {
    return SEEDED_ELEVATION_PROFILES['sungai-pauh'];
  }
  if (trail.elevationProfile && trail.elevationProfile.length >= 2) {
    return trail.elevationProfile.map((p) => ({
      distanceKm: p.distance,
      altitudeM: p.altitude,
    }));
  }
  return [
    { distanceKm: 0, altitudeM: Math.max(1200, trail.maxElevationM - 220) },
    { distanceKm: trail.distanceKm * 0.5, altitudeM: Math.max(1280, trail.maxElevationM - 90) },
    { distanceKm: trail.distanceKm, altitudeM: trail.maxElevationM },
  ];
}

export interface ElevationProfileBarProps {
  trail: TrailRoute;
  currentAltitudeM?: number | null;
  progressPct?: number | null; // 0..100
  language: Language;
  compact?: boolean;
}

export const ElevationProfileBar: React.FC<ElevationProfileBarProps> = ({
  trail,
  currentAltitudeM,
  progressPct,
  language,
  compact = false,
}) => {
  const isBm = language === 'bm';
  const waypoints = useMemo(() => resolveWaypoints(trail), [trail]);

  const stats = useMemo(() => {
    const alts = waypoints.map((w) => w.altitudeM);
    const minAlt = Math.min(...alts);
    const maxAlt = Math.max(...alts);
    const altRange = Math.max(20, maxAlt - minAlt);
    const totalDist = Math.max(0.1, waypoints[waypoints.length - 1].distanceKm);

    // Determine "You Are Here" progress fraction [0, 1]
    let fraction = 0;
    if (typeof progressPct === 'number' && Number.isFinite(progressPct)) {
      fraction = Math.max(0, Math.min(1, progressPct / 100));
    } else if (typeof currentAltitudeM === 'number' && Number.isFinite(currentAltitudeM)) {
      // Infer earliest climbing segment closest to live GPS altitude
      let bestIdx = 0;
      let bestDiff = Infinity;
      waypoints.forEach((wp, idx) => {
        const diff = Math.abs(wp.altitudeM - currentAltitudeM);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = idx;
        }
      });
      fraction = waypoints[bestIdx].distanceKm / totalDist;
    }

    const currentDist = fraction * totalDist;

    // Interpolate marker altitude
    let markerAlt = waypoints[0].altitudeM;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i];
      const b = waypoints[i + 1];
      if (currentDist >= a.distanceKm && currentDist <= b.distanceKm) {
        const segLen = Math.max(0.001, b.distanceKm - a.distanceKm);
        const t = (currentDist - a.distanceKm) / segLen;
        markerAlt = a.altitudeM + t * (b.altitudeM - a.altitudeM);
        break;
      }
    }

    // Remaining vertical gain & steepest upcoming climb segment
    let remainingGainM = 0;
    let steepestGainM = 0;
    let steepestGradePct = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i];
      const b = waypoints[i + 1];
      if (b.distanceKm <= currentDist) continue;
      const startAlt = a.distanceKm < currentDist ? markerAlt : a.altitudeM;
      const startDist = a.distanceKm < currentDist ? currentDist : a.distanceKm;
      const deltaAlt = b.altitudeM - startAlt;
      const deltaDistM = Math.max(10, (b.distanceKm - startDist) * 1000);
      if (deltaAlt > 0) {
        remainingGainM += deltaAlt;
        const gradePct = (deltaAlt / deltaDistM) * 100;
        if (gradePct > steepestGradePct) {
          steepestGradePct = gradePct;
          steepestGainM = deltaAlt;
        }
      }
    }

    return {
      minAlt,
      maxAlt,
      altRange,
      totalDist,
      fraction,
      markerAlt: Math.round(currentAltitudeM && Number.isFinite(currentAltitudeM) ? currentAltitudeM : markerAlt),
      remainingGainM: Math.round(remainingGainM),
      steepestGainM: Math.round(steepestGainM),
      steepestGradePct: Math.round(steepestGradePct),
    };
  }, [waypoints, currentAltitudeM, progressPct]);

  const width = 320;
  const height = compact ? 52 : 68;
  const padX = 8;
  const padTop = 10;
  const padBottom = 10;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const toX = (distKm: number) => padX + (distKm / stats.totalDist) * chartW;
  const toY = (altM: number) =>
    padTop + chartH - ((altM - stats.minAlt) / stats.altRange) * chartH;

  const linePoints = waypoints.map((w) => `${toX(w.distanceKm).toFixed(1)},${toY(w.altitudeM).toFixed(1)}`);
  const areaPath = `M ${toX(waypoints[0].distanceKm).toFixed(1)},${(height - padBottom).toFixed(1)} L ${linePoints.join(' L ')} L ${toX(waypoints[waypoints.length - 1].distanceKm).toFixed(1)},${(height - padBottom).toFixed(1)} Z`;
  const polylinePath = `M ${linePoints.join(' L ')}`;

  const markerX = padX + stats.fraction * chartW;
  const clampedMarkerAlt = Math.max(stats.minAlt, Math.min(stats.maxAlt, stats.markerAlt));
  const markerY = toY(clampedMarkerAlt);

  const climbLabel =
    stats.remainingGainM > 15
      ? stats.steepestGradePct >= 14
        ? isBm
          ? `+${stats.steepestGainM}m pendakian curam di hadapan`
          : `+${stats.steepestGainM}m steep climb ahead`
        : isBm
        ? `+${stats.remainingGainM}m baki pendakian`
        : `+${stats.remainingGainM}m remaining climb`
      : isBm
      ? 'Puncak dicapai / laluan menurun'
      : 'At peak / descending section';

  return (
    <div className="rounded-xl bg-[#091814] border border-[#1a3a31] px-3 py-2.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 font-bold text-emerald-300 uppercase tracking-wider min-w-0">
          <Mountain className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {isBm ? 'Profil Ketinggian & Cerun' : 'Elevation & Gradient'}
          </span>
        </div>
        <div className="flex items-center gap-1 font-mono font-bold text-amber-200 shrink-0">
          <TrendingUp className="w-3 h-3 text-amber-400" />
          <span>{climbLabel}</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`Elevation profile for ${trail.name}`}
      >
        <defs>
          <linearGradient id={`elevGrad-${trail.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={height - padBottom}
          x2={width - padX}
          y2={height - padBottom}
          stroke="#1d3f35"
          strokeWidth="1"
        />
        <path d={areaPath} fill={`url(#elevGrad-${trail.id})`} />
        <path
          d={polylinePath}
          fill="none"
          stroke="#34d399"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1={markerX}
          y1={padTop - 2}
          x2={markerX}
          y2={height - padBottom}
          stroke="#fbbf24"
          strokeWidth="1"
          strokeDasharray="2 2"
          opacity="0.7"
        />
        <circle cx={markerX} cy={markerY} r="7" fill="#fbbf24" opacity="0.22" />
        <circle cx={markerX} cy={markerY} r="3.8" fill="#fbbf24" stroke="#061411" strokeWidth="1.5" />
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono text-emerald-100/65">
        <span>0 km · {stats.minAlt}m</span>
        <span className="text-amber-300 font-bold">
          {isBm ? 'Anda' : 'You'}: {stats.markerAlt}m
        </span>
        <span>
          {stats.totalDist.toFixed(1)} km · {stats.maxAlt}m
        </span>
      </div>
    </div>
  );
};
