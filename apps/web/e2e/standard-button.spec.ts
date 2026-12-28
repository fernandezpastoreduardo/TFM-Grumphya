import { expect, test, type Locator } from "@playwright/test";

const STANDARD_STYLE = {
  borderRadius: "999px",
  paddingInline: "48px",
  color: "rgb(255, 255, 255)",
  backgroundColor: "rgb(8, 127, 137)",
} as const;

async function expectStandardStyle(button: Locator) {
  await expect(button).toBeVisible();
  for (const [property, value] of [
    ["border-radius", STANDARD_STYLE.borderRadius],
    ["padding-left", STANDARD_STYLE.paddingInline],
    ["padding-right", STANDARD_STYLE.paddingInline],
    ["color", STANDARD_STYLE.color],
    ["background-color", STANDARD_STYLE.backgroundColor],
  ] as const) {
    await expect(button).toHaveCSS(property, value);
  }
}

test.describe("standard button", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("styles the cookie notice action like Adelante", async ({ page }) => {
    await page.goto("/");

    await expectStandardStyle(page.getByRole("button", { name: "Entendido" }));
  });

  test("styles other actions like Adelante", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entendido" }).click();

    await expectStandardStyle(page.getByRole("button", { name: "Entrar" }));

    await page.goto("/pagina-que-no-existe");
    await expectStandardStyle(
      page
        .locator('section[aria-labelledby="error-page-title"]')
        .getByRole("link", { name: "Volver al inicio" }),
    );
  });
});
