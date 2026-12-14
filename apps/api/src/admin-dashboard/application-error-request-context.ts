import { isIP } from "node:net";
import type { Request } from "express";
import { getRequestId } from "../infrastructure/security-events/request-correlation.middleware";
import { normalizeSecurityRoute } from "../infrastructure/security-events/security-event-route";
import { sanitizeSecurityUserAgent } from "../infrastructure/security-events/security-request-context";

const HTTP_METHOD_PATTERN = /^[A-Z]{1,16}$/u;
const CRAWLER_USER_AGENT_PATTERN =
  /(?:bot|crawler|spider|slurp|bingpreview|facebookexternalhit|ia_archiver)/iu;
const MONITOR_USER_AGENT_PATTERN =
  /(?:uptimerobot|pingdom|statuscake|healthcheck|synthetic monitor)/iu;
const AUTOMATION_USER_AGENT_PATTERN =
  /\b(?:curl|wget|python-requests|node-fetch|undici|axios|go-http-client|okhttp)\b/iu;
const BROWSER_USER_AGENT_PATTERN =
  /\b(?:mozilla\/|chrome\/|safari\/|firefox\/|edg\/|opr\/)\b/iu;

export const APPLICATION_ERROR_ACTOR_CLASSES = [
  "anonymous",
  "account",
  "admin",
] as const;
export const APPLICATION_ERROR_CLIENT_CLASSES = [
  "crawler",
  "monitor",
  "browser",
  "automation",
  "unknown",
] as const;
export const APPLICATION_ERROR_SOURCE_CLASSES = [
  "loopback",
  "non_loopback",
  "unknown",
] as const;

export type ApplicationErrorActorClass =
  (typeof APPLICATION_ERROR_ACTOR_CLASSES)[number];
export type ApplicationErrorClientClass =
  (typeof APPLICATION_ERROR_CLIENT_CLASSES)[number];
export type ApplicationErrorSourceClass =
  (typeof APPLICATION_ERROR_SOURCE_CLASSES)[number];

export type ApplicationErrorRequestContext = {
  route: string;
  method: string;
  actorClass: ApplicationErrorActorClass;
  clientClass: ApplicationErrorClientClass;
  sourceClass: ApplicationErrorSourceClass;
  requestId: string | null;
};

type RequestWithUser = Request & { user?: { userId?: unknown } };

export function createApplicationErrorRequestContext(
  request: RequestWithUser | undefined,
): ApplicationErrorRequestContext | undefined {
  if (!request) return undefined;
  const method = request.method;
  if (typeof method !== "string" || !HTTP_METHOD_PATTERN.test(method)) {
    return undefined;
  }

  const path =
    typeof request.path === "string"
      ? request.path
      : typeof request.url === "string"
        ? request.url.split("?", 1)[0]
        : "/";
  const route = normalizeSecurityRoute(path);
  const actorClass = classifyActor(request, route);
  const clientClass = classifyClient(request.headers?.["user-agent"]);
  const sourceClass = classifySource(request.ip);
  const requestId = getRequestId(request);

  return {
    route,
    method,
    actorClass,
    clientClass,
    sourceClass,
    requestId: isUuid(requestId) ? requestId : null,
  };
}

export function isApplicationErrorRequestContext(
  value: unknown,
): value is ApplicationErrorRequestContext {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const context = value as Record<string, unknown>;
  const expectedKeys = [
    "route",
    "method",
    "actorClass",
    "clientClass",
    "sourceClass",
    "requestId",
  ];
  return (
    Object.keys(context).length === expectedKeys.length &&
    expectedKeys.every((key) => Object.hasOwn(context, key)) &&
    typeof context.route === "string" &&
    context.route.length <= 100 &&
    context.route.startsWith("/api/") &&
    !/[?#]/u.test(context.route) &&
    typeof context.method === "string" &&
    HTTP_METHOD_PATTERN.test(context.method) &&
    isOneOf(context.actorClass, APPLICATION_ERROR_ACTOR_CLASSES) &&
    isOneOf(context.clientClass, APPLICATION_ERROR_CLIENT_CLASSES) &&
    isOneOf(context.sourceClass, APPLICATION_ERROR_SOURCE_CLASSES) &&
    (context.requestId === null || isUuid(context.requestId))
  );
}

function classifyActor(
  request: RequestWithUser,
  route: string,
): ApplicationErrorActorClass {
  if (route === "/api/admin/{resource}") return "admin";
  return typeof request.user?.userId === "string" ? "account" : "anonymous";
}

function classifyClient(value: unknown): ApplicationErrorClientClass {
  const userAgent = sanitizeSecurityUserAgent(value) ?? "";
  if (MONITOR_USER_AGENT_PATTERN.test(userAgent)) return "monitor";
  if (CRAWLER_USER_AGENT_PATTERN.test(userAgent)) return "crawler";
  if (AUTOMATION_USER_AGENT_PATTERN.test(userAgent)) return "automation";
  if (BROWSER_USER_AGENT_PATTERN.test(userAgent)) return "browser";
  return "unknown";
}

function classifySource(value: unknown): ApplicationErrorSourceClass {
  if (typeof value !== "string" || isIP(value) === 0) return "unknown";
  const normalized = value.toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") {
    return "loopback";
  }
  const ipv4 = normalized.startsWith("::ffff:")
    ? normalized.slice("::ffff:".length)
    : normalized;
  if (isIP(ipv4) === 4 && Number(ipv4.split(".", 1)[0]) === 127) {
    return "loopback";
  }
  return "non_loopback";
}

function isOneOf<Value extends string>(
  value: unknown,
  values: readonly Value[],
): value is Value {
  return typeof value === "string" && values.includes(value as Value);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
      value,
    )
  );
}
