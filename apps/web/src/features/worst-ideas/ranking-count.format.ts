import { TIMES_PLURAL, TIMES_SINGULAR } from "./worst-ideas.constants";

export function formatRankingCount(count: number): string {
  return count === 1 ? `1 ${TIMES_SINGULAR}` : `${count} ${TIMES_PLURAL}`;
}

/** Share of the bar filled by `count`, relative to the most repeated idea. */
export function getRankingBarShare(count: number, maxCount: number): number {
  if (maxCount <= 0) return 0;
  return count / maxCount;
}
