import React from 'react';
import { Download, Smartphone, Sparkles, X } from 'lucide-react';
import { Language } from '../../types';
import { CAMGO_TRAILS_APK_DOWNLOAD_URL } from '../../utils/apkReleaseHelper';

interface AndroidApkDownloadBannerProps {
  language: Language;
  onDismiss: () => void;
}

export const AndroidApkDownloadBanner: React.FC<AndroidApkDownloadBannerProps> = ({
  language,
  onDismiss,
}) => {
  const isBm = language === 'bm';

  return (
    <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-emerald-950/90 via-stone-950/95 to-emerald-950/75 border border-emerald-500/45 shadow-lg text-stone-100">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 mt-0.5">
            <Smartphone className="w-4.5 h-4.5 text-emerald-300" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-xs sm:text-sm font-black text-white leading-snug">
              {isBm
                ? 'GPS Latar Belakang untuk Android'
                : 'Get Background GPS on Android'}
            </h3>
            <p className="text-[11px] sm:text-xs text-emerald-100/80 leading-relaxed">
              {isBm
                ? 'Pasang APK CamGo Trails supaya suar keselamatan terus menjejak walaupun skrin telefon dikunci.'
                : 'Install the CamGo Trails APK so your safety beacon keeps tracking even when your screen is locked.'}
            </p>
            <div className="pt-1.5 flex flex-wrap items-center gap-2">
              <a
                href={CAMGO_TRAILS_APK_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs shadow-md transition-colors"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isBm ? 'Muat Turun APK' : 'Download APK'}</span>
              </a>
            </div>
            <p className="text-[10px] text-stone-400 leading-snug pt-0.5">
              {isBm
                ? 'Kali pertama? Benarkan "Install unknown apps" dalam tetapan Android jika diminta.'
                : 'First time installing? Allow "Install unknown apps" in Android settings if prompted.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1.5 -mr-1 -mt-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          aria-label={isBm ? 'Tutup notis APK' : 'Dismiss APK banner'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface NativeApkUpdateBannerProps {
  language: Language;
  onDismiss: () => void;
}

export const NativeApkUpdateBanner: React.FC<NativeApkUpdateBannerProps> = ({
  language,
  onDismiss,
}) => {
  const isBm = language === 'bm';

  return (
    <div className="p-2.5 sm:p-3 rounded-2xl bg-emerald-950/85 border border-emerald-400/50 shadow-md text-emerald-50">
      <div className="flex items-start sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-white leading-tight">
              {isBm ? 'Kemas Kini Tersedia' : 'Update Available'}
            </div>
            <p className="text-[11px] text-emerald-100/80 leading-snug">
              {isBm
                ? 'APK CamGo Trails terkini sudah tersedia dengan penambahbaikan baharu.'
                : 'A newer CamGo Trails APK is ready with the latest fixes.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={CAMGO_TRAILS_APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-[11px] shadow transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{isBm ? 'Muat Turun Kemas Kini' : 'Download Update'}</span>
          </a>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg text-emerald-200/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label={isBm ? 'Tutup notis kemas kini' : 'Dismiss update notice'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
