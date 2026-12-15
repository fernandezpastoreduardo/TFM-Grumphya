import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

const envFile = new URL("../../.env.docker", import.meta.url);

if (existsSync(envFile)) {
  const fileInfo = lstatSync(envFile);
  if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) {
    throw new Error(".env.docker must be a regular file, not a symlink.");
  }
  const current = readFileSync(envFile, "utf8");
  const variables = new Map(
    current
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
  const runtimePassword =
    variables.get("GRUMPHYA_DB_PASSWORD") ??
    variables.get("PGPASSWORD") ??
    randomBytes(32).toString("base64url");
  const requiredValues = new Map([
    ["GRUMPHYA_DB_PASSWORD", runtimePassword],
    ["PGPASSWORD", runtimePassword],
    ["POSTGRES_ADMIN_PASSWORD", randomBytes(32).toString("base64url")],
    ["ANONYMOUS_IP_HMAC_SECRET", randomBytes(32).toString("base64url")],
    ["ACCESS_TOKEN_SECRET", randomBytes(48).toString("base64url")],
    ["LOGIN_CHALLENGE_SECRET", randomBytes(48).toString("base64url")],
    ["PGHOST", "127.0.0.1"],
    ["PGPORT", "5433"],
    ["PGDATABASE", "grumphya_dev"],
    ["PGUSER", "grumphya_dev"],
  ]);
  const missingValues = [...requiredValues].filter(
    ([key, value]) =>
      !variables.has(key) ||
      (key === "PGPASSWORD" && variables.get(key) !== value),
  );
  if (missingValues.length > 0) {
    appendFileSync(
      envFile,
      `${missingValues.map(([key, value]) => `${key}=${variables.get(key) ?? value}`).join("\n")}\n`,
      { mode: 0o600 },
    );
  }
  chmodSync(envFile, 0o600);
  console.log(
    "Reusing ignored .env.docker; required variables and restrictive permissions are ensured.",
  );
  process.exit(0);
}

const runtimePassword = randomBytes(32).toString("base64url");
const adminPassword = randomBytes(32).toString("base64url");
const ipHmacSecret = randomBytes(32).toString("base64url");
const accessTokenSecret = randomBytes(48).toString("base64url");
const loginChallengeSecret = randomBytes(48).toString("base64url");
const contents = [
  `GRUMPHYA_DB_PASSWORD=${runtimePassword}`,
  `PGPASSWORD=${runtimePassword}`,
  `POSTGRES_ADMIN_PASSWORD=${adminPassword}`,
  `ANONYMOUS_IP_HMAC_SECRET=${ipHmacSecret}`,
  `ACCESS_TOKEN_SECRET=${accessTokenSecret}`,
  `LOGIN_CHALLENGE_SECRET=${loginChallengeSecret}`,
  "PGHOST=127.0.0.1",
  "PGPORT=5433",
  "PGDATABASE=grumphya_dev",
  "PGUSER=grumphya_dev",
  "",
].join("\n");

const fd = openSync(envFile, "wx", 0o600);
try {
  writeFileSync(fd, contents, "utf8");
} finally {
  closeSync(fd);
}

console.log(
  "Created .env.docker with random local secrets (mode 0600); it is ignored by Git.",
);
