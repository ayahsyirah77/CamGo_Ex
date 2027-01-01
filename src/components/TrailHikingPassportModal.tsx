import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Mountain, Route, ShieldCheck, X } from 'lucide-react';
import {
  HIKING_RANKS,
  TrailHikingPassportState,
  computeHikingRank,
  loadTrailHikingPassportLocal,
  syncTrailHikingPassportFromCloud,
} from '../services/trailPassportService';
import { Language } from '../types';

interface TrailHikingPassportModalProps {
  isOpen: boolean;
  onClose: () => void;
  uid?: string | null;
  language: Language;
}

export const TrailHikingPassportModal: React.FC<TrailHikingPassportModalProps> = ({
  isOpen,
  onClose,
  uid,
  language,
}) => {
  const [passport, setPassport] = useState<TrailHikingPassportState>(() =>
    loadTrailHikingPassportLocal(uid)
  );

  useEffect(() => {
    if (!isOpen) return;
    setPassport(loadTrailHikingPassportLocal(uid));
    void syncTrailHikingPassportFromCloud(uid).then(setPassport);
  }, [isOpen, uid]);

  if (!isOpen) return null;

  const { currentRank, nextRank, progressPct } = computeHikingRank(passport);
  const isBm = language === 'bm';

  return (
    <div className="fixed inset-0 z-[290] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-3xl bg-[#071511] border border-emerald-500/45 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 py-4 bg-[#0b211b] border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-xl shrink-0">
              {currentRank.badgeIcon}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                {isBm ? 'Pasport Pendakian Laluan' : 'Trail Hiking Passport'}
              </div>
              <h3 className="text-base font-black text-white truncate">
                {isBm ? currentRank.titleBm : currentRank.titleEn}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-stone-900 hover:bg-stone-800 border border-white/15 flex items-center justify-center text-stone-300 cursor-pointer shrink-0"
            aria-label="Close Trail Hiking Passport"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[78dvh] overflow-y-auto">
          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
            <div className="p-2.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
              <div className="text-[9px] uppercase text-emerald-100/50">
                {isBm ? 'Disahkan' : 'Verified'}
              </div>
              <div className="text-base font-black text-emerald-300">
                {passport.verifiedCheckouts}
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
              <div className="text-[9px] uppercase text-emerald-100/50">
                {isBm ? 'Jarak' : 'Distance'}
              </div>
              <div className="text-base font-black text-white">
                {passport.totalDistanceKm.toFixed(1)}k
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
              <div className="text-[9px] uppercase text-emerald-100/50">
                {isBm ? 'Pendakian' : 'Elevation'}
              </div>
              <div className="text-base font-black text-amber-300">
                {passport.totalElevationGainM}m
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31]">
              <div className="text-[9px] uppercase text-emerald-100/50">
                {isBm ? 'Siri Selamat' : 'Safe Streak'}
              </div>
              <div className="text-base font-black text-sky-300">
                {passport.currentSafeStreak}
              </div>
            </div>
          </div>

          {/* Progress to next rank */}
          <div className="p-3.5 rounded-2xl bg-[#0c1f1a] border border-[#1a3a31] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-amber-400" />
                {nextRank
                  ? `${isBm ? 'Seterusnya' : 'Next'}: ${nextRank.badgeIcon} ${isBm ? nextRank.titleBm : nextRank.titleEn}`
                  : isBm
                  ? 'Pangkat Tertinggi Dicapai!'
                  : 'Apex Rank Achieved!'}
              </span>
              <span className="font-mono font-bold text-emerald-300">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-stone-900 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {nextRank && (
              <div className="text-[10px] font-mono text-emerald-100/65">
                {nextRank.minVerifiedCheckouts} checkouts · {nextRank.minTotalDistanceKm} km ·{' '}
                {nextRank.minTotalElevationM}m gain · {nextRank.minSafeStreak} streak
              </div>
            )}
          </div>

          {/* Rank Ladder */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-100/55 font-bold">
              {isBm ? 'Tangga Pangkat Pendaki' : 'Hiking Rank Ladder'}
            </div>
            <div className="space-y-1.5">
              {HIKING_RANKS.map((r) => {
                const unlocked = passport.unlockedBadgeIds.includes(r.id) || currentRank.id === r.id;
                const active = currentRank.id === r.id;
                return (
                  <div
                    key={r.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      active
                        ? 'bg-emerald-950/60 border-emerald-400/70'
                        : unlocked
                        ? 'bg-[#0c1f1a] border-emerald-500/30'
                        : 'bg-stone-950/60 border-white/10 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-lg">{r.badgeIcon}</span>
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {isBm ? r.titleBm : r.titleEn}
                        </div>
                        <div className="text-[10px] text-emerald-100/60 truncate">
                          {isBm ? r.perksBm : r.perksEn}
                        </div>
                      </div>
                    </div>
                    {unlocked && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Verified Stamps */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-100/55 font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {isBm ? 'Cop Laluan Selesai' : 'Verified Trail Stamps'} ({passport.completedStamps.length})
              </span>
            </div>
            {passport.completedStamps.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] text-center text-xs text-emerald-100/55">
                {isBm
                  ? 'Lengkapkan daftar keluar selamat pertama anda untuk menerima cop laluan pertama.'
                  : 'Complete your first safe check-out to earn your first hiking stamp.'}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {passport.completedStamps.map((st) => (
                  <div
                    key={st.sessionId}
                    className="p-2.5 rounded-xl bg-[#0c1f1a] border border-[#1a3a31] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate flex items-center gap-1">
                        <Route className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">{st.trailName}</span>
                      </div>
                      <div className="text-[10px] font-mono text-emerald-100/55 flex items-center gap-2">
                        <span>{new Date(st.completedAt).toLocaleDateString('en-MY')}</span>
                        <span>· {st.distanceKm.toFixed(2)} km</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Mountain className="w-2.5 h-2.5" />+{st.elevationGainM}m
                        </span>
                      </div>
                    </div>
                    {st.verifiedCheckout && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[9px] font-mono font-bold shrink-0">
                        {isBm ? 'DISAHKAN' : 'VERIFIED'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
