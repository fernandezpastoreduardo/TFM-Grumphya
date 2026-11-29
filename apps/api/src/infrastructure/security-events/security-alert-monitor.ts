import { parseSecurityEvent } from "./security-event";
import {
  createSecurityAlertRules,
  type SecurityAlertTransition,
} from "./security-alert-rules";

const DEFAULT_MAXIMUM_EVENT_BYTES = 4 * 1024;
const MAXIMUM_EVENT_CLOCK_SKEW_MS = 5 * 60_000;
const INVALID_EVENT_FAILURE_CODE = "SECURITY_EVENT_INVALID";

type SecurityAlertMonitorOptions = {
  notify: (transition: SecurityAlertTransition) => void | Promise<void>;
  reportInvalid?: (code: typeof INVALID_EVENT_FAILURE_CODE) => void;
  reportDeliveryFailure?: (code: "SECURITY_ALERT_DELIVERY_FAILED") => void;
  heartbeatTimeoutMs?: number;
  maximumEventBytes?: number;
  now?: () => number;
};

export type SecurityAlertMonitor = {
  ingest: (input: Uint8Array) => boolean;
  check: () => void;
};

export function createSecurityAlertMonitor(
  options: SecurityAlertMonitorOptions,
): SecurityAlertMonitor {
  const maximumEventBytes =
    options.maximumEventBytes ?? DEFAULT_MAXIMUM_EVENT_BYTES;
  const now = options.now ?? Date.now;
  const rules = createSecurityAlertRules({
    notify: options.notify,
    reportFailure: options.reportDeliveryFailure,
    heartbeatTimeoutMs: options.heartbeatTimeoutMs,
  });

  function reportInvalidEvent(): void {
    try {
      options.reportInvalid?.(INVALID_EVENT_FAILURE_CODE);
    } catch {
      // Malformed event reporting must not stop input processing.
    }
  }

  function ingest(input: Uint8Array): boolean {
    if (input.byteLength === 0 || input.byteLength > maximumEventBytes) {
      reportInvalidEvent();
      return false;
    }

    try {
      const serialized = new TextDecoder("utf-8", { fatal: true }).decode(
        input,
      );
      const event = parseSecurityEvent(JSON.parse(serialized) as unknown);
      if (!isWithinClockSkew(event.timestampUtc, now())) {
        reportInvalidEvent();
        return false;
      }
      rules.observe(event);
      return true;
    } catch {
      reportInvalidEvent();
      return false;
    }
  }

  function check(): void {
    rules.check(now());
  }

  return { ingest, check };
}

function isWithinClockSkew(timestampUtc: string, nowMs: number): boolean {
  const eventTimeMs = Date.parse(timestampUtc);
  return Math.abs(nowMs - eventTimeMs) <= MAXIMUM_EVENT_CLOCK_SKEW_MS;
}
