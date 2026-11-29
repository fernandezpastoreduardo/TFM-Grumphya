import { describe, expect, it, vi } from "vitest";
import {
  createSecurityEventEmitter,
  parseSecurityEvent,
} from "./security-event";

const REQUEST_ID = "f102c438-19dc-497f-a88b-c413590f3e14";
const EVENT_TIME = "2026-11-28T20:00:00.000Z";
const SAFE_EVENT = {
  type: "authentication_failed",
  severity: "medium",
  result: "failure",
  route: "/api/auth/login",
  actorClass: "anonymous",
  timestampUtc: EVENT_TIME,
  requestId: REQUEST_ID,
  statusCode: 401,
  quantityRange: "single",
} as const;
const SAFE_CSP_EVENT = {
  type: "csp_violation",
  severity: "low",
  result: "success",
  route: "/api/{resource}",
  actorClass: "anonymous",
  timestampUtc: EVENT_TIME,
  requestId: REQUEST_ID,
  statusCode: 204,
  quantityRange: "single",
} as const;
const SENSITIVE_TEXT = "SYNTHETIC-PRIVATE-IDEA-CANARY";
const PRIVATE_DESTINATION_CANARY = "198.51.100.42:443";

describe("security event contract", () => {
  it("accepts a catalogued event and returns only its declared fields", () => {
    expect(parseSecurityEvent(SAFE_EVENT)).toEqual(SAFE_EVENT);
  });

  it("accepts only the normalized CSP violation event contract", () => {
    expect(parseSecurityEvent(SAFE_CSP_EVENT)).toEqual(SAFE_CSP_EVENT);
  });

  it.each([
    {
      ...SAFE_EVENT,
      type: "database_unexpected_session",
      severity: "high",
      result: "failure",
      route: "/system/postgresql",
      actorClass: "database",
    },
    {
      ...SAFE_EVENT,
      type: "disk_space_low",
      severity: "high",
      result: "failure",
      route: "/system/host",
      actorClass: "service",
    },
    {
      ...SAFE_EVENT,
      type: "disk_space_recovered",
      severity: "low",
      result: "success",
      route: "/system/host",
      actorClass: "service",
    },
    {
      ...SAFE_EVENT,
      type: "database_privilege_change",
      severity: "high",
      result: "success",
      route: "/system/postgresql",
      actorClass: "database",
    },
  ])("accepts allowlisted host and database signal %s", (event) => {
    expect(parseSecurityEvent(event)).toEqual(event);
  });

  it.each([
    {
      type: "egress_unexpected_destination",
      severity: "high",
      result: "success",
      route: "/system/host",
      actorClass: "service",
      timestampUtc: EVENT_TIME,
      requestId: REQUEST_ID,
    },
    {
      type: "egress_volume_high",
      severity: "high",
      result: "success",
      route: "/system/host",
      actorClass: "service",
      timestampUtc: EVENT_TIME,
      requestId: REQUEST_ID,
    },
    {
      type: "egress_observer_health",
      severity: "low",
      result: "success",
      route: "/system/host",
      actorClass: "service",
      timestampUtc: EVENT_TIME,
      requestId: REQUEST_ID,
    },
  ])("accepts sanitized egress signal %s", (event) => {
    expect(parseSecurityEvent(event)).toEqual(event);
  });

  it.each([
    { ...SAFE_EVENT, route: "/api/auth/login?token=synthetic" },
    { ...SAFE_EVENT, requestId: "client-controlled-id" },
    { ...SAFE_EVENT, message: SENSITIVE_TEXT },
    { ...SAFE_EVENT, statusCode: 42 },
    { ...SAFE_EVENT, severity: "urgent" },
    {
      ...SAFE_EVENT,
      type: "egress_unexpected_destination",
      severity: "high",
      result: "success",
      route: "/system/host",
      actorClass: "service",
      destination: PRIVATE_DESTINATION_CANARY,
    },
    {
      ...SAFE_EVENT,
      type: "egress_unexpected_destination",
      severity: "high",
      result: "success",
      route: "/api/account/{resource}",
      actorClass: "account",
    },
    {
      ...SAFE_EVENT,
      type: "egress_observer_health",
      severity: "high",
      route: "/system/host",
      actorClass: "service",
    },
    {
      ...SAFE_CSP_EVENT,
      severity: "high",
    },
    {
      ...SAFE_CSP_EVENT,
      route: "/api/account/{resource}",
    },
    {
      ...SAFE_CSP_EVENT,
      actorClass: "account",
    },
    {
      ...SAFE_CSP_EVENT,
      statusCode: 200,
    },
  ])("rejects an invalid or unlisted event field", (event) => {
    expect(() => parseSecurityEvent(event)).toThrow();
  });

  it("serializes a single safe JSON line and does not emit arbitrary input", () => {
    const write = vi.fn();
    const emitter = createSecurityEventEmitter(write);
    const event = emitter(SAFE_EVENT);
    expect(event).toEqual(SAFE_EVENT);
    expect(write).toHaveBeenCalledOnce();
    const serialized = write.mock.calls[0]?.[0];
    expect(serialized).toBe(`${JSON.stringify(SAFE_EVENT)}\n`);
    expect(serialized).not.toContain(SENSITIVE_TEXT);
  });

  it("forwards only the validated serialized event to the isolated monitor", () => {
    const forward = vi.fn();
    const emitter = createSecurityEventEmitter(
      vi.fn(),
      undefined,
      undefined,
      forward,
    );

    expect(emitter(SAFE_EVENT)).toEqual(SAFE_EVENT);
    expect(forward).toHaveBeenCalledWith(`${JSON.stringify(SAFE_EVENT)}\n`);
    expect(() => emitter({ ...SAFE_EVENT, message: SENSITIVE_TEXT })).toThrow();
    expect(forward).toHaveBeenCalledOnce();
  });

  it("keeps an event sink failure from affecting the caller", () => {
    const reportWriteFailure = vi.fn();
    const emitter = createSecurityEventEmitter(
      () => {
        throw new Error(SENSITIVE_TEXT);
      },
      undefined,
      reportWriteFailure,
    );

    expect(() => emitter(SAFE_EVENT)).not.toThrow();
    expect(reportWriteFailure).toHaveBeenCalledOnce();
  });

  it("can disable output while continuing to validate events", () => {
    const write = vi.fn();
    const emitter = createSecurityEventEmitter(write, () => false);

    expect(emitter(SAFE_EVENT)).toEqual(SAFE_EVENT);
    expect(write).not.toHaveBeenCalled();
    expect(() => emitter({ ...SAFE_EVENT, message: SENSITIVE_TEXT })).toThrow();
  });
});
