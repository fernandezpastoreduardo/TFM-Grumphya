import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COOKIE_NOTICE_ACKNOWLEDGED_CLASS,
  NOTICE_ACKNOWLEDGED_KEY,
} from "./cookie-notice.constants";

const INDEX_HTML_PATH = resolve(process.cwd(), "index.html");
const HEAD_CLOSING_TAG = "</head>";
const CSP_NONCE_SCRIPT_OPEN =
  '<script nonce="{{placeholder `http.request.header.X-Grumphya-CSP-Nonce`}}">';
const INLINE_SCRIPT_PATTERN = /<script nonce="[^"]*">([\s\S]*?)<\/script>/g;
const ACKNOWLEDGED_CLASS_RULE = new RegExp(
  `<style>\\s*/\\*[^*]*\\*/\\s*\\.${COOKIE_NOTICE_ACKNOWLEDGED_CLASS}\\s+\\.cookie-notice\\s*\\{\\s*display:\\s*none;\\s*\\}\\s*</style>`,
);

function readIndexHtml(): string {
  return readFileSync(INDEX_HTML_PATH, "utf8");
}

function readHeadFlagScript(): string {
  const head = readIndexHtml().split(HEAD_CLOSING_TAG)[0];
  const scripts = [...head.matchAll(INLINE_SCRIPT_PATTERN)];
  const flagScript = scripts.at(-1)?.[1];
  if (flagScript === undefined) throw new Error("head flag script not found");
  return flagScript;
}

type FakeStorage = { getItem: (key: string) => string | null };

function runHeadFlagScript(storage: FakeStorage | (() => never)) {
  const classes = new Set<string>();
  const documentElement = {
    classList: { add: (name: string) => classes.add(name) },
  };
  const fakeWindow = {};
  Object.defineProperty(fakeWindow, "localStorage", {
    get: () => {
      if (typeof storage === "function") return storage();
      return storage;
    },
  });
  const fakeDocument = { documentElement };
  new Function("window", "document", readHeadFlagScript())(
    fakeWindow,
    fakeDocument,
  );
  return classes;
}

describe("cookie notice head flag", () => {
  it("marks the document when the notice was acknowledged", () => {
    const classes = runHeadFlagScript({
      getItem: (key) => (key === NOTICE_ACKNOWLEDGED_KEY ? "true" : null),
    });

    expect([...classes]).toEqual([COOKIE_NOTICE_ACKNOWLEDGED_CLASS]);
  });

  it("leaves the document unmarked for first-time visitors", () => {
    const classes = runHeadFlagScript({ getItem: () => null });

    expect(classes.size).toBe(0);
  });

  it("leaves the document unmarked for any other stored value", () => {
    const classes = runHeadFlagScript({ getItem: () => "false" });

    expect(classes.size).toBe(0);
  });

  it("does not throw when browser storage is blocked", () => {
    const classes = runHeadFlagScript(() => {
      throw new Error("Storage unavailable");
    });

    expect(classes.size).toBe(0);
  });

  it("reads the same storage key as the application", () => {
    const requestedKeys: string[] = [];
    runHeadFlagScript({
      getItem: (key) => {
        requestedKeys.push(key);
        return null;
      },
    });

    expect(requestedKeys).toEqual([NOTICE_ACKNOWLEDGED_KEY]);
  });

  it("keeps the bootstrap in the head with the CSP nonce placeholder", () => {
    const head = readIndexHtml().split(HEAD_CLOSING_TAG)[0];

    expect(head).toContain(CSP_NONCE_SCRIPT_OPEN);
    expect(head).toContain(COOKIE_NOTICE_ACKNOWLEDGED_CLASS);
  });

  it("hides the acknowledged notice with an inline head rule, before the bundled stylesheet", () => {
    const head = readIndexHtml().split(HEAD_CLOSING_TAG)[0];

    expect(head).toMatch(ACKNOWLEDGED_CLASS_RULE);
  });
});
