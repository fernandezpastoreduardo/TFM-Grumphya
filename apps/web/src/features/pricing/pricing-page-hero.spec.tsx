import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  PRICING_HERO_IMAGE,
  PRICING_PAGE_INTRO,
  PRICING_PAGE_TITLE,
  REGISTRATION_PLANS_PAGE_INTRO,
  REGISTRATION_PLANS_PAGE_TITLE,
} from "./pricing.constants";
import {
  PricingCatalogHero,
  PricingPageHero,
  RegistrationPlansHero,
} from "./pricing-page-hero";

const HERO_IMAGE_SELECTOR = ".pricing-page-hero-image";

describe("PricingPageHero", () => {
  it("renders the given title and intro in the shared hero structure", () => {
    render(
      <PricingPageHero title="Título de prueba" intro="Intro de prueba" />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Título de prueba" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Intro de prueba")).toBeInTheDocument();
  });

  it("shows the coffee illustration eagerly as a decorative image", () => {
    const { container } = render(
      <PricingPageHero title="Título de prueba" intro="Intro de prueba" />,
    );

    const image = container.querySelector(HERO_IMAGE_SELECTOR);
    expect(image).toHaveAttribute("src", PRICING_HERO_IMAGE.src);
    expect(image).toHaveAttribute("width", String(PRICING_HERO_IMAGE.width));
    expect(image).toHaveAttribute("height", String(PRICING_HERO_IMAGE.height));
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).not.toHaveAttribute("loading", "lazy");
  });
});

describe("pricing page heroes", () => {
  it("renders the catalogue title and intro", () => {
    render(<PricingCatalogHero />);

    expect(
      screen.getByRole("heading", { level: 1, name: PRICING_PAGE_TITLE }),
    ).toBeInTheDocument();
    expect(screen.getByText(PRICING_PAGE_INTRO)).toBeInTheDocument();
  });

  it("renders the registration plans title and intro", () => {
    render(<RegistrationPlansHero />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: REGISTRATION_PLANS_PAGE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(REGISTRATION_PLANS_PAGE_INTRO)).toBeInTheDocument();
  });
});
