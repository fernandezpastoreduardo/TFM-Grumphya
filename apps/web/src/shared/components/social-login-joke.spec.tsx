import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SocialLoginJoke } from "./social-login-joke";
import { SOCIAL_LOGIN_JOKE } from "./social-login-joke.constants";

const TRIGGER = { name: SOCIAL_LOGIN_JOKE.buttonLabel };
const DIALOG = { name: SOCIAL_LOGIN_JOKE.verdict };

describe("SocialLoginJoke", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders a divider and a button that never submits", () => {
    render(<SocialLoginJoke />);

    expect(screen.getByText(SOCIAL_LOGIN_JOKE.divider)).toBeInTheDocument();
    expect(screen.getByRole("button", TRIGGER)).toHaveAttribute(
      "type",
      "button",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the lesson without submitting or calling any service", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <form onSubmit={onSubmit}>
        <SocialLoginJoke />
      </form>,
    );

    await user.click(screen.getByRole("button", TRIGGER));

    const dialog = await screen.findByRole("dialog", DIALOG);
    expect(dialog).toHaveTextContent(SOCIAL_LOGIN_JOKE.question);
    expect(dialog).toHaveTextContent(SOCIAL_LOGIN_JOKE.explanation);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns focus to the button when the lesson closes", async () => {
    const user = userEvent.setup();
    render(<SocialLoginJoke />);
    const trigger = screen.getByRole("button", TRIGGER);

    await user.click(trigger);
    await screen.findByRole("dialog", DIALOG);
    await user.click(screen.getByRole("button", { name: "Cerrar" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();
  });
});
