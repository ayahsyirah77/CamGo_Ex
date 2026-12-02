import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Edit3,
  Loader2,
  MessageSquareQuote,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LOCAL_LINGO_CATEGORIES,
  LOCAL_LINGO_CACHE_KEY,
  LocalLingoCategory,
  LocalLingoTerm,
  MAX_LOCAL_LINGO_DOC_BYTES,
  STARTER_LOCAL_LINGO_TERMS,
  createLingoTermId,
  estimateLocalLingoDocBytes,
  mergeStarterLocalLingoTerms,
  saveLocalLingoTerms,
  subscribeLocalLingo,
} from '../services/localLingoService';
import { Language } from '../types';

interface AdminLocalLingoManagerProps {
  language?: Language;
  onActivityLog?: (msg: string) => void;
}

const CATEGORY_BADGE_STYLES: Record<LocalLingoCategory, string> = {
  'Food & Kopitiam': 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  'Road & Directions': 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  'Everyday Manglish & Polite Terms':
    'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
};

interface TermFormState {
  term: string;
  pronunciation: string;
  category: LocalLingoCategory;
  literalMeaning: string;
  actualMeaning: string;
  example: string;
}

const EMPTY_FORM: TermFormState = {
  term: '',
  pronunciation: '',
  category: 'Food & Kopitiam',
  literalMeaning: '',
  actualMeaning: '',
  example: '',
};

export const AdminLocalLingoManager: React.FC<AdminLocalLingoManagerProps> = ({
  onActivityLog,
}) => {
  const [terms, setTerms] = useState<LocalLingoTerm[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string | undefined>(undefined);
  const [formState, setFormState] = useState<TermFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | LocalLingoCategory>('All');

  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const formCardRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const unsub = subscribeLocalLingo(
      (nextTerms, meta) => {
        setTerms(nextTerms);
        if (meta.updatedAt) {
          setLastUpdated(meta.updatedAt);
        }
      },
      { fallbackToStarterWhenEmpty: false }
    );
    return () => unsub();
  }, []);

  const showToast = (type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const docBytes = useMemo(() => estimateLocalLingoDocBytes(terms), [terms]);
  const docKb = Math.max(1, Math.round(docBytes / 1024));
  const maxKb = Math.round(MAX_LOCAL_LINGO_DOC_BYTES / 1024);
  const docPct = Math.min(100, Math.round((docBytes / MAX_LOCAL_LINGO_DOC_BYTES) * 100));

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: terms.length };
    for (const cat of LOCAL_LINGO_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const item of terms) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [terms]);

  const filteredTerms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return terms.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const hay =
        `${item.term} ${item.pronunciation} ${item.category} ${item.literalMeaning} ${item.actualMeaning} ${item.example}`.toLowerCase();
      return hay.includes(q);
    });
  }, [terms, searchQuery, categoryFilter]);

  const resetForm = () => {
    setFormState(EMPTY_FORM);
    setEditingId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTerm = formState.term.trim();
    const cleanLiteral = formState.literalMeaning.trim();
    const cleanActual = formState.actualMeaning.trim();
    const cleanPron = formState.pronunciation.trim();
    const cleanExample = formState.example.trim();

    if (!cleanTerm) {
      showToast('error', 'Please enter the Term / Slang name.');
      return;
    }
    if (!cleanActual) {
      showToast('error', 'Please explain what locals actually mean in context.');
      return;
    }

    const entry: LocalLingoTerm = {
      id: editingId || createLingoTermId(),
      term: cleanTerm,
      pronunciation: cleanPron,
      category: formState.category,
      literalMeaning: cleanLiteral || cleanActual,
      actualMeaning: cleanActual,
      example: cleanExample,
    };

    const nextTerms = editingId
      ? terms.map((t) => (t.id === editingId ? entry : t))
      : [entry, ...terms];

    setIsSaving(true);
    try {
      const res = await saveLocalLingoTerms(nextTerms);
      setTerms(res.terms);
      const wasEditing = Boolean(editingId);
      resetForm();
      showToast(
        'success',
        wasEditing
          ? `Updated "${entry.term}" in ${res.syncedCloud ? 'Firestore (app_settings/local_lingo)' : 'local cache'}.`
          : `Added "${entry.term}" to ${res.syncedCloud ? 'Firestore (app_settings/local_lingo)' : 'local cache'}.`
      );
      onActivityLog?.(
        wasEditing
          ? `Updated local lingo term: ${entry.term}`
          : `Added local lingo term: ${entry.term}`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Could not save Local Lingo dictionary. Please verify admin permissions.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (item: LocalLingoTerm) => {
    setEditingId(item.id);
    setConfirmDeleteId(null);
    setFormState({
      term: item.term,
      pronunciation: item.pronunciation || '',
      category: item.category,
      literalMeaning: item.literalMeaning,
      actualMeaning: item.actualMeaning,
      example: item.example,
    });
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleDeleteTerm = async (item: LocalLingoTerm) => {
    const nextTerms = terms.filter((t) => t.id !== item.id);
    setIsSaving(true);
    try {
      const res = await saveLocalLingoTerms(nextTerms);
      setTerms(res.terms);
      if (editingId === item.id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      showToast('success', `Deleted "${item.term}" from Local Lingo dictionary.`);
      onActivityLog?.(`Deleted local lingo term: ${item.term}`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to delete term. Please verify admin permissions.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSeedStarterPack = async () => {
    const { merged, addedCount } = mergeStarterLocalLingoTerms(terms);
    if (addedCount === 0) {
      showToast(
        'info',
        'All starter Malaysian & Cameron Highlands terms are already in your dictionary.'
      );
      return;
    }

    setIsSeeding(true);
    try {
      const res = await saveLocalLingoTerms(merged);
      setTerms(res.terms);
      showToast(
        'success',
        `Loaded ${addedCount} curated Malaysian & Highland lingo terms (${res.terms.length} total).`
      );
      onActivityLog?.(`Seeded ${addedCount} starter Local Lingo terms`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? err.message
          : 'Failed to seed starter lingo pack. Check admin permissions.'
      );
    } finally {
      setIsSeeding(false);
    }
  };

  const missingStarterCount = useMemo(() => {
    const existingSet = new Set(terms.map((t) => t.term.trim().toLowerCase()));
    return STARTER_LOCAL_LINGO_TERMS.filter(
      (s) => !existingSet.has(s.term.trim().toLowerCase())
    ).length;
  }, [terms]);

  return (
    <section className="p-4 sm:p-6 rounded-3xl bg-stone-900/95 border border-emerald-500/35 shadow-2xl space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base sm:text-lg font-heading font-extrabold text-white">
                Local Lingo &amp; Slang Manager
              </h4>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono font-bold">
                1-Doc Sync · app_settings/local_lingo
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-1">
              Publish Manglish, Kopitiam &amp; Highland phrases in real time. Visitors cache the
              latest dictionary offline ({LOCAL_LINGO_CACHE_KEY}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(terms.length === 0 || missingStarterCount > 0) && (
            <button
              type="button"
              onClick={handleSeedStarterPack}
              disabled={isSeeding || isSaving}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-extrabold flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              {isSeeding ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-amber-300" />
              )}
              <span>
                {terms.length === 0
                  ? 'Load Starter Malaysian & Highland Lingo'
                  : `Merge ${missingStarterCount} Starter Terms`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Document Budget / Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-white/10">
          <div className="text-[10px] font-mono uppercase text-stone-400">
            Published Terms
          </div>
          <div className="text-xl font-heading font-black text-emerald-300 mt-0.5 tabular-nums">
            {terms.length}
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-white/10">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase text-stone-400">
            <span>Single-Doc Payload</span>
            <span className="text-stone-300">
              {docKb} KB / {maxKb} KB
            </span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                docPct > 85 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(4, docPct)}%` }}
            />
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-white/10">
          <div className="text-[10px] font-mono uppercase text-stone-400">
            Last Synced Update
          </div>
          <div className="text-xs font-mono text-stone-200 mt-1 truncate">
            {lastUpdated
              ? new Date(lastUpdated).toLocaleString('en-MY', {
                  timeZone: 'Asia/Kuala_Lumpur',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : 'Ready for first publish'}
          </div>
        </div>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : toast.type === 'error'
              ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
              : 'bg-sky-950/70 border-sky-500/40 text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit Term Form */}
      <form
        ref={formCardRef}
        onSubmit={handleSubmit}
        className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
          editingId
            ? 'bg-amber-950/20 border-amber-500/40'
            : 'bg-stone-950/60 border-white/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-sm font-heading font-extrabold text-white flex items-center gap-2">
            {editingId ? (
              <>
                <Edit3 className="w-4 h-4 text-amber-400" />
                <span>Edit Local Lingo Term</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>Add New Local Lingo / Slang</span>
              </>
            )}
          </h5>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              Term / Slang <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={formState.term}
              onChange={(e) => setFormState((s) => ({ ...s, term: e.target.value }))}
              placeholder='e.g. "Tapau", "Leceh", "Kena saman"'
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-stone-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              Pronunciation (Optional)
            </label>
            <input
              type="text"
              value={formState.pronunciation}
              onChange={(e) =>
                setFormState((s) => ({ ...s, pronunciation: e.target.value }))
              }
              placeholder='e.g. "tah-pow"'
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-stone-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              Category <span className="text-rose-400">*</span>
            </label>
            <select
              value={formState.category}
              onChange={(e) =>
                setFormState((s) => ({
                  ...s,
                  category: e.target.value as LocalLingoCategory,
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white outline-none"
            >
              {LOCAL_LINGO_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              Literal Meaning
            </label>
            <input
              type="text"
              value={formState.literalMeaning}
              onChange={(e) =>
                setFormState((s) => ({ ...s, literalMeaning: e.target.value }))
              }
              placeholder='Direct translation (e.g. "Wrap up / pack up")'
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-stone-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-stone-300 mb-1">
              What It Actually Means <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={formState.actualMeaning}
              onChange={(e) =>
                setFormState((s) => ({ ...s, actualMeaning: e.target.value }))
              }
              placeholder="What locals mean in daily Cameron Highlands life..."
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-stone-500 outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-stone-300 mb-1">
            Example Sentence
          </label>
          <textarea
            rows={2}
            value={formState.example}
            onChange={(e) => setFormState((s) => ({ ...s, example: e.target.value }))}
            placeholder='Real-world usage, e.g. "Boss, satu Nasi Lemak Strawberry tapau ya..."'
            className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-sm text-white placeholder:text-stone-500 outline-none resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className={`min-h-[42px] px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 shadow-lg ${
              editingId
                ? 'bg-amber-500 hover:bg-amber-400 text-stone-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : editingId ? (
              <Upload className="w-4 h-4" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{editingId ? 'Update Term' : 'Add Term'}</span>
          </button>
        </div>
      </form>

      {/* Search & Category Filter Controls */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search slang, pronunciation, meaning, or example..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-stone-950/80 border border-white/10 focus:border-emerald-400 text-xs sm:text-sm text-white placeholder:text-stone-500 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs font-mono text-stone-400 shrink-0">
            Showing {filteredTerms.length} of {terms.length} terms
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(['All', ...LOCAL_LINGO_CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-emerald-500 text-stone-950 border-emerald-400 shadow'
                    : 'bg-stone-950/70 text-stone-300 border-white/10 hover:border-emerald-500/40'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                    active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-400'
                  }`}
                >
                  {categoryCounts[cat] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dictionary Term List */}
      {terms.length === 0 ? (
        <div className="p-8 rounded-2xl bg-stone-950/60 border border-dashed border-emerald-500/35 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-emerald-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">No Local Lingo entries published yet</p>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Add your first phrase above or seed the starter Malaysian &amp; Cameron Highlands
              dictionary with one click.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedStarterPack}
            disabled={isSeeding}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-lg"
          >
            {isSeeding ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>Load Starter Malaysian &amp; Highland Lingo</span>
          </button>
        </div>
      ) : filteredTerms.length === 0 ? (
        <div className="p-6 rounded-2xl bg-stone-950/60 border border-white/10 text-center text-xs text-stone-400">
          No lingo terms match your current search or category filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredTerms.map((item) => {
            const isBeingEdited = editingId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;
            return (
              <article
                key={item.id}
                className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition-colors ${
                  isBeingEdited
                    ? 'bg-amber-950/25 border-amber-400/50'
                    : 'bg-stone-950/75 border-white/10 hover:border-emerald-500/30'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h6 className="text-base font-heading font-extrabold text-white">
                          {item.term}
                        </h6>
                        {item.pronunciation && (
                          <span className="text-xs font-mono text-emerald-300/90">
                            /{item.pronunciation}/
                          </span>
                        )}
                      </div>
                      <span
                        className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-lg border text-[10px] font-bold ${
                          CATEGORY_BADGE_STYLES[item.category]
                        }`}
                      >
                        {item.category}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-amber-500/20 text-stone-200 hover:text-amber-300 border border-white/10 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId((curr) => (curr === item.id ? null : item.id))
                        }
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-rose-500/20 text-stone-300 hover:text-rose-300 border border-white/10 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {isConfirmingDelete && (
                    <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-rose-200 font-semibold">
                        Delete &ldquo;{item.term}&rdquo;?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg bg-stone-800 text-stone-200 font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTerm(item)}
                          disabled={isSaving}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 text-xs">
                    <div>
                      <span className="font-bold text-stone-400">Literal: </span>
                      <span className="text-stone-200">{item.literalMeaning}</span>
                    </div>
                    <div>
                      <span className="font-bold text-emerald-300">Actual Meaning: </span>
                      <span className="text-stone-100">{item.actualMeaning}</span>
                    </div>
                  </div>

                  {item.example && (
                    <div className="p-2.5 rounded-xl bg-stone-900/90 border border-white/5 text-xs text-stone-300 flex items-start gap-2">
                      <MessageSquareQuote className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span className="italic">&ldquo;{item.example}&rdquo;</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
