import { isIP } from "node:net";
import {
  SECURITY_ALERT_RULE_CODES,
  type AuthenticationEvidence,
  type DatabaseOriginEvidence,
  type DatabasePrivilegeEvidence,
  type DiskSpaceEvidence,
  type EgressDestinationEvidence,
  type EgressVolumeEvidence,
  type ExtractionEvidence,
  type HeartbeatEvidence,
  type PrivilegedActionEvidence,
  type SensitiveReadEvidence,
  type SecurityAlertEvidence,
  type SecurityAlertEvidenceRecord,
  type SecurityAlertRuleCode,
  type SecurityInvestigationUpdate,
} from "./security-alert-evidence-contracts";
import { parseSecurityRequestContext } from "./security-request-context";

const SHA_PATTERN = /^[0-9a-f]{40}$/u;
const HASH_PATTERN = /^[a-f0-9]{64}$/u;
const ALERT_ID_PATTERN =
  /^SEC-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/u;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/iu;
const UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const SCOPE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/u;

export function parseSecurityAlertEvidenceRecord(
  input: unknown,
): SecurityAlertEvidenceRecord {
  if (!isRecord(input))
    throw new TypeError("Security alert evidence is invalid.");
  assertExactKeys(
    input,
    [
      "alertId",
      "eventId",
      "ruleCode",
      "state",
      "severity",
      "observedAtUtc",
      "windowMinutes",
      "releaseSha",
      "evidence",
      "requestContext",
    ],
    "requestContext",
  );
  const alertId = parseAlertId(input.alertId);
  if (!isUuid(input.eventId))
    throw new TypeError("Security event identifier is invalid.");
  if (!isOneOf(input.ruleCode, SECURITY_ALERT_RULE_CODES))
    throw new TypeError("Security alert rule is invalid.");
  if (!isOneOf(input.state, ["opened", "resolved", "triggered"] as const))
    throw new TypeError("Security alert state is invalid.");
  if (!isOneOf(input.severity, ["medium", "high"] as const))
    throw new TypeError("Security alert severity is invalid.");
  if (!isUtc(input.observedAtUtc))
    throw new TypeError("Security alert timestamp is invalid.");
  if (!isIntegerInRange(input.windowMinutes, 1, 1_440))
    throw new TypeError("Security alert window is invalid.");
  if (
    typeof input.releaseSha !== "string" ||
    !SHA_PATTERN.test(input.releaseSha)
  )
    throw new TypeError("Security alert release identity is invalid.");
  const evidence = parseEvidence(input.evidence);
  assertEvidenceRuleMatches(input.ruleCode, evidence);
  const record: SecurityAlertEvidenceRecord = {
    alertId,
    eventId: input.eventId,
    ruleCode: input.ruleCode,
    state: input.state,
    severity: input.severity,
    observedAtUtc: input.observedAtUtc,
    windowMinutes: input.windowMinutes,
    releaseSha: input.releaseSha,
    evidence,
  };
  if (Object.hasOwn(input, "requestContext")) {
    record.requestContext = parseSecurityRequestContext(input.requestContext);
  }
  return record;
}

export function parseEvidence(input: unknown): SecurityAlertEvidence {
  if (!isRecord(input) || typeof input.type !== "string")
    throw new TypeError("Security evidence type is invalid.");
  switch (input.type) {
    case "egress_destination": {
      assertExactKeys(input, [
        "type",
        "project",
        "service",
        "destinationIp",
        "destinationPort",
        "protocol",
        "connectionCount",
        "evidenceTruncated",
        "outboundBytes",
        "byteMeasurement",
        "reasonCode",
        "policySha256",
        "windowSeconds",
      ]);
      if (
        !isScope(input.project) ||
        !isScope(input.service) ||
        !(
          input.destinationIp === null ||
          (typeof input.destinationIp === "string" &&
            isIP(input.destinationIp) !== 0)
        ) ||
        !(
          input.destinationPort === null ||
          isIntegerInRange(input.destinationPort, 1, 65_535)
        ) ||
        !isOneOf(input.protocol, ["tcp", "udp", "unknown"] as const)
      )
        throw new TypeError("Egress destination evidence is invalid.");
      if (
        !isNullableCount(input.connectionCount) ||
        typeof input.evidenceTruncated !== "boolean" ||
        !isNullableCount(input.outboundBytes)
      )
        throw new TypeError("Egress measurement is invalid.");
      if (
        !isOneOf(input.byteMeasurement, ["measured", "unavailable"] as const) ||
        (input.byteMeasurement === "measured") !==
          (input.outboundBytes !== null)
      )
        throw new TypeError("Egress byte measurement status is invalid.");
      if (
        !isOneOf(input.reasonCode, [
          "destination_not_allowlisted",
          "evidence_unavailable",
        ] as const) ||
        !(
          input.policySha256 === null ||
          (typeof input.policySha256 === "string" &&
            HASH_PATTERN.test(input.policySha256))
        ) ||
        !isIntegerInRange(input.windowSeconds, 1, 3_600)
      )
        throw new TypeError("Egress rule evidence is invalid.");
      return input as unknown as EgressDestinationEvidence;
    }
    case "egress_volume": {
      assertExactKeys(input, [
        "type",
        "project",
        "service",
        "outboundBytes",
        "thresholdBytes",
        "countersComplete",
        "windowSeconds",
        "policySha256",
      ]);
      if (
        !isScope(input.project) ||
        !isScope(input.service) ||
        !isNullableCount(input.outboundBytes) ||
        !(
          input.thresholdBytes === null ||
          isIntegerInRange(input.thresholdBytes, 1, Number.MAX_SAFE_INTEGER)
        ) ||
        typeof input.countersComplete !== "boolean" ||
        !isIntegerInRange(input.windowSeconds, 1, 3_600) ||
        !(
          input.policySha256 === null ||
          (typeof input.policySha256 === "string" &&
            HASH_PATTERN.test(input.policySha256))
        ) ||
        input.countersComplete !== (input.outboundBytes !== null)
      )
        throw new TypeError("Egress volume evidence is invalid.");
      return input as unknown as EgressVolumeEvidence;
    }
    case "authentication_failures": {
      assertExactKeys(input, [
        "type",
        "eventCount",
        "windowSeconds",
        "categories",
      ]);
      const categories = [
        "authentication_failed",
        "authentication_rate_limited",
        "credential_rejected",
        "authorization_denied",
        "resource_access_denied",
      ] as const;
      if (
        !isIntegerInRange(input.eventCount, 1, 1_000_000) ||
        !isIntegerInRange(input.windowSeconds, 1, 86_400) ||
        !isStringArray(input.categories, categories, 5)
      )
        throw new TypeError("Authentication evidence is invalid.");
      return input as unknown as AuthenticationEvidence;
    }
    case "privileged_action":
      assertExactKeys(input, ["type", "actorClass", "result"]);
      if (
        !isOneOf(input.actorClass, ["admin", "service"] as const) ||
        input.result !== "success"
      )
        throw new TypeError("Privileged action evidence is invalid.");
      return input as unknown as PrivilegedActionEvidence;
    case "heartbeat_missing":
      assertExactKeys(input, [
        "type",
        "source",
        "lastHeartbeatUtc",
        "timeoutSeconds",
      ]);
      if (
        !isOneOf(input.source, [
          "event_pipeline",
          "egress_observer",
        ] as const) ||
        !(input.lastHeartbeatUtc === null || isUtc(input.lastHeartbeatUtc)) ||
        !isIntegerInRange(input.timeoutSeconds, 1, 86_400)
      )
        throw new TypeError("Heartbeat evidence is invalid.");
      return input as unknown as HeartbeatEvidence;
    case "extraction_pattern":
      assertExactKeys(input, [
        "type",
        "route",
        "eventCount",
        "eventCountStatus",
        "responseBytesRange",
        "windowSeconds",
      ]);
      if (
        !isSafeRoute(input.route) ||
        !isNullableCount(input.eventCount) ||
        (input.eventCount !== null && input.eventCount < 1) ||
        !isOneOf(input.eventCountStatus, [
          "measured",
          "unavailable",
        ] as const) ||
        (input.eventCountStatus === "measured") !==
          (input.eventCount !== null) ||
        !isOneOf(input.responseBytesRange, [
          "0-1k",
          "1k-10k",
          "10k-100k",
          "100k+",
        ] as const) ||
        !isIntegerInRange(input.windowSeconds, 1, 86_400)
      )
        throw new TypeError("Extraction evidence is invalid.");
      return input as unknown as ExtractionEvidence;
    case "database_origin":
      assertExactKeys(input, ["type", "applicationClass", "roleClass"]);
      if (
        !isOneOf(input.applicationClass, ["approved", "unknown"] as const) ||
        !isOneOf(input.roleClass, [
          "runtime",
          "migration",
          "operator",
          "unknown",
        ] as const)
      )
        throw new TypeError("Database origin evidence is invalid.");
      return input as unknown as DatabaseOriginEvidence;
    case "database_privilege_change":
      assertExactKeys(input, ["type", "operation", "actorClass"]);
      if (
        !isOneOf(input.operation, ["grant", "revoke", "unknown"] as const) ||
        !isOneOf(input.actorClass, [
          "runtime",
          "migration",
          "operator",
          "unknown",
        ] as const)
      )
        throw new TypeError("Database privilege evidence is invalid.");
      return input as unknown as DatabasePrivilegeEvidence;
    case "sensitive_read":
      assertExactKeys(input, [
        "type",
        "route",
        "responseBytesRange",
        "eventCount",
        "windowSeconds",
      ]);
      if (
        !isSafeRoute(input.route) ||
        input.responseBytesRange !== "100k+" ||
        !isIntegerInRange(input.eventCount, 1, 1_000_000) ||
        !isIntegerInRange(input.windowSeconds, 1, 86_400)
      )
        throw new TypeError("Sensitive read evidence is invalid.");
      return input as unknown as SensitiveReadEvidence;
    case "disk_space":
      assertExactKeys(input, [
        "type",
        "scope",
        "condition",
        "freePercent",
        "thresholdPercent",
        "measurementStatus",
      ]);
      if (
        input.scope !== "monitor_filesystem" ||
        !isOneOf(input.condition, ["low", "recovered"] as const) ||
        !isNullablePercent(input.freePercent) ||
        !isNullablePercent(input.thresholdPercent) ||
        !isOneOf(input.measurementStatus, [
          "measured",
          "unavailable",
        ] as const) ||
        (input.measurementStatus === "measured" &&
          (input.freePercent === null ||
            input.thresholdPercent === null ||
            (input.condition === "low" &&
              input.freePercent > input.thresholdPercent) ||
            (input.condition === "recovered" &&
              input.freePercent < input.thresholdPercent))) ||
        (input.measurementStatus === "unavailable" &&
          (input.freePercent !== null || input.thresholdPercent !== null))
      )
        throw new TypeError("Disk space evidence is invalid.");
      return input as unknown as DiskSpaceEvidence;
    default:
      throw new TypeError("Security evidence type is not supported.");
  }
}

export function assertEvidenceRuleMatches(
  ruleCode: SecurityAlertRuleCode,
  evidence: SecurityAlertEvidence,
): void {
  const typeByRule: Record<
    SecurityAlertRuleCode,
    SecurityAlertEvidence["type"]
  > = {
    AUTH_FAILURE_BURST: "authentication_failures",
    PRIVILEGED_ACTION: "privileged_action",
    EVENT_PIPELINE_MISSING: "heartbeat_missing",
    EGRESS_OBSERVER_MISSING: "heartbeat_missing",
    EXTRACTION_PATTERN: "extraction_pattern",
    DATABASE_NEW_ORIGIN: "database_origin",
    DATABASE_PRIVILEGE_CHANGE: "database_privilege_change",
    SENSITIVE_READ_VOLUME: "sensitive_read",
    DISK_SPACE_LOW: "disk_space",
    EGRESS_NEW_DESTINATION: "egress_destination",
    EGRESS_VOLUME_HIGH: "egress_volume",
  };
  if (typeByRule[ruleCode] !== evidence.type)
    throw new TypeError("Security evidence does not match its rule.");
  if (
    ruleCode === "EVENT_PIPELINE_MISSING" &&
    (evidence as HeartbeatEvidence).source !== "event_pipeline"
  )
    throw new TypeError("Heartbeat source does not match its rule.");
  if (
    ruleCode === "EGRESS_OBSERVER_MISSING" &&
    (evidence as HeartbeatEvidence).source !== "egress_observer"
  )
    throw new TypeError("Heartbeat source does not match its rule.");
}

export function parseInvestigationUpdate(
  input: unknown,
): SecurityInvestigationUpdate {
  if (!isRecord(input))
    throw new TypeError("Security investigation update is invalid.");
  assertExactKeys(input, ["state", "classification", "justification"]);
  const states = [
    "pending",
    "investigating",
    "legitimate_activity",
    "confirmed_incident",
    "inconclusive",
    "resolved",
  ] as const;
  const classifications = [
    "dns_rotation",
    "approved_service",
    "monitoring_traffic",
    "configuration_error",
    "confirmed_attack",
    "no_sufficient_evidence",
    "other",
  ] as const;
  const justifications = [
    "policy_allowlist_verified",
    "change_record_verified",
    "known_service_verified",
    "incident_response_opened",
    "historical_evidence_unavailable",
    "evidence_incomplete",
    "other",
  ] as const;
  if (
    !isOneOf(input.state, states) ||
    !isOneOf(input.classification, classifications) ||
    !isOneOf(input.justification, justifications)
  )
    throw new TypeError("Security investigation update is invalid.");
  return {
    state: input.state,
    classification: input.classification,
    justification: input.justification,
  };
}

export function hasSameEventEvidence(
  existing: SecurityAlertEvidenceRecord,
  candidate: SecurityAlertEvidenceRecord,
): boolean {
  return (
    existing.eventId === candidate.eventId &&
    existing.ruleCode === candidate.ruleCode &&
    existing.state === candidate.state &&
    existing.severity === candidate.severity &&
    existing.observedAtUtc === candidate.observedAtUtc &&
    existing.windowMinutes === candidate.windowMinutes &&
    existing.releaseSha === candidate.releaseSha &&
    JSON.stringify(existing.evidence) === JSON.stringify(candidate.evidence) &&
    JSON.stringify(existing.requestContext) ===
      JSON.stringify(candidate.requestContext)
  );
}

export function parseAlertId(input: unknown): string {
  if (typeof input !== "string" || !ALERT_ID_PATTERN.test(input)) {
    throw new TypeError("Security alert identifier is invalid.");
  }
  return input;
}

export function isUtc(input: unknown): input is string {
  if (typeof input !== "string" || !UTC_PATTERN.test(input)) return false;
  const milliseconds = Date.parse(input);
  return (
    Number.isFinite(milliseconds) &&
    new Date(milliseconds).toISOString() === input
  );
}

export function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID_PATTERN.test(input);
}

function isScope(input: unknown): input is string {
  return typeof input === "string" && SCOPE_PATTERN.test(input);
}

function isSafeRoute(input: unknown): input is string {
  return (
    typeof input === "string" &&
    /^\/(?:api|system)\/[a-zA-Z0-9_{}/-]{1,120}$/u.test(input)
  );
}

export function isIntegerInRange(
  input: unknown,
  minimum: number,
  maximum: number,
): input is number {
  return (
    typeof input === "number" &&
    Number.isSafeInteger(input) &&
    input >= minimum &&
    input <= maximum
  );
}

function isNullableCount(input: unknown): input is number | null {
  return input === null || isIntegerInRange(input, 0, Number.MAX_SAFE_INTEGER);
}

function isFiniteRange(
  input: unknown,
  minimum: number,
  maximum: number,
): input is number {
  return (
    typeof input === "number" &&
    Number.isFinite(input) &&
    input >= minimum &&
    input <= maximum
  );
}

function isNullablePercent(input: unknown): input is number | null {
  return input === null || isFiniteRange(input, 0, 100);
}

function isStringArray<Value extends string>(
  input: unknown,
  values: readonly Value[],
  maximum: number,
): input is Value[] {
  return (
    Array.isArray(input) &&
    input.length > 0 &&
    input.length <= maximum &&
    input.every((item) => isOneOf(item, values))
  );
}

export function isOneOf<Value extends string>(
  input: unknown,
  values: readonly Value[],
): input is Value {
  return typeof input === "string" && values.includes(input as Value);
}

export function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function assertExactKeys(
  input: Record<string, unknown>,
  keys: readonly string[],
  optionalKey?: string,
): void {
  if (
    Object.keys(input).some((key) => !keys.includes(key)) ||
    keys.some((key) => !(key in input) && key !== optionalKey) ||
    Object.keys(input).length < keys.length - (optionalKey ? 1 : 0) ||
    Object.keys(input).length > keys.length
  ) {
    throw new TypeError("Security evidence contains unapproved fields.");
  }
}
