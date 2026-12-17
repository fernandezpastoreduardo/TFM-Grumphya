import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  PricingCatalogHero,
  RegistrationPlansHero,
} from "../../features/pricing/pricing-page-hero";
import { SectionPage } from "../section-page";
import { PRICING_PAGES } from "./pricing";

const CATALOGUE_PATH = "/precios";
const REGISTRATION_PATH = "/crear-cuenta/planes";
const HERO_SELECTOR = ".section-hero";
const PAGE_HERO_IMAGE_SELECTOR = ".pricing-page-hero-image";
const DESKTOP_MASCOT_SELECTOR = ".section-hero-mascot";
const MOBILE_MASCOT_SELECTOR = ".section-mobile-mascot";

describe("pricing page definitions", () => {
  it("uses a page-owned hero for each route and declares no frame mascot", () => {
    expect(PRICING_PAGES[CATALOGUE_PATH]!.hero).toBe(PricingCatalogHero);
    expect(PRICING_PAGES[REGISTRATION_PATH]!.hero).toBe(RegistrationPlansHero);
    expect(PRICING_PAGES[CATALOGUE_PATH]!.meta.mascot).toBeUndefined();
    expect(PRICING_PAGES[REGISTRATION_PATH]!.meta.mascot).toBeUndefined();
  });
});

describe("pricing section page", () => {
  it.each([CATALOGUE_PATH, REGISTRATION_PATH])(
    "renders the page hero once with the coffee image and no frame mascot on %s",
    async (path) => {
      const { container } = render(<SectionPage path={path} />);

      expect(
        await screen.findByRole("heading", { level: 2, name: "Iluminado" }),
      ).toBeVisible();
      expect(container.querySelectorAll(HERO_SELECTOR)).toHaveLength(1);
      expect(container.querySelector(PAGE_HERO_IMAGE_SELECTOR)).not.toBeNull();
      expect(container.querySelector(DESKTOP_MASCOT_SELECTOR)).toBeNull();
      expect(container.querySelector(MOBILE_MASCOT_SELECTOR)).toBeNull();
    },
  );
});

const PAGE_TITLES = {
  [CATALOGUE_PATH]: "Once usos. Sí, once.",
  [REGISTRATION_PATH]: "Para crear tu cuenta, primero elige un plan",
} as const;
const MOBILE_PLANS_MASCOT_SELECTOR = ".mascot-plans";

describe("pricing page titles", () => {
  it.each(Object.entries(PAGE_TITLES))(
    "shows the page-owned title as the only level 1 heading on %s",
    async (path, title) => {
      render(<SectionPage path={path} />);

      expect(
        await screen.findByRole("heading", { level: 2, name: "Iluminado" }),
      ).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 1, name: title }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    },
  );

  it.each([CATALOGUE_PATH, REGISTRATION_PATH])(
    "leaves no element with the removed plans mascot class on %s",
    async (path) => {
      const { container } = render(<SectionPage path={path} />);

      await screen.findByRole("heading", { level: 2, name: "Iluminado" });
      expect(container.querySelector(MOBILE_PLANS_MASCOT_SELECTOR)).toBeNull();
    },
  );
});
