import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  GOOD_PRACTICES_HERO_IMAGE_ALT,
  GOOD_PRACTICES_HERO_IMAGE_HEIGHT,
  GOOD_PRACTICES_HERO_IMAGE_SRC,
  GOOD_PRACTICES_HERO_IMAGE_WIDTH,
  GOOD_PRACTICES_PAGE_INTRO,
  GOOD_PRACTICES_PAGE_TITLE,
} from "./good-practices.constants";
import { GoodPracticesPageHero } from "./good-practices-page-hero";

describe("GoodPracticesPageHero", () => {
  it("renders the page title and intro in the shared hero structure", () => {
    render(<GoodPracticesPageHero />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: GOOD_PRACTICES_PAGE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(GOOD_PRACTICES_PAGE_INTRO)).toBeInTheDocument();
  });

  it("shows the checklist illustration eagerly with dimensions and high priority", () => {
    render(<GoodPracticesPageHero />);

    const image = screen.getByRole("img", {
      name: GOOD_PRACTICES_HERO_IMAGE_ALT,
    });
    expect(image).toHaveAttribute("src", GOOD_PRACTICES_HERO_IMAGE_SRC);
    expect(image).toHaveAttribute(
      "width",
      String(GOOD_PRACTICES_HERO_IMAGE_WIDTH),
    );
    expect(image).toHaveAttribute(
      "height",
      String(GOOD_PRACTICES_HERO_IMAGE_HEIGHT),
    );
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).not.toHaveAttribute("loading", "lazy");
  });
});
