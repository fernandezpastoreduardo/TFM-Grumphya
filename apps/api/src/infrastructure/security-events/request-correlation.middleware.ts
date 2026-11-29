import { randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";

const requestIds = new WeakMap<Request, string>();

export const requestCorrelationMiddleware: RequestHandler = (
  request,
  _response,
  next,
) => {
  requestIds.set(request, randomUUID());
  next();
};

export function getRequestId(request: Request): string | undefined {
  return requestIds.get(request);
}
