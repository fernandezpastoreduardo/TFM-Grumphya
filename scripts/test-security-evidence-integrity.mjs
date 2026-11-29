import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

const SYNTHETIC_LOG =
  '{"event":"synthetic-security-event","requestId":"00000000-0000-4000-8000-000000000000"}\n';
const TAMPERED_LOG = `${SYNTHETIC_LOG}{"event":"tampered-after-capture"}\n`;

const temporaryDirectory = await mkdtemp(
  join(tmpdir(), `security-evidence-${randomUUID()}-`),
);

try {
  const capturedPath = join(temporaryDirectory, "captured-synthetic.log");
  const manifestPath = join(temporaryDirectory, "captured-synthetic.sha256");
  await writeFile(capturedPath, SYNTHETIC_LOG, { flag: "wx", mode: 0o600 });

  const capturedBytes = await readFile(capturedPath);
  const capturedDigest = createHash("sha256")
    .update(capturedBytes)
    .digest("hex");
  await writeFile(manifestPath, `${capturedDigest}  captured-synthetic.log\n`, {
    flag: "wx",
    mode: 0o600,
  });

  const manifest = await readFile(manifestPath, "utf8");
  assert.equal(manifest, `${capturedDigest}  captured-synthetic.log\n`);
  assert.equal(
    createHash("sha256")
      .update(await readFile(capturedPath))
      .digest("hex"),
    capturedDigest,
    "an unchanged copy must match its capture digest",
  );

  await writeFile(capturedPath, TAMPERED_LOG, { flag: "w", mode: 0o600 });
  assert.notEqual(
    createHash("sha256")
      .update(await readFile(capturedPath))
      .digest("hex"),
    capturedDigest,
    "post-capture alteration must fail digest verification",
  );

  await rm(capturedPath);
  await assert.rejects(readFile(capturedPath), { code: "ENOENT" });
  process.stdout.write(
    "Synthetic evidence integrity checks passed: unchanged, altered, and missing copy.\n",
  );
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
