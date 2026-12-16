import { COOKIE_NOTICE_ACKNOWLEDGED_CLASS } from "./cookie-notice.constants";

export function closeCookieDialog(dialog: HTMLDialogElement): void {
  if (typeof dialog.close === "function") {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

function canShowNativeModal(): boolean {
  return (
    typeof HTMLDialogElement !== "undefined" &&
    typeof HTMLDialogElement.prototype.showModal === "function"
  );
}

// The server renders the dialog as non-modal and open; showModal() throws on an already-open dialog, so it is closed first.
export function upgradeCookieDialogToModal(dialog: HTMLDialogElement): void {
  closeCookieDialog(dialog);
  if (canShowNativeModal()) {
    dialog.showModal();
    return;
  }
  dialog.setAttribute("open", "");
  dialog.setAttribute("aria-modal", "true");
}

export function markNoticeAcknowledgedInDocument(): void {
  document.documentElement.classList.add(COOKIE_NOTICE_ACKNOWLEDGED_CLASS);
}
