import { defineConfig } from "vitest/config";

// Specs that share one PostgreSQL test database must not run as parallel files:
// migrations and fixtures race across workers on the same schema.
const usesSharedTestDatabase = Object.keys(process.env).some((key) =>
  key.endsWith("_TEST_DATABASE_URL"),
);

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: !usesSharedTestDatabase,
    env: {
      LOGIN_CHALLENGE_SECRET: "test-login-challenge-secret-0123456789",
    },
    maxWorkers: 2,
    include: ["src/**/*.spec.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.spec.ts"],
      thresholds: {
        statements: 80,
        branches: 75,
        functions: 85,
        lines: 85,
      },
    },
  },
});
