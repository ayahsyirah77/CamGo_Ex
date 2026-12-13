import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Download, Share, PlusSquare, CheckCircle2, X, Smartphone } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'button' | 'badge' | 'fullWidth' | 'mobile';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  variant = 'button',
}) => {
  const { isInstalled, isIOS, installPWA, hasPrompt } = usePWAInstall();
  const [showInstallModal, setShowInstallModal] = useState(false);

  if (isInstalled) {
    if (variant === 'mobile') {
      return null;
    }

    return (
      <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 shadow-sm ${className}`}>
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>App Installed</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (hasPrompt) {
      await installPWA();
    } else {
      setShowInstallModal(true);
    }
  };

  return (
    <>
      {variant === 'mobile' && (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-full text-[10px] font-semibold bg-stone-950/55 backdrop-blur-md hover:bg-stone-900/75 text-white border border-white/25 hover:border-emerald-400/60 transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0 ${className}`}
          title="Install CamGo App"
          aria-label="Install CamGo App"
        >
          <Download className="w-3 h-3 text-emerald-400 shrink-0" />
          <span>Install</span>
        </button>
      )}

      {variant === 'button' && (
        <button
          type="button"
          onClick={handleClick}
          className={`relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-900/30 transition-all hover:scale-105 active:scale-95 border border-emerald-400/30 cursor-pointer ${className}`}
          title="Install CamGo App for Offline Use"
        >
          <Download className="w-3.5 h-3.5 animate-bounce" />
          <span>Install CamGo App</span>
        </button>
      )}

      {variant === 'badge' && (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-900/40 hover:bg-emerald-800/60 text-emerald-300 border border-emerald-500/30 transition-colors cursor-pointer ${className}`}
        >
          <Smartphone className="w-3 h-3 text-emerald-400" />
          <span>Install Offline App</span>
        </button>
      )}

      {variant === 'fullWidth' && (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-950/50 transition-all cursor-pointer ${className}`}
        >
          <Download className="w-4 h-4" />
          <span>Install CamGo App for Offline Trails & Maps</span>
        </button>
      )}

      <AnimatePresence>
        {showInstallModal && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm bg-stone-900 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 text-stone-100 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-emerald-400 shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="no-mobile-clamp font-heading font-extrabold text-sm sm:text-base text-white leading-snug whitespace-normal break-words">Install CamGo App</h3>
                    <p className="text-[11px] text-stone-400 leading-snug whitespace-normal break-words">Add CamGo to your Home Screen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstallModal(false)}
                  className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label="Close install instructions"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isIOS ? (
                <div className="space-y-3 text-xs text-stone-300 bg-stone-950/60 p-4 rounded-xl border border-stone-800 mb-5">
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      1
                    </span>
                    <span>
                      Tap the <Share className="w-3.5 h-3.5 inline text-emerald-400 mx-1" /> <strong>Share</strong> button in Safari toolbar.
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      2
                    </span>
                    <span>
                      Scroll down and select <PlusSquare className="w-3.5 h-3.5 inline text-emerald-400 mx-1" /> <strong>Add to Home Screen</strong>.
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      3
                    </span>
                    <span>Tap <strong>Add</strong> in top right corner. Done!</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-xs text-stone-300 bg-stone-950/60 p-4 rounded-xl border border-stone-800 mb-5">
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      1
                    </span>
                    <span>
                      Open your browser menu (<strong>⋮</strong> in Chrome or address bar install icon).
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      2
                    </span>
                    <span>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-900/60 border border-emerald-500/40 text-emerald-400 font-bold flex items-center justify-center text-xs">
                      3
                    </span>
                    <span>Confirm <strong>Install</strong> to launch CamGo as an app.</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                className="w-full py-2.5 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer text-xs"
              >
                Got It
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
