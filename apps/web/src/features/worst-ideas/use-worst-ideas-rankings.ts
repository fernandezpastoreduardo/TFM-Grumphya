import { useState } from "react";
import { RANKING_SOURCES } from "./worst-ideas.constants";
import type { RankingTabId } from "./worst-ideas.models";
import { useWorstIdeasRanking } from "./use-worst-ideas-ranking";
import { resolveActiveRankingTab } from "./ranking-tabs.rules";

/** Owns the tab selection and both public rankings shown in the card. */
export function useWorstIdeasRankings() {
  const [selectedTab, setSelectedTab] = useState<RankingTabId | null>(null);
  const weekly = useWorstIdeasRanking(
    RANKING_SOURCES.weekly.endpoint,
    RANKING_SOURCES.weekly.countField,
  );
  const allTime = useWorstIdeasRanking(
    RANKING_SOURCES.allTime.endpoint,
    RANKING_SOURCES.allTime.countField,
  );
  const activeTab = resolveActiveRankingTab({
    selectedTab,
    weeklyState: weekly.state,
  });

  return {
    activeTab,
    selectTab: setSelectedTab,
    rankings: { weekly, allTime },
  };
}
