import { isCapacitorNativePlatform } from './apkReleaseHelper';

export const CAMGO_CANONICAL_ORIGIN = 'https://www.camgo.my';
export const CAMGO_INAPP_NAVIGATE_EVENT = 'camgo-inapp-navigate';

const EXTERNAL_APP_SCHEMES = ['tel:', 'mailto:', 'sms:', 'geo:', 'whatsapp:'];

/**
 * Strict hostname check for CamGo domains (no substring `.includes('camgo.my')` matching).
 */
export function isInternalCamGoHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host === 'camgo.my' || host === 'www.camgo.my') return true;
  if (host.endsWith('.camgo.my') && host.length > '.camgo.my'.length) return true;

  if (typeof window !== 'undefined') {
    const currentHost = (window.location.hostname || '').trim().toLowerCase();
    if (currentHost && host === currentHost) return true;
    if (isCapacitorNativePlatform() && (host === 'localhost' || host === '127.0.0.1')) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true if the URL targets an external app protocol, downloadable binary/document
 * (`.pdf`, `.apk`), or an `/api/` download endpoint that should NOT be SPA-routed.
 */
export function isExternalSchemeOrDownloadUrl(rawUrl?: string | null): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  if (EXTERNAL_APP_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
    return true;
  }

  try {
    const baseOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : CAMGO_CANONICAL_ORIGIN;
    const parsed = new URL(trimmed, baseOrigin);
    const pathLower = parsed.pathname.toLowerCase();
    if (
      pathLower.endsWith('.pdf') ||
      pathLower.endsWith('.apk') ||
      pathLower.startsWith('/api/')
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

/**
 * Resolves an internal CamGo SPA path (`pathname + search + hash`) from a relative or
 * `camgo.my` / `www.camgo.my` / `*.camgo.my` / same-origin URL.
 * Returns `null` for genuinely external URLs (WhatsApp, Google Maps, Waze, GitHub, PDF, APK, tel, mailto).
 */
export function resolveInAppRoute(rawUrl?: string | null): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (trimmed.startsWith('//')) return null;

  if (isExternalSchemeOrDownloadUrl(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('#')) {
    const basePath =
      typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/';
    return `${basePath}${trimmed}`;
  }

  if (trimmed.startsWith('/')) {
    return trimmed;
  }

  try {
    const baseOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : CAMGO_CANONICAL_ORIGIN;
    const parsed = new URL(trimmed, baseOrigin);
    const allowedProtocol =
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'capacitor:' ||
      parsed.protocol === 'ionic:';

    if (!allowedProtocol) return null;
    if (!isInternalCamGoHostname(parsed.hostname)) return null;

    return `${parsed.pathname || '/'}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

/**
 * Returns the canonical public share origin (`https://www.camgo.my`) when running inside
 * Capacitor localhost/capacitor scheme so shared SMS/WhatsApp tracking links always open externally.
 */
export function getPublicShareOrigin(): string {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return CAMGO_CANONICAL_ORIGIN;
  }
  const host = (window.location.hostname || '').toLowerCase();
  const protocol = (window.location.protocol || '').toLowerCase();
  if (
    isCapacitorNativePlatform() &&
    (host === 'localhost' || host === '127.0.0.1' || protocol === 'capacitor:' || protocol === 'ionic:')
  ) {
    return CAMGO_CANONICAL_ORIGIN;
  }
  return window.location.origin;
}

/**
 * Routes an internal CamGo path or `camgo.my` / `www.camgo.my` URL inside the active SPA / WebView
 * without reloading the page or triggering an external browser intent.
 */
export function navigateInAppWebView(rawUrlOrPath: string): boolean {
  if (typeof window === 'undefined') return false;
  const inAppPath = resolveInAppRoute(rawUrlOrPath);
  if (!inAppPath) return false;

  try {
    if (window.history?.pushState) {
      window.history.pushState({}, document.title, inAppPath);
    }
    try {
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      // Fallback for WebViews where PopStateEvent constructor is restricted
    }
    window.dispatchEvent(
      new CustomEvent(CAMGO_INAPP_NAVIGATE_EVENT, {
        detail: { path: inAppPath },
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Installs a capturing click guard inside native Capacitor WebView runs so internal `/trails`,
 * `camgo.my`, and `www.camgo.my` links (including `target="_blank"`) always stay inside the
 * standalone WebView, while genuinely external links (PDF, Maps, WhatsApp, APK, tel, mailto)
 * continue to open externally.
 */
export function installCapacitorWebViewNavigationGuard(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  if (!isCapacitorNativePlatform()) {
    return () => {};
  }

  const handleDocumentClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const targetEl = event.target as HTMLElement | null;
    const anchor = targetEl?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor) return;

    // Preserve explicit file downloads (PDF/APK/etc.)
    if (anchor.hasAttribute('download')) return;

    const rawHref = anchor.getAttribute('href');
    if (!rawHref) return;

    const inAppPath = resolveInAppRoute(rawHref);
    if (!inAppPath) {
      // Genuinely external link (Maps, WhatsApp, tel:, mailto:, PDF, APK, etc.) -> allow normal handoff
      return;
    }

    // Keep all internal CamGo / Trails / camgo.my / www.camgo.my navigation strictly inside WebView
    event.preventDefault();
    navigateInAppWebView(inAppPath);
  };

  document.addEventListener('click', handleDocumentClick, true);
  return () => {
    document.removeEventListener('click', handleDocumentClick, true);
  };
}
