import type { Connect } from "vite";
import { LIGHTHOUSE_BEST_USERS_RESPONSE } from "../features/notable-humans/lighthouse-fixtures";
import { LIGHTHOUSE_WORST_IDEAS_RESPONSES } from "../features/worst-ideas/lighthouse-fixtures";
import {
  LIGHTHOUSE_ACCREDITATION_RESPONSE,
  LIGHTHOUSE_ANONYMOUS_USAGE_RESPONSE,
  LIGHTHOUSE_ROAST_RANKING_RESPONSE,
} from "./lighthouse-preview-fixtures";

const ROAST_RANKING_PATH = "/api/roast-ranking";
const BEST_USERS_PATH = "/api/best-users";

function getFixture(
  method: string | undefined,
  pathname: string,
): object | undefined {
  if (method !== "GET") return undefined;
  if (
    pathname === `/api/accreditations/${LIGHTHOUSE_ACCREDITATION_RESPONSE.id}`
  ) {
    return LIGHTHOUSE_ACCREDITATION_RESPONSE;
  }
  if (pathname === ROAST_RANKING_PATH) return LIGHTHOUSE_ROAST_RANKING_RESPONSE;
  if (pathname === BEST_USERS_PATH) return LIGHTHOUSE_BEST_USERS_RESPONSE;
  return LIGHTHOUSE_WORST_IDEAS_RESPONSES.get(pathname);
}

export function createLighthousePreviewMiddleware(
  enabled: boolean,
): Connect.NextHandleFunction | undefined {
  if (!enabled) return undefined;

  return (request, response, next) => {
    const pathname = new URL(request.url ?? "/", "http://vite.local").pathname;
    if (
      request.method === "GET" &&
      pathname === "/__lighthouse/badge-widget.js"
    ) {
      response.setHeader(
        "Content-Type",
        "application/javascript; charset=utf-8",
      );
      response.setHeader("Cache-Control", "no-store");
      response.statusCode = 200;
      response.end("void 0;");
      return;
    }
    if (!pathname.startsWith("/api/")) return next();
    response.setHeader("Cache-Control", "no-store");
    if (
      request.method === "POST" &&
      (pathname === "/api/anonymous-analytics" ||
        pathname === "/api/auth/refresh")
    ) {
      response.statusCode = 204;
      response.end();
      return;
    }
    if (request.method === "POST" && pathname === "/api/anonymous-usage") {
      response.statusCode = 200;
      response.setHeader("Content-Type", "application/json; charset=utf-8");
      response.end(JSON.stringify(LIGHTHOUSE_ANONYMOUS_USAGE_RESPONSE));
      return;
    }
    const fixture = getFixture(request.method, pathname);
    if (!fixture) {
      response.statusCode = 404;
      response.end();
      return;
    }
    response.statusCode = 200;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify(fixture));
  };
}
