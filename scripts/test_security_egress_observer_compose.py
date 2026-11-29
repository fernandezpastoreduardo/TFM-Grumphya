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
    emit_event,
    parse_hmac_key,
    read_docker_inventory,
    sample_once,
)


def main() -> int:
    if len(sys.argv) != 4:
        return 2
    project = sys.argv[1]
    key_path = Path(sys.argv[2])
    port = int(sys.argv[3])
    if not 1 <= port <= 65_535:
        return 2
    inventory = read_docker_inventory(subprocess.run, frozenset({project}))
    api_addresses = [
        address
        for address, (project_key, service_key) in inventory.monitored_addresses.items()
        if project_key == project and service_key == "api"
    ]
    if not api_addresses:
        print("Host observer inventory preflight did not match its API service.")
        return 1

    policy = Policy(frozenset({project}), frozenset(), {f"{project}/api": 100}, 30)
    state = ObserverState({}, set())
    event_types: list[str] = []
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
                lambda event_type, _key: event_types.append(event_type),
            )
        baseline_policy = Policy(frozenset({project}), frozenset(), {}, 30)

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
    if event_types != expected:
        print("Host observer synthetic Compose preflight failed.")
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
    encoded_key = (
        key_path.read_text(encoding="ascii")
        .removesuffix("\n")
        .removesuffix("\r")
    )
    key = parse_hmac_key(encoded_key)
    emit_event("egress_volume_high", key, "127.0.0.1", port)
    print(
        "Host observer Compose inventory, baseline, signal, HMAC and UDP checks passed."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
