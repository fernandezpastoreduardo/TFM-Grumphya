import { GLOVE_DISPLAY_MAX, GLOVE_STATE } from "./roast-quota.constants";

export type GloveState = (typeof GLOVE_STATE)[keyof typeof GLOVE_STATE];

export type RoastQuotaDisplay =
  | { kind: "unlimited" }
  | { kind: "count"; remaining: number | null; limit: number }
  | { kind: "gloves"; gloves: GloveState[] };

export function getRoastQuotaDisplay(
  isAdmin: boolean,
  remaining: number | null,
  limit: number,
): RoastQuotaDisplay {
  if (isAdmin) return { kind: "unlimited" };
  if (limit > GLOVE_DISPLAY_MAX) {
    return { kind: "count", remaining, limit };
  }
  if (remaining === null) {
    return {
      kind: "gloves",
      gloves: Array.from({ length: limit }, () => GLOVE_STATE.PENDING),
    };
  }
  return {
    kind: "gloves",
    gloves: Array.from({ length: limit }, (_, index) =>
      index < remaining ? GLOVE_STATE.AVAILABLE : GLOVE_STATE.USED,
    ),
  };
}
