import { LessonDialog } from "./lesson-dialog";
import { SOCIAL_LOGIN_JOKE } from "./social-login-joke.constants";

export function SocialLoginJokeDialog({ onClose }: { onClose: () => void }) {
  return (
    <LessonDialog
      className="social-login-joke-dialog"
      eyebrow={SOCIAL_LOGIN_JOKE.question}
      title={SOCIAL_LOGIN_JOKE.verdict}
      mascotSrc={SOCIAL_LOGIN_JOKE.mascotSrc}
      onClose={onClose}
    >
      <p>{SOCIAL_LOGIN_JOKE.explanation}</p>
    </LessonDialog>
  );
}
