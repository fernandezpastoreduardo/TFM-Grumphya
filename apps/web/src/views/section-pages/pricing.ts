import {
  PRICING_PAGE_INTRO,
  PRICING_PAGE_TITLE,
  REGISTRATION_PLANS_PAGE_INTRO,
  REGISTRATION_PLANS_PAGE_TITLE,
} from "../../features/pricing/pricing.constants";
import {
  PricingCatalogHero,
  RegistrationPlansHero,
} from "../../features/pricing/pricing-page-hero";
import type { SectionPageDefinition } from "./section-page-definition";

const loadPricingPage = () =>
  import("../../features/pricing/pricing").then((module) => ({
    default: module.Pricing,
  }));

export const PRICING_PAGES: Record<string, SectionPageDefinition> = {
  "/precios": {
    meta: {
      title: PRICING_PAGE_TITLE,
      intro: PRICING_PAGE_INTRO,
      theme: "blue",
    },
    hero: PricingCatalogHero,
    load: loadPricingPage,
  },
  "/crear-cuenta/planes": {
    meta: {
      title: REGISTRATION_PLANS_PAGE_TITLE,
      intro: REGISTRATION_PLANS_PAGE_INTRO,
      theme: "blue",
    },
    hero: RegistrationPlansHero,
    load: loadPricingPage,
  },
};
