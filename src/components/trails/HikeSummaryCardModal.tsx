import React, { useEffect, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { Language } from '../../types';
import { TrailMudRiskResult } from '../../utils/trailRisk';

export interface HikeSummaryCardData {
  trailName: string;
  distanceKm: string;
  elapsedLabel: string;
  maxElevationM: number;
  completionDateLabel: string;
  risk: TrailMudRiskResult;
  breadcrumbs: Array<{ lat: number; lng: number }>;
}

export interface HikeSummaryCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: HikeSummaryCardData | null;
  language: Language;
}

type CardAspect = 'story' | 'square';

function drawSummaryCanvas(
  canvas: HTMLCanvasElement,
  data: HikeSummaryCardData,
  aspect: CardAspect,
  isBm: boolean
): void {
  const width = 1080;
  const height = aspect === 'story' ? 1920 : 1080;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep highland emerald gradient background
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#04120e');
  bg.addColorStop(0.55, '#072219');
  bg.addColorStop(1, '#020a07');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle topographic ring accents
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 5; i++) {
    ctx.beginPath();
    ctx.ellipse(width * 0.85, height * 0.14, i * 110, i * 75, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  const pad = 76;
  // Top Eyebrow
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    isBm ? 'RINGKASAN PENDAKIAN CAMGO' : 'CAMGO HIKE SUMMARY',
    pad,
    aspect === 'story' ? 130 : 96
  );

  // Trail Name
  ctx.fillStyle = '#ffffff';
  ctx.font = aspect === 'story' ? 'bold 64px system-ui, sans-serif' : 'bold 52px system-ui, sans-serif';
  const maxTitleWidth = width - pad * 2;
  const words = data.trailName.split(' ');
  let line = '';
  let y = aspect === 'story' ? 225 : 172;
  const lineH = aspect === 'story' ? 76 : 62;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxTitleWidth && line) {
      ctx.fillText(line, pad, y);
      line = w;
      y += lineH;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, pad, y);
    y += lineH;
  }

  // Date & Risk Badge
  ctx.fillStyle = 'rgba(209, 250, 229, 0.72)';
  ctx.font = '600 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(data.completionDateLabel, pad, y + 6);

  const badgeColor =
    data.risk.tier === 'HIGH'
      ? '#f43f5e'
      : data.risk.tier === 'CAUTION'
      ? '#f59e0b'
      : '#10b981';
  const badgeText = isBm ? data.risk.shortLabelBm : data.risk.shortLabelEn;
  const badgeY = y + 36;
  ctx.font = 'bold 24px ui-monospace, SFMono-Regular, monospace';
  const badgeW = ctx.measureText(badgeText).width + 44;
  ctx.fillStyle = `${badgeColor}33`;
  ctx.strokeStyle = badgeColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(pad, badgeY, badgeW, 48, 24);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(badgeText, pad + 22, badgeY + 33);

  // Breadcrumb Route Box
  const routeTop = aspect === 'story' ? badgeY + 120 : badgeY + 86;
  const routeH = aspect === 'story' ? 680 : 340;
  const routeW = width - pad * 2;
  ctx.fillStyle = 'rgba(12, 31, 26, 0.85)';
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, routeTop, routeW, routeH, 36);
  ctx.fill();
  ctx.stroke();

  // Draw normalized GPS breadcrumb path (or decorative ridge path if <2 points)
  const pts = data.breadcrumbs.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
  const innerPad = 68;
  const drawW = routeW - innerPad * 2;
  const drawH = routeH - innerPad * 2;

  if (pts.length >= 2) {
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(0.0005, maxLat - minLat);
    const lngSpan = Math.max(0.0005, maxLng - minLng);

    const mapped = pts.map((p) => ({
      x: pad + innerPad + ((p.lng - minLng) / lngSpan) * drawW,
      y: routeTop + innerPad + (1 - (p.lat - minLat) / latSpan) * drawH,
    }));

    ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    mapped.forEach((m, i) => (i === 0 ? ctx.moveTo(m.x, m.y) : ctx.lineTo(m.x, m.y)));
    ctx.stroke();

    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 7;
    ctx.beginPath();
    mapped.forEach((m, i) => (i === 0 ? ctx.moveTo(m.x, m.y) : ctx.lineTo(m.x, m.y)));
    ctx.stroke();

    // Start & Finish dots
    const first = mapped[0];
    const last = mapped[mapped.length - 1];
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(first.x, first.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(last.x, last.y, 14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Minimalist ridge silhouette line
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const midY = routeTop + routeH * 0.65;
    ctx.moveTo(pad + innerPad, midY + 40);
    ctx.quadraticCurveTo(
      pad + routeW * 0.3,
      midY - 90,
      pad + routeW * 0.55,
      midY - 120
    );
    ctx.quadraticCurveTo(
      pad + routeW * 0.78,
      midY - 150,
      pad + routeW - innerPad,
      midY - 30
    );
    ctx.stroke();
  }

  // Stats Grid (Distance, Elapsed Time, Max Elevation)
  const statsTop = routeTop + routeH + (aspect === 'story' ? 84 : 48);
  const cellGap = 24;
  const cellW = (routeW - cellGap * 2) / 3;
  const cellH = aspect === 'story' ? 190 : 152;
  const statItems = [
    { label: isBm ? 'JARAK' : 'DISTANCE', value: `${data.distanceKm} km` },
    { label: isBm ? 'MASA' : 'ELAPSED', value: data.elapsedLabel },
    { label: isBm ? 'PUNCAK' : 'MAX ELEV', value: `${data.maxElevationM}m` },
  ];

  statItems.forEach((item, idx) => {
    const cx = pad + idx * (cellW + cellGap);
    ctx.fillStyle = 'rgba(12, 31, 26, 0.9)';
    ctx.strokeStyle = 'rgba(26, 58, 49, 1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx, statsTop, cellW, cellH, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#6ee7b7';
    ctx.font = 'bold 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(item.label, cx + 26, statsTop + 56);

    ctx.fillStyle = '#ffffff';
    ctx.font = aspect === 'story' ? 'bold 48px system-ui, sans-serif' : 'bold 42px system-ui, sans-serif';
    ctx.fillText(item.value, cx + 26, statsTop + (aspect === 'story' ? 132 : 112));
  });

  // Footer Branding
  ctx.fillStyle = 'rgba(209, 250, 229, 0.68)';
  ctx.font = 'bold 30px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('camgo.my • Highland Trails', width / 2, height - (aspect === 'story' ? 110 : 54));
  ctx.textAlign = 'left';
}

export const HikeSummaryCardModal: React.FC<HikeSummaryCardModalProps> = ({
  isOpen,
  onClose,
  data,
  language,
}) => {
  const isBm = language === 'bm';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [aspect, setAspect] = useState<CardAspect>('story');
  const [shareNote, setShareNote] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !data || !canvasRef.current) return;
    drawSummaryCanvas(canvasRef.current, data, aspect, isBm);
  }, [isOpen, data, aspect, isBm]);

  if (!isOpen || !data) return null;

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `camgo-hike-${aspect}.png`;
    a.click();
  };

  const handleShare = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current?.toBlob(resolve, 'image/png')
      );
      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], `camgo-hike-${aspect}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: `${data.trailName} — CamGo`,
            text: `${data.trailName} • ${data.distanceKm} km • ${data.elapsedLabel} | camgo.my`,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: `${data.trailName} — CamGo`,
          text: `${data.trailName} • ${data.distanceKm} km • ${data.elapsedLabel} | camgo.my`,
        });
        return;
      }
      handleDownload();
      setShareNote(isBm ? 'Dimuat turun sebagai PNG.' : 'Saved as PNG to share.');
      window.setTimeout(() => setShareNote(null), 2400);
    } catch {
      // User cancelled share
    }
  };

  return (
    <div className="fixed inset-0 z-[270] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-[#081713] border border-emerald-500/45 p-4 space-y-3 shadow-2xl my-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono uppercase font-bold tracking-widest text-emerald-400">
              {isBm ? 'Kad Ringkasan Pendakian' : 'Shareable Summary Card'}
            </div>
            <h3 className="text-sm font-black text-white truncate">{data.trailName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-stone-300 cursor-pointer"
            aria-label="Close summary card"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Aspect Toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0c1f1a] border border-[#1a3a31]">
          <button
            type="button"
            onClick={() => setAspect('story')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              aspect === 'story' ? 'bg-emerald-600 text-white' : 'text-emerald-100/65'
            }`}
          >
            9:16 Story (1080×1920)
          </button>
          <button
            type="button"
            onClick={() => setAspect('square')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              aspect === 'square' ? 'bg-emerald-600 text-white' : 'text-emerald-100/65'
            }`}
          >
            1:1 Post (1080×1080)
          </button>
        </div>

        {/* Canvas Preview */}
        <div className="rounded-2xl overflow-hidden bg-black/50 border border-[#1a3a31] flex items-center justify-center max-h-[52vh]">
          <canvas
            ref={canvasRef}
            className={`w-auto max-w-full ${
              aspect === 'story' ? 'max-h-[50vh]' : 'max-h-[42vh]'
            }`}
          />
        </div>

        {shareNote && (
          <div className="text-[11px] text-center font-mono text-emerald-300">{shareNote}</div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="flex-1 h-11 rounded-xl bg-[#0c1f1a] hover:bg-[#102923] border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isBm ? 'Muat Turun PNG' : 'Download PNG'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex-1 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Share2 className="w-4 h-4" />
            <span>{isBm ? 'Kongsi Kad' : 'Share'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
