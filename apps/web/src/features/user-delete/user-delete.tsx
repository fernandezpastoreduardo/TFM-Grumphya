import { useEffect, useRef, useState } from "react";
import { clearAccessToken } from "../../infrastructure/auth/session";
import {
  BUTTON_TEXT,
  DELETE_ERROR,
  PASSWORD_ERROR,
  PASSWORD_INPUT_ID,
  PASSWORD_LABEL,
  SESSION_REQUIRED_ERROR,
} from "./user-delete.constants";
import { deleteAccount as deleteUserAccount } from "./user-delete.service";
import {
  closeDeleteDialog,
  getConfirmButtonText,
  openDeleteDialog,
} from "./user-delete.utils";
import "./user-delete.scss";

const PASSWORD_MAX_LENGTH = 128;
const FORBIDDEN_STATUS = 403;
const UNAUTHORIZED_STATUS = 401;

function getDeleteErrorMessage(status: number): string {
  if (status === UNAUTHORIZED_STATUS) return SESSION_REQUIRED_ERROR;
  if (status === FORBIDDEN_STATUS) return PASSWORD_ERROR;
  return DELETE_ERROR;
}

export function UserDelete({ onDeleted }: { onDeleted?: () => void } = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;
    if (!dialog.open) openDeleteDialog(dialog);
    cancelButtonRef.current?.focus();
  }, [isOpen]);

  function closeDialog() {
    if (isDeleting) return;
    if (dialogRef.current) closeDeleteDialog(dialogRef.current);
    setIsOpen(false);
    setPassword("");
    setError("");
  }

  async function handleDeleteAccount() {
    setIsDeleting(true);
    setError("");
    try {
      const result = await deleteUserAccount(password);
      if (!result.deleted) {
        setError(getDeleteErrorMessage(result.status));
        return;
      }
      setPassword("");
      clearAccessToken();
      if (onDeleted) onDeleted();
      else window.location.assign("/");
    } catch {
      setError(DELETE_ERROR);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <section
      className="profile-delete-section"
      aria-labelledby="delete-account-title"
    >
      <div>
        <span className="eyebrow">Una decisión definitiva</span>
        <h2 id="delete-account-title">¿Quieres dejar Grumphya?</h2>
        <p>
          Puedes borrar tu cuenta y todos sus datos desde aquí. La baja es
          inmediata.
        </p>
      </div>
      <button
        className="primary-submit-button standard-button"
        type="button"
        onClick={() => setIsOpen(true)}
      >
        {BUTTON_TEXT.TRIGGER}
      </button>
      {isOpen ? (
        <dialog
          ref={dialogRef}
          className="profile-delete-dialog"
          aria-labelledby="delete-dialog-title"
          aria-describedby="delete-dialog-description"
          onCancel={(event) => {
            event.preventDefault();
            closeDialog();
          }}
          onClose={() => setIsOpen(false)}
        >
          <span className="eyebrow">Baja inmediata</span>
          <h2 id="delete-dialog-title">Esta acción no se puede deshacer</h2>
          <p id="delete-dialog-description">
            La baja es inmediata e irreversible. En cuanto confirmes, borraremos
            tu usuario, tus ideas aprobadas y los intentos restantes asociados a
            tu cuenta. También se eliminarán tus planes y sesiones. El borrado
            es físico.
          </p>
          <div className="profile-delete-password">
            <label htmlFor={PASSWORD_INPUT_ID}>{PASSWORD_LABEL}</label>
            <input
              id={PASSWORD_INPUT_ID}
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={PASSWORD_MAX_LENGTH}
              required
              disabled={isDeleting}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          {error ? <p role="alert">{error}</p> : null}
          <div className="profile-delete-actions">
            <button
              ref={cancelButtonRef}
              className="primary-submit-button standard-button"
              type="button"
              disabled={isDeleting}
              onClick={closeDialog}
            >
              {BUTTON_TEXT.CANCEL}
            </button>
            <button
              className="primary-submit-button standard-button profile-delete-confirm"
              type="button"
              disabled={isDeleting || password.length === 0}
              onClick={() => void handleDeleteAccount()}
            >
              {getConfirmButtonText(isDeleting)}
            </button>
          </div>
        </dialog>
      ) : null}
    </section>
  );
}
