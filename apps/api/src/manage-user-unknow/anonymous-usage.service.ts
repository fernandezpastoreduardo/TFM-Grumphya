import { createHash, randomBytes } from "node:crypto";
import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from "@nestjs/common";
import type {
  AnonymousUsageRepository,
  AnonymousUsageScope,
  AnonymousUsageState,
  AnonymousVisitor,
  ReservationResult,
} from "./anonymous-usage.models";
import { ANONYMOUS_USAGE_REPOSITORY } from "./anonymous-usage.models";
import {
  AnonymousIpLimitError,
  hashAnonymousIp,
} from "./postgres-anonymous-usage.repository";

const VISITOR_TOKEN_BYTES = 32;
const VISITOR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const IDEMPOTENCY_HASH_PATTERN = /^[a-f0-9]{64}$/u;
const IP_TEMPORARY_LIMIT_MESSAGE =
  "Se han creado demasiados perfiles desde esta red. Inténtalo más tarde.";
const VISITOR_NOT_FOUND = "ANONYMOUS_VISITOR_NOT_FOUND";
const EMPTY_QUOTA_LIMIT = 3;

export class AnonymousQuotaExhaustedError extends HttpException {
  constructor(scope: AnonymousUsageScope) {
    super(
      {
        code: "ANONYMOUS_QUOTA_EXHAUSTED",
        scope,
        remaining: 0,
        message:
          scope === "ideas"
            ? "Has agotado tus tres evaluaciones gratuitas. Consulta los planes para continuar."
            : "Has agotado tus tres envíos gratuitos. Consulta los planes para continuar.",
      },
      429,
    );
  }
}

export class AnonymousProfileRateLimitException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        code: "ANONYMOUS_PROFILE_RATE_LIMITED",
        message: IP_TEMPORARY_LIMIT_MESSAGE,
      },
      429,
    );
  }
}

/**
 * Anonymous profiles are created lazily: only the first action that consumes
 * a quota (idea evaluation or roast) issues one. Reads never create profiles.
 */
@Injectable()
export class AnonymousUsageService {
  private readonly ipHmacSecret: string;

  constructor(
    @Inject(ANONYMOUS_USAGE_REPOSITORY)
    private readonly repository: AnonymousUsageRepository,
    @Optional() @Inject("ANONYMOUS_IP_HMAC_SECRET") ipHmacSecret?: string,
  ) {
    this.ipHmacSecret =
      ipHmacSecret ?? process.env.ANONYMOUS_IP_HMAC_SECRET ?? "";
  }

  /** Read-only: never inserts rows, never issues a profile. */
  async readUsage(cookieToken: unknown): Promise<AnonymousUsageState> {
    if (!this.isVisitorToken(cookieToken)) return emptyUsage();
    const usage = await this.repository.getUsage(this.hashToken(cookieToken));
    return usage ?? emptyUsage();
  }

  async reserve(
    visitor: AnonymousVisitor,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
    requestHash: string,
  ): Promise<ReservationResult> {
    if (
      !IDEMPOTENCY_HASH_PATTERN.test(idempotencyHash) ||
      !IDEMPOTENCY_HASH_PATTERN.test(requestHash)
    ) {
      throw new ConflictException({ code: "INVALID_IDEMPOTENCY_KEY" });
    }
    const existingToken = this.isVisitorToken(visitor.cookieToken)
      ? visitor.cookieToken
      : undefined;
    if (existingToken) {
      try {
        return await this.reserveWithToken(
          existingToken,
          scope,
          idempotencyHash,
          requestHash,
        );
      } catch (error) {
        if (!isNamedError(error, VISITOR_NOT_FOUND)) throw error;
      }
    }
    const issuedToken = await this.issueProfile(visitor.clientIp);
    visitor.issuedToken = issuedToken;
    return this.reserveWithToken(
      issuedToken,
      scope,
      idempotencyHash,
      requestHash,
    );
  }

  async commit(
    visitor: AnonymousVisitor,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
    requestHash: string,
    response: unknown,
  ): Promise<AnonymousUsageState> {
    return this.repository.commit(
      this.requireTokenHash(currentToken(visitor)),
      scope,
      idempotencyHash,
      requestHash,
      response,
    );
  }

  async release(
    visitor: AnonymousVisitor,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
  ): Promise<void> {
    await this.repository.release(
      this.requireTokenHash(currentToken(visitor)),
      scope,
      idempotencyHash,
    );
  }

  private async reserveWithToken(
    token: string,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
    requestHash: string,
  ): Promise<ReservationResult> {
    try {
      return await this.repository.reserve(
        this.hashToken(token),
        scope,
        idempotencyHash,
        requestHash,
      );
    } catch (error) {
      if (isNamedError(error, "ANONYMOUS_QUOTA_EXHAUSTED")) {
        throw new AnonymousQuotaExhaustedError(scope);
      }
      if (
        isNamedError(error, "IDEMPOTENCY_CONFLICT") ||
        isNamedError(error, "REQUEST_IN_PROGRESS")
      ) {
        throw new ConflictException({ code: (error as Error).message });
      }
      throw error;
    }
  }

  private async issueProfile(clientIp: string): Promise<string> {
    const token = randomBytes(VISITOR_TOKEN_BYTES).toString("base64url");
    try {
      await this.repository.initialize(
        this.hashToken(token),
        hashAnonymousIp(clientIp, this.ipHmacSecret),
      );
    } catch (error) {
      if (error instanceof AnonymousIpLimitError) {
        throw new AnonymousProfileRateLimitException(error.retryAfterSeconds);
      }
      throw error;
    }
    return token;
  }

  private requireTokenHash(token: unknown): string {
    if (!this.isVisitorToken(token))
      throw new UnauthorizedException({ code: "ANONYMOUS_PROFILE_REQUIRED" });
    return this.hashToken(token);
  }

  private isVisitorToken(token: unknown): token is string {
    return typeof token === "string" && VISITOR_TOKEN_PATTERN.test(token);
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }
}

export function createAnonymousVisitor(
  cookieToken: unknown,
  clientIp: string,
): AnonymousVisitor {
  return { cookieToken, clientIp };
}

function currentToken(visitor: AnonymousVisitor): unknown {
  return visitor.issuedToken ?? visitor.cookieToken;
}

function emptyUsage(): AnonymousUsageState {
  const quota = {
    limit: EMPTY_QUOTA_LIMIT,
    used: 0,
    remaining: EMPTY_QUOTA_LIMIT,
  } as const;
  return { ideas: { ...quota }, roasts: { ...quota } };
}

function isNamedError(error: unknown, message: string): boolean {
  return error instanceof Error && error.message === message;
}
