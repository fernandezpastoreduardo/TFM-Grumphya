import {
  MAX_BEST_USERS,
  type BestUserItem,
} from "./services/get-best-list-best-users";

export type RankedBestUser = {
  user: BestUserItem;
  /** Standard competition position: shared places skip the following ones. */
  position: number;
  /** True when another user shares this approval count. */
  isTied: boolean;
};

/** Sorts by approval count and assigns standard competition ranks (1, 2, 2, 4). */
export function assignCompetitionRanks(
  users: readonly BestUserItem[],
): RankedBestUser[] {
  const sorted = [...users].sort(
    (left, right) => right.approvedIdeasCount - left.approvedIdeasCount,
  );
  const positions: number[] = [];

  sorted.forEach((user, index) => {
    const previous = sorted[index - 1];
    const sharesPreviousCount =
      previous !== undefined &&
      previous.approvedIdeasCount === user.approvedIdeasCount;
    positions.push(sharesPreviousCount ? positions[index - 1]! : index + 1);
  });

  return sorted.map((user, index) => ({
    user,
    position: positions[index]!,
    isTied:
      sorted.filter(
        (other) => other.approvedIdeasCount === user.approvedIdeasCount,
      ).length > 1,
  }));
}

/** Always MAX_BEST_USERS slots, in rank order; empty places are null. */
export function buildRankingSlots(
  users: readonly BestUserItem[],
): Array<RankedBestUser | null> {
  const ranked = assignCompetitionRanks(users).slice(0, MAX_BEST_USERS);
  return Array.from(
    { length: MAX_BEST_USERS },
    (_, index) => ranked[index] ?? null,
  );
}
