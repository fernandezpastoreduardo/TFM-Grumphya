import type { PlanFeedback, PricingPlanOffer } from "../pricing.models";
import {
  PLAN_SIMULATION_STAMP,
  PRICING_BUTTON_TEXT,
} from "../pricing.constants";

const FEEDBACK_CLASS_NAME = "price-card-feedback";

function PlanFeedbackMessage({ feedback }: { feedback: PlanFeedback }) {
  if (feedback.kind === "error") {
    return (
      <p className={`registration-error ${FEEDBACK_CLASS_NAME}`} role="alert">
        {feedback.message}
      </p>
    );
  }
  return (
    <p className={`registration-status ${FEEDBACK_CLASS_NAME}`} role="status">
      {feedback.message}
    </p>
  );
}

export function PricingPlanCard({
  offer,
  isPreparing,
  isDisabled,
  feedback,
  onSelect,
}: {
  offer: PricingPlanOffer;
  isPreparing: boolean;
  isDisabled: boolean;
  feedback: PlanFeedback | null;
  onSelect: () => void;
}) {
  return (
    <article className={`price-card ${offer.cardModifierClass}`}>
      <div className="price-card-summary">
        <span className="plan-tag">{offer.tag}</span>
        <h2>{offer.name}</h2>
        <p className="price-value">
          {offer.price.amount}
          <small> {offer.price.period}</small>
        </p>
        <p className="plan-description">{offer.description}</p>
      </div>
      <div className="price-card-actions">
        <ul>
          {offer.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
        <button
          className="primary-submit-button standard-button"
          type="button"
          disabled={isDisabled}
          onClick={onSelect}
        >
          {isPreparing ? PRICING_BUTTON_TEXT.PREPARING : offer.selectLabel}
        </button>
        {feedback ? <PlanFeedbackMessage feedback={feedback} /> : null}
        <p className="prototype-stamp">{PLAN_SIMULATION_STAMP}</p>
      </div>
    </article>
  );
}
