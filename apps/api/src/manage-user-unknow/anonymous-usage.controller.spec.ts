import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Module } from "@nestjs/common";
import type { Response } from "express";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AnonymousProfileRateLimitException,
  type AnonymousUsageService,
} from "./anonymous-usage.service";
import { AnonymousUsageController } from "./anonymous-usage.controller";
import type { PlanUsageService } from "../register-with-plan/plan-usage.service";
import { PlanUsageService as PlanUsageServiceToken } from "../register-with-plan/plan-usage.service";
import { AnonymousUsageService as AnonymousUsageServiceToken } from "./anonymous-usage.service";
import { OptionalAccessTokenGuard } from "../infrastructure/auth/optional-access-token.guard";
import {
  PendingEmailVerificationGuard,
  PendingEmailVerificationService,
} from "../infrastructure/auth/pending-email-verification";
import { ACCESS_TOKEN_SESSION_LOOKUP } from "../infrastructure/auth/access-token-session.lookup";
import { issueAccessToken } from "../infrastructure/auth/access-token";
import {
  ROAST_REPLY_PORT,
  type RoastReplyPort,
} from "../roast/roast-reply.port";

const ROAST_MESSAGE = "Grumphya, hoy has venido especialmente inspirada.";
const IDEMPOTENCY_KEY = "d54e74e8-4d23-46d4-9944-0b39bcda0914";
const UPPERCASE_IDEMPOTENCY_KEY = IDEMPOTENCY_KEY.toUpperCase();
const IDEMPOTENCY_HASH = createHash("sha256")
  .update(IDEMPOTENCY_KEY)
  .digest("hex");
const RESERVED = {
  state: "reserved" as const,
  usage: {
    ideas: { limit: 3 as const, used: 0, remaining: 3 },
    roasts: { limit: 3 as const, used: 1, remaining: 2 },
  },
};
const REPLY =
  "He recibido tu mensaje. Mi respuesta definitiva todavía está de vacaciones.";
const AUTHENTICATED_USER_ID = "123e4567-e89b-42d3-a456-426614174000";
const PREVIOUS_ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET;
const RESPONSE = { cookie: vi.fn(), setHeader: vi.fn() } as unknown as Response;

async function startAuthenticatedRoastHttpApplication(
  usage: AnonymousUsageService,
  planUsage: PlanUsageService,
): Promise<NestExpressApplication> {
  @Module({
    controllers: [AnonymousUsageController],
    providers: [
      { provide: AnonymousUsageServiceToken, useValue: usage },
      { provide: PlanUsageServiceToken, useValue: planUsage },
      {
        provide: ROAST_REPLY_PORT,
        useValue: { reply: vi.fn().mockResolvedValue(REPLY) },
      },
      OptionalAccessTokenGuard,
      PendingEmailVerificationGuard,
      {
        provide: PendingEmailVerificationService,
        useValue: { isPending: async () => false },
      },
      {
        provide: ACCESS_TOKEN_SESSION_LOOKUP,
        useValue: { isActive: async () => true },
      },
    ],
  })
  class AuthenticatedRoastTestingModule {}

  const application = await NestFactory.create<NestExpressApplication>(
    AuthenticatedRoastTestingModule,
    { logger: false },
  );
  application.setGlobalPrefix("api");
  await application.listen(0, "127.0.0.1");
  return application;
}

afterEach(() => {
  if (PREVIOUS_ACCESS_TOKEN_SECRET === undefined)
    delete process.env.ACCESS_TOKEN_SECRET;
  else process.env.ACCESS_TOKEN_SECRET = PREVIOUS_ACCESS_TOKEN_SECRET;
});

function createController(
  planUsageMock?: PlanUsageService,
  roastReply: RoastReplyPort = { reply: vi.fn().mockResolvedValue(REPLY) },
) {
  const usage = {
    readUsage: vi.fn().mockResolvedValue(RESERVED.usage),
    reserve: vi.fn().mockResolvedValue(RESERVED),
    commit: vi.fn().mockResolvedValue(RESERVED.usage),
    release: vi.fn().mockResolvedValue(undefined),
  } as unknown as AnonymousUsageService & {
    readUsage: ReturnType<typeof vi.fn>;
    reserve: ReturnType<typeof vi.fn>;
    commit: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };
  return {
    controller: new AnonymousUsageController(usage, planUsageMock, roastReply),
    usage,
  };
}

describe("AnonymousUsageController roast endpoint", () => {
  it("rejects a roast before reserving usage while email verification is pending", async () => {
    const usage = {
      readUsage: vi.fn(),
      reserve: vi.fn(),
      commit: vi.fn(),
      release: vi.fn(),
    } as unknown as AnonymousUsageService & {
      reserve: ReturnType<typeof vi.fn>;
    };
    const planUsage = {
      reserveIfPlanActive: vi.fn(),
    } as unknown as PlanUsageService;
    const application = await startAuthenticatedRoastHttpApplication(
      usage,
      planUsage,
    );
    const pending = application.get(PendingEmailVerificationService);
    const pendingSpy = vi.spyOn(pending, "isPending").mockResolvedValue(true);
    try {
      const response = await fetch(
        new URL("/api/roast", await application.getUrl()),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": IDEMPOTENCY_KEY,
          },
          body: JSON.stringify({ message: ROAST_MESSAGE }),
        },
      );
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        code: "EMAIL_VERIFICATION_REQUIRED",
      });
      expect(usage.reserve).not.toHaveBeenCalled();
    } finally {
      pendingSpy.mockRestore();
      await application.close();
    }
  });

  it("reads the quota of a visitor with a cookie without creating or refreshing a profile", async () => {
    const { controller, usage } = createController();
    const request = {
      headers: { cookie: `other=value; grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(controller.readUsage(request)).resolves.toEqual(
      RESERVED.usage,
    );

    expect(usage.readUsage).toHaveBeenCalledWith("a".repeat(43));
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("answers a cookie-less quota read from the read path only, so no profile is created", async () => {
    const { controller, usage } = createController();
    const request = { headers: {}, ip: "192.0.2.25" } as never;

    await expect(controller.readUsage(request)).resolves.toEqual(
      RESERVED.usage,
    );
    await expect(controller.readUsageFromPost(request, {})).resolves.toEqual(
      RESERVED.usage,
    );

    expect(usage.readUsage).toHaveBeenNthCalledWith(1, undefined);
    expect(usage.readUsage).toHaveBeenNthCalledWith(2, undefined);
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("rejects unexpected data on the quota read before touching usage", async () => {
    const { controller, usage } = createController();
    const request = { headers: {}, ip: "192.0.2.25" } as never;

    await expect(
      controller.readUsageFromPost(request, { used: 3 }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(usage.readUsage).not.toHaveBeenCalled();
  });

  it("sets the profile cookie only when a roast lazily issues a profile", async () => {
    const { controller, usage } = createController();
    const issuedToken = "b".repeat(43);
    usage.reserve.mockImplementationOnce(
      async (visitor: { issuedToken?: string }) => {
        visitor.issuedToken = issuedToken;
        return RESERVED;
      },
    );
    const request = { headers: {}, ip: "192.0.2.25" } as never;
    const response = {
      cookie: vi.fn(),
      setHeader: vi.fn(),
    } as unknown as Response;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        response,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(response.cookie).toHaveBeenCalledWith(
      "grumphya_anon",
      issuedToken,
      expect.objectContaining({
        httpOnly: true,
        sameSite: "strict",
        path: "/api",
      }),
    );
  });

  it("sets Retry-After when a lazily issued profile is rate limited, without a cookie", async () => {
    const { controller, usage } = createController();
    const retryAfterSeconds = 90;
    const rateLimitError = new AnonymousProfileRateLimitException(
      retryAfterSeconds,
    );
    usage.reserve.mockRejectedValueOnce(rateLimitError);
    const request = { headers: {}, ip: "192.0.2.25" } as never;
    const response = {
      cookie: vi.fn(),
      setHeader: vi.fn(),
    } as unknown as Response;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        response,
      ),
    ).rejects.toBe(rateLimitError);

    expect(usage.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        cookieToken: undefined,
        clientIp: "192.0.2.25",
      }),
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      "Retry-After",
      String(retryAfterSeconds),
    );
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it("does not add Retry-After to unrelated reservation errors", async () => {
    const { controller, usage } = createController();
    const unexpectedError = new Error("profile store unavailable");
    usage.reserve.mockRejectedValueOnce(unexpectedError);
    const request = {
      headers: {},
      socket: { remoteAddress: "192.0.2.26" },
    } as never;
    const response = {
      cookie: vi.fn(),
      setHeader: vi.fn(),
    } as unknown as Response;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        response,
      ),
    ).rejects.toBe(unexpectedError);

    expect(response.setHeader).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it("validates the bounded text and reserves and commits a server-side use", async () => {
    const { controller, usage } = createController();
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });
    expect(usage.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(usage.commit).toHaveBeenCalledWith(
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      { reply: REPLY },
    );
  });

  it("returns a cached idempotent response without consuming another use", async () => {
    const { controller, usage } = createController();
    usage.reserve.mockResolvedValue({
      state: "cached",
      response: { reply: REPLY },
      usage: RESERVED.usage,
    });
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });
    expect(usage.commit).not.toHaveBeenCalled();
  });

  it("replays a guest roast when the idempotency UUID casing changes", async () => {
    const { controller, usage } = createController();
    usage.reserve.mockResolvedValueOnce(RESERVED).mockResolvedValueOnce({
      state: "cached",
      response: { reply: REPLY },
      usage: RESERVED.usage,
    });
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });
    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        UPPERCASE_IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(usage.reserve).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      IDEMPOTENCY_HASH,
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(usage.reserve).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      IDEMPOTENCY_HASH,
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(usage.commit).toHaveBeenCalledOnce();
  });

  it("rejects extra fields and oversized messages before reserving a use", async () => {
    const { controller, usage } = createController();
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE, count: 3 },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(
        request,
        { message: "x".repeat(401) },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("rejects non-object messages, control characters and invalid idempotency keys", async () => {
    const { controller, usage } = createController();
    const request = { headers: {} } as never;

    await expect(
      controller.roast(request, null, IDEMPOTENCY_KEY, RESPONSE),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(request, [], IDEMPOTENCY_KEY, RESPONSE),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(request, { message: "   " }, IDEMPOTENCY_KEY, RESPONSE),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(
        request,
        { message: "Hola\u0000" },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        undefined,
        RESPONSE,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        "not-a-uuid",
        RESPONSE,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("allows line breaks in a roast message and trims its outer whitespace", async () => {
    const roastReply = { reply: vi.fn().mockResolvedValue(REPLY) };
    const { controller, usage } = createController(undefined, roastReply);
    const request = { headers: {} } as never;
    const message = "  Primera línea\nSegunda línea\t  ";

    await expect(
      controller.roast(request, { message }, IDEMPOTENCY_KEY, RESPONSE),
    ).resolves.toEqual({ reply: REPLY });

    expect(roastReply.reply).toHaveBeenCalledWith(
      "Primera línea\nSegunda línea",
      undefined,
    );
    expect(usage.reserve).toHaveBeenCalledOnce();
  });

  it("returns a generic unavailable response when the roast provider is missing", async () => {
    const usage = {
      readUsage: vi.fn(),
      reserve: vi.fn(),
      commit: vi.fn(),
      release: vi.fn(),
    } as unknown as AnonymousUsageService;
    const controller = new AnonymousUsageController(
      usage,
      undefined,
      undefined,
    );
    const request = { headers: {} } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toMatchObject({
      status: 503,
      response: {
        code: "ROAST_REPLY_UNAVAILABLE",
        message: "No se ha podido preparar la respuesta ahora.",
      },
    });
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("returns a generic unavailable response when an authenticated user has no plan usage service", async () => {
    const { controller, usage } = createController(undefined);
    const request = {
      headers: {},
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toMatchObject({
      status: 503,
      response: {
        code: "PLAN_USAGE_UNAVAILABLE",
        message: "No se ha podido comprobar el uso de tu plan ahora.",
      },
    });
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("releases an authenticated plan reservation when roast generation fails", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue({ state: "reserved" }),
      commit: vi.fn(),
      release: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
    };
    const roastReply = {
      reply: vi.fn().mockRejectedValue(new Error("OpenAI request failed.")),
    };
    const { controller, usage } = createController(planUsage, roastReply);
    const request = {
      headers: {},
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toMatchObject({
      status: 503,
      response: { code: "ROAST_REPLY_UNAVAILABLE" },
    });

    expect(planUsage.release).toHaveBeenCalledWith(
      AUTHENTICATED_USER_ID,
      "roasts",
      IDEMPOTENCY_HASH,
    );
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("propagates authenticated persistence errors after releasing the plan reservation", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue({ state: "reserved" }),
      commit: vi.fn(),
      release: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
    };
    const persistenceError = new Error("plan store unavailable");
    const roastReply = {
      reply: vi.fn().mockResolvedValue(REPLY),
    };
    planUsage.commit.mockRejectedValue(persistenceError);
    const { controller } = createController(planUsage, roastReply);
    const request = {
      headers: {},
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toBe(persistenceError);

    expect(planUsage.release).toHaveBeenCalledWith(
      AUTHENTICATED_USER_ID,
      "roasts",
      IDEMPOTENCY_HASH,
    );
  });

  it("releases a reservation when storing the roast response fails", async () => {
    const { controller, usage } = createController();
    usage.commit.mockRejectedValue(new Error("database unavailable"));
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toThrow("database unavailable");
    expect(usage.release).toHaveBeenCalledWith(
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
  });

  it("releases a reservation and returns a generic unavailable response when roast generation fails", async () => {
    const roastReply = {
      reply: vi
        .fn()
        .mockRejectedValue(new Error("OpenAI roast request failed.")),
    };
    const { controller, usage } = createController(undefined, roastReply);
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toMatchObject({
      status: 503,
      response: {
        code: "ROAST_REPLY_UNAVAILABLE",
        message: "No se ha podido preparar la respuesta ahora.",
      },
    });
    expect(usage.commit).not.toHaveBeenCalled();
    expect(usage.release).toHaveBeenCalledOnce();
  });

  it("uses the Faltón plan quota for an authenticated roast and skips the guest counter", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue({ state: "reserved" }),
      commit: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
    };
    const { controller, usage } = createController(planUsage);
    const request = {
      headers: {},
      user: { userId: "123e4567-e89b-42d3-a456-426614174000" },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(planUsage.reserveIfPlanActive).toHaveBeenCalledWith(
      "123e4567-e89b-42d3-a456-426614174000",
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(planUsage.commit).toHaveBeenCalledWith(
      "123e4567-e89b-42d3-a456-426614174000",
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      { reply: REPLY },
    );
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("uses the browser free roast quota when an authenticated user has no active Faltón plan", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue(null),
      commit: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      recordHistoricalRoastMessage: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
      recordHistoricalRoastMessage: ReturnType<typeof vi.fn>;
    };
    const { controller, usage } = createController(planUsage);
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(usage.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      expect.stringMatching(/^[a-f0-9]{64}$/u),
      expect.stringMatching(/^[a-f0-9]{64}$/u),
    );
    expect(usage.commit).toHaveBeenCalledOnce();
    expect(planUsage.commit).not.toHaveBeenCalled();
    expect(planUsage.recordHistoricalRoastMessage).toHaveBeenCalledWith(
      AUTHENTICATED_USER_ID,
      IDEMPOTENCY_HASH,
    );
  });

  it("does not record anonymous browser roasts in a user ranking", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn(),
      recordHistoricalRoastMessage: vi.fn(),
    } as unknown as PlanUsageService & {
      recordHistoricalRoastMessage: ReturnType<typeof vi.fn>;
    };
    const { controller } = createController(planUsage);
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
    } as never;

    await controller.roast(
      request,
      { message: ROAST_MESSAGE },
      IDEMPOTENCY_KEY,
      RESPONSE,
    );

    expect(planUsage.recordHistoricalRoastMessage).not.toHaveBeenCalled();
  });

  it("retries historical ranking persistence for a cached free roast", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue(null),
      recordHistoricalRoastMessage: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      recordHistoricalRoastMessage: ReturnType<typeof vi.fn>;
    };
    const { controller, usage } = createController(planUsage);
    usage.reserve.mockResolvedValue({
      state: "cached",
      response: { reply: REPLY },
      usage: RESERVED.usage,
    });
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(usage.commit).not.toHaveBeenCalled();
    expect(planUsage.recordHistoricalRoastMessage).toHaveBeenCalledWith(
      AUTHENTICATED_USER_ID,
      IDEMPOTENCY_HASH,
    );
  });

  it("replays a committed free roast and retries ranking persistence after a failure", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue(null),
      recordHistoricalRoastMessage: vi
        .fn()
        .mockRejectedValueOnce(new Error("ranking store unavailable"))
        .mockResolvedValueOnce(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      recordHistoricalRoastMessage: ReturnType<typeof vi.fn>;
    };
    const { controller, usage } = createController(planUsage);
    usage.reserve.mockResolvedValueOnce(RESERVED).mockResolvedValueOnce({
      state: "cached",
      response: { reply: REPLY },
      usage: RESERVED.usage,
    });
    const request = {
      headers: { cookie: `grumphya_anon=${"a".repeat(43)}` },
      user: { userId: AUTHENTICATED_USER_ID },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).rejects.toThrow("ranking store unavailable");
    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });

    expect(usage.commit).toHaveBeenCalledOnce();
    expect(usage.release).toHaveBeenCalledWith(
      expect.objectContaining({ cookieToken: "a".repeat(43) }),
      "roasts",
      IDEMPOTENCY_HASH,
    );
    expect(planUsage.recordHistoricalRoastMessage).toHaveBeenCalledTimes(2);
  });

  it("returns the cached authenticated roast response without a second commit", async () => {
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue({
        state: "cached",
        response: { reply: REPLY },
      }),
      commit: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
    };
    const { controller, usage } = createController(planUsage);
    const request = {
      headers: {},
      user: { userId: "123e4567-e89b-42d3-a456-426614174000" },
    } as never;

    await expect(
      controller.roast(
        request,
        { message: ROAST_MESSAGE },
        IDEMPOTENCY_KEY,
        RESPONSE,
      ),
    ).resolves.toEqual({ reply: REPLY });
    expect(planUsage.commit).not.toHaveBeenCalled();
    expect(usage.reserve).not.toHaveBeenCalled();
  });

  it("routes authenticated HTTP roast requests through Faltón quota", async () => {
    process.env.ACCESS_TOKEN_SECRET =
      "authenticated-roast-http-secret-min-32-bytes";
    const usage = {
      readUsage: vi.fn(),
      reserve: vi.fn(),
      commit: vi.fn(),
      release: vi.fn(),
    } as unknown as AnonymousUsageService;
    const planUsage = {
      reserveIfPlanActive: vi.fn().mockResolvedValue({ state: "reserved" }),
      commit: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      recordHistoricalRoastMessage: vi.fn().mockResolvedValue(undefined),
    } as unknown as PlanUsageService & {
      reserveIfPlanActive: ReturnType<typeof vi.fn>;
      commit: ReturnType<typeof vi.fn>;
      release: ReturnType<typeof vi.fn>;
      recordHistoricalRoastMessage: ReturnType<typeof vi.fn>;
    };
    const application = await startAuthenticatedRoastHttpApplication(
      usage,
      planUsage,
    );

    try {
      const response = await fetch(
        new URL("/api/roast", await application.getUrl()),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": IDEMPOTENCY_KEY,
            Authorization: `Bearer ${issueAccessToken(AUTHENTICATED_USER_ID).token}`,
          },
          body: JSON.stringify({ message: ROAST_MESSAGE }),
        },
      );

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ reply: REPLY });
      expect(planUsage.reserveIfPlanActive).toHaveBeenCalledWith(
        AUTHENTICATED_USER_ID,
        "roasts",
        expect.stringMatching(/^[a-f0-9]{64}$/u),
        expect.stringMatching(/^[a-f0-9]{64}$/u),
      );
      expect(planUsage.commit).toHaveBeenCalledOnce();
      expect(planUsage.recordHistoricalRoastMessage).not.toHaveBeenCalled();
      expect(usage.reserve).not.toHaveBeenCalled();
    } finally {
      await application.close();
    }
  });
});
