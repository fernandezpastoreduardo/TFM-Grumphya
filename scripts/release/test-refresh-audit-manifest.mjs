import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import {
  MEASURED_RESOURCES,
  REFRESH_WINDOW_MS,
  RELEASE_KID,
  canonicalJson,
  refreshAuditManifest,
  sampleRefFor,
  verifyManifestSignature,
} from "./refresh-audit-manifest.mjs";

const RESOURCES = [
  "infrastructure",
  "deployment",
  "dependencies",
  "auth",
  "quality",
  "privacy",
  "ai",
];
const DIGEST = (char) => "sha256:" + char.repeat(64);
const OLD_TIME = "2026-11-20T10:00:00.000Z";
const NOW = new Date("2026-12-21T12:00:00.000Z");
const SHA = "e30caa3b2bde270c4ff3e6dd7460f55ff62b76a6";
const { privateKey: releaseKey, publicKey: releasePublic } =
  generateKeyPairSync("ed25519");

const signal = (criterionId, reasonCode) => ({
  criterionId,
  status: "pass",
  reasonCode,
  value: 1,
  unit: "boolean",
});
const SIGNALS = {
  infrastructure: [
    signal("infrastructure.tls", "infrastructure_transport_verified"),
  ],
  deployment: [signal("application.secrets", "secrets_not_in_image")],
  dependencies: [
    signal("application.dependencies", "dependency_risk_not_observed"),
  ],
  auth: [signal("authentication.authorization", "technical_contract_verified")],
  quality: [
    signal("quality.accessibility", "accessibility_critical_violations"),
  ],
  privacy: [signal("privacy.cookies", "essential_storage_only_before_consent")],
  ai: [signal("ai.disclosure", "ai_disclosure_present")],
};
const FRESH_MEASUREMENTS = {
  infrastructure: [
    signal("infrastructure.tls", "infrastructure_transport_verified"),
  ],
  auth: [signal("authentication.authorization", "technical_contract_verified")],
  quality: [
    signal("quality.accessibility", "accessibility_critical_violations"),
  ],
  privacy: [signal("privacy.cookies", "essential_storage_only_before_consent")],
  ai: [signal("ai.disclosure", "ai_disclosure_present")],
};

function envelope(resource, deploymentDigest) {
  const signals = SIGNALS[resource];
  const unsigned = {
    schemaVersion: "beta-d-0.2",
    observedAt: OLD_TIME,
    validUntil: "2026-11-21T10:00:00.000Z",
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
    Buffer.from(canonicalJson(unsigned)),
    releaseKey,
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

function currentRelease() {
  const deploymentDigest = DIGEST("a");
  const manifest = {
    schemaVersion: "beta-d-0.2",
    environment: "production",
    observedAt: OLD_TIME,
    validUntil: "2026-11-21T10:00:00.000Z",
    deployment: {
      deploymentSha: SHA,
      images: {
        api: DIGEST("1"),
        web: DIGEST("2"),
        database: DIGEST("3"),
        proxy: DIGEST("4"),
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
          envelope(resource, deploymentDigest),
        ]),
      ),
    },
  };
  const signature = sign(
    null,
    Buffer.from(canonicalJson(manifest)),
    releaseKey,
  ).toString("base64url");
  return { manifest, signature };
}

function refresh(overrides = {}) {
  const { manifest, signature } = currentRelease();
  return refreshAuditManifest({
    manifest,
    currentSignature: signature,
    publicKey: releasePublic,
    measurements: FRESH_MEASUREMENTS,
    now: NOW,
    signingKey: releaseKey,
    ...overrides,
  });
}

// Pruebas de contrato: ventana, cardinalidad y huella de cada sobre.
{
  const { manifest, signature } = refresh();
  assert.equal(manifest.observedAt, NOW.toISOString());
  assert.equal(
    Date.parse(manifest.validUntil) - Date.parse(manifest.observedAt),
    REFRESH_WINDOW_MS,
  );
  assert.equal(manifest.deployment.deploymentSha, SHA);
  assert.equal(manifest.deploymentDigest, DIGEST("a"));
  for (const resource of RESOURCES) {
    const sobre = manifest.audit.envelopes[resource];
    assert.equal(sobre.cardinality, 1, resource);
    assert.equal(sobre.environment, "production", resource);
    assert.equal(sobre.observedAt, NOW.toISOString(), resource);
    assert.equal(sobre.evidence.observedAt, sobre.observedAt, resource);
    assert.equal(
      sobre.evidence.sampleRef,
      sampleRefFor(sobre.evidence.signals),
    );
    assert.equal(sobre.attestation.kid, RELEASE_KID, resource);
  }
  assert.ok(verifyManifestSignature(manifest, signature, releasePublic));
}

// Firma de cada sobre y del manifiesto con la clave publicada.
{
  const { manifest } = refresh();
  for (const resource of RESOURCES) {
    const { attestation, ...unsigned } = manifest.audit.envelopes[resource];
    assert.ok(
      verify(unsigned, attestation.signature, releasePublic),
      `firma de ${resource}`,
    );
  }
}

// Las señales de deployment y dependencies se conservan; no se re-miden.
{
  const { manifest } = refresh();
  assert.deepEqual(
    manifest.audit.envelopes.deployment.evidence.signals,
    SIGNALS.deployment,
  );
  assert.deepEqual(
    manifest.audit.envelopes.dependencies.evidence.signals,
    SIGNALS.dependencies,
  );
}

// Sin medidas nuevas de cada recurso medido no hay refresco: nunca se reutiliza
// una observación antigua con fecha nueva.
for (const resource of MEASURED_RESOURCES) {
  const incomplete = { ...FRESH_MEASUREMENTS };
  delete incomplete[resource];
  assert.throws(() => refresh({ measurements: incomplete }), {
    message: `Falta una medida válida y nueva de ${resource}.`,
  });
}

// Un manifiesto manipulado o firmado con otra clave no se re-firma.
{
  const { manifest } = currentRelease();
  manifest.dependencies.packageCount = 99;
  const { signature } = currentRelease();
  assert.throws(
    () =>
      refreshAuditManifest({
        manifest,
        currentSignature: signature,
        publicKey: releasePublic,
        measurements: FRESH_MEASUREMENTS,
        now: NOW,
        signingKey: releaseKey,
      }),
    { message: "La firma del manifiesto vigente no es válida." },
  );
  const foreign = currentRelease();
  assert.throws(
    () =>
      refreshAuditManifest({
        manifest: foreign.manifest,
        currentSignature: foreign.signature,
        publicKey: generateKeyPairSync("ed25519").publicKey,
        measurements: FRESH_MEASUREMENTS,
        now: NOW,
        signingKey: releaseKey,
      }),
    { message: "La firma del manifiesto vigente no es válida." },
  );
}

// `quality.e2e` solo se mide en CI: se conserva del release tras uno y varios
// refrescos, y las señales medidas antiguas se sustituyen por las nuevas.
const E2E_SIGNAL = signal("quality.e2e", "release_checks");
const STALE_QUALITY = [
  signal("quality.accessibility", "accessibility_critical_violations"),
  { ...signal("performance.page_load", "response_time"), value: 900 },
];
const NEW_QUALITY = [
  {
    ...signal("quality.accessibility", "accessibility_critical_violations"),
    status: "fail",
  },
  { ...signal("performance.page_load", "response_time"), value: 1200 },
];
const newMeasurements = { ...FRESH_MEASUREMENTS, quality: NEW_QUALITY };

function releaseWithQuality(signals) {
  const { manifest } = currentRelease();
  manifest.audit.envelopes.quality.evidence.signals = signals;
  const signature = sign(
    null,
    Buffer.from(canonicalJson(manifest)),
    releaseKey,
  ).toString("base64url");
  return { manifest, signature };
}

function refreshTwice(qualitySignals) {
  const release = releaseWithQuality(qualitySignals);
  const first = refresh({
    manifest: release.manifest,
    currentSignature: release.signature,
    measurements: newMeasurements,
  });
  const second = refresh({
    manifest: first.manifest,
    currentSignature: first.signature,
    measurements: newMeasurements,
  });
  return [first, second];
}

for (const status of ["pass", "fail"]) {
  const e2e = { ...E2E_SIGNAL, status };
  for (const result of refreshTwice([e2e, ...STALE_QUALITY])) {
    const sobre = result.manifest.audit.envelopes.quality;
    assert.deepEqual(sobre.evidence.signals, [e2e, ...NEW_QUALITY]);
    assert.equal(
      sobre.evidence.sampleRef,
      sampleRefFor(sobre.evidence.signals),
    );
    const { attestation, ...unsigned } = sobre;
    assert.ok(verify(unsigned, attestation.signature, releasePublic));
    assert.ok(
      verifyManifestSignature(result.manifest, result.signature, releasePublic),
    );
  }
}

// Si el release no publicó `quality.e2e`, el refresco no lo crea, ni siquiera
// cuando llega entre las medidas.
for (const result of refreshTwice(STALE_QUALITY)) {
  assert.deepEqual(
    result.manifest.audit.envelopes.quality.evidence.signals,
    NEW_QUALITY,
  );
}
assert.deepEqual(
  refresh({
    measurements: {
      ...FRESH_MEASUREMENTS,
      quality: [E2E_SIGNAL, ...NEW_QUALITY],
    },
  }).manifest.audit.envelopes.quality.evidence.signals,
  NEW_QUALITY,
);

function verify(unsigned, signature, publicKey) {
  return verifyManifestSignature(unsigned, signature, publicKey);
}

console.log("refresh-audit-manifest: todas las pruebas pasan");
