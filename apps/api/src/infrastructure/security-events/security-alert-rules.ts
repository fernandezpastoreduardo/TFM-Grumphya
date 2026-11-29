import type { SecurityEvent } from "./security-event";

const AUTH_FAILURE_RULE_CODE = "AUTH_FAILURE_BURST";
const PRIVILEGED_ACTION_RULE_CODE = "PRIVILEGED_ACTION";
const PIPELINE_MISSING_RULE_CODE = "EVENT_PIPELINE_MISSING";
const EGRESS_OBSERVER_MISSING_RULE_CODE = "EGRESS_OBSERVER_MISSING";
const EXTRACTION_ANOMALY_RULE_CODE = "EXTRACTION_PATTERN";
const DATABASE_NEW_ORIGIN_RULE_CODE = "DATABASE_NEW_ORIGIN";
const DATABASE_PRIVILEGE_CHANGE_RULE_CODE = "DATABASE_PRIVILEGE_CHANGE";
const SENSITIVE_READ_VOLUME_RULE_CODE = "SENSITIVE_READ_VOLUME";
const DISK_SPACE_LOW_RULE_CODE = "DISK_SPACE_LOW";
const EGRESS_NEW_DESTINATION_RULE_CODE = "EGRESS_NEW_DESTINATION";
const EGRESS_VOLUME_HIGH_RULE_CODE = "EGRESS_VOLUME_HIGH";
const AUTH_FAILURE_WINDOW_MS = 5 * 60_000;
const AUTH_FAILURE_THRESHOLD = 5;
const AUTH_FAILURE_RETENTION_LIMIT = 2_000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 2 * 60_000;
const ONE_SHOT_COOLDOWN_MS = 5 * 60_000;
type OneShotRuleCode =
  | typeof PRIVILEGED_ACTION_RULE_CODE
  | typeof EXTRACTION_ANOMALY_RULE_CODE
  | typeof DATABASE_NEW_ORIGIN_RULE_CODE
  | typeof DATABASE_PRIVILEGE_CHANGE_RULE_CODE
  | typeof SENSITIVE_READ_VOLUME_RULE_CODE
  | typeof EGRESS_NEW_DESTINATION_RULE_CODE
  | typeof EGRESS_VOLUME_HIGH_RULE_CODE;
const AUTH_FAILURE_EVENTS = new Set<SecurityEvent["type"]>([
  "authentication_failed",
  "authentication_rate_limited",
  "credential_rejected",
  "authorization_denied",
  "resource_access_denied",
]);

export type SecurityAlertTransition = {
  ruleCode:
    | typeof AUTH_FAILURE_RULE_CODE
    | typeof PRIVILEGED_ACTION_RULE_CODE
    | typeof PIPELINE_MISSING_RULE_CODE
    | typeof EGRESS_OBSERVER_MISSING_RULE_CODE
    | typeof EXTRACTION_ANOMALY_RULE_CODE
    | typeof DATABASE_NEW_ORIGIN_RULE_CODE
    | typeof DATABASE_PRIVILEGE_CHANGE_RULE_CODE
    | typeof SENSITIVE_READ_VOLUME_RULE_CODE
    | typeof DISK_SPACE_LOW_RULE_CODE
    | typeof EGRESS_NEW_DESTINATION_RULE_CODE
    | typeof EGRESS_VOLUME_HIGH_RULE_CODE;
  state: "opened" | "resolved" | "triggered";
  severity: "medium" | "high";
  timestampUtc: string;
  windowMinutes: number;
};

type SecurityAlertRulesOptions = {
  notify: (transition: SecurityAlertTransition) => void | Promise<void>;
  reportFailure?: (code: "SECURITY_ALERT_DELIVERY_FAILED") => void;
  heartbeatTimeoutMs?: number;
};

type ActiveRules = Set<SecurityAlertTransition["ruleCode"]>;

export function createSecurityAlertRules(options: SecurityAlertRulesOptions): {
  observe: (event: SecurityEvent) => void;
  check: (nowMs: number) => void;
} {
  const activeRules: ActiveRules = new Set();
  const authenticationFailureTimes: number[] = [];
  const lastTriggerTimes = new Map<OneShotRuleCode, number>();
  const heartbeatTimeoutMs =
    options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
  let monitorStartedAtMs: number | undefined;
  let lastHeartbeatMs: number | undefined;
  let lastEgressObserverHeartbeatMs: number | undefined;

  function reportDeliveryFailure(): void {
    try {
      options.reportFailure?.("SECURITY_ALERT_DELIVERY_FAILED");
    } catch {
      // Alert delivery must not break event processing.
    }
  }

  function notifySafely(alert: SecurityAlertTransition): void {
    try {
      void Promise.resolve(options.notify(alert)).catch(reportDeliveryFailure);
    } catch {
      reportDeliveryFailure();
    }
  }

  function transition(
    ruleCode: SecurityAlertTransition["ruleCode"],
    state: SecurityAlertTransition["state"],
    severity: SecurityAlertTransition["severity"],
    timestampMs: number,
    windowMinutes: number,
  ): void {
    const isActive = activeRules.has(ruleCode);
    if (state === "opened" && isActive) return;
    if (state === "resolved" && !isActive) return;
    if (state === "opened") activeRules.add(ruleCode);
    else activeRules.delete(ruleCode);
    notifySafely({
      ruleCode,
      state,
      severity,
      timestampUtc: new Date(timestampMs).toISOString(),
      windowMinutes,
    });
  }

  function pruneAuthenticationFailures(nowMs: number): void {
    const windowStart = nowMs - AUTH_FAILURE_WINDOW_MS;
    while (
      authenticationFailureTimes.length > 0 &&
      authenticationFailureTimes[0] < windowStart
    ) {
      authenticationFailureTimes.shift();
    }
    if (authenticationFailureTimes.length > AUTH_FAILURE_RETENTION_LIMIT) {
      authenticationFailureTimes.splice(
        0,
        authenticationFailureTimes.length - AUTH_FAILURE_RETENTION_LIMIT,
      );
    }
  }

  function trigger(ruleCode: OneShotRuleCode, timestampMs: number): void {
    const lastTriggerMs = lastTriggerTimes.get(ruleCode);
    if (
      lastTriggerMs !== undefined &&
      timestampMs - lastTriggerMs < ONE_SHOT_COOLDOWN_MS
    ) {
      return;
    }
    lastTriggerTimes.set(ruleCode, timestampMs);
    notifySafely({
      ruleCode,
      state: "triggered",
      severity: "high",
      timestampUtc: new Date(timestampMs).toISOString(),
      windowMinutes: 1,
    });
  }

  function observe(event: SecurityEvent): void {
    const eventTimeMs = Date.parse(event.timestampUtc);
    if (event.type === "pipeline_health" && event.result === "success") {
      lastHeartbeatMs = eventTimeMs;
      transition(
        PIPELINE_MISSING_RULE_CODE,
        "resolved",
        "high",
        eventTimeMs,
        1,
      );
    }
    if (event.type === "egress_observer_health" && event.result === "success") {
      lastEgressObserverHeartbeatMs = eventTimeMs;
      transition(
        EGRESS_OBSERVER_MISSING_RULE_CODE,
        "resolved",
        "high",
        eventTimeMs,
        1,
      );
    }
    if (event.type === "privileged_action" && event.result === "success") {
      trigger(PRIVILEGED_ACTION_RULE_CODE, eventTimeMs);
    }
    if (event.type === "extraction_anomaly") {
      trigger(EXTRACTION_ANOMALY_RULE_CODE, eventTimeMs);
    }
    if (event.type === "database_unexpected_session") {
      trigger(DATABASE_NEW_ORIGIN_RULE_CODE, eventTimeMs);
    }
    if (event.type === "database_privilege_change") {
      trigger(DATABASE_PRIVILEGE_CHANGE_RULE_CODE, eventTimeMs);
    }
    if (
      event.type === "sensitive_read" &&
      event.responseBytesRange === "100k+"
    ) {
      trigger(SENSITIVE_READ_VOLUME_RULE_CODE, eventTimeMs);
    }
    if (event.type === "egress_unexpected_destination") {
      trigger(EGRESS_NEW_DESTINATION_RULE_CODE, eventTimeMs);
    }
    if (event.type === "egress_volume_high") {
      trigger(EGRESS_VOLUME_HIGH_RULE_CODE, eventTimeMs);
    }
    if (event.type === "disk_space_low") {
      transition(DISK_SPACE_LOW_RULE_CODE, "opened", "high", eventTimeMs, 1);
    }
    if (event.type === "disk_space_recovered") {
      transition(DISK_SPACE_LOW_RULE_CODE, "resolved", "high", eventTimeMs, 1);
    }
    if (!AUTH_FAILURE_EVENTS.has(event.type)) return;

    authenticationFailureTimes.push(eventTimeMs);
    pruneAuthenticationFailures(eventTimeMs);
    if (authenticationFailureTimes.length >= AUTH_FAILURE_THRESHOLD) {
      transition(AUTH_FAILURE_RULE_CODE, "opened", "medium", eventTimeMs, 5);
      return;
    }
    transition(AUTH_FAILURE_RULE_CODE, "resolved", "medium", eventTimeMs, 5);
  }

  function check(nowMs: number): void {
    monitorStartedAtMs ??= nowMs;
    pruneAuthenticationFailures(nowMs);
    if (authenticationFailureTimes.length < AUTH_FAILURE_THRESHOLD) {
      transition(AUTH_FAILURE_RULE_CODE, "resolved", "medium", nowMs, 5);
    }
    const heartbeatReferenceMs = lastHeartbeatMs ?? monitorStartedAtMs;
    if (nowMs - heartbeatReferenceMs > heartbeatTimeoutMs) {
      transition(
        PIPELINE_MISSING_RULE_CODE,
        "opened",
        "high",
        nowMs,
        Math.ceil(heartbeatTimeoutMs / 60_000),
      );
    }
    const egressObserverHeartbeatReferenceMs =
      lastEgressObserverHeartbeatMs ?? monitorStartedAtMs;
    if (nowMs - egressObserverHeartbeatReferenceMs > heartbeatTimeoutMs) {
      transition(
        EGRESS_OBSERVER_MISSING_RULE_CODE,
        "opened",
        "high",
        nowMs,
        Math.ceil(heartbeatTimeoutMs / 60_000),
      );
    }
  }

  return { observe, check };
}
