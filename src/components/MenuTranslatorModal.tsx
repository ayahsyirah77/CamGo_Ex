import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  CameraOff,
  Upload,
  X,
  Languages,
  Copy,
  Check,
  Volume2,
  Square,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  WifiOff,
  Loader2,
  Info,
  ScanText,
  Pause,
  Play,
  ChevronUp,
  ChevronDown,
  Layers,
  RefreshCw,
  Pin,
  History,
  Trash2,
} from 'lucide-react';
import { Language } from '../types';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  getTranslatorQuotaStatus,
  recordSuccessfulTranslatorScan,
  TranslatorQuotaStatus,
} from '../utils/translatorQuota';

interface MenuTranslatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
}

type TranslatorMode = 'live' | 'manual';

type TargetLanguageOption = {
  value: 'English' | 'Bahasa Melayu' | 'Mandarin' | 'Tamil' | 'Japanese' | 'Korean';
  label: string;
  nativeLabel: string;
  speechLang: string;
};

const TARGET_LANGUAGES: TargetLanguageOption[] = [
  { value: 'English', label: 'English', nativeLabel: 'EN', speechLang: 'en-MY' },
  { value: 'Bahasa Melayu', label: 'Bahasa Melayu', nativeLabel: 'BM', speechLang: 'ms-MY' },
  { value: 'Mandarin', label: 'Mandarin', nativeLabel: '中文', speechLang: 'zh-CN' },
  { value: 'Tamil', label: 'Tamil', nativeLabel: 'தமிழ்', speechLang: 'ta-IN' },
  { value: 'Japanese', label: 'Japanese', nativeLabel: '日本語', speechLang: 'ja-JP' },
  { value: 'Korean', label: 'Korean', nativeLabel: '한국어', speechLang: 'ko-KR' },
];

interface TextRegionOverlay {
  original: string;
  translated: string;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

interface TranslationResult {
  hasText: boolean;
  detectedLanguage: string;
  summary: string;
  originalText: string;
  translatedText: string;
  regions: TextRegionOverlay[];
  contextNotes: Array<{ term: string; note: string }>;
  targetLanguage: string;
  model?: string;
}

interface TranslationHistoryItem {
  id: string;
  timestamp: number;
  pinned: boolean;
  detectedLanguage: string;
  targetLanguage: string;
  summary: string;
  originalText: string;
  translatedText: string;
  contextNotes: Array<{ term: string; note: string }>;
  regions?: TextRegionOverlay[];
}

interface CompressedImagePayload {
  base64: string;
  dataUrl: string;
  mimeType: string;
  sizeKb: number;
  width: number;
  height: number;
}

interface BoxDimensions {
  width: number;
  height: number;
}

const MAX_CAPTURE_DIM = 1024;
const CAPTURE_JPEG_QUALITY = 0.75;
const LIVE_CAPTURE_MAX_DIM = 720;
const LIVE_CAPTURE_QUALITY = 0.65;
const TRANSLATE_FETCH_TIMEOUT_MS = 16000;
const LIVE_SCAN_COOLDOWN_MS = 1500; // 1.5s throttle cooldown after completed scan
const RATE_LIMIT_BACKOFF_MS = 15000; // 15s pause after HTTP 429
const BUSY_BACKOFF_MS = 6000; // 6s gentle retry after 503/504 high demand
const MOTION_POLL_MS = 175; // 2 polls x 175ms = 350ms stability window
const SAMPLE_W = 64;
const SAMPLE_H = 36;
const MOTION_JITTER_THRESHOLD = 0.16; // tolerates handheld micro-tremor without resetting stability
const SIGNIFICANT_MOVE_THRESHOLD = 0.28; // aborts stale scan & clears old overlays on clear signboard shift
const SCENE_CHANGE_THRESHOLD = 0.055; // triggers fresh scan on distinct scene/menu shift
const REQUIRED_STEADY_POLLS = 2; // ~350ms stability window before scanning
const HISTORY_STORAGE_KEY = 'camgo_translator_history_v1';
const MAX_RECENT_HISTORY = 16;

function stripDataUrlPrefix(raw: string): string {
  return raw.replace(/^data:image\/[^;]+;base64,/i, '').trim();
}

function loadHistoryFromStorage(): TranslationHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.translatedText === 'string' &&
        typeof item.originalText === 'string'
    );
  } catch {
    return [];
  }
}

function persistHistoryToStorage(items: TranslationHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

function makeHistorySignature(originalText: string, targetLanguage: string): string {
  return `${originalText.trim().replace(/\s+/g, ' ').toLowerCase()}::${targetLanguage}`;
}

function sampleVideoLuma(video: HTMLVideoElement, sampleCanvas: HTMLCanvasElement): Uint8Array | null {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  sampleCanvas.width = SAMPLE_W;
  sampleCanvas.height = SAMPLE_H;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
  const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
  const luma = new Uint8Array(SAMPLE_W * SAMPLE_H);

  let nonZeroCount = 0;
  let maxLuma = 0;
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    const val = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    luma[i] = val;
    if (val > 2) nonZeroCount += 1;
    if (val > maxLuma) maxLuma = val;
  }

  // Reject uninitialized / all-black frames before first real exposure
  if (nonZeroCount < Math.floor(luma.length * 0.01) || maxLuma <= 3) {
    return null;
  }

  return luma;
}

function computeLumaDiff(a: Uint8Array | null, b: Uint8Array | null): number {
  if (!a || !b || a.length !== b.length) return 1;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(a[i] - b[i]);
  }
  return sum / (a.length * 255);
}

function captureVideoJpegFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  maxDim = MAX_CAPTURE_DIM,
  quality = CAPTURE_JPEG_QUALITY
): CompressedImagePayload | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (video.readyState < 2 || vw <= 0 || vh <= 0) return null;

  let targetW = vw;
  let targetH = vh;
  if (targetW > maxDim || targetH > maxDim) {
    if (targetW >= targetH) {
      targetH = Math.max(1, Math.round((vh * maxDim) / vw));
      targetW = maxDim;
    } else {
      targetW = Math.max(1, Math.round((vw * maxDim) / vh));
      targetH = maxDim;
    }
  }

  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, targetW, targetH);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = stripDataUrlPrefix(dataUrl);
  if (!base64) return null;

  const approxBytes = Math.round((base64.length * 3) / 4);
  return {
    base64,
    dataUrl,
    mimeType: 'image/jpeg',
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    width: targetW,
    height: targetH,
  };
}

/**
 * Capture ONLY the visible viewfinder Region of Interest (ROI) matching CSS `object-cover`,
 * resized to max width 720px and JPEG quality 0.65 so Gemini coordinates map 1:1 to screen overlay.
 */
function captureVideoRoiJpegFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  containerW: number,
  containerH: number,
  maxWidth = LIVE_CAPTURE_MAX_DIM,
  quality = LIVE_CAPTURE_QUALITY
): CompressedImagePayload | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (video.readyState < 2 || vw <= 0 || vh <= 0) return null;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (containerW > 0 && containerH > 0) {
    const videoAspect = vw / vh;
    const containerAspect = containerW / containerH;
    if (videoAspect > containerAspect) {
      sh = vh;
      sw = Math.max(1, vh * containerAspect);
      sx = (vw - sw) / 2;
    } else if (containerAspect > videoAspect) {
      sw = vw;
      sh = Math.max(1, vw / containerAspect);
      sy = (vh - sh) / 2;
    }
  }

  let targetW = sw;
  let targetH = sh;
  if (targetW > maxWidth) {
    targetH = Math.max(1, Math.round((sh * maxWidth) / sw));
    targetW = maxWidth;
  }
  targetW = Math.max(1, Math.round(targetW));
  targetH = Math.max(1, Math.round(targetH));

  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = stripDataUrlPrefix(dataUrl);
  if (!base64) return null;

  const approxBytes = Math.round((base64.length * 3) / 4);
  return {
    base64,
    dataUrl,
    mimeType: 'image/jpeg',
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    width: targetW,
    height: targetH,
  };
}

function getRenderedMediaRect(
  containerW: number,
  containerH: number,
  mediaW: number,
  mediaH: number,
  fit: 'cover' | 'contain'
) {
  if (!containerW || !containerH || !mediaW || !mediaH) {
    return { left: 0, top: 0, width: containerW, height: containerH };
  }
  const scale =
    fit === 'cover'
      ? Math.max(containerW / mediaW, containerH / mediaH)
      : Math.min(containerW / mediaW, containerH / mediaH);
  const renderedW = mediaW * scale;
  const renderedH = mediaH * scale;
  return {
    left: (containerW - renderedW) / 2,
    top: (containerH - renderedH) / 2,
    width: renderedW,
    height: renderedH,
  };
}

async function compressImageFile(file: File): Promise<CompressedImagePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode selected image.'));
      image.src = objectUrl;
    });

    let targetW = img.naturalWidth || img.width || MAX_CAPTURE_DIM;
    let targetH = img.naturalHeight || img.height || MAX_CAPTURE_DIM;

    if (targetW > MAX_CAPTURE_DIM || targetH > MAX_CAPTURE_DIM) {
      if (targetW >= targetH) {
        targetH = Math.max(1, Math.round((targetH * MAX_CAPTURE_DIM) / targetW));
        targetW = MAX_CAPTURE_DIM;
      } else {
        targetW = Math.max(1, Math.round((targetW * MAX_CAPTURE_DIM) / targetH));
        targetH = MAX_CAPTURE_DIM;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable for image compression.');
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', CAPTURE_JPEG_QUALITY);
    const base64 = stripDataUrlPrefix(dataUrl);
    if (!base64) {
      throw new Error('Failed to encode compressed image.');
    }

    const approxBytes = Math.round((base64.length * 3) / 4);
    return {
      base64,
      dataUrl,
      mimeType: 'image/jpeg',
      sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const MenuTranslatorModal: React.FC<MenuTranslatorModalProps> = ({
  isOpen,
  onClose,
  language,
}) => {
  const isBm = language === 'bm';
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);

  const [mode, setMode] = useState<TranslatorMode>('live');
  const [targetLanguage, setTargetLanguage] = useState<TargetLanguageOption['value']>('English');
  const [compressedImage, setCompressedImage] = useState<CompressedImagePayload | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [errorState, setErrorState] = useState<{
    message: string;
    isRateLimit?: boolean;
    isOffline?: boolean;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<'original' | 'translated' | string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  // Live viewfinder states
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'denied' | 'unavailable'>(
    'starting'
  );
  const [cameraError, setCameraError] = useState<string>('');
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState<string | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [isAutoScanPaused, setIsAutoScanPaused] = useState(false);
  const [frozenFrameUrl, setFrozenFrameUrl] = useState<string | null>(null);
  const [motionState, setMotionState] = useState<'steady' | 'moving' | 'translating'>('steady');
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [cooldownNowMs, setCooldownNowMs] = useState<number>(() => Date.now());
  const [showArOverlay, setShowArOverlay] = useState(true);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<TextRegionOverlay | null>(null);
  const [viewportDims, setViewportDims] = useState<BoxDimensions>({ width: 0, height: 0 });
  const [videoDims, setVideoDims] = useState<BoxDimensions>({ width: 640, height: 480 });
  const [quotaStatus, setQuotaStatus] = useState<TranslatorQuotaStatus>(() =>
    getTranslatorQuotaStatus()
  );
  const [isOverlayFading, setIsOverlayFading] = useState(false);

  // Pinned & Recent history state
  const [historyItems, setHistoryItems] = useState<TranslationHistoryItem[]>(() =>
    loadHistoryFromStorage()
  );
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAttemptIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const viewportContainerRef = useRef<HTMLDivElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Frame-diff & concurrency locks
  const isScanningRef = useRef(false);
  const activeTranslateAbortRef = useRef<AbortController | null>(null);
  const scanGenerationRef = useRef(0);
  const userAbortedScanRef = useRef(false);
  const lastCompletedAtRef = useRef(0);
  const rateLimitUntilRef = useRef(0);
  const prevPollSigRef = useRef<Uint8Array | null>(null);
  const lastScannedSigRef = useRef<Uint8Array | null>(null);
  const lastScannedLangRef = useRef<string>('');
  const steadyCountRef = useRef(0);

  // Latest-state refs to prevent stale closures in intervals
  const targetLanguageRef = useRef(targetLanguage);
  targetLanguageRef.current = targetLanguage;
  const isFrozenRef = useRef(isFrozen);
  isFrozenRef.current = isFrozen;
  const isAutoScanPausedRef = useRef(isAutoScanPaused);
  isAutoScanPausedRef.current = isAutoScanPaused;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech cancellation issues
      }
    }
    setSpeakingId(null);
  }, []);

  const stopCameraStream = useCallback(() => {
    cameraAttemptIdRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore pause errors
      }
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      scanGenerationRef.current += 1;
      if (activeTranslateAbortRef.current) {
        try {
          activeTranslateAbortRef.current.abort();
        } catch {
          // ignore abort failure
        }
        activeTranslateAbortRef.current = null;
      }
      stopCameraStream();
      stopSpeech();
      isScanningRef.current = false;
    };
  }, [stopCameraStream, stopSpeech]);

  const recordTranslationHistory = useCallback((nextResult: TranslationResult) => {
    if (!nextResult.hasText) return;
    const orig = nextResult.originalText.trim();
    const trans = nextResult.translatedText.trim();
    if (!orig && !trans) return;

    const sig = makeHistorySignature(orig || trans, nextResult.targetLanguage);
    setHistoryItems((prev) => {
      const existing = prev.find(
        (item) => makeHistorySignature(item.originalText || item.translatedText, item.targetLanguage) === sig
      );
      const entry: TranslationHistoryItem = {
        id: existing?.id || `tr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        pinned: existing?.pinned || false,
        detectedLanguage: nextResult.detectedLanguage,
        targetLanguage: nextResult.targetLanguage,
        summary: nextResult.summary,
        originalText: orig,
        translatedText: trans,
        contextNotes: nextResult.contextNotes,
        regions: nextResult.regions,
      };

      const withoutDup = prev.filter(
        (item) => makeHistorySignature(item.originalText || item.translatedText, item.targetLanguage) !== sig
      );
      const all = [entry, ...withoutDup];
      const pinned = all.filter((item) => item.pinned);
      const recent = all.filter((item) => !item.pinned).slice(0, MAX_RECENT_HISTORY);
      const merged = [...pinned, ...recent].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.timestamp - a.timestamp;
      });
      persistHistoryToStorage(merged);
      return merged;
    });
  }, []);

  const togglePinItem = useCallback((id: string) => {
    setHistoryItems((prev) => {
      const updated = prev
        .map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.timestamp - a.timestamp;
        });
      persistHistoryToStorage(updated);
      return updated;
    });
  }, []);

  const deleteHistoryItem = useCallback((id: string) => {
    setHistoryItems((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      persistHistoryToStorage(updated);
      return updated;
    });
  }, []);

  const clearRecentHistory = useCallback(() => {
    setHistoryItems((prev) => {
      const updated = prev.filter((item) => item.pinned);
      persistHistoryToStorage(updated);
      return updated;
    });
  }, []);

  const startCameraStream = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      stopCameraStream();
      const notice = isBm
        ? 'Kamera disekat atau tidak disokong — sila guna muat naik foto.'
        : 'Camera blocked — use photo upload below to scan menus or signs.';
      setCameraStatus('unavailable');
      setCameraError(notice);
      setCameraFallbackNotice(notice);
      return;
    }

    stopCameraStream();
    const attemptId = ++cameraAttemptIdRef.current;
    setCameraStatus('starting');
    setCameraError('');
    setCameraFallbackNotice(null);

    const requestWithTimeout = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
      let timeoutHandle: number | undefined;
      try {
        return await Promise.race([
          navigator.mediaDevices.getUserMedia(constraints),
          new Promise<never>((_, reject) => {
            timeoutHandle = window.setTimeout(() => {
              const timeoutErr = new Error('Camera initialization timed out');
              timeoutErr.name = 'TimeoutError';
              reject(timeoutErr);
            }, 8000);
          }),
        ]);
      } finally {
        if (timeoutHandle !== undefined) {
          window.clearTimeout(timeoutHandle);
        }
      }
    };

    try {
      let stream: MediaStream;
      try {
        stream = await requestWithTimeout({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (constraintErr: any) {
        const constraintErrName = String(constraintErr?.name || '');
        if (
          constraintErrName === 'OverconstrainedError' ||
          constraintErrName === 'ConstraintNotSatisfiedError'
        ) {
          stream = await requestWithTimeout({
            video: true,
            audio: false,
          });
        } else {
          throw constraintErr;
        }
      }

      if (!isMountedRef.current || attemptId !== cameraAttemptIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});

        // Wait briefly for video.readyState >= 2 && videoWidth > 0 && videoHeight > 0
        if (videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              videoEl.removeEventListener('loadeddata', onReady);
              videoEl.removeEventListener('canplay', onReady);
              videoEl.removeEventListener('playing', onReady);
              resolve();
            };
            const onReady = () => {
              if (videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
                finish();
              }
            };
            videoEl.addEventListener('loadeddata', onReady);
            videoEl.addEventListener('canplay', onReady);
            videoEl.addEventListener('playing', onReady);
            window.setTimeout(finish, 2200);
          });
        }

        if (!isMountedRef.current || attemptId !== cameraAttemptIdRef.current) {
          return;
        }

        if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
          setVideoDims({
            width: videoEl.videoWidth,
            height: videoEl.videoHeight,
          });
        }
      }

      setCameraStatus('ready');
    } catch (err: any) {
      if (!isMountedRef.current || attemptId !== cameraAttemptIdRef.current) {
        return;
      }
      stopCameraStream();
      const name = String(err?.name || '');
      const message = String(err?.message || '');
      const blockedByPolicyOrPermission =
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError' ||
        /permission|policy|denied|blocked|security/i.test(message);

      const fallbackNotice = blockedByPolicyOrPermission
        ? isBm
          ? 'Kamera disekat oleh pelayar/iframe — ambil atau muat naik foto untuk terjemah serta-merta.'
          : 'Camera blocked in this embedded browser frame — take or upload a photo to translate instantly.'
        : isBm
          ? 'Kamera langsung tidak tersedia — ambil atau muat naik foto untuk terjemah.'
          : 'Live camera is unavailable on this device — take or upload a photo below.';

      setCameraStatus(blockedByPolicyOrPermission ? 'denied' : 'unavailable');
      setCameraError(fallbackNotice);
      setCameraFallbackNotice(fallbackNotice);
    }
  }, [isBm, stopCameraStream]);

  // Reset & manage lifecycle when modal opens/closes or mode switches
  useEffect(() => {
    if (!isOpen) {
      scanGenerationRef.current += 1;
      if (activeTranslateAbortRef.current) {
        try {
          activeTranslateAbortRef.current.abort();
        } catch {
          // ignore abort failure
        }
        activeTranslateAbortRef.current = null;
      }
      stopCameraStream();
      stopSpeech();
      isScanningRef.current = false;
      setIsCompressing(false);
      setIsTranslating(false);
      setShowHistoryPanel(false);
      setErrorState(null);
      return;
    }

    if (mode === 'live') {
      setIsFrozen(false);
      setIsAutoScanPaused(false);
      setFrozenFrameUrl(null);
      setMotionState('steady');
      setErrorState(null);
      lastCompletedAtRef.current = 0;
      rateLimitUntilRef.current = 0;
      setCooldownUntilMs(0);
      prevPollSigRef.current = null;
      lastScannedSigRef.current = null;
      steadyCountRef.current = 0;
      startCameraStream();
    } else {
      stopCameraStream();
    }

    return () => {
      stopCameraStream();
    };
  }, [isOpen, mode, startCameraStream, stopCameraStream, stopSpeech]);

  // Ensure live video resumes cleanly when returning from the Saved History drawer
  useEffect(() => {
    if (!isOpen || mode !== 'live' || showHistoryPanel) return;
    const v = videoRef.current;
    if (v && streamRef.current) {
      if (v.srcObject !== streamRef.current) {
        v.srcObject = streamRef.current;
      }
      v.play().catch(() => {});
    }
  }, [isOpen, mode, showHistoryPanel]);

  // Auto-pause live auto-scan when tab goes into background
  useEffect(() => {
    if (!isOpen) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && modeRef.current === 'live') {
        setIsAutoScanPaused(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen]);

  // Live 1-second tick while 429 rate-limit backoff is active
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    setCooldownNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setCooldownNowMs(now);
      if (now >= cooldownUntilMs) {
        setCooldownUntilMs(0);
        setQuotaStatus(getTranslatorQuotaStatus(now));
        window.clearInterval(id);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntilMs]);

  // Keep rolling 60s quota countdown refreshed while active
  useEffect(() => {
    if (!isOpen) return;
    setQuotaStatus(getTranslatorQuotaStatus());
    const id = window.setInterval(() => {
      setQuotaStatus(getTranslatorQuotaStatus());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  // Measure live viewfinder container dimensions for accurate AR overlay mapping
  useEffect(() => {
    const el = viewportContainerRef.current;
    if (!el || !isOpen) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportDims({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isOpen, mode, compressedImage]);

  const sendTranslateRequest = useCallback(
    async (
      payload: CompressedImagePayload,
      lang: TargetLanguageOption['value'],
      scanType: 'live' | 'photo',
      isAutoLive = false
    ): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setErrorState({
          isOffline: true,
          message: isBm
            ? 'Anda sedang luar talian. Sambungkan internet dan cuba semula, atau semak sejarah tersimpan.'
            : 'You appear to be offline. Reconnect to translate new photos, or open Saved History.',
        });
        return false;
      }

      // Client-side localStorage quota check (zero Firestore reads/writes)
      const qCheck = getTranslatorQuotaStatus();
      setQuotaStatus(qCheck);
      if (qCheck.isDailyLimitReached) {
        setIsAutoScanPaused(true);
        setErrorState({
          isRateLimit: true,
          message: isBm
            ? `Had imbasan percuma harian (${qCheck.dailyCap}/${qCheck.dailyCap}) telah dicapai. Ia akan diset semula esok.`
            : `Daily free limit reached (${qCheck.dailyCap}/${qCheck.dailyCap} scans). Resets tomorrow — Freeze Frame & Clear remain available.`,
        });
        return false;
      }
      if (qCheck.isMinuteLimitReached) {
        const waitUntil = Date.now() + qCheck.minuteCooldownSeconds * 1000;
        rateLimitUntilRef.current = waitUntil;
        setCooldownUntilMs(waitUntil);
        setCooldownNowMs(Date.now());
        if (!isAutoLive) {
          setErrorState({
            isRateLimit: true,
            message: isBm
              ? `Berehat sebentar… imbasan seterusnya dalam ${qCheck.minuteCooldownSeconds}s`
              : `Cooling down… next scan in ${qCheck.minuteCooldownSeconds}s`,
          });
        }
        return false;
      }

      if (isScanningRef.current) return false;
      isScanningRef.current = true;
      const myGen = scanGenerationRef.current;
      userAbortedScanRef.current = false;

      if (isMountedRef.current) {
        setIsTranslating(true);
        if (scanType === 'live') {
          setMotionState('translating');
        }
        setErrorState(null);
      }

      const fetchController = new AbortController();
      activeTranslateAbortRef.current = fetchController;
      const timeoutHandle = window.setTimeout(() => fetchController.abort(), TRANSLATE_FETCH_TIMEOUT_MS);

      try {
        const cleanBase64 = stripDataUrlPrefix(payload.base64);
        if (!cleanBase64) {
          throw new Error(
            isBm ? 'Data imej tidak sah untuk diterjemah.' : 'Invalid image data for translation.'
          );
        }

        const response = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: fetchController.signal,
          body: JSON.stringify({
            imageBase64: cleanBase64,
            mimeType: payload.mimeType,
            targetLanguage: lang,
            uiLanguage: language,
            mode: scanType,
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (
          !isMountedRef.current ||
          !isOpenRef.current ||
          userAbortedScanRef.current ||
          scanGenerationRef.current !== myGen
        ) {
          return false;
        }

        if (!response.ok) {
          if (response.status === 429 || data?.code === 'RATE_LIMITED') {
            const backoffUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
            rateLimitUntilRef.current = backoffUntil;
            setCooldownUntilMs(backoffUntil);
            setCooldownNowMs(Date.now());
            setErrorState({
              isRateLimit: true,
              message: isBm
                ? 'Had permintaan AI sibuk (429). Auto-imbas dijeda 15 saat sebelum cuba semula...'
                : 'Translation limit reached (429). Auto-scan paused for 15s before retrying...',
            });
            return false;
          }

          if (
            response.status === 503 ||
            response.status === 504 ||
            data?.code === 'MODEL_BUSY'
          ) {
            const backoffUntil = Date.now() + BUSY_BACKOFF_MS;
            rateLimitUntilRef.current = backoffUntil;
            setCooldownUntilMs(backoffUntil);
            setCooldownNowMs(Date.now());
            if (!isAutoLive) {
              setErrorState({
                isRateLimit: true,
                message: isBm
                  ? 'Pelayan AI sedang sibuk sebentar. Mencuba semula secara automatik...'
                  : 'AI service is briefly busy. Cooling down 6 seconds before retry...',
              });
            }
            return false;
          }

          // Background live auto-scan silently ignores occasional unreadable-frame 502s and retries
          if (isAutoLive && (response.status === 502 || data?.code === 'INVALID_FORMAT')) {
            return false;
          }

          throw new Error(
            data?.error ||
              (isBm
                ? 'Gagal menterjemah imej. Sila cuba semula.'
                : 'Could not translate this frame. Please try again.')
          );
        }

        const nextRegions: TextRegionOverlay[] = Array.isArray(data.regions) ? data.regions : [];
        const hasReadableText =
          typeof data.hasText === 'boolean'
            ? data.hasText
            : Boolean(data.originalText || data.translatedText || nextRegions.length > 0);

        const nextResult: TranslationResult = {
          hasText: hasReadableText,
          detectedLanguage: data.detectedLanguage || 'Detected Text',
          summary: data.summary || '',
          originalText: data.originalText || '',
          translatedText: data.translatedText || '',
          regions: nextRegions,
          contextNotes: Array.isArray(data.contextNotes) ? data.contextNotes : [],
          targetLanguage: data.targetLanguage || lang,
          model: data.model,
        };

        // Increment quota ONLY on actual successful outgoing API scan response
        setQuotaStatus(recordSuccessfulTranslatorScan());

        if (scanType === 'photo' || hasReadableText) {
          setResult(nextResult);
          setIsOverlayFading(false);
          setSelectedRegion(null);
          if (hasReadableText) {
            recordTranslationHistory(nextResult);
          }
        }
        return true;
      } catch (err: any) {
        if (
          !isMountedRef.current ||
          !isOpenRef.current ||
          userAbortedScanRef.current ||
          scanGenerationRef.current !== myGen
        ) {
          return false;
        }
        const msg = String(err?.message || '');
        const isAbortTimeout = err?.name === 'AbortError' || /abort|timed out/i.test(msg);
        if (isAutoLive && isAbortTimeout) {
          const backoffUntil = Date.now() + BUSY_BACKOFF_MS;
          rateLimitUntilRef.current = backoffUntil;
          setCooldownUntilMs(backoffUntil);
          setCooldownNowMs(Date.now());
          return false;
        }

        const offline =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          /failed to fetch|networkerror|load failed/i.test(msg);

        setErrorState({
          isOffline: offline,
          message: offline
            ? isBm
              ? 'Sambungan internet terputus. Sila semak liputan anda.'
              : 'Network connection interrupted. Please check your signal.'
            : isAbortTimeout
              ? isBm
                ? 'Permintaan mengambil masa terlalu lama. Sila cuba semula.'
                : 'Translation request timed out. Please try again.'
              : msg ||
                (isBm
                  ? 'Ralat terjemahan berlaku. Sila cuba sebentar lagi.'
                  : 'Something went wrong while translating.'),
        });
        return false;
      } finally {
        window.clearTimeout(timeoutHandle);
        if (activeTranslateAbortRef.current === fetchController) {
          activeTranslateAbortRef.current = null;
        }
        if (scanGenerationRef.current === myGen) {
          isScanningRef.current = false;
          lastCompletedAtRef.current = Date.now();
          if (isMountedRef.current) {
            setIsTranslating(false);
            setMotionState('steady');
          }
        }
      }
    },
    [isBm, language, recordTranslationHistory]
  );

  // Trigger a live capture immediately (used both by auto-scanner and manual "Refresh Scan")
  const triggerLiveFrameScan = useCallback(
    async (force = false) => {
      if (isScanningRef.current) return;

      // If frozen and user explicitly triggers Refresh Scan / language switch, translate frozen still
      if (force && isFrozenRef.current && frozenFrameUrl) {
        rateLimitUntilRef.current = 0;
        setCooldownUntilMs(0);
        const cleanBase64 = stripDataUrlPrefix(frozenFrameUrl);
        if (cleanBase64) {
          await sendTranslateRequest(
            {
              base64: cleanBase64,
              dataUrl: frozenFrameUrl,
              mimeType: 'image/jpeg',
              sizeKb: Math.max(1, Math.round((cleanBase64.length * 3) / 4 / 1024)),
              width: videoDims.width,
              height: videoDims.height,
            },
            targetLanguageRef.current,
            'live',
            false
          );
        }
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }

      if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');
      if (!sampleCanvasRef.current) sampleCanvasRef.current = document.createElement('canvas');

      if (force) {
        rateLimitUntilRef.current = 0;
        setCooldownUntilMs(0);
        lastCompletedAtRef.current = 0;
        prevPollSigRef.current = null;
        lastScannedSigRef.current = null;
        lastScannedLangRef.current = '';
        steadyCountRef.current = 0;
        setFrozenFrameUrl(null);
        setIsFrozen(false);
        setIsAutoScanPaused(false);
        setSelectedRegion(null);
      }

      try {
        const sig = sampleVideoLuma(video, sampleCanvasRef.current);
        if (!sig && !force) return;

        const containerRect = viewportContainerRef.current?.getBoundingClientRect();
        const payload = captureVideoRoiJpegFrame(
          video,
          captureCanvasRef.current,
          containerRect?.width || viewportDims.width,
          containerRect?.height || viewportDims.height,
          LIVE_CAPTURE_MAX_DIM,
          LIVE_CAPTURE_QUALITY
        );
        if (!payload) return;

        setVideoDims({
          width: payload.width,
          height: payload.height,
        });

        const scanSucceeded = await sendTranslateRequest(
          payload,
          targetLanguageRef.current,
          'live',
          !force
        );

        // Lock frame signature ONLY after a completed translation response;
        // on transient errors/rate-limits, leave lastScannedSigRef unset so auto-scan retries smoothly
        if (scanSucceeded && sig) {
          lastScannedSigRef.current = sig;
          lastScannedLangRef.current = targetLanguageRef.current;
        }
      } catch {
        // Ensure lock cannot remain held even if canvas draw throws unexpectedly
        isScanningRef.current = false;
        if (isMountedRef.current) {
          setIsTranslating(false);
          setMotionState('steady');
        }
      }
    },
    [frozenFrameUrl, sendTranslateRequest, videoDims.height, videoDims.width]
  );

  // Live Auto-Scan loop with 64x36 stability detection, baseline non-zero guard & rate-limit cooldown
  useEffect(() => {
    if (
      !isOpen ||
      mode !== 'live' ||
      cameraStatus !== 'ready' ||
      isFrozen ||
      isAutoScanPaused ||
      showHistoryPanel
    ) {
      return;
    }

    if (!sampleCanvasRef.current) sampleCanvasRef.current = document.createElement('canvas');
    if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');

    const runPoll = () => {
      if (
        !isOpenRef.current ||
        modeRef.current !== 'live' ||
        isFrozenRef.current ||
        isAutoScanPausedRef.current
      ) {
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return;
      }

      if (isScanningRef.current) {
        setMotionState('translating');
        return;
      }

      const now = Date.now();
      if (now < rateLimitUntilRef.current) {
        return;
      }

      const currentSig = sampleVideoLuma(video, sampleCanvasRef.current!);
      if (!currentSig) {
        return;
      }

      if (!prevPollSigRef.current) {
        prevPollSigRef.current = currentSig;
        steadyCountRef.current = 1;
        setMotionState('steady');
        return;
      }

      const motionDiff = computeLumaDiff(currentSig, prevPollSigRef.current);
      prevPollSigRef.current = currentSig;

      // Abort stale in-flight scan & clear overlays when the camera moves significantly to a new signboard
      if (motionDiff > SIGNIFICANT_MOVE_THRESHOLD) {
        if (activeTranslateAbortRef.current) {
          try {
            activeTranslateAbortRef.current.abort();
          } catch {
            // ignore abort error
          }
          activeTranslateAbortRef.current = null;
          scanGenerationRef.current += 1;
          isScanningRef.current = false;
          setIsTranslating(false);
        }
        steadyCountRef.current = 0;
        lastScannedSigRef.current = null;
        setMotionState('moving');
        setIsOverlayFading(true);
        setResult(null);
        setSelectedRegion(null);
        return;
      }

      // Natural handheld micro-tremor (<= 0.16) keeps stability intact
      if (motionDiff > MOTION_JITTER_THRESHOLD) {
        steadyCountRef.current = 0;
        setMotionState('moving');
        return;
      }

      steadyCountRef.current += 1;
      setMotionState('steady');

      if (steadyCountRef.current < REQUIRED_STEADY_POLLS) {
        return;
      }

      // Enforce daily & rolling per-minute client quota before initiating auto-scan
      const liveQuota = getTranslatorQuotaStatus(now);
      if (liveQuota.isDailyLimitReached) {
        setQuotaStatus(liveQuota);
        setIsAutoScanPaused(true);
        return;
      }
      if (liveQuota.isMinuteLimitReached) {
        setQuotaStatus(liveQuota);
        return;
      }

      // Enforce 1.5s throttle cooldown AFTER previous scan completed
      if (lastCompletedAtRef.current > 0 && now - lastCompletedAtRef.current < LIVE_SCAN_COOLDOWN_MS) {
        return;
      }

      const sceneChanged =
        !lastScannedSigRef.current ||
        computeLumaDiff(currentSig, lastScannedSigRef.current) > SCENE_CHANGE_THRESHOLD ||
        lastScannedLangRef.current !== targetLanguageRef.current;

      if (!sceneChanged) {
        return;
      }

      triggerLiveFrameScan(false);
    };

    const initialTimer = window.setTimeout(runPoll, 150);
    const timer = window.setInterval(runPoll, MOTION_POLL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [isOpen, mode, cameraStatus, isFrozen, isAutoScanPaused, showHistoryPanel, triggerLiveFrameScan]);

  // Freeze / Resume Viewfinder toggle
  const handleToggleFreeze = () => {
    if (isFrozen) {
      setIsFrozen(false);
      setIsAutoScanPaused(false);
      setFrozenFrameUrl(null);
      setMotionState('steady');
      lastCompletedAtRef.current = 0;
      prevPollSigRef.current = null;
      steadyCountRef.current = 0;
      return;
    }

    const video = videoRef.current;
    if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');
      const rect = viewportContainerRef.current?.getBoundingClientRect();
      const snap = captureVideoRoiJpegFrame(
        video,
        captureCanvasRef.current,
        rect?.width || viewportDims.width,
        rect?.height || viewportDims.height,
        LIVE_CAPTURE_MAX_DIM,
        0.72
      );
      if (snap) {
        setFrozenFrameUrl(snap.dataUrl);
      }
    }
    // Immediately abort any background scan when freezing frame
    if (activeTranslateAbortRef.current) {
      try {
        activeTranslateAbortRef.current.abort();
      } catch {
        // ignore abort error
      }
      activeTranslateAbortRef.current = null;
      scanGenerationRef.current += 1;
      isScanningRef.current = false;
      setIsTranslating(false);
    }
    setIsFrozen(true);
  };

  // Pause / Resume Live Auto-Scan toggle without freezing video
  const handleToggleAutoScanPause = () => {
    if (isFrozen) {
      setIsFrozen(false);
      setFrozenFrameUrl(null);
    }
    setIsAutoScanPaused((prev) => {
      const next = !prev;
      if (next && activeTranslateAbortRef.current) {
        try {
          activeTranslateAbortRef.current.abort();
        } catch {
          // ignore abort error
        }
        activeTranslateAbortRef.current = null;
        scanGenerationRef.current += 1;
        isScanningRef.current = false;
        setIsTranslating(false);
      }
      if (!next) {
        lastCompletedAtRef.current = 0;
        prevPollSigRef.current = null;
        steadyCountRef.current = 0;
      }
      return next;
    });
  };

  const handleResetAndCancelScan = useCallback(() => {
    scanGenerationRef.current += 1;
    userAbortedScanRef.current = true;
    if (activeTranslateAbortRef.current) {
      try {
        activeTranslateAbortRef.current.abort();
      } catch {
        // ignore abort error
      }
      activeTranslateAbortRef.current = null;
    }
    isScanningRef.current = false;
    stopSpeech();
    setIsCompressing(false);
    setIsTranslating(false);
    setCompressedImage(null);
    setResult(null);
    setSelectedRegion(null);
    setErrorState(null);
    setFrozenFrameUrl(null);
    setIsFrozen(false);
    setIsAutoScanPaused(false);
    setMotionState('steady');
    setCooldownUntilMs(0);
    setSpeechNotice(null);
    setCopiedField(null);
    setShowHistoryPanel(false);
    rateLimitUntilRef.current = 0;
    lastCompletedAtRef.current = 0;
    prevPollSigRef.current = null;
    lastScannedSigRef.current = null;
    lastScannedLangRef.current = '';
    steadyCountRef.current = 0;
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }, [stopSpeech]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    scanGenerationRef.current += 1;
    const myGen = scanGenerationRef.current;
    userAbortedScanRef.current = false;
    if (activeTranslateAbortRef.current) {
      try {
        activeTranslateAbortRef.current.abort();
      } catch {
        // ignore abort error
      }
      activeTranslateAbortRef.current = null;
    }
    isScanningRef.current = false;
    setIsTranslating(false);

    stopCameraStream();
    setMode('manual');
    setShowHistoryPanel(false);
    setErrorState(null);
    setResult(null);
    setSelectedRegion(null);
    setIsCompressing(true);

    try {
      const compressed = await compressImageFile(file);
      if (
        !isMountedRef.current ||
        !isOpenRef.current ||
        userAbortedScanRef.current ||
        scanGenerationRef.current !== myGen
      ) {
        return;
      }
      setCompressedImage(compressed);
      setVideoDims({ width: compressed.width, height: compressed.height });
      setIsCompressing(false);
      await sendTranslateRequest(compressed, targetLanguage, 'photo');
    } catch (err: any) {
      if (
        !isMountedRef.current ||
        !isOpenRef.current ||
        userAbortedScanRef.current ||
        scanGenerationRef.current !== myGen
      ) {
        return;
      }
      setIsCompressing(false);
      setErrorState({
        message:
          err?.message ||
          (isBm
            ? 'Tidak dapat memproses fail imej tersebut. Sila pilih foto JPG atau PNG.'
            : 'Unable to process this image file. Please select a standard photo.'),
      });
    }
  };

  const handleLanguageChange = (newLang: TargetLanguageOption['value']) => {
    setTargetLanguage(newLang);
    targetLanguageRef.current = newLang;

    if (mode === 'manual' && compressedImage && !isTranslating && !isCompressing) {
      sendTranslateRequest(compressedImage, newLang, 'photo');
      return;
    }

    if (mode === 'live' && cameraStatus === 'ready') {
      if (isFrozen && frozenFrameUrl) {
        const cleanBase64 = stripDataUrlPrefix(frozenFrameUrl);
        if (cleanBase64) {
          sendTranslateRequest(
            {
              base64: cleanBase64,
              dataUrl: frozenFrameUrl,
              mimeType: 'image/jpeg',
              sizeKb: Math.max(1, Math.round((cleanBase64.length * 3) / 4 / 1024)),
              width: videoDims.width,
              height: videoDims.height,
            },
            newLang,
            'live'
          );
        }
      } else {
        lastScannedLangRef.current = '';
        lastCompletedAtRef.current = 0;
        if (!isAutoScanPaused) {
          triggerLiveFrameScan(true);
        }
      }
    }
  };

  const handleCopy = async (text: string, field: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const speakTranslation = (
    text: string,
    langName: string,
    speakKey: string
  ) => {
    const cleanText = (text || '').trim();
    if (!cleanText) return;

    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setSpeechNotice(
        isBm
          ? 'Main balik suara Web Speech tidak disokong dalam pelayar ini.'
          : 'Web Speech audio playback is not supported in this browser.'
      );
      window.setTimeout(() => setSpeechNotice(null), 3500);
      return;
    }

    if (speakingId === speakKey) {
      stopSpeech();
      return;
    }

    stopSpeech();
    setSpeechNotice(null);

    try {
      const utterance = new SpeechSynthesisUtterance(cleanText);
      const langMeta =
        TARGET_LANGUAGES.find((t) => t.value === langName) ||
        TARGET_LANGUAGES.find((t) => t.value === targetLanguage) ||
        TARGET_LANGUAGES[0];

      utterance.lang = langMeta.speechLang;
      utterance.rate = 0.95;

      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        const langPrefix = langMeta.speechLang.split('-')[0].toLowerCase();
        const exactVoice =
          voices.find((v) => v.lang.toLowerCase() === langMeta.speechLang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
        if (exactVoice) {
          utterance.voice = exactVoice;
        }
      }

      utterance.onend = () => {
        if (isMountedRef.current) setSpeakingId(null);
      };
      utterance.onerror = () => {
        if (isMountedRef.current) setSpeakingId(null);
      };

      setSpeakingId(speakKey);
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeakingId(null);
      setSpeechNotice(
        isBm
          ? 'Tidak dapat memainkan audio pada peranti ini.'
          : 'Unable to start audio playback on this browser.'
      );
    }
  };

  const handleLoadHistoryItem = (item: TranslationHistoryItem) => {
    stopSpeech();
    setResult({
      hasText: true,
      detectedLanguage: item.detectedLanguage,
      summary: item.summary,
      originalText: item.originalText,
      translatedText: item.translatedText,
      regions: item.regions || [],
      contextNotes: item.contextNotes || [],
      targetLanguage: item.targetLanguage,
    });
    setShowHistoryPanel(false);
    if (mode === 'live') {
      setIsAutoScanPaused(true);
      setIsSheetExpanded(true);
    }
  };

  if (!shouldRender) return null;

  const isRateLimitCooling = cooldownUntilMs > cooldownNowMs;
  const cooldownSecs = Math.max(1, Math.ceil((cooldownUntilMs - cooldownNowMs) / 1000));

  // Concise unified live status badge computation
  const getLiveStatusBadge = (): {
    label: string;
    tone: 'blocked' | 'frozen' | 'paused' | 'cooling' | 'scanning' | 'steady';
  } => {
    if (cameraStatus === 'denied' || cameraStatus === 'unavailable') {
      return {
        label: isBm
          ? 'Kamera disekat — guna muat naik foto'
          : 'Camera blocked — use photo upload',
        tone: 'blocked',
      };
    }
    if (quotaStatus.isDailyLimitReached) {
      return {
        label: isBm
          ? `Had harian dicapai (${quotaStatus.dailyCap}/${quotaStatus.dailyCap}) — set semula esok`
          : `Daily limit reached (${quotaStatus.dailyCap}/${quotaStatus.dailyCap}) — resets tomorrow`,
        tone: 'blocked',
      };
    }
    if (isFrozen) {
      return {
        label: isBm ? 'Bingkai Dibekukan' : 'Frame Frozen',
        tone: 'frozen',
      };
    }
    if (isRateLimitCooling) {
      return {
        label: isBm
          ? `Berehat sebentar… imbasan seterusnya dalam ${cooldownSecs}s`
          : `Cooling down… next scan in ${cooldownSecs}s`,
        tone: 'cooling',
      };
    }
    if (quotaStatus.isMinuteLimitReached) {
      return {
        label: isBm
          ? `Berehat sebentar… imbasan seterusnya dalam ${quotaStatus.minuteCooldownSeconds}s`
          : `Cooling down… next scan in ${quotaStatus.minuteCooldownSeconds}s`,
        tone: 'cooling',
      };
    }
    if (isAutoScanPaused) {
      return {
        label: isBm ? 'Dijeda' : 'Paused',
        tone: 'paused',
      };
    }
    if (isTranslating || motionState === 'translating') {
      return {
        label: isBm ? 'Mengimbas...' : 'Scanning...',
        tone: 'scanning',
      };
    }
    return {
      label: isBm
        ? 'Pegang stabil pada menu/papan tanda...'
        : 'Hold steady on menu/sign...',
      tone: 'steady',
    };
  };

  const liveBadge = getLiveStatusBadge();
  const currentHistoryMatch = result?.hasText
    ? historyItems.find(
        (item) =>
          makeHistorySignature(item.originalText || item.translatedText, item.targetLanguage) ===
          makeHistorySignature(result.originalText || result.translatedText, result.targetLanguage)
      )
    : undefined;
  const isCurrentResultPinned = Boolean(currentHistoryMatch?.pinned);
  const pinnedCount = historyItems.filter((h) => h.pinned).length;

  const liveMediaRect = getRenderedMediaRect(
    viewportDims.width,
    viewportDims.height,
    videoDims.width,
    videoDims.height,
    'cover'
  );

  const renderArOverlays = (
    regions: TextRegionOverlay[],
    mediaRect: { left: number; top: number; width: number; height: number },
    isLiveRoi = false
  ) => {
    if (!showArOverlay || regions.length === 0 || mediaRect.width <= 0 || mediaRect.height <= 0) {
      return null;
    }

    return (
      <div
        className={`absolute inset-0 pointer-events-none overflow-hidden z-10 transition-opacity duration-200 ${
          isOverlayFading ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {regions.map((region, idx) => {
          const isSelected = selectedRegion === region;
          const styleObj: React.CSSProperties = isLiveRoi
            ? {
                left: `${Math.max(1, Math.min(92, region.xmin / 10))}%`,
                top: `${Math.max(2, Math.min(90, region.ymin / 10))}%`,
                maxWidth: `${Math.max(28, Math.min(94, 100 - region.xmin / 10 - 2))}%`,
              }
            : (() => {
                const left = mediaRect.left + (region.xmin / 1000) * mediaRect.width;
                const top = mediaRect.top + (region.ymin / 1000) * mediaRect.height;
                const width = Math.max(44, ((region.xmax - region.xmin) / 1000) * mediaRect.width);
                const badgeMinW = Math.min(viewportDims.width - 20, Math.max(width, 96));
                const badgeMaxW = Math.min(viewportDims.width - 16, Math.max(width + 110, 240));
                const clampedLeft = Math.max(8, Math.min(viewportDims.width - badgeMinW - 8, left));
                return {
                  left: `${clampedLeft}px`,
                  top: `${Math.max(4, Math.min(viewportDims.height - 28, top))}px`,
                  minWidth: `${badgeMinW}px`,
                  maxWidth: `${badgeMaxW}px`,
                };
              })();

          return (
            <button
              key={`${region.xmin}-${region.ymin}-${idx}`}
              type="button"
              onClick={() => setSelectedRegion(isSelected ? null : region)}
              style={styleObj}
              className={`pointer-events-auto absolute rounded px-1.5 py-0.5 text-sm leading-snug text-left shadow transition-all duration-200 cursor-pointer ${
                isSelected
                  ? 'bg-teal-600/95 ring-2 ring-white text-white z-30 font-semibold'
                  : 'bg-black/75 hover:bg-black/90 text-white z-20 font-medium'
              }`}
              title={region.original || undefined}
            >
              <span className="whitespace-normal break-words">{region.translated}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[135] bg-slate-950 text-stone-100 flex flex-col overflow-hidden ${surfaceAnimClass}`}
      role="dialog"
      aria-modal="true"
      aria-label="Live Menu and Signboard Translator"
    >
      <FullPageModalBackdrop modalId="translator" />
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Hidden File Inputs for Photo Capture / Upload Fallback */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Compact Top Header */}
      <header className="no-mobile-clamp shrink-0 z-30 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md px-3.5 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <div className="p-1.5 sm:p-2 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30 shrink-0">
              <ScanText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="no-mobile-clamp text-[14px] sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug">
                {isBm ? 'Penterjemah Kamera & Menu' : 'Menu & Signboard Translator'}
              </h2>
              <p className="no-mobile-clamp text-[11px] text-stone-400 hidden sm:block">
                {isBm
                  ? 'Halakan kamera untuk imbasan automatik atau muat naik foto'
                  : 'Point camera at menus or signs for live auto-scan, or upload a photo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetAndCancelScan}
                className={`min-h-[40px] px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  isCompressing || isTranslating || speakingId !== null
                    ? 'bg-rose-600/90 hover:bg-rose-500 text-white border-rose-400 shadow-sm'
                    : 'bg-stone-900 hover:bg-stone-800 text-stone-200 border-white/10'
                }`}
                aria-label={isBm ? 'Set Semula / Batal Imbasan' : 'Reset / Cancel Scan'}
              >
                {isCompressing || isTranslating || speakingId !== null ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>{isBm ? 'Batal' : 'Cancel'}</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isBm ? 'Set Semula' : 'Reset'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryPanel((v) => !v)}
                className={`min-h-[40px] px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  showHistoryPanel
                    ? 'bg-amber-500 text-stone-950 border-amber-400'
                    : 'bg-stone-900 hover:bg-stone-800 text-stone-200 border-white/10'
                }`}
                aria-label={isBm ? 'Sejarah & Dipin' : 'Saved & Recent Translations'}
              >
                <History className="w-3.5 h-3.5" />
                <span>{isBm ? 'Disimpan' : 'Saved'}</span>
                {historyItems.length > 0 && (
                  <span
                    className={`tabular-nums text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      showHistoryPanel
                        ? 'bg-stone-950/20 text-stone-950'
                        : 'bg-white/10 text-teal-300'
                    }`}
                  >
                    {pinnedCount > 0 ? `${pinnedCount}★ / ${historyItems.length}` : historyItems.length}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Mobile Quick Utilities Row (keeps main header title horizontal & full description visible without truncation) */}
        <div className="flex sm:hidden flex-col gap-2">
          <p className="no-mobile-clamp text-[11.5px] leading-snug text-stone-300 whitespace-normal break-words">
            {isBm ? 'Imbasan kamera langsung & foto' : 'Live camera scan & photo upload'}
          </p>
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetAndCancelScan}
              className={`min-h-[34px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                isCompressing || isTranslating || speakingId !== null
                  ? 'bg-rose-600/90 hover:bg-rose-500 text-white border-rose-400 shadow-sm'
                  : 'bg-stone-900 hover:bg-stone-800 text-stone-200 border-white/10'
              }`}
              aria-label={isBm ? 'Set Semula / Batal Imbasan' : 'Reset / Cancel Scan'}
            >
              {isCompressing || isTranslating || speakingId !== null ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>{isBm ? 'Batal' : 'Cancel'}</span>
                </>
              ) : (
                <>
                  <RotateCcw className="w-3 h-3 text-amber-400" />
                  <span>{isBm ? 'Set Semula' : 'Reset'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowHistoryPanel((v) => !v)}
              className={`min-h-[34px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                showHistoryPanel
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-900 hover:bg-stone-800 text-stone-200 border-white/10'
              }`}
              aria-label={isBm ? 'Sejarah & Dipin' : 'Saved & Recent Translations'}
            >
              <History className="w-3 h-3" />
              <span>{isBm ? 'Disimpan' : 'Saved'}</span>
              {historyItems.length > 0 && (
                <span
                  className={`tabular-nums text-[10px] font-mono px-1 rounded ${
                    showHistoryPanel
                      ? 'bg-stone-950/20 text-stone-950'
                      : 'bg-white/10 text-teal-300'
                  }`}
                >
                  {pinnedCount > 0 ? `${pinnedCount}★/${historyItems.length}` : historyItems.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mode Switcher + Target Language Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-900 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowHistoryPanel(false);
                setCameraFallbackNotice(null);
                setMode('live');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                mode === 'live'
                  ? 'bg-emerald-500 text-stone-950 shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{isBm ? 'Imbas Langsung' : 'Live Auto-Scan'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowHistoryPanel(false);
                setMode('manual');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                mode === 'manual'
                  ? 'bg-teal-500 text-stone-950 shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isBm ? 'Foto / Muat Naik' : 'Photo / Upload'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <Languages className="w-3.5 h-3.5 text-teal-400 shrink-0 mr-0.5" />
            {TARGET_LANGUAGES.map((lang) => {
              const active = targetLanguage === lang.value;
              return (
                <button
                  key={lang.value}
                  type="button"
                  onClick={() => handleLanguageChange(lang.value)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border shrink-0 ${
                    active
                      ? 'bg-teal-500/25 border-teal-400 text-teal-200'
                      : 'bg-stone-900 border-white/10 text-stone-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Non-blocking Web Speech notice if unsupported */}
      {speechNotice && (
        <div className="shrink-0 bg-amber-950/85 border-b border-amber-500/40 px-4 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>{speechNotice}</span>
          <button
            type="button"
            onClick={() => setSpeechNotice(null)}
            className="p-1 text-amber-300 hover:text-white cursor-pointer"
            aria-label="Dismiss speech notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* PINNED & RECENT TRANSLATIONS DRAWER OVERLAY */}
      {showHistoryPanel && (
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 pb-20 bg-stone-950"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/10">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {isBm ? 'Terjemahan Dipin & Terkini' : 'Pinned & Recent Translations'}
                </h3>
                <p className="text-xs text-stone-400">
                  {isBm
                    ? 'Disimpan di telefon anda untuk rujukan luar talian.'
                    : 'Saved locally on your device for offline review at stalls and trails.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {historyItems.some((h) => !h.pinned) && (
                  <button
                    type="button"
                    onClick={clearRecentHistory}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-white/10 text-xs font-bold text-stone-300 cursor-pointer"
                  >
                    {isBm ? 'Padam Terkini' : 'Clear Recent'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistoryPanel(false)}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
                >
                  {isBm ? 'Tutup' : 'Done'}
                </button>
              </div>
            </div>

            {historyItems.length === 0 ? (
              <div className="rounded-2xl bg-stone-900/70 border border-white/10 p-6 text-center space-y-2">
                <History className="w-7 h-7 text-stone-500 mx-auto" />
                <p className="text-sm font-bold text-stone-200">
                  {isBm ? 'Tiada terjemahan disimpan lagi' : 'No saved translations yet'}
                </p>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  {isBm
                    ? 'Terjemahan berjaya akan disimpan automatik di sini. Tekan ikon Pin untuk menyimpannya secara kekal.'
                    : 'Successful menu or signboard translations appear here automatically. Pin key dishes to keep them handy.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {historyItems.map((item) => {
                  const speakKey = `history-${item.id}`;
                  const itemSpeaking = speakingId === speakKey;
                  const timeLabel = new Date(item.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        item.pinned
                          ? 'bg-amber-950/20 border-amber-500/40'
                          : 'bg-stone-900/90 border-white/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleLoadHistoryItem(item)}
                          className="w-full sm:flex-1 min-w-0 text-left cursor-pointer space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-400">
                            <span className="font-semibold text-teal-300 break-words">
                              {item.detectedLanguage} → {item.targetLanguage}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{timeLabel}</span>
                            {item.pinned && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300 font-semibold">
                                  {isBm ? 'Dipin' : 'Pinned'}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="no-mobile-clamp text-sm font-semibold text-white whitespace-pre-wrap break-words leading-relaxed">
                            {item.translatedText}
                          </p>
                          {item.originalText && (
                            <p className="no-mobile-clamp text-xs text-stone-400 whitespace-pre-wrap break-words leading-relaxed">
                              {item.originalText}
                            </p>
                          )}
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              speakTranslation(item.translatedText, item.targetLanguage, speakKey)
                            }
                            className={`min-w-[38px] min-h-[38px] p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                              itemSpeaking
                                ? 'bg-rose-600 border-rose-400 text-white'
                                : 'bg-teal-500/15 hover:bg-teal-500/30 border-teal-400/30 text-teal-200'
                            }`}
                            aria-label={itemSpeaking ? 'Stop speaking' : 'Speak translation'}
                          >
                            {itemSpeaking ? (
                              <Square className="w-3.5 h-3.5 fill-current" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinItem(item.id)}
                            className={`min-w-[38px] min-h-[38px] p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                              item.pinned
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : 'bg-stone-800 hover:bg-stone-700 border-white/10 text-stone-300'
                            }`}
                            aria-label={item.pinned ? 'Unpin translation' : 'Pin translation'}
                          >
                            <Pin className={`w-3.5 h-3.5 ${item.pinned ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.translatedText, item.id)}
                            className="min-w-[38px] min-h-[38px] p-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 flex items-center justify-center cursor-pointer"
                            aria-label="Copy saved translation"
                          >
                            {copiedField === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteHistoryItem(item.id)}
                            className="min-w-[38px] min-h-[38px] p-2 rounded-xl bg-stone-800 hover:bg-rose-950/70 border border-white/10 text-stone-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                            aria-label="Remove from history"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* LIVE AUTO-SCAN VIEWFINDER MODE (kept mounted when Saved drawer opens so camera stream stays warm) */}
      {mode === 'live' && (
        <div
          className={`flex-1 min-h-0 relative bg-black flex flex-col overflow-hidden ${
            showHistoryPanel ? 'hidden' : ''
          }`}
        >
          <div ref={viewportContainerRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
            {/* Live Video Feed */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
                }
              }}
              onLoadedData={(e) => {
                const v = e.currentTarget;
                if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
                  setCameraStatus('ready');
                }
              }}
              onCanPlay={(e) => {
                const v = e.currentTarget;
                if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
                  setCameraStatus('ready');
                }
              }}
              onPlaying={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
                  setCameraStatus('ready');
                }
                if (viewportContainerRef.current) {
                  const rect = viewportContainerRef.current.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    setViewportDims({ width: rect.width, height: rect.height });
                  }
                }
              }}
              className={`w-full h-full object-cover ${frozenFrameUrl ? 'opacity-0' : 'opacity-100'}`}
            />

            {/* Frozen Frame Still Overlay when Frozen */}
            {frozenFrameUrl && (
              <img
                src={frozenFrameUrl}
                alt="Frozen camera frame"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}

            {/* Direct On-Screen AR Translation Overlays (1:1 ROI matched) */}
            {cameraStatus === 'ready' &&
              result?.regions &&
              result.regions.length > 0 &&
              renderArOverlays(result.regions, liveMediaRect, true)}

            {/* Fallback Floating Subtitle Card when bounding boxes are missing */}
            {cameraStatus === 'ready' &&
              showArOverlay &&
              result?.hasText &&
              (!result.regions || result.regions.length === 0) &&
              result.translatedText && (
                <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none flex justify-center">
                  <div className="max-w-lg w-full rounded-xl bg-black/80 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-center shadow-2xl">
                    <p className="text-sm font-semibold text-white leading-snug whitespace-pre-wrap break-words">
                      {result.translatedText}
                    </p>
                  </div>
                </div>
              )}

            {/* Viewfinder Corner Framing Guide */}
            {cameraStatus === 'ready' && !frozenFrameUrl && (
              <div className="absolute inset-4 sm:inset-8 pointer-events-none z-10">
                <div className="w-6 h-6 border-t-2 border-l-2 border-emerald-400/60 rounded-tl-lg absolute top-0 left-0" />
                <div className="w-6 h-6 border-t-2 border-r-2 border-emerald-400/60 rounded-tr-lg absolute top-0 right-0" />
                <div className="w-6 h-6 border-b-2 border-l-2 border-emerald-400/60 rounded-bl-lg absolute bottom-0 left-0" />
                <div className="w-6 h-6 border-b-2 border-r-2 border-emerald-400/60 rounded-br-lg absolute bottom-0 right-0" />
              </div>
            )}

            {/* Top Viewfinder HUD: Live Status Badge, Quota Pill & Action Controls */}
            <div className="absolute top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                <div
                  className={`pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold shadow-lg max-w-full ${
                    liveBadge.tone === 'blocked'
                      ? 'bg-rose-950/90 border-rose-400/60 text-rose-200'
                      : liveBadge.tone === 'cooling'
                        ? 'bg-amber-950/90 border-amber-400/70 text-amber-200'
                        : liveBadge.tone === 'frozen'
                          ? 'bg-amber-950/85 border-amber-400/60 text-amber-200'
                          : liveBadge.tone === 'paused'
                            ? 'bg-stone-900/90 border-white/25 text-stone-200'
                            : liveBadge.tone === 'scanning'
                              ? 'bg-teal-950/85 border-teal-400/60 text-teal-200'
                              : 'bg-stone-950/85 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  {liveBadge.tone === 'blocked' ? (
                    <CameraOff className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                  ) : liveBadge.tone === 'scanning' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-300 shrink-0" />
                  ) : liveBadge.tone === 'frozen' || liveBadge.tone === 'paused' ? (
                    <Pause className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : liveBadge.tone === 'cooling' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : (
                    <ScanText className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  )}
                  <span className="whitespace-normal break-words leading-snug">{liveBadge.label}</span>
                </div>

                {/* Subtle client-side daily scan quota badge */}
                <div
                  className={`pointer-events-auto inline-flex items-center px-2.5 py-1 rounded-xl backdrop-blur-md border text-[11px] font-mono font-bold tabular-nums shadow ${
                    quotaStatus.isDailyLimitReached
                      ? 'bg-rose-950/85 border-rose-500/50 text-rose-200'
                      : quotaStatus.remainingToday <= 8
                        ? 'bg-amber-950/85 border-amber-500/45 text-amber-200'
                        : 'bg-black/65 border-white/15 text-stone-200'
                  }`}
                  title="Local daily free scan quota (no Firestore reads/writes)"
                >
                  {quotaStatus.remainingToday}/{quotaStatus.dailyCap}{' '}
                  {isBm ? 'imbasan hari ini' : 'scans left today'}
                </div>
              </div>

              {cameraStatus === 'ready' && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowArOverlay((v) => !v)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg whitespace-nowrap shrink-0 ${
                      showArOverlay
                        ? 'bg-teal-600/90 border-teal-300 text-white'
                        : 'bg-stone-950/85 border-white/20 text-stone-300'
                    }`}
                    aria-label={isBm ? 'Togol Lapisan AR' : 'Toggle AR Overlay'}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">AR</span>
                  </button>

                  {isTranslating ? (
                    <button
                      type="button"
                      onClick={handleResetAndCancelScan}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600/95 hover:bg-rose-500 border border-rose-300/70 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-lg transition-all active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>{isBm ? 'Batal Imbas' : 'Cancel Scan'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => triggerLiveFrameScan(true)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-teal-600/90 hover:bg-teal-500 border border-teal-300/70 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-lg transition-all active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isBm ? 'Imbas Semula' : 'Refresh Scan'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleAutoScanPause}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl backdrop-blur-md border text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg whitespace-nowrap shrink-0 ${
                      isAutoScanPaused
                        ? 'bg-emerald-500/90 hover:bg-emerald-400 border-emerald-300 text-stone-950'
                        : 'bg-stone-900/90 hover:bg-stone-800 border-white/20 text-stone-100'
                    }`}
                  >
                    {isAutoScanPaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span className="hidden sm:inline">{isBm ? 'Aktifkan' : 'Resume Auto'}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{isBm ? 'Jeda' : 'Pause'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFreeze}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl backdrop-blur-md border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-lg transition-all whitespace-nowrap shrink-0 ${
                      isFrozen
                        ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-stone-950'
                        : 'bg-amber-500/90 hover:bg-amber-400 border-amber-300 text-stone-950'
                    }`}
                  >
                    {isFrozen ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isBm ? 'Sambung Langsung' : 'Resume Live'}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        <span>{isBm ? 'Beku Bingkai' : 'Freeze Frame'}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Selected Region Popover */}
            {selectedRegion && (
              <div className="absolute top-20 sm:top-16 left-3 right-3 z-30 flex justify-center pointer-events-none">
                <div className="pointer-events-auto w-full sm:w-auto max-w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl bg-stone-950/95 border border-teal-400/50 px-3.5 py-2.5 shadow-2xl flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="text-[11px] font-mono text-amber-300 block whitespace-pre-wrap break-words">
                      {selectedRegion.original || (isBm ? 'Teks Asal' : 'Original')}
                    </span>
                    <p className="no-mobile-clamp text-xs sm:text-sm font-bold text-white whitespace-pre-wrap break-words leading-relaxed">
                      {selectedRegion.translated}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRegion(null)}
                    className="p-1.5 rounded-full bg-stone-800 text-stone-300 hover:text-white shrink-0 cursor-pointer"
                    aria-label="Close region details"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Camera Starting / Blocked Fallback with Instant Photo Upload */}
            {cameraStatus !== 'ready' && (
              <div className="absolute inset-0 z-20 bg-stone-950/95 flex items-center justify-center p-6 text-center">
                <div className="max-w-sm space-y-4">
                  {cameraStatus === 'starting' ? (
                    <>
                      <Loader2 className="w-9 h-9 text-emerald-400 animate-spin mx-auto" />
                      <p className="text-sm font-bold text-white">
                        {isBm ? 'Memulakan kamera langsung...' : 'Starting live camera viewfinder...'}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
                        <CameraOff className="w-6 h-6" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-bold text-white">
                          {isBm
                            ? 'Kamera disekat — guna muat naik foto'
                            : 'Camera blocked — use photo upload'}
                        </h3>
                        <p className="text-xs text-stone-300 leading-relaxed">{cameraError}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Camera className="w-4 h-4" />
                          <span>{isBm ? 'Ambil Foto Kamera' : 'Snap Photo Fallback'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          <span>{isBm ? 'Muat Naik Foto' : 'Upload Photo'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={startCameraStream}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-stone-300 text-xs font-bold cursor-pointer"
                        >
                          {isBm ? 'Cuba Semula' : 'Retry Camera'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Floating Bottom Sheet Over Live Camera Preview */}
          <div className="no-mobile-clamp shrink-0 z-30 bg-stone-950/94 backdrop-blur-xl border-t border-white/15 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.7)] max-h-[68vh] sm:max-h-[58vh] flex flex-col">
            <button
              type="button"
              onClick={() => setIsSheetExpanded((v) => !v)}
              className="w-full min-h-[44px] px-4 pt-2.5 pb-2 flex items-center justify-between gap-2 cursor-pointer text-left shrink-0"
            >
              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                <Sparkles className="w-4 h-4 text-teal-400 shrink-0 mt-0.5 sm:mt-0" />
                <span className="text-xs font-extrabold text-white whitespace-normal break-words leading-snug">
                  {result?.hasText
                    ? `${result.detectedLanguage} → ${result.targetLanguage}`
                    : isBm
                      ? 'Halakan kamera ke menu atau papan tanda'
                      : 'Aim at any menu, stall sign, or trail notice'}
                </span>
                {result?.regions && result.regions.length > 0 && (
                  <span className="text-[11px] font-mono font-bold text-teal-300 shrink-0 tabular-nums">
                    · {result.regions.length} {isBm ? 'blok' : 'AR'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0 text-stone-400 text-[11px] font-bold">
                <span>
                  {isSheetExpanded ? (isBm ? 'Ringkas' : 'Minimize') : isBm ? 'Teks Asal & Nota' : 'Original & Notes'}
                </span>
                {isSheetExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </div>
            </button>

            {/* Error inline inside live sheet */}
            {errorState && (
              <div className="mx-3.5 sm:mx-4 mb-2 rounded-xl bg-rose-950/60 border border-rose-500/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {errorState.isOffline ? (
                    <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="whitespace-normal break-words leading-relaxed">{errorState.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => triggerLiveFrameScan(true)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 text-white font-bold shrink-0 cursor-pointer"
                >
                  {isBm ? 'Cuba' : 'Retry'}
                </button>
              </div>
            )}

            <div
              className="overflow-y-auto mobile-fluid-scroll touch-pan-y px-3.5 sm:px-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {result?.hasText ? (
                <>
                  {!isSheetExpanded ? (
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0 w-full sm:flex-1 space-y-1.5">
                        {result.summary && (
                          <p className="no-mobile-clamp text-xs text-emerald-300 font-semibold whitespace-pre-wrap break-words leading-relaxed">
                            {result.summary}
                          </p>
                        )}
                        <p className="no-mobile-clamp text-[13.5px] sm:text-sm text-white font-medium whitespace-pre-wrap break-words leading-relaxed">
                          {result.translatedText}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            speakTranslation(result.translatedText, result.targetLanguage, 'current')
                          }
                          className={`min-w-[40px] min-h-[40px] px-3 py-2 rounded-xl border cursor-pointer flex items-center justify-center gap-1.5 text-xs font-bold ${
                            speakingId === 'current'
                              ? 'bg-rose-600 border-rose-400 text-white'
                              : 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                          }`}
                          aria-label={speakingId === 'current' ? 'Stop speech' : 'Speak translation'}
                        >
                          {speakingId === 'current' ? (
                            <Square className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span className="sm:hidden">
                            {speakingId === 'current' ? (isBm ? 'Henti' : 'Stop') : isBm ? 'Sebut' : 'Speak'}
                          </span>
                        </button>
                        {currentHistoryMatch && (
                          <button
                            type="button"
                            onClick={() => togglePinItem(currentHistoryMatch.id)}
                            className={`min-w-[40px] min-h-[40px] px-3 py-2 rounded-xl border cursor-pointer flex items-center justify-center gap-1.5 text-xs font-bold ${
                              isCurrentResultPinned
                                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                : 'bg-stone-800 border-white/10 text-stone-300'
                            }`}
                            aria-label={isCurrentResultPinned ? 'Unpin' : 'Pin translation'}
                          >
                            <Pin
                              className={`w-3.5 h-3.5 ${isCurrentResultPinned ? 'fill-current' : ''}`}
                            />
                            <span className="sm:hidden">
                              {isCurrentResultPinned ? (isBm ? 'Dipin' : 'Pinned') : 'Pin'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy(result.translatedText, 'translated')}
                          className="min-w-[40px] min-h-[40px] px-3 py-2 rounded-xl bg-stone-800 border border-white/10 text-stone-200 cursor-pointer flex items-center justify-center gap-1.5 text-xs font-bold"
                          aria-label="Copy translation"
                        >
                          {copiedField === 'translated' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span className="sm:hidden">
                            {copiedField === 'translated'
                              ? isBm
                                ? 'Disalin'
                                : 'Copied'
                              : isBm
                                ? 'Salin'
                                : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      {result.summary && (
                        <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200 whitespace-pre-wrap break-words leading-relaxed">
                          {result.summary}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-stone-900 border border-white/10 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                            <span className="text-[11px] font-mono font-bold text-amber-300 break-words">
                              {isBm ? 'Teks Asal' : 'Original'} ({result.detectedLanguage})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(result.originalText, 'original')}
                              className="px-2.5 py-1 rounded-lg bg-stone-800 text-[11px] font-bold text-stone-200 flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              {copiedField === 'original' ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedField === 'original'
                                  ? isBm
                                    ? 'Disalin'
                                    : 'Copied'
                                  : isBm
                                    ? 'Salin'
                                    : 'Copy'}
                              </span>
                            </button>
                          </div>
                          <p className="no-mobile-clamp text-xs sm:text-sm text-stone-200 whitespace-pre-wrap break-words leading-relaxed">
                            {result.originalText}
                          </p>
                        </div>

                        <div className="rounded-xl bg-teal-950/40 border border-teal-400/40 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                            <span className="text-[11px] font-mono font-bold text-teal-300 break-words">
                              {result.targetLanguage}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  speakTranslation(
                                    result.translatedText,
                                    result.targetLanguage,
                                    'current'
                                  )
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  speakingId === 'current'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-teal-500/20 text-teal-200'
                                }`}
                              >
                                {speakingId === 'current' ? (
                                  <Square className="w-3 h-3 fill-current" />
                                ) : (
                                  <Volume2 className="w-3 h-3" />
                                )}
                                <span>
                                  {speakingId === 'current'
                                    ? isBm
                                      ? 'Henti'
                                      : 'Stop'
                                    : isBm
                                      ? 'Sebut'
                                      : 'Speak'}
                                </span>
                              </button>
                              {currentHistoryMatch && (
                                <button
                                  type="button"
                                  onClick={() => togglePinItem(currentHistoryMatch.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                    isCurrentResultPinned
                                      ? 'bg-amber-500/25 text-amber-200'
                                      : 'bg-stone-800 text-stone-200'
                                  }`}
                                >
                                  <Pin
                                    className={`w-3 h-3 ${isCurrentResultPinned ? 'fill-current' : ''}`}
                                  />
                                  <span>
                                    {isCurrentResultPinned ? (isBm ? 'Dipin' : 'Pinned') : 'Pin'}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopy(result.translatedText, 'translated')}
                                className="px-2.5 py-1 rounded-lg bg-stone-800 text-[11px] font-bold text-stone-200 flex items-center gap-1 cursor-pointer"
                              >
                                {copiedField === 'translated' ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedField === 'translated'
                                    ? isBm
                                      ? 'Disalin'
                                      : 'Copied'
                                    : isBm
                                      ? 'Salin'
                                      : 'Copy'}
                                </span>
                              </button>
                            </div>
                          </div>
                          <p className="no-mobile-clamp text-[13.5px] sm:text-sm text-white font-medium whitespace-pre-wrap break-words leading-relaxed">
                            {result.translatedText}
                          </p>
                        </div>
                      </div>

                      {result.contextNotes.length > 0 && (
                        <div className="rounded-xl bg-stone-900/90 border border-amber-500/30 p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-300">
                            <Info className="w-3.5 h-3.5" />
                            <span>{isBm ? 'Nota Konteks Tempatan' : 'Local Malaysian Context'}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {result.contextNotes.map((item, idx) => (
                              <div
                                key={`${item.term}-${idx}`}
                                className="rounded-lg bg-stone-950/80 border border-white/10 p-2.5"
                              >
                                <span className="text-xs font-bold text-amber-200 block break-words">
                                  {item.term}
                                </span>
                                <p className="no-mobile-clamp text-xs text-stone-300 mt-0.5 leading-relaxed whitespace-pre-wrap break-words">
                                  {item.note}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="no-mobile-clamp text-xs text-stone-400 pb-1 whitespace-normal break-words leading-relaxed">
                  {isBm
                    ? 'Terjemahan akan muncul secara langsung di atas teks asal apabila kamera berada dalam keadaan stabil.'
                    : 'Hold steady over menus or road signs—translated labels will appear directly over the viewfinder.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CAPTURE PHOTO / UPLOAD IMAGE MODE */}
      {!showHistoryPanel && mode === 'manual' && (
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-6 py-5 pb-24"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="max-w-3xl mx-auto space-y-5">
            {cameraFallbackNotice && (
              <div className="rounded-2xl bg-teal-950/60 border border-teal-500/35 px-4 py-3 flex items-start justify-between gap-3 text-xs text-teal-100">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Info className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{cameraFallbackNotice}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCameraFallbackNotice(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-teal-200 shrink-0 cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Dual Input Action Buttons (Scan vs Upload) */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={isCompressing || isTranslating}
                className="group min-h-[68px] rounded-2xl p-4 bg-gradient-to-br from-emerald-950/90 via-stone-900 to-teal-950/85 border border-emerald-400/60 hover:border-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.18)] flex items-center gap-3.5 text-left transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Camera className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm sm:text-base font-heading font-black text-white">
                    {isBm ? 'Ambil Foto Kamera' : 'Scan to Translate'}
                  </span>
                  <span className="block text-xs text-stone-300 mt-0.5">
                    {isBm
                      ? 'Ambil gambar menu atau papan tanda dengan kamera'
                      : 'Take a photo of a menu or signboard'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                disabled={isCompressing || isTranslating}
                className="group min-h-[68px] rounded-2xl p-4 bg-stone-900/95 border border-cyan-400/45 hover:border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.12)] flex items-center gap-3.5 text-left transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
              >
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Upload className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <span className="block text-sm sm:text-base font-heading font-black text-white">
                    {isBm ? 'Muat Naik untuk Terjemah' : 'Upload to Translate'}
                  </span>
                  <span className="block text-xs text-stone-300 mt-0.5">
                    {isBm
                      ? 'Pilih foto dari galeri telefon atau fail imej anda'
                      : 'Choose a photo from your phone gallery or files'}
                  </span>
                </div>
              </button>
            </section>

            {/* Photo Preview with Optional AR Overlay */}
            {compressedImage && (
              <section className="rounded-2xl bg-stone-900/90 border border-white/10 p-3.5 sm:p-4 space-y-3">
                <div
                  ref={viewportContainerRef}
                  className="relative w-full max-h-[380px] aspect-[4/3] rounded-xl overflow-hidden bg-stone-950 border border-white/15"
                >
                  <img
                    src={compressedImage.dataUrl}
                    alt="Captured menu or signboard preview"
                    className="w-full h-full object-contain"
                  />
                  {result?.regions &&
                    renderArOverlays(
                      result.regions,
                      getRenderedMediaRect(
                        viewportDims.width,
                        viewportDims.height,
                        compressedImage.width,
                        compressedImage.height,
                        'contain'
                      )
                    )}
                  <span className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded-lg bg-black/80 text-[10px] font-mono font-bold text-emerald-300 border border-white/15 tabular-nums">
                    {compressedImage.width}×{compressedImage.height} · {compressedImage.sizeKb} KB
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetAndCancelScan}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isTranslating || isCompressing
                          ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                          : 'bg-stone-800 hover:bg-stone-700 border-white/15 text-stone-100'
                      }`}
                    >
                      {isTranslating || isCompressing ? (
                        <>
                          <Square className="w-3 h-3 fill-current" />
                          <span>{isBm ? 'Batal & Set Semula' : 'Cancel & Reset'}</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                          <span>{isBm ? 'Set Semula / Pilih Lain' : 'Reset / Choose Another'}</span>
                        </>
                      )}
                    </button>

                    {!isTranslating && (
                      <button
                        type="button"
                        onClick={() => sendTranslateRequest(compressedImage, targetLanguage, 'photo')}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{isBm ? 'Terjemah Semula' : 'Re-translate'}</span>
                      </button>
                    )}
                  </div>

                  {result?.regions && result.regions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowArOverlay((v) => !v)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                        showArOverlay
                          ? 'bg-teal-500/20 border-teal-400 text-teal-200'
                          : 'bg-stone-800 border-white/10 text-stone-300'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{showArOverlay ? 'Overlay On' : 'Overlay Off'}</span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Compressing / Translating Loading State */}
            {(isCompressing || isTranslating) && (
              <section className="rounded-2xl bg-stone-900/90 border border-teal-500/35 p-6 text-center space-y-3">
                <Loader2 className="w-8 h-8 text-teal-400 animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white">
                    {isCompressing
                      ? isBm
                        ? 'Mengoptimumkan gambar di peranti anda...'
                        : 'Optimizing photo on your device...'
                      : isBm
                        ? `Membaca teks & menterjemah ke ${targetLanguage}...`
                        : `Reading text & translating into ${targetLanguage}...`}
                  </p>
                  <p className="text-xs text-stone-400">
                    {isBm
                      ? 'Mengenal pasti menu, harga dan nota konteks Malaysia.'
                      : 'Extracting items, prices, and local Malaysian context notes.'}
                  </p>
                </div>
                <div className="pt-1 flex justify-center">
                  <button
                    type="button"
                    onClick={handleResetAndCancelScan}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 border border-rose-400/60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>{isBm ? 'Batal Imbasan & Set Semula' : 'Cancel Scan & Reset'}</span>
                  </button>
                </div>
              </section>
            )}

            {/* Error State with Graceful Retry */}
            {errorState && !isTranslating && !isCompressing && (
              <section className="rounded-2xl bg-rose-950/35 border border-rose-500/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 shrink-0">
                    {errorState.isOffline ? (
                      <WifiOff className="w-5 h-5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-rose-200">
                      {errorState.isRateLimit
                        ? isBm
                          ? 'Menunggu Had Laju (429)'
                          : 'Cooling Down (429)'
                        : errorState.isOffline
                          ? isBm
                            ? 'Tiada Sambungan Internet'
                            : 'Offline Mode Detected'
                          : isBm
                            ? 'Terjemahan Tidak Berjaya'
                            : 'Translation Could Not Complete'}
                    </h3>
                    <p className="text-xs text-stone-300 mt-0.5 leading-relaxed">
                      {errorState.message}
                    </p>
                  </div>
                </div>

                {compressedImage && (
                  <button
                    type="button"
                    onClick={() => sendTranslateRequest(compressedImage, targetLanguage, 'photo')}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Cuba Lagi' : 'Retry'}</span>
                  </button>
                )}
              </section>
            )}

            {/* Bilingual Results Display */}
            {result && !isTranslating && (
              <section className="no-mobile-clamp space-y-4 animate-in fade-in duration-200">
                {result.summary && (
                  <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/30 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-200">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="whitespace-pre-wrap break-words leading-relaxed">{result.summary}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Detected Original Text Card */}
                  <div className="rounded-2xl bg-stone-900/95 border border-white/10 p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-mono font-bold text-stone-400 block">
                            {isBm ? 'Teks Asal Dikesan' : 'Detected Original Text'}
                          </span>
                          <span className="text-xs font-bold text-amber-300 break-words block">
                            {result.detectedLanguage}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(result.originalText, 'original')}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {copiedField === 'original' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>{isBm ? 'Disalin' : 'Copied'}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>{isBm ? 'Salin' : 'Copy'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="no-mobile-clamp text-sm text-stone-200 whitespace-pre-wrap leading-relaxed break-words">
                        {result.originalText ||
                          (isBm ? 'Tiada teks jelas dikesan.' : 'No clear text detected.')}
                      </p>
                    </div>
                  </div>

                  {/* Translated Text Card */}
                  <div className="rounded-2xl bg-gradient-to-b from-teal-950/50 to-stone-900/95 border border-teal-400/40 p-4 flex flex-col justify-between gap-3 shadow-lg">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-mono font-bold text-teal-300 block">
                            {isBm ? 'Teks Terjemahan' : 'Translated Text'}
                          </span>
                          <span className="text-xs font-bold text-white break-words block">
                            {result.targetLanguage}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              speakTranslation(result.translatedText, result.targetLanguage, 'current')
                            }
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                              speakingId === 'current'
                                ? 'bg-rose-600/80 border-rose-400 text-white'
                                : 'bg-teal-500/20 hover:bg-teal-500/30 border-teal-400/40 text-teal-200'
                            }`}
                          >
                            {speakingId === 'current' ? (
                              <>
                                <Square className="w-3 h-3 fill-current" />
                                <span>{isBm ? 'Henti' : 'Stop'}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>{isBm ? 'Sebut' : 'Speak'}</span>
                              </>
                            )}
                          </button>

                          {currentHistoryMatch && (
                            <button
                              type="button"
                              onClick={() => togglePinItem(currentHistoryMatch.id)}
                              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                                isCurrentResultPinned
                                  ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                                  : 'bg-stone-800 hover:bg-stone-700 border-white/10 text-stone-200'
                              }`}
                            >
                              <Pin
                                className={`w-3.5 h-3.5 ${isCurrentResultPinned ? 'fill-current' : ''}`}
                              />
                              <span>
                                {isCurrentResultPinned ? (isBm ? 'Dipin' : 'Pinned') : 'Pin'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleCopy(result.translatedText, 'translated')}
                            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedField === 'translated' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>{isBm ? 'Disalin' : 'Copied'}</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>{isBm ? 'Salin' : 'Copy'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <p className="no-mobile-clamp text-sm sm:text-[15px] text-white font-medium whitespace-pre-wrap leading-relaxed break-words">
                        {result.translatedText ||
                          (isBm ? 'Tiada terjemahan dijana.' : 'No translation generated.')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Local Malaysian Context Notes */}
                {result.contextNotes.length > 0 && (
                  <div className="rounded-2xl bg-stone-900/90 border border-amber-500/30 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300">
                      <Info className="w-4 h-4 shrink-0" />
                      <span>
                        {isBm
                          ? 'Nota Konteks Tempatan Malaysia & Cameron'
                          : 'Local Malaysian & Highland Context Notes'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {result.contextNotes.map((item, idx) => (
                        <div
                          key={`${item.term}-${idx}`}
                          className="rounded-xl bg-stone-950/80 border border-white/10 p-3 space-y-1"
                        >
                          <span className="text-xs font-bold text-amber-200 block break-words">{item.term}</span>
                          <p className="no-mobile-clamp text-xs text-stone-300 leading-relaxed whitespace-pre-wrap break-words">{item.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Helpful Empty State */}
            {!compressedImage && !isCompressing && !isTranslating && !errorState && (
              <section className="rounded-2xl bg-stone-900/70 border border-white/10 p-5 text-center space-y-2">
                <p className="text-xs sm:text-sm font-bold text-stone-200">
                  {isBm
                    ? 'Sesuai untuk menu pasar malam, papan tanda gerai, dan notis denai hutan'
                    : 'Great for Pasar Malam stall menus, restaurant signboards, and forest trail notices'}
                </p>
                <p className="text-xs text-stone-400 max-w-md mx-auto leading-relaxed">
                  {isBm
                    ? 'Foto dimampatkan secara automatik di telefon anda sebelum diterjemah supaya kekal pantas walaupun liputan tanah tinggi lemah.'
                    : 'Photos are resized to 1024px max and compressed right in your browser before translating so it stays fast on highland mobile signals.'}
                </p>
              </section>
            )}
          </div>
        </div>
      )}
      </div>
    </div>,
    document.body
  );
};
