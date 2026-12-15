import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { AnonymousVisitor } from "./anonymous-usage.models";
import { AnonymousProfileRateLimitException } from "./anonymous-usage.service";
import {
  VISITOR_COOKIE,
  readAnonymousVisitor,
  runWithAnonymousVisitor,
} from "./anonymous-visitor";

const TOKEN = "a".repeat(43);
const CLIENT_IP = "203.0.113.7";
const RETRY_AFTER_HEADER = "Retry-After";
const RETRY_AFTER_SECONDS = 240;
const ACTION_FAILED_MESSAGE = "action failed";
const COOKIE_SECURE_FLAG = "secure";

function createVisitor(
  overrides: Partial<AnonymousVisitor> = {},
): AnonymousVisitor {
  return { cookieToken: undefined, clientIp: CLIENT_IP, ...overrides };
}

function createRequest(cookieHeader?: string): Request {
  return {
    headers: cookieHeader === undefined ? {} : { cookie: cookieHeader },
    ip: CLIENT_IP,
    socket: { remoteAddress: "10.0.0.1" },
  } as unknown as Request;
}

function createResponse() {
  const setHeader = vi.fn();
  const cookie = vi.fn();
  return {
    response: { setHeader, cookie } as unknown as Response,
    setHeader,
    cookie,
  };
}

describe("readAnonymousVisitor", () => {
  it("reads the visitor cookie and the request IP", () => {
    const request = createRequest(`other=1; ${VISITOR_COOKIE}=${TOKEN}`);

    expect(readAnonymousVisitor(request)).toEqual({
      cookieToken: TOKEN,
      clientIp: CLIENT_IP,
    });
  });

  it("returns no cookie token when the visitor cookie is absent", () => {
    expect(readAnonymousVisitor(createRequest("other=1")).cookieToken).toBe(
      undefined,
    );
  });

  it("falls back to the socket address and then to 'unknown'", () => {
    const withSocket = {
      headers: {},
      socket: { remoteAddress: "10.0.0.1" },
    } as unknown as Request;
    const withoutAddress = {
      headers: {},
      socket: {},
    } as unknown as Request;

    expect(readAnonymousVisitor(withSocket).clientIp).toBe("10.0.0.1");
    expect(readAnonymousVisitor(withoutAddress).clientIp).toBe("unknown");
  });
});

describe("runWithAnonymousVisitor", () => {
  it("returns the action result without touching headers when nothing was issued", async () => {
    const { response, setHeader, cookie } = createResponse();

    const result = await runWithAnonymousVisitor(
      createVisitor({ cookieToken: TOKEN }),
      response,
      async () => "done",
    );

    expect(result).toBe("done");
    expect(cookie).not.toHaveBeenCalled();
    expect(setHeader).not.toHaveBeenCalled();
  });

  it("sets the issued profile cookie after a successful action", async () => {
    const { response, cookie } = createResponse();
    const visitor = createVisitor({ issuedToken: TOKEN });

    await runWithAnonymousVisitor(visitor, response, async () => undefined);

    expect(cookie).toHaveBeenCalledOnce();
    expect(cookie).toHaveBeenCalledWith(
      VISITOR_COOKIE,
      TOKEN,
      expect.objectContaining({ httpOnly: true, sameSite: "strict" }),
    );
  });

  it("keeps a lazily issued profile cookie when the action fails, so a retry reuses it", async () => {
    const { response, cookie } = createResponse();
    const visitor = createVisitor({ issuedToken: TOKEN });

    await expect(
      runWithAnonymousVisitor(visitor, response, async () => {
        throw new Error(ACTION_FAILED_MESSAGE);
      }),
    ).rejects.toThrow(ACTION_FAILED_MESSAGE);

    expect(cookie).toHaveBeenCalledWith(
      VISITOR_COOKIE,
      TOKEN,
      expect.any(Object),
    );
  });

  it("sends Retry-After and rethrows when the profile issuance is rate limited", async () => {
    const { response, setHeader, cookie } = createResponse();
    const limit = new AnonymousProfileRateLimitException(RETRY_AFTER_SECONDS);

    await expect(
      runWithAnonymousVisitor(createVisitor(), response, async () => {
        throw limit;
      }),
    ).rejects.toBe(limit);

    expect(setHeader).toHaveBeenCalledWith(
      RETRY_AFTER_HEADER,
      String(RETRY_AFTER_SECONDS),
    );
    expect(cookie).not.toHaveBeenCalled();
  });

  it("does not add Retry-After to unrelated errors", async () => {
    const { response, setHeader } = createResponse();

    await expect(
      runWithAnonymousVisitor(createVisitor(), response, async () => {
        throw new Error(ACTION_FAILED_MESSAGE);
      }),
    ).rejects.toThrow(ACTION_FAILED_MESSAGE);

    expect(setHeader).not.toHaveBeenCalled();
  });

  it("issues the cookie with a secure-only flag in production", async () => {
    const previousEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const { response, cookie } = createResponse();

      await runWithAnonymousVisitor(
        createVisitor({ issuedToken: TOKEN }),
        response,
        async () => undefined,
      );

      expect(cookie).toHaveBeenCalledWith(
        VISITOR_COOKIE,
        TOKEN,
        expect.objectContaining({ [COOKIE_SECURE_FLAG]: true }),
      );
    } finally {
      if (previousEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = previousEnv;
      }
    }
  });
});
