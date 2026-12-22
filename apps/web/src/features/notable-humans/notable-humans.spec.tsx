import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEST_USERS_RETRY_LABEL } from "./components/BestUsers.constants";
import { NotableHumans } from "./notable-humans";
import {
  NOTABLE_HUMANS_CTA_HREF,
  NOTABLE_HUMANS_CTA_LABEL,
  NOTABLE_HUMANS_CTA_TEXT,
} from "./notable-humans.constants";

const BEST_USERS_ENDPOINT = "/api/best-users";
const ALIAS_LAURA = "@laura_critica";
const EMPTY_STATE_PATTERN = /aún no hay humanos notables/i;
const CALLOUT_MASCOT_SRC = "/assets/grumphya/notable-humans-callout.svg";

afterEach(() => vi.unstubAllGlobals());

describe("NotableHumans", () => {
  it("loads the ranking from the API inside the card with a single call to action", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json([{ username: "laura_critica", approvedIdeasCount: 18 }], {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(<NotableHumans />);

    await waitFor(() => {
      expect(screen.getByText(ALIAS_LAURA)).toBeInTheDocument();
    });
    const card = container.querySelector(".humans-card") as HTMLElement;
    expect(within(card).getByText(NOTABLE_HUMANS_CTA_TEXT)).toBeInTheDocument();
    const links = screen.getAllByRole("link", {
      name: NOTABLE_HUMANS_CTA_LABEL,
    });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", NOTABLE_HUMANS_CTA_HREF);
    expect(links[0]).toHaveClass("primary-submit-button", "standard-button");
    expect(fetchMock).toHaveBeenCalledWith(BEST_USERS_ENDPOINT, {
      signal: expect.any(AbortSignal),
      credentials: "omit",
    });
  });

  it("drops the aside, the callout mascot and the decorative star", () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));

    const { container } = render(<NotableHumans />);

    expect(container.querySelector("aside")).toBeNull();
    expect(container.querySelector(".human-callout")).toBeNull();
    expect(
      container.querySelector(`img[src="${CALLOUT_MASCOT_SRC}"]`),
    ).toBeNull();
    expect(container.querySelector(".star-illustration")).toBeNull();
  });

  it("shows an empty state when the API has no ranked users", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([])));

    render(<NotableHumans />);

    expect(await screen.findByText(EMPTY_STATE_PATTERN)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("lets the user retry a failed request and renders the returned ranking", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "unavailable" }, { status: 503 }),
      )
      .mockResolvedValueOnce(
        Response.json([{ username: "laura_critica", approvedIdeasCount: 18 }]),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    render(<NotableHumans />);

    await screen.findByRole("alert");
    await user.click(
      screen.getByRole("button", { name: BEST_USERS_RETRY_LABEL }),
    );

    expect(await screen.findByText(ALIAS_LAURA)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
