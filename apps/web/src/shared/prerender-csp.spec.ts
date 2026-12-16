import { describe, expect, it } from "vitest";
import {
  CSP_NONCE_PLACEHOLDER,
  addCspNonceToScripts,
  countScriptsWithoutNonce,
  neutralizeTemplateDelimiters,
} from "./prerender-csp.mjs";

const NONCED_OPEN_TAG = `<script nonce="${CSP_NONCE_PLACEHOLDER}"`;
const REVEAL_SCRIPT = '<script>$RC("B:0","S:0")</script>';
const MODULE_SCRIPT =
  '<script type="module" crossorigin src="/assets/app.js"></script>';

describe("addCspNonceToScripts", () => {
  it("adds the nonce placeholder to React's inline Suspense reveal scripts", () => {
    const html = addCspNonceToScripts(
      `<div hidden id="S:0"></div>${REVEAL_SCRIPT}`,
    );

    expect(html).toContain(`${NONCED_OPEN_TAG}>$RC("B:0","S:0")</script>`);
    expect(countScriptsWithoutNonce(html)).toBe(0);
  });

  it("adds the nonce to module and inline scripts alike and keeps existing nonces", () => {
    const html = addCspNonceToScripts(
      `<script>theme()</script>${MODULE_SCRIPT}<script nonce="kept">keep()</script>`,
    );

    expect(html.match(/nonce="/g)).toHaveLength(3);
    expect(html).toContain(`${NONCED_OPEN_TAG}>theme()</script>`);
    expect(html).toContain(
      `<script nonce="${CSP_NONCE_PLACEHOLDER}" type="module"`,
    );
    expect(html).toContain('<script nonce="kept">keep()</script>');
  });

  it("keeps the placeholder literal instead of expanding replacement patterns", () => {
    const html = addCspNonceToScripts("<script>$&$1</script>");

    expect(html).toContain("$&$1</script>");
    expect(html).toContain(CSP_NONCE_PLACEHOLDER);
  });

  it("reports the scripts that would still be blocked by the production policy", () => {
    expect(
      countScriptsWithoutNonce(`<script>a()</script>${REVEAL_SCRIPT}`),
    ).toBe(2);
    expect(countScriptsWithoutNonce(`${NONCED_OPEN_TAG}>a()</script>`)).toBe(0);
  });

  it("counts a data-nonce attribute as a missing nonce", () => {
    const html = addCspNonceToScripts('<script data-nonce="x">a()</script>');

    expect(html).toContain(`${NONCED_OPEN_TAG} data-nonce="x">a()</script>`);
    expect(
      countScriptsWithoutNonce('<script data-nonce="x">a()</script>'),
    ).toBe(1);
  });

  it("handles uppercase tags and JSON data scripts in the same document", () => {
    const html = addCspNonceToScripts(
      '<SCRIPT>a()</SCRIPT><script type="application/json" id="data">{"a":1}</script><script nonce="kept">b()</script>',
    );

    expect(html).toContain(`${NONCED_OPEN_TAG}>a()</SCRIPT>`);
    expect(html).toContain(
      `${NONCED_OPEN_TAG} type="application/json" id="data">{"a":1}</script>`,
    );
    expect(countScriptsWithoutNonce(html)).toBe(0);
  });
});

describe("neutralizeTemplateDelimiters", () => {
  it("escapes Caddy template openers written by the rendered markup", () => {
    const html = neutralizeTemplateDelimiters('<p>{{env "SECRET"}}</p>');

    expect(html).toBe('<p>&#123;&#123;env "SECRET"}}</p>');
    expect(html).not.toContain("{{");
  });

  it("keeps the nonce placeholder live when it is added after neutralisation", () => {
    const html = addCspNonceToScripts(
      neutralizeTemplateDelimiters(
        '<p>{{placeholder `x`}}</p><script>$RC("B:0")</script>',
      ),
    );

    expect(html).toContain(`${NONCED_OPEN_TAG}>$RC("B:0")</script>`);
    expect(html.match(/\{\{/g)).toHaveLength(1);
    expect(html).toContain("&#123;&#123;placeholder `x`}}");
  });
});
