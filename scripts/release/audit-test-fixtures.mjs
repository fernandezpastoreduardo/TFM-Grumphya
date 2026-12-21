// Fixture de pruebas: manifiesto de release firmado con claves de prueba.
import { generateKeyPairSync, sign } from "node:crypto";
import {
  canonicalJson,
  RELEASE_KID,
  sampleRefFor,
} from "./refresh-audit-manifest.mjs";

export const RESOURCES = [
  "infrastructure",
  "deployment",
  "dependencies",
  "auth",
  "quality",
  "privacy",
  "ai",
];
export const SHA = "e30caa3b2bde270c4ff3e6dd7460f55ff62b76a6";
const OLD_TIME = "2026-11-20T10:00:00.000Z";
const OLD_VALID_UNTIL = "2026-11-21T10:00:00.000Z";

export const CARRIED_SIGNALS = {
  deployment: [
    {
      criterionId: "application.secrets",
      status: "pass",
      reasonCode: "secrets_not_in_image",
      value: 1,
      unit: "boolean",
    },
  ],
  dependencies: [
    {
      criterionId: "application.dependencies",
      status: "pass",
      reasonCode: "dependency_risk_not_observed",
      value: 0,
      unit: "count",
      limit: 1000,
    },
  ],
};

export function generateTestKeys() {
  return generateKeyPairSync("ed25519");
}

function signedEnvelope(resource, signals, deploymentDigest, key) {
  const unsigned = {
    schemaVersion: "beta-d-0.2",
    observedAt: OLD_TIME,
    validUntil: OLD_VALID_UNTIL,
    environment: "production",
    deploymentDigest,
    cardinality: 1,
    evidence: {
      observedAt: OLD_TIME,
      sampleRef: sampleRefFor(signals),
      signals,
    },
  };
  const signature = sign(
    null,
    Buffer.from(canonicalJson(unsigned), "utf8"),
    key,
  );
  return {
    ...unsigned,
    attestation: {
      alg: "EdDSA",
      kid: RELEASE_KID,
      signature: signature.toString("base64url"),
    },
  };
}

// Devuelve { manifest, signature } firmados por `key`.
export function buildSignedRelease(key) {
  const deploymentDigest = "sha256:" + "a".repeat(64);
  const placeholder = [
    {
      criterionId: "infrastructure.tls",
      status: "pass",
      reasonCode: "infrastructure_transport_verified",
      value: 1,
      unit: "boolean",
    },
  ];
  const signalsFor = (resource) => CARRIED_SIGNALS[resource] ?? placeholder;
  const manifest = {
    schemaVersion: "beta-d-0.2",
    environment: "production",
    observedAt: OLD_TIME,
    validUntil: OLD_VALID_UNTIL,
    deployment: {
      deploymentSha: SHA,
      images: {
        api: "sha256:" + "1".repeat(64),
        web: "sha256:" + "2".repeat(64),
        database: "sha256:" + "3".repeat(64),
        proxy: "sha256:" + "4".repeat(64),
      },
      checks: [{ name: "trivy", status: "pass" }],
    },
    deploymentDigest,
    dependencies: {
      packageCount: 10,
      dependencyInventoryDigest: "b".repeat(64),
      highRiskCount: 0,
      criticalRiskCount: 0,
    },
    audit: {
      envelopes: Object.fromEntries(
        RESOURCES.map((resource) => [
          resource,
          signedEnvelope(
            resource,
            signalsFor(resource),
            deploymentDigest,
            key.privateKey,
          ),
        ]),
      ),
    },
  };
  const signature = sign(
    null,
    Buffer.from(canonicalJson(manifest), "utf8"),
    key.privateKey,
  );
  return { manifest, signature: signature.toString("base64url") };
}
