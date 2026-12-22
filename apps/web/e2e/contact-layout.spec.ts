import { expect, test, type Locator } from "@playwright/test";

const CONTACT_PATH = "/contacto";
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 900 };
const MIN_READABLE_FONT_PX = 13;
const INPUT_FONT_PX = "16px";
const HERO_IMAGE_SELECTOR = ".contact-page-hero-image";
const CARD_SELECTOR = ".contact-anonymous-layout .contact-card";
const ASIDE_SELECTOR = ".contact-side";
const MOBILE_MASCOT_SELECTOR = ".section-mobile-mascot";
const DIALOG_NAME = /a nadie le importa lo que tengas que decir/i;
const FORM_HEADING_NAME = "Escribe lo que nadie te ha pedido";
const NAME_FIELD_NAME = "Nombre";
const CLOSE_BUTTON_NAME = "Cerrar";
const ASIDE_TEXT = "Prometemos leerlo. Algún día. Quizá con café.";
const SETTLE_MS = 150;
const STICKY_SCROLL_PX = 200;
const REGISTRATION_STATUS_ROUTE = "**/api/registration-status";
const OPEN_DIALOG_SELECTOR = "dialog[open]";
const LOGIN_LINK_COLOR = "rgb(24, 86, 93)";
const NOTE_LOGIN_LINK_NAME = "iniciar sesión";
const DIALOG_LOGIN_LINK_NAME = "inicia sesión";

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

async function fontSizePx(locator: Locator) {
  return locator.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
}

async function settle(page: import("@playwright/test").Page) {
  await page.evaluate(
    (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    SETTLE_MS,
  );
}

test("shows the hero image above the card and the phrase under it on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);

  const card = page.locator(CARD_SELECTOR);
  await expect(card).toBeVisible();
  const heroImage = page.locator(HERO_IMAGE_SELECTOR);
  await expect(heroImage).toBeVisible();
  const aside = page.locator(ASIDE_SELECTOR);
  await expect(aside).toContainText(ASIDE_TEXT);

  const heroBox = await boxOf(heroImage);
  const cardBox = await boxOf(card);
  const asideBox = await boxOf(aside);
  expect(heroBox.y + heroBox.height).toBeLessThanOrEqual(cardBox.y + 1);
  expect(asideBox.y).toBeGreaterThanOrEqual(cardBox.y + cardBox.height - 1);
  await expect(page.locator(MOBILE_MASCOT_SELECTOR)).toHaveCount(0);
});

test("shows the megaphone strip at about 76px on mobile", async ({ page }) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);

  const megaphone = page.locator(`${ASIDE_SELECTOR} .contact-megaphone`);
  await expect(megaphone).toBeVisible();
  const megaphoneBox = await boxOf(megaphone);
  expect(megaphoneBox.width).toBeGreaterThanOrEqual(70);
  expect(megaphoneBox.width).toBeLessThanOrEqual(82);
});

test("keeps the note and eyebrow readable and inputs at 16px", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);
  await expect(page.locator(CARD_SELECTOR)).toBeVisible();

  const eyebrow = page.locator(`${CARD_SELECTOR} .eyebrow`);
  const note = page.locator(`${CARD_SELECTOR} .contact-plan-note`);
  expect(await fontSizePx(eyebrow)).toBeGreaterThanOrEqual(
    MIN_READABLE_FONT_PX,
  );
  expect(await fontSizePx(note)).toBeGreaterThanOrEqual(MIN_READABLE_FONT_PX);

  for (const input of await page.locator(`${CARD_SELECTOR} input`).all()) {
    expect(await fontSizePx(input)).toBe(Number.parseFloat(INPUT_FONT_PX));
  }
  expect(await fontSizePx(page.locator(`${CARD_SELECTOR} textarea`))).toBe(
    Number.parseFloat(INPUT_FONT_PX),
  );

  await page.setViewportSize(DESKTOP_VIEWPORT);
  expect(await fontSizePx(page.locator(`${CARD_SELECTOR} input`).first())).toBe(
    Number.parseFloat(INPUT_FONT_PX),
  );
});

test("returns focus to the form heading after the close button and keeps the dialog closed", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);

  await page.getByRole("textbox", { name: NAME_FIELD_NAME }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_NAME });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: CLOSE_BUTTON_NAME }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: FORM_HEADING_NAME }),
  ).toBeFocused();
  await settle(page);
  await expect(dialog).toHaveCount(0);
});

test("returns focus to the form heading after Escape and keeps the dialog closed", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto(CONTACT_PATH);

  await page.getByRole("textbox", { name: NAME_FIELD_NAME }).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_NAME });
  await expect(dialog).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: FORM_HEADING_NAME }),
  ).toBeFocused();
  await settle(page);
  await expect(dialog).toHaveCount(0);
});

test("does not move the desktop aside on hover", async ({ page }) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto(CONTACT_PATH);

  const aside = page.locator(`.contact-anonymous-layout ${ASIDE_SELECTOR}`);
  await expect(aside).toBeVisible();
  const restingBox = await boxOf(aside);
  await aside.hover();
  await settle(page);
  const hoveredBox = await boxOf(aside);

  expect(hoveredBox.y).toBeCloseTo(restingBox.y, 0);
});

test("keeps the desktop aside pinned below the header while the form scrolls", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto(CONTACT_PATH);

  const aside = page.locator(`.contact-anonymous-layout ${ASIDE_SELECTOR}`);
  await expect(aside).toHaveCSS("position", "sticky");
  const form = page.locator(CARD_SELECTOR);
  const formTopBefore = (await boxOf(form)).y;
  await page.evaluate((y) => window.scrollTo(0, y), STICKY_SCROLL_PX);
  await settle(page);

  const headerBottom = await page
    .locator(".site-header")
    .evaluate((node) => node.getBoundingClientRect().bottom);
  const asideBox = await boxOf(aside);
  const formBox = await boxOf(form);
  expect(formBox.y).toBeLessThan(formTopBefore);
  expect(asideBox.y).toBeGreaterThanOrEqual(headerBottom);
  expect(asideBox.y + asideBox.height).toBeLessThanOrEqual(
    formBox.y + formBox.height + 1,
  );
});

test("does not pin the aside on mobile", async ({ page }) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);

  await expect(
    page.locator(`.contact-anonymous-layout ${ASIDE_SELECTOR}`),
  ).toHaveCSS("position", "static");
});

test("styles both login links with the brand ink instead of the browser default", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto(CONTACT_PATH);

  const noteLink = page.locator(CARD_SELECTOR).getByRole("link", {
    name: NOTE_LOGIN_LINK_NAME,
  });
  await expect(noteLink).toHaveCSS("color", LOGIN_LINK_COLOR);

  await page.getByLabel(NAME_FIELD_NAME).click();
  const dialog = page.getByRole("dialog", { name: DIALOG_NAME });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("link", { name: DIALOG_LOGIN_LINK_NAME }),
  ).toHaveCSS("color", LOGIN_LINK_COLOR);
});

for (const closeWith of ["Escape", "Entendido"] as const) {
  test(`returns focus to the form heading after closing the verification notice with ${closeWith}`, async ({
    page,
  }) => {
    await page.route(REGISTRATION_STATUS_ROUTE, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ emailVerificationPending: true }),
      }),
    );
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto(CONTACT_PATH);

    await page.getByLabel(NAME_FIELD_NAME).click();
    const notice = page.locator(OPEN_DIALOG_SELECTOR);
    await expect(notice).toHaveCount(1);

    if (closeWith === "Escape") {
      await page.keyboard.press("Escape");
    } else {
      await notice.getByRole("button", { name: closeWith }).click();
    }

    await expect(
      page.getByRole("heading", { name: FORM_HEADING_NAME }),
    ).toBeFocused();
    await settle(page);
    await expect(page.locator(OPEN_DIALOG_SELECTOR)).toHaveCount(0);
  });
}
