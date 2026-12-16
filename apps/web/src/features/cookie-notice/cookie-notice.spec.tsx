import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieNotice } from "./cookie-notice";
import {
  COOKIE_NOTICE_ACKNOWLEDGED_CLASS,
  COOKIE_NOTICE_IMAGE_DESKTOP_WIDTH_PX,
  COOKIE_NOTICE_IMAGE_HEIGHT_PX,
  COOKIE_NOTICE_IMAGE_SIZES,
  COOKIE_NOTICE_IMAGE_SRC,
  COOKIE_NOTICE_IMAGE_SRCSET,
  COOKIE_NOTICE_IMAGE_WIDTH_PX,
  COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX,
  COOKIE_NOTICE_SMALL_SCREEN_QUERY,
  NOTICE_ACKNOWLEDGED_KEY,
} from "./cookie-notice.constants";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const NOTICE_BUTTON_NAME = "Entendido";
const PRIVACY_LINK_NAME = "Leer la política de privacidad";
const ABSTRACT_COOKIE_NOTICE_COPY =
  "Aquí no usamos cookies que no sean técnicas ni vendemos datos a nadie.";
const FETCH_PRIORITY_ATTR = "fetchpriority";
const SERVER_OPEN_DIALOG_PATTERN = /<dialog\b[^>]*\bopen=""[^>]*>/;
const NOTICE_DIALOG_NAME = "Ni galletitas ni galletitos";
const STYLESHEET_PATH = resolve(
  process.cwd(),
  "src/features/cookie-notice/cookie-notice.scss",
);
const SMALL_SCREEN_MEDIA_RULE = `@media ${COOKIE_NOTICE_SMALL_SCREEN_QUERY}`;
const MOBILE_MASCOT_WIDTH_RULE = new RegExp(
  `\\.cookie-notice-mascot\\s*\\{[^}]*width:\\s*min\\(100%, ${COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX}px\\)`,
);

describe("CookieNotice", () => {
  beforeEach(() => {
    window.localStorage.removeItem(NOTICE_ACKNOWLEDGED_KEY);
    document.documentElement.classList.remove(COOKIE_NOTICE_ACKNOWLEDGED_CLASS);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  });

  it("shows the concise cookie notice and links to the full policy", () => {
    render(<CookieNotice />);

    expect(
      screen.getByRole("dialog", { name: "Ni galletitas ni galletitos" }),
    ).toBeInTheDocument();
    expect(screen.getByText(ABSTRACT_COOKIE_NOTICE_COPY)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: PRIVACY_LINK_NAME }),
    ).toHaveAttribute("href", "/politica-de-privacidad");
    expect(screen.getByRole("link", { name: PRIVACY_LINK_NAME })).toHaveClass(
      "cookie-notice-details",
    );
    const mascot = screen.getByRole("img", {
      name: "Grumphya le da una patada a una galleta",
    });
    expect(mascot).toBeInTheDocument();
    expect(mascot).toHaveAttribute("src", COOKIE_NOTICE_IMAGE_SRC);
    expect(mascot).toHaveAttribute("srcset", COOKIE_NOTICE_IMAGE_SRCSET);
    expect(mascot).toHaveAttribute("sizes", COOKIE_NOTICE_IMAGE_SIZES);
    expect(mascot).toHaveAttribute(
      "width",
      String(COOKIE_NOTICE_IMAGE_WIDTH_PX),
    );
    expect(mascot).toHaveAttribute(
      "height",
      String(COOKIE_NOTICE_IMAGE_HEIGHT_PX),
    );
    expect(mascot).not.toHaveAttribute(FETCH_PRIORITY_ATTR);
  });

  it("asks the browser for a mascot no wider than the small-screen width", () => {
    expect(COOKIE_NOTICE_IMAGE_SIZES).toBe(
      `${COOKIE_NOTICE_SMALL_SCREEN_QUERY} ${COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX}px, ${COOKIE_NOTICE_IMAGE_DESKTOP_WIDTH_PX}px`,
    );
    expect(COOKIE_NOTICE_MOBILE_IMAGE_WIDTH_PX).toBeLessThanOrEqual(96);
  });

  it("caps the mascot at the small-screen width on small viewports", () => {
    const stylesheet = readFileSync(STYLESHEET_PATH, "utf8");
    const smallScreenStyles = stylesheet.slice(
      stylesheet.indexOf(SMALL_SCREEN_MEDIA_RULE),
    );

    expect(smallScreenStyles).toMatch(MOBILE_MASCOT_WIDTH_RULE);
  });

  it("closes when the user acknowledges the notice", async () => {
    const user = userEvent.setup();
    render(<CookieNotice />);

    await user.click(screen.getByRole("button", { name: NOTICE_BUTTON_NAME }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("moves focus into the notice and restores it when closed", async () => {
    const user = userEvent.setup();
    const opener = document.createElement("button");
    opener.textContent = "Abrir aviso";
    document.body.append(opener);
    opener.focus();
    render(<CookieNotice />);

    const noticeButton = screen.getByRole("button", {
      name: NOTICE_BUTTON_NAME,
    });
    expect(noticeButton).toHaveFocus();

    await user.click(noticeButton);

    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("closes with Escape and traps keyboard focus between the link and button", async () => {
    const user = userEvent.setup();
    render(<CookieNotice />);

    const noticeButton = screen.getByRole("button", {
      name: NOTICE_BUTTON_NAME,
    });
    const privacyLink = screen.getByRole("link", { name: PRIVACY_LINK_NAME });

    expect(noticeButton).toHaveFocus();
    await user.tab({ shift: true });
    expect(privacyLink).toHaveFocus();
    await user.tab();
    expect(noticeButton).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stores only that the information notice was acknowledged", async () => {
    const user = userEvent.setup();
    render(<CookieNotice />);

    await user.click(screen.getByRole("button", { name: NOTICE_BUTTON_NAME }));

    expect(window.localStorage.getItem(NOTICE_ACKNOWLEDGED_KEY)).toBe("true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the notice available when browser storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    render(<CookieNotice />);

    expect(
      screen.getByRole("dialog", { name: "Ni galletitas ni galletitos" }),
    ).toBeInTheDocument();
  });

  it("still closes the notice when browser storage cannot be written", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
    render(<CookieNotice />);

    await user.click(screen.getByRole("button", { name: NOTICE_BUTTON_NAME }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("server-renders the notice open so it is visible before JavaScript runs", () => {
    const markup = renderToString(<CookieNotice />);

    expect(markup).toMatch(SERVER_OPEN_DIALOG_PATTERN);
    expect(markup).toContain(NOTICE_DIALOG_NAME);
    expect(markup).not.toContain("aria-modal");
  });

  it("server-renders the same markup whatever the stored acknowledgement", () => {
    const firstVisitMarkup = renderToString(<CookieNotice />);
    window.localStorage.setItem(NOTICE_ACKNOWLEDGED_KEY, "true");

    expect(renderToString(<CookieNotice />)).toBe(firstVisitMarkup);
  });

  it("hydrates the server markup without mismatches", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const container = document.createElement("div");
    container.innerHTML = renderToString(<CookieNotice />);
    document.body.append(container);

    await act(async () => {
      hydrateRoot(container, <CookieNotice />);
    });

    expect(consoleError).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: NOTICE_DIALOG_NAME }),
    ).toHaveAttribute("open");
    container.remove();
  });

  it("upgrades to a focused modal after hydration for first-time visitors", () => {
    render(<CookieNotice />);

    const dialog = screen.getByRole("dialog", { name: NOTICE_DIALOG_NAME });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      screen.getByRole("button", { name: NOTICE_BUTTON_NAME }),
    ).toHaveFocus();
  });

  it("opens a native modal when the browser supports showModal", () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: showModal,
    });

    render(<CookieNotice />);

    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it("does not show the notice after hydration when it was acknowledged", () => {
    window.localStorage.setItem(NOTICE_ACKNOWLEDGED_KEY, "true");

    render(<CookieNotice />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement).toHaveClass(
      COOKIE_NOTICE_ACKNOWLEDGED_CLASS,
    );
  });

  it("marks the document and stores the acknowledgement when closed", async () => {
    const user = userEvent.setup();
    render(<CookieNotice />);

    await user.click(screen.getByRole("button", { name: NOTICE_BUTTON_NAME }));

    expect(window.localStorage.getItem(NOTICE_ACKNOWLEDGED_KEY)).toBe("true");
    expect(document.documentElement).toHaveClass(
      COOKIE_NOTICE_ACKNOWLEDGED_CLASS,
    );
  });
});
