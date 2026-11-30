import { randomUUID } from "node:crypto";
import {
  parseSecurityEvent,
  type SecurityDatabaseEvidence,
  type SecurityEvent,
} from "./security-event";

export const DATABASE_SECURITY_NOTIFICATION_CHANNEL =
  "grumphya_security_events";
const DATABASE_UNEXPECTED_SESSION_PREFIX = "database_unexpected_session:";
const DATABASE_PRIVILEGE_CHANGE_PREFIX = "database_privilege_change:";
const DATABASE_ROLE_CLASSES = [
  "runtime",
  "migration",
  "operator",
  "unknown",
] as const;
const DATABASE_SECURITY_ROUTE = "/system/postgresql";

type DatabaseSecurityNotificationOptions = {
  now?: () => Date;
  createRequestId?: () => string;
};

export function parseDatabaseSecurityNotification(
  channel: unknown,
  payload: unknown,
  options: DatabaseSecurityNotificationOptions = {},
): SecurityEvent | null {
  if (
    channel !== DATABASE_SECURITY_NOTIFICATION_CHANNEL ||
    typeof payload !== "string"
  ) {
    return null;
  }

  const event = parseDatabasePayload(payload);
  if (!event) return null;

  const now = options.now ?? (() => new Date());
  const createRequestId = options.createRequestId ?? randomUUID;
  return parseSecurityEvent({
    type: event.type,
    severity: "high",
    result: "success",
    route: DATABASE_SECURITY_ROUTE,
    actorClass: "database",
    timestampUtc: now().toISOString(),
    requestId: createRequestId(),
    ...(event.databaseEvidence
      ? { databaseEvidence: event.databaseEvidence }
      : {}),
  });
}

function parseDatabasePayload(payload: string): {
  type: SecurityEvent["type"];
  databaseEvidence?: SecurityDatabaseEvidence;
} | null {
  if (payload === "database_unexpected_session") {
    return { type: "database_unexpected_session" };
  }
  if (payload === "database_privilege_change") {
    return { type: "database_privilege_change" };
  }

  if (payload.startsWith(DATABASE_UNEXPECTED_SESSION_PREFIX)) {
    const fields = payload
      .slice(DATABASE_UNEXPECTED_SESSION_PREFIX.length)
      .split(":");
    if (fields.length !== 2) return null;
    const [applicationClass, roleClass] = fields;
    if (
      (applicationClass !== "approved" && applicationClass !== "unknown") ||
      !isDatabaseRoleClass(roleClass)
    ) {
      return null;
    }
    return {
      type: "database_unexpected_session",
      databaseEvidence: { type: "origin", applicationClass, roleClass },
    };
  }

  if (payload.startsWith(DATABASE_PRIVILEGE_CHANGE_PREFIX)) {
    const fields = payload
      .slice(DATABASE_PRIVILEGE_CHANGE_PREFIX.length)
      .split(":");
    if (fields.length !== 2) return null;
    const [operation, actorClass] = fields;
    if (
      (operation !== "grant" && operation !== "revoke") ||
      !isDatabaseRoleClass(actorClass)
    ) {
      return null;
    }
    return {
      type: "database_privilege_change",
      databaseEvidence: {
        type: "privilege_change",
        operation,
        actorClass,
      },
    };
  }

  return null;
}

function isDatabaseRoleClass(
  value: string,
): value is (typeof DATABASE_ROLE_CLASSES)[number] {
  return DATABASE_ROLE_CLASSES.some((roleClass) => roleClass === value);
}
