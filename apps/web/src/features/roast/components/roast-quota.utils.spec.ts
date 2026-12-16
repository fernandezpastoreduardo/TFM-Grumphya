import { describe, expect, it } from "vitest";
import { GLOVE_DISPLAY_MAX, GLOVE_STATE } from "./roast-quota.constants";
import { getRoastQuotaDisplay } from "./roast-quota.utils";

const FREE_LIMIT = 3;
const FALTON_LIMIT = 11;

describe("getRoastQuotaDisplay", () => {
  it("shows one glove per free roast with the used ones marked", () => {
    expect(getRoastQuotaDisplay(false, 1, FREE_LIMIT)).toEqual({
      kind: "gloves",
      gloves: [GLOVE_STATE.AVAILABLE, GLOVE_STATE.USED, GLOVE_STATE.USED],
    });
  });

  it("marks every glove as pending while the remaining count is unknown", () => {
    expect(getRoastQuotaDisplay(false, null, FREE_LIMIT)).toEqual({
      kind: "gloves",
      gloves: [GLOVE_STATE.PENDING, GLOVE_STATE.PENDING, GLOVE_STATE.PENDING],
    });
  });

  it("uses a compact count instead of many gloves for larger quotas", () => {
    expect(GLOVE_DISPLAY_MAX).toBeLessThan(FALTON_LIMIT);
    expect(getRoastQuotaDisplay(false, 8, FALTON_LIMIT)).toEqual({
      kind: "count",
      remaining: 8,
      limit: FALTON_LIMIT,
    });
  });

  it("reports unlimited usage for the admin account", () => {
    expect(getRoastQuotaDisplay(true, 0, Number.POSITIVE_INFINITY)).toEqual({
      kind: "unlimited",
    });
  });
});
