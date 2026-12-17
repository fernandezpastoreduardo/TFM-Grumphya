import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SectionPage } from "../section-page";
import { WORST_IDEAS_HERO_IMAGE_SRC } from "../../features/worst-ideas/worst-ideas.constants";

const WORST_IDEAS_PATH = "/lo-peor-de-lo-peor";

describe("Worst ideas section page", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("[]", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
  });

  it("shows the wall illustration in the hero and not again as the mobile mascot at the end", async () => {
    const { container } = render(<SectionPage path={WORST_IDEAS_PATH} />);

    const heroImage = screen.getByRole("img", {
      name: /examina las ideas/i,
    });
    expect(heroImage).toHaveAttribute("src", WORST_IDEAS_HERO_IMAGE_SRC);
    expect(container.querySelector(".section-mobile-mascot")).toBeNull();
    expect(
      container.querySelectorAll(`img[src="${WORST_IDEAS_HERO_IMAGE_SRC}"]`),
    ).toHaveLength(1);
    expect(await screen.findByRole("tablist")).toBeInTheDocument();
  });
});
