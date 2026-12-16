import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RoastHero } from "./RoastHero";
import { ROAST_HERO_SWING_CLASS } from "./roast-hero.constants";

const BAG_IMAGE_SELECTOR = ".roast-hero-image";

describe("RoastHero", () => {
  it("does not swing before the first send", () => {
    const { container } = render(<RoastHero swingCount={0} />);

    expect(container.querySelector(BAG_IMAGE_SELECTOR)).not.toHaveClass(
      ROAST_HERO_SWING_CLASS,
    );
  });

  it("swings on every send and remounts the bag image so the animation restarts", () => {
    const { container, rerender } = render(<RoastHero swingCount={0} />);
    const firstImage = container.querySelector(BAG_IMAGE_SELECTOR);

    rerender(<RoastHero swingCount={1} />);
    const firstSwingImage = container.querySelector(BAG_IMAGE_SELECTOR);
    expect(firstSwingImage).toHaveClass(ROAST_HERO_SWING_CLASS);
    expect(firstSwingImage).not.toBe(firstImage);

    rerender(<RoastHero swingCount={2} />);
    const secondSwingImage = container.querySelector(BAG_IMAGE_SELECTOR);
    expect(secondSwingImage).toHaveClass(ROAST_HERO_SWING_CLASS);
    expect(secondSwingImage).not.toBe(firstSwingImage);
  });
});
