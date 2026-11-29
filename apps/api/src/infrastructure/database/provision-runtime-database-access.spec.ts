import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { provisionRuntimeDatabaseAccess } from "./provision-runtime-database-access";

describe("runtime database access provisioning", () => {
  it("grants application DML while withholding migration registry access", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ role_name: "postgres" }],
      rowCount: 1,
    });
    const pool = { query } as unknown as Pool;

    await provisionRuntimeDatabaseAccess(pool, "grumphya_runtime");

    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      "SELECT current_user AS role_name",
      'GRANT USAGE ON SCHEMA public TO "grumphya_runtime"',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "grumphya_runtime"',
      'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "grumphya_runtime"',
      'REVOKE ALL ON TABLE public.schema_migrations FROM "grumphya_runtime"',
      'ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "grumphya_runtime"',
      'ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "grumphya_runtime"',
    ]);
  });

  it("rejects role names that could alter the SQL statement", async () => {
    const query = vi.fn();
    const pool = { query } as unknown as Pool;

    await expect(
      provisionRuntimeDatabaseAccess(pool, 'runtime"; DROP SCHEMA public;--'),
    ).rejects.toThrow("Runtime database role name is invalid.");

    expect(query).not.toHaveBeenCalled();
  });
});
