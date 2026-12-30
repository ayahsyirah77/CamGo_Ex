import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  MapPin,
  Signpost,
} from 'lucide-react';
import { Language } from '../../types';
import { haversineDistanceMeters } from '../../services/trailSafetyService';
import {
  TrailJunctionCard,
  seedJunctionCardsIfEmpty,
} from '../../utils/trailExtrasDb';

const STATIC_JUNCTION_CARDS: TrailJunctionCard[] = [
  {
    id: 'junc-t4-t9',
    trailId: 'trail-4',
    trailLabel: 'Trail 4 / Trail 9',
    titleEn: 'Trail 4 / Trail 9 Fork',
    titleBm: 'Simpang Laluan 4 / Laluan 9',
    direction: 'left',
    directionLabelEn: 'Keep Left / Kiri',
    directionLabelBm: 'Ikut Kiri / Left',
    landmarkEn: 'Wooden stream bridge & moss-covered signpost. Left continues Parit Falls loop; Right climbs toward Trail 9 valley.',
    landmarkBm: 'Jambatan kayu sungai & papan tanda berlumut. Kiri teruskan pusingan Parit Falls; Kanan ke lembah Laluan 9.',
    lat: 4.4718,
    lng: 101.3832,
    elevationM: 1445,
  },
  {
    id: 'junc-mossy-exit',
    trailId: 'trail-14',
    trailLabel: 'Mossy Forest / Gunung Irau',
    titleEn: 'Mossy Forest Boardwalk Exit',
    titleBm: 'Keluar Pelantar Hutan Berlumut',
    direction: 'straight',
    directionLabelEn: 'Stay Straight / Terus',
    directionLabelBm: 'Terus Sahaja / Straight',
    landmarkEn: 'End of green timber boardwalk gate. Follow the red ribboned root staircase straight ahead toward Mini Irau.',
    landmarkBm: 'Penghujung pintu pelantar kayu hijau. Ikut tangga akar beriben merah terus ke arah Mini Irau.',
    lat: 4.5256,
    lng: 101.3812,
    elevationM: 1970,
  },
  {
    id: 'junc-irau-false-summit',
    trailId: 'trail-14',
    trailLabel: 'Gunung Irau',
    titleEn: 'Irau False Summit Split',
    titleBm: 'Simpang Puncak Palsu Irau',
    direction: 'right',
    directionLabelEn: 'Turn Right / Kanan',
    directionLabelBm: 'Belok Kanan / Right',
    landmarkEn: 'Small muddy clearing with bent rhododendron arch. Right drops briefly before final summit ladder; avoid steep left drop.',
    landmarkBm: 'Kawasan lapang berlumpur dengan pokok bengkok. Kanan turun sedikit sebelum tangga puncak; elak cerun curam kiri.',
    lat: 4.5305,
    lng: 101.3692,
    elevationM: 2025,
  },
  {
    id: 'junc-brinchang-tower',
    trailId: 'trail-1',
    trailLabel: 'Trail 1 · Brinchang',
    titleEn: 'Water Tank / Ridge Switchback',
    titleBm: 'Tangki Air / Simpang Permatang',
    direction: 'left',
    directionLabelEn: 'Bear Left / Kiri',
    directionLabelBm: 'Ke Kiri / Left',
    landmarkEn: 'Blue concrete water tank & twin fern gully. Bear left onto the steep root ridge toward the radar tower.',
    landmarkBm: 'Tangki air konkrit biru & lurah pakis. Ikut kiri menaiki permatang akar ke arah menara radar.',
    lat: 4.4964,
    lng: 101.3898,
    elevationM: 1640,
  },
  {
    id: 'junc-jasar-coral',
    trailId: 'trail-10',
    trailLabel: 'Trail 10 · Jasar',
    titleEn: 'Jasar / Coral Hill Ridge Split',
    titleBm: 'Simpang Jasar / Bukit Karang',
    direction: 'right',
    directionLabelEn: 'Take Right / Kanan',
    directionLabelBm: 'Ambil Kanan / Right',
    landmarkEn: 'Red-clay step beside electricity pylon clearing. Right climbs to Jasar summit marker; Left descends to Tanah Rata.',
    landmarkBm: 'Tangga tanah liat merah sebelah kawasan lapang tiang elektrik. Kanan ke puncak Jasar; Kiri turun ke Tanah Rata.',
    lat: 4.4775,
    lng: 101.3696,
    elevationM: 1605,
  },
];

export interface JunctionWaypointCardsProps {
  selectedTrailId?: string;
  currentLat?: number | null;
  currentLng?: number | null;
  hasRealGpsFix?: boolean;
  language: Language;
  defaultOpen?: boolean;
}

const NEAREST_HIGHLIGHT_METERS = 150;

export const JunctionWaypointCards: React.FC<JunctionWaypointCardsProps> = ({
  selectedTrailId,
  currentLat,
  currentLng,
  hasRealGpsFix = false,
  language,
  defaultOpen = false,
}) => {
  const isBm = language === 'bm';
  const [cards, setCards] = useState<TrailJunctionCard[]>(STATIC_JUNCTION_CARDS);
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);

  useEffect(() => {
    let active = true;
    seedJunctionCardsIfEmpty(STATIC_JUNCTION_CARDS)
      .then((loaded) => {
        if (active && loaded.length > 0) setCards(loaded);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const enriched = useMemo(() => {
    const withDist = cards.map((card) => {
      let distanceM: number | null = null;
      if (
        hasRealGpsFix &&
        typeof currentLat === 'number' &&
        typeof currentLng === 'number'
      ) {
        distanceM = Math.round(
          haversineDistanceMeters(currentLat, currentLng, card.lat, card.lng)
        );
      }
      const isTrailMatch = selectedTrailId ? card.trailId === selectedTrailId : false;
      return { card, distanceM, isTrailMatch };
    });

    // Prioritize nearby (<=150m), then matching selected trail, then distance
    withDist.sort((a, b) => {
      const aNear = a.distanceM !== null && a.distanceM <= NEAREST_HIGHLIGHT_METERS ? 0 : 1;
      const bNear = b.distanceM !== null && b.distanceM <= NEAREST_HIGHLIGHT_METERS ? 0 : 1;
      if (aNear !== bNear) return aNear - bNear;
      if (a.isTrailMatch !== b.isTrailMatch) return a.isTrailMatch ? -1 : 1;
      if (a.distanceM !== null && b.distanceM !== null) return a.distanceM - b.distanceM;
      return 0;
    });

    const nearest = withDist.find(
      (item) => item.distanceM !== null && item.distanceM <= NEAREST_HIGHLIGHT_METERS
    );
    return { items: withDist, nearestId: nearest?.card.id || null };
  }, [cards, currentLat, currentLng, hasRealGpsFix, selectedTrailId]);

  const renderDirectionIcon = (dir: TrailJunctionCard['direction']) => {
    if (dir === 'left') return <CornerUpLeft className="w-4 h-4 shrink-0" />;
    if (dir === 'right') return <CornerUpRight className="w-4 h-4 shrink-0" />;
    return <ArrowUp className="w-4 h-4 shrink-0" />;
  };

  return (
    <div className="rounded-xl bg-[#091814] border border-[#1a3a31] overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-emerald-100 hover:bg-[#102923] cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Signpost className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">
            {isBm ? 'Kad Simpang Luar Talian' : 'Offline Junction Waypoints'}
          </span>
          {enriched.nearestId && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-stone-950 text-[9px] font-mono font-black shrink-0 animate-pulse">
              {isBm ? 'DEKAT <150m' : 'NEAR <150m'}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-300 shrink-0">
          <span>{cards.length}</span>
          {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {(isOpen || enriched.nearestId) && (
        <div className="px-2.5 pb-2.5 pt-1 border-t border-[#1a3a31] space-y-2 max-h-60 overflow-y-auto">
          {enriched.items
            .filter((item) => isOpen || item.card.id === enriched.nearestId)
            .map(({ card, distanceM, isTrailMatch }) => {
              const isNear = card.id === enriched.nearestId;
              return (
                <div
                  key={card.id}
                  className={`rounded-xl border p-2.5 space-y-1 transition-colors ${
                    isNear
                      ? 'bg-amber-950/60 border-amber-400 text-amber-50'
                      : isTrailMatch
                      ? 'bg-emerald-950/45 border-emerald-500/45 text-emerald-50'
                      : 'bg-[#0c1f1a] border-[#1a3a31] text-stone-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-extrabold text-[11.5px] min-w-0">
                      <span
                        className={`p-1 rounded-lg ${
                          isNear
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {renderDirectionIcon(card.direction)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate">{isBm ? card.titleBm : card.titleEn}</div>
                        <div className="text-[9.5px] font-mono opacity-75">
                          {isBm ? card.directionLabelBm : card.directionLabelEn}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono text-[9.5px] shrink-0">
                      {distanceM !== null ? (
                        <span className={isNear ? 'text-amber-300 font-black' : 'text-emerald-300'}>
                          {distanceM < 1000
                            ? `${distanceM}m`
                            : `${(distanceM / 1000).toFixed(1)}km`}
                        </span>
                      ) : (
                        <span className="text-emerald-100/50">{card.trailLabel}</span>
                      )}
                    </div>
                  </div>
                  <p className="text-[10.5px] leading-snug opacity-90">
                    {isBm ? card.landmarkBm : card.landmarkEn}
                  </p>
                  <div className="flex items-center gap-1 text-[9.5px] font-mono opacity-60">
                    <MapPin className="w-2.5 h-2.5" />
                    <span>
                      {card.lat.toFixed(4)}, {card.lng.toFixed(4)}
                      {card.elevationM ? ` · ${card.elevationM}m` : ''}
                    </span>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
