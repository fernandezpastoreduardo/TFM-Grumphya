import { expect, test, type Page } from "@playwright/test";

const BUTTON_NAME = "Accede con Gúguel";
const DIALOG_NAME = "Pues no se puede.";
// Sello del pie: se carga solo y no depende del botón.
const FOOTER_WIDGET_ORIGIN = "https://desarrolloseguro.org";
const NOTICE_DISMISS_NAME = "Entendido";
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];
const THEMES = ["light", "dark"] as const;

async function dismissNotice(page: Page) {
  const dismiss = page.getByRole("button", { name: NOTICE_DISMISS_NAME });
  if (await dismiss.isVisible()) await dismiss.click();
}

async function openAndCloseWithKeyboard(page: Page) {
  const button = page.getByRole("button", { name: BUTTON_NAME });
  await expect(button).toBeVisible();
  const url = page.url();
  const origin = new URL(url).origin;
  const external: string[] = [];
  page.on("request", (request) => {
    const requestOrigin = new URL(request.url()).origin;
    if (requestOrigin === origin || requestOrigin === FOOTER_WIDGET_ORIGIN)
      return;
    external.push(request.url());
  });

  await button.press("Enter");
  const dialog = page.getByRole("dialog", { name: DIALOG_NAME });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
  expect(page.url()).toBe(url);
  expect(external).toEqual([]);
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test(`shows the parody lesson on login (${theme}, ${viewport.width}px)`, async ({
      page,
    }) => {
      await page.addInitScript(
        (value) => window.localStorage.setItem("grumphya-theme", value),
        theme,
      );
      await page.setViewportSize(viewport);
      await page.goto("/login");
      await dismissNotice(page);

      await openAndCloseWithKeyboard(page);
    });
  }
}

test("shows the parody lesson on the second registration step", async ({
  page,
}) => {
  await page.goto("/precios");
  await dismissNotice(page);
  await page.getByRole("button", { name: "Elegir Iluminado" }).click();
  await page.waitForURL("**/crear-cuenta");

  await openAndCloseWithKeyboard(page);
});
