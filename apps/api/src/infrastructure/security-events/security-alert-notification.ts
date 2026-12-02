import { isIP } from "node:net";
import { isEmailAddress } from "../validation/email-address";
import type { MailMessage } from "../mail/mail.service";
import type { SecurityAlertTransition } from "./security-alert-rules";
import { parseSecurityEvent } from "./security-event";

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
const MAX_ALERT_WINDOW_MINUTES = 24 * 60;
const ALERT_ID_PATTERN =
  /^SEC-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/u;
const LOCAL_TIME_ZONE = "Europe/Madrid";
const LOCAL_TIME_FORMATTER = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeStyle: "medium",
  timeZone: LOCAL_TIME_ZONE,
});

const ALERT_DESCRIPTIONS: Record<SecurityAlertTransition["ruleCode"], string> =
  {
    AUTH_FAILURE_BURST:
      "Se ha superado el umbral de fallos de autenticación en la ventana observada.",
    PRIVILEGED_ACTION: "Se ha registrado una acción privilegiada completada.",
    EVENT_PIPELINE_MISSING:
      "El monitor no ha recibido a tiempo la señal de actividad del canal de eventos.",
    EGRESS_OBSERVER_MISSING:
      "El monitor no ha recibido a tiempo la señal de actividad del observador de tráfico saliente.",
    EXTRACTION_PATTERN:
      "Se ha detectado un patrón de lecturas que supera el umbral de extracción configurado.",
    DATABASE_NEW_ORIGIN:
      "Se ha detectado un origen de sesión de base de datos no reconocido por la política.",
    DATABASE_PRIVILEGE_CHANGE:
      "Se ha detectado un cambio de privilegios en la base de datos.",
    SENSITIVE_READ_VOLUME:
      "Se ha detectado un volumen elevado de lecturas sensibles.",
    DISK_SPACE_LOW:
      "El espacio libre del sistema de archivos del monitor ha caído por debajo del umbral.",
    EGRESS_NEW_DESTINATION:
      "Se ha observado un destino saliente no contemplado en la política de comunicaciones.",
    EGRESS_VOLUME_HIGH:
      "El volumen saliente ha alcanzado el umbral configurado para el servicio.",
  };
const EGRESS_ALLOWLIST_EXPLANATION =
  "La señal compara el destino con la allowlist técnica activa; no comprueba por sí sola la lista de servicios declarados en la política de privacidad.";

export type SecurityAlertMailEvidence = {
  alertId: string;
  evidenceAvailable: boolean;
  egressDestination?: SecurityAlertMailDestination;
};

export type SecurityAlertMailDestination = {
  project: string;
  service: string;
  destinationIp: string;
  destinationPort: number;
  protocol: "tcp" | "udp" | "unknown";
  connectionCount: number | null;
  outboundBytes: number | null;
  byteMeasurement: "measured" | "unavailable";
  evidenceTruncated: boolean;
};

export function buildSecurityAlertMailMessage(
  recipient: string,
  releaseSha: string,
  input: unknown,
  evidenceContext?: SecurityAlertMailEvidence,
): MailMessage {
  if (!isEmailAddress(recipient) || !RELEASE_SHA_PATTERN.test(releaseSha)) {
    throw new TypeError("Security alert delivery configuration is invalid.");
  }

  const transition = parseSecurityAlertTransition(input);
  if (
    evidenceContext &&
    (!ALERT_ID_PATTERN.test(evidenceContext.alertId) ||
      typeof evidenceContext.evidenceAvailable !== "boolean" ||
      (evidenceContext.egressDestination !== undefined &&
        (transition.ruleCode !== "EGRESS_NEW_DESTINATION" ||
          !isValidMailDestination(evidenceContext.egressDestination))))
  ) {
    throw new TypeError("Security alert evidence context is invalid.");
  }
  const subject = `[Grumphya] ${getAlertName(transition.ruleCode)} — ${transition.state}`;
  const text = formatTextMessage(transition, releaseSha, evidenceContext);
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
    REQUIRED_ALERT_FIELDS.some((field) => !(field in input)) ||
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

  if ("event" in input) parseSecurityEvent(input.event);
  if (
    "correlatedEvents" in input &&
    (!Array.isArray(input.correlatedEvents) ||
      input.correlatedEvents.length > 2_000 ||
      input.correlatedEvents.some((event) => {
        try {
          parseSecurityEvent(event);
          return false;
        } catch {
          return true;
        }
      }))
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }
  if (
    "eventCount" in input &&
    (!Number.isInteger(input.eventCount) ||
      (input.eventCount as number) < 1 ||
      (input.eventCount as number) > 1_000_000)
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }
  if (
    "authenticationCategories" in input &&
    (!Array.isArray(input.authenticationCategories) ||
      input.authenticationCategories.length > 5 ||
      input.authenticationCategories.some(
        (category) => !AUTHENTICATION_CATEGORIES.has(String(category)),
      ))
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }
  if (
    "lastHeartbeatUtc" in input &&
    !(input.lastHeartbeatUtc === null || isUtcTimestamp(input.lastHeartbeatUtc))
  ) {
    throw new TypeError("Security alert transition is invalid.");
  }
  if ("evidenceOnly" in input && typeof input.evidenceOnly !== "boolean") {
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
  "event",
  "correlatedEvents",
  "eventCount",
  "authenticationCategories",
  "lastHeartbeatUtc",
  "evidenceOnly",
]);

const REQUIRED_ALERT_FIELDS = [
  "ruleCode",
  "state",
  "severity",
  "timestampUtc",
  "windowMinutes",
] as const;

const AUTHENTICATION_CATEGORIES = new Set([
  "authentication_failed",
  "authentication_rate_limited",
  "credential_rejected",
  "authorization_denied",
  "resource_access_denied",
]);

function formatTextMessage(
  alert: SecurityAlertTransition,
  releaseSha: string,
  evidenceContext: SecurityAlertMailEvidence | undefined,
): string {
  const localTime = LOCAL_TIME_FORMATTER.format(new Date(alert.timestampUtc));
  const alertId = evidenceContext?.alertId ?? "no disponible";
  const evidenceStatus = evidenceContext?.evidenceAvailable
    ? "disponible"
    : "no confirmada";
  const evidenceInstructions = evidenceContext?.evidenceAvailable
    ? `Consulta: ejecutar en el servidor autorizado: docker exec --user node grumphya-security-monitor-1 node apps/api/dist/infrastructure/security-events/security-alert-evidence.cli.js show ${alertId}`
    : "Consulta: no hay un registro persistido confirmado para esta alerta.";
  const persistenceStatus =
    evidenceContext && !evidenceContext.evidenceAvailable
      ? "Estado degradado: el registro de evidencia no pudo confirmarse; conserva este aviso como señal disponible."
      : undefined;
  const destinationDetails =
    alert.ruleCode === "EGRESS_NEW_DESTINATION"
      ? formatEgressDestination(evidenceContext?.egressDestination)
      : undefined;
  return [
    `[Grumphya] Alerta de seguridad: ${getAlertName(alert.ruleCode)}`,
    `Identificador: ${alertId}`,
    `Código: ${alert.ruleCode}`,
    `Estado: ${alert.state}`,
    `Severidad: ${alert.severity}`,
    `Hora UTC: ${alert.timestampUtc}`,
    `Hora local: ${localTime} (${LOCAL_TIME_ZONE})`,
    `Ventana: ${formatWindow(alert.windowMinutes)}`,
    `Release SHA: ${releaseSha}`,
    "",
    "¿Qué ha sucedido?",
    ALERT_DESCRIPTIONS[alert.ruleCode],
    alert.ruleCode === "EGRESS_NEW_DESTINATION"
      ? EGRESS_ALLOWLIST_EXPLANATION
      : undefined,
    destinationDetails,
    "",
    "La alerta señala una condición que requiere revisión; por sí sola no confirma una extracción de datos ni una intrusión.",
    persistenceStatus,
    `Evidencia interna: ${evidenceStatus}`,
    evidenceInstructions,
    "Acción recomendada: revisar la evidencia asociada y registrar la clasificación y resolución de la investigación.",
  ].join("\n");
}

function isValidMailDestination(
  input: unknown,
): input is SecurityAlertMailDestination {
  return (
    isRecord(input) &&
    Object.keys(input).length === MAIL_DESTINATION_FIELDS.length &&
    MAIL_DESTINATION_FIELDS.every((field) => field in input) &&
    typeof input.project === "string" &&
    /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(input.project) &&
    typeof input.service === "string" &&
    /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(input.service) &&
    typeof input.destinationIp === "string" &&
    isIP(input.destinationIp) !== 0 &&
    typeof input.destinationPort === "number" &&
    Number.isInteger(input.destinationPort) &&
    input.destinationPort >= 1 &&
    input.destinationPort <= 65_535 &&
    (input.protocol === "tcp" ||
      input.protocol === "udp" ||
      input.protocol === "unknown") &&
    (input.connectionCount === null ||
      (typeof input.connectionCount === "number" &&
        Number.isSafeInteger(input.connectionCount) &&
        input.connectionCount > 0)) &&
    (input.outboundBytes === null ||
      (typeof input.outboundBytes === "number" &&
        Number.isSafeInteger(input.outboundBytes) &&
        input.outboundBytes >= 0)) &&
    (input.byteMeasurement === "measured" ||
      input.byteMeasurement === "unavailable") &&
    typeof input.evidenceTruncated === "boolean"
  );
}

const MAIL_DESTINATION_FIELDS = [
  "project",
  "service",
  "destinationIp",
  "destinationPort",
  "protocol",
  "connectionCount",
  "outboundBytes",
  "byteMeasurement",
  "evidenceTruncated",
] as const;

function formatEgressDestination(
  destination: SecurityAlertMailDestination | undefined,
): string {
  if (!destination) {
    return "Destino observado: no disponible en la evidencia de esta notificación.";
  }
  const address =
    isIP(destination.destinationIp) === 6
      ? `[${destination.destinationIp}]`
      : destination.destinationIp;
  const byteCount =
    destination.byteMeasurement === "measured" &&
    destination.outboundBytes !== null
      ? `${destination.outboundBytes} bytes`
      : "no disponible";
  const truncatedNote = destination.evidenceTruncated
    ? "La muestra estaba truncada; puede haber más destinos."
    : undefined;
  return [
    `Destino observado: ${address}:${destination.destinationPort} (${destination.protocol.toUpperCase()})`,
    `Proyecto y servicio: ${destination.project}/${destination.service}`,
    `Conexiones observadas: ${destination.connectionCount ?? "no disponible"}`,
    `Bytes salientes: ${byteCount}`,
    "Dominio: no determinado por la IP; no se ha inferido mediante DNS inverso.",
    truncatedNote,
  ]
    .filter((line): line is string => line !== undefined)
    .join("\n");
}

function getAlertName(ruleCode: SecurityAlertTransition["ruleCode"]): string {
  if (ruleCode === "EGRESS_NEW_DESTINATION")
    return "destino saliente fuera de política";
  if (ruleCode === "EGRESS_VOLUME_HIGH") return "volumen saliente elevado";
  if (ruleCode === "AUTH_FAILURE_BURST")
    return "múltiples fallos de autenticación";
  return ALERT_DESCRIPTIONS[ruleCode].replace(/[.!]$/u, "");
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

function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !UTC_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}
