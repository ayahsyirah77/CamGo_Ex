import React, { useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Download,
  MapPin,
  QrCode,
  ScanLine,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CATEGORY_STAMP_THEME,
  DirectoryStamp,
} from '../services/directoryPassportService';

export const ORGANIC_ANGLES = [-7, 4, -3, 6, -5, 3];

export function getVerificationBadgeText(
  source: DirectoryStamp['verifiedBy'],
  isBm: boolean
): string {
  switch (source) {
    case 'ar_marker_scan':
      return isBm ? 'Disahkan Penanda AR' : 'AR Marker Verified';
    case 'vendor_qr':
      return isBm ? 'QR Vendor Sah' : 'Vendor QR';
    case 'ticket_scan':
      return isBm ? 'Imbasan Tiket' : 'Ticket Scan';
    default:
      return isBm ? 'Daftar Masuk GPS' : 'GPS Check-In';
  }
}

interface DirectoryInkStampSvgProps {
  stamp: DirectoryStamp;
  size?: number;
  className?: string;
}

export const DirectoryInkStampSvg: React.FC<DirectoryInkStampSvgProps> = ({
  stamp,
  size = 112,
  className = '',
}) => {
  const theme = CATEGORY_STAMP_THEME[stamp.category] || CATEGORY_STAMP_THEME.attraction;
  const dateLabel = new Date(stamp.stampedAt).toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
  const shortTitle =
    stamp.title.length > 18 ? `${stamp.title.slice(0, 17).trim()}…` : stamp.title;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={`select-none ${className}`}
      role="img"
      aria-label={`${stamp.title} verified ink stamp`}
    >
      {theme.shape === 'circle' && (
        <>
          <circle
            cx="60"
            cy="60"
            r="53"
            fill={`${theme.ink}18`}
            stroke={theme.ink}
            strokeWidth="3"
          />
          <circle
            cx="60"
            cy="60"
            r="46"
            fill="none"
            stroke={theme.ink}
            strokeWidth="1.2"
            strokeDasharray="4 2.5"
          />
        </>
      )}

      {theme.shape === 'hexagon' && (
        <>
          <polygon
            points="60,7 107,33.5 107,86.5 60,113 13,86.5 13,33.5"
            fill={`${theme.ink}18`}
            stroke={theme.ink}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <polygon
            points="60,15 100,37.5 100,82.5 60,105 20,82.5 20,37.5"
            fill="none"
            stroke={theme.ink}
            strokeWidth="1.2"
            strokeDasharray="4 2.5"
          />
        </>
      )}

      {theme.shape === 'rect' && (
        <>
          <rect
            x="8"
            y="20"
            width="104"
            height="80"
            rx="10"
            fill={`${theme.ink}18`}
            stroke={theme.ink}
            strokeWidth="3"
          />
          <rect
            x="14"
            y="26"
            width="92"
            height="68"
            rx="6"
            fill="none"
            stroke={theme.ink}
            strokeWidth="1.2"
            strokeDasharray="4 2.5"
          />
        </>
      )}

      <text
        x="60"
        y={theme.shape === 'rect' ? 40 : 34}
        textAnchor="middle"
        fill={theme.ink}
        fontSize="7.2"
        fontWeight="800"
        letterSpacing="1.2"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        CAMGO VERIFIED
      </text>

      <line
        x1={theme.shape === 'rect' ? 24 : 26}
        y1={theme.shape === 'rect' ? 46 : 42}
        x2={theme.shape === 'rect' ? 96 : 94}
        y2={theme.shape === 'rect' ? 46 : 42}
        stroke={theme.ink}
        strokeWidth="1"
        strokeOpacity="0.6"
      />

      <text
        x="60"
        y="60"
        textAnchor="middle"
        fill={theme.ink}
        fontSize="9.2"
        fontWeight="900"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {shortTitle}
      </text>

      <text
        x="60"
        y="73"
        textAnchor="middle"
        fill={theme.ink}
        fontSize="7.2"
        fontWeight="700"
        opacity="0.9"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {stamp.area.slice(0, 18).toUpperCase()}
      </text>

      <line
        x1={theme.shape === 'rect' ? 24 : 26}
        y1="80"
        x2={theme.shape === 'rect' ? 96 : 94}
        y2="80"
        stroke={theme.ink}
        strokeWidth="1"
        strokeOpacity="0.6"
      />

      <text
        x="60"
        y={theme.shape === 'rect' ? 90 : 92}
        textAnchor="middle"
        fill={theme.ink}
        fontSize="7.5"
        fontWeight="800"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {dateLabel.toUpperCase()}
      </text>
    </svg>
  );
};

async function renderShareBadgeCanvasBlob(
  stamp: DirectoryStamp,
  travelerName: string
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const theme = CATEGORY_STAMP_THEME[stamp.category] || CATEGORY_STAMP_THEME.attraction;

  // Deep emerald leather backdrop
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#063b2d');
  grad.addColorStop(1, '#04241c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Gold foil outer & inner border
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 10;
  ctx.strokeRect(48, 48, size - 96, size - 96);
  ctx.lineWidth = 2;
  ctx.strokeRect(68, 68, size - 136, size - 136);

  // Top Header
  ctx.fillStyle = '#f3d87a';
  ctx.font = 'bold 30px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CAMGO HIGHLANDS DIGITAL PASSPORT', size / 2, 150);

  // Seal circle
  ctx.save();
  ctx.translate(size / 2, 460);
  ctx.rotate((-5 * Math.PI) / 180);
  ctx.fillStyle = `${theme.ink}28`;
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(0, 0, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.setLineDash([14, 10]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 182, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = theme.ink;
  ctx.font = '900 28px ui-monospace, monospace';
  ctx.fillText('CERTIFIED BY CAMGO', 0, -90);

  ctx.font = '900 40px ui-sans-serif, system-ui, sans-serif';
  const titleWords = stamp.title.slice(0, 24);
  ctx.fillText(titleWords, 0, 10);

  ctx.font = 'bold 26px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(stamp.area.toUpperCase(), 0, 62);

  ctx.font = 'bold 24px ui-monospace, monospace';
  ctx.fillText(
    new Date(stamp.stampedAt).toLocaleDateString('en-MY', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    0,
    118
  );
  ctx.restore();

  // Details Footer
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(stamp.title.slice(0, 32), size / 2, 765);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '600 28px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(`${theme.labelEn} · ${stamp.area}`, size / 2, 818);

  ctx.fillStyle = '#f3d87a';
  ctx.font = 'bold 26px ui-monospace, monospace';
  ctx.fillText(`SERIAL: ${stamp.serialCode}`, size / 2, 882);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 24px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(`Certified Traveler: ${travelerName} · camgo.my`, size / 2, 955);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

interface StampCertificateModalProps {
  stamp: DirectoryStamp | null;
  travelerName: string;
  isBm: boolean;
  onClose: () => void;
}

export const StampCertificateModal: React.FC<StampCertificateModalProps> = ({
  stamp,
  travelerName,
  isBm,
  onClose,
}) => {
  const [sharing, setSharing] = useState(false);
  const [sharedOk, setSharedOk] = useState(false);

  if (!stamp) return null;

  const theme = CATEGORY_STAMP_THEME[stamp.category] || CATEGORY_STAMP_THEME.attraction;
  const formattedDate = new Date(stamp.stampedAt).toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleShareCard = async () => {
    setSharing(true);
    try {
      const blob = await renderShareBadgeCanvasBlob(stamp, travelerName);
      if (!blob) return;
      const fileName = `camgo-stamp-${stamp.serialCode.toLowerCase()}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          title: `CamGo Certified Stamp — ${stamp.title}`,
          text: `Certified at ${stamp.title} (${stamp.area}) via CamGo Digital Passport!`,
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setSharedOk(true);
      window.setTimeout(() => setSharedOk(false), 2500);
    } catch {
      // User cancelled share sheet
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1250] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#063b2d] to-[#04241c] p-5 text-white shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isBm ? 'DISAHKAN OLEH CAMGO' : 'CERTIFIED BY CAMGO'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isBm ? 'Tutup' : 'Close'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-stone-200 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="my-2 flex flex-col items-center justify-center rounded-2xl border border-amber-300/20 bg-black/25 py-5">
          <div className="animate-stamp-drop">
            <DirectoryInkStampSvg stamp={stamp} size={150} />
          </div>
        </div>

        <div className="mt-3 space-y-2 text-center">
          <h3 className="text-lg font-black leading-snug text-white">{stamp.title}</h3>
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${theme.border} ${theme.bg} ${theme.softText}`}>
              {isBm ? theme.labelBm : theme.labelEn}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-stone-200">
              <MapPin className="h-3 w-3 text-emerald-300" />
              {stamp.area}
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-1.5 rounded-2xl border border-white/10 bg-black/30 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-400">{isBm ? 'Tarikh & Masa' : 'Stamped At'}</span>
            <span className="font-mono font-semibold text-white">{formattedDate}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-400">{isBm ? 'Pengesahan' : 'Verified Via'}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
              {stamp.verifiedBy === 'ar_marker_scan' ? (
                <ScanLine className="h-3.5 w-3.5" />
              ) : (
                <QrCode className="h-3.5 w-3.5" />
              )}
              {getVerificationBadgeText(stamp.verifiedBy, isBm)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-stone-400">{isBm ? 'Kod Siri' : 'Serial Code'}</span>
            <span className="font-mono font-bold text-amber-300">{stamp.serialCode}</span>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void handleShareCard()}
            disabled={sharing}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-60"
          >
            {sharedOk ? (
              <>
                <Check className="h-4 w-4" />
                <span>{isBm ? 'Kad Sedia!' : 'Badge Ready!'}</span>
              </>
            ) : (
              <>
                {typeof navigator !== 'undefined' && 'share' in navigator ? (
                  <Share2 className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{isBm ? 'Kongsi Kad Cop' : 'Share Stamp Card'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/20"
          >
            {isBm ? 'Tutup' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface StampDropAnimationProps {
  stamp: DirectoryStamp | null;
  alreadyOwned?: boolean;
  isTestPreview?: boolean;
  isBm: boolean;
  onViewPassport?: () => void;
  onDismiss: () => void;
}

export const StampDropAnimation: React.FC<StampDropAnimationProps> = ({
  stamp,
  alreadyOwned = false,
  isTestPreview = false,
  isBm,
  onViewPassport,
  onDismiss,
}) => {
  if (!stamp) return null;

  return (
    <div className="pointer-events-auto fixed inset-x-3 bottom-4 z-[1240] mx-auto max-w-md rounded-2xl border border-amber-300/60 bg-gradient-to-r from-[#063b2d]/95 via-[#074435]/95 to-[#04241c]/95 p-3.5 text-white shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <div className="shrink-0 animate-stamp-drop">
          <DirectoryInkStampSvg stamp={stamp} size={64} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            {alreadyOwned ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{isBm ? 'SUDAH DISAHKAN' : 'ALREADY CERTIFIED'}</span>
              </>
            ) : isTestPreview ? (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isBm ? 'PRATONTON COP AR' : 'AR STAMP PREVIEW'}</span>
              </>
            ) : (
              <>
                <Award className="h-3.5 w-3.5" />
                <span>{isBm ? 'COP AR DISAHKAN' : 'AR CERTIFIED'}</span>
              </>
            )}
          </div>
          <p className="truncate text-xs font-extrabold text-white">
            {alreadyOwned
              ? isBm
                ? `Sudah disahkan dalam Pasport: ${stamp.title}`
                : `Already Certified in Passport: ${stamp.title}`
              : isBm
              ? `AR Disahkan: ${stamp.title}! Cop ditambah ke Pasport.`
              : `AR Certified: ${stamp.title}! Stamp added to Passport.`}
          </p>
          <p className="font-mono text-[10px] text-emerald-200">
            {stamp.area} · {stamp.serialCode}
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="rounded-full p-1 text-stone-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {onViewPassport && (
        <div className="mt-2.5 flex justify-end">
          <button
            type="button"
            onClick={onViewPassport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-300"
          >
            <Award className="h-3.5 w-3.5" />
            <span>{isBm ? 'Lihat dalam Pasport' : 'View in Passport'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
