import { expect, test, type Page } from "@playwright/test";

const MOBILE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const WORST_IDEAS_PATH = "/lo-peor-de-lo-peor";
const OPTIMIZED_HERO_IMAGE_ASSET = "/assets/grumphya/worst-ideas-wall.webp";
const HERO_IMAGE_WIDTH = "600";
const HERO_IMAGE_HEIGHT = "480";
const MAX_RANKING_ITEMS = 10;
const WEEKLY_ENDPOINT = "**/api/worst-ideas";
const ALL_TIME_ENDPOINT = "**/api/worst-ideas/all-time";
const VISIBLE_PANEL = ".ranking-card .ranking-panel:not([hidden])";
const VISIBLE_SLOT = `${VISIBLE_PANEL} .ranking-slot`;
const VISIBLE_SKELETON = `${VISIBLE_PANEL} .ranking-skeleton`;
const VISIBLE_MESSAGE = `${VISIBLE_PANEL} .ranking-message`;
const MIN_RANKING_FONT_SIZE_PX = 13;
const HEIGHT_TOLERANCE_PX = 2;
const ASIDE_SELECTOR = ".personal-empty";

function rankingBody(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    safeTitle: `Idea ${index + 1}`,
    weeklyCount: count - index,
    count: count - index,
  }));
}

async function mockRankings(
  page: Page,
  count: number,
  options: { status?: number } = {},
) {
  const status = options.status ?? 200;
  const body = JSON.stringify(rankingBody(count));
  await page.route(WEEKLY_ENDPOINT, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body,
    }),
  );
  await page.route(ALL_TIME_ENDPOINT, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body,
    }),
  );
}

async function getVisiblePanelHeight(page: Page) {
  return page
    .locator(VISIBLE_PANEL)
    .evaluate((node) => node.getBoundingClientRect().height);
}

test("uses the optimized illustration in the hero on mobile without lazy loading", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(WORST_IDEAS_PATH);

  const heroImage = page.locator(".worst-ideas-hero-image");
  await expect(heroImage).toBeVisible();
  await expect(heroImage).toHaveAttribute("src", OPTIMIZED_HERO_IMAGE_ASSET);
  await expect(heroImage).toHaveAttribute("width", HERO_IMAGE_WIDTH);
  await expect(heroImage).toHaveAttribute("height", HERO_IMAGE_HEIGHT);
  expect(await heroImage.getAttribute("loading")).toBeNull();
  await expect(page.locator(".section-mobile-mascot")).toHaveCount(0);
});

test("keeps the ranking panel at one fixed height in every state", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);

  await page.route(WEEKLY_ENDPOINT, () => {
    // Keep the request pending so the skeleton stays on screen.
  });
  await page.goto(WORST_IDEAS_PATH);
  await expect(page.locator(VISIBLE_SKELETON)).toBeVisible();
  const skeletonHeight = await getVisiblePanelHeight(page);
  expect(skeletonHeight).toBeGreaterThan(0);
  await page.unroute(WEEKLY_ENDPOINT);

  const stateHeights: Array<{ state: string; height: number }> = [];
  const scenarios = [
    {
      state: "empty",
      count: 0,
      wait: VISIBLE_MESSAGE,
    },
    {
      state: "two ideas",
      count: 2,
      wait: VISIBLE_SLOT,
    },
    {
      state: "ten ideas",
      count: MAX_RANKING_ITEMS,
      wait: VISIBLE_SLOT,
    },
    {
      state: "error",
      count: 0,
      status: 500,
      wait: `${VISIBLE_PANEL} [role="alert"]`,
    },
  ] as const;

  for (const scenario of scenarios) {
    await mockRankings(page, scenario.count, {
      status: "status" in scenario ? scenario.status : 200,
    });
    await page.goto(WORST_IDEAS_PATH);
    await expect(page.locator(scenario.wait).first()).toBeVisible();
    stateHeights.push({
      state: scenario.state,
      height: await getVisiblePanelHeight(page),
    });
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }

  for (const { state, height } of stateHeights) {
    expect(
      Math.abs(height - skeletonHeight),
      `${state} panel height`,
    ).toBeLessThan(HEIGHT_TOLERANCE_PX);
  }
});

test("draws all ten positions with free slots when only two ideas exist", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await mockRankings(page, 2);
  await page.goto(WORST_IDEAS_PATH);

  await expect(page.locator(VISIBLE_SLOT)).toHaveCount(MAX_RANKING_ITEMS);
  await expect(page.locator(`${VISIBLE_SLOT}.is-free`)).toHaveCount(
    MAX_RANKING_ITEMS - 2,
  );
  await expect(page.locator(`${VISIBLE_SLOT}.is-pinned`)).toHaveCount(3);
});

test("keeps every ranking text at 13 px or more on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await mockRankings(page, MAX_RANKING_ITEMS);
  await page.goto(WORST_IDEAS_PATH);
  await expect(page.locator(VISIBLE_SLOT)).toHaveCount(MAX_RANKING_ITEMS);

  const smallTextNodes = await page
    .locator(".ranking-card")
    .evaluate((root, minimum) => {
      return Array.from(root.querySelectorAll("*"))
        .filter((element) =>
          Array.from(element.childNodes).some(
            (node) =>
              node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
          ),
        )
        .filter(
          (element) =>
            Number.parseFloat(getComputedStyle(element).fontSize) < minimum,
        )
        .map((element) => element.className || element.tagName);
    }, MIN_RANKING_FONT_SIZE_PX);

  expect(smallTextNodes).toEqual([]);
});

test("keeps the personal history beside the rankings while scrolling on desktop", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await mockRankings(page, MAX_RANKING_ITEMS);
  await page.goto(WORST_IDEAS_PATH);
  await expect(page.locator(VISIBLE_SLOT)).toHaveCount(MAX_RANKING_ITEMS);

  const aside = page.locator(ASIDE_SELECTOR);
  await expect(aside).toHaveCSS("position", "sticky");
  await page.evaluate(() => window.scrollTo(0, 320));
  const headerBottom = await page
    .locator(".site-header")
    .evaluate((node) => node.getBoundingClientRect().bottom);
  const asideTop = await aside.evaluate(
    (node) => node.getBoundingClientRect().top,
  );

  expect(asideTop).toBeGreaterThanOrEqual(headerBottom);
});

test("keeps the anonymous account prompt readable in both themes", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(WORST_IDEAS_PATH);

  const accountPrompt = page.getByRole("link", {
    name: /ver planes para crear una cuenta/i,
  });
  await expect(accountPrompt).toBeVisible();

  const contrastRatio = async () =>
    accountPrompt.evaluate((element) => {
      const parseRgb = (color: string) =>
        color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number);
      const luminance = (color: string) => {
        const channels = parseRgb(color).map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045
            ? normalized / 12.92
            : ((normalized + 0.055) / 1.055) ** 2.4;
        });
        return (
          0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
        );
      };
      const style = getComputedStyle(element);
      const foreground = luminance(style.color);
      const background = luminance(style.backgroundColor);
      return (
        (Math.max(foreground, background) + 0.05) /
        (Math.min(foreground, background) + 0.05)
      );
    });

  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
  await page.getByRole("switch", { name: /activar modo oscuro/i }).click();
  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
});
