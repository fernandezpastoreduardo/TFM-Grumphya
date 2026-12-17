import { WorstIdeasUser } from "./worst-ideas-user";
import { WorstIdeasRankingCard } from "./components/worst-ideas-ranking-card";
import { useWorstIdeasRankings } from "./use-worst-ideas-rankings";
import "./worst-ideas.scss";

export function WorstIdeas() {
  const { activeTab, selectTab, rankings } = useWorstIdeasRankings();

  return (
    <div className="section-content-grid worst-ideas-layout">
      <WorstIdeasRankingCard
        activeTab={activeTab}
        onSelectTab={selectTab}
        rankings={rankings}
      />
      <WorstIdeasUser />
    </div>
  );
}
