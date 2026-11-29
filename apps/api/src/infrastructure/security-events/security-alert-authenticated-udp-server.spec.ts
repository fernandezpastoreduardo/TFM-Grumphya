import { createSocket } from "node:dgram";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SecurityAlertMonitor } from "./security-alert-monitor";
import { listenForAuthenticatedSecurityEvents } from "./security-alert-authenticated-udp-server";
import { createAuthenticatedSecurityEventMessage } from "./security-event-hmac-envelope";

const KEY = Buffer.from("b".repeat(32), "utf8");
const HOST = "127.0.0.1";
const GENERIC_EVENT = {
  type: "egress_unexpected_destination",
  severity: "high",
  result: "success",
  route: "/system/host",
  actorClass: "service",
  timestampUtc: new Date().toISOString(),
  requestId: randomUUID(),
};

const servers: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

describe("authenticated security alert UDP input", () => {
  it("forwards only a valid signed event to the alert monitor", async () => {
    const monitor = { ingest: vi.fn(() => true), check: vi.fn() };
    const server = await listenForAuthenticatedSecurityEvents({
      monitor: monitor as SecurityAlertMonitor,
      host: HOST,
      port: 0,
      key: KEY,
    });
    servers.push(server);

    await sendDatagram(
      server.port,
      createAuthenticatedSecurityEventMessage(GENERIC_EVENT, KEY),
    );
    await sendDatagram(
      server.port,
      createAuthenticatedSecurityEventMessage(GENERIC_EVENT, KEY),
    );

    await vi.waitFor(() => {
      expect(monitor.ingest).toHaveBeenCalledTimes(1);
      expect(monitor.ingest).toHaveBeenCalledWith(
        Buffer.from(JSON.stringify(GENERIC_EVENT), "utf8"),
      );
    });
  });

  it("rejects unsigned and invalidly signed messages without forwarding", async () => {
    const monitor = { ingest: vi.fn(() => true), check: vi.fn() };
    const reportFailure = vi.fn();
    const server = await listenForAuthenticatedSecurityEvents({
      monitor: monitor as SecurityAlertMonitor,
      host: HOST,
      port: 0,
      key: KEY,
      reportFailure,
    });
    servers.push(server);

    await sendDatagram(server.port, Buffer.from(JSON.stringify(GENERIC_EVENT)));
    await sendDatagram(
      server.port,
      createAuthenticatedSecurityEventMessage(
        GENERIC_EVENT,
        Buffer.alloc(32, 0),
      ),
    );
    await sendDatagram(
      server.port,
      createAuthenticatedSecurityEventMessage(
        { ...GENERIC_EVENT, timestampUtc: "2000-01-01T00:00:00.000Z" },
        KEY,
      ),
    );
    await sendDatagram(
      server.port,
      createAuthenticatedSecurityEventMessage(GENERIC_EVENT, KEY),
    );

    await vi.waitFor(() => expect(monitor.ingest).toHaveBeenCalledTimes(1));
    expect(reportFailure).toHaveBeenCalledTimes(1);
    expect(reportFailure).toHaveBeenCalledWith(
      "SECURITY_EVENT_AUTHENTICATED_INPUT_REJECTED",
    );
    expect(JSON.stringify(reportFailure.mock.calls)).not.toContain(
      JSON.stringify(GENERIC_EVENT),
    );
  });

  it("refuses to start with a short key", async () => {
    const monitor = { ingest: vi.fn(() => true), check: vi.fn() };

    await expect(
      listenForAuthenticatedSecurityEvents({
        monitor: monitor as SecurityAlertMonitor,
        host: HOST,
        port: 0,
        key: Buffer.alloc(16),
      }),
    ).rejects.toThrow(/could not be started/i);
  });
});

function sendDatagram(port: number, message: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createSocket("udp4");
    socket.send(message, port, HOST, (error) => {
      if (error) {
        socket.close();
        reject(error);
        return;
      }
      socket.close();
      resolve();
    });
  });
}
