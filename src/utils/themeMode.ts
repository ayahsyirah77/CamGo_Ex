export type AppThemeMode = 'dark' | 'night';

const THEME_STORAGE_KEY = 'camgo_theme_mode_v1';
const THEME_EVENT_NAME = 'camgo-theme-change';

export function getStoredThemeMode(): AppThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'night' || raw === 'dark') return raw;
  } catch {
    // ignore storage read errors
  }
  return 'dark';
}

export function applyThemeMode(mode: AppThemeMode, emit = true): AppThemeMode {
  const safeMode: AppThemeMode = mode === 'night' ? 'night' : 'dark';
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = safeMode;
    document.documentElement.classList.toggle('camgo-night-mode', safeMode === 'night');
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, safeMode);
    } catch {
      // ignore storage write errors
    }
    if (emit) {
      window.dispatchEvent(new CustomEvent(THEME_EVENT_NAME, { detail: safeMode }));
    }
  }
  return safeMode;
}

export function subscribeThemeMode(cb: (mode: AppThemeMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<AppThemeMode>;
    const next = custom.detail === 'night' ? 'night' : 'dark';
    cb(next);
  };
  window.addEventListener(THEME_EVENT_NAME, handler);
  return () => window.removeEventListener(THEME_EVENT_NAME, handler);
}
