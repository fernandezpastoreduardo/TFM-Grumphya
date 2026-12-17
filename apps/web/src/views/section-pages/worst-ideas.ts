import {
  WORST_IDEAS_PAGE_INTRO,
  WORST_IDEAS_PAGE_TITLE,
} from "../../features/worst-ideas/worst-ideas.constants";
import { WorstIdeasPageHero } from "../../features/worst-ideas/worst-ideas-page-hero";
import type { SectionPageDefinition } from "./section-page-definition";

export const WORST_IDEAS_PAGES: Record<string, SectionPageDefinition> = {
  "/lo-peor-de-lo-peor": {
    meta: {
      title: WORST_IDEAS_PAGE_TITLE,
      intro: WORST_IDEAS_PAGE_INTRO,
      theme: "rose",
    },
    hero: WorstIdeasPageHero,
    load: () =>
      import("../../features/worst-ideas/worst-ideas").then((module) => ({
        default: module.WorstIdeas,
      })),
  },
};
