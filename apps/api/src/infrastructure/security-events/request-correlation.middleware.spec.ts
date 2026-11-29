import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  getRequestId,
  requestCorrelationMiddleware,
} from "./request-correlation.middleware";

const CLIENT_REQUEST_ID = "SYNTHETIC-CLIENT-REQUEST-ID";
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createRequest(headers: Record<string, string> = {}): Request {
  return { headers } as Request;
}

describe("request correlation middleware", () => {
  it("generates a fresh random ID and ignores the client supplied ID", () => {
    const request = createRequest({ "x-request-id": CLIENT_REQUEST_ID });
    const next = vi.fn();

    requestCorrelationMiddleware(request, {} as Response, next);

    const requestId = getRequestId(request);
    expect(requestId).toMatch(REQUEST_ID_PATTERN);
    expect(requestId).not.toBe(CLIENT_REQUEST_ID);
    expect(next).toHaveBeenCalledOnce();
  });

  it("keeps one ID for a request without sharing it with the next request", () => {
    const firstRequest = createRequest();
    const secondRequest = createRequest();

    requestCorrelationMiddleware(firstRequest, {} as Response, vi.fn());
    requestCorrelationMiddleware(secondRequest, {} as Response, vi.fn());

    expect(getRequestId(firstRequest)).toBeDefined();
    expect(getRequestId(secondRequest)).toBeDefined();
    expect(getRequestId(secondRequest)).not.toBe(getRequestId(firstRequest));
  });

  it("returns no identifier for an uncorrelated request", () => {
    expect(getRequestId(createRequest())).toBeUndefined();
  });
});
