import { describe, expect, it } from "vitest";
import { formatRankingCount, getRankingBarShare } from "./ranking-count.format";

describe("formatRankingCount", () => {
  it("uses the singular form for exactly one reception", () => {
    expect(formatRankingCount(1)).toBe("1 vez");
  });

  it.each([0, 2, 14])("uses the plural form for %i receptions", (count) => {
    expect(formatRankingCount(count)).toBe(`${count} veces`);
  });
});

describe("getRankingBarShare", () => {
  it("scales each count against the most repeated idea", () => {
    expect(getRankingBarShare(7, 14)).toBe(0.5);
    expect(getRankingBarShare(14, 14)).toBe(1);
  });

  it("returns zero when there is no maximum to compare against", () => {
    expect(getRankingBarShare(0, 0)).toBe(0);
  });
});
