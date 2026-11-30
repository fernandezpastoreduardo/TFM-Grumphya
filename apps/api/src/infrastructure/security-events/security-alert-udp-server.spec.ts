import { createSocket, type Socket } from "node:dgram";
import { describe, expect, it } from "vitest";
import type { SecurityEvent } from "./security-event";
import type { SecurityAlertTransition } from "./security-alert-rules";
import { createSecurityAlertMonitor } from "./security-alert-monitor";
import { listenForSecurityEvents } from "./security-alert-udp-server";

const START_TIME = Date.parse("2026-11-28T12:00:00.000Z");
const REQUEST_ID = "11aa22bb-33cc-44dd-8ee1-1234567890ab";

function serializedFailure(offsetMs: number): Buffer {
  const event: SecurityEvent = {
    type: "authentication_failed",
    severity: "medium",
    result: "failure",
    route: "/api/auth/login",
    actorClass: "anonymous",
    timestampUtc: new Date(START_TIME + offsetMs).toISOString(),
    requestId: REQUEST_ID,
  };
  return Buffer.from(JSON.stringify(event));
}

function sendDatagram(
  client: Socket,
  payload: Uint8Array,
  port: number,
  host: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    client.send(payload, port, host, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

describe("security alert UDP input", () => {
  it("receives only normalized events and emits one threshold transition", async () => {
    const transitions: SecurityAlertTransition[] = [];
    let resolveAlert: (() => void) | undefined;
    const alertReceived = new Promise<void>((resolve) => {
      resolveAlert = resolve;
    });
    const monitor = createSecurityAlertMonitor({
      notify: (transition) => {
        transitions.push(transition);
        resolveAlert?.();
      },
      now: () => START_TIME,
    });
    const server = await listenForSecurityEvents({
      monitor,
      host: "127.0.0.1",
      port: 0,
    });
    const client = createSocket("udp4");

    try {
      for (let failure = 0; failure < 5; failure += 1) {
        await sendDatagram(
          client,
          serializedFailure(failure * 1_000),
          server.port,
          server.address,
        );
      }
      await alertReceived;

      expect(transitions).toHaveLength(1);
      expect(transitions[0]).toMatchObject({
        ruleCode: "AUTH_FAILURE_BURST",
        state: "opened",
      });
      expect(JSON.stringify(transitions)).toContain(REQUEST_ID);
      expect(transitions[0].correlatedEvents).toHaveLength(5);
    } finally {
      client.close();
      await server.close();
    }
  });
});
