import { describe, expect, it, vi } from "vitest";
import { createPostgresPool } from "./postgres-pool";
import { PostgresUserDeleteRepository } from "../../user-delete/postgres-user-delete.repository";
import { PostgresBestUsersRepository } from "../../best-users/postgres-best-users.repository";

const POOL_MAX_CONNECTIONS = 10;

const { poolConstructor } = vi.hoisted(() => ({ poolConstructor: vi.fn() }));
vi.mock("pg", () => ({
  Pool: class MockPool {
    constructor(config: unknown) {
      poolConstructor(config);
    }
  },
}));

describe("shared PostgreSQL pool", () => {
  it("creates exactly one pool per process with an explicit connection cap", () => {
    const first = createPostgresPool();
    const second = createPostgresPool();
    new PostgresUserDeleteRepository();
    new PostgresBestUsersRepository();

    expect(second).toBe(first);
    expect(poolConstructor).toHaveBeenCalledTimes(1);
    expect(poolConstructor).toHaveBeenCalledWith(
      expect.objectContaining({ max: POOL_MAX_CONNECTIONS }),
    );
  });
});
