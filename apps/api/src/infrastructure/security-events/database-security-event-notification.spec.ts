import { describe, expect, it, vi } from "vitest";
import { parseDatabaseSecurityNotification } from "./database-security-event-notification";

const EVENT_TIMESTAMP = "2026-11-28T20:00:00.000Z";
const REQUEST_ID = "fa2da7fa-5f20-4a7b-8a13-8e570b699e6b";
const DATABASE_SECURITY_CHANNEL = "grumphya_security_events";

describe("PostgreSQL security notification contract", () => {
  it.each([
    "database_unexpected_session",
    "database_privilege_change",
  ] as const)("normalizes %s to a privacy-safe event", (payload) => {
    const event = parseDatabaseSecurityNotification(
      DATABASE_SECURITY_CHANNEL,
      payload,
      {
        now: () => new Date(EVENT_TIMESTAMP),
        createRequestId: () => REQUEST_ID,
      },
    );

    expect(event).toMatchObject({
      type: payload,
      severity: "high",
      result: "success",
      route: "/system/postgresql",
      actorClass: "database",
      timestampUtc: EVENT_TIMESTAMP,
      requestId: REQUEST_ID,
    });
    expect(Object.keys(event ?? {}).sort()).toEqual(
      [
        "actorClass",
        "requestId",
        "result",
        "route",
        "severity",
        "timestampUtc",
        "type",
      ].sort(),
    );
  });

  it("ignores unrelated channels and notification payloads", () => {
    const now = vi.fn(() => new Date(EVENT_TIMESTAMP));

    expect(
      parseDatabaseSecurityNotification(
        "other_channel",
        "database_privilege_change",
        {
          now,
        },
      ),
    ).toBeNull();
    expect(
      parseDatabaseSecurityNotification(
        DATABASE_SECURITY_CHANNEL,
        "database_unexpected_session;SELECT secret",
        { now },
      ),
    ).toBeNull();
    expect(now).not.toHaveBeenCalled();
  });

  it("preserves only closed PostgreSQL operation and role categories", () => {
    const event = parseDatabaseSecurityNotification(
      DATABASE_SECURITY_CHANNEL,
      "database_privilege_change:grant:migration",
      {
        now: () => new Date(EVENT_TIMESTAMP),
        createRequestId: () => REQUEST_ID,
      },
    );

    expect(event?.databaseEvidence).toEqual({
      type: "privilege_change",
      operation: "grant",
      actorClass: "migration",
    });
  });

  it("does not propagate malformed or free-form payloads", () => {
    for (const payload of [
      null,
      undefined,
      "",
      "secret@example.es",
      "\nlog injection",
    ]) {
      expect(
        parseDatabaseSecurityNotification(DATABASE_SECURITY_CHANNEL, payload, {
          createRequestId: () => REQUEST_ID,
        }),
      ).toBeNull();
    }
  });
});
