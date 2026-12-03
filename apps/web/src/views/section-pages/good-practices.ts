import type { SectionPageDefinition } from "./section-page-definition";

export const GOOD_PRACTICES_PAGES: Record<string, SectionPageDefinition> = {
  "/buenas-practicas": {
    meta: {
      title: "Perspectiva",
      intro: "Preguntas incómodas antes de gastar tiempo y dinero.",
      theme: "calm",
      mascot: "good-practices",
    },
    load: () =>
      import("../../features/good-practices/good-practices").then((module) => ({
        default: module.GoodPractices,
      })),
  },
};
