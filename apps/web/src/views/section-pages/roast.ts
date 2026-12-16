import {
  ROAST_PAGE_INTRO,
  ROAST_PAGE_TITLE,
} from "../../features/roast/roast.constants";
import { RoastPageHero } from "../../features/roast/roast-page-hero";
import { RoastSwingProvider } from "../../features/roast/roast-swing-context";
import type { SectionPageDefinition } from "./section-page-definition";

export const ROAST_PAGES: Record<string, SectionPageDefinition> = {
  "/descargate": {
    meta: {
      title: ROAST_PAGE_TITLE,
      intro: ROAST_PAGE_INTRO,
      theme: "blue",
    },
    hero: RoastPageHero,
    stateProvider: RoastSwingProvider,
    load: () =>
      import("../../features/roast/roast").then((module) => ({
        default: module.Roast,
      })),
  },
};
