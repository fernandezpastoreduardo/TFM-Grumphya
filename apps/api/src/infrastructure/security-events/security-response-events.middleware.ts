import type { Request, RequestHandler } from "express";
import { getRequestId } from "./request-correlation.middleware";
import { emitSecurityEvent, type SecurityEvent } from "./security-event";
import {
  isAccountRoute,
  isAdminRoute,
  normalizeSecurityRoute,
} from "./security-event-route";
import {
  createExtractionRateDetector,
  type ExtractionRateDetector,
} from "./extraction-rate-detector";
import { sanitizeSecurityUserAgent } from "./security-request-context";

type EventEmitter = (input: unknown) => SecurityEvent;
type RequestWithUser = Request & {
  user?: { userId?: unknown };
  auditTechnicalIdentity?: {
    issuer: string;
    subject: string;
    domain: string;
    hostname: string;
    kid: string;
  };
};

const SUCCESS_STATUS_MIN = 200;
const SUCCESS_STATUS_MAX = 299;
const NO_CONTENT_STATUS = 204;
const KILOBYTE = 1024;
const TEN_KILOBYTES = 10 * KILOBYTE;
const HUNDRED_KILOBYTES = 100 * KILOBYTE;
const EXTRACTION_MAXIMUM_TRACKED_ACCOUNTS = 10_000;
const EXTRACTION_WINDOW_MS = 10 * 60_000;
const EXTRACTION_READ_THRESHOLD = 20;
const EXTRACTION_BYTE_THRESHOLD = 1_000_000;
const CONTACT_MESSAGE_RETRY_ROUTE =
  "/api/contact-messages/{messageId}/confirmation/retry";

export function createSecurityResponseEventsMiddleware(
  emit: EventEmitter = emitSecurityEvent,
  extractionDetector: ExtractionRateDetector = createExtractionRateDetector({
    maximumEntries: EXTRACTION_MAXIMUM_TRACKED_ACCOUNTS,
    windowMs: EXTRACTION_WINDOW_MS,
    readThreshold: EXTRACTION_READ_THRESHOLD,
    byteThreshold: EXTRACTION_BYTE_THRESHOLD,
  }),
): RequestHandler {
  return (request, response, next) => {
    response.once("finish", () => {
      const normalizedRoute = normalizeSecurityRoute(readRequestPath(request));
      const statusCode = response.statusCode;
      const event = classifyResponseEvent(
        request as RequestWithUser,
        normalizedRoute,
        statusCode,
      );
      if (!event) return;

      const requestId = getRequestId(request);
      if (!requestId) return;
      const requestContext = readRequestContext(request as RequestWithUser);
      const responseBytes = isSuccessStatus(statusCode)
        ? parseContentLength(response.getHeader("content-length"))
        : Number.NaN;
      const responseBytesRange = readResponseBytesRange(responseBytes);

      emit({
        type: event.type,
        severity: event.severity,
        result: event.result,
        route: normalizedRoute,
        actorClass: classifyActor(
          request as RequestWithUser,
          normalizedRoute,
          statusCode,
        ),
        timestampUtc: new Date().toISOString(),
        requestId,
        statusCode,
        requestContext,
        ...(responseBytesRange ? { responseBytesRange } : {}),
      });
      emitExtractionAnomaly(
        request as RequestWithUser,
        normalizedRoute,
        statusCode,
        responseBytes,
        requestId,
        requestContext,
        extractionDetector,
        emit,
      );
    });
    next();
  };
}

function readRequestContext(
  request: RequestWithUser,
): SecurityEvent["requestContext"] {
  const identity = request.auditTechnicalIdentity;
  const userAgent = request.headers?.["user-agent"];
  return {
    sourceIp: request.ip ?? null,
    method: request.method,
    userAgent: sanitizeSecurityUserAgent(userAgent),
    ...(identity
      ? {
          technicalIdentity: {
            issuer: identity.issuer,
            subject: identity.subject,
            domain: identity.domain,
            hostname: identity.hostname,
            keyId: identity.kid,
          },
        }
      : {}),
  };
}

function readRequestPath(request: Request): string {
  const path = selectRequestPath(request);
  const queryIndex = path.indexOf("?");
  const fragmentIndex = path.indexOf("#");
  const endIndex = [queryIndex, fragmentIndex]
    .filter((index) => index >= 0)
    .reduce((currentEnd, index) => Math.min(currentEnd, index), path.length);
  return path.slice(0, endIndex);
}

function selectRequestPath(request: Request): string {
  if (typeof request.path === "string") return request.path;
  if (typeof request.url === "string") return request.url;
  return "/";
}

type EventClassification = Pick<SecurityEvent, "type" | "severity" | "result">;

function classifyResponseEvent(
  request: RequestWithUser,
  route: SecurityEvent["route"],
  statusCode: number,
): EventClassification | undefined {
  const isSuccessful = isSuccessStatus(statusCode);
  if (route === "/api/auth/login") {
    if (statusCode === 401) return failedAuthentication();
    if (statusCode === 429) return rateLimitedAuthentication();
    if (statusCode === 428) return challengeRequired();
    if (isSuccessful) return successfulAuthentication();
  }
  if (route === "/api/auth/refresh") {
    if (statusCode === 401) return rejectedCredential();
    if (isSuccessful && statusCode !== NO_CONTENT_STATUS) {
      return refreshedToken();
    }
  }
  if (route === "/api/auth/logout" && isSuccessful) return endedSession();
  if (statusCode === 401) return rejectedCredential();
  if (statusCode === 403) return deniedAuthorization();
  if (
    statusCode === 404 &&
    request.method === "POST" &&
    route === CONTACT_MESSAGE_RETRY_ROUTE &&
    typeof request.user?.userId === "string"
  ) {
    return deniedAuthorizationFailure();
  }
  if (statusCode === 428) return challengeRequired();
  if (statusCode === 429) return rateLimitedRequest();
  if (isSuccessful && isAdminRoute(route)) return successfulAdminAction();
  if (isSuccessful && request.method === "GET" && isAccountRoute(route)) {
    return successfulSensitiveRead();
  }
  if (
    isSuccessful &&
    route === "/api/account/{resource}" &&
    request.method === "POST" &&
    request.path === "/api/account/subscriptions/purchase"
  ) {
    return changedPlan();
  }
  return undefined;
}

function classifyActor(
  request: RequestWithUser,
  route: SecurityEvent["route"],
  statusCode: number,
): SecurityEvent["actorClass"] {
  if (route === "/api/auth/login" && isSuccessStatus(statusCode)) {
    return "account";
  }
  if (route === "/api/auth/refresh" && isSuccessStatus(statusCode)) {
    return "account";
  }
  if (route === "/api/auth/logout" && isSuccessStatus(statusCode)) {
    return "account";
  }
  if (typeof request.user?.userId !== "string") return "anonymous";
  if (isAdminRoute(route) && isSuccessStatus(statusCode)) return "admin";
  return "account";
}

function readResponseBytesRange(
  bytes: number,
): SecurityEvent["responseBytesRange"] {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return undefined;
  if (bytes < KILOBYTE) return "0-1k";
  if (bytes < TEN_KILOBYTES) return "1k-10k";
  if (bytes < HUNDRED_KILOBYTES) return "10k-100k";
  return "100k+";
}

function emitExtractionAnomaly(
  request: RequestWithUser,
  route: SecurityEvent["route"],
  statusCode: number,
  responseBytes: number,
  requestId: string,
  requestContext: SecurityEvent["requestContext"],
  detector: ExtractionRateDetector,
  emit: EventEmitter,
): void {
  const accountKey = request.user?.userId;
  if (
    !isSuccessStatus(statusCode) ||
    request.method !== "GET" ||
    !isAccountRoute(route) ||
    typeof accountKey !== "string" ||
    !Number.isSafeInteger(responseBytes) ||
    responseBytes < 0
  ) {
    return;
  }
  const now = new Date();
  const isAnomalous = detector.observe(
    accountKey,
    now.getTime(),
    responseBytes,
  );
  if (!isAnomalous) return;
  const extractionEvidence = detector.getEvidence(accountKey, now.getTime());
  if (!extractionEvidence) return;
  emit({
    type: "extraction_anomaly",
    severity: "high",
    result: "success",
    route,
    actorClass: "account",
    timestampUtc: now.toISOString(),
    requestId,
    statusCode,
    requestContext,
    responseBytesRange: readResponseBytesRange(responseBytes),
    extractionEvidence,
  });
}

function parseContentLength(
  contentLength: number | string | string[] | undefined,
): number {
  if (typeof contentLength === "number") return contentLength;
  if (typeof contentLength !== "string" || !/^\d+$/u.test(contentLength)) {
    return Number.NaN;
  }
  return Number(contentLength);
}

function isSuccessStatus(statusCode: number): boolean {
  return statusCode >= SUCCESS_STATUS_MIN && statusCode <= SUCCESS_STATUS_MAX;
}

function failedAuthentication(): EventClassification {
  return {
    type: "authentication_failed",
    severity: "medium",
    result: "failure",
  };
}

function successfulAuthentication(): EventClassification {
  return {
    type: "authentication_succeeded",
    severity: "low",
    result: "success",
  };
}

function rateLimitedAuthentication(): EventClassification {
  return {
    type: "authentication_rate_limited",
    severity: "medium",
    result: "blocked",
  };
}

function challengeRequired(): EventClassification {
  return {
    type: "security_challenge_required",
    severity: "medium",
    result: "blocked",
  };
}

function rejectedCredential(): EventClassification {
  return { type: "credential_rejected", severity: "medium", result: "failure" };
}

function endedSession(): EventClassification {
  return { type: "session_ended", severity: "low", result: "success" };
}

function refreshedToken(): EventClassification {
  return { type: "token_refreshed", severity: "low", result: "success" };
}

function deniedAuthorization(): EventClassification {
  return {
    type: "authorization_denied",
    severity: "medium",
    result: "blocked",
  };
}

function deniedAuthorizationFailure(): EventClassification {
  return {
    type: "authorization_denied",
    severity: "medium",
    result: "failure",
  };
}

function rateLimitedRequest(): EventClassification {
  return {
    type: "security_rate_limited",
    severity: "medium",
    result: "blocked",
  };
}

function successfulAdminAction(): EventClassification {
  return { type: "privileged_action", severity: "low", result: "success" };
}

function successfulSensitiveRead(): EventClassification {
  return { type: "sensitive_read", severity: "low", result: "success" };
}

function changedPlan(): EventClassification {
  return { type: "plan_changed", severity: "low", result: "success" };
}
