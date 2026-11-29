import { createSocket, type Socket } from "node:dgram";
import type { SecurityAlertMonitor } from "./security-alert-monitor";

const UDP_SERVER_FAILURE_CODE = "SECURITY_ALERT_INPUT_UNAVAILABLE";

type SecurityAlertUdpServerOptions = {
  monitor: SecurityAlertMonitor;
  host: string;
  port: number;
  reportFailure?: (code: typeof UDP_SERVER_FAILURE_CODE) => void;
};

export async function listenForSecurityEvents(
  options: SecurityAlertUdpServerOptions,
): Promise<{ address: string; port: number; close: () => Promise<void> }> {
  const socket = createSocket("udp4");
  socket.on("message", (message: Buffer) => {
    options.monitor.ingest(message);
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
    reportFailure(options);
    closeSocket(socket);
    throw new Error("Security alert input could not be started.");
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

function reportServerFailure(
  options: SecurityAlertUdpServerOptions,
  socket: Socket,
): void {
  reportFailure(options);
  socket.close();
}

function reportFailure(options: SecurityAlertUdpServerOptions): void {
  try {
    options.reportFailure?.(UDP_SERVER_FAILURE_CODE);
  } catch {
    // Transport failure reporting must not leak event payloads.
  }
}
