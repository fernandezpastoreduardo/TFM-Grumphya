import { describe, expect, it, vi } from "vitest";
import { createSecurityMonitorFilesystemObserver } from "./security-monitor-filesystem";

const DISK_LOW_THRESHOLD_PERCENT = 10;
const DISK_RECOVERY_THRESHOLD_PERCENT = 15;
const EVENT_TIME = "2026-11-28T12:00:00.000Z";
const REQUEST_ID = "b7c659d4-d74e-4cc9-b57a-bc57fc25dcb7";
const BYTES_PER_BLOCK = 4_096;
const TOTAL_BLOCKS = 1_000;

describe("security monitor filesystem observer", () => {
  it("opens at low free space and resolves only after the recovery margin", async () => {
    const events: unknown[] = [];
    let freePercent = DISK_LOW_THRESHOLD_PERCENT - 1;
    const observer = createSecurityMonitorFilesystemObserver({
      emit: (event) => {
        events.push(event);
      },
      readStats: async () => filesystemStats(freePercent),
      now: () => EVENT_TIME,
      createRequestId: () => REQUEST_ID,
    });

    await observer.check();
    freePercent = DISK_LOW_THRESHOLD_PERCENT;
    await observer.check();
    freePercent = DISK_RECOVERY_THRESHOLD_PERCENT - 1;
    await observer.check();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "disk_space_low",
      severity: "high",
      result: "failure",
      route: "/system/host",
      actorClass: "service",
      timestampUtc: EVENT_TIME,
      requestId: REQUEST_ID,
    });

    freePercent = DISK_RECOVERY_THRESHOLD_PERCENT;
    await observer.check();
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({
      type: "disk_space_recovered",
      severity: "low",
      result: "success",
    });
  });

  it("reports filesystem read failures without exposing the error", async () => {
    const reportFailure = vi.fn();
    const observer = createSecurityMonitorFilesystemObserver({
      emit: vi.fn(),
      readStats: async () => {
        throw new Error("SYNTHETIC-FILESYSTEM-CANARY");
      },
      reportFailure,
      now: () => EVENT_TIME,
      createRequestId: () => REQUEST_ID,
    });

    await observer.check();

    expect(reportFailure).toHaveBeenCalledWith(
      "SECURITY_MONITOR_FILESYSTEM_CHECK_FAILED",
    );
    expect(JSON.stringify(reportFailure.mock.calls)).not.toContain(
      "SYNTHETIC-FILESYSTEM-CANARY",
    );
  });
});

function filesystemStats(freePercent: number) {
  const blocks = TOTAL_BLOCKS;
  const bavail = (blocks * freePercent) / 100;
  return {
    bsize: BYTES_PER_BLOCK,
    blocks,
    bavail,
  };
}
