export type PricingPlan = "ILUMINADO" | "FALTON";

export type PlanPrice = { amount: string; period: string };

export type PricingPlanOffer = {
  plan: PricingPlan;
  cardModifierClass: string;
  tag: string;
  name: string;
  price: PlanPrice;
  description: string;
  features: readonly string[];
  selectLabel: string;
};

export type UltraChachiOffer = {
  eyebrow: string;
  name: string;
  sticker: string;
  price: string;
  priceNote: string;
  selectLabel: string;
  note: string;
};

export type PlanFeedbackKind = "error" | "challenge";

export type PlanFeedback = {
  plan: PricingPlan;
  kind: PlanFeedbackKind;
  message: string;
};
