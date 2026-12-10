import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LoadingSkeleton,
  SkeletonBlock,
} from "../../shared/components/loading-skeleton";
import "./get-user-idea.scss";
import { IdeaInput } from "./components/IdeaInput";
import {
  IdeaStepProgress,
  IdeaStepTitle,
} from "./components/IdeaStepDecoration";
import { MAX_IDEA_LENGTH } from "./idea-input-rules";
import type { GetUserIdeaRequest, IdeaTone } from "./models";
import { validateIdeaText } from "./validate-idea-text";
import {
  BUTTON_LABEL,
  DICTATION_SEPARATOR,
  getValidationMessage,
  NEXT_STEP_LABEL,
  PREVIOUS_STEP_LABEL,
  PUBLIC_RANKING_NOTICE,
  STEP_PROGRESS_LABELS,
  TONE_STEP_HEADING,
  TONE_OPTIONS,
} from "./get-user-idea.constants";

type GetUserIdeaProps = {
  onSubmit: (request: GetUserIdeaRequest) => void;
  onQuotaExhausted?: () => void;
  onIdeaChange?: (ideaText: string) => void;
  stepResetKey?: number;
  isSubmitting?: boolean;
  remainingAttempts?: number | null;
  quotaKind?: "anonymous" | "account";
  unlimitedAttempts?: boolean;
  error?: string;
};

export function GetUserIdea({
  onSubmit,
  onQuotaExhausted,
  onIdeaChange,
  stepResetKey = 0,
  isSubmitting = false,
  remainingAttempts,
  quotaKind = "anonymous",
  unlimitedAttempts = false,
  error,
}: GetUserIdeaProps) {
  const [step, setStep] = useState<"idea" | "tone">("idea");
  const [ideaText, setIdeaText] = useState("");
  const [tone, setTone] = useState<IdeaTone>("soft");
  const [validationError, setValidationError] = useState("");
  const ideaInputRef = useRef<HTMLTextAreaElement>(null);
  const firstToneOptionRef = useRef<HTMLInputElement>(null);
  const previousStep = useRef<"idea" | "tone" | null>(null);
  const previousStepResetKey = useRef(stepResetKey);

  useEffect(() => {
    if (previousStepResetKey.current === stepResetKey) return;

    previousStepResetKey.current = stepResetKey;
    setStep("idea");
  }, [stepResetKey]);

  useEffect(() => {
    if (previousStep.current === null) {
      previousStep.current = step;
      return;
    }
    if (previousStep.current === step) return;

    previousStep.current = step;
    if (step === "tone") firstToneOptionRef.current?.focus();
    else ideaInputRef.current?.focus();
  }, [step]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validation = validateIdeaText(ideaText);
    if (!validation.valid) {
      setValidationError(getValidationMessage(validation.reason));
      setStep("idea");
      return;
    }

    setValidationError("");
    if (
      quotaKind === "anonymous" &&
      remainingAttempts === 0 &&
      onQuotaExhausted
    ) {
      onQuotaExhausted();
      return;
    }
    onSubmit({ ideaText: validation.value, tone });
  }

  function handleContinue() {
    const validation = validateIdeaText(ideaText);
    if (!validation.valid) {
      setValidationError(getValidationMessage(validation.reason));
      ideaInputRef.current?.focus();
      return;
    }

    setValidationError("");
    setStep("tone");
  }

  function handleIdeaChange(value: string) {
    setIdeaText(value);
    onIdeaChange?.(value);
    if (validationError) setValidationError("");
  }

  function handleDictatedText(transcript: string) {
    const currentText = ideaText.trimEnd();
    const nextText = [currentText, transcript.trim()]
      .filter(Boolean)
      .join(DICTATION_SEPARATOR)
      .slice(0, MAX_IDEA_LENGTH);
    handleIdeaChange(nextText);
  }

  const currentError = validationError || error;

  return (
    <form className="idea-form" onSubmit={handleSubmit} noValidate>
      {step === "idea" ? (
        <div className="idea-step-panel">
          <IdeaStepProgress label={STEP_PROGRESS_LABELS.idea} />
          <IdeaInput
            value={ideaText}
            onChange={handleIdeaChange}
            onDictatedText={handleDictatedText}
            errorMessage={currentError}
            textareaRef={ideaInputRef}
          />
          <p className="idea-ranking-privacy-note">
            {PUBLIC_RANKING_NOTICE}{" "}
            <a href="/politica-de-privacidad">política de privacidad</a>.
          </p>
          <div className="idea-step-actions">
            <button
              className="idea-submit"
              type="button"
              onClick={handleContinue}
            >
              {NEXT_STEP_LABEL}
              <SubmitButtonDecoration showRays />
            </button>
          </div>
        </div>
      ) : (
        <div className="idea-step-panel idea-step-panel-tone">
          <IdeaStepProgress label={STEP_PROGRESS_LABELS.tone} />
          <fieldset className="idea-tone-options">
            <legend>
              <IdeaStepTitle>{TONE_STEP_HEADING}</IdeaStepTitle>
            </legend>
            {TONE_OPTIONS.map((option, index) => (
              <label className="idea-tone-option" key={option.tone}>
                <input
                  type="radio"
                  aria-label={`${option.label}. ${option.description}`}
                  name="tone"
                  value={option.tone}
                  checked={tone === option.tone}
                  onChange={() => setTone(option.tone)}
                  ref={index === 0 ? firstToneOptionRef : undefined}
                />
                <span
                  className={`idea-tone-illustration idea-tone-illustration-${option.tone}`}
                  aria-hidden="true"
                />
                <span className="idea-tone-copy">
                  <span className="idea-tone-label">{option.label}</span>
                  <span className="idea-tone-description">
                    {option.description}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="idea-step-actions idea-tone-actions">
            <button
              className="idea-back-button"
              type="button"
              onClick={() => setStep("idea")}
            >
              {PREVIOUS_STEP_LABEL}
            </button>
            <button
              className="idea-submit"
              type="submit"
              disabled={isSubmitting || remainingAttempts === null}
            >
              {isSubmitting ? BUTTON_LABEL.LOADING : BUTTON_LABEL.IDLE}
              <SubmitButtonDecoration />
            </button>
          </div>
        </div>
      )}
      {remainingAttempts === null ? (
        <LoadingSkeleton
          label="Comprobando tus intentos disponibles"
          className="idea-attempts-skeleton"
        >
          <SkeletonBlock className="skeleton-idea-attempts" />
        </LoadingSkeleton>
      ) : remainingAttempts !== undefined ? (
        <p className="idea-privacy-note" aria-live="polite">
          {unlimitedAttempts
            ? "Tienes evaluaciones ilimitadas. Hasta Jappy necesita una ventaja."
            : getUsageMessage(remainingAttempts, quotaKind)}
        </p>
      ) : null}
    </form>
  );
}

function SubmitButtonDecoration({ showRays = false }: { showRays?: boolean }) {
  return (
    <>
      <svg
        className="submit-arrow"
        viewBox="0 0 28 18"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M2 9h21m-7-7 7 7-7 7" />
      </svg>
      {showRays ? (
        <>
          <span
            className="submit-ray-cluster submit-ray-cluster-start"
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
          </span>
          <span
            className="submit-ray-cluster submit-ray-cluster-end"
            aria-hidden="true"
          >
            <span />
            <span />
            <span />
          </span>
        </>
      ) : null}
    </>
  );
}

function getUsageMessage(
  remainingAttempts: number,
  quotaKind: "anonymous" | "account",
): string {
  if (quotaKind === "account") {
    if (remainingAttempts === 0)
      return "Has agotado las 11 evaluaciones disponibles hoy en Iluminado.";
    return `Te quedan ${remainingAttempts} de 11 evaluaciones disponibles hoy en Iluminado.`;
  }
  if (remainingAttempts === 0)
    return "Has agotado tus tres evaluaciones gratuitas en este navegador. Consulta los planes para continuar.";
  return `Te quedan ${remainingAttempts} de 3 evaluaciones gratuitas en este navegador.`;
}
