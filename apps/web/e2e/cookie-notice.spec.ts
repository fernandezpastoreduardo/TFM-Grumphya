import { expect, test, type Page } from "@playwright/test";

const NOTICE_ACKNOWLEDGED_KEY = "grumphya.privacy-notice.acknowledged.v1";
const INITIAL_STORAGE_RESET_KEY = "e2e.cookie-notice.initial-storage-reset";
const NOTICE_DIALOG_NAME = "Ni galletitas ni galletitos";
const NOTICE_BUTTON_NAME = "Entendido";
const NOTICE_SELECTOR = ".cookie-notice";
const ACKNOWLEDGED_CLASS = "cookie-notice-acknowledged";
const SECTION_HEADING = /descárgate a gusto/i;
const OPEN_DIALOG_TAG_PATTERN = /<dialog\b[^>]*\bclass="cookie-notice"[^>]*>/;
const OPEN_ATTRIBUTE_PATTERN = /\sopen(?:=""|[\s>])/;
const VISIBLE_NOTICE_PROBE_KEY = "__cookieNoticeEverVisible";

test("keeps the cookie notice dismissed while navigating between sections", async ({
  page,
}) => {
  await page.addInitScript(
    ({ acknowledgedKey, resetKey }) => {
      if (
        window.location.origin !== "null" &&
        sessionStorage.getItem(resetKey) !== "done"
      ) {
        localStorage.removeItem(acknowledgedKey);
        sessionStorage.setItem(resetKey, "done");
      }
    },
    {
      acknowledgedKey: NOTICE_ACKNOWLEDGED_KEY,
      resetKey: INITIAL_STORAGE_RESET_KEY,
    },
  );
  await page.goto("/");

  const notice = page.getByRole("dialog", {
    name: "Ni galletitas ni galletitos",
  });
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Entendido" }).click();
  await expect(notice).toHaveCount(0);

  await page.getByRole("link", { name: "Planes", exact: true }).click();
  await expect(page).toHaveURL(/\/precios$/);

  await expect(
    page.getByRole("heading", { name: /once usos\. sí, once/i }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: /once usos\. sí, once/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Ni galletitas ni galletitos" }),
  ).toHaveCount(0);
});

test("the notice keeps the same box when it becomes a modal", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 823 });
  await page.addInitScript((acknowledgedKey) => {
    localStorage.removeItem(acknowledgedKey);
  }, NOTICE_ACKNOWLEDGED_KEY);
  await page.goto("/descargate");
  const notice = page.getByRole("dialog", { name: NOTICE_DIALOG_NAME });
  await expect
    .poll(() => notice.evaluate((element) => element.matches(":modal")))
    .toBe(true);

  const modalBox = await notice.boundingBox();
  const inlineBox = await notice.evaluate((element) => {
    const dialog = element as HTMLDialogElement;
    dialog.close();
    dialog.setAttribute("open", "");
    const { width, height } = dialog.getBoundingClientRect();
    return { width, height };
  });

  expect(inlineBox.width).toBeCloseTo(modalBox?.width ?? Number.NaN, 0);
  expect(inlineBox.height).toBeCloseTo(modalBox?.height ?? Number.NaN, 0);
});

test("first visit: the notice is in the raw HTML, then becomes a modal after hydration", async ({
  page,
  request,
}) => {
  await page.addInitScript((acknowledgedKey) => {
    localStorage.removeItem(acknowledgedKey);
  }, NOTICE_ACKNOWLEDGED_KEY);

  const rawHtml = await (await request.get("/descargate")).text();
  const noticeTag = rawHtml.match(OPEN_DIALOG_TAG_PATTERN)?.[0] ?? "";
  expect(noticeTag, "raw HTML should contain the open notice").not.toBe("");
  expect(noticeTag).toMatch(OPEN_ATTRIBUTE_PATTERN);

  await page.goto("/descargate");
  const notice = page.getByRole("dialog", { name: NOTICE_DIALOG_NAME });
  await expect(notice).toBeVisible();

  await expect(notice).toHaveJSProperty("open", true);
  await expect
    .poll(() => notice.evaluate((element) => element.matches(":modal")))
    .toBe(true);
  await expect(
    page.getByRole("button", { name: NOTICE_BUTTON_NAME }),
  ).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(notice).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        (key) => localStorage.getItem(key),
        NOTICE_ACKNOWLEDGED_KEY,
      ),
    )
    .toBe("true");
  await expect(page.locator("html")).toHaveClass(
    new RegExp(ACKNOWLEDGED_CLASS),
  );
});

test("returning visitor: the notice is never displayed", async ({ page }) => {
  await page.addInitScript(
    ({ acknowledgedKey, probeKey, selector }) => {
      localStorage.setItem(acknowledgedKey, "true");
      window[probeKey] = false;
      const isDisplayed = () => {
        const notice = document.querySelector(selector);
        if (!notice) return false;
        if (getComputedStyle(notice).display === "none") return false;
        const rect = notice.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.top < innerHeight
        );
      };
      const probe = () => {
        if (isDisplayed()) window[probeKey] = true;
      };
      new MutationObserver(probe).observe(document, {
        attributes: true,
        childList: true,
        subtree: true,
      });
      const frame = () => {
        probe();
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    {
      acknowledgedKey: NOTICE_ACKNOWLEDGED_KEY,
      probeKey: VISIBLE_NOTICE_PROBE_KEY,
      selector: NOTICE_SELECTOR,
    },
  );

  await page.goto("/descargate");
  await expect(
    page.getByRole("heading", { name: SECTION_HEADING }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveClass(
    new RegExp(ACKNOWLEDGED_CLASS),
  );
  await expect(
    page.getByRole("dialog", { name: NOTICE_DIALOG_NAME }),
  ).toHaveCount(0);
  expect(await readEverVisible(page)).toBe(false);
});

async function readEverVisible(page: Page): Promise<boolean> {
  return page.evaluate(
    (probeKey) =>
      Boolean((window as unknown as Record<string, unknown>)[probeKey]),
    VISIBLE_NOTICE_PROBE_KEY,
  );
}
