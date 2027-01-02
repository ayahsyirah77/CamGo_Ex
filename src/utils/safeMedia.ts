import { isCapacitorNativePlatform } from './apkReleaseHelper';
import { navigateInAppWebView, resolveInAppRoute } from './capacitorBridge';

export const DEFAULT_PLACE_IMAGE =
  'https://images.unsplash.com/photo-1576092768241-dec231879fc3?auto=format&fit=crop&w=1200&q=80';

export const DEFAULT_AVATAR_IMAGE =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80';

const SAFE_RASTER_IMAGE_DATA_URL =
  /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

const SAFE_AUDIO_DATA_URL =
  /^data:audio\/(?:webm|ogg|mpeg|mp3|wav|mp4|aac);base64,[a-z0-9+/=\s]+$/i;

function isSafeRelativeAssetPath(value: string): boolean {
  return (
    (value.startsWith('/') && !value.startsWith('//')) ||
    value.startsWith('./') ||
    value.startsWith('../')
  );
}

/**
 * Validates that a media source URL uses an explicit safe protocol
 * (https:, http:, safe relative path, blob:, or safe raster/audio base64 data URI).
 * Blocks javascript:, vbscript:, data:text/html, data:image/svg+xml, and other active URI schemes.
 */
export function isSafeMediaUrl(value?: string | null): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  if (isSafeRelativeAssetPath(trimmed)) {
    return true;
  }

  if (SAFE_RASTER_IMAGE_DATA_URL.test(trimmed) || SAFE_AUDIO_DATA_URL.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    );
  } catch {
    return false;
  }
}

/**
 * Ensures React / DOM `src` attributes never receive an empty string (`""`)
 * or an unsafe protocol (`javascript:`, `data:text/html`, `data:image/svg+xml`).
 */
export function safeSrc(value?: string | null, fallback?: string | null): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length > 0 && isSafeMediaUrl(trimmed)) return trimmed;
  }
  if (typeof fallback === 'string') {
    const trimmedFallback = fallback.trim();
    if (trimmedFallback.length > 0 && isSafeMediaUrl(trimmedFallback)) return trimmedFallback;
  }
  return undefined;
}

/**
 * Validates external navigation URLs (`href` / `window.open`) to permit only
 * `http:`, `https:`, or safe relative paths, blocking `javascript:`, `vbscript:`, and `data:`.
 */
export function safeExternalUrl(value?: string | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return undefined;

  if (isSafeRelativeAssetPath(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Safely opens a validated external URL in a new tab with `noopener,noreferrer`.
 * Inside native Capacitor WebView, internal CamGo URLs stay inside the WebView
 * instead of spawning an external browser.
 */
export function openSafeExternalUrl(value?: string | null): boolean {
  const safe = safeExternalUrl(value);
  if (!safe || typeof window === 'undefined') return false;

  if (isCapacitorNativePlatform()) {
    const inAppPath = resolveInAppRoute(safe);
    if (inAppPath && navigateInAppWebView(inAppPath)) {
      return true;
    }

    const cap = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          Browser?: {
            open?: (opts: { url: string }) => Promise<void>;
          };
        };
      };
    }).Capacitor;
    if (cap?.Plugins?.Browser?.open) {
      cap.Plugins.Browser.open({ url: safe }).catch(() => {
        window.open(safe, '_blank', 'noopener,noreferrer');
      });
      return true;
    }
  }

  window.open(safe, '_blank', 'noopener,noreferrer');
  return true;
}

/**
 * Extracts deduplicated, validated image URLs from a hazard/report record.
 * Supports `imageUrl`, `photoUrl`, `image`, and `images[]` (string or `{ url }` objects),
 * including safe `https:`, `http:`, `blob:`, relative paths, and raster `data:image/*;base64,...` URIs.
 */
export function extractHazardImages(record: unknown): string[] {
  if (!record || typeof record !== 'object') return [];
  const obj = record as Record<string, unknown>;
  const candidates: unknown[] = [obj.imageUrl, obj.photoUrl, obj.image];

  if (Array.isArray(obj.images)) {
    for (const entry of obj.images) {
      if (typeof entry === 'string') {
        candidates.push(entry);
      } else if (entry && typeof entry === 'object') {
        const entryObj = entry as Record<string, unknown>;
        candidates.push(entryObj.url ?? entryObj.imageUrl ?? entryObj.photoUrl ?? entryObj.src);
      }
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const safe = safeSrc(raw);
    if (!safe || seen.has(safe)) continue;
    seen.add(safe);
    result.push(safe);
  }
  return result;
}


