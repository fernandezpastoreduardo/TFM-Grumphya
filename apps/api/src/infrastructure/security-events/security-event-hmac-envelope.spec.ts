import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedSecurityEventMessage,
  parseSecurityEventHmacKey,
  verifyAuthenticatedSecurityEventMessage,
} from "./security-event-hmac-envelope";

const KEY = Buffer.from("a".repeat(32), "utf8");
const ENCODED_KEY = KEY.toString("base64url");
const REQUEST_ID = randomUUID();
const HOST_SYSTEM_ROUTE = "/system/host";
const HOST_OBSERVER_HEALTH_EVENT = {
  type: "egress_observer_health",
  severity: "low",
  result: "success",
  route: HOST_SYSTEM_ROUTE,
  actorClass: "service",
  timestampUtc: "2026-11-29T12:00:00.000Z",
  requestId: "11aa22bb-33cc-44dd-8ee1-1234567890ab",
};
const BASE_EVENT = {
  type: "egress_unexpected_destination",
  severity: "high",
  result: "success",
  route: HOST_SYSTEM_ROUTE,
  actorClass: "service",
  timestampUtc: new Date().toISOString(),
  requestId: REQUEST_ID,
};
const GENERIC_KEY_ERROR = /authentication key is invalid/i;

describe("authenticated security event envelope", () => {
  it("parses only a canonical 32-byte base64url key", () => {
    expect(parseSecurityEventHmacKey(`${ENCODED_KEY}\n`)).toEqual(KEY);
    expect(parseSecurityEventHmacKey(`${ENCODED_KEY} `)).toBeUndefined();
    expect(parseSecurityEventHmacKey("short-key")).toBeUndefined();
    expect(
      parseSecurityEventHmacKey(ENCODED_KEY.replace(/.$/u, "=")),
    ).toBeUndefined();
  });

  it("signs and verifies an allowlisted generic security event", () => {
    const message = createAuthenticatedSecurityEventMessage(BASE_EVENT, KEY);

    expect(verifyAuthenticatedSecurityEventMessage(message, KEY)).toMatchObject(
      BASE_EVENT,
    );
    expect(message.toString("utf8")).not.toContain(KEY.toString("hex"));
  });

  it("accepts the Python host observer HMAC compatibility vector", () => {
    const hostObserverKey = Buffer.from(
      Array.from({ length: 32 }, (_, index) => index),
    );
    const message = Buffer.from(
      JSON.stringify({
        event: HOST_OBSERVER_HEALTH_EVENT,
        signature:
          "17d4f60490faf36065443f08f384f18004a20166f6479e462eed1587991b23de",
      }),
      "utf8",
    );

    expect(
      verifyAuthenticatedSecurityEventMessage(message, hostObserverKey),
    ).toMatchObject(HOST_OBSERVER_HEALTH_EVENT);
  });

  it("rejects a modified event, signature and authentication key", () => {
    const message = createAuthenticatedSecurityEventMessage(BASE_EVENT, KEY);
    const parsedMessage = JSON.parse(message.toString("utf8")) as {
      event: typeof BASE_EVENT;
      signature: string;
    };
    parsedMessage.event.requestId = randomUUID();

    expect(
      verifyAuthenticatedSecurityEventMessage(
        Buffer.from(JSON.stringify(parsedMessage)),
        KEY,
      ),
    ).toBeUndefined();
    expect(
      verifyAuthenticatedSecurityEventMessage(message, Buffer.alloc(32, 0)),
    ).toBeUndefined();
    expect(
      verifyAuthenticatedSecurityEventMessage(
        Buffer.from(message.toString("utf8").replace(/.$/u, "!"), "utf8"),
        KEY,
      ),
    ).toBeUndefined();
  });

  it("rejects unknown envelope fields and invalid security events", () => {
    const message = createAuthenticatedSecurityEventMessage(BASE_EVENT, KEY);
    const parsedMessage = JSON.parse(message.toString("utf8")) as {
      event: typeof BASE_EVENT;
      signature: string;
    };
    const unknownFieldMessage = Buffer.from(
      JSON.stringify({ ...parsedMessage, destinationAddress: "198.51.100.1" }),
    );

    expect(
      verifyAuthenticatedSecurityEventMessage(unknownFieldMessage, KEY),
    ).toBeUndefined();
    expect(() =>
      createAuthenticatedSecurityEventMessage(
        { ...BASE_EVENT, type: "unknown" },
        KEY,
      ),
    ).toThrow();
    expect(() =>
      createAuthenticatedSecurityEventMessage(BASE_EVENT, Buffer.alloc(16)),
    ).toThrow(GENERIC_KEY_ERROR);
  });
});
