import { describe, expect, it } from "vitest";
import { parseEgressConntrackSnapshot } from "./egress-conntrack-snapshot";
import { classifyEgressWindow } from "./egress-window-classifier";

const PROJECT_KEY = "grumphya-production";
const API_SERVICE = "api";
const API_ADDRESS = "172.31.0.2";
const DATABASE_ADDRESS = "172.31.0.3";
const EXTERNAL_ADDRESS = "198.51.100.25";
const EXTERNAL_PORT = 443;
const PRIVATE_CANARY = "private-conntrack-canary";
const FLOW_KEY = [
  "tcp",
  API_ADDRESS,
  49152,
  EXTERNAL_ADDRESS,
  EXTERNAL_PORT,
].join("|");

const DOCKER_INVENTORY = [
  {
    Config: {
      Labels: {
        "com.docker.compose.project": PROJECT_KEY,
        "com.docker.compose.service": API_SERVICE,
      },
    },
    NetworkSettings: {
      Networks: {
        backend: { IPAddress: API_ADDRESS },
      },
    },
  },
  {
    Config: {
      Labels: {
        "com.docker.compose.project": PROJECT_KEY,
        "com.docker.compose.service": "db",
      },
    },
    NetworkSettings: {
      Networks: {
        backend: { IPAddress: DATABASE_ADDRESS },
      },
    },
  },
];

const CONNTRACK_ROW =
  "ipv4 2 tcp 6 431999 ESTABLISHED " +
  `src=${API_ADDRESS} dst=${EXTERNAL_ADDRESS} sport=49152 dport=${EXTERNAL_PORT} packets=4 bytes=500 ` +
  `src=${EXTERNAL_ADDRESS} dst=192.0.2.10 sport=${EXTERNAL_PORT} dport=49152 packets=5 bytes=700 ` +
  "[ASSURED] mark=0 use=1";

describe("Linux conntrack snapshot parser", () => {
  it("maps outbound flow tuples to their Compose project and service", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace("ESTABLISHED", "constructor=ignored ESTABLISHED"),
      DOCKER_INVENTORY,
    );

    expect(snapshot).toEqual({
      flows: [
        {
          projectKey: PROJECT_KEY,
          serviceKey: API_SERVICE,
          destinationAddress: EXTERNAL_ADDRESS,
          destinationPort: EXTERNAL_PORT,
          outboundBytes: 0,
        },
      ],
      byteAccountingAvailable: true,
      nextByteCounters: new Map([[FLOW_KEY, 500]]),
    });
  });

  it("calculates deltas using only the initiating direction counter", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW,
      DOCKER_INVENTORY,
      new Map([[FLOW_KEY, 300]]),
    );

    expect(snapshot.flows[0]?.outboundBytes).toBe(200);
    expect(snapshot.byteAccountingAvailable).toBe(true);
  });

  it("treats a counter reset or a new tuple as a fresh flow", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace("bytes=500", "bytes=50"),
      DOCKER_INVENTORY,
      new Map([[FLOW_KEY, 300]]),
    );

    expect(snapshot.flows[0]?.outboundBytes).toBe(50);
  });

  it("reports absent conntrack byte accounting without inventing bytes", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace(/ packets=\d+ bytes=\d+/gu, ""),
      DOCKER_INVENTORY,
    );

    expect(snapshot.flows[0]?.outboundBytes).toBe(0);
    expect(snapshot.byteAccountingAvailable).toBe(false);
  });

  it("does not mistake reply-only bytes for outbound accounting", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace(" packets=4 bytes=500", ""),
      DOCKER_INVENTORY,
    );

    expect(snapshot.flows[0]?.outboundBytes).toBe(0);
    expect(snapshot.byteAccountingAvailable).toBe(false);
    expect(snapshot.nextByteCounters).toEqual(new Map());
  });

  it("ignores traffic to another container and rows without a mapped source", () => {
    const eastWestRow = CONNTRACK_ROW.replace(
      `dst=${EXTERNAL_ADDRESS}`,
      `dst=${DATABASE_ADDRESS}`,
    );
    const unmappedSourceRow = CONNTRACK_ROW.replace(
      `src=${API_ADDRESS}`,
      "src=172.31.0.99",
    );

    expect(
      parseEgressConntrackSnapshot(
        `${eastWestRow}\n${unmappedSourceRow}`,
        DOCKER_INVENTORY,
      ).flows,
    ).toEqual([]);
  });

  it("does not guess when two Compose containers share an address", () => {
    const ambiguousInventory = [
      ...DOCKER_INVENTORY,
      {
        Config: {
          Labels: {
            "com.docker.compose.project": "other-project",
            "com.docker.compose.service": "api",
          },
        },
        NetworkSettings: {
          Networks: { isolated: { IPAddress: API_ADDRESS } },
        },
      },
    ];

    expect(
      parseEgressConntrackSnapshot(CONNTRACK_ROW, ambiguousInventory).flows,
    ).toEqual([]);
  });

  it("fails closed on malformed or oversized external inputs", () => {
    expect(parseEgressConntrackSnapshot(null, DOCKER_INVENTORY)).toEqual({
      flows: [],
      byteAccountingAvailable: false,
      nextByteCounters: new Map(),
    });
    expect(
      parseEgressConntrackSnapshot("x".repeat(4_097), DOCKER_INVENTORY),
    ).toEqual({
      flows: [],
      byteAccountingAvailable: false,
      nextByteCounters: new Map(),
    });
    expect(
      parseEgressConntrackSnapshot(CONNTRACK_ROW, new Array(2_049).fill(null)),
    ).toEqual({
      flows: [],
      byteAccountingAvailable: false,
      nextByteCounters: new Map(),
    });
  });

  it("keeps destination and canary values out of the downstream signal shape", () => {
    const parsed = parseEgressConntrackSnapshot(
      `${CONNTRACK_ROW} ${PRIVATE_CANARY}`,
      DOCKER_INVENTORY,
    );
    const signalInput = JSON.stringify(
      parsed.flows.map(({ outboundBytes }) => ({
        type: "egress_unexpected_destination",
        outboundBytes,
      })),
    );

    expect(signalInput).not.toContain(EXTERNAL_ADDRESS);
    expect(signalInput).not.toContain(PRIVATE_CANARY);
  });

  it("turns a parsed new destination into a generic security signal", () => {
    const snapshot = parseEgressConntrackSnapshot(
      CONNTRACK_ROW,
      DOCKER_INVENTORY,
    );
    const signals = classifyEgressWindow(snapshot, {
      allowlistedDestinations: [],
      highVolumeBytesByService: {},
    });

    expect(signals).toEqual(["egress_unexpected_destination"]);
    expect(JSON.stringify(signals)).not.toContain(EXTERNAL_ADDRESS);
    expect(JSON.stringify(signals)).not.toContain(PROJECT_KEY);
    expect(JSON.stringify(signals)).not.toContain(API_SERVICE);
  });

  it("alerts on the measured flow delta without counting browser replies", () => {
    const baseline = parseEgressConntrackSnapshot(
      CONNTRACK_ROW,
      DOCKER_INVENTORY,
    );
    const measuredWindow = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace("bytes=500", "bytes=1500500"),
      DOCKER_INVENTORY,
      baseline.nextByteCounters,
    );
    const signals = classifyEgressWindow(measuredWindow, {
      allowlistedDestinations: [
        {
          projectKey: PROJECT_KEY,
          serviceKey: API_SERVICE,
          destinationAddress: EXTERNAL_ADDRESS,
          destinationPort: EXTERNAL_PORT,
        },
      ],
      highVolumeBytesByService: {
        [`${PROJECT_KEY}/${API_SERVICE}`]: 1_000_000,
      },
    });

    expect(measuredWindow.flows[0]?.outboundBytes).toBe(1_500_000);
    expect(signals).toEqual(["egress_volume_high"]);
    expect(JSON.stringify(signals)).not.toContain(EXTERNAL_ADDRESS);
  });

  it("does not count large reply-direction counters as application egress", () => {
    const baseline = parseEgressConntrackSnapshot(
      CONNTRACK_ROW,
      DOCKER_INVENTORY,
    );
    const measuredWindow = parseEgressConntrackSnapshot(
      CONNTRACK_ROW.replace("bytes=500", "bytes=600").replace(
        "bytes=700",
        "bytes=9000700",
      ),
      DOCKER_INVENTORY,
      baseline.nextByteCounters,
    );
    const signals = classifyEgressWindow(measuredWindow, {
      allowlistedDestinations: [
        {
          projectKey: PROJECT_KEY,
          serviceKey: API_SERVICE,
          destinationAddress: EXTERNAL_ADDRESS,
          destinationPort: EXTERNAL_PORT,
        },
      ],
      highVolumeBytesByService: {
        [`${PROJECT_KEY}/${API_SERVICE}`]: 1_000,
      },
    });

    expect(measuredWindow.flows[0]?.outboundBytes).toBe(100);
    expect(signals).toEqual([]);
  });
});
