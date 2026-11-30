import { isIP } from "node:net";

const SHA256_PATTERN = /^[0-9a-f]{64}$/u;
const RELEASE_SHA_PATTERN = /^[0-9a-f]{40}$/u;
const SCOPE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/u;
const PROTOCOLS = ["tcp", "udp"] as const;
const BYTE_MEASUREMENTS = ["measured", "unavailable"] as const;
type ByteMeasurement = (typeof BYTE_MEASUREMENTS)[number];
const DESTINATION_REASON = "destination_not_allowlisted" as const;
const VOLUME_REASON = "service_volume_threshold_exceeded" as const;
const DESTINATION_FIELDS = [
  "ruleCode",
  "project",
  "service",
  "destinationAddress",
  "destinationPort",
  "protocol",
  "connectionCount",
  "outboundBytes",
  "byteMeasurement",
  "evidenceTruncated",
  "reason",
  "policySha256",
  "windowSeconds",
  "releaseSha",
] as const;
const VOLUME_FIELDS = [
  "ruleCode",
  "project",
  "service",
  "protocol",
  "destinationPort",
  "connectionCount",
  "outboundBytes",
  "byteMeasurement",
  "reason",
  "policySha256",
  "windowSeconds",
  "thresholdBytes",
  "releaseSha",
] as const;

export type SecurityEgressEvidence =
  UnexpectedDestinationEvidence | HighVolumeEvidence;

export type UnexpectedDestinationEvidence = {
  ruleCode: "EGRESS_NEW_DESTINATION";
  project: string;
  service: string;
  destinationAddress: string;
  destinationPort: number;
  protocol: (typeof PROTOCOLS)[number];
  connectionCount: number;
  outboundBytes: number | null;
  byteMeasurement: (typeof BYTE_MEASUREMENTS)[number];
  evidenceTruncated: boolean;
  reason: typeof DESTINATION_REASON;
  policySha256: string;
  windowSeconds: number;
  releaseSha: string | null;
};

export type HighVolumeEvidence = {
  ruleCode: "EGRESS_VOLUME_HIGH";
  project: string;
  service: string;
  protocol: (typeof PROTOCOLS)[number] | "mixed" | "unknown";
  destinationPort: number | null;
  connectionCount: number;
  outboundBytes: number | null;
  byteMeasurement: (typeof BYTE_MEASUREMENTS)[number];
  reason: typeof VOLUME_REASON;
  policySha256: string;
  windowSeconds: number;
  thresholdBytes: number;
  releaseSha: string | null;
};

export function parseSecurityEgressEvidence(
  input: unknown,
): SecurityEgressEvidence {
  if (!isRecord(input)) {
    throw new TypeError("Security egress evidence is invalid.");
  }

  if (input.ruleCode === "EGRESS_NEW_DESTINATION") {
    return parseUnexpectedDestination(input);
  }
  if (input.ruleCode === "EGRESS_VOLUME_HIGH") {
    return parseHighVolume(input);
  }
  throw new TypeError("Security egress evidence is invalid.");
}

function parseUnexpectedDestination(
  input: Record<string, unknown>,
): UnexpectedDestinationEvidence {
  const byteValues = parseByteMeasurement(
    input.outboundBytes,
    input.byteMeasurement,
  );
  if (
    !hasExactFields(input, DESTINATION_FIELDS) ||
    !isScope(input.project) ||
    !isScope(input.service) ||
    !isIpAddress(input.destinationAddress) ||
    !isPort(input.destinationPort) ||
    !isOneOf(input.protocol, PROTOCOLS) ||
    !isPositiveSafeInteger(input.connectionCount) ||
    !byteValues ||
    typeof input.evidenceTruncated !== "boolean" ||
    input.reason !== DESTINATION_REASON ||
    !isSha256(input.policySha256) ||
    !isWindow(input.windowSeconds) ||
    !isReleaseSha(input.releaseSha)
  ) {
    throw new TypeError("Security egress evidence is invalid.");
  }

  return {
    ruleCode: "EGRESS_NEW_DESTINATION",
    project: input.project,
    service: input.service,
    destinationAddress: input.destinationAddress,
    destinationPort: input.destinationPort,
    protocol: input.protocol,
    connectionCount: input.connectionCount,
    outboundBytes: byteValues.outboundBytes,
    byteMeasurement: byteValues.byteMeasurement,
    evidenceTruncated: input.evidenceTruncated,
    reason: DESTINATION_REASON,
    policySha256: input.policySha256,
    windowSeconds: input.windowSeconds,
    releaseSha: input.releaseSha,
  };
}

function parseHighVolume(input: Record<string, unknown>): HighVolumeEvidence {
  const byteValues = parseByteMeasurement(
    input.outboundBytes,
    input.byteMeasurement,
  );
  if (
    !hasExactFields(input, VOLUME_FIELDS) ||
    !isScope(input.project) ||
    !isScope(input.service) ||
    !isOneOf(input.protocol, [...PROTOCOLS, "mixed", "unknown"] as const) ||
    !isNullablePort(input.destinationPort) ||
    !isPositiveSafeInteger(input.connectionCount) ||
    !byteValues ||
    input.reason !== VOLUME_REASON ||
    !isSha256(input.policySha256) ||
    !isWindow(input.windowSeconds) ||
    !isPositiveSafeInteger(input.thresholdBytes) ||
    !isReleaseSha(input.releaseSha)
  ) {
    throw new TypeError("Security egress evidence is invalid.");
  }

  return {
    ruleCode: "EGRESS_VOLUME_HIGH",
    project: input.project,
    service: input.service,
    protocol: input.protocol,
    destinationPort: input.destinationPort,
    connectionCount: input.connectionCount,
    outboundBytes: byteValues.outboundBytes,
    byteMeasurement: byteValues.byteMeasurement,
    reason: VOLUME_REASON,
    policySha256: input.policySha256,
    windowSeconds: input.windowSeconds,
    thresholdBytes: input.thresholdBytes,
    releaseSha: input.releaseSha,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactFields(
  input: Record<string, unknown>,
  allowedFields: readonly string[],
): boolean {
  const keys = Object.keys(input);
  return (
    keys.length === allowedFields.length &&
    keys.every((key) => allowedFields.includes(key))
  );
}

function isScope(value: unknown): value is string {
  return typeof value === "string" && SCOPE_PATTERN.test(value);
}

function isIpAddress(value: unknown): value is string {
  return typeof value === "string" && isIP(value) !== 0;
}

function isPort(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    typeof value === "number" &&
    value > 0 &&
    value <= 65_535
  );
}

function isNullablePort(value: unknown): value is number | null {
  return value === null || isPort(value);
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256_PATTERN.test(value);
}

function isWindow(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 3_600
  );
}

function isReleaseSha(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === "string" && RELEASE_SHA_PATTERN.test(value))
  );
}

function parseByteMeasurement(
  bytes: unknown,
  measurement: unknown,
): { outboundBytes: number | null; byteMeasurement: ByteMeasurement } | null {
  if (!isOneOf(measurement, BYTE_MEASUREMENTS)) return null;
  if (measurement === "unavailable") {
    return bytes === null
      ? { outboundBytes: null, byteMeasurement: measurement }
      : null;
  }
  if (typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 0) {
    return null;
  }
  return { outboundBytes: bytes, byteMeasurement: measurement };
}

function isOneOf<Value extends string>(
  value: unknown,
  values: readonly Value[],
): value is Value {
  return typeof value === "string" && values.includes(value as Value);
}
