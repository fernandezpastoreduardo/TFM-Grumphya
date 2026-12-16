import type { ComponentType, ReactNode } from "react";
import type { SectionPageMeta } from "../../shared/components/section-page-frame";

export type SectionPageDefinition = {
  meta: SectionPageMeta;
  /** Set to false to hide the shared hero; a page with its own `hero` never shows it. */
  showSharedHero?: boolean;
  /** Eager hero rendered from the initial markup in place of the shared hero. */
  hero?: ComponentType;
  /** Eager state shared by the hero and the lazily loaded page content. */
  stateProvider?: ComponentType<{ children: ReactNode }>;
  load: () => Promise<{ default: ComponentType }>;
};
