/**
 * In-memory fixed-window rate limit buckets for one API process.
 *
 * Bound: the map never holds more than `maxBuckets` keys. Expired buckets are
 * swept periodically and, at capacity, before a new key is admitted. Active
 * buckets are never evicted to make room: if the map is still full, the new
 * key is refused. Evicting an active window would let an attacker that rotates
 * keys reset the counters of other clients. Expired sweeps run at most once per
 * SWEEP_MIN_INTERVAL_MS so a flood of new keys does not scan the map per request.
 * Limits are per process: several API instances do not share these counters.
 */
export const MAX_RATE_LIMIT_BUCKETS = 10_000;
export const RATE_LIMIT_WINDOW_MS = 60_000;
const SWEEP_INTERVAL_CALLS = 64;
const SWEEP_MIN_INTERVAL_MS = 1_000;

type RateLimitBucket = { count: number; resetAt: number };

export type RateLimitDecision =
  { allowed: true } | { allowed: false; retryAfterSeconds: number };

export class RateLimitBuckets {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private callCount = 0;
  private lastSweepAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly maxBuckets: number = MAX_RATE_LIMIT_BUCKETS,
    private readonly windowMs: number = RATE_LIMIT_WINDOW_MS,
  ) {}

  get size(): number {
    return this.buckets.size;
  }

  consume(key: string, limit: number, now: number): RateLimitDecision {
    this.callCount += 1;
    if (this.callCount % SWEEP_INTERVAL_CALLS === 0) this.sweepExpired(now);

    const current = this.buckets.get(key);
    const bucket =
      !current || current.resetAt <= now
        ? { count: 0, resetAt: now + this.windowMs }
        : current;
    if (bucket.count >= limit) {
      return this.deny(bucket.resetAt, now);
    }
    if (!this.store(key, bucket, now)) {
      return this.deny(now + this.windowMs, now);
    }
    bucket.count += 1;
    return { allowed: true };
  }

  private deny(resetAt: number, now: number): RateLimitDecision {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  }

  /** Returns false when the key cannot be tracked without evicting an active window. */
  private store(key: string, bucket: RateLimitBucket, now: number): boolean {
    if (!this.buckets.has(key) && this.buckets.size >= this.maxBuckets) {
      if (now - this.lastSweepAt >= SWEEP_MIN_INTERVAL_MS) {
        this.sweepExpired(now);
      }
      if (this.buckets.size >= this.maxBuckets) return false;
    }
    this.buckets.set(key, bucket);
    return true;
  }

  private sweepExpired(now: number): void {
    this.lastSweepAt = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}
