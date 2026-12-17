import { useId } from "react";
import { ULTRA_CHACHI_OFFER } from "../pricing-plans.constants";

export function PricingUltraCard({
  isInteractive,
  onOpen,
}: {
  isInteractive: boolean;
  onOpen: () => void;
}) {
  const titleId = useId();
  const actionId = useId();

  return (
    <button
      className="ultra-card"
      type="button"
      aria-labelledby={titleId}
      aria-describedby={actionId}
      disabled={!isInteractive}
      onClick={onOpen}
    >
      <span className="eyebrow">{ULTRA_CHACHI_OFFER.eyebrow}</span>
      <span className="ultra-title-row">
        <strong id={titleId}>{ULTRA_CHACHI_OFFER.name}</strong>
        <span className="ultra-sticker" aria-hidden="true">
          {ULTRA_CHACHI_OFFER.sticker}
        </span>
      </span>
      <span className="ultra-price">
        {ULTRA_CHACHI_OFFER.price} <small>{ULTRA_CHACHI_OFFER.priceNote}</small>
      </span>
      <span className="ultra-action" id={actionId}>
        {ULTRA_CHACHI_OFFER.action}
      </span>
      <small className="ultra-note">{ULTRA_CHACHI_OFFER.note}</small>
    </button>
  );
}
