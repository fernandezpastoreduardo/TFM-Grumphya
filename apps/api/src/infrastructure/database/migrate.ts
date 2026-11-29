import { createPostgresPool } from "./postgres-pool";
import { provisionRuntimeDatabaseAccess } from "./provision-runtime-database-access";
import { runMigrations } from "./run-migrations";

async function migrate(): Promise<void> {
  const pool = createPostgresPool();
  try {
    await runMigrations(pool);
    if (process.env.MIGRATIONS_USE_BOOTSTRAP === "true") {
      const runtimeRole = process.env.APP_PGUSER;
      if (!runtimeRole) {
        throw new Error("Application database role is not configured.");
      }
      await provisionRuntimeDatabaseAccess(pool, runtimeRole);
    }
    console.log("Database migrations completed.");
  } catch {
    console.error(
      "Database migration failed. API startup is blocked; inspect the database and migration version, then restore a backup or fix the migration before retrying.",
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void migrate();
