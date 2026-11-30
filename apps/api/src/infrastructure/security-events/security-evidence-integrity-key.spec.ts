import { describe, expect, it } from "vitest";
import { deriveSecurityEvidenceIntegrityKey } from "./security-evidence-integrity-key";

const HOST_EVENT_KEY = Buffer.from("01234567890123456789012345678901");

describe("security evidence integrity key derivation", () => {
  it("derives a deterministic key distinct from the event HMAC key", () => {
    const first = deriveSecurityEvidenceIntegrityKey(HOST_EVENT_KEY);
    const second = deriveSecurityEvidenceIntegrityKey(HOST_EVENT_KEY);

    expect(first).toHaveLength(32);
    expect(first).toEqual(second);
    expect(first).not.toEqual(HOST_EVENT_KEY);
  });

  it("rejects a source key of the wrong size", () => {
    expect(() => deriveSecurityEvidenceIntegrityKey(Buffer.alloc(31))).toThrow(
      TypeError,
    );
  });
});
