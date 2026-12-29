import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  Upload,
  X,
  ArrowLeft,
  Flower2,
  History,
  CloudOff,
  RefreshCw,
  Trash2,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  MapPin,
  Database,
  CheckCircle2,
  Loader2,
  Leaf,
  HardDrive,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Language } from '../types';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  FloraHistoryRecord,
  FloraIdentificationResult,
  FloraLocale,
  FloraLocationTag,
  FloraQueuedRecord,
  MAX_RETRY_ATTEMPTS,
  StorageQuotaSummary,
  attachFloraSyncListeners,
  clearAllHistoryRecords,
  createThumbnailBlob,
  deleteHistoryRecord,
  enqueueFloraScan,
  flushFloraQueue,
  getAllHistoryRecords,
  getAllQueuedRecords,
  getStorageQuotaSummary,
  pruneOldestHistory,
  removeQueuedRecord,
  requestPersistentStorage,
  saveFloraHistory,
} from '../lib/floraStorage';

interface FloraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

type FloraTab = 'scan' | 'history' | 'queue';

interface ActiveResultView {
  id: string;
  createdAt: number;
  previewUrl: string;
  location?: FloraLocationTag;
  result: FloraIdentificationResult;
}

const MAX_SCAN_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode image'));
    reader.readAsDataURL(blob);
  });
}

async function compressImageToScanBlobs(
  input: Blob | HTMLVideoElement
): Promise<{ scanBlob: Blob; thumbnailBlob: Blob }> {
  const sourceWidth =
    input instanceof HTMLVideoElement ? input.videoWidth || 1280 : 0;
  const sourceHeight =
    input instanceof HTMLVideoElement ? input.videoHeight || 720 : 0;

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;
  let fallbackObjectUrl: string | null = null;
  let naturalW = sourceWidth;
  let naturalH = sourceHeight;

  if (!(input instanceof HTMLVideoElement)) {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(input);
        naturalW = bitmap.width;
        naturalH = bitmap.height;
      } catch {
        bitmap = null;
      }
    }
    if (!bitmap) {
      fallbackObjectUrl = URL.createObjectURL(input);
      fallbackImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Unsupported or unreadable image file'));
        img.src = fallbackObjectUrl!;
      });
      naturalW = fallbackImg.naturalWidth || 1280;
      naturalH = fallbackImg.naturalHeight || 960;
    }
  }

  try {
    const scale = Math.min(1, MAX_SCAN_DIMENSION / Math.max(naturalW, naturalH, 1));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    if (input instanceof HTMLVideoElement) {
      ctx.drawImage(input, 0, 0, targetW, targetH);
    } else if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    } else if (fallbackImg) {
      ctx.drawImage(fallbackImg, 0, 0, targetW, targetH);
    }

    const scanBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to compress flora image'))),
        'image/jpeg',
        JPEG_QUALITY
      );
    });

    const thumbnailBlob = await createThumbnailBlob(scanBlob, 360);
    return { scanBlob, thumbnailBlob };
  } finally {
    if (bitmap) {
      bitmap.close();
    }
    if (fallbackObjectUrl) {
      URL.revokeObjectURL(fallbackObjectUrl);
    }
  }
}

function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const FloraScannerModal: React.FC<FloraScannerModalProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const isBm = language === 'bm';
  const floraLocale: FloraLocale = isBm ? 'ms-MY' : 'en';

  const [activeTab, setActiveTab] = useState<FloraTab>('scan');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [trailLabelInput, setTrailLabelInput] = useState('');
  const [gpsLocation, setGpsLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isFetchingGps, setIsFetchingGps] = useState(false);

  const [activeResult, setActiveResult] = useState<ActiveResultView | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [syncToast, setSyncToast] = useState<string | null>(null);

  const [historyRecords, setHistoryRecords] = useState<FloraHistoryRecord[]>([]);
  const [queuedRecords, setQueuedRecords] = useState<FloraQueuedRecord[]>([]);
  const [historyThumbUrls, setHistoryThumbUrls] = useState<Record<string, string>>({});
  const [queueThumbUrls, setQueueThumbUrls] = useState<Record<string, string>>({});
  const [quotaSummary, setQuotaSummary] = useState<StorageQuotaSummary | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setCameraActive(false);
  }, []);

  const refreshLocalStores = useCallback(async () => {
    const [hist, queue, quota] = await Promise.all([
      getAllHistoryRecords(),
      getAllQueuedRecords(),
      getStorageQuotaSummary(),
    ]);
    setHistoryRecords(hist);
    setQueuedRecords(queue);
    setQuotaSummary(quota);
  }, []);

  // Generate and clean up Blob object URLs safely for History thumbnails
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const rec of historyRecords) {
      if (rec.thumbnailBlob instanceof Blob) {
        nextUrls[rec.id] = URL.createObjectURL(rec.thumbnailBlob);
      }
    }
    setHistoryThumbUrls(nextUrls);
    return () => {
      Object.values(nextUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [historyRecords]);

  // Generate and clean up Blob object URLs safely for Queue thumbnails
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const rec of queuedRecords) {
      if (rec.imageBlob instanceof Blob) {
        nextUrls[rec.id] = URL.createObjectURL(rec.imageBlob);
      }
    }
    setQueueThumbUrls(nextUrls);
    return () => {
      Object.values(nextUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [queuedRecords]);

  // Revoke activeResult previewUrl on change/unmount
  useEffect(() => {
    const urlToRevoke = activeResult?.previewUrl;
    return () => {
      if (urlToRevoke && urlToRevoke.startsWith('blob:')) {
        URL.revokeObjectURL(urlToRevoke);
      }
    };
  }, [activeResult]);

  // Online/offline state tracking
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initial load + background/online sync listener while modal is mounted
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setConfirmClearHistory(false);
      return;
    }

    void refreshLocalStores();

    const detach = attachFloraSyncListeners((syncedCount) => {
      if (syncedCount > 0) {
        setSyncToast(
          isBm
            ? `${syncedCount} imbasan flora berjaya diselaraskan`
            : `Synced ${syncedCount} queued flora scan(s)`
        );
        void refreshLocalStores();
      }
    });

    return () => {
      detach();
      stopCamera();
    };
  }, [isOpen, isBm, refreshLocalStores, stopCamera]);

  // Auto-dismiss sync toast after 5 seconds
  useEffect(() => {
    if (!syncToast) return;
    const t = window.setTimeout(() => setSyncToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [syncToast]);

  // Attach active MediaStream reliably after React renders <video>
  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const videoEl = videoRef.current;
    if (videoEl.srcObject !== streamRef.current) {
      videoEl.srcObject = streamRef.current;
    }
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
      setCameraReady(true);
    }
    void videoEl.play().catch(() => {});
  }, [cameraActive]);

  const startCamera = async () => {
    setCameraError(null);
    setErrorBanner(null);
    setQueuedNotice(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isBm
          ? 'Kamera langsung tidak disokong pada pelayar ini. Sila muat naik foto dari galeri.'
          : 'Live camera preview is unavailable on this browser. Please upload a photo from your gallery.'
      );
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraReady(false);
      setCameraActive(true);
    } catch {
      setCameraError(
        isBm
          ? 'Akses kamera ditolak atau tiada kamera dikesan. Gunakan butang Muat Naik dari Galeri di bawah.'
          : 'Camera permission denied or no camera available. Use Upload from Gallery below.'
      );
      setCameraReady(false);
      setCameraActive(false);
    }
  };

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setIsFetchingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLocation({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setIsFetchingGps(false);
      },
      () => {
        setIsFetchingGps(false);
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  };

  const buildLocationTag = (): FloraLocationTag | undefined => {
    const cleanLabel = trailLabelInput.trim();
    if (!gpsLocation && !cleanLabel) return undefined;
    return {
      ...(gpsLocation ? { lat: gpsLocation.lat, lng: gpsLocation.lng } : {}),
      ...(cleanLabel ? { trailLabel: cleanLabel } : {}),
    };
  };

  const processFloraBlobs = async (scanBlob: Blob, thumbnailBlob: Blob) => {
    setIsAnalyzing(true);
    setErrorBanner(null);
    setQueuedNotice(null);
    setActiveResult(null);

    await requestPersistentStorage();
    const locationTag = buildLocationTag();

    const queueLocally = async (reason: string) => {
      await enqueueFloraScan({
        imageBlob: scanBlob,
        mimeType: 'image/jpeg',
        locale: floraLocale,
        location: locationTag,
        lastError: reason,
      });
      setQueuedNotice(
        isBm
          ? 'Menunggu Sambungan: Foto telah dimampatkan dan disimpan dengan selamat di luar talian. Ia akan diimbas secara automatik apabila isyarat kembali.'
          : 'Queued for Auto-Sync: Your compressed photo is saved safely offline and will be identified automatically once highland signal returns.'
      );
      await refreshLocalStores();
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await queueLocally(isBm ? 'Tiada sambungan internet' : 'Device offline');
      setIsAnalyzing(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('image', scanBlob, `flora-scan-${Date.now()}.jpg`);
      formData.append('locale', floraLocale);
      if (locationTag) {
        formData.append('location', JSON.stringify(locationTag));
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 22000);

      let response = await fetch('/api/flora-scan', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      window.clearTimeout(timeoutId);

        const jsonFallbackController = new AbortController();
        const jsonFallbackTimer = window.setTimeout(() => jsonFallbackController.abort(), 22000);
        try {
          const base64Url = await blobToBase64(scanBlob);
          response = await fetch('/api/flora-scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64Url,
              mimeType: 'image/jpeg',
              locale: floraLocale,
              ...(locationTag ? { location: locationTag } : {}),
            }),
            signal: jsonFallbackController.signal,
          });
        } finally {
          window.clearTimeout(jsonFallbackTimer);
        }

      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        if (response.status === 404) {
          await queueLocally(
            isBm
              ? 'Laluan /api/flora-scan belum aktif (HTTP 404). Foto disimpan dalam baris gilir.'
              : 'Flora Scanner route (/api/flora-scan) returned HTTP 404. Photo saved safely to queue.'
          );
          setQueuedNotice(
            isBm
              ? 'Pelayan Imbasan Flora (/api/flora-scan) memulangkan HTTP 404 pada hos ini. Foto anda telah disimpan dalam Baris Gilir; pastikan versi pelayan terkini telah diterbitkan.'
              : 'Flora Scanner API (/api/flora-scan) returned HTTP 404 on this host. Your photo was saved safely in Retry Queue \u2014 please ensure the latest deployment is live.'
          );
          setIsAnalyzing(false);
          return;
        }
        if (response.status >= 500 || response.status === 429 || response.status === 408) {
          await queueLocally(errPayload?.error || `HTTP ${response.status}`);
          setIsAnalyzing(false);
          return;
        }
        throw new Error(errPayload?.error || `HTTP ${response.status}`);
      }

      const data = await response.json();
      if (!data?.ok || !data?.result) {
        throw new Error(data?.error || 'Invalid AI flora response');
      }

      const savedRecord: FloraHistoryRecord = {
        id: `flora-h-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
        thumbnailBlob,
        location: locationTag,
        result: data.result as FloraIdentificationResult,
      };

      await saveFloraHistory(savedRecord);
      await refreshLocalStores();

      setActiveResult({
        id: savedRecord.id,
        createdAt: savedRecord.createdAt,
        previewUrl: URL.createObjectURL(scanBlob),
        location: savedRecord.location,
        result: savedRecord.result,
      });
    } catch (err: any) {
      const msg = String(err?.message || 'Network unavailable');
      const isNetworkOrTimeout =
        err?.name === 'AbortError' ||
        /network|failed to fetch|offline|timeout|load failed/i.test(msg);

      if (isNetworkOrTimeout) {
        await queueLocally(msg);
      } else {
        setErrorBanner(msg);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCaptureCamera = async () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    try {
      if (videoEl.videoWidth === 0 || videoEl.readyState < 2) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(
            () => reject(new Error(isBm ? 'Kamera masih dimulakan. Sila tunggu sebentar dan cuba lagi.' : 'Camera feed is still warming up. Please try again in a moment.')),
            1800
          );
          const onReady = () => {
            if (videoEl.videoWidth > 0 && videoEl.readyState >= 2) {
              window.clearTimeout(timeout);
              videoEl.removeEventListener('loadeddata', onReady);
              resolve();
            }
          };
          videoEl.addEventListener('loadeddata', onReady);
        });
      }
      const { scanBlob, thumbnailBlob } = await compressImageToScanBlobs(videoEl);
      stopCamera();
      await processFloraBlobs(scanBlob, thumbnailBlob);
    } catch (err: any) {
      setErrorBanner(err?.message || (isBm ? 'Gagal menangkap imej kamera.' : 'Failed to capture camera frame.'));
    }
  };

  const handleGalleryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      stopCamera();
      const { scanBlob, thumbnailBlob } = await compressImageToScanBlobs(file);
      await processFloraBlobs(scanBlob, thumbnailBlob);
    } catch (err: any) {
      setErrorBanner(
        err?.message ||
          (isBm ? 'Gagal memproses fail imej.' : 'Failed to read and compress selected image.')
      );
    }
  };

  const handleRetryQueueNow = async () => {
    setIsSyncingQueue(true);
    try {
      const res = await flushFloraQueue({ forceRetry: true });
      await refreshLocalStores();
      if (res.syncedCount > 0) {
        setSyncToast(
          isBm
            ? `${res.syncedCount} imbasan flora berjaya diselaraskan`
            : `Synced ${res.syncedCount} queued flora scan(s)`
        );
      }
    } finally {
      setIsSyncingQueue(false);
    }
  };

  const handlePruneHistory = async () => {
    await pruneOldestHistory(25);
    await refreshLocalStores();
  };

  if (!shouldRender) return null;

  const renderToxicityBadge = (toxicity: FloraIdentificationResult['toxicity']) => {
    if (toxicity === 'safe') {
      return (
        <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
              {isBm ? 'Selamat / Tidak Beracun' : 'Safe / Non-Toxic'}
            </div>
          </div>
        </div>
      );
    }
    if (toxicity === 'caution') {
      return (
        <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-400/45 flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-black uppercase tracking-wider text-amber-300">
              {isBm ? 'Berjaga-jaga / Perengsa Ringan' : 'Caution / Mild Irritant'}
            </div>
          </div>
        </div>
      );
    }
    if (toxicity === 'toxic') {
      return (
        <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-400/55 flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-black uppercase tracking-wider text-rose-300">
              {isBm ? 'Beracun / Berbahaya' : 'Toxic / Poisonous'}
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="p-3 rounded-2xl bg-stone-800/80 border border-white/15 flex items-center gap-2.5">
        <HelpCircle className="w-5 h-5 text-stone-300 shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-black uppercase tracking-wider text-stone-200">
            {isBm ? 'Status Keselamatan Tidak Pasti' : 'Unknown Safety Profile'}
          </div>
        </div>
      </div>
    );
  };

  const renderConfidenceLabel = (c: FloraIdentificationResult['confidence']) => {
    if (c === 'High') return isBm ? 'Tinggi' : 'High';
    if (c === 'Medium') return isBm ? 'Sederhana' : 'Medium';
    return isBm ? 'Rendah' : 'Low';
  };

  const renderStructuredResultCard = (view: ActiveResultView) => {
    const r = view.result;
    return (
      <div className="rounded-3xl bg-stone-950/95 border border-emerald-500/35 shadow-2xl overflow-hidden space-y-4 p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="w-full sm:w-44 aspect-[4/3] sm:aspect-square rounded-2xl overflow-hidden bg-stone-900 border border-white/10 shrink-0">
            <img
              src={view.previewUrl}
              alt={isBm ? r.commonNameMs : r.commonNameEn}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono font-bold text-emerald-300">
                {isBm ? 'Keyakinan' : 'Confidence'}: {renderConfidenceLabel(r.confidence)}
              </span>
              {r.databaseMatchSource && (
                <span className="text-[10.5px] font-mono text-stone-400">
                  {r.databaseMatchSource}
                </span>
              )}
            </div>

            <div>
              <h3 className="text-lg sm:text-xl font-heading font-black text-white leading-snug">
                {isBm ? r.commonNameMs : r.commonNameEn}
              </h3>
              <p className="text-xs text-stone-300 mt-0.5">
                {isBm ? `Nama Inggeris: ${r.commonNameEn}` : `Malay Name: ${r.commonNameMs}`}
              </p>
            </div>

            <div className="text-xs text-emerald-200 font-medium">
              <span className="italic font-semibold">{r.scientificName}</span>
              {r.family && r.family !== 'Unknown' && (
                <span className="text-stone-400"> Ã‚Â· {r.family}</span>
              )}
            </div>

            {view.location?.trailLabel && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-teal-300">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{view.location.trailLabel}</span>
              </div>
            )}
          </div>
        </div>

        {/* Prominent Color-Coded Toxicity & Safety Badge + Notes */}
        <div className="space-y-2">
          {renderToxicityBadge(r.toxicity)}
          <p className="text-xs text-stone-200 leading-relaxed px-1">{r.toxicityNotes}</p>
        </div>

        {/* Plant Profile Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-1 sm:col-span-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-400">
              {isBm ? 'Profil Tumbuhan' : 'Botanical Description'}
            </div>
            <p className="text-stone-200 leading-relaxed">{r.description}</p>
          </div>

          <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-teal-300">
              {isBm ? 'Status Asal' : 'Origin Status'}
            </div>
            <p className="text-stone-200 leading-relaxed">{r.originStatus}</p>
          </div>

          <div className="p-3 rounded-2xl bg-stone-900/90 border border-white/10 space-y-1">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-cyan-300">
              {isBm ? 'Habitat Tanah Tinggi' : 'Habitat'}
            </div>
            <p className="text-stone-200 leading-relaxed">{r.habitat}</p>
          </div>

          <div className="p-3 rounded-2xl bg-emerald-950/35 border border-emerald-500/25 space-y-1 sm:col-span-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Leaf className="w-3.5 h-3.5" />
              <span>{isBm ? 'Nota Pemuliharaan Hutan Simpan' : 'Forest Reserve Conservation'}</span>
            </div>
            <p className="text-stone-200 leading-relaxed">{r.conservationNote}</p>
          </div>
        </div>

        {/* Clear Safety Disclaimer */}
        <div className="p-3.5 rounded-2xl bg-amber-950/30 border border-amber-500/35 flex items-start gap-2.5 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isBm
              ? 'Penafian Keselamatan: Pengecaman AI hanyalah rujukan botani awal. Jangan sentuh getah, petik tumbuhan liar terlindung, atau makan mana-mana bahagian tumbuhan berdasarkan keputusan AI semata-mata.'
              : 'Safety Disclaimer: AI botanical identification is an informational guide only. Never touch sap, pick protected forest flora, or eat any wild plant based solely on AI output.'}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-[135] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Pengimbas Flora AI CamGo' : 'CamGo AI Flora Scanner'}
    >
      <FullPageModalBackdrop modalId="global" />

      <div className="relative z-10 w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden">
        {/* Compact Sticky Top App Bar */}
        <header className="shrink-0 flex items-center justify-between gap-2.5 px-3.5 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onClose}
              aria-label={isBm ? 'Kembali' : 'Back'}
              className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
              <Flower2 className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white leading-tight truncate">
                {isBm ? 'Pengimbas Flora AI CamGo' : 'CamGo AI Flora Scanner'}
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] font-medium mt-0.5">
                {isOnline ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Wifi className="w-3 h-3" />
                    <span>{isBm ? 'Dalam Talian' : 'Online'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <WifiOff className="w-3 h-3" />
                    <span>{isBm ? 'Luar Talian Ã‚Â· Mod Giliran' : 'Offline Ã‚Â· Queue Mode'}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Sub-Navigation Tabs */}
        <nav
          aria-label="Flora Scanner Sections"
          className="shrink-0 grid grid-cols-3 border-b border-white/10 bg-[#091712]/90 backdrop-blur-md px-2 sm:px-6"
        >
          <button
            type="button"
            onClick={() => setActiveTab('scan')}
            className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'scan'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-stone-400 hover:text-stone-200'
            }`}
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span>{isBm ? 'Imbas' : 'Scan'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'history'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-stone-400 hover:text-stone-200'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            <span>{isBm ? 'Sejarah' : 'History'}</span>
            {historyRecords.length > 0 && (
              <span className="tabular-nums text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-white/10 text-stone-200">
                {historyRecords.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`min-h-[46px] flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'queue'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-stone-400 hover:text-stone-200'
            }`}
          >
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>{isBm ? 'Giliran' : 'Queue'}</span>
            {queuedRecords.length > 0 && (
              <span className="tabular-nums text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300">
                {queuedRecords.length}
              </span>
            )}
          </button>
        </nav>

        {/* Sync Notification Toast */}
        {syncToast && (
          <div className="shrink-0 mx-3.5 sm:mx-6 mt-3 p-3 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-bold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{syncToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncToast(null)}
              className="text-emerald-200 hover:text-white p-1"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-5 pb-20 touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* ==============================================================
              TAB 1: SCAN (Live Rear Camera + Gallery Upload + Result Card)
             ============================================================== */}
          {activeTab === 'scan' && (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* Camera / Capture Card */}
              <div className="rounded-3xl bg-stone-950/90 border border-white/10 p-4 sm:p-5 space-y-4 shadow-xl">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-heading font-extrabold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {isBm
                        ? 'Kenal Pasti Bunga, Daun & Flora Tanah Tinggi'
                        : 'Identify Highland Flowers, Ferns & Wild Plants'}
                    </span>
                  </h3>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    {isBm
                      ? 'Gunakan kamera belakang atau muat naik foto dari galeri. Jika tiada isyarat di denai, imbasan akan disimpan luar talian dan diselaraskan secara automatik.'
                      : 'Use your rear camera or pick a photo from your gallery. In low-signal forest trails, scans queue safely offline and auto-sync when signal returns.'}
                  </p>
                </div>

                {/* Live Camera Viewfinder */}
                {cameraActive && (
                  <div className="relative rounded-2xl overflow-hidden bg-black border border-emerald-500/40 aspect-[4/3]">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      onLoadedMetadata={() => setCameraReady(true)}
                      onCanPlay={() => setCameraReady(true)}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={handleCaptureCamera}
                        disabled={isAnalyzing || !cameraReady}
                        className="min-h-[48px] px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-stone-950 font-black text-xs sm:text-sm shadow-xl flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
                      >
                        <Camera className="w-4 h-4" />
                        <span>
                          {!cameraReady
                            ? isBm
                              ? 'Memulakan Kamera...'
                              : 'Starting Camera...'
                            : isBm
                            ? 'Tangkap & Imbas'
                            : 'Capture & Identify'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="min-h-[48px] px-4 py-2.5 rounded-full bg-stone-900/90 hover:bg-stone-800 text-stone-200 border border-white/20 text-xs font-bold cursor-pointer"
                      >
                        {isBm ? 'Tutup' : 'Stop'}
                      </button>
                    </div>
                  </div>
                )}

                {cameraError && (
                  <div className="p-3 rounded-2xl bg-amber-950/35 border border-amber-500/35 text-xs text-amber-200 leading-relaxed">
                    {cameraError}
                  </div>
                )}

                {/* Two Action Buttons: Live Camera Scan + Upload from Gallery */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={cameraActive ? handleCaptureCamera : startCamera}
                    disabled={isAnalyzing}
                    className="min-h-[48px] px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-stone-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>
                      {cameraActive
                        ? isBm
                          ? 'Tangkap Gambar Sekarang'
                          : 'Capture Photo Now'
                        : isBm
                        ? 'Imbas Kamera Langsung'
                        : 'Live Camera Scan'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isAnalyzing}
                    className="min-h-[48px] px-4 py-3 rounded-2xl bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-stone-100 border border-white/15 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all"
                  >
                    <Upload className="w-4 h-4 text-teal-400 shrink-0" />
                    <span>{isBm ? 'Muat Naik dari Galeri' : 'Upload from Gallery'}</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleGalleryFileChange}
                    className="hidden"
                  />
                </div>

                {/* Optional Trail / Location Tag */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                  <input
                    type="text"
                    value={trailLabelInput}
                    onChange={(e) => setTrailLabelInput(e.target.value)}
                    placeholder={
                      isBm
                        ? 'Pilihan: Nama denai/kawasan (cth: Mossy Forest)'
                        : 'Optional: Trail or area note (e.g. Mossy Forest)'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 placeholder-stone-400 outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={handleLocateGps}
                    disabled={isFetchingGps}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-xs font-bold text-teal-300 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {isFetchingGps ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5" />
                    )}
                    <span className="tabular-nums">
                      {gpsLocation
                        ? `${gpsLocation.lat.toFixed(3)}, ${gpsLocation.lng.toFixed(3)}`
                        : isBm
                        ? 'Tag GPS'
                        : 'Tag GPS'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Analyzing Progress */}
              {isAnalyzing && (
                <div className="p-5 rounded-3xl bg-stone-950/90 border border-emerald-500/35 flex items-center gap-3 text-sm font-bold text-emerald-300">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>
                    {isBm
                      ? 'Menganalisis ciri botani & menyemak pangkalan data...'
                      : 'Analyzing botanical features & verifying taxonomy...'}
                  </span>
                </div>
              )}

              {/* Queued Offline Notice */}
              {queuedNotice && (
                <div className="p-4 rounded-3xl bg-amber-950/35 border border-amber-500/45 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                    <CloudOff className="w-4 h-4 shrink-0" />
                    <span>{isBm ? 'Menunggu Sambungan' : 'Queued'}</span>
                  </div>
                  <p className="text-xs text-amber-100 leading-relaxed">{queuedNotice}</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('queue')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold cursor-pointer"
                  >
                    {isBm ? 'Lihat Giliran Luar Talian' : 'View Pending Queue'}
                  </button>
                </div>
              )}

              {/* Error Banner */}
              {errorBanner && (
                <div className="p-4 rounded-3xl bg-rose-950/40 border border-rose-500/45 text-xs text-rose-200 leading-relaxed">
                  {errorBanner}
                </div>
              )}

              {/* Structured Mobile Result Card */}
              {activeResult && renderStructuredResultCard(activeResult)}
            </div>
          )}

          {/* ==============================================================
              TAB 2: SCAN HISTORY + STORAGE QUOTA MANAGER
             ============================================================== */}
          {activeTab === 'history' && (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* Storage Quota & Cache Control Card */}
              {quotaSummary && (
                <div className="p-4 rounded-3xl bg-stone-950/90 border border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs font-bold text-stone-100">
                      <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{isBm ? 'Storan Luar Talian & Kuota' : 'Offline Storage & Quota'}</span>
                    </div>
                    <span className="text-xs font-mono text-emerald-300 tabular-nums">
                      {formatBytesMb(quotaSummary.usageBytes)}
                      {quotaSummary.quotaBytes > 0
                        ? ` / ${formatBytesMb(quotaSummary.quotaBytes)} (${quotaSummary.usagePercent}%)`
                        : ''}
                    </span>
                  </div>

                  {quotaSummary.isNearQuota && (
                    <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {isBm
                          ? 'Storan peranti melebihi 80%. Pertimbangkan untuk memangkas sejarah lama (imbasan dalam giliran tidak akan dipadam).'
                          : 'Device storage is above 80%. Consider pruning oldest history (pending queue items are never deleted).'}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {!quotaSummary.persisted && (
                      <button
                        type="button"
                        onClick={async () => {
                          await requestPersistentStorage();
                          await refreshLocalStores();
                        }}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/15 text-stone-200 font-bold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Database className="w-3.5 h-3.5 text-teal-400" />
                        <span>{isBm ? 'Kekalkan Storan' : 'Enable Persistent Storage'}</span>
                      </button>
                    )}

                    {historyRecords.length > 25 && (
                      <button
                        type="button"
                        onClick={handlePruneHistory}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-bold cursor-pointer"
                      >
                        {isBm ? 'Pangkas Sejarah Lama (Simpan 25)' : 'Prune Oldest History (Keep 25)'}
                      </button>
                    )}

                    {historyRecords.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirmClearHistory) {
                            setConfirmClearHistory(true);
                            return;
                          }
                          await clearAllHistoryRecords();
                          setConfirmClearHistory(false);
                          await refreshLocalStores();
                        }}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold cursor-pointer ml-auto"
                      >
                        {confirmClearHistory
                          ? isBm
                            ? 'Sahkan Padam Semua'
                            : 'Tap Again to Confirm Clear'
                          : isBm
                          ? 'Padam Semua'
                          : 'Clear All'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* History List */}
              {historyRecords.length === 0 ? (
                <div className="p-8 text-center rounded-3xl bg-stone-950/90 border border-white/10 space-y-2">
                  <Flower2 className="w-9 h-9 text-stone-500 mx-auto" />
                  <h3 className="text-sm font-bold text-stone-200">
                    {isBm ? 'Belum ada sejarah imbasan flora' : 'No saved flora scans yet'}
                  </h3>
                  <p className="text-xs text-stone-400">
                    {isBm
                      ? 'Setiap tumbuhan yang dikenal pasti disimpan di sini untuk rujukan luar talian.'
                      : 'Every identified plant is saved locally in IndexedDB for instant offline reference.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {historyRecords.map((rec) => {
                    const thumbUrl = historyThumbUrls[rec.id] || '';
                    return (
                      <div
                        key={rec.id}
                        className="rounded-2xl bg-stone-950/90 border border-white/10 hover:border-emerald-500/40 p-3 flex gap-3 items-center shadow-lg transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const url = URL.createObjectURL(rec.thumbnailBlob);
                            setActiveResult({
                              id: rec.id,
                              createdAt: rec.createdAt,
                              previewUrl: url,
                              location: rec.location,
                              result: rec.result,
                            });
                            setActiveTab('scan');
                          }}
                          className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                        >
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-stone-900 border border-white/10 shrink-0">
                            {thumbUrl && (
                              <img
                                src={thumbUrl}
                                alt={isBm ? rec.result.commonNameMs : rec.result.commonNameEn}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs sm:text-sm font-bold text-white truncate">
                              {isBm ? rec.result.commonNameMs : rec.result.commonNameEn}
                            </div>
                            <div className="text-[11px] italic text-emerald-300 truncate">
                              {rec.result.scientificName}
                            </div>
                            <div className="text-[10px] text-stone-400 tabular-nums">
                              {new Date(rec.createdAt).toLocaleString()}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            await deleteHistoryRecord(rec.id);
                            await refreshLocalStores();
                          }}
                          aria-label={isBm ? 'Padam rekod' : 'Delete record'}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-stone-900 hover:bg-rose-950/60 text-stone-400 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==============================================================
              TAB 3: PENDING QUEUE (Low-Signal Offline Retries)
             ============================================================== */}
          {activeTab === 'queue' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="p-4 rounded-3xl bg-stone-950/90 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-white">
                    {isBm ? 'Giliran Segerak Luar Talian' : 'Pending Offline Queue'}
                  </h3>
                  <p className="text-xs text-stone-400">
                    {isBm
                      ? 'Diselaraskan secara automatik apabila sambungan kembali pulih.'
                      : 'Automatically synced when connection stabilizes (up to 5 retries).'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRetryQueueNow}
                  disabled={isSyncingQueue || queuedRecords.length === 0 || !isOnline}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-spin' : ''}`} />
                  <span>{isBm ? 'Cuba Semula Sekarang' : 'Retry Now'}</span>
                </button>
              </div>

              {queuedRecords.length === 0 ? (
                <div className="p-8 text-center rounded-3xl bg-stone-950/90 border border-white/10 space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
                  <h3 className="text-sm font-bold text-stone-200">
                    {isBm ? 'Tiada imbasan menunggu sambungan' : 'No pending scans in queue'}
                  </h3>
                </div>
              ) : (
                <div className="space-y-3">
                  {queuedRecords.map((item) => {
                    const thumbUrl = queueThumbUrls[item.id] || '';
                    const statusLabel =
                      item.status === 'syncing'
                        ? isBm
                          ? 'Sedang Diselaraskan'
                          : 'Syncing'
                        : item.status === 'failed'
                        ? isBm
                          ? 'Gagal'
                          : 'Failed'
                        : isBm
                        ? 'Menunggu Sambungan'
                        : 'Queued';

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-stone-950/90 border border-amber-500/30 flex items-center gap-3"
                      >
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-stone-900 border border-white/10 shrink-0">
                          {thumbUrl && (
                            <img src={thumbUrl} alt="Queued flora" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-amber-300">{statusLabel}</span>
                            <span className="text-[11px] font-mono text-stone-400 tabular-nums">
                              {item.attempts}/{MAX_RETRY_ATTEMPTS}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-300 tabular-nums">
                            {new Date(item.createdAt).toLocaleString()}
                          </div>
                          {item.lastError && (
                            <p className="text-[11px] text-rose-300 truncate">{item.lastError}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            await removeQueuedRecord(item.id);
                            await refreshLocalStores();
                          }}
                          aria-label={isBm ? 'Buang dari giliran' : 'Remove queued item'}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-stone-900 hover:bg-rose-950/60 text-stone-400 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
