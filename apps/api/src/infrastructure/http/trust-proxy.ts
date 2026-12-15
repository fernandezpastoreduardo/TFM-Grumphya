const DISABLED_TRUST_PROXY_VALUES = new Set(["", "false"]);
const UNSAFE_TRUST_PROXY_VALUES = new Set(["true", "*", "all"]);

export const TRUST_PROXY_UNSAFE_MESSAGE =
  "TRUST_PROXY must list the trusted proxy addresses. 'true' or '*' would trust any client-supplied X-Forwarded-For header.";

/**
 * Express trusts client-supplied forwarding headers only for the proxy hops
 * named here. Wildcard values would let any client spoof its address.
 */
export function resolveTrustProxy(value: string | undefined): string | false {
  const normalized = (value ?? "").trim().toLowerCase();
  if (DISABLED_TRUST_PROXY_VALUES.has(normalized)) return false;
  if (UNSAFE_TRUST_PROXY_VALUES.has(normalized)) {
    throw new Error(TRUST_PROXY_UNSAFE_MESSAGE);
  }
  return value!.trim();
}
