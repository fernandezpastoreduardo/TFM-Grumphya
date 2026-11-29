import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import {
  createDatabaseSecurityEventListener,
  type DatabaseSecurityListenerClient,
} from "./database-security-event-listener";

const DATABASE_SECURITY_CHANNEL = "grumphya_security_events";
const EXPECTED_LISTEN_COMMAND = `LISTEN ${DATABASE_SECURITY_CHANNEL}`;
const DATABASE_UNEXPECTED_SESSION_PAYLOAD = "database_unexpected_session";
const EVENT_TIMESTAMP = "2026-11-28T20:00:00.000Z";
const REQUEST_ID = "8d7ff6e0-6f18-4bb5-b00f-b66aa69ef260";

class FakeDatabaseSecurityListenerClient
  extends EventEmitter
  implements DatabaseSecurityListenerClient
{
  readonly query = vi.fn(async (command: string) => command);
  readonly connect = vi.fn(async () => undefined);
  readonly end = vi.fn(async () => undefined);

  notify(notification: unknown): void {
    this.emit("notification", notification);
  }
}

describe("database security event listener", () => {
  it("listens only for PostgreSQL and forwards normalized events", async () => {
    const client = new FakeDatabaseSecurityListenerClient();
    const emit = vi.fn();
    const reportFailure = vi.fn();
    const listener = createDatabaseSecurityEventListener({
      clientFactory: () => client,
      emit,
      reportFailure,
      now: () => new Date(EVENT_TIMESTAMP),
      createRequestId: () => REQUEST_ID,
    });

    await listener.start();
    client.notify({
      channel: DATABASE_SECURITY_CHANNEL,
      payload: DATABASE_UNEXPECTED_SESSION_PAYLOAD,
    });
    client.notify({ channel: "other", payload: "database_privilege_change" });
    client.notify({ channel: DATABASE_SECURITY_CHANNEL, payload: "secret" });

    expect(client.connect).toHaveBeenCalledOnce();
    expect(client.query).toHaveBeenCalledWith(EXPECTED_LISTEN_COMMAND);
    expect(emit).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledWith({
      type: DATABASE_UNEXPECTED_SESSION_PAYLOAD,
      severity: "high",
      result: "success",
      route: "/system/postgresql",
      actorClass: "database",
      timestampUtc: EVENT_TIMESTAMP,
      requestId: REQUEST_ID,
    });
    expect(reportFailure).not.toHaveBeenCalled();

    await listener.stop();
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("reports connection failures with a generic code and retries once", async () => {
    const client = new FakeDatabaseSecurityListenerClient();
    client.connect.mockRejectedValueOnce(
      new Error("private connection detail"),
    );
    const retryCallbacks: Array<() => void> = [];
    const reportFailure = vi.fn();
    const listener = createDatabaseSecurityEventListener({
      clientFactory: () => client,
      emit: vi.fn(),
      reportFailure,
      scheduleRetry: (callback) => {
        retryCallbacks.push(callback);
        return 1;
      },
      cancelRetry: vi.fn(),
    });

    await listener.start();

    expect(reportFailure).toHaveBeenCalledOnce();
    expect(reportFailure).toHaveBeenCalledWith(
      "DATABASE_SECURITY_EVENT_LISTENER_UNAVAILABLE",
    );
    expect(JSON.stringify(reportFailure.mock.calls)).not.toContain(
      "private connection detail",
    );
    expect(retryCallbacks).toHaveLength(1);
    await listener.stop();
  });
});
