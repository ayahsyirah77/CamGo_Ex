import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Camera,
  CheckCircle2,
  HelpCircle,
  Loader2,
  RefreshCw,
  ScanLine,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import { AR_STAMP_TARGETS, ArStampTarget } from '../config/arTargets';
import { loadArStampTargets } from '../services/arTargetsService';
import { claimArStamp, ClaimArStampResult } from '../services/passportService';
import { Language } from '../types';

const AFRAME_CDN_URL = 'https://aframe.io/releases/1.5.0/aframe.min.js';
const MINDAR_CDN_URL =
  'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-aframe.prod.js';

type CameraState = 'initializing' | 'scanning' | 'found' | 'error';

interface ArScannerPageProps {
  language?: Language | 'ms';
  userId?: string | null;
  onClose: () => void;
  onOpenPassport: () => void;
  onOpenSignIn: () => void;
}

interface MatchedResult {
  target: ArStampTarget;
  claimState: 'idle' | 'claiming' | 'claimed' | 'already' | 'guest' | 'error';
  claimResult?: ClaimArStampResult;
  errorMessage?: string;
}

function loadExternalScript(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.getAttribute('data-loaded') === 'true') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.addEventListener(
      'load',
      () => {
        script.setAttribute('data-loaded', 'true');
        resolve();
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        reject(new Error(`Could not load AR library: ${src}`));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });
}

function stopAllMediaTracks(container: HTMLElement | null): void {
  const videos = new Set<HTMLVideoElement>();
  if (container) {
    container.querySelectorAll('video').forEach((v) => videos.add(v));
  }
  document.querySelectorAll('video').forEach((v) => {
    if (v.closest('.mindar-ui-overlay') || v.id.startsWith('ar-vid-') || v.srcObject) {
      videos.add(v);
    }
  });

  videos.forEach((video) => {
    try {
      video.pause();
    } catch {
      // Ignore pause errors on detached elements
    }
    const stream = video.srcObject as MediaStream | null;
    if (stream && typeof stream.getTracks === 'function') {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    video.srcObject = null;
  });
}

function buildStarterBadgeEntity(target: ArStampTarget): HTMLElement {
  const group = document.createElement('a-entity');
  group.setAttribute('position', target.position || '0 0 0.12');
  if (target.rotateAnimation !== false) {
    group.setAttribute(
      'animation',
      'property: rotation; to: 0 360 0; loop: true; dur: 6000; easing: linear'
    );
  }

  const accent = target.labelColor || '#10b981';

  const disc = document.createElement('a-cylinder');
  disc.setAttribute('radius', '0.32');
  disc.setAttribute('height', '0.06');
  disc.setAttribute('rotation', '90 0 0');
  disc.setAttribute('color', accent);
  disc.setAttribute('metalness', '0.65');
  disc.setAttribute('roughness', '0.25');
  group.appendChild(disc);

  const ring = document.createElement('a-torus');
  ring.setAttribute('radius', '0.35');
  ring.setAttribute('radius-tubular', '0.032');
  ring.setAttribute('color', '#f59e0b');
  ring.setAttribute('metalness', '0.85');
  ring.setAttribute('roughness', '0.2');
  group.appendChild(ring);

  const innerGem = document.createElement('a-octahedron');
  innerGem.setAttribute('radius', '0.13');
  innerGem.setAttribute('position', '0 0 0.08');
  innerGem.setAttribute('color', '#fbbf24');
  innerGem.setAttribute('metalness', '0.75');
  innerGem.setAttribute('roughness', '0.2');
  group.appendChild(innerGem);

  return group;
}

export const ArScannerPage: React.FC<ArScannerPageProps> = ({
  language = 'en',
  userId,
  onClose,
  onOpenPassport,
  onOpenSignIn,
}) => {
  const isBm = language === 'bm' || language === 'ms';

  const sceneHostRef = useRef<HTMLDivElement | null>(null);
  const inFlightClaimsRef = useRef<Set<string>>(new Set());
  const sessionClaimedRef = useRef<Set<string>>(new Set());

  const [targets, setTargets] = useState<ArStampTarget[]>(AR_STAMP_TARGETS);
  const [targetsReady, setTargetsReady] = useState<boolean>(false);
  const [cameraState, setCameraState] = useState<CameraState>('initializing');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [matched, setMatched] = useState<MatchedResult | null>(null);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  // Hydrate live Firestore targets while starting immediately with default AR_STAMP_TARGETS
  useEffect(() => {
    let mounted = true;
    loadArStampTargets()
      .then((liveTargets) => {
        if (mounted && liveTargets.length > 0) {
          setTargets(liveTargets);
        }
      })
      .catch(() => {
        // Fallback to AR_STAMP_TARGETS already loaded
      })
      .finally(() => {
        if (mounted) setTargetsReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleTargetClaim = useCallback(
    async (target: ArStampTarget) => {
      if (!userId) {
        setMatched({ target, claimState: 'guest' });
        return;
      }

      if (
        inFlightClaimsRef.current.has(target.stampId) ||
        sessionClaimedRef.current.has(target.stampId)
      ) {
        return;
      }

      inFlightClaimsRef.current.add(target.stampId);
      setMatched({ target, claimState: 'claiming' });

      try {
        const result = await claimArStamp(
          userId,
          target.stampId,
          target.starsReward,
          target.placeName
        );
        sessionClaimedRef.current.add(target.stampId);
        setMatched({
          target,
          claimState: result.alreadyCollected ? 'already' : 'claimed',
          claimResult: result,
        });
        window.dispatchEvent(new CustomEvent('camgo-passport-updated'));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save stamp right now.';
        setMatched({ target, claimState: 'error', errorMessage: msg });
      } finally {
        inFlightClaimsRef.current.delete(target.stampId);
      }
    },
    [userId]
  );

  // Keep html, body, #root, a-scene, and WebGL canvas transparent while /ar-scanner is mounted
  useEffect(() => {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    htmlEl.classList.add('ar-scanner-active');
    bodyEl.classList.add('ar-scanner-active');

    const styleEl = document.createElement('style');
    styleEl.id = 'camgo-ar-transparent-style';
    styleEl.textContent = `
      html.ar-scanner-active,
      body.ar-scanner-active,
      body.ar-scanner-active #root {
        background: transparent !important;
        background-color: transparent !important;
      }
      body.ar-scanner-active video:not([id^="ar-vid-"]) {
        position: fixed !important;
        inset: 0 !important;
        top: 0 !important;
        left: 0 !important;
        width: 100vw !important;
        height: 100dvh !important;
        min-height: 100vh !important;
        object-fit: cover !important;
        z-index: 0 !important;
        opacity: 1 !important;
        visibility: visible !important;
        display: block !important;
        background: transparent !important;
        pointer-events: none !important;
      }
      body.ar-scanner-active a-scene,
      body.ar-scanner-active canvas.a-canvas {
        position: fixed !important;
        inset: 0 !important;
        width: 100vw !important;
        height: 100dvh !important;
        min-height: 100vh !important;
        z-index: 1 !important;
        background: transparent !important;
        background-color: transparent !important;
      }
    `;
    document.head.appendChild(styleEl);

    return () => {
      htmlEl.classList.remove('ar-scanner-active');
      bodyEl.classList.remove('ar-scanner-active');
      styleEl.remove();
    };
  }, []);

  // Initialize A-Frame + MindAR dynamically on mount and clean up thoroughly on unmount
  useEffect(() => {
    if (!targetsReady) return;
    let cancelled = false;
    const styleTimers: number[] = [];
    const host = sceneHostRef.current;
    if (!host) return;

    const cleanupScene = () => {
      const existingScene = host.querySelector('a-scene');
      if (existingScene) {
        try {
          const mindarSys = (existingScene as HTMLElement & {
            systems?: Record<string, { stop?: () => void }>;
          }).systems?.['mindar-image-system'];
          if (mindarSys && typeof mindarSys.stop === 'function') {
            mindarSys.stop();
          }
        } catch {
          // Ignore teardown errors
        }
      }
      stopAllMediaTracks(host);
      host.innerHTML = '';
      // Remove any stray MindAR overlays appended directly to body
      document.querySelectorAll('.mindar-ui-overlay').forEach((el) => el.remove());
    };

    const bootScanner = async () => {
      setCameraState('initializing');
      setCameraError(null);
      setMatched(null);

      // Verify HTTPS/localhost & MediaDevices support before initializing MindAR
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(
            isBm
              ? 'Kamera tidak tersedia. Pastikan laman dibuka melalui HTTPS di pelayar mudah alih moden.'
              : 'Camera access is unavailable. Please open CamGo over HTTPS in a modern mobile browser.'
          );
        }
        return;
      }

      // Probe camera permission explicitly for friendly fallback error messages
      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        probeStream.getTracks().forEach((track) => track.stop());
      } catch (permErr) {
        if (!cancelled) {
          const message =
            permErr instanceof Error ? permErr.message : 'Camera permission denied.';
          setCameraState('error');
          setCameraError(
            isBm
              ? `Akses kamera ditolak atau tidak ditemui (${message}). Sila benarkan kebenaran kamera dan cuba lagi.`
              : `Camera permission was denied or unavailable (${message}). Please allow camera access and tap Retry.`
          );
        }
        return;
      }

      try {
        await loadExternalScript(AFRAME_CDN_URL, 'camgo-aframe-cdn');
        await loadExternalScript(MINDAR_CDN_URL, 'camgo-mindar-cdn');
      } catch (libErr) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(
            libErr instanceof Error
              ? libErr.message
              : isBm
                ? 'Gagal memuatkan enjin WebAR.'
                : 'Failed to load WebAR engine libraries.'
          );
        }
        return;
      }

      if (cancelled || !sceneHostRef.current) return;

      host.innerHTML = '';

      const scene = document.createElement('a-scene');
      scene.setAttribute(
        'mindar-image',
        'imageTargetSrc: /ar/camgo-targets.mind; autoStart: true; uiLoading: no; uiError: no; uiScanning: no;'
      );
      scene.setAttribute('color-space', 'sRGB');
      scene.setAttribute('renderer', 'alpha: true; colorManagement: true; physicallyCorrectLights');
      scene.setAttribute('vr-mode-ui', 'enabled: false');
      scene.setAttribute('device-orientation-permission-ui', 'enabled: false');
      scene.setAttribute('embedded', '');
      scene.style.width = '100%';
      scene.style.height = '100%';
      scene.style.position = 'fixed';
      scene.style.inset = '0';
      scene.style.zIndex = '1';
      scene.style.background = 'transparent';
      scene.style.backgroundColor = 'transparent';

      const assets = document.createElement('a-assets');
      assets.setAttribute('timeout', '10000');

      const videoElements = new Map<number, HTMLVideoElement>();
      targets.forEach((target) => {
        if (target.assetType === 'video' && target.assetUrl.trim()) {
          const vid = document.createElement('video');
          vid.id = `ar-vid-${target.targetIndex}`;
          vid.src = target.assetUrl.trim();
          vid.setAttribute('loop', 'true');
          vid.loop = true;
          vid.setAttribute('muted', 'true');
          vid.muted = true;
          vid.setAttribute('playsinline', 'true');
          vid.setAttribute('webkit-playsinline', 'true');
          vid.setAttribute('crossOrigin', 'anonymous');
          vid.crossOrigin = 'anonymous';
          vid.preload = 'auto';
          assets.appendChild(vid);
          videoElements.set(target.targetIndex, vid);
        }
      });
      scene.appendChild(assets);

      const camera = document.createElement('a-camera');
      camera.setAttribute('position', '0 0 0');
      camera.setAttribute('look-controls', 'enabled: false');
      scene.appendChild(camera);

      // Soft ambient + directional lighting for GLB models & starter 3D badges
      const ambientLight = document.createElement('a-light');
      ambientLight.setAttribute('type', 'ambient');
      ambientLight.setAttribute('intensity', '1.15');
      scene.appendChild(ambientLight);

      const dirLight = document.createElement('a-light');
      dirLight.setAttribute('type', 'directional');
      dirLight.setAttribute('intensity', '0.85');
      dirLight.setAttribute('position', '1 2 2');
      scene.appendChild(dirLight);

      targets.forEach((target) => {
        const entity = document.createElement('a-entity');
        entity.setAttribute('mindar-image-target', `targetIndex: ${target.targetIndex}`);

        const pos = target.position || '0 0 0.1';
        const defaultScale = target.assetType === 'glb' ? '0.5 0.5 0.5' : '1 1 1';
        const scale = target.scale || defaultScale;
        const cleanUrl = target.assetUrl.trim();

        if (!cleanUrl || target.assetType === 'default_badge') {
          entity.appendChild(buildStarterBadgeEntity(target));
        } else if (target.assetType === 'glb') {
          const model = document.createElement('a-gltf-model');
          model.setAttribute('src', cleanUrl);
          model.setAttribute('position', pos);
          model.setAttribute('scale', scale);
          if (target.rotateAnimation) {
            model.setAttribute(
              'animation',
              'property: rotation; to: 0 360 0; loop: true; dur: 8000; easing: linear'
            );
          }
          model.addEventListener('model-error', () => {
            if (model.parentNode === entity) {
              entity.removeChild(model);
              entity.appendChild(buildStarterBadgeEntity(target));
            }
          });
          entity.appendChild(model);
        } else if (target.assetType === 'image') {
          const img = document.createElement('a-image');
          img.setAttribute('src', cleanUrl);
          img.setAttribute('position', pos);
          img.setAttribute('scale', scale);
          img.setAttribute('transparent', 'true');
          img.setAttribute('crossOrigin', 'anonymous');
          if (target.rotateAnimation) {
            img.setAttribute(
              'animation',
              'property: rotation; to: 0 360 0; loop: true; dur: 9000; easing: linear'
            );
          }
          entity.appendChild(img);
        } else if (target.assetType === 'video') {
          const videoEl = videoElements.get(target.targetIndex);
          if (videoEl) {
            const vidNode = document.createElement('a-video');
            vidNode.setAttribute('src', `#ar-vid-${target.targetIndex}`);
            vidNode.setAttribute('position', pos);
            vidNode.setAttribute('scale', scale);
            entity.appendChild(vidNode);
          } else {
            entity.appendChild(buildStarterBadgeEntity(target));
          }
        }

        entity.addEventListener('targetFound', () => {
          if (cancelled) return;
          setCameraState('found');
          const vid = videoElements.get(target.targetIndex);
          if (vid) {
            vid.play().catch(() => {
              // Ignore autoplay block if browser requires gesture
            });
          }
          void handleTargetClaim(target);
        });

        entity.addEventListener('targetLost', () => {
          if (cancelled) return;
          const vid = videoElements.get(target.targetIndex);
          if (vid) {
            vid.pause();
          }
          setCameraState('scanning');
        });

        scene.appendChild(entity);
      });

      const enforceTransparentCameraFeed = () => {
        const allVideos = new Set<HTMLVideoElement>();
        host.querySelectorAll('video').forEach((v) => allVideos.add(v));
        document.querySelectorAll('video').forEach((v) => {
          if (!v.id.startsWith('ar-vid-')) {
            allVideos.add(v);
          }
        });

        allVideos.forEach((v) => {
          v.setAttribute('playsinline', 'true');
          v.setAttribute('webkit-playsinline', 'true');
          v.setAttribute('muted', 'true');
          v.muted = true;
          if (!v.id.startsWith('ar-vid-')) {
            v.style.position = 'fixed';
            v.style.inset = '0';
            v.style.top = '0';
            v.style.left = '0';
            v.style.width = '100vw';
            v.style.height = '100dvh';
            v.style.objectFit = 'cover';
            v.style.zIndex = '0';
            v.style.opacity = '1';
            v.style.visibility = 'visible';
            v.style.display = 'block';
            v.style.backgroundColor = 'transparent';
            v.style.pointerEvents = 'none';
          }
        });

        const canvas = scene.querySelector('canvas.a-canvas') as HTMLCanvasElement | null;
        if (canvas) {
          canvas.style.position = 'fixed';
          canvas.style.inset = '0';
          canvas.style.width = '100vw';
          canvas.style.height = '100dvh';
          canvas.style.zIndex = '1';
          canvas.style.background = 'transparent';
          canvas.style.backgroundColor = 'transparent';
        }

        const renderer = (
          scene as HTMLElement & {
            renderer?: { setClearColor?: (color: number, alpha: number) => void };
          }
        ).renderer;
        if (renderer && typeof renderer.setClearColor === 'function') {
          renderer.setClearColor(0x000000, 0);
        }
      };

      scene.addEventListener('loaded', () => {
        if (cancelled) return;
        enforceTransparentCameraFeed();
      });

      scene.addEventListener('arReady', () => {
        if (cancelled) return;
        enforceTransparentCameraFeed();
        setCameraState('scanning');
      });

      scene.addEventListener('arError', (evt: Event) => {
        if (cancelled) return;
        const customEvt = evt as CustomEvent<{ error?: string }>;
        const detailErr = customEvt?.detail?.error || 'Target file or camera stream failed.';
        setCameraState('error');
        setCameraError(
          isBm
            ? `Ralat pengimbas AR (${detailErr}). Pastikan fail /ar/camgo-targets.mind wujud dan kebenaran kamera dibenarkan.`
            : `AR scanner error (${detailErr}). Ensure /ar/camgo-targets.mind is present and camera access is enabled.`
        );
      });

      host.appendChild(scene);
      enforceTransparentCameraFeed();
      [300, 800, 1500].forEach((delayMs) => {
        styleTimers.push(window.setTimeout(enforceTransparentCameraFeed, delayMs));
      });
    };

    void bootScanner();

    return () => {
      cancelled = true;
      styleTimers.forEach((id) => window.clearTimeout(id));
      cleanupScene();
    };
  }, [targetsReady, targets, retryNonce, isBm, handleTargetClaim]);

  const handleRetryCamera = () => {
    setRetryNonce((prev) => prev + 1);
  };

  const handleScanAnother = () => {
    setMatched(null);
    setCameraState((prev) => (prev === 'error' ? 'error' : 'scanning'));
  };

  const matchedPlaceLabel = matched
    ? isBm
      ? matched.target.placeNameMs || matched.target.placeName
      : matched.target.placeName
    : '';

  return (
    <div className="fixed inset-0 z-[150] bg-transparent text-white overflow-hidden select-none">
      {/* Live A-Frame / MindAR Stage (transparent so camera feed shows behind 3D objects) */}
      <div
        ref={sceneHostRef}
        className="fixed inset-0 w-full h-full overflow-hidden bg-transparent z-[1]"
      />

      {/* Fullscreen Top Bar (Hides Mobile Footer automatically on /ar-scanner) */}
      <header className="relative z-30 flex items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-zinc-950/90 via-zinc-950/55 to-transparent">
        <button
          type="button"
          onClick={onClose}
          className="h-10 w-10 rounded-full bg-zinc-950/75 hover:bg-zinc-900 border border-white/15 backdrop-blur-md flex items-center justify-center text-stone-100 cursor-pointer transition-colors shrink-0"
          aria-label={isBm ? 'Kembali' : 'Back'}
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-950/75 border border-white/15 backdrop-blur-md min-w-0">
          <ScanLine className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-sm font-bold tracking-tight truncate">
            {isBm ? 'Pengimbas AR' : 'AR Scanner'}
          </span>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              cameraState === 'found'
                ? 'bg-amber-400 shadow-[0_0_10px_#fbbf24]'
                : cameraState === 'scanning'
                  ? 'bg-emerald-400 animate-pulse shadow-[0_0_10px_#34d399]'
                  : cameraState === 'error'
                    ? 'bg-rose-500'
                    : 'bg-sky-400 animate-pulse'
            }`}
            title={cameraState}
          />
        </div>

        <button
          type="button"
          onClick={() => setShowHelp((prev) => !prev)}
          className="h-10 w-10 rounded-full bg-zinc-950/75 hover:bg-zinc-900 border border-white/15 backdrop-blur-md flex items-center justify-center text-stone-200 cursor-pointer transition-colors shrink-0"
          aria-label={isBm ? 'Bantuan AR' : 'AR Help'}
        >
          <HelpCircle className="w-5 h-5" />
        </button>
      </header>

      {/* Info / Help Drawer */}
      {showHelp && (
        <div className="relative z-40 mx-3 mt-1 p-4 rounded-2xl bg-[#07120e]/95 border border-emerald-500/30 backdrop-blur-xl shadow-2xl space-y-2.5 text-xs text-stone-200">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <Sparkles className="w-4 h-4" />
              <span>{isBm ? 'Panduan Aset WebAR CamGo' : 'CamGo WebAR Asset Guide'}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="p-1 rounded-full hover:bg-white/10 text-stone-400 hover:text-white cursor-pointer"
              aria-label="Close help"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-stone-300 leading-relaxed">
            {isBm
              ? 'Letakkan fail penanda MindAR yang dikompilasi di public/ar/camgo-targets.mind. Aset pilihan 3D (.glb), imej (.png), atau video (.mp4) boleh diletakkan dalam public/ar/ seperti public/ar/strawberry.glb.'
              : 'Place your compiled MindAR image target file at public/ar/camgo-targets.mind. Optional 3D models (.glb), badges (.png), or video loops (.mp4) belong in public/ar/ (for example, public/ar/strawberry.glb).'}
          </p>
          <div className="pt-1 border-t border-white/10 text-[11px] text-emerald-200/90 space-y-1">
            <p className="font-semibold">
              {isBm ? `Sasaran aktif (${targets.length}):` : `Active targets (${targets.length}):`}
            </p>
            <ul className="space-y-0.5 text-stone-300 font-mono text-[10px]">
              {targets.map((t) => (
                <li key={`${t.targetIndex}-${t.stampId}`} className="truncate">
                  #{t.targetIndex} · {t.stampId} ({t.assetType}) → +{t.starsReward}★
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Initializing Overlay */}
      {cameraState === 'initializing' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
          <div className="p-6 rounded-3xl bg-[#07120e]/85 border border-emerald-500/25 backdrop-blur-xl shadow-2xl flex flex-col items-center gap-3 max-w-xs">
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            <p className="text-sm font-bold text-white">
              {isBm ? 'Memulakan Kamera WebAR...' : 'Starting WebAR Camera...'}
            </p>
            <p className="text-xs text-stone-400 leading-relaxed">
              {isBm
                ? 'Sila benarkan akses kamera apabila diminta untuk mengimbas cop pasport highland.'
                : 'Allow camera access when prompted to scan Cameron Highlands AR stamps.'}
            </p>
          </div>
        </div>
      )}

      {/* Error Fallback Card with Retry Camera */}
      {cameraState === 'error' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center px-5 bg-zinc-950/90">
          <div className="w-full max-w-sm rounded-3xl bg-[#0a1914] border border-rose-500/35 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <Camera className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-extrabold text-white">
                {isBm ? 'Kamera AR Tidak Tersedia' : 'AR Camera Unavailable'}
              </h2>
              <p className="text-xs text-stone-300 leading-relaxed">
                {cameraError ||
                  (isBm
                    ? 'Pastikan sambungan HTTPS digunakan dan kebenaran kamera diaktifkan.'
                    : 'Ensure HTTPS is enabled and camera permission is allowed in your browser.')}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRetryCamera}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{isBm ? 'Cuba Semula Kamera' : 'Retry Camera'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHelp(true)}
                className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-stone-200 border border-white/10 font-semibold text-xs cursor-pointer transition-colors"
              >
                {isBm ? 'Lihat Panduan Fail Sasaran' : 'View Target File Setup Guide'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Center Emerald Scanning Reticle (Hidden when target found or error) */}
      {cameraState === 'scanning' && !matched && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6">
          <div className="relative w-60 h-60 sm:w-64 sm:h-64">
            <span className="absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 border-emerald-400 rounded-tl-2xl shadow-[0_0_16px_rgba(52,211,153,0.45)]" />
            <span className="absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 border-emerald-400 rounded-tr-2xl shadow-[0_0_16px_rgba(52,211,153,0.45)]" />
            <span className="absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 border-emerald-400 rounded-bl-2xl shadow-[0_0_16px_rgba(52,211,153,0.45)]" />
            <span className="absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 border-emerald-400 rounded-br-2xl shadow-[0_0_16px_rgba(52,211,153,0.45)]" />
            <div className="absolute inset-x-3 top-1/2 h-0.5 bg-gradient-to-r from-transparent via-emerald-400/90 to-transparent animate-pulse" />
          </div>
          <p className="mt-5 px-4 py-2 rounded-full bg-zinc-950/75 border border-emerald-500/30 backdrop-blur-md text-xs font-medium text-emerald-100 text-center">
            {isBm
              ? 'Halakan kamera ke penanda QR / poster CamGo'
              : 'Point your camera at a CamGo AR marker poster'}
          </p>
        </div>
      )}

      {/* Celebration Toast when Target Found */}
      {matched && (
        <div className="pointer-events-none absolute top-20 inset-x-3 z-30 flex justify-center">
          <div className="max-w-sm w-full px-4 py-3 rounded-2xl bg-[#071812]/95 border border-emerald-400/45 shadow-[0_12px_40px_rgba(16,185,129,0.28)] backdrop-blur-xl flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                {isBm
                  ? `Tahniah! Anda telah melawat ${matchedPlaceLabel}`
                  : `Congratulations! You have visited ${matchedPlaceLabel}`}
              </p>
              <p className="text-[11px] text-emerald-300 mt-0.5">
                {matched.claimState === 'claiming'
                  ? isBm
                    ? 'Menyimpan cop ke Pasport & Pangkat...'
                    : 'Saving stamp to Passport & Ranks...'
                  : matched.claimState === 'claimed'
                    ? isBm
                      ? `+${matched.target.starsReward} Bintang ditambah ke Pasport & Pangkat`
                      : `+${matched.target.starsReward} Star added to Passport & Ranks`
                    : matched.claimState === 'already'
                      ? isBm
                        ? 'Telah dikumpul sebelum ini'
                        : 'Already collected'
                      : matched.claimState === 'guest'
                        ? isBm
                          ? 'Log masuk untuk simpan bintang ini ke Pasport & Pangkat'
                          : 'Sign in to save this star to your Passport & Ranks'
                        : matched.errorMessage || (isBm ? 'Ralat menyimpan cop.' : 'Failed to save stamp.')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Up Bottom Action Sheet on Match */}
      {matched && (
        <div className="absolute inset-x-0 bottom-0 z-30 p-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-md mx-auto rounded-3xl bg-[#07120e]/95 border border-white/15 backdrop-blur-xl shadow-2xl p-4 space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                {matched.claimState === 'claimed' || matched.claimState === 'already' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : matched.claimState === 'guest' ? (
                  <UserCheck className="w-6 h-6 text-amber-300" />
                ) : (
                  <Star className="w-6 h-6 text-amber-300 fill-amber-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  {isBm ? 'Cop AR Dikesan' : 'AR Stamp Discovered'}
                </p>
                <h3 className="text-base font-extrabold text-white leading-snug break-words">
                  {matchedPlaceLabel}
                </h3>
                {matched.claimResult && (
                  <p className="text-xs text-amber-300 mt-0.5 font-medium">
                    {isBm ? 'Jumlah Bintang' : 'Total Stars'}: {matched.claimResult.newStarsTotal} ★ ·{' '}
                    {matched.claimResult.newRank}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {matched.claimState === 'guest' ? (
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{isBm ? 'Log Masuk' : 'Sign In'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenPassport}
                  className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Award className="w-4 h-4" />
                  <span>{isBm ? 'Pasport & Pangkat' : 'Passport & Ranks'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleScanAnother}
                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <ScanLine className="w-4 h-4" />
                <span>{isBm ? 'Imbas Lain' : 'Scan Another'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
