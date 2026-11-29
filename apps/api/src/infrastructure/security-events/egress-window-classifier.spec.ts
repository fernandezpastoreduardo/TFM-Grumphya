import { describe, expect, it } from "vitest";
import { classifyEgressWindow } from "./egress-window-classifier";

const PROJECT_KEY = "grumphya";
const SERVICE_KEY = "api";
const SERVICE_SCOPE_KEY = `${PROJECT_KEY}/${SERVICE_KEY}`;
const DESTINATION_ADDRESS = "203.0.113.25";
const DESTINATION_PORT = 443;
const PRIVATE_CANARY = "private-egress-canary";
const HIGH_VOLUME_THRESHOLD = 1_000_000;

const ALLOWLISTED_DESTINATION = {
  projectKey: PROJECT_KEY,
  serviceKey: SERVICE_KEY,
  destinationAddress: DESTINATION_ADDRESS,
  destinationPort: DESTINATION_PORT,
};

const POLICY = {
  allowlistedDestinations: [ALLOWLISTED_DESTINATION],
  highVolumeBytesByService: {
    [SERVICE_SCOPE_KEY]: HIGH_VOLUME_THRESHOLD,
  },
};

function flowWindow(overrides: Record<string, unknown> = {}) {
  return {
    projectKey: PROJECT_KEY,
    serviceKey: SERVICE_KEY,
    destinationAddress: DESTINATION_ADDRESS,
    destinationPort: DESTINATION_PORT,
    outboundBytes: 256,
    ...overrides,
  };
}

describe("egress window classifier", () => {
  it("does not signal an allowlisted destination below the volume threshold", () => {
    expect(classifyEgressWindow({ flows: [flowWindow()] }, POLICY)).toEqual([]);
  });

  it("signals an unexpected destination without returning its identifying data", () => {
    const signals = classifyEgressWindow(
      {
        flows: [
          flowWindow({
            destinationAddress: "198.51.100.77",
            privateText: PRIVATE_CANARY,
          }),
        ],
      },
      POLICY,
    );

    expect(signals).toEqual(["egress_unexpected_destination"]);
    expect(JSON.stringify(signals)).not.toContain("198.51.100.77");
    expect(JSON.stringify(signals)).not.toContain(PRIVATE_CANARY);
    expect(JSON.stringify(signals)).not.toContain(SERVICE_KEY);
    expect(JSON.stringify(signals)).not.toContain(PROJECT_KEY);
  });

  it("signals a per-service volume threshold without exposing the byte count", () => {
    const signals = classifyEgressWindow(
      {
        flows: [flowWindow({ outboundBytes: HIGH_VOLUME_THRESHOLD })],
      },
      POLICY,
    );

    expect(signals).toEqual(["egress_volume_high"]);
    expect(JSON.stringify(signals)).not.toContain(
      String(HIGH_VOLUME_THRESHOLD),
    );
    expect(JSON.stringify(signals)).not.toContain(DESTINATION_ADDRESS);
  });

  it("aggregates flow bytes within one service window", () => {
    const signals = classifyEgressWindow(
      {
        flows: [
          flowWindow({ outboundBytes: HIGH_VOLUME_THRESHOLD / 2 }),
          flowWindow({
            destinationAddress: "198.51.100.77",
            outboundBytes: HIGH_VOLUME_THRESHOLD / 2,
          }),
        ],
      },
      POLICY,
    );

    expect(signals).toEqual([
      "egress_unexpected_destination",
      "egress_volume_high",
    ]);
  });

  it("returns each signal once across several matching flows", () => {
    expect(
      classifyEgressWindow(
        {
          flows: [
            flowWindow({ destinationPort: 8443 }),
            flowWindow({ destinationAddress: "198.51.100.4" }),
          ],
        },
        POLICY,
      ),
    ).toEqual(["egress_unexpected_destination"]);
  });

  it("fails closed when snapshot or allowlist data is malformed", () => {
    expect(classifyEgressWindow(null, POLICY)).toEqual([]);
    expect(classifyEgressWindow({ flows: "invalid" }, POLICY)).toEqual([]);
    expect(
      classifyEgressWindow(
        { flows: [flowWindow({ destinationAddress: PRIVATE_CANARY })] },
        POLICY,
      ),
    ).toEqual([]);
    expect(
      classifyEgressWindow(
        { flows: [flowWindow()] },
        {
          allowlistedDestinations: [
            { ...ALLOWLISTED_DESTINATION, destinationPort: 0 },
          ],
          highVolumeBytesByService: {},
        },
      ),
    ).toEqual([]);
    expect(
      classifyEgressWindow(
        { flows: [flowWindow()] },
        {
          allowlistedDestinations: [],
          highVolumeBytesByService: { [SERVICE_SCOPE_KEY]: 0 },
        },
      ),
    ).toEqual([]);
  });

  it("keeps the allowlist scoped to the service and exact destination port", () => {
    const signals = classifyEgressWindow(
      {
        flows: [
          flowWindow({ projectKey: "desarrollo-seguro" }),
          flowWindow({ destinationPort: 8443 }),
        ],
      },
      POLICY,
    );

    expect(signals).toEqual(["egress_unexpected_destination"]);
  });

  it("keeps volume windows separate when projects use the same service name", () => {
    const signals = classifyEgressWindow(
      {
        flows: [
          flowWindow({ outboundBytes: HIGH_VOLUME_THRESHOLD / 2 }),
          flowWindow({
            projectKey: "desarrollo-seguro",
            outboundBytes: HIGH_VOLUME_THRESHOLD / 2,
          }),
        ],
      },
      POLICY,
    );

    expect(signals).toEqual(["egress_unexpected_destination"]);
  });
});
