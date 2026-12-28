import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { SiteThemeToggle } from "../components/site-theme-toggle";
import { usePersistentTheme } from "./use-persistent-theme";

const THEME_STORAGE_KEY = "grumphya-theme";
const CHECKED_ATTR = "aria-checked";

function ThemeHarness() {
  const { theme, toggleTheme } = usePersistentTheme();
  return (
    <SiteThemeToggle theme={theme} variant="section" onToggle={toggleTheme} />
  );
}

describe("usePersistentTheme", () => {
  let root: Root | undefined;
  let container: HTMLElement | undefined;

  async function hydratePrerendered() {
    container = document.createElement("div");
    container.innerHTML = renderToString(<ThemeHarness />);
    document.body.append(container);
    await act(async () => {
      root = hydrateRoot(container!, <ThemeHarness />);
    });
  }

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    window.localStorage.clear();
  });

  it("marks the switch as on after hydrating a saved dark theme", async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");

    await hydratePrerendered();

    expect(screen.getByRole("switch")).toHaveAttribute(CHECKED_ATTR, "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("toggles the theme and saves it", async () => {
    await hydratePrerendered();

    await userEvent.setup().click(screen.getByRole("switch"));

    expect(screen.getByRole("switch")).toHaveAttribute(CHECKED_ATTR, "true");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });
});
