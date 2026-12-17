import { describe, expect, it } from "vitest";
import routes from "./prerendered-public-routes.json";
import {
  PRERENDERED_PUBLIC_PATHS,
  isPrerenderedPublicPath,
} from "./prerendered-public-paths";

const NON_PRERENDERED_PATHS = [
  "/perfil",
  "/panel-control",
  "/login",
  "/ruta-inexistente",
  "/precios/",
] as const;

describe("isPrerenderedPublicPath", () => {
  it("recognizes every route declared for public prerendering", () => {
    for (const { path } of routes) {
      expect(isPrerenderedPublicPath(path)).toBe(true);
    }
  });

  it("keeps the entry path list in sync with the prerender metadata", () => {
    expect([...PRERENDERED_PUBLIC_PATHS]).toEqual(
      routes.map(({ path }) => path),
    );
  });

  it.each(NON_PRERENDERED_PATHS)(
    "does not mark %s for public prerendering",
    (path) => {
      expect(isPrerenderedPublicPath(path)).toBe(false);
    },
  );
});

const PRICING_PAGE_PATHS = ["/precios", "/crear-cuenta/planes"] as const;

describe("pricing prerender metadata", () => {
  it.each(PRICING_PAGE_PATHS)(
    "loads the page hero styles and the shared section manifest for %s",
    (path) => {
      const route = routes.find((entry) => entry.path === path);

      expect(route).toBeDefined();
      expect(route).toMatchObject({
        sharedManifestEntries: ["src/views/section-page.tsx"],
        developmentStyles: [
          "/src/features/pricing/pricing-page-hero.scss",
          "/src/features/pricing/pricing.scss",
        ],
      });
    },
  );
});
