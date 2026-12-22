import { useId } from "react";
import { ULTRA_CHACHI_OFFER } from "../pricing-plans.constants";

export function PricingUltraCard({
  isInteractive,
  onOpen,
}: {
  isInteractive: boolean;
  onOpen: () => void;
}) {
  const noteId = useId();

  return (
    <article className="price-card ultra-card">
      <div className="price-card-summary">
        <span className="plan-tag">{ULTRA_CHACHI_OFFER.eyebrow}</span>
        <div className="ultra-title-row">
          <h2>{ULTRA_CHACHI_OFFER.name}</h2>
          <span className="ultra-sticker" aria-hidden="true">
            {ULTRA_CHACHI_OFFER.sticker}
          </span>
        </div>
        <p className="price-value">
          {ULTRA_CHACHI_OFFER.price}
          <small> {ULTRA_CHACHI_OFFER.priceNote}</small>
        </p>
      </div>
      <div className="price-card-actions">
        <button
          className="primary-submit-button standard-button"
          type="button"
          aria-haspopup="dialog"
          aria-describedby={noteId}
          disabled={!isInteractive}
          onClick={onOpen}
        >
          {ULTRA_CHACHI_OFFER.selectLabel}
        </button>
        <p className="prototype-stamp" id={noteId}>
          {ULTRA_CHACHI_OFFER.note}
        </p>
      </div>
    </article>
  );
}
