import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import {
  INITIAL_INVESTIGATION,
  SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT,
  SECURITY_ALERT_EVIDENCE_RETENTION_MS,
  type SecurityAlertEvidence,
  type SecurityAlertEvidenceRecord,
  type SecurityAlertEvidenceStore,
  type SecurityAlertEvidenceStoreOptions,
  type SecurityAlertEvidenceView,
  type SecurityInvestigationUpdate,
} from "./security-alert-evidence-contracts";
import {
  assertEvidenceRuleMatches,
  hasSameEventEvidence,
  isOneOf,
  isUtc,
  isUuid,
  parseAlertId,
  parseEvidence,
  parseInvestigationUpdate,
  parseSecurityAlertEvidenceRecord,
} from "./security-alert-evidence-validation";
import {
  appendSecurityEvidenceJournalLine,
  getAlertEvidenceRecord,
  isDefined,
  isAlertJournalLine,
  readVerifiedSecurityJournal,
  rewriteJournal,
  type JournalLine,
  type JournalPayload,
} from "./security-alert-evidence-journal";
import {
  removeStaleRewriteFiles,
  withSecurityAlertEvidenceLock,
} from "./security-alert-evidence-storage-filesystem";

export * from "./security-alert-evidence-contracts";
export { parseSecurityAlertEvidenceRecord } from "./security-alert-evidence-validation";

export function createSecurityAlertEvidenceStore(
  options: SecurityAlertEvidenceStoreOptions,
): SecurityAlertEvidenceStore {
  if (options.integrityKey.byteLength < 32) {
    throw new TypeError("Security evidence integrity key is invalid.");
  }
  const now = options.now ?? Date.now;
  const createAlertId =
    options.createAlertId ?? (() => `SEC-${randomUUID()}`.toUpperCase());

  const readVerifiedJournal = () =>
    readVerifiedSecurityJournal(options.filePath, options.integrityKey);

  const writeJournalLine = (payload: JournalPayload, journal: JournalLine[]) =>
    appendSecurityEvidenceJournalLine(
      payload,
      journal,
      options.filePath,
      options.integrityKey,
    );

  const withLock = <Result>(operation: () => Promise<Result>) =>
    withSecurityAlertEvidenceLock(options.filePath, now, operation);

  async function appendAlert(
    input: Omit<SecurityAlertEvidenceRecord, "alertId"> & {
      alertId?: string;
    },
  ): Promise<{ alertId: string; persisted: true; duplicate: boolean }> {
    const record = parseSecurityAlertEvidenceRecord({
      ...input,
      alertId: input.alertId ?? createAlertId(),
    });
    return withLock(async () => {
      const journal = await readVerifiedJournal();
      const existing = journal
        .map(getAlertEvidenceRecord)
        .filter(isDefined)
        .find((item) => item.eventId === record.eventId);
      if (existing) {
        if (!hasSameEventEvidence(existing, record)) {
          throw new Error(
            "Security event identifier is already associated with different evidence.",
          );
        }
        return { alertId: existing.alertId, persisted: true, duplicate: true };
      }
      if (
        journal.some(
          (line) =>
            line.payload.kind === "alert" &&
            line.payload.record.alertId === record.alertId,
        )
      ) {
        throw new Error("Security alert identifier is already in use.");
      }
      await writeJournalLine(
        {
          kind: "alert",
          record,
          initialInvestigation: {
            changedAtUtc: new Date(now()).toISOString(),
            update: INITIAL_INVESTIGATION,
          },
        },
        journal,
      );
      return { alertId: record.alertId, persisted: true, duplicate: false };
    });
  }

  async function appendEvidence(
    alertId: string,
    eventId: string,
    observedAtUtc: string,
    inputEvidence: SecurityAlertEvidence,
    metadata: Partial<
      Pick<
        SecurityAlertEvidenceRecord,
        "state" | "severity" | "windowMinutes" | "releaseSha"
      >
    > = {},
    requestContext?: SecurityAlertEvidenceRecord["requestContext"],
  ): Promise<{ persisted: true; duplicate: boolean }> {
    const normalizedAlertId = parseAlertId(alertId);
    if (!isUuid(eventId) || !isUtc(observedAtUtc)) {
      throw new TypeError("Security evidence correlation fields are invalid.");
    }
    const evidence = parseEvidence(inputEvidence);
    return withLock(async () => {
      const journal = await readVerifiedJournal();
      const priorEvent = journal
        .map(getAlertEvidenceRecord)
        .filter(isDefined)
        .find((item) => item.eventId === eventId);
      if (priorEvent) {
        const sameEvidence =
          priorEvent.alertId === normalizedAlertId &&
          JSON.stringify(priorEvent.evidence) === JSON.stringify(evidence) &&
          JSON.stringify(priorEvent.requestContext) ===
            JSON.stringify(requestContext) &&
          priorEvent.observedAtUtc === observedAtUtc &&
          Object.entries(metadata).every(
            ([key, value]) =>
              priorEvent[key as keyof SecurityAlertEvidenceRecord] === value,
          );
        if (!sameEvidence) {
          throw new Error(
            "Security event identifier is already associated with different evidence.",
          );
        }
        return { persisted: true, duplicate: true };
      }
      const alertRecords = journal
        .map(getAlertEvidenceRecord)
        .filter(isDefined)
        .filter((record) => record.alertId === normalizedAlertId);
      const anchor = alertRecords[0];
      if (!anchor) throw new Error("Security alert was not found.");
      if (
        alertRecords.length >= SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT
      ) {
        throw new Error("Security alert evidence sample limit reached.");
      }
      assertEvidenceRuleMatches(anchor.ruleCode, evidence);
      await writeJournalLine(
        {
          kind: "evidence",
          record: parseSecurityAlertEvidenceRecord({
            ...anchor,
            ...metadata,
            eventId,
            observedAtUtc,
            evidence,
            ...(requestContext ? { requestContext } : {}),
          }),
        },
        journal,
      );
      return { persisted: true, duplicate: false };
    });
  }

  async function updateInvestigation(
    alertId: string,
    input: SecurityInvestigationUpdate,
  ): Promise<void> {
    const normalizedAlertId = parseAlertId(alertId);
    const update = parseInvestigationUpdate(input);
    await withLock(async () => {
      const journal = await readVerifiedJournal();
      if (
        !journal.some(
          (line) => getAlertEvidenceRecord(line)?.alertId === normalizedAlertId,
        )
      ) {
        throw new Error("Security alert was not found.");
      }
      await writeJournalLine(
        {
          kind: "investigation",
          alertId: normalizedAlertId,
          changedAtUtc: new Date(now()).toISOString(),
          update,
        },
        journal,
      );
    });
  }

  async function recordNotification(
    alertId: string,
    state: "submitted" | "failed",
    occurredAtUtc = new Date(now()).toISOString(),
  ): Promise<void> {
    const normalizedAlertId = parseAlertId(alertId);
    if (
      !isOneOf(state, ["submitted", "failed"] as const) ||
      !isUtc(occurredAtUtc)
    ) {
      throw new TypeError("Security alert notification state is invalid.");
    }
    await withLock(async () => {
      const journal = await readVerifiedJournal();
      if (
        !journal.some(
          (line) => getAlertEvidenceRecord(line)?.alertId === normalizedAlertId,
        )
      ) {
        throw new Error("Security alert was not found.");
      }
      await writeJournalLine(
        {
          kind: "notification",
          alertId: normalizedAlertId,
          occurredAtUtc,
          state,
        },
        journal,
      );
    });
  }

  async function listAlerts(): Promise<SecurityAlertEvidenceView[]> {
    const journal = await readVerifiedJournal();
    const views = new Map<string, SecurityAlertEvidenceView>();
    for (const line of journal) {
      if (line.payload.kind === "alert") {
        const prior = views.get(line.payload.record.alertId);
        if (prior) {
          prior.records.push(line.payload.record);
          prior.eventIds.push(line.payload.record.eventId);
          prior.investigation.push({
            ...line.payload.initialInvestigation.update,
            changedAtUtc: line.payload.initialInvestigation.changedAtUtc,
          });
        } else {
          views.set(line.payload.record.alertId, {
            alertId: line.payload.record.alertId,
            eventIds: [line.payload.record.eventId],
            records: [line.payload.record],
            investigation: [
              {
                ...line.payload.initialInvestigation.update,
                changedAtUtc: line.payload.initialInvestigation.changedAtUtc,
              },
            ],
            notifications: [],
            integrity: "valid",
          });
        }
      } else if (line.payload.kind === "evidence") {
        const view = views.get(line.payload.record.alertId);
        if (view) {
          view.records.push(line.payload.record);
          view.eventIds.push(line.payload.record.eventId);
        }
      } else if (line.payload.kind === "investigation") {
        const view = views.get(line.payload.alertId);
        if (view) {
          view.investigation.push({
            ...line.payload.update,
            changedAtUtc: line.payload.changedAtUtc,
          });
        }
      } else {
        const view = views.get(line.payload.alertId);
        if (view) {
          view.notifications.push({
            state: line.payload.state,
            occurredAtUtc: line.payload.occurredAtUtc,
          });
        }
      }
    }
    return [...views.values()].sort((left, right) =>
      left.records[0].observedAtUtc.localeCompare(
        right.records[0].observedAtUtc,
      ),
    );
  }

  async function findAlert(
    alertId: string,
  ): Promise<SecurityAlertEvidenceView | null> {
    const normalizedAlertId = parseAlertId(alertId);
    return (
      (await listAlerts()).find((view) => view.alertId === normalizedAlertId) ??
      null
    );
  }

  async function verify(): Promise<{ entries: number; valid: true }> {
    const journal = await readVerifiedJournal();
    return { entries: journal.length, valid: true };
  }

  async function pruneExpired(): Promise<{
    alertsRemoved: number;
    entriesRemoved: number;
    temporaryFilesRemoved: number;
  }> {
    return withLock(async () => {
      const journal = await readVerifiedJournal();
      const temporaryFilesRemoved = await removeStaleRewriteFiles(
        dirname(options.filePath),
        now(),
      );
      const cutoff = now() - SECURITY_ALERT_EVIDENCE_RETENTION_MS;
      const keepAlertIds = new Set(
        journal
          .filter(isAlertJournalLine)
          .filter(
            (line) => Date.parse(line.payload.record.observedAtUtc) >= cutoff,
          )
          .map((line) => line.payload.record.alertId),
      );
      const kept = journal.filter((line) =>
        keepAlertIds.has(
          line.payload.kind === "investigation" ||
            line.payload.kind === "notification"
            ? line.payload.alertId
            : line.payload.record.alertId,
        ),
      );
      const alertsRemoved =
        new Set(
          journal
            .filter(isAlertJournalLine)
            .map((line) => line.payload.record.alertId),
        ).size - keepAlertIds.size;
      const entriesRemoved = journal.length - kept.length;
      if (entriesRemoved > 0)
        await rewriteJournal(kept, options.filePath, options.integrityKey);
      return { alertsRemoved, entriesRemoved, temporaryFilesRemoved };
    });
  }

  return {
    appendAlert,
    appendEvidence,
    updateInvestigation,
    recordNotification,
    findAlert,
    listAlerts,
    verify,
    pruneExpired,
  };
}
