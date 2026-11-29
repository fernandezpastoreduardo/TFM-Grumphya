import { createSocket, type Socket } from "node:dgram";

const MAX_SECURITY_EVENT_UDP_BYTES = 4 * 1024;
const UDP_PORT_MIN = 1;
const UDP_PORT_MAX = 65_535;

type DatagramWriter = (
  message: Buffer,
  port: number,
  host: string,
  callback: (error: Error | null) => void,
) => void;

export function createSecurityEventUdpForwarder(
  host: string | undefined,
  port: number,
  send: DatagramWriter,
): (serializedEvent: string) => void {
  return (serializedEvent) => {
    if (!isValidDestination(host, port)) return;

    const eventLine = serializedEvent.endsWith("\n")
      ? serializedEvent.slice(0, -1)
      : serializedEvent;
    const message = Buffer.from(eventLine, "utf8");
    if (
      message.byteLength === 0 ||
      message.byteLength > MAX_SECURITY_EVENT_UDP_BYTES
    ) {
      return;
    }

    try {
      send(message, port, host, () => undefined);
    } catch {
      // A failed best-effort forward must not affect the protected request.
    }
  };
}

function isValidDestination(
  host: string | undefined,
  port: number,
): host is string {
  return (
    typeof host === "string" &&
    host.length > 0 &&
    !/[\s\r\n]/u.test(host) &&
    Number.isInteger(port) &&
    port >= UDP_PORT_MIN &&
    port <= UDP_PORT_MAX
  );
}

let activeDestination = "";
let activePort = 0;
let activeSocket: Socket | undefined;
let activeForwarder: ((serializedEvent: string) => void) | undefined;

export function forwardSecurityEvent(serializedEvent: string): void {
  const host = process.env.SECURITY_EVENT_MONITOR_HOST?.trim();
  const port = Number(process.env.SECURITY_EVENT_MONITOR_PORT);
  if (!isValidDestination(host, port)) return;

  if (!activeSocket || activeDestination !== host || activePort !== port) {
    activeSocket?.close();
    activeSocket = createSocket("udp4");
    activeSocket.unref();
    activeDestination = host;
    activePort = port;
    activeForwarder = createSecurityEventUdpForwarder(
      host,
      port,
      (message, destinationPort, destinationHost, callback) => {
        activeSocket?.send(message, destinationPort, destinationHost, callback);
      },
    );
  }
  activeForwarder?.(serializedEvent);
}
