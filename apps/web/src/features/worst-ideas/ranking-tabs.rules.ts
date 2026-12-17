import type { RankingState, RankingTabId } from "./worst-ideas.models";

export const RANKING_TAB_IDS: readonly RankingTabId[] = ["weekly", "allTime"];

export const ARROW_RIGHT_KEY = "ArrowRight";
export const ARROW_LEFT_KEY = "ArrowLeft";
export const HOME_KEY = "Home";
export const END_KEY = "End";

const TAB_DOM_ID_PREFIX = "worst-ideas-tab-";
const PANEL_DOM_ID_PREFIX = "worst-ideas-panel-";

function isEmptySuccess(state: RankingState): boolean {
  return state.status === "success" && state.ideas.length === 0;
}

/**
 * The weekly tab is the default. An empty weekly ranking opens the all-time
 * tab only while the user has not picked a tab themselves.
 */
export function resolveActiveRankingTab({
  selectedTab,
  weeklyState,
}: {
  selectedTab: RankingTabId | null;
  weeklyState: RankingState;
}): RankingTabId {
  if (selectedTab) return selectedTab;
  return isEmptySuccess(weeklyState) ? "allTime" : "weekly";
}

/** WAI-ARIA tabs: arrows wrap around, Home and End jump to the ends. */
export function getNextRankingTab(
  current: RankingTabId,
  key: string,
): RankingTabId | null {
  const tabCount = RANKING_TAB_IDS.length;
  const currentIndex = RANKING_TAB_IDS.indexOf(current);
  switch (key) {
    case ARROW_RIGHT_KEY:
      return RANKING_TAB_IDS[(currentIndex + 1) % tabCount];
    case ARROW_LEFT_KEY:
      return RANKING_TAB_IDS[(currentIndex - 1 + tabCount) % tabCount];
    case HOME_KEY:
      return RANKING_TAB_IDS[0];
    case END_KEY:
      return RANKING_TAB_IDS[tabCount - 1];
    default:
      return null;
  }
}

export function getRankingTabDomId(id: RankingTabId): string {
  return `${TAB_DOM_ID_PREFIX}${id}`;
}

export function getRankingPanelDomId(id: RankingTabId): string {
  return `${PANEL_DOM_ID_PREFIX}${id}`;
}

/** Number of ideas a loaded ranking holds, or null while it is unknown. */
export function getLoadedIdeaCount(state: RankingState): number | null {
  return state.status === "success" ? state.ideas.length : null;
}
