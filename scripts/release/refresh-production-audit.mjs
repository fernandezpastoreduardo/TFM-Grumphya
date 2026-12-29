// Orquestador del refresco programado de evidencia de auditoría.
//
// Entrada: el manifiesto vigente firmado (leído del VPS con un comando
// restringido), su firma y la clave pública de release.
// Salida: manifiesto y firma nuevos, listos para escribirse en el VPS.
//
// Mide `infrastructure` y `auth` con la sonda y `quality`, `privacy` y `ai`
// con el navegador contra producción. `deployment` y `dependencies` se conservan
// del release porque el despliegue no ha cambiado (mismos digests).
// `quality.e2e` no se mide aquí porque su resultado solo existe en CI: el
// núcleo del refresco conserva la señal que publicó el release vigente.

import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";
import {
  browserAiSignals,
  browserPrivacySignals,
  browserQualitySignals,
} from "./audit-signal-factories.mjs";
import { probeProductionAudit } from "./probe-production-audit.mjs";
import { refreshAuditManifest } from "./refresh-audit-manifest.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BROWSER_COLLECTOR = resolve(
  REPO_ROOT,
  "apps/web/scripts/collect-audit-browser-evidence.mjs",
);
const PRODUCTION_BASE_URL = "https://grumphya.com";
const COLLECTOR_TIMEOUT_MS = 240_000;

// Traduce las medidas de producción a las seis listas de señales del refresco.
export function productionMeasurements({ probe, browser }) {
  return {
    infrastructure: probe.infrastructure,
    auth: probe.auth,
    quality: browserQualitySignals(browser),
    privacy: browserPrivacySignals(browser),
    ai: browserAiSignals(browser),
  };
}

function runBrowserCollector(outputPath, baseUrl) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [BROWSER_COLLECTOR, outputPath], {
      env: { ...process.env, AUDIT_BASE_URL: baseUrl },
      stdio: "ignore",
    });
    const timer = setTimeout(() => child.kill("SIGTERM"), COLLECTOR_TIMEOUT_MS);
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise();
      else
        reject(
          new Error(`El colector de navegador terminó con código ${code}.`),
        );
    });
  });
}

export async function runProductionRefresh({
  currentManifestPath,
  currentSignaturePath,
  publicKeyPath,
  signingKeyPem,
  outputManifestPath,
  outputSignaturePath,
  workDir,
  baseUrl = PRODUCTION_BASE_URL,
  now = new Date(),
  probeFn = probeProductionAudit,
  collectBrowser = runBrowserCollector,
}) {
  if (baseUrl !== PRODUCTION_BASE_URL)
    throw new Error("El refresco solo mide el destino de producción.");
  const currentManifest = JSON.parse(
    await readFile(currentManifestPath, "utf8"),
  );
  const currentSignature = (
    await readFile(currentSignaturePath, "utf8")
  ).trim();
  const publicKey = createPublicKey(await readFile(publicKeyPath, "utf8"));
  const signingKey = createPrivateKey(signingKeyPem);

  const probe = await probeFn({ baseUrl });
  const browserPath = `${workDir}/browser-evidence.json`;
  await collectBrowser(browserPath, baseUrl);
  const browser = JSON.parse(await readFile(browserPath, "utf8"));

  const { manifest, signature } = refreshAuditManifest({
    manifest: currentManifest,
    currentSignature,
    publicKey,
    measurements: productionMeasurements({ probe, browser }),
    now,
    signingKey,
  });
  await writeFile(outputManifestPath, JSON.stringify(manifest), {
    mode: 0o600,
  });
  await writeFile(outputSignaturePath, signature, { mode: 0o600 });
  return { observedAt: manifest.observedAt, validUntil: manifest.validUntil };
}

async function main() {
  const env = process.env;
  const required = [
    "REFRESH_CURRENT_MANIFEST",
    "REFRESH_CURRENT_SIGNATURE",
    "REFRESH_PUBLIC_KEY",
    "REFRESH_OUTPUT_MANIFEST",
    "REFRESH_OUTPUT_SIGNATURE",
    "REFRESH_WORK_DIR",
    "AUDIT_RELEASE_SIGNING_KEY",
  ];
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0)
    throw new Error(`Faltan variables del refresco: ${missing.join(", ")}.`);
  const result = await runProductionRefresh({
    currentManifestPath: env.REFRESH_CURRENT_MANIFEST,
    currentSignaturePath: env.REFRESH_CURRENT_SIGNATURE,
    publicKeyPath: env.REFRESH_PUBLIC_KEY,
    signingKeyPem: env.AUDIT_RELEASE_SIGNING_KEY,
    outputManifestPath: env.REFRESH_OUTPUT_MANIFEST,
    outputSignaturePath: env.REFRESH_OUTPUT_SIGNATURE,
    workDir: env.REFRESH_WORK_DIR,
  });
  process.stdout.write(
    `Refresco de auditoría generado: observedAt=${result.observedAt} validUntil=${result.validUntil}\n`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    // Sin detalles de medidas, tokens ni claves: solo el motivo acotado.
    process.stderr.write(`Refresco de auditoría fallido: ${error.message}\n`);
    process.exitCode = 1;
  });
}
