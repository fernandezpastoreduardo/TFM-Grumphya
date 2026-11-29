import { createSocket, type Socket } from "node:dgram";
import type { SecurityAlertMonitor } from "./security-alert-monitor";
import { verifyAuthenticatedSecurityEventMessage } from "./security-event-hmac-envelope";

const AUTHENTICATED_SERVER_FAILURE_CODE =
  "SECURITY_ALERT_AUTHENTICATED_INPUT_UNAVAILABLE";
const AUTHENTICATED_EVENT_REJECTED_CODE =
  "SECURITY_EVENT_AUTHENTICATED_INPUT_REJECTED";
const AUTHENTICATED_SERVER_START_FAILURE =
  "Authenticated security event input could not be started.";
const MAXIMUM_EVENT_CLOCK_SKEW_MS = 5 * 60_000;
const MAXIMUM_REPLAY_CACHE_SIZE = 10_000;
const REPLAY_CACHE_TTL_MS = 5 * 60_000;
const INVALID_EVENT_REPORT_INTERVAL_MS = 60_000;

type SecurityAlertAuthenticatedUdpServerOptions = {
  monitor: SecurityAlertMonitor;
  host: string;
  port: number;
  key: Uint8Array;
  now?: () => number;
  reportFailure?: (
    code:
      | typeof AUTHENTICATED_SERVER_FAILURE_CODE
      | typeof AUTHENTICATED_EVENT_REJECTED_CODE,
  ) => void;
};

export async function listenForAuthenticatedSecurityEvents(
  options: SecurityAlertAuthenticatedUdpServerOptions,
): Promise<{ address: string; port: number; close: () => Promise<void> }> {
  if (options.key.byteLength !== 32) {
    throw new Error(AUTHENTICATED_SERVER_START_FAILURE);
  }

  const socket = createSocket("udp4");
  const receivedRequestIds = new Map<string, number>();
  const now = options.now ?? Date.now;
  let nextInvalidEventReportAt = 0;
  socket.on("message", (message) => {
    const event = verifyAuthenticatedSecurityEventMessage(message, options.key);
    if (!event || !isFreshEvent(event.timestampUtc, now())) {
      nextInvalidEventReportAt = reportInvalidEvent(
        options,
        nextInvalidEventReportAt,
        now(),
      );
      return;
    }
    if (isReplay(event.requestId, receivedRequestIds, now())) {
      nextInvalidEventReportAt = reportInvalidEvent(
        options,
        nextInvalidEventReportAt,
        now(),
      );
      return;
    }
    options.monitor.ingest(Buffer.from(JSON.stringify(event), "utf8"));
  });

  try {
    await bindSocket(socket, options.host, options.port);
    socket.on("error", () => reportServerFailure(options, socket));
    const address = socket.address();
    return {
      address: address.address,
      port: address.port,
      close: () => closeSocket(socket),
    };
  } catch {
    reportFailure(options, AUTHENTICATED_SERVER_FAILURE_CODE);
    await closeSocket(socket);
    throw new Error(AUTHENTICATED_SERVER_START_FAILURE);
  }
}

function bindSocket(socket: Socket, host: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onListening = () => {
      socket.off("error", onError);
      resolve();
    };
    const onError = (error: Error) => {
      socket.off("listening", onListening);
      reject(error);
    };
    socket.once("listening", onListening);
    socket.once("error", onError);
    socket.bind(port, host);
  });
}

function closeSocket(socket: Socket): Promise<void> {
  return new Promise((resolve) => {
    try {
      socket.close(() => resolve());
    } catch {
      resolve();
    }
  });
}

function isFreshEvent(timestampUtc: string, now: number): boolean {
  return (
    Math.abs(now - Date.parse(timestampUtc)) <= MAXIMUM_EVENT_CLOCK_SKEW_MS
  );
}

function getNextInvalidEventReportAt(
  currentNextReportAt: number,
  now: number,
): number {
  if (now < currentNextReportAt) {
    return currentNextReportAt;
  }
  return now + INVALID_EVENT_REPORT_INTERVAL_MS;
}

function reportInvalidEvent(
  options: SecurityAlertAuthenticatedUdpServerOptions,
  nextReportAt: number,
  now: number,
): number {
  if (now < nextReportAt) {
    return nextReportAt;
  }
  reportFailure(options, AUTHENTICATED_EVENT_REJECTED_CODE);
  return getNextInvalidEventReportAt(nextReportAt, now);
}

function isReplay(
  requestId: string,
  receivedRequestIds: Map<string, number>,
  now: number,
): boolean {
  for (const [seenRequestId, expiresAt] of receivedRequestIds) {
    if (expiresAt <= now) {
      receivedRequestIds.delete(seenRequestId);
    }
  }
  if (receivedRequestIds.has(requestId)) {
    return true;
  }

  receivedRequestIds.set(requestId, now + REPLAY_CACHE_TTL_MS);
  while (receivedRequestIds.size > MAXIMUM_REPLAY_CACHE_SIZE) {
    const oldestRequestId = receivedRequestIds.keys().next().value;
    if (oldestRequestId === undefined) {
      break;
    }
    receivedRequestIds.delete(oldestRequestId);
  }
  return false;
}

function reportServerFailure(
  options: SecurityAlertAuthenticatedUdpServerOptions,
  socket: Socket,
): void {
  reportFailure(options, AUTHENTICATED_SERVER_FAILURE_CODE);
  socket.close();
}

function reportFailure(
  options: SecurityAlertAuthenticatedUdpServerOptions,
  code:
    | typeof AUTHENTICATED_SERVER_FAILURE_CODE
    | typeof AUTHENTICATED_EVENT_REJECTED_CODE,
): void {
  try {
    options.reportFailure?.(code);
  } catch {
    // Transport failure reporting must not leak event payloads.
  }
}
