import { describe, expect, it, vi } from "vitest";
import { getRoastRanking } from "../features/roast/services/get-roast-ranking";
import { LIGHTHOUSE_BEST_USERS_RESPONSE } from "../features/notable-humans/lighthouse-fixtures";
import {
  LIGHTHOUSE_ACCREDITATION_RESPONSE,
  LIGHTHOUSE_ANONYMOUS_USAGE_RESPONSE,
  LIGHTHOUSE_ROAST_RANKING_RESPONSE,
} from "./lighthouse-preview-fixtures";
import { createLighthousePreviewMiddleware } from "./lighthouse-preview-middleware";

const ROAST_RANKING_PATH = "/api/roast-ranking";
const BEST_USERS_PATH = "/api/best-users";
const ROAST_RANKING_ENTRY_KEYS = ["avatarUrl", "roastMessagesSent", "username"];
const ROAST_RANKING_SIZE = 5;

type PreviewRequest = { method: string; url: string };
type PreviewResponse = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
};
type PreviewHandler = (
  request: PreviewRequest,
  response: PreviewResponse,
  next: () => void,
) => void;

function requestFixture(handler: PreviewHandler, method: string, url: string) {
  const headers = new Map<string, string>();
  let body: string | undefined;
  let nextCalled = false;
  const response: PreviewResponse = {
    statusCode: 200,
    setHeader(name, value) {
      headers.set(name, value);
    },
    end(value) {
      body = value;
    },
  };
  handler({ method, url }, response, () => {
    nextCalled = true;
  });
  return { status: response.statusCode, body, headers, nextCalled };
}

describe("Lighthouse preview fixtures", () => {
  it("does not install the fixture middleware outside the isolated preview", () => {
    expect(createLighthousePreviewMiddleware(false)).toBeUndefined();
  });

  it("serves only the public GET fixtures", () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;

    const ranking = requestFixture(handler, "GET", "/api/worst-ideas");
    expect(ranking.status).toBe(200);
    expect(JSON.parse(ranking.body ?? "")).toHaveLength(2);
    expect(ranking.headers.get("Cache-Control")).toBe("no-store");

    const bestUsers = requestFixture(handler, "GET", BEST_USERS_PATH);
    expect(bestUsers.status).toBe(200);
    expect(JSON.parse(bestUsers.body ?? "")).toEqual(
      LIGHTHOUSE_BEST_USERS_RESPONSE,
    );

    const accreditation = requestFixture(
      handler,
      "GET",
      `/api/accreditations/${LIGHTHOUSE_ACCREDITATION_RESPONSE.id}`,
    );
    expect(accreditation.status).toBe(200);
    expect(JSON.parse(accreditation.body ?? "").id).toBe(
      LIGHTHOUSE_ACCREDITATION_RESPONSE.id,
    );
  });

  it("serves a synthetic roast ranking that passes the public contract", () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;

    const ranking = requestFixture(handler, "GET", ROAST_RANKING_PATH);
    expect(ranking.status).toBe(200);
    expect(ranking.headers.get("Cache-Control")).toBe("no-store");
    const entries: unknown = JSON.parse(ranking.body ?? "");
    expect(entries).toEqual(LIGHTHOUSE_ROAST_RANKING_RESPONSE);
    expect(Array.isArray(entries)).toBe(true);
    if (!Array.isArray(entries)) return;
    expect(entries).toHaveLength(ROAST_RANKING_SIZE);
    for (const entry of entries as Record<string, unknown>[]) {
      expect(Object.keys(entry).sort()).toEqual(ROAST_RANKING_ENTRY_KEYS);
      expect(typeof entry.username).toBe("string");
      expect((entry.username as string).trim().length).toBeGreaterThan(0);
      expect(entry.username as string).toMatch(/sintetico/);
      expect(Number.isSafeInteger(entry.roastMessagesSent)).toBe(true);
      expect(entry.roastMessagesSent as number).toBeGreaterThan(0);
      expect(entry.avatarUrl).toBeNull();
    }
  });

  it("passes the roast ranking fixture through the real client validation", async () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;
    const ranking = requestFixture(handler, "GET", ROAST_RANKING_PATH);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(ranking.body, { status: 200 }));

    await expect(getRoastRanking()).resolves.toEqual(
      LIGHTHOUSE_ROAST_RANKING_RESPONSE,
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      ROAST_RANKING_PATH,
      expect.objectContaining({ credentials: "omit" }),
    );
    fetchSpy.mockRestore();
  });

  it("keeps unlisted API routes unavailable and passes non-API paths onward", () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;

    expect(
      requestFixture(handler, "GET", "/api/admin/web-quality").status,
    ).toBe(404);
    expect(requestFixture(handler, "POST", "/api/worst-ideas").status).toBe(
      404,
    );
    expect(requestFixture(handler, "POST", "/api/auth/refresh").status).toBe(
      204,
    );
    expect(requestFixture(handler, "GET", "/precios").nextCalled).toBe(true);
  });

  it("serves the badge stub locally for Lighthouse collection", () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;

    const badge = requestFixture(
      handler,
      "GET",
      "/__lighthouse/badge-widget.js",
    );
    expect(badge.status).toBe(200);
    expect(badge.body).toBe("void 0;");
    expect(badge.headers.get("Content-Type")).toBe(
      "application/javascript; charset=utf-8",
    );
  });

  it("serves a valid synthetic anonymous quota for the home page", () => {
    const handler = createLighthousePreviewMiddleware(true) as PreviewHandler;
    expect(handler).toBeDefined();
    if (!handler) return;

    const usage = requestFixture(handler, "POST", "/api/anonymous-usage");
    expect(usage.status).toBe(200);
    expect(JSON.parse(usage.body ?? "")).toEqual(
      LIGHTHOUSE_ANONYMOUS_USAGE_RESPONSE,
    );
    expect(usage.headers.get("Cache-Control")).toBe("no-store");
  });
});
