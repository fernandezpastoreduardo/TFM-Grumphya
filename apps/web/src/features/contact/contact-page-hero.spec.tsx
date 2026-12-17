import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CONTACT_HERO_IMAGE,
  CONTACT_PAGE_INTRO,
  CONTACT_PAGE_TITLE,
} from "./contact.constants";
import { ContactPageHero } from "./contact-page-hero";

const HERO_IMAGE_SELECTOR = ".contact-page-hero-image";

describe("ContactPageHero", () => {
  it("renders the contact title and intro in the shared hero structure", () => {
    render(<ContactPageHero />);

    expect(
      screen.getByRole("heading", { level: 1, name: CONTACT_PAGE_TITLE }),
    ).toBeInTheDocument();
    expect(screen.getByText(CONTACT_PAGE_INTRO)).toBeInTheDocument();
  });

  it("shows the phone illustration eagerly as a decorative image", () => {
    const { container } = render(<ContactPageHero />);

    const image = container.querySelector(HERO_IMAGE_SELECTOR);
    expect(image).toHaveAttribute("src", CONTACT_HERO_IMAGE.src);
    expect(image).toHaveAttribute("width", String(CONTACT_HERO_IMAGE.width));
    expect(image).toHaveAttribute("height", String(CONTACT_HERO_IMAGE.height));
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).not.toHaveAttribute("loading", "lazy");
  });
});
