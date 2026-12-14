import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { createPostgresPool } from "./infrastructure/database/postgres-pool";

const HEALTH_DATABASE_UNAVAILABLE = "health_database_unavailable";
const HEALTH_PGVECTOR_MISSING = "health_pgvector_missing";

@Controller("health")
export class HealthController {
  private readonly pool = createPostgresPool();

  @Get()
  async check() {
    let rows: Array<{ version: string }>;
    try {
      ({ rows } = await this.pool.query<{ version: string }>(
        "select extversion as version from pg_extension where extname = 'vector'",
      ));
    } catch {
      throw createHealthUnavailableException(HEALTH_DATABASE_UNAVAILABLE);
    }
    if (!rows[0]) {
      throw createHealthUnavailableException(HEALTH_PGVECTOR_MISSING);
    }
    return {
      status: "ok",
      database: "ok",
      pgvector: rows[0].version,
      revision: process.env.DEPLOY_SHA ?? "local",
    };
  }
}

function createHealthUnavailableException(diagnostic: string) {
  return Object.assign(
    new ServiceUnavailableException({
      status: "error",
      database: "unavailable",
    }),
    { applicationErrorDiagnostic: diagnostic },
  );
}
