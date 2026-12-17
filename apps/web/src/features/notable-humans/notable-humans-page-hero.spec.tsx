import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  NOTABLE_HUMANS_HERO_IMAGE_ALT,
  NOTABLE_HUMANS_HERO_IMAGE_HEIGHT,
  NOTABLE_HUMANS_HERO_IMAGE_SRC,
  NOTABLE_HUMANS_HERO_IMAGE_WIDTH,
  NOTABLE_HUMANS_PAGE_INTRO,
  NOTABLE_HUMANS_PAGE_TITLE,
} from "./notable-humans.constants";
import { NotableHumansPageHero } from "./notable-humans-page-hero";

describe("NotableHumansPageHero", () => {
  it("renders the page title and intro in the shared hero structure", () => {
    render(<NotableHumansPageHero />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: NOTABLE_HUMANS_PAGE_TITLE,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(NOTABLE_HUMANS_PAGE_INTRO)).toBeInTheDocument();
  });

  it("shows the illustration eagerly with explicit dimensions and high priority", () => {
    render(<NotableHumansPageHero />);

    const image = screen.getByRole("img", {
      name: NOTABLE_HUMANS_HERO_IMAGE_ALT,
    });
    expect(image).toHaveAttribute("src", NOTABLE_HUMANS_HERO_IMAGE_SRC);
    expect(image).toHaveAttribute(
      "width",
      String(NOTABLE_HUMANS_HERO_IMAGE_WIDTH),
    );
    expect(image).toHaveAttribute(
      "height",
      String(NOTABLE_HUMANS_HERO_IMAGE_HEIGHT),
    );
    expect(image).toHaveAttribute("fetchpriority", "high");
    expect(image).not.toHaveAttribute("loading", "lazy");
  });
});
