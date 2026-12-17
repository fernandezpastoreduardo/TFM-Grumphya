import { expect, test } from "@playwright/test";

const PERSPECTIVE_ROUTE = "/buenas-practicas";
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const MIN_MOBILE_PARAGRAPH_FONT_PX = 15;
const CTA_LINK_NAME = "Evaluar una idea";
const HERO_IMAGE_SELECTOR = ".good-practices-hero-image";
const QUOTE_SELECTOR = ".practices-quote";
const STEPS_SELECTOR = ".practice-steps";
const PAGE_PARAGRAPH_SELECTOR = "main .practices-page p";

test("stacks the hero above the quote on mobile with readable paragraphs", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(PERSPECTIVE_ROUTE);

  const heroBox = await page.locator(HERO_IMAGE_SELECTOR).boundingBox();
  const quoteBox = await page.locator(QUOTE_SELECTOR).boundingBox();
  expect(heroBox).not.toBeNull();
  expect(quoteBox).not.toBeNull();
  expect(heroBox!.y + heroBox!.height).toBeLessThanOrEqual(quoteBox!.y);

  const fontSizes = await page
    .locator(PAGE_PARAGRAPH_SELECTOR)
    .evaluateAll((elements) =>
      elements.map((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      ),
    );
  expect(fontSizes.length).toBeGreaterThan(0);
  for (const fontSize of fontSizes) {
    expect(fontSize).toBeGreaterThanOrEqual(MIN_MOBILE_PARAGRAPH_FONT_PX);
  }
});

test("keeps the quote beside the steps and sticky on desktop", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto(PERSPECTIVE_ROUTE);

  const quote = page.locator(QUOTE_SELECTOR);
  const steps = page.locator(STEPS_SELECTOR);
  const quoteBox = await quote.boundingBox();
  const stepsBox = await steps.boundingBox();
  expect(quoteBox).not.toBeNull();
  expect(stepsBox).not.toBeNull();
  expect(quoteBox!.x + quoteBox!.width).toBeLessThanOrEqual(stepsBox!.x);

  const quotePosition = await quote.evaluate((element) => {
    const style = getComputedStyle(element);
    return { position: style.position, top: Number.parseFloat(style.top) };
  });
  expect(quotePosition.position).toBe("sticky");

  await page.evaluate(() => window.scrollTo(0, 400));
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  const scrolledTop = await quote.evaluate(
    (element) => element.getBoundingClientRect().top,
  );
  expect(scrolledTop).toBeCloseTo(quotePosition.top, 0);
});

test("offers exactly one evaluation call to action inside main", async ({
  page,
}) => {
  await page.goto(PERSPECTIVE_ROUTE);

  const ctaLinks = page
    .locator("main")
    .getByRole("link", { name: CTA_LINK_NAME, exact: true });
  await expect(ctaLinks).toHaveCount(1);
  await expect(ctaLinks).toHaveAttribute("href", "/");
});

test("keeps the quote label and the closing prompt at WCAG AA contrast in both themes", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto(PERSPECTIVE_ROUTE);

  const contrastAgainstBackdrop = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const parseChannels = (color: string) =>
        color
          .match(/[\d.]+/g)!
          .slice(0, 4)
          .map(Number);
      const isTransparent = (color: string) =>
        color === "transparent" || parseChannels(color)[3] === 0;
      const getLuminance = (color: string) => {
        const channels = parseChannels(color).slice(0, 3);
        const normalized = color.startsWith("color(srgb")
          ? channels
          : channels.map((channel) => channel / 255);
        const linearize = (channel: number) =>
          channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        return (
          0.2126 * linearize(normalized[0]) +
          0.7152 * linearize(normalized[1]) +
          0.0722 * linearize(normalized[2])
        );
      };
      let backdrop: Element | null = element;
      while (
        backdrop &&
        isTransparent(getComputedStyle(backdrop).backgroundColor)
      ) {
        backdrop = backdrop.parentElement;
      }
      const background = backdrop
        ? getComputedStyle(backdrop).backgroundColor
        : "rgb(255, 255, 255)";
      const foreground = getLuminance(getComputedStyle(element).color);
      const behind = getLuminance(background);
      return (
        (Math.max(foreground, behind) + 0.05) /
        (Math.min(foreground, behind) + 0.05)
      );
    });

  const textSelectors = [".practices-quote-label", ".practices-cta p"];
  for (const selector of textSelectors) {
    expect(await contrastAgainstBackdrop(selector)).toBeGreaterThanOrEqual(4.5);
  }
  await page.getByRole("switch", { name: /activar modo oscuro/i }).click();
  await expect(page.locator(".app-page")).toHaveClass(/theme-dark/);
  for (const selector of textSelectors) {
    expect(await contrastAgainstBackdrop(selector)).toBeGreaterThanOrEqual(4.5);
  }
});
