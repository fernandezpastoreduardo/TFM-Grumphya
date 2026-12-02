import { createServer, type Server } from "node:http";
import type { Request, Response } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getRequestId,
  requestCorrelationMiddleware,
} from "./request-correlation.middleware";
import { createSecurityEventEmitter } from "./security-event";
import { createExtractionRateDetector } from "./extraction-rate-detector";
import { createSecurityResponseEventsMiddleware } from "./security-response-events.middleware";

const CLIENT_REQUEST_ID = "SYNTHETIC-CLIENT-REQUEST-ID";
const PRIVATE_QUERY_CANARY = "synthetic-private@example.invalid";
const ACCOUNT_READ_PATH = "/api/account/profile";
const HEALTH_PATH = "/api/health";
const TECHNICAL_AUDIT_PATH = "/api/audit/quality";
const ACCOUNT_TEST_HEADER = "x-test-account";
const FIRST_SYNTHETIC_ACCOUNT = "synthetic-account-alpha";
const SECOND_SYNTHETIC_ACCOUNT = "synthetic-account-beta";
const ACCOUNT_RESPONSE_BODY = "0123456789";
const ACCOUNT_RESPONSE_BYTES = Buffer.byteLength(ACCOUNT_RESPONSE_BODY);
const EXTRACTION_TEST_READ_THRESHOLD = 2;
const EXTRACTION_TEST_BYTE_THRESHOLD = ACCOUNT_RESPONSE_BYTES * 2;
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let server: Server;
let serverOrigin: string;
const emittedLines: string[] = [];
const securityResponseEvents = createSecurityResponseEventsMiddleware(
  createSecurityEventEmitter((line) => emittedLines.push(line)),
  createExtractionRateDetector({
    maximumEntries: 10,
    windowMs: 60_000,
    readThreshold: EXTRACTION_TEST_READ_THRESHOLD,
    byteThreshold: EXTRACTION_TEST_BYTE_THRESHOLD,
  }),
);

beforeAll(async () => {
  server = createServer((request, response) => {
    const expressRequest = request as Request & {
      user?: { userId?: string };
    };
    requestCorrelationMiddleware(
      expressRequest,
      response as unknown as Response,
      () => {
        securityResponseEvents(
          expressRequest,
          response as unknown as Response,
          () => {
            if (expressRequest.url?.startsWith("/api/auth/login")) {
              response.statusCode = 401;
            }
            if (expressRequest.url?.startsWith(TECHNICAL_AUDIT_PATH)) {
              response.statusCode = 403;
              response.end("Forbidden");
              return;
            }
            if (expressRequest.url?.startsWith(ACCOUNT_READ_PATH)) {
              const syntheticAccount = request.headers[ACCOUNT_TEST_HEADER];
              if (typeof syntheticAccount === "string") {
                expressRequest.user = { userId: syntheticAccount };
              }
              response.setHeader("content-length", ACCOUNT_RESPONSE_BYTES);
              response.end(ACCOUNT_RESPONSE_BODY);
              return;
            }
            response.end(
              JSON.stringify({ requestId: getRequestId(expressRequest) }),
            );
          },
        );
      },
    );
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The integration server did not bind to an IP socket.");
  }
  serverOrigin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
});

describe("request correlation over HTTP", () => {
  it("correlates a safe authentication event and ignores client IDs and query data", async () => {
    const firstResponse = await fetch(serverOrigin, {
      headers: { "x-request-id": CLIENT_REQUEST_ID },
    });
    const loginResponse = await fetch(
      `${serverOrigin}/api/auth/login?email=${PRIVATE_QUERY_CANARY}`,
      { headers: { "x-request-id": CLIENT_REQUEST_ID } },
    );
    const secondResponse = await fetch(serverOrigin, {
      headers: { "x-request-id": CLIENT_REQUEST_ID },
    });
    const firstPayload: unknown = await firstResponse.json();
    const loginPayload: unknown = await loginResponse.json();
    const secondPayload: unknown = await secondResponse.json();

    expect(firstResponse.ok).toBe(true);
    expect(loginResponse.status).toBe(401);
    expect(secondResponse.ok).toBe(true);
    expect(firstPayload).toMatchObject({
      requestId: expect.stringMatching(REQUEST_ID_PATTERN),
    });
    expect(secondPayload).toMatchObject({
      requestId: expect.stringMatching(REQUEST_ID_PATTERN),
    });
    expect(loginPayload).toMatchObject({
      requestId: expect.stringMatching(REQUEST_ID_PATTERN),
    });
    if (
      typeof firstPayload !== "object" ||
      firstPayload === null ||
      !("requestId" in firstPayload) ||
      typeof firstPayload.requestId !== "string" ||
      typeof secondPayload !== "object" ||
      secondPayload === null ||
      !("requestId" in secondPayload) ||
      typeof secondPayload.requestId !== "string"
    ) {
      throw new TypeError("The correlation response has an invalid shape.");
    }
    expect(firstPayload.requestId).not.toBe(CLIENT_REQUEST_ID);
    expect(secondPayload.requestId).not.toBe(CLIENT_REQUEST_ID);
    expect(secondPayload.requestId).not.toBe(firstPayload.requestId);
    expect(emittedLines).toHaveLength(1);
    expect(emittedLines[0]).not.toContain(PRIVATE_QUERY_CANARY);
    expect(emittedLines[0]).not.toContain(CLIENT_REQUEST_ID);
    const event: unknown = JSON.parse(emittedLines[0] ?? "null");
    expect(event).toMatchObject({
      type: "authentication_failed",
      route: "/api/auth/login",
      statusCode: 401,
    });
  });

  it("keeps extraction windows separate per account and emits no account identifier", async () => {
    emittedLines.length = 0;

    const firstAccountRead = await fetch(
      `${serverOrigin}${ACCOUNT_READ_PATH}`,
      {
        headers: { [ACCOUNT_TEST_HEADER]: FIRST_SYNTHETIC_ACCOUNT },
      },
    );
    const secondAccountRead = await fetch(
      `${serverOrigin}${ACCOUNT_READ_PATH}`,
      {
        headers: { [ACCOUNT_TEST_HEADER]: SECOND_SYNTHETIC_ACCOUNT },
      },
    );

    expect(firstAccountRead.status).toBe(200);
    expect(secondAccountRead.status).toBe(200);
    expect(
      emittedLines.some((line) => line.includes('"type":"extraction_anomaly"')),
    ).toBe(false);

    const repeatedFirstAccountRead = await fetch(
      `${serverOrigin}${ACCOUNT_READ_PATH}`,
      { headers: { [ACCOUNT_TEST_HEADER]: FIRST_SYNTHETIC_ACCOUNT } },
    );
    expect(repeatedFirstAccountRead.status).toBe(200);
    const healthyResponse = await fetch(`${serverOrigin}${HEALTH_PATH}`);
    expect(healthyResponse.ok).toBe(true);

    const events: unknown[] = emittedLines.map((line) => JSON.parse(line));
    const extractionEvents = events.filter(
      (event) =>
        typeof event === "object" &&
        event !== null &&
        "type" in event &&
        event.type === "extraction_anomaly",
    );
    expect(extractionEvents).toHaveLength(1);
    expect(extractionEvents[0]).toMatchObject({
      type: "extraction_anomaly",
      route: "/api/account/{resource}",
      actorClass: "account",
      statusCode: 200,
      responseBytesRange: "0-1k",
    });
    const serializedEvents = JSON.stringify(events);
    expect(serializedEvents).not.toContain(FIRST_SYNTHETIC_ACCOUNT);
    expect(serializedEvents).not.toContain(SECOND_SYNTHETIC_ACCOUNT);
    expect(serializedEvents).not.toContain(ACCOUNT_TEST_HEADER);
  });

  it("logs the normalized technical audit endpoint without query or client identifiers", async () => {
    emittedLines.length = 0;
    const queryCanary = "synthetic-audit-token-query";
    const response = await fetch(
      `${serverOrigin}${TECHNICAL_AUDIT_PATH}?token=${queryCanary}`,
      { headers: { "x-request-id": CLIENT_REQUEST_ID } },
    );

    expect(response.status).toBe(403);
    expect(emittedLines).toHaveLength(1);
    const serializedEvent = emittedLines[0] ?? "";
    const event: unknown = JSON.parse(serializedEvent);
    expect(event).toMatchObject({
      type: "authorization_denied",
      result: "blocked",
      route: "/api/audit/quality",
      actorClass: "anonymous",
      statusCode: 403,
      requestId: expect.stringMatching(REQUEST_ID_PATTERN),
    });
    expect(serializedEvent).not.toContain(queryCanary);
    expect(serializedEvent).not.toContain(CLIENT_REQUEST_ID);
    expect(event).not.toHaveProperty("ip");
    expect(event).not.toHaveProperty("requestContext");
  });
});
