import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOTABLE_HUMANS_PAGES } from "../../views/section-pages/notable-humans";
import { SectionPageFrame, type SectionPageMeta } from "./section-page-frame";

vi.mock("../hooks/use-navigation-overflow", () => ({
  useNavigationOverflow: () => false,
}));

vi.mock("../../infrastructure/auth/use-session-status", () => ({
  useSessionStatus: () => ({
    isAuthenticated: false,
    accountAttempts: null,
    avatarUrl: null,
    isSigningOut: false,
    signOut: vi.fn(),
  }),
}));

vi.mock("./accreditation-seal", () => ({
  AccreditationSeal: () => null,
}));

describe("SectionPageFrame mobile mascot", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("loads its local mascot image lazily and asynchronously", () => {
    const { container } = render(
      <SectionPageFrame
        page={{
          title: "Peores ideas",
          intro: "Un ranking sin autores.",
          theme: "mint",
          mascot: "worst-ideas",
        }}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    const image = container.querySelector(".section-mobile-mascot img");

    expect(image).toHaveAttribute(
      "src",
      "/assets/grumphya/worst-ideas-wall.webp",
    );
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
    expect(image).toHaveAttribute("alt", "");
  });

  it.each(["judge", "profile", "register"] as const)(
    "uses the optimized crossed-arms mascot for %s sections",
    (mascot) => {
      const { container } = render(
        <SectionPageFrame
          page={{
            title: "Evaluación",
            intro: "Revisa tu idea.",
            theme: "mint",
            mascot,
          }}
        >
          <p>Contenido de la sección</p>
        </SectionPageFrame>,
      );

      expect(
        container.querySelector(".section-mobile-mascot img"),
      ).toHaveAttribute("src", "/assets/grumphya/mascot-crossed-arms.webp");
    },
  );
});

describe("SectionPageFrame desktop mascot", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("uses one contained, non-repeating mascot asset in the desktop hero", () => {
    const { container } = render(
      <SectionPageFrame
        page={{
          title: "Panel de control",
          intro: "Ingresos simulados y señales operativas.",
          theme: "mint",
          mascot: "admin",
        }}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );
    const desktopMascots = container.querySelectorAll(
      ".section-hero .section-hero-mascot",
    );

    expect(desktopMascots).toHaveLength(1);
    expect(desktopMascots[0]).toHaveAttribute("role", "img");
    expect(desktopMascots[0]?.querySelector("img")).toBeNull();
  });
});

describe("SectionPageFrame mobile navigation", () => {
  it("marks the plan link current on the plan selection route and restores focus on Escape", async () => {
    const user = userEvent.setup();
    render(
      <SectionPageFrame
        page={{ title: "Planes", intro: "Elige un plan.", theme: "blue" }}
        currentPath="/crear-cuenta/planes"
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    const trigger = screen.getByRole("button", {
      name: "Abrir menú de secciones",
    });
    await user.click(trigger);
    const menu = screen.getByRole("dialog", { name: "Menú de navegación" });
    expect(within(menu).getByRole("link", { name: "Planes" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Menú de navegación" }),
    ).toBeNull();
    expect(trigger).toHaveFocus();
  });
});

describe("SectionPageFrame hero slot", () => {
  const PAGE_HERO_TEXT = "Héroe propio de la página";

  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders the page-owned hero in place of the shared hero", () => {
    const { container } = render(
      <SectionPageFrame
        page={{ title: "Descárgate a gusto", intro: "Intro", theme: "blue" }}
        hero={<section className="page-owned-hero">{PAGE_HERO_TEXT}</section>}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    expect(screen.getByText(PAGE_HERO_TEXT)).toBeVisible();
    expect(container.querySelectorAll(".section-hero")).toHaveLength(0);
  });

  it("keeps the shared hero when the page does not provide one", () => {
    const { container } = render(
      <SectionPageFrame
        page={{ title: "Perspectiva", intro: "Intro", theme: "mint" }}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    expect(container.querySelectorAll(".section-hero")).toHaveLength(1);
  });
});

describe("SectionPageFrame footer", () => {
  it("renders the evaluate-another-idea link as a standard button", () => {
    render(
      <SectionPageFrame
        page={{ title: "Perspectiva", intro: "Intro", theme: "mint" }}
      >
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    const link = screen.getByRole("link", { name: "Evaluar otra idea" });
    expect(link).toHaveAttribute("href", "/");
    expect(link).toHaveClass("primary-submit-button", "standard-button");
  });
});

describe("SectionPageFrame notable humans page", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("uses only the page-owned hero and no shared mascot", () => {
    const definition = NOTABLE_HUMANS_PAGES["/humanos-notables"]!;
    const HeroComponent = definition.hero!;
    const { container } = render(
      <SectionPageFrame page={definition.meta} hero={<HeroComponent />}>
        <p>Contenido de la sección</p>
      </SectionPageFrame>,
    );

    expect(container.querySelectorAll(".section-hero")).toHaveLength(1);
    expect(container.querySelector(".notable-humans-hero")).not.toBeNull();
    expect(container.querySelector(".section-hero-mascot")).toBeNull();
    expect(container.querySelector(".section-mobile-mascot")).toBeNull();
  });

  it("no longer accepts the removed notable-humans mascot", () => {
    const removedMascotPage: SectionPageMeta = {
      title: "Humanos notables",
      intro: "Intro",
      theme: "mint",
      // @ts-expect-error the notable-humans mascot was removed from the union
      mascot: "notable-humans",
    };

    expect(removedMascotPage.mascot).toBe("notable-humans");
  });
});
