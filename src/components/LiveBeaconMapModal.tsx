import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  X,
  Crosshair,
  Maximize2,
  MapPin,
  Share2,
  QrCode,
  Copy,
  Check,
  Radio,
  Navigation,
  Compass,
  Battery,
  BatteryCharging,
  ShieldCheck,
  Users,
  Footprints,
  Car,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  Route,
  MessageSquare,
  Mic,
  Send,
  PlusCircle,
  Sparkles,
  LogOut,
  Flag,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Language, BeaconSession, BeaconMember, BeaconMeetupPin, PartyStatusPingType } from '../types';
import { safeSrc, openSafeExternalUrl } from '../utils/safeMedia';
import {
  calculateHaversineDistance,
  formatDistance,
  calculateBearing,
  getCompassCardinal,
  getNearestHighlandLandmark,
  isLocationStale,
  formatTimeAgo,
  getMemberHealthStatus,
  getStatusPingMeta,
  isRecentStatusPing,
  formatMeetupCountdown,
} from '../utils/beaconUtils';
import { WalkieTalkieLive } from './WalkieTalkieLive';
import { beaconService } from '../services/beaconService';
import { RouteOptimizer } from '../lib/ai/routeOptimizer';
import { FullPageModalBackdrop, useResolvedModalAnimation } from './ModalBackdropShell';
import { TelemetryMonitor } from '../lib/ai/telemetryMonitor';
import {
  PartyStatusPingBar,
  MeetupPinFloatingCard,
  MeetupPinEditorModal,
  SeparationAlertBanner,
  SeparationRadiusControl,
} from './PartyCoordinationBar';
import { PartyHoldSosSheet } from './PartyHoldSosSheet';

const aiRouteOptimizer = new RouteOptimizer();
const telemetryMonitor = new TelemetryMonitor();

interface LiveBeaconMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: BeaconSession | null;
  myCoords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    heading: number | null;
    speed: number | null;
    altitude: number | null;
  } | null;
  memberId: string;
  memberName: string;
  avatarColor: string;
  batteryLevel: number | null;
  batteryCharging?: boolean | null;
  language: Language;
  onSessionLocalPatch?: (patch: Partial<BeaconSession>) => void;
}

export const LiveBeaconMapModal: React.FC<LiveBeaconMapModalProps> = ({
  isOpen,
  onClose,
  session,
  myCoords,
  memberId,
  memberName,
  avatarColor,
  batteryLevel,
  batteryCharging = null,
  language,
  onSessionLocalPatch,
}) => {
  const { shouldRender, backdropAnimClass, surfaceAnimClass } = useResolvedModalAnimation(isOpen);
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
  const [togglingAssemble, setTogglingAssemble] = useState(false);

  // Party Safety & Coordination states
  const [showMeetupEditor, setShowMeetupEditor] = useState(false);
  const [isPickingMeetupOnMap, setIsPickingMeetupOnMap] = useState(false);
  const [pendingMeetupMapCoords, setPendingMeetupMapCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showSosSheet, setShowSosSheet] = useState(false);
  const [sosInitialTriggered, setSosInitialTriggered] = useState(false);
  const [pendingOfflinePings, setPendingOfflinePings] = useState(0);
  const [dismissedStrayIds, setDismissedStrayIds] = useState<Set<string>>(new Set());
  const [, setHealthTick] = useState(0);
  isPickingMeetupRef.current = isPickingMeetupOnMap;

  const [copiedCode, setCopiedCode] = useState(false);
  const [recenterToast, setRecenterToast] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [showQrPreview, setShowQrPreview] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'map' | 'compass' | 'members' | 'chat'>('map');
  const [chatInputText, setChatInputText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // AI & Anomaly States
  const [telemetryAnomaly, setTelemetryAnomaly] = useState<{ message: string; type: string; userId: string } | null>(null);
  const [predictiveEta, setPredictiveEta] = useState<number | null>(null);

  // Periodically refresh relative Last Seen timers
  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setHealthTick((t) => t + 1), 20000);
    return () => clearInterval(id);
  }, [isOpen]);

  // Refresh pending offline pings count & flush automatically on window.online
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
        setRecenterToast(
          language === 'bm'
            ? `${flushed} kemaskini status disegerakkan!`
            : `${flushed} queued status ping(s) synced!`
        );
        setTimeout(() => setRecenterToast(null), 3000);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [isOpen, session?.code, language]);

  // Proximity Alert State
  const [proximityLevel, setProximityLevel] = useState<'none' | 'near' | 'arrived'>('none');
  const [showProximityToast, setShowProximityToast] = useState<string | null>(null);

  // Exit Confirmation State
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  // New Member Joined Banner State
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

  const hasAutoCenteredRef = useRef(false);

  // Auto-center map on first valid GPS fix
  useEffect(() => {
    if (isOpen && myCoords && !hasAutoCenteredRef.current && mapInstanceRef.current) {
      hasAutoCenteredRef.current = true;
      mapInstanceRef.current.setView([myCoords.latitude, myCoords.longitude], 17, { animate: true });
    }
  }, [isOpen, myCoords]);

  const handleCloseWithConfirm = () => {
    setShowExitConfirm(true);
  };

  const handleConfirmLeave = () => {
    setShowExitConfirm(false);
    onClose();
  };

  // Auto-scroll chat and invalidate map size on tab switch
  useEffect(() => {
    if (activeTab === 'chat' && chatBottomRef.current) {
      chatBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
    if (activeTab === 'map' && mapInstanceRef.current) {
      const invalidate = () => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ animate: false });
        }
      };
      const raf = requestAnimationFrame(invalidate);
      const t1 = setTimeout(invalidate, 100);
      const t2 = setTimeout(invalidate, 280);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [activeTab, session?.messages?.length]);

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

  // Centralized member sync logic for map pins and member list
  const sortedMembers = React.useMemo(() => {
    if (!session) return [];
    const membersList = session.members ? Object.values(session.members) : [];
    const effectiveMembers = [...membersList];
    const selfFound = effectiveMembers.some((m) => m.id === memberId);
    
    if (!selfFound && myCoords) {
      effectiveMembers.push({
        id: memberId,
        name: memberName || 'You',
        avatarColor: avatarColor || '#10b981',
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

    return effectiveMembers.sort((a, b) => {
      if (a.id === session.createdBy) return -1;
      if (b.id === session.createdBy) return 1;
      return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
    });
  }, [session?.members, session?.createdBy, memberId, myCoords, memberName, avatarColor, batteryLevel]);

  const creatorId = session?.createdBy;
  const hostMember = React.useMemo(() => {
    if (!session?.members || !creatorId) return null;
    return session.members[creatorId] || Object.values(session.members)[0] || null;
  }, [session?.members, creatorId]);
  
  const isMeHost = memberId === creatorId;
  const hostName = session?.createdByName || hostMember?.name || 'Beacon Host';
  const myMember = sortedMembers.find((m) => m.id === memberId) || null;

  // Separation Geofence ("Stray Alert") calculation
  const strayAlert = React.useMemo(() => {
    const radius = session?.separationRadiusMeters;
    if (!radius || radius <= 0) return null;
    const anchor = session?.meetupPin
      ? { lat: session.meetupPin.lat, lng: session.meetupPin.lng }
      : hostMember
      ? { lat: hostMember.latitude, lng: hostMember.longitude }
      : null;
    if (!anchor) return null;

    const tenMinutesMs = 10 * 60 * 1000;
    let farthest: { member: BeaconMember; dist: number } | null = null;
    for (const m of sortedMembers) {
      if (m.id === session?.createdBy && !session?.meetupPin) continue;
      const fixMs = new Date(m.updatedAt).getTime();
      if (isNaN(fixMs) || Date.now() - fixMs > tenMinutesMs) continue;
      const d = calculateHaversineDistance(anchor.lat, anchor.lng, m.latitude, m.longitude);
      if (d > radius && !dismissedStrayIds.has(m.id)) {
        if (!farthest || d > farthest.dist) {
          farthest = { member: m, dist: d };
        }
      }
    }
    return farthest;
  }, [session?.separationRadiusMeters, session?.meetupPin, session?.createdBy, hostMember, sortedMembers, dismissedStrayIds]);

  // Detect new members joining the group and display live banner
  useEffect(() => {
    if (!isOpen || !session?.code) {
      prevMemberIdsRef.current = new Set();
      prevSessionCodeRef.current = null;
      return;
    }

    if (prevSessionCodeRef.current !== session.code) {
      prevSessionCodeRef.current = session.code;
      prevMemberIdsRef.current = new Set(sortedMembers.map((m) => m.id));
      return;
    }

    const currentIds = new Set(sortedMembers.map((m) => m.id));
    const newlyJoined = sortedMembers.filter((m) => !prevMemberIdsRef.current.has(m.id));

    if (newlyJoined.length > 0 && prevMemberIdsRef.current.size > 0) {
      setMemberJoinBanner({
        joinedNames: newlyJoined.map((m) => m.name || 'Companion'),
        totalCount: sortedMembers.length,
      });
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([40, 60, 40]);
      }
    }

    prevMemberIdsRef.current = currentIds;
  }, [isOpen, session?.code, sortedMembers]);

  useEffect(() => {
    if (!memberJoinBanner) return;
    const timer = setTimeout(() => setMemberJoinBanner(null), 8000);
    return () => clearTimeout(timer);
  }, [memberJoinBanner]);

  // Detect new incoming chat messages while on Live Map or non-chat tabs
  useEffect(() => {
    if (!isOpen || !session?.code) {
      seenChatMsgIdsRef.current = new Set();
      prevChatSessionCodeRef.current = null;
      setChatPopupBanner(null);
      return;
    }

    const msgs = Array.isArray(session.messages) ? session.messages : [];
    const getMsgKey = (m: any) => String(m?.id || `${m?.senderId}-${m?.timestamp}-${m?.text}`);

    // Seed existing messages on initial open/session change so history doesn't pop up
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
        if (activeTab !== 'chat' && m.senderId !== memberId) {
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
  }, [isOpen, session?.code, session?.messages, activeTab, memberId, language]);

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

  // Proximity Sensor Logic for 500m Radius Alert (checking all party members)
  const notifiedNearbyMembersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen || !myCoords || sortedMembers.length === 0) {
      if (proximityLevel !== 'none') setProximityLevel('none');
      return;
    }

    // Filter members within 500m radius (excluding self)
    const nearbyCompanions = sortedMembers.filter((m) => {
      if (m.id === memberId) return false;
      const dist = calculateHaversineDistance(
        myCoords.latitude,
        myCoords.longitude,
        m.latitude,
        m.longitude
      );
      return dist <= 500;
    });

    if (nearbyCompanions.length > 0) {
      let closest = nearbyCompanions[0];
      let minDist = calculateHaversineDistance(
        myCoords.latitude,
        myCoords.longitude,
        closest.latitude,
        closest.longitude
      );

      for (let i = 1; i < nearbyCompanions.length; i++) {
        const d = calculateHaversineDistance(
          myCoords.latitude,
          myCoords.longitude,
          nearbyCompanions[i].latitude,
          nearbyCompanions[i].longitude
        );
        if (d < minDist) {
          minDist = d;
          closest = nearbyCompanions[i];
        }
      }

      let newLevel: 'none' | 'near' | 'arrived' = 'none';
      if (minDist <= 30) newLevel = 'arrived';
      else if (minDist <= 500) newLevel = 'near';

      if (!notifiedNearbyMembersRef.current.has(closest.id)) {
        notifiedNearbyMembersRef.current.add(closest.id);
        setProximityLevel(newLevel);

        const formattedDist = formatDistance(minDist);
        const msg = language === 'bm'
          ? `📍 AMARAN PROKSIMITI: ${closest.name} berada berdekatan (${formattedDist})!`
          : `📍 PROXIMITY ALERT: ${closest.name} is within 500m radius (${formattedDist})!`;

        setShowProximityToast(msg);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([50, 100, 50]);
        }
        setTimeout(() => setShowProximityToast(null), 6000);
      }
    } else {
      if (proximityLevel !== 'none') {
        setProximityLevel('none');
      }
      notifiedNearbyMembersRef.current.clear();
    }
  }, [isOpen, myCoords?.latitude, myCoords?.longitude, sortedMembers, memberId, proximityLevel, language]);

  // Dynamic Route & Path overlay state
  const [routeTravelMode, setRouteTravelMode] = useState<'walking' | 'driving'>('walking');
  const [routePoints, setRoutePoints] = useState<[number, number][] | null>(null);
  const [routeEtaInfo, setRouteEtaInfo] = useState<{ distanceText: string; durationText: string } | null>(null);

  // Fetch dynamic walking or driving path geometry from OSRM
  useEffect(() => {
    const creatorId = session?.createdBy;
    const hostMember = session?.members && creatorId ? session.members[creatorId] : null;

    if (!isOpen || !myCoords || !hostMember || hostMember.id === memberId) {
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

        // Apply AI Predictive ETA Adjustment
        if (myCoords && hostMember) {
           aiRouteOptimizer.getPredictiveETA(
             [myCoords.latitude, myCoords.longitude],
             [hostMember.latitude, hostMember.longitude]
           ).then(val => setPredictiveEta(val));
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        console.warn('OSRM route fetch notice in map modal:', err);
        setRoutePoints([[myCoords.latitude, myCoords.longitude], [hostMember.latitude, hostMember.longitude]]);
        setRouteEtaInfo(null);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, myCoords?.latitude, myCoords?.longitude, session?.members, session?.createdBy, memberId, routeTravelMode]);

  // Generate QR code for this active session
  useEffect(() => {
    if (!session?.code) return;
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://camgo.app';
    const shareUrl = `${baseUrl}?beacon=${session.code}`;

    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 2,
      color: {
        dark: '#064e3b',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((err) => console.error('Failed to generate QR in map modal:', err));
  }, [session?.code]);

  // Initialize and tear down Leaflet Map
  useEffect(() => {
    if (!isOpen) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersRef.current = {};
        circlesRef.current = {};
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
      if (meetupMarkerRef.current) {
        meetupMarkerRef.current.remove();
        meetupMarkerRef.current = null;
      }
      if (geofenceCircleRef.current) {
        geofenceCircleRef.current.remove();
        geofenceCircleRef.current = null;
      }
      return;
    }

    // Modal is open, wait for container to be in DOM
    const timer = setTimeout(() => {
      const container = mapContainerRef.current;
      if (!container) return;

      // Clean up previous instance or stale DOM node tag if any
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch {
          // ignore
        }
        mapInstanceRef.current = null;
      }
      if ((container as any)._leaflet_id) {
        delete (container as any)._leaflet_id;
      }

      const initialLat = myCoords?.latitude || 4.5050; // Kea Farm default
      const initialLon = myCoords?.longitude || 101.4080;

      const map = L.map(container, {
        center: [initialLat, initialLon],
        zoom: 16,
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

      // Recalculate size once modal is rendered
      map.invalidateSize();
    }, 120);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize({ animate: false });
        }
      });
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(timer);
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      const container = mapContainerRef.current;
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch {
          // ignore
        }
        mapInstanceRef.current = null;
        markersRef.current = {};
        circlesRef.current = {};
      }
      if (container && (container as any)._leaflet_id) {
        delete (container as any)._leaflet_id;
      }
      if (navPolylineRef.current) {
        try {
          navPolylineRef.current.remove();
        } catch {
          // ignore
        }
        navPolylineRef.current = null;
      }
      assemblePolylinesRef.current.forEach((line) => {
        try { line.remove(); } catch {}
      });
      assemblePolylinesRef.current = [];
      if (assembleRingRef.current) {
        try { assembleRingRef.current.remove(); } catch {}
        assembleRingRef.current = null;
      }
      if (meetupMarkerRef.current) {
        try { meetupMarkerRef.current.remove(); } catch {}
        meetupMarkerRef.current = null;
      }
      if (geofenceCircleRef.current) {
        try { geofenceCircleRef.current.remove(); } catch {}
        geofenceCircleRef.current = null;
      }
    };
  }, [isOpen]);

  // Update map markers whenever session members or myCoords change
  useEffect(() => {
    if (!isOpen || !mapInstanceRef.current || !session) return;

    const map = mapInstanceRef.current;
    sortedMembers.forEach((member, index) => {
      const isMe = member.id === memberId;
      const isHost = member.id === session.createdBy;
      const pinNumber = index + 1;
      const stale = isLocationStale(member.updatedAt);
      const isActivelySharing = member.isSharing;
      const pinColor = member.avatarColor || '#10b981';
      const health = getMemberHealthStatus(member.updatedAt, language === 'bm');
      const pingMeta = member.statusPing ? getStatusPingMeta(member.statusPing.type, language === 'bm') : null;
      const recentPing = isRecentStatusPing(member.statusPing?.timestamp);
      const healthDotColor =
        health.tone === 'fresh' ? '#10b981' : health.tone === 'stale' ? '#f59e0b' : '#94a3b8';

      // Custom designated teardrop pin with number, status ping pulse & label
      const iconHtml = `
        <div class="relative flex flex-col items-center justify-center cursor-pointer group" style="transform: translate(-50%, -100%);">
          ${
            recentPing && pingMeta
              ? `<div class="absolute -bottom-1 w-12 h-12 rounded-full animate-ping opacity-75" style="background-color: ${pingMeta.hex};"></div>`
              : isActivelySharing && !stale
              ? `<div class="absolute -bottom-1 w-8 h-8 rounded-full animate-ping opacity-60" style="background-color: ${pinColor};"></div>`
              : ''
          }
          <div class="relative transition-transform duration-200 group-hover:scale-110 drop-shadow-xl">
            <svg width="40" height="48" viewBox="0 0 40 48" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M20 0C8.954 0 0 8.954 0 20C0 33.5 20 48 20 48C20 48 40 33.5 40 20C40 8.954 31.046 0 20 0Z" fill="${pinColor}" stroke="${recentPing && pingMeta ? pingMeta.hex : isHost ? '#fbbf24' : '#ffffff'}" stroke-width="${isHost || recentPing ? '3.5' : '2.5'}"/>
              <circle cx="20" cy="18" r="13" fill="#ffffff"/>
              <text x="20" y="22.5" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="${isHost ? '9' : '11'}" fill="${pinColor}">${isMe ? 'YOU' : isHost ? 'HOST' : '#' + pinNumber}</text>
            </svg>
          </div>
          <div class="mt-1 bg-stone-900/95 backdrop-blur-md px-2 py-0.5 rounded-md border ${isHost ? 'border-amber-400/60 ring-1 ring-amber-400/30' : 'border-white/20'} text-[10px] font-mono font-bold text-white whitespace-nowrap shadow-xl flex items-center gap-1.5 z-20">
            <span class="w-2 h-2 rounded-full" style="background-color: ${healthDotColor};"></span>
            <span class="max-w-[75px] truncate">${member.name}</span>
            ${pingMeta ? `<span class="px-1 rounded text-[9px]" style="background:${pingMeta.hex}33;color:#fff;">${pingMeta.shortLabel}</span>` : ''}
            ${member.batteryLevel != null && member.batteryLevel < 20 ? `<span class="text-rose-400 font-black">⚠${Math.round(member.batteryLevel)}%</span>` : ''}
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: iconHtml,
        className: 'custom-live-beacon-marker',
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

      // Upsert Marker
      if (markersRef.current[member.id]) {
        markersRef.current[member.id].setLatLng(latLng);
        markersRef.current[member.id].setIcon(customIcon);
        markersRef.current[member.id].bindPopup(popupHtml);
      } else {
        const marker = L.marker(latLng, { icon: customIcon }).addTo(map);
        marker.bindPopup(popupHtml);
        marker.on('click', () => {
          setSelectedMemberId(member.id);
          map.panTo(latLng);
        });
        markersRef.current[member.id] = marker;
      }

      // Upsert Accuracy Circle (semi-transparent ring even when stale so uncertainty is visible)
      if (member.accuracy && Number.isFinite(member.accuracy)) {
        const circleRadius = Math.max(10, Math.round(member.accuracy));
        if (circlesRef.current[member.id]) {
          circlesRef.current[member.id].setLatLng(latLng);
          circlesRef.current[member.id].setRadius(circleRadius);
        } else {
          const circle = L.circle(latLng, {
            radius: circleRadius,
            color: pinColor,
            fillColor: pinColor,
            fillOpacity: 0.14,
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
    const hostMember = sortedMembers.find((m) => m.id === session.createdBy);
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

    // Host "Assemble" ("Come to Me"): render converging lines from every active group member directly to Host beacon
    assemblePolylinesRef.current.forEach((line) => line.remove());
    assemblePolylinesRef.current = [];
    if (assembleRingRef.current) {
      assembleRingRef.current.remove();
      assembleRingRef.current = null;
    }

    const assembleActive = Boolean(session.assembleRequest?.active);
    if (
      map &&
      assembleActive &&
      hostMember &&
      Number.isFinite(hostMember.latitude) &&
      Number.isFinite(hostMember.longitude)
    ) {
      const hostLatLng: [number, number] = [hostMember.latitude, hostMember.longitude];
      assembleRingRef.current = L.circle(hostLatLng, {
        radius: 85,
        color: '#f59e0b',
        fillColor: '#fbbf24',
        fillOpacity: 0.18,
        weight: 2.5,
        dashArray: '5, 6',
      }).addTo(map);

      const convergeBoundsPoints: [number, number][] = [hostLatLng];
      sortedMembers.forEach((member) => {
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
            opacity: 0.95,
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

      const triggerKey = session.assembleRequest?.triggeredAt || 'active';
      if (assembleAutoFittedRef.current !== triggerKey && convergeBoundsPoints.length > 1) {
        assembleAutoFittedRef.current = triggerKey;
        try {
          map.fitBounds(L.latLngBounds(convergeBoundsPoints), { padding: [60, 60], maxZoom: 17 });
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
    if (session.meetupPin && Number.isFinite(session.meetupPin.lat) && Number.isFinite(session.meetupPin.lng)) {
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

    // Separation Geofence Boundary Circle (dashed amber ring around Meetup Pin or Leader)
    if (geofenceCircleRef.current) {
      geofenceCircleRef.current.remove();
      geofenceCircleRef.current = null;
    }
    const sepRadius = session.separationRadiusMeters;
    const fenceAnchor = session.meetupPin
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

    // Cleanup departed markers
    const currentMemberIds = new Set(sortedMembers.map((m) => m.id));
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

    // AI Telemetry Anomaly Monitoring
    sortedMembers.forEach(m => {
      telemetryMonitor.processPacket({
        userId: m.id,
        lat: m.latitude,
        lng: m.longitude,
        speed: m.speed || 0,
        timestamp: m.updatedAt
      }).then(anomaly => {
        if (anomaly && anomaly.userId !== memberId) {
          setTelemetryAnomaly({ message: anomaly.message, type: anomaly.type, userId: anomaly.userId });
        }
      });
    });
  }, [isOpen, session, myCoords, memberId, memberName, avatarColor, batteryLevel, routePoints, routeTravelMode, sortedMembers]);

  // Recenter / Locate Me directly on user's exact current GPS location
  const handleRecenter = () => {
    if ('geolocation' in navigator) {
      setRecenterToast(
        language === 'bm'
          ? 'Mengesan isyarat GPS peranti...'
          : 'Locating real GPS satellite fix...'
      );

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const accuracy = Math.round(pos.coords.accuracy);
          if (mapInstanceRef.current && typeof lat === 'number' && typeof lon === 'number' && !isNaN(lat) && !isNaN(lon) && isFinite(lat) && isFinite(lon)) {
            try {
              mapInstanceRef.current.invalidateSize();
              const size = mapInstanceRef.current.getSize();
              if (size && size.x > 0 && size.y > 0) {
                mapInstanceRef.current.flyTo([lat, lon], 17, { animate: true, duration: 0.8 });
              } else {
                mapInstanceRef.current.setView([lat, lon], 17);
              }
            } catch (_) {
              try { mapInstanceRef.current.setView([lat, lon], 17); } catch (e) {}
            }
          }
          setRecenterToast(
            language === 'bm'
              ? `Dipusatkan ke lokasi anda (±${accuracy}m)`
              : `Located & centered (±${accuracy}m)`
          );
          setTimeout(() => setRecenterToast(null), 3000);
        },
        () => {
          if (myCoords && mapInstanceRef.current && typeof myCoords.latitude === 'number' && typeof myCoords.longitude === 'number' && !isNaN(myCoords.latitude) && !isNaN(myCoords.longitude)) {
            try {
              mapInstanceRef.current.invalidateSize();
              const size = mapInstanceRef.current.getSize();
              if (size && size.x > 0 && size.y > 0) {
                mapInstanceRef.current.flyTo([myCoords.latitude, myCoords.longitude], 17, { animate: true, duration: 0.8 });
              } else {
                mapInstanceRef.current.setView([myCoords.latitude, myCoords.longitude], 17);
              }
            } catch (_) {
              try { mapInstanceRef.current.setView([myCoords.latitude, myCoords.longitude], 17); } catch (e) {}
            }
            setRecenterToast(
              language === 'bm'
                ? `Dipusatkan ke lokasi anda (±${myCoords.accuracy}m)`
                : `Centered on your location (±${myCoords.accuracy}m)`
            );
            setTimeout(() => setRecenterToast(null), 2500);
          }
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
      );
      return;
    }

    if (myCoords && mapInstanceRef.current && typeof myCoords.latitude === 'number' && typeof myCoords.longitude === 'number' && !isNaN(myCoords.latitude) && !isNaN(myCoords.longitude)) {
      try {
        mapInstanceRef.current.invalidateSize();
        const size = mapInstanceRef.current.getSize();
        if (size && size.x > 0 && size.y > 0) {
          mapInstanceRef.current.flyTo([myCoords.latitude, myCoords.longitude], 17, { animate: true, duration: 0.8 });
        } else {
          mapInstanceRef.current.setView([myCoords.latitude, myCoords.longitude], 17);
        }
      } catch (_) {
        try { mapInstanceRef.current.setView([myCoords.latitude, myCoords.longitude], 17); } catch (e) {}
      }
    }
  };

  // Fit all companions in view
  const handleFitAll = () => {
    if (!mapInstanceRef.current) return;
    const coords: [number, number][] = [];
    if (myCoords && typeof myCoords.latitude === 'number' && typeof myCoords.longitude === 'number' && !isNaN(myCoords.latitude) && !isNaN(myCoords.longitude)) {
      coords.push([myCoords.latitude, myCoords.longitude]);
    }
    if (session?.members) {
      Object.values(session.members).forEach((m) => {
        if (m && typeof m.latitude === 'number' && typeof m.longitude === 'number' && !isNaN(m.latitude) && !isNaN(m.longitude)) {
          coords.push([m.latitude, m.longitude]);
        }
      });
    }

    if (coords.length > 0) {
      try {
        mapInstanceRef.current.invalidateSize();
        const bounds = L.latLngBounds(coords);
        if (bounds.isValid()) {
          const size = mapInstanceRef.current.getSize();
          if (size && size.x > 0 && size.y > 0) {
            mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 17 });
          } else {
            mapInstanceRef.current.setView(bounds.getCenter(), 14);
          }
        }
      } catch (err) {
        console.warn('fitBounds in LiveBeaconMapModal caught:', err);
      }
      setRecenterToast(
        language === 'bm' ? 'Menyesuaikan semua ahli' : 'Viewing all group members'
      );
      setTimeout(() => setRecenterToast(null), 2000);
    }
  };

  // WhatsApp Share
  const handleShareWhatsApp = () => {
    const code = session?.code || 'CAMGO-BEACON';
    const name = session?.name || 'Cameron Highlands Group';
    const baseUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://camgo.app';
    const shareUrl = `${baseUrl}?beacon=${code}`;
    const text = `🌲 Join our "${name}" Live Beacon in Cameron Highlands!\n\n📍 Real-time GPS sync & Interactive Map\n🔑 Code: ${code}\n🔗 Instant Link: ${shareUrl}`;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    openSafeExternalUrl(waUrl);
  };

  // Copy code helper
  const handleCopyCode = () => {
    if (!session?.code) return;
    navigator.clipboard.writeText(session.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  if (!isOpen && !session) return null;

  const companions = session?.members
    ? Object.values(session.members).filter((m) => m.id !== memberId)
    : [];

  const handleNavigateToHost = (app: 'google' | 'waze' | 'apple' = 'google') => {
    if (!hostMember) {
      setRecenterToast(
        language === 'bm'
          ? '⚠️ Koordinat pencipta suar belum tersedia'
          : '⚠️ Host GPS fix not available yet'
      );
      setTimeout(() => setRecenterToast(null), 3000);
      return;
    }
    const lat = hostMember.latitude;
    const lon = hostMember.longitude;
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

  const handleToggleAssemble = async () => {
    if (!session?.code || !isMeHost || togglingAssemble) return;
    const nextActive = !Boolean(session.assembleRequest?.active);
    setTogglingAssemble(true);
    try {
      await beaconService.toggleAssembleRequest(
        session.code,
        nextActive,
        memberId,
        memberName || hostName
      );
      setRecenterToast(
        nextActive
          ? language === 'bm'
            ? '📣 Berkumpul (Come to Me) diaktifkan! Semua ahli melihat garis ke suar anda.'
            : '📣 Assemble active! Converging lines drawn to your host beacon.'
          : language === 'bm'
            ? 'Panggilan Berkumpul ditamatkan.'
            : 'Assemble rally ended.'
      );
      setTimeout(() => setRecenterToast(null), 4000);
    } catch (err) {
      console.error('Error toggling Assemble in LiveBeaconMapModal:', err);
      setRecenterToast(language === 'bm' ? 'Gagal mengemaskini isyarat.' : 'Failed to update Assemble.');
      setTimeout(() => setRecenterToast(null), 3000);
    } finally {
      setTogglingAssemble(false);
    }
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

    if (onSessionLocalPatch && session.members) {
      const existing = session.members[memberId];
      if (existing) {
        onSessionLocalPatch({
          members: {
            ...session.members,
            [memberId]: { ...existing, statusPing: ping, updatedAt: ping.timestamp },
          },
        });
      }
    }

    const res = await beaconService.sendStatusPing(session.code, memberId, ping, coordsPayload);
    void beaconService.getPendingPingsCount(session.code).then(setPendingOfflinePings);
    setRecenterToast(
      res.queued
        ? language === 'bm'
          ? `Status "${meta.label}" disimpan luar talian`
          : `"${meta.label}" queued offline — auto-syncs online`
        : language === 'bm'
        ? `Status dihantar: ${meta.label}`
        : `Status updated: ${meta.label}`
    );
    setTimeout(() => setRecenterToast(null), 2800);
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
    onSessionLocalPatch?.({ meetupPin: pin });
    setPendingMeetupMapCoords(null);
    const res = await beaconService.setMeetupPin(session.code, pin);
    if (mapInstanceRef.current) {
      try {
        mapInstanceRef.current.flyTo([pin.lat, pin.lng], 16, { animate: true });
      } catch {}
    }
    setRecenterToast(
      res.synced
        ? language === 'bm'
          ? `Titik temu ditetapkan: ${pin.label}`
          : `Meetup Pin set: ${pin.label}`
        : language === 'bm'
        ? 'Titik temu disimpan setempat (luar talian)'
        : 'Meetup Pin saved locally (offline)'
    );
    setTimeout(() => setRecenterToast(null), 3000);
  };

  const handleClearMeetupPin = async () => {
    if (!session?.code) return;
    onSessionLocalPatch?.({ meetupPin: null });
    await beaconService.setMeetupPin(session.code, null);
    setRecenterToast(language === 'bm' ? 'Titik temu dipadam.' : 'Meetup Pin removed.');
    setTimeout(() => setRecenterToast(null), 2500);
  };

  const handleChangeSeparationRadius = async (radius: number | null) => {
    if (!session?.code || !isMeHost) return;
    onSessionLocalPatch?.({ separationRadiusMeters: radius });
    setDismissedStrayIds(new Set());
    await beaconService.setSeparationRadius(session.code, radius);
    setRecenterToast(
      radius
        ? language === 'bm'
          ? `Amaran pemisahan: ${radius >= 1000 ? '1km' : `${radius}m`}`
          : `Separation Alert set to ${radius >= 1000 ? '1km' : `${radius}m`}`
        : language === 'bm'
        ? 'Amaran pemisahan dimatikan'
        : 'Separation Alert turned off'
    );
    setTimeout(() => setRecenterToast(null), 2500);
  };

  const myLandmark = myCoords
    ? getNearestHighlandLandmark(myCoords.latitude, myCoords.longitude)
    : 'Cameron Highlands';

  const remainingHours = session
    ? Math.max(0, Math.round((new Date(session.expiresAt).getTime() - Date.now()) / (3600 * 1000)))
    : 0;

  if (!shouldRender) return null;

  return (
    <div
      className={`fixed inset-0 z-[180] flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md ${backdropAnimClass}`}
      onClick={(e) => {
        e.stopPropagation();
        handleCloseWithConfirm();
      }}
    >
      <div
        className={`w-full max-w-5xl h-[100dvh] sm:h-[92vh] sm:rounded-3xl bg-slate-950 sm:border border-emerald-500/40 shadow-2xl flex flex-col overflow-hidden text-stone-100 relative ${surfaceAnimClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        <FullPageModalBackdrop modalId="party" />
        <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Compact Top Header */}
        <header className="px-4 sm:px-6 py-3 bg-[#08130f]/95 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="no-mobile-clamp text-sm sm:text-lg font-extrabold text-white font-heading tracking-tight leading-snug whitespace-normal break-words">
                  {session?.name || 'Find My Party'}
                </h2>
                <span className="text-[10px] font-mono text-emerald-400 font-bold shrink-0">
                  {session?.code}
                </span>
              </div>
              <div className="text-[11px] font-mono text-stone-400 flex items-center gap-1.5 flex-wrap">
                <span>{sortedMembers.length} {sortedMembers.length === 1 ? 'member' : 'members'}</span>
                <span aria-hidden="true">·</span>
                <span>{remainingHours}h left</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Share Invite"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">{language === 'bm' ? 'Kongsi' : 'Invite'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQrPreview(!showQrPreview)}
              className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ${
                showQrPreview
                  ? 'bg-stone-800 text-emerald-400 border-emerald-500/40'
                  : 'bg-stone-800/80 hover:bg-stone-700 text-stone-300 border-white/10'
              }`}
              title="Toggle QR Code"
            >
              <QrCode className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCloseWithConfirm();
              }}
              className="min-h-[40px] min-w-[40px] rounded-full bg-[#10241c] hover:bg-[#173328] text-stone-200 hover:text-white border border-white/15 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Single-Row View Tabs (Map stays primary; PTT stays permanently docked below) */}
        <div className="px-3 sm:px-5 py-1.5 bg-stone-900 border-b border-white/10 grid grid-cols-4 gap-1.5 shrink-0">
          {[
            { id: 'map', label: language === 'bm' ? 'Peta' : 'Live Map', icon: Radio },
            { id: 'compass', label: language === 'bm' ? 'Kompas' : 'Compass', icon: Compass },
            { id: 'members', label: language === 'bm' ? 'Ahli' : 'Party', icon: Users },
            { id: 'chat', label: language === 'bm' ? 'Sembang' : 'Chat', icon: MessageSquare },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`min-h-[38px] flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-stone-800/60 text-stone-300 hover:bg-stone-800 hover:text-white'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.id === 'members' && (
                <span className="text-[10px] font-mono opacity-85">({sortedMembers.length})</span>
              )}
              {tab.id === 'chat' && session?.messages && session.messages.length > 0 && (
                <span className="px-1 py-0.2 rounded bg-emerald-400 text-stone-950 text-[9px] font-mono font-black">
                  {session.messages.length > 9 ? '9+' : session.messages.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* One-Tap Status Ping Row (I'm OK, Heading to Meetup, Delayed, Need Help / 3s Hold SOS) */}
        <PartyStatusPingBar
          language={language}
          activePingType={myMember?.statusPing?.type}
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

        {/* Separation Geofence ("Stray Alert") Dismissible Banner */}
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
              setSelectedMemberId(strayAlert.member.id);
              setTimeout(() => markersRef.current[strayAlert.member.id]?.openPopup(), 450);
            }}
            onDismiss={() =>
              setDismissedStrayIds((prev) => new Set(prev).add(strayAlert.member.id))
            }
          />
        )}

        {/* Map Tap Placement Hint when placing Meetup Pin */}
        {isPickingMeetupOnMap && (
          <div className="mx-3 sm:mx-5 mt-1.5 px-3 py-2 rounded-xl bg-indigo-600 border border-indigo-300 text-white text-xs font-bold flex items-center justify-between gap-2 shrink-0">
            <span className="flex items-center gap-1.5 truncate">
              <Flag className="w-3.5 h-3.5 shrink-0" />
              {language === 'bm'
                ? 'Ketik mana-mana lokasi di peta untuk Titik Temu'
                : 'Tap anywhere on the map to drop the Meetup Pin'}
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

        {/* New Member Joined Live Notification Banner */}
        {memberJoinBanner && (
          <div className="mx-3 sm:mx-5 mt-2 px-3 py-2 rounded-xl bg-emerald-700 border border-emerald-400/60 text-white shadow-lg flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-xs font-bold truncate">
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {language === 'bm'
                  ? `${memberJoinBanner.joinedNames.join(', ')} menyertai (${memberJoinBanner.totalCount} ahli)`
                  : `${memberJoinBanner.joinedNames.join(', ')} joined (${memberJoinBanner.totalCount} active)`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMemberJoinBanner(null)}
              className="p-1 rounded-lg hover:bg-white/15 text-white shrink-0 cursor-pointer"
              aria-label="Dismiss banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Recenter Toast Feedback */}
        {recenterToast && (
          <div className="absolute top-24 left-1/2 -translate-x-1/2 z-[450] px-3.5 py-1.5 rounded-full bg-stone-900/95 border border-emerald-400 text-emerald-300 text-xs font-bold shadow-2xl backdrop-blur-md flex items-center gap-2 pointer-events-none">
            <Crosshair className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
            <span>{recenterToast}</span>
          </div>
        )}

        {/* Proximity Alert Overlay */}
        {showProximityToast && (
          <div className="absolute top-28 left-1/2 -translate-x-1/2 z-[460] w-[90%] max-w-sm px-3.5 py-2.5 rounded-2xl bg-emerald-600 border-2 border-emerald-400 text-white shadow-2xl flex items-center gap-2.5">
            <Navigation className="w-5 h-5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider opacity-85">Proximity Alert</div>
              <div className="text-xs font-bold leading-tight truncate">{showProximityToast}</div>
            </div>
            <button onClick={() => setShowProximityToast(null)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* AI Telemetry Anomaly Alert Overlay */}
        {telemetryAnomaly && (
          <div className="absolute top-40 left-1/2 -translate-x-1/2 z-[460] w-[90%] max-w-sm px-3.5 py-2.5 rounded-2xl bg-rose-600 border-2 border-rose-400 text-white shadow-2xl flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider opacity-85">AI Security Alert</div>
              <div className="text-xs font-bold leading-tight">{telemetryAnomaly.message}</div>
            </div>
            <button onClick={() => setTelemetryAnomaly(null)} className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Clickable Incoming Chat Pop-Up Banner Notification */}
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
            className="mx-3 sm:mx-5 mt-2 px-3 py-2 rounded-xl bg-stone-950 border border-emerald-400/70 text-white shadow-lg flex items-center justify-between gap-2 cursor-pointer hover:border-emerald-300 shrink-0 z-[470]"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-bold truncate">
                <strong className="text-emerald-300">{chatPopupBanner.senderName}:</strong> {chatPopupBanner.text}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setChatPopupBanner(null);
              }}
              className="p-1 rounded-lg hover:bg-white/10 text-stone-300 cursor-pointer shrink-0"
              aria-label="Dismiss chat banner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {session?.assembleRequest?.active && (
          <div className="mx-3 sm:mx-5 mt-2 px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/70 text-amber-100 shadow-lg flex items-center justify-between gap-2 shrink-0 z-[470]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Radio className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
              <span className="text-xs font-bold truncate">
                {isMeHost
                  ? language === 'bm'
                    ? `Berkumpul Aktif · ${sortedMembers.filter((m) => m.id !== creatorId && m.isSharing !== false).length} ahli dihubungkan ke suar anda`
                    : `Assemble Active · Converging lines connecting ${sortedMembers.filter((m) => m.id !== creatorId && m.isSharing !== false).length} member(s) to host beacon`
                  : language === 'bm'
                    ? `Datang ke Hos · ${hostName} memanggil kumpulan berkumpul sekarang`
                    : `Come to Me · ${hostName} triggered Assemble! Follow line directly to host`}
              </span>
            </div>
            {isMeHost ? (
              <button
                type="button"
                onClick={handleToggleAssemble}
                disabled={togglingAssemble}
                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black cursor-pointer shrink-0"
              >
                {language === 'bm' ? 'Tamat' : 'Stop'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigateToHost('google')}
                className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 text-[11px] font-black cursor-pointer shrink-0 flex items-center gap-1"
              >
                <Navigation className="w-3 h-3" />
                <span>{language === 'bm' ? 'Pergi' : 'Go'}</span>
              </button>
            )}
          </div>
        )}

        {/* Upper Interactive Viewport (Zero-Scroll Map Pane + Scrollable Secondary Tabs) */}
        <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
          {/* Interactive Party Map Pane: Takes 100% of remaining height above docked PTT bar */}
          <div className={activeTab === 'map' ? 'flex-1 min-h-0 w-full relative' : 'hidden'}>
            <div ref={mapContainerRef} className="w-full h-full z-10" />

            {/* Overlaid Top-Left Landmark Pill */}
            <div className="absolute top-2.5 left-2.5 z-[400] max-w-[calc(100%-175px)] sm:max-w-[55%] px-2.5 py-1.5 rounded-xl bg-stone-950/90 backdrop-blur-md border border-white/15 text-[11px] font-mono text-stone-200 flex items-center gap-1.5 shadow-lg pointer-events-none">
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate font-bold text-emerald-300">{myLandmark}</span>
            </div>

            {/* Overlaid Top-Right Map Quick Controls */}
            <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5 flex-wrap justify-end">
              {isMeHost && (
                <button
                  type="button"
                  onClick={handleToggleAssemble}
                  disabled={togglingAssemble}
                  className={`min-h-[36px] px-3 py-1 rounded-xl shadow-lg backdrop-blur-md text-xs font-black flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0 border transition-all ${
                    session?.assembleRequest?.active
                      ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 border-amber-200 ring-2 ring-amber-300/60'
                      : 'bg-amber-500/95 hover:bg-amber-400 text-stone-950 border-amber-300/60'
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
              <button
                type="button"
                onClick={() => {
                  setPendingMeetupMapCoords(null);
                  setShowMeetupEditor(true);
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-indigo-600/95 hover:bg-indigo-500 text-white border border-indigo-300/50 shadow-lg backdrop-blur-md text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
                title={language === 'bm' ? 'Titik Temu (Rally)' : 'Set Meetup Pin'}
              >
                <Flag className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">{language === 'bm' ? 'Temu' : 'Meetup'}</span>
              </button>
              <button
                type="button"
                onClick={handleRecenter}
                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 text-white border border-emerald-400/40 shadow-lg backdrop-blur-md text-xs font-bold flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
                title="Center on my GPS location"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{language === 'bm' ? 'Pusat' : 'Center'}</span>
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

            {/* Compact Travel Mode & Host Nav Overlay (Bottom Inside Map) */}
            {!isMeHost && hostMember && (
              <div className="absolute bottom-2 left-2 right-12 z-[400] pointer-events-none">
                <div className="bg-stone-950/92 backdrop-blur-md border border-emerald-500/40 rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shadow-2xl pointer-events-auto max-w-md">
                  <div className="min-w-0 leading-tight">
                    <div className="text-[11px] font-bold text-white truncate">
                      Host · {hostName}
                    </div>
                    <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1.5 tabular-nums">
                      <span>{myCoords ? formatDistance(calculateHaversineDistance(myCoords.latitude, myCoords.longitude, hostMember.latitude, hostMember.longitude)) : '---'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{myCoords ? getCompassCardinal(calculateBearing(myCoords.latitude, myCoords.longitude, hostMember.latitude, hostMember.longitude)) : '-'}</span>
                      {predictiveEta && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">ETA {Math.max(1, Math.round(predictiveEta / 60))}m</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="flex items-center p-0.5 rounded-lg bg-stone-900 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setRouteTravelMode('walking')}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${routeTravelMode === 'walking' ? 'bg-emerald-600 text-white' : 'text-stone-400'}`}
                        title="Walking Mode"
                      >
                        <Footprints className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRouteTravelMode('driving')}
                        className={`p-1.5 rounded-md transition-colors cursor-pointer ${routeTravelMode === 'driving' ? 'bg-blue-600 text-white' : 'text-stone-400'}`}
                        title="Driving Mode"
                      >
                        <Car className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleNavigateToHost('google')}
                      className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-md cursor-pointer flex items-center justify-center"
                      title="Navigate in Google Maps"
                    >
                      <Navigation className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {activeTab !== 'map' && (
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 py-3.5 space-y-4 touch-pan-y"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >

          {activeTab === 'compass' && (
            <div className="h-[500px] sm:h-[600px] flex flex-col items-center justify-center space-y-8 animate-in zoom-in-95 duration-300 relative overflow-hidden">
              {/* Tactical Background Grid */}
              <div className="absolute inset-0 opacity-10 pointer-events-none" 
                   style={{ backgroundImage: 'radial-gradient(#10b981 1px, transparent 0)', backgroundSize: '24px 24px' }} />
              
              <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center">
                {/* Outer Tactical Rings */}
                <div className="absolute inset-0 rounded-full border-2 border-stone-800" />
                <div className="absolute inset-2 rounded-full border border-stone-800/40" />
                <div className="absolute inset-8 rounded-full border-4 border-stone-900/60 shadow-inner" />
                
                {/* Degree Ticks */}
                {[...Array(12)].map((_, i) => (
                  <div key={i} className="absolute inset-0 flex justify-center" style={{ transform: `rotate(${i * 30}deg)` }}>
                    <div className={`w-0.5 h-3 rounded-full ${i % 3 === 0 ? 'bg-stone-500 h-5 w-1' : 'bg-stone-700'}`} />
                  </div>
                ))}
                
                {/* Compass Indicators */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none font-mono text-sm font-black">
                  <span className="absolute top-4 text-emerald-500 shadow-sm">000°</span>
                  <span className="absolute right-4 text-stone-500">090°</span>
                  <span className="absolute bottom-4 text-stone-500">180°</span>
                  <span className="absolute left-4 text-stone-500">270°</span>
                  
                  <span className="absolute top-10 text-emerald-400">N</span>
                  <span className="absolute right-10 text-stone-400">E</span>
                  <span className="absolute bottom-10 text-stone-400">S</span>
                  <span className="absolute left-10 text-stone-400">W</span>
                </div>

                {/* Compass Needle to Host */}
                {myCoords && hostMember && (
                  <div 
                    className="relative w-full h-full transition-transform duration-700 ease-out"
                    style={{ transform: `rotate(${calculateBearing(myCoords.latitude, myCoords.longitude, hostMember.latitude, hostMember.longitude)}deg)` }}
                  >
                    {/* Ghost Needle */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full w-2 h-24 sm:h-32 bg-emerald-500/10 blur-md rounded-full" />
                    {/* Primary Needle */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[95%] w-1.5 h-24 sm:h-32 bg-gradient-to-t from-emerald-400 to-emerald-600 rounded-full shadow-[0_0_20px_#10b981]" />
                    {/* Needle Tail */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 h-8 w-1 bg-stone-700 rounded-full" />
                    {/* Hub */}
                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-stone-900 border-2 border-emerald-500 z-10 shadow-lg flex items-center justify-center">
                      <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3 z-10">
                <div className="px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-400 font-black uppercase tracking-[0.2em] inline-block">
                  {language === 'bm' ? 'SISTEM PENJEJAKAN TAKTIKAL' : 'TACTICAL TRACKING HUD'}
                </div>

                {/* Proximity Status Badge */}
                {!isMeHost && proximityLevel !== 'none' && (
                  <div className={`mt-2 px-3 py-1 rounded-lg border font-black text-[10px] uppercase flex items-center gap-2 animate-pulse mx-auto w-fit ${
                    proximityLevel === 'arrived' 
                      ? 'bg-emerald-600 border-emerald-400 text-white' 
                      : 'bg-amber-600/20 border-amber-500/50 text-amber-400'
                  }`}>
                    <div className={`w-1.5 h-1.5 rounded-full ${proximityLevel === 'arrived' ? 'bg-white' : 'bg-amber-400'} animate-ping`} />
                    <span>{proximityLevel === 'arrived' ? (language === 'bm' ? 'TELAH SAMPAI' : 'ARRIVED') : (language === 'bm' ? 'BERDEKATAN' : 'IN RANGE')}</span>
                  </div>
                )}
                <div className="text-5xl sm:text-6xl font-black text-white font-heading drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]">
                  {myCoords && hostMember ? (
                    formatDistance(calculateHaversineDistance(myCoords.latitude, myCoords.longitude, hostMember.latitude, hostMember.longitude))
                  ) : '---'}
                </div>
                <div className="flex flex-col items-center gap-1">
                  <div className="text-emerald-300 font-bold text-lg">
                    {hostMember ? hostMember.name : 'Waiting for Host...'}
                  </div>
                  <div className="text-stone-400 font-mono text-xs flex items-center gap-2">
                    <span className="bg-stone-800 px-2 py-0.5 rounded border border-white/5">{hostMember ? getCompassCardinal(calculateBearing(myCoords?.latitude || 0, myCoords?.longitude || 0, hostMember.latitude, hostMember.longitude)) : '-'}</span>
                    <span className="bg-stone-800 px-2 py-0.5 rounded border border-white/5">{hostMember ? `${Math.round(calculateBearing(myCoords?.latitude || 0, myCoords?.longitude || 0, hostMember.latitude, hostMember.longitude))}°` : '-'}</span>
                  </div>
                </div>
              </div>

              <div className="w-full max-w-xs pt-2 flex gap-3">
                <button
                  onClick={() => handleNavigateToHost('google')}
                  className="flex-1 p-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex flex-col items-center gap-1.5 transition-all shadow-xl active:scale-95 cursor-pointer"
                >
                  <Navigation className="w-5 h-5" />
                  <span>START NAV</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'members' && (
            <div className="space-y-4 animate-in slide-in-from-right-2 duration-300">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-black text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  <span>{language === 'bm' ? 'Ahli Kumpulan' : 'Group Members'} ({sortedMembers.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setPendingMeetupMapCoords(null);
                    setShowMeetupEditor(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Flag className="w-3 h-3" />
                  <span>{language === 'bm' ? 'Titik Temu' : 'Meetup Pin'}</span>
                </button>
              </div>

              {/* Leader Separation Geofence ("Stray Alert") Toggle */}
              <SeparationRadiusControl
                value={session?.separationRadiusMeters}
                isLeader={isMeHost}
                language={language}
                onChange={(r) => void handleChangeSeparationRadius(r)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4">
                {/* Sorted Members List matching Map Pins exactly */}
                {sortedMembers.map((m, index) => {
                    const isMe = m.id === memberId;
                    const isHost = m.id === session?.createdBy;
                    const pinNumber = index + 1;
                    const health = getMemberHealthStatus(m.updatedAt, language === 'bm');
                    const pingMeta = m.statusPing ? getStatusPingMeta(m.statusPing.type, language === 'bm') : null;
                    const dist = myCoords ? formatDistance(calculateHaversineDistance(myCoords.latitude, myCoords.longitude, m.latitude, m.longitude)) : '---';
                    const effectiveAccuracy = isMe && myCoords?.accuracy ? Math.round(myCoords.accuracy) : m.accuracy ? Math.round(m.accuracy) : null;
                    const healthPillClass =
                      health.tone === 'fresh'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                        : health.tone === 'stale'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                        : 'bg-slate-700/50 text-slate-300 border-slate-500/40';
                    
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          setSelectedMemberId(m.id);
                          setActiveTab('map');
                          setTimeout(() => {
                            if (mapInstanceRef.current) {
                              try {
                                mapInstanceRef.current.flyTo([m.latitude, m.longitude], 17, { animate: true });
                              } catch {}
                            }
                            markersRef.current[m.id]?.openPopup();
                          }, 220);
                        }}
                        className={`p-3.5 rounded-3xl bg-stone-900 border transition-all flex items-start justify-between gap-2 text-left group active:scale-[0.98] cursor-pointer relative ${
                          isMe ? 'border-emerald-500/40 ring-1 ring-emerald-500/20 shadow-emerald-950/20' : 
                          isHost ? 'border-amber-400/40 ring-1 ring-amber-400/20 shadow-amber-950/20' : 
                          'border-white/10 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            <div className="w-11 h-11 rounded-2xl flex items-center justify-center text-white font-black text-base shadow-lg" style={{ backgroundColor: m.avatarColor }}>
                              {m.name.charAt(0).toUpperCase()}
                            </div>
                            <div className={`absolute -top-2 -right-2 px-1.5 py-0.5 rounded-lg border text-[9px] font-mono font-bold ${
                              isHost ? 'bg-amber-500 text-stone-950 border-amber-400' : 'bg-stone-950 text-stone-400 border-white/10'
                            }`}>
                              {isHost ? '👑 #1' : `#${pinNumber}`}
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-black text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate max-w-[115px]">{m.name}</span>
                              {isMe && <span className="text-[9px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded-md font-black">YOU</span>}
                            </div>
                            <div className="text-[11px] text-stone-400 font-mono mt-0.5 truncate">{m.nearestLandmark || 'Highlands'}</div>
                            {pingMeta && (
                              <div className={`mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${pingMeta.badgeClass}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${pingMeta.dotColor}`} />
                                <span className="truncate max-w-[140px]">{pingMeta.label}</span>
                                {m.statusPing?.timestamp && (
                                  <span className="opacity-75 font-mono text-[9px]">· {formatTimeAgo(m.statusPing.timestamp)}</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex flex-col items-end gap-1">
                          <div className="text-xs font-mono font-bold text-emerald-400">{isMe ? (effectiveAccuracy != null ? `±${effectiveAccuracy}m` : 'GPS') : dist}</div>
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            {effectiveAccuracy != null && !isMe && (
                              <span className="px-1.5 py-0.5 rounded-md bg-stone-800 border border-white/10 text-[9px] font-mono text-stone-300">
                                ±{effectiveAccuracy}m
                              </span>
                            )}
                            {m.batteryLevel !== undefined && m.batteryLevel !== null && (
                              <div className={`px-1.5 py-0.5 rounded-md font-mono text-[9px] font-bold flex items-center gap-0.5 border ${
                                m.batteryLevel < 20 ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse' :
                                m.batteryLevel < 50 ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
                                'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              }`}>
                                {m.batteryLevel < 20 ? (
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                ) : m.isCharging ? (
                                  <BatteryCharging className="w-2.5 h-2.5" />
                                ) : (
                                  <Battery className="w-2.5 h-2.5" />
                                )}
                                <span>{Math.round(m.batteryLevel)}%</span>
                              </div>
                            )}
                          </div>
                          <span className={`px-1.5 py-0.5 rounded-md border text-[9px] font-mono font-bold ${healthPillClass}`}>
                            {health.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {activeTab === 'chat' && (
            <div className="flex flex-col h-[450px] sm:h-[550px] bg-stone-950/80 rounded-3xl border border-white/10 overflow-hidden animate-in slide-in-from-right-2 duration-300">
              <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
                {session?.messages && session.messages.length > 0 ? (
                  session.messages.map((msg, idx) => {
                    const isMe = msg.senderId === memberId;
                    return (
                      <div key={msg.id || idx} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] space-y-1 flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          {!isMe && (
                            <div className="flex items-center gap-2 px-1">
                              <div className="w-4 h-4 rounded-full" style={{ backgroundColor: msg.senderColor || '#10b981' }} />
                              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-tighter">{msg.senderName}</span>
                            </div>
                          )}
                          <div className={`px-4 py-2.5 rounded-2xl text-sm shadow-lg ${isMe ? 'bg-emerald-600 text-white rounded-tr-none' : 'bg-stone-800 text-stone-100 rounded-tl-none'}`}>
                            {msg.text}
                          </div>
                          <div className={`text-[9px] font-mono text-stone-500 px-1 ${isMe ? 'text-right' : 'text-left'}`}>
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center space-y-3 opacity-40">
                    <div className="w-16 h-16 rounded-full bg-stone-900 flex items-center justify-center border border-white/5">
                      <MessageSquare className="w-8 h-8 text-stone-500" />
                    </div>
                    <p className="text-xs font-bold uppercase tracking-widest text-stone-500">Party channel is silent...</p>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              <form onSubmit={handleSendChatMessage} className="p-3 bg-stone-900 border-t border-white/10 flex items-center gap-2">
                <input
                  type="text"
                  value={chatInputText}
                  onChange={(e) => setChatInputText(e.target.value)}
                  placeholder={language === 'bm' ? 'Mesej kumpulan...' : 'Group message...'}
                  className="flex-1 bg-stone-950 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-stone-600 focus:outline-none focus:border-emerald-500/50"
                />
                <button
                  type="submit"
                  disabled={!chatInputText.trim() || sendingChat}
                  className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shadow-lg shadow-emerald-950/40"
                >
                  <Send className={`w-4 h-4 ${sendingChat ? 'animate-ping' : ''}`} />
                </button>
              </form>
            </div>
          )}

            </div>
          )}
        </div>

        {/* Permanently Docked Push-to-Talk (PTT) Radio Bar directly beneath Live Group Map */}
        <WalkieTalkieLive
          variant="dockedBar"
          session={session}
          memberId={memberId}
          memberName={memberName}
          avatarColor={avatarColor}
          language={language}
        />
        </div>
      </div>

      {/* QR Code Preview Modal Overlay */}
      {showQrPreview && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            e.stopPropagation();
            setShowQrPreview(false);
          }}
        >
          <div
            className="bg-stone-900 border border-emerald-500/40 rounded-3xl p-6 max-w-sm w-full shadow-2xl text-center space-y-4 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowQrPreview(false)}
              className="absolute top-4 right-4 p-2 sm:p-2.5 rounded-full bg-stone-800/80 hover:bg-stone-700 text-stone-400 hover:text-white border border-white/10 hover:border-emerald-500/50 shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="inline-flex p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
              <QrCode className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-white font-heading">
                {language === 'bm' ? 'Imbas QR Suar Party' : 'Scan Party Beacon QR'}
              </h3>
              <p className="text-xs text-stone-400 mt-1">
                {language === 'bm'
                  ? 'Imbas QR ini menggunakan kamera telefon untuk terus membuka peta suar live.'
                  : 'Scan with mobile camera to open the live party beacon map instantly.'}
              </p>
            </div>

            {safeSrc(qrCodeDataUrl) ? (
              <div className="p-3 bg-white rounded-2xl shadow-inner inline-block mx-auto border-2 border-emerald-500/40">
                <img src={safeSrc(qrCodeDataUrl)} alt="Beacon QR Code" className="w-52 h-52 mx-auto" />
              </div>
            ) : (
              <div className="w-52 h-52 bg-stone-800 rounded-2xl flex items-center justify-center mx-auto text-stone-500 animate-pulse">
                <RefreshCw className="w-8 h-8 animate-spin" />
              </div>
            )}

            <div className="p-3 bg-stone-950 border border-white/10 rounded-xl flex items-center justify-between text-xs font-mono">
              <span className="text-stone-400 font-bold">{language === 'bm' ? 'KOD SUAR:' : 'BEACON CODE:'}</span>
              <span className="text-emerald-400 font-black text-sm tracking-wider">{session?.code}</span>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const shareUrl = `${window.location.origin}${window.location.pathname}?beacon=${session?.code}`;
                  navigator.clipboard.writeText(shareUrl);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2500);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-950/40"
              >
                {copiedCode ? <Check className="w-4 h-4 text-emerald-200" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? (language === 'bm' ? 'Pautan Disalin!' : 'Link Copied!') : (language === 'bm' ? 'Salin Pautan' : 'Copy Invite Link')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Leave Session Confirmation Dialog */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={(e) => {
            e.stopPropagation();
            setShowExitConfirm(false);
          }}
        >
          <div
            className="w-full max-w-sm bg-stone-900 border border-rose-500/30 rounded-3xl p-6 text-center space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto">
              <LogOut className="w-8 h-8 text-rose-400" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-black text-white font-heading">
                {language === 'bm' ? 'Keluar Kumpulan?' : 'Leave Group?'}
              </h3>
              <p className="text-sm text-stone-400 leading-relaxed">
                {language === 'bm'
                  ? 'Adakah anda pasti mahu keluar dari sesi suar kumpulan ini? Perkongsian lokasi anda akan dihentikan.'
                  : 'Are you sure you want to leave this group beacon session? Your live location sharing will stop.'}
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleConfirmLeave();
                }}
                className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm shadow-xl shadow-rose-950/40 transition-all active:scale-95 cursor-pointer"
              >
                {language === 'bm' ? 'Keluar Kumpulan' : 'Leave Group'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowExitConfirm(false);
                }}
                className="w-full py-3 rounded-2xl bg-stone-800 hover:bg-stone-700 text-stone-300 font-bold text-sm transition-all cursor-pointer"
              >
                {language === 'bm' ? 'Kekal Dalam Kumpulan' : 'Stay in Group'}
              </button>
            </div>
          </div>
        </div>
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
