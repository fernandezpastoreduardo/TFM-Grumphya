import { useEffect, useRef, useState } from "react";
import { useSessionStatus } from "../../infrastructure/auth/use-session-status";
import { recordAnonymousPlanSelection } from "../../shared/utils/anonymous-analytics";
import { ABUSE_CHALLENGE_NOTICE } from "../../shared/constants/abuse-challenge.constants";
import { PricingView } from "./components/PricingView";
import { PLAN_SELECTION_ERROR, PRICING_ROUTES } from "./pricing.constants";
import type { PlanFeedback, PricingPlan } from "./pricing.models";
import { createRegistrationIntent } from "./pricing.service";
import "./pricing.scss";

function errorFeedback(plan: PricingPlan): PlanFeedback {
  return { plan, kind: "error", message: PLAN_SELECTION_ERROR };
}

function challengeFeedback(plan: PricingPlan): PlanFeedback {
  return { plan, kind: "challenge", message: ABUSE_CHALLENGE_NOTICE };
}

export function Pricing() {
  const session = useSessionStatus();
  // A click made before the session status resolves waits here until it does.
  const [pendingPlan, setPendingPlan] = useState<PricingPlan | null>(null);
  const [selectingPlan, setSelectingPlan] = useState<PricingPlan | null>(null);
  const [feedback, setFeedback] = useState<PlanFeedback | null>(null);
  // Once the browser is leaving for another page, the plans stay busy.
  const [navigatingPlan, setNavigatingPlan] = useState<PricingPlan | null>(
    null,
  );
  // A selection that finishes after the user left the page must not move them.
  const isMountedRef = useRef(false);
  // Prerendered buttons stay disabled until the page can handle a click.
  const [isInteractive, setIsInteractive] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    setIsInteractive(true);
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  function navigateTo(plan: PricingPlan, path: string) {
    if (!isMountedRef.current) return;
    setNavigatingPlan(plan);
    window.location.assign(path);
  }

  async function continueSelection(
    plan: PricingPlan,
    isAuthenticated: boolean,
  ) {
    if (isAuthenticated) {
      navigateTo(plan, PRICING_ROUTES.PROFILE);
      return;
    }
    setSelectingPlan(plan);
    try {
      const registered = await createRegistrationIntent(plan, () =>
        setFeedback(challengeFeedback(plan)),
      );
      if (!registered) {
        setFeedback(errorFeedback(plan));
        return;
      }
      navigateTo(plan, PRICING_ROUTES.REGISTRATION);
    } catch {
      setFeedback(errorFeedback(plan));
    } finally {
      setFeedback((current) =>
        current?.kind === "challenge" ? null : current,
      );
      setSelectingPlan(null);
    }
  }

  useEffect(() => {
    if (pendingPlan === null || session.isAuthenticated === null) return;
    setPendingPlan(null);
    void continueSelection(pendingPlan, session.isAuthenticated);
  }, [pendingPlan, session.isAuthenticated]);

  function selectPlan(plan: PricingPlan) {
    void recordAnonymousPlanSelection(plan);
    setFeedback(null);
    if (session.isAuthenticated === null) {
      setPendingPlan(plan);
      return;
    }
    void continueSelection(plan, session.isAuthenticated);
  }

  return (
    <PricingView
      preparingPlan={pendingPlan ?? selectingPlan ?? navigatingPlan}
      isInteractive={isInteractive}
      feedback={feedback}
      onSelectPlan={selectPlan}
    />
  );
}
