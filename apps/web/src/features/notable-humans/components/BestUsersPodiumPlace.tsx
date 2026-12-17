import type { RankedBestUser } from "../notable-humans-ranking.rules";
import {
  formatApprovedIdeasWord,
  formatRankPosition,
} from "../notable-humans-ranking.format";
import { BestUserAvatar } from "./BestUserAvatar";
import {
  BEST_USERS_FREE_PODIUM_TEXT,
  LAZY_AVATAR_FROM_SLOT_INDEX,
} from "./BestUsers.constants";

const PODIUM_CLASS = "humans-place";
const PODIUM_SLOT_CLASS_PREFIX = "is-podium-";
const FIRST_PLACE_CLASS = "is-first";
const FREE_CLASS = "is-free";

/** The visual order (2-1-3) is set in CSS; the DOM keeps places 1, 2, 3. */
export function getPodiumSlotClassName(slotIndex: number): string {
  return `${PODIUM_CLASS} ${PODIUM_SLOT_CLASS_PREFIX}${slotIndex + 1}`;
}

export function getPodiumPlaceClassName(
  slotIndex: number,
  hasUser: boolean,
): string {
  const classes = [getPodiumSlotClassName(slotIndex)];
  if (!hasUser) classes.push(FREE_CLASS);
  if (hasUser && slotIndex === 0) classes.push(FIRST_PLACE_CLASS);
  return classes.join(" ");
}

export function BestUsersPodiumPlace({
  slotIndex,
  ranked,
}: {
  slotIndex: number;
  ranked: RankedBestUser | null;
}) {
  const position = formatRankPosition(
    ranked?.position ?? slotIndex + 1,
    ranked?.isTied ?? false,
  );
  const loading = slotIndex >= LAZY_AVATAR_FROM_SLOT_INDEX ? "lazy" : "eager";

  return (
    <li className={getPodiumPlaceClassName(slotIndex, ranked !== null)}>
      <span className="human-medal" aria-hidden="true">
        {position.visible}
      </span>
      <span className="sr-only">{position.spoken}</span>
      {ranked ? (
        <>
          <BestUserAvatar
            username={ranked.user.username}
            avatarUrl={ranked.user.avatarUrl}
            size="podium"
            loading={loading}
          />
          <strong className="human-alias">@{ranked.user.username}</strong>
          <span className="approved-count">
            {ranked.user.approvedIdeasCount}
            <small>
              {` ${formatApprovedIdeasWord(ranked.user.approvedIdeasCount)}`}
            </small>
          </span>
        </>
      ) : (
        <>
          <span
            className="human-avatar human-avatar-podium is-empty"
            aria-hidden="true"
          />
          <span className="human-free-text">{BEST_USERS_FREE_PODIUM_TEXT}</span>
        </>
      )}
    </li>
  );
}
