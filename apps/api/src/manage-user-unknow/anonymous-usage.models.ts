export type AnonymousUsageScope = "ideas" | "roasts";

export type AnonymousQuota = {
  limit: 3;
  used: number;
  remaining: number;
};

export type AnonymousUsageState = {
  ideas: AnonymousQuota;
  roasts: AnonymousQuota;
};

/**
 * Request-scoped visitor: the cookie presented by the browser and the client
 * address used only for the temporary profile-issuance limit. When a profile
 * is created lazily, `issuedToken` holds the new token the caller must set as
 * a cookie.
 */
export type AnonymousVisitor = {
  cookieToken: unknown;
  clientIp: string;
  issuedToken?: string;
};

export type ReservationResult =
  | { state: "reserved"; usage: AnonymousUsageState }
  | { state: "cached"; response: unknown; usage: AnonymousUsageState };

export interface AnonymousUsageRepository {
  initialize(tokenHash: string, ipHmac: string): Promise<boolean>;
  getUsage(tokenHash: string): Promise<AnonymousUsageState | null>;
  reserve(
    tokenHash: string,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
    requestHash: string,
  ): Promise<ReservationResult>;
  commit(
    tokenHash: string,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
    requestHash: string,
    response: unknown,
  ): Promise<AnonymousUsageState>;
  release(
    tokenHash: string,
    scope: AnonymousUsageScope,
    idempotencyHash: string,
  ): Promise<void>;
}

export const ANONYMOUS_USAGE_REPOSITORY = Symbol("ANONYMOUS_USAGE_REPOSITORY");
