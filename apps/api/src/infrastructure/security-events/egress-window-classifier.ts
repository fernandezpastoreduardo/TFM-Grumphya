import { isIP } from "node:net";

const MAX_SERVICE_KEY_LENGTH = 64;
const MAX_FLOWS_PER_WINDOW = 10_000;
const MAX_ALLOWLISTED_DESTINATIONS = 10_000;
const SERVICE_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export type EgressWindowSignal =
  "egress_unexpected_destination" | "egress_volume_high";

type EgressFlowWindow = {
  projectKey: string;
  serviceKey: string;
  destinationAddress: string;
  destinationPort: number;
  outboundBytes: number;
};

type EgressAllowlistedDestination = {
  projectKey: string;
  serviceKey: string;
  destinationAddress: string;
  destinationPort: number;
};

type EgressWindowPolicy = {
  allowlistedDestinations: EgressAllowlistedDestination[];
  highVolumeBytesByService: Record<string, number>;
};

const EVENT_TYPE_BY_CONDITION = {
  unexpectedDestination: "egress_unexpected_destination",
  highVolume: "egress_volume_high",
} as const satisfies Record<string, EgressWindowSignal>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isServiceKey(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_SERVICE_KEY_LENGTH &&
    SERVICE_KEY_PATTERN.test(value)
  );
}

function getServiceScopeKey(projectKey: string, serviceKey: string): string {
  return `${projectKey}/${serviceKey}`;
}

function isServiceScopeKey(value: string): boolean {
  const [projectKey, serviceKey, ...remainingParts] = value.split("/");
  return (
    remainingParts.length === 0 &&
    isServiceKey(projectKey) &&
    isServiceKey(serviceKey)
  );
}

function isAddress(value: unknown): value is string {
  return typeof value === "string" && isIP(value) !== 0;
}

function isPort(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 65_535
  );
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function parseFlowWindow(value: unknown): EgressFlowWindow | undefined {
  if (
    !isRecord(value) ||
    !isServiceKey(value.projectKey) ||
    !isServiceKey(value.serviceKey) ||
    !isAddress(value.destinationAddress) ||
    !isPort(value.destinationPort) ||
    !isNonNegativeSafeInteger(value.outboundBytes)
  ) {
    return undefined;
  }

  return {
    projectKey: value.projectKey,
    serviceKey: value.serviceKey,
    destinationAddress: value.destinationAddress,
    destinationPort: value.destinationPort,
    outboundBytes: value.outboundBytes,
  };
}

function parseAllowlistedDestination(
  value: unknown,
): EgressAllowlistedDestination | undefined {
  if (
    !isRecord(value) ||
    !isServiceKey(value.projectKey) ||
    !isServiceKey(value.serviceKey) ||
    !isAddress(value.destinationAddress) ||
    !isPort(value.destinationPort)
  ) {
    return undefined;
  }

  return {
    projectKey: value.projectKey,
    serviceKey: value.serviceKey,
    destinationAddress: value.destinationAddress,
    destinationPort: value.destinationPort,
  };
}

function parsePolicy(value: unknown): EgressWindowPolicy | undefined {
  if (
    !isRecord(value) ||
    !Array.isArray(value.allowlistedDestinations) ||
    value.allowlistedDestinations.length > MAX_ALLOWLISTED_DESTINATIONS ||
    !isRecord(value.highVolumeBytesByService)
  ) {
    return undefined;
  }

  const allowlistedDestinations = value.allowlistedDestinations.map(
    parseAllowlistedDestination,
  );
  if (
    allowlistedDestinations.some((destination) => destination === undefined)
  ) {
    return undefined;
  }

  const thresholds = Object.entries(value.highVolumeBytesByService);
  if (thresholds.length > MAX_ALLOWLISTED_DESTINATIONS) {
    return undefined;
  }

  const highVolumeBytesByService: Record<string, number> = {};
  for (const [serviceKey, threshold] of thresholds) {
    if (!isServiceScopeKey(serviceKey) || !isPositiveSafeInteger(threshold)) {
      return undefined;
    }
    highVolumeBytesByService[serviceKey] = threshold;
  }

  return {
    allowlistedDestinations:
      allowlistedDestinations as EgressAllowlistedDestination[],
    highVolumeBytesByService,
  };
}

function isDestinationAllowlisted(
  flow: EgressFlowWindow,
  allowlistedDestinations: EgressAllowlistedDestination[],
): boolean {
  return allowlistedDestinations.some(
    (destination) =>
      destination.serviceKey === flow.serviceKey &&
      destination.projectKey === flow.projectKey &&
      destination.destinationAddress === flow.destinationAddress &&
      destination.destinationPort === flow.destinationPort,
  );
}

/**
 * Classifies already-aggregated per-service flow windows without returning
 * destination, service, or byte values that could enter a security event.
 * Invalid snapshots fail closed by producing no signals.
 */
export function classifyEgressWindow(
  snapshot: unknown,
  policyInput: unknown,
): EgressWindowSignal[] {
  if (
    !isRecord(snapshot) ||
    !Array.isArray(snapshot.flows) ||
    snapshot.flows.length > MAX_FLOWS_PER_WINDOW
  ) {
    return [];
  }

  const policy = parsePolicy(policyInput);
  if (!policy) {
    return [];
  }

  const flows = snapshot.flows.map(parseFlowWindow);
  if (flows.some((flow) => flow === undefined)) {
    return [];
  }

  const signals = new Set<EgressWindowSignal>();
  const volumeByService = new Map<string, number>();
  for (const flow of flows as EgressFlowWindow[]) {
    if (!isDestinationAllowlisted(flow, policy.allowlistedDestinations)) {
      signals.add(EVENT_TYPE_BY_CONDITION.unexpectedDestination);
    }

    const serviceScopeKey = getServiceScopeKey(
      flow.projectKey,
      flow.serviceKey,
    );
    const threshold = policy.highVolumeBytesByService[serviceScopeKey];
    if (threshold !== undefined) {
      const totalSoFar = volumeByService.get(serviceScopeKey) ?? 0;
      if (flow.outboundBytes >= threshold - totalSoFar) {
        signals.add(EVENT_TYPE_BY_CONDITION.highVolume);
      } else {
        volumeByService.set(serviceScopeKey, totalSoFar + flow.outboundBytes);
      }
    }
  }

  return [...signals];
}
