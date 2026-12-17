import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const HOME_DESCRIPTION = (
  JSON.parse(
    readFileSync(
      new URL("../src/shared/prerendered-public-routes.json", import.meta.url),
      "utf8",
    ),
  ) as Array<{ path: string; seo: { description: string } }>
).find(({ path }) => path === "/")!.seo.description;

const DESKTOP_VIEWPORT = { width: 1200, height: 1000 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };
const ROAST_HERO_ROUTE = "/descargate";
const SECTION_HERO_ROUTES = [
  "/acreditaciones/DS-GRUMPHYA-2026-001",
  "/lo-peor-de-lo-peor",
  "/descargate",
  "/humanos-notables",
  "/buenas-practicas",
  "/precios",
  "/contacto",
  "/login",
  "/crear-cuenta",
  "/perfil",
  "/panel-control",
  "/recuperar-contrasena",
  "/restablecer-contrasena",
  "/verificar-cuenta",
  "/politica-de-privacidad",
  "/terminos-y-condiciones",
] as const;

function getSectionHeroRole(route: string): "guest" | "user" | "admin" {
  if (route === "/perfil") return "user";
  if (route === "/panel-control") return "admin";
  return "guest";
}

const HERO_ASSETS = [
  {
    path: "/humanos-notables",
    mascotClass: "mascot-notable-humans",
    asset: "/assets/grumphya/notable-humans-hero.svg",
  },
  {
    path: "/buenas-practicas",
    mascotClass: "mascot-good-practices",
    asset: "/assets/grumphya/good-practices-checklist.svg",
  },
  {
    path: "/contacto",
    mascotClass: "mascot-contact",
    asset: "/assets/grumphya/contact-hero-phone.svg",
  },
  {
    path: "/precios",
    mascotClass: "mascot-plans",
    asset: "/assets/grumphya/plans-coffee.svg",
  },
  {
    path: "/panel-control",
    mascotClass: "mascot-admin",
    asset: "/assets/grumphya/admin-dashboard-audit.svg",
    role: "admin",
  },
] as const;

async function assetHasTransparentPixels(page: Page, assetPath: string) {
  return page.evaluate(async (path) => {
    const image = new Image();
    image.src = path;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) return false;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let alphaIndex = 3; alphaIndex < pixels.length; alphaIndex += 4) {
      if (pixels[alphaIndex] < 255) return true;
    }
    return false;
  }, assetPath);
}

test("keeps the Home hero and workspace spacing at desktop width", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto("/");
  // This test types and submits before the tone step: it needs hydration to finish.
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { name: /antes de construirla/i }),
  ).toBeVisible();
  await expect(page.locator(".home-topbar .theme-switch-thumb")).toBeEmpty();

  const desktopSpacing = await page.evaluate(() => {
    const heading = document.querySelector(".home-heading");
    const workspace = document.querySelector(".home-workspace");
    const copy = document.querySelector(".home-heading-copy");
    const result = document.querySelector(".home-result");
    const marketing = document.querySelector(".home-marketing");
    const footer = document.querySelector(".home-footer");
    if (!heading || !workspace || !copy || !result || !marketing || !footer)
      return null;
    return {
      headingMarginBottom: getComputedStyle(heading).marginBottom,
      headingMinHeight: getComputedStyle(heading).minHeight,
      workspaceMarginTop: getComputedStyle(workspace).marginTop,
      copyPaddingTop: getComputedStyle(copy).paddingTop,
      copyGap: getComputedStyle(copy).gap,
      resultMarginTop: getComputedStyle(result).marginTop,
      marketingMarginTop: getComputedStyle(marketing).marginTop,
      footerMarginTop: getComputedStyle(footer).marginTop,
    };
  });

  expect(desktopSpacing).toEqual({
    headingMarginBottom: "0px",
    headingMinHeight: "0px",
    workspaceMarginTop: "24px",
    copyPaddingTop: "0px",
    copyGap: "8px",
    resultMarginTop: "40px",
    marketingMarginTop: "40px",
    footerMarginTop: "40px",
  });

  const homeHero = await page
    .locator(".home-hero-layout > .home-hero-stage .home-creature-image")
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        source: (element as HTMLImageElement).getAttribute("src"),
        objectFit: style.objectFit,
        objectPosition: style.objectPosition,
      };
    });
  expect(homeHero.source).toContain("/assets/grumphya/home-grumpy-judge.webp");
  expect(homeHero.objectFit).toBe("contain");
  expect(homeHero.objectPosition).toBe("50% 100%");
  const homeStage = page.locator(".home-hero-layout > .home-hero-stage");
  const homeMascotBox = await page
    .locator(".home-hero-layout > .home-hero-stage .home-creature")
    .boundingBox();
  const homeStageBox = await homeStage.boundingBox();
  const homeFunctionalBox = await page
    .locator(".home-functional-column")
    .boundingBox();
  expect(homeMascotBox).not.toBeNull();
  expect(homeStageBox).not.toBeNull();
  expect(homeFunctionalBox).not.toBeNull();
  expect(homeMascotBox!.width / homeStageBox!.width).toBeGreaterThan(0.8);
  expect(homeStageBox!.height).toBeCloseTo(homeFunctionalBox!.height, 0);
  const homeAssetPath = "/assets/grumphya/home-grumpy-judge.webp";
  const homeAssetResponse = await page.request.get(homeAssetPath);
  expect(homeAssetResponse.ok()).toBe(true);
  expect(homeAssetResponse.headers()["content-type"]).toContain("image/webp");
  expect(await assetHasTransparentPixels(page, homeAssetPath)).toBe(true);

  const toneIllustrations = [
    {
      selector: ".idea-tone-illustration-soft",
      asset: "/assets/grumphya/idea-tone-soft-bandage-v3.png",
    },
    {
      selector: ".idea-tone-illustration-hard",
      asset: "/assets/grumphya/idea-tone-hard-boxing-v3.png",
    },
  ] as const;
  await page
    .getByRole("textbox", { name: /a ver, cuéntame/i })
    .fill("Una app para compartir herramientas entre vecinos");
  await page.getByRole("button", { name: /adelante/i }).click();
  for (const illustration of toneIllustrations) {
    const renderedBackground = await page
      .locator(illustration.selector)
      .evaluate((element) => getComputedStyle(element).backgroundImage);
    expect(renderedBackground).toContain(illustration.asset);
    const response = await page.request.get(illustration.asset);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/png");
    expect(await assetHasTransparentPixels(page, illustration.asset)).toBe(
      true,
    );
  }
});

test("uses the mobile curtain and omits the audience on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /antes de construirla/i }),
  ).toBeVisible();

  const homeMobileBackgrounds = await page.evaluate(() => {
    const home = document.querySelector(".home-page");
    if (!home) return null;
    return [
      getComputedStyle(home, "::before").backgroundImage,
      getComputedStyle(home, "::after").backgroundImage,
    ];
  });
  expect(homeMobileBackgrounds).toEqual([
    expect.stringContaining("stage-curtain-mobile-v1.webp"),
    "none",
  ]);
  const narrowCurtain = await page.evaluate(() => {
    const home = document.querySelector(".home-page");
    if (!home) return null;
    const curtain = getComputedStyle(home, "::before");
    return { height: curtain.height, backgroundSize: curtain.backgroundSize };
  });
  expect(narrowCurtain).toEqual({
    height: "32px",
    backgroundSize: "100% auto",
  });

  await page.setViewportSize({ width: 640, height: 844 });
  const maximumMobileCurtain = await page.evaluate(() => {
    const home = document.querySelector(".home-page");
    if (!home) return null;
    const curtain = getComputedStyle(home, "::before");
    return { height: curtain.height, backgroundImage: curtain.backgroundImage };
  });
  expect(maximumMobileCurtain).toEqual({
    height: "48px",
    backgroundImage: expect.stringContaining("stage-curtain-mobile-v1.webp"),
  });

  await page.setViewportSize(DESKTOP_VIEWPORT);
  const homeDesktopBackgrounds = await page.evaluate(() => {
    const home = document.querySelector(".home-page");
    if (!home) return null;
    return [
      getComputedStyle(home, "::before").backgroundImage,
      getComputedStyle(home, "::after").backgroundImage,
    ];
  });
  expect(homeDesktopBackgrounds).toEqual([
    expect.stringContaining("stage-curtain-v2.webp"),
    expect.stringContaining("audience-rounded.webp"),
  ]);

  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/precios");
  await expect(
    page.getByRole("heading", { name: "Once usos. Sí, once." }),
  ).toBeVisible();
  await expect(
    page.locator(
      'link[rel="preload"][as="image"][href="/assets/grumphya/stage-curtain-mobile-v1.webp"]',
    ),
  ).toHaveAttribute("media", "(max-width: 640px)");
  const sectionMobileBackgrounds = await page.evaluate(() => {
    const section = document.querySelector(".app-page");
    if (!section) return null;
    return [
      getComputedStyle(section, "::before").backgroundImage,
      getComputedStyle(section, "::after").backgroundImage,
    ];
  });
  expect(sectionMobileBackgrounds).toEqual([
    expect.stringContaining("stage-curtain-mobile-v1.webp"),
    "none",
  ]);

  await page.setViewportSize(DESKTOP_VIEWPORT);
  const sectionDesktopBackgrounds = await page.evaluate(() => {
    const section = document.querySelector(".app-page");
    if (!section) return null;
    return [
      getComputedStyle(section, "::before").backgroundImage,
      getComputedStyle(section, "::after").backgroundImage,
    ];
  });
  expect(sectionDesktopBackgrounds).toEqual([
    expect.stringContaining("stage-curtain-v2.webp"),
    expect.stringContaining("audience-rounded.webp"),
  ]);
});

test("sizes every section hero to its copy on desktop", async ({ page }) => {
  test.setTimeout(90_000);
  let authenticatedRole: "guest" | "user" | "admin" = "guest";
  await page.route("**/api/auth/refresh", (route) => {
    if (authenticatedRole === "guest") {
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ accessToken: "e2e-hero-session" }),
    });
  });
  await page.route("**/api/account/profile", (route) => {
    if (authenticatedRole === "guest") {
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        body: "{}",
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          role: authenticatedRole,
          email: "persona@example.es",
          username: "PersonaE2E",
          emailVerified: true,
          createdAt: "2026-10-29T12:00:00.000Z",
          publicRankingsOptIn: false,
        },
        plans: [],
      }),
    });
  });

  const assertHeroFollowsCopy = async (
    route: string,
    viewportWidth: number,
  ) => {
    authenticatedRole = getSectionHeroRole(route);
    await page.setViewportSize({ width: viewportWidth, height: 1000 });
    await page.goto(route);
    const hero = page.locator(".section-hero");
    await expect(hero).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    if (route === "/perfil") {
      await expect(
        page.getByRole("heading", {
          name: "Tu cuenta. Tus planes. Tus intentos.",
        }),
      ).toBeVisible();
    }
    if (route === "/panel-control") {
      await expect(
        page.getByRole("heading", { name: "Panel de control" }),
      ).toBeVisible();
    }

    const geometry = await hero.evaluate((element) => {
      const copyElement = element.querySelector(".section-hero-copy");
      if (!copyElement) return null;
      const heroStyle = getComputedStyle(element);
      const mascot = element.querySelector(".section-hero-mascot");
      return {
        height: element.getBoundingClientRect().height,
        copyHeight: copyElement.getBoundingClientRect().height,
        verticalPadding:
          Number.parseFloat(heroStyle.paddingTop) +
          Number.parseFloat(heroStyle.paddingBottom) +
          Number.parseFloat(heroStyle.borderTopWidth) +
          Number.parseFloat(heroStyle.borderBottomWidth),
        mascotPosition: mascot ? getComputedStyle(mascot).position : null,
        mascotHeight: mascot?.offsetHeight ?? null,
      };
    });

    expect(geometry, `${route} should render hero copy`).not.toBeNull();
    if (route === ROAST_HERO_ROUTE) {
      // The roast bag takes its own row above the chat cards, so the hero is taller than its copy.
      expect(geometry!.mascotPosition).toBe("relative");
      expect(geometry!.height).toBeGreaterThanOrEqual(geometry!.mascotHeight!);
      return;
    }
    expect(geometry!.height - geometry!.copyHeight).toBeGreaterThanOrEqual(
      geometry!.verticalPadding - 2,
    );
    expect(geometry!.height - geometry!.copyHeight).toBeLessThanOrEqual(
      geometry!.verticalPadding + 2,
    );
    if (geometry!.mascotPosition !== null) {
      expect(geometry!.mascotPosition).toBe("absolute");
      expect(geometry!.mascotHeight).toBeGreaterThan(0);
      expect(geometry!.height - geometry!.mascotHeight).toBeLessThanOrEqual(4);
    }
  };

  for (const route of SECTION_HERO_ROUTES) {
    await assertHeroFollowsCopy(route, 1200);
  }
  for (const viewportWidth of [980, 1600]) {
    await assertHeroFollowsCopy("/crear-cuenta", viewportWidth);
    await assertHeroFollowsCopy("/buenas-practicas", viewportWidth);
    await assertHeroFollowsCopy("/politica-de-privacidad", viewportWidth);
  }
});

test("serves crawl metadata and preloads critical fonts and artwork", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".home-page")).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    HOME_DESCRIPTION,
  );
  const curtainPreload = page.locator(
    'link[rel="preload"][as="image"][href="/assets/grumphya/stage-curtain-v2.webp"]',
  );
  await expect(curtainPreload).toHaveCount(1);
  await expect(curtainPreload).toHaveAttribute("fetchpriority", "high");
  await expect(curtainPreload).toHaveAttribute("media", "(min-width: 641px)");
  const mobileCurtainPreload = page.locator(
    'link[rel="preload"][as="image"][href="/assets/grumphya/stage-curtain-mobile-v1.webp"]',
  );
  await expect(mobileCurtainPreload).toHaveCount(1);
  await expect(mobileCurtainPreload).toHaveAttribute(
    "media",
    "(max-width: 640px)",
  );

  const desktopMascotPreload = page.locator(
    'link[rel="preload"][as="image"][href="/assets/grumphya/home-grumpy-judge.webp"]',
  );
  await expect(desktopMascotPreload).toHaveCount(1);
  await expect(desktopMascotPreload).toHaveAttribute("fetchpriority", "high");
  await expect(desktopMascotPreload).toHaveAttribute(
    "media",
    "(min-width: 980px)",
  );

  const fredokaPreload = page.locator(
    'link[rel="preload"][as="font"][href="/assets/fonts/Fredoka-Variable-latin.woff2"]',
  );
  await expect(fredokaPreload).toHaveCount(1);
  await expect(fredokaPreload).toHaveAttribute("fetchpriority", "high");
  await expect(fredokaPreload).toHaveAttribute("crossorigin");

  const robotsResponse = await page.request.get("/robots.txt");
  expect(robotsResponse.ok()).toBe(true);
  expect(robotsResponse.headers()["content-type"]).toContain("text/plain");
  const robotsRules = await robotsResponse.text();
  expect(robotsRules).toContain("Allow: /");
  for (const privatePath of [
    "/login",
    "/crear-cuenta",
    "/perfil",
    "/panel-control",
  ]) {
    expect(robotsRules).toContain(`Disallow: ${privatePath}`);
  }

  const webpAssets = [
    "/assets/grumphya/home-grumpy-judge.webp",
    "/assets/grumphya/mascot-crossed-arms.webp",
    "/assets/grumphya/audience-rounded.webp",
    "/assets/grumphya/stage-curtain-v2.webp",
    "/assets/grumphya/stage-curtain-mobile-v1.webp",
    "/assets/grumphya/cookie-kick.webp",
  ];
  for (const assetPath of webpAssets) {
    const response = await page.request.get(assetPath);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/webp");
    expect(await assetHasTransparentPixels(page, assetPath)).toBe(true);
  }
  const mobileCurtainDimensions = await page.evaluate(async () => {
    const image = new Image();
    image.src = "/assets/grumphya/stage-curtain-mobile-v1.webp";
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  });
  expect(mobileCurtainDimensions).toEqual({ width: 640, height: 58 });
  const mobileCurtainResponse = await page.request.get(
    "/assets/grumphya/stage-curtain-mobile-v1.webp",
  );
  expect((await mobileCurtainResponse.body()).byteLength).toBeLessThan(10_000);
  const crossedArmsDimensions = await page.evaluate(async () => {
    const image = new Image();
    image.src = "/assets/grumphya/mascot-crossed-arms.webp";
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  });
  expect(crossedArmsDimensions).toEqual({ width: 700, height: 856 });

  const homeAudienceBackground = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector(".home-page")!, "::after")
        .backgroundImage,
  );
  const homeCurtainBackground = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector(".home-page")!, "::before")
        .backgroundImage,
  );
  expect(homeAudienceBackground).toContain(
    "/assets/grumphya/audience-rounded.webp",
  );
  expect(homeCurtainBackground).toContain(
    "/assets/grumphya/stage-curtain-v2.webp",
  );

  await page.evaluate(() =>
    localStorage.removeItem("grumphya.privacy-notice.acknowledged.v1"),
  );
  await page.reload();
  await expect(page.locator(".cookie-notice-mascot")).toHaveAttribute(
    "src",
    "/assets/grumphya/cookie-kick-188.webp",
  );
  await expect(page.locator(".cookie-notice-mascot")).toHaveAttribute(
    "srcset",
    "/assets/grumphya/cookie-kick-188.webp 188w, /assets/grumphya/cookie-kick-376.webp 376w, /assets/grumphya/cookie-kick.webp 570w",
  );

  await page.goto("/precios");
  await expect(page.locator(".app-page")).toBeVisible();
  const sectionAudienceBackground = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector(".app-page")!, "::after")
        .backgroundImage,
  );
  expect(sectionAudienceBackground).toContain(
    "/assets/grumphya/audience-rounded.webp",
  );
  const sectionCurtainBackground = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector(".app-page")!, "::before")
        .backgroundImage,
  );
  expect(sectionCurtainBackground).toContain(
    "/assets/grumphya/stage-curtain-v2.webp",
  );
});

test("aligns login content and keeps Good Practices editorial content in flow", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto("/login");
  await expect(
    page.getByRole("heading", {
      name: "¿Vienes a por más? Estupendo, tengo un buen par de servidores para eso.",
    }),
  ).toBeVisible();

  const loginAlignment = await page
    .locator(".authentication-layout")
    .evaluate((element) => getComputedStyle(element).alignItems);
  expect(loginAlignment).toBe("start");

  await page.setViewportSize({ width: 979, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".authentication-layout")
        .evaluate((element) => getComputedStyle(element).alignItems),
    )
    .toBe("center");
  await page.setViewportSize({ width: 980, height: 844 });
  await expect
    .poll(() =>
      page
        .locator(".authentication-layout")
        .evaluate((element) => getComputedStyle(element).alignItems),
    )
    .toBe("start");
  await expect(
    page.getByRole("heading", { name: "Tu historial no es público." }),
  ).toBeVisible();

  await page.goto("/buenas-practicas");
  await expect(
    page.getByRole("heading", {
      name: "¿A quién le pasa?",
    }),
  ).toBeVisible();
  await expect(page.getByText(/contenido editorial en revisión/i)).toHaveCount(
    0,
  );
  const introPosition = await page
    .locator(".practices-intro")
    .evaluate((element) => getComputedStyle(element).position);
  expect(introPosition).toBe("static");

  const mascotPath = "/assets/grumphya/good-practices-validate-idea.svg";
  await expect(page.locator(".calm-mascot")).toHaveAttribute("src", mascotPath);
  const mascotResponse = await page.request.get(mascotPath);
  expect(mascotResponse.ok()).toBe(true);
  expect(mascotResponse.headers()["content-type"]).toContain("image/svg+xml");
  expect(await assetHasTransparentPixels(page, mascotPath)).toBe(true);

  const companionAssets = [
    {
      selector: ".practice-companion-pink",
      asset: "/assets/grumphya/good-practices-companion-pink.svg",
    },
    {
      selector: ".practice-companion-yellow",
      asset: "/assets/grumphya/good-practices-companion-yellow.svg",
    },
  ] as const;
  for (const companion of companionAssets) {
    const background = await page
      .locator(companion.selector)
      .evaluate((element) => getComputedStyle(element).backgroundImage);
    expect(background).toContain(companion.asset);
    const response = await page.request.get(companion.asset);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("image/svg+xml");
    expect(await assetHasTransparentPixels(page, companion.asset)).toBe(true);
  }
});

test("keeps the password visibility control usable on a mobile login", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/login");

  const password = page.getByLabel("Contraseña", { exact: true });
  const revealButton = page.getByRole("button", {
    name: "Mostrar contraseña",
  });
  await expect(password).toHaveAttribute("type", "password");
  await expect(revealButton).toBeVisible();

  const controlBounds = await page
    .locator(".authentication-password-field")
    .evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return { left: bounds.left, right: bounds.right };
    });
  expect(controlBounds.left).toBeGreaterThanOrEqual(0);
  expect(controlBounds.right).toBeLessThanOrEqual(MOBILE_VIEWPORT.width);

  await revealButton.focus();
  await page.keyboard.press("Enter");
  await expect(password).toHaveAttribute("type", "text");
  await expect(
    page.getByRole("button", { name: "Ocultar contraseña" }),
  ).toBeVisible();
});

test("keeps the Home navigation opaque and above the idea form in both themes", async ({
  page,
}) => {
  await page.goto("/");
  // Layout is measured right after this: wait for the network to settle, not just the load event.
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByRole("heading", { name: /antes de construirla/i }),
  ).toBeVisible();

  const readNavigationLayers = () =>
    page.evaluate(() => {
      const home = document.querySelector(".home-page");
      const navigation = document.querySelector(".home-topbar");
      const ideaWorkspace = document.querySelector(".home-workspace");
      if (!home || !navigation || !ideaWorkspace) return null;
      const themeBackgroundProbe = document.createElement("div");
      themeBackgroundProbe.style.backgroundColor = getComputedStyle(home)
        .getPropertyValue("--color-mint")
        .trim();
      document.body.append(themeBackgroundProbe);
      const pageThemeBackground =
        getComputedStyle(themeBackgroundProbe).backgroundColor;
      themeBackgroundProbe.remove();
      return {
        pageThemeBackground,
        isDarkTheme: home.classList.contains("theme-dark"),
        navigationBackground: getComputedStyle(navigation).backgroundColor,
        navigationZIndex: Number.parseInt(
          getComputedStyle(navigation).zIndex,
          10,
        ),
        navigationTop: Number.parseFloat(getComputedStyle(navigation).top),
        expectedNavigationTop:
          window.innerWidth < 980
            ? Math.min(42, Math.max(28, window.innerWidth * 0.08 - 2))
            : Math.min(96, Math.max(82, window.innerWidth * 0.06 + 10)) - 16,
        ideaWorkspaceZIndex: Number.parseInt(
          getComputedStyle(ideaWorkspace).zIndex,
          10,
        ),
        curtainZIndex: Number.parseInt(
          getComputedStyle(home, "::before").zIndex,
          10,
        ),
        curtainOpacity: getComputedStyle(home, "::before").opacity,
        audienceZIndex: Number.parseInt(
          getComputedStyle(home, "::after").zIndex,
          10,
        ),
        characterCounterPosition: getComputedStyle(
          document.querySelector(".idea-input-meta")!,
        ).position,
      };
    });

  const lightThemeLayers = await readNavigationLayers();
  expect(lightThemeLayers).not.toBeNull();
  expect(lightThemeLayers!.isDarkTheme).toBe(false);
  expect(lightThemeLayers!.navigationBackground).toBe(
    lightThemeLayers!.pageThemeBackground,
  );
  expect(lightThemeLayers!.navigationZIndex).toBeGreaterThan(
    lightThemeLayers!.ideaWorkspaceZIndex,
  );
  expect(lightThemeLayers!.navigationTop).toBe(
    lightThemeLayers!.expectedNavigationTop,
  );
  expect(lightThemeLayers!.curtainZIndex).toBe(
    lightThemeLayers!.audienceZIndex,
  );
  expect(lightThemeLayers!.curtainOpacity).toBe("1");
  expect(lightThemeLayers!.characterCounterPosition).toBe("static");

  await page.getByRole("switch", { name: "Activar modo oscuro" }).click();
  await expect(page.locator(".home-page")).toHaveClass(/theme-dark/);
  await expect(page.locator(".home-topbar .theme-switch-thumb")).toBeEmpty();
  const darkThemeLayers = await readNavigationLayers();
  expect(darkThemeLayers).not.toBeNull();
  expect(darkThemeLayers!.isDarkTheme).toBe(true);
  expect(darkThemeLayers!.navigationBackground).toBe(
    darkThemeLayers!.pageThemeBackground,
  );
  expect(darkThemeLayers!.navigationZIndex).toBeGreaterThan(
    darkThemeLayers!.ideaWorkspaceZIndex,
  );
  expect(darkThemeLayers!.curtainOpacity).toBe("1");

  await page.setViewportSize({ width: 979, height: 844 });
  const homeAt979 = await readNavigationLayers();
  expect(homeAt979!.navigationTop).toBe(homeAt979!.expectedNavigationTop);

  await page.setViewportSize({ width: 980, height: 844 });
  const homeAt980 = await readNavigationLayers();
  expect(homeAt980!.navigationTop).toBe(homeAt980!.expectedNavigationTop);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".home-topbar .theme-switch-thumb")).toBeEmpty();
  const mobileThemeToggle = page.getByRole("switch", {
    name: "Activar modo claro",
  });
  await expect(mobileThemeToggle).toBeVisible();
  await mobileThemeToggle.click();
  await expect(page.locator(".home-topbar .theme-switch-thumb")).toBeEmpty();
  const mobileCharacterCounterPosition = await page
    .locator(".idea-input-meta")
    .evaluate((element) => getComputedStyle(element).position);
  const mobileNavigationTop = await page
    .locator(".home-topbar")
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).top));
  expect(mobileCharacterCounterPosition).toBe("absolute");
  expect(mobileNavigationTop).toBe(Math.min(42, Math.max(28, 390 * 0.08 - 2)));

  await page.locator("#idea-text").fill("Una idea para vaciar el campo.");
  const clearButton = page.getByRole("button", { name: /borrar idea/i });
  await expect(clearButton).toBeVisible();
  const clearButtonBox = await clearButton.boundingBox();
  expect(clearButtonBox?.width).toBe(40);
  expect(clearButtonBox?.height).toBe(40);
  const dictateButton = page.locator(".idea-dictation-button");
  if (await dictateButton.count()) {
    const dictateButtonBox = await dictateButton.boundingBox();
    expect(clearButtonBox?.width).toBe(dictateButtonBox?.width);
    expect(clearButtonBox?.height).toBe(dictateButtonBox?.height);
  }
});

test("matches section navigation to the theme and layers curtain over content", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/precios");
  await expect(page.getByRole("heading", { name: /once usos/i })).toBeVisible();
  await expect(page.locator(".site-header .theme-switch-thumb")).toBeEmpty();

  const readSectionLayers = () =>
    page.evaluate(() => {
      const appPage = document.querySelector(".app-page");
      const header = document.querySelector(".site-header");
      const contentFrame = document.querySelector(".app-frame");
      if (!appPage || !header || !contentFrame) return null;
      const themeColor = document.createElement("div");
      themeColor.style.backgroundColor = getComputedStyle(appPage)
        .getPropertyValue("--color-mint")
        .trim();
      document.body.append(themeColor);
      const normalizedThemeColor = getComputedStyle(themeColor).backgroundColor;
      themeColor.remove();
      return {
        isDarkTheme: appPage.classList.contains("theme-dark"),
        headerBackground: getComputedStyle(header).backgroundColor,
        headerBackgroundImage: getComputedStyle(header).backgroundImage,
        themeBackground: normalizedThemeColor,
        curtainZIndex: Number.parseInt(
          getComputedStyle(appPage, "::before").zIndex,
          10,
        ),
        curtainOpacity: getComputedStyle(appPage, "::before").opacity,
        audienceZIndex: Number.parseInt(
          getComputedStyle(appPage, "::after").zIndex,
          10,
        ),
        contentZIndex: Number.parseInt(
          getComputedStyle(contentFrame).zIndex,
          10,
        ),
        headerTop: Number.parseFloat(getComputedStyle(header).top),
        expectedNavigationTop:
          window.innerWidth < 980
            ? Math.min(42, Math.max(28, window.innerWidth * 0.08 - 2))
            : Math.min(96, Math.max(82, window.innerWidth * 0.06 + 10)) - 16,
      };
    });

  const lightLayers = await readSectionLayers();
  expect(lightLayers).not.toBeNull();
  expect(lightLayers!.isDarkTheme).toBe(false);
  expect(lightLayers!.headerBackground).toBe(lightLayers!.themeBackground);
  expect(lightLayers!.curtainZIndex).toBe(lightLayers!.audienceZIndex);
  expect(lightLayers!.curtainZIndex).toBeGreaterThan(
    lightLayers!.contentZIndex,
  );
  expect(lightLayers!.curtainOpacity).toBe("1");
  expect(lightLayers!.headerTop).toBe(lightLayers!.expectedNavigationTop);

  const themeSwitch = page.locator(".site-theme-toggle");
  await expect(themeSwitch).toHaveAttribute("aria-checked", "false");
  await themeSwitch.click();
  await expect(themeSwitch).toHaveAttribute("aria-checked", "true");

  await page.setViewportSize({ width: 979, height: 844 });
  await expect
    .poll(async () => {
      const layers = await readSectionLayers();
      return layers?.headerTop === layers?.expectedNavigationTop;
    })
    .toBe(true);

  await page.setViewportSize({ width: 980, height: 844 });
  await expect
    .poll(async () => {
      const layers = await readSectionLayers();
      return layers?.headerTop === layers?.expectedNavigationTop;
    })
    .toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect
    .poll(async () => {
      const layers = await readSectionLayers();
      return layers?.headerTop === layers?.expectedNavigationTop;
    })
    .toBe(true);
  const desktopLayers = await readSectionLayers();
  expect(desktopLayers).not.toBeNull();

  const darkLayers = await readSectionLayers();
  expect(darkLayers).not.toBeNull();
  expect(darkLayers!.isDarkTheme).toBe(true);
  expect(darkLayers!.headerBackground).toBe("rgba(0, 0, 0, 0)");
  expect(darkLayers!.headerBackgroundImage).toContain("linear-gradient");
  expect(darkLayers!.curtainZIndex).toBe(darkLayers!.audienceZIndex);
  expect(darkLayers!.curtainOpacity).toBe("1");
  await expect(page.locator(".site-header .theme-switch-thumb")).toBeEmpty();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".site-header .theme-switch-thumb")).toBeEmpty();
  await themeSwitch.click();
  await expect(themeSwitch).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".site-header .theme-switch-thumb")).toBeEmpty();
});

test("styles the email request form shown for an expired password link", async ({
  page,
}) => {
  await page.goto("/restablecer-contrasena");
  await expect(
    page.getByRole("heading", { name: /recupera el acceso/i }),
  ).toBeVisible();

  const formStyles = await page.evaluate(() => {
    const form = document.querySelector(".password-reset-request-form");
    const input = form?.querySelector("input");
    const button = form?.querySelector("button");
    if (!form || !input || !button) return null;
    return {
      formGap: getComputedStyle(form).rowGap,
      inputHeight: input.getBoundingClientRect().height,
      inputBorderRadius: getComputedStyle(input).borderRadius,
      inputWidth: input.getBoundingClientRect().width,
      buttonHeight: button.getBoundingClientRect().height,
      buttonWidth: button.getBoundingClientRect().width,
    };
  });

  expect(formStyles).not.toBeNull();
  expect(formStyles!.formGap).toBe("16px");
  expect(formStyles!.inputHeight).toBeGreaterThanOrEqual(50);
  expect(formStyles!.inputBorderRadius).toBe("14px");
  expect(formStyles!.buttonHeight).toBeGreaterThanOrEqual(50);
  expect(formStyles!.buttonWidth).toBe(formStyles!.inputWidth);
});

test("uses Grumphya's navigation logo as the site favicon", async ({
  page,
}) => {
  await page.goto("/precios");
  const favicon = page.locator('link[rel="icon"]');
  await expect(favicon).toHaveAttribute("type", "image/svg+xml");
  await expect(favicon).toHaveAttribute(
    "href",
    "/assets/grumphya/mascot-isotype.svg",
  );
  const navigationLogo = await page
    .locator(".brand-mark")
    .evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(navigationLogo).toContain("/assets/grumphya/mascot-isotype.svg");
  const response = await page.request.get(
    "/assets/grumphya/mascot-isotype.svg",
  );
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
  expect(
    await assetHasTransparentPixels(
      page,
      "/assets/grumphya/mascot-isotype.svg",
    ),
  ).toBe(true);
  expect((await response.text()).trimStart()).toMatch(/^<svg\b/);
});

test("places the roast ranking beside the chat on desktop and below it on mobile", async ({
  page,
}) => {
  const chat = page.locator(".roast-demo");
  const ranking = page.locator(".roast-ranking-card");

  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto("/descargate");
  await expect(ranking).toBeVisible();
  await expect(chat).toBeVisible();

  const desktopChatBox = await chat.boundingBox();
  const desktopRankingBox = await ranking.boundingBox();
  expect(desktopChatBox).not.toBeNull();
  expect(desktopRankingBox).not.toBeNull();
  expect(desktopRankingBox!.x).toBeGreaterThan(desktopChatBox!.x);
  expect(
    Math.abs(desktopRankingBox!.y - desktopChatBox!.y),
  ).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileChatBox = await chat.boundingBox();
  const mobileRankingBox = await ranking.boundingBox();
  expect(mobileChatBox).not.toBeNull();
  expect(mobileRankingBox).not.toBeNull();
  expect(mobileRankingBox!.y).toBeGreaterThanOrEqual(
    mobileChatBox!.y + mobileChatBox!.height,
  );
  expect(Math.abs(mobileRankingBox!.x - mobileChatBox!.x)).toBeLessThanOrEqual(
    1,
  );
  const mobileCalloutColumns = await page
    .locator(".roast-aside")
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(mobileCalloutColumns.trim().split(/\s+/)).toHaveLength(1);
});

test("stacks the notable humans callout content on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.route("**/api/best-users", (route) => route.fulfill({ json: [] }));
  await page.goto("/humanos-notables");

  const callout = page.locator(".human-callout");
  await expect(callout).toBeVisible();
  const calloutLayout = await callout.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      columns: style.gridTemplateColumns.trim().split(/\s+/),
      justifyItems: style.justifyItems,
    };
  });

  expect(calloutLayout.columns).toHaveLength(1);
  expect(calloutLayout.justifyItems).toBe("start");
});

test("reserves the notable humans ranking height while it loads on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.emulateMedia({ reducedMotion: "reduce" });

  const users = Array.from({ length: 10 }, (_, index) => ({
    username: `persona${index + 1}`,
    approvedIdeasCount: 20 - index,
  }));
  let releaseRanking: () => void = () => undefined;
  const rankingResponse = new Promise<void>((resolve) => {
    releaseRanking = resolve;
  });
  await page.route("**/api/best-users", async (route) => {
    await rankingResponse;
    await route.fulfill({ json: users });
  });

  await page.goto("/humanos-notables");
  await expect(page.locator(".humans-ranking-skeleton-row")).toHaveCount(10);

  const callout = page.locator(".human-callout");
  const calloutTopWhileLoading = (await callout.boundingBox())!.y;
  releaseRanking();
  await expect(page.locator(".humans-ranking li")).toHaveCount(10);

  const calloutTopAfterLoad = (await callout.boundingBox())!.y;
  expect(calloutTopAfterLoad).toBe(calloutTopWhileLoading);
});

test("keeps notable-human ranking positions at WCAG AA contrast in both themes", async ({
  page,
}) => {
  await page.route("**/api/best-users", (route) =>
    route.fulfill({
      json: [
        { username: "primera", approvedIdeasCount: 12 },
        { username: "segunda", approvedIdeasCount: 8 },
      ],
    }),
  );
  await page.goto("/humanos-notables");

  const rank = page.locator(".humans-ranking li.is-first .human-rank");
  await expect(rank).toBeVisible();

  const contrastRatio = () =>
    rank.evaluate((element) => {
      const getLuminance = (color: string) => {
        const channels = color
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number);
        const normalizedChannels = color.startsWith("color(srgb")
          ? channels
          : channels.map((channel) => channel / 255);
        const linearize = (channel: number) => {
          return channel <= 0.04045
            ? channel / 12.92
            : ((channel + 0.055) / 1.055) ** 2.4;
        };
        return (
          0.2126 * linearize(normalizedChannels[0]) +
          0.7152 * linearize(normalizedChannels[1]) +
          0.0722 * linearize(normalizedChannels[2])
        );
      };
      const row = element.closest("li");
      const background = getComputedStyle(row!).backgroundColor;
      const foregroundLuminance = getLuminance(getComputedStyle(element).color);
      const backgroundLuminance = getLuminance(background);
      return (
        (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
        (Math.min(foregroundLuminance, backgroundLuminance) + 0.05)
      );
    });

  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
  await page.getByRole("switch", { name: /activar modo oscuro/i }).click();
  await expect(page.locator(".app-page")).toHaveClass(/theme-dark/);
  expect(await contrastRatio()).toBeGreaterThanOrEqual(4.5);
});

test("uses the section hero assets with transparent pixels", async ({
  page,
}) => {
  for (const hero of HERO_ASSETS) {
    if ("role" in hero && hero.role === "admin") {
      await page.setViewportSize(DESKTOP_VIEWPORT);
      await page.addInitScript(() => {
        localStorage.setItem("grumphya-theme", "dark");
      });
      await page.route("**/api/auth/refresh", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ accessToken: "e2e-admin-token" }),
        }),
      );
      await page.route("**/api/account/profile", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ user: { role: "admin" }, plans: [] }),
        }),
      );
      await page.route("**/api/admin/dashboard", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            revenue: { weeklyEur: 0, totalEur: 0 },
            maximumMonthlyCost: {
              iluminado: {
                averagePerAttemptUsd: 0.02,
                monthlyMaximumUsd: 6.6,
                pricedAttempts: 2,
              },
              falton: {
                averagePerAttemptUsd: 0.01,
                monthlyMaximumUsd: 3.3,
                pricedAttempts: 1,
              },
              dailyAttempts: 11,
              assumedDaysPerMonth: 30,
            },
            weeklyActivePlans: [
              { weekStart: "2026-10-19", iluminado: 2, falton: 1 },
              { weekStart: "2026-10-26", iluminado: 3, falton: 2 },
            ],
            annualFinance: {
              year: 2026,
              hostingMonthlyEur: 12,
              hostingStartsMonth: "2026-10",
              usdToEurRate: 1 / 1.115,
              exchangeRateSource: "BCE",
              exchangeRateAsOf: "2026-10-27",
              months: [
                {
                  month: "2026-10",
                  revenueEur: 10,
                  aiCostUsd: 1.115,
                  aiCostEur: 1,
                  hostingEur: 12,
                  expensesEur: 13,
                  netEur: -3,
                },
              ],
            },
            recentAiActivity: [],
            loginSecurity: {
              windowMinutes: 15,
              loginRequests: 0,
              challengesIssued: 0,
              challengesAccepted: 0,
              challengesRejected: 0,
              failedLogins: 0,
              blockedRequests: 0,
              activeBlockedAddresses: 0,
              attackModeActive: false,
            },
            estimatedAiCost: {
              weeklyUsd: 0,
              totalUsd: 0,
              weeklyAveragePerAccountUsd: 0,
              totalAveragePerAccountUsd: 0,
              activeRegisteredAccountCount: 0,
              activeAdminAccountCount: 0,
              weeklyByActor: {
                registeredUsersUsd: 0,
                adminsUsd: 0,
                anonymousUsd: 0,
              },
              totalByActor: {
                registeredUsersUsd: 0,
                adminsUsd: 0,
                anonymousUsd: 0,
              },
              weeklyTrend: [
                {
                  weekStart: "2026-10-26",
                  registeredUsersUsd: 0.1,
                  adminsUsd: 0.05,
                  anonymousUsd: 0.05,
                  totalUsd: 0.2,
                },
              ],
              unpricedUsageEvents: 0,
            },
            errors: [
              {
                code: "INVALID_EVALUATION_RESPONSE",
                latestEventId: "42",
                weeklyCount: 1,
                totalCount: 1,
                lastOccurredAt: "2026-10-21T18:30:00.000Z",
                latestDiagnosticCode: "decision_semantics",
              },
            ],
          }),
        }),
      );
      await page.route("**/api/admin/contact-messages", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ messages: [] }),
        }),
      );
      await page.route("**/api/admin/anonymous-analytics", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            viewsByPage: [],
            deviceShares: [],
            monthlyPlanSelections: [],
            monthlyPlanActivations: [],
          }),
        }),
      );
    }
    await page.goto(hero.path);
    const mascot = page.locator(`.section-hero-mascot.${hero.mascotClass}`);
    await expect(mascot).toBeVisible();
    const backgroundImage = await mascot.evaluate(
      (element) => getComputedStyle(element).backgroundImage,
    );
    expect(backgroundImage).toContain(hero.asset);
    const assetResponse = await page.request.get(hero.asset);
    expect(assetResponse.ok()).toBe(true);
    expect(assetResponse.headers()["content-type"]).toContain("image/svg+xml");

    const assetIsTransparent = await assetHasTransparentPixels(
      page,
      hero.asset,
    );

    expect(
      assetIsTransparent,
      `${hero.asset} should have transparent pixels`,
    ).toBe(true);

    if ("role" in hero && hero.role === "admin") {
      await page.getByRole("tab", { name: "Ingresos y costes" }).click();
      const activePlansChart = page.locator(".admin-active-plans-chart");
      const actorCostChart = page
        .locator(".admin-chart-pair .admin-ai-cost-chart")
        .last();
      await expect(activePlansChart).toBeVisible();
      await expect(actorCostChart).toBeVisible();
      await expect(page.getByText("Coste máximo iluminado")).toBeVisible();
      const desktopColumns = await page
        .locator(".admin-chart-pair")
        .evaluate((element) =>
          getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/),
        );
      expect(desktopColumns).toHaveLength(2);
      const desktopLeft = await activePlansChart.boundingBox();
      const desktopRight = await actorCostChart.boundingBox();
      expect(desktopLeft).not.toBeNull();
      expect(desktopRight).not.toBeNull();
      expect(desktopRight!.x).toBeGreaterThan(desktopLeft!.x);
      expect(Math.abs(desktopLeft!.y - desktopRight!.y)).toBeLessThanOrEqual(1);
      const dashboardTextColor = await page
        .locator(".admin-dashboard")
        .evaluate((element) => getComputedStyle(element).color);
      expect(dashboardTextColor).toBe("rgb(23, 33, 35)");
      const aiCostNoteColor = await page
        .locator(".admin-ai-cost-note")
        .evaluate((element) => getComputedStyle(element).color);
      expect(aiCostNoteColor).toBe("rgb(255, 255, 255)");

      await page.setViewportSize({ width: 390, height: 844 });
      const mobileColumns = await page
        .locator(".admin-chart-pair")
        .evaluate((element) =>
          getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/),
        );
      expect(mobileColumns).toHaveLength(1);
      const mobileLeft = await activePlansChart.boundingBox();
      const mobileRight = await actorCostChart.boundingBox();
      expect(mobileLeft).not.toBeNull();
      expect(mobileRight).not.toBeNull();
      expect(mobileRight!.y).toBeGreaterThanOrEqual(
        mobileLeft!.y + mobileLeft!.height,
      );
      await page.getByRole("tab", { name: "Seguridad y errores" }).click();
      await expect(
        page.getByRole("columnheader", { name: "Error y diagnóstico" }),
      ).toBeVisible();
      const dashboardOverflow = await page.evaluate(() => {
        const table = document.querySelector(".admin-table-scroll");
        if (!table) return null;
        return {
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          tableClientWidth: table.clientWidth,
          tableScrollWidth: table.scrollWidth,
          tableOverflow: getComputedStyle(table).overflowX,
        };
      });
      expect(dashboardOverflow).not.toBeNull();
      expect(dashboardOverflow!.documentWidth).toBeLessThanOrEqual(
        dashboardOverflow!.viewportWidth,
      );
      expect(dashboardOverflow!.tableScrollWidth).toBeGreaterThan(
        dashboardOverflow!.tableClientWidth,
      );
      expect(dashboardOverflow!.tableOverflow).toBe("auto");
    }
  }
});

test("reserves anonymous contact layout height while checking the session on mobile", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(MOBILE_VIEWPORT);

  let releaseSession: () => void = () => undefined;
  const sessionResponse = new Promise<void>((resolve) => {
    releaseSession = resolve;
  });
  await page.route("**/api/auth/refresh", async (route) => {
    await sessionResponse;
    await route.fulfill({ status: 204 });
  });

  await page.goto("/contacto");
  await expect(page.locator(".skeleton-contact-title")).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.load('600 1.45rem "Fredoka"');
  });

  const sectionMainHeightWhileChecking = (await page
    .locator(".section-main")
    .boundingBox())!.height;
  const mascot = page.locator(".section-mobile-mascot");
  const mascotTopWhileChecking = (await mascot.boundingBox())!.y;
  releaseSession();
  await expect(page.locator(".contact-layout")).toBeVisible();

  const sectionMainHeightAfterSession = (await page
    .locator(".section-main")
    .boundingBox())!.height;
  expect(
    Math.abs(sectionMainHeightWhileChecking - sectionMainHeightAfterSession),
  ).toBeLessThanOrEqual(6);
  const mascotTopAfterSessionCheck = (await mascot.boundingBox())!.y;
  expect(
    Math.abs(mascotTopAfterSessionCheck - mascotTopWhileChecking),
  ).toBeLessThanOrEqual(6);
});

test("stacks mobile mascots after page content and prevents iPhone input zoom", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/contacto");
  await page.waitForLoadState("load");

  const sectionMascot = page.locator(".section-mobile-mascot");
  const sectionContent = page.locator(".section-main > .contact-layout");
  await expect(sectionMascot).toBeVisible();
  await expect(page.locator(".section-hero-mascot")).toBeHidden();
  const sectionMascotBox = await sectionMascot.boundingBox();
  const sectionContentBox = await sectionContent.boundingBox();
  expect(sectionMascotBox).not.toBeNull();
  expect(sectionContentBox).not.toBeNull();
  expect(sectionMascotBox!.y).toBeGreaterThanOrEqual(
    sectionContentBox!.y + sectionContentBox!.height,
  );

  const mobileInputSize = await page
    .locator(".contact-card input")
    .first()
    .evaluate((input) => getComputedStyle(input).fontSize);
  expect(mobileInputSize).toBe("16px");
  const curtainAndHeader = await page.evaluate(() => ({
    curtainHeight: Number.parseFloat(
      getComputedStyle(
        document.querySelector(".app-page") as Element,
        "::before",
      ).height,
    ),
    headerTop: document.querySelector(".site-header")!.getBoundingClientRect()
      .top,
    headerZIndex: Number.parseInt(
      getComputedStyle(document.querySelector(".site-header")!).zIndex,
      10,
    ),
    curtainZIndex: Number.parseInt(
      getComputedStyle(document.querySelector(".app-page")!, "::before").zIndex,
      10,
    ),
  }));
  expect(curtainAndHeader.headerTop).toBeLessThan(
    curtainAndHeader.curtainHeight,
  );
  expect(curtainAndHeader.curtainZIndex).toBeGreaterThan(
    curtainAndHeader.headerZIndex,
  );

  await page.goto("/");
  await page.waitForLoadState("load");
  const mobileHeroHeading = page.locator(".home-heading-copy h1");
  const mobileHeroDescription = page.locator(".home-rude-line");
  await expect(mobileHeroHeading).toBeVisible();
  const ideaInputLabel = page.locator(".idea-input-label");
  await expect(ideaInputLabel).toBeVisible();
  const ideaInputLabelBox = await ideaInputLabel.boundingBox();
  expect(ideaInputLabelBox).not.toBeNull();
  expect(ideaInputLabelBox!.width).toBeGreaterThan(1);
  expect(
    await mobileHeroHeading.evaluate(
      (element) => getComputedStyle(element).textAlign,
    ),
  ).toBe("left");
  expect(
    await mobileHeroDescription.evaluate(
      (element) => getComputedStyle(element).textAlign,
    ),
  ).toBe("left");
  expect(
    await page
      .locator(".home-heading-copy")
      .evaluate((element) => getComputedStyle(element).paddingTop),
  ).toBe("10px");

  await page.getByRole("button", { name: "Abrir menú de secciones" }).click();
  const mobileMenu = page.getByRole("dialog", { name: "Menú de navegación" });
  await expect(
    mobileMenu.getByRole("link", { name: "Contacto" }),
  ).toBeVisible();
  await mobileMenu.getByRole("link", { name: "Contacto" }).click();
  await expect(page).toHaveURL(/\/contacto$/);
  await page.waitForLoadState("load");

  await page.getByRole("button", { name: "Abrir menú de secciones" }).click();
  const sectionMenu = page.getByRole("dialog", { name: "Menú de navegación" });
  const plansLink = sectionMenu.getByRole("link", { name: "Planes" });
  await expect(plansLink).toBeVisible();
  await plansLink.click();
  await expect(page).toHaveURL(/\/precios$/);
  await page.waitForLoadState("load");

  await page.goto("/");
  await page.waitForLoadState("load");
  const homeMascot = page.locator(".home-hero-stage-mobile");
  const marketing = page.locator(".home-marketing");
  const footer = page.locator(".home-footer");
  await expect(homeMascot).toBeVisible();
  await expect(
    page.locator(".home-hero-layout > .home-hero-stage"),
  ).toBeHidden();
  const homeMascotBox = await homeMascot.boundingBox();
  const marketingBox = await marketing.boundingBox();
  const footerBox = await footer.boundingBox();
  expect(homeMascotBox).not.toBeNull();
  expect(marketingBox).not.toBeNull();
  expect(footerBox).not.toBeNull();
  expect(homeMascotBox!.y).toBeGreaterThanOrEqual(
    marketingBox!.y + marketingBox!.height,
  );
  expect(homeMascotBox!.y + homeMascotBox!.height).toBeLessThanOrEqual(
    footerBox!.y,
  );

  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto("/");
  await page.waitForLoadState("load");
  const continueButton = page.getByRole("button", { name: /^adelante$/i });
  await expect(continueButton).toBeVisible();
  const buttonBox = await continueButton.boundingBox();
  const actionsBox = await page.locator(".idea-step-actions").boundingBox();
  expect(buttonBox).not.toBeNull();
  expect(actionsBox).not.toBeNull();
  expect(
    Math.abs(
      buttonBox!.x +
        buttonBox!.width / 2 -
        (actionsBox!.x + actionsBox!.width / 2),
    ),
  ).toBeLessThanOrEqual(1);
});

test("serves the profile hero as a transparent SVG", async ({ page }) => {
  await page.goto("/login");
  const profileAsset = "/assets/grumphya/profile-account-shield.svg";
  const response = await page.request.get(profileAsset);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/svg+xml");
  expect(await assetHasTransparentPixels(page, profileAsset)).toBe(true);
});

test("removes the hero scribble and mirrors the plans mascot", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.goto("/precios");

  await expect(
    page.getByRole("heading", { name: "Once usos. Sí, once." }),
  ).toBeVisible();
  await expect(page.getByText(/¿en serio\?/i)).toHaveCount(0);
  const planMascot = page.locator(".section-hero-mascot.mascot-plans");
  await expect(planMascot).toBeVisible();
  await expect
    .poll(() =>
      planMascot.evaluate((element) => getComputedStyle(element).transform),
    )
    .toBe("matrix(-1, 0, 0, 1, 0, 0)");
});

test("keeps the contact illustration card white and uses the updated art", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.addInitScript(() => {
    localStorage.setItem("grumphya-theme", "dark");
  });
  await page.goto("/contacto");

  const contactCard = page.locator(".contact-side");
  await expect(contactCard).toBeVisible();
  await expect(page.locator(".contact-side .contact-creature")).toBeVisible();
  const contactStyle = await contactCard.evaluate((element) => {
    const style = getComputedStyle(element);
    const illustration = element.querySelector(".contact-creature");
    return {
      backgroundColor: style.backgroundColor,
      transitionProperty: style.transitionProperty,
      illustration: illustration
        ? getComputedStyle(illustration).backgroundImage
        : "",
    };
  });
  expect(contactStyle.backgroundColor).toBe("rgb(255, 255, 255)");
  expect(contactStyle.transitionProperty).toContain("translate");
  expect(contactStyle.illustration).toContain(
    "/assets/grumphya/contact-message-tube.svg",
  );
  const contactIllustrationIsTransparent = await assetHasTransparentPixels(
    page,
    "/assets/grumphya/contact-message-tube.svg",
  );
  expect(contactIllustrationIsTransparent).toBe(true);

  await page.evaluate(() => localStorage.setItem("grumphya-theme", "light"));
  await page.reload();
  await expect(page.locator(".contact-side .contact-creature")).toBeVisible();
  const lightCardBackground = await contactCard.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  expect(lightCardBackground).toBe("rgb(255, 255, 255)");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await contactCard.hover();
  const reducedContactMotion = await contactCard.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      transitionProperty: style.transitionProperty,
      hoverTranslate: style.translate,
    };
  });
  expect(reducedContactMotion).toEqual({
    transitionProperty: "none",
    hoverTranslate: "none",
  });
});

test("shows the anonymous contact modal with its mascot above the copy on mobile", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE_VIEWPORT);
  await page.goto("/contacto");
  await page.getByRole("textbox", { name: "Nombre" }).click();

  const dialog = page.getByRole("dialog", {
    name: /a nadie le importa lo que tengas que decir/i,
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    "El formulario se ha esfumado. Si ya tienes cuenta, inicia sesión y podrás escribirnos desde el formulario de contacto.",
  );
  await expect(dialog).not.toContainText(/cuando esté listo/i);

  const mascot = dialog.getByRole("img", {
    name: "Grumphya señala un formulario que se desvanece",
  });
  const title = dialog.getByRole("heading", {
    name: /a nadie le importa lo que tengas que decir/i,
  });
  const copy = dialog.locator("p");
  const [mascotBox, titleBox, copyBox] = await Promise.all([
    mascot.boundingBox(),
    title.boundingBox(),
    copy.boundingBox(),
  ]);
  expect(mascotBox).not.toBeNull();
  expect(titleBox).not.toBeNull();
  expect(copyBox).not.toBeNull();
  expect(mascotBox!.y + mascotBox!.height).toBeLessThanOrEqual(titleBox!.y);
  expect(titleBox!.y + titleBox!.height).toBeLessThanOrEqual(copyBox!.y);

  expect(
    await assetHasTransparentPixels(
      page,
      "/assets/grumphya/contact-form-vanishing.svg",
    ),
  ).toBe(true);
});

test("runs Home and section animations only when motion is allowed", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_VIEWPORT);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /antes de construirla/i }),
  ).toBeVisible();

  const homeAnimations = await page.evaluate(() => ({
    supportsScrollReveal: CSS.supports("animation-timeline", "view()"),
    marketingReveal: getComputedStyle(
      document.querySelector(".home-marketing") as Element,
    ).animationName,
    resultReveal: getComputedStyle(
      document.querySelector(".home-result") as Element,
    ).animationName,
    copy: getComputedStyle(
      document.querySelector(".home-heading-copy") as Element,
    ).animationName,
    mascot: getComputedStyle(
      document.querySelector(".home-hero-stage .home-creature") as Element,
    ).animationName,
    buttonTransition: getComputedStyle(
      document.querySelector(".home-page button") as Element,
    ).transitionProperty,
  }));
  expect(homeAnimations).toEqual({
    supportsScrollReveal: homeAnimations.supportsScrollReveal,
    marketingReveal: "none",
    resultReveal: homeAnimations.supportsScrollReveal ? "scroll-rise" : "none",
    copy: "home-copy-enter",
    mascot: "mascot-float",
    buttonTransition: "transform, box-shadow",
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedHomeAnimations = await page.evaluate(() => ({
    marketingReveal: getComputedStyle(
      document.querySelector(".home-marketing") as Element,
    ).animationName,
    resultReveal: getComputedStyle(
      document.querySelector(".home-result") as Element,
    ).animationName,
    homeCopy: getComputedStyle(
      document.querySelector(".home-heading-copy") as Element,
    ).animationName,
    mascot: getComputedStyle(
      document.querySelector(".home-hero-stage .home-creature") as Element,
    ).animationName,
    buttonTransition: getComputedStyle(
      document.querySelector(".home-page button") as Element,
    ).transitionProperty,
  }));
  expect(reducedHomeAnimations).toEqual({
    marketingReveal: "none",
    resultReveal: "none",
    homeCopy: "none",
    mascot: "none",
    buttonTransition: "none",
  });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/precios");
  await expect(
    page.getByRole("heading", { name: "Once usos. Sí, once." }),
  ).toBeVisible();
  const sectionAnimations = await page.evaluate(() => ({
    copy: getComputedStyle(
      document.querySelector(".section-hero-copy") as Element,
    ).animationName,
    mascot: getComputedStyle(
      document.querySelector(".section-hero-mascot") as Element,
    ).animationName,
  }));
  expect(sectionAnimations).toEqual({
    copy: "section-copy-enter",
    mascot: "section-mascot-float",
  });

  await page.goto("/contacto");
  await expect(page.locator(".contact-layout")).toBeVisible();
  const sectionScrollReveal = await page.evaluate(() => {
    const layout = document.querySelector(".section-main > .contact-layout");
    return {
      supported: CSS.supports("animation-timeline", "view()"),
      animationName: layout
        ? getComputedStyle(layout).animationName
        : "missing",
    };
  });
  expect(sectionScrollReveal.animationName).toBe(
    sectionScrollReveal.supported ? "section-scroll-rise" : "none",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedSectionStyles = await page.evaluate(() => ({
    sectionCopy: getComputedStyle(
      document.querySelector(".section-hero-copy") as Element,
    ).animationName,
    mascot: getComputedStyle(
      document.querySelector(".section-hero-mascot") as Element,
    ).animationName,
    scrollReveal: getComputedStyle(
      document.querySelector(".section-main > .contact-layout") as Element,
    ).animationName,
    sectionLinkTransition: getComputedStyle(
      document.querySelector(".contact-card form button") as Element,
    ).transitionProperty,
  }));
  expect(reducedSectionStyles).toEqual({
    sectionCopy: "none",
    mascot: "none",
    scrollReveal: "none",
    sectionLinkTransition: "none",
  });
});
