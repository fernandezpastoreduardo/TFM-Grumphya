import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SectionPage } from "./section-page";

const STATEFUL_PATH = "/slot-stateful";
const STATELESS_PATH = "/slot-stateless";
const HIDDEN_HERO_PATH = "/slot-hidden-hero";
const SHARED_TITLE = "Titulo de la página de prueba";
const SHARED_INTRO = "Intro de prueba";
const SHARED_CONTENT = "Contenido de prueba";
const WITH_STATE_TEXT = "Con estado";
const WITHOUT_STATE_TEXT = "Sin estado";

// Fixture pages are added to the real registry, so the other section tests keep their routes.
vi.mock("./section-pages/section-page-definitions", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("./section-pages/section-page-definitions")
    >();
  const react = await vi.importActual<typeof import("react")>("react");
  const { createContext, useContext } = react;
  const StateContext = createContext<string | null>(null);
  const meta = {
    title: "Titulo de la página de prueba",
    intro: "Intro de prueba",
    theme: "calm" as const,
  };
  const StateHero = () => {
    const value = useContext(StateContext);
    return <h1>{value ?? "Sin estado"}</h1>;
  };
  const loadContent = () =>
    Promise.resolve({ default: () => <p>Contenido de prueba</p> });
  return {
    SECTION_PAGES: {
      ...actual.SECTION_PAGES,
      "/slot-stateful": {
        meta,
        hero: StateHero,
        stateProvider: ({ children }: { children: React.ReactNode }) => (
          <StateContext.Provider value="Con estado">
            {children}
          </StateContext.Provider>
        ),
        load: loadContent,
      },
      "/slot-stateless": { meta, hero: StateHero, load: loadContent },
      "/slot-hidden-hero": {
        meta,
        showSharedHero: false,
        load: loadContent,
      },
    },
  };
});

describe("SectionPage hero and state slots", () => {
  it("shares the page state with its page-owned hero through the state provider", () => {
    render(<SectionPage path={STATEFUL_PATH} />);

    expect(
      screen.getByRole("heading", { level: 1, name: WITH_STATE_TEXT }),
    ).toBeVisible();
  });

  it("renders a page-owned hero without a state provider when none is declared", () => {
    render(<SectionPage path={STATELESS_PATH} />);

    expect(
      screen.getByRole("heading", { level: 1, name: WITHOUT_STATE_TEXT }),
    ).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("omits the shared hero when the page turns it off and provides none of its own", async () => {
    render(<SectionPage path={HIDDEN_HERO_PATH} />);

    expect(await screen.findByText(SHARED_CONTENT)).toBeVisible();
    expect(
      screen.queryByRole("heading", { level: 1, name: SHARED_TITLE }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(SHARED_INTRO)).not.toBeInTheDocument();
  });
});
