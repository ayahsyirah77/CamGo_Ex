import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Download,
  Printer,
  QrCode,
  ScanLine,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { AR_STAMP_TARGETS, ArStampTarget } from '../config/arTargets';
import {
  CATEGORY_STAMP_THEME,
  VerifiedDirectoryEntry,
  buildVerifiedDirectoryCatalog,
} from '../services/directoryPassportService';
import { ArMarkerCardPreview } from './ArMarkerCardPreview';
import type { Place, VendorListing } from '../types';

type CardSize = 'a5' | 'a4';
type CardMode = 'combo' | 'qr_only';
type BilingualMode = 'both' | 'en' | 'bm';

interface VendorDisplayCardGeneratorProps {
  places?: Place[];
  vendors?: VendorListing[];
  arTargets?: ArStampTarget[];
  language?: 'en' | 'bm';
}

function makeFallbackArTarget(entry: VerifiedDirectoryEntry): ArStampTarget {
  return {
    targetIndex: entry.arTargetIndex ?? 0,
    stampId: entry.directoryId,
    directoryId: entry.directoryId,
    category: entry.category,
    area: entry.area,
    placeName: entry.title,
    placeNameMs: entry.titleBm || entry.title,
    starsReward: 1,
    assetType: 'default_badge',
    assetUrl: '',
    isTestMode: false,
    subtitle: 'Verified Partner AR Stamp',
    accentColor: CATEGORY_STAMP_THEME[entry.category]?.ink || '#10b981',
    badgeLabel: `STAMP ${entry.arTargetIndex ?? 0}`,
  };
}

export const VendorDisplayCardGenerator: React.FC<VendorDisplayCardGeneratorProps> = ({
  places = [],
  vendors = [],
  arTargets = AR_STAMP_TARGETS,
  language = 'en',
}) => {
  const isBm = language === 'bm';

  const catalog = useMemo(
    () => buildVerifiedDirectoryCatalog({ places, vendors, arTargets }),
    [places, vendors, arTargets]
  );

  const [selectedDirId, setSelectedDirId] = useState<string>(catalog[0]?.directoryId || '');
  const [cardSize, setCardSize] = useState<CardSize>('a5');
  const [cardMode, setCardMode] = useState<CardMode>('combo');
  const [bilingualMode, setBilingualMode] = useState<BilingualMode>('both');
  const [customTagline, setCustomTagline] = useState('');
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);

  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedDirId && catalog[0]?.directoryId) {
      setSelectedDirId(catalog[0].directoryId);
    }
  }, [catalog, selectedDirId]);

  const selectedEntry =
    catalog.find((c) => c.directoryId === selectedDirId) || catalog[0] || null;

  const matchedArTarget = useMemo(() => {
    if (!selectedEntry) return null;
    return (
      arTargets.find(
        (t) =>
          !t.isTestMode &&
          (t.directoryId === selectedEntry.directoryId ||
            t.stampId === selectedEntry.directoryId)
      ) || null
    );
  }, [selectedEntry, arTargets]);

  // Auto-switch to QR-only if selected directory is not yet compiled in AR_STAMP_TARGETS
  useEffect(() => {
    if (!matchedArTarget && cardMode === 'combo') {
      setCardMode('qr_only');
    }
  }, [matchedArTarget, cardMode]);

  const entriesToRender = useMemo(() => {
    if (batchEnabled && batchIds.length > 0) {
      return catalog.filter((c) => batchIds.includes(c.directoryId));
    }
    return selectedEntry ? [selectedEntry] : [];
  }, [batchEnabled, batchIds, catalog, selectedEntry]);

  // Generate crisp client-side QR codes using `qrcode` package
  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      const next: Record<string, string> = {};
      for (const entry of entriesToRender) {
        const deepLink = `https://camgo.my/ar-scanner?stamp=${encodeURIComponent(entry.directoryId)}`;
        try {
          next[entry.directoryId] = await QRCode.toDataURL(deepLink, {
            width: 420,
            margin: 2,
            color: { dark: '#063b2d', light: '#ffffff' },
          });
        } catch {
          // ignore
        }
      }
      if (active) setQrMap(next);
    };
    void generateAll();
    return () => {
      active = false;
    };
  }, [entriesToRender]);

  const toggleBatchId = (id: string) => {
    setBatchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHighResPng = async () => {
    if (!selectedEntry) return;
    setExporting(true);
    try {
      const qrDataUrl = qrMap[selectedEntry.directoryId];
      const isA4 = cardSize === 'a4';
      const W = isA4 ? 1240 : 874;
      const H = isA4 ? 1754 : 1240;

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean white outer margin (saves ink & aids camera tracking)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      // Emerald Header Band
      const hdrH = Math.round(H * 0.17);
      ctx.fillStyle = '#063b2d';
      ctx.fillRect(36, 36, W - 72, hdrH);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, W - 72, hdrH);

      ctx.fillStyle = '#f3d87a';
      ctx.font = `bold ${Math.round(W * 0.022)}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('CAMGO.MY · VERIFIED CAMGO PARTNER', W / 2, 36 + Math.round(hdrH * 0.3));

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(W * 0.044)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(selectedEntry.title.slice(0, 30), W / 2, 36 + Math.round(hdrH * 0.65));

      ctx.fillStyle = '#a7f3d0';
      ctx.font = `600 ${Math.round(W * 0.024)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(
        `${selectedEntry.area}, Cameron Highlands`,
        W / 2,
        36 + Math.round(hdrH * 0.86)
      );

      // Draw QR image in center white quiet zone
      const qrSize = Math.round(W * (cardMode === 'combo' && matchedArTarget ? 0.38 : 0.48));
      const qrY = 36 + hdrH + Math.round(H * 0.08);
      if (qrDataUrl) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, (W - qrSize) / 2, qrY, qrSize, qrSize);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = qrDataUrl;
        });
      }

      // Instructions Block
      let cursorY = qrY + qrSize + Math.round(H * 0.07);
      ctx.fillStyle = '#063b2d';
      ctx.font = `800 ${Math.round(W * 0.028)}px ui-sans-serif, system-ui, sans-serif`;
      if (bilingualMode === 'both' || bilingualMode === 'en') {
        ctx.fillText('1. Open camgo.my → AR Scanner', W / 2, cursorY);
        cursorY += Math.round(H * 0.035);
        ctx.fillText('2. Point at AR marker or scan QR code', W / 2, cursorY);
        cursorY += Math.round(H * 0.035);
        ctx.fillText('3. Unlock your Digital Passport stamp!', W / 2, cursorY);
        cursorY += Math.round(H * 0.05);
      }
      if (bilingualMode === 'both' || bilingualMode === 'bm') {
        ctx.fillStyle = '#0f766e';
        ctx.font = `600 ${Math.round(W * 0.023)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillText('Buka camgo.my → AR Scanner → Imbas untuk cop Pasport', W / 2, cursorY);
        cursorY += Math.round(H * 0.04);
      }
      if (customTagline.trim()) {
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${Math.round(W * 0.022)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.fillText(customTagline.trim().slice(0, 60), W / 2, cursorY);
      }

      // Footer
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, H - 108, W - 72, 72);
      ctx.fillStyle = '#063b2d';
      ctx.font = `bold ${Math.round(W * 0.024)}px ui-monospace, monospace`;
      ctx.fillText(
        `${CATEGORY_STAMP_THEME[selectedEntry.category].labelEn.toUpperCase()} · ${selectedEntry.serialPrefix}`,
        W / 2,
        H - 64
      );

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `camgo-partner-card-${selectedEntry.directoryId}-${cardSize}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setExporting(false);
    }
  };

  const groupedCatalog = useMemo(() => {
    const groups: Record<string, VerifiedDirectoryEntry[]> = {
      Attractions: [],
      Farms: [],
      'Cafes, Dining & Markets': [],
      'Homestays & Vendors': [],
    };
    catalog.forEach((entry) => {
      if (entry.category === 'attraction') groups.Attractions.push(entry);
      else if (entry.category === 'farm') groups.Farms.push(entry);
      else if (entry.category === 'dining') groups['Cafes, Dining & Markets'].push(entry);
      else groups['Homestays & Vendors'].push(entry);
    });
    return groups;
  }, [catalog]);

  return (
    <div className="space-y-5 text-white">
      {/* Controls (Hidden when printing) */}
      <div className="no-print space-y-4 rounded-3xl border border-emerald-500/25 bg-stone-950/85 p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white">
              {isBm
                ? 'Cetak Kad Penanda AR & QR Pasport'
                : 'Print AR & QR Passport Cards'}
            </h2>
            <p className="text-xs text-stone-400">
              {isBm
                ? 'Direktori sah sahaja (Tarikan, Ladang, Kafe/Pasar, Inap Desa & Vendor) — tanpa laluan hutan atau flora.'
                : 'Verified directories only (Attractions, Farms, Dining, Markets & Homestays/Vendors).'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              <Printer className="h-4 w-4" />
              <span>
                {batchEnabled && batchIds.length > 0
                  ? `Print Batch (${batchIds.length})`
                  : isBm
                  ? 'Cetak Kad'
                  : 'Print Card'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadHighResPng()}
              disabled={exporting || !selectedEntry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? 'Rendering…' : 'Download PNG (Hi-Res)'}</span>
            </button>
          </div>
        </div>

        {/* MindAR Guardrail Tip Banner */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-950/40 p-3 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            For reliable MindAR tracking: print on <strong>matte paper</strong> (avoid glossy
            lamination that reflects sunlight) and keep a <strong>1 cm white margin</strong> around
            the AR marker.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {/* Directory Selector */}
          <label className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Verified Directory
            </span>
            <select
              value={selectedDirId}
              onChange={(e) => setSelectedDirId(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-stone-900 px-3 py-2 text-xs font-semibold text-white"
            >
              {Object.entries(groupedCatalog).map(([groupName, list]) =>
                list.length > 0 ? (
                  <optgroup key={groupName} label={groupName}>
                    {list.map((entry) => (
                      <option key={entry.directoryId} value={entry.directoryId}>
                        {entry.title}
                        {entry.arTargetIndex !== undefined ? ` [AR #${entry.arTargetIndex}]` : ' [QR]'}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>
          </label>

          {/* Size Toggle */}
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Card Format / Size
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setCardSize('a5')}
                className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                  cardSize === 'a5'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-stone-900 text-stone-300'
                }`}
              >
                A5 Tent
              </button>
              <button
                type="button"
                onClick={() => setCardSize('a4')}
                className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${
                  cardSize === 'a4'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-stone-900 text-stone-300'
                }`}
              >
                A4 Poster
              </button>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Scan Mode
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => matchedArTarget && setCardMode('combo')}
                disabled={!matchedArTarget}
                className={`rounded-xl border px-2 py-2 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
                  cardMode === 'combo'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-stone-900 text-stone-300'
                }`}
              >
                AR + QR Combo
              </button>
              <button
                type="button"
                onClick={() => setCardMode('qr_only')}
                className={`rounded-xl border px-2 py-2 text-[11px] font-bold ${
                  cardMode === 'qr_only'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-stone-900 text-stone-300'
                }`}
              >
                QR Check-In Only
              </button>
            </div>
          </div>

          {/* Bilingual Mode */}
          <div className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Language Display
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(['both', 'en', 'bm'] as BilingualMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBilingualMode(m)}
                  className={`rounded-xl border py-2 text-[11px] font-bold uppercase ${
                    bilingualMode === m
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-stone-900 text-stone-300'
                  }`}
                >
                  {m === 'both' ? 'EN+BM' : m}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={customTagline}
            onChange={(e) => setCustomTagline(e.target.value)}
            placeholder="Optional tagline or Wi-Fi note (e.g. Free Wi-Fi: CamGoFarm)"
            className="flex-1 min-w-[220px] rounded-xl border border-white/15 bg-stone-900 px-3 py-2 text-xs text-white placeholder:text-stone-500"
          />

          <button
            type="button"
            onClick={() => setBatchEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
              batchEnabled
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-stone-900 text-stone-300'
            }`}
          >
            {batchEnabled ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
            <span>Batch Print Selected</span>
          </button>

          {selectedEntry && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold ${
                matchedArTarget
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              }`}
            >
              {matchedArTarget ? (
                <>
                  <ScanLine className="h-3.5 w-3.5" />
                  AR Slot #{matchedArTarget.targetIndex} Linked
                </>
              ) : (
                <>
                  <QrCode className="h-3.5 w-3.5" />
                  QR Check-In Only
                </>
              )}
            </span>
          )}
        </div>

        {batchEnabled && (
          <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-black/30 p-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((entry) => {
              const checked = batchIds.includes(entry.directoryId);
              return (
                <button
                  key={entry.directoryId}
                  type="button"
                  onClick={() => toggleBatchId(entry.directoryId)}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] ${
                    checked
                      ? 'border-emerald-400/60 bg-emerald-500/15 text-white'
                      : 'border-white/5 bg-stone-900/70 text-stone-300'
                  }`}
                >
                  {checked ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 rounded border border-stone-500" />
                  )}
                  <span className="truncate font-semibold">{entry.title}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Print-Accurate Preview Surface */}
      <div ref={previewRef} className="partner-card-print-root flex flex-col items-center gap-6">
        {entriesToRender.map((entry) => {
          const entryArTarget = arTargets.find(
            (t) =>
              !t.isTestMode &&
              (t.directoryId === entry.directoryId || t.stampId === entry.directoryId)
          );
          const showCombo = cardMode === 'combo' && Boolean(entryArTarget);
          const qrImg = qrMap[entry.directoryId];
          const theme = CATEGORY_STAMP_THEME[entry.category];

          return (
            <div
              key={entry.directoryId}
              className={`partner-print-page w-full rounded-2xl border border-stone-300 bg-white p-6 text-slate-900 shadow-2xl ${
                cardSize === 'a4' ? 'max-w-[680px]' : 'max-w-[490px]'
              }`}
            >
              {/* Header */}
              <div className="rounded-2xl border-2 border-[#d4af37] bg-[#063b2d] px-5 py-4 text-center text-white">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/50 bg-black/25 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-[#f3d87a]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>VERIFIED CAMGO PARTNER</span>
                </div>
                <h3 className="mt-2 text-2xl font-black leading-tight text-white">
                  {entry.title}
                </h3>
                <p className="mt-0.5 text-xs font-medium text-emerald-200">
                  {entry.area}, Cameron Highlands
                </p>
              </div>

              {/* Primary Scan Zone (Clean white quiet border for camera tracking) */}
              <div
                className={`my-5 grid gap-4 ${
                  showCombo ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {showCombo && (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
                    <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#063b2d]">
                      AR Marker · Slot #{entryArTarget?.targetIndex}
                    </div>
                    <div className="w-full max-w-[200px] bg-white p-1">
                      <ArMarkerCardPreview
                        card={entryArTarget || makeFallbackArTarget(entry)}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3">
                  <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#063b2d]">
                    {showCombo ? 'Fallback QR Check-In' : 'QR Passport Check-In'}
                  </div>
                  {qrImg ? (
                    <img
                      src={qrImg}
                      alt={`QR Check-in for ${entry.title}`}
                      className="h-44 w-44 object-contain"
                    />
                  ) : (
                    <div className="flex h-44 w-44 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-500">
                      Generating QR…
                    </div>
                  )}
                  <span className="mt-1 font-mono text-[9px] text-slate-500">
                    camgo.my/ar-scanner?stamp={entry.directoryId}
                  </span>
                </div>
              </div>

              {/* Step-by-Step Instructions */}
              <div className="space-y-2 rounded-xl border border-emerald-900/15 bg-emerald-50/60 p-3.5 text-center text-xs text-[#063b2d]">
                {(bilingualMode === 'both' || bilingualMode === 'en') && (
                  <div className="font-bold">
                    1. Open <strong>camgo.my</strong> → AR Scanner · 2. Point at marker or scan QR ·
                    3. Unlock your Digital Passport stamp automatically!
                  </div>
                )}
                {(bilingualMode === 'both' || bilingualMode === 'bm') && (
                  <div className="text-[11px] font-semibold text-teal-900">
                    1. Buka <strong>camgo.my</strong> &amp; pilih AR Scanner · 2. Halakan kamera ke
                    penanda atau imbas kod QR · 3. Dapatkan cop Pasport Digital anda secara automatik!
                  </div>
                )}
                {customTagline.trim() && (
                  <div className="border-t border-emerald-900/10 pt-2 text-[11px] font-bold text-slate-700">
                    {customTagline.trim()}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#d4af37] pt-3 font-mono text-[10px] font-bold text-[#063b2d]">
                <span className="uppercase">{theme.labelEn}</span>
                <span>{entry.serialPrefix}</span>
                <span>camgo.my</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
