import type { SecurityRequestContext } from "./security-request-context";

export const SECURITY_ALERT_EVIDENCE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const SECURITY_ALERT_EVIDENCE_MAX_BYTES = 32 * 1024 * 1024;
export const SECURITY_ALERT_EVIDENCE_MAX_RECORD_BYTES = 64 * 1024;
export const SECURITY_ALERT_EVIDENCE_MAX_RECORDS = 20_000;
export const SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT = 20;

export const INITIAL_INVESTIGATION: SecurityInvestigationUpdate = {
  state: "pending",
  classification: "no_sufficient_evidence",
  justification: "evidence_incomplete",
};

export const SECURITY_ALERT_RULE_CODES = [
  "AUTH_FAILURE_BURST",
  "PRIVILEGED_ACTION",
  "EVENT_PIPELINE_MISSING",
  "EGRESS_OBSERVER_MISSING",
  "EXTRACTION_PATTERN",
  "DATABASE_NEW_ORIGIN",
  "DATABASE_PRIVILEGE_CHANGE",
  "SENSITIVE_READ_VOLUME",
  "DISK_SPACE_LOW",
  "EGRESS_NEW_DESTINATION",
  "EGRESS_VOLUME_HIGH",
] as const;

export type SecurityAlertRuleCode = (typeof SECURITY_ALERT_RULE_CODES)[number];
export type SecurityAlertState = "opened" | "resolved" | "triggered";
export type SecurityAlertSeverity = "medium" | "high";

export type EgressDestinationEvidence = {
  type: "egress_destination";
  project: string;
  service: string;
  destinationIp: string | null;
  destinationPort: number | null;
  protocol: "tcp" | "udp" | "unknown";
  connectionCount: number | null;
  evidenceTruncated: boolean;
  outboundBytes: number | null;
  byteMeasurement: "measured" | "unavailable";
  reasonCode: "destination_not_allowlisted" | "evidence_unavailable";
  policySha256: string | null;
  windowSeconds: number;
};

export type EgressVolumeEvidence = {
  type: "egress_volume";
  project: string;
  service: string;
  outboundBytes: number | null;
  thresholdBytes: number | null;
  countersComplete: boolean;
  windowSeconds: number;
  policySha256: string | null;
};

export type AuthenticationEvidence = {
  type: "authentication_failures";
  eventCount: number;
  windowSeconds: number;
  categories: Array<
    | "authentication_failed"
    | "authentication_rate_limited"
    | "credential_rejected"
    | "authorization_denied"
    | "resource_access_denied"
  >;
};

export type PrivilegedActionEvidence = {
  type: "privileged_action";
  actorClass: "admin" | "service";
  result: "success";
};

export type HeartbeatEvidence = {
  type: "heartbeat_missing";
  source: "event_pipeline" | "egress_observer";
  lastHeartbeatUtc: string | null;
  timeoutSeconds: number;
};

export type ExtractionEvidence = {
  type: "extraction_pattern";
  route: string;
  eventCount: number | null;
  eventCountStatus: "measured" | "unavailable";
  responseBytesRange: "0-1k" | "1k-10k" | "10k-100k" | "100k+";
  windowSeconds: number;
};

export type DatabaseOriginEvidence = {
  type: "database_origin";
  applicationClass: "approved" | "unknown";
  roleClass: "runtime" | "migration" | "operator" | "unknown";
};

export type DatabasePrivilegeEvidence = {
  type: "database_privilege_change";
  operation: "grant" | "revoke" | "unknown";
  actorClass: "runtime" | "migration" | "operator" | "unknown";
};

export type SensitiveReadEvidence = {
  type: "sensitive_read";
  route: string;
  responseBytesRange: "100k+";
  eventCount: number;
  windowSeconds: number;
};

export type DiskSpaceEvidence = {
  type: "disk_space";
  scope: "monitor_filesystem";
  condition: "low" | "recovered";
  freePercent: number | null;
  thresholdPercent: number | null;
  measurementStatus: "measured" | "unavailable";
};

export type SecurityAlertEvidence =
  | EgressDestinationEvidence
  | EgressVolumeEvidence
  | AuthenticationEvidence
  | PrivilegedActionEvidence
  | HeartbeatEvidence
  | ExtractionEvidence
  | DatabaseOriginEvidence
  | DatabasePrivilegeEvidence
  | SensitiveReadEvidence
  | DiskSpaceEvidence;

export type SecurityAlertEvidenceRecord = {
  alertId: string;
  eventId: string;
  ruleCode: SecurityAlertRuleCode;
  state: SecurityAlertState;
  severity: SecurityAlertSeverity;
  observedAtUtc: string;
  windowMinutes: number;
  releaseSha: string;
  evidence: SecurityAlertEvidence;
  /** Request data observed by the API; absent on host/database events and older records. */
  requestContext?: SecurityRequestContext;
};

export type SecurityInvestigationState =
  | "pending"
  | "investigating"
  | "legitimate_activity"
  | "confirmed_incident"
  | "inconclusive"
  | "resolved";

export type SecurityInvestigationClassification =
  | "dns_rotation"
  | "approved_service"
  | "monitoring_traffic"
  | "configuration_error"
  | "confirmed_attack"
  | "no_sufficient_evidence"
  | "other";

export type SecurityInvestigationJustification =
  | "policy_allowlist_verified"
  | "change_record_verified"
  | "known_service_verified"
  | "incident_response_opened"
  | "historical_evidence_unavailable"
  | "evidence_incomplete"
  | "other";

export type SecurityInvestigationUpdate = {
  state: SecurityInvestigationState;
  classification: SecurityInvestigationClassification;
  justification: SecurityInvestigationJustification;
};

export type SecurityAlertEvidenceView = {
  alertId: string;
  eventIds: string[];
  records: SecurityAlertEvidenceRecord[];
  investigation: Array<SecurityInvestigationUpdate & { changedAtUtc: string }>;
  notifications: Array<{
    state: "submitted" | "failed";
    occurredAtUtc: string;
  }>;
  integrity: "valid";
};

export type SecurityAlertEvidenceStoreOptions = {
  filePath: string;
  integrityKey: Uint8Array;
  now?: () => number;
  createAlertId?: () => string;
};

export type SecurityAlertEvidenceStore = {
  appendAlert(
    input: Omit<SecurityAlertEvidenceRecord, "alertId"> & {
      alertId?: string;
    },
  ): Promise<{ alertId: string; persisted: true; duplicate: boolean }>;
  appendEvidence(
    alertId: string,
    eventId: string,
    observedAtUtc: string,
    evidence: SecurityAlertEvidence,
    metadata?: Partial<
      Pick<
        SecurityAlertEvidenceRecord,
        "state" | "severity" | "windowMinutes" | "releaseSha"
      >
    >,
    requestContext?: SecurityAlertEvidenceRecord["requestContext"],
  ): Promise<{ persisted: true; duplicate: boolean }>;
  updateInvestigation(
    alertId: string,
    update: SecurityInvestigationUpdate,
  ): Promise<void>;
  recordNotification(
    alertId: string,
    state: "submitted" | "failed",
    occurredAtUtc?: string,
  ): Promise<void>;
  findAlert(alertId: string): Promise<SecurityAlertEvidenceView | null>;
  listAlerts(): Promise<SecurityAlertEvidenceView[]>;
  verify(): Promise<{ entries: number; valid: true }>;
  pruneExpired(): Promise<{
    alertsRemoved: number;
    entriesRemoved: number;
    temporaryFilesRemoved: number;
  }>;
};
