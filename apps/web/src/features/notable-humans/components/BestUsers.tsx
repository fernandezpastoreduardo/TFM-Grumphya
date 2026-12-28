import { buildRankingSlots } from "../notable-humans-ranking.rules";
import {
  BEST_USERS_EMPTY_MESSAGE,
  BEST_USERS_ERROR_MESSAGE,
  BEST_USERS_RETRY_LABEL,
} from "./BestUsers.constants";
import type { BestUsersProps } from "./BestUsers.models";
import { BestUsersSkeleton } from "./BestUsersSkeleton";
import { BestUsersSlots } from "./BestUsersSlots";

function BestUsersMessage({ state, onRetry }: BestUsersProps) {
  switch (state.status) {
    case "error":
      return (
        <div className="humans-ranking-message" role="alert">
          <p>{BEST_USERS_ERROR_MESSAGE}</p>
          <button
            className="primary-submit-button standard-button"
            type="button"
            onClick={onRetry}
          >
            {BEST_USERS_RETRY_LABEL}
          </button>
        </div>
      );
    case "empty":
      return (
        <p className="humans-ranking-message" role="status">
          {BEST_USERS_EMPTY_MESSAGE}
        </p>
      );
    default:
      return null;
  }
}

function BestUsersContent({ state, onRetry }: BestUsersProps) {
  if (state.status === "loading") return <BestUsersSkeleton />;
  if (state.status === "success") {
    return <BestUsersSlots slots={buildRankingSlots(state.users)} />;
  }
  return <BestUsersMessage state={state} onRetry={onRetry} />;
}

/** One board with a fixed height for every state, so the card never shifts. */
export function BestUsers({ state, onRetry }: BestUsersProps) {
  return (
    <div className="humans-ranking-board">
      <BestUsersContent state={state} onRetry={onRetry} />
    </div>
  );
}
