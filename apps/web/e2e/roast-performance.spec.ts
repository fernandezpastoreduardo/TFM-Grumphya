import { expect, test } from "@playwright/test";

const MOBILE_VIEWPORT = { width: 412, height: 823 };
const LAPTOP_VIEWPORT = { width: 1280, height: 720 };
const ROAST_PLAN_LINK = /ver el plan faltón/i;
const DARK_MODE_SWITCH = /activar modo oscuro/i;
const FIRST_SAMPLE_ROAST =
  "Quiero una app que haga mi trabajo mientras duermo.";
const NO_PREVIOUS_ROASTS = "No hay mensajes anteriores guardados.";
const ROAST_FAILURE_TITLE = "Se nos ha derramado el café";
const ROAST_RETRY_MESSAGE = "Quería un roast y me he encontrado un error.";
const ROAST_SUCCESS_REPLY = "Hasta el café tiene más iniciativa.";
const OPTIMISTIC_ROAST_TEXT = "Prueba";
const ROAST_DELAY_MS = 1500;
const BAG_MIN_HEIGHT = 200;
const CALLOUT_IMAGE_MAX_WIDTH = 150;
const CARD_BOTTOM_TOLERANCE_PX = 2;
const TYPING_STATUS_NAME = /grumphya está escribiendo/i;
const FONT_FILES_PATTERN = /\/assets\/fonts\//;
const DEMO_HEADING_SELECTOR = ".roast-demo-heading";

function calculateContrastRatio(
  foregroundColor: string,
  backgroundColor: string,
) {
  const luminance = (color: string) => {
    const channels = color
      .match(/[\d.]+/g)!
      .slice(0, 3)
      .map(Number);
    const linear = channels.map((channel) => {
      const normalized = channel / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  };
  const foreground = luminance(foregroundColor);
  const background = luminance(backgroundColor);
  return (
    (Math.max(foreground, background) + 0.05) /
    (Math.min(foreground, background) + 0.05)
  );
}

test("keeps the roast thread in the page flow on every breakpoint instead of an inner scroll", async ({
  page,
}) => {
  for (const viewport of [MOBILE_VIEWPORT, LAPTOP_VIEWPORT]) {
    await page.setViewportSize(viewport);
    await page.goto("/descargate");

    const thread = page.locator(".roast-thread");
    await expect(page.getByText(FIRST_SAMPLE_ROAST)).toBeVisible();
    const threadStyle = await thread.evaluate((element) => {
      const style = getComputedStyle(element);
      return { maxHeight: style.maxHeight, overflowY: style.overflowY };
    });
    expect(threadStyle.maxHeight).toBe("none");
    expect(threadStyle.overflowY).toBe("visible");
    const dockPosition = await page
      .locator(".roast-dock")
      .evaluate((element) => getComputedStyle(element).position);
    expect(dockPosition).toBe("sticky");
  }
});

test("keeps the demo heading the same height before and after the web fonts load", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  const measureDemoHeading = () =>
    page
      .locator(DEMO_HEADING_SELECTOR)
      .evaluate((element) => element.getBoundingClientRect().height);

  await page.route(FONT_FILES_PATTERN, (route) => route.abort());
  await page.goto("/descargate");
  await expect(page.getByText(FIRST_SAMPLE_ROAST)).toBeVisible();
  const fallbackFontHeight = await measureDemoHeading();
  await page.unroute(FONT_FILES_PATTERN);

  await page.goto("/descargate");
  await expect(page.getByText(FIRST_SAMPLE_ROAST)).toBeVisible();
  await page.waitForFunction(() => document.fonts.status === "loaded");
  expect(await measureDemoHeading()).toBeCloseTo(fallbackFontHeight, 0);
});

test("keeps the composer, its help line and counter in one sticky dock", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/descargate");

  const dock = page.locator(".roast-dock");
  await expect(dock.locator(".roast-composer")).toBeVisible();
  await expect(dock.locator(".roast-input-footer")).toBeVisible();
  await expect(dock.locator(".roast-input-count")).toBeVisible();
  const dockStyle = await dock.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      position: style.position,
      bottom: style.bottom,
      zIndex: style.zIndex,
    };
  });
  expect(dockStyle.position).toBe("sticky");
  expect(dockStyle.bottom).toBe("12px");
  expect(Number(dockStyle.zIndex)).toBeGreaterThan(0);
});

test("moves the dock up when there is no history to show", async ({ page }) => {
  await page.setViewportSize(MOBILE_VIEWPORT);

  let releaseUsageResponse = () => {};
  const usageResponsePaused = new Promise<void>((resolve) => {
    releaseUsageResponse = resolve;
  });
  await page.route("**/api/anonymous-usage", async (route) => {
    await usageResponsePaused;
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        ideas: { limit: 3, used: 0, remaining: 3 },
        roasts: { limit: 3, used: 3, remaining: 0 },
      }),
    });
  });

  await page.goto("/descargate");
  await expect(page.getByText(FIRST_SAMPLE_ROAST)).toBeVisible();
  const dock = page.locator(".roast-dock");
  const initialComposerTop = (await dock.boundingBox())?.y;

  releaseUsageResponse();
  await expect(page.getByText(NO_PREVIOUS_ROASTS)).toBeVisible();
  const loadedComposerTop = (await dock.boundingBox())?.y;

  expect(initialComposerTop).toBeDefined();
  expect(loadedComposerTop).toBeDefined();
  expect(initialComposerTop! - loadedComposerTop!).toBeGreaterThan(20);
});

test("keeps the roast composer visible and uncovered by the audience on a laptop", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP_VIEWPORT);
  await page.goto("/descargate");

  const input = page.getByRole("textbox", { name: /tu insulto/i });
  await expect(input).toBeVisible();
  const inputBox = await input.boundingBox();
  expect(inputBox).not.toBeNull();
  expect(inputBox!.y + inputBox!.height).toBeLessThanOrEqual(
    LAPTOP_VIEWPORT.height,
  );
  const topElementIsComposer = await input.evaluate((element) => {
    const composer = element.closest(".roast-composer");
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(
      box.x + box.width / 2,
      box.y + box.height / 2,
    );
    return composer !== null && composer.contains(top);
  });
  expect(topElementIsComposer).toBe(true);
});

test("closes the roast failure modal, blocks the page behind it, and lets the user retry", async ({
  page,
}) => {
  let roastRequestCount = 0;
  await page.route("**/api/roast", async (route) => {
    roastRequestCount += 1;
    if (roastRequestCount === 1) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          code: "ROAST_REPLY_UNAVAILABLE",
          message: "La respuesta de roast no está disponible.",
        }),
      });
      return;
    }
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ reply: ROAST_SUCCESS_REPLY }),
    });
  });

  await page.goto("/descargate");
  const input = page.getByRole("textbox", { name: /tu insulto/i });
  await expect(input).toBeEnabled();
  await input.fill(ROAST_RETRY_MESSAGE);
  await page.getByRole("button", { name: /enviar insulto/i }).click();

  const dialog = page.getByRole("dialog", { name: ROAST_FAILURE_TITLE });
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((element) => element.matches(":modal")))
    .toBe(true);
  const backdropColor = await dialog.evaluate(
    (element) => getComputedStyle(element, "::backdrop").backgroundColor,
  );
  expect(backdropColor).not.toBe("rgba(0, 0, 0, 0)");

  await page.getByRole("button", { name: "Cerrar aviso" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(input).toHaveValue(ROAST_RETRY_MESSAGE);
  await page.getByRole("button", { name: /enviar insulto/i }).click();

  await expect(page.getByText(ROAST_SUCCESS_REPLY)).toBeVisible();
  await expect(dialog).not.toBeVisible();
  expect(roastRequestCount).toBe(2);
});

test("keeps the roast plan link readable in both themes on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/descargate");

  const planLink = page.getByRole("link", { name: ROAST_PLAN_LINK });
  await expect(planLink).toBeVisible();

  const contrastRatio = async () => {
    const colors = await planLink.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        foreground: style.color,
        background: style.backgroundColor,
      };
    });
    return calculateContrastRatio(colors.foreground, colors.background);
  };

  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
  await planLink.hover();
  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
  await page.getByRole("switch", { name: DARK_MODE_SWITCH }).click();
  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
  await planLink.hover();
  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
});

test("shows the user bubble and typing status at once, clears the input, and keeps the reply for later", async ({
  page,
}) => {
  await page.route("**/api/roast", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ROAST_DELAY_MS));
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ reply: ROAST_SUCCESS_REPLY }),
    });
  });

  await page.goto("/descargate");
  const input = page.getByRole("textbox", { name: /tu insulto/i });
  await expect(input).toBeEnabled();
  await input.fill(OPTIMISTIC_ROAST_TEXT);
  await input.press("Enter");

  await expect(input).toHaveValue("");
  const pendingExchange = page.locator(".roast-exchange-pending");
  await expect(pendingExchange.locator(".roast-user")).toContainText(
    OPTIMISTIC_ROAST_TEXT,
  );
  await expect(
    page.getByRole("status", { name: TYPING_STATUS_NAME }),
  ).toBeVisible();
  await expect(page.getByText(ROAST_SUCCESS_REPLY)).toHaveCount(0);

  await expect(page.getByText(ROAST_SUCCESS_REPLY)).toBeVisible();
  await expect(pendingExchange).toHaveCount(0);
  await expect(
    page.locator(".roast-exchange .roast-user", {
      hasText: OPTIMISTIC_ROAST_TEXT,
    }),
  ).toHaveCount(1);
});

test("reveals the pending exchange above the sticky dock on a phone", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.route("**/api/roast", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ROAST_DELAY_MS));
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ reply: ROAST_SUCCESS_REPLY }),
    });
  });

  await page.goto("/descargate");
  const input = page.getByRole("textbox", { name: /tu insulto/i });
  await expect(input).toBeEnabled();
  await input.fill(OPTIMISTIC_ROAST_TEXT);
  await input.press("Enter");

  const userBubble = page.locator(".roast-exchange-pending .roast-user");
  await expect(userBubble).toBeVisible();
  const { bubbleBottom, dockTop, viewportHeight } = await page.evaluate(() => {
    const bubble = document.querySelector(
      ".roast-exchange-pending .roast-user",
    );
    const dock = document.querySelector(".roast-dock");
    return {
      bubbleBottom: bubble?.getBoundingClientRect().bottom ?? Number.NaN,
      dockTop: dock?.getBoundingClientRect().top ?? Number.NaN,
      viewportHeight: window.innerHeight,
    };
  });
  expect(bubbleBottom).toBeGreaterThan(0);
  expect(bubbleBottom).toBeLessThanOrEqual(viewportHeight);
  expect(bubbleBottom).toBeLessThanOrEqual(dockTop);
  await expect(
    page.getByRole("status", { name: TYPING_STATUS_NAME }),
  ).toBeVisible();
});

test("keeps the bag mascot fully above the chat cards on a laptop", async ({
  page,
}) => {
  for (const viewport of [LAPTOP_VIEWPORT, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/descargate");

    const bag = page.locator(".roast-hero-image");
    await expect(bag).toBeVisible();
    // The workspace is lazy; the eager bag can paint before the cards exist.
    await expect(page.locator(".roast-demo")).toBeVisible();
    const bagBox = await bag.boundingBox();
    const cardBox = await page.locator(".roast-demo").boundingBox();
    expect(bagBox).not.toBeNull();
    expect(cardBox).not.toBeNull();
    expect(bagBox!.height).toBeGreaterThanOrEqual(BAG_MIN_HEIGHT);
    expect(bagBox!.y + bagBox!.height).toBeLessThanOrEqual(cardBox!.y);
    const topElementIsBag = await bag.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return top !== null && element.contains(top);
    });
    expect(topElementIsBag).toBe(true);
  }
});

test("places the plan callout as a full-width banner below both columns on a laptop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/descargate");

  const callout = page.locator(".roast-aside");
  await expect(callout).toBeVisible();
  const chatBox = await page.locator(".roast-demo").boundingBox();
  const rankingBox = await page.locator(".roast-ranking-card").boundingBox();
  const calloutBox = await callout.boundingBox();
  expect(chatBox).not.toBeNull();
  expect(rankingBox).not.toBeNull();
  expect(calloutBox).not.toBeNull();
  expect(calloutBox!.y).toBeGreaterThanOrEqual(chatBox!.y + chatBox!.height);
  expect(calloutBox!.y).toBeGreaterThanOrEqual(
    rankingBox!.y + rankingBox!.height,
  );
  const layoutBox = await page.locator(".roast-layout").boundingBox();
  expect(calloutBox!.width).toBeGreaterThan(layoutBox!.width * 0.95);
  const imageBox = await callout.locator(".aside-creature").boundingBox();
  expect(imageBox!.x).toBeLessThan(calloutBox!.x + calloutBox!.width / 3);
  expect(imageBox!.width).toBeLessThanOrEqual(CALLOUT_IMAGE_MAX_WIDTH);
});

test("does not stretch the chat card to the ranking height on a laptop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/descargate");

  const chat = page.locator(".roast-demo");
  const footnote = chat.locator("> .prototype-stamp:last-child");
  const chatBox = await chat.boundingBox();
  const footnoteBox = await footnote.boundingBox();
  expect(chatBox).not.toBeNull();
  expect(footnoteBox).not.toBeNull();
  const chatSpacing = await chat.evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      Number.parseFloat(style.paddingBottom) +
      Number.parseFloat(style.borderBottomWidth)
    );
  });
  const footnoteMargin = await footnote.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).marginBottom),
  );
  const gapBelowFootnote =
    chatBox!.y + chatBox!.height - (footnoteBox!.y + footnoteBox!.height);
  expect(gapBelowFootnote).toBeLessThanOrEqual(
    chatSpacing + footnoteMargin + CARD_BOTTOM_TOLERANCE_PX,
  );
});

const ROAST_SWING_ANIMATION_NAME = "roast-bag-swing";
const ROAST_BAG_SELECTOR = ".roast-hero-image";
const ROAST_SENDING_STATUS = /enviando tu mensaje/i;
const MAX_TAB_STOPS_BEFORE_COMPOSER = 60;

test("sends a roast with the keyboard, announces the send, and keeps the composer focused", async ({
  page,
}) => {
  await page.route("**/api/roast", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, ROAST_DELAY_MS));
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ reply: ROAST_SUCCESS_REPLY }),
    });
  });

  await page.goto("/descargate");
  const input = page.getByRole("textbox", { name: /tu insulto/i });
  await expect(input).toBeEnabled();
  // Bounded Tab walk from the document start until the composer takes focus.
  for (let step = 0; step < MAX_TAB_STOPS_BEFORE_COMPOSER; step += 1) {
    if (await input.evaluate((element) => element === document.activeElement)) {
      break;
    }
    await page.keyboard.press("Tab");
  }
  await expect(input).toBeFocused();
  await page.keyboard.type(OPTIMISTIC_ROAST_TEXT);
  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("status").filter({ hasText: ROAST_SENDING_STATUS }),
  ).toBeVisible();
  await expect(page.getByText(ROAST_SUCCESS_REPLY)).toBeVisible();
  await expect(input).toBeEnabled();
  await expect(input).toBeFocused();
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`swings the bag after a send with reducedMotion=${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.route("**/api/roast", (route) =>
      route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ reply: ROAST_SUCCESS_REPLY }),
      }),
    );

    await page.goto("/descargate");
    const input = page.getByRole("textbox", { name: /tu insulto/i });
    await expect(input).toBeEnabled();
    await input.fill(OPTIMISTIC_ROAST_TEXT);
    await input.press("Enter");

    const bag = page.locator(ROAST_BAG_SELECTOR);
    await expect(bag).toHaveClass(/roast-hero-image-swing/);
    const animationName = await bag.evaluate(
      (element) => getComputedStyle(element).animationName,
    );
    expect(animationName).toBe(
      reducedMotion === "reduce" ? "none" : ROAST_SWING_ANIMATION_NAME,
    );
  });
}
