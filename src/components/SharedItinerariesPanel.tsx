import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Copy,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  Share2,
  Ticket,
  Trash2,
  Users,
  CarTaxiFront,
  X,
} from 'lucide-react';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { useSharedItineraries } from '../hooks/useSharedItineraries';
import { getPartyTotalPax } from '../lib/camgoSyncLogic';
import { Language } from '../types';
import { CitizenshipTier, TripState } from '../types/camgoSync';

interface SharedItinerariesPanelProps {
  language: Language;
}

function formatDiff(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}RM ${val.toFixed(2)}`;
}

export const SharedItinerariesPanel: React.FC<SharedItinerariesPanelProps> = ({
  language,
}) => {
  const isBm = language === 'bm';
  const {
    trip,
    syncStatus,
    pendingQueueCount,
    isOnline,
    userUid,
    updateParty,
    removeStop,
    removeTaxiSegment,
    publishReferenceSnapshot,
  } = useCamGoSync();

  const {
    sharedTrips,
    loading,
    error,
    selectedCompareIds,
    comparisons,
    refreshSharedItineraries,
    toggleCompare,
    clearCompare,
    cloneIntoActiveTrip,
  } = useSharedItineraries();

  const [keepMyParty, setKeepMyParty] = useState<boolean>(true);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);
  const [clonedTitle, setClonedTitle] = useState<string | null>(null);

  const handlePublish = async () => {
    setPublishing(true);
    setPublishFeedback(null);
    const result = await publishReferenceSnapshot();
    setPublishing(false);
    if (result.ok) {
      setPublishFeedback(
        result.queuedOffline
          ? isBm
            ? 'Disimpan dalam giliran luar talian. Akan diterbitkan apabila dalam talian.'
            : 'Queued offline in IndexedDB. Will publish automatically when online.'
          : isBm
            ? 'Salinan rujukan awam diterbitkan!'
            : 'Published as a public reference itinerary!'
      );
      if (!result.queuedOffline) {
        void refreshSharedItineraries();
      }
    } else {
      setPublishFeedback(result.error || 'Could not publish itinerary.');
    }
  };

  const handleClone = (source: TripState) => {
    cloneIntoActiveTrip(source, { keepMyParty });
    setClonedTitle(source.title);
    window.setTimeout(() => setClonedTitle(null), 3000);
  };

  const totalPax = getPartyTotalPax(trip.party);

  return (
    <div className="space-y-4">
      {/* Sync Header & Party Controls */}
      <div className="rounded-2xl bg-[#081712]/90 border border-emerald-500/25 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  !isOnline
                    ? 'bg-amber-400'
                    : syncStatus === 'synced'
                      ? 'bg-emerald-400'
                      : syncStatus === 'queued'
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                }`}
              />
              <h3 className="text-sm font-extrabold text-white truncate">
                {trip.title}
              </h3>
            </div>
            <p className="text-[11px] text-stone-400">
              {!isOnline
                ? isBm
                  ? `Luar talian · ${pendingQueueCount} giliran sync`
                  : `Offline · ${pendingQueueCount} queued`
                : syncStatus === 'synced'
                  ? isBm
                    ? 'Diselaraskan ke awan'
                    : 'Synced with Firestore'
                  : syncStatus === 'queued'
                    ? `${pendingQueueCount} pending upload`
                    : userUid
                      ? isBm
                        ? 'Menyelaraskan...'
                        : 'Syncing...'
                      : isBm
                        ? 'Disimpan secara tempatan'
                        : 'Saved locally (sign in to sync)'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={publishing}
            className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {publishing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            <span>{isBm ? 'Terbit Rujukan' : 'Publish Reference'}</span>
          </button>
        </div>

        {publishFeedback && (
          <div className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between gap-2">
            <span>{publishFeedback}</span>
            <button
              type="button"
              onClick={() => setPublishFeedback(null)}
              className="p-0.5 text-stone-300 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Party Composition */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs pt-2 border-t border-white/10">
          <label className="space-y-1">
            <span className="text-stone-400 font-medium flex items-center gap-1">
              <Users className="w-3 h-3 text-emerald-400" />
              {isBm ? 'Warganegara' : 'Citizenship'}
            </span>
            <select
              value={trip.party.citizenship}
              onChange={(e) =>
                updateParty({
                  ...trip.party,
                  citizenship: e.target.value as CitizenshipTier,
                })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="mykad">MyKad</option>
              <option value="foreigner">{isBm ? 'Warga Asing' : 'Foreigner'}</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-stone-400 font-medium">{isBm ? 'Dewasa' : 'Adults'}</span>
            <input
              type="number"
              min={0}
              max={50}
              value={trip.party.adults}
              onChange={(e) =>
                updateParty({ ...trip.party, adults: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
            />
          </label>
          <label className="space-y-1">
            <span className="text-stone-400 font-medium">{isBm ? 'Kanak-kanak' : 'Children'}</span>
            <input
              type="number"
              min={0}
              max={50}
              value={trip.party.children}
              onChange={(e) =>
                updateParty({ ...trip.party, children: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
            />
          </label>
          <label className="space-y-1">
            <span className="text-stone-400 font-medium">{isBm ? 'Warga Emas' : 'Seniors'}</span>
            <input
              type="number"
              min={0}
              max={50}
              value={trip.party.seniors}
              onChange={(e) =>
                updateParty({ ...trip.party, seniors: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-white focus:outline-none focus:border-emerald-500"
            />
          </label>
        </div>

        {/* Live Synced Budget Summary */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="p-2.5 rounded-xl bg-zinc-950/75 border border-white/10">
            <p className="text-[10px] text-stone-400 flex items-center gap-1">
              <Ticket className="w-3 h-3 text-emerald-400" />
              {isBm ? 'Tiket' : 'Tickets'}
            </p>
            <p className="text-sm font-extrabold text-white tabular-nums">
              RM {trip.budget.ticketTotalMyr.toFixed(2)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-zinc-950/75 border border-white/10">
            <p className="text-[10px] text-stone-400 flex items-center gap-1">
              <CarTaxiFront className="w-3 h-3 text-amber-400" />
              {isBm ? 'Teksi' : 'Taxi'}
            </p>
            <p className="text-sm font-extrabold text-white tabular-nums">
              RM {trip.budget.taxiTotalMyr.toFixed(2)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-400/35">
            <p className="text-[10px] text-emerald-300">
              {isBm ? `Jumlah (${totalPax} pax)` : `Total (${totalPax} pax)`}
            </p>
            <p className="text-sm font-extrabold text-emerald-200 tabular-nums">
              RM {trip.budget.grandTotalMyr.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Active Stops & Per-Stop Tickets */}
        {trip.stops.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <p className="text-[11px] font-bold text-stone-300">
              {isBm ? `Hentian Disegerak (${trip.stops.length})` : `Synced Stops (${trip.stops.length})`}
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {trip.stops.map((stop, idx) => {
                const sub = trip.budget.perStopTickets.find((p) => p.stopId === stop.id);
                return (
                  <div
                    key={stop.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900/80 border border-white/10 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate flex items-center gap-1.5">
                          <span>{stop.name}</span>
                          {stop.visited && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          {stop.affectedAlertIds.length > 0 && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                        </p>
                        <p className="text-[10px] text-stone-400 font-mono">
                          Day {stop.day} · {stop.route} · RM {(sub?.subtotalMyr ?? 0).toFixed(2)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeStop(stop.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/20 text-stone-400 hover:text-rose-300 cursor-pointer shrink-0"
                      aria-label="Remove stop"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Taxi Segments */}
        {trip.taxiSegments.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <p className="text-[11px] font-bold text-stone-300">
              {isBm ? 'Segmen Teksi' : 'Taxi Segments'}
            </p>
            <div className="space-y-1">
              {trip.taxiSegments.map((seg) => (
                <div
                  key={seg.id}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-zinc-900/70 border border-white/10 text-[11px]"
                >
                  <span className="text-stone-200 truncate">
                    {seg.fromName} → {seg.toName}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-amber-300">
                      RM {seg.estimatedFareMyr.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeTaxiSegment(seg.id)}
                      className="text-stone-400 hover:text-rose-300 cursor-pointer"
                      aria-label="Remove taxi segment"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Shared Itineraries Browser & Side-by-Side Comparison */}
      <div className="rounded-2xl bg-[#091410]/90 border border-white/12 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="w-4 h-4 text-emerald-400" />
            <h4 className="text-sm font-extrabold text-white">
              {isBm ? 'Perbandingan Itinerari Dikongsi' : 'Shared Itineraries & Comparison'}
            </h4>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-stone-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepMyParty}
                onChange={(e) => setKeepMyParty(e.target.checked)}
                className="accent-emerald-500 w-3.5 h-3.5"
              />
              <span>{isBm ? 'Kekalkan kumpulan saya' : 'Keep my party'}</span>
            </label>

            <button
              type="button"
              onClick={() => void refreshSharedItineraries()}
              disabled={loading}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-stone-200 cursor-pointer disabled:opacity-50"
              aria-label="Refresh shared itineraries"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {clonedTitle && (
          <div className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {isBm
                ? `"${clonedTitle}" disalin secara atomik ke trip aktif anda!`
                : `Cloned "${clonedTitle}" atomically into your active trip!`}
            </span>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-xl bg-amber-950/40 border border-amber-500/35 text-xs text-amber-200 flex items-center gap-2">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Comparison Table (up to 3 selected) */}
        {comparisons.length > 0 && (
          <div className="space-y-2 p-3 rounded-xl bg-zinc-950/80 border border-emerald-500/30">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-300">
                {isBm
                  ? `Bandingkan vs Trip Aktif (${comparisons.length}/3)`
                  : `Delta vs Active Trip (${comparisons.length}/3)`}
              </span>
              <button
                type="button"
                onClick={clearCompare}
                className="text-[10px] text-stone-400 hover:text-white cursor-pointer"
              >
                {isBm ? 'Kosongkan' : 'Clear'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {comparisons.map((cmp) => (
                <div
                  key={cmp.targetTripId}
                  className="p-2.5 rounded-xl bg-[#0c1d17] border border-white/10 space-y-1 text-[11px]"
                >
                  <p className="font-bold text-white truncate">{cmp.targetTitle}</p>
                  <p className="text-stone-300 tabular-nums">
                    Tickets: <span className="font-mono font-bold text-emerald-300">{formatDiff(cmp.ticketDiffMyr)}</span>
                  </p>
                  <p className="text-stone-300 tabular-nums">
                    Taxi: <span className="font-mono font-bold text-amber-300">{formatDiff(cmp.taxiDiffMyr)}</span>
                  </p>
                  <p className="text-stone-200 tabular-nums font-semibold">
                    Total: <span className="font-mono">{formatDiff(cmp.grandTotalDiffMyr)}</span>
                  </p>
                  <p className="text-[10px] text-stone-400 font-mono">
                    Stops: {cmp.stopCountDiff >= 0 ? `+${cmp.stopCountDiff}` : cmp.stopCountDiff} · Pax: {cmp.partySizeTarget} vs {cmp.partySizeActive}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading && sharedTrips.length === 0 ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-stone-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span>{isBm ? 'Memuatkan itinerari dikongsi...' : 'Loading shared itineraries...'}</span>
          </div>
        ) : sharedTrips.length === 0 ? (
          <p className="text-xs text-stone-400 text-center py-4">
            {isBm
              ? 'Belum ada itinerari rujukan awam diterbitkan. Klik "Terbit Rujukan" untuk berkongsi trip anda.'
              : 'No public reference itineraries published yet. Click "Publish Reference" above to share yours.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {sharedTrips.map((item) => {
              const isSelected = selectedCompareIds.includes(item.tripId);
              const pax = getPartyTotalPax(item.party);
              return (
                <div
                  key={item.tripId}
                  className={`p-3 rounded-xl border space-y-2 text-xs transition-colors ${
                    isSelected
                      ? 'bg-emerald-950/40 border-emerald-400/50'
                      : 'bg-zinc-950/75 border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <h5 className="font-bold text-white truncate">{item.title}</h5>
                    <p className="text-[10px] text-stone-400 font-mono">
                      {item.stops.length} stops · {pax} pax · {item.party.citizenship.toUpperCase()}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-stone-300">
                      RM {item.budget.grandTotalMyr.toFixed(2)}
                    </span>
                    <span className="text-stone-400">
                      T:{item.budget.ticketTotalMyr.toFixed(0)} · X:{item.budget.taxiTotalMyr.toFixed(0)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => toggleCompare(item.tripId)}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                          : 'bg-white/5 hover:bg-white/10 border-white/10 text-stone-200'
                      }`}
                    >
                      {isSelected
                        ? isBm
                          ? 'Dipilih'
                          : 'Comparing'
                        : isBm
                          ? 'Banding'
                          : 'Compare'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClone(item)}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11px] font-extrabold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{isBm ? 'Salin' : 'Clone'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
