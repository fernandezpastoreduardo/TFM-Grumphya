import { isIP } from "node:net";

const USER_AGENT_MAX_LENGTH = 512;
const HTTP_METHOD_PATTERN = /^[A-Z]{1,16}$/u;

export type SecurityRequestContext = {
  sourceIp: string | null;
  method: string;
  userAgent: string | null;
  technicalIdentity?: {
    issuer: string;
    subject: string;
    domain: string;
    hostname: string;
    keyId: string;
  };
};

export function parseSecurityRequestContext(
  input: unknown,
): SecurityRequestContext {
  if (!isRecord(input)) {
    throw new TypeError("Security request context is invalid.");
  }
  const allowedFields = [
    "sourceIp",
    "method",
    "userAgent",
    "technicalIdentity",
  ];
  if (
    Object.keys(input).some((key) => !allowedFields.includes(key)) ||
    !Object.hasOwn(input, "sourceIp") ||
    !Object.hasOwn(input, "method") ||
    !Object.hasOwn(input, "userAgent") ||
    !(
      input.sourceIp === null ||
      (typeof input.sourceIp === "string" && isIP(input.sourceIp) !== 0)
    ) ||
    typeof input.method !== "string" ||
    !HTTP_METHOD_PATTERN.test(input.method) ||
    !(
      input.userAgent === null ||
      (typeof input.userAgent === "string" &&
        input.userAgent.length <= USER_AGENT_MAX_LENGTH &&
        !hasControlCharacters(input.userAgent))
    )
  ) {
    throw new TypeError("Security request context is invalid.");
  }

  const requestContext: SecurityRequestContext = {
    sourceIp: input.sourceIp,
    method: input.method,
    userAgent: input.userAgent,
  };
  if (!Object.hasOwn(input, "technicalIdentity")) return requestContext;

  const identity = input.technicalIdentity;
  if (!isRecord(identity)) {
    throw new TypeError("Security technical identity is invalid.");
  }
  const identityFields = ["issuer", "subject", "domain", "hostname", "keyId"];
  if (
    Object.keys(identity).length !== identityFields.length ||
    identityFields.some(
      (field) =>
        typeof identity[field] !== "string" ||
        identity[field].length < 1 ||
        identity[field].length > 128,
    )
  ) {
    throw new TypeError("Security technical identity is invalid.");
  }
  requestContext.technicalIdentity = {
    issuer: identity.issuer as string,
    subject: identity.subject as string,
    domain: identity.domain as string,
    hostname: identity.hostname as string,
    keyId: identity.keyId as string,
  };
  return requestContext;
}

export function sanitizeSecurityUserAgent(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const withoutControls = Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("");
  return withoutControls.slice(0, USER_AGENT_MAX_LENGTH);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}
