import {
  GOOD_PRACTICES_PAGE_INTRO,
  GOOD_PRACTICES_PAGE_TITLE,
} from "../../features/good-practices/good-practices.constants";
import { GoodPracticesPageHero } from "../../features/good-practices/good-practices-page-hero";
import type { SectionPageDefinition } from "./section-page-definition";

export const GOOD_PRACTICES_PAGES: Record<string, SectionPageDefinition> = {
  "/buenas-practicas": {
    meta: {
      title: GOOD_PRACTICES_PAGE_TITLE,
      intro: GOOD_PRACTICES_PAGE_INTRO,
      theme: "calm",
    },
    hero: GoodPracticesPageHero,
    load: () =>
      import("../../features/good-practices/good-practices").then((module) => ({
        default: module.GoodPractices,
      })),
  },
};
