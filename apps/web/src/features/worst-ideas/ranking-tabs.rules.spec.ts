import { describe, expect, it } from "vitest";
import {
  ARROW_LEFT_KEY,
  ARROW_RIGHT_KEY,
  END_KEY,
  HOME_KEY,
  getNextRankingTab,
  getRankingPanelDomId,
  getLoadedIdeaCount,
  getRankingTabDomId,
  resolveActiveRankingTab,
} from "./ranking-tabs.rules";
import type { RankingState } from "./worst-ideas.models";

const LOADING: RankingState = { status: "loading" };
const ERROR: RankingState = { status: "error" };
const EMPTY: RankingState = { status: "success", ideas: [] };
const FILLED: RankingState = {
  status: "success",
  ideas: [{ safeTitle: "Una suscripción a los lunes", count: 4 }],
};

describe("resolveActiveRankingTab", () => {
  it("starts on the weekly tab while the weekly ranking is loading", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: null, weeklyState: LOADING }),
    ).toBe("weekly");
  });

  it("falls back to the all-time tab when the weekly ranking loads empty and the user has not chosen", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: null, weeklyState: EMPTY }),
    ).toBe("allTime");
  });

  it("keeps the weekly tab when the weekly ranking has ideas", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: null, weeklyState: FILLED }),
    ).toBe("weekly");
  });

  it("keeps the weekly tab on error so the retry action stays where the user expects it", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: null, weeklyState: ERROR }),
    ).toBe("weekly");
  });

  it("respects an explicit user choice even when the weekly ranking is empty", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: "weekly", weeklyState: EMPTY }),
    ).toBe("weekly");
  });

  it("respects an explicit choice of the all-time tab", () => {
    expect(
      resolveActiveRankingTab({ selectedTab: "allTime", weeklyState: FILLED }),
    ).toBe("allTime");
  });
});

describe("getNextRankingTab", () => {
  it.each([
    [ARROW_RIGHT_KEY, "weekly", "allTime"],
    [ARROW_RIGHT_KEY, "allTime", "weekly"],
    [ARROW_LEFT_KEY, "allTime", "weekly"],
    [ARROW_LEFT_KEY, "weekly", "allTime"],
    [HOME_KEY, "allTime", "weekly"],
    [END_KEY, "weekly", "allTime"],
  ] as const)("moves from %s on %s to %s", (key, current, expected) => {
    expect(getNextRankingTab(current, key)).toBe(expected);
  });

  it("ignores keys that do not move between tabs", () => {
    expect(getNextRankingTab("weekly", "Enter")).toBeNull();
  });
});

describe("getLoadedIdeaCount", () => {
  it("leaves the count unknown while the ranking is loading or failed", () => {
    expect(getLoadedIdeaCount(LOADING)).toBeNull();
    expect(getLoadedIdeaCount(ERROR)).toBeNull();
  });

  it("reports zero for a loaded empty ranking, not an unknown count", () => {
    expect(getLoadedIdeaCount(EMPTY)).toBe(0);
  });

  it("counts the ideas of a loaded ranking", () => {
    expect(getLoadedIdeaCount(FILLED)).toBe(1);
  });
});

describe("ranking tab DOM ids", () => {
  it("derives distinct ids for each tab and its panel", () => {
    expect(getRankingTabDomId("weekly")).toBe("worst-ideas-tab-weekly");
    expect(getRankingPanelDomId("weekly")).toBe("worst-ideas-panel-weekly");
    expect(getRankingTabDomId("allTime")).not.toBe(
      getRankingTabDomId("weekly"),
    );
  });
});
