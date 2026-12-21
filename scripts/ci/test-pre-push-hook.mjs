import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const HOOK_PATH = resolve(".husky/pre-push");
const PRE_COMMIT_HOOK_PATH = resolve(".husky/pre-commit");
const STATIC_QUALITY_COMMAND = "quality:static";
const TEMP_DIRECTORY = await mkdtemp(join(tmpdir(), "grumphya-pre-push-"));
const BIN_DIRECTORY = join(TEMP_DIRECTORY, "bin");
const COMMAND_LOG_PATH = join(TEMP_DIRECTORY, "commands.log");
const REFERENCE_LOG_PATH = join(TEMP_DIRECTORY, "reference.log");
const SONAR_MARKER_PATH = join(TEMP_DIRECTORY, "sonar-ran");
const FAKE_PNPM_PATH = join(BIN_DIRECTORY, "pnpm");
const FAKE_GIT_PATH = join(BIN_DIRECTORY, "git");
const HEAD_SHA = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const MAIN_REMOTE_SHA = execFileSync("git", ["rev-parse", "origin/main"], {
  encoding: "utf8",
}).trim();

const MIGRATIONS_COMMAND = "migrations:check";
const VERIFY_COMMAND = "quality:verify";
const SONAR_COMMAND = "sonar:verify";
const E2E_COMMAND = "test:e2e";
const MAIN_PUSH_COMMANDS = [
  MIGRATIONS_COMMAND,
  VERIFY_COMMAND,
  SONAR_COMMAND,
  E2E_COMMAND,
];
const GUARD_BLOCKED_COMMANDS = [MIGRATIONS_COMMAND];
const DELETION_COMMANDS = [MIGRATIONS_COMMAND];
const ZERO_SHA = "0000000000000000000000000000000000000000";
const FEATURE_DELETION = `refs/heads/feature/example ${ZERO_SHA} refs/heads/feature/example 1111111111111111111111111111111111111111\n`;
const MAIN_PUSH = `refs/heads/new-features ${HEAD_SHA} refs/heads/main ${MAIN_REMOTE_SHA}\n`;

await mkdir(BIN_DIRECTORY);
await writeFile(
  FAKE_PNPM_PATH,
  [
    "#!/usr/bin/env sh",
    'printf "%s\\n" "$*" >> "$PRE_PUSH_COMMAND_LOG"',
    'if [ "$*" = "sonar:verify" ]; then printf "%s\\n" "$SONAR_REFERENCE_SHA" > "$PRE_PUSH_REFERENCE_LOG"; fi',
    'if [ "$*" = "sonar:verify" ]; then touch "$PRE_PUSH_SONAR_MARKER"; fi',
    'if [ "$*" = "quality:verify" ] && [ "${FAIL_VERIFY:-false}" = "true" ]; then exit 23; fi',
    'if [ "$*" = "sonar:verify" ] && [ "${FAIL_SONAR:-false}" = "true" ]; then exit 19; fi',
    'if [ "$*" = "test:e2e" ] && [ "${FAIL_E2E:-false}" = "true" ]; then exit 17; fi',
    "",
  ].join("\n"),
  { mode: 0o755 },
);
await writeFile(
  FAKE_GIT_PATH,
  [
    "#!/usr/bin/env sh",
    'if [ "$1" = "rev-parse" ]; then if [ "${FAKE_HEAD_CHANGED_AFTER_SONAR:-false}" = "true" ] && [ -f "$PRE_PUSH_SONAR_MARKER" ]; then printf "%s\\n" "1111111111111111111111111111111111111111"; else printf "%s\\n" "$PRE_PUSH_HEAD_SHA"; fi; exit 0; fi',
    'if [ "$1" = "cat-file" ]; then [ "${FAIL_REFERENCE_LOOKUP:-false}" != "true" ]; exit $?; fi',
    'if [ "$1" = "merge-base" ]; then [ "${FAIL_ANCESTRY_CHECK:-false}" != "true" ]; exit $?; fi',
    'if [ "$1" = "status" ]; then [ "${FAKE_GIT_DIRTY:-false}" = "true" ] && printf " M tracked-file\\n"; exit 0; fi',
    "exit 2",
    "",
  ].join("\n"),
  { mode: 0o755 },
);

async function runHook(
  pushRefs,
  {
    failSonar = false,
    failE2e = false,
    failVerify = false,
    dirty = false,
    failReferenceLookup = false,
    failAncestryCheck = false,
    headChangedAfterSonar = false,
  } = {},
) {
  await rm(COMMAND_LOG_PATH, { force: true });
  await rm(REFERENCE_LOG_PATH, { force: true });
  await rm(SONAR_MARKER_PATH, { force: true });
  const result = spawnSync("sh", [HOOK_PATH], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${BIN_DIRECTORY}${delimiter}${process.env.PATH ?? ""}`,
      PRE_PUSH_COMMAND_LOG: COMMAND_LOG_PATH,
      PRE_PUSH_REFERENCE_LOG: REFERENCE_LOG_PATH,
      PRE_PUSH_SONAR_MARKER: SONAR_MARKER_PATH,
      PRE_PUSH_HEAD_SHA: HEAD_SHA,
      FAIL_SONAR: String(failSonar),
      FAIL_E2E: String(failE2e),
      FAIL_VERIFY: String(failVerify),
      FAKE_GIT_DIRTY: String(dirty),
      FAIL_REFERENCE_LOOKUP: String(failReferenceLookup),
      FAIL_ANCESTRY_CHECK: String(failAncestryCheck),
      FAKE_HEAD_CHANGED_AFTER_SONAR: String(headChangedAfterSonar),
    },
    input: pushRefs,
  });
  const commands = await readFile(COMMAND_LOG_PATH, "utf8").then((contents) =>
    contents.trim().split("\n").filter(Boolean),
  );
  const sonarReference = await readFile(REFERENCE_LOG_PATH, "utf8")
    .then((contents) => contents.trim())
    .catch(() => undefined);
  return { ...result, commands, sonarReference };
}

try {
  // Rama normal: migraciones y tests/build una vez; sin Sonar ni E2E.
  const featurePush = await runHook(
    "refs/heads/feature/example 1111111111111111111111111111111111111111 refs/heads/feature/example 0000000000000000000000000000000000000000\n",
  );
  assert.equal(featurePush.status, 0);
  assert.deepEqual(featurePush.commands, [MIGRATIONS_COMMAND, VERIFY_COMMAND]);

  // Borrado de rama: solo migraciones, nunca quality:verify.
  const featureDeletion = await runHook(FEATURE_DELETION);
  assert.equal(featureDeletion.status, 0);
  assert.deepEqual(featureDeletion.commands, DELETION_COMMANDS);

  // Fallo de tests/build en rama normal rechaza el push antes de publicar.
  const failedFeatureVerify = await runHook(
    "refs/heads/feature/example 1111111111111111111111111111111111111111 refs/heads/feature/example 0000000000000000000000000000000000000000\n",
    { failVerify: true },
  );
  assert.equal(
    failedFeatureVerify.status,
    23,
    "failing quality:verify must reject a feature push",
  );
  assert.deepEqual(failedFeatureVerify.commands, [
    MIGRATIONS_COMMAND,
    VERIFY_COMMAND,
  ]);

  // Push a main: guardas, quality:verify, Sonar y E2E en ese orden.
  const mainPush = await runHook(MAIN_PUSH);
  assert.equal(mainPush.status, 0);
  assert.equal(mainPush.sonarReference, MAIN_REMOTE_SHA);
  assert.deepEqual(mainPush.commands, MAIN_PUSH_COMMANDS);

  // Borrado de main: solo migraciones.
  const mainDeletion = await runHook(
    "(delete) 0000000000000000000000000000000000000000 refs/heads/main 1111111111111111111111111111111111111111\n",
  );
  assert.equal(mainDeletion.status, 0);
  assert.deepEqual(mainDeletion.commands, DELETION_COMMANDS);

  // Main nuevo sin referencia remota: bloqueado por guarda, sin quality:verify.
  const newMainPush = await runHook(
    `refs/heads/new-features ${HEAD_SHA} refs/heads/main 0000000000000000000000000000000000000000\n`,
  );
  assert.notEqual(newMainPush.status, 0);
  assert.deepEqual(newMainPush.commands, GUARD_BLOCKED_COMMANDS);

  // Mixto: feature + main ejecuta quality:verify una sola vez.
  const mixedPush = await runHook(
    [
      "refs/heads/feature/example 1111111111111111111111111111111111111111 refs/heads/feature/example 0000000000000000000000000000000000000000",
      `refs/heads/new-features ${HEAD_SHA} refs/heads/main ${MAIN_REMOTE_SHA}`,
    ].join("\n") + "\n",
  );
  assert.equal(mixedPush.status, 0);
  assert.deepEqual(mixedPush.commands, MAIN_PUSH_COMMANDS);

  // Main con quality:verify fallido: no llega a Sonar ni a E2E.
  const failedMainVerify = await runHook(MAIN_PUSH, { failVerify: true });
  assert.equal(
    failedMainVerify.status,
    23,
    "failing quality:verify must reject a main push",
  );
  assert.deepEqual(failedMainVerify.commands, [
    MIGRATIONS_COMMAND,
    VERIFY_COMMAND,
  ]);

  // Main con Quality Gate fallido.
  const failedSonar = await runHook(MAIN_PUSH, { failSonar: true });
  assert.equal(
    failedSonar.status,
    19,
    "a failed Quality Gate must reject the push",
  );
  assert.deepEqual(failedSonar.commands, [
    MIGRATIONS_COMMAND,
    VERIFY_COMMAND,
    SONAR_COMMAND,
  ]);

  // HEAD cambia durante Sonar: bloqueado tras el análisis.
  const changedHead = await runHook(MAIN_PUSH, { headChangedAfterSonar: true });
  assert.notEqual(changedHead.status, 0);
  assert.deepEqual(changedHead.commands, [
    MIGRATIONS_COMMAND,
    VERIFY_COMMAND,
    SONAR_COMMAND,
  ]);

  // Árbol sucio: bloqueado por guarda, sin quality:verify.
  const dirtyMainPush = await runHook(MAIN_PUSH, { dirty: true });
  assert.notEqual(dirtyMainPush.status, 0);
  assert.deepEqual(dirtyMainPush.commands, GUARD_BLOCKED_COMMANDS);

  // E2E fallido rechaza el push tras tests, build y Sonar.
  const failedE2e = await runHook(MAIN_PUSH, { failE2e: true });
  assert.equal(
    failedE2e.status,
    17,
    "a failing E2E command must reject the push",
  );
  assert.deepEqual(failedE2e.commands, MAIN_PUSH_COMMANDS);

  // Commit enviado distinto de HEAD: bloqueado por guarda, sin quality:verify.
  const differentCommit = await runHook(
    `refs/heads/new-features 1111111111111111111111111111111111111111 refs/heads/main ${MAIN_REMOTE_SHA}\n`,
  );
  assert.notEqual(
    differentCommit.status,
    0,
    "a main push must analyze the exact commit being pushed",
  );
  assert.deepEqual(differentCommit.commands, GUARD_BLOCKED_COMMANDS);

  // Sin base remota local: bloqueado por guarda, sin quality:verify.
  const missingRemoteBase = await runHook(MAIN_PUSH, {
    failReferenceLookup: true,
  });
  assert.notEqual(missingRemoteBase.status, 0);
  assert.deepEqual(missingRemoteBase.commands, GUARD_BLOCKED_COMMANDS);

  // El candidato no contiene la punta remota de main: bloqueado por guarda.
  const candidateDoesNotIncludeRemoteBase = await runHook(MAIN_PUSH, {
    failAncestryCheck: true,
  });
  assert.notEqual(candidateDoesNotIncludeRemoteBase.status, 0);
  assert.deepEqual(
    candidateDoesNotIncludeRemoteBase.commands,
    GUARD_BLOCKED_COMMANDS,
  );

  // Pre-commit: solo las comprobaciones estáticas; nunca tests, build ni Sonar.
  await rm(COMMAND_LOG_PATH, { force: true });
  const preCommit = spawnSync("sh", [PRE_COMMIT_HOOK_PATH], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${BIN_DIRECTORY}${delimiter}${process.env.PATH ?? ""}`,
      PRE_PUSH_COMMAND_LOG: COMMAND_LOG_PATH,
      PRE_PUSH_REFERENCE_LOG: REFERENCE_LOG_PATH,
      PRE_PUSH_SONAR_MARKER: SONAR_MARKER_PATH,
      PRE_PUSH_HEAD_SHA: HEAD_SHA,
      FAIL_SONAR: "false",
      FAIL_E2E: "false",
      FAIL_VERIFY: "false",
    },
  });
  assert.equal(preCommit.status, 0, preCommit.stderr);
  const preCommitCommands = await readFile(COMMAND_LOG_PATH, "utf8").then(
    (contents) => contents.trim().split("\n").filter(Boolean),
  );
  assert.deepEqual(
    preCommitCommands,
    [STATIC_QUALITY_COMMAND],
    "pre-commit must run only quality:static",
  );

  console.log("pre-push hook policy checks passed");
} finally {
  await rm(TEMP_DIRECTORY, { recursive: true, force: true });
}
