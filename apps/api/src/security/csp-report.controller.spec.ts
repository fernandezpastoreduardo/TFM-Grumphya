import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  CspReportController,
  cspReportInternals,
} from "./csp-report.controller";
import { requestCorrelationMiddleware } from "../infrastructure/security-events/request-correlation.middleware";

const WEB_ORIGIN = "https://grumphya.com";
const CLIENT_REQUEST_ID = "synthetic-csp-client-request-id";
const PRIVATE_CSP_QUERY = "synthetic-csp-query-canary";
const EXTERNAL_IP = "203.0.113.77";
const LARGE_REPORT_BATCH_COUNT = 55;
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("CSP report recognition", () => {
  it("accepts legacy and modern CSP report shapes without retaining values", () => {
    expect(
      cspReportInternals.extractReports([
        {
          type: "csp-violation",
          body: {
            effectiveDirective: "script-src",
            documentURL: `${WEB_ORIGIN}/login?token=private`,
            blockedURL: "https://tracker.example/pixel?id=private",
          },
        },
        { type: "deprecation", body: {} },
      ]),
    ).toEqual([
      {
        effectiveDirective: "script-src",
        documentURL: `${WEB_ORIGIN}/login?token=private`,
        blockedURL: "https://tracker.example/pixel?id=private",
      },
    ]);
    expect(
      cspReportInternals.isCspReport({
        effectiveDirective: "script-src",
        documentURL: `${WEB_ORIGIN}/login?token=private`,
        blockedURL: "https://tracker.example/pixel?id=private",
      }),
    ).toBe(true);
    expect(cspReportInternals.isCspReport({ "blocked-uri": "inline" })).toBe(
      true,
    );
    expect(cspReportInternals.isCspReport({ unexpected: true })).toBe(false);
  });

  it("accepts legacy reports and ignores malformed payloads", () => {
    expect(
      cspReportInternals.extractReports({
        "csp-report": { "blocked-uri": "inline" },
      }),
    ).toEqual([{ "blocked-uri": "inline" }]);
    expect(cspReportInternals.extractReports(null)).toEqual([]);
    expect(cspReportInternals.extractReports({ unexpected: true })).toEqual([
      { unexpected: true },
    ]);
  });
});

class CspReportHttpTestModule {}
Module({ controllers: [CspReportController] })(CspReportHttpTestModule);

describe("POST /api/csp-reports", () => {
  let app: NestExpressApplication;
  let endpoint: string;

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(
      CspReportHttpTestModule,
      { logger: false },
    );
    app.setGlobalPrefix("api");
    app.use(requestCorrelationMiddleware);
    app.useBodyParser("json", {
      limit: "8kb",
      type: [
        "application/json",
        "application/csp-report",
        "application/reports+json",
      ],
    });
    await app.listen(0, "127.0.0.1");
    const address = app.getHttpServer().address();
    if (typeof address !== "object" || address === null) {
      throw new Error("CSP report test server did not start.");
    }
    endpoint = `http://127.0.0.1:${address.port}/api/csp-reports`;
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it("accepts report formats and logs only a generic correlated event", async () => {
    vi.stubEnv("WEB_ORIGIN", WEB_ORIGIN);
    const emittedLines: string[] = [];
    const stdoutWrite = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((chunk) => {
        emittedLines.push(String(chunk));
        return true;
      });

    const legacyResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/csp-report",
        "x-request-id": CLIENT_REQUEST_ID,
      },
      body: JSON.stringify({
        "csp-report": {
          "document-uri": `${WEB_ORIGIN}/login?token=${PRIVATE_CSP_QUERY}`,
          "blocked-uri": "inline",
          "violated-directive": "script-src",
        },
      }),
    });
    const modernResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/reports+json",
        "x-request-id": CLIENT_REQUEST_ID,
      },
      body: JSON.stringify([
        {
          type: "csp-violation",
          body: {
            documentURL: `${WEB_ORIGIN}/perfil?token=${PRIVATE_CSP_QUERY}`,
            blockedURL: `https://${EXTERNAL_IP}/collect?secret=${PRIVATE_CSP_QUERY}`,
            effectiveDirective: "connect-src",
            disposition: `synthetic-free-text-${PRIVATE_CSP_QUERY}`,
          },
        },
      ]),
    });
    const largeBatchResponse = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/reports+json" },
      body: JSON.stringify(
        Array.from({ length: LARGE_REPORT_BATCH_COUNT }, () => ({
          type: "csp-violation",
          body: { effectiveDirective: "img-src" },
        })),
      ),
    });

    expect(legacyResponse.status).toBe(204);
    expect(modernResponse.status).toBe(204);
    expect(largeBatchResponse.status).toBe(204);
    expect(stdoutWrite).toHaveBeenCalledTimes(3);
    const serializedEvents = emittedLines.join("");
    const events: unknown[] = emittedLines.map((line) => JSON.parse(line));
    expect(events).toHaveLength(3);
    for (const event of events.slice(0, 2)) {
      expect(event).toMatchObject({
        type: "csp_violation",
        severity: "low",
        result: "success",
        route: "/api/{resource}",
        actorClass: "anonymous",
        statusCode: 204,
        quantityRange: "single",
        requestId: expect.stringMatching(REQUEST_ID_PATTERN),
      });
    }
    expect(events[0]).not.toMatchObject({ requestId: CLIENT_REQUEST_ID });
    expect(events[1]).not.toMatchObject({ requestId: CLIENT_REQUEST_ID });
    expect(events[2]).toMatchObject({ quantityRange: "50-99" });
    expect(serializedEvents).not.toContain(PRIVATE_CSP_QUERY);
    expect(serializedEvents).not.toContain(EXTERNAL_IP);
    expect(serializedEvents).not.toContain("tracker.example");
    expect(serializedEvents).not.toContain("script-src");
    expect(serializedEvents).not.toContain("connect-src");
    expect(serializedEvents).not.toContain("disposition");
  });
});
