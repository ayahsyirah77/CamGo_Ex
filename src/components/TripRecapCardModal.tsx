import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Crown,
  Download,
  MapPin,
  Receipt,
  Route,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  HighlandExpenseCategory,
  Language,
  PassportCloudState,
  TripCapsule,
} from '../types';
import {
  HIGHLAND_EXPENSE_CATEGORIES,
  PASSPORT_STAMP_CATALOG,
  computeExplorerRank,
  computeTripDays,
} from '../services/tripJournalService';

interface TripRecapCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripCapsule;
  passportState: PassportCloudState;
  language: Language;
}

const CATEGORY_COLORS: Record<HighlandExpenseCategory, { bar: string; hex: string; text: string }> = {
  'Fuel & Toll': { bar: 'bg-sky-500', hex: '#0ea5e9', text: 'text-sky-300' },
  Accommodation: { bar: 'bg-indigo-500', hex: '#6366f1', text: 'text-indigo-300' },
  'Food & Steamboat': { bar: 'bg-amber-500', hex: '#f59e0b', text: 'text-amber-300' },
  'Farm & Attraction Tickets': { bar: 'bg-emerald-500', hex: '#10b981', text: 'text-emerald-300' },
  'Taxi & Transport': { bar: 'bg-cyan-500', hex: '#06b6d4', text: 'text-cyan-300' },
  'Produce & Souvenirs': { bar: 'bg-rose-500', hex: '#f43f5e', text: 'text-rose-300' },
};

export const TripRecapCardModal: React.FC<TripRecapCardModalProps> = ({
  isOpen,
  onClose,
  trip,
  passportState,
  language,
}) => {
  const isBm = language === 'bm';
  const [downloadNotice, setDownloadNotice] = useState('');

  const rank = useMemo(
    () => computeExplorerRank(passportState.totalCollected),
    [passportState.totalCollected]
  );
  const isLegendGold = rank.id === 'cameron_legend';
  const days = useMemo(() => computeTripDays(trip.startDate, trip.endDate), [trip.startDate, trip.endDate]);

  const financialStats = useMemo(() => {
    const totals: Record<HighlandExpenseCategory, number> = {
      'Fuel & Toll': 0,
      Accommodation: 0,
      'Food & Steamboat': 0,
      'Farm & Attraction Tickets': 0,
      'Taxi & Transport': 0,
      'Produce & Souvenirs': 0,
    };
    let grandTotal = 0;
    for (const exp of trip.expenses || []) {
      const amt = Math.max(0, Number(exp.amountRm) || 0);
      if (totals[exp.category] !== undefined) {
        totals[exp.category] += amt;
      }
      grandTotal += amt;
    }
    const pax = Math.max(1, Number(trip.paxCount) || 1);
    const perPerson = grandTotal / pax;
    const rows = HIGHLAND_EXPENSE_CATEGORIES.map((cat) => ({
      category: cat,
      amount: totals[cat],
      pct: grandTotal > 0 ? Math.round((totals[cat] / grandTotal) * 100) : 0,
    })).filter((r) => r.amount > 0);

    return { grandTotal, perPerson, pax, rows, totals };
  }, [trip.expenses, trip.paxCount]);

  const earnedStamps = useMemo(() => {
    const tripStampSet = new Set(trip.stampsEarnedIds || []);
    const fromStops = trip.stops
      .filter((s) => s.checkedInAt && s.stampId)
      .map((s) => s.stampId as string);
    fromStops.forEach((id) => tripStampSet.add(id));

    return PASSPORT_STAMP_CATALOG.filter(
      (cat) => tripStampSet.has(cat.id) || Boolean(passportState.stamps[cat.id])
    ).slice(0, 8);
  }, [trip.stampsEarnedIds, trip.stops, passportState.stamps]);

  const visitedStops = useMemo(() => {
    const checked = trip.stops.filter((s) => Boolean(s.checkedInAt));
    return checked.length > 0 ? checked : trip.stops;
  }, [trip.stops]);

  const whatsappUrl = useMemo(() => {
    const routeLine = visitedStops
      .slice(0, 6)
      .map((s) => `${s.checkedInAt ? '✓' : '•'} ${s.title}`)
      .join('\n');
    const breakdownLine =
      financialStats.rows.length > 0
        ? financialStats.rows
            .map((r) => `• ${r.category}: RM ${r.amount.toFixed(2)}`)
            .join('\n')
        : '• No expenses logged yet';

    const msg = [
      `*CamGo Highland Trip Recap — ${trip.title}*`,
      `${days}D (${trip.startDate} → ${trip.endDate}) · ${trip.township} · ${trip.paxCount} Pax (${trip.travelTier})`,
      `Explorer Rank: ${rank.titleEn} (${passportState.totalCollected} Stamps)`,
      '',
      `*Total Spend:* RM ${financialStats.grandTotal.toFixed(2)}`,
      `*Per-Person Split (${financialStats.pax} Pax):* RM ${financialStats.perPerson.toFixed(2)} / person`,
      '',
      `*Expense Breakdown:*\n${breakdownLine}`,
      '',
      routeLine ? `*Visited Route:*\n${routeLine}` : '',
      '',
      'Planned & tracked on camgo.my',
    ]
      .filter(Boolean)
      .join('\n');

    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [trip, days, rank.titleEn, passportState.totalCollected, financialStats, visitedStops]);

  const handleSaveSummaryImage = () => {
    try {
      const width = 960;
      const height = 1280;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Backdrop gradient
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      if (isLegendGold) {
        bgGrad.addColorStop(0, '#0c0b07');
        bgGrad.addColorStop(0.5, '#12100a');
        bgGrad.addColorStop(1, '#07120e');
      } else {
        bgGrad.addColorStop(0, '#07110e');
        bgGrad.addColorStop(0.55, '#0b1615');
        bgGrad.addColorStop(1, '#06090e');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Outer border frame (Royal Gold for Cameron Highlands Legend)
      ctx.strokeStyle = isLegendGold ? '#f59e0b' : '#10b981';
      ctx.lineWidth = isLegendGold ? 10 : 6;
      ctx.strokeRect(24, 24, width - 48, height - 48);

      if (isLegendGold) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(40, 40, width - 80, height - 80);
      }

      // Header badge & brand
      ctx.fillStyle = isLegendGold ? '#fbbf24' : '#34d399';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('CAMGO · CAMERON HIGHLANDS TRIP RECAP', 64, 96);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText(trip.title.slice(0, 32), 64, 158);

      ctx.fillStyle = '#9ca3af';
      ctx.font = '24px monospace';
      ctx.fillText(
        `${days}D · ${trip.startDate} to ${trip.endDate} · ${trip.township} · ${trip.travelTier}`,
        64,
        204
      );

      // Financial KPI Card
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(64, 236, width - 128, 170);
      ctx.strokeStyle = isLegendGold ? 'rgba(251, 191, 36, 0.4)' : 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(64, 236, width - 128, 170);

      ctx.fillStyle = '#9ca3af';
      ctx.font = 'bold 20px monospace';
      ctx.fillText('TOTAL TRIP SPEND', 96, 282);
      ctx.fillText(`PER-PERSON SPLIT (${financialStats.pax} PAX)`, 510, 282);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px monospace';
      ctx.fillText(`RM ${financialStats.grandTotal.toFixed(2)}`, 96, 355);

      ctx.fillStyle = isLegendGold ? '#fbbf24' : '#34d399';
      ctx.fillText(`RM ${financialStats.perPerson.toFixed(2)}`, 510, 355);

      // Category Bar
      let barX = 64;
      const barY = 442;
      const barW = width - 128;
      const barH = 26;
      if (financialStats.grandTotal > 0) {
        for (const row of financialStats.rows) {
          const segW = Math.max(8, (row.amount / financialStats.grandTotal) * barW);
          ctx.fillStyle = CATEGORY_COLORS[row.category]?.hex || '#10b981';
          ctx.fillRect(barX, barY, segW, barH);
          barX += segW;
        }
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(barX, barY, barW, barH);
      }

      // Expense category legend rows
      let legY = 508;
      ctx.font = '22px sans-serif';
      for (const row of financialStats.rows.slice(0, 6)) {
        ctx.fillStyle = CATEGORY_COLORS[row.category]?.hex || '#10b981';
        ctx.fillRect(64, legY - 16, 18, 18);
        ctx.fillStyle = '#e5e7eb';
        ctx.fillText(`${row.category}`, 96, legY);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px monospace';
        ctx.fillText(`RM ${row.amount.toFixed(2)} (${row.pct}%)`, 590, legY);
        ctx.font = '22px sans-serif';
        legY += 40;
      }

      // Visited Route Section
      let routeY = 770;
      ctx.fillStyle = isLegendGold ? '#fbbf24' : '#34d399';
      ctx.font = 'bold 24px monospace';
      ctx.fillText('VISITED HIGHLAND ROUTE', 64, routeY);
      routeY += 42;

      for (const stop of visitedStops.slice(0, 6)) {
        ctx.fillStyle = stop.checkedInAt ? '#10b981' : '#64748b';
        ctx.beginPath();
        ctx.arc(76, routeY - 7, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(stop.title.slice(0, 38), 100, routeY);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '20px monospace';
        ctx.fillText(`Day ${stop.dayNumber} · ${stop.township}`, 640, routeY);
        routeY += 44;
      }

      // Explorer Rank Footer
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(64, 1080, width - 128, 130);
      ctx.fillStyle = isLegendGold ? '#fbbf24' : '#34d399';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(
        `${isLegendGold ? 'ROYAL GOLD · ' : ''}${rank.titleEn.toUpperCase()}`,
        96,
        1134
      );
      ctx.fillStyle = '#d1d5db';
      ctx.font = '22px monospace';
      ctx.fillText(
        `${passportState.totalCollected} Explorer Stamps Collected · camgo.my`,
        96,
        1178
      );

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `camgo-trip-recap-${trip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setDownloadNotice(isBm ? 'Imej ringkasan dimuat turun!' : 'Recap PNG saved!');
      setTimeout(() => setDownloadNotice(''), 3000);
    } catch {
      setDownloadNotice(isBm ? 'Gagal menjana imej PNG.' : 'Unable to export PNG here.');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isBm ? 'Kad Ringkasan & Pecahan Perbelanjaan' : 'Trip Recap & Expense Split Card'}
      className="fixed inset-0 z-[145] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        className={`relative w-full max-w-2xl rounded-3xl p-4 sm:p-6 shadow-2xl border overflow-hidden my-auto ${
          isLegendGold
            ? 'bg-gradient-to-br from-[#120e05] via-stone-950 to-[#08120e] border-amber-400 ring-2 ring-amber-400/50'
            : 'bg-gradient-to-br from-emerald-950/60 via-stone-950 to-slate-950 border-emerald-500/40'
        }`}
      >
        {/* Top bar */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-md text-[10px] font-mono font-extrabold uppercase tracking-wider border flex items-center gap-1 ${
                  isLegendGold
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                }`}
              >
                {isLegendGold ? <Crown className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                <span>
                  {isLegendGold
                    ? 'Cameron Highlands Legend Frame'
                    : isBm
                    ? 'Ringkasan Perjalanan CamGo'
                    : 'CamGo Trip Recap Card'}
                </span>
              </span>
              <span className="text-[11px] font-mono text-stone-400">
                {days}D · {trip.township} · {trip.travelTier}
              </span>
            </div>
            <h3 className="no-mobile-clamp text-lg sm:text-2xl font-heading font-extrabold text-white mt-2 leading-snug whitespace-normal break-words">
              {trip.title}
            </h3>
            <p className="text-xs font-mono text-stone-400 mt-0.5">
              {trip.startDate} → {trip.endDate} · {financialStats.pax} Pax
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Trip Recap"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Spend & Split Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          <div className="rounded-2xl bg-stone-900/90 border border-white/10 p-4">
            <div className="text-[11px] font-mono uppercase text-stone-400 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isBm ? 'Jumlah Perbelanjaan' : 'Total Trip Spend'}</span>
            </div>
            <div className="text-3xl font-heading font-extrabold text-white tabular-nums mt-1">
              RM {financialStats.grandTotal.toFixed(2)}
            </div>
            <div className="text-[11px] text-stone-400 mt-1">
              {(trip.expenses || []).length} {isBm ? 'rekod resit / transaksi' : 'logged expense entries'}
            </div>
          </div>

          <div
            className={`rounded-2xl p-4 border ${
              isLegendGold
                ? 'bg-amber-500/10 border-amber-400/40'
                : 'bg-emerald-500/10 border-emerald-500/35'
            }`}
          >
            <div className="text-[11px] font-mono uppercase text-stone-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {isBm ? `Pecahan Seorang (${financialStats.pax} Pax)` : `Per-Person Split (${financialStats.pax} Pax)`}
              </span>
            </div>
            <div
              className={`text-3xl font-heading font-extrabold tabular-nums mt-1 ${
                isLegendGold ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              RM {financialStats.perPerson.toFixed(2)}
            </div>
            <div className="text-[11px] text-stone-300 mt-1">
              {isBm ? 'Dibahagi sama rata antara pengembara' : 'Split evenly across group members'}
            </div>
          </div>
        </div>

        {/* Category Breakdown Bar */}
        <div className="rounded-2xl bg-stone-900/80 border border-white/10 p-4 mt-4 space-y-3">
          <div className="text-xs font-bold text-white flex items-center justify-between">
            <span>{isBm ? 'Pecahan Kategori Perbelanjaan' : 'Category Expense Breakdown'}</span>
            <span className="text-[11px] font-mono text-stone-400">MYR (RM)</span>
          </div>

          <div className="h-3 w-full rounded-full overflow-hidden bg-stone-800 flex">
            {financialStats.rows.length > 0 ? (
              financialStats.rows.map((r) => (
                <div
                  key={r.category}
                  style={{ width: `${Math.max(4, r.pct)}%` }}
                  className={`${CATEGORY_COLORS[r.category].bar} h-full`}
                  title={`${r.category}: RM ${r.amount.toFixed(2)}`}
                />
              ))
            ) : (
              <div className="w-full h-full bg-stone-800" />
            )}
          </div>

          {financialStats.rows.length === 0 ? (
            <p className="text-xs text-stone-400">
              {isBm ? 'Tiada perbelanjaan direkodkan untuk perjalanan ini lagi.' : 'No expenses logged for this trip yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {financialStats.rows.map((row) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between text-xs bg-stone-950/70 rounded-xl px-3 py-2 border border-white/5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${CATEGORY_COLORS[row.category].bar}`} />
                    <span className="text-stone-200 truncate">{row.category}</span>
                  </div>
                  <span className="font-mono font-bold text-white tabular-nums shrink-0 ml-2">
                    RM {row.amount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Route & Stamps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          <div className="rounded-2xl bg-stone-900/80 border border-white/10 p-4 space-y-2">
            <div className="text-xs font-bold text-white flex items-center gap-1.5">
              <Route className="w-4 h-4 text-emerald-400" />
              <span>{isBm ? 'Laluan Hentian' : 'Visited Route'}</span>
            </div>
            {visitedStops.length === 0 ? (
              <p className="text-xs text-stone-400">
                {isBm ? 'Tiada hentian dijadualkan.' : 'No route stops added yet.'}
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {visitedStops.map((stop) => (
                  <li key={stop.id} className="flex items-center gap-2 text-xs">
                    {stop.checkedInAt ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                    )}
                    <span className="text-stone-200 truncate flex-1">{stop.title}</span>
                    <span className="text-[10px] font-mono text-stone-500 shrink-0">D{stop.dayNumber}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl bg-stone-900/80 border border-white/10 p-4 space-y-2">
            <div className="text-xs font-bold text-white flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Award className={`w-4 h-4 ${isLegendGold ? 'text-amber-300' : 'text-amber-400'}`} />
                <span>{isBm ? 'Pangkat & Cop Pasport' : 'Explorer Rank & Stamps'}</span>
              </span>
              <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                {passportState.totalCollected} {isBm ? 'Cop' : 'Stamps'}
              </span>
            </div>
            <div className="text-xs font-extrabold text-emerald-300">
              {isBm ? rank.titleBm : rank.titleEn}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {earnedStamps.length === 0 ? (
                <span className="text-[11px] text-stone-500">
                  {isBm ? 'Daftar masuk di mana-mana lokasi untuk mengumpul cop.' : 'Check in at a stop to collect your first stamp.'}
                </span>
              ) : (
                earnedStamps.map((st) => (
                  <span
                    key={st.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-200 font-semibold"
                  >
                    <Check className="w-2.5 h-2.5" />
                    {st.title}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Share & Download Actions */}
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
          {downloadNotice ? (
            <span className="text-xs font-bold text-emerald-300">{downloadNotice}</span>
          ) : (
            <span className="text-[11px] font-mono text-stone-400">camgo.my · Offline Recap Generator</span>
          )}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleSaveSummaryImage}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>{isBm ? 'Simpan Imej Ringkasan' : 'Save Summary Image'}</span>
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>{isBm ? 'Kongsi ke WhatsApp' : 'Share to WhatsApp'}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
