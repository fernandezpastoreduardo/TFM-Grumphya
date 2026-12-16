import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  COOKIE_NOTICE_COPY,
  COOKIE_NOTICE_IMAGE_ALT,
  COOKIE_NOTICE_IMAGE_HEIGHT_PX,
  COOKIE_NOTICE_IMAGE_SIZES,
  COOKIE_NOTICE_IMAGE_SRC,
  COOKIE_NOTICE_IMAGE_SRCSET,
  COOKIE_NOTICE_IMAGE_WIDTH_PX,
  COOKIE_NOTICE_TITLE,
} from "./cookie-notice.constants";
import {
  closeCookieDialog,
  markNoticeAcknowledgedInDocument,
  upgradeCookieDialogToModal,
} from "./cookie-notice.dialog";
import {
  hasAcknowledgedNotice,
  recordNoticeAcknowledgement,
} from "./cookie-notice.storage";
import "./cookie-notice.scss";

export function CookieNotice() {
  // Always starts visible so the server markup and the first client render match; the effect below decides.
  const [isVisible, setIsVisible] = useState(true);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstButtonRef = useRef<HTMLButtonElement>(null);
  const lastLinkRef = useRef<HTMLAnchorElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (hasAcknowledgedNotice()) {
      markNoticeAcknowledgedInDocument();
      setIsVisible(false);
      return;
    }

    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocusRef.current ??=
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    upgradeCookieDialogToModal(dialog);
    firstButtonRef.current?.focus();

    return () => {
      if (dialog.open) closeCookieDialog(dialog);
    };
  }, []);

  function closeNotice() {
    recordNoticeAcknowledgement();
    markNoticeAcknowledgedInDocument();
    const dialog = dialogRef.current;
    if (dialog?.open) closeCookieDialog(dialog);
    setIsVisible(false);
    previousFocusRef.current?.focus();
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeNotice();
      return;
    }

    if (event.key !== "Tab") return;

    if (event.shiftKey && document.activeElement === firstButtonRef.current) {
      event.preventDefault();
      lastLinkRef.current?.focus();
    } else if (
      !event.shiftKey &&
      document.activeElement === lastLinkRef.current
    ) {
      event.preventDefault();
      firstButtonRef.current?.focus();
    }
  }

  if (!isVisible) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-describedby="cookie-notice-copy"
      aria-labelledby="cookie-notice-title"
      className="cookie-notice"
      open
      onKeyDown={handleDialogKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        closeNotice();
      }}
    >
      <img
        alt={COOKIE_NOTICE_IMAGE_ALT}
        className="cookie-notice-mascot"
        height={COOKIE_NOTICE_IMAGE_HEIGHT_PX}
        sizes={COOKIE_NOTICE_IMAGE_SIZES}
        src={COOKIE_NOTICE_IMAGE_SRC}
        srcSet={COOKIE_NOTICE_IMAGE_SRCSET}
        width={COOKIE_NOTICE_IMAGE_WIDTH_PX}
      />
      <h2 id="cookie-notice-title">{COOKIE_NOTICE_TITLE}</h2>
      <p id="cookie-notice-copy">{COOKIE_NOTICE_COPY}</p>
      <a
        ref={lastLinkRef}
        className="cookie-notice-details"
        href="/politica-de-privacidad"
        onClick={closeNotice}
      >
        Leer la política de privacidad
      </a>
      <div className="cookie-notice-actions">
        <button
          ref={firstButtonRef}
          className="cookie-notice-button cookie-notice-button-primary"
          onClick={closeNotice}
          type="button"
        >
          Entendido
        </button>
      </div>
    </dialog>
  );
}
