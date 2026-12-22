import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { Pricing } from "./pricing";
import { ABUSE_CHALLENGE_NOTICE } from "../../shared/constants/abuse-challenge.constants";
import { useSessionStatus } from "../../infrastructure/auth/use-session-status";
import * as abuseChallenge from "../../shared/utils/abuse-challenge";
import * as anonymousAnalytics from "../../shared/utils/anonymous-analytics";

vi.mock("../../infrastructure/auth/use-session-status", () => ({
  useSessionStatus: vi.fn(),
}));

const LOCATION_DESCRIPTOR = Object.getOwnPropertyDescriptor(window, "location");
const mockedUseSessionStatus = vi.mocked(useSessionStatus);

afterEach(() => {
  vi.unstubAllGlobals();
  mockedUseSessionStatus.mockReset();
  if (LOCATION_DESCRIPTOR)
    Object.defineProperty(window, "location", LOCATION_DESCRIPTOR);
});

beforeEach(() => {
  mockedUseSessionStatus.mockReturnValue({
    isAuthenticated: false,
    accountAttempts: null,
    avatarUrl: null,
    isSigningOut: false,
    refresh: vi.fn(async () => null),
    signOut: vi.fn(),
  });
});

function jsonResponse(body: unknown, status = 201): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Pricing registration intent", () => {
  it("shows the current monthly price for Iluminado", () => {
    render(<Pricing />);

    const iluminadoCard = screen
      .getByRole("heading", { name: "Iluminado" })
      .closest("article");

    expect(iluminadoCard).toHaveTextContent(/3 €\s*\/ mes/u);
  });

  it("opens the UltraChachi lesson as a modal dialog", async () => {
    const user = userEvent.setup();
    render(<Pricing />);

    const ultraButton = screen.getByRole("button", {
      name: "Elegir UltraChachi",
    });
    expect(ultraButton).toHaveAccessibleDescription(
      "* No contratable. Respira.",
    );
    await user.click(ultraButton);

    expect(ultraButton).toHaveClass("primary-submit-button", "standard-button");
    expect(ultraButton).toHaveAttribute("aria-haspopup", "dialog");
    const dialog = await screen.findByRole("dialog", {
      name: /¿aún estamos así de verde\?/i,
    });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("posts the selected plan then navigates to a clean registration URL", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ status: "created" })),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir iluminado/i }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/registration-intents",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({ plan: "ILUMINADO" }),
      }),
    );
    expect(assign).toHaveBeenCalledWith("/crear-cuenta");
  });

  it("shows the security check and retries a registration intent after a challenge", async () => {
    const user = userEvent.setup();
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    const challenge = { token: "plan-intent-challenge", difficulty: 16 };
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    let resolveProof: (proof: string) => void = () => undefined;
    vi.spyOn(abuseChallenge, "solveAbuseChallenge").mockReturnValue(
      new Promise((resolve) => {
        resolveProof = resolve;
      }),
    );
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ code: "ABUSE_CHALLENGE_REQUIRED", challenge }, 428),
        )
        .mockResolvedValueOnce(jsonResponse({ status: "created" })),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir iluminado/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      /comprobando la solicitud para proteger el servicio/i,
    );
    resolveProof("29");
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/crear-cuenta"));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the user on pricing and shows an error when the intent fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 503)));
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir faltón/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no se ha podido seleccionar el plan/i,
    );
  });

  it.each(["ILUMINADO", "FALTON"] as const)(
    "sends a logged-in user choosing %s to their profile without creating a registration intent",
    async (plan) => {
      const user = userEvent.setup();
      const assign = vi.fn();
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...window.location, assign },
      });
      mockedUseSessionStatus.mockReturnValue({
        isAuthenticated: true,
        accountAttempts: null,
        avatarUrl: null,
        isSigningOut: false,
        refresh: vi.fn(async () => null),
        signOut: vi.fn(),
      });
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      render(<Pricing />);

      await user.click(
        screen.getByRole("button", {
          name: new RegExp(
            `elegir ${plan === "FALTON" ? "faltón" : "iluminado"}`,
            "i",
          ),
        }),
      );

      await waitFor(() => expect(assign).toHaveBeenCalledWith("/perfil"));
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/anonymous-analytics",
        expect.objectContaining({ credentials: "omit" }),
      );
      expect(fetchMock).not.toHaveBeenCalledWith(
        "/api/registration-intents",
        expect.anything(),
      );
    },
  );
});

const PLAN_CARD_NAMES = { ILUMINADO: "Iluminado", FALTON: "Faltón" } as const;
const PREPARING_LABEL = "Preparando…";
const ULTRA_NAME = "Elegir UltraChachi";

function planCard(name: string) {
  const article = screen.getByRole("heading", { name })?.closest("article");
  if (!article) throw new Error(`No card for ${name}`);
  return article;
}

function sessionWith(isAuthenticated: boolean | null) {
  return {
    isAuthenticated,
    accountAttempts: null,
    avatarUrl: null,
    isSigningOut: false,
    refresh: vi.fn(async () => null),
    signOut: vi.fn(),
  };
}

describe("Pricing feedback and session states", () => {
  it("shows the selection error inside the card of the plan that failed", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 503)));
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir faltón/i }));

    const alert = await within(planCard(PLAN_CARD_NAMES.FALTON)).findByRole(
      "alert",
    );
    expect(alert).toHaveTextContent(/no se ha podido seleccionar el plan/i);
    expect(
      within(planCard(PLAN_CARD_NAMES.ILUMINADO)).queryByRole("alert"),
    ).not.toBeInTheDocument();
  });

  it("shows the challenge notice inside the card of the plan that triggered it", async () => {
    const user = userEvent.setup();
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    vi.spyOn(abuseChallenge, "solveAbuseChallenge").mockReturnValue(
      new Promise(() => undefined),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        jsonResponse(
          {
            code: "ABUSE_CHALLENGE_REQUIRED",
            challenge: { token: "t", difficulty: 16 },
          },
          428,
        ),
      ),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir iluminado/i }));

    const status = await within(planCard(PLAN_CARD_NAMES.ILUMINADO)).findByRole(
      "status",
    );
    expect(status).toHaveTextContent(ABUSE_CHALLENGE_NOTICE);
    expect(
      within(planCard(PLAN_CARD_NAMES.FALTON)).queryByRole("status"),
    ).not.toBeInTheDocument();
  });

  it("disables both buttons without blocking the click while the session is still resolving", async () => {
    const user = userEvent.setup();
    mockedUseSessionStatus.mockReturnValue(sessionWith(null));
    render(<Pricing />);

    const iluminadoButton = screen.getByRole("button", {
      name: /elegir iluminado/i,
    });
    expect(iluminadoButton).toBeEnabled();
    expect(
      screen.getByRole("button", { name: /elegir faltón/i }),
    ).toBeEnabled();

    await user.click(iluminadoButton);

    expect(
      screen.getByRole("button", { name: PREPARING_LABEL }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /elegir faltón/i }),
    ).toBeDisabled();
  });

  it("continues the registration flow once the session resolves and records the click once", async () => {
    const user = userEvent.setup();
    const recordSpy = vi
      .spyOn(anonymousAnalytics, "recordAnonymousPlanSelection")
      .mockImplementation(() => undefined);
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 201));
    vi.stubGlobal("fetch", fetchMock);
    mockedUseSessionStatus.mockReturnValue(sessionWith(null));
    const { rerender } = render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir iluminado/i }));
    expect(fetchMock).not.toHaveBeenCalled();

    mockedUseSessionStatus.mockReturnValue(sessionWith(false));
    rerender(<Pricing />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/crear-cuenta"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/registration-intents",
      expect.objectContaining({
        body: JSON.stringify({ plan: "ILUMINADO" }),
      }),
    );
    expect(recordSpy).toHaveBeenCalledTimes(1);
    expect(recordSpy).toHaveBeenCalledWith("ILUMINADO");
  });

  it("sends a user whose session resolves as logged in to the profile", async () => {
    const user = userEvent.setup();
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mockedUseSessionStatus.mockReturnValue(sessionWith(null));
    const { rerender } = render(<Pricing />);

    await user.click(screen.getByRole("button", { name: /elegir faltón/i }));
    mockedUseSessionStatus.mockReturnValue(sessionWith(true));
    rerender(<Pricing />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/perfil"));
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/registration-intents",
      expect.anything(),
    );
  });

  it("places the renewal copy after the plan grid, UltraChachi included", () => {
    const { container } = render(<Pricing />);

    const renewal = container.querySelector(".plan-renewal-copy");
    const ultra = screen.getByRole("button", { name: ULTRA_NAME });
    const iluminado = planCard(PLAN_CARD_NAMES.ILUMINADO);
    const falton = planCard(PLAN_CARD_NAMES.FALTON);
    expect(renewal).not.toBeNull();
    expect(falton.compareDocumentPosition(renewal!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(iluminado.compareDocumentPosition(renewal!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(ultra.compareDocumentPosition(renewal!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});

describe("Pricing plan card structure", () => {
  it("groups the summary and the actions in two blocks inside each card", () => {
    render(<Pricing />);

    for (const name of Object.values(PLAN_CARD_NAMES)) {
      const card = planCard(name);
      const summary = card.querySelector(":scope > .price-card-summary");
      const actions = card.querySelector(":scope > .price-card-actions");
      expect(summary).not.toBeNull();
      expect(actions).not.toBeNull();
      expect(summary!.querySelector("h2")).not.toBeNull();
      expect(summary!.querySelector(".price-value")).not.toBeNull();
      expect(actions!.querySelector("ul")).not.toBeNull();
      expect(actions!.querySelector("button")).not.toBeNull();
      expect(actions!.querySelector(".prototype-stamp")).not.toBeNull();
    }
  });
});

const ILUMINADO_BUTTON_NAME = /elegir iluminado/i;
const FALTON_BUTTON_NAME = /elegir faltón/i;
const REGISTRATION_PATH = "/crear-cuenta";
const PROFILE_PATH = "/perfil";
const REGISTRATION_INTENT_URL = "/api/registration-intents";
const LESSON_CLOSE_NAME = "Cerrar";
const NETWORK_FAILURE_MESSAGE = "Failed to fetch";
const NAVIGATION_SETTLE_MS = 100;
const SELECTION_ERROR_COPY = /no se ha podido seleccionar el plan/i;

describe("Pricing failure, pending and dialog states", () => {
  it("shows the selection error inside the Iluminado card when its intent fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 503)));
    render(<Pricing />);

    await user.click(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    );

    expect(
      await within(planCard(PLAN_CARD_NAMES.ILUMINADO)).findByRole("alert"),
    ).toHaveTextContent(SELECTION_ERROR_COPY);
    expect(
      within(planCard(PLAN_CARD_NAMES.FALTON)).queryByRole("alert"),
    ).not.toBeInTheDocument();
  });

  it("shows the selection error and re-enables both plans when the request throws", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError(NETWORK_FAILURE_MESSAGE)),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: FALTON_BUTTON_NAME }));

    expect(
      await within(planCard(PLAN_CARD_NAMES.FALTON)).findByRole("alert"),
    ).toHaveTextContent(SELECTION_ERROR_COPY);
    expect(assign).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: PREPARING_LABEL }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: FALTON_BUTTON_NAME }),
    ).toBeEnabled();
  });

  it("clears the previous plan error when the user selects another plan", async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({}, 503))
        .mockResolvedValueOnce(jsonResponse({}, 201)),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: FALTON_BUTTON_NAME }));
    await within(planCard(PLAN_CARD_NAMES.FALTON)).findByRole("alert");

    await user.click(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(assign).toHaveBeenCalledWith(REGISTRATION_PATH));
  });

  it("ignores a second selection while the first one is pending and records it once", async () => {
    const user = userEvent.setup();
    const recordSpy = vi
      .spyOn(anonymousAnalytics, "recordAnonymousPlanSelection")
      .mockImplementation(() => undefined);
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 201));
    vi.stubGlobal("fetch", fetchMock);
    mockedUseSessionStatus.mockReturnValue(sessionWith(null));
    const { rerender } = render(<Pricing />);

    await user.click(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    );
    await user.click(screen.getByRole("button", { name: PREPARING_LABEL }));

    expect(recordSpy).toHaveBeenCalledTimes(1);
    expect(recordSpy).toHaveBeenCalledWith("ILUMINADO");

    mockedUseSessionStatus.mockReturnValue(sessionWith(false));
    rerender(<Pricing />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith(REGISTRATION_PATH));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      REGISTRATION_INTENT_URL,
      expect.objectContaining({ body: JSON.stringify({ plan: "ILUMINADO" }) }),
    );
  });

  it("sends a pending selection to the profile when the session resolves as logged in", async () => {
    const user = userEvent.setup();
    const recordSpy = vi
      .spyOn(anonymousAnalytics, "recordAnonymousPlanSelection")
      .mockImplementation(() => undefined);
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mockedUseSessionStatus.mockReturnValue(sessionWith(null));
    const { rerender } = render(<Pricing />);

    await user.click(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    );
    mockedUseSessionStatus.mockReturnValue(sessionWith(true));
    rerender(<Pricing />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith(PROFILE_PATH));
    expect(recordSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalledWith(
      REGISTRATION_INTENT_URL,
      expect.anything(),
    );
  });

  it("closes the UltraChachi lesson from its close button and keeps the trigger available", async () => {
    const user = userEvent.setup();
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: ULTRA_NAME }));
    await screen.findByRole("dialog", { name: /¿aún estamos así de verde\?/i });

    await user.click(screen.getByRole("button", { name: LESSON_CLOSE_NAME }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: ULTRA_NAME })).toBeEnabled();
  });
});

describe("Pricing navigation guards", () => {
  function stubAssign() {
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, assign },
    });
    return assign;
  }

  it("keeps both plans busy once the registration navigation has started", async () => {
    const user = userEvent.setup();
    const assign = stubAssign();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ status: "created" })),
    );
    render(<Pricing />);

    await user.click(screen.getByRole("button", { name: FALTON_BUTTON_NAME }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith(REGISTRATION_PATH));
    for (const name of Object.values(PLAN_CARD_NAMES)) {
      expect(within(planCard(name)).getByRole("button")).toBeDisabled();
    }
  });

  it("does not navigate when the page is left before the registration intent resolves", async () => {
    const user = userEvent.setup();
    const assign = stubAssign();
    vi.spyOn(
      anonymousAnalytics,
      "recordAnonymousPlanSelection",
    ).mockImplementation(() => undefined);
    let resolveIntent: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveIntent = resolve;
          }),
      ),
    );
    const { unmount } = render(<Pricing />);

    await user.click(
      screen.getByRole("button", { name: ILUMINADO_BUTTON_NAME }),
    );
    unmount();
    resolveIntent(jsonResponse({ status: "created" }));

    await new Promise((resolve) => setTimeout(resolve, NAVIGATION_SETTLE_MS));
    expect(fetch).toHaveBeenCalledWith(
      REGISTRATION_INTENT_URL,
      expect.anything(),
    );
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("Pricing before hydration", () => {
  it("renders both plan buttons disabled in the prerendered markup", () => {
    const markup = renderToString(<Pricing />);
    const container = document.createElement("div");
    container.innerHTML = markup;

    const planButtons = [...container.querySelectorAll("article button")];
    expect(planButtons).toHaveLength(3);
    for (const button of planButtons) {
      expect(button).toBeDisabled();
    }
    expect(container.querySelector(".ultra-card button")).toBeDisabled();
  });
});
