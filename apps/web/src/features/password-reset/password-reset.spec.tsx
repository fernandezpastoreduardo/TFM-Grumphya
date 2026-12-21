import { act, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasswordReset } from "./password-reset";

const SHARED_SUBMIT_CLASS = "primary-submit-button";
const GENERIC_NOTICE =
  "Si existe una cuenta activa con ese correo, recibirás instrucciones para cambiar la contraseña.";
const LOCATION_DESCRIPTOR = Object.getOwnPropertyDescriptor(window, "location");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  if (LOCATION_DESCRIPTOR)
    Object.defineProperty(window, "location", LOCATION_DESCRIPTOR);
});

describe("PasswordReset", () => {
  it("keeps the reset token when a sibling delays the first render", async () => {
    const token = "c".repeat(64);
    window.history.replaceState({}, "", `/restablecer-contrasena#${token}`);
    let release: () => void = () => undefined;
    let ready = false;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    function DelayedSibling() {
      if (!ready) throw pending;
      return null;
    }
    render(
      <Suspense fallback={<p>Cargando</p>}>
        <PasswordReset />
        <DelayedSibling />
      </Suspense>,
    );
    expect(screen.getByText("Cargando")).toBeInTheDocument();
    ready = true;
    await act(async () => release());
    expect(screen.getByLabelText("Nueva contraseña")).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("renders the request submit button with the shared primary style", () => {
    render(<PasswordReset />);

    expect(
      screen.getByRole("button", { name: /enviar instrucciones/i }),
    ).toHaveClass(SHARED_SUBMIT_CLASS);
  });

  it("submits an email and always displays the generic request message", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ message: GENERIC_NOTICE })),
    );
    render(<PasswordReset />);
    await user.type(
      screen.getByLabelText(/correo electrónico/i),
      "persona@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: /enviar instrucciones/i }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(GENERIC_NOTICE);
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/password-reset/request",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows the styled email form again when the reset link has expired", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hash: `#${"d".repeat(64)}` },
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ code: "INVALID_RESET_LINK" }, 400)),
    );
    render(<PasswordReset />);

    await user.type(
      screen.getByLabelText("Nueva contraseña"),
      "NuevaClaveSegura42!",
    );
    await user.type(
      screen.getByLabelText("Repite la contraseña"),
      "NuevaClaveSegura42!",
    );
    await user.click(
      screen.getByRole("button", { name: /guardar contraseña/i }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      /enlace no es válido o ha caducado/i,
    );
    expect(
      screen.getByRole("heading", { name: /recupera el acceso/i }),
    ).toBeVisible();
    expect(
      document.querySelector("form.password-reset-request-form"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/correo electrónico/i)).toBeVisible();
    expect(
      screen.getByRole("button", { name: /enviar instrucciones/i }),
    ).toBeVisible();
  });

  it("keeps the password form available when the server rejects password policy", async () => {
    const user = userEvent.setup();
    const token = "e".repeat(64);
    const initialPassword = "NuevaClaveSegura42!";
    const replacementPassword = "OtraClaveSegura42!";
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hash: `#${token}` },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ code: "INVALID_PASSWORD" }, 400))
      .mockResolvedValueOnce(jsonResponse({ message: "ok" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PasswordReset />);

    await user.type(screen.getByLabelText("Nueva contraseña"), initialPassword);
    await user.type(
      screen.getByLabelText("Repite la contraseña"),
      initialPassword,
    );
    await user.click(
      screen.getByRole("button", { name: /guardar contraseña/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /usa entre 12 y 128 caracteres/i,
    );
    expect(
      screen.getByRole("heading", { name: "Elige una nueva contraseña" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: /recupera el acceso/i }),
    ).toBeNull();

    await user.clear(screen.getByLabelText("Nueva contraseña"));
    await user.type(
      screen.getByLabelText("Nueva contraseña"),
      replacementPassword,
    );
    await user.clear(screen.getByLabelText("Repite la contraseña"));
    await user.type(
      screen.getByLabelText("Repite la contraseña"),
      replacementPassword,
    );
    await user.click(
      screen.getByRole("button", { name: /guardar contraseña/i }),
    );

    expect(
      await screen.findByRole("link", { name: /volver a iniciar sesión/i }),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("changes the password with a token and shows an accessible final screen", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hash: `#${"a".repeat(64)}` },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ message: "ok" })),
    );
    render(<PasswordReset />);
    await user.type(
      screen.getByLabelText("Nueva contraseña"),
      "NuevaClaveSegura42!",
    );
    await user.type(
      screen.getByLabelText("Repite la contraseña"),
      "NuevaClaveSegura42!",
    );
    await user.click(
      screen.getByRole("button", { name: /guardar contraseña/i }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      /se ha actualizado/i,
    );
    expect(
      screen.getByRole("link", { name: /volver a iniciar sesión/i }),
    ).toHaveAttribute("href", "/login");
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/password-reset/complete",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          token: "a".repeat(64),
          password: "NuevaClaveSegura42!",
        }),
      }),
    );
  });

  it("rejects mismatched password confirmation before sending", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, hash: `#${"b".repeat(64)}` },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<PasswordReset />);
    await user.type(
      screen.getByLabelText("Nueva contraseña"),
      "NuevaClaveSegura42!",
    );
    await user.type(
      screen.getByLabelText("Repite la contraseña"),
      "OtraClaveSegura42!",
    );
    await user.click(
      screen.getByRole("button", { name: /guardar contraseña/i }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/no coinciden/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
