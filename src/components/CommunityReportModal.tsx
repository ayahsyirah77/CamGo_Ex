/**
 * Community & Verified Notice Publishing Modal / Drawer
 * Fast 1-tap corridor & hazard chip publishing to Firestore ('camgo_hazards')
 * with bilingual EN/BM ticker formatting, 36h TTL, optional mile marker, GPS lock, and photo evidence.
 */

import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldAlert,
  ShieldCheck,
  X,
  Send,
  Loader2,
  CheckCircle2,
  MapPin,
  Camera,
  Navigation,
  Trash2,
} from 'lucide-react';
import {
  Language,
  CamgoHazard,
  CamgoHazardType,
  NormalizedCorridorCode,
  NormalizedHazardCategory,
} from '../types';
import { camgoHazardsService } from '../services/camgoHazardsService';
import { firebaseService } from '../services/firebase';
import { loadPassportStateLocal } from '../services/tripJournalService';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface CommunityReportModalProps {
  language: Language;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const HAZARD_TTL_MS = 24 * 60 * 60 * 1000; // 24-hour TTL unless marked continuous

interface CorridorChipDef {
  id: 'FT59_TAPAH' | 'FT185_SIMPANG_PULAI' | 'FT185_LOJING' | 'FT102_SG_KOYAN' | 'LOCAL_SPINE';
  corridor: NormalizedCorridorCode;
  corridorDetail: string;
  chipLabel: string;
  routeLabel: string;
  lat: number;
  lng: number;
}

const CORRIDOR_CHIPS: CorridorChipDef[] = [
  {
    id: 'FT59_TAPAH',
    corridor: 'FT59',
    corridorDetail: 'FT59_TAPAH',
    chipLabel: 'FT59 Tapah',
    routeLabel: 'Jalan Tapah–Cameron Highlands (FT59)',
    lat: 4.316,
    lng: 101.326,
  },
  {
    id: 'FT185_SIMPANG_PULAI',
    corridor: 'FT185',
    corridorDetail: 'FT185_SIMPANG_PULAI',
    chipLabel: 'FT185 Simpang Pulai',
    routeLabel: 'Jalan Simpang Pulai–Blue Valley (FT185)',
    lat: 4.558,
    lng: 101.345,
  },
  {
    id: 'FT185_LOJING',
    corridor: 'FT185',
    corridorDetail: 'FT185_GUA_MUSANG_LOJING',
    chipLabel: 'FT185 Lojing',
    routeLabel: 'Jalan Lojing–Gua Musang (FT185)',
    lat: 4.6185,
    lng: 101.482,
  },
  {
    id: 'FT102_SG_KOYAN',
    corridor: 'FT102',
    corridorDetail: 'FT102_SUNGAI_KOYAN',
    chipLabel: 'FT102 Sg. Koyan',
    routeLabel: 'Jalan Sungai Koyan–Ringlet (FT102)',
    lat: 4.289,
    lng: 101.592,
  },
  {
    id: 'LOCAL_SPINE',
    corridor: 'LOCAL',
    corridorDetail: 'LOCAL',
    chipLabel: 'Brinchang / Tanah Rata',
    routeLabel: 'Brinchang / Tanah Rata',
    lat: 4.4825,
    lng: 101.3845,
  },
];

interface HazardChipDef {
  hazardType: NormalizedHazardCategory;
  firestoreType: CamgoHazardType;
  label: string;
  enName: string;
  bmName: string;
  defaultSeverity: 'high' | 'medium' | 'low';
}

const HAZARD_CHIPS: HazardChipDef[] = [
  {
    hazardType: 'fallen_tree',
    firestoreType: 'fallen_tree',
    label: '🌳 Pokok Tumbang / Fallen Tree',
    enName: 'Fallen Tree',
    bmName: 'Pokok Tumbang',
    defaultSeverity: 'high',
  },
  {
    hazardType: 'landslide',
    firestoreType: 'landslide',
    label: '⛰️ Tanah Runtuh / Landslide',
    enName: 'Landslide',
    bmName: 'Tanah Runtuh',
    defaultSeverity: 'high',
  },
  {
    hazardType: 'flash_flood',
    firestoreType: 'flood',
    label: '🌊 Banjir Kilat / Flash Flood',
    enName: 'Flash Flood',
    bmName: 'Banjir Kilat',
    defaultSeverity: 'high',
  },
  {
    hazardType: 'road_closure',
    firestoreType: 'road_closure',
    label: '🚧 Jalan Ditutup / Road Blocked',
    enName: 'Road Blocked',
    bmName: 'Jalan Ditutup',
    defaultSeverity: 'high',
  },
  {
    hazardType: 'traffic_delay',
    firestoreType: 'sudden_congestion',
    label: '🚗 Kesesakan / Traffic Delay',
    enName: 'Traffic Delay',
    bmName: 'Kelewatan Trafik',
    defaultSeverity: 'medium',
  },
];

const compressImageFile = (
  file: File,
  maxWidth = 800,
  quality = 0.65
): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / img.width);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(src);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });

const CAMERON_GPS_HUBS = [
  { name: 'Tanah Rata', lat: 4.4715, lng: 101.3805 },
  { name: 'Brinchang', lat: 4.4905, lng: 101.3892 },
  { name: 'Kea Farm', lat: 4.5078, lng: 101.4088 },
  { name: 'Ringlet', lat: 4.4128, lng: 101.3812 },
  { name: 'Habu', lat: 4.4472, lng: 101.3838 },
  { name: 'Tringkap', lat: 4.5122, lng: 101.4215 },
  { name: 'Kuala Terla', lat: 4.5422, lng: 101.4182 },
  { name: 'Kampung Raja', lat: 4.5668, lng: 101.4112 },
  { name: 'Bertam Valley', lat: 4.4178, lng: 101.3985 },
  { name: 'Blue Valley', lat: 4.5888, lng: 101.4215 },
];

const resolveNearestCameronArea = (latitude: number, longitude: number): string => {
  let nearest = CAMERON_GPS_HUBS[0].name;
  let minSqDist = Infinity;
  for (const hub of CAMERON_GPS_HUBS) {
    const dLat = latitude - hub.lat;
    const dLng = longitude - hub.lng;
    const sqDist = dLat * dLat + dLng * dLng;
    if (sqDist < minSqDist) {
      minSqDist = sqDist;
      nearest = hub.name;
    }
  }
  return minSqDist < 0.04 ? `Near ${nearest}` : 'Cameron Highlands';
};

function clampFirestoreLat(val: number): number {
  if (!Number.isFinite(val)) return 4.4734;
  return Math.min(4.99, Math.max(4.01, Number(val.toFixed(6))));
}

function clampFirestoreLng(val: number): number {
  if (!Number.isFinite(val)) return 101.3787;
  return Math.min(101.99, Math.max(101.01, Number(val.toFixed(6))));
}

export const CommunityReportModal: React.FC<CommunityReportModalProps> = ({
  language,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const [selectedCorridorId, setSelectedCorridorId] = useState<CorridorChipDef['id']>('FT59_TAPAH');
  const [selectedHazardType, setSelectedHazardType] = useState<NormalizedHazardCategory>('fallen_tree');
  const [severity, setSeverity] = useState<'high' | 'medium' | 'low'>('high');
  const [milestoneInput, setMilestoneInput] = useState<string>('');
  const [notesInput, setNotesInput] = useState<string>('');
  const [isContinuous, setIsContinuous] = useState<boolean>(false);

  // Precise Location Sharing (Get Current GPS or corridor default)
  const [lat, setLat] = useState<number>(4.316);
  const [lng, setLng] = useState<number>(101.326);
  const [hasGpsLock, setHasGpsLock] = useState<boolean>(false);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Multimedia Support (Image Attachment)
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageUploading, setImageUploading] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState(false);
  const [duplicateIgnored, setDuplicateIgnored] = useState(false);

  const currentUser = firebaseService.getCurrentUser();
  const isVerifiedAdmin = currentUser?.role === 'admin';
  const isTitiwangsaRanger = loadPassportStateLocal(currentUser?.uid).totalCollected >= 13;

  const selectedCorridor = useMemo(
    () => CORRIDOR_CHIPS.find((c) => c.id === selectedCorridorId) || CORRIDOR_CHIPS[0],
    [selectedCorridorId]
  );

  const selectedHazard = useMemo(
    () => HAZARD_CHIPS.find((h) => h.hazardType === selectedHazardType) || HAZARD_CHIPS[0],
    [selectedHazardType]
  );

  const formattedNotices = useMemo(() => {
    const landmarkTrimmed = milestoneInput.trim();
    const noteTrimmed = notesInput.trim();
    const locationLabel = landmarkTrimmed
      ? `${landmarkTrimmed}, ${selectedCorridor.routeLabel}`
      : selectedCorridor.routeLabel;

    const noteSuffix = noteTrimmed ? ` — ${noteTrimmed}` : '';
    const titleEn = `⚠️ ROAD ALERT (${selectedCorridor.corridor}): ${selectedHazard.enName} at ${locationLabel}${noteSuffix}`;
    const titleBm = `⚠️ AMARAN JALAN (${selectedCorridor.corridor}): ${selectedHazard.bmName} di ${locationLabel}${noteSuffix}`;

    const summaryEn = `${selectedHazard.enName} reported at ${locationLabel}. ${noteTrimmed || 'Drive with caution and check alternative corridors.'}`;
    const summaryBm = `${selectedHazard.bmName} dilaporkan di ${locationLabel}. ${noteTrimmed || 'Pandu berhati-hati dan semak laluan alternatif.'}`;

    return { locationLabel, titleEn, titleBm, summaryEn, summaryBm };
  }, [milestoneInput, notesInput, selectedCorridor, selectedHazard]);

  if (!shouldRender) return null;

  const handleSelectCorridor = (chip: CorridorChipDef) => {
    setSelectedCorridorId(chip.id);
    if (!hasGpsLock) {
      setLat(chip.lat);
      setLng(chip.lng);
    }
  };

  const handleSelectHazard = (chip: HazardChipDef) => {
    setSelectedHazardType(chip.hazardType);
    setSeverity(chip.defaultSeverity);
  };

  const handleCaptureGps = () => {
    setIsLocating(true);
    setGpsStatus(null);
    if (!('geolocation' in navigator)) {
      setGpsStatus({
        type: 'error',
        text:
          language === 'bm'
            ? 'Geolocation tidak disokong oleh pelayar anda.'
            : 'Geolocation not supported by browser.',
      });
      setIsLocating(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = clampFirestoreLat(pos.coords.latitude);
        const nextLng = clampFirestoreLng(pos.coords.longitude);
        setLat(nextLat);
        setLng(nextLng);
        setHasGpsLock(true);
        setIsLocating(false);
        const area = resolveNearestCameronArea(nextLat, nextLng);
        setGpsStatus({
          type: 'success',
          text:
            language === 'bm'
              ? `GPS dikesan: ${area} (${nextLat.toFixed(5)}, ${nextLng.toFixed(5)})`
              : `GPS locked: ${area} (${nextLat.toFixed(5)}, ${nextLng.toFixed(5)})`,
        });
      },
      (err) => {
        console.warn('Geolocation capture warning:', err);
        setIsLocating(false);
        setGpsStatus({
          type: 'error',
          text:
            language === 'bm'
              ? 'Gagal mendapatkan GPS semasa. Menggunakan koordinat koridor lalai.'
              : 'Failed to capture GPS. Using selected corridor default coordinates.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageUploading(true);
    try {
      const compressed = await compressImageFile(file);
      setImageUrl(compressed);
    } catch (err) {
      console.warn('Image compression warning:', err);
    } finally {
      setImageUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = isContinuous ? 'never' : nowMs + HAZARD_TTL_MS;
      const author =
        currentUser?.displayName ||
        currentUser?.email ||
        (isVerifiedAdmin ? 'CamGo Verified Admin' : 'CamGo Community Driver');

      const milestoneSlug = milestoneInput
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24);
      const hazardId = `comm-rep-${selectedCorridor.corridor.toLowerCase()}-${
        milestoneSlug || selectedHazard.hazardType.replace(/_/g, '-')
      }-${nowMs.toString(36)}`;

      const safeLat = clampFirestoreLat(lat);
      const safeLng = clampFirestoreLng(lng);

      const sourceLabel = isVerifiedAdmin
        ? `CamGo Verified Notice • ${author}`
        : isTitiwangsaRanger
        ? `Titiwangsa Ranger Verified • ${author}`
        : `Community Report • ${author}`;

      const newHazard: CamgoHazard = {
        id: hazardId,
        corridor: selectedCorridor.corridor,
        corridorDetail: selectedCorridor.corridorDetail,
        locationLabel: formattedNotices.locationLabel,
        hazardType: selectedHazard.hazardType,
        type: selectedHazard.firestoreType,
        severity,
        title: formattedNotices.titleEn,
        titleEn: formattedNotices.titleEn,
        titleBm: formattedNotices.titleBm,
        titleMs: formattedNotices.titleBm,
        summary: formattedNotices.summaryEn,
        summaryEn: formattedNotices.summaryEn,
        summaryBm: formattedNotices.summaryBm,
        summaryMs: formattedNotices.summaryBm,
        description: formattedNotices.summaryEn,
        descriptionBm: formattedNotices.summaryBm,
        location: formattedNotices.locationLabel,
        landmark: formattedNotices.locationLabel,
        milestoneKm: null,
        lat: safeLat,
        lng: safeLng,
        source: sourceLabel,
        sourceName: sourceLabel,
        verified: isVerifiedAdmin || isTitiwangsaRanger,
        verifiedBy: isVerifiedAdmin
          ? 'admin'
          : isTitiwangsaRanger
          ? 'titiwangsa_ranger'
          : 'community',
        active: true,
        status: 'active',
        stillThereVotes: 1,
        clearedVotes: 0,
        isProvisional: false,
        extractionMethod: 'deterministic_nlp_fallback',
        createdAt: nowIso,
        reportedAt: nowIso,
        timestamp: nowIso,
        updatedAt: nowIso,
        isContinuous,
        isPersistent: isContinuous,
        expiresAt,
        imageUrl: imageUrl || undefined,
      };

      const saved = await camgoHazardsService.upsertActiveHazard(newHazard);
      const isDuplicate = saved.id !== newHazard.id;

      setIsSubmitting(false);
      setDuplicateIgnored(isDuplicate);
      setSuccessMessage(true);
      setMilestoneInput('');
      setNotesInput('');
      setIsContinuous(false);
      setImageUrl('');
      setGpsStatus(null);
      setHasGpsLock(false);

      if (onSuccess) onSuccess();

      setTimeout(() => {
        setSuccessMessage(false);
        setDuplicateIgnored(false);
        onClose();
      }, 1800);
    } catch (err: any) {
      console.error('[CommunityReportModal] Submission error:', err);
      setSubmitError(err?.message || 'Unable to publish alert. Please try again.');
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div className={`fixed inset-0 z-[999] flex flex-col bg-slate-950 overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="report" />
      <div className="relative z-10 w-full h-[100dvh] text-stone-100 overflow-hidden flex flex-col">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-3 border-b border-white/10 px-4 sm:px-6 py-3 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 shrink-0">
              {isVerifiedAdmin ? (
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : (
                <ShieldAlert className="w-5 h-5 sm:w-6 sm:h-6" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-lg text-white tracking-tight leading-snug whitespace-normal break-words">
                  {language === 'bm'
                    ? isVerifiedAdmin
                      ? 'Siarkan Notis Jalan Sah'
                      : 'Lapor Insiden / Amaran Jalan'
                    : isVerifiedAdmin
                    ? 'Publish Verified Road Notice'
                    : 'Fast Road Alert & Incident Report'}
                </h3>
                {isVerifiedAdmin && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300 uppercase">
                    Verified Admin
                  </span>
                )}
                {!isVerifiedAdmin && isTitiwangsaRanger && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono font-bold text-amber-300 uppercase">
                    Titiwangsa Ranger · Verified Reporter
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-400 leading-snug whitespace-normal break-words">
                {language === 'bm'
                  ? 'Disiarkan terus ke Ticker Live EN/BM & Peta CamGo (TTL 36 jam)'
                  : 'Publishes live to EN/BM Marquee Ticker & CamGo Map (36h TTL)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 pb-20 max-w-2xl w-full mx-auto space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {successMessage ? (
            <div className="p-6 rounded-2xl bg-emerald-950/80 border border-emerald-500/50 text-center space-y-2 animate-in zoom-in-95">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <h4 className="font-bold text-white text-base">
                {duplicateIgnored
                  ? language === 'bm'
                    ? 'Laporan Sudah Aktif (Diabaikan)'
                    : 'Incident Already Live (Duplicate Ignored)'
                  : language === 'bm'
                  ? 'Notis Disiarkan Secara Langsung!'
                  : 'Road Alert Posted Live!'}
              </h4>
              <p className="text-xs text-stone-300">
                {duplicateIgnored
                  ? language === 'bm'
                    ? 'Insiden yang sama telah pun dipaparkan pada Ticker Live, Telemetri Trafik & Peta.'
                    : 'This incident is already active on Live Ticker, Live Road Telemetry & the Map.'
                  : language === 'bm'
                  ? 'Amaran EN/BM kini disiarkan terus di Ticker Live, Telemetri Trafik dan peta Cameron Highlands.'
                  : 'Your bilingual EN/BM notice is now live on the Ticker, Live Road Telemetry, and map.'}
              </p>
            </div>
          ) : (
            <>
              {/* 1. Quick-Select Corridor Chips */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-300">
                  {language === 'bm' ? '1. Pilih Koridor Laluan' : '1. Quick-Select Corridor'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {CORRIDOR_CHIPS.map((chip) => {
                    const active = selectedCorridorId === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => handleSelectCorridor(chip)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-500/25 border-emerald-400 text-white shadow-sm'
                            : 'bg-stone-900/70 border-white/10 text-stone-300 hover:border-white/25'
                        }`}
                      >
                        {chip.chipLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Quick-Select Hazard Chips */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-300">
                  {language === 'bm' ? '2. Pilih Jenis Insiden' : '2. Quick-Select Hazard Type'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {HAZARD_CHIPS.map((chip) => {
                    const active = selectedHazardType === chip.hazardType;
                    return (
                      <button
                        key={chip.hazardType}
                        type="button"
                        onClick={() => handleSelectHazard(chip)}
                        className={`px-3 py-2.5 rounded-xl border text-left font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-white shadow-sm'
                            : 'bg-stone-900/70 border-white/10 text-stone-300 hover:border-white/25'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Optional Mile Marker / Landmark & Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="text-xs font-bold text-stone-300">
                    {language === 'bm'
                      ? '3. Batu / Mercu Tanda (Pilihan)'
                      : '3. Mile Marker / Landmark (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={milestoneInput}
                    onChange={(e) => setMilestoneInput(e.target.value)}
                    placeholder={
                      language === 'bm'
                        ? 'Contoh: Batu 18, Lata Iskandar, Seksyen 84'
                        : 'e.g. Batu 18, Lata Iskandar, Seksyen 84'
                    }
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-xs text-white focus:border-emerald-400 outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-300">
                    {language === 'bm' ? 'Tahap Keterukan' : 'Severity'}
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as 'high' | 'medium' | 'low')}
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-xs text-white focus:border-emerald-400 outline-none"
                  >
                    <option value="high">High / Urgent</option>
                    <option value="medium">Medium / Caution</option>
                    <option value="low">Low / Advisory</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-300">
                  {language === 'bm'
                    ? 'Nota Tambahan (Pilihan — e.g. 1 lorong dibuka / Bomba di lokasi)'
                    : 'Extra Note (Optional — e.g. 1 lane passable / Bomba on site)'}
                </label>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder={
                    language === 'bm'
                      ? 'Contoh: 1 lorong dibuka, kerja pembersihan sedang berjalan'
                      : 'e.g. 1 lane blocked, Bomba clearance underway'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-white/15 text-xs text-white focus:border-emerald-400 outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-stone-900/75 border border-white/10 hover:border-amber-400/40 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isContinuous}
                  onChange={(e) => setIsContinuous(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer shrink-0"
                />
                <div className="space-y-0.5 text-xs">
                  <span className="font-bold text-white block">
                    {language === 'bm'
                      ? 'Amaran Berterusan / Berpanjangan (Kekal aktif selepas 24 jam)'
                      : 'Continuous / Ongoing Warning (Keep active past 24 hours)'}
                  </span>
                  <span className="text-[11px] text-stone-400 block leading-snug">
                    {language === 'bm'
                      ? 'Secara lalai amaran luput selepas 24 jam. Tandakan untuk penutupan jalan kekal, tanah runtuh aktif atau nasihat cuaca berpanjangan sehingga diselesaikan.'
                      : 'Standard alerts auto-expire after 24h. Check this for persistent road closures, active landslides, or prolonged weather advisories until manually cleared.'}
                  </span>
                </div>
              </label>

              {/* Bilingual Live Ticker Preview */}
              <div className="p-3 rounded-2xl bg-amber-950/30 border border-amber-500/30 space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                  {language === 'bm' ? 'Pratonton Ticker Dwibahasa' : 'Live Bilingual Ticker Preview'}
                </div>
                <p className="text-[11px] font-semibold text-white leading-snug break-words">
                  {formattedNotices.titleEn}
                </p>
                <p className="text-[11px] font-medium text-stone-300 leading-snug break-words">
                  {formattedNotices.titleBm}
                </p>
              </div>

              {/* Location Sharing: GPS Capture & Lat/Lng */}
              <div className="p-3.5 rounded-2xl bg-stone-900/70 border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {language === 'bm'
                        ? hasGpsLock
                          ? 'Koordinat GPS Semasa Dikunci'
                          : 'Koordinat Lalai Koridor'
                        : hasGpsLock
                        ? 'Live GPS Coordinates Locked'
                        : 'Corridor Default Coordinates'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    disabled={isLocating}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                  >
                    {isLocating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Navigation className="w-3.5 h-3.5" />
                    )}
                    <span>{language === 'bm' ? 'Guna GPS Semasa' : 'Get Current GPS'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-stone-400">Latitude</span>
                    <input
                      type="number"
                      step="0.000001"
                      value={lat}
                      onChange={(e) => {
                        setHasGpsLock(true);
                        setLat(parseFloat(e.target.value) || selectedCorridor.lat);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-white/10 font-mono text-xs text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-stone-400">Longitude</span>
                    <input
                      type="number"
                      step="0.000001"
                      value={lng}
                      onChange={(e) => {
                        setHasGpsLock(true);
                        setLng(parseFloat(e.target.value) || selectedCorridor.lng);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-white/10 font-mono text-xs text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                {gpsStatus && (
                  <div
                    className={`px-3 py-2 rounded-xl text-[11px] font-medium border ${
                      gpsStatus.type === 'success'
                        ? 'bg-emerald-950/60 border-emerald-500/30 text-emerald-300'
                        : 'bg-amber-950/60 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    {gpsStatus.text}
                  </div>
                )}
              </div>

              {/* Multimedia Support: Image Upload & Preview */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-stone-300 flex items-center justify-between">
                  <span>
                    {language === 'bm'
                      ? 'Lampiran Foto (Pilihan)'
                      : 'Multimedia Evidence (Optional)'}
                  </span>
                  <span className="text-[10px] text-stone-400 font-mono">JPEG / PNG / WEBP</span>
                </label>

                {imageUrl ? (
                  <div className="relative rounded-2xl overflow-hidden border border-emerald-500/40 bg-stone-950 h-32 flex items-center justify-center">
                    <img src={imageUrl} alt="Incident Evidence" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-stone-900/80 hover:bg-red-600 text-stone-200 hover:text-white transition-colors cursor-pointer"
                      title="Remove image"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-white/20 hover:border-emerald-400/60 rounded-2xl p-3.5 flex flex-col items-center justify-center gap-1 bg-stone-950/60 cursor-pointer transition-colors group">
                    <div className="p-2 rounded-xl bg-stone-900 text-stone-400 group-hover:text-emerald-400 transition-colors">
                      {imageUploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />}
                    </div>
                    <span className="text-xs font-semibold text-stone-300 group-hover:text-white">
                      {language === 'bm' ? 'Klik untuk muat naik foto insiden' : 'Click to attach photo evidence'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                  {submitError}
                </div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-extrabold text-xs tracking-wider uppercase shadow-lg shadow-emerald-950 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>{language === 'bm' ? 'Menyiarkan Notis...' : 'Publishing Alert...'}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>
                      {language === 'bm'
                        ? isVerifiedAdmin
                          ? 'Siarkan Notis Sah Sekarang'
                          : 'Siarkan Amaran Jalan'
                        : isVerifiedAdmin
                        ? 'Publish Verified Notice Now'
                        : 'Post Live Road Alert'}
                    </span>
                  </>
                )}
              </button>
            </>
          )}
        </form>
      </div>
    </div>,
    document.body
  );
};
