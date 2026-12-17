import type { PricingPlanOffer, UltraChachiOffer } from "./pricing.models";

export const PRICING_PLANS: readonly PricingPlanOffer[] = [
  {
    plan: "ILUMINADO",
    cardModifierClass: "price-card-illuminated",
    tag: "Para evaluar ideas",
    name: "Iluminado",
    price: { amount: "3 €", period: "/ mes" },
    description:
      "Once oportunidades al día para poner tu idea a prueba. Sí, once.",
    features: [
      "11 evaluaciones al día",
      'Modo suave o modo "dame lo peor"',
      "Historial de tus ideas",
    ],
    selectLabel: "Elegir Iluminado",
  },
  {
    plan: "FALTON",
    cardModifierClass: "price-card-roast",
    tag: "Para quien no se calla",
    name: "Faltón",
    price: { amount: "1 €", period: "/ mes" },
    description:
      "Once respuestas diarias para desahogarte con la única IA que no te va a bloquear.",
    features: [
      "11 envíos de roast al día",
      "Acceso a respuestas ampliadas",
      'Ranking "Heckler del día" previsto',
    ],
    selectLabel: "Elegir Faltón",
  },
];

export const ULTRA_CHACHI_OFFER: UltraChachiOffer = {
  eyebrow: "La oferta sospechosamente buena",
  name: "UltraChachi",
  sticker: "NO TAN RÁPIDO",
  price: "10 €",
  priceNote: "por todo para siempre*",
  action: "Pulsar para descubrir la trampa",
  note: "* No contratable. Respira.",
};
