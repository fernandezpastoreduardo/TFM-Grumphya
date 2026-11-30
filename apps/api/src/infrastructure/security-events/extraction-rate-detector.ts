type ReadBucket = {
  latestTimestampMs: number;
  reads: number;
  bytes: number;
};
type AccountWindow = { buckets: Map<number, ReadBucket>; alerted: boolean };

export type ExtractionRateDetectorOptions = {
  maximumEntries: number;
  windowMs: number;
  readThreshold: number;
  byteThreshold: number;
};

export type ExtractionRateDetector = {
  observe: (
    accountKey: string,
    timestampMs: number,
    responseBytes: number,
  ) => boolean;
  getEvidence: (
    accountKey: string,
    timestampMs: number,
  ) => ExtractionEvidenceSummary | null;
  readonly size: number;
  readonly retainedBucketCount: number;
};

export type ExtractionEvidenceSummary = {
  eventCount: number;
  responseBytesRange: "0-1k" | "1k-10k" | "10k-100k" | "100k+";
  windowSeconds: number;
};

const BUCKET_COUNT = 60;
const MAX_BUCKET_OVERLAP = 61;

export function createExtractionRateDetector(
  options: ExtractionRateDetectorOptions,
): ExtractionRateDetector {
  validateOptions(options);
  const accounts = new Map<string, AccountWindow>();
  const bucketDurationMs = Math.ceil(options.windowMs / BUCKET_COUNT);

  function observe(
    accountKey: string,
    timestampMs: number,
    responseBytes: number,
  ): boolean {
    if (
      !accountKey ||
      !Number.isFinite(timestampMs) ||
      !isByteCount(responseBytes)
    ) {
      return false;
    }
    expireOldAccounts(timestampMs);
    const accountWindow = getAccountWindow(accountKey);
    const windowStart = timestampMs - options.windowMs;
    expireOldBuckets(accountWindow, windowStart);
    addRead(accountWindow, timestampMs, responseBytes);
    const hasThreshold = isThresholdExceeded(accountWindow, options);
    const isNewAlert = hasThreshold && !accountWindow.alerted;
    accountWindow.alerted = hasThreshold;
    return isNewAlert;
  }

  function getEvidence(
    accountKey: string,
    timestampMs: number,
  ): ExtractionEvidenceSummary | null {
    if (!accountKey || !Number.isFinite(timestampMs)) return null;
    const accountWindow = accounts.get(accountKey);
    if (!accountWindow) return null;
    expireOldBuckets(accountWindow, timestampMs - options.windowMs);
    let eventCount = 0;
    let responseBytes = 0;
    for (const bucket of accountWindow.buckets.values()) {
      eventCount = Math.min(Number.MAX_SAFE_INTEGER, eventCount + bucket.reads);
      responseBytes = Math.min(
        Number.MAX_SAFE_INTEGER,
        responseBytes + bucket.bytes,
      );
    }
    return {
      eventCount,
      responseBytesRange: getResponseBytesRange(responseBytes),
      windowSeconds: Math.ceil(options.windowMs / 1_000),
    };
  }

  function expireOldAccounts(nowMs: number): void {
    for (const [accountKey, accountWindow] of accounts) {
      expireOldBuckets(accountWindow, nowMs - options.windowMs);
      if (accountWindow.buckets.size === 0) accounts.delete(accountKey);
    }
  }

  function expireOldBuckets(
    accountWindow: AccountWindow,
    windowStart: number,
  ): void {
    for (const [bucketIndex, bucket] of accountWindow.buckets) {
      if (bucket.latestTimestampMs < windowStart) {
        accountWindow.buckets.delete(bucketIndex);
      }
    }
  }

  function addRead(
    accountWindow: AccountWindow,
    timestampMs: number,
    responseBytes: number,
  ): void {
    const bucketIndex = Math.floor(timestampMs / bucketDurationMs);
    const existing = accountWindow.buckets.get(bucketIndex);
    if (existing) {
      existing.latestTimestampMs = Math.max(
        existing.latestTimestampMs,
        timestampMs,
      );
      existing.reads = Math.min(Number.MAX_SAFE_INTEGER, existing.reads + 1);
      existing.bytes = Math.min(
        Number.MAX_SAFE_INTEGER,
        existing.bytes + responseBytes,
      );
      return;
    }
    if (accountWindow.buckets.size >= MAX_BUCKET_OVERLAP) {
      const oldestBucketIndex = [...accountWindow.buckets.keys()].reduce(
        (oldest, index) => Math.min(oldest, index),
        Number.POSITIVE_INFINITY,
      );
      if (Number.isFinite(oldestBucketIndex)) {
        accountWindow.buckets.delete(oldestBucketIndex);
      }
    }
    accountWindow.buckets.set(bucketIndex, {
      latestTimestampMs: timestampMs,
      reads: 1,
      bytes: responseBytes,
    });
  }

  function getAccountWindow(accountKey: string): AccountWindow {
    const existing = accounts.get(accountKey);
    if (existing) {
      accounts.delete(accountKey);
      accounts.set(accountKey, existing);
      return existing;
    }
    if (accounts.size >= options.maximumEntries) {
      const leastRecentlyUsedKey = accounts.keys().next().value;
      if (leastRecentlyUsedKey !== undefined)
        accounts.delete(leastRecentlyUsedKey);
    }
    const accountWindow = {
      buckets: new Map<number, ReadBucket>(),
      alerted: false,
    };
    accounts.set(accountKey, accountWindow);
    return accountWindow;
  }

  return {
    observe,
    getEvidence,
    get size() {
      return accounts.size;
    },
    get retainedBucketCount() {
      return [...accounts.values()].reduce(
        (total, accountWindow) => total + accountWindow.buckets.size,
        0,
      );
    },
  };
}

function getResponseBytesRange(
  responseBytes: number,
): ExtractionEvidenceSummary["responseBytesRange"] {
  if (responseBytes < 1_024) return "0-1k";
  if (responseBytes < 10 * 1_024) return "1k-10k";
  if (responseBytes < 100 * 1_024) return "10k-100k";
  return "100k+";
}

function validateOptions(options: ExtractionRateDetectorOptions): void {
  const optionValues = [
    options.maximumEntries,
    options.windowMs,
    options.readThreshold,
    options.byteThreshold,
  ];
  if (
    optionValues.some((value) => !Number.isSafeInteger(value) || value <= 0)
  ) {
    throw new TypeError(
      "Extraction detector limits must be positive integers.",
    );
  }
}

function isByteCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isThresholdExceeded(
  accountWindow: AccountWindow,
  options: ExtractionRateDetectorOptions,
): boolean {
  let totalReads = 0;
  let totalBytes = 0;
  for (const bucket of accountWindow.buckets.values()) {
    totalReads = Math.min(options.readThreshold, totalReads + bucket.reads);
    totalBytes = Math.min(options.byteThreshold, totalBytes + bucket.bytes);
    if (
      totalReads >= options.readThreshold &&
      totalBytes >= options.byteThreshold
    ) {
      return true;
    }
  }
  return false;
}
