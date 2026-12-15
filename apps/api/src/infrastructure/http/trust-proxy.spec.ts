import { describe, expect, it } from "vitest";
import { resolveTrustProxy, TRUST_PROXY_UNSAFE_MESSAGE } from "./trust-proxy";

const PROXY_ADDRESS = "172.31.0.254/32";

describe("resolveTrustProxy", () => {
  it("disables trust when the variable is absent or false", () => {
    expect(resolveTrustProxy(undefined)).toBe(false);
    expect(resolveTrustProxy("")).toBe(false);
    expect(resolveTrustProxy("false")).toBe(false);
  });

  it("keeps the explicit proxy address list", () => {
    expect(resolveTrustProxy(PROXY_ADDRESS)).toBe(PROXY_ADDRESS);
  });

  it.each(["true", "TRUE", "*", "all"])(
    "rejects the wildcard value %s",
    (value) => {
      expect(() => resolveTrustProxy(value)).toThrow(
        TRUST_PROXY_UNSAFE_MESSAGE,
      );
    },
  );
});
