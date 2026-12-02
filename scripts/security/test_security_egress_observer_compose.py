#!/usr/bin/env python3
"""Exercise host inventory correlation against a temporary Compose stack."""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

from security_egress_observer import (
    ObserverState,
    Policy,
    collect_baseline,
    read_docker_inventory,
    sample_once,
)

TEST_POLICY_SHA256 = "a" * 64


def main() -> int:
    if len(sys.argv) != 2:
        return 2
    project = sys.argv[1]
    inventory = read_docker_inventory(subprocess.run, frozenset({project}))
    api_addresses = [
        address
        for address, (project_key, service_key) in inventory.monitored_addresses.items()
        if project_key == project and service_key == "api"
    ]
    if not api_addresses:
        print("Host observer inventory preflight did not match its API service.")
        return 1

    policy = Policy(
        frozenset({project}),
        frozenset(),
        {f"{project}/api": 100},
        30,
        TEST_POLICY_SHA256,
    )
    state = ObserverState({}, set())
    events: list[tuple[str, dict[str, object] | None]] = []
    key = bytes(range(32))
    source = api_addresses[0]
    destination = "203.0.113.10"
    with tempfile.TemporaryDirectory() as temporary_directory:
        conntrack_path = Path(temporary_directory) / "nf_conntrack"

        def write_conntrack(counter: int) -> None:
            conntrack_path.write_text(
                "ipv4 2 tcp 6 431999 ESTABLISHED "
                f"src={source} dst={destination} sport=49152 dport=443 "
                f"packets=2 bytes={counter} "
                f"src={destination} dst={source} sport=443 dport=49152 "
                "packets=1 bytes=4096 [ASSURED]",
                encoding="utf-8",
            )

        for counter in (1, 1_001):
            write_conntrack(counter)
            sample_once(
                policy,
                state,
                key,
                conntrack_path,
                lambda _projects: inventory,
                lambda event_type, _key, evidence: events.append((event_type, evidence)),
            )
        baseline_policy = Policy(
            frozenset({project}), frozenset(), {}, 30, TEST_POLICY_SHA256
        )

        def advance_baseline(_seconds: float) -> None:
            write_conntrack(2_001)

        baseline = collect_baseline(
            baseline_policy,
            conntrack_path,
            lambda _projects: inventory,
            2,
            advance_baseline,
        )

    expected = ["egress_unexpected_destination", "egress_volume_high"]
    if [event_type for event_type, _ in events] != expected:
        print("Host observer synthetic Compose preflight failed.")
        return 1
    if (
        events[0][1] is None
        or events[0][1].get("ruleCode") != "EGRESS_NEW_DESTINATION"
        or events[0][1].get("destinationAddress") != destination
        or events[1][1] is None
        or events[1][1].get("ruleCode") != "EGRESS_VOLUME_HIGH"
        or events[1][1].get("outboundBytes") != 1_000
    ):
        print("Host observer typed egress evidence preflight failed.")
        return 1
    if baseline != {
        "samples": 2,
        "sampleIntervalSeconds": 30,
        "destinations": [
            {
                "project": project,
                "service": "api",
                "address": destination,
                "port": 443,
                "observations": 2,
            }
        ],
        "serviceVolumes": [
            {
                "project": project,
                "service": "api",
                "samplesObserved": 2,
                "samplesWithCompleteCounters": 1,
                "peakBytesPerSample": 1_000,
            }
        ],
    }:
        print("Host observer baseline Compose preflight failed.")
        return 1
    print(
        "Host observer Compose inventory, baseline, and typed egress signal checks passed."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
