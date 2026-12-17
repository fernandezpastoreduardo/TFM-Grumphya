import type { RankedBestUser } from "../notable-humans-ranking.rules";
import {
  formatApprovedIdeasWord,
  formatRankPosition,
} from "../notable-humans-ranking.format";
import { BestUserAvatar } from "./BestUserAvatar";
import {
  BEST_USERS_FREE_SLOT_TEXT,
  LAZY_AVATAR_FROM_SLOT_INDEX,
} from "./BestUsers.constants";

export function BestUsersRow({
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

  if (!ranked) {
    return (
      <li className="humans-row is-free">
        <span className="human-rank" aria-hidden="true">
          {position.visible}
        </span>
        <span className="sr-only">{position.spoken}</span>
        <span
          className="human-avatar human-avatar-row is-empty"
          aria-hidden="true"
        />
        <span className="human-free-text">{BEST_USERS_FREE_SLOT_TEXT}</span>
      </li>
    );
  }

  return (
    <li className="humans-row">
      <span className="human-rank" aria-hidden="true">
        {position.visible}
      </span>
      <span className="sr-only">{position.spoken}</span>
      <BestUserAvatar
        username={ranked.user.username}
        avatarUrl={ranked.user.avatarUrl}
        size="row"
        loading={loading}
      />
      <strong className="human-alias">@{ranked.user.username}</strong>
      <span className="approved-count">
        {ranked.user.approvedIdeasCount}
        <small>
          {` ${formatApprovedIdeasWord(ranked.user.approvedIdeasCount)}`}
        </small>
      </span>
    </li>
  );
}
