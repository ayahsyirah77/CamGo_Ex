import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, LogIn, Star } from 'lucide-react';
import { submitPlaceRating, UserPlaceRating } from '../services/ratingsService';
import { Language } from '../types';

export interface PlaceRatingWidgetProps {
  placeId: string;
  userId?: string | null;
  initialStars?: number;
  initialComment?: string;
  lang?: Language | 'ms';
  onSaved?: (saved: UserPlaceRating) => void | Promise<void>;
  onSignInClick?: () => void;
}

const MAX_COMMENT_LENGTH = 500;

export const PlaceRatingWidget: React.FC<PlaceRatingWidgetProps> = ({
  placeId,
  userId,
  initialStars = 0,
  initialComment = '',
  lang = 'en',
  onSaved,
  onSignInClick,
}) => {
  const isMs = lang === 'ms' || lang === 'bm';

  const [stars, setStars] = useState<number>(initialStars);
  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [comment, setComment] = useState<string>(initialComment);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setStars(initialStars);
    setComment(initialComment);
    setSuccessMsg(null);
    setErrorMsg(null);
  }, [placeId, initialStars, initialComment]);

  const activeStars = hoveredStar > 0 ? hoveredStar : stars;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    if (stars < 1 || stars > 5) {
      setErrorMsg(
        isMs ? 'Sila pilih penilaian 1 hingga 5 bintang.' : 'Please choose a rating from 1 to 5 stars.'
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const saved = await submitPlaceRating({
        placeId,
        userId,
        stars,
        comment,
      });
      setSuccessMsg(
        isMs
          ? 'Penilaian anda telah disimpan. Terima kasih!'
          : 'Your rating has been saved. Thank you!'
      );
      if (onSaved) {
        await onSaved(saved);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isMs
            ? 'Gagal menyimpan penilaian.'
            : 'Unable to save rating.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!userId) {
    return (
      <div className="rounded-2xl bg-[#091712]/90 border border-white/10 backdrop-blur-md p-4 space-y-2.5 text-center">
        <p className="text-xs font-bold text-white">
          {isMs ? 'Nilaikan Tempat Ini' : 'Rate This Place'}
        </p>
        <p className="text-[11px] text-stone-400 leading-relaxed">
          {isMs
            ? 'Log masuk untuk menghantar penilaian bintang yang disahkan bagi Direktori CamGo.'
            : 'Sign in to submit a verified star rating for the CamGo Directory.'}
        </p>
        {onSignInClick && (
          <button
            type="button"
            onClick={onSignInClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs cursor-pointer transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{isMs ? 'Log Masuk untuk Menilai' : 'Sign In to Rate'}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-2xl bg-[#091712]/90 border border-white/10 backdrop-blur-md p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-extrabold text-emerald-300">
          {isMs ? 'Penilaian Disahkan Anda' : 'Your Verified Rating'}
        </h4>
        <span className="text-[11px] font-mono text-stone-400">
          {stars > 0 ? `${stars}/5` : isMs ? 'Belum dipilih' : 'Not rated'}
        </span>
      </div>

      {/* Interactive 1-5 Star Selector */}
      <div
        className="flex items-center gap-1.5"
        onMouseLeave={() => setHoveredStar(0)}
      >
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = value <= activeStars;
          return (
            <button
              key={value}
              type="button"
              onMouseEnter={() => setHoveredStar(value)}
              onClick={() => {
                setStars(value);
                setErrorMsg(null);
              }}
              aria-label={isMs ? `Nilai ${value} bintang` : `Rate ${value} stars`}
              className="p-1 rounded-lg hover:bg-white/5 cursor-pointer transition-transform active:scale-90"
            >
              <Star
                className={`w-6 h-6 transition-colors ${
                  filled ? 'text-amber-400 fill-amber-400' : 'text-stone-600'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Optional Comment */}
      <div className="space-y-1">
        <textarea
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={
            isMs
              ? 'Kongsi ulasan ringkas (pilihan)...'
              : 'Share a short review (optional)...'
          }
          className="w-full px-3 py-2 rounded-xl bg-zinc-950/90 border border-white/10 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-emerald-500 resize-none"
        />
        <div className="flex justify-end text-[10px] font-mono text-stone-500">
          {comment.length}/{MAX_COMMENT_LENGTH}
        </div>
      </div>

      {errorMsg && (
        <p className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p className="text-[11px] text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{successMsg}</span>
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || stars < 1}
        className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-zinc-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
      >
        {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>
          {submitting
            ? isMs
              ? 'Menyimpan...'
              : 'Saving...'
            : isMs
              ? 'Simpan Penilaian'
              : 'Save Rating'}
        </span>
      </button>
    </form>
  );
};
