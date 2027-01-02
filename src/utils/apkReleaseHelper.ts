export const INSTALLED_APK_VERSION = '1.0.0';

export const CAMGO_TRAILS_APK_DOWNLOAD_URL =
  'https://github.com/ayahsyirah77/CamGo_Ex/releases/download/trails-latest/camgo-trails.apk';

export const CAMGO_TRAILS_GITHUB_RELEASE_API =
  'https://api.github.com/repos/ayahsyirah77/CamGo_Ex/releases/tags/trails-latest';

const APK_BANNER_DISMISSED_KEY = 'camgo_trails_apk_banner_dismissed_v1';
const APK_LAST_CHECK_AT_KEY = 'camgo_trails_apk_last_check_at_v1';
const APK_CACHED_RELEASE_KEY = 'camgo_trails_apk_cached_release_v1';
const APK_BASELINE_KEY = 'camgo_trails_apk_baseline_v1';
const APK_UPDATE_DISMISSED_FOR_KEY = 'camgo_trails_apk_update_dismissed_for_v1';

const CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000; // 6 hours
const FETCH_TIMEOUT_MS = 5000;

interface CachedReleaseInfo {
  releaseKey: string;
  publishedAt: string;
  remoteVersion: string | null;
}

interface InstalledBaselineInfo {
  version: string;
  releaseKey: string;
  publishedAt: string;
}

export interface NativeApkUpdateStatus {
  hasUpdate: boolean;
  releaseKey: string;
  publishedAt: string;
  remoteVersion: string | null;
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-browsing failures
  }
}

/**
 * Safely detects whether the app is executing inside a native Capacitor WebView
 * without requiring `@capacitor/core` to be bundled in the web build.
 */
export function isCapacitorNativePlatform(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const cap = (window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        getPlatform?: () => string;
      };
    }).Capacitor;
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') {
      return cap.isNativePlatform() === true;
    }
    if (typeof cap.getPlatform === 'function') {
      const platform = cap.getPlatform();
      return platform === 'android' || platform === 'ios';
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Detects iOS / iPadOS browsers (including iPadOS desktop-mode Safari).
 */
export function isIosDevice(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/i.test(ua)) return true;
    if (
      navigator.platform === 'MacIntel' &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function shouldShowAndroidApkDownloadBanner(): boolean {
  if (isCapacitorNativePlatform()) return false;
  if (isIosDevice()) return false;
  return safeStorageGet(APK_BANNER_DISMISSED_KEY) !== 'true';
}

export function dismissAndroidApkDownloadBanner(): void {
  safeStorageSet(APK_BANNER_DISMISSED_KEY, 'true');
}

export function dismissNativeApkUpdate(releaseKey: string): void {
  if (!releaseKey) return;
  safeStorageSet(APK_UPDATE_DISMISSED_FOR_KEY, releaseKey);
}

function parseSemverString(text?: string | null): string | null {
  if (!text) return null;
  const match = text.match(/\bv?(\d+\.\d+\.\d+)\b/i);
  return match ? match[1] : null;
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function evaluateReleaseAgainstBaseline(
  release: CachedReleaseInfo,
): NativeApkUpdateStatus {
  const dismissedFor = safeStorageGet(APK_UPDATE_DISMISSED_FOR_KEY);
  if (dismissedFor && dismissedFor === release.releaseKey) {
    return {
      hasUpdate: false,
      releaseKey: release.releaseKey,
      publishedAt: release.publishedAt,
      remoteVersion: release.remoteVersion,
    };
  }

  let baseline: InstalledBaselineInfo | null = null;
  const rawBaseline = safeStorageGet(APK_BASELINE_KEY);
  if (rawBaseline) {
    try {
      baseline = JSON.parse(rawBaseline) as InstalledBaselineInfo;
    } catch {
      baseline = null;
    }
  }

  // First launch of the app or of a newly shipped INSTALLED_APK_VERSION:
  // record the baseline silently so brand-new installs don't get a false alert.
  if (!baseline || baseline.version !== INSTALLED_APK_VERSION) {
    const seeded: InstalledBaselineInfo = {
      version: INSTALLED_APK_VERSION,
      releaseKey: release.releaseKey,
      publishedAt: release.publishedAt,
    };
    safeStorageSet(APK_BASELINE_KEY, JSON.stringify(seeded));

    // Only flag immediately on first boot if the GitHub release explicitly advertises
    // a strictly higher semver than INSTALLED_APK_VERSION.
    const explicitHigherVersion =
      release.remoteVersion !== null &&
      compareSemver(release.remoteVersion, INSTALLED_APK_VERSION) > 0;

    return {
      hasUpdate: explicitHigherVersion,
      releaseKey: release.releaseKey,
      publishedAt: release.publishedAt,
      remoteVersion: release.remoteVersion,
    };
  }

  const remoteMs = Date.parse(release.publishedAt);
  const baselineMs = Date.parse(baseline.publishedAt);
  const newerTimestamp =
    Number.isFinite(remoteMs) && Number.isFinite(baselineMs)
      ? remoteMs > baselineMs
      : release.releaseKey !== baseline.releaseKey;

  const newerVersion =
    release.remoteVersion !== null &&
    compareSemver(release.remoteVersion, INSTALLED_APK_VERSION) > 0;

  return {
    hasUpdate: newerTimestamp || newerVersion,
    releaseKey: release.releaseKey,
    publishedAt: release.publishedAt,
    remoteVersion: release.remoteVersion,
  };
}

/**
 * Checks GitHub release metadata when running inside the native Android Capacitor APK.
 * Strictly no-ops on web/PWA (returns null without making any network requests).
 */
export async function checkNativeApkUpdate(): Promise<NativeApkUpdateStatus | null> {
  if (!isCapacitorNativePlatform()) {
    return null;
  }

  const now = Date.now();
  const lastCheckRaw = safeStorageGet(APK_LAST_CHECK_AT_KEY);
  const lastCheckMs = lastCheckRaw ? Number(lastCheckRaw) : 0;
  const cachedRaw = safeStorageGet(APK_CACHED_RELEASE_KEY);

  if (
    cachedRaw &&
    Number.isFinite(lastCheckMs) &&
    now - lastCheckMs < CHECK_THROTTLE_MS
  ) {
    try {
      const cached = JSON.parse(cachedRaw) as CachedReleaseInfo;
      if (cached && cached.releaseKey) {
        return evaluateReleaseAgainstBaseline(cached);
      }
    } catch {
      // Fall through to live check
    }
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(CAMGO_TRAILS_GITHUB_RELEASE_API, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      published_at?: string;
      name?: string;
      body?: string;
      assets?: Array<{ name?: string; updated_at?: string }>;
    };

    const apkAsset = Array.isArray(data.assets)
      ? data.assets.find((a) =>
          (a.name || '').toLowerCase().endsWith('.apk'),
        ) || data.assets[0]
      : undefined;

    const publishedAt =
      apkAsset?.updated_at || data.published_at || '';
    const releaseKey = publishedAt || data.published_at || '';
    if (!releaseKey) {
      return null;
    }

    const remoteVersion =
      parseSemverString(data.name) || parseSemverString(data.body);

    const releaseInfo: CachedReleaseInfo = {
      releaseKey,
      publishedAt,
      remoteVersion,
    };

    safeStorageSet(APK_LAST_CHECK_AT_KEY, String(now));
    safeStorageSet(APK_CACHED_RELEASE_KEY, JSON.stringify(releaseInfo));

    return evaluateReleaseAgainstBaseline(releaseInfo);
  } catch {
    // Fail silently if offline, timed out, or rate-limited
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
