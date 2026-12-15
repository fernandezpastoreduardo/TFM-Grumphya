import type { Request, Response } from "express";
import { readCookie } from "../infrastructure/http/read-cookie";
import { privateCookieOptions } from "../infrastructure/http/private-cookie-options";
import { AnonymousProfileRateLimitException } from "./anonymous-usage.service";
import type { AnonymousVisitor } from "./anonymous-usage.models";

export const VISITOR_COOKIE = "grumphya_anon";
const VISITOR_COOKIE_MAX_AGE = 400 * 24 * 60 * 60 * 1000;
const RETRY_AFTER_HEADER = "Retry-After";

export function readAnonymousVisitor(request: Request): AnonymousVisitor {
  return {
    cookieToken: readCookie(request, VISITOR_COOKIE),
    clientIp: request.ip ?? request.socket?.remoteAddress ?? "unknown",
  };
}

/**
 * Runs a quota-consuming action for an anonymous visitor. A profile issued
 * lazily during the action is delivered as a cookie even if the action fails,
 * so a retry keeps using the same profile instead of issuing another one.
 */
export async function runWithAnonymousVisitor<T>(
  visitor: AnonymousVisitor,
  response: Response,
  action: () => Promise<T>,
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof AnonymousProfileRateLimitException) {
      response.setHeader(RETRY_AFTER_HEADER, String(error.retryAfterSeconds));
    }
    throw error;
  } finally {
    if (visitor.issuedToken) {
      response.cookie(
        VISITOR_COOKIE,
        visitor.issuedToken,
        privateCookieOptions(VISITOR_COOKIE_MAX_AGE),
      );
    }
  }
}
