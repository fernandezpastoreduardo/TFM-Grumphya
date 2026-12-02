import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { requestCorrelationMiddleware } from "./request-correlation.middleware";
import {
  createSecurityEventEmitter,
  parseSecurityEvent,
  type SecurityEvent,
} from "./security-event";
import { createExtractionRateDetector } from "./extraction-rate-detector";
import { normalizeSecurityRoute } from "./security-event-route";
import { createSecurityResponseEventsMiddleware } from "./security-response-events.middleware";

const ADMIN_RESOURCE_PATH = "/api/admin/contact-messages";
const PRIVATE_QUERY = "email=synthetic-private@example.invalid";
const USER_ID = "synthetic-user-id-must-not-be-logged";

type TestRequest = Request & {
  ip?: string;
  user?: { userId: string };
  auditTechnicalIdentity?: {
    issuer: string;
    subject: string;
    domain: string;
    hostname: string;
    kid: string;
  };
  get(name: string): string | undefined;
  headers: Record<string, string>;
};
type TestResponse = Response &
  EventEmitter & {
    statusCode: number;
    getHeader(name: string): number | string | undefined;
  };

function createRequest(
  path: string,
  method: string,
  user?: { userId: string },
): TestRequest {
  return {
    method,
    path,
    originalUrl: `${path}?${PRIVATE_QUERY}`,
    user,
    ip: "203.0.113.8",
    headers: { "user-agent": "SyntheticCrawler/2.0" },
    get: (name: string) =>
      name.toLowerCase() === "user-agent" ? "SyntheticCrawler/2.0" : undefined,
  } as TestRequest;
}

function createResponse(
  statusCode: number,
  contentLength?: number,
): TestResponse {
  const response = new EventEmitter() as TestResponse;
  response.statusCode = statusCode;
  response.getHeader = () => contentLength;
  return response;
}

function createObserver(
  events: SecurityEvent[],
  extractionDetector = createExtractionRateDetector({
    maximumEntries: 10,
    windowMs: 60_000,
    readThreshold: 2,
    byteThreshold: 10,
  }),
) {
  const emitter = createSecurityEventEmitter(
    () => undefined,
    undefined,
    undefined,
    (serializedEvent) => {
      const input: unknown = JSON.parse(serializedEvent);
      events.push(parseSecurityEvent(input));
    },
  );
  return createSecurityResponseEventsMiddleware(emitter, extractionDetector);
}

function observeResponse(
  path: string,
  method: string,
  statusCode: number,
  events: SecurityEvent[],
  user?: { userId: string },
  contentLength?: number,
): void {
  const request = createRequest(path, method, user);
  const response = createResponse(statusCode, contentLength);
  requestCorrelationMiddleware(request, response, () => undefined);
  createObserver(events)(request, response, () => undefined);
  response.emit("finish");
}

describe("security response events", () => {
  it("records a denied admin request with a route template and no account or query data", () => {
    const events: SecurityEvent[] = [];

    observeResponse(ADMIN_RESOURCE_PATH, "GET", 403, events, {
      userId: USER_ID,
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "authorization_denied",
      result: "blocked",
      route: "/api/admin/{resource}",
      actorClass: "account",
      statusCode: 403,
    });
    expect(JSON.stringify(events[0])).not.toContain(PRIVATE_QUERY);
    expect(JSON.stringify(events[0])).not.toContain(USER_ID);
    expect(events[0].requestContext).toMatchObject({
      sourceIp: "203.0.113.8",
      method: "GET",
      userAgent: "SyntheticCrawler/2.0",
    });
  });

  it("retains the validated audit identity and resource endpoint on a rejected scanner request", () => {
    const events: SecurityEvent[] = [];
    const request = createRequest("/api/audit/quality", "GET");
    request.auditTechnicalIdentity = {
      issuer: "desarrolloseguro-audit",
      subject: "desarrolloseguro-audit",
      domain: "grumphya.com",
      hostname: "grumphya.com",
      kid: "scanner-key-1",
    };
    const response = createResponse(429);
    requestCorrelationMiddleware(request, response, () => undefined);
    createObserver(events)(request, response, () => undefined);
    response.emit("finish");

    expect(events[0]).toMatchObject({
      route: "/api/audit/quality",
      requestContext: {
        sourceIp: "203.0.113.8",
        method: "GET",
        userAgent: "SyntheticCrawler/2.0",
        technicalIdentity: {
          issuer: "desarrolloseguro-audit",
          keyId: "scanner-key-1",
        },
      },
    });
  });

  it("records authenticated contact-message retry ownership misses without the message id", () => {
    const events: SecurityEvent[] = [];
    const messageId = "20000000-0000-4000-8000-000000000002";
    const path = `/api/contact-messages/${messageId}/confirmation/retry`;

    expect(normalizeSecurityRoute(path)).toBe(
      "/api/contact-messages/{messageId}/confirmation/retry",
    );
    observeResponse(path, "POST", 404, events, { userId: USER_ID });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "authorization_denied",
      result: "failure",
      route: "/api/contact-messages/{messageId}/confirmation/retry",
      actorClass: "account",
      statusCode: 404,
    });
    expect(JSON.stringify(events[0])).not.toContain(messageId);
  });

  it("does not classify public contact-message 404 responses as authorization denials", () => {
    const events: SecurityEvent[] = [];

    observeResponse("/api/contact-messages/missing", "GET", 404, events);

    expect(events).toHaveLength(0);
  });

  it.each([
    ["/api/auth/login", 401, "authentication_failed", "failure"],
    ["/api/auth/login", 429, "authentication_rate_limited", "blocked"],
    ["/api/auth/login", 428, "security_challenge_required", "blocked"],
    ["/api/auth/refresh", 401, "credential_rejected", "failure"],
  ] as const)(
    "classifies %s responses with status %s",
    (path, statusCode, type, result) => {
      const events: SecurityEvent[] = [];

      observeResponse(path, "POST", statusCode, events);

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type,
        result,
        statusCode,
        route: path,
      });
    },
  );

  it("records successful account reads and admin actions with bounded response volume", () => {
    const events: SecurityEvent[] = [];

    observeResponse(
      "/api/account/profile",
      "GET",
      200,
      events,
      { userId: USER_ID },
      4096,
    );
    observeResponse(
      ADMIN_RESOURCE_PATH,
      "GET",
      200,
      events,
      { userId: USER_ID },
      120_000,
    );

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      type: "sensitive_read",
      route: "/api/account/{resource}",
      actorClass: "account",
      responseBytesRange: "1k-10k",
    });
    expect(events[1]).toMatchObject({
      type: "privileged_action",
      route: "/api/admin/{resource}",
      actorClass: "admin",
      responseBytesRange: "100k+",
    });
  });

  it("records a successful plan activation without an account identifier", () => {
    const events: SecurityEvent[] = [];

    observeResponse(
      "/api/account/subscriptions/purchase",
      "POST",
      201,
      events,
      { userId: USER_ID },
    );

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "plan_changed",
      result: "success",
      route: "/api/account/{resource}",
      actorClass: "account",
      statusCode: 201,
    });
    expect(JSON.stringify(events[0])).not.toContain(USER_ID);
  });

  it("emits a generic extraction signal after repeated successful reads", () => {
    const events: SecurityEvent[] = [];
    const observer = createObserver(
      events,
      createExtractionRateDetector({
        maximumEntries: 10,
        windowMs: 60_000,
        readThreshold: 2,
        byteThreshold: 10,
      }),
    );

    for (let read = 0; read < 2; read += 1) {
      const request = createRequest("/api/account/profile", "GET", {
        userId: USER_ID,
      });
      const response = createResponse(200, 10);
      requestCorrelationMiddleware(request, response, () => undefined);
      observer(request, response, () => undefined);
      response.emit("finish");
    }

    expect(events).toHaveLength(3);
    expect(events[2]).toMatchObject({
      type: "extraction_anomaly",
      severity: "high",
      result: "success",
      route: "/api/account/{resource}",
      actorClass: "account",
      responseBytesRange: "0-1k",
    });
    expect(JSON.stringify(events)).not.toContain(USER_ID);
  });

  it("does not create access events for public successful responses", () => {
    const events: SecurityEvent[] = [];

    observeResponse("/api/health", "GET", 200, events);

    expect(events).toHaveLength(0);
  });
});
