import { isIP } from "node:net";

const MAX_CONNTRACK_LINES = 100_000;
const MAX_CONNTRACK_LINE_LENGTH = 4_096;
const MAX_CONNTRACK_SNAPSHOT_BYTES = 16 * 1024 * 1024;
const MAX_CONTAINER_COUNT = 2_048;
const MAX_CONTAINER_ADDRESSES = 128;
const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
const COMPOSE_SERVICE_LABEL = "com.docker.compose.service";
const SCOPE_TOKEN_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export type EgressFlowCounter = {
  projectKey: string;
  serviceKey: string;
  destinationAddress: string;
  destinationPort: number;
  outboundBytes: number;
};

export type EgressConntrackSnapshot = {
  flows: EgressFlowCounter[];
  byteAccountingAvailable: boolean;
  nextByteCounters: Map<string, number>;
};

type ContainerAddress = {
  projectKey: string;
  serviceKey: string;
};

type ConntrackTuple = {
  protocol: string;
  sourceAddress: string;
  destinationAddress: string;
  sourcePort: number;
  destinationPort: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isScopeToken(value: unknown): value is string {
  return typeof value === "string" && SCOPE_TOKEN_PATTERN.test(value);
}

function isAddress(value: unknown): value is string {
  return typeof value === "string" && isIP(value) !== 0;
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined || !/^\d{1,5}$/u.test(value)) {
    return undefined;
  }

  const port = Number(value);
  return port >= 1 && port <= 65_535 ? port : undefined;
}

function readDockerAddresses(inventory: unknown): Set<string> {
  if (!Array.isArray(inventory) || inventory.length > MAX_CONTAINER_COUNT) {
    return new Set();
  }

  const addresses = new Set<string>();
  for (const entry of inventory) {
    const parsedEntry = parseDockerContainer(entry);
    for (const address of parsedEntry?.addresses ?? []) {
      addresses.add(address);
    }
  }
  return addresses;
}

function parseDockerContainer(
  value: unknown,
): { addresses: string[]; identity?: ContainerAddress } | undefined {
  if (!isRecord(value) || !isRecord(value.Config)) {
    return undefined;
  }

  const labels = value.Config.Labels;
  if (!isRecord(labels)) {
    return undefined;
  }

  const projectKey = labels[COMPOSE_PROJECT_LABEL];
  const serviceKey = labels[COMPOSE_SERVICE_LABEL];
  if (!isScopeToken(projectKey) || !isScopeToken(serviceKey)) {
    return undefined;
  }

  const networkSettings = value.NetworkSettings;
  const networks = isRecord(networkSettings) ? networkSettings.Networks : null;
  if (!isRecord(networks)) {
    return { addresses: [], identity: { projectKey, serviceKey } };
  }

  const addresses = new Set<string>();
  for (const network of Object.values(networks)) {
    if (!isRecord(network)) {
      continue;
    }
    if (isAddress(network.IPAddress)) {
      addresses.add(network.IPAddress);
    }
    if (isAddress(network.GlobalIPv6Address)) {
      addresses.add(network.GlobalIPv6Address);
    }
    if (addresses.size >= MAX_CONTAINER_ADDRESSES) {
      break;
    }
  }

  return { addresses: [...addresses], identity: { projectKey, serviceKey } };
}

function readContainerAddressMap(
  inventory: unknown,
): Map<string, ContainerAddress> {
  const addressMap = new Map<string, ContainerAddress>();
  const ambiguousAddresses = new Set<string>();
  if (!Array.isArray(inventory) || inventory.length > MAX_CONTAINER_COUNT) {
    return addressMap;
  }

  for (const entry of inventory) {
    const container = parseDockerContainer(entry);
    if (!container?.identity) {
      continue;
    }
    for (const address of container.addresses) {
      if (addressMap.has(address)) {
        addressMap.delete(address);
        ambiguousAddresses.add(address);
        continue;
      }
      if (ambiguousAddresses.has(address)) {
        continue;
      }
      addressMap.set(address, container.identity);
    }
  }

  return addressMap;
}

function parseConntrackTuple(line: string): ConntrackTuple | undefined {
  const tokens = line.trim().split(/\s+/u);
  if (tokens.length < 4) {
    return undefined;
  }

  const protocol = tokens[2];
  if (protocol !== "tcp" && protocol !== "udp") {
    return undefined;
  }

  const tupleTokens = new Map<string, string[]>([
    ["src", []],
    ["dst", []],
    ["sport", []],
    ["dport", []],
  ]);
  for (const token of tokens) {
    const separatorIndex = token.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }
    const name = token.slice(0, separatorIndex);
    const value = token.slice(separatorIndex + 1);
    tupleTokens.get(name)?.push(value);
  }

  const sourceAddress = tupleTokens.get("src")?.[0];
  const destinationAddress = tupleTokens.get("dst")?.[0];
  const sourcePort = parsePort(tupleTokens.get("sport")?.[0]);
  const destinationPort = parsePort(tupleTokens.get("dport")?.[0]);
  if (
    !isAddress(sourceAddress) ||
    !isAddress(destinationAddress) ||
    sourcePort === undefined ||
    destinationPort === undefined
  ) {
    return undefined;
  }

  return {
    protocol,
    sourceAddress,
    destinationAddress,
    sourcePort,
    destinationPort,
  };
}

function getOutboundBytes(line: string): number | undefined {
  const tokens = line.trim().split(/\s+/u);
  const firstTupleStart = tokens.findIndex((token) => token.startsWith("src="));
  if (firstTupleStart === -1) {
    return undefined;
  }
  const replyTupleStart = tokens.findIndex(
    (token, index) => index > firstTupleStart && token.startsWith("src="),
  );
  const originalTupleTokens = tokens.slice(
    firstTupleStart,
    replyTupleStart === -1 ? undefined : replyTupleStart,
  );
  const bytesToken = originalTupleTokens.find((token) =>
    /^bytes=\d+$/u.test(token),
  );
  if (!bytesToken) return undefined;

  const bytes = Number(bytesToken.slice("bytes=".length));
  return Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : undefined;
}

function getBytesSincePreviousSample(
  currentBytes: number,
  previousBytes: number | undefined,
): number {
  if (previousBytes === undefined) {
    return 0;
  }
  if (currentBytes < previousBytes) {
    return currentBytes;
  }
  return currentBytes - previousBytes;
}

function makeFlowKey(tuple: ConntrackTuple): string {
  return [
    tuple.protocol,
    tuple.sourceAddress,
    tuple.sourcePort,
    tuple.destinationAddress,
    tuple.destinationPort,
  ].join("|");
}

/**
 * Converts Linux conntrack rows and Docker inspect output into per-service
 * outbound-flow deltas. IPs and flow keys remain in the caller's memory only;
 * callers should send only `classifyEgressWindow`'s categorical result onward.
 */
export function parseEgressConntrackSnapshot(
  conntrackText: unknown,
  dockerInventory: unknown,
  previousByteCounters: ReadonlyMap<string, number> = new Map(),
): EgressConntrackSnapshot {
  if (
    typeof conntrackText !== "string" ||
    Buffer.byteLength(conntrackText, "utf8") > MAX_CONNTRACK_SNAPSHOT_BYTES
  ) {
    return {
      flows: [],
      byteAccountingAvailable: false,
      nextByteCounters: new Map(),
    };
  }

  const lines = conntrackText.split("\n");
  if (lines.length > MAX_CONNTRACK_LINES) {
    return {
      flows: [],
      byteAccountingAvailable: false,
      nextByteCounters: new Map(),
    };
  }

  const containerAddresses = readDockerAddresses(dockerInventory);
  const containerAddressMap = readContainerAddressMap(dockerInventory);
  const flows: EgressFlowCounter[] = [];
  const nextByteCounters = new Map<string, number>();
  let hasFlow = false;
  let allFlowsHaveCounters = true;

  for (const line of lines) {
    if (line.length > MAX_CONNTRACK_LINE_LENGTH) {
      allFlowsHaveCounters = false;
      continue;
    }

    const tuple = parseConntrackTuple(line);
    if (!tuple || containerAddresses.has(tuple.destinationAddress)) {
      continue;
    }

    const containerIdentity = containerAddressMap.get(tuple.sourceAddress);
    if (!containerIdentity) {
      continue;
    }

    hasFlow = true;
    const currentBytes = getOutboundBytes(line);
    if (currentBytes === undefined) {
      allFlowsHaveCounters = false;
      flows.push({
        ...containerIdentity,
        destinationAddress: tuple.destinationAddress,
        destinationPort: tuple.destinationPort,
        outboundBytes: 0,
      });
      continue;
    }

    const flowKey = makeFlowKey(tuple);
    nextByteCounters.set(flowKey, currentBytes);
    const previousBytes = previousByteCounters.get(flowKey);
    const outboundBytes = getBytesSincePreviousSample(
      currentBytes,
      previousBytes,
    );
    flows.push({
      ...containerIdentity,
      destinationAddress: tuple.destinationAddress,
      destinationPort: tuple.destinationPort,
      outboundBytes,
    });
  }

  return {
    flows,
    byteAccountingAvailable: hasFlow && allFlowsHaveCounters,
    nextByteCounters,
  };
}
