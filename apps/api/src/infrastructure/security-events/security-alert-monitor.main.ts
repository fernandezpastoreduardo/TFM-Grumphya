import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MailService } from "../mail/mail.service";
import { buildSecurityAlertMailMessage } from "./security-alert-notification";
import {
  parseSecurityAlertMonitorSettings,
  type SecurityAlertMonitorSettings,
} from "./security-alert-monitor-settings";
import { createSecurityAlertMonitor } from "./security-alert-monitor";
import { createSecurityMonitorFilesystemObserver } from "./security-monitor-filesystem";
import { listenForAuthenticatedSecurityEvents } from "./security-alert-authenticated-udp-server";
import { parseSecurityEventHmacKey } from "./security-event-hmac-envelope";
import { listenForSecurityEvents } from "./security-alert-udp-server";
import { createSecurityAlertEvidenceStore } from "./security-alert-evidence-store";
import { deriveSecurityEvidenceIntegrityKey } from "./security-evidence-integrity-key";
import { createSecurityAlertDelivery } from "./security-alert-delivery";

const DEFAULT_ALERT_SETTINGS_FILE = "/run/secrets/security_alert_settings";
const DEFAULT_MAIL_SETTINGS_FILE = "/run/secrets/mail_settings";
const DEFAULT_HOST_EVENT_HMAC_KEY_FILE = "/run/secrets/host_security_event_key";
const DEFAULT_EVIDENCE_DIRECTORY = "/var/lib/grumphya-security-alerts";
const EVIDENCE_FILE_NAME = "security-alert-evidence.jsonl";
const DEFAULT_UDP_PORT = 5514;
const DEFAULT_HOST_EVENT_UDP_PORT = 5515;
const MONITOR_CHECK_INTERVAL_MS = 30_000;
const EVIDENCE_PRUNE_INTERVAL_MS = 30_000;
const RELEASE_SHA_PATTERN = /^[0-9a-f]{40}$/iu;
const ALERT_DELIVERY_FAILED_MESSAGE = "SECURITY_ALERT_DELIVERY_FAILED\n";
const ALERT_INPUT_FAILED_MESSAGE = "SECURITY_ALERT_INPUT_UNAVAILABLE\n";
const AUTHENTICATED_ALERT_INPUT_FAILED_MESSAGE =
  "SECURITY_ALERT_AUTHENTICATED_INPUT_UNAVAILABLE\n";
const AUTHENTICATED_EVENT_REJECTED_MESSAGE =
  "SECURITY_EVENT_AUTHENTICATED_INPUT_REJECTED\n";
const MONITOR_START_FAILED_MESSAGE = "SECURITY_ALERT_MONITOR_START_FAILED\n";
const FILESYSTEM_CHECK_FAILED_MESSAGE =
  "SECURITY_MONITOR_FILESYSTEM_CHECK_FAILED\n";
const EVIDENCE_PERSISTENCE_FAILED_MESSAGE =
  "SECURITY_ALERT_EVIDENCE_PERSISTENCE_FAILED\n";

async function bootstrapSecurityAlertMonitor(): Promise<void> {
  const settings = loadSettings();
  const releaseSha = process.env.DEPLOY_SHA ?? "";
  if (!RELEASE_SHA_PATTERN.test(releaseSha)) {
    throw new Error("Security alert monitor release identity is invalid.");
  }

  for (const [name, value] of Object.entries(settings.smtp)) {
    process.env[name] = value;
  }
  process.env.NODE_ENV = "production";
  const mail = new MailService();
  const hostEventKey = loadHostEventKey();
  const evidenceDirectory =
    process.env.SECURITY_ALERT_EVIDENCE_DIRECTORY ?? DEFAULT_EVIDENCE_DIRECTORY;
  const evidenceStore = createSecurityAlertEvidenceStore({
    filePath: join(evidenceDirectory, EVIDENCE_FILE_NAME),
    integrityKey: deriveSecurityEvidenceIntegrityKey(hostEventKey),
  });
  await evidenceStore.verify();
  await evidenceStore.pruneExpired();
  const delivery = createSecurityAlertDelivery({
    store: evidenceStore,
    releaseSha,
    sendNotification: async (
      transition,
      alertId,
      evidenceAvailable,
      egressDestination,
    ) => {
      await mail.send(
        buildSecurityAlertMailMessage(
          settings.recipient,
          releaseSha,
          {
            ruleCode: transition.ruleCode,
            state: transition.state,
            severity: transition.severity,
            timestampUtc: transition.timestampUtc,
            windowMinutes: transition.windowMinutes,
          },
          { alertId, evidenceAvailable, egressDestination },
        ),
      );
    },
    reportPersistenceFailure: reportEvidencePersistenceFailure,
    reportDeliveryFailure,
  });
  const monitor = createSecurityAlertMonitor({
    notify: delivery.deliver,
    reportInvalid: () => undefined,
    reportDeliveryFailure,
  });
  const filesystemObserver = createSecurityMonitorFilesystemObserver({
    emit: (event) => monitor.ingest(Buffer.from(JSON.stringify(event))),
    reportFailure: reportFilesystemFailure,
  });
  const port = readUdpPort(process.env.SECURITY_EVENT_MONITOR_PORT);
  const authenticatedPort = readUdpPort(
    process.env.SECURITY_HOST_EVENT_PORT,
    DEFAULT_HOST_EVENT_UDP_PORT,
  );
  const authenticatedServer = await listenForAuthenticatedSecurityEvents({
    monitor,
    host: "0.0.0.0",
    port: authenticatedPort,
    key: hostEventKey,
    reportFailure: reportAuthenticatedInputFailure,
  });
  const server = await listenForSecurityEvents({
    monitor,
    host: "0.0.0.0",
    port,
    reportFailure: reportInputFailure,
  }).catch(async (error: unknown) => {
    await authenticatedServer.close();
    throw error;
  });
  const checkTimer = setInterval(monitor.check, MONITOR_CHECK_INTERVAL_MS);
  const filesystemTimer = setInterval(
    () => void filesystemObserver.check(),
    MONITOR_CHECK_INTERVAL_MS,
  );
  const evidencePruneTimer = setInterval(() => {
    void evidenceStore.pruneExpired().catch(reportEvidencePersistenceFailure);
  }, EVIDENCE_PRUNE_INTERVAL_MS);
  checkTimer.unref();
  filesystemTimer.unref();
  evidencePruneTimer.unref();
  void filesystemObserver.check();

  process.once("SIGTERM", () => {
    clearInterval(checkTimer);
    clearInterval(filesystemTimer);
    clearInterval(evidencePruneTimer);
    void server.close();
    void authenticatedServer.close();
  });
  process.once("SIGINT", () => {
    clearInterval(checkTimer);
    clearInterval(filesystemTimer);
    clearInterval(evidencePruneTimer);
    void server.close();
    void authenticatedServer.close();
  });
  process.stdout.write("Security alert monitor started.\n");
}

function loadSettings(): SecurityAlertMonitorSettings {
  const recipientSettings = readRequiredSettingsFile(
    process.env.SECURITY_ALERT_SETTINGS_FILE ?? DEFAULT_ALERT_SETTINGS_FILE,
  );
  const smtpSettings = readRequiredSettingsFile(
    process.env.MAIL_SETTINGS_FILE ?? DEFAULT_MAIL_SETTINGS_FILE,
  );
  return parseSecurityAlertMonitorSettings(recipientSettings, smtpSettings);
}

function loadHostEventKey(): Buffer {
  const encodedKey = readRequiredSettingsFile(
    process.env.SECURITY_HOST_EVENT_HMAC_KEY_FILE ??
      DEFAULT_HOST_EVENT_HMAC_KEY_FILE,
  );
  const key = parseSecurityEventHmacKey(encodedKey);
  if (!key) {
    throw new Error("Security alert host event key is invalid.");
  }
  return key;
}

function readRequiredSettingsFile(filePath: string): string {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    throw new Error("Security alert monitor settings are unavailable.");
  }
}

function readUdpPort(
  rawPort: string | undefined,
  fallbackPort = DEFAULT_UDP_PORT,
): number {
  const port = rawPort === undefined ? fallbackPort : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("Security alert monitor port is invalid.");
  }
  return port;
}

function reportDeliveryFailure(): void {
  writeGenericFailure(ALERT_DELIVERY_FAILED_MESSAGE);
}

function reportInputFailure(): void {
  writeGenericFailure(ALERT_INPUT_FAILED_MESSAGE);
}

function reportAuthenticatedInputFailure(
  code:
    | "SECURITY_ALERT_AUTHENTICATED_INPUT_UNAVAILABLE"
    | "SECURITY_EVENT_AUTHENTICATED_INPUT_REJECTED",
): void {
  const message =
    code === "SECURITY_EVENT_AUTHENTICATED_INPUT_REJECTED"
      ? AUTHENTICATED_EVENT_REJECTED_MESSAGE
      : AUTHENTICATED_ALERT_INPUT_FAILED_MESSAGE;
  writeGenericFailure(message);
}

function reportFilesystemFailure(): void {
  writeGenericFailure(FILESYSTEM_CHECK_FAILED_MESSAGE);
}

function reportEvidencePersistenceFailure(): void {
  writeGenericFailure(EVIDENCE_PERSISTENCE_FAILED_MESSAGE);
}

function reportMonitorStartFailure(): void {
  writeGenericFailure(MONITOR_START_FAILED_MESSAGE);
}

function writeGenericFailure(message: string): void {
  try {
    process.stderr.write(message);
  } catch {
    // There is no safe secondary alert path if stderr is unavailable.
  }
}

void bootstrapSecurityAlertMonitor().catch(() => {
  reportMonitorStartFailure();
  process.exitCode = 1;
});
