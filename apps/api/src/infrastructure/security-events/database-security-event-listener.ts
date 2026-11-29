import { clearTimeout, setTimeout } from "node:timers";
import { parseDatabaseSecurityNotification } from "./database-security-event-notification";
import type { SecurityEvent } from "./security-event";

const LISTEN_COMMAND = "LISTEN grumphya_security_events";
const RECONNECT_DELAY_MS = 5_000;
const DATABASE_LISTENER_UNAVAILABLE_CODE =
  "DATABASE_SECURITY_EVENT_LISTENER_UNAVAILABLE";

export type DatabaseSecurityListenerClient = {
  connect: () => Promise<unknown>;
  query: (command: string) => Promise<unknown>;
  end: () => Promise<void>;
  on(
    eventName: "notification",
    listener: (notification: unknown) => void,
  ): unknown;
  on(eventName: "error", listener: () => void): unknown;
};

type DatabaseSecurityEventListenerOptions = {
  clientFactory: () => DatabaseSecurityListenerClient;
  emit: (event: SecurityEvent) => unknown;
  reportFailure: (code: typeof DATABASE_LISTENER_UNAVAILABLE_CODE) => unknown;
  now?: () => Date;
  createRequestId?: () => string;
  scheduleRetry?: (callback: () => void) => unknown;
  cancelRetry?: (handle: unknown) => void;
};

type DatabaseSecurityNotification = {
  channel?: unknown;
  payload?: unknown;
};

export function createDatabaseSecurityEventListener(
  options: DatabaseSecurityEventListenerOptions,
): { start: () => Promise<void>; stop: () => Promise<void> } {
  const scheduleRetry =
    options.scheduleRetry ??
    ((callback: () => void) => {
      const timer = setTimeout(callback, RECONNECT_DELAY_MS);
      timer.unref();
      return timer;
    });
  const cancelRetry =
    options.cancelRetry ??
    ((handle: unknown) => clearTimeout(handle as NodeJS.Timeout));
  let activeClient: DatabaseSecurityListenerClient | undefined;
  let retryHandle: unknown;
  let started = false;
  let stopped = false;
  let failureReported = false;

  function reportUnavailable(): void {
    if (failureReported) return;
    failureReported = true;
    try {
      options.reportFailure(DATABASE_LISTENER_UNAVAILABLE_CODE);
    } catch {
      // A missing secondary security event path must not affect the API.
    }
  }

  function scheduleReconnect(): void {
    if (stopped || retryHandle !== undefined) return;
    retryHandle = scheduleRetry(() => {
      retryHandle = undefined;
      void connectClient();
    });
  }

  function closeFailedClient(client: DatabaseSecurityListenerClient): void {
    void client.end().catch(() => undefined);
  }

  function handleClientFailure(client: DatabaseSecurityListenerClient): void {
    if (stopped || activeClient !== client) return;
    activeClient = undefined;
    reportUnavailable();
    closeFailedClient(client);
    scheduleReconnect();
  }

  function emitNotification(notification: unknown): void {
    if (!isDatabaseSecurityNotification(notification)) return;
    const event = parseDatabaseSecurityNotification(
      notification.channel,
      notification.payload,
      options,
    );
    if (!event) return;
    try {
      options.emit(event);
    } catch {
      reportUnavailable();
    }
  }

  async function connectClient(): Promise<void> {
    if (stopped) return;
    let client: DatabaseSecurityListenerClient;
    try {
      client = options.clientFactory();
    } catch {
      reportUnavailable();
      scheduleReconnect();
      return;
    }
    activeClient = client;
    client.on("notification", emitNotification);
    client.on("error", () => handleClientFailure(client));

    try {
      await client.connect();
      if (stopped || activeClient !== client) {
        closeFailedClient(client);
        return;
      }
      await client.query(LISTEN_COMMAND);
      if (activeClient === client) failureReported = false;
    } catch {
      handleClientFailure(client);
    }
  }

  return {
    async start(): Promise<void> {
      if (started || stopped) return;
      started = true;
      await connectClient();
    },
    async stop(): Promise<void> {
      stopped = true;
      if (retryHandle !== undefined) {
        cancelRetry(retryHandle);
        retryHandle = undefined;
      }
      const client = activeClient;
      activeClient = undefined;
      if (!client) return;
      try {
        await client.end();
      } catch {
        reportUnavailable();
      }
    },
  };
}

function isDatabaseSecurityNotification(
  input: unknown,
): input is DatabaseSecurityNotification {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return false;
  }
  return "channel" in input && "payload" in input;
}
