import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoodPracticesPageHero } from "../../features/good-practices/good-practices-page-hero";
import { SectionPageFrame } from "../../shared/components/section-page-frame";
import { SectionPage } from "../section-page";
import { SECTION_PAGES } from "./section-page-definitions";
import { GOOD_PRACTICES_PAGES } from "./good-practices";

const GOOD_PRACTICES_PATH = "/buenas-practicas";
const QUOTE_LABEL = "Una IA aduladora te diría:";
const SECTION_HERO_SELECTOR = ".section-hero";
const PAGE_HERO_IMAGE_SELECTOR = ".good-practices-hero-image";
const DESKTOP_MASCOT_SELECTOR = ".section-hero-mascot";
const MOBILE_MASCOT_IMAGE_SELECTOR = ".section-mobile-mascot img";

const goodPracticesDefinition = GOOD_PRACTICES_PAGES[GOOD_PRACTICES_PATH]!;

describe("good practices page definition", () => {
  it("uses the page-owned hero and declares no mascot", () => {
    expect(goodPracticesDefinition.hero).toBe(GoodPracticesPageHero);
    expect(goodPracticesDefinition.meta.mascot).toBeUndefined();
  });
});

describe("good practices section page", () => {
  it("renders the page hero once and no mascot in the frame", async () => {
    const { container } = render(<SectionPage path={GOOD_PRACTICES_PATH} />);

    expect(
      await screen.findByRole("heading", { level: 2, name: QUOTE_LABEL }),
    ).toBeVisible();
    expect(container.querySelectorAll(SECTION_HERO_SELECTOR)).toHaveLength(1);
    expect(container.querySelector(PAGE_HERO_IMAGE_SELECTOR)).not.toBeNull();
    expect(container.querySelector(DESKTOP_MASCOT_SELECTOR)).toBeNull();
    expect(container.querySelector(MOBILE_MASCOT_IMAGE_SELECTOR)).toBeNull();
  });
});

describe("section page frame mascots", () => {
  const pagesWithMascot = Object.entries(SECTION_PAGES)
    .filter(
      ([, definition]) =>
        definition.meta.mascot !== undefined &&
        definition.showSharedHero !== false,
    )
    .map(([path]) => [path]);

  it("finds other section pages that still declare a mascot", () => {
    expect(pagesWithMascot.length).toBeGreaterThan(0);
  });

  it.each(pagesWithMascot)("still renders the mobile mascot for %s", (path) => {
    const definition = SECTION_PAGES[path]!;
    const Hero = definition.hero;
    const { container } = render(
      <SectionPageFrame
        page={definition.meta}
        currentPath={path}
        hero={Hero ? <Hero /> : undefined}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    expect(
      container.querySelector(MOBILE_MASCOT_IMAGE_SELECTOR),
    ).not.toBeNull();
  });
});
