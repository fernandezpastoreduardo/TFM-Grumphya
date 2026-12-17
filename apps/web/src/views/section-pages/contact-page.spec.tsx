import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContactPageHero } from "../../features/contact/contact-page-hero";
import { SectionPage } from "../section-page";
import routes from "../../shared/prerendered-public-routes.json";
import { CONTACT_PAGES } from "./contact";

const CONTACT_PATH = "/contacto";
const HERO_SELECTOR = ".section-hero";
const PAGE_HERO_IMAGE_SELECTOR = ".contact-page-hero-image";
const DESKTOP_MASCOT_SELECTOR = ".section-hero-mascot";
const MOBILE_MASCOT_SELECTOR = ".section-mobile-mascot";
const CONTACT_TITLE = "¿Necesitas decirlo en voz alta?";

describe("contact page definition", () => {
  it("uses a page-owned hero and declares no frame mascot", () => {
    expect(CONTACT_PAGES[CONTACT_PATH]!.hero).toBe(ContactPageHero);
    expect(CONTACT_PAGES[CONTACT_PATH]!.meta.mascot).toBeUndefined();
  });
});

describe("contact section page", () => {
  it("renders the page hero once with the phone image and no frame mascot", async () => {
    const { container } = render(<SectionPage path={CONTACT_PATH} />);

    expect(
      await screen.findByRole("heading", { level: 1, name: CONTACT_TITLE }),
    ).toBeVisible();
    expect(container.querySelectorAll(HERO_SELECTOR)).toHaveLength(1);
    expect(container.querySelector(PAGE_HERO_IMAGE_SELECTOR)).not.toBeNull();
    expect(container.querySelector(DESKTOP_MASCOT_SELECTOR)).toBeNull();
    expect(container.querySelector(MOBILE_MASCOT_SELECTOR)).toBeNull();
  });
});

describe("contact prerender entry", () => {
  it("loads the page hero styles and the shared section page entry", () => {
    const entry = routes.find(({ path }) => path === CONTACT_PATH);

    expect(entry?.manifestEntry).toBe("src/features/contact/contact.tsx");
    expect(entry?.sharedManifestEntries).toEqual([
      "src/views/section-page.tsx",
    ]);
    expect(entry?.developmentStyles).toEqual([
      "/src/features/contact/contact-page-hero.scss",
      "/src/features/contact/contact.scss",
    ]);
  });
});
