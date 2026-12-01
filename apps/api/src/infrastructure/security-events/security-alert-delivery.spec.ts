import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSecurityAlertDelivery } from "./security-alert-delivery";
import {
  createSecurityAlertEvidenceStore,
  type SecurityAlertEvidenceStore,
} from "./security-alert-evidence-store";
import type { SecurityAlertTransition } from "./security-alert-rules";

const RELEASE_SHA = "a".repeat(40);
const EVENT_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";
const FOLLOWUP_EVENT_ID = "22aa22bb-33cc-44dd-8ee1-1234567890ab";
const INTEGRITY_KEY = Buffer.from("01234567890123456789012345678901");
const CORRELATED_EVENT_LIMIT = 20;
const CORRELATED_EVENT_COUNT = 25;
const EGRESS_DESTINATION_IP = "203.0.113.8";
const EGRESS_POLICY_SHA256 = "a".repeat(64);
const temporaryDirectories: string[] = [];

async function createStore(): Promise<SecurityAlertEvidenceStore> {
  const directory = await mkdtemp(join(tmpdir(), "alert-delivery-"));
  temporaryDirectories.push(directory);
  return createSecurityAlertEvidenceStore({
    filePath: join(directory, "evidence.jsonl"),
    integrityKey: INTEGRITY_KEY,
  });
}

function transition(
  eventId: string = EVENT_ID,
  extra: Partial<SecurityAlertTransition> = {},
): SecurityAlertTransition {
  const event = {
    type: "privileged_action" as const,
    severity: "low" as const,
    result: "success" as const,
    route: "/api/admin/{resource}" as const,
    actorClass: "admin" as const,
    timestampUtc: "2026-11-30T12:00:00.000Z",
    requestId: eventId,
  };
  return {
    ruleCode: "PRIVILEGED_ACTION",
    state: "triggered",
    severity: "high",
    timestampUtc: event.timestampUtc,
    windowMinutes: 1,
    event,
    correlatedEvents: [event],
    ...extra,
  };
}

function authenticationEvent(index: number) {
  return {
    type: "credential_rejected" as const,
    severity: "medium" as const,
    result: "failure" as const,
    route: "/api/auth/login" as const,
    actorClass: "anonymous" as const,
    timestampUtc: new Date(
      Date.parse("2026-11-30T12:00:00.000Z") + index * 1_000,
    ).toISOString(),
    requestId: `11aa22bb-33cc-44dd-8ee1-${index.toString(16).padStart(12, "0")}`,
  };
}

function egressDestinationTransition(): SecurityAlertTransition {
  const event = {
    type: "egress_unexpected_destination" as const,
    severity: "high" as const,
    result: "success" as const,
    route: "/system/host" as const,
    actorClass: "service" as const,
    timestampUtc: "2026-11-30T12:00:00.000Z",
    requestId: EVENT_ID,
    egressEvidence: {
      ruleCode: "EGRESS_NEW_DESTINATION" as const,
      project: "grumphya",
      service: "api",
      destinationAddress: EGRESS_DESTINATION_IP,
      destinationPort: 443,
      protocol: "tcp" as const,
      connectionCount: 3,
      outboundBytes: 1200,
      byteMeasurement: "measured" as const,
      evidenceTruncated: false,
      reason: "destination_not_allowlisted" as const,
      policySha256: EGRESS_POLICY_SHA256,
      windowSeconds: 30,
      releaseSha: RELEASE_SHA,
    },
  };
  return {
    ruleCode: "EGRESS_NEW_DESTINATION",
    state: "triggered",
    severity: "high",
    timestampUtc: event.timestampUtc,
    windowMinutes: 1,
    event,
    correlatedEvents: [event],
  };
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("security alert delivery", () => {
  it("passes only the typed destination details needed for an egress email", async () => {
    const store = await createStore();
    const sendNotification = vi.fn(async () => undefined);
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure: vi.fn(),
      reportDeliveryFailure: vi.fn(),
    });

    await delivery.deliver(egressDestinationTransition());

    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ ruleCode: "EGRESS_NEW_DESTINATION" }),
      `SEC-${EVENT_ID.toUpperCase()}`,
      true,
      {
        project: "grumphya",
        service: "api",
        destinationIp: EGRESS_DESTINATION_IP,
        destinationPort: 443,
        protocol: "tcp",
        connectionCount: 3,
        outboundBytes: 1200,
        byteMeasurement: "measured",
        evidenceTruncated: false,
      },
    );
  });

  it("persists evidence before notification and suppresses duplicate mail", async () => {
    const store = await createStore();
    const sendNotification = vi.fn(async (_alert, alertId: string) => {
      const alert = await store.findAlert(alertId);
      expect(alert?.records).toHaveLength(1);
      expect(alert?.records[0].eventId).toBe(EVENT_ID);
      expect(alert?.notifications).toEqual([]);
    });
    const reportPersistenceFailure = vi.fn();
    const reportDeliveryFailure = vi.fn();
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure,
      reportDeliveryFailure,
    });

    const alert = transition();
    await delivery.deliver(alert);
    await delivery.deliver(alert);

    expect(sendNotification).toHaveBeenCalledOnce();
    const alertId = sendNotification.mock.calls[0][1];
    await expect(store.findAlert(alertId)).resolves.toMatchObject({
      eventIds: [EVENT_ID],
      notifications: [{ state: "submitted" }],
    });
    expect(reportPersistenceFailure).not.toHaveBeenCalled();
    expect(reportDeliveryFailure).not.toHaveBeenCalled();
  });

  it("attaches cooldown events without sending a second email", async () => {
    const store = await createStore();
    const sendNotification = vi.fn(
      async (alert: SecurityAlertTransition, alertId: string) => {
        expect(alert.ruleCode).toBe("PRIVILEGED_ACTION");
        expect(alertId).toContain("SEC-");
      },
    );
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure: vi.fn(),
      reportDeliveryFailure: vi.fn(),
    });
    await delivery.deliver(transition());
    await delivery.deliver(
      transition(FOLLOWUP_EVENT_ID, { evidenceOnly: true }),
    );

    expect(sendNotification).toHaveBeenCalledOnce();
    const alertId = sendNotification.mock.calls[0][1];
    await expect(store.findAlert(alertId)).resolves.toMatchObject({
      eventIds: [EVENT_ID, FOLLOWUP_EVENT_ID],
    });
  });

  it("caps correlated samples at 20 while retaining the aggregate count and recent trigger", async () => {
    const store = await createStore();
    const sendNotification = vi.fn(
      async (
        alert: SecurityAlertTransition,
        alertId: string,
        evidenceAvailable: boolean,
      ) => {
        expect(alert.ruleCode).toBe("AUTH_FAILURE_BURST");
        expect(alertId).toContain("SEC-");
        expect(evidenceAvailable).toBe(true);
      },
    );
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure: vi.fn(),
      reportDeliveryFailure: vi.fn(),
    });
    const correlatedEvents = Array.from(
      { length: CORRELATED_EVENT_COUNT },
      (_, index) => authenticationEvent(index + 1),
    );
    const finalEvent = correlatedEvents.at(-1);
    if (!finalEvent) throw new Error("Expected correlated test events.");
    const alertTransition: SecurityAlertTransition = {
      ruleCode: "AUTH_FAILURE_BURST",
      state: "opened",
      severity: "medium",
      timestampUtc: finalEvent.timestampUtc,
      windowMinutes: 5,
      event: finalEvent,
      correlatedEvents,
      eventCount: CORRELATED_EVENT_COUNT,
      authenticationCategories: ["credential_rejected"],
    };

    await delivery.deliver(alertTransition);

    expect(sendNotification).toHaveBeenCalledOnce();
    const alertId = sendNotification.mock.calls[0][1];
    const stored = await store.findAlert(alertId);
    expect(stored?.eventIds).toHaveLength(CORRELATED_EVENT_LIMIT);
    expect(stored?.eventIds).toContain(finalEvent.requestId);
    expect(stored?.records[0].evidence).toMatchObject({
      type: "authentication_failures",
      eventCount: CORRELATED_EVENT_COUNT,
      categories: ["credential_rejected"],
    });
  });

  it("journals SMTP failure after evidence persistence", async () => {
    const store = await createStore();
    const sendNotification = vi.fn(
      async (alert: SecurityAlertTransition, alertId: string) => {
        expect(alert.ruleCode).toBe("PRIVILEGED_ACTION");
        expect(alertId).toContain("SEC-");
        throw new Error("synthetic SMTP failure");
      },
    );
    const reportDeliveryFailure = vi.fn();
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure: vi.fn(),
      reportDeliveryFailure,
    });
    await delivery.deliver(transition());

    const alertId = sendNotification.mock.calls[0][1];
    await expect(store.findAlert(alertId)).resolves.toMatchObject({
      records: [{ eventId: EVENT_ID }],
      notifications: [{ state: "failed" }],
    });
    expect(reportDeliveryFailure).toHaveBeenCalledOnce();
  });

  it("sends a degraded notification with a stable event ID when evidence persistence fails", async () => {
    const store = await createStore();
    vi.spyOn(store, "appendAlert").mockRejectedValue(
      new Error("synthetic evidence store failure"),
    );
    const recordNotification = vi.spyOn(store, "recordNotification");
    const sendNotification = vi.fn(
      async (
        alert: SecurityAlertTransition,
        alertId: string,
        evidenceAvailable: boolean,
      ) => {
        expect(alert.ruleCode).toBe("PRIVILEGED_ACTION");
        expect(alertId).toBe(`SEC-${EVENT_ID.toUpperCase()}`);
        expect(evidenceAvailable).toBe(false);
      },
    );
    const reportPersistenceFailure = vi.fn();
    const reportDeliveryFailure = vi.fn();
    const delivery = createSecurityAlertDelivery({
      store,
      releaseSha: RELEASE_SHA,
      sendNotification,
      reportPersistenceFailure,
      reportDeliveryFailure,
    });

    await delivery.deliver(transition());

    expect(sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ ruleCode: "PRIVILEGED_ACTION" }),
      `SEC-${EVENT_ID.toUpperCase()}`,
      false,
      undefined,
    );
    expect(recordNotification).not.toHaveBeenCalled();
    expect(reportPersistenceFailure).toHaveBeenCalledOnce();
    expect(reportDeliveryFailure).not.toHaveBeenCalled();
  });
});
