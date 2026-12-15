import { ServiceUnavailableException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createPostgresPool, query } = vi.hoisted(() => ({
  createPostgresPool: vi.fn(),
  query: vi.fn(),
}));

vi.mock("./infrastructure/database/postgres-pool", () => ({
  createPostgresPool,
}));

import { HealthController } from "./health.controller";

const PGVECTOR_VERSION = "0.8.0";
const LOOPBACK_REQUEST = { socket: { remoteAddress: "127.0.0.1" } };
const EDGE_REQUEST = { socket: { remoteAddress: "172.31.0.254" } };
const HEALTH_QUERY =
  "select extversion as version from pg_extension where extname = 'vector'";

describe("HealthController", () => {
  const initialDeploySha = process.env.DEPLOY_SHA;

  beforeEach(() => {
    vi.clearAllMocks();
    createPostgresPool.mockReturnValue({ query });
    query.mockResolvedValue({ rows: [{ version: PGVECTOR_VERSION }] });
    delete process.env.DEPLOY_SHA;
  });

  afterEach(() => {
    if (initialDeploySha === undefined) {
      delete process.env.DEPLOY_SHA;
      return;
    }
    process.env.DEPLOY_SHA = initialDeploySha;
  });

  it("returns liveness, readiness and revision to public edge callers", async () => {
    process.env.DEPLOY_SHA = "release-123";
    const controller = new HealthController();

    const body = await controller.check(EDGE_REQUEST as never);

    expect(body).toStrictEqual({
      status: "ok",
      database: "ok",
      revision: "release-123",
    });
    expect(query).toHaveBeenCalledWith(HEALTH_QUERY);
  });

  it("reports status and revision when the request has no socket context", async () => {
    const controller = new HealthController();

    await expect(controller.check()).resolves.toStrictEqual({
      status: "ok",
      database: "ok",
      revision: "local",
    });
  });

  it("reports pgvector and local revision to loopback callers when healthy", async () => {
    const controller = new HealthController();

    await expect(
      controller.check(LOOPBACK_REQUEST as never),
    ).resolves.toStrictEqual({
      status: "ok",
      database: "ok",
      pgvector: PGVECTOR_VERSION,
      revision: "local",
    });
  });

  it("reports the deployment revision to loopback callers when configured", async () => {
    process.env.DEPLOY_SHA = "release-123";
    const controller = new HealthController();

    await expect(
      controller.check(LOOPBACK_REQUEST as never),
    ).resolves.toMatchObject({
      status: "ok",
      revision: "release-123",
    });
  });

  it("reports service unavailable when pgvector is missing", async () => {
    query.mockResolvedValueOnce({ rows: [] });
    const controller = new HealthController();

    await expect(controller.check(EDGE_REQUEST as never)).rejects.toMatchObject(
      {
        constructor: ServiceUnavailableException,
        response: { status: "error", database: "unavailable" },
        status: 503,
        applicationErrorDiagnostic: "health_pgvector_missing",
      },
    );
  });

  it("reports service unavailable when the database query fails", async () => {
    query.mockRejectedValueOnce(new Error("database details"));
    const controller = new HealthController();

    await expect(controller.check(EDGE_REQUEST as never)).rejects.toMatchObject(
      {
        constructor: ServiceUnavailableException,
        response: { status: "error", database: "unavailable" },
        status: 503,
        applicationErrorDiagnostic: "health_database_unavailable",
      },
    );
  });
});
