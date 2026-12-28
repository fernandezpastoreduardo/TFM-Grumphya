import { LoadingSkeleton } from "../../../shared/components/loading-skeleton";
import {
  getRankingPanelDomId,
  getRankingTabDomId,
} from "../ranking-tabs.rules";
import {
  ERROR_MESSAGE,
  RANKING_RETRY_LABEL,
  RANKING_SOURCES,
} from "../worst-ideas.constants";
import type { RankingState, RankingTabId } from "../worst-ideas.models";
import {
  RankingSlots,
  RankingSlotsSkeleton,
} from "./worst-ideas-ranking-slots";

function RankingPanelContent({
  id,
  state,
  retry,
}: {
  id: RankingTabId;
  state: RankingState;
  retry: () => void;
}) {
  const source = RANKING_SOURCES[id];

  if (state.status === "loading") {
    return (
      <LoadingSkeleton
        label={source.loadingLabel}
        className="ranking-skeleton"
        showImmediately
      >
        <RankingSlotsSkeleton />
      </LoadingSkeleton>
    );
  }

  if (state.status === "error") {
    return (
      <div className="ranking-message" role="alert">
        <p>{ERROR_MESSAGE}</p>
        <button
          className="primary-submit-button standard-button"
          type="button"
          onClick={retry}
        >
          {RANKING_RETRY_LABEL}
        </button>
      </div>
    );
  }

  if (state.ideas.length === 0) {
    return (
      <p className="ranking-message" role="status">
        {source.emptyMessage}
      </p>
    );
  }

  return <RankingSlots ideas={state.ideas} label={source.listLabel} />;
}

/** One tab panel. Inactive panels stay mounted and hidden so each tab keeps its own state. */
export function RankingPanel({
  id,
  isActive,
  state,
  retry,
}: {
  id: RankingTabId;
  isActive: boolean;
  state: RankingState;
  retry: () => void;
}) {
  return (
    <div
      className="ranking-panel"
      role="tabpanel"
      id={getRankingPanelDomId(id)}
      aria-labelledby={getRankingTabDomId(id)}
      hidden={!isActive}
      tabIndex={0}
    >
      <RankingPanelContent id={id} state={state} retry={retry} />
    </div>
  );
}
