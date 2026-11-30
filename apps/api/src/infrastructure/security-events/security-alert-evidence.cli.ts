import { lstat, readFile } from "node:fs/promises";
import { parseSecurityEventHmacKey } from "./security-event-hmac-envelope";
import {
  createSecurityAlertEvidenceStore,
  type SecurityInvestigationClassification,
  type SecurityInvestigationJustification,
  type SecurityInvestigationState,
} from "./security-alert-evidence-store";
import { deriveSecurityEvidenceIntegrityKey } from "./security-evidence-integrity-key";

const DEFAULT_EVIDENCE_FILE =
  "/var/lib/grumphya-security-alerts/security-alert-evidence.jsonl";
const DEFAULT_HMAC_KEY_FILE =
  "/run/grumphya-security-secrets/host_security_event_key";
const READ_USAGE =
  "Usage: security-alert-evidence <list|show SEC-ID|verify|prune|update SEC-ID STATE --classification CODE --justification CODE>";
const UPDATE_STATES = [
  "pending",
  "investigating",
  "legitimate_activity",
  "confirmed_incident",
  "inconclusive",
  "resolved",
] as const satisfies readonly SecurityInvestigationState[];
const CLASSIFICATIONS = [
  "dns_rotation",
  "approved_service",
  "monitoring_traffic",
  "configuration_error",
  "confirmed_attack",
  "no_sufficient_evidence",
  "other",
] as const satisfies readonly SecurityInvestigationClassification[];
const JUSTIFICATIONS = [
  "policy_allowlist_verified",
  "change_record_verified",
  "known_service_verified",
  "incident_response_opened",
  "historical_evidence_unavailable",
  "evidence_incomplete",
  "other",
] as const satisfies readonly SecurityInvestigationJustification[];

type CliIO = {
  write: (text: string) => void;
  writeError: (text: string) => void;
};

export async function runSecurityAlertEvidenceCli(
  args: readonly string[],
  io: CliIO = {
    write: (text) => process.stdout.write(text),
    writeError: (text) => process.stderr.write(text),
  },
): Promise<number> {
  try {
    const store = await createStoreFromEnvironment();
    const [command, ...parameters] = args;
    if (command === "list" && parameters.length === 0) {
      io.write(`${JSON.stringify(await store.listAlerts(), null, 2)}\n`);
      return 0;
    }
    if (command === "show" && parameters.length === 1) {
      const alert = await store.findAlert(parameters[0]);
      if (!alert) {
        io.writeError("No se encontró esa alerta.\n");
        return 2;
      }
      io.write(`${JSON.stringify(alert, null, 2)}\n`);
      return 0;
    }
    if (command === "verify" && parameters.length === 0) {
      io.write(`${JSON.stringify(await store.verify())}\n`);
      return 0;
    }
    if (command === "prune" && parameters.length === 0) {
      io.write(`${JSON.stringify(await store.pruneExpired())}\n`);
      return 0;
    }
    if (command === "update") {
      const update = parseUpdateArguments(parameters);
      if (!update) {
        io.writeError(`${READ_USAGE}\n`);
        return 64;
      }
      await store.updateInvestigation(update.alertId, update.value);
      io.write("Se ha registrado el cambio de investigación.\n");
      return 0;
    }
    io.writeError(`${READ_USAGE}\n`);
    return 64;
  } catch {
    io.writeError(
      "No se pudo consultar el registro de evidencias de seguridad.\n",
    );
    return 1;
  }
}

async function createStoreFromEnvironment() {
  const keyPath =
    process.env.SECURITY_EVIDENCE_HMAC_KEY_FILE ?? DEFAULT_HMAC_KEY_FILE;
  const keyMetadata = await lstat(keyPath);
  if (
    !keyMetadata.isFile() ||
    keyMetadata.isSymbolicLink() ||
    (keyMetadata.mode & 0o077) !== 0 ||
    (typeof process.getuid === "function" &&
      keyMetadata.uid !== process.getuid())
  ) {
    throw new Error("Security evidence key permissions are unsafe.");
  }
  const keyContents = await readFile(keyPath, "utf8");
  const hostEventKey = parseSecurityEventHmacKey(keyContents);
  if (!hostEventKey) throw new Error("Security evidence key is invalid.");
  return createSecurityAlertEvidenceStore({
    filePath: process.env.SECURITY_EVIDENCE_FILE ?? DEFAULT_EVIDENCE_FILE,
    integrityKey: deriveSecurityEvidenceIntegrityKey(hostEventKey),
  });
}

function parseUpdateArguments(args: readonly string[]): {
  alertId: string;
  value: {
    state: SecurityInvestigationState;
    classification: SecurityInvestigationClassification;
    justification: SecurityInvestigationJustification;
  };
} | null {
  if (
    args.length !== 6 ||
    args[2] !== "--classification" ||
    args[4] !== "--justification"
  )
    return null;
  const state = parseOneOf(args[1], UPDATE_STATES);
  const classification = parseOneOf(args[3], CLASSIFICATIONS);
  const justification = parseOneOf(args[5], JUSTIFICATIONS);
  if (!state || !classification || !justification) return null;
  return {
    alertId: args[0],
    value: { state, classification, justification },
  };
}

function parseOneOf<Value extends string>(
  value: string,
  allowed: readonly Value[],
): Value | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

if (process.argv[1]?.endsWith("security-alert-evidence.cli.js")) {
  void runSecurityAlertEvidenceCli(process.argv.slice(2)).then((exitCode) => {
    process.exitCode = exitCode;
  });
}
