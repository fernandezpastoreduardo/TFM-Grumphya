import { isEmailAddress } from "../validation/email-address";
import type { MailMessage } from "../mail/mail.service";
import type { SecurityAlertTransition } from "./security-alert-rules";

const ALERT_RULE_CODES = [
  "AUTH_FAILURE_BURST",
  "PRIVILEGED_ACTION",
  "EVENT_PIPELINE_MISSING",
  "EGRESS_OBSERVER_MISSING",
  "EXTRACTION_PATTERN",
  "DATABASE_NEW_ORIGIN",
  "DATABASE_PRIVILEGE_CHANGE",
  "SENSITIVE_READ_VOLUME",
  "DISK_SPACE_LOW",
  "EGRESS_NEW_DESTINATION",
  "EGRESS_VOLUME_HIGH",
] as const satisfies readonly SecurityAlertTransition["ruleCode"][];
const ALERT_STATES = ["opened", "resolved", "triggered"] as const;
const ALERT_SEVERITIES = ["medium", "high"] as const;
const RELEASE_SHA_PATTERN = /^[0-9a-f]{40}$/iu;
const UTC_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const REQUIRED_ALERT_FIELD_COUNT = 5;
const MAX_ALERT_WINDOW_MINUTES = 24 * 60;

export function buildSecurityAlertMailMessage(
  recipient: string,
  releaseSha: string,
  input: unknown,
): MailMessage {
  if (!isEmailAddress(recipient) || !RELEASE_SHA_PATTERN.test(releaseSha)) {
    throw new TypeError("Security alert delivery configuration is invalid.");
  }

  const transition = parseSecurityAlertTransition(input);
  const subject = `[Grumphya] ${transition.ruleCode} ${transition.state}`;
  const text = formatTextMessage(transition, releaseSha);
  return {
    to: recipient,
    subject,
    text,
    html: `<pre>${escapeHtml(text)}</pre>`,
  };
}

function parseSecurityAlertTransition(input: unknown): SecurityAlertTransition {
  if (!isRecord(input)) {
    throw new TypeError("Security alert transition is invalid.");
  }
  const keys = Object.keys(input);
  if (
    keys.length !== REQUIRED_ALERT_FIELD_COUNT ||
    keys.some((key) => !ALLOWED_ALERT_FIELDS.has(key))
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }
  const timestampMs =
    typeof input.timestampUtc === "string" &&
    UTC_TIMESTAMP_PATTERN.test(input.timestampUtc)
      ? Date.parse(input.timestampUtc)
      : Number.NaN;
  if (
    !isOneOf(input.ruleCode, ALERT_RULE_CODES) ||
    !isOneOf(input.state, ALERT_STATES) ||
    !isOneOf(input.severity, ALERT_SEVERITIES) ||
    !Number.isFinite(timestampMs) ||
    new Date(timestampMs).toISOString() !== input.timestampUtc ||
    !Number.isInteger(input.windowMinutes) ||
    (input.windowMinutes as number) < 1 ||
    (input.windowMinutes as number) > MAX_ALERT_WINDOW_MINUTES
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }

  return {
    ruleCode: input.ruleCode,
    state: input.state,
    severity: input.severity,
    timestampUtc: input.timestampUtc,
    windowMinutes: input.windowMinutes as number,
  };
}

const ALLOWED_ALERT_FIELDS = new Set([
  "ruleCode",
  "state",
  "severity",
  "timestampUtc",
  "windowMinutes",
]);

function formatTextMessage(
  alert: SecurityAlertTransition,
  releaseSha: string,
): string {
  return [
    `Código: ${alert.ruleCode}`,
    `Estado: ${alert.state}`,
    `Severidad: ${alert.severity}`,
    `Hora UTC: ${alert.timestampUtc}`,
    `Ventana: ${formatWindow(alert.windowMinutes)}`,
    `Release SHA: ${releaseSha}`,
  ].join("\n");
}

function formatWindow(minutes: number): string {
  return `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => {
    if (character === "&") return "&amp;";
    if (character === "<") return "&lt;";
    if (character === ">") return "&gt;";
    if (character === '"') return "&quot;";
    return "&#39;";
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<Value extends string>(
  value: unknown,
  values: readonly Value[],
): value is Value {
  return typeof value === "string" && values.some((entry) => entry === value);
}
