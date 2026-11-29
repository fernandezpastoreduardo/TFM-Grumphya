import { Body, Controller, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { getRequestId } from "../infrastructure/security-events/request-correlation.middleware";
import { emitSecurityEvent } from "../infrastructure/security-events/security-event";

const MAX_REPORTS_PER_REQUEST = 10;
const MAX_REPORT_COUNT_TO_DISTINGUISH = 100;
const CSP_REPORT_FIELD_NAMES = [
  "document-uri",
  "documentURL",
  "blocked-uri",
  "blockedURL",
  "source-file",
  "sourceFile",
  "effective-directive",
  "effectiveDirective",
  "violated-directive",
  "violatedDirective",
  "disposition",
  "line-number",
  "lineNumber",
  "status-code",
  "statusCode",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCspReport(value: unknown): boolean {
  return (
    isRecord(value) &&
    CSP_REPORT_FIELD_NAMES.some((fieldName) => fieldName in value)
  );
}

function extractReports(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload
      .slice(0, MAX_REPORTS_PER_REQUEST)
      .filter(isRecord)
      .filter((report) => report.type === "csp-violation")
      .map((report) => report.body);
  }
  if (!isRecord(payload)) return [];
  if ("csp-report" in payload) return [payload["csp-report"]];
  return [payload];
}

function countCspReports(payload: unknown): number {
  if (Array.isArray(payload)) {
    let reportCount = 0;
    for (const report of payload) {
      if (
        isRecord(report) &&
        report.type === "csp-violation" &&
        isCspReport(report.body)
      ) {
        reportCount += 1;
        if (reportCount >= MAX_REPORT_COUNT_TO_DISTINGUISH) {
          return MAX_REPORT_COUNT_TO_DISTINGUISH;
        }
      }
    }
    return reportCount;
  }

  if (!isRecord(payload)) return 0;
  if ("csp-report" in payload) {
    return isCspReport(payload["csp-report"]) ? 1 : 0;
  }
  return isCspReport(payload) ? 1 : 0;
}

@Controller("csp-reports")
export class CspReportController {
  @Post()
  @HttpCode(204)
  receive(@Body() payload: unknown, @Req() request: Request): void {
    const reportCount = countCspReports(payload);
    const requestId = getRequestId(request);
    if (reportCount === 0 || !requestId) return;

    emitSecurityEvent({
      type: "csp_violation",
      severity: "low",
      result: "success",
      route: "/api/{resource}",
      actorClass: "anonymous",
      timestampUtc: new Date().toISOString(),
      requestId,
      statusCode: 204,
      quantityRange: getReportQuantityRange(reportCount),
    });
  }
}

function getReportQuantityRange(
  reportCount: number,
): "single" | "2-9" | "10-49" | "50-99" | "100+" {
  if (reportCount === 1) return "single";
  if (reportCount < 10) return "2-9";
  if (reportCount < 50) return "10-49";
  if (reportCount < MAX_REPORT_COUNT_TO_DISTINGUISH) return "50-99";
  return "100+";
}

export const cspReportInternals = { extractReports, isCspReport };
