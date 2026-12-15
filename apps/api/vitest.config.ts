import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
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
