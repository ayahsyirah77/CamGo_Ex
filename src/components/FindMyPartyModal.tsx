/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import { safeSrc, safeExternalUrl, openSafeExternalUrl } from '../utils/safeMedia';
import {
  Users,
  Compass,
  Radio,
  MapPin,
  Share2,
  Copy,
  Check,
  Clock,
  Battery,
  BatteryCharging,
  AlertTriangle,
  RefreshCw,
  LogOut,
  Navigation,
  ShieldCheck,
  Eye,
  EyeOff,
  Crosshair,
  Footprints,
  Car,
  Info,
  Maximize2,
  X,
  Sparkles,
  Layers,
  ArrowUpRight,
  ExternalLink,
  QrCode,
  Locate,
  PlusCircle,
  KeyRound,
  Route,
  MessageSquare,
  Send,
  Mic,
  Paperclip,
  Download,
  Flag,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Language, BeaconSession, BeaconMember, BeaconMeetupPin, PartyStatusPingType } from '../types';
import { db } from '../lib/firebase';
import { doc, updateDoc, Unsubscribe } from 'firebase/firestore';
import { beaconService, LOCAL_STORAGE_KEY_SESSION } from '../services/beaconService';
import {
  calculateHaversineDistance,
  formatDistance,
  calculateBearing,
  getCompassCardinal,
  getNearestHighlandLandmark,
  isLocationStale,
  formatTimeAgo,
  generateBeaconCode,
  getMemberHealthStatus,
  getStatusPingMeta,
  isRecentStatusPing,
  formatMeetupCountdown,
} from '../utils/beaconUtils';
import { LiveBeaconMapModal } from './LiveBeaconMapModal';
import { WalkieTalkieLive } from './WalkieTalkieLive';
import { usePersistentGeolocation, PersistentGpsPosition } from '../hooks/usePersistentGeolocation';
import { MobileTrackingHelperBanner } from './MobileTrackingHelperBanner';
import { ModulePwaControls } from './ModulePwaControls';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import {
  PartyStatusPingBar,
  MeetupPinFloatingCard,
  MeetupPinEditorModal,
  SeparationAlertBanner,
  SeparationRadiusControl,
} from './PartyCoordinationBar';
import { PartyHoldSosSheet } from './PartyHoldSosSheet';

interface FindMyPartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  onNavigateMainPage?: () => void;
}

const AVATAR_COLORS = [
  { name: 'Emerald', value: '#10b981', ring: 'ring-emerald-500' },
  { name: 'Sky Blue', value: '#0ea5e9', ring: 'ring-sky-500' },
  { name: 'Amber', value: '#f59e0b', ring: 'ring-amber-500' },
  { name: 'Rose', value: '#f43f5e', ring: 'ring-rose-500' },
  { name: 'Violet', value: '#8b5cf6', ring: 'ring-violet-500' },
  { name: 'Teal', value: '#14b8a6', ring: 'ring-teal-500' },
];

const LOCAL_STORAGE_KEY_MEMBER_NAME = 'camgo_party_member_name';
const LOCAL_STORAGE_KEY_MEMBER_COLOR = 'camgo_party_member_color';
const SESSION_STORAGE_KEY_MEMBER_ID = 'camgo_party_session_member_id';

export const FindMyPartyModal: React.FC<FindMyPartyModalProps> = ({
  isOpen,
  onClose,
  language,
  onNavigateMainPage,
}) => {
  const { shouldRender, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
  // Member profile state:
  // Use sessionStorage for memberId so each tab or browser connection gets a unique designated pin.
  // This prevents invitation link testers in multiple tabs from overwriting each other in Firestore!
  const [memberId, setMemberId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      let id = sessionStorage.getItem(SESSION_STORAGE_KEY_MEMBER_ID);
      if (!id) {
        id = 'mem_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8);
        sessionStorage.setItem(SESSION_STORAGE_KEY_MEMBER_ID, id);
      }
      return id;
    }
    return 'mem_' + Math.random().toString(36).substring(2, 9);
  });
  const [memberName, setMemberName] = useState<string>(() => {
    return localStorage.getItem(LOCAL_STORAGE_KEY_MEMBER_NAME) || '';
  });
  const [avatarColor, setAvatarColor] = useState<string>(() => {
    return localStorage.getItem(LOCAL_STORAGE_KEY_MEMBER_COLOR) || AVATAR_COLORS[0].value;
  });

  // Entry Mode: 'create' or 'join'
  const [entryMode, setEntryMode] = useState<'create' | 'join'>('create');

  // Session state (Real users only - No mock users)
  const [session, setSession] = useState<BeaconSession | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [newSessionName, setNewSessionName] = useState<string>('Cameron Highlands Group');
  const [expiryHours, setExpiryHours] = useState<number>(8);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [preGeneratedCode, setPreGeneratedCode] = useState<string>(() => generateBeaconCode());
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState<boolean>(false);
  const [showLiveMapModal, setShowLiveMapModal] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Live Location & Tracking state
  const [isSharing, setIsSharing] = useState<boolean>(true);
  const [locatingUser, setLocatingUser] = useState<boolean>(false);
  const [locateToast, setLocateToast] = useState<string | null>(null);
  const [myCoords, setMyCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    heading: number | null;
    speed: number | null;
    altitude: number | null;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [batteryCharging, setBatteryCharging] = useState<boolean | null>(null);
  const lowBatteryPingSentRef = useRef<string | null>(null);
  const [selectedCompanionId, setSelectedCompanionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'map' | 'compass' | 'members' | 'chat'>('map');
  const [showMeetupEditor, setShowMeetupEditor] = useState(false);
  const [isPickingMeetupOnMap, setIsPickingMeetupOnMap] = useState(false);
  const [pendingMeetupMapCoords, setPendingMeetupMapCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showSosSheet, setShowSosSheet] = useState(false);
  const [sosInitialTriggered, setSosInitialTriggered] = useState(false);
  const [pendingOfflinePings, setPendingOfflinePings] = useState(0);
  const [dismissedStrayIds, setDismissedStrayIds] = useState<Set<string>>(new Set());
  const [, setHealthTick] = useState(0);
  const [liveRadioSpeakerBanner, setLiveRadioSpeakerBanner] = useState<{
    id: string;
    name: string;
    color: string;
    isSpeaking: boolean;
  } | null>(null);
  const [chatInputText, setChatInputText] = useState<string>('');
  const [sendingChat, setSendingChat] = useState<boolean>(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const [memberJoinBanner, setMemberJoinBanner] = useState<{
    joinedNames: string[];
    totalCount: number;
  } | null>(null);
  const prevMemberIdsRef = useRef<Set<string>>(new Set());
  const prevSessionCodeRef = useRef<string | null>(null);

  // Incoming Party Chat Pop-Up Banner Notification
  const [chatPopupBanner, setChatPopupBanner] = useState<{
    id: string;
    senderName: string;
    senderColor: string;
    text: string;
    timestamp: string;
  } | null>(null);
  const seenChatMsgIdsRef = useRef<Set<string>>(new Set());
  const prevChatSessionCodeRef = useRef<string | null>(null);

  // Dynamic Route & Path overlay state
  const [routeTravelMode, setRouteTravelMode] = useState<'walking' | 'driving'>('walking');
  const [routePoints, setRoutePoints] = useState<[number, number][] | null>(null);
  const [routeEtaInfo, setRouteEtaInfo] = useState<{ distanceText: string; durationText: string } | null>(null);


  useEffect(() => {
    if (activeTab === 'chat' && chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, session?.messages?.length]);

  // Detect new incoming chat messages while viewing Live Map or other non-chat tabs
  useEffect(() => {
    if (!isOpen || !session?.code) {
      seenChatMsgIdsRef.current = new Set();
      prevChatSessionCodeRef.current = null;
      setChatPopupBanner(null);
      return;
    }

    const msgs = Array.isArray(session.messages) ? session.messages : [];
    const getMsgKey = (m: any) => String(m?.id || `${m?.senderId}-${m?.timestamp}-${m?.text}`);

    if (prevChatSessionCodeRef.current !== session.code) {
      prevChatSessionCodeRef.current = session.code;
      seenChatMsgIdsRef.current = new Set(msgs.map(getMsgKey));
      return;
    }

    let latestUnseenIncoming: any = null;
    msgs.forEach((m: any) => {
      const key = getMsgKey(m);
      if (!seenChatMsgIdsRef.current.has(key)) {
        seenChatMsgIdsRef.current.add(key);
        if (!showLiveMapModal && activeTab !== 'chat' && m.senderId !== memberId) {
          latestUnseenIncoming = m;
        }
      }
    });

    if (latestUnseenIncoming) {
      setChatPopupBanner({
        id: getMsgKey(latestUnseenIncoming),
        senderName: latestUnseenIncoming.senderName || 'Party Member',
        senderColor: latestUnseenIncoming.senderColor || '#10b981',
        text: latestUnseenIncoming.text || (language === 'bm' ? 'Hantar mesej baharu' : 'Sent a new message'),
        timestamp: latestUnseenIncoming.timestamp || new Date().toISOString(),
      });
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([35, 45, 35]);
      }
    }
  }, [isOpen, showLiveMapModal, session?.code, session?.messages, activeTab, memberId, language]);

  useEffect(() => {
    if (activeTab === 'chat' && chatPopupBanner) {
      setChatPopupBanner(null);
    }
  }, [activeTab, chatPopupBanner]);

  useEffect(() => {
    if (!chatPopupBanner) return;
    const timer = setTimeout(() => setChatPopupBanner(null), 10000);
    return () => clearTimeout(timer);
  }, [chatPopupBanner]);

  const handleSendChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!session || !chatInputText.trim()) return;

    const messageText = chatInputText.trim();
    setChatInputText('');
    setSendingChat(true);

    const newMessage = {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      senderId: memberId,
      senderName: memberName || 'Highland Companion',
      senderColor: avatarColor,
      text: messageText,
      timestamp: new Date().toISOString(),
    };

    await beaconService.sendBeaconChatMessage(session.code, newMessage);
    setSendingChat(false);
  };

  // Dynamic Map Container Height
  const [dynamicMapHeight, setDynamicMapHeight] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth >= 640) return 400;
      const vh = window.visualViewport?.height || window.innerHeight;
      return Math.max(180, Math.min(300, Math.floor(vh * 0.35)));
    }
    return 280;
  });

  // Modal Card and Map references
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [key: string]: L.Marker }>({});
  const circlesRef = useRef<{ [key: string]: L.Circle }>({});
  const navPolylineRef = useRef<L.Polyline | null>(null);
  const assemblePolylinesRef = useRef<L.Polyline[]>([]);
  const assembleRingRef = useRef<L.Circle | null>(null);
  const assembleAutoFittedRef = useRef<string | null>(null);
  const meetupMarkerRef = useRef<L.Marker | null>(null);
  const geofenceCircleRef = useRef<L.Circle | null>(null);
  const isPickingMeetupRef = useRef<boolean>(false);
  isPickingMeetupRef.current = isPickingMeetupOnMap;
  const [togglingAssemble, setTogglingAssemble] = useState<boolean>(false);
  const watchIdRef = useRef<number | null>(null);
  const lastSyncTimestampRef = useRef<number>(0);
  const sessionUnsubRef = useRef<Unsubscribe | null>(null);

  // Clean up Firestore listener on unmount
  useEffect(() => {
    return () => {
      if (sessionUnsubRef.current) {
        sessionUnsubRef.current();
        sessionUnsubRef.current = null;
      }
      if (navPolylineRef.current) {
        navPolylineRef.current.remove();
        navPolylineRef.current = null;
      }
      assemblePolylinesRef.current.forEach((line) => line.remove());
      assemblePolylinesRef.current = [];
      if (assembleRingRef.current) {
        assembleRingRef.current.remove();
        assembleRingRef.current = null;
      }
    };
  }, []);

  // Sync member profile with localStorage
  useEffect(() => {
    if (memberName) localStorage.setItem(LOCAL_STORAGE_KEY_MEMBER_NAME, memberName);
    localStorage.setItem(LOCAL_STORAGE_KEY_MEMBER_COLOR, avatarColor);
  }, [memberName, avatarColor]);

  // Read Battery status if available (gracefully skipped on iOS Safari where API is absent)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('getBattery' in navigator)) return;
    let batteryObj: any = null;
    const handleChange = () => {
      if (!batteryObj) return;
      if (typeof batteryObj.level === 'number') {
        setBatteryLevel(Math.round(batteryObj.level * 100));
      }
      if (typeof batteryObj.charging === 'boolean') {
        setBatteryCharging(batteryObj.charging);
      }
    };
    try {
      (navigator as any)
        .getBattery()
        .then((battery: any) => {
          batteryObj = battery;
          handleChange();
          battery.addEventListener?.('levelchange', handleChange);
          battery.addEventListener?.('chargingchange', handleChange);
        })
        .catch(() => {});
    } catch {}
    return () => {
      if (batteryObj) {
        try {
          batteryObj.removeEventListener?.('levelchange', handleChange);
          batteryObj.removeEventListener?.('chargingchange', handleChange);
        } catch {}
      }
    };
  }, []);

  // Low-Battery Auto-Ping: when battery <= 5% and not charging, send one final high-priority alert
  useEffect(() => {
    if (!session?.code || batteryLevel === null || batteryLevel > 5 || batteryCharging === true) {
      return;
    }
    if (lowBatteryPingSentRef.current === session.code) return;
    lowBatteryPingSentRef.current = session.code;

    const ping = {
      type: 'low_battery' as const,
      label: `Low Battery ${Math.round(batteryLevel)}% — Last Known Location`,
      timestamp: new Date().toISOString(),
    };
    const coordsPayload = myCoords
      ? {
          latitude: myCoords.latitude,
          longitude: myCoords.longitude,
          accuracy: myCoords.accuracy,
          batteryLevel,
          isCharging: false,
        }
      : null;

    setSession((prev) =>
      prev && prev.members?.[memberId]
        ? {
            ...prev,
            members: {
              ...prev.members,
              [memberId]: { ...prev.members[memberId], statusPing: ping, updatedAt: ping.timestamp },
            },
          }
        : prev
    );
    void beaconService.sendStatusPing(session.code, memberId, ping, coordsPayload);
    setLocateToast(
      language === 'bm'
        ? 'Amaran bateri ≤5% dihantar dengan lokasi terakhir!'
        : 'Low Battery ≤5% auto-ping sent with last known location!'
    );
    setTimeout(() => setLocateToast(null), 5000);
  }, [session?.code, batteryLevel, batteryCharging, myCoords, memberId, language]);

  // Refresh Last Seen labels periodically
  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setHealthTick((t) => t + 1), 20000);
    return () => clearInterval(id);
  }, [isOpen]);

  // Flush queued offline status pings when connectivity returns
  useEffect(() => {
    if (!isOpen || !session?.code) return;
    const refreshPending = () => {
      void beaconService.getPendingPingsCount(session.code).then(setPendingOfflinePings);
    };
    refreshPending();

    const handleOnline = async () => {
      const flushed = await beaconService.flushPendingPings(session.code);
      refreshPending();
      if (flushed > 0) {
        setLocateToast(
          language === 'bm'
            ? `${flushed} kemaskini status disegerakkan!`
            : `${flushed} queued status ping(s) synced!`
        );
        setTimeout(() => setLocateToast(null), 3000);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isOpen, session?.code, language]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isOpen]);

  // Dynamic ResizeObserver & window resize listener for map
  useEffect(() => {
    if (!isOpen) return;

    const computeAndApplyHeight = () => {
      if (typeof window === 'undefined') return;

      const isDesktop = window.innerWidth >= 640;
      if (isDesktop) {
        setDynamicMapHeight(400);
      } else {
        const visibleHeight = window.visualViewport?.height || window.innerHeight;
        let calculatedHeight: number;
        if (visibleHeight < 500) {
          calculatedHeight = Math.max(170, Math.floor(visibleHeight * 0.32));
        } else if (visibleHeight < 650) {
          calculatedHeight = Math.max(200, Math.floor(visibleHeight * 0.36));
        } else {
          calculatedHeight = Math.min(320, Math.max(220, Math.floor(visibleHeight * 0.38)));
        }
        setDynamicMapHeight(calculatedHeight);
      }

      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize();
      }
    };

    computeAndApplyHeight();
    window.addEventListener('resize', computeAndApplyHeight);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', computeAndApplyHeight);
    }

    const t1 = setTimeout(computeAndApplyHeight, 150);
    const t2 = setTimeout(computeAndApplyHeight, 350);

    return () => {
      window.removeEventListener('resize', computeAndApplyHeight);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', computeAndApplyHeight);
      }
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isOpen, activeTab]);

  // State to track if arrived via invite link
  const [invitationCode, setInvitationCode] = useState<string | null>(null);
  const hasAutoJoinedRef = useRef<boolean>(false);

  // Check URL parameter or saved session on mount / modal open
  useEffect(() => {
    if (!isOpen) return;

    let beaconFromUrl: string | null = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const raw =
        params.get('beacon') ||
        params.get('party') ||
        params.get('code') ||
        params.get('tripCode') ||
        params.get('session');
      if (raw) {
        beaconFromUrl = raw.trim().toUpperCase().replace(/\s+/g, '');
      } else if (window.location.hash) {
        const hashMatch = window.location.hash.match(/(?:beacon|party|code)=([A-Za-z0-9-]+)/i);
        if (hashMatch && hashMatch[1]) {
          beaconFromUrl = hashMatch[1].trim().toUpperCase();
        }
      }
    }

    if (beaconFromUrl) {
      setInvitationCode(beaconFromUrl);
      setJoinCodeInput(beaconFromUrl);
      setEntryMode('join');

      if (!hasAutoJoinedRef.current) {
        hasAutoJoinedRef.current = true;
        handleJoinSession(beaconFromUrl);
      }
    } else {
      const savedCode = localStorage.getItem(LOCAL_STORAGE_KEY_SESSION);
      if (savedCode && !session) {
        subscribeToSession(savedCode, true);
        setShowLiveMapModal(true);
      }
    }

    // Proactively get real initial GPS coordinates
    if (!myCoords && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setMyCoords({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
            heading: pos.coords.heading,
            speed: pos.coords.speed,
            altitude: pos.coords.altitude ? Math.round(pos.coords.altitude) : null,
          });
        },
        () => {},
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    }
  }, [isOpen]);

  // Real-time Firestore session listener
  const subscribeToSession = (codeToJoin: string, silentIfMissing = false) => {
    const formattedCode = codeToJoin.trim().toUpperCase().replace(/\s+/g, '');
    if (!formattedCode) return () => {};

    // Terminate existing listener to avoid leaking or having multiple active subscriptions
    if (sessionUnsubRef.current) {
      sessionUnsubRef.current();
      sessionUnsubRef.current = null;
    }

    setLoading(true);
    setErrorMsg(null);

    const unsubscribe = beaconService.subscribeToSession(
      formattedCode,
      memberId,
      (data) => {
        setLoading(false);
        setErrorMsg(null);
        setSession(data);
        setActiveTab('map');
        localStorage.setItem(LOCAL_STORAGE_KEY_SESSION, formattedCode);

        if (data.members && data.members[memberId]) {
          setIsSharing(data.members[memberId].isSharing);
        }
      },
      () => {
        setLoading(false);
        setErrorMsg(
          language === 'bm'
            ? 'Sesi penjejakan ini telah tamat tempoh.'
            : 'This beacon session has expired.'
        );
        setSession(null);
        beaconService.clearCachedSession();
        if (sessionUnsubRef.current) {
          sessionUnsubRef.current();
          sessionUnsubRef.current = null;
        }
      },
      (unfoundCode) => {
        setLoading(false);
        if (silentIfMissing) {
          beaconService.clearCachedSession();
          return;
        }
        setErrorMsg(
          language === 'bm'
            ? `Kod sesi "${unfoundCode}" tidak dijumpai. Sahkan kod daripada ketua kumpulan atau cipta suar baharu.`
            : `Session code "${unfoundCode}" not found. Verify code with your host and try again.`
        );
        setSession(null);
        beaconService.clearCachedSession();
        if (sessionUnsubRef.current) {
          sessionUnsubRef.current();
          sessionUnsubRef.current = null;
        }
      },
      (err) => {
        setLoading(false);
        console.error('Error listening to beacon session:', err);
        setErrorMsg(
          language === 'bm'
            ? 'Ralat sambungan pangkalan data live.'
            : 'Error connecting to live beacon database.'
        );
      }
    );

    sessionUnsubRef.current = unsubscribe;
    return unsubscribe;
  };

  // Sync real coordinates to Firestore for the active session document
  const syncCoordinatesToFirestore = async (coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    heading: number | null;
    speed: number | null;
    altitude: number | null;
  }) => {
    if (!session || !isSharing) return;

    const now = Date.now();
    if (now - lastSyncTimestampRef.current < 3000) return;
    lastSyncTimestampRef.current = now;

    try {
      const sessionRef = doc(db, 'beacon_sessions', session.code);
      const landmark = getNearestHighlandLandmark(coords.latitude, coords.longitude);
      const existingPing = session.members?.[memberId]?.statusPing || null;

      await updateDoc(sessionRef, {
        [`members.${memberId}.id`]: memberId,
        [`members.${memberId}.name`]: memberName || 'Highland Companion',
        [`members.${memberId}.avatarColor`]: avatarColor,
        [`members.${memberId}.latitude`]: coords.latitude,
        [`members.${memberId}.longitude`]: coords.longitude,
        [`members.${memberId}.accuracy`]: coords.accuracy,
        [`members.${memberId}.heading`]: coords.heading,
        [`members.${memberId}.speed`]: coords.speed,
        [`members.${memberId}.altitude`]: coords.altitude,
        [`members.${memberId}.batteryLevel`]: batteryLevel,
        [`members.${memberId}.isCharging`]: batteryCharging,
        [`members.${memberId}.isSharing`]: true,
        [`members.${memberId}.updatedAt`]: new Date().toISOString(),
        [`members.${memberId}.nearestLandmark`]: landmark,
        ...(existingPing ? { [`members.${memberId}.statusPing`]: existingPing } : {}),
      });
    } catch (e) {
      console.warn('Sync coordinates warning:', e);
    }
  };

  // Fetch dynamic walking or driving path geometry from OSRM
  useEffect(() => {
    const creatorId = session?.createdBy;
    const hostMember = session?.members && creatorId ? session.members[creatorId] : null;

    if (!myCoords || !hostMember || hostMember.id === memberId) {
      setRoutePoints(null);
      setRouteEtaInfo(null);
      return;
    }

    let isMounted = true;
    const mode = routeTravelMode === 'walking' ? 'foot' : 'driving';
    const url = `https://router.project-osrm.org/route/v1/${mode}/${myCoords.longitude},${myCoords.latitude};${hostMember.longitude},${hostMember.latitude}?overview=full&geometries=geojson`;

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data && data.routes && data.routes[0] && data.routes[0].geometry?.coordinates) {
          const coords: [number, number][] = data.routes[0].geometry.coordinates.map(
            ([lng, lat]: [number, number]) => [lat, lng]
          );
          setRoutePoints(coords);

          const distM = data.routes[0].distance;
          const durS = data.routes[0].duration;

          const distKm = (distM / 1000).toFixed(1);
          const distStr = distM < 1000 ? `${Math.round(distM)}m` : `${distKm}km`;
          const durMin = Math.max(1, Math.round(durS / 60));
          const durStr = durMin >= 60 ? `${Math.floor(durMin / 60)}h ${durMin % 60}m` : `${durMin} min`;

          setRouteEtaInfo({
            distanceText: distStr,
            durationText: durStr,
          });
        } else {
          setRoutePoints([[myCoords.latitude, myCoords.longitude], [hostMember.latitude, hostMember.longitude]]);
          setRouteEtaInfo(null);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('OSRM route fetch notice:', err);
        setRoutePoints([[myCoords.latitude, myCoords.longitude], [hostMember.latitude, hostMember.longitude]]);
        setRouteEtaInfo(null);
      });

    return () => {
      isMounted = false;
    };
  }, [myCoords?.latitude, myCoords?.longitude, session?.members, session?.createdBy, memberId, routeTravelMode]);

  const syncCoordinatesRef = useRef(syncCoordinatesToFirestore);
  syncCoordinatesRef.current = syncCoordinatesToFirestore;
  const sessionCodeRef = useRef<string | undefined>(session?.code);
  sessionCodeRef.current = session?.code;

  // Hydrate last-known coordinates from IndexedDB / localStorage on open so OS suspension never wipes position
  useEffect(() => {
    if (!isOpen || myCoords) return;
    beaconService.getPartyLastKnownCoords().then((saved) => {
      if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
        setMyCoords((prev) =>
          prev || {
            latitude: saved.lat,
            longitude: saved.lng,
            accuracy: typeof saved.accuracy === 'number' ? Math.round(saved.accuracy) : 25,
            heading: null,
            speed: null,
            altitude: null,
          }
        );
      }
    });
  }, [isOpen]);

  // Continuous Persistent Geolocation Watcher + 12s Heartbeat + visibilitychange recovery + Screen Wake Lock
  const handlePersistentPartyPosition = React.useCallback(
    (pos: PersistentGpsPosition) => {
      const coords = {
        latitude: pos.lat,
        longitude: pos.lng,
        accuracy: Math.round(pos.accuracy ?? 12),
        heading: pos.heading,
        speed: pos.speed,
        altitude: typeof pos.altitude === 'number' ? Math.round(pos.altitude) : null,
      };
      setGpsError(null);
      setMyCoords(coords);

      void beaconService.savePartyLastKnownCoords({
        sessionCode: sessionCodeRef.current,
        memberId,
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
        timestamp: pos.timestamp || Date.now(),
      });

      void syncCoordinatesRef.current(coords);
    },
    [memberId]
  );

  const {
    gpsStatus: partyGpsStatus,
    errorCode: partyGpsErrorCode,
    errorMessage: partyGpsErrorMessage,
    lastFixAt: partyLastFixAt,
    wakeLockSupported: partyWakeLockSupported,
    wakeLockActive: partyWakeLockActive,
    keepAwakeEnabled: partyKeepAwakeEnabled,
    setKeepAwakeEnabled: setPartyKeepAwakeEnabled,
    forceRefreshFix: forceRefreshPartyGps,
  } = usePersistentGeolocation({
    isActive: isOpen && isSharing,
    wakeLockEnabledWhenActive: isOpen && Boolean(session && session.members?.[memberId]) && isSharing,
    heartbeatIntervalMs: 12000,
    staleThresholdMs: 12000,
    onPositionFix: handlePersistentPartyPosition,
    onErrorFix: (code) => {
      if (code === 1) {
        setGpsError(
          language === 'bm'
            ? 'Izin GPS ditolak dalam pelayar (Kod 1).'
            : 'Location permission was denied in your browser settings (Code 1).'
        );
      } else if (code === 2) {
        setGpsError(
          language === 'bm'
            ? 'Isyarat lokasi GPS tidak tersedia (Kod 2).'
            : 'GPS position unavailable right now (Code 2).'
        );
      } else if (code === 3) {
        setGpsError(
          language === 'bm'
            ? 'Masa tamat pengesanan GPS (Kod 3) — mencuba semula.'
            : 'GPS fix timed out (Code 3) — auto-retrying.'
        );
      }
    },
  });

  // Real "Locate Me" Feature: gets exact current GPS with automatic graceful fallback
  const handleLocateMe = () => {
    if (!('geolocation' in navigator)) {
      setGpsError(
        language === 'bm' ? 'Peranti anda tidak menyokong GPS.' : 'Geolocation is not supported by your browser.'
      );
      return;
    }

    setLocatingUser(true);
    setGpsError(null);

    const applyCoords = (pos: GeolocationPosition) => {
      setLocatingUser(false);
      const coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy),
        heading: pos.coords.heading,
        speed: pos.coords.speed,
        altitude: pos.coords.altitude ? Math.round(pos.coords.altitude) : null,
      };
      setMyCoords(coords);

      const landmark = getNearestHighlandLandmark(coords.latitude, coords.longitude);
      setLocateToast(
        `📍 ${language === 'bm' ? 'Lokasi anda dikesan' : 'Located'}: ${landmark} (±${coords.accuracy}m)`
      );
      setTimeout(() => setLocateToast(null), 4000);

      // Center map smoothly on the user's real location
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setView([coords.latitude, coords.longitude], 17, { animate: true });
      }

      // Push real coordinates to Firestore if session is active
      if (session && isSharing) {
        syncCoordinatesToFirestore(coords);
      }
    };

    // First attempt: try high accuracy with 6s timeout
    navigator.geolocation.getCurrentPosition(
      applyCoords,
      (err) => {
        if (err.code === 1) {
          // Explicit permission denied
          setLocatingUser(false);
          setGpsError(
            language === 'bm'
              ? 'Izin lokasi disekat. Sila benarkan akses GPS dalam tetapan pelayar.'
              : 'Location permission denied. Please allow GPS access in your browser settings.'
          );
          return;
        }

        // Automatic progressive fallback to standard / cached network location
        navigator.geolocation.getCurrentPosition(
          applyCoords,
          () => {
            setLocatingUser(false);
            // Default center on Cameron Highlands Kea Farm
            const defaultCoords = {
              latitude: 4.5050,
              longitude: 101.4080,
              accuracy: 45,
              heading: null,
              speed: null,
              altitude: 1560,
            };
            setMyCoords(defaultCoords);
            if (mapInstanceRef.current) {
              mapInstanceRef.current.setView([defaultCoords.latitude, defaultCoords.longitude], 16, { animate: true });
            }
            setLocateToast(
              language === 'bm'
                ? '📍 Dipusatkan ke Cameron Highlands (Kea Farm)'
                : '📍 Centered on Cameron Highlands (Kea Farm)'
            );
            setTimeout(() => setLocateToast(null), 3500);
          },
          { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 6000,
        maximumAge: 10000,
      }
    );
  };

  // Create New Beacon Session
  const handleCreateSession = async () => {
    const effectiveMemberName = memberName.trim() || 'Highland Explorer';
    if (!memberName.trim()) setMemberName('Highland Explorer');

    setLoading(true);
    setErrorMsg(null);

    const targetCode = (preGeneratedCode || generateBeaconCode()).trim().toUpperCase().replace(/\s+/g, '');
    const initialLat = myCoords?.latitude || 4.5050; // Default to Kea Farm if GPS warming up
    const initialLon = myCoords?.longitude || 101.4080;

    const initialMember: BeaconMember = {
      id: memberId,
      name: effectiveMemberName,
      avatarColor,
      latitude: initialLat,
      longitude: initialLon,
      accuracy: myCoords?.accuracy || 15,
      heading: myCoords?.heading || null,
      speed: myCoords?.speed || null,
      altitude: myCoords?.altitude || null,
      batteryLevel,
      isSharing: true,
      updatedAt: new Date().toISOString(),
      nearestLandmark: getNearestHighlandLandmark(initialLat, initialLon),
    };

    try {
      const createdSession = await beaconService.createSession(
        targetCode,
        initialMember,
        newSessionName.trim() || `Cameron Highlands Group (${targetCode})`,
        expiryHours
      );

      setSession(createdSession);
      setIsSharing(true);
      setActiveTab('map');
      localStorage.setItem(LOCAL_STORAGE_KEY_SESSION, targetCode);
      subscribeToSession(targetCode);
      setShowLiveMapModal(true);
    } catch (err: any) {
      console.error('Error creating beacon session:', err);
      setErrorMsg(
        language === 'bm' ? 'Gagal mencipta suar baharu. Sila cuba lagi.' : 'Failed to create new beacon. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Join Existing Beacon Session
  const handleJoinSession = async (overrideCode?: string) => {
    const targetCode = (overrideCode || joinCodeInput).trim().toUpperCase().replace(/\s+/g, '');
    if (!targetCode) {
      setErrorMsg(language === 'bm' ? 'Sila masukkan kod sesi.' : 'Please enter session code.');
      return;
    }

    const effectiveMemberName = memberName.trim() || 'Highland Companion';

    setLoading(true);
    setErrorMsg(null);

    const initialLat = myCoords?.latitude || 4.5050;
    const initialLon = myCoords?.longitude || 101.4080;

    const selfMember: BeaconMember = {
      id: memberId,
      name: effectiveMemberName,
      avatarColor,
      latitude: initialLat,
      longitude: initialLon,
      accuracy: myCoords?.accuracy || 20,
      heading: myCoords?.heading || null,
      speed: myCoords?.speed || null,
      altitude: myCoords?.altitude || null,
      batteryLevel,
      isSharing: true,
      updatedAt: new Date().toISOString(),
      nearestLandmark: getNearestHighlandLandmark(initialLat, initialLon),
    };

    try {
      // Clean up previous subscription before joining
      if (sessionUnsubRef.current) {
        sessionUnsubRef.current();
        sessionUnsubRef.current = null;
      }

      const joinedSession = await beaconService.joinSession(targetCode, selfMember);
      setSession(joinedSession);
      setIsSharing(true);
      setActiveTab('map');
      localStorage.setItem(LOCAL_STORAGE_KEY_SESSION, targetCode);
      subscribeToSession(targetCode);
      setShowLiveMapModal(true);
    } catch (err: any) {
      // Ensure no isolated local session or phantom cache persists
      setSession(null);
      beaconService.clearCachedSession();
      if (sessionUnsubRef.current) {
        sessionUnsubRef.current();
        sessionUnsubRef.current = null;
      }

      if (err.message === 'SESSION_NOT_FOUND') {
        setErrorMsg(
          language === 'bm'
            ? `Kod sesi "${targetCode}" tidak dijumpai dalam pangkalan data live. Sahkan kod daripada ketua kumpulan anda.`
            : `Session code "${targetCode}" not found in live database. Verify code and try again.`
        );
      } else if (err.message === 'SESSION_EXPIRED') {
        setErrorMsg(
          language === 'bm' ? 'Sesi ini telah tamat tempoh.' : 'This session has already expired.'
        );
      } else {
        console.error('Error joining session:', err);
        setErrorMsg(
          language === 'bm' ? `Ralat menyertai sesi "${targetCode}".` : `Error joining session "${targetCode}".`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  // Leave session
  const handleLeaveSession = async () => {
    const currentCode = session?.code || localStorage.getItem(LOCAL_STORAGE_KEY_SESSION);
    console.log('[FindMyParty] Attempting to leave session:', currentCode, 'MemberID:', memberId);

    if (sessionUnsubRef.current) {
      console.log('[FindMyParty] Unsubscribing from Firestore session...');
      sessionUnsubRef.current();
      sessionUnsubRef.current = null;
    }

    setSession(null);
    setIsSharing(false);
    localStorage.removeItem(LOCAL_STORAGE_KEY_SESSION);
    beaconService.clearCachedSession();

    if (typeof window !== 'undefined' && window.history && window.history.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (currentCode) {
      try {
        console.log('[FindMyParty] Calling beaconService.leaveSession...');
        await beaconService.leaveSession(currentCode, memberId);
        console.log('[FindMyParty] Successfully left session.');
      } catch (e) {
        console.error('[FindMyParty] Error during leaveSession:', e);
      }
    } else {
        console.warn('[FindMyParty] No session code found to leave.');
    }
    onClose();
  };

  // Switch to creating a different beacon
  const handleSwitchToCreate = () => {
    if (sessionUnsubRef.current) {
      sessionUnsubRef.current();
      sessionUnsubRef.current = null;
    }
    setSession(null);
    beaconService.clearCachedSession();
    setPreGeneratedCode(generateBeaconCode());
    setEntryMode('create');
  };

  // Switch to joining a different beacon
  const handleSwitchToJoin = () => {
    if (sessionUnsubRef.current) {
      sessionUnsubRef.current();
      sessionUnsubRef.current = null;
    }
    setSession(null);
    beaconService.clearCachedSession();
    setEntryMode('join');
  }; // end handleJoinSession


  // Toggle Sharing ON/OFF
  const handleToggleSharing = async () => {
    const nextState = !isSharing;
    setIsSharing(nextState);

    if (session) {
      try {
        const sessionRef = doc(db, 'beacon_sessions', session.code);
        await updateDoc(sessionRef, {
          [`members.${memberId}.isSharing`]: nextState,
          [`members.${memberId}.updatedAt`]: new Date().toISOString(),
        });
      } catch (e) {
        console.error('Error toggling sharing in Firestore:', e);
      }
    }
  };

  // QR Code Generation
  const activeQrCode = session?.code || preGeneratedCode;
  useEffect(() => {
    if (!activeQrCode) return;
    let isMounted = true;
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://camgo.app';
    const shareUrl = `${baseUrl}?beacon=${activeQrCode}`;

    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#064e3b',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (isMounted) setQrCodeDataUrl(url);
      })
      .catch((err) => {
        console.error('Failed to generate QR Code:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [activeQrCode]);

  // Setup Leaflet Map
  useEffect(() => {
    if (!isOpen || !session?.code || !mapContainerRef.current) return;

    const currentMapEl = mapContainerRef.current;

    if (!mapInstanceRef.current) {
      if ((currentMapEl as any)._leaflet_id) {
        delete (currentMapEl as any)._leaflet_id;
      }
      const initialLat = myCoords?.latitude || 4.5050;
      const initialLon = myCoords?.longitude || 101.4080;

      const map = L.map(currentMapEl, {
        center: [initialLat, initialLon],
        zoom: 15,
        zoomControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      L.control.zoom({ position: 'bottomright' }).addTo(map);
      map.on('click', (evt: L.LeafletMouseEvent) => {
        if (isPickingMeetupRef.current) {
          setPendingMeetupMapCoords({ lat: evt.latlng.lat, lng: evt.latlng.lng });
          setIsPickingMeetupOnMap(false);
          setShowMeetupEditor(true);
        }
      });
      mapInstanceRef.current = map;
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && currentMapEl) {
      resizeObserver = new ResizeObserver(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ animate: false });
        }
      });
      resizeObserver.observe(currentMapEl);
    }

    if (activeTab === 'map') {
      const invalidate = () => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ animate: false });
        }
      };
      const raf = requestAnimationFrame(invalidate);
      const t1 = setTimeout(invalidate, 100);
      const t2 = setTimeout(invalidate, 280);
      return () => {
        if (resizeObserver) resizeObserver.disconnect();
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [isOpen, session?.code, activeTab]);

  // Clean up map when modal closes or session clears
  useEffect(() => {
    if ((!isOpen || !session?.code) && mapInstanceRef.current) {
      assemblePolylinesRef.current.forEach((line) => line.remove());
      assemblePolylinesRef.current = [];
      if (assembleRingRef.current) {
        assembleRingRef.current.remove();
        assembleRingRef.current = null;
      }
      if (meetupMarkerRef.current) {
        meetupMarkerRef.current.remove();
        meetupMarkerRef.current = null;
      }
      if (geofenceCircleRef.current) {
        geofenceCircleRef.current.remove();
        geofenceCircleRef.current = null;
      }
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      markersRef.current = {};
      circlesRef.current = {};
    }
  }, [isOpen, session?.code]);

  // Sort and assign designated pins to all real members who join
  const designatedMembers = useMemo(() => {
    if (!session?.members) return [];
    const list = Object.values(session.members);
    return list.sort((a, b) => {
      if (a.id === session.createdBy) return -1;
      if (b.id === session.createdBy) return 1;
      return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
    });
  }, [session?.members, session?.createdBy]);

  // Detect new members joining the group
  useEffect(() => {
    if (!isOpen || !session?.code) {
      prevMemberIdsRef.current = new Set();
      prevSessionCodeRef.current = null;
      return;
    }

    if (prevSessionCodeRef.current !== session.code) {
      prevSessionCodeRef.current = session.code;
      prevMemberIdsRef.current = new Set(designatedMembers.map((m) => m.id));
      return;
    }

    const currentIds = new Set(designatedMembers.map((m) => m.id));
    const newlyJoined = designatedMembers.filter((m) => !prevMemberIdsRef.current.has(m.id));

    if (newlyJoined.length > 0 && prevMemberIdsRef.current.size > 0) {
      setMemberJoinBanner({
        joinedNames: newlyJoined.map((m) => m.name || 'Companion'),
        totalCount: designatedMembers.length,
      });
    }

    prevMemberIdsRef.current = currentIds;
  }, [isOpen, session?.code, designatedMembers]);

  useEffect(() => {
    if (!memberJoinBanner) return;
    const timer = setTimeout(() => setMemberJoinBanner(null), 8000);
    return () => clearTimeout(timer);
  }, [memberJoinBanner]);

  // Update Designated Map Markers for each user who joins
  useEffect(() => {
    if (!mapInstanceRef.current || activeTab !== 'map') return;
    const map = mapInstanceRef.current;

    const activeList = [...designatedMembers];
    // If user has coords but not yet in session list, show their pin
    if (myCoords && !activeList.some((m) => m.id === memberId)) {
      activeList.unshift({
        id: memberId,
        name: memberName || 'You',
        avatarColor,
        latitude: myCoords.latitude,
        longitude: myCoords.longitude,
        accuracy: myCoords.accuracy,
        heading: myCoords.heading,
        speed: myCoords.speed,
        altitude: myCoords.altitude,
        batteryLevel,
        isSharing: true,
        updatedAt: new Date().toISOString(),
        nearestLandmark: getNearestHighlandLandmark(myCoords.latitude, myCoords.longitude),
      });
    }

    const currentMemberIds = new Set(activeList.map((m) => m.id));

    activeList.forEach((member, index) => {
      const isMe = member.id === memberId;
      const isHost = member.id === session?.createdBy;
      const pinNumber = index + 1;
      const stale = isLocationStale(member.updatedAt);
      const isActivelySharing = member.isSharing;
      const pinColor = member.avatarColor || AVATAR_COLORS[index % AVATAR_COLORS.length].value;
      const health = getMemberHealthStatus(member.updatedAt, language === 'bm');
      const pingMeta = member.statusPing ? getStatusPingMeta(member.statusPing.type, language === 'bm') : null;
      const recentPing = isRecentStatusPing(member.statusPing?.timestamp);
      const healthDotColor =
        health.tone === 'fresh' ? '#10b981' : health.tone === 'stale' ? '#f59e0b' : '#94a3b8';

      // Unique Designated Teardrop SVG Pin Marker with Host crown & ping pulse
      const designatedPinSvg = `
        <div class="relative flex flex-col items-center justify-center cursor-pointer group" style="transform: translate(-50%, -100%);">
          ${
            recentPing && pingMeta
              ? `<div class="absolute -bottom-1 w-12 h-12 rounded-full animate-ping opacity-75" style="background-color: ${pingMeta.hex};"></div>`
              : isActivelySharing && !stale
              ? `<div class="absolute -bottom-1 w-8 h-8 rounded-full animate-ping opacity-60" style="background-color: ${pinColor};"></div>`
              : ''
          }
          <!-- Designated Pin SVG Marker -->
          <div class="relative transition-transform duration-200 group-hover:scale-110 drop-shadow-xl">
            <svg width="40" height="48" viewBox="0 0 40 48" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M20 0C8.954 0 0 8.954 0 20C0 33.5 20 48 20 48C20 48 40 33.5 40 20C40 8.954 31.046 0 20 0Z" fill="${pinColor}" stroke="${recentPing && pingMeta ? pingMeta.hex : isHost ? '#fbbf24' : '#ffffff'}" stroke-width="${isHost || recentPing ? '3.5' : '2.5'}"/>
              <circle cx="20" cy="18" r="13" fill="#ffffff"/>
              <text x="20" y="22.5" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="${isHost ? '9' : '11'}" fill="${pinColor}">${isMe ? 'YOU' : isHost ? 'HOST' : '#' + pinNumber}</text>
            </svg>
          </div>

          <!-- Designated Tag with Name, Health Dot & Status Ping -->
          <div class="mt-1 bg-stone-900/95 backdrop-blur-md px-2 py-0.5 rounded-md border ${isHost ? 'border-amber-400/60 ring-1 ring-amber-400/30' : 'border-white/20'} text-[10px] font-mono font-bold text-white whitespace-nowrap shadow-xl flex items-center gap-1.5 z-20">
            <span class="w-2 h-2 rounded-full" style="background-color: ${healthDotColor};"></span>
            <span class="max-w-[75px] truncate">${member.name}</span>
            ${pingMeta ? `<span class="px-1 rounded text-[9px]" style="background:${pingMeta.hex}33;color:#fff;">${pingMeta.shortLabel}</span>` : ''}
            ${member.batteryLevel != null && member.batteryLevel < 20 ? `<span class="text-rose-400 font-black">⚠${Math.round(member.batteryLevel)}%</span>` : ''}
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: designatedPinSvg,
        className: 'custom-designated-beacon-pin',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const latLng = L.latLng(member.latitude, member.longitude);
      const safeName = String(member.name || '').replace(/[<>&"']/g, (ch) =>
        ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[ch] || ch)
      );
      const distStr = myCoords && !isMe
        ? formatDistance(calculateHaversineDistance(myCoords.latitude, myCoords.longitude, member.latitude, member.longitude))
        : null;
      const popupHtml = `
        <div style="font-family:system-ui,-apple-system,sans-serif;min-width:170px;color:#1c1917;line-height:1.35;">
          <div style="font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>${safeName}${isMe ? ' (You)' : ''}</span>
            ${isHost ? '<span style="font-size:10px;background:#fef3c7;color:#92400e;padding:1px 5px;border-radius:6px;font-weight:700;">HOST</span>' : ''}
          </div>
          ${pingMeta ? `<div style="margin-top:4px;font-size:11px;font-weight:700;color:${pingMeta.hex};">● ${pingMeta.label}${member.statusPing?.timestamp ? ` · ${formatTimeAgo(member.statusPing.timestamp)}` : ''}</div>` : ''}
          <div style="margin-top:5px;font-size:11px;display:flex;flex-wrap:wrap;gap:6px;color:#44403c;">
            <span style="color:${healthDotColor};font-weight:700;">${health.label}</span>
            ${member.batteryLevel != null ? `<span style="font-weight:700;color:${member.batteryLevel < 20 ? '#dc2626' : '#059669'};">${member.batteryLevel < 20 ? '⚠ ' : ''}${Math.round(member.batteryLevel)}%</span>` : ''}
            ${member.accuracy ? `<span style="font-family:monospace;">±${Math.round(member.accuracy)}m</span>` : ''}
          </div>
          ${distStr ? `<div style="margin-top:3px;font-size:11px;color:#57534e;">Distance: <strong>${distStr}</strong></div>` : ''}
          ${member.nearestLandmark ? `<div style="margin-top:2px;font-size:10px;color:#78716c;">${String(member.nearestLandmark).replace(/[<>&"']/g, '')}</div>` : ''}
        </div>
      `;

      if (markersRef.current[member.id]) {
        markersRef.current[member.id].setLatLng(latLng);
        markersRef.current[member.id].setIcon(customIcon);
        markersRef.current[member.id].bindPopup(popupHtml);
      } else {
        const marker = L.marker(latLng, { icon: customIcon }).addTo(map);
        marker.bindPopup(popupHtml);
        marker.on('click', () => {
          setSelectedCompanionId(member.id);
          map.panTo(latLng);
        });
        markersRef.current[member.id] = marker;
      }

      // Accuracy Circle (shown for any valid accuracy so uncertainty is visible)
      if (member.accuracy && Number.isFinite(member.accuracy)) {
        const r = Math.max(10, Math.round(member.accuracy));
        if (circlesRef.current[member.id]) {
          circlesRef.current[member.id].setLatLng(latLng);
          circlesRef.current[member.id].setRadius(r);
        } else {
          const circle = L.circle(latLng, {
            radius: r,
            color: pinColor,
            fillColor: pinColor,
            fillOpacity: 0.13,
            weight: 1.5,
          }).addTo(map);
          circlesRef.current[member.id] = circle;
        }
      }
    });

    // Draw dynamic walking or driving path overlay connecting user to Beacon Host
    if (navPolylineRef.current) {
      navPolylineRef.current.remove();
      navPolylineRef.current = null;
    }
    const hostMember = activeList.find((m) => m.id === session?.createdBy);
    if (map && myCoords && hostMember && hostMember.id !== memberId) {
      const pointsToUse: [number, number][] =
        routePoints && routePoints.length > 0
          ? routePoints
          : [
              [myCoords.latitude, myCoords.longitude],
              [hostMember.latitude, hostMember.longitude],
            ];

      const isWalking = routeTravelMode === 'walking';
      navPolylineRef.current = L.polyline(pointsToUse, {
        color: isWalking ? '#10b981' : '#3b82f6',
        weight: isWalking ? 5 : 6,
        dashArray: isWalking ? '8, 10' : undefined,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }

    // Host "Assemble" ("Come to Me"): draw converging lines from every active member to Host beacon
    assemblePolylinesRef.current.forEach((line) => line.remove());
    assemblePolylinesRef.current = [];
    if (assembleRingRef.current) {
      assembleRingRef.current.remove();
      assembleRingRef.current = null;
    }

    const assembleActive = Boolean(session?.assembleRequest?.active);
    if (
      map &&
      assembleActive &&
      hostMember &&
      Number.isFinite(hostMember.latitude) &&
      Number.isFinite(hostMember.longitude)
    ) {
      const hostLatLng: [number, number] = [hostMember.latitude, hostMember.longitude];
      assembleRingRef.current = L.circle(hostLatLng, {
        radius: 80,
        color: '#f59e0b',
        fillColor: '#fbbf24',
        fillOpacity: 0.18,
        weight: 2.5,
        dashArray: '5, 6',
      }).addTo(map);

      const convergeBoundsPoints: [number, number][] = [hostLatLng];
      activeList.forEach((member) => {
        if (
          member.id !== hostMember.id &&
          member.isSharing !== false &&
          Number.isFinite(member.latitude) &&
          Number.isFinite(member.longitude)
        ) {
          const memberLatLng: [number, number] = [member.latitude, member.longitude];
          convergeBoundsPoints.push(memberLatLng);
          const distM = calculateHaversineDistance(
            member.latitude,
            member.longitude,
            hostMember.latitude,
            hostMember.longitude
          );
          const line = L.polyline([memberLatLng, hostLatLng], {
            color: '#f59e0b',
            weight: 4,
            dashArray: '7, 8',
            opacity: 0.94,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
          line.bindTooltip(`${member.name} → Host (${formatDistance(distM)})`, {
            sticky: true,
            direction: 'center',
          });
          assemblePolylinesRef.current.push(line);
        }
      });

      const triggerKey = session?.assembleRequest?.triggeredAt || 'active';
      if (assembleAutoFittedRef.current !== triggerKey && convergeBoundsPoints.length > 1) {
        assembleAutoFittedRef.current = triggerKey;
        try {
          map.fitBounds(L.latLngBounds(convergeBoundsPoints), { padding: [55, 55], maxZoom: 17 });
        } catch {}
      }
    } else if (!assembleActive) {
      assembleAutoFittedRef.current = null;
    }

    // Dynamic Meetup Pin (Rally Flag Marker)
    if (meetupMarkerRef.current) {
      meetupMarkerRef.current.remove();
      meetupMarkerRef.current = null;
    }
    if (session?.meetupPin && Number.isFinite(session.meetupPin.lat) && Number.isFinite(session.meetupPin.lng)) {
      const mp = session.meetupPin;
      const countdown = formatMeetupCountdown(mp.targetTime, language === 'bm');
      const safeLabel = String(mp.label || 'Meetup').replace(/[<>&"']/g, '');
      const flagHtml = `
        <div class="relative flex flex-col items-center cursor-pointer" style="transform: translate(-50%, -100%);">
          <div class="w-9 h-9 rounded-2xl bg-indigo-600 border-2 border-white shadow-2xl flex items-center justify-center text-white text-base">🏁</div>
          <div class="mt-0.5 bg-indigo-950/95 border border-indigo-400/70 text-indigo-100 px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shadow-xl">
            ${safeLabel} · ${countdown.timeLabel}
          </div>
        </div>
      `;
      const flagIcon = L.divIcon({
        html: flagHtml,
        className: 'custom-meetup-flag-pin',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      meetupMarkerRef.current = L.marker([mp.lat, mp.lng], { icon: flagIcon, zIndexOffset: 500 })
        .addTo(map)
        .bindPopup(
          `<div style="font-family:system-ui,sans-serif;font-size:12px;"><strong>🏁 ${safeLabel}</strong><br/>Meet at ${countdown.timeLabel}${countdown.countdownLabel ? ` · ${countdown.countdownLabel}` : ''}</div>`
        );
    }

    // Separation Geofence Boundary Circle (dashed amber ring)
    if (geofenceCircleRef.current) {
      geofenceCircleRef.current.remove();
      geofenceCircleRef.current = null;
    }
    const sepRadius = session?.separationRadiusMeters;
    const fenceAnchor = session?.meetupPin
      ? { lat: session.meetupPin.lat, lng: session.meetupPin.lng }
      : hostMember && Number.isFinite(hostMember.latitude) && Number.isFinite(hostMember.longitude)
      ? { lat: hostMember.latitude, lng: hostMember.longitude }
      : null;
    if (sepRadius && sepRadius > 0 && fenceAnchor) {
      geofenceCircleRef.current = L.circle([fenceAnchor.lat, fenceAnchor.lng], {
        radius: sepRadius,
        color: '#f59e0b',
        fillColor: '#f59e0b',
        fillOpacity: 0.05,
        weight: 2,
        dashArray: '6, 8',
      }).addTo(map);
    }

    // Cleanup departed members
    Object.keys(markersRef.current).forEach((existingId) => {
      if (!currentMemberIds.has(existingId)) {
        markersRef.current[existingId].remove();
        delete markersRef.current[existingId];
        if (circlesRef.current[existingId]) {
          circlesRef.current[existingId].remove();
          delete circlesRef.current[existingId];
        }
      }
    });
  }, [designatedMembers, myCoords, activeTab, memberId, memberName, avatarColor, session?.createdBy, session?.assembleRequest, session?.meetupPin, session?.separationRadiusMeters, routePoints, routeTravelMode, language]);

  // Identify Beacon Creator / Host
  const creatorId = session?.createdBy;
  const creatorMember = useMemo(() => {
    if (!session?.members) return null;
    if (creatorId && session.members[creatorId]) {
      return session.members[creatorId];
    }
    const membersList = Object.values(session.members);
    return membersList[0] || null;
  }, [session?.members, creatorId]);

  const isMeCreator = memberId === creatorId || (creatorMember ? creatorMember.id === memberId : false);
  const creatorName = session?.createdByName || creatorMember?.name || 'Beacon Host';

  // Live Navigation Metrics to Creator
  let hostDistanceMeters: number | null = null;
  let hostBearingDegrees: number | null = null;
  let hostCardinal: string | null = null;

  if (myCoords && creatorMember) {
    hostDistanceMeters = calculateHaversineDistance(
      myCoords.latitude,
      myCoords.longitude,
      creatorMember.latitude,
      creatorMember.longitude
    );
    hostBearingDegrees = calculateBearing(
      myCoords.latitude,
      myCoords.longitude,
      creatorMember.latitude,
      creatorMember.longitude
    );
    hostCardinal = getCompassCardinal(hostBearingDegrees);
  }

  // Navigation action handlers to navigate directly to the beacon creator
  const handleNavigateToHost = (app: 'google' | 'waze' | 'apple' = 'google') => {
    if (!creatorMember) {
      setLocateToast(
        language === 'bm'
          ? '⚠️ Koordinat pencipta suar belum tersedia'
          : '⚠️ Host GPS fix not available yet'
      );
      setTimeout(() => setLocateToast(null), 3000);
      return;
    }
    const lat = creatorMember.latitude;
    const lon = creatorMember.longitude;
    const travelParam = routeTravelMode === 'walking' ? 'walking' : 'driving';
    let url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=${travelParam}`;
    if (app === 'waze') {
      url = `https://www.waze.com/ul?ll=${lat},${lon}&navigate=yes`;
    } else if (app === 'apple') {
      const appleDir = routeTravelMode === 'walking' ? 'w' : 'd';
      url = `https://maps.apple.com/?daddr=${lat},${lon}&dirflg=${appleDir}`;
    }
    openSafeExternalUrl(url);
  };

  const handleFocusHost = () => {
    if (!creatorMember) return;
    setActiveTab('map');
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([creatorMember.latitude, creatorMember.longitude], 17, {
        animate: true,
        duration: 0.8,
      });
    }
    setSelectedCompanionId(creatorMember.id);
  };

  const handleShowRouteToHost = () => {
    if (!creatorMember || !myCoords || !mapInstanceRef.current) return;
    setActiveTab('map');
    const boundsToUse =
      routePoints && routePoints.length > 0
        ? L.latLngBounds(routePoints)
        : L.latLngBounds([
            [myCoords.latitude, myCoords.longitude],
            [creatorMember.latitude, creatorMember.longitude],
          ]);
    mapInstanceRef.current.fitBounds(boundsToUse, { padding: [60, 60], maxZoom: 17 });
    setSelectedCompanionId(creatorMember.id);
  };

  const handleToggleAssemble = async () => {
    if (!session?.code || !isMeCreator || togglingAssemble) return;
    const nextActive = !Boolean(session.assembleRequest?.active);
    setTogglingAssemble(true);
    try {
      const updated = await beaconService.toggleAssembleRequest(
        session.code,
        nextActive,
        memberId,
        memberName || creatorName
      );
      setSession((prev) => (prev ? { ...prev, assembleRequest: updated } : prev));
      setLocateToast(
        nextActive
          ? language === 'bm'
            ? '📣 Panggilan Berkumpul (Come to Me) diaktifkan untuk semua ahli!'
            : '📣 Assemble (Come to Me) active — converging lines drawn to your beacon!'
          : language === 'bm'
            ? 'Panggilan Berkumpul ditamatkan.'
            : 'Assemble rally ended.'
      );
      setTimeout(() => setLocateToast(null), 4000);
    } catch (err) {
      console.error('Error toggling assemble:', err);
      setErrorMsg(
        language === 'bm' ? 'Gagal mengemaskini isyarat berkumpul.' : 'Failed to update Assemble signal.'
      );
    } finally {
      setTogglingAssemble(false);
    }
  };

  const handleSessionLocalPatch = (patch: Partial<BeaconSession>) => {
    setSession((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleSendStatusPing = async (type: PartyStatusPingType) => {
    if (!session?.code) return;
    const ping = { type, timestamp: new Date().toISOString() };
    const meta = getStatusPingMeta(type, language === 'bm');
    const coordsPayload = myCoords
      ? {
          latitude: myCoords.latitude,
          longitude: myCoords.longitude,
          accuracy: myCoords.accuracy,
          batteryLevel,
          isCharging: batteryCharging,
        }
      : null;

    setSession((prev) =>
      prev && prev.members?.[memberId]
        ? {
            ...prev,
            members: {
              ...prev.members,
              [memberId]: { ...prev.members[memberId], statusPing: ping, updatedAt: ping.timestamp },
            },
          }
        : prev
    );

    const res = await beaconService.sendStatusPing(session.code, memberId, ping, coordsPayload);
    void beaconService.getPendingPingsCount(session.code).then(setPendingOfflinePings);
    setLocateToast(
      res.queued
        ? language === 'bm'
          ? `Status "${meta.label}" disimpan luar talian`
          : `"${meta.label}" queued offline — auto-syncs online`
        : language === 'bm'
        ? `Status dihantar: ${meta.label}`
        : `Status updated: ${meta.label}`
    );
    setTimeout(() => setLocateToast(null), 2800);
    return res;
  };

  const handleSaveMeetupPin = async (
    draft: Omit<BeaconMeetupPin, 'updatedBy' | 'updatedByName' | 'updatedAt'>
  ) => {
    if (!session?.code) return;
    const pin: BeaconMeetupPin = {
      ...draft,
      updatedBy: memberId,
      updatedByName: memberName || 'Member',
      updatedAt: new Date().toISOString(),
    };
    handleSessionLocalPatch({ meetupPin: pin });
    setPendingMeetupMapCoords(null);
    const res = await beaconService.setMeetupPin(session.code, pin);
    if (mapInstanceRef.current) {
      try {
        mapInstanceRef.current.flyTo([pin.lat, pin.lng], 16, { animate: true });
      } catch {}
    }
    setLocateToast(
      res.synced
        ? language === 'bm'
          ? `Titik temu ditetapkan: ${pin.label}`
          : `Meetup Pin set: ${pin.label}`
        : language === 'bm'
        ? 'Titik temu disimpan setempat (luar talian)'
        : 'Meetup Pin saved locally (offline)'
    );
    setTimeout(() => setLocateToast(null), 3000);
  };

  const handleClearMeetupPin = async () => {
    if (!session?.code) return;
    handleSessionLocalPatch({ meetupPin: null });
    await beaconService.setMeetupPin(session.code, null);
    setLocateToast(language === 'bm' ? 'Titik temu dipadam.' : 'Meetup Pin removed.');
    setTimeout(() => setLocateToast(null), 2500);
  };

  const handleChangeSeparationRadius = async (radius: number | null) => {
    if (!session?.code || !isMeCreator) return;
    handleSessionLocalPatch({ separationRadiusMeters: radius });
    setDismissedStrayIds(new Set());
    await beaconService.setSeparationRadius(session.code, radius);
    setLocateToast(
      radius
        ? language === 'bm'
          ? `Amaran pemisahan: ${radius >= 1000 ? '1km' : `${radius}m`}`
          : `Separation Alert set to ${radius >= 1000 ? '1km' : `${radius}m`}`
        : language === 'bm'
        ? 'Amaran pemisahan dimatikan'
        : 'Separation Alert turned off'
    );
    setTimeout(() => setLocateToast(null), 2500);
  };

  // Separation Geofence ("Stray Alert") calculation
  const strayAlert = useMemo(() => {
    const radius = session?.separationRadiusMeters;
    if (!radius || radius <= 0) return null;
    const anchor = session?.meetupPin
      ? { lat: session.meetupPin.lat, lng: session.meetupPin.lng }
      : creatorMember
      ? { lat: creatorMember.latitude, lng: creatorMember.longitude }
      : null;
    if (!anchor) return null;
    const tenMinutesMs = 10 * 60 * 1000;
    let farthest: { member: BeaconMember; dist: number } | null = null;
    for (const m of designatedMembers) {
      if (m.id === session?.createdBy && !session?.meetupPin) continue;
      const fixMs = new Date(m.updatedAt).getTime();
      if (isNaN(fixMs) || Date.now() - fixMs > tenMinutesMs) continue;
      const d = calculateHaversineDistance(anchor.lat, anchor.lng, m.latitude, m.longitude);
      if (d > radius && !dismissedStrayIds.has(m.id)) {
        if (!farthest || d > farthest.dist) farthest = { member: m, dist: d };
      }
    }
    return farthest;
  }, [session?.separationRadiusMeters, session?.meetupPin, session?.createdBy, creatorMember, designatedMembers, dismissedStrayIds]);

  // Selected companion calculations
  const companions = designatedMembers.filter((m) => m.id !== memberId);
  const selectedCompanion = companions.find((c) => c.id === selectedCompanionId) || companions[0] || null;

  let liveDistanceMeters = 0;
  let liveBearingDegrees = 0;
  let liveCardinal = 'N';

  if (myCoords && selectedCompanion) {
    liveDistanceMeters = calculateHaversineDistance(
      myCoords.latitude,
      myCoords.longitude,
      selectedCompanion.latitude,
      selectedCompanion.longitude
    );
    liveBearingDegrees = calculateBearing(
      myCoords.latitude,
      myCoords.longitude,
      selectedCompanion.latitude,
      selectedCompanion.longitude
    );
    liveCardinal = getCompassCardinal(liveBearingDegrees);
  }

  const remainingHours = session
    ? Math.max(0, Math.round((new Date(session.expiresAt).getTime() - Date.now()) / (3600 * 1000)))
    : 0;

  if (!shouldRender) return null;

  const hasJoinedActiveSession = Boolean(
    session && session.members && session.members[memberId]
  );

  return (
    <div className={`fixed inset-0 z-[125] overflow-hidden bg-slate-950 ${surfaceAnimClass}`}>
      <FullPageModalBackdrop modalId="party" />
      <div className="relative z-10 h-[100dvh] w-full flex flex-col">
        <div
          ref={modalCardRef}
          className="w-full h-[100dvh] flex flex-col min-h-0 overflow-hidden relative"
        >

        {/* Sticky Compact Header Bar */}
        <header className="flex items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-3 border-b border-white/10 bg-[#08130f]/95 backdrop-blur-md z-30 shrink-0">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="no-mobile-clamp text-sm sm:text-lg font-heading font-extrabold text-white tracking-tight whitespace-normal break-words leading-snug">
                  {hasJoinedActiveSession && session ? session.name : 'Find My Party'}
                </h2>
                {hasJoinedActiveSession && session && (
                  <span className="text-[10px] font-mono font-bold text-emerald-400 shrink-0">
                    {session.code}
                  </span>
                )}
              </div>
              {!hasJoinedActiveSession ? (
                <p className="no-mobile-clamp text-[11px] sm:text-xs text-stone-400 whitespace-normal break-words leading-snug mt-0.5">
                  {language === 'bm'
                    ? 'Penjejakan GPS masa nyata dengan pin khas & radio PTT langsung'
                    : 'Real-time GPS tracking with designated pins & live PTT radio'}
                </p>
              ) : (
                <p className="text-[10px] font-mono text-stone-400 whitespace-normal break-words leading-snug mt-0.5">
                  {designatedMembers.length}{' '}
                  {language === 'bm'
                    ? 'ahli'
                    : designatedMembers.length === 1
                    ? 'member'
                    : 'members'}{' '}
                  · ~{remainingHours}{language === 'bm' ? 'j baki' : 'h left'}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ModulePwaControls
              moduleName="party"
              language={language}
              onNavigateMainPage={onNavigateMainPage}
            />
            {/* High-visibility "Locate Me" button (shown only when inside active beacon map view) */}
            {hasJoinedActiveSession && (
              <button
                type="button"
                onClick={handleLocateMe}
                disabled={locatingUser}
                className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title="Locate my exact position on map"
              >
                {locatingUser ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 text-emerald-100" />
                )}
                <span className="hidden xs:inline">
                  {language === 'bm' ? 'Kesan Saya' : 'Locate Me'}
                </span>
              </button>
            )}

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Locate Me Floating Notification Toast */}
        {locateToast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-emerald-950/95 border border-emerald-400 text-emerald-200 text-xs px-4 py-2 rounded-full shadow-2xl flex items-center gap-2 pointer-events-none">
            <span>{locateToast}</span>
          </div>
        )}

        {/* GPS Error alert if any */}
        {gpsError && (
          <div className="mx-3 mt-1.5 p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="truncate">{gpsError}</span>
          </div>
        )}

        {/* Content Body: Setup View is scrollable; Active Party View is zero-scroll split flex */}
        <div
          className={
            hasJoinedActiveSession
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-6 py-4 pb-24 sm:pb-8 space-y-4 touch-pan-y'
          }
          style={!hasJoinedActiveSession ? { WebkitOverflowScrolling: 'touch' } : undefined}
        >
        {/* Joining / Loading State for Invitation Links */}
        {(invitationCode || (loading && !session)) ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-6">
            <div className="relative">
              <div className="w-20 h-20 rounded-full border-4 border-emerald-500/20 border-t-emerald-500 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Radio className="w-8 h-8 text-emerald-400 animate-pulse" />
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-black text-white font-heading">
                {language === 'bm' ? 'Menyertai Kumpulan...' : 'Joining Group Beacon...'}
              </h3>
              <p className="text-sm text-stone-400 max-w-xs mx-auto">
                {language === 'bm' 
                  ? 'Menyambung ke pangkalan data suar live Cameron Highlands. Sila tunggu sebentar.'
                  : 'Connecting to live Cameron Highlands beacon database. Please wait a moment.'}
              </p>
            </div>
            {errorMsg && (
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs max-w-sm">
                <AlertTriangle className="w-5 h-5 mx-auto mb-2 text-rose-400" />
                <p>{errorMsg}</p>
                <button 
                  onClick={() => {
                    setInvitationCode(null);
                    setEntryMode('join');
                    setErrorMsg(null);
                    setLoading(false);
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-rose-600 text-white font-bold"
                >
                  {language === 'bm' ? 'Cuba Sertai Secara Manual' : 'Try Manual Join'}
                </button>
              </div>
            )}
          </div>
        ) : (!session || (session && (!session.members || !session.members[memberId]))) ? (
            <div className="max-w-xl mx-auto space-y-5 py-1">
              {/* Profile Card: Display Name & Designated Pin Color */}
              <div className="p-4 sm:p-5 rounded-2xl bg-stone-800/80 border border-white/10 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{language === 'bm' ? 'Identiti Pin Anda' : 'Your Designated Pin'}</span>
                  </div>
                  {myCoords && (
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      GPS Active (±{myCoords.accuracy}m)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1">
                      {language === 'bm' ? 'Nama Anda / Panggilan' : 'Your Display Name'}
                    </label>
                    <input
                      type="text"
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      placeholder={language === 'bm' ? 'Cth: Putri, Hazry, Ibu' : 'e.g., Sarah, Putri, Dad'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/15 text-stone-100 placeholder:text-stone-500 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      {language === 'bm' ? 'Warna Pin Pilihan Anda' : 'Designated Pin Color'}
                    </label>
                    <div className="flex items-center gap-2.5 pt-0.5">
                      {AVATAR_COLORS.map((col) => (
                        <button
                          key={col.value}
                          type="button"
                          onClick={() => setAvatarColor(col.value)}
                          className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
                            avatarColor === col.value
                              ? 'scale-110 border-white ring-2 ' + col.ring
                              : 'border-transparent opacity-75 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: col.value }}
                          title={col.name}
                        >
                          {avatarColor === col.value && <Check className="w-4 h-4 text-white stroke-[3]" />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Clear Option Switcher Tabs: CREATE BEACON vs JOIN BEACON */}
              <div className="grid grid-cols-2 p-1.5 rounded-2xl bg-stone-950 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('create');
                    setErrorMsg(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    entryMode === 'create'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-950/60'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>{language === 'bm' ? 'Cipta Suar Baharu' : 'Create Beacon'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('join');
                    setErrorMsg(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    entryMode === 'join'
                      ? 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-lg shadow-sky-950/60'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{language === 'bm' ? 'Sertai Suar Kumpulan' : 'Join Beacon'}</span>
                </button>
              </div>

              {/* Error Alert */}
              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* MODE A: CREATE BEACON */}
              {entryMode === 'create' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-stone-850 to-stone-900 border border-emerald-500/30 space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span>{language === 'bm' ? 'Cipta Suar Lawatan Cameron Highlands' : 'Create Live Group Beacon'}</span>
                    </h3>
                    <p className="text-xs text-stone-300">
                      {language === 'bm'
                        ? 'Jana kod suar persendirian untuk dikongsi dengan rakan perjalanan anda.'
                        : 'Generate a private invite code to broadcast designated pins with your companions.'}
                    </p>
                  </div>

                  {/* Auto-Generated Code Preview */}
                  <div className="p-3 rounded-xl bg-stone-950 border border-emerald-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono uppercase text-emerald-400 font-bold flex items-center gap-1">
                        <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                        <span>{language === 'bm' ? 'Kod Suar Dijana:' : 'Designated Session Code:'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreGeneratedCode(generateBeaconCode())}
                        className="px-2 py-0.5 rounded-md bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-emerald-300 border border-white/10 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Generate different code"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>{language === 'bm' ? 'Jana Lain' : 'Regenerate'}</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-mono font-black text-emerald-300 tracking-wider px-3 py-1.5 rounded-lg bg-stone-900 border border-emerald-500/40 select-all">
                        {preGeneratedCode}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(preGeneratedCode);
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 2000);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedCode ? (language === 'bm' ? 'Disalin' : 'Copied') : (language === 'bm' ? 'Salin' : 'Copy')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowQrModal(true)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-400 mb-1">
                      {language === 'bm' ? 'Nama Kumpulan / Lawatan' : 'Trip / Group Name'}
                    </label>
                    <input
                      type="text"
                      value={newSessionName}
                      onChange={(e) => setNewSessionName(e.target.value)}
                      placeholder="e.g. Kea Farm & Night Market Walk"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-400 mb-1">
                      {language === 'bm' ? 'Tempoh Hayat Sesi' : 'Session Duration'}
                    </label>
                    <select
                      value={expiryHours}
                      onChange={(e) => setExpiryHours(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-white/10 text-xs text-stone-100 focus:outline-none focus:border-emerald-500 font-mono cursor-pointer"
                    >
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                        <option key={h} value={h}>
                          {h} {h === 1 ? (language === 'bm' ? 'Jam' : 'Hour') : (language === 'bm' ? 'Jam' : 'Hours')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleCreateSession}
                    disabled={loading}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-xl shadow-emerald-950/60 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Radio className="w-4 h-4" />}
                    <span>{language === 'bm' ? 'Mula Suar Kumpulan' : 'Start Group Beacon'}</span>
                  </button>
                </div>
              )}

              {/* MODE B: JOIN BEACON */}
              {entryMode === 'join' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-stone-850 to-stone-900 border border-sky-500/30 space-y-4">
                  {/* Quick Join Invitation Card if session was loaded from invite link */}
                  {session && (!session.members || !session.members[memberId]) && (
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/90 via-teal-950/80 to-stone-900 border-2 border-emerald-400/50 shadow-xl space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                      <div className="flex items-center gap-2">
                        <span className="flex h-2.5 w-2.5 relative">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                        </span>
                        <span className="text-[11px] font-mono font-extrabold text-emerald-300 uppercase tracking-wider">
                          {language === 'bm' ? 'Jemputan Suar Dikesan' : 'Party Invitation Detected'}
                        </span>
                      </div>
                      <div>
                        <h4 className="text-base font-extrabold text-white">{session.name}</h4>
                        <p className="text-xs text-stone-300">
                          {language === 'bm'
                            ? `Dihoskan oleh ${session.createdByName || 'Ketua Kumpulan'} (Kod: ${session.code}). Tekan butang di bawah untuk menyertai secara terus.`
                            : `Hosted by ${session.createdByName || 'Group Host'} (Code: ${session.code}). Tap below to join with your designated pin.`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoinSession()}
                        disabled={loading}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm shadow-xl flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
                      >
                        {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                        <span>{language === 'bm' ? 'Sertai Suar Kumpulan Sekarang' : 'Join Group Beacon Now'}</span>
                      </button>
                    </div>
                  )}

                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-stone-100 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-sky-400" />
                      <span>{language === 'bm' ? 'Sertai Suar Kumpulan Sedia Ada' : 'Join Existing Beacon'}</span>
                    </h3>
                    <p className="text-xs text-stone-300">
                      {language === 'bm'
                        ? 'Masukkan kod jemputan daripada rakan untuk menyegerakkan designated pin anda pada peta live.'
                        : 'Enter the invite code from your group leader to join with your designated pin.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-400 mb-1.5">
                      {language === 'bm' ? 'Kod Jemputan Sesi' : 'Session Invite Code'}
                    </label>
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder="e.g. CAMGO-TRIP-123"
                      className="w-full px-4 py-3 rounded-xl bg-stone-900 border border-white/15 text-sm font-mono uppercase tracking-wider text-stone-100 placeholder:text-stone-600 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="p-3 rounded-xl bg-stone-900/60 border border-white/5 text-xs text-stone-300 flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      {language === 'bm'
                        ? 'Lokasi anda disegerakkan secara langsung dengan ahli kumpulan. Anda boleh matikan perkongsian pada bila-bila masa.'
                        : 'Your real GPS pin will be broadcast only to verified companions in this session. You can stop sharing anytime.'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleJoinSession()}
                    disabled={loading || !joinCodeInput.trim()}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-sm shadow-xl shadow-sky-950/60 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                    <span>{language === 'bm' ? 'Sertai Suar Kumpulan' : 'Join Group Beacon'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* ACTIVE SESSION VIEW: Zero-Scroll Above-the-Fold Split Layout */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {isSharing && (
                <div className="px-3 sm:px-5 pt-2 shrink-0">
                  <MobileTrackingHelperBanner
                    language={language}
                    gpsStatus={partyGpsStatus}
                    errorCode={partyGpsErrorCode}
                    errorMessage={partyGpsErrorMessage}
                    lastFixAt={partyLastFixAt}
                    wakeLockSupported={partyWakeLockSupported}
                    wakeLockActive={partyWakeLockActive}
                    keepAwakeEnabled={partyKeepAwakeEnabled}
                    onToggleKeepAwake={setPartyKeepAwakeEnabled}
                    onRetryGps={forceRefreshPartyGps}
                  />
                </div>
              )}
              {/* Compact Session Action Strip & 4-Tab Bar */}
              <div className="px-3 sm:px-5 py-1.5 bg-stone-900 border-b border-white/10 flex flex-col gap-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(session.code);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                      }}
                      className="px-2 py-1 rounded-lg bg-stone-950 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-xs flex items-center gap-1 cursor-pointer"
                      title="Copy invite code"
                    >
                      <span>{session.code}</span>
                      {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQrModal(true)}
                      className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-white/10 cursor-pointer"
                      title="Show QR Invite"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleToggleSharing}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border cursor-pointer ${
                        isSharing
                          ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                          : 'bg-stone-800 border-white/10 text-stone-400'
                      }`}
                    >
                      {isSharing ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      <span>{isSharing ? 'GPS On' : 'Paused'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchToCreate}
                      className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 border border-white/10 text-[11px] font-semibold cursor-pointer"
                    >
                      {language === 'bm' ? 'Baharu' : 'New'}
                    </button>
                    <button
                      type="button"
                      onClick={handleLeaveSession}
                      className="px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900 text-rose-300 border border-rose-500/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>{language === 'bm' ? 'Keluar' : 'Leave'}</span>
                    </button>
                  </div>
                </div>

                {/* Single-row Tab Switcher (Map primary; PTT stays permanently docked below) */}
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('map')}
                    className={`min-h-[36px] px-2 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                      activeTab === 'map'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-800/70 text-stone-300 hover:text-white'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'bm' ? 'Peta' : 'Live Map'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('compass')}
                    className={`min-h-[36px] px-2 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                      activeTab === 'compass'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-800/70 text-stone-300 hover:text-white'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'bm' ? 'Kompas' : 'Compass'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('members')}
                    className={`min-h-[36px] px-2 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                      activeTab === 'members'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-800/70 text-stone-300 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {language === 'bm' ? 'Ahli' : 'Pins'} ({designatedMembers.length})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className={`min-h-[36px] px-2 py-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                      activeTab === 'chat'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-800/70 text-stone-300 hover:text-white'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'bm' ? 'Sembang' : 'Chat'}</span>
                    {session?.messages && session.messages.length > 0 && (
                      <span className="px-1 rounded bg-emerald-400 text-stone-950 text-[9px] font-mono font-bold">
                        {session.messages.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* One-Tap Status Ping Row (I'm OK, Heading to Meetup, Delayed, Need Help / 3s Hold SOS) */}
              <PartyStatusPingBar
                language={language}
                activePingType={session?.members?.[memberId]?.statusPing?.type}
                pendingOfflineCount={pendingOfflinePings}
                onSendPing={(type) => void handleSendStatusPing(type)}
                onTriggerNeedHelp={() => {
                  setSosInitialTriggered(false);
                  setShowSosSheet(true);
                }}
                onHoldSosComplete={() => {
                  setSosInitialTriggered(true);
                  setShowSosSheet(true);
                }}
              />

              {strayAlert && (
                <SeparationAlertBanner
                  memberName={strayAlert.member.name}
                  distanceMeters={strayAlert.dist}
                  language={language}
                  onLocate={() => {
                    setActiveTab('map');
                    if (mapInstanceRef.current) {
                      try {
                        mapInstanceRef.current.flyTo([strayAlert.member.latitude, strayAlert.member.longitude], 17, { animate: true });
                      } catch {}
                    }
                    setSelectedCompanionId(strayAlert.member.id);
                    setTimeout(() => markersRef.current[strayAlert.member.id]?.openPopup(), 450);
                  }}
                  onDismiss={() =>
                    setDismissedStrayIds((prev) => new Set(prev).add(strayAlert.member.id))
                  }
                />
              )}

              {isPickingMeetupOnMap && (
                <div className="mx-3 mt-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 border border-indigo-300 text-white text-xs font-bold flex items-center justify-between gap-2 shrink-0">
                  <span className="truncate flex items-center gap-1.5">
                    <Flag className="w-3.5 h-3.5 shrink-0" />
                    {language === 'bm' ? 'Ketik di peta untuk Titik Temu' : 'Tap map to place Meetup Pin'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPickingMeetupOnMap(false)}
                    className="px-2 py-0.5 rounded bg-white/20 text-[11px] font-bold cursor-pointer shrink-0"
                  >
                    {language === 'bm' ? 'Batal' : 'Cancel'}
                  </button>
                </div>
              )}

              {memberJoinBanner && (
                <div className="mx-3 mt-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 border border-emerald-400/60 text-white shadow flex items-center justify-between gap-2 shrink-0 text-xs font-bold">
                  <span className="truncate">
                    {language === 'bm'
                      ? `${memberJoinBanner.joinedNames.join(', ')} menyertai (${memberJoinBanner.totalCount} ahli)`
                      : `${memberJoinBanner.joinedNames.join(', ')} joined (${memberJoinBanner.totalCount} active)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMemberJoinBanner(null)}
                    className="p-0.5 rounded hover:bg-white/15 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {chatPopupBanner && activeTab !== 'chat' && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setChatPopupBanner(null);
                    setActiveTab('chat');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setChatPopupBanner(null);
                      setActiveTab('chat');
                    }
                  }}
                  className="mx-3 mt-1.5 px-3 py-1.5 rounded-xl bg-stone-950 border border-emerald-400/70 text-white shadow flex items-center justify-between gap-2 cursor-pointer shrink-0 text-xs"
                >
                  <span className="truncate">
                    <strong className="text-emerald-300">{chatPopupBanner.senderName}:</strong> {chatPopupBanner.text}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setChatPopupBanner(null);
                    }}
                    className="p-0.5 rounded hover:bg-white/10 text-stone-300 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {session?.assembleRequest?.active && (
                <div className="mx-3 mt-1.5 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/70 text-amber-100 shadow flex items-center justify-between gap-2 shrink-0 text-xs font-bold">
                  <div className="flex items-center gap-2 min-w-0">
                    <Radio className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
                    <span className="truncate">
                      {isMeCreator
                        ? language === 'bm'
                          ? `Berkumpul Aktif · Garis menuju ke suar anda (${designatedMembers.filter((m) => m.id !== creatorId && m.isSharing !== false).length} ahli)`
                          : `Assemble Active · Converging ${designatedMembers.filter((m) => m.id !== creatorId && m.isSharing !== false).length} member(s) to your beacon`
                        : language === 'bm'
                          ? `Datang ke Hos · ${creatorName} memanggil kumpulan berkumpul`
                          : `Come to Host · ${creatorName} triggered Assemble! Follow line to host`}
                    </span>
                  </div>
                  {isMeCreator ? (
                    <button
                      type="button"
                      onClick={handleToggleAssemble}
                      disabled={togglingAssemble}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] cursor-pointer shrink-0"
                    >
                      {language === 'bm' ? 'Tamat' : 'Stop'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleNavigateToHost('google')}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-black text-[11px] cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>{language === 'bm' ? 'Pergi' : 'Go'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Middle Flex-1 Container: Full-Height Map above the permanently docked PTT bar */}
              <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
                {/* TAB 1: LIVE MAP WITH DESIGNATED PINS */}
                <div className={activeTab === 'map' ? 'flex-1 min-h-0 w-full relative' : 'hidden'}>
                  <div
                    ref={mapContainerRef}
                    className="w-full h-full relative z-10"
                  />

                  {/* Top-Right Quick Map Controls (Assemble, Fit Route, Fullscreen) Overlaid cleanly on Map */}
                  <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5 flex-wrap justify-end max-w-[75%]">
                    {isMeCreator && (
                      <button
                        type="button"
                        onClick={handleToggleAssemble}
                        disabled={togglingAssemble}
                        className={`min-h-[34px] px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer text-xs font-black shadow-lg active:scale-95 transition-all border ${
                          session?.assembleRequest?.active
                            ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 border-amber-200 ring-2 ring-amber-300/60'
                            : 'bg-amber-500/95 hover:bg-amber-400 text-stone-950 border-amber-300/70'
                        }`}
                        title="Assemble — Come to Me"
                      >
                        <Radio className={`w-3.5 h-3.5 shrink-0 ${session?.assembleRequest?.active ? 'animate-ping' : ''}`} />
                        <span>
                          {session?.assembleRequest?.active
                            ? language === 'bm'
                              ? 'Batal Berkumpul'
                              : 'Cancel Assemble'
                            : language === 'bm'
                              ? 'Berkumpul'
                              : 'Assemble'}
                        </span>
                      </button>
                    )}
                    {!isMeCreator && creatorMember && (
                      <button
                        type="button"
                        onClick={handleShowRouteToHost}
                        className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-stone-950/90 hover:bg-stone-800 text-teal-300 border border-teal-500/40 flex items-center gap-1 cursor-pointer text-xs font-bold shadow-lg active:scale-95 transition-all"
                      >
                        <Route className="w-3.5 h-3.5 shrink-0" />
                        <span>{language === 'bm' ? 'Laluan' : 'Fit Route'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPendingMeetupMapCoords(null);
                        setShowMeetupEditor(true);
                      }}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-indigo-600/95 hover:bg-indigo-500 text-white border border-indigo-300/50 flex items-center gap-1 cursor-pointer text-xs font-bold shadow-lg active:scale-95 transition-all"
                      title={language === 'bm' ? 'Titik Temu (Rally)' : 'Set Meetup Pin'}
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xs:inline">{language === 'bm' ? 'Temu' : 'Meetup'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowLiveMapModal(true)}
                      className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-stone-950/90 hover:bg-stone-800 text-stone-100 border border-white/20 flex items-center gap-1 cursor-pointer text-xs font-bold shadow-lg active:scale-95 transition-all"
                    >
                      <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{language === 'bm' ? 'Skrin Penuh' : 'Fullscreen'}</span>
                    </button>
                  </div>

                  {/* Dynamic Meetup Pin (Rally Point) Floating Card */}
                  {session?.meetupPin && (
                    <MeetupPinFloatingCard
                      meetupPin={session.meetupPin}
                      language={language}
                      onEdit={() => {
                        setPendingMeetupMapCoords(null);
                        setShowMeetupEditor(true);
                      }}
                      onFocusPin={() => {
                        if (mapInstanceRef.current && session.meetupPin) {
                          try {
                            mapInstanceRef.current.flyTo([session.meetupPin.lat, session.meetupPin.lng], 17, { animate: true });
                          } catch {}
                          meetupMarkerRef.current?.openPopup();
                        }
                      }}
                    />
                  )}

                  {/* Compact Overlaid Host Distance & Navigation Bar inside bottom of Map */}
                  {!isMeCreator && creatorMember && (
                    <div className="absolute bottom-2 left-2 right-12 z-[400] pointer-events-none">
                      <div className="bg-stone-950/92 backdrop-blur-md border border-emerald-500/40 rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shadow-2xl pointer-events-auto max-w-md">
                        <div className="min-w-0 leading-tight">
                          <div className="text-[11px] font-bold text-white truncate">
                            Host · {creatorName}
                          </div>
                          <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1.5 tabular-nums">
                            {hostDistanceMeters !== null && <span>{formatDistance(hostDistanceMeters)}</span>}
                            {hostCardinal && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{hostCardinal} ({hostBearingDegrees}°)</span>
                              </>
                            )}
                            {routeEtaInfo && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300">{routeEtaInfo.durationText}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setRouteTravelMode(routeTravelMode === 'walking' ? 'driving' : 'walking')}
                            className="min-h-[34px] px-2 rounded-lg bg-stone-800 text-stone-200 border border-white/10 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                            title="Switch Walk / Drive"
                          >
                            {routeTravelMode === 'walking' ? <Footprints className="w-3.5 h-3.5 text-emerald-400" /> : <Car className="w-3.5 h-3.5 text-sky-400" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleNavigateToHost('google')}
                            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            <span>Maps</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {activeTab !== 'map' && (
                  <div
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 py-3 space-y-3 touch-pan-y"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                  >

              {/* TAB 2: COMPASS & DISTANCE */}
              {activeTab === 'compass' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-stone-850 border border-white/10 space-y-4">
                  {selectedCompanion ? (
                    <div className="text-center space-y-4">
                      <div className="space-y-1">
                        <span className="text-xs font-mono text-emerald-400 uppercase tracking-wider">
                          {language === 'bm' ? 'Menjejak Ahli' : 'Tracking Companion'}
                        </span>
                        <h4 className="text-lg font-extrabold text-white">{selectedCompanion.name}</h4>
                        <p className="text-xs text-stone-400">{selectedCompanion.nearestLandmark || 'Cameron Highlands'}</p>
                      </div>

                      {/* Compass Circle */}
                      <div className="relative w-44 h-44 mx-auto rounded-full border-4 border-stone-700 bg-stone-900 flex items-center justify-center shadow-2xl">
                        <div
                          className="absolute inset-2 flex items-center justify-center transition-transform duration-500"
                          style={{ transform: `rotate(${liveBearingDegrees}deg)` }}
                        >
                          <div className="w-2 h-20 bg-gradient-to-t from-transparent via-rose-500 to-rose-400 rounded-full shadow-lg shadow-rose-500/50" />
                        </div>
                        <div className="z-10 text-center">
                          <span className="text-2xl font-black font-mono text-white">{liveCardinal}</span>
                          <span className="block text-[11px] font-mono text-stone-400">{liveBearingDegrees}°</span>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-stone-900/80 border border-white/10 max-w-xs mx-auto">
                        <span className="text-xs text-stone-400 block">{language === 'bm' ? 'Jarak Langsung' : 'Straight-Line Distance'}</span>
                        <span className="text-xl font-mono font-black text-emerald-400">{formatDistance(liveDistanceMeters)}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-stone-400 space-y-2">
                      <Users className="w-8 h-8 text-stone-600 mx-auto" />
                      <p>
                        {language === 'bm'
                          ? 'Tiada rakan lain dalam sesi ini lagi. Kongsi kod sesi untuk memulakan penjejakan kompas.'
                          : 'No other companions have joined this session yet. Share your session code to track distances.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: DESIGNATED PINS LIST */}
              {activeTab === 'members' && (
                <div className="space-y-3">
                  {/* Leader Separation Geofence ("Stray Alert") Toggle */}
                  <SeparationRadiusControl
                    value={session?.separationRadiusMeters}
                    isLeader={isMeCreator}
                    language={language}
                    onChange={(r) => void handleChangeSeparationRadius(r)}
                  />

                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-stone-950/60 border border-white/10 text-xs text-stone-300">
                    <div className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        {language === 'bm'
                          ? 'Setiap ahli mempunyai pin unik dengan status bateri & GPS.'
                          : 'Unique designated pins with live last-seen, battery & accuracy.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingMeetupMapCoords(null);
                        setShowMeetupEditor(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Flag className="w-3 h-3" />
                      <span>{language === 'bm' ? 'Temu' : 'Meetup'}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {designatedMembers.map((member, index) => {
                      const isMe = member.id === memberId;
                      const pinNumber = index + 1;
                      const pinColor = member.avatarColor || AVATAR_COLORS[index % AVATAR_COLORS.length].value;
                      const health = getMemberHealthStatus(member.updatedAt, language === 'bm');
                      const pingMeta = member.statusPing ? getStatusPingMeta(member.statusPing.type, language === 'bm') : null;
                      const effectiveAcc = isMe && myCoords?.accuracy ? Math.round(myCoords.accuracy) : member.accuracy ? Math.round(member.accuracy) : null;
                      const healthPillClass =
                        health.tone === 'fresh'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                          : health.tone === 'stale'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                          : 'bg-slate-700/50 text-slate-300 border-slate-500/40';

                      return (
                        <div
                          key={member.id}
                          className="p-3 sm:p-3.5 rounded-xl bg-stone-800/80 border border-white/10 flex flex-col gap-2 shadow-md"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              {/* Designated Pin Badge */}
                              <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center font-black text-white text-xs shadow-md border-2 border-white/20 shrink-0"
                                style={{ backgroundColor: pinColor }}
                              >
                                #{pinNumber}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-sm text-stone-100">{member.name}</span>
                                  {isMe && (
                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                      You
                                    </span>
                                  )}
                                  {member.id === session?.createdBy && (
                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 font-bold">
                                      👑 Host
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-400 truncate">
                                  {member.nearestLandmark || 'Cameron Highlands'}
                                </p>
                                {pingMeta && (
                                  <div className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${pingMeta.badgeClass}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${pingMeta.dotColor}`} />
                                    <span className="truncate max-w-[160px]">{pingMeta.label}</span>
                                    {member.statusPing?.timestamp && (
                                      <span className="opacity-75 font-mono text-[9px]">· {formatTimeAgo(member.statusPing.timestamp)}</span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span className={`px-1.5 py-0.5 rounded-md border text-[9px] font-mono font-bold ${healthPillClass}`}>
                                {health.label}
                              </span>
                              <div className="flex items-center gap-1">
                                {effectiveAcc != null && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-stone-900 border border-white/10 text-[9px] font-mono text-stone-300">
                                    ±{effectiveAcc}m
                                  </span>
                                )}
                                {member.batteryLevel !== null && member.batteryLevel !== undefined && (
                                  <div
                                    className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border text-[9px] font-mono font-bold ${
                                      member.batteryLevel < 20
                                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
                                        : member.batteryLevel < 50
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    }`}
                                  >
                                    {member.batteryLevel < 20 ? (
                                      <AlertTriangle className="w-2.5 h-2.5" />
                                    ) : member.isCharging ? (
                                      <BatteryCharging className="w-2.5 h-2.5" />
                                    ) : (
                                      <Battery className="w-2.5 h-2.5" />
                                    )}
                                    <span>{Math.round(member.batteryLevel)}%</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-white/5">
                            {!isMe && member.id === session?.createdBy && (
                              <button
                                type="button"
                                onClick={() => handleNavigateToHost('google')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                                title="Navigate to Host in Google Maps"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>{language === 'bm' ? 'Pandu Arah' : 'Navigate'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCompanionId(member.id);
                                setActiveTab('map');
                                setTimeout(() => {
                                  if (mapInstanceRef.current) {
                                    mapInstanceRef.current.setView([member.latitude, member.longitude], 17, { animate: true });
                                  }
                                  markersRef.current[member.id]?.openPopup();
                                }, 180);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 text-stone-200 text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Focus Pin
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: REAL-TIME GROUP BEACON CHAT */}
              {activeTab === 'chat' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-stone-950/80 border border-emerald-500/30 text-xs text-stone-300 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {language === 'bm'
                          ? `Sembang Kumpulan Suar (${session.code})`
                          : `Live Party Coordination Chat (${session.code})`}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-400 font-bold px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/30">
                      Real-time Sync Active
                    </span>
                  </div>

                  {/* Scrollable Chat Messages List */}
                  <div className="h-64 sm:h-72 overflow-y-auto p-3 rounded-2xl bg-stone-950/90 border border-white/10 space-y-3 shadow-inner">
                    {(!session.messages || session.messages.length === 0) ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-2">
                        <MessageSquare className="w-8 h-8 text-stone-600" />
                        <p className="text-xs font-medium text-stone-400">
                          {language === 'bm'
                            ? 'Belum ada mesej. Hantar mesej pertama untuk berkoordinasi dengan rakan suar anda!'
                            : 'No messages yet. Send the first message to coordinate with your party companions!'}
                        </p>
                      </div>
                    ) : (
                      session.messages.map((msg) => {
                        const isMe = msg.senderId === memberId;
                        const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1`}
                          >
                            <div className="flex items-center gap-1.5 text-[10px] text-stone-400">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: msg.senderColor || '#10b981' }}
                              />
                              <span className="font-bold text-stone-200">
                                {isMe ? (language === 'bm' ? 'Anda' : 'You') : msg.senderName}
                              </span>
                              <span>•</span>
                              <span className="font-mono text-stone-500">{timeStr}</span>
                            </div>

                            <div
                              className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-xs leading-relaxed shadow-md ${
                                isMe
                                  ? 'bg-emerald-600 text-white rounded-tr-none'
                                  : 'bg-stone-850 text-stone-100 border border-white/10 rounded-tl-none'
                              }`}
                            >
                              {/* Attached Image if present */}
                              {safeSrc(msg.imageUrl) && (
                                <div className="mb-2 rounded-xl overflow-hidden border border-white/10 max-h-72">
                                  <img
                                    src={safeSrc(msg.imageUrl)}
                                    alt="Attachment"
                                    className="w-full h-full object-cover cursor-pointer hover:scale-[1.02] transition-transform"
                                    onClick={() => openSafeExternalUrl(safeSrc(msg.imageUrl))}
                                  />
                                </div>
                              )}

                              {/* Audio Attachment / Walkie-Talkie Voice Message if present */}
                              {safeSrc(msg.audioUrl || (msg as any).audioDataUrl) && (
                                <div className="mb-2 flex items-center gap-2">
                                  <audio controls className="h-8 w-48 sm:w-60">
                                    <source src={safeSrc(msg.audioUrl || (msg as any).audioDataUrl)} type="audio/webm" />
                                    Your browser does not support the audio element.
                                  </audio>
                                </div>
                              )}

                              {/* Attached File if present */}
                              {msg.attachment && (
                                <div className="mb-2 p-2 rounded-lg bg-stone-950/50 border border-white/10 flex items-center gap-2 text-[10px] text-stone-300">
                                  <div className="p-1.5 rounded-lg bg-stone-800">
                                    <Paperclip className="w-3 h-3" />
                                  </div>
                                  <div className="truncate">
                                    <span className="block font-bold truncate">{msg.attachment.name}</span>
                                    <span>{msg.attachment.size}</span>
                                  </div>
                                  {safeExternalUrl(msg.attachment.url) && (
                                    <a href={safeExternalUrl(msg.attachment.url)} target="_blank" rel="noopener noreferrer" className="ml-auto p-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-400">
                                      <Download className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              )}
                              
                              {msg.text}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Message Input Box */}
                  <form onSubmit={handleSendChatMessage} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={chatInputText}
                      onChange={(e) => setChatInputText(e.target.value)}
                      placeholder={language === 'bm' ? 'Tulis mesej kumpulan...' : 'Type party message...'}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-stone-900 border border-white/15 focus:border-emerald-400 text-xs text-stone-100 outline-none transition-all placeholder-stone-500"
                    />
                    <button
                      type="submit"
                      disabled={!chatInputText.trim() || sendingChat}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-lg active:scale-95 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{language === 'bm' ? 'Hantar' : 'Send'}</span>
                    </button>
                  </form>
                </div>
              )}

                  </div>
                )}
              </div>

              {/* Permanently Docked PTT Radio Control Bar directly beneath map (avoid duplicate listener when Fullscreen LiveBeaconMapModal is open) */}
              {!showLiveMapModal && (
                <WalkieTalkieLive
                  variant="dockedBar"
                  session={session}
                  memberId={memberId}
                  memberName={memberName || (language === 'bm' ? 'Pengembara Cameron' : 'Highland Companion')}
                  avatarColor={avatarColor}
                  language={language}
                  onLiveSpeakerStateChange={setLiveRadioSpeakerBanner}
                />
              )}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* QR Code Preview Modal */}
      {showQrModal && safeSrc(qrCodeDataUrl) && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setShowQrModal(false);
          }}
        >
          <div
            className="p-5 rounded-3xl bg-stone-900 border border-emerald-500/40 text-center space-y-4 max-w-sm w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <span className="text-xs font-mono font-bold text-emerald-400 uppercase">
                {language === 'bm' ? 'Imbas QR Suar' : 'Beacon QR Code'}
              </span>
              <button
                onClick={() => setShowQrModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-white rounded-2xl inline-block shadow-inner">
              <img src={safeSrc(qrCodeDataUrl)} alt="Beacon QR Code" className="w-60 h-60 mx-auto" />
            </div>

            <p className="text-xs text-stone-400 font-mono">Code: {session?.code || preGeneratedCode}</p>
          </div>
        </div>
      )}

      {/* Fullscreen Live Beacon Map Modal */}
      {showLiveMapModal && (
        <LiveBeaconMapModal
          isOpen={showLiveMapModal}
          onClose={handleLeaveSession}
          session={session}
          myCoords={myCoords}
          memberId={memberId}
          memberName={memberName || 'You'}
          avatarColor={avatarColor}
          batteryLevel={batteryLevel}
          batteryCharging={batteryCharging}
          language={language}
          onSessionLocalPatch={handleSessionLocalPatch}
        />
      )}

      {/* Meetup Pin Editor Modal */}
      <MeetupPinEditorModal
        isOpen={showMeetupEditor}
        onClose={() => {
          setShowMeetupEditor(false);
          setPendingMeetupMapCoords(null);
        }}
        language={language}
        existingPin={session?.meetupPin}
        myCoords={myCoords}
        pendingMapCoords={pendingMeetupMapCoords}
        onStartPickOnMap={() => {
          setActiveTab('map');
          setIsPickingMeetupOnMap(true);
        }}
        onSave={(draft) => void handleSaveMeetupPin(draft)}
        onClear={() => void handleClearMeetupPin()}
      />

      {/* Hold-to-Trigger SOS + Offline SMS Fallback Sheet */}
      <PartyHoldSosSheet
        isOpen={showSosSheet}
        onClose={() => {
          setShowSosSheet(false);
          setSosInitialTriggered(false);
        }}
        language={language}
        sessionCode={session?.code}
        userName={memberName || 'CamGo Member'}
        myCoords={myCoords}
        batteryLevel={batteryLevel}
        initialTriggered={sosInitialTriggered}
        onBroadcastNeedHelp={async () => {
          const res = await handleSendStatusPing('need_help');
          return res || { synced: false, queued: true };
        }}
      />
    </div>
  );
};
