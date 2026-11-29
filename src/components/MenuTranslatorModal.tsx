import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Upload,
  X,
  ArrowLeft,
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
} from 'lucide-react';
import { Language } from '../types';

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

const LIVE_FRAME_MAX_WIDTH = 640;
const LIVE_FRAME_QUALITY = 0.65;
const LIVE_SCAN_COOLDOWN_MS = 2600;
const MOTION_POLL_MS = 450;
const SAMPLE_W = 32;
const SAMPLE_H = 18;

function sampleVideoLuma(video: HTMLVideoElement, sampleCanvas: HTMLCanvasElement): Uint8Array | null {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return null;
  sampleCanvas.width = SAMPLE_W;
  sampleCanvas.height = SAMPLE_H;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
  const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
  const luma = new Uint8Array(SAMPLE_W * SAMPLE_H);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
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
  maxWidth = LIVE_FRAME_MAX_WIDTH,
  quality = LIVE_FRAME_QUALITY
): CompressedImagePayload | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || video.readyState < 2) return null;

  let targetW = vw;
  let targetH = vh;
  if (targetW > maxWidth) {
    targetH = Math.max(1, Math.round((vh * maxWidth) / vw));
    targetW = maxWidth;
  }

  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, targetW, targetH);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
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

    const maxDim = 1280;
    let targetW = img.naturalWidth || img.width || 1280;
    let targetH = img.naturalHeight || img.height || 1280;

    if (targetW > maxDim || targetH > maxDim) {
      if (targetW >= targetH) {
        targetH = Math.round((targetH * maxDim) / targetW);
        targetW = maxDim;
      } else {
        targetW = Math.round((targetW * maxDim) / targetH);
        targetH = maxDim;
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

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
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

  const [mode, setMode] = useState<TranslatorMode>('live');
  // Default live translation target to English as requested for instant camera overlay translation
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
  const [copiedField, setCopiedField] = useState<'original' | 'translated' | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Live viewfinder states
  const [cameraStatus, setCameraStatus] = useState<'starting' | 'ready' | 'denied' | 'unavailable'>(
    'starting'
  );
  const [cameraError, setCameraError] = useState<string>('');
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [frozenFrameUrl, setFrozenFrameUrl] = useState<string | null>(null);
  const [motionState, setMotionState] = useState<'scanning' | 'moving' | 'translating' | 'paused'>(
    'scanning'
  );
  const [showArOverlay, setShowArOverlay] = useState(true);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState<TextRegionOverlay | null>(null);
  const [viewportDims, setViewportDims] = useState<BoxDimensions>({ width: 0, height: 0 });
  const [videoDims, setVideoDims] = useState<BoxDimensions>({ width: 640, height: 480 });

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraAttemptIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const viewportContainerRef = useRef<HTMLDivElement>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Frame-diff & in-flight locks
  const inFlightRef = useRef(false);
  const lastAttemptAtRef = useRef(0);
  const rateLimitUntilRef = useRef(0);
  const prevPollSigRef = useRef<Uint8Array | null>(null);
  const lastScannedSigRef = useRef<Uint8Array | null>(null);
  const lastScannedLangRef = useRef<string>('');
  const steadyCountRef = useRef(0);
  const targetLanguageRef = useRef(targetLanguage);
  targetLanguageRef.current = targetLanguage;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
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
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCameraStream = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      stopCameraStream();
      const notice = isBm
        ? 'Pratonton kamera langsung tidak disokong dalam persekitaran ini — muat naik atau ambil foto di bawah.'
        : 'Live camera preview is unavailable in this browser environment — upload or snap a photo below.';
      setCameraStatus('unavailable');
      setCameraError(notice);
      setCameraFallbackNotice(notice);
      setMode('manual');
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
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
        if (videoRef.current.videoWidth && videoRef.current.videoHeight) {
          setVideoDims({
            width: videoRef.current.videoWidth,
            height: videoRef.current.videoHeight,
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
          ? 'Pratonton kamera langsung disekat dalam bingkai terbenam ini — muat naik atau ambil foto di bawah.'
          : 'Live camera preview is blocked in this embedded frame — upload or snap a photo below.'
        : isBm
          ? 'Kamera langsung tidak ditemui atau sibuk — muat naik atau ambil foto di bawah.'
          : 'Live camera is unavailable on this device — upload or snap a photo below.';

      setCameraStatus(blockedByPolicyOrPermission ? 'denied' : 'unavailable');
      setCameraError(fallbackNotice);
      setCameraFallbackNotice(fallbackNotice);
      setMode('manual');
    }
  }, [isBm, stopCameraStream]);

  // Reset & manage lifecycle when modal opens/closes or mode switches
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      inFlightRef.current = false;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsSpeaking(false);
      return;
    }

    if (mode === 'live') {
      setIsPaused(false);
      setFrozenFrameUrl(null);
      setMotionState('scanning');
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
  }, [isOpen, mode, startCameraStream, stopCameraStream]);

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
      scanType: 'live' | 'photo'
    ): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setErrorState({
          isOffline: true,
          message: isBm
            ? 'Anda sedang luar talian. Sambungkan internet sebentar dan cuba semula.'
            : 'You appear to be offline. Reconnect to mobile data or Wi-Fi and tap Retry.',
        });
        return false;
      }

      if (inFlightRef.current) return false;
      inFlightRef.current = true;
      lastAttemptAtRef.current = Date.now();

      setIsTranslating(true);
      if (scanType === 'live') {
        setMotionState('translating');
      }
      setErrorState(null);

      try {
        const cleanBase64 = payload.base64
          .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
          .trim();
        const response = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: cleanBase64,
            mimeType: payload.mimeType,
            targetLanguage: lang,
            uiLanguage: language,
            mode: scanType,
          }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          if (response.status === 429 || data?.code === 'RATE_LIMITED') {
            rateLimitUntilRef.current = Date.now() + 6000;
            setErrorState({
              isRateLimit: true,
              message: isBm
                ? 'Had permintaan AI sedang sibuk sebentar (429). Menunggu beberapa saat...'
                : 'Translation quota is momentarily busy (429). Pausing briefly before retry.',
            });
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

        if (scanType === 'photo' || hasReadableText) {
          setResult({
            hasText: hasReadableText,
            detectedLanguage: data.detectedLanguage || 'Detected Text',
            summary: data.summary || '',
            originalText: data.originalText || '',
            translatedText: data.translatedText || '',
            regions: nextRegions,
            contextNotes: Array.isArray(data.contextNotes) ? data.contextNotes : [],
            targetLanguage: data.targetLanguage || lang,
            model: data.model,
          });
          setSelectedRegion(null);
        }
        return true;
      } catch (err: any) {
        const msg = String(err?.message || '');
        const offline =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          /failed to fetch|networkerror|load failed/i.test(msg);

        setErrorState({
          isOffline: offline,
          message: offline
            ? isBm
              ? 'Sambungan internet terputus. Sila semak liputan anda.'
              : 'Network connection interrupted. Please check your signal.'
            : msg ||
              (isBm
                ? 'Ralat terjemahan berlaku. Sila cuba sebentar lagi.'
                : 'Something went wrong while translating.'),
        });
        return false;
      } finally {
        inFlightRef.current = false;
        setIsTranslating(false);
      }
    },
    [isBm, language]
  );

  // Trigger a live capture immediately (used both by auto-scanner and manual "Refresh Scan")
  const triggerLiveFrameScan = useCallback(
    async (force = false) => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || inFlightRef.current) return;

      if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');
      if (!sampleCanvasRef.current) sampleCanvasRef.current = document.createElement('canvas');

      if (force) {
        rateLimitUntilRef.current = 0;
        lastAttemptAtRef.current = 0;
        prevPollSigRef.current = null;
        lastScannedSigRef.current = null;
        lastScannedLangRef.current = '';
        steadyCountRef.current = 0;
        setFrozenFrameUrl(null);
        setIsPaused(false);
        setSelectedRegion(null);
      }

      const sig = sampleVideoLuma(video, sampleCanvasRef.current);
      const payload = captureVideoJpegFrame(
        video,
        captureCanvasRef.current,
        LIVE_FRAME_MAX_WIDTH,
        LIVE_FRAME_QUALITY
      );
      if (!payload) return;

      setVideoDims({ width: video.videoWidth || payload.width, height: video.videoHeight || payload.height });

      if (sig) {
        lastScannedSigRef.current = sig;
      }
      lastScannedLangRef.current = targetLanguageRef.current;

      await sendTranslateRequest(payload, targetLanguageRef.current, 'live');
      if (!isPaused || force) {
        setMotionState('scanning');
      }
    },
    [isPaused, sendTranslateRequest]
  );

  // Live Auto-Scan loop with frame-diff stability detection & in-flight lock
  useEffect(() => {
    if (!isOpen || mode !== 'live' || cameraStatus !== 'ready' || isPaused) {
      if (isPaused) setMotionState('paused');
      return;
    }

    if (!sampleCanvasRef.current) sampleCanvasRef.current = document.createElement('canvas');
    if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || video.readyState < 2) return;
      if (inFlightRef.current) {
        setMotionState('translating');
        return;
      }

      const now = Date.now();
      if (now < rateLimitUntilRef.current) return;

      const currentSig = sampleVideoLuma(video, sampleCanvasRef.current!);
      if (!currentSig) return;

      if (!prevPollSigRef.current) {
        prevPollSigRef.current = currentSig;
        steadyCountRef.current = 1;
        setMotionState('scanning');
        if (!lastScannedSigRef.current) {
          triggerLiveFrameScan(false);
        }
        return;
      }

      const motionDiff = computeLumaDiff(currentSig, prevPollSigRef.current);
      prevPollSigRef.current = currentSig;

      // Require camera to be held reasonably steady (allow slight handheld tremor)
      if (motionDiff > 0.14) {
        steadyCountRef.current = 0;
        setMotionState('moving');
        return;
      }

      steadyCountRef.current += 1;
      setMotionState('scanning');

      if (steadyCountRef.current < 1) return;
      if (now - lastAttemptAtRef.current < LIVE_SCAN_COOLDOWN_MS) return;

      const sceneChanged =
        !lastScannedSigRef.current ||
        computeLumaDiff(currentSig, lastScannedSigRef.current) > 0.045 ||
        lastScannedLangRef.current !== targetLanguageRef.current;

      if (!sceneChanged) return;

      triggerLiveFrameScan(false);
    }, MOTION_POLL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, mode, cameraStatus, isPaused, triggerLiveFrameScan]);

  // Freeze / Resume Live toggle
  const handleToggleFreeze = () => {
    if (isPaused) {
      setIsPaused(false);
      setFrozenFrameUrl(null);
      setMotionState('scanning');
      // Allow immediate fresh scan after unpausing
      lastAttemptAtRef.current = 0;
      return;
    }

    const video = videoRef.current;
    if (video && video.readyState >= 2) {
      if (!captureCanvasRef.current) captureCanvasRef.current = document.createElement('canvas');
      const snap = captureVideoJpegFrame(video, captureCanvasRef.current, 1024, 0.85);
      if (snap) {
        setFrozenFrameUrl(snap.dataUrl);
      }
    }
    setIsPaused(true);
    setMotionState('paused');
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setMode('manual');
    setErrorState(null);
    setResult(null);
    setIsCompressing(true);

    try {
      const compressed = await compressImageFile(file);
      setCompressedImage(compressed);
      setVideoDims({ width: compressed.width, height: compressed.height });
      setIsCompressing(false);
      await sendTranslateRequest(compressed, targetLanguage, 'photo');
    } catch (err: any) {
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
      if (isPaused && frozenFrameUrl) {
        const base64 = frozenFrameUrl.split(',')[1] || '';
        if (base64) {
          sendTranslateRequest(
            {
              base64,
              dataUrl: frozenFrameUrl,
              mimeType: 'image/jpeg',
              sizeKb: Math.round((base64.length * 3) / 4 / 1024),
              width: videoDims.width,
              height: videoDims.height,
            },
            newLang,
            'live'
          );
        }
      } else {
        lastScannedLangRef.current = '';
        lastAttemptAtRef.current = 0;
        triggerLiveFrameScan(true);
      }
    }
  };

  const handleResetManual = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setCompressedImage(null);
    setResult(null);
    setErrorState(null);
  };

  const handleCopy = async (text: string, field: 'original' | 'translated') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleListen = () => {
    if (!result?.translatedText || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(result.translatedText);
    const langMeta =
      TARGET_LANGUAGES.find((t) => t.value === result.targetLanguage) ||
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

    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  if (!isOpen) return null;

  const liveMediaRect = getRenderedMediaRect(
    viewportDims.width,
    viewportDims.height,
    videoDims.width,
    videoDims.height,
    'cover'
  );

  const renderArOverlays = (
    regions: TextRegionOverlay[],
    mediaRect: { left: number; top: number; width: number; height: number }
  ) => {
    if (!showArOverlay || regions.length === 0 || mediaRect.width <= 0 || mediaRect.height <= 0) {
      return null;
    }

    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        {regions.map((region, idx) => {
          const left = mediaRect.left + (region.xmin / 1000) * mediaRect.width;
          const top = mediaRect.top + (region.ymin / 1000) * mediaRect.height;
          const width = Math.max(44, ((region.xmax - region.xmin) / 1000) * mediaRect.width);
          const height = Math.max(22, ((region.ymax - region.ymin) / 1000) * mediaRect.height);

          // Skip overlays completely off-screen
          if (
            left + width < 0 ||
            top + height < 0 ||
            left > viewportDims.width ||
            top > viewportDims.height
          ) {
            return null;
          }

          const fontSize = Math.max(10, Math.min(16, Math.round(height * 0.52)));
          const isSelected = selectedRegion === region;

          return (
            <button
              key={`${region.xmin}-${region.ymin}-${idx}`}
              type="button"
              onClick={() => setSelectedRegion(isSelected ? null : region)}
              style={{
                left: `${Math.max(4, Math.min(viewportDims.width - width - 4, left))}px`,
                top: `${Math.max(4, Math.min(viewportDims.height - height - 4, top))}px`,
                minWidth: `${Math.min(width, viewportDims.width - 12)}px`,
                maxWidth: `${Math.max(width + 48, viewportDims.width * 0.85)}px`,
                minHeight: `${height}px`,
                fontSize: `${fontSize}px`,
              }}
              className={`pointer-events-auto absolute px-2 py-0.5 rounded-md backdrop-blur-md text-left font-semibold leading-snug shadow-[0_4px_16px_rgba(0,0,0,0.75)] transition-all duration-200 cursor-pointer flex items-center ${
                isSelected
                  ? 'bg-teal-600/95 border-2 border-white text-white z-30 scale-[1.02]'
                  : 'bg-stone-950/82 hover:bg-stone-900/95 border border-teal-400/75 text-white z-20'
              }`}
              title={region.original || undefined}
            >
              <span className="line-clamp-3 break-words">{region.translated}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[135] bg-stone-950 text-stone-100 flex flex-col overflow-hidden animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Live Menu and Signboard Translator"
    >
      {/* Hidden File Inputs for Manual Capture / Upload */}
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
      <header className="shrink-0 z-30 border-b border-white/10 bg-stone-950/95 backdrop-blur-md px-3.5 sm:px-6 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-white border border-white/10 cursor-pointer shrink-0 transition-colors"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="p-1.5 sm:p-2 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30 shrink-0">
              <ScanText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="no-mobile-clamp text-sm sm:text-base font-heading font-black text-white truncate leading-tight">
                {isBm ? 'Penterjemah Kamera Langsung' : 'Live AR Menu & Sign Translator'}
              </h2>
              <p className="text-[11px] text-stone-400 truncate hidden sm:block">
                {isBm
                  ? 'Halakan kamera untuk terjemahan automatik di atas skrin'
                  : 'Point camera at menus or road signs for instant on-screen translation'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-white border border-white/10 transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Mode Switcher + Language Pills */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-stone-900 border border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCameraFallbackNotice(null);
                setMode('live');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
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
              onClick={() => setMode('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'manual'
                  ? 'bg-teal-500 text-stone-950 shadow-sm'
                  : 'text-stone-300 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isBm ? 'Ambil Foto / Muat Naik' : 'Capture / Upload'}</span>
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
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer border shrink-0 ${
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

      {/* LIVE AUTO-SCAN VIEWFINDER MODE */}
      {mode === 'live' && (
        <div className="flex-1 min-h-0 relative bg-black flex flex-col overflow-hidden">
          <div ref={viewportContainerRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
            {/* Live Video Feed */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth && v.videoHeight) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
                }
              }}
              onPlaying={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth && v.videoHeight) {
                  setVideoDims({ width: v.videoWidth, height: v.videoHeight });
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

            {/* Frozen Frame Still Overlay when Paused */}
            {frozenFrameUrl && (
              <img
                src={frozenFrameUrl}
                alt="Frozen camera frame"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}

            {/* Direct On-Screen AR Translation Overlays */}
            {cameraStatus === 'ready' && result?.regions && renderArOverlays(result.regions, liveMediaRect)}

            {/* Viewfinder Corner Framing Guide (subtle) */}
            {cameraStatus === 'ready' && !frozenFrameUrl && (
              <div className="absolute inset-4 sm:inset-8 pointer-events-none z-10">
                <div className="w-6 h-6 border-t-2 border-l-2 border-emerald-400/60 rounded-tl-lg absolute top-0 left-0" />
                <div className="w-6 h-6 border-t-2 border-r-2 border-emerald-400/60 rounded-tr-lg absolute top-0 right-0" />
                <div className="w-6 h-6 border-b-2 border-l-2 border-emerald-400/60 rounded-bl-lg absolute bottom-0 left-0" />
                <div className="w-6 h-6 border-b-2 border-r-2 border-emerald-400/60 rounded-br-lg absolute bottom-0 right-0" />
              </div>
            )}

            {/* Top Viewfinder HUD: Auto-Scanning Status Pill + Manual Refresh Scan & Freeze Controls */}
            {cameraStatus === 'ready' && (
              <div className="absolute top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
                <div
                  className={`pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border text-xs font-bold shadow-lg ${
                    motionState === 'paused'
                      ? 'bg-amber-950/85 border-amber-400/60 text-amber-200'
                      : motionState === 'translating'
                        ? 'bg-teal-950/85 border-teal-400/60 text-teal-200'
                        : motionState === 'moving'
                          ? 'bg-stone-900/85 border-white/20 text-stone-200'
                          : 'bg-stone-950/80 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  {motionState === 'translating' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-300" />
                  ) : motionState === 'paused' ? (
                    <Pause className="w-3.5 h-3.5 text-amber-300" />
                  ) : (
                    <span
                      className={`w-2 h-2 rounded-full ${
                        motionState === 'moving'
                          ? 'bg-amber-400'
                          : 'bg-emerald-400 animate-pulse'
                      }`}
                    />
                  )}
                  <span>
                    {motionState === 'paused'
                      ? isBm
                        ? 'Dijeda · Bingkai Dibekukan'
                        : 'Paused · Frame Frozen'
                      : motionState === 'translating'
                        ? isBm
                          ? 'Menterjemah...'
                          : 'Translating...'
                        : motionState === 'moving'
                          ? isBm
                            ? 'Pegang stabil...'
                            : 'Hold steady...'
                          : isBm
                            ? 'Mengimbas automatik...'
                            : 'Auto-scanning...'}
                  </span>
                </div>

                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowArOverlay((v) => !v)}
                    className={`min-h-[36px] px-2.5 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-lg whitespace-nowrap shrink-0 ${
                      showArOverlay
                        ? 'bg-teal-600/85 border-teal-300 text-white'
                        : 'bg-stone-950/80 border-white/20 text-stone-300'
                    }`}
                    aria-label={isBm ? 'Togol Lapisan AR' : 'Toggle AR Overlay'}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">AR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerLiveFrameScan(true)}
                    disabled={isTranslating}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-teal-600/90 hover:bg-teal-500 border border-teal-300/70 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-lg transition-all active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
                    title={
                      isBm
                        ? 'Tangkap bingkai baharu dan terjemah semula serta-merta'
                        : 'Capture a fresh frame and run AI translation immediately'
                    }
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTranslating ? 'animate-spin' : ''}`} />
                    <span>{isBm ? 'Imbas Semula' : 'Refresh Scan'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFreeze}
                    className={`min-h-[36px] px-3 py-1.5 rounded-full backdrop-blur-md border text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-lg transition-all whitespace-nowrap shrink-0 ${
                      isPaused
                        ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300 text-stone-950'
                        : 'bg-amber-500/90 hover:bg-amber-400 border-amber-300 text-stone-950'
                    }`}
                  >
                    {isPaused ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isBm ? 'Sambung' : 'Resume'}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        <span>{isBm ? 'Bekukan' : 'Freeze'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Selected Region Popover Pill */}
            {selectedRegion && (
              <div className="absolute top-14 left-3 right-3 z-30 flex justify-center pointer-events-none">
                <div className="pointer-events-auto max-w-md rounded-2xl bg-stone-950/95 border border-teal-400/50 px-3.5 py-2.5 shadow-2xl flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <span className="text-[10px] font-mono uppercase text-amber-300 block">
                      {selectedRegion.original || (isBm ? 'Teks Asal' : 'Original')}
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-white">
                      {selectedRegion.translated}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRegion(null)}
                    className="p-1 rounded-full bg-stone-800 text-stone-300 hover:text-white shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Camera Starting / Permission Denied / Unavailable Fallback */}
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
                        <Camera className="w-6 h-6" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-bold text-white">
                          {isBm ? 'Akses Kamera Diperlukan' : 'Camera Access Needed'}
                        </h3>
                        <p className="text-xs text-stone-300 leading-relaxed">{cameraError}</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={startCameraStream}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                        >
                          {isBm ? 'Cuba Kamera Semula' : 'Retry Camera'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('manual')}
                          className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-100 text-xs font-bold cursor-pointer"
                        >
                          {isBm ? 'Guna Foto / Muat Naik' : 'Use Photo / Upload'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Floating Bottom Sheet Over Live Camera Preview */}
          <div className="shrink-0 z-30 bg-stone-950/92 backdrop-blur-xl border-t border-white/15 rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.7)] max-h-[55vh] flex flex-col">
            <button
              type="button"
              onClick={() => setIsSheetExpanded((v) => !v)}
              className="w-full px-4 pt-2.5 pb-2 flex items-center justify-between gap-2 cursor-pointer text-left shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-teal-400 shrink-0" />
                <span className="text-xs font-extrabold text-white truncate">
                  {result?.hasText
                    ? `${result.detectedLanguage} → ${result.targetLanguage}`
                    : isBm
                      ? 'Halakan kamera ke menu atau papan tanda'
                      : 'Aim at any menu, stall sign, or trail notice'}
                </span>
                {result?.regions && result.regions.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/40 text-[10px] font-mono font-bold text-teal-200 shrink-0">
                    {result.regions.length} {isBm ? 'blok' : 'AR'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0 text-stone-400 text-[11px] font-bold">
                <span>{isSheetExpanded ? (isBm ? 'Tutup' : 'Minimize') : (isBm ? 'Penuh' : 'Details')}</span>
                {isSheetExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </div>
            </button>

            {/* Error inline inside live sheet */}
            {errorState && (
              <div className="mx-4 mb-2 rounded-xl bg-rose-950/60 border border-rose-500/40 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-200">
                <div className="flex items-center gap-2 min-w-0">
                  {errorState.isOffline ? (
                    <WifiOff className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">{errorState.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => triggerLiveFrameScan(true)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold shrink-0 cursor-pointer"
                >
                  {isBm ? 'Cuba' : 'Retry'}
                </button>
              </div>
            )}

            <div className="overflow-y-auto px-4 pb-[max(0.85rem,env(safe-area-inset-bottom))] space-y-3">
              {result?.hasText ? (
                <>
                  {!isSheetExpanded ? (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        {result.summary && (
                          <p className="text-[11px] text-emerald-300 font-medium truncate">
                            {result.summary}
                          </p>
                        )}
                        <p className="text-xs sm:text-sm text-white font-medium line-clamp-2 leading-relaxed">
                          {result.translatedText}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleListen}
                          className={`p-2 rounded-xl border cursor-pointer ${
                            isSpeaking
                              ? 'bg-rose-600 border-rose-400 text-white'
                              : 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                          }`}
                          aria-label="Listen"
                        >
                          {isSpeaking ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(result.translatedText, 'translated')}
                          className="p-2 rounded-xl bg-stone-800 border border-white/10 text-stone-200 cursor-pointer"
                          aria-label="Copy translation"
                        >
                          {copiedField === 'translated' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      {result.summary && (
                        <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
                          {result.summary}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-stone-900 border border-white/10 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                            <span className="text-[10px] font-mono font-bold uppercase text-amber-300">
                              {isBm ? 'Teks Asal' : 'Detected Original'} ({result.detectedLanguage})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(result.originalText, 'original')}
                              className="px-2 py-1 rounded-lg bg-stone-800 text-[11px] font-bold text-stone-200 flex items-center gap-1 cursor-pointer"
                            >
                              {copiedField === 'original' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedField === 'original' ? (isBm ? 'Disalin' : 'Copied') : (isBm ? 'Salin' : 'Copy')}</span>
                            </button>
                          </div>
                          <p className="text-xs text-stone-200 whitespace-pre-line leading-relaxed">
                            {result.originalText}
                          </p>
                        </div>

                        <div className="rounded-xl bg-teal-950/40 border border-teal-400/40 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                            <span className="text-[10px] font-mono font-bold uppercase text-teal-300">
                              {result.targetLanguage}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={handleListen}
                                className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  isSpeaking ? 'bg-rose-600 text-white' : 'bg-teal-500/20 text-teal-200'
                                }`}
                              >
                                {isSpeaking ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3 h-3" />}
                                <span>{isSpeaking ? (isBm ? 'Henti' : 'Stop') : (isBm ? 'Dengar' : 'Listen')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopy(result.translatedText, 'translated')}
                                className="px-2 py-1 rounded-lg bg-stone-800 text-[11px] font-bold text-stone-200 flex items-center gap-1 cursor-pointer"
                              >
                                {copiedField === 'translated' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                <span>{copiedField === 'translated' ? (isBm ? 'Disalin' : 'Copied') : (isBm ? 'Salin' : 'Copy')}</span>
                              </button>
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm text-white font-medium whitespace-pre-line leading-relaxed">
                            {result.translatedText}
                          </p>
                        </div>
                      </div>

                      {result.contextNotes.length > 0 && (
                        <div className="rounded-xl bg-stone-900/90 border border-amber-500/30 p-3 space-y-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-amber-300">
                            <Info className="w-3.5 h-3.5" />
                            <span>{isBm ? 'Nota Konteks Tempatan' : 'Local Malaysian Context'}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {result.contextNotes.map((item, idx) => (
                              <div key={`${item.term}-${idx}`} className="rounded-lg bg-stone-950/80 border border-white/10 p-2.5">
                                <span className="text-xs font-bold text-amber-200 block">{item.term}</span>
                                <p className="text-[11px] text-stone-300 mt-0.5 leading-relaxed">{item.note}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-stone-400 pb-1">
                  {isBm
                    ? 'Terjemahan akan muncul secara langsung di atas teks asal apabila kamera berada dalam keadaan stabil.'
                    : 'Translated text will appear directly over the original text on screen once the camera holds steady.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CAPTURE PHOTO / UPLOAD IMAGE MODE */}
      {mode === 'manual' && (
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
                className="group rounded-2xl p-4 bg-gradient-to-br from-emerald-950/90 via-stone-900 to-teal-950/85 border-2 border-emerald-400/60 hover:border-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.2)] flex items-center gap-3.5 text-left transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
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
                className="group rounded-2xl p-4 bg-stone-900/95 border-2 border-cyan-400/45 hover:border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.14)] flex items-center gap-3.5 text-left transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60"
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
                  <span className="absolute bottom-2 right-2 z-20 px-2 py-0.5 rounded-full bg-black/80 text-[10px] font-mono font-bold text-emerald-300 border border-white/15">
                    {compressedImage.width}×{compressedImage.height} · {compressedImage.sizeKb} KB
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetManual}
                      disabled={isTranslating}
                      className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isBm ? 'Ambil Semula / Pilih Lain' : 'Retake / Choose Another'}</span>
                    </button>

                    {!isTranslating && (
                      <button
                        type="button"
                        onClick={() => sendTranslateRequest(compressedImage, targetLanguage, 'photo')}
                        className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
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
                          ? 'Had Permintaan Sementara'
                          : 'Temporary Rate Limit'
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
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isBm ? 'Cuba Lagi' : 'Retry'}</span>
                  </button>
                )}
              </section>
            )}

            {/* Bilingual Results Display */}
            {result && !isTranslating && (
              <section className="space-y-4 animate-in fade-in duration-200">
                {result.summary && (
                  <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/30 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-200">
                    <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{result.summary}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Detected Original Text Card */}
                  <div className="rounded-2xl bg-stone-900/95 border border-white/10 p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-stone-400 block">
                            {isBm ? 'Teks Asal Dikesan' : 'Detected Original Text'}
                          </span>
                          <span className="text-xs font-bold text-amber-300 truncate block">
                            {result.detectedLanguage}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(result.originalText, 'original')}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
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

                      <p className="text-xs sm:text-sm text-stone-200 whitespace-pre-line leading-relaxed break-words">
                        {result.originalText ||
                          (isBm ? 'Tiada teks jelas dikesan.' : 'No clear text detected.')}
                      </p>
                    </div>
                  </div>

                  {/* Translated Text Card */}
                  <div className="rounded-2xl bg-gradient-to-b from-teal-950/50 to-stone-900/95 border border-teal-400/40 p-4 flex flex-col justify-between gap-3 shadow-lg">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-teal-300 block">
                            {isBm ? 'Teks Terjemahan' : 'Translated Text'}
                          </span>
                          <span className="text-xs font-bold text-white truncate block">
                            {result.targetLanguage}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleListen}
                            className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                              isSpeaking
                                ? 'bg-rose-600/80 border-rose-400 text-white'
                                : 'bg-teal-500/20 hover:bg-teal-500/30 border-teal-400/40 text-teal-200'
                            }`}
                          >
                            {isSpeaking ? (
                              <>
                                <Square className="w-3 h-3 fill-current" />
                                <span>{isBm ? 'Henti' : 'Stop'}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>{isBm ? 'Dengar' : 'Listen'}</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(result.translatedText, 'translated')}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/10 text-stone-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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

                      <p className="text-sm sm:text-[15px] text-white font-medium whitespace-pre-line leading-relaxed break-words">
                        {result.translatedText ||
                          (isBm ? 'Tiada terjemahan dijana.' : 'No translation generated.')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Local Malaysian Context Notes */}
                {result.contextNotes.length > 0 && (
                  <div className="rounded-2xl bg-stone-900/90 border border-amber-500/30 p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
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
                          <span className="text-xs font-bold text-amber-200 block">
                            {item.term}
                          </span>
                          <p className="text-xs text-stone-300 leading-relaxed">{item.note}</p>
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
                    : 'Photos are compressed right in your browser before translating so it stays fast even on weak Cameron Highlands mobile signals.'}
                </p>
              </section>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
