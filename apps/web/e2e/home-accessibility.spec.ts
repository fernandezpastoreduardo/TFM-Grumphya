import { expect, test, type Page } from "@playwright/test";

const HOME_URL = "/";
const HOME_PAGE = ".home-page";
const HERO_TEXT = ".home-rude-line";
const IDEA_CONTINUE_BUTTON = ".idea-next-button";
const IDEA_CHARACTER_COUNTER = ".idea-input-meta [aria-live='polite']";
const IDEA_TEXTAREA = "#idea-text";
const WCAG_AA_TEXT_CONTRAST = 4.5;

async function getContrastRatio(
  page: Page,
  selector: string,
  backgroundSelector?: string,
) {
  return page.locator(selector).evaluate((element, backgroundSelector) => {
    const parseColor = (color: string) => {
      const channels = [...color.matchAll(/[\d.]+/g)].map(([value]) =>
        Number(value),
      );
      return {
        red: channels[0] ?? 0,
        green: channels[1] ?? 0,
        blue: channels[2] ?? 0,
        alpha: channels.length === 4 ? (channels[3] ?? 1) : 1,
      };
    };
    const luminance = (color: ReturnType<typeof parseColor>) => {
      const linearize = (channel: number) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      };

      return (
        0.2126 * linearize(color.red) +
        0.7152 * linearize(color.green) +
        0.0722 * linearize(color.blue)
      );
    };

    const foreground = parseColor(getComputedStyle(element).color);
    let background = parseColor(getComputedStyle(element).backgroundColor);
    let ancestor: HTMLElement | null = element as HTMLElement;

    while (ancestor && background.alpha < 1) {
      if (backgroundSelector) {
        const target = document.querySelector(backgroundSelector);
        if (target) {
          background = parseColor(getComputedStyle(target).backgroundColor);
          break;
        }
      }
      background = parseColor(getComputedStyle(ancestor).backgroundColor);
      ancestor = ancestor.parentElement;
    }

    const foregroundLuminance = luminance(foreground);
    const backgroundLuminance = luminance(background);
    const lighter = Math.max(foregroundLuminance, backgroundLuminance);
    const darker = Math.min(foregroundLuminance, backgroundLuminance);

    return (lighter + 0.05) / (darker + 0.05);
  }, backgroundSelector);
}

test("keeps the Home form text at WCAG AA contrast on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 823 });
  await page.goto(HOME_URL);

  const continueButton = page.locator(IDEA_CONTINUE_BUTTON).first();
  const characterCounter = page.locator(IDEA_CHARACTER_COUNTER).first();
  await expect(continueButton).toBeVisible();
  await expect(characterCounter).toBeVisible();

  expect(
    await getContrastRatio(page, IDEA_CONTINUE_BUTTON),
  ).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
  expect(
    await getContrastRatio(page, IDEA_CHARACTER_COUNTER, IDEA_TEXTAREA),
  ).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
});

test("separates the ranking privacy note from the continue button on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(HOME_URL);

  const privacyNote = page.locator(".idea-ranking-privacy-note");
  await expect(privacyNote).toBeVisible();
  await expect(page.locator(IDEA_CONTINUE_BUTTON).first()).toBeVisible();
  await expect(privacyNote).toHaveCSS("margin-bottom", "12px");
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`keeps the Home hero text white and readable in dark theme at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("grumphya-theme", "dark");
    });
    await page.setViewportSize(viewport);
    await page.goto(HOME_URL);

    await expect(page.locator(HERO_TEXT)).toHaveCSS(
      "color",
      "rgb(255, 255, 255)",
    );
    expect(
      await getContrastRatio(page, HERO_TEXT, HOME_PAGE),
    ).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
  });
}

test("keeps the privacy link readable and the theme switch on after a dark reload", async ({
  page,
}) => {
  await page.addInitScript(() =>
    window.localStorage.setItem("grumphya-theme", "dark"),
  );
  await page.goto("/");

  await expect(page.getByRole("switch")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect(
    await getContrastRatio(
      page,
      ".idea-ranking-privacy-note a",
      ".idea-step-panel",
    ),
  ).toBeGreaterThanOrEqual(4.5);
});

test("keeps the brand name clear of the theme switch at 320px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const brandTextRight = await page.locator(".home-brand").evaluate((brand) => {
    const range = document.createRange();
    range.selectNodeContents(brand);
    return range.getBoundingClientRect().right;
  });
  const themeSwitch = await page.getByRole("switch").boundingBox();

  expect(brandTextRight).toBeLessThanOrEqual(themeSwitch!.x);
});
