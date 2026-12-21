import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Contact } from "./contact";
import { useSessionStatus } from "../../infrastructure/auth/use-session-status";
import { authenticatedFetch } from "../../infrastructure/auth/session";

const emailVerification = vi.hoisted(() => ({
  check: vi.fn(async () => false),
}));

vi.mock("../../shared/hooks/use-pending-email-verification", () => ({
  usePendingEmailVerification: () => ({
    isPending: false,
    check: emailVerification.check,
  }),
}));

vi.mock("../../infrastructure/auth/use-session-status", () => ({
  useSessionStatus: vi.fn(),
}));

vi.mock("../../infrastructure/auth/session", () => ({
  authenticatedFetch: vi.fn(),
}));

const mockedUseSessionStatus = vi.mocked(useSessionStatus);
const mockedAuthenticatedFetch = vi.mocked(authenticatedFetch);

const SHARED_SUBMIT_CLASS = "primary-submit-button";
const SKELETON_SELECTOR = ".contact-skeleton .loading-skeleton-content";
const VERIFICATION_DIALOG_NAME = "Por seguridad tienes que confirmar tu correo";
const VERIFICATION_ACTION_NAME = "Entendido";
const VERIFICATION_CLOSE_BUTTON_NAME = "Cerrar aviso";

function contactResponse(confirmation = "sent"): Response {
  return new Response(
    JSON.stringify({
      status: "saved",
      confirmation,
      retryAllowed: confirmation === "pending" || confirmation === "failed",
      reference: "20000000-0000-4000-8000-000000000001",
      createdAt: "2026-10-20T10:00:00.000Z",
    }),
    { status: 201, headers: { "Content-Type": "application/json" } },
  );
}

beforeEach(() => {
  emailVerification.check.mockReset().mockResolvedValue(false);
  mockedUseSessionStatus.mockReturnValue({
    isAuthenticated: true,
    accountAttempts: null,
    avatarUrl: null,
    isSigningOut: false,
    refresh: vi.fn(async () => null),
    signOut: vi.fn(),
  });
});

afterEach(() => {
  mockedUseSessionStatus.mockReset();
  mockedAuthenticatedFetch.mockReset();
});

describe("Contact", () => {
  it("does not submit a contact message while email verification is pending", async () => {
    emailVerification.check.mockResolvedValue(true);
    const user = userEvent.setup();
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta",
    );
    await user.type(
      screen.getByRole("textbox", { name: /mensaje/i }),
      "Necesito ayuda con mi cuenta.",
    );
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));

    expect(
      await screen.findByRole("dialog", {
        name: "Por seguridad tienes que confirmar tu correo",
      }),
    ).toBeInTheDocument();
    expect(mockedAuthenticatedFetch).not.toHaveBeenCalled();
  });

  it("shows the verification notice for a pending visitor using the contact demo", async () => {
    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    emailVerification.check.mockResolvedValue(true);
    const user = userEvent.setup();
    render(<Contact />);

    await user.click(screen.getByRole("textbox", { name: "Nombre" }));

    expect(
      await screen.findByRole("dialog", {
        name: "Por seguridad tienes que confirmar tu correo",
      }),
    ).toBeInTheDocument();
    expect(mockedAuthenticatedFetch).not.toHaveBeenCalled();
  });

  it("renders the contact layout skeleton immediately while session status is unresolved", () => {
    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: null,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    const { container } = render(<Contact />);

    const skeleton = container.querySelector(
      ".contact-skeleton .loading-skeleton-content",
    );
    expect(skeleton).toBeVisible();
    expect(skeleton?.querySelectorAll(".contact-skeleton-field")).toHaveLength(
      3,
    );
    expect(skeleton?.querySelector(".skeleton-contact-stamp")).toBeNull();
  });

  it("replaces the skeleton with the signed-in form once the session resolves", () => {
    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: null,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    const { container, rerender } = render(<Contact />);

    expect(container.querySelector(SKELETON_SELECTOR)).not.toBeNull();
    expect(
      screen.queryByRole("textbox", { name: /asunto/i }),
    ).not.toBeInTheDocument();

    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: true,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    rerender(<Contact />);

    expect(container.querySelector(SKELETON_SELECTOR)).toBeNull();
    expect(screen.getByRole("textbox", { name: /asunto/i })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Nombre" })).toBeNull();
  });

  it("shows an authenticated contact form instead of the anonymous joke", () => {
    render(<Contact />);

    expect(
      screen.getByRole("heading", { name: /cuéntanos qué necesitas/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/a nadie le importa lo que tengas que decir/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/vista de demostración/i),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /asunto/i })).toBeVisible();
    expect(screen.getByRole("textbox", { name: /mensaje/i })).toBeVisible();
    expect(
      screen.getByText(/mensaje queda guardado junto a tu cuenta/i),
    ).toBeVisible();
    expect(screen.getByText(/plazo de borrado definido/i)).toBeVisible();
  });

  it("renders the contact submit button with the shared primary style", () => {
    render(<Contact />);

    expect(screen.getByRole("button", { name: /enviar/i })).toHaveClass(
      SHARED_SUBMIT_CLASS,
    );
  });

  it("submits the authenticated user's message and confirms it was received", async () => {
    const user = userEvent.setup();
    mockedAuthenticatedFetch.mockResolvedValue(contactResponse());
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta sobre mi cuenta",
    );
    await user.type(
      screen.getByRole("textbox", { name: /mensaje/i }),
      "Necesito ayuda para entender el estado de mi plan.",
    );
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));

    expect(mockedAuthenticatedFetch).toHaveBeenCalledWith(
      "/api/contact-messages",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "Idempotency-Key": expect.any(String),
        }),
        body: JSON.stringify({
          subject: "Consulta sobre mi cuenta",
          message: "Necesito ayuda para entender el estado de mi plan.",
        }),
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /mensaje guardado/i,
    );
  });

  it("shows a useful error and keeps the message when submission fails", async () => {
    const user = userEvent.setup();
    mockedAuthenticatedFetch.mockResolvedValue(
      new Response(null, { status: 503 }),
    );
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta de mi cuenta",
    );
    const message = screen.getByRole("textbox", { name: /mensaje/i });
    await user.type(
      message,
      "Necesito ayuda para entender el estado de mi plan.",
    );
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /no se ha podido registrar/i,
    );
    expect(message).toHaveValue(
      "Necesito ayuda para entender el estado de mi plan.",
    );
  });

  it("retries a saved confirmation without resubmitting the contact message", async () => {
    const user = userEvent.setup();
    mockedAuthenticatedFetch
      .mockResolvedValueOnce(contactResponse("failed"))
      .mockResolvedValueOnce(contactResponse());
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta de mi cuenta",
    );
    await user.type(
      screen.getByRole("textbox", { name: /mensaje/i }),
      "Necesito ayuda para entender el estado de mi plan.",
    );
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));
    await user.click(
      await screen.findByRole("button", { name: /reintentar confirmación/i }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      /hemos enviado un correo/i,
    );
    expect(mockedAuthenticatedFetch).toHaveBeenCalledTimes(2);
    expect(mockedAuthenticatedFetch).toHaveBeenNthCalledWith(
      1,
      "/api/contact-messages",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockedAuthenticatedFetch).toHaveBeenNthCalledWith(
      2,
      "/api/contact-messages/20000000-0000-4000-8000-000000000001/confirmation/retry",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("labels a development email preview without implying delivery", async () => {
    const user = userEvent.setup();
    mockedAuthenticatedFetch.mockResolvedValueOnce(
      contactResponse("previewed"),
    );
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta de mi cuenta",
    );
    await user.type(
      screen.getByRole("textbox", { name: /mensaje/i }),
      "Necesito ayuda para entender el estado de mi plan.",
    );
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      /vista previa del correo; no se ha enviado/i,
    );
    expect(
      screen.queryByRole("button", { name: /reintentar confirmación/i }),
    ).not.toBeInTheDocument();
  });

  it("disables repeated submission while the message is being saved", async () => {
    const user = userEvent.setup();
    let resolveResponse: ((response: Response) => void) | undefined;
    mockedAuthenticatedFetch.mockReturnValue(
      new Promise((resolve) => {
        resolveResponse = resolve;
      }),
    );
    render(<Contact />);

    await user.type(
      screen.getByRole("textbox", { name: /asunto/i }),
      "Consulta de cuenta",
    );
    await user.type(
      screen.getByRole("textbox", { name: /mensaje/i }),
      "Necesito ayuda para entender el estado de mi plan.",
    );
    const submitButton = screen.getByRole("button", {
      name: /enviar mensaje/i,
    });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    expect(mockedAuthenticatedFetch).toHaveBeenCalledTimes(1);

    resolveResponse?.(contactResponse());
    expect(await screen.findByRole("status")).toHaveTextContent(
      /mensaje guardado/i,
    );
  });

  it("keeps the demonstration form for signed-out visitors without a demo notice", () => {
    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    render(<Contact />);

    expect(
      screen.getByText(/escribe lo que nadie te ha pedido/i),
    ).toBeVisible();
    expect(
      screen.queryByText(/vista de demostración/i),
    ).not.toBeInTheDocument();
  });

  it("opens the demonstration message in a modal dialog", async () => {
    const user = userEvent.setup();
    mockedUseSessionStatus.mockReturnValue({
      isAuthenticated: false,
      accountAttempts: null,
      avatarUrl: null,
      isSigningOut: false,
      refresh: vi.fn(async () => null),
      signOut: vi.fn(),
    });
    render(<Contact />);

    await user.click(screen.getByRole("textbox", { name: "Nombre" }));

    const dialog = screen.getByRole("dialog", {
      name: /a nadie le importa lo que tengas que decir/i,
    });
    expect(
      screen.getByRole("img", {
        name: /grumphya señala un formulario que se desvanece/i,
      }),
    ).toBeVisible();
    expect(dialog).toHaveTextContent(
      /si ya tienes cuenta, inicia sesión y podrás escribirnos desde el formulario de contacto/i,
    );
    expect(dialog).not.toHaveTextContent(/cuando esté listo|plan activo/i);
    expect(document.querySelector(".contact-plan-note")).toHaveTextContent(
      /formulario de contacto completo está disponible al iniciar sesión/i,
    );
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  describe("anonymous demonstration", () => {
    const DIALOG_NAME = /a nadie le importa lo que tengas que decir/i;
    const FORM_HEADING_NAME = "Escribe lo que nadie te ha pedido";
    const NAME_FIELD_NAME = "Nombre";
    const EMAIL_FIELD_NAME = "Email";
    const MESSAGE_FIELD_NAME = "Mensaje";
    const CLOSE_BUTTON_NAME = "Cerrar";
    const SUBMIT_BUTTON_NAME = "Enviar mensaje";
    const NOTE_TEXT =
      "El formulario de contacto completo está disponible al iniciar sesión.";
    const ASIDE_TEXT = "Prometemos leerlo. Algún día. Quizá con café.";
    const DIALOG_TEXT =
      "El formulario se ha esfumado. Si ya tienes cuenta, inicia sesión y podrás escribirnos desde el formulario de contacto.";
    const DIALOG_EYEBROW_TEXT = "Grumphya tiene algo que decir";
    const LOGIN_HREF = "/login";
    const FADED_CLASS = "contact-faded";
    const MEGAPHONE_SRC = "/assets/grumphya/contact-message-tube.svg";

    function anonymousSessionStatus() {
      return {
        isAuthenticated: false,
        accountAttempts: null,
        avatarUrl: null,
        isSigningOut: false,
        refresh: vi.fn(async () => null),
        signOut: vi.fn(),
      };
    }

    function queryDialog() {
      return screen.queryByRole("dialog", { name: DIALOG_NAME });
    }

    function note(container: HTMLElement) {
      return container.querySelector(".contact-plan-note");
    }

    function getFormHeading() {
      return screen.getByRole("heading", { name: FORM_HEADING_NAME });
    }

    function getNameField() {
      return screen.getByRole("textbox", { name: NAME_FIELD_NAME });
    }

    async function openDialogFromNameField(
      user: ReturnType<typeof userEvent.setup>,
    ) {
      await user.click(screen.getByRole("textbox", { name: NAME_FIELD_NAME }));
      return screen.findByRole("dialog", { name: DIALOG_NAME });
    }

    function closeWithEvent(dialog: HTMLElement, type: string) {
      act(() => {
        dialog.dispatchEvent(new Event(type, { cancelable: true }));
      });
    }

    beforeEach(() => {
      mockedUseSessionStatus.mockReturnValue(anonymousSessionStatus());
    });

    it("shows the approved copy and no dialog eyebrow", async () => {
      const user = userEvent.setup();
      const { container } = render(<Contact />);

      expect(note(container)).toHaveTextContent(NOTE_TEXT);
      expect(screen.getByText(ASIDE_TEXT)).toBeVisible();
      const dialog = await openDialogFromNameField(user);

      expect(dialog).toHaveTextContent(DIALOG_TEXT);
      expect(screen.queryByText(DIALOG_EYEBROW_TEXT)).not.toBeInTheDocument();
      expect(dialog.querySelector(".eyebrow")).toBeNull();
    });

    it("keeps the browser from autofilling or saving the joke fields", () => {
      const { container } = render(<Contact />);

      const fields = container.querySelectorAll(
        ".contact-anonymous-layout input, .contact-anonymous-layout textarea",
      );
      expect(fields).toHaveLength(3);
      for (const field of fields) {
        expect(field).toHaveAttribute("autocomplete", "off");
        expect(field).not.toHaveAttribute("name");
      }
    });

    it("links the note and the dialog phrases to the login page", async () => {
      const user = userEvent.setup();
      render(<Contact />);

      expect(
        screen.getByRole("link", { name: "iniciar sesión" }),
      ).toHaveAttribute("href", LOGIN_HREF);
      const dialog = await openDialogFromNameField(user);

      expect(
        within(dialog).getByRole("link", { name: "inicia sesión" }),
      ).toHaveAttribute("href", LOGIN_HREF);
    });

    it("keeps the decorative megaphone in the aside", () => {
      const { container } = render(<Contact />);

      const megaphone = container.querySelector(".contact-side img");
      expect(megaphone).toHaveAttribute("src", MEGAPHONE_SRC);
      expect(megaphone).toHaveAttribute("alt", "");
    });

    it("opens the dialog when the submit button is pressed", async () => {
      const user = userEvent.setup();
      render(<Contact />);

      await user.click(
        screen.getByRole("button", { name: SUBMIT_BUTTON_NAME }),
      );

      expect(
        await screen.findByRole("dialog", { name: DIALOG_NAME }),
      ).toHaveAttribute("open");
    });

    it("fades the form while the dialog is open and restores it when closed", async () => {
      const user = userEvent.setup();
      const { container } = render(<Contact />);
      const card = container.querySelector(".contact-card");

      const dialog = await openDialogFromNameField(user);
      expect(card).toHaveClass(FADED_CLASS);

      await user.click(
        within(dialog).getByRole("button", { name: CLOSE_BUTTON_NAME }),
      );
      expect(card).not.toHaveClass(FADED_CLASS);
    });

    it("moves focus to the form heading after the close button", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);

      await user.click(
        within(dialog).getByRole("button", { name: CLOSE_BUTTON_NAME }),
      );

      expect(getFormHeading()).toHaveFocus();
      expect(getFormHeading()).toHaveAttribute("tabindex", "-1");
      expect(queryDialog()).not.toBeInTheDocument();
      expect(
        screen.getByRole("textbox", { name: NAME_FIELD_NAME }),
      ).not.toHaveFocus();
    });

    it("moves focus to the form heading after Escape cancels the dialog", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);

      closeWithEvent(dialog, "cancel");

      expect(getFormHeading()).toHaveFocus();
      expect(queryDialog()).not.toBeInTheDocument();
    });

    it("moves focus to the form heading when the dialog closes natively", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);

      closeWithEvent(dialog, "close");

      expect(getFormHeading()).toHaveFocus();
      expect(queryDialog()).not.toBeInTheDocument();
    });

    it("does not reopen the dialog after it is closed", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);
      await user.click(
        within(dialog).getByRole("button", { name: CLOSE_BUTTON_NAME }),
      );

      expect(queryDialog()).not.toBeInTheDocument();
      expect(getFormHeading()).toHaveFocus();
    });

    it("checks email verification once for several focuses", async () => {
      const user = userEvent.setup();
      render(<Contact />);

      for (const fieldName of [
        NAME_FIELD_NAME,
        EMAIL_FIELD_NAME,
        MESSAGE_FIELD_NAME,
      ]) {
        await user.click(screen.getByRole("textbox", { name: fieldName }));
        const dialog = await screen.findByRole("dialog", { name: DIALOG_NAME });
        await user.click(
          within(dialog).getByRole("button", { name: CLOSE_BUTTON_NAME }),
        );
        await waitFor(() => {
          expect(queryDialog()).not.toBeInTheDocument();
        });
      }

      expect(emailVerification.check).toHaveBeenCalledTimes(1);
    });

    it("shows the email verification notice instead of the vanishing dialog when pending", async () => {
      emailVerification.check.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<Contact />);

      await user.click(getNameField());

      expect(
        await screen.findByRole("dialog", { name: VERIFICATION_DIALOG_NAME }),
      ).toBeInTheDocument();
      expect(queryDialog()).not.toBeInTheDocument();
      expect(getFormHeading()).not.toHaveFocus();
    });

    it.each([
      { closeControl: VERIFICATION_ACTION_NAME },
      { closeControl: VERIFICATION_CLOSE_BUTTON_NAME },
    ])(
      "closes the verification notice with $closeControl and keeps the form",
      async ({ closeControl }) => {
        emailVerification.check.mockResolvedValue(true);
        const user = userEvent.setup();
        const { container } = render(<Contact />);
        await user.click(getNameField());
        const notice = await screen.findByRole("dialog", {
          name: VERIFICATION_DIALOG_NAME,
        });

        await user.click(
          within(notice).getByRole("button", { name: closeControl }),
        );

        await waitFor(() => {
          expect(
            screen.queryByRole("dialog", { name: VERIFICATION_DIALOG_NAME }),
          ).not.toBeInTheDocument();
        });
        expect(container.querySelector(".contact-card")).not.toHaveClass(
          FADED_CLASS,
        );
        expect(getNameField()).toBeVisible();
      },
    );

    it("shows the verification notice again on a later deliberate focus", async () => {
      emailVerification.check.mockResolvedValue(true);
      const user = userEvent.setup();
      render(<Contact />);
      await user.click(getNameField());
      const notice = await screen.findByRole("dialog", {
        name: VERIFICATION_DIALOG_NAME,
      });
      await user.click(
        within(notice).getByRole("button", { name: VERIFICATION_ACTION_NAME }),
      );
      await waitFor(() => {
        expect(
          screen.queryByRole("dialog", { name: VERIFICATION_DIALOG_NAME }),
        ).not.toBeInTheDocument();
      });

      await user.click(screen.getByRole("textbox", { name: EMAIL_FIELD_NAME }));

      expect(
        await screen.findByRole("dialog", { name: VERIFICATION_DIALOG_NAME }),
      ).toBeInTheDocument();
      expect(queryDialog()).not.toBeInTheDocument();
      expect(emailVerification.check).toHaveBeenCalledTimes(1);
    });

    it("opens the demonstration dialog again after a later deliberate focus", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);
      await user.click(
        within(dialog).getByRole("button", { name: CLOSE_BUTTON_NAME }),
      );
      await waitFor(() => {
        expect(queryDialog()).not.toBeInTheDocument();
      });

      await user.click(getNameField());

      expect(
        await screen.findByRole("dialog", { name: DIALOG_NAME }),
      ).toHaveAttribute("open");
    });

    it("opens the demonstration dialog again after Escape closes it and the user refocuses a field", async () => {
      const user = userEvent.setup();
      render(<Contact />);
      const dialog = await openDialogFromNameField(user);
      closeWithEvent(dialog, "cancel");
      await waitFor(() => {
        expect(queryDialog()).not.toBeInTheDocument();
      });

      await user.click(
        screen.getByRole("textbox", { name: MESSAGE_FIELD_NAME }),
      );

      expect(
        await screen.findByRole("dialog", { name: DIALOG_NAME }),
      ).toHaveAttribute("open");
    });
  });
});
