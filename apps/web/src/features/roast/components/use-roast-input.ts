import { useEffect, useRef, useState, type SubmitEvent } from "react";
import type { RoastInputProps } from "./roast-input.models";
import {
  EMAIL_VERIFICATION_REQUIRED_CODE,
  MESSAGE_MAX_LENGTH,
  PLAN_QUOTA_EXHAUSTED_CODE,
  QUOTA_EXHAUSTED_STATUS,
  ROAST_ERROR_MESSAGE,
  ROAST_QUOTA_SCOPE,
  ROAST_REPLY_UNAVAILABLE_CODE,
} from "./roast-input.constants";
import {
  readErrorDetails,
  readRoastReply,
  requestRoast,
} from "./roast-input.service";
import { usePendingEmailVerification } from "../../../shared/hooks/use-pending-email-verification";

export function useRoastInput({
  remainingAttempts,
  onSubmitted,
  onUsageRefresh,
  onAccountUsageRefresh,
  onDailyQuotaExhausted,
  onReplyUnavailable,
  onEmailVerificationRequired,
  onSubmitStart,
  onSubmitSettled,
}: Pick<
  RoastInputProps,
  | "remainingAttempts"
  | "onSubmitted"
  | "onUsageRefresh"
  | "onAccountUsageRefresh"
  | "onDailyQuotaExhausted"
  | "onReplyUnavailable"
  | "onEmailVerificationRequired"
  | "onSubmitStart"
  | "onSubmitSettled"
>) {
  const emailVerification = usePendingEmailVerification();
  const [message, setMessage] = useState("");
  const [displayRemaining, setDisplayRemaining] = useState<number | null>(
    remainingAttempts,
  );
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const isSendingRef = useRef(false);

  useEffect(() => {
    setDisplayRemaining(remainingAttempts);
  }, [remainingAttempts]);

  async function submitRoast(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = message.trim();
    if (!value || remainingAttempts === 0 || isSendingRef.current) return;

    isSendingRef.current = true;
    setIsSending(true);
    setError("");
    // The draft leaves the input at once; it is restored below if nothing was delivered.
    setMessage("");
    onSubmitStart?.(value);
    let isDelivered = false;
    try {
      if (await emailVerification.check()) {
        onEmailVerificationRequired?.();
        return;
      }
      const response = await requestRoast(value);
      if (!response.ok) {
        await handleFailedResponse(response);
        return;
      }
      const reply = await readRoastReply(response);
      isDelivered = true;
      onSubmitted(value, reply);
      await refreshAfterDelivery();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : ROAST_ERROR_MESSAGE);
    } finally {
      if (!isDelivered) setMessage(value);
      isSendingRef.current = false;
      setIsSending(false);
      onSubmitSettled?.();
    }
  }

  async function refreshAfterDelivery(): Promise<void> {
    setDisplayRemaining((current) =>
      current === null ? null : Math.max(0, current - 1),
    );
    const [, accountAttempts] = await Promise.all([
      onUsageRefresh(),
      onAccountUsageRefresh?.() ?? Promise.resolve(null),
    ]);
    if (accountAttempts?.roastsPlanActive && accountAttempts.roasts === 0) {
      onDailyQuotaExhausted?.();
    }
  }

  async function handleFailedResponse(response: Response): Promise<void> {
    const failure = await readErrorDetails(response);
    if (
      response.status === QUOTA_EXHAUSTED_STATUS &&
      failure.code === PLAN_QUOTA_EXHAUSTED_CODE &&
      failure.scope === ROAST_QUOTA_SCOPE
    ) {
      onDailyQuotaExhausted?.();
      setError("");
      await Promise.all([
        onUsageRefresh(),
        onAccountUsageRefresh?.() ?? Promise.resolve(null),
      ]);
      return;
    }
    if (failure.code === ROAST_REPLY_UNAVAILABLE_CODE) {
      onReplyUnavailable();
      setError("");
      return;
    }
    if (failure.code === EMAIL_VERIFICATION_REQUIRED_CODE) {
      onEmailVerificationRequired?.();
      setError("");
      return;
    }
    throw new Error(failure.message ?? ROAST_ERROR_MESSAGE);
  }

  return {
    message,
    setMessage,
    displayRemaining,
    isSending,
    error,
    submitRoast,
    messageMaxLength: MESSAGE_MAX_LENGTH,
  };
}
