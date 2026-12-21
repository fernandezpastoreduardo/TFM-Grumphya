import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import {
  booleanSignal,
  browserAiSignals,
  browserPrivacySignals,
  browserQualitySignals,
  countSignal,
  MAX_DEPENDENCY_RISKS,
  timingSignal,
} from "./audit-signal-factories.mjs";

const [securityPath, composePath, browserPath, outputPath] =
  process.argv.slice(2);
const REQUIRED_CI_RESULTS = [
  "CI_QUALITY_RESULT",
  "CI_E2E_RESULT",
  "CI_DEPENDENCY_RESULT",
];
function assertRecord(value, label) {
  assert.ok(value && typeof value === "object" && !Array.isArray(value), label);
  return value;
}

async function readJson(path, label) {
  assert.ok(path, `Falta la ruta de ${label}.`);
  return assertRecord(JSON.parse(await readFile(path, "utf8")), label);
}

function gatePassed(name) {
  const value = process.env[name];
  assert.equal(value, "success", `La puerta ${name} no terminó correctamente.`);
  return true;
}

function buildSignals(security, compose, browser) {
  const secretCount = security.secretCount;
  const highRiskCount = security.highRiskCount;
  const criticalRiskCount = security.criticalRiskCount;
  assert.equal(security.trivy?.status, "passed");
  assert.ok(Number.isInteger(secretCount) && secretCount >= 0);
  assert.ok(Number.isInteger(highRiskCount) && highRiskCount >= 0);
  assert.ok(Number.isInteger(criticalRiskCount) && criticalRiskCount >= 0);

  const dependencyRiskCount = highRiskCount + criticalRiskCount;
  const infrastructure = [
    booleanSignal(
      "infrastructure.tls",
      "infrastructure_transport_verified",
      "infrastructure_transport_incomplete",
      compose.tlsTransportVerified === true,
    ),
    booleanSignal(
      "infrastructure.headers",
      "security_headers_verified",
      "security_headers_missing",
      compose.securityHeadersVerified === true,
    ),
    booleanSignal(
      "infrastructure.network",
      "network_surface_allowlisted",
      "network_surface_restricted",
      compose.networkSurfaceRestricted === true,
    ),
  ];
  const deployment = [
    booleanSignal(
      "application.secrets",
      "secrets_not_in_image",
      "secrets_present_in_image",
      secretCount === 0,
    ),
  ];
  const dependencies = [
    countSignal(
      "application.dependencies",
      "dependency_risk_not_observed",
      criticalRiskCount > 0
        ? "critical_dependency_risk_observed"
        : "high_dependency_risk_observed",
      dependencyRiskCount,
      MAX_DEPENDENCY_RISKS,
    ),
  ];
  const authPassed = gatePassed("CI_QUALITY_RESULT");
  const auth = [
    booleanSignal(
      "authentication.authorization",
      "authorization_flow_passed",
      "authorization_flow_failed",
      authPassed,
    ),
  ];
  const e2ePassed = gatePassed("CI_E2E_RESULT");
  gatePassed("CI_DEPENDENCY_RESULT");
  const quality = [
    booleanSignal("quality.e2e", "release_checks", "release_checks", e2ePassed),
    ...browserQualitySignals(browser),
  ];
  const privacy = browserPrivacySignals(browser);
  const ai = browserAiSignals(browser);

  return {
    infrastructure,
    deployment,
    dependencies,
    auth,
    quality,
    privacy,
    ai,
  };
}

const [security, compose, browser] = await Promise.all([
  readJson(securityPath, "resultados de seguridad"),
  readJson(composePath, "pruebas de Compose"),
  readJson(browserPath, "mediciones de navegador"),
]);
assert.ok(outputPath, "Falta la ruta de salida de señales.");
for (const resultName of REQUIRED_CI_RESULTS) gatePassed(resultName);

const signals = buildSignals(security, compose, browser);
await writeFile(outputPath, `${JSON.stringify(signals)}\n`, { mode: 0o600 });
const failed = Object.values(signals)
  .flat()
  .filter((signal) => signal.status === "fail");
const totalSignals = Object.values(signals).reduce(
  (total, resourceSignals) => total + resourceSignals.length,
  0,
);
if (failed.length > 0) {
  process.stderr.write(
    `La release no cumple ${failed.length} señales de auditoría medidas.\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `Evidencias reales de release generadas: ${totalSignals} señales pass.\n`,
  );
}
