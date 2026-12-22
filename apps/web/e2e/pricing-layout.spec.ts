import { expect, test, type Locator, type Page } from "@playwright/test";

const PRICING_ROUTE = "/precios";
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const NARROW_VIEWPORT = { width: 320, height: 640 };
const WIDE_VIEWPORT = { width: 1600, height: 900 };
const LAPTOP_VIEWPORT = { width: 1280, height: 720 };
const MIN_SMALL_TEXT_FONT_PX = 13;
// The decorative audience silhouettes start around y=575 at 1280x720.
const DESKTOP_BUTTON_MAX_BOTTOM_PX = 680;
const DESKTOP_PRICE_DESCRIPTION_MAX_GAP_PX = 16;
const PRICE_LINE_BOX_MAX_RATIO = 1.1;
const PRICE_VALUE_SELECTOR = ".price-value";
const PLAN_DESCRIPTION_SELECTOR = ".plan-description";
const HERO_IMAGE_SELECTOR = ".pricing-page-hero-image";
const ILUMINADO_CARD_SELECTOR = ".price-card-illuminated";
const FALTON_CARD_SELECTOR = ".price-card-roast";
const ULTRA_CARD_SELECTOR = ".ultra-card";
const RENEWAL_COPY_SELECTOR = ".plan-renewal-copy";
const STICKER_SELECTOR = ".ultra-sticker";
const ULTRA_EYEBROW_SELECTOR = ".ultra-card .plan-tag";
const ULTRA_NAME_SELECTOR = ".ultra-card h2";
const SMALL_TEXT_SELECTORS = [
  ".price-card .plan-tag",
  ".price-card .prototype-stamp",
  STICKER_SELECTOR,
  ULTRA_EYEBROW_SELECTOR,
  ".ultra-card small",
].join(", ");
const ELEGIR_ILUMINADO_NAME = "Elegir Iluminado";
const ELEGIR_FALTON_NAME = "Elegir Faltón";
const ULTRA_NAME = "Elegir UltraChachi";
const DIALOG_NAME = /¿aún estamos así de verde\?/i;
const NOTICE_DISMISS_NAME = "Entendido";

type Box = { x: number; y: number; width: number; height: number };

async function openPricing(page: Page) {
  await page.goto(PRICING_ROUTE);
  const dismiss = page.getByRole("button", { name: NOTICE_DISMISS_NAME });
  if (await dismiss.isVisible()) await dismiss.click();
  await expect(
    page.getByRole("heading", { level: 1, name: /once usos/i }),
  ).toBeVisible();
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

function intersects(a: Box, b: Box) {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

test("shows the coffee hero above the first plan card on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await openPricing(page);

  const heroImage = page.locator(HERO_IMAGE_SELECTOR);
  await expect(heroImage).toBeVisible();
  const heroBox = await boxOf(heroImage);
  const firstCardBox = await boxOf(page.locator(ILUMINADO_CARD_SELECTOR));
  expect(heroBox.y + heroBox.height).toBeLessThanOrEqual(firstCardBox.y);
});

test("keeps the UltraChachi sticker clear of its eyebrow and name at 320px", async ({
  page,
}) => {
  await page.setViewportSize(NARROW_VIEWPORT);
  await openPricing(page);

  const stickerBox = await boxOf(page.locator(STICKER_SELECTOR));
  const eyebrowBox = await boxOf(page.locator(ULTRA_EYEBROW_SELECTOR));
  const nameBox = await boxOf(page.locator(ULTRA_NAME_SELECTOR));
  expect(intersects(stickerBox, eyebrowBox)).toBe(false);
  expect(intersects(stickerBox, nameBox)).toBe(false);
});

test("keeps tags, stamps, sticker and small texts at 13px or more", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await openPricing(page);

  const fontSizes = await page
    .locator(SMALL_TEXT_SELECTORS)
    .evaluateAll((elements) =>
      elements.map((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      ),
    );
  expect(fontSizes.length).toBeGreaterThan(0);
  for (const fontSize of fontSizes) {
    expect(fontSize).toBeGreaterThanOrEqual(MIN_SMALL_TEXT_FONT_PX);
  }
});

test("places the renewal copy after the plan grid, UltraChachi included", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await openPricing(page);

  const renewalBox = await boxOf(page.locator(RENEWAL_COPY_SELECTOR));
  const ultraBox = await boxOf(page.locator(ULTRA_CARD_SELECTOR));
  expect(ultraBox.y + ultraBox.height).toBeLessThanOrEqual(renewalBox.y);
});

test("shows the three plan cards in one row at 1600px", async ({ page }) => {
  await page.setViewportSize(WIDE_VIEWPORT);
  await openPricing(page);

  const cards = [
    ILUMINADO_CARD_SELECTOR,
    FALTON_CARD_SELECTOR,
    ULTRA_CARD_SELECTOR,
  ];
  const boxes = [];
  for (const selector of cards) boxes.push(await boxOf(page.locator(selector)));
  for (let index = 1; index < boxes.length; index += 1) {
    expect(Math.abs(boxes[index].y - boxes[0].y)).toBeLessThan(1);
    expect(boxes[index - 1].x + boxes[index - 1].width).toBeLessThanOrEqual(
      boxes[index].x,
    );
  }
});

test("shows the plan cards side by side on desktop", async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT);
  await openPricing(page);

  const iluminadoBox = await boxOf(page.locator(ILUMINADO_CARD_SELECTOR));
  const faltonBox = await boxOf(page.locator(FALTON_CARD_SELECTOR));
  expect(Math.abs(iluminadoBox.y - faltonBox.y)).toBeLessThan(1);
  expect(iluminadoBox.x + iluminadoBox.width).toBeLessThanOrEqual(faltonBox.x);
});

test("keeps the Iluminado button above the decorative silhouettes at 1280x720", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP_VIEWPORT);
  await openPricing(page);

  const buttonBox = await boxOf(
    page.getByRole("button", { name: ELEGIR_ILUMINADO_NAME }),
  );
  expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(
    DESKTOP_BUTTON_MAX_BOTTOM_PX,
  );
});

test("keeps the plan description close to its price on desktop", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP_VIEWPORT);
  await openPricing(page);

  const card = page.locator(ILUMINADO_CARD_SELECTOR);
  const priceBox = await boxOf(card.locator(PRICE_VALUE_SELECTOR));
  const descriptionBox = await boxOf(card.locator(PLAN_DESCRIPTION_SELECTOR));
  const priceFontSize = await card
    .locator(PRICE_VALUE_SELECTOR)
    .evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize),
    );
  expect(priceBox.height).toBeLessThanOrEqual(
    priceFontSize * PRICE_LINE_BOX_MAX_RATIO,
  );
  expect(descriptionBox.y - (priceBox.y + priceBox.height)).toBeLessThanOrEqual(
    DESKTOP_PRICE_DESCRIPTION_MAX_GAP_PX,
  );
});

test("opens the UltraChachi lesson from the strip", async ({ page }) => {
  await page.setViewportSize(LAPTOP_VIEWPORT);
  await openPricing(page);

  await page.getByRole("button", { name: ULTRA_NAME }).click();

  await expect(page.getByRole("dialog", { name: DIALOG_NAME })).toBeVisible();
});

test.describe("before the page is interactive", () => {
  test.use({ javaScriptEnabled: false });

  test("serves the plan buttons disabled so an early click is not lost", async ({
    page,
  }) => {
    await page.goto(PRICING_ROUTE);

    await expect(
      page.getByRole("button", { name: ELEGIR_ILUMINADO_NAME }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: ELEGIR_FALTON_NAME }),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: ULTRA_NAME })).toBeDisabled();
  });
});
