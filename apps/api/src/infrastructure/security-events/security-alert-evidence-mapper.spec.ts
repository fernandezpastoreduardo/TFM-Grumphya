import { describe, expect, it } from "vitest";
import { mapSecurityAlertEvidence } from "./security-alert-evidence-mapper";
import { parseSecurityEvent } from "./security-event";

const REQUEST_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";
const TIMESTAMP_UTC = "2026-11-30T12:00:00.000Z";
const POLICY_SHA256 = "a".repeat(64);
const DESTINATION_IP = "203.0.113.48";
const PRIVATE_CANARY = "PRIVATE-IDEA-AND-TOKEN-CANARY";

function securityEvent(
  type: string,
  optionalFields: Record<string, unknown> = {},
) {
  return parseSecurityEvent({
    type,
    severity: "high",
    result: "success",
    route: "/system/host",
    actorClass: "service",
    timestampUtc: TIMESTAMP_UTC,
    requestId: REQUEST_ID,
    ...optionalFields,
  });
}

describe("security alert evidence mapper", () => {
  it("maps destination evidence without converting unknown byte counts to zero", () => {
    const event = securityEvent("egress_unexpected_destination", {
      egressEvidence: {
        ruleCode: "EGRESS_NEW_DESTINATION",
        project: "grumphya",
        service: "api",
        destinationAddress: DESTINATION_IP,
        destinationPort: 443,
        protocol: "tcp",
        connectionCount: 2,
        outboundBytes: null,
        byteMeasurement: "unavailable",
        evidenceTruncated: true,
        reason: "destination_not_allowlisted",
        policySha256: POLICY_SHA256,
        windowSeconds: 30,
        releaseSha: "7bcb4d749e59ca070d736030e0b513dfbfbcdec5",
      },
    });

    expect(mapSecurityAlertEvidence("EGRESS_NEW_DESTINATION", event)).toEqual({
      type: "egress_destination",
      project: "grumphya",
      service: "api",
      destinationIp: DESTINATION_IP,
      destinationPort: 443,
      protocol: "tcp",
      connectionCount: 2,
      evidenceTruncated: true,
      outboundBytes: null,
      byteMeasurement: "unavailable",
      reasonCode: "destination_not_allowlisted",
      policySha256: POLICY_SHA256,
      windowSeconds: 30,
    });
  });

  it("maps high-volume evidence and makes incomplete counters explicit", () => {
    const event = securityEvent("egress_volume_high", {
      egressEvidence: {
        ruleCode: "EGRESS_VOLUME_HIGH",
        project: "grumphya",
        service: "api",
        destinationPort: 443,
        protocol: "tcp",
        connectionCount: 1,
        outboundBytes: null,
        byteMeasurement: "unavailable",
        reason: "service_volume_threshold_exceeded",
        policySha256: POLICY_SHA256,
        windowSeconds: 30,
        thresholdBytes: 2_000,
        releaseSha: "7bcb4d749e59ca070d736030e0b513dfbfbcdec5",
      },
    });

    expect(mapSecurityAlertEvidence("EGRESS_VOLUME_HIGH", event)).toEqual({
      type: "egress_volume",
      project: "grumphya",
      service: "api",
      outboundBytes: null,
      thresholdBytes: 2_000,
      countersComplete: false,
      windowSeconds: 30,
      policySha256: POLICY_SHA256,
    });
  });

  it("maps authentication aggregates and deduplicates their closed categories", () => {
    const event = securityEvent("credential_rejected");

    expect(
      mapSecurityAlertEvidence("AUTH_FAILURE_BURST", event, {
        eventCount: 8,
        authenticationCategories: [
          "authentication_failed",
          "credential_rejected",
          "authentication_failed",
        ],
      }),
    ).toEqual({
      type: "authentication_failures",
      eventCount: 8,
      windowSeconds: 300,
      categories: ["authentication_failed", "credential_rejected"],
    });
  });

  it("maps heartbeat source and last known time without inventing a heartbeat", () => {
    expect(
      mapSecurityAlertEvidence("EVENT_PIPELINE_MISSING", undefined, {
        lastHeartbeatUtc: "2026-11-30T11:58:00.000Z",
      }),
    ).toEqual({
      type: "heartbeat_missing",
      source: "event_pipeline",
      lastHeartbeatUtc: "2026-11-30T11:58:00.000Z",
      timeoutSeconds: 120,
    });
    expect(
      mapSecurityAlertEvidence("EGRESS_OBSERVER_MISSING", undefined, {
        lastHeartbeatUtc: null,
      }),
    ).toMatchObject({
      type: "heartbeat_missing",
      source: "egress_observer",
      lastHeartbeatUtc: null,
    });
  });

  it("maps normalized PostgreSQL origin and privilege categories", () => {
    const originEvent = securityEvent("database_unexpected_session", {
      route: "/system/postgresql",
      actorClass: "database",
      databaseEvidence: {
        type: "origin",
        applicationClass: "unknown",
        roleClass: "operator",
      },
    });
    const privilegeEvent = securityEvent("database_privilege_change", {
      route: "/system/postgresql",
      actorClass: "database",
      databaseEvidence: {
        type: "privilege_change",
        operation: "revoke",
        actorClass: "migration",
      },
    });

    expect(
      mapSecurityAlertEvidence("DATABASE_NEW_ORIGIN", originEvent),
    ).toEqual({
      type: "database_origin",
      applicationClass: "unknown",
      roleClass: "operator",
    });
    expect(
      mapSecurityAlertEvidence("DATABASE_PRIVILEGE_CHANGE", privilegeEvent),
    ).toEqual({
      type: "database_privilege_change",
      operation: "revoke",
      actorClass: "migration",
    });
  });

  it("maps sensitive reads to a route template and aggregates", () => {
    const event = securityEvent("sensitive_read", {
      route: "/api/account/{resource}",
      responseBytesRange: "100k+",
    });

    expect(
      mapSecurityAlertEvidence("SENSITIVE_READ_VOLUME", event, {
        eventCount: 4,
      }),
    ).toEqual({
      type: "sensitive_read",
      route: "/api/account/{resource}",
      responseBytesRange: "100k+",
      eventCount: 4,
      windowSeconds: 60,
    });
  });

  it("preserves disk measurements when available and marks missing evidence", () => {
    const measuredEvent = securityEvent("disk_space_low", {
      diskEvidence: {
        condition: "low",
        freePercent: 8.5,
        thresholdPercent: 10,
      },
    });

    expect(mapSecurityAlertEvidence("DISK_SPACE_LOW", measuredEvent)).toEqual({
      type: "disk_space",
      scope: "monitor_filesystem",
      condition: "low",
      freePercent: 8.5,
      thresholdPercent: 10,
      measurementStatus: "measured",
    });
    expect(mapSecurityAlertEvidence("DISK_SPACE_LOW", undefined)).toEqual({
      type: "disk_space",
      scope: "monitor_filesystem",
      condition: "low",
      freePercent: null,
      thresholdPercent: null,
      measurementStatus: "unavailable",
    });
  });

  it("uses safe extraction evidence fields from a validated event", () => {
    const event = securityEvent("extraction_anomaly", {
      route: "/api/account/{resource}",
      extractionEvidence: {
        eventCount: 12,
        responseBytesRange: "100k+",
        windowSeconds: 600,
      },
    });

    const mapped = mapSecurityAlertEvidence("EXTRACTION_PATTERN", event);
    expect(mapped).toEqual({
      type: "extraction_pattern",
      route: "/api/account/{resource}",
      eventCount: 12,
      eventCountStatus: "measured",
      responseBytesRange: "100k+",
      windowSeconds: 600,
    });
    expect(JSON.stringify(mapped)).not.toContain(PRIVATE_CANARY);
    expect(() =>
      securityEvent("extraction_anomaly", {
        route: "/api/account/{resource}",
        privateDebugValue: PRIVATE_CANARY,
      }),
    ).toThrow(/unapproved field/u);
  });
});
