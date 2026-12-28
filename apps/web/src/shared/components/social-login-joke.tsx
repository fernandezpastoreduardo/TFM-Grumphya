import { lazy, Suspense, useRef, useState } from "react";
import { SocialLoginJokeIcon } from "./social-login-joke-icon";
import { SOCIAL_LOGIN_JOKE } from "./social-login-joke.constants";
import "./social-login-joke.scss";

const SocialLoginJokeDialog = lazy(() =>
  import("./social-login-joke-dialog").then((module) => ({
    default: module.SocialLoginJokeDialog,
  })),
);

export function SocialLoginJoke() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Safari does not focus buttons on click, so focus is restored explicitly.
  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="social-login-joke">
      <div className="social-login-joke-divider">
        {SOCIAL_LOGIN_JOKE.divider}
      </div>
      <button
        ref={triggerRef}
        className="social-login-joke-button"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <SocialLoginJokeIcon />
        {SOCIAL_LOGIN_JOKE.buttonLabel}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <SocialLoginJokeDialog onClose={close} />
        </Suspense>
      ) : null}
    </div>
  );
}
