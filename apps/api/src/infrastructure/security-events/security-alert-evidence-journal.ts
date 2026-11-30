import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { chmod, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  SECURITY_ALERT_EVIDENCE_MAX_BYTES,
  SECURITY_ALERT_EVIDENCE_MAX_RECORD_BYTES,
  SECURITY_ALERT_EVIDENCE_MAX_RECORDS,
  INITIAL_INVESTIGATION,
  type SecurityAlertEvidenceRecord,
  type SecurityAlertRuleCode,
  type SecurityInvestigationUpdate,
} from "./security-alert-evidence-contracts";
import {
  assertExactKeys,
  assertEvidenceRuleMatches,
  isRecord,
  isOneOf,
  isUtc,
  parseAlertId,
  parseInvestigationUpdate,
  parseSecurityAlertEvidenceRecord,
  isIntegerInRange,
} from "./security-alert-evidence-validation";
import {
  assertSecureFile,
  ensureSecureDirectory,
  isNodeError,
  syncDirectory,
} from "./security-alert-evidence-storage-filesystem";

const JOURNAL_FORMAT_VERSION = 1;
const HASH_PATTERN = /^[a-f0-9]{64}$/u;
const GENESIS_HASH = "0".repeat(64);

export type JournalPayload =
  | {
      kind: "alert";
      record: SecurityAlertEvidenceRecord;
      initialInvestigation: {
        changedAtUtc: string;
        update: SecurityInvestigationUpdate;
      };
    }
  | { kind: "evidence"; record: SecurityAlertEvidenceRecord }
  | {
      kind: "investigation";
      alertId: string;
      changedAtUtc: string;
      update: SecurityInvestigationUpdate;
    }
  | {
      kind: "notification";
      alertId: string;
      occurredAtUtc: string;
      state: "submitted" | "failed";
    };

export type JournalLine = {
  version: typeof JOURNAL_FORMAT_VERSION;
  sequence: number;
  previousMac: string;
  payload: JournalPayload;
  mac: string;
};

export async function readVerifiedSecurityJournal(
  filePath: string,
  integrityKey: Uint8Array,
): Promise<JournalLine[]> {
  await ensureSecureDirectory(dirname(filePath));
  let raw: Buffer;
  try {
    await assertSecureFile(filePath);
    raw = await readFile(filePath);
  } catch (error: unknown) {
    if (isNodeError(error, "ENOENT")) return [];
    throw error;
  }
  if (raw.byteLength > SECURITY_ALERT_EVIDENCE_MAX_BYTES) {
    throw new Error(
      "Security evidence journal exceeds its configured size limit.",
    );
  }
  if (raw.byteLength === 0) return [];
  const serialized = raw.toString("utf8");
  if (!serialized.endsWith("\n")) {
    throw new Error(
      "Security evidence journal has an incomplete final record.",
    );
  }
  const lines = serialized.slice(0, -1).split("\n");
  if (lines.length > SECURITY_ALERT_EVIDENCE_MAX_RECORDS) {
    throw new Error(
      "Security evidence journal exceeds its configured record limit.",
    );
  }
  const journal: JournalLine[] = [];
  const alertIds = new Set<string>();
  const eventIds = new Set<string>();
  const ruleByAlertId = new Map<string, SecurityAlertRuleCode>();
  let previousMac = GENESIS_HASH;
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    if (
      Buffer.byteLength(rawLine, "utf8") >
      SECURITY_ALERT_EVIDENCE_MAX_RECORD_BYTES
    ) {
      throw new Error(
        "Security evidence journal contains an oversized record.",
      );
    }
    const line = parseJournalLine(JSON.parse(rawLine) as unknown);
    if (
      line.sequence !== index + 1 ||
      line.previousMac !== previousMac ||
      !verifyJournalMac(line, integrityKey)
    ) {
      throw new Error(
        "Security evidence journal integrity verification failed.",
      );
    }
    const payload = line.payload;
    if (payload.kind === "alert") {
      if (
        alertIds.has(payload.record.alertId) ||
        eventIds.has(payload.record.eventId)
      ) {
        throw new Error(
          "Security evidence journal contains duplicate identifiers.",
        );
      }
      alertIds.add(payload.record.alertId);
      eventIds.add(payload.record.eventId);
      ruleByAlertId.set(payload.record.alertId, payload.record.ruleCode);
    } else if (payload.kind === "evidence") {
      if (
        !alertIds.has(payload.record.alertId) ||
        eventIds.has(payload.record.eventId)
      ) {
        throw new Error(
          "Security evidence journal has an invalid event correlation.",
        );
      }
      const parentRule = ruleByAlertId.get(payload.record.alertId);
      if (parentRule !== payload.record.ruleCode) {
        throw new Error(
          "Security evidence journal rule correlation is invalid.",
        );
      }
      assertEvidenceRuleMatches(
        payload.record.ruleCode,
        payload.record.evidence,
      );
      eventIds.add(payload.record.eventId);
    } else if (!alertIds.has(payload.alertId)) {
      throw new Error(
        "Security evidence journal has an unlinked alert update.",
      );
    }
    previousMac = line.mac;
    journal.push(line);
  }
  return journal;
}

export async function appendSecurityEvidenceJournalLine(
  payload: JournalPayload,
  journal: JournalLine[],
  filePath: string,
  integrityKey: Uint8Array,
): Promise<void> {
  const previousMac = journal.at(-1)?.mac ?? GENESIS_HASH;
  const unsigned = {
    version: JOURNAL_FORMAT_VERSION,
    sequence: journal.length + 1,
    previousMac,
    payload,
  } as const;
  const line: JournalLine = {
    ...unsigned,
    mac: calculateJournalMac(unsigned, integrityKey),
  };
  const serialized = `${JSON.stringify(line)}\n`;
  if (
    Buffer.byteLength(serialized, "utf8") >
    SECURITY_ALERT_EVIDENCE_MAX_RECORD_BYTES
  ) {
    throw new Error(
      "Security evidence record exceeds its configured size limit.",
    );
  }
  const totalBytes = journal.reduce(
    (total, record) =>
      total + Buffer.byteLength(`${JSON.stringify(record)}\n`, "utf8"),
    0,
  );
  if (
    totalBytes + Buffer.byteLength(serialized, "utf8") >
      SECURITY_ALERT_EVIDENCE_MAX_BYTES ||
    journal.length + 1 > SECURITY_ALERT_EVIDENCE_MAX_RECORDS
  ) {
    throw new Error("Security evidence journal capacity reached.");
  }
  const file = await open(filePath, "a", 0o600);
  try {
    await file.writeFile(serialized, "utf8");
    await file.sync();
  } finally {
    await file.close();
  }
  await syncDirectory(dirname(filePath));
}

function parseJournalLine(input: unknown): JournalLine {
  if (!isRecord(input))
    throw new TypeError("Security evidence journal record is invalid.");
  assertExactKeys(input, [
    "version",
    "sequence",
    "previousMac",
    "payload",
    "mac",
  ]);
  if (
    input.version !== JOURNAL_FORMAT_VERSION ||
    !isIntegerInRange(input.sequence, 1, SECURITY_ALERT_EVIDENCE_MAX_RECORDS) ||
    typeof input.previousMac !== "string" ||
    !HASH_PATTERN.test(input.previousMac) ||
    typeof input.mac !== "string" ||
    !HASH_PATTERN.test(input.mac) ||
    !isRecord(input.payload)
  )
    throw new TypeError("Security evidence journal record is invalid.");
  let payload: JournalPayload;
  if (input.payload.kind === "alert") {
    assertExactKeys(input.payload, ["kind", "record", "initialInvestigation"]);
    if (!isRecord(input.payload.initialInvestigation))
      throw new TypeError("Initial security investigation is invalid.");
    assertExactKeys(input.payload.initialInvestigation, [
      "changedAtUtc",
      "update",
    ]);
    if (!isUtc(input.payload.initialInvestigation.changedAtUtc))
      throw new TypeError(
        "Initial security investigation timestamp is invalid.",
      );
    const initialInvestigation = parseInvestigationUpdate(
      input.payload.initialInvestigation.update,
    );
    if (!isInitialInvestigation(initialInvestigation))
      throw new TypeError("Initial security investigation state is invalid.");
    payload = {
      kind: "alert",
      record: parseSecurityAlertEvidenceRecord(input.payload.record),
      initialInvestigation: {
        changedAtUtc: input.payload.initialInvestigation.changedAtUtc,
        update: initialInvestigation,
      },
    };
  } else if (input.payload.kind === "evidence") {
    assertExactKeys(input.payload, ["kind", "record"]);
    payload = {
      kind: "evidence",
      record: parseSecurityAlertEvidenceRecord(input.payload.record),
    };
  } else if (input.payload.kind === "investigation") {
    assertExactKeys(input.payload, [
      "kind",
      "alertId",
      "changedAtUtc",
      "update",
    ]);
    if (!isUtc(input.payload.changedAtUtc))
      throw new TypeError("Security investigation timestamp is invalid.");
    payload = {
      kind: "investigation",
      alertId: parseAlertId(input.payload.alertId),
      changedAtUtc: input.payload.changedAtUtc,
      update: parseInvestigationUpdate(input.payload.update),
    };
  } else if (input.payload.kind === "notification") {
    assertExactKeys(input.payload, [
      "kind",
      "alertId",
      "occurredAtUtc",
      "state",
    ]);
    if (
      !isUtc(input.payload.occurredAtUtc) ||
      !isOneOf(input.payload.state, ["submitted", "failed"] as const)
    ) {
      throw new TypeError("Security alert notification record is invalid.");
    }
    payload = {
      kind: "notification",
      alertId: parseAlertId(input.payload.alertId),
      occurredAtUtc: input.payload.occurredAtUtc,
      state: input.payload.state,
    };
  } else {
    throw new TypeError("Security evidence journal entry type is invalid.");
  }
  return {
    version: JOURNAL_FORMAT_VERSION,
    sequence: input.sequence,
    previousMac: input.previousMac,
    payload,
    mac: input.mac,
  };
}

function calculateJournalMac(
  line: Omit<JournalLine, "mac">,
  key: Uint8Array,
): string {
  return createHmac("sha256", key).update(JSON.stringify(line)).digest("hex");
}

function verifyJournalMac(line: JournalLine, key: Uint8Array): boolean {
  const expected = Buffer.from(
    calculateJournalMac(
      {
        version: line.version,
        sequence: line.sequence,
        previousMac: line.previousMac,
        payload: line.payload,
      },
      key,
    ),
    "hex",
  );
  const actual = Buffer.from(line.mac, "hex");
  return (
    actual.byteLength === expected.byteLength &&
    timingSafeEqual(actual, expected)
  );
}

export function getAlertEvidenceRecord(
  line: JournalLine,
): SecurityAlertEvidenceRecord | undefined {
  if (line.payload.kind === "alert" || line.payload.kind === "evidence") {
    return line.payload.record;
  }
  return undefined;
}

export function isAlertJournalLine(line: JournalLine): line is JournalLine & {
  payload: Extract<JournalPayload, { kind: "alert" }>;
} {
  return line.payload.kind === "alert";
}

export function isDefined<Value>(value: Value | undefined): value is Value {
  return value !== undefined;
}

export function isInitialInvestigation(
  value: SecurityInvestigationUpdate,
): boolean {
  return (
    value.state === INITIAL_INVESTIGATION.state &&
    value.classification === INITIAL_INVESTIGATION.classification &&
    value.justification === INITIAL_INVESTIGATION.justification
  );
}

export async function rewriteJournal(
  journal: JournalLine[],
  filePath: string,
  key: Uint8Array,
): Promise<void> {
  const temporaryPath = join(
    dirname(filePath),
    `.security-evidence-${randomUUID()}.tmp`,
  );
  const lines: string[] = [];
  let previousMac = GENESIS_HASH;
  for (const [index, oldLine] of journal.entries()) {
    const unsigned = {
      version: JOURNAL_FORMAT_VERSION,
      sequence: index + 1,
      previousMac,
      payload: oldLine.payload,
    } as const;
    const nextLine: JournalLine = {
      ...unsigned,
      mac: calculateJournalMac(unsigned, key),
    };
    previousMac = nextLine.mac;
    lines.push(JSON.stringify(nextLine));
  }
  const resultingBytes = lines.reduce(
    (total, line) => total + Buffer.byteLength(`${line}\n`, "utf8"),
    0,
  );
  if (
    lines.length > SECURITY_ALERT_EVIDENCE_MAX_RECORDS ||
    resultingBytes > SECURITY_ALERT_EVIDENCE_MAX_BYTES ||
    lines.some(
      (line) =>
        Buffer.byteLength(line, "utf8") >
        SECURITY_ALERT_EVIDENCE_MAX_RECORD_BYTES,
    )
  ) {
    throw new Error(
      "Security evidence journal capacity reached during retention.",
    );
  }
  const file = await open(temporaryPath, "wx", 0o600);
  try {
    try {
      await file.writeFile(
        lines.length > 0 ? `${lines.join("\n")}\n` : "",
        "utf8",
      );
      await file.sync();
    } finally {
      await file.close();
    }
    await chmod(temporaryPath, 0o600);
    await rename(temporaryPath, filePath);
    await syncDirectory(dirname(filePath));
  } finally {
    await unlink(temporaryPath).catch((error: unknown) => {
      if (!isNodeError(error, "ENOENT")) throw error;
    });
  }
}
