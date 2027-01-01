import type { Timestamp } from 'firebase/firestore';

export type FirestoreTimestampLike = Timestamp | string;

export type TrailSessionStatus =
  | 'active'
  | 'resting'
  | 'weak_signal'
  | 'off_trail'
  | 'motion_alert'
  | 'inactivity_prompt'
  | 'pre_alert'
  | 'arrived_destination'
  | 'returning'
  | 'overdue'
  | 'completed';

export type PingSource = 'gps' | 'cached';

export type MotionEventType =
  | 'hard_drop'
  | 'extreme_slip'
  | 'inactivity_prompt'
  | 'pre_alert'
  | 'off_trail'
  | 'weak_signal'
  | 'resting'
  | 'resumed'
  | 'check_in';

export type DispatchPriority = 'info' | 'action' | 'critical';

export interface GeoPointSnapshot {
  lat: number;
  lng: number;
  accuracy?: number | null;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  batteryPercent?: number | null;
  isOnline?: boolean;
  status?: string;
  recordedAt: FirestoreTimestampLike;
}

export interface AcknowledgmentInfo {
  acknowledged: boolean;
  acknowledgedBy?: string | null;
  acknowledgedByName?: string | null;
  acknowledgedAt?: FirestoreTimestampLike | null;
  responseTimeSeconds?: number | null;
}

export interface EmergencyContactInfo {
  name: string;
  phone: string;
  email?: string | null;
  relationship?: string | null;
}

export interface TrailSessionAlertFlags {
  hardDrop?: boolean;
  extremeSlip?: boolean;
  preAlert?: boolean;
  inactivityPrompt?: boolean;
  offTrail?: boolean;
  weakSignal?: boolean;
  offlineCritical?: boolean;
  hasOfflineGap?: boolean;
}

export interface TrailSession {
  id: string;
  sessionId?: string;
  userId?: string | null;
  uid?: string | null;
  hikerName: string;
  hikerPhone?: string | null;
  userEmail?: string | null;
  groupSize?: number;
  trailId: string;
  trailName: string;
  status: TrailSessionStatus;
  isActive?: boolean;
  isDemo?: boolean;
  publicShareEnabled?: boolean;
  trackingToken?: string | null;
  emergencyContact?: EmergencyContactInfo | string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactEmail?: string | null;
  startBeacon?: GeoPointSnapshot | null;
  destinationBeacon?: GeoPointSnapshot | null;
  checkoutBeacon?: GeoPointSnapshot | null;
  lastKnownLocation?: GeoPointSnapshot | null;
  etaOutboundMinutes?: number | null;
  etaReturnMinutes?: number | null;
  etaDeadlineAt?: FirestoreTimestampLike | null;
  currentEta?: FirestoreTimestampLike | null;
  returnEta?: FirestoreTimestampLike | null;
  expectedReturnAt?: FirestoreTimestampLike | null;
  inactivityState?:
    | 'active'
    | 'resting'
    | 'prompted'
    | 'prompting'
    | 'pre_alert'
    | 'silent_destination'
    | 'returning'
    | null;
  inactivityPromptedAt?: FirestoreTimestampLike | null;
  alertFlags?: TrailSessionAlertFlags | null;
  lastCheckInAck?: AcknowledgmentInfo | null;
  batteryPercent?: number | null;
  isOnline?: boolean;
  targetUids?: string[];
  startedAt?: FirestoreTimestampLike | null;
  lastPingAt?: FirestoreTimestampLike | null;
  checkedOutAt?: FirestoreTimestampLike | null;
  completedAt?: FirestoreTimestampLike | null;
  updatedAt?: FirestoreTimestampLike | null;
}

export interface TrailPing {
  id: string;
  sessionId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  source: PingSource;
  batteryPercent?: number | null;
  isOnline?: boolean;
  recordedAt: FirestoreTimestampLike;
  recordedAtMs?: number;
  createdByUid?: string | null;
}

export interface NotificationDeliveryReceipt {
  fcmSent?: number;
  fcmFailed?: number;
  emailSent?: boolean;
  smsSent?: boolean;
  errors?: string[];
  dispatchedAt?: FirestoreTimestampLike;
}

export interface MotionEvent {
  id: string;
  sessionId: string;
  type: MotionEventType;
  magnitude?: number | null;
  timestamp: FirestoreTimestampLike;
  timestampMs?: number;
  lat?: number | null;
  lng?: number | null;
  note?: string | null;
  acked?: boolean;
  ack: AcknowledgmentInfo;
  createdByUid?: string | null;
  deliveryReceipt?: NotificationDeliveryReceipt | null;
}

export interface DispatchNote {
  id: string;
  sessionId: string;
  trailId?: string | null;
  trailName?: string | null;
  shareAcrossCorridor?: boolean;
  authorId: string;
  authorName: string;
  priority: DispatchPriority;
  message: string;
  createdAt: FirestoreTimestampLike;
  createdAtMs?: number;
  updatedAt?: FirestoreTimestampLike | null;
  queuedOffline?: boolean;
}

export interface TrailIncidentReport {
  id: string;
  sessionId: string;
  userId?: string | null;
  generatedAt: FirestoreTimestampLike;
  generatedBy: string;
  hiker: {
    name: string;
    phone?: string;
    email?: string;
    groupSize: number;
    emergencyContactName: string;
    emergencyContactPhone: string;
  };
  trail: {
    id: string;
    name: string;
  };
  status: TrailSessionStatus | string;
  startBeacon?: GeoPointSnapshot | null;
  destinationBeacon?: GeoPointSnapshot | null;
  lastKnownLocation?: GeoPointSnapshot | null;
  checkoutBeacon?: GeoPointSnapshot | null;
  pingCount: number;
  motionAlerts: MotionEvent[];
  dispatchNotes?: DispatchNote[];
  lastCheckInAck?: AcknowledgmentInfo | null;
  batteryPercent: number | null;
  accuracyNotes: string;
}
