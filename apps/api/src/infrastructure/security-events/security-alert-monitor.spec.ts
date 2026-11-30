import { describe, expect, it, vi } from "vitest";
import type { SecurityEvent } from "./security-event";
import type { SecurityAlertTransition } from "./security-alert-rules";
import { createSecurityAlertMonitor } from "./security-alert-monitor";

const START_TIME = Date.parse("2026-11-28T12:00:00.000Z");
const REQUEST_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";
const PRIVATE_CANARY = "SYNTHETIC-PRIVATE-CANARY";
const HOST_SYSTEM_ROUTE = "/system/host";

function requestIdForOffset(offsetMs: number): string {
  return `${REQUEST_ID.slice(0, -12)}${offsetMs.toString(16).padStart(12, "0")}`;
}

function serializedEvent(
  offsetMs: number,
  overrides: Partial<SecurityEvent> = {},
): Buffer {
  const event: SecurityEvent = {
    type: "authentication_failed",
    severity: "medium",
    result: "failure",
    route: "/api/auth/login",
    actorClass: "anonymous",
    timestampUtc: new Date(START_TIME + offsetMs).toISOString(),
    requestId: requestIdForOffset(offsetMs),
    ...overrides,
  };
  return Buffer.from(JSON.stringify(event));
}

describe("security alert monitor input", () => {
  it("evaluates allowlisted events and retains their alert correlation", () => {
    const transitions: SecurityAlertTransition[] = [];
    const monitor = createSecurityAlertMonitor({
      notify: (transition) => {
        transitions.push(transition);
      },
      now: () => START_TIME,
    });

    for (let failure = 0; failure < 5; failure += 1) {
      expect(monitor.ingest(serializedEvent(failure * 1_000))).toBe(true);
    }

    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({
      ruleCode: "AUTH_FAILURE_BURST",
      state: "opened",
    });
    expect(transitions[0]).toMatchObject({
      eventCount: 5,
      event: { requestId: requestIdForOffset(4_000) },
    });
  });

  it("rejects malformed and oversized events without forwarding their payload", () => {
    const reportInvalid = vi.fn();
    const monitor = createSecurityAlertMonitor({
      notify: vi.fn(),
      reportInvalid,
      maximumEventBytes: 100,
    });

    expect(monitor.ingest(Buffer.from(PRIVATE_CANARY))).toBe(false);
    expect(monitor.ingest(Buffer.alloc(101, "x"))).toBe(false);
    expect(reportInvalid).toHaveBeenCalledTimes(2);
    expect(reportInvalid.mock.calls.flat().join()).not.toContain(
      PRIVATE_CANARY,
    );
  });

  it("reports SMTP failures separately from invalid event input", async () => {
    const reportInvalid = vi.fn();
    const reportDeliveryFailure = vi.fn();
    const monitor = createSecurityAlertMonitor({
      notify: () => Promise.reject(new Error(PRIVATE_CANARY)),
      reportInvalid,
      reportDeliveryFailure,
      now: () => START_TIME,
    });

    for (let failure = 0; failure < 5; failure += 1) {
      monitor.ingest(serializedEvent(failure * 1_000));
    }
    await Promise.resolve();

    expect(reportDeliveryFailure).toHaveBeenCalledOnce();
    expect(reportDeliveryFailure).toHaveBeenCalledWith(
      "SECURITY_ALERT_DELIVERY_FAILED",
    );
    expect(reportInvalid).not.toHaveBeenCalled();
    expect(JSON.stringify(reportDeliveryFailure.mock.calls)).not.toContain(
      PRIVATE_CANARY,
    );
  });

  it("alerts on an unexpected database session using only its category", () => {
    const transitions: SecurityAlertTransition[] = [];
    const monitor = createSecurityAlertMonitor({
      notify: (transition) => {
        transitions.push(transition);
      },
      now: () => START_TIME,
    });

    expect(
      monitor.ingest(
        serializedEvent(0, {
          type: "database_unexpected_session",
          severity: "high",
          result: "failure",
          route: "/system/postgresql",
          actorClass: "database",
        }),
      ),
    ).toBe(true);

    expect(transitions[0]).toMatchObject({
      ruleCode: "DATABASE_NEW_ORIGIN",
      state: "triggered",
    });
    expect(JSON.stringify(transitions)).not.toContain(PRIVATE_CANARY);
  });

  it.each([
    {
      type: "egress_unexpected_destination",
      ruleCode: "EGRESS_NEW_DESTINATION",
    },
    { type: "egress_volume_high", ruleCode: "EGRESS_VOLUME_HIGH" },
  ] as const)(
    "alerts on $type without destination metadata",
    ({ type, ruleCode }) => {
      const transitions: SecurityAlertTransition[] = [];
      const monitor = createSecurityAlertMonitor({
        notify: (transition) => {
          transitions.push(transition);
        },
        now: () => START_TIME,
      });

      expect(
        monitor.ingest(
          serializedEvent(0, {
            type,
            severity: "high",
            result: "success",
            route: HOST_SYSTEM_ROUTE,
            actorClass: "service",
          }),
        ),
      ).toBe(true);
      expect(transitions).toEqual([
        expect.objectContaining({
          ruleCode,
          state: "triggered",
          severity: "high",
        }),
      ]);
      expect(JSON.stringify(transitions)).not.toContain(PRIVATE_CANARY);
    },
  );

  it("reports a missing initial heartbeat and resolves when one arrives", () => {
    const transitions: SecurityAlertTransition[] = [];
    let nowMs = START_TIME;
    const monitor = createSecurityAlertMonitor({
      notify: (transition) => {
        transitions.push(transition);
      },
      heartbeatTimeoutMs: 60_000,
      now: () => nowMs,
    });

    monitor.ingest(
      serializedEvent(0, {
        type: "egress_observer_health",
        severity: "low",
        result: "success",
        route: HOST_SYSTEM_ROUTE,
        actorClass: "service",
      }),
    );

    monitor.check();
    nowMs += 60_001;
    monitor.check();
    expect(transitions[0]).toMatchObject({
      ruleCode: "EVENT_PIPELINE_MISSING",
      state: "opened",
    });

    nowMs += 1;
    expect(
      monitor.ingest(
        serializedEvent(nowMs - START_TIME, {
          type: "pipeline_health",
          severity: "low",
          result: "success",
          route: HOST_SYSTEM_ROUTE,
          actorClass: "service",
        }),
      ),
    ).toBe(true);
    expect(transitions[1]).toMatchObject({
      ruleCode: "EGRESS_OBSERVER_MISSING",
      state: "opened",
    });
    expect(transitions[2]).toMatchObject({
      ruleCode: "EVENT_PIPELINE_MISSING",
      state: "resolved",
    });
  });
});
