import { SkeletonBlock } from "../../../shared/components/loading-skeleton";
import type { RoastInputProps } from "./roast-input.models";
import {
  CHECKING_QUOTA_LABEL,
  INPUT_PLACEHOLDER,
  ROAST_INPUT_COUNT_ID,
  ROAST_INPUT_HELP_DESCRIBED_BY,
  ROAST_INPUT_HELP_ID,
} from "./roast-input.constants";
import { getRoastHelpText } from "./roast-input.text";
import { useRoastInput } from "./use-roast-input";

export function RoastInput({
  remainingAttempts,
  quotaLimit,
  quotaDescription,
  onSubmitted,
  onUsageRefresh,
  onAccountUsageRefresh,
  onDailyQuotaExhausted,
  onReplyUnavailable,
  onEmailVerificationRequired,
  onSubmitStart,
  onSubmitSettled,
}: RoastInputProps) {
  const state = useRoastInput({
    remainingAttempts,
    onSubmitted,
    onUsageRefresh,
    onAccountUsageRefresh,
    onDailyQuotaExhausted,
    onReplyUnavailable,
    onEmailVerificationRequired,
    onSubmitStart,
    onSubmitSettled,
  });
  const isUnavailable = remainingAttempts === null || remainingAttempts === 0;
  const helpText = getRoastHelpText(
    state.isSending,
    state.displayRemaining,
    quotaLimit,
    quotaDescription,
  );

  return (
    <div className="roast-dock">
      <form
        className="roast-composer"
        onSubmit={(event) => void state.submitRoast(event)}
      >
        <label className="sr-only" htmlFor="roast-message">
          Tu insulto para Grumphya
        </label>
        <input
          id="roast-message"
          value={state.message}
          onChange={(event) => state.setMessage(event.target.value)}
          placeholder={INPUT_PLACEHOLDER}
          maxLength={state.messageMaxLength}
          aria-describedby={
            ROAST_INPUT_HELP_DESCRIBED_BY +
            (state.error ? " roast-input-error" : "")
          }
          aria-invalid={state.error.length > 0}
          // readOnly, not disabled: a disabled field drops keyboard focus at send time.
          readOnly={state.isSending}
          disabled={isUnavailable}
        />
        <button
          type="submit"
          className="primary-submit-button standard-button standard-button-compact"
          aria-label={state.isSending ? "Enviando" : "Enviar insulto"}
          disabled={!state.message.trim() || isUnavailable || state.isSending}
        >
          {state.isSending ? "Enviando…" : "Enviar"}
        </button>
      </form>
      <div className="roast-input-footer">
        <p
          id={ROAST_INPUT_HELP_ID}
          className="roast-attempt-feedback"
          role="status"
          aria-live="polite"
          aria-label={
            state.displayRemaining === null && !state.isSending
              ? CHECKING_QUOTA_LABEL
              : undefined
          }
        >
          {helpText ?? <SkeletonBlock className="skeleton-roast-quota" />}
        </p>
        <span id={ROAST_INPUT_COUNT_ID} className="roast-input-count">
          {state.message.length}/{state.messageMaxLength}
        </span>
      </div>
      {state.error ? (
        <p id="roast-input-error" className="roast-input-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </div>
  );
}
