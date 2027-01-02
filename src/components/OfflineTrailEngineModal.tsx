import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import L from 'leaflet';
import {
  Camera,
  Compass,
  MapPin,
  ShieldAlert,
  Clock,
  Navigation,
  Navigation2,
  CheckCircle2,
  AlertTriangle,
  Download,
  Copy,
  Check,
  X,
  Footprints,
  BatteryCharging,
  Battery,
  Sparkles,
  UserCheck,
  ExternalLink,
  FileText,
  Users,
  Wifi,
  WifiOff,
  ChevronRight,
  ChevronDown,
  MessageSquare,
  Send,
  Activity,
  Wind,
  CloudRain,
  Thermometer,
  Share2,
  Maximize2,
  Minimize2,
  RotateCcw,
  ArrowLeft,
  Crosshair,
  Info,
  Flashlight,
  Sunrise,
  Sunset,
  Sun,
  SlidersHorizontal,
  ArrowUp,
  BatteryWarning,
  VolumeX,
  Volume2,
  Siren,
  Smartphone,
  Zap,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Coffee,
  ShieldCheck,
  Award,
  Trash2,
} from 'lucide-react';
import {
  CAMERON_TRAILS,
  TrailRoute,
  computeRecommendedReturnHours,
  resolveTrailWithCurrentLocation,
} from '../data/trailsData';
import { auth } from '../lib/firebase';
import { isAllowedAdminEmail, isStrictAdminUser } from '../utils/adminAuth';
import { Language } from '../types';
import { HikerSafetySafeguardsBar } from './HikerSafetySafeguardsBar';
import { ActiveHikeSafetySuite } from './trails/ActiveHikeSafetySuite';
import { PreHikeChecklistModal } from './trails/PreHikeChecklistModal';
import {
  HikeSummaryCardData,
  HikeSummaryCardModal,
} from './trails/HikeSummaryCardModal';
import {
  AndroidApkDownloadBanner,
  NativeApkUpdateBanner,
} from './trails/TrailApkBanners';
import {
  NativeApkUpdateStatus,
  checkNativeApkUpdate,
  dismissAndroidApkDownloadBanner,
  dismissNativeApkUpdate,
  shouldShowAndroidApkDownloadBanner,
} from '../utils/apkReleaseHelper';
import { evaluateTrailMudRisk } from '../utils/trailRisk';
import { readCachedRidgeWeather } from '../services/ridgeWeather';
import {
  PreHikeChecklistData,
  loadPreHikeChecklistLocal,
} from '../utils/trailExtrasDb';
import {
  SavedEmergencyContact,
  isContactPickerSupported,
  loadSavedTrailContacts,
  normalizeContactPhone,
  pickEmergencyContact,
  removeSavedTrailContact,
  saveTrailContact,
} from '../utils/contactPicker';
import { notifyTrailAlert } from '../services/trailLiveOpsService';
import {
  registerTrailFcmToken,
  shouldShowIosPushInstallPrompt,
} from '../utils/trailPushRegistration';
import { UserProfile, firebaseService } from '../services/firebase';
import { weatherService, TrailSafetyStatus } from '../services/weather';
import {
  DeviceTelemetrySnapshot,
  TrailBreadcrumbPoint,
  TrailContactNotificationResult,
  TrailSafetySession,
  buildSafeCheckInWhatsAppMessage,
  buildSafeCheckoutWhatsAppUrl,
  buildSmsLink,
  buildTrailTrackingUrl,
  buildWhatsAppLink,
  clearCachedTrailSessionAndGps,
  dispatchTrailSessionSubscriberPush,
  fetchSessionPushSubscriptions,
  flushPendingTrailSessions,
  generateTrackingToken,
  getActiveTrailSessionFromIdb,
  getCachedActiveTrailSession,
  getQueuedTrailSessionCount,
  haversineDistanceMeters,
  isValidGpsCoord,
  markTrailSessionCheckedOut,
  markTrailSessionSos,
  pushLowBatteryAlertToSession,
  readLiveDeviceTelemetry,
  recordQuickPingLocation,
  requestMotionSensorPermissionIfNeeded,
  resolveBestSosCoordinates,
  saveCachedActiveTrailSession,
  sendInitialTrailCheckInAlert,
  subscribeDeviceTelemetry,
  syncTrailSessionToCloudOrQueue,
  triggerFiveMinuteAutoStartAlert,
  triggerInactivityStage2CriticalAlert,
  triggerOverdueTrailAlert,
  updateLastKnownMapGps,
  appendSessionTimelineEvent,
  buildDistressSmsUrl,
  flushBreadcrumbBatchToFirestore,
  getQueuedBreadcrumbCount,
  queueBreadcrumbForBatchSync,
  startOfflineBreadcrumbSyncListeners,
} from '../services/trailSafetyService';
import {
  BeaconSnapshot,
  DestinationArrivalRecord,
  DynamicEtaResult,
  EXTREME_GPS_OUTLIER_M,
  WEAK_GPS_ACCURACY_M,
  bufferTrailPingLocal,
  classifyTrailHikerStatus,
  computeDynamicTrailEta,
  deleteCompletedTrailTrack,
  dispatchImmediateTrailAlert,
  evaluateDestinationAndReturnTrip,
  flushPendingTrailTrackingData,
  recordAndSyncMotionEvent,
  syncTrailSessionShadowDoc,
} from '../services/trailTrackingStore';
import { recordVerifiedTrailCheckout } from '../services/trailPassportService';
import { TrailHikingPassportModal } from './TrailHikingPassportModal';
import { sendOrQueueEmergencySos, SosDispatchOutcome } from '../services/offlineSosQueue';
import { mintTrailStampOnEvent } from '../services/tripJournalService';
import { useCamGoSync } from '../context/CamGoSyncProvider';
import { usePersistentGeolocation, PersistentGpsPosition } from '../hooks/usePersistentGeolocation';
import {
  AutoEmergencyReason,
  FallInactivitySettings,
  useFallAndInactivityMonitor,
} from '../hooks/useFallAndInactivityMonitor';
import { useBatterySurvivalMode } from '../hooks/useBatterySurvivalMode';
import { MobileTrackingHelperBanner } from './MobileTrackingHelperBanner';
import {
  PreCheckInPermissionsModal,
  checkShouldBypassPermIntroModal,
} from './PreCheckInPermissionsModal';
import {
  evaluateTrailheadExitReminder,
  evaluateTransitSpeedAnomaly,
  isFixReliableForSafetyTimers,
  validateMalaysianPhone,
  validateOptionalEmail,
} from '../utils/trailCheckInSafety';
import { ModulePwaControls } from './ModulePwaControls';
import { TurnAroundPill, TurnAroundWarningBanner } from './TurnAroundTimer';
import { SurvivalModeOverlay } from './SurvivalModeOverlay';
import { FallCountdownOverlay } from './FallCountdownOverlay';
import { ActiveRestBanner, RestStopSheet } from './RestStopSheet';
import { SurvivalModeOledView } from './SurvivalModeOledView';
import { SafetySuiteSettingsPanel } from './SafetySuiteSettingsPanel';
import {
  OffRouteEvaluation,
  buildInitialBacktrackQueue,
  cacheMalaysiaSunsetClock,
  calculateBearingDegrees,
  clearActiveBreadcrumbsLocalStorage,
  computeTurnAroundStatus,
  evaluateBacktrackStep,
  evaluateOffRouteDistance,
  haversineMeters,
  loadActiveBreadcrumbsFromLocalStorage,
  saveActiveBreadcrumbsToLocalStorage,
} from '../utils/trailSafetyMath';
import {
  MORSE_SOS_STEPS,
  WaypointCueMatch,
  evaluateWaypointTurnCue,
  getOrResumeAudioContext,
  isVibrationMotorReady,
  playFallImpactAlarmPulse,
  playInactivityCheckPromptCue,
  playSummitCheckpointCue,
  playTurnLeftCue,
  playTurnRightCue,
  playUrgentOffTrailCue,
  vectorTiltDeltaDegrees,
} from '../utils/trailHaptics';
import { OfflineTrailMapsDownloadCard } from './OfflineTrailMapsDownloadCard';
import { downloadTrailOfflinePackage } from '../services/offlineTrailCache';
import {
  FullPageModalBackdrop,
  useResolvedModalAnimation,
} from './ModalBackdropShell';
import { exportHighlandTrailsGuidePdf } from '../utils/trailsGuidePdf';

interface OfflineTrailEngineModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  currentUser: UserProfile | null;
  onOpenAuth: () => void;
  onNavigateMainPage?: () => void;
}

function getCardinalDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function triggerProgrammaticDeepLink(href: string, openInNewTab: boolean): void {
  if (typeof document === 'undefined' || !href) return;
  const anchor = document.createElement('a');
  anchor.href = href;
  if (openInNewTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
  }, 180);
}

const TRAIL_COLORS: Record<number, string> = {
  1: '#ef4444',
  2: '#3b82f6',
  3: '#10b981',
  4: '#8b5cf6',
  5: '#f59e0b',
  6: '#ec4899',
  7: '#14b8a6',
  8: '#6366f1',
  9: '#d97706',
  10: '#84cc16',
  11: '#06b6d4',
  12: '#a855f7',
  13: '#f97316',
  14: '#7c3aed',
  15: '#e11d48',
  16: '#0ea5e9',
  17: '#f43f5e',
  18: '#06b6d4',
};

const FIVE_MINUTES_SEC = 5 * 60;

export const OfflineTrailEngineModal: React.FC<OfflineTrailEngineModalProps> = ({
  isOpen,
  onClose,
  language,
  currentUser,
  onOpenAuth,
  onNavigateMainPage,
}) => {
  const { recordCheckInOrArScan } = useCamGoSync();
  // Unlocked Map State (false: Quick Trail Check-In Form -> true: Trail Map)
  const [passportUnlocked, setPassportUnlocked] = useState(false);
  const [resumableSession, setResumableSession] = useState<TrailSafetySession | null>(null);
  const [isConfirmingResetSession, setIsConfirmingResetSession] = useState(false);
  const [isConfirmingEndHike, setIsConfirmingEndHike] = useState(false);
  const [isWeakGpsSignal, setIsWeakGpsSignal] = useState(false);
  const [weakGpsAccuracy, setWeakGpsAccuracy] = useState<number | null>(null);
  const [followMeEnabled, setFollowMeEnabled] = useState(true);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [elapsedRecordingSec, setElapsedRecordingSec] = useState(0);

  // Strictly restrict all isAdminTest demo trails to authenticated Admin accounts only
  const isStrictAdmin = useMemo(
    () => isStrictAdminUser(currentUser) || isAllowedAdminEmail(auth?.currentUser?.email),
    [currentUser, isOpen]
  );

  const availableTrails = useMemo(
    () => (isStrictAdmin ? CAMERON_TRAILS : CAMERON_TRAILS.filter((t) => !t.isAdminTest)),
    [isStrictAdmin]
  );

  // Selected Trail & Weather / Offline Cache State
  const [selectedTrail, setSelectedTrail] = useState<TrailRoute>(
    () => CAMERON_TRAILS.find((t) => !t.isAdminTest) || CAMERON_TRAILS[0]
  );
  const [selectedTrailId, setSelectedTrailId] = useState<string>('');

  // Ensure non-admin users can never remain on an admin-only demo trail
  useEffect(() => {
    if (!isStrictAdmin && selectedTrail.isAdminTest) {
      const fallback = CAMERON_TRAILS.find((t) => !t.isAdminTest) || CAMERON_TRAILS[0];
      setSelectedTrail(fallback);
      setSelectedTrailId('');
    }
  }, [isStrictAdmin, selectedTrail.isAdminTest]);
  const [isPreDownloading, setIsPreDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(100);
  const [cacheVerified, setCacheVerified] = useState(false);
  const [safetyStatus, setSafetyStatus] = useState<TrailSafetyStatus | null>(null);
  const [isPermitCapsuleOpen, setIsPermitCapsuleOpen] = useState(false);
  const [isFullScreenMap, setIsFullScreenMap] = useState(false);
  const [isSafetyBriefOpen, setIsSafetyBriefOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [isExportingGuidePdf, setIsExportingGuidePdf] = useState(false);

  const handleDownloadPdfGuide = useCallback(async () => {
    if (isExportingGuidePdf) return;
    setIsExportingGuidePdf(true);
    try {
      await exportHighlandTrailsGuidePdf({ language });
    } catch (err) {
      console.error('[OfflineTrailEngineModal] Failed to export PDF guide:', err);
    } finally {
      setIsExportingGuidePdf(false);
    }
  }, [isExportingGuidePdf, language]);

  // Utility Tool Modals & Image-2 Compass / Coordinate Overlay State
  const [isCompassModalOpen, setIsCompassModalOpen] = useState(false);
  const [isSunWeatherModalOpen, setIsSunWeatherModalOpen] = useState(false);
  const [compassHeading, setCompassHeading] = useState<number>(0);
  const [compassCumulativeDeg, setCompassCumulativeDeg] = useState<number>(0);
  const [compassSource, setCompassSource] = useState<'magnetic' | 'gps' | 'awaiting'>('awaiting');
  const [compassNeedsPermission, setCompassNeedsPermission] = useState<boolean>(false);
  const [compassOverlayLocked, setCompassOverlayLocked] = useState<boolean>(true);
  const [showRouteArrowGuide, setShowRouteArrowGuide] = useState<boolean>(false);
  const [beaconNowMs, setBeaconNowMs] = useState<number>(() => Date.now());
  const [copiedCoords, setCopiedCoords] = useState<boolean>(false);
  const lastCompassHeadingRef = useRef<number | null>(null);

  const [torchMode, setTorchMode] = useState<'off' | 'hardware' | 'screen'>('off');
  const [lightFunction, setLightFunction] = useState<'off' | 'torch' | 'sos_strobe'>('off');
  const [strobeLightOn, setStrobeLightOn] = useState<boolean>(true);
  const [torchBusy, setTorchBusy] = useState(false);
  const torchStreamRef = useRef<MediaStream | null>(null);
  const torchTrackRef = useRef<MediaStreamTrack | null>(null);
  const strobeTimerRef = useRef<number | null>(null);
  const lightFunctionRef = useRef<'off' | 'torch' | 'sos_strobe'>('off');

  // Leaflet Map Refs
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const activePolylineRef = useRef<L.Polyline | null>(null);
  const trailheadMarkerRef = useRef<L.CircleMarker | null>(null);
  const peakMarkerRef = useRef<L.CircleMarker | null>(null);
  const gpsMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const recordedStartMarkerRef = useRef<L.CircleMarker | null>(null);
  const breadcrumbLineRef = useRef<L.Polyline | null>(null);
  const backtrackGlowLineRef = useRef<L.Polyline | null>(null);
  const backtrackCoreLineRef = useRef<L.Polyline | null>(null);
  const backtrackTargetMarkerRef = useRef<L.CircleMarker | null>(null);
  const checkoutBeaconMarkerRef = useRef<L.Marker | null>(null);
  const arrivalBeaconMarkerRef = useRef<L.Marker | null>(null);
  const routeArrowLineRef = useRef<L.Polyline | null>(null);
  const routeArrowMarkerRef = useRef<L.Marker | null>(null);
  const markerAnimFrameRef = useRef<number | null>(null);
  const markerRenderedLatLngRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastDistFromDestRef = useRef<number | null>(null);
  const lastStepMotionAtRef = useRef<number>(0);
  const [liveDynamicEta, setLiveDynamicEta] = useState<DynamicEtaResult | null>(null);
  const [lastCheckoutBeacon, setLastCheckoutBeacon] = useState<BeaconSnapshot | null>(null);
  const [lastMotionNotice, setLastMotionNotice] = useState<string | null>(null);

  // Live GPS & Breadcrumb State
  const [isRecording, setIsRecording] = useState(false);
  const [pinnedStart, setPinnedStart] = useState<{ lat: number; lng: number } | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<TrailBreadcrumbPoint[]>([]);
  const breadcrumbsRef = useRef<TrailBreadcrumbPoint[]>(breadcrumbs);
  breadcrumbsRef.current = breadcrumbs;
  const [currentGps, setCurrentGps] = useState<{
    lat: number;
    lng: number;
    altitude: number;
    accuracy: number;
    hasRealFix: boolean;
  }>({
    lat: 4.4715,
    lng: 101.3805,
    altitude: 1440,
    accuracy: 12,
    hasRealFix: false,
  });

  // Real Device Telemetry State
  const [telemetry, setTelemetry] = useState<DeviceTelemetrySnapshot>({
    batteryPercent: null,
    isCharging: null,
    batterySupported: false,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    connectionType: 'cellular',
    effectiveType: '4g',
    downlinkMbps: null,
    rttMs: null,
    signalLevel: 'strong',
    signalLabel: 'Checking Signal...',
    signalLabelBm: 'Menyemak Isyarat...',
    signalBars: 4,
    gpsAccuracy: null,
    updatedAt: new Date().toISOString(),
  });

  // Safety Passport Form & Active Session State (Strict manual entry: all blank by default)
  const [hikerName, setHikerName] = useState('');
  const [hikerPhone, setHikerPhone] = useState(() => currentUser?.phone || '');
  const [groupSize, setGroupSize] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyContactEmail, setEmergencyContactEmail] = useState('');
  const [expectedHours, setExpectedHours] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingPassport, setIsSubmittingPassport] = useState(false);
  const [isPermGateOpen, setIsPermGateOpen] = useState(false);
  const [vehicleSpeedWarningKmh, setVehicleSpeedWarningKmh] = useState<number | null>(null);
  const [checkOutReminderReason, setCheckOutReminderReason] = useState<
    'trailhead_return' | 'road_speed' | null
  >(null);
  const [checkOutReminderDismissed, setCheckOutReminderDismissed] = useState(false);
  const lastSpeedFixRef = useRef<{ lat: number; lng: number; atMs: number } | null>(null);
  const maxDistFromTrailheadMRef = useRef<number>(0);
  const sustainedRoadSpeedHitsRef = useRef<number>(0);
  const checkOutReminderNotifiedRef = useRef<boolean>(false);

  // Client-side Contact Picker & Saved Emergency Contacts (localStorage only, zero Firestore writes)
  const [savedTrailContacts, setSavedTrailContacts] = useState<SavedEmergencyContact[]>(() =>
    loadSavedTrailContacts()
  );
  const [contactPickerSupported, setContactPickerSupported] = useState(false);
  const [isContactPopoverOpen, setIsContactPopoverOpen] = useState(false);
  const [contactPickerNote, setContactPickerNote] = useState<string | null>(null);
  const [multiPhoneChoices, setMultiPhoneChoices] = useState<{
    name?: string;
    phones: string[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    isContactPickerSupported().then((supported) => {
      if (active) setContactPickerSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  const applyEmergencyContactChoice = useCallback(
    (phone: string, name?: string) => {
      const normalized = normalizeContactPhone(phone);
      if (normalized) {
        setEmergencyContact(normalized);
      }
      if (name && name.trim()) {
        setEmergencyContactName((prev) => (prev.trim() ? prev : name.trim()));
      }
      setMultiPhoneChoices(null);
      setIsContactPopoverOpen(false);
      setContactPickerNote(null);
    },
    []
  );

  const handleBrowseContacts = async () => {
    setContactPickerNote(null);
    setMultiPhoneChoices(null);
    const result = await pickEmergencyContact();

    if (result.status === 'cancelled') {
      // Silent cancellation — never show an error banner
      return;
    }

    if (result.status === 'unsupported' || result.status === 'blocked') {
      const latestSaved = loadSavedTrailContacts();
      setSavedTrailContacts(latestSaved);
      if (latestSaved.length > 0) {
        setIsContactPopoverOpen(true);
      }
      setContactPickerNote(
        language === 'bm'
          ? result.status === 'blocked'
            ? 'Pelayar menyekat capaian kenalan (cth. mod iframe). Pilih daripada Kenalan Tersimpan atau taip nombor secara manual.'
            : 'Pemilih kenalan tidak disokong pada pelayar ini (cth. Safari iOS / desktop). Guna Kenalan Tersimpan atau taip nombor secara manual.'
          : result.status === 'blocked'
          ? 'Contact browsing is blocked in this browser view (e.g. iframe). Pick from Saved Contacts or type the number manually.'
          : 'Native contact browsing isn’t available on this browser (e.g. iOS Safari / desktop). Use Saved Contacts or type the number manually.'
      );
      return;
    }

    if (result.status === 'empty') {
      if (result.name) {
        setEmergencyContactName((prev) => (prev.trim() ? prev : result.name!.trim()));
      }
      setContactPickerNote(
        language === 'bm'
          ? 'Kenalan yang dipilih tiada nombor telefon yang sah. Sila taip secara manual.'
          : 'The selected contact has no valid phone number. Please enter it manually.'
      );
      return;
    }

    if (result.phones.length === 1) {
      applyEmergencyContactChoice(result.phones[0], result.name);
      return;
    }

    // Multiple phone numbers returned: let the hiker pick which one to fill
    if (result.name) {
      setEmergencyContactName((prev) => (prev.trim() ? prev : result.name!.trim()));
    }
    setMultiPhoneChoices({ name: result.name, phones: result.phones });
  };

  const [activeSession, setActiveSession] = useState<TrailSafetySession | null>(null);
  const [timeRemainingSeconds, setTimeRemainingSeconds] = useState<number>(0);
  const [isOverdue, setIsOverdue] = useState(false);
  const [safeCheckoutConfirm, setSafeCheckoutConfirm] = useState<{
    sessionId?: string;
    ownerUid?: string | null;
    trailName: string;
    contactName: string;
    whatsappUrl: string;
    rankUpMessage?: string | null;
    stats?: {
      distanceKm: string;
      durationLabel: string;
      avgPaceLabel: string;
      elevationGainM: number;
    };
    summaryData?: HikeSummaryCardData;
  } | null>(null);
  const [isTrailPassportOpen, setIsTrailPassportOpen] = useState(false);
  const [confirmDeleteCheckoutTrack, setConfirmDeleteCheckoutTrack] = useState(false);
  const [sensorPermissionAlert, setSensorPermissionAlert] = useState<string | null>(null);
  const [hapticsStatus, setHapticsStatus] = useState<'active' | 'unsupported' | 'blocked'>('active');
  const [preHikeChecklistDraft, setPreHikeChecklistDraft] =
    useState<PreHikeChecklistData | null>(() => loadPreHikeChecklistLocal('prehike_draft'));
  const [showPreHikeChecklistModal, setShowPreHikeChecklistModal] = useState(false);
  const [showSummaryCardModal, setShowSummaryCardModal] = useState(false);

  // Record Trail 5-Minute Start Alert Failsafe Prompt State
  const [showStartPromptModal, setShowStartPromptModal] = useState(false);
  const [startFailsafeRemainingSec, setStartFailsafeRemainingSec] = useState<number>(FIVE_MINUTES_SEC);
  const [autoStartTriggeredBanner, setAutoStartTriggeredBanner] =
    useState<TrailContactNotificationResult | null>(null);

  const [copiedTrackLink, setCopiedTrackLink] = useState<boolean>(false);

  // Quick Ping & Offline Auto-Sync State
  const [isQuickPinging, setIsQuickPinging] = useState<boolean>(false);
  const [quickPingFeedback, setQuickPingFeedback] = useState<{
    message: string;
    queuedOffline: boolean;
  } | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);

  // Alerts & Manual SOS Receipts
  const [initialAlertResult, setInitialAlertResult] =
    useState<TrailContactNotificationResult | null>(null);
  const [overdueAlertReceipt, setOverdueAlertReceipt] = useState<{
    triggeredAt: string;
    smsUrl: string;
    whatsappUrl: string;
    alertMessage: string;
    outcome: SosDispatchOutcome;
  } | null>(null);
  const [iosPushPromptDismissed, setIosPushPromptDismissed] = useState(false);
  const [showApkDownloadBanner, setShowApkDownloadBanner] = useState<boolean>(() =>
    shouldShowAndroidApkDownloadBanner()
  );
  const [nativeApkUpdate, setNativeApkUpdate] =
    useState<NativeApkUpdateStatus | null>(null);
  const trailPushRegisteredUidRef = useRef<string | null>(null);
  const [sosActive, setSosActive] = useState(false);
  const [manualSosDispatching, setManualSosDispatching] = useState(false);
  const [manualSosReceipt, setManualSosReceipt] = useState<{
    outcome: SosDispatchOutcome;
    coords: { lat: number; lng: number; accuracy: number | null; source: string };
    message: string;
    smsUrl: string;
    whatsappUrl: string;
    dispatchedAt: string;
  } | null>(null);
  const [copiedSos, setCopiedSos] = useState(false);
  const [isIceCardExpandedMobile, setIsIceCardExpandedMobile] = useState(false);

  // Offline Safety Suite State: Off-Route Geofence, Turn-Around Timer, Survival Mode & Backtrack
  const [offRouteEval, setOffRouteEval] = useState<OffRouteEvaluation | null>(null);
  const [isOffRouteAlertActive, setIsOffRouteAlertActive] = useState(false);
  const [isOffRouteMuted, setIsOffRouteMuted] = useState(false);
  const [turnAroundNowMs, setTurnAroundNowMs] = useState<number>(() => Date.now());
  const [isSurvivalMode, setIsSurvivalMode] = useState(false);
  const [batteryPromptDismissed, setBatteryPromptDismissed] = useState(false);
  const [lowBatteryToast, setLowBatteryToast] = useState<{ percent: number | null } | null>(null);
  const [isBacktrackActive, setIsBacktrackActive] = useState(false);
  const [backtrackQueue, setBacktrackQueue] = useState<[number, number][]>([]);
  const [backtrackNotice, setBacktrackNotice] = useState<string | null>(null);

  // Hardware Sensor Safety & Eyes-Free Haptic Navigation State
  const [pocketHapticNavEnabled, setPocketHapticNavEnabled] = useState<boolean>(true);
  const [activeWaypointCueBanner, setActiveWaypointCueBanner] = useState<WaypointCueMatch | null>(null);
  const [motionSensorDiagStatus, setMotionSensorDiagStatus] = useState<
    'idle' | 'testing' | 'active' | 'permission_needed' | 'unsupported'
  >('idle');
  const [motionSamplesCount, setMotionSamplesCount] = useState<number>(0);
  const [diagSamplePhase, setDiagSamplePhase] = useState<
    null | 'left' | 'right' | 'off_trail' | 'done'
  >(null);

  // Fall / Impact Spike Detection & Micro-Movement Smart Inactivity State
  const [isFallCountdownOpen, setIsFallCountdownOpen] = useState(false);
  const [fallCountdownSec, setFallCountdownSec] = useState(30);
  const [inactivityThresholdMins, setInactivityThresholdMins] = useState<15 | 30>(15);
  const [isMicroMotionRestingState, setIsMicroMotionRestingState] = useState(false);
  const [inactivityConfirmModalOpen, setInactivityConfirmModalOpen] = useState(false);
  const [inactivityConfirmSec, setInactivityConfirmSec] = useState(60);
  const [isArScannerOpen, setIsArScannerOpen] = useState(false);
  const [arScanResult, setArScanResult] = useState<string | null>(null);
  const [arCameraError, setArCameraError] = useState<string | null>(null);
  const arVideoRef = useRef<HTMLVideoElement | null>(null);
  const arStreamRef = useRef<MediaStream | null>(null);

  // Modular Safety Suite (45s Dead-Man's Switch, Rest Stop Timer, OLED Survival, Batch-Sync)
  const [safetySuiteSettings, setSafetySuiteSettings] = useState<FallInactivitySettings>({
    fallDetectionEnabled: true,
    inactivityCheckEnabled: true,
    sensitivity: 'medium',
    inactivityMinutes: 15,
  });
  const [isSafetySuitePanelOpen, setIsSafetySuitePanelOpen] = useState(false);
  const [isRestStopSheetOpen, setIsRestStopSheetOpen] = useState(false);
  const [isRestExpired, setIsRestExpired] = useState(false);
  const [restToastMsg, setRestToastMsg] = useState<string | null>(null);
  const [queuedBreadcrumbCount, setQueuedBreadcrumbCount] = useState(0);
  const [tempShowMapUntilMs, setTempShowMapUntilMs] = useState<number>(0);
  const restStartAnchorRef = useRef<{ lat: number; lng: number } | null>(null);
  const restExpiredSinceRef = useRef<number | null>(null);
  const restExpiredEscalatedRef = useRef<boolean>(false);

  // Mutable Refs for async listeners without stale closures
  const sosCancelTokenRef = useRef<number>(0);
  const currentGpsRef = useRef(currentGps);
  currentGpsRef.current = currentGps;
  const telemetryRef = useRef(telemetry);
  telemetryRef.current = telemetry;
  const activeSessionRef = useRef(activeSession);
  activeSessionRef.current = activeSession;
  const selectedTrailRef = useRef(selectedTrail);
  selectedTrailRef.current = selectedTrail;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const isFullScreenMapRef = useRef(isFullScreenMap);
  isFullScreenMapRef.current = isFullScreenMap;
  const followMeEnabledRef = useRef(followMeEnabled);
  followMeEnabledRef.current = followMeEnabled;
  const recordingPausedAtRef = useRef<number | null>(null);
  const totalPausedMsRef = useRef<number>(0);
  const resumeNeedsSegmentBreakRef = useRef<boolean>(false);
  const isSurvivalModeRef = useRef(isSurvivalMode);
  isSurvivalModeRef.current = isSurvivalMode;
  const isOffRouteMutedRef = useRef(isOffRouteMuted);
  isOffRouteMutedRef.current = isOffRouteMuted;
  const pocketHapticNavEnabledRef = useRef(pocketHapticNavEnabled);
  pocketHapticNavEnabledRef.current = pocketHapticNavEnabled;
  const languageRef = useRef(language);
  languageRef.current = language;
  const offRouteConsecutiveCountRef = useRef(0);
  const offRouteChimedRef = useRef(false);
  const offTrailSinceMsRef = useRef<number | null>(null);
  const lastOffTrailHapticMsRef = useRef<number>(0);
  const firedWaypointCuesRef = useRef<Set<string>>(new Set());
  const prevRealGpsRef = useRef<{ lat: number; lng: number } | null>(null);
  const autoCenteredFullScreenRef = useRef(false);
  const autoPingedOnOpenRef = useRef(false);
  const autoLowBatteryFiredRef = useRef(false);
  const diagTimersRef = useRef<number[]>([]);

  const lastMicroMotionAtRef = useRef<number>(Date.now());
  const hasSeenMotionEventsRef = useRef<boolean>(false);
  const gpsStationaryAnchorRef = useRef<{ lat: number; lng: number; sinceMs: number } | null>(null);
  const inactivityPromptFiredRef = useRef<boolean>(false);
  const prevAccelMagRef = useRef<number | null>(null);
  const lastSteadyAccelRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const impactSpikeRef = useRef<{
    atMs: number;
    preVector: { x: number; y: number; z: number };
    peakRotMag: number;
    minPostRotMag: number;
  } | null>(null);

  const overdueFiredRef = useRef<boolean>(false);
  const autoStartFiredRef = useRef<boolean>(false);
  const lastCloudSyncTsRef = useRef<number>(0);
  const safetyMonitorIntervalRef = useRef<number | null>(null);
  const isCheckingOutRef = useRef<boolean>(false);
  const [geoWatchStopped, setGeoWatchStopped] = useState<boolean>(false);
  const offlineSinceMsRef = useRef<number | null>(
    typeof navigator !== 'undefined' && navigator.onLine === false ? Date.now() : null
  );
  const offlineBufferedSinceOfflineRef = useRef<boolean>(false);

  // Subscribe to real Web API device telemetry (Battery + Network)
  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = subscribeDeviceTelemetry((snap) => {
      setTelemetry(snap);
    });
    return () => unsubscribe();
  }, [isOpen]);

  // Non-blocking APK release check (only runs inside native Capacitor APK; zero API calls on web/PWA)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    checkNativeApkUpdate()
      .then((status) => {
        if (!cancelled && status?.hasUpdate) {
          setNativeApkUpdate(status);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Silent flush of queued IndexedDB trail check-ins & Quick Pings on open, periodically, and whenever cellular data reconnects
  useEffect(() => {
    if (!isOpen) return;
    const handleWentOffline = () => {
      if (offlineSinceMsRef.current === null) {
        offlineSinceMsRef.current = Date.now();
      }
    };

    const syncQueue = async () => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        const flushedCount = await flushPendingTrailSessions();
        const activeSess = activeSessionRef.current;
        const offlineGapMs =
          offlineSinceMsRef.current !== null ? Date.now() - offlineSinceMsRef.current : 0;
        const shouldBroadcastRecovery =
          Boolean(activeSess && activeSess.status !== 'completed') &&
          offlineSinceMsRef.current !== null &&
          (offlineGapMs >= 90000 || (flushedCount > 0 && offlineGapMs >= 45000));

        if (activeSess && activeSess.status !== 'completed') {
          if (shouldBroadcastRecovery) {
            const nowIso = new Date().toISOString();
            const recoveredSess: TrailSafetySession = {
              ...activeSess,
              lastSignalRegainedAt: nowIso,
              offlineGapSeconds: Math.max(1, Math.round(offlineGapMs / 1000)),
              updatedAt: nowIso,
              lastUpdatedAt: nowIso,
            };
            const res = await syncTrailSessionToCloudOrQueue(recoveredSess, false);
            if (res.synced) {
              setActiveSession(recoveredSess);
              offlineSinceMsRef.current = null;
              offlineBufferedSinceOfflineRef.current = false;
              dispatchTrailSessionSubscriberPush(recoveredSess, 'signal_regained').catch(() => {});
            }
          } else {
            const res = await syncTrailSessionToCloudOrQueue(activeSess, false);
            if (res.synced) {
              offlineSinceMsRef.current = null;
              offlineBufferedSinceOfflineRef.current = false;
            }
          }
        } else {
          offlineSinceMsRef.current = null;
          offlineBufferedSinceOfflineRef.current = false;
        }
      } else {
        handleWentOffline();
      }
      const remaining = await getQueuedTrailSessionCount();
      setPendingSyncCount(remaining);
    };
    syncQueue();
    const retryInterval = window.setInterval(syncQueue, 25000);
    window.addEventListener('online', syncQueue);
    window.addEventListener('offline', handleWentOffline);
    return () => {
      window.clearInterval(retryInterval);
      window.removeEventListener('online', syncQueue);
      window.removeEventListener('offline', handleWentOffline);
    };
  }, [isOpen]);

  // Smooth compass heading helper (avoids 359->0 wrap spinning)
  const applyHeadingUpdate = useCallback((rawDeg: number, source: 'magnetic' | 'gps') => {
    const normalized = ((Math.round(rawDeg) % 360) + 360) % 360;
    const prev = lastCompassHeadingRef.current;
    if (prev === null) {
      lastCompassHeadingRef.current = normalized;
      setCompassCumulativeDeg(normalized);
    } else {
      let delta = normalized - prev;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      lastCompassHeadingRef.current = normalized;
      setCompassCumulativeDeg((curr) => curr + delta);
    }
    setCompassHeading(normalized);
    setCompassSource(source);
  }, []);

  // Real-time DeviceOrientationEvent Compass Listener when Compass modal, Full-Screen Map, or Backtrack HUD is active
  useEffect(() => {
    if (!isOpen || (!isCompassModalOpen && !isFullScreenMap && !isBacktrackActive)) return;

    const DOE = (typeof window !== 'undefined' ? (window as any).DeviceOrientationEvent : null);
    if (DOE && typeof DOE.requestPermission === 'function') {
      setCompassNeedsPermission(true);
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const anyEvt = event as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let heading: number | null = null;
      if (typeof anyEvt.webkitCompassHeading === 'number' && Number.isFinite(anyEvt.webkitCompassHeading)) {
        heading = anyEvt.webkitCompassHeading;
        setCompassNeedsPermission(false);
      } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        heading = (360 - event.alpha) % 360;
        setCompassNeedsPermission(false);
      }
      if (heading !== null) {
        applyHeadingUpdate(heading, 'magnetic');
      }
    };

    window.addEventListener('deviceorientationabsolute' as any, handleOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute' as any, handleOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [isOpen, isCompassModalOpen, isFullScreenMap, isBacktrackActive, applyHeadingUpdate]);

  // Cleanup hardware torch stream & diagnostic timers if modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsCompassModalOpen(false);
      setIsSunWeatherModalOpen(false);
      diagTimersRef.current.forEach((id) => window.clearTimeout(id));
      diagTimersRef.current = [];
      if (strobeTimerRef.current !== null) {
        window.clearTimeout(strobeTimerRef.current);
        strobeTimerRef.current = null;
      }
      lightFunctionRef.current = 'off';
      setLightFunction('off');
      setStrobeLightOn(true);
      if (torchTrackRef.current) {
        try {
          torchTrackRef.current.applyConstraints({ advanced: [{ torch: false } as any] }).catch(() => {});
        } catch {
          // ignore
        }
      }
      if (torchStreamRef.current) {
        torchStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      torchStreamRef.current = null;
      torchTrackRef.current = null;
      setTorchMode('off');
    }
  }, [isOpen]);

  // Fetch trail weather safety status & check resumable session on open (NO form auto-fill / pre-fill)
  useEffect(() => {
    if (!isOpen) return;

    const fetchSafety = async () => {
      const status = await weatherService.evaluateTrailSafety();
      setSafetyStatus(status);
      if (status?.sunset) {
        cacheMalaysiaSunsetClock(status.sunset);
      }
    };
    fetchSafety();

    const recoverActiveSession = async () => {
      let existingSession = getCachedActiveTrailSession();
      if (!existingSession) {
        existingSession = await getActiveTrailSessionFromIdb();
      }
      const isFreshActiveSession =
        existingSession &&
        existingSession.status !== 'completed' &&
        Date.now() - new Date(existingSession.startedAt).getTime() < 24 * 3600 * 1000;

      setResumableSession(isFreshActiveSession && existingSession ? existingSession : null);
    };
    void recoverActiveSession();
  }, [isOpen]);

  // Live 1s clock tick for Turn-Around Time, Sunset countdown & active recording elapsed timer
  useEffect(() => {
    if (!isOpen || !passportUnlocked) return;
    setTurnAroundNowMs(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setTurnAroundNowMs(now);
      if (isRecordingRef.current && recordingPausedAtRef.current === null) {
        const sess = activeSessionRef.current;
        const startIso = sess?.recordingStartedAt;
        if (startIso) {
          const startedMs = new Date(startIso).getTime();
          if (Number.isFinite(startedMs) && startedMs > 0) {
            const elapsedMs = Math.max(0, now - startedMs - totalPausedMsRef.current);
            setElapsedRecordingSec(Math.floor(elapsedMs / 1000));
          }
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOpen, passportUnlocked]);

  // Pause Leaflet animations when entering Black Box Survival Mode & restore layout on exit
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (isSurvivalMode) {
      try {
        map.stop();
      } catch {
        // Ignore stop errors
      }
    } else {
      const gps = currentGpsRef.current;
      if (gps.hasRealFix && gpsMarkerRef.current) {
        gpsMarkerRef.current.setLatLng([gps.lat, gps.lng]);
      }
      window.setTimeout(() => mapInstanceRef.current?.invalidateSize(), 120);
    }
  }, [isSurvivalMode]);

  // Silent Firestore + IndexedDB sync helper (throttled 30s normally, 90s in OLED Survival Mode)
  const persistSessionProgress = useCallback(
    async (updatedSession: TrailSafetySession, forceCloudSync = false) => {
      setActiveSession(updatedSession);
      saveCachedActiveTrailSession(
        updatedSession.status === 'completed' ? null : updatedSession
      );
      const now = Date.now();
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (!isOnline) {
        if (offlineSinceMsRef.current === null) {
          offlineSinceMsRef.current = now;
        }
        offlineBufferedSinceOfflineRef.current = true;
      }
      const throttleMs = isSurvivalModeRef.current ? 90000 : 30000;
      if (isOnline && !forceCloudSync && now - lastCloudSyncTsRef.current < throttleMs) {
        return;
      }
      lastCloudSyncTsRef.current = now;
      setIsSyncingCloud(true);
      let res: { synced: boolean; queuedOffline: boolean };
      try {
        res = await syncTrailSessionToCloudOrQueue(updatedSession, false);
      } finally {
        setIsSyncingCloud(false);
      }
      if (res.queuedOffline) {
        if (offlineSinceMsRef.current === null) {
          offlineSinceMsRef.current = now;
        }
        offlineBufferedSinceOfflineRef.current = true;
      } else if (res.synced && offlineBufferedSinceOfflineRef.current) {
        const offlineGapMs =
          offlineSinceMsRef.current !== null ? now - offlineSinceMsRef.current : 0;
        offlineSinceMsRef.current = null;
        offlineBufferedSinceOfflineRef.current = false;
        if (offlineGapMs >= 90000) {
          const recoveredAt = new Date().toISOString();
          const recoveryPayload: TrailSafetySession = {
            ...updatedSession,
            lastSignalRegainedAt: recoveredAt,
            offlineGapSeconds: Math.max(1, Math.round(offlineGapMs / 1000)),
          };
          setActiveSession(recoveryPayload);
          saveCachedActiveTrailSession(
            recoveryPayload.status === 'completed' ? null : recoveryPayload
          );
          dispatchTrailSessionSubscriberPush(recoveryPayload, 'signal_regained').catch(() => {});
        }
      }
      const queuedCount = await getQueuedTrailSessionCount();
      setPendingSyncCount(queuedCount);
    },
    []
  );

  // Auto Low-Battery Survival Mode Trigger (handled by useBatterySurvivalMode hook below;
  // legacy <=15% prompt kept as backup when modular hook is overridden off).
  useEffect(() => {
    if (!isOpen || !passportUnlocked) return;
    if (telemetry.batteryPercent === null || telemetry.isCharging === true) return;
    if (telemetry.batteryPercent > 15) {
      autoLowBatteryFiredRef.current = false;
      return;
    }

    const useLegacyLowBatteryEffect = false;
    if (useLegacyLowBatteryEffect && !isSurvivalMode && !batteryPromptDismissed && !autoLowBatteryFiredRef.current) {
      autoLowBatteryFiredRef.current = true;
      setIsSurvivalMode(true);
      setLowBatteryToast({ percent: telemetry.batteryPercent });

      const sess = activeSessionRef.current;
      if (sess && sess.status !== 'completed') {
        pushLowBatteryAlertToSession(
          sess,
          telemetry.batteryPercent,
          {
            lat: currentGpsRef.current.lat,
            lng: currentGpsRef.current.lng,
            altitude: currentGpsRef.current.altitude,
            accuracy: currentGpsRef.current.accuracy,
          },
          telemetry
        )
          .then((updated) => setActiveSession(updated))
          .catch(() => {});
      }

      const hideTimer = window.setTimeout(() => {
        setLowBatteryToast(null);
      }, 5000);
      return () => window.clearTimeout(hideTimer);
    }
  }, [
    isOpen,
    passportUnlocked,
    telemetry,
    isSurvivalMode,
    batteryPromptDismissed,
  ]);

  // Continuous persistent Geolocation watcher + 12s stalled heartbeat + visibilitychange recovery + Screen Wake Lock
  const handlePersistentTrailPosition = useCallback(
    async (pos: PersistentGpsPosition) => {
      if (!isValidGpsCoord(pos.lat, pos.lng)) return;

      const rawAccuracy =
        typeof pos.accuracy === 'number' && Number.isFinite(pos.accuracy)
          ? Math.round(pos.accuracy)
          : null;
      const accuracy = rawAccuracy ?? 15;

      // Reject only extreme canopy outliers (> 160m). Weak fixes (46m–160m) are kept so the
      // live pin never freezes on the initial coordinate under dense Cameron Highlands canopy.
      if (rawAccuracy !== null && rawAccuracy > EXTREME_GPS_OUTLIER_M) {
        setIsWeakGpsSignal(true);
        setWeakGpsAccuracy(rawAccuracy);
        const telSnap = await readLiveDeviceTelemetry(accuracy);
        setTelemetry(telSnap);
        return;
      }

      const isWeakFix = rawAccuracy !== null && rawAccuracy > WEAK_GPS_ACCURACY_M;
      setIsWeakGpsSignal(isWeakFix);
      setWeakGpsAccuracy(isWeakFix ? rawAccuracy : null);

      const altitude =
        typeof pos.altitude === 'number' && Number.isFinite(pos.altitude)
          ? Math.round(pos.altitude)
          : selectedTrailRef.current?.maxElevationM
          ? Math.max(1420, selectedTrailRef.current.maxElevationM - 180)
          : 1460;

      const loc = {
        lat: pos.lat,
        lng: pos.lng,
        altitude,
        accuracy,
        hasRealFix: true,
      };
      setCurrentGps(loc);

      // Compute implied speed for transit anomaly & strict multipath safety-timer gate
      const nowFixMs = Date.now();
      let impliedSpeedMps: number | null = null;
      const prevSpeedFix = lastSpeedFixRef.current;
      if (prevSpeedFix && nowFixMs > prevSpeedFix.atMs) {
        const dtSec = Math.max(1, (nowFixMs - prevSpeedFix.atMs) / 1000);
        if (dtSec <= 180) {
          impliedSpeedMps =
            haversineMeters(prevSpeedFix.lat, prevSpeedFix.lng, loc.lat, loc.lng) / dtSec;
        }
      }
      lastSpeedFixRef.current = { lat: loc.lat, lng: loc.lng, atMs: nowFixMs };

      const transitCheck = evaluateTransitSpeedAnomaly(
        typeof pos.speed === 'number' ? pos.speed : null,
        impliedSpeedMps
      );
      if (transitCheck.isVehicleSpeed && (rawAccuracy === null || rawAccuracy <= 50)) {
        setVehicleSpeedWarningKmh(transitCheck.speedKmh);
        sustainedRoadSpeedHitsRef.current += 1;
      } else {
        setVehicleSpeedWarningKmh(null);
        sustainedRoadSpeedHitsRef.current = Math.max(0, sustainedRoadSpeedHitsRef.current - 1);
      }

      // Fault #3 (Canopy Multipath Jump): reject fixes with accuracy > 35m or speed > 8 m/s
      // before updating the 5-minute stillness anchor or triggering off-trail warnings.
      const timerGate = isFixReliableForSafetyTimers(rawAccuracy, impliedSpeedMps);

      if (timerGate.reliable) {
        // Update GPS stationary anchor for Micro-Movement Smart Inactivity (>= 10m displacement resets anchor)
        const anchor = gpsStationaryAnchorRef.current;
        if (!anchor || haversineMeters(anchor.lat, anchor.lng, loc.lat, loc.lng) >= 10) {
          gpsStationaryAnchorRef.current = {
            lat: loc.lat,
            lng: loc.lng,
            sinceMs: nowFixMs,
          };
          inactivityPromptFiredRef.current = false;
          setIsMicroMotionRestingState(false);
        }
      }

      // Compass heading fallback: sensor heading -> GPS movement bearing (>= 5m displacement)
      const prevGpsPt = prevRealGpsRef.current;
      if (
        typeof pos.heading === 'number' &&
        Number.isFinite(pos.heading) &&
        lastCompassHeadingRef.current === null
      ) {
        applyHeadingUpdate(pos.heading, 'gps');
      } else if (prevGpsPt && lastCompassHeadingRef.current === null) {
        const moveDist = haversineMeters(prevGpsPt.lat, prevGpsPt.lng, loc.lat, loc.lng);
        if (moveDist >= 5) {
          const courseDeg = calculateBearingDegrees(prevGpsPt.lat, prevGpsPt.lng, loc.lat, loc.lng);
          applyHeadingUpdate(courseDeg, 'gps');
        }
      }
      prevRealGpsRef.current = { lat: loc.lat, lng: loc.lng };

      // Accidental #3: Trailhead exit / sustained road-speed check-out reminder
      const trail = selectedTrailRef.current;
      const activeSessNow = activeSessionRef.current;
      const isTrailSessionRunning =
        isRecordingRef.current ||
        Boolean(activeSessNow && activeSessNow.status !== 'completed');
      const trailheadCoord = trail?.coordinates?.[0];
      if (isTrailSessionRunning && activeSessNow && trailheadCoord && timerGate.reliable) {
        const distFromHead = haversineMeters(loc.lat, loc.lng, trailheadCoord[0], trailheadCoord[1]);
        if (distFromHead > maxDistFromTrailheadMRef.current) {
          maxDistFromTrailheadMRef.current = distFromHead;
        }
        const elapsedMins = activeSessNow.startedAt
          ? Math.max(0, (nowFixMs - new Date(activeSessNow.startedAt).getTime()) / 60000)
          : 0;
        const exitEval = evaluateTrailheadExitReminder({
          currentLat: loc.lat,
          currentLng: loc.lng,
          trailheadLat: trailheadCoord[0],
          trailheadLng: trailheadCoord[1],
          maxDistanceFromTrailheadM: maxDistFromTrailheadMRef.current,
          sustainedRoadSpeedHits: sustainedRoadSpeedHitsRef.current,
          elapsedMinutes: elapsedMins,
        });
        if (exitEval.shouldRemind && exitEval.reason) {
          setCheckOutReminderReason(exitEval.reason);
          if (
            !checkOutReminderNotifiedRef.current &&
            typeof window !== 'undefined' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            checkOutReminderNotifiedRef.current = true;
            try {
              new Notification(
                languageRef.current === 'bm'
                  ? 'Sudah selamat keluar? Sila daftar keluar'
                  : "Finished your hike? Tap I'm Safe / Check Out",
                {
                  body:
                    languageRef.current === 'bm'
                      ? 'CamGo mengesan anda kembali ke titik mula atau dalam kenderaan.'
                      : 'CamGo detected trailhead return or road speed. Check out to avoid overdue alerts.',
                }
              );
            } catch {
              // ignore notification constructor failures on restricted browsers
            }
          }
        }
      }

      // Off-Route Geofence Check (> 35m off active trail polyline for 10 consecutive seconds, 30s repeat throttle)
      if (timerGate.reliable && isTrailSessionRunning && trail?.coordinates?.length >= 2) {
        const evalRes = evaluateOffRouteDistance([loc.lat, loc.lng], trail.coordinates, {
          isBm: languageRef.current === 'bm',
        });
        setOffRouteEval(evalRes);
        const nowTime = Date.now();
        if (evalRes.distanceMeters > 35) {
          offRouteConsecutiveCountRef.current += 1;
          if (offTrailSinceMsRef.current === null) {
            offTrailSinceMsRef.current = nowTime;
          }
          if (nowTime - offTrailSinceMsRef.current >= 10000) {
            setIsOffRouteAlertActive(true);
            if (
              !isOffRouteMutedRef.current &&
              nowTime - lastOffTrailHapticMsRef.current >= 30000
            ) {
              lastOffTrailHapticMsRef.current = nowTime;
              offRouteChimedRef.current = true;
              playUrgentOffTrailCue(pocketHapticNavEnabledRef.current);
            }
          }
        } else if (evalRes.distanceMeters <= 25) {
          offRouteConsecutiveCountRef.current = 0;
          offTrailSinceMsRef.current = null;
          offRouteChimedRef.current = false;
          setIsOffRouteAlertActive(false);
          setIsOffRouteMuted(false);
        }

        // Eyes-Free Pocket Haptic Turn-by-Turn & Summit Cues (within 20m of vertex/summit)
        if (pocketHapticNavEnabledRef.current) {
          const cueMatch = evaluateWaypointTurnCue(
            loc.lat,
            loc.lng,
            trail.id,
            trail.coordinates,
            trail.peakCoordinates,
            firedWaypointCuesRef.current
          );
          if (cueMatch) {
            firedWaypointCuesRef.current.add(cueMatch.key);
            if (cueMatch.type === 'left') {
              playTurnLeftCue();
            } else if (cueMatch.type === 'right') {
              playTurnRightCue();
            } else {
              playSummitCheckpointCue();
            }
            setActiveWaypointCueBanner(cueMatch);
            window.setTimeout(() => {
              setActiveWaypointCueBanner((prev) =>
                prev && prev.key === cueMatch.key ? null : prev
              );
            }, 8000);
          }
        }
      }

      // Update Leaflet live pulsing GPS dot (smooth requestAnimationFrame interpolation),
      // accuracy circle & RED color when offline/critical alert
      const map = mapInstanceRef.current;
      const isDeviceOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      const liveSessForPin = activeSessionRef.current;
      const isCriticalPin =
        isDeviceOffline ||
        liveSessForPin?.status === 'sos' ||
        liveSessForPin?.status === 'motion_alert' ||
        liveSessForPin?.status === 'pre_alert' ||
        Boolean(liveSessForPin?.alertFlags?.hardDrop || liveSessForPin?.alertFlags?.extremeSlip);
      const pinColor = isCriticalPin
        ? '#dc2626'
        : isWeakFix
        ? '#f59e0b'
        : liveSessForPin?.isReturning || liveSessForPin?.status === 'returning'
        ? '#38bdf8'
        : '#0ea5e9';
      const pinGlow = isCriticalPin
        ? 'rgba(220,38,38,0.45)'
        : isWeakFix
        ? 'rgba(245,158,11,0.4)'
        : 'rgba(56,189,248,0.35)';

      if (map && !isSurvivalModeRef.current) {
        if (!accuracyCircleRef.current) {
          accuracyCircleRef.current = L.circle([loc.lat, loc.lng], {
            radius: Math.max(4, loc.accuracy || 10),
            color: pinColor,
            weight: 1.5,
            opacity: 0.55,
            fillColor: pinColor,
            fillOpacity: 0.16,
            interactive: false,
          }).addTo(map);
        } else {
          accuracyCircleRef.current.setLatLng([loc.lat, loc.lng]);
          accuracyCircleRef.current.setRadius(Math.max(4, loc.accuracy || 10));
          accuracyCircleRef.current.setStyle({ color: pinColor, fillColor: pinColor });
        }

        const dotIcon = L.divIcon({
          className: 'custom-gps-marker',
          html: `<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;"><span style="position:absolute;inset:0;border-radius:9999px;background:${pinGlow};animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span><div style="position:relative;width:14px;height:14px;background:${pinColor};border:3px solid #ffffff;border-radius:50%;box-shadow:0 0 12px ${pinColor};"></div></div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        if (!gpsMarkerRef.current) {
          gpsMarkerRef.current = L.marker([loc.lat, loc.lng], { icon: dotIcon }).addTo(map);
          markerRenderedLatLngRef.current = { lat: loc.lat, lng: loc.lng };
        } else {
          gpsMarkerRef.current.setIcon(dotIcon);
          const startPos = markerRenderedLatLngRef.current || { lat: loc.lat, lng: loc.lng };
          const moveM = haversineMeters(startPos.lat, startPos.lng, loc.lat, loc.lng);
          if (markerAnimFrameRef.current !== null) {
            window.cancelAnimationFrame(markerAnimFrameRef.current);
            markerAnimFrameRef.current = null;
          }
          if (moveM > 0.5 && moveM < 250 && typeof window.requestAnimationFrame === 'function') {
            const animStart = performance.now();
            const durationMs = 650;
            const dLat = loc.lat - startPos.lat;
            const dLng = loc.lng - startPos.lng;
            const step = (nowTs: number) => {
              const t = Math.min(1, (nowTs - animStart) / durationMs);
              const eased = 1 - Math.pow(1 - t, 3);
              const nextLat = startPos.lat + dLat * eased;
              const nextLng = startPos.lng + dLng * eased;
              gpsMarkerRef.current?.setLatLng([nextLat, nextLng]);
              markerRenderedLatLngRef.current = { lat: nextLat, lng: nextLng };
              if (t < 1) {
                markerAnimFrameRef.current = window.requestAnimationFrame(step);
              } else {
                markerAnimFrameRef.current = null;
              }
            };
            markerAnimFrameRef.current = window.requestAnimationFrame(step);
          } else {
            gpsMarkerRef.current.setLatLng([loc.lat, loc.lng]);
            markerRenderedLatLngRef.current = { lat: loc.lat, lng: loc.lng };
          }
        }

        if (followMeEnabledRef.current) {
          map.panTo([loc.lat, loc.lng], { animate: true, duration: 0.5 });
        } else if (isFullScreenMapRef.current && !autoCenteredFullScreenRef.current) {
          autoCenteredFullScreenRef.current = true;
          map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), 15), { animate: true });
        }
      }

      const activeSessForGps = activeSessionRef.current;
      const isTrailActiveForGps = Boolean(
        activeSessForGps && activeSessForGps.status !== 'completed'
      );
      await updateLastKnownMapGps({
        lat: loc.lat,
        lng: loc.lng,
        altitude: loc.altitude,
        accuracy: loc.accuracy,
        timestamp: new Date().toISOString(),
        source: 'map_watch',
        ...(isTrailActiveForGps
          ? {
              trailId: activeSessForGps!.trailId || trail?.id,
              trailName: activeSessForGps!.trailName || trail?.name,
            }
          : {}),
      });

      const liveTelemetry = await readLiveDeviceTelemetry(accuracy);
      setTelemetry(liveTelemetry);

      const sess = activeSessionRef.current;
      const isActiveTrackingSession = Boolean(sess && sess.status !== 'completed');
      const isUpgradingFromFallback =
        isActiveTrackingSession &&
        sess!.coordSource !== 'live_gps' &&
        sess!.coordSource !== 'map_watch';
      const shouldAutoPingOnOpen = isActiveTrackingSession && !autoPingedOnOpenRef.current;

      if (isRecordingRef.current || isActiveTrackingSession) {
        if (shouldAutoPingOnOpen) {
          autoPingedOnOpenRef.current = true;
        }
        const prevList = breadcrumbsRef.current;
        const last = prevList[prevList.length - 1];
        const distMoved = last
          ? haversineDistanceMeters(last.lat, last.lng, loc.lat, loc.lng)
          : 50;
        const elapsedSinceLastCrumbMs = last?.timestamp
          ? Date.now() - new Date(last.timestamp).getTime()
          : 999999;

        // Multipath spike filter: reject weak-signal jumps > 12 m/s or impossible jumps > 45 m/s
        // while preserving accurate intermediate fixes during hikes, canopy recovery & road/demo drives.
        const deltaSec = elapsedSinceLastCrumbMs / 1000;
        const isResumingSegment = resumeNeedsSegmentBreakRef.current;
        const impliedSpeedMps =
          last && !isResumingSegment && deltaSec > 0 ? distMoved / deltaSec : 0;
        const isTeleportSpike =
          Boolean(last) &&
          !isResumingSegment &&
          !isUpgradingFromFallback &&
          !shouldAutoPingOnOpen &&
          deltaSec > 0 &&
          deltaSec < 300 &&
          distMoved > 25 &&
          (impliedSpeedMps > 45 || (isWeakFix && impliedSpeedMps > 12));

        if (isTeleportSpike) {
          // Ignore wild multipath bounce so distance totals & breadcrumb path stay accurate
          return;
        }

        const isGoodAccuracy = accuracy === null || accuracy <= WEAK_GPS_ACCURACY_M;
        const movingDisplacementM = isRecordingRef.current ? 10 : 15;
        const isMovingSample =
          (isGoodAccuracy && distMoved >= movingDisplacementM) ||
          (distMoved >= 6 && elapsedSinceLastCrumbMs >= 15000);
        const isStationaryHeartbeat = elapsedSinceLastCrumbMs >= 25000; // 25s live beacon heartbeat
        const shouldAppendBreadcrumb =
          isResumingSegment ||
          isUpgradingFromFallback ||
          shouldAutoPingOnOpen ||
          isMovingSample ||
          isStationaryHeartbeat ||
          prevList.length === 0;

        const nowIso = new Date().toISOString();
        const newPt: TrailBreadcrumbPoint = {
          lat: loc.lat,
          lng: loc.lng,
          altitude: loc.altitude,
          time: new Date().toLocaleTimeString('en-MY', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          timestamp: nowIso,
          accuracy,
          isQuickPing: shouldAutoPingOnOpen || isUpgradingFromFallback,
          ...(isResumingSegment ? { segmentBreak: true } : {}),
          note: isUpgradingFromFallback
            ? 'Live GPS Acquired'
            : shouldAutoPingOnOpen
            ? 'App Open Quick Ping'
            : isResumingSegment
            ? 'Resumed Recording'
            : isWeakFix
            ? `Weak canopy fix (±${accuracy}m)`
            : undefined,
        };

        const nextList = shouldAppendBreadcrumb ? [...prevList, newPt] : prevList;
        if (shouldAppendBreadcrumb) {
          if (isResumingSegment) {
            resumeNeedsSegmentBreakRef.current = false;
          }
          breadcrumbsRef.current = nextList;
          setBreadcrumbs(nextList);
          saveActiveBreadcrumbsToLocalStorage(nextList);
          // Module 4: Queue slim breadcrumb in IndexedDB + subcollection ping buffer
          if (sess && sess.status !== 'completed') {
            void queueBreadcrumbForBatchSync(sess.id, newPt).then(() => {
              void getQueuedBreadcrumbCount(sess.id).then(setQueuedBreadcrumbCount);
            });
            const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
            void bufferTrailPingLocal({
              sessionId: sess.id,
              lat: loc.lat,
              lng: loc.lng,
              accuracy,
              altitude: loc.altitude,
              speed: typeof pos.speed === 'number' && Number.isFinite(pos.speed) ? pos.speed : null,
              heading: typeof pos.heading === 'number' && Number.isFinite(pos.heading) ? pos.heading : null,
              recordedAt: nowIso,
              source: isOnlineNow ? 'gps' : 'cached',
              batteryPercent: liveTelemetry.batteryPercent,
              isOnline: isOnlineNow,
            }).then(() => {
              if (isOnlineNow) {
                void flushPendingTrailTrackingData(sess.id);
              }
            });
          }
        } else if (nextList.length > 0) {
          saveActiveBreadcrumbsToLocalStorage(nextList);
        }

        if (map && !isSurvivalModeRef.current && nextList.length > 0) {
          const segments: [number, number][][] = [];
          for (const b of nextList) {
            if (!segments.length || b.segmentBreak) {
              segments.push([[b.lat, b.lng]]);
            } else {
              segments[segments.length - 1].push([b.lat, b.lng]);
            }
          }
          const drawableSegments = segments.filter((seg) => seg.length > 1);
          if (drawableSegments.length > 0) {
            if (!breadcrumbLineRef.current) {
              breadcrumbLineRef.current = L.polyline(drawableSegments as any, {
                color: '#38bdf8',
                weight: 4,
                opacity: 0.95,
              }).addTo(map);
            } else {
              breadcrumbLineRef.current.setLatLngs(drawableSegments as any);
            }
          }
          if (!recordedStartMarkerRef.current) {
            recordedStartMarkerRef.current = L.circleMarker(
              [nextList[0].lat, nextList[0].lng],
              {
                radius: 7,
                color: '#ffffff',
                weight: 2.5,
                fillColor: '#10b981',
                fillOpacity: 1,
              }
            )
              .bindTooltip('Recorded Start', { direction: 'top' })
              .addTo(map);
          }
        }

        if (sess && sess.status !== 'completed') {
          let totalDist = 0;
          let elevGain = 0;
          for (let i = 1; i < nextList.length; i += 1) {
            const prevPt = nextList[i - 1];
            const curPt = nextList[i];
            if (curPt.segmentBreak) continue;
            totalDist += haversineDistanceMeters(
              prevPt.lat,
              prevPt.lng,
              curPt.lat,
              curPt.lng
            );
            if (
              typeof prevPt.altitude === 'number' &&
              typeof curPt.altitude === 'number' &&
              curPt.altitude > prevPt.altitude
            ) {
              elevGain += curPt.altitude - prevPt.altitude;
            }
          }
          const startRecMs = sess.recordingStartedAt
            ? new Date(sess.recordingStartedAt).getTime()
            : 0;
          const activeElapsedSec =
            startRecMs > 0
              ? Math.max(
                  0,
                  Math.floor(
                    ((recordingPausedAtRef.current ?? Date.now()) -
                      startRecMs -
                      totalPausedMsRef.current) /
                      1000
                  )
                )
              : 0;

          // Compute dynamic ETA + Destination Arrival Silent Monitoring + Return-Trip Detection
          const trailStart = trail?.coordinates?.[0] || (nextList[0] ? [nextList[0].lat, nextList[0].lng] : null);
          const trailDest =
            trail?.peakCoordinates ||
            (trail?.coordinates?.length ? trail.coordinates[trail.coordinates.length - 1] : null);
          let nextArrivalRecord: DestinationArrivalRecord | null | undefined = sess.arrivalRecord;
          let nextIsAtDestination = Boolean(sess.isAtDestination);
          let nextIsReturning = Boolean(sess.isReturning);
          let nextStatus = sess.status;
          let nextInactivityState = sess.inactivityState || 'active';

          if (trailStart && trailDest) {
            const retEval = evaluateDestinationAndReturnTrip({
              currentLat: loc.lat,
              currentLng: loc.lng,
              startLat: trailStart[0],
              startLng: trailStart[1],
              destLat: trailDest[0],
              destLng: trailDest[1],
              alreadyArrived: nextIsAtDestination,
              headingDeg: typeof pos.heading === 'number' ? pos.heading : null,
              speedMps: typeof pos.speed === 'number' ? pos.speed : impliedSpeedMps,
              hasStepMotion: Date.now() - lastStepMotionAtRef.current < 45_000,
              prevDistanceFromDestM: lastDistFromDestRef.current,
            });
            lastDistFromDestRef.current = retEval.distanceToDestinationM;

            if (retEval.atDestination && !nextIsAtDestination) {
              nextIsAtDestination = true;
              nextInactivityState = 'silent_destination';
              nextArrivalRecord = {
                lat: loc.lat,
                lng: loc.lng,
                altitude: loc.altitude,
                accuracy,
                arrivedAt: nowIso,
                destinationName: trail?.peakName || trail?.name || sess.trailName,
                outboundPingCount: nextList.length,
                outboundDistanceMeters: Math.round(totalDist),
                outboundTrack: nextList.slice(-200).map((b) => ({
                  lat: b.lat,
                  lng: b.lng,
                  altitude: b.altitude,
                  timestamp: b.timestamp,
                })),
              };
              if (map && !isSurvivalModeRef.current && !arrivalBeaconMarkerRef.current) {
                const arrIcon = L.divIcon({
                  className: 'arrival-beacon-pin',
                  html: '<div style="padding:2px 6px;border-radius:9999px;background:#0d9488;color:#fff;border:2px solid #fff;font-size:10px;font-weight:800;box-shadow:0 2px 10px rgba(0,0,0,0.45);white-space:nowrap;">🏁 Arrived</div>',
                  iconSize: [72, 22],
                  iconAnchor: [36, 11],
                });
                arrivalBeaconMarkerRef.current = L.marker([loc.lat, loc.lng], { icon: arrIcon })
                  .bindTooltip(`Destination arrived ${new Date(nowIso).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}`, { direction: 'top' })
                  .addTo(map);
              }
            }

            if (nextIsAtDestination && !nextIsReturning && retEval.returningDetected) {
              nextIsReturning = true;
              nextStatus = 'returning';
              nextInactivityState = 'returning';
            }
          }

          const targetForEta = nextIsReturning ? trailStart : trailDest;
          const etaResult = targetForEta
            ? computeDynamicTrailEta({
                currentLat: loc.lat,
                currentLng: loc.lng,
                targetLat: targetForEta[0],
                targetLng: targetForEta[1],
                recentSpeedMps:
                  typeof pos.speed === 'number' && Number.isFinite(pos.speed) && pos.speed > 0.25
                    ? pos.speed
                    : impliedSpeedMps > 0.25 && impliedSpeedMps < 2.2
                    ? impliedSpeedMps
                    : null,
                direction: nextIsReturning ? 'return' : 'outbound',
              })
            : null;
          if (etaResult) {
            setLiveDynamicEta(etaResult);
          }

          const nextAlertFlags = {
            ...(sess.alertFlags || {
              hardDrop: false,
              extremeSlip: false,
              preAlert: false,
              inactivityPrompt: false,
              offTrail: false,
              weakSignal: false,
              offlineCritical: false,
            }),
            weakSignal: isWeakFix,
            offlineCritical: typeof navigator !== 'undefined' && navigator.onLine === false,
          };

          const elapsedSinceLastCloudSyncMs = Date.now() - lastCloudSyncTsRef.current;
          const forceCloudSync =
            isUpgradingFromFallback ||
            shouldAutoPingOnOpen ||
            isResumingSegment ||
            (nextIsAtDestination && !sess.isAtDestination) ||
            (nextIsReturning && !sess.isReturning) ||
            (isMovingSample && distMoved >= 15) ||
            elapsedSinceLastCloudSyncMs >= 25000;

          const nextSessionPayload: TrailSafetySession = {
            ...sess,
            status: nextStatus,
            lastKnownCoords: `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`,
            lastKnownLat: loc.lat,
            lastKnownLng: loc.lng,
            currentAltitude: loc.altitude,
            totalDistanceMeters: Math.round(totalDist),
            elevationGainM: Math.round(elevGain),
            elapsedRecordingSec: activeElapsedSec,
            totalPausedMs: totalPausedMsRef.current,
            isPaused: recordingPausedAtRef.current !== null,
            currentLocation: {
              lat: loc.lat,
              lng: loc.lng,
              altitude: loc.altitude,
              accuracy,
              batteryLevel: liveTelemetry.batteryPercent,
            },
            coordSource: 'map_watch',
            lastPingAt: nowIso,
            currentEta: etaResult && !nextIsReturning ? etaResult.etaIso : sess.currentEta ?? null,
            returnEta: etaResult && nextIsReturning ? etaResult.etaIso : sess.returnEta ?? null,
            isAtDestination: nextIsAtDestination,
            isReturning: nextIsReturning,
            arrivalRecord: nextArrivalRecord ?? null,
            inactivityState: nextInactivityState,
            alertFlags: nextAlertFlags,
            lastQuickPingAt:
              shouldAutoPingOnOpen || isUpgradingFromFallback
                ? nowIso
                : sess.lastQuickPingAt,
            breadcrumbs: nextList,
            telemetry: liveTelemetry,
            updatedAt: nowIso,
            lastUpdatedAt: nowIso,
          };

          await persistSessionProgress(nextSessionPayload, forceCloudSync);
          if (forceCloudSync) {
            void syncTrailSessionShadowDoc(sess.id, {
              userId: sess.userId || sess.uid || null,
              hikerName: sess.hikerName,
              trailId: sess.trailId,
              trailName: sess.trailName,
              status: nextSessionPayload.status,
              lastKnownLocation: {
                lat: loc.lat,
                lng: loc.lng,
                altitude: loc.altitude,
                accuracy,
                recordedAt: nowIso,
              },
              lastPingAt: nowIso,
              currentEta: nextSessionPayload.currentEta ?? null,
              returnEta: nextSessionPayload.returnEta ?? null,
              inactivityState: nextInactivityState,
              alertFlags: nextAlertFlags,
              arrivalRecord: nextArrivalRecord ?? null,
              batteryPercent: liveTelemetry.batteryPercent,
              isOnline: liveTelemetry.isOnline,
              emergencyContactName: sess.emergencyContactName,
              emergencyContactPhone: sess.emergencyContactPhone || sess.emergencyContact,
            });
          }
        }
      }
    },
    [applyHeadingUpdate, persistSessionProgress]
  );

  const {
    gpsStatus: trailGpsStatus,
    errorCode: trailGpsErrorCode,
    errorMessage: trailGpsErrorMessage,
    lastFixAt: trailLastFixAt,
    lastAccuracyM: trailLastAccuracyM,
    preciseLocationWarning: trailPreciseLocationWarning,
    wakeLockSupported: trailWakeLockSupported,
    wakeLockActive: trailWakeLockActive,
    wakeLockNoticeState: trailWakeLockNoticeState,
    keepAwakeEnabled: trailKeepAwakeEnabled,
    setKeepAwakeEnabled: setTrailKeepAwakeEnabled,
    forceRefreshFix: forceRefreshTrailGps,
    stopWatcher: stopTrailGpsWatch,
  } = usePersistentGeolocation({
    isActive: isOpen && !geoWatchStopped,
    wakeLockEnabledWhenActive:
      isOpen && passportUnlocked && (isRecording || sosActive) && !isSurvivalMode,
    heartbeatIntervalMs: 10000,
    staleThresholdMs: 25000,
    lowPowerPollingIntervalMs:
      isSurvivalMode || activeSession?.status === 'resting' ? 180000 : null,
    onPositionFix: handlePersistentTrailPosition,
    onErrorFix: (code, msg) => {
      console.warn(`[TrailEngine] Persistent GPS notice (code ${code}):`, msg);
    },
  });

  // Initialize / Clean up Leaflet Map when Interactive Map view is active
  useEffect(() => {
    if (!isOpen || !passportUnlocked || !mapContainerRef.current) {
      return;
    }

    if (!mapInstanceRef.current) {
      const initialCenter = selectedTrailRef.current.coordinates[0] || [4.4715, 101.3805];
      const map = L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: 14,
        zoomControl: false,
      });

      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: '© OpenTopoMap (CC-BY-SA) | OpenStreetMap',
      }).addTo(map);

      mapInstanceRef.current = map;
      map.on('dragstart', () => {
        setFollowMeEnabled(false);
      });

      const gps = currentGpsRef.current;
      if (gps.hasRealFix) {
        accuracyCircleRef.current = L.circle([gps.lat, gps.lng], {
          radius: Math.max(4, gps.accuracy || 10),
          color: '#38bdf8',
          weight: 1.5,
          opacity: 0.55,
          fillColor: '#38bdf8',
          fillOpacity: 0.16,
          interactive: false,
        }).addTo(map);

        const blueDotIcon = L.divIcon({
          className: 'custom-gps-marker',
          html: '<div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;"><span style="position:absolute;inset:0;border-radius:9999px;background:rgba(56,189,248,0.35);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span><div style="position:relative;width:14px;height:14px;background:#0ea5e9;border:3px solid #ffffff;border-radius:50%;box-shadow:0 0 12px rgba(56,189,248,0.95);"></div></div>',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        gpsMarkerRef.current = L.marker([gps.lat, gps.lng], { icon: blueDotIcon }).addTo(map);
      }

      if (breadcrumbs.length > 0) {
        recordedStartMarkerRef.current = L.circleMarker(
          [breadcrumbs[0].lat, breadcrumbs[0].lng],
          {
            radius: 7,
            color: '#ffffff',
            weight: 2.5,
            fillColor: '#10b981',
            fillOpacity: 1,
          }
        )
          .bindTooltip('Recorded Start', { direction: 'top' })
          .addTo(map);

        const segs: [number, number][][] = [];
        for (const b of breadcrumbs) {
          if (!segs.length || b.segmentBreak) segs.push([[b.lat, b.lng]]);
          else segs[segs.length - 1].push([b.lat, b.lng]);
        }
        const drawable = segs.filter((s) => s.length > 1);
        if (drawable.length > 0) {
          breadcrumbLineRef.current = L.polyline(drawable as any, {
            color: '#38bdf8',
            weight: 4,
            opacity: 0.95,
          }).addTo(map);
        }
      }
    }

    const resizeTimer = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 200);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      observer = new ResizeObserver(() => {
        mapInstanceRef.current?.invalidateSize();
      });
      observer.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(resizeTimer);
      observer?.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        activePolylineRef.current = null;
        trailheadMarkerRef.current = null;
        peakMarkerRef.current = null;
        gpsMarkerRef.current = null;
        accuracyCircleRef.current = null;
        recordedStartMarkerRef.current = null;
        breadcrumbLineRef.current = null;
        backtrackGlowLineRef.current = null;
        backtrackCoreLineRef.current = null;
        backtrackTargetMarkerRef.current = null;
        checkoutBeaconMarkerRef.current = null;
        arrivalBeaconMarkerRef.current = null;
        if (markerAnimFrameRef.current !== null) {
          window.cancelAnimationFrame(markerAnimFrameRef.current);
          markerAnimFrameRef.current = null;
        }
        markerRenderedLatLngRef.current = null;
      }
    };
  }, [isOpen, passportUnlocked]);

  // Keep Leaflet multi-segment breadcrumb polyline & Start pin synchronized
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !passportUnlocked || isSurvivalMode) return;

    if (breadcrumbs.length > 0 && !recordedStartMarkerRef.current) {
      recordedStartMarkerRef.current = L.circleMarker(
        [breadcrumbs[0].lat, breadcrumbs[0].lng],
        {
          radius: 7,
          color: '#ffffff',
          weight: 2.5,
          fillColor: '#10b981',
          fillOpacity: 1,
        }
      )
        .bindTooltip('Recorded Start', { direction: 'top' })
        .addTo(map);
    }

    const segs: [number, number][][] = [];
    for (const b of breadcrumbs) {
      if (!segs.length || b.segmentBreak) segs.push([[b.lat, b.lng]]);
      else segs[segs.length - 1].push([b.lat, b.lng]);
    }
    const drawable = segs.filter((s) => s.length > 1);
    if (drawable.length > 0) {
      if (!breadcrumbLineRef.current) {
        breadcrumbLineRef.current = L.polyline(drawable as any, {
          color: '#38bdf8',
          weight: 4,
          opacity: 0.95,
        }).addTo(map);
      } else {
        breadcrumbLineRef.current.setLatLngs(drawable as any);
      }
    } else if (breadcrumbLineRef.current) {
      breadcrumbLineRef.current.remove();
      breadcrumbLineRef.current = null;
    }
  }, [breadcrumbs, passportUnlocked, isSurvivalMode]);

  // Auto-advance "Retrace My Steps" backtrack queue when user reaches within 12m of target waypoint
  useEffect(() => {
    if (!isBacktrackActive || backtrackQueue.length <= 1) return;
    const step = evaluateBacktrackStep(
      backtrackQueue,
      [currentGps.lat, currentGps.lng],
      compassHeading
    );
    if (step.updatedQueue.length !== backtrackQueue.length) {
      setBacktrackQueue(step.updatedQueue);
    }
  }, [isBacktrackActive, backtrackQueue, currentGps.lat, currentGps.lng, compassHeading]);

  // Render bright amber/cyan return breadcrumb polyline & target waypoint marker on Leaflet map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !passportUnlocked || isSurvivalMode) return;

    if (!isBacktrackActive || backtrackQueue.length === 0) {
      if (backtrackGlowLineRef.current) {
        backtrackGlowLineRef.current.remove();
        backtrackGlowLineRef.current = null;
      }
      if (backtrackCoreLineRef.current) {
        backtrackCoreLineRef.current.remove();
        backtrackCoreLineRef.current = null;
      }
      if (backtrackTargetMarkerRef.current) {
        backtrackTargetMarkerRef.current.remove();
        backtrackTargetMarkerRef.current = null;
      }
      return;
    }

    const returnPath: [number, number][] = [
      [currentGps.lat, currentGps.lng],
      ...backtrackQueue,
    ];

    if (!backtrackGlowLineRef.current) {
      backtrackGlowLineRef.current = L.polyline(returnPath, {
        color: '#f59e0b',
        weight: 8,
        opacity: 0.45,
      }).addTo(map);
    } else {
      backtrackGlowLineRef.current.setLatLngs(returnPath);
    }

    if (!backtrackCoreLineRef.current) {
      backtrackCoreLineRef.current = L.polyline(returnPath, {
        color: '#22d3ee',
        weight: 4,
        dashArray: '8 6',
        opacity: 0.98,
      }).addTo(map);
    } else {
      backtrackCoreLineRef.current.setLatLngs(returnPath);
    }

    const nextWp = backtrackQueue[0];
    if (!backtrackTargetMarkerRef.current) {
      backtrackTargetMarkerRef.current = L.circleMarker(nextWp, {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#f59e0b',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      backtrackTargetMarkerRef.current.setLatLng(nextWp);
    }
  }, [isBacktrackActive, backtrackQueue, currentGps.lat, currentGps.lng, passportUnlocked, isSurvivalMode]);

  // 1-second lightweight beacon-age clock tick when modal map is visible
  useEffect(() => {
    if (!isOpen || !passportUnlocked) return;
    const id = window.setInterval(() => setBeaconNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, [isOpen, passportUnlocked]);

  // Live Destination Arrow Guide metrics & on-map directional arrow overlay
  const destinationGuideInfo = useMemo(() => {
    if (!selectedTrail) return null;
    const dest =
      selectedTrail.peakCoordinates ||
      (selectedTrail.coordinates.length > 0
        ? selectedTrail.coordinates[selectedTrail.coordinates.length - 1]
        : null);
    if (!dest) return null;
    const bearingDeg = Math.round(
      calculateBearingDegrees(currentGps.lat, currentGps.lng, dest[0], dest[1])
    );
    const relativeDeg = (bearingDeg - compassHeading + 360) % 360;
    const distanceM = Math.round(
      haversineDistanceMeters(currentGps.lat, currentGps.lng, dest[0], dest[1])
    );
    return {
      dest,
      bearingDeg,
      relativeDeg,
      distanceM,
      cardinal: getCardinalDirection(bearingDeg),
      destName: selectedTrail.peakName || selectedTrail.name,
    };
  }, [selectedTrail, currentGps.lat, currentGps.lng, compassHeading]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !passportUnlocked || isSurvivalMode || !showRouteArrowGuide || !destinationGuideInfo) {
      if (routeArrowLineRef.current) {
        routeArrowLineRef.current.remove();
        routeArrowLineRef.current = null;
      }
      if (routeArrowMarkerRef.current) {
        routeArrowMarkerRef.current.remove();
        routeArrowMarkerRef.current = null;
      }
      return;
    }

    const fromPt: [number, number] = [currentGps.lat, currentGps.lng];
    const toPt: [number, number] = destinationGuideInfo.dest;
    const linePts: [number, number][] = [fromPt, toPt];

    if (!routeArrowLineRef.current) {
      routeArrowLineRef.current = L.polyline(linePts, {
        color: '#f59e0b',
        weight: 2.5,
        dashArray: '6 6',
        opacity: 0.85,
        interactive: false,
      }).addTo(map);
    } else {
      routeArrowLineRef.current.setLatLngs(linePts);
    }

    const arrowIcon = L.divIcon({
      className: 'camgo-route-arrow-marker',
      html: `<div style="width:36px;height:36px;display:flex;align-items:center;justify-content:center;transform:rotate(${destinationGuideInfo.bearingDeg}deg);filter:drop-shadow(0 2px 6px rgba(0,0,0,0.45));"><svg width="28" height="28" viewBox="0 0 24 24" fill="#f59e0b" stroke="#1c1917" stroke-width="1.8"><path d="M12 2L4.5 20.3l.7.7L12 18l6.8 3 .7-.7L12 2z"/></svg></div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    if (!routeArrowMarkerRef.current) {
      routeArrowMarkerRef.current = L.marker(fromPt, {
        icon: arrowIcon,
        interactive: false,
        zIndexOffset: 650,
      }).addTo(map);
    } else {
      routeArrowMarkerRef.current.setLatLng(fromPt);
      routeArrowMarkerRef.current.setIcon(arrowIcon);
    }
  }, [
    showRouteArrowGuide,
    destinationGuideInfo,
    currentGps.lat,
    currentGps.lng,
    passportUnlocked,
    isSurvivalMode,
  ]);

  // Reflow Leaflet canvas + auto-detect & center current GPS location when Full Screen Map opens
  useEffect(() => {
    if (!isOpen || !passportUnlocked) return;
    if (!isFullScreenMap) {
      autoCenteredFullScreenRef.current = false;
    }

    const centerOnKnownOrFreshGps = () => {
      const map = mapInstanceRef.current;
      if (!map) return;
      map.invalidateSize();
      if (!isFullScreenMap) return;

      const known = currentGpsRef.current;
      if (known.hasRealFix) {
        autoCenteredFullScreenRef.current = true;
        map.setView([known.lat, known.lng], Math.max(map.getZoom(), 15), { animate: true });
      }
    };

    const t1 = window.setTimeout(centerOnKnownOrFreshGps, 80);
    const t2 = window.setTimeout(() => mapInstanceRef.current?.invalidateSize(), 260);

    if (isFullScreenMap && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const accuracy = Math.round(pos.coords.accuracy || 10);
          const altitude =
            typeof pos.coords.altitude === 'number' && Number.isFinite(pos.coords.altitude)
              ? Math.round(pos.coords.altitude)
              : currentGpsRef.current.altitude;
          const loc = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            altitude,
            accuracy,
            hasRealFix: true,
          };
          setCurrentGps(loc);
          const map = mapInstanceRef.current;
          if (map) {
            if (!gpsMarkerRef.current) {
              const blueDotIcon = L.divIcon({
                className: 'custom-gps-marker',
                html: '<div style="width: 18px; height: 18px; background: #38bdf8; border: 3px solid #ffffff; border-radius: 50%; box-shadow: 0 0 14px rgba(56,189,248,0.95);"></div>',
                iconSize: [18, 18],
                iconAnchor: [9, 9],
              });
              gpsMarkerRef.current = L.marker([loc.lat, loc.lng], { icon: blueDotIcon }).addTo(map);
            } else {
              gpsMarkerRef.current.setLatLng([loc.lat, loc.lng]);
            }
            autoCenteredFullScreenRef.current = true;
            map.setView([loc.lat, loc.lng], Math.max(map.getZoom(), 15), { animate: true });
          }
        },
        () => {
          // Continuous watchPosition listener remains active as fallback
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 8000 }
      );
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullScreenMap) {
        setIsFullScreenMap(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullScreenMap, isOpen, passportUnlocked]);

  // Draw Start & End Trailhead Pins cleanly (only draw trail route polyline if verified GPX geometry exists)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedTrail || !passportUnlocked) return;

    if (activePolylineRef.current) {
      activePolylineRef.current.remove();
      activePolylineRef.current = null;
    }
    if (trailheadMarkerRef.current) {
      trailheadMarkerRef.current.remove();
      trailheadMarkerRef.current = null;
    }
    if (peakMarkerRef.current) {
      peakMarkerRef.current.remove();
      peakMarkerRef.current = null;
    }

    const activeTrail = resolveTrailWithCurrentLocation(
      selectedTrail,
      currentGps.hasRealFix ? [currentGps.lat, currentGps.lng] : null
    );
    const color = TRAIL_COLORS[activeTrail.number] || activeTrail.color || '#10b981';
    const pts = activeTrail.coordinates;

    if ((activeTrail.hasVerifiedGpx || activeTrail.isAdminTest) && pts.length > 1) {
      const poly = L.polyline(pts, {
        color,
        weight: 5,
        opacity: 0.92,
      }).addTo(map);
      activePolylineRef.current = poly;
    }

    // Clean Start Trailhead Pin
    if (pts[0]) {
      trailheadMarkerRef.current = L.circleMarker(pts[0], {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindTooltip(`Start: ${activeTrail.trailheadName}`, {
          direction: 'bottom',
          permanent: true,
        })
        .addTo(map);
    }

    // Clean End / Summit Trailhead Pin
    const peakCoord = activeTrail.peakCoordinates || pts[pts.length - 1];
    if (peakCoord) {
      peakMarkerRef.current = L.circleMarker(peakCoord, {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#f43f5e',
        fillOpacity: 1,
      })
        .bindTooltip(
          `End: ${activeTrail.peakName || activeTrail.name} (${activeTrail.maxElevationM}m)`,
          {
            direction: 'top',
            permanent: true,
          }
        )
        .addTo(map);
    }

    const fitPts: [number, number][] = [];
    if (pts[0]) fitPts.push(pts[0]);
    if (peakCoord) fitPts.push(peakCoord);
    if (fitPts.length > 1) {
      map.fitBounds(L.latLngBounds(fitPts), { padding: [44, 44] });
    } else if (fitPts[0]) {
      map.setView(fitPts[0], 15);
    }
    setTimeout(() => map.invalidateSize(), 150);
  }, [selectedTrail, passportUnlocked, isOpen, currentGps.hasRealFix, currentGps.lat, currentGps.lng]);

  // Register/refresh hiker device FCM token for screen-off safety alerts while on trail
  useEffect(() => {
    if (!activeSession || activeSession.isActive === false || activeSession.status === 'completed') {
      return;
    }
    const uid = auth?.currentUser?.uid || activeSession.uid;
    if (!uid || trailPushRegisteredUidRef.current === uid) return;
    trailPushRegisteredUidRef.current = uid;
    void registerTrailFcmToken(uid, 'hiker');
  }, [activeSession?.id, activeSession?.isActive, activeSession?.status, activeSession?.uid]);

  // Combined 1-Second Safety Monitor Loop focused on Overdue Check-Out & 5-Min Start Failsafe
  useEffect(() => {
    if (
      !activeSession ||
      isCheckingOutRef.current ||
      activeSession.status !== 'active' ||
      activeSession.isActive === false ||
      activeSession.alertArmed === false ||
      Boolean(activeSession.completedAt) ||
      Boolean(activeSession.checkedOutAt)
    ) {
      if (safetyMonitorIntervalRef.current !== null) {
        window.clearInterval(safetyMonitorIntervalRef.current);
        safetyMonitorIntervalRef.current = null;
      }
      return;
    }

    const buildFallbackGps = () => {
      const gps = currentGpsRef.current;
      const trail = selectedTrailRef.current;
      return gps.hasRealFix
        ? {
            lat: gps.lat,
            lng: gps.lng,
            altitude: gps.altitude,
            accuracy: gps.accuracy,
            timestamp: new Date().toISOString(),
            source: 'map_watch' as const,
            trailId: trail?.id,
            trailName: trail?.name,
          }
        : {
            lat: activeSession.lastKnownLat || trail.coordinates[0][0],
            lng: activeSession.lastKnownLng || trail.coordinates[0][1],
            altitude: activeSession.currentAltitude || trail.maxElevationM || 1500,
            accuracy: null,
            timestamp: new Date().toISOString(),
            source: 'trailhead' as const,
            trailId: trail?.id,
            trailName: trail?.name,
          };
    };

    const tick = async () => {
      const latestSess = activeSessionRef.current;
      if (
        !latestSess ||
        isCheckingOutRef.current ||
        latestSess.status !== 'active' ||
        latestSess.isActive === false ||
        latestSess.alertArmed === false ||
        Boolean(latestSess.completedAt) ||
        Boolean(latestSess.checkedOutAt)
      ) {
        if (safetyMonitorIntervalRef.current !== null) {
          window.clearInterval(safetyMonitorIntervalRef.current);
          safetyMonitorIntervalRef.current = null;
        }
        return;
      }
      const nowMs = Date.now();

      // 1. Overdue Check-Out Countdown Check
      const deadlineMs = new Date(latestSess.expectedReturnAt).getTime();
      const remaining = Math.floor((deadlineMs - nowMs) / 1000);
      if (remaining <= 0) {
        setTimeRemainingSeconds(0);
        setIsOverdue(true);

        if (
          !overdueFiredRef.current &&
          !latestSess.overdueAlertSent &&
          latestSess.status === 'active' &&
          latestSess.isActive === true &&
          !latestSess.completedAt
        ) {
          overdueFiredRef.current = true;
          const latestCoord = buildFallbackGps();
          const liveTel = await readLiveDeviceTelemetry(currentGpsRef.current.accuracy);
          const card = firebaseService.getEmergencyCard();
          const receipt = await triggerOverdueTrailAlert(
            latestSess,
            latestCoord,
            liveTel,
            card
          );
          if (receipt.aborted || isCheckingOutRef.current) return;

          setOverdueAlertReceipt({
            triggeredAt: new Date().toISOString(),
            smsUrl: receipt.smsUrl,
            whatsappUrl: receipt.whatsappUrl,
            alertMessage: receipt.alertMessage,
            outcome: receipt.sosOutcome,
          });
          setActiveSession((prev) =>
            prev && prev.status === 'active' && !prev.completedAt
              ? { ...prev, status: 'overdue', overdueAlertSent: true }
              : prev
          );
          void notifyTrailAlert({
            sessionId: latestSess.id,
            eventType: 'overdue',
            severity: 'critical',
            title: `Overdue Trail Check-Out: ${latestSess.hikerName}`,
            body: `${latestSess.trailName} · Expected return time expired without check-out.`,
            lastKnownLocation: {
              lat: latestCoord.lat,
              lng: latestCoord.lng,
              accuracy: latestCoord.accuracy ?? null,
              batteryPercent: liveTel?.batteryPercent ?? null,
              recordedAt: new Date().toISOString(),
            },
            targetUids: latestSess.uid ? [latestSess.uid] : [],
            emergencyContact: {
              name: latestSess.emergencyContactName,
              phone: latestSess.emergencyContactPhone || latestSess.emergencyContact || '',
            },
            hikerName: latestSess.hikerName,
          });
        }
      } else {
        setTimeRemainingSeconds(remaining);
      }

      // 2. 5-Minute Record Trail Start Alert Failsafe
      if (
        activeSession.recordingStartedAt &&
        !activeSession.manualStartAlertSent &&
        !activeSession.autoStartAlertSent &&
        !autoStartFiredRef.current
      ) {
        const recStartMs = new Date(activeSession.recordingStartedAt).getTime();
        const elapsedSinceRecSec = Math.floor((nowMs - recStartMs) / 1000);
        const failsafeLeft = Math.max(0, FIVE_MINUTES_SEC - elapsedSinceRecSec);
        setStartFailsafeRemainingSec(failsafeLeft);

        if (elapsedSinceRecSec >= FIVE_MINUTES_SEC) {
          autoStartFiredRef.current = true;
          const autoRes = await triggerFiveMinuteAutoStartAlert(activeSession);
          setAutoStartTriggeredBanner(autoRes);
          setShowStartPromptModal(false);
          setActiveSession((prev) =>
            prev ? { ...prev, autoStartAlertSent: true } : prev
          );
        }
      }

      // 3. Off-Trail 10-Second Continuous Timer & 30s Haptic Repeat Throttle
      if (offTrailSinceMsRef.current !== null && nowMs - offTrailSinceMsRef.current >= 10000) {
        setIsOffRouteAlertActive(true);
        if (
          !isOffRouteMutedRef.current &&
          nowMs - lastOffTrailHapticMsRef.current >= 30000
        ) {
          lastOffTrailHapticMsRef.current = nowMs;
          offRouteChimedRef.current = true;
          playUrgentOffTrailCue(pocketHapticNavEnabledRef.current);
        }
      }

      // 4. Micro-Movement Smart Inactivity Monitor (Resting vs Incapacitated)
      const anchor = gpsStationaryAnchorRef.current;
      if (anchor && activeSession.status === 'active') {
        const gpsStillMs = nowMs - anchor.sinceMs;
        const motionIdleMs = nowMs - lastMicroMotionAtRef.current;
        const thresholdMs = inactivityThresholdMins * 60 * 1000;

        if (gpsStillMs >= 15 * 60 * 1000 && motionIdleMs < 180_000) {
          // Hiker is taking a normal rest break with handheld micro-movements
          setIsMicroMotionRestingState(true);
        } else {
          setIsMicroMotionRestingState(false);
          if (
            hasSeenMotionEventsRef.current &&
            gpsStillMs >= thresholdMs &&
            motionIdleMs >= thresholdMs &&
            !inactivityPromptFiredRef.current &&
            !isFallCountdownOpen
          ) {
            inactivityPromptFiredRef.current = true;
            setInactivityConfirmSec(60);
            setInactivityConfirmModalOpen(true);
            playInactivityCheckPromptCue();
          }
        }
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    safetyMonitorIntervalRef.current = interval;
    return () => {
      window.clearInterval(interval);
      if (safetyMonitorIntervalRef.current === interval) {
        safetyMonitorIntervalRef.current = null;
      }
    };
  }, [activeSession, inactivityThresholdMins, isFallCountdownOpen]);

  // DeviceMotionEvent Listener for Fall/Impact Detection (>2.8g + drop in rotation / tilt) & Micro-Movement Tracking
  useEffect(() => {
    if (!isOpen || !passportUnlocked || !activeSession || activeSession.status === 'completed') {
      return;
    }

    if (!gpsStationaryAnchorRef.current) {
      gpsStationaryAnchorRef.current = {
        lat: currentGpsRef.current.lat,
        lng: currentGpsRef.current.lng,
        sinceMs: Date.now(),
      };
    }

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      const ag = event.accelerationIncludingGravity || event.acceleration;
      if (!ag) return;
      const ax = ag.x ?? 0;
      const ay = ag.y ?? 0;
      const az = ag.z ?? 0;
      const mag = Math.sqrt(ax * ax + ay * ay + az * az);

      const rr = event.rotationRate;
      const rotMag = rr
        ? Math.sqrt((rr.alpha ?? 0) ** 2 + (rr.beta ?? 0) ** 2 + (rr.gamma ?? 0) ** 2)
        : 0;

      const now = Date.now();
      const prevMag = prevAccelMagRef.current;
      prevAccelMagRef.current = mag;

      // Micro-movement detection above low noise floor (> 0.15 m/s^2 delta or > 3 deg/s)
      if ((prevMag !== null && Math.abs(mag - prevMag) > 0.15) || rotMag > 3) {
        hasSeenMotionEventsRef.current = true;
        lastMicroMotionAtRef.current = now;
        setIsMicroMotionRestingState(false);
      }

      // Keep baseline steady gravity vector before impact
      if (mag >= 6.5 && mag <= 15.5) {
        lastSteadyAccelRef.current = { x: ax, y: ay, z: az };
      }

      if (isFallCountdownOpen) return;

      // Delegate fall spike detection to modular 45s useFallAndInactivityMonitor when enabled
      if (safetySuiteSettings.fallDetectionEnabled) return;

      // Impact spike threshold: > 2.8g (~27.5 m/s^2)
      if (mag > 27.5 && !impactSpikeRef.current) {
        impactSpikeRef.current = {
          atMs: now,
          preVector: lastSteadyAccelRef.current || { x: ax, y: ay, z: az },
          peakRotMag: rotMag,
          minPostRotMag: rotMag,
        };
        return;
      }

      // Follow-up 2-second confirmation window: rotational velocity drop + orientation tilt change
      const spike = impactSpikeRef.current;
      if (spike) {
        const elapsed = now - spike.atMs;
        if (elapsed > 2000) {
          impactSpikeRef.current = null;
          return;
        }
        spike.minPostRotMag = Math.min(spike.minPostRotMag, rotMag);

        if (elapsed >= 550 && mag < 18) {
          const tiltDeg = vectorTiltDeltaDegrees(spike.preVector, { x: ax, y: ay, z: az });
          const rotationSettled =
            (spike.peakRotMag > 22 && spike.minPostRotMag < 18) || rotMag < 15;
          if ((tiltDeg >= 25 || spike.peakRotMag > 45) && rotationSettled) {
            impactSpikeRef.current = null;
            setFallCountdownSec(30);
            setIsFallCountdownOpen(true);
            playFallImpactAlarmPulse();
          }
        }
      }
    };

    window.addEventListener('devicemotion', handleDeviceMotion);
    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
    };
  }, [isOpen, passportUnlocked, activeSession, isFallCountdownOpen]);

  // Mark manual WhatsApp/SMS start alert sent (cancelling 5-min failsafe)
  const handleMarkManualStartAlertSent = async () => {
    setShowStartPromptModal(false);
    if (activeSession) {
      const updated: TrailSafetySession = {
        ...activeSession,
        manualStartAlertSent: true,
        updatedAt: new Date().toISOString(),
      };
      await persistSessionProgress(updated, true);
    }
  };

  const handleCopyTrackingLink = async (url: string) => {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedTrackLink(true);
      window.setTimeout(() => setCopiedTrackLink(false), 2500);
    }
  };

  const handleRecenterTrailGps = () => {
    const nextFollow = !followMeEnabled;
    setFollowMeEnabled(nextFollow);
    const map = mapInstanceRef.current;
    if (!map || !nextFollow) return;
    if (currentGpsRef.current.hasRealFix) {
      map.setView([currentGpsRef.current.lat, currentGpsRef.current.lng], Math.max(map.getZoom(), 16), { animate: true });
    } else if (selectedTrailRef.current?.coordinates?.[0]) {
      map.setView(selectedTrailRef.current.coordinates[0], 15, { animate: true });
    }
  };

  const handleRequestCompassPermission = async () => {
    try {
      const DOE = (window as any).DeviceOrientationEvent;
      if (DOE && typeof DOE.requestPermission === 'function') {
        const res = await DOE.requestPermission();
        if (res === 'granted') {
          setCompassNeedsPermission(false);
        }
      }
    } catch {
      // Ignore user denial / unsupported desktop
    }
  };

  const handleTurnOffTorch = useCallback(async () => {
    lightFunctionRef.current = 'off';
    setLightFunction('off');
    setStrobeLightOn(true);
    if (strobeTimerRef.current !== null) {
      window.clearTimeout(strobeTimerRef.current);
      strobeTimerRef.current = null;
    }
    if (torchTrackRef.current) {
      try {
        await torchTrackRef.current.applyConstraints({ advanced: [{ torch: false } as any] });
      } catch {
        // ignore
      }
    }
    if (torchStreamRef.current) {
      torchStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    torchStreamRef.current = null;
    torchTrackRef.current = null;
    setTorchMode('off');
  }, []);

  const formatDmsCoordinate = (lat: number, lng: number) => {
    const toDms = (val: number, posChar: string, negChar: string) => {
      const abs = Math.abs(val);
      const deg = Math.floor(abs);
      const minFloat = (abs - deg) * 60;
      const min = Math.floor(minFloat);
      const sec = ((minFloat - min) * 60).toFixed(1);
      return `${deg}°${String(min).padStart(2, '0')}'${sec}" ${val >= 0 ? posChar : negChar}`;
    };
    return `${toDms(lat, 'N', 'S')}, ${toDms(lng, 'E', 'W')}`;
  };

  const handleCopyTrailCoordinates = async () => {
    const coordsText = `${currentGps.lat.toFixed(6)}, ${currentGps.lng.toFixed(6)}`;
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(coordsText);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = coordsText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        ta.remove();
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2000);
    }
  };

  const startMorseStrobeScheduler = useCallback(
    (backend: 'hardware' | 'screen', track: MediaStreamTrack | null) => {
      if (strobeTimerRef.current !== null) {
        window.clearTimeout(strobeTimerRef.current);
        strobeTimerRef.current = null;
      }
      let idx = 0;
      const stepNext = () => {
        if (lightFunctionRef.current !== 'sos_strobe') return;
        const step = MORSE_SOS_STEPS[idx % MORSE_SOS_STEPS.length];
        idx += 1;

        if (backend === 'hardware' && track) {
          try {
            track.applyConstraints({ advanced: [{ torch: step.on } as any] }).catch(() => {});
          } catch {
            // ignore
          }
        }
        setStrobeLightOn(step.on);

        strobeTimerRef.current = window.setTimeout(stepNext, step.durationMs);
      };
      stepNext();
    },
    []
  );

  const handleStartLightMode = async (target: 'torch' | 'sos_strobe' | 'off') => {
    if (torchBusy) return;
    if (target === 'off' || lightFunction === target) {
      await handleTurnOffTorch();
      return;
    }

    // If hardware stream is already active, switch smoothly between solid Torch and Morse SOS Strobe
    if (torchMode === 'hardware' && torchTrackRef.current) {
      if (strobeTimerRef.current !== null) {
        window.clearTimeout(strobeTimerRef.current);
        strobeTimerRef.current = null;
      }
      lightFunctionRef.current = target;
      setLightFunction(target);
      if (target === 'torch') {
        setStrobeLightOn(true);
        try {
          await torchTrackRef.current.applyConstraints({ advanced: [{ torch: true } as any] });
        } catch {
          // ignore
        }
      } else {
        startMorseStrobeScheduler('hardware', torchTrackRef.current);
      }
      return;
    }

    // If screen beacon is already active, switch directly without re-prompting camera
    if (torchMode === 'screen') {
      if (strobeTimerRef.current !== null) {
        window.clearTimeout(strobeTimerRef.current);
        strobeTimerRef.current = null;
      }
      lightFunctionRef.current = target;
      setLightFunction(target);
      if (target === 'torch') {
        setStrobeLightOn(true);
      } else {
        startMorseStrobeScheduler('screen', null);
      }
      return;
    }

    setTorchBusy(true);
    try {
      let resolvedBackend: 'hardware' | 'screen' = 'screen';
      let acquiredTrack: MediaStreamTrack | null = null;

      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        const track = stream.getVideoTracks()[0];
        const caps = (track?.getCapabilities ? track.getCapabilities() : {}) as {
          torch?: boolean;
        };
        if (track && caps && caps.torch === true) {
          await track.applyConstraints({ advanced: [{ torch: true } as any] });
          torchStreamRef.current = stream;
          torchTrackRef.current = track;
          acquiredTrack = track;
          resolvedBackend = 'hardware';
        } else {
          stream.getTracks().forEach((t) => t.stop());
          resolvedBackend = 'screen';
        }
      }

      lightFunctionRef.current = target;
      setLightFunction(target);
      setTorchMode(resolvedBackend);
      if (target === 'torch') {
        setStrobeLightOn(true);
      } else {
        startMorseStrobeScheduler(resolvedBackend, acquiredTrack);
      }
    } catch {
      if (torchStreamRef.current) {
        torchStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      torchStreamRef.current = null;
      torchTrackRef.current = null;
      lightFunctionRef.current = target;
      setLightFunction(target);
      setTorchMode('screen');
      if (target === 'torch') {
        setStrobeLightOn(true);
      } else {
        startMorseStrobeScheduler('screen', null);
      }
    } finally {
      setTorchBusy(false);
    }
  };

  const handleToggleTorch = async () => {
    await handleStartLightMode(lightFunction === 'torch' ? 'off' : 'torch');
  };

  const handleEnableManualSurvivalMode = () => {
    const next = !isSurvivalMode;
    setIsSurvivalMode(next);
    if (
      next &&
      activeSession &&
      activeSession.status !== 'completed' &&
      telemetry.batteryPercent !== null &&
      telemetry.batteryPercent <= 15
    ) {
      pushLowBatteryAlertToSession(
        activeSession,
        telemetry.batteryPercent,
        {
          lat: currentGps.lat,
          lng: currentGps.lng,
          altitude: currentGps.altitude,
          accuracy: currentGps.accuracy,
        },
        telemetry
      )
        .then((updated) => setActiveSession(updated))
        .catch(() => {});
    }
  };

  // Pre-Hike Diagnostic Test ("Test Motion & Haptic Alerts" inside Trail Safety Passport)
  const handleTestMotionAndHaptics = async () => {
    diagTimersRef.current.forEach((id) => window.clearTimeout(id));
    diagTimersRef.current = [];
    getOrResumeAudioContext();
    setMotionSensorDiagStatus('testing');
    setMotionSamplesCount(0);
    setDiagSamplePhase('left');

    // Play safe 1-second sample cue sequence: Left Turn -> Right Turn -> Off-Trail Alert
    playTurnLeftCue();
    const tRight = window.setTimeout(() => {
      setDiagSamplePhase('right');
      playTurnRightCue();
    }, 450);
    const tOff = window.setTimeout(() => {
      setDiagSamplePhase('off_trail');
      playUrgentOffTrailCue(true);
    }, 900);
    const tSeqDone = window.setTimeout(() => {
      setDiagSamplePhase('done');
    }, 1550);
    diagTimersRef.current.push(tRight, tOff, tSeqDone);

    const grantedOrSupported = await requestMotionSensorPermissionIfNeeded();
    if (!grantedOrSupported && typeof window !== 'undefined' && !('DeviceMotionEvent' in window)) {
      setMotionSensorDiagStatus('unsupported');
      return;
    }

    if (
      !grantedOrSupported &&
      typeof (window as unknown as { DeviceMotionEvent?: { requestPermission?: unknown } })
        .DeviceMotionEvent?.requestPermission === 'function'
    ) {
      setMotionSensorDiagStatus('permission_needed');
      return;
    }

    let sampleHits = 0;
    const onSample = (ev: DeviceMotionEvent) => {
      if (ev.accelerationIncludingGravity || ev.acceleration || ev.rotationRate) {
        sampleHits += 1;
        setMotionSamplesCount(sampleHits);
        if (sampleHits >= 2) {
          setMotionSensorDiagStatus('active');
        }
      }
    };
    window.addEventListener('devicemotion', onSample);

    const tEndCheck = window.setTimeout(() => {
      window.removeEventListener('devicemotion', onSample);
      setMotionSensorDiagStatus((prev) =>
        prev === 'testing' ? (sampleHits > 0 ? 'active' : 'unsupported') : prev
      );
    }, 4000);
    diagTimersRef.current.push(tEndCheck);
  };

  const emergencyPhoneValidation = useMemo(
    () => (emergencyContact.trim() ? validateMalaysianPhone(emergencyContact) : null),
    [emergencyContact]
  );
  const emergencyEmailValidation = useMemo(
    () => (emergencyContactEmail.trim() ? validateOptionalEmail(emergencyContactEmail) : null),
    [emergencyContactEmail]
  );

  const parsedGroupSize = parseInt(groupSize, 10);
  const parsedExpectedHours = parseFloat(expectedHours);
  const isPassportFieldsValid =
    Boolean(selectedTrailId) &&
    hikerName.trim().length > 0 &&
    emergencyContactName.trim().length > 0 &&
    validateMalaysianPhone(emergencyContact).valid &&
    validateOptionalEmail(emergencyContactEmail).valid &&
    Number.isFinite(parsedGroupSize) &&
    parsedGroupSize >= 1 &&
    Number.isFinite(parsedExpectedHours) &&
    parsedExpectedHours >= 0.5;

  const canSubmitPassport = isPassportFieldsValid;

  const handleSubmitSafetyPassport = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = hikerName.trim();
    const trimmedContactName = emergencyContactName.trim();
    const phoneCheck = validateMalaysianPhone(emergencyContact);
    const emailCheck = validateOptionalEmail(emergencyContactEmail);
    const parsedHours = parseFloat(expectedHours);
    const parsedGroup = parseInt(groupSize, 10);

    const missingFields: string[] = [];
    if (!selectedTrailId) missingFields.push(language === 'bm' ? 'Laluan' : 'Trail');
    if (!trimmedName) missingFields.push(language === 'bm' ? 'Nama Pendaki' : 'Hiker Name');
    if (!Number.isFinite(parsedGroup) || parsedGroup < 1) {
      missingFields.push(language === 'bm' ? 'Bilangan Ahli (min 1)' : 'Party Size (min 1)');
    }
    if (!trimmedContactName) {
      missingFields.push(language === 'bm' ? 'Nama Kenalan Kecemasan' : 'Emergency Contact Name');
    }
    if (!phoneCheck.valid) {
      missingFields.push(
        language === 'bm'
          ? 'No. Telefon Malaysia Sah (cth. 012-3456789)'
          : 'Valid Malaysian Phone (e.g. 012-3456789)'
      );
    }
    if (!emailCheck.valid) {
      missingFields.push(
        language === 'bm' ? 'E-mel Kenalan Sah' : 'Valid Emergency Contact Email'
      );
    }
    if (!Number.isFinite(parsedHours) || parsedHours < 0.5) {
      missingFields.push(
        language === 'bm' ? 'Anggaran Tempoh Pulang (min 0.5 jam)' : 'Expected Return Duration (min 0.5 hr)'
      );
    }

    if (missingFields.length > 0) {
      setFormError(
        language === 'bm'
          ? `Sila lengkapkan ruangan berikut: ${missingFields.join(', ')}.`
          : `Please complete: ${missingFields.join(', ')}.`
      );
      return;
    }

    // Returning hikers who checked "Don't show full tips again" skip full card ONLY if GPS is already granted.
    const canBypass = await checkShouldBypassPermIntroModal();
    if (!canBypass) {
      setIsPermGateOpen(true);
      return;
    }
    await executeSafetyPassportCheckIn();
  };

  // Submit Quick Trail Check-In -> Initialize session & open Trail Map immediately (Guest Mode supported)
  const executeSafetyPassportCheckIn = async () => {
    setFormError(null);
    const trimmedName = hikerName.trim();
    const trimmedContactName = emergencyContactName.trim();
    const trimmedPhone = validateMalaysianPhone(emergencyContact).normalized || emergencyContact.trim();
    const parsedHours = parseFloat(expectedHours);
    const parsedGroup = parseInt(groupSize, 10);
    maxDistFromTrailheadMRef.current = 0;
    sustainedRoadSpeedHitsRef.current = 0;
    checkOutReminderNotifiedRef.current = false;
    setCheckOutReminderReason(null);
    setCheckOutReminderDismissed(false);

    const baseChosenTrail = availableTrails.find((x) => x.id === selectedTrailId) || selectedTrail;
    const chosenTrail = resolveTrailWithCurrentLocation(
      baseChosenTrail,
      currentGps.hasRealFix ? [currentGps.lat, currentGps.lng] : null
    );
    if (chosenTrail.id !== selectedTrail.id || chosenTrail.dynamicStartFromCurrentLocation) {
      setSelectedTrail(chosenTrail);
    }

    setIsSubmittingPassport(true);

    try {
      // Save contact locally for future quick-pick (client-side localStorage only, zero Firestore writes)
      setSavedTrailContacts(saveTrailContact(trimmedContactName, trimmedPhone));

      const existingCard = firebaseService.getEmergencyCard();
      // Save locally synchronously; cloud sync runs in background so slow/offline Firestore never blocks trail start
      void firebaseService
        .saveEmergencyCard({
          ...existingCard,
          fullLegalName: existingCard.fullLegalName || trimmedName,
          designatedSosNumber: trimmedPhone,
          primaryContact: {
            label: existingCard.primaryContact?.label || 'ICE 1',
            name: trimmedContactName,
            relationship: existingCard.primaryContact?.relationship || 'Emergency Contact',
            phone: trimmedPhone,
          },
        })
        .catch(() => {});

      const liveTelemetry = await readLiveDeviceTelemetry(currentGps.accuracy);
      setTelemetry(liveTelemetry);

      let resolvedStartFix: {
        lat: number;
        lng: number;
        altitude: number;
        accuracy: number | null;
        source: 'live_gps' | 'map_watch' | 'trailhead';
      };

      const trailheadCoord = chosenTrail.coordinates?.[0] || [4.4715, 101.3805];
      const trailheadAlt = chosenTrail.elevationProfile?.[0]?.altitude || 1480;

      if (currentGpsRef.current.hasRealFix) {
        resolvedStartFix = {
          lat: currentGpsRef.current.lat,
          lng: currentGpsRef.current.lng,
          altitude: currentGpsRef.current.altitude,
          accuracy: currentGpsRef.current.accuracy,
          source: 'live_gps',
        };
      } else {
        const quickGps = await resolveBestSosCoordinates(2000).catch(() => null);
        if (quickGps && (quickGps.source === 'live_gps' || quickGps.source === 'map_watch')) {
          resolvedStartFix = {
            lat: quickGps.lat,
            lng: quickGps.lng,
            altitude: quickGps.altitude,
            accuracy: quickGps.accuracy,
            source: quickGps.source,
          };
          setCurrentGps({
            lat: quickGps.lat,
            lng: quickGps.lng,
            altitude: quickGps.altitude,
            accuracy: quickGps.accuracy ?? 15,
            hasRealFix: true,
          });
        } else {
          resolvedStartFix = {
            lat: trailheadCoord[0],
            lng: trailheadCoord[1],
            altitude: trailheadAlt,
            accuracy: null,
            source: 'trailhead',
          };
        }
      }

      const startCoords = resolvedStartFix;

      void updateLastKnownMapGps({
        ...startCoords,
        timestamp: new Date().toISOString(),
        trailId: chosenTrail.id,
        trailName: chosenTrail.name,
      }).catch(() => {});

      const nowMs = Date.now();
      const startedAt = new Date(nowMs).toISOString();
      const expectedReturnAt = new Date(nowMs + parsedHours * 3600 * 1000).toISOString();
      const uid = currentUser?.uid || `guest-${nowMs.toString(36)}`;
      const newSessionId = `session_${nowMs}_${uid}`;
      const trackingToken = generateTrackingToken();

      const newSession: TrailSafetySession = {
        id: newSessionId,
        uid,
        userId: uid,
        trackingToken,
        hikerName: trimmedName,
        ...(hikerPhone.trim() ? { hikerPhone: hikerPhone.trim() } : {}),
        userEmail: currentUser?.email || 'guest-hiker@camgo.my',
        trailId: chosenTrail.id,
        trailName: chosenTrail.name,
        groupSize: parsedGroup,
        emergencyContactName: trimmedContactName,
        emergencyContact: trimmedPhone,
        emergencyContactPhone: trimmedPhone,
        expectedHours: parsedHours,
        status: 'active',
        isActive: true,
        alertArmed: true,
        startedAt,
        expectedReturnAt,
        overdueAlertSent: false,
        initialContactNotified: true,
        manualStartAlertSent: false,
        autoStartAlertSent: false,
        lastKnownCoords: `${startCoords.lat.toFixed(6)}, ${startCoords.lng.toFixed(6)}`,
        lastKnownLat: startCoords.lat,
        lastKnownLng: startCoords.lng,
        currentAltitude: startCoords.altitude,
        currentLocation: {
          lat: startCoords.lat,
          lng: startCoords.lng,
          altitude: startCoords.altitude,
          accuracy: startCoords.accuracy,
          batteryLevel: liveTelemetry.batteryPercent,
        },
        coordSource: startCoords.source,
        lastQuickPingAt: startedAt,
        breadcrumbs: [
          {
            lat: startCoords.lat,
            lng: startCoords.lng,
            altitude: startCoords.altitude,
            time: new Date().toLocaleTimeString('en-MY', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            timestamp: startedAt,
            accuracy: startCoords.accuracy,
            isQuickPing: true,
            note: 'Check-In Ping',
          },
        ],
        telemetry: liveTelemetry,
        preHikeChecklist: preHikeChecklistDraft || loadPreHikeChecklistLocal('prehike_draft'),
        updatedAt: startedAt,
        lastUpdatedAt: startedAt,
      };

      // Immediately persist locally and unlock Trail Map so zero-signal / stalled cloud never blocks starting a trail
      saveCachedActiveTrailSession(newSession);
      lastCloudSyncTsRef.current = Date.now();

      isCheckingOutRef.current = false;
      setGeoWatchStopped(false);
      overdueFiredRef.current = false;
      autoStartFiredRef.current = false;
      autoPingedOnOpenRef.current = true;
      setSafeCheckoutConfirm(null);
      setIsOverdue(false);
      setOverdueAlertReceipt(null);
      setAutoStartTriggeredBanner(null);
      setManualSosReceipt(null);
      setResumableSession(null);
      setActiveSession(newSession);
      setBreadcrumbs(newSession.breadcrumbs);
      saveActiveBreadcrumbsToLocalStorage(newSession.breadcrumbs);
      setTimeRemainingSeconds(Math.round(parsedHours * 3600));
      setQuickPingFeedback({
        message:
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? language === 'bm'
              ? 'Daftar masuk disimpan luar talian — akan disegerakkan secara automatik apabila isyarat kembali.'
              : 'Check-in saved offline — will auto-sync to your safety link when signal reconnects.'
            : language === 'bm'
            ? 'Daftar masuk dimulakan & sedang menyegerak GPS...'
            : 'Check-in started & syncing GPS checkpoint...',
        queuedOffline: typeof navigator !== 'undefined' && navigator.onLine === false,
      });
      setPassportUnlocked(true);

      // Auto-activate Motion Fall Sensor & Pocket Haptic Cues inside the start-trail user gesture
      setSafetySuiteSettings((prev) => ({
        ...prev,
        fallDetectionEnabled: true,
        inactivityCheckEnabled: true,
      }));
      setPocketHapticNavEnabled(true);
      const hasVibration =
        typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
      if (hasVibration) {
        setHapticsStatus('active');
        try {
          navigator.vibrate([45, 30, 45]);
        } catch {
          setHapticsStatus('blocked');
        }
      } else {
        setHapticsStatus('unsupported');
      }

      const hasDeviceMotion = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
      if (!hasDeviceMotion) {
        setSensorPermissionAlert(
          language === 'bm'
            ? 'Sensor gerakan tidak disokong pada peranti/pelayar ini. Mod sandaran GPS & haptik aktif.'
            : 'Motion fall sensor is not supported on this device/browser. Using GPS-only fallback monitoring.'
        );
      } else {
        void fallMonitor
          .requestMotionPermission()
          .then((granted) => {
            if (granted) {
              setSensorPermissionAlert(
                hasVibration
                  ? null
                  : language === 'bm'
                  ? 'Sensor jatuh aktif, tetapi getaran haptik tidak disokong (menggunakan amaran skrin & audio).'
                  : 'Fall sensor active, but device vibration is unsupported — using visual/audio fallback cues.'
              );
            } else {
              setSensorPermissionAlert(
                language === 'bm'
                  ? 'Kebenaran sensor jatuh ditolak/disekat. Ketik "Benarkan Sensor" dalam Panel Keselamatan untuk mengaktifkan.'
                  : 'Motion fall sensor permission was denied or blocked. Tap "Enable Motion Sensor" to allow auto fall alerts.'
              );
            }
          })
          .catch(() => {
            setSensorPermissionAlert(
              language === 'bm'
                ? 'Gagal memulakan sensor jatuh automatik. Sila benarkan kebenaran gerakan peranti.'
                : 'Unable to auto-start motion fall sensor. Please grant motion permission in your browser settings.'
            );
          });
      }

      // Sync to Firestore / IndexedDB outbox in background with timeout fallback
      void syncTrailSessionToCloudOrQueue(newSession, true)
        .then(async (syncRes) => {
          setPendingSyncCount(await getQueuedTrailSessionCount());
          setQuickPingFeedback({
            message: syncRes.queuedOffline
              ? language === 'bm'
                ? 'Daftar masuk disimpan luar talian — akan disegerakkan secara automatik apabila isyarat kembali.'
                : 'Check-in saved offline — will auto-sync to your safety link when signal reconnects.'
              : language === 'bm'
              ? 'Daftar masuk & lokasi GPS disegerakkan.'
              : 'Check-in & GPS checkpoint synced.',
            queuedOffline: syncRes.queuedOffline,
          });
        })
        .catch(() => {});

      const fallbackMsg = buildSafeCheckInWhatsAppMessage(newSession);
      const fallbackWhatsApp = buildWhatsAppLink(trimmedPhone, fallbackMsg);
      setIsIceCardExpandedMobile(true);
      triggerProgrammaticDeepLink(fallbackWhatsApp, true);

      void sendInitialTrailCheckInAlert(newSession)
        .then((alertRes) => {
          setInitialAlertResult(alertRes);
        })
        .catch(() => {});

      mintTrailStampOnEvent({
        trailId: chosenTrail.id,
        trailName: chosenTrail.name,
        via: 'trail_checkin',
        uid: currentUser?.uid,
        lat: currentGpsRef.current.hasRealFix ? currentGpsRef.current.lat : undefined,
        lng: currentGpsRef.current.hasRealFix ? currentGpsRef.current.lng : undefined,
      }).catch(() => {});
      recordCheckInOrArScan(chosenTrail.id, 'trail_checkin', chosenTrail.name);
    } catch (err) {
      console.error('[TrailEngine] Failed to start trail check-in:', err);
      setFormError(
        language === 'bm'
          ? 'Gagal memulakan daftar masuk laluan. Sila cuba semula.'
          : 'Unable to start trail check-in right now. Please try again.'
      );
    } finally {
      setIsSubmittingPassport(false);
    }
  };

  const handleResumeCachedSession = () => {
    if (!resumableSession) return;
    const restoredBreadcrumbs = resumableSession.breadcrumbs || [];
    autoPingedOnOpenRef.current = false;
    setActiveSession(resumableSession);
    setHikerName(resumableSession.hikerName);
    setGroupSize(String(resumableSession.groupSize));
    setEmergencyContactName(resumableSession.emergencyContactName || '');
    setEmergencyContact(resumableSession.emergencyContact);
    setExpectedHours(String(resumableSession.expectedHours));
    setBreadcrumbs(restoredBreadcrumbs);
    if (restoredBreadcrumbs.length > 0) {
      saveActiveBreadcrumbsToLocalStorage(restoredBreadcrumbs);
    }
    totalPausedMsRef.current = resumableSession.totalPausedMs || 0;
    recordingPausedAtRef.current = resumableSession.pausedAt
      ? new Date(resumableSession.pausedAt).getTime()
      : null;
    if (resumableSession.elapsedRecordingSec) {
      setElapsedRecordingSec(resumableSession.elapsedRecordingSec);
    }
    setIsRecording(
      Boolean(resumableSession.recordingStartedAt) && !resumableSession.isPaused
    );
    if (restoredBreadcrumbs[0]) {
      setPinnedStart({ lat: restoredBreadcrumbs[0].lat, lng: restoredBreadcrumbs[0].lng });
    }
    if (resumableSession.expectedReturnAt) {
      const remaining = Math.max(
        0,
        Math.floor((new Date(resumableSession.expectedReturnAt).getTime() - Date.now()) / 1000)
      );
      setTimeRemainingSeconds(remaining);
    }
    if (
      !currentGps.hasRealFix &&
      typeof resumableSession.lastKnownLat === 'number' &&
      typeof resumableSession.lastKnownLng === 'number'
    ) {
      setCurrentGps((prev) => ({
        ...prev,
        lat: resumableSession.lastKnownLat!,
        lng: resumableSession.lastKnownLng!,
        altitude: resumableSession.currentAltitude || prev.altitude,
        accuracy: resumableSession.telemetry?.gpsAccuracy ?? prev.accuracy,
      }));
    }
    isCheckingOutRef.current = false;
    setGeoWatchStopped(false);
    overdueFiredRef.current = Boolean(resumableSession.overdueAlertSent);
    autoStartFiredRef.current = Boolean(resumableSession.autoStartAlertSent);
    setIsOverdue(resumableSession.status === 'overdue');
    const matchedTrail = CAMERON_TRAILS.find((t) => t.id === resumableSession.trailId);
    if (matchedTrail) {
      setSelectedTrail(matchedTrail);
      setSelectedTrailId(matchedTrail.id);
    }
    setIsConfirmingResetSession(false);
    setPassportUnlocked(true);
  };

  // Manual Quick Ping at trail junctions or summits (saves offline + auto-syncs on signal)
  const handleQuickPingNow = async () => {
    if (!activeSession || isQuickPinging) return;
    setIsQuickPinging(true);
    try {
      const resolved = await resolveBestSosCoordinates(5000);
      const liveTel = await readLiveDeviceTelemetry(resolved.accuracy);
      setTelemetry(liveTel);
      setCurrentGps({
        lat: resolved.lat,
        lng: resolved.lng,
        altitude: resolved.altitude,
        accuracy: resolved.accuracy ?? 15,
        hasRealFix: resolved.source === 'live_gps' || resolved.source === 'map_watch',
      });

      const res = await recordQuickPingLocation(
        activeSession,
        {
          lat: resolved.lat,
          lng: resolved.lng,
          altitude: resolved.altitude,
          accuracy: resolved.accuracy,
          source: resolved.source,
          note: 'Quick Ping',
        },
        liveTel
      );

      setActiveSession(res.session);
      setBreadcrumbs(res.session.breadcrumbs);
      saveActiveBreadcrumbsToLocalStorage(res.session.breadcrumbs);
      setPendingSyncCount(await getQueuedTrailSessionCount());
      setQuickPingFeedback({
        message: res.queuedOffline
          ? language === 'bm'
            ? 'Quick Ping disimpan luar talian — disegerak automatik bila isyarat ada.'
            : 'Quick Ping saved offline — will auto-sync when cellular data reconnects.'
          : language === 'bm'
            ? 'Quick Ping lokasi terkini berjaya disegerak!'
            : 'Quick Ping location synced to your tracking link!',
        queuedOffline: res.queuedOffline,
      });
    } finally {
      setIsQuickPinging(false);
    }
  };

  // Record Trail Toggle -> Atomic Pause / Resume (no jump line across pauses) + Start Alert Failsafe
  const handleToggleRecording = async () => {
    if (isRecording) {
      const pausedAtMs = Date.now();
      recordingPausedAtRef.current = pausedAtMs;
      setIsRecording(false);
      if (activeSession) {
        await persistSessionProgress(
          {
            ...activeSession,
            isPaused: true,
            pausedAt: new Date(pausedAtMs).toISOString(),
            totalPausedMs: totalPausedMsRef.current,
            elapsedRecordingSec,
            breadcrumbs,
            updatedAt: new Date().toISOString(),
          },
          true
        );
      }
      return;
    }

    const wasPaused = recordingPausedAtRef.current !== null && breadcrumbs.length > 0;
    if (wasPaused && recordingPausedAtRef.current !== null) {
      totalPausedMsRef.current += Math.max(0, Date.now() - recordingPausedAtRef.current);
      recordingPausedAtRef.current = null;
      resumeNeedsSegmentBreakRef.current = true;
    }

    const fix = currentGps.hasRealFix
      ? { lat: currentGps.lat, lng: currentGps.lng, altitude: currentGps.altitude }
      : {
          lat: selectedTrail.coordinates[0][0],
          lng: selectedTrail.coordinates[0][1],
          altitude: selectedTrail.elevationProfile?.[0]?.altitude || 1480,
        };

    if (!pinnedStart) {
      setPinnedStart({ lat: fix.lat, lng: fix.lng });
    }
    const startPt: TrailBreadcrumbPoint = {
      lat: fix.lat,
      lng: fix.lng,
      altitude: fix.altitude,
      time: new Date().toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      timestamp: new Date().toISOString(),
      accuracy: currentGps.hasRealFix ? currentGps.accuracy : null,
      ...(wasPaused ? { segmentBreak: true, note: 'Resumed Recording' } : {}),
    };
    const nextCrumbs = [...breadcrumbs, startPt];
    if (wasPaused) {
      resumeNeedsSegmentBreakRef.current = false;
    }
    setBreadcrumbs(nextCrumbs);
    saveActiveBreadcrumbsToLocalStorage(nextCrumbs);
    setIsRecording(true);

    await updateLastKnownMapGps({
      lat: fix.lat,
      lng: fix.lng,
      altitude: fix.altitude,
      accuracy: currentGps.hasRealFix ? currentGps.accuracy : null,
      timestamp: new Date().toISOString(),
      source: currentGps.hasRealFix ? 'map_watch' : 'pinned_start',
      trailId: selectedTrail.id,
      trailName: selectedTrail.name,
    });

    if (activeSession) {
      const recIso = activeSession.recordingStartedAt || new Date().toISOString();
      const updated: TrailSafetySession = {
        ...activeSession,
        recordingStartedAt: recIso,
        isPaused: false,
        pausedAt: null,
        totalPausedMs: totalPausedMsRef.current,
        breadcrumbs: nextCrumbs,
        lastKnownLat: fix.lat,
        lastKnownLng: fix.lng,
        lastKnownCoords: `${fix.lat.toFixed(6)}, ${fix.lng.toFixed(6)}`,
        currentAltitude: fix.altitude,
        updatedAt: new Date().toISOString(),
      };
      await persistSessionProgress(updated, true);

      if (!updated.manualStartAlertSent && !updated.autoStartAlertSent) {
        setStartFailsafeRemainingSec(FIVE_MINUTES_SEC);
        setShowStartPromptModal(true);
      }
    }
  };

  const resetTrailUiSessionState = () => {
    sosCancelTokenRef.current += 1;
    setSosActive(false);
    setManualSosDispatching(false);
    setManualSosReceipt(null);
    setOverdueAlertReceipt(null);
    setIsOverdue(false);
    setShowStartPromptModal(false);
    setStartFailsafeRemainingSec(FIVE_MINUTES_SEC);
    setAutoStartTriggeredBanner(null);
    setTimeRemainingSeconds(0);
    setInitialAlertResult(null);
    setQuickPingFeedback(null);
    setIsIceCardExpandedMobile(false);
    setCopiedSos(false);
    setCopiedTrackLink(false);

    // Clear all Check-In form fields
    setHikerName('');
    setGroupSize('');
    setEmergencyContactName('');
    setEmergencyContact('');
    setExpectedHours('');
    setSelectedTrailId('');
    setSelectedTrail(CAMERON_TRAILS[0]);
    setFormError(null);

    // Reset map & active monitoring state
    if (breadcrumbLineRef.current) {
      breadcrumbLineRef.current.remove();
      breadcrumbLineRef.current = null;
    }
    if (recordedStartMarkerRef.current) {
      recordedStartMarkerRef.current.remove();
      recordedStartMarkerRef.current = null;
    }
    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }
    if (backtrackGlowLineRef.current) {
      backtrackGlowLineRef.current.remove();
      backtrackGlowLineRef.current = null;
    }
    if (backtrackCoreLineRef.current) {
      backtrackCoreLineRef.current.remove();
      backtrackCoreLineRef.current = null;
    }
    if (backtrackTargetMarkerRef.current) {
      backtrackTargetMarkerRef.current.remove();
      backtrackTargetMarkerRef.current = null;
    }
    recordingPausedAtRef.current = null;
    totalPausedMsRef.current = 0;
    resumeNeedsSegmentBreakRef.current = false;
    setElapsedRecordingSec(0);
    setIsWeakGpsSignal(false);
    setWeakGpsAccuracy(null);
    setIsConfirmingEndHike(false);
    setFollowMeEnabled(true);
    setIsRecording(false);
    setBreadcrumbs([]);
    clearActiveBreadcrumbsLocalStorage();
    setPinnedStart(null);
    setActiveSession(null);
    setResumableSession(null);
    setIsConfirmingResetSession(false);
    setIsFullScreenMap(false);
    setPassportUnlocked(false);
    setOffRouteEval(null);
    setIsOffRouteAlertActive(false);
    setIsOffRouteMuted(false);
    offRouteConsecutiveCountRef.current = 0;
    offRouteChimedRef.current = false;
    offTrailSinceMsRef.current = null;
    lastOffTrailHapticMsRef.current = 0;
    firedWaypointCuesRef.current = new Set();
    setActiveWaypointCueBanner(null);
    prevRealGpsRef.current = null;
    setIsSurvivalMode(false);
    setBatteryPromptDismissed(false);
    setLowBatteryToast(null);
    autoLowBatteryFiredRef.current = false;
    setIsFallCountdownOpen(false);
    setFallCountdownSec(30);
    setIsMicroMotionRestingState(false);
    setInactivityConfirmModalOpen(false);
    setInactivityConfirmSec(60);
    inactivityPromptFiredRef.current = false;
    gpsStationaryAnchorRef.current = null;
    lastMicroMotionAtRef.current = Date.now();
    impactSpikeRef.current = null;
    setIsBacktrackActive(false);
    setBacktrackQueue([]);
    setBacktrackNotice(null);
    overdueFiredRef.current = false;
    autoStartFiredRef.current = false;
    autoPingedOnOpenRef.current = false;
  };

  const handleStartBacktrack = () => {
    setIsToolsMenuOpen(false);
    if (isBacktrackActive) {
      setIsBacktrackActive(false);
      setBacktrackQueue([]);
      setBacktrackNotice(null);
      return;
    }

    const fromState: [number, number][] = breadcrumbs.map((b) => [b.lat, b.lng]);
    const points =
      fromState.length > 0 ? fromState : loadActiveBreadcrumbsFromLocalStorage();

    if (points.length === 0) {
      setBacktrackNotice(
        language === 'bm'
          ? 'Tiada jejak dirakam lagi — tekan Rakam atau Quick Ping dahulu untuk menjejak langkah pulang.'
          : 'No breadcrumbs recorded yet — tap Record or Quick Ping first so CamGo can guide you back.'
      );
      return;
    }

    const queue = buildInitialBacktrackQueue(points, [currentGps.lat, currentGps.lng]);
    setBacktrackQueue(queue);
    setBacktrackNotice(null);
    setIsBacktrackActive(true);
  };

  const handleCheckOutSafely = async () => {
    const endingSession = activeSession || getCachedActiveTrailSession();
    const finalCrumbs = breadcrumbsRef.current.length > 0 ? breadcrumbsRef.current : (endingSession?.breadcrumbs || []);

    // Compute final hike stats (ignoring segmentBreak gaps across pauses)
    let totalDistM = 0;
    let elevGainM = 0;
    for (let i = 1; i < finalCrumbs.length; i += 1) {
      const prev = finalCrumbs[i - 1];
      const cur = finalCrumbs[i];
      if (cur.segmentBreak) continue;
      totalDistM += haversineDistanceMeters(prev.lat, prev.lng, cur.lat, cur.lng);
      if (
        typeof prev.altitude === 'number' &&
        typeof cur.altitude === 'number' &&
        cur.altitude > prev.altitude
      ) {
        elevGainM += cur.altitude - prev.altitude;
      }
    }
    const startMs = endingSession?.recordingStartedAt
      ? new Date(endingSession.recordingStartedAt).getTime()
      : endingSession?.startedAt
      ? new Date(endingSession.startedAt).getTime()
      : 0;
    const durationSec =
      elapsedRecordingSec > 0
        ? elapsedRecordingSec
        : startMs > 0
        ? Math.max(0, Math.floor((Date.now() - startMs - totalPausedMsRef.current) / 1000))
        : 0;
    const distKmVal = totalDistM / 1000;
    const avgPaceMinPerKm =
      distKmVal >= 0.05 && durationSec > 0 ? durationSec / 60 / distKmVal : null;
    const hrs = Math.floor(durationSec / 3600);
    const mins = Math.floor((durationSec % 3600) / 60);
    const secs = durationSec % 60;
    const durationLabel =
      hrs > 0
        ? `${hrs}h ${mins}m`
        : mins > 0
        ? `${mins}m ${secs}s`
        : `${secs}s`;
    const avgPaceLabel = avgPaceMinPerKm
      ? `${Math.floor(avgPaceMinPerKm)}:${String(
          Math.round((avgPaceMinPerKm % 1) * 60)
        ).padStart(2, '0')} /km`
      : '—';

    // 1. Synchronously lock & kill all overdue/inactivity timers and stop watchPosition immediately
    isCheckingOutRef.current = true;
    overdueFiredRef.current = true;
    autoStartFiredRef.current = true;
    inactivityPromptFiredRef.current = true;

    if (safetyMonitorIntervalRef.current !== null) {
      window.clearInterval(safetyMonitorIntervalRef.current);
      safetyMonitorIntervalRef.current = null;
    }
    diagTimersRef.current.forEach((id) => window.clearTimeout(id));
    diagTimersRef.current = [];
    if (strobeTimerRef.current !== null) {
      window.clearTimeout(strobeTimerRef.current);
      strobeTimerRef.current = null;
    }

    setGeoWatchStopped(true);
    stopTrailGpsWatch();

    // 2. Immediately clear UI timers & local active session storage
    resetTrailUiSessionState();

    // 3. Atomically mark session completed in Firestore (or queue in IndexedDB if offline)
    //    and drop a persistent Safe Checkout / Destination Beacon on the map.
    if (endingSession) {
      const lastCrumbPt = finalCrumbs[finalCrumbs.length - 1];
      const beaconLat = currentGps.hasRealFix
        ? currentGps.lat
        : lastCrumbPt?.lat ?? endingSession.lastKnownLat ?? 0;
      const beaconLng = currentGps.hasRealFix
        ? currentGps.lng
        : lastCrumbPt?.lng ?? endingSession.lastKnownLng ?? 0;
      const checkoutBeacon: BeaconSnapshot | null =
        isValidGpsCoord(beaconLat, beaconLng)
          ? {
              lat: beaconLat,
              lng: beaconLng,
              altitude: currentGps.hasRealFix
                ? currentGps.altitude
                : lastCrumbPt?.altitude ?? endingSession.currentAltitude ?? null,
              accuracy: currentGps.hasRealFix
                ? currentGps.accuracy
                : lastCrumbPt?.accuracy ?? telemetry.gpsAccuracy ?? null,
              batteryPercent: telemetry.batteryPercent ?? null,
              isOnline: typeof navigator === 'undefined' || navigator.onLine !== false,
              status: 'safe_checkout',
              recordedAt: new Date().toISOString(),
            }
          : null;

      if (checkoutBeacon) {
        setLastCheckoutBeacon(checkoutBeacon);
        if (mapInstanceRef.current) {
          if (checkoutBeaconMarkerRef.current) {
            checkoutBeaconMarkerRef.current.remove();
          }
          const cbIcon = L.divIcon({
            className: 'checkout-beacon-marker',
            html: '<div style="padding:3px 7px;border-radius:9999px;background:#059669;color:#fff;border:2px solid #fff;font-size:10px;font-weight:900;box-shadow:0 4px 12px rgba(5,150,105,0.6);white-space:nowrap;">✓ Checkout Beacon</div>',
            iconSize: [112, 24],
            iconAnchor: [56, 12],
          });
          checkoutBeaconMarkerRef.current = L.marker(
            [checkoutBeacon.lat, checkoutBeacon.lng],
            { icon: cbIcon }
          )
            .bindTooltip(
              `Safe Checkout Beacon · ${new Date(checkoutBeacon.recordedAt).toLocaleTimeString('en-MY', {
                hour: '2-digit',
                minute: '2-digit',
              })}${checkoutBeacon.accuracy ? ` (±${checkoutBeacon.accuracy}m)` : ''}`,
              { direction: 'top' }
            )
            .addTo(mapInstanceRef.current);
        }
      }

      const completedPayload: TrailSafetySession = {
        ...endingSession,
        breadcrumbs: finalCrumbs,
        totalDistanceMeters: Math.round(totalDistM),
        elevationGainM: Math.round(elevGainM),
        elapsedRecordingSec: durationSec,
        avgPaceMinPerKm,
        isPaused: false,
        pausedAt: null,
        checkoutBeacon,
      };
      await markTrailSessionCheckedOut(completedPayload, checkoutBeacon);
      await flushPendingTrailTrackingData(endingSession.id).catch(() => {});
      await clearCachedTrailSessionAndGps();
      mintTrailStampOnEvent({
        trailId: endingSession.trailId || selectedTrail.id,
        trailName: endingSession.trailName || selectedTrail.name,
        via: 'trail_checkin',
        uid: currentUser?.uid,
        lat: currentGps.hasRealFix ? currentGps.lat : undefined,
        lng: currentGps.hasRealFix ? currentGps.lng : undefined,
      }).catch(() => {});
      recordCheckInOrArScan(
        endingSession.trailId || selectedTrail.id,
        'trail_checkin',
        endingSession.trailName || selectedTrail.name
      );
      const summaryWeather = readCachedRidgeWeather(endingSession.trailId || selectedTrail.id);
      const summaryTrail =
        CAMERON_TRAILS.find((t) => t.id === (endingSession.trailId || selectedTrail.id)) ||
        selectedTrail;
      const summaryRisk = evaluateTrailMudRisk(
        summaryWeather?.precipitation24hMm ?? 0,
        endingSession.trailName || selectedTrail.name
      );
      let rankUpMessage: string | null = null;
      try {
        const passportOutcome = await recordVerifiedTrailCheckout({
          uid: currentUser?.uid,
          sessionId: endingSession.id,
          trailId: endingSession.trailId || selectedTrail.id,
          trailName: endingSession.trailName || selectedTrail.name,
          distanceKm: distKmVal,
          elevationGainM: Math.round(elevGainM),
          durationSec,
          verifiedCheckout: Boolean(checkoutBeacon),
          hadIncident: Boolean(
            endingSession.alertFlags?.hardDrop ||
              endingSession.alertFlags?.extremeSlip ||
              endingSession.status === 'sos'
          ),
        });
        if (passportOutcome.rankedUp) {
          rankUpMessage = `${passportOutcome.newRank.badgeIcon} ${
            language === 'bm'
              ? `Pangkat baharu dicapai: ${passportOutcome.newRank.titleBm}!`
              : `Rank Up! You are now ${passportOutcome.newRank.titleEn}!`
          }`;
        }
      } catch {
        // Non-blocking passport stamp error
      }

      setConfirmDeleteCheckoutTrack(false);
      setSafeCheckoutConfirm({
        sessionId: endingSession.id,
        ownerUid: currentUser?.uid || null,
        trailName: endingSession.trailName,
        contactName: endingSession.emergencyContactName || 'Emergency Contact',
        whatsappUrl: buildSafeCheckoutWhatsAppUrl(endingSession),
        rankUpMessage,
        stats: {
          distanceKm: distKmVal.toFixed(2),
          durationLabel,
          avgPaceLabel,
          elevationGainM: Math.round(elevGainM),
        },
        summaryData: {
          trailName: endingSession.trailName || selectedTrail.name,
          distanceKm: distKmVal.toFixed(2),
          elapsedLabel: durationLabel,
          maxElevationM: Math.round(
            finalCrumbs.reduce(
              (m, p) => (typeof p.altitude === 'number' && p.altitude > m ? p.altitude : m),
              summaryTrail.maxElevationM || 1500
            )
          ),
          completionDateLabel: new Date().toLocaleDateString('en-MY', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          risk: summaryRisk,
          breadcrumbs: finalCrumbs.map((p) => ({ lat: p.lat, lng: p.lng })),
        },
      });
    } else {
      await clearCachedTrailSessionAndGps();
    }
  };

  // Reset active session, switch off SOS Alert & timers, and return to Quick Trail Check-In form
  const handleResetToSafetyPassport = async () => {
    const cached = activeSession || getCachedActiveTrailSession();
    resetTrailUiSessionState();
    if (cached) {
      await markTrailSessionCheckedOut(cached).catch(() => {});
    }
  };

  // Reset Active Map from the "Active Session Available" prompt (wipes stale GPS, breadcrumbs & timers)
  const handleResetActiveCachedSession = async () => {
    const cached = resumableSession || activeSession || getCachedActiveTrailSession();
    resetTrailUiSessionState();
    if (cached) {
      await markTrailSessionCheckedOut(cached).catch(() => {});
    }
    await clearCachedTrailSessionAndGps();
  };

  // Automatic One-Tap Smart SOS Activation (WhatsApp + Native SMS + Backend Relay, staying on Map)
  const handleTriggerSmartSos = useCallback(async (reasonOverride = 'manual_sos') => {
    const mySosToken = ++sosCancelTokenRef.current;
    setSosActive(true);
    setManualSosDispatching(true);
    try {
      const card = firebaseService.getEmergencyCard();
      const targetPhone =
        activeSession?.emergencyContactPhone ||
        activeSession?.emergencyContact ||
        emergencyContact ||
        card.designatedSosNumber ||
        card.primaryContact?.phone ||
        '999';
      const sender =
        activeSession?.hikerName ||
        hikerName ||
        currentUser?.displayName ||
        card.fullLegalName ||
        'Highland Hiker';

      const trackingUrl = activeSession
        ? buildTrailTrackingUrl(activeSession.id, activeSession.trackingToken)
        : '';

      // Synchronously prepare immediate coordinates & dispatch WhatsApp + Native SMS within user gesture
      const syncGps = currentGpsRef.current.hasRealFix
        ? {
            lat: currentGpsRef.current.lat,
            lng: currentGpsRef.current.lng,
            altitude: currentGpsRef.current.altitude,
            accuracy: currentGpsRef.current.accuracy,
            source: 'live_gps' as const,
          }
        : activeSession?.lastKnownLat && activeSession?.lastKnownLng
        ? {
            lat: activeSession.lastKnownLat,
            lng: activeSession.lastKnownLng,
            altitude: activeSession.currentAltitude || 1450,
            accuracy: null,
            source: (activeSession.coordSource || 'cached_session') as string,
          }
        : {
            lat: selectedTrail.coordinates[0][0],
            lng: selectedTrail.coordinates[0][1],
            altitude: selectedTrail.elevationProfile?.[0]?.altitude || 1450,
            accuracy: null,
            source: 'trailhead' as const,
          };

      const reasonBanner =
        reasonOverride === 'impact_detected'
          ? '⚠️ CAUSE: POSSIBLE FALL / IMPACT DETECTED (No Response after 30s)'
          : reasonOverride === 'inactivity_incapacitated'
          ? '⚠️ CAUSE: ZERO MOTION / UNRESPONSIVE ON TRAIL'
          : null;

      const buildPayload = (
        lat: number,
        lng: number,
        altitude: number,
        accuracy: number | null,
        source: string,
        tel: DeviceTelemetrySnapshot
      ) =>
        [
          `🚨 CAMGO SMART TRAIL SOS ALERT 🚨`,
          reasonBanner,
          `Hiker: ${sender} (Group: ${activeSession?.groupSize || groupSize || 1})`,
          `Trail: ${selectedTrail.name}`,
          `📍 GPS (${source}): ${lat.toFixed(6)}, ${lng.toFixed(6)}${
            accuracy ? ` (±${Math.round(accuracy)}m)` : ''
          } | Alt: ${Math.round(altitude)}m`,
          trackingUrl ? `🥾 Live Watch Map: ${trackingUrl}` : null,
          `🗺️ Google Maps: https://www.google.com/maps?q=${lat},${lng}`,
          `🔋 Battery: ${tel.batteryPercent ?? 'N/A'}%${
            tel.isCharging ? ' (Charging)' : ''
          } | 📶 ${tel.signalLabel}`,
          `Pinned Start: ${
            pinnedStart
              ? `${pinnedStart.lat.toFixed(5)}, ${pinnedStart.lng.toFixed(5)}`
              : 'Session trailhead'
          }`,
        ]
          .filter(Boolean)
          .join('\n');

      const immediateMsg = buildPayload(
        syncGps.lat,
        syncGps.lng,
        syncGps.altitude,
        syncGps.accuracy,
        syncGps.source,
        telemetryRef.current
      );
      const immediateWaUrl = buildWhatsAppLink(targetPhone, immediateMsg);
      const immediateSmsUrl = buildSmsLink(targetPhone, immediateMsg);

      if (targetPhone && targetPhone !== '999') {
        triggerProgrammaticDeepLink(immediateWaUrl, true);
        window.setTimeout(() => {
          triggerProgrammaticDeepLink(immediateSmsUrl, false);
        }, 250);
      }

      if (activeSession) {
        markTrailSessionSos(
          activeSession,
          {
            lat: syncGps.lat,
            lng: syncGps.lng,
            altitude: syncGps.altitude,
            accuracy: syncGps.accuracy,
          },
          telemetryRef.current,
          reasonOverride
        )
          .then((updatedSosSess) => {
            if (sosCancelTokenRef.current === mySosToken) {
              setActiveSession(updatedSosSess);
            }
          })
          .catch(() => {});
      }

      const bestGps = await resolveBestSosCoordinates(3500);
      if (sosCancelTokenRef.current !== mySosToken) return;
      const liveTel = await readLiveDeviceTelemetry(bestGps.accuracy);
      if (sosCancelTokenRef.current !== mySosToken) return;
      setTelemetry(liveTel);

      const outcome = await sendOrQueueEmergencySos({
        lat: bestGps.lat,
        lng: bestGps.lng,
        accuracy: bestGps.accuracy,
        userHandle: sender,
        sosType: 'stranded_lost',
        severity: 'critical',
        recipientPhone: targetPhone,
        emergencyCard: card,
        trailName: selectedTrail.name,
        trailSessionId: activeSession?.id,
        triggerSource: 'manual_smart_sos',
        coordSource: bestGps.source,
        telemetry: liveTel,
      });

      if (sosCancelTokenRef.current !== mySosToken) return;

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        const pushEventType =
          reasonOverride === 'impact_detected'
            ? 'impact_detected'
            : reasonOverride === 'inactivity_incapacitated'
            ? 'inactivity_incapacitated'
            : 'manual_smart_sos';
        const sosSubscribers = activeSession?.id
          ? await fetchSessionPushSubscriptions(activeSession.id).catch(() => [])
          : [];
        Promise.allSettled([
          fetch('/api/emergency/dispatch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipientPhone: targetPhone,
              senderName: sender,
              coordinates: { lat: bestGps.lat, lng: bestGps.lng },
              emergencyCard: card,
              trailName: selectedTrail.name,
              triggerSource: 'manual_smart_sos',
              telemetry: liveTel,
            }),
          }),
          fetch('/api/trails/notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: activeSession?.id || `sos-${Date.now()}`,
              eventType: pushEventType,
              hikerName: sender,
              trailName: selectedTrail.name,
              emergencyContact: targetPhone,
              coordinates: { lat: bestGps.lat, lng: bestGps.lng },
              trackingUrl,
              telemetry: liveTel,
              subscriptions: sosSubscribers,
              message: immediateMsg,
            }),
          }),
        ]).catch(() => {});
      }

      const finalMsg = buildPayload(
        bestGps.lat,
        bestGps.lng,
        bestGps.altitude,
        bestGps.accuracy,
        bestGps.source,
        liveTel
      );

      setManualSosReceipt({
        outcome,
        coords: {
          lat: bestGps.lat,
          lng: bestGps.lng,
          accuracy: bestGps.accuracy,
          source: bestGps.source,
        },
        message: finalMsg,
        smsUrl: buildSmsLink(targetPhone, finalMsg),
        whatsappUrl: buildWhatsAppLink(targetPhone, finalMsg),
        dispatchedAt: new Date().toISOString(),
      });
    } finally {
      if (sosCancelTokenRef.current === mySosToken) {
        setManualSosDispatching(false);
      }
    }
  }, [
    activeSession,
    emergencyContact,
    hikerName,
    currentUser,
    selectedTrail,
    groupSize,
    pinnedStart,
  ]);

  // =========================================================================
  // MODULAR SAFETY SUITE: Batch-Sync, OLED Survival, Fall/Inactivity & Rest Stop
  // =========================================================================
  useEffect(() => {
    if (!isOpen) return;
    const stopListeners = startOfflineBreadcrumbSyncListeners(
      () => activeSessionRef.current?.id || null,
      () => {
        const sid = activeSessionRef.current?.id;
        if (sid) {
          void getQueuedBreadcrumbCount(sid).then(setQueuedBreadcrumbCount);
        }
      }
    );
    return () => stopListeners();
  }, [isOpen]);

  // Re-engage OLED Survival view automatically after 30s map peek
  useEffect(() => {
    if (!tempShowMapUntilMs) return;
    const left = tempShowMapUntilMs - Date.now();
    if (left <= 0) {
      setTempShowMapUntilMs(0);
      return;
    }
    const t = window.setTimeout(() => setTempShowMapUntilMs(0), left);
    return () => window.clearTimeout(t);
  }, [tempShowMapUntilMs]);

  const batterySurvival = useBatterySurvivalMode({
    active:
      isOpen &&
      passportUnlocked &&
      Boolean(activeSession && activeSession.status !== 'completed'),
    isTorchOn: false,
    onWarningStage: (pct) => {
      const sess = activeSessionRef.current;
      if (!sess || sess.status === 'completed') return;
      const nowIso = new Date().toISOString();
      const updated: TrailSafetySession = {
        ...sess,
        batteryLevel: pct,
        isCharging: false,
        survivalMode: true,
        survivalModeAt: nowIso,
        lowBatteryAlert: true,
        updatedAt: nowIso,
        lastUpdatedAt: nowIso,
      };
      setActiveSession(updated);
      saveCachedActiveTrailSession(updated);
      void appendSessionTimelineEvent(updated, {
        type: 'battery_warning_20',
        message: `Battery ${pct}% — Survival Mode enabled (GPS throttled to every 3 min)`,
      }).catch(() => {});
      void flushBreadcrumbBatchToFirestore(sess.id, {
        batteryLevel: pct,
        isCharging: false,
        survivalMode: true,
        survivalModeAt: nowIso,
        lowBatteryAlert: true,
      }).catch(() => {});
    },
    onCriticalLastGasp: (pct) => {
      const sess = activeSessionRef.current;
      if (!sess || sess.status === 'completed') return;
      const nowIso = new Date().toISOString();
      const gps = currentGpsRef.current;
      const updated: TrailSafetySession = {
        ...sess,
        batteryLevel: pct,
        isCharging: false,
        survivalMode: true,
        lowBatteryPulseSentAt: nowIso,
        lowBatteryAlert: true,
        lastKnownLat: gps.lat,
        lastKnownLng: gps.lng,
        lastKnownLocation: {
          lat: gps.lat,
          lng: gps.lng,
          accuracy: gps.accuracy ?? null,
          altitude: gps.altitude ?? null,
        },
        updatedAt: nowIso,
        lastUpdatedAt: nowIso,
      };
      setActiveSession(updated);
      saveCachedActiveTrailSession(updated);
      void appendSessionTimelineEvent(updated, {
        type: 'battery_critical_10',
        message: `CRITICAL BATTERY (${pct}%) — Last-gasp GPS pulse sent (${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)})`,
        lat: gps.lat,
        lng: gps.lng,
      }).catch(() => {});
      void pushLowBatteryAlertToSession(
        updated,
        pct,
        {
          lat: gps.lat,
          lng: gps.lng,
          altitude: gps.altitude,
          accuracy: gps.accuracy,
        },
        telemetryRef.current
      ).catch(() => {});
    },
  });

  const handleAutoEmergencyTrigger = useCallback(
    async (reason: AutoEmergencyReason, isTest: boolean) => {
      if (isTest) {
        setRestToastMsg(
          languageRef.current === 'bm'
            ? 'Ujian sensor selesai — Tiada SOS sebenar dihantar.'
            : 'Sensor test completed — No real SOS was sent.'
        );
        window.setTimeout(() => setRestToastMsg(null), 4000);
        return;
      }

      const sess = activeSessionRef.current;
      const nowIso = new Date().toISOString();
      const gps = currentGpsRef.current;

      if (sess && sess.status !== 'completed') {
        const updated: TrailSafetySession = {
          ...sess,
          status: 'sos',
          emergencyStatus: reason,
          emergencyTriggeredAt: nowIso,
          lastKnownLat: gps.lat,
          lastKnownLng: gps.lng,
          lastKnownLocation: {
            lat: gps.lat,
            lng: gps.lng,
            accuracy: gps.accuracy ?? null,
            altitude: gps.altitude ?? null,
          },
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        setActiveSession(updated);
        saveCachedActiveTrailSession(updated);
        void appendSessionTimelineEvent(updated, {
          type: reason === 'AUTO_FALL' ? 'auto_fall' : 'auto_immobilized',
          message:
            reason === 'AUTO_FALL'
              ? `AUTO FALL DETECTED — Dead-Man Switch triggered (${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)})`
              : `NO MOVEMENT DETECTED — Dead-Man Switch triggered (${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)})`,
          lat: gps.lat,
          lng: gps.lng,
        }).catch(() => {});
        void syncTrailSessionToCloudOrQueue(updated, false).catch(() => {});
      }

      await handleTriggerSmartSos(
        reason === 'AUTO_FALL' ? 'impact_detected' : 'inactivity_incapacitated'
      );
    },
    [handleTriggerSmartSos]
  );

  const fallMonitor = useFallAndInactivityMonitor({
    active:
      isOpen &&
      passportUnlocked &&
      Boolean(activeSession && activeSession.status !== 'completed'),
    isResting: activeSession?.status === 'resting',
    isSilentDestination: Boolean(
      activeSession?.isAtDestination && !activeSession?.isReturning
    ),
    isSurvivalMode: batterySurvival.survivalMode || isSurvivalMode,
    currentLat: currentGps.lat,
    currentLng: currentGps.lng,
    settings: safetySuiteSettings,
    onTriggerEmergency: (reason, isTest) => {
      void handleAutoEmergencyTrigger(reason, isTest);
    },
    onStepMotionDetected: () => {
      lastStepMotionAtRef.current = Date.now();
    },
    onMotionEvent: (evt) => {
      const sess = activeSessionRef.current;
      if (!sess || sess.status === 'completed') return;
      const nowIso = new Date().toISOString();
      const gps = currentGpsRef.current;

      void recordAndSyncMotionEvent({
        sessionId: sess.id,
        type: evt.type,
        magnitude: evt.magnitude,
        timestamp: nowIso,
        acked: evt.type === 'resumed',
        lat: gps.hasRealFix ? gps.lat : sess.lastKnownLat ?? null,
        lng: gps.hasRealFix ? gps.lng : sess.lastKnownLng ?? null,
        note: evt.note,
      });

      const prevFlags = sess.alertFlags || {
        hardDrop: false,
        extremeSlip: false,
        preAlert: false,
        inactivityPrompt: false,
        offTrail: false,
        weakSignal: isWeakGpsSignal,
        offlineCritical: typeof navigator !== 'undefined' && navigator.onLine === false,
      };

      if (evt.type === 'hard_drop' || evt.type === 'extreme_slip') {
        const nextFlags = {
          ...prevFlags,
          hardDrop: evt.type === 'hard_drop' ? true : prevFlags.hardDrop,
          extremeSlip: evt.type === 'extreme_slip' ? true : prevFlags.extremeSlip,
        };
        const updated: TrailSafetySession = {
          ...sess,
          status: 'motion_alert',
          motionAlertType: evt.type,
          alertFlags: nextFlags,
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        setActiveSession(updated);
        saveCachedActiveTrailSession(updated);
        setLastMotionNotice(
          evt.type === 'extreme_slip'
            ? 'Extreme slip spike detected — alerting emergency contact & Trail Monitor.'
            : 'Hard drop impact detected — alerting emergency contact & Trail Monitor.'
        );
        void syncTrailSessionToCloudOrQueue(updated, false);
        void syncTrailSessionShadowDoc(sess.id, {
          status: 'motion_alert',
          alertFlags: nextFlags,
          lastPingAt: nowIso,
        });
        void dispatchImmediateTrailAlert({
          sessionId: sess.id,
          hikerName: sess.hikerName,
          trailName: sess.trailName,
          emergencyContactName: sess.emergencyContactName || 'Emergency Contact',
          emergencyContactPhone: sess.emergencyContactPhone || sess.emergencyContact || '',
          alertType: evt.type,
          lat: gps.hasRealFix ? gps.lat : sess.lastKnownLat ?? 0,
          lng: gps.hasRealFix ? gps.lng : sess.lastKnownLng ?? 0,
          accuracy: gps.accuracy ?? null,
          batteryPercent: telemetry.batteryPercent ?? null,
          magnitude: evt.magnitude,
        });
        void notifyTrailAlert({
          sessionId: sess.id,
          eventType: evt.type,
          severity: 'critical',
          title:
            evt.type === 'extreme_slip'
              ? `Extreme Slip Alert: ${sess.hikerName}`
              : `Hard Drop Alert: ${sess.hikerName}`,
          body: `${sess.trailName} · Motion spike (${evt.magnitude.toFixed(1)}G) detected.`,
          lastKnownLocation: {
            lat: gps.hasRealFix ? gps.lat : sess.lastKnownLat ?? 0,
            lng: gps.hasRealFix ? gps.lng : sess.lastKnownLng ?? 0,
            accuracy: gps.accuracy ?? null,
            batteryPercent: telemetry.batteryPercent ?? null,
            recordedAt: nowIso,
          },
          targetUids: sess.uid ? [sess.uid] : [],
          emergencyContact: {
            name: sess.emergencyContactName,
            phone: sess.emergencyContactPhone || sess.emergencyContact || '',
          },
          hikerName: sess.hikerName,
        });
      } else if (evt.type === 'inactivity_prompt') {
        const updated: TrailSafetySession = {
          ...sess,
          inactivityState: 'prompting',
          alertFlags: { ...prevFlags, inactivityPrompt: true },
          updatedAt: nowIso,
        };
        setActiveSession(updated);
        saveCachedActiveTrailSession(updated);
        void syncTrailSessionShadowDoc(sess.id, {
          inactivityState: 'prompting',
          alertFlags: { ...prevFlags, inactivityPrompt: true },
        });
      } else if (evt.type === 'pre_alert') {
        const nextFlags = { ...prevFlags, preAlert: true, inactivityPrompt: false };
        const updated: TrailSafetySession = {
          ...sess,
          status: 'pre_alert',
          inactivityState: 'pre_alert',
          inactivityAlertAt: nowIso,
          alertFlags: nextFlags,
          updatedAt: nowIso,
          lastUpdatedAt: nowIso,
        };
        setActiveSession(updated);
        saveCachedActiveTrailSession(updated);
        setLastMotionNotice('No response to 5-min check-in — pre-alert dispatched.');
        void syncTrailSessionToCloudOrQueue(updated, false);
        void syncTrailSessionShadowDoc(sess.id, {
          status: 'pre_alert',
          inactivityState: 'pre_alert',
          alertFlags: nextFlags,
          lastPingAt: nowIso,
        });
        void dispatchImmediateTrailAlert({
          sessionId: sess.id,
          hikerName: sess.hikerName,
          trailName: sess.trailName,
          emergencyContactName: sess.emergencyContactName || 'Emergency Contact',
          emergencyContactPhone: sess.emergencyContactPhone || sess.emergencyContact || '',
          alertType: 'pre_alert',
          lat: gps.hasRealFix ? gps.lat : sess.lastKnownLat ?? 0,
          lng: gps.hasRealFix ? gps.lng : sess.lastKnownLng ?? 0,
          accuracy: gps.accuracy ?? null,
          batteryPercent: telemetry.batteryPercent ?? null,
        });
        void notifyTrailAlert({
          sessionId: sess.id,
          eventType: 'pre_alert',
          severity: 'high',
          title: `No-Response Pre-Alert: ${sess.hikerName}`,
          body: `${sess.trailName} · Hiker did not respond to 5-minute safety check-in.`,
          lastKnownLocation: {
            lat: gps.hasRealFix ? gps.lat : sess.lastKnownLat ?? 0,
            lng: gps.hasRealFix ? gps.lng : sess.lastKnownLng ?? 0,
            accuracy: gps.accuracy ?? null,
            batteryPercent: telemetry.batteryPercent ?? null,
            recordedAt: nowIso,
          },
          targetUids: sess.uid ? [sess.uid] : [],
          emergencyContact: {
            name: sess.emergencyContactName,
            phone: sess.emergencyContactPhone || sess.emergencyContact || '',
          },
          hikerName: sess.hikerName,
        });
      } else if (evt.type === 'resumed') {
        const nextFlags = {
          ...prevFlags,
          preAlert: false,
          inactivityPrompt: false,
        };
        const restoredStatus = sess.isReturning
          ? 'returning'
          : sess.status === 'pre_alert' || sess.status === 'motion_alert'
          ? 'active'
          : sess.status;
        const updated: TrailSafetySession = {
          ...sess,
          status: restoredStatus,
          inactivityState: sess.isAtDestination && !sess.isReturning ? 'silent_destination' : sess.isReturning ? 'returning' : 'active',
          alertFlags: nextFlags,
          updatedAt: nowIso,
        };
        setActiveSession(updated);
        saveCachedActiveTrailSession(updated);
        setLastMotionNotice(null);
        void syncTrailSessionShadowDoc(sess.id, {
          status: restoredStatus,
          inactivityState: updated.inactivityState ?? undefined,
          alertFlags: nextFlags,
        });
      }
    },
  });

  // Flush buffered IndexedDB trail tracking pings/events automatically when connectivity returns
  useEffect(() => {
    const onReconnect = () => {
      const sess = activeSessionRef.current;
      if (sess?.id) {
        void flushPendingTrailTrackingData(sess.id);
      }
    };
    window.addEventListener('online', onReconnect);
    return () => window.removeEventListener('online', onReconnect);
  }, []);

  const handleStartRestStop = useCallback(
    (durationMin: number, reasonLabel: string) => {
      const sess = activeSessionRef.current;
      if (!sess || sess.status === 'completed') return;
      const nowIso = new Date().toISOString();
      const restUntil = new Date(Date.now() + durationMin * 60_000).toISOString();
      const updated: TrailSafetySession = {
        ...sess,
        status: 'resting',
        restUntil,
        restReason: reasonLabel,
        updatedAt: nowIso,
        lastUpdatedAt: nowIso,
      };
      restStartAnchorRef.current = { lat: currentGpsRef.current.lat, lng: currentGpsRef.current.lng };
      restExpiredSinceRef.current = null;
      restExpiredEscalatedRef.current = false;
      setIsRestExpired(false);
      setIsRestStopSheetOpen(false);
      setActiveSession(updated);
      saveCachedActiveTrailSession(updated);
      void appendSessionTimelineEvent(updated, {
        type: 'rest_started',
        message: `Resting — ${reasonLabel} (${durationMin}m)`,
      }).catch(() => {});
      void syncTrailSessionToCloudOrQueue(updated, false).catch(() => {});
    },
    []
  );

  const handleExtendRest15Min = useCallback(() => {
    const sess = activeSessionRef.current;
    if (!sess || sess.status !== 'resting') return;
    const baseMs = Math.max(Date.now(), sess.restUntil ? new Date(sess.restUntil).getTime() : Date.now());
    const nextRestUntil = new Date(baseMs + 15 * 60_000).toISOString();
    const nowIso = new Date().toISOString();
    const updated: TrailSafetySession = {
      ...sess,
      restUntil: nextRestUntil,
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    };
    restExpiredSinceRef.current = null;
    restExpiredEscalatedRef.current = false;
    setIsRestExpired(false);
    setActiveSession(updated);
    saveCachedActiveTrailSession(updated);
    void appendSessionTimelineEvent(updated, {
      type: 'rest_started',
      message: 'Rest break extended +15 min',
    }).catch(() => {});
    void syncTrailSessionToCloudOrQueue(updated, false).catch(() => {});
  }, []);

  const handleResumeFromRest = useCallback((autoResumed = false) => {
    const sess = activeSessionRef.current;
    if (!sess || sess.status !== 'resting') return;
    const nowIso = new Date().toISOString();
    const updated: TrailSafetySession = {
      ...sess,
      status: 'active',
      restUntil: undefined,
      restReason: undefined,
      updatedAt: nowIso,
      lastUpdatedAt: nowIso,
    };
    restStartAnchorRef.current = null;
    restExpiredSinceRef.current = null;
    restExpiredEscalatedRef.current = false;
    setIsRestExpired(false);
    setActiveSession(updated);
    saveCachedActiveTrailSession(updated);
    if (autoResumed) {
      setRestToastMsg(
        languageRef.current === 'bm'
          ? 'Pergerakan dikesan — Pendakian disambung semula.'
          : 'Movement detected — Hike resumed.'
      );
      window.setTimeout(() => setRestToastMsg(null), 4000);
    }
    void appendSessionTimelineEvent(updated, {
      type: 'rest_resumed',
      message: autoResumed ? 'Movement detected — Hike resumed' : 'Resumed hike from rest stop',
    }).catch(() => {});
    void syncTrailSessionToCloudOrQueue(updated, false).catch(() => {});
  }, []);

  // Auto-resume from Rest Stop on >30m movement & gentle 2-min overdue reminder
  useEffect(() => {
    if (activeSession?.status !== 'resting') return;
    const anchor = restStartAnchorRef.current;
    if (anchor && currentGps.hasRealFix) {
      const moved = haversineDistanceMeters(
        anchor.lat,
        anchor.lng,
        currentGps.lat,
        currentGps.lng
      );
      if (moved > 30) {
        handleResumeFromRest(true);
        return;
      }
    }

    const checkId = window.setInterval(() => {
      const targetIso = activeSessionRef.current?.restUntil;
      if (!targetIso) return;
      const diffMs = new Date(targetIso).getTime() - Date.now();
      if (diffMs <= 0) {
        setIsRestExpired(true);
        if (restExpiredSinceRef.current === null) {
          restExpiredSinceRef.current = Date.now();
        } else if (
          !restExpiredEscalatedRef.current &&
          Date.now() - restExpiredSinceRef.current >= 120_000
        ) {
          restExpiredEscalatedRef.current = true;
          fallMonitor.triggerManualCountdown('AUTO_IMMOBILIZED', false);
        }
      } else {
        setIsRestExpired(false);
        restExpiredSinceRef.current = null;
      }
    }, 5000);

    return () => window.clearInterval(checkId);
  }, [
    activeSession?.status,
    currentGps.hasRealFix,
    currentGps.lat,
    currentGps.lng,
    handleResumeFromRest,
    fallMonitor,
  ]);

  const distressSmsUrl = buildDistressSmsUrl({
    recipientPhone:
      activeSession?.emergencyContactPhone ||
      activeSession?.emergencyContact ||
      emergencyContact ||
      '999',
    hikerName: activeSession?.hikerName || hikerName || 'Highland Hiker',
    trailName: selectedTrail.name,
    reason:
      fallMonitor.countdownReason === 'AUTO_FALL'
        ? 'Possible Fall / Impact Detected'
        : 'Emergency / Need Assistance',
    lat: currentGps.lat,
    lng: currentGps.lng,
    accuracy: currentGps.accuracy,
    batteryPercent: batterySurvival.batteryLevel ?? telemetry.batteryPercent,
  });

  // 30-Second Fall / Impact Detection Countdown -> Auto-Escalates to Smart SOS if Unanswered
  useEffect(() => {
    if (!isFallCountdownOpen) return;
    const id = window.setInterval(() => {
      setFallCountdownSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setIsFallCountdownOpen(false);
          handleTriggerSmartSos('impact_detected');
          return 0;
        }
        if (prev % 2 === 0) {
          playFallImpactAlarmPulse();
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isFallCountdownOpen, handleTriggerSmartSos]);

  // 60-Second Smart Inactivity Confirmation Countdown -> Escalates to SOS if Incapacitated
  useEffect(() => {
    if (!inactivityConfirmModalOpen) return;
    const id = window.setInterval(() => {
      setInactivityConfirmSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setInactivityConfirmModalOpen(false);
          handleTriggerSmartSos('inactivity_incapacitated');
          const sess = activeSessionRef.current;
          if (sess && sess.status !== 'completed') {
            triggerInactivityStage2CriticalAlert(
              sess,
              {
                lat: currentGpsRef.current.lat,
                lng: currentGpsRef.current.lng,
                altitude: currentGpsRef.current.altitude,
                accuracy: currentGpsRef.current.accuracy,
                timestamp: new Date().toISOString(),
                source: currentGpsRef.current.hasRealFix ? 'live_gps' : 'trailhead',
              },
              telemetryRef.current
            ).catch(() => {});
          }
          return 0;
        }
        if (prev % 10 === 0) {
          playInactivityCheckPromptCue();
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [inactivityConfirmModalOpen, handleTriggerSmartSos]);

  const handlePreDownloadOfflineCache = async () => {
    setIsPreDownloading(true);
    setDownloadProgress(5);
    try {
      await downloadTrailOfflinePackage(selectedTrail.id, (pct) => {
        setDownloadProgress(pct);
      });
      setCacheVerified(true);
    } catch (e) {
      console.warn('Offline trail cache warning:', e);
    } finally {
      setDownloadProgress(100);
      setIsPreDownloading(false);
    }
  };

  const handleCopySos = (textToCopy: string) => {
    navigator.clipboard.writeText(textToCopy);
    setCopiedSos(true);
    setTimeout(() => setCopiedSos(false), 2500);
  };

  const formatCountdown = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  };

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);

  if (!shouldRender) return null;

  const displayedElevationPts = selectedTrail.elevationProfile || [];
  const minAlt = displayedElevationPts.length
    ? Math.min(...displayedElevationPts.map((p) => p.altitude)) - 60
    : 1400;
  const maxAlt = displayedElevationPts.length
    ? Math.max(...displayedElevationPts.map((p) => p.altitude))
    : 2100;
  const altSpan = Math.max(120, maxAlt - minAlt);

  const liveTrackingUrl = activeSession
    ? buildTrailTrackingUrl(activeSession.id, activeSession.trackingToken)
    : '';

  const startAlertText = activeSession
    ? `CAMGO TRAIL START: ${activeSession.hikerName} (Group: ${activeSession.groupSize}) started ${selectedTrail.name} at ${new Date(
        activeSession.recordingStartedAt || activeSession.startedAt
      ).toLocaleTimeString('en-MY', {
        hour: '2-digit',
        minute: '2-digit',
      })}. Expected return: ${activeSession.expectedHours} hours. Live Footprint Map: ${liveTrackingUrl}`
    : '';

  const activeTrailheadCoords: [number, number] =
    selectedTrail.coordinates[0] || [4.4715, 101.3805];

  const turnAroundStatus = computeTurnAroundStatus({
    currentCoords: currentGps.hasRealFix
      ? [currentGps.lat, currentGps.lng]
      : activeTrailheadCoords,
    trailheadCoords: activeTrailheadCoords,
    currentAltitudeM: currentGps.altitude,
    trailheadAltitudeM: selectedTrail.elevationProfile?.[0]?.altitude,
    cachedSunsetClock: safetyStatus?.sunset,
    nowMs: turnAroundNowMs,
  });

  const backtrackEval =
    isBacktrackActive && backtrackQueue.length > 0
      ? evaluateBacktrackStep(
          backtrackQueue,
          [currentGps.lat, currentGps.lng],
          compassHeading
        )
      : null;

  const shouldShowLowBatteryPrompt =
    passportUnlocked &&
    isRecording &&
    telemetry.batteryPercent !== null &&
    telemetry.batteryPercent < 15 &&
    !isSurvivalMode &&
    !batteryPromptDismissed;

  return (
    <div className={`fixed inset-0 z-[150] bg-slate-950 flex flex-col overflow-hidden ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="trails" />
      <div className="relative z-10 w-full h-[100dvh] flex flex-col overflow-hidden">
        {/* Clean Full-Width Top Status Strip + Title & Action Row */}
        <header className="shrink-0 z-30 flex flex-col gap-2 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md camgo-stagger-1">
          {/* Row 1: Stretches edge-to-edge from top-left to top-right */}
          <div className="w-full flex items-center justify-between gap-2 text-[10px] font-mono font-bold text-stone-300 leading-none">
            <span className="text-emerald-400 uppercase tracking-wider whitespace-nowrap">
              {language === 'bm' ? 'JARINGAN KESELAMATAN PERCUMA' : 'FREE SAFETY NET'}
            </span>
            <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
              <span className="text-stone-500">•</span>
              <span className="inline-flex items-center gap-1">
                {telemetry.isOnline ? (
                  <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-400 shrink-0" />
                )}
                <span>
                  {telemetry.isOnline
                    ? telemetry.effectiveType.toUpperCase()
                    : language === 'bm'
                    ? 'LUAR TALIAN'
                    : 'OFFLINE'}
                </span>
              </span>
              {telemetry.batteryPercent !== null && (
                <>
                  <span className="text-stone-500">•</span>
                  <span className="inline-flex items-center gap-1">
                    {telemetry.isCharging ? (
                      <BatteryCharging className="w-3 h-3 text-emerald-400 shrink-0" />
                    ) : (
                      <Battery className="w-3 h-3 text-amber-300 shrink-0" />
                    )}
                    <span>{telemetry.batteryPercent}%</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Row 2: Title + Controls */}
          <div className="w-full flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                <Compass className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight leading-snug whitespace-normal break-words">
                {language === 'bm' ? 'Daftar Jejak Pantas' : 'Quick Trail Check-In'}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleDownloadPdfGuide}
                disabled={isExportingGuidePdf}
                aria-label={language === 'bm' ? 'Muat Turun Panduan PDF' : 'Download PDF Guide'}
                title={language === 'bm' ? 'Muat Turun Panduan PDF' : 'Download PDF Guide'}
                className="min-h-[38px] px-2.5 rounded-full bg-[#10241c] hover:bg-[#173328] disabled:opacity-60 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {isExportingGuidePdf
                    ? language === 'bm'
                      ? 'Menjana…'
                      : 'Exporting…'
                    : language === 'bm'
                      ? 'Panduan PDF'
                      : 'PDF Guide'}
                </span>
              </button>
              <ModulePwaControls
                moduleName="trails"
                language={language}
                onNavigateMainPage={onNavigateMainPage}
              />
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Overdue Check-Out Automated Alert Banner */}
        {isOverdue && (
          <div className="mx-3.5 sm:mx-5 mt-3 p-3.5 rounded-2xl bg-rose-950/90 border-2 border-rose-500 text-rose-100 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-black text-xs sm:text-sm text-rose-200">
                <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
                <span>
                  {language === 'bm'
                    ? 'AMARAN DAFTAR KELUAR LEWAT DIHANTAR KE KENALAN KECEMASAN!'
                    : 'OVERDUE CHECK-OUT ALERT SENT TO EMERGENCY CONTACT!'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCheckOutSafely}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
              >
                {language === 'bm' ? 'Daftar Keluar / Saya Selamat' : "Check-Out / I'm Safely Out"}
              </button>
            </div>
            <p className="text-xs text-rose-200/90 leading-relaxed">
              {language === 'bm'
                ? `Tempoh jangkaan pulang telah tamat. Lokasi terakhir anda telah dihantar kepada ${activeSession?.emergencyContact}.`
                : `Expected return duration expired without check-out. Your last known GPS location has been prepared for your Emergency Contact (${activeSession?.emergencyContact}).`}
            </p>
            {overdueAlertReceipt && (
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={overdueAlertReceipt.smsUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{language === 'bm' ? 'Hantar SMS Kecemasan' : 'Send Overdue SMS'}</span>
                </a>
                <a
                  href={overdueAlertReceipt.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{language === 'bm' ? 'WhatsApp Kenalan' : 'WhatsApp Contact'}</span>
                </a>
              </div>
            )}
          </div>
        )}

        {/* Single Clean Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-3.5 sm:py-5 pb-8 sm:pb-6 space-y-4">
          {nativeApkUpdate?.hasUpdate && (
            <NativeApkUpdateBanner
              language={language}
              onDismiss={() => {
                dismissNativeApkUpdate(nativeApkUpdate.releaseKey);
                setNativeApkUpdate(null);
              }}
            />
          )}
          {activeSession && !iosPushPromptDismissed && shouldShowIosPushInstallPrompt() && (
            <div className="p-3 rounded-2xl bg-sky-950/75 border border-sky-400/50 text-sky-100 flex items-start justify-between gap-2.5 text-xs">
              <div className="flex items-start gap-2 min-w-0">
                <Smartphone className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-bold text-white">
                    {language === 'bm'
                      ? 'Aktifkan Notifikasi Skrin Mati (iOS)'
                      : 'Enable Screen-Off Safety Alerts (iOS)'}
                  </div>
                  <p className="text-[11px] text-sky-100/80 leading-snug">
                    {language === 'bm'
                      ? 'Pada iPhone/iPad Safari, ketik ikon Kongsi → "Add to Home Screen" untuk menerima amaran kecemasan ketika skrin ditutup.'
                      : 'On iPhone/iPad Safari, tap Share → "Add to Home Screen" to receive critical trail safety pushes while your screen is locked.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIosPushPromptDismissed(true)}
                className="text-sky-200/70 hover:text-white p-1 shrink-0 cursor-pointer"
                aria-label="Dismiss iOS push reminder"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {!passportUnlocked && safeCheckoutConfirm && (
            <div className="p-4 rounded-2xl bg-emerald-950/85 border-2 border-emerald-400 text-emerald-100 shadow-xl space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-black text-xs sm:text-sm text-white">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>
                    {language === 'bm'
                      ? `Daftar Keluar Selamat Disahkan — ${safeCheckoutConfirm.trailName}`
                      : `Safe Check-Out Recorded — ${safeCheckoutConfirm.trailName}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSafeCheckoutConfirm(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-emerald-200 cursor-pointer shrink-0"
                  aria-label="Dismiss safe checkout banner"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-emerald-200/90 leading-snug">
                {language === 'bm'
                  ? `Hantar pengesahan WhatsApp bahawa anda telah keluar dengan selamat kepada ${safeCheckoutConfirm.contactName}.`
                  : `Send a quick WhatsApp confirmation to ${safeCheckoutConfirm.contactName} letting them know you have safely exited the trail.`}
              </p>
              {safeCheckoutConfirm.stats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="rounded-xl bg-black/30 border border-emerald-400/25 px-2.5 py-2 text-center">
                    <div className="text-[10px] font-mono uppercase text-emerald-300/80">
                      {language === 'bm' ? 'Jarak' : 'Distance'}
                    </div>
                    <div className="text-sm font-black text-white tabular-nums">
                      {safeCheckoutConfirm.stats.distanceKm} km
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/30 border border-emerald-400/25 px-2.5 py-2 text-center">
                    <div className="text-[10px] font-mono uppercase text-emerald-300/80">
                      {language === 'bm' ? 'Tempoh' : 'Duration'}
                    </div>
                    <div className="text-sm font-black text-white tabular-nums">
                      {safeCheckoutConfirm.stats.durationLabel}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/30 border border-emerald-400/25 px-2.5 py-2 text-center">
                    <div className="text-[10px] font-mono uppercase text-emerald-300/80">
                      {language === 'bm' ? 'Rentak Purata' : 'Avg Pace'}
                    </div>
                    <div className="text-sm font-black text-white tabular-nums">
                      {safeCheckoutConfirm.stats.avgPaceLabel}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/30 border border-emerald-400/25 px-2.5 py-2 text-center">
                    <div className="text-[10px] font-mono uppercase text-emerald-300/80">
                      {language === 'bm' ? 'Ketinggian +' : 'Elev. Gain'}
                    </div>
                    <div className="text-sm font-black text-white tabular-nums">
                      +{safeCheckoutConfirm.stats.elevationGainM}m
                    </div>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={safeCheckoutConfirm.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-extrabold text-xs shadow-lg"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>
                    {language === 'bm'
                      ? 'Hantar WhatsApp Saya Selamat Keluar'
                      : 'Send "I Safely Exited" via WhatsApp'}
                  </span>
                </a>
                {safeCheckoutConfirm.summaryData && (
                  <button
                    type="button"
                    onClick={() => setShowSummaryCardModal(true)}
                    className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#0c1f1a] hover:bg-[#102923] border border-emerald-400/50 text-emerald-200 font-extrabold text-xs cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 shrink-0" />
                    <span>
                      {language === 'bm' ? 'Kad Ringkasan PNG' : 'Share Summary Card'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsTrailPassportOpen(true)}
                  className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-extrabold text-xs cursor-pointer"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>{language === 'bm' ? 'Pasport Pendakian' : 'Hiking Passport'}</span>
                </button>
                {safeCheckoutConfirm.sessionId && (
                  confirmDeleteCheckoutTrack ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deleteCompletedTrailTrack(safeCheckoutConfirm.sessionId!, {
                            status: 'completed',
                            isActive: false,
                            ownerUid: safeCheckoutConfirm.ownerUid || currentUser?.uid || null,
                            isAdmin: isStrictAdminUser(currentUser) || isAllowedAdminEmail(auth?.currentUser?.email),
                          });
                          setConfirmDeleteCheckoutTrack(false);
                          if (res.deleted) {
                            setSafeCheckoutConfirm(null);
                          }
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs cursor-pointer"
                      >
                        {language === 'bm' ? 'Sahkan Padam' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCheckoutTrack(false)}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs cursor-pointer"
                      >
                        {language === 'bm' ? 'Batal' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCheckoutTrack(true)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-950/75 hover:bg-rose-900/80 border border-rose-500/45 text-rose-200 font-extrabold text-xs cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{language === 'bm' ? 'Padam Rekod' : 'Delete Track'}</span>
                    </button>
                  )
                )}
              </div>
              {safeCheckoutConfirm.rankUpMessage && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 text-xs font-extrabold">
                  {safeCheckoutConfirm.rankUpMessage}
                </div>
              )}
              <HikeSummaryCardModal
                isOpen={showSummaryCardModal}
                onClose={() => setShowSummaryCardModal(false)}
                data={safeCheckoutConfirm.summaryData || null}
                language={language}
              />
            </div>
          )}

          {/* ==================== ANDROID APK DOWNLOAD BANNER (WEB PWA NON-IOS ONLY) ==================== */}
          {!passportUnlocked && showApkDownloadBanner && (
            <AndroidApkDownloadBanner
              language={language}
              onDismiss={() => {
                dismissAndroidApkDownloadBanner();
                setShowApkDownloadBanner(false);
              }}
            />
          )}

          {/* ==================== SAFETY PASSPORT & TRAIL UNLOCK FORM ==================== */}
          {!passportUnlocked && (
            <form
              noValidate
              onSubmit={handleSubmitSafetyPassport}
              className="p-3.5 sm:p-6 rounded-2xl sm:rounded-3xl bg-stone-950/90 border border-emerald-500/40 shadow-xl space-y-4 animate-in fade-in duration-200"
            >
              {/* Optional Resume / Reset Active Track Banner if a live session is cached */}
              {resumableSession && (
                <div className="p-3.5 rounded-2xl bg-emerald-950/55 border border-emerald-500/40 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[11px] font-mono font-bold uppercase text-emerald-300">
                        {language === 'bm' ? 'Sambung pendakian aktif?' : 'Resume active hike?'}
                      </div>
                      <div className="text-xs text-stone-200 whitespace-normal break-words leading-snug">
                        {resumableSession.trailName} • {language === 'bm' ? 'Pendaki' : 'Hiker'}: {resumableSession.hikerName}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleResumeCachedSession}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shrink-0 cursor-pointer flex items-center justify-center gap-1.5 shadow-md"
                      >
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span>{language === 'bm' ? 'Sambung Mendaki' : 'Resume Hike'}</span>
                      </button>

                      {!isConfirmingResetSession ? (
                        <button
                          type="button"
                          onClick={() => setIsConfirmingResetSession(true)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-rose-500/40 text-rose-300 font-bold text-xs shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>{language === 'bm' ? 'Simpan & Tamat' : 'Save & End'}</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleResetActiveCachedSession}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shrink-0 cursor-pointer shadow-md"
                          >
                            {language === 'bm' ? 'Sahkan Tamat' : 'Confirm End'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsConfirmingResetSession(false)}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs shrink-0 cursor-pointer"
                          >
                            {language === 'bm' ? 'Batal' : 'Cancel'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0 mt-0.5">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-mono font-bold text-emerald-300">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span>
                          {currentGps.hasRealFix
                            ? `${language === 'bm' ? 'GPS Sedia' : 'GPS Ready'} (±${currentGps.accuracy}m)`
                            : language === 'bm'
                            ? 'GPS Sedia'
                            : 'GPS Ready'}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-stone-400">
                        {language === 'bm' ? 'Mod Tetamu Segera' : 'Instant Guest Mode'}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-xl font-heading font-black text-white leading-tight whitespace-normal break-words">
                      {language === 'bm'
                        ? 'Daftar Jejak Pantas (Jaringan Keselamatan Percuma)'
                        : 'Quick Trail Check-In (Free Safety Net)'}
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                      {language === 'bm'
                        ? 'Mahu mendaki? Tiada isyarat di hadapan. Tetapkan Jaringan Keselamatan Percuma 30-Saat untuk keluarga anda.'
                        : 'Going for a hike? No signal ahead. Set a Free 30-Second Safety Net for your family.'}
                    </p>
                  </div>
                </div>

                {currentUser ? (
                  <div className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/60 border border-emerald-500/30 text-xs text-emerald-300 font-bold max-w-full shrink-0">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="break-all whitespace-normal">{currentUser.email}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="self-start sm:self-auto min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/10 text-[11px] font-semibold text-stone-300 flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{language === 'bm' ? 'Log Masuk (Pilihan)' : 'Sign In (Optional)'}</span>
                  </button>
                )}
              </div>

              <p className="text-xs text-stone-300 leading-relaxed">
                {language === 'bm'
                  ? 'Tiada pendaftaran diperlukan. Rekod daftar masuk, koordinat Quick Ping, dan pemasa jangkaan pulang anda disimpan di telefon walaupun tiada isyarat, dan disegerak automatik apabila rangkaian kembali.'
                  : 'No registration or email required. Your check-in record, Quick Ping locations, and overdue return timer save locally even with zero signal and auto-sync when cellular data reconnects, giving your Emergency Contact a live tracking link.'}
              </p>

              {/* Download PDF Field Guide & Trail Hiking Passport Row */}
              <div className="pt-1 pb-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPdfGuide}
                  disabled={isExportingGuidePdf}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-emerald-950/75 hover:bg-emerald-900/75 disabled:opacity-60 text-emerald-100 border border-emerald-500/45 font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer active:scale-95 transition-all"
                >
                  <Download className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>
                    {isExportingGuidePdf
                      ? language === 'bm'
                        ? 'Menjana Panduan PDF A4…'
                        : 'Generating A4 PDF Guide…'
                      : language === 'bm'
                        ? 'Muat Turun Panduan PDF (Luar Talian)'
                        : 'Download PDF Guide'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsTrailPassportOpen(true)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-amber-950/60 hover:bg-amber-900/65 text-amber-100 border border-amber-500/45 font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer active:scale-95 transition-all"
                >
                  <Award className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>
                    {language === 'bm' ? 'Pasport Pendakian & Pangkat' : 'Trail Hiking Passport'}
                  </span>
                </button>
              </div>

              {/* Collapsible Forestry Permit (HSK) & Malim Gunung (MGP) Rules Capsule (Collapsed by default) */}
              <div className="rounded-2xl bg-amber-950/30 border border-amber-500/35 overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isPermitCapsuleOpen}
                  onClick={() => setIsPermitCapsuleOpen((prev) => !prev)}
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-amber-950/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                    <FileText className="w-4 h-4 text-amber-300 shrink-0 mt-0.5 sm:mt-0" />
                    <span className="text-xs font-bold text-amber-200 whitespace-normal leading-snug">
                      {language === 'bm'
                        ? 'Panduan & Syarat Permit HSK & Malim Gunung (MGP)'
                        : 'Forestry Permit (HSK) & Malim Gunung (MGP) Rules & Guide'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 text-[11px] font-bold text-amber-300">
                    <span>{isPermitCapsuleOpen ? 'Hide' : 'View'}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isPermitCapsuleOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isPermitCapsuleOpen && (
                  <div className="px-3.5 pb-3.5 pt-2.5 border-t border-amber-500/25 space-y-3 text-xs text-stone-200 leading-relaxed animate-in fade-in duration-150">
                    <p className="text-amber-100 font-medium">
                      {language === 'bm'
                        ? 'Mana-mana laluan atau gunung dalam Hutan Simpanan Kekal (HSK) Cameron Highlands memerlukan permit perhutanan rasmi dan Malim Gunung Perhutanan (MGP) berdaftar untuk puncak altitud tinggi.'
                        : 'Any hiking trail or mountain inside a Permanent Forest Reserve (HSK) in Cameron Highlands officially requires a forestry permit, and a registered Malim Gunung Perhutanan (MGP) guide is mandatory for high-altitude peaks.'}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-stone-950/90 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                          Guide Ratio
                        </div>
                        <div className="text-sm font-black text-white">1 : 7</div>
                        <div className="text-[11px] text-stone-400">Max 7 hikers per licensed MGP</div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-stone-950/90 border border-white/10">
                        <div className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                          Daily Quota
                        </div>
                        <div className="text-sm font-black text-white">~60 Hikers / Day</div>
                        <div className="text-[11px] text-stone-400">Pahang Forestry daily cap</div>
                      </div>
                    </div>

                    <ul className="space-y-1.5 text-[11px] text-stone-300">
                      <li>
                        <strong className="text-rose-300">Gunung Irau (Trail 14):</strong> Permit HSK &amp; MGP guide strictly enforced past boardwalk.
                      </li>
                      <li>
                        <strong className="text-amber-300">Gunung Siku, Yong Belar &amp; Suku:</strong> Advance HSK permits &amp; registered guides required.
                      </li>
                      <li>
                        <strong className="text-emerald-300">Gunung Brinchang (Trail 1):</strong> Full jungle route from Brinchang requires permit &amp; guide.
                      </li>
                    </ul>

                    <a
                      href="https://www.facebook.com/p/Persatuan-Malim-Gunung-Cameron-Highlands-PMGCH-100088179327815/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Book Malim Gunung Guide (PMGCH)</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {/* Offline Trail Map Download Selector */}
                    <OfflineTrailMapsDownloadCard
                      language={language}
                      defaultTrailId={selectedTrailId || selectedTrail.id}
                      onDownloadComplete={() => setCacheVerified(true)}
                    />
                  </div>
                )}
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/60 text-xs text-rose-200 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Step 1: Unlocked Trail Selector at Top of Form (Auto-fills Expected Return Duration) */}
              <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-emerald-500/35 space-y-2">
                <label
                  htmlFor="camgo-select-your-trail"
                  className="block text-[11px] font-bold uppercase text-emerald-300"
                >
                  {language === 'bm' ? 'Pilih Laluan Anda *' : 'Select Your Trail *'}
                </label>
                <select
                  id="camgo-select-your-trail"
                  required
                  value={selectedTrailId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedTrailId(val);
                    const t = availableTrails.find((x) => x.id === val);
                    if (t) {
                      setSelectedTrail(
                        resolveTrailWithCurrentLocation(
                          t,
                          currentGps.hasRealFix ? [currentGps.lat, currentGps.lng] : null
                        )
                      );
                      setExpectedHours(computeRecommendedReturnHours(t.estDurationHrs));
                    }
                  }}
                  className="w-full max-w-full min-h-[48px] px-3 py-2.5 rounded-xl border bg-stone-950 border-emerald-500/45 text-white font-semibold text-xs sm:text-sm focus:outline-none focus:border-emerald-400 cursor-pointer transition-colors"
                >
                  <option value="">
                    {language === 'bm' ? '-- Pilih laluan anda --' : '-- Choose your hiking trail --'}
                  </option>
                  {availableTrails.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} — {t.difficulty} ({t.distanceKm}km • {t.estDurationHrs})
                    </option>
                  ))}
                </select>
                {selectedTrailId && (
                  <div className="text-[11px] text-stone-300 whitespace-normal break-words leading-snug space-y-0.5 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedTrail.isAdminTest && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 font-mono font-bold text-[10px]">
                          [Admin Test]
                        </span>
                      )}
                      <span className="font-bold text-emerald-300">{selectedTrail.name}</span>
                      <span>
                        • {selectedTrail.difficulty} ({selectedTrail.distanceKm}km • {selectedTrail.estDurationHrs})
                      </span>
                    </div>
                    <div className="text-[10px] text-stone-400">
                      {selectedTrail.trailheadName} → {selectedTrail.peakName || 'Finish'}
                    </div>
                    {(() => {
                      const cachedW = readCachedRidgeWeather(selectedTrail.id);
                      const mudRisk = evaluateTrailMudRisk(
                        cachedW?.precipitation24hMm ?? 0,
                        selectedTrail.name
                      );
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[9.5px] font-mono font-bold ${mudRisk.badgeClasses}`}
                            title={language === 'bm' ? mudRisk.adviceBm : mudRisk.adviceEn}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${mudRisk.dotColorClass}`} />
                            <span>
                              24h Rain {mudRisk.rawRainfallMm}mm ·{' '}
                              {language === 'bm' ? mudRisk.labelBm : mudRisk.labelEn}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowPreHikeChecklistModal(true)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[9.5px] font-bold cursor-pointer"
                          >
                            <span>
                              {preHikeChecklistDraft && !preHikeChecklistDraft.skipped
                                ? language === 'bm'
                                  ? 'Permit & Gear Disimpan ✓'
                                  : 'Permit & Gear Saved ✓'
                                : language === 'bm'
                                ? '+ Permit & Gear'
                                : '+ Permit & Gear Check'}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                )}
                <PreHikeChecklistModal
                  isOpen={showPreHikeChecklistModal}
                  onClose={() => setShowPreHikeChecklistModal(false)}
                  onComplete={(data) => setPreHikeChecklistDraft(data)}
                  sessionKey="prehike_draft"
                  initialBatteryPct={telemetry.batteryPercent}
                  language={language}
                />
              </div>

              {/* Required Check-In Fields — Clean Single-Column Stack on Mobile, 2-Column on Desktop */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-stone-300 mb-1">
                    {language === 'bm' ? 'Nama Pendaki *' : 'Hiker Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={hikerName}
                    onChange={(e) => setHikerName(e.target.value)}
                    placeholder={language === 'bm' ? 'Cth: Ahmad Faris' : 'e.g., Ahmad Faris'}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-stone-300 mb-1">
                    {language === 'bm' ? 'Bilangan Ahli *' : 'Party Size *'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={30}
                    placeholder={language === 'bm' ? 'Cth: 2' : 'e.g., 2'}
                    value={groupSize}
                    onChange={(e) => setGroupSize(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-stone-300 mb-1">
                    {language === 'bm' ? 'Nama Kenalan Kecemasan *' : 'Emergency Contact Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder={language === 'bm' ? 'Cth: Siti (Pasangan / Waris)' : 'e.g., Siti (Spouse / Family)'}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="camgo-emergency-contact-phone"
                      className="block text-[11px] font-bold uppercase text-stone-300"
                    >
                      {language === 'bm' ? 'No. Telefon Kenalan Kecemasan *' : 'Emergency Contact Phone *'}
                    </label>
                    {savedTrailContacts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsContactPopoverOpen((open) => !open)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer transition-colors"
                      >
                        <span>
                          {language === 'bm'
                            ? `Tersimpan (${savedTrailContacts.length})`
                            : `Saved Contacts (${savedTrailContacts.length})`}
                        </span>
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            isContactPopoverOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      id="camgo-emergency-contact-phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={emergencyContact}
                      onChange={(e) => {
                        setEmergencyContact(e.target.value);
                        if (multiPhoneChoices) setMultiPhoneChoices(null);
                      }}
                      placeholder={language === 'bm' ? 'Cth: +60123456789' : 'e.g., +60123456789'}
                      className="flex-1 min-w-0 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={handleBrowseContacts}
                      title={
                        contactPickerSupported
                          ? language === 'bm'
                            ? 'Pilih daripada buku kenalan telefon'
                            : 'Pick from device contacts'
                          : language === 'bm'
                          ? 'Pilih kenalan tersimpan atau semak sokongan kenalan'
                          : 'Open contacts / saved contacts'
                      }
                      aria-label={language === 'bm' ? 'Cari Kenalan' : 'Browse Contacts'}
                      className="min-h-[46px] px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 text-emerald-200 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">
                        {language === 'bm' ? 'Pilih Kenalan' : 'Browse Contacts'}
                      </span>
                      <span className="sm:hidden">
                        {language === 'bm' ? 'Kenalan' : 'Contacts'}
                      </span>
                    </button>
                  </div>

                  {/* Multi-number picker when a contact has more than one phone number */}
                  {multiPhoneChoices && multiPhoneChoices.phones.length > 1 && (
                    <div className="mt-2 rounded-xl bg-stone-950/95 border border-emerald-500/40 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-300">
                          {language === 'bm'
                            ? `Pilih nombor untuk ${multiPhoneChoices.name || 'kenalan'}:`
                            : `Choose a number for ${multiPhoneChoices.name || 'contact'}:`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setMultiPhoneChoices(null)}
                          className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                          aria-label={language === 'bm' ? 'Tutup pilihan nombor' : 'Close number picker'}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {multiPhoneChoices.phones.map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() =>
                              applyEmergencyContactChoice(num, multiPhoneChoices.name)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-400/40 text-xs font-mono font-bold text-white cursor-pointer transition-colors"
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Saved Contacts quick-pick chips / popover (localStorage fallback & shortcut) */}
                  {savedTrailContacts.length > 0 && isContactPopoverOpen && (
                    <div className="mt-2 rounded-xl bg-stone-950/95 border border-white/15 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-mono uppercase font-bold text-stone-300">
                          {language === 'bm' ? 'Kenalan Kecemasan Tersimpan' : 'Saved Emergency Contacts'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsContactPopoverOpen(false)}
                          className="p-0.5 text-stone-400 hover:text-white cursor-pointer"
                          aria-label={language === 'bm' ? 'Tutup kenalan tersimpan' : 'Close saved contacts'}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {savedTrailContacts.map((c) => {
                          const isSelected =
                            normalizeContactPhone(emergencyContact) ===
                            normalizeContactPhone(c.phone);
                          return (
                            <div
                              key={c.phone}
                              className={`inline-flex items-center gap-1 rounded-lg border pl-2.5 pr-1 py-1 text-[11px] transition-colors ${
                                isSelected
                                  ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-100'
                                  : 'bg-stone-900 border-white/15 text-stone-200 hover:border-emerald-400/40'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => applyEmergencyContactChoice(c.phone, c.name)}
                                className="inline-flex items-center gap-1.5 cursor-pointer text-left"
                              >
                                {isSelected && <Check className="w-3 h-3 text-emerald-300 shrink-0" />}
                                <span className="font-bold truncate max-w-[110px]">
                                  {c.name || (language === 'bm' ? 'Kenalan' : 'Contact')}
                                </span>
                                <span className="font-mono text-[10px] text-stone-400">
                                  {c.phone}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSavedTrailContacts(removeSavedTrailContact(c.phone));
                                }}
                                aria-label={
                                  language === 'bm'
                                    ? `Padam ${c.name || c.phone}`
                                    : `Remove ${c.name || c.phone}`
                                }
                                className="p-0.5 rounded text-stone-500 hover:text-rose-300 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick-pick chips directly visible on unsupported browsers when saved contacts exist */}
                  {!contactPickerSupported &&
                    savedTrailContacts.length > 0 &&
                    !isContactPopoverOpen && (
                      <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        <span className="text-[10px] font-mono uppercase text-stone-400 shrink-0">
                          {language === 'bm' ? 'Pantas:' : 'Quick:'}
                        </span>
                        {savedTrailContacts.slice(0, 3).map((c) => (
                          <button
                            key={`chip-${c.phone}`}
                            type="button"
                            onClick={() => applyEmergencyContactChoice(c.phone, c.name)}
                            className="px-2 py-0.5 rounded-full bg-stone-900 hover:bg-emerald-950/60 border border-white/15 hover:border-emerald-400/40 text-[10.5px] font-semibold text-stone-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                          >
                            {c.name ? `${c.name} · ` : ''}
                            <span className="font-mono text-stone-400">{c.phone}</span>
                          </button>
                        ))}
                      </div>
                    )}

                  {/* Brief, non-blocking helper note for unsupported / blocked / empty contact pick */}
                  {contactPickerNote && (
                    <div className="mt-1.5 flex items-start justify-between gap-2 rounded-lg bg-amber-500/10 border border-amber-400/30 px-2.5 py-1.5 text-[11px] text-amber-200 leading-snug">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <Info className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                        <span>{contactPickerNote}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setContactPickerNote(null)}
                        aria-label={language === 'bm' ? 'Tutup nota' : 'Dismiss note'}
                        className="p-0.5 text-amber-300/80 hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  {/* Inline Malaysian phone validation */}
                  {emergencyPhoneValidation && !emergencyPhoneValidation.valid && (
                    <p className="mt-1 text-[11px] text-rose-300 font-semibold">
                      {language === 'bm'
                        ? emergencyPhoneValidation.errorBm
                        : emergencyPhoneValidation.errorEn}
                    </p>
                  )}

                  {/* Optional Emergency Contact Email with inline validation */}
                  <div className="mt-2.5">
                    <label className="block text-[10.5px] font-bold uppercase text-stone-400 mb-1">
                      {language === 'bm'
                        ? 'E-mel Kenalan Kecemasan (Pilihan)'
                        : 'Emergency Contact Email (Optional)'}
                    </label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={emergencyContactEmail}
                      onChange={(e) => setEmergencyContactEmail(e.target.value)}
                      placeholder={language === 'bm' ? 'Cth: keluarga@contoh.com' : 'e.g., family@example.com'}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-xs focus:outline-none focus:border-emerald-400"
                    />
                    {emergencyEmailValidation && !emergencyEmailValidation.valid && (
                      <p className="mt-1 text-[11px] text-rose-300 font-semibold">
                        {language === 'bm'
                          ? emergencyEmailValidation.errorBm
                          : emergencyEmailValidation.errorEn}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-stone-300 mb-1">
                    {language === 'bm' ? 'Anggaran Tempoh Pulang (Jam) *' : 'Expected Return Duration (Hours) *'}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={48}
                    required
                    placeholder={language === 'bm' ? 'Cth: 3.0' : 'e.g., 3.0'}
                    value={expectedHours}
                    onChange={(e) => setExpectedHours(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                  />
                  <p className="mt-1 text-[11px] text-stone-400">
                    {language === 'bm'
                      ? 'Diisi automatik dengan penimbal +1 jam apabila laluan dipilih (boleh diubah).'
                      : 'Auto-filled with trail duration + 1 hr safety buffer when you select a trail (editable).'}
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-stone-300 mb-1">
                    {language === 'bm' ? 'No. Telefon Pendaki (Pilihan)' : 'Your Phone Number (Optional)'}
                  </label>
                  <input
                    type="tel"
                    value={hikerPhone}
                    onChange={(e) => setHikerPhone(e.target.value)}
                    placeholder={language === 'bm' ? 'Untuk butang Panggil Pendaki' : 'For 1-tap Call Hiker on Watch Page'}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-white font-semibold text-sm focus:outline-none focus:border-emerald-400"
                  />
                  <p className="mt-1 text-[11px] text-stone-400">
                    {language === 'bm'
                      ? 'Membolehkan waris menghubungi anda terus dari pautan jejak langsung.'
                      : 'Allows your emergency contact to call you directly from the live watch page.'}
                  </p>
                </div>
              </div>

              {/* Pre-Hike Motion Sensor & Haptic Alerts Check */}
              <div className="p-3.5 rounded-2xl bg-stone-900/90 border border-emerald-500/30 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="p-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 shrink-0">
                      <Smartphone className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-[10px] font-mono font-black uppercase text-emerald-300 tracking-wider">
                        {language === 'bm' ? 'Ujian Pra-Mendaki Peranti' : 'Pre-Hike Hardware Check'}
                      </div>
                      <div className="text-xs font-bold text-white">
                        {language === 'bm'
                          ? 'Sensor Jatuh & Amaran Haptik'
                          : 'Motion Fall Sensor & Pocket Haptic Cues'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestMotionAndHaptics}
                    disabled={motionSensorDiagStatus === 'testing'}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-70 text-white font-bold text-xs flex items-center gap-1.5 shadow cursor-pointer active:scale-95 transition-all shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {motionSensorDiagStatus === 'testing'
                        ? language === 'bm'
                          ? 'Menguji Sensor...'
                          : 'Testing Sensors...'
                        : language === 'bm'
                        ? 'Uji Amaran Gerakan & Haptik'
                        : 'Test Motion & Haptic Alerts'}
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span
                    className={`px-2 py-1 rounded-lg border font-bold ${
                      motionSensorDiagStatus === 'active'
                        ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                        : motionSensorDiagStatus === 'testing'
                        ? 'bg-sky-950/80 border-sky-400/50 text-sky-200 animate-pulse'
                        : motionSensorDiagStatus === 'permission_needed' ||
                          motionSensorDiagStatus === 'unsupported'
                        ? 'bg-amber-950/80 border-amber-500/50 text-amber-200'
                        : 'bg-stone-950 border-white/10 text-stone-300'
                    }`}
                  >
                    {motionSensorDiagStatus === 'active'
                      ? `Motion Sensor: Active ✓ (${motionSamplesCount} samples)`
                      : motionSensorDiagStatus === 'testing'
                      ? `Motion Sensor: Checking (tilt phone)...`
                      : motionSensorDiagStatus === 'permission_needed'
                      ? 'Motion Sensor: Permission Needed'
                      : motionSensorDiagStatus === 'unsupported'
                      ? 'Motion Sensor: Unavailable / Fallback'
                      : 'Motion Sensor: Ready to Test'}
                  </span>

                  <span
                    className={`px-2 py-1 rounded-lg border font-bold ${
                      isVibrationMotorReady()
                        ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                        : 'bg-amber-950/80 border-amber-500/50 text-amber-200'
                    }`}
                  >
                    {isVibrationMotorReady()
                      ? 'Haptics: Vibration Motor Ready ✓'
                      : 'Haptics: Audio Chime Fallback Active'}
                  </span>
                </div>

                {diagSamplePhase && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono pt-0.5">
                    <span className="text-stone-400">Sample Sequence:</span>
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        diagSamplePhase === 'left'
                          ? 'bg-sky-500 text-stone-950 font-black'
                          : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      1. Left Turn
                    </span>
                    <span className="text-stone-500">→</span>
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        diagSamplePhase === 'right'
                          ? 'bg-sky-500 text-stone-950 font-black'
                          : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      2. Right Turn
                    </span>
                    <span className="text-stone-500">→</span>
                    <span
                      className={`px-1.5 py-0.5 rounded ${
                        diagSamplePhase === 'off_trail'
                          ? 'bg-rose-500 text-white font-black'
                          : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      3. Off-Trail Alert
                    </span>
                  </div>
                )}
              </div>

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/60 text-xs text-rose-100 font-semibold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {vehicleSpeedWarningKmh !== null && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-amber-950/75 border border-amber-400/60 text-xs text-amber-100 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    {language === 'bm'
                      ? `Kelajuan tinggi dikesan (${vehicleSpeedWarningKmh} km/j). Sila mulakan daftar masuk di titik mula laluan (trailhead), bukan di dalam kereta.`
                      : `Vehicle speed detected (${vehicleSpeedWarningKmh} km/h). Only start check-in at the trailhead instead of logging highway driving as a hike.`}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1.5 sm:gap-2.5 w-full min-w-0">
                <button
                  type="button"
                  onClick={handleResetToSafetyPassport}
                  className="no-mobile-clamp min-h-[46px] sm:min-h-[52px] px-3 sm:px-4 py-2 sm:py-3.5 rounded-2xl bg-stone-800 hover:bg-stone-700 text-amber-300 border border-amber-500/40 font-heading font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98] shrink-0 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>{language === 'bm' ? 'Set Semula' : 'Reset'}</span>
                </button>

                <button
                  type="submit"
                  disabled={
                    isSubmittingPassport ||
                    (emergencyPhoneValidation !== null && !emergencyPhoneValidation.valid) ||
                    (emergencyEmailValidation !== null && !emergencyEmailValidation.valid)
                  }
                  className="no-mobile-clamp flex-1 min-w-0 min-h-[46px] sm:min-h-[52px] py-2 sm:py-3.5 px-3 sm:px-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-heading font-black text-xs sm:text-base shadow-xl shadow-emerald-950 flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer transition-all active:scale-[0.99]"
                >
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span className="truncate whitespace-nowrap">
                    {isSubmittingPassport
                      ? language === 'bm'
                        ? 'Membuka...'
                        : 'Checking In...'
                      : language === 'bm'
                      ? 'Mulakan Daftar Jejak'
                      : 'Start Safe Check-In'}
                  </span>
                  <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                </button>
              </div>
              <HikerSafetySafeguardsBar
                mode="prehike"
                trail={selectedTrail}
                currentLat={currentGps.lat}
                currentLng={currentGps.lng}
                hasRealGpsFix={currentGps.hasRealFix}
                wakeLockSupported={trailWakeLockSupported}
                wakeLockActive={trailWakeLockActive}
                language={language}
              />
            </form>
          )}

          {/* ==================== CLEANED-UP INTERACTIVE TRAIL MAP & LIVE TELEMETRY VIEW ==================== */}
          {passportUnlocked && (
            <div className="space-y-3 animate-in fade-in duration-200">
              {checkOutReminderReason && !checkOutReminderDismissed && activeSession?.status !== 'completed' && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-teal-950/90 border border-teal-400/70 text-teal-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-lg"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                    <div className="text-xs leading-snug">
                      <div className="font-bold text-white">
                        {language === 'bm'
                          ? 'Sudah tamat mendaki? Daftar keluar sekarang'
                          : 'Finished your hike? Check out safely'}
                      </div>
                      <div className="text-[11px] text-teal-100/80">
                        {checkOutReminderReason === 'road_speed'
                          ? language === 'bm'
                            ? 'Kelajuan jalan raya dikesan — ketik untuk elak amaran lewat pulang palsu.'
                            : 'Road speed detected — tap below to prevent a false overdue alert.'
                          : language === 'bm'
                          ? 'Anda kembali berhampiran titik mula laluan — ketik untuk tandakan selamat.'
                          : 'You appear back at the trailhead — tap below to mark yourself safe.'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCheckOutReminderDismissed(true);
                        void handleCheckOutSafely();
                      }}
                      className="min-h-[38px] px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-stone-950 font-black text-xs cursor-pointer whitespace-nowrap"
                    >
                      {language === 'bm' ? 'Saya Selamat / Daftar Keluar' : "I'm Safe / Check Out"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckOutReminderDismissed(true)}
                      aria-label={language === 'bm' ? 'Tutup peringatan' : 'Dismiss reminder'}
                      className="p-1.5 rounded-lg bg-stone-900/70 text-stone-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {vehicleSpeedWarningKmh !== null && (
                <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-400/50 text-[11px] text-amber-100 flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    {language === 'bm'
                      ? `Kelajuan kenderaan (${vehicleSpeedWarningKmh} km/j) dikesan. Pastikan anda telah daftar keluar jika sudah meninggalkan laluan.`
                      : `Vehicle speed (${vehicleSpeedWarningKmh} km/h) detected. Check out if you have already left the trailhead.`}
                  </span>
                </div>
              )}

              <HikerSafetySafeguardsBar
                mode="active"
                trail={selectedTrail}
                currentLat={currentGps.lat}
                currentLng={currentGps.lng}
                hasRealGpsFix={currentGps.hasRealFix}
                wakeLockSupported={trailWakeLockSupported}
                wakeLockActive={trailWakeLockActive}
                language={language}
              />
              <ActiveHikeSafetySuite
                trail={selectedTrail}
                sessionId={activeSession?.id || `local_${selectedTrail.id}`}
                hikerName={activeSession?.hikerName || hikerName || 'Hiker'}
                hikeStartIso={activeSession?.recordingStartedAt || activeSession?.startedAt || null}
                estDurationHours={
                  activeSession?.expectedHours ||
                  parseFloat(computeRecommendedReturnHours(selectedTrail.estDurationHrs)) ||
                  2.5
                }
                elapsedRecordingSec={elapsedRecordingSec}
                currentLat={currentGps.lat}
                currentLng={currentGps.lng}
                currentAltitudeM={currentGps.altitude}
                accuracyM={currentGps.accuracy}
                hasRealGpsFix={currentGps.hasRealFix}
                batteryPct={telemetry.batteryPercent}
                distanceTraveledKm={
                  breadcrumbs.length > 1
                    ? breadcrumbs.reduce((acc, pt, i) => {
                        if (i === 0 || pt.segmentBreak) return acc;
                        const prev = breadcrumbs[i - 1];
                        return acc + haversineDistanceMeters(prev.lat, prev.lng, pt.lat, pt.lng) / 1000;
                      }, 0)
                    : 0
                }
                language={language}
                onChecklistUpdated={(data) => {
                  setPreHikeChecklistDraft(data);
                  if (activeSession) {
                    const updated = { ...activeSession, preHikeChecklist: data };
                    setActiveSession(updated);
                    saveCachedActiveTrailSession(updated);
                  }
                }}
              />
              {/* Stuck-Beacon Diagnostics: Last Fix Age, Refresh GPS, Precise Location & Wake Lock Notice */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-900/90 border border-stone-700/80 text-[11px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        trailLastFixAt && Date.now() - trailLastFixAt > 25000
                          ? 'bg-amber-400 animate-pulse'
                          : trailLastFixAt
                          ? 'bg-emerald-400'
                          : 'bg-sky-400 animate-pulse'
                      }`}
                    />
                    <span className="font-mono text-stone-200 truncate">
                      {trailLastFixAt
                        ? language === 'bm'
                          ? `Kemas kini GPS terakhir: ${Math.max(0, Math.floor((Date.now() - trailLastFixAt) / 1000))} saat lalu`
                          : `Last GPS fix: ${Math.max(0, Math.floor((Date.now() - trailLastFixAt) / 1000))} sec ago`
                        : language === 'bm'
                        ? 'Menunggu kunci GPS tepat...'
                        : 'Waiting for initial GPS fix...'}
                    </span>
                    {typeof trailLastAccuracyM === 'number' && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                          trailPreciseLocationWarning
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                        }`}
                      >
                        ±{Math.round(trailLastAccuracyM)}m
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={forceRefreshTrailGps}
                    className="h-7 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-400/50 text-emerald-200 font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{language === 'bm' ? 'Segar GPS' : 'Refresh GPS'}</span>
                  </button>
                </div>

                {trailPreciseLocationWarning && (
                  <div className="px-3 py-2 rounded-xl bg-amber-950/70 border border-amber-400/50 text-amber-100 text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      {language === 'bm'
                        ? `Ketepatan GPS rendah (±${Math.round(trailLastAccuracyM || 0)}m). Sila aktifkan "Lokasi Tepat" (Precise Location) dalam tetapan pelayar atau telefon anda.`
                        : `Low GPS accuracy (±${Math.round(trailLastAccuracyM || 0)}m). Enable "Precise Location" in your browser or OS settings.`}
                    </span>
                  </div>
                )}

                {(isRecording || sosActive) &&
                  (trailWakeLockNoticeState === 'unsupported' ||
                    trailWakeLockNoticeState === 'released' ||
                    (!trailWakeLockSupported && !trailWakeLockActive)) && (
                    <div className="px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-500/45 text-amber-100 text-[11px] flex items-start gap-2">
                      <Smartphone className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                      <span>
                        {language === 'bm'
                          ? 'Biarkan CamGo dibuka semasa mendaki supaya beacon langsung anda terus dikemas kini.'
                          : 'Keep CamGo open during tracking so your live beacon keeps updating.'}
                      </span>
                    </div>
                  )}
              </div>

              {(isRecording || sosActive || trailGpsErrorCode !== null) && (
                <MobileTrackingHelperBanner
                  language={language}
                  gpsStatus={trailGpsStatus}
                  errorCode={trailGpsErrorCode}
                  errorMessage={trailGpsErrorMessage}
                  lastFixAt={trailLastFixAt}
                  wakeLockSupported={trailWakeLockSupported}
                  wakeLockActive={trailWakeLockActive}
                  keepAwakeEnabled={trailKeepAwakeEnabled}
                  onToggleKeepAwake={setTrailKeepAwakeEnabled}
                  onRetryGps={forceRefreshTrailGps}
                />
              )}
              {/* Compact "Share Live Tracking Link" Card inside Active Hike HUD */}
              {activeSession && (
                <div className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-emerald-950/90 via-stone-900 to-stone-950 border border-emerald-500/45 text-stone-100 shadow-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shrink-0">
                        <Share2 className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono font-black uppercase text-emerald-300 tracking-wider">
                            {language === 'bm' ? 'Kongsi Pautan Jejak Langsung' : 'Share Live Tracking Link'}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                              !telemetry.isOnline
                                ? 'bg-amber-500/20 text-amber-200'
                                : isSyncingCloud || pendingSyncCount > 0
                                ? 'bg-sky-500/20 text-sky-200'
                                : 'bg-emerald-500/20 text-emerald-200'
                            }`}
                          >
                            {!telemetry.isOnline
                              ? language === 'bm'
                                ? 'Luar Talian (Merakam)'
                                : 'Offline (Recording Locally)'
                              : isSyncingCloud || pendingSyncCount > 0
                              ? language === 'bm'
                                ? 'Menyegerak...'
                                : 'Syncing'
                              : language === 'bm'
                              ? 'Dalam Talian'
                              : 'Online'}
                          </span>
                          {isWeakGpsSignal && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[9px] font-mono font-bold">
                              {language === 'bm'
                                ? `GPS Lemah${weakGpsAccuracy ? ` (±${weakGpsAccuracy}m)` : ''}`
                                : `Weak Signal${weakGpsAccuracy ? ` (±${weakGpsAccuracy}m)` : ''}`}
                            </span>
                          )}
                          {activeSession && (() => {
                            const cls = classifyTrailHikerStatus({
                              status: activeSession.status,
                              isActive: activeSession.isActive,
                              checkedOutAt: activeSession.checkedOutAt,
                              emergencyStatus: activeSession.emergencyStatus,
                              alertFlags: activeSession.alertFlags,
                              inactivityState: activeSession.inactivityState,
                              isOnline: telemetry.isOnline,
                              gpsAccuracy: currentGps.accuracy,
                              isOffTrail: isOffRouteAlertActive,
                              isAtDestination: activeSession.isAtDestination,
                              isReturning: activeSession.isReturning,
                            });
                            return (
                              <span
                                className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border border-white/15 text-white"
                                style={{ backgroundColor: `${cls.colorHex}40` }}
                              >
                                {language === 'bm' ? cls.labelBm : cls.labelEn}
                              </span>
                            );
                          })()}
                          {liveDynamicEta && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[9px] font-mono font-bold">
                              {liveDynamicEta.direction === 'return' ? 'Return ETA' : 'ETA'}:{' '}
                              {new Date(liveDynamicEta.etaIso).toLocaleTimeString('en-MY', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              ({liveDynamicEta.etaMinutes}m)
                            </span>
                          )}
                          {lastCheckoutBeacon && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-[9px] font-mono font-bold">
                              Checkout Beacon Saved
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-stone-300 truncate">
                          {liveTrackingUrl}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsIceCardExpandedMobile(true)}
                      className="text-[10px] font-bold text-sky-300 hover:underline cursor-pointer shrink-0"
                    >
                      {language === 'bm' ? 'Mesej Penuh' : 'Notification Details'}
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                    <a
                      href={
                        initialAlertResult?.whatsappUrl ||
                        buildWhatsAppLink(
                          activeSession.emergencyContactPhone || activeSession.emergencyContact,
                          buildSafeCheckInWhatsAppMessage(activeSession)
                        )
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleMarkManualStartAlertSent}
                      className="min-h-[40px] px-2 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow active:scale-95 transition-all"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {language === 'bm' ? 'WhatsApp' : 'Send via WhatsApp'}
                      </span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleCopyTrackingLink(liveTrackingUrl)}
                      className="min-h-[40px] px-2 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-emerald-500/40 font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer active:scale-95 transition-all"
                    >
                      {copiedTrackLink ? (
                        <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">
                        {copiedTrackLink
                          ? language === 'bm'
                            ? 'Disalin!'
                            : 'Copied!'
                          : language === 'bm'
                          ? 'Salin Pautan'
                          : 'Copy Tracking Link'}
                      </span>
                    </button>

                    {!isConfirmingEndHike ? (
                      <button
                        type="button"
                        onClick={() => setIsConfirmingEndHike(true)}
                        className="min-h-[40px] px-2 py-1.5 rounded-xl bg-teal-600/90 hover:bg-teal-500 text-white font-extrabold text-[11px] sm:text-xs flex items-center justify-center gap-1 shadow cursor-pointer active:scale-95 transition-all"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {language === 'bm' ? 'Tamat (Selamat)' : "End Check-In (I'm Safe)"}
                        </span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsConfirmingEndHike(false);
                            void handleCheckOutSafely();
                          }}
                          className="min-h-[40px] flex-1 px-2 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[10px] sm:text-xs cursor-pointer shadow"
                        >
                          {language === 'bm' ? 'Tamat?' : 'End Hike?'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsConfirmingEndHike(false)}
                          aria-label={language === 'bm' ? 'Batal' : 'Cancel'}
                          className="min-h-[40px] px-2 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-bold cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 5-Minute Record Trail Start Alert Card / Failsafe */}
              {showStartPromptModal && activeSession && (
                <>
                  <div className="sm:hidden">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setIsIceCardExpandedMobile(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setIsIceCardExpandedMobile(true);
                      }}
                      className="w-full px-3.5 py-2 rounded-full bg-gradient-to-r from-teal-950 via-stone-900 to-teal-950 border-2 border-teal-400 text-stone-100 shadow-lg flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition-transform"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="p-1 rounded-full bg-teal-500/20 text-teal-400 border border-teal-500/40 shrink-0">
                          <Footprints className="w-3.5 h-3.5" />
                        </span>
                        <span className="text-[11px] font-bold text-white truncate">
                          {language === 'bm'
                            ? `Beritahu ${activeSession.emergencyContactName || emergencyContactName}`
                            : `5-Min Alert • Notify ${activeSession.emergencyContactName || emergencyContactName}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono font-bold text-amber-300 px-2 py-0.5 rounded-full bg-amber-950/90 border border-amber-500/40">
                          {Math.floor(startFailsafeRemainingSec / 60)}:{(startFailsafeRemainingSec % 60).toString().padStart(2, '0')}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-teal-400 text-stone-950 text-[10px] font-black uppercase">
                          {language === 'bm' ? 'Buka' : 'Open'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="hidden sm:block p-4 rounded-2xl bg-gradient-to-r from-teal-950 via-stone-900 to-stone-950 border-2 border-teal-400 text-stone-100 shadow-2xl space-y-2.5 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="p-1.5 rounded-lg bg-teal-500/20 text-teal-400 border border-teal-500/40">
                          <Footprints className="w-4 h-4" />
                        </span>
                        <div>
                          <span className="text-[10px] font-mono font-black uppercase text-teal-400 tracking-wider">
                            {language === 'bm' ? 'Amaran Mula Jejak (5-Minit)' : 'Trail Start Alert (5-Min Failsafe)'}
                          </span>
                          <h4 className="text-xs font-bold text-white">
                            {language === 'bm'
                              ? `Rakaman Bermula • Beritahu ${activeSession.emergencyContactName || emergencyContactName}`
                              : `Trail Recording Active • Notify ${activeSession.emergencyContactName || emergencyContactName}`}
                          </h4>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono font-bold text-amber-300 px-2 py-0.5 rounded-lg bg-amber-950/80 border border-amber-500/40 shrink-0">
                        {Math.floor(startFailsafeRemainingSec / 60)}:{(startFailsafeRemainingSec % 60).toString().padStart(2, '0')}
                      </div>
                    </div>

                    <p className="text-[11px] text-stone-300 leading-snug">
                      {language === 'bm'
                        ? `Hantar pautan jejak langsung anda kepada ${activeSession.emergencyContactName} (${activeSession.emergencyContact}).`
                        : `Send your live tracking link to ${activeSession.emergencyContactName} (${activeSession.emergencyContact}). Automated failsafe notifies your Emergency Contact if not sent within 5 minutes.`}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <a
                        href={buildWhatsAppLink(
                          activeSession.emergencyContact,
                          `CAMGO TRAIL START: ${activeSession.hikerName} started recording ${activeSession.trailName}. Live Tracking Link: ${buildTrailTrackingUrl(activeSession.id, activeSession.trackingToken)} | GPS: https://www.google.com/maps?q=${activeSession.lastKnownLat},${activeSession.lastKnownLng}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleMarkManualStartAlertSent}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>{language === 'bm' ? 'WhatsApp Kenalan' : 'WhatsApp Contact'}</span>
                      </a>
                      <a
                        href={buildSmsLink(
                          activeSession.emergencyContact,
                          `CAMGO TRAIL START: ${activeSession.hikerName} started recording ${activeSession.trailName}. Live Tracking Link: ${buildTrailTrackingUrl(activeSession.id, activeSession.trackingToken)} | GPS: https://www.google.com/maps?q=${activeSession.lastKnownLat},${activeSession.lastKnownLng}`
                        )}
                        onClick={handleMarkManualStartAlertSent}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-all"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>{language === 'bm' ? 'SMS Kenalan' : 'SMS Contact'}</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleMarkManualStartAlertSent}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-xs cursor-pointer shrink-0"
                      >
                        {language === 'bm' ? 'Tutup / Selesai' : 'Dismiss / Done'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* 5-Minute Auto-Start Failsafe Triggered Banner */}
              {autoStartTriggeredBanner && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-950/90 border-2 border-amber-400 text-amber-100 shadow-2xl space-y-2 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        {language === 'bm'
                          ? '5-MINIT FAILSAFE: AMARAN MULA JEJAK TELAH DIHANTAR'
                          : '5-MINUTE FAILSAFE: START ALERT DISPATCHED TO EMERGENCY CONTACT'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoStartTriggeredBanner(null)}
                      className="p-1 rounded-lg hover:bg-white/10 text-stone-300 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-amber-100/90 leading-snug">
                    {autoStartTriggeredBanner.message}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {autoStartTriggeredBanner.whatsappUrl && (
                      <a
                        href={autoStartTriggeredBanner.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{language === 'bm' ? 'WhatsApp Kenalan' : 'WhatsApp Contact'}</span>
                      </a>
                    )}
                    {autoStartTriggeredBanner.smsUrl && (
                      <a
                        href={autoStartTriggeredBanner.smsUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{language === 'bm' ? 'SMS Kenalan' : 'SMS Contact'}</span>
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* Sleek Single-Row Translucent HUD Bar */}
              <div className="relative z-40">
                <div className="px-3 py-2 rounded-2xl bg-stone-900/75 backdrop-blur-xl border border-white/10 shadow-lg flex items-center justify-between gap-2">
                  {/* Left: Essential Countdown + Active Trail / GPS Status */}
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setIsSafetyBriefOpen(true)}
                      className={`px-2.5 py-1 rounded-xl border font-mono font-bold text-[11px] flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                        isOverdue
                          ? 'bg-rose-950/90 border-rose-500 text-rose-200 animate-pulse'
                          : 'bg-emerald-950/80 border-emerald-500/35 text-emerald-300 hover:bg-emerald-900/80'
                      }`}
                      title="Tap for Safety & Telemetry Brief"
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span className="tabular-nums">
                        {isOverdue ? 'OVERDUE' : formatCountdown(timeRemainingSeconds)}
                      </span>
                    </button>

                    <div className="min-w-0 flex items-center gap-1.5 text-xs text-stone-200">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          currentGps.hasRealFix ? 'bg-emerald-400' : 'bg-sky-400'
                        }`}
                      />
                      <span className="font-semibold truncate">
                        {selectedTrail.name.split(':')[0]}
                      </span>
                    </div>
                  </div>

                  {/* Right: Quick Record, Quick SOS & Collapsible Secondary Tools Pill */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleRecording}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all active:scale-95 ${
                        isRecording
                          ? 'bg-rose-600 text-white animate-pulse shadow-md'
                          : 'bg-emerald-600/90 hover:bg-emerald-500 text-white shadow-sm'
                      }`}
                      title={isRecording ? 'Pause Trail Recording' : 'Start Trail Recording'}
                    >
                      <Footprints className="w-3.5 h-3.5 shrink-0" />
                      <span className="no-mobile-clamp tabular-nums">
                        {isRecording
                          ? `${language === 'bm' ? 'Jeda' : 'Pause'} (${breadcrumbs.length})`
                          : (language === 'bm' ? 'Rakam' : 'Record')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTriggerSmartSos()}
                      disabled={manualSosDispatching}
                      aria-pressed={sosActive}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1 cursor-pointer transition-all active:scale-95 ${
                        sosActive || manualSosDispatching
                          ? 'bg-rose-600 text-white animate-pulse'
                          : 'bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border border-rose-500/35'
                      }`}
                      title="Trigger Smart SOS Alert"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span className="no-mobile-clamp">SOS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsToolsMenuOpen((prev) => !prev)}
                      aria-expanded={isToolsMenuOpen}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                        isToolsMenuOpen
                          ? 'bg-white text-stone-950 border-white shadow-md'
                          : 'bg-stone-800/80 hover:bg-stone-700/80 text-stone-200 border-white/15'
                      }`}
                      title="Trail Utilities & Secondary Controls"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xs:inline">{language === 'bm' ? 'Alatan' : 'Tools'}</span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${
                          isToolsMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Collapsible Floating Glass Tools Drawer (Normal View) */}
                {isToolsMenuOpen && !isFullScreenMap && (
                  <div className="mt-2 p-2.5 rounded-2xl bg-stone-950/92 backdrop-blur-2xl border border-white/15 shadow-2xl grid grid-cols-2 sm:grid-cols-4 gap-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setIsSunWeatherModalOpen(true);
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Sunrise className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Cuaca & Matahari' : 'Weather & Sun'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setIsCompassModalOpen(true);
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Kompas' : 'Compass Dial'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        if (compassNeedsPermission) {
                          handleRequestCompassPermission();
                        }
                        setShowRouteArrowGuide((prev) => !prev);
                      }}
                      className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        showRouteArrowGuide
                          ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                          : 'bg-stone-900/90 hover:bg-stone-800 border-white/10 text-stone-200'
                      }`}
                    >
                      <Navigation2 className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="truncate">
                        {showRouteArrowGuide
                          ? language === 'bm'
                            ? 'Anak Panah ON'
                            : 'Route Arrow ON'
                          : language === 'bm'
                          ? 'Anak Panah Arah'
                          : 'Route Arrow'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        handleStartLightMode('torch');
                      }}
                      disabled={torchBusy}
                      className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        lightFunction === 'torch' && torchMode !== 'off'
                          ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                          : 'bg-stone-900/90 hover:bg-stone-800 border-white/10 text-stone-200'
                      }`}
                    >
                      <Flashlight className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="truncate">
                        {lightFunction === 'torch' && torchMode !== 'off'
                          ? language === 'bm'
                            ? 'Lampu ON (Matikan)'
                            : 'Torch ON'
                          : language === 'bm'
                          ? 'Lampu Suluh'
                          : 'Torch ON/OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        handleStartLightMode('sos_strobe');
                      }}
                      disabled={torchBusy}
                      className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        lightFunction === 'sos_strobe' && torchMode !== 'off'
                          ? 'bg-rose-600 text-white border-rose-400 font-bold animate-pulse'
                          : 'bg-stone-900/90 hover:bg-stone-800 border-rose-500/35 text-rose-200'
                      }`}
                    >
                      <Siren className="w-4 h-4 text-rose-400 shrink-0" />
                      <span className="truncate">
                        {lightFunction === 'sos_strobe' && torchMode !== 'off'
                          ? 'SOS Strobe ON'
                          : 'SOS Strobe (··· ——— ···)'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setIsIceCardExpandedMobile(true);
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-teal-300 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Kenalan Kecemasan' : 'Emergency Contact'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setIsSafetyBriefOpen(true);
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Activity className="w-4 h-4 text-sky-300 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Ringkasan Keselamatan' : 'Safety Brief'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        handlePreDownloadOfflineCache();
                      }}
                      disabled={isPreDownloading}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-white/10 text-stone-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {isPreDownloading
                          ? `${downloadProgress}%`
                          : cacheVerified
                          ? (language === 'bm' ? 'Peta Disimpan' : 'Map Cached')
                          : (language === 'bm' ? 'Simpan Peta' : 'Cache Map')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleStartBacktrack}
                      className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                        isBacktrackActive
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200 font-bold'
                          : 'bg-stone-900/90 hover:bg-stone-800 border-white/10 text-stone-200'
                      }`}
                    >
                      <Navigation className="w-4 h-4 text-cyan-300 shrink-0" />
                      <span className="truncate">
                        {isBacktrackActive
                          ? language === 'bm'
                            ? 'Henti Jejak Balik'
                            : 'Exit Retrace'
                          : language === 'bm'
                          ? 'Jejak Langkah Balik'
                          : 'Retrace My Steps'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        handleEnableManualSurvivalMode();
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <BatteryWarning className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="truncate">
                        {language === 'bm' ? 'Mod Penyelamat' : 'Survival Mode'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        handleResetToSafetyPassport();
                      }}
                      className="min-h-[40px] px-2.5 py-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span className="truncate">{language === 'bm' ? 'Sunting Pasport' : 'Edit Passport'}</span>
                    </button>

                    <div className="col-span-2 sm:col-span-4 pt-1 border-t border-white/10">
                      <label className="block text-[10px] font-mono uppercase text-stone-400 mb-1">
                        {isStrictAdmin ? 'Active Route / [Admin Demo] Preview' : 'Active Route'}
                      </label>
                      <select
                        value={selectedTrail.id}
                        onChange={(e) => {
                          const t = availableTrails.find((x) => x.id === e.target.value);
                          if (t) {
                            setSelectedTrail(
                              resolveTrailWithCurrentLocation(
                                t,
                                currentGps.hasRealFix ? [currentGps.lat, currentGps.lng] : null
                              )
                            );
                            setSelectedTrailId(t.id);
                            offRouteConsecutiveCountRef.current = 0;
                            offRouteChimedRef.current = false;
                            setOffRouteEval(null);
                            setIsOffRouteAlertActive(false);
                          }
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl bg-stone-900 border border-emerald-500/35 text-xs font-semibold text-white focus:outline-none focus:border-emerald-400 cursor-pointer"
                      >
                        {availableTrails.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.distanceKm}km)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Centered Telemetry Strip: Turn-Around Sunset Pill, Pocket Haptic Nav, Manual Survival Mode, Resting Badge & Warnings */}
              <div className="space-y-2">
                {sensorPermissionAlert && (
                  <div className="px-3 py-2 rounded-xl bg-amber-950/80 border border-amber-400/55 text-amber-100 text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="leading-snug">{sensorPermissionAlert}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await fallMonitor.requestMotionPermission();
                          if (ok) setSensorPermissionAlert(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-extrabold text-[10px] cursor-pointer"
                      >
                        {language === 'bm' ? 'Benarkan Sensor' : 'Enable Sensor'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSensorPermissionAlert(null)}
                        className="p-1 rounded hover:bg-white/10 text-amber-200 cursor-pointer"
                        aria-label="Dismiss sensor alert"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                  <TurnAroundPill
                    language={language}
                    status={turnAroundStatus}
                    onClick={() => setIsSunWeatherModalOpen(true)}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      getOrResumeAudioContext();
                      setPocketHapticNavEnabled((v) => !v);
                    }}
                    className={`min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                      pocketHapticNavEnabled
                        ? 'bg-emerald-950/85 border-emerald-400/50 text-emerald-200 hover:bg-emerald-900/80'
                        : 'bg-stone-900/80 border-white/15 text-stone-400 hover:text-stone-200'
                    }`}
                    title="Eyes-Free Pocket Haptic Turn-by-Turn & Off-Trail Vibration Alerts"
                  >
                    <Smartphone className="w-3 h-3 shrink-0" />
                    <span>
                      {language === 'bm'
                        ? `Nav Haptik Poket: ${pocketHapticNavEnabled ? 'ON' : 'OFF'}`
                        : `Pocket Haptic Nav: ${pocketHapticNavEnabled ? 'ON' : 'OFF'}`}
                    </span>
                    {hapticsStatus !== 'active' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 text-[9px] font-mono">
                        {hapticsStatus === 'unsupported' ? 'NO VIB' : 'BLOCKED'}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleEnableManualSurvivalMode}
                    className={`min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                      isSurvivalMode
                        ? 'bg-amber-500 text-stone-950 border-amber-300 font-black'
                        : 'bg-stone-900/80 hover:bg-stone-800 border-amber-500/40 text-amber-200'
                    }`}
                    title="Enable OLED #000000 Black Box Survival Mode (90s GPS sync)"
                  >
                    <BatteryWarning className="w-3 h-3 shrink-0" />
                    <span>{language === 'bm' ? 'Mod Penyelamat' : 'Survival Mode'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsRestStopSheetOpen(true)}
                    disabled={!activeSession || activeSession.status === 'completed'}
                    className={`min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all disabled:opacity-40 ${
                      activeSession?.status === 'resting'
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-black'
                        : 'bg-stone-900/80 hover:bg-stone-800 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    <Coffee className="w-3 h-3 shrink-0" />
                    <span>{language === 'bm' ? 'Rehat' : 'Take a Break'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsSafetySuitePanelOpen((v) => !v)}
                    className={`min-h-[30px] px-2.5 py-1 rounded-full border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all ${
                      isSafetySuitePanelOpen
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-black'
                        : 'bg-stone-900/80 hover:bg-stone-800 border-emerald-500/40 text-emerald-200'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span>{language === 'bm' ? 'Keselamatan' : 'Safety Suite'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setInactivityThresholdMins((m) => (m === 15 ? 30 : 15))}
                    className="min-h-[30px] px-2.5 py-1 rounded-full bg-stone-900/80 hover:bg-stone-800 border border-white/15 text-[11px] font-mono font-bold text-sky-200 flex items-center gap-1 cursor-pointer"
                    title="Tap to switch Smart Inactivity alert threshold between 15 min and 30 min"
                  >
                    <Clock className="w-3 h-3 text-sky-300 shrink-0" />
                    <span>Still Check: {inactivityThresholdMins}m</span>
                  </button>

                  {isMicroMotionRestingState && (
                    <span className="min-h-[30px] px-2.5 py-1 rounded-full bg-teal-950/90 border border-teal-400/50 text-teal-200 text-[11px] font-bold inline-flex items-center gap-1.5">
                      <Activity className="w-3 h-3 text-teal-300 shrink-0" />
                      <span>
                        {language === 'bm'
                          ? 'Berehat (Gerakan Mikro Aktif)'
                          : 'Resting (Micro-Motion Active)'}
                      </span>
                    </span>
                  )}
                </div>

                {activeWaypointCueBanner && (
                  <div className="p-2.5 rounded-2xl bg-sky-950/90 border border-sky-400/70 text-sky-100 shadow-lg flex items-center justify-between gap-2 animate-in fade-in duration-150">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="p-1.5 rounded-xl bg-sky-500/20 text-sky-300 shrink-0">
                        {activeWaypointCueBanner.type === 'left' ? (
                          <CornerUpLeft className="w-4 h-4" />
                        ) : activeWaypointCueBanner.type === 'right' ? (
                          <CornerUpRight className="w-4 h-4" />
                        ) : (
                          <Flag className="w-4 h-4 text-emerald-300" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white truncate">
                          {activeWaypointCueBanner.type === 'left'
                            ? language === 'bm'
                              ? `Belok Kiri (${Math.abs(activeWaypointCueBanner.turnAngleDeg)}°)`
                              : `Turn Left (${Math.abs(activeWaypointCueBanner.turnAngleDeg)}°)`
                            : activeWaypointCueBanner.type === 'right'
                            ? language === 'bm'
                              ? `Belok Kanan (${Math.abs(activeWaypointCueBanner.turnAngleDeg)}°)`
                              : `Turn Right (${Math.abs(activeWaypointCueBanner.turnAngleDeg)}°)`
                            : language === 'bm'
                            ? 'Puncak / Titik Semakan Dicapai!'
                            : 'Summit / Checkpoint Reached!'}
                        </div>
                        <div className="text-[10px] font-mono text-sky-200">
                          {activeWaypointCueBanner.distanceMeters}m away • Pocket Haptic Nav
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveWaypointCueBanner(null)}
                      className="p-1 rounded-lg hover:bg-white/10 text-sky-200 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <TurnAroundWarningBanner
                  language={language}
                  status={turnAroundStatus}
                  isRecording={isRecording}
                />

                {activeSession?.status === 'resting' && activeSession.restUntil && (
                  <ActiveRestBanner
                    restUntilIso={activeSession.restUntil}
                    restReason={activeSession.restReason || undefined}
                    isExpired={isRestExpired}
                    lang={language === 'bm' ? 'ms' : 'en'}
                    onExtend15Min={() => handleExtendRest15Min()}
                    onResumeHike={() => handleResumeFromRest(false)}
                  />
                )}

                {restToastMsg && (
                  <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/90 px-3 py-2 text-xs font-bold text-emerald-100 shadow-lg">
                    {restToastMsg}
                  </div>
                )}

                {isSafetySuitePanelOpen && (
                  <SafetySuiteSettingsPanel
                    settings={safetySuiteSettings}
                    onChange={setSafetySuiteSettings}
                    onTestSensor={() => void fallMonitor.testFallSensor()}
                    onRequestPermission={() => void fallMonitor.requestMotionPermission()}
                    motionPermissionState={fallMonitor.motionPermissionState}
                    wakeLockActive={fallMonitor.wakeLockActive}
                    isBackgrounded={fallMonitor.isBackgrounded}
                    postImpactChecking={fallMonitor.postImpactChecking}
                    postImpactSecondsLeft={fallMonitor.postImpactSecondsLeft}
                    batterySupported={batterySurvival.batterySupported}
                    batteryLevel={batterySurvival.batteryLevel}
                    survivalMode={batterySurvival.survivalMode}
                    onToggleManualSurvival={batterySurvival.toggleManualSurvivalMode}
                    queuedBreadcrumbCount={queuedBreadcrumbCount}
                    lang={language === 'bm' ? 'ms' : 'en'}
                  />
                )}

                {shouldShowLowBatteryPrompt && (
                  <div
                    role="alert"
                    className="p-3 rounded-2xl bg-amber-950/90 border border-amber-400/70 text-amber-100 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <BatteryWarning className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">
                          {language === 'bm'
                            ? `Bateri Rendah (${telemetry.batteryPercent}%) — Tukar ke Mod Penyelamat Kotak Hitam?`
                            : `Battery Low (${telemetry.batteryPercent}%) — Switch to Black Box Survival Mode?`}
                        </div>
                        <p className="text-[11px] text-amber-200/90 leading-snug">
                          {language === 'bm'
                            ? 'Menjeda paparan peta & menukar GPS ke selang 90 saat dengan skrin OLED hitam tulen.'
                            : 'Pauses map tiles & switches GPS to 90s polling on a pure OLED #000000 screen.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsSurvivalMode(true)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-xs cursor-pointer"
                      >
                        {language === 'bm' ? 'Aktifkan Mod Penyelamat' : 'Switch to Survival Mode'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatteryPromptDismissed(true)}
                        aria-label="Dismiss battery prompt"
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-black/30 hover:bg-black/50 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {isOffRouteAlertActive && offRouteEval && (
                  <div
                    role="alert"
                    className="p-3 rounded-2xl bg-gradient-to-r from-rose-950/95 via-amber-950/95 to-rose-950/95 border-2 border-rose-500/90 text-white shadow-2xl space-y-2 animate-in fade-in duration-150"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl bg-rose-600/80 border border-amber-300/70 flex items-center justify-center shrink-0 shadow-lg"
                          title={`Head ${offRouteEval.cardinalDirection} (${offRouteEval.bearingToRouteDeg}°) to nearest trail coordinate`}
                        >
                          <ArrowUp
                            className="w-5 h-5 text-amber-200 transition-transform duration-150"
                            style={{
                              transform: `rotate(${
                                (offRouteEval.bearingToRouteDeg - compassHeading + 360) % 360
                              }deg)`,
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-mono font-black text-amber-200 tabular-nums">
                            {language === 'bm'
                              ? `AMARAN LUAR LALUAN — ${offRouteEval.distanceMeters}m dari denai`
                              : `OFF-TRAIL WARNING — ${offRouteEval.distanceMeters}m from path`}
                          </div>
                          <p className="text-[11px] text-rose-100/95 leading-snug">
                            {language === 'bm'
                              ? `Ikuti anak panah ke ${offRouteEval.cardinalDirection} (${offRouteEval.bearingToRouteDeg}°) untuk kembali ke laluan.`
                              : `Follow arrow ${offRouteEval.cardinalDirection} (${offRouteEval.bearingToRouteDeg}°) back to nearest trail coordinate. Auto-clears within 25m.`}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsOffRouteMuted(true)}
                        disabled={isOffRouteMuted}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-stone-900/90 hover:bg-stone-800 disabled:opacity-60 border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>
                          {isOffRouteMuted
                            ? language === 'bm'
                              ? 'Bunyi Disenyapkan'
                              : 'Muted / Acknowledged'
                            : language === 'bm'
                            ? 'Senyapkan / Sahkan'
                            : 'Mute / Acknowledge'}
                        </span>
                      </button>
                      {!isBacktrackActive && (
                        <button
                          type="button"
                          onClick={handleStartBacktrack}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-stone-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <Navigation className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {language === 'bm' ? 'Jejak Langkah Balik' : 'Retrace My Steps'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {backtrackNotice && (
                  <div className="p-2.5 rounded-2xl bg-stone-900/90 border border-cyan-500/40 text-xs text-cyan-200 flex items-center justify-between gap-2">
                    <span>{backtrackNotice}</span>
                    <button
                      type="button"
                      onClick={() => setBacktrackNotice(null)}
                      className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {isBacktrackActive && backtrackEval && (
                  <div className="p-3 rounded-2xl bg-stone-900/85 backdrop-blur-xl border border-cyan-400/50 shadow-xl flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-cyan-500/20 border border-cyan-400/60 flex items-center justify-center shrink-0">
                        <ArrowUp
                          className="w-6 h-6 text-amber-300 transition-transform duration-150"
                          style={{ transform: `rotate(${backtrackEval.relativeBearingDeg}deg)` }}
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono font-black uppercase text-cyan-300">
                            {language === 'bm' ? 'JEJAK LANGKAH BALIK' : 'RETRACE MY STEPS'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-200 tabular-nums">
                            {backtrackEval.remainingWaypointsCount}{' '}
                            {language === 'bm' ? 'titik' : 'pts'}
                          </span>
                        </div>
                        {backtrackEval.arrivedAtTrailhead ? (
                          <div className="text-xs font-bold text-emerald-300">
                            {language === 'bm'
                              ? 'Tiba di titik mula jejak!'
                              : 'Arrived near trailhead start!'}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono text-white tabular-nums">
                            <span>
                              {language === 'bm' ? 'Seterusnya:' : 'Next:'}{' '}
                              <strong className="text-amber-300">
                                {backtrackEval.distanceToNextMeters}m
                              </strong>
                            </span>
                            <span className="text-stone-400">·</span>
                            <span>
                              {language === 'bm' ? 'Pulang:' : 'Return:'}{' '}
                              <strong className="text-cyan-300">
                                {backtrackEval.totalReturnDistanceMeters >= 1000
                                  ? `${(backtrackEval.totalReturnDistanceMeters / 1000).toFixed(2)} km`
                                  : `${backtrackEval.totalReturnDistanceMeters}m`}
                              </strong>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {compassNeedsPermission && (
                        <button
                          type="button"
                          onClick={handleRequestCompassPermission}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-amber-500 text-stone-950 font-bold text-[11px] cursor-pointer"
                        >
                          {language === 'bm' ? 'Kalibrasi' : 'Calibrate'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsBacktrackActive(false);
                          setBacktrackQueue([]);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-white/15 text-stone-200 font-bold text-xs cursor-pointer"
                      >
                        {language === 'bm' ? 'Keluar Jejak Balik' : 'Exit Backtrack'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Hardware LED Torch / Morse SOS Strobe Active Floating Pill */}
              {torchMode === 'hardware' && (
                <div
                  className={`px-3 py-2 rounded-xl backdrop-blur-md border flex flex-wrap items-center justify-between gap-2 text-xs ${
                    lightFunction === 'sos_strobe'
                      ? 'bg-rose-600/25 border-rose-400/70 text-rose-100'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    {lightFunction === 'sos_strobe' ? (
                      <Siren className="w-4 h-4 text-rose-300 animate-pulse shrink-0" />
                    ) : (
                      <Flashlight className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
                    )}
                    <span>
                      {lightFunction === 'sos_strobe'
                        ? 'Morse SOS Strobe Active (··· ——— ···)'
                        : language === 'bm'
                        ? 'Lampu Suluh LED Aktif'
                        : 'Hardware LED Torch Active'}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleStartLightMode(
                          lightFunction === 'sos_strobe' ? 'torch' : 'sos_strobe'
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-white/20 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {lightFunction === 'sos_strobe' ? 'Steady Torch' : 'SOS Strobe'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTurnOffTorch}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] cursor-pointer"
                    >
                      {language === 'bm' ? 'Matikan' : 'Turn Off'}
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Focus: Interactive Topographic Trail Map Canvas */}
              <div
                className={
                  isFullScreenMap
                    ? 'fixed inset-0 z-[180] bg-[#e9efe4] flex flex-col w-full h-[100dvh] overflow-hidden'
                    : 'relative rounded-3xl overflow-hidden border border-emerald-500/30 bg-[#e9efe4] shadow-2xl flex flex-col h-[58vh] sm:h-[65vh]'
                }
              >
                <div className="flex-1 min-h-0 w-full relative flex flex-col">
                  <div ref={mapContainerRef} className="absolute inset-0 w-full h-full z-10" />

                  {/* Sleek Floating Top Coordinate Bar */}
                  <div className="absolute top-3 inset-x-3 z-30 flex items-center gap-2 pointer-events-none">
                    {isFullScreenMap && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setIsFullScreenMap(false);
                        }}
                        className="pointer-events-auto w-10 h-10 rounded-full bg-white/88 hover:bg-white text-stone-800 border border-white/70 flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.14)] cursor-pointer backdrop-blur-xl active:scale-95 transition-transform shrink-0"
                        title="Exit Full View"
                        aria-label="Back"
                      >
                        <ArrowLeft className="w-4 h-4 text-stone-800 shrink-0" />
                      </button>
                    )}

                    <div className="pointer-events-auto flex-1 max-w-md mx-auto h-10 px-3 rounded-full bg-white/88 backdrop-blur-xl border border-white/70 shadow-[0_6px_22px_rgba(0,0,0,0.14)] flex items-center justify-between gap-2 text-stone-900">
                      <Crosshair className="w-4 h-4 text-stone-700 shrink-0" />
                      <span className="no-mobile-clamp text-[11px] sm:text-xs font-mono font-semibold tracking-tight text-stone-900 truncate text-center tabular-nums">
                        {formatDmsCoordinate(currentGps.lat, currentGps.lng)}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyTrailCoordinates}
                        className="p-1.5 rounded-full hover:bg-stone-100 text-stone-700 cursor-pointer shrink-0 active:scale-90 transition-transform"
                        title="Copy GPS Coordinates"
                        aria-label="Copy GPS Coordinates"
                      >
                        {copiedCoords ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-stone-700" />
                        )}
                      </button>
                    </div>

                    {isFullScreenMap && (
                      <button
                        type="button"
                        onClick={() => setIsToolsMenuOpen((prev) => !prev)}
                        className={`pointer-events-auto w-10 h-10 rounded-full border flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.14)] cursor-pointer backdrop-blur-xl active:scale-95 transition-all shrink-0 ${
                          isToolsMenuOpen
                            ? 'bg-stone-900 text-white border-stone-800'
                            : 'bg-white/88 hover:bg-white text-stone-800 border-white/70'
                        }`}
                        title="Map Tools & Telemetry"
                        aria-label="Map Tools"
                      >
                        <SlidersHorizontal className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Full-View Collapsible Top-Right Tools Dropdown (Non-Blocking) */}
                  {isFullScreenMap && isToolsMenuOpen && (
                    <div className="absolute top-16 right-3 z-40 w-60 p-2 rounded-2xl bg-stone-950/90 backdrop-blur-2xl border border-white/15 shadow-2xl space-y-1 animate-in fade-in slide-in-from-top-1 duration-150">
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleStartLightMode('torch');
                        }}
                        disabled={torchBusy}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                          lightFunction === 'torch' && torchMode !== 'off'
                            ? 'bg-amber-500 text-stone-950 font-bold'
                            : 'hover:bg-white/10 text-stone-100'
                        }`}
                      >
                        <Flashlight className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>
                          {lightFunction === 'torch' && torchMode !== 'off'
                            ? language === 'bm'
                              ? 'Lampu Suluh: ON'
                              : 'Torch: ON'
                            : language === 'bm'
                            ? 'Lampu Suluh'
                            : 'Torch'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          if (compassNeedsPermission) {
                            handleRequestCompassPermission();
                          }
                          setCompassOverlayLocked((prev) => !prev);
                          setIsCompassModalOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-stone-100 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          {language === 'bm'
                            ? `Kompas (${String(compassHeading).padStart(3, '0')}°)`
                            : `Compass (${String(compassHeading).padStart(3, '0')}°)`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          if (compassNeedsPermission) {
                            handleRequestCompassPermission();
                          }
                          setShowRouteArrowGuide((prev) => !prev);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                          showRouteArrowGuide
                            ? 'bg-amber-500 text-stone-950 font-bold'
                            : 'hover:bg-white/10 text-stone-100'
                        }`}
                      >
                        <Navigation2 className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>
                          {showRouteArrowGuide
                            ? language === 'bm'
                              ? 'Anak Panah Arah: ON'
                              : 'Route Arrow: ON'
                            : language === 'bm'
                            ? 'Anak Panah Arah'
                            : 'Route Arrow'}
                        </span>
                      </button>
                      <div className="my-1 border-t border-white/10" />
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setIsSunWeatherModalOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-stone-100 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <Sunrise className="w-4 h-4 text-amber-300 shrink-0" />
                        <span>{language === 'bm' ? 'Cuaca & Matahari' : 'Weather & Sun Times'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setIsSafetyBriefOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-stone-100 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <Activity className="w-4 h-4 text-sky-300 shrink-0" />
                        <span>{language === 'bm' ? 'Keselamatan & Telemetri' : 'Safety & Telemetry'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handlePreDownloadOfflineCache();
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-stone-100 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          {cacheVerified
                            ? language === 'bm'
                              ? 'Peta Luar Talian Disimpan'
                              : 'Offline Map Cached'
                            : language === 'bm'
                            ? 'Simpan Peta Luar Talian'
                            : 'Cache Offline Map'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartBacktrack}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                          isBacktrackActive
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                            : 'hover:bg-white/10 text-stone-100'
                        }`}
                      >
                        <Navigation className="w-4 h-4 text-cyan-300 shrink-0" />
                        <span>
                          {isBacktrackActive
                            ? language === 'bm'
                              ? 'Henti Jejak Balik'
                              : 'Exit Retrace'
                            : language === 'bm'
                            ? 'Jejak Langkah Balik'
                            : 'Retrace My Steps'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleStartLightMode('sos_strobe');
                        }}
                        disabled={torchBusy}
                        className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                          lightFunction === 'sos_strobe' && torchMode !== 'off'
                            ? 'bg-rose-600 text-white font-bold animate-pulse'
                            : 'hover:bg-white/10 text-rose-200'
                        }`}
                      >
                        <Siren className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>SOS Strobe (··· ——— ···)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleEnableManualSurvivalMode();
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-amber-200 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <BatteryWarning className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{language === 'bm' ? 'Mod Penyelamat OLED' : 'Survival Mode'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          setArScanResult(null);
                          setArCameraError(null);
                          setIsArScannerOpen(true);
                          if (navigator.mediaDevices?.getUserMedia) {
                            navigator.mediaDevices
                              .getUserMedia({ video: { facingMode: 'environment' } })
                              .then((stream) => {
                                arStreamRef.current = stream;
                                if (arVideoRef.current) {
                                  arVideoRef.current.srcObject = stream;
                                  arVideoRef.current.play().catch(() => {});
                                }
                              })
                              .catch(() => {
                                setArCameraError('Camera unavailable — GPS Landmark Mode ready.');
                              });
                          } else {
                            setArCameraError('Camera unavailable — GPS Landmark Mode ready.');
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-emerald-300 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{language === 'bm' ? 'Imbas Penanda AR Denai' : 'Scan AR Trail Marker'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsToolsMenuOpen(false);
                          handleResetToSafetyPassport();
                        }}
                        className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-amber-300 text-xs font-semibold flex items-center gap-2.5 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 shrink-0" />
                        <span>{language === 'bm' ? 'Sunting Pasport Keselamatan' : 'Edit Safety Passport'}</span>
                      </button>

                      <div className="pt-1.5 mt-1 border-t border-white/10 px-1">
                        <label className="block text-[9px] font-mono uppercase text-stone-400 mb-1">
                          {isStrictAdmin ? 'Route / [Admin Demo]' : 'Route'}
                        </label>
                        <select
                          value={selectedTrail.id}
                          onChange={(e) => {
                            const t = availableTrails.find((x) => x.id === e.target.value);
                            if (t) {
                              setSelectedTrail(
                                resolveTrailWithCurrentLocation(
                                  t,
                                  currentGps.hasRealFix ? [currentGps.lat, currentGps.lng] : null
                                )
                              );
                              setSelectedTrailId(t.id);
                              offRouteConsecutiveCountRef.current = 0;
                              offRouteChimedRef.current = false;
                              setOffRouteEval(null);
                              setIsOffRouteAlertActive(false);
                            }
                          }}
                          className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-stone-900 border border-emerald-500/35 text-[11px] font-semibold text-white focus:outline-none cursor-pointer"
                        >
                          {availableTrails.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.distanceKm}km)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Minimal Top-Right Circular GPS & Compass Controls */}
                  <div className="absolute top-16 right-3 z-30 flex flex-col items-center gap-2 pointer-events-auto">
                    <button
                      type="button"
                      onClick={handleRecenterTrailGps}
                      className={`w-10 h-10 rounded-full border shadow-[0_6px_18px_rgba(0,0,0,0.14)] backdrop-blur-xl flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
                        followMeEnabled
                          ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-300 text-white'
                          : 'bg-white/88 hover:bg-white border-white/70 text-[#0B663A]'
                      }`}
                      title={
                        followMeEnabled
                          ? 'Follow Me: ON (tap to pan freely)'
                          : 'Follow Me: OFF (tap to auto-center)'
                      }
                      aria-label={
                        followMeEnabled ? 'Disable Follow Me auto-center' : 'Enable Follow Me auto-center'
                      }
                      aria-pressed={followMeEnabled}
                    >
                      <Navigation
                        className={`w-4 h-4 ${
                          followMeEnabled ? 'text-white fill-white' : 'text-[#0B663A] fill-[#0B663A]'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (compassNeedsPermission) {
                          handleRequestCompassPermission();
                        }
                        if (isFullScreenMap) {
                          setCompassOverlayLocked((prev) => !prev);
                        } else {
                          setIsCompassModalOpen(true);
                        }
                      }}
                      className={`w-10 h-10 rounded-full border shadow-[0_6px_18px_rgba(0,0,0,0.14)] backdrop-blur-xl flex items-center justify-center cursor-pointer active:scale-95 transition-all ${
                        compassOverlayLocked
                          ? 'bg-white/88 hover:bg-white border-white/70 text-stone-900'
                          : 'bg-stone-900/85 border-stone-700 text-white'
                      }`}
                      title={
                        isFullScreenMap
                          ? compassOverlayLocked
                            ? 'Hide Compass Ring'
                            : 'Show Compass Ring'
                          : 'Open Compass'
                      }
                      aria-label="Toggle Compass"
                    >
                      <Compass className={`w-4 h-4 ${compassOverlayLocked ? 'text-rose-600' : 'text-emerald-400'}`} />
                    </button>
                  </div>

                  {/* Centered Interactive Circular Compass Overlay in Full View */}
                  {isFullScreenMap && compassOverlayLocked && (
                    <div className="pointer-events-none absolute left-1/2 top-[47%] -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center">
                      <div className="relative w-[224px] h-[224px] sm:w-[268px] sm:h-[268px] flex items-center justify-center">
                        <div className="absolute top-[7px] left-1/2 -translate-x-1/2 z-20">
                          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-b-[10px] border-l-transparent border-r-transparent border-b-stone-900 drop-shadow-sm" />
                        </div>

                        <svg
                          viewBox="0 0 240 240"
                          className="w-full h-full transition-transform duration-150 ease-out drop-shadow-[0_10px_28px_rgba(0,0,0,0.18)]"
                          style={{ transform: `rotate(${-compassCumulativeDeg}deg)` }}
                        >
                          <defs>
                            <mask id="compassRingMask">
                              <rect width="240" height="240" fill="white" />
                              <circle cx="120" cy="120" r="70" fill="black" />
                            </mask>
                          </defs>

                          <circle
                            cx="120"
                            cy="120"
                            r="112"
                            fill="rgba(255,255,255,0.78)"
                            stroke="rgba(255,255,255,0.92)"
                            strokeWidth="2"
                            mask="url(#compassRingMask)"
                          />
                          <circle
                            cx="120"
                            cy="120"
                            r="70"
                            fill="none"
                            stroke="rgba(255,255,255,0.85)"
                            strokeWidth="1.5"
                          />

                          {Array.from({ length: 36 }, (_, idx) => {
                            const deg = idx * 10;
                            const isMajor = deg % 30 === 0;
                            return (
                              <line
                                key={deg}
                                x1="120"
                                y1={isMajor ? 22 : 25}
                                x2="120"
                                y2="29"
                                stroke={deg === 0 ? '#dc2626' : isMajor ? '#1c1917' : '#78716c'}
                                strokeWidth={isMajor ? 1.8 : 1}
                                transform={`rotate(${deg} 120 120)`}
                              />
                            );
                          })}

                          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
                            <text
                              key={`num-${deg}`}
                              x="120"
                              y="39"
                              textAnchor="middle"
                              fill="#292524"
                              fontSize="8.5"
                              fontWeight="600"
                              fontFamily="ui-monospace, monospace"
                              transform={`rotate(${deg} 120 120)`}
                            >
                              {deg}
                            </text>
                          ))}

                          <text x="120" y="18" textAnchor="middle" fill="#dc2626" fontSize="13" fontWeight="900" fontFamily="sans-serif">N</text>
                          <text x="120" y="18" textAnchor="middle" fill="#57534e" fontSize="9" fontWeight="700" fontFamily="sans-serif" transform="rotate(45 120 120)">NE</text>
                          <text x="120" y="18" textAnchor="middle" fill="#1c1917" fontSize="12" fontWeight="900" fontFamily="sans-serif" transform="rotate(90 120 120)">E</text>
                          <text x="120" y="18" textAnchor="middle" fill="#57534e" fontSize="9" fontWeight="700" fontFamily="sans-serif" transform="rotate(135 120 120)">SE</text>
                          <text x="120" y="18" textAnchor="middle" fill="#1c1917" fontSize="12" fontWeight="900" fontFamily="sans-serif" transform="rotate(180 120 120)">S</text>
                          <text x="120" y="18" textAnchor="middle" fill="#57534e" fontSize="9" fontWeight="700" fontFamily="sans-serif" transform="rotate(225 120 120)">SW</text>
                          <text x="120" y="18" textAnchor="middle" fill="#1c1917" fontSize="12" fontWeight="900" fontFamily="sans-serif" transform="rotate(270 120 120)">W</text>
                          <text x="120" y="18" textAnchor="middle" fill="#57534e" fontSize="9" fontWeight="700" fontFamily="sans-serif" transform="rotate(315 120 120)">NW</text>
                        </svg>

                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                          <div className="w-7 h-7 rounded-full bg-white/95 shadow-lg border border-sky-400/50 flex items-center justify-center">
                            <div className="w-4 h-4 rounded-full bg-sky-500 border-2 border-white shadow-inner" />
                          </div>
                        </div>
                      </div>

                      <div className="mt-1 px-2.5 py-0.5 rounded-full bg-white/88 backdrop-blur-md border border-white/70 shadow text-[10px] font-mono font-bold text-stone-800 pointer-events-auto tabular-nums">
                        {String(compassHeading).padStart(3, '0')}° {getCardinalDirection(compassHeading)}
                        {compassNeedsPermission && (
                          <button
                            type="button"
                            onClick={handleRequestCompassPermission}
                            className="ml-2 text-emerald-700 underline cursor-pointer"
                          >
                            Calibrate
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Full-Screen Floating Contact Share Prompt */}
                  {isFullScreenMap && initialAlertResult && !isToolsMenuOpen && !isOffRouteAlertActive && !isBacktrackActive && (
                    <div className="absolute top-16 left-3 z-20 max-w-[66%]">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setIsIceCardExpandedMobile(true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setIsIceCardExpandedMobile(true);
                        }}
                        className="px-2.5 py-1.5 rounded-full bg-stone-950/85 border border-emerald-400/70 text-white shadow-xl backdrop-blur-xl flex items-center gap-1.5 cursor-pointer active:scale-95"
                      >
                        <Send className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="no-mobile-clamp text-[10px] font-bold text-emerald-200 truncate">
                          {language === 'bm' ? 'Kenalan:' : 'Contact:'}{' '}
                          {activeSession?.emergencyContactName || emergencyContactName || 'Alert'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInitialAlertResult(null);
                          }}
                          className="p-0.5 hover:bg-white/10 rounded-full cursor-pointer shrink-0 text-stone-300"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full-Screen Floating Off-Route / Backtrack HUD */}
                  {isFullScreenMap && (isOffRouteAlertActive || (isBacktrackActive && backtrackEval)) && !isToolsMenuOpen && (
                    <div className="absolute top-16 left-3 right-16 z-30 space-y-1.5 pointer-events-auto">
                      {isOffRouteAlertActive && offRouteEval && (
                        <div className="px-3 py-2 rounded-2xl bg-rose-950/92 border-2 border-rose-400/90 text-white shadow-xl backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                          <div className="flex items-center gap-2 min-w-0">
                            <ArrowUp
                              className="w-4 h-4 text-amber-200 shrink-0 transition-transform duration-150"
                              style={{
                                transform: `rotate(${
                                  (offRouteEval.bearingToRouteDeg - compassHeading + 360) % 360
                                }deg)`,
                              }}
                            />
                            <span className="font-black text-amber-200 tabular-nums">
                              {language === 'bm'
                                ? `AMARAN LUAR LALUAN — ${offRouteEval.distanceMeters}m (${offRouteEval.cardinalDirection})`
                                : `OFF-TRAIL WARNING — ${offRouteEval.distanceMeters}m from path (${offRouteEval.cardinalDirection})`}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setIsOffRouteMuted(true)}
                              className="px-2 py-1 rounded-lg bg-stone-900 border border-white/20 text-[10px] font-bold cursor-pointer"
                            >
                              {isOffRouteMuted ? 'Muted' : 'Mute'}
                            </button>
                            {!isBacktrackActive && (
                              <button
                                type="button"
                                onClick={handleStartBacktrack}
                                className="px-2 py-1 rounded-lg bg-cyan-500 text-stone-950 text-[10px] font-black cursor-pointer"
                              >
                                {language === 'bm' ? 'Jejak Balik' : 'Retrace'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {isBacktrackActive && backtrackEval && (
                        <div className="px-3 py-2 rounded-2xl bg-stone-950/90 border border-cyan-400/70 text-white shadow-xl backdrop-blur-xl flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <ArrowUp
                              className="w-5 h-5 text-amber-300 shrink-0 transition-transform duration-150"
                              style={{ transform: `rotate(${backtrackEval.relativeBearingDeg}deg)` }}
                            />
                            <div className="text-[11px] font-mono tabular-nums truncate">
                              <strong className="text-amber-300">{backtrackEval.distanceToNextMeters}m</strong>{' '}
                              <span className="text-stone-400">/</span>{' '}
                              <strong className="text-cyan-300">
                                {backtrackEval.totalReturnDistanceMeters >= 1000
                                  ? `${(backtrackEval.totalReturnDistanceMeters / 1000).toFixed(1)}km`
                                  : `${backtrackEval.totalReturnDistanceMeters}m`}
                              </strong>{' '}
                              <span className="text-stone-400">({backtrackEval.remainingWaypointsCount} pts)</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setIsBacktrackActive(false);
                              setBacktrackQueue([]);
                            }}
                            className="px-2 py-1 rounded-lg bg-stone-800 text-[10px] font-bold cursor-pointer shrink-0"
                          >
                            Exit
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Compact Live Beacon Health & Destination Arrow Guide Pill (Top-Left in Full View) */}
                  {isFullScreenMap && (
                    <div className="absolute top-16 left-3 z-20 flex flex-col gap-1.5 pointer-events-none">
                      <div className="pointer-events-auto px-2.5 py-1 rounded-full bg-stone-950/80 backdrop-blur-xl border border-white/15 shadow-lg flex items-center gap-1.5 text-[10px] font-mono text-stone-100 tabular-nums">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            trailLastFixAt && beaconNowMs - trailLastFixAt < 60000
                              ? 'bg-emerald-400'
                              : trailLastFixAt && beaconNowMs - trailLastFixAt < 180000
                              ? 'bg-amber-400'
                              : 'bg-rose-400 animate-pulse'
                          }`}
                        />
                        <span>
                          {trailLastFixAt
                            ? language === 'bm'
                              ? `GPS: ${Math.max(0, Math.round((beaconNowMs - trailLastFixAt) / 1000))}s lalu`
                              : `Last GPS fix: ${Math.max(0, Math.round((beaconNowMs - trailLastFixAt) / 1000))}s ago`
                            : language === 'bm'
                            ? 'Menunggu GPS...'
                            : 'Waiting for GPS...'}
                        </span>
                      </div>

                      {showRouteArrowGuide && destinationGuideInfo && (
                        <div className="pointer-events-auto px-2.5 py-1 rounded-full bg-amber-950/90 backdrop-blur-xl border border-amber-400/70 shadow-lg flex items-center gap-1.5 text-[10px] font-mono font-bold text-amber-200 tabular-nums">
                          <ArrowUp
                            className="w-3.5 h-3.5 text-amber-300 shrink-0 transition-transform duration-150"
                            style={{ transform: `rotate(${destinationGuideInfo.relativeDeg}deg)` }}
                          />
                          <span>
                            {destinationGuideInfo.cardinal} {destinationGuideInfo.bearingDeg}° ·{' '}
                            {destinationGuideInfo.distanceM >= 1000
                              ? `${(destinationGuideInfo.distanceM / 1000).toFixed(1)}km`
                              : `${destinationGuideInfo.distanceM}m`}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Compact Frosted Trail & Peak Elevation Pill (Bottom-Left) */}
                  <div
                    className={`absolute left-3 z-30 pointer-events-auto ${
                      isFullScreenMap ? 'bottom-[78px]' : 'bottom-3'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setIsSafetyBriefOpen(true)}
                      className="px-2.5 py-1 rounded-full bg-white/88 hover:bg-white backdrop-blur-xl border border-white/70 shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                      title="Trail Safety & Telemetry Info"
                      aria-label="Trail Safety Info"
                    >
                      <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span className="no-mobile-clamp text-[10px] font-mono font-bold text-stone-900 tabular-nums">
                        {selectedTrail.hasVerifiedGpx || selectedTrail.isAdminTest
                          ? (() => {
                              const endPt =
                                selectedTrail.peakCoordinates ||
                                selectedTrail.coordinates[selectedTrail.coordinates.length - 1];
                              if (!endPt) return `${selectedTrail.distanceKm} km · ${selectedTrail.maxElevationM}m`;
                              const refLat = currentGps.hasRealFix
                                ? currentGps.lat
                                : selectedTrail.coordinates[0][0];
                              const refLng = currentGps.hasRealFix
                                ? currentGps.lng
                                : selectedTrail.coordinates[0][1];
                              const km =
                                haversineDistanceMeters(refLat, refLng, endPt[0], endPt[1]) / 1000;
                              return language === 'bm'
                                ? `${km.toFixed(1)} KM ke tamat · ${selectedTrail.maxElevationM}m`
                                : `${km.toFixed(1)} km to finish · ${selectedTrail.maxElevationM}m`;
                            })()
                          : `${selectedTrail.trailheadName} → ${selectedTrail.peakName || 'End'} · ${selectedTrail.maxElevationM}m`}
                      </span>
                    </button>
                  </div>

                  {/* Single Clean Open Full Page / Minimize Control (Bottom-Right) */}
                  <div
                    className={`absolute right-3 z-30 pointer-events-auto ${
                      isFullScreenMap ? 'bottom-[78px]' : 'bottom-3'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsToolsMenuOpen(false);
                        setIsFullScreenMap((prev) => !prev);
                      }}
                      className={`h-10 rounded-full bg-stone-900/90 hover:bg-stone-900 text-white border border-white/20 shadow-[0_8px_22px_rgba(0,0,0,0.28)] backdrop-blur-xl flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
                        isFullScreenMap ? 'w-10' : 'px-3.5'
                      }`}
                      title={isFullScreenMap ? (language === 'bm' ? 'Keluar Skrin Penuh' : 'Exit Full View') : (language === 'bm' ? 'Buka Skrin Penuh' : 'Open Full Page')}
                      aria-label={isFullScreenMap ? 'Exit Full View' : 'Open Full Page'}
                    >
                      {isFullScreenMap ? (
                        <Minimize2 className="w-4 h-4 text-white" />
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                          <span className="no-mobile-clamp text-[11px] font-bold whitespace-nowrap">
                            {language === 'bm' ? 'Buka Skrin Penuh' : 'Open Full Page'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Full-View Docked 4-Button Bottom Action Bar */}
                  {isFullScreenMap && (
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 w-[94%] max-w-md z-30">
                      <div className="rounded-full bg-white/90 backdrop-blur-2xl border border-white/70 shadow-[0_12px_32px_rgba(0,0,0,0.22)] p-1.5 grid grid-cols-4 gap-1 no-mobile-clamp">
                        <button
                          type="button"
                          onClick={handleQuickPingNow}
                          disabled={isQuickPinging}
                          className="min-h-[46px] rounded-full px-1 py-1 bg-sky-50 hover:bg-sky-100 text-sky-800 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all active:scale-95"
                        >
                          <MapPin className="w-4 h-4 shrink-0" />
                          <span className="no-mobile-clamp text-[9px] font-bold leading-none whitespace-nowrap">
                            {isQuickPinging
                              ? language === 'bm'
                                ? 'Menyimpan'
                                : 'Pinging...'
                              : language === 'bm'
                              ? 'Quick Ping'
                              : 'Quick Ping'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsIceCardExpandedMobile(true)}
                          className="min-h-[46px] rounded-full px-1 py-1 hover:bg-stone-100 text-stone-800 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all active:scale-95"
                        >
                          <UserCheck className="w-4 h-4 shrink-0 text-emerald-700" />
                          <span className="no-mobile-clamp text-[9px] font-bold leading-none whitespace-nowrap">
                            {language === 'bm' ? 'Kenalan' : 'Contact'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleTriggerSmartSos()}
                          disabled={manualSosDispatching}
                          aria-pressed={sosActive}
                          className={`min-h-[46px] rounded-full px-1 py-1 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all active:scale-95 ${
                            sosActive || manualSosDispatching
                              ? 'bg-rose-600 text-white animate-pulse shadow-md'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                          }`}
                        >
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                          <span className="no-mobile-clamp text-[9px] font-extrabold leading-none whitespace-nowrap">
                            {manualSosDispatching
                              ? language === 'bm'
                                ? 'Menghantar'
                                : 'Sending'
                              : sosActive
                              ? language === 'bm'
                                ? 'SOS AKTIF'
                                : 'SOS ON'
                              : language === 'bm'
                              ? 'Amaran SOS'
                              : 'SOS Alert'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCheckOutSafely}
                          className="min-h-[46px] rounded-full px-1 py-1 bg-emerald-600 hover:bg-emerald-500 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all active:scale-95 shadow-md"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span className="no-mobile-clamp text-[9px] font-extrabold leading-none whitespace-nowrap">
                            {language === 'bm' ? 'Selamat Keluar' : 'Check-Out'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Offline-First Quick Ping & Auto-Sync Bar */}
              <div className="p-3 rounded-2xl bg-stone-900/85 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                    <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>
                      {language === 'bm'
                        ? 'Kongsi Lokasi Pantas (Quick Ping)'
                        : 'Quick Ping Location Checkpoint'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                        pendingSyncCount > 0 || !telemetry.isOnline
                          ? 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/35'
                      }`}
                    >
                      {pendingSyncCount > 0 || !telemetry.isOnline
                        ? language === 'bm'
                          ? `Disimpan Luar Talian (${pendingSyncCount})`
                          : `Saved Offline · Auto-syncs on signal`
                        : language === 'bm'
                        ? 'Segerak Awan Aktif'
                        : 'Cloud Synced'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 leading-snug">
                    {quickPingFeedback
                      ? quickPingFeedback.message
                      : language === 'bm'
                      ? 'Simpan lokasi GPS semasa di simpang atau puncak walaupun tanpa isyarat.'
                      : 'Pin your current GPS at junctions or summits — saves offline and auto-syncs on signal.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleQuickPingNow}
                  disabled={isQuickPinging}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer shrink-0 active:scale-95 transition-all"
                >
                  <Crosshair className="w-4 h-4 shrink-0" />
                  <span>
                    {isQuickPinging
                      ? language === 'bm'
                        ? 'Menyimpan...'
                        : 'Saving Ping...'
                      : language === 'bm'
                      ? 'Quick Ping Lokasi'
                      : 'Quick Ping Now'}
                  </span>
                </button>
              </div>

              {manualSosReceipt && (
                <div className="p-3 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-xs space-y-2">
                  <div className="flex items-center justify-between text-emerald-300 font-bold text-[11px] sm:text-xs">
                    <span>
                      {language === 'bm'
                        ? 'SOS Dihantar kepada Kenalan Kecemasan & Admin'
                        : 'Smart SOS Prepared for Emergency Contact & Admin'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualSosReceipt(null)}
                      className="p-1 hover:bg-white/10 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 sm:gap-2">
                    <a
                      href={manualSosReceipt.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[10.5px] sm:text-xs whitespace-nowrap"
                    >
                      {language === 'bm' ? 'WhatsApp Kenalan' : 'WhatsApp Contact'}
                    </a>
                    <a
                      href={manualSosReceipt.smsUrl}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-sky-600 text-white font-bold text-[10.5px] sm:text-xs whitespace-nowrap"
                    >
                      {language === 'bm' ? 'SMS Kenalan' : 'SMS Contact'}
                    </a>
                    <button
                      type="button"
                      onClick={() => handleCopySos(manualSosReceipt.message)}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-800 text-stone-200 border border-white/15 text-[10.5px] sm:text-xs cursor-pointer whitespace-nowrap"
                    >
                      {copiedSos ? 'Copied' : 'Copy Text'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartLightMode('torch')}
                      disabled={torchBusy}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-[10.5px] sm:text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                        lightFunction === 'torch' && torchMode !== 'off'
                          ? 'bg-amber-400 text-stone-950 border-amber-300'
                          : 'bg-stone-800 text-amber-200 border-amber-500/40'
                      }`}
                    >
                      <Flashlight className="w-3.5 h-3.5" />
                      <span>{lightFunction === 'torch' && torchMode !== 'off' ? 'Torch ON' : 'Torch ON/OFF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartLightMode('sos_strobe')}
                      disabled={torchBusy}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-[10.5px] sm:text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                        lightFunction === 'sos_strobe' && torchMode !== 'off'
                          ? 'bg-rose-500 text-white border-rose-300 animate-pulse'
                          : 'bg-rose-900/70 text-rose-100 border-rose-400/50'
                      }`}
                    >
                      <Siren className="w-3.5 h-3.5" />
                      <span>
                        {lightFunction === 'sos_strobe' && torchMode !== 'off'
                          ? 'SOS Strobe ON'
                          : 'SOS Strobe (··· ——— ···)'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Compact Translucent Weather & Trail Condition Card (Elevation Profile Chart Hidden) */}
              {safetyStatus && (
                <div className="p-3.5 rounded-2xl bg-stone-900/75 backdrop-blur-xl border border-white/10 text-stone-100 flex flex-col gap-2.5 shadow-lg">
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono uppercase font-bold text-emerald-300">
                      {selectedTrail.conditionBadge} · {safetyStatus.severity} risk
                    </div>
                    <p className="text-xs font-semibold text-stone-200 whitespace-normal break-words leading-snug">
                      {language === 'bm' ? safetyStatus.reasonBm : safetyStatus.reason}
                    </p>
                  </div>

                  {safetyStatus.currentWeather && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/10 text-[11px] font-medium text-stone-300">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Thermometer className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>{safetyStatus.currentWeather.temp}°C</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                        <span>
                          {language === 'bm'
                            ? safetyStatus.currentWeather.conditionBm
                            : safetyStatus.currentWeather.condition}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Wind className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                        <span>
                          {safetyStatus.currentWeather.windSpeed} {language === 'bm' ? 'km/j' : 'km/h'}
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Prominent One-Tap Check-Out Action at Bottom of Active Trail Map */}
              <div className="pt-1 pb-2">
                <button
                  type="button"
                  onClick={handleCheckOutSafely}
                  className="w-full min-h-[54px] px-5 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-sm sm:text-base shadow-xl shadow-emerald-950/70 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] transition-all border border-emerald-400/40"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    {language === 'bm'
                      ? 'Daftar Keluar / Saya Selamat'
                      : "Check-Out / I'm Safely Out"}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Safety & Telemetry Brief Modal */}
      {isSafetyBriefOpen && (
        <div
          className="fixed inset-0 z-[220] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer camgo-modal-backdrop-enter"
          onClick={() => setIsSafetyBriefOpen(false)}
        >
          <div
            className="w-full max-w-md p-5 rounded-3xl bg-stone-900 border border-emerald-500/50 shadow-2xl space-y-4 text-stone-100 camgo-modal-surface-enter cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                    {language === 'bm' ? 'Diagnostik Langsung CamGo' : 'CamGo Live Diagnostics'}
                  </div>
                  <h3 className="text-base font-heading font-black text-white">
                    {language === 'bm' ? 'Ringkasan Keselamatan Denai' : 'Trail Safety Brief'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSafetyBriefOpen(false);
                }}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-stone-950 border border-white/10 space-y-2">
                <div className="flex justify-between font-mono gap-2">
                  <span className="text-stone-400">
                    {language === 'bm' ? 'Denai Dipilih:' : 'Selected Trail:'}
                  </span>
                  <span className="text-emerald-400 font-bold text-right">{selectedTrail.name}</span>
                </div>
                <div className="flex justify-between font-mono gap-2">
                  <span className="text-stone-400">
                    {selectedTrail.hasVerifiedGpx || selectedTrail.isAdminTest
                      ? language === 'bm'
                        ? 'Jarak ke Tamat:'
                        : 'Distance to Finish:'
                      : language === 'bm'
                      ? 'Puncak / Laluan:'
                      : 'Route & Peak:'}
                  </span>
                  <span className="text-sky-300 font-bold tabular-nums text-right">
                    {selectedTrail.hasVerifiedGpx || selectedTrail.isAdminTest
                      ? (() => {
                          const endPt =
                            selectedTrail.peakCoordinates ||
                            selectedTrail.coordinates[selectedTrail.coordinates.length - 1];
                          if (!endPt) return `${selectedTrail.distanceKm} ${language === 'bm' ? 'KM' : 'km'}`;
                          const refLat = currentGps.hasRealFix
                            ? currentGps.lat
                            : selectedTrail.coordinates[0][0];
                          const refLng = currentGps.hasRealFix
                            ? currentGps.lng
                            : selectedTrail.coordinates[0][1];
                          return `${(haversineDistanceMeters(refLat, refLng, endPt[0], endPt[1]) / 1000).toFixed(2)} ${language === 'bm' ? 'KM' : 'km'}`;
                        })()
                      : `${selectedTrail.distanceKm} km (Est.) · ${selectedTrail.maxElevationM}m`}
                  </span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-stone-400">
                    {language === 'bm' ? 'Isyarat & Lokasi GPS:' : 'GPS Signal & Fix:'}
                  </span>
                  <span className="text-emerald-300 font-bold">
                    {currentGps.hasRealFix
                      ? `${language === 'bm' ? 'Terkunci' : 'Locked'} (±${currentGps.accuracy}m)`
                      : language === 'bm'
                      ? 'Mengesan (Permulaan Denai GPS)'
                      : 'Acquiring (GPS Trailhead)'}
                  </span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-stone-400">
                    {language === 'bm' ? 'Koordinat:' : 'Coordinates:'}
                  </span>
                  <span className="text-stone-200 font-semibold">{currentGps.lat.toFixed(5)}, {currentGps.lng.toFixed(5)}</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-stone-400">
                    {language === 'bm' ? 'Rangkaian Selular:' : 'Cellular / Network:'}
                  </span>
                  <span className="text-sky-300 font-bold">{telemetry.effectiveType.toUpperCase()} ({telemetry.signalLabel})</span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-stone-400">
                    {language === 'bm' ? 'Status Bateri:' : 'Battery Status:'}
                  </span>
                  <span className="text-amber-300 font-bold">
                    {telemetry.batteryPercent !== null
                      ? `${telemetry.batteryPercent}%`
                      : language === 'bm'
                      ? '100% Sedia'
                      : '100% Ready'}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 space-y-1 text-emerald-200">
                <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    {language === 'bm' ? 'Jaringan Keselamatan Luar Talian Aktif' : 'Offline Safety Net Active'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-300 leading-relaxed">
                  {language === 'bm'
                    ? 'Rekod daftar masuk dan lokasi Quick Ping anda disimpan secara setempat tanpa isyarat, dan disegerakkan automatik apabila talian kembali. Kenalan Kecemasan menerima amaran jika anda lewat daftar keluar.'
                    : 'Check-In records and Quick Ping coordinates save locally with zero signal and auto-sync when data reconnects. Your Emergency Contact receives an Overdue Check-Out alert if your timer expires.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsSafetyBriefOpen(false);
              }}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-lg"
            >
              {language === 'bm' ? 'Tutup Ringkasan' : 'Close Brief'}
            </button>
          </div>
        </div>
      )}

      {/* Utility Tool 1: Live Animated Magnetic/GPS Compass Modal */}
      {isCompassModalOpen && (
        <div
          className="fixed inset-0 z-[230] bg-stone-950/90 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer camgo-modal-backdrop-enter"
          onClick={() => setIsCompassModalOpen(false)}
        >
          <div
            className="w-full max-w-sm p-5 rounded-3xl bg-stone-900 border border-emerald-500/50 shadow-2xl space-y-4 text-stone-100 camgo-modal-surface-enter cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                    {compassSource === 'magnetic'
                      ? 'Live Magnetic Sensor'
                      : compassSource === 'gps'
                      ? 'GPS Course Heading'
                      : 'Orientation Standby'}
                  </div>
                  <h3 className="text-base font-heading font-black text-white">
                    {language === 'bm' ? 'Kompas Pendaki Langsung' : 'Live Trail Compass'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCompassModalOpen(false)}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                aria-label="Close compass"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Rotating Animated SVG Compass Dial */}
            <div className="flex flex-col items-center justify-center py-2 space-y-4">
              <div className="relative w-56 h-56 flex items-center justify-center">
                {/* Fixed Top Lubber Pointer */}
                <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center">
                  <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-t-[12px] border-l-transparent border-r-transparent border-t-rose-500 drop-shadow" />
                </div>

                {/* Animated Rotating Compass Card */}
                <svg
                  viewBox="0 0 220 220"
                  className="w-full h-full transition-transform duration-150 ease-out drop-shadow-2xl"
                  style={{ transform: `rotate(${-compassCumulativeDeg}deg)` }}
                >
                  <circle cx="110" cy="110" r="102" fill="#0c0a09" stroke="#10b981" strokeOpacity="0.45" strokeWidth="3" />
                  <circle cx="110" cy="110" r="88" fill="none" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="1" />

                  {/* Degree Tick Marks every 15 degrees */}
                  {Array.from({ length: 24 }, (_, idx) => {
                    const deg = idx * 15;
                    const isMajor = deg % 90 === 0;
                    const isMid = deg % 45 === 0 && !isMajor;
                    return (
                      <line
                        key={deg}
                        x1="110"
                        y1={isMajor ? 14 : isMid ? 17 : 20}
                        x2="110"
                        y2="28"
                        stroke={deg === 0 ? '#f43f5e' : isMajor ? '#34d399' : '#a8a29e'}
                        strokeWidth={isMajor ? 2.5 : isMid ? 1.8 : 1}
                        transform={`rotate(${deg} 110 110)`}
                      />
                    );
                  })}

                  {/* Cardinal & Intercardinal Labels */}
                  <text x="110" y="45" textAnchor="middle" fill="#fb7185" fontSize="16" fontWeight="900" fontFamily="monospace">N</text>
                  <text x="163" y="57" textAnchor="middle" fill="#d6d3d1" fontSize="10" fontWeight="700" fontFamily="monospace" transform="rotate(45 163 57)">NE</text>
                  <text x="182" y="114" textAnchor="middle" fill="#34d399" fontSize="14" fontWeight="800" fontFamily="monospace">E</text>
                  <text x="163" y="168" textAnchor="middle" fill="#d6d3d1" fontSize="10" fontWeight="700" fontFamily="monospace" transform="rotate(135 163 168)">SE</text>
                  <text x="110" y="187" textAnchor="middle" fill="#34d399" fontSize="14" fontWeight="800" fontFamily="monospace">S</text>
                  <text x="57" y="168" textAnchor="middle" fill="#d6d3d1" fontSize="10" fontWeight="700" fontFamily="monospace" transform="rotate(-135 57 168)">SW</text>
                  <text x="38" y="114" textAnchor="middle" fill="#34d399" fontSize="14" fontWeight="800" fontFamily="monospace">W</text>
                  <text x="57" y="57" textAnchor="middle" fill="#d6d3d1" fontSize="10" fontWeight="700" fontFamily="monospace" transform="rotate(-45 57 57)">NW</text>

                  {/* Center Needle Rose */}
                  <polygon points="110,60 118,110 110,104 102,110" fill="#f43f5e" />
                  <polygon points="110,160 118,110 110,116 102,110" fill="#e7e5e4" />
                  <circle cx="110" cy="110" r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
                </svg>
              </div>

              {/* Heading Readout & Cardinal */}
              <div className="text-center space-y-1">
                <div className="text-4xl font-mono font-black tracking-tight text-white tabular-nums">
                  {String(compassHeading).padStart(3, '0')}°{' '}
                  <span className="text-emerald-400">{getCardinalDirection(compassHeading)}</span>
                </div>
                <div className="text-[11px] font-mono text-stone-400">
                  {currentGps.lat.toFixed(5)}, {currentGps.lng.toFixed(5)} • {currentGps.altitude}m ASL
                </div>
              </div>

              {compassNeedsPermission && (
                <button
                  type="button"
                  onClick={handleRequestCompassPermission}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs cursor-pointer shadow-lg"
                >
                  Enable Device Compass Sensor (iOS)
                </button>
              )}

              {compassSource === 'awaiting' && !compassNeedsPermission && (
                <p className="text-[11px] text-center text-stone-400 leading-snug px-2">
                  Rotate your phone gently in a figure-8 motion to calibrate the magnetometer sensor.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsCompassModalOpen(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-lg"
            >
              {language === 'bm' ? 'Tutup Kompas' : 'Close Compass'}
            </button>
          </div>
        </div>
      )}

      {/* Utility Tool 2: Screen-Beacon Solid Torch & Pulsing Morse SOS Strobe Fallback Overlay */}
      {torchMode === 'screen' && (
        <div
          className={`fixed inset-0 z-[260] flex flex-col items-center justify-between p-6 select-none transition-colors duration-75 ${
            lightFunction === 'sos_strobe' && !strobeLightOn
              ? 'bg-black text-white'
              : 'bg-white text-stone-950'
          }`}
          onClick={handleTurnOffTorch}
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="px-4 py-2 rounded-full bg-stone-900/95 text-amber-300 border border-amber-400/50 text-xs font-mono font-bold shadow-xl">
              Using Screen Beacon (Hardware Torch unavailable on this browser)
            </div>
            {lightFunction === 'sos_strobe' && (
              <div className="px-3.5 py-1 rounded-full bg-rose-600 text-white text-xs font-mono font-black tracking-widest shadow-lg">
                MORSE SOS STROBE (··· ——— ···)
              </div>
            )}
          </div>

          <div className="text-center space-y-2 opacity-35 pointer-events-none">
            {lightFunction === 'sos_strobe' ? (
              <Siren className="w-16 h-16 mx-auto" />
            ) : (
              <Sun className="w-16 h-16 mx-auto" />
            )}
            <p className="text-xs font-mono font-bold uppercase tracking-widest">
              Tap anywhere to turn off
            </p>
          </div>

          <div
            className="flex flex-wrap items-center justify-center gap-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                handleStartLightMode(
                  lightFunction === 'sos_strobe' ? 'torch' : 'sos_strobe'
                )
              }
              className="min-h-[50px] px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm shadow-2xl flex items-center gap-2 cursor-pointer"
            >
              <Siren className="w-4 h-4" />
              <span>
                {lightFunction === 'sos_strobe'
                  ? 'Switch to Steady White Torch'
                  : 'Switch to SOS Strobe (··· ——— ···)'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleTurnOffTorch}
              className="min-h-[50px] px-6 py-3 rounded-2xl bg-stone-950 hover:bg-stone-800 text-white font-bold text-xs sm:text-sm shadow-2xl flex items-center gap-2 cursor-pointer"
            >
              <Flashlight className="w-4 h-4 text-amber-400" />
              <span>{language === 'bm' ? 'Matikan Lampu Skrin' : 'Turn Off Screen Beacon'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Utility Tool 3: Sunrise, Sunset & Weather Forecast Panel */}
      {isSunWeatherModalOpen && (
        <div
          className="fixed inset-0 z-[230] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer camgo-modal-backdrop-enter"
          onClick={() => setIsSunWeatherModalOpen(false)}
        >
          <div
            className="w-full max-w-md p-5 rounded-3xl bg-stone-900 border border-orange-400/40 shadow-2xl space-y-4 text-stone-100 camgo-modal-surface-enter cursor-default max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
                  <Sunrise className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-orange-300 font-bold">
                    Cameron Highlands Daylight &amp; Microclimate
                  </div>
                  <h3 className="text-base font-heading font-black text-white">
                    {language === 'bm' ? 'Matahari & Ramalan Cuaca' : 'Sunrise, Sunset & Weather'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSunWeatherModalOpen(false)}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                aria-label="Close panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Today's Local Sunrise & Sunset Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-950/60 to-stone-950 border border-amber-500/35 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase font-bold text-amber-300">
                  <Sunrise className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{language === 'bm' ? 'Matahari Terbit' : 'Sunrise'}</span>
                </div>
                <div className="text-xl font-mono font-black text-white tabular-nums">
                  {safetyStatus?.sunrise || '07:04 AM'}
                </div>
                <div className="text-[10px] text-stone-400">MYT (UTC+8)</div>
              </div>

              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-orange-950/60 to-stone-950 border border-orange-500/35 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase font-bold text-orange-300">
                  <Sunset className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>{language === 'bm' ? 'Matahari Terbenam' : 'Sunset'}</span>
                </div>
                <div className="text-xl font-mono font-black text-white tabular-nums">
                  {safetyStatus?.sunset || '07:10 PM'}
                </div>
                <div className="text-[10px] text-stone-400">Exit trail before dusk</div>
              </div>
            </div>

            {/* Current Weather & Microclimate Summary */}
            <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-bold uppercase text-emerald-400">
                  Current Microclimate ({selectedTrail.name.split(':')[0]})
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-emerald-950 text-emerald-300 border border-emerald-500/30 font-mono text-[10px] font-bold uppercase">
                  {safetyStatus?.severity || 'low'}
                </span>
              </div>

              {safetyStatus?.currentWeather ? (
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-stone-900 border border-white/5">
                    <Thermometer className="w-4 h-4 text-amber-300 mx-auto mb-1" />
                    <div className="text-sm font-black text-white">{safetyStatus.currentWeather.temp}°C</div>
                    <div className="text-[10px] text-stone-400 truncate">
                      {language === 'bm' ? safetyStatus.currentWeather.conditionBm : safetyStatus.currentWeather.condition}
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-stone-900 border border-white/5">
                    <Wind className="w-4 h-4 text-teal-300 mx-auto mb-1" />
                    <div className="text-sm font-black text-white">{safetyStatus.currentWeather.windSpeed} km/h</div>
                    <div className="text-[10px] text-stone-400">Ridge Wind</div>
                  </div>
                  <div className="p-2 rounded-xl bg-stone-900 border border-white/5">
                    <CloudRain className="w-4 h-4 text-sky-300 mx-auto mb-1" />
                    <div className="text-sm font-black text-white">{safetyStatus.currentWeather.rainProbability}%</div>
                    <div className="text-[10px] text-stone-400">Rain Risk</div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-400">Weather snapshot cached offline.</p>
              )}

              {safetyStatus && (
                <p className="text-xs text-stone-300 leading-snug pt-1 border-t border-white/10">
                  {language === 'bm' ? safetyStatus.reasonBm : safetyStatus.reason}
                </p>
              )}
            </div>

            {/* Multi-Day Forecast */}
            {safetyStatus?.forecast && safetyStatus.forecast.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-stone-950 border border-white/10 space-y-2">
                <div className="text-[10px] font-mono font-bold uppercase text-sky-300">
                  {language === 'bm' ? 'Ramalan 5 Hari Cameron Highlands' : '5-Day Cameron Highlands Forecast'}
                </div>
                <div className="space-y-1.5">
                  {safetyStatus.forecast.map((d, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-900/90 text-xs"
                    >
                      <span className="font-mono font-bold text-stone-200 w-10 shrink-0">
                        {i === 0 ? (language === 'bm' ? 'Hari' : 'Today') : language === 'bm' ? d.dayBm : d.day}
                      </span>
                      <span className="text-stone-300 truncate flex-1">
                        {language === 'bm' ? d.conditionBm : d.condition}
                      </span>
                      {typeof d.rainProbability === 'number' && (
                        <span className="text-[10px] font-mono text-sky-300 shrink-0">
                          {d.rainProbability}% rain
                        </span>
                      )}
                      <span className="font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                        {d.tempLow}°–{d.tempHigh}°C
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsSunWeatherModalOpen(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-lg"
            >
              {language === 'bm' ? 'Tutup Ramalan' : 'Close Forecast'}
            </button>
          </div>
        </div>
      )}

      {/* Full-Page Mobile Emergency Notification Modal */}
      {isIceCardExpandedMobile && passportUnlocked && (
        <div className="fixed inset-0 z-[240] bg-stone-950/98 backdrop-blur-xl flex flex-col justify-between p-5 text-stone-100 animate-in fade-in duration-200 overflow-y-auto">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono font-black uppercase text-emerald-400 tracking-wider">
                    {language === 'bm' ? 'Pemberitahuan Kenalan Kecemasan' : 'Emergency Notification'}
                  </div>
                  <h3 className="text-base font-heading font-black text-white">
                    {activeSession?.emergencyContactName || emergencyContactName || 'Emergency Contact'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsIceCardExpandedMobile(false)}
                className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                aria-label="Close Emergency Notification"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-stone-900 border border-emerald-500/35 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-stone-400">
                  {language === 'bm' ? 'Kenalan Kecemasan' : 'Emergency Contact'}
                </span>
                <span className="font-bold text-white">
                  {activeSession?.emergencyContactName || emergencyContactName} ({activeSession?.emergencyContact || emergencyContact})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-400">{language === 'bm' ? 'Jejak' : 'Trail'}</span>
                <span className="font-bold text-emerald-300">{selectedTrail.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-400">GPS</span>
                <span className="font-mono text-sky-300">
                  {currentGps.lat.toFixed(5)}, {currentGps.lng.toFixed(5)}
                </span>
              </div>
              {showStartPromptModal && activeSession && (
                <div className="flex items-center justify-between pt-1 border-t border-white/10">
                  <span className="text-teal-300 font-bold">5-Min Failsafe Timer</span>
                  <span className="font-mono font-black text-amber-300">
                    {Math.floor(startFailsafeRemainingSec / 60)}:{(startFailsafeRemainingSec % 60).toString().padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs text-stone-300 leading-relaxed">
              {language === 'bm'
                ? 'Pautan jejak langsung dan koordinat GPS anda sedia dihantar. Pilih WhatsApp atau SMS di bawah untuk memaklumkan kenalan kecemasan anda:'
                : 'Your live tracking link and current GPS coordinates are ready. Tap WhatsApp or SMS below to notify your Emergency Contact immediately:'}
            </p>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-white/10">
            <a
              href={
                initialAlertResult?.whatsappUrl ||
                buildWhatsAppLink(
                  activeSession?.emergencyContactPhone || activeSession?.emergencyContact || emergencyContact,
                  activeSession
                    ? buildSafeCheckInWhatsAppMessage(activeSession)
                    : `Hi ${emergencyContactName || 'Emergency Contact'}, I have just started hiking ${selectedTrail.name} in Cameron Highlands via CamGo Safe Check-In. Track my live GPS location & safety status here: ${liveTrackingUrl}`
                )
              }
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                handleMarkManualStartAlertSent();
                setIsIceCardExpandedMobile(false);
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-all"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>{language === 'bm' ? 'Hantar WhatsApp' : 'Send WhatsApp'}</span>
            </a>

            <a
              href={
                initialAlertResult?.smsUrl ||
                buildSmsLink(
                  activeSession?.emergencyContact || emergencyContact,
                  `CAMGO TRAIL CHECK-IN: ${activeSession?.hikerName || hikerName} on ${selectedTrail.name}. Live Tracking Link: ${
                    activeSession
                      ? buildTrailTrackingUrl(activeSession.id, activeSession.trackingToken)
                      : ''
                  } | GPS: https://www.google.com/maps?q=${currentGps.lat},${currentGps.lng}`
                )
              }
              onClick={() => {
                handleMarkManualStartAlertSent();
                setIsIceCardExpandedMobile(false);
              }}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-all"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>{language === 'bm' ? 'Hantar SMS' : 'Send SMS'}</span>
            </a>

            {(initialAlertResult?.trackingUrl || liveTrackingUrl) && (
              <button
                type="button"
                onClick={() => handleCopyTrackingLink(initialAlertResult?.trackingUrl || liveTrackingUrl)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-stone-800 hover:bg-stone-700 text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>{copiedTrackLink ? (language === 'bm' ? 'Disalin!' : 'Copied!') : (language === 'bm' ? 'Salin Pautan Jejak' : 'Copy Tracking Link')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsIceCardExpandedMobile(false)}
              className="w-full min-h-[44px] py-2.5 rounded-2xl bg-stone-900 hover:bg-stone-800 text-stone-300 border border-white/10 font-bold text-xs cursor-pointer"
            >
              {language === 'bm' ? 'Kembali ke Peta Jejak' : 'Back to Trail Map'}
            </button>
          </div>
        </div>
      )}

      {/* Low-Battery Black Box OLED Survival Mode Overlay (legacy manual fallback when modular OLED view not active) */}
      <SurvivalModeOverlay
        isOpen={isSurvivalMode && !batterySurvival.survivalMode && passportUnlocked}
        language={language}
        currentGps={currentGps}
        trailheadCoords={activeTrailheadCoords}
        trailName={selectedTrail.name}
        batteryPercent={telemetry.batteryPercent}
        breadcrumbsCount={breadcrumbs.length}
        lastFixAt={trailLastFixAt}
        emergencyCard={firebaseService.getEmergencyCard()}
        activeSession={activeSession}
        sosActive={sosActive}
        sosDispatching={manualSosDispatching}
        onTriggerSos={() => handleTriggerSmartSos()}
        onExitSurvivalMode={() => setIsSurvivalMode(false)}
      />

      {/* Module 3: True Black #000000 OLED Battery Survival Mode */}
      <SurvivalModeOledView
        active={
          batterySurvival.survivalMode &&
          passportUnlocked &&
          Date.now() > tempShowMapUntilMs
        }
        stage={batterySurvival.stage}
        batteryLevel={batterySurvival.batteryLevel ?? telemetry.batteryPercent}
        isCharging={batterySurvival.isCharging ?? telemetry.isCharging}
        torchWarning={batterySurvival.torchWarning}
        trailName={selectedTrail.name}
        lat={currentGps.lat}
        lng={currentGps.lng}
        accuracy={currentGps.accuracy}
        distanceKm={(activeSession?.totalDistanceMeters || 0) / 1000}
        elapsedMinutes={Math.floor(elapsedRecordingSec / 60)}
        smsUrl={distressSmsUrl}
        isOffline={typeof navigator !== 'undefined' && navigator.onLine === false}
        lang={language === 'bm' ? 'ms' : 'en'}
        onTriggerSos={() => handleTriggerSmartSos()}
        onTurnOffOverride={batterySurvival.turnOffOverride}
        onTempShowMap30s={() => setTempShowMapUntilMs(Date.now() + 30_000)}
      />

      {/* Module 2: Safe Rest Stop Bottom Sheet */}
      <RestStopSheet
        isOpen={isRestStopSheetOpen}
        lang={language === 'bm' ? 'ms' : 'en'}
        onClose={() => setIsRestStopSheetOpen(false)}
        onStartRest={(mins, reason) => handleStartRestStop(mins, reason)}
      />

      {/* 5-Minute Inactivity Check-In ("Are you okay?") Prompt */}
      {fallMonitor.isInactivityPromptOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-x-4 bottom-6 z-[272] max-w-md mx-auto p-4 rounded-2xl bg-amber-950/95 border-2 border-amber-400 text-amber-50 shadow-2xl space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-black text-white">
                {language === 'bm' ? 'Adakah anda okay?' : 'Are you okay?'}
              </div>
              <p className="text-xs text-amber-100/90 mt-0.5">
                {language === 'bm'
                  ? `Tiada pergerakan selama 5 minit. Pra-amaran akan dihantar dalam ${fallMonitor.inactivityPromptSecLeft}s jika tiada respons.`
                  : `No movement detected for 5 minutes. A pre-alert will be sent in ${fallMonitor.inactivityPromptSecLeft}s if unanswered.`}
              </p>
            </div>
            <span className="px-2 py-1 rounded-lg bg-amber-500/30 font-mono text-sm font-black tabular-nums">
              {fallMonitor.inactivityPromptSecLeft}s
            </span>
          </div>
          <button
            type="button"
            onClick={fallMonitor.acknowledgeOkayCheckIn}
            className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-sm cursor-pointer transition-colors"
          >
            {language === 'bm' ? 'Saya Okay — Teruskan' : "I'm Okay — Resume Trail"}
          </button>
        </div>
      )}

      {lastMotionNotice && !fallMonitor.isInactivityPromptOpen && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 w-[92%] max-w-md z-[266] p-3 rounded-2xl bg-rose-950/95 border border-rose-400 text-rose-50 text-xs font-bold shadow-2xl flex items-center justify-between gap-2">
          <span>{lastMotionNotice}</span>
          <button
            type="button"
            onClick={() => setLastMotionNotice(null)}
            className="px-2 py-1 rounded-lg bg-rose-900 text-white text-[10px] cursor-pointer shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* Module 1: 45-Second Dead-Man's Switch Full-Screen Overlay */}
      <FallCountdownOverlay
        isOpen={fallMonitor.isCountdownOpen}
        countdownSec={fallMonitor.countdownSec}
        totalSec={fallMonitor.countdownTotalSec}
        reason={fallMonitor.countdownReason}
        isTestSimulation={fallMonitor.isTestSimulation}
        smsUrl={distressSmsUrl}
        recipientPhone={activeSession?.emergencyContactPhone || activeSession?.emergencyContact}
        lang={language === 'bm' ? 'ms' : 'en'}
        onCancel={fallMonitor.cancelAlert}
        onSendNow={fallMonitor.sendSosNow}
      />

      {/* 5-Second Auto Low-Battery Survival Mode Notification Toast */}
      {lowBatteryToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[92%] max-w-md z-[265] p-3.5 rounded-2xl bg-amber-950/95 border-2 border-amber-400 text-amber-50 shadow-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-start gap-2.5 min-w-0">
            <BatteryWarning className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
            <div className="min-w-0">
              <div className="text-xs font-black text-white">
                Low Battery ({lowBatteryToast.percent ?? '<=15'}%) — OLED Survival Mode Active
              </div>
              <div className="text-[11px] text-amber-200 leading-snug">
                90s low-power GPS &amp; warning synced to Emergency Contact link.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLowBatteryToast(null)}
            className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-white/20 text-xs font-bold text-white cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Full-Screen Fall / Impact Detected 30-Second Countdown Modal */}
      {isFallCountdownOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[270] bg-rose-950/96 backdrop-blur-xl flex flex-col items-center justify-center p-5 text-white text-center space-y-6 animate-in fade-in duration-150"
        >
          <div className="w-20 h-20 rounded-full bg-rose-600 border-4 border-rose-300 flex items-center justify-center shadow-[0_0_40px_rgba(244,63,94,0.7)] animate-pulse">
            <ShieldAlert className="w-10 h-10 text-white" />
          </div>
          <div className="space-y-2 max-w-md">
            <div className="text-xs font-mono font-black uppercase tracking-widest text-amber-300">
              DeviceMotion Impact Spike (&gt;2.8G)
            </div>
            <h2 className="text-2xl sm:text-3xl font-heading font-black text-white leading-tight">
              {language === 'bm'
                ? 'ADAKAH ANDA OK? — Ketik untuk batal'
                : 'Are you OK? Tap to cancel'}
            </h2>
            <p className="text-sm text-rose-100 leading-relaxed">
              {language === 'bm'
                ? 'Menghantar SOS Pintar bersama GPS & altitud kepada '
                : 'Sending Smart SOS with GPS & altitude to '}
              <strong>
                {activeSession?.emergencyContactName || emergencyContactName || 'Emergency Contact'}
              </strong>{' '}
              {language === 'bm' ? 'jika tidak dibatalkan.' : 'unless cancelled.'}
            </p>
          </div>

          <div className="text-6xl font-mono font-black tabular-nums text-amber-300 drop-shadow-lg">
            {fallCountdownSec}s
          </div>

          <div className="w-full max-w-sm space-y-3">
            <button
              type="button"
              onClick={() => {
                setIsFallCountdownOpen(false);
                setFallCountdownSec(30);
                impactSpikeRef.current = null;
              }}
              className="w-full min-h-[60px] px-6 py-4 rounded-2xl bg-white hover:bg-emerald-50 text-stone-950 font-heading font-black text-base sm:text-lg shadow-2xl cursor-pointer active:scale-95 transition-transform"
            >
              {language === 'bm' ? 'SAYA OK — BATALKAN' : "I'M OK — CANCEL"}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFallCountdownOpen(false);
                handleTriggerSmartSos('impact_detected');
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-600 border border-rose-300/60 text-white font-bold text-xs cursor-pointer"
            >
              Send Emergency SOS Immediately
            </button>
          </div>
        </div>
      )}

      {/* Smart Inactivity 60-Second Confirmation Modal */}
      {inactivityConfirmModalOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[268] bg-stone-950/92 backdrop-blur-xl flex flex-col items-center justify-center p-5 text-white text-center space-y-5 animate-in fade-in duration-150"
        >
          <div className="w-16 h-16 rounded-full bg-amber-500/20 border-2 border-amber-400 flex items-center justify-center">
            <Activity className="w-8 h-8 text-amber-300 animate-pulse" />
          </div>
          <div className="space-y-2 max-w-md">
            <div className="text-xs font-mono font-black uppercase tracking-widest text-amber-300">
              Smart Inactivity Safety Check ({inactivityThresholdMins}m Zero Motion)
            </div>
            <h2 className="text-2xl font-heading font-black text-white">
              Still resting? Tap to confirm
            </h2>
            <p className="text-sm text-stone-300 leading-relaxed">
              Zero GPS movement and zero phone micro-motion detected for {inactivityThresholdMins}{' '}
              minutes. Auto-escalating SOS alert to your emergency contact in:
            </p>
          </div>

          <div className="text-5xl font-mono font-black tabular-nums text-amber-300">
            {inactivityConfirmSec}s
          </div>

          <div className="w-full max-w-sm space-y-2.5">
            <button
              type="button"
              onClick={() => {
                lastMicroMotionAtRef.current = Date.now();
                inactivityPromptFiredRef.current = false;
                gpsStationaryAnchorRef.current = {
                  lat: currentGps.lat,
                  lng: currentGps.lng,
                  sinceMs: Date.now(),
                };
                setInactivityConfirmModalOpen(false);
                setInactivityConfirmSec(60);
              }}
              className="w-full min-h-[56px] px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-heading font-black text-base shadow-2xl cursor-pointer active:scale-95 transition-transform"
            >
              Yes, I&apos;m Resting Safely
            </button>
          </div>
        </div>
      )}

      {/* AR Trail Marker Scanner & Stamp Minting Modal */}
      {isArScannerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="AR Trail Marker Scanner"
          className="fixed inset-0 z-[272] bg-black/90 backdrop-blur-lg flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-stone-900 border border-emerald-500/40 p-5 space-y-4 shadow-2xl text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-heading font-extrabold">
                  {language === 'bm' ? 'Pengimbas Penanda AR Denai' : 'AR Trail Marker Check-In'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (arStreamRef.current) {
                    arStreamRef.current.getTracks().forEach((t) => t.stop());
                    arStreamRef.current = null;
                  }
                  setIsArScannerOpen(false);
                }}
                className="p-2 rounded-xl bg-stone-800 text-stone-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative rounded-2xl overflow-hidden bg-stone-950 border border-white/10 aspect-[4/3] flex items-center justify-center">
              {arCameraError ? (
                <div className="p-4 text-center space-y-2">
                  <MapPin className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="text-xs text-stone-300">{arCameraError}</p>
                </div>
              ) : (
                <video
                  ref={arVideoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
              )}
              <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-emerald-400/70 rounded-2xl flex items-end justify-center pb-2">
                <span className="px-2.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-emerald-300">
                  {selectedTrail.name} · AR Checkpoint
                </span>
              </div>
            </div>

            {arScanResult && (
              <div className="rounded-xl bg-emerald-950/80 border border-emerald-400/50 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{arScanResult}</span>
              </div>
            )}

            <button
              type="button"
              onClick={async () => {
                const outcome = await mintTrailStampOnEvent({
                  trailId: selectedTrail.id,
                  trailName: selectedTrail.name,
                  via: 'ar_marker',
                  uid: currentUser?.uid,
                  lat: currentGps.lat,
                  lng: currentGps.lng,
                });
                recordCheckInOrArScan(selectedTrail.id, 'ar_scan', selectedTrail.name);
                setArScanResult(
                  outcome
                    ? `AR Marker Verified! "${outcome.stampTitle}" stamp minted to your Passport.`
                    : `AR Marker Verified for ${selectedTrail.name}!`
                );
              }}
              className="w-full min-h-[46px] px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm cursor-pointer shadow-lg"
            >
              {language === 'bm'
                ? `Sahkan Penanda AR (${selectedTrail.name}) & Kumpul Cop`
                : `Verify AR Marker (${selectedTrail.name}) & Mint Stamp`}
            </button>
          </div>
        </div>
      )}

      {/* Dedicated Trail Hiking Passport & Rank Progression Modal */}
      <TrailHikingPassportModal
        isOpen={isTrailPassportOpen}
        onClose={() => setIsTrailPassportOpen(false)}
        uid={currentUser?.uid}
        language={language}
      />

      {/* Pre-Check-In Permissions & Readiness Gate Modal (EN/BM) */}
      <PreCheckInPermissionsModal
        isOpen={isPermGateOpen}
        language={language}
        onClose={() => setIsPermGateOpen(false)}
        initialGpsFix={
          currentGps.hasRealFix
            ? { lat: currentGps.lat, lng: currentGps.lng, accuracy: currentGps.accuracy }
            : null
        }
        onGpsFixAcquired={(fix) => {
          setCurrentGps((prev) => ({
            ...prev,
            lat: fix.lat,
            lng: fix.lng,
            accuracy: fix.accuracy ?? prev.accuracy,
            altitude: fix.altitude ?? prev.altitude,
            hasRealFix: true,
          }));
        }}
        onProceedCheckIn={() => {
          setIsPermGateOpen(false);
          void executeSafetyPassportCheckIn();
        }}
      />
    </div>
  );
};

