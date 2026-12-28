import { expect, test } from "@playwright/test";

const PAGES = [
  { path: "/", header: ".home-topbar" },
  { path: "/login", header: ".site-header" },
];

for (const { path, header } of PAGES) {
  test(`leaves no gap between the curtain and the header on ${path}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(path);
    await page.locator(header).waitFor();
    await page.mouse.wheel(0, 250);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);

    // The centre of the curtain is its shallowest point, where content showed.
    const covered = await page.evaluate((selector) => {
      const bar = document.querySelector(selector);
      return [8, 24, 40, 52].every((y) =>
        bar?.contains(document.elementFromPoint(window.innerWidth / 2, y)),
      );
    }, header);

    expect(covered).toBe(true);
  });
}

// On phones the Home header sits above the curtain: nothing may extend over it.
test("keeps the Home curtain uncovered on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator(".home-topbar").waitFor();

  const fill = await page
    .locator(".home-topbar")
    .evaluate((header) => getComputedStyle(header, "::before").content);

  expect(fill).toBe("none");
});
