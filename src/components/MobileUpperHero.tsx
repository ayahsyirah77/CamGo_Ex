import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  X,
  MapPin,
  Compass,
  Calendar,
  Building2,
  Globe,
  BellRing,
  Store,
  LogIn,
  Mic,
  MicOff,
  AlertCircle,
} from 'lucide-react';
import {
  Language,
  Place,
  EventNotification,
  Township,
  TrafficAlert,
  HazardAlert,
  WeatherData,
} from '../types';
import { UserProfile, firebaseService } from '../services/firebase';
import { safeSrc, DEFAULT_PLACE_IMAGE, DEFAULT_AVATAR_IMAGE } from '../utils/safeMedia';
import { WebSearchResultsBlock, useWebSearch } from './WebSearchResultsBlock';
import { CamLogo } from './CamLogo';
import { CamGoLogoAboutCard } from './CamGoLogoAboutCard';
import { PWAInstallButton } from './PWAInstallButton';
import { useVoiceSearch } from '../hooks/useVoiceSearch';

let hasPlayedHeroEntrance = false;

interface MobileUpperHeroProps {
  language: Language;
  currentUser: UserProfile | null;
  hasEnteredApp?: boolean;
  places: Place[];
  events: EventNotification[];
  trafficAlerts: TrafficAlert[];
  hazards: HazardAlert[];
  weatherList?: WeatherData[];
  vendorAlertCount?: number;
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
  onOpenMap: () => void;
  onOpenTraffic: () => void;
  onOpenWeather?: () => void;
  onOpenHazard?: () => void;
  onOpenChat: () => void;
  onOpenDirectories: () => void;
  onOpenPortals: () => void;
  onOpenSos: () => void;
  onOpenVendorPortal?: () => void;
  onOpenVendorAlerts?: () => void;
  isRegisteredVendor?: boolean;
  onSelectPlace?: (place: Place) => void;
  onSelectEvent?: (event: EventNotification) => void;
  onSelectTownship?: (township: Township) => void;
}

const ALL_TOWNSHIPS: Township[] = [
  'Ringlet',
  'Bertam Valley',
  'Habu',
  'Tanah Rata',
  'Brinchang',
  'Kea Farm',
  'Tringkap',
  'Kuala Terla',
  'Kampung Raja',
];

export const MobileUpperHero: React.FC<MobileUpperHeroProps> = ({
  language,
  currentUser,
  hasEnteredApp = true,
  places,
  events,
  hazards: _hazards = [],
  weatherList: _weatherList = [],
  vendorAlertCount = 0,
  onOpenAuth,
  onOpenAdmin: _onOpenAdmin,
  onOpenMap,
  onOpenTraffic: _onOpenTraffic,
  onOpenWeather: _onOpenWeather,
  onOpenHazard: _onOpenHazard,
  onOpenPortals,
  onOpenVendorPortal,
  onOpenVendorAlerts,
  isRegisteredVendor: isRegisteredVendorProp,
  onSelectPlace,
  onSelectEvent,
  onSelectTownship,
}) => {
  const [playHeroEntrance, setPlayHeroEntrance] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [headerBgUrl, setHeaderBgUrl] = useState<string>(
    () => firebaseService.getVisualBackgrounds().headerBackgroundUrl
  );
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isLogoAboutOpen, setIsLogoAboutOpen] = useState(false);

  const { webSearch, runWebSearch, clearWebSearch } = useWebSearch(language);
  const {
    isListening,
    interimTranscript,
    voiceError,
    toggleListening,
    stopListening,
    clearVoiceError,
  } = useVoiceSearch({
    language,
    onTranscript: (transcript) => {
      setSearchQuery(transcript);
      setIsSearchOpen(true);
      searchInputRef.current?.focus();
    },
  });

  useEffect(() => {
    const unsub = firebaseService.subscribeVisualBackgrounds((cfg) => {
      setHeaderBgUrl(cfg.headerBackgroundUrl || '');
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (hasEnteredApp && !hasPlayedHeroEntrance) {
      hasPlayedHeroEntrance = true;
      setPlayHeroEntrance(true);
    }
  }, [hasEnteredApp]);

  const isBm = language === 'bm';
  const isRegisteredVendor =
    isRegisteredVendorProp ??
    Boolean(currentUser && currentUser.role === 'vendor');

  const rawProfileName =
    currentUser?.displayName?.trim() || currentUser?.fullName?.trim() || '';
  const greetingName = rawProfileName || (isBm ? 'Tetamu Tanah Tinggi' : 'Highland Explorer');
  const mobileWelcomeText = currentUser
    ? `Welcome back, ${rawProfileName || 'Explorer'}`
    : 'Welcome, Guest';

  const handleLogoAction = () => {
    setIsLogoAboutOpen(true);
  };

  const q = searchQuery.trim().toLowerCase();
  const matchingPlaces = q
    ? (places || [])
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.subCategory && p.subCategory.toLowerCase().includes(q)) ||
            p.township.toLowerCase().includes(q) ||
            (p.description && p.description.toLowerCase().includes(q))
        )
        .slice(0, 5)
    : [];

  const matchingEvents = q
    ? (events || [])
        .filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            (e.description && e.description.toLowerCase().includes(q)) ||
            (e.township && e.township.toLowerCase().includes(q)) ||
            (e.date && e.date.toLowerCase().includes(q))
        )
        .slice(0, 3)
    : [];

  const matchingTownships = q
    ? ALL_TOWNSHIPS.filter((t) => t.toLowerCase().includes(q)).slice(0, 3)
    : [];

  const totalResults =
    matchingPlaces.length + matchingEvents.length + matchingTownships.length;

  return (
    <header role="banner" className="block md:hidden relative w-full z-30">
      <div className="relative w-full bg-[#081410] overflow-visible">
        {/* Subtle Scenic Canopy Glow Behind Top Header */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {headerBgUrl && (
            <img
              src={safeSrc(headerBgUrl, '/assets/aistudio/explore_c7c5621e.jpg')}
              alt=""
              aria-hidden="true"
              className="w-full h-full object-cover object-center opacity-20"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#0b1f17]/90 via-[#081410]/95 to-[#081410]" />
        </div>

        {/* Foreground Content matching image2 */}
        <div className="relative z-10 px-3.5 pt-3.5 pb-2 space-y-3">
          {/* Row 1: CamGo Brand + Tagline (Left) | Install, Alerts, Dedicated Vendor Button & Avatar (Right) */}
          <div className="flex items-start justify-between gap-1.5 min-w-0">
            <button
              type="button"
              onClick={handleLogoAction}
              className="flex flex-col items-start gap-0.5 bg-transparent border-none shadow-none p-0 text-left cursor-pointer active:scale-95 transition-transform min-w-0"
              title={isBm ? 'Tentang CamGo' : 'About CamGo'}
              aria-label={isBm ? 'Tentang CamGo' : 'About CamGo'}
            >
              <div className="flex items-center">
                <CamLogo
                  size="hero"
                  showTagline={false}
                  animateDropIn={playHeroEntrance}
                  className="pointer-events-none bg-transparent border-none shadow-none p-0"
                />
              </div>
              <div className="flex flex-col items-start pl-0.5 leading-tight max-w-full">
                <span className="no-mobile-clamp text-[9px] font-bold tracking-[0.12em] uppercase text-stone-200 truncate max-w-full">
                  CAMERON HIGHLANDS
                </span>
                <span className="no-mobile-clamp text-[8.5px] font-semibold tracking-[0.1em] uppercase text-emerald-300/90 truncate max-w-full">
                  PAHANG DARUL MAKMUR
                </span>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
              <PWAInstallButton variant="mobile" />

              {/* Vendor Booking Alerts Bell */}
              {currentUser && isRegisteredVendor && onOpenVendorAlerts && (
                <button
                  type="button"
                  onClick={onOpenVendorAlerts}
                  aria-label="Vendor Booking Alerts"
                  className="relative w-9 h-9 rounded-full bg-amber-500/20 border border-amber-300/60 text-amber-200 flex items-center justify-center shadow-md active:scale-95 cursor-pointer shrink-0"
                >
                  <BellRing className={`w-4 h-4 ${vendorAlertCount > 0 ? 'animate-bounce' : ''}`} />
                  {vendorAlertCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-[#081410]">
                      {vendorAlertCount}
                    </span>
                  )}
                </button>
              )}

              {/* Dedicated Registered Vendor Button immediately to the LEFT of User Avatar */}
              {currentUser && isRegisteredVendor && onOpenVendorPortal && (
                <button
                  type="button"
                  onClick={onOpenVendorPortal}
                  aria-label={isBm ? 'Papan Pemuka Vendor' : 'Vendor Dashboard'}
                  data-testid="mobile-vendor-dashboard-btn"
                  className="h-9 px-2.5 rounded-full bg-gradient-to-r from-amber-500/30 via-amber-500/20 to-orange-500/30 hover:from-amber-500/45 hover:to-orange-500/45 border border-amber-400/75 text-amber-100 hover:text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-[0_0_12px_rgba(245,158,11,0.3)] active:scale-95 transition-all cursor-pointer shrink-0 whitespace-nowrap"
                  title={isBm ? 'Buka Papan Pemuka Vendor' : 'Return to Vendor Dashboard'}
                >
                  <Store className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Vendor</span>
                </button>
              )}

              {/* User Avatar */}
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-mobile-drawer'))}
                aria-label="Open Menu & Profile"
                className="relative w-9 h-9 rounded-full p-[1.5px] bg-gradient-to-tr from-emerald-400 via-teal-300 to-lime-300 shadow-lg active:scale-95 transition-transform cursor-pointer overflow-hidden shrink-0"
              >
                <img
                  src={safeSrc(currentUser?.photoURL, DEFAULT_AVATAR_IMAGE)}
                  alt={greetingName}
                  className="w-full h-full rounded-full object-cover bg-[#081410]"
                />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#081410]" />
              </button>

              {!currentUser && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  aria-label={isBm ? 'Log Masuk' : 'Sign In'}
                  className="w-9 h-9 rounded-full bg-[#11241c] hover:bg-[#193529] border border-emerald-400/40 text-emerald-300 flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
                  title={isBm ? 'Log Masuk' : 'Sign In'}
                >
                  <LogIn className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Full-Width Dark Forest Search Input matching image2 */}
          <div ref={searchContainerRef} className="relative w-full">
            <p
              className="mb-2 pl-0.5 text-[13px] font-medium text-emerald-300/90 leading-tight truncate text-left"
              title={mobileWelcomeText}
            >
              {mobileWelcomeText}
            </p>
            <div className="flex items-center">
              <div className="flex-1 min-h-[46px] flex items-center bg-[#0f1f19] border border-white/15 focus-within:border-emerald-400/70 rounded-2xl px-3.5 py-2 shadow-inner transition-all">
                <Search className="w-4 h-4 text-stone-400 shrink-0 mr-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={isListening && interimTranscript ? interimTranscript : searchQuery}
                  onChange={(e) => {
                    if (isListening) stopListening();
                    clearVoiceError();
                    setSearchQuery(e.target.value);
                    setIsSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      e.preventDefault();
                      setIsSearchOpen(true);
                      runWebSearch(searchQuery);
                    }
                  }}
                  onFocus={() => setIsSearchOpen(true)}
                  placeholder={
                    isListening
                      ? isBm
                        ? 'Sedang mendengar... sebut tempat dicari'
                        : 'Listening... speak place or food to search'
                      : isBm
                        ? 'Cari tarikan, penginapan, makanan, denai...'
                        : 'Search attractions, stays, food, trails...'
                  }
                  aria-label={isBm ? 'Cari tempat' : 'Search attractions, stays, food, trails'}
                  className="w-full bg-transparent text-[13px] font-medium text-white placeholder-stone-400 outline-none"
                />
                {searchQuery && !isListening ? (
                  <div className="flex items-center gap-1 ml-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSearchOpen(true);
                        runWebSearch(searchQuery);
                      }}
                      disabled={webSearch.isSearching}
                      className="px-2 py-1 rounded-full bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Globe className="w-3 h-3" />
                      <span>Web</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopListening();
                        clearVoiceError();
                        setSearchQuery('');
                        clearWebSearch();
                        setIsSearchOpen(false);
                      }}
                      aria-label="Clear search"
                      className="p-1 text-stone-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearVoiceError();
                      toggleListening();
                    }}
                    aria-label={
                      isListening
                        ? isBm
                          ? 'Henti carian suara'
                          : 'Stop voice search'
                        : isBm
                          ? 'Carian suara'
                          : 'Voice search'
                    }
                    aria-pressed={isListening}
                    title={
                      isListening
                        ? isBm
                          ? 'Henti mendengar'
                          : 'Stop listening'
                        : isBm
                          ? 'Cari dengan suara'
                          : 'Search by voice'
                    }
                    className={`p-1.5 -mr-1 rounded-full transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                      isListening
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-400/50 animate-pulse'
                        : 'text-stone-400 hover:text-emerald-300'
                    }`}
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>

            {isListening && (
              <div
                role="status"
                aria-live="polite"
                className="mt-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/90 border border-emerald-500/40 text-emerald-200 text-[11px] font-medium flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping shrink-0" />
                  <span className="truncate">
                    {interimTranscript
                      ? interimTranscript
                      : isBm
                        ? 'Mendengar suara anda... ketik mikrofon untuk berhenti'
                        : 'Listening... speak clearly or tap mic to stop'}
                  </span>
                </span>
              </div>
            )}

            {voiceError && !isListening && (
              <div
                role="alert"
                className="mt-1.5 px-3 py-2 rounded-xl bg-amber-950/95 border border-amber-500/40 text-amber-200 text-[11px] flex items-center justify-between gap-2 shadow-lg"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="leading-snug">{voiceError}</span>
                </span>
                <button
                  type="button"
                  onClick={clearVoiceError}
                  aria-label={isBm ? 'Tutup amaran suara' : 'Dismiss voice notice'}
                  className="p-1 text-amber-300 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Live Autocomplete + Web Search Dropdown */}
            {isSearchOpen && q.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 max-h-[68vh] overflow-y-auto rounded-2xl bg-[#0b1a14]/98 backdrop-blur-2xl border border-emerald-500/35 shadow-2xl p-2.5 z-50 text-stone-100 space-y-2">
                {totalResults === 0 ? (
                  <div className="px-2 py-1.5 text-center text-xs text-stone-400">
                    <p className="font-medium text-stone-300">
                      {isBm
                        ? `Tiada padanan direktori untuk "${searchQuery}"`
                        : `No local directory matches for "${searchQuery}"`}
                    </p>
                  </div>
                ) : (
                  <>
                    {matchingPlaces.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Compass className="w-3 h-3" />
                          <span>Places ({matchingPlaces.length})</span>
                        </div>
                        {matchingPlaces.map((place) => (
                          <button
                            key={place.id}
                            type="button"
                            onClick={() => {
                              setIsSearchOpen(false);
                              setSearchQuery('');
                              clearWebSearch();
                              if (onSelectPlace) onSelectPlace(place);
                              else onOpenMap();
                            }}
                            className="w-full p-2 rounded-xl hover:bg-[#12281f] text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <img
                              src={safeSrc(place.imageUrl, DEFAULT_PLACE_IMAGE)}
                              alt={place.name}
                              className="w-8 h-8 rounded-lg object-cover bg-stone-950 border border-white/10 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-emerald-300 truncate">
                                {place.name}
                              </div>
                              <div className="text-[10px] text-stone-400 truncate flex items-center gap-1 mt-0.5">
                                <span className="text-emerald-400 font-mono font-bold">
                                  {place.township}
                                </span>
                                <span>•</span>
                                <span className="capitalize">{place.category}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingEvents.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Calendar className="w-3 h-3" />
                          <span>Events ({matchingEvents.length})</span>
                        </div>
                        {matchingEvents.map((evt) => (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => {
                              setIsSearchOpen(false);
                              setSearchQuery('');
                              clearWebSearch();
                              if (onSelectEvent) onSelectEvent(evt);
                              else onOpenMap();
                            }}
                            className="w-full p-2 rounded-xl hover:bg-[#12281f] text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 shrink-0">
                              <Calendar className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-amber-300 truncate">
                                {evt.title}
                              </div>
                              <div className="text-[10px] text-stone-400 truncate">
                                {evt.date} • {evt.township}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {matchingTownships.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-teal-400 px-2 py-0.5 flex items-center gap-1 border-b border-white/5">
                          <Building2 className="w-3 h-3" />
                          <span>Townships ({matchingTownships.length})</span>
                        </div>
                        {matchingTownships.map((town) => (
                          <button
                            key={town}
                            type="button"
                            onClick={() => {
                              setIsSearchOpen(false);
                              setSearchQuery('');
                              clearWebSearch();
                              if (onSelectTownship) onSelectTownship(town);
                              else onOpenPortals();
                            }}
                            className="w-full p-2 rounded-xl hover:bg-[#12281f] text-left flex items-center gap-2 transition-colors cursor-pointer group"
                          >
                            <div className="p-1.5 rounded-lg bg-teal-500/20 text-teal-400 shrink-0">
                              <MapPin className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-xs text-stone-100 group-hover:text-teal-300 truncate">
                                {town}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <WebSearchResultsBlock
                  query={searchQuery}
                  language={language}
                  webSearch={webSearch}
                  onRunWebSearch={runWebSearch}
                  onClearWebSearch={clearWebSearch}
                  hasLocalResults={totalResults > 0}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <CamGoLogoAboutCard
        isOpen={isLogoAboutOpen}
        onClose={() => setIsLogoAboutOpen(false)}
        language={language}
      />
    </header>
  );
};
