import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Pricing } from "./pricing";
import { PricingCatalogHero, RegistrationPlansHero } from "./pricing-page-hero";
import { useSessionStatus } from "../../infrastructure/auth/use-session-status";

vi.mock("../../infrastructure/auth/use-session-status", () => ({
  useSessionStatus: vi.fn(),
}));

const VISIBLE_COPY = [
  "Para evaluar ideas",
  "Iluminado",
  "3 €",
  "/ mes",
  "Once oportunidades al día para poner tu idea a prueba. Sí, once.",
  "11 evaluaciones al día",
  'Modo suave o modo "dame lo peor"',
  "Historial de tus ideas",
  "Elegir Iluminado",
  "Para quien no se calla",
  "Faltón",
  "1 €",
  "Once respuestas diarias para desahogarte con la única IA que no te va a bloquear.",
  "11 envíos de roast al día",
  "Acceso a respuestas ampliadas",
  'Ranking "Heckler del día" previsto',
  "Elegir Faltón",
  "Contratación simulada · no se procesa ningún pago.",
  "Un mes, sin renovación automática. Si quieres seguir, vuelves a contratar; no tendrás que perseguir un botón de cancelar. Somos gruñones, no una trampa.",
  "La oferta sospechosamente buena",
  "UltraChachi",
  "10 €",
  "por todo para siempre*",
  "Elegir UltraChachi",
  "* No contratable. Respira.",
] as const;

const EXPECTED_STAMP_COUNT = 2;
const STAMP_COPY = "Contratación simulada · no se procesa ningún pago.";

describe("Pricing visible copy", () => {
  it.each(VISIBLE_COPY)("renders the literal copy %s", (copy) => {
    vi.mocked(useSessionStatus).mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    const { container } = render(<Pricing />);

    expect(container.textContent).toContain(copy);
  });

  it("no longer renders the seal on the UltraChachi card", () => {
    vi.mocked(useSessionStatus).mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    const { container } = render(<Pricing />);

    expect(container.textContent).not.toContain("NO TAN RÁPIDO");
  });

  it("renders the stamp under each plan card", () => {
    vi.mocked(useSessionStatus).mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    const { container } = render(<Pricing />);

    const stamps = container.querySelectorAll(
      ".price-card:not(.ultra-card) .prototype-stamp",
    );
    expect(stamps).toHaveLength(EXPECTED_STAMP_COUNT);
    stamps.forEach((stamp) => expect(stamp.textContent).toBe(STAMP_COPY));
  });

  it.each([
    [
      "catalogue",
      PricingCatalogHero,
      [
        "Once usos. Sí, once.",
        "Elige qué quieres poner a prueba. La compra todavía es una simulación: aquí no se mueve dinero.",
      ],
    ],
    [
      "registration",
      RegistrationPlansHero,
      [
        "Para crear tu cuenta, primero elige un plan",
        "Selecciona Iluminado o Faltón para continuar con el alta. La contratación de esta versión es simulada: aquí no se mueve dinero.",
      ],
    ],
  ])("renders the %s hero title and intro copy", (_name, Hero, copy) => {
    const { container } = render(<Hero />);

    for (const literal of copy) {
      expect(container.textContent).toContain(literal);
    }
  });
});
