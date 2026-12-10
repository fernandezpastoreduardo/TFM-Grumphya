import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { AnonymousAnalyticsController } from "../anonymous-analytics/anonymous-analytics.controller";
import { AnonymousAnalyticsService } from "../anonymous-analytics/anonymous-analytics.service";
import { AuditController } from "../audit/audit.controller";
import { AuditRequestPolicyGuard } from "../audit/audit-request-policy";
import { AuditService } from "../audit/audit.service";
import { AuditTechnicalAuthGuard } from "../audit/audit-technical-auth";
import { ProcessorInventoryService } from "../audit/processor-inventory.service";
import { PasswordResetController } from "../password-reset/password-reset.controller";
import { PasswordResetService } from "../password-reset/password-reset.service";

const WEB_ORIGIN = "http://127.0.0.1:5173";
const VALID_ANALYTICS_EVENT = {
  event: "page_view",
  page: "precios",
  device: "desktop",
  plan: null,
};

describe("tsx controller dependency injection", () => {
  it("resolves PasswordResetService without emitted decorator metadata", async () => {
    const service = {
      request: vi.fn().mockResolvedValue({ message: "Solicitud recibida." }),
      complete: vi
        .fn()
        .mockResolvedValue({ message: "Contraseña actualizada." }),
    };

    @Module({
      controllers: [PasswordResetController],
      providers: [{ provide: PasswordResetService, useValue: service }],
    })
    class PasswordResetInjectionModule {}

    const application = await NestFactory.createApplicationContext(
      PasswordResetInjectionModule,
      { logger: false },
    );

    try {
      const controller = application.get(PasswordResetController);
      await controller.request({ email: "persona@example.test" });
      expect(service.request).toHaveBeenCalledWith({
        email: "persona@example.test",
      });
    } finally {
      await application.close();
    }
  });

  it("resolves both audit services without emitted decorator metadata", async () => {
    const identity = { jti: "local-test" };
    const service = { read: vi.fn().mockReturnValue({ evidence: true }) };
    const processors = { read: vi.fn() };

    @Module({
      controllers: [AuditController],
      providers: [
        { provide: AuditService, useValue: service },
        { provide: ProcessorInventoryService, useValue: processors },
        {
          provide: AuditTechnicalAuthGuard,
          useValue: { canActivate: () => true },
        },
        {
          provide: AuditRequestPolicyGuard,
          useValue: { canActivate: () => true },
        },
      ],
    })
    class AuditInjectionModule {}

    const application = await NestFactory.createApplicationContext(
      AuditInjectionModule,
      { logger: false },
    );

    try {
      const controller = application.get(AuditController);
      const result = controller.read({
        method: "GET",
        query: {},
        params: { resource: "privacy" },
        auditTechnicalIdentity: identity,
      } as never);

      expect(result).toEqual({ evidence: true });
      expect(service.read).toHaveBeenCalledWith("privacy", identity);
      expect(processors.read).not.toHaveBeenCalled();
    } finally {
      await application.close();
    }
  });

  it("resolves AnonymousAnalyticsService without emitted decorator metadata", async () => {
    const analytics = { record: vi.fn().mockResolvedValue(undefined) };

    @Module({
      controllers: [AnonymousAnalyticsController],
      providers: [{ provide: AnonymousAnalyticsService, useValue: analytics }],
    })
    class AnonymousAnalyticsInjectionModule {}

    const application = await NestFactory.createApplicationContext(
      AnonymousAnalyticsInjectionModule,
      { logger: false },
    );

    try {
      const controller = application.get(AnonymousAnalyticsController);
      await controller.record(
        { headers: { origin: WEB_ORIGIN } } as never,
        VALID_ANALYTICS_EVENT,
      );
      expect(analytics.record).toHaveBeenCalledWith(
        WEB_ORIGIN,
        VALID_ANALYTICS_EVENT,
      );
    } finally {
      await application.close();
    }
  });
});
