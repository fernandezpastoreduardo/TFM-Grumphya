// Núcleo puro del refresco programado de la evidencia de auditoría.
//
// Reglas:
// - Solo se re-firma un manifiesto cuya firma de release es válida.
// - `deployment` y `dependencies` se re-ventanean con sus señales vigentes (el
//   release no ha cambiado: mismos digests y mismo deploymentSha).
// - `infrastructure`, `auth`, `quality`, `privacy` y `ai` exigen medidas nuevas
//   del entorno de producción. Nunca se reutilizan observaciones antiguas con
//   una fecha nueva: eso sería atestar frescura que no existe.
// - Única excepción en `quality`: `quality.e2e` solo se puede medir en el CI
//   del release. Se conserva tal cual, del sobre vigente y firmado del mismo
//   despliegue. Nunca se crea ni se cambia su estado.

import { createHash, sign, verify } from "node:crypto";

export const RELEASE_KID = "grumphya-release-2026";
export const REFRESH_WINDOW_MS = 24 * 60 * 60 * 1000;
export const CARRIED_RESOURCES = ["deployment", "dependencies"];
export const MEASURED_RESOURCES = [
  "infrastructure",
  "auth",
  "quality",
  "privacy",
  "ai",
];
const ALL_RESOURCES = [...CARRIED_RESOURCES, ...MEASURED_RESOURCES];
// Criterios de un recurso medido que solo publica el CI del release.
const RELEASE_ONLY_CRITERIA = { quality: ["quality.e2e"] };
const SIGNAL_STATUSES = new Set(["pass", "fail", "unknown", "not_applicable"]);

export function canonicalJson(value) {
  if (Array.isArray(value))
    return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, child]) => JSON.stringify(key) + ":" + canonicalJson(child))
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}

export function sampleRefFor(signals) {
  return (
    "sha256:" +
    createHash("sha256").update(canonicalJson(signals), "utf8").digest("hex")
  );
}

export function verifyManifestSignature(manifest, signature, publicKey) {
  return verify(
    null,
    Buffer.from(canonicalJson(manifest), "utf8"),
    publicKey,
    Buffer.from(signature, "base64url"),
  );
}

function assertCurrentManifest(manifest, currentSignature, publicKey) {
  if (
    !manifest ||
    typeof manifest !== "object" ||
    manifest.environment !== "production" ||
    !manifest.deployment ||
    typeof manifest.deploymentDigest !== "string" ||
    !manifest.audit?.envelopes
  )
    throw new Error("El manifiesto vigente no tiene la forma esperada.");
  if (!verifyManifestSignature(manifest, currentSignature, publicKey))
    throw new Error("La firma del manifiesto vigente no es válida.");
  for (const resource of ALL_RESOURCES) {
    const envelope = manifest.audit.envelopes[resource];
    if (
      !envelope?.evidence?.signals ||
      envelope.deploymentDigest !== manifest.deploymentDigest
    )
      throw new Error(`El sobre de ${resource} no es reutilizable.`);
  }
}

function assertMeasurements(measurements) {
  for (const resource of MEASURED_RESOURCES) {
    const signals = measurements?.[resource];
    if (
      !Array.isArray(signals) ||
      signals.length === 0 ||
      signals.some(
        (signal) =>
          !signal ||
          typeof signal !== "object" ||
          typeof signal.criterionId !== "string" ||
          !SIGNAL_STATUSES.has(signal.status),
      )
    )
      throw new Error(`Falta una medida válida y nueva de ${resource}.`);
  }
}

function envelopeFor(manifestWindow, resource, signals, deploymentDigest, key) {
  const { observedAt, validUntil } = manifestWindow;
  const unsigned = {
    schemaVersion: "beta-d-0.2",
    observedAt,
    validUntil,
    environment: "production",
    deploymentDigest,
    cardinality: 1,
    evidence: { observedAt, sampleRef: sampleRefFor(signals), signals },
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

// Señales a publicar de un recurso: las del release se copian del sobre vigente
// y el resto procede de la medida nueva.
function signalsFor(resource, currentSignals, measurements) {
  if (CARRIED_RESOURCES.includes(resource)) return currentSignals;
  const releaseOnly = RELEASE_ONLY_CRITERIA[resource] ?? [];
  const isReleaseOnly = (signal) => releaseOnly.includes(signal.criterionId);
  return [
    ...currentSignals.filter(isReleaseOnly),
    ...measurements[resource].filter((signal) => !isReleaseOnly(signal)),
  ];
}

// Devuelve { manifest, signature } listos para el escritor interno.
export function refreshAuditManifest({
  manifest,
  currentSignature,
  publicKey,
  measurements,
  now,
  signingKey,
}) {
  assertCurrentManifest(manifest, currentSignature, publicKey);
  assertMeasurements(measurements);

  const observedAt = now.toISOString();
  const validUntil = new Date(now.getTime() + REFRESH_WINDOW_MS).toISOString();
  const window = { observedAt, validUntil };
  const next = structuredClone(manifest);
  next.observedAt = observedAt;
  next.validUntil = validUntil;

  for (const resource of ALL_RESOURCES) {
    const signals = signalsFor(
      resource,
      manifest.audit.envelopes[resource].evidence.signals,
      measurements,
    );
    next.audit.envelopes[resource] = envelopeFor(
      window,
      resource,
      signals,
      manifest.deploymentDigest,
      signingKey,
    );
  }

  const signature = sign(
    null,
    Buffer.from(canonicalJson(next), "utf8"),
    signingKey,
  ).toString("base64url");
  return { manifest: next, signature };
}
