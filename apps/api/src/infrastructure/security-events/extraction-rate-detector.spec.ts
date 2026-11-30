import { describe, expect, it } from "vitest";
import { createExtractionRateDetector } from "./extraction-rate-detector";

describe("extraction rate detector", () => {
  it("flags one account's gradual reads without combining another account", () => {
    const detector = createExtractionRateDetector({
      maximumEntries: 10,
      windowMs: 60_000,
      readThreshold: 4,
      byteThreshold: 100,
    });

    expect(detector.observe("account-a-secret", 25, 1_000)).toBe(false);
    expect(detector.observe("account-b-secret", 25, 1_000)).toBe(false);
    expect(detector.observe("account-a-secret", 26, 1_000)).toBe(false);
    expect(detector.observe("account-a-secret", 27, 1_000)).toBe(false);
    expect(detector.observe("account-a-secret", 28, 1_000)).toBe(true);
    expect(detector.observe("account-a-secret", 29, 1_000)).toBe(false);
    expect(detector.size).toBe(2);
  });

  it("expires keys and allows a new alert after the rolling window clears", () => {
    const detector = createExtractionRateDetector({
      maximumEntries: 10,
      windowMs: 60_000,
      readThreshold: 2,
      byteThreshold: 50,
    });

    expect(detector.observe("account-secret", 1, 40)).toBe(false);
    expect(detector.observe("account-secret", 2, 40)).toBe(true);
    expect(detector.observe("account-secret", 60_003, 40)).toBe(false);
    expect(detector.observe("account-secret", 60_004, 40)).toBe(true);
    expect(detector.size).toBe(1);
  });

  it("bounds memory by evicting the least recently used account key", () => {
    const detector = createExtractionRateDetector({
      maximumEntries: 2,
      windowMs: 60_000,
      readThreshold: 2,
      byteThreshold: 100,
    });

    detector.observe("account-a", 1, 1);
    detector.observe("account-b", 2, 1);
    detector.observe("account-a", 3, 1);
    detector.observe("account-c", 4, 1);
    expect(detector.size).toBe(2);
    expect(detector.observe("account-a", 5, 1)).toBe(false);
  });

  it("aggregates rapid reads into a bounded set of time buckets", () => {
    const detector = createExtractionRateDetector({
      maximumEntries: 2,
      windowMs: 600_000,
      readThreshold: 300,
      byteThreshold: 3_000,
    });

    for (let read = 0; read < 299; read += 1) {
      detector.observe("account-a", read * 2_000, 10);
    }

    expect(detector.retainedBucketCount).toBeLessThanOrEqual(61);
    expect(detector.observe("account-a", 598_001, 10)).toBe(true);
    expect(detector.retainedBucketCount).toBeLessThanOrEqual(61);
  });

  it("does not retain a private key in an alert-like result", () => {
    const detector = createExtractionRateDetector({
      maximumEntries: 10,
      windowMs: 60_000,
      readThreshold: 1,
      byteThreshold: 1,
    });

    expect(detector.observe("private-user-id", 1, 10)).toBe(true);
    expect(detector.getEvidence("private-user-id", 1)).toEqual({
      eventCount: 1,
      responseBytesRange: "0-1k",
      windowSeconds: 60,
    });
    expect(
      JSON.stringify(detector.getEvidence("private-user-id", 1)),
    ).not.toContain("private-user-id");
  });
});
