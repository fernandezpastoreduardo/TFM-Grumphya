import { RANKING_TAB_IDS, getLoadedIdeaCount } from "../ranking-tabs.rules";
import {
  RANKING_CARD_EYEBROW,
  RANKING_CARD_TITLE,
  RANKING_PRIVACY_NOTE,
  RANKING_SOURCES,
} from "../worst-ideas.constants";
import type { RankingState, RankingTabId } from "../worst-ideas.models";
import { RankingPanel } from "./worst-ideas-ranking-panel";
import { RankingTabs, type RankingTabModel } from "./worst-ideas-ranking-tabs";

const RANKING_TITLE_ID = "worst-ideas-ranking-title";

export type RankingPanelsState = Record<
  RankingTabId,
  { state: RankingState; retry: () => void }
>;

export function WorstIdeasRankingCard({
  activeTab,
  onSelectTab,
  rankings,
}: {
  activeTab: RankingTabId;
  onSelectTab: (id: RankingTabId) => void;
  rankings: RankingPanelsState;
}) {
  const tabs: RankingTabModel[] = RANKING_TAB_IDS.map((id) => ({
    id,
    label: RANKING_SOURCES[id].tabLabel,
    count: getLoadedIdeaCount(rankings[id].state),
  }));

  return (
    <section
      className="content-card ranking-card"
      aria-labelledby={RANKING_TITLE_ID}
    >
      <div className="content-card-heading">
        <div>
          <span className="eyebrow">{RANKING_CARD_EYEBROW}</span>
          <h2 id={RANKING_TITLE_ID}>{RANKING_CARD_TITLE}</h2>
        </div>
        <span className="round-illustration" aria-hidden="true">
          ✕
        </span>
      </div>
      <RankingTabs
        tabs={tabs}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
      />
      {RANKING_TAB_IDS.map((id) => (
        <RankingPanel
          key={id}
          id={id}
          isActive={id === activeTab}
          state={rankings[id].state}
          retry={rankings[id].retry}
        />
      ))}
      <p className="privacy-footnote">{RANKING_PRIVACY_NOTE}</p>
    </section>
  );
}
