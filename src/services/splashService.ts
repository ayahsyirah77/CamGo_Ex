import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { compressBackgroundImageFile } from '../utils/imageCompression';
import { audioService } from './audioService';
import splashHillsImg from '../assets/splash-hills.jpg';
import splashAmbienceAudio from '../assets/splash-highland-ambience.mp3';

export const DEFAULT_SPLASH_BG_URL = splashHillsImg;
export const DEFAULT_SPLASH_AUDIO_URL = splashAmbienceAudio;
export const SPLASH_CONFIG_STORAGE_KEY = 'camgo_splash_config_v1';
export const SPLASH_USER_AUDIO_PREF_KEY = 'camgo_ambient_audio_pref_v1';
export const SPLASH_CONFIG_EVENT = 'camgo-splash-config-updated';
export const MAX_SPLASH_IMAGE_BYTES = 400 * 1024; // ~400 KB target limit
export const MAX_SPLASH_DOC_BYTES = 850 * 1024; // Safe headroom under Firestore 1 MiB limit

export interface SplashConfig {
  bgImageUrl: string;
  audioUrl: string;
  audioEnabledByDefault: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_SPLASH_CONFIG: SplashConfig = {
  bgImageUrl: '',
  audioUrl: '',
  audioEnabledByDefault: false,
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function buildFirestoreErrorContext(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
}

function normalizeUpdatedAt(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function sanitizeSplashConfig(raw: unknown): SplashConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SPLASH_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    bgImageUrl: typeof obj.bgImageUrl === 'string' ? obj.bgImageUrl.trim() : '',
    audioUrl: typeof obj.audioUrl === 'string' ? obj.audioUrl.trim() : '',
    audioEnabledByDefault:
      typeof obj.audioEnabledByDefault === 'boolean' ? obj.audioEnabledByDefault : false,
    updatedAt: normalizeUpdatedAt(obj.updatedAt),
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

export function resolveSplashBgUrl(config: SplashConfig): string {
  return config.bgImageUrl?.trim() || DEFAULT_SPLASH_BG_URL;
}

export function getCachedSplashConfig(): SplashConfig {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SPLASH_CONFIG };
  }
  try {
    const raw = localStorage.getItem(SPLASH_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SPLASH_CONFIG };
    return sanitizeSplashConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SPLASH_CONFIG };
  }
}

export function cacheSplashConfigLocally(config: SplashConfig): SplashConfig {
  const sanitized = sanitizeSplashConfig(config);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(SPLASH_CONFIG_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent(SPLASH_CONFIG_EVENT, { detail: sanitized }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return sanitized;
}

export function getUserAudioPreference(defaultValue: boolean): boolean {
  if (typeof window === 'undefined') return defaultValue;
  try {
    const stored = localStorage.getItem(SPLASH_USER_AUDIO_PREF_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
    return defaultValue;
  } catch {
    return defaultValue;
  }
}

export function setUserAudioPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SPLASH_USER_AUDIO_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function estimateSplashConfigBytes(config: SplashConfig): number {
  try {
    return new TextEncoder().encode(JSON.stringify(sanitizeSplashConfig(config))).length;
  } catch {
    return 0;
  }
}

/**
 * Compresses an uploaded image on the client canvas (WebP/JPEG, max ~400 KB)
 * so it safely fits inside the app_settings/splash_config Firestore document.
 */
export async function compressSplashImageToBase64(
  file: File
): Promise<{ dataUrl: string; byteSize: number }> {
  const toDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to encode compressed splash image.'));
      };
      reader.onerror = () => reject(new Error('Failed to encode compressed splash image.'));
      reader.readAsDataURL(blob);
    });

  let compressed = await compressBackgroundImageFile(file, {
    maxWidth: 1440,
    maxHeight: 1080,
    quality: 0.78,
    maxDataUrlBytes: MAX_SPLASH_IMAGE_BYTES,
  });

  let dataUrl = await toDataUrl(compressed);

  if (new TextEncoder().encode(dataUrl).length > MAX_SPLASH_IMAGE_BYTES) {
    compressed = await compressBackgroundImageFile(file, {
      maxWidth: 1080,
      maxHeight: 810,
      quality: 0.62,
      maxDataUrlBytes: 320 * 1024,
    });
    dataUrl = await toDataUrl(compressed);
  }

  if (new TextEncoder().encode(dataUrl).length > MAX_SPLASH_IMAGE_BYTES) {
    compressed = await compressBackgroundImageFile(file, {
      maxWidth: 840,
      maxHeight: 640,
      quality: 0.48,
      maxDataUrlBytes: 240 * 1024,
    });
    dataUrl = await toDataUrl(compressed);
  }

  return {
    dataUrl,
    byteSize: new TextEncoder().encode(dataUrl).length,
  };
}

let splashFetchPromise: Promise<SplashConfig> | null = null;
let hasFetchedSplashThisSession = false;

export function subscribeSplashConfig(
  callback: (config: SplashConfig) => void,
  onFirstSync?: () => void
): () => void {
  let isActive = true;
  let didNotifySync = false;
  const markSynced = () => {
    if (isActive && !didNotifySync) {
      didNotifySync = true;
      onFirstSync?.();
    }
  };

  callback(getCachedSplashConfig());

  const handleLocalEvent = (e: Event) => {
    const custom = e as CustomEvent<SplashConfig>;
    if (custom?.detail) {
      callback(sanitizeSplashConfig(custom.detail));
    } else {
      callback(getCachedSplashConfig());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(SPLASH_CONFIG_EVENT, handleLocalEvent);
  }

  if (db && !hasFetchedSplashThisSession) {
    void fetchSplashConfigOnce().then((remote) => {
      if (!isActive) return;
      callback(remote);
      markSynced();
    });
  } else {
    markSynced();
  }

  return () => {
    isActive = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener(SPLASH_CONFIG_EVENT, handleLocalEvent);
    }
  };
}

export async function fetchSplashConfigOnce(): Promise<SplashConfig> {
  const local = getCachedSplashConfig();
  if (!db) return local;
  if (splashFetchPromise) return splashFetchPromise;

  splashFetchPromise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'app_settings', 'splash_config'));
      hasFetchedSplashThisSession = true;
      if (snap.exists()) {
        return cacheSplashConfigLocally(sanitizeSplashConfig(snap.data()));
      }
    } catch (error) {
      const info = buildFirestoreErrorContext(
        error,
        OperationType.GET,
        'app_settings/splash_config'
      );
      console.warn('[SplashConfig] Read notice:', JSON.stringify(info));
      splashFetchPromise = null;
    }
    return local;
  })();

  return splashFetchPromise;
}

export async function saveSplashConfig(
  nextConfig: SplashConfig
): Promise<{ config: SplashConfig; syncedCloud: boolean; payloadBytes: number }> {
  const clean: SplashConfig = {
    bgImageUrl: (nextConfig.bgImageUrl || '').trim(),
    audioUrl: (nextConfig.audioUrl || '').trim(),
    audioEnabledByDefault: Boolean(nextConfig.audioEnabledByDefault),
    updatedAt: new Date().toISOString(),
    updatedBy: auth?.currentUser?.email || 'admin',
  };

  const payloadBytes = estimateSplashConfigBytes(clean);
  if (payloadBytes > MAX_SPLASH_DOC_BYTES) {
    const kb = Math.round(payloadBytes / 1024);
    throw new Error(
      `Splash config (${kb} KB) exceeds safe Firestore limits. Please use a direct image URL or a smaller image.`
    );
  }

  const cached = cacheSplashConfigLocally(clean);

  if (!db) {
    return { config: cached, syncedCloud: false, payloadBytes };
  }

  const path = 'app_settings/splash_config';
  try {
    await setDoc(doc(db, 'app_settings', 'splash_config'), {
      bgImageUrl: clean.bgImageUrl,
      audioUrl: clean.audioUrl,
      audioEnabledByDefault: clean.audioEnabledByDefault,
      updatedAt: serverTimestamp(),
      updatedBy: clean.updatedBy,
    });
    return { config: cached, syncedCloud: true, payloadBytes };
  } catch (error) {
    const errInfo = buildFirestoreErrorContext(error, OperationType.WRITE, path);
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    throw new Error(
      error instanceof Error ? error.message : JSON.stringify(errInfo)
    );
  }
}

export async function resetSplashConfig(): Promise<{
  config: SplashConfig;
  syncedCloud: boolean;
}> {
  const res = await saveSplashConfig({ ...DEFAULT_SPLASH_CONFIG });
  return { config: res.config, syncedCloud: res.syncedCloud };
}

// ---------------------------------------------------------------------------
// Ambient Highland Sound Engine (HTML5 Audio + Procedural Highland Fallback)
// ---------------------------------------------------------------------------

class AmbientHighlandAudioManager {
  private audioEl: HTMLAudioElement | null = null;
  private fadeTimer: number | null = null;
  private currentUrl = '';
  private playing = false;
  private listeners = new Set<(isPlaying: boolean) => void>();

  // Procedural Web Audio API gentle highland forest breeze + birdsong fallback
  private webAudioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private lfoNode: OscillatorNode | null = null;
  private birdTimer: number | null = null;
  private usingProcedural = false;

  private emit() {
    this.listeners.forEach((cb) => {
      try {
        cb(this.playing);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  public subscribe(listener: (isPlaying: boolean) => void): () => void {
    this.listeners.add(listener);
    listener(this.playing);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  private clearFadeTimer() {
    if (this.fadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private stopProcedural() {
    if (this.birdTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    try {
      this.noiseNode?.stop();
      this.noiseNode?.disconnect();
    } catch {
      // Ignore
    }
    try {
      this.lfoNode?.stop();
      this.lfoNode?.disconnect();
    } catch {
      // Ignore
    }
    try {
      this.masterGain?.disconnect();
    } catch {
      // Ignore
    }
    this.noiseNode = null;
    this.lfoNode = null;
    this.masterGain = null;
    this.usingProcedural = false;
  }

  private startProceduralHighlandLoop(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return false;

      if (!this.webAudioCtx || this.webAudioCtx.state === 'closed') {
        this.webAudioCtx = new AudioCtxClass();
      }
      if (this.webAudioCtx.state === 'suspended') {
        void this.webAudioCtx.resume();
      }

      const ctx = this.webAudioCtx;
      this.stopProcedural();

      // Create soft brown-pink filtered noise buffer (4 seconds seamless loop)
      const bufferSize = ctx.sampleRate * 4;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= 1.8;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.7;

      // Gentle breathing wind swell LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11; // ~9s breeze cycle
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 130;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0.45;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 1.5);

      noise.connect(filter);
      filter.connect(breezeGain);
      breezeGain.connect(master);
      master.connect(ctx.destination);

      noise.start();
      lfo.start();

      this.noiseNode = noise;
      this.lfoNode = lfo;
      this.masterGain = master;
      this.usingProcedural = true;

      // Schedule occasional gentle highland morning bird chirps
      const scheduleBirdChirp = () => {
        if (!this.usingProcedural || !this.playing || !this.webAudioCtx || !this.masterGain) {
          return;
        }
        const now = this.webAudioCtx.currentTime;
        const chirpCount = Math.random() > 0.45 ? 2 : 1;
        for (let c = 0; c < chirpCount; c++) {
          const offset = c * 0.18;
          const osc = this.webAudioCtx.createOscillator();
          const chirpGain = this.webAudioCtx.createGain();
          const baseFreq = 1950 + Math.random() * 850;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(baseFreq, now + offset);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.28, now + offset + 0.06);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, now + offset + 0.13);

          chirpGain.gain.setValueAtTime(0.0001, now + offset);
          chirpGain.gain.linearRampToValueAtTime(0.045, now + offset + 0.02);
          chirpGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);

          osc.connect(chirpGain);
          chirpGain.connect(this.masterGain);
          osc.start(now + offset);
          osc.stop(now + offset + 0.16);
        }
        this.birdTimer = window.setTimeout(
          scheduleBirdChirp,
          3200 + Math.random() * 4800
        );
      };
      this.birdTimer = window.setTimeout(scheduleBirdChirp, 1400);

      return true;
    } catch {
      return false;
    }
  }

  public async start(audioUrl?: string): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    await audioService.unlockAudio();

    const trimmedUrl = (audioUrl || '').trim() || DEFAULT_SPLASH_AUDIO_URL;
    this.stop(true);
    this.currentUrl = trimmedUrl;
    this.playing = true;
    this.emit();

    if (trimmedUrl) {
      try {
        const audio = new Audio(trimmedUrl);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0;
        this.audioEl = audio;

        await audio.play();

        // Smooth 1.5s fade-in from 0 to 0.25
        const targetVol = 0.25;
        const durationMs = 1500;
        const stepMs = 30;
        const steps = durationMs / stepMs;
        let currentStep = 0;
        this.clearFadeTimer();
        this.fadeTimer = window.setInterval(() => {
          currentStep += 1;
          if (!this.audioEl || !this.playing) {
            this.clearFadeTimer();
            return;
          }
          const ratio = Math.min(1, currentStep / steps);
          this.audioEl.volume = Number((targetVol * ratio).toFixed(3));
          if (ratio >= 1) {
            this.clearFadeTimer();
          }
        }, stepMs);

        return true;
      } catch (err) {
        console.warn('[AmbientAudio] External audio play failed, using procedural highland ambience:', err);
        this.audioEl?.pause();
        this.audioEl = null;
      }
    }

    const ok = this.startProceduralHighlandLoop();
    if (!ok) {
      this.playing = false;
      this.emit();
    }
    return ok;
  }

  public stop(silent = false): void {
    this.clearFadeTimer();
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
        this.audioEl.src = '';
      } catch {
        // Ignore
      }
      this.audioEl = null;
    }
    this.stopProcedural();
    this.playing = false;
    if (!silent) {
      this.emit();
    }
  }

  public async toggle(audioUrl?: string): Promise<boolean> {
    if (this.playing) {
      this.stop();
      setUserAudioPreference(false);
      return false;
    }
    setUserAudioPreference(true);
    return await this.start(audioUrl ?? this.currentUrl);
  }
}

export const ambientAudio = new AmbientHighlandAudioManager();

export async function checkAudioUrlReachability(url: string): Promise<{
  ok: boolean;
  corsStatus: 'cors-ok' | 'opaque-playable' | 'error';
  message: string;
}> {
  const clean = url.trim();
  if (!clean) {
    return {
      ok: true,
      corsStatus: 'cors-ok',
      message: 'Using built-in Highland Breeze & Birdsong synthesizer.',
    };
  }

  try {
    new URL(clean);
  } catch {
    return {
      ok: false,
      corsStatus: 'error',
      message: 'Invalid audio URL format. Provide a direct HTTPS .mp3 or .ogg link.',
    };
  }

  try {
    const res = await fetch(clean, { method: 'HEAD', mode: 'cors' });
    if (res.ok) {
      return {
        ok: true,
        corsStatus: 'cors-ok',
        message: 'CORS verified & audio URL reachable.',
      };
    }
    return {
      ok: false,
      corsStatus: 'error',
      message: `Remote server responded with HTTP ${res.status}.`,
    };
  } catch {
    // Many CDNs allow <audio> playback without CORS HEAD headers; verify via HTMLAudioElement load
    return await new Promise((resolve) => {
      const probe = new Audio();
      const timeout = window.setTimeout(() => {
        probe.src = '';
        resolve({
          ok: true,
          corsStatus: 'opaque-playable',
          message: 'Direct stream accepted (CORS headers absent; standard HTML5 playback supported).',
        });
      }, 3000);
      probe.oncanplaythrough = () => {
        window.clearTimeout(timeout);
        probe.src = '';
        resolve({
          ok: true,
          corsStatus: 'opaque-playable',
          message: 'Audio stream verified and ready to play.',
        });
      };
      probe.onerror = () => {
        window.clearTimeout(timeout);
        probe.src = '';
        resolve({
          ok: false,
          corsStatus: 'error',
          message: 'Could not load audio track. Check URL, format (.mp3/.ogg), or hotlink restrictions.',
        });
      };
      probe.src = clean;
      probe.load();
    });
  }
}
