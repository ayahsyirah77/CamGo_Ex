import React, { useMemo, useState } from 'react';
import {
  Ticket,
  Clock,
  CheckCircle2,
  X,
  MapPin,
  Tag,
  Check,
  Navigation,
  Compass,
  Filter,
  Search,
  Sparkles,
  Info,
} from 'lucide-react';
import { formatOperatingHours } from '../utils/highlandLogic';
import { Language, FarmTicket } from '../types';
import { firebaseService } from '../services/firebase';
import { logExternalExpenseToTrip } from '../services/tripJournalService';
import {
  normalizeFarmTicket,
  parseRmPriceValue,
  TICKET_MAIN_CATEGORIES,
} from '../data/farmTicketsData';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { farmTicketToDirectoryItem, getPartyTotalPax } from '../lib/camgoSyncLogic';

interface FarmTicketMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onAddAttractionCost?: (item: FarmTicket) => void;
  onNavigateToPin?: (item: FarmTicket) => void;
}

const DEFAULT_TOWNSHIP_FILTERS = [
  'Ringlet',
  'Habu',
  'Tanah Rata',
  'Brinchang',
  'Kea Farm',
  'Tringkap',
  'Kuala Terla',
  'Kampung Raja',
  'Kg Raja',
];

export const FarmTicketMatrixModal: React.FC<FarmTicketMatrixModalProps> = ({
  isOpen,
  onClose,
  language,
  onAddAttractionCost,
  onNavigateToPin,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  const { trip, updateParty, addStopFromDirectory } = useCamGoSync();
  const [selectedTownship, setSelectedTownship] = useState<string>('All');
  const [selectedMainCategory, setSelectedMainCategory] = useState<string>('All');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('All');
  const [freeAdmissionOnly, setFreeAdmissionOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [addedItemIds, setAddedItemIds] = useState<Record<string, boolean>>({});
  const [tickets, setTickets] = React.useState<FarmTicket[]>(() =>
    firebaseService.getFarmTickets().map((t) => normalizeFarmTicket(t))
  );

  React.useEffect(() => {
    setTickets(firebaseService.getFarmTickets().map((t) => normalizeFarmTicket(t)));
    const handleUpdate = (e: Event) => {
      const detail = (e as CustomEvent<FarmTicket[]>)?.detail;
      if (Array.isArray(detail) && detail.length > 0) {
        setTickets(detail.map((t) => normalizeFarmTicket(t)));
      } else {
        setTickets(firebaseService.getFarmTickets().map((t) => normalizeFarmTicket(t)));
      }
    };
    window.addEventListener('farm-tickets-updated', handleUpdate);
    return () => window.removeEventListener('farm-tickets-updated', handleUpdate);
  }, []);

  const townshipOptions = useMemo(() => {
    const existing = new Set(tickets.map((t) => String(t.township || '').trim()).filter(Boolean));
    DEFAULT_TOWNSHIP_FILTERS.forEach((town) => {
      if (existing.has(town) || town !== 'Kg Raja') {
        existing.add(town);
      }
    });
    return ['All', ...Array.from(existing)];
  }, [tickets]);

  const mainCategoryOptions = useMemo(() => {
    const set = new Set<string>(TICKET_MAIN_CATEGORIES);
    tickets.forEach((t) => {
      if (t.mainCategory) set.add(t.mainCategory);
    });
    return ['All', ...Array.from(set)];
  }, [tickets]);

  const subCategoryOptions = useMemo(() => {
    const source =
      selectedMainCategory === 'All'
        ? tickets
        : tickets.filter((t) => t.mainCategory === selectedMainCategory);
    const set = new Set<string>(source.map((t) => t.subCategory).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [tickets, selectedMainCategory]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (freeAdmissionOnly && !t.freeAdmission) return false;
      if (selectedTownship !== 'All') {
        const ticketTown = String(t.township || '').toLowerCase();
        const targetTown = selectedTownship.toLowerCase();
        const isKgRajaAlias =
          (targetTown === 'kampung raja' && ticketTown === 'kg raja') ||
          (targetTown === 'kg raja' && ticketTown === 'kampung raja');
        if (ticketTown !== targetTown && !isKgRajaAlias) return false;
      }
      if (selectedMainCategory !== 'All' && t.mainCategory !== selectedMainCategory) {
        return false;
      }
      if (selectedSubCategory !== 'All' && t.subCategory !== selectedSubCategory) {
        return false;
      }
      if (q) {
        const haystack = [
          t.attraction,
          t.detailedLocation,
          t.township,
          t.mainCategory,
          t.subCategory,
          t.notesAndCitizenshipTiers,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, freeAdmissionOnly, selectedTownship, selectedMainCategory, selectedSubCategory, searchQuery]);

  if (!shouldRender) return null;

  const isBm = language === 'bm';

  const handleAddBudget = async (ticket: FarmTicket) => {
    if (onAddAttractionCost) {
      onAddAttractionCost(ticket);
    }
    addStopFromDirectory(farmTicketToDirectoryItem(ticket));
    const baseRm = parseRmPriceValue(
      trip.party.citizenship === 'foreigner'
        ? ticket.adultPriceNonCitizen ?? ticket.adultPrice
        : ticket.adultPriceCitizen ?? ticket.adultPrice
    );
    const amountRm = ticket.freeAdmission && baseRm === 0 ? 0 : baseRm;
    const activeUser = firebaseService.getCurrentUser();
    await logExternalExpenseToTrip({
      uid: activeUser?.uid,
      title: `${ticket.attraction || ticket.name || 'Highland Attraction'} Ticket`,
      merchant: ticket.attraction || ticket.name,
      category: 'Farm & Attraction Tickets',
      amountRm,
      notes: `${ticket.township || 'Cameron Highlands'} · ${trip.party.citizenship === 'foreigner' ? 'Non-citizen' : 'MyKad'} entry`,
      sourceModule: 'tickets',
    }).catch(() => {});

    setAddedItemIds((prev) => ({ ...prev, [ticket.id]: true }));
    setTimeout(() => {
      setAddedItemIds((prev) => ({ ...prev, [ticket.id]: false }));
    }, 2200);
  };

  const handleResetFilters = () => {
    setSelectedTownship('All');
    setSelectedMainCategory('All');
    setSelectedSubCategory('All');
    setFreeAdmissionOnly(false);
    setSearchQuery('');
  };

  return (
    <div className={`fixed inset-0 z-[140] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="tickets" />
      <div className="w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden relative z-10">
        {/* Sticky Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
              <Ticket className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[9.5px] sm:text-[10px] font-mono text-emerald-400 font-bold uppercase tracking-wider block leading-tight">
                {isBm ? 'PANDUAN MASUK & HARGA TIKET 2026' : '2026 ENTRY & TIERED PRICING GUIDE'}
              </span>
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {isBm ? 'Senarai Tiket & Tarikan' : 'Ticket & Attraction Matrix'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 hover:border-emerald-400/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Filter Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-white/10 bg-stone-950/75 backdrop-blur-md space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isBm ? 'Cari tarikan atau lokasi...' : 'Search attraction or road...'}
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 placeholder:text-stone-500 outline-none focus:border-emerald-500"
              />
            </div>

            {/* Township Filter */}
            <div>
              <select
                value={selectedTownship}
                onChange={(e) => setSelectedTownship(e.target.value)}
                aria-label="Filter by Township"
                className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs font-semibold text-stone-100 outline-none focus:border-emerald-500 cursor-pointer"
              >
                {townshipOptions.map((town) => (
                  <option key={town} value={town}>
                    {town === 'All' ? (isBm ? 'Semua Pekan' : 'All Townships') : town}
                  </option>
                ))}
              </select>
            </div>

            {/* Main Category Filter */}
            <div>
              <select
                value={selectedMainCategory}
                onChange={(e) => {
                  setSelectedMainCategory(e.target.value);
                  setSelectedSubCategory('All');
                }}
                aria-label="Filter by Main Category"
                className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs font-semibold text-stone-100 outline-none focus:border-emerald-500 cursor-pointer"
              >
                {mainCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? (isBm ? 'Semua Kategori Utama' : 'All Main Categories') : cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Sub-Category Filter */}
            <div>
              <select
                value={selectedSubCategory}
                onChange={(e) => setSelectedSubCategory(e.target.value)}
                aria-label="Filter by Sub-Category"
                className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-white/10 text-xs font-semibold text-stone-100 outline-none focus:border-emerald-500 cursor-pointer"
              >
                {subCategoryOptions.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub === 'All' ? (isBm ? 'Semua Sub-Kategori' : 'All Sub-Categories') : sub}
                  </option>
                ))}
              </select>
            </div>

            {/* Free Admission Only Toggle */}
            <button
              type="button"
              onClick={() => setFreeAdmissionOnly((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-extrabold border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                freeAdmissionOnly
                  ? 'bg-emerald-500 text-stone-950 border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.35)]'
                  : 'bg-stone-900 text-stone-200 border-white/10 hover:border-emerald-400/50'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>{isBm ? 'Masuk Percuma' : 'Free Admission Only'}</span>
            </button>
          </div>

          {/* Active summary & reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {isBm ? (
                  <>
                    Papar <strong className="text-stone-100">{filteredTickets.length}</strong> daripada{' '}
                    <strong className="text-stone-100">{tickets.length}</strong> tarikan
                    {' · '}
                    <span className="text-emerald-400 font-semibold">
                      {tickets.filter((t) => t.freeAdmission).length} Percuma
                    </span>
                  </>
                ) : (
                  <>
                    Showing <strong className="text-stone-100">{filteredTickets.length}</strong> of{' '}
                    <strong className="text-stone-100">{tickets.length}</strong> attractions
                    {' · '}
                    <span className="text-emerald-400 font-semibold">
                      {tickets.filter((t) => t.freeAdmission).length} Free Entry
                    </span>
                  </>
                )}
              </span>
            </div>
            {(selectedTownship !== 'All' ||
              selectedMainCategory !== 'All' ||
              selectedSubCategory !== 'All' ||
              freeAdmissionOnly ||
              searchQuery.trim() !== '') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-emerald-400 hover:text-emerald-300 font-bold underline cursor-pointer"
              >
                {isBm ? 'Tetapkan Semula Penapis' : 'Reset Filters'}
              </button>
            )}
          </div>

          {/* Synced Trip Party & Ticket Budget Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-stone-400 font-semibold">
                {isBm ? 'Kumpulan Trip:' : 'Synced Party:'}{' '}
                <strong className="text-stone-100 tabular-nums">{getPartyTotalPax(trip.party)}</strong>{' '}
                {isBm ? 'orang' : 'pax'}
              </span>
              <div className="inline-flex rounded-lg bg-stone-900 border border-white/10 p-0.5">
                {(['mykad', 'foreigner'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => updateParty({ ...trip.party, citizenship: tier })}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                      trip.party.citizenship === tier
                        ? 'bg-emerald-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {tier === 'mykad' ? 'MyKad' : isBm ? 'Pelancong' : 'Foreigner'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono">
              <span className="text-stone-400">
                {isBm ? 'Tiket Disegerakkan:' : 'Synced Tickets:'}
              </span>
              <span className="text-emerald-300 font-extrabold tabular-nums">
                RM {trip.budget.ticketTotalMyr.toFixed(2)}
              </span>
              <span className="text-stone-500">|</span>
              <span className="text-amber-300 font-bold tabular-nums">
                {trip.stops.length} {isBm ? 'henti' : 'stops'}
              </span>
            </div>
          </div>
        </div>

        {/* Matrix Grid Content */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 pb-24 space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {filteredTickets.length === 0 ? (
            <div className="max-w-md mx-auto py-14 px-6 rounded-3xl bg-stone-900/80 border border-dashed border-white/15 text-center space-y-3">
              <Ticket className="w-10 h-10 text-stone-600 mx-auto" />
              <h3 className="text-base font-bold text-stone-200">
                {isBm ? 'Tiada tiket sepadan ditemui' : 'No matching tickets found'}
              </h3>
              <p className="text-xs text-stone-400">
                {isBm
                  ? 'Cuba tukar pekan, kategori, atau matikan penapis Masuk Percuma.'
                  : 'Try selecting another township, category, or toggling off Free Admission Only.'}
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                {isBm ? 'Papar Semua Tiket' : 'Show All Tickets'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-w-7xl mx-auto">
              {filteredTickets.map((ticket) => {
                const baseAdultRm = parseRmPriceValue(ticket.adultPrice);
                const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${ticket.lat},${ticket.lng}`;
                const wazeUrl = `https://waze.com/ul?ll=${ticket.lat},${ticket.lng}&navigate=yes`;

                return (
                  <div
                    key={ticket.id}
                    className={`glass-panel p-4 sm:p-5 rounded-3xl border transition-all flex flex-col justify-between space-y-4 ${
                      ticket.freeAdmission
                        ? 'border-emerald-500/35 hover:border-emerald-400/60 bg-stone-900/85'
                        : 'border-white/10 hover:border-amber-500/35 bg-stone-900/85'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Badges Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                              ticket.freeAdmission
                                ? 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50'
                                : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {ticket.freeAdmission
                              ? isBm
                                ? 'Percuma'
                                : 'FREE ENTRY'
                              : isBm
                                ? 'Berbayar'
                                : 'PAID ENTRY'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-800 text-stone-200 border border-white/10 text-[10px] font-bold flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-400" />
                            {ticket.township}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 text-[10px] font-semibold">
                            {ticket.mainCategory}
                          </span>
                          {ticket.subCategory && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 text-[10px] font-semibold">
                              {ticket.subCategory}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Title + Detailed Location + Coordinates */}
                      <div>
                        <h3 className="text-base sm:text-lg font-heading font-black text-stone-100 leading-snug">
                          {ticket.attraction}
                        </h3>
                        <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                          {ticket.detailedLocation}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[10px] font-mono text-stone-400">
                          <span>
                            GPS: {Number(ticket.lat).toFixed(4)}, {Number(ticket.lng).toFixed(4)}
                          </span>
                          {ticket.operatingHours && (
                            <span className="flex items-center gap-1 text-stone-300">
                              <Clock className="w-3 h-3 text-emerald-400" />
                              {formatOperatingHours(ticket.operatingHours)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Adult / Child / Senior Citizen & Non-Citizen Pricing Breakdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        {/* Adult */}
                        <div className="p-2.5 rounded-2xl bg-stone-950/85 border border-white/10 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                            {isBm ? 'Dewasa' : 'Adult'}
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Warganegara:' : 'Citizen:'}</span>
                            <strong className="text-stone-100">{ticket.adultPriceCitizen}</strong>
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Bukan Warga:' : 'Non-Citizen:'}</span>
                            <strong className="text-amber-300">{ticket.adultPriceNonCitizen}</strong>
                          </div>
                        </div>

                        {/* Child */}
                        <div className="p-2.5 rounded-2xl bg-stone-950/85 border border-white/10 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                            {isBm ? 'Kanak-kanak' : 'Child'}
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Warganegara:' : 'Citizen:'}</span>
                            <strong className="text-stone-100">{ticket.childPriceCitizen}</strong>
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Bukan Warga:' : 'Non-Citizen:'}</span>
                            <strong className="text-amber-300">{ticket.childPriceNonCitizen}</strong>
                          </div>
                        </div>

                        {/* Senior */}
                        <div className="p-2.5 rounded-2xl bg-stone-950/85 border border-white/10 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                            {isBm ? 'Warga Emas' : 'Senior'}
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Warganegara:' : 'Citizen:'}</span>
                            <strong className="text-stone-100">{ticket.seniorPriceCitizen}</strong>
                          </div>
                          <div className="text-[11px] text-stone-300 flex justify-between gap-1">
                            <span className="text-stone-400">{isBm ? 'Bukan Warga:' : 'Non-Citizen:'}</span>
                            <strong className="text-amber-300">{ticket.seniorPriceNonCitizen}</strong>
                          </div>
                        </div>
                      </div>

                      {/* Citizenship Tiers & Notes */}
                      {ticket.notesAndCitizenshipTiers && (
                        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-100/90 leading-relaxed">
                          <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <span>{ticket.notesAndCitizenshipTiers}</span>
                        </div>
                      )}

                      {/* Optional Inclusions */}
                      {Array.isArray(ticket.inclusions) && ticket.inclusions.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {ticket.inclusions.map((inc, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-lg bg-stone-950 text-stone-300 text-[10px] border border-white/5 flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              <span>{inc}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Footer: Navigate (Pin) + Map Links + Add Budget */}
                    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onNavigateToPin ? (
                          <button
                            type="button"
                            onClick={() => onNavigateToPin(ticket)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer transition-all active:scale-95"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{isBm ? 'Navigasi (Pin)' : 'Navigate (Pin)'}</span>
                          </button>
                        ) : (
                          <a
                            href={gmapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md transition-all"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>{isBm ? 'Navigasi (Pin)' : 'Navigate (Pin)'}</span>
                          </a>
                        )}

                        <a
                          href={gmapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-sky-300 border border-white/10 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <Compass className="w-3 h-3" />
                          <span>Maps</span>
                        </a>

                        <a
                          href={wazeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-indigo-300 border border-white/10 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <Compass className="w-3 h-3" />
                          <span>Waze</span>
                        </a>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddBudget(ticket)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                          addedItemIds[ticket.id]
                            ? 'bg-emerald-600 text-white shadow-lg'
                            : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35'
                        }`}
                      >
                        {addedItemIds[ticket.id] ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{isBm ? 'Dilogar ke Trip!' : 'Logged to Trip!'}</span>
                          </>
                        ) : (
                          <>
                            <Tag className="w-3.5 h-3.5 text-amber-400" />
                            <span>
                              {ticket.freeAdmission && baseAdultRm === 0
                                ? isBm
                                  ? '+ Tambah Trip (Percuma)'
                                  : '+ Log Trip (FREE)'
                                : isBm
                                  ? `+ Tambah Trip (RM ${baseAdultRm})`
                                  : `+ Log to Trip (RM ${baseAdultRm})`}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
