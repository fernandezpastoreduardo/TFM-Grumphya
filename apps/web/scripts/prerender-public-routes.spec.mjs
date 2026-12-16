import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "prerender-public-routes.mjs",
);
const REACT_PATH = createRequire(import.meta.url).resolve("react");
const ROOT_MARKUP = '<div id="root"></div>';
const BASE_STYLESHEET = "assets/base.css";
const ROUTE_COPY = "Copia requerida";
const CSP_PLACEHOLDER_OPENER = "{{placeholder";
const TEMPLATE_INJECTION = '{{env "SECRET"}}';

// Minimal fixture for the prerender step: a one-route config, a stub App
// rendered by React, and a Vite-like manifest. The script is run in a temp cwd.
function fixtureRoutes() {
  return [
    {
      path: "/",
      seo: { title: "Titulo", description: "Descripcion" },
      manifestEntry: "src/views/home.tsx",
      requiredCopy: [ROUTE_COPY],
      preloadImages: [],
    },
  ];
}

function fixtureAppSource(content) {
  return `const React = require(${JSON.stringify(REACT_PATH)});
exports.App = function App() {
  return React.createElement("main", null, ${JSON.stringify(content)});
};
`;
}

function fixtureIndexHtml({ withRoot = true, withStylesheet = true } = {}) {
  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <title>Base</title>
    <meta name="description" content="Base" />
    <script>window.bootstrap = true;</script>
    ${withStylesheet ? `<link rel="stylesheet" href="/${BASE_STYLESHEET}" />` : ""}
  </head>
  <body>${withRoot ? ROOT_MARKUP : ""}</body>
</html>`;
}

function fixtureManifest({ withBaseCss = true } = {}) {
  return {
    "index.html": withBaseCss ? { css: [BASE_STYLESHEET] } : {},
    "src/views/home.tsx": { css: [] },
  };
}

let fixtureRoot;

async function writeFixture({
  routes = fixtureRoutes(),
  appContent = ROUTE_COPY,
  indexHtml = fixtureIndexHtml(),
  manifest = fixtureManifest(),
} = {}) {
  await mkdir(join(fixtureRoot, "src", "shared"), { recursive: true });
  await mkdir(join(fixtureRoot, ".prerender-ssr"), { recursive: true });
  await mkdir(join(fixtureRoot, "dist", ".vite"), { recursive: true });
  await writeFile(
    join(fixtureRoot, "src", "shared", "prerendered-public-routes.json"),
    JSON.stringify(routes),
  );
  await writeFile(
    join(fixtureRoot, ".prerender-ssr", "App.js"),
    fixtureAppSource(appContent),
  );
  await writeFile(join(fixtureRoot, "dist", "index.html"), indexHtml);
  await writeFile(
    join(fixtureRoot, "dist", ".vite", "manifest.json"),
    JSON.stringify(manifest),
  );
}

function runPrerender() {
  return spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: fixtureRoot,
    encoding: "utf8",
  });
}

describe("prerender-public-routes guard", () => {
  beforeEach(async () => {
    fixtureRoot = await mkdtemp(join(tmpdir(), "grumphya-prerender-"));
  });

  afterEach(async () => {
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  it("writes the route with a nonce placeholder and neutralised template openers", async () => {
    await writeFixture({ appContent: `${ROUTE_COPY} ${TEMPLATE_INJECTION}` });

    const result = runPrerender();

    expect(result.status, result.stderr).toBe(0);
    const html = await readFile(
      join(fixtureRoot, "dist", "index.html"),
      "utf8",
    );
    expect(html).toContain(ROUTE_COPY);
    expect(html).not.toContain(TEMPLATE_INJECTION);
    expect(html).toContain("&#123;&#123;env");
    expect(html).toContain(
      `<link rel="stylesheet" href="/${BASE_STYLESHEET}" />`,
    );
    expect(html).toContain(`<script nonce="${CSP_PLACEHOLDER_OPENER}`);
    expect(html).not.toMatch(/<script>window\.bootstrap/);
  });

  it("fails when the App root is missing from the document", async () => {
    await writeFixture({ indexHtml: fixtureIndexHtml({ withRoot: false }) });

    const result = runPrerender();

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/App root is missing/);
  });

  it("fails when the base stylesheet is not linked in the head", async () => {
    await writeFixture({
      indexHtml: fixtureIndexHtml({ withStylesheet: false }),
    });

    const result = runPrerender();

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/is not linked in the document head/);
  });

  it("fails when the build manifest has no base stylesheet", async () => {
    await writeFixture({ manifest: fixtureManifest({ withBaseCss: false }) });

    const result = runPrerender();

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/Base stylesheet is missing from the build/);
  });

  it("fails when a prerendered page lacks a required copy", async () => {
    await writeFixture({ appContent: "Otro contenido" });

    const result = runPrerender();

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/Prerendered \/ page is missing/);
  });
});
