import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeCookieDialog,
  markNoticeAcknowledgedInDocument,
  upgradeCookieDialogToModal,
} from "./cookie-notice.dialog";
import { COOKIE_NOTICE_ACKNOWLEDGED_CLASS } from "./cookie-notice.constants";

const OPEN_ATTRIBUTE = "open";
const MODAL_ATTRIBUTE = "aria-modal";

// jsdom implements neither method: close is stubbed on the instance, showModal is stubbed on the prototype by each test.
function createDialog({
  hasClose = true,
  hasShowModal = true,
}: {
  hasClose?: boolean;
  hasShowModal?: boolean;
}) {
  const dialog = document.createElement("dialog");
  Object.defineProperty(dialog, "close", {
    configurable: true,
    value: hasClose
      ? vi.fn(() => dialog.removeAttribute(OPEN_ATTRIBUTE))
      : undefined,
  });
  if (!hasShowModal) {
    Object.defineProperty(dialog, "showModal", {
      configurable: true,
      value: undefined,
    });
  }
  return dialog;
}

describe("cookie notice dialog helpers", () => {
  afterEach(() => {
    document.documentElement.classList.remove(COOKIE_NOTICE_ACKNOWLEDGED_CLASS);
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  });

  it("closes a dialog through its native close method", () => {
    const dialog = createDialog({});

    closeCookieDialog(dialog);

    expect(dialog.close).toHaveBeenCalledOnce();
  });

  it("removes the open attribute when the browser has no close method", () => {
    const dialog = createDialog({ hasClose: false });
    dialog.setAttribute(OPEN_ATTRIBUTE, "");

    closeCookieDialog(dialog);

    expect(dialog).not.toHaveAttribute(OPEN_ATTRIBUTE);
  });

  it("upgrades to a native modal when the browser supports showModal", () => {
    const showModal = vi.fn();
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: showModal,
    });
    const dialog = createDialog({});
    dialog.setAttribute(OPEN_ATTRIBUTE, "");

    upgradeCookieDialogToModal(dialog);

    expect(dialog.close).toHaveBeenCalledOnce();
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog).not.toHaveAttribute(MODAL_ATTRIBUTE);
  });

  it("falls back to an open, aria-modal dialog when showModal is missing", () => {
    const dialog = createDialog({ hasClose: false, hasShowModal: false });

    upgradeCookieDialogToModal(dialog);

    expect(dialog).toHaveAttribute(OPEN_ATTRIBUTE);
    expect(dialog).toHaveAttribute(MODAL_ATTRIBUTE, "true");
  });

  it("marks the document as acknowledged", () => {
    markNoticeAcknowledgedInDocument();

    expect(document.documentElement).toHaveClass(
      COOKIE_NOTICE_ACKNOWLEDGED_CLASS,
    );
  });
});
