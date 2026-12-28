import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  Loader2,
  RefreshCw,
  ScanLine,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ADMIN_TEST_AR_TARGETS,
  AR_STAMP_TARGETS,
  ArStampTarget,
} from '../config/arTargets';
import {
  loadArStampTargets,
  readCachedArStampTargets,
} from '../services/arTargetsService';
import { claimArStamp, ClaimArStampResult } from '../services/passportService';
import {
  DirectoryStamp,
  awardDirectoryStamp,
  buildVerifiedDirectoryCatalog,
  generateStampSerialCode,
} from '../services/directoryPassportService';
import { StampDropAnimation } from '../components/DirectoryStampArtwork';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { Language } from '../types';

const AFRAME_CDN_URL = 'https://aframe.io/releases/1.5.0/aframe.min.js';
const MINDAR_CDN_URL =
  'https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image-aframe.prod.js';
const MINDAR_TARGET_FILE = '/ar/camgo-targets.mind';
const STARTUP_TIMEOUT_MS = 30000;

type CameraState = 'initializing' | 'ready' | 'scanning' | 'found' | 'error';
type StartupStage = 'checking-mind' | 'camera-ok' | 'mounting-scene' | 'ar-ready' | 'ar-error';

interface WindowWithAr extends Window {
  AFRAME?: { systems?: Record<string, unknown> };
  MINDAR?: { IMAGE?: unknown };
}

type MindArSceneElement = HTMLElement & {
  hasLoaded?: boolean;
  pause?: () => void;
  renderer?: { setClearColor?: (color: number, alpha: number) => void };
  systems?: Record<
    string,
    {
      stop?: () => void;
      controller?: unknown;
      el?: { object3D?: unknown };
    }
  >;
};

function formatErrorDetail(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: unknown; message?: unknown };
    const name = typeof e.name === 'string' && e.name.trim() ? e.name.trim() : 'Error';
    const message =
      typeof e.message === 'string' && e.message.trim() ? e.message.trim() : String(err);
    return `${name}: ${message}`;
  }
  return String(err);
}

function hasMindArRegistered(win: WindowWithAr): boolean {
  if (win.MINDAR?.IMAGE) return true;
  const systems = win.AFRAME?.systems;
  return Boolean(systems && 'mindar-image-system' in systems);
}

interface ArScannerPageProps {
  language?: Language | 'ms';
  userId?: string | null;
  isAdmin?: boolean;
  onClose: () => void;
  onOpenPassport: () => void;
  onOpenSignIn: () => void;
}

interface MatchedResult {
  target: ArStampTarget;
  claimState: 'idle' | 'test_mode' | 'claiming' | 'claimed' | 'already' | 'guest' | 'error';
  claimResult?: ClaimArStampResult;
  errorMessage?: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(errorMsg));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isLibraryReady(globalCheck: () => boolean): boolean {
  try {
    return globalCheck();
  } catch {
    return false;
  }
}

function findExistingScript(id: string, srcSubstring: string): HTMLScriptElement | null {
  const byId = document.getElementById(id) as HTMLScriptElement | null;
  if (byId) return byId;
  const scripts = document.querySelectorAll('script[src]');
  for (let i = 0; i < scripts.length; i += 1) {
    const el = scripts[i] as HTMLScriptElement;
    if (el.src && el.src.includes(srcSubstring)) {
      return el;
    }
  }
  return null;
}

function loadExternalScript(
  src: string,
  id: string,
  srcSubstring: string,
  globalCheck: () => boolean,
  timeoutMs = STARTUP_TIMEOUT_MS
): Promise<void> {
  if (isLibraryReady(globalCheck)) {
    return Promise.resolve();
  }

  const loadPromise = new Promise<void>((resolve, reject) => {
    const existing = findExistingScript(id, srcSubstring);
    let settled = false;
    let pollTimer: number | null = null;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (err) reject(err);
      else resolve();
    };

    if (existing) {
      if (existing.getAttribute('data-loaded') === 'true' || isLibraryReady(globalCheck)) {
        finish();
        return;
      }
      if (existing.getAttribute('data-error') === 'true') {
        existing.remove();
      } else {
        existing.addEventListener(
          'load',
          () => {
            existing.setAttribute('data-loaded', 'true');
            finish();
          },
          { once: true }
        );
        existing.addEventListener(
          'error',
          () => {
            existing.setAttribute('data-error', 'true');
            finish(new Error(`Failed to load ${src}`));
          },
          { once: true }
        );
        pollTimer = window.setInterval(() => {
          if (isLibraryReady(globalCheck)) {
            existing.setAttribute('data-loaded', 'true');
            finish();
          }
        }, 120);
        return;
      }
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
        finish();
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        script.setAttribute('data-error', 'true');
        finish(new Error(`Could not load AR library: ${src}`));
      },
      { once: true }
    );
    document.head.appendChild(script);
  });

  return withTimeout(
    loadPromise,
    timeoutMs,
    `Timed out while loading AR engine script (${srcSubstring}).`
  );
}

async function precheckMindTargetFile(): Promise<{ ok: boolean; reason?: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(MINDAR_TARGET_FILE, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (res.status === 405) {
      return { ok: true };
    }
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status}` };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      return { ok: false, reason: 'SPA fallback HTML returned instead of .mind binary' };
    }
    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: true };
    }
    return { ok: true };
  } finally {
    window.clearTimeout(timer);
  }
}

function extractPathExtension(url: string): string {
  const clean = url.trim().split('#')[0].split('?')[0].toLowerCase();
  const lastDot = clean.lastIndexOf('.');
  return lastDot >= 0 ? clean.slice(lastDot) : '';
}

function isValidGlbUrl(url: string): boolean {
  const ext = extractPathExtension(url);
  return ext === '.glb' || ext === '.gltf';
}

function isValidVideoUrl(url: string): boolean {
  const ext = extractPathExtension(url);
  return ext === '.mp4' || ext === '.webm';
}

function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) return true;
  const ext = extractPathExtension(trimmed);
  if (ext === '.mp4' || ext === '.webm' || ext === '.glb' || ext === '.gltf') {
    return false;
  }
  return (
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    ext === '.gif' ||
    ext === '.svg' ||
    /^https?:\/\//i.test(trimmed)
  );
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
  group.setAttribute('scale', target.scale || '0.85 0.85 0.85');
  if (target.rotateAnimation !== false) {
    group.setAttribute(
      'animation',
      'property: rotation; to: 0 360 0; loop: true; dur: 9000; easing: linear'
    );
  }

  // Vertical bounce rig (keeps outer spin and inner character parts independent)
  const bounceRig = document.createElement('a-entity');
  bounceRig.setAttribute(
    'animation',
    'property: position; from: 0 -0.03 0; to: 0 0.05 0; dir: alternate; loop: true; dur: 1400; easing: easeInOutSine'
  );
  group.appendChild(bounceRig);

  // Body (rounded red strawberry shape: inverted cone + smooth top dome)
  const lowerBody = document.createElement('a-cone');
  lowerBody.setAttribute('radius-bottom', '0.06');
  lowerBody.setAttribute('radius-top', '0.24');
  lowerBody.setAttribute('height', '0.36');
  lowerBody.setAttribute('position', '0 0.04 0');
  lowerBody.setAttribute('color', '#e11d48');
  lowerBody.setAttribute('roughness', '0.35');
  bounceRig.appendChild(lowerBody);

  const upperBody = document.createElement('a-sphere');
  upperBody.setAttribute('radius', '0.24');
  upperBody.setAttribute('scale', '1 0.65 1');
  upperBody.setAttribute('position', '0 0.21 0');
  upperBody.setAttribute('color', '#e11d48');
  upperBody.setAttribute('roughness', '0.35');
  bounceRig.appendChild(upperBody);

  // Seeds (small yellow dots around the front)
  const seedPositions = [
    '-0.10 0.14 0.19',
    '0.10 0.14 0.19',
    '0 0.03 0.19',
    '-0.09 -0.04 0.15',
    '0.09 -0.04 0.15',
    '-0.16 0.09 0.13',
    '0.16 0.09 0.13',
  ];
  seedPositions.forEach((p) => {
    const seed = document.createElement('a-sphere');
    seed.setAttribute('radius', '0.014');
    seed.setAttribute('position', p);
    seed.setAttribute('color', '#fde047');
    bounceRig.appendChild(seed);
  });

  // Green leafy crown & stem
  const stem = document.createElement('a-cylinder');
  stem.setAttribute('radius', '0.022');
  stem.setAttribute('height', '0.11');
  stem.setAttribute('position', '0 0.40 0');
  stem.setAttribute('color', '#15803d');
  bounceRig.appendChild(stem);

  [0, 72, 144, 216, 288].forEach((angle) => {
    const leaf = document.createElement('a-cone');
    leaf.setAttribute('radius-bottom', '0.06');
    leaf.setAttribute('radius-top', '0.005');
    leaf.setAttribute('height', '0.16');
    const rad = (angle * Math.PI) / 180;
    leaf.setAttribute('position', `${Math.sin(rad) * 0.11} 0.35 ${Math.cos(rad) * 0.11}`);
    leaf.setAttribute('rotation', `${Math.cos(rad) * 70} 0 ${-Math.sin(rad) * 70}`);
    leaf.setAttribute('color', '#22c55e');
    bounceRig.appendChild(leaf);
  });

  // Face: eyes, glossy highlights, blush cheeks, and smile
  [-0.08, 0.08].forEach((x) => {
    const eye = document.createElement('a-sphere');
    eye.setAttribute('radius', '0.032');
    eye.setAttribute('position', `${x} 0.19 0.22`);
    eye.setAttribute('color', '#111827');
    bounceRig.appendChild(eye);

    const shine = document.createElement('a-sphere');
    shine.setAttribute('radius', '0.01');
    shine.setAttribute('position', `${x + 0.01} 0.202 0.246`);
    shine.setAttribute('color', '#ffffff');
    bounceRig.appendChild(shine);

    const cheek = document.createElement('a-sphere');
    cheek.setAttribute('radius', '0.028');
    cheek.setAttribute('scale', '1.2 0.65 0.5');
    cheek.setAttribute('position', `${x * 1.45} 0.13 0.205`);
    cheek.setAttribute('color', '#fda4af');
    bounceRig.appendChild(cheek);
  });

  const smile = document.createElement('a-torus');
  smile.setAttribute('radius', '0.045');
  smile.setAttribute('radius-tubular', '0.008');
  smile.setAttribute('arc', '180');
  smile.setAttribute('rotation', '0 0 180');
  smile.setAttribute('position', '0 0.135 0.225');
  smile.setAttribute('color', '#111827');
  bounceRig.appendChild(smile);

  // Arms: right arm waves back and forth from shoulder pivot; left arm stays steady
  [-1, 1].forEach((side) => {
    const shoulder = document.createElement('a-entity');
    shoulder.setAttribute('position', `${side * 0.21} 0.12 0`);

    if (side === 1) {
      shoulder.setAttribute(
        'animation',
        'property: rotation; from: 0 0 -15; to: 0 0 42; dir: alternate; loop: true; dur: 520; easing: easeInOutSine'
      );
    } else {
      shoulder.setAttribute('rotation', '0 0 -22');
    }

    const arm = document.createElement('a-cylinder');
    arm.setAttribute('radius', '0.024');
    arm.setAttribute('height', '0.16');
    arm.setAttribute('position', `${side * 0.07} 0.04 0`);
    arm.setAttribute('rotation', `0 0 ${side * -65}`);
    arm.setAttribute('color', '#fb7185');
    shoulder.appendChild(arm);

    const hand = document.createElement('a-sphere');
    hand.setAttribute('radius', '0.032');
    hand.setAttribute('position', `${side * 0.14} 0.08 0`);
    hand.setAttribute('color', '#ffffff');
    shoulder.appendChild(hand);

    bounceRig.appendChild(shoulder);
  });

  // Legs & tiny shoes with subtle alternating forward/back kicks pivoted at the hip
  [
    { x: -0.08, fromX: -18, toX: 18 },
    { x: 0.08, fromX: 18, toX: -18 },
  ].forEach(({ x, fromX, toX }) => {
    const hip = document.createElement('a-entity');
    hip.setAttribute('position', `${x} -0.14 0`);
    hip.setAttribute(
      'animation',
      `property: rotation; from: ${fromX} 0 0; to: ${toX} 0 0; dir: alternate; loop: true; dur: 520; easing: easeInOutSine`
    );

    const leg = document.createElement('a-cylinder');
    leg.setAttribute('radius', '0.028');
    leg.setAttribute('height', '0.14');
    leg.setAttribute('position', '0 -0.07 0');
    leg.setAttribute('color', '#fb7185');
    hip.appendChild(leg);

    const shoe = document.createElement('a-sphere');
    shoe.setAttribute('radius', '0.042');
    shoe.setAttribute('scale', '1 0.65 1.35');
    shoe.setAttribute('position', '0 -0.14 0.025');
    shoe.setAttribute('color', '#1e293b');
    hip.appendChild(shoe);

    bounceRig.appendChild(hip);
  });

  return group;
}

export const ArScannerPage: React.FC<ArScannerPageProps> = ({
  language = 'en',
  userId,
  isAdmin = false,
  onClose,
  onOpenPassport,
  onOpenSignIn,
}) => {
  const isBm = language === 'bm' || language === 'ms';
  const { recordCheckInOrArScan } = useCamGoSync();
  const recordCheckInOrArScanRef = useRef(recordCheckInOrArScan);
  useEffect(() => {
    recordCheckInOrArScanRef.current = recordCheckInOrArScan;
  }, [recordCheckInOrArScan]);

  const sceneHostRef = useRef<HTMLDivElement | null>(null);
  const inFlightClaimsRef = useRef<Set<string>>(new Set());
  const sessionClaimedRef = useRef<Set<string>>(new Set());

  const [targets, setTargets] = useState<ArStampTarget[]>(
    () => readCachedArStampTargets() || AR_STAMP_TARGETS
  );
  const [adminTestMode, setAdminTestMode] = useState<boolean>(false);
  const [saveTestStampEnabled, setSaveTestStampEnabled] = useState<boolean>(false);
  const [directoryStampToast, setDirectoryStampToast] = useState<{
    stamp: DirectoryStamp;
    alreadyOwned: boolean;
    isTestPreview: boolean;
  } | null>(null);
  const [alreadyCertifiedPill, setAlreadyCertifiedPill] = useState<string | null>(null);
  const [startupStage, setStartupStage] = useState<StartupStage>('checking-mind');
  const [cameraState, setCameraState] = useState<CameraState>('initializing');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [matched, setMatched] = useState<MatchedResult | null>(null);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const targetsRef = useRef<ArStampTarget[]>(targets);
  const adminTestModeRef = useRef<boolean>(adminTestMode);
  const saveTestStampEnabledRef = useRef<boolean>(saveTestStampEnabled);
  const isBmRef = useRef<boolean>(isBm);
  const qrStampHandledRef = useRef<boolean>(false);

  useEffect(() => {
    targetsRef.current = targets;
  }, [targets]);

  useEffect(() => {
    adminTestModeRef.current = adminTestMode;
  }, [adminTestMode]);

  useEffect(() => {
    saveTestStampEnabledRef.current = saveTestStampEnabled;
  }, [saveTestStampEnabled]);

  useEffect(() => {
    isBmRef.current = isBm;
  }, [isBm]);

  useEffect(() => {
    let mounted = true;
    loadArStampTargets()
      .then((liveTargets) => {
        if (mounted && liveTargets.length > 0) {
          setTargets(liveTargets);
          targetsRef.current = liveTargets;
        }
      })
      .catch(() => {
        // Keep cached/default targets silently
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Deep-link support for partner fallback QR codes: ?stamp=<directoryId>
  useEffect(() => {
    if (qrStampHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const stampParam = params.get('stamp')?.trim();
    if (!stampParam) return;
    qrStampHandledRef.current = true;

    const catalog = buildVerifiedDirectoryCatalog({ arTargets: targetsRef.current });
    const entry = catalog.find(
      (item) =>
        item.directoryId === stampParam ||
        item.directoryId.toLowerCase() === stampParam.toLowerCase()
    );

    const directoryId = entry?.directoryId || stampParam;
    const title = entry?.title || stampParam.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const category = entry?.category || 'attraction';
    const area = entry?.area || 'Cameron Highlands';

    awardDirectoryStamp({
      directoryId,
      title,
      category,
      area,
      verifiedBy: 'vendor_qr',
      arTargetIndex: entry?.arTargetIndex,
      uid: userId || null,
    })
      .then((res) => {
        setDirectoryStampToast({
          stamp: res.stamp,
          alreadyOwned: res.alreadyOwned,
          isTestPreview: false,
        });
        if (res.alreadyOwned) {
          setAlreadyCertifiedPill(title);
          window.setTimeout(() => setAlreadyCertifiedPill(null), 3500);
        } else {
          window.dispatchEvent(new CustomEvent('camgo-passport-updated'));
        }
      })
      .catch((err) => {
        console.warn('[ArScannerPage] QR stamp auto-award failed:', err);
      });
  }, [userId]);

  const handleTargetDetected = useCallback(
    async (detectedIndex: number, fallbackTarget: ArStampTarget) => {
      const liveMatch = targetsRef.current.find((t) => t.targetIndex === detectedIndex);
      const testMatch = ADMIN_TEST_AR_TARGETS.find((t) => t.targetIndex === detectedIndex);

      const activeTarget = adminTestModeRef.current
        ? (liveMatch?.isTestMode ? liveMatch : testMatch || { ...fallbackTarget, isTestMode: true, starsReward: 0 })
        : (liveMatch || fallbackTarget);

      const directoryId = activeTarget.directoryId || activeTarget.stampId;
      const directoryCategory = activeTarget.category || 'attraction';
      const directoryArea = activeTarget.area || 'Cameron Highlands';

      // Admin Test Mode: preview stamp drop without touching Firestore unless explicitly enabled
      if (activeTarget.isTestMode === true || adminTestModeRef.current) {
        if (saveTestStampEnabledRef.current) {
          try {
            const saved = await awardDirectoryStamp({
              directoryId,
              title: activeTarget.placeName,
              category: directoryCategory,
              area: directoryArea,
              verifiedBy: 'ar_marker_scan',
              arTargetIndex: activeTarget.targetIndex,
              uid: userId || null,
              skipCloudSync: false,
            });
            setDirectoryStampToast({
              stamp: saved.stamp,
              alreadyOwned: saved.alreadyOwned,
              isTestPreview: false,
            });
            window.dispatchEvent(new CustomEvent('camgo-passport-updated'));
          } catch {
            // Fall through to test preview overlay
          }
        } else {
          setDirectoryStampToast({
            stamp: {
              id: `preview-${directoryId}`,
              directoryId,
              title: activeTarget.placeName,
              category: directoryCategory,
              area: directoryArea,
              stampedAt: Date.now(),
              verifiedBy: 'ar_marker_scan',
              arTargetIndex: activeTarget.targetIndex,
              serialCode: generateStampSerialCode(directoryId, 'ar_marker_scan'),
            },
            alreadyOwned: false,
            isTestPreview: true,
          });
        }
        setMatched({ target: activeTarget, claimState: 'test_mode' });
        return;
      }

      if (
        inFlightClaimsRef.current.has(activeTarget.stampId) ||
        sessionClaimedRef.current.has(activeTarget.stampId)
      ) {
        // Non-spamming subtle confirmation pill if already scanned this session
        setAlreadyCertifiedPill(activeTarget.placeName);
        window.setTimeout(() => setAlreadyCertifiedPill(null), 3000);
        return;
      }

      inFlightClaimsRef.current.add(activeTarget.stampId);
      setMatched({ target: activeTarget, claimState: userId ? 'claiming' : 'guest' });

      // Immediately award offline-first DirectoryStamp (IndexedDB + Firestore sync on reconnect)
      try {
        const dirResult = await awardDirectoryStamp({
          directoryId,
          title: activeTarget.placeName,
          category: directoryCategory,
          area: directoryArea,
          verifiedBy: 'ar_marker_scan',
          arTargetIndex: activeTarget.targetIndex,
          uid: userId || null,
        });
        setDirectoryStampToast({
          stamp: dirResult.stamp,
          alreadyOwned: dirResult.alreadyOwned,
          isTestPreview: false,
        });
        if (dirResult.alreadyOwned) {
          setAlreadyCertifiedPill(activeTarget.placeName);
          window.setTimeout(() => setAlreadyCertifiedPill(null), 3500);
        } else {
          window.dispatchEvent(new CustomEvent('camgo-passport-updated'));
        }
      } catch (dirErr) {
        console.warn('[ArScannerPage] DirectoryStamp save warning:', dirErr);
      }

      if (!userId) {
        sessionClaimedRef.current.add(activeTarget.stampId);
        inFlightClaimsRef.current.delete(activeTarget.stampId);
        return;
      }

      try {
        const result = await claimArStamp(
          userId,
          activeTarget.stampId,
          activeTarget.starsReward,
          activeTarget.placeName
        );
        sessionClaimedRef.current.add(activeTarget.stampId);
        recordCheckInOrArScanRef.current(
          activeTarget.stampId,
          'ar_scan',
          activeTarget.placeName
        );
        setMatched({
          target: activeTarget,
          claimState: result.alreadyCollected ? 'already' : 'claimed',
          claimResult: result,
        });
        window.dispatchEvent(new CustomEvent('camgo-passport-updated'));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save stamp right now.';
        setMatched({ target: activeTarget, claimState: 'error', errorMessage: msg });
      } finally {
        inFlightClaimsRef.current.delete(activeTarget.stampId);
      }
    },
    [userId]
  );

  const handleTargetDetectedRef = useRef(handleTargetDetected);
  useEffect(() => {
    handleTargetDetectedRef.current = handleTargetDetected;
  }, [handleTargetDetected]);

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

  useEffect(() => {
    let cancelled = false;
    let disposed = false;
    let arReadySettled = false;
    const timers: number[] = [];
    const intervals: number[] = [];
    let videoObserver: MutationObserver | null = null;
    let activeScene: MindArSceneElement | null = null;
    let onSceneLoaded: (() => void) | null = null;
    let onSceneArReady: (() => void) | null = null;
    let onSceneArError: ((evt: Event) => void) | null = null;
    let onWindowResizeCapture: ((evt: Event) => void) | null = null;

    const host = sceneHostRef.current;
    if (!host) return;

    const cleanupScene = () => {
      disposed = true;

      if (videoObserver) {
        videoObserver.disconnect();
        videoObserver = null;
      }

      if (onWindowResizeCapture) {
        window.removeEventListener('resize', onWindowResizeCapture, true);
        onWindowResizeCapture = null;
      }

      timers.forEach((id) => window.clearTimeout(id));
      timers.length = 0;
      intervals.forEach((id) => window.clearInterval(id));
      intervals.length = 0;

      const targetScene =
        activeScene || (host.querySelector('a-scene') as MindArSceneElement | null);

      if (targetScene) {
        if (onSceneLoaded) targetScene.removeEventListener('loaded', onSceneLoaded);
        if (onSceneArReady) targetScene.removeEventListener('arReady', onSceneArReady);
        if (onSceneArError) targetScene.removeEventListener('arError', onSceneArError);

        const mindSystem = targetScene.systems?.['mindar-image-system'];
        if (mindSystem && typeof mindSystem.stop === 'function') {
          try {
            if (mindSystem.controller || targetScene.hasLoaded) {
              mindSystem.stop();
            }
          } catch {
            // Ignore MindAR teardown errors during unmount/retry
          }
        }

        try {
          if (typeof targetScene.pause === 'function') {
            targetScene.pause();
          }
        } catch {
          // Ignore A-Frame pause errors
        }
      }

      onSceneLoaded = null;
      onSceneArReady = null;
      onSceneArError = null;
      activeScene = null;

      stopAllMediaTracks(host);
      host.innerHTML = '';
      document.querySelectorAll('.mindar-ui-overlay').forEach((el) => el.remove());
    };

    const failStartup = (message: string) => {
      if (cancelled) return;
      arReadySettled = true;
      cleanupScene();
      setStartupStage('ar-error');
      setCameraState('error');
      setCameraError(message);
    };

    const bootScanner = async () => {
      disposed = false;
      setStartupStage('checking-mind');
      setCameraState('initializing');
      setCameraError(null);
      setMatched(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        failStartup(
          'NotSupportedError: navigator.mediaDevices.getUserMedia is unavailable. Open CamGo over HTTPS in a modern browser.'
        );
        return;
      }

      const targetCheck = await precheckMindTargetFile();
      if (cancelled) return;
      if (!targetCheck.ok) {
        failStartup(
          `MindTargetMissingError: ${MINDAR_TARGET_FILE} could not be loaded (${targetCheck.reason || '404'}). Upload compiled targets to public/ar/camgo-targets.mind.`
        );
        return;
      }

      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        probeStream.getTracks().forEach((track) => track.stop());
        await new Promise<void>((resolve) => window.setTimeout(resolve, 300));
      } catch (permErr) {
        if (!cancelled) {
          failStartup(formatErrorDetail(permErr));
        }
        return;
      }

      if (cancelled) return;
      setStartupStage('camera-ok');

      try {
        const win = window as WindowWithAr;
        await loadExternalScript(
          AFRAME_CDN_URL,
          'camgo-aframe-cdn',
          'aframe',
          () => Boolean(win.AFRAME),
          STARTUP_TIMEOUT_MS
        );
        if (cancelled) return;
        await loadExternalScript(
          MINDAR_CDN_URL,
          'camgo-mindar-cdn',
          'mindar-image-aframe',
          () => hasMindArRegistered(win),
          STARTUP_TIMEOUT_MS
        );
      } catch (libErr) {
        if (!cancelled) {
          failStartup(formatErrorDetail(libErr));
        }
        return;
      }

      if (cancelled || !sceneHostRef.current) return;
      setStartupStage('mounting-scene');

      host.innerHTML = '';

      const sceneTargetsMap = new Map<number, ArStampTarget>();
      targetsRef.current.forEach((t) => sceneTargetsMap.set(t.targetIndex, t));
      ADMIN_TEST_AR_TARGETS.forEach((testTarget) => {
        if (!sceneTargetsMap.has(testTarget.targetIndex)) {
          sceneTargetsMap.set(testTarget.targetIndex, testTarget);
        }
      });
      const sceneTargets = Array.from(sceneTargetsMap.values()).sort(
        (a, b) => a.targetIndex - b.targetIndex
      );

      const scene = document.createElement('a-scene') as MindArSceneElement;
      activeScene = scene;

      scene.setAttribute(
        'mindar-image',
        `imageTargetSrc: ${MINDAR_TARGET_FILE}; autoStart: true; uiLoading: no; uiError: no; uiScanning: no;`
      );
      scene.setAttribute('renderer', 'antialias: true; alpha: true; colorManagement: true;');
      scene.setAttribute('background', 'transparent: true');
      scene.setAttribute('vr-mode-ui', 'enabled: false');
      scene.setAttribute('device-orientation-permission-ui', 'enabled: false');
      scene.style.width = '100%';
      scene.style.height = '100%';
      scene.style.position = 'fixed';
      scene.style.inset = '0';
      scene.style.zIndex = '1';
      scene.style.background = 'transparent';
      scene.style.backgroundColor = 'transparent';

      const assets = document.createElement('a-assets');
      assets.setAttribute('timeout', '8000');

      const videoElements = new Map<number, HTMLVideoElement>();
      sceneTargets.forEach((target) => {
        if (target.assetType === 'video' && isValidVideoUrl(target.assetUrl)) {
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

      const ambientLight = document.createElement('a-light');
      ambientLight.setAttribute('type', 'ambient');
      ambientLight.setAttribute('intensity', '1.15');
      scene.appendChild(ambientLight);

      const dirLight = document.createElement('a-light');
      dirLight.setAttribute('type', 'directional');
      dirLight.setAttribute('intensity', '0.85');
      dirLight.setAttribute('position', '1 2 2');
      scene.appendChild(dirLight);

      sceneTargets.forEach((target) => {
        const entity = document.createElement('a-entity');
        entity.setAttribute('mindar-image-target', `targetIndex: ${target.targetIndex}`);

        const pos = target.position || '0 0 0.1';
        const defaultScale = target.assetType === 'glb' ? '0.5 0.5 0.5' : '1 1 1';
        const scale = target.scale || defaultScale;
        const cleanUrl = target.assetUrl.trim();

        if (target.assetType === 'glb' && isValidGlbUrl(cleanUrl)) {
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
        } else if (target.assetType === 'image' && isValidImageUrl(cleanUrl)) {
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
          img.addEventListener('materialtextureerror', () => {
            if (img.parentNode === entity) {
              entity.removeChild(img);
              entity.appendChild(buildStarterBadgeEntity(target));
            }
          });
          entity.appendChild(img);
        } else if (target.assetType === 'video' && isValidVideoUrl(cleanUrl)) {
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
        } else {
          entity.appendChild(buildStarterBadgeEntity(target));
        }

        entity.addEventListener('targetFound', () => {
          if (cancelled || disposed) return;
          setCameraState('found');
          const vid = videoElements.get(target.targetIndex);
          if (vid) {
            vid.play().catch(() => {});
          }
          void handleTargetDetectedRef.current(target.targetIndex, target);
        });

        entity.addEventListener('targetLost', () => {
          if (cancelled || disposed) return;
          const vid = videoElements.get(target.targetIndex);
          if (vid) {
            vid.pause();
          }
          setCameraState('scanning');
        });

        scene.appendChild(entity);
      });

      let arReadyWatchdog: number | null = null;
      let videoWatchInterval: number | null = null;

      const markScannerReady = () => {
        if (cancelled || disposed || arReadySettled) return;
        arReadySettled = true;
        if (arReadyWatchdog !== null) {
          window.clearTimeout(arReadyWatchdog);
          arReadyWatchdog = null;
        }
        if (videoWatchInterval !== null) {
          window.clearInterval(videoWatchInterval);
          videoWatchInterval = null;
        }
        setStartupStage('ar-ready');
        setCameraState('ready');
        timers.push(
          window.setTimeout(() => {
            if (!cancelled && !disposed) {
              setCameraState((prev) => (prev === 'ready' ? 'scanning' : prev));
            }
          }, 400)
        );
      };

      function enforceTransparentCameraFeed() {
        if (cancelled || disposed) return;

        const allVideos = new Set<HTMLVideoElement>();
        host?.querySelectorAll('video').forEach((v) => allVideos.add(v));
        document.querySelectorAll('video').forEach((v) => {
          if (!v.id.startsWith('ar-vid-')) {
            allVideos.add(v);
          }
        });

        let foundActiveCameraFrame = false;

        allVideos.forEach((v) => {
          v.setAttribute('playsinline', '');
          v.setAttribute('webkit-playsinline', '');
          v.muted = true;
          v.setAttribute('muted', '');
          if (!v.id.startsWith('ar-vid-')) {
            v.classList.add('object-cover');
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
            if (v.paused && v.srcObject) {
              v.play().catch(() => {});
            }
            if (v.readyState >= 2 && v.videoWidth > 0) {
              foundActiveCameraFrame = true;
            }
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

        const renderer = scene.renderer;
        if (renderer && typeof renderer.setClearColor === 'function') {
          renderer.setClearColor(0x000000, 0);
        }

        if (foundActiveCameraFrame) {
          markScannerReady();
        }
      }

      onWindowResizeCapture = () => {
        if (cancelled || disposed || !arReadySettled) return;
        const sys = activeScene?.systems?.['mindar-image-system'];
        if (!sys || !sys.controller) {
          timers.push(
            window.setTimeout(() => {
              if (!cancelled && !disposed) {
                enforceTransparentCameraFeed();
              }
            }, 100)
          );
        }
      };
      window.addEventListener('resize', onWindowResizeCapture, true);

      onSceneLoaded = () => {
        if (!cancelled && !disposed) enforceTransparentCameraFeed();
      };
      onSceneArReady = () => {
        if (!cancelled && !disposed) {
          enforceTransparentCameraFeed();
          markScannerReady();
        }
      };
      onSceneArError = (evt: Event) => {
        if (cancelled || disposed) return;
        const customEvt = evt as CustomEvent<{ error?: string }>;
        const detailErr = customEvt?.detail?.error || 'Target file or camera stream failed.';
        failStartup(`MindARError: ${detailErr}`);
      };

      scene.addEventListener('loaded', onSceneLoaded);
      scene.addEventListener('arReady', onSceneArReady);
      scene.addEventListener('arError', onSceneArError);

      arReadyWatchdog = window.setTimeout(() => {
        if (!cancelled && !disposed && !arReadySettled) {
          failStartup(
            isBmRef.current
              ? `TimeoutError: Enjin AR belum menghantar bingkai kamera selepas 30s (peringkat: mounting-scene). Pastikan ${MINDAR_TARGET_FILE} sah dan kebenaran kamera dibenarkan.`
              : `TimeoutError: AR engine did not deliver camera frames after 30s (stage: mounting-scene). Verify ${MINDAR_TARGET_FILE} is valid and camera permission is allowed.`
          );
        }
      }, STARTUP_TIMEOUT_MS);
      timers.push(arReadyWatchdog);

      videoObserver = new MutationObserver(() => {
        if (!cancelled && !disposed) {
          enforceTransparentCameraFeed();
        }
      });
      videoObserver.observe(host, { childList: true, subtree: true });
      videoObserver.observe(document.body, { childList: true });

      host.appendChild(scene);
      enforceTransparentCameraFeed();

      videoWatchInterval = window.setInterval(() => {
        if (!cancelled && !disposed) {
          enforceTransparentCameraFeed();
        }
      }, 250);
      intervals.push(videoWatchInterval);

      [250, 700, 1400].forEach((delayMs) => {
        timers.push(window.setTimeout(enforceTransparentCameraFeed, delayMs));
      });
    };

    void bootScanner();

    return () => {
      cancelled = true;
      cleanupScene();
    };
  }, [retryNonce]);

  const handleRetryCamera = () => {
    setRetryNonce((prev) => prev + 1);
  };

  const handleScanAnother = () => {
    setMatched(null);
    setCameraState((prev) => (prev === 'error' ? 'error' : 'scanning'));
  };

  const handleToggleAdminTestMode = () => {
    setAdminTestMode((prev) => !prev);
    setMatched(null);
  };

  const startupStatusLabel =
    startupStage === 'checking-mind'
      ? isBm
        ? 'Menyemak fail penanda & kamera...'
        : 'Checking marker file & camera...'
      : startupStage === 'camera-ok'
        ? isBm
          ? 'Kamera OK · Memuatkan enjin AR...'
          : 'Camera OK · Loading AR engine...'
        : startupStage === 'mounting-scene'
          ? isBm
            ? 'Memasang paparan WebAR...'
            : 'Mounting WebAR scene...'
          : startupStage === 'ar-error'
            ? isBm
              ? 'Ralat WebAR'
              : 'AR Error'
            : isBm
              ? 'Sedia'
              : 'Ready';

  const matchedPlaceLabel = matched
    ? isBm
      ? matched.target.placeNameMs || matched.target.placeName
      : matched.target.placeName
    : '';

  const isTestMatch = matched?.claimState === 'test_mode' || Boolean(matched?.target.isTestMode);
  const displayedTargets = adminTestMode ? ADMIN_TEST_AR_TARGETS : targets;

  return (
    <div className="fixed inset-0 z-[150] bg-transparent text-white overflow-hidden select-none">
      <div
        ref={sceneHostRef}
        className="fixed inset-0 w-full h-full overflow-hidden bg-transparent z-[1]"
      />

      <header className="relative z-30 flex items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-zinc-950/90 via-zinc-950/55 to-transparent">
        <button
          type="button"
          onClick={onClose}
          className="h-10 w-10 rounded-full bg-zinc-950/75 hover:bg-zinc-900 border border-white/15 backdrop-blur-md flex items-center justify-center text-stone-100 cursor-pointer transition-colors shrink-0"
          aria-label={isBm ? 'Tutup' : 'Close'}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-950/75 border border-white/15 backdrop-blur-md min-w-0">
          {adminTestMode ? (
            <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" />
          ) : (
            <ScanLine className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="text-xs sm:text-sm font-bold tracking-tight truncate">
            {adminTestMode
              ? isBm
                ? 'AR · Mod Ujian'
                : 'AR · Test Mode'
              : isBm
                ? 'Pengimbas AR'
                : 'AR Scanner'}
          </span>
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              cameraState === 'found'
                ? 'bg-amber-400 shadow-[0_0_10px_#fbbf24]'
                : cameraState === 'scanning' || cameraState === 'ready'
                  ? adminTestMode
                    ? 'bg-amber-400 animate-pulse shadow-[0_0_10px_#fbbf24]'
                    : 'bg-emerald-400 animate-pulse shadow-[0_0_10px_#34d399]'
                  : cameraState === 'error'
                    ? 'bg-rose-500'
                    : 'bg-sky-400 animate-pulse'
            }`}
            title={cameraState}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={handleToggleAdminTestMode}
              className={`h-10 px-2.5 rounded-full border backdrop-blur-md flex items-center gap-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                adminTestMode
                  ? 'bg-amber-500 text-zinc-950 border-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.45)]'
                  : 'bg-zinc-950/75 hover:bg-zinc-900 text-amber-300 border-amber-500/35'
              }`}
              title={
                isBm
                  ? 'Mod Ujian Admin (Tiada simpanan Pasport)'
                  : 'Admin Test Mode (No Passport saves)'
              }
            >
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {isBm ? 'Mod Ujian' : 'Test Mode'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowHelp((prev) => !prev)}
            className="h-10 w-10 rounded-full bg-zinc-950/75 hover:bg-zinc-900 border border-white/15 backdrop-blur-md flex items-center justify-center text-stone-200 cursor-pointer transition-colors shrink-0"
            aria-label={isBm ? 'Bantuan AR' : 'AR Help'}
          >
            <HelpCircle className="w-5 h-5" />
          </button>
        </div>
      </header>

      {adminTestMode && !matched && (
        <div className="relative z-30 mx-3 px-3.5 py-2 rounded-xl bg-amber-950/90 border border-amber-400/50 backdrop-blur-md text-[11px] font-semibold text-amber-100 flex flex-wrap items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <FlaskConical className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              {isBm
                ? 'Mod Ujian Admin Aktif — Pratonton cop tanpa tulis ke Firestore kecuali diaktifkan.'
                : 'Admin Test Mode Active — Previews stamp drop without writing to Firestore unless toggled.'}
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-black/30 px-2.5 py-1 text-[10px] font-bold text-amber-200 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={saveTestStampEnabled}
              onChange={(e) => setSaveTestStampEnabled(e.target.checked)}
              className="accent-amber-400 h-3.5 w-3.5 rounded"
            />
            <span>{isBm ? 'Simpan Cop Ujian' : 'Save Test Stamp'}</span>
          </label>
        </div>
      )}

      {alreadyCertifiedPill && !directoryStampToast && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-[1235] flex justify-center px-4">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-[#063b2d]/95 px-3.5 py-1.5 text-xs font-bold text-emerald-100 shadow-lg backdrop-blur-md">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span className="truncate max-w-[260px]">
              {isBm
                ? `Sudah Disahkan dalam Pasport · ${alreadyCertifiedPill}`
                : `Already Certified in Passport · ${alreadyCertifiedPill}`}
            </span>
          </div>
        </div>
      )}

      {showHelp && (
        <div className="relative z-40 mx-3 mt-1.5 p-4 rounded-2xl bg-[#07120e]/95 border border-emerald-500/30 backdrop-blur-xl shadow-2xl space-y-2.5 text-xs text-stone-200">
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
              ? 'Muat turun kad penanda dari Panel Admin → AR Targets, kompilasikan dalam urutan indeks (#0, #1, #2) menggunakan MindAR Compiler, dan letakkan di public/ar/camgo-targets.mind.'
              : 'Download marker cards from Admin Panel → AR Targets, compile them in exact index order (#0, #1, #2) using the MindAR Compiler, and save the file at public/ar/camgo-targets.mind.'}
          </p>
          <div className="pt-1 border-t border-white/10 text-[11px] text-emerald-200/90 space-y-1">
            <p className="font-semibold">
              {adminTestMode
                ? isBm
                  ? `Penanda Ujian Admin (${displayedTargets.length}):`
                  : `Admin Test Markers (${displayedTargets.length}):`
                : isBm
                  ? `Sasaran aktif (${displayedTargets.length}):`
                  : `Active targets (${displayedTargets.length}):`}
            </p>
            <ul className="space-y-0.5 text-stone-300 font-mono text-[10px]">
              {displayedTargets.map((t) => (
                <li key={`${t.targetIndex}-${t.stampId}`} className="truncate">
                  #{t.targetIndex} · {t.stampId} ({t.isTestMode ? 'TEST — 0★' : `${t.assetType} → +${t.starsReward}★`})
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {(cameraState === 'initializing' || cameraState === 'ready') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
          <div className="p-6 rounded-3xl bg-[#07120e]/88 border border-emerald-500/30 backdrop-blur-xl shadow-2xl flex flex-col items-center gap-3 max-w-xs w-full">
            {cameraState === 'ready' ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-400" />
            ) : (
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            )}
            <p className="text-sm font-bold text-white">{startupStatusLabel}</p>
            <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/15 font-mono text-[10px] tracking-wide text-emerald-300">
              {startupStage}
            </span>
            <div className="flex items-center gap-1.5 w-full max-w-[180px]">
              <span
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  startupStage === 'checking-mind' ||
                  startupStage === 'camera-ok' ||
                  startupStage === 'mounting-scene' ||
                  startupStage === 'ar-ready'
                    ? 'bg-emerald-400'
                    : 'bg-white/15'
                }`}
              />
              <span
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  startupStage === 'camera-ok' ||
                  startupStage === 'mounting-scene' ||
                  startupStage === 'ar-ready'
                    ? 'bg-emerald-400'
                    : 'bg-white/15'
                }`}
              />
              <span
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  startupStage === 'mounting-scene' || startupStage === 'ar-ready'
                    ? 'bg-emerald-400'
                    : 'bg-white/15'
                }`}
              />
              <span
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  startupStage === 'ar-ready' ? 'bg-emerald-400' : 'bg-white/15'
                }`}
              />
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              {startupStage === 'checking-mind'
                ? isBm
                  ? 'Mengesahkan /ar/camgo-targets.mind dan kebenaran kamera.'
                  : 'Verifying /ar/camgo-targets.mind and camera permission.'
                : startupStage === 'camera-ok'
                  ? isBm
                    ? 'Akses kamera berjaya. Memuatkan pustaka MindAR.'
                    : 'Camera access verified. Loading MindAR engine.'
                  : startupStage === 'mounting-scene'
                    ? isBm
                      ? 'Menyambungkan suapan kamera langsung ke enjin AR...'
                      : 'Connecting live camera feed to AR tracker...'
                    : isBm
                      ? 'Kamera sedia untuk mengimbas.'
                      : 'Camera is ready to scan.'}
            </p>
          </div>
        </div>
      )}

      {cameraState === 'error' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center px-5 bg-zinc-950/92">
          <div className="w-full max-w-sm rounded-3xl bg-[#0a1914] border border-rose-500/35 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <Camera className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 font-mono text-[10px] text-rose-300">
                {startupStage}
              </span>
              <h2 className="text-base font-extrabold text-white">
                {isBm ? 'Kamera AR Tidak Tersedia' : 'AR Camera Unavailable'}
              </h2>
              <p className="text-xs text-stone-300 leading-relaxed font-mono break-words bg-zinc-950/70 border border-white/10 rounded-xl p-2.5 text-left">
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

      {cameraState === 'scanning' && !matched && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center px-6">
          <div className="relative w-60 h-60 sm:w-64 sm:h-64">
            <span
              className={`absolute top-0 left-0 w-9 h-9 border-t-4 border-l-4 rounded-tl-2xl ${
                adminTestMode
                  ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                  : 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
              }`}
            />
            <span
              className={`absolute top-0 right-0 w-9 h-9 border-t-4 border-r-4 rounded-tr-2xl ${
                adminTestMode
                  ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                  : 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
              }`}
            />
            <span
              className={`absolute bottom-0 left-0 w-9 h-9 border-b-4 border-l-4 rounded-bl-2xl ${
                adminTestMode
                  ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                  : 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
              }`}
            />
            <span
              className={`absolute bottom-0 right-0 w-9 h-9 border-b-4 border-r-4 rounded-br-2xl ${
                adminTestMode
                  ? 'border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                  : 'border-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]'
              }`}
            />
            <div
              className={`absolute inset-x-3 top-1/2 h-0.5 bg-gradient-to-r from-transparent to-transparent animate-pulse ${
                adminTestMode ? 'via-amber-400/90' : 'via-emerald-400/90'
              }`}
            />
          </div>
          <p
            className={`mt-5 px-4 py-2 rounded-full bg-zinc-950/75 border backdrop-blur-md text-xs font-medium text-center ${
              adminTestMode
                ? 'border-amber-500/40 text-amber-100'
                : 'border-emerald-500/30 text-emerald-100'
            }`}
          >
            {adminTestMode
              ? isBm
                ? 'Halakan kamera ke Kad Penanda Ujian (#0, #1, #2)'
                : 'Point your camera at a Test Marker Card (#0, #1, #2)'
              : isBm
                ? 'Halakan kamera ke penanda QR / poster CamGo'
                : 'Point your camera at a CamGo AR marker poster'}
          </p>
        </div>
      )}

      {matched && (
        <div className="pointer-events-none absolute top-20 inset-x-3 z-30 flex justify-center">
          {isTestMatch ? (
            <div className="max-w-sm w-full px-4 py-3 rounded-2xl bg-[#1c1404]/95 border border-amber-400/60 shadow-[0_12px_40px_rgba(245,158,11,0.3)] backdrop-blur-xl flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/25 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                <FlaskConical className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-extrabold text-amber-100 leading-snug">
                  {isBm
                    ? `Mod Ujian — Penanda Dikesan (${matchedPlaceLabel}). Tiada bintang Pasport & Pangkat disimpan.`
                    : `Test Mode — Marker Detected (${matchedPlaceLabel}). No Passport & Ranks stars saved.`}
                </p>
                <p className="text-[11px] text-amber-300/90 mt-0.5 font-mono">
                  #{matched.target.targetIndex} · {matched.target.stampId}
                </p>
              </div>
            </div>
          ) : (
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
          )}
        </div>
      )}

      {matched && (
        <div className="absolute inset-x-0 bottom-0 z-30 p-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-md mx-auto rounded-3xl bg-[#07120e]/95 border border-white/15 backdrop-blur-xl shadow-2xl p-4 space-y-3.5">
            <div className="flex items-start gap-3">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isTestMatch
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                }`}
              >
                {isTestMatch ? (
                  <FlaskConical className="w-6 h-6" />
                ) : matched.claimState === 'claimed' || matched.claimState === 'already' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : matched.claimState === 'guest' ? (
                  <UserCheck className="w-6 h-6 text-amber-300" />
                ) : (
                  <Star className="w-6 h-6 text-amber-300 fill-amber-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[11px] font-semibold uppercase tracking-wider ${
                    isTestMatch ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {isTestMatch
                    ? isBm
                      ? 'Mod Ujian — Tiada Simpanan'
                      : 'Test Mode — No Save'
                    : isBm
                      ? 'Cop AR Dikesan'
                      : 'AR Stamp Discovered'}
                </p>
                <h3 className="text-base font-extrabold text-white leading-snug break-words">
                  {matchedPlaceLabel}
                </h3>
                {isTestMatch ? (
                  <p className="text-xs text-amber-200/85 mt-0.5">
                    {isBm
                      ? 'Penjejakan 3D berjaya. Tiada perubahan pada Pasport atau Direktori.'
                      : '3D tracking verified. Zero changes written to Passport or Directory.'}
                  </p>
                ) : (
                  matched.claimResult && (
                    <p className="text-xs text-amber-300 mt-0.5 font-medium">
                      {isBm ? 'Jumlah Bintang' : 'Total Stars'}: {matched.claimResult.newStarsTotal} ★ ·{' '}
                      {matched.claimResult.newRank}
                    </p>
                  )
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {isTestMatch ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>{isBm ? 'Selesai Ujian' : 'Exit Test'}</span>
                </button>
              ) : matched.claimState === 'guest' ? (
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

      <StampDropAnimation
        stamp={directoryStampToast?.stamp ?? null}
        alreadyOwned={directoryStampToast?.alreadyOwned}
        isTestPreview={directoryStampToast?.isTestPreview}
        isBm={isBm}
        onViewPassport={() => {
          setDirectoryStampToast(null);
          onOpenPassport();
        }}
        onDismiss={() => setDirectoryStampToast(null)}
      />
    </div>
  );
};