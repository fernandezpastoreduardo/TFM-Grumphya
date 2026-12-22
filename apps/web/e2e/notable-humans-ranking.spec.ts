import { expect, test, type Page } from "@playwright/test";

const MOBILE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const NOTABLE_HUMANS_PATH = "/humanos-notables";
const BEST_USERS_ENDPOINT = "**/api/best-users";
const RANKING_BOARD = ".humans-ranking-board";
const RANKING_SLOT = ".humans-ranking > li";
const RANKING_SKELETON = ".humans-ranking-skeleton";
const RANKING_MESSAGE = ".humans-ranking-message";
const MIN_TEXT_FONT_SIZE_PX = 12;
const HEIGHT_TOLERANCE_PX = 2;
const MAX_RANKING_ITEMS = 10;
const CTA_LINK_NAME = /probar una idea/i;

function rankingBody(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    username: `persona${index + 1}`,
    approvedIdeasCount: count - index,
  }));
}

async function mockRanking(page: Page, count: number, status = 200) {
  await page.route(BEST_USERS_ENDPOINT, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(rankingBody(count)),
    }),
  );
}

async function getBoardHeight(page: Page) {
  return page
    .locator(RANKING_BOARD)
    .evaluate((node) => node.getBoundingClientRect().height);
}

test("keeps the ranking board at one height in every state", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);

  await page.route(BEST_USERS_ENDPOINT, () => {
    // Keep the request pending so the skeleton stays on screen.
  });
  await page.goto(NOTABLE_HUMANS_PATH);
  await expect(page.locator(RANKING_SKELETON)).toBeVisible();
  const skeletonHeight = await getBoardHeight(page);
  expect(skeletonHeight).toBeGreaterThan(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  const scenarios = [
    { state: "empty", count: 0, wait: RANKING_MESSAGE, status: 200 },
    { state: "two users", count: 2, wait: RANKING_SLOT, status: 200 },
    {
      state: "ten users",
      count: MAX_RANKING_ITEMS,
      wait: RANKING_SLOT,
      status: 200,
    },
    {
      state: "error",
      count: 0,
      wait: `${RANKING_BOARD} [role="alert"]`,
      status: 500,
    },
  ] as const;

  for (const scenario of scenarios) {
    await mockRanking(page, scenario.count, scenario.status);
    await page.goto(NOTABLE_HUMANS_PATH);
    await expect(page.locator(scenario.wait).first()).toBeVisible();
    const height = await getBoardHeight(page);
    expect(
      Math.abs(height - skeletonHeight),
      `${scenario.state} board height`,
    ).toBeLessThan(HEIGHT_TOLERANCE_PX);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("keeps every ranking text at 12 px or more on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await mockRanking(page, MAX_RANKING_ITEMS);
  await page.goto(NOTABLE_HUMANS_PATH);
  await expect(page.locator(RANKING_SLOT)).toHaveCount(MAX_RANKING_ITEMS);

  const smallTextNodes = await page
    .locator(".humans-card")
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
    }, MIN_TEXT_FONT_SIZE_PX);

  expect(smallTextNodes).toEqual([]);
});

test("shows the podium as 2-1-3 on wide screens with a single call to action", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await mockRanking(page, 3);
  await page.goto(NOTABLE_HUMANS_PATH);
  await expect(page.locator(RANKING_SLOT)).toHaveCount(MAX_RANKING_ITEMS);

  const centerX = async (selector: string) =>
    (await page.locator(selector).boundingBox())!.x;
  const secondPlaceX = await centerX(".humans-place.is-podium-2");
  const firstPlaceX = await centerX(".humans-place.is-podium-1");
  const thirdPlaceX = await centerX(".humans-place.is-podium-3");
  expect(secondPlaceX).toBeLessThan(firstPlaceX);
  expect(firstPlaceX).toBeLessThan(thirdPlaceX);

  // The podium sits above the compact rows and keeps its full height.
  const podiumBox = (await page
    .locator(".humans-place.is-podium-1")
    .boundingBox())!;
  const firstRowBox = (await page
    .locator(".humans-row")
    .first()
    .boundingBox())!;
  expect(podiumBox.y + podiumBox.height).toBeLessThanOrEqual(firstRowBox.y);
  expect(podiumBox.height).toBeGreaterThan(firstRowBox.height * 2);

  await expect(page.getByRole("link", { name: CTA_LINK_NAME })).toHaveCount(1);
});

test("sizes the desktop podium cards and avatars by place", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await mockRanking(page, 3);
  await page.goto(NOTABLE_HUMANS_PATH);
  await expect(page.locator(RANKING_SLOT)).toHaveCount(MAX_RANKING_ITEMS);

  const box = async (selector: string) =>
    (await page.locator(selector).boundingBox())!;
  const first = await box(".humans-place.is-podium-1");
  const second = await box(".humans-place.is-podium-2");
  const third = await box(".humans-place.is-podium-3");
  expect(first.width / second.width).toBeCloseTo(1.1, 1);
  expect(third.width / second.width).toBeCloseTo(0.9, 1);
  expect(Math.abs(first.height - second.height)).toBeLessThan(1);

  const expected = [
    { place: 1, size: 112 },
    { place: 2, size: 84 },
    { place: 3, size: 73 },
  ];
  for (const { place, size } of expected) {
    const avatar = await box(
      `.humans-place.is-podium-${place} .human-avatar-podium`,
    );
    expect(Math.abs(avatar.width - size)).toBeLessThan(1);
    expect(Math.abs(avatar.height - size)).toBeLessThan(1);
  }

  // The largest avatar and alias stay fully inside their card.
  const avatar = await box(".humans-place.is-podium-1 .human-avatar-podium");
  const alias = await box(".humans-place.is-podium-1 .human-alias");
  for (const inner of [avatar, alias]) {
    expect(inner.y).toBeGreaterThanOrEqual(first.y);
    expect(inner.y + inner.height).toBeLessThanOrEqual(first.y + first.height);
    expect(inner.x).toBeGreaterThanOrEqual(first.x);
    expect(inner.x + inner.width).toBeLessThanOrEqual(first.x + first.width);
  }
});
