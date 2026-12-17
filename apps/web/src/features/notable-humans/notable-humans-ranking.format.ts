import {
  APPROVED_IDEA_PLURAL,
  APPROVED_IDEA_SINGULAR,
  POSITION_LABEL_PREFIX,
  TIE_MARK,
  TIED_POSITION_SUFFIX,
} from "./components/BestUsers.constants";

export type RankPositionLabels = {
  /** Shown to sighted users and hidden from assistive technology. */
  visible: string;
  /** Visually hidden text that assistive technology reads instead. */
  spoken: string;
};

export function formatApprovedIdeasWord(count: number): string {
  return count === 1 ? APPROVED_IDEA_SINGULAR : APPROVED_IDEA_PLURAL;
}

export function formatRankPosition(
  position: number,
  isTied: boolean,
): RankPositionLabels {
  const tieSuffix = isTied ? TIED_POSITION_SUFFIX : "";
  return {
    visible: isTied ? `${position}${TIE_MARK}` : String(position),
    spoken: `${POSITION_LABEL_PREFIX} ${position}${tieSuffix}.`,
  };
}
