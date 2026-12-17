import {
  CONTACT_PAGE_INTRO,
  CONTACT_PAGE_TITLE,
} from "../../features/contact/contact.constants";
import { ContactPageHero } from "../../features/contact/contact-page-hero";
import type { SectionPageDefinition } from "./section-page-definition";

export const CONTACT_PAGES: Record<string, SectionPageDefinition> = {
  "/contacto": {
    meta: {
      title: CONTACT_PAGE_TITLE,
      intro: CONTACT_PAGE_INTRO,
      theme: "rose",
    },
    hero: ContactPageHero,
    load: () =>
      import("../../features/contact/contact").then((module) => ({
        default: module.Contact,
      })),
  },
};
