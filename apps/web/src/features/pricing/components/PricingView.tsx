import { lazy, Suspense, useState } from "react";
import type { PlanFeedback, PricingPlan } from "../pricing.models";
import { PLAN_RENEWAL_COPY } from "../pricing.constants";
import { PRICING_PLANS } from "../pricing-plans.constants";
import { PricingPlanCard } from "./PricingPlanCard";
import { PricingUltraCard } from "./PricingUltraCard";

const PricingLessonDialog = lazy(() =>
  import("./PricingLessonDialog").then((module) => ({
    default: module.PricingLessonDialog,
  })),
);

export function PricingView({
  preparingPlan,
  isInteractive,
  feedback,
  onSelectPlan,
}: {
  preparingPlan: PricingPlan | null;
  isInteractive: boolean;
  feedback: PlanFeedback | null;
  onSelectPlan: (plan: PricingPlan) => void;
}) {
  const [showLesson, setShowLesson] = useState(false);
  const isBusy = preparingPlan !== null || !isInteractive;

  return (
    <>
      <div className="pricing-grid">
        {PRICING_PLANS.map((offer) => (
          <PricingPlanCard
            key={offer.plan}
            offer={offer}
            isPreparing={preparingPlan === offer.plan}
            isDisabled={isBusy}
            feedback={feedback?.plan === offer.plan ? feedback : null}
            onSelect={() => onSelectPlan(offer.plan)}
          />
        ))}
        <PricingUltraCard
          isInteractive={isInteractive}
          onOpen={() => setShowLesson(true)}
        />
      </div>
      <p className="plan-renewal-copy">{PLAN_RENEWAL_COPY}</p>
      {showLesson ? (
        <Suspense fallback={null}>
          <PricingLessonDialog onClose={() => setShowLesson(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
