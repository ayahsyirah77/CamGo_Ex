export const OVERDUE_RETURN_GRACE_MS = 60 * 60 * 1000;
export const HEARTBEAT_TIMEOUT_MS = 90 * 60 * 1000;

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

export function evaluateOverdueTransition(
  session: WatchdogSessionInput,
  nowMs: number = Date.now()
): WatchdogEvaluationResult {
  if (session.status !== 'active' || session.isActive === false) {
    return { shouldFlagOverdue: false };
  }

  if (session.restUntil) {
    const restMs = Date.parse(session.restUntil);
    if (Number.isFinite(restMs) && restMs > nowMs) {
      return { shouldFlagOverdue: false };
    }
  }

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