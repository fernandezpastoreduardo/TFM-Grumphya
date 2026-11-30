#!/usr/bin/env python3
"""Root-host observer for Compose egress metadata; never records payloads."""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import ipaddress
import json
import os
import re
import signal
import socket
import stat
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

MAX_CONTAINER_COUNT = 2_048
MAX_CONNTRACK_BYTES = 16 * 1024 * 1024
MAX_CONNTRACK_LINES = 100_000
MAX_CONNTRACK_LINE_LENGTH = 4_096
MAX_POLICY_BYTES = 2 * 1024 * 1024
MAX_FLOW_STATE = 100_000
MAX_PROJECTS = 20
MAX_DESTINATIONS = 10_000
MAX_THRESHOLDS = 1_000
MAX_BASELINE_SAMPLES = 360
MAX_BASELINE_DURATION_SECONDS = 60 * 60
MAX_SAFE_INTEGER = 2**53 - 1
MAX_HMAC_KEY_FILE_BYTES = 45
MAX_AUTHENTICATED_EVENT_BYTES = 4 * 1024
MAX_UNEXPECTED_DESTINATIONS_PER_SAMPLE = 100
MIN_SAMPLE_INTERVAL_SECONDS = 10
MAX_SAMPLE_INTERVAL_SECONDS = 60
DEFAULT_CONNTRACK_PATH = "/proc/net/nf_conntrack"
DEFAULT_UDP_HOST = "127.0.0.1"
DEFAULT_UDP_PORT = 5515
DOCKER_TIMEOUT_SECONDS = 5
CONNTRACK_TIMEOUT_SECONDS = 10
CONNTRACK_COMMAND = "conntrack"
SCOPE_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
ADDRESS_PATTERN = re.compile(r"^[0-9a-fA-F:.]+$")
CONTAINER_ID_PATTERN = re.compile(r"^[0-9a-f]{12,64}$")
EVENT_FIELDS = (
    "type",
    "severity",
    "result",
    "route",
    "actorClass",
    "timestampUtc",
    "requestId",
)
EVENT_OPTIONAL_FIELDS = ("egressEvidence",)
RELEASE_SHA_PATTERN = re.compile(r"^[0-9a-f]{40}$")
DOCKER_INSPECT_FORMAT = (
    '{{printf "%s\\t%s\\t" '
    '(json (index .Config.Labels "com.docker.compose.project")) '
    '(json (index .Config.Labels "com.docker.compose.service"))}}'
    "{{range $network := .NetworkSettings.Networks}}"
    "{{if $network.IPAddress}}{{$network.IPAddress}},{{end}}"
    "{{if $network.GlobalIPv6Address}}{{$network.GlobalIPv6Address}},{{end}}"
    "{{end}}"
)
GENERIC_READ_ERROR = "Egress observer input unavailable."
GENERIC_RUNTIME_ERROR = "Egress observer sample failed."
ERROR_REPORT_INTERVAL_SECONDS = 60


@dataclass(frozen=True)
class Destination:
    project: str
    service: str
    address: str
    port: int


@dataclass(frozen=True)
class Flow:
    key: str
    protocol: str
    destination: Destination
    bytes_delta: int | None


@dataclass(frozen=True)
class Policy:
    projects: frozenset[str]
    destinations: frozenset[Destination]
    thresholds: dict[str, int]
    interval_seconds: int
    policy_sha256: str


@dataclass(frozen=True)
class ContainerInventory:
    monitored_addresses: dict[str, tuple[str, str]]
    all_container_addresses: frozenset[str]


@dataclass
class ServiceVolumeObservation:
    samples_observed: int
    samples_with_complete_counters: int
    peak_bytes_per_sample: int | None


@dataclass
class ObserverState:
    byte_counters: dict[str, int]
    active_flow_keys: set[str]


def is_scope(value: object) -> bool:
    return isinstance(value, str) and SCOPE_PATTERN.fullmatch(value) is not None


def parse_ip(value: object) -> str | None:
    if not isinstance(value, str) or not ADDRESS_PATTERN.fullmatch(value):
        return None
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


def parse_port(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value if 1 <= value <= 65_535 else None


def load_policy(path: Path) -> Policy:
    with path.open("rb") as policy_file:
        raw = policy_file.read(MAX_POLICY_BYTES + 1)
    if len(raw) > MAX_POLICY_BYTES:
        raise ValueError("policy")
    value = json.loads(raw)
    if not isinstance(value, dict) or set(value) != {
        "monitoredProjects",
        "allowlistedDestinations",
        "highVolumeBytesByService",
        "sampleIntervalSeconds",
    }:
        raise ValueError("policy")

    projects = value["monitoredProjects"]
    destinations = value["allowlistedDestinations"]
    thresholds = value["highVolumeBytesByService"]
    interval = value["sampleIntervalSeconds"]
    if (
        not isinstance(projects, list)
        or not 1 <= len(projects) <= MAX_PROJECTS
        or any(not is_scope(item) for item in projects)
        or len(set(projects)) != len(projects)
        or not isinstance(destinations, list)
        or len(destinations) > MAX_DESTINATIONS
        or not isinstance(thresholds, dict)
        or len(thresholds) > MAX_THRESHOLDS
        or isinstance(interval, bool)
        or not isinstance(interval, int)
        or not MIN_SAMPLE_INTERVAL_SECONDS <= interval <= MAX_SAMPLE_INTERVAL_SECONDS
    ):
        raise ValueError("policy")

    parsed_destinations: set[Destination] = set()
    for item in destinations:
        if not isinstance(item, dict) or set(item) != {
            "project",
            "service",
            "address",
            "port",
        }:
            raise ValueError("policy")
        project = item["project"]
        service = item["service"]
        address = parse_ip(item["address"])
        port = parse_port(item["port"])
        if (
            not is_scope(project)
            or project not in projects
            or not is_scope(service)
            or address is None
            or port is None
        ):
            raise ValueError("policy")
        parsed_destinations.add(Destination(project, service, address, port))

    parsed_thresholds: dict[str, int] = {}
    for scope, threshold in thresholds.items():
        if (
            not isinstance(scope, str)
            or scope.count("/") != 1
            or not all(is_scope(part) for part in scope.split("/"))
            or scope.split("/", maxsplit=1)[0] not in projects
            or isinstance(threshold, bool)
            or not isinstance(threshold, int)
            or not 1 <= threshold <= MAX_SAFE_INTEGER
        ):
            raise ValueError("policy")
        parsed_thresholds[scope] = threshold

    return Policy(
        frozenset(projects),
        frozenset(parsed_destinations),
        parsed_thresholds,
        interval,
        hashlib.sha256(raw).hexdigest(),
    )


def parse_docker_inventory(output: str, projects: frozenset[str]) -> ContainerInventory:
    if len(output.encode("utf-8")) > MAX_POLICY_BYTES:
        raise ValueError("inventory")
    address_map: dict[str, tuple[str, str]] = {}
    all_addresses: set[str] = set()
    ambiguous_addresses: set[str] = set()
    lines = output.splitlines()
    if len(lines) > MAX_CONTAINER_COUNT:
        raise ValueError("inventory")
    for line in lines:
        if len(line) > MAX_CONNTRACK_LINE_LENGTH:
            continue
        parts = line.split("\t", maxsplit=2)
        if len(parts) != 3:
            continue
        try:
            project = json.loads(parts[0])
            service = json.loads(parts[1])
        except json.JSONDecodeError:
            continue
        raw_addresses = parts[2]
        if not is_scope(project) or not is_scope(service):
            continue
        for raw_address in raw_addresses.split(",")[:128]:
            address = parse_ip(raw_address)
            if address:
                all_addresses.add(address)
                if address in address_map:
                    address_map.pop(address)
                    ambiguous_addresses.add(address)
                    continue
                if address in ambiguous_addresses:
                    continue
                if project in projects:
                    address_map[address] = (project, service)
    return ContainerInventory(address_map, frozenset(all_addresses))


def read_docker_inventory(
    run: Callable[..., subprocess.CompletedProcess[str]], projects: frozenset[str]
) -> ContainerInventory:
    ids_result = run(
        ["docker", "ps", "--quiet", "--no-trunc"],
        capture_output=True,
        text=True,
        timeout=DOCKER_TIMEOUT_SECONDS,
        check=True,
    )
    ids = ids_result.stdout.splitlines()
    if len(ids) > MAX_CONTAINER_COUNT or any(
        CONTAINER_ID_PATTERN.fullmatch(container_id) is None for container_id in ids
    ):
        raise ValueError("inventory")
    if not ids:
        return ContainerInventory({}, frozenset())
    inspected = run(
        ["docker", "inspect", "--format", DOCKER_INSPECT_FORMAT, *ids],
        capture_output=True,
        text=True,
        timeout=DOCKER_TIMEOUT_SECONDS,
        check=True,
    )
    if len(inspected.stdout.encode("utf-8")) > MAX_POLICY_BYTES:
        raise ValueError("inventory")
    return parse_docker_inventory(inspected.stdout, projects)


def parse_conntrack_flows(
    snapshot: str,
    inventory: ContainerInventory,
    previous_bytes: dict[str, int],
) -> tuple[list[Flow], dict[str, int], bool]:
    if len(snapshot.encode("utf-8")) > MAX_CONNTRACK_BYTES:
        raise ValueError("conntrack")
    lines = snapshot.splitlines()
    if len(lines) > MAX_CONNTRACK_LINES:
        raise ValueError("conntrack")

    container_addresses = inventory.all_container_addresses
    flows: list[Flow] = []
    next_bytes: dict[str, int] = {}
    all_have_counters = True
    seen_flows: set[str] = set()
    for line in lines:
        if len(line) > MAX_CONNTRACK_LINE_LENGTH:
            all_have_counters = False
            continue
        tokens = line.split()
        if len(tokens) < 4 or tokens[2] not in ("tcp", "udp"):
            continue
        fields: dict[str, list[str]] = {name: [] for name in ("src", "dst", "sport", "dport")}
        for token in tokens:
            name, separator, value = token.partition("=")
            if separator and name in fields:
                fields[name].append(value)
        source = parse_ip(fields["src"][0] if fields["src"] else None)
        destination = parse_ip(fields["dst"][0] if fields["dst"] else None)
        try:
            source_port = int(fields["sport"][0]) if fields["sport"] else None
            destination_port = int(fields["dport"][0]) if fields["dport"] else None
        except ValueError:
            continue
        if (
            source is None
            or destination is None
            or parse_port(source_port) is None
            or parse_port(destination_port) is None
            or source not in inventory.monitored_addresses
            or destination in container_addresses
        ):
            continue
        project, service = inventory.monitored_addresses[source]
        flow_key = f"{tokens[2]}|{source}|{source_port}|{destination}|{destination_port}"
        if flow_key in seen_flows:
            continue
        seen_flows.add(flow_key)
        first_tuple_start = next(
            (index for index, token in enumerate(tokens) if token.startswith("src=")),
            None,
        )
        if first_tuple_start is None:
            all_have_counters = False
            delta = None
        else:
            reply_tuple_start = next(
                (
                    index
                    for index, token in enumerate(tokens)
                    if index > first_tuple_start and token.startswith("src=")
                ),
                len(tokens),
            )
            original_tokens = tokens[first_tuple_start:reply_tuple_start]
            counter_token = next(
                (token for token in original_tokens if re.fullmatch(r"bytes=\d+", token)),
                None,
            )
            counter_value = counter_token.removeprefix("bytes=") if counter_token else None
            counter_match = re.fullmatch(r"\d+", counter_value or "")
        if first_tuple_start is not None and counter_match is not None:
            current = int(counter_match.group(0))
            if current > MAX_SAFE_INTEGER:
                all_have_counters = False
                delta = None
            else:
                next_bytes[flow_key] = current
                prior = previous_bytes.get(flow_key)
                if prior is None:
                    all_have_counters = False
                    delta = None
                else:
                    delta = current if current < prior else current - prior
        else:
            all_have_counters = False
            delta = None
        flows.append(
            Flow(
                flow_key,
                tokens[2],
                Destination(project, service, destination, destination_port),
                delta,
            )
        )
        if len(flows) > MAX_FLOW_STATE:
            raise ValueError("conntrack")
    return flows, next_bytes, bool(flows) and all_have_counters


def read_conntrack_snapshot(
    conntrack_path: Path,
    run: Callable[..., subprocess.CompletedProcess[str]],
) -> str:
    if conntrack_path.exists():
        with conntrack_path.open("rb") as conntrack_file:
            raw_snapshot = conntrack_file.read(MAX_CONNTRACK_BYTES + 1)
    else:
        result = run(
            [CONNTRACK_COMMAND, "-L", "-o", "extended"],
            capture_output=True,
            text=True,
            timeout=CONNTRACK_TIMEOUT_SECONDS,
            check=True,
        )
        raw_snapshot = result.stdout.encode("utf-8")
    if len(raw_snapshot) > MAX_CONNTRACK_BYTES:
        raise ValueError("conntrack")
    return raw_snapshot.decode("utf-8", errors="replace")


def summarize_observed_destinations(
    flows: list[Flow],
) -> list[dict[str, int | str]]:
    observations: dict[Destination, int] = {}
    for flow in flows:
        observations[flow.destination] = observations.get(flow.destination, 0) + 1
    return serialize_observed_destinations(observations)


def serialize_observed_destinations(
    observations: dict[Destination, int],
) -> list[dict[str, int | str]]:
    if len(observations) > MAX_DESTINATIONS:
        raise ValueError("baseline")
    return [
        {
            "project": destination.project,
            "service": destination.service,
            "address": destination.address,
            "port": destination.port,
            "observations": observations[destination],
        }
        for destination in sorted(
            observations,
            key=lambda item: (item.project, item.service, item.address, item.port),
        )
    ]


def observe_service_volume_sample(
    flows: list[Flow],
    profiles: dict[tuple[str, str], ServiceVolumeObservation],
    all_flows_accounting_complete: bool,
) -> None:
    grouped_flows: dict[tuple[str, str], list[Flow]] = {}
    for flow in flows:
        service_scope = (flow.destination.project, flow.destination.service)
        grouped_flows.setdefault(service_scope, []).append(flow)
    if len(profiles.keys() | grouped_flows.keys()) > MAX_CONTAINER_COUNT:
        raise ValueError("baseline")

    for service_scope, service_flows in grouped_flows.items():
        profile = profiles.get(service_scope)
        if profile is None:
            profile = ServiceVolumeObservation(0, 0, None)
            profiles[service_scope] = profile
        profile.samples_observed += 1
        if (
            not all_flows_accounting_complete
            or any(flow.bytes_delta is None for flow in service_flows)
        ):
            continue
        sample_total = sum(flow.bytes_delta or 0 for flow in service_flows)
        if sample_total > MAX_SAFE_INTEGER:
            raise ValueError("baseline")
        profile.samples_with_complete_counters += 1
        if (
            profile.peak_bytes_per_sample is None
            or sample_total > profile.peak_bytes_per_sample
        ):
            profile.peak_bytes_per_sample = sample_total


def serialize_service_volume_observations(
    profiles: dict[tuple[str, str], ServiceVolumeObservation],
) -> list[dict[str, int | str | None]]:
    return [
        {
            "project": project,
            "service": service,
            "samplesObserved": profile.samples_observed,
            "samplesWithCompleteCounters": profile.samples_with_complete_counters,
            "peakBytesPerSample": profile.peak_bytes_per_sample,
        }
        for (project, service), profile in sorted(profiles.items())
    ]


def collect_baseline(
    policy: Policy,
    conntrack_path: Path,
    inventory_reader: Callable[[frozenset[str]], ContainerInventory],
    samples: int,
    wait: Callable[[float], None],
    run: Callable[..., subprocess.CompletedProcess[str]] = subprocess.run,
) -> dict[str, int | list[dict[str, int | str]]]:
    if (
        isinstance(samples, bool)
        or not isinstance(samples, int)
        or not 1 <= samples <= MAX_BASELINE_SAMPLES
        or (samples - 1) * policy.interval_seconds > MAX_BASELINE_DURATION_SECONDS
    ):
        raise ValueError("baseline duration")
    observed: dict[Destination, int] = {}
    volume_profiles: dict[tuple[str, str], ServiceVolumeObservation] = {}
    previous_bytes: dict[str, int] = {}
    for sample_index in range(samples):
        sample_started = time.monotonic()
        snapshot = read_conntrack_snapshot(conntrack_path, run)
        inventory = inventory_reader(policy.projects)
        flows, previous_bytes, byte_accounting_available = parse_conntrack_flows(
            snapshot,
            inventory,
            previous_bytes,
        )
        for flow in flows:
            observed[flow.destination] = observed.get(flow.destination, 0) + 1
        if len(observed) > MAX_DESTINATIONS:
            raise ValueError("baseline")
        observe_service_volume_sample(
            flows, volume_profiles, byte_accounting_available
        )
        if sample_index + 1 < samples:
            remaining_interval = policy.interval_seconds - (
                time.monotonic() - sample_started
            )
            if remaining_interval > 0:
                wait(remaining_interval)
    return {
        "samples": samples,
        "sampleIntervalSeconds": policy.interval_seconds,
        "destinations": serialize_observed_destinations(observed),
        "serviceVolumes": serialize_service_volume_observations(volume_profiles),
    }


def create_event(
    event_type: str,
    now: datetime | None = None,
    egress_evidence: dict[str, object] | None = None,
) -> dict[str, object]:
    if event_type not in ("egress_unexpected_destination", "egress_volume_high", "egress_observer_health"):
        raise ValueError("event")
    timestamp = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    event: dict[str, object] = {
        "type": event_type,
        "severity": "low" if event_type == "egress_observer_health" else "high",
        "result": "success",
        "route": "/system/host",
        "actorClass": "service",
        "timestampUtc": timestamp.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "requestId": str(uuid.uuid4()),
    }
    if egress_evidence is not None:
        event["egressEvidence"] = egress_evidence
    return event


def current_release_sha() -> str | None:
    release_sha = os.environ.get("DEPLOY_SHA", "")
    return release_sha if RELEASE_SHA_PATTERN.fullmatch(release_sha) else None


def encode_authenticated_event(event: dict[str, object], key: bytes) -> bytes:
    event_fields = tuple(event.keys())
    if len(key) != 32 or event_fields not in (
        EVENT_FIELDS,
        EVENT_FIELDS + EVENT_OPTIONAL_FIELDS,
    ):
        raise ValueError("event")
    event_bytes = json.dumps(event, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    signature = hmac.new(key, event_bytes, hashlib.sha256).hexdigest()
    envelope = {"event": event, "signature": signature}
    payload = json.dumps(envelope, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    if len(payload) > MAX_AUTHENTICATED_EVENT_BYTES:
        raise ValueError("event size")
    return payload


def read_secret_key(path: Path) -> bytes:
    validate_root_private_metadata(path.lstat())
    with path.open("rb") as key_file:
        raw_key = key_file.read(MAX_HMAC_KEY_FILE_BYTES + 1)
    if len(raw_key) > MAX_HMAC_KEY_FILE_BYTES:
        raise ValueError("key")
    try:
        encoded = raw_key.decode("ascii")
    except UnicodeDecodeError:
        raise ValueError("key") from None
    encoded = encoded.removesuffix("\n").removesuffix("\r")
    return parse_hmac_key(encoded)


def parse_hmac_key(encoded: str) -> bytes:
    if re.fullmatch(r"[A-Za-z0-9_-]{43}", encoded) is None:
        raise ValueError("key")
    key = base64.urlsafe_b64decode(encoded + "=")
    if len(key) != 32 or base64.urlsafe_b64encode(key).decode("ascii").rstrip("=") != encoded:
        raise ValueError("key")
    return key


def require_root_private_file(path: Path) -> None:
    validate_root_private_metadata(path.lstat())


def validate_root_private_metadata(metadata: os.stat_result) -> None:
    if (
        metadata.st_uid != 0
        or not stat.S_ISREG(metadata.st_mode)
        or stat.S_IMODE(metadata.st_mode) & 0o077
    ):
        raise ValueError("file permissions")


def emit_event(
    event_type: str,
    key: bytes,
    host: str,
    port: int,
    egress_evidence: dict[str, object] | None = None,
) -> None:
    payload = encode_authenticated_event(
        create_event(event_type, egress_evidence=egress_evidence), key
    )
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender:
        sender.sendto(payload, (host, port))


def sample_once(
    policy: Policy,
    state: ObserverState,
    key: bytes,
    conntrack_path: Path,
    inventory_reader: Callable[[frozenset[str]], ContainerInventory],
    event_sender: Callable[[str, bytes, dict[str, object] | None], None],
    run: Callable[..., subprocess.CompletedProcess[str]] = subprocess.run,
) -> None:
    snapshot = read_conntrack_snapshot(conntrack_path, run)
    inventory = inventory_reader(policy.projects)
    flows, next_bytes, byte_accounting_available = parse_conntrack_flows(
        snapshot, inventory, state.byte_counters
    )
    current_flow_keys = {flow.key for flow in flows}
    new_flows = current_flow_keys - state.active_flow_keys
    unexpected_flows: dict[tuple[Destination, str], list[Flow]] = {}
    for flow in flows:
        if flow.key in new_flows and flow.destination not in policy.destinations:
            destination_key = (flow.destination, flow.protocol)
            unexpected_flows.setdefault(destination_key, []).append(flow)
    ordered_destinations = sorted(
        unexpected_flows,
        key=lambda destination_key: (
            destination_key[0].project,
            destination_key[0].service,
            destination_key[0].address,
            destination_key[0].port,
            destination_key[1],
        ),
    )
    destination_evidence_truncated = (
        len(ordered_destinations) > MAX_UNEXPECTED_DESTINATIONS_PER_SAMPLE
    )
    for destination_key in ordered_destinations[
        :MAX_UNEXPECTED_DESTINATIONS_PER_SAMPLE
    ]:
        destination, protocol = destination_key
        destination_flows = unexpected_flows[destination_key]
        all_bytes_measured = all(
            flow.bytes_delta is not None for flow in destination_flows
        )
        outbound_bytes = (
            sum(flow.bytes_delta or 0 for flow in destination_flows)
            if all_bytes_measured
            else None
        )
        evidence: dict[str, object] = {
            "ruleCode": "EGRESS_NEW_DESTINATION",
            "project": destination.project,
            "service": destination.service,
            "destinationAddress": destination.address,
            "destinationPort": destination.port,
            "protocol": protocol,
            "connectionCount": len(destination_flows),
            "outboundBytes": outbound_bytes,
            "byteMeasurement": "measured" if all_bytes_measured else "unavailable",
            "reason": "destination_not_allowlisted",
            "policySha256": policy.policy_sha256,
            "windowSeconds": policy.interval_seconds,
            "releaseSha": current_release_sha(),
            "evidenceTruncated": destination_evidence_truncated,
        }
        event_sender("egress_unexpected_destination", key, evidence)

    if byte_accounting_available:
        flows_by_scope: dict[str, list[Flow]] = {}
        for flow in flows:
            scope = f"{flow.destination.project}/{flow.destination.service}"
            flows_by_scope.setdefault(scope, []).append(flow)
        for scope, scoped_flows in flows_by_scope.items():
            threshold = policy.thresholds.get(scope)
            total = sum(flow.bytes_delta or 0 for flow in scoped_flows)
            if threshold is None or total < threshold:
                continue
            protocols = {flow.protocol for flow in scoped_flows}
            ports = {flow.destination.port for flow in scoped_flows}
            evidence = {
                "ruleCode": "EGRESS_VOLUME_HIGH",
                "project": scoped_flows[0].destination.project,
                "service": scoped_flows[0].destination.service,
                "protocol": protocols.pop() if len(protocols) == 1 else "mixed",
                "destinationPort": ports.pop() if len(ports) == 1 else None,
                "connectionCount": len(scoped_flows),
                "outboundBytes": total,
                "byteMeasurement": "measured",
                "reason": "service_volume_threshold_exceeded",
                "policySha256": policy.policy_sha256,
                "windowSeconds": policy.interval_seconds,
                "thresholdBytes": threshold,
                "releaseSha": current_release_sha(),
            }
            event_sender("egress_volume_high", key, evidence)

    if len(next_bytes) > MAX_FLOW_STATE:
        raise ValueError("conntrack")
    state.byte_counters = next_bytes
    state.active_flow_keys = current_flow_keys


def run_observer(arguments: argparse.Namespace) -> int:
    if os.geteuid() != 0:
        print("Egress observer requires root.", file=sys.stderr)
        return 2
    require_root_private_file(Path(arguments.policy))
    require_root_private_file(Path(arguments.key))
    policy = load_policy(Path(arguments.policy))
    key = read_secret_key(Path(arguments.key))
    conntrack_path = Path(arguments.conntrack)
    state = ObserverState({}, set())
    stopping = False

    def stop(_signal: int, _frame: object) -> None:
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    next_error_report_at = 0.0

    def read_inventory(projects: frozenset[str]) -> ContainerInventory:
        return read_docker_inventory(subprocess.run, projects)

    def send(
        event_type: str,
        event_key: bytes,
        egress_evidence: dict[str, object] | None = None,
    ) -> None:
        emit_event(
            event_type,
            event_key,
            arguments.host,
            arguments.port,
            egress_evidence,
        )

    while not stopping:
        started = time.monotonic()
        try:
            sample_once(
                policy,
                state,
                key,
                conntrack_path,
                read_inventory,
                send,
                subprocess.run,
            )
            send("egress_observer_health", key)
            next_error_report_at = 0.0
        except Exception:
            if started >= next_error_report_at:
                print(GENERIC_RUNTIME_ERROR, file=sys.stderr)
                next_error_report_at = started + ERROR_REPORT_INTERVAL_SECONDS
        remaining = policy.interval_seconds - (time.monotonic() - started)
        if remaining > 0 and not stopping:
            time.sleep(remaining)
    return 0


def run_baseline(arguments: argparse.Namespace) -> int:
    if os.geteuid() != 0:
        print("Egress observer requires root.", file=sys.stderr)
        return 2
    require_root_private_file(Path(arguments.policy))
    policy = load_policy(Path(arguments.policy))
    conntrack_path = Path(arguments.conntrack)

    def read_inventory(projects: frozenset[str]) -> ContainerInventory:
        return read_docker_inventory(subprocess.run, projects)

    result = collect_baseline(
        policy,
        conntrack_path,
        read_inventory,
        arguments.samples,
        time.sleep,
        subprocess.run,
    )
    print(json.dumps(result, separators=(",", ":")))
    return 0


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--policy", required=True)
    parser.add_argument("--key")
    parser.add_argument("--baseline-only", action="store_true")
    parser.add_argument("--samples", type=int, default=1)
    parser.add_argument("--conntrack", default=DEFAULT_CONNTRACK_PATH)
    parser.add_argument("--host", default=DEFAULT_UDP_HOST)
    parser.add_argument("--port", default=DEFAULT_UDP_PORT, type=int)
    arguments = parser.parse_args()
    if arguments.host != DEFAULT_UDP_HOST or parse_port(arguments.port) is None:
        parser.error("invalid event listener address")
    if not 1 <= arguments.samples <= MAX_BASELINE_SAMPLES:
        parser.error("invalid baseline sample count")
    if arguments.baseline_only and arguments.key:
        parser.error("baseline mode does not accept an event key")
    if not arguments.baseline_only and not arguments.key:
        parser.error("--key is required outside baseline mode")
    return arguments


if __name__ == "__main__":
    try:
        arguments = parse_arguments()
        sys.exit(
            run_baseline(arguments) if arguments.baseline_only else run_observer(arguments)
        )
    except Exception:
        print(GENERIC_READ_ERROR, file=sys.stderr)
        sys.exit(1)
