import base64
import contextlib
import hashlib
import io
import hmac
import json
import os
import stat
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import mock_open, patch

import security_egress_observer as observer


PROJECT = "grumphya-prod"
SERVICE = "api"
SOURCE_ADDRESS = "172.31.0.4"
DESTINATION_ADDRESS = "203.0.113.10"
DESTINATION_PORT = 443
SAMPLE_INTERVAL_ABOVE_HEARTBEAT_LIMIT = 61
KEY = bytes(range(32))
CONTAINER_INVENTORY = observer.ContainerInventory(
    {SOURCE_ADDRESS: (PROJECT, SERVICE)}, frozenset({SOURCE_ADDRESS})
)
CONNTRACK_TEMPLATE = (
    "ipv4 2 tcp 6 431999 ESTABLISHED "
    f"src={SOURCE_ADDRESS} dst={DESTINATION_ADDRESS} "
    "sport=40000 dport=443 packets=2 bytes={bytes_out} "
    f"src={DESTINATION_ADDRESS} dst={SOURCE_ADDRESS} "
    "sport=443 dport=40000 packets=1 bytes=200 [ASSURED]"
)
INVENTORY_OUTPUT = (
    f"{json.dumps(PROJECT)}\t{json.dumps(SERVICE)}\t{SOURCE_ADDRESS},\n"
)


class EgressObserverTests(unittest.TestCase):
    def make_policy(self, **overrides: object) -> observer.Policy:
        policy_data: dict[str, object] = {
            "monitoredProjects": [PROJECT],
            "allowlistedDestinations": [],
            "highVolumeBytesByService": {f"{PROJECT}/{SERVICE}": 100},
            "sampleIntervalSeconds": 30,
        }
        policy_data.update(overrides)
        with tempfile.TemporaryDirectory() as temporary_directory:
            path = Path(temporary_directory) / "policy.json"
            path.write_text(json.dumps(policy_data), encoding="utf-8")
            return observer.load_policy(path)

    def test_policy_rejects_unknown_fields_and_nonpositive_thresholds(self) -> None:
        with self.assertRaises(ValueError):
            self.make_policy(unapprovedField="synthetic")
        with self.assertRaises(ValueError):
            self.make_policy(highVolumeBytesByService={f"{PROJECT}/{SERVICE}": 0})
        with self.assertRaises(ValueError):
            self.make_policy(monitoredProjects=[])
        with self.assertRaises(ValueError):
            self.make_policy(
                sampleIntervalSeconds=SAMPLE_INTERVAL_ABOVE_HEARTBEAT_LIMIT
            )

    def test_hmac_key_parser_accepts_only_canonical_32_byte_base64url(self) -> None:
        encoded = base64.urlsafe_b64encode(KEY).decode("ascii").rstrip("=")
        self.assertEqual(observer.parse_hmac_key(encoded), KEY)
        with self.assertRaises(ValueError):
            observer.parse_hmac_key(encoded + " ")
        with self.assertRaises(ValueError):
            observer.parse_hmac_key("short-key")

    def test_root_private_file_policy_requires_root_regular_file_and_private_mode(
        self,
    ) -> None:
        root_private_file = os.stat_result(
            (stat.S_IFREG | 0o600, 0, 0, 1, 0, 0, 32, 0, 0, 0)
        )
        observer.validate_root_private_metadata(root_private_file)

        invalid_metadata = [
            os.stat_result((stat.S_IFREG | 0o600, 0, 0, 1, 1000, 0, 32, 0, 0, 0)),
            os.stat_result((stat.S_IFREG | 0o640, 0, 0, 1, 0, 0, 32, 0, 0, 0)),
            os.stat_result((stat.S_IFREG | 0o604, 0, 0, 1, 0, 0, 32, 0, 0, 0)),
            os.stat_result((stat.S_IFDIR | 0o700, 0, 0, 1, 0, 0, 32, 0, 0, 0)),
            os.stat_result((stat.S_IFLNK | 0o777, 0, 0, 1, 0, 0, 32, 0, 0, 0)),
        ]
        for metadata in invalid_metadata:
            with self.subTest(metadata=metadata):
                with self.assertRaises(ValueError):
                    observer.validate_root_private_metadata(metadata)

    def test_secret_reader_checks_root_private_metadata_before_reading(self) -> None:
        encoded_key = base64.urlsafe_b64encode(KEY).decode("ascii").rstrip("=")
        root_private_file = os.stat_result(
            (stat.S_IFREG | 0o600, 0, 0, 1, 0, 0, 32, 0, 0, 0)
        )
        key_file = mock_open(read_data=encoded_key.encode("ascii") + b"\r\n")
        with (
            patch.object(Path, "lstat", return_value=root_private_file),
            patch.object(Path, "open", key_file),
        ):
            self.assertEqual(observer.read_secret_key(Path("/protected/key")), KEY)
        key_file.assert_called_once_with("rb")
        key_file().read.assert_called_once_with(
            observer.MAX_HMAC_KEY_FILE_BYTES + 1
        )

        unsafe_mode = os.stat_result(
            (stat.S_IFREG | 0o644, 0, 0, 1, 0, 0, 32, 0, 0, 0)
        )
        with (
            patch.object(Path, "lstat", return_value=unsafe_mode),
            patch.object(Path, "open") as open_file,
            self.assertRaises(ValueError),
        ):
            observer.read_secret_key(Path("/protected/key"))
        open_file.assert_not_called()

    def test_secret_reader_rejects_oversized_key_files_without_reading_them_fully(
        self,
    ) -> None:
        root_private_file = os.stat_result(
            (stat.S_IFREG | 0o600, 0, 0, 1, 0, 0, 32, 0, 0, 0)
        )
        oversized_key_file = mock_open(
            read_data=b"A" * (observer.MAX_HMAC_KEY_FILE_BYTES + 1)
        )

        with (
            patch.object(Path, "lstat", return_value=root_private_file),
            patch.object(Path, "open", oversized_key_file),
            self.assertRaises(ValueError),
        ):
            observer.read_secret_key(Path("/protected/key"))

        oversized_key_file().read.assert_called_once_with(
            observer.MAX_HMAC_KEY_FILE_BYTES + 1
        )

    def test_secret_reader_rejects_non_ascii_key_contents_without_echoing_them(
        self,
    ) -> None:
        root_private_file = os.stat_result(
            (stat.S_IFREG | 0o600, 0, 0, 1, 0, 0, 32, 0, 0, 0)
        )
        invalid_key_file = mock_open(read_data=b"\xff")

        with (
            patch.object(Path, "lstat", return_value=root_private_file),
            patch.object(Path, "open", invalid_key_file),
            self.assertRaises(ValueError) as error,
        ):
            observer.read_secret_key(Path("/protected/key"))

        self.assertEqual(str(error.exception), "key")

    def test_docker_inventory_maps_only_allowlisted_compose_projects(self) -> None:
        unrelated = f'"other-project"\t"api"\t172.31.0.5,\n'
        addresses = observer.parse_docker_inventory(
            INVENTORY_OUTPUT + unrelated, frozenset({PROJECT})
        )
        self.assertEqual(
            addresses.monitored_addresses, {SOURCE_ADDRESS: (PROJECT, SERVICE)}
        )
        self.assertEqual(
            addresses.all_container_addresses,
            frozenset({SOURCE_ADDRESS, "172.31.0.5"}),
        )

    def test_inventory_label_newlines_are_data_and_cannot_inject_rows(self) -> None:
        hostile_label = json.dumps(f"{PROJECT}\nother-project")
        line = f"{hostile_label}\t{json.dumps(SERVICE)}\t{SOURCE_ADDRESS},\n"
        inventory = observer.parse_docker_inventory(line, frozenset({PROJECT}))
        self.assertEqual(inventory.monitored_addresses, {})
        self.assertEqual(inventory.all_container_addresses, frozenset())

    def test_docker_inventory_discards_ambiguous_container_addresses(self) -> None:
        conflicting = INVENTORY_OUTPUT.replace(
            json.dumps(PROJECT), json.dumps("other-project")
        )
        addresses = observer.parse_docker_inventory(
            INVENTORY_OUTPUT + conflicting, frozenset({PROJECT, "other-project"})
        )
        self.assertEqual(addresses.monitored_addresses, {})
        self.assertEqual(addresses.all_container_addresses, frozenset({SOURCE_ADDRESS}))

    def test_docker_queries_only_safe_inspect_fields(self) -> None:
        calls: list[list[str]] = []

        def run(command: list[str], **_options: object) -> SimpleNamespace:
            calls.append(command)
            if command[1] == "ps":
                return SimpleNamespace(stdout="a" * 64 + "\n")
            return SimpleNamespace(stdout=INVENTORY_OUTPUT)

        inventory = observer.read_docker_inventory(run, frozenset({PROJECT}))
        self.assertEqual(
            inventory.monitored_addresses, {SOURCE_ADDRESS: (PROJECT, SERVICE)}
        )
        self.assertEqual(calls[0][1:4], ["ps", "--quiet", "--no-trunc"])
        self.assertNotIn("--filter", calls[0])
        self.assertIn(observer.DOCKER_INSPECT_FORMAT, calls[1])
        self.assertNotIn(".Config.Env", observer.DOCKER_INSPECT_FORMAT)
        self.assertNotIn(".Mounts", observer.DOCKER_INSPECT_FORMAT)

    def test_conntrack_uses_original_container_direction_and_counter_delta(self) -> None:
        inventory = CONTAINER_INVENTORY
        first, counters, accounting_available = observer.parse_conntrack_flows(
            CONNTRACK_TEMPLATE.format(bytes_out=100), inventory, {}
        )
        self.assertFalse(accounting_available)
        self.assertEqual(first[0].destination.address, DESTINATION_ADDRESS)
        self.assertIsNone(first[0].bytes_delta)

        second, _, _ = observer.parse_conntrack_flows(
            CONNTRACK_TEMPLATE.format(bytes_out=175), inventory, counters
        )
        self.assertEqual(second[0].bytes_delta, 75)

    def test_missing_conntrack_accounting_never_claims_volume(self) -> None:
        line = CONNTRACK_TEMPLATE.format(bytes_out=100).replace(" bytes=100", "")
        flows, _, available = observer.parse_conntrack_flows(
            line, CONTAINER_INVENTORY, {}
        )
        self.assertFalse(available)
        self.assertIsNone(flows[0].bytes_delta)

    def test_missing_procfs_reads_conntrack_netlink_with_bounded_command(self) -> None:
        calls: list[tuple[list[str], dict[str, object]]] = []

        def run(command: list[str], **options: object) -> SimpleNamespace:
            calls.append((command, options))
            return SimpleNamespace(
                stdout=CONNTRACK_TEMPLATE.format(bytes_out=100),
                stderr="",
            )

        with tempfile.TemporaryDirectory() as temporary_directory:
            missing_procfs_path = Path(temporary_directory) / "nf_conntrack"
            snapshot = observer.read_conntrack_snapshot(missing_procfs_path, run)

        self.assertIn("bytes=100", snapshot)
        self.assertEqual(calls[0][0], ["conntrack", "-L", "-o", "extended"])
        self.assertEqual(calls[0][1]["timeout"], observer.CONNTRACK_TIMEOUT_SECONDS)
        self.assertTrue(calls[0][1]["capture_output"])
        self.assertTrue(calls[0][1]["check"])

    def test_conntrack_netlink_output_is_size_limited(self) -> None:
        oversized_snapshot = SimpleNamespace(
            stdout="x" * (observer.MAX_CONNTRACK_BYTES + 1)
        )
        with tempfile.TemporaryDirectory() as temporary_directory:
            with self.assertRaises(ValueError):
                observer.read_conntrack_snapshot(
                    Path(temporary_directory) / "nf_conntrack",
                    lambda *_args, **_options: oversized_snapshot,
                )

    def test_samples_deduplicate_unknown_flow_alerts_and_gate_volume_on_counters(self) -> None:
        policy = self.make_policy()
        state = observer.ObserverState({}, set())
        events: list[str] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=100), encoding="utf-8"
            )
            inventory_reader = lambda _projects: CONTAINER_INVENTORY
            sender = lambda event_type, _key, _evidence=None: events.append(event_type)
            observer.sample_once(
                policy, state, KEY, conntrack_path, inventory_reader, sender
            )
            self.assertEqual(events, ["egress_unexpected_destination"])

            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=250), encoding="utf-8"
            )
            observer.sample_once(
                policy, state, KEY, conntrack_path, inventory_reader, sender
            )
            self.assertEqual(
                events,
                ["egress_unexpected_destination", "egress_volume_high"],
            )

            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=400).replace(" bytes=400", ""),
                encoding="utf-8",
            )
            observer.sample_once(
                policy, state, KEY, conntrack_path, inventory_reader, sender
            )
            self.assertEqual(len(events), 2)

    def test_unexpected_destination_event_preserves_typed_flow_evidence(self) -> None:
        policy = self.make_policy(highVolumeBytesByService={})
        state = observer.ObserverState({}, set())
        sent: list[tuple[str, dict[str, object] | None]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=100), encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )

        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0][0], "egress_unexpected_destination")
        evidence = sent[0][1]
        self.assertEqual(
            evidence,
            {
                "ruleCode": "EGRESS_NEW_DESTINATION",
                "project": PROJECT,
                "service": SERVICE,
                "destinationAddress": DESTINATION_ADDRESS,
                "destinationPort": DESTINATION_PORT,
                "protocol": "tcp",
                "connectionCount": 1,
                "outboundBytes": None,
                "byteMeasurement": "unavailable",
                "reason": "destination_not_allowlisted",
                "policySha256": policy.policy_sha256,
                "windowSeconds": policy.interval_seconds,
                "releaseSha": None,
                "evidenceTruncated": False,
            },
        )

    def test_unexpected_destination_flows_are_aggregated_with_measured_zero_bytes(self) -> None:
        policy = self.make_policy(highVolumeBytesByService={})
        first_key = f"tcp|{SOURCE_ADDRESS}|40000|{DESTINATION_ADDRESS}|{DESTINATION_PORT}"
        second_key = f"tcp|{SOURCE_ADDRESS}|40001|{DESTINATION_ADDRESS}|{DESTINATION_PORT}"
        state = observer.ObserverState(
            {first_key: 100, second_key: 200}, set()
        )
        first_flow = CONNTRACK_TEMPLATE.format(bytes_out=100)
        second_flow = (
            CONNTRACK_TEMPLATE.format(bytes_out=200)
            .replace("sport=40000 dport=443", "sport=40001 dport=443")
            .replace("dport=40000 packets=1", "dport=40001 packets=1")
        )
        sent: list[tuple[str, dict[str, object] | None]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                f"{first_flow}\n{second_flow}", encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )

        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0][1]["connectionCount"], 2)
        self.assertEqual(sent[0][1]["outboundBytes"], 0)
        self.assertEqual(sent[0][1]["byteMeasurement"], "measured")

    def test_unexpected_destination_bytes_are_unknown_if_any_grouped_flow_is_unmeasured(self) -> None:
        policy = self.make_policy(highVolumeBytesByService={})
        first_key = f"tcp|{SOURCE_ADDRESS}|40000|{DESTINATION_ADDRESS}|{DESTINATION_PORT}"
        state = observer.ObserverState({first_key: 100}, set())
        first_flow = CONNTRACK_TEMPLATE.format(bytes_out=100)
        second_flow = (
            CONNTRACK_TEMPLATE.format(bytes_out=200)
            .replace("sport=40000 dport=443", "sport=40001 dport=443")
            .replace("dport=40000 packets=1", "dport=40001 packets=1")
        )
        sent: list[tuple[str, dict[str, object] | None]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                f"{first_flow}\n{second_flow}", encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )

        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0][1]["connectionCount"], 2)
        self.assertIsNone(sent[0][1]["outboundBytes"])
        self.assertEqual(sent[0][1]["byteMeasurement"], "unavailable")

    def test_unexpected_destination_alerts_cap_and_signal_truncated_evidence(self) -> None:
        policy = self.make_policy(highVolumeBytesByService={})
        state = observer.ObserverState({}, set())
        conntrack_lines = [
            (
                f"ipv4 2 tcp 6 431999 ESTABLISHED src={SOURCE_ADDRESS} "
                f"dst=198.51.100.{index} sport={40_000 + index} dport=443 "
                "packets=2 bytes=10 "
                f"src=198.51.100.{index} dst={SOURCE_ADDRESS} "
                f"sport=443 dport={40_000 + index} packets=1 bytes=200 [ASSURED]"
            )
            for index in range(1, observer.MAX_UNEXPECTED_DESTINATIONS_PER_SAMPLE + 2)
        ]
        sent: list[tuple[str, dict[str, object] | None]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text("\n".join(conntrack_lines), encoding="utf-8")
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )

        destination_events = [
            evidence
            for event_type, evidence in sent
            if event_type == "egress_unexpected_destination"
        ]
        self.assertEqual(
            len(destination_events), observer.MAX_UNEXPECTED_DESTINATIONS_PER_SAMPLE
        )
        self.assertTrue(all(item["evidenceTruncated"] for item in destination_events))

    def test_volume_event_records_only_reliable_service_aggregate(self) -> None:
        policy = self.make_policy(
            highVolumeBytesByService={f"{PROJECT}/{SERVICE}": 50}
        )
        state = observer.ObserverState({}, set())
        sent: list[tuple[str, dict[str, object] | None]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=100), encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=175), encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, evidence=None: sent.append(
                    (event_type, evidence)
                ),
            )

        volume_events = [
            evidence
            for event_type, evidence in sent
            if event_type == "egress_volume_high"
        ]
        self.assertEqual(len(volume_events), 1)
        self.assertEqual(
            volume_events[0],
            {
                "ruleCode": "EGRESS_VOLUME_HIGH",
                "project": PROJECT,
                "service": SERVICE,
                "protocol": "tcp",
                "destinationPort": DESTINATION_PORT,
                "connectionCount": 1,
                "outboundBytes": 75,
                "byteMeasurement": "measured",
                "reason": "service_volume_threshold_exceeded",
                "policySha256": policy.policy_sha256,
                "windowSeconds": policy.interval_seconds,
                "thresholdBytes": 50,
                "releaseSha": None,
            },
        )

    def test_authenticated_egress_event_signs_evidence_and_bounds_release_sha(self) -> None:
        evidence = {
            "ruleCode": "EGRESS_NEW_DESTINATION",
            "project": PROJECT,
            "service": SERVICE,
            "destinationAddress": DESTINATION_ADDRESS,
            "destinationPort": DESTINATION_PORT,
            "protocol": "tcp",
            "connectionCount": 1,
            "outboundBytes": None,
            "byteMeasurement": "unavailable",
            "reason": "destination_not_allowlisted",
            "policySha256": "a" * 64,
            "windowSeconds": 30,
            "releaseSha": None,
            "evidenceTruncated": False,
        }
        event = observer.create_event(
            "egress_unexpected_destination",
            datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc),
            evidence,
        )
        payload = observer.encode_authenticated_event(event, KEY)
        envelope = json.loads(payload)
        event_bytes = json.dumps(event, separators=(",", ":")).encode("utf-8")
        expected_signature = hmac.new(KEY, event_bytes, hashlib.sha256).hexdigest()
        self.assertEqual(envelope["signature"], expected_signature)
        self.assertEqual(envelope["event"]["egressEvidence"], evidence)
        self.assertLessEqual(len(payload), 4 * 1024)

    def test_policy_hash_is_based_on_raw_policy_and_release_sha_is_validated(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            path = Path(temporary_directory) / "policy.json"
            serialized = json.dumps(
                {
                    "monitoredProjects": [PROJECT],
                    "allowlistedDestinations": [],
                    "highVolumeBytesByService": {},
                    "sampleIntervalSeconds": 30,
                },
                separators=(",", ":"),
            ).encode("utf-8")
            path.write_bytes(serialized)
            policy = observer.load_policy(path)

        self.assertEqual(
            policy.policy_sha256, hashlib.sha256(serialized).hexdigest()
        )
        with patch.dict(os.environ, {"DEPLOY_SHA": "b" * 40}):
            self.assertEqual(observer.current_release_sha(), "b" * 40)
        with patch.dict(os.environ, {"DEPLOY_SHA": "invalid"}):
            self.assertIsNone(observer.current_release_sha())

    def test_baseline_summary_contains_only_grouped_service_destinations(self) -> None:
        first = observer.Flow(
            "private-flow-key-1",
            "tcp",
            observer.Destination(PROJECT, SERVICE, DESTINATION_ADDRESS, DESTINATION_PORT),
            None,
        )
        second = observer.Flow(
            "private-flow-key-2",
            "tcp",
            observer.Destination(PROJECT, SERVICE, DESTINATION_ADDRESS, DESTINATION_PORT),
            12,
        )
        other_service = observer.Flow(
            "private-flow-key-3",
            "udp",
            observer.Destination(PROJECT, "mail", "198.51.100.7", 587),
            20,
        )

        summary = observer.summarize_observed_destinations(
            [first, second, other_service]
        )

        self.assertEqual(
            summary,
            [
                {
                    "project": PROJECT,
                    "service": SERVICE,
                    "address": DESTINATION_ADDRESS,
                    "port": DESTINATION_PORT,
                    "observations": 2,
                },
                {
                    "project": PROJECT,
                    "service": "mail",
                    "address": "198.51.100.7",
                    "port": 587,
                    "observations": 1,
                },
            ],
        )
        self.assertNotIn("private-flow-key", json.dumps(summary))
        self.assertNotIn(SOURCE_ADDRESS, json.dumps(summary))

    def test_baseline_collects_bounded_samples_without_emitting_events(self) -> None:
        policy = self.make_policy()
        wait_calls: list[float] = []
        inventory_calls: list[frozenset[str]] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=100), encoding="utf-8"
            )

            def advance_sample(seconds: float) -> None:
                wait_calls.append(seconds)
                conntrack_path.write_text(
                    CONNTRACK_TEMPLATE.format(bytes_out=500), encoding="utf-8"
                )

            result = observer.collect_baseline(
                policy,
                conntrack_path,
                lambda projects: inventory_calls.append(projects)
                or CONTAINER_INVENTORY,
                2,
                advance_sample,
            )

        self.assertEqual(result["samples"], 2)
        self.assertEqual(result["sampleIntervalSeconds"], policy.interval_seconds)
        self.assertEqual(len(wait_calls), 1)
        self.assertAlmostEqual(wait_calls[0], policy.interval_seconds, delta=1)
        self.assertEqual(inventory_calls, [policy.projects, policy.projects])
        self.assertEqual(
            result,
            {
                "samples": 2,
                "sampleIntervalSeconds": policy.interval_seconds,
                "destinations": [
                    {
                        "project": PROJECT,
                        "service": SERVICE,
                        "address": DESTINATION_ADDRESS,
                        "port": DESTINATION_PORT,
                        "observations": 2,
                    }
                ],
                "serviceVolumes": [
                    {
                        "project": PROJECT,
                        "service": SERVICE,
                        "samplesObserved": 2,
                        "samplesWithCompleteCounters": 1,
                        "peakBytesPerSample": 400,
                    }
                ],
            },
        )
        with self.assertRaises(ValueError):
            observer.collect_baseline(
                observer.Policy(
                    policy.projects,
                    policy.destinations,
                    policy.thresholds,
                    observer.MAX_SAMPLE_INTERVAL_SECONDS,
                    policy.policy_sha256,
                ),
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                observer.MAX_BASELINE_SAMPLES,
                lambda _seconds: None,
            )

    def test_baseline_service_volume_marks_missing_conntrack_bytes_unavailable(self) -> None:
        incomplete_flow = observer.Flow(
            "private-flow-key",
            "tcp",
            observer.Destination(PROJECT, SERVICE, DESTINATION_ADDRESS, DESTINATION_PORT),
            None,
        )
        complete_flow = observer.Flow(
            "another-private-flow-key",
            "udp",
            observer.Destination(PROJECT, "mail", "198.51.100.7", 443),
            100,
        )
        profiles: dict[tuple[str, str], observer.ServiceVolumeObservation] = {}

        observer.observe_service_volume_sample(
            [incomplete_flow, complete_flow], profiles, False
        )

        self.assertEqual(
            observer.serialize_service_volume_observations(profiles),
            [
                {
                    "project": PROJECT,
                    "service": SERVICE,
                    "samplesObserved": 1,
                    "samplesWithCompleteCounters": 0,
                    "peakBytesPerSample": None,
                },
                {
                    "project": PROJECT,
                    "service": "mail",
                    "samplesObserved": 1,
                    "samplesWithCompleteCounters": 0,
                    "peakBytesPerSample": None,
                },
            ],
        )

    def test_baseline_cli_needs_no_hmac_key_and_bounds_sample_count(self) -> None:
        with patch(
            "sys.argv",
            ["security_egress_observer.py", "--policy", "/policy", "--baseline-only"],
        ):
            arguments = observer.parse_arguments()
        self.assertTrue(arguments.baseline_only)
        self.assertIsNone(arguments.key)
        self.assertEqual(arguments.samples, 1)

        with patch(
            "sys.argv",
            [
                "security_egress_observer.py",
                "--policy",
                "/policy",
                "--baseline-only",
                "--samples",
                str(observer.MAX_BASELINE_SAMPLES + 1),
            ],
        ), contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            observer.parse_arguments()

    def test_allowlisted_destination_produces_only_health_event_when_sampled(self) -> None:
        policy = self.make_policy(
            allowlistedDestinations=[
                {
                    "project": PROJECT,
                    "service": SERVICE,
                    "address": DESTINATION_ADDRESS,
                    "port": DESTINATION_PORT,
                }
            ],
            highVolumeBytesByService={},
        )
        state = observer.ObserverState({}, set())
        events: list[str] = []
        with tempfile.TemporaryDirectory() as temporary_directory:
            conntrack_path = Path(temporary_directory) / "nf_conntrack"
            conntrack_path.write_text(
                CONNTRACK_TEMPLATE.format(bytes_out=10), encoding="utf-8"
            )
            observer.sample_once(
                policy,
                state,
                KEY,
                conntrack_path,
                lambda _projects: CONTAINER_INVENTORY,
                lambda event_type, _key, _evidence=None: events.append(event_type),
            )
        self.assertEqual(events, [])

    def test_signed_event_contains_only_the_closed_safe_contract(self) -> None:
        event = observer.create_event(
            "egress_unexpected_destination",
            datetime(2026, 11, 29, 12, 0, tzinfo=timezone.utc),
        )
        payload = observer.encode_authenticated_event(event, KEY)
        envelope = json.loads(payload)
        event_bytes = json.dumps(event, separators=(",", ":")).encode("utf-8")
        expected_signature = hmac.new(KEY, event_bytes, hashlib.sha256).hexdigest()
        self.assertEqual(envelope["signature"], expected_signature)
        self.assertEqual(tuple(envelope["event"].keys()), observer.EVENT_FIELDS)
        self.assertNotIn(DESTINATION_ADDRESS, payload.decode("utf-8"))
        self.assertNotIn(PROJECT, payload.decode("utf-8"))

    def test_signature_matches_the_api_hmac_compatibility_vector(self) -> None:
        event = {
            "type": "egress_observer_health",
            "severity": "low",
            "result": "success",
            "route": "/system/host",
            "actorClass": "service",
            "timestampUtc": "2026-11-29T12:00:00.000Z",
            "requestId": "11aa22bb-33cc-44dd-8ee1-1234567890ab",
        }
        envelope = json.loads(observer.encode_authenticated_event(event, KEY))
        self.assertEqual(
            envelope["signature"],
            "17d4f60490faf36065443f08f384f18004a20166f6479e462eed1587991b23de",
        )


if __name__ == "__main__":
    unittest.main()
