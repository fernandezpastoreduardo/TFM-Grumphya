export type RankingCountField = "count" | "weeklyCount";

export type RankingTabId = "weekly" | "allTime";

export interface RankingIdea {
  safeTitle: string;
  count: number;
}

export type RankingState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "success"; ideas: RankingIdea[] };

export interface RankingSource {
  endpoint: string;
  countField: RankingCountField;
  tabLabel: string;
  loadingLabel: string;
  listLabel: string;
  emptyMessage: string;
}
