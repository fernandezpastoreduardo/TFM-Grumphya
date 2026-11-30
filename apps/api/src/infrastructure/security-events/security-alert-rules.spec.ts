import { describe, expect, it, vi } from "vitest";
import { parseSecurityEvent, type SecurityEvent } from "./security-event";
import {
  createSecurityAlertRules,
  type SecurityAlertTransition,
} from "./security-alert-rules";

const BASE_TIME = Date.parse("2026-11-28T12:00:00.000Z");
const REQUEST_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";
const HOST_SYSTEM_ROUTE = "/system/host";

function event(
  offsetMs: number,
  overrides: Partial<SecurityEvent> = {},
): SecurityEvent {
  return {
    type: "authentication_failed",
    severity: "medium",
    result: "failure",
    route: "/api/auth/login",
    actorClass: "anonymous",
    timestampUtc: new Date(BASE_TIME + offsetMs).toISOString(),
    requestId: `${REQUEST_ID.slice(0, -12)}${offsetMs.toString(16).padStart(12, "0")}`,
    ...overrides,
  };
}

function collectTransitions(): {
  transitions: SecurityAlertTransition[];
  notify: (transition: SecurityAlertTransition) => void;
} {
  const transitions: SecurityAlertTransition[] = [];
  return {
    transitions,
    notify: (transition) => transitions.push(transition),
  };
}

describe("security alert rules", () => {
  it("opens one generic authentication alert at the configured threshold", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });

    for (let index = 0; index < 4; index += 1) {
      rules.observe(event(index * 1_000));
    }
    expect(transitions).toHaveLength(0);

    rules.observe(event(4_000));
    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode: "AUTH_FAILURE_BURST",
        state: "opened",
        severity: "medium",
        windowMinutes: 5,
      }),
    ]);
    expect(transitions[0]).toMatchObject({
      event: { requestId: event(4_000).requestId },
      eventCount: 5,
      authenticationCategories: ["authentication_failed"],
    });
  });

  it("samples an open authentication alert and emits recovery after its window clears", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });

    for (let index = 0; index < 6; index += 1) {
      rules.observe(event(index * 1_000));
    }
    rules.observe(event(6_000));
    expect(transitions).toHaveLength(1);

    rules.observe(event(65_000));
    expect(transitions).toHaveLength(2);
    expect(transitions[1]).toMatchObject({
      state: "opened",
      evidenceOnly: true,
      event: { requestId: event(65_000).requestId },
      eventCount: 8,
      authenticationCategories: ["authentication_failed"],
    });

    rules.observe(event(5 * 60_000 + 5_001));
    expect(transitions).toHaveLength(3);
    expect(transitions[2]).toMatchObject({
      ruleCode: "AUTH_FAILURE_BURST",
      state: "resolved",
    });
  });

  it("opens an immediate privileged action alert without exposing route data", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });

    rules.observe(
      event(0, {
        type: "privileged_action",
        severity: "low",
        result: "success",
        route: "/api/admin/{resource}",
        actorClass: "admin",
      }),
    );

    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode: "PRIVILEGED_ACTION",
        state: "triggered",
        severity: "high",
      }),
    ]);
    expect(transitions[0]).toMatchObject({
      event: { type: "privileged_action", actorClass: "admin" },
      correlatedEvents: [{ type: "privileged_action" }],
    });
    rules.observe(
      event(5 * 60_000, {
        type: "privileged_action",
        severity: "low",
        result: "success",
        route: "/api/admin/{resource}",
        actorClass: "admin",
      }),
    );
    expect(transitions).toHaveLength(2);
    expect(transitions[1]).toMatchObject({
      evidenceOnly: true,
      event: { requestId: event(5 * 60_000).requestId },
    });
    rules.observe(
      event(6 * 60_000, {
        type: "privileged_action",
        severity: "low",
        result: "success",
        route: "/api/admin/{resource}",
        actorClass: "admin",
      }),
    );
    expect(transitions).toHaveLength(2);
    rules.observe(
      event(9 * 60_000, {
        type: "privileged_action",
        severity: "low",
        result: "success",
        route: "/api/admin/{resource}",
        actorClass: "admin",
      }),
    );
    expect(transitions).toHaveLength(2);
  });

  it("alerts when a pipeline heartbeat is overdue and resolves on recovery", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({
      notify,
      heartbeatTimeoutMs: 60_000,
    });
    rules.observe(event(0, { type: "pipeline_health", result: "success" }));
    rules.observe(
      event(30_000, { type: "egress_observer_health", result: "success" }),
    );

    rules.check(BASE_TIME + 60_001);
    rules.check(BASE_TIME + 70_000);
    expect(transitions).toHaveLength(1);
    expect(transitions[0]).toMatchObject({
      ruleCode: "EVENT_PIPELINE_MISSING",
      state: "opened",
    });

    rules.observe(
      event(80_000, { type: "pipeline_health", result: "success" }),
    );
    expect(transitions[1]).toMatchObject({
      ruleCode: "EVENT_PIPELINE_MISSING",
      state: "resolved",
    });
  });

  it("alerts when no pipeline heartbeat has ever arrived", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({
      notify,
      heartbeatTimeoutMs: 60_000,
    });

    rules.check(BASE_TIME);
    rules.check(BASE_TIME + 59_999);
    expect(transitions).toHaveLength(0);

    rules.check(BASE_TIME + 60_001);
    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode: "EVENT_PIPELINE_MISSING",
        state: "opened",
      }),
      expect.objectContaining({
        ruleCode: "EGRESS_OBSERVER_MISSING",
        state: "opened",
      }),
    ]);
  });

  it.each([
    {
      type: "database_unexpected_session",
      route: "/system/postgresql",
      actorClass: "database",
      severity: "high",
      result: "failure",
      ruleCode: "DATABASE_NEW_ORIGIN",
    },
    {
      type: "database_privilege_change",
      route: "/system/postgresql",
      actorClass: "database",
      severity: "high",
      result: "success",
      ruleCode: "DATABASE_PRIVILEGE_CHANGE",
    },
    {
      type: "sensitive_read",
      route: "/api/account/{resource}",
      actorClass: "account",
      severity: "low",
      result: "success",
      responseBytesRange: "100k+",
      ruleCode: "SENSITIVE_READ_VOLUME",
    },
  ] as const)("triggers a generic alert for $type", (alertCase) => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });

    rules.observe(event(0, alertCase));

    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode: alertCase.ruleCode,
        state: "triggered",
        severity: "high",
      }),
    ]);
    expect(transitions[0].event?.requestId).toBe(event(0).requestId);
  });

  it.each([
    {
      type: "egress_unexpected_destination",
      ruleCode: "EGRESS_NEW_DESTINATION",
    },
    { type: "egress_volume_high", ruleCode: "EGRESS_VOLUME_HIGH" },
  ] as const)("triggers a generic alert for $type", ({ type, ruleCode }) => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });
    const egressEvent = parseSecurityEvent({
      type,
      severity: "high",
      result: "success",
      route: HOST_SYSTEM_ROUTE,
      actorClass: "service",
      timestampUtc: new Date(BASE_TIME).toISOString(),
      requestId: REQUEST_ID,
    });

    rules.observe(egressEvent);

    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode,
        state: "triggered",
        severity: "high",
      }),
    ]);
    expect(transitions[0].event?.requestId).toBe(REQUEST_ID);
  });

  it("opens and resolves disk pressure using only a generic category", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });
    rules.observe(
      event(0, {
        type: "disk_space_low" as SecurityEvent["type"],
        severity: "high",
        result: "failure",
        route: HOST_SYSTEM_ROUTE,
        actorClass: "service",
      }),
    );
    rules.observe(
      event(60_000, {
        type: "disk_space_recovered" as SecurityEvent["type"],
        severity: "low",
        result: "success",
        route: HOST_SYSTEM_ROUTE,
        actorClass: "service",
      }),
    );

    expect(transitions).toEqual([
      expect.objectContaining({ ruleCode: "DISK_SPACE_LOW", state: "opened" }),
      expect.objectContaining({
        ruleCode: "DISK_SPACE_LOW",
        state: "resolved",
      }),
    ]);
  });

  it("resolves an authentication burst when its window expires", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({ notify });
    for (let index = 0; index < 5; index += 1) {
      rules.observe(event(index * 1_000));
    }

    rules.check(BASE_TIME + 5 * 60_000 + 1);

    expect(transitions.at(-1)).toMatchObject({
      ruleCode: "AUTH_FAILURE_BURST",
      state: "resolved",
    });
  });

  it("tracks the egress observer heartbeat independently from the API pipeline", () => {
    const { transitions, notify } = collectTransitions();
    const rules = createSecurityAlertRules({
      notify,
      heartbeatTimeoutMs: 60_000,
    });
    rules.observe(event(0, { type: "pipeline_health", result: "success" }));
    rules.observe(
      event(30_000, { type: "egress_observer_health", result: "success" }),
    );

    rules.check(BASE_TIME + 60_001);
    expect(transitions).toEqual([
      expect.objectContaining({
        ruleCode: "EVENT_PIPELINE_MISSING",
        state: "opened",
      }),
    ]);

    rules.check(BASE_TIME + 90_001);
    expect(transitions[1]).toMatchObject({
      ruleCode: "EGRESS_OBSERVER_MISSING",
      state: "opened",
    });

    rules.observe(
      event(100_000, { type: "egress_observer_health", result: "success" }),
    );
    expect(transitions[2]).toMatchObject({
      ruleCode: "EGRESS_OBSERVER_MISSING",
      state: "resolved",
    });
    expect(transitions).toHaveLength(3);
    expect(transitions[0]).toMatchObject({
      ruleCode: "EVENT_PIPELINE_MISSING",
      state: "opened",
    });
  });

  it("keeps running if notification delivery fails and reports only a generic code", () => {
    const reportFailure = vi.fn();
    const rules = createSecurityAlertRules({
      notify: () => {
        throw new Error("private event detail");
      },
      reportFailure,
    });

    expect(() => {
      for (let index = 0; index < 5; index += 1) {
        rules.observe(event(index * 1_000));
      }
    }).not.toThrow();
    expect(reportFailure).toHaveBeenCalledWith(
      "SECURITY_ALERT_DELIVERY_FAILED",
    );
    expect(JSON.stringify(reportFailure.mock.calls)).not.toContain(
      "private event detail",
    );
  });

  it("handles an asynchronous delivery failure without exposing its message", async () => {
    const reportFailure = vi.fn();
    const rules = createSecurityAlertRules({
      notify: async () => {
        throw new Error("private SMTP response");
      },
      reportFailure,
    });

    for (let index = 0; index < 5; index += 1) {
      rules.observe(event(index * 1_000));
    }
    await Promise.resolve();

    expect(reportFailure).toHaveBeenCalledWith(
      "SECURITY_ALERT_DELIVERY_FAILED",
    );
    expect(JSON.stringify(reportFailure.mock.calls)).not.toContain(
      "private SMTP response",
    );
  });
});
