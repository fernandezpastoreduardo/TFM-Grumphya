import { describe, expect, it } from "vitest";
import { parseSecurityEgressEvidence } from "./security-egress-evidence";

const POLICY_SHA256 = "a".repeat(64);
const RELEASE_SHA = "b".repeat(40);
const DESTINATION_IP = "198.51.100.42";
const EXPECTED_DESTINATION_EVIDENCE = {
  ruleCode: "EGRESS_NEW_DESTINATION",
  project: "grumphya",
  service: "api",
  destinationAddress: DESTINATION_IP,
  destinationPort: 443,
  protocol: "tcp",
  connectionCount: 1,
  outboundBytes: null,
  byteMeasurement: "unavailable",
  evidenceTruncated: false,
  reason: "destination_not_allowlisted",
  policySha256: POLICY_SHA256,
  windowSeconds: 10,
  releaseSha: RELEASE_SHA,
} as const;

describe("security egress evidence contract", () => {
  it("accepts minimal typed destination evidence with explicitly unknown bytes", () => {
    expect(parseSecurityEgressEvidence(EXPECTED_DESTINATION_EVIDENCE)).toEqual(
      EXPECTED_DESTINATION_EVIDENCE,
    );
  });

  it("accepts measured IPv6 destination evidence", () => {
    const evidence = {
      ...EXPECTED_DESTINATION_EVIDENCE,
      destinationAddress: "2001:db8::20",
      protocol: "udp",
      outboundBytes: 1_024,
      byteMeasurement: "measured",
    };

    expect(parseSecurityEgressEvidence(evidence)).toEqual(evidence);
  });

  it.each([
    { ...EXPECTED_DESTINATION_EVIDENCE, destinationAddress: "198.51.100.999" },
    { ...EXPECTED_DESTINATION_EVIDENCE, destinationPort: 0 },
    { ...EXPECTED_DESTINATION_EVIDENCE, protocol: "icmp" },
    { ...EXPECTED_DESTINATION_EVIDENCE, connectionCount: 0 },
    { ...EXPECTED_DESTINATION_EVIDENCE, outboundBytes: 0 },
    { ...EXPECTED_DESTINATION_EVIDENCE, byteMeasurement: "measured" },
    { ...EXPECTED_DESTINATION_EVIDENCE, policySha256: "bad" },
    { ...EXPECTED_DESTINATION_EVIDENCE, releaseSha: "local" },
    { ...EXPECTED_DESTINATION_EVIDENCE, freeText: "unexpected" },
  ])("rejects invalid or unapproved egress evidence %s", (evidence) => {
    expect(() => parseSecurityEgressEvidence(evidence)).toThrow(TypeError);
  });

  it("rejects arbitrary values without reflecting them in errors", () => {
    const privateCanary = "PRIVATE-EGRESS-CANARY";
    expect(() =>
      parseSecurityEgressEvidence({
        ...EXPECTED_DESTINATION_EVIDENCE,
        project: privateCanary,
      }),
    ).toThrow(TypeError);
  });
});
