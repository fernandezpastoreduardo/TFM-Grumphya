import { SkeletonBlock } from "../../../shared/components/loading-skeleton";
import {
  formatRankingCount,
  getRankingBarShare,
} from "../ranking-count.format";
import {
  MAX_RANKING_ITEMS,
  PINNED_RANKING_POSITIONS,
  RANKING_FREE_SLOT_TEXT,
} from "../worst-ideas.constants";
import type { RankingIdea } from "../worst-ideas.models";

const RANKING_SLOTS_CLASS = "ranking-slots";
const PINNED_SLOT_CLASS = "is-pinned";
const FREE_SLOT_CLASS = "is-free";

/** Shared by the loaded list and the skeleton so both keep identical heights. */
export function getRankingSlotClassName(index: number, isFree = false): string {
  const classes = ["ranking-slot"];
  if (index < PINNED_RANKING_POSITIONS) classes.push(PINNED_SLOT_CLASS);
  if (isFree) classes.push(FREE_SLOT_CLASS);
  return classes.join(" ");
}

function formatPosition(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function RankingPosition({ index }: { index: number }) {
  return (
    <span className="ranking-position" aria-hidden="true">
      {formatPosition(index)}
    </span>
  );
}

function RankingIdeaSlot({
  idea,
  index,
  maxCount,
}: {
  idea: RankingIdea;
  index: number;
  maxCount: number;
}) {
  const share = getRankingBarShare(idea.count, maxCount);
  return (
    <li className={getRankingSlotClassName(index)}>
      <RankingPosition index={index} />
      <span className="ranking-title">{idea.safeTitle}</span>
      <span className="ranking-count">
        <span className="ranking-count-text">
          {formatRankingCount(idea.count)}
        </span>
        <span className="ranking-bar" aria-hidden="true">
          <span
            className="ranking-bar-fill"
            style={{ width: `${share * 100}%` }}
          />
        </span>
      </span>
    </li>
  );
}

function RankingFreeSlot({ index }: { index: number }) {
  return (
    <li className={getRankingSlotClassName(index, true)}>
      <RankingPosition index={index} />
      <span className="ranking-free-text">{RANKING_FREE_SLOT_TEXT}</span>
    </li>
  );
}

export function RankingSlots({
  ideas,
  label,
}: {
  ideas: RankingIdea[];
  label: string;
}) {
  const visibleIdeas = ideas.slice(0, MAX_RANKING_ITEMS);
  const maxCount = visibleIdeas.reduce(
    (max, idea) => Math.max(max, idea.count),
    0,
  );

  return (
    <ol className={RANKING_SLOTS_CLASS} aria-label={label}>
      {Array.from({ length: MAX_RANKING_ITEMS }, (_, index) => {
        const idea = visibleIdeas[index];
        return idea ? (
          <RankingIdeaSlot
            key={`${idea.safeTitle}-${index}`}
            idea={idea}
            index={index}
            maxCount={maxCount}
          />
        ) : (
          <RankingFreeSlot key={`free-${index}`} index={index} />
        );
      })}
    </ol>
  );
}

export function RankingSlotsSkeleton() {
  return (
    <div className={RANKING_SLOTS_CLASS}>
      {Array.from({ length: MAX_RANKING_ITEMS }, (_, index) => (
        <div className={getRankingSlotClassName(index)} key={index}>
          <SkeletonBlock className="skeleton-ranking-position" />
          <SkeletonBlock className="skeleton-ranking-title" />
          <SkeletonBlock className="skeleton-ranking-count" />
        </div>
      ))}
    </div>
  );
}
