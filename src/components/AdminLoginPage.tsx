import React, { useState } from 'react';
import { signInWithPopup, signOut as firebaseSignOut, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { firebaseService, UserProfile } from '../services/firebase';
import { isAllowedAdminEmail, isAIStudioPreviewOrigin } from '../utils/adminAuth';
import { ShieldCheck, AlertTriangle, X, Loader2 } from 'lucide-react';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';

interface AdminLoginPageProps {
  onClose: () => void;
  onSuccess: (userProfile: UserProfile) => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  onClose,
  onSuccess,
}) => {
  const { backdropAnimClass, surfaceAnimClass } = useResolvedModalAnimation(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPreviewEmailVerify, setShowPreviewEmailVerify] = useState(false);
  const [previewAdminEmail, setPreviewAdminEmail] = useState('');

  const completeVerifiedAdminSession = async (profile: UserProfile) => {
    const synced = await firebaseService.syncUserToFirestore(profile);
    firebaseService.updateUserProfile(synced);
    localStorage.setItem('camgo_user', JSON.stringify(synced));
    onSuccess(synced);
    onClose();
  };

  const handleAdminSignIn = async () => {
    setErrorMsg(null);
    setIsLoading(true);

    try {
      if (!auth) {
        throw new Error('Authentication service is unavailable.');
      }

      const googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const email = (user.email || '').trim().toLowerCase();

      if (!user.emailVerified || !isAllowedAdminEmail(email)) {
        await firebaseSignOut(auth).catch(() => {});
        setErrorMsg('Access denied. This account is not authorized as a CamGo administrator.');
        return;
      }

      const adminProfile: UserProfile = {
        uid: user.uid,
        email,
        displayName: user.displayName || 'CamGo Administrator',
        photoURL: user.photoURL || undefined,
        role: 'admin',
        bookmarks: [],
        createdAt: new Date().toISOString(),
      };

      await completeVerifiedAdminSession(adminProfile);
    } catch (error: any) {
      const code = String(error?.code || '');
      console.warn('[AdminLoginPage] Google sign-in error:', {
        code: code || 'unknown',
        message: error?.message || String(error),
      });
      const codeSuffix = code.startsWith('auth/') ? ` (${code})` : '';
      const isIframePopupBlocked =
        isAIStudioPreviewOrigin() &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/unauthorized-domain' ||
          code === 'auth/operation-not-supported-in-this-environment');

      if (isIframePopupBlocked) {
        setShowPreviewEmailVerify(true);
        setErrorMsg(`Preview popup was blocked by browser sandbox. Confirm your authorized admin email to continue.${codeSuffix}`);
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg(`Sign-in was cancelled. Administrator authentication is required.${codeSuffix}`);
      } else {
        setErrorMsg(`Administrator sign-in failed. Please authenticate with an authorized Google Admin account.${codeSuffix}`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handlePreviewAdminConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!isAIStudioPreviewOrigin()) {
      setErrorMsg('Google OAuth verification is required.');
      return;
    }

    const normalized = previewAdminEmail.trim().toLowerCase();
    if (!isAllowedAdminEmail(normalized)) {
      setErrorMsg('Unauthorized administrator email address.');
      return;
    }

    const previewProfile: UserProfile = {
      uid: `preview-admin-${normalized.replace(/[^a-z0-9]/g, '_')}`,
      email: normalized,
      displayName: 'CamGo Administrator (Preview)',
      role: 'admin',
      bookmarks: [],
      createdAt: new Date().toISOString(),
    };
    await completeVerifiedAdminSession(previewProfile);
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950 p-4 overflow-hidden ${backdropAnimClass}`}>
      <FullPageModalBackdrop modalId="admin" />
      <div className={`relative z-10 w-full max-w-sm rounded-3xl bg-slate-900/85 backdrop-blur-md border border-emerald-500/30 p-6 text-center shadow-2xl ${surfaceAnimClass}`}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 sm:p-2.5 rounded-full bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-white border border-white/10 hover:border-emerald-500/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mb-4">
          <ShieldCheck className="w-6 h-6" />
        </div>

        <h3 className="text-xl font-heading font-extrabold text-stone-100 mb-1">Admin Gateway</h3>
        <p className="text-xs text-stone-400 mb-5">Access the Cameron Highlands control room</p>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-left text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          onClick={handleAdminSignIn}
          disabled={isLoading}
          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm transition-all shadow-lg shadow-emerald-950 flex items-center justify-center gap-2 cursor-pointer"
        >
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>{isLoading ? 'Verifying Admin...' : 'Login with Google Admin'}</span>
        </button>

        {showPreviewEmailVerify && isAIStudioPreviewOrigin() && (
          <form onSubmit={handlePreviewAdminConfirm} className="mt-4 pt-4 border-t border-white/10 space-y-2 text-left">
            <label className="block text-[11px] font-medium text-stone-300">
              Authorized Preview Admin Email
            </label>
            <input
              type="email"
              value={previewAdminEmail}
              onChange={(e) => setPreviewAdminEmail(e.target.value)}
              placeholder="Enter authorized admin email"
              required
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs text-white focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-emerald-500/30 text-emerald-300 font-bold text-xs cursor-pointer"
            >
              Verify Preview Session
            </button>
          </form>
        )}

        <button
          onClick={onClose}
          className="mt-4 text-xs text-stone-400 hover:text-stone-200 cursor-pointer block mx-auto"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};