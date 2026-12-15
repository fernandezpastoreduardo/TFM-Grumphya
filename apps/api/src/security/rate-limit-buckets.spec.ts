import { describe, expect, it } from "vitest";
import {
  MAX_RATE_LIMIT_BUCKETS,
  RATE_LIMIT_WINDOW_MS,
  RateLimitBuckets,
} from "./rate-limit-buckets";

const START = 1_000_000;
const ONE_REQUEST = 1;

describe("RateLimitBuckets", () => {
  it("allows requests up to the limit and returns a retry interval after it", () => {
    const buckets = new RateLimitBuckets();

    expect(buckets.consume("ip:api", 2, START)).toEqual({ allowed: true });
    expect(buckets.consume("ip:api", 2, START)).toEqual({ allowed: true });
    expect(buckets.consume("ip:api", 2, START + 10_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 50,
    });
  });

  it("opens a new window after the fixed window expires", () => {
    const buckets = new RateLimitBuckets();
    buckets.consume("ip:api", ONE_REQUEST, START);

    expect(
      buckets.consume("ip:api", ONE_REQUEST, START + RATE_LIMIT_WINDOW_MS),
    ).toEqual({ allowed: true });
  });

  it("keeps the number of tracked keys within the documented bound under many keys", () => {
    const buckets = new RateLimitBuckets();

    for (let index = 0; index < MAX_RATE_LIMIT_BUCKETS * 2; index += 1) {
      buckets.consume(
        `10.0.${Math.floor(index / 256)}.${index % 256}:api`,
        10,
        START,
      );
    }

    expect(buckets.size).toBeLessThanOrEqual(MAX_RATE_LIMIT_BUCKETS);
    expect(buckets.size).toBe(MAX_RATE_LIMIT_BUCKETS);
  });

  it("refuses new keys at capacity instead of evicting active windows", () => {
    const buckets = new RateLimitBuckets(3);

    buckets.consume("a", 1, START);
    buckets.consume("b", 1, START);
    buckets.consume("c", 1, START);

    expect(buckets.consume("d", 1, START)).toEqual({
      allowed: false,
      retryAfterSeconds: RATE_LIMIT_WINDOW_MS / 1_000,
    });
    expect(buckets.size).toBe(3);
    // "a" keeps its active window: its count is still exhausted.
    expect(buckets.consume("a", 1, START)).toMatchObject({ allowed: false });
  });

  it("prefers removing expired windows before evicting active ones", () => {
    const buckets = new RateLimitBuckets(2);
    buckets.consume("expired", 5, START);
    buckets.consume("active", 5, START + RATE_LIMIT_WINDOW_MS - 1);

    buckets.consume("new", 5, START + RATE_LIMIT_WINDOW_MS);

    expect(buckets.size).toBe(2);
    expect(
      buckets.consume("active", 1, START + RATE_LIMIT_WINDOW_MS),
    ).toMatchObject({
      allowed: false,
    });
  });
});
