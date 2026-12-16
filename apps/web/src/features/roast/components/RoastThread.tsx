import { useLayoutEffect, type RefObject } from "react";
import type { SentRoastMessage } from "../roast.models";
import { RoastExchange, RoastPendingExchange } from "./RoastExchange";
import {
  NO_PREVIOUS_ROASTS_TEXT,
  SAMPLE_EXCHANGES,
} from "./roast-thread.constants";

type RoastThreadProps = {
  threadRef: RefObject<HTMLDivElement | null>;
  remainingAttempts: number | null;
  showDemoExchanges: boolean;
  sentMessages: SentRoastMessage[];
  pendingMessage: string | null;
};

export function RoastThread({
  threadRef,
  remainingAttempts,
  showDemoExchanges,
  sentMessages,
  pendingMessage,
}: RoastThreadProps) {
  const hasSubmittedActivity =
    sentMessages.length > 0 || pendingMessage !== null;

  useLayoutEffect(() => {
    if (!hasSubmittedActivity) return;
    revealLatestExchange(threadRef.current);
  }, [threadRef, hasSubmittedActivity, sentMessages.length, pendingMessage]);

  const showNoHistoryFeedback =
    !showDemoExchanges &&
    remainingAttempts !== null &&
    sentMessages.length === 0 &&
    pendingMessage === null;

  return (
    <div className="roast-thread" ref={threadRef}>
      {showNoHistoryFeedback ? (
        <p className="roast-attempt-feedback">{NO_PREVIOUS_ROASTS_TEXT}</p>
      ) : null}
      {showDemoExchanges
        ? SAMPLE_EXCHANGES.map((item) => (
            <RoastExchange
              key={item.user}
              message={item.user}
              reply={item.grumphya}
            />
          ))
        : null}
      {sentMessages.map((item) => (
        <RoastExchange
          key={item.id}
          message={item.message}
          reply={item.reply}
        />
      ))}
      {pendingMessage === null ? null : (
        <RoastPendingExchange message={pendingMessage} />
      )}
    </div>
  );
}

// The thread grows with the page, so the newest exchange is revealed in the page scroll.
function revealLatestExchange(thread: HTMLDivElement | null) {
  const latestExchange = thread?.lastElementChild;
  if (!latestExchange) return;
  latestExchange.scrollIntoView?.({ block: "end" });
}
