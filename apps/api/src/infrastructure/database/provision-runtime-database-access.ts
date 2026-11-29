import type { Pool } from "pg";

const ROLE_NAME_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/u;

export async function provisionRuntimeDatabaseAccess(
  pool: Pool,
  roleName: string,
): Promise<void> {
  if (!ROLE_NAME_PATTERN.test(roleName)) {
    throw new Error("Runtime database role name is invalid.");
  }

  const quotedRoleName = `"${roleName}"`;
  const ownerResult = await pool.query<{ role_name: string }>(
    "SELECT current_user AS role_name",
  );
  const ownerName = ownerResult.rows[0]?.role_name;
  if (typeof ownerName !== "string" || !ROLE_NAME_PATTERN.test(ownerName)) {
    throw new Error("Database migration owner role is invalid.");
  }
  const quotedOwnerName = `"${ownerName}"`;

  await pool.query(`GRANT USAGE ON SCHEMA public TO ${quotedRoleName}`);
  await pool.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${quotedRoleName}`,
  );
  await pool.query(
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quotedRoleName}`,
  );
  await pool.query(
    `REVOKE ALL ON TABLE public.schema_migrations FROM ${quotedRoleName}`,
  );
  await pool.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${quotedOwnerName} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${quotedRoleName}`,
  );
  await pool.query(
    `ALTER DEFAULT PRIVILEGES FOR ROLE ${quotedOwnerName} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${quotedRoleName}`,
  );
}
