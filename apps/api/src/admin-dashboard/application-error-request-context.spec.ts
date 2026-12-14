import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { requestCorrelationMiddleware } from "../infrastructure/security-events/request-correlation.middleware";
import { createApplicationErrorRequestContext } from "./application-error-request-context";

const PRIVATE_QUERY = "token=synthetic-secret";

function createRequest(input: Partial<Request>): Request {
  return {
    method: "GET",
    path: "/api/health",
    url: `/api/health?${PRIVATE_QUERY}`,
    headers: {},
    ip: "127.0.0.1",
    ...input,
  } as Request;
}

describe("createApplicationErrorRequestContext", () => {
  it("keeps bounded classifications and never stores raw user agents or query strings", () => {
    const request = createRequest({
      path: "/api/admin/application-errors/42",
      url: `/api/admin/application-errors/42?${PRIVATE_QUERY}`,
      method: "GET",
      headers: { "user-agent": "SyntheticCrawler/1.0" },
      ip: "203.0.113.8",
    });
    requestCorrelationMiddleware(request, {} as never, () => undefined);

    const context = createApplicationErrorRequestContext(request);

    expect(context).toMatchObject({
      route: "/api/admin/{resource}",
      method: "GET",
      actorClass: "admin",
      clientClass: "crawler",
      sourceClass: "non_loopback",
    });
    expect(context?.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
    );
    expect(JSON.stringify(context)).not.toContain("SyntheticCrawler");
    expect(JSON.stringify(context)).not.toContain(PRIVATE_QUERY);
    expect(JSON.stringify(context)).not.toContain("203.0.113.8");
  });

  it("identifies a local health probe without retaining its address", () => {
    const context = createApplicationErrorRequestContext(
      createRequest({
        ip: "::ffff:127.0.0.1",
        headers: { "user-agent": "node" },
      }),
    );

    expect(context).toMatchObject({
      route: "/api/health",
      method: "GET",
      actorClass: "anonymous",
      clientClass: "unknown",
      sourceClass: "loopback",
      requestId: null,
    });
  });

  it("does not create context when the request is unavailable", () => {
    expect(createApplicationErrorRequestContext(undefined)).toBeUndefined();
  });
});
