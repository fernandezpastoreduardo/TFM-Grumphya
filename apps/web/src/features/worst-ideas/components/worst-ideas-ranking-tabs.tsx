import { useRef, type KeyboardEvent } from "react";
import {
  getNextRankingTab,
  getRankingPanelDomId,
  getRankingTabDomId,
} from "../ranking-tabs.rules";
import { RANKING_TABS_LABEL } from "../worst-ideas.constants";
import type { RankingTabId } from "../worst-ideas.models";

export type RankingTabModel = {
  id: RankingTabId;
  label: string;
  /** Number of ideas loaded in this tab, or null while it is unknown. */
  count: number | null;
};

export function RankingTabs({
  tabs,
  activeTab,
  onSelectTab,
}: {
  tabs: RankingTabModel[];
  activeTab: RankingTabId;
  onSelectTab: (id: RankingTabId) => void;
}) {
  const tabElements = useRef<Partial<Record<RankingTabId, HTMLButtonElement>>>(
    {},
  );

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentId: RankingTabId,
  ) => {
    const nextId = getNextRankingTab(currentId, event.key);
    if (!nextId) return;
    event.preventDefault();
    onSelectTab(nextId);
    tabElements.current[nextId]?.focus();
  };

  return (
    <div
      className="ranking-tabs"
      role="tablist"
      aria-label={RANKING_TABS_LABEL}
    >
      {tabs.map((tab) => {
        const isSelected = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            ref={(element) => {
              if (element) tabElements.current[tab.id] = element;
            }}
            className="ranking-tab"
            type="button"
            role="tab"
            id={getRankingTabDomId(tab.id)}
            aria-selected={isSelected}
            aria-controls={getRankingPanelDomId(tab.id)}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelectTab(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, tab.id)}
          >
            <span>{tab.label}</span>
            {tab.count === null ? null : (
              <span className="ranking-tab-count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
