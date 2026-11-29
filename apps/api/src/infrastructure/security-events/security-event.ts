import { forwardSecurityEvent } from "./security-event-udp-forwarder";

export const SECURITY_EVENT_TYPES = [
  "authentication_failed",
  "authentication_succeeded",
  "authentication_rate_limited",
  "authorization_denied",
  "resource_access_denied",
  "credential_rejected",
  "token_refreshed",
  "token_revoked",
  "session_ended",
  "plan_changed",
  "privileged_action",
  "sensitive_read",
  "security_challenge_required",
  "security_rate_limited",
  "database_session",
  "database_privilege_change",
  "pipeline_health",
  "extraction_anomaly",
  "database_unexpected_session",
  "disk_space_low",
  "disk_space_recovered",
  "egress_unexpected_destination",
  "egress_volume_high",
  "egress_observer_health",
  "csp_violation",
] as const;

export const SECURITY_EVENT_SEVERITIES = ["low", "medium", "high"] as const;
export const SECURITY_EVENT_RESULTS = [
  "success",
  "failure",
  "blocked",
] as const;
export const SECURITY_EVENT_ACTOR_CLASSES = [
  "anonymous",
  "account",
  "admin",
  "service",
  "database",
] as const;
export const SECURITY_EVENT_QUANTITY_RANGES = [
  "none",
  "single",
  "2-9",
  "10-49",
  "50-99",
  "100+",
] as const;
export const SECURITY_EVENT_ROUTES = [
  "/api/auth/login",
  "/api/auth/refresh",
  "/api/auth/logout",
  "/api/auth/password-reset",
  "/api/account",
  "/api/account/{id}",
  "/api/account/{resource}",
  "/api/admin/{resource}",
  "/api/contact-messages",
  "/api/contact-messages/{messageId}/confirmation/retry",
  "/api/registration",
  "/api/evaluation-process",
  "/api/roast",
  "/api/internal/{resource}",
  "/api/{resource}",
  "/api/unknown",
  "/system/postgresql",
  "/system/host",
] as const;
export const SECURITY_EVENT_RESPONSE_BYTE_RANGES = [
  "0-1k",
  "1k-10k",
  "10k-100k",
  "100k+",
] as const;

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UTC_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const REQUIRED_FIELDS = [
  "type",
  "severity",
  "result",
  "route",
  "actorClass",
  "timestampUtc",
  "requestId",
] as const;
const OPTIONAL_FIELDS = [
  "statusCode",
  "quantityRange",
  "responseBytesRange",
] as const;

export type SecurityEvent = {
  type: (typeof SECURITY_EVENT_TYPES)[number];
  severity: (typeof SECURITY_EVENT_SEVERITIES)[number];
  result: (typeof SECURITY_EVENT_RESULTS)[number];
  route: (typeof SECURITY_EVENT_ROUTES)[number];
  actorClass: (typeof SECURITY_EVENT_ACTOR_CLASSES)[number];
  timestampUtc: string;
  requestId: string;
  statusCode?: number;
  quantityRange?: (typeof SECURITY_EVENT_QUANTITY_RANGES)[number];
  responseBytesRange?: (typeof SECURITY_EVENT_RESPONSE_BYTE_RANGES)[number];
};

function isOneOf<Value extends string>(
  value: unknown,
  values: readonly Value[],
): value is Value {
  return typeof value === "string" && values.includes(value as Value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !UTC_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}

function isEgressEvent(
  value: SecurityEvent["type"],
): value is "egress_unexpected_destination" | "egress_volume_high" {
  return (
    value === "egress_unexpected_destination" || value === "egress_volume_high"
  );
}

function isEgressObserverHealthEvent(
  value: SecurityEvent["type"],
): value is "egress_observer_health" {
  return value === "egress_observer_health";
}

function isCspViolationEvent(value: SecurityEvent["type"]): boolean {
  return value === "csp_violation";
}

export function parseSecurityEvent(input: unknown): SecurityEvent {
  if (!isRecord(input)) {
    throw new TypeError("Security event must be an object.");
  }

  const allowedFields = new Set<string>([
    ...REQUIRED_FIELDS,
    ...OPTIONAL_FIELDS,
  ]);
  if (Object.keys(input).some((key) => !allowedFields.has(key))) {
    throw new TypeError("Security event contains an unapproved field.");
  }

  for (const key of REQUIRED_FIELDS) {
    if (!(key in input)) {
      throw new TypeError("Security event is missing a required field.");
    }
  }

  if (
    !isOneOf(input.type, SECURITY_EVENT_TYPES) ||
    !isOneOf(input.severity, SECURITY_EVENT_SEVERITIES) ||
    !isOneOf(input.result, SECURITY_EVENT_RESULTS) ||
    !isOneOf(input.route, SECURITY_EVENT_ROUTES) ||
    !isOneOf(input.actorClass, SECURITY_EVENT_ACTOR_CLASSES) ||
    !isUtcTimestamp(input.timestampUtc) ||
    typeof input.requestId !== "string" ||
    !UUID_V4_PATTERN.test(input.requestId)
  ) {
    throw new TypeError("Security event contains an invalid value.");
  }

  if (
    isEgressEvent(input.type) &&
    (input.severity !== "high" ||
      input.result !== "success" ||
      input.route !== "/system/host" ||
      input.actorClass !== "service" ||
      "statusCode" in input ||
      "quantityRange" in input ||
      "responseBytesRange" in input)
  ) {
    throw new TypeError("Security event contains an invalid value.");
  }

  if (
    isEgressObserverHealthEvent(input.type) &&
    (input.severity !== "low" ||
      input.result !== "success" ||
      input.route !== "/system/host" ||
      input.actorClass !== "service" ||
      "statusCode" in input ||
      "quantityRange" in input ||
      "responseBytesRange" in input)
  ) {
    throw new TypeError("Security event contains an invalid value.");
  }

  if (
    isCspViolationEvent(input.type) &&
    (input.severity !== "low" ||
      input.result !== "success" ||
      input.route !== "/api/{resource}" ||
      input.actorClass !== "anonymous" ||
      input.statusCode !== 204 ||
      !("quantityRange" in input) ||
      "responseBytesRange" in input)
  ) {
    throw new TypeError("Security event contains an invalid value.");
  }

  if (
    "statusCode" in input &&
    (typeof input.statusCode !== "number" ||
      !Number.isInteger(input.statusCode) ||
      input.statusCode < 100 ||
      input.statusCode > 599)
  ) {
    throw new TypeError("Security event status code is invalid.");
  }

  if (
    "quantityRange" in input &&
    !isOneOf(input.quantityRange, SECURITY_EVENT_QUANTITY_RANGES)
  ) {
    throw new TypeError("Security event quantity range is invalid.");
  }
  if (
    "responseBytesRange" in input &&
    !isOneOf(input.responseBytesRange, SECURITY_EVENT_RESPONSE_BYTE_RANGES)
  ) {
    throw new TypeError("Security event response byte range is invalid.");
  }

  const event: SecurityEvent = {
    type: input.type,
    severity: input.severity,
    result: input.result,
    route: input.route,
    actorClass: input.actorClass,
    timestampUtc: input.timestampUtc,
    requestId: input.requestId,
  };
  if ("statusCode" in input) event.statusCode = input.statusCode as number;
  if ("quantityRange" in input) {
    event.quantityRange = input.quantityRange as SecurityEvent["quantityRange"];
  }
  if ("responseBytesRange" in input) {
    event.responseBytesRange =
      input.responseBytesRange as SecurityEvent["responseBytesRange"];
  }
  return event;
}

type SecurityEventWriter = (serializedEvent: string) => unknown;
type SecurityEventEnabled = () => boolean;
type SecurityEventFailureReporter = () => unknown;
type SecurityEventForwarder = (serializedEvent: string) => unknown;
const SECURITY_EVENT_WRITE_FAILURE = "Security event logging failed.\n";

function areSecurityEventsEnabled(): boolean {
  return process.env.SECURITY_EVENTS_ENABLED !== "false";
}

function writeSecurityEvent(serializedEvent: string): void {
  process.stdout.write(serializedEvent);
}

function reportSecurityEventWriteFailure(): void {
  try {
    process.stderr.write(SECURITY_EVENT_WRITE_FAILURE);
  } catch {
    // There is no safe secondary channel if stderr is also unavailable.
  }
}

export function createSecurityEventEmitter(
  write: SecurityEventWriter = writeSecurityEvent,
  isEnabled: SecurityEventEnabled = areSecurityEventsEnabled,
  reportWriteFailure: SecurityEventFailureReporter = reportSecurityEventWriteFailure,
  forwardEvent: SecurityEventForwarder = forwardSecurityEvent,
): (input: unknown) => SecurityEvent {
  return (input) => {
    const event = parseSecurityEvent(input);
    if (!isEnabled()) return event;
    const serializedEvent = `${JSON.stringify(event)}\n`;
    try {
      write(serializedEvent);
    } catch {
      try {
        reportWriteFailure();
      } catch {
        // Security telemetry must not change the result of the protected operation.
      }
    }
    try {
      forwardEvent(serializedEvent);
    } catch {
      // The isolated monitor is best-effort; heartbeat monitoring detects prolonged loss.
    }
    return event;
  };
}

export const emitSecurityEvent = createSecurityEventEmitter();
