import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Roast } from "./roast";
import { RoastPageHero } from "./roast-page-hero";
import { RoastSwingProvider } from "./roast-swing-context";

const ROAST_INPUT_LABEL = /tu insulto/i;
const SUBMIT_ROAST_LABEL = /enviar insulto/i;
const ROAST_PLAN_CALLOUT_HEADING = /te has quedado con ganas/i;
const FIRST_SAMPLE_ROAST =
  "Quiero una app que haga mi trabajo mientras duermo.";
const SUBMITTED_ROAST = "Una app que cobra por mis ideas";
const SERVER_ROAST_REPLY = "Respuesta del servidor.";
const ROAST_REPLY_UNAVAILABLE_CODE = "ROAST_REPLY_UNAVAILABLE";
const TYPING_STATUS = /grumphya está escribiendo/i;
const ROAST_HEADING_NAME = "Descárgate a gusto";
const ISOTYPE_SRC = "/assets/grumphya/mascot-isotype.svg";
const ROAST_THREAD_SELECTOR = ".roast-thread";
const ROAST_GLOVE_SELECTOR = ".roast-glove";
const USED_GLOVE_SELECTOR = ".roast-glove-used";
const ROAST_HERO_IMAGE_SELECTOR = ".roast-hero-image";
const SWING_CLASS = "roast-hero-image-swing";
const FREE_QUOTA_LABEL = "1 de 3 envíos gratuitos restantes";
const FALTON_QUOTA_LABEL = "8 de 11 envíos disponibles hoy";
const DEMO_FOOTNOTE = /los intercambios iniciales son ejemplos/i;
const RANKING_SKELETON_ROW_SELECTOR = ".roast-ranking-skeleton-row";

const mocks = vi.hoisted(() => ({
  session: {
    isAuthenticated: false as boolean | null,
    accountAttempts: null as {
      ideas: number;
      roasts: number;
      ideasPlanActive: boolean;
      roastsPlanActive: boolean;
      roastMessagesSent?: number;
      isAdmin?: boolean;
    } | null,
    refresh: vi.fn(async () => null),
  },
  usage: {
    usage: {
      ideas: { limit: 3 as const, used: 0, remaining: 3 },
      roasts: { limit: 3 as const, used: 0, remaining: 3 },
    } as {
      ideas: { limit: 3; used: number; remaining: number };
      roasts: { limit: 3; used: number; remaining: number };
    } | null,
    refresh: vi.fn(),
  },
  getRoastRanking: vi.fn(
    async () => [] as Array<{ username: string; roastMessagesSent: number }>,
  ),
  checkEmailVerification: vi.fn(async () => false),
}));

vi.mock("../../infrastructure/auth/use-session-status", () => ({
  useSessionStatus: () => mocks.session,
}));
vi.mock("../../shared/hooks/use-anonymous-usage", () => ({
  useAnonymousUsage: () => mocks.usage,
}));
vi.mock("../../infrastructure/auth/session", () => ({
  authenticatedFetch: vi.fn(),
  getAccessToken: vi.fn(async () => null),
}));
vi.mock("./services/get-roast-ranking", () => ({
  getRoastRanking: mocks.getRoastRanking,
}));
vi.mock("../../shared/hooks/use-pending-email-verification", () => ({
  usePendingEmailVerification: () => ({
    isPending: false,
    check: mocks.checkEmailVerification,
  }),
}));

// Mirrors the page: the eager hero and the workspace share one swing state.
function renderRoast() {
  return render(
    <RoastSwingProvider>
      <RoastPageHero />
      <Roast />
    </RoastSwingProvider>,
  );
}

describe("Roast", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    mocks.getRoastRanking.mockResolvedValue([]);
    mocks.checkEmailVerification.mockReset().mockResolvedValue(false);
    mocks.session.isAuthenticated = false;
    mocks.session.accountAttempts = null;
    mocks.session.refresh.mockResolvedValue(null);
    mocks.usage.usage = {
      ideas: { limit: 3, used: 0, remaining: 3 },
      roasts: { limit: 3, used: 0, remaining: 3 },
    };
  });

  it("shows the Faltón daily quota for a signed-in user", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 8,
      ideasPlanActive: false,
      roastsPlanActive: true,
    };

    renderRoast();

    expect(
      screen.getByLabelText("8 de 11 envíos disponibles hoy"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).not.toBeInTheDocument();
  });

  it("shows unlimited roast access for the admin account", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: Number.POSITIVE_INFINITY,
      roasts: Number.POSITIVE_INFINITY,
      ideasPlanActive: true,
      roastsPlanActive: true,
      isAdmin: true,
    };
    renderRoast();
    expect(screen.getByLabelText("Envíos ilimitados")).toBeInTheDocument();
    expect(screen.getByText(/tienes envíos ilimitados/i)).toBeInTheDocument();
    expect(screen.queryByText(/de Infinity/i)).not.toBeInTheDocument();
  });

  it("keeps the callout in place while the signed-in account's plan is still loading", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = null;

    renderRoast();

    expect(
      screen.getByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).toBeInTheDocument();
  });

  it("hides the callout once the signed-in account confirms an active roast plan", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 8,
      ideasPlanActive: false,
      roastsPlanActive: true,
    };

    renderRoast();

    expect(
      screen.queryByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).not.toBeInTheDocument();
  });

  it("disables roast submission when the signed-in user's daily quota is empty", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 11,
      roasts: 0,
      ideasPlanActive: true,
      roastsPlanActive: true,
    };

    renderRoast();

    expect(
      screen.getByLabelText("0 de 11 envíos disponibles hoy"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).not.toBeInTheDocument();
  });

  it("shows the shared daily quota dialog when Faltón rejects an exhausted roast", async () => {
    const user = userEvent.setup();
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 1,
      ideasPlanActive: false,
      roastsPlanActive: true,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              code: "PLAN_QUOTA_EXHAUSTED",
              scope: "roasts",
            }),
            {
              status: 429,
              headers: { "Content-Type": "application/json" },
            },
          ),
      ),
    );
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    const quotaDialog = await screen.findByRole("dialog", {
      name: /se acabaron los intentos/i,
    });
    expect(quotaDialog).toHaveTextContent(/11 envíos de hoy en faltón/i);
    expect(quotaDialog).toHaveTextContent(/vuelve mañana/i);
    await waitFor(() => {
      expect(mocks.usage.refresh).toHaveBeenCalledOnce();
      expect(mocks.session.refresh).toHaveBeenCalledOnce();
    });
    expect(screen.queryByText(SUBMITTED_ROAST)).not.toBeInTheDocument();
  });

  it("keeps three free roasts for an authenticated user with only Iluminado", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 7,
      roasts: 0,
      ideasPlanActive: true,
      roastsPlanActive: false,
    };

    renderRoast();

    expect(
      screen.getByLabelText("3 de 3 envíos gratuitos restantes"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toBeEnabled();
    expect(
      screen.getByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).toBeInTheDocument();
  });

  it("keeps the independent lifetime quota for anonymous roast users", () => {
    mocks.session.isAuthenticated = false;
    mocks.usage.usage = {
      ideas: { limit: 3, used: 0, remaining: 3 },
      roasts: { limit: 3, used: 2, remaining: 1 },
    };

    renderRoast();

    expect(
      screen.getByLabelText("1 de 3 envíos gratuitos restantes"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toBeEnabled();
    expect(
      screen.getByRole("heading", { name: ROAST_PLAN_CALLOUT_HEADING }),
    ).toBeInTheDocument();
    expect(screen.queryByText(FIRST_SAMPLE_ROAST)).not.toBeInTheDocument();
  });

  it("hides demo exchanges for a Faltón user with roast history from the ranking counter", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 11,
      ideasPlanActive: false,
      roastsPlanActive: true,
      roastMessagesSent: 2,
    };

    renderRoast();

    expect(screen.queryByText(FIRST_SAMPLE_ROAST)).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("11 de 11 envíos disponibles hoy"),
    ).toBeInTheDocument();
  });

  it("clarifies that only the opening exchanges are examples", () => {
    renderRoast();

    expect(screen.getByText(/conversaciones de ejemplo/i)).toBeVisible();
    expect(
      screen.queryByText(/vista de demostración/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /los intercambios iniciales son ejemplos\. grumphya tratará tus mensajes con el debido respeto/i,
      ),
    ).toBeInTheDocument();
  });

  it("hides demo exchanges when a Faltón user already used the anonymous quota", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 11,
      ideasPlanActive: false,
      roastsPlanActive: true,
      roastMessagesSent: 0,
    };
    mocks.usage.usage = {
      ideas: { limit: 3, used: 0, remaining: 3 },
      roasts: { limit: 3, used: 1, remaining: 2 },
    };

    renderRoast();

    expect(screen.queryByText(FIRST_SAMPLE_ROAST)).not.toBeInTheDocument();
  });

  it("replaces the demo with the user's submitted exchange and reveals it in the page", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ reply: SERVER_ROAST_REPLY }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
    const { container } = renderRoast();
    const thread = container.querySelector(ROAST_THREAD_SELECTOR);
    if (!thread) throw new Error("Roast thread was not rendered");
    expect(scrollIntoView).not.toHaveBeenCalled();

    expect(screen.getByText(FIRST_SAMPLE_ROAST)).toBeInTheDocument();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    await waitFor(() => {
      expect(screen.queryByText(FIRST_SAMPLE_ROAST)).not.toBeInTheDocument();
    });
    expect(screen.getByText(SUBMITTED_ROAST)).toBeInTheDocument();
    expect(screen.getByText(SERVER_ROAST_REPLY)).toBeInTheDocument();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
    expect(fetchMock).toHaveBeenCalledOnce();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("shows the reply failure dialog and keeps the draft for retry", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        {
          code: ROAST_REPLY_UNAVAILABLE_CODE,
          message: "La respuesta de roast no está disponible.",
        },
        { status: 503 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderRoast();
    const input = screen.getByRole("textbox", { name: ROAST_INPUT_LABEL });
    await user.type(input, SUBMITTED_ROAST);
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    const dialog = await screen.findByRole("dialog", {
      name: "Se nos ha derramado el café",
    });
    expect(dialog).toHaveTextContent(/no se te ha descontado el envío/i);
    expect(input).toHaveValue(SUBMITTED_ROAST);
    expect(screen.queryByText(SUBMITTED_ROAST)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledOnce();

    await user.click(
      screen.getByRole("button", { name: "Seguir intentándolo" }),
    );
    expect(dialog).not.toBeVisible();
    expect(
      screen.queryByRole("dialog", { name: "Se nos ha derramado el café" }),
    ).not.toBeInTheDocument();
    expect(input).toHaveValue(SUBMITTED_ROAST);
  });

  it("opens the email verification modal without sending a pending user's roast", async () => {
    mocks.checkEmailVerification.mockResolvedValue(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    expect(
      await screen.findByRole("dialog", {
        name: "Por seguridad tienes que confirmar tu correo",
      }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads and displays the roast ranking", async () => {
    mocks.getRoastRanking.mockResolvedValue([
      { username: "GrumpyWinner", roastMessagesSent: 30 },
      { username: "TeaSpiller", roastMessagesSent: 21 },
    ]);

    const { container } = renderRoast();

    await waitFor(() => {
      expect(screen.getByText("GrumpyWinner")).toBeInTheDocument();
    });
    expect(screen.getByText("TeaSpiller")).toBeInTheDocument();
    const sidebar = container.querySelector(".roast-sidebar");
    expect(sidebar).toContainElement(
      screen.getByRole("region", { name: /faltón máximo/i }),
    );
    const layout = container.querySelector(".roast-layout");
    const callout = screen.getByRole("complementary");
    expect(layout).toContainElement(callout);
    expect(sidebar).not.toContainElement(callout);
  });

  it("renders the demo exchanges and their footnote on the first paint", () => {
    const { container } = renderRoast();

    expect(screen.getByText(FIRST_SAMPLE_ROAST)).toBeInTheDocument();
    expect(screen.getByText(DEMO_FOOTNOTE)).toBeInTheDocument();
    expect(
      container.querySelector(RANKING_SKELETON_ROW_SELECTOR),
    ).not.toBeNull();
  });

  it("shows the user's message and a typing bubble while the reply is pending", async () => {
    const user = userEvent.setup();
    let resolveReply: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveReply = resolve;
          }),
      ),
    );
    const { container } = renderRoast();
    const thread = container.querySelector(ROAST_THREAD_SELECTOR);
    if (!thread) throw new Error("Roast thread was not rendered");

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    expect(thread).toHaveTextContent(SUBMITTED_ROAST);
    expect(
      screen.getByRole("status", { name: TYPING_STATUS }),
    ).toBeInTheDocument();

    resolveReply(
      new Response(JSON.stringify({ reply: SERVER_ROAST_REPLY }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    expect(await screen.findByText(SERVER_ROAST_REPLY)).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: TYPING_STATUS }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(FIRST_SAMPLE_ROAST)).not.toBeInTheDocument();
    expect(thread.querySelectorAll(".roast-exchange")).toHaveLength(1);
  });

  it("removes the pending pair when the reply fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            code: ROAST_REPLY_UNAVAILABLE_CODE,
            message: "La respuesta de roast no está disponible.",
          },
          { status: 503 },
        ),
      ),
    );
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    await screen.findByRole("dialog", { name: "Se nos ha derramado el café" });
    expect(
      screen.queryByRole("status", { name: TYPING_STATUS }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(SUBMITTED_ROAST)).not.toBeInTheDocument();
  });

  it("shows one glove per free roast, with the used ones faded", () => {
    mocks.usage.usage = {
      ideas: { limit: 3, used: 0, remaining: 3 },
      roasts: { limit: 3, used: 2, remaining: 1 },
    };
    const { container } = renderRoast();

    const quota = screen.getByLabelText(FREE_QUOTA_LABEL);
    expect(quota.querySelectorAll(ROAST_GLOVE_SELECTOR)).toHaveLength(3);
    expect(quota.querySelectorAll(USED_GLOVE_SELECTOR)).toHaveLength(2);
    expect(container.querySelector(".demo-counter")).toBeNull();
  });

  it("shows a compact count instead of gloves for the Faltón quota", () => {
    mocks.session.isAuthenticated = true;
    mocks.session.accountAttempts = {
      ideas: 0,
      roasts: 8,
      ideasPlanActive: false,
      roastsPlanActive: true,
    };
    renderRoast();

    const quota = screen.getByLabelText(FALTON_QUOTA_LABEL);
    expect(quota).toHaveTextContent("8 / 11");
    expect(quota.querySelectorAll(ROAST_GLOVE_SELECTOR)).toHaveLength(0);
  });

  it("renders the Grumphya avatar in replies with the isotype image", async () => {
    const { container } = renderRoast();

    const avatars = container.querySelectorAll(".creature-avatar");
    expect(avatars.length).toBeGreaterThan(0);
    avatars.forEach((avatar) => {
      expect(avatar).toHaveAttribute("src", ISOTYPE_SRC);
      expect(avatar).toHaveAttribute("alt", "");
      expect(avatar).toHaveAttribute("aria-hidden", "true");
    });
  });

  it("renders a single page heading with the decorative roast mascot", () => {
    const { container } = renderRoast();

    expect(
      screen.getByRole("heading", { level: 1, name: ROAST_HEADING_NAME }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const mascot = container.querySelector(ROAST_HERO_IMAGE_SELECTOR);
    expect(mascot).toHaveAttribute("alt", "");
    expect(mascot).toHaveAttribute("fetchpriority", "high");
    expect(mascot).not.toHaveAttribute("loading", "lazy");
    expect(mascot?.getAttribute("srcset")).toContain(
      "/assets/grumphya/descargate-boxing-bag-480.webp 480w",
    );
  });

  it("starts the mascot swing each time the user sends a roast", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ reply: SERVER_ROAST_REPLY }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    const { container } = renderRoast();
    expect(container.querySelector(ROAST_HERO_IMAGE_SELECTOR)).not.toHaveClass(
      SWING_CLASS,
    );

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    await screen.findByText(SERVER_ROAST_REPLY);
    expect(container.querySelector(ROAST_HERO_IMAGE_SELECTOR)).toHaveClass(
      SWING_CLASS,
    );
  });

  it("removes the pending pair and restores the draft when the anonymous quota rejects the roast", async () => {
    const user = userEvent.setup();
    let resolveRejection: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveRejection = resolve;
          }),
      ),
    );
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));
    expect(
      screen.getByRole("status", { name: TYPING_STATUS }),
    ).toBeInTheDocument();

    resolveRejection(
      Response.json(
        { code: "PLAN_QUOTA_EXHAUSTED", scope: "roasts" },
        { status: 429 },
      ),
    );

    expect(
      await screen.findByRole("dialog", { name: /se acabaron los intentos/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: TYPING_STATUS }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(SUBMITTED_ROAST)).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toHaveValue(SUBMITTED_ROAST);
  });

  it("removes the pending pair and keeps the draft with an error when the network fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("network down")),
    );
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: TYPING_STATUS }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(SUBMITTED_ROAST)).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
    ).toHaveValue(SUBMITTED_ROAST);
  });

  it("closes the email verification dialog opened by a pending account", async () => {
    const user = userEvent.setup();
    mocks.checkEmailVerification.mockResolvedValueOnce(true);
    renderRoast();

    await user.type(
      screen.getByRole("textbox", { name: ROAST_INPUT_LABEL }),
      SUBMITTED_ROAST,
    );
    await user.click(screen.getByRole("button", { name: SUBMIT_ROAST_LABEL }));
    await user.click(
      await screen.findByRole("button", { name: "Cerrar aviso" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Cerrar aviso" }),
      ).not.toBeInTheDocument(),
    );
    expect(mocks.checkEmailVerification).toHaveBeenCalledOnce();
  });
});
