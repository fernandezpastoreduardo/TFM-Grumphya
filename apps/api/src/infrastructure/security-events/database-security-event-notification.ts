import { randomUUID } from "node:crypto";
import { parseSecurityEvent, type SecurityEvent } from "./security-event";

export const DATABASE_SECURITY_NOTIFICATION_CHANNEL =
  "grumphya_security_events";
const DATABASE_SECURITY_NOTIFICATION_TYPES = new Map<
  string,
  SecurityEvent["type"]
>([
  ["database_unexpected_session", "database_unexpected_session"],
  ["database_privilege_change", "database_privilege_change"],
]);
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

  const eventType = DATABASE_SECURITY_NOTIFICATION_TYPES.get(payload);
  if (!eventType) return null;

  const now = options.now ?? (() => new Date());
  const createRequestId = options.createRequestId ?? randomUUID;
  return parseSecurityEvent({
    type: eventType,
    severity: "high",
    result: "success",
    route: DATABASE_SECURITY_ROUTE,
    actorClass: "database",
    timestampUtc: now().toISOString(),
    requestId: createRequestId(),
  });
}
