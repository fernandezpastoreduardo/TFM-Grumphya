import type {
  SecurityAlertEvidence,
  SecurityAlertRuleCode,
} from "./security-alert-evidence-store";
import type { SecurityEvent } from "./security-event";

const AUTHENTICATION_RULE = "AUTH_FAILURE_BURST";
const EXTRACTION_RULE = "EXTRACTION_PATTERN";

export type SecurityAlertEvidenceContext = {
  eventCount?: number;
  authenticationCategories?: Array<
    | "authentication_failed"
    | "authentication_rate_limited"
    | "credential_rejected"
    | "authorization_denied"
    | "resource_access_denied"
  >;
  lastHeartbeatUtc?: string | null;
};

export function mapSecurityAlertEvidence(
  ruleCode: SecurityAlertRuleCode,
  event: SecurityEvent | undefined,
  context: SecurityAlertEvidenceContext = {},
): SecurityAlertEvidence {
  switch (ruleCode) {
    case AUTHENTICATION_RULE:
      return mapAuthenticationEvidence(event, context);
    case "PRIVILEGED_ACTION":
      return {
        type: "privileged_action",
        actorClass: event?.actorClass === "admin" ? "admin" : "service",
        result: "success",
      };
    case "EVENT_PIPELINE_MISSING":
      return mapHeartbeatEvidence("event_pipeline", context);
    case "EGRESS_OBSERVER_MISSING":
      return mapHeartbeatEvidence("egress_observer", context);
    case EXTRACTION_RULE:
      return mapExtractionEvidence(event, context);
    case "DATABASE_NEW_ORIGIN":
      return mapDatabaseOrigin(event);
    case "DATABASE_PRIVILEGE_CHANGE":
      return mapDatabasePrivilegeChange(event);
    case "SENSITIVE_READ_VOLUME":
      return {
        type: "sensitive_read",
        route: event?.route ?? "/system/host",
        responseBytesRange: "100k+",
        eventCount: context.eventCount ?? 1,
        windowSeconds: 60,
      };
    case "DISK_SPACE_LOW":
      return mapDiskSpaceEvidence(event);
    case "EGRESS_NEW_DESTINATION":
      return mapUnexpectedDestinationEvidence(event);
    case "EGRESS_VOLUME_HIGH":
      return mapHighVolumeEvidence(event);
  }
}

function mapAuthenticationEvidence(
  event: SecurityEvent | undefined,
  context: SecurityAlertEvidenceContext,
): SecurityAlertEvidence {
  const category = getAuthenticationCategory(event?.type);
  const categories = context.authenticationCategories ?? [category];
  return {
    type: "authentication_failures",
    eventCount: context.eventCount ?? 1,
    windowSeconds: 300,
    categories: [...new Set(categories)],
  };
}

function getAuthenticationCategory(
  eventType: SecurityEvent["type"] | undefined,
): Extract<
  SecurityEvent["type"],
  | "authentication_failed"
  | "authentication_rate_limited"
  | "credential_rejected"
  | "authorization_denied"
  | "resource_access_denied"
> {
  if (
    eventType === "authentication_failed" ||
    eventType === "authentication_rate_limited" ||
    eventType === "credential_rejected" ||
    eventType === "authorization_denied" ||
    eventType === "resource_access_denied"
  ) {
    return eventType;
  }
  return "authentication_failed";
}

function mapHeartbeatEvidence(
  source: "event_pipeline" | "egress_observer",
  context: SecurityAlertEvidenceContext,
): SecurityAlertEvidence {
  return {
    type: "heartbeat_missing",
    source,
    lastHeartbeatUtc: context.lastHeartbeatUtc ?? null,
    timeoutSeconds: 120,
  };
}

function mapExtractionEvidence(
  event: SecurityEvent | undefined,
  context: SecurityAlertEvidenceContext,
): SecurityAlertEvidence {
  const eventCount =
    event?.extractionEvidence?.eventCount ?? context.eventCount ?? null;
  return {
    type: "extraction_pattern",
    route: event?.route ?? "/api/account/{resource}",
    eventCount,
    eventCountStatus: eventCount === null ? "unavailable" : "measured",
    responseBytesRange:
      event?.extractionEvidence?.responseBytesRange ?? "100k+",
    windowSeconds: event?.extractionEvidence?.windowSeconds ?? 600,
  };
}

function mapDatabaseOrigin(
  event: SecurityEvent | undefined,
): SecurityAlertEvidence {
  const evidence = event?.databaseEvidence;
  return {
    type: "database_origin",
    applicationClass:
      evidence?.type === "origin" ? evidence.applicationClass : "unknown",
    roleClass: evidence?.type === "origin" ? evidence.roleClass : "unknown",
  };
}

function mapDatabasePrivilegeChange(
  event: SecurityEvent | undefined,
): SecurityAlertEvidence {
  const evidence = event?.databaseEvidence;
  return {
    type: "database_privilege_change",
    operation:
      evidence?.type === "privilege_change" ? evidence.operation : "unknown",
    actorClass:
      evidence?.type === "privilege_change" ? evidence.actorClass : "unknown",
  };
}

function mapDiskSpaceEvidence(
  event: SecurityEvent | undefined,
): SecurityAlertEvidence {
  const evidence = event?.diskEvidence;
  return {
    type: "disk_space",
    scope: "monitor_filesystem",
    condition: evidence?.condition ?? "low",
    freePercent: evidence?.freePercent ?? null,
    thresholdPercent: evidence?.thresholdPercent ?? null,
    measurementStatus: evidence ? "measured" : "unavailable",
  };
}

function mapUnexpectedDestinationEvidence(
  event: SecurityEvent | undefined,
): SecurityAlertEvidence {
  const evidence = event?.egressEvidence;
  if (!evidence || evidence.ruleCode !== "EGRESS_NEW_DESTINATION") {
    return {
      type: "egress_destination",
      project: "unknown",
      service: "unknown",
      destinationIp: null,
      destinationPort: null,
      protocol: "unknown",
      connectionCount: null,
      evidenceTruncated: false,
      outboundBytes: null,
      byteMeasurement: "unavailable",
      reasonCode: "evidence_unavailable",
      policySha256: null,
      windowSeconds: 60,
    };
  }
  return {
    type: "egress_destination",
    project: evidence.project,
    service: evidence.service,
    destinationIp: evidence.destinationAddress,
    destinationPort: evidence.destinationPort,
    protocol: evidence.protocol,
    connectionCount: evidence.connectionCount,
    outboundBytes: evidence.outboundBytes,
    byteMeasurement: evidence.byteMeasurement,
    reasonCode: "destination_not_allowlisted",
    policySha256: evidence.policySha256,
    windowSeconds: evidence.windowSeconds,
    evidenceTruncated: evidence.evidenceTruncated,
  };
}

function mapHighVolumeEvidence(
  event: SecurityEvent | undefined,
): SecurityAlertEvidence {
  const evidence = event?.egressEvidence;
  if (!evidence || evidence.ruleCode !== "EGRESS_VOLUME_HIGH") {
    return {
      type: "egress_volume",
      project: "unknown",
      service: "unknown",
      outboundBytes: null,
      thresholdBytes: null,
      countersComplete: false,
      windowSeconds: 60,
      policySha256: null,
    };
  }
  return {
    type: "egress_volume",
    project: evidence.project,
    service: evidence.service,
    outboundBytes: evidence.outboundBytes,
    thresholdBytes: evidence.thresholdBytes,
    countersComplete: evidence.byteMeasurement === "measured",
    windowSeconds: evidence.windowSeconds,
    policySha256: evidence.policySha256,
  };
}
