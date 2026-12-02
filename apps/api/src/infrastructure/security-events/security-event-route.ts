import { SECURITY_EVENT_ROUTES, type SecurityEvent } from "./security-event";

const ACCOUNT_ROOT_ROUTE = "/api/account";
const ADMIN_ROUTE_PREFIX = "/api/admin/";
const ACCOUNT_ROUTE_PREFIX = "/api/account/";
const REGISTRATION_ROUTE_PREFIXES = ["/api/registration", "/api/registrations"];
const PASSWORD_RESET_ROUTE_PREFIX = "/api/auth/password-reset/";
const CONTACT_MESSAGE_ROUTE_PREFIX = "/api/contact-messages/";
const CONTACT_MESSAGE_RETRY_ROUTE =
  "/api/contact-messages/{messageId}/confirmation/retry";
const EVALUATION_ROUTE = "/api/evaluation-process";
const ROAST_ROUTE = "/api/roast";
const INTERNAL_ROUTE_PREFIX = "/api/internal/";
const API_ROUTE_PREFIX = "/api/";
const AUDIT_ROUTE_PREFIX = "/api/audit/";

export function normalizeSecurityRoute(path: string): SecurityEvent["route"] {
  const normalizedPath = normalizePath(path);
  if (isKnownExactRoute(normalizedPath)) return normalizedPath;
  if (isKnownAuditRoute(normalizedPath)) return normalizedPath;
  if (normalizedPath.startsWith(AUDIT_ROUTE_PREFIX)) {
    return "/api/{resource}";
  }
  if (normalizedPath.startsWith(ADMIN_ROUTE_PREFIX)) {
    return "/api/admin/{resource}";
  }
  if (normalizedPath.startsWith(ACCOUNT_ROUTE_PREFIX)) {
    return "/api/account/{resource}";
  }
  if (
    REGISTRATION_ROUTE_PREFIXES.some((prefix) =>
      normalizedPath.startsWith(prefix),
    )
  ) {
    return "/api/registration";
  }
  if (normalizedPath.startsWith(PASSWORD_RESET_ROUTE_PREFIX)) {
    return "/api/auth/password-reset";
  }
  if (normalizedPath === EVALUATION_ROUTE) return EVALUATION_ROUTE;
  if (normalizedPath === ROAST_ROUTE) return ROAST_ROUTE;
  if (isContactMessageRetryRoute(normalizedPath)) {
    return CONTACT_MESSAGE_RETRY_ROUTE;
  }
  if (
    normalizedPath === "/api/contact-messages" ||
    normalizedPath.startsWith(CONTACT_MESSAGE_ROUTE_PREFIX)
  ) {
    return "/api/contact-messages";
  }
  if (normalizedPath.startsWith(INTERNAL_ROUTE_PREFIX)) {
    return "/api/internal/{resource}";
  }
  if (normalizedPath.startsWith(API_ROUTE_PREFIX)) return "/api/{resource}";
  return "/api/unknown";
}

function isKnownAuditRoute(path: string): path is SecurityEvent["route"] {
  return (
    path === "/api/audit/infrastructure" ||
    path === "/api/audit/deployment" ||
    path === "/api/audit/dependencies" ||
    path === "/api/audit/auth" ||
    path === "/api/audit/quality" ||
    path === "/api/audit/privacy" ||
    path === "/api/audit/ai"
  );
}

function isContactMessageRetryRoute(path: string): boolean {
  return /^\/api\/contact-messages\/[^/]+\/confirmation\/retry$/u.test(path);
}

export function isAccountRoute(route: SecurityEvent["route"]): boolean {
  return route === ACCOUNT_ROOT_ROUTE || route.startsWith(ACCOUNT_ROUTE_PREFIX);
}

export function isAdminRoute(route: SecurityEvent["route"]): boolean {
  return route === "/api/admin/{resource}";
}

function normalizePath(path: string): string {
  let normalized = path.replace(/\/{2,}/gu, "/").toLowerCase();
  while (normalized.length > 1 && normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

function isKnownExactRoute(route: string): route is SecurityEvent["route"] {
  return SECURITY_EVENT_ROUTES.includes(route as SecurityEvent["route"]);
}
