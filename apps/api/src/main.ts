import "reflect-metadata";
import { readFileSync } from "node:fs";
import { NestExpressApplication } from "@nestjs/platform-express";
import { NestFactory } from "@nestjs/core";
import { Client } from "pg";
import { AppModule } from "./app.module";
import { createSecurityMiddleware } from "./security/security.middleware";
import {
  AbuseProtection,
  resolveLoginChallengeSecret,
} from "./security/abuse-protection.service";
import { assertAuditRuntimeConfiguration } from "./audit/audit-technical-auth";
import { requestCorrelationMiddleware } from "./infrastructure/security-events/request-correlation.middleware";
import { createSecurityResponseEventsMiddleware } from "./infrastructure/security-events/security-response-events.middleware";
import { createSecurityPipelineHeartbeat } from "./infrastructure/security-events/security-pipeline-heartbeat";
import { createDatabaseSecurityEventListener } from "./infrastructure/security-events/database-security-event-listener";
import { emitSecurityEvent } from "./infrastructure/security-events/security-event";
import { resolvePostgresPoolConfig } from "./infrastructure/database/postgres-pool";
import { resolveTrustProxy } from "./infrastructure/http/trust-proxy";

const ACCESS_TOKEN_SECRET_MIN_BYTES = 32;
const SECURITY_PIPELINE_HEARTBEAT_INTERVAL_MS = 30_000;
const DATABASE_SECURITY_LISTENER_FAILURE =
  "DATABASE_SECURITY_EVENT_LISTENER_UNAVAILABLE\n";

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === "production";
  // Fails fast with a clear message: there is no fallback secret for login challenges.
  resolveLoginChallengeSecret(undefined);
  assertAuditRuntimeConfiguration();
  const httpsOptions = isProduction
    ? {
        cert: readRequiredTlsFile("API_TLS_CERT_FILE"),
        key: readRequiredTlsFile("API_TLS_KEY_FILE"),
      }
    : undefined;
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    httpsOptions,
  });
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  const webOrigin = process.env.WEB_ORIGIN;
  if (
    process.env.NODE_ENV === "production" &&
    !process.env.ANONYMOUS_IP_HMAC_SECRET?.trim()
  ) {
    throw new Error(
      "ANONYMOUS_IP_HMAC_SECRET must be configured in production.",
    );
  }
  if (process.env.NODE_ENV === "production" && !webOrigin) {
    throw new Error("WEB_ORIGIN must be configured in production.");
  }
  if (
    Buffer.byteLength(process.env.ACCESS_TOKEN_SECRET ?? "", "utf8") <
    ACCESS_TOKEN_SECRET_MIN_BYTES
  ) {
    throw new Error(
      "ACCESS_TOKEN_SECRET must be configured with at least 32 bytes.",
    );
  }
  const allowedWebOrigin = webOrigin ?? "http://127.0.0.1:5173";
  const parsedWebOrigin = new URL(allowedWebOrigin);
  if (
    parsedWebOrigin.origin !== allowedWebOrigin ||
    (process.env.NODE_ENV === "production" &&
      parsedWebOrigin.protocol !== "https:")
  ) {
    throw new Error(
      "WEB_ORIGIN must be a single valid HTTPS origin in production.",
    );
  }

  app.setGlobalPrefix("api");
  app.set("trust proxy", resolveTrustProxy(process.env.TRUST_PROXY));
  app.enableCors({
    origin: allowedWebOrigin,
    methods: ["GET", "POST", "DELETE"],
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Idempotency-Key",
      "X-Abuse-Challenge",
      "X-Abuse-Proof",
    ],
    maxAge: 600,
    credentials: true,
  });
  app.use(requestCorrelationMiddleware);
  app.use(createSecurityResponseEventsMiddleware());
  app.useBodyParser("json", {
    limit: "8kb",
    type: [
      "application/json",
      "application/csp-report",
      "application/reports+json",
    ],
  });
  app.use(
    createSecurityMiddleware({
      abuseProtection: app.get(AbuseProtection, { strict: false }),
    }),
  );
  const port = Number(process.env.API_PORT ?? 3000);
  const host =
    process.env.API_HOST ??
    (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  await app.listen(port, host);
  const databaseSecurityListener = createDatabaseSecurityEventListener({
    clientFactory: () => new Client(resolvePostgresPoolConfig(process.env)),
    emit: emitSecurityEvent,
    reportFailure: reportDatabaseSecurityListenerFailure,
  });
  void databaseSecurityListener.start();
  const emitPipelineHeartbeat = createSecurityPipelineHeartbeat();
  emitPipelineHeartbeat();
  const heartbeatTimer = setInterval(
    emitPipelineHeartbeat,
    SECURITY_PIPELINE_HEARTBEAT_INTERVAL_MS,
  );
  heartbeatTimer.unref();
  process.once("SIGTERM", () => {
    clearInterval(heartbeatTimer);
    void databaseSecurityListener.stop();
  });
  process.once("SIGINT", () => {
    clearInterval(heartbeatTimer);
    void databaseSecurityListener.stop();
  });
  const protocol = isProduction ? "https" : "http";
  console.log(
    `Grumphya API listening on ${protocol}://${host}:${port}/api/health`,
  );
}

function reportDatabaseSecurityListenerFailure(): void {
  try {
    process.stderr.write(DATABASE_SECURITY_LISTENER_FAILURE);
  } catch {
    // The listener has no safe secondary reporting path.
  }
}

function readRequiredTlsFile(environmentName: string): Buffer {
  const filePath = process.env[environmentName];
  if (!filePath) {
    throw new Error(`${environmentName} must be configured in production.`);
  }
  try {
    return readFileSync(filePath);
  } catch {
    throw new Error(`${environmentName} must point to a readable TLS file.`);
  }
}

void bootstrap();
