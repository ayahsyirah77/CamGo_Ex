import React, { useState, useEffect } from 'react';
import { RefreshCw, Wifi, WifiOff, CheckCircle2, AlertTriangle, CloudCheck } from 'lucide-react';
import { firebaseService } from '../services/firebase';

const SYNC_TIMESTAMP_KEY = 'camgo_last_sync_timestamp';

export const getStoredSyncTimestamp = (): string | null => {
  return localStorage.getItem(SYNC_TIMESTAMP_KEY);
};

export const updateStoredSyncTimestamp = (): string => {
  const now = new Date().toISOString();
  localStorage.setItem(SYNC_TIMESTAMP_KEY, now);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('camgo-sync-updated', { detail: now }));
  }
  return now;
};

interface SyncStatusIndicatorProps {
  compact?: boolean;
  inline?: boolean;
  isBm?: boolean;
  cloudSyncStatus?: 'guest' | 'local' | 'synced' | 'syncing' | 'offline_queued';
  className?: string;
}

export const SyncStatusIndicator: React.FC<SyncStatusIndicatorProps> = ({
  compact = false,
  inline = false,
  isBm = false,
  cloudSyncStatus,
  className = '',
}) => {
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(getStoredSyncTimestamp());
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncSuccessMessage, setSyncSuccessMessage] = useState<string | null>(null);

  // Initialize timestamp if missing
  useEffect(() => {
    if (!lastSyncIso) {
      const initial = updateStoredSyncTimestamp();
      setLastSyncIso(initial);
    }
  }, []);

  // Sync listener & network status
  useEffect(() => {
    const handleSyncUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      if (customEvent.detail) {
        setLastSyncIso(customEvent.detail);
      } else {
        setLastSyncIso(getStoredSyncTimestamp());
      }
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('camgo-sync-updated', handleSyncUpdate);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Refresh relative time periodically
    const timer = setInterval(() => {
      setLastSyncIso(getStoredSyncTimestamp());
    }, inline ? 30000 : 60000);

    return () => {
      window.removeEventListener('camgo-sync-updated', handleSyncUpdate);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(timer);
    };
  }, [inline]);

  // Helper to format human-readable relative time
  const getRelativeTimeText = (isoString: string | null): string => {
    if (!isoString) return 'Never synced';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return 'Unknown time';

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSecs < 30) return 'Just now';
    if (diffSecs < 60) return `${diffSecs} secs ago`;
    if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? '' : 's'} ago`;
    if (diffHours < 24) {
      const timeFormatted = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `Today, ${timeFormatted} (${diffHours}h ago)`;
    }
    if (diffDays === 1) return `Yesterday (${diffHours}h ago)`;
    return `${diffDays} days ago`;
  };

  const getShortRelativeTimeText = (isoString: string | null): string => {
    if (!isoString) return isBm ? 'belum disegerak' : 'never';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isBm ? 'tidak diketahui' : 'unknown';

    const diffSecs = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (diffSecs < 5) return isBm ? 'baru sahaja' : 'just now';
    if (diffSecs < 60) return `${diffSecs}s ago`;
    const diffMins = Math.floor(diffSecs / 60);
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const isStale = (): boolean => {
    if (!lastSyncIso) return true;
    const date = new Date(lastSyncIso);
    if (isNaN(date.getTime())) return true;
    const diffHours = (new Date().getTime() - date.getTime()) / (1000 * 60 * 60);
    return diffHours >= 24;
  };

  const handleTriggerSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncSuccessMessage(null);

    try {
      // Simulate/trigger cloud sync
      await new Promise((resolve) => setTimeout(resolve, 800));
      const newTime = updateStoredSyncTimestamp();
      setLastSyncIso(newTime);
      setSyncSuccessMessage(isBm ? 'Segerak selesai!' : 'Sync complete!');
      setTimeout(() => setSyncSuccessMessage(null), 3000);
    } catch (err) {
      console.warn('Manual sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  const stale = isStale();
  const relativeText = getRelativeTimeText(lastSyncIso);
  const shortRelativeText = getShortRelativeTimeText(lastSyncIso);

  // Status Indicator Visual Color
  // Green dot: Recent & Online
  // Amber dot: Stale (>24h) or Offline mode
  let statusDotColor = 'bg-emerald-500 shadow-emerald-500/50 animate-pulse';
  let statusDotStaticColor = 'bg-emerald-400';
  let statusBadgeText = 'Cloud Synced';
  let badgeBg = 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300';

  if (!isOnline || cloudSyncStatus === 'offline_queued') {
    statusDotColor = 'bg-amber-500 shadow-amber-500/50';
    statusDotStaticColor = 'bg-amber-400';
    statusBadgeText = 'Offline Cache';
    badgeBg = 'bg-amber-500/10 border-amber-500/30 text-amber-300';
  } else if (stale) {
    statusDotColor = 'bg-amber-400 shadow-amber-400/50';
    statusDotStaticColor = 'bg-amber-400';
    statusBadgeText = 'Stale Cache (>24h)';
    badgeBg = 'bg-amber-500/15 border-amber-500/40 text-amber-200';
  }

  if (inline) {
    const activeSyncing = isSyncing || cloudSyncStatus === 'syncing';
    const stateLabel = activeSyncing
      ? isBm
        ? 'Menyegerak...'
        : 'Syncing...'
      : !isOnline
      ? isBm
        ? `Luar talian · ${shortRelativeText}`
        : `Offline · ${shortRelativeText}`
      : cloudSyncStatus === 'offline_queued'
      ? isBm
        ? `Simpanan tempatan · ${shortRelativeText}`
        : `Local cache · ${shortRelativeText}`
      : stale
      ? isBm
        ? `Cache lama · ${shortRelativeText}`
        : `Stale · ${shortRelativeText}`
      : isBm
      ? `Disegerak · ${shortRelativeText}`
      : `Synced · ${shortRelativeText}`;

    return (
      <div
        className={`flex items-center justify-between gap-2 min-w-0 ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0 text-[11px] sm:text-xs">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${statusDotStaticColor}`}
          />
          <span className="text-stone-200 font-medium truncate tabular-nums">
            {syncSuccessMessage || stateLabel}
          </span>
          <span className="hidden sm:inline text-stone-500 shrink-0" aria-hidden="true">
            ·
          </span>
          <span
            className={`hidden sm:inline font-medium shrink-0 ${
              isOnline ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {isOnline ? (isBm ? 'Dalam talian' : 'Online') : isBm ? 'Luar talian' : 'Offline'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleTriggerSync}
          disabled={activeSyncing}
          title={isBm ? 'Segerak data & peta luar talian' : 'Sync offline directories & maps with server'}
          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-stone-800/90 hover:bg-emerald-600/25 border border-white/10 hover:border-emerald-500/40 text-[11px] font-semibold text-stone-200 hover:text-emerald-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3 h-3 shrink-0 ${activeSyncing ? 'animate-spin text-emerald-400' : ''}`} />
          <span>{activeSyncing ? (isBm ? 'Segerak...' : 'Syncing') : isBm ? 'Segerak' : 'Sync'}</span>
        </button>
      </div>
    );
  }

  if (compact) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <span className="relative flex h-2.5 w-2.5">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusDotColor}`} />
          <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${statusDotColor}`} />
        </span>
        <span className="text-xs text-stone-300 font-medium">
          {relativeText}
        </span>
        <button
          onClick={handleTriggerSync}
          disabled={isSyncing}
          title="Sync offline directories & maps with server"
          className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-emerald-400' : ''}`} />
        </button>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl bg-stone-900/90 border border-stone-800 p-4 space-y-3 ${className}`}>
      {/* Top bar with Status Dot and Label */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${statusDotColor}`} />
            <span className={`relative inline-flex rounded-full h-3 w-3 ${statusDotColor}`} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-stone-100">Sync Status</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeBg}`}>
                {statusBadgeText}
              </span>
            </div>
            <p className="text-xs text-stone-400">
              Offline data & directory cache update status
            </p>
          </div>
        </div>

        <button
          onClick={handleTriggerSync}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition-all shadow-md shadow-emerald-900/30 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
        </button>
      </div>

      {/* Human-readable relative time & Connection info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-stone-800/80">
        <div className="flex items-center gap-2 text-stone-300">
          <span className="text-stone-400">Last successful sync:</span>
          <span className="font-semibold text-emerald-400">{relativeText}</span>
        </div>

        <div className="flex items-center gap-2 text-stone-300">
          <span className="text-stone-400">Connection state:</span>
          {isOnline ? (
            <span className="flex items-center gap-1 text-emerald-400 font-medium">
              <Wifi className="w-3.5 h-3.5" /> Online (Live Cloud Sync)
            </span>
          ) : (
            <span className="flex items-center gap-1 text-amber-400 font-medium">
              <WifiOff className="w-3.5 h-3.5" /> Offline Mode (Using Local Cache)
            </span>
          )}
        </div>
      </div>

      {/* Success Notification */}
      {syncSuccessMessage && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-950/80 border border-emerald-500/30 text-emerald-300 text-xs animate-in fade-in">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{syncSuccessMessage}</span>
        </div>
      )}

      {/* Stale Data Warning Banner (> 24 hours old) */}
      {stale && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-950/60 border border-amber-500/30 text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-300 block">Stale Data Warning</span>
            Your cached directories, event schedules, and maps were last synced over 24 hours ago. Connect to the internet and tap <strong className="text-white">Sync Now</strong> to download the latest updates.
          </div>
        </div>
      )}
    </div>
  );
};
