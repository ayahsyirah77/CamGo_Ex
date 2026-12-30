import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BedDouble,
  Bike,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Car,
  CreditCard,
  Download,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Key,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  Printer,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Store,
  Ticket,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export type CommandTabId = 'safety' | 'ops' | 'users' | 'directory' | 'brand';

export interface CommandSheetTile {
  id: string;
  tab: CommandTabId;
  label: string;
  fullTitle: string;
  icon: React.FC<{ className?: string }>;
  iconClass: string;
  accentBorder: string;
  badge?: number | string;
  badgeAlert?: boolean;
  onClick: () => void;
}

export interface AdminMobileCommandSheetProps {
  isAdmin: boolean;
  activeTab?: CommandTabId;
  onChangeTab?: (tab: CommandTabId) => void;
  stats: {
    totalUsers: number;
    pageViews: number;
    newSignups: number;
    supportTickets: number;
  };
  recentActivities: Array<{ title: string; time: string }>;
  counts: {
    trails: number;
    overdueTrails: number;
    ticker: number;
    incidents: number;
    users: number;
    vendors: number;
    pendingVendors: number;
    places: number;
    stays: number;
    bikes: number;
    townships: number;
    gallery: number;
    tickets: number;
    jobs: number;
    visitors: number;
  };
  onOpenSection: (section: string) => void;
  onOpenVendorDashboard?: () => void;
  onExportSync: () => void;
  onSignInAdmin: () => void;
  onExitAdmin: () => void;
  onClose: () => void;
  onOpenHomeCards: () => void;
  onOpenParkingManager: () => void;
  onAddPlace: () => void;
  onAddGallery: () => void;
  onAddEvent: () => void;
  onAddUser: () => void;
}

const TAB_DEFS: Array<{ id: CommandTabId; label: string }> = [
  { id: 'safety', label: 'Safety' },
  { id: 'ops', label: 'Ops' },
  { id: 'users', label: 'Users' },
  { id: 'directory', label: 'Directory' },
  { id: 'brand', label: 'Brand/AR' },
];

export const AdminMobileCommandSheet: React.FC<AdminMobileCommandSheetProps> = ({
  isAdmin,
  activeTab: controlledTab,
  onChangeTab,
  stats,
  recentActivities,
  counts,
  onOpenSection,
  onOpenVendorDashboard,
  onExportSync,
  onSignInAdmin,
  onExitAdmin,
  onClose,
  onOpenHomeCards,
  onOpenParkingManager,
  onAddPlace,
  onAddGallery,
  onAddEvent,
  onAddUser,
}) => {
  const [internalTab, setInternalTab] = useState<CommandTabId>('safety');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (tab: CommandTabId) => {
    setInternalTab(tab);
    onChangeTab?.(tab);
  };
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [feedSheetOpen, setFeedSheetOpen] = useState(false);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);

  // Capture Escape when a mobile bottom sheet or inline search is open so parent Admin stays open
  useEffect(() => {
    if (!feedSheetOpen && !createSheetOpen && !searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (createSheetOpen) {
        setCreateSheetOpen(false);
      } else if (feedSheetOpen) {
        setFeedSheetOpen(false);
      } else if (searchOpen) {
        setSearchOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [createSheetOpen, feedSheetOpen, searchOpen]);

  const hasSafetyAlert =
    counts.overdueTrails > 0 || counts.incidents > 0 || counts.ticker > 0;
  const hasCriticalSafety = counts.overdueTrails > 0;

  const allTiles = useMemo<CommandSheetTile[]>(() => {
    const tiles: CommandSheetTile[] = [
      // 1. SAFETY (default)
      {
        id: 'trails',
        tab: 'safety',
        label: 'Trails',
        fullTitle: 'Trail Safety Passports',
        icon: Navigation,
        iconClass: 'text-rose-400',
        accentBorder: counts.overdueTrails > 0 ? 'border-rose-500/70' : 'border-white/10',
        badge: counts.overdueTrails > 0 ? counts.overdueTrails : counts.trails,
        badgeAlert: counts.overdueTrails > 0,
        onClick: () => onOpenSection('trails'),
      },
      {
        id: 'ticker',
        tab: 'safety',
        label: 'Ticker',
        fullTitle: 'Live Ticker Alerts Manager',
        icon: Radio,
        iconClass: 'text-amber-400',
        accentBorder: 'border-white/10',
        badge: counts.ticker > 0 ? counts.ticker : undefined,
        onClick: () => onOpenSection('ticker'),
      },
      {
        id: 'incidents',
        tab: 'safety',
        label: 'Hazards',
        fullTitle: 'Incident & Hazard Moderation',
        icon: ShieldAlert,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        badge: counts.incidents > 0 ? counts.incidents : undefined,
        onClick: () => onOpenSection('incidents'),
      },
      {
        id: 'broadcast',
        tab: 'safety',
        label: 'Broadcast',
        fullTitle: 'Live Broadcast Center',
        icon: Activity,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('broadcast'),
      },
      {
        id: 'tomtom',
        tab: 'safety',
        label: 'TomTom',
        fullTitle: 'TomTom Traffic Engine',
        icon: Key,
        iconClass: 'text-teal-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('tomtom'),
      },

      // 2. OPS
      {
        id: 'overview',
        tab: 'ops',
        label: 'Overview',
        fullTitle: 'Overview & KPI Stats',
        icon: BarChart3,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('overview'),
      },
      {
        id: 'visitors',
        tab: 'ops',
        label: 'Analytics',
        fullTitle: 'Visitor Counter & Analytics',
        icon: Globe,
        iconClass: 'text-cyan-400',
        accentBorder: 'border-white/10',
        badge: counts.visitors,
        onClick: () => onOpenSection('visitors'),
      },
      {
        id: 'sync',
        tab: 'ops',
        label: 'Sync',
        fullTitle: 'GitHub / Firebase Sync',
        icon: RefreshCw,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        onClick: onExportSync,
      },
      {
        id: 'manual',
        tab: 'ops',
        label: 'Manual',
        fullTitle: 'System Manual PDF',
        icon: FileText,
        iconClass: 'text-cyan-400',
        accentBorder: 'border-white/10',
        onClick: () => {
          const a = document.createElement('a');
          a.href = '/camgo_user_manual.pdf';
          a.download = 'CamGo_User_Manual.pdf';
          a.target = '_blank';
          a.rel = 'noreferrer';
          a.click();
        },
      },
      {
        id: 'feed',
        tab: 'ops',
        label: 'Feed',
        fullTitle: 'Recent Activity',
        icon: Activity,
        iconClass: 'text-amber-300',
        accentBorder: 'border-white/10',
        badge: recentActivities.length > 0 ? recentActivities.length : undefined,
        onClick: () => setFeedSheetOpen(true),
      },

      // 3. USERS
      {
        id: 'users',
        tab: 'users',
        label: 'Users',
        fullTitle: 'Registered App Users',
        icon: Users,
        iconClass: 'text-purple-400',
        accentBorder: 'border-white/10',
        badge: counts.users,
        onClick: () => onOpenSection('users'),
      },
      {
        id: 'onboarding',
        tab: 'users',
        label: 'SSM',
        fullTitle: 'SSM Business Verification',
        icon: Building2,
        iconClass: 'text-emerald-400',
        accentBorder: counts.pendingVendors > 0 ? 'border-amber-400/50' : 'border-white/10',
        badge: counts.pendingVendors > 0 ? counts.pendingVendors : counts.vendors,
        badgeAlert: counts.pendingVendors > 0,
        onClick: () => onOpenSection('onboarding'),
      },
      ...(onOpenVendorDashboard
        ? [
            {
              id: 'vendor-dashboard',
              tab: 'users' as CommandTabId,
              label: 'Vendors',
              fullTitle: 'Vendor Dashboard',
              icon: Store,
              iconClass: 'text-emerald-400',
              accentBorder: 'border-white/10',
              badge: counts.vendors,
              onClick: onOpenVendorDashboard,
            },
          ]
        : []),
      {
        id: 'chats',
        tab: 'users',
        label: 'Chats',
        fullTitle: 'Chat History Folders',
        icon: FolderOpen,
        iconClass: 'text-cyan-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('chats'),
      },

      // 4. DIRECTORY
      {
        id: 'places',
        tab: 'directory',
        label: 'Places',
        fullTitle: 'Directory Places',
        icon: MapPin,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        badge: counts.places,
        onClick: () => onOpenSection('places'),
      },
      {
        id: 'stays',
        tab: 'directory',
        label: 'Stays',
        fullTitle: 'Homestays & Stays',
        icon: BedDouble,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        badge: counts.stays,
        onClick: () => onOpenSection('stays'),
      },
      {
        id: 'bikes',
        tab: 'directory',
        label: 'Bikes',
        fullTitle: 'Motorbike & Scooter Rentals',
        icon: Bike,
        iconClass: 'text-cyan-400',
        accentBorder: 'border-white/10',
        badge: counts.bikes,
        onClick: () => onOpenSection('bikes'),
      },
      {
        id: 'townships',
        tab: 'directory',
        label: 'Hubs',
        fullTitle: 'Township Hubs',
        icon: Building2,
        iconClass: 'text-blue-400',
        accentBorder: 'border-white/10',
        badge: counts.townships,
        onClick: () => onOpenSection('townships'),
      },
      {
        id: 'gallery',
        tab: 'directory',
        label: 'Gallery',
        fullTitle: 'Photo Gallery',
        icon: ImageIcon,
        iconClass: 'text-cyan-400',
        accentBorder: 'border-white/10',
        badge: counts.gallery,
        onClick: () => onOpenSection('gallery'),
      },
      {
        id: 'tickets',
        tab: 'directory',
        label: 'Tickets',
        fullTitle: 'Ticket & Attraction Matrix',
        icon: Ticket,
        iconClass: 'text-rose-400',
        accentBorder: 'border-white/10',
        badge: counts.tickets,
        onClick: () => onOpenSection('tickets'),
      },
      {
        id: 'classifieds',
        tab: 'directory',
        label: 'Jobs',
        fullTitle: 'Classifieds & Jobs',
        icon: Briefcase,
        iconClass: 'text-teal-400',
        accentBorder: 'border-white/10',
        badge: counts.jobs,
        onClick: () => onOpenSection('classifieds'),
      },
      {
        id: 'lingo',
        tab: 'directory',
        label: 'Lingo',
        fullTitle: 'Local Lingo & Slang Manager',
        icon: BookOpen,
        iconClass: 'text-amber-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('lingo'),
      },

      // 5. BRAND/AR
      {
        id: 'appearance',
        tab: 'brand',
        label: 'BG',
        fullTitle: 'Main Page Background',
        icon: ImageIcon,
        iconClass: 'text-purple-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('appearance'),
      },
      {
        id: 'splash',
        tab: 'brand',
        label: 'Splash',
        fullTitle: 'Splash Screen & Ambient Audio',
        icon: Smartphone,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('splash'),
      },
      {
        id: 'ar_targets',
        tab: 'brand',
        label: 'WebAR',
        fullTitle: 'WebAR Stamp Targets',
        icon: Camera,
        iconClass: 'text-emerald-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('ar_targets'),
      },
      {
        id: 'partner_cards',
        tab: 'brand',
        label: 'Print QR',
        fullTitle: 'Print AR & QR Passport Cards',
        icon: Printer,
        iconClass: 'text-amber-300',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('partner_cards'),
      },
      {
        id: 'payments',
        tab: 'brand',
        label: 'RM30',
        fullTitle: 'RM30 Payment Gateway Notice',
        icon: CreditCard,
        iconClass: 'text-amber-400',
        accentBorder: 'border-white/10',
        onClick: () => onOpenSection('payments'),
      },
      {
        id: 'tool-cards',
        tab: 'brand',
        label: 'Cards',
        fullTitle: 'Mobile Glass Cards',
        icon: Smartphone,
        iconClass: 'text-indigo-400',
        accentBorder: 'border-white/10',
        onClick: onOpenHomeCards,
      },
      {
        id: 'tool-parking',
        tab: 'brand',
        label: 'Parking',
        fullTitle: 'Parking & EV Hubs',
        icon: Car,
        iconClass: 'text-amber-400',
        accentBorder: 'border-white/10',
        onClick: onOpenParkingManager,
      },
    ];
    return tiles;
  }, [
    counts,
    onExportSync,
    onOpenHomeCards,
    onOpenParkingManager,
    onOpenSection,
    onOpenVendorDashboard,
    recentActivities.length,
  ]);

  const trimmedQuery = query.trim().toLowerCase();
  const visibleTiles = useMemo(() => {
    if (trimmedQuery) {
      return allTiles.filter(
        (t) =>
          t.label.toLowerCase().includes(trimmedQuery) ||
          t.fullTitle.toLowerCase().includes(trimmedQuery) ||
          t.tab.toLowerCase().includes(trimmedQuery)
      );
    }
    return allTiles.filter((t) => t.tab === activeTab);
  }, [activeTab, allTiles, trimmedQuery]);

  const formatBadge = (b: number | string | undefined) => {
    if (b === undefined || b === null) return null;
    if (typeof b === 'number' && b > 999) return `${(b / 1000).toFixed(1)}k`;
    return String(b);
  };

  return (
    <div className="md:hidden h-[100dvh] w-full flex flex-col overflow-hidden bg-slate-950/90 backdrop-blur-xl text-stone-100 select-none">
      {/* 1. Compact Top Header Bar (44px–48px) */}
      <header className="shrink-0 h-12 px-2.5 flex items-center justify-between gap-2 bg-[#071410]/95 border-b border-emerald-500/25">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0 leading-none">
            <div className="text-[13px] font-heading font-black text-white truncate">
              CamGo Admin
            </div>
            <div className="text-[9px] font-mono uppercase tracking-widest text-emerald-400/90">
              Command Sheet
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onExportSync}
            aria-label="GitHub / Firebase Sync"
            title="GitHub / Firebase Sync"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-emerald-400 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <Download className="w-4 h-4" />
          </button>

          <a
            href="/camgo_user_manual.pdf"
            download="CamGo_User_Manual.pdf"
            target="_blank"
            rel="noreferrer"
            aria-label="System Manual (PDF)"
            title="System Manual (PDF)"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-cyan-400 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <FileText className="w-4 h-4" />
          </a>

          {!isAdmin ? (
            <button
              type="button"
              onClick={onSignInAdmin}
              aria-label="Sign in with Google (Admin)"
              title="Sign in with Google (Admin)"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/50 text-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onExitAdmin}
              aria-label="Exit Admin"
              title="Exit Admin"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-stone-900/90 hover:bg-rose-950/60 border border-white/10 hover:border-rose-500/40 text-stone-300 hover:text-rose-300 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="min-w-[36px] min-h-[36px] rounded-xl bg-[#10241c] hover:bg-[#173328] border border-white/15 text-stone-100 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 2. Inline KPI & Activity Strip (~36px–40px) */}
      <div className="shrink-0 h-10 px-2.5 flex items-center justify-between gap-2 bg-[#0a1914]/90 border-b border-white/10">
        <div className="flex items-center gap-1.5 text-[10.5px] font-mono tabular-nums text-stone-300 overflow-x-auto no-scrollbar whitespace-nowrap min-w-0">
          <span>
            <strong className="text-white font-black">{stats.totalUsers.toLocaleString()}</strong>{' '}
            <span className="text-stone-400">Users</span>
          </span>
          <span className="text-stone-600">·</span>
          <span>
            <strong className="text-cyan-300 font-black">{stats.pageViews.toLocaleString()}</strong>{' '}
            <span className="text-stone-400">Views</span>
          </span>
          <span className="text-stone-600">·</span>
          <span>
            <strong className="text-emerald-300 font-black">+{stats.newSignups}</strong>{' '}
            <span className="text-stone-400">New</span>
          </span>
          <span className="text-stone-600">·</span>
          <span>
            <strong className="text-amber-300 font-black">{stats.supportTickets}</strong>{' '}
            <span className="text-stone-400">Tickets</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setFeedSheetOpen(true)}
          className="shrink-0 h-6 px-2.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-[10px] font-bold text-emerald-200 inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-transform"
        >
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>Feed</span>
        </button>
      </div>

      {/* 3. Segmented Category Tabs + Search Toggle (~40px) */}
      <div className="shrink-0 px-2 py-1.5 bg-[#06110e]/95 border-b border-white/10 space-y-1.5">
        <div className="flex items-center gap-1">
          <div
            role="tablist"
            aria-label="Admin command categories"
            className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0"
          >
            {TAB_DEFS.map((tab) => {
              const isSelected = !trimmedQuery && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isSelected}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (trimmedQuery) setQuery('');
                  }}
                  className={`relative h-8 px-2.5 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/60'
                      : 'bg-stone-900/80 text-stone-300 hover:text-white border border-white/5'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'safety' && hasSafetyAlert && (
                    <span
                      className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                        hasCriticalSafety ? 'bg-rose-400 animate-pulse' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                const next = !prev;
                if (!next) setQuery('');
                return next;
              });
            }}
            aria-label="Search admin tools"
            className={`shrink-0 min-w-[34px] min-h-[34px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
              searchOpen || trimmedQuery
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-stone-900/80 border-white/10 text-stone-300'
            }`}
          >
            {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>
        </div>

        {searchOpen && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter any admin tool..."
              className="w-full h-9 pl-8 pr-8 rounded-xl bg-stone-900 border border-emerald-500/35 text-xs text-white placeholder:text-stone-500 focus:outline-none focus:border-emerald-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white cursor-pointer"
                aria-label="Clear filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4. 3-Column Dense Tile Grid (zero outer scroll) */}
      <div
        className={`flex-1 min-h-0 p-2.5 ${
          trimmedQuery ? 'overflow-y-auto' : 'overflow-hidden'
        }`}
      >
        {visibleTiles.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-stone-400">
            No matching admin tools.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {visibleTiles.map((tile) => {
              const Icon = tile.icon;
              const badgeStr = formatBadge(tile.badge);
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={tile.onClick}
                  title={tile.fullTitle}
                  className={`relative min-h-[78px] px-2 py-2.5 rounded-2xl bg-stone-900/85 hover:bg-stone-800/90 border ${tile.accentBorder} backdrop-blur-md flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-lg`}
                >
                  {badgeStr !== null && (
                    <span
                      className={`absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-mono font-black flex items-center justify-center leading-none border ${
                        tile.badgeAlert
                          ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                          : 'bg-stone-950/90 text-emerald-300 border-emerald-500/35'
                      }`}
                    >
                      {badgeStr}
                    </span>
                  )}
                  <span className="w-9 h-9 rounded-xl bg-stone-950/80 border border-white/10 flex items-center justify-center">
                    <Icon className={`w-4.5 h-4.5 ${tile.iconClass}`} />
                  </span>
                  <span className="text-[11px] font-bold text-stone-100 leading-tight text-center truncate max-w-full">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Anchored Bottom-Right + Create FAB */}
      <div className="shrink-0 px-3 pb-3 pt-1 flex items-center justify-between bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent">
        <span className="text-[10px] font-mono text-stone-500 uppercase tracking-wider truncate">
          {trimmedQuery
            ? `${visibleTiles.length} matches`
            : `${TAB_DEFS.find((t) => t.id === activeTab)?.label} · ${visibleTiles.length} tools`}
        </span>
        <button
          type="button"
          onClick={() => setCreateSheetOpen(true)}
          className="h-10 px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-xl shadow-emerald-950/80 border border-emerald-400/50 inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
        >
          <Plus className="w-4 h-4" />
          <span>Create</span>
        </button>
      </div>

      {/* Bottom Sheet: Recent Activity Feed */}
      {feedSheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-end"
          onClick={(e) => {
            e.stopPropagation();
            setFeedSheetOpen(false);
          }}
        >
          <div
            className="w-full max-h-[70dvh] rounded-t-3xl bg-[#071410] border-t border-emerald-500/35 p-4 flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>Recent Activity Feed</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setFeedSheetOpen(false);
                }}
                className="min-w-[34px] min-h-[34px] rounded-xl bg-white/5 text-stone-300 flex items-center justify-center cursor-pointer"
                aria-label="Close activity feed"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pb-2">
              {recentActivities.length === 0 ? (
                <div className="text-xs text-stone-400 italic p-4 text-center bg-stone-950/50 rounded-2xl border border-white/5">
                  No recent activity yet. Add places, gallery photos, or events to see live entries here.
                </div>
              ) : (
                recentActivities.map((act, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-2xl bg-stone-900/75 border border-white/5 text-xs flex items-center justify-between gap-2"
                  >
                    <span className="text-stone-200 font-medium">{act.title}</span>
                    <span className="text-[10px] text-stone-500 font-mono shrink-0">
                      {act.time}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Sheet: + Create Quick Actions */}
      {createSheetOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-[2px] flex items-end"
          onClick={(e) => {
            e.stopPropagation();
            setCreateSheetOpen(false);
          }}
        >
          <div
            className="w-full rounded-t-3xl bg-[#071410] border-t border-emerald-500/35 p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Plus className="w-4 h-4 text-emerald-400" />
                <span>Create New</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCreateSheetOpen(false);
                }}
                className="min-w-[34px] min-h-[34px] rounded-xl bg-white/5 text-stone-300 flex items-center justify-center cursor-pointer"
                aria-label="Close create menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pb-2">
              <button
                type="button"
                onClick={() => {
                  setCreateSheetOpen(false);
                  onAddPlace();
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-200 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Add New Place</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateSheetOpen(false);
                  onAddGallery();
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/35 text-cyan-200 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Add Gallery Photo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateSheetOpen(false);
                  onAddEvent();
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/35 text-amber-200 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Add Event</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateSheetOpen(false);
                  onAddUser();
                }}
                className="min-h-[56px] p-3 rounded-2xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/35 text-purple-200 text-xs font-bold flex items-center gap-2.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Add User</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
