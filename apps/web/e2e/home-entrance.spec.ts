import { expect, test, type Page } from "@playwright/test";

const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
const HOME_HEADING = /antes de construirla/i;
const RESTING_TRANSLATE = /^(none|0(px|%)?( 0(px|%)?)?)$/;
const NO_ANIMATION = "none";

// Each entrance layer: where it lives and the animation that opens it.
const ENTRANCE_LAYERS = [
  {
    selector: ".home-page",
    pseudo: "::before",
    animation: "home-curtain-drop",
  },
  {
    selector: ".home-page",
    pseudo: "::after",
    animation: "home-audience-rise",
  },
  {
    selector: ".home-hero-layout .home-stage-light",
    pseudo: null,
    animation: "home-spotlight-on",
  },
  {
    selector: ".home-hero-layout .home-mascot-art",
    pseudo: null,
    animation: "home-mascot-enter",
  },
  {
    selector: ".hero-line-yellow",
    pseudo: null,
    animation: "home-hero-line-enter",
  },
  {
    selector: ".hero-line-pink",
    pseudo: null,
    animation: "home-hero-line-enter",
  },
  {
    selector: ".home-workspace",
    pseudo: null,
    animation: "home-workspace-enter",
  },
] as const;

type LayerStyle = { animationName: string; translate: string };

async function readLayerStyles(page: Page): Promise<LayerStyle[]> {
  return page.evaluate(
    (layers) =>
      layers.map(({ selector, pseudo }) => {
        const element = document.querySelector(selector);
        if (!element) return { animationName: "missing", translate: "missing" };
        const style = getComputedStyle(element, pseudo);
        return {
          animationName: style.animationName,
          translate: style.translate,
        };
      }),
    ENTRANCE_LAYERS.map(({ selector, pseudo }) => ({ selector, pseudo })),
  );
}

async function openHome(page: Page) {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  // The dev server injects each stylesheet as its own module: wait for all of them.
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: HOME_HEADING })).toBeVisible();
}

test("opens the Home stage once and leaves every layer at rest", async ({
  page,
}) => {
  await openHome(page);

  const styles = await readLayerStyles(page);
  styles.forEach((style, index) => {
    expect(style.animationName).toBe(ENTRANCE_LAYERS[index].animation);
  });

  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.timeline instanceof DocumentTimeline &&
          animation.effect?.getTiming().iterations !== Infinity,
      )
      .every((animation) => animation.playState === "finished"),
  );

  for (const style of await readLayerStyles(page)) {
    expect(style.translate).toMatch(RESTING_TRANSLATE);
  }
});

test("skips the Home entrance when the visitor prefers reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);

  for (const style of await readLayerStyles(page)) {
    expect(style.animationName).toBe(NO_ANIMATION);
  }
});
