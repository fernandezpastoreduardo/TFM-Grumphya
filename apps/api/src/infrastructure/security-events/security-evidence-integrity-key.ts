import { hkdfSync } from "node:crypto";

const INTEGRITY_KEY_CONTEXT = "grumphya/security-alert-evidence/v1";
const INTEGRITY_KEY_LENGTH_BYTES = 32;

export function deriveSecurityEvidenceIntegrityKey(
  hostEventKey: Uint8Array,
): Buffer {
  if (hostEventKey.byteLength !== INTEGRITY_KEY_LENGTH_BYTES) {
    throw new TypeError("Security evidence integrity key source is invalid.");
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      hostEventKey,
      Buffer.alloc(0),
      INTEGRITY_KEY_CONTEXT,
      INTEGRITY_KEY_LENGTH_BYTES,
    ),
  );
}
