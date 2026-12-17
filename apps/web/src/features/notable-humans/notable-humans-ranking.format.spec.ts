import { describe, expect, it } from "vitest";
import {
  formatApprovedIdeasWord,
  formatRankPosition,
} from "./notable-humans-ranking.format";

describe("formatApprovedIdeasWord", () => {
  it("uses the singular form for exactly one approved idea", () => {
    expect(formatApprovedIdeasWord(1)).toBe("aprobada");
  });

  it.each([0, 2, 18])("uses the plural form for %i approved ideas", (count) => {
    expect(formatApprovedIdeasWord(count)).toBe("aprobadas");
  });
});

describe("formatRankPosition", () => {
  it("shows a plain position for a unique place", () => {
    expect(formatRankPosition(1, false)).toEqual({
      visible: "1",
      spoken: "Puesto 1.",
    });
  });

  it("marks a shared place with an equals sign and says it is a tie", () => {
    expect(formatRankPosition(4, true)).toEqual({
      visible: "4=",
      spoken: "Puesto 4, empate.",
    });
  });

  it("keeps the visible and spoken labels in step for two-digit places", () => {
    expect(formatRankPosition(10, false)).toEqual({
      visible: "10",
      spoken: "Puesto 10.",
    });
    expect(formatRankPosition(10, true)).toEqual({
      visible: "10=",
      spoken: "Puesto 10, empate.",
    });
  });

  it("only adds the tie mark to the visible label when the place is shared", () => {
    const shared = formatRankPosition(3, true);
    const unique = formatRankPosition(3, false);

    expect(shared.visible.endsWith("=")).toBe(true);
    expect(unique.visible.endsWith("=")).toBe(false);
    expect(shared.spoken).toContain("empate");
    expect(unique.spoken).not.toContain("empate");
  });
});
