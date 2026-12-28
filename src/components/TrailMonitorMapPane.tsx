import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { BatteryWarning, CloudRain, Layers, Maximize2, Wind } from 'lucide-react';
import { CAMERON_TRAILS } from '../data/trailsData';
import { TrailSafetySession } from '../services/trailSafetyService';
import {
  MapLayerType,
  TrailCoordWeather,
  computeTrackMetrics,
  formatDms,
  formatDurationCompact,
  getSessionBattery,
  getSessionCoords,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import { Language } from '../types';

interface TrailMonitorMapPaneProps {
  sessions: TrailSafetySession[];
  selectedSessionId?: string | null;
  onSelectSession?: (sessionId: string) => void;
  onExpandFocus?: (sessionId: string) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  defaultLayer?: MapLayerType;
  weatherByCoord?: Record<string, TrailCoordWeather>;
  language: Language;
  nowMs: number;
}

const LAYER_LABELS: Record<MapLayerType, { en: string; bm: string }> = {
  topo: { en: 'Topo', bm: 'Topo' },
  satellite: { en: 'Sat', bm: 'Satelit' },
  hsk: { en: 'HSK', bm: 'HSK' },
  weather: { en: 'Wind', bm: 'Angin' },
};

export const TrailMonitorMapPane: React.FC<TrailMonitorMapPaneProps> = ({
  sessions,
  selectedSessionId,
  onSelectSession,
  onExpandFocus,
  title,
  subtitle,
  compact = false,
  defaultLayer = 'topo',
  weatherByCoord = {},
  language,
  nowMs,
}) => {
  const [layer, setLayer] = useState<MapLayerType>(defaultLayer);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFitRef = useRef(false);

  const primarySession = sessions.length === 1 ? sessions[0] : null;
  const primaryHealth = primarySession ? getSignalHealthState(primarySession, nowMs) : null;
  const primaryBat = primarySession ? getSessionBattery(primarySession) : null;
  const primaryCoords = primarySession ? getSessionCoords(primarySession) : null;
  const primaryWeather = primaryCoords
    ? weatherByCoord[`${primaryCoords.lat.toFixed(2)}_${primaryCoords.lng.toFixed(2)}`]
    : undefined;

  // Mount Leaflet instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [4.492, 101.388],
      zoom: compact ? 13 : 12,
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 180);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      baseTileRef.current = null;
      overlayGroupRef.current = null;
      hasFitRef.current = false;
    };
  }, [compact]);

  // Swap base tile layer based on selected layer mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseTileRef.current) {
      baseTileRef.current.remove();
      baseTileRef.current = null;
    }

    let tileUrl = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
    let attribution = '© OpenTopoMap';
    let maxZoom = 17;

    if (layer === 'satellite') {
      tileUrl =
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      attribution = '© Esri World Imagery';
      maxZoom = 18;
    } else if (layer === 'hsk' || layer === 'weather') {
      tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      attribution = '© OpenStreetMap';
      maxZoom = 18;
    }

    baseTileRef.current = L.tileLayer(tileUrl, { attribution, maxZoom }).addTo(map);
  }, [layer]);

  // Render trails, animated breadcrumbs, gap segments, weather hazard rings, and hiker markers
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    // Draw Cameron Highlands HSK / MGP reference trails (stronger when HSK layer active)
    const showAllTrails = layer === 'hsk' || sessions.length > 1;
    CAMERON_TRAILS.forEach((trail) => {
      const matchesActive = sessions.some((s) => s.trailId === trail.id);
      if (!showAllTrails && !matchesActive) return;
      if (trail.coordinates.length > 1) {
        L.polyline(trail.coordinates, {
          color: layer === 'hsk' ? '#34d399' : trail.color || '#10b981',
          weight: layer === 'hsk' ? (matchesActive ? 5 : 3.5) : 3,
          opacity: layer === 'hsk' ? 0.92 : matchesActive ? 0.72 : 0.35,
          dashArray: layer === 'hsk' ? undefined : '4 6',
        })
          .bindTooltip(`${trail.name} (${trail.difficulty})`, { sticky: true })
          .addTo(group);
      }
    });

    sessions.forEach((sess) => {
      const health = getSignalHealthState(sess, nowMs);
      const { lat, lng } = getSessionCoords(sess);
      const bat = getSessionBattery(sess);
      const metrics = computeTrackMetrics(sess, nowMs);
      const isSelected = selectedSessionId === sess.id;

      const pinColor =
        health.level === 'lost'
          ? '#f43f5e'
          : health.level === 'weak'
          ? '#f59e0b'
          : health.level === 'completed'
          ? '#6ee7b7'
          : '#10b981';

      // Weather overlay radar/hazard ring if Weather layer active
      const wx = weatherByCoord[`${lat.toFixed(2)}_${lng.toFixed(2)}`];
      if (layer === 'weather' && wx) {
        L.circle([lat, lng], {
          radius: wx.hasHazardWarning ? 900 : 600,
          color: wx.hasHazardWarning ? '#f59e0b' : '#38bdf8',
          weight: 2,
          dashArray: wx.hasHazardWarning ? '6 4' : undefined,
          fillColor: wx.hasHazardWarning ? '#f59e0b' : '#38bdf8',
          fillOpacity: wx.hasHazardWarning ? 0.22 : 0.12,
        })
          .bindTooltip(
            `${wx.conditionEn} · ${wx.tempC}°C · Wind ${wx.windSpeedKmh} km/h ${wx.windCardinal} · Rain ${wx.rainProbabilityPct}%`,
            { sticky: true }
          )
          .addTo(group);
      }

      // Draw animated breadcrumb segments & signal gap lines
      metrics.segments.forEach((seg) => {
        if (seg.points.length < 2) return;
        if (seg.isGap) {
          L.polyline(seg.points, {
            color: health.level === 'lost' ? '#f43f5e' : '#f59e0b',
            weight: 3,
            opacity: 0.9,
            dashArray: '7 7',
          })
            .bindTooltip(`Gap (${formatDurationCompact(seg.gapSeconds)})`, { sticky: true })
            .addTo(group);
        } else {
          L.polyline(seg.points, {
            color: pinColor,
            weight: isSelected ? 4.5 : 3.5,
            opacity: 0.9,
          }).addTo(group);
          L.polyline(seg.points, {
            color: '#ecfdf5',
            weight: 2,
            opacity: 0.85,
            dashArray: '5 11',
            className: 'trail-breadcrumb-flow',
          }).addTo(group);
        }
        seg.points.forEach((p) => boundsPoints.push(p));
      });

      // Accuracy circle
      const acc =
        typeof sess.telemetry?.gpsAccuracy === 'number'
          ? Math.max(10, Math.round(sess.telemetry.gpsAccuracy))
          : 25;
      L.circle([lat, lng], {
        radius: acc,
        color: pinColor,
        weight: 1.5,
        opacity: 0.7,
        fillColor: pinColor,
        fillOpacity: 0.15,
      }).addTo(group);

      // Pulsing marker
      const size = isSelected ? 28 : 22;
      const icon = L.divIcon({
        className: 'trail-monitor-pin',
        html: `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:${pinColor};opacity:${
          health.level === 'lost' ? 0.55 : 0.35
        };animation:ping ${health.level === 'lost' ? '1.1s' : '1.8s'} cubic-bezier(0,0,0.2,1) infinite;"></span>
          <span style="width:${isSelected ? 16 : 13}px;height:${
          isSelected ? 16 : 13
        }px;border-radius:9999px;background:${pinColor};border:2.5px solid #fff;box-shadow:0 0 12px ${pinColor};"></span>
        </div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([lat, lng], { icon }).addTo(group);
      marker.bindPopup(
        `<div style="font-size:11px;line-height:1.45;min-width:170px;">
          <div style="font-weight:800;color:#fff;">${sess.hikerName} (Pax ${sess.groupSize || 1})</div>
          <div style="color:#6ee7b7;font-weight:600;">${sess.trailName}</div>
          <div style="margin-top:4px;font-family:monospace;color:#d6d3d1;">
            Status: <strong style="color:${pinColor};">${health.labelEn}</strong><br/>
            Ping: ${health.ageTextEn}<br/>
            Bat: ${bat !== null ? `${bat}%` : 'N/A'} · Alt: ${Math.round(sess.currentAltitude || 1450)}m<br/>
            DD: ${lat.toFixed(5)}, ${lng.toFixed(5)}<br/>
            DMS: ${formatDms(lat, lng)}
          </div>
        </div>`
      );
      if (onSelectSession) {
        marker.on('click', () => onSelectSession(sess.id));
      }
      boundsPoints.push([lat, lng]);
    });

    if (boundsPoints.length > 0 && !hasFitRef.current) {
      hasFitRef.current = true;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], compact ? 14 : 15, { animate: false });
      } else {
        map.fitBounds(boundsPoints, { padding: [34, 34], maxZoom: 15, animate: false });
      }
    }
  }, [sessions, selectedSessionId, layer, weatherByCoord, nowMs, compact, onSelectSession]);

  return (
    <div className="relative flex flex-col w-full h-full rounded-2xl overflow-hidden border border-white/10 bg-stone-900">
      {/* Compact Header (used especially in 2x2 Split View) */}
      {(title || primarySession) && (
        <div className="px-3 py-2 bg-[#07110d]/95 border-b border-white/10 flex items-center justify-between gap-2 text-xs z-20">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-bold text-white truncate">
              {primaryHealth && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    primaryHealth.level === 'lost'
                      ? 'bg-rose-400 animate-ping'
                      : primaryHealth.level === 'weak'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-emerald-400'
                  }`}
                />
              )}
              <span className="truncate">{title || primarySession?.hikerName}</span>
            </div>
            <div className="text-[10px] font-mono text-stone-400 truncate flex items-center gap-2">
              <span className="truncate">{subtitle || primarySession?.trailName}</span>
              {primaryHealth && (
                <span
                  className={
                    primaryHealth.level === 'lost'
                      ? 'text-rose-300'
                      : primaryHealth.level === 'weak'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  }
                >
                  {language === 'bm' ? primaryHealth.ageTextBm : primaryHealth.ageTextEn}
                </span>
              )}
              {primaryBat !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 ${
                    primaryBat < 20 ? 'text-rose-300 font-bold' : 'text-stone-300'
                  }`}
                >
                  {primaryBat < 20 && <BatteryWarning className="w-3 h-3" />}
                  {primaryBat}%
                </span>
              )}
            </div>
          </div>
          {onExpandFocus && primarySession && (
            <button
              type="button"
              onClick={() => onExpandFocus(primarySession.id)}
              className="p-1.5 rounded-lg bg-stone-800 hover:bg-emerald-600 text-stone-200 hover:text-white cursor-pointer shrink-0 transition-colors"
              title={language === 'bm' ? 'Fokus Kumpulan' : 'Focus Group'}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Map Canvas */}
      <div className="relative flex-1 min-h-[240px]">
        <div ref={containerRef} className="absolute inset-0 w-full h-full z-10" />

        {/* Per-Map Layer Switcher */}
        <div className="absolute top-2.5 right-2.5 z-20 flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={() => setLayerMenuOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-[#08130f]/90 hover:bg-[#0e221b] border border-white/15 text-[10px] font-mono font-bold text-stone-100 flex items-center gap-1 shadow-lg backdrop-blur-md cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>{language === 'bm' ? LAYER_LABELS[layer].bm : LAYER_LABELS[layer].en}</span>
          </button>
          {layerMenuOpen && (
            <div className="p-1 rounded-xl bg-[#08130f]/95 border border-white/15 shadow-2xl flex flex-col gap-0.5 text-[10px] font-mono min-w-[116px]">
              {(['topo', 'satellite', 'hsk', 'weather'] as MapLayerType[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setLayer(key);
                    setLayerMenuOpen(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition-colors ${
                    layer === key
                      ? 'bg-emerald-600/30 text-emerald-200 font-bold'
                      : 'text-stone-300 hover:bg-white/10'
                  }`}
                >
                  {key === 'topo'
                    ? 'Topographic'
                    : key === 'satellite'
                    ? 'Satellite'
                    : key === 'hsk'
                    ? 'HSK / MGP Trail'
                    : 'Weather / Wind'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Live Weather Badge when Weather layer enabled or single pane */}
        {(layer === 'weather' || primaryWeather) && primaryWeather && (
          <div className="absolute bottom-2.5 left-2.5 z-20 px-2.5 py-1.5 rounded-xl bg-[#08130f]/90 border border-white/15 text-[10px] font-mono text-stone-100 flex items-center gap-2 backdrop-blur-md shadow-lg">
            <CloudRain className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span>{primaryWeather.tempC}°C</span>
            <span className="flex items-center gap-0.5 text-emerald-300">
              <Wind className="w-3 h-3" />
              {primaryWeather.windSpeedKmh} {primaryWeather.windCardinal}
            </span>
            {primaryWeather.hasHazardWarning && (
              <span className="px-1 rounded bg-amber-500/25 text-amber-200 font-black">!</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
