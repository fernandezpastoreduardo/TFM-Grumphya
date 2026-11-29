import { createHmac, timingSafeEqual } from "node:crypto";
import { parseSecurityEvent, type SecurityEvent } from "./security-event";

const EVENT_HMAC_ALGORITHM = "sha256";
const EVENT_HMAC_KEY_BYTES = 32;
const EVENT_HMAC_KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const EVENT_HMAC_SIGNATURE_PATTERN = /^[0-9a-f]{64}$/u;
const MAX_AUTHENTICATED_EVENT_BYTES = 4 * 1024;
const AUTHENTICATED_EVENT_FIELDS = ["event", "signature"] as const;

type AuthenticatedSecurityEvent = {
  event: SecurityEvent;
  signature: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function serializeEvent(event: SecurityEvent): Buffer {
  return Buffer.from(JSON.stringify(event), "utf8");
}

function calculateSignature(event: SecurityEvent, key: Uint8Array): Buffer {
  return createHmac(EVENT_HMAC_ALGORITHM, key)
    .update(serializeEvent(event))
    .digest();
}

export function parseSecurityEventHmacKey(
  keyContents: unknown,
): Buffer | undefined {
  if (typeof keyContents !== "string") {
    return undefined;
  }

  const encodedKey = keyContents.replace(/\r?\n$/u, "");
  if (!EVENT_HMAC_KEY_PATTERN.test(encodedKey)) {
    return undefined;
  }

  const key = Buffer.from(encodedKey, "base64url");
  if (
    key.byteLength !== EVENT_HMAC_KEY_BYTES ||
    key.toString("base64url") !== encodedKey
  ) {
    return undefined;
  }

  return key;
}

export function createAuthenticatedSecurityEventMessage(
  eventInput: unknown,
  key: Uint8Array,
): Buffer {
  if (key.byteLength !== EVENT_HMAC_KEY_BYTES) {
    throw new TypeError("Security event authentication key is invalid.");
  }
  const event = parseSecurityEvent(eventInput);
  const message: AuthenticatedSecurityEvent = {
    event,
    signature: calculateSignature(event, key).toString("hex"),
  };
  return Buffer.from(JSON.stringify(message), "utf8");
}

export function verifyAuthenticatedSecurityEventMessage(
  messageBytes: Uint8Array,
  key: Uint8Array,
): SecurityEvent | undefined {
  if (
    key.byteLength !== EVENT_HMAC_KEY_BYTES ||
    messageBytes.byteLength === 0 ||
    messageBytes.byteLength > MAX_AUTHENTICATED_EVENT_BYTES
  ) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(messageBytes),
    );
    if (!isRecord(parsed)) {
      return undefined;
    }

    const fields = Object.keys(parsed);
    if (
      fields.length !== AUTHENTICATED_EVENT_FIELDS.length ||
      AUTHENTICATED_EVENT_FIELDS.some((field) => !(field in parsed)) ||
      typeof parsed.signature !== "string" ||
      !EVENT_HMAC_SIGNATURE_PATTERN.test(parsed.signature)
    ) {
      return undefined;
    }

    const event = parseSecurityEvent(parsed.event);
    const providedSignature = Buffer.from(parsed.signature, "hex");
    const expectedSignature = calculateSignature(event, key);
    if (!timingSafeEqual(providedSignature, expectedSignature)) {
      return undefined;
    }

    return event;
  } catch {
    return undefined;
  }
}
