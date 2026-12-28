import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HeroRayCluster, type HeroRayPlacement } from "./home-hero-ray-cluster";

const RAY_SELECTOR = ".claw-mark";
const RAY_MARKS = ["short", "middle", "long"] as const;
const PLACEMENT: HeroRayPlacement = "hero-rays-copy-start";

describe("HeroRayCluster", () => {
  it("renders three decorative scratches hidden from assistive technology", () => {
    const { container } = render(<HeroRayCluster placement={PLACEMENT} />);
    const cluster = container.querySelector(".hero-ray-cluster");

    expect(cluster).toHaveClass(PLACEMENT);
    expect(cluster).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(RAY_SELECTOR)).toHaveLength(
      RAY_MARKS.length,
    );
    for (const mark of RAY_MARKS) {
      expect(container.querySelector(`.claw-mark-${mark}`)).not.toBeNull();
    }
  });
});
