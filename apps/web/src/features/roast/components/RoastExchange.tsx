import {
  GRUMPHYA_AVATAR_SIZE,
  GRUMPHYA_AVATAR_SRC,
  TYPING_LABEL,
  USER_AVATAR_TEXT,
} from "./roast-thread.constants";

type RoastExchangeProps = {
  message: string;
  reply: string;
};

export function RoastExchange({ message, reply }: RoastExchangeProps) {
  return (
    <article className="roast-exchange">
      <p className="roast-user">
        <span className="bubble-avatar" aria-hidden="true">
          {USER_AVATAR_TEXT}
        </span>
        {message}
      </p>
      <p className="roast-reply">
        <GrumphyaAvatar />
        {reply}
      </p>
    </article>
  );
}

export function RoastPendingExchange({ message }: { message: string }) {
  return (
    <article className="roast-exchange roast-exchange-pending">
      <p className="roast-user">
        <span className="bubble-avatar" aria-hidden="true">
          {USER_AVATAR_TEXT}
        </span>
        {message}
      </p>
      <p
        className="roast-reply roast-typing"
        role="status"
        aria-label={TYPING_LABEL}
      >
        <GrumphyaAvatar />
        <span className="roast-typing-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </p>
    </article>
  );
}

function GrumphyaAvatar() {
  return (
    <img
      className="bubble-avatar creature-avatar"
      src={GRUMPHYA_AVATAR_SRC}
      alt=""
      aria-hidden="true"
      width={GRUMPHYA_AVATAR_SIZE}
      height={GRUMPHYA_AVATAR_SIZE}
    />
  );
}
