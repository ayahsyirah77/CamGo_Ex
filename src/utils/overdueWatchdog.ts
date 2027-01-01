/**
 * Enhanced Overdue, Inactivity, Motion-Alert & ETA-Drift Watchdog Evaluator
 * for CamGo Highland Trails (`safety_sessions` and `trailSessions`).
 *
 * Placed in `src/utils/` so Vite/Vercel bundles it cleanly into the SPA
 * without importing from `functions/`.
 *
 * SAFETY GUARD:
 * - Only active/live sessions (`status === 'active' | 'pre_alert' | 'motion_alert' | 'returning'`
 *   and `isActive !== false`) are evaluated for overdue escalation.
 * - Completed, checked-out, resting (within active `restUntil` window),
 *   silent destination monitoring (`inactivityState === 'silent_destination'`),
 *   SOS, or already-overdue sessions will NEVER trigger false Lost / Overdue alarms.
 */

export const OVERDUE_RETURN_GRACE_MS = 60 * 60 * 1000; // +60 minutes past expectedReturnAt
export const HEARTBEAT_TIMEOUT_MS = 90 * 60 * 1000; // 90 minutes without heartbeat/ping
export const ETA_DRIFT_GRACE_MS = 45 * 60 * 1000; // +45 minutes past dynamic currentEta
export const PRE_ALERT_ESCALATION_MS = 5 * 60 * 1000; // 5 minutes unanswered pre-alert escalation

export type WatchdogInactivityState =
  | 'active'
  | 'resting'
  | 'prompting'
  | 'pre_alert'
  | 'silent_destination'
  | 'returning';

export interface WatchdogMotionEventLike {
  type?: 'hard_drop' | 'extreme_slip' | 'inactivity_prompt' | 'pre_alert' | 'resumed' | string;
  timestamp?: string | number | null;
  acked?: boolean;
  magnitude?: number | null;
}

export interface WatchdogAlertFlags {
  hardDrop?: boolean;
  extremeSlip?: boolean;
  preAlert?: boolean;
  inactivityPrompt?: boolean;
  offTrail?: boolean;
  weakSignal?: boolean;
  offlineCritical?: boolean;
}

export interface WatchdogSessionInput {
  status?: string;
  isActive?: boolean;
  expectedReturnAt?: string | null;
  currentEta?: string | null;
  returnEta?: string | null;
  lastPingAt?: string | null;
  lastHeartbeatAt?: string | null;
  updatedAt?: string | null;
  restUntil?: string | null;
  inactivityState?: WatchdogInactivityState | string | null;
  inactivityAlertAt?: string | null;
  isAtDestination?: boolean;
  alertFlags?: WatchdogAlertFlags | null;
  motionEvents?: WatchdogMotionEventLike[] | null;
}

export type WatchdogOverdueReason =
  | 'past_expected_return'
  | 'heartbeat_timeout'
  | 'motion_alert_unacked'
  | 'pre_alert_timeout'
  | 'eta_drift_exceeded';

export interface WatchdogEvaluationResult {
  shouldFlagOverdue: boolean;
  reason?: WatchdogOverdueReason;
  minutesOverdue?: number;
  recommendedStatus?: 'overdue' | 'motion_alert' | 'pre_alert' | 'sos';
  severity?: 'none' | 'warning' | 'high' | 'critical';
  etaDriftMinutes?: number;
  details?: string;
}

function parseTimestampMs(raw?: string | number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return NaN;
}

/**
 * Pure evaluation guard shared by TrailMonitorDashboard, active tracking view,
 * and optional server-side cron/Cloud Function handlers.
 */
export function evaluateOverdueTransition(
  session: WatchdogSessionInput,
  nowMs: number = Date.now()
): WatchdogEvaluationResult {
  const status = String(session.status || '').toLowerCase();

  // Never touch completed, checked-out, resting, SOS, or already-overdue sessions
  if (
    session.isActive === false ||
    status === 'completed' ||
    status === 'safe' ||
    status === 'sos' ||
    status === 'overdue' ||
    status === 'resting'
  ) {
    return { shouldFlagOverdue: false, severity: 'none' };
  }

  // Respect explicit rest break windows if still active
  if (session.restUntil) {
    const restMs = parseTimestampMs(session.restUntil);
    if (Number.isFinite(restMs) && restMs > nowMs) {
      return { shouldFlagOverdue: false, severity: 'none' };
    }
  }

  // Evaluate unacknowledged hard drop / extreme slip motion events FIRST (highest priority)
  const unackedCriticalMotion = (session.motionEvents || []).find(
    (ev) =>
      ev &&
      !ev.acked &&
      (ev.type === 'hard_drop' || ev.type === 'extreme_slip')
  );
  if (
    status === 'motion_alert' ||
    session.alertFlags?.hardDrop ||
    session.alertFlags?.extremeSlip ||
    Boolean(unackedCriticalMotion)
  ) {
    const eventMs = parseTimestampMs(unackedCriticalMotion?.timestamp);
    const mins = Number.isFinite(eventMs) ? Math.max(0, Math.floor((nowMs - eventMs) / 60000)) : 0;
    return {
      shouldFlagOverdue: true,
      reason: 'motion_alert_unacked',
      minutesOverdue: mins,
      recommendedStatus: 'motion_alert',
      severity: 'critical',
      details: unackedCriticalMotion?.type === 'extreme_slip'
        ? 'Unacknowledged extreme slip event detected'
        : 'Unacknowledged hard drop / impact detected',
    };
  }

  // Silent monitoring at destination suppresses routine inactivity / overdue / heartbeat spam
  // (critical unacked hard_drop / extreme_slip events above still alert immediately)
  const isSilentDestination =
    session.inactivityState === 'silent_destination' ||
    (session.isAtDestination === true && status !== 'returning' && session.inactivityState !== 'pre_alert');

  if (isSilentDestination) {
    return { shouldFlagOverdue: false, severity: 'none' };
  }

  // Check unanswered pre-alert escalation
  if (session.inactivityState === 'pre_alert' || session.alertFlags?.preAlert || status === 'pre_alert') {
    const preAlertMs = parseTimestampMs(session.inactivityAlertAt || session.updatedAt);
    const elapsedMs = Number.isFinite(preAlertMs) ? nowMs - preAlertMs : 0;
    if (!Number.isFinite(preAlertMs) || elapsedMs >= PRE_ALERT_ESCALATION_MS) {
      return {
        shouldFlagOverdue: true,
        reason: 'pre_alert_timeout',
        minutesOverdue: Math.max(0, Math.floor(elapsedMs / 60000)),
        recommendedStatus: 'pre_alert',
        severity: 'high',
        details: 'Hiker did not respond to 5-minute inactivity check-in',
      };
    }
  }

  // Evaluate ETA drift if dynamic ETA is available
  const activeEtaRaw = session.returnEta || session.currentEta || null;
  let etaDriftMinutes: number | undefined;
  if (activeEtaRaw) {
    const etaMs = parseTimestampMs(activeEtaRaw);
    if (Number.isFinite(etaMs)) {
      etaDriftMinutes = Math.floor((nowMs - etaMs) / 60000);
      if (nowMs > etaMs + ETA_DRIFT_GRACE_MS) {
        return {
          shouldFlagOverdue: true,
          reason: 'eta_drift_exceeded',
          minutesOverdue: etaDriftMinutes,
          recommendedStatus: 'overdue',
          severity: 'high',
          etaDriftMinutes,
          details: `Exceeded dynamic ETA by ${etaDriftMinutes} min`,
        };
      }
    }
  }

  // Check 1: Exceeded static expectedReturnAt + 60 min grace buffer
  if (session.expectedReturnAt) {
    const expectedMs = parseTimestampMs(session.expectedReturnAt);
    if (Number.isFinite(expectedMs) && nowMs > expectedMs + OVERDUE_RETURN_GRACE_MS) {
      return {
        shouldFlagOverdue: true,
        reason: 'past_expected_return',
        minutesOverdue: Math.floor((nowMs - expectedMs) / 60000),
        recommendedStatus: 'overdue',
        severity: 'high',
        etaDriftMinutes,
        details: 'Exceeded expected return window (+60m grace)',
      };
    }
  }

  // Check 2: No ping / heartbeat beyond timeout window
  const lastPingMs = parseTimestampMs(
    session.lastPingAt || session.lastHeartbeatAt || session.updatedAt
  );
  if (Number.isFinite(lastPingMs) && nowMs - lastPingMs > HEARTBEAT_TIMEOUT_MS) {
    return {
      shouldFlagOverdue: true,
      reason: 'heartbeat_timeout',
      minutesOverdue: Math.floor((nowMs - lastPingMs) / 60000),
      recommendedStatus: 'overdue',
      severity: 'high',
      etaDriftMinutes,
      details: 'No GPS ping or heartbeat beyond 90-minute timeout',
    };
  }

  return { shouldFlagOverdue: false, severity: 'none', etaDriftMinutes };
}
