import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { EventEmitter } from "node:events";
import {
  createServer as createHttpServer,
  type Server as HttpServer,
} from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type TLSSocket } from "node:tls";
import type { Request, Response } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { buildSecurityAlertMailMessage } from "./security-alert-notification";
import { createSecurityAlertMonitor } from "./security-alert-monitor";
import { listenForSecurityEvents } from "./security-alert-udp-server";
import { listenForAuthenticatedSecurityEvents } from "./security-alert-authenticated-udp-server";
import { createAuthenticatedSecurityEventMessage } from "./security-event-hmac-envelope";
import { createSecurityEventUdpForwarder } from "./security-event-udp-forwarder";
import { createSecurityEventEmitter } from "./security-event";
import { createExtractionRateDetector } from "./extraction-rate-detector";
import { requestCorrelationMiddleware } from "./request-correlation.middleware";
import { createSecurityResponseEventsMiddleware } from "./security-response-events.middleware";
import {
  createDatabaseSecurityEventListener,
  type DatabaseSecurityListenerClient,
} from "./database-security-event-listener";
import { SmtpMailTransport } from "../mail/smtp-mail.transport";

const TLS_CERTIFICATE_COMMON_NAME = "localhost";
const LOOPBACK_HOST = "127.0.0.1";
const SMTP_USERNAME = "synthetic-alert-sender";
const SMTP_PASSWORD = "synthetic-alert-password";
const SMTP_FROM_ADDRESS = "alerts@example.test";
const SMTP_RECIPIENT = "security@example.test";
const RELEASE_SHA = "a".repeat(40);
const AUTHENTICATION_FAILURE_COUNT = 5;
const AUTHENTICATION_FAILURE_INTERVAL_MS = 1_000;
const START_TIME = Date.parse("2026-11-28T12:00:00.000Z");
const PRIVATE_CANARY = "SYNTHETIC-PRIVATE-CANARY";
const EXTRACTION_ACCOUNT_HEADER = "x-synthetic-account";
const FIRST_EXTRACTION_ACCOUNT = "synthetic-account-alpha";
const SECOND_EXTRACTION_ACCOUNT = "synthetic-account-beta";
const EXTRACTION_ROUTE = "/api/account/profile";
const HEALTH_ROUTE = "/api/health";
const EXTRACTION_RESPONSE_BODY = "0123456789";
const EXTRACTION_RESPONSE_BYTES = Buffer.byteLength(EXTRACTION_RESPONSE_BODY);
const EXTRACTION_TEST_READ_THRESHOLD = 2;
const EXTRACTION_TEST_BYTE_THRESHOLD = EXTRACTION_RESPONSE_BYTES * 2;
const BOLA_TEST_ROUTE = "/api/account/good-ideas";
const BOLA_ATTACK_ROUTE = `${BOLA_TEST_ROUTE}?userId=${SECOND_EXTRACTION_ACCOUNT}`;
const BOLA_TEST_RESPONSE_BYTES = 102_401;
const DATABASE_SECURITY_CHANNEL = "grumphya_security_events";
const DATABASE_PRIVILEGE_CHANGE_PAYLOAD = "database_privilege_change";
const EGRESS_TEST_EVENTS = [
  "egress_unexpected_destination",
  "egress_volume_high",
] as const;
const HOST_EVENT_HMAC_KEY = Buffer.from("c".repeat(32), "utf8");
const ALERT = {
  ruleCode: "DATABASE_NEW_ORIGIN",
  state: "triggered",
  severity: "high",
  timestampUtc: "2026-11-28T12:00:00.000Z",
  windowMinutes: 1,
} as const;
const SMTP_SUCCESS_REPLY = "250 queued\r\n";
let activeServer: ReturnType<typeof createServer> | undefined;
let activeHttpServer: HttpServer | undefined;
let activeCertificateDirectory: string | undefined;

class FakeDatabaseListenerClient
  extends EventEmitter
  implements DatabaseSecurityListenerClient
{
  async connect(): Promise<void> {}
  async query(command: string): Promise<string> {
    return command;
  }
  async end(): Promise<void> {}

  notify(notification: unknown): void {
    this.emit("notification", notification);
  }
}

afterEach(async () => {
  if (activeHttpServer?.listening) {
    await new Promise<void>((resolve) =>
      activeHttpServer?.close(() => resolve()),
    );
  }
  activeHttpServer = undefined;
  if (activeServer?.listening) {
    await new Promise<void>((resolve) => activeServer?.close(() => resolve()));
  }
  activeServer = undefined;
  if (activeCertificateDirectory) {
    rmSync(activeCertificateDirectory, { recursive: true, force: true });
    activeCertificateDirectory = undefined;
  }
});

describe("security alert SMTP delivery", () => {
  it("delivers a generic alert over verified TLS without private canaries", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    let capturedRecipient = "";
    const server = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessage = message;
          capturedRecipient = recipient;
        }),
    );
    activeServer = server;
    const address = await listenOnLoopback(server);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: address.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    const message = buildSecurityAlertMailMessage(
      SMTP_RECIPIENT,
      RELEASE_SHA,
      ALERT,
    );

    await transport.send(message);

    expect(capturedRecipient).toBe(SMTP_RECIPIENT);
    const decodedBody = decodeMessageBodies(capturedMessage);
    expect(decodedBody).toContain("DATABASE_NEW_ORIGIN");
    expect(decodedBody).toContain(RELEASE_SHA);
    expect(decodedBody).not.toContain(PRIVATE_CANARY);
  });

  it("delivers a threshold alert from validated API events through UDP to fake SMTP", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    let capturedRecipient = "";
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessage = message;
          capturedRecipient = recipient;
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
        resolveMailDelivery?.();
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
      now: () =>
        START_TIME +
        AUTHENTICATION_FAILURE_COUNT * AUTHENTICATION_FAILURE_INTERVAL_MS,
    });
    const eventServer = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const udpClient = createSocket("udp4");
    const forwardEvent = createSecurityEventUdpForwarder(
      eventServer.address,
      eventServer.port,
      (message, port, host, callback) =>
        udpClient.send(message, port, host, callback),
    );
    const emitEvent = createSecurityEventEmitter(
      () => undefined,
      () => true,
      undefined,
      forwardEvent,
    );

    try {
      for (
        let failure = 0;
        failure < AUTHENTICATION_FAILURE_COUNT;
        failure += 1
      ) {
        emitEvent(serializedAuthenticationFailure(failure));
      }
      await mailDelivered;

      expect(capturedRecipient).toBe(SMTP_RECIPIENT);
      const decodedBody = decodeMessageBodies(capturedMessage);
      expect(decodedBody).toContain("AUTH_FAILURE_BURST");
      expect(decodedBody).toContain(RELEASE_SHA);
      expect(decodedBody).not.toContain(PRIVATE_CANARY);
    } finally {
      udpClient.close();
      await eventServer.close();
    }
  });

  it("alerts on account extraction while health stays green, without exposing account IDs", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    let capturedRecipient = "";
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessage = message;
          capturedRecipient = recipient;
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
        resolveMailDelivery?.();
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
    });
    const eventServer = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const udpClient = createSocket("udp4");
    const forwardEvent = createSecurityEventUdpForwarder(
      eventServer.address,
      eventServer.port,
      (message, port, host, callback) =>
        udpClient.send(message, port, host, callback),
    );
    const emitEvent = createSecurityEventEmitter(
      () => undefined,
      () => true,
      undefined,
      forwardEvent,
    );
    const responseEvents = createSecurityResponseEventsMiddleware(
      emitEvent,
      createExtractionRateDetector({
        maximumEntries: 10,
        windowMs: 60_000,
        readThreshold: EXTRACTION_TEST_READ_THRESHOLD,
        byteThreshold: EXTRACTION_TEST_BYTE_THRESHOLD,
      }),
    );
    const httpServer = createHttpServer((incomingRequest, outgoingResponse) => {
      const request = incomingRequest as Request & {
        user?: { userId?: unknown };
      };
      const response = outgoingResponse as unknown as Response;
      requestCorrelationMiddleware(request, response, () => {
        responseEvents(request, response, () => {
          if (request.url?.startsWith(EXTRACTION_ROUTE)) {
            const accountId =
              incomingRequest.headers[EXTRACTION_ACCOUNT_HEADER];
            if (typeof accountId === "string") {
              request.user = { userId: accountId };
            }
            response.setHeader("content-length", EXTRACTION_RESPONSE_BYTES);
            response.end(EXTRACTION_RESPONSE_BODY);
            return;
          }
          response.end(JSON.stringify({ status: "ok" }));
        });
      });
    });
    activeHttpServer = httpServer;
    const httpOrigin = await listenForHttpRequests(httpServer);

    try {
      const firstAccountRead = await fetch(`${httpOrigin}${EXTRACTION_ROUTE}`, {
        headers: { [EXTRACTION_ACCOUNT_HEADER]: FIRST_EXTRACTION_ACCOUNT },
      });
      const secondAccountRead = await fetch(
        `${httpOrigin}${EXTRACTION_ROUTE}`,
        {
          headers: { [EXTRACTION_ACCOUNT_HEADER]: SECOND_EXTRACTION_ACCOUNT },
        },
      );
      expect(firstAccountRead.status).toBe(200);
      expect(secondAccountRead.status).toBe(200);

      const repeatedFirstAccountRead = await fetch(
        `${httpOrigin}${EXTRACTION_ROUTE}`,
        { headers: { [EXTRACTION_ACCOUNT_HEADER]: FIRST_EXTRACTION_ACCOUNT } },
      );
      const healthResponse = await fetch(`${httpOrigin}${HEALTH_ROUTE}`);
      expect(repeatedFirstAccountRead.status).toBe(200);
      expect(healthResponse.status).toBe(200);
      expect(healthResponse.ok).toBe(true);
      await mailDelivered;

      expect(capturedRecipient).toBe(SMTP_RECIPIENT);
      const decodedBody = decodeMessageBodies(capturedMessage);
      expect(decodedBody).toContain("EXTRACTION_PATTERN");
      expect(decodedBody).toContain(RELEASE_SHA);
      expect(decodedBody).not.toContain(FIRST_EXTRACTION_ACCOUNT);
      expect(decodedBody).not.toContain(SECOND_EXTRACTION_ACCOUNT);
      expect(decodedBody).not.toContain(EXTRACTION_ACCOUNT_HEADER);
      expect(decodedBody).not.toContain(PRIVATE_CANARY);
    } finally {
      udpClient.close();
      await eventServer.close();
    }
  });

  it("alerts on a synthetic BOLA-like 200 response without logging its private body", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    let capturedRecipient = "";
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessage = message;
          capturedRecipient = recipient;
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
        resolveMailDelivery?.();
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
    });
    const eventServer = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const udpClient = createSocket("udp4");
    const forwardEvent = createSecurityEventUdpForwarder(
      eventServer.address,
      eventServer.port,
      (message, port, host, callback) =>
        udpClient.send(message, port, host, callback),
    );
    const observedEvents: unknown[] = [];
    const emitEvent = createSecurityEventEmitter(
      (serializedEvent) => observedEvents.push(JSON.parse(serializedEvent)),
      () => true,
      undefined,
      forwardEvent,
    );
    const responseEvents = createSecurityResponseEventsMiddleware(emitEvent);
    const privateResponseBody = Buffer.alloc(BOLA_TEST_RESPONSE_BYTES, "x");
    privateResponseBody.write(PRIVATE_CANARY, 0, "utf8");
    privateResponseBody.write(
      SECOND_EXTRACTION_ACCOUNT,
      PRIVATE_CANARY.length,
      "utf8",
    );
    const httpServer = createHttpServer((incomingRequest, outgoingResponse) => {
      const request = incomingRequest as Request & {
        user?: { userId?: unknown };
      };
      const response = outgoingResponse as unknown as Response;
      requestCorrelationMiddleware(request, response, () => {
        responseEvents(request, response, () => {
          if (request.url === BOLA_ATTACK_ROUTE) {
            request.user = { userId: FIRST_EXTRACTION_ACCOUNT };
            response.setHeader(
              "content-length",
              privateResponseBody.byteLength,
            );
            response.end(privateResponseBody);
            return;
          }
          response.end(JSON.stringify({ status: "ok" }));
        });
      });
    });
    activeHttpServer = httpServer;
    const httpOrigin = await listenForHttpRequests(httpServer);

    try {
      const bolaResponse = await fetch(`${httpOrigin}${BOLA_ATTACK_ROUTE}`);
      const leakedBody = await bolaResponse.text();
      expect(bolaResponse.status).toBe(200);
      expect(leakedBody).toContain(PRIVATE_CANARY);
      expect(leakedBody).toContain(SECOND_EXTRACTION_ACCOUNT);
      await mailDelivered;

      const healthResponse = await fetch(`${httpOrigin}${HEALTH_ROUTE}`);
      expect(healthResponse.status).toBe(200);
      expect(capturedRecipient).toBe(SMTP_RECIPIENT);
      expect(observedEvents).toEqual([
        expect.objectContaining({
          type: "sensitive_read",
          severity: "low",
          result: "success",
          route: "/api/account/{resource}",
          actorClass: "account",
          statusCode: 200,
          responseBytesRange: "100k+",
        }),
      ]);
      const serializedEvents = JSON.stringify(observedEvents);
      expect(serializedEvents).not.toContain(PRIVATE_CANARY);
      expect(serializedEvents).not.toContain(FIRST_EXTRACTION_ACCOUNT);
      expect(serializedEvents).not.toContain(SECOND_EXTRACTION_ACCOUNT);
      const decodedBody = decodeMessageBodies(capturedMessage);
      expect(decodedBody).toContain("SENSITIVE_READ_VOLUME");
      expect(decodedBody).toContain(RELEASE_SHA);
      expect(decodedBody).not.toContain(PRIVATE_CANARY);
      expect(decodedBody).not.toContain(FIRST_EXTRACTION_ACCOUNT);
      expect(decodedBody).not.toContain(SECOND_EXTRACTION_ACCOUNT);
    } finally {
      udpClient.close();
      await eventServer.close();
    }
  });

  it("delivers generic egress alerts over UDP and verified SMTP without destination data", async () => {
    const certificate = generateTestCertificate();
    const capturedMessages: string[] = [];
    const capturedRecipients: string[] = [];
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessages.push(message);
          capturedRecipients.push(recipient);
          if (capturedMessages.length === EGRESS_TEST_EVENTS.length) {
            resolveMailDelivery?.();
          }
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
      now: () => START_TIME,
    });
    const eventServer = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const udpClient = createSocket("udp4");
    const forwardEvent = createSecurityEventUdpForwarder(
      eventServer.address,
      eventServer.port,
      (message, port, host, callback) =>
        udpClient.send(message, port, host, callback),
    );
    const emit = createSecurityEventEmitter(
      () => undefined,
      () => true,
      undefined,
      forwardEvent,
    );

    try {
      for (const type of EGRESS_TEST_EVENTS) {
        emit({
          type,
          severity: "high",
          result: "success",
          route: "/system/host",
          actorClass: "service",
          timestampUtc: new Date(START_TIME).toISOString(),
          requestId: randomUUID(),
        });
      }
      await mailDelivered;

      expect(capturedRecipients).toEqual([SMTP_RECIPIENT, SMTP_RECIPIENT]);
      const decodedBodies = capturedMessages.map(decodeMessageBodies);
      expect(decodedBodies).toHaveLength(EGRESS_TEST_EVENTS.length);
      expect(decodedBodies).toEqual(
        expect.arrayContaining([
          expect.stringContaining("EGRESS_NEW_DESTINATION"),
          expect.stringContaining("EGRESS_VOLUME_HIGH"),
        ]),
      );
      expect(decodedBodies.every((body) => body.includes(RELEASE_SHA))).toBe(
        true,
      );
      expect(JSON.stringify(decodedBodies)).not.toContain(PRIVATE_CANARY);
      expect(JSON.stringify(decodedBodies)).not.toContain("198.51.100.42");
    } finally {
      udpClient.close();
      await eventServer.close();
    }
  });

  it("delivers a signed host egress event through the authenticated receiver to SMTP", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message) => {
          capturedMessage = message;
          resolveMailDelivery?.();
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
      now: () => START_TIME,
    });
    const eventServer = await listenForAuthenticatedSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
      key: HOST_EVENT_HMAC_KEY,
      now: () => START_TIME,
    });
    const udpClient = createSocket("udp4");

    try {
      const signedEvent = createAuthenticatedSecurityEventMessage(
        {
          type: "egress_unexpected_destination",
          severity: "high",
          result: "success",
          route: "/system/host",
          actorClass: "service",
          timestampUtc: new Date(START_TIME).toISOString(),
          requestId: randomUUID(),
        },
        HOST_EVENT_HMAC_KEY,
      );
      await new Promise<void>((resolve, reject) => {
        udpClient.send(
          signedEvent,
          eventServer.port,
          eventServer.address,
          (error) => {
            if (error) reject(error);
            else resolve();
          },
        );
      });
      await mailDelivered;

      const decodedBody = decodeMessageBodies(capturedMessage);
      expect(decodedBody).toContain("EGRESS_NEW_DESTINATION");
      expect(decodedBody).toContain(RELEASE_SHA);
      expect(decodedBody).not.toContain(PRIVATE_CANARY);
      expect(decodedBody).not.toContain("198.51.100.42");
    } finally {
      udpClient.close();
      await eventServer.close();
    }
  });

  it("forwards a PostgreSQL privilege notification through the API listener to SMTP", async () => {
    const certificate = generateTestCertificate();
    let capturedMessage = "";
    let capturedRecipient = "";
    const smtpServer = createServer(
      { cert: certificate.certificate, key: certificate.privateKey },
      (socket) =>
        startFakeSmtpSession(socket, (message, recipient) => {
          capturedMessage = message;
          capturedRecipient = recipient;
        }),
    );
    activeServer = smtpServer;
    const smtpAddress = await listenOnLoopback(smtpServer);
    const transport = new SmtpMailTransport({
      host: TLS_CERTIFICATE_COMMON_NAME,
      port: smtpAddress.port,
      username: SMTP_USERNAME,
      password: SMTP_PASSWORD,
      fromAddress: SMTP_FROM_ADDRESS,
      tlsCa: certificate.certificate,
      implicitTls: true,
    });
    let resolveMailDelivery: (() => void) | undefined;
    let rejectMailDelivery: ((error: Error) => void) | undefined;
    const mailDelivered = new Promise<void>((resolve, reject) => {
      resolveMailDelivery = resolve;
      rejectMailDelivery = reject;
    });
    const monitor = createSecurityAlertMonitor({
      notify: async (transition) => {
        await transport.send(
          buildSecurityAlertMailMessage(
            SMTP_RECIPIENT,
            RELEASE_SHA,
            transition,
          ),
        );
        resolveMailDelivery?.();
      },
      reportDeliveryFailure: (code) => rejectMailDelivery?.(new Error(code)),
    });
    const eventServer = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const udpClient = createSocket("udp4");
    const forwardEvent = createSecurityEventUdpForwarder(
      eventServer.address,
      eventServer.port,
      (message, port, host, callback) =>
        udpClient.send(message, port, host, callback),
    );
    const listenerClient = new FakeDatabaseListenerClient();
    const databaseListener = createDatabaseSecurityEventListener({
      clientFactory: () => listenerClient,
      emit: createSecurityEventEmitter(
        () => undefined,
        () => true,
        undefined,
        forwardEvent,
      ),
      reportFailure: (code) => rejectMailDelivery?.(new Error(code)),
    });

    try {
      await databaseListener.start();
      listenerClient.notify({
        channel: DATABASE_SECURITY_CHANNEL,
        payload: DATABASE_PRIVILEGE_CHANGE_PAYLOAD,
      });
      await mailDelivered;

      expect(capturedRecipient).toBe(SMTP_RECIPIENT);
      const decodedBody = decodeMessageBodies(capturedMessage);
      expect(decodedBody).toContain("DATABASE_PRIVILEGE_CHANGE");
      expect(decodedBody).toContain(RELEASE_SHA);
      expect(decodedBody).not.toContain(DATABASE_SECURITY_CHANNEL);
      expect(decodedBody).not.toContain(DATABASE_PRIVILEGE_CHANGE_PAYLOAD);
      expect(decodedBody).not.toContain(PRIVATE_CANARY);
    } finally {
      await databaseListener.stop();
      udpClient.close();
      await eventServer.close();
    }
  });
});

function generateTestCertificate(): {
  certificate: Buffer;
  privateKey: Buffer;
} {
  const directory = mkdtempSync(join(tmpdir(), "grumphya-alert-smtp-"));
  activeCertificateDirectory = directory;
  const certificatePath = join(directory, "server.crt");
  const privateKeyPath = join(directory, "server.key");
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "3650",
      "-keyout",
      privateKeyPath,
      "-out",
      certificatePath,
      "-subj",
      `/CN=${TLS_CERTIFICATE_COMMON_NAME}`,
      "-addext",
      `subjectAltName=DNS:${TLS_CERTIFICATE_COMMON_NAME}`,
    ],
    { stdio: "ignore" },
  );
  return {
    certificate: readFileSync(certificatePath),
    privateKey: readFileSync(privateKeyPath),
  };
}

function listenOnLoopback(
  server: ReturnType<typeof createServer>,
): Promise<{ port: number }> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, LOOPBACK_HOST, () => {
      server.off("error", reject);
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Fake SMTP server did not bind a TCP port."));
        return;
      }
      resolve({ port: address.port });
    });
  });
}

function listenForHttpRequests(server: HttpServer): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, LOOPBACK_HOST, () => {
      server.off("error", reject);
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Synthetic API did not bind a TCP port."));
        return;
      }
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function startFakeSmtpSession(
  socket: TLSSocket,
  capture: (message: string, recipient: string) => void,
): void {
  let input = "";
  let inMessageData = false;
  let recipient = "";
  socket.write("220 synthetic SMTP ready\r\n");
  socket.on("data", (chunk: Buffer) => {
    input += chunk.toString("utf8");
    while (true) {
      if (inMessageData) {
        const messageEnd = input.indexOf("\r\n.\r\n");
        if (messageEnd < 0) return;
        const message = input.slice(0, messageEnd);
        input = input.slice(messageEnd + 5);
        inMessageData = false;
        capture(message, recipient);
        socket.write(SMTP_SUCCESS_REPLY);
        continue;
      }

      const lineEnd = input.indexOf("\r\n");
      if (lineEnd < 0) return;
      const command = input.slice(0, lineEnd);
      input = input.slice(lineEnd + 2);
      if (command.startsWith("EHLO ")) socket.write("250 synthetic SMTP\r\n");
      else if (command === "AUTH LOGIN") socket.write("334 VXNlcm5hbWU6\r\n");
      else if (command === Buffer.from(SMTP_USERNAME).toString("base64")) {
        socket.write("334 UGFzc3dvcmQ6\r\n");
      } else if (command === Buffer.from(SMTP_PASSWORD).toString("base64")) {
        socket.write("235 authenticated\r\n");
      } else if (command.startsWith("MAIL FROM:")) {
        socket.write("250 sender accepted\r\n");
      } else if (command.startsWith("RCPT TO:<")) {
        recipient = command.slice("RCPT TO:<".length, -1);
        socket.write("250 recipient accepted\r\n");
      } else if (command === "DATA") {
        inMessageData = true;
        socket.write("354 end with dot\r\n");
      } else if (command === "QUIT") {
        socket.write("221 goodbye\r\n");
        socket.end();
        return;
      } else {
        socket.write("500 unsupported synthetic command\r\n");
      }
    }
  });
}

function decodeMessageBodies(message: string): string {
  const encodedBodies = Array.from(
    message.matchAll(
      /Content-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)(?=\r\n--)/gu,
    ),
    (match) => match[1]?.replace(/\r\n/gu, "") ?? "",
  );
  return encodedBodies
    .map((encoded) => Buffer.from(encoded, "base64").toString("utf8"))
    .join("\n");
}

function serializedAuthenticationFailure(failureIndex: number) {
  return {
    type: "authentication_failed",
    severity: "medium",
    result: "failure",
    route: "/api/auth/login",
    actorClass: "anonymous",
    timestampUtc: new Date(
      START_TIME + failureIndex * AUTHENTICATION_FAILURE_INTERVAL_MS,
    ).toISOString(),
    requestId: randomUUID(),
  } as const;
}
