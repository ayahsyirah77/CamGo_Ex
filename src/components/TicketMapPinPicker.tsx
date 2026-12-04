import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

interface TicketMapPinPickerProps {
  lat: number;
  lng: number;
  onChange: (coords: { lat: number; lng: number }) => void;
}

export const TicketMapPinPicker: React.FC<TicketMapPinPickerProps> = ({
  lat,
  lng,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const safeLat = Number.isFinite(lat) && lat !== 0 ? lat : 4.4926;
  const safeLng = Number.isFinite(lng) && lng !== 0 ? lng : 101.3887;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [safeLat, safeLng],
      zoom: 13,
      zoomControl: true,
      attributionControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    }).addTo(map);

    const marker = L.circleMarker([safeLat, safeLng], {
      radius: 8,
      color: '#10b981',
      weight: 3,
      fillColor: '#34d399',
      fillOpacity: 0.9,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Number(e.latlng.lat.toFixed(5));
      const nextLng = Number(e.latlng.lng.toFixed(5));
      marker.setLatLng([nextLat, nextLng]);
      onChangeRef.current({ lat: nextLat, lng: nextLng });
    });

    mapRef.current = map;
    markerRef.current = marker;

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([safeLat, safeLng]);
    mapRef.current.panTo([safeLat, safeLng], { animate: true });
  }, [safeLat, safeLng]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[10px] text-stone-400">
        <span>Click map to drop GPS pin</span>
        <span className="font-mono text-emerald-400">
          {safeLat.toFixed(4)}, {safeLng.toFixed(4)}
        </span>
      </div>
      <div
        ref={containerRef}
        className="w-full h-36 rounded-xl overflow-hidden border border-white/15 bg-stone-950 z-0"
      />
    </div>
  );
};
