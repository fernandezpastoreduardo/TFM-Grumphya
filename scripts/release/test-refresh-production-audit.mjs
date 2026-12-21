import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildSignedRelease,
  generateTestKeys,
  RESOURCES,
} from "./audit-test-fixtures.mjs";
import {
  canonicalJson,
  REFRESH_WINDOW_MS,
  verifyManifestSignature,
} from "./refresh-audit-manifest.mjs";
import {
  productionMeasurements,
  runProductionRefresh,
} from "./refresh-production-audit.mjs";

const NOW = new Date("2026-12-21T12:00:00.000Z");
const PROD = "https://grumphya.com";
const BROWSER_OK = {
  responseTimeMs: 195,
  firstContentfulPaintMs: 478,
  interactionToNextPaintMs: 40,
  criticalAccessibilityViolations: 0,
  firstPartyCookiesOnly: true,
  essentialStorageOnly: true,
  thirdPartyOriginCount: 1,
  thirdPartyOriginsAllowlisted: true,
  privacyChoiceSelected: true,
  privacyPolicyVisible: true,
  aiDisclosureVisible: true,
  noticeAcknowledged: true,
};
const PROBE_OK = {
  infrastructure: [
    {
      criterionId: "infrastructure.tls",
      status: "pass",
      reasonCode: "infrastructure_transport_verified",
      value: 1,
      unit: "boolean",
    },
    {
      criterionId: "infrastructure.headers",
      status: "pass",
      reasonCode: "security_headers_verified",
      value: 1,
      unit: "boolean",
    },
    {
      criterionId: "infrastructure.network",
      status: "pass",
      reasonCode: "network_surface_allowlisted",
      value: 1,
      unit: "boolean",
    },
  ],
  auth: [
    {
      criterionId: "authentication.authorization",
      status: "pass",
      reasonCode: "technical_contract_verified",
      value: 1,
      unit: "boolean",
    },
  ],
};

// Mapeo: cada recurso medido tiene sus señales y `quality` no incluye e2e.
{
  const measurements = productionMeasurements({
    probe: PROBE_OK,
    browser: BROWSER_OK,
  });
  assert.deepEqual(Object.keys(measurements).sort(), [
    "ai",
    "auth",
    "infrastructure",
    "privacy",
    "quality",
  ]);
  assert.ok(
    !measurements.quality.some(
      (signal) => signal.criterionId === "quality.e2e",
    ),
  );
  assert.ok(
    measurements.privacy.some(
      (signal) => signal.criterionId === "privacy.consent",
    ),
  );
  assert.equal(measurements.ai[0].status, "pass");
}

// Una medida de producción que falla se publica como fail, no se oculta.
{
  const measurements = productionMeasurements({
    probe: PROBE_OK,
    browser: { ...BROWSER_OK, aiDisclosureVisible: false },
  });
  assert.equal(measurements.ai[0].status, "fail");
  assert.equal(measurements.ai[0].reasonCode, "ai_disclosure_missing");
}

// Refresco completo de punta a punta con firma verificable.
{
  const workDir = await mkdtemp(join(tmpdir(), "grumphya-refresh-test-"));
  try {
    const keys = generateTestKeys();
    const release = buildSignedRelease(keys);
    const paths = {
      currentManifestPath: join(workDir, "current.json"),
      currentSignaturePath: join(workDir, "current.sig"),
      publicKeyPath: join(workDir, "public.pem"),
      outputManifestPath: join(workDir, "next.json"),
      outputSignaturePath: join(workDir, "next.sig"),
    };
    await writeFile(
      paths.currentManifestPath,
      JSON.stringify(release.manifest),
    );
    await writeFile(paths.currentSignaturePath, release.signature);
    await writeFile(
      paths.publicKeyPath,
      keys.publicKey.export({ type: "spki", format: "pem" }),
    );
    const privatePem = keys.privateKey.export({ type: "pkcs8", format: "pem" });

    const result = await runProductionRefresh({
      ...paths,
      signingKeyPem: privatePem,
      workDir,
      baseUrl: PROD,
      now: NOW,
      probeFn: async () => PROBE_OK,
      collectBrowser: async (outputPath) => {
        await writeFile(outputPath, JSON.stringify(BROWSER_OK));
      },
    });
    assert.equal(result.observedAt, NOW.toISOString());

    const manifest = JSON.parse(
      await readFile(paths.outputManifestPath, "utf8"),
    );
    const signature = (
      await readFile(paths.outputSignaturePath, "utf8")
    ).trim();
    assert.ok(verifyManifestSignature(manifest, signature, keys.publicKey));
    assert.equal(
      Date.parse(manifest.validUntil) - Date.parse(manifest.observedAt),
      REFRESH_WINDOW_MS,
    );
    for (const resource of RESOURCES) {
      const envelope = manifest.audit.envelopes[resource];
      const { attestation, ...unsigned } = envelope;
      assert.ok(
        verifyManifestSignature(
          unsigned,
          attestation.signature,
          keys.publicKey,
        ),
        `firma de ${resource}`,
      );
      assert.equal(envelope.observedAt, NOW.toISOString(), resource);
    }
    assert.equal(
      manifest.deployment.deploymentSha,
      release.manifest.deployment.deploymentSha,
    );
    assert.equal(
      canonicalJson(manifest.audit.envelopes.deployment.evidence.signals),
      canonicalJson(
        release.manifest.audit.envelopes.deployment.evidence.signals,
      ),
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

// Solo se acepta el destino de producción.
{
  await assert.rejects(
    runProductionRefresh({
      currentManifestPath: "x",
      currentSignaturePath: "x",
      publicKeyPath: "x",
      signingKeyPem: "x",
      outputManifestPath: "x",
      outputSignaturePath: "x",
      workDir: tmpdir(),
      baseUrl: "https://example.com",
    }),
    { message: "El refresco solo mide el destino de producción." },
  );
}

console.log("refresh-production-audit: todas las pruebas pasan");
