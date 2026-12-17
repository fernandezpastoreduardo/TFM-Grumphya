import { describe, expect, it } from "vitest";
import { MAX_BEST_USERS } from "./services/get-best-list-best-users";
import {
  assignCompetitionRanks,
  buildRankingSlots,
} from "./notable-humans-ranking.rules";

const countedUsers = (counts: number[]) =>
  counts.map((approvedIdeasCount, index) => ({
    username: `user-${index + 1}`,
    approvedIdeasCount,
  }));

describe("assignCompetitionRanks", () => {
  it("gives standard competition positions and skips the place after a tie", () => {
    const ranked = assignCompetitionRanks(
      countedUsers([28, 20, 8, 3, 3, 2, 2, 1]),
    );

    expect(ranked.map(({ position }) => position)).toEqual([
      1, 2, 3, 4, 4, 6, 6, 8,
    ]);
  });

  it("marks only the users whose approval count is shared", () => {
    const ranked = assignCompetitionRanks(countedUsers([9, 5, 5, 1]));

    expect(ranked.map(({ isTied }) => isTied)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("keeps a unique position for every user without ties", () => {
    const ranked = assignCompetitionRanks(countedUsers([5, 4, 3]));

    expect(ranked.map(({ position }) => position)).toEqual([1, 2, 3]);
    expect(ranked.every(({ isTied }) => !isTied)).toBe(true);
  });

  it("ranks a full tie at the first position for everyone", () => {
    const ranked = assignCompetitionRanks(countedUsers([7, 7, 7]));

    expect(ranked.map(({ position }) => position)).toEqual([1, 1, 1]);
    expect(ranked.every(({ isTied }) => isTied)).toBe(true);
  });

  it("sorts by approval count before assigning positions", () => {
    const ranked = assignCompetitionRanks(countedUsers([2, 9, 2]));

    expect(ranked.map(({ user }) => user.approvedIdeasCount)).toEqual([
      9, 2, 2,
    ]);
    expect(ranked.map(({ position }) => position)).toEqual([1, 2, 2]);
  });

  it("returns an empty list when nobody is ranked", () => {
    expect(assignCompetitionRanks([])).toEqual([]);
  });

  it("shares the third place across the podium boundary", () => {
    const ranked = assignCompetitionRanks(countedUsers([10, 8, 5, 5, 3]));

    expect(ranked.map(({ position }) => position)).toEqual([1, 2, 3, 3, 5]);
    expect(ranked.map(({ isTied }) => isTied)).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
  });

  it("does not mutate the input order", () => {
    const users = countedUsers([2, 9, 2]);
    const snapshot = users.map((user) => ({ ...user }));

    assignCompetitionRanks(users);

    expect(users).toEqual(snapshot);
  });
});

describe("buildRankingSlots", () => {
  it("always returns MAX_BEST_USERS slots, filling the empty ones with null", () => {
    const slots = buildRankingSlots(countedUsers([4, 2]));

    expect(slots).toHaveLength(MAX_BEST_USERS);
    expect(slots.slice(2).every((slot) => slot === null)).toBe(true);
    expect(slots[0]?.user.approvedIdeasCount).toBe(4);
  });

  it("returns only empty slots when nobody is ranked", () => {
    const slots = buildRankingSlots([]);

    expect(slots).toHaveLength(MAX_BEST_USERS);
    expect(slots.every((slot) => slot === null)).toBe(true);
  });

  it("marks every visible slot as tied when all users share a count", () => {
    const users = countedUsers(Array.from({ length: MAX_BEST_USERS }, () => 4));
    const slots = buildRankingSlots(users);

    expect(slots.every((slot) => slot !== null)).toBe(true);
    expect(slots.map((slot) => slot?.position)).toEqual(
      Array.from({ length: MAX_BEST_USERS }, () => 1),
    );
    expect(slots.every((slot) => slot?.isTied === true)).toBe(true);
  });

  it("drops users beyond the tenth place even when they share a count with a visible one", () => {
    const counts = [20, ...Array.from({ length: MAX_BEST_USERS }, () => 5)];
    const slots = buildRankingSlots(countedUsers(counts));

    expect(slots).toHaveLength(MAX_BEST_USERS);
    expect(slots[MAX_BEST_USERS - 1]?.position).toBe(2);
    expect(slots[MAX_BEST_USERS - 1]?.isTied).toBe(true);
    expect(slots.map((slot) => slot?.user.username)).not.toContain(
      `user-${MAX_BEST_USERS + 1}`,
    );
  });

  it("keeps at most MAX_BEST_USERS ranked users", () => {
    const counts = Array.from(
      { length: MAX_BEST_USERS + 2 },
      (_, index) => 30 - index,
    );
    const slots = buildRankingSlots(countedUsers(counts));

    expect(slots).toHaveLength(MAX_BEST_USERS);
    expect(slots.every((slot) => slot !== null)).toBe(true);
  });
});
