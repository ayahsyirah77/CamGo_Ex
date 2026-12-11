/**
 * Community Ticker Marquee Component (CommunityTicker.tsx)
 * Fetches active hazard reports & verified notices in real-time from Firestore ('camgo_hazards'),
 * rendering a responsive scrolling marquee banner above the mobile sticky bottom footer (bottom-16 z-40).
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Megaphone, PlusCircle, MapPin, Sparkles, Globe, ShieldCheck } from 'lucide-react';
import { Language, CamgoHazard } from '../types';
import { camgoHazardsService } from '../services/camgoHazardsService';
import {
  HAZARD_AUTO_EXPIRY_MS,
  getHazardPublicationMs,
  isContinuousHazardAlert,
  isHazardAlertExpired24h,
} from '../utils/highlandLogic';

const TICKER_TTL_MS = HAZARD_AUTO_EXPIRY_MS; // Matches 24-hour camgo_hazards TTL unless continuous

interface CommunityTickerProps {
  language: Language;
  onOpenReportModal: () => void;
  onSelectHazard?: (hazard: CamgoHazard) => void;
}

function getAlertEpochMs(hazard: CamgoHazard | null | undefined): number {
  if (!hazard) return 0;
  const pubMs = getHazardPublicationMs(hazard);
  if (pubMs !== null) return pubMs;
  const refTimestamp = hazard.updatedAt || hazard.reportedAt || hazard.timestamp;
  if (!refTimestamp) return 0;
  const ms = new Date(refTimestamp).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function isTickerAlertFresh(hazard: CamgoHazard | null | undefined, nowMs: number): boolean {
  if (!hazard) return false;
  if (hazard.status === 'cleared' || hazard.status === ('resolved' as any) || hazard.active === false) {
    return false;
  }
  if (isContinuousHazardAlert(hazard)) return true;
  if (isHazardAlertExpired24h(hazard, nowMs)) return false;

  const alertMs = getAlertEpochMs(hazard);
  if (!alertMs) return false;

  return nowMs - alertMs < TICKER_TTL_MS;
}

export const CommunityTicker: React.FC<CommunityTickerProps> = ({
  language,
  onOpenReportModal,
  onSelectHazard,
}) => {
  const [hazards, setHazards] = useState<CamgoHazard[]>(() =>
    camgoHazardsService.getCachedActiveHazards()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const unsubscribe = camgoHazardsService.subscribeActiveHazards((updated) => {
      if (Array.isArray(updated)) {
        setHazards(updated.filter((h) => h && h.status !== 'cleared' && h.active !== false));
      }
    });
    const expiryTicker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);

    return () => {
      unsubscribe();
      window.clearInterval(expiryTicker);
    };
  }, []);

  const freshHazards = useMemo(() => {
    return hazards
      .filter((h) => isTickerAlertFresh(h, nowMs))
      .sort((a, b) => getAlertEpochMs(b) - getAlertEpochMs(a));
  }, [hazards, nowMs]);

  const hasActiveHazards = freshHazards.length > 0;

  const tickerItems: Array<
    | (CamgoHazard & { isPlaceholder?: false })
    | { id: string; title: string; location: string; severity: 'low'; isPlaceholder: true }
  > = hasActiveHazards
    ? freshHazards.map((h) => ({ ...h, isPlaceholder: false as const }))
    : [
        {
          id: 'empty-notice',
          title:
            language === 'bm'
              ? 'Tiada laporan insiden aktif dalam 24 jam lepas. Klik Ticker Live untuk lapor.'
              : 'No active road hazard alerts in the last 24h. Tap Live Ticker to post an alert.',
          location: 'CamGo Live',
          severity: 'low',
          isPlaceholder: true,
        },
      ];

  const getSeverityDotClass = (severity?: string, isPlaceholder?: boolean) => {
    if (isPlaceholder) return 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]';
    switch (severity) {
      case 'critical':
        return 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.95)] animate-ping';
      case 'high':
        return 'bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.9)]';
      case 'medium':
      case 'moderate':
        return 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]';
      default:
        return 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.8)]';
    }
  };

  return (
    <div className="fixed bottom-16 sm:bottom-0 left-0 right-0 w-full max-w-[100vw] z-40 bg-stone-900/95 backdrop-blur-md border-y border-emerald-500/30 shadow-lg text-xs text-stone-200 flex items-center h-10 overflow-hidden select-none">
      {/* Left Alert Badge / Report Trigger */}
      <button
        type="button"
        onClick={onOpenReportModal}
        className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1 bg-emerald-950/90 hover:bg-emerald-900 text-emerald-300 font-bold border-r border-emerald-500/30 shrink-0 cursor-pointer h-full transition-colors"
        title={language === 'bm' ? 'Siarkan Laporan Komuniti Baharu' : 'Publish New Road Alert'}
      >
        <Megaphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 animate-pulse shrink-0" />
        <span className="font-mono font-black uppercase text-[9.5px] sm:text-[10px] tracking-tight">
          {language === 'bm' ? 'Live' : 'Live'}
          <span className="hidden sm:inline"> Ticker</span>
        </span>
        <PlusCircle className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
      </button>

      {/* Rolling Marquee Container — min-w-0 prevents horizontal flex overflow on mobile */}
      <div className="flex-1 min-w-0 overflow-hidden relative flex items-center px-1.5 sm:px-2">
        <div className="animate-marquee hover:[animation-play-state:paused] flex items-center gap-3 sm:gap-4 whitespace-nowrap will-change-transform">
          {[...tickerItems, ...tickerItems].map((item, index) => {
            const rawHeadline = !item.isPlaceholder
              ? language === 'bm'
                ? item.titleBm || item.titleMs || item.title
                : item.titleEn || item.title
              : item.title;

            const hasFormattedAlertPrefix =
              !item.isPlaceholder &&
              (rawHeadline.startsWith('⚠️ ROAD ALERT') || rawHeadline.startsWith('⚠️ AMARAN JALAN'));

            const locationBadge = !item.isPlaceholder
              ? item.locationLabel || item.landmark || item.location || item.corridor || 'Highlands'
              : item.location;

            const normalizedCorridorTag = !item.isPlaceholder
              ? (() => {
                  const raw = String(item.corridor || '').toUpperCase();
                  if (raw.includes('FT59') || raw.includes('TAPAH')) return 'FT59';
                  if (raw.includes('FT185') || raw.includes('SIMPANG') || raw.includes('LOJING')) return 'FT185';
                  if (raw.includes('FT102') || raw.includes('KOYAN')) return 'FT102';
                  return raw === 'GENERAL' || raw === 'LOCAL' ? 'General' : null;
                })()
              : null;

            return (
              <button
                key={`${item.id}-${index}`}
                type="button"
                onClick={() => {
                  if (item.isPlaceholder) {
                    onOpenReportModal();
                  } else if (onSelectHazard) {
                    onSelectHazard(item);
                  }
                }}
                title={
                  item.isPlaceholder
                    ? language === 'bm'
                      ? 'Klik untuk hantar laporan komuniti'
                      : 'Click to submit a community incident report'
                    : language === 'bm'
                    ? 'Klik untuk buka lokasi di peta & ramalan aliran trafik AI'
                    : 'Click to open location on map & AI traffic flow prediction'
                }
                className="group inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-full hover:bg-emerald-500/15 border border-transparent hover:border-emerald-400/40 text-stone-200 transition-all cursor-pointer shrink-0 max-w-[88vw] sm:max-w-none overflow-hidden"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${getSeverityDotClass(
                    item.severity,
                    item.isPlaceholder
                  )}`}
                />
                {normalizedCorridorTag && (
                  <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-white/15 text-[8.5px] font-mono font-black uppercase text-cyan-300 shrink-0">
                    {normalizedCorridorTag}
                  </span>
                )}
                {!item.isPlaceholder && item.verifiedBy === 'admin' && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono font-black uppercase text-emerald-300 shrink-0">
                    <ShieldCheck className="w-2.5 h-2.5" />
                    <span>{language === 'bm' ? 'SAH' : 'VERIFIED'}</span>
                  </span>
                )}
                {!item.isPlaceholder && item.verifiedBy === 'web_search' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono font-black uppercase text-sky-300 shrink-0">
                    <Globe className="w-2.5 h-2.5" />
                    <span className="max-w-[96px] truncate">{item.sourceName || item.source || 'WEB'}</span>
                  </span>
                )}
                {!item.isPlaceholder && item.corridorStatus && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black uppercase shrink-0 border ${
                      item.corridorStatus === 'closed'
                        ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                        : item.corridorStatus === 'diversion' || item.corridorStatus === 'single_lane'
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                        : item.corridorStatus === 'monitored'
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-300'
                        : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                    }`}
                  >
                    {item.corridorStatus === 'diversion'
                      ? language === 'bm' ? 'LENCONGAN' : 'DIVERSION'
                      : item.corridorStatus === 'single_lane'
                      ? language === 'bm' ? '1 LORONG' : '1-LANE'
                      : item.corridorStatus === 'monitored'
                      ? language === 'bm' ? 'DIPANTAU' : 'MONITORED'
                      : item.corridorStatus === 'caution'
                      ? language === 'bm' ? 'WASPADA' : 'CAUTION'
                      : item.corridorStatus === 'closed'
                      ? language === 'bm' ? 'DITUTUP' : 'CLOSED'
                      : 'OPEN'}
                  </span>
                )}
                {!hasFormattedAlertPrefix && (
                  <span className="font-bold text-white group-hover:text-emerald-300 transition-colors shrink-0 max-w-[140px] sm:max-w-none truncate">
                    [{locationBadge}]
                  </span>
                )}
                <span className="text-stone-200 font-medium group-hover:text-white group-hover:underline underline-offset-2 transition-colors truncate">
                  {rawHeadline}
                </span>
                {!item.isPlaceholder && (
                  <span className="hidden xs:inline-flex sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[9.5px] font-mono font-bold text-emerald-300 group-hover:bg-emerald-500/30 shrink-0">
                    <MapPin className="w-2.5 h-2.5" />
                    <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                    <span>{language === 'bm' ? 'Peta & AI' : 'Map & AI'}</span>
                  </span>
                )}
                <span className="text-stone-600 pl-0.5 shrink-0">•</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
