import {
  Controller,
  Get,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Request } from "express";
import { createPostgresPool } from "./infrastructure/database/postgres-pool";

const HEALTH_DATABASE_UNAVAILABLE = "health_database_unavailable";
const HEALTH_PGVECTOR_MISSING = "health_pgvector_missing";
const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
// Health checks share the API pool. Caching the probe bounds database work to
// one query per window, whatever the request rate on this public route.
const HEALTH_PROBE_CACHE_MS = 2_000;

type HealthRequest = Pick<Request, "socket">;
type HealthProbe =
  { ok: true; pgvector: string } | { ok: false; diagnostic: string };

@Controller("health")
export class HealthController {
  private readonly pool = createPostgresPool();
  private cachedProbe?: { expiresAt: number; outcome: Promise<HealthProbe> };

  // Public edge callers (Caddy, internet clients) receive liveness, readiness
  // and the deploy revision: the same SHA is already published in /build.json,
  // and the release checks compare it through the public edge. The pgvector
  // version is a diagnostic and is returned only to direct loopback callers.
  @Get()
  async check(@Req() request?: HealthRequest) {
    const probe = await this.probe(Date.now());
    if (!probe.ok) {
      throw createHealthUnavailableException(probe.diagnostic);
    }
    const publicResult = {
      status: "ok",
      database: "ok",
      revision: process.env.DEPLOY_SHA ?? "local",
    };
    if (!isLoopbackRequest(request)) return publicResult;
    return { ...publicResult, pgvector: probe.pgvector };
  }

  private probe(now: number): Promise<HealthProbe> {
    if (this.cachedProbe && this.cachedProbe.expiresAt > now) {
      return this.cachedProbe.outcome;
    }
    const outcome = this.runProbe();
    this.cachedProbe = { expiresAt: now + HEALTH_PROBE_CACHE_MS, outcome };
    return outcome;
  }

  private async runProbe(): Promise<HealthProbe> {
    let rows: Array<{ version: string }>;
    try {
      ({ rows } = await this.pool.query<{ version: string }>(
        "select extversion as version from pg_extension where extname = 'vector'",
      ));
    } catch {
      return { ok: false, diagnostic: HEALTH_DATABASE_UNAVAILABLE };
    }
    if (!rows[0]) return { ok: false, diagnostic: HEALTH_PGVECTOR_MISSING };
    return { ok: true, pgvector: rows[0].version };
  }
}

function isLoopbackRequest(request: HealthRequest | undefined): boolean {
  const remoteAddress = request?.socket.remoteAddress;
  return remoteAddress !== undefined && LOOPBACK_ADDRESSES.has(remoteAddress);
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
