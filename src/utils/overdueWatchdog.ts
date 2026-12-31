/**
 * Shared Overdue Watchdog Evaluator for CamGo Highland Trails (`safety_sessions`).
 *
 * Placed in `src/utils/` so Vite/Vercel can bundle it cleanly into the SPA
 * without importing from the `functions/` backend folder.
 *
 * SAFETY GUARD:
 * - Only sessions with `status === 'active'` and `isActive !== false` are evaluated.
 * - Completed, checked-out, resting (within active `restUntil` window), SOS,
 *   or already-overdue sessions will NEVER trigger false Lost / Overdue alarms.
 */

export const OVERDUE_RETURN_GRACE_MS = 60 * 60 * 1000; // +60 minutes past expectedReturnAt
export const HEARTBEAT_TIMEOUT_MS = 90 * 60 * 1000; // 90 minutes without heartbeat ping

export interface WatchdogSessionInput {
  status?: string;
  isActive?: boolean;
  expectedReturnAt?: string | null;
  lastHeartbeatAt?: string | null;
  updatedAt?: string | null;
  restUntil?: string | null;
}

export interface WatchdogEvaluationResult {
  shouldFlagOverdue: boolean;
  reason?: 'past_expected_return' | 'heartbeat_timeout';
  minutesOverdue?: number;
}

/**
 * Pure evaluation guard shared by the client-side Command watchdog and
 * optional server-side cron/Cloud Function handlers.
 */
export function evaluateOverdueTransition(
  session: WatchdogSessionInput,
  nowMs: number = Date.now()
): WatchdogEvaluationResult {
  // Never touch completed, checked-out, resting, SOS, or already-overdue sessions
  if (session.status !== 'active' || session.isActive === false) {
    return { shouldFlagOverdue: false };
  }

  // Respect explicit rest break windows if still active
  if (session.restUntil) {
    const restMs = Date.parse(session.restUntil);
    if (Number.isFinite(restMs) && restMs > nowMs) {
      return { shouldFlagOverdue: false };
    }
  }

  // Check 1: Exceeded expectedReturnAt + 60 min grace buffer
  if (session.expectedReturnAt) {
    const expectedMs = Date.parse(session.expectedReturnAt);
    if (Number.isFinite(expectedMs) && nowMs > expectedMs + OVERDUE_RETURN_GRACE_MS) {
      return {
        shouldFlagOverdue: true,
        reason: 'past_expected_return',
        minutesOverdue: Math.floor((nowMs - expectedMs) / 60000),
      };
    }
  }

  // Check 2: No heartbeat ping beyond timeout window
  const lastPingRaw = session.lastHeartbeatAt || session.updatedAt;
  if (lastPingRaw) {
    const lastPingMs = Date.parse(lastPingRaw);
    if (Number.isFinite(lastPingMs) && nowMs - lastPingMs > HEARTBEAT_TIMEOUT_MS) {
      return {
        shouldFlagOverdue: true,
        reason: 'heartbeat_timeout',
        minutesOverdue: Math.floor((nowMs - lastPingMs) / 60000),
      };
    }
  }

  return { shouldFlagOverdue: false };
}
