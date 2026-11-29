import { describe, expect, it, vi } from "vitest";
import { createSecurityEventUdpForwarder } from "./security-event-udp-forwarder";

const MONITOR_HOST = "security-monitor";
const MONITOR_PORT = 5514;
const SAFE_EVENT_LINE = '{"type":"authentication_failed"}\n';

describe("security event UDP forwarder", () => {
  it("sends one bounded JSON datagram to the configured destination", () => {
    const send = vi.fn();
    const forward = createSecurityEventUdpForwarder(
      MONITOR_HOST,
      MONITOR_PORT,
      send,
    );

    forward(SAFE_EVENT_LINE);

    expect(send).toHaveBeenCalledOnce();
    const datagram = send.mock.calls[0]?.[0];
    expect(datagram?.toString("utf8")).toBe(SAFE_EVENT_LINE.trimEnd());
    expect(send).toHaveBeenCalledWith(
      datagram,
      MONITOR_PORT,
      MONITOR_HOST,
      expect.any(Function),
    );
  });

  it("drops oversized event data before opening the transport", () => {
    const send = vi.fn();
    const forward = createSecurityEventUdpForwarder(
      MONITOR_HOST,
      MONITOR_PORT,
      send,
    );

    forward("x".repeat(4 * 1024 + 1));

    expect(send).not.toHaveBeenCalled();
  });

  it("ignores invalid destinations and contains transport errors", () => {
    const send = vi.fn(() => {
      throw new Error("PRIVATE-TRANSPORT-CANARY");
    });
    const invalidDestination = createSecurityEventUdpForwarder(
      "invalid host\nPRIVATE-TRANSPORT-CANARY",
      MONITOR_PORT,
      send,
    );
    const failedTransport = createSecurityEventUdpForwarder(
      MONITOR_HOST,
      MONITOR_PORT,
      send,
    );

    expect(() => invalidDestination(SAFE_EVENT_LINE)).not.toThrow();
    expect(() => failedTransport(SAFE_EVENT_LINE)).not.toThrow();
    expect(send).toHaveBeenCalledOnce();
  });
});
