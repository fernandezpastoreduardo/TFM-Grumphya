import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  WORST_IDEAS_HERO_IMAGE_HEIGHT,
  WORST_IDEAS_HERO_IMAGE_SRC,
  WORST_IDEAS_HERO_IMAGE_WIDTH,
  WORST_IDEAS_PAGE_INTRO,
  WORST_IDEAS_PAGE_TITLE,
} from "./worst-ideas.constants";
import { WorstIdeasPageHero } from "./worst-ideas-page-hero";

const HERO_IMAGE_ALT = "Grumphya, la criatura que examina las ideas";

describe("WorstIdeasPageHero", () => {
  it("renders the page title and intro in the shared hero structure", () => {
    render(<WorstIdeasPageHero />);

    expect(
      screen.getByRole("heading", { level: 1, name: WORST_IDEAS_PAGE_TITLE }),
    ).toBeInTheDocument();
    expect(screen.getByText(WORST_IDEAS_PAGE_INTRO)).toBeInTheDocument();
  });

  it("shows the wall illustration as an eager image with explicit dimensions", () => {
    render(<WorstIdeasPageHero />);

    const image = screen.getByRole("img", { name: HERO_IMAGE_ALT });
    expect(image).toHaveAttribute("src", WORST_IDEAS_HERO_IMAGE_SRC);
    expect(image).toHaveAttribute(
      "width",
      String(WORST_IDEAS_HERO_IMAGE_WIDTH),
    );
    expect(image).toHaveAttribute(
      "height",
      String(WORST_IDEAS_HERO_IMAGE_HEIGHT),
    );
    expect(image).not.toHaveAttribute("loading", "lazy");
  });
});
