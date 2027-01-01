import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  BatteryWarning,
  CloudRain,
  Compass,
  Crosshair,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Wind,
} from 'lucide-react';
import { CAMERON_TRAILS } from '../data/trailsData';
import { TrailSafetySession } from '../services/trailSafetyService';
import { classifyTrailHikerStatus } from '../services/trailTrackingStore';
import {
  MapLayerType,
  TrailCoordWeather,
  computeTrackMetrics,
  formatDurationCompact,
  getSessionBattery,
  getSessionCoords,
  getSignalHealthState,
} from '../utils/trailTrackerUtils';
import {
  bearingToCompass,
  evaluateOffTrailStatus,
  projectDestinationPoint,
  toDmsString,
} from '../utils/geoFormat';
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
  isOffline?: boolean;
  language: Language;
  nowMs: number;
  fitTriggerKey?: string;
}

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
  isOffline = false,
  language,
  nowMs,
  fitTriggerKey,
}) => {
  const [layer, setLayer] = useState<MapLayerType>(defaultLayer);
  const [extraMenuOpen, setExtraMenuOpen] = useState(false);
  const [scaleLabel, setScaleLabel] = useState('1km');
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const hasFitRef = useRef(false);
  const lastFitKeyRef = useRef<string | undefined>(fitTriggerKey);

  const primarySession = sessions.length === 1 ? sessions[0] : null;
  const primaryHealth = primarySession ? getSignalHealthState(primarySession, nowMs) : null;
  const primaryBat = primarySession ? getSessionBattery(primarySession) : null;
  const primaryCoords = primarySession ? getSessionCoords(primarySession) : null;
  const primaryWeather = primaryCoords
    ? weatherByCoord[`${primaryCoords.lat.toFixed(2)}_${primaryCoords.lng.toFixed(2)}`]
    : undefined;

  const updateScaleLabel = (map: L.Map) => {
    try {
      const z = map.getZoom();
      const centerLat = map.getCenter().lat;
      const metersPerPx =
        (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, z);
      const rawMeters = metersPerPx * 80;
      if (rawMeters >= 1000) {
        setScaleLabel(`${Math.max(1, Math.round(rawMeters / 1000))}km`);
      } else {
        setScaleLabel(`${Math.max(50, Math.round(rawMeters / 50) * 50)}m`);
      }
    } catch {
      setScaleLabel('1km');
    }
  };

  // Mount Leaflet instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [4.496, 101.386],
      zoom: compact ? 13 : 12,
      zoomControl: false,
      attributionControl: false,
    });
    overlayGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    updateScaleLabel(map);
    map.on('zoomend moveend', () => updateScaleLabel(map));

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
    let maxZoom = 17;

    if (layer === 'satellite') {
      tileUrl =
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      maxZoom = 18;
    } else if (layer === 'hsk' || layer === 'weather') {
      tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      maxZoom = 18;
    }

    baseTileRef.current = L.tileLayer(tileUrl, { maxZoom }).addTo(map);
  }, [layer]);

  // Render trails, off-trail geofence highlights, breadcrumbs, dead-zone vector arrow & markers
  useEffect(() => {
    const map = mapRef.current;
    const group = overlayGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    const showAllTrails = layer === 'hsk' || sessions.length !== 1;
    CAMERON_TRAILS.forEach((trail) => {
      if (trail.isAdminTest && !sessions.some((s) => s.trailId === trail.id)) return;
      const matchesActive = sessions.some((s) => s.trailId === trail.id);
      if (!showAllTrails && !matchesActive) return;
      if (trail.coordinates.length > 1) {
        L.polyline(trail.coordinates, {
          color: layer === 'hsk' ? '#34d399' : trail.color || '#10b981',
          weight: layer === 'hsk' ? (matchesActive ? 5 : 3.5) : matchesActive ? 3.5 : 2.5,
          opacity: layer === 'hsk' ? 0.92 : matchesActive ? 0.85 : 0.45,
        })
          .bindTooltip(`${trail.name} (${trail.maxElevationM}m)`, { sticky: true })
          .addTo(group);
      }
    });

    sessions.forEach((sess) => {
      const health = getSignalHealthState(sess, nowMs);
      const { lat, lng } = getSessionCoords(sess);
      const bat = getSessionBattery(sess);
      const metrics = computeTrackMetrics(sess, nowMs);
      const isSelected = selectedSessionId === sess.id;

      const trail = CAMERON_TRAILS.find(
        (t) =>
          t.id === sess.trailId ||
          (sess.trailName && t.name.toLowerCase() === sess.trailName.toLowerCase())
      );
      const geofence = evaluateOffTrailStatus(
        trail?.coordinates,
        sess.breadcrumbs || [],
        lat,
        lng,
        50,
        3 * 60 * 1000
      );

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
        isOffTrail: geofence.isOffTrail,
        isAtDestination: sess.isAtDestination,
        isReturning: sess.isReturning,
      });

      const movementState = classified.labelEn;
      const pinColor = classified.colorHex;

      // Optional weather hazard ring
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
            `${wx.conditionEn} · ${wx.tempC}°C · Wind ${wx.windSpeedKmh} km/h ${wx.windCardinal}`,
            { sticky: true }
          )
          .addTo(group);
      }

      // Breadcrumb segments & signal gap lines
      metrics.segments.forEach((seg) => {
        if (seg.points.length < 2) return;
        if (seg.isGap) {
          L.polyline(seg.points, {
            color: health.level === 'lost' ? '#f43f5e' : '#f59e0b',
            weight: 3,
            opacity: 0.9,
            dashArray: '7 7',
          })
            .bindTooltip(`Signal Gap (${formatDurationCompact(seg.gapSeconds)})`, {
              sticky: true,
            })
            .addTo(group);
        } else {
          L.polyline(seg.points, {
            color: pinColor,
            weight: isSelected ? 4.5 : 3.5,
            opacity: 0.92,
          }).addTo(group);
          L.polyline(seg.points, {
            color: '#ecfdf5',
            weight: 1.8,
            opacity: 0.85,
            dashArray: '5 11',
          }).addTo(group);
        }
        seg.points.forEach((p) => boundsPoints.push(p));
      });

      // Dead-Zone "Expected Return" Vector when signal weak or lost
      if (health.level === 'weak' || health.level === 'lost') {
        const headingDeg =
          typeof sess.lastKnownLocation?.heading === 'number' &&
          Number.isFinite(sess.lastKnownLocation.heading)
            ? sess.lastKnownLocation.heading
            : typeof metrics.headingDeg === 'number' && Number.isFinite(metrics.headingDeg)
            ? metrics.headingDeg
            : null;

        if (headingDeg !== null) {
          const vectorLenM = health.level === 'lost' ? 650 : 400;
          const projectedEnd = projectDestinationPoint(lat, lng, headingDeg, vectorLenM);
          const estExitMin = Math.max(8, Math.round(vectorLenM / 45)); // ~2.7 km/h highland ridge pace

          // Last strong-signal anchor ring
          L.circleMarker([lat, lng], {
            radius: 10,
            color: '#fbbf24',
            weight: 2,
            dashArray: '3 3',
            fillOpacity: 0,
          })
            .bindTooltip(
              `Last Strong Signal · ${health.ageTextEn}`,
              { direction: 'top' }
            )
            .addTo(group);

          // Dashed heading projection vector
          L.polyline([[lat, lng], projectedEnd], {
            color: '#fbbf24',
            weight: 2.5,
            dashArray: '6 6',
            opacity: 0.95,
          })
            .bindTooltip(
              `Dead-Zone Heading Vector: ${Math.round(headingDeg)}° ${bearingToCompass(
                headingDeg
              )} · Est. exit ~${estExitMin}m`,
              { sticky: true }
            )
            .addTo(group);

          // Arrowhead marker at projected point
          const arrowIcon = L.divIcon({
            className: 'deadzone-vector-arrow',
            html: `<div style="transform:rotate(${Math.round(
              headingDeg
            )}deg);color:#fbbf24;font-size:16px;font-weight:900;text-shadow:0 0 6px rgba(0,0,0,0.9);line-height:1;">▲</div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8],
          });
          L.marker(projectedEnd, { icon: arrowIcon })
            .bindTooltip(`Est. Dead-Zone Exit (~${estExitMin} min)`, { direction: 'top' })
            .addTo(group);
          boundsPoints.push(projectedEnd);
        }
      }

      // Accuracy circle
      const acc =
        typeof sess.telemetry?.gpsAccuracy === 'number'
          ? Math.max(10, Math.round(sess.telemetry.gpsAccuracy))
          : 25;
      L.circle([lat, lng], {
        radius: geofence.isOffTrail ? Math.max(acc, 55) : acc,
        color: pinColor,
        weight: 1.5,
        opacity: 0.72,
        fillColor: pinColor,
        fillOpacity: geofence.isOffTrail ? 0.22 : 0.14,
      }).addTo(group);

      // Pulsing hiker marker
      const size = isSelected ? 28 : 22;
      const icon = L.divIcon({
        className: 'trail-monitor-pin',
        html: `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
          <span style="position:absolute;inset:0;border-radius:9999px;background:${pinColor};opacity:${
          health.level === 'lost' || sess.status === 'sos' ? 0.6 : 0.35
        };animation:ping ${
          health.level === 'lost' || sess.status === 'sos' ? '1.1s' : '1.9s'
        } cubic-bezier(0,0,0.2,1) infinite;"></span>
          <span style="width:${isSelected ? 16 : 13}px;height:${
          isSelected ? 16 : 13
        }px;border-radius:9999px;background:${pinColor};border:2.5px solid #fff;box-shadow:0 0 12px ${pinColor};"></span>
        </div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const accText =
        typeof sess.telemetry?.gpsAccuracy === 'number'
          ? `±${Math.round(sess.telemetry.gpsAccuracy)}m`
          : 'N/A';
      const batLabel =
        bat !== null
          ? `${bat}%${sess.survivalMode ? ' (Survival)' : ''}`
          : sess.survivalMode
          ? 'Survival'
          : 'N/A';

      const etaLine = sess.returnEta
        ? `<br/>Return ETA: <strong>${new Date(sess.returnEta).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}</strong>`
        : sess.currentEta
        ? `<br/>ETA: <strong>${new Date(sess.currentEta).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}</strong>`
        : '';

      const marker = L.marker([lat, lng], { icon }).addTo(group);
      marker.bindPopup(
        `<div style="font-size:11px;line-height:1.5;min-width:195px;">
          <div style="font-weight:800;color:#061411;">${sess.hikerName} (Pax ${sess.groupSize || 1})</div>
          <div style="color:#047857;font-weight:700;">${sess.trailName}</div>
          <div style="margin-top:4px;font-family:monospace;color:#1f2937;">
            Status: <strong style="color:${pinColor};">${classified.labelEn}</strong>${
          geofence.deviationMeters !== null ? ` (${Math.round(geofence.deviationMeters)}m from trail)` : ''
        }<br/>
            Ping: ${health.ageTextEn}${classified.isCriticalRed ? ' · <strong style="color:#dc2626;">LAST KNOWN</strong>' : ''}<br/>
            GPS Acc: ${accText} · Alt: ${Math.round(sess.currentAltitude || 1450)}m<br/>
            Battery: ${batLabel}${etaLine}<br/>
            DMS: ${toDmsString(lat, lng)}
          </div>
        </div>`
      );
      if (onSelectSession) {
        marker.on('click', () => onSelectSession(sess.id));
      }
      boundsPoints.push([lat, lng]);

      // Persistent Destination Arrival Marker
      if (sess.arrivalRecord && Number.isFinite(sess.arrivalRecord.lat) && Number.isFinite(sess.arrivalRecord.lng)) {
        const arrIcon = L.divIcon({
          className: 'arrival-beacon-pin',
          html: `<div style="padding:2px 6px;border-radius:9999px;background:#0d9488;color:#fff;border:2px solid #fff;font-size:9px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,0.45);white-space:nowrap;">🏁 Arrived</div>`,
          iconSize: [68, 20],
          iconAnchor: [34, 10],
        });
        L.marker([sess.arrivalRecord.lat, sess.arrivalRecord.lng], { icon: arrIcon })
          .bindTooltip(
            `Destination Arrival · ${sess.hikerName} · ${new Date(sess.arrivalRecord.arrivedAt).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`,
            { direction: 'top' }
          )
          .addTo(group);
        boundsPoints.push([sess.arrivalRecord.lat, sess.arrivalRecord.lng]);
      }

      // Persistent Safe Checkout Beacon Marker
      if (sess.checkoutBeacon && Number.isFinite(sess.checkoutBeacon.lat) && Number.isFinite(sess.checkoutBeacon.lng)) {
        const cbIcon = L.divIcon({
          className: 'checkout-beacon-pin',
          html: `<div style="padding:2px 7px;border-radius:9999px;background:#059669;color:#fff;border:2px solid #fff;font-size:9px;font-weight:900;box-shadow:0 2px 10px rgba(5,150,105,0.65);white-space:nowrap;">✓ Checkout Beacon</div>`,
          iconSize: [104, 20],
          iconAnchor: [52, 10],
        });
        L.marker([sess.checkoutBeacon.lat, sess.checkoutBeacon.lng], { icon: cbIcon })
          .bindTooltip(
            `Safe Checkout Beacon · ${sess.hikerName} · ${new Date(sess.checkoutBeacon.recordedAt).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}${sess.checkoutBeacon.accuracy ? ` (±${Math.round(sess.checkoutBeacon.accuracy)}m)` : ''}`,
            { direction: 'top' }
          )
          .addTo(group);
        boundsPoints.push([sess.checkoutBeacon.lat, sess.checkoutBeacon.lng]);
      }
    });

    const triggerChanged = fitTriggerKey !== lastFitKeyRef.current;
    if (boundsPoints.length > 0 && (!hasFitRef.current || triggerChanged)) {
      const shouldAnimate = hasFitRef.current;
      hasFitRef.current = true;
      lastFitKeyRef.current = fitTriggerKey;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], compact ? 14 : 15, { animate: shouldAnimate });
      } else {
        map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15, animate: shouldAnimate });
      }
    } else if (triggerChanged) {
      lastFitKeyRef.current = fitTriggerKey;
      map.setView([4.496, 101.386], 12, { animate: true });
    }
  }, [sessions, selectedSessionId, layer, weatherByCoord, nowMs, compact, onSelectSession, fitTriggerKey]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (sessions.length > 0) {
      const pts = sessions.map((s) => {
        const c = getSessionCoords(s);
        return [c.lat, c.lng] as [number, number];
      });
      if (pts.length === 1) {
        map.setView(pts[0], 15, { animate: true });
      } else {
        map.fitBounds(pts, { padding: [38, 38], maxZoom: 15, animate: true });
      }
    } else {
      map.setView([4.496, 101.386], 12, { animate: true });
    }
  };

  const baseLayerAttribution =
    layer === 'satellite' ? '© Esri Imagery' : layer === 'topo' ? '© OpenTopoMap' : '© OpenStreetMap';

  return (
    <div className="relative flex flex-col w-full h-full rounded-[20px] overflow-hidden border border-[#1a3a31] bg-[#0c1f1a] shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
      {/* Compact Header (Split 2x2 or Focus mode) */}
      {(title || primarySession) && (
        <div className="px-3 py-2 bg-[#081713]/95 border-b border-[#1a3a31] flex items-center justify-between gap-2 text-xs z-20">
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
            <div className="text-[10px] font-mono text-emerald-100/60 truncate flex items-center gap-2">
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
                    primaryBat < 20 ? 'text-orange-300 font-bold' : 'text-stone-300'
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
              className="p-1.5 rounded-lg bg-[#102923] hover:bg-emerald-600 text-emerald-100 hover:text-white cursor-pointer shrink-0 transition-colors"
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

        {/* Floating Top-Right Segmented Topo | Satellite Toggle (matching mockup) */}
        <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-1.5">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#0b1f1a]/92 border border-[#1d4439] shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => setLayer('topo')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                layer === 'topo'
                  ? 'bg-[#174639] text-emerald-300 shadow-inner'
                  : 'text-emerald-100/70 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Topo</span>
            </button>
            <button
              type="button"
              onClick={() => setLayer('satellite')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                layer === 'satellite'
                  ? 'bg-[#174639] text-emerald-300 shadow-inner'
                  : 'text-emerald-100/70 hover:text-white'
              }`}
            >
              <span>{language === 'bm' ? 'Satelit' : 'Satellite'}</span>
            </button>
            <button
              type="button"
              onClick={() => setExtraMenuOpen((v) => !v)}
              className={`ml-0.5 px-1.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                layer === 'hsk' || layer === 'weather'
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : 'text-emerald-100/50 hover:text-white'
              }`}
              title="More map layers (HSK / Wind)"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
          </div>
          {extraMenuOpen && (
            <div className="p-1 rounded-xl bg-[#0b1f1a]/95 border border-[#1d4439] shadow-2xl flex flex-col gap-0.5 text-[10px] font-mono min-w-[122px]">
              {(
                [
                  { id: 'topo', label: 'OpenTopoMap' },
                  { id: 'satellite', label: 'Esri Satellite' },
                  { id: 'hsk', label: 'HSK / MGP Trail' },
                  { id: 'weather', label: 'Weather / Wind' },
                ] as { id: MapLayerType; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setLayer(opt.id);
                    setExtraMenuOpen(false);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition-colors ${
                    layer === opt.id
                      ? 'bg-emerald-500/25 text-emerald-200 font-bold'
                      : 'text-emerald-100/75 hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Floating Bottom-Right Zoom +/- & Circular GPS Re-Center (matching mockup) */}
        <div className="absolute bottom-9 right-3 z-20 flex flex-col items-center gap-2">
          <div className="flex flex-col rounded-xl overflow-hidden bg-[#0b1f1a]/92 border border-[#1d4439] shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="w-9 h-9 flex items-center justify-center text-white hover:bg-[#174639] border-b border-[#1d4439] cursor-pointer"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="w-9 h-9 flex items-center justify-center text-white hover:bg-[#174639] cursor-pointer"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleRecenter}
            className="w-9 h-9 rounded-full bg-[#0b1f1a]/92 hover:bg-[#174639] border border-[#1d4439] text-white flex items-center justify-center shadow-xl backdrop-blur-md cursor-pointer"
            aria-label="Re-center map"
            title={language === 'bm' ? 'Pusatkan Peta' : 'Re-center on Active Hikers'}
          >
            <Crosshair className="w-4 h-4 text-emerald-300" />
          </button>
        </div>

        {/* Optional Weather Chip (bottom-left above status bar) */}
        {primaryWeather && (
          <div className="absolute bottom-9 left-3 z-20 px-2.5 py-1 rounded-lg bg-[#0b1f1a]/90 border border-[#1d4439] text-[10px] font-mono text-emerald-50 flex items-center gap-2 backdrop-blur-md shadow-lg">
            <CloudRain className="w-3 h-3 text-sky-300 shrink-0" />
            <span>{primaryWeather.tempC}°C</span>
            <span className="flex items-center gap-0.5 text-emerald-300">
              <Wind className="w-3 h-3" />
              {primaryWeather.windSpeedKmh} {primaryWeather.windCardinal}
            </span>
          </div>
        )}

        {/* Bottom Map Status Bar (matching mockup) */}
        <div className="absolute bottom-1.5 left-2 right-2 z-20 flex items-center justify-between gap-2 pointer-events-none text-[10px] font-mono">
          <div className="px-2 py-0.5 rounded bg-[#081713]/90 border border-[#1a3a31] text-emerald-100/75 truncate">
            Leaflet | {baseLayerAttribution} |{' '}
            <span className={isOffline ? 'text-amber-300 font-bold' : 'text-emerald-400 font-bold'}>
              Live GPS Sync: {isOffline ? 'OFFLINE' : 'OK'}
            </span>
          </div>
          <div className="px-2 py-0.5 rounded bg-[#081713]/90 border border-[#1a3a31] text-emerald-100/90 shrink-0">
            Scale: {scaleLabel}
          </div>
        </div>
      </div>
    </div>
  );
};
