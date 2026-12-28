import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { useNativeDialog } from "../../../shared/hooks/use-native-dialog";
import {
  CONTACT_DIALOG_COPY,
  CONTACT_FORM_COPY,
  CONTACT_LOGIN_ROUTE,
  CONTACT_MEGAPHONE_IMAGE,
} from "../contact.constants";
import { usePendingVerificationOnce } from "../hooks/use-pending-verification-once";

const EmailVerificationRequiredDialog = lazy(() =>
  import("../../../shared/components/email-verification-required-dialog").then(
    (module) => ({ default: module.EmailVerificationRequiredDialog }),
  ),
);

const DIALOG_IMAGE_SRC = "/assets/grumphya/contact-form-vanishing.svg";

export function AnonymousContactDemo() {
  const [dismissed, setDismissed] = useState(false);
  const [showVerificationDialog, setShowVerificationDialog] = useState(false);
  const requestPendingVerification = usePendingVerificationOnce();
  const dialogRef = useNativeDialog(dismissed);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wasDialogOpenRef = useRef(false);
  const suppressReopenRef = useRef(false);
  const formTitleId = useId();
  const dialogTitleId = useId();

  const isDialogOpen = dismissed || showVerificationDialog;

  // Whichever dialog closes, focus lands on the card heading, never on a
  // field: a focused field would open the dialog again.
  useEffect(() => {
    if (wasDialogOpenRef.current && !isDialogOpen) {
      headingRef.current?.focus();
      suppressReopenRef.current = false;
    }
    wasDialogOpenRef.current = isDialogOpen;
  }, [isDialogOpen]);

  function openDemoDialog() {
    if (suppressReopenRef.current) return;
    requestPendingVerification((pending) => {
      if (pending) setShowVerificationDialog(true);
      else setDismissed(true);
    });
  }

  function closeVerificationDialog() {
    suppressReopenRef.current = true;
    setShowVerificationDialog(false);
  }

  function closeDemoDialog() {
    if (!dismissed) return;
    suppressReopenRef.current = true;
    setDismissed(false);
  }

  return (
    <div className="contact-layout contact-anonymous-layout">
      <section
        className={
          "content-card contact-card" + (dismissed ? " contact-faded" : "")
        }
        aria-labelledby={formTitleId}
      >
        <span className="eyebrow">{CONTACT_FORM_COPY.EYEBROW}</span>
        <h2 id={formTitleId} ref={headingRef} tabIndex={-1}>
          {CONTACT_FORM_COPY.HEADING}
        </h2>
        <form
          onFocusCapture={openDemoDialog}
          onSubmit={(event) => {
            event.preventDefault();
            openDemoDialog();
          }}
        >
          <label>
            {CONTACT_FORM_COPY.NAME_LABEL}
            <input
              type="text"
              placeholder={CONTACT_FORM_COPY.NAME_PLACEHOLDER}
              autoComplete="off"
            />
          </label>
          <label>
            {CONTACT_FORM_COPY.EMAIL_LABEL}
            <input
              type="email"
              placeholder={CONTACT_FORM_COPY.EMAIL_PLACEHOLDER}
              autoComplete="off"
            />
          </label>
          <label>
            {CONTACT_FORM_COPY.MESSAGE_LABEL}
            <textarea
              placeholder={CONTACT_FORM_COPY.MESSAGE_PLACEHOLDER}
              autoComplete="off"
              rows={4}
            />
          </label>
          <button
            className="primary-submit-button standard-button"
            type="submit"
          >
            {CONTACT_FORM_COPY.SUBMIT}
          </button>
        </form>
        <p className="contact-plan-note">
          {CONTACT_FORM_COPY.NOTE_BEFORE_LINK}{" "}
          <a className="contact-login-link" href={CONTACT_LOGIN_ROUTE}>
            {CONTACT_FORM_COPY.NOTE_LINK}
          </a>
          {CONTACT_FORM_COPY.NOTE_AFTER_LINK}
        </p>
      </section>
      <aside className="contact-side">
        <img
          className="contact-megaphone"
          src={CONTACT_MEGAPHONE_IMAGE.src}
          width={CONTACT_MEGAPHONE_IMAGE.width}
          height={CONTACT_MEGAPHONE_IMAGE.height}
          alt={CONTACT_MEGAPHONE_IMAGE.alt}
          decoding="async"
        />
        <p>{CONTACT_FORM_COPY.ASIDE}</p>
      </aside>
      {dismissed ? (
        <dialog
          ref={dialogRef}
          className="prototype-dialog contact-dialog"
          aria-labelledby={dialogTitleId}
          aria-modal="true"
          onClose={closeDemoDialog}
          onCancel={(event) => {
            event.preventDefault();
            closeDemoDialog();
          }}
        >
          <button
            className="dialog-close"
            type="button"
            aria-label={CONTACT_DIALOG_COPY.CLOSE_LABEL}
            onClick={closeDemoDialog}
          >
            ×
          </button>
          <img
            className="contact-dialog-mascot"
            src={DIALOG_IMAGE_SRC}
            alt={CONTACT_DIALOG_COPY.MASCOT_ALT}
          />
          <h2 id={dialogTitleId}>{CONTACT_DIALOG_COPY.TITLE}</h2>
          <p>
            {CONTACT_DIALOG_COPY.BEFORE_LINK}{" "}
            <a className="contact-login-link" href={CONTACT_LOGIN_ROUTE}>
              {CONTACT_DIALOG_COPY.LINK}
            </a>{" "}
            {CONTACT_DIALOG_COPY.AFTER_LINK}
          </p>
        </dialog>
      ) : null}
      {showVerificationDialog ? (
        <Suspense fallback={null}>
          <EmailVerificationRequiredDialog
            open
            onClose={closeVerificationDialog}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
