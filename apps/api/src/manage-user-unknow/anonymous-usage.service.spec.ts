import { UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type {
  AnonymousUsageRepository,
  AnonymousVisitor,
} from "./anonymous-usage.models";
import {
  AnonymousProfileRateLimitException,
  AnonymousUsageService,
  createAnonymousVisitor,
} from "./anonymous-usage.service";
import { AnonymousIpLimitError } from "./postgres-anonymous-usage.repository";

const IP_HMAC_SECRET = "test-only-anonymous-ip-key";
const COOKIE_TOKEN = "a".repeat(43);
const CLIENT_IP = "192.0.2.15";
const IDEMPOTENCY_HASH = "b".repeat(64);
const REQUEST_HASH = "c".repeat(64);
const RESPONSE_BODY = { status: "RECHAZADA", score: 2.5 };
const HASH_PATTERN = /^[a-f0-9]{64}$/u;
const VISITOR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const VISITOR_NOT_FOUND = "ANONYMOUS_VISITOR_NOT_FOUND";
const UNUSED_STATE = {
  ideas: { limit: 3 as const, used: 0, remaining: 3 },
  roasts: { limit: 3 as const, used: 0, remaining: 3 },
};

function createRepository() {
  return {
    initialize: vi.fn().mockResolvedValue(true),
    getUsage: vi.fn().mockResolvedValue(UNUSED_STATE),
    reserve: vi
      .fn()
      .mockResolvedValue({ state: "reserved", usage: UNUSED_STATE }),
    commit: vi.fn().mockResolvedValue(UNUSED_STATE),
    release: vi.fn().mockResolvedValue(undefined),
  } as unknown as AnonymousUsageRepository & {
    initialize: ReturnType<typeof vi.fn>;
    getUsage: ReturnType<typeof vi.fn>;
    reserve: ReturnType<typeof vi.fn>;
    commit: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
  };
}

function visitorWithCookie(
  cookieToken: unknown = COOKIE_TOKEN,
): AnonymousVisitor {
  return createAnonymousVisitor(cookieToken, CLIENT_IP);
}

describe("AnonymousUsageService read path", () => {
  it("returns the full quota for a visitor without cookie and never creates a profile", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(service.readUsage(undefined)).resolves.toEqual(UNUSED_STATE);

    expect(repository.getUsage).not.toHaveBeenCalled();
    expect(repository.initialize).not.toHaveBeenCalled();
  });

  it("returns the persisted usage for a known cookie without writing", async () => {
    const repository = createRepository();
    const usage = {
      ...UNUSED_STATE,
      ideas: { limit: 3, used: 1, remaining: 2 },
    };
    repository.getUsage.mockResolvedValue(usage);
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(service.readUsage(COOKIE_TOKEN)).resolves.toEqual(usage);

    expect(repository.getUsage).toHaveBeenCalledWith(
      createHash("sha256").update(COOKIE_TOKEN).digest("hex"),
    );
    expect(repository.initialize).not.toHaveBeenCalled();
  });

  it("returns the full quota for an unknown cookie instead of an error", async () => {
    const repository = createRepository();
    repository.getUsage.mockResolvedValue(null);
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(service.readUsage(COOKIE_TOKEN)).resolves.toEqual(
      UNUSED_STATE,
    );
    expect(repository.initialize).not.toHaveBeenCalled();
  });

  it("ignores malformed cookies without querying the repository", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(service.readUsage("invalid-token")).resolves.toEqual(
      UNUSED_STATE,
    );
    expect(repository.getUsage).not.toHaveBeenCalled();
  });
});

describe("AnonymousUsageService read path limits", () => {
  it("does not block the home quota read after 21 cookie-less reads from one IP", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    for (let index = 0; index < 21; index += 1) {
      await expect(service.readUsage(undefined)).resolves.toEqual(UNUSED_STATE);
    }

    expect(repository.initialize).not.toHaveBeenCalled();
    expect(repository.getUsage).not.toHaveBeenCalled();
  });
});

describe("AnonymousUsageService lazy profile issuance", () => {
  it("issues a profile only on the first reservation, stores HMACs and exposes the new token", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = createAnonymousVisitor(undefined, CLIENT_IP);

    await expect(
      service.reserve(visitor, "ideas", IDEMPOTENCY_HASH, REQUEST_HASH),
    ).resolves.toEqual({ state: "reserved", usage: UNUSED_STATE });

    expect(visitor.issuedToken).toMatch(VISITOR_TOKEN_PATTERN);
    expect(repository.initialize).toHaveBeenCalledWith(
      createHash("sha256").update(visitor.issuedToken!).digest("hex"),
      createHmac("sha256", IP_HMAC_SECRET).update(CLIENT_IP).digest("hex"),
    );
    expect(repository.reserve).toHaveBeenCalledWith(
      createHash("sha256").update(visitor.issuedToken!).digest("hex"),
      "ideas",
      IDEMPOTENCY_HASH,
      REQUEST_HASH,
    );
  });

  it("reuses a persisted cookie without issuing a new profile", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = visitorWithCookie();

    await service.reserve(visitor, "roasts", IDEMPOTENCY_HASH, REQUEST_HASH);

    expect(repository.initialize).not.toHaveBeenCalled();
    expect(visitor.issuedToken).toBeUndefined();
    expect(repository.reserve).toHaveBeenCalledWith(
      createHash("sha256").update(COOKIE_TOKEN).digest("hex"),
      "roasts",
      IDEMPOTENCY_HASH,
      REQUEST_HASH,
    );
  });

  it("issues a replacement profile when the cookie points to a visitor that no longer exists", async () => {
    const repository = createRepository();
    repository.reserve
      .mockRejectedValueOnce(new Error(VISITOR_NOT_FOUND))
      .mockResolvedValueOnce({ state: "reserved", usage: UNUSED_STATE });
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = visitorWithCookie();

    await service.reserve(visitor, "ideas", IDEMPOTENCY_HASH, REQUEST_HASH);

    expect(visitor.issuedToken).toMatch(VISITOR_TOKEN_PATTERN);
    expect(visitor.issuedToken).not.toBe(COOKIE_TOKEN);
    expect(repository.initialize).toHaveBeenCalledOnce();
  });

  it("answers a rate-limited profile issuance without reserving or issuing a cookie", async () => {
    const repository = createRepository();
    repository.initialize.mockRejectedValue(new AnonymousIpLimitError(86_400));
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = createAnonymousVisitor(undefined, CLIENT_IP);

    await expect(
      service.reserve(visitor, "ideas", IDEMPOTENCY_HASH, REQUEST_HASH),
    ).rejects.toBeInstanceOf(AnonymousProfileRateLimitException);

    expect(repository.reserve).not.toHaveBeenCalled();
    expect(visitor.issuedToken).toBeUndefined();
  });

  it("fails closed when the IP HMAC secret is missing", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, " ");
    const visitor = createAnonymousVisitor(undefined, CLIENT_IP);

    await expect(
      service.reserve(visitor, "ideas", IDEMPOTENCY_HASH, REQUEST_HASH),
    ).rejects.toThrow("ANONYMOUS_IP_HMAC_SECRET");
    expect(repository.initialize).not.toHaveBeenCalled();
    expect(repository.reserve).not.toHaveBeenCalled();
  });

  it("rejects malformed cookies by issuing a profile instead of trusting the value", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = visitorWithCookie("invalid-token");

    await service.reserve(visitor, "ideas", IDEMPOTENCY_HASH, REQUEST_HASH);

    expect(repository.initialize).toHaveBeenCalledOnce();
    expect(visitor.issuedToken).toMatch(VISITOR_TOKEN_PATTERN);
  });
});

describe("AnonymousUsageService reservations", () => {
  it.each([
    ["invalid idempotency hash", "invalid", REQUEST_HASH],
    ["invalid request hash", IDEMPOTENCY_HASH, "invalid"],
  ])(
    "rejects an %s before reserving quota",
    async (_label, idempotencyHash, requestHash) => {
      const repository = createRepository();
      const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

      await expect(
        service.reserve(
          visitorWithCookie(),
          "ideas",
          idempotencyHash,
          requestHash,
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: "INVALID_IDEMPOTENCY_KEY" },
      });
      expect(repository.reserve).not.toHaveBeenCalled();
    },
  );

  it("maps exhausted lifetime quota to a stable 429 code and scope", async () => {
    const repository = createRepository();
    repository.reserve.mockRejectedValueOnce(
      new Error("ANONYMOUS_QUOTA_EXHAUSTED"),
    );
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(
      service.reserve(
        visitorWithCookie(),
        "ideas",
        IDEMPOTENCY_HASH,
        REQUEST_HASH,
      ),
    ).rejects.toMatchObject({
      status: 429,
      response: {
        code: "ANONYMOUS_QUOTA_EXHAUSTED",
        scope: "ideas",
        remaining: 0,
      },
    });
  });

  it.each([
    ["IDEMPOTENCY_CONFLICT", 409],
    ["REQUEST_IN_PROGRESS", 409],
  ])(
    "maps reservation error %s to its public status",
    async (errorCode, status) => {
      const repository = createRepository();
      repository.reserve.mockRejectedValueOnce(new Error(errorCode));
      const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

      await expect(
        service.reserve(
          visitorWithCookie(),
          "ideas",
          IDEMPOTENCY_HASH,
          REQUEST_HASH,
        ),
      ).rejects.toMatchObject({ status });
    },
  );

  it("propagates reservation errors that have no public mapping", async () => {
    const repository = createRepository();
    const databaseError = new Error("database unavailable");
    repository.reserve.mockRejectedValueOnce(databaseError);
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(
      service.reserve(
        visitorWithCookie(),
        "ideas",
        IDEMPOTENCY_HASH,
        REQUEST_HASH,
      ),
    ).rejects.toBe(databaseError);
  });

  it("commits a successful response with the cookie token when no profile was issued", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(
      service.commit(
        visitorWithCookie(),
        "ideas",
        IDEMPOTENCY_HASH,
        REQUEST_HASH,
        RESPONSE_BODY,
      ),
    ).resolves.toEqual(UNUSED_STATE);

    expect(repository.commit).toHaveBeenCalledWith(
      createHash("sha256").update(COOKIE_TOKEN).digest("hex"),
      "ideas",
      IDEMPOTENCY_HASH,
      REQUEST_HASH,
      RESPONSE_BODY,
    );
  });

  it("uses the issued token for commit and release after a lazy issuance", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = createAnonymousVisitor(undefined, CLIENT_IP);
    await service.reserve(visitor, "roasts", IDEMPOTENCY_HASH, REQUEST_HASH);
    const issuedHash = createHash("sha256")
      .update(visitor.issuedToken!)
      .digest("hex");

    await service.commit(
      visitor,
      "roasts",
      IDEMPOTENCY_HASH,
      REQUEST_HASH,
      RESPONSE_BODY,
    );
    await service.release(visitor, "roasts", IDEMPOTENCY_HASH);

    expect(repository.commit).toHaveBeenCalledWith(
      issuedHash,
      "roasts",
      IDEMPOTENCY_HASH,
      REQUEST_HASH,
      RESPONSE_BODY,
    );
    expect(repository.release).toHaveBeenCalledWith(
      issuedHash,
      "roasts",
      IDEMPOTENCY_HASH,
    );
  });

  it("releases a failed reservation without consuming quota", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);

    await expect(
      service.release(visitorWithCookie(), "ideas", IDEMPOTENCY_HASH),
    ).resolves.toBeUndefined();

    expect(repository.release).toHaveBeenCalledWith(
      expect.stringMatching(HASH_PATTERN),
      "ideas",
      IDEMPOTENCY_HASH,
    );
  });

  it("refuses to commit or release without any visitor token", async () => {
    const repository = createRepository();
    const service = new AnonymousUsageService(repository, IP_HMAC_SECRET);
    const visitor = createAnonymousVisitor(undefined, CLIENT_IP);

    await expect(
      service.commit(
        visitor,
        "ideas",
        IDEMPOTENCY_HASH,
        REQUEST_HASH,
        RESPONSE_BODY,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repository.commit).not.toHaveBeenCalled();
  });
});
