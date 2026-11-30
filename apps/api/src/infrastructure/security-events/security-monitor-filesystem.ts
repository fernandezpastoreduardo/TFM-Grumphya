import { randomUUID } from "node:crypto";
import { statfs } from "node:fs/promises";
import type { SecurityEvent } from "./security-event";

const DISK_LOW_FREE_PERCENT = 10;
const DISK_RECOVERED_FREE_PERCENT = 15;
const FILESYSTEM_FAILURE_CODE =
  "SECURITY_MONITOR_FILESYSTEM_CHECK_FAILED" as const;

type FileSystemStats = {
  blocks: number;
  bavail: number;
};

type FilesystemObserverOptions = {
  emit: (event: SecurityEvent) => unknown;
  readStats?: () => Promise<FileSystemStats>;
  reportFailure?: (code: typeof FILESYSTEM_FAILURE_CODE) => void;
  now?: () => string;
  createRequestId?: () => string;
};

export function createSecurityMonitorFilesystemObserver(
  options: FilesystemObserverOptions,
): { check: () => Promise<void> } {
  const readStats = options.readStats ?? readRootFilesystemStats;
  const now = options.now ?? (() => new Date().toISOString());
  const createRequestId = options.createRequestId ?? randomUUID;
  let diskAlertOpen = false;

  async function check(): Promise<void> {
    let freePercent: number;
    try {
      freePercent = getFreePercent(await readStats());
    } catch {
      reportFailure();
      return;
    }

    if (!diskAlertOpen && freePercent <= DISK_LOW_FREE_PERCENT) {
      if (
        emitDiskEvent(
          options,
          "disk_space_low",
          now(),
          createRequestId(),
          freePercent,
          DISK_LOW_FREE_PERCENT,
        )
      ) {
        diskAlertOpen = true;
      }
      return;
    }
    if (diskAlertOpen && freePercent >= DISK_RECOVERED_FREE_PERCENT) {
      if (
        emitDiskEvent(
          options,
          "disk_space_recovered",
          now(),
          createRequestId(),
          freePercent,
          DISK_RECOVERED_FREE_PERCENT,
        )
      ) {
        diskAlertOpen = false;
      }
    }
  }

  function reportFailure(): void {
    try {
      options.reportFailure?.(FILESYSTEM_FAILURE_CODE);
    } catch {
      // Filesystem observation must not interrupt the monitor.
    }
  }

  return { check };
}

async function readRootFilesystemStats(): Promise<FileSystemStats> {
  const stats = await statfs("/");
  return { blocks: stats.blocks, bavail: stats.bavail };
}

function getFreePercent(stats: FileSystemStats): number {
  if (
    !Number.isFinite(stats.blocks) ||
    !Number.isFinite(stats.bavail) ||
    stats.blocks <= 0 ||
    stats.bavail < 0 ||
    stats.bavail > stats.blocks
  ) {
    throw new TypeError("Filesystem statistics are invalid.");
  }
  return (stats.bavail / stats.blocks) * 100;
}

function emitDiskEvent(
  options: FilesystemObserverOptions,
  type: Extract<
    SecurityEvent["type"],
    "disk_space_low" | "disk_space_recovered"
  >,
  timestampUtc: string,
  requestId: string,
  freePercent: number,
  thresholdPercent: number,
): boolean {
  const condition = type === "disk_space_low" ? "low" : "recovered";
  const event: SecurityEvent = {
    type,
    severity: type === "disk_space_low" ? "high" : "low",
    result: type === "disk_space_low" ? "failure" : "success",
    route: "/system/host",
    actorClass: "service",
    timestampUtc,
    requestId,
    diskEvidence: { condition, freePercent, thresholdPercent },
  };
  try {
    options.emit(event);
    return true;
  } catch {
    try {
      options.reportFailure?.(FILESYSTEM_FAILURE_CODE);
    } catch {
      // Error reporting must not include filesystem or event data.
    }
    return false;
  }
}
