import {
  chmod,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSecurityAlertEvidenceStore,
  parseSecurityAlertEvidenceRecord,
  SECURITY_ALERT_EVIDENCE_MAX_BYTES,
  SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT,
  type SecurityAlertEvidenceRecord,
  type SecurityAlertEvidenceStore,
} from "./security-alert-evidence-store";

const NOW_UTC = Date.parse("2026-11-30T12:00:00.000Z");
const EVENT_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";
const SECOND_EVENT_ID = "22aa22bb-33cc-44dd-8ee1-1234567890ab";
const ALERT_ID = "SEC-11AA22BB-33CC-44DD-8EE1-1234567890AB";
const RELEASE_SHA = "7bcb4d749e59ca070d736030e0b513dfbfbcdec5";
const POLICY_SHA = "a".repeat(64);
const DESTINATION_IP = "203.0.113.48";
const INTEGRITY_KEY = Buffer.from("01234567890123456789012345678901");
const PRIVATE_CANARY = "DO-NOT-STORE-CONTENT-CANARY";

const temporaryDirectories: string[] = [];

async function setupStore(now: () => number = () => NOW_UTC): Promise<{
  store: SecurityAlertEvidenceStore;
  filePath: string;
  directory: string;
}> {
  const directory = await mkdtemp(join(tmpdir(), "security-evidence-"));
  temporaryDirectories.push(directory);
  const filePath = join(directory, "evidence.jsonl");
  const store = createSecurityAlertEvidenceStore({
    filePath,
    integrityKey: INTEGRITY_KEY,
    now,
    createAlertId: () => ALERT_ID,
  });
  return { store, filePath, directory };
}

function egressEvidence(ip: string = DESTINATION_IP) {
  return {
    type: "egress_destination" as const,
    project: "grumphya",
    service: "api",
    destinationIp: ip,
    destinationPort: 443,
    protocol: "tcp" as const,
    connectionCount: 1,
    evidenceTruncated: false,
    outboundBytes: null,
    byteMeasurement: "unavailable" as const,
    reasonCode: "destination_not_allowlisted" as const,
    policySha256: POLICY_SHA,
    windowSeconds: 10,
  };
}

function alertInput(
  overrides: Partial<SecurityAlertEvidenceRecord> = {},
): Omit<SecurityAlertEvidenceRecord, "alertId"> {
  return {
    eventId: EVENT_ID,
    ruleCode: "EGRESS_NEW_DESTINATION",
    state: "triggered",
    severity: "high",
    observedAtUtc: new Date(NOW_UTC).toISOString(),
    windowMinutes: 1,
    releaseSha: RELEASE_SHA,
    evidence: egressEvidence(),
    ...overrides,
  };
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe("security alert evidence journal", () => {
  it("persists typed evidence and recovers it after constructing a new store", async () => {
    const { store, filePath } = await setupStore();
    const appended = await store.appendAlert(alertInput());
    const recoveredStore = createSecurityAlertEvidenceStore({
      filePath,
      integrityKey: INTEGRITY_KEY,
      now: () => NOW_UTC,
    });

    expect(appended).toEqual({
      alertId: ALERT_ID,
      persisted: true,
      duplicate: false,
    });
    expect(await recoveredStore.findAlert(ALERT_ID)).toMatchObject({
      alertId: ALERT_ID,
      records: [
        {
          eventId: EVENT_ID,
          evidence: { destinationIp: DESTINATION_IP },
        },
      ],
      investigation: [
        {
          state: "pending",
          classification: "no_sufficient_evidence",
          justification: "evidence_incomplete",
        },
      ],
      notifications: [],
      integrity: "valid",
    });
    await expect(recoveredStore.appendAlert(alertInput())).resolves.toEqual({
      alertId: ALERT_ID,
      persisted: true,
      duplicate: true,
    });
  });

  it("persists request source details without breaking historical records", async () => {
    const { store, filePath } = await setupStore();
    const requestContext = {
      sourceIp: "203.0.113.8",
      method: "POST",
      userAgent: "SyntheticScanner/1.0",
    };
    await store.appendAlert({
      ...alertInput(),
      ruleCode: "AUTH_FAILURE_BURST",
      state: "opened",
      severity: "medium",
      windowMinutes: 5,
      evidence: {
        type: "authentication_failures",
        eventCount: 5,
        windowSeconds: 300,
        categories: ["authentication_failed"],
      },
      requestContext,
    });
    const recovered = createSecurityAlertEvidenceStore({
      filePath,
      integrityKey: INTEGRITY_KEY,
      now: () => NOW_UTC,
    });

    await expect(recovered.findAlert(ALERT_ID)).resolves.toMatchObject({
      records: [{ requestContext }],
    });
  });

  it("is idempotent for the same authenticated event and rejects conflicting duplicates", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());

    await expect(store.appendAlert(alertInput())).resolves.toMatchObject({
      alertId: ALERT_ID,
      duplicate: true,
    });
    await expect(
      store.appendAlert({
        ...alertInput(),
        evidence: egressEvidence("203.0.113.49"),
      }),
    ).rejects.toThrow(/already associated/u);
  });

  it("links multiple egress events to one alert without losing either destination", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());
    await store.appendEvidence(
      ALERT_ID,
      SECOND_EVENT_ID,
      "2026-11-30T12:00:10.000Z",
      egressEvidence("2001:db8::12"),
    );

    expect(await store.findAlert(ALERT_ID)).toMatchObject({
      records: [
        { eventId: EVENT_ID, evidence: { destinationIp: DESTINATION_IP } },
        {
          eventId: SECOND_EVENT_ID,
          evidence: { destinationIp: "2001:db8::12" },
        },
      ],
    });
  });

  it("caps each alert at 20 evidence records including its anchor event", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());

    for (
      let index = 1;
      index < SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT;
      index += 1
    ) {
      await store.appendEvidence(
        ALERT_ID,
        `33aa22bb-33cc-44dd-8ee1-${index.toString(16).padStart(12, "0")}`,
        new Date(NOW_UTC + index * 1_000).toISOString(),
        egressEvidence(`203.0.113.${index + 1}`),
      );
    }

    await expect(
      store.appendEvidence(
        ALERT_ID,
        "33aa22bb-33cc-44dd-8ee1-000000000020",
        new Date(NOW_UTC + 20_000).toISOString(),
        egressEvidence("203.0.113.99"),
      ),
    ).rejects.toThrow(/sample limit/u);
    const storedAlert = await store.findAlert(ALERT_ID);
    expect(storedAlert?.records).toHaveLength(
      SECURITY_ALERT_EVIDENCE_MAX_RECORDS_PER_ALERT,
    );
    expect(storedAlert?.eventIds).toContain(EVENT_ID);
    await expect(store.verify()).resolves.toMatchObject({
      valid: true,
    });
  });

  it("retains transition metadata on a later correlated event", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());
    await store.appendEvidence(
      ALERT_ID,
      SECOND_EVENT_ID,
      "2026-11-30T12:00:10.000Z",
      egressEvidence("2001:db8::12"),
      {
        state: "resolved",
        severity: "medium",
        windowMinutes: 2,
        releaseSha: RELEASE_SHA,
      },
    );

    expect((await store.findAlert(ALERT_ID))?.records[1]).toMatchObject({
      state: "resolved",
      severity: "medium",
      windowMinutes: 2,
      eventId: SECOND_EVENT_ID,
    });
  });

  it("records investigation state append-only with a closed justification", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());
    await store.updateInvestigation(ALERT_ID, {
      state: "inconclusive",
      classification: "no_sufficient_evidence",
      justification: "historical_evidence_unavailable",
    });

    expect(await store.findAlert(ALERT_ID)).toMatchObject({
      investigation: [
        {
          state: "pending",
          classification: "no_sufficient_evidence",
          justification: "evidence_incomplete",
        },
        {
          state: "inconclusive",
          classification: "no_sufficient_evidence",
          justification: "historical_evidence_unavailable",
          changedAtUtc: new Date(NOW_UTC).toISOString(),
        },
      ],
    });
  });

  it("records notification submission state without claiming inbox delivery", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());
    await store.recordNotification(
      ALERT_ID,
      "submitted",
      "2026-11-30T12:00:01.000Z",
    );
    await store.recordNotification(
      ALERT_ID,
      "failed",
      "2026-11-30T12:00:02.000Z",
    );

    expect(await store.findAlert(ALERT_ID)).toMatchObject({
      notifications: [
        { state: "submitted", occurredAtUtc: "2026-11-30T12:00:01.000Z" },
        { state: "failed", occurredAtUtc: "2026-11-30T12:00:02.000Z" },
      ],
    });
  });

  it("detects journal tampering before returning evidence", async () => {
    const { store, filePath } = await setupStore();
    await store.appendAlert(alertInput());
    const modified = (await readFile(filePath, "utf8")).replace(
      DESTINATION_IP,
      "203.0.113.99",
    );
    await writeFile(filePath, modified, { mode: 0o600 });
    await chmod(filePath, 0o600);

    await expect(store.findAlert(ALERT_ID)).rejects.toThrow(/integrity/u);
  });

  it("removes alerts and their investigation rows after the 30-day limit", async () => {
    let nowMs = NOW_UTC;
    const { store, filePath } = await setupStore(() => nowMs);
    await store.appendAlert(alertInput());
    await store.updateInvestigation(ALERT_ID, {
      state: "resolved",
      classification: "approved_service",
      justification: "known_service_verified",
    });
    nowMs += 30 * 24 * 60 * 60 * 1_000 + 1;

    await expect(store.pruneExpired()).resolves.toEqual({
      alertsRemoved: 1,
      entriesRemoved: 2,
      temporaryFilesRemoved: 0,
    });
    await expect(store.listAlerts()).resolves.toEqual([]);
    await expect(readFile(filePath, "utf8")).resolves.toBe("");
    await expect(store.verify()).resolves.toEqual({ entries: 0, valid: true });

    await store.appendAlert({
      ...alertInput({
        eventId: SECOND_EVENT_ID,
        observedAtUtc: new Date(nowMs).toISOString(),
      }),
    });
    await expect(store.verify()).resolves.toEqual({ entries: 1, valid: true });
    await expect(store.findAlert(ALERT_ID)).resolves.toMatchObject({
      eventIds: [SECOND_EVENT_ID],
    });
  });

  it("removes abandoned retention temporary files after a crash", async () => {
    const { store, directory } = await setupStore();
    const temporaryFile = join(
      directory,
      ".security-evidence-11111111-1111-4111-8111-111111111111.tmp",
    );
    const staleTime = new Date(NOW_UTC - 2 * 60 * 1000);
    await writeFile(temporaryFile, "partial evidence rewrite", { mode: 0o600 });
    await chmod(temporaryFile, 0o600);
    await utimes(temporaryFile, staleTime, staleTime);

    await expect(store.pruneExpired()).resolves.toEqual({
      alertsRemoved: 0,
      entriesRemoved: 0,
      temporaryFilesRemoved: 1,
    });
    await expect(readFile(temporaryFile, "utf8")).rejects.toThrow();
  });

  it("reclaims only an old, private lock owned by the current process", async () => {
    const { store, filePath } = await setupStore();
    const lockPath = `${filePath}.lock`;
    const oldTime = new Date(NOW_UTC - 2 * 60 * 1000);
    await writeFile(lockPath, "", { mode: 0o600 });
    await chmod(lockPath, 0o600);
    await utimes(lockPath, oldTime, oldTime);

    await expect(store.appendAlert(alertInput())).resolves.toMatchObject({
      alertId: ALERT_ID,
      persisted: true,
      duplicate: false,
    });
  });

  it("does not remove a fresh or unsafe lock", async () => {
    const { store, filePath } = await setupStore();
    const lockPath = `${filePath}.lock`;
    await writeFile(lockPath, "", { mode: 0o600 });
    await chmod(lockPath, 0o640);

    await expect(store.appendAlert(alertInput())).rejects.toThrow(
      /lock permissions/u,
    );
    await expect(readFile(lockPath, "utf8")).resolves.toBe("");
  });

  it("waits for a fresh private lock rather than reclaiming it", async () => {
    const { store, filePath } = await setupStore();
    const lockPath = `${filePath}.lock`;
    await writeFile(lockPath, "", { mode: 0o600 });
    await chmod(lockPath, 0o600);

    await expect(store.appendAlert(alertInput())).rejects.toThrow(/busy/u);
    await expect(readFile(lockPath, "utf8")).resolves.toBe("");
  });

  it("rejects malformed, mismatched, and arbitrary evidence fields", async () => {
    const input = {
      alertId: ALERT_ID,
      ...alertInput(),
    };
    expect(() =>
      parseSecurityAlertEvidenceRecord({
        ...input,
        evidence: { ...egressEvidence(), unapproved: PRIVATE_CANARY },
      }),
    ).toThrow(/unapproved fields/u);
    expect(() =>
      parseSecurityAlertEvidenceRecord({
        ...input,
        evidence: {
          ...egressEvidence(),
          destinationIp: "not-an-ip",
        },
      }),
    ).toThrow(/Egress destination evidence/u);
    expect(() =>
      parseSecurityAlertEvidenceRecord({
        ...input,
        ruleCode: "EGRESS_VOLUME_HIGH",
      }),
    ).toThrow(/does not match/u);
    expect(JSON.stringify(input)).not.toContain(PRIVATE_CANARY);
  });

  it("preserves unavailable filesystem measurements as null rather than zero", () => {
    const parsed = parseSecurityAlertEvidenceRecord({
      alertId: ALERT_ID,
      ...alertInput({
        ruleCode: "DISK_SPACE_LOW",
        evidence: {
          type: "disk_space",
          scope: "monitor_filesystem",
          condition: "low",
          freePercent: null,
          thresholdPercent: null,
          measurementStatus: "unavailable",
        },
      }),
    });
    expect(parsed.evidence).toMatchObject({
      type: "disk_space",
      freePercent: null,
      thresholdPercent: null,
      measurementStatus: "unavailable",
    });
  });

  it("accepts explicit unknown egress metadata and known zero-byte measurements", () => {
    const unknownDestination = parseSecurityAlertEvidenceRecord({
      alertId: ALERT_ID,
      ...alertInput({
        evidence: {
          ...egressEvidence(),
          destinationIp: null,
          destinationPort: null,
          protocol: "unknown",
          connectionCount: null,
          evidenceTruncated: true,
          outboundBytes: null,
          byteMeasurement: "unavailable",
          reasonCode: "evidence_unavailable",
          policySha256: null,
        },
      }),
    });
    const knownZeroBytes = parseSecurityAlertEvidenceRecord({
      alertId: ALERT_ID,
      ...alertInput({
        evidence: {
          ...egressEvidence(),
          outboundBytes: 0,
          byteMeasurement: "measured",
        },
      }),
    });
    expect(unknownDestination.evidence).toMatchObject({
      destinationIp: null,
      destinationPort: null,
      protocol: "unknown",
      outboundBytes: null,
      byteMeasurement: "unavailable",
      policySha256: null,
    });
    expect(knownZeroBytes.evidence).toMatchObject({
      outboundBytes: 0,
      byteMeasurement: "measured",
    });
  });

  it("fails closed when the journal exceeds its byte quota", async () => {
    const { store, filePath } = await setupStore();
    await writeFile(
      filePath,
      Buffer.alloc(SECURITY_ALERT_EVIDENCE_MAX_BYTES + 1),
      {
        mode: 0o600,
      },
    );
    await chmod(filePath, 0o600);

    await expect(store.verify()).rejects.toThrow(/size limit/u);
  });

  it("rejects an event identifier attached to another alert", async () => {
    const { store } = await setupStore();
    await store.appendAlert(alertInput());
    await expect(
      store.appendEvidence(
        "SEC-22AA22BB-33CC-44DD-8EE1-1234567890AB",
        EVENT_ID,
        new Date(NOW_UTC).toISOString(),
        egressEvidence(),
      ),
    ).rejects.toThrow(/different evidence/u);
  });
});
