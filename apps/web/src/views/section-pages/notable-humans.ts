import {
  NOTABLE_HUMANS_PAGE_INTRO,
  NOTABLE_HUMANS_PAGE_TITLE,
} from "../../features/notable-humans/notable-humans.constants";
import { NotableHumansPageHero } from "../../features/notable-humans/notable-humans-page-hero";
import type { SectionPageDefinition } from "./section-page-definition";

export const NOTABLE_HUMANS_PAGES: Record<string, SectionPageDefinition> = {
  "/humanos-notables": {
    meta: {
      title: NOTABLE_HUMANS_PAGE_TITLE,
      intro: NOTABLE_HUMANS_PAGE_INTRO,
      theme: "mint",
    },
    hero: NotableHumansPageHero,
    load: () =>
      import("../../features/notable-humans/notable-humans").then((module) => ({
        default: module.NotableHumans,
      })),
  },
};
