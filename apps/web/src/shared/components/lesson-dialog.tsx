import { useId, type ReactNode } from "react";
import { useNativeDialog } from "../hooks/use-native-dialog";

type LessonDialogProps = {
  eyebrow: string;
  title: string;
  mascotSrc: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
};

export function LessonDialog({
  eyebrow,
  title,
  mascotSrc,
  className,
  onClose,
  children,
}: LessonDialogProps) {
  const dialogRef = useNativeDialog(true);
  const titleId = useId();

  // Closing through the dialog itself lets the browser restore focus.
  const close = () => {
    const dialog = dialogRef.current;
    if (typeof dialog?.close === "function") dialog.close();
    else onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className={["prototype-dialog", "lesson-dialog", className]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={titleId}
      aria-modal="true"
      onClose={onClose}
    >
      <button
        className="dialog-close"
        type="button"
        aria-label="Cerrar"
        onClick={close}
      >
        ×
      </button>
      <img
        className="dialog-mascot"
        src={mascotSrc}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
      />
      <span className="eyebrow">{eyebrow}</span>
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
