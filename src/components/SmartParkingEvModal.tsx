import React, { useState, useMemo, useEffect } from 'react';
import { Place, Language } from '../types';
import {
  Car,
  Zap,
  MapPin,
  X,
  AlertTriangle,
  Sparkles,
  Search,
  Navigation,
  ShieldCheck,
  Clock,
  Info,
  QrCode,
  ExternalLink,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Download,
  Share2,
  Check,
  Smartphone,
} from 'lucide-react';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  firebaseService,
  VisualBackgroundsConfig,
  DIRECTORY_PLACE_IDS,
} from '../services/firebase';
import { safeSrc } from '../utils/safeMedia';
import bundledScan2PayPoster from '../assets/images/scan2pay_qr.jpeg';

export interface ParkingEvHub {
  id: string;
  name: string;
  nameBm?: string;
  township: string;
  totalBays?: number;
  availableBays?: number;
  status?:
    | 'Critical / Nearly Full'
    | 'High Demand'
    | 'Moderate'
    | 'Good Availability'
    | 'Locals Bypass Recommended';
  isParkingHub: boolean;
  isEvHub: boolean;
  evChargers: {
    type: string;
    powerKw: number;
    total?: number;
    available?: number;
    operator?: string;
    plugType?: string;
  }[];
  nearbySpots: string[];
  localTipEn: string;
  localTipBm: string;
  isLocalBypassZone?: boolean;
  coordinates: { lat: number; lng: number };
}

interface SmartParkingEvModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  places: Place[];
  onSelectOnMap?: (lat: number, lng: number, title: string) => void;
}

type FinderPage = 'overview' | 'parking' | 'ev';

const EV_KEYWORD_REGEX =
  /\bev\b|ev[-_\s]?charg|ev[-_\s]?station|pengecas|charging\s*station|fast\s*charg|shell\s*recharge|gentari|tnb\s*electron|chargev|jomcharge/i;

const PARKING_KEYWORD_REGEX =
  /\bparking\b|\bparkir\b|parking\s*complex|parking\s*hub|letak\s*kereta/i;

const EXCLUDED_UNRELATED_IDS = new Set([
  'place-mw98zmb6', // Kea Farm Hotel
  'place-mwp3olxn', // Tulip Hotel & Apartment
  'place-mx4pjrj2', // Switch @ Cameron Centrum
]);

const EXCLUDED_UNRELATED_NAME_TERMS = [
  'kea farm hotel',
  'tulip hotel',
  'switch @ cameron centrum',
  'apple devices',
  'mock',
  'placeholder',
  'dummy',
  'sample',
];

const NON_PARKING_SUBCATEGORIES = new Set([
  'hotels_resorts',
  'guesthouses',
  'chalets',
  'hostels_roomstay',
  'homestay',
  'homestay_apartment',
  'homestay_landed',
  'camping_glamping',
  'jungle_lodge',
  'gadgets',
  'telecommunication',
  'retail_electronics',
  'retail_apparel',
  'convenience_groceries',
  'hardware_store',
  'lighting_store',
  'furniture',
]);

const hasRealEvChargers = (place: Place): boolean =>
  Array.isArray(place.evChargers) &&
  place.evChargers.some(
    (c) =>
      c &&
      typeof c.type === 'string' &&
      c.type.trim().length > 0 &&
      !(
        c.operator === 'CamGo Verified Hub' &&
        c.type === 'AC Destination Charger' &&
        c.powerKw === 22
      )
  );

const isRealDynamicRecord = (place: Place): boolean => {
  if (!place || !place.id || !place.name) return false;
  const idLower = place.id.toLowerCase();
  if (EXCLUDED_UNRELATED_IDS.has(idLower)) return false;

  const nameLower = place.name.toLowerCase().trim();
  if (EXCLUDED_UNRELATED_NAME_TERMS.some((term) => nameLower.includes(term))) {
    return false;
  }

  // Filter out static hardcoded INITIAL_PLACES seed entries unless genuinely updated/created dynamically
  const isStaticSeedOnly =
    DIRECTORY_PLACE_IDS.has(idLower) &&
    !place.updatedByAdmin &&
    !place.updatedAt &&
    !place.createdAt;
  if (isStaticSeedOnly) return false;

  return true;
};

const classifyPlaceForFinder = (
  place: Place
): { isParkingHub: boolean; isEvHub: boolean } => {
  if (!isRealDynamicRecord(place)) {
    return { isParkingHub: false, isEvHub: false };
  }

  const tagsText = Array.isArray(place.tags) ? place.tags.join(' ') : '';
  const combinedText = `${place.name} ${place.nameBm || ''} ${tagsText}`;
  const evPresent =
    hasRealEvChargers(place) || EV_KEYWORD_REGEX.test(combinedText);

  // Guard hospitality / retail venues from leaking into Parking or EV unless they carry verified EV station telemetry
  const isHospitalityOrRetail =
    place.category === 'accommodation' ||
    place.category === 'shopping' ||
    place.category === 'food' ||
    NON_PARKING_SUBCATEGORIES.has(place.subCategory);

  if (isHospitalityOrRetail && !hasRealEvChargers(place)) {
    return { isParkingHub: false, isEvHub: false };
  }

  const hasParkingSubcat = place.subCategory === 'parking';
  const hasParkingText = PARKING_KEYWORD_REGEX.test(combinedText);
  const hasRealBays =
    typeof place.totalBays === 'number' &&
    place.totalBays > 0 &&
    typeof place.availableBays === 'number' &&
    place.availableBays >= 0;

  const isParkingHub =
    !isHospitalityOrRetail &&
    (hasParkingSubcat ||
      hasParkingText ||
      (hasRealBays && place.category === 'transport'));

  const isEvHub =
    evPresent ||
    (place.subCategory === 'fuel_ev_charging' &&
      !hasParkingText &&
      !hasParkingSubcat);

  return { isParkingHub, isEvHub };
};

const mapPlaceToParkingEvHub = (
  place: Place,
  flags: { isParkingHub: boolean; isEvHub: boolean }
): ParkingEvHub => {
  const hasRealBays =
    typeof place.totalBays === 'number' &&
    place.totalBays > 0 &&
    typeof place.availableBays === 'number' &&
    place.availableBays >= 0;
  const totalBays = hasRealBays ? place.totalBays : undefined;
  const availableBays = hasRealBays
    ? Math.min(place.totalBays!, Math.max(0, place.availableBays!))
    : undefined;

  let status: ParkingEvHub['status'] | undefined;
  if (place.parkingStatus === 'private_available') {
    status = 'Good Availability';
  } else if (place.parkingStatus === 'street_busy') {
    status = 'High Demand';
  } else if (place.parkingStatus === 'valet_only') {
    status = 'Moderate';
  } else if (hasRealBays && availableBays !== undefined && totalBays) {
    const ratio = availableBays / totalBays;
    if (ratio < 0.1) status = 'Critical / Nearly Full';
    else if (ratio < 0.3) status = 'Moderate';
    else status = 'Good Availability';
  }

  if (place.tags.some((t) => t.toLowerCase().includes('bypass'))) {
    status = 'Locals Bypass Recommended';
  }

  const evChargers: ParkingEvHub['evChargers'] = Array.isArray(place.evChargers)
    ? place.evChargers.filter(
        (c) =>
          c &&
          typeof c.type === 'string' &&
          c.type.trim().length > 0 &&
          !(
            c.operator === 'CamGo Verified Hub' &&
            c.type === 'AC Destination Charger' &&
            c.powerKw === 22
          )
      )
    : [];

  return {
    id: place.id,
    name: place.name,
    nameBm: place.nameBm,
    township: place.township,
    totalBays,
    availableBays,
    status,
    isParkingHub: flags.isParkingHub,
    isEvHub: flags.isEvHub,
    evChargers,
    nearbySpots: place.tags.slice(0, 3),
    localTipEn: place.description,
    localTipBm: place.descriptionBm || place.description,
    isLocalBypassZone: place.tags.some(
      (t) =>
        t.toLowerCase().includes('bypass') || t.toLowerCase().includes('quiet')
    ),
    coordinates: place.coordinates,
  };
};

export const SmartParkingEvModal: React.FC<SmartParkingEvModalProps> = ({
  isOpen,
  onClose,
  language,
  places,
  onSelectOnMap,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [activePage, setActivePage] = useState<FinderPage>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTownship, setSelectedTownship] = useState<string>('all');
  const [onlyBypass, setOnlyBypass] = useState(false);
  const [showScan2PayModal, setShowScan2PayModal] = useState(false);
  const [visualBackgrounds, setVisualBackgrounds] =
    useState<VisualBackgroundsConfig>(() =>
      firebaseService.getVisualBackgrounds()
    );
  const [scan2PayFallbackStage, setScan2PayFallbackStage] = useState<0 | 1 | 2>(
    0
  );
  const [posterLoadFailed, setPosterLoadFailed] = useState(false);
  const [isSavingQr, setIsSavingQr] = useState(false);
  const [isSharingQr, setIsSharingQr] = useState(false);
  const [qrActionFeedback, setQrActionFeedback] = useState<{
    message: string;
    tone: 'success' | 'info' | 'error';
  } | null>(null);
  const [walletFallbackNotice, setWalletFallbackNotice] = useState<{
    name: string;
    storeUrl: string;
  } | null>(null);
  const feedbackTimerRef = React.useRef<number | null>(null);
  const walletTimerRef = React.useRef<number | null>(null);

  const isBm = language === 'bm';

  const showQrFeedback = (
    message: string,
    tone: 'success' | 'info' | 'error' = 'success'
  ) => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setQrActionFeedback({ message, tone });
    feedbackTimerRef.current = window.setTimeout(() => {
      setQrActionFeedback(null);
      feedbackTimerRef.current = null;
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (walletTimerRef.current !== null) {
        window.clearTimeout(walletTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return firebaseService.subscribeVisualBackgrounds((cfg) => {
      setVisualBackgrounds(cfg);
      setScan2PayFallbackStage(0);
      setPosterLoadFailed(false);
    });
  }, []);

  useEffect(() => {
    if (!showScan2PayModal) {
      setQrActionFeedback(null);
      setWalletFallbackNotice(null);
      if (walletTimerRef.current !== null) {
        window.clearTimeout(walletTimerRef.current);
        walletTimerRef.current = null;
      }
      return;
    }
    setScan2PayFallbackStage(0);
    setPosterLoadFailed(false);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowScan2PayModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showScan2PayModal]);

  useEffect(() => {
    if (!isOpen) {
      setShowScan2PayModal(false);
      setActivePage('overview');
      setSearchQuery('');
      setSelectedTownship('all');
      setOnlyBypass(false);
    }
  }, [isOpen]);

  const fetchPosterBlob = async (src: string): Promise<Blob> => {
    if (!src || posterLoadFailed) {
      throw new Error('Poster image unavailable');
    }
    if (src.startsWith('data:')) {
      const [header, base64] = src.split(',');
      if (!base64) throw new Error('Invalid base64 image');
      const mimeMatch = header.match(/data:([^;]+)/);
      const mime = mimeMatch?.[1] || 'image/png';
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }

    const res = await fetch(src, { cache: 'force-cache' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    if (!blob.size) {
      throw new Error('Empty image blob');
    }
    return blob;
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const handleSaveQrToGallery = async (src: string) => {
    if (isSavingQr) return;
    setIsSavingQr(true);
    try {
      const blob = await fetchPosterBlob(src);
      triggerBlobDownload(blob, 'camgo-mdch-qr-parkir.png');
      showQrFeedback(
        isBm
          ? 'QR disimpan! Buka e-dompet anda untuk imbas dari galeri.'
          : 'QR saved! Open your e-wallet to scan from gallery.',
        'success'
      );
    } catch {
      try {
        if (!src || posterLoadFailed) throw new Error('No poster');
        const anchor = document.createElement('a');
        anchor.href = src;
        anchor.download = 'camgo-mdch-qr-parkir.png';
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        showQrFeedback(
          isBm
            ? 'Tekan lama imej untuk simpan ke galeri.'
            : 'Long-press the poster if download is blocked.',
          'info'
        );
      } catch {
        showQrFeedback(
          isBm
            ? 'Imej QR tidak tersedia buat masa ini (luar talian / ralat).'
            : 'QR poster is unavailable right now (offline or missing).',
          'error'
        );
      }
    } finally {
      setIsSavingQr(false);
    }
  };

  const handleShareQrPoster = async (src: string) => {
    if (isSharingQr) return;
    setIsSharingQr(true);
    const shareTitle = 'MDCH Scan2Pay QR Parkir — Cameron Highlands';
    const shareText = isBm
      ? 'Poster QR Parkir MDCH Cameron Highlands. Simpan dan imbas menggunakan PahangGo / Touch \'n Go / MAE.'
      : 'MDCH Cameron Highlands QR Parking poster. Save and scan via PahangGo / Touch \'n Go / MAE.';

    try {
      const navWithShare = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };
      if (typeof navWithShare.share === 'function') {
        try {
          const blob = await fetchPosterBlob(src);
          const fileType = blob.type?.startsWith('image/') ? blob.type : 'image/png';
          const ext = fileType.includes('jpeg') || fileType.includes('jpg') ? 'jpg' : 'png';
          const file = new File([blob], `camgo-mdch-qr-parkir.${ext}`, {
            type: fileType,
          });
          if (
            typeof navWithShare.canShare === 'function' &&
            navWithShare.canShare({ files: [file] })
          ) {
            await navWithShare.share({
              title: shareTitle,
              text: shareText,
              files: [file],
            });
            showQrFeedback(
              isBm ? 'Poster QR berjaya dikongsi!' : 'QR poster shared!',
              'success'
            );
            return;
          }
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }

      if (src && /^https?:\/\//i.test(src) && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(src);
        showQrFeedback(
          isBm
            ? 'Pautan poster QR disalin! Tampal di WhatsApp.'
            : 'QR poster link copied! Paste it into WhatsApp.',
          'info'
        );
        return;
      }

      await handleSaveQrToGallery(src);
    } catch {
      showQrFeedback(
        isBm
          ? 'Tidak dapat berkongsi QR buat masa ini.'
          : 'Unable to share QR right now. Try Save QR to Gallery.',
        'error'
      );
    } finally {
      setIsSharingQr(false);
    }
  };

  const handleOpenEWallet = (
    name: string,
    schemeUrl: string,
    fallbackUrl: string
  ) => {
    setWalletFallbackNotice(null);
    if (walletTimerRef.current !== null) {
      window.clearTimeout(walletTimerRef.current);
      walletTimerRef.current = null;
    }

    let leftPage = false;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        leftPage = true;
      }
    };
    document.addEventListener('visibilitychange', onVisibility, { once: true });

    try {
      const a = document.createElement('a');
      a.href = schemeUrl;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      window.setTimeout(() => a.remove(), 120);
    } catch {
      // Fall through to inline fallback notice
    }

    walletTimerRef.current = window.setTimeout(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (!leftPage && document.visibilityState === 'visible') {
        setWalletFallbackNotice({ name, storeUrl: fallbackUrl });
      }
      walletTimerRef.current = null;
    }, 1200);
  };

  const openDedicatedPage = (page: 'parking' | 'ev') => {
    setSearchQuery('');
    setSelectedTownship('all');
    setOnlyBypass(false);
    setActivePage(page);
  };

  const { parkingHubs, evHubs } = useMemo(() => {
    const parking: ParkingEvHub[] = [];
    const ev: ParkingEvHub[] = [];

    for (const place of places) {
      const flags = classifyPlaceForFinder(place);
      if (!flags.isParkingHub && !flags.isEvHub) continue;
      const mapped = mapPlaceToParkingEvHub(place, flags);
      if (flags.isParkingHub) parking.push(mapped);
      if (flags.isEvHub) ev.push(mapped);
    }

    return { parkingHubs: parking, evHubs: ev };
  }, [places]);

  if (!shouldRender) return null;

  const activeList = activePage === 'parking' ? parkingHubs : evHubs;
  const q = searchQuery.toLowerCase().trim();

  const filteredList = activeList.filter((hub) => {
    const matchSearch =
      !q ||
      hub.name.toLowerCase().includes(q) ||
      (hub.nameBm && hub.nameBm.toLowerCase().includes(q)) ||
      hub.township.toLowerCase().includes(q) ||
      hub.nearbySpots.some((s) => s.toLowerCase().includes(q));

    const matchTown =
      selectedTownship === 'all' || hub.township === selectedTownship;

    const matchBypass = activePage !== 'parking' || !onlyBypass || Boolean(hub.isLocalBypassZone);

    return matchSearch && matchTown && matchBypass;
  });

  const renderHubCard = (hub: ParkingEvHub, mode: 'parking' | 'ev') => {
    const hasRealBayCount =
      typeof hub.totalBays === 'number' &&
      hub.totalBays > 0 &&
      typeof hub.availableBays === 'number';
    const availabilityRatio = hasRealBayCount
      ? (hub.availableBays as number) / (hub.totalBays as number)
      : 0;
    const isCritical = hasRealBayCount && (hub.availableBays as number) < 20;

    return (
      <div
        key={`${mode}-${hub.id}`}
        className="p-4 sm:p-5 rounded-3xl bg-stone-950/90 border border-white/10 hover:border-emerald-500/40 transition-all shadow-xl flex flex-col justify-between gap-3.5"
      >
        <div className="space-y-2.5">
          {/* Clean unboxed metadata row with middot separators */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
            <div className="flex items-center gap-1.5 flex-wrap font-medium text-stone-300">
              <span className="text-emerald-400 font-bold">{hub.township}</span>
              {hub.isLocalBypassZone && (
                <>
                  <span aria-hidden="true" className="text-stone-600">
                    ·
                  </span>
                  <span className="text-teal-300 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    <span>{isBm ? 'Laluan Pintas Tempatan' : 'Local Bypass'}</span>
                  </span>
                </>
              )}
            </div>

            {hub.status && (
              <span
                className={`text-xs font-semibold ${
                  isCritical || hub.status === 'High Demand'
                    ? 'text-rose-300'
                    : hub.status === 'Moderate'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }`}
              >
                {hub.status}
              </span>
            )}
          </div>

          <h3 className="text-base font-heading font-black text-stone-100 leading-snug">
            {isBm && hub.nameBm ? hub.nameBm : hub.name}
          </h3>

          {/* Real Parking Availability Meter (shown only when real live bays exist) */}
          {mode === 'parking' && hasRealBayCount && (
            <div className="p-3 rounded-2xl bg-stone-900 border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-stone-300 flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{isBm ? 'Kekosongan Petak:' : 'Parking Availability:'}</span>
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    isCritical ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {hub.availableBays} / {hub.totalBays} {isBm ? 'Kosong' : 'Free'}
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-stone-950 overflow-hidden border border-white/5">
                <div
                  className={`h-full transition-all duration-500 ${
                    isCritical
                      ? 'bg-rose-500'
                      : availabilityRatio < 0.3
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.round(availabilityRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Real EV Charger Telemetry (shown only when real chargers exist on record) */}
          {mode === 'ev' && hub.evChargers.length > 0 && (
            <div className="p-3 rounded-2xl bg-stone-900/90 border border-amber-500/25 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{isBm ? 'Pengecas EV Tersedia' : 'EV Chargers'}</span>
              </div>
              <div className="space-y-1.5">
                {hub.evChargers.map((c, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-stone-950 border border-white/5"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-stone-100">
                        {c.type}
                        {c.powerKw ? ` (${c.powerKw}kW)` : ''}
                      </div>
                      {(c.operator || c.plugType) && (
                        <div className="text-[11px] text-stone-400 font-mono">
                          {[c.operator, c.plugType].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    {typeof c.total === 'number' &&
                      c.total > 0 &&
                      typeof c.available === 'number' && (
                        <span
                          className={`font-mono font-bold tabular-nums shrink-0 ${
                            c.available > 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {c.available} / {c.total} {isBm ? 'Kosong' : 'Free'}
                        </span>
                      )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Description / Local Tip */}
          {(hub.localTipEn || hub.localTipBm) && (
            <div className="p-3 rounded-2xl bg-emerald-950/25 border border-emerald-500/20 text-xs text-stone-200 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong className="text-emerald-400 block font-bold mb-0.5">
                  {isBm ? 'Nota Lokasi:' : 'Location Details:'}
                </strong>
                <span>{isBm ? hub.localTipBm : hub.localTipEn}</span>
              </div>
            </div>
          )}
        </div>

        {/* Action Bar */}
        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              onClose();
              if (onSelectOnMap) {
                onSelectOnMap(hub.coordinates.lat, hub.coordinates.lng, hub.name);
              } else {
                window.dispatchEvent(
                  new CustomEvent('focus-hotspot-on-map', {
                    detail: [hub.coordinates.lat, hub.coordinates.lng],
                  })
                );
                window.dispatchEvent(new CustomEvent('open-map-modal'));
              }
            }}
            className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-center transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{isBm ? 'Lihat di Peta GPS' : 'View on GPS Map'}</span>
          </button>

          <a
            href={`https://www.google.com/maps/search/?api=1&query=${hub.coordinates.lat},${hub.coordinates.lng}`}
            target="_blank"
            rel="noreferrer"
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 transition-colors flex items-center gap-1.5 cursor-pointer font-bold shrink-0"
            title="Open in Google Maps"
          >
            <Navigation className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{isBm ? 'Arah' : 'Directions'}</span>
          </a>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-[120] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}
    >
      <FullPageModalBackdrop modalId="parking" />
      <div className="w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden relative z-10">
        {/* Sticky Header */}
        <header className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md z-30 gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            {activePage !== 'overview' ? (
              <button
                type="button"
                onClick={() => setActivePage('overview')}
                aria-label={isBm ? 'Kembali' : 'Back'}
                className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <span className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                <Car className="w-5 h-5" />
              </span>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-400">
                <span className="text-emerald-400 font-semibold">
                  {activePage === 'overview'
                    ? isBm
                      ? 'Utiliti Mobiliti'
                      : 'Mobility Finder'
                    : activePage === 'parking'
                      ? isBm
                        ? 'Pencari Parkir'
                        : 'Dedicated Parking View'
                      : isBm
                        ? 'Stesen EV'
                        : 'Dedicated EV View'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {activePage === 'overview'
                    ? `${parkingHubs.length + evHubs.length} ${isBm ? 'rekod langsung' : 'live records'}`
                    : activePage === 'parking'
                      ? `${parkingHubs.length} ${isBm ? 'lokasi parkir' : 'parking hubs'}`
                      : `${evHubs.length} ${isBm ? 'stesen EV' : 'EV stations'}`}
                </span>
              </div>
              <h2 className="no-mobile-clamp text-base sm:text-lg font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
                {activePage === 'overview'
                  ? isBm
                    ? 'Carian Petak Letak Kereta & Stesen Pengecas EV'
                    : 'Smart Parking & EV Charging Bay Finder'
                  : activePage === 'parking'
                    ? isBm
                      ? 'Parking'
                      : 'Parking'
                    : isBm
                      ? 'EV Charging'
                      : 'EV Charging'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activePage !== 'overview' && (
              <button
                type="button"
                onClick={() =>
                  openDedicatedPage(activePage === 'parking' ? 'ev' : 'parking')
                }
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-stone-900 hover:bg-stone-800 border border-white/15 text-xs font-bold text-stone-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {activePage === 'parking' ? (
                  <>
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    <span>EV Charging</span>
                  </>
                ) : (
                  <>
                    <Car className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Parking</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* PAGE 1: OVERVIEW WITH TWO CLICKABLE CAPSULES (PARKING & EV CHARGING) */}
        {activePage === 'overview' && (
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="max-w-5xl mx-auto space-y-6">
              {/* Two Clickable Capsules */}
              <section aria-label="Choose Parking or EV Charging" className="space-y-3">
                <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                  {isBm
                    ? 'Pilih kategori di bawah untuk membuka halaman penuh rekod langsung terkini:'
                    : 'Select a category below to open its dedicated full-page live finder:'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Capsule 1: Parking */}
                  <button
                    type="button"
                    onClick={() => openDedicatedPage('parking')}
                    className="group w-full min-h-[72px] rounded-full px-5 py-3.5 bg-gradient-to-r from-emerald-950/90 via-[#0d241c] to-stone-900 hover:from-emerald-900/90 hover:to-stone-800 border-2 border-emerald-500/45 hover:border-emerald-400 shadow-xl flex items-center justify-between gap-4 text-left transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-11 h-11 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                        <Car className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-base sm:text-lg font-heading font-extrabold text-white leading-tight">
                          Parking
                        </div>
                        <div className="text-xs text-stone-300 mt-0.5 tabular-nums">
                          {parkingHubs.length > 0
                            ? `${parkingHubs.length} ${isBm ? 'rekod langsung' : 'live hubs'}`
                            : isBm
                              ? 'Semak rekod parkir langsung'
                              : 'Open Parking finder'}
                        </div>
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-emerald-500 text-stone-950 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>

                  {/* Capsule 2: EV Charging */}
                  <button
                    type="button"
                    onClick={() => openDedicatedPage('ev')}
                    className="group w-full min-h-[72px] rounded-full px-5 py-3.5 bg-gradient-to-r from-amber-950/80 via-[#1f1a0d] to-stone-900 hover:from-amber-900/80 hover:to-stone-800 border-2 border-amber-500/45 hover:border-amber-400 shadow-xl flex items-center justify-between gap-4 text-left transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-11 h-11 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                        <Zap className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-base sm:text-lg font-heading font-extrabold text-white leading-tight">
                          EV Charging
                        </div>
                        <div className="text-xs text-stone-300 mt-0.5 tabular-nums">
                          {evHubs.length > 0
                            ? `${evHubs.length} ${isBm ? 'stesen langsung' : 'live stations'}`
                            : isBm
                              ? 'Semak stesen EV langsung'
                              : 'Open EV Charging finder'}
                        </div>
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </div>
              </section>

              {/* Municipal Parking Policy & Rates (MDCH) */}
              <section className="p-4 sm:p-5 rounded-3xl bg-stone-950/85 border border-amber-500/30 shadow-xl space-y-4">
                <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                  <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-stone-100 tracking-tight">
                      {isBm
                        ? 'Polisi & Kadar Parkir Majlis (MDCH)'
                        : 'Municipal Parking Policy & Rates (MDCH)'}
                    </h3>
                    <p className="text-[11px] text-stone-400">
                      Official Cameron Highlands Parking Regulations
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="text-[11px] font-bold text-stone-400 block">
                          {isBm ? 'Waktu Operasi' : 'Operating Hours'}
                        </span>
                        <span className="text-xs text-stone-200 font-medium">
                          {isBm
                            ? 'Isnin hingga Ahad (termasuk cuti umum)'
                            : 'Monday to Sunday (including public holidays)'}
                        </span>
                        <span className="text-xs font-black text-amber-400 block tabular-nums">
                          8:00 AM – 6:00 PM
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Car className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="text-[11px] font-bold text-stone-400 block">
                          {isBm ? 'Kadar Sejam Standard' : 'Standard Hourly Rate'}
                        </span>
                        <span className="text-sm font-black text-white tabular-nums">
                          RM 0.60{' '}
                          <span className="text-xs font-normal text-stone-400">
                            / {isBm ? 'jam' : 'hour'}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-4 p-2.5 rounded-xl bg-stone-900 border border-white/5 tabular-nums">
                      <div>
                        <span className="text-[10px] font-bold text-stone-400 block">
                          {isBm ? 'Pas Harian' : 'Daily Pass'}
                        </span>
                        <span className="text-xs font-black text-white">RM 6.00</span>
                      </div>
                      <div className="h-6 w-px bg-white/10" />
                      <div className="text-right">
                        <span className="text-[10px] font-bold text-stone-400 block">
                          {isBm ? 'Pas Bulanan' : 'Monthly Pass'}
                        </span>
                        <span className="text-xs font-black text-white">RM 80.00</span>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5">
                      <Zap className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-bold text-stone-400 block">
                            {isBm ? 'Kaedah Pembayaran' : 'Payment Methods'}
                          </span>
                          <p className="text-xs text-stone-300 leading-snug">
                            {isBm
                              ? 'Bayar melalui aplikasi PahangGo atau kupon gores daripada penjual tempatan.'
                              : 'Pay digitally via PahangGo App or physical scratch coupons from local vendors.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowScan2PayModal(true)}
                          className="min-h-[40px] px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-stone-950 font-black text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
                        >
                          <QrCode className="w-4 h-4 shrink-0" />
                          <span>Scan2Pay</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-rose-950/30 border border-rose-500/30 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="text-xs font-black text-rose-300 block">
                      {isBm ? 'Penguatkuasaan & Kompaun' : 'Enforcement & Penalties'}
                    </span>
                    <p className="text-xs text-rose-200/85 leading-relaxed">
                      {isBm
                        ? 'Kegagalan mempamerkan kupon sah atau sesi digital aktif boleh dikenakan kompaun RM 30.00 – RM 300.00 (8 AM – 6 PM).'
                        : 'Failing to display valid coupons or maintain an active digital session results in municipal compounds between RM 30.00 – RM 300.00 (8 AM – 6 PM).'}
                    </p>
                  </div>
                </div>
              </section>

              {/* Local & Tourist Benefits */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-stone-950/85 border border-emerald-500/25 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      {isBm ? 'Manfaat Penduduk Tempatan' : 'For Locals'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    {isBm
                      ? 'Membantu penduduk mengenal pasti zon parkir yang kurang sesak semasa hujung minggu dan cuti sekolah.'
                      : 'Helps residents spot less congested parking zones during peak holiday weekends.'}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-stone-950/85 border border-teal-500/25 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-teal-300">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>{isBm ? 'Manfaat Pelancong' : 'For Visitors'}</span>
                  </div>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    {isBm
                      ? 'Semak lokasi parkir rasmi dan pengecas EV aktif terus sebelum tiba di Brinchang, Tanah Rata atau Kea Farm.'
                      : 'Check verified parking availability and live EV chargers before reaching Brinchang, Tanah Rata, or Kea Farm.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PAGE 2 & PAGE 3: DEDICATED PARKING VIEW OR DEDICATED EV CHARGING VIEW */}
        {activePage !== 'overview' && (
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5 touch-pan-y"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="max-w-5xl mx-auto space-y-5">
              {/* Mobile Quick Switcher between the 2 Dedicated Pages */}
              <div className="flex sm:hidden items-center gap-2">
                <button
                  type="button"
                  onClick={() => openDedicatedPage('parking')}
                  className={`flex-1 min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    activePage === 'parking'
                      ? 'bg-emerald-500 text-stone-950 border-emerald-400'
                      : 'bg-stone-900 text-stone-300 border-white/10'
                  }`}
                >
                  <Car className="w-4 h-4 shrink-0" />
                  <span>Parking</span>
                </button>
                <button
                  type="button"
                  onClick={() => openDedicatedPage('ev')}
                  className={`flex-1 min-h-[44px] px-4 py-2 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    activePage === 'ev'
                      ? 'bg-amber-400 text-stone-950 border-amber-300'
                      : 'bg-stone-900 text-stone-300 border-white/10'
                  }`}
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>EV Charging</span>
                </button>
              </div>

              {/* Compact MDCH Scan2Pay Quick Strip on Parking Page */}
              {activePage === 'parking' && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-stone-950/90 border border-cyan-500/25 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="text-xs text-stone-200 leading-snug">
                      <span className="font-bold text-white">MDCH Parking:</span>{' '}
                      <span className="tabular-nums">RM 0.60/hr · 8:00 AM – 6:00 PM</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScan2PayModal(true)}
                    className="min-h-[40px] px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-stone-950 font-black text-xs shadow-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all"
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>Scan2Pay QR</span>
                  </button>
                </div>
              )}

              {/* Search & Township Filter (shown when live records exist) */}
              {activeList.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={
                          activePage === 'parking'
                            ? isBm
                              ? 'Cari lokasi parkir atau pekan...'
                              : 'Search parking hub or township...'
                            : isBm
                              ? 'Cari stesen pengecas EV atau pekan...'
                              : 'Search EV charging station or township...'
                        }
                        className="w-full min-h-[42px] pl-9 pr-8 py-2 rounded-xl bg-stone-900 border border-white/15 text-xs text-stone-100 placeholder-stone-400 outline-none focus:border-emerald-400 transition-all"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="w-full sm:w-48">
                      <select
                        value={selectedTownship}
                        onChange={(e) => setSelectedTownship(e.target.value)}
                        className="w-full min-h-[42px] py-2 px-3 rounded-xl bg-stone-900 border border-white/15 text-xs font-semibold text-stone-200 outline-none cursor-pointer"
                      >
                        <option value="all">
                          {isBm ? 'Semua Pekan' : 'All Townships'}
                        </option>
                        <option value="Brinchang">Brinchang</option>
                        <option value="Tanah Rata">Tanah Rata</option>
                        <option value="Kea Farm">Kea Farm</option>
                        <option value="Kampung Raja">Kampung Raja</option>
                        <option value="Tringkap">Tringkap</option>
                        <option value="Ringlet">Ringlet</option>
                      </select>
                    </div>
                  </div>

                  {activePage === 'parking' && (
                    <div className="flex items-center gap-2 pt-1 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => setOnlyBypass(false)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          !onlyBypass
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
                        }`}
                      >
                        {isBm ? 'Semua Parkir' : 'All Parking'} ({parkingHubs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setOnlyBypass(true)}
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                          onlyBypass
                            ? 'bg-teal-600 text-white'
                            : 'bg-stone-900 text-stone-300 hover:text-white border border-white/10'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{isBm ? 'Zon Pintas Tempatan' : 'Local Bypass Zones'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Live Records Grid OR Honest Empty State */}
              {activeList.length === 0 ? (
                <div className="p-8 sm:p-10 text-center rounded-3xl bg-stone-950/90 border border-white/10 space-y-4">
                  <div
                    className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
                      activePage === 'parking'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                    }`}
                  >
                    {activePage === 'parking' ? (
                      <Car className="w-7 h-7" />
                    ) : (
                      <Zap className="w-7 h-7" />
                    )}
                  </div>

                  <div className="max-w-md mx-auto space-y-1.5">
                    <h3 className="text-base sm:text-lg font-heading font-extrabold text-white">
                      {activePage === 'parking'
                        ? isBm
                          ? 'Tiada rekod parkir langsung ditemui'
                          : 'No live parking records available'
                        : isBm
                          ? 'Tiada stesen pengecas EV langsung ditemui'
                          : 'No live EV charging stations available'}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-400 leading-relaxed">
                      {activePage === 'parking'
                        ? isBm
                          ? 'Tiada data tempat letak kereta langsung yang aktif buat masa ini. Lokasi parkir baharu akan dipaparkan secara automatik apabila diterbitkan.'
                          : 'There are currently no live parking complexes or bay availability records published. Verified live records will appear here automatically once added.'
                        : isBm
                          ? 'Tiada data stesen pengecas EV langsung yang aktif buat masa ini. Stesen EV baharu akan dipaparkan secara automatik apabila diterbitkan.'
                          : 'There are currently no live EV charging station records published. Verified station telemetry will appear here automatically once added.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActivePage('overview')}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>{isBm ? 'Kembali ke Pilihan' : 'Back to Finder'}</span>
                    </button>
                    {activePage === 'parking' && (
                      <button
                        type="button"
                        onClick={() => setShowScan2PayModal(true)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-4 h-4" />
                        <span>Scan2Pay MDCH</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : filteredList.length === 0 ? (
                <div className="p-8 text-center rounded-3xl bg-stone-950 border border-white/10 space-y-3">
                  <p className="text-sm font-bold text-stone-300">
                    {activePage === 'parking'
                      ? isBm
                        ? 'Tiada lokasi parkir sepadan dengan penapis anda.'
                        : 'No parking records match your search or township filter.'
                      : isBm
                        ? 'Tiada stesen EV sepadan dengan penapis anda.'
                        : 'No EV charging stations match your search or township filter.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedTownship('all');
                      setOnlyBypass(false);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Set Semula Penapis' : 'Reset Filters'}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredList.map((hub) =>
                    renderHubCard(
                      hub,
                      activePage === 'parking' ? 'parking' : 'ev'
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Full-View Modal: MDCH Scan2Pay QR Parkir */}
      {showScan2PayModal &&
        (() => {
          const adminCustomQr = visualBackgrounds.scan2PayQrUrl?.trim();
          const activePosterSrc =
            scan2PayFallbackStage === 0 && adminCustomQr
              ? safeSrc(adminCustomQr, bundledScan2PayPoster)
              : scan2PayFallbackStage <= 1
                ? bundledScan2PayPoster
                : '/assets/aistudio/scan3_9bb65ab1.jpeg';

          return (
            <div
              className="fixed inset-0 z-[160] bg-[#060f0c]/95 backdrop-blur-md flex flex-col overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Scan2Pay Cameron Highlands QR Parkir"
              onClick={() => setShowScan2PayModal(false)}
            >
              <header
                className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 min-h-[58px] py-3 border-b border-white/10 bg-[#08130f]/95"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 shrink-0">
                    <QrCode className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="no-mobile-clamp text-sm sm:text-base font-heading font-extrabold text-white leading-snug whitespace-normal break-words">
                      Scan2Pay @ Cameron Highlands
                    </h3>
                    <p className="no-mobile-clamp text-[11px] font-mono text-cyan-300 leading-tight whitespace-normal break-words">
                      MDCH QR Parkir
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowScan2PayModal(false)}
                  aria-label="Close Scan2Pay"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </header>

              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex justify-center p-3 sm:p-6"
                onClick={() => setShowScan2PayModal(false)}
              >
                <div
                  className="max-w-xl w-full my-auto flex flex-col items-center justify-center gap-3.5 pb-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  {posterLoadFailed ? (
                    <div className="w-full rounded-2xl border border-amber-500/35 bg-[#0f1f1a] p-6 text-center space-y-2">
                      <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                      <p className="text-sm font-bold text-white">
                        {isBm
                          ? 'Poster QR tidak dapat dimuatkan'
                          : 'QR Poster could not be loaded'}
                      </p>
                      <p className="text-xs text-stone-300">
                        {isBm
                          ? 'Semak sambungan internet anda atau cuba buka semula.'
                          : 'Check your connection or reopen to retry loading the poster.'}
                      </p>
                    </div>
                  ) : (
                    <img
                      src={activePosterSrc}
                      alt="MDCH Scan2Pay Cameron Highlands QR Parkir"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (scan2PayFallbackStage < 2) {
                          setScan2PayFallbackStage((prev) =>
                            prev === 0 ? 1 : 2
                          );
                        } else {
                          setPosterLoadFailed(true);
                        }
                      }}
                      className="w-auto h-auto max-w-full max-h-[calc(100dvh-20rem)] min-h-[200px] object-contain rounded-2xl shadow-2xl border border-white/15 bg-white"
                    />
                  )}

                  {/* Mobile-First Scan2Pay Action Panel */}
                  <div className="w-full rounded-2xl bg-[#0c1b15]/95 border border-white/10 p-3.5 sm:p-4 space-y-3 shadow-xl">
                    {/* 1. Primary Action Row: Save QR + Share QR (equal-width, >=44px touch targets) */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (activePosterSrc) {
                            void handleSaveQrToGallery(activePosterSrc);
                          }
                        }}
                        disabled={isSavingQr || posterLoadFailed || !activePosterSrc}
                        className="min-h-[46px] px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-950/50 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        {qrActionFeedback?.tone === 'success' && !isSavingQr ? (
                          <Check className="w-4 h-4 shrink-0" />
                        ) : (
                          <Download className="w-4 h-4 shrink-0" />
                        )}
                        <span className="truncate">
                          {isSavingQr
                            ? isBm
                              ? 'Menyimpan...'
                              : 'Saving...'
                            : isBm
                            ? 'Simpan QR ke Galeri'
                            : 'Save QR to Gallery'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (activePosterSrc) {
                            void handleShareQrPoster(activePosterSrc);
                          }
                        }}
                        disabled={isSharingQr || posterLoadFailed || !activePosterSrc}
                        className="min-h-[46px] px-3 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-cyan-950/50 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {isSharingQr
                            ? isBm
                              ? 'Berkongsi...'
                              : 'Sharing...'
                            : isBm
                            ? 'Kongsi QR'
                            : 'Share QR'}
                        </span>
                      </button>
                    </div>

                    {/* 3-Second Inline Confirmation / Status Feedback */}
                    {qrActionFeedback && (
                      <div
                        role="status"
                        className={`px-3 py-2 rounded-xl border text-xs font-semibold text-center leading-snug ${
                          qrActionFeedback.tone === 'success'
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : qrActionFeedback.tone === 'error'
                            ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                            : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                        }`}
                      >
                        {qrActionFeedback.message}
                      </div>
                    )}

                    {/* 2. Subtle Helper Instruction Text */}
                    <p className="text-[11px] sm:text-xs text-stone-300/90 text-center leading-relaxed">
                      {isBm
                        ? 'Simpan QR, kemudian buka e-dompet → Imbas → Muat naik dari Galeri'
                        : 'Save QR, then open your e-wallet → Scan → Upload from Gallery'}
                    </p>

                    {/* 3. Quick-Open E-Wallet Row */}
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-stone-400 text-center">
                        {isBm ? 'Buka E-Dompet Pantas' : 'Quick-Open E-Wallet'}
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {(
                          [
                            {
                              id: 'pahanggo',
                              label: 'PahangGo',
                              scheme: 'pahanggo://',
                              fallback:
                                typeof navigator !== 'undefined' &&
                                /iPhone|iPad|iPod/i.test(navigator.userAgent)
                                  ? 'https://apps.apple.com/my/search?term=PahangGo'
                                  : 'https://play.google.com/store/search?q=PahangGo&c=apps',
                              badgeClass:
                                'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
                            },
                            {
                              id: 'tng',
                              label: "Touch 'n Go eWallet",
                              scheme: 'tngd://',
                              fallback:
                                'https://www.touchngo.com.my/consumer/ewallet/',
                              badgeClass:
                                'bg-blue-500/20 text-blue-300 border-blue-400/35',
                            },
                            {
                              id: 'mae',
                              label: 'MAE',
                              scheme: 'mae://',
                              fallback:
                                'https://www.maybank2u.com.my/maybank2u/malaysia/en/personal/services/digital_banking/mae_by_maybank2u.page',
                              badgeClass:
                                'bg-amber-500/20 text-amber-300 border-amber-400/35',
                            },
                          ] as const
                        ).map((wallet) => (
                          <button
                            key={wallet.id}
                            type="button"
                            onClick={() =>
                              handleOpenEWallet(
                                wallet.label,
                                wallet.scheme,
                                wallet.fallback
                              )
                            }
                            className="min-h-[44px] flex-1 min-w-[130px] px-3 py-2 rounded-full bg-[#132920] hover:bg-[#19362a] border border-white/15 hover:border-white/30 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                          >
                            <span
                              className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${wallet.badgeClass}`}
                            >
                              <Smartphone className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate">{wallet.label}</span>
                          </button>
                        ))}
                      </div>

                      {walletFallbackNotice && (
                        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-100 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            {isBm
                              ? `${walletFallbackNotice.name} tidak dibuka secara automatik?`
                              : `${walletFallbackNotice.name} didn't open automatically?`}
                          </span>
                          <a
                            href={walletFallbackNotice.storeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-amber-300 underline hover:text-amber-200"
                          >
                            <span>{isBm ? 'Buka Laman / Stor' : 'Get App / Web'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Existing Full Poster link preserved */}
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
                      <a
                        href={activePosterSrc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-cyan-200 font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isBm ? 'Buka Imej Penuh' : 'Open Full Poster'}</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
