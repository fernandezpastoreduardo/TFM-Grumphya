import { expect, test, type Page } from "@playwright/test";

const ROAST_URL = "/descargate";
const CONTACT_URL = "/contacto";
const TITLE_MARK = ".section-hero-title-mark";
const WRAPPING_HERO_URLS = [
  CONTACT_URL,
  "/crear-cuenta/planes",
  "/crear-cuenta",
  "/lo-peor-de-lo-peor",
  "/humanos-notables",
];
const ROAST_WIDTHS = [320, 390, 768, 980, 1100, 1280, 1600, 1920];
const OVERLAP_WIDTHS = [320, 390, 1280];
const NARROW_WIDTH = 390;
const VIEWPORT_HEIGHT = 844;

async function openAt(page: Page, url: string, width: number) {
  await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
  await page.goto(url);
  await expect(page.locator(TITLE_MARK).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

function titleLines(page: Page) {
  return page
    .locator(TITLE_MARK)
    .first()
    .evaluate((mark) =>
      [...mark.getClientRects()].map(({ top, bottom }) => ({ top, bottom })),
    );
}

for (const width of ROAST_WIDTHS) {
  test(`keeps the roast hero title on one line at ${width}px`, async ({
    page,
  }) => {
    await openAt(page, ROAST_URL, width);

    expect(await titleLines(page)).toHaveLength(1);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    if (width > NARROW_WIDTH) return;

    const title = await page.locator(TITLE_MARK).first().boundingBox();
    const bag = await page.locator(".roast-hero-image").boundingBox();
    expect(title!.y + title!.height).toBeLessThanOrEqual(bag!.y);
  });
}

for (const url of WRAPPING_HERO_URLS) {
  for (const width of OVERLAP_WIDTHS) {
    test(`does not overlap the hero title lines on ${url} at ${width}px`, async ({
      page,
    }) => {
      await openAt(page, url, width);

      const lines = await titleLines(page);
      lines.slice(1).forEach((line, index) => {
        expect(line.top).toBeGreaterThanOrEqual(lines[index]!.bottom);
      });
    });
  }
}

test("wraps the contact title on desktop, so the overlap check is meaningful", async ({
  page,
}) => {
  await openAt(page, CONTACT_URL, 1280);

  expect((await titleLines(page)).length).toBeGreaterThan(1);
});
