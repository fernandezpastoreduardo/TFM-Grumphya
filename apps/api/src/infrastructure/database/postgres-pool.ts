import { Pool, type PoolConfig } from "pg";
import { readFileSync } from "node:fs";

const POSTGRES_CONNECTION_TIMEOUT_MS = 2_000;
const POSTGRES_POOL_MAX_CONNECTIONS = 10;
const DEFAULT_POSTGRES_APPLICATION_NAME = "grumphya-api";
const POSTGRES_APPLICATION_NAME_PATTERN = /^grumphya-[a-z0-9-]{1,48}$/u;

export function resolvePostgresSslConfig(
  environment: NodeJS.ProcessEnv = process.env,
): { rejectUnauthorized: true; ca: Buffer } | undefined {
  if (environment.NODE_ENV !== "production") return undefined;

  const mode = environment.PGSSL_MODE ?? "verify-full";
  if (mode !== "verify-full") {
    throw new Error("PGSSL_MODE must be 'verify-full' in production.");
  }

  const caFile = environment.PGSSL_CA_FILE;
  if (!caFile) {
    throw new Error("PGSSL_CA_FILE must be configured in production.");
  }
  try {
    return { rejectUnauthorized: true, ca: readFileSync(caFile) };
  } catch {
    throw new Error("PGSSL_CA_FILE must point to a readable CA certificate.");
  }
}

let sharedPool: Pool | undefined;

/**
 * Returns the single PostgreSQL pool of this process, creating it on first use.
 * Every repository and service shares it, so connections are capped at
 * POSTGRES_POOL_MAX_CONNECTIONS per process instead of one pool per repository.
 */
export function createPostgresPool(): Pool {
  sharedPool ??= new Pool({
    ...resolvePostgresPoolConfig(process.env),
    max: POSTGRES_POOL_MAX_CONNECTIONS,
  });
  return sharedPool;
}

export function resolvePostgresPoolConfig(
  environment: NodeJS.ProcessEnv,
): PoolConfig {
  const host = environment.PGHOST ?? "/tmp";
  const applicationName = resolvePostgresApplicationName(environment.PGAPPNAME);
  return {
    host,
    port: Number(environment.PGPORT ?? 5432),
    database: environment.PGDATABASE ?? "grumphya_dev",
    user: environment.PGUSER ?? environment.USER,
    password: environment.PGPASSWORD,
    application_name: applicationName,
    ssl: resolvePostgresSslConfig(environment),
    connectionTimeoutMillis: POSTGRES_CONNECTION_TIMEOUT_MS,
  };
}

function resolvePostgresApplicationName(
  applicationName: string | undefined,
): string {
  if (
    applicationName &&
    POSTGRES_APPLICATION_NAME_PATTERN.test(applicationName)
  ) {
    return applicationName;
  }
  return DEFAULT_POSTGRES_APPLICATION_NAME;
}
