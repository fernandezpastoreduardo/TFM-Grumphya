import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const REQUESTS_PER_SECOND_THRESHOLD = 10;
const SUSTAINED_WINDOW_COUNT = 3;
const ATTACK_MODE_TTL_MS = 15 * 60 * 1000;
const FAILED_LOGIN_BLOCK_THRESHOLD = 4;
const FAILED_LOGIN_BLOCK_MS = 15 * 60 * 1000;
const CHALLENGE_TTL_MS = 60 * 1000;
const CHALLENGE_DIFFICULTY_BITS = 16;
const MAX_TRACKED_ENTRIES = 20_000;
const LOGIN_CHALLENGE_SECRET_ENV = "LOGIN_CHALLENGE_SECRET";
const LOGIN_CHALLENGE_SECRET_MIN_BYTES = 32;
const PASSWORD_FAILURE_THRESHOLD = 5;
const PASSWORD_FAILURE_WINDOW_MS = 60 * 60 * 1000;
const PASSWORD_BASE_DELAY_MS = 2_000;
const PASSWORD_MAX_DELAY_MS = 15 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 1_000;
const LOGIN_TELEMETRY_WINDOW_MINUTES = 15;
const LOGIN_TELEMETRY_BUCKET_LIMIT = LOGIN_TELEMETRY_WINDOW_MINUTES + 1;

type LoginTelemetryMetric =
  | "loginRequests"
  | "challengesIssued"
  | "challengesAccepted"
  | "challengesRejected"
  | "failedLogins"
  | "blockedRequests";
type LoginTelemetryBucket = Record<LoginTelemetryMetric, number>;

type LoginChallengePayload = {
  id: string;
  expiresAt: number;
  addressKey: string;
  scope: AbuseChallengeScope;
};

type FailureBucket = {
  count: number;
  expiresAt: number;
  blockedUntil?: number;
};
type PasswordFailureBucket = {
  count: number;
  lastFailureAt: number;
  blockedUntil?: number;
};
type RecentFailureBucket = { timestamps: number[] };

export type LoginChallenge = { token: string; difficulty: number };
export type AbuseChallengeScope = "login" | "registration" | "contact";
/** Password-checked actions that get a per-subject delay after repeated failures. */
export type PasswordAttemptPurpose = "login" | "account-delete";

export class AbuseProtection {
  private readonly secret: string;
  private readonly requestsBySecond = new Map<
    AbuseChallengeScope,
    Map<number, number>
  >();
  private readonly failedLogins = new Map<string, FailureBucket>();
  private readonly passwordFailures = new Map<string, PasswordFailureBucket>();
  private readonly recentFailedLogins = new Map<string, RecentFailureBucket>();
  private readonly consumedChallenges = new Map<string, number>();
  private readonly loginTelemetry = new Map<number, LoginTelemetryBucket>();
  private readonly attackModeUntil = new Map<AbuseChallengeScope, number>();
  private lastCleanupAt = 0;

  constructor(options: { secret?: string } = {}) {
    this.secret = resolveLoginChallengeSecret(options.secret);
  }

  recordLoginRequest(now = Date.now()): void {
    this.recordTelemetry("loginRequests", now);
    this.recordProtectedRequest(now, "login");
  }

  recordProtectedRequest(
    now = Date.now(),
    scope: AbuseChallengeScope = "login",
  ): void {
    const second = Math.floor(now / 1_000);
    this.cleanup(now);
    const scopeRequests = this.requestsBySecond.get(scope) ?? new Map();
    scopeRequests.set(second, (scopeRequests.get(second) ?? 0) + 1);
    this.requestsBySecond.set(scope, scopeRequests);
    const sustainedAttack = Array.from(
      { length: SUSTAINED_WINDOW_COUNT },
      (_, index) => scopeRequests.get(second - index) ?? 0,
    ).every((count) => count >= REQUESTS_PER_SECOND_THRESHOLD);
    if (sustainedAttack) {
      this.attackModeUntil.set(scope, now + ATTACK_MODE_TTL_MS);
      if (scope === "login") this.applyRecentFailures(now);
    }
  }

  isChallengeModeActive(
    now = Date.now(),
    scope: AbuseChallengeScope = "login",
  ): boolean {
    return now < (this.attackModeUntil.get(scope) ?? 0);
  }

  getPseudonymousAddressKey(address: string): string {
    return this.addressKey(address);
  }

  createChallenge(
    address: string,
    now = Date.now(),
    scope: AbuseChallengeScope = "login",
  ): LoginChallenge {
    if (scope === "login") this.recordTelemetry("challengesIssued", now);
    const payload: LoginChallengePayload = {
      id: randomBytes(18).toString("base64url"),
      expiresAt: now + CHALLENGE_TTL_MS,
      addressKey: this.addressKey(address),
      scope,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = this.sign(encoded);
    return {
      token: `${encoded}.${signature}`,
      difficulty: CHALLENGE_DIFFICULTY_BITS,
    };
  }

  verifyChallenge(
    address: string,
    token: string,
    proof: string,
    now = Date.now(),
    scope: AbuseChallengeScope = "login",
  ): boolean {
    const accepted = this.verifyChallengeProof(
      address,
      token,
      proof,
      now,
      scope,
    );
    if (scope === "login") {
      this.recordTelemetry(
        accepted ? "challengesAccepted" : "challengesRejected",
        now,
      );
    }
    return accepted;
  }

  private verifyChallengeProof(
    address: string,
    token: string,
    proof: string,
    now: number,
    scope: AbuseChallengeScope,
  ): boolean {
    if (
      token.length > 1_024 ||
      proof.length > 12 ||
      !/^\d{1,12}$/u.test(proof)
    ) {
      return false;
    }
    const [encoded, signature, extra] = token.split(".");
    if (!encoded || !signature || extra !== undefined) return false;
    const expectedSignature = this.sign(encoded);
    if (!safeEqual(signature, expectedSignature)) return false;

    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    } catch {
      return false;
    }
    if (!isChallengePayload(payload)) return false;
    if (
      payload.expiresAt <= now ||
      payload.addressKey !== this.addressKey(address) ||
      payload.scope !== scope ||
      this.consumedChallenges.has(payload.id)
    ) {
      return false;
    }

    const digest = createHash("sha256")
      .update(`${token}:${proof}`)
      .digest("hex");
    if (!digest.startsWith("0".repeat(CHALLENGE_DIFFICULTY_BITS / 4))) {
      return false;
    }
    // Evicting the oldest consumed id is safe enough: challenges expire in
    // CHALLENGE_TTL_MS and eviction only applies once the cap is reached.
    if (this.consumedChallenges.size >= MAX_TRACKED_ENTRIES) {
      const oldestId = this.consumedChallenges.keys().next().value;
      if (oldestId !== undefined) this.consumedChallenges.delete(oldestId);
    }
    this.consumedChallenges.set(payload.id, payload.expiresAt);
    return true;
  }

  recordLoginFailure(address: string, now = Date.now()): void {
    const key = this.addressKey(address);
    if (!this.isChallengeModeActive(now)) {
      const recent = this.recentFailedLogins.get(key) ?? { timestamps: [] };
      recent.timestamps = recent.timestamps.filter(
        (timestamp) => timestamp > now - SUSTAINED_WINDOW_COUNT * 1_000,
      );
      recent.timestamps.push(now);
      this.storeBounded(this.recentFailedLogins, key, recent);
      return;
    }
    this.recordTelemetry("failedLogins", now);
    this.addFailure(key, now);
  }

  /**
   * Delays are keyed by purpose, client address and subject (identifier or
   * user id), so a remote attacker cannot lock someone else's account from
   * other addresses. The address is HMAC-protected like every other key.
   */
  recordPasswordFailure(
    purpose: PasswordAttemptPurpose,
    address: string,
    subject: string,
    now = Date.now(),
  ): void {
    const key = this.passwordAttemptKey(purpose, address, subject);
    const current = this.passwordFailures.get(key);
    const withinWindow =
      current !== undefined &&
      now - current.lastFailureAt <= PASSWORD_FAILURE_WINDOW_MS;
    const bucket: PasswordFailureBucket = withinWindow
      ? current
      : { count: 0, lastFailureAt: now };
    bucket.count += 1;
    bucket.lastFailureAt = now;
    if (bucket.count >= PASSWORD_FAILURE_THRESHOLD) {
      const exponent = bucket.count - PASSWORD_FAILURE_THRESHOLD;
      const delayMs = Math.min(
        PASSWORD_MAX_DELAY_MS,
        PASSWORD_BASE_DELAY_MS * 2 ** Math.min(exponent, 30),
      );
      bucket.blockedUntil = now + delayMs;
    }
    this.storeTrackedFailure(this.passwordFailures, key, bucket, now);
  }

  recordPasswordSuccess(
    purpose: PasswordAttemptPurpose,
    address: string,
    subject: string,
  ): void {
    this.passwordFailures.delete(
      this.passwordAttemptKey(purpose, address, subject),
    );
  }

  getPasswordRetryAfter(
    purpose: PasswordAttemptPurpose,
    address: string,
    subject: string,
    now = Date.now(),
  ): number {
    const bucket = this.passwordFailures.get(
      this.passwordAttemptKey(purpose, address, subject),
    );
    if (!bucket?.blockedUntil || bucket.blockedUntil <= now) return 0;
    return Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1_000));
  }

  recordBlockedLoginRequest(now = Date.now()): void {
    this.recordTelemetry("blockedRequests", now);
  }

  getAdminSnapshot(now = Date.now()) {
    const currentMinute = Math.floor(now / 60_000);
    for (const minute of this.loginTelemetry.keys()) {
      if (minute < currentMinute - LOGIN_TELEMETRY_WINDOW_MINUTES + 1) {
        this.loginTelemetry.delete(minute);
      }
    }
    const totals: LoginTelemetryBucket = createEmptyTelemetryBucket();
    for (const bucket of this.loginTelemetry.values()) {
      for (const metric of Object.keys(totals) as LoginTelemetryMetric[]) {
        totals[metric] += bucket[metric];
      }
    }
    let activeBlockedAddresses = 0;
    for (const bucket of this.failedLogins.values()) {
      if (bucket.blockedUntil && bucket.blockedUntil > now) {
        activeBlockedAddresses += 1;
      }
    }
    return {
      windowMinutes: LOGIN_TELEMETRY_WINDOW_MINUTES as 15,
      ...totals,
      activeBlockedAddresses,
      attackModeActive: this.isChallengeModeActive(now, "login"),
    };
  }

  private recordTelemetry(metric: LoginTelemetryMetric, now: number): void {
    const minute = Math.floor(now / 60_000);
    let bucket = this.loginTelemetry.get(minute);
    if (!bucket) {
      bucket = createEmptyTelemetryBucket();
      this.loginTelemetry.set(minute, bucket);
    }
    bucket[metric] += 1;
    for (const recordedMinute of this.loginTelemetry.keys()) {
      if (recordedMinute < minute - LOGIN_TELEMETRY_WINDOW_MINUTES + 1) {
        this.loginTelemetry.delete(recordedMinute);
      }
    }
    while (this.loginTelemetry.size > LOGIN_TELEMETRY_BUCKET_LIMIT) {
      const oldestMinute = this.loginTelemetry.keys().next().value;
      if (oldestMinute === undefined) break;
      this.loginTelemetry.delete(oldestMinute);
    }
  }

  private addFailure(key: string, now: number): void {
    const current = this.failedLogins.get(key);
    const bucket =
      !current || current.expiresAt <= now
        ? { count: 0, expiresAt: now + FAILED_LOGIN_BLOCK_MS }
        : current;
    bucket.count += 1;
    if (bucket.count >= FAILED_LOGIN_BLOCK_THRESHOLD) {
      bucket.blockedUntil = now + FAILED_LOGIN_BLOCK_MS;
    }
    this.storeBounded(this.failedLogins, key, bucket);
  }

  recordLoginSuccess(address: string): void {
    const key = this.addressKey(address);
    this.failedLogins.delete(key);
    this.recentFailedLogins.delete(key);
  }

  getBlockedRetryAfter(address: string, now = Date.now()): number {
    const bucket = this.failedLogins.get(this.addressKey(address));
    if (!bucket?.blockedUntil || bucket.blockedUntil <= now) return 0;
    return Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1_000));
  }

  private addressKey(address: string): string {
    return createHmac("sha256", this.secret)
      .update(`login-abuse-address:${address}`)
      .digest("hex");
  }

  private passwordAttemptKey(
    purpose: PasswordAttemptPurpose,
    address: string,
    subject: string,
  ): string {
    return createHmac("sha256", this.secret)
      .update(
        `password-attempt:${JSON.stringify([purpose, address, subject.trim().toLowerCase()])}`,
      )
      .digest("hex");
  }

  private sign(value: string): string {
    return createHmac("sha256", this.secret)
      .update(`login-challenge:v1:${value}`)
      .digest("base64url");
  }

  private cleanup(now: number): void {
    // Runs at most once per interval so that each protected request does not
    // scan every tracked entry.
    if (now - this.lastCleanupAt < CLEANUP_INTERVAL_MS) return;
    this.lastCleanupAt = now;
    for (const requestsBySecond of this.requestsBySecond.values()) {
      for (const [second] of requestsBySecond) {
        if (second < Math.floor(now / 1_000) - SUSTAINED_WINDOW_COUNT) {
          requestsBySecond.delete(second);
        }
      }
    }
    for (const [id, expiresAt] of this.consumedChallenges) {
      if (expiresAt <= now) this.consumedChallenges.delete(id);
    }
    for (const [key, bucket] of this.recentFailedLogins) {
      bucket.timestamps = bucket.timestamps.filter(
        (timestamp) => timestamp > now - SUSTAINED_WINDOW_COUNT * 1_000,
      );
      if (bucket.timestamps.length === 0) this.recentFailedLogins.delete(key);
    }
  }

  private applyRecentFailures(now: number): void {
    for (const [key, bucket] of this.recentFailedLogins) {
      const recentCount = bucket.timestamps.filter(
        (timestamp) => timestamp > now - SUSTAINED_WINDOW_COUNT * 1_000,
      ).length;
      for (let attempt = 0; attempt < recentCount; attempt += 1) {
        this.recordTelemetry("failedLogins", now);
        this.addFailure(key, now);
      }
    }
    this.recentFailedLogins.clear();
  }

  private storeBounded<T>(map: Map<string, T>, key: string, value: T): void {
    if (!map.has(key) && map.size >= MAX_TRACKED_ENTRIES) {
      const oldestKey = map.keys().next().value;
      if (oldestKey) map.delete(oldestKey);
    }
    map.set(key, value);
  }

  /**
   * Active delays are never evicted to make room. When the map is full of
   * live entries, a new subject is not tracked, which bounds memory without
   * letting an attacker reset another subject's delay.
   */
  private storeTrackedFailure(
    map: Map<string, PasswordFailureBucket>,
    key: string,
    value: PasswordFailureBucket,
    now: number,
  ): void {
    if (!map.has(key) && map.size >= MAX_TRACKED_ENTRIES) {
      for (const [existingKey, bucket] of map) {
        const windowExpired =
          now - bucket.lastFailureAt > PASSWORD_FAILURE_WINDOW_MS;
        const delayExpired = !bucket.blockedUntil || bucket.blockedUntil <= now;
        if (windowExpired && delayExpired) map.delete(existingKey);
      }
      if (map.size >= MAX_TRACKED_ENTRIES) return;
    }
    map.set(key, value);
  }
}

export function resolveLoginChallengeSecret(
  supplied: string | undefined,
  environment: NodeJS.ProcessEnv = process.env,
): string {
  if (supplied !== undefined) {
    if (supplied.length === 0) throw missingLoginChallengeSecretError();
    return supplied;
  }
  const secret = environment[LOGIN_CHALLENGE_SECRET_ENV];
  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < LOGIN_CHALLENGE_SECRET_MIN_BYTES
  ) {
    throw missingLoginChallengeSecretError();
  }
  return secret;
}

function missingLoginChallengeSecretError(): Error {
  return new Error(
    `${LOGIN_CHALLENGE_SECRET_ENV} must be configured with at least ${LOGIN_CHALLENGE_SECRET_MIN_BYTES} bytes.`,
  );
}

function createEmptyTelemetryBucket(): LoginTelemetryBucket {
  return {
    loginRequests: 0,
    challengesIssued: 0,
    challengesAccepted: 0,
    challengesRejected: 0,
    failedLogins: 0,
    blockedRequests: 0,
  };
}

function safeEqual(value: string, expected: string): boolean {
  const supplied = Buffer.from(value);
  const reference = Buffer.from(expected);
  return (
    supplied.length === reference.length && timingSafeEqual(supplied, reference)
  );
}

function isChallengePayload(value: unknown): value is LoginChallengePayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.id === "string" &&
    typeof payload.expiresAt === "number" &&
    Number.isSafeInteger(payload.expiresAt) &&
    typeof payload.addressKey === "string" &&
    (payload.scope === "login" ||
      payload.scope === "registration" ||
      payload.scope === "contact")
  );
}
